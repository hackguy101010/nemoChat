// Copied beside the bundled Worker by the test runner. Uses temporary D1 and SQLite objects.
import worker,{ChatReply as RealReply} from './local.mjs';

export class ChatReply extends RealReply{
  async generate(body){
    if(!body.model||!body.stream)throw Error('Missing model');
    const prompt=body.messages[0].content;
    if(prompt==='Werkzeug'){
      if(body._nemoTools)throw Error('Internal metadata forwarded to model');
      const events=choices=>new Response(choices.map(choice=>'data: '+JSON.stringify({choices:[choice]})+'\n\n').join('')+'data: [DONE]\n\n',
        {headers:{'content-type':'text/event-stream'}});
      if(body.messages.length===1){
        this.env={AI:{run:async(model,input)=>{
          if(this.generated||input.prompt!=='Mond')throw Error('Unexpected image request');
          this.generated=true;
          await new Promise(resolve=>setTimeout(resolve,220));
          return {image:'iVBORw0KGgo='};
        }}};
        return events([
          {delta:{tool_calls:[{index:0,id:'img',function:{name:'generate_',arguments:'{"prompt":'}}]}},
          {delta:{tool_calls:[{index:0,function:{name:'image',arguments:'"Mond"}'}}]},finish_reason:'tool_calls'}
        ]);
      }
      const result=body.messages.at(-1);
      if(!this.generated||result.role!=='tool'||result.tool_call_id!=='img'||!result.content.includes('Bild erzeugt'))throw Error('Missing image');
      if(!this.rejected){this.rejected=true;return new Response('busy',{status:503})}
      return events([{delta:{content:'Mond fertig.'},finish_reason:'stop'}]);
    }
    if((prompt==='Warten'&&this.job.attempt===1)||prompt==='Überlastet'||prompt==='Stoppen')
      return new Response('router policy class "default" queue max_wait_ms limit reached (current=15002, limit=15000)',{
        status:503,headers:{'retry-after':prompt==='Überlastet'?'300':'1'}
      });
    const encoder=new TextEncoder();
    return new Response(new ReadableStream({
      async start(controller){
        controller.enqueue(encoder.encode('data: '+body.messages[0].content+'\n\n'));
        await new Promise(resolve=>setTimeout(resolve,300));
        if(prompt==='Teilantwort'){controller.error(new Error('Disconnect'));return}
        controller.enqueue(encoder.encode('data: '+ 'x'.repeat(250000)+'\n\ndata: [DONE]\n\n'));
        controller.close();
      }
    }),{headers:{'content-type':'text/event-stream'}});
  }
}

