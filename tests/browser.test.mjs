import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildSync} from 'esbuild';
import {chromium} from 'playwright';

let browser, worker;
const base='https://nemo.test';
const places=[
  {title:'Semperoper Dresden',lat:51.0545,lon:13.7352,url:'https://www.openstreetmap.org/node/1'},
  {title:'Frauenkirche Dresden',lat:51.0519,lon:13.7415,url:'https://www.openstreetmap.org/node/2'}
];

before(async()=>{
  // Exercise the real asset build and Wrangler text imports, without a deployment or credentials.
  const dir=mkdtempSync(join(tmpdir(),'nemo-test-'));
  try{
    execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','deploy','--dry-run','--outdir',dir],{
      env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_HIDE_BANNER:'true'}
    });
    const output=join(dir,'local.mjs');
    buildSync({stdin:{contents:readFileSync(join(dir,'worker.js'),'utf8'),loader:'js',resolveDir:dir},
      bundle:true,format:'esm',outfile:output,loader:{'.html':'text','.js':'text'}});
    worker=(await import(pathToFileURL(output))).default;
  }finally{rmSync(dir,{recursive:true,force:true})}
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
});

after(async()=>browser?.close());

async function openChat(t,mobile=false,reply){
  const page=await browser.newPage({serviceWorkers:'block',viewport:mobile?{width:390,height:800}:{width:1280,height:800},
    hasTouch:mobile,isMobile:mobile,locale:'de-DE'});
  const errors=[],queries=[],requests=[];
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>errors.push(e.message));
  t.after(async()=>{await page.close();assert.deepEqual(errors,[])});
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin==='https://tile.openstreetmap.org'){
      return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><path fill="#e1ebe6" d="M0 0h256v256H0z"/><path d="M0 0h256v256H0z" fill="none" stroke="#fff"/></svg>'});
    }
    if(url.origin!==base)return route.abort();
    if(path.startsWith('/place-map/')){
      const file=path.split('/').pop()||'index.html';
      if(!['index.html','leaflet.css','leaflet.js'].includes(file))return route.abort();
      return route.fulfill({path:'office/public/place-map/'+file});
    }
    if(path==='/api/places'){
      const {query}=req.postDataJSON();
      queries.push(query);
      return route.fulfill({json:{results:places.filter(p=>p.title===query)}});
    }
    if(path.startsWith('/api/')){
      requests.push(path);
      if(path==='/api/sync')return route.fulfill({json:{now:Date.now(),chats:[]}});
      if(path==='/api/projects')return route.fulfill({json:{projects:[]}});
      if(path==='/api/task-plans')return route.fulfill({json:{plans:[]}});
      if(path==='/api/ping')return route.fulfill({json:{ok:true}});
      if(path==='/api/chat'&&req.postDataJSON().stream&&reply)return reply(req.postDataJSON(),route);
      if(path==='/api/chat')return route.fulfill({json:{choices:[{message:{content:'Testantwort'}}]}});
      return route.abort();
    }
    const response=await worker.fetch(new Request(url),{});
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  await page.addInitScript(()=>localStorage.setItem('nc.cfg',JSON.stringify({pw:'test'})));
  await page.goto(base);
  return {page,queries,requests};
}

async function search(page,query){
  await page.click('#toolsToggle');
  await page.click('#map-tool');
  await page.fill('#t',query);
  await page.click('#sd');
  await page.locator('#activity').waitFor({state:'hidden'});
}

