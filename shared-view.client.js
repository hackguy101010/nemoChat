// Old rooms can contain direction controls that disguise a file extension.
// Use exactly the name shown in the preview when requesting a download.
function sharedFileName(value){
  const name=String(value||'').replace(/[\\/\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,'_').trim();
  return !name||/^\.+$/.test(name)?'Datei':name;
}

async function shareRequest(endpoint,authorization,body,signal) {
  const isForm=body instanceof FormData;
  const send=authorization?fetch:nemoFetch;
  const response=await send(endpoint,{method:'POST',credentials:authorization?'omit':'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    signal:AbortSignal.any([signal,AbortSignal.timeout(100000)]),
    headers:{...(authorization?{authorization}:{}),...(isForm?{}:{'content-type':'application/json'})},body:isForm?body:JSON.stringify(body)});
  if (response.ok && body.action==='file') return response.blob();
  const result=await response.json().catch(()=>null);
  if (!response.ok||!result) throw Object.assign(new Error(result?.error||'Die Anfrage ist fehlgeschlagen.'),{status:response.status});
  return result;
}

function mountShared(call,close) {
  const root=document.getElementById('shared-surface'),find=s=>root.querySelector(s);
  const title=find('#shared-title'),stream=find('#shared-stream'),files=find('.shared-attachments'),log=find('#shared-log');
  const compose=find('#shared-compose'),state=find('#shared-state'),input=find('textarea'),form=find('form'),reload=find('#shared-reload');
  const life=new AbortController(),signal=life.signal;
  const submit=find('[type=submit]');
  let rev=null,reading=null,sending=false,hint='',expired=false,readFailed=false,awaitingRevision=false;
  title.textContent='Gemeinsamer Verlauf';
  stream.replaceChildren();files.replaceChildren();input.value='';compose.hidden=true;
  find('#shared-access').textContent='Nemo Chat · Geteilt';
  find('#shared-close').hidden=!close;
  if (close) find('#shared-close').onclick=close;
  // Keep the keyboard focus on refresh while polling in the background.
  const loading=value=>reload.setAttribute('aria-disabled',String(value));
  reload.disabled=false;
  let md;
  function note(text,error=false) {
    state.textContent=text;state.toggleAttribute('data-error',error);
    if(error)state.scrollIntoView({block:'nearest'});
  }
  function report(error) {
    if (signal.aborted||expired) return;
    if (error.status===404||error.status===401) {
      expired=true;compose.hidden=true;reload.disabled=true;
      title.textContent='Zugriff beendet';stream.replaceChildren();files.replaceChildren();
      find('#shared-access').textContent='Nemo Chat';input.value='';
    }
    const message=error.message||'Keine Verbindung. Bitte erneut versuchen.';
    note(awaitingRevision&&!expired?'Nachricht gesendet. Bitte aktualisiere den Verlauf. '+message:message,true);
  }
  async function download(f,button) {
    button.disabled=true;
    try {
      const file=await call({action:'file',file:f.id},signal);
      if (expired||signal.aborted) return;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(file);link.download=sharedFileName(f.name);link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch (error) {report(error)}
    finally {button.disabled=false}
  }
  function display(data) {
    const near=rev===null||log.scrollHeight-log.scrollTop-log.clientHeight<110;
    const owner=data.role==='owner',view=data.role==='view';
    title.textContent=data.title;
    find('#shared-access').textContent='Nemo Chat · '+(owner?'Eigentümer':view?'Nur ansehen':'Mitarbeiten');
    compose.hidden=view;
    hint=view?'Nur ansehen · Neue Beiträge erscheinen automatisch.':
      'Alle mit Link sehen neue Beiträge.'+(owner?'':' Max. 30 KI-Anfragen pro Tag und Link.');
    if (rev===null) for (const f of data.files) {
      const button=document.createElement('button');
      button.type='button';button.textContent='↓ '+sharedFileName(f.name)+' · '+Math.ceil(f.size/1024)+' KB';
      button.onclick=()=>download(f,button);files.append(button);
    }
    md??=window.markdownit?.({html:false,linkify:false,breaks:true}).disable(['image','link','autolink']);
    for (const m of data.messages.slice(stream.children.length)) {
      const article=document.createElement('article'),label=document.createElement('strong'),text=document.createElement('div');
      label.textContent=({owner:'Eigentümer',guest:'Gast',ai:'Nemo'})[m.author];
      if (m.author==='owner') article.className='own';
      if (md&&m.author==='ai') text.innerHTML=md.render(m.text);
      else {text.textContent=m.text;text.style.whiteSpace='pre-wrap'}
      article.append(label,text);stream.append(article);
    }
    rev=data.rev;
    if (near) {
      log.scrollTop=log.scrollHeight;
      const last=stream.lastElementChild;
      if(last&&last.offsetHeight>log.clientHeight)
        log.scrollTop+=last.getBoundingClientRect().top-log.getBoundingClientRect().top-10;
    }
  }
  async function read(manual=false) {
    if (reading||sending||expired||signal.aborted) return;
    const current=reading=new AbortController();
    loading(true);
    try {
      const data=await call({action:'read',rev},AbortSignal.any([signal,current.signal]));
      if (reading!==current||expired||signal.aborted||sending) return;
      // A confirmed send advances the revision. Let the next draft be
      // edited immediately, but never post it against the previous history.
      if(awaitingRevision&&(data.unchanged||!(data.rev>rev))){
        readFailed=true;
        note('Nachricht gesendet. Bitte aktualisiere den Verlauf vor dem nächsten Beitrag.',true);
        return;
      }
      if(data.rev<rev)return;
      if (!data.unchanged) display(data);
      awaitingRevision=false;submit.disabled=false;
      if(manual||readFailed||!state.hasAttribute('data-error'))note(hint);
      readFailed=false;
    } catch(error) {
      if(reading===current){readFailed=true;report(error)}
    } finally {
      if(reading===current&&!signal.aborted){reading=null;loading(expired)}
    }
  }
  reload.onclick=()=>read(true);
  function missingText(){
    note('Gib eine Nachricht ein.',true);
    input.focus();
  }
  input.addEventListener('invalid',event=>{event.preventDefault();missingText()},{signal});
  input.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!matchMedia('(pointer:coarse)').matches){e.preventDefault();form.requestSubmit()}
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if (sending||awaitingRevision||expired||signal.aborted||compose.hidden) return;
    if (!input.value.trim()) return missingText();
    const ai=find('#shared-ai').checked;
    // An older poll cannot confirm a write. Release its slot so the send
    // always gets an immediate, fresh read, even on a slow connection.
    reading?.abort();reading=null;readFailed=false;loading(true);
    const fromButton=document.activeElement===submit;
    sending=true;input.readOnly=true;submit.disabled=true;
    note(ai?'Nemo antwortet …':'Nachricht wird gesendet …');
    try {
      await call({action:'send',rev,text:input.value,ai},signal);
      if (signal.aborted||expired) return;
      awaitingRevision=true;
      input.value='';note('Nachricht gesendet. Verlauf wird aktualisiert …');log.scrollTop=log.scrollHeight;
    } catch(error) {report(error)}
    finally {
      if (!signal.aborted) {
        sending=false;input.readOnly=false;submit.disabled=awaitingRevision;
        await read();
        if (fromButton&&!expired&&!signal.aborted&&document.activeElement===document.body) input.focus();
      }
    }
  };
  input.readOnly=false;submit.disabled=false;
  note('Verlauf wird geladen …');
  const timer=setInterval(()=>{if(!document.hidden)void read()},10000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void read()},{signal});
  void read();
  return ()=>{
    life.abort();clearInterval(timer);stream.replaceChildren();files.replaceChildren();
    title.textContent='Gemeinsamer Verlauf';state.textContent='';find('#shared-access').textContent='Nemo Chat';
    compose.hidden=true;input.value='';form.onsubmit=input.onkeydown=reload.onclick=null;
  };
}

function startGuest() {
  // The fragment never enters the request URL. No account data or browser storage is needed.
  window.addEventListener('hashchange',()=>location.reload());
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  const token=location.hash.slice(1);
  mountShared((body,signal)=>shareRequest('/api/shared','Share '+(/^[0-9a-f]{64}$/.test(token)?token:'invalid'),body,signal));
}
