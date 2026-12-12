import { validRepository } from './docs-mcp.js';

const encoder=new TextEncoder();
const sessionName='__Host-nemo-gh',flowName='__Host-nemo-gh-flow';
const base64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random=()=>base64(crypto.getRandomValues(new Uint8Array(32)));
const digest=value=>crypto.subtle.digest('SHA-256',encoder.encode(value));
const now=()=>Math.floor(Date.now()/1000);
const cookie=(name,value,seconds)=>name+'='+value+'; Max-Age='+seconds+'; Path=/; Secure; HttpOnly; SameSite=Lax';
const readCookie=(req,name)=>(req.headers.get('cookie')||'').split(/;\s*/).find(s=>s.startsWith(name+'='))?.slice(name.length+1);
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&
  /^[\x20-\x7e]+$/.test(a)&&crypto.subtle.timingSafeEqual(encoder.encode(a),encoder.encode(b));
export const enabled=env=>!!(env.GITHUB_CLIENT_ID&&env.GITHUB_CLIENT_SECRET&&env.DB);
export const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{'cache-control':'no-store',...extra}});
export const issue=(status,error)=>json({error},status);
export const apiHeaders=token=>({'User-Agent':'NemoChat','Accept':'application/vnd.github+json',
  'X-GitHub-Api-Version':'2026-03-10',...(token?{Authorization:'Bearer '+token}:{})});

export function limitError(res){
  const wait=Number(res.headers.get('retry-after'));
  const reset=wait>0?now()+Math.ceil(wait):Number(res.headers.get('x-ratelimit-reset'));
  const retryAt=(reset>now()?reset:now()+60)*1000;
  return json({error:'GitHub begrenzt die Anfragen.',retryAt},429);
}

async function sign(secret,value){
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return base64(await crypto.subtle.sign('HMAC',key,encoder.encode(JSON.stringify(value))));
}
const callback=req=>new URL('/api/github/callback',req.url).href;
async function flowState(env,req,verifier,expires){
  return sign(env.GITHUB_CLIENT_SECRET,['oauth',verifier,expires,callback(req),env.APP_PASSWORD]);
}
async function begin(req,env){
  const verifier=random(),expires=now()+600;
  const state=await flowState(env,req,verifier,expires);
  const params=new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,redirect_uri:callback(req),state,
    code_challenge:base64(await digest(verifier)),code_challenge_method:'S256'});
  return json({url:'https://github.com/login/oauth/authorize?'+params},200,
    {'Set-Cookie':cookie(flowName,verifier+'.'+expires,600)});
}

async function prepare(db){
  await db.prepare("CREATE TABLE IF NOT EXISTS github_sessions(id TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL, grants TEXT NOT NULL DEFAULT '{}')").run();
}
async function sessionKey(env,sid){
  const raw=await digest(JSON.stringify(['session',sid,env.APP_PASSWORD,env.GITHUB_CLIENT_SECRET]));
  return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
}
async function sessionId(sid){return base64(await digest(sid))}
async function forget(req,env){
  const sid=readCookie(req,sessionName);
  if(sid)await env.DB.prepare('DELETE FROM github_sessions WHERE id=?').bind(await sessionId(sid)).run();
}

export async function finishGitHub(req,env){
  const headers=new Headers({'cache-control':'no-store','referrer-policy':'no-referrer',
    'content-type':'text/html; charset=utf-8','content-security-policy':"default-src 'none'; frame-ancestors 'none'"});
  const page=(text,status)=>new Response('<!doctype html><html lang="de"><meta name="viewport" content="width=device-width"><title>Nemo Chat · GitHub</title><h2>Nemo Chat · GitHub</h2><p>'+text+'</p><p>Schließe diesen Tab und kehre zu Nemo zurück.</p></html>',{status,headers});
  try{
    const params=new URL(req.url).searchParams;
    const [verifier,until]=(readCookie(req,flowName)||'').split('.');
    if(!enabled(env)||!verifier||!(Number(until)>now())||
      !same(params.get('state'),await flowState(env,req,verifier,Number(until))))
      return page('Die Anmeldung ist ungültig oder abgelaufen. Bitte starte sie erneut.',400);
    headers.append('Set-Cookie',cookie(flowName,'',0));
    const code=params.get('code');
    if(!code||params.has('error'))return page('Anmeldung abgebrochen.',400);
    const signal=AbortSignal.timeout(20000);
    const result=await fetch('https://github.com/login/oauth/access_token',{method:'POST',redirect:'error',signal,
      headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,
        code,code_verifier:verifier,redirect_uri:callback(req)})});
    if(!result.ok)throw Error();
    const {access_token:token,expires_in:ttl}=await result.json();
    if(!token)throw Error();
    const user=await fetch('https://api.github.com/user',{headers:apiHeaders(token),redirect:'error',signal});
    if(!user.ok)throw Error();
    const {login}=await user.json();
    if(!login)throw Error();
    const sid=random(),iv=crypto.getRandomValues(new Uint8Array(12)),duration=Math.min(28800,Number(ttl)||28800);
    const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv},await sessionKey(env,sid),encoder.encode(JSON.stringify({token,login})));
    const data=btoa(String.fromCharCode(...iv,...new Uint8Array(bytes)));
    await prepare(env.DB);
    await forget(req,env);
    await env.DB.prepare('DELETE FROM github_sessions WHERE expires<=?').bind(now()).run();
    await env.DB.prepare('INSERT INTO github_sessions(id,expires,data) VALUES(?,?,?)').bind(await sessionId(sid),now()+duration,data).run();
    headers.append('Set-Cookie',cookie(sessionName,sid,duration));
    return page('Du bist angemeldet. In Nemo kannst du jetzt Repositories auswählen und Rechte vergeben.',200);
  }catch{return page('Die Verbindung ist fehlgeschlagen. Prüfe die GitHub-App und die Callback-Adresse.',502)}
}

