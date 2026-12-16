// Read only the owner's synced, visible text. The agent route is owner-only.
// Never trust a browser-supplied chat ID without checking the project in D1.
import { validId } from './projects.js';
import { generatedCodeFiles } from './shared-tools.js';

const budget=64000;
const missing='Kein lesbarer Projektchat gefunden. Öffne den Chat im selben Projekt, synchronisiere ihn und versuche es erneut.';
const outdated='Der Projektchat hat sich geändert oder ist noch nicht synchronisiert. Prüfe den Abgleich und sende den Auftrag erneut.';

const eligible=`del=0 AND CASE WHEN json_valid(data) THEN
  json_extract(data,'$.projectId')=? AND json_type(data,'$.msgs')='array' END
  AND EXISTS(SELECT 1 FROM projects WHERE id=? AND archived=0)`;

// Only standalone visibility questions. Mixed tasks need normal planning.
export function isChatCheck(goal){
  const text=goal.trim().toLowerCase().replace(/\s+/g,' ').replace(/[?!. ]+$/,'')
    .replace(/^und /,'').replace(/\b(?:jetzt|nun|inzwischen)\b/g,'').replace(/ +/g,' ').trim();
  return /^(?:siehst|findest|erkennst) du (?:es|ihn|den (?:html[- ]?)?code|den (?:projekt)?chat|die (?:html[- ]?)?datei)$/.test(text)||
    /^kannst du (?:es|ihn|den code|den (?:projekt)?chat) (?:sehen|lesen)$/.test(text)||
    /^hast du zugriff auf den (?:projekt)?chat$/.test(text);
}

// Earlier versions kept only a receipt when an answer timed out. Recover the
// user's exact request from the adjacent journal entry, never from model text.
export function chatRetry(entries){
  const notice=entries.at(-1),request=entries.at(-2);
  if(notice?.kind!=='notice'||notice.tools!=='projectChats'||request?.kind!=='user'||
     !request.body.trim()||request.body.length>12000)return null;
  const [reason,receipt]=notice.body.split('\n\n');
  if(!reason.startsWith('Zeitlimit erreicht.')&&
     !/^Antwort · .*(?:Zeitlimit|wiederholt unterbrochen|HTTP (?:408|504|524)\b)/.test(reason))return null;
  const title=receipt?.match(/^Projektchats lesen\n(?:Geöffneter Projektchat|Zuletzt synchronisierter Projektchat|Projektchat aus dem Verlauf) „([^\r\n]{1,160})“ gelesen · \d+ Beitr/)?.[1];
  if(title)return {seq:notice.seq,title,goal:request.body};
  return null;
}

export function codeLabels(files=[],limit){
  return files.slice(0,limit).map(file=>{
    const duplicate=files.some(other=>other!==file&&other.name===file.name);
    const details=[duplicate||file.focused?'Nachricht '+file.message:'',file.limited?'gekürzt':''].filter(Boolean);
    return file.name+(details.length?' ('+details.join(', ')+')':'');
  });
}

