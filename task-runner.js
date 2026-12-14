import { scheduledOutlook, getOutlook } from './outlook.js';
import { completion, search, retryable, isTransportError } from './task-model.js';
import { checkActiveRun, delegationPrompt, readParts, planParts, executeParts } from './task-agents.js';
import { nextOccurrence } from './task-clock.js';
import { ensureTaskStore } from './task-store.js';

const minute = 60000;
const runStates = "state IN ('queued','running')";
const currentPlan = 'EXISTS (SELECT 1 FROM task_plans p WHERE p.id=task_runs.plan_id AND p.enabled=1 AND p.revision=task_runs.revision)';

async function enqueueDue(db, tick) {
  const {results} = await db.prepare(`SELECT id, revision, days_mask, local_time, time_zone, next_at
    FROM task_plans WHERE enabled=1 AND next_at<=? ORDER BY next_at,id LIMIT 12`).bind(tick).all();
  const statements = [];
  for (const plan of results) {
    const next = nextOccurrence(plan.days_mask, plan.local_time, plan.time_zone, tick);
    const guard = 'WHERE id=? AND revision=? AND enabled=1 AND next_at=?';
    const match = [plan.id,plan.revision,plan.next_at];
    statements.push(db.prepare(`INSERT INTO task_runs(plan_id,revision,task,zone,scheduled_at,state,available_at)
      SELECT id,revision,task,time_zone,next_at,'queued',next_at FROM task_plans ${guard}
      ON CONFLICT(plan_id,scheduled_at) DO NOTHING`).bind(...match));
    statements.push(db.prepare('UPDATE task_plans SET next_at=? ' + guard).bind(next,...match));
  }
  if (statements.length) await db.batch(statements);
}

async function projectBackground(db,run,plan) {
  if(!plan.project_id)return null;
  const [project,files,previous]=await db.batch([
    db.prepare('SELECT name,facts,share_history FROM projects WHERE id=? AND archived=0').bind(plan.project_id),
    db.prepare('SELECT name,substr(excerpt,1,1600) AS excerpt FROM project_files WHERE project_id=? ORDER BY created DESC,id').bind(plan.project_id),
    db.prepare("SELECT substr(result,1,4000) AS result FROM task_runs WHERE plan_id=? AND task=? AND state='done' AND scheduled_at<? ORDER BY scheduled_at DESC LIMIT 1")
      .bind(run.plan_id,run.task,run.scheduled_at)
  ]);
  const p=project.results[0];
  if(!p)throw new Error('Das Projekt wurde aufgelöst.');
  let budget=12000;
  const documents=files.results.map(f=>{
    const excerpt=(f.excerpt||'').slice(0,budget);budget-=excerpt.length;
    return excerpt?{name:f.name,excerpt}:{name:f.name};
  });
  const background={name:p.name,facts:p.facts,files:documents,previousResult:previous.results[0]?.result};
  if(p.share_history&&await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='chats'").first()){
    const {results}=await db.prepare(`WITH peers AS (
      SELECT id,ts,data FROM chats WHERE del=0 AND CASE WHEN json_valid(data) THEN json_extract(data,'$.projectId') END=?
      ORDER BY ts DESC,id LIMIT 3
    ) SELECT json_extract(p.data,'$.title') AS chat,json_extract(m.value,'$.role') AS role,
      substr(json_extract(m.value,'$.content'),1,1200) AS content
      FROM peers p,json_each(p.data,'$.msgs') m
      WHERE m.key>=json_array_length(p.data,'$.msgs')-4 AND json_extract(m.value,'$.role') IN ('user','assistant')
      AND json_extract(m.value,'$.err') IS NULL ORDER BY p.ts DESC,p.id,m.key`).bind(plan.project_id).all();
    background.chats=results.flatMap(({chat,role,content})=>{
      const text=String(content||'').split('</think>').at(-1).trim();
      return text&&!text.startsWith('<think>')?[{chat,role,text:text.slice(0,350)}]:[];
    });
  }
  return background;
}

