(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const post=type=>{if(parent!==window)parent.postMessage('agent-'+type,location.origin)};
  const visible=()=>!document.hidden&&!window.frameElement?.hidden;
  const labels={project:'Projektkontext',browser:'Browser',search:'Websuche',folder:'Lokale Ordner'};
  const details={
    project:'Fakten und Auszüge aus bis zu sechs Projektdateien für NVIDIA. Keine Projektchats.',
    search:'Nur der Suchbegriff geht zu Tavily. NVIDIA erhält die Ergebnisse.',
    browser:'Cloudflare liest den angegebenen öffentlichen Link. NVIDIA erhält einen Auszug.',
    folder:'Eine lokal ausgewählte Textdatei mit Vorschau. Kein Schreibzugriff.'
  };
  const names={user:'Du',answer:'Nemo',step:'Zwischenergebnis',notice:'Status',suggestion:'Vorschlag'};
  const drafts=new Map();
  const stamp=t=>new Date(t).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
  let space='personal',state,writing=false,generation=0,busyRead=false,entries=[],more=false,lastPoll=0;
  let attached=null,preview=null,handles=[],pickerVersion=0,seenRev,dialogRev;
  const md=window.markdownit?.({html:false,linkify:false,typographer:false}).disable(['image','autolink']);
  function report(e){$('error').textContent=e?.message||''}
  async function request(query='',body){
    const res=await window.nemoFetch('/api/agent'+query,body?{
      method:'POST',headers:{'content-type':'application/json','x-nemo-agent':'1'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(body.action==='advance'?185000:25000)
    }:{cache:'no-store',signal:AbortSignal.timeout(20000)});
    const result=await res.json();
    if(!res.ok)throw Object.assign(Error(result.error||'Der Agent ist nicht erreichbar.'),{status:res.status});
    return result;
  }
  async function spaces(){
    try{
      const data=await request('?summary=1&projects=1');
      const items=[{id:'personal',name:'Persönlich'},...data.projects];
      $('space').replaceChildren(...items.map(p=>new Option((data.unread.includes(p.id)&&p.id!==space?'● ':'')+p.name,p.id)));
      if(items.some(p=>p.id===space))$('space').value=space;
      else if(!writing)changeSpace('personal');
    }catch(e){if(!state)report(e)}
  }
  function article(item){
    const el=document.createElement('article');
    el.className=item.kind;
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
    el.append(label,body);
    return el;
  }
  const bottom=()=>{$('scroll').scrollTop=$('scroll').scrollHeight};
  function enable(){
    const busy=writing||!state;
    for(const id of ['settings','memory','stop','deny','check','dismiss','adopt','apply','end','erase'])$(id).disabled=busy;
    $('space').disabled=writing;
    $('save-memory').disabled=busy||!!state?.job;
    $('folder').disabled=busy||!!state?.job;
    $('send').disabled=busy||!!state?.job||!$('text').value.trim();
    document.querySelectorAll('[data-scope],[data-local]').forEach(b=>b.disabled=busy);
  }
  function ack(){
    if(!visible()||!state?.unread||state.rev===seenRev)return;
    seenRev=state.rev;
    void request('',{action:'seen',id:space,rev:seenRev}).then(()=>post('seen')).catch(()=>{seenRev=null});
  }
  function render(data,force=false){
    const log=$('scroll'),near=log.scrollHeight-log.scrollTop-log.clientHeight<110;
    const same=state?.id===data.id;
    if(same&&entries.length&&data.entries.some(e=>e.seq===entries.at(-1)?.seq)){
      entries=[...entries.filter(e=>e.seq<data.entries[0].seq),...data.entries];
      more=more&&data.more;
    }else{
      entries=data.entries;more=data.more;
    }
    state=data;
    const j=state.job,k=j?.pending;
    $('timeline').replaceChildren(...entries.filter(e=>!(e.kind==='suggestion'&&e===entries.at(-1)&&state.suggestion)).map(article));
    $('older').hidden=!more;
    $('intro').hidden=!!entries.length||!!j;
    $('include').hidden=space==='personal';
    $('stop').hidden=!j;
    $('check').hidden=!!j||!!state.suggestion;
    $('dot').className=k?'wait':j||state.watch?'on':'';
    const progress=j?.kind==='check'?'Prüfung':j?.limit===1?'Antwort':'Schritt '+(j?.step+1)+' von '+j?.limit;
    $('status').textContent=k?'Freigabe erforderlich':j?progress+(j.running?' läuft …':' eingeplant'):
      state.suggestion?'Ein Vorschlag wartet':state.watch?'Nächste Prüfung · '+stamp(state.nextCheck):'Bereit · Hintergrundprüfungen aus';
    $('job').hidden=!j||!!k;
    $('job').textContent=j?(j.next||progress)+(j.plannedModel?' · Vorgesehenes Modell: '+j.plannedModel:'')+' · Du kannst den Tab schließen.':'';
    $('permission').hidden=!k;
    if(k){
      $('permission-title').textContent=labels[k]+' freigeben?';
      $('permission-detail').textContent=details[k]+(k==='project'?'':'\n'+j.target);
    }
    $('proposal').hidden=!state.suggestion;
    $('suggestion-text').textContent=state.suggestion;
    const proposal=entries.at(-1);
    $('suggestion-model').textContent=proposal?.kind==='suggestion'&&proposal.model?proposal.model+' · '+proposal.reason:'';
    enable();
    if(force||!same||near||k)bottom();
    ack();
  }
  async function refresh(){
    if(busyRead||writing||!visible())return;
    busyRead=true;
    const gen=generation;
    try{
      const data=await request('?space='+space+'&rev='+(state?.rev||''));
      if(gen!==generation)return;
      if(!data.unchanged)render(data);
      else ack();
      lastPoll=Date.now();
    }catch(e){
      if(gen===generation){report(e);if(e.status===404)void spaces()}
    }finally{
      busyRead=false;
      if(gen!==generation&&!state)void refresh();
    }
  }
  // An open page expedites the first step. Cron can claim the same persisted job if the page disappears.
  async function kick(data){
    const j=data.job;
    if(!j||j.pending||j.running||j.step||j.due===null)return;
    try{await request('',{action:'advance',id:data.id,rev:data.rev})}
    catch(e){if(e.status&&e.status!==409&&space===data.id)report(e)}
    finally{void refresh()}
  }
  async function mutate(action,extra={},rev=state?.rev){
    if(writing||!state)return false;
    writing=true;generation++;enable();report();
    let data;
    try{
      data=await request('',{action,id:space,rev,...extra});
      render(data,true);
    }catch(e){
      report(e);
      if(action==='folder')$('file-status').textContent=e.message;
      else document.querySelectorAll('dialog[open]').forEach(d=>d.close());
    }finally{writing=false;enable()}
    if(data){void kick(data);post('seen')}
    else void refresh();
    return !!data;
  }
  function changeSpace(id){
    if(writing||space===id)return;
    drafts.set(space,{text:$('text').value,mode:$('mode').value,tool:$('tool').value,target:$('target').value,project:$('project').checked});
    space=id;generation++;state=null;entries=[];lastPoll=0;
    for(const d of document.querySelectorAll('dialog[open]'))d.close();
    const d=drafts.get(id)||{};
    $('text').value=d.text||'';$('mode').value=d.mode||'1';$('tool').value=d.tool||'none';$('target').value=d.target||'';
    $('project').checked=d.project??true;
    toolInfo();setAttached(null);report();
    $('timeline').replaceChildren();
    for(const el of ['intro','older','job','permission','proposal','stop'])$(el).hidden=true;
    $('status').textContent='Verbinde …';enable();
    void refresh();void spaces();
  }
  $('older').onclick=async()=>{
    const gen=generation,log=$('scroll');
    $('older').disabled=true;
    try{
      const page=await request('?space='+space+'&before='+entries[0].seq);
      if(gen!==generation)return;
      const previous=log.scrollHeight,pos=log.scrollTop;
      entries.unshift(...page.entries);more=page.more;
      $('timeline').prepend(...page.entries.map(article));$('older').hidden=!more;
      log.scrollTop=pos+log.scrollHeight-previous;
    }catch(e){report(e)}
    finally{$('older').disabled=false}
  };
  $('space').onchange=()=>changeSpace($('space').value);
  $('menu').hidden=parent===window;
  $('menu').onclick=()=>post('menu');
  $('back').onclick=()=>{if(parent===window)location.href='/';else post('back')};
  document.addEventListener('pointerdown',()=>post('touch'));
  function toolInfo(){
    const tool=$('tool').value;
    $('target').hidden=tool==='none';$('tool-info').hidden=tool==='none';
    $('target').maxLength=tool==='search'?400:2400;
    $('target').placeholder=tool==='search'?'Suchbegriff für Tavily':'Direkter HTTPS-Link zur Seite';
    $('tool-info').textContent=tool==='search'?details.search:'Wikipedia, MDN, Microsoft Learn, Geizhals oder Idealo. Nur lesen.';
  }
  $('tool').onchange=()=>{$('target').value='';toolInfo();if(!$('target').hidden)$('target').focus()};
  $('text').oninput=()=>{enable();$('text').style.height='auto';$('text').style.height=$('text').scrollHeight+'px'};
  $('text').onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();$('send').click()}
  };
  $('send').onclick=async()=>{
    const text=$('text').value,tool=$('tool').value,target=$('target').value.trim(),limit=Number($('mode').value);
    if(tool!=='none'&&!target){$('target').focus();return}
    const ok=await mutate('send',{text,limit,tool,target,project:space!=='personal'&&$('project').checked,file:attached?.text});
    if(ok){
      if($('text').value===text)$('text').value='';
      $('mode').value='1';$('target').value='';$('tool').value='none';toolInfo();
      setAttached(null);$('text').oninput();
    }
  };
  $('example').onclick=()=>{
    $('mode').value='6';
    $('text').value||='Erarbeite einen konkreten Plan, prüfe die offenen Fragen und erstelle einen ersten Entwurf für ';
    $('text').oninput();$('text').focus();
  };
  $('check').onclick=()=>mutate('check');
  $('deny').onclick=()=>mutate('deny');
  $('stop').onclick=()=>mutate('stop',{key:state.job.key});
  $('dismiss').onclick=()=>mutate('dismiss');
  $('adopt').onclick=()=>{
    if($('text').value.trim()){report(Error('Speichere oder entferne zuerst deinen Entwurf.'));return}
    $('text').value=state.suggestion;$('mode').value='6';$('tool').value='none';$('target').value='';toolInfo();
    $('text').oninput();$('text').focus();
  };
  for(const btn of document.querySelectorAll('[data-scope]'))btn.onclick=()=>mutate('approve',{scope:btn.dataset.scope,tool:state.job.pending});
  for(const btn of document.querySelectorAll('[data-close]'))btn.onclick=()=>btn.closest('dialog').close();
  $('settings').onclick=()=>{
    dialogRev=state.rev;
    $('interval').value=String(state.watch);
    $('last-check').textContent=state.lastCheck?'Zuletzt geprüft · '+stamp(state.lastCheck):'Noch keine Prüfung abgeschlossen.';
    $('apply').textContent=state.job?'Auftrag stoppen und speichern':'Speichern';
    $('rights').replaceChildren();
    for(const [k,name] of Object.entries(labels)){
      if(k==='project'&&space==='personal')continue;
      const label=document.createElement('label'),select=document.createElement('select'),help=document.createElement('small');
      label.className='between';select.id='right-'+k;
      for(const [v,title] of Object.entries({ask:'Nachfragen',agent:'Für Assistent',always:'Immer',block:'Sperren'}))select.add(new Option(title,v));
      select.value=state.permissions[k];label.append(name,select);help.textContent=details[k];
      $('rights').append(label,help);
    }
    $('options').showModal();
  };
  $('monitor').onclick=()=>{$('settings').click();$('interval').focus()};
  $('apply').onclick=async()=>{
    const permissions={...state.permissions};
    for(const k of Object.keys(labels))if($('right-'+k))permissions[k]=$('right-'+k).value;
    if(await mutate('settings',{watch:Number($('interval').value),permissions},dialogRev)){$('options').close();setAttached(null)}
  };
  $('end').onclick=async()=>{if(await mutate('end',{},dialogRev)){$('options').close();setAttached(null)}};
  $('clear').onclick=()=>{$('options').close();$('confirm').showModal()};
  $('erase').onclick=async()=>{
    if(await mutate('clear',{},dialogRev)){
      drafts.delete(space);$('text').value='';$('target').value='';$('mode').value='1';$('tool').value='none';
      toolInfo();setAttached(null);$('confirm').close();enable();
    }
  };
  $('memory').onclick=()=>{
    dialogRev=state.rev;
    $('pinned').value=state.pinned;$('notes').value=state.notes;$('remember').checked=state.remember;
    $('save-memory').textContent=state.job?'Bearbeiten nach Abschluss':'Speichern';
    $('notebook').showModal();
  };
  $('save-memory').onclick=async()=>{
    if(await mutate('memory',{pinned:$('pinned').value,notes:$('notes').value,remember:$('remember').checked},dialogRev))$('notebook').close();
  };

  let searchBefore,searchId=0;
  $('archive').onclick=()=>{
    $('history').showModal();$('query').focus();
  };
  $('history').onclose=()=>{
    searchId++;$('query').value='';$('found').replaceChildren();$('more-results').hidden=true;
  };
  async function find(append){
    const query=$('query').value.trim(),attempt=++searchId;
    if(!append){searchBefore=Number.MAX_SAFE_INTEGER;$('found').replaceChildren()}
    $('more-results').hidden=true;
    if(!query)return;
    try{
      const data=await request('',{action:'find',query,id:space,rev:state.rev,before:searchBefore});
      if(searchId!==attempt)return;
      if(!data.entries.length)$('found').textContent='Keine Treffer in diesem Bereich.';
      for(const entry of data.entries){
        $('found').append(article(entry));
        searchBefore=entry.seq;
      }
      $('more-results').hidden=!data.more;
    }catch(e){if(searchId===attempt)$('found').textContent=e.message}
  }
  $('query').oninput=()=>{searchId++;$('more-results').hidden=true};
  $('query').onkeydown=e=>{if(e.key==='Enter')void find(false)};
  $('find').onclick=()=>find(false);
  $('more-results').onclick=()=>find(true);
  function setAttached(item){
    attached=item;
    $('attached').hidden=!item;$('filename').textContent=item?.name||'';
  }
  function clearPreview(){
    pickerVersion++;preview=null;
    $('file-status').textContent='';$('excerpt').textContent='';
    $('excerpt').hidden=$('attach').hidden=true;
  }
  function localAccess(){
    const approved=['always','agent'].includes(state.permissions.folder)||state.folderUntil>Date.now();
    $('folder-permission').hidden=approved;$('picker').hidden=!approved;
    $('pick-folder').hidden=!window.showDirectoryPicker;
  }
  $('remove').onclick=()=>setAttached(null);
  $('folder').onclick=()=>{
    if(state.permissions.folder==='block')return report(Error('Lokale Ordner sind gesperrt. Ändere dies unter Freigaben.'));
    dialogRev=state.rev;localAccess();$('local').showModal();
  };
  $('local').onclose=()=>{
    clearPreview();handles=[];$('files').replaceChildren();$('files').hidden=true;$('file').value='';
  };
  for(const btn of document.querySelectorAll('[data-local]'))btn.onclick=async()=>{
    if(await mutate('folder',{scope:btn.dataset.local},dialogRev))localAccess();
  };
  const supported=name=>/^[^.\x00-\x1f][^\x00-\x1f]{0,148}\.(txt|md|csv|tsv|json|log)$/i.test(name)&&
    !/(passw|secret|token|credential|private.?key|\.env|api.?key)/i.test(name);
  async function loadFile(getFile){
    clearPreview();
    const version=pickerVersion;
    try{
      const file=await getFile();
      if(!supported(file.name)||file.size>256000)throw Error();
      const text=(await file.text()).slice(0,8000);
      if(!text.trim()||text.includes('\0'))throw Error();
      if(version!==pickerVersion)return;
      preview={name:file.name,text:file.name+'\n'+text};
      $('excerpt').textContent=preview.text;$('excerpt').hidden=$('attach').hidden=false;
    }catch{if(version===pickerVersion)$('file-status').textContent='Wähle eine unkritische Textdatei bis 256 KB (.txt, .md, .csv, .tsv, .log, .json).'}
  }
  $('pick-file').onclick=()=>{$('file').value='';$('file').click()};
  $('file').onchange=()=>{if($('file').files[0])void loadFile(()=>$('file').files[0])};
  $('pick-folder').onclick=async()=>{
    clearPreview();
    const version=pickerVersion;
    try{
      const dir=await window.showDirectoryPicker({mode:'read'});
      const list=[];
      let count=0;
      for await(const h of dir.values()){
        if(version!==pickerVersion||++count>300||list.length>=80)break;
        if(h.kind==='file'&&supported(h.name))list.push(h);
      }
      if(version!==pickerVersion)return;
      handles=list;
      $('files').replaceChildren(new Option('Datei auswählen …',''),...list.map((h,i)=>new Option(h.name,String(i))));
      $('files').hidden=!list.length;
      if(!list.length)$('file-status').textContent='Keine geeigneten Textdateien gefunden.';
    }catch(e){if(e.name!=='AbortError')$('file-status').textContent='Ordner nicht verfügbar. Wähle eine einzelne Datei.'}
  };
  $('files').onchange=()=>{
    const handle=handles[$('files').value];
    if(handle)void loadFile(()=>handle.getFile());else clearPreview();
  };
  $('attach').onclick=()=>{setAttached(preview);$('local').close();$('text').focus()};
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||e.source!==parent||e.data!=='agent-refresh')return;
    void spaces();void refresh();
  });
  document.addEventListener('visibilitychange',()=>{if(visible()){void spaces();void refresh()}});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&state?.job?.pending)$('deny').click();
  });
  setInterval(()=>{if(visible()&&Date.now()-lastPoll>(state?.job?2500:25000))void refresh()},1000);
  setInterval(()=>{if(visible())void spaces()},60000);
  enable();void spaces();void refresh();
})();