// Choose before the shared character budget is spent on older versions.
// A newer response can contain a HTML fragment with separate CSS and JS.
function latestHtml(rows,goal,named){
  if(!/\b(?:neueste|neuste|aktuelle|letzte)\w*\b/u.test(goal)||!/\bhtml?\b/.test(goal)||
     /vergleich|unterschied|versionen|fassungen|älter|früher|vorher|nachricht\s*\d|alle dateien/.test(goal))return;
  for(const row of [...rows].sort((a,b)=>b.pos-a.pos)){
    if(row.role!=='assistant')continue;
    for(const file of generatedCodeFiles(row.body)){
      if(file.type==='text/html'&&(!named||file.name.toLowerCase()===named))return row;
    }
    // A clipped message may contain the actual latest HTML. Do not silently
    // substitute an older, fully readable version in its place.
    if(row.total>budget&&/(?:<html\b|(?:~~~|```)\s*html\b)/i.test(row.body))return row;
  }
}

// Rendered only as a plain status, never as Markdown or model-generated text.
export function chatReceipt(chat,selected,retryTitle){
  if(chat.error)return chat.error;
  const source=selected?'Geöffneter Projektchat':retryTitle?'Projektchat aus dem Verlauf':'Zuletzt synchronisierter Projektchat';
  const files=chat.files||[];
  const names=codeLabels(files,5);
  return source+' „'+chat.title+'“ gelesen · '+chat.messages.length+
    (chat.messages.length===1?' Beitrag':' Beiträge')+(chat.limited?' (Auszug gekürzt)':'')+'.\n'+
    (names.length?'Erkannte Codedateien · '+names.join(', ')+(files.length>5?' …':''):
      'Im Auszug wurde keine abgeschlossene Codedatei erkannt.')+
    (selected||retryTitle?'':'\nFür einen bestimmten Chat öffne ihn zuerst und wechsle dann zum KI-Agenten.');
}

export async function readProjectChat(db,id,job){
  if(!validId(id))return {error:missing};
  if(!await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='chats'").first())return {error:missing};
  const ref=job.chatRef;
  // A stale selection must never silently open a different chat.
  const title=job.retryTitle||null;
  const {results:matches}=await db.prepare(`SELECT id,ts,substr(json_extract(data,'$.title'),1,160) title
    FROM chats WHERE `+eligible+` AND (? IS NULL OR id=?) AND (? IS NULL OR substr(json_extract(data,'$.title'),1,160)=?)
    ORDER BY ts DESC,id LIMIT 2`).bind(id,id,ref?.id??null,ref?.id??null,title,title).all();
  if(title&&matches.length!==1)return {error:'Der ursprüngliche Projektchat ist nicht eindeutig verfügbar. Öffne den gewünschten Chat und sende den Auftrag dort erneut an den KI-Agenten.'};
  const [row]=matches;
  if(!row)return {error:missing};
  if(ref&&row.ts<ref.ts)return {error:outdated};

  // Prefer a requested filename or a complete HTML page over newer snippets.
  // Never send the browser's unsynced text as a substitute for an approved source.
  const goal=job.goal.toLowerCase();
  const named=goal.match(/[\p{L}\d_-][\p{L}\d_.-]{0,119}\.[a-z0-9]{1,10}\b/u)?.[0]||'';
  const html=/\b(?:html?|spiel|webseite|website)\b/.test(goal);
  const {results}=await db.prepare(`WITH selected AS (
      SELECT data FROM chats WHERE `+eligible+` AND id=? AND ts=?
    ), messages AS (
      SELECT m.key pos,json_extract(m.value,'$.role') role,json_extract(m.value,'$.content') raw
      FROM selected c,json_each(c.data,'$.msgs') m WHERE CASE WHEN m.type='object' THEN
        json_extract(m.value,'$.role') IN ('user','assistant')
        AND json_type(m.value,'$.content')='text'
        AND coalesce(json_extract(m.value,'$.err'),'')='' AND json_extract(m.value,'$.delivery') IS NULL
        AND NOT coalesce(json_extract(m.value,'$.gen'),0) END
    ), visible AS (
      SELECT pos,role,CASE WHEN instr(lower(raw),'</think>')>0 THEN substr(raw,instr(lower(raw),'</think>')+8) ELSE raw END AS body
      FROM messages
    ), ranked AS (
      SELECT *,CASE WHEN instr(body,char(96,96,96))>0 OR instr(body,'~~~')>0 OR instr(lower(body),'<html')>0 THEN
        CASE WHEN ?<>'' AND instr(lower(body),?)>0 THEN 4
             WHEN ? AND instr(lower(body),'<html')>0 THEN 3
             WHEN role='assistant' THEN 2 ELSE 1 END ELSE 0 END AS priority
      FROM visible WHERE length(trim(body))>0
        AND lower(body) NOT GLOB ('*<think[> /'||char(9,10,12,13)||']*')
        AND lower(body) NOT GLOB ('*</think[> /'||char(9,10,12,13)||']*')
        AND ltrim(body) NOT LIKE 'data:image/%'
    )
    SELECT pos,role,length(body) total,substr(body,1,64000) body,
      CASE WHEN length(body)>64000 THEN substr(body,-16000) END tail
    FROM ranked ORDER BY (pos=(SELECT pos FROM ranked ORDER BY priority DESC,pos DESC LIMIT 1)) DESC,
      pos DESC LIMIT 25`).bind(id,id,row.id,row.ts,named,named,Number(html)).all();
  if(!results.length)return {error:missing};
  const messages=[],files=[];
  const focused=job.kind==='work'&&latestHtml(results,goal,named);
  let left=budget,limited=!focused&&results.length>24;
  for(const item of focused?[focused]:results.slice(0,24)){
    if(left<160){limited=true;break}
    const size=left;
    let text=item.body;
    if(item.total>size||text.length>size){
      const marker='\n[… Auszug gekürzt …]\n',end=Math.floor(size/4);
      text=text.slice(0,size-end-marker.length)+marker+(item.tail||text).slice(-end);
      limited=true;
    }
    const message=item.pos+1;
    if(item.role==='assistant'&&files.length<24){
      for(const file of generatedCodeFiles(text)){
        files.push({name:file.name,message,limited:item.total>size||item.body.length>size,...(focused?{focused:true}:{})});
        if(files.length===24)break;
      }
    }
    messages.push({message,role:item.role,text});
    left-=text.length;
  }
  job.chatVersion={id:row.id,ts:row.ts};
  return {title:typeof row.title==='string'&&row.title||'Projektchat',limited,
    files,messages:messages.sort((a,b)=>a.message-b.message)};
}

export async function chatUnchanged(db,id,version){
  return !!await db.prepare('SELECT 1 FROM chats WHERE '+eligible+' AND id=? AND ts=?')
    .bind(id,id,version.id,version.ts).first();
}