test('Two places, keyboard, mouse, measurement and unsent draft',async t=>{
  const {page,queries}=await openChat(t);
  const query=places.map(p=>p.title).join(' → ');
  await search(page,query);
  assert.deepEqual(queries,places.map(p=>p.title));
  assert.match(await page.innerText('.map-hits'),/Luftlinie ca. 527 m/);
  await page.fill('#t','Meine Frage');
  await page.click('[data-place-pair]');
  const frame=page.frameLocator('#preview-content iframe');
  await frame.locator('.pin.b').waitFor();
  await frame.locator('#measure').click();
  const reading=frame.locator('#reading');
  await page.keyboard.press('b');
  await frame.getByText(/B · 0 m/).waitFor();
  await page.keyboard.press('a');
  await frame.getByText(/A · 0 m/).waitFor();
  const atA=await reading.innerText();
  const scale=frame.locator('.leaflet-control-scale-line');
  const before=await scale.innerText();
  await page.keyboard.press('-');
  assert.notEqual(await scale.innerText(),before);
  await page.keyboard.press('+');
  assert.equal(await scale.innerText(),before);
  await page.keyboard.press('ArrowRight');
  await frame.getByText(/A · 0 m/).waitFor({state:'hidden'});
  await frame.locator('#map').click({position:{x:120,y:150}});
  assert.notEqual(await reading.innerText(),atA);
  await page.keyboard.press('Home');
  await frame.getByText(/A · 26\d m \/ B · 26\d m/).waitFor();
  await frame.locator('#copy-point').click();
  await page.locator('#file-preview').waitFor({state:'hidden'});
  const draft=await page.inputValue('#t');
  assert.match(draft,/^Meine Frage\n\nKartenpunkt: 51\.\d+, 13\.\d+/);
  for(const p of places)assert.ok(draft.includes(p.title+': Luftlinie ca.'));
  assert.equal(await page.locator('.w.u, .w .u').count(),1);
  assert.equal(await page.isVisible('#file-preview'),false);
});

