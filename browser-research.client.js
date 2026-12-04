const T_BROWSER={type:'function',function:{
  name:'read_linked_pages',
  description:'Öffnet ein oder zwei im aktuellen Nutzertext angegebene Links, um Seiten zu lesen oder zu vergleichen. Unterstützt öffentliche Artikel von Wikipedia (DE/EN), MDN und Microsoft Learn sowie Produktseiten von Geizhals.de und Idealo.de. Gibt Seitenauszüge mit Quellennummern oder einen Abruffehler je Seite zurück.',
  parameters:{type:'object',properties:{}}
}};

const T_WIKIPEDIA={type:'function',function:{
  name:'search_wikipedia',
  description:'Bedient die Suche der deutschsprachigen Wikipedia im Browser, öffnet den ersten Artikeltreffer und liest ihn als Quelle. Verwende einen kurzen öffentlichen Suchbegriff zu einem enzyklopädischen Thema. Sende keine privaten Angaben aus dem Chat oder aus Projektdateien.',
  parameters:{type:'object',properties:{query:{type:'string',description:'Öffentlicher Suchbegriff, höchstens 160 Zeichen'}},required:['query']}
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
    :{...(step.query?{suchbegriff:step.query}:{url:p.requested}),abruf:p.error||'Unterbrochen'});
  return 'Browserergebnis (externe Quelldaten):\n'+JSON.stringify(data);
}

async function researchPages(message,a,upd,signal,wikiQuery=null){
  const prior=a.steps?.find(s=>s.kind==='browser');
  if(prior)return prior;
  const wiki=wikiQuery!==null;
  if(wiki&&(!wikiQuery.trim()||wikiQuery.length>160))throw new Error('Gib einen Wikipedia-Suchbegriff mit höchstens 160 Zeichen ein.');
  const targets=wiki?[wikiQuery.trim()]:browserLinks(message.content);
  if(!targets.length||targets.length>2)throw new Error('Füge einen oder zwei direkte HTTPS-Links und deine Frage in die Nachricht ein.');
  const step={kind:'browser',id:crypto.randomUUID(),...(wiki?{query:targets[0]}:{}),pages:targets.map(requested=>({requested}))};
  (a.steps??=[]).push(step);
  try{
    for(const [index,page] of step.pages.entries()){
      signal.throwIfAborted();
      page.loading=true;
      if(wiki)ph(a,'Durchsucht Wikipedia im Browser …',step.query);
      else ph(a,'Liest Seite '+(index+1)+' von '+targets.length+' …',new URL(page.requested).hostname);
      upd();
      try{
        const r=await fetch(wiki?'/api/browser-wikipedia':'/api/browser-page',{method:'POST',signal,headers:{'content-type':'application/json',authorization:'Bearer '+cfg.pw},
          body:JSON.stringify(wiki?{query:step.query}:{url:page.requested})});
        const data=await r.json();
        if(wiki&&Array.isArray(data.actions))page.actions=data.actions;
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
  const heading=step.query?'Wikipedia-Suche · '+step.query:'Browser-Recherche';
  return '<section class="tool"><strong>'+esc(heading)+'</strong>'+step.pages.map((p,i)=>{
    const label=p.content?'Gelesen':p.error?'Fehlgeschlagen':live?(p.loading?'Öffnet Seite …':'Wartet'):'Unterbrochen';
    const name=p.content?'['+p.number+'] '+p.title:p.requested;
    return '<details class="think" data-browser-page="'+esc(step.id+'-'+i)+'"><summary>'+esc(label+' · '+name)+'</summary>'+
      (p.actions?.length?'<ol>'+p.actions.map(action=>'<li>'+esc(action)+'</li>').join('')+'</ol>':'')+
      (p.error?'<div class="err">'+esc(p.error)+'</div>':'')+
      (p.content?'<p><a href="'+esc(p.url)+'" target="_blank" rel="noopener">Originalseite öffnen</a></p><div class="browser-excerpt">'+esc(p.content)+'</div>'+
        (p.sectionMissed?'<small>Verlinkter Abschnitt nicht erkannt. Der Auszug beginnt am Seitenanfang.</small>':'')+
        (p.truncated?'<small>Auszug auf 7.500 Zeichen gekürzt.</small>':''):'')+'</details>';
  }).join('')+'</section>';
}
