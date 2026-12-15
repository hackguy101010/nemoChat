import { ensureAgent } from './agent-store.js';
import { buildPushPayload } from '@block65/webcrypto-web-push';
import { ensureTaskStore } from './task-store.js';

const json = (body,status=200) => Response.json(body,{status,headers:{'cache-control':'no-store'}});
const contact = 'https://github.com/hackguy101010/nemoChat';

async function identity(db) {
  const read = () => db.prepare('SELECT public_key,private_key FROM push_identity WHERE id=1').first();
  const saved = await read();
  if (saved) return saved;
  const pair = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk',pair.privateKey);
  const publicKey = btoa(String.fromCharCode(...pub)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  await db.prepare('INSERT INTO push_identity(id,public_key,private_key) VALUES(1,?,?) ON CONFLICT(id) DO NOTHING')
    .bind(publicKey,privateJwk.d).run();
  return read();
}

function validEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 4096) return false;
  try {
    const u = new URL(endpoint);
    if (u.protocol !== 'https:' || u.port || u.username || u.password || u.hash || u.pathname === '/') return false;
    return u.hostname === 'fcm.googleapis.com' || ['push.services.mozilla.com','notify.windows.com','push.apple.com']
      .some(domain => u.hostname === domain || u.hostname.endsWith('.'+domain));
  } catch { return false; }
}

function keyBytes(value, length) {
  if (typeof value !== 'string' || value.length > 100 || !/^[\w-]+=*$/.test(value)) return null;
  try {
    const raw = atob(value.replaceAll('-','+').replaceAll('_','/'));
    return raw.length === length ? Uint8Array.from(raw,c=>c.charCodeAt(0)) : null;
  } catch { return null; }
}

export async function handleTaskPush(req,env) {
  if (!['POST','PUT','DELETE'].includes(req.method)) return json({error:'Methode nicht unterstützt.'},405);
  const db = env.DB;
  if (!db) return json({error:'Die D1-Verbindung fehlt.'},503);
  let input;
  try { input = await req.json(); } catch { return json({error:'Ungültige Geräteanfrage.'},400); }
  const endpoint = input?.endpoint;
  if (!(req.method === 'POST' && endpoint === null) && !validEndpoint(endpoint)) {
    return json({error:'Dieser Push-Dienst wird von Nemo nicht unterstützt.'},400);
  }
  try {
    await ensureTaskStore(db);
    const agent=input.channel==='agent';
    if(agent||req.method==='DELETE')await ensureAgent(db);
    const devices=agent?'agent_devices':'push_devices';
    if (req.method === 'POST') {
      const keys = await identity(db);
      const device = endpoint && await db.prepare(`SELECT id FROM ${devices} WHERE endpoint=?`).bind(endpoint).first();
      return json({publicKey:keys.public_key,active:!!device});
    }
    if (req.method === 'DELETE') {
      await db.prepare(`DELETE FROM ${devices} WHERE endpoint=?`).bind(endpoint).run();
      const other=agent?'push_devices':'agent_devices';
      const keep=!!await db.prepare(`SELECT 1 FROM ${other} WHERE endpoint=?`).bind(endpoint).first();
      return json({active:false,keep});
    }
    const p256dh = keyBytes(input.keys?.p256dh,65);
    if (p256dh?.[0] !== 4 || !keyBytes(input.keys?.auth,16)) return json({error:'Ungültiger Geräteschlüssel.'},400);
    try { await crypto.subtle.importKey('raw',p256dh,{name:'ECDH',namedCurve:'P-256'},false,[]); }
    catch { return json({error:'Ungültiger Geräteschlüssel.'},400); }
    const keys = await identity(db);
    if (input.publicKey !== keys.public_key) return json({error:'Lade die Seite neu, um den aktuellen Push-Schlüssel zu verwenden.'},409);
    await db.prepare(`INSERT INTO ${devices}(endpoint,p256dh,auth) VALUES(?,?,?)
      ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh,auth=excluded.auth`)
      .bind(endpoint,input.keys.p256dh,input.keys.auth).run();
    return json({active:true});
  } catch { return json({error:'Die Geräte-Einstellungen sind gerade nicht erreichbar.'},503); }
}

