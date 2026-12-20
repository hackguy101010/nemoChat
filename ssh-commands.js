import { ensureSshSchema, hex, json, readSshJson, tokenHash } from './ssh-resource.js';
import { onlineMs, permits, customName, storedLevel, sshAccess, sshCatalog, validInput } from './ssh-policy.js';

import { relay,activeDesktop,cancelDesktop } from './ssh-desktop.js';

const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const pickupMs = 30000;
const confirmationMs = 65000;
const stale = () => json({error: 'SSH-Freigabe abgelaufen oder geändert. Aktualisiere den SSH-Dialog und starte den Auftrag erneut.'},409);

function validCatalog(items) {
  return Array.isArray(items) && items.length <= 12 && items.every(item => customName(item?.name)
    && ['run','admin'].includes(item.level)
    && typeof item.label === 'string' && item.label.length <= 100 && !/[\u0000-\u001f\u007f]/.test(item.label))
    && new Set(items.map(item => item.name)).size === items.length;
}

async function changeAccess(req, db, url, env) {
  const pairing = url.searchParams.get('pairing');
  if (!uuid(pairing)) return json({ error: 'Wähle die bestehende Kopplung aus.' }, 400);
  if (req.method === 'POST') {
    const id = crypto.randomUUID();
    const token = 'njob_' + hex(crypto.getRandomValues(new Uint8Array(32)));
    const row = await db.prepare(`INSERT INTO ssh_access (id, pairing, token_hash)
      SELECT ?, pairing, ? FROM ssh_resource WHERE slot = 1 AND pairing = ?
      ON CONFLICT(pairing) DO NOTHING RETURNING id`).bind(id, await tokenHash(token), pairing).first();
    if (!row) return json({ error: 'Die Kopplung hat sich geändert oder der Befehlszugang ist bereits aktiv.' }, 409);
    return json({ access: id, token }, 201);
  }
  if (req.method === 'PATCH') {
    const body = await readSshJson(req, 1024);
    if (!uuid(body?.session) || !uuid(body.revision) || !uuid(url.searchParams.get('access')) || !permits('admin',body.mode)) return json({error:'Ungültige SSH-Freigabe.'},400);
    const row = await db.prepare(`SELECT s.* FROM ssh_sessions s JOIN ssh_access a ON s.access=a.id
      WHERE a.pairing=? AND a.id=? AND s.session=? AND s.revision=? AND s.seen>?`)
      .bind(pairing,url.searchParams.get('access'),body.session,body.revision,Date.now()-onlineMs).first();
    if (!row) return stale();
    if (body.allowRemoval !== undefined && typeof body.allowRemoval !== 'boolean') return json({error:'Ungültige Deinstallationsfreigabe.'},400);
    const {ceiling,canRemove,canDesktop} = sshAccess(row);
    if(body.allowDesktop !== undefined && typeof body.allowDesktop !== 'boolean')return json({error:'Ungültige Bildschirmfreigabe.'},400);
    if(body.allowDesktop && !canDesktop)return json({error:'Starte den Linux-Helfer mit --jobs --desktop.'},403);
    if (body.allowRemoval && (!canRemove || body.mode !== 'admin'))
      return json({error:'Deinstallationen benötigen Administration und einen Helfer mit --allow-remove.'},403);
    if (!permits(ceiling,body.mode)) return json({error:'Der lokale Helfer erlaubt diese Stufe nicht.'},403);
    const updated = await db.prepare(`UPDATE ssh_sessions SET mode=?, revision=? WHERE access=? AND revision=?
      AND seen>? RETURNING *`).bind(storedLevel(body.mode,body.allowRemoval,body.allowDesktop),crypto.randomUUID(),row.access,row.revision,Date.now()-onlineMs).first();
    if(updated&&sshAccess(row).allowDesktop)await cancelDesktop(env,row);
    return updated ? json({catalog:sshCatalog(updated)}) : stale();
  }
  if (req.method === 'DELETE') {
    const previous=await activeDesktop(env);
    const result = await db.prepare('DELETE FROM ssh_access WHERE pairing = ? AND id = ?').bind(pairing, url.searchParams.get('access')).run();
    if(result.meta.changes)await cancelDesktop(env,previous);
    return result.meta.changes ? json({ ok: true }) : json({ error: 'Der Zugang hat sich geändert.' }, 409);
  }
  return json({ error: 'Methode nicht unterstützt.' }, 405);
}

