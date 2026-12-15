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
