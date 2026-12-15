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
  let editing=null,sequence=0;
  function destination(endpoint){
    let host;
    try{host=new URL(endpoint).hostname}catch{return 'Gib eine vollständige HTTPS-Adresse ein.'}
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
  dialog.onclose=()=>edit(null);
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
    pending(true);edit(null);dialog.showModal();
    status.textContent='Lade Modelle …';
    try{await request();edit(entries.get(cfg.chatProfile))}
    catch{status.textContent='Modellliste nicht verfügbar. Öffne den Dialog erneut.';return}
    pending(false);
  }
  async function change(method,data){
    pending(true);status.textContent='Speichere …';
    try{
      const result=await request(method,data);
      if(!result)return;
      if(method==='PUT'){
        if(data.ref&&cfg.modelWaits?.[data.ref])cfg.modelWaits[result.selected]=cfg.modelWaits[data.ref];
        if(data.ref&&cfg.modelWaits)delete cfg.modelWaits[data.ref];
        selectChatModel(result.selected);
      }else if(cfg.chatProfile===data.ref)selectChatModel(cfg.model);
      if($('#dg').open)showModelWait();
      dialog.close();
    }catch(error){
      status.textContent=error.message||'Speichern fehlgeschlagen.';
    }finally{pending(false)}
  }
  form.onsubmit=event=>{
    event.preventDefault();
    void change('PUT',{ref:editing?.ref,name:name.value.trim(),model:model.value.trim(),endpoint:url.value.trim(),key:key.value.trim()});
    key.value='';
  };
  remove.onclick=async()=>{
    if(!editing)return;
    const {name,ref}=editing;
    const note=cfg.chatProfile===ref?' Danach wird wieder dein NVIDIA-Modell ausgewählt.':'';
    if(await confirmRemoval('Modell löschen?','„'+name+'“ und der gespeicherte API-Schlüssel werden entfernt.'+note,'Löschen'))
      await change('DELETE',{ref});
  };
  $('#api-manage').onclick=open;
  return {open,detail,load:()=>request().catch(()=>{})};
})();
