// The vault has no network API. Only an approved login leaves this closure.
const passwordVault=(()=>{
  const dialog=$('#vault'),el=id=>dialog.querySelector('#vault-'+id);
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  const idle=5*60*1000,grants=new Map();
  const channel=window.BroadcastChannel?new BroadcastChannel(nemoStorageName('nemo-vault')):null;
  let database,session=null,view=null,timer,maskTimer;

  function openDatabase(){
    return database??=new Promise((resolve,reject)=>{
      const request=indexedDB.open(nemoStorageName('nemo-vault'),1);
      request.onupgradeneeded=()=>request.result.createObjectStore('vault');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>{database=null;reject(request.error)};
    });
  }
  // Compare revisions inside the same transaction so two tabs cannot overwrite each other.
  async function storage(change){
    const db=await openDatabase();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('vault',change?'readwrite':'readonly');
      const store=tx.objectStore('vault'),read=store.get('data');
      read.onsuccess=()=>{
        if(!change)return;
        if(read.result?.revision!==change.expected){tx.abort();return}
        store.put(change.value,'data');
      };
      tx.oncomplete=()=>resolve(read.result);
      tx.onabort=()=>reject(tx.error||Error('conflict'));
    });
  }
  async function derive(password,salt){
    const base=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey']);
    return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},base,
      {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  }
  const algorithm=row=>({name:'AES-GCM',iv:row.iv,additionalData:encoder.encode('nemo-vault:v1:'+row.revision)});
  async function decrypt(key,row){
    if(row.version!==1)throw Error('version');
    const bytes=await crypto.subtle.decrypt(algorithm(row),key,row.data);
    return JSON.parse(decoder.decode(bytes));
  }
  async function persist(v,key,salt,entries){
    const row={version:1,salt,revision:crypto.randomUUID(),iv:crypto.getRandomValues(new Uint8Array(12))};
    row.data=await crypto.subtle.encrypt(algorithm(row),key,encoder.encode(JSON.stringify(entries)));
    if(view!==v||!dialog.open)return;
    await storage({expected:v.row?.revision,value:row});
    channel?.postMessage('changed');
    if(view!==v||!dialog.open){lock();return}
    v.row=row;
    activate(v,key,entries);
  }
  function activate(v,key,entries){
    session={key,revision:v.row.revision};
    v.entries=entries;
    touch();
    showList();
  }
  function touch(){
    if(!session)return;
    clearTimeout(timer);
    session.expires=Date.now()+idle;
    timer=setTimeout(lock,idle);
    $('#vault-state').textContent='Entsperrt';
  }
  function unlocked(){
    if(session&&session.expires<=Date.now())lock();
    return !!session;
  }
  function lock(){
    clearTimeout(timer);session=null;grants.clear();
    $('#vault-state').textContent='Gesperrt';
    close();
  }
  if(channel)channel.onmessage=lock;
  addEventListener('pagehide',lock);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)reveal(false);
    unlocked();
  });
  for(const type of ['pointerdown','keydown','input'])dialog.addEventListener(type,()=>{
    if(unlocked())touch();
  });
  function reveal(visible){
    clearTimeout(maskTimer);
    el('password').type=visible?'text':'password';
    el('show').textContent=visible?'Verbergen':'Anzeigen';
    el('show').setAttribute('aria-pressed',String(visible));
    if(visible)maskTimer=setTimeout(()=>reveal(false),30000);
  }
  function clearFields(){
    el('unlock').reset();el('edit').reset();
    reveal(false);
    el('selected').textContent=el('selected-site').textContent=el('recipient').textContent='';
    el('list').replaceChildren();el('grants').replaceChildren();
    el('error').textContent='';
  }
  function close(result=null){
    const v=view;view=null;
    v?.confirmation?.abort();
    dialog.removeAttribute('aria-busy');
    if(dialog.open)dialog.close();
    clearFields();el('search').value='';
    el('origin').textContent=el('purpose').textContent='';
    v?.request?.signal?.removeEventListener('abort',cancel);
    v?.resolve(result);
  }
  function cancel(){close()}
  dialog.addEventListener('close',()=>{if(!dialog.open&&view)close()});
  dialog.oncancel=e=>{e.preventDefault();cancel()};
  el('lock').onclick=lock;
  el('close').onclick=()=>close(view?.request?{denied:true}:null);
  function screen(id){
    clearFields();
    for(const name of ['unlock','entries','edit','review'])el(name).hidden=name!==id;
    el('lock').hidden=!session;
    el('close').textContent=view.request?'Ablehnen':'Schließen';
    dialog.querySelector('.sheet-body').scrollTop=0;
  }
  function error(message){
    el('error').textContent=message;
    el('error').scrollIntoView({block:'nearest'});
  }
  async function run(fn){
    const v=view;
    if(!v||v.busy)return;
    v.busy=true;
    el('error').textContent='';
    dialog.setAttribute('aria-busy','true');
    try{await fn(v)}
    catch(e){
      if(view!==v)return;
      if(e.message==='conflict'){lock();showNotice('Passwortmanager','Der Tresor wurde in einem anderen Tab geändert. Öffne ihn erneut.')}
      else error('Der Tresor ist nicht verfügbar. Prüfe den lokalen Browserspeicher.');
    }finally{
      v.busy=false;
      if(view===v)dialog.removeAttribute('aria-busy');
    }
  }
  function open(request){
    if(view||request?.signal?.aborted)return Promise.resolve(null);
    unlocked();
    return new Promise(resolve=>{
      view={request,resolve};
      request?.signal?.addEventListener('abort',cancel,{once:true});
      el('destination').hidden=!request;
      if(request){
        el('origin').textContent=request.site;
        el('purpose').textContent='Anmeldung im Cloud-Browser · '+(request.agent?request.agent+' · Nur für diesen Schritt':request.chat?'Chat „'+(cur()?.title||'Aktueller Chat')+'“':'Manuelle Sitzung');
      }
      screen('');dialog.showModal();
      run(async v=>{
        const row=await storage();
        if(view!==v)return;
        v.row=row;
        if(session&&session.revision===row?.revision){
          const current=session,entries=await decrypt(current.key,row);
          if(view===v&&session===current)activate(v,current.key,entries);
          return;
        }
        grants.clear();session=null;
        $('#vault-state').textContent='Gesperrt';
        screen('unlock');
        el('intro').textContent=row?'Entsperre deinen lokalen Tresor.':'Lege einen verschlüsselten Tresor in diesem Browser an. Das Masterpasswort bleibt auf deinem Gerät.';
        el('register').hidden=!!row;
        el('repeat').required=!row;
        el('unlock-action').textContent=row?'Entsperren':'Tresor erstellen';
        el('master').focus();
      });
    });
  }
  $('#vault-open').onclick=()=>open();
  el('unlock').onsubmit=e=>{
    e.preventDefault();
    run(async v=>{
      const pass=el('master').value;
      if(!v.row&&pass.length<12)return error('Verwende mindestens 12 Zeichen.');
      if(!v.row&&pass!==el('repeat').value)return error('Die Masterpasswörter stimmen nicht überein.');
      el('unlock').reset();
      const salt=v.row?.salt||crypto.getRandomValues(new Uint8Array(16));
      const key=await derive(pass,salt);
      if(view!==v)return;
      if(!v.row)return persist(v,key,salt,[]);
      let entries;
      try{entries=await decrypt(key,v.row)}
      catch{
        if(view===v){error('Masterpasswort falsch oder Tresor beschädigt.');el('master').focus()}
        return;
      }
      if(view===v)activate(v,key,entries);
    });
  };
  function row(title,subtitle,actions){
    const box=document.createElement('div'),label=document.createElement('div');
    box.className='vault-row';
    const name=document.createElement('strong'),detail=document.createElement('small');
    name.textContent=title;detail.textContent=subtitle;
    label.append(name,detail);box.append(label);
    for(const [text,fn,style] of actions){
      const button=document.createElement('button');
      button.type='button';button.textContent=text;button.className=style||'';
      button.onclick=()=>{if(view&&!view.busy&&unlocked())fn()};
      box.append(button);
    }
    return box;
  }
  function render(){
    const {entries,request}=view;
    const search=el('search').value.toLowerCase().trim(),list=el('list');
    list.replaceChildren();el('grants').replaceChildren();
    for(const entry of entries){
      if(request&&entry.site!==request.site)continue;
      if(!(entry.site+' '+entry.account).toLowerCase().includes(search))continue;
      const actions=request?[['Auswählen',()=>review(entry),'p']]:
        [['Bearbeiten',()=>edit(entry)],['Löschen',()=>remove(entry),'vault-danger']];
      list.append(row(entry.account,entry.site,actions));
    }
    if(!list.children.length){
      const p=document.createElement('p');p.className='vault-empty';
      p.textContent=search?'Keine Treffer.':request?'Kein Zugang für diese Website.':'Noch keine Zugänge gespeichert.';
      list.append(p);
    }
    if(request)return;
    for(const [id,g] of grants){
      const entry=entries.find(x=>x.id===g.id);
      if(!entry)continue;
      if(!el('grants').children.length){
        const title=document.createElement('h4');title.textContent='Aktive Chatfreigaben';el('grants').append(title);
      }
      const chat=chats.find(c=>c.id===g.chat)?.title||'Nicht verfügbar';
      el('grants').append(row(entry.account+' · '+entry.site,'Anmeldung · '+chat+' · '+(modelNames.get(g.model)||g.model),
        [['Widerrufen',()=>{grants.delete(id);render()},'vault-danger']]));
    }
  }
  function showList(){
    view.selected=null;screen('entries');el('search').value='';render();
  }
  el('search').oninput=render;
  for(const button of dialog.querySelectorAll('.vault-back'))button.onclick=()=>{if(view&&!view.busy)showList()};
  function edit(entry){
    screen('edit');view.selected=entry;
    el('site').value=entry?.site||view.request?.site||'';
    el('site').readOnly=!!(entry||view.request);
    el('account').value=entry?.account||'';
    el('password').value=entry?.password||'';
    (el('site').readOnly?el('account'):el('site')).focus();
  }
  el('add').onclick=()=>{if(view&&!view.busy&&unlocked())edit()};
  el('show').onclick=()=>{if(unlocked())reveal(el('password').type==='password')};
  el('generate').onclick=()=>{
    if(!unlocked())return;
    reveal(false);
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    el('password').value=Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>alphabet[n&63]).join('');
  };
  function revoke(id){
    for(const [key,g] of grants)if(g.id===id)grants.delete(key);
  }
  function remove(entry){
    run(async v=>{
      v.confirmation=new AbortController();
      if(!await confirmRemoval('Zugang löschen?',entry.account+' · '+entry.site+'\nAuch die Chatfreigaben für diesen Zugang werden entfernt.','Löschen',v.confirmation.signal))return;
      if(view!==v||!unlocked())return;
      revoke(entry.id);
      await persist(v,session.key,v.row.salt,v.entries.filter(x=>x.id!==entry.id));
    });
  }
  el('edit').onsubmit=e=>{
    e.preventDefault();
    run(async v=>{
      if(!unlocked())return;
      const raw=el('site').value.trim(),account=el('account').value.trim();
      let url;
      try{url=new URL(raw.includes('://')?raw:'https://'+raw)}catch{}
      if(!url||url.protocol!=='https:'||url.port||url.username||url.password||!url.hostname.includes('.')||
        url.pathname!=='/'||url.search||url.hash||/[\s\\]/.test(raw))
        return error('Gib nur die HTTPS-Website an, z. B. https://www.beispiel.de');
      const site=url.origin;
      if(!account)return error('Gib einen Nutzernamen oder eine E-Mail-Adresse ein.');
      if((v.request&&site!==v.request.site)||(v.selected&&site!==v.selected.site))return error('Die Website hat sich geändert.');
      const id=v.selected?.id||crypto.randomUUID();
      if(v.entries.some(x=>x.id!==id&&x.site===site&&x.account===account))return error('Dieses Konto ist bereits gespeichert.');
      const entry={id,site,account,password:el('password').value};
      revoke(id);
      await persist(v,session.key,v.row.salt,[entry,...v.entries.filter(x=>x.id!==id)]);
    });
  };

  // A grant is a pointer, never a password. It lives only in this unlocked tab.
  const scope=({chat,site,model})=>JSON.stringify([chat,site,model,'login']);
  function review(entry){
    screen('review');view.selected=entry;
    el('selected').textContent=entry.account;
    el('selected-site').textContent=entry.site;
    el('recipient').textContent=view.request.recipient+' erhält die sichtbaren Kontoinhalte für den Auftrag. Das Passwort wird nicht als Modelleingabe verwendet.';
    el('chat').hidden=!view.request.chat||!!view.request.agent;
    el('scope').hidden=el('chat').hidden;
    el('close').focus();
  }
  function approve(remember){
    const v=view;
    if(!v?.request||!v.selected||el('review').hidden||v.request.signal.aborted||!unlocked())return;
    if(v.request.site!==v.selected.site||v.request.chat!==curId||remember&&(!v.request.chat||v.request.agent))return;
    close({id:v.selected.id,revision:v.row.revision,remember});
  }
  el('once').onclick=()=>approve(false);
  el('chat').onclick=()=>approve(true);
  async function login(request,choice){
    const key=scope(request),grant=choice||grants.get(key);
    if(request.agent&&(!choice||choice.remember))return null;
    if(!grant||!unlocked()||request.signal.aborted||request.chat!==curId)return null;
    const current=session;
    const row=await storage();
    if(row?.revision!==current.revision||choice&&choice.revision!==row.revision)return null;
    const entries=await decrypt(current.key,row);
    if(session!==current||!unlocked()||request.signal.aborted||curId!==request.chat||!choice&&grants.get(key)!==grant)return null;
    const entry=entries.find(x=>x.id===grant.id&&x.site===request.site);
    if(!entry)return null;
    return {
      secret:{account:entry.account,password:entry.password},
      complete(ok){
        if(!ok){if(grants.get(key)===grant)grants.delete(key);return}
        if(session===current&&choice?.remember&&request.chat&&request.chat===curId&&!request.signal.aborted)
          grants.set(key,{id:entry.id,chat:request.chat,model:request.model});
      }
    };
  }
  function dropChat(chat){
    for(const [id,g] of grants)if(g.chat===chat)grants.delete(id);
  }
  return {open,login,dropChat};
})();
