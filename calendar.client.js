// Read primary-calendar events in the browser. Keep Google credentials out of Nemo requests.
;(()=>{
  const dialog=$('#calendar-dialog'),status=$('#calendar-status'),list=$('#calendar-events');
  const from=$('#calendar-from'),to=$('#calendar-to'),load=$('#calendar-load');
  const demo=$('#calendar-demo'),add=$('#calendar-add');
  const scope='https://www.googleapis.com/auth/calendar.events.owned.readonly';
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const day=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeZone:'UTC'});
  const time=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeStyle:'short',timeZone:zone});
  const pad=n=>String(n).padStart(2,'0');
  const localDate=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
  let session;

  function message(text,error=false){
    status.textContent=text;
    status.toggleAttribute('data-error',error);
  }
  function clear(){
    list.replaceChildren();
    add.hidden=add.disabled=true;
  }
  function lock(value){
    from.disabled=to.disabled=load.disabled=demo.disabled=value;
  }
  function close(){
    session?.task?.finish();
    session?.controller.abort();
    session=null;
    clear();message('');
    if(dialog.open)dialog.close();
    $('#toolsToggle').focus();
  }
  $('#calendar-close').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close()};
  from.oninput=to.oninput=()=>{
    clear();
    if(session)session.source='';
    message(session?.hint||'');
  };

  function range(){
    const a=from.value,b=to.value;
    if(!a||!b||b<a||a.length!==10||b.length!==10||b==='9999-12-31')
      throw new Error('Wähle ein gültiges Anfangs- und Enddatum in dieser Reihenfolge.');
    if((Date.parse(b)-Date.parse(a))/86400000>=31)
      throw new Error('Wähle höchstens 31 Tage einschließlich des Enddatums.');
    // Local midnights can be 23 or 25 hours apart. Advance by a calendar day.
    const start=new Date(a+'T00:00:00'),end=new Date(b+'T00:00:00');
    end.setDate(end.getDate()+1);
    return {start,end};
  }
  function interval(event){
    if(event.start?.date){
      // A date-only event has an exclusive end date and no clock or UTC offset.
      const first=Date.parse(event.start.date),last=Date.parse(event.end?.date)-86400000;
      if(!Number.isFinite(first)||!Number.isFinite(last)||last<first)return '';
      return day.format(first)+(last>first?' – '+day.format(last):'')+' · ganztägig';
    }
    const a=new Date(event.start?.dateTime),b=new Date(event.end?.dateTime);
    if(!Number.isFinite(a.getTime())||!Number.isFinite(b.getTime())||b<a)return '';
    return time.format(a)+' – '+time.format(b);
  }
  function render(events,example,more=false){
    clear();
    const prefix=example?'Beispieltermine':'Google Kalender';
    let count=0;
    for(const event of events){
      if(!event||event.status==='cancelled')continue;
      const when=interval(event);
      if(!when)continue;
      const title=String(event.summary||'Ohne Titel').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ').trim().slice(0,250)||'Ohne Titel';
      const row=document.createElement('label'),check=document.createElement('input');
      const name=document.createElement('span'),detail=document.createElement('small');
      name.textContent=title;
      detail.textContent=when+(event.recurringEventId?' · Serie':'');
      check.type='checkbox';
      check.value='• '+detail.textContent+' — '+title;
      name.append(detail);row.append(check,name);list.append(row);
      count++;
    }
    session.source=prefix;
    message(prefix+' · '+(more?'Unvollständige Liste. Bitte schränke den Zeitraum ein.':
      count===0?'Keine Termine im Zeitraum.':count===1?'Ein Termin':count+' Termine'));
    add.hidden=!count;
    list.scrollTop=0;
    list.onchange();
  }
  list.onchange=()=>{
    const n=list.querySelectorAll(':checked').length;
    add.disabled=!n;
    add.textContent=(session?.task?'Termine für Antwort freigeben':'In Chatentwurf übernehmen')+(n?' ('+n+')':'');
  };
  add.onclick=()=>{
    if(!session||session.owner!==curId||session.destination!==docs)
      return message('Der Chat hat gewechselt. Öffne den Kalender im gewünschten Chat erneut.',true);
    const lines=Array.from(list.querySelectorAll(':checked'),box=>box.value);
    if(!lines.length)return;
    if(session.task){
      session.task.finish(session.source+' ('+zone+')\n'+lines.join('\n'));
      close();return;
    }
    const input=$('#t');
    input.value+=(input.value?'\n\n':'')+session.source+' ('+zone+')\n'+lines.join('\n');
    close();grow();setBtn();input.focus();input.setSelectionRange(input.value.length,input.value.length);
  };

  demo.onclick=()=>{
    clear();
    try{
      const {start}=range();
      const at=h=>{const d=new Date(start);d.setHours(h);return d.toISOString()};
      const next=new Date(start);next.setDate(next.getDate()+1);
      render([
        {summary:'Projekttag',start:{date:localDate(start)},end:{date:localDate(next)}},
        {summary:'Teambesprechung',start:{dateTime:at(9)},end:{dateTime:at(10)},recurringEventId:'demo'},
        {summary:'Sport',start:{dateTime:at(17)},end:{dateTime:at(18)}}
      ],true);
    }catch(error){message(error.message,true)}
  };

  async function read(current,token,{start,end}){
    const params=new URLSearchParams({
      timeMin:start.toISOString(),timeMax:end.toISOString(),timeZone:zone,
      orderBy:'startTime',singleEvents:'true',showDeleted:'false',maxResults:'250',
      fields:'nextPageToken,items(status,summary,start(date,dateTime),end(date,dateTime),recurringEventId)'
    });
    const signal=AbortSignal.any([current.controller.signal,AbortSignal.timeout(30000)]);
    const items=[];
    let next;
    for(let page=0;page<4;page++){
      const res=await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events?'+params,{
        headers:{authorization:'Bearer '+token},signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'
      });
      if(res.status===401)throw new Error('Google-Anmeldung abgelaufen. Bitte erneut anmelden.');
      if(res.status===403)throw new Error('Zugriff verweigert. Prüfe die Calendar API und die Kalenderfreigabe.');
      if(res.status===429)throw new Error('Google begrenzt die Anfragen. Versuche es später erneut.');
      if(!res.ok)throw new Error('Der Kalender konnte nicht geladen werden.');
      const data=await res.json();
      items.push(...(data.items||[]));
      next=data.nextPageToken;
      if(!next)break;
      params.set('pageToken',next);
    }
    if(session===current)render(items,false,!!next);
  }

  load.onclick=()=>{
    const current=session;
    if(!current?.clientId||load.disabled)return;
    clear();
    let period;
    try{period=range()}catch(error){message(error.message,true);return}
    lock(true);message('Bitte wähle dein Google-Konto aus.');
    const failed=text=>{if(session===current){lock(false);message(text,true)}};
    try{
      const auth=google.accounts.oauth2;
      const client=auth.initTokenClient({
        client_id:current.clientId,scope,include_granted_scopes:false,
        error_callback:()=>failed('Anmeldung abgebrochen oder Pop-up blockiert.'),
        callback:async response=>{
          if(session!==current)return;
          try{
            if(response.error||!response.access_token||!auth.hasGrantedAllScopes(response,scope))
              return failed('Kalenderzugriff wurde nicht freigegeben.');
            message('Termine werden geladen …');
            await read(current,response.access_token,period);
          }catch(error){
            failed(error.name==='TimeoutError'?'Das Laden dauert zu lange. Bitte erneut versuchen.':error.message);
          }finally{if(session===current)lock(false)}
        }
      });
      client.requestAccessToken({prompt:'select_account'});
    }catch{failed('Anmeldung konnte nicht gestartet werden. Bitte öffne den Kalender erneut.')}
  };

  $('#calendar-tool').onclick=()=>pluginPickers.calendar();
  pluginPickers.calendar=async task=>{
    showTools(false);
    const current=session={task,owner:curId,destination:docs,controller:new AbortController()};
    pluginView(dialog,task,close);
    const now=new Date();
    from.value=localDate(now);
    now.setDate(now.getDate()+6);to.value=localDate(now);
    add.textContent=task?'Termine für Antwort freigeben':'In Chatentwurf übernehmen';
    if(task&&/^\d{4}-\d{2}-\d{2}$/.test(task.from)){
      const defaults=[from.value,to.value];
      from.value=task.from;to.value=task.to||task.from;
      try{range()}catch{[from.value,to.value]=defaults}
    }
    $('#calendar-zone').textContent=zone+' · maximal 31 Tage';
    clear();lock(false);load.hidden=true;
    message('Kalenderzugriff wird geprüft …');dialog.showModal();
    try{
      const res=await nemoFetch('/api/calendar-config',{
        signal:AbortSignal.any([current.controller.signal,AbortSignal.timeout(10000)])});
      if(!res.ok)throw new Error(res.status===401?'Melde dich erneut bei Nemo an.':'Prüfe die Google-Client-ID in Cloudflare.');
      const config=await res.json();
      if(session!==current)return;
      if(config.enabled){
        await loadGoogleLogin();
        if(session!==current)return;
        current.clientId=config.clientId;
        load.hidden=false;
        current.hint='Wähle den Zeitraum und melde dich mit Google an.';
      }else current.hint='Google ist noch nicht eingerichtet. Du kannst die Auswahl mit Beispielen ausprobieren.';
    }catch(error){
      if(session!==current)return;
      current.hint=error.name==='TimeoutError'?'Die Prüfung dauert zu lange. Bitte erneut öffnen.':error.message;
    }
    if(!current.source)message(current.hint);
  };
})();

