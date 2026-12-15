import { validId } from './projects.js';
import { nextOccurrence } from './task-clock.js';
import { ensureTaskStore } from './task-store.js';

const json = (value, status = 200) => Response.json(value, {status, headers: {'cache-control':'no-store'}});
const columns = 'id, task, days_mask, local_time, time_zone, revision, enabled, next_at, project_id, use_agents, context_source, (chat_context IS NOT NULL) AS background';
const conflict = () => json({error:'Der Zeitplan wurde inzwischen geändert. Öffne die aktuelle Fassung erneut.'}, 409);
const planIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const weekdays = [1, 2, 3, 4, 5, 6, 7];

function readPlan(row) {
  return {id:row.id, background:!!row.background, useAgents:!!row.use_agents, contextSource:row.context_source??row.project_id??'none', projectId:row.project_id, projectName:row.project_name, task:row.task, days:weekdays.filter(d => row.days_mask & (1 << (d - 1))),
    time:row.local_time, zone:row.time_zone, revision:row.revision, enabled:!!row.enabled, nextAt:row.next_at};
}

function normalize(input) {
  if(input.contextSource!==undefined&&!['none','all'].includes(input.contextSource)&&!validId(input.contextSource))
    throw new Error('Wähle ein Projekt oder alle Chats als Quelle.');
  if(input.useAgents!==undefined&&typeof input.useAgents!=='boolean')throw new Error('Ungültige Subagenten-Einstellung.');
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') throw new Error('Ungültiger Aktivierungsstatus.');
  const task = typeof input.task === 'string' ? input.task.trim() : '';
  if (!task || task.length > 2400) throw new Error('Der Auftrag muss zwischen 1 und 2400 Zeichen lang sein.');
  if (!Array.isArray(input.days) || !input.days.length || input.days.some(d => !weekdays.includes(d))) {
    throw new Error('Wähle mindestens einen Wochentag.');
  }
  if (typeof input.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input.time)) {
    throw new Error('Gib eine genaue Uhrzeit an.');
  }
  if (typeof input.zone !== 'string' || !input.zone.trim() || input.zone.length > 100) throw new Error('Prüfe die Zeitzone.');
  let zone;
  try {zone = new Intl.DateTimeFormat('de', {timeZone:input.zone.trim()}).resolvedOptions().timeZone}
  catch {throw new Error('Unbekannte Zeitzone. Verwende zum Beispiel Europe/Berlin.')}
  return {task, mask:input.days.reduce((mask,d) => mask | (1 << (d - 1)), 0), time:input.time, zone};
}

async function history(db, params) {
  const id = params.get('runs');
  const before = Number(params.get('before') ?? Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(before) || before <= 0) return json({error:'Ungültige Ergebnisseite.'},400);
  const plan = await db.prepare('SELECT revision, enabled AND chat_context IS NOT NULL AS controllable FROM task_plans WHERE id=?').bind(id).first();
  if (!plan) return json({error:'Dieser Zeitplan wurde gelöscht.'},404);
  const {results} = await db.prepare(`SELECT id, revision, task, zone, scheduled_at, state, result, sources, error FROM task_runs
    WHERE plan_id=? AND id<? ORDER BY id DESC LIMIT 11`).bind(id,before).all();
  const runs = await readRuns(db, results.slice(0,10), plan);
  return json({runs, revision:plan.revision, before:results.length > 10 ? runs.at(-1).id : null});
}

async function backgroundRuns(db, params) {
  const ids = [...new Set(params.getAll('background'))];
  if (ids.length > 10 || ids.some(id => !planIdPattern.test(id))) {
    return json({error:'Ungültige Hintergrundaufträge.'},400);
  }
  const markers = ids.map(() => '?').join(',');
  const {results} = await db.prepare(`SELECT r.id,r.plan_id,r.revision,r.state,r.result,r.sources,r.error,
    p.enabled AND p.revision=r.revision AS controllable
    FROM task_runs r JOIN task_plans p ON p.id=r.plan_id
    WHERE p.chat_context IS NOT NULL AND p.id IN (${markers})`).bind(...ids).all();
  return json({runs:await readRuns(db,results)});
}

function backgroundAction(row, plan) {
  const active = plan ? plan.controllable && plan.revision === row.revision : row.controllable;
  if (!active) return;
  if (['queued','running'].includes(row.state)) return 'cancel';
  if (['error','cancelled'].includes(row.state)) return 'retry';
}

