import { disabled } from './agent-control.js';
// Optional isolated Linux companion. The endpoint and credentials are only
// configured by the operator. No generic fetch, process or shell interface.
import { save } from './agent-store.js';

export function desktopReady(env){
  if(typeof env.AGENT_DESKTOP_KEY!=='string'||!/^[a-f0-9]{64}$/.test(env.AGENT_DESKTOP_KEY))return false;
  try{
    const u=new URL(env.AGENT_DESKTOP_URL);
    return u.protocol==='https:'&&u.origin===env.AGENT_DESKTOP_URL&&!u.port;
  }catch{return false}
}
const controls=new Set(['take','release','stop','start','view','status','backup','restore']);
const programs=['browser','writer','calc','terminal','files','preview','editor'];
const keys=['Return','Escape','Tab','BackSpace','Delete','Up','Down','Left','Right','ctrl+s','ctrl+a','ctrl+c','ctrl+v','ctrl+l','alt+F4'];
export function desktopArgs(op,v){
  if(controls.has(op))return {};
  if(op==='program'&&programs.includes(v))return {program:v};
  if(op==='key'&&keys.includes(v))return {key:v};
  if(op==='type'&&typeof v==='string'&&v.length&&v.length<=250&&!/[\x00-\x1f\x7f]/.test(v))return {text:v};
  if(op==='file'&&typeof v?.text==='string'&&v.text.length&&v.text.length<=20000&&
    typeof v.name==='string'&&/^[a-zA-Z0-9_-]{1,60}\.(?:md|txt|html|js|css|py|csv|json)$/.test(v.name))return {name:v.name,text:v.text};
  if(op==='click'&&Number.isInteger(v?.x)&&Number.isInteger(v?.y)&&v.x>=0&&v.x<1280&&v.y>=0&&v.y<800&&[1,2].includes(v.count))
    return {x:v.x,y:v.y,count:v.count};
}
const message=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store'}});
const deny=(error,status=403)=>message({error},status);
export async function desktop(env,row,input,now){
  const s=row.state,{op,token,scope}=input;
  if(!desktopReady(env))return deny('Der Linux-Dienst ist nicht eingerichtet.');
  if(disabled(s,'computer'))return deny('Der Cloud-Computer ist in diesem Bereich gesperrt.');
  if(op==='authorize'){
    if(!['once','agent','always'].includes(scope))return deny('Freigabe erforderlich.');
    // Enabling or stopping a running job is independent of this manual surface.
    if(s.job)return deny('Bitte zuerst den Agentenauftrag abschließen.',409);
    if(scope!=='once')s.permissions.computer=scope;
    s.computerId??=crypto.randomUUID();
    const grant={id:crypto.randomUUID(),until:now+20*60000};
    s.views=[...(s.views||[]).filter(g=>g.until>now).slice(-3),grant];
    if(!await save(env.DB,row))return deny('Der Bereich hat sich geändert.',409);
    return message({token:grant.id,rev:row.rev});
  }
  if(!s.computerId||!s.views?.some(g=>g.id===token&&g.until>now))return deny('Bitte den Cloud-Computer erneut öffnen.');
  const args=desktopArgs(op,input.value);
  if(!args)return deny('Unzulässige Eingabe.',400);
  const bytes=new TextEncoder();
  const body=JSON.stringify({space:s.computerId,op,args,token,nonce:crypto.randomUUID(),at:now});
  const key=await crypto.subtle.importKey('raw',bytes.encode(env.AGENT_DESKTOP_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes.encode(body))),b=>b.toString(16).padStart(2,'0')).join('');
  try{
    const r=await fetch(env.AGENT_DESKTOP_URL+'/v1/desktop',{method:'POST',redirect:'error',
      headers:{'content-type':'application/json','x-nemo-signature':sig},body,signal:AbortSignal.timeout(19000)});
    if(!r.ok){
      await r.body?.cancel();
      if(r.status===429)return deny('Das Startlimit des Linux-Dienstes wurde erreicht.',429);
      if(r.status===409)return deny('Der Zustand hat sich geändert oder der Dateiname ist belegt. Prüfe den Desktop.',409);
      return deny('Der Linux-Dienst konnte die Aktion nicht bestätigen.',502);
    }
    const reader=r.body.getReader(),decoder=new TextDecoder();
    let raw='',size=0;
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>2400000){void reader.cancel();throw Error()}
      raw+=decoder.decode(value,{stream:true});
    }
    const v=JSON.parse(raw);
    if(typeof v.active!=='boolean'||typeof v.take!=='boolean'||typeof v.backup!=='boolean'||!Number.isSafeInteger(v.until))throw Error();
    if(op==='view'&&v.active&&!(typeof v.frame==='string'&&/^\/9j\/[a-zA-Z0-9+/]+=*$/.test(v.frame)))throw Error();
    // A revocation, project archive or reset while in flight fences results.
    if(!await env.DB.prepare('SELECT 1 FROM agent_spaces WHERE id=? AND rev=?').bind(row.id,row.rev).first())return deny('Bereich geändert.',409);
    return message({active:v.active,take:v.take,backup:v.backup,until:v.until,frame:op==='view'&&v.active?v.frame:undefined});
  }catch{return deny('Verbindung zum Linux-Dienst fehlgeschlagen.',502)}
}
