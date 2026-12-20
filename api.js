import { forwardReply } from './chat-reply.js';
import { synthesizeSpeech } from './speech.js';
import { Hono } from 'hono';
import { cloudBrowser } from './cloud-browser.js';
import { accountSession, changedAccount, modelEncryptionKey, unauthorized } from './auth.js';
import { manageAccount } from './github-account.js';
import { chatSshCommands } from './ssh-commands.js';
import { manageSshResource } from './ssh-resource.js';
import { handleTaskPush } from './task-push.js';
import { toolRoutes } from './tool-routes.js';
import { MODEL } from './providers.js';
import { handleMemories } from './memories.js';
import { handleModels, handleNvidiaKey, nvidiaConfigured, nvidiaEnvironment, isCustom, sendChat } from './custom-models.js';
import { readGitHub } from './github-reader.js';
import { handleProjects } from './projects.js';
import { handleProjectFiles } from './project-files.js';
import { chatShares } from './shares.js';
import { handleAgent,reserveBrowserModel } from './agent.js';
import { handleTaskPlans } from './task-plans.js';

export const api=new Hono();
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});

// New endpoints are owner-only unless explicitly reviewed for member use.
const memberPaths=new Set(['ping','sync','chat','models','nvidia-key','projects','project-files','memories','speech',
  'search','places','outlook','learn','deepwiki','cloudflare-docs','image','browser-product','browser-wikipedia','browser-page']
  .map(path=>'/api/'+path));
function memberEnvironment(env,{account,modelAccess}){
  // The account comes from the signed session. Use one private set of tables
  // per invited account. All user inputs remain bound SQL parameters.
  if(!/^[a-f0-9-]{36}$/.test(account))throw Error('Ungültiges Konto.');
  const prefix='member_'+account.replaceAll('-','')+'_';
  const names=/\b(chats|chats_upd|projects|project_files|project_file_parts|clear_project_files|memories|clear_project_memories|chat_models|nvidia_access)\b/g;
  const DB={
    prepare(sql){
      const scoped=sql.replace(names,word=>prefix+word);
      if(scoped===sql)throw Error('Nicht zugeordnete Kontodaten.');
      return env.DB.prepare(scoped);
    },
    batch:items=>env.DB.batch(items)
  };
  // Keep the owner's SSH, OAuth, task, agent and saved-reply bindings private.
  const shared=modelAccess==='shared';
  return {DB,memberModelKey:()=>modelEncryptionKey(env,account),ownNvidia:!shared,
    NVIDIA_API_KEY:shared?env.NVIDIA_API_KEY:undefined,AI:shared?env.AI:undefined,
    TAVILY_API_KEY:env.TAVILY_API_KEY,BROWSER:env.BROWSER};
}

const missingKey=()=>json({error:'Hinterlege unter Einstellungen → Modell & Antworten deinen NVIDIA-API-Schlüssel oder wähle ein eigenes API-Modell.'},422);
const unavailableKey=()=>json({error:'Dein NVIDIA-Schlüssel konnte nicht geladen werden. Prüfe ihn unter Einstellungen → Modell & Antworten.'},502);

api.use('*',async (c,next)=>{
  const req=c.req.raw;
  if((req.headers.has('origin')&&req.headers.get('origin')!==new URL(req.url).origin)||
      ['cross-site','same-site'].includes(req.headers.get('sec-fetch-site'))){
    return json({error:'Unzulässige Anfrage.'},403);
  }
  const session=await accountSession(req,c.env);
  if(!session)return unauthorized();
  if((req.headers.get('x-nemo-account')||'owner')!==session.account)return changedAccount();
  if(session.account!=='owner'){
    if(!memberPaths.has(new URL(req.url).pathname))return json({error:'Nur für das Eigentümerkonto verfügbar.'},403);
    c.env=memberEnvironment(c.env,session);
    if(c.env.ownNvidia&&c.req.path==='/api/image')return json({error:'Die Bilderzeugung über das zentrale Cloudflare-Konto ist nicht freigegeben.'},403);
  }
  c.set('ownerSession',session.id);
  await next();
});