export async function chatSshCommands(req, db, env) {
  if (!db) return json({ error: 'D1 ist nicht eingerichtet.' }, 503);
  try {
    await ensureSshSchema(db);
    const url = new URL(req.url);
    const origin = req.headers.get('origin');
    if (origin && origin !== url.origin) return json({error:'Ungültige Anfrage.'},403);
    if (url.pathname === '/api/ssh-access') return await changeAccess(req, db, url, env);
    const now = Date.now();
    if (req.method === 'POST') {
      const job = await readSshJson(req, 18000);
      if (!uuid(job?.id) || typeof job.action !== 'string' || !validInput(job.action,job.input))
        return json({error:'Ungültige SSH-Aktion oder Eingabe.'},400);
      if (!uuid(job.session) || !uuid(job.revision)) return stale();
      const grant = await db.prepare('SELECT * FROM ssh_sessions WHERE session=? AND revision=? AND seen>?')
        .bind(job.session,job.revision,now-onlineMs).first();
      if (!grant) return stale();
      const spec = sshCatalog(grant).programs.find(p=>p.name===job.action);
      if (!spec) return json({error:'Diese Aktion ist für den SSH-Rechner nicht freigegeben.'},403);
      const expires = now + (spec.level === 'admin' ? 420000 : 100000);
      const [, inserted] = await db.batch([
        db.prepare('DELETE FROM ssh_requests WHERE created < ?').bind(now-3600000),
        db.prepare(`INSERT INTO ssh_requests(id,access,session,revision,action,input,state,created,expires)
          SELECT ?,access,session,revision,?,?,'queued',?,? FROM ssh_sessions s
          WHERE access=? AND revision=? AND seen>? AND NOT EXISTS (
            SELECT 1 FROM ssh_requests r WHERE r.access=s.access AND
            ((state='queued' AND created>=?) OR (state='awaiting' AND created>=?) OR (state='running' AND expires>=?)))
          ON CONFLICT(id) DO NOTHING`)
          .bind(job.id,job.action,job.input,now,expires,grant.access,job.revision,now-onlineMs,now-pickupMs,now-confirmationMs,now)
      ]);
      if (!inserted.meta.changes) return json({error:'Der Helfer ist belegt oder die SSH-Freigabe wurde geändert.'},409);
      return json({id:job.id},201);
    }
    const id = url.searchParams.get('id');
    if (!uuid(id)) return json({error:'Auftragsnummer fehlt.'},400);
    if (req.method === 'DELETE') {
      // A package transaction already launched on the target must not be reported as cancelled.
      const cancelled = await db.prepare("UPDATE ssh_requests SET state='cancelled' WHERE id=? AND state IN ('queued','awaiting')").bind(id).run();
      return json({cancelled:!!cancelled.meta.changes});
    }
    if (req.method !== 'GET') return json({error:'Methode nicht unterstützt.'},405);
    const job = await db.prepare('SELECT state,created,expires,result FROM ssh_requests WHERE id=?').bind(id).first();
    if (!job) return json({error:'Auftrag abgelaufen oder Zugang getrennt.'},404);
    const expired = (job.state==='queued' && job.created<now-pickupMs) ||
      (job.state==='awaiting' && job.created<now-confirmationMs) || (job.state==='running' && job.expires<now);
    return json({state:expired?'expired':job.state,result:job.result?JSON.parse(job.result):null});
  } catch { return json({error:'Der SSH-Auftragsdienst ist derzeit nicht verfügbar.'},503); }
}

// A different helper, an expired heartbeat or a changed local allowlist always starts in read mode.
async function register(db, access, body, now) {
  const {session, ceiling, programs, windows} = body;
  if (!permits('admin',ceiling) || !validCatalog(programs) || typeof windows !== 'boolean') return false;
  if (body.canRemove !== undefined && typeof body.canRemove !== 'boolean') return false;
  if (body.canRemove && (ceiling !== 'admin' || windows)) return false;
  if(body.canDesktop!==undefined && (typeof body.canDesktop!=='boolean'||body.canDesktop&&windows))return false;
  const localLimit = storedLevel(ceiling,body.canRemove,body.canDesktop);
  const catalog = JSON.stringify(programs.map(({name,label,level})=>({name,label,level})));
  const inserted = await db.prepare(`INSERT INTO ssh_sessions(access,session,revision,ceiling,programs,windows,seen)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(access) DO UPDATE SET
      session=excluded.session, ceiling=excluded.ceiling, programs=excluded.programs, windows=excluded.windows,
      seen=excluded.seen, mode='read', revision=excluded.revision
    WHERE ssh_sessions.seen<=? RETURNING session`)
    .bind(access,session,crypto.randomUUID(),localLimit,catalog,+windows,now,now-onlineMs).first();
  if (inserted) return true;
  const same = await db.prepare(`UPDATE ssh_sessions SET seen=? WHERE access=? AND session=?
    AND ceiling=? AND programs=? AND windows=? AND seen>? RETURNING session`)
    .bind(now,access,session,localLimit,catalog,+windows,now-onlineMs).first();
  return !!same;
}

