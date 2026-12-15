import { SignJWT, jwtVerify, base64url } from 'jose';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server';

const ACCESS='__Host-nemo-access', REFRESH='__Secure-nemo-refresh', CHALLENGE='__Secure-nemo-challenge';
const ACCESS_TIME=600, SESSION_TIME=30*86400, CHALLENGE_TIME=180;
const enc=new TextEncoder();
const now=()=>Math.floor(Date.now()/1000);
const random=()=>base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const digest=async s=>base64url.encode(await hash(s));
const cookie=(req,name)=>(req.headers.get('cookie')||'').split(/;\s*/).find(s=>s.startsWith(name+'='))?.slice(name.length+1);
const setCookie=(name,value,age)=>name+'='+value+'; Path='+(name===ACCESS?'/':'/api/auth/')+'; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
const reply=(body,status=200,cookies=[])=>{
  const headers=new Headers({'cache-control':'no-store','content-type':'application/json'});
  for(const value of cookies)headers.append('set-cookie',value);
  return new Response(JSON.stringify(body),{status,headers});
};
const fail=(error,status=400)=>reply({error},status);
export function unauthorized(){
  const response=reply({error:'Bitte melde dich erneut an.'},401);
  response.headers.set('x-nemo-session','expired');
  return response;
}
const installed=new WeakMap();

// Only installation randomness is persisted. The actual HS256 key also depends on Worker secrets.
async function installation(db){
  let seed=installed.get(db);
  if(!seed){
    await db.batch([
      'CREATE TABLE IF NOT EXISTS auth_install (id INTEGER PRIMARY KEY, seed TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS auth_sessions (id TEXT PRIMARY KEY, token TEXT UNIQUE, created INTEGER, expires INTEGER, credential TEXT)',
      'CREATE TABLE IF NOT EXISTS auth_browsers (handle TEXT PRIMARY KEY, sid TEXT, session TEXT, target TEXT, mobile INTEGER, step INTEGER, busy INTEGER, expires INTEGER)',
      'CREATE TABLE IF NOT EXISTS auth_spent (token TEXT PRIMARY KEY, sid TEXT, expires INTEGER)',
      'CREATE TABLE IF NOT EXISTS auth_challenges (nonce TEXT PRIMARY KEY, challenge TEXT, kind TEXT, sid TEXT, expires INTEGER)',
      'CREATE TABLE IF NOT EXISTS auth_keys (id TEXT PRIMARY KEY, owner TEXT, public_key TEXT, counter INTEGER, created INTEGER, name TEXT)',
      'CREATE TABLE IF NOT EXISTS auth_attempts (bucket TEXT PRIMARY KEY, tries INTEGER, expires INTEGER)'
    ].map(sql=>db.prepare(sql)));
    await db.prepare('INSERT OR IGNORE INTO auth_install (id,seed) VALUES(1,?)').bind(random()).run();
    seed=(await db.prepare('SELECT seed FROM auth_install WHERE id=1').first()).seed;
    installed.set(db,seed);
  }
  return seed;
}

// Separate key and purpose from session signing, shared across Worker hostnames.
export async function modelEncryptionKey(env){
  const seed=await installation(env.DB);
  const master=await crypto.subtle.importKey('raw',base64url.decode(seed),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',
    salt:await hash(JSON.stringify([env.APP_PASSWORD,env.JWT_SECRET||''])),
    info:enc.encode('nemo/custom-models/v1')},master,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}

async function context(env,origin){
  const db=env.DB,seed=await installation(db);
  const master=await crypto.subtle.importKey('raw',base64url.decode(seed),'HKDF',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',
    salt:await hash(JSON.stringify([env.APP_PASSWORD,env.JWT_SECRET||''])),
    info:enc.encode('nemo/v1/'+origin)},master,256);
  const key=new Uint8Array(bits);
  const owner=await digest('nemo-owner/'+base64url.encode(key));
  return {db,key,owner,origin,rpID:new URL(origin).hostname};
}

