const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

async function tokenHash(token) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))));
}

async function smallReport(req) {
  if (!req.body) return null;
  const reader = req.body.getReader();
  const buffer = new Uint8Array(1024);
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.length > buffer.length - length) { await reader.cancel(); return null; }
      buffer.set(value, length);
      length += value.length;
    }
    const { os, release, arch, cpus } = JSON.parse(new TextDecoder().decode(buffer.subarray(0, length)));
    if (!['Linux', 'Darwin', 'Windows'].includes(os)) return null;
    if (typeof release !== 'string' || !/^[0-9][A-Za-z0-9.+_~-]{0,95}$/.test(release)) return null;
    if (typeof arch !== 'string' || !/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/.test(arch)) return null;
    if (cpus !== null && (!Number.isInteger(cpus) || cpus < 1 || cpus > 1048576)) return null;
    return { os, release, arch, cpus };
  } catch { return null; }
  finally { reader.releaseLock(); }
}

// This endpoint accepts only the resource's write token. It cannot read a report or create a pairing.
export async function receiveSshReport(req, db) {
  if (req.method !== 'POST') return json({ error: 'POST erforderlich.' }, 405);
  const match = /^Bearer (nssh_[0-9a-f]{64})$/.exec(req.headers.get('authorization') || '');
  if (!match) return json({ error: 'Ungültiger Kopplungscode.' }, 401);
  if (!db) return json({ error: 'D1 ist nicht eingerichtet.' }, 503);
  const report = await smallReport(req);
  if (!report) return json({ error: 'Ungültiger Systembericht.' }, 400);
  const hash = await tokenHash(match[1]);
  try {
    const update = await db.prepare('UPDATE ssh_resource SET report = ?, received = ? WHERE slot = 1 AND token_hash = ?')
      .bind(JSON.stringify(report), Date.now(), hash).run();
    if (update.meta.changes === 1) return json({ ok: true });
  } catch (error) {
    if (!String(error.message).includes('no such table')) return json({ error: 'Speichern derzeit nicht möglich.' }, 503);
  }
  return json({ error: 'Kopplungscode ungültig oder widerrufen.' }, 401);
}

// All management requests have already passed the chat's normal password check.
export async function manageSshResource(req, db) {
  if (!db) return json({ error: 'D1 ist nicht eingerichtet.' }, 503);
  try {
    await db.prepare(`CREATE TABLE IF NOT EXISTS ssh_resource (
      slot INTEGER PRIMARY KEY CHECK(slot = 1), pairing TEXT NOT NULL, token_hash TEXT NOT NULL,
      report TEXT, received INTEGER
    )`).run();
    if (req.method === 'GET') {
      const row = await db.prepare('SELECT pairing, report, received FROM ssh_resource WHERE slot = 1').first();
      return json({ pairing: row?.pairing || null, report: row?.report ? JSON.parse(row.report) : null, received: row?.received || null });
    }
    if (req.method === 'POST') {
      const token = 'nssh_' + hex(crypto.getRandomValues(new Uint8Array(32)));
      const pairing = crypto.randomUUID();
      const saved = await db.prepare('INSERT INTO ssh_resource (slot, pairing, token_hash) VALUES (1, ?, ?) ON CONFLICT(slot) DO NOTHING')
        .bind(pairing, await tokenHash(token)).run();
      if (!saved.meta.changes) return json({ error: 'Ein Rechner ist bereits gekoppelt. Aktualisiere die Ansicht.' }, 409);
      return json({ pairing, token }, 201);
    }
    if (req.method === 'DELETE') {
      const pairing = new URL(req.url).searchParams.get('pairing');
      if (!pairing) return json({ error: 'Kopplung fehlt.' }, 400);
      const deleted = await db.prepare('DELETE FROM ssh_resource WHERE slot = 1 AND pairing = ?').bind(pairing).run();
      if (!deleted.meta.changes) return json({ error: 'Die Kopplung hat sich geändert. Aktualisiere die Ansicht.' }, 409);
      return json({ ok: true });
    }
    return json({ error: 'Methode nicht unterstützt.' }, 405);
  } catch { return json({ error: 'Die Rechnerverbindung ist derzeit nicht verfügbar.' }, 503); }
}