async function readRuns(db, rows, plan) {
  const runs = rows.map(row => ({id:row.id, planId:row.plan_id, revision:row.revision, action:backgroundAction(row,plan),
    task:row.task, zone:row.zone, scheduledAt:row.scheduled_at,
    state:row.state, result:row.result, sources:JSON.parse(row.sources || '[]'), error:row.error}));
  if(runs.length){
    const byId=new Map(runs.map(run=>[run.id,run]));
    const markers=runs.map(()=>'?').join(',');
    const {results:parts}=await db.prepare('SELECT run_id,title,brief,state,answer,sources,error FROM task_run_parts WHERE run_id IN ('+markers+') ORDER BY run_id,position')
      .bind(...byId.keys()).all();
    for(const part of parts){
      const run=byId.get(part.run_id);
      const state=['queued','running'].includes(part.state)&&['error','cancelled'].includes(run.state)?'cancelled':part.state;
      (run.parts??=[]).push({title:part.title,brief:part.brief,state,answer:part.answer,error:part.error,
        sources:JSON.parse(part.sources||'[]').map(({title,url})=>({title,url}))});
    }
  }
  return runs;
}

// A non-null chat_context identifies a one-off. Its NULL next_at keeps it out of the recurring scheduler.
async function enqueueChatTask(db, input) {
  const {id, context, projectId = null} = input;
  const task = typeof input.task === 'string' ? input.task.trim() : '';
  if (!task || task.length > 2400) return json({error:'Gib einen Auftrag mit höchstens 2400 Zeichen ein.'},400);
  if (projectId !== null && !validId(projectId)) return json({error:'Ungültige Projekt-ID.'},400);
  if (!Array.isArray(context) || context.length > 6 || context.some(m => !m || !['user','assistant'].includes(m.role) ||
      typeof m.text !== 'string' || m.text.length > 1000)) return json({error:'Ungültiger Chatkontext.'},400);
  if (typeof input.zone !== 'string' || !input.zone || input.zone.length > 100) return json({error:'Ungültige Zeitzone.'},400);
  let zone;
  try {zone = new Intl.DateTimeFormat('de',{timeZone:input.zone}).resolvedOptions().timeZone}
  catch {return json({error:'Unbekannte Zeitzone.'},400)}
  const snapshot = JSON.stringify(context.map(({role,text}) => ({role,text})));
  const now = Date.now();
  const [, , read] = await db.batch([
    db.prepare(`INSERT INTO task_plans (id,task,days_mask,local_time,time_zone,revision,updated_at,enabled,next_at,project_id,use_agents,chat_context)
      SELECT ?,?,0,'00:00',?,1,?,1,NULL,?,1,? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM projects WHERE id=? AND archived=0)
      ON CONFLICT(id) DO NOTHING`).bind(id,task,zone,now,projectId,snapshot,projectId,projectId),
    db.prepare(`INSERT INTO task_runs(plan_id,revision,task,zone,scheduled_at,state,available_at)
      SELECT id,revision,task,time_zone,updated_at,'queued',updated_at FROM task_plans
      WHERE id=? AND chat_context=? AND task=? AND project_id IS ? AND enabled=1
      ON CONFLICT(plan_id,scheduled_at) DO NOTHING`).bind(id,snapshot,task,projectId),
    db.prepare('SELECT task,project_id,chat_context FROM task_plans WHERE id=?').bind(id)
  ]);
  const row = read.results[0];
  if (!row) return json({error:'Das Projekt ist nicht mehr verfügbar.'},410);
  if (row.chat_context !== snapshot || row.task !== task || row.project_id !== projectId)
    return json({error:'Unter dieser Kennung ist bereits ein anderer Auftrag gespeichert.'},409);
  return json({id},202);
}

