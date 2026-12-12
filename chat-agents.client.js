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
// Start independently requested deliverables without waiting for a model to describe them again.
const researchDirective=/^(?:recherchier(?:e)?|research|look up|find sources)\b/i;
function explicitChatParts(message,systemPrompt=''){
  const text=message.content?.trim();
  if(!text||text.length<140||text.length>6000||text.includes('~~~')||text.includes('```'))return null;
  const constraints=[systemPrompt,text,...(message.remarks||[])].join('\n');
  if(/(?:\b(?:ohne|keine?|nicht|no|without|avoid|do not|don't)\b.{0,45}\b(?:sub.?agent|agent|deleg)|\b(?:allein|selbst beantworten|sequentially|nacheinander|darauf aufbauend|based on (?:that|those))\b)/i.test(constraints))return null;
  const action=/^(?:recherchier(?:e)?|entwirf|plane|erstelle|berechne|entwickle|implementiere|vergleiche|kalkuliere|schreibe|analysiere|research|look up|find sources|design|plan|create|calculate|develop|implement|compare|write|analyze|analyse|build)\b/i;
  const synthesis=/^(?:f(?:ü|ue)hre\b.*\bzusammen|fass(?:e)?\b.*\bzusammen|kombiniere\b|combine\b|bring\b.*\btogether|synthesi[sz]e\b)/i;
  const clauses=text.replace(/^\s*\d+[.)]\s+/gm,'').split(/(?:[.!?;]\s+|\n+)/u)
    .map(line=>line.replace(/^\s*(?:[-*•]|\d+[.)])?\s*(?:bitte\s+|please\s+)?/i,'').trim());
  if(!action.test(clauses[0]))return null;
  const tasks=clauses.filter(line=>action.test(line)&&line.length>=25&&line.length<=1000);
  const combine=clauses.some(line=>synthesis.test(line));
  // An opening project brief followed by detailed deliverables supplies shared context.
  if(combine&&tasks.length>=3&&tasks[0]===clauses[0]&&/^(?:entwirf|plane|entwickle|design|plan|develop)\b/i.test(tasks[0]))tasks.shift();
  if(tasks.length<2||tasks.length>3||(!combine&&tasks.length<3))return null;
  return chatParts(tasks.map(brief=>({title:brief.length<=62?brief:brief.slice(0,59).replace(/\s+\S*$/,'')+'…',brief})));
}
const partStates={queued:'Wartet',running:'In Arbeit',cancelled:'Abgebrochen',waiting:'Wartet',query:'Formuliert Suchanfrage',research:'Recherchiert',writing:'Bearbeitet',done:'Fertig',error:'Fehlgeschlagen',stopped:'Gestoppt'};
function chatTeamHtml(team,live){
  const done=team.parts.filter(p=>p.state==='done').length;
  return '<section class="chat-team"><strong>Subagenten · '+done+' von '+team.parts.length+' fertig</strong>'+
    team.parts.map((p,i)=>{
      const state=!live&&['waiting','query','research','writing'].includes(p.state)?'Unterbrochen':partStates[p.state];
      return '<details class="think" data-agent-part="'+esc(team.id+'-'+i)+'"><summary>'+esc(p.title)+' · '+esc(state)+'</summary>'+
        '<div>'+esc(p.brief)+'</div>'+(p.query?'<small>Suchanfrage: '+esc(p.query)+'</small>':'')+
        (p.notice?'<p>'+esc(p.notice)+'</p>':'')+(p.error?'<p class="err">'+esc(p.error)+'</p>':'')+
        (p.answer?'<div class="agent-answer">'+esc(p.answer)+'</div>':'')+'</details>';
    }).join('')+'</section>';
}
async function runChatTeam(args,c,a,upd,signal,guide,context,explicit=false){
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
  const needsQuery=part=>explicit&&!a.sources?.length&&researchDirective.test(part.brief);
  const researchParts=new Set(parts.filter(needsQuery));
  const searchAvailable=researchParts.size||parts.some(p=>p.query)?loadCap():null;
  const searches=new Map();
  async function work(part){
    try{
      signal.throwIfAborted();
      const subGuide={...guide,subtask:part.brief,compatibility:{...guide.compatibility}};
      function currentContext(){
        const notes=guide.message.remarks?.slice(guide.sent)||[];
        return notes.length?[...context,{role:'user',content:'Zusätzliche Hinweise zum Auftrag:\n'+notes.join('\n')}]:context;
      }
      const canSearch=(researchParts.has(part)||part.query)&&await searchAvailable;
      signal.throwIfAborted();
      if(researchParts.has(part)){
        if(canSearch){
          part.state='query';progress();
          const choice=await stream(c,{role:'assistant',content:''},()=>{},signal,currentContext(),false,{...subGuide,chooseSearch:true});
          const call=choice?.calls?.find(call=>call.function.name==='web_search');
          if(call)part.query=JSON.parse(call.function.arguments).query;
          else part.notice='Für diesen Teilauftrag wurde keine öffentliche Suchanfrage gewählt.';
        }else part.notice='Für diese Recherche ist keine Websuche eingerichtet.';
      }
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
      if(part.notice)subGuide.subtask+='\nRecherchehinweis: '+part.notice;
      await stream(c,draft,()=>{},signal,currentContext(),false,subGuide);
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
  if(parts.every(part=>part.state==='error')){
    const reasons=[...new Set(parts.map(part=>part.error))].join(' ');
    throw new Error('Keiner der '+parts.length+' Subagenten konnte seinen Teilbeitrag liefern. '+reasons);
  }
  const contributions=parts.map(p=>({title:p.title,brief:p.brief,answer:p.answer,error:p.error,recherche:p.notice}));
  return 'Die Subagenten sind fertig. Verwende ihre Beiträge als Arbeitsmaterial. Liefere jetzt die bestellte Lösung, bei einer Implementierung einschließlich des vollständigen verwendbaren Codes. Prüfe Widersprüche, behalte die Quellennummern bei und ergänze fehlende Teile nach Möglichkeit selbst.\n'+JSON.stringify(contributions);
}
