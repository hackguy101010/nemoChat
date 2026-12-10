import { ensureSshSchema, hex, json, readSshJson, tokenHash } from './ssh-resource.js';

const versions = new Set(['python_version', 'node_version', 'git_version', 'ffmpeg_version']);
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const pickupMs = 30000;
const lifetimeMs = 100000;
const programName = value => typeof value === 'string' && /^local_[a-z][a-z0-9_]{0,31}$/.test(value);

function validCatalog(items) {
  return Array.isArray(items) && items.length <= 12 && items.every(item => programName(item?.name)
    && typeof item.label === 'string' && item.label.length <= 100 && !/[\u0000-\u001f\u007f]/.test(item.label))
    && new Set(items.map(item => item.name)).size === items.length;
}
const onlineMs = 45000;

function validAction(action, input) {
  if (typeof input !== 'string') return false;
  if (action === 'python_math') return input.length <= 240 && !!input.trim();
  if (action === 'pandoc_plain') return input.length <= 3000 && !!input.trim();
  return (versions.has(action) || programName(action)) && !input;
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
      const custom = programName(job.action);
      if (custom && !uuid(job.session)) return json({ error: 'Programmliste des Helfers erneut laden.' }, 409);
      const session = custom ? job.session : '';
      const [, inserted] = await db.batch([
        db.prepare('DELETE FROM ssh_jobs WHERE created < ?').bind(now - 3600000),
        db.prepare(`INSERT INTO ssh_jobs (id, access, action, input, state, created)
          SELECT ?, id, ?, ?, 'queued', ? FROM ssh_access WHERE id = ? AND seen >= ?
          AND (? = '' OR EXISTS (SELECT 1 FROM ssh_program_catalog c, json_each(c.programs) p
            WHERE c.access = ssh_access.id AND c.session = ? AND c.seen >= ? AND json_extract(p.value, '$.name') = ?))
          AND NOT EXISTS (SELECT 1 FROM ssh_jobs WHERE access = ssh_access.id AND
            ((state = 'queued' AND created >= ?) OR (state IN ('awaiting','running') AND created >= ?)))
          ON CONFLICT(id) DO NOTHING`).bind(job.id, job.action, custom ? session : job.input, now, access.id, now - onlineMs, session, session, now - onlineMs, job.action, now - pickupMs, now - lifetimeMs)
      ]);
      if (!inserted.meta.changes) return json({ error: 'Der Helfer ist belegt oder die Programmliste hat sich geändert. Aktualisiere die Ansicht.' }, 409);
      return json({ id: job.id }, 201);
    }
    const id = url.searchParams.get('id');
    if (!uuid(id)) return json({ error: 'Auftragsnummer fehlt.' }, 400);
    if (req.method === 'DELETE') {
      await db.prepare("UPDATE ssh_jobs SET state = 'cancelled' WHERE id = ? AND state IN ('queued','awaiting','running')").bind(id).run();
      return json({ ok: true });
    }
    if (req.method !== 'GET') return json({ error: 'Methode nicht unterstützt.' }, 405);
    const job = await db.prepare('SELECT state, created, result FROM ssh_jobs WHERE id = ?').bind(id).first();
    if (!job) return json({ error: 'Auftrag abgelaufen oder Zugang getrennt.' }, 404);
    const expired = (job.state === 'queued' && job.created < now - pickupMs) || (['awaiting','running'].includes(job.state) && job.created < now - lifetimeMs);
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
    const session = uuid(body?.session) ? body.session : '';
    if (body?.type === 'unregister' && session) {
      await db.batch([
        db.prepare('DELETE FROM ssh_program_catalog WHERE access = ? AND session = ?').bind(access.id, session),
        db.prepare(`UPDATE ssh_jobs SET state = 'cancelled' WHERE access = ? AND input = ?
          AND action GLOB 'local_*' AND state IN ('queued','awaiting')`).bind(access.id, session)
      ]);
      return json({ ok: true });
    }
    if (body?.type === 'poll') {
      if (body.programs !== undefined) {
        if (!session || !validCatalog(body.programs)) return json({ error: 'Ungültige lokale Programmliste.' }, 400);
        await ensureSshSchema(db);
        const catalog = JSON.stringify(body.programs.map(({name, label}) => ({name, label})));
        await db.prepare(`INSERT INTO ssh_program_catalog(access, session, programs, seen) VALUES (?, ?, ?, ?)
          ON CONFLICT(access) DO UPDATE SET session = excluded.session, programs = excluded.programs, seen = excluded.seen
          WHERE ssh_program_catalog.session = excluded.session OR ssh_program_catalog.seen < ?`)
          .bind(access.id, session, catalog, now, now - onlineMs).run();
      }
      if (!access.seen || access.seen <= now - 15000) await db.prepare('UPDATE ssh_access SET seen = ? WHERE id = ?').bind(now, access.id).run();
      const job = await db.prepare(`UPDATE ssh_jobs SET state = CASE WHEN action GLOB 'local_*' THEN 'awaiting' ELSE 'running' END WHERE id = (
        SELECT id FROM ssh_jobs WHERE access = ? AND state = 'queued' AND created >= ? AND (action NOT GLOB 'local_*' OR input = ?) ORDER BY created LIMIT 1
      ) AND state = 'queued' RETURNING id, action, input`).bind(access.id, now - pickupMs, session).first();
      if (programName(job?.action)) job.input = '';
      return json({ job });
    }
    if (body?.type === 'confirm' && session && uuid(body.id)) {
      const row = await db.prepare(`UPDATE ssh_jobs SET state = 'running' WHERE access = ? AND id = ?
        AND state = 'awaiting' AND input = ? AND created >= ? RETURNING id`).bind(access.id, body.id, session, now - lifetimeMs + 25000).first();
      return json({ approved: !!row });
    }
    if (body?.type !== 'result' || !uuid(body.id) || !Number.isSafeInteger(body.exitCode) ||
        typeof body.stdout !== 'string' || typeof body.stderr !== 'string') return json({ error: 'Ungültiges Ergebnis.' }, 400);
    const result = JSON.stringify({ exitCode: body.exitCode, stdout: body.stdout.slice(0, 4000), stderr: body.stderr.slice(0, 1200) });
    await db.prepare(`UPDATE ssh_jobs SET state = 'done', result = ? WHERE access = ? AND id = ? AND created >= ?
      AND (action NOT GLOB 'local_*' OR input = ?) AND (state = 'running' OR (state = 'awaiting' AND ? != 0))`)
      .bind(result, access.id, body.id, now - lifetimeMs, session, body.exitCode).run();
    return json({ ok: true });
  } catch { return json({ error: 'SSH-Auftragsdienst derzeit nicht verfügbar.' }, 503); }
}