async function verified(req,ctx){
  const jwt=cookie(req,ACCESS);
  if(!jwt)return null;
  let claims;
  try{
    ({payload:claims}=await jwtVerify(jwt,ctx.key,{
      algorithms:['HS256'],typ:'at+jwt',issuer:ctx.origin,audience:'nemo',subject:'owner',
      requiredClaims:['exp','iat','sid'],maxTokenAge:ACCESS_TIME
    }));
  }catch{return null}
  return ctx.db.prepare('SELECT id,created,expires,credential,token FROM auth_sessions WHERE id=? AND expires>?')
    .bind(claims.sid,now()).first();
}

export async function ownerSessionId(req,env){
  if(!cookie(req,ACCESS)||!env.APP_PASSWORD||!env.DB)return false;
  return (await verified(req,await context(env,new URL(req.url).origin)))?.id;
}

export async function signedIn(req,env){
  return !!await ownerSessionId(req,env);
}

async function issue(ctx,sid,token,expires){
  const time=now(),ttl=Math.min(ACCESS_TIME,expires-time);
  if(ttl<=0)return unauthorized();
  const jwt=await new SignJWT({sid}).setProtectedHeader({alg:'HS256',typ:'at+jwt'})
    .setIssuer(ctx.origin).setSubject('owner').setAudience('nemo')
    .setIssuedAt(time).setExpirationTime(time+ttl).sign(ctx.key);
  return reply({ok:true},200,[setCookie(ACCESS,jwt,ttl),setCookie(REFRESH,token,expires-time),setCookie(CHALLENGE,'',0)]);
}
const fingerprint=(ctx,token)=>digest(ctx.owner+'/'+token);
async function start(ctx,credential=null){
  const sid=random(),token=random(),time=now(),expires=time+SESSION_TIME;
  // A passkey might have been removed while its signature was being verified.
  const created=await ctx.db.prepare(`INSERT INTO auth_sessions(id,token,created,expires,credential)
    SELECT ?,?,?,?,? WHERE ? IS NULL OR EXISTS(SELECT 1 FROM auth_keys WHERE id=? AND owner=?)`)
    .bind(sid,await fingerprint(ctx,token),time,expires,credential,credential,credential,ctx.owner).run();
  return created.meta.changes?issue(ctx,sid,token,expires):unauthorized();
}

async function refresh(req,ctx){
  const old=cookie(req,REFRESH);
  if(!old)return unauthorized();
  const previous=await fingerprint(ctx,old);
  // A different tab may already have renewed both cookies under the browser-wide lock.
  if((await verified(req,ctx))?.token===previous)return reply({ok:true});
  const token=random(),next=await fingerprint(ctx,token),time=now();
  const {db}=ctx;
  // D1 executes this batch as one transaction. Only the current digest can be exchanged.
  const [,changed]=await db.batch([
    db.prepare('INSERT INTO auth_spent(token,sid,expires) SELECT token,id,expires FROM auth_sessions WHERE token=? AND expires>?').bind(previous,time),
    db.prepare('UPDATE auth_sessions SET token=? WHERE token=? AND expires>?').bind(next,previous,time)
  ]);
  if(!changed.meta.changes){
    // Reuse of a spent credential invalidates its session, including any outstanding access JWTs.
    await db.prepare('DELETE FROM auth_sessions WHERE id=(SELECT sid FROM auth_spent WHERE token=?)').bind(previous).run();
    return unauthorized();
  }
  const session=await db.prepare('SELECT id,expires FROM auth_sessions WHERE token=?').bind(next).first();
  return session?issue(ctx,session.id,token,session.expires):unauthorized();
}

async function rateLimit(req,ctx,kind,count){
  const time=now(),bucket=await digest(ctx.owner+'/'+kind+'/'+(req.headers.get('cf-connecting-ip')||'local'));
  const entry=await ctx.db.prepare(`INSERT INTO auth_attempts(bucket,tries,expires) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET tries=CASE WHEN expires<=? THEN 1 ELSE tries+1 END,
    expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING tries`)
    .bind(bucket,time+600,time,time).first();
  if(entry.tries>count)throw fail('Zu viele Anmeldeversuche. Bitte warte zehn Minuten.',429);
  return bucket;
}

