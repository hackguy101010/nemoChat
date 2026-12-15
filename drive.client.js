// One selected Drive file becomes a normal, unsent attachment. No background access.
;(()=>{
  const dialog=$('#drive-dialog'),status=$('#drive-status'),direct=$('#drive-direct');
  const pick=$('#drive-pick'),options=$('#drive-options'),local=$('#drive-local');
  const scope='https://www.googleapis.com/auth/drive.file';
  const limit=8*1024*1024;
  const exports=new Map([
    ['application/vnd.google-apps.document',['text/plain','.txt']],
    ['application/vnd.google-apps.presentation',['text/plain','.txt']],
    ['application/vnd.google-apps.spreadsheet',['text/csv','.csv']],
    ['application/vnd.google-apps.drawing',['application/pdf','.pdf']]
  ]);
  let session,loading;

  function script(url){
    return new Promise((resolve,reject)=>{
      const tag=document.createElement('script');
      const fail=()=>{clearTimeout(timer);tag.remove();reject(new Error('Google konnte nicht geladen werden.'))};
      const timer=setTimeout(fail,15000);
      tag.src=url;tag.async=true;tag.onerror=fail;
      tag.onload=()=>{clearTimeout(timer);resolve()};
      document.head.append(tag);
    });
  }
  async function loadGoogle(){
    await Promise.all([
      window.gapi?null:script('https://apis.google.com/js/api.js'),
      window.google?.accounts?.oauth2?null:script('https://accounts.google.com/gsi/client')
    ]);
    await new Promise((resolve,reject)=>{
      const fail=()=>reject(new Error('Die Google-Dateiauswahl konnte nicht geladen werden.'));
      gapi.load('picker',{callback:resolve,onerror:fail,timeout:12000,ontimeout:fail});
    });
  }
  function finish(){
    const current=session;session=null;
    current?.task?.finish();
    current?.controller.abort();
    current?.picker?.dispose();
    if(dialog.open)dialog.close();
  }
  function failed(current,text){
    if(session!==current)return;
    status.textContent=text;
    options.hidden=false;pick.disabled=false;
    if(!dialog.open)dialog.showModal();
  }
  dialog.oncancel=event=>{event.preventDefault();finish()};
  $('#drive-cancel').onclick=finish;
  async function shareFile(current,file){
    checkSize(file.size);
    const kind=previewType(file.name,file.type);
    if(/^(audio|video|image)\//.test(kind)||officeMimes.has(kind)||BIN.test(file.name))
      throw Error('Wähle für diese Antwort eine Textdatei oder ein PDF mit Text.');
    const text=kind==='application/pdf'?await pdfText(await file.arrayBuffer()):await file.text();
    if(session!==current)return;
    if(!text?.trim()||text.includes('\0'))throw Error('Kein lesbarer Text gefunden.');
    const approved=await showNotice('Dateitext senden?','Text aus „'+file.name+'“ für diese Antwort an '+current.task.recipient+' senden?','Text senden');
    if(session!==current)return;
    if(!approved)return finish();
    current.task.finish(file.name+'\n'+text);finish();
  }
  local.onclick=()=>{
    if(!session?.task){finish();$('#at').click();return}
    const current=session,input=document.createElement('input');
    input.type='file';input.accept='text/*,.pdf,.md,.csv,.json';
    input.onchange=()=>{
      if(session===current&&input.files[0])shareFile(current,input.files[0]).catch(e=>failed(current,e.message));
    };
    input.click();
  };
  $('#drive-tool').onclick=()=>pluginPickers.drive();
  pluginPickers.drive=async task=>{
    showTools(false);
    finish();
    const current=session={task,owner:curId,destination:docs,controller:new AbortController()};
    pluginView(dialog,task,finish);
    direct.hidden=true;options.hidden=false;pick.disabled=true;local.classList.add('p');
    status.textContent='Verfügbarkeit wird geprüft …';
    dialog.showModal();
    try{
      const response=await nemoFetch('/api/drive-config',{
        signal:AbortSignal.any([current.controller.signal,AbortSignal.timeout(10000)])});
      if(!response.ok)throw new Error(response.status===401?'Melde dich erneut bei Nemo an.':
        'Bitte prüfe die Google-Einstellungen in Cloudflare.');
      const config=await response.json();
      if(session!==current)return;
      if(!config.enabled){
        status.textContent='Der Direktzugriff ist noch nicht eingerichtet.';
        return;
      }
      status.textContent='Google-Dateiauswahl wird geladen …';
      loading??=loadGoogle().catch(error=>{loading=null;throw error});
      await loading;
      if(session!==current)return;
      current.config=config;
      status.textContent='Wähle für diesen Import dein Google-Konto aus.';
      local.classList.remove('p');
      direct.hidden=false;pick.disabled=false;
    }catch(error){failed(current,error.name==='TimeoutError'?'Die Verbindung dauert zu lange. Bitte versuche es erneut.':error.message)}
  };

  function checkSize(size){
    if(size>limit)throw new Error('Die Datei ist größer als 8 MiB. Bitte wähle eine kleinere Datei.');
  }
  async function fileFromDrive(id,token,signal){
    if(typeof id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(id))throw new Error('Ungültige Dateiauswahl.');
    const base='https://www.googleapis.com/drive/v3/files/'+id;
    const timeout=AbortSignal.any([signal,AbortSignal.timeout(45000)]);
    async function read(suffix){
      const res=await fetch(base+suffix,{headers:{authorization:'Bearer '+token},signal:timeout,
        credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
      if(res.status===401)throw new Error('Die Google-Anmeldung ist abgelaufen. Melde dich erneut an.');
      if(!res.ok)throw new Error('Google konnte die Datei nicht bereitstellen. Prüfe den Zugriff und die Dateigröße.');
      return res;
    }
    const meta=await (await read('?supportsAllDrives=true&fields=name,mimeType,size,trashed,capabilities(canDownload)')).json();
    if(meta.trashed||meta.capabilities?.canDownload===false)throw new Error('Diese Datei ist nicht zum Herunterladen verfügbar.');
    const format=exports.get(meta.mimeType);
    if(!format&&meta.mimeType?.startsWith('application/vnd.google-apps.'))
      throw new Error('Wähle eine Datei, ein Dokument, eine Tabelle, eine Präsentation oder eine Zeichnung.');
    if(!format)checkSize(Number(meta.size));
    const [type,extension]=format||[meta.mimeType,''];
    const res=await read(format?'/export?mimeType='+encodeURIComponent(type):'?alt=media&supportsAllDrives=true');
    const declared=Number(res.headers.get('content-length'));
    if(declared>limit){
      await res.body?.cancel();
      checkSize(declared);
    }
    const reader=res.body.getReader(),chunks=[];
    let size=0;
    try{
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        size+=value.byteLength;checkSize(size);chunks.push(value);
      }
    }finally{await reader.cancel().catch(()=>{})}
    if(!size)throw new Error('Die ausgewählte Datei ist leer.');
    return new File(chunks,(meta.name||'Drive-Datei')+extension,{type});
  }

  async function selected(current,token,id){
    if(session!==current)return;
    status.textContent='Die Datei wird geladen …';
    options.hidden=direct.hidden=true;
    dialog.showModal();
    try{
      const file=await fileFromDrive(id,token,current.controller.signal);
      if(session!==current)return;
      if(current.owner!==curId||current.destination!==docs)throw new Error('Der Chat hat gewechselt. Wähle die Datei im gewünschten Chat erneut.');
      if(current.task)return await shareFile(current,file);
      finish();
      await attachFiles([file]);
      if(docs===current.destination)$('#t').focus();
    }catch(error){
      if(session!==current)return;
      direct.hidden=false;
      failed(current,error.name==='TimeoutError'?'Der Download dauert zu lange. Bitte erneut versuchen.':error.message);
    }
  }

  function showPicker(current,token){
    if(session!==current)return;
    try{
      const {appId,apiKey}=current.config,p=google.picker;
      const picker=current.picker=new p.PickerBuilder()
        .setAppId(appId).setDeveloperKey(apiKey).setOAuthToken(token).setLocale('de')
        .addView(p.ViewId.DOCS)
        .setCallback(data=>{
          if(session!==current||current.picker!==picker)return;
          if(data.action===p.Action.CANCEL){finish();return}
          if(data.action!==p.Action.PICKED)return;
          current.picker=null;picker.dispose();
          void selected(current,token,data[p.Response.DOCUMENTS]?.[0]?.[p.Document.ID]);
        }).build();
      // A native modal would keep the Picker iframe outside the interactive part of the page.
      dialog.close();picker.setVisible(true);
    }catch{failed(current,'Die Google-Dateiauswahl konnte nicht geöffnet werden.')}
  }

  pick.onclick=()=>{
    const current=session;
    if(!current?.config||pick.disabled)return;
    pick.disabled=true;options.hidden=true;
    status.textContent='Wähle im Google-Fenster dein Konto aus.';
    try{
      const client=google.accounts.oauth2.initTokenClient({
        client_id:current.config.clientId,scope,include_granted_scopes:false,
        error_callback:()=>failed(current,'Anmeldung abgebrochen oder Fenster blockiert. Bitte erlaube Pop-ups für Nemo.'),
        callback:response=>{
          if(response.error||!response.access_token||!google.accounts.oauth2.hasGrantedAllScopes(response,scope))
            return failed(current,'Google Drive wurde nicht freigegeben. Du kannst eine Datei über dein Gerät auswählen.');
          showPicker(current,response.access_token);
        }
      });
      client.requestAccessToken({prompt:'select_account'});
    }catch{failed(current,'Die Google-Anmeldung konnte nicht gestartet werden.')}
  };
})();
