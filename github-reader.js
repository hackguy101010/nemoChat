import { account, apiHeaders, issue, json, limitError, requireGrant } from './github-account.js';
import { change } from './github-changes.js';
import { validRepository } from './docs-mcp.js';

const maxFile = 512 * 1024;
const sha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const encode = value => new TextEncoder().encode(value);
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

// GitHub supplies RSA private keys in PKCS#1. WebCrypto expects a PKCS#8 envelope.
function keyBytes(pem){
  const match=pem.trim().replace(/\\n/g,'\n').match(/^-----BEGIN (RSA )?PRIVATE KEY-----([\s\S]+?)-----END \1PRIVATE KEY-----$/);
  if(!match)throw new Error('PEM');
  const bytes=Uint8Array.from(atob(match[2].replace(/\s/g,'')),c=>c.charCodeAt(0));
  if(!match[1])return bytes;
  const length=n=>[0x82,n>>8,n&255];
  const prefix=[2,1,0,48,13,6,9,42,134,72,134,247,13,1,1,1,5,0,4,...length(bytes.length)];
  return Uint8Array.from([48,...length(bytes.length+prefix.length),...prefix,...bytes]);
}

async function appJwt(env){
  const now=Math.floor(Date.now()/1000);
  const part=value=>base64url(encode(JSON.stringify(value)));
  const input=part({alg:'RS256',typ:'JWT'})+'.'+part({iss:env.GITHUB_CLIENT_ID,iat:now-60,exp:now+480});
  const alg='RSASSA-PKCS1-v1_5';
  const key=await crypto.subtle.importKey('pkcs8',keyBytes(env.GITHUB_PRIVATE_KEY),{name:alg,hash:'SHA-256'},false,['sign']);
  return input+'.'+base64url(new Uint8Array(await crypto.subtle.sign(alg,key,encode(input))));
}

async function bounded(response,limit){
  const reader=response.body.getReader(), chunks=[];
  let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>limit)throw issue(413,'Zu groß für die Vorschau. Öffne den Eintrag direkt auf GitHub.');
      chunks.push(value);
    }
  }finally{await reader.cancel().catch(()=>{})}
  const out=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length}
  return out;
}

// OAuth sessions have a per-repository policy. Legacy installation tokens remain read-only.
export async function readGitHub(req,env,coding=null){
  const input=coding?coding.input:await req.json().catch(()=>null);
  const {repo,action,oid,branch=''}=input||{};
  const changing=action==='propose'||action==='commit'||(coding&&action==='review');
  if(!validRepository(repo)||!changing&&!['open','tree','file'].includes(action)||
    (!changing&&action!=='open'&&!sha(oid))||typeof branch!=='string'||branch.length>255||/[\x00-\x20\x7f]/.test(branch))
    return issue(400,'Prüfe Repository und Branch.');
  const signal=AbortSignal.any([req.signal,AbortSignal.timeout(action==='propose'?150000:25000)]);
  const headers=apiHeaders();
  const signed=!env.GITHUB_CLIENT_SECRET&&String(env.GITHUB_REPOSITORIES||'').split(',').some(name=>name.trim().toLowerCase()===repo.toLowerCase());
  const base='https://api.github.com/repos/'+repo;
  async function get(suffix,raw=false){
    const res=await fetch(base+suffix,{redirect:'manual',signal,headers:raw?{...headers,Accept:'application/vnd.github.raw+json'}:headers});
    if(!res.ok){
      await res.body?.cancel();
      if(res.status===429||res.headers.get('x-ratelimit-remaining')==='0'||res.status===403&&res.headers.has('retry-after'))throw limitError(res);
      if(res.status===404)throw issue(404,'Repository, Branch oder Datei nicht gefunden. Prüfe bei privaten Repositories auch die Freigabe.');
      if(res.status===409)throw issue(409,'Dieses Repository enthält noch keinen lesbaren Commit.');
      if(res.status===401||res.status===403)throw issue(403,'GitHub verweigert den Lesezugriff. Prüfe die App-Freigabe.');
      if(res.status>=300&&res.status<400)throw issue(400,'Das Repository wurde verschoben. Verwende den aktuellen Namen.');
      throw issue(502,'GitHub konnte die Anfrage nicht beantworten.');
    }
    const bytes=await bounded(res,raw?maxFile:5*1024*1024);
    if(raw)return bytes;
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  try{
    const user=await account(req,env);
    if(user){
      requireGrant(user,repo);
      headers.Authorization='Bearer '+user.token;
    }else if(changing||input.connected){
      return issue(403,'Die Sitzung fehlt oder ist abgelaufen. Melde dich erneut bei GitHub an.');
    }
    if(changing)return await change(input,user,env,get,signal,coding);
    if(signed){
      const installation=env.GITHUB_INSTALLATION_ID;
      if(!/^[1-9]\d*$/.test(installation)||!env.GITHUB_CLIENT_ID||!env.GITHUB_PRIVATE_KEY)
        return issue(503,'Die GitHub App ist unvollständig eingerichtet.');
      let jwt;
      try{jwt=await appJwt(env)}catch{return issue(503,'Prüfe den privaten Schlüssel der GitHub App im Worker.')}
      const res=await fetch('https://api.github.com/app/installations/'+installation+'/access_tokens',{
        method:'POST',redirect:'manual',signal,headers:{...headers,Authorization:'Bearer '+jwt,'Content-Type':'application/json'},
        body:JSON.stringify({repositories:[repo.split('/')[1]],permissions:{contents:'read'}})
      });
      if(!res.ok){
        await res.body?.cancel();
        if(res.status===429||res.headers.get('x-ratelimit-remaining')==='0'||res.headers.has('retry-after'))return limitError(res);
        return issue(403,'Prüfe Installation und Repository-Freigabe der GitHub App.');
      }
      const {token}=await res.json();
      if(!token)return issue(502,'GitHub hat keinen Zugriff gewährt.');
      headers.Authorization='Bearer '+token;
    }
    if(action==='file'){
      const bytes=await get('/git/blobs/'+oid,true);
      let text;
      try{text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:!!coding}).decode(bytes)}catch{}
      if(text===undefined||text.includes('\0'))return issue(415,'Vorschau nur für UTF-8-Textdateien.');
      return json({text});
    }
    let snapshot={},treeId=oid;
    if(action==='open'){
      const ref=branch||(await get('')).default_branch;
      const [head]=await get('/commits?per_page=1&sha='+encodeURIComponent(ref));
      if(!sha(head?.sha)||!sha(head?.commit?.tree?.sha))return issue(404,'Kein lesbarer Commit für diesen Branch.');
      snapshot={ref,commit:head.sha,title:String(head.commit.message||'').split(/\r?\n/)[0].slice(0,200)};
      treeId=head.commit.tree.sha;
    }
    const data=await get('/git/trees/'+treeId);
    if(data.sha!==treeId||!Array.isArray(data.tree))return issue(502,'GitHub lieferte keinen passenden Dateibaum.');
    const entries=data.tree.filter(e=>sha(e.sha)&&typeof e.path==='string').map(e=>({
      name:e.path,oid:e.sha,size:e.size,
      kind:e.type==='tree'?'tree':e.type==='blob'&&['100644','100755'].includes(e.mode)?'file':'link'
    }));
    return json({...snapshot,entries,truncated:!!data.truncated});
  }catch(error){
    if(error instanceof Response)return error;
    return signal.aborted?issue(504,'GitHub hat zu lange gebraucht. Bitte erneut versuchen.'):issue(502,'GitHub ist derzeit nicht erreichbar.');
  }
}
