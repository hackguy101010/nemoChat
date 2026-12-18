import { related,recall } from './agent-records.js';
import { pushAt } from './agent-control.js';
import { dueTime } from './agent-goals.js';
import { keys } from './agent-tools.js';
import { ensureProjects } from './projects.js';

// The private agent has its own journal, retrieval index and permissions.
// A random revision also serves as a fencing token for in-flight work.
const ready=new WeakMap();
export async function ensureAgent(db){
  await ensureProjects(db);
  if(!ready.has(db)){
    const sql=[
      `CREATE TABLE IF NOT EXISTS agent_spaces(
        id TEXT PRIMARY KEY, rev TEXT NOT NULL, due INTEGER, unread INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS agent_usage(
        space TEXT PRIMARY KEY REFERENCES agent_spaces(id) ON DELETE CASCADE,
        day TEXT NOT NULL,calls INTEGER NOT NULL,cents INTEGER NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS agent_devices(
        id INTEGER PRIMARY KEY, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS agent_deliveries(
        id INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT NOT NULL REFERENCES agent_spaces(id) ON DELETE CASCADE,
        device_id INTEGER NOT NULL REFERENCES agent_devices(id) ON DELETE CASCADE, attention INTEGER NOT NULL,
        due_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,token TEXT,
        UNIQUE(space,device_id))`,
      'CREATE INDEX IF NOT EXISTS agent_delivery_due ON agent_deliveries(due_at)',
      'CREATE INDEX IF NOT EXISTS agent_due ON agent_spaces(due) WHERE due IS NOT NULL',
      `CREATE TABLE IF NOT EXISTS agent_entries(
        seq INTEGER PRIMARY KEY AUTOINCREMENT, space TEXT NOT NULL REFERENCES agent_spaces(id) ON DELETE CASCADE,
        kind TEXT NOT NULL, created INTEGER NOT NULL, body TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS agent_entry_models(
        seq INTEGER PRIMARY KEY REFERENCES agent_entries(seq) ON DELETE CASCADE,
        model TEXT NOT NULL, reason TEXT NOT NULL)`,
      `CREATE TABLE IF NOT EXISTS agent_outputs(
        seq INTEGER PRIMARY KEY REFERENCES agent_entries(seq) ON DELETE CASCADE,
        tools TEXT NOT NULL, image TEXT, places TEXT)`,
      'CREATE INDEX IF NOT EXISTS agent_history ON agent_entries(space,seq)',
      `CREATE TABLE IF NOT EXISTS agent_terms(
        space TEXT NOT NULL, term TEXT NOT NULL, seq INTEGER NOT NULL REFERENCES agent_entries(seq) ON DELETE CASCADE,
        PRIMARY KEY(space,term,seq))`,
      'CREATE INDEX IF NOT EXISTS agent_by_entry ON agent_terms(seq)',
      `CREATE TRIGGER IF NOT EXISTS clear_agent_space AFTER UPDATE OF archived ON projects WHEN NEW.archived=1
        BEGIN DELETE FROM agent_spaces WHERE id=NEW.id; END`
    ];
    ready.set(db,db.batch(sql.map(q=>db.prepare(q))).catch(e=>{ready.delete(db);throw e}));
  }
  await ready.get(db);
}

export const initial=()=>({
  permissions:Object.fromEntries(keys.map(k=>[k,'ask'])),
  goals:[],watch:0,nextCheck:null,lastCheck:null,suggestion:'',fingerprint:'',
  pinned:'',notes:'',remember:true,job:null
});

export async function getSpace(db,id,create=false){
  if(create)await db.prepare(`INSERT OR IGNORE INTO agent_spaces(id,rev,state)
    SELECT ?,?,? WHERE ?='personal' OR EXISTS(SELECT 1 FROM projects WHERE id=? AND archived=0)`)
    .bind(id,crypto.randomUUID(),JSON.stringify(initial()),id,id).run();
  const row=await db.prepare('SELECT * FROM agent_spaces WHERE id=?').bind(id).first();
  return row&&{...row,state:JSON.parse(row.state)};
}