async function options(ctx,kind,sid){
  const {db,owner,rpID}=ctx;
  const registering=kind==='register';
  const keys=(await db.prepare('SELECT id FROM auth_keys WHERE owner=?').bind(owner).all()).results;
  if(!registering&&!keys.length)return fail('Noch kein Passkey eingerichtet. Melde dich mit dem App-Passwort an.');
  const result=registering?await generateRegistrationOptions({
    rpName:'Nemo Chat',rpID,userName:'Nemo',userDisplayName:'Nemo Chat',userID:base64url.decode(owner),
    attestationType:'none',excludeCredentials:keys,timeout:90000,
    authenticatorSelection:{residentKey:'required',userVerification:'required'}
  }):await generateAuthenticationOptions({rpID,userVerification:'required',timeout:90000});
  const nonce=random();
  await db.prepare('INSERT INTO auth_challenges(nonce,challenge,kind,sid,expires) VALUES(?,?,?,?,?)')
    .bind(await digest(nonce),result.challenge,kind,sid,now()+CHALLENGE_TIME).run();
  return reply(result,200,[setCookie(CHALLENGE,nonce,CHALLENGE_TIME)]);
}

async function complete(req,ctx,kind,sid,body){
  const {db,owner,origin,rpID}=ctx;
  const nonce=cookie(req,CHALLENGE);
  if(!nonce)return fail('Passkey-Anfrage abgelaufen. Bitte erneut versuchen.');
  const row=await db.prepare('DELETE FROM auth_challenges WHERE nonce=? AND kind=? AND sid=? AND expires>? RETURNING challenge')
    .bind(await digest(nonce),kind,sid,now()).first();
  if(!row)return fail('Passkey-Anfrage abgelaufen. Bitte erneut versuchen.');
  const response=body.credential;
  if(typeof response?.id!=='string')return fail('Ungültiger Passkey.');
  const expected={response,expectedChallenge:row.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true};
  if(kind==='register'){
    const result=await verifyRegistrationResponse(expected).catch(()=>null);
    if(!result?.verified)return fail('Passkey konnte nicht bestätigt werden.');
    const {credential}=result.registrationInfo;
    const name=typeof body.name==='string'&&body.name.trim()?body.name.trim().slice(0,60):'Passkey';
    const inserted=await db.prepare(`INSERT OR IGNORE INTO auth_keys(id,owner,public_key,counter,created,name)
      SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM auth_sessions WHERE id=? AND expires>? AND created>=?)`)
      .bind(credential.id,owner,base64url.encode(credential.publicKey),credential.counter,now(),name,sid,now(),now()-300).run();
    if(!inserted.meta.changes)return fail('Passkey bereits registriert oder Anmeldung abgelaufen.',409);
    return reply({ok:true},200,[setCookie(CHALLENGE,'',0)]);
  }
  const stored=await db.prepare('SELECT * FROM auth_keys WHERE owner=? AND id=?').bind(owner,response.id).first();
  if(!stored||response.response?.userHandle!==owner)return unauthorized();
  const result=await verifyAuthenticationResponse({...expected,credential:{id:stored.id,
    publicKey:base64url.decode(stored.public_key),counter:stored.counter}}).catch(()=>null);
  if(!result?.verified)return unauthorized();
  const changed=await db.prepare('UPDATE auth_keys SET counter=? WHERE owner=? AND id=? AND counter=?')
    .bind(result.authenticationInfo.newCounter,owner,stored.id,stored.counter).run();
  if(!changed.meta.changes)return unauthorized();
  return start(ctx,stored.id);
}