api.on(['GET','POST'],'/agent',c=>handleAgent(c.req.raw,c.env));
api.on(['GET','PUT','DELETE'],'/memories',c=>handleMemories(c.req.raw,c.env));
api.on(['GET','PUT','DELETE'],'/models',c=>handleModels(c.req.raw,c.env));
api.on(['GET','PUT','DELETE'],'/nvidia-key',c=>handleNvidiaKey(c.req.raw,c.env));
api.post('/cloud-browser',c=>cloudBrowser(c.req.raw,c.env,c.get('ownerSession')));
api.post('/speech',async c=>{
  let env;
  try{env=await nvidiaEnvironment(c.env)}catch{return unavailableKey()}
  if(env.ownNvidia&&!env.NVIDIA_API_KEY)return json({error:'Für KI-Stimmen brauchst du einen eigenen NVIDIA-Schlüssel. Alternativ kannst du eine Browserstimme wählen.'},422);
  return synthesizeSpeech(c.req.raw,env);
});
api.route('/',toolRoutes);
api.all('/shares',c=>chatShares(c.req.raw,c.env,true));
api.post('/github',c=>readGitHub(c.req.raw,c.env));
api.post('/github/account',c=>manageAccount(c.req.raw,c.env));
api.on('ALL',['/github','/github/account'],()=>json({error:'Ungültige Anfrage.'},403));

api.on('GET',['/calendar-config','/gmail-config'],({env})=>{
  const clientId=env.GOOGLE_CLIENT_ID;
  if (!clientId) return json({enabled:false});
  if (!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId))
    return json({error:'Bitte prüfe die Google-Client-ID in Cloudflare.'},400);
  return json({enabled:true,clientId});
});

api.get('/drive-config',({env})=>{
  // Only public browser configuration belongs here. OAuth tokens never go through the Worker.
  const { GOOGLE_CLIENT_ID:clientId, GOOGLE_PROJECT_NUMBER:appId, GOOGLE_PICKER_API_KEY:apiKey }=env;
  if (!clientId || !appId || !apiKey) return json({enabled:false});
  if (!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId) ||
      !/^\d+$/.test(appId) || !/^AIza[\w-]{30,60}$/.test(apiKey))
    return json({error:'Bitte prüfe die Google-Einstellungen in Cloudflare.'},400);
  return json({enabled:true,clientId,appId:String(appId),apiKey});
});

api.all('/project-files',c=>handleProjectFiles(c.req.raw,c.env));
api.on('ALL',['/ssh-job','/ssh-access'],c=>chatSshCommands(c.req.raw,c.env.DB,c.env));
api.all('/ssh-resource',c=>manageSshResource(c.req.raw,c.env.DB,c.env));
api.all('/projects',c=>handleProjects(c.req.raw,c.env));
api.all('/task-push',c=>handleTaskPush(c.req.raw,c.env));
api.all('/task-plans',c=>handleTaskPlans(c.req.raw,c.env));
api.all('/ping',async({env})=>json({
  ok:true,nvidiaKey:await nvidiaConfigured(env),tavilyKey:!!env.TAVILY_API_KEY,sync:!!env.DB,model:MODEL
}));

api.get('/chat-reply',c=>forwardReply(c.env,c.req.query('id'),c.req.method,undefined,c.req.header('x-nemo-attempt')));
api.delete('/chat-reply',c=>forwardReply(c.env,c.req.query('id'),'DELETE'));

api.post('/chat',async c=>{
  const req=c.req.raw;
  let env=c.env;
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Ungültige Anfrage.' }, 400); }
  if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'Ungültige Anfrage.'},400);
  // A stale tab must not run a retired mode as an ordinary chat or saved reply.
  if(req.headers.has('x-nemo-assistant'))return json({error:'Bitte lade Nemo neu und öffne den KI-Agenten.'},403);
  // Browser decisions always return to the open agent for interactive approval.
  if(req.headers.has('x-nemo-agent-browser')&&(
    env.memberModelKey||req.headers.get('x-nemo-agent-browser')!=='1'||req.headers.get('origin')!==new URL(req.url).origin||
    !req.headers.has('x-nemo-agent-space')||!req.headers.has('x-nemo-agent-rev')||
    req.headers.has('x-nemo-reply')||Object.hasOwn(body,'_nemoTools')||
    !/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||'')))
    return json({error:'Browseraktionen des KI-Agenten brauchen den geöffneten Chat.'},403);
  body.model ||= MODEL;
  if(req.headers.has('x-nemo-agent-browser')&&body.model!==MODEL)
    return json({error:'Für den Agentenbrowser ist nur das vorgesehene Modell erlaubt.'},403);
  if(!isCustom(body.model)){
    try{env=await nvidiaEnvironment(env)}catch{return unavailableKey()}
    if(!env.NVIDIA_API_KEY)return env.ownNvidia?missingKey():json({error:'NVIDIA_API_KEY ist in Cloudflare nicht gesetzt.'},500);
  }
  if(req.headers.has('x-nemo-agent-browser')){
    const failure=await reserveBrowserModel(c.env,req);
    if(failure){
      if(failure.status===429)failure.headers.set('x-nemo-agent-limit','1');
      return failure;
    }
  }
  const replyId=req.headers.get('x-nemo-reply');
  if(replyId&&env.CHAT_REPLIES&&body.stream===true)
    return forwardReply(env,replyId,'POST',JSON.stringify(body));
  delete body._nemoTools;
  let up;
  try {
    up = await sendChat(env, body, req.signal);
  } catch { return json({ error: 'Der Modellanbieter ist nicht erreichbar.' }, 502); }
  if(env.memberModelKey&&!isCustom(body.model)&&!up.ok){
    // Keep provider diagnostics, which may contain parts of a key, on the server.
    await up.body?.cancel().catch(()=>{});
    if(up.status===401||up.status===403)return json({error:env.ownNvidia?
      'NVIDIA hat den Zugriff abgelehnt. Prüfe deinen API-Schlüssel und die Modellfreigabe.':
      'NVIDIA hat den geteilten Zugang abgelehnt. Bitte informiere den Eigentümer.'},422);
    return json({error:'NVIDIA konnte die Anfrage nicht verarbeiten (HTTP '+up.status+').'},up.status>=400?up.status:502);
  }
  const headers = new Headers({ 'content-type': up.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' });
  const retryAfter = up.headers.get('retry-after');
  if (retryAfter !== null) headers.set('retry-after', retryAfter);
  return new Response(up.body, { status: up.status, headers });
});

