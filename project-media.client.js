async function projectFileRequest(project,{id,view,method='GET',form,signal}={}){
  const q=new URLSearchParams({project});if(id)q.set('id',id);if(view)q.set('view',view);
  const r=await nemoFetch('/api/project-files?'+q,{method,signal,cache:'no-store',body:form});
  if(!r.ok){const j=await r.json().catch(()=>({}));throw Object.assign(new Error(j.error||'Dateianfrage fehlgeschlagen.'),{status:r.status})}
  return method==='GET'&&id&&view!=='thumb'?r.blob():r.json();
}
let stripProject=null,stripRequest=0,stripUpdated=0,stripLoading=false;
function refreshChatFileStrip(project){
  if(project&&cur()?.projectId===project)syncChatFileStrip(project,true);
}
async function syncChatFileStrip(project,force=false){
  const area=$('#chat-project-files'),list=$('#chat-project-list'),status=$('#chat-project-status');
  const changed=project!==stripProject;
  if(!changed&&!force&&(stripLoading||Date.now()-stripUpdated<60000))return;
  const sequence=++stripRequest;
  stripProject=project;stripUpdated=Date.now();stripLoading=false;
  if(changed||!project){list.replaceChildren();status.textContent='';area.hidden=true}
  if(!project)return;
  stripLoading=true;
  const current=()=>sequence===stripRequest&&cur()?.projectId===project;
  try{
    const {files}=await projectFileRequest(project,{view:'names'});
    if(!current())return;
    list.replaceChildren();status.textContent='';area.hidden=!files.length;
    for(const f of files){
      const button=document.createElement('button');button.type='button';button.textContent=f.name;button.title=f.name+' öffnen';
      button.onclick=async()=>{
        const chat=curId;
        button.disabled=true;status.textContent='Datei wird geladen …';
        try{
          const blob=await projectFileRequest(project,{id:f.id});
          if(!current()||chat!==curId||!button.isConnected)return;
          status.textContent='';showPreview({name:f.name,type:previewType(f.name,f.type),blob,projectFile:{project,id:f.id}},button);
        }catch(error){if(current()&&chat===curId)status.textContent=error.message}
        finally{button.disabled=false;if(current()&&chat!==curId)status.textContent=''}
      };
      list.append(button);
    }
  }catch(error){
    if(!current())return;
    area.hidden=false;status.textContent=error.message;list.replaceChildren();
    const retry=document.createElement('button');retry.type='button';retry.textContent='Erneut laden';retry.onclick=()=>syncChatFileStrip(project,true);list.append(retry);
  }finally{if(sequence===stripRequest)stripLoading=false}
}
function textualFile(name,type){
  return /^text\//i.test(type)||/\.(txt|md|csv|tsv|log|json|xml|ya?ml|css|js|ts|py|html?|ini|sql|java|cpp|rs|go|sh)$/i.test(name);
}
async function uploadProjectFile(project,file){
  if(file.size>8*1024*1024)throw new Error('Maximal 8 MiB je Datei.');
  const form=new FormData(),kind=previewType(file.name,file.type);form.append('file',file,file.name);
  if(kind.startsWith('image/')){
    const image=await shrink(file).catch(()=>null);if(image)form.append('thumb',image);
  }else if(kind==='application/pdf'){
    const text=await pdfText(await file.arrayBuffer()).catch(()=>'');form.append('excerpt',text.slice(0,12000));
  }else if(textualFile(file.name,file.type))form.append('excerpt',(await file.slice(0,48000).text()).slice(0,12000));
  await projectFileRequest(project,{method:'PUT',id:crypto.randomUUID(),form});
}
const recentPdfs=new Map();
function queryTerms(q){
  const skip=new Set('bitte diese dieser dieses einer einen eine einem sind steht stehen kann kannst pdf datei dokument projekt seite seiten über hier meine meinen meinem mich sich zusammen fassen fasse zusammenfassung welche welches für und der die das den dem des was ist von mit auf wie aus als hat zum zur mir gib'.split(' '));
  return [...new Set(q.toLowerCase().match(/[\p{L}\d]{3,}/gu)||[])].filter(w=>!skip.has(w)).slice(0,20);
}
function askedPdfPages(q,total){
  const pages=new Set(),add=n=>{if(pages.size<4)pages.add(n)};
  for(const match of q.matchAll(/\b(?:seite[n]?|pages?|s\.)\s*(\d{1,7})(?:\s*(?:bis|to|[-–—])\s*(\d{1,7}))?/gi)){
    const first=Number(match[1]),last=match[2]?Number(match[2]):first;
    add(first);for(let n=first+1;n<=last&&pages.size<4;n++)add(n);
  }
  for(const m of q.matchAll(/\b(\d{1,7})\.\s*seite\b/gi))add(Number(m[1]));
  if(/\bletzte[nr]?\s+seite\b|\blast page\b/i.test(q))add(total);
  return [...pages];
}
async function pdfPageImage(doc,n){
  const page=await doc.getPage(n),normal=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:Math.min(2,1500/Math.max(normal.width,normal.height))});
  const canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  try{
    await page.render({canvasContext:canvas.getContext('2d'),viewport,background:'#fff'}).promise;
    for(const quality of [.84,.65,.48]){
      const url=canvas.toDataURL('image/jpeg',quality);
      if(url.length<=190000&&okImg(url))return url;
    }
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.72));
    return blob?await shrink(blob):null;
  }finally{canvas.width=canvas.height=0}
}
async function readProjectPdf(project,file,q,terms,imageLimit,signal){
  const key=project+'/'+file.id;let entry=recentPdfs.get(key);
  if(!entry){
    const blob=await projectFileRequest(project,{id:file.id,signal});
    entry={blob,pages:new Map(),images:new Map(),total:0};
  }
  recentPdfs.delete(key);recentPdfs.set(key,entry);
  if(recentPdfs.size>2)recentPdfs.delete(recentPdfs.keys().next().value);
  let task,closing;
  const close=()=>{if(task&&!closing)closing=task.destroy().catch(()=>{});return closing};
  async function documentForRead(){
    if(!task){
      const lib=await pdfLibrary(),data=await entry.blob.arrayBuffer();
      signal.throwIfAborted();task=lib.getDocument(pdfOptions({data}));signal.addEventListener('abort',close,{once:true});
    }
    return task.promise;
  }
  try{
    signal.throwIfAborted();
    if(!entry.total)entry.total=(await documentForRead()).numPages;
    const total=entry.total,asked=askedPdfPages(q,total);
    const valid=asked.filter(n=>n>=1&&n<=total);
    if(asked.length&&!valid.length)return {pages:total,notice:'Angefragte Seite liegt außerhalb des Dokuments.',photos:[]};
    // For long documents, search a spread of pages. Explicit page numbers always take precedence.
    const count=Math.min(32,total),numbers=asked.length?valid:Array.from({length:count},(_,i)=>1+Math.round(i*(total-1)/Math.max(count-1,1)));
    const parts=[];
    for(const n of numbers){
      signal.throwIfAborted();
      let text=entry.pages.get(n);
      if(text===undefined){
        const doc=await documentForRead(),page=await doc.getPage(n);
        try{
          const content=await page.getTextContent();
          text=content.items.map(item=>item.str||'').join(' ').replace(/\s+/g,' ').trim().slice(0,24000);
        }finally{page.cleanup()}
        if(entry.pages.size>=64)entry.pages.delete(entry.pages.keys().next().value);
        entry.pages.set(n,text);
      }
      const lower=text.toLowerCase(),hits=terms.map(t=>lower.indexOf(t)).filter(i=>i>=0);
      parts.push({n,text,hits:hits.length,start:hits.length?Math.min(...hits):0});
    }
    const withText=parts.filter(p=>p.text);
    let selected=withText;
    if(!asked.length&&withText.length>8){
      if(withText.some(p=>p.hits))selected=[...withText].sort((a,b)=>b.hits-a.hits).slice(0,8).sort((a,b)=>a.n-b.n);
      else selected=Array.from({length:8},(_,i)=>withText[Math.round(i*(withText.length-1)/7)]);
    }
    const perPage=Math.floor(11000/Math.max(1,selected.length));
    const excerpt=selected.map(p=>{
      const start=Math.min(Math.max(0,p.start-280),Math.max(0,p.text.length-perPage));
      return '[Seite '+p.n+'] '+(start?'… ':'')+p.text.slice(start,start+perPage)+(p.text.length>start+perPage?' …':'');
    }).join('\n');
    const visual=/\b(?:grafik|tabelle|abbildung|schaubild|diagramm|layout|zeichnung|scan)\w*/i.test(q);
    const images=parts.filter(p=>p.text.length<30||(visual&&(asked.length||!withText.length||selected.includes(p))));
    const photos=[],imagePages=[];
    for(const p of images.slice(0,imageLimit)){
      signal.throwIfAborted();
      let thumb=entry.images.get(p.n);
      if(!thumb){
        try{thumb=await pdfPageImage(await documentForRead(),p.n)}catch(error){if(signal.aborted)throw error}
        if(thumb){if(entry.images.size>=4)entry.images.delete(entry.images.keys().next().value);entry.images.set(p.n,thumb)}
      }
      if(thumb){photos.push({name:file.name+' · Seite '+p.n+' von '+total,thumb});imagePages.push(p.n)}
    }
    const notice=!excerpt&&!photos.length?'Kein lesbarer Seiteninhalt für diese Anfrage.':undefined;
    return {pages:total,excerpt,photos,notice,textPages:selected.map(p=>p.n),imagePages};
  }finally{signal.removeEventListener('abort',close);await close()}
}
async function projectFileContext(project,question,signal,openFile,onPdf){
  const {files}=await projectFileRequest(project,{view:'context',signal});
  const q=question.normalize('NFC').toLowerCase(),terms=queryTerms(q);
  const isPdf=f=>previewType(f.name,f.type)==='application/pdf';
  const named=f=>{
    const name=f.name.toLowerCase(),stem=name.replace(/\.pdf$/,'');
    return q.includes(name)||(isPdf(f)&&stem.length>=3&&q.includes(stem));
  };
  const rank=f=>{
    const name=f.name.toLowerCase(),sample=(f.excerpt||'').toLowerCase();
    return (named(f)?100:0)+terms.reduce((score,t)=>score+(name.includes(t)?3:sample.includes(t)?1:0),0);
  };
  const scores=new Map(files.map(f=>[f.id,rank(f)]));
  files.sort((a,b)=>scores.get(b.id)-scores.get(a.id));
  const images=files.filter(f=>f.has_thumb);
  let selected=images.filter(named);
  if(!selected.length&&/\b(?:bilder?|bild(?:ern|es)?|foto\w*|photo\w*|grafik\w*|screenshot\w*|abbildung\w*|skizze\w*|picture\w*|images?)\b/i.test(q)&&!/\b(?:erzeuge|generiere|erstelle|zeichne|generate|create)\b/i.test(q))selected=images;
  const photos=[],pdfs=files.filter(isPdf),focused=pdfs.filter(named);
  const openPdf=pdfs.find(f=>f.id===openFile);
  const inspect=focused.length?focused:files.some(named)?[]:openPdf?[openPdf]:pdfs;
  const photoSlots=focused.length||openPdf?0:Math.min(2,selected.length);
  const details=new Map(),pdfSources=[];
  const chosen=inspect.slice(0,2);
  for(const [index,file] of chosen.entries()){
    onPdf?.(file.name);
    try{
      const slots=Math.ceil((2-photos.length-photoSlots)/(chosen.length-index));
      const data=await readProjectPdf(project,file,q,terms,slots,signal);
      photos.push(...data.photos);
      details.set(file.id,{pages:data.pages,excerpt:data.excerpt,notice:data.notice});
      const description=[];
      if(data.textPages?.length)description.push('Text von Seite '+data.textPages.join(', '));
      if(data.imagePages?.length)description.push('Seitenbild: '+data.imagePages.join(', '));
      if(data.notice)description.push(data.notice);
      pdfSources.push({name:file.name,info:description.join(' · ')});
    }catch(error){
      signal.throwIfAborted();
      const notice=error.name==='PasswordException'?'Dieses PDF ist passwortgeschützt.':error.status===404?'Die Projektdatei wurde inzwischen entfernt.':'Das PDF-Original konnte für diese Antwort nicht gelesen werden.';
      details.set(file.id,{notice,excerpt:file.excerpt||''});
      pdfSources.push({name:file.name,info:notice+(file.excerpt?' Der gespeicherte Textauszug ist verfügbar.':'')});
    }
  }
  for(const f of selected.slice(0,2-photos.length)){
    try{const {thumb}=await projectFileRequest(project,{id:f.id,view:'thumb',signal});if(okImg(thumb))photos.push({name:'Projektbild: '+f.name,thumb})}
    catch(error){if(error.status!==404)throw error}
  }
  const sources=files.map(f=>{
    const data=details.get(f.id);
    return {path:'projekt/'+f.name,excerpt:data?data.excerpt:f.excerpt,pages:data?.pages,notice:data?.notice};
  });
  // Reserve room for the opened PDFs, even if several newer files have excerpts.
  const budget=inspect.length?24000:12000;
  let remaining=budget;
  const allocation=[...sources.keys()].sort((a,b)=>Number(details.has(files[b].id))-Number(details.has(files[a].id)));
  for(const i of allocation){
    const source=sources[i];source.excerpt=(source.excerpt||'').slice(0,remaining);
    remaining-=source.excerpt.length;if(!source.excerpt)delete source.excerpt;
  }
  return {photos,files:sources,pdfSources};
}
function collectPythonFiles(message,key,result){
  const outputs=[];
  const add=(name,blob,passive=false)=>outputs.push({name,type:blob.type,fileId:crypto.randomUUID(),localFile:blob,key,passive});
  for(const f of result.files||[])if(f.blob)add(f.n,f.blob);
  for(const [i,png] of (result.imgs||[]).entries()){
    try{add('Diagramm '+(i+1)+'.png',new Blob([Uint8Array.from(atob(png),c=>c.charCodeAt(0))],{type:'image/png'}),true)}catch{/* Keine lesbare Bildausgabe. */}
  }
  for(const [i,html] of (result.html||[]).entries())add('HTML-Ausgabe '+(i+1)+'.html',new Blob([html],{type:'text/html'}),true);
  if(outputs.length||!result.err)message.outputs=(message.outputs||[]).filter(f=>f.key!==key).concat(outputs);
}
const codeExtensions=new Map(Object.entries({
  javascript:'js',typescript:'ts',python:'py',rust:'rs',ruby:'rb',csharp:'cs','c#':'cs','c++':'cpp',
  markdown:'md',bash:'sh',shell:'sh',powershell:'ps1',text:'txt',plaintext:'txt',htm:'html',
  ...Object.fromEntries('js jsx ts tsx mjs py rb rs html svg css scss php vue svelte java kt swift go c cpp h cs sh ps1 sql json xml yaml yml toml ini md txt csv tsv diff lua r dart'.split(' ').map(ext=>[ext,ext]))
}));
function* generatedCodeFiles(content){
  // Read only finished blocks. A longer outer fence may contain literal shorter ones.
  const filename=value=>value.match(/(?:^|[\s="`'*])([\p{L}\d_-][\p{L}\d_.-]{0,119}\.([a-z0-9]{1,10}))[`'"*:]*$/iu);
  let number=0,opening=null;
  for(const line of content.matchAll(/^[ \t]*(`{3,}|~{3,})([^\r\n]*)\r?$/gm)){
    if(!opening){opening=line;continue}
    if(line[1][0]!==opening[1][0]||line[1].length<opening[1].length||line[2].trim())continue;
    const start=opening;opening=null;
    const code=content.slice(start.index+start[0].length+1,line.index);
    if(!code.trim())continue;
    const info=start[2].trim(),language=info.split(/\s/)[0].toLowerCase();
    const before=content.slice(Math.max(0,start.index-200),start.index).trimEnd().split('\n').at(-1);
    const file=filename(info)||filename(before);
    const inferred=/^\s*<(!doctype html|html\b)/i.test(code)?'html':/^\s*<svg\b/i.test(code)?'svg':'txt';
    const ext=codeExtensions.get(language)||codeExtensions.get(file?.[2].toLowerCase())||inferred;
    number++;
    const name=file&&codeExtensions.get(file[2].toLowerCase())===ext?file[1]:'Code-'+number+'.'+ext;
    yield {name,code,type:ext==='svg'?'image/svg+xml':ext==='html'?'text/html':'text/plain'};
  }
  if(!number&&/^\s*(?:<!doctype html[^>]*>\s*)?<html\b[\s\S]*<\/html>\s*$/i.test(content))
    yield {name:'index.html',code:content,type:'text/html'};
}
function chatProjectFiles(project,allChats=false,chat=null){
  const entries=[],seen=new Set();
  const sources=chat?[chat]:chats.filter(c=>allChats||c.projectId===project).sort((a,b)=>(b.activity??b.ts)-(a.activity??a.ts));
  for(const c of sources){
    for(let index=c.msgs.length-1;index>=0;index--){
      const m=c.msgs[index];
      if(allChats&&m.cloudUpload)continue;
      let part=0;
      const add=(name,type,blob,image,text,kind,id,passive=false)=>{
        if(allChats&&!id)id=JSON.stringify([c.id,index,part++,kind,name]);
        if(id&&seen.has(id))return;
        if(id)seen.add(id);
        const origin=allChats?c.title+' · '+kind:(chat?'':c.title+' · ')+kind+' · Nachricht '+(index+1);
        entries.push({name,type,blob,image,text,passive,id,origin,ai:kind!=='Anhang'||m.role==='assistant'});
      };
      for(const d of m.docs||[])add(d.name,docKind(d),d.localFile,d.img,d.text,'Anhang',d.fileId);
      for(const [i,image] of (m.images||[]).entries())if(okImg(image)){
        const type=image.slice(5,image.indexOf(';'));add('Erzeugtes Bild '+(i+1)+'.'+(type==='image/jpeg'?'jpg':type.split('/')[1]),type,null,image,null,'Bildgenerierung');
      }
      for(const f of m.outputs||[])add(f.name,previewType(f.name,f.type),f.localFile,null,null,'Python',f.fileId,f.passive);
      for(const step of m.steps||[])for(const name of step.names||[]){
        if(!(m.outputs||[]).some(f=>f.key===step.id&&f.name===name))add(name,mime(name),MEM[step.id]?.files?.find(f=>f.n===name)?.blob,null,null,'Python');
      }
      if(m.role!=='assistant')continue;
      if(!allChats){
        for(const {name,code,type} of generatedCodeFiles(split(m).c))
          add(name,type,new Blob([code],{type}),null,null,'Codeblock');
        continue;
      }
      // Preserve the established scope, filenames and saved IDs of cross-chat memory.
      for(const match of split(m).c.matchAll(/^```(html?|svg)[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gim)){
        const svg=match[1].toLowerCase()==='svg',type=svg?'image/svg+xml':'text/html';
        add(svg?'Grafik.svg':'HTML-Vorschau.html',type,new Blob([match[2]],{type}),null,null,'Codeblock');
      }
    }
  }
  return entries;
}
const galleryURLs=new Set(),projectUploads=new Set();
let galleryGeneration=0;
function releaseGallery(){galleryGeneration++;for(const url of galleryURLs)URL.revokeObjectURL(url);galleryURLs.clear()}
function galleryRow(entry,project){
  const row=document.createElement('li'),button=document.createElement('button'),label=document.createElement('strong'),source=document.createElement('small');
  row.className='gallery-row';button.type='button';button.className='gallery-open';label.textContent=entry.name;
  let img=okImg(entry.image)?entry.image:'';
  if(!img&&entry.blob instanceof Blob&&entry.type.startsWith('image/')){img=URL.createObjectURL(entry.blob);galleryURLs.add(img)}
  if(img){const el=document.createElement('img');el.src=img;el.alt='';el.loading='lazy';button.append(el)}
  const available=!!(entry.remote||entry.blob||img),readable=!!entry.text&&(textualFile(entry.name,entry.type)||entry.type==='application/pdf');
  source.textContent=entry.origin+(available?'':readable?' · Textauszug':' · Original auf diesem Gerät nicht verfügbar');
  const caption=document.createElement('span');caption.append(label,source);button.append(caption);row.append(button);button.disabled=!available&&!readable;
  const dialog=project?projectDialog:$('#chat-library'),chatId=curId;
  const current=()=>dialog.open&&(project?projectEdit?.id===project:curId===chatId);
  button.onclick=async()=>{
    button.disabled=true;const generation=galleryGeneration;
    try{
      const blob=entry.remote?await projectFileRequest(project,{id:entry.remote}):entry.blob;
      if(generation!==galleryGeneration||!current())return;
      dialog.close();showPreview({...entry,blob,projectFile:entry.remote?{project,id:entry.remote}:null},$('#menu'));
      preview.returnToProject=()=>{
        if(document.querySelector('dialog[open]'))return;
        if(!project){
          if(curId===chatId)openChatLibrary();
        }else if(projectEdit?.id===project&&projectById(project)){
          projectDialog.showModal();showProjectLibrary(projectEdit);
        }
        if(dialog.open){
          const buttons=dialog.querySelectorAll('.gallery-open');
          (Array.from(buttons).find(b=>b.textContent===button.textContent)||dialog.querySelector('button'))?.focus();
        }
      };
    }catch(error){if(current())$(project?'#library-status':'#chat-library-error').textContent=error.message}
    finally{button.disabled=false}
  };
  if(entry.remote){
    const remove=document.createElement('button');remove.type='button';remove.textContent='Entfernen';remove.setAttribute('aria-label',entry.name+' aus den Projektdateien entfernen');row.append(remove);
    remove.onclick=async()=>{
      if(!await confirmRemoval('Projektdatei entfernen?','„'+entry.name+'“ aus den gemeinsamen Projektdateien entfernen?','Entfernen')||!current())return;
      remove.disabled=true;
      try{await projectFileRequest(project,{id:entry.remote,method:'DELETE'});refreshChatFileStrip(project);if(current())loadProjectLibrary(project)}
      catch(error){if(current())$('#library-status').textContent=error.message;remove.disabled=false}
    };
  }
  return row;
}
function renderGallery(list,entries,project,empty){
  list.replaceChildren();
  if(!entries.length&&empty){const li=document.createElement('li');li.className='project-hint';li.textContent=empty;list.append(li)}
  for(const f of entries)list.append(galleryRow(f,project));
}
function renderFileGroups(entries,project){
  const prefix=project?'#project-':'#chat-',own=entries.filter(f=>!f.ai),ai=entries.filter(f=>f.ai);
  $(prefix+'own-count').textContent=own.length;
  $(prefix+'ai-count').textContent=ai.length;
  renderGallery($(project?'#project-chat-files':'#chat-own-files'),own,project,project?'':'Noch keine Anhänge in diesem Chat.');
  renderGallery($(prefix+'ai-files'),ai,project,project?'In diesem Projekt hat die KI noch keine Dateien erstellt.':'In diesem Chat hat die KI noch keine Dateien erstellt.');
  return own.length;
}
function openChatLibrary(){
  const chat=cur();if(!chat)return;
  releaseGallery();
  const dialog=$('#chat-library'),project=projectById(chat.projectId),link=$('#chat-library-project');
  $('#chat-library-name').textContent=chat.title;$('#chat-library-error').textContent='';
  renderFileGroups(chatProjectFiles(null,false,chat),null);
  link.hidden=!project;
  link.textContent=project?'Alle Projektdateien · '+project.name:'';
  link.onclick=()=>{
    const p=projectById(cur()?.projectId);
    if(!p||curId!==chat.id||p.id!==project?.id)return;
    dialog.close();openProject(p);
    $('#project-upload').focus({preventScroll:true});
    $('#project-library').scrollIntoView({block:'start'});
  };
  if(!dialog.open){dialog.showModal();dialog.querySelector('.sheet-body').scrollTop=0}
}
function refreshFileGroups(chat){
  if($('#chat-library').open&&curId===chat.id)openChatLibrary();
  if(chat.projectId&&projectDialog.open&&projectEdit?.id===chat.projectId)loadProjectLibrary(chat.projectId);
}
async function loadProjectLibrary(project){
  releaseGallery();const generation=galleryGeneration,shared=$('#shared-files'),status=$('#library-status');shared.replaceChildren();
  const own=renderFileGroups(chatProjectFiles(project),project);
  status.textContent='Projektdateien werden geladen …';
  try{
    const {files}=await projectFileRequest(project);
    if(generation!==galleryGeneration)return;
    const entries=files.map(f=>({remote:f.id,name:f.name,type:previewType(f.name,f.type),image:f.thumb,origin:'Projektdatei · '+Math.ceil(f.size/1024)+' KiB'}));
    $('#project-own-count').textContent=own+entries.length;
    renderGallery(shared,entries,project,own?'':'Noch keine eigenen Dateien in diesem Projekt.');status.textContent='';
  }catch(error){if(generation===galleryGeneration)status.textContent=error.message}
}
async function projectPlans(project,view,signal){
  if(nemoMember)return {plans:[],results:[]};
  const q=new URLSearchParams({project});if(view)q.set('view',view);
  const response=await nemoFetch('/api/task-plans?'+q,{signal,cache:'no-store',headers:{}});
  if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Projektaufgaben konnten nicht geladen werden.')}
  return response.json();
}
async function showProjectPlans(project){
  if(nemoMember)return;
  const section=$('#project-tasks'),list=$('#project-task-list'),status=$('#project-task-status');
  section.hidden=!project;list.replaceChildren();status.textContent='';
  if(!project)return;
  const url='/aufgaben?'+new URLSearchParams({project});
  $('#project-plan-new').href=url+'&new=1';$('#project-plan-all').href=url;
  status.textContent='Zeitpläne werden geladen …';
  const ticket=++planListTicket;
  const current=()=>projectDialog.open&&projectEdit?.id===project&&ticket===planListTicket;
  try{
    const {plans}=await projectPlans(project);
    if(!current())return;
    status.textContent=plans.length?'':'Für dieses Projekt ist noch keine Aufgabe geplant.';
    for(const plan of plans){
      const li=document.createElement('li'),link=document.createElement('a'),meta=document.createElement('small');
      link.href=url+'&plan='+encodeURIComponent(plan.id);link.textContent=plan.task;
      link.title='Ergebnisse öffnen';meta.className='project-hint';
      const days=plan.days.length===7?'Täglich':plan.days.map(d=>['Mo','Di','Mi','Do','Fr','Sa','So'][d-1]).join(', ');
      meta.textContent=(plan.enabled?'Aktiv':'Inaktiv')+' · '+days+' · '+plan.time+' Uhr · '+plan.zone;
      li.append(link,meta);list.append(li);
    }
  }catch(error){if(current())status.textContent=error.message}
}
let planListTicket=0;
function showProjectLibrary(p){
  showProjectPlans(p?.id);
  releaseGallery();$('#project-library').hidden=!p;$('#library-upload-status').textContent='';
  $('#project-upload').disabled=!!p&&projectUploads.has(p.id);
  if(p)loadProjectLibrary(p.id);
}
function setupProjectLibrary(){
  const input=$('#project-file-input'),upload=$('#project-upload');upload.onclick=()=>input.click();
  const chatDialog=$('#chat-library');
  $('#chat-files').onclick=openChatLibrary;
  for(const dialog of [projectDialog,chatDialog])dialog.addEventListener('close',()=>{
    if(!dialog.open)for(const list of dialog.querySelectorAll('.file-group ul'))list.replaceChildren();
    if(!projectDialog.open&&!chatDialog.open)releaseGallery();
  });
  input.onchange=async()=>{
    const project=projectEdit?.id,files=[...input.files];input.value='';
    if(!project||!files.length||projectUploads.has(project))return;
    projectUploads.add(project);upload.disabled=true;const errors=[];
    for(const file of files){
      if(projectEdit?.id===project)$('#library-upload-status').textContent=file.name+' wird gespeichert …';
      try{await uploadProjectFile(project,file)}catch(error){errors.push(file.name+' – '+error.message)}
    }
    projectUploads.delete(project);refreshChatFileStrip(project);
    if(projectDialog.open&&projectEdit?.id===project){
      upload.disabled=false;$('#library-upload-status').textContent=errors.length?errors.join('\n'):'Dateien gespeichert.';loadProjectLibrary(project);
    }
  };
}