export async function authApi(req,env,action){
  const url=new URL(req.url);
  if(req.method!=='POST'||req.headers.get('origin')!==url.origin||
    req.headers.get('x-nemo-auth')!=='1'||req.headers.get('content-type')?.split(';')[0]!=='application/json')
    return fail('Unzulässige Anfrage.',403);
  if(url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))return fail('Bitte HTTPS verwenden.',403);
  if(!env.DB||!env.APP_PASSWORD)return fail('Für die Anmeldung sind DB und APP_PASSWORD in Cloudflare erforderlich.',503);
  if(Number(req.headers.get('content-length'))>65536)return fail('Anfrage zu groß.',413);
  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=='object')return fail('Ungültige Anfrage.');
  if(action==='refresh'&&!cookie(req,REFRESH))return unauthorized();
  try{
    const ctx=await context(env,url.origin),{db,owner}=ctx;
    if(action==='refresh')return await refresh(req,ctx);
    if(action==='login'){
      const bucket=await rateLimit(req,ctx,'password',10);
      if(typeof body.password!=='string'||!crypto.subtle.timingSafeEqual(await hash(body.password),await hash(env.APP_PASSWORD)))
        return fail('Anmeldung fehlgeschlagen. Prüfe dein App-Passwort.',401);
      await db.prepare('DELETE FROM auth_attempts WHERE bucket=?').bind(bucket).run();
      return await start(ctx);
    }
    if(action==='passkey/options'){
      await rateLimit(req,ctx,'passkey',40);
      return await options(ctx,'login','');
    }
    if(action==='passkey/login')return await complete(req,ctx,'login','',body);
    const session=await verified(req,ctx);
    if(action==='logout'){
      const token=cookie(req,REFRESH);
      const revoked=await db.prepare('DELETE FROM auth_sessions WHERE id=? OR token=? RETURNING id')
        .bind(session?.id||'',token?await fingerprint(ctx,token):'').all();
      if(env.BROWSER?.closeSession)for(const {id} of revoked.results){
        const tabs=await db.prepare('DELETE FROM auth_browsers WHERE sid=? RETURNING session').bind(id).all();
        await Promise.allSettled(tabs.results.map(tab=>env.BROWSER.closeSession(tab.session)));
      }
      return reply({ok:true},200,[ACCESS,REFRESH,CHALLENGE].map(name=>setCookie(name,'',0))
        .concat(['__Host-nemo-gh','__Host-nemo-gh-flow'].map(name=>name+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax')));
    }
    if(!session)return unauthorized();
    if(action==='keys'){
      const keys=(await db.prepare('SELECT id,created,name FROM auth_keys WHERE owner=? ORDER BY created').bind(owner).all()).results;
      return reply({keys,fresh:now()-session.created<=300});
    }
    if(now()-session.created>300)return fail('Melde dich zum Verwalten der Passkeys bitte neu an.',403);
    if(action==='register/options')return await options(ctx,'register',session.id);
    if(action==='register/finish')return await complete(req,ctx,'register',session.id,body);
    if(action==='keys/remove'&&typeof body.id==='string'){
      await db.batch([
        db.prepare('DELETE FROM auth_sessions WHERE credential IN (SELECT id FROM auth_keys WHERE id=? AND owner=?)').bind(body.id,owner),
        db.prepare('DELETE FROM auth_keys WHERE id=? AND owner=?').bind(body.id,owner)
      ]);
      return reply({ok:true,loggedOut:body.id===session.credential});
    }
    return fail('Unbekannte Aktion.',404);
  }catch(error){
    if(error instanceof Response)return error;
    return fail('Anmeldung derzeit nicht möglich. Prüfe die Cloudflare-Konfiguration.',503);
  }
}

export async function cleanAuth(env){
  if(!env.DB||!env.APP_PASSWORD)return;
  // Run once per hour, including on installations with no active sessions.
  await installation(env.DB);
  await env.DB.batch(['auth_browsers','auth_spent','auth_sessions','auth_attempts','auth_challenges'].map(
    table=>env.DB.prepare('DELETE FROM '+table+' WHERE expires<=?').bind(now())));
}