api.post('/sync',async c=>{
  const req=c.req.raw,env=c.env;
  if (!env.DB) return json({ error: 'D1-Datenbank (Binding DB) ist nicht eingerichtet.' }, 500);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'Ungültige Anfrage.' }, 400); }
  if(!b||typeof b!=='object'||Array.isArray(b))return json({error:'Ungültige Anfrage.'},400);
  const since=Number(b.since??0),after=b.after??'',now=Date.now();
  const rows=b.chats??[];
  if(!Number.isSafeInteger(since)||since<0||typeof after!=='string'||after.length>40||
     !Array.isArray(rows)||rows.length>60)return json({error:'Ungültige Synchronisierungsanfrage.'},400);
  const encoder=new TextEncoder();
  for(const row of rows){
    if(!row||typeof row.id!=='string'||!row.id||row.id.length>40||!Number.isSafeInteger(row.ts)||row.ts<0)
      return json({error:'Ungültige Chatkennung oder Änderungszeit.'},400);
    if(row.del===1||row.del===true)continue;
    if(row.del||typeof row.data!=='string')return json({error:'Ungültige Chatdaten.'},400);
    if(encoder.encode(row.data).length>1900000)return json({error:'Der Chat ist zu groß für die Synchronisierung.'},413);
    let data;
    try{data=JSON.parse(row.data)}catch{}
    if(!Array.isArray(data?.msgs)||data.msgs.some(m=>!m||typeof m!=='object'||Array.isArray(m)))
      return json({error:'Die Chatdaten sind unvollständig.'},400);
  }
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, ts INTEGER, upd INTEGER, del INTEGER DEFAULT 0, data TEXT)').run();
    await env.DB.prepare('CREATE INDEX IF NOT EXISTS chats_upd ON chats (upd)').run();
    // Allocate the next position in the write itself, even when two workers
    // share a millisecond. Equal revisions cannot undo a deletion.
    if(rows.length)await env.DB.batch(rows.map(row=>env.DB.prepare(`
      INSERT INTO chats (id,ts,upd,del,data)
      VALUES (?,?,MAX(?,(SELECT COALESCE(MAX(upd),0)+1 FROM chats)),?,?)
      ON CONFLICT(id) DO UPDATE SET ts=excluded.ts,upd=excluded.upd,del=excluded.del,data=excluded.data
      WHERE excluded.ts>chats.ts OR (excluded.ts=chats.ts AND excluded.del>chats.del)`)
      .bind(row.id,row.ts,now,row.del?1:0,row.del?'':row.data)));
    // Older batches share upd. Continue by id within that group, then by upd.
    const query='SELECT id,ts,upd,del,data FROM chats WHERE '+
      (after?'(upd,id)>(?,?)':'upd>?')+' ORDER BY upd,id LIMIT 30';
    const {results}=await env.DB.prepare(query).bind(...(after?[since,after]:[since])).all();
    const last=results.at(-1),cursor=last?.upd??since,more=results.length===30;
    return json({now:cursor,more,cursor,after:more?last.id:'',chats:results});
  } catch { return json({error:'Synchronisierung derzeit nicht möglich.'},500); }
});