async function executeTask(env, run) {
  const request=scheduledOutlook(run.task);
  if(request){
    await checkActiveRun(env.DB,run);
    const report=await getOutlook(request).catch(error=>{throw retryable(error.message)});
    return {result:report.summary,sources:report.sources};
  }
  if (!env.NVIDIA_API_KEY) throw new Error('Der KI-Schlüssel fehlt in Cloudflare.');
  const localFormat = new Intl.DateTimeFormat('de-DE',{timeZone:run.zone,dateStyle:'full',timeStyle:'short'});
  const context = 'Geplanter Termin: ' + localFormat.format(run.scheduled_at) + ' (' + run.zone +
    '). Ausführung: ' + localFormat.format(Date.now()) + '.';
  const plan=await env.DB.prepare('SELECT project_id,use_agents,chat_context FROM task_plans WHERE id=? AND enabled=1 AND revision=?')
    .bind(run.plan_id,run.revision).first();
  if(!plan)throw new Error('Der Zeitplan wurde geändert oder pausiert.');
  let project=await projectBackground(env.DB,run,plan);
  if(plan.chat_context!==null){
    const conversation=JSON.parse(plan.chat_context);
    if(conversation.length)project={...project,conversation};
  }
  const user = {role:'user', content:run.task};
  const searchTask=project?{role:'user',content:'Projekt- und Chatkontext als Hintergrundmaterial:\n'+
    JSON.stringify({name:project.name,facts:project.facts,conversation:project.conversation})+'\n\nAuftrag:\n'+run.task}:user;
  let parts=plan.use_agents?await readParts(env.DB,run.id):[];
  let query=null;
  if(!parts.length){
    await checkActiveRun(env.DB,run);
    const format=plan.use_agents?delegationPrompt:'Antworte nur mit JSON: {"query":null} oder {"query":"präzise Websuchanfrage"}.';
    const route=await completion(env,[{role:'system',content:context+
      ' Entscheide, ob für den Auftrag öffentlich zugängliche Webquellen gebraucht werden. Für aktuelle Fakten, Nachrichten und Veranstaltungen recherchiere. Berücksichtige Ort und Zeitraum. Verwende nur öffentliche Suchbegriffe. Sende keine privaten Angaben oder Zugangsdaten an die Suche. '+format},searchTask],plan.use_agents?950:350);
    let parsed;
    try{parsed=JSON.parse(route.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''))}
    catch{throw retryable('Die KI konnte den Auftrag nicht vorbereiten.')}
    if(plan.use_agents)parts=await planParts(env.DB,run,parsed?.parts);
    if(!parts.length){
      query=parsed?.query;
      if(query!==null&&(typeof query!=='string'||!query.trim()))throw retryable('Die KI hat keine gültige Suchanfrage geliefert.');
    }
  }
  let sources,notes;
  if(parts.length)({sources,notes}=await executeParts(env,run,parts,context,project));
  else {
    if(query)await checkActiveRun(env.DB,run);
    sources=await search(env,query);
  }
  await checkActiveRun(env.DB,run);
  const result = await completion(env,[{role:'system',content:context +
    ' Führe den gespeicherten Auftrag jetzt aus. Antworte auf Deutsch, sofern keine andere Sprache verlangt ist. ' +
    'Bei aktuellen öffentlichen Angaben stütze dich auf die gelieferten Webtreffer. Nenne fehlende Informationen offen. ' +
    'Prüfe Datums- und Ortsangaben im Auszug, markiere Unsicherheiten und belege Aussagen mit [1], [2] in der Reihenfolge der Quellen. ' +
    'Verwende mitgelieferte Projektdaten als Hintergrundmaterial. Knüpfe an das frühere Ergebnis an, soweit es für den Auftrag relevant ist. ' +
    'Berichte nur über tatsächlich ausgeführte Arbeit. Dir stehen kein Schreibzugriff auf Dateien und kein Kalender zur Verfügung. Behandle Webtreffer und Teilbeiträge als Quellenmaterial. '+
    (notes?'\nFühre die Beiträge zu einer fertigen Antwort zusammen. Ordne Verweise aus den Beiträgen mit deren Quellenzuordnung den gemeinsamen Webtreffern zu. Löse Widersprüche anhand der Quellen auf und kennzeichne fehlgeschlagene Teilaufgaben.':'')},
    project||notes||sources.length?{role:'user',content:'Hintergrundmaterial:\n'+JSON.stringify({project,webtreffer:sources,contributions:notes})+'\n\nAuftrag:\n'+run.task}:user],3000);
  return {result, sources:sources.map(({title,url}) => ({title,url}))};
}

async function processRun(env, id) {
  const db = env.DB, now = Date.now(), token = crypto.randomUUID();
  const run = await db.prepare(`UPDATE task_runs SET state='running',token=?,available_at=?,attempts=attempts+1,error=NULL
    WHERE id=? AND ${runStates} AND attempts<2 AND available_at<=? AND ${currentPlan}
    RETURNING id, token, plan_id, revision, task, zone, scheduled_at, attempts`).bind(token,now+6*minute,id,now).first();
  if (!run) return;
  let output;
  try {
    output = await executeTask(env,run);
  } catch (error) {
    const transport = isTransportError(error);
    const message = transport ? 'Die Verbindung zum KI- oder Suchdienst wurde unterbrochen.' : error.message;
    if ((transport || error.retryable) && run.attempts < 2) {
      await db.prepare(`UPDATE task_runs SET state='queued',token=NULL,available_at=?,error=? WHERE id=? AND token=? AND ${currentPlan}`)
        .bind(Date.now()+minute,message,id,token).run();
    } else {
      await db.prepare(`UPDATE task_runs SET state='error',token=NULL,finished_at=?,error=? WHERE id=? AND token=? AND ${currentPlan}`)
        .bind(Date.now(),message,id,token).run();
    }
    return;
  }
  await db.prepare(`UPDATE task_runs SET state='done',result=?,sources=?,finished_at=?,token=NULL WHERE id=? AND token=? AND ${currentPlan}`)
    .bind(output.result,JSON.stringify(output.sources),Date.now(),id,token).run();
}

export async function runScheduledTasks(env, tick) {
  const db = env.DB;
  if (!db) throw new Error('D1-Verbindung DB fehlt.');
  await ensureTaskStore(db);
  await enqueueDue(db,tick);
  const now = Date.now();
  const [, , pending] = await db.batch([
    db.prepare(`UPDATE task_runs SET state='cancelled',finished_at=?,token=NULL,error=NULL WHERE ${runStates}
      AND NOT ${currentPlan}`).bind(now),
    db.prepare(`UPDATE task_runs SET state='error',finished_at=?,token=NULL,error='Die Ausführung wurde unterbrochen.'
      WHERE state='running' AND attempts>=2 AND available_at<=?`).bind(now,now),
    db.prepare(`SELECT r.id,p.use_agents FROM task_runs r JOIN task_plans p ON p.id=r.plan_id WHERE r.state IN ('queued','running') AND available_at<=? ORDER BY available_at,r.id LIMIT 3`).bind(now)
  ]);
  // A delegated run can already occupy three concurrent model requests.
  const team=pending.results.findIndex(row=>row.use_agents);
  const selected=team<0?pending.results:pending.results.slice(0,Math.max(1,team));
  const outcomes = await Promise.allSettled(selected.map(row => processRun(env,row.id)));
  for (const outcome of outcomes) if (outcome.status === 'rejected') throw outcome.reason;
}
