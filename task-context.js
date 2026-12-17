// Search synchronized message text inside D1. Never embed raw chat JSON,
// attachments, tool output, hidden reasoning or deleted conversations.
const ignore=new Set('alle allen aller alles auch bitte chat chats deine eine einen einer erstelle fasse heute letzten letzte mein meine meinen meiner mich nach projekt über und welche welcher zusammen zwischen'.split(' '));
function keywords(task){
  const words=task.toLowerCase().match(/[\p{L}\d]{4,}/gu)||[];
  return [...new Set(words.filter(w=>!ignore.has(w)&&w.length<=60))].slice(0,8);
}

async function chatExcerpts(db,task,projectId,legacy=false){
  if(!await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='chats'").first())return [];
  const terms=legacy?[]:keywords(task);
  // Rank matches across the entire eligible history. Give different chats
  // a turn before filling the remaining budget with more messages.
  const matches=terms.map((_,i)=>'instr(lower(text),?'+(i+2)+')');
  const score=matches.map((match,i)=>'('+match+'>0 OR instr(lower(title),?'+(i+2)+')>0)').join('+')||'0';
  // Centre the excerpt on a matching word even in a long message.
  const start=matches.length?'max(1,coalesce('+matches.map(m=>'nullif('+m+',0)').join(',')+',1)-160)':'1';
  const query=`WITH eligible AS (
    SELECT id,ts,data FROM chats WHERE del=0 AND CASE WHEN json_valid(data) THEN
      json_type(data,'$.msgs')='array' AND (?1 IS NULL OR json_extract(data,'$.projectId')=?1) END
    ${legacy?'ORDER BY ts DESC,id LIMIT 3':''}
  ), messages AS (
    SELECT c.id,c.ts,m.key AS pos,substr(COALESCE(json_extract(c.data,'$.title'),''),1,100) AS title,
      json_extract(m.value,'$.role') AS role,json_extract(m.value,'$.content') AS raw
    FROM eligible c,json_each(c.data,'$.msgs') m
    WHERE ${legacy?`m.key>=json_array_length(c.data,'$.msgs')-4 AND`:''} CASE WHEN m.type='object' THEN
      json_extract(m.value,'$.role') IN ('user','assistant')
      AND json_type(m.value,'$.content')='text' AND length(trim(json_extract(m.value,'$.content')))>0
      AND NOT coalesce(json_extract(m.value,'$.gen'),0)
      AND json_extract(m.value,'$.err') IS NULL AND json_extract(m.value,'$.delivery') IS NULL END
  ), visible AS (
    SELECT id,ts,pos,title,role,trim(CASE WHEN role='assistant' AND instr(lower(raw),'</think>')>0 THEN substr(raw,instr(lower(raw),'</think>')+8) ELSE raw END) AS text
    FROM messages
  ), ranked AS (
    SELECT id,ts,pos,title,role,substr(text,${start},${legacy?350:600}) AS excerpt,${score} AS score
    FROM visible WHERE text<>'' AND text NOT LIKE 'data:image/%'
      AND (role='user' OR (
        lower(text) NOT GLOB ('*<think[> /'||char(9,10,12,13)||']*')
        AND lower(text) NOT GLOB ('*</think[> /'||char(9,10,12,13)||']*')
      ))
  ), candidates AS (
    SELECT *,row_number() OVER (PARTITION BY id ORDER BY score DESC,pos DESC) AS position FROM ranked
  )
  SELECT title,role,excerpt,ts,id,pos FROM candidates WHERE position<=12
  ORDER BY score DESC,position,ts DESC,id LIMIT 80`;
  const {results}=await db.prepare(query).bind(projectId,...terms).all();
  let budget=24000;
  const chosen=[];
  for(const row of results){
    if(!budget)break;
    const text=row.excerpt.trim().slice(0,budget);
    if(!text)continue;
    budget-=text.length;
    chosen.push({...row,text});
  }
  return chosen.sort((a,b)=>b.ts-a.ts||a.id.localeCompare(b.id)||a.pos-b.pos)
    .map(({title:chat,role,text})=>({chat,role,text}));
}

export async function taskBackground(db,run,plan){
  const source=plan.context_source??plan.project_id??'none';
  if(source==='none')return null;
  if(source==='all')return {scope:'Alle synchronisierten Chats',chats:await chatExcerpts(db,run.task,null)};
  const [project,files,previous]=await db.batch([
    db.prepare('SELECT name,facts,share_history FROM projects WHERE id=? AND archived=0').bind(source),
    db.prepare('SELECT name,substr(excerpt,1,1600) AS excerpt FROM project_files WHERE project_id=? ORDER BY created DESC,id').bind(source),
    db.prepare(`SELECT substr(result,1,4000) AS result FROM task_runs
      WHERE plan_id=? AND task=? AND state='done' AND scheduled_at<? AND COALESCE(context_source,?)=?
      ORDER BY scheduled_at DESC LIMIT 1`).bind(run.plan_id,run.task,run.scheduled_at,plan.project_id,source)
  ]);
  const p=project.results[0];
  if(!p)throw new Error('Das Projekt wurde aufgelöst.');
  let budget=12000;
  const documents=files.results.map(f=>{
    const excerpt=(f.excerpt||'').slice(0,budget);budget-=excerpt.length;
    return excerpt?{name:f.name,excerpt}:{name:f.name};
  });
  const background={name:p.name,facts:p.facts,files:documents,previousResult:previous.results[0]?.result};
  if(p.share_history)background.chats=await chatExcerpts(db,run.task,source,plan.context_source===null);
  return background;
}
