const T_BROWSER={type:'function',function:{
  name:'read_linked_pages',
  description:'Öffnet ein oder zwei im aktuellen Nutzertext angegebene Links, um Seiten zu lesen oder zu vergleichen. Unterstützt öffentliche Artikel von Wikipedia (DE/EN), MDN und Microsoft Learn sowie Produktseiten von Geizhals.de und Idealo.de. Gibt Seitenauszüge mit Quellennummern oder einen Abruffehler je Seite zurück.',
  parameters:{type:'object',properties:{}}
}};

function browserLinks(text){
  const links=new Set();
  for(let raw of String(text||'').match(/https?:\/\/[^\s<>"„“”«»]+/gi)||[]){
    raw=raw.replace(/[.,!?:;\]}’'…]+$/u,'');
    while(raw.endsWith(')')&&raw.split(')').length>raw.split('(').length)raw=raw.slice(0,-1);
    try{
      const url=new URL(raw);
      if(url.username||url.password)continue;
      links.add(url.href);
    }catch{/* Ignore incomplete links. */}
    if(links.size>2)break;
  }
  return [...links];
}

function browserEvidence(step){
  const data=step.pages.map(p=>p.content
    ?{quelle:p.number,url:p.url,titel:p.title,auszug:p.content,gekuerzt:p.truncated,abschnittNichtGefunden:p.sectionMissed}
    :{url:p.requested,abruf:p.error||'Unterbrochen'});
  return 'Browserergebnis (externe Quelldaten):\n'+JSON.stringify(data);
}

async function readLinkedPages(message,a,upd,signal){
  const prior=a.steps?.find(s=>s.kind==='browser');
  if(prior)return prior;
  const urls=browserLinks(message.content);
  if(!urls.length||urls.length>2)throw new Error('Füge einen oder zwei direkte HTTPS-Links und deine Frage in die Nachricht ein.');
  const step={kind:'browser',id:crypto.randomUUID(),pages:urls.map(requested=>({requested}))};
  (a.steps??=[]).push(step);
  try{
    for(const [index,page] of step.pages.entries()){
      signal.throwIfAborted();
      page.loading=true;
      ph(a,'Liest Seite '+(index+1)+' von '+urls.length+' …',new URL(page.requested).hostname);upd();
      try{
        const r=await fetch('/api/browser-page',{method:'POST',signal,headers:{'content-type':'application/json',authorization:'Bearer '+cfg.pw},
          body:JSON.stringify({url:page.requested})});
        const data=await r.json();
        if(!r.ok||!data.content)throw new Error(data.error||'Kein Seiteninhalt empfangen.');
        const sources=(a.sources??=[]);
        let sourceIndex=sources.findIndex(s=>s.url===data.url);
        if(sourceIndex<0){
          sourceIndex=sources.length;
          sources.push({url:data.url,title:data.title,browser:true,content:'Auszug im Browserergebnis.'});
        }
        Object.assign(page,{url:data.url,title:data.title,content:data.content,truncated:data.truncated,sectionMissed:data.sectionMissed,number:sourceIndex+1});
      }catch(error){signal.throwIfAborted();page.error=error.message||'Seite konnte nicht gelesen werden.'}
      finally{delete page.loading;upd()}
    }
  }finally{
    if(signal.aborted)for(const page of step.pages)if(!page.content&&!page.error)page.error='Abruf gestoppt.';
  }
  return step;
}

function browserStepHtml(step,live){
  return '<section class="tool"><strong>Browser-Recherche</strong>'+step.pages.map((p,i)=>{
    const label=p.content?'Gelesen':p.error?'Fehlgeschlagen':live?(p.loading?'Öffnet Seite …':'Wartet'):'Unterbrochen';
    const name=p.content?'['+p.number+'] '+p.title:p.requested;
    return '<details class="think" data-browser-page="'+esc(step.id+'-'+i)+'"><summary>'+esc(label+' · '+name)+'</summary>'+
      (p.error?'<div class="err">'+esc(p.error)+'</div>':'')+
      (p.content?'<p><a href="'+esc(p.url)+'" target="_blank" rel="noopener">Originalseite öffnen</a></p><div class="browser-excerpt">'+esc(p.content)+'</div>'+
        (p.sectionMissed?'<small>Verlinkter Abschnitt nicht erkannt. Der Auszug beginnt am Seitenanfang.</small>':'')+
        (p.truncated?'<small>Auszug auf 7.500 Zeichen gekürzt.</small>':''):'')+'</details>';
  }).join('')+'</section>';
}
