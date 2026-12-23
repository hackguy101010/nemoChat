// The server renders the signed-in account on private pages. Keep the existing
// owner's keys intact, and give invited accounts independent browser storage.
const nemoAccount=document.documentElement.dataset.account||'owner';
const nemoMember=nemoAccount!=='owner';
const nemoOwnNvidia=nemoMember&&document.documentElement.dataset.modelAccess==='own';
const nemoStorageName=key=>nemoMember?'nemo.'+nemoAccount+'.'+key:key;
const nemoStorage={
  getItem:key=>localStorage.getItem(nemoStorageName(key)),
  setItem:(key,value)=>localStorage.setItem(nemoStorageName(key),value),
  removeItem:key=>localStorage.removeItem(nemoStorageName(key))
};
// Set the page colors before the first paint, including login and standalone tasks.
const nemoTheme=(()=>{
  const system=matchMedia('(prefers-color-scheme: dark)');
  let mode='system';
  function paint(){
    const dark=mode==='dark'||(mode==='system'&&system.matches);
    document.documentElement.dataset.theme=dark?'dark':'light';
    const meta=document.querySelector('meta[name="theme-color"]');
    if(meta)meta.content=dark?'#0E1217':'#F3F5F8';
  }
  function apply(value){
    mode=value==='light'||value==='dark'?value:'system';
    paint();
  }
  try{mode=JSON.parse(nemoStorage.getItem('nc.cfg'))?.theme}catch{}
  apply(mode);
  system.addEventListener('change',paint);
  document.addEventListener('DOMContentLoaded',paint);
  return apply;
})();

