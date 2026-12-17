  let controlRev;
  function renderOverview(){
    const {goals,job,control:p,usage:u}=state;
    const active=goals.filter(g=>g.status==='active');
    const due=[state.nextCheck,...active.map(g=>g.next)].filter(Boolean).sort((a,b)=>a-b)[0];
    const waiting=goals.filter(g=>['question','error','permission'].includes(g.status));
    $('scope-name').textContent=[$('space').selectedOptions[0]?.textContent,p?.private?'Modellsperre':'Stufe '+(p?.level??3)].join(' · ');
    const metrics=$('metrics');metrics.replaceChildren();
    for(const [label,value] of [
      ['Aktive Ziele',active.length],['Abgeschlossen',goals.filter(g=>g.status==='done').length],
      ['Handlungsbedarf',waiting.length+Number(!!(job?.pending||job?.live||state.suggestion))],
      ['Anfragen heute · UTC',(u?.calls??0)+(p?.calls?' / '+p.calls:'')]
    ]){
      const card=node('div','');
      card.append(node('strong',value),node('small',label));metrics.append(card);
    }
    $('summary-state').textContent=$('status').textContent;
    $('summary-next').textContent=[due?'Nächster Termin · '+stamp(due):'Kein weiterer Termin',
      state.price?'Reserviert · '+u.cents+(p.cents?' / '+p.cents:'')+' Cent':'',job?'Steuerung nach Abschluss oder Stopp änderbar.':''].filter(Boolean).join(' · ');
    $('open-control').disabled=!!job||!p;
    $('review-request').hidden=!(job?.pending||job?.live||state.suggestion);
    $('summary-goals').replaceChildren(...[...waiting,...active,...goals.filter(g=>g.status==='done')].map(g=>
      button(goalStates[g.status]+' · '+(g.question||g.text).slice(0,120),()=>$('summary').querySelector('[data-jump="goals"]').click())));
    $('recent-events').replaceChildren(...entries.slice(-3).reverse().map(e=>
      node('small',stamp(e.created)+' · '+e.body.slice(0,125)+(e.body.length>125?'…':''))));
    if(!entries.length)$('recent-events').textContent='Noch keine Einträge.';
  }
  $('overview').onclick=()=>{renderOverview();$('summary').showModal();$('summary').scrollTop=0};
  for(const jump of document.querySelectorAll('[data-jump]'))jump.onclick=()=>{$('summary').close();$(jump.dataset.jump).click()};
  $('review-request').onclick=()=>{
    $('summary').close();
    const target=$(state.job?.pending?'permission':state.suggestion?'proposal':'job');
    target.scrollIntoView({block:'center'});target.querySelector('button')?.focus();
  };
  function levelHelp(){
    $('level-note').textContent=[
      'Nur manuelle Aufträge. Zeitpläne werden pausiert und Prüfungen deaktiviert.',
      'Hintergrundprüfungen dürfen Vorschläge machen. Zeitpläne werden pausiert.',
      'Zeitpläne liefern Entwürfe in einem Schritt. Manuelle Aufträge bleiben möglich.',
      'Vereinbarte Ziele laufen mit den freigegebenen Quellen und Schritten.',
      'Bei einer neuen Empfehlung aus einer automatischen Prüfung erstellt Nemo für die angegebene Zuständigkeit höchstens einen zusätzlichen Textentwurf pro UTC-Tag. Dabei ruft er keine Werkzeuge auf.'
    ][$('ctl-level').value];
    $('ctl-mission').required=$('ctl-level').value==='4';
    $('quiet-fields').hidden=!$('ctl-quiet').checked;
  }
  $('ctl-level').onchange=$('ctl-quiet').onchange=levelHelp;
  $('open-control').onclick=()=>{
    controlRev=state.rev;
    const p=state.control;
    for(const key of Object.keys(p)){
      const el=$('ctl-'+key);
      if(el.type==='checkbox')el.checked=p[key];else el.value=p[key];
    }
    $('ctl-cents').disabled=!state.price&&!p.cents;
    $('price-note').textContent='0 bedeutet unbegrenzt. Auch Fehlversuche, Ersatzmodelle und Teilaufträge zählen. '+
      (state.price?'Je Anfrage werden '+state.price+' Cent reserviert. Keine Abrechnung externer Dienste.':'Für ein Kostenlimit fehlt die Preisobergrenze auf dem Server.');
    levelHelp();$('control').querySelector('.error').textContent='';
    $('summary').close();$('control').showModal();$('control').scrollTop=0;
  };
  $('save-control').onclick=async()=>{
    const control={};
    for(const key of Object.keys(state.control)){
      const el=$('ctl-'+key);
      if(!el.reportValidity())return;
      control[key]=el.type==='checkbox'?el.checked:['calls','level','gap','cents'].includes(key)?Number(el.value):el.value;
    }
    if(await mutate('control',{control},controlRev))$('control').close();
  };
