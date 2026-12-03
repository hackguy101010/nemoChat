const json = (body,status=200) => Response.json(body,{status,headers:{'cache-control':'no-store'}});
const conflict = () => json({error:'Das Projekt wurde inzwischen geändert. Lade die aktuelle Fassung.'},409);
export const validId = id => typeof id === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id);
const fields = 'id,name,facts,share_history,revision';
const project = row => ({id:row.id,name:row.name,facts:row.facts,shareHistory:!!row.share_history,revision:row.revision});

const ready=new WeakMap();
export function ensureProjects(db){
  if(!ready.has(db)){
    const statements=[
      `CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, facts TEXT NOT NULL,
      share_history INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0
    )`,
      `CREATE TABLE IF NOT EXISTS project_files (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id), name TEXT NOT NULL COLLATE NOCASE,
        type TEXT NOT NULL,size INTEGER NOT NULL,digest TEXT NOT NULL,excerpt TEXT NOT NULL,thumb TEXT NOT NULL,
        created INTEGER NOT NULL,UNIQUE(project_id,name))`,
      `CREATE TABLE IF NOT EXISTS project_file_parts (
        file_id TEXT NOT NULL REFERENCES project_files(id) ON DELETE CASCADE,
        part INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(file_id,part))`,
      `CREATE TRIGGER IF NOT EXISTS clear_project_files AFTER UPDATE OF archived ON projects WHEN NEW.archived=1
        BEGIN DELETE FROM project_files WHERE project_id=NEW.id; END`
    ];
    ready.set(db,db.batch(statements.map(s=>db.prepare(s))).catch(e=>{ready.delete(db);throw e}));
  }
  return ready.get(db);
}

export async function handleProjects(req,env) {
  const db=env.DB;
  if (!db) return json({error:'Für Projekte wird die D1-Verbindung DB benötigt.'},503);
  if (!['GET','PUT','DELETE'].includes(req.method)) return json({error:'Methode nicht unterstützt.'},405);
  const params=new URL(req.url).searchParams;
  let input;
  if (req.method!=='GET') {
    try { input=await req.json(); } catch { return json({error:'Ungültige Projektdaten.'},400); }
  }
  const id=req.method==='GET'?params.get('id'):input?.id;
  if ((id!==null || req.method!=='GET') && !validId(id)) return json({error:'Ungültige Projekt-ID.'},400);
  if (req.method!=='GET' && (!Number.isSafeInteger(input.revision) || input.revision<0))
    return json({error:'Ungültige Projektversion.'},400);
  try {
    await ensureProjects(db);
    const find=()=>db.prepare('SELECT '+fields+' FROM projects WHERE id=? AND archived=0').bind(id).first();
    if (req.method==='GET') {
      if (id) {
        const row=await find();
        return row?json({project:project(row)}):json({error:'Dieses Projekt wurde aufgelöst.'},404);
      }
      const {results}=await db.prepare('SELECT '+fields+' FROM projects WHERE archived=0 ORDER BY name,id').all();
      return json({projects:results.map(project)});
    }
    if (req.method==='DELETE') {
      const result=await db.prepare("UPDATE projects SET archived=1,name='',facts='',share_history=0,revision=revision+1 WHERE id=? AND revision=? AND archived=0").bind(id,input.revision).run();
      return !result.meta.changes && await find()?conflict():json({ok:true});
    }
    const name=typeof input.name==='string'?input.name.trim():'';
    const facts=typeof input.facts==='string'?input.facts.trim():null;
    if (!name || name.length>80 || facts===null || facts.length>6000 || typeof input.shareHistory!=='boolean')
      return json({error:'Prüfe den Projektnamen (bis 80 Zeichen) und die Fakten (bis 6000 Zeichen).'},400);
    const share=Number(input.shareHistory);
    const row=input.revision===0
      ? await db.prepare('INSERT INTO projects(id,name,facts,share_history,revision) VALUES(?,?,?,?,1) ON CONFLICT(id) DO NOTHING RETURNING '+fields)
          .bind(id,name,facts,share).first()
      : await db.prepare('UPDATE projects SET name=?,facts=?,share_history=?,revision=revision+1 WHERE id=? AND revision=? AND archived=0 RETURNING '+fields)
          .bind(name,facts,share,id,input.revision).first();
    if (row) return json({project:project(row)});
    const existing=await find();
    if (!existing) return json({error:'Dieses Projekt wurde aufgelöst.'},404);
    return existing.name===name && existing.facts===facts && existing.share_history===share
      ? json({project:project(existing)}) : conflict();
  } catch { return json({error:'Die Projektdatenbank ist gerade nicht erreichbar.'},503); }
}
