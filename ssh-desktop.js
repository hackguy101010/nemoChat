import { onlineMs,sshAccess } from './ssh-policy.js';

// A dedicated object name per helper, disjoint from ordinary chat reply IDs.
// Only RAM holds a single in-flight action. No screenshots, files or input
// in the job history or durable storage. Disconnects never replay a command.
const reply=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store'}});
export function relay(env,grant,action,data={}){
  const pool=env.CHAT_REPLIES;
  return pool.get(pool.idFromName('ssh-desktop:'+grant.session)).fetch('https://ssh-desktop.internal/'+action,
    {method:'POST',body:JSON.stringify({...data,revision:grant.revision,session:grant.session}),
      ...(action==='cancel'?{signal:AbortSignal.timeout(2000)}:{})});
}

// D1 is authoritative. Waking a pending request is best effort and must
// never roll back a successful revocation or cancel a replacement session.
export async function cancelDesktop(env,grant){
  if(!env?.CHAT_REPLIES||!grant)return;
  try{
    const response=await relay(env,grant,'cancel');
    await response.body?.cancel();
  }catch{}
}

export async function activeDesktop(env){
  if(!env?.CHAT_REPLIES)return null;
  try{
    const row=await env.DB.prepare(`SELECT s.* FROM ssh_sessions s JOIN ssh_access a ON s.access=a.id
      JOIN ssh_resource r ON r.pairing=a.pairing WHERE r.slot=1 AND s.seen>?`).bind(Date.now()-onlineMs).first();
    if(row&&sshAccess(row).allowDesktop)return {session:row.session,revision:row.revision};
  }catch{} // No pairing table before first setup.
  return null;
}
export const matches=(a,b)=>!!a&&!!b&&a.session===b.session&&a.revision===b.revision;

export async function desktopExchange(owner,request){
  const action=new URL(request.url).pathname;
  const data=await request.json();
  const current=owner.desktop;
  if(action==='/submit'){
    if(current&&current.end>Date.now())return reply({},409);
    const job={...data,id:data.packet.nonce,state:'new',end:Date.now()+26000};
    owner.desktop=job;
    let timer;
    try{
      const answer=await new Promise(resolve=>{
        job.finish=resolve;
        timer=setTimeout(()=>resolve({status:504}),26000);
      });
      return reply(answer.result??{},answer.status);
    }finally{
      clearTimeout(timer);
      if(owner.desktop===job)owner.desktop=null;
    }
  }
  const live=()=>current&&current===owner.desktop&&current.state!=='done'&&current.end>Date.now()&&matches(current,data);
  if(!live())return reply({});
  if(action==='/cancel'){
    current.state='done';
    current.finish({status:403});
    return reply({ok:true});
  }
  // Recover a dropped poll response, but never offer an action after the
  // helper began confirmation. The ticket carries no command or input.
  if(action==='/pull'&&(current.state==='new'||current.state==='offered'&&Date.now()>=current.retryAt)){
    current.state='offered';
    current.retryAt=Date.now()+4000;
    return reply({desktop:{id:current.id,revision:current.revision}});
  }
  if(data.id!==current.id)return reply({});
  if(action==='/confirm'&&current.state==='offered'){
    current.state='checking';
    const ok=await owner.env.DB.prepare(`SELECT s.* FROM ssh_sessions s
      JOIN ssh_access a ON s.access=a.id JOIN ssh_resource r ON r.pairing=a.pairing
      WHERE s.session=? AND s.revision=? AND s.seen>? AND r.slot=1
      AND EXISTS(SELECT 1 FROM agent_spaces WHERE id=? AND rev=?)`)
      .bind(current.session,current.revision,Date.now()-onlineMs,current.area,current.rev).first();
    if(!ok||!sshAccess(ok).allowDesktop||!live()||current.packet.at<Date.now()-24000){
      current.finish({status:403});
      return reply({});
    }
    current.state='claimed';
    return reply({packet:current.packet});
  }
  if(action==='/finish'&&current.state==='claimed'){
    current.state='done';
    const status=[200,400,403,409,429,503].includes(data.status)?data.status:502;
    current.finish({status,result:status===200?data.result:null});
    return reply({ok:true});
  }
  return reply({});
}
