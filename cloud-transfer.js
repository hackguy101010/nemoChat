import receive from './cloud-receive.browser.js';

// Sensitive input and large media travel as parameters to the pinned tab,
// never as part of a Browser Run script or in the model's messages.
export const maxUpload=64*1024*1024;

async function connect(browser,sessionId,targetId){
  const connection=await browser.connectSession(sessionId,{targetId});
  const response=await connection.webSocket.fetch('https://browser-binding.invalid',{headers:{Upgrade:'websocket'}});
  const ws=response.webSocket;
  if(!ws)throw Error('Missing socket');
  ws.accept();
  let sequence=0;
  function send(method,params={}){
    return new Promise((resolve,reject)=>{
      const id=++sequence,timeout=setTimeout(failed,12000);
      function end(){
        clearTimeout(timeout);
        ws.removeEventListener('message',message);
        ws.removeEventListener('close',failed);
        ws.removeEventListener('error',failed);
      }
      function failed(){end();reject(Error('Browser connection failed'))}
      function message(e){
        const msg=JSON.parse(e.data);
        if(msg.id!==id)return;
        if(msg.error||msg.result?.exceptionDetails)return failed();
        end();resolve(msg.result);
      }
      ws.addEventListener('message',message);
      ws.addEventListener('close',failed);
      ws.addEventListener('error',failed);
      ws.send(JSON.stringify({id,method,params}));
    });
  }
  return {send,close:()=>ws.close()};
}

export async function transfer(browser,sessionId,targetId,action,bytes,signal){
  const {send,close}=await connect(browser,sessionId,targetId);
  try{
    const {frameTree:{frame}}=await send('Page.getFrameTree');
    const href=frame.url+(frame.urlFragment||'');
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(href)));
    if(href.split(/[?#]/)[0]!==action.address||Array.from(digest).join('.')!==action.stamp)return false;
    const {executionContextId}=await send('Page.createIsolatedWorld',{frameId:frame.id,worldName:'NemoInput'});
    const {result:{objectId}}=await send('Runtime.evaluate',{contextId:executionContextId,expression:'[]'});
    const call=async(fn,...values)=>{
      signal.throwIfAborted();
      const {result}=await send('Runtime.callFunctionOn',{objectId,functionDeclaration:fn.toString(),
        arguments:values.map(value=>({value})),returnByValue:true});
      return result.value;
    };
    if(action.type==='upload'){
      const reader=bytes.getReader(),buffer=new Uint8Array(512*1024);
      let offset=0,total=0;
      const flush=async()=>{
        let binary='';
        for(let i=0;i<offset;i+=16384)binary+=String.fromCharCode(...buffer.subarray(i,Math.min(offset,i+16384)));
        await call(function(data){
          const raw=atob(data),part=new Uint8Array(raw.length);
          for(let i=0;i<raw.length;i++)part[i]=raw.charCodeAt(i);
          this.push(part);
        },btoa(binary));
        offset=0;
      };
      for(;;){
        const {value,done}=await reader.read();if(done)break;
        total+=value.byteLength;
        if(total>action.size||total>maxUpload)return false;
        for(let i=0;i<value.length;){
          const n=Math.min(buffer.length-offset,value.length-i);
          buffer.set(value.subarray(i,i+n),offset);offset+=n;i+=n;
          if(offset===buffer.length)await flush();
        }
      }
      if(total!==action.size)return false;
      if(offset)await flush();
    }
    const {account,password,...meta}=action;
    const result=await call(receive,{...meta,href,origin:new URL(href).origin},{account,password});
    if(result==='enter'){
      for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    }
    return !!result;
  }finally{close()}
}
