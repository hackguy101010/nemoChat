import { visibleAnswer } from './shared-tools.js';
import { MODEL, postChat } from './providers.js';

const json = (body,status=200) => Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const fail = (error,status=400) => json({error},status);
const gone = () => fail('Dieser Zugang ist ungültig, abgelaufen oder wurde widerrufen.',404);
const conflict = () => fail('Der Verlauf hat sich geändert oder Nemo antwortet gerade. Aktualisiere den Verlauf und versuche es erneut.',409);
const hex = data => Array.from(new Uint8Array(data), b=>b.toString(16).padStart(2,'0')).join('');
const digest = async token => hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
const key = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(value);
const bytes = value => new TextEncoder().encode(value).length;
const mib = 1024*1024;

// A room belongs to exactly one chat. Only an explicit publication goes into it.
// The public handlers never load chats.data, attachments by private ID or project context.
async function schema(db) {
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, ts INTEGER, upd INTEGER, del INTEGER DEFAULT 0, data TEXT)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS share_rooms (
      id TEXT PRIMARY KEY, chat TEXT NOT NULL UNIQUE, title TEXT NOT NULL, messages TEXT NOT NULL, files TEXT NOT NULL,
      rev INTEGER NOT NULL DEFAULT 1, lease TEXT, busy_until INTEGER DEFAULT 0, next_send INTEGER DEFAULT 0)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS share_links (
      id TEXT PRIMARY KEY, room TEXT NOT NULL REFERENCES share_rooms(id) ON DELETE CASCADE,
      hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK(role IN ('view','edit')), created INTEGER NOT NULL,
      expires INTEGER NOT NULL, calls INTEGER NOT NULL DEFAULT 0, day INTEGER NOT NULL DEFAULT 0)`),
    db.prepare('CREATE INDEX IF NOT EXISTS share_links_room ON share_links(room)'),
    db.prepare(`CREATE TABLE IF NOT EXISTS share_parts (
      room TEXT NOT NULL REFERENCES share_rooms(id) ON DELETE CASCADE, file TEXT NOT NULL, part INTEGER NOT NULL,
      data BLOB NOT NULL, PRIMARY KEY(room,file,part))`),
    ...['INSERT','UPDATE OF del','DELETE'].map(event=>db.prepare(`CREATE TRIGGER IF NOT EXISTS share_cleanup_${event.split(' ')[0]}
      AFTER ${event} ON chats ${event==='DELETE'?'':'WHEN NEW.del=1'} BEGIN
        DELETE FROM share_rooms WHERE chat=${event==='DELETE'?'OLD':'NEW'}.id;
      END`))
  ]);
}

async function bodyOf(req,owner) {
  const type=req.headers.get('content-type')||'';
  const form=owner && type.startsWith('multipart/form-data');
  if (!form && type.split(';')[0]!=='application/json') throw Error();
  const reader=req.body.getReader(), chunks=[];
  let length=0;
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    length+=value.byteLength;
    if (length>(form ? 7*mib : 20000)) {await reader.cancel();throw Error()}
    chunks.push(value);
  }
  const data=new Response(new Blob(chunks),{headers:{'content-type':type}});
  if (!form) return {body:await data.json(),files:[]};
  const fields=await data.formData();
  return {body:JSON.parse(fields.get('data')),files:fields.getAll('file')};
}

async function issue(db,b,attachments,env) {
  if (!['view','edit'].includes(b.role) || ![1,24,168,720,0].includes(b.hours)) return fail('Prüfe Zugriffsrecht und Gültigkeit.');
  const now=Date.now(), expires=b.hours ? now+b.hours*3600000 : 0;
  const token=hex(crypto.getRandomValues(new Uint8Array(32))), hash=await digest(token);
  const id=crypto.randomUUID(),create=b.action==='create',room=create?crypto.randomUUID():b.room;
  const batch=[];
  if (create) {
    if (typeof b.title!=='string' || !b.title.trim() || b.title.length>120 || !Array.isArray(b.messages) || b.messages.length>1000)
      return fail('Prüfe Titel und Nachrichtenauswahl.');
    const messages=[];
    for(const m of b.messages) {
      if (!['user','assistant'].includes(m?.role) || typeof m.content!=='string' || !m.content.trim()) return fail('Ungültige Nachricht.');
      const text=m.role==='user'?m.content:visibleAnswer(m.content);
      if(!text.trim())return fail('Prüfe die ausgewählten Antworten erneut.');
      messages.push({author:m.role==='user'?'owner':'ai',text});
    }
    const content=JSON.stringify(messages);
    if (bytes(content)>600000) return fail('Die Auswahl ist zu groß. Wähle weniger Nachrichten.',413);
    if (!messages.length && !attachments.length) return fail('Wähle mindestens eine Nachricht oder Datei aus.');
    if (attachments.length>8 || attachments.some(f=>!(f instanceof Blob)||!f.size||!f.name||f.name.length>200)
        || attachments.reduce((n,f)=>n+f.size,0)>5*mib) return fail('Maximal 8 Dateien mit zusammen 5 MiB auswählen.',413);
    if (attachments.some(f=>!f.name.trim()||/^\.+$/.test(f.name.trim())||
        /[\\/\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/.test(f.name)))
      return fail('Ungültiger Dateiname. Prüfe den Anhang vor dem Teilen.');
    const files=attachments.map(f=>({id:crypto.randomUUID(),name:f.name,size:f.size}));
    if (env.APP_PASSWORD?.length>=8 && [b.title,...messages.map(m=>m.text),...files.map(f=>f.name)].some(t=>t.includes(env.APP_PASSWORD)))
      return fail('Die Auswahl enthält das App-Passwort. Entferne den betreffenden Inhalt.');
    const deleted=await db.prepare('SELECT 1 FROM chats WHERE id=? AND del=1').bind(b.chat).first();
    if (deleted || await db.prepare('SELECT 1 FROM share_rooms WHERE chat=?').bind(b.chat).first()) return conflict();
    batch.push(db.prepare(`INSERT INTO share_rooms(id,chat,title,messages,files)
      SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM chats WHERE id=? AND del=1)`)
      .bind(room,b.chat,b.title.trim(),content,JSON.stringify(files),b.chat));
    for (const [i,file] of attachments.entries()) {
      const buf=await file.arrayBuffer(), part=512*1024;
      for(let pos=0;pos<buf.byteLength;pos+=part)
        batch.push(db.prepare('INSERT INTO share_parts(room,file,part,data) VALUES(?,?,?,?)')
          .bind(room,files[i].id,pos/part,new Uint8Array(buf.slice(pos,pos+part))));
    }
  } else if (!key(room)||!Number.isSafeInteger(b.rev)) return conflict();
  batch.push(db.prepare('DELETE FROM share_links WHERE room=? AND expires>0 AND expires<=? AND room IN (SELECT id FROM share_rooms WHERE chat=?)').bind(room,now,b.chat));
  batch.push(db.prepare(`INSERT INTO share_links(id,room,hash,role,created,expires)
    SELECT ?,id,?,?,?,? FROM share_rooms WHERE id=? AND chat=? AND rev=?
    AND (SELECT count(*) FROM share_links WHERE room=?)<20`)
    .bind(id,hash,b.role,now,expires,room,b.chat,create?1:b.rev,room));
  const result=await db.batch(batch);
  if (!result.at(-1).meta.changes) return fail('Prüfe die Vorschau erneut. Pro Chat sind höchstens 20 aktive Links möglich.',409);
  return json({token,id,expires},201);
}

const active = 'l.hash=? AND (l.expires=0 OR l.expires>?)';
async function authorize(db,owner,b,hash) {
  if (owner) return db.prepare("SELECT id,rev,'owner' AS role FROM share_rooms WHERE chat=? AND id=?").bind(b.chat,b.room).first();
  return db.prepare('SELECT r.id,r.rev,l.role FROM share_rooms r JOIN share_links l ON l.room=r.id WHERE '+active)
    .bind(hash,Date.now()).first();
}

async function respond(env,history,signal) {
  const messages=[];
  let left=28000;
  for (const m of history.slice(-32).reverse()) {
    if (left<=0) break;
    const content=m.text.slice(-left);
    left-=content.length;
    messages.unshift({role:m.author==='ai'?'assistant':'user',content});
  }
  // A selection may begin with an answer, or contain consecutive messages from people.
  if (messages[0]?.role==='assistant') messages.unshift({role:'user',content:'Bisheriger freigegebener Verlauf'});
  for(let i=messages.length-1;i>0;i--) {
    if(messages[i].role===messages[i-1].role) {
      messages[i-1].content+='\n\n'+messages[i].content;
      messages.splice(i,1);
    }
  }
  messages.unshift({role:'system',content:'Du bist Nemo im gemeinsamen Textchat. Antworte in der Sprache der Nachricht. Du siehst nur die freigegebenen Texte. Du hast keinen Zugriff auf Dateien, private Chats, Konten oder Werkzeuge.'});
  const response=await postChat(env,{model:MODEL,messages,stream:false,max_tokens:1600,chat_template_kwargs:{enable_thinking:false}},signal);
  if (!response.ok) throw Error();
  const result=(await response.json()).choices?.[0]?.message?.content;
  const text=visibleAnswer(result).trim();
  if (!text || text.length>24000) throw Error();
  return text;
}

async function send(req,env,owner,b,hash,auth) {
  if (auth.role==='view') return fail('Dieser Link erlaubt nur das Lesen.',403);
  if (typeof b.text!=='string'||!b.text.trim()||b.text.length>4000||typeof b.ai!=='boolean'||!Number.isSafeInteger(b.rev))
    return fail('Bitte schreibe eine Nachricht mit höchstens 4.000 Zeichen.');
  if (owner&&env.APP_PASSWORD.length>=8&&b.text.includes(env.APP_PASSWORD))
    return fail('Diese Nachricht enthält das App-Passwort. Entferne es vor dem Teilen.');
  if (b.ai&&!env.NVIDIA_API_KEY) return fail('Nemo ist hier noch nicht eingerichtet. Sende die Nachricht ohne KI.',503);
  const db=env.DB, lease=crypto.randomUUID(), now=Date.now(),day=Math.floor(now/86400000);
  const access=owner?'':" AND EXISTS (SELECT 1 FROM share_links l WHERE l.room=share_rooms.id AND l.role='edit' AND "+active+")";
  const args=()=>owner?[]:[hash,Date.now()];
  if (b.rev!==auth.rev) return conflict();
  const row=await db.prepare(`UPDATE share_rooms SET lease=?,busy_until=?,next_send=?
    WHERE id=? AND rev=? AND busy_until<=? AND next_send<=?${access} RETURNING messages`)
    .bind(lease,now+105000,now+(owner?0:2500),auth.id,b.rev,now,owner?Number.MAX_SAFE_INTEGER:now,...args()).first();
  if (!row) return conflict();
  let stored=false;
  try {
    const messages=JSON.parse(row.messages);
    messages.push({author:owner?'owner':'guest',text:b.text.trim()});
    if (b.ai) {
      if (!owner) {
        const quota=await db.prepare(`UPDATE share_links AS l SET calls=CASE WHEN day=? THEN calls+1 ELSE 1 END,day=?
          WHERE ${active} AND role='edit' AND room=? AND (day<>? OR calls<30) RETURNING id`).bind(day,day,hash,Date.now(),auth.id,day).first();
        if (!quota) return fail('KI-Limit dieses Links erreicht oder Link abgelaufen. Versuche es ohne KI.',429);
      }
      const text=await respond(env,messages,AbortSignal.any([req.signal,AbortSignal.timeout(90000)]));
      messages.push({author:'ai',text});
    }
    const content=JSON.stringify(messages);
    if(bytes(content)>1400000) return fail('Der gemeinsame Verlauf ist voll.',413);
    // Recheck the exact grant at commit, including after a long model request.
    const done=await db.prepare(`UPDATE share_rooms SET messages=?,rev=rev+1,lease=NULL,busy_until=0
      WHERE id=? AND rev=? AND lease=? AND busy_until>?${access} RETURNING rev`)
      .bind(content,auth.id,b.rev,lease,Date.now(),...args()).first();
    if (!done) return gone();
    stored=true;
    return json({ok:true});
  } catch {
    return fail('Nemo konnte die Antwort nicht abschließen. Aktualisiere den Verlauf vor einem neuen Versuch.',502);
  } finally {
    if(!stored) await db.prepare('UPDATE share_rooms SET lease=NULL,busy_until=0 WHERE id=? AND lease=?').bind(auth.id,lease).run();
  }
}

export async function chatShares(req,env,owner) {
  const db=env.DB,url=new URL(req.url);
  if (!db||!env.APP_PASSWORD) return fail('Chatfreigaben sind noch nicht eingerichtet.',503);
  if (req.method!=='POST'||url.search||(req.headers.has('origin')&&req.headers.get('origin')!==url.origin)) return fail('Zugriff verweigert.',403);
  const token=!owner && /^Share ([a-f0-9]{64})$/.exec(req.headers.get('authorization')||'')?.[1];
  if (!owner&&!token) return gone();
  let data;
  try {data=await bodyOf(req,owner)} catch {return fail('Ungültige oder zu große Anfrage.')}
  const {body:b,files}=data;
  if (!b||typeof b.action!=='string') return fail('Ungültige Anfrage.');
  try {
    if (owner) {
      if (b.action==='index') {
        const {results}=await db.prepare('SELECT chat FROM share_rooms').all();
        return json({chats:results.map(r=>r.chat)});
      }
      if (!key(b.chat)) return fail('Chat fehlt.');
      if (b.action==='manage'||b.action==='create') await schema(db);
      if (b.action==='manage') {
        const room=await db.prepare('SELECT id,title,messages,files,rev FROM share_rooms WHERE chat=?').bind(b.chat).first();
        if (!room) return json({room:null,links:[]});
        const {results}=await db.prepare('SELECT id,role,created,expires FROM share_links WHERE room=? AND (expires=0 OR expires>?) ORDER BY created DESC')
          .bind(room.id,Date.now()).all();
        return json({room:room.id,title:room.title,messages:JSON.parse(room.messages),files:JSON.parse(room.files),rev:room.rev,links:results});
      }
      if (b.action==='create'||b.action==='issue') return issue(db,b,files,env).catch(()=>fail('Freigabe konnte nicht erstellt werden. Aktualisiere die Vorschau.',409));
      if (!key(b.room)) return gone();
      if (b.action==='revoke'&&key(b.link)) {
        await db.prepare('DELETE FROM share_links WHERE id=? AND room=? AND room IN (SELECT id FROM share_rooms WHERE chat=?)')
          .bind(b.link,b.room,b.chat).run();
        return json({ok:true});
      }
      if (b.action==='delete') {
        await db.prepare('DELETE FROM share_rooms WHERE id=? AND chat=?').bind(b.room,b.chat).run();
        return json({ok:true});
      }
    } else {
      const fields={read:['action','rev'],file:['action','file'],send:['action','rev','text','ai']};
      if (!Object.hasOwn(fields,b.action)||Object.keys(b).some(k=>!fields[b.action].includes(k))) return fail('Zugriff verweigert.',403);
    }
    const hash=owner?null:await digest(token),auth=await authorize(db,owner,b,hash);
    if (!auth) return gone();
    if (b.action==='send') return await send(req,env,owner,b,hash,auth);
    if (b.action==='file'&&key(b.file)) {
      const {results}=await db.prepare('SELECT data FROM share_parts WHERE room=? AND file=? ORDER BY part').bind(auth.id,b.file).all();
      if (!results.length||!await authorize(db,owner,b,hash)) return gone();
      return new Response(new Blob(results.map(p=>new Uint8Array(p.data))),{headers:{
        'content-type':'application/octet-stream','content-disposition':'attachment','cache-control':'private, no-store',
        'content-security-policy':"default-src 'none'; sandbox",'x-content-type-options':'nosniff'}});
    }
    if (b.action!=='read') return fail('Zugriff verweigert.',403);
    if (b.rev===auth.rev) return json({unchanged:true});
    const room=await db.prepare('SELECT title,rev,messages,files FROM share_rooms WHERE id=?').bind(auth.id).first();
    if (!room||!await authorize(db,owner,b,hash)) return gone();
    return json({role:auth.role,title:room.title,rev:room.rev,messages:JSON.parse(room.messages),files:JSON.parse(room.files)});
  } catch (error) {
    if (/no such table: share_rooms/.test(error.message)) return owner && b.action==='index'?json({chats:[]}):gone();
    return fail('Freigabe derzeit nicht verfügbar.',503);
  }
}