export async function account(req,env){
  const sid=readCookie(req,sessionName);
  if(!enabled(env)||!sid)return null;
  const id=await sessionId(sid);
  const row=await env.DB.prepare('SELECT data,grants,expires FROM github_sessions WHERE id=? AND expires>?').bind(id,now()).first();
  if(!row)return null;
  try{
    const bytes=Uint8Array.from(atob(row.data),c=>c.charCodeAt(0));
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},await sessionKey(env,sid),bytes.slice(12));
    return {...JSON.parse(new TextDecoder().decode(raw)),id,grants:JSON.parse(row.grants),expires:row.expires,
      proof:value=>sign(env.GITHUB_CLIENT_SECRET,[id,value])};
  }catch{return null}
}

export function requireGrant(user,repo,operation='read'){
  const rights=user?.grants[repo.toLowerCase()];
  if(!rights?.read||!['read','edit','create','delete'].includes(operation)||rights[operation]!==true)
    throw issue(403,'Für diese Aktion fehlt die Freigabe. Prüfe die Rechte in Nemo.');
}

async function discover(user,req){
  const signal=AbortSignal.any([req.signal,AbortSignal.timeout(25000)]);
  const repos=[];
  async function pages(path,key){
    const rows=[];
    for(let page=1;page<=10;page++){
      const res=await fetch('https://api.github.com/user/installations'+path+'?per_page=100&page='+page,
        {headers:apiHeaders(user.token),signal,redirect:'error'});
      if(res.status===429||res.headers.get('x-ratelimit-remaining')==='0'&&!res.ok)throw limitError(res);
      if(!res.ok)throw issue(403,'Prüfe die App-Installation und melde dich erneut an.');
      const data=await res.json();
      rows.push(...data[key]);
      if(rows.length>=data.total_count||data[key].length<100)return rows;
    }
    throw issue(413,'Zu viele Einträge. Grenze die GitHub-App auf ausgewählte Repositories ein.');
  }
  for(const install of await pages('','installations')){
    if(install.suspended_at||!Number.isSafeInteger(install.id))continue;
    for(const entry of await pages('/'+install.id+'/repositories','repositories')){
      const name=entry.full_name;
      if(!validRepository(name))continue;
      const write=install.permissions?.contents==='write'&&entry.permissions?.push!==false;
      repos.push({name,write,ticket:await user.proof(['repo',name,write])});
    }
  }
  return json({repos});
}

export async function manageAccount(req,env){
  try{
    const input=await req.json().catch(()=>({}));
    if(!enabled(env))return input?.action==='status'?json({enabled:false}):issue(400,'GitHub-Anmeldung ist nicht eingerichtet.');
    if(input.action==='login')return begin(req,env);
    if(input.action==='logout'){
      await forget(req,env);
      return json({ok:true},200,{'Set-Cookie':cookie(sessionName,'',0)});
    }
    const user=await account(req,env);
    if(input.action==='status')return json({enabled:true,login:user?.login,expires:user?.expires,grants:user?.grants});
    if(!user)throw issue(403,'Bitte melde dich bei GitHub an.');
    if(input.action==='list')return await discover(user,req);
    if(input.action!=='grant'||!validRepository(input.name))throw issue(400,'Ungültige Auswahl.');
    const {name,ticket,write}=input,grants={...user.grants},key=name.toLowerCase();
    if(input.read===false)delete grants[key];
    else{
      if(typeof write!=='boolean'||input.read!==true||!same(ticket,await user.proof(['repo',name,write])))
        throw issue(403,'Bitte wähle ein freigegebenes Repository aus der Liste.');
      grants[key]={name,read:true,edit:write&&input.edit===true,create:write&&input.create===true,delete:write&&input.delete===true};
    }
    const result=await env.DB.prepare('UPDATE github_sessions SET grants=? WHERE id=? AND grants=? AND expires>?')
      .bind(JSON.stringify(grants),user.id,JSON.stringify(user.grants),now()).run();
    if(!result.meta.changes)throw issue(409,'Die Sitzung wurde geändert. Öffne GitHub erneut.');
    return json({grants});
  }catch(err){return err instanceof Response?err:issue(502,'GitHub-Konto konnte nicht geladen werden.')}
}
