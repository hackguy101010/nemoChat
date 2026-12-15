// An ID is saved with the exact assistant message before dispatch. A replay is
// always a GET, including after a lost acknowledgement or a sleeping browser.
const replyURL=id=>'/api/chat-reply?id='+encodeURIComponent(id);
const pausedReplies=new WeakSet();
// Persist the first visible text immediately. Do not start a sync per token.
const writtenReplies=new WeakMap();
function checkpointReply(a){
  if(!a.delivery?.confirmed)return;
  const last=writtenReplies.get(a.delivery),now=Date.now();
  const hasText=a.content.length>a.delivery.content;
  if(!last||(!last.hasText&&hasText)||now-last.at>=750){
    writtenReplies.set(a.delivery,{at:now,hasText});
    void persist();
  }
}
function flushReply(){
  if(activeReply?.delivery?.confirmed)void persist();
}
addEventListener('pagehide',flushReply);

// Saved streams start at byte zero. Keep the local text on screen until the
// stream catches up, even if the viewer disconnects again during playback.
function replayReader(a){
  const pos={content:a.delivery.content,reasoning:a.delivery.reasoning};
  function append(key,value){
    const current=a[key]||'',start=pos[key];
    const overlap=current.slice(start,start+value.length);
    if(!value.startsWith(overlap))throw new Error('Die gespeicherte Ausgabe weicht vom bisherigen Text ab.');
    pos[key]+=value.length;
    if(overlap.length<value.length)a[key]=current+value.slice(overlap.length);
  }
  return {append,short:()=>pos.content<a.content.length};
}
function pendingText(chat){
  const last=chat?.msgs.at(-1);
  return last?.role==='assistant'&&last.delivery?.id?last:null;
}
async function cancelDelivery(id){
  try{
    const r=await nemoFetch(replyURL(id),{method:'DELETE',keepalive:true,signal:AbortSignal.timeout(8000)});
    return r.ok;
  }catch{return false}
}
async function readDelivery(a,signal,upd){
  const delivery=a.delivery;
  let attempt=1,r;
  for(;;){
    r=await nemoFetch(replyURL(delivery.id),{signal,headers:{'x-nemo-attempt':String(attempt)}});
    if(r.status!==202||r.headers.get('x-nemo-reply')!=='waiting')break;
    const info=await r.json();
    if(!Number.isInteger(info.attempt)||info.attempt<=attempt||info.attempt>info.limit)
      throw new Error('Ungültiger Warteschlangenstatus.');
    attempt=info.attempt;
    delivery.confirmed=true;
    ph(a,'Modell ausgelastet · Versuch '+attempt+' von '+info.limit,'Nemo versucht es automatisch erneut.');
    upd();
  }
  // A gateway/network error says nothing about the model. Never generate a
  // second answer just because the viewer could not reach the saved stream.
  if(!r.ok&&r.headers.get('x-nemo-reply')!=='stored'&&(r.status>=500||[408,429].includes(r.status))){
    await r.body?.cancel();
    throw Object.assign(new Error('Antwortspeicher vorübergehend nicht erreichbar.'),{transportLost:true});
  }
  return r;
}
function applyToolEvent(a,event,upd){
  const delivery=a.delivery;
  if(event.phase){
    ph(a,preparingTool.get(event.phase)||'Führt Werkzeug auf dem Server aus …');
  }else if(Number.isInteger(event.index)&&event.index>(delivery.applied||0)){
    if(event.index!==(delivery.applied||0)+1)throw Error('Werkzeugergebnis fehlt.');
    if(event.steps.length)(a.steps??=[]).push(...event.steps);
    if(event.sources.length)(a.sources??=[]).push(...event.sources);
    if(event.images.length)(a.images??=[]).push(...event.images.filter(okImg));
    delivery.applied=event.index;
    ph(a,'Verarbeitet Werkzeugergebnisse …');
    void persist();
  }
  upd();
}
async function startDelivery(c,a,request,model,upd,tools){
  const delivery={id:crypto.randomUUID(),model,content:a.content.length,reasoning:a.reasoning?.length||0};
  a.delivery=delivery;
  // Do not display a confirmation unless a reload can recover the ID.
  touchChat(c);
  const local=await persist();
  request.signal.throwIfAborted();
  if(!local){
    delete a.delivery;
    return nemoFetch('/api/chat',request);
  }
  if(tools){
    const body=JSON.stringify({...JSON.parse(request.body),_nemoTools:tools});
    if(new TextEncoder().encode(body).length<=1024*1024)request={...request,body};
  }
  const r=await nemoFetch('/api/chat',{...request,headers:{...request.headers,'x-nemo-reply':delivery.id}});
  if(r.status!==202||r.headers.get('x-nemo-reply')!=='accepted'){
    delete a.delivery;
    return r;
  }
  await r.body?.cancel();
  delivery.confirmed=true;
  upd();
  return readDelivery(a,request.signal,upd);
}
function resumePendingText(retry=false){
  const c=cur(),a=pendingText(c);
  if(!a||busy||(!retry&&pausedReplies.has(a)))return;
  pausedReplies.delete(a);
  void generateReply(c,'replay');
}
addEventListener('online',()=>resumePendingText(true));
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)flushReply();
  else resumePendingText(true);
});