function terms(body,limit){
  const words=body.normalize('NFKC').toLowerCase().match(/[\p{L}\d][\p{L}\d_-]{2,44}/gu)||[];
  const stop=/^(die|der|das|eine?|einen|auch|bitte|ist|bei|den|mit|ich|und|wie|für|uns|noch|mir|wir|sind|auf|von|was|aus|dem|nicht|dass|oder|mein|kannst|nach|wird|des|sich|haben|über|hast|dieses|the|and|you)$/;
  const unique=[...new Set(words.filter(w=>!stop.test(w)))];
  if(unique.length<=limit)return unique;
  // Include terms near the end of long messages as well as names in their opening.
  const head=Math.ceil(limit/2);
  return [...unique.slice(0,head),...unique.slice(-Math.floor(limit/2))];
}

export async function save(db,row,{entry,clear=false,notify=false,resetPush=false,textCheckpoint}={}){
  const {id,rev,state:s}=row, token=crypto.randomUUID();
  // A text retry belongs to exactly one failed revision. Any later write
  // (including a settings or memory edit) invalidates it. Reads and seen
  // receipts leave the revision unchanged.
  if(textCheckpoint)s.textCheckpoint=textCheckpoint;
  else delete s.textCheckpoint;
  const due=dueTime(s);
  const attention=!!(s.job?.due===null||s.goals?.some(g=>g.issue&&entry?.[1]?.includes(g.issue)||['question','permission','error'].includes(g.status)));
  const sendAt=notify?pushAt(s,attention,Date.now()+10000):null;
  if(sendAt!==null&&!attention&&s.control?.gap)s.lastPush=sendAt;
  const unread=Number(notify||(!clear&&!!row.unread));
  const statements=[db.prepare(`UPDATE agent_spaces SET rev=?,state=?,due=?,unread=coalesce(?,unread)
    WHERE id=? AND rev=?`).bind(token,JSON.stringify(s),due,clear?0:notify?1:null,id,rev)];
  // All mutations, including the journal, are conditional on winning this revision.
  if(clear||resetPush||sendAt!==null)statements.push(db.prepare(`DELETE FROM agent_deliveries WHERE space=?
    AND EXISTS(SELECT 1 FROM agent_spaces WHERE id=? AND rev=?)`).bind(id,id,token));
  if(sendAt!==null){
    statements.push(db.prepare(`INSERT INTO agent_deliveries(space,device_id,attention,due_at,expires_at)
      SELECT ?,d.id,?,?,? FROM agent_devices d WHERE EXISTS(SELECT 1 FROM agent_spaces WHERE id=? AND rev=?)`)
      .bind(id,Number(attention),sendAt,sendAt+86400000,id,token));
  }
  if(clear)statements.push(db.prepare(`DELETE FROM agent_entries WHERE space=?
    AND EXISTS(SELECT 1 FROM agent_spaces WHERE id=? AND rev=?)`).bind(id,id,token));
  if(entry){
    const [kind,body,model,reason,output]=entry;
    statements.push(db.prepare(`INSERT INTO agent_entries(space,kind,created,body)
      SELECT id,?,?,? FROM agent_spaces WHERE id=? AND rev=?`).bind(kind,Date.now(),body,id,token));
    if(output?.tools.length)statements.push(db.prepare(`INSERT INTO agent_outputs(seq,tools,image,places)
      SELECT (SELECT MAX(seq) FROM agent_entries WHERE space=a.id),?,?,? FROM agent_spaces a WHERE a.id=? AND a.rev=?`)
      .bind(output.tools.join(','),output.image||null,output.places?.length?JSON.stringify(output.places):null,id,token));
    if(model)statements.push(db.prepare(`INSERT INTO agent_entry_models(seq,model,reason)
      SELECT (SELECT MAX(seq) FROM agent_entries WHERE space=a.id),?,? FROM agent_spaces a WHERE a.id=? AND a.rev=?`)
      .bind(model,reason,id,token));
    if(['user','answer','step'].includes(kind))statements.push(db.prepare(`INSERT INTO agent_terms(space,term,seq)
      SELECT a.id,t.value,(SELECT MAX(seq) FROM agent_entries WHERE space=a.id)
      FROM agent_spaces a,json_each(?) t WHERE a.id=? AND a.rev=?`).bind(JSON.stringify(terms(body,120)),id,token));
  }
  const [update]=await db.batch(statements);
  if(!update.meta.changes)return false;
  Object.assign(row,{rev:token,due,unread});
  return true;
}