export async function helperSshCommands(req, db, env={}) {
  if (req.method !== 'POST') return json({ error: 'POST erforderlich.' }, 405);
  const match = /^Bearer (njob_[a-f0-9]{64})$/.exec(req.headers.get('authorization') || '');
  if (!match) return json({ error: 'Befehlscode fehlt.' }, 401);
  if (!db) return json({ error: 'D1 ist nicht eingerichtet.' }, 503);
  try {
    const hash = await tokenHash(match[1]);
    const access = await db.prepare('SELECT id FROM ssh_access WHERE token_hash = ?').bind(hash).first();
    if (!access) return json({ error: 'Befehlszugang widerrufen oder ungültig.' }, 401);
    const frame=req.headers.get('x-nemo-desktop')==='result';
    const body = await readSshJson(req, frame?2400000:32768);
    if(frame&&body?.type!=='deskResult')return json({error:'Ungültige Desktop-Antwort.'},400);
    const now = Date.now();
    if (!uuid(body?.session) || body.protocol !== 2)
      return json({error:'Bitte den SSH-Helfer aktualisieren.'},426);
    await ensureSshSchema(db);
    const session = body.session;
    if (body.type === 'unregister') {
      const removed=await db.prepare('DELETE FROM ssh_sessions WHERE access=? AND session=? RETURNING *').bind(access.id,session).first();
      if(removed&&sshAccess(removed).allowDesktop)await cancelDesktop(env,removed);
      return json({ok:true});
    }
    if (body.type === 'poll') {
      if (body.programs !== undefined && !await register(db,access.id,body,now)) return stale();
      const grant = await db.prepare('SELECT * FROM ssh_sessions WHERE access=? AND session=? AND seen>?')
        .bind(access.id,session,now-onlineMs).first();
      if (!grant) return json({job:null,register:true});
      const job = await db.prepare(`UPDATE ssh_requests SET state='awaiting'
        WHERE access=? AND session=? AND revision=? AND created>=? AND state='queued'
        AND EXISTS (SELECT 1 FROM ssh_sessions WHERE access=? AND revision=?)
        RETURNING id,action,input,revision`).bind(access.id,session,grant.revision,now-pickupMs,access.id,grant.revision).first();
      const {mode,allowRemoval,allowDesktop} = sshAccess(grant);
      if(!job&&allowDesktop&&env.CHAT_REPLIES){
        const offer=await (await relay(env,grant,'pull')).json();
        return json({job:null,desktop:offer.desktop});
      }
      return json({job:job?{...job,mode,allowRemoval}:null});
    }
    if (!uuid(body.id) || !uuid(body.revision)) return json({error:'Ungültiger Auftrag.'},400);
    if(body.type==='deskConfirm'||body.type==='deskResult'){
      const grant=await db.prepare('SELECT * FROM ssh_sessions WHERE access=? AND session=? AND revision=? AND seen>?')
        .bind(access.id,session,body.revision,now-onlineMs).first();
      if(!grant||!sshAccess(grant).allowDesktop||!env.CHAT_REPLIES)return json({ok:false});
      return await relay(env,grant,body.type==='deskConfirm'?'confirm':'finish',
        {id:body.id,status:body.status,result:body.result});
    }
    if (body.type === 'heartbeat') {
      // Keep the connection alive during a long transaction without delivering another job.
      const current = await db.prepare(`UPDATE ssh_sessions SET seen=? WHERE access=? AND session=? AND seen>?
        AND EXISTS (SELECT 1 FROM ssh_requests r WHERE r.access=ssh_sessions.access
        AND r.session=ssh_sessions.session AND r.id=? AND r.revision=?
        AND r.state IN ('awaiting','running') AND r.expires>?) RETURNING access`)
        .bind(now,access.id,session,now-onlineMs,body.id,body.revision,now).first();
      return json({active:!!current});
    }
    if (body.type === 'confirm') {
      if (!permits('admin',body.mode)) return json({approved:false});
      // Final authorization for every action, after any terminal confirmation and just before SSH.
      const job = await db.prepare(`UPDATE ssh_requests SET state='running'
        WHERE access=? AND session=? AND revision=? AND id=? AND state='awaiting'
        AND created>=? AND expires>? AND EXISTS (SELECT 1 FROM ssh_sessions s
          WHERE s.access=ssh_requests.access AND s.revision=ssh_requests.revision AND s.session=ssh_requests.session
          AND replace(s.mode,'+desktop','')=? AND s.seen>? AND (ssh_requests.action<>'remove_package'
            OR (replace(s.mode,'+desktop','')=? AND replace(s.ceiling,'+desktop','')=? AND s.windows=0))) RETURNING id`)
        .bind(access.id,session,body.revision,body.id,now-confirmationMs,now,storedLevel(body.mode,body.allowRemoval),
          now-onlineMs,storedLevel('admin',true),storedLevel('admin',true)).first();
      return json({approved:!!job});
    }
    if (body.type !== 'result' || !Number.isSafeInteger(body.exitCode) ||
        typeof body.stdout !== 'string' || typeof body.stderr !== 'string') return json({error:'Ungültiges Ergebnis.'},400);
    const result = JSON.stringify({exitCode:body.exitCode,stdout:body.stdout.slice(0,4000),stderr:body.stderr.slice(0,1200)});
    await db.prepare(`UPDATE ssh_requests SET state='done', result=? WHERE access=? AND session=? AND revision=?
      AND id=? AND expires>=? AND (state='running' OR (state='awaiting' AND ?!=0))`)
      .bind(result,access.id,session,body.revision,body.id,now,body.exitCode).run();
    return json({ok:true});
  } catch { return json({error:'SSH-Auftragsdienst derzeit nicht verfügbar.'},503); }
}