test('Single place on a phone, touch selection and return to chat',async t=>{
  const {page}=await openChat(t,true);
  await search(page,places[0].title);
  await page.tap('[data-map-hit]');
  const frame=page.frameLocator('#preview-content iframe');
  await frame.locator('.pin').waitFor();
  assert.equal(await frame.locator('#places button').count(),1);
  await frame.locator('#measure').tap();
  await frame.locator('#map').tap({position:{x:100,y:140}});
  await frame.getByText(/A · [1-9]/).waitFor();
  assert.equal(await frame.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await frame.locator('#copy-point').tap();
  await page.locator('#file-preview').waitFor({state:'hidden'});
  assert.match(await page.inputValue('#t'),/^Kartenpunkt:/);
});

test('Missing place and incomplete input preserve usable search results',async t=>{
  const {page,queries}=await openChat(t);
  await search(page,'Ort A → ');
  assert.deepEqual(queries,[]);
  await page.fill('#t',places[0].title+' -> Kein Treffer');
  await page.click('#sd');
  await page.getByText(/Kein Treffer\. Ergänze/).waitFor();
  await page.getByText('Gefundenen Ort auf der Karte zeigen').click();
  await page.frameLocator('#preview-content iframe').locator('.pin').waitFor();
  assert.match(await page.innerText('.map-hits'),/Semperoper/);
});

test('Opening the planner and sending an ordinary chat message',async t=>{
  const {page,requests}=await openChat(t);
  await page.fill('#t','Hallo');
  await page.click('#sd');
  await page.locator('.a').getByText('Testantwort').waitFor();
  assert.ok(requests.includes('/api/chat'));
  await page.click('.task-link');
  await page.locator('#empty').waitFor();
  await page.click('#new-plan');
  await page.click('#manual');
  assert.equal(await page.isVisible('#review-form'),true);
});

function command(action){
  return {id:'map-call',type:'function',function:{name:'control_map',arguments:JSON.stringify({action})}};
}
const answer=message=>({json:{choices:[{message,finish_reason:message.tool_calls?'tool_calls':'stop'}]}});
const offersMap=params=>params.tools?.some(t=>t.function.name==='control_map')||false;

test('Nemo can change the visible map once and gets no measurement data',async t=>{
  const rounds=[];
  const {page}=await openChat(t,false,(params,route)=>{
    rounds.push(params);
    return route.fulfill(answer(rounds.length===1?{tool_calls:[command('focus_b')]}:{content:'Ansicht aktualisiert.'}));
  });
  await search(page,places.map(p=>p.title).join(' → '));
  await page.click('[data-place-pair]');
  const frame=page.frameLocator('#preview-content iframe');
  await frame.locator('#measure').click();
  await page.fill('#t','Zeig mir Punkt B auf der Karte.');
  await page.click('#sd');
  await page.getByText('Ansicht aktualisiert.').waitFor();
  assert.deepEqual(rounds.map(offersMap),[true,false]);
  await page.getByText('Karte · Punkt B zentriert').waitFor();
  await frame.getByText(/B · 0 m/).waitFor();
  const result=rounds[1].messages.find(m=>m.role==='tool').content;
  assert.match(result,/Punkt B zentriert/);
  assert.doesNotMatch(result,/51\.|13\.|Luftlinie/);
  assert.equal(await page.inputValue('#t'),'');
});

test('A delayed reply cannot act on a different map',async t=>{
  const rounds=[],pending=Promise.withResolvers(),release=Promise.withResolvers();
  const {page}=await openChat(t,false,async(params,route)=>{
    rounds.push(params);
    if(rounds.length===1){
      pending.resolve();
      await release.promise;
      return route.fulfill(answer({tool_calls:[command('measure')]}));
    }
    return route.fulfill(answer({content:'Anfrage beendet.'}));
  });
  await search(page,places[0].title);
  await page.click('[data-map-hit]');
  const frame=page.frameLocator('#preview-content iframe');
  await frame.locator('.pin').waitFor();
  await page.fill('#t','Starte den Messmodus auf der Karte.');
  await page.click('#sd');
  await Promise.race([pending.promise,page.waitForTimeout(3000)]);
  try{
    await page.click('#close-preview');
    await page.click('[data-map-hit]');
    await frame.locator('.pin').waitFor();
  }finally{release.resolve()}
  await page.getByText('Anfrage beendet.').waitFor();
  assert.deepEqual(rounds.map(offersMap),[true,false]);
  assert.match(rounds[1].messages.find(m=>m.role==='tool').content,/nicht mehr steuerbar/);
  assert.equal(await frame.locator('#measure').getAttribute('aria-pressed'),'false');
});

test('Coincident points, drag, keyboard shortcuts, Escape and unrelated messages',async t=>{
  const {page}=await openChat(t);
  await search(page,places[0].title+' -> '+places[0].title);
  await page.click('[data-place-pair]');
  const frame=page.frameLocator('#preview-content iframe');
  await frame.getByText('A/B').waitFor();
  await frame.locator('#map').focus();
  await page.keyboard.press('m');
  await frame.getByText(/A · 0 m \/ B · 0 m/).waitFor();
  const rect=await frame.locator('#map').boundingBox();
  await page.mouse.move(rect.x+90,rect.y+90);
  await page.mouse.down();
  await page.mouse.move(rect.x+180,rect.y+180,{steps:10});
  await page.mouse.up();
  await frame.getByText(/A · [1-9]/).waitFor();
  await page.evaluate(()=>window.postMessage({type:'nemo-map-point',lat:1,lon:1},location.origin));
  await page.keyboard.press('Escape');
  await frame.locator('#measure-panel').waitFor({state:'hidden'});
  assert.equal(await page.isVisible('#file-preview'),true);
  await page.keyboard.press('Escape');
  await page.locator('#file-preview').waitFor({state:'hidden'});
  assert.equal(await page.inputValue('#t'),'');
});

test('Date line and invalid map coordinates',async t=>{
  const {page}=await openChat(t);
  const url=points=>base+'/place-map/#'+encodeURIComponent(JSON.stringify(points));
  await page.goto(url([{title:'A',lat:1,lon:179.999},{title:'B',lat:1,lon:-179.999}]));
  await page.locator('#measure').click();
  await page.getByText(/A · 11\d m \/ B · 11\d m/).waitFor();
  assert.equal(await page.isVisible('#copy-point'),false);
  await page.goto(base);
  await page.goto(url([{title:'Ort',lat:20,lon:200}]));
  await page.getByText('Die Kartenansicht konnte nicht geöffnet werden.').waitFor();
  assert.equal(await page.locator('#measure').isDisabled(),true);
});

test('Wide map keeps exact coordinates when switching between nearby points at the same zoom',async t=>{
  const {page}=await openChat(t);
  await page.setViewportSize({width:1440,height:900});
  await page.goto(base+'/place-map/#'+encodeURIComponent(JSON.stringify(places)));
  await page.locator('#measure').click();
  const reading=page.locator('#reading');
  await page.keyboard.press('a');
  assert.match(await reading.innerText(),/A · 0 m \/ B · 527 m\s+51\.05450, 13\.73520/);
  await page.keyboard.press('b');
  assert.match(await reading.innerText(),/A · 527 m \/ B · 0 m\s+51\.05190, 13\.74150/);
  await page.setViewportSize({width:985,height:701});
  await page.keyboard.press('m');
  await page.keyboard.press('m');
  assert.match(await reading.innerText(),/A · 527 m \/ B · 0 m\s+51\.05190, 13\.74150/);
});
