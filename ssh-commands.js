import { ensureSshSchema, hex, json, readSshJson, tokenHash } from './ssh-resource.js';

const versions = new Set(['python_version', 'node_version', 'git_version', 'ffmpeg_version']);
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const pickupMs = 30000;
const lifetimeMs = 75000;
const onlineMs = 45000;

function validAction(action, input) {
  if (typeof input !== 'string') return false;
  if (action === 'python_math') return input.length <= 240 && !!input.trim();
  if (action === 'pandoc_plain') return input.length <= 3000 && !!input.trim();
  return versions.has(action) && !input;
}

async function changeAccess(req, db, url) {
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
  if (req.method === 'DELETE') {
    const result = await db.prepare('DELETE FROM ssh_access WHERE pairing = ? AND id = ?').bind(pairing, url.searchParams.get('access')).run();
    return result.meta.changes ? json({ ok: true }) : json({ error: 'Der Zugang hat sich geändert.' }, 409);
  }
  return json({ error: 'Methode nicht unterstützt.' }, 405);
}

export async function chatSshCommands(req, db) {
  if (!db) return json({ error: 'D1 ist nicht eingerichtet.' }, 503);
  try {
    await ensureSshSchema(db);
    const url = new URL(req.url);
    if (url.pathname === '/api/ssh-access') return await changeAccess(req, db, url);
    const now = Date.now();
    if (req.method === 'POST') {
      const job = await readSshJson(req, 18000);
      if (!uuid(job?.id) || !validAction(job.action, job.input)) return json({ error: 'Ungültige SSH-Aktion oder Eingabe.' }, 400);
      const access = await db.prepare('SELECT id, seen FROM ssh_access').first();
      if (!access || !access.seen || access.seen < now - onlineMs) return json({ error: 'Der Befehlshelfer ist offline. Starte ihn über Plus → SSH-Rechner mit --jobs.' }, 409);
      const [, inserted] = await db.batch([
        db.prepare('DELETE FROM ssh_jobs WHERE created < ?').bind(now - 3600000),
        db.prepare(`INSERT INTO ssh_jobs (id, access, action, input, state, created)
          SELECT ?, id, ?, ?, 'queued', ? FROM ssh_access WHERE id = ? AND seen >= ?
          AND NOT EXISTS (SELECT 1 FROM ssh_jobs WHERE access = ssh_access.id AND
            ((state = 'queued' AND created >= ?) OR (state = 'running' AND created >= ?)))
          ON CONFLICT(id) DO NOTHING`).bind(job.id, job.action, job.input, now, access.id, now - onlineMs, now - pickupMs, now - lifetimeMs)
      ]);
      if (!inserted.meta.changes) return json({ error: 'Der Befehlshelfer bearbeitet bereits einen Auftrag oder wurde getrennt.' }, 409);
      return json({ id: job.id }, 201);
    }
    const id = url.searchParams.get('id');
    if (!uuid(id)) return json({ error: 'Auftragsnummer fehlt.' }, 400);
    if (req.method === 'DELETE') {
      await db.prepare("UPDATE ssh_jobs SET state = 'cancelled' WHERE id = ? AND state IN ('queued','running')").bind(id).run();
      return json({ ok: true });
    }
    if (req.method !== 'GET') return json({ error: 'Methode nicht unterstützt.' }, 405);
    const job = await db.prepare('SELECT state, created, result FROM ssh_jobs WHERE id = ?').bind(id).first();
    if (!job) return json({ error: 'Auftrag abgelaufen oder Zugang getrennt.' }, 404);
    const expired = (job.state === 'queued' && job.created < now - pickupMs) || (job.state === 'running' && job.created < now - lifetimeMs);
    return json({ state: expired ? 'expired' : job.state, result: job.result ? JSON.parse(job.result) : null });
  } catch { return json({ error: 'Der SSH-Auftragsdienst ist derzeit nicht verfügbar.' }, 503); }
}

export async function helperSshCommands(req, db) {
  if (req.method !== 'POST') return json({ error: 'POST erforderlich.' }, 405);
  const match = /^Bearer (njob_[a-f0-9]{64})$/.exec(req.headers.get('authorization') || '');
  if (!match) return json({ error: 'Befehlscode fehlt.' }, 401);
  if (!db) return json({ error: 'D1 ist nicht eingerichtet.' }, 503);
  try {
    const hash = await tokenHash(match[1]);
    const access = await db.prepare('SELECT id, seen FROM ssh_access WHERE token_hash = ?').bind(hash).first();
    if (!access) return json({ error: 'Befehlszugang widerrufen oder ungültig.' }, 401);
    const body = await readSshJson(req, 32768);
    const now = Date.now();
    if (body?.type === 'poll') {
      if (!access.seen || access.seen <= now - 15000) await db.prepare('UPDATE ssh_access SET seen = ? WHERE id = ?').bind(now, access.id).run();
      const job = await db.prepare(`UPDATE ssh_jobs SET state = 'running' WHERE id = (
        SELECT id FROM ssh_jobs WHERE access = ? AND state = 'queued' AND created >= ? ORDER BY created LIMIT 1
      ) AND state = 'queued' RETURNING id, action, input`).bind(access.id, now - pickupMs).first();
      return json({ job });
    }
    if (body?.type !== 'result' || !uuid(body.id) || !Number.isSafeInteger(body.exitCode) ||
        typeof body.stdout !== 'string' || typeof body.stderr !== 'string') return json({ error: 'Ungültiges Ergebnis.' }, 400);
    const result = JSON.stringify({ exitCode: body.exitCode, stdout: body.stdout.slice(0, 4000), stderr: body.stderr.slice(0, 1200) });
    await db.prepare("UPDATE ssh_jobs SET state = 'done', result = ? WHERE access = ? AND id = ? AND state = 'running' AND created >= ?")
      .bind(result, access.id, body.id, now - lifetimeMs).run();
    return json({ ok: true });
  } catch { return json({ error: 'SSH-Auftragsdienst derzeit nicht verfügbar.' }, 503); }
}