export async function history(db,id,before=Number.MAX_SAFE_INTEGER){
  const {results}=await db.prepare(`SELECT seq,kind,created,body,model,reason,tools,places,image IS NOT NULL AS hasImage FROM agent_entries LEFT JOIN agent_entry_models USING(seq) LEFT JOIN agent_outputs USING(seq)
    WHERE space=? AND seq<? ORDER BY seq DESC LIMIT 31`).bind(id,before).all();
  return {entries:results.slice(0,30).reverse(),more:results.length>30};
}

// Explicit archive searches stay on D1. Never put search text into the URL.
export async function findEntries(db,id,query,before){
  const {results}=await db.prepare(`SELECT seq,kind,created,body,model,reason,tools,places,image IS NOT NULL AS hasImage FROM agent_entries LEFT JOIN agent_entry_models USING(seq) LEFT JOIN agent_outputs USING(seq) WHERE space=? AND seq<?
    AND instr(lower(replace(replace(replace(replace(body,'Ä','ä'),'Ö','ö'),'Ü','ü'),'ẞ','ß')),?)>0
    ORDER BY seq DESC LIMIT 11`).bind(id,before,query.toLowerCase()).all();
  return {entries:results.slice(0,10),more:results.length>10};
}

// Retrieve a bounded number of older passages without scanning an ever-growing journal.
export async function context(db,row,goal){
  const {results:recent}=await db.prepare(`SELECT seq,kind,created,substr(body,1,2400) AS body
    FROM agent_entries WHERE space=? AND kind IN ('user','answer','step')
    ORDER BY seq DESC LIMIT 10`).bind(row.id).all();
  const words=terms(goal,12),keys=related(words);
  let older=[];
  if(row.state.remember&&recent.length===10&&keys.length){
    // D1 permits only five terms per compound SELECT. Drive an indexed,
    // bounded lookup per word from JSON instead of building a UNION per word.
    const query=`WITH matches AS (
        SELECT hit.value AS seq FROM json_each(?) word
        CROSS JOIN json_each((
          SELECT json_group_array(seq) FROM (
            SELECT seq FROM agent_terms
            WHERE space=? AND term=word.value AND seq<? ORDER BY seq DESC LIMIT 24
          )
        )) hit
      ),
      best AS (SELECT seq FROM matches GROUP BY seq ORDER BY count(*) DESC,seq DESC LIMIT 4)
      SELECT seq,kind,created,body FROM agent_entries
      WHERE space=? AND seq IN (SELECT seq FROM best) ORDER BY seq`;
    older=(await db.prepare(query).bind(JSON.stringify(keys),row.id,recent.at(-1).seq,row.id).all()).results;
  }
  for(const entry of older){
    const lower=entry.body.toLowerCase();
    const start=Math.max(0,Math.max(...keys.map(k=>lower.indexOf(k)))-500);
    entry.body=entry.body.slice(start,start+1600);
  }
  const history={older,recent:recent.reverse()};
  if(row.state.remember&&row.state.cards?.length)history.records=recall(row.state.cards,words);
  return history;
}