export default {
  async test(controller,bindings,ctx){
    const env={DB:bindings.DB,CHAT_REPLIES:bindings.CHAT_REPLIES,APP_PASSWORD:crypto.randomUUID()};
    const origin='https://nemo.test';
    const check=(ok,message)=>{if(!ok)throw new Error(message)};
    async function request(path,status,{cookie='',body,method,headers={}}={}){
      const response=await worker.fetch(new Request(origin+path,{
        method:method||(body?'POST':'GET'),
        headers:{...headers,origin,cookie,'content-type':'application/json','x-nemo-auth':'1'},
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
    await request('/api/auth/invites',403,{cookie:access,body:{}});
    await request('/api/auth/invites/create',403,{cookie:access,body:{modelAccess:'own'}});
    const {grant}=await (await request('/api/auth/invites/password',200,{cookie:access,body:{password:env.APP_PASSWORD}})).json();
    check(grant&&grant!==env.APP_PASSWORD,'Missing private invitation grant');
    // Local workerd does not normally enforce the hosted PBKDF2 limit.
    // The browser supplies a 32-byte secret, never the stored verifier.
    {
      const link=await (await request('/api/auth/invites/create',201,{cookie:access,body:{grant,modelAccess:'own'}})).json();
      const randomKey=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
        .replaceAll('+','-').replaceAll('/','_').slice(0,43);
      const username='Kontotest',clientSalt=randomKey(),clientKey=randomKey();
      const signup={username,clientSalt,clientKey,invite:link.token};
      const derive=crypto.subtle.deriveBits;
      try{
        crypto.subtle.deriveBits=async function(algorithm,...args){
          if(algorithm.name==='PBKDF2'&&algorithm.iterations>100000)
            throw new DOMException('Pbkdf2 failed: iteration counts above 100000 are not supported (requested 600000).','NotSupportedError');
          return derive.call(this,algorithm,...args);
        };
        await request('/api/auth/join',409,{body:{username,password:'Nur ein alter Testclient',invite:link.token}});
        await request('/api/auth/join',400,{body:{...signup,clientKey:'broken'}});
        const joined=await request('/api/auth/join',200,{body:signup});
        const member=(await joined.json()).account;
        check(member&&member!=='owner','Missing member');
        await request('/api/auth/join',410,{body:signup});
        const options=async name=>(await request('/api/auth/member/options',200,{body:{username:name}})).json();
        check((await options('kontotest')).salt===clientSalt,'Wrong member salt');
        const dummy=await options('unregistered');
        check(dummy.salt.length===43&&dummy.salt===(await options('UNREGISTERED')).salt,'Inconsistent dummy salt');
        const verified=await request('/api/auth/login',200,{body:{username,clientKey}});
        check((await verified.json()).account===member,'Member must keep the same account');
        const {verifier}=await env.DB.prepare('SELECT verifier FROM auth_members WHERE id=?').bind(member).first();
        check(verifier.startsWith('v2.')&&!verifier.includes(clientKey),'Stored browser credential');
        const denied=await request('/api/auth/login',401,{body:{username,clientKey:verifier.split('.')[2]}});
        const unknown=await request('/api/auth/login',401,{body:{username:'unregistered',clientKey}});
        check(!denied.headers.has('set-cookie')&&!unknown.headers.has('set-cookie'),'Invalid credentials issued cookies');
        check(await denied.text()===await unknown.text(),'Different account error messages');
      }finally{crypto.subtle.deriveBits=derive}
    }
    const invitation=await (await request('/api/auth/invites/create',201,{cookie:access,body:{grant,modelAccess:'own'}})).json();
    const signup={username:'testkonto',password:'Langes Testpasswort im lokalen Test',invite:invitation.token,modelAccess:'shared'};
    const joined=await request('/api/auth/join',200,{body:signup});
    const member=(await joined.json()).account;
    check(member&&member!=='owner','Missing member account');
    await request('/api/auth/join',410,{body:signup});
    await request('/api/auth/login',200,{body:{username:signup.username,password:signup.password}});
    const guest={cookie:joined.headers.getSetCookie()[0].split(';')[0],headers:{'x-nemo-account':member}};
    const pending=await (await request('/api/auth/invites/create',201,{cookie:access,body:{grant,modelAccess:'own'}})).json();
    await request('/api/auth/invites/revoke',403,{...guest,body:{grant,id:pending.id}});
    await request('/api/auth/invites/revoke',200,{cookie:access,body:{grant,id:pending.id}});
    await request('/api/auth/invites',200,{cookie:access,body:{grant}});
    {
      const create=async (username,modelAccess)=>{
        const link=await (await request('/api/auth/invites/create',201,{cookie:access,body:{grant,modelAccess}})).json();
        const r=await request('/api/auth/join',200,{body:{...signup,username,invite:link.token,modelAccess:'own'}});
        return {cookie:r.headers.getSetCookie()[0].split(';')[0],headers:{'x-nemo-account':(await r.json()).account}};
      };
      const shared=await create('geteilt','shared'),other=await create('anderes-konto','own');
      const key=crypto.randomUUID(),nextKey=crypto.randomUUID(),original=globalThis.fetch;
      env.NVIDIA_API_KEY=crypto.randomUUID();
      const model={model:'moonshotai/kimi-k3.1-pro',messages:[],modelAccess:'shared'};
      const voice={text:'Probe',voice:'Pascal'};
      const calls=[];
      try{
        globalThis.fetch=async (url,init)=>{
          check(init.redirect==='error','Never forward a NVIDIA credential on redirects');
          calls.push(init.headers.authorization);
          if(url.endsWith('/audio/synthesize'))return new Response('RIFF1234WAVE'+'0'.repeat(48));
          return Response.json({choices:[{message:{content:'ok'}}]});
        };
        check(!(await (await request('/api/ping',200,guest)).json()).nvidiaKey,'Inherited owner access');
        await request('/api/nvidia-key',403,{cookie:access});
        await request('/api/nvidia-key',403,{...shared,method:'PUT',body:{key,revision:null}});
        await request('/api/chat',422,{...guest,body:model});
        await request('/api/speech',422,{...guest,body:voice});
        await request('/api/image',403,{...guest,body:{prompt:'test'}});
        check(!calls.length,'Unexpected provider request');
        await request('/api/chat',200,{...shared,body:model});
        await request('/api/speech',200,{...shared,body:voice});
        const write=async (key,revision)=> (await request('/api/nvidia-key',200,{...guest,method:'PUT',body:{key,revision}})).json();
        await request('/api/nvidia-key',400,{...guest,method:'PUT',body:{key:'space in key',revision:null}});
        const first=await write(key,null);
        const saved=await (await request('/api/nvidia-key',200,guest)).json();
        check(first.revision&&Object.keys(saved).length===1&&saved.revision===first.revision,'Key must be write-only');
        const table='member_'+member.replaceAll('-','')+'_nvidia_access';
        const encrypted=await env.DB.prepare('SELECT credential FROM '+table).first();
        check(encrypted.credential&&!encrypted.credential.includes(key),'Plaintext provider key in D1');
        check((await (await request('/api/ping',200,guest)).json()).nvidiaKey,'Missing personal key');
        await request('/api/chat',422,{...other,body:model});
        await request('/api/chat',200,{...guest,body:model});
        await request('/api/speech',200,{...guest,body:voice});
        const next=await write(nextKey,first.revision);
        await request('/api/nvidia-key',409,{...guest,method:'DELETE',body:{revision:first.revision}});
        await request('/api/chat',200,{...guest,body:model});
        await request('/api/chat',200,{cookie:access,body:model});
        const central=env.NVIDIA_API_KEY;
        check(JSON.stringify(calls)===JSON.stringify([central,central,key,key,nextKey,central].map(k=>'Bearer '+k)),'NVIDIA key scope mismatch');
        globalThis.fetch=async()=>new Response('key='+nextKey,{status:401});
        const denied=await request('/api/chat',422,{...guest,body:model});
        check(!(await denied.text()).includes(nextKey),'Provider diagnostics leaked');
        await env.DB.prepare("UPDATE "+table+" SET credential='broken'").run();
        await request('/api/chat',502,{...guest,body:model});
        await request('/api/nvidia-key',200,{...guest,method:'DELETE',body:{revision:next.revision}});
        await request('/api/chat',422,{...guest,body:model});
      }finally{globalThis.fetch=original;delete env.NVIDIA_API_KEY}
    }
    await request('/api/agent',403,guest);
    await request('/api/ping',409,{cookie:guest.cookie});
    const privateChat=JSON.stringify({title:'Nur für das zweite Konto',msgs:[]});
    const result=await request('/api/sync',200,{...guest,body:{since:0,chats:[{id:'sample',ts:42,data:privateChat}]}});
    check((await result.json()).chats[0]?.data===privateChat,'Member sync failed');
    const ping=await request('/api/ping',200,{cookie:access});
    check((await ping.json()).sync,'D1 unavailable');
    {
      const key=crypto.randomUUID(),endpoint='https://cloud.example/v1/chat/completions';
      const profile={name:'Testanbieter',model:'test-1',endpoint,key};
      const response=await request('/api/models',200,{cookie:access,method:'PUT',body:profile});
      const {selected,models}=await response.json();
      const mine=await (await request('/api/models',200,guest)).json();
      check(mine.models.length===0,'Member can see owner models');
      await request('/api/chat',409,{...guest,body:{model:selected,messages:[]}});
      const personalKey=crypto.randomUUID();
      const personal=await (await request('/api/models',200,{...guest,method:'PUT',body:{...profile,key:personalKey}})).json();
      check(personal.selected!==selected&&personal.models.length===1,'Member models not separated');
      await request('/api/chat',409,{cookie:access,body:{model:personal.selected,messages:[]}});
      check(models.length===1&&models[0].ref===selected&&!JSON.stringify(models).includes(key),'Profile metadata');
      const original=globalThis.fetch;
      let sent=false,expectedKey=key;
      try{
        globalThis.fetch=async(url,init)=>{
          sent=url===endpoint&&init.headers.authorization==='Bearer '+expectedKey&&JSON.parse(init.body).model===profile.model;
          return Response.json({choices:[{message:{content:'ok'}}]});
        };
        await request('/api/chat',200,{cookie:access,body:{model:selected,messages:[],stream:false}});
        check(sent,'D1 model key or endpoint mismatch');
        sent=false;expectedKey=personalKey;
        await request('/api/chat',200,{...guest,body:{model:personal.selected,messages:[],stream:false}});
        check(sent,'Wrong key for invited user');
      }finally{globalThis.fetch=original}
      await request('/api/models',200,{cookie:access,method:'DELETE',body:{ref:selected}});
      await request('/api/chat',409,{cookie:access,body:{model:selected,messages:[]}});
    }
    {
      const id=crypto.randomUUID();
      await request('/api/memories',200,{cookie:access});
      await request('/api/memories',201,{cookie:access,method:'PUT',body:{id,revision:0,text:'Kurze Antworten'}});
      await request('/api/memories',201,{...guest,method:'PUT',body:{id,revision:0,text:'Mehr Details'}});
      const result=await request('/api/memories',200,{cookie:access});
      check((await result.json()).items[0].text==='Kurze Antworten','Memory not stored');
      await request('/api/memories',200,{cookie:access,method:'DELETE',body:{id,revision:1}});
      const other=await (await request('/api/memories',200,guest)).json();
      check(other.items.length===1&&other.items[0].text==='Mehr Details','Overlapping memory IDs');
    }
    const snapshot=JSON.stringify({title:'Beispiel',msgs:[{role:'user',content:'sample chat'}]});
    const saved=await request('/api/sync',200,{cookie:access,body:{
      since:0,chats:[{id:'sample',ts:1,data:snapshot}]
    }});
    const firstPage=await saved.json();
    check(firstPage.chats[0]?.data===snapshot,'D1 synchronization failed');
    const reread=await (await request('/api/sync',200,{...guest,body:{since:0}})).json();
    check(reread.chats.length===1&&reread.chats[0].data===privateChat,'Overlapping chat IDs must be isolated');
    await request('/api/sync',400,{cookie:access,body:{chats:[{id:'sample',ts:2,data:'sample chat'}]}});
    const batchPage=await (await request('/api/sync',200,{cookie:access,body:{
      since:firstPage.now,chats:Array.from({length:34},(_,i)=>({id:'removed-'+i,ts:1,del:1}))
    }})).json();
    const rest=await (await request('/api/sync',200,{cookie:access,body:{
      since:batchPage.cursor,after:batchPage.after
    }})).json();
    check(batchPage.more&&batchPage.chats.length===30&&rest.chats.length===4,'D1 sync pagination failed');
    await request('/api/auth/register/options',200,{cookie:access,body:{}});
    await request('/api/projects',200,{cookie:access});
    await request('/api/task-plans',200,{cookie:access});

    // A persisted agent can work without a tab and without access to chat history.
    {
      const current=async()=>await (await request('/api/agent',200,{cookie:access})).json();
      const send=async(state,action,params={})=>(await request('/api/agent',200,{cookie:access,
        headers:{'x-nemo-agent':'1'},body:{id:'personal',rev:state.rev,action,...params}})).json();
      await send(await current(),'send',{text:'Erstelle einen Plan.',tool:'none',limit:3,project:false});
      const original=globalThis.fetch;
      let calls=0;
      try{
        env.NVIDIA_API_KEY='runtime-test';
        globalThis.fetch=async()=>{
          const done=++calls===2;
          const result={text:done?'Fertig':'Entwurf',done,next:'Prüfen',notes:'Ziel festhalten'};
          return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
        };
        const tick=Date.now();
        await worker.scheduled({scheduledTime:tick},env,ctx);
        check((await current()).job?.step===1,'Missing agent checkpoint');
        await worker.scheduled({scheduledTime:tick+60000},env,ctx);
        const state=await current();
        check(!state.job&&state.unread&&state.entries.at(-1)?.body==='Fertig'&&calls===2,'Agent did not finish');
        await send(state,'clear');
        check(!(await current()).entries.length,'Agent reset failed');
        const queued=await send(await current(),'goalCreate',{goal:{text:'Tagesbericht',mode:'brief',cadence:'daily',
          time:'08:15',zone:'Europe/Berlin',day:0,now:false,sources:[]}});
        await worker.scheduled({scheduledTime:queued.goals[0].next},env,ctx);
        const first=await current();
        check(first.goals[0].runs===1&&first.goals[0].checkpoint==='Entwurf','Missing goal checkpoint');
        await worker.scheduled({scheduledTime:first.goals[0].next},env,ctx);
        const second=await current();
        check(second.goals[0].runs===2&&calls===4,'Recurring goal skipped a run');
        await send(second,'clear');

        // Exercise automatic tool planning, a real internal Hono map request
        // and a second invocation using D1, without a browser to drive it.
        // The user already had ten messages by the time the tools ran.
        // Use enough distinct terms for D1's compound SELECT limit to matter.
        await env.DB.batch(Array.from({length:10},(_,i)=>env.DB.prepare(
          "INSERT INTO agent_entries(space,kind,created,body) VALUES('personal','user',?,?)"
        ).bind(tick+i,'Vorheriger Auftrag '+i)));
        await env.DB.prepare("INSERT INTO agent_terms(space,term,seq) SELECT space,'karte',min(seq) FROM agent_entries WHERE space='personal'").run();
        let lookups=0,answers=0;
        globalThis.fetch=async(url,init)=>{
          const u=new URL(url);
          if(u.hostname==='photon.komoot.io'){
            const name=u.searchParams.get('q');
            lookups++;
            return Response.json({features:[{properties:{name,type:'city',countrycode:'DE'},
              geometry:{type:'Point',coordinates:name==='Dresden'?[13.7,51.06]:[12.4,51.3]}}]});
          }
          const data=JSON.parse(JSON.parse(init.body).messages[1].content);
          if(data.planning)return Response.json({choices:[{message:{content:JSON.stringify({actions:[
            {tool:'map',args:{from:'Dresden',to:'Leipzig'}}]})}}]});
          check(data.context.sources.map.text.includes('Luftlinie'),'Tool result lost before answer');
          check(data.context.recent.length===10&&data.context.older[0]?.body==='Vorheriger Auftrag 0','Older match missing');
          answers++;
          return Response.json({choices:[{message:{content:'Beide Orte sind auf der Karte.'}}]});
        };
        await send(await current(),'send',{text:'Zeige Dresden und Leipzig mit Sehenswürdigkeiten, Entfernung, Stadtführung, Museen, Altstadt, Bahnhof, Tagesausflug und Karte.',tool:'auto'});
        await worker.scheduled({scheduledTime:tick+1000},env,ctx);
        const plan=await current();
        check(plan.job?.pending==='map'&&!lookups,'Unexpected map access');
        await send(plan,'approve',{tool:'map',scope:'once'});
        await worker.scheduled({scheduledTime:tick+61000},env,ctx);
        check((await current()).job?.stage==='answer'&&lookups===2&&!answers,'Missing map checkpoint');
        await worker.scheduled({scheduledTime:tick+121000},env,ctx);
        const result=await current();
        check(!result.job&&answers===1&&lookups===2&&JSON.parse(result.entries.at(-1).places).length===2,'Map or model retry error · '+result.entries.at(-1).body.slice(0,120));
        await send(result,'clear');
      }finally{globalThis.fetch=original;delete env.NVIDIA_API_KEY}
    }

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

    // Per-schedule access must stay separate from the plan's owner and
    // must apply to the actual model payloads, including agent requests.
    const projectA=crypto.randomUUID(),projectB=crypto.randomUUID();
    for(const [id,name] of [[projectA,'Alpha'],[projectB,'Beta']]){
      await request('/api/projects',200,{cookie:access,method:'PUT',body:{
        id,name,facts:'Fakt'+name,shareHistory:id===projectA,revision:0
      }});
    }
    await request('/api/projects?id='+projectA,404,guest);
    await request('/api/projects',200,{...guest,method:'PUT',body:{
      id:projectA,name:'Gast',facts:'Projekt für Gast',shareHistory:false,revision:0
    }});
    const originalProject=await (await request('/api/projects?id='+projectA,200,{cookie:access})).json();
    check(originalProject.project.name==='Alpha','Private projects overlap');
    const fileURL='/api/project-files?project='+projectA+'&id='+crypto.randomUUID();
    const form=new FormData();
    form.set('file',new File(['Nur für das zweite Konto'],'probe.txt',{type:'text/plain'}));
    const upload=await worker.fetch(new Request(origin+fileURL,{method:'PUT',body:form,
      headers:{origin,cookie:guest.cookie,...guest.headers}}),env,ctx);
    check(upload.status===201,'Guest upload failed: '+upload.status);
    await request(fileURL,404,{cookie:access});
    const uploaded=await (await request(fileURL,200,guest)).arrayBuffer();
    check(new TextDecoder().decode(uploaded)==='Nur für das zweite Konto','Wrong account file');
    const chat=(id,projectId,text,ts)=>({id,ts,data:JSON.stringify({title:id,projectId,msgs:[
      {role:'user',content:text,docs:[{text:'NichtSenden'}]},
      {role:'assistant',content:'<think>NichtSenden</think>Antwort '+id,reasoning:'NichtSenden'},
      {role:'assistant',content:'NichtSenden',err:'Fehler'},
      {role:'assistant',content:'NichtSenden',delivery:{id:'pending'}}
    ]})});
    await request('/api/sync',200,{cookie:access,body:{since:0,chats:[
      chat('Alt',projectA,'Start '.repeat(450)+'Mondbasis AlphaText',1),chat('Beta',projectB,'BetaText',2),
      chat('Global',null,'GlobalText',3),{...chat('Weg',null,'NichtSenden',4),del:1},
      ...Array.from({length:15},(_,i)=>chat('Test'+i,null,'Anderes Thema',20+i))
    ]}});
    // Exercise the new, separate project chat grant with the real D1 query.
    {
      const current=async()=>await (await request('/api/agent?space='+projectA,200,{cookie:access})).json();
      const send=async(action,params={})=>(await request('/api/agent',200,{cookie:access,
        headers:{'x-nemo-agent':'1'},body:{id:projectA,rev:(await current()).rev,action,...params}})).json();
      const inputs=[];
      let interrupted=false;
      try{
        env.NVIDIA_API_KEY='runtime-test';
        globalThis.fetch=async(_,init)=>{
          const data=JSON.parse(JSON.parse(init.body).messages[1].content);
          inputs.push(data);
          if(inputs.length===2||interrupted&&!data.planning)return new Response('timeout',{status:524});
          return Response.json({choices:[{message:{content:data.planning?'{"actions":[]}':'Quelle verarbeitet'}}]});
        };
        await send('send',{text:'siehst du es jetzt?',tool:'auto'});
        check((await current()).job?.pending==='projectChats','Visibility check needs consent');
        await send('approve',{tool:'projectChats',scope:'once'});
        await send('advance');
        const receipt=(await current()).entries.at(-1);
        check(!inputs.length&&receipt.kind==='notice'&&receipt.body.includes('gelesen')&&!/AlphaText|BetaText|GlobalText/.test(receipt.body),'Incorrect visibility receipt');
        await send('send',{text:'Jetzt solltest du es sehen',tool:'auto'});
        await send('advance');
        check((await current()).job?.pending==='projectChats','Missing separate chat grant');
        await send('approve',{tool:'projectChats',scope:'once'});
        await send('advance');
        await send('advance');
        check(inputs.length===2&&!JSON.stringify(inputs[0]).includes('AlphaText'),'Planner received content');
        const result=JSON.stringify(inputs[1].context.sources.projectChats);
        check(result.includes('AlphaText')&&result.includes('Antwort Alt')&&!/NichtSenden|BetaText|GlobalText/.test(result),'Incorrect project chat excerpt');
        const retry=await current();
        check(retry.job?.retrying&&!retry.job.pending&&!retry.job.running,'Timeout did not checkpoint the saved answer');
        await send('advance');
        const final=await current();
        check(!final.job&&final.entries.at(-1).body==='Quelle verarbeitet','Could not finish saved answer');
        check(inputs.length===3&&JSON.stringify(inputs[2].context.sources.projectChats)===result,'Changed or repeated sources');
        // A terminal notice can only be restarted by an explicit new request.
        interrupted=true;
        await send('send',{text:'Lies den Projektchat',tool:'auto'});
        await send('advance');
        await send('approve',{tool:'projectChats',scope:'once'});
        await send('advance');
        for(let i=0;i<3;i++)await send('advance');
        const ended=await current();
        check(!ended.job&&ended.retryChat?.title==='Alt','Missing retry after last timeout');
        interrupted=false;
        const restarted=await send('retryChat',{seq:ended.retryChat.seq});
        check(restarted.job?.pending==='projectChats'&&!restarted.retryChat,'Old one-time grant reused');
        const count=inputs.length;
        await send('approve',{tool:'projectChats',scope:'once'});
        await send('advance');
        await send('advance');
        check((await current()).entries.at(-1).body==='Quelle verarbeitet','Manual retry did not finish');
        check(inputs.length===count+1&&inputs.at(-1).context.sources.projectChats.title==='Alt','Wrong retry source or extra model call');
        await send('clear');
      }finally{globalThis.fetch=original;delete env.NVIDIA_API_KEY}
    }
    const example={id:crypto.randomUUID(),task:'Stand der Mondbasis',revision:0,days:[1,2],time:'08:15',zone:'Europe/Berlin',enabled:true};
    const savePlan=async(body,status=200)=>{
      const response=await request('/api/task-plans',status,{cookie:access,method:'PUT',body});
      return (await response.json()).plan;
    };
    await savePlan({...example,contextSource:true},400);
    await savePlan({...example,contextSource:crypto.randomUUID()},410);
    let schedule=await savePlan({...example,contextSource:projectA,useAgents:true});
    check(schedule.projectId===null&&schedule.contextSource===projectA,'Selection changed owner');
    const listing=await (await request('/api/task-plans',200,{cookie:access})).json();
    check(listing.contextProjects.length===2&&!JSON.stringify(listing).includes('FaktAlpha'),'Unexpected project metadata');
    await savePlan({...example,contextSource:'all'},409);
    let tick=scheduledTime-60000;
    async function due(plan,answer){
      tick+=1000;
      const inputs=[];
      await env.DB.prepare('UPDATE task_plans SET next_at=? WHERE id=?').bind(tick,plan.id).run();
      env.NVIDIA_API_KEY='runtime-test';
      try{
        globalThis.fetch=async (url,init)=>{
          const input=JSON.parse(init.body);
          inputs.push(JSON.stringify(input.messages));
          const route=plan.useAgents?{parts:[{title:'Teil A',brief:'Prüfe A'},{title:'Teil B',brief:'Prüfe B'}]}:{query:null};
          return Response.json({choices:[{message:{content:inputs.length===1?JSON.stringify(route):answer}}]});
        };
        await worker.scheduled({scheduledTime:tick},env,ctx);
        const run=await env.DB.prepare('SELECT state,error FROM task_runs WHERE plan_id=? AND scheduled_at=?').bind(plan.id,tick).first();
        check(run?.state==='done','Scheduled context failed: '+JSON.stringify(run));
        check(!inputs.join('').includes('NichtSenden')&&!inputs[0].includes('AlphaText'),'Unintended chat fields');
        return inputs;
      }finally{globalThis.fetch=original;delete env.NVIDIA_API_KEY}
    }
    let inputs=await due(schedule,'ProjektErgebnis');
    check(inputs.length===4&&inputs.slice(1).every(x=>x.includes('FaktAlpha')&&x.includes('AlphaText')&&!/GlobalText|BetaText/.test(x)),'Wrong project or agent scope');
    schedule=await savePlan({...schedule,contextSource:'all',useAgents:false});
    inputs=await due(schedule,'PrivatesErgebnis');
    check(inputs.length===2&&['AlphaText','BetaText','GlobalText'].every(k=>inputs[1].includes(k))&&!/FaktAlpha|FaktBeta|ProjektErgebnis/.test(inputs[1]),'All-chat scope');
    schedule=await savePlan({...schedule,contextSource:projectB});
    inputs=await due(schedule,'AnderesErgebnis');
    check(inputs[1].includes('FaktBeta')&&!/FaktAlpha|BetaText|AlphaText|GlobalText|PrivatesErgebnis/.test(inputs[1]),'Project sharing or prior result leak');
    schedule=await savePlan({...schedule,contextSource:'none'});
    inputs=await due(schedule,'OhneKontext');
    check(!/AlphaText|BetaText|GlobalText|FaktAlpha|FaktBeta|AnderesErgebnis/.test(inputs.join('')),'Revocation failed');
    const old=await savePlan({...example,id:crypto.randomUUID(),projectId:projectA});
    check(old.contextSource===projectA,'Legacy project plan lost its context');
    const widened=await savePlan({...old,contextSource:'all'});
    await due(widened,'PrivateAuswertung');
    const results=await (await request('/api/task-plans?project='+projectA+'&view=results',200,{cookie:access})).json();
    check(!results.results.length,'Cross-project result propagated back into owner chats');
    schedule=await savePlan({...schedule,contextSource:projectB});
    await request('/api/projects',200,{cookie:access,method:'DELETE',body:{id:projectB,revision:1}});
    const paused=await env.DB.prepare('SELECT enabled,next_at FROM task_plans WHERE id=?').bind(schedule.id).first();
    check(!paused.enabled&&paused.next_at===null,'Schedule still enabled after losing its source');
    await savePlan({...schedule,revision:schedule.revision+1},410);
    await savePlan({...schedule,revision:schedule.revision+1,contextSource:'none',enabled:false});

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

    // End the first viewer, then replay the complete response without re-posting the prompt.
    env.NVIDIA_API_KEY='runtime-test';
    const id=crypto.randomUUID(),path='/api/chat-reply?id='+id;
    const start={cookie:access,headers:{'x-nemo-reply':id},body:{stream:true,messages:[{role:'user',content:'Hallo'}]}};
    await request('/api/chat',202,start);
    await request('/api/chat',409,start);
    const viewer=await request(path,200,{cookie:access});
    const reader=viewer.body.getReader();
    check(new TextDecoder().decode((await reader.read()).value).startsWith('data: Hallo'),'Expected first chunk');
    await reader.cancel();
    await new Promise(resolve=>setTimeout(resolve,500));
    const replay=await request(path,200,{cookie:access});
    check((await replay.text())==='data: Hallo\n\ndata: '+'x'.repeat(250000)+'\n\ndata: [DONE]\n\n','Incomplete replay');
    await request(path,204,{cookie:access,method:'DELETE'});
    await request(path,410,{cookie:access});
    // No browser ever attaches to the first job. Stop the second while its
    // provider is still generating, and verify that late output is discarded.
    const unseen=crypto.randomUUID(),aborted=crypto.randomUUID();
    for(const key of [unseen,aborted]){
      await request('/api/chat',202,{...start,headers:{'x-nemo-reply':key}});
    }
    const stopPath='/api/chat-reply?id='+aborted;
    const early=(await request(stopPath,200,{cookie:access})).body.getReader();
    await early.read();
    await early.cancel();
    await request(stopPath,204,{cookie:access,method:'DELETE'});
    await new Promise(resolve=>setTimeout(resolve,500));
    await request(stopPath,410,{cookie:access});
    const unseenResult=await request('/api/chat-reply?id='+unseen,200,{cookie:access});
    check((await unseenResult.text()).endsWith('data: [DONE]\n\n'),'Expected completion without any viewer');
    await request('/api/chat-reply?id='+crypto.randomUUID(),404,{cookie:access});
    // Reject the first generation, reconnect to the same ID while a new
    // alarm is queued, and complete without a second browser POST.
    async function queue(prompt){
      const id=crypto.randomUUID();
      await request('/api/chat',202,{...start,headers:{'x-nemo-reply':id},
        body:{stream:true,messages:[{role:'user',content:prompt}]}});
      return '/api/chat-reply?id='+id;
    }
    const imageId=crypto.randomUUID(),imagePath='/api/chat-reply?id='+imageId;
    await request('/api/chat',202,{...start,headers:{'x-nemo-reply':imageId},
      body:{stream:true,messages:[{role:'user',content:'Werkzeug'}],_nemoTools:{version:1},
        tools:[{type:'function',function:{name:'generate_image'}}]}});
    const watching=await request(imagePath,200,{cookie:access});
    const toolReader=watching.body.getReader();
    check(new TextDecoder().decode((await toolReader.read()).value).includes('generate_image'),'Missing tool start');
    await toolReader.cancel();
    const waiting=await queue('Warten'),stopWaiting=await queue('Stoppen');
    const watch={cookie:access,headers:{'x-nemo-attempt':'1'}};
    for(const url of [waiting,stopWaiting]){
      const progress=await request(url,202,watch);
      check(progress.headers.get('x-nemo-reply')==='waiting'&&(await progress.json()).attempt===2,'Missing queue progress');
    }
    await request(stopWaiting,204,{cookie:access,method:'DELETE'});
    const limited=await request(await queue('Überlastet'),503,watch);
    const error=(await limited.json()).error;
    check(error.includes('ausgelastet')&&!error.includes('max_wait_ms'),'Untranslated queue rejection');
    const partial=await queue('Teilantwort');
    await new Promise(resolve=>setTimeout(resolve,2600));
    const imageJob=await request(imagePath,200,{cookie:access});
    const resultText=await imageJob.text();
    check(imageJob.headers.get('x-nemo-tools')==='1'&&resultText.includes('Mond fertig.')&&resultText.includes('data:image/png;base64,')&&!resultText.includes('tool_calls'),'Unfinished tool job: '+resultText.slice(-400));
    check(await (await request(imagePath,200,{cookie:access})).text()===resultText,'Replayed tool results changed');
    const retry=await request(waiting,200,{cookie:access});
    check((await retry.text()).includes('[DONE]'),'Retry without viewer failed');
    await request(stopWaiting,410,{cookie:access});
    const prefix=await request(partial,200,{cookie:access});
    check((await prefix.text())==='data: Teilantwort\n\n','Lost partial response');
    await request('/api/chat-reply?id=invalid',400,{cookie:access});
    delete env.NVIDIA_API_KEY;

    // A logout with the previous member cookie must also cover a lost rotation response.
    const stale=joined.headers.getSetCookie()[1].split(';')[0];
    const lost=await request('/api/auth/refresh',200,{cookie:stale,headers:guest.headers,body:{}});
    const [accessAfterLoss,refreshAfterLoss]=lost.headers.getSetCookie().map(c=>c.split(';')[0]);
    await request('/api/auth/logout',409,{cookie:stale,body:{}});
    await request('/api/ping',200,{cookie:accessAfterLoss,headers:guest.headers});
    await request('/api/auth/logout',200,{cookie:stale,headers:guest.headers,body:{}});
    await request('/api/ping',401,{cookie:accessAfterLoss,headers:guest.headers});
    await request('/api/auth/refresh',401,{cookie:refreshAfterLoss,headers:guest.headers,body:{}});
    await request('/api/ping',200,{cookie:access});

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
