import { desktopExchange } from './ssh-desktop.js';
import {toolStream} from './reply-tools.js';
import {sendChat} from './custom-models.js';

// One object per authenticated text completion. Only the alarm owns the
// upstream request. A viewer can disappear without cancelling that request.
const ttl=7*86400000;
const retryDelays=[2000,5000,10000];
const queueWindow=90000;
const busyMessage='Das gewählte Modell ist weiterhin ausgelastet. Bitte versuche es später mit „Neu generieren“ oder wähle ein anderes Modell.';

function retryTime(response,attempt,now){
  const value=response.headers.get('retry-after')?.trim();
  let after=0;
  if(value)after=/^\d+$/.test(value)?now+Number(value)*1000:Date.parse(value)||0;
  return Math.max(now+retryDelays[attempt-1],after);
}

function combine(chunks,size){
  const result=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length}
  return result;
}

const maxBytes=6*1024*1024;
const privateHeaders={'cache-control':'no-store','x-nemo-reply':'stored'};
const failure=(error,status)=>Response.json({error},{status,headers:privateHeaders});

export async function forwardReply(env,id,method,body,seen){
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))
    return failure('Ungültige Antwort-ID.',400);
  if(!env.CHAT_REPLIES)return Response.json({error:'Antwortspeicher nicht eingerichtet.'},{status:503,headers:{'cache-control':'no-store'}});
  const object=env.CHAT_REPLIES.get(env.CHAT_REPLIES.idFromName(id));
  // Do not forward cookies, client signals, or arbitrary request headers.
  const headers=method==='GET'&&seen?{'x-nemo-attempt':seen}:{};
  return object.fetch('https://reply.internal/',{method,body,headers});
}

export class ChatReply {
  constructor(state,env){
    this.env=env;
    this.storage=state.storage;
    state.blockConcurrencyWhile(async()=>{
      this.job=await this.storage.get('job');
    });
  }

  async save(job,alarm){
    this.job=job;
    // Cloudflare commits consecutive storage writes without an intervening
    // await together. The acknowledgement must include the alarm.
    await Promise.all([this.storage.put('job',job),this.storage.setAlarm(alarm)]);
  }

  async fetch(request){
    if(new URL(request.url).hostname==='ssh-desktop.internal')return desktopExchange(this,request);
    if(request.method==='POST'){
      const input=await request.text();
      if(this.job)return failure('Antwort-ID schon vergeben.',409);
      if(new TextEncoder().encode(input).length>1024*1024)return failure('Anfrage zu groß.',413);
      await this.save({input,attempt:1,deadline:Date.now()+queueWindow},Date.now());
      return Response.json({accepted:true},{status:202,headers:{'cache-control':'no-store','x-nemo-reply':'accepted'}});
    }
    if(request.method==='DELETE'){
      // A late POST must not undo an explicit stop.
      await this.save({cancelled:true},Date.now()+3600000);
      return new Response(null,{status:204});
    }
    if(request.method!=='GET')return failure('Methode nicht erlaubt.',405);
    if(!this.job)return failure('Antwort nicht gefunden oder abgelaufen.',404);
    // Keep every reader and its streams in its own request context.
    // Only updated clients opt into progress. Return once per changed
    // attempt, then hold the next GET until progress or a real response.
    const seen=Number(request.headers.get('x-nemo-attempt'));
    while(this.job.input&&!this.headers){
      if(seen>=1&&this.job.attempt>seen){
        return Response.json({attempt:this.job.attempt,limit:retryDelays.length+1},{
          status:202,headers:{'cache-control':'no-store','x-nemo-reply':'waiting'}
        });
      }
      await this.wait();
    }
    if(this.job.cancelled)return failure('Generierung gestoppt.',410);
    if(this.job.error)return failure(this.job.error,this.job.status||502);
    if(this.job.result)return new Response(this.job.result,this.job.meta);
    const reply=this;
    let index=0;
    const stream=new ReadableStream({
      async pull(controller){
        while(reply.job.input&&index===reply.chunks.length)await reply.wait();
        if(reply.job.cancelled||reply.job.error){controller.error(new Error('Antwort unterbrochen'));return}
        if(index<reply.chunks.length)controller.enqueue(reply.chunks[index++].slice());
        else controller.close();
      }
    });
    return new Response(stream,this.headers);
  }

  wait(){
    return new Promise(resolve=>setTimeout(resolve,80));
  }

