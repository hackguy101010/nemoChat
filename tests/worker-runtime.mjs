// Copied beside the bundled Worker by the test runner. Only a temporary D1 is bound.
import worker from './local.mjs';

export default {
  async test(controller,bindings,ctx){
    const env={DB:bindings.DB,APP_PASSWORD:crypto.randomUUID()};
    const origin='https://nemo.test';
    const check=(ok,message)=>{if(!ok)throw new Error(message)};
    async function request(path,status,{cookie='',body}={}){
      const response=await worker.fetch(new Request(origin+path,{
        method:body?'POST':'GET',
        headers:{origin,cookie,'content-type':'application/json','x-nemo-auth':'1'},
        body:body?JSON.stringify(body):undefined
      }),env,ctx);
      check(response.status===status,path+' returned '+response.status+', expected '+status);
      return response;
    }

    await request('/api/ping',401);
    const login=await request('/api/auth/login',200,{body:{password:env.APP_PASSWORD}});
    const cookies=login.headers.getSetCookie();
    check(cookies.length===3,'Expected separate access, refresh and challenge cookies');
    const [access,refresh]=cookies.map(c=>c.split(';')[0]);
    const ping=await request('/api/ping',200,{cookie:access});
    check((await ping.json()).sync,'D1 unavailable');
    const saved=await request('/api/sync',200,{cookie:access,body:{
      since:0,chats:[{id:'sample',ts:Date.now(),data:'sample chat'}]
    }});
    check((await saved.json()).chats[0]?.data==='sample chat','D1 synchronization failed');
    await request('/api/auth/register/options',200,{cookie:access,body:{}});
    await request('/api/projects',200,{cookie:access});
    await request('/api/task-plans',200,{cookie:access});

    // Exercise a due traffic briefing inside workerd with a fixed, local feed.
    await request('/api/outlook',400,{cookie:access,body:{kind:'traffic',place:'A4',day:7}});
    const scheduledTime=Date.now()-1000;
    await env.DB.prepare("INSERT INTO task_plans(id,task,days_mask,local_time,time_zone,revision,updated_at,enabled,next_at) VALUES('road','/verkehr A4',127,'07:00','Europe/Berlin',1,?,1,?)")
      .bind(scheduledTime,scheduledTime).run();
    const original=globalThis.fetch;
    try{
      globalThis.fetch=async url=>{
        const service=String(url).split('/').at(-1);
        return Response.json({[service]:service==='warning'?[{title:'A4 lokal',delayTimeValue:'8'}]:[]});
      };
      await worker.scheduled({scheduledTime},env,ctx);
      const run=await env.DB.prepare("SELECT state,result,sources FROM task_runs WHERE plan_id='road'").first();
      check(run?.state==='done'&&run.result.includes('+8 Min.')&&run.sources.includes('Autobahn GmbH'),'Missing traffic briefing');
      check(/\d{4}-\d\d-\d\d \d\d:\d\d/.test(run.result),'Invalid Berlin time');
    }finally{globalThis.fetch=original}

    // Test multipart synthesis and the binary response in the Worker runtime.
    env.NVIDIA_API_KEY='runtime-test';
    try{
      globalThis.fetch=async (url,init)=>{
        const form=await new Request(url,init).formData();
        check(form.get('voice')==='Magpie-Multilingual.DE-DE.Pascal','Wrong voice');
        check(form.get('text')==='Hörprobe üöä','Unicode lost');
        return new Response('RIFF1234WAVE'+'0'.repeat(48),{headers:{'content-type':'audio/wav'}});
      };
      const clip=await request('/api/speech',200,{cookie:access,body:{text:'Hörprobe üöä',voice:'Pascal'}});
      check(clip.headers.get('content-type')==='audio/wav'&&(await clip.arrayBuffer()).byteLength===60,'Audio response corrupted');
    }finally{globalThis.fetch=original;delete env.NVIDIA_API_KEY}

    // End the client request before starting the cron handler, then read the result in a new request.
    const job=crypto.randomUUID();
    const accepted=await request('/api/task-plans',202,{cookie:access,body:{
      id:job,task:'Schreibe einen Zweizeiler.',context:[],zone:'Europe/Berlin'
    }});
    check((await accepted.json()).id===job,'Expected durable job acknowledgement');
    async function readJob(){
      const response=await request('/api/task-plans?background='+job,200,{cookie:access});
      return (await response.json()).runs[0];
    }
    check((await readJob())?.state==='queued','Expected queued background job');
    env.NVIDIA_API_KEY='runtime-test';
    try{
      let calls=0;
      globalThis.fetch=async()=>Response.json({choices:[{message:{content:++calls===1?'{"query":null}':'Gespeicherte Antwort'}}]});
      await worker.scheduled({scheduledTime:Date.now()},env,ctx);
      const done=await readJob();
      check(calls===2&&done?.state==='done'&&done.result==='Gespeicherte Antwort','Missing saved background answer');
    }finally{globalThis.fetch=original;delete env.NVIDIA_API_KEY}

    const renewed=await request('/api/auth/refresh',200,{cookie:refresh,body:{}});
    const newAccess=renewed.headers.getSetCookie()[0].split(';')[0];
    await request('/api/ping',200,{cookie:newAccess});
    await request('/api/auth/refresh',401,{cookie:refresh,body:{}});
    await request('/api/ping',401,{cookie:newAccess});

    // An empty task queue should exercise the scheduled handler without providers.
    await env.DB.prepare('UPDATE auth_spent SET expires=0').run();
    await worker.scheduled({scheduledTime:Math.floor(Date.now()/3600000)*3600000},env,ctx);
    check(!(await env.DB.prepare('SELECT 1 FROM auth_spent').first()),'Hourly cleanup did not run');
  }
};
