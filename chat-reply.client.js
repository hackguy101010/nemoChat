// An ID is saved with the exact assistant message before dispatch. A replay is
// always a GET, including after a lost acknowledgement or a sleeping browser.
const replyURL=id=>'/api/chat-reply?id='+encodeURIComponent(id);
const pausedReplies=new WeakSet();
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
async function readDelivery(id,signal){
  const r=await nemoFetch(replyURL(id),{signal});
  // A gateway/network error says nothing about the model. Never generate a
  // second answer just because the viewer could not reach the saved stream.
  if(!r.ok&&r.headers.get('x-nemo-reply')!=='stored'&&(r.status>=500||[408,429].includes(r.status))){
    await r.body?.cancel();
    throw Object.assign(new Error('Antwortspeicher vorübergehend nicht erreichbar.'),{transportLost:true});
  }
  return r;
}
async function startDelivery(c,a,request,model,upd){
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
  const r=await nemoFetch('/api/chat',{...request,headers:{...request.headers,'x-nemo-reply':delivery.id}});
  if(r.status!==202||r.headers.get('x-nemo-reply')!=='accepted'){
    delete a.delivery;
    return r;
  }
  await r.body?.cancel();
  delivery.confirmed=true;
  upd();
  return readDelivery(delivery.id,request.signal);
}
function resumePendingText(retry=false){
  const c=cur(),a=pendingText(c);
  if(!a||busy||(!retry&&pausedReplies.has(a)))return;
  pausedReplies.delete(a);
  void generateReply(c,'replay');
}
addEventListener('online',()=>resumePendingText(true));
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)resumePendingText(true);
});