// Dedicated, foreground-only Google permission. Never put this token, the
// event identifiers or the list of guests in the agent journal or Worker.
window.nemoMoveOptions=async(source,clientId,signal,area)=>{
  const present=()=>!signal.aborted&&agentFrame&&!agentFrame.hidden&&source===agentFrame.contentWindow;
  if(!present()||!navigator.userActivation.isActive)throw Error('Bitte klicke erneut auf „Termine laden“.');
  const scope='https://www.googleapis.com/auth/calendar.events.owned',auth=google.accounts.oauth2;
  const token=await new Promise((resolve,reject)=>{
    const failed=()=>reject(Error('Kalenderfreigabe abgebrochen.'));
    auth.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,error_callback:failed,
      callback:r=>r.access_token&&auth.hasGrantedAllScopes(r,scope)?resolve(r.access_token):failed()
    }).requestAccessToken({prompt:'select_account'});
  });
  signal.throwIfAborted();
  // An OAuth chooser can stay open while a different tab revokes access.
  // Check again before reading the calendar, and again before each write.
  async function review(scope,guests){
    if(!present()||!area?.id||scope?.id!==area.id)throw Error('Kalenderfreigabe abgelaufen.');
    const receipt=await nemoFetch('/api/agent',{method:'POST',headers:{'content-type':'application/json','x-nemo-agent':'1'},
      body:JSON.stringify({action:'calendarReview',id:scope.id,rev:scope.rev,guests}),signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
    const resultCheck=await receipt.json();
    if(!receipt.ok||resultCheck.ok!==true||!present())throw Error(resultCheck.error||'Freigaben haben sich geändert. Bitte erneut prüfen.');
  }
  await review(area,[]);
  const url='https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const headers={authorization:'Bearer '+token};
  const query=new URLSearchParams({timeMin:new Date().toISOString(),timeMax:new Date(Date.now()+31*86400000).toISOString(),
    maxResults:100,singleEvents:true,orderBy:'startTime',
    fields:'items(id,etag,summary,start,end,status,transparency,organizer,attendees,attendeesOmitted,recurringEventId,eventType,locked)'});
  const response=await fetch(url+'?'+query,{headers,signal,redirect:'error'});
  if(!response.ok)throw Error('Termine konnten nicht geladen werden.');
  const events=((await response.json()).items||[]).filter(e=>e&&e.status!=='cancelled');
  const items=events.filter(e=>e.organizer?.self&&!e.locked&&
    e.eventType==='default'&&!e.recurringEventId&&!e.attendeesOmitted&&e.etag&&e.id&&e.start?.dateTime&&
    Date.parse(e.end?.dateTime)>Date.parse(e.start.dateTime));
  // Keep the write allowlist separate from the busy intervals. All-day ends are exclusive.
  const instant=field=>Date.parse(field?.dateTime||(field?.date?field.date+'T00:00:00':''));
  const busy=events.filter(e=>e.transparency!=='transparent'&&!e.attendees?.some(a=>a.self&&a.responseStatus==='declined'))
    .map(e=>({event:e,start:instant(e.start),end:instant(e.end)})).filter(e=>e.end>e.start);
  let used=false;
  return {options:items.map(e=>({title:e.summary||'Ohne Titel',start:Date.parse(e.start.dateTime),end:Date.parse(e.end.dateTime),
    owner:e.organizer.email,guests:(e.attendees||[]).filter(p=>!p.self).map(p=>p.email||p.displayName||'Gast')})),
    conflicts:(index,start,end)=>busy.filter(b=>b.event!==items[index]&&b.start<end&&b.end>start)
      .map(b=>b.event.summary||'Ohne Titel'),
    apply:async(index,start,scope)=>{
      const event=items[index];
      if(!present()||!navigator.userActivation.isActive||used||!event||!Number.isFinite(start)||start<=Date.now())
        throw Error('Bitte neu laden und einen zukünftigen Termin bestätigen.');
      const end=start+Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime);
      used=true;
      // Hash exact normalized guest addresses locally. Calendar details, the
      // OAuth credential and event IDs never go to the agent.
      const guests=await Promise.all((event.attendees||[]).filter(p=>!p.self).map(async p=>{
        const data=new TextEncoder().encode(JSON.stringify((p.email||'').trim().toLowerCase()));
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data))).join('.');
      }));
      await review(scope,guests);
      const result=await fetch(url+'/'+encodeURIComponent(event.id)+'?sendUpdates=all',{method:'PATCH',redirect:'error',
        headers:{...headers,'If-Match':event.etag,'content-type':'application/json'},
        body:JSON.stringify({start:{dateTime:new Date(start).toISOString()},end:{dateTime:new Date(end).toISOString()}}),
        signal:AbortSignal.timeout(20000)});
      if(result.status===412)throw Error('Der Termin wurde zwischenzeitlich geändert. Bitte neu laden.');
      if(!result.ok)throw Error('Google hat die Änderung nicht bestätigt. Bitte im Kalender prüfen.');
    }};
};
