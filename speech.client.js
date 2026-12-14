const speechPlayer=(()=>{
  const {voices:names,limit}=JSON.parse('/* VOICE_CONFIG */');
  const bar=$('#speech-bar'),toggle=$('#speech-toggle'),state=$('#speech-state'),
    voice=$('#speech-voice'),rate=$('#speech-rate'),stopButton=$('#speech-stop'),fallback=$('#speech-fallback');
  const dialog=$('#voice-dialog'),list=$('#voice-list'),query=$('#voice-query'),filters=$('#voice-filters'),
    sample=$('#voice-preview'),status=$('#voice-status'),applyButton=$('#voice-apply'),details=$('#voice-details'),
    location=$('#speech-location');
  const synth=window.speechSynthesis,settings=ld('nc.speech',{});
  let wanted=settings.voice||'',magpie=names.includes(settings.magpie)?settings.magpie:'',
    voices=[],session=null,active=null,player=null,pending=null,preview=null,sampleBlocked=false;
  if([...rate.options].some(o=>o.value===settings.rate))rate.value=settings.rate;
  const id=v=>v.voiceURI||v.name+'|'+v.lang;
  const aiId=name=>'magpie:'+name;
  function remember(){
    try{L.setItem('nc.speech',JSON.stringify({voice:wanted,rate:rate.value,...(magpie?{magpie}:{})}))}catch{}
  }
  function browserVoice(key){
    if(key)return voices.find(v=>id(v)===key);
    const german=voices.filter(v=>/^de(?:[-_]|$)/i.test(v.lang));
    return german.find(v=>v.localService===true)||german[0];
  }
  // Only localService distinguishes local synthesis from a remote service.
  // A brand in a voice name is a hint, not a verified network destination.
  const namedProvider=v=>/^(Google|Microsoft|Apple|Amazon)\b/i.exec(v.name)?.[1];
  function place(v){
    if(v?.localService===true)return 'Lokal';
    if(v?.localService!==false)return 'Ort unbekannt';
    return 'Cloud · '+(namedProvider(v)||'Anbieter unbekannt');
  }
  function voiceLabel(v){
    if(!v)return place(v);
    const prefix=v.localService===false&&namedProvider(v)?'Cloud':place(v);
    return prefix+' · '+v.name;
  }
  function browserInfo(v){
    if(v?.localService===true)return 'Laut Browser wird der Text auf diesem Gerät vorgelesen.';
    if(v?.localService===false)return 'Der Sprachdienst erhält den Vorlesetext. '+
      (namedProvider(v)?'Anbieter laut Stimmname.':'Der Browser nennt keinen Anbieter.');
    return 'Der Browser meldet keinen Verarbeitungsort. Der Text kann an einen unbekannten Cloud-Dienst gehen.';
  }
  const canSpeak=!!(synth&&window.SpeechSynthesisUtterance);
  const browserId=key=>'browser:'+key;
  const sortNames=new Intl.Collator('de',{sensitivity:'base',numeric:true});
  const languageNames=typeof Intl.DisplayNames==='function'?new Intl.DisplayNames('de',{type:'language'}):null;
  function language(tag){
    if(!tag)return 'Sprache unbekannt';
    try{return languageNames?.of(tag.replaceAll('_','-'))||tag}catch{return tag}
  }
  const normalized=value=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/ß/g,'ss').replaceAll('_','-');
  function refresh(){
    try{voices=synth?.getVoices()||[]}catch{voices=[]}
    voices=[...voices].sort((a,b)=>sortNames.compare(a.name,b.name));
    if(draft&&$('#dg').open){
      const next=preference(draft.name,draft.key);
      if(next.token!==draft.token)notify.checked=true;
      draft=next;showDraft();
    }
    if(pending)fillChoices();
    mark();
  }
  synth?.addEventListener?.('voiceschanged',refresh);

  function voiceGroups(){
    const ai={key:'ai',title:'KI-Stimmen',hint:'Deutsch · NVIDIA-Cloud',items:[]};
    const local={key:'local',title:'Lokal',hint:'Auf diesem Gerät',items:[]};
    const cloud={key:'cloud',title:'Cloud',hint:'Browserstimmen',items:[]};
    const unknown={key:'unknown',title:'Ort unbekannt',hint:'Browserstimmen',items:[]};
    for(const name of [...names].sort(sortNames.compare)){
      ai.items.push({key:aiId(name),name,ai:name,place:'Cloud · NVIDIA',tags:'Magpie de-DE'});
    }
    if(canSpeak){
      const devices=voices.map(v=>({v,language:language(v.lang),german:/^de(?:[-_]|$)/i.test(v.lang)}));
      devices.sort((a,b)=>Number(b.german)-Number(a.german)||sortNames.compare(a.language,b.language)||sortNames.compare(a.v.name,b.v.name));
      const auto=browserVoice('');
      for(const {v,language:lang,automatic} of [{v:auto,language:language(auto?.lang||'de-DE'),automatic:true},...devices]){
        const group=v?.localService===true?local:v?.localService===false?cloud:unknown;
        const key=automatic?'':id(v);
        const description=[automatic&&v?.name,lang,group===cloud&&(namedProvider(v)||'Anbieter unbekannt')];
        group.items.push({key:browserId(key),browserKey:key,device:v,name:automatic?'Automatisch':v.name,
          place:place(v),detail:description.filter(Boolean).join(' · '),tags:'Browser '+(v?.lang||'de-DE')});
      }
    }
    return [ai,local,cloud,unknown];
  }
  function fillChoices(){
    const focused=list.contains(document.activeElement);
    const top=list.scrollTop;
    list.replaceChildren();
    pending.groups=voiceGroups();
    for(const group of pending.groups){
      const section=group.section=document.createElement('section');
      const heading=document.createElement('h4'),hint=document.createElement('small'),rows=document.createElement('div');
      heading.id='voice-heading-'+group.key;
      section.setAttribute('aria-labelledby',heading.id);
      group.label=document.createElement('span');
      hint.textContent=group.hint;
      heading.append(group.label,hint);
      if(group.key==='ai')rows.className='voice-grid';
      for(const item of group.items){
        const row=item.row=$('#voice-option').content.firstElementChild.cloneNode(true);
        const input=item.input=row.querySelector('input');
        input.value=item.key;
        input.setAttribute('aria-label',[item.name,item.detail,item.place].filter(Boolean).join(', '));
        row.querySelector('.voice-name').textContent=item.name;
        row.querySelector('small').textContent=item.detail||'';
        item.search=normalized([item.name,item.detail,item.place,item.tags,group.title,group.hint].join(' '));
        rows.append(row);
      }
      section.append(heading,rows);list.append(section);
    }
    const empty=pending.empty=document.createElement('p');
    empty.className='voice-empty';empty.setAttribute('role','status');list.append(empty);
    filterChoices();
    list.scrollTop=top;
    if(focused)(list.querySelector(':checked')||query).focus();
  }
  function filterChoices(){
    const words=normalized(query.value).trim().split(/\s+/);
    $('#voice-clear').hidden=!query.value;
    for(const b of filters.children)b.setAttribute('aria-pressed',String(b.dataset.filter===pending.filter));
    let total=0,selected=null,missing=true;
    for(const group of pending.groups){
      const match=pending.filter==='all'||group.key===pending.filter||(pending.filter==='cloud'&&group.key==='ai');
      let count=0;
      for(const item of group.items){
        const visible=match&&words.every(word=>item.search.includes(word));
        item.row.hidden=!visible;
        item.input.disabled=!visible;
        item.input.checked=visible&&item.key===pending.key;
        if(visible)count++;
        if(item.key===pending.key)missing=false;
        if(item.input.checked)selected=item;
      }
      group.section.hidden=!count;
      group.label.textContent=group.title+' ('+count+')';
      total+=count;
    }
    pending.empty.hidden=!!total;
    pending.empty.textContent=total?'':query.value?'Keine Stimme gefunden. Ändere die Suche oder den Filter.':
      pending.filter==='local'?'Der Browser meldet keine lokalen Stimmen.':'Keine Stimme verfügbar.';
    describeChoice(selected,missing);
  }
  function describeChoice(item,missing=false){
    const previous=pending.selected;
    if(item?.key!==previous?.key||item?.device!==previous?.device)stopSample();
    pending.selected=item;
    sample.disabled=applyButton.disabled=!item;
    details.hidden=!item;
    if(!item){
      details.open=false;
      status.textContent=missing?'Deine gespeicherte Stimme fehlt. Wähle eine andere Stimme aus.':
        pending.empty.hidden?'Wähle eine Stimme aus.':'';
      return;
    }
    if(!previous)status.textContent='';
    $('#voice-selected').textContent=item.name;
    $('#voice-place').textContent=item.place;
    $('#voice-info').textContent=item.ai?
      'Über Cloudflare erhält NVIDIA Magpie für die Hörprobe nur den Beispielsatz, beim Vorlesen den Text in Abschnitten. Beides nutzt dein NVIDIA-Kontingent.':
      browserInfo(item.device);
  }
  list.onchange=e=>{
    pending.key=e.target.value;
    filterChoices();
    e.target.closest('label').scrollIntoView({block:'nearest'});
  };
  list.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();e.target.click()}
  };
  function search(){
    filterChoices();list.scrollTop=0;
  }
  query.oninput=search;
  $('#voice-clear').onclick=()=>{query.value='';search();query.focus()};
  query.onkeydown=e=>{
    if(e.key==='Escape'&&query.value){e.preventDefault();$('#voice-clear').click()}
    if(e.key==='ArrowDown'||e.key==='Enter'){
      e.preventDefault();
      const match=list.querySelector(':checked')||list.querySelector('input:enabled');
      match?.focus();
      if(e.key==='Enter')match?.click();
    }
  };
  filters.onclick=e=>{
    if(!e.target.dataset.filter)return;
    pending.filter=e.target.dataset.filter;search();
  };

  function plainText(text){
    const plain=String(text||'').replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)/g,' Codeblock. ')
      .replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/g,' Formel. ')
      .replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1').replace(/https?:\/\/\S+/g,' Link ')
      .replace(/\[\d+\]/g,'').replace(/[*#`_>|]/g,' ')
      .replace(/([a-zäöüß\d)])\s*\n+/gi,'$1. ').replace(/\s+/g,' ').trim();
    return magpie?spokenUnits(plain):plain;
  }
  function spokenUnits(plain){
    return plain.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,'$3.$2.$1')
      .replace(/(\d)\s*°C\b/g,'$1 Grad Celsius').replace(/(\d)\s*°/g,'$1 Grad ')
      .replace(/(\d)\s*%/g,'$1 Prozent').replace(/(\d)\s*km\/h\b/g,'$1 Kilometer pro Stunde')
      .replace(/\s*→\s*/g,' nach ').replace(/\s*·\s*/g,', ').replace(/ +([.,])/g,'$1');
  }
  function chunks(text){
    const result=[];
    let rest=text;
    while(rest){
      // A short opening reduces startup time. Later calls keep whole
      // sentences together so the model has context for natural intonation.
      let end=Math.min(rest.length,magpie?(result.length?limit:190):155);
      if(end<rest.length){
        const part=rest.slice(0,end);
        const sentence=Math.max(...['. ','! ','? '].map(s=>part.lastIndexOf(s)));
        const clause=Math.max(...[', ','; ',': '].map(s=>part.lastIndexOf(s)));
        const space=part.lastIndexOf(' ');
        if(sentence>=40)end=sentence+1;
        else if(clause>=end*.55)end=clause+1;
        else if(space>=20)end=space;
        else if(/[\uD800-\uDBFF]/.test(part.at(-1)))end--;
      }
      result.push(rest.slice(0,end).trim());
      rest=rest.slice(end).trimStart();
    }
    return result;
  }

  async function recording(text,name,signal){
    const res=await nemoFetch('/api/speech',{method:'POST',headers:{'content-type':'application/json'},
      signal,cache:'no-store',body:JSON.stringify({voice:name,text})});
    if(!res.ok){
      const data=await res.json().catch(()=>null);
      throw Error(data?.error||'KI-Stimme momentan nicht verfügbar.');
    }
    if(!res.headers.get('content-type')?.startsWith('audio/wav'))throw Error('Keine abspielbare Aufnahme erhalten.');
    return res.blob();
  }

  // One audio element per playback. Buffer only the following clip, and
  // release both the active URL and pending requests on stop or voice switch.
  function audioReader(parts,name,speed,notify){
    const controller=new AbortController(),{signal}=controller,audio=new Audio();
    let index=0,queued=null,url='',paused=false,loading=false;
    const load=i=>recording(parts[i],name,signal).then(blob=>({blob}),error=>({error}));
    function release(){
      if(url)URL.revokeObjectURL(url);
      url='';
    }
    function stop(){
      if(signal.aborted)return;
      controller.abort();queued=null;
      audio.onended=audio.onerror=audio.onplaying=null;
      audio.pause();audio.removeAttribute('src');audio.load();release();
    }
    function failed(message){
      if(signal.aborted)return;
      stop();notify('error',index,message);
    }
    async function play(){
      if(signal.aborted)return;
      paused=false;
      if(loading)return;
      if(!url){
        loading=true;notify('loading',index);
        const result=await (queued||load(index));
        loading=false;queued=null;
        if(signal.aborted)return;
        if(result.error){failed(result.error.message);return}
        url=URL.createObjectURL(result.blob);
        audio.src=url;audio.playbackRate=speed;
      }
      if(paused)return;
      const src=url;
      try{await audio.play()}
      catch(e){
        if(signal.aborted||paused||url!==src)return;
        if(e.name==='NotAllowedError'){paused=true;notify('blocked',index)}
        else failed('Die Aufnahme lässt sich nicht abspielen.');
      }
    }
    audio.onplaying=()=>{
      if(signal.aborted||paused)return;
      notify('playing',index);
      if(index+1<parts.length&&!queued)queued=load(index+1);
    };
    audio.onended=()=>{
      if(signal.aborted)return;
      release();
      if(++index===parts.length){stop();notify('done',index)}
      else if(!paused)play();
    };
    audio.onerror=()=>failed('Die Aufnahme lässt sich nicht abspielen.');
    return {play,stop,pause(){paused=true;audio.pause()},setRate(value){speed=value;audio.playbackRate=value}};
  }

  const notice=$('#read-notice'),notify=$('#voice-notify');
  let draft,request;
  function preference(name=magpie,key=wanted){
    const v=browserVoice(key);
    const route=name?'NVIDIA-Cloud über Cloudflare':place(v);
    return {name,key,missing:!name&&!!key&&!v,route,
      title:name||v?.name||(key?'Stimme fehlt':'Automatisch'),
      token:JSON.stringify([name||null,name?null:key,name||!v?null:id(v),route]),
      info:name?'Cloudflare übermittelt den Vorlesetext abschnittsweise an NVIDIA Magpie. Dabei wird dein NVIDIA-Kontingent genutzt.':browserInfo(v)};
  }
  function showDraft(){
    $('#voice-summary').textContent=draft.title;
    $('#voice-route').textContent=draft.missing?'Bitte eine neue Stimme wählen':draft.route;
  }
  function prepareSettings(){
    draft=preference();showDraft();
    notify.checked=draft.missing||ld('nc.readSkip','')!==draft.token;
  }
  function saveSettings(){
    const next=preference(draft.name,draft.key);
    if(next.token!==draft.token||next.missing)return;
    if(next.name!==magpie||next.key!==wanted){
      stop();magpie=next.name;wanted=next.key;remember();mark();
    }
    try{L.setItem('nc.readSkip',JSON.stringify(notify.checked?'':next.token))}catch{}
  }
  $('#voice-settings').onclick=()=>choose(null,null,null,true);
  function start(text,message=null,host=null){
    if(session&&session.message===message){stop();return}
    stop();
    const current=preference();
    if(current.missing){choose(text,message,host);return}
    if(ld('nc.readSkip','')===current.token)return playText(text,message,host);
    request={text,message,host,token:current.token};
    $('#read-voice').textContent=current.title+' · '+current.route;
    $('#read-route').textContent=current.info;
    $('#read-skip').checked=false;
    notice.showModal();
  }
  $('#read-cancel').onclick=()=>{request=null;notice.close()};
  notice.oncancel=()=>{request=null};
  $('#read-confirm').onclick=()=>{
    if(!request)return;
    const {text,message,host,token}=request;
    request=null;notice.close();
    if(token!==preference().token)return start(text,message,host);
    if($('#read-skip').checked)try{L.setItem('nc.readSkip',JSON.stringify(token))}catch{}
    playText(text,message,host);
  };
  function mark(){
    const preferred=browserVoice(wanted);
    fallback.textContent='Browserstimme · '+place(preferred||browserVoice(''));
    if(session){
      const v=session.browser;
      const title=magpie||v?.name||'Automatisch';
      if(voice.firstElementChild.textContent!==title)voice.firstElementChild.textContent=title;
      voice.setAttribute('aria-label','Stimme ändern, '+title);
      const current=magpie?'Cloud · NVIDIA Magpie über Cloudflare':
        v?.localService===false&&namedProvider(v)?place(v)+' (laut Stimmname)':voiceLabel(v);
      if(location.textContent!==current)location.textContent=current;
    }
  }
  function cancel(){
    player?.stop();player=null;
    if(!active)return;
    active=null;
    try{synth.cancel()}catch{}
  }
  function stopSample(){
    const current=preview;preview=null;sampleBlocked=false;
    current?.stop();
    sample.textContent='Hörprobe';status.textContent='';
  }
  function stop(){
    request=null;if(notice.open)notice.close();
    stopSample();pending=null;
    if(dialog.open)dialog.close();
    cancel();session=null;bar.hidden=true;location.textContent='';mark();
    if(bar.parentElement!==$('#msgs').parentElement)$('#msgs').before(bar);
  }
  function error(message){
    cancel();
    state.textContent=message;
    if(magpie){
      session.failed=true;session.paused=true;toggle.textContent='Erneut versuchen';
      fallback.hidden=!synth;
    }else{
      toggle.hidden=true;voice.hidden=true;rate.hidden=true;
      stopButton.textContent='Schließen';
    }
  }
  function progress(s,loading=false){
    state.textContent=(s.paused?'Pause · ':loading?'KI lädt · ':'Abschnitt ')+(s.index+1)+' / '+s.parts.length;
    toggle.textContent=s.paused?'Fortsetzen':'Pause';
  }
  function playAI(s){
    if(!player){
      const from=s.index;
      player=audioReader(s.parts.slice(from),magpie,Number(rate.value),(event,index,message)=>{
        if(session!==s)return;
        if(event==='done'){stop();return}
        s.index=from+index;
        if(event==='error'){error(message);return}
        if(event==='blocked')s.paused=true;
        progress(s,event==='loading');
        if(event==='blocked')state.textContent='Zum Abspielen auf „Fortsetzen“ tippen.';
      });
    }
    player.play();
  }
  function play(){
    const s=session;
    if(!s)return;
    s.failed=false;fallback.hidden=true;
    progress(s);
    if(s.paused){if(player)player.pause();else cancel();return}
    if(magpie){playAI(s);return}
    cancel();
    if(!synth||!window.SpeechSynthesisUtterance)return error('Dieser Browser unterstützt kein Vorlesen. Probiere eine KI-Stimme.');
    const start=s.offset,text=s.parts[s.index].slice(start);
    try{
      const u=active=new SpeechSynthesisUtterance(text);
      const selected=s.browser;
      if(selected)u.voice=selected;
      u.lang=selected?.lang||'de-DE';u.rate=Number(rate.value);
      u.onboundary=e=>{
        if(active===u&&Number.isInteger(e.charIndex)&&e.charIndex>=0&&e.charIndex<text.length)s.offset=start+e.charIndex;
      };
      u.onend=()=>{
        if(active!==u)return;
        active=null;s.offset=0;
        if(++s.index===s.parts.length)stop();
        else play();
      };
      u.onerror=()=>{
        if(active===u)error('Vorlesen fehlgeschlagen. Prüfe die installierten Stimmen und die Audiofreigabe.');
      };
      synth.speak(u);
    }catch{error('Die Sprachausgabe ist auf diesem Gerät nicht verfügbar.')}
  }
  function playText(text,message,host){
    const browser=browserVoice(wanted);
    // Never silently replace a saved local voice with an online default.
    if(!magpie&&wanted&&!browser){choose(text,message,host);return}
    if(host)host.before(bar);
    bar.hidden=false;
    toggle.hidden=false;rate.hidden=false;voice.hidden=false;fallback.hidden=true;
    stopButton.textContent='Stopp';
    session={parts:chunks(plainText(text)),index:0,offset:0,paused:false,message,browser};
    mark();
    if(!session.parts.length)return error('Diese Antwort enthält keinen vorlesbaren Text.');
    play();
  }
  function choose(text,message=null,host=null,config=false){
    // In the player, keep the current position and the user's pause setting.
    const editing=!config&&!!session&&session.message===message&&!voice.hidden;
    const resume=editing&&!session.paused;
    if(!editing)stop();
    else if(resume){session.paused=true;play()}
    const selected=config?draft:preference();
    const key=selected.name?aiId(selected.name):browserId(selected.key);
    pending={text,message,host,config,editing,resume,key,filter:'all'};
    query.value='';details.open=false;
    applyButton.textContent=editing||config?'Übernehmen':'Weiter';
    refresh();
    dialog.showModal();
    list.scrollTop=0;
    pending.selected?.row.scrollIntoView({block:'nearest'});
  }
  function dismiss(){
    const resume=pending?.resume;
    stopSample();pending=null;dialog.close();
    if(resume&&session&&!session.failed){session.paused=false;play()}
  }
  function sync(){
    const message=session?.message||pending?.message||request?.message;
    if(message&&!displayedChat()?.msgs.includes(message))stop();
    else mark();
  }
  $('#voice-close').onclick=dismiss;
  dialog.oncancel=e=>{e.preventDefault();dismiss()};
  applyButton.onclick=()=>{
    if(!pending?.selected)return;
    const {text,message,host,selected,editing,resume}=pending;
    const name=selected.ai||'',key=selected.browserKey??wanted;
    if(pending.config){
      const next=preference(name,selected.browserKey??draft.key);
      if(next.token!==draft.token)notify.checked=true;
      draft=next;showDraft();settingsDirty=true;dismiss();return;
    }
    if(editing){
      if(name===magpie&&key===wanted&&(name||session.browser===selected.device)&&!session.failed)return dismiss();
      stopSample();pending=null;dialog.close();
      if(resume)session.paused=false;
      changeVoice(name,key);
    }else{
      magpie=name;wanted=key;remember();start(text,message,host);
    }
  };
  sample.onclick=()=>{
    const item=pending?.selected;
    if(!item)return;
    if(preview&&sampleBlocked){sampleBlocked=false;preview.play();return}
    if(preview){stopSample();return}
    const text=$('#voice-sample-text').textContent;
    sample.textContent='Stopp';
    if(!item.ai){
      try{
        const u=new SpeechSynthesisUtterance(text);
        if(item.device)u.voice=item.device;
        u.lang=item.device?.lang||'de-DE';
        const clip=preview={stop:()=>synth.cancel()};
        u.onend=u.onerror=e=>{
          if(preview!==clip)return;
          preview=null;stopSample();
          if(e?.error)status.textContent='Hörprobe nicht verfügbar.';
        };
        synth.speak(u);
      }catch{stopSample();status.textContent='Hörprobe nicht verfügbar.'}
      return;
    }
    preview=audioReader([text],item.ai,1,(event,_,message)=>{
      if(event==='error'||event==='done'){stopSample();status.textContent=message||'';return}
      if(event==='blocked'){sampleBlocked=true;sample.textContent='Starten';status.textContent='';return}
      status.textContent=event==='loading'?'Hörprobe wird erzeugt …':'';
      sample.textContent='Stopp';
    });
    preview.play();
  };
  toggle.onclick=()=>{if(session){session.paused=!session.paused;play()}};
  stopButton.onclick=stop;
  function changeVoice(name,key){
    const s=session,wasAI=!!magpie;
    cancel();magpie=name;wanted=key;
    if(s)s.browser=browserVoice(key);
    remember();mark();
    if(!s)return;
    if(wasAI!==!!magpie){
      const rest=s.parts.slice(s.index).join(' ').slice(s.offset);
      s.parts=chunks(magpie?spokenUnits(rest):rest);s.index=0;s.offset=0;
    }
    if(s.failed)s.paused=false;
    play();
  }
  fallback.onclick=()=>changeVoice('',browserVoice(wanted)?wanted:'');
  voice.onclick=()=>{if(session)choose(null,session.message)};
  rate.onchange=()=>{
    remember();
    if(magpie)player?.setRate(Number(rate.value));
    else play();
  };
  window.addEventListener('pagehide',stop);
  refresh();
  return {start,prepareSettings,saveSettings,stop,sync};
})();