(() => {
  // Only authenticated pages know the correct namespace. A pre-v30.7 tab
  // can still recreate either key. Never enumerate storage or edit messages.
  if(document.documentElement.dataset.account){
    const retired=['nc.assistant.grants.v1','nc.assistant.v1'].map(nemoStorageName);
    const pending=new Set();
    const discard=key=>{
      try{localStorage.removeItem(key);pending.delete(key)}
      catch{pending.add(key)}
    };
    retired.forEach(discard);
    addEventListener('storage',event=>{
      if(event.newValue!==null&&retired.includes(event.key))discard(event.key);
    });
    // Retry only failed deletions when the browser allows storage again.
    // Keep key names only, never read or copy the retired data.
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden)pending.forEach(discard);
    });
  }
  // A legacy tab can write the password back after migration. Read the latest
  // value instead of restoring an older snapshot from the storage event.
  function removeLegacyPassword(){
    let raw,cfg;
    try{raw=nemoStorage.getItem('nc.cfg')}catch{return}
    const unchanged=()=>{try{return nemoStorage.getItem('nc.cfg')===raw}catch{return false}};
    // Keep a newer tab's preferences even when cleaning the old record fails.
    const discard=()=>{try{if(unchanged())nemoStorage.removeItem('nc.cfg')}catch{}};
    try{cfg=JSON.parse(raw)}catch{
      if(/"pw"\s*:/.test(raw))discard();
      return;
    }
    if(!cfg||!Object.hasOwn(cfg,'pw'))return;
    delete cfg.pw;
    try{
      const clean=JSON.stringify(cfg);
      if(unchanged())nemoStorage.setItem('nc.cfg',clean);
    }catch{discard()}
  }
  removeLegacyPassword();
  // Old clients sometimes save several versions in one interaction. Reading
  // and rewriting each event can race the following write in another tab.
  // Group those events and read the latest value once. Don't keep an event
  // (which may contain a password) or postpone cleanup on every new write.
  let cleanupTimer;
  function flushCleanup(){
    if(cleanupTimer===undefined)return;
    clearTimeout(cleanupTimer);cleanupTimer=undefined;
    removeLegacyPassword();
  }
  addEventListener('storage',event=>{
    if(event.key===nemoStorageName('nc.cfg')&&event.newValue!==null&&cleanupTimer===undefined)
      cleanupTimer=setTimeout(flushCleanup,40);
  });
  addEventListener('pagehide',flushCleanup);

  const channel=window.BroadcastChannel?new BroadcastChannel('nemo-session'):null;
  if(channel)channel.onmessage=event=>{
    if(event.data==='logout'||event.data?.login&&event.data.login!==nemoAccount)location.reload();
  };
  addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  const lock=fn=>navigator.locks?navigator.locks.request('nemo-auth',fn):fn();
  const post=(action,body={},account=nemoAccount)=>fetch('/api/auth/'+action,{
    method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',keepalive:action==='invites/lock',
    headers:{'content-type':'application/json','x-nemo-auth':'1','x-nemo-account':account},
    body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
  });
  let refreshing;
  function refresh(){
    // The sign-in page does not yet know the account behind the refresh cookie.
    return refreshing??=lock(()=>post('refresh',{},document.documentElement.dataset.account||'')).finally(()=>{refreshing=null});
  }
  async function waitForRefresh(signal){
    if(!signal)return refresh();
    signal.throwIfAborted();
    // The renewal is shared. A cancelled caller must leave immediately
    // without cancelling the other requests waiting for the same cookie.
    let cancel;
    const aborted=new Promise((_,reject)=>{
      cancel=()=>reject(signal.reason);
      signal.addEventListener('abort',cancel,{once:true});
    });
    try{return await Promise.race([refresh(),aborted])}
    finally{signal.removeEventListener('abort',cancel)}
  }

  function checkAccount(response){
    if(response.status===409&&response.headers.get('x-nemo-session')==='changed')location.reload();
    return response;
  }

  // Only retry a request rejected by our own middleware, before it reached a handler.
  async function withSession(send,signal){
    signal?.throwIfAborted();
    const res=checkAccount(await send());
    if(res.status!==401||res.headers.get('x-nemo-session')!=='expired')return res;
    const renewed=await waitForRefresh(signal);
    signal?.throwIfAborted();
    if(renewed.ok)return checkAccount(await send());
    if(renewed.status===401||renewed.headers.get('x-nemo-session')==='changed')location.reload();
    return renewed.clone();
  }
  window.nemoFetch=(path,init)=>{
    const url=new URL(path,location.href);
    if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))throw Error('Ungültiger API-Pfad.');
    const headers=new Headers(init?.headers);
    headers.set('x-nemo-account',nemoAccount);
    return withSession(()=>fetch(url,{...init,headers,credentials:'same-origin',redirect:'error'}),init?.signal).catch(error=>{
      if(!(error instanceof TypeError)||init?.signal?.aborted)throw error;
      // Transport failures remain TypeErrors so saved replies can reconnect.
      throw new TypeError(navigator.onLine===false?
        'Du bist offline. Prüfe deine Internetverbindung.':
        'Nemo ist gerade nicht erreichbar. Prüfe deine Verbindung.',{cause:error});
    });
  };
  async function auth(action,body,secure=false){
    const send=()=>post(action,body);
    const res=secure?await withSession(send):checkAccount(await send());
    const data=await res.json();
    if(!res.ok)throw Object.assign(Error(data.error||'Anmeldung fehlgeschlagen.'),{status:res.status});
    return data;
  }
  const get=id=>document.getElementById(id);
  const supported=()=>window.SimpleWebAuthnBrowser?.browserSupportsWebAuthn();
  const message=e=>e.name==='NotAllowedError'||e.name==='AbortError'?'Passkey-Anfrage abgebrochen oder abgelaufen.':
    e.name==='InvalidStateError'?'Auf diesem Gerät ist bereits ein Passkey eingerichtet.':
    e.name==='Error'?e.message:'Anfrage fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.';
  const encodeKey=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  async function memberKey(password,salt){
    if(!/^[-_A-Za-z0-9]{43}$/.test(salt))throw Error('Ungültige Antwort bei der Anmeldung.');
    const bytes=Uint8Array.from(atob(salt.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
    const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:bytes,iterations:600000},key,256);
    return encodeKey(new Uint8Array(bits));
  }
  async function login(){
    const pw=get('password'),show=get('show'),status=get('notice'),username=get('username');
    const joining=location.pathname==='/einladung';
    const invitation=joining?location.hash.slice(1):'';
    if(joining){
      history.replaceState(null,'','/einladung');
      document.title='Konto erstellen · Nemo Chat';
      get('login-heading').textContent='Konto erstellen';
      get('login-intro').textContent='Deine Einladung gilt einmal. Wähle einen eigenen Benutzernamen und ein Passwort mit mindestens 15 Zeichen.';
      get('login-divider').hidden=get('passkey-login').hidden=true;
      get('password-label').textContent='Neues Passwort';
      get('username-help').textContent='3–32 Zeichen. Beginne mit einem Buchstaben (A–Z) oder einer Ziffer. Danach sind auch Punkt, Bindestrich und Unterstrich erlaubt.';
      get('signin').textContent='Konto erstellen';
      get('login-back').hidden=false;
      username.required=true;username.pattern='[a-zA-Z0-9][a-zA-Z0-9._\\-]{2,31}';
      username.oninvalid=event=>{
        event.preventDefault();
        status.textContent='Prüfe deinen Benutzernamen.';
        username.focus();
      };
      pw.autocomplete='new-password';pw.maxLength=256;pw.minLength=15;
      if(!/^[-_a-zA-Z0-9]{43}$/.test(invitation)){
        status.textContent='Öffne den vollständigen Einladungslink, um dein Konto zu erstellen.';
        get('login').hidden=true;return;
      }
    }
    if(!window.isSecureContext){
      pw.disabled=true;
      status.textContent='Öffne Nemo über HTTPS, um dich anzumelden.';
      return;
    }
    let maskTimer;
    const reveal=visible=>{
      clearTimeout(maskTimer);
      pw.type=visible?'text':'password';
      show.setAttribute('aria-pressed',String(visible));
      show.setAttribute('aria-label',visible?'Passwort ausblenden':'Passwort anzeigen');
      if(visible)maskTimer=setTimeout(()=>reveal(false),30000);
    };
    const busy=value=>{
      get('signin').disabled=get('passkey-login').disabled=show.disabled=pw.readOnly=username.readOnly=value;
      get('legacy-login').disabled=value;
      get('login').setAttribute('aria-busy',String(value));
    };
    document.addEventListener('visibilitychange',()=>{if(document.hidden)reveal(false)});
    addEventListener('pagehide',()=>{reveal(false);pw.value=''});
    const proceed=async(result)=>{
      // Check cookie acceptance before navigating, including in browsers blocking cookies.
      const account=result?.account||'owner';
      const res=await post('keys',{},account);
      if(!res.ok)throw Error(joining?
        'Dein Konto wurde erstellt. Erlaube Cookies für Nemo und melde dich mit deinem Benutzernamen und Passwort an.':
        'Anmeldung nicht bestätigt. Bitte erlaube Cookies für Nemo.');
      channel?.postMessage({login:account});
      if(joining)location.replace('/');else location.reload();
    };
    const run=async(fn,passkey=false)=>{
      reveal(false);
      pw.value='';
      busy(true);status.textContent='';
      const button=get(passkey?'passkey-login':'signin');
      const label=button.lastChild;
      const original=label.textContent;
      label.textContent=passkey?'Passkey wird geprüft …':joining?'Konto wird erstellt …':'Anmelden …';
      try{await proceed(await fn())}
      catch(e){
        label.textContent=original;
        status.textContent=message(e);busy(false);
        if(!passkey)pw.focus();
      }
    };
    show.onclick=()=>reveal(pw.type==='password');
    pw.oninvalid=event=>{
      event.preventDefault();
      if(joining&&!username.validity.valid)return;
      status.textContent=joining?'Verwende ein Passwort mit mindestens 15 Zeichen.':'Gib dein Passwort ein.';
      pw.focus();
    };
    const legacy=get('legacy-login'),legacyOption=get('legacy-option');
    const clearLegacy=()=>{legacy.checked=false;legacyOption.hidden=true};
    clearLegacy();
    username.addEventListener('input',clearLegacy);
    async function signIn(name,password){
      if(joining){
        if(password.length<15||password.length>256||!password.trim())throw Error('Verwende ein Passwort mit 15 bis 256 Zeichen.');
        const clientSalt=encodeKey(crypto.getRandomValues(new Uint8Array(32)));
        const clientKey=await memberKey(password,clientSalt);
        return auth('join',{username:name,invite:invitation,clientSalt,clientKey});
      }
      if(!name||/^nemo$/i.test(name)||(!legacyOption.hidden&&legacy.checked))
        return auth('login',{username:name,password});
      const options=await auth('member/options',{username:name});
      const clientKey=await memberKey(password,options.salt);
      // Only offer the old flow explicitly. Never resend a password on failure.
      try{return await auth('login',{username:name,clientKey})}
      catch(error){
        if(options.legacy)legacyOption.hidden=false;
        throw error;
      }
    }
    get('login').onsubmit=event=>{
      event.preventDefault();
      if(get('signin').disabled)return;
      const password=pw.value,name=username.value.trim();
      run(()=>signIn(name,password));
    };
    get('passkey-login').onclick=()=>run(async()=>{
      if(!supported())throw Error('Dieser Browser unterstützt keine Passkeys.');
      const optionsJSON=await auth('passkey/options');
      const credential=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON});
      return auth('passkey/login',{credential});
    },true);
    if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
    if(joining){busy(false);return}
    try{
      const res=await refresh();
      if(res.ok)return await proceed(await res.json());
      if(res.status!==401)status.textContent=(await res.json()).error;
    }catch(e){status.textContent=message(e)}
    busy(false);
  }

  async function logout(){
    await lock(()=>auth('logout'));
    channel?.postMessage('logout');
    location.reload();
  }
  function settings(){
    const add=get('key-add'),name=get('key-name'),status=get('key-status'),list=get('key-list');
    const manage=(action,body)=>auth(action,body,true);
    get('logout').onclick=async()=>{
      try{await logout()}catch(e){get('st').textContent=message(e)}
    };
    const pane=get('connection-pane'),dialog=get('dg'),change=get('password-change');
    const inviteBox=get('account-invites'),inviteLink=get('invite-link'),invStatus=get('invite-status');
    const unlock=get('invite-unlock'),gate=get('invite-verify'),controls=get('invite-controls');
    const passkey=get('invite-passkey'),passwordForm=get('invite-password-form'),pw=get('invite-password');
    const access=get('invite-access');
    const accessLabel=mode=>mode==='shared'?'Geteilter Zugang':'Eigene Schlüssel';
    access.onchange=clearInvite;
    let revision=0,disabled=false,working=false,issued,inviteRead=0;
    let grant=null,unlocking=null,deadline=0,expiryTimer;
    const retired=new Set();
    const visible=id=>id===revision&&dialog.open&&!pane.hidden;
    const date=seconds=>new Date(seconds*1000).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
    function clearInvite(){
      inviteLink.value='';get('invite-result').hidden=true;issued=null;invStatus.textContent='';
      invStatus.removeAttribute('data-error');
    }
    function release(value){
      // Discard the local grant synchronously. An unreachable server will
      // expire its copy even if the best-effort lock never arrives.
      if(value)void post('invites/lock',{grant:value}).catch(()=>{});
    }
    function lockInvites(note=''){
      const old=grant;
      grant=unlocking=null;deadline=0;clearTimeout(expiryTimer);
      inviteRead++;retired.clear();clearInvite();
      pw.value='';pw.disabled=true;
      gate.hidden=controls.hidden=true;
      unlock.hidden=false;unlock.setAttribute('aria-expanded','false');
      get('invite-list').replaceChildren();get('invite-until').textContent='';
      get('invite-info').textContent='Einladungslink';
      get('invite-own').checked=true;
      access.disabled=get('invite-new').disabled=true;
      invStatus.textContent=note;
      release(old);
    }
    function active(value){
      if(!value||value!==grant||!dialog.open||pane.hidden)return false;
      if(Date.now()<deadline)return true;
      lockInvites('Die Freigabe ist abgelaufen.');return false;
    }
    function inviteError(error){
      if(error.status===403||error.status===401)lockInvites(message(error));
      invStatus.textContent=message(error);
      invStatus.setAttribute('data-error','');
    }
    unlock.onclick=()=>{
      if(nemoMember||inviteBox.hidden)return;
      clearInvite();unlock.hidden=true;gate.hidden=false;
      unlock.setAttribute('aria-expanded','true');
      passkey.disabled=get('invite-confirm').disabled=false;
      pw.disabled=passwordForm.hidden;
      if(!passkey.hidden)passkey.focus();
      else if(!pw.disabled)pw.focus();
      else invStatus.textContent='Verwende einen Browser mit Passkey-Unterstützung.';
      // On phones the unlock button often starts just above the sheet footer.
      gate.scrollIntoView({block:'nearest'});
    };
    get('invite-lock').onclick=get('invite-cancel').onclick=()=>{lockInvites();unlock.focus()};
    async function verifyInvites(usePasskey){
      if(nemoMember||inviteBox.hidden||gate.hidden||unlocking||(!usePasskey&&disabled))return;
      const attempt=unlocking={},current=()=>unlocking===attempt&&dialog.open&&!pane.hidden;
      const password=usePasskey?null:pw.value;
      pw.value='';pw.disabled=passkey.disabled=get('invite-confirm').disabled=true;
      invStatus.removeAttribute('data-error');invStatus.textContent='Bestätigung läuft …';
      try{
        let credential;
        if(usePasskey){
          const optionsJSON=await manage('invites/options');
          if(!current())return;
          credential=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON});
          if(!current())return;
        }
        const start=Date.now();
        const result=usePasskey?await manage('invites/finish',{credential}):await manage('invites/password',{password});
        if(!current()){release(result.grant);return}
        if(!result.grant||!(result.ttl>0))throw Error('Freigabe konnte nicht bestätigt werden.');
        grant=result.grant;deadline=start+result.ttl*1000;
        if(!active(grant))return;
        expiryTimer=setTimeout(()=>lockInvites('Die Freigabe ist abgelaufen.'),deadline-Date.now());
        gate.hidden=true;controls.hidden=false;invStatus.textContent='';
        get('invite-until').textContent='Offen bis '+new Date(deadline).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
        access.disabled=get('invite-new').disabled=false;
        get('invite-own').focus();
        void showInvites(grant);
      }catch(e){
        if(!current())return;
        invStatus.setAttribute('data-error','');invStatus.textContent=message(e);
        passkey.disabled=get('invite-confirm').disabled=false;pw.disabled=passwordForm.hidden;
        if(!usePasskey)pw.focus();
        invStatus.scrollIntoView({block:'nearest'});
      }finally{if(unlocking===attempt)unlocking=null}
    }
    passwordForm.onsubmit=event=>{event.preventDefault();void verifyInvites(false)};
    passkey.onclick=()=>verifyInvites(true);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)active(grant)});
    function close(){
      revision++;lockInvites();name.value='';list.replaceChildren();
      inviteBox.hidden=true;status.textContent='';
    }
    async function showInvites(id){
      if(!active(id))return;
      const ticket=++inviteRead;
      try{
        const data=await manage('invites',{grant:id});
        if(!active(id)||ticket!==inviteRead||!Array.isArray(data.invites))return;
        const holder=get('invite-list');holder.replaceChildren();
        if(issued&&!data.invites.some(i=>i.id===issued))clearInvite();
        for(const invite of data.invites){
          const row=document.createElement('div'),desc=document.createElement('span'),remove=document.createElement('button');
          const meta=document.createElement('small');
          if(retired.has(invite.id))continue;
          row.dataset.invite=invite.id;
          desc.textContent=accessLabel(invite.modelAccess);
          meta.textContent=invite.id.slice(0,6)+' · bis '+date(invite.expires);
          desc.append(meta);
          remove.type='button';remove.textContent='Widerrufen';
          remove.setAttribute('aria-label','Einladung '+invite.id.slice(0,6)+' widerrufen');
          remove.onclick=async()=>{
            const info=accessLabel(invite.modelAccess)+' · '+meta.textContent+'. Der Link wird ungültig. Bestehende Konten bleiben erhalten.';
            if(!active(id)||!await confirmRemoval('Einladung widerrufen?',info,'Widerrufen')||!remove.isConnected||!active(id))return;
            remove.disabled=true;
            try{
              const result=await manage('invites/revoke',{id:invite.id,grant:id});
              if(!active(id))return;
              if(issued===invite.id)clearInvite();
              // A simultaneous creation can replace the rows while revocation is pending.
              retired.add(invite.id);
              for(const item of holder.children)if(item.dataset.invite===invite.id){item.remove();break}
              invStatus.textContent=result.revoked===false?'Die Einladung ist nicht mehr offen. Bereits erstellte Konten bleiben bestehen.':'Einladung widerrufen.';
            }catch(e){if(active(id)){remove.disabled=false;inviteError(e)}}
          };
          row.append(desc,remove);holder.append(row);
        }
      }catch(e){if(active(id)&&ticket===inviteRead)inviteError(e)}
    }
    get('invite-new').onclick=async()=>{
      const id=grant;
      if(!active(id)||access.disabled)return;
      const modelAccess=access.querySelector('input:checked').value;
      access.disabled=get('invite-new').disabled=true;clearInvite();
      try{
        const result=await manage('invites/create',{modelAccess,grant:id});
        if(!active(id))return;
        issued=result.id;
        get('invite-info').textContent=accessLabel(result.modelAccess)+' · '+issued.slice(0,6)+' · bis '+date(result.expires);
        inviteLink.value=location.origin+'/einladung#'+result.token;
        get('invite-result').hidden=false;inviteLink.focus();inviteLink.select();inviteLink.scrollLeft=0;
        await showInvites(id);
      }catch(e){if(active(id))inviteError(e)}
      finally{
        if(active(id))access.disabled=get('invite-new').disabled=false;
      }
    };
    get('invite-copy').onclick=async()=>{
      const current=issued;
      if(!current||!active(grant))return;
      try{
        await navigator.clipboard.writeText(inviteLink.value);
        if(issued===current)invStatus.textContent='Einladungslink kopiert.';
      }catch{
        if(issued===current){inviteLink.focus();inviteLink.select();invStatus.textContent='Link markiert. Du kannst ihn jetzt kopieren.'}
      }
    };
    async function render(note=''){
      if(working||pane.hidden||!dialog.open)return;
      const id=++revision;
      name.disabled=add.disabled=change.disabled=true;
      list.replaceChildren();status.textContent='Anmeldung wird geprüft …';
      try{
        const data=await manage('keys');
        if(!visible(id))return;
        const {keys,fresh}=data;
        disabled=data.passwordDisabled===true;
        get('account-label').textContent=data.username||'Nemo';
        get('password-mode').textContent=disabled?'Nur Passkey · Passwort gesperrt':'Passwortanmeldung aktiv';
        get('password-note').textContent=disabled?
          'Der letzte Passkey bleibt geschützt. Bewahre einen zweiten Passkey als Reserve auf.':
          keys.length?'Nur Passkey wird empfohlen. Prüfe vor dem Sperren, ob du auch bei Geräteverlust Zugang hast.':
            'Lege zuerst einen Passkey an, um das Passwort zu sperren.';
        change.textContent=disabled?'Passwort wieder zulassen':'Passwort sperren';
        change.disabled=!keys.length||!supported();
        for(const key of keys){
          const row=document.createElement('div'),label=document.createElement('span'),remove=document.createElement('button');
          label.textContent=key.name+' · '+date(key.created);
          remove.type='button';remove.textContent='Entfernen';remove.disabled=!fresh||disabled&&keys.length===1;
          remove.onclick=async()=>{
            if(!await confirmRemoval('Passkey entfernen?','Passkey „'+key.name+'“ entfernen und die damit angemeldeten Sitzungen beenden?','Entfernen')||!remove.isConnected||!visible(id))return;
            await perform(async()=>{
              const result=await manage('keys/remove',{id:key.id});
              if(result.loggedOut)return logout();
              return 'Passkey entfernt.';
            });
          };
          row.append(label,remove);list.append(row);
        }
        name.disabled=add.disabled=!fresh||!supported();
        status.textContent=!fresh?'Bitte melde dich erneut an, um Passkeys hinzuzufügen oder zu entfernen.':
          !supported()?'Dieser Browser unterstützt keine Passkeys.':note;
        if(data.account==='owner'&&!nemoMember){
          passkey.hidden=!keys.length||!supported();
          passwordForm.hidden=disabled;
          inviteBox.hidden=false;
        }
      }catch(e){if(visible(id))status.textContent=message(e)}
    }
    async function perform(fn){
      if(working)return;
      lockInvites();inviteBox.hidden=true;
      const id=revision;
      working=true;
      name.disabled=add.disabled=change.disabled=true;
      list.querySelectorAll('button').forEach(button=>button.disabled=true);
      status.textContent='Vorgang wird bestätigt …';
      let note='';
      try{note=await fn(id)}catch(e){note=message(e)}
      finally{working=false;if(dialog.open&&!pane.hidden)await render(visible(id)?note:'')}
    }
    change.onclick=async()=>{
      const id=revision,target=!disabled;
      const ok=await showNotice(target?'Nur noch mit Passkey anmelden?':'Passwort wieder zulassen?',
        target?'Andere Passwort-Sitzungen dieses Kontos werden beendet. Ohne einen verfügbaren Passkey kannst du dich nicht mehr anmelden. Bewahre möglichst einen zweiten Passkey auf.':
          'Dein bisheriges Passwort funktioniert anschließend wieder zusätzlich zum Passkey. Diese Option wird nicht empfohlen.',
        target?'Mit Passkey sperren':'Mit Passkey bestätigen');
      if(!ok||!visible(id))return;
      await perform(async current=>{
        const optionsJSON=await manage('password/options',{disabled:target});
        if(!visible(current))return;
        const credential=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON});
        if(!visible(current))return;
        await manage('password/finish',{disabled:target,credential});
        return target?'Passwortanmeldung gesperrt.':'Passwortanmeldung wieder möglich.';
      });
    };
    const visibility=new MutationObserver(()=>{if(pane.hidden||!dialog.open)close();else void render()});
    visibility.observe(pane,{attributes:true,attributeFilter:['hidden']});
    visibility.observe(dialog,{attributes:true,attributeFilter:['open']});
    addEventListener('pagehide',close);
    add.onclick=()=>perform(async id=>{
      const label=name.value;
      const optionsJSON=await manage('register/options');
      if(!visible(id))return;
      const credential=await SimpleWebAuthnBrowser.startRegistration({optionsJSON});
      if(!visible(id))return;
      await manage('register/finish',{name:label,credential});
      if(visible(id))name.value='';
      return 'Passkey hinzugefügt.';
    });
  }
  document.addEventListener('DOMContentLoaded',()=>{
    if(get('login'))login();
    else if(get('logout'))settings();
  });
})();
