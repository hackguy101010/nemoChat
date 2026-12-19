(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
  const button=(text,action)=>{const b=el('button',text);b.onclick=action;return b};
  const announce=(message,error=false)=>{$('status').textContent=message;$('status').classList.toggle('error',error)};
  const fail=e=>announce(e?.name==='TimeoutError'?'Zeitlimit erreicht. Bitte den Stand vor einem neuen Versuch aktualisieren.':e.message||'Verbindung fehlgeschlagen.',true);
  const post=data=>parent.postMessage(data,location.origin);
  const active=f=>f.text!==f.base;
  const drafts=new Map();
  let w=fresh('personal'),version=0;
  const file=()=>w.files.get(w.path);
  function fresh(id){
    return {id,files:new Map(),path:'',goal:'',report:'',target:'',mode:'Fragen',tool:'code',answer:'',changes:[],busy:false};
  }
  function view(name){
    document.querySelector('main').dataset.view=name;
    for(const n of document.querySelectorAll('nav button'))n.setAttribute('aria-pressed',String(n.dataset.view===name));
  }
  for(const n of document.querySelectorAll('nav button'))n.onclick=()=>view(n.dataset.view);
  async function request(query,body){
    const res=await window.nemoFetch('/api/agent'+query,{cache:'no-store',signal:AbortSignal.timeout(body?.action==='coding'?165000:body?.action==='desktop'?35000:28000),
      ...(body?{method:'POST',headers:{'content-type':'application/json','x-nemo-agent':'1'},body:JSON.stringify(body)}:{})});
    const v=await res.json().catch(()=>({error:'Bitte melde dich erneut an.'}));
    if(!res.ok||v.error)throw Error(v.error||'Anfrage fehlgeschlagen.');
    return v;
  }
  const api=(d,action,options)=>request('',{id:d.id,rev:d.info.rev,action,...options});
  function permissions(){
    const s=w.info,p=s?.permissions,locked=!p||p.coding==='block';
    $('policy').textContent=locked?'Coding ist für diesen Bereich gesperrt.':s.private?'Die Modellsperre ist aktiv.':
      'Nur der Auftrag, die markierten Texte und deine Agentenregeln gehen an NVIDIA. Geheimnisse vorher entfernen. '+({ask:'',agent:'Für diesen Einsatz freigegeben.',always:'Dauerhaft freigegeben.'}[p.coding]||'');
    $('scope').hidden=locked||s.private||p.coding!=='ask';
    $('ask').disabled=w.busy||locked||s.private||!w.goal.trim();
    $('ask').textContent=w.asking?'Wird bearbeitet':'An NVIDIA senden';
    $('ask').setAttribute('aria-busy',String(!!w.asking));
    $('share').disabled=w.busy||locked||!w.target||!w.report.trim();
    $('refresh').disabled=w.busy;gitPermissions();testPermissions();
  }
  async function enter(id,task){
    if(modal.open)modal.close();
    if(testBox.open)testBox.close();
    $('linux').open=false;$('out').open=false;$('suite').value='syntax';
    $('git').open=false;$('headline').value='';$('repo').value='';$('branch').value='';
    if(drafts.get(id)?.busy){
      w=drafts.get(id);version++;$('space').disabled=false;$('path').value='';$('scope').value='once';$('search').value='';
      $('space').value=id;$('goal').value=w.goal;$('report').value=w.report;$('mode').value=w.mode;
      $('target').replaceChildren(new Option('Ziel auswählen',''),...w.info.goals.map(g=>new Option(g.title,g.id)));
      $('target').value=w.target;showGit();render();answer();permissions();announce('Auftrag läuft …');return;
    }
    const run=++version;
    const d=drafts.get(id)||fresh(id);
    drafts.set(id,d);w=d;
    $('space').disabled=true;
    $('space').replaceChildren(new Option('Wird geladen …',id));
    $('search').value='';$('scope').value='once';$('path').value='';$('original').checked=false;
    $('goal').value=d.goal;$('report').value=d.report;$('mode').value=d.mode;
    $('return').open=false;$('target').replaceChildren();
    d.info=null;
    $('repo').value=d.git?.repo||'';$('branch').value=d.git?.branch||'';showGit();
    render();answer();permissions();view(d.path||!d.goal?'editor':'agent');
    announce('Arbeitsbereich wird geladen …');
    try{
      const [list,s]=await Promise.all([request('?summary=1&projects=1'),request('?space='+encodeURIComponent(id)+'&coding=1')]);
      if(version!==run)return;
      const opts=[{id:'personal',name:'Persönlich'},...list.projects];
      if(!opts.some(v=>v.id===id)||s.id!==id)throw Error('Arbeitsbereich nicht verfügbar.');
      d.info=s;
      $('space').replaceChildren(...opts.map(v=>new Option(v.name,v.id)));
      $('space').value=id;
      $('target').replaceChildren(new Option('Ziel auswählen',''),...s.goals.map(g=>new Option(g.title,g.id)));
      if(task?.id===id&&s.goals.some(g=>g.id===task.goalId)&&typeof task.text==='string'&&task.text.length<=18000&&
          (!d.goal||d.goal===task.text||confirm('Den aktuellen Coding-Auftrag durch die Übergabe ersetzen?'))){
        d.goal=task.text;d.target=task.goalId;d.mode='Agent';d.answer='';d.changes=[];d.report='';
        $('report').value='';$('goal').value=d.goal;$('mode').value=d.mode;answer();view('agent');
        announce('Auftrag übernommen. Prüfe die Auswahl vor dem Senden.');
      }else announce('Bereit · '+$('space').selectedOptions[0].textContent);
      $('target').value=d.target;d.target=$('target').value;
      permissions();
    }catch(e){if(version===run)fail(e)}
    finally{if(version===run)$('space').disabled=false}
  }
  $('refresh').onclick=()=>enter(w.id);
  $('space').onchange=()=>enter($('space').value);
  $('menu').hidden=parent===window;
  $('menu').onclick=()=>post('coding-menu');
  $('back').onclick=()=>parent===window?location.assign('/'):post('coding-back');
  $('agent').onclick=()=>parent===window?location.assign('/agent#'+w.id):post({agentSpace:w.id});
  addEventListener('pointerdown',()=>{if(parent!==window)post('coding-touch')});
  addEventListener('beforeunload',event=>{
    if([...drafts.values()].some(d=>[...d.files.values()].some(active))){event.preventDefault();event.returnValue=true}
  });

  $('more').onclick=()=>$('more').setAttribute('aria-expanded',String($('more').getAttribute('aria-expanded')!=='true'));
  $('wrap').onclick=()=>{
    const wrap=$('work').classList.toggle('wrap');
    $('wrap').setAttribute('aria-pressed',String(wrap));
    $('code').wrap=wrap?'soft':'off';paint();
  };
  function select(path){
    w.path=path;w.tool='code';view('editor');render();
    $('tabs').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
    $('code').focus();
  }
  function add(path,text,source=null){
    if(!validPath(path)||text.length>60000||text.includes('\0'))throw Error('Bitte eine Textdatei mit gültigem Namen und höchstens 60.000 Zeichen wählen.');
    if(w.files.size>=12||w.files.has(path))throw Error('Schon geöffnet oder Dateilimit erreicht. '+path);
    const eol=text.includes('\r\n')?'\r\n':'\n';
    const value=text.replace(/\r\n?/g,'\n');
    w.files.set(path,{path,base:value,text:value,eol,source,selected:false});
    select(path);
  }
  const validPath=/* CODING PATH */ null;
  $('new').onclick=()=>{view('files');$('path').focus()};
  $('path').onkeydown=e=>{if(e.key==='Enter')$('create').click()};
  $('create').onclick=()=>{
    try{add($('path').value.trim()||'index.html','');$('path').value='';announce('Neue Datei · '+w.path)}
    catch(e){fail(e)}
  };
  $('open').onclick=$('start').onclick=()=>$('upload').click();
  $('upload').onchange=async()=>{
    const d=w,files=[...$('upload').files];$('upload').value='';
    try{
      for(const f of files){
        if(f.size>240000)throw Error('Datei ist zu groß. '+f.name);
        const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await f.arrayBuffer());
        if(w!==d)return;
        add(f.name,text);
      }
    }catch(e){if(w===d)fail(e)}
  };
  $('save').onclick=()=>{
    const f=file(),a=el('a','');a.download=f.path.split('/').pop();
    a.href=URL.createObjectURL(new Blob([f.text.replace(/\n/g,f.eol)],{type:'text/plain;charset=utf-8'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  };
  $('close').onclick=()=>{
    if(active(file())&&!confirm('Ungespeicherte Änderungen an '+w.path+' verwerfen?'))return;
    w.git?.picks.delete(file());w.files.delete(w.path);w.path=w.files.keys().next().value||'';w.tool='code';render();
  };
  $('reset').onclick=()=>{
    if(active(file())&&confirm('Alle Änderungen an '+w.path+' verwerfen?')){
      file().text=file().base;render();
    }
  };
  function search(){
    const q=$('search').value.toLowerCase(),hits=$('hits');hits.replaceChildren();
    if(!q)return;
    for(const f of w.files.values()){
      let offset=0;
      for(const [i,line] of f.text.split('\n').entries()){
        const col=line.toLowerCase().indexOf(q);
        if(col>=0){
          const start=offset+col;
          hits.append(button(f.path+' · '+(i+1)+' · '+line.slice(0,55),()=>{
            select(f.path);$('code').setSelectionRange(start,start+q.length);
            $('code').scrollTop=Math.max(0,i*parseFloat(getComputedStyle($('code')).lineHeight)-60);
          }));
          if(hits.children.length===40)return;
        }
        offset+=line.length+1;
      }
    }
    if(!hits.children.length)hits.textContent='Keine Treffer';
  }
  $('search').oninput=search;
  function paint(){
    const f=file(),p=$('paint'),text=f.text;
    const tokens=/(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')|(\b(?:export|import|from|const|let|async|await|function|return|var|true|false|null|class|if|else|for|of|in|new|def|try|catch|except|while|throw|break)\b|<\/?[\w-]+)/g;
    const fragment=document.createDocumentFragment();
    let last=0,count=0;
    for(const m of text.matchAll(tokens)){
      if(++count>2500)break;
      fragment.append(text.slice(last,m.index),el('span',m[0],m[1]?'comment':m[2]?'str':'kw'));
      last=m.index+m[0].length;
    }
    fragment.append(text.slice(last)+'\n');p.replaceChildren(fragment);
    p.style.width=$('code').clientWidth+'px';p.style.height=$('code').clientHeight+'px';
    $('code').onscroll();
    let info=text.split('\n').length+' Zeilen · '+text.length.toLocaleString('de-DE')+' Zeichen';
    if(/\.json$/i.test(f.path)){
      try{JSON.parse(text.replace(/^\uFEFF/,''));info+=' · JSON gültig'}catch{info+=' · JSON ungültig'}
    }
    $('meta').textContent=f.path+' · '+info;
    $('reset').disabled=!active(f);
  }
  $('code').onscroll=()=>{$('paint').scrollTop=$('code').scrollTop;$('paint').scrollLeft=$('code').scrollLeft};
  new ResizeObserver(()=>{if(file()&&!$('code').hidden)paint()}).observe($('code'));
  $('code').oninput=()=>{
    const f=file(),changed=active(f);f.text=$('code').value;paint();
    if(changed!==active(f))list();
    else testResult();
    search();
  };
  function formatJSON(raw){
    // Validate, then change whitespace only. Re-serializing parsed objects
    // would round large integers, reorder keys and drop duplicate properties.
    const bom=raw.startsWith('\uFEFF')?'\uFEFF':'';
    const value=raw.slice(bom.length);
    JSON.parse(value);
    const tokens=value.match(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/g);
    let out=bom,depth=0;
    for(let i=0;i<tokens.length;i++){
      const token=tokens[i],next=tokens[i+1];
      if(token==='{'||token==='['){
        if(next==='}'||next===']'){out+=token+next;i++}
        else out+=token+'\n'+'  '.repeat(++depth);
      }else if(token==='}'||token===']')out+='\n'+'  '.repeat(--depth)+token;
      else if(token===',')out+=',\n'+'  '.repeat(depth);
      else out+=token===':'?': ':token;
      if(out.length>=60000)break;
    }
    return out+'\n';
  }
  $('format').onclick=()=>{
    try{
      const text=formatJSON(file().text);
      if(text.length>60000)return announce('Formatiertes JSON wäre zu groß.',true);
      file().text=text;render();
    }
    catch{announce('JSON vor dem Formatieren korrigieren.',true)}
  };
  $('complete').onclick=()=>{
    const c=$('code'),start=c.selectionStart,part=c.value.slice(0,start).match(/[A-Za-z_$][\w$]*$/)?.[0];
    const word=part&&[...w.files.values()].flatMap(f=>f.text.match(/[A-Za-z_$][\w$]*/g)||[]).find(t=>t!==part&&t.startsWith(part));
    c.focus();
    if(!word)return announce('Keine passende Ergänzung in den offenen Dateien.');
    if(c.value.length+word.length-part.length>60000)return;
    c.setRangeText(word.slice(part.length),start,c.selectionEnd,'end');c.oninput();
  };
  $('code').onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.code==='Space'){e.preventDefault();$('complete').click()}};
  function list(){
    for(const id of ['tabs','files','context'])$(id).replaceChildren();
    for(const f of w.files.values()){
      for(const id of ['files','tabs']){
        const b=button((active(f)?'● ':'')+f.path,()=>select(f.path));
        b.setAttribute('aria-pressed',String(f===file()));b.title=f.path;$(id).append(b);
      }
      const label=el('label',''),box=el('input','');box.type='checkbox';box.checked=f.selected;
      box.onchange=()=>{f.selected=box.checked};label.append(box,' '+f.path);$('context').append(label);
    }
    gitTargets();testFiles();
    if(!w.files.size)$('context').textContent='Keine Dateien ausgewählt';
  }

  // Reveal directional overrides and invisible formatting characters in
  // review views without modifying the actual file or the signed proposal.
  const reviewText=text=>text.replace(/[\u061c\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
    ch=>'⟦U+'+ch.charCodeAt(0).toString(16).toUpperCase().padStart(4,'0')+'⟧');
  function difference(box,base,text){
    box.replaceChildren();
    if(base===text){box.textContent='Keine Änderungen';return}
    const a=base.split('\n'),b=text.split('\n');
    let start=0,end=0;
    while(start<a.length&&a[start]===b[start])start++;
    while(end<Math.min(a.length,b.length)-start&&a.at(-1-end)===b.at(-1-end))end++;
    box.append('Ab Zeile '+(start+1)+'\n');
    for(const [lines,prefix,cls] of [[a,'− ','remove'],[b,'+ ','add']]){
      const part=lines.slice(start,lines.length-end);
      if(part.length)box.append(el('span',prefix+reviewText(part.join('\n'+prefix))+'\n',cls));
    }
  }
  function preview(){
    const frame=$('preview'),before=$('original').checked,read=f=>before?f.base:f.text;
    const template=document.createElement('template');
    template.innerHTML=read(file());
    // Rebuild an inert subset. Never attach the imported tree to the page.
    const allowed=new Set('article aside header footer main section nav h1 h2 h3 h4 h5 h6 div span p ul ol li dl dt dd figure figcaption pre code blockquote small strong em b i u s hr br a table thead tbody tr th td label input button select option textarea form details summary progress'.split(' '));
    const safe=document.createElement('div'),css=[];
    let left=4000;
    function copy(from,to,depth){
      if(depth>32)return;
      for(const node of from.childNodes){
        if(--left<0)return;
        if(node.nodeType===3){to.append(node.data);continue}
        const tag=node.localName;
        if(tag==='style'){css.push(node.textContent);continue}
        if(!allowed.has(tag))continue;
        const clean=document.createElement(tag);
        for(const k of ['class','id','style','title','placeholder','value','type','role','open','checked','disabled']){
          if(node.hasAttribute(k)&&!(tag==='input'&&k==='type'))clean.setAttribute(k,node.getAttribute(k));
        }
        if(tag==='input'&&['checkbox','radio','range'].includes(node.type))clean.type=node.type;
        copy(node,clean,depth+1);to.append(clean);
      }
    }
    copy(template.content,safe,0);
    for(const f of w.files.values())if(/\.css$/i.test(f.path))css.push(read(f));
    frame.style.width=$('width').value;
    frame.srcdoc='<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'">'+
      '<style>html{color-scheme:'+($('dark').checked?'dark':'light')+'}body{background:Canvas;color:CanvasText}\n'+css.join('\n').replaceAll('<','\\3c ')+'</style><body>'+safe.innerHTML;
  }
  for(const id of ['width','dark','original'])$(id).onchange=preview;
  function render(){
    $('more').setAttribute('aria-expanded','false');
    list();search();
    const f=file(),html=/\.html?$/i.test(w.path);
    if(w.tool==='preview'&&!html)w.tool='code';
    for(const b of document.querySelectorAll('[data-tool]')){
      b.setAttribute('aria-pressed',String(b.dataset.tool===w.tool));
      if(b.dataset.tool==='preview')b.hidden=!html;
    }
    for(const id of ['actions','tabs'])$(id).hidden=!f;
    $('empty').hidden=!!f;
    for(const id of ['code','diff','preview'])$(id).hidden=!f||w.tool!==id;
    $('paint').hidden=$('complete').hidden=$('wrap').hidden=$('code').hidden;
    $('format').hidden=$('code').hidden||!/\.json$/i.test(w.path);
    $('sizes').hidden=$('preview').hidden;
    if($('preview').hidden)$('preview').removeAttribute('srcdoc');
    if(!f){$('meta').textContent='Lokal im Browser';$('code').value='';$('paint').replaceChildren();$('diff').replaceChildren();return}
    if($('code').value!==f.text)$('code').value=f.text;
    $('diff').replaceChildren();paint();
    if(w.tool==='diff')difference($('diff'),f.base,f.text);
    else if(w.tool==='preview')preview();
  }
  for(const b of document.querySelectorAll('[data-tool]'))b.onclick=()=>{w.tool=b.dataset.tool;render()};
  function answer(){
    $('answer').textContent=w.answer;
    $('patches').replaceChildren();
    for(const change of w.changes){
      const {path,base,next,source}=change;
      const diff=el('pre','','patch');difference(diff,base,next);
      const accept=button('Übernehmen',()=>{
        const f=w.files.get(path);
        if(f!==source||f.text!==base)return announce('Datei inzwischen geändert. Bitte erneut prüfen.',true);
        f.text=next;w.changes=w.changes.filter(x=>x!==change);answer();select(path);
        announce('Lokal übernommen · '+path);
      });
      const reject=button('Verwerfen',()=>{w.changes=w.changes.filter(x=>x!==change);answer()});
      const actions=el('div','','row');actions.append(accept,reject);
      $('patches').append(el('strong',path),diff,actions);
    }
  }
  $('mode').onchange=()=>{w.mode=$('mode').value};
  $('goal').oninput=()=>{w.goal=$('goal').value;permissions()};
  $('report').oninput=()=>{w.report=$('report').value;permissions()};
  $('target').onchange=()=>{w.target=$('target').value;permissions()};
  async function run(action){
    const d=w;
    if(!d.info||d.busy)return;
    d.busy=true;permissions();
    try{await action(d)}
    catch(e){if(w===d)fail(e)}
    finally{d.busy=false;d.asking=false;if(w===d)permissions()}
  }
  $('ask').onclick=()=>run(async d=>{
    if(d.changes.length&&!confirm('Offene Vorschläge durch die nächste Antwort ersetzen?'))return;
    const files=[...d.files.values()].filter(f=>f.selected).map(({path,text})=>({path,text}));
    const sources=new Map(d.files);
    const payload={goal:d.goal,mode:d.mode,files,confirmed:true,scope:'once'};
    if(files.reduce((n,f)=>n+f.text.length,0)>48000||new TextEncoder().encode(JSON.stringify(payload)).length>98000)
      throw Error('Auswahl zu groß. Maximal 48.000 Zeichen in den Dateien.');
    const scope=$('scope').value;
    d.asking=true;permissions();announce('Ich bearbeite den Auftrag …');
    if(d.info.permissions.coding==='ask'&&scope!=='once'){
      const grant=await api(d,'codeGrant',{scope,confirmed:true});
      if(w!==d||!d.info)return;
      d.info.rev=grant.rev;d.info.permissions.coding=scope;
    }
    const result=await api(d,'coding',payload);
    d.answer=result.model+' · '+result.text+(result.skipped?'\nÜbersprungene Änderungen wegen unklarer Zuordnung oder ungültiger Daten · '+result.skipped:'');
    d.changes=result.changes.map(({path,before,after})=>{
      const base=files.find(f=>f.path===path).text;
      return {path,base,next:base.replace(before,()=>after),source:sources.get(path)};
    });
    if(w===d){answer();announce(d.changes.length?'Prüfe die Änderungen vor der Übernahme.':'Antwort verfügbar.')}
  });
  $('share').onclick=()=>run(async d=>{
    const goalId=d.target,text=d.report;
    const result=await api(d,'codeReport',{goalId,text,confirmed:true});
    d.info.rev=result.rev;
    if(d.report===text)d.report='';
    if(w===d){$('report').value=d.report;announce('Bericht im KI-Agenten gespeichert.')}
  });
  const testBox=$('test-box');
  function testPermissions(){
    const available=w.info?.desktopReady||w.info?.desktopSsh,locked=w.info?.permissions.computer==='block';
    const target=$('test-target');
    target.hidden=!(w.info?.desktopReady&&w.info?.desktopSsh);
    target.disabled=w.busy;
    // Loading a workspace must not preselect SSH when both targets are online.
    target.value=target.hidden?(w.info?.desktopSsh?'ssh':'server'):(w.testTarget||'server');
    $('linux-policy').textContent=!available?'Kein Linux-Dienst eingerichtet.':locked?'Der Cloud-Computer ist in diesem Bereich gesperrt.':
      target.value==='ssh'?'SSH-Rechner · isolierter Test mit bis zu 8 Dateien und 48 kB.':
      'Separate Auswahl für Linux · bis zu 8 Dateien und 48 kB. Die Modellauswahl bleibt unabhängig.';
    $('review-test').disabled=w.busy||!available||locked||![...w.files.values()].some(f=>f.test);
    $('suite-help').textContent=({syntax:'Syntax von JavaScript, Python und JSON prüfen. Kein Testcode wird ausgeführt.',
      node:'Führt ausgewählte *.test.js, *.test.mjs und *.test.cjs mit node --test aus.',
      python:'Führt unittest mit test*.py im Stammverzeichnis aus. Wähle benötigte Module mit aus.'})[$('suite').value];
  }
  function testFiles(){
    const box=$('test-files');box.replaceChildren();
    for(const f of w.files.values()){
      if(!/\.(?:js|mjs|cjs|py|json)$/.test(f.path))continue;
      const label=el('label',''),check=el('input','');check.type='checkbox';check.checked=!!f.test;
      check.onchange=()=>{f.test=check.checked;testPermissions()};
      label.append(check,' '+f.path);box.append(label);
    }
    if(!box.children.length)box.textContent='Öffne eine JS-, Python- oder JSON-Datei.';
    testPermissions();testResult();
  }
  function testResult(){
    const t=w.lastTest;
    $('out').hidden=!t;$('include-test').hidden=!t;
    if(!t){$('log').textContent='';return}
    const current=t.files.every(f=>w.files.get(f.path)?.text===f.text);
    $('include-test').disabled=!current;
    $('out').classList.toggle('passed',t.ok&&current);
    $('out-title').textContent=t.label+' · '+(t.ok?'Bestanden':'Fehlgeschlagen')+(current?'':' · Dateien inzwischen geändert');
    $('log').textContent=t.files.map(f=>f.path).join(', ')+'\n'+t.output;
  }
  $('include-test').onclick=()=>{
    const t=w.lastTest;
    if(!t||!t.files.every(f=>w.files.get(f.path)?.text===f.text))return;
    insertReport($('out-title').textContent+'\n'+$('log').textContent);
  };
  $('suite').onchange=testPermissions;
  $('test-target').onchange=()=>{w.testTarget=$('test-target').value;testPermissions()};
  $('cancel-test').onclick=()=>testBox.close();
  $('review-test').onclick=()=>{
    const d=w,mode=$('suite').value,label=$('suite').selectedOptions[0].textContent;
    const files=[...d.files.values()].filter(f=>f.test).map(({path,text})=>({path,text}));
    if(files.length>8||files.reduce((n,f)=>n+new TextEncoder().encode(f.text).length,0)>48000)
      return announce('Wähle maximal acht Dateien mit zusammen 48 kB.',true);
    if(files.some(f=>!(/^(?:[a-zA-Z0-9_][a-zA-Z0-9_-]{0,40}\/){0,5}[a-zA-Z0-9_][a-zA-Z0-9._-]{0,70}\.(?:js|mjs|cjs|py|json)$/.test(f.path))||f.path.length>160))
      return announce('Die Testauswahl enthält einen nicht unterstützten Pfad.',true);
    if(mode==='node'&&!files.some(f=>/\.test\.(?:js|mjs|cjs)$/.test(f.path))||
       mode==='python'&&!files.some(f=>/^test\w*\.py$/.test(f.path)))return announce($('suite-help').textContent,true);
    const ssh=$('test-target').value==='ssh'?d.info?.desktopSsh:undefined;
    if(!ssh&&!d.info?.desktopReady)return announce('Bitte Testrechner aktualisieren.',true);
    $('test-preview').replaceChildren();$('test-type').textContent=(ssh?'SSH-Rechner · ':'Linux-Dienst · ')+label+' · '+$('suite-help').textContent;
    for(const f of files){
      const box=el('details','');box.append(el('summary',f.path),el('pre',reviewText(f.text),'patch'));$('test-preview').append(box);
    }
    $('run-test').onclick=()=>{
      testBox.close();
      if(d!==w||!files.every(f=>w.files.get(f.path)?.text===f.text&&w.files.get(f.path)?.test))return;
      run(async d=>{
        announce('Linux-Test läuft …');
        try{
          const r=await api(d,'desktop',{op:'check',scope:'once',confirmed:true,ssh,value:{mode,files}});
          d.info.rev=r.rev;d.lastTest={label:(ssh?'SSH-Rechner · ':'Linux-Dienst · ')+label,files,ok:r.ok,output:r.output};
          if(w===d){
            view('editor');testResult();$('out').open=true;
            announce('Testausgabe verfügbar. Prüfe die Ergebnisse vor der Weitergabe.');
          }
        }catch(e){throw Error(e.message+' Bitte vor dem nächsten Versuch aktualisieren.')}
      });
    };
    testBox.showModal();
  };
  testBox.onclose=()=>{$('test-preview').replaceChildren();$('run-test').onclick=null};
  function showBuild(){
    const build=w.build;
    $('build').hidden=!build;
    $('build-title').textContent=build?build.repo+' · '+build.head.slice(0,10):'';
    $('build-log').textContent=build?.log||'';
    const p=w.info?.permissions;
    const locked=!p||p.github==='block'||p.repoWatch==='block';
    $('check-build').disabled=w.busy||locked;
    $('build-policy').textContent=locked?'Prüfe die Freigaben für GitHub und GitHub-Builds.':
      'Nur öffentlich. Dieser Abruf übermittelt Repository und Commit an GitHub. Kein Kontozugriff.';
    $('include-build').hidden=!build?.log;
  }
  $('check-build').onclick=()=>run(async d=>{
    const b=d.build;
    if(!b)return;
    const {repo,head}=b;
    announce('Prüfe öffentliche Checks für '+head.slice(0,10)+' …');
    const data=await api(d,'codeBuild',{repo,head,scope:'once',confirmed:true});
    if(data.repo!==repo||data.head!==head||b!==d.build)throw Error('Stand geändert. Bitte erneut prüfen.');
    const labels={completed:'Abgeschlossen',success:'Erfolgreich',failure:'Fehlgeschlagen',cancelled:'Abgebrochen',
      queued:'Eingereiht',in_progress:'Läuft',timed_out:'Zeitlimit erreicht',skipped:'Übersprungen',action_required:'Eingriff erforderlich'};
    const rows=data.checks.map(c=>[c.name+' · '+(Object.hasOwn(labels,c.conclusion||c.status)?labels[c.conclusion||c.status]:c.conclusion||c.status),
      ...(c.errors||[]).map(e=>'  '+e.path+' ('+e.line+') · '+e.description)].join('\n'));
    b.log=[new Date().toLocaleString('de-DE'),...(!data.available?['Keine öffentlichen Checks abrufbar.']:
      rows.length?rows:['Noch keine Checks gemeldet. Später erneut prüfen.'])].join('\n');
    if(w===d){showBuild();announce('Stand der GitHub-Checks aktualisiert.')}
  });
  $('include-build').onclick=()=>{
    if(!w.build?.log)return;
    const b=w.build;
    insertReport(b.repo+' · '+b.head+'\n'+b.log);
  };
  function insertReport(full){
    if(w.report&&!confirm('Den Berichtsentwurf durch diese Ausgabe ersetzen?'))return;
    const truncated=full.length>2400;
    w.report=truncated?full.slice(0,2360)+'\n… Ausgabe gekürzt':full;
    $('report').value=w.report;$('report').focus();permissions();
    announce(truncated?'Auszug übernommen. Vor der Weitergabe prüfen.':'Entwurf übernommen. Vor der Weitergabe prüfen.');
  }
  function gitPermissions(){
    showBuild();
    const locked=!w.info||w.info.permissions.github==='block';
    $('git-policy').textContent=locked?'GitHub in diesem Bereich gesperrt.':
      w.info.permissions.github==='ask'?'Jeder Klick erlaubt nur den betreffenden Zugriff.':'Lesen für diesen Bereich freigegeben.';
    $('git-open').disabled=locked||w.busy;
    $('review').disabled=locked||w.busy||!w.git;
    for(const n of $('git-tree').querySelectorAll('button'))n.disabled=locked||w.busy;
  }
  const git=(d,options)=>api(d,'codeGit',{git:options,scope:'once',confirmed:true});
  const gitText=f=>f.text.replace(/\n/g,f.eol);
  function gitTargets(){
    const g=w.git,box=$('git-files');box.replaceChildren();
    if(!g)return;
    for(const f of w.files.values()){
      if(f.source&&(!active(f)||f.source.repo!==g.repo||f.source.branch!==g.branch||f.source.commit!==g.commit))continue;
      const label=el('label',''),check=el('input','');
      check.type='checkbox';check.checked=g.picks.has(f);check.onchange=()=>{if(check.checked)g.picks.add(f);else g.picks.delete(f)};
      label.append(check,(f.source?' Ändern · ':' Neu · ')+f.path);box.append(label);
    }
    if(!box.children.length)box.textContent='Öffne eine Datei und bearbeite sie.';
  }
  function showGit(){
    const g=w.git,box=$('git-tree');box.replaceChildren();
    $('git-head').textContent=g?g.repo+' · '+g.branch+' · '+g.commit.slice(0,8)+' · '+g.title:'';
    gitTargets();
    if(!g)return;
    const folder=g.stack.at(-1);
    if(g.stack.length>1)box.append(button('↑ '+folder.prefix,()=>{g.stack.pop();showGit()}));
    for(const item of folder.entries.slice(0,400)){
      const path=folder.prefix+item.name;
      if(item.kind==='link'||!validPath(path))continue;
      box.append(button((item.kind==='tree'?'▸ ':'')+item.name,()=>run(async d=>{
        if(w!==d||d.git!==g)return;
        if(item.kind==='file'&&d.files.has(path)){
          const f=d.files.get(path);
          if(f.source?.repo!==g.repo||f.source.branch!==g.branch||f.source.commit!==g.commit)
            throw Error('Gleichnamige Datei aus einem anderen Stand geöffnet. Sichere und schließe sie zuerst.');
          select(path);return;
        }
        if(item.kind==='file'&&item.size>240000)throw Error('Diese Datei ist zu groß.');
        const part=await git(d,{action:item.kind,repo:g.repo,oid:item.oid});
        if(w!==d||d.git!==g)return;
        if(item.kind==='tree'){
          g.stack.push({...part,prefix:path+'/'});showGit();
        }else{
          if(/\r(?!\n)/.test(part.text)||part.text.includes('\r\n')&&/(^|[^\r])\n/.test(part.text))
            throw Error('Gemischte Zeilenenden. Datei zum Schutz des Originals ausgelassen.');
          add(path,part.text,{repo:g.repo,branch:g.branch,commit:g.commit});
        }
      })));
    }
    if(folder.truncated||folder.entries.length>400)box.append(el('small','Verzeichnis nur teilweise angezeigt.'));
    gitPermissions();
  }
  $('git-open').onclick=()=>run(async d=>{
    const repo=$('repo').value.trim(),branch=$('branch').value.trim();
    const data=await git(d,{action:'open',repo,branch});
    if(w!==d)return;
    d.build={repo,head:data.commit};
    d.git={repo,branch:data.ref,commit:data.commit,title:data.title,stack:[{...data,prefix:''}],picks:new Set()};
    $('branch').value=data.ref;showGit();
    announce('Geöffnet · '+repo+' / '+data.ref);
  });
  const modal=$('commit-box');
  $('cancel-commit').onclick=()=>modal.close();
  modal.onclose=()=>{$('commit-diff').replaceChildren();$('commit').onclick=null};
  $('review').onclick=()=>run(async d=>{
    const g=d.git;
    const chosen=[...d.files.values()].filter(f=>g.picks.has(f)&&(!f.source||active(f)));
    if(!chosen.length||chosen.length>6)throw Error('Bitte eine bis sechs geänderte oder neue Dateien auswählen.');
    const headline=$('headline').value.trim();
    if(!headline)throw Error('Bitte einen Commit-Titel angeben.');
    const files=chosen.map(f=>({path:f.path,operation:f.source?'edit':'create',text:gitText(f)}));
    if(new TextEncoder().encode(JSON.stringify(files)).length>94000)throw Error('Bitte die Auswahl für den Commit verkleinern.');
    const {proposal,reviews}=await git(d,{action:'review',repo:g.repo,branch:g.branch,commit:g.commit,files,headline});
    if(w!==d||g!==w.git)return;
    const valid=()=>w===d&&w.git===g&&chosen.every((f,i)=>d.files.get(f.path)===f&&gitText(f)===files[i].text&&g.picks.has(f));
    if(!valid())throw Error('Dateien geändert. Erstelle die Vorschau erneut.');
    $('commit-where').textContent=g.repo+' / '+g.branch+' · '+g.commit.slice(0,10)+' · '+proposal.headline;
    $('commit-diff').replaceChildren();
    reviews.forEach(({hunks},i)=>{
      const item=proposal.files[i];
      $('commit-diff').append(el('h3',(item.operation==='edit'?'Ändern · ':'Erstellen · ')+item.path));
      const pre=el('pre','','patch');
      for(const h of hunks){
        pre.append('@@ '+h.oldStart+' → '+h.newStart+' @@\n');
        for(const line of h.lines)pre.append(el('span',reviewText(line)+'\n',line.startsWith('+')?'add':line.startsWith('-')?'remove':''));
      }
      $('commit-diff').append(pre);
    });
    $('commit-error').textContent='';$('commit').disabled=false;$('cancel-commit').disabled=false;
    modal.oncancel=e=>{if($('cancel-commit').disabled)e.preventDefault()};
    $('commit').onclick=()=>run(async d=>{
      if(!valid())return modal.close();
      $('commit').disabled=true;$('cancel-commit').disabled=true;
      try{
        const {oid}=await git(d,{...proposal,action:'commit',confirmed:true});
        chosen.forEach((f,i)=>{
          f.base=files[i].text.replace(/\r\n/g,'\n');f.source={repo:g.repo,branch:g.branch,commit:oid};
        });
        // Unselected files in the exact same snapshot were untouched by this mutation.
        for(const f of d.files.values()){
          if(f.source?.repo===g.repo&&f.source.branch===g.branch&&f.source.commit===g.commit)f.source.commit=oid;
        }
        d.git=null;d.build={repo:g.repo,head:oid};
        if(w===d){
          modal.close();$('headline').value='';showGit();render();
          announce('Veröffentlicht · '+oid.slice(0,10)+' · Repository für den neuen Stand erneut öffnen.');
        }
      }catch(e){if(w===d)$('commit-error').textContent=e.message+' Prüfe vor einem neuen Versuch den Stand auf GitHub.'}
      finally{$('cancel-commit').disabled=false}
    });
    modal.showModal();
  });
  function launch(){
    const [id,key]=location.hash.slice(1).split('/');
    let task;
    if(key&&/^[a-f\d-]{36}$/.test(key)){
      try{const item='nc.code.'+key;task=JSON.parse(sessionStorage.getItem(item));sessionStorage.removeItem(item)}catch{}
      history.replaceState(null,'',location.pathname+'#'+id);
    }
    enter(id||'personal',task);
  }
  if(parent===window)launch();
  else{
    addEventListener('message',e=>{
      if(e.origin===location.origin&&e.source===parent&&typeof e.data?.codingSpace==='string')enter(e.data.codingSpace,e.data.task);
    });
    post('coding-ready');
  }
})();
