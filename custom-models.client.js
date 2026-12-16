// The provider key is write-only. Only the revision is kept in this tab.
const nvidiaAccess=(()=>{
  if(!nemoMember)return {render(){}};
  $('#member-models').hidden=false;
  const title=$('#member-access'),description=$('#member-access-note');
  if(!nemoOwnNvidia){
    title.textContent='Geteilter NVIDIA-Zugang';
    description.textContent='Integrierte Modelle und KI-Stimmen nutzen das Kontingent des Eigentümers. Für eigene API-Modelle hinterlegst du deinen eigenen Schlüssel.';
    return {render(){}};
  }
  const dialog=$('#nvidia-dialog'),key=$('#nvidia-key'),save=$('#nvidia-save'),remove=$('#nvidia-remove');
  const status=$('#nvidia-status'),manage=$('#nvidia-manage');
  let revision,epoch=0,saving;
  title.textContent='Eigener NVIDIA-Zugang';
  manage.hidden=false;
  function render(){
    const empty=revision===null;
    $('#nvidia-start').hidden=!empty||isCustom(activeModel());
    manage.textContent=empty?'NVIDIA-Schlüssel hinzufügen':'NVIDIA-Schlüssel verwalten';
    description.textContent=revision?'Dein Schlüssel ist für die integrierten NVIDIA-Modelle und KI-Stimmen hinterlegt.':
      'Nutze die integrierten Modelle mit deinem NVIDIA-Schlüssel oder richte ein eigenes API-Modell ein.';
  }
  function note(text,error=false){
    status.textContent=text;status.toggleAttribute('data-error',error);
  }
  function pending(value){
    key.disabled=save.disabled=remove.disabled=value;
  }
  async function request(method,body){
    const res=await nemoFetch('/api/nvidia-key',{method,headers:{'content-type':'application/json'},
      signal:AbortSignal.timeout(15000),body:JSON.stringify(body)});
    const result=await res.json().catch(()=>null);
    if(!res.ok||!result||!(result.revision===null||typeof result.revision==='string'))
      throw Error(result?.error||'Dein NVIDIA-Zugang ist gerade nicht erreichbar.');
    return result.revision;
  }
  async function load(edit=false){
    if(!edit&&(dialog.open||saving))return;
    const id=++epoch;
    if(edit){
      pending(true);key.value='';remove.hidden=true;note('Zugang wird geladen …');
      if(!dialog.open)dialog.showModal();
    }
    try{
      if(saving)await saving;
      if(id!==epoch)return;
      const current=await request('GET');
      if(id!==epoch)return;
      revision=current;render();
      if(!edit||!dialog.open)return;
      note(current?'Ein Schlüssel ist hinterlegt. Speichern ersetzt ihn auf allen Geräten.':'Dieser Schlüssel gilt nur für dein Konto.');
      remove.hidden=!current;
      save.textContent=current?'Ersetzen':'Speichern';
      key.placeholder=current?'Neuer API-Schlüssel':'NVIDIA-API-Schlüssel';
      pending(false);key.focus();
    }catch{
      if(edit&&id===epoch&&dialog.open)note('Zugang nicht geladen. Schließe den Dialog und versuche es erneut.',true);
    }
  }
  async function change(method,body){
    if(saving||!dialog.open)return;
    const id=++epoch;
    key.value='';pending(true);note(method==='DELETE'?'Schlüssel wird entfernt …':'Schlüssel wird gespeichert …');
    try{
      const current=await (saving=request(method,body).then(value=>({value}),error=>({error})));
      if(current.error)throw current.error;
      revision=current.value;render();
      if(id===epoch&&dialog.open)dialog.close();
    }catch(error){
      if(id===epoch&&dialog.open){
        note(error.name==='TimeoutError'?'Keine Bestätigung erhalten. Öffne den Dialog erneut.':error.message,true);
        pending(false);
      }
    }finally{saving=null}
  }
  $('#nvidia-form').onsubmit=event=>{
    event.preventDefault();
    if(save.disabled||saving)return;
    const value=key.value.trim();
    if(!/^[\x21-\x7e]{1,4096}$/.test(value)){
      note('Gib deinen NVIDIA-API-Schlüssel ohne Leerzeichen ein.',true);key.focus();return;
    }
    void change('PUT',{revision,key:value});
  };
  remove.onclick=async()=>{
    const id=epoch;
    if(!revision||saving||!await confirmRemoval('NVIDIA-Schlüssel entfernen?',
      'Integrierte Modelle und KI-Stimmen sind danach für dieses Konto deaktiviert. Eigene API-Modelle bleiben erhalten.','Entfernen'))return;
    if(id===epoch)void change('DELETE',{revision});
  };
  dialog.addEventListener('close',()=>{if(!dialog.open){epoch++;key.value='';note('')}});
  addEventListener('pagehide',()=>{key.value=''});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void load()});
  manage.onclick=$('#nvidia-start-key').onclick=()=>load(true);
  $('#nvidia-start-custom').onclick=()=>apiModels.open();
  void load();
  return {render};
})();

