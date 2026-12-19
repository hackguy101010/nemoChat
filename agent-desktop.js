import { disabled } from './agent-control.js';
// Optional isolated Linux companion. The endpoint and credentials are only
// configured by the operator. No generic fetch, process or shell interface.
import { save } from './agent-store.js';
import { relay,activeDesktop,matches } from './ssh-desktop.js';

export function desktopSsh(env,s){
  if(disabled(s,'ssh')||disabled(s,'computer'))return null;
  return activeDesktop(env);
}
async function httpsDesktop(env,body,bytes){
  const key=await crypto.subtle.importKey('raw',bytes.encode(env.AGENT_DESKTOP_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const sig=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,bytes.encode(body))),b=>b.toString(16).padStart(2,'0')).join('');
  return fetch(env.AGENT_DESKTOP_URL+'/v1/desktop',{method:'POST',redirect:'error',
    headers:{'content-type':'application/json','x-nemo-signature':sig},body,signal:AbortSignal.timeout(19000)});
}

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
  if(op==='check'){
    if(!['syntax','node','python'].includes(v?.mode)||!Array.isArray(v.files)||!v.files.length||v.files.length>8)return;
    const files=[],bytes=new TextEncoder();
    let size=0;
    for(const f of v.files){
      const path=f?.path;
      if(typeof path!=='string'||path.length>160||path.split('/').includes('node_modules')||
        !/^(?:[a-zA-Z0-9_][a-zA-Z0-9_-]{0,40}\/){0,5}[a-zA-Z0-9_][a-zA-Z0-9._-]{0,70}\.(?:js|mjs|cjs|py|json)$/.test(path)||
        typeof f.text!=='string'||f.text.includes('\0')||(size+=bytes.encode(f.text).length)>48000||
        files.some(x=>x.path===path||x.path.startsWith(path+'/')||path.startsWith(x.path+'/')))return;
      files.push({path,text:f.text});
    }
    if(v.mode==='node'&&!files.some(f=>/\.test\.(?:js|mjs|cjs)$/.test(f.path)))return;
    if(v.mode==='python'&&!files.some(f=>/^test\w*\.py$/.test(f.path)))return;
    return {mode:v.mode,files};
  }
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
  const opening=op==='authorize'||op==='check';
  const view=opening?null:s.views?.find(g=>g.id===token&&g.until>now);
  const target=opening?input.ssh:view?.ssh;
  const ssh=target!==undefined?await desktopSsh(env,s):null;
  if(target!==undefined&&!matches(ssh,target))return deny('SSH-Desktop nicht mehr freigegeben. Prüfe den Helfer und die Freigaben.');
  if(!opening&&input.ssh!==undefined&&!matches(input.ssh,ssh))return deny('Anderes Desktop-Ziel.');
  if(!ssh&&!desktopReady(env))return deny('Der Linux-Dienst ist nicht eingerichtet.');
  if(disabled(s,'computer'))return deny('Der Cloud-Computer ist in diesem Bereich gesperrt.');
  if(op==='authorize'){
    if(!['once','agent','always'].includes(scope))return deny('Freigabe erforderlich.');
    // Enabling or stopping a running job is independent of this manual surface.
    if(s.job)return deny('Bitte zuerst den Agentenauftrag abschließen.',409);
    if(scope!=='once')s.permissions.computer=scope;
    if(ssh)s.sshComputerId??=crypto.randomUUID();
    else s.computerId??=crypto.randomUUID();
    const grant={id:crypto.randomUUID(),until:now+20*60000};
    if(ssh)Object.assign(grant,{ssh,remoteToken:crypto.randomUUID()});
    s.views=[...(s.views||[]).filter(g=>g.until>now).slice(-3),grant];
    if(!await save(env.DB,row))return deny('Der Bereich hat sich geändert.',409);
    return message({token:grant.id,rev:row.rev});
  }
  // A test consumes a revision and never obtains a desktop viewer token.
  const check=op==='check';
  if(check){
    if(input.confirmed!==true||scope!=='once')return deny('Für jeden Test ist eine Bestätigung erforderlich.');
    if(s.job)return deny('Bitte den laufenden Agentenauftrag zuerst abschließen.',409);
  }else if(!view||!(ssh?s.sshComputerId:s.computerId))return deny('Bitte den Cloud-Computer erneut öffnen.');
  const args=desktopArgs(op,input.value);
  if(!args)return deny('Unzulässige Eingabe.',400);
  const bytes=new TextEncoder();
  const packet={space:check?crypto.randomUUID():ssh?s.sshComputerId:s.computerId,op,args,
    token:check?crypto.randomUUID():ssh?view.remoteToken:token,nonce:crypto.randomUUID(),at:now};
  const body=JSON.stringify(packet);
  if(check){
    if(bytes.encode(body).length>100000)return deny('Testdaten zu groß.',413);
    if(!await save(env.DB,row))return deny('Der Bereich hat sich geändert.',409);
  }
  try{
    const r=ssh?await relay(env,ssh,'submit',{area:row.id,rev:row.rev,packet}):await httpsDesktop(env,body,bytes);
    if(ssh&&!matches(ssh,await desktopSsh(env,s))){
      await r.body?.cancel();
      return deny('SSH-Freigabe beendet.');
    }
    if(!r.ok){
      await r.body?.cancel();
      if(ssh&&r.status===403)return deny('Die Freigabe hat sich geändert. Öffne den SSH-Desktop erneut.');
      if(ssh&&r.status===504)return deny('Der SSH-Helfer antwortet nicht. Prüfe die Verbindung und den Desktop-Status vor dem nächsten Versuch.',504);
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
    if(check){
      if(typeof v.ok!=='boolean'||typeof v.output!=='string'||v.output.length>24000)throw Error();
      if(!await env.DB.prepare('SELECT 1 FROM agent_spaces WHERE id=? AND rev=?').bind(row.id,row.rev).first())return deny('Bereich geändert.',409);
      return message({ok:v.ok,output:v.output,rev:row.rev});
    }
    if(typeof v.active!=='boolean'||typeof v.take!=='boolean'||typeof v.backup!=='boolean'||!Number.isSafeInteger(v.until))throw Error();
    if(op==='view'&&v.active&&!(typeof v.frame==='string'&&/^\/9j\/[a-zA-Z0-9+/]+=*$/.test(v.frame)))throw Error();
    // A revocation, project archive or reset while in flight fences results.
    if(!await env.DB.prepare('SELECT 1 FROM agent_spaces WHERE id=? AND rev=?').bind(row.id,row.rev).first())return deny('Bereich geändert.',409);
    return message({active:v.active,take:v.take,backup:v.backup,until:v.until,frame:op==='view'&&v.active?v.frame:undefined});
  }catch{return deny('Verbindung zum Linux-Dienst fehlgeschlagen.',502)}
}
