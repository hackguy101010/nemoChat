// An open view is a snapshot. All further reads use immutable tree and blob IDs.
;(()=>{
  const dialog=$('#github-dialog'),repo=$('#gh-repo'),branch=$('#gh-branch'),form=$('#gh-form');
  const status=$('#gh-status'),info=$('#gh-info'),browser=$('#gh-browser'),list=$('#gh-list');
  const path=$('#gh-path'),code=$('#gh-code'),file=$('#gh-file'),link=$('#gh-link');
  const pick=$('#gh-pick'),selection=$('#gh-selection'),add=$('#gh-add'),example=$('#gh-example');
  let session;
  const login=$('#gh-login'),logout=$('#gh-logout'),user=$('#gh-user'),repos=$('#gh-repos');
  const feedback=$('#gh-feedback'),access=$('#gh-access'),rights=$('#gh-permissions');
  const checks={read:$('#gh-read'),edit:$('#gh-change'),create:$('#gh-create'),delete:$('#gh-delete')};
  function announce(text,error=false){
    feedback.textContent=text;feedback.toggleAttribute('data-error',error);
  }
  function resetView(s){
    clearTree();s.cache.clear();s.chosen.clear();s.repo=null;s.stack=[];
    $('#gh-result').hidden=true;$('#gh-result').removeAttribute('href');
    repo.value=branch.value='';$('#gh-instruction').value='';
    note('');
  }
  function accountUI(s,data){
    if(s.login!==data.login)s.retryAt=0;
    s.login=data.login;s.grants=data.grants||{};s.choices=[];
    repos.replaceChildren();rights.hidden=true;
    access.hidden=logout.hidden=!s.login;
    login.hidden=!data.enabled||!!s.login;
    user.textContent=s.login?'@'+s.login:'GitHub-Konto';
    if(s.login){
      listChoices(s);
      announce('Angemeldet bis '+new Date(data.expires*1000).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})+'.');
    }else announce(data.enabled?'Anmeldung direkt bei GitHub. Ohne Anmeldung sind öffentliche Abrufe stärker begrenzt.':
      'Anmeldung noch nicht eingerichtet. Öffentliche Repositories kannst du weiterhin öffnen.');
  }
  async function accountTask(fn){
    const s=session;
    if(!s||s.loading)return;
    lock(true);
    try{await fn(s)}
    catch(e){if(session===s)announce(e.message,true)}
    finally{if(session===s)lock(false)}
  }
  const accountCall=(s,action,options={})=>read(s,action,options,true);
  async function statusCheck(s){
    const data=await accountCall(s,'status');
    if(s.login!==data.login||s.login)resetView(s);
    accountUI(s,data);
  }
  $('#gh-refresh').onclick=()=>accountTask(statusCheck);
  login.onclick=()=>{
    if(session.loading)return;
    const popup=window.open('about:blank','_blank');
    if(!popup)return announce('Bitte erlaube ein neues Fenster für GitHub.',true);
    popup.opener=null;
    void accountTask(async s=>{
      try{
        const {url}=await accountCall(s,'login');
        popup.location.replace(url);
        announce('Melde dich bei GitHub an und schließe danach den neuen Tab. Bei Bedarf hier aktualisieren.');
        clearInterval(s.poll);
        const deadline=Date.now()+600000;
        // GitHub may isolate its tab, so also refresh when the user returns to Nemo.
        window.addEventListener('focus',()=>{
          if(session===s&&!s.login&&!s.loading&&Date.now()<deadline)void accountTask(statusCheck);
        },{once:true,signal:s.controller.signal});
        s.poll=setInterval(()=>{
          if(session!==s||s.login||Date.now()>deadline){clearInterval(s.poll);return}
          if(popup.closed&&!s.loading){clearInterval(s.poll);void accountTask(statusCheck)}
        },1000);
      }catch(e){popup.close();throw e}
    });
  };
  logout.onclick=()=>accountTask(async s=>{
    await accountCall(s,'logout');resetView(s);accountUI(s,{enabled:true});announce('Von GitHub in Nemo abgemeldet.');
  });

  function listChoices(s,selected=''){
    const choices=new Map(Object.values(s.grants).map(g=>[g.name.toLowerCase(),{name:g.name}]));
    for(const entry of s.choices)choices.set(entry.name.toLowerCase(),entry);
    repos.replaceChildren(new Option('Repository auswählen …',''));
    for(const entry of [...choices.values()].sort((a,b)=>a.name.localeCompare(b.name))){
      const allowed=s.grants[entry.name.toLowerCase()];
      repos.add(new Option((allowed?'✓ ':'')+entry.name,entry.name));
    }
    repos.value=selected;
    syncRights();
  }
  function syncRights(){
    const name=repos.value;
    rights.hidden=!name;
    const entry=session.choices.find(e=>e.name===name);
    const grant=session.grants[name.toLowerCase()];
    for(const [key,box] of Object.entries(checks))box.checked=!!grant?.[key];
    $('#gh-access-info').textContent=!name?'Lade die Repositories deiner GitHub App und vergib zuerst Leserechte.':
      !entry?'Zum Erweitern der Rechte zuerst „Repositories laden“ wählen. Zum Entziehen Lesen abwählen.':
      !entry.write?'GitHub erlaubt hier nur Lesezugriff.':'Schreibaktionen erfordern jeweils eine bestätigte Vorschau.';
    updateRights();
  }
  function updateRights(){
    const entry=session.choices.find(e=>e.name===repos.value);
    for(const [key,box] of Object.entries(checks)){
      if(key!=='read'){
        box.disabled=session.loading||!checks.read.checked||!entry?.write;
        if(!checks.read.checked)box.checked=false;
      }
    }
    $('#gh-grant').disabled=session.loading||(!entry&&checks.read.checked);
  }
  checks.read.onchange=updateRights;
  repos.onchange=()=>{repo.value=repos.value;branch.value='';syncRights()};
  $('#gh-list-repos').onclick=()=>accountTask(async s=>{
    announce('Lade Repositories …');
    const data=await accountCall(s,'list');s.choices=data.repos;listChoices(s);
    announce(data.repos.length?'Wähle ein Repository und speichere deine Rechte.':'Keine Installation gefunden. Installiere die GitHub App für die gewünschten Repositories.');
  });
  $('#gh-grant').onclick=()=>accountTask(async s=>{
    const name=repos.value;
    const entry=s.choices.find(e=>e.name===name);
    const options=Object.fromEntries(Object.entries(checks).map(([k,b])=>[k,b.checked]));
    const data=await accountCall(s,'grant',{name,write:entry?.write,ticket:entry?.ticket,...options});
    s.grants=data.grants;
    if(s.repo?.toLowerCase()===name.toLowerCase())resetView(s);
    listChoices(s,options.read?name:'');
    repo.value=options.read?name:'';
    announce(options.read?'Rechte gespeichert. Öffne das Repository unten.':'Freigabe für diese Sitzung entfernt.');
  });

  const editor=$('#gh-edit'),operation=$('#gh-operation'),target=$('#gh-target'),instruction=$('#gh-instruction');
  const review=$('#gh-review'),diff=$('#gh-diff'),save=$('#gh-save'),error=$('#gh-write-status');
  const labels={edit:'Datei ändern',create:'Datei erstellen',delete:'Datei löschen'};
  function discard(){
    if(session)session.pending=null;
    review.hidden=true;diff.replaceChildren();error.textContent='';
    $('#gh-review-title').textContent=$('#gh-reason').textContent='';
  }
  const stagedList=$('#gh-staged-list'),stage=$('#gh-stage'),propose=$('#gh-propose');
  function stageLabel(){
    const previous=session.staged.get(target.value);
    stage.textContent=previous&&previous!==operation.value?'Aktion aktualisieren':previous?'Bereits vorgemerkt':'Für Commit vormerken';
    stage.disabled=session.loading||!!previous&&previous===operation.value;
    const count=session.staged.size;
    propose.textContent=count?'Vorschlag für '+count+(count===1?' Datei':' Dateien')+' erstellen':'Vorschlag erstellen';
    $('#gh-disclosure').textContent=count?
      'Nur die vorgemerkten Dateien gehören zu diesem Commit. Die KI erhält den Auftrag, die Pfade und den vollständigen Text der bestehenden Dateien.':
      'Für mehrere Dateien jede Aktion einzeln vormerken. Ohne Liste gilt der Auftrag für den Pfad oben. Die KI erhält den Pfad, den Auftrag und bei vorhandenen Dateien den vollständigen Text.';
  }
  function refreshStage(){
    const s=session;
    stagedList.replaceChildren();
    $('#gh-staged').hidden=!s.staged.size;
    $('#gh-count').textContent='Für den Commit · '+s.staged.size+' von 6';
    for(const [name,op] of s.staged){
      const row=document.createElement('div'),label=document.createElement('span');
      row.className='gh-row';
      label.textContent=labels[op]+' · '+name;
      label.toggleAttribute('data-delete',op==='delete');
      const remove=button('×',()=>{s.staged.delete(name);discard();refreshStage()});
      remove.setAttribute('aria-label',name+' aus Commit entfernen');
      remove.disabled=!!s.loading;
      row.append(label,remove);stagedList.append(row);
    }
    editor.hidden=!operation.options.length&&!s.staged.size;
    stageLabel();
  }
  function changeMode(){
    if(!session.staged.size)discard();
    const create=operation.value==='create';
    target.readOnly=!create;
    target.value=create?session.stack.slice(1).map(folder=>folder.name+'/').join(''):session.current?.path||'';
    stageLabel();
  }
  function editorUI(){
    const s=session,grant=s?.grants?.[s.repo?.toLowerCase()];
    editor.hidden=true;operation.replaceChildren();target.value='';
    if(!s?.staged.size)discard();
    if(s?.task||!grant||browser.hidden)return;
    for(const key of ['edit','create','delete']){
      if(grant[key]&&(key==='create'||s.current))operation.add(new Option(labels[key],key));
    }
    $('#gh-candidate').hidden=!operation.options.length;
    const selected=s.staged.get(s.current?.path);
    if(selected&&selected!=='create')operation.value=selected;
    changeMode();refreshStage();
  }
  operation.onchange=changeMode;
  target.oninput=()=>{if(!session.staged.size)discard();stageLabel()};
  instruction.oninput=discard;
  stage.onclick=()=>{
    const name=target.value,files=session.staged;
    if(!name.trim()||name.endsWith('/')){error.textContent='Gib einen vollständigen Dateipfad an.';return}
    if(files.size>=6&&!files.has(name)){error.textContent='Pro Commit sind bis zu sechs Dateien möglich.';return}
    files.set(name,operation.value);discard();refreshStage();
    if(operation.value==='create'){target.focus();target.select()}
  };
  $('#gh-clear-stage').onclick=()=>{session.staged.clear();discard();refreshStage()};
  $('#gh-discard').onclick=discard;
  function showDiff(data){
    const p=session.pending=data.proposal;
    const files=p.files||[p],reviews=data.reviews||[data];
    const deleting=files.filter(f=>f.operation==='delete').length;
    $('#gh-review-title').textContent=p.repo+' · '+p.branch+' · '+p.commit.slice(0,12)+'\n'+
      (files.length===1?'Eine Datei':files.length+' Dateien')+' · ein Commit'+(deleting?' · '+deleting+' zu löschen':'');
    $('#gh-reason').textContent='− Entfernt · + Hinzugefügt';
    diff.replaceChildren();
    files.forEach(({path,operation},i)=>{
      const {hunks,reason}=reviews[i];
      const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');
      summary.textContent=labels[operation]+' · '+path;
      summary.toggleAttribute('data-delete',operation==='delete');
      details.append(summary);details.open=true;
      if(reason){
        const note=document.createElement('small');note.textContent=reason;details.append(note);
      }
      pre.tabIndex=0;
      function line(value,kind){
        const span=document.createElement('span');span.className=kind;span.textContent=value;pre.append(span);
      }
      for(const hunk of hunks){
        line('@@ −'+hunk.oldStart+' +'+hunk.newStart+' @@','range');
        let group='',text='';
        for(const row of hunk.lines){
          const kind=row.startsWith('+')?'plus':row.startsWith('-')?'minus':'context';
          if(group&&group!==kind){line(text,group);text=''}
          group=kind;text+=row+'\n';
        }
        if(text)line(text,group);
      }
      if(!hunks.length)line('Leere Datei wird gelöscht.','minus');
      details.append(pre);diff.append(details);
    });
    save.toggleAttribute('data-delete',!!deleting);
    save.textContent=files.length===1?(deleting?'Löschung auf GitHub bestätigen':'Auf GitHub speichern'):
      files.length+' Dateien in einem Commit speichern'+(deleting?' (inkl. Löschung)':'');
    review.hidden=false;review.scrollIntoView({block:'start'});
  }
  async function editTask(fn){
    const s=session;
    if(!s||s.loading)return;
    lock(true);
    try{await fn(s)}
    catch(e){if(session===s)error.textContent=e.name==='TimeoutError'?'Zeitüberschreitung. Prüfe vor dem Wiederholen den Stand auf GitHub.':e.message}
    finally{if(session===s)lock(false)}
  }
  propose.onclick=()=>editTask(async s=>{
    discard();
    if((!s.staged.size&&!target.value.trim())||!instruction.value.trim())throw new Error('Gib einen Dateipfad und einen Auftrag ein.');
    const scope=s.staged.size?{files:Array.from(s.staged,([path,operation])=>({path,operation}))}:
      {path:target.value,operation:operation.value};
    error.textContent='Prüfe die Auswahl und erstelle den Vorschlag …';
    const data=await read(s,'propose',{repo:s.repo,branch:s.ref,commit:s.commit,...scope,instruction:instruction.value,model:cfg.model});
    error.textContent='';showDiff(data);
  });
  save.onclick=()=>editTask(async s=>{
    const p=s.pending;
    if(!p)return;
    const entries=(p.files||[p]).map(f=>labels[f.operation]+' · '+f.path).join('\n');
    if(!await showNotice('Commit auf GitHub speichern?',p.repo+' · '+p.branch+'\n\n'+entries+'\n\nDieser Commit kann eine Veröffentlichung auslösen.','Commit speichern'))return;
    if(session!==s||s.pending!==p)return;
    error.textContent='Speichere Commit …';
    const {oid}=await read(s,'commit',{...p,confirmed:true});
    const result=$('#gh-result');
    resetView(s);repo.value=p.repo;branch.value=p.branch;
    result.href='https://github.com/'+p.repo+'/commit/'+oid;result.textContent='Gespeichert · Commit '+oid.slice(0,12)+' auf GitHub ansehen';
    result.hidden=false;note('Öffne das Repository erneut für den aktualisierten Stand.');
  });


  function note(message,error=false){
    status.textContent=message;
    status.toggleAttribute('data-error',error);
  }
  function button(label,fn){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.onclick=fn;
    return b;
  }
  function clearPreview(){
    file.textContent='Datei für die Vorschau öffnen';
    code.textContent='';code.hidden=pick.hidden=link.hidden=true;
    link.removeAttribute('href');
    if(session)session.current=null;
    editorUI();
  }
  function clearTree(){
    session?.staged.clear();stagedList.replaceChildren();instruction.value='';
    info.hidden=browser.hidden=true;
    for(const node of [path,list,selection,$('#gh-label'),$('#gh-title'),$('#gh-commit')])node.replaceChildren();
    $('#gh-commit').removeAttribute('href');
    clearPreview();
    add.disabled=true;add.textContent='In Chatentwurf übernehmen';
  }
  function close(){
    session?.task?.finish();
    clearInterval(session?.poll);
    session?.controller.abort();session=null;
    repos.replaceChildren();rights.hidden=access.hidden=true;user.textContent='GitHub-Konto';announce('');
    login.hidden=logout.hidden=$('#gh-result').hidden=true;$('#gh-result').removeAttribute('href');
    clearTree();note('');repo.value=branch.value='';
    dialog.close();$('#toolsToggle').focus();
  }
  $('#gh-close').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close()};
  $('#github-tool').onclick=()=>pluginPickers.github();
  pluginPickers.github=async task=>{
    showTools(false);
    session={task,owner:curId,destination:docs,controller:new AbortController(),chosen:new Map(),staged:new Map(),cache:new Map(),choices:[],grants:{}};
    pluginView(dialog,task,close);
    for(const control of form.elements)control.disabled=false;
    example.disabled=false;
    note('Öffne ein Repository oder probiere es mit dem Quellcode von Nemo Chat aus.');
    dialog.showModal();repo.focus();
    announce('Prüfe GitHub-Anmeldung …');await accountTask(statusCheck);
    if(task?.repo&&session?.task===task){repo.value=task.repo;form.requestSubmit()}
  };

  function update(){
    const {chosen,current,loading}=session;
    selection.replaceChildren();
    for(const name of chosen.keys()){
      const remove=button(name+' ×',()=>{chosen.delete(name);update()});
      remove.setAttribute('aria-label',name+' entfernen');remove.disabled=loading;
      selection.append(remove);
    }
    const count=chosen.size;
    add.textContent=(session.task?'Dateien für Antwort freigeben':'In Chatentwurf übernehmen')+(count?' ('+count+')':'');
    add.disabled=loading||!count;
    if(current){
      pick.textContent=chosen.has(current.path)?'Aus Chat-Auswahl entfernen':
        current.text.length>CAP?'Auszug für Chat auswählen ('+CAP.toLocaleString('de-DE')+' Zeichen)':'Für Chat auswählen';
      pick.disabled=loading;
    }
  }
  function lock(value){
    session.loading=value;
    for(const el of [...form.elements,example,...browser.querySelectorAll('button:not([data-link])')])el.disabled=value;
    for(const el of dialog.querySelectorAll('#gh-account button,#gh-account select,#gh-account input,#gh-edit button,#gh-edit input,#gh-edit textarea,#gh-edit select'))el.disabled=value;
    updateRights();update();stageLabel();
  }
  async function run(label,fn){
    const s=session;
    if(!s||s.loading)return;
    lock(true);note(label);
    try{await fn(s)}
    catch(error){
      if(session===s)note(error.name==='TimeoutError'?'Der Abruf dauert zu lange. Bitte erneut versuchen.':error.message,true);
    }finally{if(session===s)lock(false)}
  }
  async function read(s,action,options,isAccount=false){
    const cacheKey=['file','tree'].includes(action)?[options.repo,action,options.oid].join(':'):null;
    if(cacheKey&&s.cache.has(cacheKey))return s.cache.get(cacheKey);
    if(!isAccount&&s.retryAt>Date.now())throw new Error('GitHub-Pause bis '+new Date(s.retryAt).toLocaleTimeString('de-DE')+'.');
    const res=await nemoFetch('/api/github'+(isAccount?'/account':''),{method:'POST',headers:{'Content-Type':'application/json'},
      signal:AbortSignal.any([s.controller.signal,AbortSignal.timeout(action==='propose'?155000:30000)]),
      body:JSON.stringify({...options,action,connected:!!s.login})});
    if(res.status===401)throw new Error('Melde dich erneut bei Nemo an.');
    const data=await res.json();
    s.controller.signal.throwIfAborted();
    if(data.retryAt)s.retryAt=data.retryAt;
    if(data.retryAt)throw new Error(data.error+' Erneut versuchen ab '+new Date(data.retryAt).toLocaleTimeString('de-DE')+'.'+(!s.login?' Eine GitHub-Anmeldung kann helfen.':''));
    if(!res.ok)throw new Error(data.error||'Abruf fehlgeschlagen.');
    if(cacheKey){
      if(s.cache.size>=16)s.cache.delete(s.cache.keys().next().value);
      s.cache.set(cacheKey,data);
    }
    return data;
  }

  function folderStatus(){
    const {entries,truncated}=session.stack.at(-1);
    note(truncated?'GitHub hat die Ordnerliste gekürzt.':entries.length===0?'Leerer Ordner':
      entries.length===1?'Ein Eintrag':entries.length+' Einträge');
  }
  function folder(){
    const s=session;
    clearPreview();list.replaceChildren();path.replaceChildren();
    s.stack.forEach(({name},i)=>{
      if(i)path.append(' / ');
      const crumb=button(name,()=>{s.stack.length=i+1;folder()});
      if(i===s.stack.length-1)crumb.setAttribute('aria-current','page');
      path.append(crumb);
    });
    const entries=s.stack.at(-1).entries;
    entries.sort((a,b)=>Number(b.kind==='tree')-Number(a.kind==='tree')||a.name.localeCompare(b.name,'de',{numeric:true}));
    for(const entry of entries){
      const directory=entry.kind==='tree';
      const row=button('',()=>directory?openFolder(entry):preview(entry,row));
      const name=document.createElement('span'),size=document.createElement('small');
      name.textContent=entry.name;
      size.textContent=directory?'›':entry.kind==='link'?'Verweis':Math.ceil(entry.size/1024)+' KB';
      row.append(directory?'📁':'▤',name,size);
      if(entry.kind==='link'){row.disabled=true;row.dataset.link='';row.title='Unterprojekte und symbolische Links werden nicht geöffnet.'}
      list.append(row);
    }
    folderStatus();list.scrollTop=0;update();
  }
  function openFolder(entry){
    return run('Lade Ordner …',async s=>{
      const data=await read(s,'tree',{repo:s.repo,oid:entry.oid});
      s.stack.push({...data,name:entry.name});folder();
    });
  }
  function preview(entry,row){
    const s=session;
    clearPreview();
    list.querySelector('[aria-current]')?.removeAttribute('aria-current');
    row.setAttribute('aria-current','true');
    const parts=[...s.stack.slice(1).map(d=>d.name),entry.name],name=parts.join('/');
    file.textContent=name;
    link.href='https://github.com/'+s.repo+'/blob/'+s.commit+'/'+parts.map(encodeURIComponent).join('/');
    link.hidden=false;
    if(entry.size>512*1024)return note('Dateien über 512 KiB kannst du direkt auf GitHub ansehen.');
    if(entry.size===0){s.current={path:name,text:''};editorUI();return note('Die Datei ist leer.')}
    return run('Lade Vorschau …',async current=>{
      const {text}=current.chosen.get(name)||await read(current,'file',{repo:current.repo,oid:entry.oid});
      current.current={path:name,text};editorUI();
      code.textContent=text;code.hidden=pick.hidden=false;code.scrollTop=0;
      note(text.length>CAP?'Für den Chat werden nur die ersten '+CAP.toLocaleString('de-DE')+' Zeichen übernommen.':'Textvorschau · '+text.length.toLocaleString('de-DE')+' Zeichen');
    });
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const s=session;
    const name=repositoryName(repo.value),ref=branch.value.trim();
    if(!name)return note('Gib Besitzer/Repository oder den vollständigen GitHub-Link zur Projektstartseite ein.',true);
    if(session.login&&!session.grants[name.toLowerCase()]?.read)return note('Wähle das Repository oben aus und speichere zuerst die Leserechte.',true);
    if((session.chosen.size||session.staged.size||session.pending)&&!await confirmRemoval('Neuen Stand öffnen?','Die aktuelle Auswahl und der Änderungsvorschlag werden verworfen.','Verwerfen und öffnen'))return;
    if(session!==s)return;
    void run('Lade Ausgangscommit und Dateibaum …',async s=>{
      const root=await read(s,'open',{repo:name,branch:ref});
      clearTree();s.chosen.clear();
      $('#gh-result').hidden=true;
      s.repo=name;s.commit=root.commit;s.ref=root.ref;s.stack=[{...root,name:'Start'}];
      $('#gh-label').textContent=name+' · '+root.ref;
      const anchor=$('#gh-commit');
      anchor.textContent=root.commit.slice(0,12);anchor.title=root.commit;
      anchor.href='https://github.com/'+name+'/commit/'+root.commit;
      $('#gh-title').textContent=root.title;
      info.hidden=browser.hidden=false;folder();
    });
  };
  example.onclick=()=>{repo.value='hackguy101010/nemoChat';branch.value='';form.requestSubmit()};
  pick.onclick=()=>{
    const {current,chosen}=session;
    if(!current)return;
    if(chosen.has(current.path))chosen.delete(current.path);
    else if(chosen.size>=6)return note('Wähle höchstens sechs Dateien pro Übernahme.',true);
    else chosen.set(current.path,current);
    update();folderStatus();
  };
  add.onclick=async()=>{
    const s=session;
    if(!s?.chosen.size||s.loading)return;
    if(s.owner!==curId||s.destination!==docs)return note('Der Chat hat gewechselt. Öffne GitHub im gewünschten Chat erneut.',true);
    if(s.task){
      s.task.finish([s.repo+'@'+s.commit,...Array.from(s.chosen.values(),file=>file.path+'\n'+file.text)].join('\n\n'));
      close();return;
    }
    if(canAddRemark())return note('Bitte warte bis zum Ende der laufenden Antwort.',true);
    if((s.staged.size||s.pending)&&!await confirmRemoval('Änderungen verwerfen?','Nur die Chat-Auswahl wird übernommen. Die vorgemerkten Änderungen gehen verloren.','Verwerfen und übernehmen'))return;
    if(session!==s||s.owner!==curId||s.destination!==docs)return;
    for(const {path:name,text} of s.chosen.values()){
      const source=s.repo+'@'+s.commit+'/'+name;
      if(docs.some(d=>d.github===source))continue;
      docs.push({name:name.replace(/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'_')+(/\.txt$/i.test(name)?'':'.txt'),
        type:'text/plain',text:text.slice(0,CAP),cut:text.length>CAP,github:source,fileId:crypto.randomUUID()});
    }
    close();selectTool('chat');chips();setBtn();$('#t').focus();
  };
})();
