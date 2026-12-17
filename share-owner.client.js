const sharedChats=new Set();
function showSharedBar() {
  $('#share-bar').hidden=!sharedChats.has(curId);
}
if(!nemoMember){
  const sheet=$('#share-dialog'),panel=$('#shared-dialog'),preview=$('#share-preview'),status=$('#share-feedback'),
    title=$('#share-title'),ack=$('#share-checked'),create=$('#share-create'),link=$('#share-url');
  let session=null,clean=null,epoch=0,issued=null,expiryTimer;
  const owner=(body,signal)=>shareRequest('/api/shares',null,body,signal);
  const role=()=>sheet.querySelector('[name=share-role]:checked').value;
  const date=t=>new Date(t).toLocaleString('de-DE',{dateStyle:'short',timeStyle:'short'});
  function note(text,error=false) {
    status.textContent=text;status.toggleAttribute('data-error',error);
    if(error) status.scrollIntoView({block:'nearest'});
  }
  async function index() {
    const start=++epoch;
    try {
      const result=await owner({action:'index'},AbortSignal.timeout(10000));
      if(start!==epoch||!Array.isArray(result.chats))return;
      sharedChats.clear();for(const id of result.chats)sharedChats.add(id);showSharedBar();
    }catch{}
  }
  void index();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void index()});

  function clearLink() {
    clearTimeout(expiryTimer);issued=null;
    link.value='';$('#share-created').hidden=true;$('#share-link-info').textContent='';
  }
  function checkExpiry() {
    clearTimeout(expiryTimer);
    if(!issued?.expires)return;
    const remaining=issued.expires-Date.now();
    if(remaining>0){
      expiryTimer=setTimeout(checkExpiry,Math.min(remaining,2147483647));
      return;
    }
    clearLink();note('Der angezeigte Link ist abgelaufen. Erstelle bei Bedarf einen neuen Link.');
  }
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkExpiry()});
  function update() {
    const s=session;
    if(!s)return;
    const selected=s.rows.filter(row=>row.box.checked);
    const files=selected.filter(row=>row.file);
    const size=files.reduce((n,row)=>n+row.file.size,0);
    const texts=selected.length-files.length;
    $('#share-count').textContent='Vorschau · '+texts+(texts===1?' Nachricht':' Nachrichten')+' · '+files.length+(files.length===1?' Datei':' Dateien');
    $('#share-cost').hidden=role()!=='edit';
    const tooBig=files.length>8||size>5*1024*1024;
    create.disabled=s.busy||$('#share-options').hidden||!title.value.trim()||!ack.checked||!selected.length||tooBig;
    if(tooBig) note('Wähle höchstens 8 Dateien mit zusammen 5 MiB aus.',true);
  }
  function add(s,caption,text,checked,fields={},disabled=false,image=null) {
    const label=document.createElement('label'),box=document.createElement('input'),
      span=document.createElement('span'),head=document.createElement('strong');
    head.textContent=caption;box.type='checkbox';box.checked=checked;box.disabled=disabled;
    span.append(head,document.createTextNode(text));
    if(image){const pic=document.createElement('img');pic.alt='Vorschau';pic.onerror=()=>pic.remove();pic.src=image;span.append(pic)}
    label.append(box,span);preview.append(label);s.rows.push({box,...fields});
  }
  function localPreview(s) {
    for(const m of s.chat.msgs) {
      if(!['assistant','user'].includes(m.role))continue;
      // Use only final visible text. Do not copy raw documents, internal reasoning, steps, sources or prompts.
      const user=m.role==='user';
      const content=user?m.content:NemoTools.visibleAnswer(chatRuns.has(m)?split(m).c:m.content).trimStart();
      if(content?.trim())add(s,user?'Du':'Nemo',content,true,{message:{role:m.role,content}});
      for(const d of [...(m.docs||[]),...(m.outputs||[]),...(m.images||[]).map((img,i)=>({name:'Bild-'+(i+1)+(img.startsWith('data:image/jpeg')?'.jpg':'.png'),img}))]){
        let file=d.localFile instanceof Blob?d.localFile:null;
        const image=okImg(d.img)?d.img:null;
        if(!file && image)file=new Blob([Uint8Array.from(atob(image.split(',')[1]),ch=>ch.charCodeAt(0))],{type:image.split(';')[0].slice(5)});
        const ok=file?.size>0&&file.size<=5*1024*1024;
        const name=sharedFileName(d.name);
        add(s,'Anhang · '+(ok?Math.ceil(file.size/1024)+' KB':file?'Zu groß oder leer':'Nur auf dem Ursprungsgerät verfügbar'),name,false,{file,name},!ok,image);
      }
    }
  }
  function render(s,data) {
    s.data=data;s.rows=[];preview.replaceChildren();ack.checked=false;
    const existing=!!data.room;
    if(issued&&!data.links.some(item=>item.id===issued.id))clearLink();
    epoch++;
    if(existing)sharedChats.add(s.chat.id);else sharedChats.delete(s.chat.id);
    showSharedBar();
    $('#share-existing').hidden=$('#share-delete').hidden=!existing;
    $('#share-selection').hidden=existing;
    $('#share-review').open=!existing;
    $('#share-options').hidden=false;
    title.value=existing?data.title:s.chat.title.slice(0,120);title.readOnly=existing;
    $('#share-notice').textContent=existing?
      'Alle Links zu diesem Chat zeigen denselben gemeinsamen Verlauf. Neue private Nachrichten bleiben privat.':
      'Prüfe die markierten Texte auf private Angaben. Anhänge wählst du einzeln aus (max. 8 Dateien, zusammen 5 MiB). Neue Beiträge teilst du nur im gemeinsamen Verlauf.';
    if(existing){
      for(const m of data.messages)add(s,({ai:'Nemo',owner:'Du',guest:'Gast'})[m.author],m.text,true,{},true);
      for(const f of data.files)add(s,'Anhang',sharedFileName(f.name),true,{file:f},true);
    }else localPreview(s);
    const list=$('#share-links');
    list.replaceChildren();
    if(!data.links.length)list.textContent='Keine aktiven Links.';
    for(const item of data.links){
      const row=document.createElement('div'),desc=document.createElement('span'),end=document.createElement('small'),remove=document.createElement('button');
      desc.textContent=(item.role==='view'?'Nur ansehen':'Mitarbeiten')+' · '+item.id.slice(0,6);
      end.textContent='Erstellt '+date(item.created)+' · '+(item.expires?'bis '+date(item.expires):'Unbefristet');
      desc.append(end);remove.type='button';remove.textContent='Widerrufen';
      remove.setAttribute('aria-label','Link '+item.id.slice(0,6)+' widerrufen');
      remove.onclick=()=>modify(s,'revoke',item.id);
      row.append(desc,remove);list.append(row);
    }
    update();
  }
  async function load(s) {
    const data=await owner({action:'manage',chat:s.chat.id},s.ctl.signal);
    if(session===s)render(s,data);
  }
  async function refreshAfterWrite(s,success) {
    // The write is already confirmed. Keep the one-time URL available,
    // but do not offer actions based on a stale preview or link list.
    note(success);
    try {await load(s)}catch{
      if(session!==s)return;
      ack.checked=false;
      $('#share-options').hidden=true;
      note(success+' Die Liste konnte nicht aktualisiert werden. Öffne „Chat teilen“ erneut.',true);
    }
  }
  async function run(s,fn) {
    if(!s||s!==session||s.busy)return;
    s.busy=true;update();note('Bitte warten …');
    $('#share-options').inert=true;
    try {await fn()}catch(error){if(session===s)note(error.message,true)}
    finally {
      if(session===s){s.busy=false;$('#share-options').inert=false;update()}
    }
  }
  async function modify(s,action,id) {
    const deleting=action==='delete';
    const item=s?.data.links.find(link=>link.id===id);
    if(!deleting&&!item)return;
    if(!await confirmRemoval(deleting?'Gemeinsamen Verlauf löschen?':'Link widerrufen?',
      deleting?'Alle Links, gemeinsamen Beiträge und geteilten Dateikopien werden gelöscht. Dein privater Chat bleibt erhalten.':
      'Link '+id.slice(0,6)+' · '+(item.role==='view'?'Nur ansehen':'Mitarbeiten')+
      '. Alle Personen mit diesem Link verlieren den Zugriff. Bereits geladene Inhalte bleiben bei ihnen.',
      deleting?'Verlauf löschen':'Widerrufen',s.ctl.signal))return;
    await run(s,async()=>{
      await owner({action,link:id,chat:s.chat.id,room:s.data.room},s.ctl.signal);
      if(session!==s)return;
      if(deleting||issued?.id===id)clearLink();
      if(deleting){epoch++;sharedChats.delete(s.chat.id);showSharedBar()}
      await refreshAfterWrite(s,deleting?'Gemeinsamer Verlauf gelöscht.':'Link widerrufen.');
    });
  }
  $('#share-chat').onclick=()=>{
    const chat=chats.find(c=>c.id===editingChat?.id);
    if(!chat)return;
    session?.ctl.abort();
    const s=session={chat,ctl:new AbortController(),rows:[]};
    sheet.querySelector('[name=share-role][value=view]').checked=true;
    sheet.querySelector('[name=share-ttl][value="168"]').checked=true;
    $('#share-options').hidden=true;clearLink();ack.checked=false;
    sheet.showModal();sheet.querySelector('.sheet-body').scrollTop=0;
    run(s,async()=>{
      await load(s);if(s===session)note('');
    });
  };
  sheet.onclose=()=>{
    if(sheet.open)return;
    session?.ctl.abort();session=null;clearLink();preview.replaceChildren();$('#share-links').replaceChildren();title.value='';
    note('');
  };
  $('#share-back').onclick=()=>sheet.close();
  function selectionChanged(e) {
    if(e.target!==ack)ack.checked=false;
    note(issued&&['share-role','share-ttl'].includes(e.target?.name)?
      'Die Auswahl gilt für den nächsten Link. Der angezeigte Link behält seine Rechte und Laufzeit.':'');update();
  }
  $('#share-options').onchange=selectionChanged;
  title.oninput=selectionChanged;
  $('#share-all').onclick=()=>{for(const r of session.rows)if(r.message)r.box.checked=true;selectionChanged({})};
  $('#share-none').onclick=()=>{for(const r of session.rows)r.box.checked=false;selectionChanged({})};
  $('#share-delete').onclick=()=>modify(session,'delete');
  create.onclick=()=>{
    const s=session;
    if(!s||create.disabled||!ack.checked||!chats.includes(s.chat))return;
    const request={chat:s.chat.id,role:role(),hours:Number(sheet.querySelector('[name=share-ttl]:checked').value)};
    let body;
    if(s.data.room)body={...request,action:'issue',room:s.data.room,rev:s.data.rev};
    else {
      const rows=s.rows.filter(r=>r.box.checked);
      body=new FormData();
      body.append('data',JSON.stringify({...request,action:'create',title:title.value.trim(),messages:rows.filter(r=>r.message).map(r=>r.message)}));
      for(const row of rows)if(row.file)body.append('file',row.file,row.name);
    }
    run(s,async()=>{
      ack.checked=false;
      const result=await owner(body,s.ctl.signal);
      if(s!==session)return;
      clearLink();
      epoch++;sharedChats.add(s.chat.id);showSharedBar();
      issued={id:result.id,expires:result.expires};
      $('#share-link-info').textContent=(request.role==='view'?'Nur ansehen':'Mitarbeiten')+
        ' · '+result.id.slice(0,6)+' · '+(result.expires?'bis '+date(result.expires):'Unbefristet');
      link.value=location.origin+'/geteilt#'+result.token;
      $('#share-created').hidden=false;ack.checked=false;
      checkExpiry();
      sheet.querySelector('.sheet-body').scrollTop=0;
      link.focus();link.select();link.scrollLeft=0;
      await refreshAfterWrite(s,(request.role==='view'?'Leselink':'Mitarbeitslink')+' · '+result.id.slice(0,6)+' erstellt.');
    });
  };
  $('#share-copy').onclick=async()=>{
    checkExpiry();
    const current=issued;
    if(!current||!link.value||!sheet.open)return;
    try{
      await navigator.clipboard.writeText(link.value);
      if(issued===current&&sheet.open)note('Link kopiert.');
    }catch{
      if(issued!==current||!sheet.open)return;
      link.focus();link.select();note('Link markiert. Du kannst ihn jetzt kopieren.');
    }
  };
  async function openShared(chat,room) {
    if(!room||panel.open)return;
    if(!window.markdownit&&!document.getElementById('shared-markdown')) {
      const script=document.createElement('script');script.id='shared-markdown';script.src='/assets/task-markdown.js';
      document.head.append(script);
    }
    panel.showModal();
    clean=mountShared((data,signal)=>owner({...data,room,chat},signal),()=>panel.close());
  }
  panel.onclose=()=>{
    clean?.();clean=null;
    const s=session;
    if(s&&sheet.open)run(s,async()=>{await load(s);if(s===session)note('')});
  };
  $('#share-open').onclick=()=>openShared(session.chat.id,session.data.room);
  $('#share-enter').onclick=async()=>{
    const chat=curId,button=$('#share-enter');
    button.disabled=true;
    try{
      const data=await owner({action:'manage',chat},AbortSignal.timeout(12000));
      if(curId!==chat)return;
      if(!data.room){sharedChats.delete(chat);showSharedBar();return}
      button.textContent='Gemeinsamen Verlauf öffnen';openShared(chat,data.room);
    }catch{if(curId===chat)button.textContent='Erneut öffnen'}
    finally{button.disabled=false}
  };
}
