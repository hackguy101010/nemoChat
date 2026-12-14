import {postChat} from './providers.js';

// One object per authenticated text completion. Only the alarm owns the
// upstream request. A viewer can disappear without cancelling that request.
const ttl=7*86400000;
const maxBytes=6*1024*1024;
const privateHeaders={'cache-control':'no-store','x-nemo-reply':'stored'};
const failure=(error,status)=>Response.json({error},{status,headers:privateHeaders});

export async function forwardReply(env,id,method,body){
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))
    return failure('Ungültige Antwort-ID.',400);
  if(!env.CHAT_REPLIES)return Response.json({error:'Antwortspeicher nicht eingerichtet.'},{status:503,headers:{'cache-control':'no-store'}});
  const object=env.CHAT_REPLIES.get(env.CHAT_REPLIES.idFromName(id));
  // Do not forward cookies, client signals, or arbitrary request headers.
  return object.fetch('https://reply.internal/',{method,body});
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
    if(request.method==='POST'){
      const input=await request.text();
      if(this.job)return failure('Antwort-ID schon vergeben.',409);
      if(new TextEncoder().encode(input).length>1024*1024)return failure('Anfrage zu groß.',413);
      await this.save({input},Date.now());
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
    while(this.job.input&&!this.headers)await this.wait();
    if(this.job.cancelled)return failure('Generierung gestoppt.',410);
    if(this.job.error)return failure(this.job.error,502);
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
    return postChat(this.env,body,signal);
  }

  async alarm(){
    const job=this.job;
    if(!job?.input){
      this.job=null;
      await this.storage.deleteAll();
      return;
    }
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12*60*1000);
    const stop=setInterval(()=>{if(this.job!==job)controller.abort()},1000);
    let output;
    try{
      const response=await this.generate(JSON.parse(job.input),controller.signal);
      if(this.job!==job)return;
      if(!response.body)throw Error('Empty response');
      const headers={...privateHeaders,'content-type':response.headers.get('content-type')||'text/event-stream'};
      if(response.headers.has('retry-after'))headers['retry-after']=response.headers.get('retry-after');
      this.chunks=[];
      this.headers={status:response.status,headers};
      let size=0;
      for await(const bytes of response.body){
        if(this.job!==job)return;
        size+=bytes.byteLength;
        if(size>maxBytes)throw Error('Response too large');
        this.chunks.push(bytes);
      }
      const result=new Uint8Array(size);
      let offset=0;
      for(const chunk of this.chunks){result.set(chunk,offset);offset+=chunk.length}
      output={meta:this.headers,result};
    }catch{
      output={error:controller.signal.aborted?'Zeitlimit für die Textantwort erreicht.':'Verbindung zum Modelldienst fehlgeschlagen.'};
    }finally{
      clearTimeout(timeout);clearInterval(stop);
    }
    // Never overwrite a cancellation, even when the provider ignores abort.
    if(this.job===job)await this.save(output,Date.now()+ttl);
  }
}
