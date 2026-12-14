import { synthesizeSpeech } from './speech.js';
import { getOutlook, OutlookInputError } from './outlook.js';
import { Hono } from 'hono';
import { signedIn, unauthorized } from './auth.js';
import { readBrowserPage, searchBrowserWikipedia, compareProductPage } from './browser-reader.js';
import { manageAccount } from './github-account.js';
import { chatSshCommands } from './ssh-commands.js';
import { manageSshResource } from './ssh-resource.js';
import { handleTaskPush } from './task-push.js';
import { searchPlaces } from './maps.js';
import { searchLearn, searchCloudflareDocs, searchDeepWiki, validRepository } from './docs-mcp.js';
import { MODEL, postChat, postSearch, searchResults } from './providers.js';
import { readGitHub } from './github-reader.js';
import { handleProjects } from './projects.js';
import { handleProjectFiles } from './project-files.js';
import { chatShares } from './shares.js';
import { handleTaskPlans } from './task-plans.js';

export const api=new Hono();
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});

// Every route in this group, including future additions, requires the owner session.
api.use('*',async (c,next)=>{
  const req=c.req.raw;
  if((req.headers.has('origin')&&req.headers.get('origin')!==new URL(req.url).origin)||
      req.headers.get('sec-fetch-site')==='cross-site'){
    return json({error:'Unzulässige Anfrage.'},403);
  }
  if(!await signedIn(req,c.env))return unauthorized();
  await next();
});

api.post('/speech',c=>synthesizeSpeech(c.req.raw,c.env));
api.post('/outlook',async c=>{
  const req=c.req.raw;
  const input=await req.json().catch(()=>null);
  try{return json(await getOutlook(input,req.signal))}
  catch(e){return json({error:e.message},e instanceof OutlookInputError?400:502)}
});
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

api.post('/browser-product',c=>compareProductPage(c.req.raw,c.env));
api.post('/browser-wikipedia',c=>searchBrowserWikipedia(c.req.raw,c.env.BROWSER));
api.post('/browser-page',c=>readBrowserPage(c.req.raw,c.env.BROWSER));
api.all('/project-files',c=>handleProjectFiles(c.req.raw,c.env));
api.on('ALL',['/ssh-job','/ssh-access'],c=>chatSshCommands(c.req.raw,c.env.DB));
api.all('/ssh-resource',c=>manageSshResource(c.req.raw,c.env.DB));
api.all('/projects',c=>handleProjects(c.req.raw,c.env));
api.all('/task-push',c=>handleTaskPush(c.req.raw,c.env));
api.all('/task-plans',c=>handleTaskPlans(c.req.raw,c.env));
api.all('/ping',({env})=>json({
  ok:true,nvidiaKey:!!env.NVIDIA_API_KEY,tavilyKey:!!env.TAVILY_API_KEY,sync:!!env.DB,model:MODEL
}));

const lookupRoutes = new Map([
  ['/deepwiki', { search: searchDeepWiki, label: 'DeepWiki', needsRepository: true }],
  ['/learn', { search: searchLearn, label: 'Microsoft Learn' }],
  ['/cloudflare-docs', { search: searchCloudflareDocs, label: 'Cloudflare Docs' }],
  ['/places', { search: searchPlaces, label: 'Kartensuche' }]
]);
for(const [path,lookup] of lookupRoutes){
  api.post(path,c=>runLookup(c.req.raw,lookup));
}
async function runLookup(req,lookup){
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Ungültige Suchanfrage.' }, 400); }
  const query = typeof body?.query === 'string' ? body.query.trim() : '';
  if (lookup.needsRepository && (!validRepository(body?.repo) || typeof body.query !== 'string')) {
    return json({ error: 'Gib ein Repository als Besitzer/Name und optional eine Frage an.' }, 400);
  }
  if ((!query && !lookup.needsRepository) || query.length > 400) return json({ error: 'Gib eine Suchfrage mit höchstens 400 Zeichen ein.' }, 400);
  try {
    return json({ results: await lookup.search(query, req.signal, body?.repo) });
  } catch (error) {
    return json({ error: lookup.label + ' konnte die Suche nicht abschließen. ' + String(error.message || error).slice(0, 220) }, 502);
  }
}

const detail=value=>typeof value==='string'?value:JSON.stringify(value);

api.post('/chat',async c=>{
  const req=c.req.raw,env=c.env;
  if (!env.NVIDIA_API_KEY) return json({ error: 'NVIDIA_API_KEY ist in Cloudflare nicht gesetzt.' }, 500);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Ungültige Anfrage.' }, 400); }
  if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'Ungültige Anfrage.'},400);
  body.model ||= MODEL;
  let up;
  try {
    up = await postChat(env, body, req.signal);
  } catch (e) { return json({ error: 'NVIDIA nicht erreichbar: ' + e.message }, 502); }
  const headers = new Headers({ 'content-type': up.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' });
  const retryAfter = up.headers.get('retry-after');
  if (retryAfter !== null) headers.set('retry-after', retryAfter);
  return new Response(up.body, { status: up.status, headers });
});

