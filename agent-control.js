// Policy is private to one owner space. Natural-language instructions cannot
// grant a tool, change a budget or select an endpoint.
export const denied=(s,k)=>s.control?.services!=null&&!s.control.services.includes(k);
export const disabled=(s,k)=>denied(s,k)||s.permissions[k]==='block';
export const defaults=()=>({level:3,steps:12,services:null,mission:'',rules:'',recipients:'',restrict:false,calls:0,cents:0,private:false,
  quiet:false,from:'22:00',until:'07:00',zone:'Europe/Berlin',alerts:'all',gap:0});
const time=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const number=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max;
export function policy(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const {steps=12,services=null}=value;
  if(!Number.isInteger(steps)||steps<1||steps>12||services!==null&&(!Array.isArray(services)||services.length>64||new Set(services).size!==services.length))return;
  const {level,mission,rules,recipients='',restrict=false,calls,cents,quiet,from,until,zone,alerts,gap}=value;
  if(!number(level,4)||!number(calls,5000)||!number(cents,100000)||
    typeof rules!=='string'||rules.length>1600||typeof mission!=='string'||mission.length>600||
    (level===4&&!mission.trim())||typeof value.private!=='boolean'||typeof quiet!=='boolean'||
    !time(from)||!time(until)||(quiet&&from===until)||typeof zone!=='string'||zone.length>90||
    !['all','important','none'].includes(alerts)||![0,1,6,24].includes(gap))return;
  if(typeof restrict!=='boolean'||typeof recipients!=='string'||recipients.length>2000)return;
  const addresses=recipients.split('\n').map(s=>s.trim().toLowerCase()).filter(Boolean);
  if(addresses.length>30||addresses.some(a=>!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(a)))return;
  try{new Intl.DateTimeFormat('de',{timeZone:zone})}catch{return}
  return {level,steps,services,restrict,recipients:[...new Set(addresses)].join('\n'),mission:mission.trim(),rules:rules.trim(),calls,cents,private:value.private,quiet,from,until,zone,alerts,gap};
}
export function mode(s){return s.control?.private?0:s.control?.level??3}
export const utcDay=at=>new Date(at).toISOString().slice(0,10);
export function tariff(env){
  const n=Number(env.AGENT_CENTS_PER_CALL);
  return Number.isSafeInteger(n)&&n>0&&n<=100000?n:0;
}
export async function usage(db,id,at){
  const day=utcDay(at);
  const counters=await db.prepare('SELECT calls,cents FROM agent_usage WHERE space=? AND day=?').bind(id,day).first();
  return {day,calls:counters?.calls||0,cents:counters?.cents||0};
}
export class PolicyStop extends Error {}
export function blocked(s,bill,price){
  const p=s.control;
  if(p?.private)return 'Für diesen Bereich sind externe Modellaufrufe gesperrt.';
  if(p?.calls&&bill.calls>=p.calls)return 'Das Tageslimit für Modellanfragen ist erreicht.';
  if(p?.cents&&(!price||bill.cents+price>p.cents))return price?
    'Das Tagesbudget für Modellanfragen ist ausgeschöpft.':'Für das Kostenlimit fehlt die Preisobergrenze in Cloudflare.';
}
// Reserve *before* each network request, including fallback models and parallel
// contributors. The conditional upsert is one atomic statement, fenced by rev.
export function metered(env,row){
  const price=tariff(env),p=row.state.control||defaults();
  return {...env,async reserveAgentCall(contributor=false){
    const day=utcDay(Date.now());
    // Concurrent contributors (including retries) use a lower ceiling.
    // The last affordable call stays available to synthesize their results.
    // Check here too, since the first insert does not take the upsert path.
    const keep=contributor?1:0;
    const reason=blocked(row.state,{calls:keep,cents:keep*price},price);
    if(reason)throw new PolicyStop(reason);
    const calls=p.calls?p.calls-keep:0,cents=p.cents?p.cents-keep*price:0;
    const result=await env.DB.prepare(`INSERT INTO agent_usage(space,day,calls,cents)
      SELECT id,?,1,? FROM agent_spaces WHERE id=? AND rev=?
      ON CONFLICT(space) DO UPDATE SET day=excluded.day,
        calls=CASE WHEN day=excluded.day THEN calls+1 ELSE 1 END,
        cents=CASE WHEN day=excluded.day THEN cents+excluded.cents ELSE excluded.cents END
      WHERE day<excluded.day OR (day=excluded.day AND (?=0 OR calls<?) AND (?=0 OR cents+excluded.cents<=?))`)
      .bind(day,price,row.id,row.rev,calls,calls,cents,cents).run();
    if(!result.meta.changes)throw new PolicyStop('Tageslimit erreicht oder Auftrag inzwischen beendet.');
  }};
}

// Only device notifications are deferred. The inbox always receives results.
export function pushAt(s,attention,at){
  const p=s.control;
  if(!p)return at;
  if(p.alerts==='none'||p.alerts==='important'&&!attention)return null;
  let next=attention||!p.gap?at:s.lastPush>at?s.lastPush:Math.max(at,(s.lastPush||0)+p.gap*3600000);
  if(!p.quiet)return next;
  const f=new Intl.DateTimeFormat('en-GB',{timeZone:p.zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  // Work in local wall time, also across missing and repeated hours.
  for(let i=0;i<5;i++){
    const clock=f.format(next);
    if(!(p.from<p.until?clock>=p.from&&clock<p.until:clock>=p.from||clock<p.until))return next;
    const min=v=>Number(v.slice(0,2))*60+Number(v.slice(3));
    const guess=next+((min(p.until)-min(clock)+1440)%1440)*60000;
    const drift=(min(f.format(guess))-min(p.until)+2160)%1440-720;
    const corrected=guess-drift*60000;
    next=corrected>next&&f.format(corrected)===p.until?corrected:guess;
  }
  return null;
}
