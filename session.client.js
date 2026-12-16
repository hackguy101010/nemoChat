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
  try{mode=JSON.parse(localStorage.getItem('nc.cfg'))?.theme}catch{}
  apply(mode);
  system.addEventListener('change',paint);
  document.addEventListener('DOMContentLoaded',paint);
  return apply;
})();

(() => {
  // Runs before the chat or planner reads the old configuration.
  try{
    const cfg=JSON.parse(localStorage.getItem('nc.cfg'));
    if(cfg&&Object.hasOwn(cfg,'pw')){
      delete cfg.pw;
      localStorage.setItem('nc.cfg',JSON.stringify(cfg));
    }
  }catch{try{localStorage.removeItem('nc.cfg')}catch{}}

  const channel=window.BroadcastChannel?new BroadcastChannel('nemo-session'):null;
  if(channel)channel.onmessage=event=>{if(event.data==='logout')location.reload()};
  addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  const lock=fn=>navigator.locks?navigator.locks.request('nemo-auth',fn):fn();
  const post=(action,body={})=>fetch('/api/auth/'+action,{
    method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'content-type':'application/json','x-nemo-auth':'1'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
  });
  let refreshing;
  function refresh(){
    return refreshing??=lock(()=>post('refresh')).finally(()=>{refreshing=null});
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

  // Only retry a request rejected by our own middleware, before it reached a handler.
  async function withSession(send,signal){
    signal?.throwIfAborted();
    const res=await send();
    if(res.status!==401||res.headers.get('x-nemo-session')!=='expired')return res;
    const renewed=await waitForRefresh(signal);
    signal?.throwIfAborted();
    if(renewed.ok)return send();
    if(renewed.status===401)location.reload();
    return renewed.clone();
  }
  window.nemoFetch=(path,init)=>{
    const url=new URL(path,location.href);
    if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))throw Error('Ungültiger API-Pfad.');
    return withSession(()=>fetch(url,{...init,credentials:'same-origin',redirect:'error'}),init?.signal).catch(error=>{
      if(!(error instanceof TypeError)||init?.signal?.aborted)throw error;
      // Transport failures remain TypeErrors so saved replies can reconnect.
      throw new TypeError(navigator.onLine===false?
        'Du bist offline. Prüfe deine Internetverbindung.':
        'Nemo ist gerade nicht erreichbar. Prüfe deine Verbindung.',{cause:error});
    });
  };
  async function auth(action,body,secure=false){
    const send=()=>post(action,body);
    const res=await (secure?withSession(send):send());
    const data=await res.json();
    if(!res.ok)throw Error(data.error||'Anmeldung fehlgeschlagen.');
    return data;
  }
  const get=id=>document.getElementById(id);
  const supported=()=>window.SimpleWebAuthnBrowser?.browserSupportsWebAuthn();
  const message=e=>e.name==='NotAllowedError'||e.name==='AbortError'?'Passkey-Anfrage abgebrochen oder abgelaufen.':
    e.name==='InvalidStateError'?'Auf diesem Gerät ist bereits ein Passkey eingerichtet.':
    e.name==='Error'?e.message:'Anfrage fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.';
  async function login(){
    const pw=get('password'),show=get('show'),status=get('notice');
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
      get('signin').disabled=get('passkey-login').disabled=show.disabled=pw.readOnly=value;
      get('login').setAttribute('aria-busy',String(value));
    };
    document.addEventListener('visibilitychange',()=>{if(document.hidden)reveal(false)});
    addEventListener('pagehide',()=>{reveal(false);pw.value=''});
    const proceed=async()=>{
      // Check cookie acceptance before navigating, including in browsers blocking cookies.
      const res=await post('keys');
      if(!res.ok)throw Error('Anmeldung nicht bestätigt. Bitte erlaube Cookies für Nemo.');
      location.reload();
    };
    const run=async(fn,passkey=false)=>{
      reveal(false);
      pw.value='';
      busy(true);status.textContent='';
      const button=get(passkey?'passkey-login':'signin');
      const label=button.lastChild;
      const original=label.textContent;
      label.textContent=passkey?'Passkey wird geprüft …':'Anmelden …';
      try{await fn();await proceed()}
      catch(e){
        label.textContent=original;
        status.textContent=message(e);busy(false);
        if(!passkey)pw.focus();
      }
    };
    show.onclick=()=>reveal(pw.type==='password');
    pw.oninvalid=event=>{
      event.preventDefault();
      status.textContent='Gib dein App-Passwort ein.';
      pw.focus();
    };
    get('login').onsubmit=event=>{
      event.preventDefault();
      if(get('signin').disabled)return;
      const password=pw.value;
      run(()=>auth('login',{password}));
    };
    get('passkey-login').onclick=()=>run(async()=>{
      if(!supported())throw Error('Dieser Browser unterstützt keine Passkeys.');
      const optionsJSON=await auth('passkey/options');
      const credential=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON});
      await auth('passkey/login',{credential});
    },true);
    if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
    try{
      const res=await refresh();
      if(res.ok)return await proceed();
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
    async function render(note=''){
      try{
        const {keys,fresh}=await manage('keys');
        list.replaceChildren();
        for(const key of keys){
          const row=document.createElement('div'),label=document.createElement('span'),remove=document.createElement('button');
          label.textContent=key.name+' · '+new Date(key.created*1000).toLocaleDateString('de-DE');
          remove.type='button';remove.textContent='Entfernen';remove.disabled=!fresh;
          remove.onclick=async()=>{
            if(!await confirmRemoval('Passkey entfernen?','Passkey „'+key.name+'“ entfernen und die damit angemeldeten Sitzungen beenden?','Entfernen')||!remove.isConnected)return;
            try{
              const result=await manage('keys/remove',{id:key.id});
              if(result.loggedOut)return await logout();
              await render('Passkey entfernt.');
            }catch(e){status.textContent=message(e)}
          };
          row.append(label,remove);list.append(row);
        }
        name.disabled=add.disabled=!fresh||!supported();
        status.textContent=!fresh?'Bitte melde dich ab und wieder an, um Passkeys zu verwalten.':
          !supported()?'Dieser Browser unterstützt keine Passkeys.':note;
      }catch(e){status.textContent=message(e)}
    }
    const pane=get('connection-pane');
    new MutationObserver(()=>{if(!pane.hidden)render()}).observe(pane,{attributes:true,attributeFilter:['hidden']});
    add.onclick=async()=>{
      status.textContent='Bestätige die Einrichtung auf deinem Gerät.';
      add.disabled=true;
      try{
        const optionsJSON=await manage('register/options');
        const credential=await SimpleWebAuthnBrowser.startRegistration({optionsJSON});
        await manage('register/finish',{name:name.value,credential});
        name.value='';
        await render('Passkey hinzugefügt.');
      }catch(e){add.disabled=false;status.textContent=message(e)}
    };
  }
  document.addEventListener('DOMContentLoaded',()=>{
    if(get('login'))login();
    else if(get('logout'))settings();
  });
})();
