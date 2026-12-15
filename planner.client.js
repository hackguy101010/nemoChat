// The Worker bundles the shared, static template with this module.
let markdownReady;
function loadMarkdown(){
  if(window.markdownit)return Promise.resolve();
  return markdownReady??=new Promise(resolve=>{
    const script=document.createElement('script');
    script.src='/assets/task-markdown.js';
    script.onload=resolve;
    script.onerror=()=>{markdownReady=null;script.remove();resolve()};
    document.head.append(script);
  });
}

export function mountPlanner(host,linkParams,{close,changed,preset}={}){
const root=host.shadowRoot||host.attachShadow({mode:'open'});
const lifecycle=new AbortController();
const embedded=Boolean(close);
root.innerHTML=plannerMarkup;
const sheet=document.querySelector('link[href*="/katex.min.css"]');
if(sheet)root.prepend(sheet.cloneNode());
const $=id=>root.getElementById(id);
$('planner').classList.toggle('embedded',embedded);
$('close-planner').hidden=!embedded;
$('chat-nav').hidden=embedded;
let dirty=false,pendingWrites=0;
function ask(title,message,label){
  const dialog=$('question');
  if(dialog.open)return Promise.resolve(false);
  $('question-title').textContent=title;
  $('question-text').textContent=message;
  $('accept').textContent=label;
  dialog.returnValue='';
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>resolve(dialog.returnValue==='accept'),{once:true});
    dialog.showModal();
  });
}
function canDiscard(){
  return !dirty||ask('Entwurf verwerfen?','Deine Änderungen am Zeitplan wurden noch nicht gespeichert.','Verwerfen');
}
async function requestClose(){
  if(writing||pendingWrites||$('question').open)return;
  if(await canDiscard())close?.();
}
$('close-planner').onclick=requestClose;
$('editor').addEventListener('input',()=>{dirty=true});
const resetUrl=()=>{if(!embedded)history.replaceState(null,'',plannerUrl)};
const week=[1,2,3,4,5,6,7], dayNames=['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'];
const browserZone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
let draft=null,recognition=null,writing=false,loadVersion=0;

function status(text='',error=false){
  $('status').textContent=text;
  $('status').classList.toggle('error',error);
  if(text&&error)$('status').scrollIntoView({block:'nearest'});
}
function config(){
  try{return JSON.parse(localStorage.getItem('nc.cfg'))||{}}catch{return {}}
}
async function request(path,method='GET',body,signal){
  const mutating=['PUT','PATCH','DELETE'].includes(method);
  if(mutating){pendingWrites++;$('close-planner').disabled=true}
  try{return await loadData(path,method,body,signal)}
  finally{
    if(mutating){
      pendingWrites--;
      $('close-planner').disabled=writing||pendingWrites>0;
    }
  }
}
async function loadData(path,method,body,signal){
  signal=signal?AbortSignal.any([signal,lifecycle.signal]):lifecycle.signal;
  const r=await nemoFetch(path,{method,signal,cache:'no-store',
    headers:{...(body?{'content-type':'application/json'}:{})},
    body:body?JSON.stringify(body):undefined});
  const data=await r.json().catch(()=>({}));
  if(!r.ok){
    const message=r.status===401?'Melde dich erneut bei Nemo an.':data.error?.message||data.error||'Anfrage fehlgeschlagen.';
    throw Object.assign(new Error(String(message)),{status:r.status});
  }
  return data;
}
function setupPushControls(){
  const button=$('push-toggle'),label=$('push-status');
  const denied=()=>Notification.permission==='denied';
  const blocked='Im Browser blockiert. Du kannst Mitteilungen in den Website-Einstellungen erlauben.';
  let registration, subscription, publicKey, action='retry', busy=false;
  function show(next,text,caption){
    action=next;label.textContent=text;button.textContent=caption;
    button.disabled=next==='blocked';button.hidden=next==='unavailable';
  }
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){
    const appleMobile=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
    show('unavailable',appleMobile?'Füge Nemo zum Home-Bildschirm hinzu und öffne die App von dort, um Mitteilungen einzuschalten.':
      'Dieser Browser bietet für Nemo keine Push-Benachrichtigungen an.','');return;
  }
  async function inspect(){
    await navigator.serviceWorker.register('/sw.js');
    registration=await navigator.serviceWorker.ready;
    subscription=await registration.pushManager.getSubscription();
    const settings=await request('/api/task-push','POST',{endpoint:subscription?.endpoint||null});
    publicKey=Uint8Array.from(atob(settings.publicKey.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
    const key=subscription?.options?.applicationServerKey;
    if(key&&(key.byteLength!==publicKey.length||!new Uint8Array(key).every((v,i)=>v===publicKey[i]))){
      show('replace','Die Geräteanmeldung muss erneuert werden.','Anmeldung erneuern');return;
    }
    if(settings.active){show('disable',denied()?blocked:'Auf diesem Gerät für fertige Aufgaben eingeschaltet.','Ausschalten');return;}
    if(denied()){show('blocked',blocked,'Blockiert');return;}
    show('enable','Auf diesem Gerät ausgeschaltet.','Einschalten');
  }
  async function update(change){
    if(busy)return;
    busy=true;button.disabled=true;
    try{
      if(change && action==='enable'){
        // Keep subscribe inside the click gesture; registration and key are already available.
        subscription=subscription||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
        const data=subscription.toJSON();
        data.publicKey=btoa(String.fromCharCode(...publicKey)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
        await request('/api/task-push','PUT',data);
      }else if(change && (action==='disable'||action==='replace') && subscription){
        const status=await request('/api/task-push','DELETE',{endpoint:subscription.endpoint});
        if(!status?.keep||action==='replace')await subscription.unsubscribe();
      }
      await inspect();
    }catch(error){
      if(denied()){show('blocked',blocked,'Blockiert');}
      else{
        const reason=error.name==='NotAllowedError'?'Die Benachrichtigungsfreigabe wurde nicht erteilt.':error.message;
        show('retry',reason,'Erneut prüfen');
      }
    }finally{busy=false;}
  }
  button.onclick=()=>update(true);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update(false)},{signal:lifecycle.signal});
  update(false);
}

