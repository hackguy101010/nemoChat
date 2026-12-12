// An open view is a snapshot. All further reads use immutable tree and blob IDs.
;(()=>{
  const dialog=$('#github-dialog'),repo=$('#gh-repo'),branch=$('#gh-branch'),form=$('#gh-form');
  const status=$('#gh-status'),info=$('#gh-info'),browser=$('#gh-browser'),list=$('#gh-list');
  const path=$('#gh-path'),code=$('#gh-code'),file=$('#gh-file'),link=$('#gh-link');
  const pick=$('#gh-pick'),selection=$('#gh-selection'),add=$('#gh-add'),example=$('#gh-example');
  let session;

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
  }
  function clearTree(){
    info.hidden=browser.hidden=true;
    for(const node of [path,list,selection,$('#gh-label'),$('#gh-title'),$('#gh-commit')])node.replaceChildren();
    $('#gh-commit').removeAttribute('href');
    clearPreview();
    add.disabled=true;add.textContent='In Chatentwurf übernehmen';
  }
  function close(){
    session?.controller.abort();session=null;
    clearTree();note('');repo.value=branch.value='';
    dialog.close();$('#toolsToggle').focus();
  }
  $('#gh-close').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close()};
  $('#github-tool').onclick=()=>{
    showTools(false);
    session={owner:curId,destination:docs,controller:new AbortController(),chosen:new Map()};
    for(const control of form.elements)control.disabled=false;
    example.disabled=false;
    note('Öffne ein Repository oder probiere es mit dem Quellcode von Nemo Chat aus.');
    dialog.showModal();repo.focus();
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
    add.textContent='In Chatentwurf übernehmen'+(count?' ('+count+')':'');
    add.disabled=loading||!count;
    if(current){
      pick.textContent=chosen.has(current.path)?'Auswahl entfernen':
        current.text.length>CAP?'Auszug auswählen ('+CAP.toLocaleString('de-DE')+' Zeichen)':'Auswählen';
      pick.disabled=loading;
    }
  }
  function lock(value){
    session.loading=value;
    for(const el of [...form.elements,example,...browser.querySelectorAll('button:not([data-link])')])el.disabled=value;
    update();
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
  async function read(s,action,options){
    const res=await fetch('/api/github',{method:'POST',headers:{'Content-Type':'application/json',authorization:'Bearer '+cfg.pw},
      signal:AbortSignal.any([s.controller.signal,AbortSignal.timeout(30000)]),body:JSON.stringify({action,...options})});
    if(res.status===401)throw new Error('Prüfe dein Nemo-Passwort in den Einstellungen.');
    const data=await res.json();
    s.controller.signal.throwIfAborted();
    if(!res.ok)throw new Error(data.error||'Abruf fehlgeschlagen.');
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
    if(entry.size===0)return note('Die Datei ist leer.');
    return run('Lade Vorschau …',async current=>{
      const {text}=current.chosen.get(name)||await read(current,'file',{repo:current.repo,oid:entry.oid});
      current.current={path:name,text};
      code.textContent=text;code.hidden=pick.hidden=false;code.scrollTop=0;
      note(text.length>CAP?'Für den Chat werden nur die ersten '+CAP.toLocaleString('de-DE')+' Zeichen übernommen.':'Textvorschau · '+text.length.toLocaleString('de-DE')+' Zeichen');
    });
  }
  form.onsubmit=e=>{
    e.preventDefault();
    const name=repositoryName(repo.value),ref=branch.value.trim();
    if(!name)return note('Gib Besitzer/Repository oder den vollständigen GitHub-Link zur Projektstartseite ein.',true);
    if(session.chosen.size&&!confirm('Beim Öffnen eines neuen Stands wird die Dateiauswahl verworfen. Fortfahren?'))return;
    void run('Lade Ausgangscommit und Dateibaum …',async s=>{
      const root=await read(s,'open',{repo:name,branch:ref});
      clearTree();s.chosen.clear();
      s.repo=name;s.commit=root.commit;s.stack=[{...root,name:'Start'}];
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
  add.onclick=()=>{
    const s=session;
    if(!s?.chosen.size||s.loading)return;
    if(s.owner!==curId||s.destination!==docs)return note('Der Chat hat gewechselt. Öffne GitHub im gewünschten Chat erneut.',true);
    if(canAddRemark())return note('Bitte warte bis zum Ende der laufenden Antwort.',true);
    for(const {path:name,text} of s.chosen.values()){
      const source=s.repo+'@'+s.commit+'/'+name;
      if(docs.some(d=>d.github===source))continue;
      docs.push({name:name.replace(/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,'_')+(/\.txt$/i.test(name)?'':'.txt'),
        type:'text/plain',text:text.slice(0,CAP),cut:text.length>CAP,github:source,fileId:crypto.randomUUID()});
    }
    close();selectTool('chat');chips();setBtn();$('#t').focus();
  };
})();
