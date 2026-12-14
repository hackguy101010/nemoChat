// A single utterance at a time avoids long queues and stale completion events
// in mobile browsers. Resume from the last word boundary the engine reported.
const speechPlayer=(()=>{
  const bar=$('#speech-bar'),toggle=$('#speech-toggle'),state=$('#speech-state'),
    voice=$('#speech-voice'),rate=$('#speech-rate'),stopButton=$('#speech-stop');
  const synth=window.speechSynthesis,settings=ld('nc.speech',{});
  let wanted=settings.voice||'',voices=[],session=null,active=null;
  if([...rate.options].some(o=>o.value===settings.rate))rate.value=settings.rate;
  const id=v=>v.voiceURI||v.name+'|'+v.lang;
  function refresh(){
    try{voices=synth?.getVoices()||[]}catch{voices=[]}
    voices=[...voices].sort((a,b)=>Number(/^de/i.test(b.lang))-Number(/^de/i.test(a.lang))||a.name.localeCompare(b.name));
    voice.replaceChildren(new Option('Deutsch · automatisch',''));
    for(const v of voices)voice.add(new Option(v.name+' · '+v.lang+(v.localService?'':' · online'),id(v)));
    voice.value=voices.some(v=>id(v)===wanted)?wanted:'';
  }
  synth?.addEventListener?.('voiceschanged',refresh);
  function chunks(text){
    const plain=String(text||'').replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)/g,' Codeblock. ')
      .replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)/g,' Formel. ')
      .replace(/!?\[([^\]]*)\]\([^)]+\)/g,'$1').replace(/https?:\/\/\S+/g,' Link ')
      .replace(/\[\d+\]/g,'').replace(/[*#`_>|]/g,' ').replace(/\s+/g,' ').trim();
    const result=[];
    let rest=plain;
    while(rest){
      let end=Math.min(rest.length,155);
      if(end<rest.length){
        const part=rest.slice(0,end);
        const sentence=Math.max(...['. ','! ','? '].map(s=>part.lastIndexOf(s)));
        const space=part.lastIndexOf(' ');
        if(sentence>=40)end=sentence+1;
        else if(space>=20)end=space;
        else if(/[\uD800-\uDBFF]/.test(part.at(-1)))end--;
      }
      result.push(rest.slice(0,end).trim());
      rest=rest.slice(end).trimStart();
    }
    return result;
  }
  function mark(){
    for(const button of document.querySelectorAll('[data-a="tts"]')){
      const index=Number(button.closest('[data-i]')?.dataset.i);
      button.textContent=session?.message&&displayedChat()?.msgs[index]===session.message?'Stopp':'Vorlesen';
    }
  }
  function cancel(){
    if(!active)return;
    active=null;
    try{synth.cancel()}catch{}
  }
  function stop(){
    cancel();session=null;bar.hidden=true;mark();
    if(bar.parentElement!==$('#msgs').parentElement)$('#msgs').before(bar);
  }
  function error(message){
    cancel();
    state.textContent=message;
    toggle.hidden=true;voice.hidden=true;rate.hidden=true;
    stopButton.textContent='Schließen';
  }
  function play(){
    const s=session;
    if(!s)return;
    cancel();
    state.textContent=(s.paused?'Pause · ':'Abschnitt ')+(s.index+1)+' / '+s.parts.length;
    toggle.textContent=s.paused?'Fortsetzen':'Pause';
    if(s.paused)return;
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
    toggle.hidden=false;rate.hidden=false;voice.hidden=false;
    stopButton.textContent='Stopp';
    session={parts:chunks(text),index:0,offset:0,paused:false,message};
    if(!synth||!window.SpeechSynthesisUtterance)return error('Dieser Browser unterstützt kein Vorlesen.');
    if(!session.parts.length)return error('Diese Antwort enthält keinen vorlesbaren Text.');
    mark();play();
  }
  function sync(){
    if(session?.message&&!displayedChat()?.msgs.includes(session.message))stop();
    else if(session)mark();
  }
  toggle.onclick=()=>{if(session){session.paused=!session.paused;play()}};
  stopButton.onclick=stop;
  rate.onchange=voice.onchange=e=>{
    if(e.target===voice)wanted=voice.value;
    try{L.setItem('nc.speech',JSON.stringify({voice:wanted,rate:rate.value}))}catch{}
    play();
  };
  window.addEventListener('pagehide',stop);
  return {start,stop,sync};
})();
