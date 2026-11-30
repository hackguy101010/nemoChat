const ready = new WeakMap();

async function prepareSchema(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS task_plans (
    id TEXT PRIMARY KEY, task TEXT NOT NULL, days_mask INTEGER NOT NULL, local_time TEXT NOT NULL,
    time_zone TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0, next_at INTEGER
  )`).run();
  const columns = () => db.prepare('PRAGMA table_info(task_plans)').all();
  const hasNext = info => info.results.some(column => column.name === 'next_at');
  if (!hasNext(await columns())) {
    try { await db.prepare('ALTER TABLE task_plans ADD COLUMN next_at INTEGER').run(); }
    catch (error) { if (!hasNext(await columns())) throw error; }
  }
  const ddl = [
    'CREATE INDEX IF NOT EXISTS task_plans_due ON task_plans(next_at) WHERE enabled=1',
    `CREATE TABLE IF NOT EXISTS task_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id TEXT NOT NULL REFERENCES task_plans(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL, task TEXT NOT NULL, zone TEXT NOT NULL, scheduled_at INTEGER NOT NULL,
      state TEXT NOT NULL, available_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      token TEXT, result TEXT, sources TEXT, error TEXT, finished_at INTEGER, UNIQUE(plan_id, scheduled_at)
    )`,
    'CREATE INDEX IF NOT EXISTS task_runs_history ON task_runs(plan_id,id DESC)',
    "CREATE INDEX IF NOT EXISTS task_runs_ready ON task_runs(available_at,id) WHERE state IN ('queued','running')"
  ];
  await db.batch(ddl.map(sql => db.prepare(sql)));
}

export function ensureTaskStore(db) {
  if (!ready.has(db)) ready.set(db, prepareSchema(db).catch(error => { ready.delete(db); throw error; }));
  return ready.get(db);
}
