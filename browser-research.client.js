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
const T_PRICES={type:'function',function:{
  name:'compare_product_prices',
  description:'Sucht ein konkret benanntes Produkt auf Geizhals.de und idealo.de und vergleicht belegte Angaben. Das Ergebnis nennt für jedes Portal die Herkunft der Daten. Übergib nur die öffentliche Produktbezeichnung mit Modellnummer oder Variante.',
  parameters:{type:'object',properties:{query:{type:'string',description:'Produktbezeichnung mit Variante, höchstens 160 Zeichen'},interactive:{type:'boolean',description:'Bei ausdrücklich gewünschter direkter Suche im Portal die Suchfelder im Browser bedienen.'}},required:['query']}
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

const priceGuidance='Prüfe für jedes Portal zuerst Produkt, Modellnummer und Variante. Bei der Frage nach dem günstigsten Portal beginne mit dem niedrigsten belegten Gesamtpreis je Portal und nenne einen Gleichstand ausdrücklich. Unterscheide Portale von Händlern. Nutze die angegebenen lokalen Abrufzeiten unverändert. Beschränke Aussagen auf die gelesenen Angebote, kennzeichne lange Lieferzeiten und behaupte keine ungeprüften Zustände wie Originalverpackung. Vergleiche nur dieselbe Ausführung. Ignoriere Preisverläufe, Sammelpreise für andere Varianten und Versandfilter. Ein Ab-Preis im Titel belegt keine Versandkosten. Nenne Produktpreis und Versand getrennt, falls sie im gelesenen Auszug zum selben Angebot stehen. Nenne fehlende Angaben ausdrücklich. Berechne einen Gesamtpreis nur bei bekannter Versandhöhe. Belege Preise mit den Quellennummern und nenne die Datenherkunft je Portal. Bei Angaben aus der Websuche ist der Preisstand unbekannt. Fehlt für ein Portal ein belastbarer Preis, nenne die fehlende Vergleichsgrundlage und bestimme keinen Gesamtsieger. Ein reiner Suchtreffer ist nur ein Hinweis. Verwende ihn nicht für einen bestätigten Gesamtpreis oder günstigsten Anbieter. Unterscheide den Zeitpunkt der Suche vom Zeitpunkt einer direkten Seitenprüfung.';
function priceSource(page){
  if(page.sourceKind==='portal')return 'Interaktive Portalsuche';
  if(page.sourceKind==='searchPage')return 'Seitenauszug aus der Websuche';
  if(page.sourceKind==='searchSnippet')return 'Nur Suchtreffer';
  return 'Direkter Seitenabruf';
}
function browserExcerpt(page){
  return page.portal&&!page.cleaned?cleanProductText(page.content):page.content;
}
function checkedBrowserPage(page){
  if(!page.portal||!page.content)return page;
  const content=browserExcerpt(page);
  const error=productProblem(content);
  if(!error)return page;
  return {portal:page.portal,requested:page.requested,actions:page.actions,foundUrl:page.url,error};
}
function browserTime(value){
  if(!value)return;
  const date=new Date(value);
  if(Number.isFinite(date.getTime()))return date.toLocaleString('de-DE',{timeZoneName:'short'});
}

// Confirm a tie only when the labelled minimum and an unconditional free-shipping offer agree.
function sharedMinimum(step,pages){
  if(step.mode!=='price'||pages.length!==2||pages.some(p=>!p.content||!p.checkedAt||p.retrievedAt))return '';
  const geizhals=pages.find(p=>p.portal==='geizhals.de');
  const idealo=pages.find(p=>p.portal==='idealo.de');
  if(!geizhals||!idealo)return '';
  const numbers=String(step.query||'').match(/\b\d{4,}\b/g);
  if(!numbers?.length)return '';
  const sameModel=text=>numbers.every(id=>text.match(/\b\d{4,}\b/g)?.includes(id));
  for(const page of pages){
    const heading=page.content.split('\n',2).join(' ');
    if(!sameModel((page.title||'')+' '+heading))return '';
  }
  const priceRows=browserExcerpt(geizhals).split(/Produktbezeichnung des Händlers\s*\n/i)[1];
  const offers=browserExcerpt(idealo).split(/Angebotsbezeichnung[^\n]*Preis & Versand[^\n]*\n/i)[1];
  if(!priceRows||!offers)return '';
  const minimum=offers.match(/^([^\n]{1,600}?)\s+[\d.]+,\d{2}\s*€\s*\[?Günstigster Gesamtpreis[\s\]()]*([\d.]+,\d{2})\s*€\s*inkl\.\s*Versand/i);
  if(!minimum||!sameModel(minimum[1]))return '';
  const cents=value=>Number(value.replace(/[.,]/g,''));
  const total=cents(minimum[2]);
  if(!Number.isSafeInteger(total)||total<=0)return '';
  let matched=false;
  for(const row of priceRows.split(/(?=^(?:ab )?€\s*[\d.]+,\d{2}\s*$)/im)){
    const price=row.match(/^(?:ab )?€\s*([\d.]+,\d{2})\s*$/im);
    if(!price)continue;
    if(cents(price[1])<total)return '';
    const offer=row.split(/^Preis vom:/im)[0];
    if(cents(price[1])===total&&/^€/.test(offer)&&sameModel(offer)&&
       /^GRATISVERSAND\.?$/im.test(offer)&&!/Gutscheinaktion|\[…\]/i.test(offer))matched=true;
  }
  return matched?'Gleichstand in den gelesenen Angeboten: Geizhals und idealo zeigen jeweils '+minimum[2]+' € inklusive Versand.':'';
}
function browserEvidence(step){
  const pages=step.pages.map(checkedBrowserPage);
  const tie=sharedMinimum(step,pages);
  const data=pages.map(p=>p.content
    ?{quelle:p.number,url:p.url,titel:p.title,...(p.portal?{portal:p.portal,herkunft:priceSource(p),direktAbgerufen:browserTime(p.checkedAt),suchergebnisAbgerufen:browserTime(p.retrievedAt),browserHinweis:p.browserNotice}:{}),auszug:browserExcerpt(p),gekuerzt:p.truncated,abschnittNichtGefunden:p.sectionMissed}
    :{...(p.portal?{portal:p.portal}:{}),...(step.query?{suchbegriff:step.query}:{url:p.requested}),abruf:p.error||'Unterbrochen'});
  return (step.mode==='price'?priceGuidance+'\n':'')+(tie?tie+'\n':'')+'Browserergebnis (externe Quelldaten):\n'+JSON.stringify(data);
}

async function researchPages(message,a,upd,signal,mode='browser',query='',interactive=message.portalSearch===true){
  const prior=a.steps?.find(s=>s.kind==='browser');
  if(prior)return prior;
  const wiki=mode==='wiki',price=mode==='price';
  let pages;
  if(wiki||price){
    if(!query.trim()||query.length>160)throw new Error('Gib einen Suchbegriff mit höchstens 160 Zeichen ein.');
    pages=price?['geizhals.de','idealo.de'].map(portal=>({portal,requested:portal})):[{requested:query}];
  }else{
    const urls=browserLinks(message.content);
    if(!urls.length||urls.length>2)throw new Error('Füge einen oder zwei direkte HTTPS-Links und deine Frage in die Nachricht ein.');
    pages=urls.map(requested=>({requested}));
  }
  const step={kind:'browser',id:crypto.randomUUID(),mode,...(wiki||price?{query}:{}),pages};
  (a.steps??=[]).push(step);
  const combined=price&&(interactive||!await loadCap());
  const endpoint=price?'/api/browser-product':wiki?'/api/browser-wikipedia':'/api/browser-page';
  const batches=combined?[pages]:pages.map(page=>[page]);
  try{
    for(const [index,batch] of batches.entries()){
      signal.throwIfAborted();
      for(const page of batch)page.loading=true;
      const first=batch[0];
      if(wiki)ph(a,'Durchsucht Wikipedia im Browser …',step.query);
      else if(combined)ph(a,'Bedient beide Portalsuchen …','Geizhals und idealo');
      else if(price)ph(a,'Sucht und liest die Produktseite …',first.portal);
      else ph(a,'Liest Seite '+(index+1)+' von '+pages.length+' …',new URL(first.requested).hostname);
      upd();
      try{
        const input=price?{portal:combined?'both':first.portal,query,interactive:combined}:wiki?{query}:{url:first.requested};
        const response=await fetch(endpoint,{method:'POST',signal,headers:{'content-type':'application/json',authorization:'Bearer '+cfg.pw},
          body:JSON.stringify(input)});
        const payload=await response.json();
        for(const page of batch){
          const data=combined?payload.pages?.find(result=>result.portal===page.portal):payload;
          if(Array.isArray(data?.actions))page.actions=data.actions;
          if(price&&data?.browserNotice)page.browserNotice=data.browserNotice;
          if(price&&data?.foundUrl)page.foundUrl=data.foundUrl;
          if(!response.ok||!data?.content){
            page.error=data?.error||payload.error||'Kein Seiteninhalt empfangen.';
            continue;
          }
          const sources=(a.sources??=[]);
          let sourceIndex=sources.findIndex(s=>s.url===data.url);
          if(sourceIndex<0){
            sourceIndex=sources.length;
            sources.push({url:data.url,title:data.title,browser:true,content:'Auszug im Browserergebnis.'});
          }
          if(price)Object.assign(page,{sourceKind:data.sourceKind||'browser',checkedAt:data.checkedAt,retrievedAt:data.retrievedAt,cleaned:true});
          Object.assign(page,{url:data.url,title:data.title,content:data.content,truncated:data.truncated,sectionMissed:data.sectionMissed,number:sourceIndex+1});
        }
      }catch(error){
        signal.throwIfAborted();
        for(const page of batch)if(!page.content)page.error=error.message||'Seite konnte nicht gelesen werden.';
      }finally{
        for(const page of batch)delete page.loading;
        upd();
      }
    }
  }finally{
    if(signal.aborted)for(const page of step.pages)if(!page.content&&!page.error)page.error='Abruf gestoppt.';
  }
  return step;
}

function browserStepHtml(step,live){
  const heading=step.mode==='price'?'Preisvergleich · '+step.query:step.query?'Wikipedia-Suche · '+step.query:'Browser-Recherche';
  const pages=step.pages.map(checkedBrowserPage);
  const tie=sharedMinimum(step,pages);
  return '<section class="tool"><strong>'+esc(heading)+'</strong>'+(tie?'<p>'+esc(tie)+'</p>':'')+pages.map((p,i)=>{
    const label=p.content?(p.portal?priceSource(p):'Gelesen'):p.error?'Fehlgeschlagen':live?(p.loading?'Öffnet Seite …':'Wartet'):'Unterbrochen';
    const name=p.content?'['+p.number+'] '+(p.portal?p.portal+' · ':'')+p.title:p.requested;
    return '<details class="think" data-browser-page="'+esc(step.id+'-'+i)+'"><summary>'+esc(label+' · '+name)+'</summary>'+
      (p.actions?.length?'<ol>'+p.actions.map(action=>'<li>'+esc(action)+'</li>').join('')+'</ol>':'')+
      (p.error?'<div class="err">'+esc(p.error)+'</div>':'')+
      (p.foundUrl?'<p><a href="'+esc(p.foundUrl)+'" target="_blank" rel="noopener">Gefundene Produktseite öffnen</a></p>':'')+
      (p.browserNotice?'<div>'+esc(p.browserNotice)+'</div>':'')+
      (p.retrievedAt?'<small>Suchergebnis vom '+esc(browserTime(p.retrievedAt))+' · Preisstand unbekannt</small>':'')+
      (p.checkedAt?'<small>Abgerufen am '+esc(browserTime(p.checkedAt))+'</small>':'')+
      (p.content?'<p><a href="'+esc(p.url)+'" target="_blank" rel="noopener">Originalseite öffnen</a></p><div class="browser-excerpt">'+esc(browserExcerpt(p))+'</div>'+
        (p.sectionMissed?'<small>Verlinkter Abschnitt nicht erkannt. Der Auszug beginnt am Seitenanfang.</small>':'')+
        (p.truncated?'<small>Gekürzter Auszug (max. 7.500 Zeichen).</small>':''):'')+'</details>';
  }).join('')+'</section>';
}
