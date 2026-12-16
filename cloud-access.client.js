// Device-only, separate from nc.cfg, conversation storage, sync and sharing.
// A saved permission is specific to the exact origin, purpose and scope.
const cloudAccess=(()=>{
  let database;
  function open(){
    return database??=new Promise((resolve,reject)=>{
      const r=indexedDB.open(nemoStorageName('nemo-browser-access'),1);
      r.onupgradeneeded=()=>r.result.createObjectStore('grants',{keyPath:'id'});
      r.onerror=()=>reject(r.error);
      r.onsuccess=()=>resolve(r.result);
    });
  }
  async function store(op,value){
    const db=await open();
    return new Promise((ok,bad)=>{
      const tx=db.transaction('grants',op==='getAll'||op==='get'?'readonly':'readwrite');
      const table=tx.objectStore('grants');
      const r=op==='getAll'?table.getAll():table[op](value);
      tx.oncomplete=()=>ok(r.result);
      tx.onabort=tx.onerror=()=>bad(tx.error);
    });
  }
  const id=(site,kind,chat)=>JSON.stringify([site,kind,chat]);
  const enc=new TextEncoder();
  async function save(site,kind,chat,secret){
    const row={id:id(site,kind,chat),site,kind,chat};
    if(secret){
      row.key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      row.iv=crypto.getRandomValues(new Uint8Array(12));
      row.data=await crypto.subtle.encrypt({name:'AES-GCM',iv:row.iv,additionalData:enc.encode(row.id)},row.key,enc.encode(JSON.stringify(secret)));
    }
    await store('put',row);
  }
  async function lookup(site,kind,chat){
    try{
      const login=kind.startsWith('login|');
      const row=(chat&&await store('get',id(site,kind,chat)))||(!login&&await store('get',id(site,kind,null)));
      if(!row)return null;
      if(row.kind!==kind||row.site!==site||(login||row.chat)&&row.chat!==chat)return null;
      if(!row.data)return {id:row.id};
      const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:enc.encode(row.id)},row.key,row.data);
      return {id:row.id,secret:JSON.parse(new TextDecoder().decode(bytes))};
    }catch{return null}
  }
  const remove=id=>store('delete',id);
  async function dropChat(chat){
    if(!chat)return;
    cloudWindow.dropChat(chat);
    for(const row of await store('getAll'))if(row.chat===chat)await remove(row.id);
  }
  async function render(){
    const list=$('#cloud-rules');
    list.replaceChildren();
    try{
      const grants=await store('getAll');
      if(!grants.length)list.textContent='Keine gespeicherten Freigaben.';
      for(const row of grants){
        const div=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');
        const kind=row.kind.startsWith('login|')?'Anmeldung':row.kind==='upload'?'Upload':row.kind==='fill'?'Persönliche Eingaben':'Private Seiteninhalte';
        const scope=row.chat?'Chat „'+(chats.find(c=>c.id===row.chat)?.title||'Nicht verfügbar')+'“':row.kind.startsWith('login|')?'Alte Freigabe · inaktiv':'Immer';
        label.textContent=kind+' · '+row.site+' · '+scope;
        button.textContent='Widerrufen';button.type='button';
        button.onclick=async()=>{await remove(row.id);await render()};
        div.append(label,button);list.append(div);
      }
    }catch{list.textContent='Lokaler Speicher nicht verfügbar.'}
  }
  return {save,lookup,dropChat,render,remove};
})();

function cloudSite(message){
  const text=message?.content||'',link=browserLinks(text)[0];
  if(link)return link.replace(/^http:/i,'https:');
  const domain=text.match(/(?:^|\s)((?:[a-z0-9][a-z0-9-]*\.)+(?:com|org|net|de|eu|at|ch|io|dev|app)(?:\/[^\s]*)?)(?=\s|$|[,.!?])/i);
  if(domain)return 'https://'+domain[1];
  for(const [name,url] of [
    [/\binstagram\b/i,'www.instagram.com'],[/\byoutube\b/i,'www.youtube.com'],[/\bwikipedia\b/i,'de.wikipedia.org'],
    [/\btiktok\b/i,'www.tiktok.com'],[/\bfacebook\b/i,'www.facebook.com'],[/\blinkedin\b/i,'www.linkedin.com'],
    [/\bgithub\b/i,'github.com'],[/\breddit\b/i,'www.reddit.com'],[/\bpinterest\b/i,'www.pinterest.com'],
    [/\bgoogle\b/i,'www.google.com'],[/\bnemo ?chat\b/i,location.hostname]
  ])if(name.test(text))return 'https://'+url+'/';
  return '';
}
function cloudUploadIntent(text){
  if(/^(?:wie|warum|kann ich|erkläre|was|how|why)\b/i.test(text.trim()))return false;
  return /\b(upload\w*|hochlad\w*|hochlädt|veröffentlich\w*|poste\w*|publish\w*|teilen|share)\b|\blad\w*\b[^\n]{0,300}\bhoch\b/iu.test(text)&&
    !/\b(nicht|kein\w*|niemals|never|don't|do not|ohne|nur erklären)\b/i.test(text);
}
function directCloudTask(message,assistant=false){
  const text=message?.content||'';
  return message?.mode==='chat'&&(assistant||cfg.cloudBrowser!==false)&&cloudSite(message)&&
    !/^(?:wie|warum|kann ich|erkläre|was|how|why)\b/i.test(text.trim())&&
    (/\bcloud[- ]?browser\b/i.test(text)||cloudUploadIntent(text)&&
    /\b(instagram|youtube|tiktok|facebook|video|foto|datei|bild|reel|clip|upload)\b/i.test(text));
}
