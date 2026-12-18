// These handlers can also be called by an accepted chat job. Only mount
// them behind the existing owner middleware. Never include account actions.
import { Hono } from 'hono';
import { postSearch, searchResults } from './providers.js';
import { getOutlook, OutlookInputError } from './outlook.js';
import { readBrowserPage, searchBrowserWikipedia, compareProductPage } from './browser-reader.js';
import { searchPlaces } from './maps.js';
import { searchLearn, searchCloudflareDocs, searchDeepWiki, validRepository } from './docs-mcp.js';

export const toolRoutes=new Hono();
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});

// The agent passes its own short-lived Map through the internal routing
// environment. Ordinary requests, including their JSON body, cannot set it.
function placeSearch(env){
  const places=env?.agentPlaces;
  if(!(places instanceof Map))return searchPlaces;
  return async (query,signal)=>{
    signal.throwIfAborted();
    if(places.has(query))return places.get(query);
    const results=await searchPlaces(query,signal);
    signal.throwIfAborted();
    if(results.length)places.set(query,results);
    return results;
  };
}
toolRoutes.post('/places',c=>runLookup(c.req.raw,{search:placeSearch(c.env),label:'Kartensuche'}));
toolRoutes.post('/outlook',async c=>{
  const req=c.req.raw;
  const input=await req.json().catch(()=>null);
  try{return json(await getOutlook(input,req.signal,placeSearch(c.env)))}
  catch(e){return json({error:e.message},e instanceof OutlookInputError?400:502)}
});
toolRoutes.post('/browser-product',c=>compareProductPage(c.req.raw,c.env));
toolRoutes.post('/browser-wikipedia',c=>searchBrowserWikipedia(c.req.raw,c.env.BROWSER));
toolRoutes.post('/browser-page',c=>readBrowserPage(c.req.raw,c.env.BROWSER));
const lookupRoutes = new Map([
  ['/deepwiki', { search: searchDeepWiki, label: 'DeepWiki', needsRepository: true }],
  ['/learn', { search: searchLearn, label: 'Microsoft Learn' }],
  ['/cloudflare-docs', { search: searchCloudflareDocs, label: 'Cloudflare Docs' }]
]);
for(const [path,lookup] of lookupRoutes){
  toolRoutes.post(path,c=>runLookup(c.req.raw,lookup));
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

toolRoutes.post('/search',async c=>{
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

toolRoutes.post('/image',async c=>{
  const req=c.req.raw,ai=c.env.AI;
  const input=await req.json().catch(()=>null);
  const prompt=typeof input?.prompt==='string'?input.prompt.trim().slice(0,2000):'';
  if(!prompt)return json({error:'Bitte gib eine Bildbeschreibung ein.'},400);
  if(!ai?.run)return json({error:'Cloudflare Workers AI ist für die Bilderzeugung nicht eingerichtet.'},503);
  req.signal.throwIfAborted();
  let image;
  try{
    const result=await ai.run('@cf/black-forest-labs/flux-1-schnell',{prompt,steps:4});
    image=result?.image;
  }catch(e){
    if(e?.httpCode===429||e?.status===429)
      return json({error:'Cloudflare Workers AI ist ausgelastet oder das Bilderlimit ist erreicht. Bitte später erneut versuchen.'},429);
    return json({error:'Cloudflare Workers AI konnte das Bild nicht erzeugen. Bitte prüfe die Beschreibung oder versuche es später erneut.'},502);
  }
  const type=typeof image==='string'&&(image.startsWith('/9j/')?'jpeg':image.startsWith('iVBORw0KGgo')?'png':null);
  if(!type||!/^[A-Za-z0-9+\/]+={0,2}$/.test(image))
    return json({error:'Cloudflare Workers AI hat keine gültigen Bilddaten geliefert.'},502);
  return json({image:'data:image/'+type+';base64,'+image});
});