function dayLabel(days){
  if(days.length===7)return 'Täglich';
  if(days.join(',')==='1,2,3,4,5')return 'Montag bis Freitag';
  return days.map(d=>dayNames[d-1].slice(0,2)).join(', ');
}
function scheduleLabel(days,time,zone){
  if(!days.length||!time||!zone)return '';
  return dayLabel(days)+' · '+time+' Uhr · '+zone;
}
function selectedDays(){
  return [...$('days').querySelectorAll('input:checked')].map(el=>Number(el.value));
}
for(const day of week){
  const label=document.createElement('label'),box=document.createElement('input');
  box.type='checkbox';box.value=String(day);box.setAttribute('aria-label',dayNames[day-1]);
  label.append(box,dayNames[day-1].slice(0,2));$('days').append(label);
}
const zones=typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):[];
for(const name of new Set([browserZone,'UTC','Europe/Berlin',...zones])){
  const option=document.createElement('option');option.value=name;$('zones').append(option);
}
let historyPlan=null, historyVersion=0, olderBefore=null, linkedRun=null, refreshTimer;
const projectId=linkParams.get('project'),plannerUrl='/aufgaben'+(projectId!==null?'?'+new URLSearchParams({project:projectId}):'');
let contextProjects=[];
let startNew=linkParams.get('new')==='1';
if(projectId!==null){
  $('new-plan').disabled=true;
  $('chat-link').href='/?'+new URLSearchParams({project:projectId});$('chat-link').textContent='‹ Projektübersicht';
}
let requestedPlan=linkParams.get('plan');
const requestedRun=Number(linkParams.get('run'));
function runTime(at,zone){
  return new Intl.DateTimeFormat('de-DE',{timeZone:zone,dateStyle:'medium',timeStyle:'short'}).format(at);
}
const contextSource=plan=>plan.contextSource??plan.projectId??'none';
function contextLabel(plan){
  const source=contextSource(plan);
  if(source==='none')return '';
  if(source==='all')return ' · Zugriff auf alle Chats';
  const name=contextProjects.find(p=>p.id===source)?.name;
  return ' · Quelle '+(name||'nicht mehr verfügbar');
}
function updateContext(){
  const allowed=$('use-context').checked,select=$('context-source');
  $('context-fields').hidden=!allowed;
  select.required=allowed;
  select.disabled=!allowed;
  const project=contextProjects.find(p=>p.id===select.value);
  const scope=select.value==='all'
    ?'Nemo durchsucht alle synchronisierten Chats einschließlich Projektchats nach passenden Textstellen. Projektdateien bleiben außen vor.'
    :project?'Nemo nutzt die Fakten und Dateiauszüge dieses Projekts. '+(project.shareHistory
      ?'Auch synchronisierte Projektchats sind freigegeben.'
      :'Für Chattexte aktiviere im Projekt „Auszüge aus anderen Projektchats mitverwenden“.')
    :'Wähle ein Projekt oder alle Chats.';
  $('context-help').textContent=!allowed?'Diese Aufgabe hat keinen Zugriff auf Projekte oder Chats.':
    scope+(select.value?' Bei jedem KI-Lauf gehen ausgewählte Inhalte über Cloudflare an NVIDIA, auch für aktivierte Subagenten.':'');
}
function setContext(source,preferred){
  const select=$('context-source');
  select.replaceChildren(new Option('Quelle auswählen …',''));
  if(contextProjects.length){
    const projects=document.createElement('optgroup');projects.label='Ein Projekt';
    for(const p of contextProjects)projects.append(new Option(p.name,p.id));
    select.append(projects);
  }
  select.append(new Option('Alle Chats','all'));
  $('use-context').checked=source!=='none';
  select.value=source==='none'?preferred||'':source;
  if(select.selectedIndex<0)select.value='';
  updateContext();
  if(source&&source!=='none'&&!select.value)$('context-help').textContent='Das Projekt ist nicht mehr verfügbar. Wähle eine andere Quelle oder schalte den Zugriff aus.';
}
$('use-context').onchange=updateContext;
$('context-source').onchange=updateContext;
function planDetails(plan){
  if(plan.background)return 'Einmaliger Hintergrundauftrag';
  const schedule=scheduleLabel(plan.days,plan.time,plan.zone)+(plan.useAgents?' · Subagenten bei Bedarf':'')+contextLabel(plan);
  if(!plan.enabled)return schedule;
  return schedule+(plan.nextAt?' · Nächster Termin '+runTime(plan.nextAt,plan.zone):'');
}
const states={queued:'Wartet',running:'Wird ausgeführt',done:'Fertig',error:'Fehlgeschlagen',cancelled:'Abgesagt'};
let resultMarkdown;
function formatAnswer(body){
  if(!resultMarkdown||!body.matches('[data-result]')||body.classList.contains('formatted'))return;
  try{
    body.innerHTML=resultMarkdown.render(body.textContent);
    body.classList.add('formatted');
  }catch{ /* Keep the original answer readable if a renderer cannot process it. */ }
}
loadMarkdown().then(()=>{
  if(lifecycle.signal.aborted||!window.markdownit)return;
  const md=window.markdownit({html:false,linkify:true});
  md.renderer.rules.link_open=(tokens,index,options,env,renderer)=>{
    tokens[index].attrSet('target','_blank');
    tokens[index].attrSet('rel','noopener noreferrer');
    return renderer.renderToken(tokens,index,options);
  };
  md.renderer.rules.table_open=()=>'<div class="table-scroll"><table>';
  md.renderer.rules.table_close=()=>'</table></div>\n';
  if(typeof texmath==='function'){
    md.use(texmath,{delimiters:['dollars','brackets'],engine:window.katex||{}});
    const math=(token,displayMode)=>{
      const source=token.content;
      if(window.katex){
        try{return window.katex.renderToString(source,{displayMode,throwOnError:false,trust:false,maxSize:20});}
        catch{ /* Keep the TeX notation for an unsupported expression. */ }
      }
      return md.utils.escapeHtml(displayMode?'\\['+source+'\\]':'\\('+source+'\\)');
    };
    md.renderer.rules.math_inline=(tokens,i)=>math(tokens[i],false);
    md.renderer.rules.math_inline_double=md.renderer.rules.math_block=(tokens,i)=>math(tokens[i],true);
    md.renderer.rules.math_block_eqno=(tokens,i)=>math(tokens[i],true)+'<span class="eq-number">('+md.utils.escapeHtml(tokens[i].info)+')</span>';
  }
  resultMarkdown=md;
  for(const body of $('runs').querySelectorAll('details[open] [data-result]'))formatAnswer(body);
});
function appendSources(target,sources){
  if(!sources?.length)return;
  const list=document.createElement('ol');list.className='sources';list.setAttribute('aria-label','Webquellen');
  for(const source of sources){
    if(!/^https?:\/\//i.test(source.url))continue;
    const item=document.createElement('li'),a=document.createElement('a');
    a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=source.title||source.url;
    item.append(a);list.append(item);
  }
  target.append(list);
}
function renderRun(run,open,openParts){
  const li=document.createElement('li'),details=document.createElement('details'),summary=document.createElement('summary');
  details.className='run';details.open=open;details.dataset.id=String(run.id);
  summary.textContent=runTime(run.scheduledAt,run.zone)+' · '+run.zone+' · '+(states[run.state]||run.state);
  details.append(summary);
  if(run.task!==historyPlan.task){
    const original=document.createElement('p');original.className='run-task';original.textContent=run.task;details.append(original);
  }
  const body=document.createElement('div');body.className='answer';
  if(run.state==='done'&&typeof run.result==='string'){
    body.dataset.result='';body.textContent=run.result;
    if(open)formatAnswer(body);
    details.addEventListener('toggle',()=>{if(details.open)formatAnswer(body)});
  }else{
    body.textContent=run.state==='queued'&&run.error?'Neuer Versuch geplant. '+run.error:
      run.error||({queued:'Nemo hat den Auftrag vorgemerkt.',running:'Nemo bearbeitet den Auftrag.',
      cancelled:historyPlan.background?'Der Hintergrundauftrag wurde abgebrochen.':'Der Zeitplan wurde vor der Ausführung geändert oder pausiert.'}[run.state]||'');
  }
  details.append(body);
  if(historyPlan.background&&run.action){
    const button=document.createElement('button');
    button.type='button';
    button.textContent=run.action==='cancel'?'Abbrechen':'Erneut starten';
    button.onclick=()=>changeBackgroundRun(historyPlan,run,button);
    details.append(button);
  }
  appendSources(details,run.sources);
  if(run.parts?.length){
    const heading=document.createElement('h3');
    const done=run.parts.filter(p=>p.state==='done').length;
    heading.textContent='Subagenten · '+done+' von '+run.parts.length+' fertig';
    details.append(heading);
    run.parts.forEach((part,index)=>{
      const panel=document.createElement('details'),label=document.createElement('summary'),brief=document.createElement('p');
      panel.className='agent-part';panel.dataset.part=run.id+'-'+index;panel.open=openParts.has(panel.dataset.part);
      label.textContent=part.title+' · '+(states[part.state]||part.state);
      brief.className='quiet';brief.textContent=part.brief;panel.append(label,brief);
      if(part.answer){
        const content=document.createElement('div');content.className='answer';content.dataset.result='';content.textContent=part.answer;
        panel.append(content);
        if(open&&panel.open)formatAnswer(content);
        panel.addEventListener('toggle',()=>{if(panel.open)formatAnswer(content)});
      }
      if(part.error){const error=document.createElement('p');error.className='error';error.textContent=part.error;panel.append(error)}
      appendSources(panel,part.sources);details.append(panel);
    });
  }
  li.append(details);return li;
}
async function changeBackgroundRun(plan,run,button){
  clearTimeout(refreshTimer);
  ++historyVersion;
  button.disabled=true;
  $('reload-runs').disabled=true;
  $('remove-background').disabled=true;
  status(run.action==='cancel'?'Auftrag wird abgebrochen …':'Auftrag wird erneut eingereiht …');
  let error;
  try{
    await request('/api/task-plans','PATCH',{
      id:plan.id,runId:run.id,revision:run.revision,action:run.action
    },AbortSignal.timeout(15000));
  }catch(e){error=e.message}
  finally{
    button.disabled=false;
    $('remove-background').disabled=false;
    $('reload-runs').disabled=false;
  }
  if(!error)changed?.();
  if(plan!==historyPlan)return;
  await loadRuns();
  if(error&&plan===historyPlan)status(error,true);
}
async function loadRuns(append=false){
  if(!historyPlan)return;
  clearTimeout(refreshTimer);
  const version=++historyVersion;
  $('reload-runs').disabled=true;$('older').disabled=true;status('Ergebnisse werden geladen …');
  try{
    const params=new URLSearchParams({runs:historyPlan.id});
    if(append&&olderBefore)params.set('before',olderBefore);
    else if(linkedRun)params.set('before',String(linkedRun+1));
    const {runs,before,revision}=await request('/api/task-plans?'+params);
    if(version!==historyVersion)return;
    if(historyPlan.background)historyPlan.revision=revision;
    const hadRows=$('runs').childElementCount>0;
    const open=new Set([...$('runs').querySelectorAll('.run[open]')].map(el=>el.dataset.id));
    const openParts=new Set([...$('runs').querySelectorAll('[data-part][open]')].map(el=>el.dataset.part));
    if(!append)$('runs').replaceChildren();
    for(const [index,run] of runs.entries()){
      $('runs').append(renderRun(run,(!hadRows&&!append&&index===0)||open.has(String(run.id)),openParts));
    }
    olderBefore=before;$('older').hidden=!before;$('history-empty').hidden=!!$('runs').childElementCount;status();
    if(historyPlan.background&&runs.some(run=>['queued','running'].includes(run.state))){
      refreshTimer=setTimeout(()=>{if(version===historyVersion&&!document.hidden)loadRuns()},15000);
    }
    if(!append && linkedRun){
      const target=$('runs').querySelector('[data-id="'+linkedRun+'"]');
      if(target){target.open=true;target.querySelector('summary').focus();}
      else status('Dieses Ergebnis ist nicht mehr verfügbar.',true);
    }
  }catch(e){if(version===historyVersion)status(e.message,true)}
  finally{if(version===historyVersion){$('reload-runs').disabled=false;$('older').disabled=false}}
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&historyPlan?.background)loadRuns();
},{signal:lifecycle.signal});
function openHistory(plan,run=null){
  $('content').scrollTop=0;linkedRun=run;$('push-panel').hidden=true;
  historyPlan=plan;olderBefore=null;++loadVersion;
  $('overview').hidden=true;$('new-plan').hidden=true;$('history').hidden=false;
  $('history-task').textContent=plan.task;$('history-schedule').textContent=planDetails(plan);
  $('remove-background').hidden=!plan.background;
  $('runs').replaceChildren();$('history-empty').hidden=true;$('older').hidden=true;$('history-title').focus();loadRuns();
}
$('back').onclick=()=>{
  clearTimeout(refreshTimer);
  const id=historyPlan.id;historyPlan=null;linkedRun=null;requestedPlan=null;
  resetUrl();$('push-panel').hidden=false;++historyVersion;$('history').hidden=true;$('overview').hidden=false;$('new-plan').hidden=false;
  refresh().then(()=>{if(!draft&&!historyPlan)$('results-'+id)?.focus()});
};
$('remove-background').onclick=async()=>{
  const plan=historyPlan;
  if(!plan?.background||!await ask('Hintergrundauftrag löschen?','Der Auftrag und seine Ergebnisse werden dauerhaft gelöscht.','Löschen'))return;
  const button=$('remove-background');button.disabled=true;
  try{
    await request('/api/task-plans','DELETE',{id:plan.id,revision:plan.revision});
    changed?.();if(historyPlan===plan)$('back').click();
  }catch(error){if(historyPlan===plan)status(error.message,true)}
  finally{button.disabled=false}
};
$('reload-runs').onclick=()=>loadRuns();
$('older').onclick=()=>loadRuns(true);

