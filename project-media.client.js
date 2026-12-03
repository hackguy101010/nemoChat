async function projectFileRequest(project,{id,view,method='GET',form,signal}={}){
  const q=new URLSearchParams({project});if(id)q.set('id',id);if(view)q.set('view',view);
  const r=await fetch('/api/project-files?'+q,{method,signal,cache:'no-store',headers:{authorization:'Bearer '+cfg.pw},body:form});
  if(!r.ok){const j=await r.json().catch(()=>({}));throw Object.assign(new Error(j.error||'Dateianfrage fehlgeschlagen.'),{status:r.status})}
  return method==='GET'&&id&&view!=='thumb'?r.blob():r.json();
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
async function projectFileContext(project,question,signal){
  const {files}=await projectFileRequest(project,{view:'context',signal});
  const q=question.normalize('NFC').toLowerCase(),named=f=>q.includes(f.name.toLowerCase());
  files.sort((a,b)=>Number(named(b))-Number(named(a)));
  const images=files.filter(f=>f.has_thumb);
  let selected=images.filter(named);
  if(!selected.length&&/\b(?:bilder?|bild(?:ern|es)?|foto\w*|photo\w*|grafik\w*|screenshot\w*|abbildung\w*|skizze\w*|picture\w*|images?)\b/i.test(q)&&!/\b(?:erzeuge|generiere|erstelle|zeichne|generate|create)\b/i.test(q))selected=images;
  const photos=[];
  for(const f of selected.slice(0,2)){
    try{const {thumb}=await projectFileRequest(project,{id:f.id,view:'thumb',signal});if(okImg(thumb))photos.push({name:f.name,thumb})}
    catch(error){if(error.status!==404)throw error}
  }
  let remaining=12000;
  return {photos,files:files.map(f=>{const excerpt=(f.excerpt||'').slice(0,remaining);remaining-=excerpt.length;return {path:'projekt/'+f.name,...(excerpt?{excerpt}:{})}})};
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
function chatProjectFiles(project){
  const entries=[],seen=new Set();
  for(const c of chats.filter(c=>c.projectId===project).sort((a,b)=>(b.activity??b.ts)-(a.activity??a.ts))){
    for(const m of [...c.msgs].reverse()){
      const add=(name,type,blob,image,text,kind,id,passive=false)=>{
        if(id&&seen.has(id))return;
        if(id)seen.add(id);
        entries.push({name,type,blob,image,text,passive,origin:c.title+' · '+kind});
      };
      for(const d of m.docs||[])add(d.name,docKind(d),d.localFile,d.img,d.text,'Anhang',d.fileId);
      for(const [i,image] of (m.images||[]).entries())if(okImg(image)){
        const type=image.slice(5,image.indexOf(';'));add('Erzeugtes Bild '+(i+1)+'.'+(type==='image/jpeg'?'jpg':type.split('/')[1]),type,null,image,null,'Bildgenerierung');
      }
      for(const f of m.outputs||[])add(f.name,previewType(f.name,f.type),f.localFile,null,null,'Python',f.fileId,f.passive);
      for(const step of m.steps||[])for(const name of step.names||[]){
        if(!(m.outputs||[]).some(f=>f.key===step.id&&f.name===name))add(name,mime(name),MEM[step.id]?.files?.find(f=>f.n===name)?.blob,null,null,'Python');
      }
      if(m.role==='assistant')for(const match of split(m).c.matchAll(/^```(html?|svg)[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gim)){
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
  const current=()=>projectDialog.open&&projectEdit?.id===project;
  button.onclick=async()=>{
    button.disabled=true;const generation=galleryGeneration;
    try{
      const blob=entry.remote?await projectFileRequest(project,{id:entry.remote}):entry.blob;
      if(generation!==galleryGeneration||!current())return;
      projectDialog.close();showPreview({...entry,blob},$('#menu'));
      preview.returnToProject=()=>{
        if(projectEdit?.id===project&&projectById(project)&&!document.querySelector('dialog[open]')){
          projectDialog.showModal();showProjectLibrary(projectEdit);$('#project-upload').focus();
        }
      };
    }catch(error){if(current())$('#library-status').textContent=error.message}
    finally{button.disabled=false}
  };
  if(entry.remote){
    const remove=document.createElement('button');remove.type='button';remove.textContent='Entfernen';remove.setAttribute('aria-label',entry.name+' aus den Projektdateien entfernen');row.append(remove);
    remove.onclick=async()=>{
      if(!confirm('„'+entry.name+'“ aus den gemeinsamen Projektdateien entfernen?'))return;
      remove.disabled=true;
      try{await projectFileRequest(project,{id:entry.remote,method:'DELETE'});if(current())loadProjectLibrary(project)}
      catch(error){if(current())$('#library-status').textContent=error.message;remove.disabled=false}
    };
  }
  return row;
}
function renderGallery(list,entries,project,empty){
  list.replaceChildren();
  if(!entries.length){const li=document.createElement('li');li.className='project-hint';li.textContent=empty;list.append(li)}
  for(const f of entries)list.append(galleryRow(f,project));
}
async function loadProjectLibrary(project){
  releaseGallery();const generation=galleryGeneration,shared=$('#shared-files'),status=$('#library-status');shared.replaceChildren();
  renderGallery($('#project-chat-files'),chatProjectFiles(project),project,'Noch keine Dateien oder Bilder aus Projektchats.');
  status.textContent='Projektdateien werden geladen …';
  try{
    const {files}=await projectFileRequest(project);
    if(generation!==galleryGeneration)return;
    const entries=files.map(f=>({remote:f.id,name:f.name,type:previewType(f.name,f.type),image:f.thumb,origin:'Projektdatei · '+Math.ceil(f.size/1024)+' KiB'}));
    renderGallery(shared,entries,project,'Hier kannst du Dateien für alle Projektchats ablegen.');status.textContent='';
  }catch(error){if(generation===galleryGeneration)status.textContent=error.message}
}
function showProjectLibrary(p){
  releaseGallery();$('#project-library').hidden=!p;$('#library-upload-status').textContent='';
  $('#project-upload').disabled=!!p&&projectUploads.has(p.id);
  if(p)loadProjectLibrary(p.id);
}
function setupProjectLibrary(){
  const input=$('#project-file-input'),upload=$('#project-upload');upload.onclick=()=>input.click();
  projectDialog.addEventListener('close',()=>{if(!projectDialog.open)releaseGallery()});
  input.onchange=async()=>{
    const project=projectEdit?.id,files=[...input.files];input.value='';
    if(!project||!files.length||projectUploads.has(project))return;
    projectUploads.add(project);upload.disabled=true;const errors=[];
    for(const file of files){
      if(projectEdit?.id===project)$('#library-upload-status').textContent=file.name+' wird gespeichert …';
      try{await uploadProjectFile(project,file)}catch(error){errors.push(file.name+' – '+error.message)}
    }
    projectUploads.delete(project);
    if(projectDialog.open&&projectEdit?.id===project){
      upload.disabled=false;$('#library-upload-status').textContent=errors.length?errors.join('\n'):'Dateien gespeichert.';loadProjectLibrary(project);
    }
  };
}
