import {ensureProjects,validId} from './projects.js';

const MiB=1024*1024,partSize=384*1024;
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store'}});
function encode(bytes){
  if(bytes.toBase64)return bytes.toBase64();
  let chars='';
  for(let i=0;i<bytes.length;i+=8192)chars+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(chars);
}
function decode(s){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
  const chars=atob(s),bytes=new Uint8Array(chars.length);
  for(let i=0;i<chars.length;i++)bytes[i]=chars.charCodeAt(i);
  return bytes;
}
async function put(req,db,project,id){
  const limit=9*MiB,reader=req.body?.getReader(),pieces=[];
  if(!reader)return json({error:'Die Datei fehlt.'},400);
  let length=0;
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    length+=value.byteLength;
    if(length>limit){await reader.cancel();return json({error:'Maximal 8 MiB je Datei.'},413)}
    pieces.push(value);
  }
  let form;
  try{form=await new Response(new Blob(pieces),{headers:{'content-type':req.headers.get('content-type')||''}}).formData()}
  catch{return json({error:'Datei konnte nicht gelesen werden.'},400)}
  const f=form.get('file'),thumb=form.get('thumb')||'',raw=form.get('excerpt')||'';
  // Multipart converts line breaks to CRLF. Count the original logical
  // lines for the text excerpt, leaving the uploaded file bytes unchanged.
  if(typeof raw!=='string'||raw.length>24000)return json({error:'Ungültige Dateivorschau.'},400);
  const excerpt=raw.replace(/\r\n?/g,'\n');
  if(!(f instanceof Blob)||typeof f.name!=='string')return json({error:'Die Datei fehlt.'},400);
  const name=f.name.trim().normalize('NFC');
  if(!name||/^\.+$/.test(name)||name.length>180||/[\\/\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(name))return json({error:'Ungültiger Dateiname.'},400);
  if(f.size>8*MiB)return json({error:'Maximal 8 MiB je Datei.'},413);
  if(excerpt.length>12000||typeof thumb!=='string'||thumb.length>190000||
     (thumb&&!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(thumb)))return json({error:'Ungültige Dateivorschau.'},400);
  const bytes=new Uint8Array(await f.arrayBuffer()),digest=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
  const existing=()=>db.prepare('SELECT id,name,digest FROM project_files WHERE project_id=? AND (id=? OR name=?)').bind(project,id,name).first();
  const duplicate=row=>row.name===name&&row.digest===digest?json({id:row.id}):json({error:'Der Dateiname ist bereits vergeben.'},409);
  const old=await existing();if(old)return duplicate(old);
  const insert='INSERT INTO project_files(id,project_id,name,type,size,digest,excerpt,thumb,created) SELECT ?,?,?,?,?,?,?,?,? FROM projects WHERE id=? AND archived=0 AND (SELECT COUNT(*) FROM project_files WHERE project_id=?)<32 AND (SELECT COALESCE(SUM(size),0) FROM project_files WHERE project_id=?)+?<=33554432';
  const statements=[db.prepare(insert).bind(id,project,name,f.type.slice(0,120),f.size,digest,excerpt,thumb,Date.now(),project,project,project,f.size)];
  for(let i=0;i<bytes.length;i+=partSize){
    statements.push(db.prepare('INSERT INTO project_file_parts(file_id,part,data) SELECT id,?,? FROM project_files WHERE project_id=? AND id=?')
      .bind(i/partSize,encode(bytes.subarray(i,i+partSize)),project,id));
  }
  try{
    const [added]=await db.batch(statements);
    if(!added.meta.changes)return json({error:'Projekt geschlossen oder Speicherlimit erreicht (32 Dateien, zusammen 32 MiB).'},409);
  }catch(error){const row=await existing();if(row)return duplicate(row);throw error}
  return json({id},201);
}
export async function handleProjectFiles(req,env){
  const db=env.DB,q=new URL(req.url).searchParams,id=q.get('id'),project=q.get('project'),view=q.get('view');
  if(!db)return json({error:'D1-Verbindung fehlt.'},503);
  if(!validId(project)||(id!==null&&!validId(id)))return json({error:'Ungültige ID.'},400);
  try{
    await ensureProjects(db);
    if(!await db.prepare('SELECT 1 FROM projects WHERE id=? AND archived=0').bind(project).first())return json({error:'Projekt aufgelöst.'},404);
    if(req.method==='GET'&&!id){
      const extra=view==='names'?'':view==='context'?",substr(excerpt,1,4000) AS excerpt,(thumb<>'') AS has_thumb":',thumb';
      const {results}=await db.prepare('SELECT id,name,type,size,created'+extra+' FROM project_files WHERE project_id=? ORDER BY created DESC,id').bind(project).all();
      return json({files:results});
    }
    if(req.method==='PUT'&&id)return await put(req,db,project,id);
    if(req.method==='DELETE'&&id){
      await db.prepare('DELETE FROM project_files WHERE project_id=? AND id=?').bind(project,id).run();
      return json({ok:true});
    }
    if(req.method==='GET'&&id){
      if(view==='thumb'){
        const f=await db.prepare('SELECT thumb FROM project_files WHERE project_id=? AND id=?').bind(project,id).first();
        return f?json(f):json({error:'Datei entfernt.'},404);
      }
      const [meta,parts]=await db.batch([
        db.prepare('SELECT size FROM project_files WHERE project_id=? AND id=?').bind(project,id),
        db.prepare('SELECT data FROM project_file_parts JOIN project_files ON id=file_id WHERE project_id=? AND file_id=? ORDER BY part').bind(project,id)]);
      if(!meta.results.length)return json({error:'Datei entfernt.'},404);
      const blob=new Blob(parts.results.map(p=>decode(p.data)));
      if(blob.size!==meta.results[0].size)throw new Error('Unvollständige Datei');
      return new Response(blob,{headers:{'content-type':'application/octet-stream','content-disposition':'attachment','cache-control':'no-store','x-content-type-options':'nosniff'}});
    }
    return json({error:'Methode nicht unterstützt.'},405);
  }catch{return json({error:'Projektdateien sind gerade nicht erreichbar.'},503)}
}
