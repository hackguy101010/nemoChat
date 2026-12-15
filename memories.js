import {ensureProjects,validId} from './projects.js';

const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'private, no-store'}});
const error=(message,status=400)=>json({error:message},status);
const conflict=()=>error('Der Eintrag wurde inzwischen geändert oder gelöscht. Öffne das Gedächtnis erneut.',409);
const initialized=new WeakMap();

async function ensureMemories(db){
  await ensureProjects(db);
  if(!initialized.has(db)){
    initialized.set(db,db.batch([
      db.prepare('CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, text TEXT NOT NULL, project TEXT REFERENCES projects(id), revision INTEGER NOT NULL, updated INTEGER NOT NULL)'),
      db.prepare('CREATE TRIGGER IF NOT EXISTS clear_project_memories AFTER UPDATE OF archived ON projects WHEN NEW.archived=1 BEGIN DELETE FROM memories WHERE project=NEW.id; END')
    ]).catch(e=>{initialized.delete(db);throw e}));
  }
  await initialized.get(db);
}

// Owner-only. No model or shared-chat route can write memories.
export async function handleMemories(req,{DB:db}){
  const q=new URL(req.url).searchParams;
  try{
    await ensureMemories(db);
    if(req.method==='GET'){
      const project=q.get('project'),all=q.get('view')==='manage';
      if(project!==null&&!validId(project))return error('Ungültiges Projekt.');
      const {results}=await db.prepare('SELECT m.id,m.text,m.project,m.revision,m.updated,p.name AS projectName FROM memories m LEFT JOIN projects p ON m.project=p.id WHERE (m.project IS NULL OR (p.archived=0 AND (?=1 OR m.project=?))) ORDER BY m.updated DESC,m.id')
        .bind(Number(all),project).all();
      return json({items:results});
    }
    if(!req.headers.get('content-type')?.startsWith('application/json'))return error('JSON erforderlich.',415);
    const data=await req.json().catch(()=>null);
    if(!validId(data?.id)||!Number.isSafeInteger(data.revision)||data.revision<0)return error('Ungültiger Eintrag.');
    const {id,revision,project=null}=data;
    if(req.method==='DELETE'){
      const r=await db.prepare('DELETE FROM memories WHERE id=? AND revision=?').bind(id,revision).run();
      return r.meta.changes?json({ok:true}):conflict();
    }
    const text=typeof data.text==='string'?data.text.trim():'';
    if(!text||text.length>1000||text.includes('\0'))return error('Gib 1 bis 1.000 Zeichen ein.');
    if(project!==null&&!validId(project))return error('Ungültiges Projekt.');
    const allowed='(? IS NULL OR EXISTS (SELECT 1 FROM projects WHERE id=? AND archived=0))';
    const result=revision===0?
      await db.prepare('INSERT INTO memories(id,text,project,revision,updated) SELECT ?,?,?,1,? WHERE '+allowed+' AND (SELECT COUNT(*) FROM memories)<100 ON CONFLICT(id) DO NOTHING')
        .bind(id,text,project,Date.now(),project,project).run():
      await db.prepare('UPDATE memories SET text=?,project=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND '+allowed)
        .bind(text,project,Date.now(),id,revision,project,project).run();
    if(!result.meta.changes)return revision?conflict():error('Speichern fehlgeschlagen. Prüfe das Projekt und das Limit von 100 Einträgen.',409);
    return json({id,revision:revision+1},revision?200:201);
  }catch{return error('Das Gedächtnis ist derzeit nicht erreichbar.',503)}
}