function preview(){$('summary').textContent=scheduleLabel(selectedDays(),$('time').value,$('zone').value.trim())}
$('review-form').oninput=preview;
function openEditor(plan=null){
  $('content').scrollTop=0;requestedPlan=null;$('push-panel').hidden=true;
  draft=plan?{...plan}:{id:crypto.randomUUID(),revision:0,projectId};
  $('overview').hidden=true;$('new-plan').hidden=true;$('editor').hidden=false;
  $('description-form').hidden=!!plan;$('review-form').hidden=!plan;
  $('description').readOnly=false;$('description').value='';status();
  if(plan)review(plan);else $('description').focus();
}
function closeEditor(){
  dirty=false;
  $('push-panel').hidden=false;
  recognition?.abort();recognition=null;draft=null;
  $('interpret').disabled=false;$('manual').disabled=false;
  $('editor').hidden=true;$('overview').hidden=false;$('new-plan').hidden=false;
  $('content').scrollTop=0;$('new-plan').focus();
}
function review(values,note=''){
  $('description-form').hidden=true;$('review-form').hidden=false;
  $('task').value=values.task||'';$('time').value=values.time||'';$('zone').value=values.zone||browserZone;
  for(const box of $('days').querySelectorAll('input'))box.checked=values.days.includes(Number(box.value));
  $('remove').hidden=!draft.revision;$('enabled').checked=values.enabled===true;$('use-agents').checked=values.useAgents===true;
  setContext(draft.revision?contextSource(draft):'none',draft.projectId);
  preview();status(note);
  if(!values.task||values.time)$('task').focus();else $('time').focus();
}
async function refresh(message=''){
  const version=++loadVersion;
  $('refresh').disabled=true;
  if(!draft)status('Zeitpläne werden geladen …');
  try{
    const {plans,project,contextProjects:sources}=await request('/api/task-plans'+(projectId!==null?'?'+new URLSearchParams({project:projectId}):''));
    if(version!==loadVersion)return;
    contextProjects=sources??(project?[{...project,id:projectId}]:[]);
    if(draft&&!$('review-form').hidden){
      setContext($('use-context').checked?$('context-source').value:'none',draft.projectId);
    }
    if(project){
      $('project-scope').hidden=false;$('project-scope').textContent='Projekt: '+project.name;
      $('new-plan').disabled=false;
    }
    const fragment=document.createDocumentFragment(),background=document.createDocumentFragment();
    for(const plan of plans){
      const li=document.createElement('li'),button=document.createElement('button');
      button.type='button';button.className='plan';button.onclick=()=>plan.background?openHistory(plan):openEditor(plan);
      const task=document.createElement('strong'),details=document.createElement('span');
      task.textContent=plan.task;details.className='details';details.textContent=(plan.projectName&&!project?'Projekt: '+plan.projectName+' · ':'')+planDetails(plan);
      if(!plan.background){
        const badge=document.createElement('span');
        badge.className='badge'+(plan.enabled?' active':'');
        badge.textContent=plan.enabled?'Aktiv':'Inaktiv';
        button.append(badge);
      }
      button.append(task,details);
      if(plan.background){
        button.id='results-'+plan.id;button.setAttribute('aria-label','Status und Ergebnis zu '+plan.task);li.append(button);background.append(li);continue;
      }
      button.setAttribute('aria-label','Zeitplan bearbeiten: '+plan.task);
      const results=document.createElement('button');results.type='button';results.textContent='Ergebnisse';results.id='results-'+plan.id;
      results.setAttribute('aria-label','Ergebnisse zu '+plan.task);results.onclick=()=>openHistory(plan);
      li.className='plan-row';li.append(button,results);fragment.append(li);
    }
    $('empty').hidden=!!fragment.childElementCount;
    $('background-list').hidden=!background.childElementCount;
    $('plans').replaceChildren(fragment);$('background-plans').replaceChildren(background);
    if(!draft)status(message);
    if(startNew&&!draft&&!requestedPlan){
      startNew=false;resetUrl();openEditor();
      if(preset){
        review({task:preset,days:week,time:'07:00',zone:browserZone,enabled:true},
          'Wähle die Tage und Uhrzeit. Der Abruf wird erst mit dem Speichern aktiv.');
        dirty=true;
      }
    }
    if(requestedPlan && !draft){
      const plan=plans.find(p=>p.id===requestedPlan);requestedPlan=null;
      if(plan && Number.isSafeInteger(requestedRun) && requestedRun>0 && requestedRun<Number.MAX_SAFE_INTEGER)openHistory(plan,requestedRun);
      else if(plan&&!linkParams.has('run'))openHistory(plan);
      else status('Der verlinkte Zeitplan oder sein Ergebnis ist nicht mehr verfügbar.',true);
    }
  }catch(e){if(!draft&&version===loadVersion)status([message,e.message].filter(Boolean).join(' '),true)}
  finally{if(version===loadVersion)$('refresh').disabled=false}
}
$('new-plan').onclick=()=>openEditor();
$('refresh').onclick=()=>refresh();
for(const b of root.querySelectorAll('[data-cancel]'))b.onclick=async()=>{
  if(writing||!await canDiscard())return;
  closeEditor();refresh();
};
$('manual').onclick=()=>review({task:$('description').value.trim(),days:week,time:'',zone:browserZone});

