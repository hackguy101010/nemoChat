const json = (value, status = 200) => Response.json(value, {status, headers: {'cache-control':'no-store'}});
const columns = 'id, task, days_mask, local_time, time_zone, revision';
const conflict = () => json({error:'Der Zeitplan wurde inzwischen geändert. Öffne die aktuelle Fassung erneut.'}, 409);
const weekdays = [1, 2, 3, 4, 5, 6, 7];

function readPlan(row) {
  return {id:row.id, task:row.task, days:weekdays.filter(d => row.days_mask & (1 << (d - 1))),
    time:row.local_time, zone:row.time_zone, revision:row.revision};
}

function normalize(input) {
  const task = typeof input.task === 'string' ? input.task.trim() : '';
  if (!task || task.length > 2400) throw new Error('Der Auftrag muss zwischen 1 und 2400 Zeichen lang sein.');
  if (!Array.isArray(input.days) || !input.days.length || input.days.some(d => !weekdays.includes(d))) {
    throw new Error('Wähle mindestens einen Wochentag.');
  }
  if (typeof input.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.time)) {
    throw new Error('Gib eine genaue Uhrzeit an.');
  }
  if (typeof input.zone !== 'string' || !input.zone.trim() || input.zone.length > 100) throw new Error('Prüfe die Zeitzone.');
  let zone;
  try {zone = new Intl.DateTimeFormat('de', {timeZone:input.zone.trim()}).resolvedOptions().timeZone}
  catch {throw new Error('Unbekannte Zeitzone. Verwende zum Beispiel Europe/Berlin.')}
  return {task, mask:input.days.reduce((mask,d) => mask | (1 << (d - 1)), 0), time:input.time, zone};
}

export async function handleTaskPlans(req, env) {
  if (!['GET','PUT','DELETE'].includes(req.method)) return json({error:'Methode nicht unterstützt.'},405);
  if (!env.DB) return json({error:'Zum Speichern der Zeitpläne wird die D1-Verbindung DB benötigt.'},503);
  let input, plan;
  if (req.method !== 'GET') {
    try {input = await req.json()} catch {return json({error:'Ungültige Anfrage.'},400)}
    if (!input || typeof input.id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(input.id) ||
        !Number.isSafeInteger(input.revision) || input.revision < 0) return json({error:'Ungültige Zeitplan-Version.'},400);
    if (req.method === 'PUT') {
      try {plan = normalize(input)} catch (error) {return json({error:error.message},400)}
    }
  }
  const db = env.DB;
  try {
    await db.prepare('CREATE TABLE IF NOT EXISTS task_plans (id TEXT PRIMARY KEY, task TEXT NOT NULL, days_mask INTEGER NOT NULL, local_time TEXT NOT NULL, time_zone TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, enabled INTEGER NOT NULL DEFAULT 0)').run();
    if (req.method === 'GET') {
      const rows = await db.prepare('SELECT ' + columns + ' FROM task_plans ORDER BY updated_at DESC, id').all();
      return json({plans:rows.results.map(readPlan)});
    }
    const find = () => db.prepare('SELECT ' + columns + ' FROM task_plans WHERE id=?').bind(input.id).first();
    if (req.method === 'DELETE') {
      const removed = await db.prepare('DELETE FROM task_plans WHERE id=? AND revision=?').bind(input.id,input.revision).run();
      if (!removed.meta.changes && await find()) return conflict();
      return json({ok:true});
    }
    const fields = [plan.task, plan.mask, plan.time, plan.zone];
    let row;
    if (input.revision === 0) {
      row = await db.prepare('INSERT INTO task_plans (id,task,days_mask,local_time,time_zone,revision,updated_at) VALUES (?,?,?,?,?,1,?) ON CONFLICT(id) DO NOTHING RETURNING ' + columns)
        .bind(input.id,...fields,Date.now()).first();
    } else {
      row = await db.prepare('UPDATE task_plans SET task=?,days_mask=?,local_time=?,time_zone=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? RETURNING ' + columns)
        .bind(...fields,Date.now(),input.id,input.revision).first();
    }
    if (!row) {
      // Recover a save whose successful response did not reach the browser.
      row = await find();
      if (!row || row.task!==plan.task || row.days_mask!==plan.mask || row.local_time!==plan.time || row.time_zone!==plan.zone) return conflict();
    }
    return json({plan:readPlan(row)});
  } catch {return json({error:'Die Zeitplan-Datenbank ist gerade nicht erreichbar.'},503)}
}
