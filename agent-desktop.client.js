  // A grant belongs to this dialog only. The companion also binds control
  // (typing, applications and file creation) to one viewer at a time.
  let desk;
  const deskButton=op=>document.querySelector('[data-desk="'+op+'"]');
  const currentDesk=session=>!!session&&session===desk&&$('desktop').open&&session.space===space;
  for(const key of ['Return','Escape','Tab','BackSpace','Delete','Up','Down','Left','Right','ctrl+s','ctrl+a','ctrl+c','ctrl+v','ctrl+l','alt+F4'])
    $('desk-key').add(new Option(key,key));
  function revokeView(){
    if(desk)clearTimeout(desk.timer);
    desk=null;$('desk-screen').removeAttribute('src');$('desk-view').hidden=true;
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
  $('desktop-target').onchange=prepareDesktop;
  function prepareDesktop(){
    if(!state||desk?.busy||desk?.token)return;
    const ssh=$('desktop-target').value==='ssh';
    desk={space,rev:state.rev,ssh:ssh?state.desktopSsh:undefined};
    $('desktop-source').textContent=ssh?'SSH-Rechner · virtueller Desktop über deinen lokalen Helfer':
      state.desktopReady?'Separater Linux-Dienst':'';
    const perm=effectiveRight('computer');
    const issue=perm==='block'?'Dieser Bereich sperrt den Cloud-Computer. Prüfe die Freigaben.':
      ssh&&!state.desktopSsh?'Prüfe die Freigaben für SSH und Cloud-Computer sowie den laufenden Helfer unter + → SSH-Rechner.':
      !ssh&&!state.desktopReady?'Der Linux-Dienst ist noch nicht eingerichtet. Unter + → SSH-Rechner kannst du deinen eigenen Linux-PC verbinden.':
      state.job?'Warte auf den Abschluss des Auftrags oder stoppe ihn.':'';
    $('desktop-access').hidden=!!issue||perm!=='ask';
    $('desk-connect').hidden=!!issue||perm==='ask';
    $('desktop-note').textContent=issue||'Öffne den Linux-Arbeitsplatz für diesen Bereich. Der Start erfolgt separat.';
    $('desk-error').textContent='';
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
      session.token=data.token;session.rev=data.rev;
      $('desktop-access').hidden=$('desk-connect').hidden=true;$('desktop-stage').hidden=false;
      for(const op of ['take','release','start','stop','backup','restore'])deskButton(op).hidden=true;
      session.busy=false;void refresh();await deskAction('status');
    }catch(e){if(currentDesk(session)){
      $('desktop-target').disabled=false;$('desktop-note').textContent='Verbindung fehlgeschlagen.';
      $('desk-error').textContent=e.message;
    }}
    finally{session.busy=false}
  }
  $('desk-connect').onclick=()=>connectDesk('once');
  for(const b of document.querySelectorAll('[data-desk-scope]'))b.onclick=()=>connectDesk(b.dataset.deskScope);
  function paintDesk(session,v){
    session.take=v.take;session.active=v.active;
    $('desktop-note').textContent=v.active?
      (v.take?'Du steuerst den Arbeitsplatz':'Live-Ansicht')+' · Ende '+stamp(v.until):'Arbeitsplatz gestoppt';
    for(const [op,show] of Object.entries({start:!v.active,stop:v.active,take:v.active&&!v.take,release:v.active&&v.take,
        backup:!v.active,restore:!v.active&&v.backup}))deskButton(op).hidden=!show;
    $('desk-controls').hidden=!v.active||!v.take;
    $('desk-copies').hidden=v.active;
    if(!v.active){$('desk-screen').removeAttribute('src');$('desk-view').hidden=true}
    if(v.frame){
      $('desk-screen').src='data:image/jpeg;base64,'+v.frame;
      $('desk-view').hidden=false;
    }
    $('desk-view').dataset.control=v.take?'yes':'no';
  }
  async function deskAction(op,value){
    const session=desk;
    if(!currentDesk(session)||!session.token)return;
    if(session.busy){
      // Never replay inputs. Queue one explicit command only behind a frame.
      if(session.reading&&!session.next&&op!=='view')session.next={op,value};
      else if(op!=='view')$('desk-error').textContent='Warte kurz, bis die laufende Aktion abgeschlossen ist.';
      return;
    }
    clearTimeout(session.timer);
    if(op==='view'&&!visible()){
      session.timer=setTimeout(()=>{if(currentDesk(session))void deskAction('view')},1500);return;
    }
    if(op!=='view')$('desk-error').textContent='';
    session.busy=true;session.reading=op==='view';
    let again=false;
    try{
      const v=await request('',{action:'desktop',op,token:session.token,value,id:session.space,rev:session.rev,ssh:session.ssh});
      if(!currentDesk(session))return;
      paintDesk(session,v);again=v.active;
      if(op==='file')$('desk-error').textContent='Datei unter /work angelegt.';
      if(op==='type'&&$('desk-text').value===value)$('desk-text').value='';
    }catch(e){
      if(!currentDesk(session))return;
      session.next=null;
      if(e.status===403||e.status===409&&state?.rev!==session.rev){
        revokeView();$('desktop-note').textContent='Zugriff beendet. Öffne den Arbeitsplatz erneut.';
      }
      $('desk-error').textContent=e.message;
    }finally{
      session.busy=false;session.reading=false;
      if(currentDesk(session)){
        const next=session.next;session.next=null;
        if(next)void deskAction(next.op,next.value);
        else if(again)session.timer=setTimeout(()=>{if(currentDesk(session))void deskAction('view')},op==='view'?1400:op==='start'?2000:250);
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