api.post('/search',async c=>{
  const req=c.req.raw,env=c.env;
  if (!env.TAVILY_API_KEY) return json({ error: 'TAVILY_API_KEY ist in Cloudflare nicht gesetzt.' }, 500);
  let q;
  try { q = String((await req.json()).query || '').slice(0, 400); } catch { return json({ error: 'Ungültige Anfrage.' }, 400); }
  if (!q.trim()) return json({ error: 'Leere Suche.' }, 400);
  let r;
  try {
    r = await postSearch(env, q, req.signal);
  } catch (e) { return json({ error: 'Suchdienst nicht erreichbar: ' + e.message }, 502); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: 'Suche fehlgeschlagen (' + r.status + '): ' + detail(j.detail?.error ?? j.error ?? '').slice(0, 200) }, 502);
  return json({ results: searchResults(j) });
});

api.post('/image',async c=>{
  const req=c.req.raw,env=c.env;
  if (!env.NVIDIA_API_KEY) return json({ error: 'NVIDIA_API_KEY ist in Cloudflare nicht gesetzt.' }, 500);
  let p;
  try { p = String((await req.json()).prompt || '').slice(0, 2000); } catch { return json({ error: 'Ungültige Anfrage.' }, 400); }
  if (!p.trim()) return json({ error: 'Leere Bildbeschreibung.' }, 400);
  const h = { authorization: 'Bearer ' + env.NVIDIA_API_KEY, accept: 'application/json' };
  let r;
  try {
    r = await fetch('https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-schnell', { method: 'POST', signal: req.signal, headers: { ...h, 'content-type': 'application/json' }, body: JSON.stringify({ prompt: p, width: 1024, height: 1024, steps: 4 }) });
    for (let i = 0; r.status === 202 && r.headers.get('nvcf-reqid') && i < 25; i++) {
      await new Promise(ok => setTimeout(ok, 1500));
      r = await fetch('https://api.nvcf.nvidia.com/v2/nvcf/pexec/status/' + r.headers.get('nvcf-reqid'), { headers: h });
    }
  } catch (e) { return json({ error: 'NVIDIA nicht erreichbar: ' + e.message }, 502); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: 'Bilderzeugung fehlgeschlagen (' + r.status + '): ' + detail(j.detail ?? j.error?.message ?? j.message ?? j.title ?? '').slice(0, 300) }, 502);
  const a = j.artifacts?.[0];
  if (!a?.base64) return json({ error: 'Keine Bilddaten erhalten.' }, 502);
  if (a.finishReason && a.finishReason !== 'SUCCESS') return json({ error: 'Bild wurde blockiert (' + a.finishReason + ').' }, 422);
  return json({ image: 'data:' + (a.base64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg') + ';base64,' + a.base64 });
});

api.post('/sync',async c=>{
  const req=c.req.raw,env=c.env;
  if (!env.DB) return json({ error: 'D1-Datenbank (Binding DB) ist nicht eingerichtet.' }, 500);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'Ungültige Anfrage.' }, 400); }
  if(!b||typeof b!=='object'||Array.isArray(b))return json({error:'Ungültige Anfrage.'},400);
  const since = +b.since || 0, now = Date.now();
  try {
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, ts INTEGER, upd INTEGER, del INTEGER DEFAULT 0, data TEXT)').run();
    await env.DB.prepare('CREATE INDEX IF NOT EXISTS chats_upd ON chats (upd)').run();
    const rows = (Array.isArray(b.chats) ? b.chats : []).slice(0, 60);
    if (rows.length) await env.DB.batch(rows.map(c => env.DB.prepare('INSERT INTO chats (id, ts, upd, del, data) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO UPDATE SET ts = excluded.ts, upd = excluded.upd, del = excluded.del, data = excluded.data WHERE excluded.ts >= chats.ts').bind(String(c.id).slice(0, 40), Math.floor(+c.ts || 0), now, c.del ? 1 : 0, c.del ? '' : String(c.data || '').slice(0, 1900000))));
    const { results } = await env.DB.prepare('SELECT id, ts, upd, del, data FROM chats WHERE upd > ?1 ORDER BY upd LIMIT 30').bind(since).all();
    return json({ now, more: results.length === 30, cursor: results.length ? results[results.length - 1].upd : since, chats: results });
  } catch { return json({error:'Synchronisierung derzeit nicht möglich.'},500); }
});
