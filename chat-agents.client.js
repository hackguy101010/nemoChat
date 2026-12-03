const teamGuidance='Bei sehr komplexen Aufträgen mit zwei oder drei eigenständig bearbeitbaren Teilen nutze delegate_work, bevor du die Endantwort schreibst. Beispiele sind eine vollständige Anwendung mit mehreren Komponenten oder Recherche, Vergleich und begründete Empfehlung. Teile nach konkreten Ergebnissen auf. Einfache und eng zusammenhängende Aufträge erledigst du direkt.';
const T_TEAM={type:'function',function:{name:'delegate_work',description:teamGuidance+' Jede Teilaufgabe läuft als eigener Modellaufruf. Für aktuelle öffentliche Fakten kann eine öffentliche Suchanfrage mitgegeben werden, wenn web_search angeboten wird.',
  parameters:{type:'object',properties:{parts:{type:'array',minItems:2,maxItems:3,items:{type:'object',properties:{
    title:{type:'string',description:'Kurzer, unterscheidbarer Titel'},
    brief:{type:'string',description:'Konkreter Beitrag, den dieser Agent jetzt ausarbeiten soll'},
    query:{type:'string',description:'Optionale öffentliche Suchanfrage ohne private Inhalte'}
  },required:['title','brief']}}},required:['parts']}}};
function chatParts(parts){
  if(!Array.isArray(parts)||parts.length<2||parts.length>3)return null;
  const seen=new Set(),normalized=[];
  for(const item of parts){
    const title=typeof item?.title==='string'?item.title.trim():'',brief=typeof item?.brief==='string'?item.brief.trim():'';
    if(!title||title.length>120||!brief||brief.length>1000||seen.has(brief.toLowerCase()))return null;
    if(item.query!=null&&(typeof item.query!=='string'||item.query.length>400))return null;
    seen.add(brief.toLowerCase());normalized.push({title,brief,query:item.query?.trim()||'',state:'waiting'});
  }
  return normalized;
}
const partStates={waiting:'Wartet',research:'Recherchiert',writing:'Bearbeitet',done:'Fertig',error:'Fehlgeschlagen',stopped:'Gestoppt'};
function chatTeamHtml(team,live){
  const done=team.parts.filter(p=>p.state==='done').length;
  return '<section class="chat-team"><strong>Subagenten · '+done+' von '+team.parts.length+' fertig</strong>'+
    team.parts.map((p,i)=>{
      const state=!live&&['waiting','research','writing'].includes(p.state)?'Unterbrochen':partStates[p.state];
      return '<details class="think" data-agent-part="'+esc(team.id+'-'+i)+'"><summary>'+esc(p.title)+' · '+esc(state)+'</summary>'+
        '<div>'+esc(p.brief)+'</div>'+(p.query?'<small>Suchanfrage: '+esc(p.query)+'</small>':'')+
        (p.notice?'<p>'+esc(p.notice)+'</p>':'')+(p.error?'<p class="err">'+esc(p.error)+'</p>':'')+
        (p.answer?'<div class="agent-answer">'+esc(p.answer)+'</div>':'')+'</details>';
    }).join('')+'</section>';
}
async function runChatTeam(args,c,a,upd,signal,guide,context){
  if(a.steps?.some(step=>step.kind==='team'))return 'Die Subagenten wurden für diesen Auftrag bereits eingesetzt. Verwende ihre Beiträge für das Ergebnis.';
  const parts=chatParts(args.parts);
  if(!parts)return 'Ungültige Aufteilung. Gib zwei oder drei unterschiedliche Teilaufträge mit kurzem Titel und konkretem Auftrag an.';
  const step={id:crypto.randomUUID(),kind:'team',parts};
  (a.steps??=[]).push(step);
  const completed=()=>parts.filter(p=>['done','error','stopped'].includes(p.state)).length;
  const progress=()=>{
    ph(a,'Subagenten bearbeiten den Auftrag …',completed()+' von '+parts.length+' abgeschlossen');upd();
  };
  function checkpoint(){
    if(chats.includes(c)){touchChat(c);save()}
  }
  progress();checkpoint();
  const canSearch=parts.some(p=>p.query)&&await loadCap();
  const searches=new Map();
  async function work(part){
    try{
      signal.throwIfAborted();
      if(part.query){
        if(canSearch){
          part.state='research';progress();
          const key=part.query.toLowerCase();
          if(!searches.has(key))searches.set(key,searchChatWeb(part.query,signal));
          try{
            const hits=await searches.get(key),sources=(a.sources??=[]);
            for(const hit of hits)if(!sources.some(source=>source.url===hit.url))sources.push(hit);
            if(!hits.length)part.notice='Die Websuche hat keine Treffer geliefert.';
          }catch(error){signal.throwIfAborted();part.notice='Websuche fehlgeschlagen: '+error.message}
        }else part.notice='Für diese Recherche ist keine Websuche eingerichtet.';
      }
      signal.throwIfAborted();part.state='writing';progress();
      const draft={role:'assistant',content:'',sources:[...(a.sources||[])]};
      const subGuide={...guide,subtask:part.brief+(part.notice?'\nRecherchehinweis: '+part.notice:''),compatibility:{...guide.compatibility}};
      const notes=guide.message.remarks?.slice(guide.sent)||[];
      const messages=notes.length?[...context,{role:'user',content:'Zusätzliche Hinweise zum Auftrag:\n'+notes.join('\n')}]:context;
      await stream(c,draft,()=>{},signal,messages,false,subGuide);
      signal.throwIfAborted();
      const answer=split(draft).c.trim();
      if(!answer)throw new Error('Das Modell hat keinen Teilbeitrag geliefert.');
      part.answer=answer;part.state='done';
    }catch(error){
      part.state=signal.aborted?'stopped':'error';
      if(!signal.aborted)part.error=error.message||'Teilauftrag fehlgeschlagen.';
    }finally{progress();checkpoint()}
  }
  await Promise.all(parts.map(work));signal.throwIfAborted();
  const contributions=parts.map(p=>({title:p.title,brief:p.brief,answer:p.answer,error:p.error,recherche:p.notice}));
  return 'Die Subagenten sind fertig. Verwende ihre Beiträge als Arbeitsmaterial. Liefere jetzt die bestellte Lösung, bei einer Implementierung einschließlich des vollständigen verwendbaren Codes. Prüfe Widersprüche, behalte die Quellennummern bei und ergänze fehlende Teile nach Möglichkeit selbst.\n'+JSON.stringify(contributions);
}