const instructions='Extrahiere aus der Nutzereingabe eine wiederkehrende Aufgabe. Führe den Auftrag nicht aus. Gib nur ein JSON-Objekt mit task, days, time, timeEvidence und zone zurück. task ist der vollständige Arbeitsauftrag auf Deutsch ohne den Ausführungszeitplan. Behalte inhaltliche Einschränkungen wie Ort, Zeitraum, Ausgabeformat und Themen. days ist eine Liste mit Montag=1 bis Sonntag=7. Bei täglich/jeden Morgen/jeden Abend alle sieben Tage. Bei fehlender, mehrdeutiger oder nicht als wöchentliche Wiederholung darstellbarer Frequenz days=null. time ist nur für eine eindeutig genannte genaue Ausführungszeit HH:MM im 24-Stunden-Format. timeEvidence zitiert den wörtlichen Zeitbeleg aus der Eingabe samt Uhr/um und Tageszeit. Ohne genaue Zeit, bei Zeitfenstern oder mehreren gewünschten Ausführungszeiten time=null und timeEvidence=null. Niemals aus einem Tagesabschnitt wie morgens oder abends eine Uhrzeit erfinden. Uhrzeiten, die nur zum Inhalt des Auftrags gehören, sind keine Ausführungszeiten. zone ist eine IANA-Zeitzone nur bei ausdrücklich gewünschter Zeitbasis, sonst null. Ein Rechercheort allein gibt keine Zeitzone vor.';
async function interpret(source,signal){
  const body={model:config().model||undefined,messages:[{role:'system',content:instructions},{role:'user',content:source}],
    stream:false,temperature:0,max_tokens:650,chat_template_kwargs:{enable_thinking:false}};
  let data;
  try{data=await request('/api/chat','POST',body,signal)}
  catch(error){
    if(![400,422].includes(error.status))throw error;
    delete body.chat_template_kwargs;data=await request('/api/chat','POST',body,signal);
  }
  const answer=data.choices?.[0]?.message?.content||'';
  const cleaned=answer.split('</think>').at(-1).trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
  const parsed=JSON.parse(cleaned);
  if(!parsed||typeof parsed.task!=='string'||!parsed.task.trim())throw new Error('Der Auftrag konnte nicht erkannt werden.');
  return parsed;
}
function explicitTime(parsed,source){
  const time=parsed.time;
  if(typeof time!=='string'||!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)||typeof parsed.timeEvidence!=='string')return '';
  const normalize=s=>s.toLocaleLowerCase('de').trim().replace(/\s+/g,' ');
  const quote=normalize(parsed.timeEvidence);
  if(!quote||!normalize(source).includes(quote))return '';
  const withClock=quote.match(/\b([01]?\d|2[0-3])(?:[:.]([0-5]\d)\b|\s*uhr\b(?:\s+([0-5]\d)\b)?|\s*(?:am|pm)\b)/);
  const hourOnly=quote.match(/\b(?:um|morgens|abends|früh)\s+([01]?\d|2[0-3])\b/);
  const numeric=withClock||hourOnly;
  if(numeric){
    const [hour,minute]=time.split(':').map(Number),given=Number(numeric[1]);
    if(minute!==Number(numeric[2]||numeric[3]||0))return '';
    const normalized=normalize(source),offset=normalized.indexOf(quote);
    const before=normalized.slice(0,offset).match(/\b(?:(?:am|jeden)\s+(?:abend|nachmittag|morgen)|abends|nachmittags|morgens|vormittags|nachts)\s*(?:um\s*)?$/)?.[0]||'';
    const after=normalized.slice(offset+quote.length).match(/^\s*(?:(?:am|jeden)\s+(?:abend|nachmittag|morgen)|abends|nachmittags|morgens|vormittags|nachts|pm\b|am\b)/)?.[0]||'';
    const evidence=[before,quote,after].join(' ');
    let expected=given;
    if(given<=12&&/\b(?:abend|abends|nachmittag|nachmittags|pm)\b/.test(evidence))expected=(given%12)+12;
    if(given===12&&/\b(?:mitternacht|nachts)\b/.test(evidence))expected=0;
    if(given===12&&/\b12(?::00)?\s*am\b/.test(evidence))expected=0;
    return hour===expected?time:'';
  }
  const word='(?:ein(?:s)?|zwei|drei|vier|fünf|sechs|sieben|acht|neun|zehn|elf|zwölf|dreizehn|vierzehn|fünfzehn|sechzehn|siebzehn|achtzehn|neunzehn|zwanzig|einundzwanzig|zweiundzwanzig|dreiundzwanzig)';
  const named=new RegExp('(?:\\b(?:um|halb|vor|nach)\\s+'+word+'\\b|\\b'+word+'\\s+uhr\\b|\\bmitternacht\\b)','i');
  return named.test(quote)?time:'';
}
function knownZone(zone){
  if(typeof zone!=='string'||!zone.trim())return '';
  try{return new Intl.DateTimeFormat('de',{timeZone:zone.trim()}).resolvedOptions().timeZone}catch{return ''}
}
$('description-form').onsubmit=async e=>{
  e.preventDefault();if(recognition)return;
  const source=$('description').value.trim();
  if(!source){$('description').focus();status('Beschreibe zuerst deine Aufgabe.',true);return}
  const token=new AbortController();recognition=token;
  const timer=setTimeout(()=>token.abort(),45000);
  $('interpret').disabled=true;$('manual').disabled=true;$('description').readOnly=true;status('Nemo erfasst den Zeitplan …');
  try{
    const parsed=await interpret(source,token.signal);
    if(recognition!==token)return;
    const validDays=Array.isArray(parsed.days)&&parsed.days.length>0&&parsed.days.every(d=>week.includes(d));
    const days=validDays?week.filter(d=>parsed.days.includes(d)):[];
    const time=explicitTime(parsed,source),questions=[];
    if(!time)questions.push('Um wie viel Uhr genau soll Nemo die Aufgabe ausführen?');
    if(!days.length)questions.push('An welchen Wochentagen soll sie sich wiederholen?');
    review({task:parsed.task.trim(),time,days,zone:knownZone(parsed.zone)||browserZone},questions.join(' '));
  }catch(e){
    if(recognition!==token)return;
    review({task:source,time:'',days:[],zone:browserZone},'Die KI-Erfassung ist gerade nicht verfügbar. Du kannst den Zeitplan manuell ausfüllen.');
  }finally{
    clearTimeout(timer);
    if(recognition===token){recognition=null;$('interpret').disabled=false;$('manual').disabled=false;$('description').readOnly=false}
  }
};
async function saveOrRemove(remove){
  if(writing||!draft)return;
  const data={id:draft.id,revision:draft.revision};
  if(remove){
    if(!await ask('Zeitplan löschen?','Der Zeitplan und seine gespeicherten Ergebnisse werden dauerhaft gelöscht.','Löschen'))return;
  }else{
    const days=selectedDays(),zone=knownZone($('zone').value);
    if(!days.length){status('Wähle mindestens einen Wochentag.',true);$('days').querySelector('input').focus();return}
    if(!zone){status('Gib eine gültige Zeitzone an, zum Beispiel Europe/Berlin.',true);$('zone').focus();return}
    data.contextSource=$('use-context').checked?$('context-source').value:'none';
    if(!data.contextSource){status('Wähle eine Quelle für diese Aufgabe.',true);$('context-source').focus();return}
    Object.assign(data,{projectId:draft.projectId??null,task:$('task').value.trim(),days,time:$('time').value,zone,enabled:$('enabled').checked,useAgents:$('use-agents').checked});
    if(!data.task){status('Gib einen Auftrag ein.',true);$('task').focus();return}
  }
  writing=true;$('close-planner').disabled=true;
  const inputs=[...$('review-form').querySelectorAll('button,input,textarea,select')];
  for(const input of inputs)input.disabled=true;
  status(remove?'Zeitplan wird gelöscht …':'Zeitplan wird gespeichert …');
  try{
    await request('/api/task-plans',remove?'DELETE':'PUT',data);
    changed?.();closeEditor();await refresh(remove?'Zeitplan gelöscht.':data.enabled?'Zeitplan gespeichert und aktiv.':'Zeitplan gespeichert und inaktiv.');
  }catch(e){status(e.message,true)}
  finally{writing=false;$('close-planner').disabled=pendingWrites>0;for(const input of inputs)input.disabled=false;if(draft)updateContext()}
}
$('review-form').addEventListener('invalid',event=>{
  event.preventDefault();
  const field=event.target;
  if(field===field.form.querySelector(':invalid')){
    status(field.validationMessage,true);
    field.focus();
  }
},true);
$('review-form').onsubmit=e=>{e.preventDefault();saveOrRemove(false)};
$('remove').onclick=()=>saveOrRemove(true);
refresh();
setupPushControls();
return {
  requestClose,
  destroy(){
    clearTimeout(refreshTimer);++historyVersion;++loadVersion;
    recognition?.abort();recognition=null;historyPlan=null;
    lifecycle.abort();
  }
};
}
