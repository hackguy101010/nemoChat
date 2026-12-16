import {base64url} from 'jose';
import {modelEncryptionKey} from './auth.js';
import {postChat} from './providers.js';

const enc=new TextEncoder();
const json=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
const fail=(error,status=400)=>json({error},status);
const stale=()=>fail('Dieses Modell wurde geändert oder gelöscht. Lade die Seite neu und wähle das Modell erneut aus.',409);
export const isCustom=id=>typeof id==='string'&&id.startsWith('custom:');
const clean=value=>typeof value==='string'?value.trim():'';

function endpointURL(input){
  if(!/^https:\/\/[^/?#\\]+/i.test(input)||input.length>1024||/[\s\\?#@]/.test(input))return;
  let url;
  try{url=new URL(input)}catch{return}
  const host=url.hostname;
  if(url.username||url.password||url.port||!/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(host)||
     /\.(localhost|local|internal|home|lan|arpa|invalid|onion)$/.test(host))return;
  if(/^\/?$/.test(url.pathname))url.pathname='/v1/chat/completions';
  else if(/\/v1\/?$/.test(url.pathname))url.pathname=url.pathname.replace(/\/$/,'')+'/chat/completions';
  return url.href;
}

function algorithm(id,endpoint,iv){
  return {name:'AES-GCM',iv,additionalData:enc.encode(JSON.stringify([id,endpoint]))};
}
async function seal(env,id,endpoint,key){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt(algorithm(id,endpoint,iv),await modelEncryptionKey(env),enc.encode(key));
  return base64url.encode(iv)+'.'+base64url.encode(new Uint8Array(data));
}
async function unseal(env,{id,endpoint,credential}){
  const [iv,data]=credential.split('.');
  const bytes=await crypto.subtle.decrypt(algorithm(id,endpoint,base64url.decode(iv)),await modelEncryptionKey(env),base64url.decode(data));
  return new TextDecoder().decode(bytes);
}

// One secret for the built-in NVIDIA services, within the member's scoped DB.
// A revision guards against replacing or deleting a newer key from a stale tab.
const nvidiaPurpose='nemo/nvidia/v1';
async function nvidiaRecord(env,secret=false){
  const db=env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS nvidia_access (slot INTEGER PRIMARY KEY CHECK(slot=1), revision TEXT NOT NULL, credential TEXT NOT NULL)').run();
  return db.prepare('SELECT revision'+(secret?',credential':'')+' FROM nvidia_access WHERE slot=1').first();
}

export async function nvidiaConfigured(env){
  return env.ownNvidia?!!await nvidiaRecord(env):!!env.NVIDIA_API_KEY;
}

export async function nvidiaEnvironment(env){
  if(!env.ownNvidia)return env;
  const row=await nvidiaRecord(env,true);
  if(!row)return env;
  const key=await unseal(env,{id:row.revision,endpoint:nvidiaPurpose,credential:row.credential});
  return {...env,NVIDIA_API_KEY:key};
}

export async function handleNvidiaKey(req,env){
  if(!env.ownNvidia)return fail('Dieser Zugang verwendet den zentralen NVIDIA-Schlüssel.',403);
  try{
    const current=(await nvidiaRecord(env))?.revision??null;
    if(req.method==='GET')return json({revision:current});
    if(req.headers.get('content-type')?.split(';')[0]!=='application/json')return fail('JSON erforderlich.',415);
    if(Number(req.headers.get('content-length'))>8192)return fail('Anfrage zu groß.',413);
    const data=await req.json().catch(()=>null);
    const conflict=()=>fail('Der Schlüssel wurde inzwischen geändert. Öffne den Dialog erneut.',409);
    if(data?.revision!==current)return conflict();
    const db=env.DB;
    if(req.method==='DELETE'){
      const removed=await db.prepare('DELETE FROM nvidia_access WHERE slot=1 AND revision=?').bind(current).run();
      return removed.meta.changes?json({revision:null}):conflict();
    }
    const key=clean(data.key);
    if(!/^[\x21-\x7e]{1,4096}$/.test(key))return fail('Gib einen gültigen NVIDIA-API-Schlüssel ein.');
    const revision=crypto.randomUUID(),ciphertext=await seal(env,revision,nvidiaPurpose,key);
    const result=current?
      await db.prepare('UPDATE nvidia_access SET revision=?,credential=? WHERE slot=1 AND revision=?').bind(revision,ciphertext,current).run():
      await db.prepare('INSERT OR IGNORE INTO nvidia_access(slot,revision,credential) VALUES(1,?,?)').bind(revision,ciphertext).run();
    return result.meta.changes?json({revision}):conflict();
  }catch{return fail('Nemo konnte deinen NVIDIA-Zugang nicht laden oder ändern.',500)}
}

// Only the revision-specific ref travels with a chat, including queued jobs.
// Updating a destination must never silently redirect a previous selection.
export async function handleModels(req,env){
  const db=env.DB;
  try{
    await db.prepare('CREATE TABLE IF NOT EXISTS chat_models (id TEXT PRIMARY KEY, ref TEXT UNIQUE NOT NULL, name TEXT NOT NULL, model TEXT NOT NULL, endpoint TEXT NOT NULL, credential TEXT NOT NULL)').run();
    let selected=null;
    if(req.method!=='GET'){
      if(!req.headers.get('content-type')?.startsWith('application/json'))return fail('JSON erforderlich.',415);
      const data=await req.json().catch(()=>null);
      if(!data||typeof data!=='object'||Array.isArray(data))return fail('Ungültige Anfrage.');
      const ref=clean(data.ref);
      if(req.method==='DELETE'){
        if(!isCustom(ref))return fail('Modell fehlt.');
        const result=await db.prepare('DELETE FROM chat_models WHERE ref=?').bind(ref).run();
        if(!result.meta.changes)return stale();
      }else{
        const name=clean(data.name),model=clean(data.model),key=clean(data.key),endpoint=endpointURL(clean(data.endpoint));
        if(!name||name.length>80||/[\x00-\x1f]/.test(name)||!model||model.length>180||/[^\x21-\x7e]/.test(model))
          return fail('Gib einen Namen und eine gültige Modell-ID ein.');
        if(!endpoint)return fail('Verwende eine öffentliche HTTPS-Adresse ohne Port, Zugangsdaten, Abfrage oder Fragment.');
        const old=ref?await db.prepare('SELECT id,endpoint,credential FROM chat_models WHERE ref=?').bind(ref).first():null;
        if(ref&&!old)return stale();
        if(!key&&old?.endpoint!==endpoint)return fail('Für einen neuen Endpunkt ist ein neuer API-Schlüssel erforderlich.');
        if(key&&(!/^[\x21-\x7e]+$/.test(key)||key.length>4096))return fail('Ungültiger API-Schlüssel.');
        const id=old?.id||crypto.randomUUID();
        const credential=key?await seal(env,id,endpoint,key):old.credential;
        selected='custom:'+crypto.randomUUID();
        const result=old?
          await db.prepare('UPDATE chat_models SET ref=?,name=?,model=?,endpoint=?,credential=? WHERE ref=?').bind(selected,name,model,endpoint,credential,ref).run():
          await db.prepare('INSERT INTO chat_models (ref,name,model,endpoint,credential,id) VALUES (?,?,?,?,?,?)').bind(selected,name,model,endpoint,credential,id).run();
        if(!result.meta.changes)return stale();
      }
    }
    const {results}=await db.prepare('SELECT ref,name,model,endpoint FROM chat_models ORDER BY name COLLATE NOCASE').all();
    return json({models:results,selected});
  }catch{return fail('Nemo konnte die Modellliste nicht laden oder speichern.',500)}
}

export async function sendChat(env,body,signal){
  if(!isCustom(body.model))return postChat(env,body,signal);
  let row,key;
  try{
    row=await env.DB.prepare('SELECT id,model,endpoint,credential FROM chat_models WHERE ref=?').bind(body.model).first();
    if(!row||endpointURL(row.endpoint)!==row.endpoint)return stale();
    key=await unseal(env,row);
  }catch{return fail('Modell nicht verfügbar. Prüfe den Eintrag und hinterlege den API-Schlüssel erneut.',502)}
  const {messages,stream,tools,tool_choice,temperature}=body;
  const payload={model:row.model,messages,stream,tools,tool_choice,temperature};
  let response;
  try{
    response=await fetch(row.endpoint,{method:'POST',signal,redirect:'manual',
      headers:{authorization:'Bearer '+key,'content-type':'application/json',accept:stream?'text/event-stream':'application/json'},
      body:JSON.stringify(payload)});
  }catch{
    signal?.throwIfAborted();
    return fail('Der gewählte API-Endpunkt ist nicht erreichbar.',502);
  }
  // No provider error bodies or arbitrary headers: some gateways echo request details.
  const status=response.status,type=response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if(!response.ok||!response.body||!['application/json','text/event-stream'].includes(type)){
    await response.body?.cancel().catch(()=>{});
    if(status===401||status===403)return fail('Der Anbieter verweigert den Zugriff. Prüfe API-Schlüssel und Modellfreigabe.',502);
    if(status>=300&&status<400)return fail('Weiterleitung gesperrt. Verwende die endgültige HTTPS-Adresse.',502);
    if(status===404)return fail('Modell oder API-Endpunkt nicht gefunden. Prüfe die URL und die Modell-ID.',404);
    if(response.ok)return fail('Der Endpunkt liefert keine kompatible Chat-Antwort.',502);
    return fail('Der Anbieter hat die Anfrage abgelehnt (HTTP '+status+'). Prüfe Modell, Werkzeuge und Anhänge.',status);
  }
  return new Response(response.body,{headers:{'content-type':type,'cache-control':'no-store'}});
}
