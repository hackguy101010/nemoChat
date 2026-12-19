  // Inside the agent page only. Everything displayed from tools and goals is text.
  const goalStates={active:'Aktiv',paused:'Pausiert',question:'Rückfrage',permission:'Freigabe nötig',error:'Fehler · pausiert',done:'Ziel erreicht'};
  const modes={work:'Projektarbeit',alert:'Beobachtung',brief:'Briefing'};
  const cadenceNames={daily:'Täglich',weekly:'Wöchentlich',weekdays:'Mo–Fr',six:'Alle 6 Stunden',hourly:'Stündlich'};
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Berlin';
  const needTarget={repoWatch:'Öffentliches Repository · Inhaber/Name',search:'Suchbegriff für Tavily',price:'Produkt und Modell',browser:'Direkter HTTPS-Link zu Wikipedia, MDN, Learn, Geizhals oder Idealo',weather:'Ort',traffic:'Strecke oder Straße',wiki:'Thema',gmailWatch:'Gmail-Filter, z. B. is:unread newer_than:2d',driveWatch:'Datei-ID aus dem Google-Link'};
  function node(tag,text,cls){
    const e=document.createElement(tag);e.textContent=text;
    if(cls)e.className=cls;
    return e;
  }
  function button(text,fn,cls){
    const b=node('button',text,cls);b.type='button';b.onclick=fn;return b;
  }
  const needsAttention=g=>['question','error','permission'].includes(g.status);
  function goalStatus(){
    if(moveSession&&effectiveRight('calendar')==='block'){
      endMove();$('move-note').textContent='Der Kalender ist unter Freigaben gesperrt.';
    }
    const goals=state.goals||[],count=goals.filter(g=>g.status==='active').length;
    const needs=goals.find(needsAttention);
    $('goals').textContent='Ziele'+(goals.length?' · '+goals.length:'');
    $('presence').hidden=!needs&&!count;
    const preview=needs?.status==='question'&&needs.question?needs.question:needs?.text;
    $('goals-note').textContent=needs?goalStates[needs.status]+' · '+preview:
      count===1?'1 aktives Ziel':count+' aktive Ziele';
    if($('routine').open)listGoals();
  }
  async function changeGoal(g,command,text){
    if(await mutate('goalChange',{goalId:g.id,command,text})&&state.job)$('routine').close();
  }
  const replyDrafts=new Map();
  function listGoals(){
    const focused=document.activeElement?.dataset.reply;
    for(const id of replyDrafts.keys())if(!state.goals.some(g=>g.id===id&&g.question===replyDrafts.get(id).question))replyDrafts.delete(id);
    const list=$('goal-list');
    list.replaceChildren();
    $('routine-space').textContent=$('space').selectedOptions[0]?.textContent||'';
    $('no-goals').hidden=!!state.goals.length;
    $('new-goal').disabled=!!state.control?.private||!!state.job||state.goals.length>=12;
    for(const g of state.goals){
      const box=node('section','','goalbox'),active=state.job?.goalId===g.id;
      const title=active?'In Arbeit':goalStates[g.status];
      const time=['hourly','six'].includes(g.cadence)?'':[g.cadence==='weekly'?$('weekday').options[g.day].text:'',g.time,g.zone].filter(Boolean).join(' ');
      box.append(node('small',[modes[g.mode],title].join(' · '),'accent'),node('strong',g.text),
        node('small',[cadenceNames[g.cadence],time,g.last?'Zuletzt '+stamp(g.last):'',g.next&&!active?'Nächster Lauf '+stamp(g.next):''].filter(Boolean).join(' · ')));
      if(g.priority&&g.priority!==2)box.append(node('small',g.priority===3?'Hohe Priorität':'Niedrige Priorität'));
      if(g.milestones?.length){
        const prog=node('progress','');prog.max=g.milestones.length;prog.value=g.completed;
        prog.setAttribute('aria-label','Erreichte Meilensteine');
        const plan=node('details','');
        plan.append(node('summary',g.completed+' / '+prog.max+' · '+(g.milestones[g.completed]||'Alle Meilensteine erreicht')));
        for(const [i,title] of g.milestones.entries())plan.append(node('small',(i<g.completed?'Erledigt':i===g.completed?'Aktuell':'Danach')+' · '+title));
        box.append(prog,plan);
      }
      for(const src of g.sources)box.append(node('small',[labels[src.key],src.target,src.parts?.map(p=>p.role).join(', ')].filter(Boolean).join(' · ')));
      if(g.build){
        const b=g.build;
        box.append(node('small',b.repo+' · '+b.head.slice(0,8)+' · '+stamp(b.at)));
        if(!b.checks.length)box.append(node('small',b.available?'Keine Checks gemeldet.':'Checks nicht abrufbar.'));
        for(const c of b.checks)box.append(node('small',c.name+' · '+(c.conclusion||c.status)));
      }
      if(g.codingReport){
        const report=node('details','');report.append(node('summary','Coding-Bericht'),node('p',g.codingReport,'plain'));box.append(report);
        if(!state.job&&g.mode==='work'&&g.status==='active'&&!state.control?.private&&effectiveRight('coding')!=='block'){
          const rev=state.rev;
          const start=button('Mit Bericht an NVIDIA starten',async()=>{
            if(!start.isConnected||!report.open||state.rev!==rev)return;
            if(await mutate('goalChange',{goalId:g.id,command:'withReport',confirmed:true,text:g.codingReport},rev)&&state.job)$('routine').close();
          });
          report.append(node('small','Gib diesen Bericht für einen Ziellauf frei. Die üblichen Quellen und Freigaben gelten weiter.'),start);
        }
      }
      if(g.checkpoint){
        const d=node('details','');d.append(node('summary','Arbeitsstand · '+g.runs+' Läufe'),node('p',g.checkpoint,'plain'));box.append(d);
      }
      const controls=node('div','','row');
      const question=g.question?node('p',g.question,'plain'):null;
      if(question)box.append(question);
      if(needsAttention(g)){
        const target=question||box.firstElementChild;
        target.dataset.attention='';target.tabIndex=-1;
      }
      if(!state.job&&question){
        const reply=node('textarea','');reply.maxLength=2000;reply.placeholder='Deine Antwort';
        reply.dataset.reply=g.id;reply.value=replyDrafts.get(g.id)?.text||'';
        reply.oninput=()=>replyDrafts.set(g.id,{question:g.question,text:reply.value});
        reply.setAttribute('aria-label','Deine Antwort auf die Rückfrage');
        box.append(reply);
        controls.append(button('Antworten und fortsetzen',()=>{if(reply.value.trim())void changeGoal(g,'reply',reply.value)},'primary'));
      }else if(!state.job&&!state.control?.private&&!(g.status==='done'&&g.milestones?.length)){
        controls.append(button(g.status==='permission'?'Freigabe prüfen':'Jetzt starten',()=>changeGoal(g,'start'),'primary'));
        if(g.status!=='active'&&(state.control?.level??3)>=2)controls.append(button('Zeitplan fortsetzen',()=>changeGoal(g,'resume')));
      }
      if(g.status==='active'&&(!state.job||active))controls.append(button('Pausieren',()=>changeGoal(g,'pause')));
      if(active)controls.append(button('Zum Auftrag',()=>$('routine').close()));
      controls.append(button('Coding-Übergabe',()=>prepareHandoff(g)));
      const remove=button('Entfernen',()=>{
        remove.replaceWith(button('Ziel endgültig entfernen',()=>changeGoal(g,'remove'),'danger'),button('Abbrechen',listGoals));
      },'danger');
      if(!state.job||active)controls.append(remove);box.append(controls);list.append(box);
      if(focused===g.id)box.querySelector('textarea')?.focus({preventScroll:true});
    }
  }
  $('goals').onclick=()=>{
    if(!state)return;
    $('routine-error').textContent='';
    listGoals();$('routine').showModal();void inspectPush();
  };
  $('review-goals').onclick=()=>{
    $('goals').click();
    if(!$('routine').open)return;
    const target=$('goal-list').querySelector('[data-attention]');
    // Jump to the question even when a long title or another goal precedes it.
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'start'});
  };
  function addSource(){
    const list=$('source-list');
    if(list.childElementCount>=4)return;
    const group=node('div','','stack'),line=node('div','','row'),sel=node('select',''),target=node('input',''),hint=node('small','');
    target.type='text';sel.setAttribute('aria-label','Quelle');sel.className='grow';
    const used=[...list.querySelectorAll('.row select')].map(e=>e.value);
    const keys=['search','price','browser','weather','traffic','wiki','project','projectChats','team','repoWatch',...state.connections.ready];
    for(const key of keys){
      if(!labels[key]||effectiveRight(key)==='block'||['project','projectChats'].includes(key)&&space==='personal')continue;
      sel.add(new Option(labels[key],key));
    }
    const first=Array.from(sel.options).find(o=>!used.includes(o.value));
    if(!first){$('editor-error').textContent='Keine weitere Quelle freigegeben.';return}
    sel.value=first.value;
    // Drafts belong to this row and this service. Only the displayed target is submitted.
    const parts=node('div','','stack parts');
    parts.append(node('small','Wähle bis zu drei Rollen. Jeder Spezialist bekommt nur den eigenen Teilauftrag, ohne weitere Quellen oder Werkzeuge.'));
    for(let i=0;i<3;i++){
      const label=node('label','Teilauftrag '+(i+1),'stack'),role=node('select',''),task=node('textarea','');
      role.add(new Option('Keine Rolle',''));
      role.setAttribute('aria-label','Rolle '+(i+1));
      for(const name of state.specialists||[])role.add(new Option(name,name));
      task.maxLength=850;task.rows=2;task.hidden=true;task.placeholder='Auftrag und benötigte Angaben';
      task.setAttribute('aria-label','Teilauftrag '+(i+1));
      role.onchange=()=>{task.hidden=!role.value};
      label.append(role,task);parts.append(label);
    }
    const targets=new Map();
    let previous;
    sel.onchange=()=>{
      if(previous&&needTarget[previous])targets.set(previous,target.value);
      const k=previous=sel.value;if(k==='team')group.append(parts);else parts.remove();
      target.hidden=!needTarget[k];target.placeholder=needTarget[k]||'';target.value=targets.get(k)||'';
      target.setAttribute('aria-label',needTarget[k]||'Ziel');
      target.maxLength=k==='browser'?2400:['weather','traffic'].includes(k)?100:400;
      hint.textContent=(k==='projectChats'?'Bei jedem Lauf den zuletzt synchronisierten Chat dieses Projekts als Auszug lesen.':details[k])+' · '+({ask:'Nachfragen',agent:'Für Agenten',always:'Immer'})[effectiveRight(k)];
    };
    sel.onchange();
    line.append(sel,button('Entfernen',()=>{group.remove();$('add-source').disabled=false;$('source-help').hidden=!!list.childElementCount}));
    group.append(line,target,hint);list.append(group);$('source-help').hidden=true;
    $('add-source').disabled=list.childElementCount>=4;
  }
  $('add-source').onclick=addSource;
  $('goal-mode').onchange=()=>{
    $('milestones-box').hidden=$('goal-mode').value!=='work';
    $('mode-help').textContent={
      work:'Bis zu drei Arbeitsschritte je Lauf. Bei Rückfragen oder erreichtem Ziel pausiere ich.',
      alert:'Ich speichere den Ausgangsstand. Danach melde ich nur relevante Änderungen aus deinen Quellen.',
      brief:'Du erhältst zu jedem Termin einen neuen Bericht.'
    }[$('goal-mode').value];
  };
  const intervalGoal=()=>['hourly','six'].includes($('cadence').value);
  $('cadence').onchange=()=>{
    $('editor-error').textContent='';
    $('time-label').hidden=intervalGoal();
    $('weekday-label').hidden=$('cadence').value!=='weekly';
    $('zone').textContent='Zeitzone · '+zone;
  };
  function scheduleHint(text){
    const lower=text.toLowerCase().replace(/\s+/g,' ');
    // Match whole cadence words. "halbstündlich" is not hourly and
    // "Sonntagszeitung" does not request a recurring Sunday appointment.
    const positive=lower.replace(/\b(?:nicht|kein(?:e|en)?) (?:jeden? )?\S+/gu,'');
    const weekly=/\b(?:wöchentlich(?:e[nrms]?)?|jede woche)\b/u.test(positive);
    const days=['montag','dienstag','mittwoch','donnerstag','freitag','samstag','sonntag'];
    const day=days.findIndex(d=>new RegExp('\\b(?:jeden '+d+'|'+d+'s'+(weekly?'|am '+d:'')+')\\b').test(positive));
    const cadence=/\balle (?:6|sechs) stunden\b/u.test(positive)?'six':/\b(?:stündlich|jede stunde)\b/u.test(positive)?'hourly':
      /\b(?:werktäglich|montag bis freitag|mo ?[–-] ?fr)\b/u.test(positive)?'weekdays':day!==-1||weekly?'weekly':
      /\b(?:täglich(?:e[nrms]?)?|jeden (?:tag|morgen|abend))\b/u.test(positive)?'daily':'';
    const evening=/\b(?:jeden abend|abends)\b/u.test(positive);
    const times=[...positive.matchAll(/\b(um )?(\d{1,2})(?::(\d{2})\b| *uhr\b)/gu)];
    const match=times.find(m=>m[1])||times[0];
    let time=evening?'18:00':'08:00';
    if(match){
      let hour=Number(match[2]);
      const minutes=match[3]||'00';
      const before=positive.slice(0,match.index),after=positive.slice(match.index+match[0].length);
      const atNight=/\b(?:jeden abend|abends|am abend) $/u.test(before)||/^ (?:abends|am abend)\b/u.test(after);
      if(atNight&&!match[3]&&hour>=1&&hour<=11)hour+=12;
      time=hour<=23&&Number(minutes)<60?String(hour).padStart(2,'0')+':'+minutes:'';
    }
    return {cadence,day:Math.max(day,0),time};
  }
  function editGoal(){
    if(writing||!state||state.job||state.control?.private)return;
    dialogRev=state.rev;
    const text=$('text').value;
    $('priority').value='2';$('milestones').value='';$('plan-options').open=false;
    $('goal-text').value=text;
    $('goal-mode').value=/beobacht|änderung|preisalarm/i.test(text)?'alert':/briefing|berichte?|zusammenfass/i.test(text)?'brief':'work';
    const hint=scheduleHint(text);
    $('cadence').value=hint.cadence||'daily';$('weekday').selectedIndex=hint.day;
    $('goal-time').value=hint.time;$('immediate').checked=!hint.cadence;
    $('source-list').replaceChildren();$('source-help').hidden=false;$('editor-error').textContent='';$('add-source').disabled=false;
    $('cadence').onchange();$('goal-mode').onchange();$('editor').showModal();
  }
  $('editor').onclose=()=>{
    if($('editor').open)return;
    $('source-list').replaceChildren();$('goal-text').value='';
  };
  $('make-goal').onclick=$('as-goal').onclick=$('new-goal').onclick=editGoal;
  $('send-once').onclick=async()=>{
    const text=$('goal-text').value.trim();
    if(!text){$('editor-error').textContent='Gib zuerst eine Nachricht ein.';$('goal-text').focus();return}
    if(await mutate('send',{text,tool:'auto'},dialogRev)){
      if($('text').value.trim()===text){$('text').value='';$('text').oninput()}
      $('editor').close();$('routine').close();
    }
  };
  $('save-goal').onclick=async()=>{
    const groups=Array.from($('source-list').children);
    const sources=groups.map(group=>({key:group.querySelector('select').value,target:group.querySelector('input').value.trim()}));
    const goal={text:$('goal-text').value.trim(),mode:$('goal-mode').value,cadence:$('cadence').value,
      time:intervalGoal()?'08:00':$('goal-time').value,day:$('weekday').selectedIndex,zone,now:$('immediate').checked,sources};
    const problem=(field,message)=>{
      $('editor-error').textContent=message;
      field.focus();
    };
    goal.priority=Number($('priority').value);
    goal.milestones=goal.mode==='work'?$('milestones').value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean):[];
    if(goal.milestones.length>12||goal.milestones.some(m=>m.length>240)){
      $('plan-options').open=true;return problem($('milestones'),'Maximal 12 Meilensteine mit je 240 Zeichen.');
    }
    for(const [index,src] of sources.entries())if(src.key==='team'){
      const fields=[...groups[index].querySelectorAll('.parts label')];
      const parts=fields.map(l=>({role:l.querySelector('select').value,task:l.querySelector('textarea').value.trim()})).filter(p=>p.role);
      if(!parts.length||parts.some(p=>!p.task)||new Set(parts.map(p=>p.role)).size!==parts.length)
        return problem(fields[0].querySelector('select'),'Wähle verschiedene Rollen und gib für jede einen eigenen Teilauftrag ein.');
      src.parts=parts;
    }
    if(!goal.text||goal.text.length>3000)return problem($('goal-text'),'Das Ziel braucht 1 bis 3.000 Zeichen.');
    if(!goal.time)return problem($('goal-time'),'Gib die Uhrzeit an.');
    if(goal.mode==='alert'&&!sources.length)return problem($('add-source'),'Füge eine Quelle für die Beobachtung hinzu.');
    const seen=new Set();
    for(const [index,{key,target}] of sources.entries()){
      if(seen.has(key))return problem(groups[index].querySelector('select'),'Jede Quelle lässt sich einmal pro Ziel wählen.');
      if(needTarget[key]&&!target)return problem(groups[index].querySelector('input'),'Gib das Ziel für '+labels[key]+' ein.');
      seen.add(key);
    }
    $('editor-error').textContent='';
    if(await mutate('goalCreate',{goal},dialogRev)){
      if($('text').value.trim()===goal.text){$('text').value='';$('text').oninput()}
      $('editor').close();$('routine').close();
    }
  };

  let registration,subscription,pushKey,pushActive;
  async function pushRequest(method,params){
    const res=await window.nemoFetch('/api/task-push',{method,headers:{'content-type':'application/json'},
      body:JSON.stringify({...params,channel:'agent'})});
    const result=await res.json();
    if(!res.ok)throw Error(result.error||'Mitteilungen nicht verfügbar.');
    return result;
  }
  async function inspectPush(){
    const btn=$('push'),info=$('push-info');
    btn.disabled=true;
    if(!window.PushManager||!navigator.serviceWorker||!window.Notification){
      info.textContent='Dieses Gerät unterstützt hier keine Push-Mitteilungen.';btn.hidden=true;return;
    }
    try{
      await navigator.serviceWorker.register('/sw.js');
      registration=await navigator.serviceWorker.ready;
      subscription=await registration.pushManager.getSubscription();
      const data=await pushRequest('POST',{endpoint:subscription?.endpoint||null});
      pushKey=data.publicKey;pushActive=data.active;
      info.textContent=pushActive?'Eingeschaltet':'Ausgeschaltet';
      btn.textContent=pushActive?'Ausschalten':'Einschalten';
      btn.disabled=false;
    }catch{info.textContent='Mitteilungen sind nicht verfügbar.'}
  }
  $('push').onclick=async()=>{
    $('push').disabled=true;
    try{
      if(pushActive){
        const data=await pushRequest('DELETE',{endpoint:subscription.endpoint});
        if(!data.keep)await subscription.unsubscribe();
      }else{
        const applicationServerKey=Uint8Array.from(atob(pushKey.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
        subscription=subscription||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
        await pushRequest('PUT',{...subscription.toJSON(),publicKey:pushKey});
      }
      await inspectPush();
    }catch{$('push-info').textContent='Bitte prüfe die Mitteilungsrechte deines Browsers.';$('push').disabled=false}
  };

  function showAccounts(){
    const list=$('accounts'),{id,rev,connections:c}=state;
    $('app-note').textContent='';list.replaceChildren();
    // The account list belongs to one opening of this dialog and one
    // revision. Reopening the same workspace must not revive an old popup.
    const current=box=>$('apps').open&&box.isConnected&&!window.frameElement?.hidden&&space===id&&rev===state?.rev;
    const busy=()=>{
      const buttons=[...list.querySelectorAll('button:enabled')];
      for(const b of buttons)b.disabled=true;
      return ()=>{for(const b of buttons)b.disabled=false};
    };
    for(const k of [...Object.keys(c.scopes),'slackWatch','teamsWatch']){
      const box=node('div','','goalbox'),ready=c.ready.includes(k);
      box.append(node('strong',labels[k]),node('small',details[k]));
      if(c.stored.includes(k)){
        const disconnect=button('Verbindung trennen',async()=>{
          if(!current(box)||writing)return;
          const restore=busy();
          try{await mutate('disconnect',{key:k},rev)}finally{restore()}
        });
        disconnect.disabled=!!state.job&&!state.job.tools.includes(k);box.append(disconnect);
      }else if(c.scopes[k]&&c.google&&parent!==window){
        const b=button('Google verbinden',async()=>{
          if(!current(box)||writing)return;
          const restore=busy();
          $('app-note').textContent='';
          try{
            await parent.loadGoogleLogin();
            if(!current(box))return;
            const oauth=parent.google.accounts.oauth2;
            const code=await new Promise((resolve,reject)=>{
              oauth.initCodeClient({client_id:c.google,scope:c.scopes[k],include_granted_scopes:false,ux_mode:'popup',select_account:true,
                callback:r=>r.code?resolve(r.code):reject(Error()),error_callback:reject}).requestCode();
            });
            if(current(box))await mutate('connect',{key:k,code},rev);
          }catch{
            if(current(box)){
              $('app-note').textContent='Verbindung abgebrochen oder nicht verfügbar.';
              $('app-note').scrollIntoView({block:'nearest'});
            }
          }finally{restore()}
        });
        b.disabled=!!state.job||effectiveRight(k)==='block';box.append(b);
      }else box.append(node('small',ready?'In Cloudflare eingerichtet.':parent===window?'Öffne den Agenten in der Seitenleiste.':'Noch nicht in Cloudflare eingerichtet.'));
      list.append(box);
    }
  }
  $('accounts-open').onclick=()=>{showAccounts();$('apps').showModal()};


  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  let recognition,speaking=false,readNext=null,dialogue=null;
  function silence(){
    if(recognition){const current=recognition;recognition=null;current.abort()}
    if(speaking){speaking=false;window.speechSynthesis?.cancel()}
    $('talk').textContent='Sprechen';
  }
  function speak(text,call=null){
    silence();
    const synth=window.speechSynthesis;
    const voice=synth?.getVoices().find(v=>v.localService&&v.lang.toLowerCase().startsWith('de'));
    if(!voice){stopVoice();return report(Error('Keine lokale deutsche Stimme verfügbar.'))}
    // Keep only one utterance queued. A late event after cancel must never
    // start another chunk or reopen the microphone.
    let offset=0;
    function next(){
      if(!visible()||(call&&call!==dialogue))return stopVoice();
      let part=text.slice(offset,offset+220);
      if(offset+part.length<text.length){
        const cut=Math.max(part.lastIndexOf('. '),part.lastIndexOf('? '),part.lastIndexOf('! '),part.lastIndexOf('\n'));
        const end=cut>=80?cut:part.lastIndexOf(' ');
        if(end>=40)part=part.slice(0,end+1);
        else if(/[\uD800-\uDBFF]$/.test(part))part=part.slice(0,-1);
      }
      offset+=part.length;
      const utterance=new SpeechSynthesisUtterance(part);
      utterance.voice=voice;utterance.lang=voice.lang;
      utterance.onend=()=>queueMicrotask(()=>{
        if(speaking!==utterance)return;
        if(offset<text.length)return next();
        speaking=false;$('talk').textContent='Sprechen';
        if(call&&call===dialogue)listenTurn(call);
      });
      utterance.onerror=()=>{
        if(speaking!==utterance)return;
        stopVoice();report(Error('Die lokale Stimme konnte den Text nicht vorlesen.'));
      };
      speaking=utterance;
      try{synth.speak(utterance)}catch{utterance.onerror()}
    }
    $('talk').textContent=call?'Gespräch beenden':'Vorlesen stoppen';next();
  }
  $('talk').onclick=()=>{
    if(speaking||recognition||dialogue)return stopVoice();
    if(!Speech)return report(Error('Dein Browser bietet keine Spracherkennung an. Nutze das Mikrofon deiner Tastatur.'));
    window.speechSynthesis?.getVoices();
    enable();
    $('voice').showModal();
  };
  $('listen').onclick=()=>{
    $('voice').close();silence();
    const r=recognition=new Speech(),before=$('text').value,id=space;
    r.lang='de-DE';r.continuous=false;
    r.onresult=e=>{
      if(r!==recognition||!visible()||space!==id||$('text').value!==before)return;
      const transcript=e.results[0][0].transcript;
      const draft=before+(before?' ':'')+transcript;
      if(draft.length>$('text').maxLength){
        stopVoice();return report(Error('Das Diktat war zu lang. Dein bisheriger Entwurf bleibt erhalten.'));
      }
      $('text').value=draft;
      $('text').oninput();$('text').focus();
      readNext=$('read-aloud').checked?{draft:$('text').value}:null;
    };
    r.onerror=e=>{if(r===recognition&&e.error!=='aborted')report(Error('Spracherkennung fehlgeschlagen. Prüfe die Mikrofonfreigabe.'))};
    r.onend=()=>{if(recognition===r){recognition=null;$('talk').textContent='Sprechen'}};
    try{r.start();$('talk').textContent='Aufnahme stoppen'}catch{silence();report(Error('Aufnahme nicht verfügbar.'))}
  };
  function listenTurn(call){
    if(call!==dialogue)return;
    if(!visible()||!state||state.job||writing||$('text').value.trim()||call.turns>=10||document.querySelector('dialog[open]'))return stopVoice();
    const r=recognition=new Speech();
    r.lang='de-DE';r.continuous=false;
    r.onresult=async e=>{
      if(dialogue!==call||r!==recognition)return;
      const text=e.results[0][0].transcript.trim();
      if(!text||!visible()||state?.job||$('text').value.trim()||document.querySelector('dialog[open]')||
         /^(gespräch beenden|stopp)[.!]?$/i.test(text))return stopVoice();
      recognition=null;r.abort();
      call.turns++;
      const ok=await mutate('send',{text,limit:1,project:false,tool:'none'});
      if(dialogue!==call)return;
      if(!ok||!state.job)return stopVoice();
      call.key=state.job.key;
    };
    r.onerror=r.onend=()=>{if(recognition===r)stopVoice()};
    try{r.start();$('talk').textContent='Gespräch beenden'}catch{stopVoice();report(Error('Spracherkennung nicht verfügbar.'))}
  }
  $('dialogue').onclick=()=>{
    if(!window.speechSynthesis?.getVoices().some(v=>v.localService&&v.lang.toLowerCase().startsWith('de'))){
      $('voice').close();return report(Error('Für ein Gespräch brauchst du eine lokale deutsche Stimme.'))
    }
    $('voice').close();stopVoice();dialogue={turns:0};listenTurn(dialogue);
  };
  document.addEventListener('pointerdown',e=>{
    if(dialogue&&!e.target.closest('#talk,#dialogue'))stopVoice();
  });
  document.addEventListener('keydown',()=>{if(dialogue)stopVoice()});
  function onSpeechResult(previous,data){
    const key=dialogue?.key||readNext?.job;
    if(!key){
      if(dialogue&&(recognition||speaking)&&data.job)stopVoice();
      return;
    }
    if(!visible()||previous?.id!==data.id||previous.job?.key!==key)return stopVoice();
    if(data.job){
      if(data.job.key!==key)stopVoice();
      return;
    }
    // Another tab can stop a request and finish an unrelated one between
    // polls. Only play an uninterrupted sequence of steps and a single answer.
    const last=previous.entries.at(-1)?.seq;
    const index=data.entries.findIndex(entry=>entry.seq===last);
    const item=data.entries.at(-1);
    if(index<0||index>=data.entries.length-1||item.kind!=='answer'||
       data.entries.slice(index+1,-1).some(entry=>entry.kind!=='step'))return stopVoice();
    if(dialogue)delete dialogue.key;
    readNext=null;
    speak(item.body,dialogue);
  }
  function stopVoice(){dialogue=null;readNext=null;silence()}
  document.addEventListener('visibilitychange',()=>{if(!visible())stopVoice()});
  addEventListener('pagehide',stopVoice);
  function outputControls(el,item){
    const actions=node('div','','article-tools');
    const download=button('Als Text speichern',()=>{
      const link=node('a','');link.download='Nemo-'+item.seq+'.md';
      link.href=URL.createObjectURL(new Blob([item.body],{type:'text/markdown;charset=utf-8'}));link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    });
    actions.append(download);
    if(window.speechSynthesis)actions.append(button('Vorlesen',()=>speak(item.body)));
    if(navigator.share)actions.append(button('Teilen …',async()=>{
      try{await navigator.share({text:item.body,title:'Nemo · KI-Agent'})}
      catch(e){if(e.name!=='AbortError')report(Error('Teilen ist auf diesem Gerät nicht verfügbar.'))}
    }));
    el.append(actions);
  }


  let moveSession;
  const resetPreview=()=>{
    $('move-apply').hidden=true;$('move-detail').textContent='';
    if(moveSession)moveSession.review=null;
  };
  function clearMoveData(){
    resetPreview();
    if(moveSession)moveSession.data=null;
    $('move-form').hidden=true;$('move-item').replaceChildren();$('move-time').value='';
  }
  function endMove(){
    moveSession?.controller.abort();clearMoveData();moveSession=null;$('move-load').disabled=true;
  }
  function moveAllowed(session){
    return session&&session===moveSession&&$('move').open&&session.space===space&&state&&effectiveRight('calendar')!=='block';
  }
  $('move').onclose=()=>{if(!$('move').open)endMove()};
  $('move-open').onclick=async()=>{
    endMove();
    $('move').showModal();
    const session=moveSession={controller:new AbortController(),space};
    $('move-note').textContent='Kalender wird vorbereitet …';
    try{
      if(parent===window||!parent.nemoMoveOptions)throw Error('Bitte öffne den Agenten über die Seitenleiste.');
      if(effectiveRight('calendar')==='block')throw Error('Der Kalender ist unter Freigaben gesperrt.');
      const config=await (await window.nemoFetch('/api/calendar-config')).json();
      if(!config.clientId)throw Error('Google Kalender ist noch nicht eingerichtet.');
      if(!moveAllowed(session))return;
      await parent.loadGoogleLogin();
      if(!moveAllowed(session))return;
      session.clientId=config.clientId;
      $('move-note').textContent='Die Auswahl geht direkt an Google.';$('move-load').disabled=false;
    }catch(e){if(session===moveSession)$('move-note').textContent=e.message}
  };
  $('move-load').onclick=async()=>{
    const session=moveSession;
    if(!moveAllowed(session)||$('move-load').disabled)return;
    clearMoveData();$('move-load').disabled=true;
    $('move-note').textContent='Bitte wähle dein Konto.';
    try{
      const data=await parent.nemoMoveOptions(window,session.clientId,session.controller.signal,{id:session.space,rev:state.rev});
      if(!moveAllowed(session))return;
      if(data.options.length)session.data=data;
      $('move-item').replaceChildren(...data.options.map((e,i)=>new Option(stamp(e.start)+' · '+e.title,i)));
      $('move-form').hidden=!data.options.length;
      $('move-note').textContent=data.options.length?'Zeitzone · '+zone:'Keine passenden Termine gefunden.';
    }catch(e){if(session===moveSession)$('move-note').textContent=e.message}
    finally{if(session===moveSession)$('move-load').disabled=false}
  };
  const moveStamp=new Intl.DateTimeFormat('de-DE',{year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',timeZoneName:'shortOffset'});
  $('move-item').onchange=$('move-time').oninput=()=>{
    resetPreview();$('move-note').textContent='Zeitzone · '+zone;
  };
  $('move-preview').onclick=()=>{
    resetPreview();
    if(!moveAllowed(moveSession)||!moveSession.data)return;
    const input=$('move-time'),index=$('move-item').selectedIndex,event=moveSession.data.options[index];
    const start=Date.parse(input.value);
    if(!event||!input.validity.valid||!Number.isFinite(start)||start<=Date.now()){
      $('move-note').textContent='Bitte wähle einen zukünftigen Zeitpunkt.';return;
    }
    // Date.parse shifts skipped local times forward. Never confirm that silently.
    if(start-new Date(start).getTimezoneOffset()*60000!==input.valueAsNumber){
      $('move-note').textContent='Diese Ortszeit gibt es wegen der Zeitumstellung nicht. Wähle eine andere Uhrzeit.';return;
    }
    const end=start+(event.end-event.start),overlaps=moveSession.data.conflicts(index,start,end);
    $('move-detail').textContent=[event.title,event.owner,'Bisher · '+moveStamp.format(event.start)+' – '+moveStamp.format(event.end),
      'Neu · '+moveStamp.format(start)+' – '+moveStamp.format(end)+' ('+zone+')','Google informiert · '+(event.guests.join(', ')||'keine Gäste'),
      overlaps.length?'Überschneidung mit '+overlaps.join(', '):''].filter(Boolean).join('\n');
    $('move-note').textContent='Die Prüfung berücksichtigt nur die geladenen Termine im Hauptkalender (maximal 100 in 31 Tagen).';
    moveSession.review={index,start,rev:state.rev};$('move-apply').hidden=false;
  };
  $('move-apply').onclick=async()=>{
    const session=moveSession,review=session?.review;
    if(!review||!moveAllowed(session))return;
    if(review.index!==$('move-item').selectedIndex||review.start!==Date.parse($('move-time').value)){
      resetPreview();$('move-note').textContent='Die Auswahl hat sich geändert. Bitte erneut prüfen.';return;
    }
    const data=session.data;
    clearMoveData();$('move-load').disabled=true;
    $('move-note').textContent='Google wird aktualisiert …';
    try{
      await data.apply(review.index,review.start,{id:session.space,rev:review.rev});
      if(session===moveSession)$('move-note').textContent='Google hat den neuen Termin bestätigt.';
    }catch(e){
      if(session===moveSession)$('move-note').textContent=e.name==='Error'?e.message:'Bestätigung fehlt. Prüfe den Termin in Google Kalender.';
    }finally{if(session===moveSession)$('move-load').disabled=false}
  };