async function changeBackgroundRun(db, {id,runId,revision,action}) {
  if (!Number.isSafeInteger(runId) || runId < 1 || revision < 1 || !['cancel','retry'].includes(action)) {
    return json({error:'Ungültige Aktion für diesen Hintergrundauftrag.'},400);
  }
  const current = `id=? AND plan_id=? AND revision=? AND EXISTS (
    SELECT 1 FROM task_plans p WHERE p.id=task_runs.plan_id AND p.chat_context IS NOT NULL
      AND p.enabled=1 AND p.revision=task_runs.revision)`;
  const changed = () => json({error:'Der Auftrag wurde inzwischen geändert oder beendet.'},409);
  const now = Date.now();
  if (action === 'cancel') {
    // Invalidate the worker's token so late replies cannot publish a result or notify devices.
    const result = await db.prepare(`UPDATE task_runs SET state='cancelled',token=NULL,error=NULL,finished_at=?
      WHERE ${current} AND state IN ('queued','running')`).bind(now,runId,id,revision).run();
    return result.meta.changes ? json({ok:true}) : changed();
  }

  // Reset only unfinished parts. Advance both revisions together to reject delayed actions from an earlier attempt.
  const retryable = current + " AND state IN ('error','cancelled')";
  const [,run] = await db.batch([
    db.prepare(`UPDATE task_run_parts SET state='queued',answer=NULL,sources=NULL,error=NULL
      WHERE state<>'done' AND run_id IN (SELECT id FROM task_runs WHERE ${retryable})`).bind(runId,id,revision),
    db.prepare(`UPDATE task_runs SET state='queued',revision=revision+1,attempts=0,available_at=?,token=NULL,
      result=NULL,sources=NULL,error=NULL,finished_at=NULL WHERE ${retryable}`).bind(now,runId,id,revision),
    db.prepare(`UPDATE task_plans SET revision=revision+1 WHERE id=? AND revision=? AND enabled=1 AND chat_context IS NOT NULL
      AND EXISTS (SELECT 1 FROM task_runs r WHERE r.id=? AND r.plan_id=task_plans.id
        AND r.revision=task_plans.revision+1 AND r.state='queued')`).bind(id,revision,runId)
  ]);
  return run.meta.changes ? json({ok:true}) : changed();
}