  generate(body,signal){
    return sendChat(this.env,body,signal);
  }

  // During a tool chain only retry the rejected model round. Re-running
  // the original job could repeat a completed search or image generation.
  async followUp(body,signal){
    const end=Date.now()+queueWindow;
    for(let i=0;;i++){
      signal.throwIfAborted();
      const response=await this.generate(body,signal);
      if(response.status!==503||i>=retryDelays.length)return response;
      const next=retryTime(response,i+1,Date.now());
      if(next>=end)return response;
      await response.body?.cancel();
      await new Promise(resolve=>{
        const done=()=>{clearTimeout(timer);signal.removeEventListener('abort',done);resolve()};
        const timer=setTimeout(done,Math.max(0,next-Date.now()));
        signal.addEventListener('abort',done,{once:true});
        if(signal.aborted)done();
      });
    }
  }

  async alarm(){
    const job=this.job;
    // If an alarm was interrupted after output began, replay its last
    // checkpoint. Never submit the prompt again over a visible response.
    if(job?.partial){
      await this.save({result:job.result,meta:job.meta},Date.now()+ttl);
      return;
    }
    if(!job?.input){
      this.job=null;
      await this.storage.deleteAll();
      return;
    }
    if(job.attempt>1&&Date.now()>=job.deadline){
      await this.save({error:busyMessage,status:503},Date.now()+ttl);
      return;
    }
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12*60*1000);
    const stop=setInterval(()=>{if(this.job!==job)controller.abort()},1000);
    let output,size=0;
    try{
      const body=JSON.parse(job.input),context=body._nemoTools;
      delete body._nemoTools;
      const response=await this.generate(body,controller.signal);
      if(this.job!==job)return;
      // A 503 precedes the output stream. Never retry a partially delivered
      // answer or execute a tool here. The next alarm survives a closed tab.
      if(response.status===503){
        await response.body?.cancel().catch(()=>{});
        if(this.job!==job)return;
        const now=Date.now(),attempt=job.attempt||1,deadline=job.deadline||now+queueWindow;
        if(attempt<=retryDelays.length){
          const next=retryTime(response,attempt,now);
          if(next<deadline){
            await this.save({input:job.input,attempt:attempt+1,deadline},next);
            return;
          }
        }
        await this.save({error:busyMessage,status:503},now+ttl);
        return;
      }
      if(!response.body)throw Error('Empty response');
      const headers={...privateHeaders,'content-type':response.headers.get('content-type')||'text/event-stream'};
      if(response.headers.has('retry-after'))headers['retry-after']=response.headers.get('retry-after');
      this.chunks=[];
      this.headers={status:response.status,headers};
      const stream=response.ok&&headers['content-type'].includes('text/event-stream');
      const managed=context?.version===1&&body.tools?.length&&response.ok;
      if(managed){
        headers['content-type']='text/event-stream';
        headers['x-nemo-tools']='1';
      }
      const follow=(params,signal)=>this.followUp(params,signal);
      const outputStream=managed?toolStream(response,body,context,this.env,follow,controller.signal):response.body;
      let nextCheckpoint=1;
      for await(const chunk of outputStream){
        const bytes=managed?chunk.bytes:chunk;
        if(this.job!==job)return;
        if(size+bytes.byteLength>maxBytes)throw Error('Response too large');
        size+=bytes.byteLength;
        this.chunks.push(bytes);
        if((stream||managed)&&(size>=nextCheckpoint||chunk.checkpoint)){
          // Checkpoint at geometrically increasing sizes to bound write volume.
          // Live readers keep reading the in-memory chunks until completion.
          nextCheckpoint=Math.max(1024,size*2);
          await this.storage.put('job',{partial:true,meta:this.headers,result:combine(this.chunks,size)});
        }
      }
      output={meta:this.headers,result:combine(this.chunks,size)};
    }catch{
      if(size&&this.headers.status===200&&this.headers.headers['content-type'].includes('text/event-stream')){
        output={meta:this.headers,result:combine(this.chunks,size)};
      }else{
        output={error:controller.signal.aborted?'Zeitlimit für die Textantwort erreicht.':'Verbindung zum Modelldienst fehlgeschlagen.'};
      }
    }finally{
      clearTimeout(timeout);clearInterval(stop);
    }
    // Never overwrite a cancellation, even when the provider ignores abort.
    if(this.job===job)await this.save(output,Date.now()+ttl);
  }
}
