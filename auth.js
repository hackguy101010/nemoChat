import { SignJWT, jwtVerify, base64url } from 'jose';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse
} from '@simplewebauthn/server';

const ACCESS='__Host-nemo-access', REFRESH='__Secure-nemo-refresh', CHALLENGE='__Secure-nemo-challenge';
const ACCESS_TIME=600, SESSION_TIME=30*86400, CHALLENGE_TIME=180;
const INVITE_UNLOCK_TIME=300;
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
const accessColumn="model_access TEXT NOT NULL DEFAULT 'shared' CHECK(model_access IN ('shared','own'))";

// v30.0 gave every existing member and outstanding invite shared access.
// Only the owner can explicitly grant it to a new invitation.
async function ensureColumn(db,table,column){
  const name=column.split(' ')[0];
  const present=async()=> (await db.prepare('PRAGMA table_info('+table+')').all()).results.some(c=>c.name===name);
  if(await present())return;
  try{await db.prepare('ALTER TABLE '+table+' ADD COLUMN '+column).run()}
  catch(error){if(!await present())throw error}
}

// Only installation randomness is persisted. The actual HS256 key also depends on Worker secrets.
async function installation(db){
  let seed=installed.get(db);
  if(!seed){
    await db.batch([
      'CREATE TABLE IF NOT EXISTS auth_install (id INTEGER PRIMARY KEY, seed TEXT NOT NULL)',
      "CREATE TABLE IF NOT EXISTS auth_sessions (id TEXT PRIMARY KEY, token TEXT UNIQUE, created INTEGER, expires INTEGER, credential TEXT, principal TEXT NOT NULL DEFAULT 'owner')",
      'CREATE TABLE IF NOT EXISTS auth_members (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE, handle TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, verifier TEXT NOT NULL, created INTEGER NOT NULL,'+accessColumn+')',
      'CREATE TABLE IF NOT EXISTS auth_invites (id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL,'+accessColumn+')',
      'CREATE TABLE IF NOT EXISTS auth_invite_grants (digest TEXT PRIMARY KEY, sid TEXT NOT NULL, credential TEXT, expires INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS auth_password_locks (principal TEXT PRIMARY KEY)',
      'CREATE TABLE IF NOT EXISTS auth_browsers (handle TEXT PRIMARY KEY, sid TEXT, session TEXT, target TEXT, mobile INTEGER, step INTEGER, busy INTEGER, expires INTEGER)',
      'CREATE TABLE IF NOT EXISTS auth_spent (token TEXT PRIMARY KEY, sid TEXT, expires INTEGER)',
      'CREATE TABLE IF NOT EXISTS auth_challenges (nonce TEXT PRIMARY KEY, challenge TEXT, kind TEXT, sid TEXT, expires INTEGER)',
      'CREATE TABLE IF NOT EXISTS auth_keys (id TEXT PRIMARY KEY, owner TEXT, public_key TEXT, counter INTEGER, created INTEGER, name TEXT)',
      'CREATE TABLE IF NOT EXISTS auth_attempts (bucket TEXT PRIMARY KEY, tries INTEGER, expires INTEGER)'
    ].map(sql=>db.prepare(sql)));
    await Promise.all([
      ensureColumn(db,'auth_sessions',"principal TEXT NOT NULL DEFAULT 'owner'"),
      ensureColumn(db,'auth_members',accessColumn),
      ensureColumn(db,'auth_invites',accessColumn)
    ]);
    await db.prepare('INSERT OR IGNORE INTO auth_install (id,seed) VALUES(1,?)').bind(random()).run();
    seed=(await db.prepare('SELECT seed FROM auth_install WHERE id=1').first()).seed;
    installed.set(db,seed);
  }
  return seed;
}

// Separate key and purpose from session signing, shared across Worker hostnames.
export async function modelEncryptionKey(env,account='owner'){
  if(env.memberModelKey)return env.memberModelKey();
  const seed=await installation(env.DB);
  const master=await crypto.subtle.importKey('raw',base64url.decode(seed),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',
    salt:await hash(JSON.stringify([env.APP_PASSWORD,env.JWT_SECRET||''])),
    info:enc.encode('nemo/custom-models/v1'+(account==='owner'?'':'/'+account))},master,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}