export async function handleTaskPlans(req, env) {
  if (!['GET','POST','PUT','PATCH','DELETE'].includes(req.method)) return json({error:'Methode nicht unterstützt.'},405);
  if (!env.DB) return json({error:'Zum Speichern der Zeitpläne wird die D1-Verbindung DB benötigt.'},503);
  let input, plan;
  if (req.method !== 'GET') {
    try {input = await req.json()} catch {return json({error:'Ungültige Anfrage.'},400)}
    if (!input || typeof input.id !== 'string' || !planIdPattern.test(input.id) ||
        (req.method !== 'POST' && (!Number.isSafeInteger(input.revision) || input.revision < 0))) return json({error:'Ungültige Zeitplan-Version.'},400);
    if (req.method === 'PUT') {
      try {plan = normalize(input)} catch (error) {return json({error:error.message},400)}
    }
  }
  const db = env.DB;
  try {
    await ensureTaskStore(db);
    if (req.method === 'PATCH') return await changeBackgroundRun(db, input);
    if (req.method === 'POST') return await enqueueChatTask(db, input);
    if (req.method === 'GET') {
      const params = new URL(req.url).searchParams;
      if (params.has('background')) return await backgroundRuns(db, params);
      if (params.has('runs')) return await history(db, params);
      const projectId=params.get('project');
      if(projectId!==null&&!validId(projectId))return json({error:'Ungültige Projekt-ID.'},400);
      const project=projectId?await db.prepare('SELECT id,name FROM projects WHERE id=? AND archived=0').bind(projectId).first():null;
      if(projectId&&!project)return json({error:'Dieses Projekt wurde aufgelöst.'},404);
      if(project&&params.get('view')==='results'){
        const {results}=await db.prepare(`SELECT r.task,r.scheduled_at AS scheduledAt,substr(r.result,1,1600) AS excerpt
          FROM task_runs r JOIN task_plans p ON p.id=r.plan_id
          WHERE p.project_id=? AND r.state='done'
          AND COALESCE(r.context_source,p.project_id) IN ('none',p.project_id) ORDER BY r.scheduled_at DESC,r.id DESC LIMIT 3`).bind(project.id).all();
        return json({results});
      }
      const list=db.prepare('SELECT '+columns+', (SELECT CASE WHEN archived=1 THEN \'Aufgelöstes Projekt\' ELSE name END FROM projects WHERE id=task_plans.project_id) AS project_name FROM task_plans '+
        (projectId?'WHERE project_id=? ':'')+'ORDER BY updated_at DESC,id');
      const rows=await (projectId?list.bind(projectId):list).all();
      const sources=await db.prepare('SELECT id,name,share_history FROM projects WHERE archived=0 ORDER BY name,id').all();
      const contextProjects=sources.results.map(p=>({id:p.id,name:p.name,shareHistory:!!p.share_history}));
      return json({project,contextProjects,plans:rows.results.map(readPlan)});
    }
    const find = () => db.prepare('SELECT ' + columns + ' FROM task_plans WHERE id=?').bind(input.id).first();
    if (req.method === 'DELETE') {
      const removed = await db.prepare('DELETE FROM task_plans WHERE id=? AND revision=?').bind(input.id,input.revision).run();
      if (!removed.meta.changes && await find()) return conflict();
      return json({ok:true});
    }
    const projectId=input.projectId??null;
    if(projectId!==null&&!validId(projectId))return json({error:'Ungültige Projekt-ID.'},400);
    if(projectId&&!await db.prepare('SELECT id FROM projects WHERE id=? AND archived=0').bind(projectId).first())
      return json({error:'Dieses Projekt wurde aufgelöst.'},410);
    const source=input.contextSource??null;
    const sourceId=validId(source)?source:null;
    if(sourceId&&!await db.prepare('SELECT 1 FROM projects WHERE id=? AND archived=0').bind(sourceId).first())
      return json({error:'Die gewählte Quelle wurde aufgelöst. Wähle eine andere Quelle oder schalte den Zugriff aus.'},410);
    const fields = [plan.task, plan.mask, plan.time, plan.zone];
    const now = Date.now();
    const agents=input.useAgents===undefined?null:Number(input.useAgents);
    const enabled = input.enabled === undefined ? null : Number(input.enabled);
    const next = enabled === 0 ? null : nextOccurrence(plan.mask,plan.time,plan.zone,now);
    let row;
    if (input.revision === 0) {
      row = await db.prepare(`INSERT INTO task_plans
        (id,task,days_mask,local_time,time_zone,revision,updated_at,enabled,next_at,project_id,use_agents,context_source)
        SELECT ?,?,?,?,?,1,?,?,?,?,?,?
        WHERE (? IS NULL OR EXISTS (SELECT 1 FROM projects WHERE id=? AND archived=0))
          AND (? IS NULL OR EXISTS (SELECT 1 FROM projects WHERE id=? AND archived=0))
        ON CONFLICT(id) DO NOTHING RETURNING ` + columns)
        .bind(input.id,...fields,now,enabled ?? 0,enabled ? next : null,projectId,agents??0,source,projectId,projectId,sourceId,sourceId).first();
    } else {
      row = await db.prepare(`UPDATE task_plans SET task=?,days_mask=?,local_time=?,time_zone=?,revision=revision+1,
        updated_at=?,use_agents=COALESCE(?,use_agents),context_source=COALESCE(?,context_source),
        enabled=COALESCE(?,enabled),next_at=CASE WHEN COALESCE(?,enabled)=1 THEN ? ELSE NULL END
        WHERE id=? AND revision=? AND chat_context IS NULL
          AND (project_id IS NULL OR EXISTS (SELECT 1 FROM projects WHERE id=task_plans.project_id AND archived=0))
          AND (? IS NULL OR project_id=?)
          AND (COALESCE(?,context_source,'none') IN ('none','all') OR EXISTS
            (SELECT 1 FROM projects WHERE id=COALESCE(?,task_plans.context_source) AND archived=0))
        RETURNING ` + columns)
        .bind(...fields,now,agents,source,enabled,enabled,next,input.id,input.revision,projectId,projectId,source,source).first();
    }
    if (!row) {
      // Recover a save whose successful response did not reach the browser.
      row = await find();
      if (!row || row.background || ((input.revision===0||projectId)&&row.project_id!==projectId) || row.task!==plan.task || row.days_mask!==plan.mask || row.local_time!==plan.time || row.time_zone!==plan.zone || (enabled!==null && row.enabled!==enabled) || (agents!==null && row.use_agents!==agents) || (source!==null && readPlan(row).contextSource!==source)) return conflict();
    }
    return json({plan:readPlan(row)});
  } catch {return json({error:'Die Zeitplan-Datenbank ist gerade nicht erreichbar.'},503)}
}