// Public metadata stays in memory. Only the versioned model reference is a preference.
const apiModels=(()=>{
  const dialog=$('#api-models'),form=$('#api-form'),list=$('#api-list'),status=$('#api-status');
  const name=$('#api-name'),model=$('#api-model'),url=$('#api-url'),key=$('#api-key');
  const preset=$('#api-preset'),remove=$('#api-remove'),submit=$('#api-save');
  const presets=[
    ['GPT-4.1 mini','gpt-4.1-mini','https://api.openai.com/v1/chat/completions'],
    ['Mistral Small','mistral-small-latest','https://api.mistral.ai/v1/chat/completions'],
    ['Gemini 4 Hydrogen','gemini-4-hydrogen','https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'],
    ['DeepSeek Flash','deepseek-flash','https://api.deepseek.com/chat/completions'],
    ['OpenRouter','','https://openrouter.ai/api/v1/chat/completions']
  ];
  for(const [i,[label]] of presets.entries())preset.add(new Option(label,String(i)));
  const entries=new Map();
  const retry=$('#api-retry');
  let editing=null,sequence=0,view=0,saving=null;
  function publicHost(endpoint){
    if(!/^https:\/\/[^/?#\\]+/.test(endpoint)||/[\s\\?#@]/.test(endpoint))return;
    try{
      const {hostname,port,username,password}=new URL(endpoint);
      if(!port&&!username&&!password&&/^([a-z0-9-]+\.)+[a-z]{2,63}$/.test(hostname)&&
        !/\.(localhost|local|internal|home|lan|arpa|invalid|onion)$/.test(hostname))return hostname;
    }catch{}
  }
  const invalidURL='Gib eine öffentliche HTTPS-Adresse ohne Zugangsdaten, Port, Abfrage oder Fragment ein.';
  function destination(endpoint){
    const host=publicHost(endpoint);
    if(!host)return invalidURL;
    const provider=new Map([['api.openai.com','OpenAI-Cloud'],['api.mistral.ai','Mistral-Cloud'],
      ['generativelanguage.googleapis.com','Google-Cloud'],['api.deepseek.com','DeepSeek-Cloud'],
      ['openrouter.ai','OpenRouter · ausführender Anbieter und Standort unbekannt'],
      ['integrate.api.nvidia.com','NVIDIA-Cloud']]).get(host);
    return host+' · '+(provider||'Betreiber und Ausführungsort unbekannt')+' · über Cloudflare';
  }
  function detail(ref){
    const row=entries.get(ref);
    return row?destination(row.endpoint):'Anbieter unbekannt · bitte Modellauswahl prüfen';
  }
  function updateHint(){
    const same=editing&&editing.endpoint===url.value.trim();
    const invalid=!!url.value&&!publicHost(url.value);
    url.setCustomValidity(invalid?invalidURL:'');
    url.setAttribute('aria-invalid',String(invalid));
    key.disabled=invalid||!url.value;
    key.required=!same;
    key.placeholder=same?'Leer lassen, um den Schlüssel zu behalten':'Schlüssel dieses Anbieters';
    $('#api-target').textContent=url.value?destination(url.value):'OpenAI-kompatible Chat Completions mit Bearer-Schlüssel';
  }
  function edit(row){
    editing=row;
    status.textContent='';
    form.reset();key.value='';
    name.value=row?.name||'';model.value=row?.model||'';url.value=row?.endpoint||'';
    remove.hidden=!row;
    list.value=row?.ref||'';
    preset.disabled=!!row;
    updateHint();
  }
  preset.onchange=()=>{
    key.value='';
    [name.value,model.value,url.value]=presets[preset.value]||['','',''];
    updateHint();
  };
  url.oninput=()=>{key.value='';updateHint()};
  list.onchange=()=>edit(entries.get(list.value));
  dialog.onclose=()=>{
    if(dialog.open)return;
    view++;edit(null);
  };
  function pending(value){
    submit.disabled=remove.disabled=list.disabled=value;
    $('#api-fields').disabled=value;
  }
  function replace(rows){
    for(const ref of entries.keys())modelNames.delete(ref);
    entries.clear();
    list.replaceChildren(new Option('Neues Modell anlegen',''));
    for(const row of rows){
      entries.set(row.ref,row);modelNames.set(row.ref,row.name);
      list.add(new Option(row.name+' · '+new URL(row.endpoint).hostname,row.ref));
    }
    refreshModelPicker();
  }
  async function request(method='GET',data){
    const seq=++sequence;
    const r=await nemoFetch('/api/models',{method,headers:{'content-type':'application/json'},
      signal:AbortSignal.timeout(15000),body:JSON.stringify(data)});
    const result=await r.json();
    if(seq!==sequence)return;
    if(!r.ok)throw Error(result.error||'Modellliste nicht verfügbar.');
    replace(result.models);
    return result;
  }
  async function open(){
    const id=++view;
    pending(true);edit(null);retry.hidden=true;submit.hidden=true;
    if(!dialog.open)dialog.showModal();
    dialog.querySelector('.sheet-body').scrollTop=0;
    status.textContent='Lade Modelle …';
    try{
      // Reopening during a save must read the resulting model list.
      if(saving)await saving;
      if(id!==view||!dialog.open)return;
      const result=await request();
      if(id!==view||!dialog.open||!result)return;
      edit(entries.get(cfg.chatProfile));pending(false);submit.hidden=false;
    }catch{
      if(id!==view||!dialog.open)return;
      status.textContent='Modellliste nicht verfügbar. Prüfe deine Verbindung.';
      retry.hidden=false;
    }
  }
  retry.onclick=open;
  async function change(method,data){
    const id=view,previous=activeModel();
    pending(true);status.textContent=method==='DELETE'?'Lösche …':'Speichere …';
    try{
      const result=await (saving=request(method,data));
      if(!result)return;
      if(method==='PUT'){
        if(data.ref&&cfg.modelWaits?.[data.ref])cfg.modelWaits[result.selected]=cfg.modelWaits[data.ref];
        if(data.ref&&cfg.modelWaits)delete cfg.modelWaits[data.ref];
        if(activeModel()===previous)selectChatModel(result.selected);
      }else if(cfg.chatProfile===data.ref)selectChatModel(cfg.model);
      if($('#dg').open)changeWaitModel(data.ref,result.selected);
      if(id===view&&dialog.open)dialog.close();
    }catch(error){
      if(id===view&&dialog.open)status.textContent=error.message||'Speichern fehlgeschlagen.';
    }finally{
      saving=null;
      if(id===view&&dialog.open)pending(false);
    }
  }
  form.onsubmit=event=>{
    event.preventDefault();
    if(submit.disabled||saving||!dialog.open)return;
    void change('PUT',{ref:editing?.ref,name:name.value.trim(),model:model.value.trim(),endpoint:url.value.trim(),key:key.value.trim()});
    key.value='';
  };
  remove.onclick=async()=>{
    if(!editing)return;
    const {name,ref}=editing,id=view;
    const note=cfg.chatProfile===ref?' Danach wird wieder dein NVIDIA-Modell ausgewählt.':'';
    if(await confirmRemoval('Modell löschen?','„'+name+'“ und der gespeicherte API-Schlüssel werden entfernt.'+note,'Löschen')&&
       id===view&&dialog.open&&editing?.ref===ref&&!saving)
      await change('DELETE',{ref});
  };
  $('#api-manage').onclick=open;
  return {open,detail,load:()=>request().catch(()=>{})};
})();