async function context(env,origin){
  const db=env.DB,seed=await installation(db);
  const master=await crypto.subtle.importKey('raw',base64url.decode(seed),'HKDF',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',
    salt:await hash(JSON.stringify([env.APP_PASSWORD,env.JWT_SECRET||''])),
    info:enc.encode('nemo/v1/'+origin)},master,256);
  const key=new Uint8Array(bits);
  const owner=await digest('nemo-owner/'+base64url.encode(key));
  return {db,key,owner,root:owner,principal:'owner',username:'Nemo',origin,rpID:new URL(origin).hostname};
}

const memberContext=(ctx,row)=>({...ctx,principal:row.id,username:row.username,owner:row.handle});
const accountId=id=>id==='owner'||typeof id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id);
const expectedAccount=req=>req.headers.get('x-nemo-account')||'owner';
export function changedAccount(){
  const res=fail('Das Konto hat gewechselt. Lade die Seite neu.',409);
  res.headers.set('x-nemo-session','changed');
  return res;
}

async function verified(req,ctx){
  const jwt=cookie(req,ACCESS);
  if(!jwt)return null;
  let claims;
  try{
    ({payload:claims}=await jwtVerify(jwt,ctx.key,{
      algorithms:['HS256'],typ:'at+jwt',issuer:ctx.origin,audience:'nemo',
      requiredClaims:['exp','iat','sid','sub'],maxTokenAge:ACCESS_TIME
    }));
  }catch{return null}
  if(!accountId(claims.sub))return null;
  return ctx.db.prepare('SELECT id,created,expires,credential,token,principal FROM auth_sessions WHERE id=? AND principal=? AND expires>?')
    .bind(claims.sid,claims.sub,now()).first();
}

export async function accountSession(req,env){
  if(!cookie(req,ACCESS)||!env.APP_PASSWORD||!env.DB)return false;
  const session=await verified(req,await context(env,new URL(req.url).origin));
  if(!session)return null;
  if(session.principal==='owner')return {id:session.id,account:'owner',username:'Nemo'};
  const user=await env.DB.prepare('SELECT username,model_access FROM auth_members WHERE id=?').bind(session.principal).first();
  return user&&{id:session.id,account:session.principal,username:user.username,
    modelAccess:user.model_access==='shared'?'shared':'own'};
}

async function issue(ctx,sid,token,expires,principal=ctx.principal){
  const time=now(),ttl=Math.min(ACCESS_TIME,expires-time);
  if(ttl<=0)return unauthorized();
  const jwt=await new SignJWT({sid}).setProtectedHeader({alg:'HS256',typ:'at+jwt'})
    .setIssuer(ctx.origin).setSubject(principal).setAudience('nemo')
    .setIssuedAt(time).setExpirationTime(time+ttl).sign(ctx.key);
  return reply(principal==='owner'?{ok:true}:{ok:true,account:principal},200,[setCookie(ACCESS,jwt,ttl),setCookie(REFRESH,token,expires-time),setCookie(CHALLENGE,'',0)]);
}
const fingerprint=(ctx,token)=>digest(ctx.root+'/'+token);
async function start(ctx,credential=null){
  const sid=random(),token=random(),time=now(),expires=time+SESSION_TIME;
  // A passkey might have been removed while its signature was being verified.
  const created=await ctx.db.prepare(`INSERT INTO auth_sessions(id,token,created,expires,credential,principal)
    SELECT ?,?,?,?,?,? WHERE (? IS NULL AND NOT EXISTS(SELECT 1 FROM auth_password_locks WHERE principal=?))
    OR EXISTS(SELECT 1 FROM auth_keys WHERE id=? AND owner=?)`)
    .bind(sid,await fingerprint(ctx,token),time,expires,credential,ctx.principal,credential,ctx.principal,credential,ctx.owner).run();
  return created.meta.changes?issue(ctx,sid,token,expires):unauthorized();
}

