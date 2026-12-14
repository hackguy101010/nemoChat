const speechPlayer=(()=>{
  const {voices:names,limit}=JSON.parse('/* VOICE_CONFIG */');
  const bar=$('#speech-bar'),toggle=$('#speech-toggle'),state=$('#speech-state'),
    voice=$('#speech-voice'),rate=$('#speech-rate'),stopButton=$('#speech-stop'),fallback=$('#speech-fallback');
  const dialog=$('#voice-dialog'),choice=$('#voice-choice'),sample=$('#voice-preview'),status=$('#voice-status');
  const synth=window.speechSynthesis,settings=ld('nc.speech',{});
  let wanted=settings.voice||'',magpie=names.includes(settings.magpie)?settings.magpie:'',
    voices=[],session=null,active=null,player=null,pending=null,preview=null,sampleBlocked=false;
  if([...rate.options].some(o=>o.value===settings.rate))rate.value=settings.rate;
  const id=v=>v.voiceURI||v.name+'|'+v.lang;
  const aiId=name=>'magpie:'+name;
  for(const name of names)choice.add(new Option(name,name));
  function remember(){
    try{L.setItem('nc.speech',JSON.stringify({voice:wanted,rate:rate.value,...(magpie?{magpie}:{})}))}catch{}
  }
  function refresh(){
    try{voices=synth?.getVoices()||[]}catch{voices=[]}
    voices=[...voices].sort((a,b)=>Number(/^de/i.test(b.lang))-Number(/^de/i.test(a.lang))||a.name.localeCompare(b.name));
    voice.replaceChildren();
    if(magpie){
      const group=document.createElement('optgroup');group.label='KI-Stimmen · NVIDIA';
      for(const name of names)group.append(new Option('KI · '+name,aiId(name)));
      voice.append(group);
    }
    const group=document.createElement('optgroup');group.label='Browserstimmen';
    group.append(new Option('Deutsch · automatisch',''));
    for(const v of voices)group.append(new Option(v.name+' · '+v.lang+(v.localService?'':' · online'),id(v)));
    voice.append(group);
    voice.value=magpie?aiId(magpie):voices.some(v=>id(v)===wanted)?wanted:'';
  }
  synth?.addEventListener?.('voiceschanged',refresh);

  function plainText(text){
    const plain=String(text||'').replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)/g,' Codeblock. ')
      .replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/g,' Formel. ')
      .replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1').replace(/https?:\/\/\S+/g,' Link ')
      .replace(/\[\d+\]/g,'').replace(/[*#`_>|]/g,' ')
      .replace(/([a-zäöüß\d)])\s*\n+/gi,'$1. ').replace(/\s+/g,' ').trim();
    if(!magpie)return plain;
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

  function mark(){
    for(const button of document.querySelectorAll('[data-a="tts"]')){
      const index=Number(button.closest('[data-i]')?.dataset.i);
      button.textContent=session?.message&&displayedChat()?.msgs[index]===session.message?'Stopp':magpie?'Vorlesen · '+magpie:'Vorlesen';
    }
    $('#out-read').textContent=magpie?'Vorlesen · '+magpie:'Vorlesen';
  }
  function cancel(){
    player?.stop();player=null;
    if(!active)return;
    active=null;
    try{synth.cancel()}catch{}
  }
  function stopSample(){
    preview?.stop();preview=null;sampleBlocked=false;
    sample.textContent='Hörprobe abspielen';status.textContent='';
  }
  function stop(){
    stopSample();pending=null;
    if(dialog.open)dialog.close();
    cancel();session=null;bar.hidden=true;mark();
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
      const selected=voices.find(v=>id(v)===voice.value)||
        voices.find(v=>/^de/i.test(v.lang)&&v.localService)||voices.find(v=>/^de/i.test(v.lang));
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
  function start(text,message=null,host=null){
    if(session&&session.message===message){stop();return}
    stop();refresh();
    if(host)host.before(bar);
    bar.hidden=false;
    toggle.hidden=false;rate.hidden=false;voice.hidden=false;fallback.hidden=true;
    stopButton.textContent='Stopp';
    session={parts:chunks(plainText(text)),index:0,offset:0,paused:false,message};
    if(!session.parts.length)return error('Diese Antwort enthält keinen vorlesbaren Text.');
    mark();play();
  }
  function choose(text,message=null,host=null){
    stop();pending={text,message,host};
    choice.value=magpie||names[0];
    dialog.showModal();
  }
  function apply(name){
    if(!pending)return;
    const {text,message,host}=pending;
    magpie=name;remember();start(text,message,host);
  }
  function sync(){
    const message=session?.message||pending?.message;
    if(message&&!displayedChat()?.msgs.includes(message))stop();
    else if(session||magpie)mark();
  }
  $('#voice-close').onclick=stop;
  dialog.oncancel=()=>{stopSample();pending=null};
  $('#voice-apply').onclick=()=>apply(choice.value);
  $('#voice-browser').onclick=()=>apply('');
  choice.onchange=stopSample;
  sample.onclick=()=>{
    if(preview&&sampleBlocked){sampleBlocked=false;preview.play();return}
    if(preview){stopSample();return}
    preview=audioReader([$('#voice-sample-text').textContent],choice.value,1,(event,_,message)=>{
      if(event==='error'||event==='done'){stopSample();status.textContent=message||'';return}
      if(event==='blocked'){sampleBlocked=true;sample.textContent='Hörprobe starten';status.textContent='';return}
      status.textContent=event==='loading'?'Hörprobe wird erzeugt …':'';
      sample.textContent='Hörprobe stoppen';
    });
    preview.play();
  };
  toggle.onclick=()=>{if(session){session.paused=!session.paused;play()}};
  stopButton.onclick=stop;
  function changeVoice(name,local){
    const s=session,wasAI=!!magpie;
    cancel();magpie=name;wanted=local;remember();refresh();mark();
    if(!s)return;
    if(wasAI&&!magpie){
      s.parts=chunks(s.parts.slice(s.index).join(' '));s.index=0;s.offset=0;
    }
    if(s.failed)s.paused=false;
    play();
  }
  fallback.onclick=()=>changeVoice('',wanted);
  voice.onchange=()=>{
    const name=magpie&&names.find(n=>aiId(n)===voice.value);
    changeVoice(name||'',name?wanted:voice.value);
  };
  rate.onchange=()=>{
    remember();
    if(magpie)player?.setRate(Number(rate.value));
    else play();
  };
  window.addEventListener('pagehide',stop);
  return {start,choose,stop,sync};
})();
