  // A grant belongs to this dialog only. The companion also binds control
  // (typing, applications and file creation) to one viewer at a time.
  let desk;
  const deskButton=op=>document.querySelector('[data-desk="'+op+'"]');
  const currentDesk=session=>!!session&&session===desk&&$('desktop').open&&session.space===space;
  for(const key of ['Return','Escape','Tab','BackSpace','Delete','Up','Down','Left','Right','ctrl+s','ctrl+a','ctrl+c','ctrl+v','ctrl+l','alt+F4'])
    $('desk-key').add(new Option(key,key));
  const deskLabels={start:'Desktop wird gestartet …',stop:'Desktop wird gestoppt …',status:'Status wird geprüft …',
    backup:'Sicherung wird erstellt …',restore:'Projekt wird wiederhergestellt …',program:'Programm wird geöffnet …',
    file:'Datei wird übertragen …',take:'Steuerung wird übernommen …',release:'Steuerung wird abgegeben …'};
  const needsControl=op=>['file','click','key','type','program'].includes(op);
  function deskZoom(actual){
    $('desk-view').dataset.scale=actual?'actual':'fit';
    $('desk-zoom').setAttribute('aria-pressed',String(actual));
    $('desk-zoom').textContent=actual?'Bild einpassen':'Originalgröße';
    if(!actual)$('desk-view').scrollTo(0,0);
  }
  $('desk-zoom').onclick=()=>deskZoom($('desk-view').dataset.scale!=='actual');
  function clearDeskFrame(){
    $('desk-screen').removeAttribute('src');
    $('desk-view').hidden=$('desk-frame-info').hidden=true;
    $('desk-frame-time').textContent='';
    $('desk-view').dataset.control='no';
  }
  function revokeView(){
    if(desk){clearTimeout(desk.timer);clearTimeout(desk.stale)}
    $('desktop').removeAttribute('data-live');
    desk=null;clearDeskFrame();deskZoom(false);
    $('desk-operation').textContent='';$('desk-recheck').hidden=true;
    $('desk-confirm').onclick=null;
    $('desktop-stage').hidden=$('desk-review').hidden=$('desk-controls').hidden=true;
    $('desk-file').value=$('desk-text').value='';$('desk-transfer').open=false;
    $('desk-name').value='Nemo.md';$('desk-double').checked=false;
  }
  $('desktop').onclose=()=>{if(!$('desktop').open)revokeView()};
  function openDesktop(preferSsh=false){
    if(!state)return;
    $('summary').close();revokeView();
    const select=$('desktop-target');
    select.hidden=!(state.desktopReady&&state.desktopSsh);
    select.disabled=false;
    select.value=preferSsh||!state.desktopReady&&state.desktopSsh?'ssh':'server';
    prepareDesktop();
    if(!$('desktop').open)$('desktop').showModal();
  }
  $('open-desktop').onclick=()=>openDesktop();
  $('desk-recheck').onclick=async()=>{
    if(!state||writing||$('desk-recheck').disabled)return;
    const target=space,preferSsh=$('desktop-target').value==='ssh';
    const current=desk;
    $('desk-recheck').disabled=true;
    invalidateRead();
    const gen=generation;
    try{
      const data=await request('?space='+target);
      if(generation!==gen||!$('desktop').open||space!==target||desk!==current||data.id!==target)return;
      render(data,true);
      // Refresh eligibility only. Opening, starting or taking control stays explicit.
      openDesktop(preferSsh);
    }catch{
      if($('desktop').open&&desk===current)$('desk-error').textContent='Verbindung konnte nicht geprüft werden.';
    }finally{$('desk-recheck').disabled=false}
  };
  $('desktop-target').onchange=prepareDesktop;
  function prepareDesktop(){
    if(!state||desk?.busy||desk?.token)return;
    const ssh=$('desktop-target').value==='ssh';
    desk={space,rev:state.rev,ssh:ssh?state.desktopSsh:undefined};
    $('desktop-source').textContent=ssh?'SSH-Rechner · virtueller Desktop über deinen lokalen Helfer':
      state.desktopReady?'Separater Linux-Dienst':'';
    const perm=effectiveRight('computer');
    const issue=perm==='block'?'Dieser Bereich sperrt den Cloud-Computer. Prüfe die Freigaben.':
      ssh&&effectiveRight('ssh')==='block'?'Dieser Bereich sperrt SSH-Leseabfragen und damit auch den SSH-Desktop. Prüfe die Freigaben.':
      ssh&&!state.desktopSsh?'Prüfe den laufenden Helfer und die Desktop-Freigabe unter + → SSH-Rechner.':
      !ssh&&!state.desktopReady?'Der Linux-Dienst ist noch nicht eingerichtet. Unter + → SSH-Rechner kannst du deinen eigenen Linux-PC verbinden.':
      state.job?'Warte auf den Abschluss des Auftrags oder stoppe ihn.':'';
    $('desktop-access').hidden=!!issue||perm!=='ask';
    $('desk-connect').hidden=!!issue||perm==='ask';
    $('desktop-note').textContent=issue||'Öffne den Linux-Arbeitsplatz für diesen Bereich. Der Start erfolgt separat.';
    $('desk-error').textContent='';
    $('desk-recheck').hidden=!issue;
    desk.blocked=!!issue;
  }
  async function connectDesk(scope){
    const session=desk;
    if(!currentDesk(session)||session.blocked||session.busy||session.token||writing)return;
    session.busy=true;$('desktop-target').disabled=true;
    $('desktop-note').textContent='Verbindung wird hergestellt …';
    try{
      const data=await request('',{action:'desktop',id:session.space,rev:session.rev,op:'authorize',scope,ssh:session.ssh});
      if(!currentDesk(session))return;
      session.token=data.token;session.rev=data.rev;$('desk-recheck').hidden=true;
      $('desktop-target').hidden=true;
      $('desktop-access').hidden=$('desk-connect').hidden=true;$('desktop-stage').hidden=false;
      for(const op of ['take','release','start','stop','backup','restore'])deskButton(op).hidden=true;
      session.busy=false;void refresh();
      if(!visible()){session.away=true;pauseDesktop(session);return}
      await deskAction('status');
    }catch(e){if(currentDesk(session)){
      $('desktop-target').disabled=false;$('desk-recheck').hidden=false;
      $('desktop-note').textContent='Verbindung fehlgeschlagen.';
      $('desk-error').textContent=e.message;
    }}
    finally{session.busy=false}
  }
  $('desk-connect').onclick=()=>connectDesk('once');
  for(const b of document.querySelectorAll('[data-desk-scope]'))b.onclick=()=>connectDesk(b.dataset.deskScope);
  function paintDesk(session,v){
    session.take=v.take;session.active=v.active;
    $('desktop').toggleAttribute('data-live',v.active);
    $('desktop-source').textContent=session.ssh?'SSH-Rechner':'Linux-Dienst';
    const note=v.active?(v.take?'Du steuerst':'Live-Ansicht')+' · bis '+
      new Date(v.until).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}):'Arbeitsplatz gestoppt';
    if($('desktop-note').textContent!==note)$('desktop-note').textContent=note;
    for(const [op,show] of Object.entries({start:!v.active,stop:v.active,take:v.active&&!v.take,release:v.active&&v.take,
        backup:!v.active,restore:!v.active&&v.backup}))deskButton(op).hidden=!show;
    $('desk-controls').hidden=!v.active||!v.take;
    $('desk-copies').hidden=v.active;
    if(!v.active){clearTimeout(session.stale);clearDeskFrame();deskZoom(false)}
    if(v.frame){
      $('desk-screen').src='data:image/jpeg;base64,'+v.frame;
      $('desk-frame-time').textContent='Bild · '+new Date().toLocaleTimeString('de-DE');
      clearTimeout(session.stale);
      session.stale=setTimeout(()=>{
        if(!currentDesk(session))return;
        // A slow request must not leave the previous screen clickable.
        session.next=null;session.take=false;
        clearDeskFrame();
        $('desk-controls').hidden=true;
        $('desktop-note').textContent='Warte auf ein aktuelles Bild …';
      },8000);
      $('desk-view').hidden=$('desk-frame-info').hidden=false;
    }
    $('desk-view').dataset.control=v.take?'yes':'no';
  }
  function pauseDesktop(session){
    clearTimeout(session.timer);clearTimeout(session.stale);
    session.next=null;session.take=false;
    clearDeskFrame();
    $('desk-controls').hidden=$('desk-review').hidden=$('desk-copies').hidden=true;
    $('desk-confirm').onclick=null;
    for(const op of ['take','release','start','stop','backup','restore'])deskButton(op).hidden=true;
  }
  document.addEventListener('visibilitychange',()=>{
    if(!currentDesk(desk)||!desk.token)return;
    if(!visible()){
      desk.away=true;
      pauseDesktop(desk);
      $('desktop-note').textContent='Bildschirm pausiert';
    }else if(desk.away&&!desk.busy){
      desk.away=false;void deskAction('status');
    }
  });
  async function deskAction(op,value){
    const session=desk;
    if(!currentDesk(session)||!session.token||!visible()||needsControl(op)&&!session.take)return;
    if(session.busy){
      // A single short-lived input may wait behind a frame, never behind
      // another action, a hidden tab or a failed fetch.
      if(session.reading&&!session.next&&op!=='view'){
        session.next={op,value,until:performance.now()+4000};
        $('desk-operation').textContent='Warte auf das aktuelle Bild …';
      }else if(op!=='view')$('desk-error').textContent='Warte kurz, bis die laufende Aktion abgeschlossen ist.';
      return;
    }
    clearTimeout(session.timer);
    if(op!=='view'){
      $('desk-error').textContent='';
      $('desk-operation').textContent=deskLabels[op]||'Eingabe wird übertragen …';
    }
    session.busy=true;session.reading=op==='view';
    let again=false,delay=op==='view'?1400:op==='start'?2000:250;
    try{
      const v=await request('',{action:'desktop',op,token:session.token,value,id:session.space,rev:session.rev,ssh:session.ssh});
      if(!currentDesk(session))return;
      if(v.frame){
        // Decode before replacing the visible frame so a corrupt image can
        // never leave an apparently controllable, outdated screenshot.
        const image=new Image();
        image.src='data:image/jpeg;base64,'+v.frame;
        await image.decode();
        if(image.naturalWidth!==1280||image.naturalHeight!==800)throw Error('Unerwartete Bildschirmgröße.');
      }
      if(!currentDesk(session)||session.away||!visible())return;
      if(session.failures)$('desk-error').textContent='';
      session.failures=0;
      paintDesk(session,v);again=v.active;
      if(op==='file')$('desk-error').textContent='Datei unter /work angelegt.';
      if(op==='type'&&$('desk-text').value===value)$('desk-text').value='';
    }catch(e){
      if(!currentDesk(session))return;
      pauseDesktop(session);
      if([401,403,404].includes(e.status)||e.status===409&&state?.rev!==session.rev){
        revokeView();$('desktop-note').textContent='Zugriff beendet. Prüfe die Freigabe erneut.';
        $('desk-recheck').hidden=false;
        $('desk-error').textContent=e.message;
        return;
      }
      if(session.away||!visible())return;
      // Only automatic frame reads are retried. Never repeat an input,
      // start, transfer or snapshot when the result is uncertain.
      const retry=op==='view'&&(!e.status||[408,409,502,503,504].includes(e.status));
      if(retry&&(session.failures||0)<2){
        session.failures=(session.failures||0)+1;
        delay=session.failures===1?1500:3500;
        again=true;
        $('desktop-note').textContent='Bild unterbrochen · Neuer Versuch '+session.failures+' von 2';
        $('desk-error').textContent='';
      }else{
        $('desktop-note').textContent='Kein aktuelles Bild. Prüfe den Status mit „Aktualisieren“.';
        const uncertain=op!=='view'&&op!=='status'&&(!e.status||e.status>=500||e.status===408);
        $('desk-error').textContent=uncertain?'Die Ausführung ist unklar. Die Aktion wird nicht wiederholt.':
          op==='view'?'Bild konnte nicht geladen werden. Prüfe die Verbindung.':e.message;
        $('desk-recheck').hidden=e.status!==409;
      }
    }finally{
      session.busy=false;session.reading=false;
      if(currentDesk(session)){
        $('desk-operation').textContent='';
        const next=session.next;session.next=null;
        if(!visible())return;
        if(session.away){session.away=false;void deskAction('status');return}
        if(next){
          if(performance.now()<=next.until&&(!needsControl(next.op)||session.take)){
            void deskAction(next.op,next.value);return;
          }
          $('desk-error').textContent='Die wartende Eingabe wurde verworfen. Prüfe das aktuelle Bild.';
        }
        if(again)session.timer=setTimeout(()=>{if(currentDesk(session))void deskAction('view')},delay);
      }
    }
  }
  for(const b of document.querySelectorAll('[data-desk]'))b.onclick=()=>{
    const op=b.dataset.desk;
    if(['restore','backup','stop'].includes(op)){
      $('desk-confirm').textContent=({restore:'Projekt und Sicherung tauschen',backup:'Sicherung jetzt erstellen',stop:'Ungespeicherte Arbeit verwerfen und stoppen'})[op];
      $('desk-confirm').onclick=()=>{$('desk-review').hidden=true;void deskAction(op)};
      $('desk-review').hidden=false;$('desk-confirm').focus();return;
    }
    $('desk-review').hidden=true;
    void deskAction(op,op==='file'?{name:$('desk-name').value,text:$('desk-file').value}:undefined);
  };
  $('desk-cancel').onclick=()=>{$('desk-review').hidden=true};
  $('desk-fill').onclick=()=>{
    const last=entries.findLast(e=>e.kind==='answer');
    if(!last||last.body.length>20000){$('desk-error').textContent='Keine passende Antwort mit bis zu 20.000 Zeichen.';return}
    $('desk-file').value=last.body;
  };
  $('desk-launch').onclick=()=>deskAction('program',$('desk-program').value);
  $('desk-type').onclick=()=>deskAction('type',$('desk-text').value);
  $('desk-press').onclick=()=>deskAction('key',$('desk-key').value);
  $('desk-screen').onclick=event=>{
    if(!desk?.take)return;
    const rect=event.currentTarget.getBoundingClientRect();
    void deskAction('click',{x:Math.floor((event.clientX-rect.left)*1280/rect.width),
      y:Math.floor((event.clientY-rect.top)*800/rect.height),count:$('desk-double').checked?2:1});
  };