async function refresh(req,ctx){
  const old=cookie(req,REFRESH);
  if(!old)return unauthorized();
  const previous=await fingerprint(ctx,old);
  // A different tab may already have renewed both cookies under the browser-wide lock.
  const active=await verified(req,ctx);
  const expected=req.headers.get('x-nemo-account');
  if(expected){
    const target=active?.token===previous?active:await ctx.db.prepare('SELECT principal FROM auth_sessions WHERE token=?').bind(previous).first();
    if(target&&target.principal!==expected)return changedAccount();
  }
  if(active?.token===previous)return reply({ok:true,account:active.principal});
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
  const session=await db.prepare('SELECT id,expires,principal FROM auth_sessions WHERE token=?').bind(next).first();
  return session&&accountId(session.principal)?issue(ctx,session.id,token,session.expires,session.principal):unauthorized();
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
  const keys=kind==='login'?(await db.prepare('SELECT id FROM auth_keys LIMIT 1').all()).results:
    (await db.prepare('SELECT id FROM auth_keys WHERE owner=?').bind(owner).all()).results;
  if(!registering&&!keys.length)return fail('Noch kein Passkey eingerichtet. Melde dich mit dem App-Passwort an.');
  const result=registering?await generateRegistrationOptions({
    rpName:'Nemo Chat',rpID,userName:ctx.username,userDisplayName:ctx.username+' · Nemo Chat',userID:base64url.decode(owner),
    attestationType:'none',excludeCredentials:keys,timeout:90000,
    authenticatorSelection:{residentKey:'required',userVerification:'required'}
  }):await generateAuthenticationOptions({rpID,userVerification:'required',timeout:90000,
    ...(kind==='login'?{}:{allowCredentials:keys})});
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
  if(kind==='login'&&response.response?.userHandle!==owner){
    const handle=response.response?.userHandle;
    if(typeof handle!=='string')return unauthorized();
    const user=await db.prepare('SELECT id,username,handle FROM auth_members WHERE handle=?').bind(handle).first();
    if(!user)return unauthorized();
    ctx=memberContext(ctx,user);
  }
  // Rejecting an invitation proof must not trigger the session refresh path.
  const denied=()=>kind==='invite'?fail('Passkey konnte nicht bestätigt werden.',403):unauthorized();
  const stored=await db.prepare('SELECT * FROM auth_keys WHERE owner=? AND id=?').bind(ctx.owner,response.id).first();
  if(!stored||((kind==='login'||response.response?.userHandle)&&response.response?.userHandle!==ctx.owner))return denied();
  const result=await verifyAuthenticationResponse({...expected,credential:{id:stored.id,
    publicKey:base64url.decode(stored.public_key),counter:stored.counter}}).catch(()=>null);
  if(!result?.verified)return denied();
  const changed=await db.prepare('UPDATE auth_keys SET counter=? WHERE owner=? AND id=? AND counter=?')
    .bind(result.authenticationInfo.newCounter,ctx.owner,stored.id,stored.counter).run();
  if(!changed.meta.changes)return denied();
  if(kind==='invite')return unlockInvites(ctx,sid,stored.id);
  if(kind==='lock'||kind==='unlock'){
    const {principal}=ctx;
    const proof='EXISTS(SELECT 1 FROM auth_sessions JOIN auth_keys ON auth_keys.id=? AND auth_keys.owner=? WHERE auth_sessions.id=? AND principal=? AND expires>?)';
    const args=[stored.id,ctx.owner,sid,principal,now()];
    const [bound]=await db.batch([
      db.prepare('UPDATE auth_sessions SET credential=? WHERE id=? AND '+proof).bind(stored.id,sid,...args),
      kind==='lock'?db.prepare('INSERT OR IGNORE INTO auth_password_locks(principal) SELECT ? WHERE '+proof).bind(principal,...args):
        db.prepare('DELETE FROM auth_password_locks WHERE principal=? AND '+proof).bind(principal,...args),
      ...(kind==='lock'&&principal==='owner'?[db.prepare('DELETE FROM auth_invite_grants WHERE credential IS NULL AND '+proof).bind(...args)]:[]),
      db.prepare('DELETE FROM auth_sessions WHERE principal=? AND credential IS NULL AND EXISTS(SELECT 1 FROM auth_password_locks WHERE principal=?)').bind(principal,principal)
    ]);
    if(!bound.meta.changes)return unauthorized();
    return reply({ok:true,passwordDisabled:kind==='lock'},200,[setCookie(CHALLENGE,'',0)]);
  }
  return start(ctx,stored.id);
}

