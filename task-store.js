import { ensureProjects } from './projects.js';

const ready = new WeakMap();

async function ensureColumns(db,table,definitions){
  const read=async()=>new Set((await db.prepare('PRAGMA table_info('+table+')').all()).results.map(c=>c.name));
  const existing=await read();
  for(const [name,type] of definitions){
    if(existing.has(name))continue;
    try{await db.prepare('ALTER TABLE '+table+' ADD COLUMN '+name+' '+type).run()}
    catch(error){if(!(await read()).has(name))throw error}
  }
}

async function prepareSchema(db) {
  await ensureProjects(db);
  await db.prepare(`CREATE TABLE IF NOT EXISTS task_plans (
    id TEXT PRIMARY KEY, task TEXT NOT NULL, days_mask INTEGER NOT NULL, local_time TEXT NOT NULL,
    time_zone TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0, next_at INTEGER, project_id TEXT REFERENCES projects(id), use_agents INTEGER NOT NULL DEFAULT 0,
    chat_context TEXT, context_source TEXT
  )`).run();
  // NULL keeps the previous project-based behaviour for existing rows
  // and one-off jobs. An explicit 'none' always disables context.
  await ensureColumns(db,'task_plans',[
    ['next_at','INTEGER'],['project_id','TEXT REFERENCES projects(id)'],['use_agents','INTEGER NOT NULL DEFAULT 0'],
    ['chat_context','TEXT'],['context_source','TEXT']
  ]);
  const ddl = [
    'CREATE INDEX IF NOT EXISTS task_plans_due ON task_plans(next_at) WHERE enabled=1',
    `CREATE TABLE IF NOT EXISTS task_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id TEXT NOT NULL REFERENCES task_plans(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL, task TEXT NOT NULL, zone TEXT NOT NULL, scheduled_at INTEGER NOT NULL,
      state TEXT NOT NULL, available_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
      token TEXT, result TEXT, sources TEXT, error TEXT, finished_at INTEGER, context_source TEXT, UNIQUE(plan_id, scheduled_at)
    )`,
    `CREATE TABLE IF NOT EXISTS task_run_parts (
      run_id INTEGER NOT NULL REFERENCES task_runs(id) ON DELETE CASCADE, position INTEGER NOT NULL,
      title TEXT NOT NULL, brief TEXT NOT NULL, search_query TEXT, state TEXT NOT NULL DEFAULT 'queued',
      answer TEXT, sources TEXT, error TEXT, PRIMARY KEY(run_id,position)
    )`,
    'CREATE INDEX IF NOT EXISTS task_plans_project ON task_plans(project_id)',
    `CREATE TRIGGER IF NOT EXISTS stop_project_plans AFTER UPDATE OF archived ON projects WHEN NEW.archived=1 BEGIN
       UPDATE task_plans SET enabled=0,next_at=NULL,revision=revision+1 WHERE project_id=NEW.id;
       UPDATE task_runs SET state='cancelled',token=NULL,error=NULL,finished_at=unixepoch()*1000
         WHERE plan_id IN (SELECT id FROM task_plans WHERE project_id=NEW.id) AND state IN ('queued','running');
     END`,
    `CREATE TRIGGER IF NOT EXISTS stop_context_plans AFTER UPDATE OF archived ON projects WHEN NEW.archived=1 BEGIN
       UPDATE task_plans SET enabled=0,next_at=NULL,revision=revision+1
         WHERE context_source=NEW.id AND project_id IS NOT NEW.id;
       UPDATE task_runs SET state='cancelled',token=NULL,error=NULL,finished_at=unixepoch()*1000
         WHERE plan_id IN (SELECT id FROM task_plans WHERE context_source=NEW.id) AND state IN ('queued','running');
     END`,
    'CREATE INDEX IF NOT EXISTS task_runs_history ON task_runs(plan_id,id DESC)',
    "CREATE INDEX IF NOT EXISTS task_runs_ready ON task_runs(available_at,id) WHERE state IN ('queued','running')",
    `CREATE TABLE IF NOT EXISTS push_identity (
      id INTEGER PRIMARY KEY CHECK(id=1), public_key TEXT NOT NULL, private_key TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS push_devices (
      id INTEGER PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS push_deliveries (
      id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES task_runs(id) ON DELETE CASCADE,
      device_id INTEGER NOT NULL REFERENCES push_devices(id) ON DELETE CASCADE,
      due_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, token TEXT,
      UNIQUE(run_id, device_id)
    )`,
    'CREATE INDEX IF NOT EXISTS push_due ON push_deliveries(due_at,id)',
    'CREATE INDEX IF NOT EXISTS push_expiry ON push_deliveries(expires_at)',
    'CREATE INDEX IF NOT EXISTS push_claim ON push_deliveries(token) WHERE token IS NOT NULL',
    'CREATE INDEX IF NOT EXISTS push_device_deliveries ON push_deliveries(device_id)',
    `CREATE TRIGGER IF NOT EXISTS push_when_run_finishes AFTER UPDATE OF state ON task_runs
      WHEN NEW.state='done' AND OLD.state<>'done' BEGIN
        INSERT INTO push_deliveries(run_id,device_id,due_at,expires_at)
          SELECT NEW.id,id,NEW.finished_at,NEW.finished_at+86400000 FROM push_devices;
      END`
  ];
  await db.batch(ddl.map(sql => db.prepare(sql)));
  // A result must not carry context from an earlier permission into another project.
  await ensureColumns(db,'task_runs',[['context_source','TEXT']]);
}

export function ensureTaskStore(db) {
  if (!ready.has(db)) ready.set(db, prepareSchema(db).catch(error => { ready.delete(db); throw error; }));
  return ready.get(db);
}
