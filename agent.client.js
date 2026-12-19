(()=>{
  'use strict';
  const quickText=/* QUICK TEXT */ null;
  const $=id=>document.getElementById(id);
  const post=type=>{if(parent!==window)parent.postMessage('agent-'+type,location.origin)};
  const visible=()=>!document.hidden&&!window.frameElement?.hidden;
  const labels={},details={};
  // Keep the stored grant visible in settings, but use the effective right for every action.
  function effectiveRight(key){
    const services=state?.control?.services;
    return !state||services&&!services.includes(key)?'block':state.permissions[key];
  }
  let activeInput,startedRev,retryStep,readFailures=0,nextRead=0;
  let pinnedChat,syncingChatRev;
  const names={user:'Du',answer:'Nemo',step:'Zwischenergebnis',notice:'Status',suggestion:'Vorschlag'};
  const drafts=new Map(),edits=new Map(),unconfirmed=new Map();
  const stamp=t=>new Date(t).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
  const validSpace=id=>typeof id==='string'&&/^(?:personal|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.test(id);
  let space=validSpace(location.hash.slice(1))?location.hash.slice(1):'personal',state,writing=false,generation=0,busyRead,summaryVersion=0,entries=[],more=false,lastPoll=0;
  let requestedDesktop=new URLSearchParams(location.search).get('desktop')==='ssh'?space:null;
  let preview=null,handles=[],pickerVersion=0,seenRev,dialogRev;
  const md=window.markdownit?.({html:false,linkify:false,typographer:false}).disable(['image','autolink']);
  function report(e){
    $('error').textContent=e?.message||'';
    if(e&&$('reading').clientHeight)$('error').scrollIntoView({block:'nearest'});
  }
  async function request(query='',body,signal){
    const res=await window.nemoFetch('/api/agent'+query,body?{
      method:'POST',headers:{'content-type':'application/json','x-nemo-agent':'1'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(body.action==='advance'?185000:body.action==='desktop'?35000:25000)
    }:{cache:'no-store',signal:signal&&AbortSignal.any?AbortSignal.any([signal,AbortSignal.timeout(20000)]):AbortSignal.timeout(20000)}).catch(e=>{
      if(e.name==='TimeoutError')throw Object.assign(Error('Zeitüberschreitung. Prüfe den aktuellen Stand im Verlauf.'),{status:408});
      if(e instanceof TypeError)throw Object.assign(Error(e.message),{status:0});
      throw e;
    });
    // Intermediaries can return a whole HTML error page instead of our JSON.
    // Never show response fragments, parser errors or provider diagnostics.
    const result=await res.json().catch(()=>null);
    if(!res.ok||!result||typeof result!=='object'||Array.isArray(result)){
      const message=res.status<500&&typeof result?.error==='string'?result.error:
        res.ok?'Unvollständige Antwort vom Agenten.':'Der Agent ist gerade nicht erreichbar (HTTP '+res.status+').';
      throw Object.assign(Error(message),{status:res.ok?502:res.status});
    }
    return result;
  }
  function showSpace(){
    const select=$('space');
    if(!Array.from(select.options).some(option=>option.value===space)){
      select.add(new Option('Projekt · '+space.slice(-8),space));
    }
    select.value=space;
  }
  async function spaces(){
    const version=++summaryVersion;
    try{
      const data=await request('?summary=1&projects=1');
      if(version!==summaryVersion)return;
      const items=[{id:'personal',name:'Persönlich'},...data.projects];
      $('space').replaceChildren(...items.map(p=>new Option((data.unread.includes(p.id)&&p.id!==space?'● ':'')+p.name,p.id)));
      // Only a missing workspace response may move the user out of a
      // project. A lagging list is not proof that the project was archived.
      showSpace();
    }catch(e){if(version===summaryVersion&&!state&&!transient(e))report(e)}
  }
  function article(item){
    const el=document.createElement('article');
    el.className=item.kind;el.dataset.seq=item.seq;
    const label=document.createElement('small'),body=document.createElement('div');
    label.textContent=names[item.kind]+' · '+stamp(item.created);
    if(item.model)label.textContent+=' · '+item.model+' · '+item.reason;
    if(md&&['answer','step'].includes(item.kind)){
      body.className='markdown';
      body.innerHTML=md.render(item.body);
      for(const a of body.querySelectorAll('a')){
        if(!/^https:\/\//i.test(a.getAttribute('href')||''))a.removeAttribute('href');
        else {a.target='_blank';a.rel='noopener noreferrer nofollow'}
      }
    }else{
      body.className='plain';body.textContent=item.body;
    }
    if(item.tools)label.textContent+=' · '+item.tools.split(',').map(k=>labels[k]||k).join(', ');
    if(item.kind==='notice'&&item.tools==='projectChats'&&
       (item.body.startsWith('Zeitlimit erreicht.')||state?.retryChat?.seq===item.seq)){
      el.classList.add('ended');
      label.textContent='Auftrag beendet · '+stamp(item.created)+' · '+labels.projectChats;
      const details=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent='Zeitlimit bei der Antwort · Details';
      details.append(summary,body);el.append(label,details);
    }else el.append(label,body);
    if(item.hasImage){
      const button=document.createElement('button'),id=space;
      button.textContent='Bild anzeigen';
      button.onclick=async()=>{
        button.disabled=true;
        try{
          const data=await request('?space='+id+'&image='+item.seq);
          const img=document.createElement('img');
          img.src=data.image;img.alt='Erzeugtes Bild';
          if(button.isConnected&&space===id)button.replaceWith(img);
        }catch(e){button.disabled=false;if(button.isConnected&&space===id)report(e)}
      };
      el.append(button);
    }
    if(item.places){
      const b=document.createElement('button');
      b.textContent='Karte öffnen';
      b.onclick=()=>openMap(JSON.parse(item.places));
      el.append(b);
    }
    if(item.kind==='answer')outputControls(el,item);
    return el;
  }
  // On compact screens the grant and draft scroll together. Otherwise the
  // outer element uses display:contents and only the timeline scrolls.
  const scrollPane=()=>$('reading').clientHeight?$('reading'):$('scroll');
  matchMedia('(max-height:650px),(max-width:500px)').addEventListener('change',()=>{
    if(!$('permission').hidden&&!$('composer').contains(document.activeElement))showLatest($('permission'));
  });
  // Track the working line only while it is in view. Reflow of a long
  // message after rotation or a keyboard resize can move it by many screens.
  const timelinePane=$('scroll');
  let followWorking=false;
  timelinePane.addEventListener('scroll',()=>{
    if($('working').hidden||!timelinePane.clientHeight)return;
    const work=$('working').getBoundingClientRect(),log=timelinePane.getBoundingClientRect();
    followWorking=work.top>=log.top-1&&work.bottom<=log.bottom+1;
  },{passive:true});
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>{
    if(followWorking&&timelinePane.clientHeight&&!$('working').hidden&&$('permission').hidden)showLatest($('working'));
  }).observe(timelinePane);
  function showLatest(target){
    followWorking=target===$('working')&&!target.hidden;
    const log=scrollPane();
    log.scrollTop=log.scrollHeight;
    if(target&&!target.hidden){
      // Show the beginning of a long answer or grant, inside the agent only.
      const gap=target.getBoundingClientRect().top-log.getBoundingClientRect().top;
      if(gap<10)log.scrollTop+=gap-10;
    }
  }
  function syncTimeline(items){
    // Entries are immutable. Keep loaded images and focused controls in place.
    const timeline=$('timeline');
    let node=timeline.firstElementChild;
    for(const item of items){
      if(node?.dataset.seq===String(item.seq))node=node.nextElementSibling;
      else timeline.insertBefore(article(item),node);
    }
    while(node){const old=node;node=node.nextElementSibling;old.remove()}
  }
  function enable(){
    const busy=writing||!state;
    for(const id of ['overview','settings','memory','stop','deny','check','dismiss','adopt','apply','end','erase'])$(id).disabled=busy;
    $('as-goal').disabled=busy||!!state?.job;
    $('goals').disabled=$('review-goals').disabled=busy;
    $('space').disabled=writing||!!activeInput;
    $('save-memory').disabled=busy||!!state?.job;
    $('save-goal').disabled=$('send-once').disabled=busy||!!state?.job;
    $('send').disabled=busy||!!state?.job||!$('text').value.trim();
    $('dialogue').disabled=busy||!!state?.job||!!$('text').value.trim();
    const locked=state?.control?.private;
    if(locked)for(const id of ['as-goal','check','adopt','dialogue','send','save-goal','send-once'])$(id).disabled=true;
    $('text').disabled=!!locked;
    const textRetry=$('retry-text');
    if(textRetry)textRetry.disabled=locked||busy||!!state?.job;
    const retry=$('retry-chat');
    if(retry)retry.disabled=locked||busy||!!state?.job||effectiveRight('projectChats')==='block';
    document.querySelectorAll('[data-scope]').forEach(b=>b.disabled=busy);
  }
  function showRetry(){
    const last=$('timeline').lastElementChild,text=state.retryText,retry=text||state.retryChat;
    const previous=$('timeline').querySelector('.retry-chat');
    if(previous&&(!retry||previous.parentNode!==last))previous.remove();
    if(!retry||last?.dataset.seq!==String(retry.seq))return;
    let panel=last.querySelector('.retry-chat');
    if(!panel){
      panel=document.createElement('div');panel.className='retry-chat';
      const button=document.createElement('button');
      button.id=text?'retry-text':'retry-chat';button.type='button';button.className='primary';
      button.textContent='Erneut versuchen';
      button.onclick=()=>{
        const action=text?'retryText':'retryChat';
        if(state?.[action]?.seq===retry.seq&&!state.job)void mutate(action,{seq:retry.seq});
      };
      panel.append(document.createElement('span'),button);
      last.append(panel);
    }
    panel.firstChild.textContent=text?
      (text.limit>1?'Schritt '+text.step+' von '+text.limit+' fortsetzen.':'Antwort erneut anfordern.')+' Ohne Werkzeugaufrufe.':
      effectiveRight('projectChats')==='block'?
      '„Projektchats lesen“ ist unter Freigaben gesperrt.':
      'Der neue Versuch verwendet den aktuellen Stand von „'+retry.title+'“.';
  }
  function ack(){
    if(!visible()||!state?.unread||state.rev===seenRev)return;
    seenRev=state.rev;
    void request('',{action:'seen',id:space,rev:seenRev}).then(()=>post('seen')).catch(()=>{seenRev=null});
  }
  function showChatSource(){
    const el=$('chat-source');
    el.hidden=space==='personal'||!state;
    if(el.hidden)return;
    const permission=effectiveRight('projectChats');
    if(permission==='block'){el.textContent=el.title='Projektchat gesperrt';return}
    const chat=parent!==window&&parent.nemoAgentChatInfo?.(window,space);
    const scope=permission==='ask'?'auf Nachfrage':'freigegeben';
    el.textContent=el.title='Projektchat '+scope+' · '+(chat?.title||'Zuletzt synchronisierter Chat');
  }
  function bindAction(name,action){
    const old=$(name),button=old.cloneNode(true);
    old.replaceWith(button);
    button.onclick=()=>{if(button.isConnected&&visible())action()};
  }
  function bindJobActions({id,rev,job,suggestion}){
    // Keep Stop valid across checkpoints of this same job only.
    if(job&&state?.job?.key!==job.key){
      const key=job.key;
      bindAction('stop',()=>{
        if(space===id&&state?.job?.key===key)void mutate('stop',{key});
      });
    }
    if(suggestion&&state?.rev!==rev){
      const current=()=>space===id&&state?.rev===rev&&!!state.suggestion;
      bindAction('dismiss',()=>{if(current())void mutate('dismiss',{},rev)});
      bindAction('adopt',()=>{
        if(!current())return;
        if($('text').value.trim()){report(Error('Speichere oder entferne zuerst deinen Entwurf.'));return}
        $('text').value=state.suggestion;
        $('text').oninput();$('text').focus();
      });
    }
  }
  function bindDecision({id,rev,job:{key,pending}}){
    // A click or keypress can straddle a refresh from another tab. Retire
    // the old buttons so releasing the pointer cannot approve a different tool.
    const old=$('permission').querySelector('.row'),row=old.cloneNode(true);
    const focused=old.contains(document.activeElement);
    old.replaceWith(row);
    for(const button of row.querySelectorAll('button')){
      button.onclick=()=>{
        if(!row.isConnected||!visible()||space!==id||state?.rev!==rev||
           state.job?.key!==key||state.job.pending!==pending)return;
        const scope=button.dataset.scope;
        if(scope)void mutate('approve',{scope,tool:pending},rev);
        else void mutate('deny',{},rev);
      };
    }
    if(focused)$('permission-title').focus({preventScroll:true});
  }
  function grantDetails(job){
    const detail=$('permission-detail');
    detail.textContent=job.chatCheck?
      'Nemo prüft den ausgewählten oder zuletzt synchronisierten Projektchat auf Cloudflare und zeigt Chattitel und erkannte Codedateien an. Diese Prüfung braucht kein KI-Modell. Bei späteren KI-Aufträgen können freigegebene Auszüge an NVIDIA gehen.':
      details[job.pending];
    // Keep service arguments and user-provided titles outside the app's
    // disclosure text. Make directional overrides visible in the preview.
    for(const [label,value] of [['Dauerauftrag',job.goalId&&job.goal],['Angaben zum Aufruf',job.target]]){
      if(!value)continue;
      const box=document.createElement('span'),name=document.createElement('strong'),text=document.createElement('bdi');
      box.className='grant-value';name.textContent=label;
      text.textContent=value.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
        c=>'[U+'+c.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')+']');
      box.append(name,text);detail.append(box);
    }
    if(!job.chatCheck)detail.append((detail.childElementCount?'':'\n')+'Ergebnisse gehen über Cloudflare an NVIDIA.');
    detail.tabIndex=detail.scrollHeight>detail.clientHeight?0:-1;
  }
  function activity(j,sending=false){
    const show=sending||j&&!j.pending&&!j.live&&j.due!=null&&
      !(j.running&&j.due<Date.now()&&!j.canResume)&&!readFailures&&!(retryStep?.count>3);
    const message=!show?'':sending?'Ich sende deine Nachricht.':
      syncingChatRev&&syncingChatRev===state?.rev?'Ich warte auf den Chatabgleich.':j.retrying?'Ich versuche es mit einem anderen Modell.':
      j.continuing?'Ich schreibe weiter.':j.kind==='check'?'Ich prüfe, ob es etwas Neues gibt.':
      j.step&&!j.running&&j.due>Date.now()?'Ich mache gleich mit Schritt '+(j.step+1)+' weiter.':
      j.step?'Ich arbeite weiter.':'Ich bearbeite das.';
    const label=$('working-text');
    if(label.textContent!==message)label.textContent=message;
    $('working').hidden=!show;
    if(!show)followWorking=false;
  }
  function clearSentDraft(text,key,edit){
    readNext=key&&readNext?.draft===text?{job:key}:null;
    if(edits.get(space)===edit&&$('text').value===text){$('text').value='';$('text').oninput()}
  }
  function reconcileSend(data){
    const sent=unconfirmed.get(data.id);
    if(!sent||data.id!==space||data.rev===sent.rev)return;
    unconfirmed.delete(data.id);
    // Two tabs may submit the very same text. Only this receipt proves
    // which request was saved, even after the job finished in the background.
    if(data.sendReceipt?.id!==sent.requestId)return;
    const key=data.job?.key===data.sendReceipt.key?data.job.key:null;
    if(key&&sent.chatRef)pinnedChat={key,id:sent.chatRef.id};
    if($('error').textContent===sent.message)report();
    clearSentDraft(sent.text,key,sent.edit);
  }
  function render(data,force=false){
    if(pinnedChat?.key!==data.job?.key)pinnedChat=null;
    if(retryStep?.rev!==data.rev)retryStep=null;
    connected();
    const log=scrollPane(),near=log.scrollHeight-log.scrollTop-log.clientHeight<110;
    const same=state?.id===data.id,last=entries.at(-1)?.seq;
    if(same&&entries.length&&!data.entries.length&&$('history').open)clearSearch();
    const newGrant=data.job?.pending&&(!same||state.rev!==data.rev||state.job?.key!==data.job.key||state.job?.pending!==data.job.pending);
    if(same&&entries.length&&data.entries.some(e=>e.seq===entries.at(-1)?.seq)){
      entries=[...entries.filter(e=>e.seq<data.entries[0].seq),...data.entries];
      more=more&&data.more;
    }else{
      entries=data.entries;more=data.more;
    }
    if(activeInput&&activeInput.rev!==data.rev)activeInput.abort();
    for(const [key,[name,detail]] of Object.entries(data.catalog)){
      labels[key]=name;details[key]=detail;
    }
    const updateApps=$('apps').open&&state?.rev!==data.rev;
    bindJobActions(data);
    if(data.control?.private)stopVoice();else onSpeechResult(state,data);
    state=data;reconcileSend(data);goalStatus();showChatSource();
    if(requestedDesktop===space&&visible()){
      requestedDesktop=null;
      openDesktop(true);
    }
    if(updateApps){
      showAccounts();
      if(!writing)$('app-note').textContent='Der Stand hat sich geändert. Bitte prüfe die Verbindungen erneut.';
    }
    const j=state.job,k=j?.pending;
    syncTimeline(entries.filter(e=>!(e.kind==='suggestion'&&e===entries.at(-1)&&state.suggestion)));
    showRetry();
    $('older').hidden=!more;
    $('intro').hidden=!!entries.length||!!j;
    $('stop').hidden=!j;
    $('check').hidden=!!j||!!state.suggestion;
    const nextGoal=state.goals.filter(g=>g.status==='active').sort((a,b)=>a.next-b.next)[0];
    $('dot').className=k?'wait':j||state.watch||nextGoal?'on':'';
    const progress=j?.retrying?'Neuer Antwortversuch':j?.continuing?'Fortsetzung der Antwort':j?.goalId?'Ziel · Schritt '+(j.step+1):j?.planning?'Werkzeugwahl':j?.kind==='check'?'Prüfung':j?.stage==='tools'?'Werkzeugabruf':j?.limit===1?'Antwort':'Schritt '+(j?.step+1)+' von '+j?.limit;
    $('status').textContent=k?'Freigabe erforderlich':j?.live?'Wartet auf '+labels[j.live]:j?progress+(j.running?' läuft …':' eingeplant'):
      state.suggestion?'Ein Vorschlag wartet':nextGoal&&(!state.watch||nextGoal.next<state.nextCheck)?
      'Nächster Ziellauf · '+stamp(nextGoal.next):state.watch?'Nächste Prüfung · '+stamp(state.nextCheck):'Bereit · Hintergrundprüfungen aus';
    if(data.control?.private)$('status').textContent='Modellsperre aktiv';
    if($('cards').open)showCards();
    if($('summary').open)renderOverview();
    activity(j);
    $('job').hidden=!j||!!k;
    $('job').textContent=j?.live?labels[j.live]+' · '+(j.claimed&&!activeInput?
      'Schon in einem Tab begonnen. Wenn dieser geschlossen wurde, stoppe den Auftrag und sende ihn erneut.':
      'Lass den Agenten für diesen Schritt geöffnet.'):
      j?[j.next||progress,j.tools.map(t=>labels[t]).join(', '),j.stage==='tools'?'':j.plannedModel,'Du kannst den Tab schließen.'].filter(Boolean).join(' · '):'';
    $('permission').hidden=!k;
    if(k){
      $('permission-title').textContent=labels[k]+' freigeben?';
      grantDetails(j);
      if(newGrant){$('permission-detail').scrollTop=0;bindDecision(data)}
    }
    $('proposal').hidden=!state.suggestion;
    $('suggestion-text').textContent=state.suggestion;
    const proposal=entries.at(-1);
    $('suggestion-model').textContent=proposal?.kind==='suggestion'&&proposal.model?proposal.model+' · '+proposal.reason:'';
    enable();
    if(!$('intro').hidden)scrollPane().scrollTop=0;
    else if(newGrant||force||!same||near){
      const latest=proposal?.seq!==last&&['answer','step','notice'].includes(proposal?.kind);
      showLatest(k?$('permission'):state.suggestion?$('proposal'):latest?$('timeline').lastElementChild:!$('working').hidden?$('working'):$('job'));
    }
    ack();
  }
  function transient(e){
    return e.status>=500||[0,408,429].includes(e.status);
  }
  function connected(){
    readFailures=nextRead=0;
    $('connection').textContent=retryStep?
      (retryStep.count<=3?'Verbindung unterbrochen. Nemo prüft den letzten Schritt erneut.':
        'Nemo wartet auf den Server. Dein Auftrag bleibt gespeichert.'):'';
  }
  function invalidateRead(){
    generation++;
    busyRead?.abort();busyRead=null;
  }
  async function refresh(){
    if(busyRead||writing||!visible())return;
    const read=busyRead=new AbortController(),gen=generation;
    try{
      const newDay=state?.usage&&state.usage.day!==new Date().toISOString().slice(0,10);
      const data=await request('?space='+space+'&rev='+(newDay||requestedDesktop===space?'':state?.rev||''),undefined,read.signal);
      if(gen!==generation)return;
      if(!data.unchanged&&data.id!==space)throw Error('Der Arbeitsbereich stimmt nicht überein. Bitte öffne ihn erneut.');
      if(!data.unchanged)render(data,!!newDay);
      else {connected();activity(state?.job);ack()}
      if(state)void kick(state);
      lastPoll=Date.now();
    }catch(e){
      if(gen===generation){
        nextRead=Date.now()+Math.min(30000,2000*2**Math.min(readFailures++,4));
        activity(state?.job);
        if(transient(e))$('connection').textContent='Verbindung unterbrochen. Nemo ruft den aktuellen Stand automatisch ab.';
        else {
          if(e.status===404&&space!=='personal')changeSpace('personal');
          report(e);
        }
      }
    }finally{
      if(busyRead===read)busyRead=null;
    }
  }
  // Drive each due step, including continuations, while visible. The server
  // checks the deadline and revision again if cron or another tab gets there first.
  async function kick(data){
    const j=data.job;
    if(!j||j.pending||writing||activeInput||!visible()||state?.rev!==data.rev||startedRev===data.rev)return;
    if(j.running&&(!j.canResume||j.due>Date.now()))return;
    if(j.live){
      if(!j.claimed&&!document.querySelector('dialog[open]'))return handleInput(data);
      return;
    }
    if(j.due===null||j.step&&!j.continuing&&j.due>Date.now())return;
    if(retryStep?.rev===data.rev&&(retryStep.count>3||Date.now()<retryStep.after))return;
    startedRev=data.rev;
    // Pin the selection on submit. Only an approved source read needs to
    // wait for the local chat to sync. D1 still checks project, id and ts.
    if(j.stage==='tools'&&j.tools.includes('projectChats')&&j.key===pinnedChat?.key&&parent!==window){
      const chat=parent.nemoAgentChatInfo?.(window,space);
      if(chat?.unsynced&&chat.id===pinnedChat.id){
        syncingChatRev=data.rev;activity(j);
        let timer;
        try{
          await Promise.race([parent.nemoAgentChatRef(window,space),
            new Promise(resolve=>{timer=setTimeout(resolve,10000)})]);
        }catch{
          // The server rejects stale or missing sources. Never send local text.
        }finally{
          clearTimeout(timer);
          if(syncingChatRev===data.rev){syncingChatRev=null;activity(state?.job)}
        }
        if(state?.rev!==data.rev||startedRev!==data.rev||space!==data.id)return;
        if(!visible()||writing){startedRev=null;return}
      }
    }
    let delivered=false;
    try{
      const answer=await request('',{action:'advance',id:data.id,rev:data.rev,inline:true});
      // Discard stale responses after a stop, account change or a concurrent
      // refresh. Lost responses still use the ordinary revision recovery.
      if(answer.id===data.id&&answer.rev&&answer.rev!==data.rev&&space===data.id&&
        state?.rev===data.rev&&!writing&&startedRev===data.rev&&Array.isArray(answer.entries)){
        invalidateRead();render(answer);lastPoll=Date.now();delivered=true;
        // The new revision still passes the normal grant, due and visibility checks.
        if(answer.job)void kick(answer);
      }
    }
    catch(e){
      if(space!==data.id||state?.rev!==data.rev||startedRev!==data.rev)return;
      if(transient(e)){
        // Only retry a checkpoint after a fresh server read of the same
        // revision. Never replay a send, approval or interactive input.
        startedRev=null;
        const count=(retryStep?.count||0)+1;
        retryStep={rev:data.rev,count,after:Date.now()+2000*2**(count-1)};
        connected();activity(state?.job);
      }else if(e.status!==409)report(e);
    }
    finally{if(!delivered)void refresh()}
  }
  async function handleInput({job:j,id,rev}){
    if(!['folder','mapView'].includes(j.live)&&(parent===window||!parent.nemoAgentInput)){
      report(Error('Öffne den KI-Agenten über die Seitenleiste von Nemo Chat, um fortzufahren.'));return;
    }
    const controller=activeInput=new AbortController(),signal=controller.signal;
    controller.rev=rev;
    const job={key:j.key,tool:j.live};
    invalidateRead();writing=true;enable();
    try{
      const claim=await request('',{action:'claim',id,rev,...job});
      controller.rev=state.rev=claim.rev;
      j.claimed=true;
      writing=false;enable();
      const value=j.live==='mapView'?await openMap(claim.action.args.points,claim.action.args.action,signal):
        j.live==='folder'?await pickLocal(signal):
        await parent.nemoAgentInput(window,j.goal,claim.action,signal,id,claim.rev);
      if(signal.aborted||state.rev!==claim.rev)return;
      if(value)await mutate('input',{...job,data:String(value).slice(0,16000)},claim.rev);
      else await mutate('stop',job,claim.rev);
    }catch(e){
      if(!signal.aborted&&e.status!==409){
        writing=false;
        if(j.claimed)await mutate('stop',job,controller.rev);
        report(e);
      }
    }finally{
      activeInput=null;writing=false;enable();void refresh();
    }
  }
  function lockEditor(form,action){
    if(!['options','notebook','editor','control','record'].includes(form))return;
    const dialog=$(form);
    // Saving closes the dialog on success. Never let edits made after
    // submission appear to have been saved along with the submitted values.
    const fields=[...dialog.querySelectorAll('input:enabled,textarea:enabled,select:enabled,button:enabled:not([data-close])')];
    const submit=$({card:'save-card',forget:'forget-card',control:'save-control',settings:'apply',end:'end',memory:'save-memory',goalCreate:'save-goal',send:'send-once'}[action]);
    const label=submit.textContent;
    const cancel=[...dialog.querySelectorAll('[data-close]')].find(button=>button.textContent==='Abbrechen');
    for(const field of fields)field.disabled=true;
    dialog.setAttribute('aria-busy','true');
    submit.textContent=action==='send'?'Wird gesendet …':action==='end'?'Wird beendet …':'Wird gespeichert …';
    if(cancel)cancel.textContent='Schließen';
    return ()=>{
      for(const field of fields)field.disabled=false;
      dialog.removeAttribute('aria-busy');
      submit.textContent=label;
      if(cancel)cancel.textContent='Abbrechen';
    };
  }
  async function mutate(action,extra={},rev=state?.rev){
    if(writing||!state)return false;
    if(state.control?.private&&['send','retryChat','retryText','goalCreate','check'].includes(action))return false;
    const form=action==='send'&&$('editor').open?'editor':{
      card:'record',forget:'record',control:'control',memory:'notebook',settings:'options',end:'options',goalCreate:'editor',goalChange:'routine',
      clear:'confirm',connect:'apps',disconnect:'apps'
    }[action];
    const feedback=form&&$(form).querySelector('.error');
    if(feedback)feedback.textContent='';
    const unlock=lockEditor(form,action);
    writing=true;invalidateRead();enable();report();
    let data;
    const edit=edits.get(space);
    const sending=['send','retryText','retryChat'].includes(action)&&!state.job&&!document.querySelector('dialog[open]');
    if(sending){activity(null,true);showLatest($('working'))}
    try{
      const automatic=action==='send'&&extra.tool==='auto'&&!quickText(extra.text);
      if((automatic||action==='retryChat')&&space!=='personal'&&effectiveRight('projectChats')!=='block'&&parent!==window){
        const chat=parent.nemoAgentChatInfo?.(window,space);
        if(chat&&(automatic||chat.title===state.retryChat.title))extra.chatRef={id:chat.id,ts:chat.ts};
      }
      data=await request('',{action,id:space,rev,...extra});
      if(extra.chatRef&&data.job)pinnedChat={key:data.job.key,id:extra.chatRef.id};
      render(data,true);
    }catch(e){
      if(action==='send'&&extra.requestId&&transient(e)){
        const detail=e.status?' (HTTP '+e.status+')':'';
        const message='Senden noch nicht bestätigt'+detail+'. Prüfe den Verlauf vor einem neuen Versuch.';
        unconfirmed.set(space,{...extra,rev,message,edit});
        report({message});
      }else if(feedback&&$(form).open){
        // Keep local edits, but never silently rebase a stale submission onto
        // a newer revision (including a lost response after a successful save).
        feedback.textContent=e.status===409?
          'Der Stand hat sich geändert. Kopiere bei Bedarf deinen Entwurf und öffne den Dialog erneut.':e.message;
        feedback.scrollIntoView({block:'nearest'});
      }else report(e);
    }finally{if(sending&&!data)activity(state?.job);unlock?.();writing=false;enable()}
    if(data){void kick(data);post('seen')}
    else void refresh();
    return !!data;
  }
  function changeSpace(id){
    if(writing||space===id)return;
    invalidateRead();
    activeInput?.abort();
    stopVoice();$('presence').hidden=true;
    drafts.set(space,$('text').value);
    space=id;state=null;entries=[];lastPoll=0;retryStep=null;startedRev=null;
    pinnedChat=syncingChatRev=null;
    connected();showSpace();showChatSource();
    for(const d of document.querySelectorAll('dialog[open]'))d.close();
    $('text').value=drafts.get(id)||'';$('text').oninput();report();
    $('timeline').replaceChildren();
    for(const el of ['intro','older','working','job','permission','proposal','stop'])$(el).hidden=true;
    $('status').textContent='Verbinde …';enable();
    void refresh();void spaces();
  }
  $('older').onclick=async()=>{
    const gen=generation,log=scrollPane(),before=entries[0].seq;
    $('older').disabled=true;
    try{
      const page=await request('?space='+space+'&before='+before);
      if(gen!==generation||before!==entries[0]?.seq)return;
      const previous=log.scrollHeight,pos=log.scrollTop;
      entries.unshift(...page.entries);more=page.more;
      $('timeline').prepend(...page.entries.map(article));$('older').hidden=!more;
      log.scrollTop=pos+log.scrollHeight-previous;
    }catch(e){if(gen===generation)report(e)}
    finally{$('older').disabled=false}
  };
  $('space').onchange=()=>changeSpace($('space').value);
  $('menu').hidden=parent===window;
  $('menu').onclick=()=>post('menu');
  $('back').onclick=()=>{if(parent===window)location.href='/';else post('back')};
  document.addEventListener('pointerdown',()=>post('touch'));
  // Browsers silently truncate pasted text at maxlength. A partial URL or
  // code block can change the request, so preserve the entire draft instead.
  function pasteFeedback(field){
    if(field===$('text'))return $('error');
    if(field===$('query'))return $('search-status');
    return field.closest?.('dialog')?.querySelector('.error');
  }
  document.addEventListener('paste',event=>{
    const field=event.target;
    if(!field.matches?.('textarea[maxlength],input[type=text][maxlength]')||event.defaultPrevented||!event.clipboardData)return;
    const feedback=pasteFeedback(field);
    if(!feedback)return;
    const text=event.clipboardData.getData('text/plain').replace(/\r\n?|\n/g,field.tagName==='TEXTAREA'?'\n':'');
    const remaining=Math.max(0,field.maxLength-field.value.length+field.selectionEnd-field.selectionStart);
    if(text.length<=remaining)return;
    event.preventDefault();
    feedback.dataset.pasteError=feedback.textContent='Text nicht eingefügt. Noch Platz für '+remaining.toLocaleString('de-DE')+' Zeichen.';
    feedback.scrollIntoView({block:'nearest'});
  });
  document.addEventListener('input',event=>{
    const feedback=pasteFeedback(event.target);
    if(!feedback?.dataset.pasteError)return;
    if(feedback.textContent===feedback.dataset.pasteError)feedback.textContent='';
    delete feedback.dataset.pasteError;
  });
  $('text').oninput=()=>{enable();$('text').style.height='auto';$('text').style.height=$('text').scrollHeight+'px'};
  $('text').addEventListener('input',()=>edits.set(space,(edits.get(space)||0)+1));
  $('text').onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();$('send').click()}
  };
  $('send').onclick=async()=>{
    const text=$('text').value,edit=edits.get(space);
    if(scheduleHint(text).cadence&&/^(?:bitte\s+)?(?:prüfe?|kontrolliere?|erstelle?|beobachte|melde|informiere|suche|überwache|berichte|erinnere|arbeite|recherchiere)\s/i.test(text.trim())){
      editGoal();
      return;
    }
    if(await mutate('send',{text,tool:'auto',requestId:crypto.randomUUID?.()}))clearSentDraft(text,state.job?.key,edit);
  };
  $('example').onclick=()=>{
    $('text').value||='Erarbeite einen konkreten Plan, prüfe die offenen Fragen und erstelle einen ersten Entwurf für ';
    $('text').oninput();$('text').focus();
  };
  $('check').onclick=()=>mutate('check');
  for(const btn of document.querySelectorAll('[data-close]'))btn.onclick=()=>btn.closest('dialog').close();
  $('settings').onclick=()=>{
    dialogRev=state.rev;
    $('options-error').textContent='';
    $('interval').value=String(state.watch);
    $('interval').disabled=!!state.control?.private||state.control?.level===0;
    $('last-check').textContent=state.lastCheck?'Zuletzt geprüft · '+stamp(state.lastCheck):'Noch keine Prüfung abgeschlossen.';
    $('apply').textContent=state.job?'Auftrag stoppen und speichern':'Speichern';
    const option=$('space').selectedOptions[0];
    $('options-scope').textContent=$('options-scope').title=option?.value===space?option.text:space==='personal'?'Persönlich':'Projekt · '+space.slice(-8);
    $('rights').replaceChildren();
    const groups=[
      ['Projekt und Gedächtnis',['project','projectChats','memory','files','folder']],
      ['Recherche und Karten',['search','wiki','price','weather','traffic','map','mapView','learn','deepwiki','cloudflare']],
      ['Browser und Werkzeuge',['browser','cloud','computer','coding','python','ssh','team','image']],
      ['Verbundene Dienste',['github','gmail','calendar','drive']],
      ['Hintergrundaufträge',Object.keys(labels).filter(k=>k.endsWith('Watch'))],
      ['Weitere Freigaben',Object.keys(labels)]
    ];
    const remaining=new Set(Object.keys(state.catalog));
    if(space==='personal'){remaining.delete('project');remaining.delete('projectChats')}
    for(const [title,keys] of groups){
      const section=document.createElement('section'),heading=document.createElement('h3');
      heading.textContent=title;section.append(heading);
      for(const k of keys){
        if(!remaining.delete(k))continue;
        const row=document.createElement('div'),label=document.createElement('label'),select=document.createElement('select'),help=document.createElement('small');
        row.className='right-row';select.id='right-'+k;
        label.htmlFor=select.id;label.textContent=labels[k];
        help.id=select.id+'-help';help.textContent=details[k];select.setAttribute('aria-describedby',help.id);
        for(const [v,text] of Object.entries({ask:'Nachfragen',agent:'Für Agenten',always:'Immer',block:'Sperren'}))select.add(new Option(text,v));
        select.value=state.permissions[k];
        if(state.control?.services&&!state.control.services.includes(k)){
          help.textContent='In der Steuerung gesperrt. '+help.textContent;
          for(const option of select.options)if(['always','agent'].includes(option.value))option.disabled=true;
        }
        select.onchange=()=>{select.dataset.mode=select.value};select.onchange();
        row.append(label,help,select);section.append(row);
      }
      if(section.children.length>1)$('rights').append(section);
    }
    $('options').showModal();
    $('options-body').scrollTop=0;
  };
  $('monitor').onclick=()=>{$('settings').click();$('interval').focus()};
  $('apply').onclick=async()=>{
    const permissions={...state.permissions};
    for(const k of Object.keys(labels))if($('right-'+k))permissions[k]=$('right-'+k).value;
    if(await mutate('settings',{watch:Number($('interval').value),permissions},dialogRev)){$('options').close()}
  };
  $('end').onclick=async()=>{if(await mutate('end',{},dialogRev)){$('options').close()}};
  $('clear').onclick=()=>{
    $('confirm-error').textContent='';
    $('confirm-scope').textContent=$('options-scope').textContent;
    $('options').close();$('confirm').showModal();
  };
  $('erase').onclick=async()=>{
    if(await mutate('clear',{},dialogRev)){
      drafts.delete(space);$('text').value='';$('confirm').close();enable();
    }
  };
  $('memory').onclick=()=>{
    dialogRev=state.rev;
    $('notebook-error').textContent='';
    $('pinned').value=state.pinned;$('notes').value=state.notes;$('remember').checked=state.remember;
    $('save-memory').textContent=state.job?'Bearbeiten nach Abschluss':'Speichern';
    $('notebook').showModal();
  };
  $('save-memory').onclick=async()=>{
    if(await mutate('memory',{pinned:$('pinned').value,notes:$('notes').value,remember:$('remember').checked},dialogRev))$('notebook').close();
  };

  let searchBefore,searchId=0;
  function clearSearch(){
    searchId++;
    $('found').replaceChildren();$('more-results').hidden=true;
    $('search-status').textContent='';
    $('find').disabled=!$('query').value.trim();
  }
  $('archive').onclick=()=>{
    $('query').value='';clearSearch();
    $('history').showModal();$('query').focus();
  };
  $('history').onclose=()=>{
    if(!$('history').open){$('query').value='';clearSearch()}
  };
  async function find(append){
    const query=$('query').value.trim(),id=space;
    if(!query||$('find').disabled||!state)return;
    const attempt=++searchId,current=()=>searchId===attempt&&space===id&&$('history').open;
    if(!append){searchBefore=Number.MAX_SAFE_INTEGER;$('found').replaceChildren()}
    $('find').disabled=$('more-results').hidden=true;
    $('search-status').textContent='Suche läuft …';
    try{
      const data=await request('',{action:'find',query,id,rev:state.rev,before:searchBefore});
      if(!current())return;
      $('found').append(...data.entries.map(article));
      if(data.entries.length)searchBefore=data.entries.at(-1).seq;
      const count=$('found').childElementCount;
      $('search-status').textContent=count?count+' Treffer'+(data.more?' geladen':''):'Keine Treffer in diesem Bereich.';
      $('more-results').hidden=!data.more;
    }catch(e){
      if(!current())return;
      $('search-status').textContent=e.message;
      $('more-results').hidden=!append;
    }finally{if(current())$('find').disabled=false}
  }
  $('query').oninput=clearSearch;
  $('query').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)void find(false)};
  $('find').onclick=()=>find(false);
  $('more-results').onclick=()=>find(true);
  function clearPreview(){
    pickerVersion++;preview=null;
    $('file-status').textContent='';$('file-info').textContent='';$('excerpt').textContent='';
    $('excerpt').hidden=$('attach').hidden=true;
  }
  function resetPicker(){
    clearPreview();handles=[];$('files').replaceChildren();$('files').hidden=true;
    // A native picker may finish after a switch or cancellation. Retire its input too.
    const input=$('file');
    input.value='';input.replaceWith(input.cloneNode(false));
  }
  const currentPick=version=>$('local').open&&version===pickerVersion;
  function pickLocal(signal){
    return new Promise(resolve=>{
      let value;
      const close=()=>$('local').close();
      signal.addEventListener('abort',close,{once:true});
      $('pick-folder').hidden=!window.showDirectoryPicker;
      $('attach').onclick=()=>{
        if(signal.aborted||!preview||!$('local').open)return;
        value=preview.text;close();
      };
      $('local').onclose=()=>{
        signal.removeEventListener('abort',close);
        resetPicker();$('attach').onclick=null;
        resolve(signal.aborted?undefined:value);
      };
      $('local').showModal();
    });
  }
  const supported=name=>!/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/u.test(name)&&/^[^.\x00-\x1f][^\x00-\x1f]{0,148}\.(txt|md|csv|tsv|json|log)$/i.test(name)&&
    !/(passw|secret|token|credential|private.?key|\.env|api.?key)/i.test(name);
  async function loadFile(getFile){
    clearPreview();
    const version=pickerVersion;
    try{
      const file=await getFile();
      if(!currentPick(version))return;
      if(!supported(file.name)||file.size>256000)throw Error();
      const raw=await file.text();
      if(!currentPick(version))return;
      const text=raw.slice(0,8000).replace(/[\ud800-\udbff]$/,'');
      if(!text.trim()||raw.includes('\0'))throw Error();
      $('file-info').textContent=text.length<raw.length?'Vorschau gekürzt. Nur der sichtbare Auszug wird gesendet.':'';
      preview={name:file.name,text:file.name+'\n'+text};
      $('excerpt').textContent=preview.text;$('excerpt').hidden=$('attach').hidden=false;
    }catch{if(currentPick(version))$('file-status').textContent='Wähle eine unkritische Textdatei bis 256 KB (.txt, .md, .csv, .tsv, .log, .json).'}
  }
  $('pick-file').onclick=()=>{resetPicker();$('file').click()};
  $('picker').addEventListener('change',event=>{
    if(event.target!==$('file')||!$('local').open)return;
    const file=event.target.files[0];
    if(file)void loadFile(()=>file);
  });
  $('pick-folder').onclick=async()=>{
    resetPicker();
    const version=pickerVersion;
    try{
      const dir=await window.showDirectoryPicker({mode:'read'});
      if(!currentPick(version))return;
      const list=[];
      let count=0;
      for await(const h of dir.values()){
        if(!currentPick(version)||++count>300||list.length>=80)break;
        if(h.kind==='file'&&supported(h.name))list.push(h);
      }
      if(!currentPick(version))return;
      handles=list;
      $('files').replaceChildren(new Option('Datei auswählen …',''),...list.map((h,i)=>new Option(h.name,String(i))));
      $('files').hidden=!list.length;
      if(!list.length)$('file-status').textContent='Keine geeigneten Textdateien gefunden.';
    }catch(e){if(currentPick(version)&&e.name!=='AbortError')$('file-status').textContent='Ordner nicht verfügbar. Wähle eine einzelne Datei.'}
  };
  $('files').onchange=()=>{
    const handle=handles[$('files').value];
    if(handle)void loadFile(()=>handle.getFile());else clearPreview();
  };
  function openMap(points,action,signal){
    if(!points.length)return 'Noch keine Karte in diesem Agentenbereich.';
    if($('map').open)return 'Eine Karte ist bereits geöffnet.';
    const frame=document.createElement('iframe'),dialog=$('map');
    $('map-error').textContent='';
    frame.title='Karte';
    frame.src='/place-map/#'+encodeURIComponent(JSON.stringify(points));
    const result=new Promise(resolve=>{
      const close=()=>dialog.close();
      signal?.addEventListener('abort',close,{once:true});
      const timer=setTimeout(()=>resolve('Karte konnte nicht geladen werden.'),15000);
      dialog.addEventListener('close',()=>{
        frame.remove();signal?.removeEventListener('abort',close);clearTimeout(timer);resolve('Karte geschlossen.');
      },{once:true});
      frame.onload=()=>{
        signal?.removeEventListener('abort',close);clearTimeout(timer);
        const ok=!action||frame.contentWindow?.nemoMapControl?.(action);
        resolve(ok?'Karte geöffnet · '+(action||'Übersicht'):'Ansicht nicht verfügbar.');
      };
    });
    dialog.append(frame);dialog.showModal();
    return result;
  }
  window.addEventListener('message',e=>{
    const frame=$('map').querySelector('iframe');
    if(e.origin!==location.origin||!$('map').open||!frame||frame.contentWindow!==e.source||!visible())return;
    if(e.data?.type==='nemo-map-close')$('map').close();
    if(['nemo-map-path','nemo-map-point'].includes(e.data?.type)){
      const result=e.data.measurement;
      if(typeof result!=='string'||!result.trim()){
        $('map-error').textContent='Messung nicht verfügbar. Öffne die Karte erneut.';
        return;
      }
      const draft=[$('text').value,result].filter(Boolean).join('\n\n');
      if(draft.length>$('text').maxLength){
        $('map-error').textContent='Die Messung passt nicht mehr in deinen Entwurf. Kürze den Entwurf oder entferne Wegpunkte.';
        return;
      }
      $('text').value=draft;
      $('text').oninput();$('map').close();
    }
  });
  /* GOAL CONTROLS */
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==parent)return;
    if(e.data==='agent-hidden'){requestedDesktop=null;stopVoice();$('apps').close();$('desktop').close();return}
    if(validSpace(e.data?.agentSpace)){
      if(e.data.sshDesktop===true&&!writing){requestedDesktop=e.data.agentSpace;invalidateRead()}
      changeSpace(e.data.agentSpace);
    }
    else if(e.data!=='agent-refresh')return;
    showChatSource();void spaces();void refresh();
  });
  document.addEventListener('visibilitychange',()=>{if(visible()){void spaces();void refresh()}});
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||e.isComposing||e.repeat||
       e.target?.matches?.('input,textarea,select,[contenteditable=true]'))return;
    if(!document.querySelector('dialog[open]')&&state?.job?.pending)$('deny').click();
  });
  window.addEventListener('online',()=>{if(visible())void refresh()});
  setInterval(()=>{if(visible()&&Date.now()>=nextRead&&Date.now()-lastPoll>(state?.job?2500:25000))void refresh()},1000);
  setInterval(()=>{if(visible())void spaces()},60000);
  enable();showSpace();void spaces();void refresh();
})();