const passwordDisabled=async ctx=>!!await ctx.db.prepare('SELECT 1 FROM auth_password_locks WHERE principal=?').bind(ctx.principal).first();
const userName=value=>typeof value==='string'?value.trim():'';
const validName=name=>/^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/.test(name)&&!/^(nemo|admin|owner)$/i.test(name);

// v1 stored PBKDF2(password) directly. Never accept that verifier as a login
// credential. New accounts do the expensive step in the browser, then use
// another independent salt and a second derivation before storing anything.
const validKey=value=>typeof value==='string'&&/^[-_A-Za-z0-9]{43}$/.test(value)&&base64url.encode(base64url.decode(value))===value;
const v2Prefix='v2.';
async function derivePassword(bytes,salt,iterations){
  const key=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:base64url.decode(salt),iterations},key,256);
  return new Uint8Array(bits);
}
const serverProof=(clientKey,salt)=>derivePassword(base64url.decode(clientKey),salt,5000);
async function legacyProof(password,salt){
  try{return await derivePassword(enc.encode(password),salt,600000)}
  catch(error){
    if(error?.name!=='NotSupportedError')throw error;
    throw fail('Die frühere Passwortprüfung ist hier nicht verfügbar. Öffne zur Registrierung den ursprünglichen Einladungslink erneut. Bei einem bestehenden Konto kannst du einen eingerichteten Passkey nutzen.',409);
  }
}
async function memberOptions(req,ctx,body){
  await rateLimit(req,ctx,'member-options',90);
  const name=userName(body.username).toLowerCase().slice(0,32);
  // Unknown names get a stable, indistinguishable salt. The compatibility
  // option is installation-wide and never signals a particular user's format.
  const dummy=await digest(JSON.stringify(['member/salt',await installation(ctx.db),name]));
  const [member,legacy]=await ctx.db.batch([
    ctx.db.prepare("SELECT salt FROM auth_members WHERE username=? AND verifier GLOB 'v2.*'").bind(name),
    ctx.db.prepare("SELECT 1 FROM auth_members WHERE verifier NOT GLOB 'v2.*' LIMIT 1")
  ]);
  return reply({salt:member.results[0]?.salt||dummy,legacy:!!legacy.results.length});
}
async function passwordLogin(req,ctx,body){
  const {db}=ctx,name=userName(body.username),password=body.password;
  // Bound the total cost of verification per address, independently of names.
  // A successful login must never reset another account's failed attempts.
  await rateLimit(req,ctx,'password-total',60);
  const bucket=await rateLimit(req,ctx,'password/'+(name||'nemo').toLowerCase().slice(0,32),10);
  const denied=()=>fail('Anmeldung fehlgeschlagen. Prüfe deine Angaben oder nutze deinen Passkey.',401);
  const hasPassword=typeof password==='string'&&password.length>0&&password.length<=4096;
  if(name&&!/^nemo$/i.test(name)){
    if(!validName(name))return denied();
    const user=await db.prepare('SELECT * FROM auth_members WHERE username=?').bind(name).first();
    const modern=user?.verifier.startsWith(v2Prefix);
    if(body.clientKey!==undefined){
      if(password!==undefined||!validKey(body.clientKey))return denied();
      const [,salt,expected]=modern?user.verifier.split('.'):[null,random(),random()];
      const proof=await serverProof(body.clientKey,salt);
      if(!crypto.subtle.timingSafeEqual(proof,base64url.decode(expected))||!modern)return denied();
    }else{
      if(!hasPassword)return denied();
      const proof=await legacyProof(password,user?.salt||random());
      if(!user||modern||!crypto.subtle.timingSafeEqual(proof,base64url.decode(user.verifier)))return denied();
    }
    ctx=memberContext(ctx,user);
  }else if(!hasPassword||body.clientKey!==undefined||!crypto.subtle.timingSafeEqual(await hash(password),await hash(ctx.appPassword)))return denied();
  if(await passwordDisabled(ctx))return denied();
  await db.prepare('DELETE FROM auth_attempts WHERE bucket=?').bind(bucket).run();
  return start(ctx);
}
async function join(req,ctx,body){
  const {db}=ctx;
  await rateLimit(req,ctx,'join',15);
  const username=userName(body.username);
  if(!validName(username))return fail('Wähle einen Namen mit 3 bis 32 Zeichen aus Buchstaben, Ziffern, Punkt, Bindestrich oder Unterstrich. Nemo, Admin und Owner sind reserviert.');
  const modern=body.clientKey!==undefined||body.clientSalt!==undefined;
  if(modern&&(!validKey(body.clientKey)||!validKey(body.clientSalt)||body.password!==undefined))
    return fail('Ungültige Kontodaten. Öffne den Einladungslink erneut.');
  if(!modern&&(typeof body.password!=='string'||body.password.length<15||body.password.length>256||!body.password.trim()))
    return fail('Verwende ein Passwort mit 15 bis 256 Zeichen.');
  const invalid=()=>fail('Diese Einladung ist ungültig, abgelaufen oder bereits verwendet.',410);
  if(typeof body.invite!=='string'||!/^[-_a-zA-Z0-9]{43}$/.test(body.invite))return invalid();
  const code=await digest(body.invite);
  const valid=()=>db.prepare('SELECT 1 FROM auth_invites WHERE digest=? AND expires>?').bind(code,now()).first();
  if(!await valid())return invalid();
  const id=crypto.randomUUID(),handle=random(),salt=modern?body.clientSalt:random();
  const serverSalt=random();
  const verifier=modern?v2Prefix+serverSalt+'.'+base64url.encode(await serverProof(body.clientKey,serverSalt)):
    base64url.encode(await legacyProof(body.password,salt));
  // Keep the link usable on a name collision. Validate it again inside the
  // transaction so two registrations cannot both consume the same invite.
  const [inserted]=await db.batch([
    db.prepare(`INSERT OR IGNORE INTO auth_members(id,username,handle,salt,verifier,created,model_access)
      SELECT ?,?,?,?,?,?,model_access FROM auth_invites WHERE digest=? AND expires>?`).bind(id,username,handle,salt,verifier,now(),code,now()),
    db.prepare('DELETE FROM auth_invites WHERE digest=? AND EXISTS(SELECT 1 FROM auth_members WHERE id=?)').bind(code,id)
  ]);
  if(!inserted.meta.changes)return await valid()?fail('Dieser Benutzername ist bereits vergeben.',409):invalid();
  return start(memberContext(ctx,{id,username,handle}));
}
// A grant belongs to one open settings pane. It never renews the session or
// authorizes passkey management, even if the session is refreshed meanwhile.
const inviteLocked=()=>fail('Bitte entsperre die Einladungen erneut.',403);
async function unlockInvites(ctx,sid,credential=null){
  const grant=random(),time=now();
  const created=await ctx.db.prepare(`INSERT INTO auth_invite_grants(digest,sid,credential,expires)
    SELECT ?,id,?,MIN(expires,?) FROM auth_sessions WHERE id=? AND principal='owner' AND expires>?
    AND ((? IS NULL AND NOT EXISTS(SELECT 1 FROM auth_password_locks WHERE principal='owner'))
      OR EXISTS(SELECT 1 FROM auth_keys WHERE owner=? AND id=?))`)
    .bind(await digest(grant),credential,time+INVITE_UNLOCK_TIME,sid,time,credential,ctx.owner,credential).run();
  if(!created.meta.changes)return inviteLocked();
  return reply({grant,ttl:INVITE_UNLOCK_TIME},200,credential?[setCookie(CHALLENGE,'',0)]:[]);
}
async function manageInvites(req,ctx,action,body,session,appPassword){
  if(ctx.principal!=='owner')return fail('Nur der Eigentümer darf Einladungen verwalten.',403);
  const db=ctx.db,sid=session.id;
  if(action==='invites/password'){
    if(await passwordDisabled(ctx))return fail('Das Passwort ist gesperrt. Verwende deinen Passkey.',403);
    // Share both limits with ordinary owner logins.
    await rateLimit(req,ctx,'password-total',60);
    const bucket=await rateLimit(req,ctx,'password/nemo',10);
    const {password}=body;
    if(typeof password!=='string'||!password||password.length>4096||
      !crypto.subtle.timingSafeEqual(await hash(password),await hash(appPassword)))
      return fail('Das Passwort stimmt nicht.',403);
    await db.prepare('DELETE FROM auth_attempts WHERE bucket=?').bind(bucket).run();
    return unlockInvites(ctx,sid);
  }
  if(action==='invites/options'){
    await rateLimit(req,ctx,'passkey',40);
    return options(ctx,'invite',sid);
  }
  if(action==='invites/finish')return complete(req,ctx,'invite',sid,body);
  if(!validKey(body.grant))return inviteLocked();
  const grantHash=await digest(body.grant);
  if(action==='invites/lock'){
    await db.prepare('DELETE FROM auth_invite_grants WHERE digest=? AND sid=?').bind(grantHash,sid).run();
    return reply({ok:true});
  }
  // Check authorization inside the statement too, so a concurrent logout,
  // manual lock or removed credential cannot leave a window for a write.
  const allowed=`EXISTS(SELECT 1 FROM auth_invite_grants g JOIN auth_sessions s ON s.id=g.sid
    WHERE g.digest=? AND g.sid=? AND s.principal='owner' AND g.expires>? AND s.expires>?
    AND ((g.credential IS NULL AND NOT EXISTS(SELECT 1 FROM auth_password_locks WHERE principal='owner'))
      OR EXISTS(SELECT 1 FROM auth_keys WHERE owner=? AND id=g.credential)))`;
  const scope=[grantHash,sid,now(),now(),ctx.owner];
  async function authorized(statement){
    const [check,result]=await db.batch([db.prepare('SELECT 1 WHERE '+allowed).bind(...scope),statement]);
    if(!check.results.length)throw inviteLocked();
    return result;
  }
  if(action==='invites'){
    const {results}=await authorized(db.prepare(`SELECT id,expires,model_access AS modelAccess FROM auth_invites
      WHERE expires>? AND ${allowed} ORDER BY expires DESC`).bind(now(),...scope));
    return reply({invites:results});
  }
  if(action==='invites/revoke'&&typeof body.id==='string'){
    const removed=await authorized(db.prepare('DELETE FROM auth_invites WHERE id=? AND expires>? AND '+allowed).bind(body.id,now(),...scope));
    return reply({ok:true,revoked:removed.meta.changes===1});
  }
  if(action!=='invites/create')return fail('Ungültige Einladung.');
  const {modelAccess}=body;
  if(!['own','shared'].includes(modelAccess))return fail('Wähle den Modellzugang. Lade bei Bedarf die Seite neu.');
  const token=random(),id=crypto.randomUUID(),expires=now()+86400;
  const result=await authorized(db.prepare(`INSERT INTO auth_invites(id,digest,expires,model_access)
    SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM auth_invites WHERE expires>?)<30 AND ${allowed}`)
    .bind(id,await digest(token),expires,modelAccess,now(),...scope));
  if(!result.meta.changes)return fail('Es sind bereits 30 Einladungen offen. Widerrufe zuerst einen Link.',409);
  return reply({token,id,expires,modelAccess},201);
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
    let ctx=await context(env,url.origin);
    const {db}=ctx;
    if(action==='refresh')return await refresh(req,ctx);
    if(action==='member/options')return await memberOptions(req,ctx,body);
    if(action==='login')return await passwordLogin(req,{...ctx,appPassword:env.APP_PASSWORD},body);
    if(action==='join')return await join(req,ctx,body);
    if(action==='passkey/options'){
      await rateLimit(req,ctx,'passkey',40);
      return await options(ctx,'login','');
    }
    if(action==='passkey/login')return await complete(req,ctx,'login','',body);
    const session=await verified(req,ctx);
    if(session&&session.principal!==expectedAccount(req))return changedAccount();
    if(session&&session.principal!=='owner'){
      const user=await db.prepare('SELECT id,username,handle FROM auth_members WHERE id=?').bind(session.principal).first();
      if(!user)return unauthorized();
      ctx=memberContext(ctx,user);
    }
    const {owner,principal}=ctx;
    if(action==='logout'){
      const token=cookie(req,REFRESH);
      const digest=token?await fingerprint(ctx,token):'';
      // A lost refresh response may leave only the previous cookie in the browser.
      // It can revoke its own session, never sign in or cross an account boundary.
      const matches='(token=? OR id=(SELECT sid FROM auth_spent WHERE token=?))';
      const target=digest&&await db.prepare('SELECT principal FROM auth_sessions WHERE '+matches)
        .bind(digest,digest).first();
      if(target&&target.principal!==expectedAccount(req))return changedAccount();
      const revoked=await db.prepare('DELETE FROM auth_sessions WHERE (id=? OR '+matches+') AND principal=? RETURNING id')
        .bind(session?.id||'',digest,digest,expectedAccount(req)).all();
      if(env.BROWSER?.closeSession)for(const {id} of revoked.results){
        const tabs=await db.prepare('DELETE FROM auth_browsers WHERE sid=? RETURNING session').bind(id).all();
        await Promise.allSettled(tabs.results.map(tab=>env.BROWSER.closeSession(tab.session)));
      }
      return reply({ok:true},200,[ACCESS,REFRESH,CHALLENGE].map(name=>setCookie(name,'',0))
        .concat(['__Host-nemo-gh','__Host-nemo-gh-flow'].map(name=>name+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax')));
    }
    if(!session)return unauthorized();
    if(action==='invites'||action.startsWith('invites/'))return await manageInvites(req,ctx,action,body,session,env.APP_PASSWORD);
    if(action==='keys'){
      const keys=(await db.prepare('SELECT id,created,name FROM auth_keys WHERE owner=? ORDER BY created').bind(owner).all()).results;
      return reply({keys,fresh:now()-session.created<=300,username:ctx.username,account:principal,passwordDisabled:await passwordDisabled(ctx)});
    }
    if(action==='password/options'||action==='password/finish'){
      if(typeof body.disabled!=='boolean')return fail('Bitte wähle den Anmeldemodus.');
      const kind=body.disabled?'lock':'unlock';
      if(action==='password/options')return await options(ctx,kind,session.id);
      return await complete(req,ctx,kind,session.id,body);
    }
    if(now()-session.created>300)return fail('Melde dich zum Verwalten der Passkeys bitte neu an.',403);
    if(action==='register/options')return await options(ctx,'register',session.id);
    if(action==='register/finish')return await complete(req,ctx,'register',session.id,body);
    if(action==='keys/remove'&&typeof body.id==='string'){
      const [removed]=await db.batch([
        db.prepare(`DELETE FROM auth_keys WHERE id=? AND owner=? AND
          (NOT EXISTS(SELECT 1 FROM auth_password_locks WHERE principal=?) OR EXISTS(SELECT 1 FROM auth_keys WHERE owner=? AND id<>?))`)
          .bind(body.id,owner,principal,owner,body.id),
        db.prepare('DELETE FROM auth_sessions WHERE credential=? AND principal=? AND NOT EXISTS(SELECT 1 FROM auth_keys WHERE id=?)').bind(body.id,principal,body.id)
      ]);
      if(!removed.meta.changes)return fail('Passkey nicht verfügbar. Bei gesperrtem Passwort muss mindestens ein Passkey bleiben.',409);
      return reply({ok:true,loggedOut:body.id===session.credential});
    }
    return fail('Unbekannte Aktion.',404);
  }catch(error){
    if(error instanceof Response)return error;
    // Never log a request body, an account name or a raw exception.
    const reason=/^D1_/.test(error?.message)?'D1':error instanceof DOMException?'WebCrypto':'internal';
    console.error('Nemo Auth',['login','join','member/options'].includes(action)?action:'session',reason);
    return fail('Anmeldung derzeit nicht möglich. Bitte versuche es später erneut.',503);
  }
}

export async function cleanAuth(env){
  if(!env.DB||!env.APP_PASSWORD)return;
  // Run once per hour, including on installations with no active sessions.
  await installation(env.DB);
  await env.DB.batch(['auth_browsers','auth_spent','auth_sessions','auth_attempts','auth_challenges','auth_invites','auth_invite_grants'].map(
    table=>env.DB.prepare('DELETE FROM '+table+' WHERE expires<=?').bind(now())));
}
