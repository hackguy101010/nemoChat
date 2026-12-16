// Read only the owner's synced, visible text. The agent route is owner-only.
// Never trust a browser-supplied chat ID without checking the project in D1.
import { validId } from './projects.js';

const budget=64000;
const missing='Kein lesbarer Projektchat gefunden. Öffne den Chat im selben Projekt, synchronisiere ihn und versuche es erneut.';
const outdated='Der Projektchat hat sich geändert oder ist noch nicht synchronisiert. Prüfe den Abgleich und sende den Auftrag erneut.';

const eligible=`del=0 AND CASE WHEN json_valid(data) THEN
  json_extract(data,'$.projectId')=? AND json_type(data,'$.msgs')='array' END
  AND EXISTS(SELECT 1 FROM projects WHERE id=? AND archived=0)`;

export async function readProjectChat(db,id,job){
  if(!validId(id))return {error:missing};
  if(!await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='chats'").first())return {error:missing};
  const ref=job.chatRef;
  // A stale selection must never silently open a different chat.
  const row=await db.prepare(`SELECT id,ts,substr(json_extract(data,'$.title'),1,160) title
    FROM chats WHERE `+eligible+` AND (? IS NULL OR id=?) ORDER BY ts DESC,id LIMIT 1`)
    .bind(id,id,ref?.id??null,ref?.id??null).first();
  if(!row)return {error:missing};
  if(ref&&row.ts<ref.ts)return {error:outdated};

  // Filter before limiting. Reserve a place for the most recent code block
  // even when a long discussion follows the code. No raw JSON leaves D1.
  const {results}=await db.prepare(`WITH selected AS (
      SELECT data FROM chats WHERE `+eligible+` AND id=? AND ts=?
    ), messages AS (
      SELECT m.key pos,json_extract(m.value,'$.role') role,json_extract(m.value,'$.content') raw
      FROM selected c,json_each(c.data,'$.msgs') m WHERE CASE WHEN m.type='object' THEN
        json_extract(m.value,'$.role') IN ('user','assistant')
        AND json_type(m.value,'$.content')='text'
        AND json_extract(m.value,'$.err') IS NULL AND json_extract(m.value,'$.delivery') IS NULL
        AND NOT coalesce(json_extract(m.value,'$.gen'),0) END
    ), visible AS (
      SELECT pos,role,CASE WHEN instr(raw,'</think>')>0 THEN substr(raw,instr(raw,'</think>')+8) ELSE raw END AS body
      FROM messages
    ), ranked AS (
      SELECT *,max(CASE WHEN instr(body,char(96,96,96))>0 OR instr(lower(body),'<html')>0 THEN pos END) OVER () codePos
      FROM visible WHERE length(trim(body))>0 AND instr(lower(body),'<think>')=0
        AND ltrim(body) NOT LIKE 'data:image/%'
    )
    SELECT pos,role,length(body) total,substr(body,1,64000) body,
      CASE WHEN length(body)>64000 THEN substr(body,-16000) END tail
    FROM ranked ORDER BY (pos=codePos) DESC,pos DESC LIMIT 25`).bind(id,id,row.id,row.ts).all();
  if(!results.length)return {error:missing};
  const messages=[];
  let left=budget,limited=results.length>24;
  for(const item of results.slice(0,24)){
    if(left<160){limited=true;break}
    const size=left;
    let text=item.body;
    if(item.total>size||text.length>size){
      const marker='\n[… Auszug gekürzt …]\n',end=Math.floor(size/4);
      text=text.slice(0,size-end-marker.length)+marker+(item.tail||text).slice(-end);
      limited=true;
    }
    messages.push({pos:item.pos,role:item.role,text});
    left-=text.length;
  }
  job.chatVersion={id:row.id,ts:row.ts};
  return {title:typeof row.title==='string'&&row.title||'Projektchat',limited,
    messages:messages.sort((a,b)=>a.pos-b.pos).map(({role,text})=>({role,text}))};
}

export async function chatUnchanged(db,id,version){
  return !!await db.prepare('SELECT 1 FROM chats WHERE '+eligible+' AND id=? AND ts=?')
    .bind(id,id,version.id,version.ts).first();
}