async function deliver(db, row, keys, token) {
  const agent=!!row.space;
  const devices=agent?'agent_devices':'push_devices',queue=agent?'agent_deliveries':'push_deliveries';
  let status = 0, retryAt = 0;
  try {
    const subscription = {endpoint:row.endpoint,keys:{auth:row.auth,p256dh:row.p256dh}};
    const ttl = Math.max(1,Math.ceil((row.expires_at-Date.now())/1000));
    const data=agent?{agent:row.space,attention:!!row.attention}:{plan:row.plan_id,run:row.run_id};
    const payload = await buildPushPayload({data,options:{ttl,urgency:'normal',topic:agent?'agent-'+row.id:'run-'+row.run_id}},
      subscription,{subject:contact,publicKey:keys.public_key,privateKey:keys.private_key});
    const response = await fetch(row.endpoint,{...payload,redirect:'manual',signal:AbortSignal.timeout(12000)});
    status = response.status;
    const after = response.headers.get('retry-after');
    if (after) retryAt = /^\d+$/.test(after) ? Date.now()+Number(after)*1000 : Date.parse(after);
    await response.body?.cancel();
  } catch { /* Retry transport or packaging errors without logging subscription data. */ }
  if (status === 404 || status === 410) {
    await db.prepare(`DELETE FROM ${devices} WHERE id=? AND endpoint=? AND p256dh=? AND auth=?
      AND EXISTS(SELECT 1 FROM ${queue} WHERE id=? AND token=?)`)
      .bind(row.device_id,row.endpoint,row.p256dh,row.auth,row.id,token).run();
    return;
  }
  if ((status>=200 && status<300) || (status>=300 && status<500 && ![408,429].includes(status)) || row.attempts>=6) {
    await db.prepare(`DELETE FROM ${queue} WHERE id=? AND token=?`).bind(row.id,token).run();
    return;
  }
  const next = Math.min(row.expires_at,Math.max(Date.now()+60000*2**(row.attempts-1),Number.isFinite(retryAt)?retryAt:0));
  await db.prepare(`UPDATE ${queue} SET due_at=?,token=NULL WHERE id=? AND token=?`).bind(next,row.id,token).run();
}

export async function sendTaskNotifications(db) {
  const now=Date.now(), token=crypto.randomUUID();
  const [, , jobs] = await db.batch([
    db.prepare('DELETE FROM push_deliveries WHERE expires_at<=?').bind(now),
    db.prepare(`UPDATE push_deliveries SET token=?,due_at=?,attempts=attempts+1 WHERE id IN
      (SELECT id FROM push_deliveries WHERE due_at<=? ORDER BY due_at,id LIMIT 4)`).bind(token,now+60000,now),
    db.prepare(`SELECT q.id,q.attempts,q.expires_at,q.run_id,q.device_id,r.plan_id,d.endpoint,d.auth,d.p256dh
      FROM push_deliveries q JOIN task_runs r ON r.id=q.run_id JOIN push_devices d ON d.id=q.device_id
      WHERE q.token=?`).bind(token)
  ]);
  if (!jobs.results.length) return;
  const keys = await identity(db);
  const results = await Promise.allSettled(jobs.results.map(row=>deliver(db,row,keys,token)));
  for (const result of results) if (result.status==='rejected') throw result.reason;
}

export async function sendAgentNotifications(db) {
  const now=Date.now(),token=crypto.randomUUID();
  await ensureAgent(db);
  const [, , jobs]=await db.batch([
    db.prepare('DELETE FROM agent_deliveries WHERE expires_at<=?').bind(now),
    db.prepare(`UPDATE agent_deliveries SET token=?,due_at=?,attempts=attempts+1 WHERE id IN
      (SELECT id FROM agent_deliveries WHERE due_at<=? ORDER BY due_at,id LIMIT 4)`).bind(token,now+60000,now),
    db.prepare(`SELECT q.*,d.endpoint,d.auth,d.p256dh FROM agent_deliveries q
      JOIN agent_devices d ON d.id=q.device_id WHERE q.token=?`).bind(token)
  ]);
  if(!jobs.results.length)return;
  await ensureTaskStore(db);
  const keys=await identity(db);
  await Promise.all(jobs.results.map(row=>deliver(db,row,keys,token)));
}
