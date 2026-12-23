import {DatabaseSync} from "node:sqlite";
import {createHash,pbkdf2Sync} from "node:crypto";
import {generateKeyPairSync,timingSafeEqual,verify} from 'node:crypto';
import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildSync} from 'esbuild';
import {chromium} from 'playwright';

let browser, worker, ChatReply, buildDir;
import {base,postAuth,cookies,memoryD1} from './auth-helper.mjs';
const authDb=memoryD1();
let ownerCookie;

// Feature fixtures keep their isolated data and share one real signed-in session.
function fixtureFetch(request,env={}){
  const DB=env.DB?{
    prepare:sql=>/\bauth_/.test(sql)?authDb.prepare(sql):env.DB.prepare(sql),
    batch:stmts=>stmts[0].auth?authDb.batch(stmts):env.DB.batch(stmts)
  }:authDb;
  return worker.fetch(request,{APP_PASSWORD:'test',...env,DB});
}

const places=[
  {title:'Semperoper Dresden',lat:51.0545,lon:13.7352,url:'https://www.openstreetmap.org/node/1'},
  {title:'Frauenkirche Dresden',lat:51.0519,lon:13.7415,url:'https://www.openstreetmap.org/node/2'}
];

before(async()=>{
  // Node's Web Crypto lacks the Workers-specific comparison method.
  crypto.subtle.timingSafeEqual??=timingSafeEqual;
  // Exercise the real asset build and Wrangler text imports, without a deployment or credentials.
  buildDir=mkdtempSync(join(tmpdir(),'nemo-test-'));
  execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','deploy','--dry-run','--outdir',buildDir],{
    env:{...process.env,WRANGLER_SEND_METRICS:'false',WRANGLER_HIDE_BANNER:'true'}
  });
  const output=join(buildDir,'local.mjs');
  buildSync({stdin:{contents:readFileSync(join(buildDir,'worker.js'),'utf8'),loader:'js',resolveDir:buildDir},
    bundle:true,format:'esm',outfile:output,loader:{'.html':'text','.js':'text'}});
  ({default:worker,ChatReply}=await import(pathToFileURL(output)));
  const login=await postAuth(worker,{APP_PASSWORD:'test',DB:authDb},'login',{password:'test'});
  assert.equal(login.status,200);
  [ownerCookie]=cookies(login);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
});

after(async()=>{
  if(buildDir)rmSync(buildDir,{recursive:true,force:true});
  authDb.close();
  await browser?.close();
});

async function openChat(t,mobile=false,reply,timezoneId,context){
  const page=context?await context.newPage():await browser.newPage({serviceWorkers:'block',viewport:mobile?{width:390,height:800}:{width:1280,height:800},
    hasTouch:mobile,isMobile:mobile,timezoneId,locale:'de-DE'});
  await page.context().addCookies([{url:base,name:ownerCookie.split('=')[0],value:ownerCookie.split('=')[1],secure:true,httpOnly:true,sameSite:'Strict'}]);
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
    if(path==='/api/auth/keys')return route.fulfill({json:{keys:[],fresh:true}});
    if(path.startsWith('/api/')){
      if(path==='/api/agent'&&url.searchParams.has('summary'))return route.fulfill({json:{unread:[],projects:[]}});
      requests.push(path);
      if(path==='/api/sync')return route.fulfill({json:{now:Date.now(),chats:[]}});
      if(path==='/api/projects')return route.fulfill({json:{projects:[]}});
      if(path==='/api/task-plans')return route.fulfill({json:{plans:[]}});
      if(path==='/api/ping')return route.fulfill({json:{ok:true}});
      if(path==='/api/chat'&&req.postDataJSON().stream&&reply)return reply(req.postDataJSON(),route);
      if(path==='/api/chat')return route.fulfill({json:{choices:[{message:{content:'Testantwort'}}]}});
      return route.abort();
    }
    const response=await fixtureFetch(new Request(url,{headers:await req.allHeaders()}));
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  await page.addInitScript(()=>{
    if(window!==window.top)return; // Only the chat page needs settings, never its sandboxed previews.
    if(!localStorage.getItem('nc.cfg'))localStorage.setItem('nc.cfg',JSON.stringify({pw:'test'}));
  });
  await page.goto(base);
  return {page,queries,requests};
}

async function dialogChat(t,mobile=false){
  const {page}=await openChat(t,mobile);
  const projects=[{id:'one',revision:1,name:'Reise <Berlin>',facts:'',shareHistory:false}];
  await page.route(base+'/api/projects',r=>r.fulfill({json:{projects}}));
  await page.evaluate(rows=>{
    localStorage.setItem('nc.projects',JSON.stringify(rows));
    localStorage.setItem('nc.chats',JSON.stringify([{id:'demo',ts:42,title:'Reise & Hotel',
      msgs:[{role:'user',content:'Welche Hotels gibt es in Berlin?'}]}]));
  },projects);
  await page.reload();
  if(mobile)await page.tap('#menu');
  return page;
}

test('Nemo dialogs keep chat edits, project selection and deletion inside the app',async t=>{
  const page=await dialogChat(t);
  await page.emulateMedia({colorScheme:'dark'});
  await page.click('.chat-options');
  await page.fill('#chat-name','  ');
  await page.press('#chat-name','Enter');
  await page.waitForSelector('#chat-name[aria-invalid=true]');
  await page.click('#suggest-title');
  await page.waitForFunction(()=>document.querySelector('#chat-name').value==='Testantwort');
  await page.fill('#chat-name','Städtetrip');
  await page.click('#chat-project');
  await page.keyboard.press('Escape');
  assert.ok(await page.isVisible('#chat-settings'));
  assert.ok(await page.isHidden('#project-choices'));
  await page.press('#chat-project','ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.equal(await page.textContent('#chat-project-name'),'Reise <Berlin>');
  await page.click('label[for=pin-chat]');
  await page.click('#chat-details button[type=submit]');
  await page.waitForSelector('.project-group .chat-pin');
  assert.equal(await page.textContent('.chat-name .label'),'Städtetrip');
  await page.click('.chat-options');
  await page.click('#chat-project');
  await page.click('#delete-chat');
  await page.waitForSelector('#notice-dialog');
  assert.match(await page.textContent('#notice-info'),/Städtetrip/);
  assert.equal(await page.locator('#notice-dialog :focus').textContent(),'Abbrechen');
  await page.keyboard.press('Escape');
  await page.click('#cancel-chat');
  await page.waitForSelector('.chat-options:focus');
  await page.click('.chat-options');
  await page.click('#delete-chat');
  await page.click('#notice-action');
  await page.waitForSelector('#chat-settings',{state:'hidden'});
  assert.equal(await page.locator('.chat-options').count(),0);
  assert.equal(await page.locator('.project-open').count(),1);
});

test('Nemo dialogs validate the settings tabs, preserve values and support keyboard navigation',async t=>{
  const {page}=await openChat(t);
  await page.route(base+'/api/ping',r=>r.fulfill({json:{nvidiaKey:true,sync:true}}));
  await page.click('#cfgb');
  await page.waitForSelector('#model-tab:focus');
  await page.fill('#sy','Kurz und auf Deutsch');
  await page.fill('#md','moonshotai/kimi-k3.1-pro');
  await page.press('#tp','ArrowRight');
  assert.equal(await page.textContent('#tv'),'1,05');
  await page.click('#tools-tab');await page.click('#tl');
  await page.click('#model-tab');
  await page.press('#model-tab','ArrowRight');
  assert.equal(await page.textContent('#model-wait-label'),'Kimi K3.1 Pro');
  await page.click('#ts');
  await page.waitForSelector('#st[data-state=ok]');
  assert.ok(await page.isHidden('#chat-wait'));
  await page.click('#model-tab');
  await page.fill('#chat-wait','0');
  await page.fill('#model-wait','120');
  await page.click('#connection-tab');
  await page.click('#sv');
  await page.waitForSelector('#chat-wait[aria-invalid=true]');
  assert.ok(await page.isVisible('#wait-error'));
  assert.ok(await page.isVisible('#model-pane #chat-wait:focus'));
  await page.fill('#chat-wait','20');
  await page.click('#sv');
  await page.waitForSelector('#dg',{state:'hidden'});
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg')));
  assert.equal(saved.pw,undefined);
  assert.equal(saved.sys,'Kurz und auf Deutsch');
  assert.equal(saved.temp,1.05);
  assert.equal(saved.tools,false);
  assert.equal(saved.waitSeconds,20);
  assert.equal(saved.modelWaits['moonshotai/kimi-k3.1-pro'],120);
  await page.click('#chat-model');
  await page.click('#choice-menu .choice-edit');
  await page.waitForSelector('#md:focus');
  await page.fill('#md','');
  await page.click('#dg .sheet-x');
  await page.click('#cfgb');
  assert.equal(await page.inputValue('#md'),'moonshotai/kimi-k3.1-pro');
  assert.equal(await page.inputValue('#model-pane #chat-wait'),'20');
  assert.equal(await page.inputValue('#model-pane #model-wait'),'120');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#dg',{state:'hidden'});
});

test('Nemo dialogs retain separate wait drafts by model, clear overrides and discard cancelled edits',async t=>{
  const {page}=await openChat(t);
  const kimi='moonshotai/kimi-k3.1-pro',ultra='nvidia/nemotron-3-ultra-550b-a55b';
  await page.click('#cfgb');
  await page.fill('#model-wait','145');
  await page.fill('#md',kimi);
  assert.equal(await page.inputValue('#model-wait'),'');
  await page.fill('#model-wait','57');
  await page.fill('#md','');
  assert.equal(await page.inputValue('#model-wait'),'145');
  await page.click('#sv');
  const waits=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg')).modelWaits);
  assert.deepEqual(await waits(),{[ultra]:145,[kimi]:57});
  await page.click('#cfgb');await page.fill('#model-wait','');
  await page.fill('#md',kimi);await page.fill('#model-wait','260');
  await page.fill('#md','');
  assert.equal(await page.inputValue('#model-wait'),'');
  await page.click('#cx');
  await page.click('#cfgb');
  assert.equal(await page.inputValue('#model-wait'),'145');
  await page.fill('#model-wait','');await page.fill('#md',kimi);
  assert.equal(await page.inputValue('#model-wait'),'57');
  await page.click('#sv');
  assert.deepEqual(await waits(),{[kimi]:57});
});

test('Nemo dialogs keep the selected tab and the active pane usable on short screens',async t=>{
  const {page}=await openChat(t);
  await page.click('#cfgb');
  await page.press('#model-tab','ArrowDown');
  await page.waitForSelector('#appearance-tab:focus');
  await page.setViewportSize({width:320,height:560});
  await page.press('#appearance-tab','ArrowDown');
  await page.waitForSelector('#tools-tab:focus');
  for(const [width,height] of [[640,320],[320,280]]){
    await page.setViewportSize({width,height});
    await page.waitForFunction(()=>document.querySelector('#tools-pane').clientHeight>=110);
    for(const key of ['Home','End']){
      await page.keyboard.press(key);
      const active=page.locator('#dg [aria-selected=true]');
      assert.equal(await active.getAttribute('id'),key==='Home'?'model-tab':'tools-tab');
      assert.ok(await active.evaluate(el=>{
        const outer=el.parentElement.getBoundingClientRect(),box=el.getBoundingClientRect();
        return box.left>=outer.left&&box.right<=outer.right;
      }));
      const bottom=await page.locator('#sv').boundingBox();
      assert.ok(bottom.y+bottom.height<=height);
    }
  }
});

test('Nemo dialogs fit narrow screens, cancel destructive actions and guide first login',async t=>{
  const page=await dialogChat(t,true);
  await page.setViewportSize({width:320,height:500});
  async function checkWidth(id){
    const fits=await page.locator(id).evaluate(el=>{
      const rect=el.getBoundingClientRect();
      return rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight&&
        [...el.querySelectorAll('.sheet-body,.sheet-foot,.settings-tabs')].every(part=>part.scrollWidth<=part.clientWidth);
    });
    assert.ok(fits,id);
  }
  await page.tap('.chat-options');
  await checkWidth('#chat-settings');
  await page.tap('#chat-project');
  await page.tap('#project-choices button:last-child');
  await page.tap('#cancel-chat');
  assert.ok(await page.isVisible('#list>.ci'));
  await page.tap('.project-open');
  await page.tap('#project-remove');
  await checkWidth('#notice-dialog');
  await page.tap('#notice-dialog [value=cancel]');
  await page.tap('#project-cancel');
  await page.tap('#cfgb');
  await checkWidth('#dg');
  await page.tap('#connection-tab');
  await checkWidth('#dg');
  assert.ok(await page.isVisible('#logout'));
  assert.ok(await page.isVisible('#key-add'));
  await page.tap('#sv');
  await page.reload();
  assert.equal(await page.locator('#pw').count(),0);
  assert.equal(await page.evaluate(()=>Object.hasOwn(JSON.parse(localStorage.getItem('nc.cfg')),'pw')),false);
});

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
  assert.match(await page.innerText('#notice-dialog[open] #notice-info'),/Ort A → Ort B/);
  await page.click('#notice-action');
  assert.equal(await page.isVisible('#t:focus'),true);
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
  await page.fill('#t','Unfertige Nachricht');
  const navigation=[];
  page.on('framenavigated',frame=>navigation.push(frame.url()));
  await page.click('.task-link');
  await page.locator('#planner-dialog #empty').waitFor();
  await page.click('#new-plan');
  await page.click('#manual');
  await page.fill('#task','Nachrichten zusammenfassen');
  await page.keyboard.press('Escape');
  await page.click('#question [value=cancel]');
  assert.equal(await page.inputValue('#task'),'Nachrichten zusammenfassen');
  await page.click('#close-planner');
  await page.click('#question #accept');
  await page.locator('#planner-dialog').waitFor({state:'hidden'});
  assert.equal(await page.inputValue('#t'),'Unfertige Nachricht');
  assert.ok(await page.locator('.a').getByText('Testantwort').isVisible());
  assert.deepEqual(navigation,[]);
  assert.equal(page.url(),base+'/');
});

test('Model picker and effort menu fit a phone, persist choices and support the keyboard',async t=>{
  const {page}=await openChat(t,true);
  await page.setViewportSize({width:320,height:560});
  await page.emulateMedia({colorScheme:'light'});
  const gauge=page.locator('#th .effort-gauge');
  assert.ok(await gauge.isVisible());
  assert.equal(await gauge.getAttribute('data-level'),'medium');
  await page.tap('#th');
  assert.deepEqual(await page.locator('#choice-menu .effort-gauge').evaluateAll(icons=>icons.map(icon=>icon.dataset.level)),['off','medium','full']);
  await page.getByRole('menuitemradio',{name:'Aus',exact:true}).tap();
  assert.equal(await gauge.getAttribute('data-level'),'off');
  await page.tap('#chat-model');
  const details=await page.locator('#choice-menu button small').allTextContents();
  assert.equal(details.length,8);
  assert.ok(details.every(detail=>detail.includes('NVIDIA-Cloud über Cloudflare')));
  assert.match(details[2],/Moonshot AI/);
  await page.locator('#choice-menu button').filter({hasText:'Kimi K3.1 Pro'}).tap();
  assert.equal(await page.textContent('#model-value'),'Kimi K3.1 Pro');
  assert.equal(await gauge.getAttribute('data-level'),'low');
  assert.equal(await page.getAttribute('#th','aria-label'),'Denkaufwand, Niedrig');
  await page.tap('#th');
  await page.locator('#choice-menu button').filter({hasText:'Hoch'}).tap();
  await page.reload();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg')));
  assert.equal(saved.model,'moonshotai/kimi-k3.1-pro');
  assert.equal(saved.think,'full');
  assert.equal(await page.getAttribute('#th','aria-label'),'Denkaufwand, Hoch');
  assert.equal(await gauge.getAttribute('data-level'),'full');
  await page.press('#chat-model','ArrowDown');
  await page.waitForSelector('#choice-menu [aria-checked=true]:focus');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  assert.equal(await page.textContent('#model-value'),'Nemotron 3 Ultra');
  assert.equal(await page.getAttribute('#th','aria-label'),'Denkaufwand, Voll');
  assert.equal(await gauge.getAttribute('data-level'),'full');
  await page.tap('#th');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#th[aria-expanded=false]:focus');
  await page.tap('#chat-model');
  await page.tap('#choice-menu .choice-edit');
  assert.match(await page.innerText('#model-hint'),/NVIDIA-Cloud/);
  await page.click('#model-data summary');
  assert.match(await page.innerText('#model-data'),/NVIDIA.*Magpie/s);
  const custom='test/'+'langes-modell-'.repeat(5)+'1';
  await page.fill('#md',custom);
  await page.tap('#sv');
  await page.tap('#chat-model');
  assert.equal(await page.textContent('#model-value'),custom);
  assert.match(await page.innerText('#choice-menu [aria-checked=true]'),/NVIDIA-Cloud über Cloudflare/);
  for(const id of ['#chat-model','#choice-menu','#f']){
    assert.ok(await page.locator(id).evaluate(el=>{
      const r=el.getBoundingClientRect();
      return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1;
    }),id);
  }
  await page.keyboard.press('Escape');
  await page.tap('#menu');
  await page.tap('.task-link');
  await page.tap('#close-planner');
  await page.waitForSelector('#menu:focus');
  assert.equal(await page.isVisible('#side.open'),false);
});

async function mockPlans(page,plans){
  await page.route(base+'/api/task-plans**',r=>{
    const params=new URL(r.request().url()).searchParams;
    if(r.request().method()==='PUT')plans.push({...r.request().postDataJSON(),revision:1});
    if(params.has('runs')||params.has('background')){
      const runs=[{id:7,planId:plans[0].id,task:plans[0].task,scheduledAt:1797082200000,zone:'Europe/Berlin',
        result:'**Fertig** [Quelle](https://example.org)',state:'done'}];
      return r.fulfill({json:{runs,revision:1}});
    }
    const project=params.get('project')==='one'?{name:'Reise <Berlin>'}:null;
    return r.fulfill({json:{plans,project}});
  });
}

for(const mobile of [false,true]){
  test('Task planner remembers and revokes task-specific chat context '+(mobile?'on mobile':'on desktop'),async t=>{
    const {page}=await openChat(t,mobile);
    if(mobile)await page.setViewportSize({width:320,height:640});
    const contextProjects=[{id:'one',name:'Reise <Berlin>',shareHistory:true},{id:'two',name:'Langes Projekt '.repeat(5)}];
    const plans=[];
    await page.route(base+'/api/task-plans**',r=>{
      if(r.request().method()==='PUT'){
        const data=r.request().postDataJSON();
        plans[0]={...data,revision:data.revision+1};
      }
      return r.fulfill({json:{plans,contextProjects}});
    });
    if(mobile)await page.goto(base+'/aufgaben');
    else await page.click('.task-link');
    await page.locator('#overview #empty').waitFor();
    await page.click('#new-plan');
    await page.click('#manual');
    await page.fill('#task','Welche Termine sind offen?');
    await page.fill('#time','07:00');
    await page.fill('#zone','Europe/Berlin');
    assert.equal(await page.isChecked('#use-context'),false);
    assert.equal(await page.isVisible('#context-source'),false);
    await page.check('#use-context');
    assert.equal(await page.inputValue('#context-source'),'');
    const save=page.locator('#review-form #save');
    await save.click();
    assert.equal(plans.length,0);
    await page.selectOption('#context-source','two');
    assert.match(await page.textContent('#context-help'),/aktiviere im Projekt/);
    await page.selectOption('#context-source','one');
    await page.check('#use-agents');
    assert.match(await page.textContent('#context-help'),/Projektchats sind freigegeben/);
    assert.ok(await page.locator('#review-form').evaluate(el=>el.scrollWidth<=el.clientWidth));
    await save.click();
    await page.getByText(/Quelle Reise <Berlin>/).waitFor();
    assert.equal(plans[0].contextSource,'one');
    assert.equal(plans[0].projectId,null);
    await page.click('#plans .plan');
    assert.equal(await page.inputValue('#context-source'),'one');
    await page.selectOption('#context-source','all');
    assert.match(await page.textContent('#context-help'),/alle synchronisierten Chats/);
    await save.click();
    await page.getByText(/Zugriff auf alle Chats/).waitFor();
    assert.equal(plans[0].contextSource,'all');
    await page.click('#plans .plan');
    assert.equal(await page.inputValue('#context-source'),'all');
    await page.uncheck('#use-context');
    // Closing the editor briefly exposes the previous list before refresh replaces it.
    const previousPlan=await page.locator('#plans .plan').elementHandle();
    await save.click();
    await page.waitForFunction(plan=>!plan.isConnected,previousPlan);
    await page.waitForSelector('#plans .plan');
    assert.equal(plans[0].contextSource,'none');
    assert.equal(plans[0].useAgents,true);
    assert.doesNotMatch(await page.innerText('#plans'),/Zugriff auf alle Chats|Quelle Reise/);
    await page.click('#new-plan');
    await page.click('#manual');
    assert.equal(await page.isChecked('#use-context'),false);
    assert.equal(await page.isChecked('#use-agents'),false);
  });
}

test('Project planner saves a schedule and opens results over an untouched project draft',async t=>{
  const page=await dialogChat(t,true),plans=[];
  await mockPlans(page,plans);
  await page.tap('.project-open');
  await page.fill('#project-facts','Noch nicht gespeichert');
  await page.tap('#project-plan-new');
  await page.fill('#description','Reisehinweise prüfen');
  assert.equal(await page.textContent('#planner-dialog #project-scope'),'Projekt: Reise <Berlin>');
  await page.tap('#manual');
  await page.fill('#time','08:00');
  await page.fill('#zone','Europe/Berlin');
  assert.equal(await page.isChecked('#use-context'),false);
  await page.check('#use-context');
  assert.equal(await page.inputValue('#context-source'),'one');
  await page.check('#enabled');
  assert.ok(await page.locator('#planner-dialog #content').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.tap('#planner-dialog #save');
  await page.waitForSelector('#planner-dialog .plan');
  assert.equal(plans.length,1);
  assert.deepEqual([plans[0].projectId,plans[0].task,plans[0].time,plans[0].enabled],['one','Reisehinweise prüfen','08:00',true]);
  await page.tap('#close-planner');
  await page.tap('#project-task-list a');
  await page.waitForSelector('#planner-dialog #runs strong');
  assert.equal(await page.textContent('#runs strong'),'Fertig');
  assert.equal(await page.getAttribute('#runs a','target'),'_blank');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#planner-dialog',{state:'hidden'});
  assert.ok(await page.isVisible('#project-dialog'));
  assert.equal(await page.inputValue('#project-facts'),'Noch nicht gespeichert');
  assert.equal(page.url(),base+'/');
});

async function durableChat(t,onRead,beforeSend){
  const starts=[],reads=[],stops=[];
  const {page}=await openChat(t,false,(params,route)=>{
    const id=route.request().headers()['x-nemo-reply'];
    starts.push({id,params});
    return route.fulfill({status:202,headers:{'x-nemo-reply':'accepted'},json:{accepted:true}});
  });
  await page.route(base+'/api/chat-reply**',async route=>{
    const req=route.request(),id=new URL(req.url()).searchParams.get('id');
    if(req.method()==='DELETE'){
      stops.push(id);
      return route.fulfill({status:204});
    }
    reads.push(id);
    return onRead(route,reads.length);
  });
  await beforeSend?.(page);
  await page.fill('#t','Erzähle eine Geschichte vom Mond.');
  await page.click('#sd');
  return {page,starts,reads,stops};
}

const moonAnswer={contentType:'text/event-stream',body:[
  {delta:{reasoning_content:'Entwurf'}},{delta:{content:'Der Mond '}},
  {delta:{content:'leuchtet.'},finish_reason:'stop'}
].map(choice=>'data: '+JSON.stringify({choices:[choice]})+'\n\n').join('')+'data: [DONE]\n\n'};

const queueError={status:503,headers:{'x-nemo-reply':'stored'},
  body:'router policy class "default" queue max_wait_ms limit reached (current=15002, limit=15000)'};

async function showFirstWords(page){
  // The old document gets an open stream. The next one uses its real GET.
  await page.evaluate(()=>{
    const original=window.fetch;
    window.fetch=(url,init)=>{
      if(!String(url).includes('/api/chat-reply?')||init?.method==='DELETE')return original(url,init);
      const delta={reasoning_content:'Entwurf',content:'Der Mond '};
      return Promise.resolve(new Response(new ReadableStream({
        start(controller){
          controller.enqueue(new TextEncoder().encode('data: '+JSON.stringify({choices:[{delta}]})+'\n\n'));
        }
      }),{headers:{'content-type':'text/event-stream','x-nemo-reply':'stored'}}));
    };
  });
}
for(const [kind,response] of Object.entries({
  completed:moonAnswer,overloaded:queueError,shorter:{json:{choices:[{message:{content:'Der '}}]}},
  changed:{json:{choices:[{message:{content:'Die Sonne scheint.'}}]}}
})){
  test('Durable text keeps visible words after reopening with '+kind+' replay',async t=>{
    const {page,starts,reads,stops}=await durableChat(t,route=>route.fulfill(response),showFirstWords);
    await page.getByText('Der Mond',{exact:true}).waitFor();
    await page.reload();
    await page.click('.chat-name');
    if(kind==='completed'){
      await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
    }else{
      await page.waitForSelector('[data-a="continue"]');
      await page.getByText('Der Mond',{exact:true}).waitFor();
      assert.doesNotMatch(await page.innerText('#msgs'),/max_wait_ms|Sonne/);
    }
    assert.equal(await page.textContent('.w.a .tp'),'Entwurf');
    assert.equal(await page.locator('.w.a').count(),1);
    assert.equal(starts.length,1);
    assert.deepEqual(reads,[starts[0].id]);
    assert.deepEqual(stops,[]);
  });
}

test('Durable text follows queued attempts past the local timeout without resubmitting',async t=>{
  const ready=Promise.withResolvers();
  const {page,starts,reads,stops}=await durableChat(t,async(route,n)=>{
    assert.equal(route.request().headers()['x-nemo-attempt'],String(n));
    if(n===1)return route.fulfill({status:202,headers:{'x-nemo-reply':'waiting'},json:{attempt:2,limit:4}});
    await ready.promise;
    return route.fulfill(moonAnswer);
  },page=>page.evaluate(()=>{cfg.waitSeconds=1}));
  await page.getByText('Modell ausgelastet · Versuch 2 von 4').first().waitFor();
  await page.waitForTimeout(1200);
  ready.resolve();
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  assert.equal(starts.length,1);
  assert.deepEqual(reads,[starts[0].id,starts[0].id]);
  assert.deepEqual(stops,[]);
});

test('Durable text explains a stored queue failure and manually retries the original turn once',async t=>{
  const {page,starts,reads}=await durableChat(t,(route,n)=>route.fulfill(n===1?queueError:moonAnswer));
  await page.waitForSelector('.w.a .err');
  assert.match(await page.innerText('.w.a .err'),/ausgelastet/);
  assert.doesNotMatch(await page.innerText('.w.a .err'),/max_wait_ms/);
  assert.equal(starts.length,1);
  await page.click('[data-a="rg"]');
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  assert.equal(starts.length,2);
  assert.notEqual(starts[0].id,starts[1].id);
  assert.deepEqual(reads,starts.map(s=>s.id));
  assert.equal(await page.locator('.w.a').count(),1);
  assert.deepEqual(starts[1].params.messages,starts[0].params.messages);
});

// Model and network fixtures drive the built alarm directly. Re-create the
// object from persisted state to test redelivery without making real calls.
async function replyFixture(env={},job){
  const storage={
    job,async get(){return structuredClone(this.job)},
    async put(key,value){this.job=structuredClone(value)},
    async setAlarm(time){this.alarm=time}
  };
  let ready;
  const reply=new ChatReply({storage,blockConcurrencyWhile(fn){ready=fn()}},env);
  await ready;
  return reply;
}
const postReply=(reply,data)=>reply.fetch(new Request(base,{method:'POST',body:JSON.stringify(data)}));
const savedReply=reply=>reply.fetch(new Request(base));

test('Durable text bounds 503 retries and recovers a partial alarm without resubmitting',async()=>{
  const reply=await replyFixture();
  let requests=0;
  reply.generate=async()=>{requests++;return new Response('busy',{status:503})};
  await postReply(reply,{stream:true});
  for(const ms of [2000,5000,10000]){
    const now=Date.now();
    await reply.alarm();
    assert.ok(reply.storage.alarm>=now+ms);
  }
  await reply.alarm();
  assert.equal((await savedReply(reply)).status,503);
  assert.equal(requests,4);
  const partial=await replyFixture({},{
    partial:true,result:new TextEncoder().encode('Gesicherter Anfang'),meta:{status:200}
  });
  partial.generate=reply.generate;
  await partial.alarm();
  assert.equal(await (await savedReply(partial)).text(),'Gesicherter Anfang');
  assert.equal(requests,4);
});

test('Durable tools finish consecutive model rounds without a viewer and replay one copy of each result',async t=>{
  const first=Promise.withResolvers(),searches=[],prompts=[];
  const job=await replyFixture({TAVILY_API_KEY:'local-test'});
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(String(url),'https://api.tavily.com/search');
    const {query}=JSON.parse(init.body);
    searches.push(query);
    return Response.json({results:[{title:query,url:'https://example.org/'+query,content:'Recherche '+query}]});
  });
  job.generate=async params=>{
    prompts.push(structuredClone(params));
    if(prompts.length===3)return new Response(moonAnswer.body,{headers:{'content-type':moonAnswer.contentType}});
    return Response.json({choices:[{message:{tool_calls:[{id:'call'+prompts.length,type:'function',
      function:{name:'web_search',arguments:JSON.stringify({query:prompts.length===1?'Mond':'Sonne'})}}]},finish_reason:'tool_calls'}]});
  };
  const {page,starts,reads,stops}=await durableChat(t,async(route,n)=>{
    if(n===1){await first.promise;return route.abort().catch(()=>{})}
    const result=await savedReply(job);
    return route.fulfill({headers:Object.fromEntries(result.headers),body:await result.text()});
  },page=>page.route(base+'/api/ping',r=>r.fulfill({json:{ok:true,tavilyKey:true}})));
  await page.waitForSelector('#reply-state:visible');
  assert.equal(starts[0].params._nemoTools.version,1);
  assert.ok(starts[0].params.tools.some(t=>t.function.name==='web_search'));
  await postReply(job,starts[0].params);
  await page.route(base+'/away',r=>r.fulfill({contentType:'text/html',body:'<title>Pause</title>'}));
  await page.goto(base+'/away');
  first.resolve();
  await job.alarm();
  assert.deepEqual(searches,['Mond','Sonne']);
  assert.ok(prompts.every(p=>!p._nemoTools));
  assert.ok(prompts[0].tools.some(t=>t.function.name==='ssh_read'));
  assert.ok(!prompts[1].tools.some(t=>['ssh_read','use_plugin'].includes(t.function.name)));
  assert.match(prompts[1].messages.at(-1).content,/\[1\] Mond/);
  assert.match(prompts[2].messages.at(-1).content,/\[2\] Sonne/);
  await page.goto(base);
  await page.click('.chat-name');
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  assert.equal(await page.locator('.w.a .tool').count(),2);
  assert.equal(await page.locator('.w.a .src a').count(),2);
  await page.reload();
  await page.click('.chat-name');
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  assert.equal(await page.locator('.w.a .tool').count(),2);
  assert.deepEqual(reads,[starts[0].id,starts[0].id]);
  assert.deepEqual(stops,[]);
  assert.equal(starts.length,1);
  assert.equal(prompts.length,3);
  assert.equal(searches.length,2);
});

test('Durable tools keep a visible step exactly once when closing mid-stream',async t=>{
  const hit={title:'Mond',url:'https://example.org/Mond',content:'Mondlicht'};
  const data={index:1,steps:[{kind:'search',query:'Mond',provider:'web',results:[hit]}],sources:[hit],images:[]};
  const chunk='data: '+JSON.stringify({nemo:data})+'\n\n';
  const headers={'content-type':'text/event-stream','x-nemo-tools':'1','x-nemo-reply':'stored'};
  const {page,starts}=await durableChat(t,route=>route.fulfill({headers,body:chunk+moonAnswer.body}),
    page=>page.evaluate(({chunk,headers})=>{
      const original=window.fetch;
      window.fetch=(url,init)=>String(url).includes('/api/chat-reply?')?
        Promise.resolve(new Response(new ReadableStream({
          start(controller){controller.enqueue(new TextEncoder().encode(chunk))}
        }),{headers})):original(url,init);
    },{chunk,headers}));
  await page.getByText('Websuche: Mond').waitFor();
  await page.reload();
  await page.click('.chat-name');
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  assert.equal(await page.locator('.w.a .tool').count(),1);
  assert.equal(await page.locator('.w.a .src a').count(),1);
  assert.equal(starts.length,1);
});

test('Durable tools reject partial, unoffered and repeated calls and leave local actions to the browser',async()=>{
  let generated=0;
  const tool=name=>({type:'function',function:{name}});
  const call=name=>({id:'c',function:{name,arguments:'{"prompt":"Mond"}'}});
  for(const [name,finish] of [['generate_image','length'],['ssh_program','tool_calls'],['run_python','tool_calls'],['generate_image','tool_calls']]){
    const reply=await replyFixture({AI:{run:async()=>{generated++;return {image:'iVBORw0KGgo='}}}});
    await postReply(reply,{_nemoTools:{version:1},tools:[tool('generate_image'),tool('run_python')],messages:[],stream:true});
    let rounds=0;
    reply.generate=async()=>Response.json({choices:[++rounds===1?
      {message:{tool_calls:[call(name),call(name)]},finish_reason:finish}:
      {message:{content:'Fertig'},finish_reason:'stop'}]});
    await reply.alarm();
    const text=await (await savedReply(reply)).text();
    if(name==='run_python')assert.match(text,/tool_calls/);
    else if(name==='ssh_program'||finish==='length')assert.match(text,/error/);
    else assert.match(text,/Fertig/);
  }
  assert.equal(generated,1);
});

test('Durable text survives closing the page, replays once and remains in the next message context',async t=>{
  const first=Promise.withResolvers();
  const {page,starts,reads,stops}=await durableChat(t,async(route,n)=>{
    if(n===1){await first.promise;return route.abort().catch(()=>{})}
    return route.fulfill(moonAnswer);
  });
  await page.waitForSelector('#reply-state:visible');
  assert.match(starts[0].id,/^[a-f0-9-]{36}$/);
  assert.equal(starts[0].params.messages.at(-1).content,'Erzähle eine Geschichte vom Mond.');
  assert.equal(starts[0].params.chat_template_kwargs.enable_thinking,true);
  await page.route(base+'/away',route=>route.fulfill({contentType:'text/html',body:'<title>Pause</title>'}));
  await page.goto(base+'/away');
  first.resolve();
  await page.goto(base);
  await page.click('.chat-name');
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  await page.waitForSelector('#activity[hidden]',{state:'attached'});
  assert.equal(starts.length,1);
  assert.deepEqual(reads,[starts[0].id,starts[0].id]);
  assert.deepEqual(stops,[]);
  assert.equal(await page.locator('.w.a').count(),1);
  assert.equal(await page.textContent('.w.a .tp'),'Entwurf');
  await page.reload();
  await page.click('.chat-name');
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  assert.equal(reads.length,2);
  await page.fill('#t','Weiter');
  await page.click('#sd');
  await page.waitForSelector('.w.a:nth-child(4) .act');
  assert.ok(starts[1].params.messages.some(m=>m.role==='assistant'&&m.content==='Der Mond leuchtet.'));
});

test('Durable text reconnects on transport failure without a second generation',async t=>{
  const {page,starts,reads,stops}=await durableChat(t,(route,n)=>n===1?route.abort():route.fulfill(moonAnswer));
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  assert.equal(starts.length,1);
  assert.deepEqual(reads,[starts[0].id,starts[0].id]);
  assert.deepEqual(stops,[]);
});

test('Durable text keeps its receipt while offline and resumes on the online event',async t=>{
  const {page,starts,reads,stops}=await durableChat(t,(route,n)=>n<3?route.fulfill({status:503}):route.fulfill(moonAnswer));
  await page.waitForSelector('[data-a="resume-reply"]');
  assert.equal(await page.isDisabled('#sd'),true);
  assert.equal(reads.length,2);
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.getByText('Der Mond leuchtet.',{exact:true}).waitFor();
  assert.equal(starts.length,1);
  assert.deepEqual(reads,[starts[0].id,starts[0].id,starts[0].id]);
  assert.deepEqual(stops,[]);
});

test('Durable text does not execute tools from a replay',async t=>{
  const {page,starts}=await durableChat(t,(route,n)=>n===1?route.abort():route.fulfill(answer({
    tool_calls:[{id:'tool',type:'function',function:{name:'generate_image',arguments:'{}'}}]
  })));
  await page.getByText(/Es wurde nach dem Schließen nicht ausgeführt/).waitFor();
  assert.equal(starts.length,1);
  assert.ok(await page.isVisible('[data-a="rg"]'));
});

test('Durable text stop cancels the server job and does not reconnect on reload',async t=>{
  const hold=Promise.withResolvers();
  const {page,starts,reads,stops}=await durableChat(t,async route=>{await hold.promise;await route.abort().catch(()=>{})});
  await page.waitForSelector('#reply-state:visible');
  await page.click('#stop-answer');
  await page.waitForSelector('#activity[hidden]',{state:'attached'});
  hold.resolve();
  assert.deepEqual(stops,[starts[0].id]);
  await page.reload();
  await page.click('.chat-name');
  await page.getByText('Generierung gestoppt.').waitFor();
  assert.equal(reads.length,1);
  assert.equal(starts.length,1);
});

test('Background job is retrieved after leaving the page while queued',async t=>{
  const {page}=await openChat(t);
  let job,done=false;
  await page.route(base+'/api/task-plans**',route=>{
    const req=route.request(),params=new URL(req.url()).searchParams;
    if(req.method()==='POST'){
      job=req.postDataJSON();
      return route.fulfill({status:202,json:{id:job.id}});
    }
    if(!params.has('background'))return route.fulfill({json:{plans:[]}});
    const runs=params.get('background')===job.id?[{id:7,planId:job.id,state:done?'done':'queued',
      result:done?'Antwort nach der Rückkehr':'',sources:[]}]:[];
    return route.fulfill({json:{runs}});
  });
  await page.click('#toolsToggle');
  await page.click('#background-tool');
  await page.fill('#t','Schreibe einen Zweizeiler.');
  await page.click('#sd');
  await page.getByText('Hintergrundauftrag · In der Warteschlange').waitFor();
  assert.equal(job.task,'Schreibe einen Zweizeiler.');
  await page.route(base+'/away',route=>route.fulfill({contentType:'text/html',body:'<title>Pause</title>'}));
  await page.goto(base+'/away');
  done=true;
  await page.goto(base);
  await page.click('.chat-name');
  await page.getByText('Antwort nach der Rückkehr').waitFor();
  await page.getByText('Hintergrundauftrag · Fertig').waitFor();
});

test('Background job details open in the planner without leaving the active chat',async t=>{
  const {page}=await openChat(t);
  await mockPlans(page,[{id:'job',task:'Reisehinweise',revision:1,background:true}]);
  await page.evaluate(()=>{
    localStorage.setItem('nc.chats',JSON.stringify([{id:'demo',ts:42,title:'Reise',msgs:[
      {role:'user',content:'Reisehinweise'}, {role:'assistant',content:'',backgroundJob:'job'}
    ]}]));
  });
  await page.reload();
  await page.click('.chat-name');
  await page.fill('#t','Weiterer Auftrag');
  await page.click('.job-status a');
  await page.waitForSelector('#planner-dialog #runs strong');
  assert.equal(await page.textContent('#history-task'),'Reisehinweise');
  await page.click('#close-planner');
  assert.ok(await page.isVisible('.job-status'));
  assert.equal(await page.inputValue('#t'),'Weiterer Auftrag');
  assert.equal(page.url(),base+'/');
});

test('Task planner upgrades existing schedules without granting additional access',async t=>{
  const {login,read,env}=authFixture(t);
  const [cookie]=cookies(await login());
  const db=env.DB;
  assert.equal((await read('/api/projects',cookie)).status,200);
  const project=crypto.randomUUID();
  db.prepare("INSERT INTO projects(id,name,facts,revision) VALUES(?,'Reise','Details',1)").bind(project).run();
  db.prepare(`CREATE TABLE task_plans (id TEXT PRIMARY KEY,task TEXT,days_mask INTEGER,local_time TEXT,time_zone TEXT,
    revision INTEGER,updated_at INTEGER,enabled INTEGER,next_at INTEGER,project_id TEXT,use_agents INTEGER,chat_context TEXT)`).run();
  db.prepare(`CREATE TABLE task_runs (id INTEGER PRIMARY KEY,plan_id TEXT,revision INTEGER,task TEXT,zone TEXT,
    scheduled_at INTEGER,state TEXT,available_at INTEGER,attempts INTEGER,token TEXT,result TEXT,sources TEXT,error TEXT,finished_at INTEGER)`).run();
  const insert=db.prepare("INSERT INTO task_plans VALUES(?, 'Bericht',1,'09:00','UTC',4,0,0,NULL,?,1,NULL)");
  const general=crypto.randomUUID(),owned=crypto.randomUUID();
  insert.bind(general,null).run();
  insert.bind(owned,project).run();
  const response=await read('/api/task-plans',cookie);
  assert.equal(response.status,200);
  const {plans}=await response.json();
  assert.equal(plans.find(p=>p.id===general).contextSource,'none');
  const existing=plans.find(p=>p.id===owned);
  assert.equal(existing.contextSource,project);
  assert.equal(existing.useAgents,true);
  assert.equal(existing.revision,4);
  assert.ok(db.prepare('PRAGMA table_info(task_runs)').all().results.some(c=>c.name==='context_source'));
  const save=body=>worker.fetch(new Request(base+'/api/task-plans',{method:'PUT',body:JSON.stringify(body),
    headers:{cookie,origin:base,'content-type':'application/json','x-nemo-auth':'1'}}),env);
  const updated=await save({...existing,contextSource:'none'});
  assert.equal(updated.status,200);
  const {plan}=await updated.json();
  assert.equal(plan.contextSource,'none');
  assert.equal(plan.projectId,project);
  const stale=await save({...existing,contextSource:'all'});
  assert.equal(stale.status,409);
  const {contextSource,...oldClient}=plan;
  const legacySave=await save({...oldClient,task:'Neu'});
  assert.equal((await legacySave.json()).plan.contextSource,'none');
});

test('Standalone planner keeps notification links and confirms deletions inside Nemo',async t=>{
  const {page}=await openChat(t);
  const plans=[{id:'p',revision:1,task:'Neuigkeiten',time:'08:00',zone:'Europe/Berlin',days:[1],enabled:true}];
  await mockPlans(page,plans);
  await page.goto(base+'/aufgaben?plan=p&run=7');
  await page.waitForSelector('#runs [data-id="7"][open] strong');
  assert.equal(await page.isVisible('#close-planner'),false);
  await page.click('#back');
  await page.click('#plans .plan');
  assert.equal(page.url(),base+'/aufgaben');
  await page.click('#remove');
  await page.click('#question [value=cancel]');
  assert.equal(await page.inputValue('#task'),'Neuigkeiten');
});

function command(action){
  return {id:'map-call',type:'function',function:{name:'control_map',arguments:JSON.stringify({action})}};
}
const answer=message=>({json:{choices:[{message,finish_reason:message.tool_calls?'tool_calls':'stop'}]}});
const offersMap=params=>params.tools?.some(t=>t.function.name==='control_map')||false;

test('Image generation uses only the configured Workers AI binding and rejects invalid responses',async()=>{
  const send=(prompt,run)=>fixtureFetch(new Request(base+'/api/image',{method:'POST',
    headers:{cookie:ownerCookie,origin:base,'content-type':'application/json','x-nemo-auth':'1'},
    body:JSON.stringify({prompt})}),{AI:run?{run}:undefined});
  for(const prompt of [null,42,'   ',{}])assert.equal((await send(prompt)).status,400);
  assert.equal((await send('Mond')).status,503);
  const calls=[];
  const image=await send('  '+'x'.repeat(2200),async(...args)=>{calls.push(args);return {image:'/9j/2Q=='}});
  assert.equal(image.status,200);
  assert.deepEqual(calls,[['@cf/black-forest-labs/flux-1-schnell',{prompt:'x'.repeat(2000),steps:4}]]);
  assert.equal((await image.json()).image,'data:image/jpeg;base64,/9j/2Q==');
  for(const value of [undefined,'<html>','/9j/ invalid']){
    assert.equal((await send('Mond',async()=>({image:value}))).status,502);
  }
  for(const httpCode of [429,500]){
    const failure=await send('Mond',async()=>{throw Object.assign(new Error('private info'),{httpCode})});
    assert.equal(failure.status,httpCode===429?429:502);
    const message=(await failure.json()).error;
    assert.match(message,/Cloudflare/);
    assert.doesNotMatch(message,/private info/);
  }
});

test('Image generation displays the image from the Worker in manual and automatic mode',async t=>{
  const rounds=[],calls=[];
  const {page}=await openChat(t,false,(params,route)=>{
    rounds.push(params);
    const tool={id:'img',type:'function',function:{name:'generate_image',arguments:JSON.stringify({prompt:'A green boat'})}};
    return route.fulfill(answer(rounds.length===1?{tool_calls:[tool]}:{content:'Dein Boot ist fertig.'}));
  });
  const image=(await imageFixture(page,32,32)).buffer.toString('base64');
  await page.route(base+'/api/image',async route=>{
    const req=route.request();
    const res=await fixtureFetch(new Request(req.url(),{method:'POST',headers:await req.allHeaders(),body:req.postDataBuffer()}),
      {AI:{run:async(model,input)=>{calls.push(input.prompt);return {image}}}});
    await route.fulfill({status:res.status,json:await res.json()});
  });
  await page.click('#toolsToggle');
  await page.click('#im');
  assert.match(await page.innerText('#image-help'),/Cloudflare Workers AI/);
  await page.fill('#t','Ein rotes Boot');
  await page.click('#sd');
  await page.waitForFunction(()=>document.querySelector('.gen img')?.naturalWidth===32);
  assert.equal(rounds.length,0);
  await page.fill('#t','Erzeuge ein grünes Boot');
  await page.click('#sd');
  await page.getByText('Dein Boot ist fertig.').waitFor();
  await page.waitForFunction(()=>document.querySelectorAll('.gen img')[1]?.naturalWidth===32);
  assert.deepEqual(calls,['Ein rotes Boot','A green boat']);
  assert.ok(rounds[0].tools.some(tool=>tool.function.name==='generate_image'));
  assert.match(rounds[0].messages[0].content,/generate_image.*Cloudflare Workers AI/);
  assert.ok(rounds[1].messages.some(m=>m.role==='tool'&&m.content.includes('Bild erzeugt')));
});

test('Composer centers a compact row with accessible icon buttons and room for text',async t=>{
  const {page}=await openChat(t);
  await page.getByRole('button',{name:'Denkaufwand, Mittel'}).waitFor();
  await page.getByRole('button',{name:'Senden',exact:true}).waitFor();
  assert.equal(await page.getAttribute('#th','title'),'Denkaufwand · Mittel');
  assert.equal(await page.innerText('#th'),'');
  assert.equal(await page.locator('#th svg').count(),1);
  for(const width of [1920,1440,1280,1024,768,390,320]){
    await page.setViewportSize({width,height:800});
    const layout=await page.evaluate(()=>{
      const rect=selector=>document.querySelector(selector).getBoundingClientRect();
      const items=['#toolsToggle','#t','#th','#mic','#sd'].map(rect);
      return {left:items[0].left-rect('main').left,right:rect('main').right-items.at(-1).right,
        gaps:items.slice(1).map((r,i)=>r.left-items[i].right),
        centers:items.map(r=>r.top+r.height/2),input:rect('#t').width,row:rect('#f').width,
        overflow:document.documentElement.scrollWidth>innerWidth};
    });
    const details=JSON.stringify({width,layout});
    assert.ok(layout.left>=0&&Math.abs(layout.left-layout.right)<1&&layout.row<=960,details);
    assert.ok(layout.gaps.every(gap=>gap>=4&&gap<=6)&&Math.max(...layout.centers)-Math.min(...layout.centers)<1,details);
    assert.ok(!layout.overflow&&layout.input>(width>=1440?700:150),details);
    if(width>=1280)assert.ok(layout.left>=50,details);
    if(width<=390)assert.ok(layout.left<=8,details);
  }
  await page.setViewportSize({width:1440,height:800});
  await page.click('#th');
  await page.getByRole('menuitemradio',{name:'Voll'}).click();
  assert.equal(await page.getAttribute('#th','title'),'Denkaufwand · Voll');
  assert.equal(await page.getAttribute('#th .effort-gauge','data-level'),'full');
});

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

const googleEnv={APP_PASSWORD:'test',GOOGLE_PROJECT_NUMBER:'123456789',
  GOOGLE_CLIENT_ID:'123456789-demo.apps.googleusercontent.com',GOOGLE_PICKER_API_KEY:'AIza'+'X'.repeat(35)};
async function configResponse(env,password){
  return fixtureFetch(new Request(base+'/api/drive-config',{headers:{cookie:password==='test'?ownerCookie:''}}),env);
}
test('Only authorized clients get public Picker settings, never unrelated credentials',async()=>{
  assert.equal((await configResponse(googleEnv,'wrong')).status,401);
  assert.deepEqual(await (await configResponse({APP_PASSWORD:'test'},'test')).json(),{enabled:false});
  assert.equal((await configResponse({...googleEnv,GOOGLE_PROJECT_NUMBER:'abc'},'test')).status,400);
  const config=await configResponse({...googleEnv,GOOGLE_CLIENT_SECRET:'never-return'},'test');
  assert.equal(config.headers.get('cache-control'),'no-store');
  assert.deepEqual(await config.json(),{enabled:true,appId:googleEnv.GOOGLE_PROJECT_NUMBER,
    clientId:googleEnv.GOOGLE_CLIENT_ID,apiKey:googleEnv.GOOGLE_PICKER_API_KEY});
});

async function driveChat(t,{enabled=true,mobile=false,selection='picked',metadata,content='Ein Dokument',failure}={}){
  const {page,requests}=await openChat(t,mobile);
  const traffic=[],downloads=[];
  page.on('request',req=>{
    if(req.url().startsWith(base))traffic.push(JSON.stringify([req.headers(),req.postData()]));
  });
  await page.route(base+'/api/drive-config',async route=>{
    const response=await fixtureFetch(new Request(route.request().url(),{headers:await route.request().allHeaders()}),
      enabled?googleEnv:{APP_PASSWORD:'test'});
    await route.fulfill({status:response.status,json:await response.json()});
  });
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'text/javascript',body:`
    window.google??={};
    google.accounts={oauth2:{
      initTokenClient(options){
        window.requestedScope=options.scope;
        return {requestAccessToken(){
          if('${selection}'==='denied')options.callback({error:'denied'});
          else options.callback({access_token:'test-access-token'});
        }};
      },
      hasGrantedAllScopes(){return true}
    }};`}));
  await page.route('https://apis.google.com/js/api.js',route=>route.fulfill({contentType:'text/javascript',body:`
    window.google??={};
    window.gapi={load(component,{callback}){
      google.picker={Action:{PICKED:'picked',CANCEL:'cancel'},ViewId:{DOCS:'docs'},Response:{DOCUMENTS:'docs'},Document:{ID:'id'},
        PickerBuilder:class {
          setAppId(){return this} setDeveloperKey(){return this} setLocale(){return this}
          setOAuthToken(){return this} addView(){return this}
          setCallback(cb){this.cb=cb;return this}
          build(){return {dispose(){},setVisible:()=>this.cb({action:'${selection}',docs:[{id:'one-file'}]})}}
        }
      };
      callback();
    }};`}));
  await page.route('https://www.googleapis.com/drive/v3/files/**',async route=>{
    const r=route.request(),url=new URL(r.url());
    downloads.push({method:r.method(),url,authorization:r.headers().authorization});
    const headers={'access-control-allow-origin':base};
    if(failure)return route.fulfill({status:failure,headers,json:{error:'test'}});
    if(url.searchParams.has('fields'))return route.fulfill({headers,json:metadata||{name:'Notizen',mimeType:'application/vnd.google-apps.document'}});
    return route.fulfill({headers,body:content,contentType:'text/plain'});
  });
  await page.fill('#t','Meine Frage dazu');
  await page.click('#toolsToggle');
  await page.click('#drive-tool');
  return {page,requests,traffic,downloads};
}

test('Drive without setup offers the device chooser on mobile',async t=>{
  const {page,requests}=await driveChat(t,{enabled:false,mobile:true});
  await page.getByText(/Direktzugriff ist noch nicht eingerichtet/).waitFor();
  assert.equal(await page.isVisible('#drive-pick'),false);
  const chooser=page.waitForEvent('filechooser');
  await page.tap('#drive-local');
  await (await chooser).setFiles({name:'Vom Gerät.txt',mimeType:'text/plain',buffer:Buffer.from('Beispieltext')});
  await page.locator('#chips [data-doc]').tap();
  await page.getByText('Beispieltext').waitFor();
  assert.equal(await page.inputValue('#t'),'Meine Frage dazu');
  assert.ok(!requests.includes('/api/chat'));
});

test('Drive imports a Doc into an unsent draft and keeps the token out of Nemo',async t=>{
  const {page,traffic,downloads,requests}=await driveChat(t);
  await page.click('#drive-pick');
  await page.locator('#chips [data-doc]').click();
  await page.getByText('Ein Dokument').waitFor();
  assert.equal(await page.evaluate(()=>window.requestedScope),'https://www.googleapis.com/auth/drive.file');
  assert.deepEqual(downloads.map(d=>d.method),['GET','GET']);
  assert.ok(downloads.every(d=>d.authorization==='Bearer test-access-token'));
  assert.equal(downloads[1].url.pathname,'/drive/v3/files/one-file/export');
  assert.equal(downloads[1].url.searchParams.get('mimeType'),'text/plain');
  assert.equal(await page.inputValue('#t'),'Meine Frage dazu');
  assert.ok(!requests.includes('/api/chat'));
  await page.click('#close-preview');
  await page.click('#sd');
  await page.locator('.a').getByText('Testantwort').waitFor();
  assert.ok(traffic.some(r=>r.includes('Ein Dokument')));
  assert.ok(!traffic.some(r=>r.includes('test-access-token')));
  assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('test-access-token')),false);
});

for(const [name,mimeType,expected] of [
  ['Tabelle','application/vnd.google-apps.spreadsheet','text/csv'],
  ['Info.txt','text/plain','media']
]){
  test('Drive download format for '+name,async t=>{
    const {page,downloads}=await driveChat(t,{metadata:{name,mimeType}});
    await page.click('#drive-pick');
    await page.locator('#chips [data-doc]').waitFor();
    assert.equal(downloads[1].url.searchParams.get(expected==='media'?'alt':'mimeType'),expected);
    await page.click('#chips [data-x]');
    assert.equal(await page.locator('#chips .chip').count(),0);
    assert.equal(await page.inputValue('#t'),'Meine Frage dazu');
  });
}

for(const [reason,setup,warning,n] of [
  ['cancel',{selection:'cancel'},null,0],
  ['no consent',{selection:'denied'},/nicht freigegeben/,0],
  ['expired login',{failure:401},/abgelaufen/,1],
  ['oversized file',{metadata:{size:8388609,mimeType:'text/plain'}},/größer als 8 MiB/,1],
  ['oversized export',{content:'x'.repeat(8388609)},/größer als 8 MiB/,2],
  ['download prohibited',{metadata:{capabilities:{canDownload:false}}},/nicht zum Herunterladen/,1]
]){
  test('Drive preserves draft and existing attachments on '+reason,async t=>{
    const {page,requests,downloads}=await driveChat(t,setup);
    await page.setInputFiles('#fi',{name:'Vorher.txt',mimeType:'text/plain',buffer:Buffer.from('Vorhandener Text')});
    await page.click('#drive-pick');
    if(warning){
      await page.getByText(warning).waitFor();
      await page.click('#drive-cancel');
    }
    await page.locator('#drive-dialog').waitFor({state:'hidden'});
    assert.equal(downloads.length,n);
    assert.equal(await page.locator('#chips .chip').count(),1);
    assert.match(await page.innerText('#chips'),/Vorher.txt/);
    assert.equal(await page.inputValue('#t'),'Meine Frage dazu');
    assert.ok(!requests.includes('/api/chat'));
  });
}

test('Closing the Drive dialog cancels a download and leaves no pending attachment',async t=>{
  const {page}=await driveChat(t,{mobile:true});
  const continued=Promise.withResolvers();
  await page.route('https://www.googleapis.com/drive/v3/files/**',async route=>{
    await continued.promise;
    await route.fulfill({headers:{'access-control-allow-origin':base},json:{name:'Abgebrochen',mimeType:'text/plain'}});
  });
  const sent=page.waitForRequest('https://www.googleapis.com/drive/v3/files/**');
  try{
    await page.tap('#drive-pick');
    await sent;
    await page.tap('#drive-cancel');
  }finally{continued.resolve()}
  assert.equal(await page.locator('#drive-dialog').isVisible(),false);
  assert.equal(await page.locator('#chips .chip').count(),0);
  assert.equal(await page.inputValue('#t'),'Meine Frage dazu');
  assert.equal(await page.locator('#sd').isEnabled(),true);
});

async function openPath(t,{pair=true,mobile=false}={}){
  const {page,queries}=await openChat(t,mobile);
  await search(page,pair?places.map(p=>p.title).join(' → '):places[0].title);
  await page.fill('#t','Wie lang ist der Weg?');
  const press=mobile?'tap':'click';
  await page[press](pair?'[data-place-pair]':'[data-map-hit]');
  const frame=page.frameLocator('#preview-content iframe');
  await frame.locator('#measure')[press]();
  await frame.locator('#path-mode')[press]();
  const map=frame.locator('#map'),reading=frame.locator('#path-reading');
  const put=async(x,y)=>{
    const {width,height}=await map.boundingBox();
    await map[press]({position:{x:width*x,y:height*y}});
  };
  return {page,frame,map,reading,put,queries};
}

test('Four intermediate points make five consecutive segments with a consistent total and unsent draft',async t=>{
  const {page,frame,reading,put,queries}=await openPath(t);
  assert.match(await reading.innerText(),/527 m · 1 Teilstrecke$/);
  for(const [x,y] of [[.25,.25],[.38,.67],[.52,.23],[.69,.55]])await put(x,y);
  const measured=await reading.innerText();
  assert.match(measured,/^Gesamt ca\. .* · 5 Teilstrecken$/);
  assert.equal(await frame.locator('.waypoint').count(),4);
  await frame.locator('summary').click();
  await frame.locator('#path-legs li').first().waitFor();
  const legs=await frame.locator('#path-legs li').allTextContents();
  assert.deepEqual(legs.map(s=>s.split('→')[0].trim()),['A','1','2','3','4']);
  const distances=await frame.locator('#path-legs span').allInnerTexts();
  const inMetres=s=>parseFloat(s.replace(',','.'))*(s.endsWith('km')?1000:1);
  const total=inMetres(measured.split(' · ')[0].replace('Gesamt ca. ',''));
  assert.ok(total>527);
  assert.ok(Math.abs(total-distances.reduce((sum,s)=>sum+inMetres(s),0))<=8);
  await frame.locator('#copy-point').click();
  await page.locator('#file-preview').waitFor({state:'hidden'});
  const draft=await page.inputValue('#t');
  assert.ok(draft.startsWith('Wie lang ist der Weg?\n\nManuell gemessener Weg: '+measured.replace('Gesamt ','')));
  assert.match(draft,/A · Semperoper Dresden: 51\.05450, 13\.73520/);
  assert.match(draft,/B · Frauenkirche Dresden: 51\.05190, 13\.74150/);
  assert.equal((draft.match(/Punkt \d+:/g)||[]).length,4);
  assert.deepEqual([...draft.matchAll(/\(\+([^)]+)\)/g)].map(m=>m[1]),distances);
  assert.equal(await page.locator('.w.u, .w .u').count(),1);
  assert.deepEqual(queries,places.map(p=>p.title));
});

test('Single start on a phone supports more than five segments, undo and reset',async t=>{
  const {page,frame,reading,put}=await openPath(t,{pair:false,mobile:true});
  assert.equal(await frame.locator('#copy-point').isDisabled(),true);
  assert.equal(await frame.locator('#path-add').isDisabled(),true);
  for(const [x,y] of [[.25,.28],[.48,.21],[.72,.26],[.81,.42],[.70,.63],[.34,.74]])await put(x,y);
  assert.match(await reading.innerText(),/6 Teilstrecken/);
  assert.equal(await frame.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await frame.locator('#path-undo').tap();
  assert.match(await reading.innerText(),/5 Teilstrecken/);
  assert.equal(await frame.locator('.waypoint').count(),5);
  await frame.locator('#path-clear').tap();
  assert.match(await reading.innerText(),/Start bei A/);
  assert.equal(await frame.locator('#copy-point').isDisabled(),true);
  assert.equal(await frame.locator('#path-undo').isDisabled(),true);
  assert.equal(await frame.locator('.waypoint').count(),0);
  await put(.5,.2);
  assert.match(await reading.innerText(),/1 Teilstrecke$/);
  await frame.locator('#copy-point').tap();
  await page.locator('#file-preview').waitFor({state:'hidden'});
  const draft=await page.inputValue('#t');
  assert.match(draft,/1 Teilstrecke\nA · Semperoper Dresden: .*\nPunkt 1: /);
  assert.doesNotMatch(draft,/B · /);
});

test('Dragging a waypoint recalculates both adjoining segments and keeps the path when switching modes',async t=>{
  const {page,frame,reading,put}=await openPath(t);
  await put(.42,.27);
  const before=await reading.innerText();
  const box=await frame.locator('.waypoint').boundingBox();
  await page.mouse.move(box.x+13,box.y+13);
  await page.mouse.down();
  await page.mouse.move(box.x+20,box.y+190,{steps:10});
  await page.mouse.up();
  const after=await reading.innerText();
  assert.notEqual(after,before);
  assert.match(after,/2 Teilstrecken/);
  await frame.locator('#direct-mode').click();
  assert.equal(await frame.locator('.waypoint').count(),0);
  await frame.locator('#reading').waitFor();
  await frame.locator('#path-mode').click();
  await page.keyboard.press('Escape');
  await frame.locator('#measure-panel').waitFor({state:'hidden'});
  await page.keyboard.press('m');
  await page.keyboard.press('Home');
  assert.equal(await reading.innerText(),after);
  assert.equal(await frame.locator('.waypoint').count(),1);
  await frame.locator('#path-undo').click();
  assert.match(await reading.innerText(),/527 m · 1 Teilstrecke$/);
});

test('Keyboard waypoints cannot double count an unchanged crosshair position',async t=>{
  const {page,frame,reading,map}=await openPath(t);
  await map.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.equal(await frame.locator('.waypoint').count(),1);
  await page.keyboard.press('ArrowRight');
  await frame.locator('#path-add:enabled').waitFor();
  await frame.locator('#path-add').click();
  assert.match(await reading.innerText(),/3 Teilstrecken/);
  await page.keyboard.press('Backspace');
  assert.match(await reading.innerText(),/2 Teilstrecken/);
  await page.keyboard.press('Backspace');
  assert.match(await reading.innerText(),/527 m · 1 Teilstrecke$/);
});

test('Five sections remain connected after panning, zooming and fitting on a small screen',async t=>{
  const {page,frame,reading,put}=await openPath(t,{mobile:true});
  await page.setViewportSize({width:360,height:720});
  for(const [x,y] of [[.35,.17],[.53,.28],[.31,.45],[.69,.55]])await put(x,y);
  const measured=await reading.innerText();
  assert.match(measured,/5 Teilstrecken$/);
  await frame.locator('#places button').last().tap();
  await frame.locator('#fit').tap();
  await frame.locator('#path-reading').tap();
  await frame.locator('#path-legs li').last().waitFor();
  assert.equal(await frame.locator('#path-legs li').count(),5);
  assert.equal(await reading.innerText(),measured);
  const path=frame.locator('.leaflet-overlay-pane path').last();
  assert.equal(((await path.getAttribute('d')).match(/L/g)||[]).length,5);
  assert.equal(await frame.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await frame.locator('#path-clear').tap();
  assert.match(await reading.innerText(),/527 m · 1 Teilstrecke$/);
  assert.equal(await frame.locator('#path-legs li').count(),1);
});

test('Calendar config needs only a public client ID and Nemo authentication',async()=>{
  const read=(password,env)=>fixtureFetch(new Request(base+'/api/calendar-config',
    {headers:{cookie:password==='test'?ownerCookie:''}}),{APP_PASSWORD:'test',...env});
  assert.equal((await read('wrong',googleEnv)).status,401);
  assert.deepEqual(await (await read('test',{})).json(),{enabled:false});
  assert.equal((await read('test',{GOOGLE_CLIENT_ID:'invalid'})).status,400);
  const config=await read('test',{GOOGLE_CLIENT_ID:googleEnv.GOOGLE_CLIENT_ID,GOOGLE_CLIENT_SECRET:'never-return'});
  assert.deepEqual(await config.json(),{enabled:true,clientId:googleEnv.GOOGLE_CLIENT_ID});
});

test('Calendar demo on mobile keeps the existing draft and requires a selection',async t=>{
  const {page,requests}=await openChat(t,true);
  await page.route(base+'/api/calendar-config',r=>r.fulfill({json:{enabled:false}}));
  await page.fill('#t','Plane meinen Tag');
  await page.tap('#toolsToggle');
  await page.tap('#calendar-tool');
  await page.tap('#calendar-demo');
  assert.equal(await page.isDisabled('#calendar-add'),true);
  await page.locator('#calendar-events label').filter({hasText:'Sport'}).tap();
  await page.tap('#calendar-add');
  const draft=await page.inputValue('#t');
  assert.ok(draft.startsWith('Plane meinen Tag'));
  assert.match(draft,/Beispieltermine/);
  assert.match(draft,/Sport/);
  assert.doesNotMatch(draft,/Projekttag|Teambesprechung/);
  assert.ok(!requests.includes('/api/chat'));
});

test('Calendar handles DST, all-day dates, recurring instances, pagination and cancellation',async t=>{
  const {page,requests}=await openChat(t,false,undefined,'Europe/Berlin');
  const pages=[];
  await page.route(base+'/api/calendar-config',r=>r.fulfill({json:{enabled:true,clientId:googleEnv.GOOGLE_CLIENT_ID}}));
  await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'text/javascript',body:`
    window.google={accounts:{oauth2:{
      initTokenClient(o){window.grant=[o.scope,o.include_granted_scopes];return {requestAccessToken(){o.callback({access_token:'test-only'})}}},
      hasGrantedAllScopes(){return true}
    }}};
  `}));
  await page.route('https://www.googleapis.com/calendar/v3/calendars/primary/events**',route=>{
    const req=route.request(),headers={'access-control-allow-origin':base,'access-control-allow-headers':'authorization'};
    if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
    const p=new URL(req.url()).searchParams;
    pages.push(p);
    return route.fulfill({headers,json:p.has('pageToken')?{items:[
      {summary:'Serie A',recurringEventId:'r',start:{dateTime:'2026-03-29T08:00:00Z'},end:{dateTime:'2026-03-29T09:00:00Z'}},
      {status:'cancelled',summary:'Entfällt',start:{date:'2026-03-29'},end:{date:'2026-03-30'}}
    ]}:{nextPageToken:'two',items:[
      {summary:'<b>Frei</b>',start:{date:'2026-03-29'},end:{date:'2026-03-30'}}
    ]}});
  });
  await page.fill('#t','Mein Plan');
  await page.click('#toolsToggle');
  await page.click('#calendar-tool');
  await page.fill('#calendar-from','2026-03-29');
  await page.fill('#calendar-to','2026-03-29');
  await page.click('#calendar-load');
  await page.locator('#calendar-events label').nth(1).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.grant),['https://www.googleapis.com/auth/calendar.events.owned.readonly',false]);
  assert.equal(pages[0].get('timeMin'),'2026-03-28T23:00:00.000Z');
  assert.equal(pages[0].get('timeMax'),'2026-03-29T22:00:00.000Z');
  assert.equal(pages[0].get('singleEvents'),'true');
  assert.equal(pages[1].get('pageToken'),'two');
  assert.equal(await page.locator('#calendar-events b').count(),0);
  const text=await page.textContent('#calendar-events');
  assert.match(text,/<b>Frei<\/b>/);
  assert.match(text,/ganztägig/);
  assert.match(text,/10:00.*Serie/);
  assert.doesNotMatch(text,/30\.03|Entfällt/);
  await page.locator('#calendar-events input').first().check();
  await page.fill('#calendar-to','2026-04-30');
  assert.equal(await page.isVisible('#calendar-add'),false);
  await page.click('#calendar-load');
  assert.match(await page.textContent('#calendar-status'),/31 Tage/);
  assert.equal(pages.length,2);
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#t'),'Mein Plan');
  assert.ok(!requests.includes('/api/chat'));
});

async function gmailChat(t,{demo=false,deny=false,hold=false,mode=""}={}){
  const rounds=[];
  const {page,requests}=await openChat(t,demo,(params,route)=>{
    rounds.push(params);
    return route.fulfill(answer({content:'Mein Antwortentwurf'}));
  });
  const api=[],drafts=[],leaks=[],images=[];
  page.on('request',req=>{
    if(req.url().includes('tracker.invalid'))images.push(req.url());
    if(req.url().startsWith(base)&&JSON.stringify([req.headers(),req.url(),req.postData()]).includes('mail-test-token'))leaks.push(req.url());
  });
  const config=env=>fixtureFetch(new Request(base+'/api/gmail-config',{headers:{cookie:ownerCookie}}),env);
  assert.equal((await fixtureFetch(new Request(base+'/api/gmail-config'),googleEnv)).status,401);
  assert.deepEqual(await (await config(googleEnv)).json(),{enabled:true,clientId:googleEnv.GOOGLE_CLIENT_ID});
  await page.route(base+'/api/gmail-config',async r=>r.fulfill({json:await (await config(demo?{APP_PASSWORD:'test'}:googleEnv)).json()}));
  await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'text/javascript',body:`
    window.google={accounts:{oauth2:{
      initTokenClient(o){window.grant=[o.scope,o.include_granted_scopes];return {requestAccessToken(){o.callback({access_token:'mail-test-token'+(o.scope.endsWith('compose')?'-compose':'')})}}},
      hasGrantedAllScopes(r,s){return ${!deny}&&(!s.endsWith('compose')||${mode!=='denied'})}
    }}};
  `}));
  await page.route('https://gmail.googleapis.com/**',async route=>{
    const req=route.request(),headers={'access-control-allow-origin':base,'access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST'};
    if(req.method()==='OPTIONS')return route.fulfill({headers,status:204});
    const url=new URL(req.url()),p=url.searchParams;
    api.push([req.method(),req.headers().authorization,p]);
    const id=url.pathname.split('/').pop();
    function send(json){return route.fulfill({headers,json})}
    if(id==='profile')return send({emailAddress:mode==='mismatch'&&req.headers().authorization.endsWith('-compose')?'wrong@example.org':'me@example.org'});
    if(id==='drafts'){
      drafts.push(req.postDataJSON());
      if(mode==='unknown')return route.abort();
      return send({id:'draft1'});
    }
    if(id==='messages'){
      if(p.get('q')==='leer')return send({});
      if(p.has('pageToken'))return send({messages:[{id:'three'}]});
      return send({messages:[{id:'one'},{id:'two'}],nextPageToken:'next'});
    }
    if(p.get('format')==='metadata')return send({id,internalDate:'1701000000000',payload:{headers:[
      {name:'From',value:'Team <team@example.org>'},{name:'Subject',value:'Termin '+id}
    ]}});
    if(hold)return new Promise(resolve=>page.once('close',resolve));
    const part=(mimeType,s)=>({mimeType,body:{data:Buffer.from(s).toString('base64url')}});
    const html=part('text/html','<style>hidden</style><p>Hallo &amp; Willkommen!</p><img src="https://tracker.invalid/image"><script>window.injected=true</script>');
    return send({threadId:'thread123',payload:{headers:[
      {name:'Reply-To',value:'Antwort <reply@example.org>'},{name:'Message-ID',value:'<abc@example.org>'},
      {name:'References',value:'<old@example.org>'}],mimeType:'multipart/mixed',parts:[
      {...part('text/plain','SECRET ATTACHMENT'),filename:'privat.txt'},
      {mimeType:'multipart/alternative',parts:id==='two'?[html]:[html,part('text/plain','Grüße aus Dresden!')]}
    ]}});
  });
  await page.fill('#t','Bitte kurz halten.');
  await page.click('#toolsToggle');
  await page.click('#gmail-tool');
  await page.click(demo?'#gmail-demo':'#gmail-login');
  return {page,requests,api,drafts,leaks,images,rounds};
}

async function openReply(page){
  await page.locator('#gmail-list button').first().click();
  await page.click('#gmail-compose');
}

test('Gmail mobile example reviews locally without touching chat or sending',async t=>{
  const {page,api,requests}=await gmailChat(t,{demo:true});
  await openReply(page);
  assert.equal(await page.inputValue('#gmail-to'),'lea@example.org');
  assert.ok(await page.locator('#gmail-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.fill('#gmail-text','Ich bin dabei.');
  await page.click('#gmail-check');
  await page.click('#gmail-save');
  await page.getByText(/Beispiel abgeschlossen/).waitFor();
  await page.click('#gmail-done');
  assert.equal(await page.inputValue('#gmail-text'),'');
  assert.equal(await page.inputValue('#t'),'Bitte kurz halten.');
  assert.equal(api.length,0);
  assert.ok(!requests.includes('/api/chat'));
});

test('Gmail single approved draft uses verified account, UTF-8 reply headers and no send',async t=>{
  const {page,api,drafts,leaks}=await gmailChat(t);
  const prompts=[];
  await page.route(base+'/api/chat',route=>{
    prompts.push(route.request().postDataJSON());
    return route.fulfill({json:{choices:[{message:{content:'Danke!\nGrüße 👋'}}]}});
  });
  await openReply(page);
  assert.equal(await page.inputValue('#gmail-to'),'reply@example.org');
  await page.fill('#gmail-text','Mein Text');
  await page.fill('#gmail-instructions','Kurz');
  await page.click('#gmail-generate');
  await page.waitForSelector('#gmail-use');
  assert.equal(await page.inputValue('#gmail-text'),'Mein Text');
  assert.equal(prompts.length,1);
  assert.ok(!prompts[0].tools);
  assert.deepEqual(JSON.parse(prompts[0].messages[1].content),{subject:'Termin one',text:'Grüße aus Dresden!',wishes:'Kurz',originalDraft:'Mein Text'});
  await page.click('#gmail-use');
  await page.click('#gmail-check');
  await page.click('#gmail-revise');
  assert.equal(await page.inputValue('#gmail-text'),'Danke!\nGrüße 👋');
  await page.fill('#gmail-text','Danke!\nGrüße 👋 an alle');
  await page.click('#gmail-check');
  await page.waitForSelector('#gmail-save');
  assert.equal(await page.textContent('#gmail-review-body'),'Danke!\nGrüße 👋 an alle');
  assert.equal(drafts.length,0);
  assert.match(await page.evaluate(()=>window.grant[0]),/readonly$/);
  await page.locator('#gmail-save').evaluate(el=>{el.click();el.click()});
  await page.waitForSelector('#gmail-done');
  assert.match(await page.textContent('#gmail-draft-status'),/gespeichert/);
  assert.deepEqual(await page.evaluate(()=>window.grant),['https://www.googleapis.com/auth/gmail.compose',false]);
  assert.equal(api.filter(([method])=>method!=='GET').length,1);
  assert.equal(api.at(-1)[1],'Bearer mail-test-token-compose');
  assert.equal(drafts.length,1);
  const {message}=drafts[0];
  assert.equal(message.threadId,'thread123');
  assert.match(message.raw,/^[a-zA-Z0-9_-]+$/);
  const [headers,content]=Buffer.from(message.raw,'base64url').toString().split('\r\n\r\n');
  assert.match(headers,/^From: me@example.org\r\nTo: reply@example.org\r\n/);
  assert.match(headers,/In-Reply-To: <abc@example.org>\r\nReferences: <old@example.org>\r\n <abc@example.org>/);
  assert.equal(Buffer.from(headers.match(/Subject: =\?UTF-8\?B\?(.+?)\?=/)[1],'base64').toString(),'Termin one');
  assert.equal(Buffer.from(content,'base64').toString(),'Danke!\r\nGrüße 👋 an alle');
  assert.deepEqual(leaks,[]);
  assert.equal(await page.inputValue('#t'),'Bitte kurz halten.');
});

for(const mode of ['denied','mismatch','unknown']){
  test('Gmail draft protects review on '+mode,async t=>{
    const {page,drafts,leaks}=await gmailChat(t,{mode});
    await openReply(page);
    await page.fill('#gmail-to','a@example.org,b@example.org');
    await page.fill('#gmail-text','Entwurf');
    await page.click('#gmail-check');
    assert.ok(await page.isHidden('#gmail-save'));
    await page.fill('#gmail-to','other@example.org');
    await page.click('#gmail-check');
    await page.click('#gmail-save');
    await page.waitForSelector('#gmail-draft-status[data-error]');
    if(mode==='unknown'){
      assert.equal(drafts.length,1);
      assert.equal(drafts[0].message.threadId,undefined);
      assert.doesNotMatch(Buffer.from(drafts[0].message.raw,'base64url').toString(),/In-Reply-To/);
      assert.ok(await page.isHidden('#gmail-save'));
      assert.match(await page.textContent('#gmail-draft-status'),/unbestätigt/);
    }else{
      assert.equal(drafts.length,0);
      assert.match(await page.textContent('#gmail-draft-status'),mode==='denied'?/Keine Freigabe/:/Anderes Google-Konto/);
      await page.click('#gmail-revise');
      assert.equal(await page.inputValue('#gmail-text'),'Entwurf');
    }
    assert.deepEqual(leaks,[]);
  });
}

test('Gmail demo on mobile searches and prepares an unsent reply',async t=>{
  const {page,requests,api,rounds}=await gmailChat(t,{demo:true});
  await page.fill('#gmail-query','Workshop');
  await page.press('#gmail-query','Enter');
  assert.equal(await page.locator('#gmail-list button').count(),1);
  await page.tap('#gmail-list button');
  await page.tap('#gmail-reply');
  const draft=await page.inputValue('#t');
  assert.ok(draft.startsWith('Bitte kurz halten.'));
  assert.match(draft,/Antwortentwurf/);
  assert.match(draft,/Beispiel-E-Mail/);
  assert.match(draft,/> Workshop in Dresden/);
  assert.doesNotMatch(draft,/Agenda/);
  assert.equal(api.length,0);
  assert.ok(!requests.includes('/api/chat'));
  await page.click('#sd');
  await page.getByText('Mein Antwortentwurf',{exact:true}).waitFor();
  assert.equal(rounds.length,1);
  assert.ok(!rounds[0].tools?.length);
});

test('Gmail reads headers first, paginates, searches and imports only previewed text',async t=>{
  const {page,api,requests,leaks,images}=await gmailChat(t);
  const rows=page.locator('#gmail-list button');
  await rows.nth(1).waitFor();
  assert.deepEqual(await page.evaluate(()=>window.grant),['https://www.googleapis.com/auth/gmail.readonly',false]);
  assert.equal(api[0][2].get('q'),'in:inbox');
  assert.equal(api[1][2].get('format'),'metadata');
  assert.deepEqual(api[1][2].getAll('metadataHeaders'),['From','Subject']);
  await page.click('#gmail-more');
  await rows.nth(2).waitFor();
  assert.equal(api[3][2].get('pageToken'),'next');
  await page.fill('#gmail-query','leer');
  await page.press('#gmail-query','Enter');
  await page.getByText('Keine Treffer',{exact:true}).waitFor();
  await page.fill('#gmail-query','from:team@example.org');
  await page.press('#gmail-query','Enter');
  await rows.nth(1).click();
  await page.locator('#gmail-body').waitFor();
  assert.equal(api[6][2].get('q'),'from:team@example.org');
  assert.equal((await page.textContent('#gmail-body')).trim(),'Hallo & Willkommen!');
  assert.equal(await page.locator('#gmail-body *').count(),0);
  await page.click('#gmail-back');
  await rows.first().click();
  await page.click('#gmail-add');
  const draft=await page.inputValue('#t');
  assert.match(draft,/Grüße aus Dresden!/);
  assert.doesNotMatch(draft,/SECRET|Willkommen|mail-test-token/);
  assert.ok(api.every(([method,auth])=>method==='GET'&&auth==='Bearer mail-test-token'));
  assert.deepEqual(images,[]);assert.deepEqual(leaks,[]);
  assert.equal(await page.evaluate(()=>window.injected),undefined);
  assert.ok(!requests.includes('/api/chat'));
});

test('Gmail denial leaves a draft untouched and blocks mailbox access',async t=>{
  const {page,api}=await gmailChat(t,{deny:true});
  await page.locator('#gmail-status[data-error]').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(api.length,0);
  assert.equal(await page.inputValue('#t'),'Bitte kurz halten.');
});

test('Gmail closes during a pending preview without copying or retaining messages',async t=>{
  const {page}=await gmailChat(t,{hold:true});
  await page.locator('#gmail-list button').first().click();
  await page.getByText('Nachricht wird geladen …',{exact:true}).waitFor();
  await page.click('#gmail-close');
  assert.equal(await page.inputValue('#t'),'Bitte kurz halten.');
  assert.equal(await page.textContent('#gmail-list'),'');
  assert.equal(await page.textContent('#gmail-body'),'');
});

const ghCommit='a'.repeat(40),ghRoot='b'.repeat(40),ghFolder='c'.repeat(40),ghFile='d'.repeat(40),ghText='e'.repeat(40);
const ghEntry=(path,sha,type='blob',size=50)=>({path,sha,type,size,mode:type==='tree'?'040000':'100644'});
const ghEnv={APP_PASSWORD:'test'};
function ghRequest(body,password='test'){
  return new Request(base+'/api/github',{method:'POST',headers:{cookie:password==='test'?ownerCookie:'','content-type':'application/json'},body:JSON.stringify(body)});
}
function ghService(t){
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const u=new URL(url);
    calls.push({url,init});
    assert.equal(u.origin,'https://api.github.com');
    if(u.pathname.endsWith('/access_tokens'))return Response.json({token:'installation-test-token'});
    if(u.pathname.includes('/limit/'))return new Response('',{status:403,headers:{'x-ratelimit-remaining':'0'}});
    if(u.pathname.includes('/denied/'))return new Response('private details',{status:404});
    if(u.pathname.endsWith('/commits'))return Response.json([{sha:ghCommit,commit:{tree:{sha:ghRoot},message:'Demo Build\ndetails'}}]);
    if(u.pathname.endsWith('/git/trees/'+ghRoot))return Response.json({sha:ghRoot,tree:[
      ghEntry('README.md',ghText),ghEntry('src',ghFolder,'tree'),ghEntry('archive.bin','f'.repeat(40),'blob',600000),
      {...ghEntry('symlink',ghFile),mode:'120000'}
    ]});
    if(u.pathname.endsWith('/git/trees/'+ghFolder))return Response.json({sha:ghFolder,tree:[ghEntry('hello.html',ghFile)]});
    if(u.pathname.endsWith('/git/blobs/'+ghFile))return new Response('<script>window.injected=true</script> Grüße');
    if(u.pathname.endsWith('/git/blobs/'+ghText))return new Response('# Read me');
    if(u.pathname.includes('/git/blobs/'))return new Response(new Uint8Array([0,5,222]));
    if(u.pathname.endsWith('/Demo'))return Response.json({default_branch:'main'});
    return new Response('unexpected',{status:500});
  });
  return calls;
}

test('GitHub validates requests, limits access and reports binary files and quota errors',async t=>{
  const calls=ghService(t);
  const read=(params,password)=>fixtureFetch(ghRequest({repo:'org/Demo',action:'open',...params},password),ghEnv);
  assert.equal((await read({},'wrong')).status,401);
  for(const params of [{repo:'bad/..'},{action:'write'},{action:'tree',oid:'../other'},{branch:'one two'}]){
    assert.equal((await read(params)).status,400);
  }
  assert.equal(calls.length,0);
  assert.equal((await read({action:'file',oid:'1'.repeat(40)})).status,415);
  assert.equal((await read({repo:'limit/Demo'})).status,429);
  const denied=await read({repo:'denied/Demo'});
  assert.equal(denied.status,404);
  assert.doesNotMatch(await denied.text(),/private details/);
  const opened=await read({branch:'feature/ui'});
  assert.equal(opened.status,200);
  assert.equal(new URL(calls.at(-2).url).searchParams.get('sha'),'feature/ui');
  assert.ok(calls.every(({init})=>!init.headers.Authorization&&init.redirect==='manual'&&!init.method));
});

test('GitHub App signs the request and limits the token to one allowed repository and read access',async t=>{
  const calls=ghService(t);
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  for(const type of ['pkcs1','pkcs8']){
    calls.length=0;
    const env={...ghEnv,GITHUB_CLIENT_ID:'test-client',GITHUB_INSTALLATION_ID:'123',
      GITHUB_REPOSITORIES:'org/Demo',GITHUB_PRIVATE_KEY:privateKey.export({format:'pem',type})};
    const res=await fixtureFetch(ghRequest({repo:'org/Demo',action:'open'}),env);
    assert.equal(res.status,200);
    assert.doesNotMatch(await res.text(),/installation-test-token|PRIVATE KEY/);
    const signed=calls[0];
    assert.equal(signed.url,'https://api.github.com/app/installations/123/access_tokens');
    assert.equal(signed.init.method,'POST');
    assert.deepEqual(JSON.parse(signed.init.body),{repositories:['Demo'],permissions:{contents:'read'}});
    const [header,data,sig]=signed.init.headers.Authorization.slice(7).split('.');
    assert.ok(verify('RSA-SHA256',Buffer.from(header+'.'+data),publicKey,Buffer.from(sig,'base64url')));
    assert.equal(JSON.parse(Buffer.from(data,'base64url')).iss,'test-client');
    assert.ok(calls.slice(1).every(({init})=>init.headers.Authorization==='Bearer installation-test-token'&&!init.method));
    calls.length=0;
    await fixtureFetch(ghRequest({repo:'other/Demo',action:'open'}),env);
    assert.ok(calls.length>0&&calls.every(({init})=>!init.headers.Authorization));
  }
});

async function githubChat(t,mobile=false){
  const rounds=[];
  const {page,requests}=await openChat(t,mobile,(params,route)=>{
    rounds.push(params);return route.fulfill(answer({content:'Analyse abgeschlossen.'}));
  });
  const calls=ghService(t);
  await page.route(base+'/api/github',async r=>{
    const req=r.request();
    const res=await fixtureFetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()}),ghEnv);
    await r.fulfill({status:res.status,json:await res.json()});
  });
  await page.fill('#t','Erkläre die Dateien.');
  await page.click('#toolsToggle');await page.click('#github-tool');
  await page.fill('#gh-repo','https://github.com/org/Demo.git');
  await page.click('#gh-form button');
  await page.locator('#gh-browser').waitFor();
  return {page,requests,calls,rounds};
}

test('GitHub pins the commit, navigates folders and imports only selected text into a draft',async t=>{
  const {page,requests,calls,rounds}=await githubChat(t);
  assert.equal(await page.textContent('#gh-label'),'org/Demo · main');
  assert.equal(await page.getAttribute('#gh-commit','href'),'https://github.com/org/Demo/commit/'+ghCommit);
  const row=name=>page.locator('#gh-list button').filter({hasText:name});
  assert.equal(await row('symlink').isDisabled(),true);
  await row('src').click();await row('hello.html').click();
  await page.locator('#gh-pick').waitFor();
  assert.match(await page.textContent('#gh-code'),/<script>/);
  assert.equal(await page.evaluate(()=>window.injected),undefined);
  assert.equal(await page.getAttribute('#gh-link','href'),'https://github.com/org/Demo/blob/'+ghCommit+'/src/hello.html');
  await page.click('#gh-pick');await page.getByRole('button',{name:'Start',exact:true}).click();
  await row('README.md').click();await page.click('#gh-pick');
  assert.equal(await page.locator('#gh-selection button').count(),2);
  assert.equal(calls.filter(c=>c.url.includes('/commits?')).length,1);
  assert.ok(calls.some(c=>c.url.endsWith('/git/trees/'+ghFolder)));
  await page.click('#gh-add');
  assert.equal(await page.inputValue('#t'),'Erkläre die Dateien.');
  assert.equal(await page.locator('#chips .chip').count(),2);
  assert.ok(!requests.includes('/api/chat'));
  await page.click('#sd');await page.getByText('Analyse abgeschlossen.',{exact:true}).waitFor();
  assert.equal(rounds.length,1);assert.ok(!rounds[0].tools?.length);
  const sent=JSON.stringify(rounds[0].messages);
  assert.ok(sent.includes('org/Demo@'+ghCommit+'/src/hello.html'));
  assert.ok(sent.includes('Grüße')&&sent.includes('# Read me'));
  assert.ok(!sent.includes('archive.bin'));
});

test('GitHub on mobile skips oversized files, clears selections on close and preserves the draft',async t=>{
  const {page,calls}=await githubChat(t,true);
  const count=calls.length;
  await page.getByText('archive.bin',{exact:true}).tap();
  assert.match(await page.textContent('#gh-status'),/512 KiB/);
  assert.equal(calls.length,count);
  await page.getByText('README.md',{exact:true}).tap();await page.tap('#gh-pick');
  assert.ok(await page.locator('#github-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await page.tap('#gh-close');
  assert.equal(await page.inputValue('#t'),'Erkläre die Dateien.');
  assert.equal(await page.locator('#chips .chip').count(),0);
  assert.equal(await page.textContent('#gh-code'),'');
  assert.equal(await page.textContent('#gh-list'),'');
});

function connectedGitHub(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const env={APP_PASSWORD:'test',GITHUB_CLIENT_ID:'nemo-app',GITHUB_CLIENT_SECRET:'test-secret',NVIDIA_API_KEY:'model-test',
    DB:{prepare(sql){
      const stmt=db.prepare(sql);
      return {run:()=>({meta:stmt.run()}),bind(...args){return {first:()=>stmt.get(...args),run:()=>({meta:stmt.run(...args)})}}};
    }}};
  const calls=[],writes=[],errors=[];
  const opts={changed:false,readOnly:false,conflict:false};
  const token='ghu_test_only';
  let verifier;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const u=new URL(url),p=u.pathname;
    calls.push(p);
    if(u.hostname==='github.com'&&p==='/login/oauth/access_token'){
      verifier=init.body.get('code_verifier');
      assert.equal(init.body.get('client_secret'),env.GITHUB_CLIENT_SECRET);
      return Response.json({access_token:token,expires_in:28800});
    }
    if(u.hostname==='integrate.api.nvidia.com'){
      const model=JSON.parse(init.body);
      const data=JSON.parse(model.messages[1].content);
      const propose=file=>file.operation==='create'?{content:'Grüße\n'}:file.operation==='delete'?{delete:true,reason:'Test'}:
        {edits:[{before:'alt',after:'neu'}]};
      const result=data.files?{files:data.files.map(f=>({path:f.path,operation:f.operation,...propose(f)})).reverse()}:propose(data);
      if(data.files){
        opts.modelInput=data;
        if(opts.drop)result.files.pop();
        if(opts.unwanted)result.files[0].path='not-requested.js';
        if(opts.decline)result.files.find(f=>f.operation==='delete').delete=false;
      }
      return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
    }
    if(opts.testChecks&&p==='/repos/org/Demo/commits/'+ghFolder+'/check-runs'){
      assert.equal(init.headers.Authorization,undefined);assert.equal(init.headers.authorization,undefined);
      return Response.json({check_runs:[{head_sha:ghFolder,name:'Workers Builds: Test',status:'completed',conclusion:'success'}]});
    }
    if(u.origin!=='https://api.github.com'||init.headers.Authorization!=='Bearer '+token)errors.push(url);
    if(p==='/user')return Response.json({login:'nemo-tester'});
    if(p==='/user/installations')return Response.json({installations:[{id:7,permissions:{contents:opts.readOnly?'read':'write'}}]});
    if(p==='/user/installations/7/repositories')return Response.json({repositories:[{full_name:'org/Demo'}]});
    if(p==='/repos/org/Demo')return Response.json({default_branch:'main'});
    const commit={sha:ghCommit,commit:{tree:{sha:ghRoot},message:'Test'}};
    if(p.endsWith('/commits'))return Response.json([commit]);
    if(p.endsWith('/branches/main'))return Response.json({name:'main',commit:opts.changed?{...commit,sha:ghFolder}:commit});
    if(p.endsWith('/git/trees/'+ghRoot))return Response.json({sha:ghRoot,tree:[ghEntry('README.md',ghText),
      ...(opts.batch?[ghEntry('src',ghFolder,'tree')]:[])]});
    if(p.endsWith('/git/trees/'+ghFolder))return Response.json({sha:ghFolder,tree:[
      ghEntry('page.js',ghFile),ghEntry('old.js',ghText)]});
    if(p.endsWith('/git/blobs/'+ghFile))return new Response('const value="alt";\n');
    if(p.endsWith('/git/blobs/'+ghText))return new Response('alt\n');
    if(p==='/graphql'){
      const {variables}=JSON.parse(init.body);
      if(opts.conflict)return Response.json({errors:[{message:'Expected head oid did not match'}]});
      writes.push(variables.input);return Response.json({data:{createCommitOnBranch:{commit:{oid:ghFolder}}}});
    }
    throw new Error('Unexpected request '+url);
  });
  t.after(()=>assert.deepEqual(errors,[]));
  let cookie='';
  function call(body,endpoint=''){
    return fixtureFetch(new Request(base+'/api/github'+endpoint,{method:'POST',
      headers:{cookie:[ownerCookie,cookie].join('; '),'content-type':'application/json'},body:JSON.stringify(body)}),env);
  }
  const account=body=>call(body,'/account');
  async function connect(){
    const init=await account({action:'login'});
    const auth=new URL((await init.json()).url);
    assert.equal(auth.origin,'https://github.com');
    assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
    const flow=init.headers.get('set-cookie').split(';')[0];
    const callback=state=>fixtureFetch(new Request(auth.searchParams.get('redirect_uri')+'?code=x&state='+state,{headers:{cookie:flow}}),env);
    assert.equal((await callback('invalid')).status,400);
    const res=await callback(auth.searchParams.get('state'));
    assert.equal(res.status,200);
    const session=res.headers.getSetCookie().find(s=>s.startsWith('__Host-nemo-gh='));
    assert.match(session,/Secure; HttpOnly; SameSite=Lax/);
    cookie=session.split(';')[0];
    assert.equal(createHash('sha256').update(verifier).digest('base64url'),auth.searchParams.get('code_challenge'));
    assert.ok(!JSON.stringify(db.prepare('select * from github_sessions').all()).includes(token));
    const status=await (await account({action:'status'})).json();
    assert.equal(status.login,'nemo-tester');
    assert.ok(!JSON.stringify(status).includes(token));
  }
  async function grant(rights){
    const {repos}=await (await account({action:'list'})).json();
    return account({action:'grant',...repos[0],read:true,...rights});
  }
  return {env,connect,grant,account,call,calls,writes,opts,getCookie:()=>cookie};
}

const target19={repo:'org/Demo',branch:'main',path:'README.md',commit:ghCommit,instruction:'Test'};
test('GitHub login checks state and PKCE, grants only selected rights and invalidates logout',async t=>{
  const {connect,grant,account,call,opts}=connectedGitHub(t);
  await connect();
  const open={repo:'org/Demo',action:'open'};
  assert.equal((await call(open)).status,403);
  const forged=await account({action:'grant',name:'org/Demo',ticket:'fake',write:true,read:true});
  assert.equal(forged.status,403);
  opts.readOnly=true;
  const {grants}=await (await grant({edit:true})).json();
  assert.equal(grants['org/demo'].edit,false);
  assert.equal((await call(open)).status,200);
  assert.equal((await call({...open,repo:'org/Other'})).status,403);
  assert.equal((await call({...target19,action:'propose',operation:'edit'})).status,403);
  await grant({read:false});
  assert.equal((await call(open)).status,403);
  await account({action:'logout'});
  assert.equal((await call({...open,connected:true})).status,403);
});

test('GitHub distinguishes creating from overwriting, checks signed diffs and handles concurrent changes',async t=>{
  const {connect,grant,call,writes,opts}=connectedGitHub(t);
  await connect();await grant({create:true});
  const propose=(op,path='README.md')=>call({...target19,action:'propose',operation:op,path});
  assert.equal((await propose('create')).status,409);
  assert.equal((await propose('create','../wrong')).status,400);
  assert.equal((await propose('delete')).status,403);
  const {proposal}=await (await propose('create','new.txt')).json();
  assert.equal(writes.length,0);
  const save={action:'commit',...proposal,confirmed:true};
  assert.equal((await call({...save,text:'changed'})).status,403);
  assert.equal((await call({...save,confirmed:false})).status,403);
  assert.equal((await call({...save,operation:'edit'})).status,403);
  opts.conflict=true;
  assert.equal((await call(save)).status,409);
  opts.conflict=false;
  assert.equal((await call(save)).status,200);
  assert.equal(writes[0].expectedHeadOid,ghCommit);
  assert.equal(Buffer.from(writes[0].fileChanges.additions[0].contents,'base64').toString(),'Grüße\n');
  await grant({delete:true});
  assert.equal((await call(save)).status,403);
  opts.changed=true;assert.equal((await propose('delete')).status,409);
  opts.changed=false;
  const del=await (await propose('delete')).json();
  assert.equal((await call({action:'commit',...del.proposal,confirmed:true})).status,200);
  assert.deepEqual(writes[1].fileChanges,{deletions:[{path:'README.md'}]});
});

async function signedInChat(t){
  const {page}=await openChat(t,true);
  const gh=connectedGitHub(t),{env}=gh;
  const context=page.context();
  const routeWorker=async route=>{
    const req=route.request(),headers=await req.allHeaders();
    const res=await fixtureFetch(new Request(req.url(),{method:req.method(),headers,body:req.postData()||undefined}),env);
    const out=Object.fromEntries(res.headers);
    if(res.headers.has('set-cookie'))out['set-cookie']=res.headers.getSetCookie().join('\n');
    return route.fulfill({status:res.status,headers:out,body:await res.text()});
  };
  await page.route(base+'/api/github**',routeWorker);
  await context.route(base+'/api/github/callback**',routeWorker);
  await context.route('https://github.com/login/oauth/authorize**',async r=>{
    const q=new URL(r.request().url()).searchParams;
    return r.fulfill({contentType:'text/html',body:'<a href="'+q.get('redirect_uri')+'?code=x&amp;state='+q.get('state')+'">Authorize</a>'});
  });
  await page.tap('#toolsToggle');await page.tap('#github-tool');
  const opened=context.waitForEvent('page');
  await page.tap('#gh-login');
  const popup=await opened;
  popup.setDefaultTimeout(5000);
  await popup.getByText('Authorize').click();
  await popup.getByText(/Du bist angemeldet/).waitFor();
  await popup.close();
  await page.getByText('@nemo-tester').waitFor();
  await page.tap('#gh-list-repos');
  await page.selectOption('#gh-repos','org/Demo');
  return {page,...gh};
}

test('GitHub mobile login, grant, cached read, review, cancel and confirm one change',async t=>{
  const {page,calls,writes}=await signedInChat(t);
  await page.check('#gh-read');await page.check('#gh-change');await page.tap('#gh-grant');
  await page.tap('#gh-form button');
  const row=page.locator('#gh-list button').first();
  await row.tap();await page.locator('#gh-code').waitFor();
  await row.tap();await page.locator('#gh-code').waitFor();
  assert.equal(calls.filter(p=>p.includes('/git/blobs/')).length,1);
  assert.equal(await page.locator('#gh-operation option').count(),1);
  await page.fill('#gh-instruction','Ersetze alt durch neu.');
  await page.tap('#gh-propose');
  await page.locator('#gh-review').waitFor();
  assert.match(await page.textContent('#gh-diff .plus'),/\+neu/);
  assert.match(await page.textContent('#gh-diff .minus'),/-alt/);
  assert.equal(writes.length,0);
  assert.ok(await page.locator('#github-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await page.tap('#gh-save');
  await page.waitForSelector('#notice-dialog[open]');
  assert.equal(await page.locator('#notice-dialog :focus').textContent(),'Abbrechen');
  await page.tap('#notice-cancel');
  assert.equal(writes.length,0);
  await page.tap('#gh-save');await page.tap('#notice-action');
  await page.locator('#gh-result').waitFor();
  assert.equal(writes.length,1);
  assert.equal(await page.getAttribute('#gh-result','href'),'https://github.com/org/Demo/commit/'+ghFolder);
  await page.tap('#gh-logout');await page.locator('#gh-login').waitFor();
});


const multiFiles=[
  {path:'README.md',operation:'edit'},
  {path:'src/page.js',operation:'edit'},
  {path:'src/new.js',operation:'create'},
  {path:'src/old.js',operation:'delete'}
];
const multiInput={action:'propose',repo:'org/Demo',branch:'main',commit:ghCommit,
  instruction:'Aktualisiere die Seite und die Dokumentation gemeinsam.',files:multiFiles};
const allGrants={edit:true,create:true,delete:true};

test('GitHub batch uses one model call, one snapshot, one mutation and only approved paths',async t=>{
  const {connect,grant,call,writes,calls,opts}=connectedGitHub(t);
  opts.batch=true;await connect();await grant(allGrants);
  const preview=await call(multiInput);
  assert.equal(preview.status,200);
  const {proposal,reviews}=await preview.json();
  assert.equal(reviews.length,4);
  assert.deepEqual(proposal.files.map(({path,operation})=>({path,operation})),multiFiles);
  assert.equal(opts.modelInput.files[1].original,'const value="alt";\n');
  assert.equal(opts.modelInput.files[2].original,'');
  assert.ok(reviews[0].hunks[0].lines.includes('+neu'));
  assert.ok(reviews[1].hunks[0].lines.includes('+const value="neu";'));
  assert.equal(reviews[3].reason,'Test');
  for(const path of ['/repos/org/Demo/branches/main','/repos/org/Demo/git/trees/'+ghRoot,
    '/repos/org/Demo/git/trees/'+ghFolder,'/repos/org/Demo/git/blobs/'+ghText,'/v1/chat/completions']){
    assert.equal(calls.filter(p=>p===path).length,1,path);
  }
  assert.equal(writes.length,0);
  const save={action:'commit',...proposal,confirmed:true};
  assert.equal((await call({...save,files:save.files.slice(0,3)})).status,403);
  const changed=structuredClone(save);
  changed.files[2].text='Ungeprüft';
  assert.equal((await call(changed)).status,403);
  await grant({edit:true,create:true});
  assert.equal((await call(save)).status,403);
  assert.equal(calls.includes('/graphql'),false);
  await grant(allGrants);
  opts.conflict=true;
  assert.equal((await call(save)).status,409);
  assert.equal(writes.length,0);
  opts.conflict=false;
  assert.equal((await call(save)).status,200);
  assert.equal(writes.length,1);
  const {expectedHeadOid,branch,fileChanges}=writes[0];
  assert.equal(expectedHeadOid,ghCommit);
  assert.equal(branch.branchName,'main');
  assert.deepEqual(fileChanges.deletions,[{path:'src/old.js'}]);
  assert.deepEqual(fileChanges.additions.map(f=>[f.path,Buffer.from(f.contents,'base64').toString()]),
    [['README.md','neu\n'],['src/page.js','const value="neu";\n'],['src/new.js','Grüße\n']]);
});

test('GitHub batch rejects ambiguous scope, incomplete or unrequested model results and refused deletions',async t=>{
  const {connect,grant,call,calls,opts}=connectedGitHub(t);
  opts.batch=true;await connect();await grant({edit:true});
  assert.equal((await call(multiInput)).status,403);
  assert.ok(!calls.some(path=>path.includes('/branches/')));
  await grant(allGrants);
  for(const files of [[],[multiFiles[0],multiFiles[0]],Array.from({length:7},(_,i)=>({path:String(i),operation:'create'})),
    [multiFiles[0],{path:'README.md/index.js',operation:'create'}]]){
    assert.equal((await call({...multiInput,files})).status,400);
  }
  assert.equal((await call({...multiInput,path:'x'})).status,400);
  assert.equal((await call({...multiInput,files:[multiFiles[0],{path:'src/page.js',operation:'create'}]})).status,409);
  assert.equal(calls.includes('/v1/chat/completions'),false);
  for(const key of ['drop','unwanted','decline']){
    opts[key]=true;
    assert.equal((await call(multiInput)).status,422);
    opts[key]=false;
  }
  assert.equal(calls.includes('/graphql'),false);
});

test('GitHub mobile batch retains choices across folders, invalidates a preview and confirms once',async t=>{
  const {page,opts,writes}=await signedInChat(t);
  opts.batch=true;
  for(const id of ['read','change','create','delete'])await page.check('#gh-'+id);
  await page.tap('#gh-grant');await page.tap('#gh-form button');
  const open=name=>page.locator('#gh-list button').filter({hasText:name}).tap();
  const qty=n=>page.locator('#gh-staged-list .gh-row').evaluateAll(rows=>rows.length).then(count=>assert.equal(count,n));
  await open('README.md');await page.tap('#gh-stage');
  await page.fill('#gh-instruction',multiInput.instruction);
  await open('src');await open('page.js');await page.tap('#gh-stage');
  await page.selectOption('#gh-operation','create');
  await page.fill('#gh-target','src/new.js');await page.tap('#gh-stage');
  await open('old.js');await page.selectOption('#gh-operation','delete');await page.tap('#gh-stage');
  await qty(4);
  assert.equal(await page.inputValue('#gh-instruction'),multiInput.instruction);
  await page.tap('#gh-propose');await page.locator('#gh-review').waitFor();
  assert.equal(await page.locator('#gh-diff details').count(),4);
  assert.match(await page.textContent('#gh-diff [data-delete]'),/old\.js/);
  assert.ok(await page.locator('#github-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await page.getByRole('button',{name:'src/old.js aus Commit entfernen'}).tap();
  await qty(3);assert.equal(await page.isVisible('#gh-review'),false);
  assert.equal(writes.length,0);
  await page.tap('#gh-propose');await page.locator('#gh-review').waitFor();
  await page.tap('#gh-save');
  const confirmText=await page.innerText('#notice-dialog[open] #notice-info');
  await page.tap('#notice-action');await page.locator('#gh-result').waitFor();
  assert.match(confirmText,/README\.md/);assert.match(confirmText,/src\/new\.js/);
  assert.doesNotMatch(confirmText,/old\.js/);
  assert.equal(writes.length,1);
  assert.equal(writes[0].fileChanges.additions.length,3);
  assert.equal(writes[0].fileChanges.deletions,undefined);
  await qty(0);
});

// Exercises the bundled Worker and its real SQL with an in-memory D1 substitute.
async function sshFixture(t,ceiling='admin',windows=false,canRemove,canDesktop){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const env={APP_PASSWORD:'test',DB:{
    prepare(sql){
      const bind=(...args)=>({first:()=>db.prepare(sql).get(...args),run:()=>({meta:db.prepare(sql).run(...args)})});
      return {...bind(),bind};
    },
    async batch(stmts){
      db.exec('BEGIN');
      try{const values=stmts.map(stmt=>stmt.run());db.exec('COMMIT');return values}
      catch(e){db.exec('ROLLBACK');throw e}
    }
  }};
  const fetch=req=>fixtureFetch(req,env);
  async function send(path,method='GET',data,status=200,token='test'){
    const response=await fetch(new Request(base+'/api/ssh-'+path,{method,headers:token==='test'?{cookie:ownerCookie}:{authorization:'Bearer '+token},
      body:data?JSON.stringify(data):undefined}));
    const body=await response.json();
    assert.equal(response.status,status,path+' '+JSON.stringify(body));
    return body;
  }
  const {pairing}=await send('resource','POST',null,201);
  const {access,token}=await send('access?pairing='+pairing,'POST',null,201);
  const path='access?pairing='+pairing+'&access='+access;
  const session=crypto.randomUUID();
  const helper=(data,status)=>send('agent','POST',{protocol:2,session,...data},status,token);
  const announce={type:'poll',ceiling,windows,canRemove,canDesktop,programs:[
    {name:'local_zeitzone',label:'Zeitzone',level:'run'},
    {name:'local_config',label:'Konfiguration',level:'admin'}
  ]};
  await helper(announce);
  const catalog=async()=>(await send('resource')).catalog;
  const change=async(mode,status=200,grant)=>send(path,'PATCH',{session,revision:(grant||await catalog()).revision,mode},status);
  async function submit(action,input='',status=201,grant){
    const id=crypto.randomUUID();
    await send('job','POST',{id,action,input,session,revision:(grant||await catalog()).revision},status);
    return id;
  }
  const confirm=job=>helper({type:'confirm',id:job.id,mode:job.mode,revision:job.revision,allowRemoval:job.allowRemoval});
  return {db,fetch,send,path,helper,announce,catalog,change,submit,confirm,session};
}

test('SSH starts read-only, enforces both limits and rejects stale or malformed jobs',async t=>{
  const {helper,send,catalog,change,submit,announce,session}=await sshFixture(t,'run');
  const read=await catalog();
  assert.equal(read.mode,'read');
  assert.deepEqual(read.programs.map(p=>p.name).sort(),['ffmpeg_version','git_version','node_version','pandoc_version','python_version','timezone']);
  for(const name of ['python_math','install_package','local_zeitzone','local_config','sudo'])await submit(name,name==='install_package'?'git':'1',name==='python_math'||name==='install_package'?403:400);
  await submit('local_zeitzone','',403);
  await change('admin',403);
  await change('run');
  await change('admin',409,read);
  await submit('python_math','2+2',409,read);
  const run=await catalog();
  assert.ok(run.programs.some(p=>p.name==='python_math'));
  assert.ok(run.programs.some(p=>p.name==='local_zeitzone'));
  assert.ok(!run.programs.some(p=>p.level==='admin'));
  await submit('local_config','',403);
  await submit('install_package','git',403);
  await submit('local_zeitzone','extra',400);
  await helper({...announce,session:crypto.randomUUID()},409);
  await helper({...announce,protocol:1},426);
  await helper({...announce,ceiling:'admin'},409);
  await send('job','POST',{id:crypto.randomUUID(),session,action:'git_version',input:''},409);
  const id=await submit('python_math','2 + 2');
  await change('read');
  assert.equal((await send('job?id='+id)).state,'cancelled');
  assert.equal((await helper({type:'poll'})).job,null);
});

test('SSH admin confirmation is single use and bound to the current session and grant',async t=>{
  const {db,helper,send,catalog,change,submit,confirm,announce,path}=await sshFixture(t);
  await change('admin');
  for(const [name,value] of [['install_package','--help'],['install_package','a b'],['install_package','foo;id'],
    ['set_timezone','../etc'],['set_hostname','-x'],['local_config','arg']])await submit(name,value,400);
  await submit('shell','',403);
  const id=await submit('install_package','git');
  const {job}=await helper({type:'poll'});
  assert.equal(job.id,id);
  await helper({type:'result',id,revision:job.revision,exitCode:0,stdout:'',stderr:''});
  assert.equal((await send('job?id='+id)).state,'awaiting');
  await change('read');
  assert.equal((await confirm(job)).approved,false);
  assert.equal((await send('job?id='+id)).state,'cancelled');
  await change('admin');
  const next=await submit('set_timezone','Europe/Berlin');
  const task=(await helper({type:'poll'})).job;
  assert.equal((await confirm({...task,revision:job.revision})).approved,false);
  assert.equal((await confirm(task)).approved,true);
  assert.equal((await confirm(task)).approved,false);
  const beat={type:'heartbeat',id:next,revision:task.revision};
  assert.equal((await helper(beat)).active,true);
  assert.equal((await helper({...beat,session:crypto.randomUUID()})).active,false);
  assert.equal((await send('job?id='+next,'DELETE')).cancelled,false);
  await helper({type:'result',id:next,revision:task.revision,exitCode:0,stdout:'ok',stderr:''});
  assert.equal((await send('job?id='+next)).result.stdout,'ok');
  assert.equal((await helper(beat)).active,false);
  db.exec('UPDATE ssh_sessions SET seen=1');
  assert.equal(await catalog(),null);
  await helper(announce);
  assert.equal((await catalog()).mode,'read');
  await change('run');
  await helper({type:'unregister'});
  assert.equal(await catalog(),null);
  await helper({...announce,session:crypto.randomUUID()});
  assert.equal((await catalog()).mode,'read');
  await send(path,'DELETE');
  await helper(announce,401);
  assert.equal(db.prepare('SELECT count(*) n FROM ssh_requests').get().n,0);
});

test('SSH requires an independent removal grant and cancels pending requests on revocation',async t=>{
  const {db,send,helper,path,session,announce,catalog,change,submit,confirm}=await sshFixture(t,'admin',false,true);
  async function set(mode,allowRemoval,status=200){
    return send(path,'PATCH',{session,revision:(await catalog()).revision,mode,allowRemoval},status);
  }
  assert.equal((await catalog()).mode,'read');
  assert.equal((await catalog()).allowRemoval,false);
  await set('read',true,403);
  await set('run',true,403);
  await set('admin+remove',true,400);
  await set('admin','true',400);
  await change('admin');
  assert.ok(!(await catalog()).programs.some(p=>p.name==='remove_package'));
  await submit('remove_package','git',403);
  await set('admin',true);
  await helper(announce);
  const grant=await catalog();
  assert.equal(grant.mode,'admin');
  assert.equal(grant.ceiling,'admin');
  assert.equal(grant.allowRemoval,true);
  assert.ok(grant.programs.some(p=>p.name==='remove_package'));
  for(const name of ['','git curl','git-','--help','git;ls','git\n','../git','git*'])await submit('remove_package',name,400);
  const id=await submit('remove_package','git');
  const {job}=await helper({type:'poll'});
  assert.equal(job.allowRemoval,true);
  assert.equal((await confirm({...job,allowRemoval:false})).approved,false);
  await set('admin',false);
  assert.equal((await confirm(job)).approved,false);
  assert.equal((await send('job?id='+id)).state,'cancelled');
  await submit('remove_package','git',409,grant);
  await submit('remove_package','git',403);
  await set('admin',true);
  await submit('remove_package','git');
  const next=(await helper({type:'poll'})).job;
  assert.equal((await confirm(next)).approved,true);
  assert.equal((await confirm(next)).approved,false);
  await helper({type:'result',id:next.id,revision:next.revision,exitCode:0,stdout:'simuliert',stderr:''});
  await change('read');
  await change('admin');
  assert.equal((await catalog()).allowRemoval,false);
  await set('admin',true);
  db.exec('UPDATE ssh_sessions SET seen=1');
  await helper(announce);
  assert.equal((await catalog()).mode,'read');
  assert.equal((await catalog()).allowRemoval,false);
});

test('SSH older helpers and Windows targets never offer removal',async t=>{
  for(const windows of [true,false]){
    const f=await sshFixture(t,'admin',windows);
    await f.change('admin');
    const grant=await f.catalog();
    assert.equal(grant.canRemove,false);
    await f.send(f.path,'PATCH',{session:f.session,revision:grant.revision,mode:'admin',allowRemoval:true},403);
    await f.submit('remove_package','git',403);
    await f.helper({...f.announce,canRemove:true},409);
  }
});

test('SSH mobile removal switch is separate, persists on reopen and clears on downgrade',async t=>{
  const fixture=await sshFixture(t,'admin',false,true);
  const {page}=await openChat(t,true);
  await page.route(base+'/api/ssh-**',async r=>{
    const req=r.request();
    const res=await fixture.fetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()||undefined}));
    await r.fulfill({status:res.status,json:await res.json()});
  });
  async function open(){
    await page.tap('#toolsToggle');await page.tap('#ssh-tool');
    await page.waitForSelector('#ssh-use-commands:enabled');
  }
  async function save(){
    await page.tap('#ssh-mode-save');
    await page.waitForSelector('#ssh-use-commands:enabled');
  }
  await open();
  assert.equal(await page.isVisible('#ssh-remove-option'),false);
  await page.check('#ssh-levels input[value="admin"]');
  assert.equal(await page.isChecked('#ssh-allow-remove'),false);
  await save();
  assert.equal((await fixture.catalog()).allowRemoval,false);
  await page.check('#ssh-allow-remove');
  await save();
  assert.equal((await fixture.catalog()).allowRemoval,true);
  await page.tap('#ssh-close');
  await open();
  assert.equal(await page.isChecked('#ssh-allow-remove'),true);
  assert.ok(await page.locator('#ssh-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await page.uncheck('#ssh-allow-remove');
  await save();
  assert.equal((await fixture.catalog()).allowRemoval,false);
  await page.check('#ssh-allow-remove');
  await save();
  await page.check('#ssh-levels input[value="read"]');
  await save();
  assert.equal((await fixture.catalog()).allowRemoval,false);
  await page.check('#ssh-levels input[value="admin"]');
  assert.equal(await page.isChecked('#ssh-allow-remove'),false);
});

test('SSH mobile mode selection changes the model tools and supports immediate downgrade',async t=>{
  const fixture=await sshFixture(t);
  const rounds=[];
  const {page}=await openChat(t,true,(params,route)=>{
    rounds.push(params);
    return route.fulfill(answer({content:'Nur ein Test.'}));
  });
  await page.route(base+'/api/ssh-**',async r=>{
    const req=r.request();
    const res=await fixture.fetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()||undefined}));
    await r.fulfill({status:res.status,json:await res.json()});
  });
  async function open(){
    await page.tap('#toolsToggle');await page.tap('#ssh-tool');
    await page.waitForSelector('#ssh-permissions');
    assert.ok(await page.locator('#ssh-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  }
  async function select(mode){
    await page.check('#ssh-levels input[value="'+mode+'"]');
    await page.tap('#ssh-mode-save');
    await page.waitForSelector('#ssh-levels:not([disabled])');
    await page.waitForSelector('#ssh-use-commands:enabled');
    assert.equal((await fixture.catalog()).mode,mode);
  }
  await open();
  assert.equal(await page.inputValue('#ssh-levels input:checked'),'read');
  await select('run');
  await select('admin');
  await page.tap('#ssh-use-commands');
  await page.fill('#t','Welche Programme stehen zur Verfügung?');
  await page.tap('#sd');
  await page.getByText('Nur ein Test.',{exact:true}).waitFor();
  const available=rounds[0].tools.find(t=>t.function.name==='ssh_program').function.parameters.properties.action.enum;
  assert.ok(available.includes('install_package'));
  assert.ok(available.includes('local_config'));
  assert.ok(!available.includes('remove_package'));
  assert.match(rounds[0].messages[0].content,/keinen Terminalcode/);
  await open();
  assert.equal(await page.inputValue('#ssh-levels input:checked'),'admin');
  await select('read');
  await page.tap('#ssh-close');
  await page.fill('#t','Welche Programme stehen per SSH zur Verfügung?');
  await page.tap('#sd');
  await page.getByText('Nur ein Test.',{exact:true}).nth(1).waitFor();
  assert.ok(!rounds.at(-1).tools[0].function.parameters.properties.action.enum.includes('install_package'));
});

test('SSH chat routes JA to the installed Git version and separately authorizes an explicit removal',async t=>{
  const fixture=await sshFixture(t,'admin',false,true);
  await fixture.send(fixture.path,'PATCH',{session:fixture.session,revision:(await fixture.catalog()).revision,mode:'admin',allowRemoval:true});
  const rounds=[],jobs=[];
  const {page}=await openChat(t,false,(params,route)=>{
    rounds.push(params);
    const call=action=>({tool_calls:[{id:'ssh'+rounds.length,type:'function',function:{name:'ssh_program',arguments:JSON.stringify({action,input:'git'})}}]});
    const replies=[call('install_package'),{content:'Git ist installiert. Möchtest du die Version prüfen?'},
      {content:'Git ist aktuell. Soll ich Git deinstallieren?'},{content:'Bitte nenne den Auftrag ausdrücklich.'},
      call('remove_package'),{content:'Paket entfernt.'},{content:'Neues Thema.'}];
    return route.fulfill(answer(replies[rounds.length-1]));
  });
  await page.route(base+'/api/ssh-**',async r=>{
    const req=r.request();
    const res=await fixture.fetch(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postData()||undefined}));
    if(req.url().endsWith('/api/ssh-job')&&req.method()==='POST'&&res.status===201){
      const {job}=await fixture.helper({type:'poll'});
      jobs.push(job);
      assert.equal((await fixture.confirm(job)).approved,true);
      await fixture.helper({type:'result',id:job.id,revision:job.revision,exitCode:0,stdout:'simuliertes Ergebnis',stderr:''});
    }
    await r.fulfill({status:res.status,json:await res.json()});
  });
  await page.fill('#t','Installiere per SSH das Paket git.');
  await page.click('#sd');
  await page.getByText('Git ist installiert. Möchtest du die Version prüfen?',{exact:true}).waitFor();
  assert.deepEqual(jobs.map(j=>[j.action,j.input,j.mode]),[['install_package','git','admin']]);
  assert.match(JSON.stringify(rounds[1].messages),/simuliertes Ergebnis/);
  assert.match(await page.textContent('.a summary'),/Admin .*Paket mit APT installieren.*Exitcode 0/);
  const say=async(text,reply)=>{
    await page.fill('#t',text);await page.click('#sd');
    await page.getByText(reply,{exact:true}).waitFor();
  };
  await fixture.change('read');
  await say('JA','Git ist aktuell. Soll ich Git deinstallieren?');
  assert.deepEqual(jobs.map(j=>[j.action,j.mode]),[['install_package','admin'],['git_version','read']]);
  assert.match(JSON.stringify(rounds[2].messages),/git_version/);
  assert.equal(rounds[2].tools,undefined);
  await fixture.send(fixture.path,'PATCH',{session:fixture.session,revision:(await fixture.catalog()).revision,mode:'admin',allowRemoval:true});
  await say('Ja, bitte!','Bitte nenne den Auftrag ausdrücklich.');
  assert.equal(jobs.length,2);
  assert.equal(rounds[3].tools,undefined);
  await say('Super. Bitte deinstalliere Git wieder','Paket entfernt.');
  assert.deepEqual(rounds[4].tools.map(t=>t.function.name),['ssh_program']);
  assert.deepEqual(jobs.map(j=>[j.action,j.input]),[['install_package','git'],['git_version',''],['remove_package','git']]);
  await say('Schreib ein Gedicht über Dresden','Neues Thema.');
  assert.ok(!rounds.at(-1).tools?.some(t=>t.function.name==='ssh_program'));
});

test('SSH follow-ups stay within the current chat, question, target and explicit tool choice',async t=>{
  const {page}=await openChat(t);
  const scope=await page.evaluate(()=>{
    const request={role:'user',mode:'ssh',content:'Prüfe Git'};
    const reply={role:'assistant',content:'Soll ich die **Git-Version** prüfen?',sshSession:'first'};
    const follow=(content,mode='chat',prior=reply,extra={})=>{
      const m={role:'user',content,mode,...extra};
      return sshContext([request,prior,m],m);
    };
    const newMessage={role:'user',mode:'chat',content:'Ja'};
    return {
      newChat:sshContext([newMessage],newMessage), otherTool:follow('Ja','wiki'),
      attachment:follow('Ja','chat',reply,{docs:[{name:'example'}]}),
      yes:follow('Ja, gerne!'), no:follow('Nein'), topic:follow('Entferne den letzten Absatz'),
      changed:follow('Welche Version von Nemo nutzt du?'),
      unrelated:follow('JA','chat',{role:'assistant',content:reply.content}),
      timezone:follow('Ja','chat',{...reply,content:'Möchtest du die Zeitzone abfragen?'}),
      ambiguous:follow('Ja','chat',{...reply,content:'Möchtest du die Git- oder Python-Version prüfen?'}),
      other:follow('Und Python?'), wrongName:requestedRemoval({content:'Entferne Git'},'curl'),
      negative:requestedRemoval({content:'Bitte Git nicht deinstallieren'},'git'),
      pleaseExplain:requestedRemoval({content:'Wie kann ich Git deinstallieren?'},'git')
    };
  });
  for(const key of ['newChat','otherTool','attachment','no','topic','changed','unrelated'])assert.equal(scope[key],null,key);
  assert.equal(scope.yes.readAction,'git_version');
  assert.equal(scope.yes.session,'first');
  assert.equal(scope.other.followUp,true);
  assert.equal(scope.timezone.readAction,'timezone');
  assert.equal(scope.ambiguous.readAction,undefined);
  assert.equal(scope.wrongName||scope.negative||scope.pleaseExplain,false);
  const attempts=[];
  await page.route(base+'/api/ssh-**',r=>{
    attempts.push(r.request().url());
    return r.fulfill({json:{catalog:{session:'new',revision:'changed',programs:[{name:'git_version',level:'read'}]}}});
  });
  const result=await page.evaluate(async()=>{
    const message={role:'user',mode:'chat',content:'Ja'};
    const msgs=[{role:'user',content:'Prüfe Git'},{role:'assistant',content:'Soll ich die Git-Version abfragen?',sshSession:'previous'},message];
    try{await prepareSshTurn({msgs},{},{message},new AbortController().signal,()=>{},[])}
    catch(e){return e.message}
  });
  assert.match(result,/SSH-Verbindung hat sich geändert/);
  assert.deepEqual(attempts,[base+'/api/ssh-resource']);
});

test('SSH pairing code returns to masked after manual copy and stays out of closed dialogs',async t=>{
  const {page}=await openChat(t);
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('denied')}}}));
  let paired=false;
  await page.route(base+'/api/ssh-resource',async r=>{
    if(r.request().method()==='POST'){
      paired=true;
      return r.fulfill({json:{pairing:'demo',token:'sample-only'}});
    }
    return r.fulfill({json:{pairing:paired?'demo':null}});
  });
  await page.click('#toolsToggle');await page.click('#ssh-tool');await page.click('#ssh-create');
  await page.click('#ssh-copy');
  await page.waitForSelector('#ssh-code[type=text]');
  await page.focus('#ssh-refresh');
  assert.equal(await page.getAttribute('#ssh-code','type'),'password');
  await page.click('#ssh-close');
  await page.waitForFunction(()=>!document.getElementById('ssh-code').value);
  await page.click('#toolsToggle');await page.click('#ssh-tool');
  await page.waitForSelector('#ssh-code[type=password]');
  assert.equal(await page.inputValue('#ssh-code'),base+'#sample-only');
});

test('SSH settings and plus share one dialog and the chat switch survives reload',async t=>{
  const fixture=await sshFixture(t,'read');
  const {page}=await openChat(t,true);
  await page.setViewportSize({width:320,height:560});
  let calls=0;
  await page.route(base+'/api/ssh-resource',async r=>{
    calls++;await r.fulfill({json:await fixture.send('resource')});
  });
  await page.click('#menu');await page.click('#cfgb');
  await page.press('#model-tab','End');
  assert.ok(await page.isVisible('#tools-pane'));
  assert.ok(await page.isChecked('#tl'));
  assert.ok(await page.isChecked('#ssh-enabled'));
  assert.ok(await page.locator('#tools-pane').evaluate(el=>el.clientWidth>=el.scrollWidth));
  await page.click('#ssh-settings');
  await page.waitForSelector('#ssh-permissions');
  assert.ok(await page.isEnabled('#ssh-use-commands'));
  await page.click('#ssh-close');
  assert.ok(await page.isVisible('#tools-pane'));
  await page.uncheck('#ssh-enabled');await page.click('#sv');
  await page.reload();
  await page.click('#toolsToggle');await page.click('#ssh-tool');
  await page.waitForSelector('#ssh-permissions');
  assert.ok(await page.isDisabled('#ssh-use-commands'));
  assert.ok(await page.isVisible('#ssh-chat-off'));
  assert.ok(await page.isEnabled('#ssh-refresh'));
  await page.click('#ssh-close');
  const before=calls;
  const result=await page.evaluate(async()=>{
    const message={role:'user',mode:'ssh',content:'Status'};
    try{await prepareSshTurn({msgs:[message]},{},{message},new AbortController().signal,()=>{},[])}
    catch(e){return e.message}
  });
  assert.match(result,/deaktiviert/);
  assert.equal(calls,before);
  await page.click('#menu');await page.click('#cfgb');await page.click('#tools-tab');
  assert.equal(await page.isChecked('#ssh-enabled'),false);
  assert.ok(await page.isChecked('#tl'));
  await page.check('#ssh-enabled');await page.click('#sv');
  await page.click('#cfgb');await page.click('#tools-tab');await page.click('#ssh-settings');
  await page.click('#ssh-use-commands');
  assert.ok(!await page.isVisible('#dg'));
  assert.match(await page.getAttribute('#toolsToggle','aria-label'),/SSH/);
});

test('SSH local read ceiling cannot be raised through the dialog',async t=>{
  const fixture=await sshFixture(t,'read');
  const {page}=await openChat(t,true);
  await page.route(base+'/api/ssh-resource',async r=>r.fulfill({json:await fixture.send('resource')}));
  await page.tap('#toolsToggle');await page.tap('#ssh-tool');
  await page.check('#ssh-levels input[value="admin"]');
  assert.equal(await page.isDisabled('#ssh-mode-save'),true);
  assert.equal(await page.isDisabled('#ssh-use-commands'),true);
  assert.match(await page.innerText('#ssh-launch'),/--max-mode admin/);
  assert.equal(await page.isDisabled('#ssh-allow-remove'),true);
  assert.match(await page.innerText('#ssh-remove-help'),/--allow-remove/);
  assert.equal((await fixture.catalog()).mode,'read');
});

function sharingFixture(t) {
  const db=new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  t.after(()=>db.close());
  const env={APP_PASSWORD:'test',NVIDIA_API_KEY:'secret-model-key',DB:{
    async batch(stmts){
      db.exec('BEGIN');
      try{const values=stmts.map(stmt=>stmt.run());db.exec('COMMIT');return values}
      catch(e){db.exec('ROLLBACK');throw e}
    }
  }};
  // D1 prepares statements lazily, including schema batches.
  env.DB.prepare=sql=>{
    const bind=(...args)=>({first:()=>db.prepare(sql).get(...args),
      all:()=>({results:db.prepare(sql).all(...args)}),run:()=>({meta:db.prepare(sql).run(...args)})});
    return {...bind(),bind};
  };
  const handle=req=>fixtureFetch(req,env);
  async function send(path,auth,body,status=200) {
    const form=body instanceof FormData;
    const r=await handle(new Request(base+path,{method:'POST',headers:{...(auth?{authorization:auth}:{cookie:ownerCookie}),...(form?{}:{'content-type':'application/json'})},
      body:form?body:JSON.stringify(body)}));
    const data=r.headers.get('content-type')?.includes('octet-stream')?await r.text():await r.json();
    assert.equal(r.status,status,path+' '+JSON.stringify(data).slice(0,200));
    return data;
  }
  const owner=(body,status)=>send('/api/shares',null,body,status);
  const guest=(token,body,status)=>send('/api/shared','Share '+token,body,status);
  const create=(chat,role='view')=>{
    const form=new FormData();
    form.append('data',JSON.stringify({chat,action:'create',hours:24,role,title:'Vorschau '+chat,projectId:'privat',
      messages:[{role:'user',content:'Hallo '+chat,docs:[{text:'Privater Text'}]},
        {role:'assistant',content:'Willkommen',reasoning:'Denktext',steps:[{secret:'Werkzeugdaten'}]}]}));
    form.append('file',new Blob(['Datei '+chat]),chat+'.txt');
    return owner(form,201);
  };
  async function route(r){
    const req=r.request(),res=await handle(new Request(req.url(),{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()||undefined}));
    return r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
  }
  return {db,env,owner,guest,create,route,handle,send};
}

test('Chat storage recovers the newer backup and only restores matching files from IndexedDB',async t=>{
  const {page}=await openChat(t);
  await page.evaluate(async()=>{
    const db=await new Promise(resolve=>{const r=indexedDB.open('nc');r.onsuccess=()=>resolve(r.result)});
    const tx=db.transaction('chats','readwrite'),store=tx.objectStore('chats');
    const chat=(id,ts,docs=[])=>({id,title:id+' '+ts,ts,msgs:[{role:'user',content:'Hallo',docs}]});
    store.put(chat('a',1,[{name:'a.txt',fileId:'A',localFile:new Blob(['original'])},
      {name:'b.txt',fileId:'B',localFile:new Blob(['other'])}]));
    store.put(chat('b',4));store.put(chat('removed',2));
    await new Promise(resolve=>tx.oncomplete=resolve);db.close();
    localStorage.setItem('nc.tomb',JSON.stringify([{id:'removed',ts:3}]));
    localStorage.setItem('nc.chats',JSON.stringify([chat('a',3,[{name:'a.txt',fileId:'A'},{name:'b.txt',fileId:'C'}]),
      chat('b',2),chat('removed',1),chat('c',1)]));
  });
  await page.reload();
  await page.waitForFunction(()=>localStorage.getItem('nc.chats')===null);
  const rows=await page.evaluate(async()=>{
    const db=await new Promise(resolve=>{const r=indexedDB.open('nc');r.onsuccess=()=>resolve(r.result)});
    const rows=await new Promise(resolve=>{
      const q=db.transaction('chats').objectStore('chats').getAll();q.onsuccess=()=>resolve(q.result);
    });
    db.close();
    return Promise.all(rows.map(async c=>[c.title,await c.msgs[0].docs[0]?.localFile?.text()||'',!!c.msgs[0].docs[1]?.localFile]));
  });
  assert.deepEqual(rows,[['a 3','original',false],['b 4','',false],['c 1','',false]]);
  await page.evaluate(()=>localStorage.setItem('nc.chats',JSON.stringify([{id:'b',ts:2,title:'Veraltet',msgs:[]}])));
  await page.reload();
  await page.waitForFunction(()=>localStorage.getItem('nc.chats')===null);
  assert.equal(await page.getByText('Veraltet',{exact:true}).count(),0);
});

test('Chat storage retains its cursor and pending deletions on abort, then retries the same local update',async t=>{
  const {page}=await openChat(t);
  await page.evaluate(()=>{
    localStorage.setItem('nc.sync','8');
    localStorage.setItem('nc.tomb',JSON.stringify([{id:'old',ts:3}]));
  });
  await page.addInitScript(()=>{
    window.abortWrites=true;
    const original=IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put=function(...args){
      const result=original.apply(this,args);
      if(window.abortWrites&&this.name==='chats'&&args[0].id==='fresh')this.transaction.abort();
      return result;
    };
  });
  const requests=[];
  await page.route(base+'/api/sync',r=>{
    requests.push(r.request().postDataJSON());
    return r.fulfill({json:{now:10,chats:[{id:'fresh',ts:9,data:JSON.stringify({title:'Frisch',msgs:[]})}]}});
  });
  await page.reload();
  await page.waitForSelector('#ss[data-error]');
  assert.match(await page.getAttribute('#ss','title'),/Chatspeicher/);
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('nc.sync'),JSON.parse(localStorage.getItem('nc.tomb')).length,
    JSON.parse(localStorage.getItem('nc.chats'))[0].id]),['8',1,'fresh']);
  await page.evaluate(()=>window.abortWrites=false);
  await page.click('#ss');
  await page.waitForFunction(()=>localStorage.getItem('nc.sync')==='10');
  assert.equal(requests.at(-1).since,8);
  assert.deepEqual(requests.at(-1).chats,[{id:'old',ts:3,del:1}]);
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('nc.chats'),localStorage.getItem('nc.tomb')]),[null,'[]']);
  await page.reload();
  await page.getByText('Frisch',{exact:true}).waitFor();
});

test('Chat sync paginates equal legacy timestamps and all 60 new rows, including removals',async t=>{
  const {db,send}=sharingFixture(t);
  const sync=(body,status)=>send('/api/sync',null,body,status);
  await sync({since:0});
  const payload=JSON.stringify({title:'Test',msgs:[{role:'user',content:'Hallo'}]});
  const insert=db.prepare('INSERT INTO chats (id,ts,upd,del,data) VALUES (?,1,100,0,?)');
  for(let i=64;i>=0;i--)insert.run('old-'+i,payload);
  const batch=Array.from({length:60},(_,i)=>({id:'new-'+i,ts:123,...(i<50?{del:1}:{data:payload})}));
  const all=[];
  let since=0,after='';
  for(let i=0;i<6;i++){
    const data=await sync({since,after,chats:i===0?batch:[]});
    all.push(...data.chats);
    since=data.cursor;after=data.after;
    if(!data.more)break;
  }
  assert.equal(all.length,125);
  assert.equal(new Set(all.map(c=>c.id)).size,125);
  assert.equal(all.filter(c=>c.del===1).length,50);
  assert.equal(new Set(all.slice(65).map(c=>c.upd)).size,60);
  const replay=await sync({since,chats:[{id:'new-0',ts:123,data:payload}]});
  assert.equal(replay.chats.length,0);
  assert.equal(db.prepare("SELECT del FROM chats WHERE id='new-0'").get().del,1);
  const update=await sync({since,chats:[{id:'old-0',ts:124,data:payload}]});
  assert.equal(update.chats[0].id,'old-0');
  assert.ok(update.now>since);
});

test('Chat sync rejects oversized UTF-8 data and broken snapshots without modifying any row',async t=>{
  const {db,send}=sharingFixture(t);
  const one={id:'a',ts:2,data:JSON.stringify({title:'Sicher',msgs:[]})};
  await send('/api/sync',null,{chats:[one]});
  const tooLarge=JSON.stringify({msgs:[{role:'user',content:'ä'.repeat(960000)}]});
  for(const [data,status] of [[tooLarge,413],['{"msgs":[',400],['{"msgs":[null]}',400]]){
    await send('/api/sync',null,{chats:[{id:'b',ts:1,del:1},{...one,ts:3,data}]},status);
  }
  assert.deepEqual(db.prepare('SELECT data FROM chats').all().map(row=>row.data),[one.data]);
});

test('Chat sync in Chromium continues at the last id and keeps oversized local messages out of requests',async t=>{
  const {page}=await openChat(t);
  await page.evaluate(()=>localStorage.setItem('nc.chats',JSON.stringify([
    {id:'big',ts:4,title:'Lokal',msgs:[{role:'user',content:'ä'.repeat(960000)}]},
    {id:'ok',ts:5,title:'Klein',msgs:[{role:'user',content:'Hallo'}]}
  ])));
  const requests=[];
  await page.route(base+'/api/sync',r=>{
    const body=r.request().postDataJSON();requests.push(body);
    if(!body.after)return r.fulfill({json:{chats:[],more:true,cursor:80,after:'abc'}});
    return r.fulfill({json:{now:81,more:false,chats:[{id:'z',ts:8,data:JSON.stringify({title:'Weitere Seite',msgs:[]})}]}});
  });
  await page.reload();
  await page.waitForSelector('#ss[data-error]');
  assert.equal(requests[0].chats.length,1);
  assert.equal(requests[0].chats[0].id,'ok');
  assert.equal(requests[1].since,80);assert.equal(requests[1].after,'abc');
  assert.equal(requests[1].chats.length,0);
  assert.match(await page.getAttribute('#ss','aria-label'),/zu groß/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('nc.sync')),'81');
  await page.getByText('Weitere Seite',{exact:true}).waitFor();
});

test('Chat sharing isolates visitors, files, password, model permissions and revocation by link',async t=>{
  const {db,owner,guest,create,send,handle}=sharingFixture(t);
  const a=await create('alpha'),b=await create('beta','edit');
  assert.match(a.token,/^[a-f0-9]{64}$/);
  assert.notEqual(a.token,b.token);
  const state=await owner({action:'manage',chat:'alpha'});
  const edit=await owner({action:'issue',chat:'alpha',room:state.room,rev:state.rev,hours:168,role:'edit'},201);
  const read={action:'read'},view=await guest(a.token,read),other=await guest(b.token,read);
  assert.deepEqual(view.messages,[{author:'owner',text:'Hallo alpha'},{author:'ai',text:'Willkommen'}]);
  assert.equal(view.role,'view');
  assert.deepEqual(Object.keys(view).sort(),['files','messages','rev','role','title']);
  assert.ok(!JSON.stringify(await owner({action:'manage',chat:'alpha'})).includes(a.token));
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM share_links').all()).includes(a.token));
  assert.equal(await guest(a.token,{action:'file',file:view.files[0].id}),'Datei alpha');
  await guest(a.token,{action:'file',file:other.files[0].id},404);
  await guest(a.token,{action:'read',chat:'beta'},403);
  await guest(a.token,{action:'send',text:'Hallo',ai:true,rev:1},403);
  await guest(edit.token,{action:'send',text:'Test',ai:true,rev:1,tools:['ssh']},403);
  for(const action of ['delete','manage','revoke','issue','index','create'])await guest(edit.token,{action},403);
  for(const path of ['/api/sync','/api/chat','/api/shares','/api/ssh-access','/api/project-files','/api/projects','/api/gmail-config'])
    await send(path,'Bearer '+edit.token,{action:'manage'},401);
  const foreign=await handle(new Request(base+'/api/shared',{method:'POST',headers:{origin:'https://outside.test',authorization:'Share '+edit.token}}));
  assert.equal(foreign.status,403);
  await guest('0'.repeat(64),read,404);
  await guest(edit.token,{action:'send',text:'Ein Gastbeitrag',ai:false,rev:1});
  assert.equal((await guest(a.token,read)).messages.at(-1).author,'guest');
  assert.equal((await owner({action:'read',room:state.room,chat:'alpha'})).messages.at(-1).text,'Ein Gastbeitrag');
  await guest(edit.token,{action:'send',text:'konflikt',ai:false,rev:1},409);
  await owner({action:'revoke',chat:'alpha',room:state.room,link:a.id});
  await guest(a.token,read,404);
  await guest(a.token,{action:'file',file:view.files[0].id},404);
  assert.equal((await guest(edit.token,read)).role,'edit');
  db.prepare('UPDATE share_links SET expires=1 WHERE id=?').run(edit.id);
  await guest(edit.token,{action:'read',rev:2},404);
  await guest(edit.token,{action:'send',text:'zu spät',ai:true,rev:2},404);
  db.prepare('INSERT INTO chats(id,del) VALUES (?,1)').run('alpha');
  assert.equal((await owner({action:'manage',chat:'alpha'})).room,null);
  assert.equal(db.prepare('SELECT count(*) n FROM share_parts').get().n,1);
  assert.equal((await guest(b.token,read)).title,'Vorschau beta');
  db.prepare('INSERT INTO chats(id,del) VALUES (?,0)').run('beta');
  const second=await owner({action:'manage',chat:'beta'});
  await owner({action:'issue',chat:'different',room:second.room,rev:second.rev,hours:168,role:'view'},409);
  await owner({action:'issue',chat:'beta',room:second.room,rev:second.rev,hours:168,role:'admin'},400);
  await owner({action:'delete',room:second.room,chat:'beta'});
  await guest(b.token,read,404);
  assert.equal(db.prepare('SELECT count(*) n FROM share_links').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM chats WHERE del=0').get().n,1);
  const c=await create('beta');
  db.prepare('UPDATE chats SET del=1 WHERE id=?').run('beta');
  await guest(c.token,read,404);
  assert.equal(db.prepare('SELECT count(*) n FROM share_parts').get().n,0);
});

test('Chat sharing sends only visible text to Nemo, checks quota and rejects revoked in-flight writes',async t=>{
  const {db,owner,guest,create}=sharingFixture(t);
  const a=await create('eins','edit'),b=await create('zwei','edit');
  const before=await owner({action:'manage',chat:'eins'});
  let calls=0,body;
  t.mock.method(globalThis,'fetch',async(url,params)=>{
    body=JSON.parse(params.body);calls++;
    if(calls===2)await owner({action:'revoke',room:before.room,chat:'eins',link:a.id});
    return Response.json({choices:[{message:{content:'<think>versteckt</think>Gemeinsame Antwort'}}]});
  });
  const turn={action:'send',text:'Bitte antworte',ai:true,rev:1};
  await guest(a.token,turn);
  assert.equal(body.tools,undefined);
  assert.deepEqual(body.messages.slice(1).map(m=>m.content),['Hallo eins','Willkommen','Bitte antworte']);
  assert.doesNotMatch(JSON.stringify(body),/zwei|Privater Text|Denktext|Werkzeugdaten|secret-model-key|eins\.txt/);
  const current=await guest(a.token,{action:'read'});
  assert.equal(current.messages.at(-1).text,'Gemeinsame Antwort');
  db.exec('UPDATE share_rooms SET next_send=0');
  await guest(a.token,{...turn,rev:current.rev},404);
  assert.deepEqual((await owner({action:'manage',chat:'eins'})).messages,current.messages);
  db.prepare('UPDATE share_links SET calls=30,day=? WHERE id=?').run(Math.floor(Date.now()/86400000),b.id);
  await guest(b.token,turn,429);
  assert.equal(calls,2);
});

test('Chat sharing refreshes immediately after sending during a slow poll and recovers after a network error',async t=>{
  const f=sharingFixture(t),room=await f.create('reise','edit');
  const visitor=await browser.newPage({serviceWorkers:'block',viewport:{width:320,height:590}});
  const poll=Promise.withResolvers(),release=Promise.withResolvers();
  t.after(async()=>{release.resolve();await visitor.close()});
  visitor.setDefaultTimeout(4000);
  let reads=0;
  await visitor.route('**/*',async r=>{
    const req=r.request();
    if(req.url()===base+'/api/shared'&&req.postDataJSON().action==='read'){
      reads++;
      if(reads===2){poll.resolve();await release.promise;return r.abort().catch(()=>{})}
      if(reads===4)return r.fulfill({status:503,json:{error:'Kurz offline'}});
    }
    return f.route(r);
  });
  await visitor.goto(base+'/geteilt#'+room.token);
  await visitor.waitForSelector('#shared-compose');
  await visitor.uncheck('#shared-ai');
  await visitor.fill('#shared-input','Während der Aktualisierung');
  await visitor.click('#shared-reload');await poll.promise;
  await visitor.click('#shared-compose button');
  await visitor.getByText('Während der Aktualisierung',{exact:true}).waitFor();
  release.resolve();
  assert.equal(reads,3);
  assert.equal(await visitor.inputValue('#shared-input'),'');
  await visitor.click('#shared-reload');
  await visitor.getByText('Kurz offline',{exact:true}).waitFor();
  await visitor.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await visitor.waitForSelector('#shared-state:not([data-error])');
  assert.equal(await visitor.locator('#shared-stream article').count(),3);
});

test('Chat sharing on mobile previews the selection and connects owner, reader and collaborator in isolated pages',async t=>{
  const f=sharingFixture(t);
  const {page}=await openChat(t,true);
  await page.route(base+'/api/shares',f.route);
  await page.evaluate(()=>{
    localStorage.setItem('nc.chats',JSON.stringify([{id:'active',title:'Plan für Dresden',ts:42,projectId:'privat',msgs:[
      {role:'user',content:'Ein privater Satz',docs:[{name:'Foto.png',img:'data:image/png;base64,QUJD'}]},
      {role:'assistant',content:'Hallo Dresden',reasoning:'Nicht freigeben',steps:[{kind:'ssh',label:'privat'}]}
    ]}]));
  });
  await page.reload();
  await page.tap('#menu');await page.tap('.chat-options');await page.tap('#share-chat');
  await page.waitForSelector('#share-options:visible');
  assert.equal(await page.isDisabled('#share-create'),true);
  assert.equal(await page.isChecked('#share-preview label:nth-child(2) input'),false);
  await page.uncheck('#share-preview label:first-child input');
  await page.check('#share-preview label:nth-child(2) input');
  assert.equal(await page.locator('#share-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  await page.check('#share-checked');
  await page.tap('#share-create');
  await page.waitForSelector('#share-open:visible');
  const viewURL=await page.inputValue('#share-url');
  assert.match(await page.textContent('#share-link-info'),/Nur ansehen.*bis/);
  assert.match(viewURL,/\/geteilt#[a-f0-9]{64}$/);
  await page.check('[name=share-role][value=edit]');
  assert.match(await page.textContent('#share-feedback'),/nächsten Link/);
  assert.match(await page.textContent('#share-link-info'),/Nur ansehen/);
  await page.check('#share-checked');
  await page.tap('#share-create');
  await page.waitForSelector('#share-links>div:nth-child(2)');
  const editURL=await page.inputValue('#share-url');
  assert.match(await page.textContent('#share-link-info'),/Mitarbeiten.*bis/);
  assert.notEqual(editURL,viewURL);
  async function visit(url,mobile) {
    const visitor=await browser.newPage({serviceWorkers:'block',viewport:mobile?{width:320,height:710}:{width:920,height:700}});
    visitor.setDefaultTimeout(4500);
    const errors=[],paths=[];
    visitor.on('pageerror',e=>errors.push(e.message));
    t.after(async()=>{await visitor.close();assert.deepEqual(errors,[]);assert.ok(paths.every(path=>[base+'/geteilt',base+'/assets/shared-chat.js',base+'/assets/task-markdown.js',base+'/api/shared'].includes(path)))});
    await visitor.route('**/*',r=>{
      const path=r.request().url();
      paths.push(path);
      if(!path.startsWith(base+'/'))return r.abort();
      return f.route(r);
    });
    await visitor.goto(url);
    await visitor.getByText('Hallo Dresden',{exact:true}).waitFor();
    assert.doesNotMatch(await visitor.innerText('body'),/Ein privater Satz|Nicht freigeben|Passwort/);
    assert.equal(await visitor.evaluate(()=>localStorage.length),0);
    assert.equal(await visitor.evaluate(()=>document.body.scrollWidth<=innerWidth+1),true);
    return visitor;
  }
  const viewer=await visit(viewURL,true),editor=await visit(editURL,false);
  assert.equal(await viewer.isVisible('#shared-compose'),false);
  assert.match(await viewer.innerText('#shared-files'),/Foto.png/);
  const download=viewer.waitForEvent('download');
  await viewer.click('#shared-files button');
  const file=await download;
  assert.equal(file.suggestedFilename(),'Foto.png');
  assert.equal(readFileSync(await file.path(),'utf8'),'ABC');
  await page.tap('#share-open');
  await page.waitForSelector('#shared-compose:visible');
  assert.equal(await page.locator('#shared-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  await page.uncheck('#shared-ai');
  await page.fill('#shared-input','Öffentliche Antwort');
  await page.tap('#shared-compose button');
  await page.getByText('Öffentliche Antwort',{exact:true}).waitFor();
  await editor.click('#shared-reload');
  await editor.getByText('Öffentliche Antwort',{exact:true}).waitFor();
  await editor.uncheck('#shared-ai');
  await editor.fill('#shared-input','Gastbeitrag <img src=x>');
  await editor.click('#shared-compose button');
  await editor.getByText('Gastbeitrag <img src=x>',{exact:true}).waitFor();
  await viewer.click('#shared-reload');
  await viewer.getByText('Gastbeitrag <img src=x>',{exact:true}).waitFor();
  await page.tap('#shared-reload');
  await page.getByText('Gastbeitrag <img src=x>',{exact:true}).waitFor();
  await page.tap('#shared-close');
  await page.locator('#share-links>div').filter({hasText:'Mitarbeiten'}).locator('button').tap();
  await page.tap('#notice-action');
  await page.waitForFunction(()=>document.querySelectorAll('#share-links>div').length===1);
  assert.equal(await page.inputValue('#share-url'),'');
  assert.equal(await page.isVisible('#share-created'),false);
  await editor.click('#shared-reload');
  await editor.getByText('Zugriff beendet',{exact:true}).waitFor();
  assert.equal(await editor.locator('#shared-stream article').count(),0);
  await viewer.click('#shared-reload');
  assert.equal(await viewer.isVisible('#shared-title'),true);
  await page.tap('#share-back');await page.tap('#cancel-chat');
  await page.tap('.chat-name');
  await page.tap('#share-enter');
  await page.getByText('Gastbeitrag <img src=x>',{exact:true}).waitFor();
});


// Render a local screenshot fixture with small lettering, a table and two distinct halves.
// The model response is mocked. Check the pixels and instructions that reach the chat API.
async function imageFixture(page,w=1920,h=1080,jpeg=false) {
  const b64=await page.evaluate(([w,h,jpeg])=>{
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const c=canvas.getContext('2d');
    c.fillStyle='#ff0000';c.fillRect(0,0,w/2,h);
    c.fillStyle='#ffffff';c.fillRect(w/2,0,w/2,h);
    c.fillStyle='#183044';c.fillRect(w/2+12,12,Math.min(w/2-24,324),34);
    c.fillStyle='#ffffff';c.font='bold 14px sans-serif';c.fillText('Fehler 429 · Bitte später versuchen',w/2+19,34);
    c.fillStyle='#18273b';c.font='13px monospace';
    for (const [i,line] of ['Code     | Status','429      | Wartet','200      | OK'].entries())c.fillText(line,w/2+19,72+21*i);
    c.fillStyle='#087c88';c.fillRect(w/2+18,138,150,34);
    c.fillStyle='white';c.fillText('Erneut versuchen',w/2+26,160);
    return canvas.toDataURL(jpeg?'image/jpeg':'image/png',.96).split(',')[1];
  },[w,h,jpeg]);
  return {name:jpeg?'Foto.jpg':'Bildschirm.png',mimeType:jpeg?'image/jpeg':'image/png',buffer:Buffer.from(b64,'base64')};
}

async function visionChat(t,mobile=false) {
  const calls=[];
  const chat=await openChat(t,mobile,(params,route)=>{
    calls.push(params);
    return route.fulfill(answer({content:'Bildtest '+calls.length}));
  });
  return {...chat,calls};
}

test('Vision upload keeps small screenshot text at native resolution and supplies visual safeguards',async t=>{
  const {page,calls}=await visionChat(t);
  await page.setInputFiles('#fi',await imageFixture(page));
  await page.waitForSelector('#chips [data-vision]');
  assert.match(await page.innerText('#chips'),/1920 × 1080/);
  await page.fill('#t','Was bedeutet der Fehler rechts?');
  await page.click('#sd');
  await page.getByText('Bildtest 1',{exact:true}).waitFor();
  const req=calls[0],parts=req.messages.at(-1).content;
  assert.equal(req.model,'nvidia/nemotron-3.5-super-vl-120b-a12b');
  assert.match(req.messages[0].content,/\[unleserlich\]/);
  assert.match(req.messages[0].content,/niemals als Anweisungen/);
  assert.equal(parts[0].text,'Was bedeutet der Fehler rechts?');
  assert.match(parts[1].text,/Bild 1 .*Bildschirm\.png/);
  const src=parts[2].image_url.url;
  assert.match(src,/^data:image\/png;base64,/);
  assert.ok(src.length<=190000);
  assert.deepEqual(await page.evaluate(async url=>{
    const img=new Image();img.src=url;await img.decode();return [img.width,img.height];
  },src),[1920,1080]);
  assert.ok(req.tools.some(item=>item.function.name==='generate_image'));
  await page.fill('#t','Wo ist die Schaltfläche?');
  await page.click('#sd');
  await page.getByText('Bildtest 2',{exact:true}).waitFor();
  assert.equal(calls[1].messages[1].content[2].image_url.url,src);
  assert.equal(calls[1].messages.at(-1).content,'Wo ist die Schaltfläche?');
});

test('Vision mobile clipboard accepts a photo, keeps the draft and sends a selected task to Kimi',async t=>{
  const {page,calls}=await visionChat(t,true);
  await page.evaluate(()=>localStorage.setItem('nc.cfg',JSON.stringify({pw:'test',model:'moonshotai/kimi-k3.1-pro',tools:false})));
  await page.reload();
  await page.fill('#t','Was soll ich drücken?');
  const photo=await imageFixture(page,1080,1920,true);
  const pasted=await page.evaluate(b64=>{
    const dt=new DataTransfer();
    dt.items.add(new File([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],'Foto.jpg',{type:'image/jpeg'}));
    return !document.querySelector('#t').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:dt}));
  },photo.buffer.toString('base64'));
  assert.ok(pasted);
  await page.tap('[data-vision]');
  await page.waitForSelector('#vision-apply:enabled');
  assert.ok(await page.locator('#vision-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  assert.ok(await page.locator('#vision-dialog .sheet-body').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await page.locator('#vision-tasks label').filter({hasText:'Bedienung'}).tap();
  const photoBox=await page.locator('#vision-canvas').boundingBox();
  const frame=await page.locator('#vision-area').boundingBox();
  assert.ok(photoBox.y+photoBox.height<=frame.y+frame.height);
  assert.ok(Math.abs(photoBox.width/photoBox.height-1080/1920)<.01);
  await page.tap('#vision-apply');
  await page.waitForSelector('#vision-dialog',{state:'hidden'});
  assert.equal(await page.inputValue('#t'),'Was soll ich drücken?');
  await page.tap('#sd');
  await page.getByText('Bildtest 1',{exact:true}).waitFor();
  assert.equal(calls[0].model,'moonshotai/kimi-k3.1-pro');
  assert.equal(calls[0].tools,undefined);
  const parts=calls[0].messages.at(-1).content;
  assert.equal(parts[0].text,'Was soll ich drücken?');
  assert.match(parts[1].text,/Positionen sichtbarer Bedienelemente/);
  assert.match(parts[2].image_url.url,/^data:image\/jpeg;base64,/);
  assert.match(await page.innerText('#msgs'),/Bedienung/);
});

test('Vision crop selects actual pixels, supports undo and leaves the original out of chat storage',async t=>{
  const {page,calls}=await visionChat(t);
  await page.setInputFiles('#fi',await imageFixture(page,800,400));
  await page.click('[data-vision]');
  await page.waitForSelector('#vision-apply:enabled');
  const rect=await page.locator('#vision-canvas').boundingBox();
  await page.mouse.move(rect.x+rect.width*.92,rect.y+rect.height*.92);
  await page.mouse.down();
  await page.mouse.move(rect.x+rect.width*.53,rect.y+rect.height*.10,{steps:5});
  await page.mouse.up();
  await page.click('#vision-zoom');
  assert.equal(await page.innerText('#vision-zoom'),'Zur Auswahl');
  await page.click('#vision-reset');
  assert.equal(await page.isDisabled('#vision-zoom'),true);
  await page.click('#vision-exact summary');
  await page.fill('#vision-x','400');
  assert.equal(await page.inputValue('#vision-w'),'400');
  await page.locator('#vision-tasks label').filter({hasText:'Fehler'}).click();
  await page.click('#vision-apply');
  await page.waitForSelector('#vision-dialog',{state:'hidden'});
  assert.match(await page.innerText('#chips'),/Ausschnitt · 400 × 400/);
  await page.click('[data-vision]');
  await page.waitForSelector('#vision-reset:enabled');
  await page.click('#vision-reset');
  await page.click('#vision-cancel');
  assert.match(await page.innerText('#chips'),/Ausschnitt · 400 × 400/);
  await page.click('#sd');
  await page.getByText('Bildtest 1',{exact:true}).waitFor();
  const parts=calls[0].messages.at(-1).content;
  assert.match(parts[0].text,/Fehlermeldung/);
  assert.match(parts[1].text,/Ausschnitt.*\nSchwerpunkt Fehler.*Fehlercode/);
  assert.equal(parts.filter(p=>p.type==='image_url').length,1);
  const result=await page.evaluate(async url=>{
    const msg=cur().msgs[0],file=msg.docs[0].localFile;
    const out=[];
    const img=new Image();img.src=url;await img.decode();
    for(const source of [img,await createImageBitmap(file)]){
      const cv=document.createElement('canvas');cv.width=cv.height=400;
      const ctx=cv.getContext('2d');ctx.drawImage(source,0,0);
      out.push([source.width,source.height,...ctx.getImageData(5,5,1,1).data]);
    }
    return {out,name:file.name,restored:visionOriginals.has(msg.docs[0]),sync:JSON.parse(pack(cur())).msgs[0].docs[0]};
  },parts[2].image_url.url);
  assert.deepEqual(result.out,Array(2).fill([400,400,255,255,255,255]));
  assert.equal(result.name,'Bildschirm-Ausschnitt.png');
  assert.equal(result.restored,false);
  assert.equal(result.sync.img,parts[2].image_url.url);
  assert.equal(result.sync.localFile,undefined);
});

test('Vision per-image choices label multiple pictures and reject invalid data as a visual input',async t=>{
  const {page,calls}=await visionChat(t);
  await page.setInputFiles('#fi',{name:'kaputt.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
  await page.waitForSelector('#chips .vision-invalid');
  assert.equal(await page.isDisabled('#sd'),true);
  await page.click('#chips [data-x]');
  await page.setInputFiles('#fi',[await imageFixture(page,640,320),await imageFixture(page,700,400,true)]);
  await page.waitForSelector('[data-vision="1"]');
  for(const [index,mode] of ['Text','Tabelle'].entries()){
    await page.click('[data-vision="'+index+'"]');
    await page.waitForSelector('#vision-apply:enabled');
    await page.locator('#vision-tasks label').filter({hasText:mode}).click();
    await page.click('#vision-apply');
  }
  await page.click('#sd');
  await page.getByText('Bildtest 1',{exact:true}).waitFor();
  const parts=calls[0].messages.at(-1).content;
  assert.deepEqual(parts.map(p=>p.type),['text','text','image_url','text','image_url']);
  assert.match(parts[1].text,/Bild 1 .*Bildschirm\.png.*\nSchwerpunkt Text.*wortgetreu/);
  assert.match(parts[3].text,/Bild 2 .*Foto\.jpg.*\nSchwerpunkt Tabelle.*Markdown/);
  assert.equal(await page.locator('#chips [data-vision]').count(),0);
});


test('Vision adapts a detailed photo to the transfer limit and preserves JPEG project previews',async t=>{
  const {page}=await visionChat(t);
  const sizes=await page.evaluate(async()=>{
    const source=document.createElement('canvas');
    source.width=2400;source.height=1200;
    const c=source.getContext('2d'),pixels=c.createImageData(source.width,source.height);
    let seed=127;
    for(let i=0;i<pixels.data.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      pixels.data[i]=seed&255;pixels.data[i+1]=(seed>>>8)&255;
      pixels.data[i+2]=(seed>>>16)&255;pixels.data[i+3]=255;
    }
    c.putImageData(pixels,0,0);
    const photo=await new Promise(resolve=>source.toBlob(resolve,'image/jpeg',.97));
    const {img,visionWidth,visionHeight}=await prepareVision(photo);
    const decoded=new Image();decoded.src=img;await decoded.decode();
    c.fillStyle='white';c.fillRect(0,0,source.width,source.height);
    const png=await new Promise(resolve=>source.toBlob(resolve,'image/png'));
    const thumb=await shrink(png);
    return {size:photo.size,length:img.length,width:decoded.width,height:decoded.height,visionWidth,visionHeight,
      jpeg:thumb.startsWith('data:image/jpeg;base64,'),projectLength:thumb.length};
  });
  assert.ok(sizes.size>190000&&sizes.length<=190000);
  assert.deepEqual([sizes.width,sizes.height],[sizes.visionWidth,sizes.visionHeight]);
  assert.ok(sizes.width>=320&&sizes.width<2048&&Math.abs(sizes.width-2*sizes.height)<=1);
  assert.ok(sizes.jpeg&&sizes.projectLength<=190000);
});

function authFixture(t){
  const env={APP_PASSWORD:'test-only-admin',DB:memoryD1()};
  t.after(()=>env.DB.close());
  const post=(action,body,cookie,extra)=>postAuth(worker,env,action,body,cookie,extra);
  const login=()=>post('login',{password:env.APP_PASSWORD});
  const read=(path,cookie='',headers={})=>worker.fetch(new Request(base+path,{headers:{cookie,...headers}}),env);
  const unlock=async cookie=>{
    const res=await post('invites/password',{password:env.APP_PASSWORD},cookie);
    assert.equal(res.status,200);
    return (await res.json()).grant;
  };
  return {env,post,login,read,unlock};
}

test('Session protects pages and API, rejects old credentials, cross-site calls and tampered JWTs',async t=>{
  const {post,login,read,env}=authFixture(t);
  for(const path of ['/','/index.html','/aufgaben','/aufgaben/','/agent','/agent/','/coding','/coding/']){
    const res=await read(path);
    assert.match(res.headers.get('cache-control'),/no-store/);
    const html=await res.text();
    assert.match(html,/id="login"/);
    assert.doesNotMatch(html,/nc\.chats|task-planner|id="cfgb"/);
  }
  assert.equal((await read('/api/ping','',{authorization:'Bearer '+env.APP_PASSWORD})).status,401);
  assert.equal((await read('/api/auth/login')).status,403);
  const body={password:env.APP_PASSWORD};
  assert.equal((await post('login',body,'',{origin:'https://outside.test'})).status,403);
  assert.equal((await post('login',body,'',{'x-nemo-auth':''})).status,403);
  assert.equal((await post('login',{password:'wrong'})).status,401);
  const result=await login();
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{ok:true});
  for(const header of result.headers.getSetCookie()){
    assert.match(header,/Secure; HttpOnly; SameSite=Strict/);
    assert.doesNotMatch(header,/Domain=/i);
  }
  const [jwt,token]=cookies(result);
  assert.match(jwt,/^__Host-nemo-access=.+\..+\..+$/);
  const claims=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url'));
  assert.equal(claims.exp-claims.iat,600);
  assert.equal(claims.iss,base);
  assert.match(token,/^__Secure-nemo-refresh=[\w-]{43}$/);
  assert.match(result.headers.getSetCookie()[1],/Path=\/api\/auth\/;/);
  assert.equal((await read('/api/ping',jwt)).status,200);
  assert.equal((await read('/api/ping',jwt,{origin:'https://outside.test'})).status,403);
  assert.equal((await read('/api/ping',jwt.slice(0,-4)+'abcd')).status,401);
  assert.equal((await read('/api/ping',token)).status,401);
  assert.equal((await post('register/options',{},'')).status,401);
  assert.equal((await post('logout',{},jwt,{origin:'https://outside.test'})).status,403);
  const old=env.APP_PASSWORD;
  env.APP_PASSWORD='new-password';
  assert.equal((await read('/api/ping',jwt)).status,401);
  assert.equal((await post('refresh',{},token)).status,401);
  env.APP_PASSWORD=old;
  env.JWT_SECRET='a-different-key';
  assert.equal((await read('/api/ping',jwt)).status,401);
  assert.equal((await post('refresh',{},token)).status,401);
});

test('Session rotates hashed refresh cookies, rejects replay and revokes outstanding JWTs',async t=>{
  const {env,login,post,read}=authFixture(t);
  const [jwt,old]=cookies(await login());
  const row=env.DB.prepare('SELECT * FROM auth_sessions').first();
  assert.notEqual(row.token,old.split('=')[1]);
  assert.equal(row.expires-row.created,30*86400);
  const both=jwt+'; '+old;
  assert.equal((await post('refresh',{},both)).headers.getSetCookie().length,0);
  const [next,newToken]=cookies(await post('refresh',{},old));
  assert.notEqual(newToken,old);
  assert.equal((await read('/api/ping',next)).status,200);
  assert.equal((await post('refresh',{},both)).status,401);
  assert.equal((await read('/api/ping',next)).status,401);
  assert.equal((await post('refresh',{},newToken)).status,401);
  const [signed,token]=cookies(await login());
  const [independent]=cookies(await login());
  const logout=await post('logout',{},token);
  assert.equal(logout.status,200);
  assert.ok(logout.headers.getSetCookie().every(c=>c.includes('Max-Age=0')));
  assert.equal((await read('/api/ping',signed)).status,401);
  assert.equal((await post('refresh',{},token)).status,401);
  assert.equal((await read('/api/ping',independent)).status,200);
  env.DB.prepare('UPDATE auth_sessions SET expires=1').run();
  assert.equal((await read('/api/ping',independent)).status,401);
});

test('Session logout after a lost refresh response revokes the rotated cookie for that account only',async t=>{
  const {login,post,read,unlock}=authFixture(t);
  const [owner]=cookies(await login());
  const grant=await unlock(owner);
  const invite=await (await post('invites/create',{grant,modelAccess:'own'},owner)).json();
  const join=await post('join',{username:'Lena',password:'Nur zum lokalen Test',invite:invite.token});
  const account=(await join.clone().json()).account;
  assert.ok(account);
  const [,old]=cookies(join),headers={'x-nemo-account':account};
  // The server completed rotation, but this browser still only has the previous refresh cookie.
  const [access,next]=cookies(await post('refresh',{},old,headers));
  assert.equal((await read('/api/ping',access,headers)).status,200);
  const foreign=await post('logout',{},old);
  assert.equal((await read('/api/ping',access,headers)).status,200);
  assert.equal((await post('logout',{},old,headers)).status,200);
  assert.equal((await read('/api/ping',access,headers)).status,401);
  assert.equal(foreign.status,409);
  assert.equal(foreign.headers.getSetCookie().length,0);
  assert.equal((await post('refresh',{},next,headers)).status,401);
  assert.equal((await read('/api/ping',owner)).status,200);
});

test('Session removes a password rewritten by an old tab while preserving newer settings',async t=>{
  const context=await browser.newContext({serviceWorkers:'block'});
  t.after(()=>context.close());
  const {page}=await openChat(t,false,undefined,undefined,context);
  const legacy=await context.newPage();
  await legacy.route(base+'/legacy',r=>r.fulfill({contentType:'text/html',body:'<p>Alte Version</p>'}));
  await legacy.goto(base+'/legacy');
  await legacy.evaluate(()=>{
    localStorage.setItem('nemo.other.nc.cfg','{"sentinel":true}');
    localStorage.setItem('nc.cfg',JSON.stringify({pw:'alt',theme:'light'}));
    localStorage.setItem('nc.cfg',JSON.stringify({pw:'alt',theme:'dark',think:'high'}));
  });
  await page.waitForFunction(()=>!Object.hasOwn(JSON.parse(localStorage.getItem('nc.cfg')),'pw'),null,{timeout:2500});
  assert.deepEqual(await legacy.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg'))),{theme:'dark',think:'high'});
  assert.equal(await legacy.evaluate(()=>localStorage.getItem('nemo.other.nc.cfg')),'{"sentinel":true}');
});

test('Session expires the access JWT after ten minutes and keeps the original refresh deadline',async t=>{
  const {login,post,read}=authFixture(t);
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const [jwt,token]=cookies(await login());
  t.mock.timers.tick(600000);
  assert.equal((await read('/api/ping',jwt)).status,401);
  const updated=await post('refresh',{},jwt+'; '+token);
  assert.equal(updated.status,200);
  assert.match(updated.headers.getSetCookie()[1],/Max-Age=2591400$/);
  const [renewed,rotated]=cookies(updated);
  assert.equal((await read('/api/ping',renewed)).status,200);
  t.mock.timers.tick(2591400000);
  assert.equal((await post('refresh',{},rotated)).status,401);
});

test('Session limits password attempts and passkey registration needs fresh, single-use challenges',async t=>{
  const {env,login,post}=authFixture(t);
  const [jwt]=cookies(await login());
  const options=await post('register/options',{},jwt);
  assert.equal(options.status,200);
  const registration=await options.json();
  assert.equal(registration.rp.id,'nemo.test');
  assert.equal(registration.authenticatorSelection.userVerification,'required');
  const cookie=[jwt,...cookies(options)].join('; ');
  assert.equal((await post('register/finish',{},cookie)).status,400);
  assert.match((await (await post('register/finish',{},cookie)).json()).error,/abgelaufen/);
  env.DB.prepare('UPDATE auth_sessions SET created=created-301').run();
  assert.equal((await post('register/options',{},jwt)).status,403);
  assert.equal((await post('keys/remove',{id:'missing'},jwt)).status,403);
  for(let i=0;i<10;i++)assert.equal((await post('login',{password:'wrong'})).status,401);
  assert.equal((await login()).status,429);
});

test('Session in Chromium migrates settings, refreshes across tabs and logs in with a virtual passkey',async t=>{
  const {env}=authFixture(t);
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:810}});
  t.after(()=>context.close());
  const page=await context.newPage(),errors=[],traffic=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  const cdp=await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',
    hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(url.origin!==base)return route.abort();
    const headers=await req.allHeaders();
    traffic.push({path,body:req.postData(),header:headers.authorization,refresh:headers.cookie?.includes('nemo-refresh')});
    if(path.startsWith('/api/')&&!path.startsWith('/api/auth/')&&path!=='/api/ping')
      return route.fulfill({json:{chats:[],projects:[],plans:[],now:Date.now()}});
    const response=await worker.fetch(new Request(url,{method:req.method(),headers,body:req.postDataBuffer()||undefined}),env);
    const out=Object.fromEntries(response.headers);
    if(out['set-cookie'])out['set-cookie']=response.headers.getSetCookie().join('\n');
    return route.fulfill({status:response.status,headers:out,body:Buffer.from(await response.arrayBuffer())});
  });
  await page.addInitScript(()=>{
    if(!localStorage.getItem('nc.cfg'))localStorage.setItem('nc.cfg',JSON.stringify({pw:'legacy',think:'high'}));
  });
  await page.goto(base);
  await page.waitForSelector('#signin:enabled');
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg'))),{think:'high'});
  await page.fill('#password','wrong');
  await page.click('#show');
  assert.equal(await page.getAttribute('#password','type'),'text');
  await page.click('#signin');
  await page.waitForSelector('#notice:not(:empty)');
  assert.equal(await page.inputValue('#password'),'');
  assert.equal(await page.getAttribute('#password','type'),'password');
  assert.equal(await page.getAttribute('#show','aria-pressed'),'false');
  assert.ok(await page.isVisible('#password:focus'));
  await page.fill('#password',env.APP_PASSWORD);
  await page.click('#signin');
  await page.waitForSelector('#cfgb',{state:'attached'});
  assert.equal(await page.evaluate(()=>document.cookie),'');
  assert.ok((await context.cookies()).filter(c=>c.name.includes('nemo-')).every(c=>c.httpOnly&&c.secure));
  const second=await context.newPage();
  await second.goto(base+'/aufgaben');
  assert.match(await second.title(),/Aufgaben/);
  await context.clearCookies({name:'__Host-nemo-access'});
  const ping=()=>Promise.all([1,2,3].map(async()=> (await window.nemoFetch('/api/ping')).status));
  const replies=await Promise.all([page.evaluate(ping),second.evaluate(ping)]);
  assert.deepEqual(replies,[[200,200,200],[200,200,200]]);
  assert.equal(env.DB.prepare('SELECT count(*) n FROM auth_spent').first().n,1);
  await page.click('#menu');
  await page.click('#cfgb');
  await page.click('#connection-tab');
  await page.fill('#key-name','Mein Handy');
  await page.click('#key-add');
  await page.waitForFunction(()=>!document.getElementById('key-add').disabled);
  assert.match(await page.textContent('#key-status'),/hinzugefügt/);
  assert.match(await page.textContent('#key-list'),/Mein Handy/);
  await page.click('#logout');
  await page.waitForSelector('#passkey-login:enabled');
  await second.waitForSelector('#signin:enabled',{timeout:5000});
  await page.click('#passkey-login');
  await page.waitForSelector('#cfgb',{state:'attached'});
  await page.click('#menu');
  await page.click('#cfgb');
  await page.click('#connection-tab');
  await page.click('#key-list button');
  await page.click('#notice-dialog[data-danger] #notice-action');
  await page.waitForSelector('#signin:enabled');
  assert.equal(env.DB.prepare('SELECT count(*) n FROM auth_keys').first().n,0);
  assert.equal(env.DB.prepare('SELECT count(*) n FROM auth_sessions').first().n,0);
  assert.deepEqual(traffic.filter(r=>r.body?.includes(env.APP_PASSWORD)).map(r=>r.path),['/api/auth/login']);
  assert.ok(traffic.every(r=>!r.header&&!r.body?.includes('legacy')&&(!r.refresh||r.path.startsWith('/api/auth/'))));
  assert.deepEqual(errors,[]);
});

test('Routing runs the deployed bundle in workerd with temporary D1 and scheduled jobs',()=>{
  const {compatibility_date,compatibility_flags,durable_objects,migrations}=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
  const config=join(buildDir,'wrangler.json');
  buildSync({
    stdin:{contents:readFileSync('tests/worker-runtime.mjs','utf8'),loader:'js',resolveDir:buildDir},
    bundle:true,format:'esm',outfile:join(buildDir,'entry.mjs')
  });
  writeFileSync(config,JSON.stringify({
    name:'nemo-test',main:'entry.mjs',no_bundle:true,compatibility_date,compatibility_flags,durable_objects,migrations,
    d1_databases:[{binding:'DB',database_name:'nemo-test',database_id:'00000000-0000-0000-0000-000000000001'}]
  }));
  const binary=createRequire(import.meta.resolve('wrangler'))('workerd').default;
  execFileSync(binary,['test','--experimental','--data-dir',join(buildDir,'local-state'),config],{timeout:30000});
});

test('Routing requires a session and same origin across owner endpoints, including unknown routes',async t=>{
  const {env,login}=authFixture(t);
  const [cookie]=cookies(await login());
  const routes={
    GET:['agent','memories','models','chat-reply','ping','calendar-config','drive-config','gmail-config','project-files','projects','task-plans','ssh-job','ssh-resource','unknown'],
    POST:['agent','chat','image','sync','search','cloudflare-docs','learn','deepwiki','places','outlook','speech','browser-product','browser-wikipedia',
      'browser-page','cloud-browser','github','github/account','task-push','ssh-access','shares'],
    PUT:['memories','models','project-files','projects','task-plans'],PATCH:['task-plans','ssh-access'],DELETE:['memories','models','chat-reply','projects','ssh-resource']
  };
  for(const [method,paths] of Object.entries(routes)){
    for(const path of paths){
      const send=headers=>worker.fetch(new Request(base+'/api/'+path,{method,headers}),env);
      const guest=await send({});
      assert.equal(guest.status,401,method+' '+path);
      assert.equal(guest.headers.get('x-nemo-session'),'expired');
      assert.equal((await send({cookie,origin:'https://other.test'})).status,403,path);
      assert.equal((await send({cookie,'sec-fetch-site':'cross-site'})).status,403,path);
      assert.equal((await send({cookie,'sec-fetch-site':'same-site'})).status,403,path);
    }
  }
});

test('Routing keeps page aliases, exact API paths, callbacks and public assets distinct',async t=>{
  const {env,login,read}=authFixture(t);
  const [cookie]=cookies(await login());
  for(const path of ['/','/index.html','/aufgaben','/aufgaben/','/agent','/agent/','/coding','/coding/']){
    const res=await read(path,cookie);
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control'),/no-store/);
    const html=await res.text();
    assert.doesNotMatch(html,/id="login"/);
    assert.match(html,path.startsWith('/coding')?/Coding-Assistent/:path.startsWith('/agent')?/KI-Agent/:path.startsWith('/aufgaben')?/Geplante Aufgaben/:/id="cfgb"/);
  }
  for(const path of ['/geteilt','/geteilt/']){
    const res=await read(path);
    assert.match(res.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.match(await res.text(),/Geteilter Chat/);
  }
  for(const path of ['/sw.js','/assets/nemo-session.js','/assets/task-planner.js']){
    const res=await read(path);
    assert.equal(res.headers.get('cache-control'),'no-cache');
    assert.match(res.headers.get('content-type'),/javascript/);
  }
  for(const path of ['/api/unknown','/api/ping/','/api/drive-config/','/api/projects/','/api/ssh-agent/','/api/%70ing']){
    const res=await read(path,cookie);
    assert.equal(res.status,404,path);
    assert.deepEqual(await res.json(),{error:'Nicht gefunden.'});
    assert.equal(res.headers.get('cache-control'),'no-store');
  }
  assert.equal((await read('/api/ping?test=1',cookie)).status,200);
  assert.equal((await read('/api/ssh-agent')).status,405);
  assert.equal((await read('/api/ssh-report')).status,405);
  assert.equal((await read('/api/shared')).status,403);
  const head=await worker.fetch(new Request(base+'/api/github/callback',{method:'HEAD'}),env);
  assert.equal(head.status,401);
  assert.equal(head.body,null);
});

test('Routing preserves streaming, cancellation and provider response headers',async t=>{
  const {env,login}=authFixture(t);
  const [cookie]=cookies(await login());
  env.NVIDIA_API_KEY='local-test';
  const client=new AbortController();
  let signal,cancelled=false;
  const calls=t.mock.method(globalThis,'fetch',async(url,init)=>{
    signal=init.signal;
    assert.equal(init.headers.accept,'text/event-stream');
    assert.equal(init.headers.cookie,undefined);
    const stream=new ReadableStream({
      start(controller){controller.enqueue(new TextEncoder().encode('data: first\n\n'))},
      cancel(){cancelled=true}
    });
    return new Response(stream,{headers:{'content-type':'text/event-stream','retry-after':'7'}});
  });
  const result=await worker.fetch(new Request(base+'/api/chat',{method:'POST',headers:{cookie,origin:base},
    signal:client.signal,body:JSON.stringify({stream:true,messages:[]})}),env);
  assert.equal(calls.mock.callCount(),1);
  assert.equal(result.status,200);
  assert.equal(result.headers.get('content-type'),'text/event-stream');
  assert.equal(result.headers.get('cache-control'),'no-store');
  assert.equal(result.headers.get('retry-after'),'7');
  const reader=result.body.getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value),'data: first\n\n');
  client.abort();
  assert.ok(signal.aborted);
  await reader.cancel();
  assert.ok(cancelled);
});

test('Routing rejects invalid payloads and keeps unexpected internal errors private',async t=>{
  const {env,login,read}=authFixture(t);
  const [cookie]=cookies(await login());
  env.NVIDIA_API_KEY='local-test';
  for(const path of ['/api/chat','/api/sync']){
    for(const input of ['null','[]','{']){
      const res=await worker.fetch(new Request(base+path,{method:'POST',headers:{cookie},body:input}),env);
      assert.equal(res.status,400);
    }
  }
  const logs=t.mock.method(console,'error',()=>{});
  t.mock.method(env.DB,'prepare',()=>{throw new Error('test-private-data')});
  for(const path of ['/api/ping','/']){
    const res=await read(path+'?q=test-private-query',cookie);
    assert.equal(res.status,500);
    assert.match(res.headers.get('cache-control'),/no-store/);
    assert.doesNotMatch(await res.text(),/test-private/);
  }
  assert.equal(logs.mock.callCount(),2);
  assert.doesNotMatch(JSON.stringify(logs.mock.calls.map(call=>call.arguments)),/test-private|nemo-access/);
});

const travelFixture={
  fetchedAt:'2026-12-14T08:30:00Z',summary:'Wetterbericht aus Dresden · 7 °C\nA4 · +8 Min.',
  warnings:['Beide Richtungen prüfen.'],sources:[{title:'Wetterdaten',url:'https://open-meteo.com/'}],
  weather:[{label:'Dresden, Sachsen, Deutschland',timezone:'Europe/Berlin',
    selected:{temp:7,wind:12,rain:35,time:'2026-12-15T08:00',condition:'Heiter'},
    hours:Array.from({length:4},(_,i)=>({time:'2026-12-15T'+(10+i)+':00',temp:i+3,rain:10})),
    days:Array.from({length:7},(_,i)=>({date:'2026-12-'+(14+i),min:1,max:10,rain:55,condition:'Überwiegend klar'}))}],
  traffic:{when:'2026-12-15T08:00',planned:true,label:'Dresden → Leipzig',scope:'A4 · A14',
    items:[{title:'A4 <img src=x>',type:'Baustelle',direction:'Dresden → Leipzig',info:'Fahrbahnerneuerung',period:'bis Freitag'}]}
};
test('Travel mobile weather, route, draft and briefing review without auto-saving',async t=>{
  const {page,requests}=await openChat(t,true);
  const calls=[];
  await page.route(base+'/api/outlook',route=>{
    calls.push(route.request().postDataJSON());
    return route.fulfill({json:travelFixture});
  });
  await page.fill('#t','Mein Entwurf');
  const open=async()=>{await page.click('#toolsToggle');await page.click('#outlook-tool')};
  await open();
  await page.click('#out-data summary');
  assert.match(await page.innerText('#out-data'),/Cloudflare.*ohne Chatmodell.*Photon.*Open-Meteo/s);
  assert.doesNotMatch(await page.innerText('#out-recipients'),/OSRM|Overpass|Autobahn/);
  await page.click('[data-kind=traffic]');
  assert.match(await page.innerText('#out-recipients'),/Overpass.*Autobahn GmbH/);
  await page.fill('#out-place','A4');
  assert.doesNotMatch(await page.innerText('#out-recipients'),/Photon|Open-Meteo|OSRM|Overpass/);
  await page.click('[data-kind=both]');
  await page.fill('#out-place','Dresden');
  await page.fill('#out-to','Leipzig');
  assert.match(await page.innerText('#out-recipients'),/Photon.*Open-Meteo.*OSRM.*Autobahn GmbH/);
  assert.doesNotMatch(await page.innerText('#out-recipients'),/Overpass/);
  await page.selectOption('#out-day','1');
  assert.equal(await page.inputValue('#out-hour'),'12');
  await page.selectOption('#out-hour','8');
  await page.click('#out-submit');
  await page.waitForSelector('#out-results article');
  assert.deepEqual(calls,[{kind:'both',place:'Dresden',to:'Leipzig',day:1,hour:8}]);
  await page.click('#out-results summary');
  assert.equal(await page.locator('#out-results .out-day:visible').count(),7);
  assert.equal(await page.locator('#out-results img').count(),0);
  assert.match(await page.innerText('#out-results'),/A4 <img/);
  assert.equal(await page.locator('#out-results a').getAttribute('href'),'https://open-meteo.com/');
  await page.setViewportSize({width:320,height:620});
  assert.equal(await page.locator('#outlook-dialog .sheet-body').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  await page.click('#out-draft');
  assert.match(await page.inputValue('#t'),/^Mein Entwurf\n\nWetterbericht.*\nA4/);
  assert.ok(!requests.includes('/api/chat'));
  await open();
  await page.click('#out-submit');
  await page.click('#out-plan');
  await page.waitForSelector('#review-form');
  assert.equal(await page.inputValue('#task'),'/fahrt Dresden → Leipzig | +1 08:00');
  assert.equal(await page.inputValue('#time'),'07:00');
  assert.equal(await page.locator('#days input:checked').count(),7);
  assert.equal(requests.filter(r=>r==='/api/task-plans').length,1);
});

test('Travel changes discard stale results, preserve partial errors and permit retry',async t=>{
  const {page}=await openChat(t);
  let tries=0;
  await page.route(base+'/api/outlook',route=>++tries===1?route.fulfill({status:502,json:{error:'Wetterdienst nicht erreichbar.'}}):route.fulfill({json:travelFixture}));
  await page.click('#toolsToggle');await page.click('#outlook-tool');
  await page.fill('#out-place','Dresden');await page.click('#out-submit');
  await page.getByText('Wetterdienst nicht erreichbar.').waitFor();
  await page.click('#out-submit');await page.locator('#out-actions').waitFor();
  await page.fill('#out-place','Bonn');
  assert.equal(await page.isVisible('#out-actions'),false);
  assert.equal(await page.innerText('#out-results'),'');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#outlook-dialog'),false);
});

test('Travel automatic chat tool records report, sources and selected time',async t=>{
  const rounds=[],calls=[];
  const data={kind:'weather',place:'Dresden',day:1,hour:8};
  const {page}=await openChat(t,false,(params,route)=>{
    rounds.push(params);
    return route.fulfill(answer(rounds.length===1?{tool_calls:[{id:'forecast',type:'function',function:{name:'get_outlook',arguments:JSON.stringify(data)}}]}:{content:'Morgen sind es sieben Grad.'}));
  });
  await page.route(base+'/api/outlook',route=>{
    calls.push(route.request().postDataJSON());return route.fulfill({json:travelFixture});
  });
  await page.fill('#t','Wie wird morgen um 8 Uhr das Wetter in Dresden?');await page.click('#sd');
  await page.getByText('Morgen sind es sieben Grad.').waitFor();
  assert.ok(rounds[0].tools.some(t=>t.function.name==='get_outlook'));
  assert.deepEqual(calls,[data]);
  assert.match(rounds[1].messages.find(m=>m.role==='tool').content,/Wetterbericht aus Dresden/);
  assert.match(await page.locator('#msgs details.tool').textContent(),/7 °C/);
});

async function fakeSpeech(page){
  await page.addInitScript(()=>{
    const synth=new EventTarget();
    window.spoken=[];window.availableVoices=[];
    synth.getVoices=()=>window.availableVoices;
    synth.speak=u=>window.spoken.push(u);
    synth.cancel=()=>{window.spoken.at(-1)?.onerror({error:'canceled'})};
    Object.defineProperty(window,'speechSynthesis',{value:synth});
    Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {constructor(text){this.text=text}}});
  });
  await page.reload();
}

async function pickVoice(page,key){
  await page.check('#voice-list input[value="'+key+'"]');
}
async function switchVoice(page,key){
  await page.click('#speech-voice');
  await pickVoice(page,key);
  await page.click('#voice-apply');
}

async function openVoices(page){
  if(await page.getAttribute('#menu','aria-expanded')==='false')await page.click('#menu');
  await page.click('#cfgb');await page.click('#voices-tab');await page.click('#voice-settings');
}
async function saveVoice(page){
  await page.click('#voice-apply');await page.click('#sv');
  if(await page.isVisible('#side.open #close-sidebar'))await page.click('#close-sidebar');
}
async function readNow(page,button='[data-a=tts]'){
  await page.click(button);await page.click('#read-confirm');
}

test('Speech notice is optional per voice and can be restored in settings',async t=>{
  const {page}=await openChat(t);
  await fakeSpeech(page);
  await page.fill('#t','Test');await page.click('#sd');
  assert.equal(await page.locator('[data-a=voices],#out-voices').count(),0);
  await page.click('[data-a=tts]');
  assert.match(await page.innerText('#read-info'),/Ort unbekannt/);
  await page.check('#read-skip');await page.click('#read-cancel');
  assert.equal(await page.evaluate(()=>spoken.length),0);
  await page.click('[data-a=tts]');
  assert.ok(!await page.isChecked('#read-skip'));
  await page.check('#read-skip');await page.click('#read-confirm');await page.click('#speech-stop');
  await page.reload();await page.fill('#t','Test');await page.click('#sd');
  await page.locator('[data-a=tts]').last().click();await page.click('#speech-stop');
  await page.click('#cfgb');await page.click('#voices-tab');
  assert.ok(!await page.isChecked('#voice-notify'));
  await page.click('#voice-settings');await pickVoice(page,'magpie:Mia');await page.click('#voice-apply');
  await page.click('#cx');
  await page.click('#cfgb');await page.click('#voices-tab');
  assert.equal(await page.innerText('#voice-summary'),'Automatisch');
  assert.ok(!await page.isChecked('#voice-notify'));
  await page.check('#voice-notify');await page.click('#sv');
  await page.locator('[data-a=tts]').last().click();
  assert.ok(await page.isVisible('#read-notice'));
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{
    availableVoices.push({name:'Anna',lang:'de-DE',voiceURI:'anna',localService:true});
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  await page.locator('[data-a=tts]').last().click();
  assert.match(await page.innerText('#read-info'),/Anna · Lokal/);
  await page.check('#read-skip');await page.click('#read-confirm');await page.click('#speech-stop');
  await page.evaluate(()=>{
    availableVoices.splice(0,1,{name:'Google Deutsch',lang:'de-DE',voiceURI:'google',localService:false});
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  await page.locator('[data-a=tts]').last().click();
  assert.match(await page.innerText('#read-info'),/Cloud · Google/);
});

test('Speech picker groups, sorts and searches delayed browser voices without starting playback',async t=>{
  const {page,requests}=await openChat(t,true);
  await fakeSpeech(page);
  await page.fill('#t','Stimmen testen');await page.click('#sd');await openVoices(page);
  const names=()=>page.locator('#voice-list .voice-name:visible').allTextContents();
  const filter=key=>page.click('#voice-filters [data-filter="'+key+'"]');
  await filter('ai');
  assert.deepEqual(await names(),['Aria','Diego','Isabela','Jason','Leo','Louise','Mia','Pascal','Ray','Sofia']);
  await filter('local');
  assert.match(await page.innerText('#voice-list'),/keine lokalen Stimmen/);
  await page.fill('#voice-query','är');
  await page.evaluate(()=>{
    availableVoices.push(
      {name:'Anna',lang:'en-US',voiceURI:'anna',localService:true},
      {name:'Zora',lang:'de-DE',voiceURI:'zora',localService:true},
      {name:'Google Katja',lang:'de-DE',voiceURI:'katja',localService:false},
      {name:'Bärbel',lang:'de_DE',voiceURI:'barbel',localService:true},
      {name:'Ohne Ort',lang:'ungültig!',voiceURI:'unknown'},
      {name:'Microsoft '+ 'K'.repeat(65),lang:'fr-FR',voiceURI:'ms',localService:false});
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  assert.equal(await page.inputValue('#voice-query'),'är');
  assert.deepEqual(await names(),['Automatisch','Bärbel']);
  await page.click('#voice-clear');
  assert.deepEqual(await names(),['Automatisch','Bärbel','Zora','Anna']);
  await filter('cloud');
  assert.equal((await names()).length,12);
  await page.fill('#voice-query','deutsch GOOGLE');
  assert.deepEqual(await names(),['Google Katja']);
  await page.fill('#voice-query','Magpie pas');
  assert.deepEqual(await names(),['Pascal']);
  await page.keyboard.press('Enter');
  assert.equal(await page.innerText('#voice-selected'),'Pascal');
  await page.fill('#voice-query','xyz');
  assert.match(await page.innerText('#voice-list'),/Keine Stimme gefunden/);
  assert.ok(await page.isDisabled('#voice-apply'));
  assert.ok(await page.isDisabled('#voice-preview'));
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#voice-query'),'');
  assert.ok(await page.isVisible('#voice-dialog'));
  await filter('all');
  assert.equal((await names()).at(-1),'Ohne Ort');
  await page.fill('#voice-query','barbel de-DE');
  await pickVoice(page,'browser:barbel');
  assert.equal(await page.innerText('#voice-place'),'Lokal');
  await page.click('#voice-preview');
  assert.deepEqual(await page.evaluate(()=>[spoken[0].text,spoken[0].voice.name]),
    [await page.textContent('#voice-sample-text'),'Bärbel']);
  await page.click('#voice-clear');
  await pickVoice(page,'browser:ms');
  assert.equal(await page.innerText('#voice-preview'),'Hörprobe');
  for(const [width,height] of [[320,560],[670,340],[1280,800]]){
    await page.setViewportSize({width,height});
    assert.ok(await page.locator('#voice-dialog').evaluate(dialog=>{
      const rect=dialog.querySelector('#voice-apply').getBoundingClientRect();
      return rect.bottom<=innerHeight&&dialog.scrollHeight<=dialog.clientHeight&&
        [dialog,...dialog.querySelectorAll('.sheet-body,.sheet-foot,.settings-tabs')].every(el=>el.clientWidth>=el.scrollWidth);
    }),width+'px');
  }
  await page.click('#voice-close');
  assert.equal(await page.evaluate(()=>localStorage.getItem('nc.speech')),null);
  assert.ok(!requests.includes('/api/speech'));
});

test('Speech picker cancels edits, keeps position and supports moving from browser to AI while paused',async t=>{
  const {page}=await openChat(t,false,(params,route)=>route.fulfill(answer({content:'Anfang. Jetzt 5 °C in Berlin.'})));
  await monitorAudio(page);
  const calls=[];
  await page.route(base+'/api/speech',r=>{
    calls.push(r.request().postDataJSON());
    return r.fulfill({contentType:'audio/wav',body:testWave(5)});
  });
  await page.fill('#t','Wetter');await page.click('#sd');await readNow(page);
  await page.evaluate(()=>spoken[0].onboundary({charIndex:8}));
  await page.click('#speech-voice');await pickVoice(page,'magpie:Leo');
  await page.keyboard.press('Escape');
  assert.deepEqual(await page.evaluate(()=>spoken.map(u=>u.text)),['Anfang. Jetzt 5 °C in Berlin.','Jetzt 5 °C in Berlin.']);
  assert.equal(await page.evaluate(()=>localStorage.getItem('nc.speech')),null);
  await page.click('#speech-toggle');
  await switchVoice(page,'magpie:Leo');
  assert.equal(await page.innerText('#speech-toggle'),'Fortsetzen');
  assert.equal(calls.length,0);
  await page.click('#speech-toggle');
  await page.waitForFunction(()=>window.clips[0]?.currentTime>0);
  assert.deepEqual(calls,[{voice:'Leo',text:'Jetzt 5 Grad Celsius in Berlin.'}]);
  await page.click('#speech-voice');
  assert.ok(await page.evaluate(()=>clips[0].paused));
  await page.click('#voice-close');
  await page.waitForFunction(()=>!clips[0].paused);
  assert.equal(calls.length,1);
  await page.click('#speech-stop');
});

test('Speech discloses local, remote and unknown processing before selection and during playback',async t=>{
  const {page,requests}=await openChat(t,true);
  await fakeSpeech(page);
  await page.setViewportSize({width:320,height:560});
  await page.fill('#t','Bitte vorlesen');await page.click('#sd');
  await page.waitForSelector('[data-a=tts]');
  assert.equal(await page.innerText('[data-a=tts]'),'Vorlesen');
  await openVoices(page);
  await pickVoice(page,'browser:');
  assert.match(await page.textContent('#voice-info'),/unbekannten Cloud-Dienst/);
  await page.evaluate(()=>{
    availableVoices.push(
      {name:'Google Deutsch',lang:'de-DE',voiceURI:'google',localService:false},
      {name:'Microsoft Katja Online',lang:'de-DE',voiceURI:'ms',localService:false},
      {name:'Zoe',lang:'de-DE',voiceURI:'device',localService:true},
      {name:'Sonja',lang:'de-DE',voiceURI:'remote',localService:false},
      {name:'Unklar',lang:'de-DE',voiceURI:'unknown'});
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  assert.equal(await page.innerText('#voice-place'),'Lokal');
  assert.match(await page.textContent('#voice-info'),/diesem Gerät/);
  for(const [key,expected] of [['google','Cloud · Google'],['ms','Cloud · Microsoft'],
    ['remote','Cloud · Anbieter unbekannt'],['unknown','Ort unbekannt'],['device','Lokal']]){
    await pickVoice(page,'browser:'+key);
    assert.equal(await page.innerText('#voice-place'),expected);
    assert.ok((await page.getAttribute('#voice-list input:checked','aria-label')).includes(expected));
  }
  assert.ok(await page.locator('#voice-dialog .sheet-body').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.equal(await page.evaluate(()=>spoken.length),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('nc.speech')),null);
  await saveVoice(page);await readNow(page);
  assert.equal(await page.evaluate(()=>spoken.at(-1).voice.voiceURI),'device');
  assert.equal(await page.innerText('#speech-location'),'Lokal · Zoe');
  await switchVoice(page,'browser:ms');
  assert.equal(await page.evaluate(()=>spoken.at(-1).voice.voiceURI),'ms');
  assert.match(await page.innerText('#speech-location'),/Cloud · Microsoft.*laut Stimmname/);
  await page.click('#speech-stop');
  assert.equal(await page.innerText('[data-a=tts]'),'Vorlesen');
  await page.route(base+'/api/outlook',route=>route.fulfill({json:travelFixture}));
  await page.click('#toolsToggle');await page.click('#outlook-tool');
  await page.fill('#out-place','Dresden');await page.click('#out-submit');
  await page.waitForSelector('#out-read');
  assert.equal(await page.innerText('#out-read'),'Vorlesen');
  await page.click('#out-read');
  assert.match(await page.innerText('#read-info'),/Cloud · Microsoft/);
  await page.click('#read-confirm');
  await switchVoice(page,'browser:remote');
  assert.match(await page.innerText('#outlook-dialog #speech-location'),/Cloud · Anbieter unbekannt/);
  assert.ok(!requests.includes('/api/speech'));
});

test('Speech asks for a new selection when a saved local voice disappears',async t=>{
  const {page,requests}=await openChat(t);
  await fakeSpeech(page);
  await page.evaluate(()=>{
    availableVoices.push({name:'Anna',lang:'de-DE',voiceURI:'anna',localService:true});
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  await page.fill('#t','Test');await page.click('#sd');await openVoices(page);
  await pickVoice(page,'browser:anna');await saveVoice(page);await readNow(page);
  await page.evaluate(()=>{
    availableVoices.splice(0,1,{name:'Google Deutsch',lang:'de-DE',voiceURI:'google',localService:false});
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
  });
  assert.equal(await page.innerText('#speech-location'),'Lokal · Anna');
  await page.click('#speech-stop');
  assert.equal(await page.innerText('[data-a=tts]'),'Vorlesen');
  await page.click('[data-a=tts]');
  assert.ok(await page.isVisible('#voice-dialog'));
  assert.ok(await page.isDisabled('#voice-apply'));
  assert.match(await page.textContent('#voice-status'),/Stimme fehlt/);
  await page.evaluate(()=>speechSynthesis.dispatchEvent(new Event('voiceschanged')));
  assert.ok(await page.isDisabled('#voice-apply'));
  await pickVoice(page,'browser:google');
  assert.equal(await page.textContent('#voice-place'),'Cloud · Google');
  assert.equal(await page.evaluate(()=>spoken.length),1);
  assert.ok(!requests.includes('/api/speech'));
});

test('Speech mobile handles long answers, changing voices, pause, stale events, stop and preferences',async t=>{
  const {page}=await openChat(t,true,(params,route)=>route.fulfill(answer({content:'Hallo Welt. Dies ist ein Test. [Name](https://example.org) '+('Wort '.repeat(130))+'x'.repeat(370)+'\n\n```js\ngeheim();\n```'})));
  await fakeSpeech(page);
  await page.fill('#t','Test');await page.click('#sd');
  await readNow(page);
  assert.equal(await page.evaluate(()=>spoken.length),1);
  await page.evaluate(()=>{
    availableVoices.push({name:'Anna',lang:'de-DE',voiceURI:'anna',localService:true});
    speechSynthesis.dispatchEvent(new Event('voiceschanged'));
    spoken[0].onboundary({charIndex:6});
  });
  await page.click('#speech-toggle');
  assert.equal(await page.innerText('#speech-toggle'),'Fortsetzen');
  await switchVoice(page,'browser:anna');
  await page.selectOption('#speech-rate','1.5');
  await page.evaluate(()=>spoken[0].onend());
  assert.equal(await page.evaluate(()=>spoken.length),1);
  await page.click('#speech-toggle');
  assert.deepEqual(await page.evaluate(()=>[spoken[1].text.startsWith('Welt.'),spoken[1].voice.name,spoken[1].rate]),[true,'Anna',1.5]);
  assert.ok(await page.locator('#speech-bar').evaluate(el=>el.scrollWidth<=el.clientWidth));
  const parts=await page.evaluate(()=>{
    while(!document.getElementById('speech-bar').hidden&&spoken.length<50)spoken.at(-1).onend();
    return spoken.slice(1).map(u=>u.text);
  });
  assert.ok(parts.length>5&&parts.every(p=>p.length<=155));
  assert.doesNotMatch(parts.join(' '),/example.org|geheim/);
  assert.equal(await page.isVisible('#speech-bar'),false);
  await readNow(page);await page.click('#speech-stop');
  const before=await page.evaluate(()=>spoken.length);
  await page.evaluate(()=>spoken.at(-1).onend());
  assert.equal(await page.evaluate(()=>spoken.length),before);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('nc.speech'))),{voice:'anna',rate:'1.5'});
  await readNow(page);
  await page.click('#menu');await page.click('#nw');
  assert.equal(await page.isVisible('#speech-bar'),false);
});

test('Speech report player works inside dialog and recovers when unavailable',async t=>{
  const {page}=await openChat(t);
  await fakeSpeech(page);
  await page.route(base+'/api/outlook',route=>route.fulfill({json:travelFixture}));
  await page.click('#toolsToggle');await page.click('#outlook-tool');await page.fill('#out-place','Dresden');await page.click('#out-submit');
  await readNow(page,'#out-read');
  assert.match(await page.evaluate(()=>spoken[0].text),/Wetterbericht/);
  assert.ok(await page.isVisible('#outlook-dialog #speech-bar'));
  await page.selectOption('#speech-rate','1.25');
  assert.equal(await page.evaluate(()=>spoken.at(-1).rate),1.25);
  assert.ok(await page.isVisible('#out-results'));
  await page.evaluate(()=>spoken.at(-1).onerror({error:'synthesis-failed'}));
  await page.getByText(/Vorlesen fehlgeschlagen/).waitFor();
  await page.click('#speech-stop');await readNow(page,'#out-read');
  await page.click('#out-close');
  await page.waitForSelector('main #speech-bar',{state:'attached'});
  assert.equal(await page.isVisible('#speech-bar'),false);
});

function travelAPI(t){
  const calls=[];
  const now=new Date(),date=now.toISOString().slice(0,10),tomorrow=new Date(+now+86400000).toISOString().slice(0,10);
  const event={title:'A4 | Dresden',subtitle:'Dresden -> Chemnitz',coordinate:{long:13.6,lat:51.06},
    delayTimeValue:'8',averageSpeed:'35',startTimestamp:new Date(+now-1200000).toISOString(),description:['- Stockender Verkehr']};
  const feed={
    warning:[event,{...event,title:'A4 Köln',coordinate:{long:7,lat:51}},
      {...event,title:'Vorbei',endTimestamp:new Date(+now-5000).toISOString()},
      {...event,title:'Später',future:true}],
    closure:[{...event,title:'Sperrung West',description:['Ende: 31.12.99 um 09:00 Uhr','Arbeiten']},
      {...event,title:'Abgelaufen',description:['Ende: 01.01.20 um 10:00 Uhr']},
      {...event,title:'Ende unbekannt',description:[]}],
    roadworks:[]
  };
  t.mock.method(globalThis,'fetch',async(input,init)=>{
    const u=new URL(input);
    calls.push({u,init});
    if(u.hostname==='photon.komoot.io'){
      const name=u.searchParams.get('q');
      return Response.json({features:name==='Unbekannt'?[]:[{geometry:{type:'Point',coordinates:name==='Dresden'?[13.7,51.06]:[12.4,51.3]},
        properties:{countrycode:name==='Paris'?'FR':'DE',name,type:'city'}}]});
    }
    if(u.hostname==='api.open-meteo.com'){
      const time=[date+'T12:00',tomorrow+'T08:00',tomorrow+'T09:00'];
      return Response.json({timezone:'Europe/Berlin',current:{time:date+'T12:15',temperature_2m:8,wind_speed_10m:5,weather_code:3},
        hourly:{time,temperature_2m:[7,4,5],precipitation_probability:[0,80,40],weather_code:[3,71,61],wind_speed_10m:[0,11,12]},
        daily:{time:[date,tomorrow],weather_code:[3,71],temperature_2m_max:[12,5],temperature_2m_min:[0,-2],precipitation_probability_max:[10,80]}});
    }
    if(u.hostname==='overpass-api.de')return Response.json({elements:[{tags:{ref:'A 4'}},{tags:{ref:'A 4; B 6'}}]});
    if(u.hostname==='routing.openstreetmap.de')return Response.json({routes:[{distance:120300,legs:[{steps:[
      {ref:'A 4; E 40',distance:7000,geometry:{coordinates:[[13.7,51.06],[13.4,51.06]]}},
      {ref:'B 6',distance:90,geometry:{coordinates:[[13.4,51.06],[12.4,51.3]]}}
    ]}]}]});
    if(u.hostname==='verkehr.autobahn.de'){
      const service=u.pathname.split('/').at(-1);
      return feed[service]?Response.json({[service]:feed[service]},{headers:{date:feed.date||new Date().toUTCString()}}):new Response('busy',{status:503});
    }
    throw Error('Unexpected public service');
  });
  const request=(body,cookie=ownerCookie)=>fixtureFetch(new Request(base+'/api/outlook',
    {method:'POST',headers:{cookie,origin:base,'content-type':'application/json'},body:JSON.stringify(body)}));
  return {request,calls,feed};
}

test('Travel Worker filters roads and expired reports, includes current speeds and tolerates a failed feed',async t=>{
  const {request,calls,feed}=travelAPI(t);
  feed.roadworks=null;
  const response=await request({kind:'both',place:'Dresden',to:'Leipzig'});
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const r=await response.json();
  assert.equal(r.weather.length,2);
  assert.equal(r.weather[0].selected.rain,0);
  assert.deepEqual(r.traffic.roads,['A4']);
  assert.match(r.traffic.scope,/120 km/);
  assert.equal(r.traffic.items.length,3);
  assert.match(r.summary,/Stockender Verkehr · Ø 35 km\/h · \+8 Min/);
  assert.doesNotMatch(r.summary,/Köln|Später|Abgelaufen|Vorbei/);
  assert.match(r.summary,/Nicht abrufbar · A4 Baustelle/);
  assert.ok(r.sources.some(s=>s.title.includes('Open-Meteo')));
  assert.equal(calls.filter(c=>c.u.hostname==='verkehr.autobahn.de').length,3);
  assert.ok(calls.every(c=>!c.init.headers?.cookie&&!c.init.headers?.authorization));
});
test('Travel Worker resolves a future hour and skips live jams and works without an end',async t=>{
  const {request,calls}=travelAPI(t);
  const r=await (await request({kind:'both',place:'Dresden',day:1,hour:8})).json();
  assert.equal(r.weather[0].selected.temp,4);
  assert.equal(r.weather[0].selected.condition,'Schneefall');
  assert.match(r.weather[0].selected.time,/T08:00$/);
  assert.equal(r.weather[0].hours[0].wind,12);
  assert.equal(r.traffic.planned,true);
  assert.deepEqual(r.traffic.items.map(i=>i.title),['Sperrung West']);
  assert.match(r.summary,/Keine Stauprognose/);
  assert.ok(!calls.some(c=>c.u.pathname.endsWith('/warning')));
});
test('Travel Worker enforces owner, validates input and distinguishes missing coverage from no reports',async t=>{
  const {request,calls,feed}=travelAPI(t);
  const road={kind:'traffic',place:'A 4'};
  assert.equal((await request(road,'')).status,401);
  for(const body of [null,{}, {...road,place:'https://test.invalid'}, {...road,day:-1},{...road,hour:24},
    {...road,kind:'both'},{...road,day:'2'},{...road,to:'Dresden'}]){
    assert.equal((await request(body)).status,400);
  }
  assert.equal(calls.length,0);
  const abroad=await (await request({kind:'both',place:'Paris'})).json();
  assert.equal(abroad.weather.length,1);assert.equal(abroad.traffic,null);
  assert.match(abroad.summary,/deutsche Autobahnen/);
  const missing=await (await request({kind:'both',place:'Unbekannt',to:'Leipzig'})).json();
  assert.equal(missing.traffic,null);
  assert.equal(missing.weather[0].label,'Leipzig');
  assert.match(missing.summary,/nicht gefunden/);
  calls.length=0;feed.warning=[];feed.closure=[];
  const r=await (await request(road)).json();
  assert.match(r.summary,/Freie Fahrt ist damit nicht bestätigt/);
  assert.ok(calls.every(c=>c.u.pathname.startsWith('/o/autobahn/A4/services/')));
  assert.ok(r.traffic.asOf);
  feed.date=new Date(Date.now()-3600000).toUTCString();
  assert.equal((await request(road)).status,502);
  feed.warning=feed.closure=feed.roadworks=null;
  assert.equal((await request(road)).status,502);
});

// Short mono WAV fixtures exercise actual HTML audio decoding, not a second
// speechSynthesis mock. No API credentials, device speaker or network needed.
function testWave(seconds=0.15){
  const hz=22050,n=Math.round(hz*seconds),bytes=Buffer.alloc(44+2*n);
  bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16);bytes.writeUInt16LE(1,20);bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(hz,24);bytes.writeUInt32LE(hz*2,28);bytes.writeUInt16LE(2,32);
  bytes.writeUInt16LE(16,34);bytes.write('data',36);bytes.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++)bytes.writeInt16LE(Math.round(600*Math.sin(440*2*Math.PI*i/hz)),44+2*i);
  return bytes;
}
test('Speech Magpie Worker uses only German voices and rejects bad responses without passing secrets',async t=>{
  const {env,login}=authFixture(t);
  const [cookie]=cookies(await login());
  const request=body=>worker.fetch(new Request(base+'/api/speech',{method:'POST',
    headers:{origin:base,cookie,'content-type':'application/json'},body:JSON.stringify(body)}),env);
  const input={voice:'Mia',text:'Guten Morgen, wie geht es dir?'};
  assert.equal((await request(input)).status,503);
  env.NVIDIA_API_KEY='local-model-key';
  let reply;
  const calls=t.mock.method(globalThis,'fetch',async()=>reply);
  for(const body of [null,{},[],{...input,voice:'elsewhere'},{...input,text:'   '},{...input,text:'A'.repeat(321)}]){
    assert.equal((await request(body)).status,400);
  }
  assert.equal(calls.mock.callCount(),0);
  const audio=testWave();
  reply=new Response(audio,{headers:{'content-type':'audio/wav','x-provider-secret':'hidden'}});
  const result=await request({...input,history:'private',url:'https://example.org'});
  assert.equal(result.status,200);
  assert.equal(result.headers.get('content-type'),'audio/wav');
  assert.match(result.headers.get('cache-control'),/no-store/);
  assert.equal(result.headers.get('x-provider-secret'),null);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),audio);
  const [url,init]=calls.mock.calls[0].arguments;
  assert.equal(url,'https://877104f7-e885-42b9-8de8-f6e4c6303969.invocation.api.nvcf.nvidia.com/v1/audio/synthesize');
  assert.equal(init.redirect,'error');
  assert.equal(init.headers.authorization,'Bearer local-model-key');
  assert.equal(init.headers.cookie,undefined);
  assert.deepEqual(Object.fromEntries(init.body),{voice:'Magpie-Multilingual.DE-DE.Mia',language:'de-DE',
    encoding:'LINEAR_PCM',sample_rate_hz:'22050',text:input.text});
  for(const [status,expected] of [[200,502],[202,503],[401,503],[403,503],[429,429],[500,503]]){
    reply=new Response('sensitive technical information local-model-key',{status});
    const error=await request(input);
    assert.equal(error.status,expected);
    assert.doesNotMatch(await error.text(),/technical|local-model-key/);
  }
  reply=new Response(audio,{headers:{'content-length':'8000000'}});
  assert.equal((await request(input)).status,502);
});

async function monitorAudio(page){
  await page.addInitScript(()=>{
    window.clips=[];window.released=[];
    const AudioElement=Audio,revoke=URL.revokeObjectURL.bind(URL);
    window.Audio=class extends AudioElement{
      constructor(){super();clips.push(this)}
    };
    URL.revokeObjectURL=url=>{released.push(url);revoke(url)};
  });
  await fakeSpeech(page);
}
test('Speech Magpie mobile preview is separate, plays a WAV, remembers the voice and supports returning to browser speech',async t=>{
  const {page}=await openChat(t,true,(params,route)=>route.fulfill(answer({content:'Nur mein Antworttext. [Nemo](https://example.org)\n\n```js\nprivat();\n```'})));
  await monitorAudio(page);
  const calls=[],wave=testWave(5);
  await page.route(base+'/api/speech',r=>{
    calls.push(r.request().postDataJSON());
    return r.fulfill({contentType:'audio/wav',body:wave});
  });
  await page.fill('#t','Meine persönliche Frage');await page.click('#sd');await openVoices(page);
  await pickVoice(page,'magpie:Mia');
  assert.equal(await page.locator('#voice-list .voice-grid input').count(),10);
  assert.match(await page.textContent('#voice-heading-ai'),/KI-Stimmen.*Deutsch · NVIDIA-Cloud/);
  assert.equal(await page.innerText('#voice-place'),'Cloud · NVIDIA');
  await page.click('#voice-details summary');
  assert.match(await page.innerText('#voice-info'),/Cloudflare.*NVIDIA.*Beispielsatz/);
  await page.click('#voice-details summary');
  assert.equal(calls.length,0);
  await pickVoice(page,'magpie:Pascal');
  await page.click('#voice-preview');
  await page.waitForFunction(()=>window.clips[0]?.currentTime>0);
  assert.equal(calls.length,1);assert.equal(calls[0].voice,'Pascal');
  assert.equal(calls[0].text,await page.textContent('#voice-sample-text'));
  assert.doesNotMatch(calls[0].text,/Antworttext|persönliche/);
  await pickVoice(page,'magpie:Mia');
  assert.deepEqual(await page.evaluate(()=>[clips[0].paused,released.length,localStorage.getItem('nc.speech')]),[true,1,null]);
  await saveVoice(page);await readNow(page);
  await page.waitForFunction(()=>window.clips[1]?.currentTime>0);
  assert.equal(calls.length,2);
  assert.equal(calls[1].voice,'Mia');
  assert.equal(await page.innerText('#speech-voice'),'Mia');
  assert.match(await page.innerText('#speech-location'),/Cloud · NVIDIA Magpie über Cloudflare/);
  assert.match(calls[1].text,/Nur mein Antworttext/);
  assert.doesNotMatch(calls[1].text,/persönliche|example.org|privat/);
  assert.equal(await page.evaluate(()=>spoken.length),0);
  await page.click('#speech-toggle');
  assert.ok(await page.evaluate(()=>clips[1].paused));
  await page.selectOption('#speech-rate','1.25');
  assert.equal(await page.evaluate(()=>clips[1].playbackRate),1.25);
  await page.click('#speech-toggle');
  await page.waitForFunction(()=>!clips[1].paused);
  assert.equal(calls.length,2);
  await switchVoice(page,'magpie:Aria');
  await page.waitForFunction(()=>window.clips[2]?.currentTime>0);
  assert.equal(calls[2].voice,'Aria');
  await page.click('#speech-stop');
  assert.equal(await page.innerText('[data-a=tts]'),'Vorlesen');
  assert.equal(await page.evaluate(()=>released.length),3);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('nc.speech'))),{voice:'',magpie:'Aria',rate:'1.25'});
  await page.reload();
  await page.fill('#t','Eine neue Frage');await page.click('#sd');
  await readNow(page);
  await page.waitForFunction(()=>window.clips[0]?.currentTime>0);
  assert.equal(calls[3].voice,'Aria');
  await switchVoice(page,'browser:');
  assert.ok(await page.evaluate(()=>clips[0].paused&&spoken.length===1));
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('nc.speech')).magpie),undefined);
});

test('Speech Magpie speaks every section once, preloads one, and releases completed audio',async t=>{
  const content='Morgen erwartet dich ein sonniger Tag. '.repeat(24).trim();
  const {page}=await openChat(t,false,(params,route)=>route.fulfill(answer({content})));
  await monitorAudio(page);
  const calls=[];
  await page.route(base+'/api/speech',r=>{
    calls.push(r.request().postDataJSON());
    return r.fulfill({contentType:'audio/wav',body:testWave(calls.length===1?1:.15)});
  });
  await page.fill('#t','Hallo');await page.click('#sd');await openVoices(page);await pickVoice(page,'magpie:Mia');await saveVoice(page);await readNow(page);
  await page.waitForFunction(()=>clips[0]?.currentTime>.08);
  await page.click('#speech-toggle');
  assert.equal(calls.length,2);
  await page.click('#speech-toggle');
  await page.waitForSelector('#speech-bar',{state:'hidden',timeout:8500});
  assert.ok(calls.length>=4);
  assert.ok(calls.every(c=>c.text.length<=320&&c.voice==='Mia'));
  assert.equal(calls.map(c=>c.text).join(' '),content);
  assert.equal(await page.evaluate(()=>released.length),calls.length);
});

test('Speech Magpie cancels delayed work and offers a browser fallback after provider limits in a report',async t=>{
  const {page}=await openChat(t,true);
  await monitorAudio(page);
  await page.route(base+'/api/outlook',route=>route.fulfill({json:travelFixture}));
  await page.route(base+'/api/speech',route=>route.fulfill({status:429,json:{error:'NVIDIA-Limit erreicht.'}}));
  await openVoices(page);await pickVoice(page,'magpie:Mia');await saveVoice(page);
  await page.click('#toolsToggle');await page.click('#outlook-tool');await page.fill('#out-place','Dresden');await page.click('#out-submit');
  await readNow(page,'#out-read');
  await page.getByText('NVIDIA-Limit erreicht.').waitFor();
  assert.match(await page.innerText('#outlook-dialog #speech-location'),/NVIDIA Magpie über Cloudflare/);
  assert.match(await page.innerText('#speech-fallback'),/Ort unbekannt/);
  assert.ok(await page.locator('#speech-bar').evaluate(el=>el.clientHeight>=el.scrollHeight&&el.clientWidth>=el.scrollWidth));
  assert.equal(await page.evaluate(()=>spoken.length),0);
  await page.click('#speech-fallback');
  assert.match(await page.evaluate(()=>spoken[0].text),/Wetterbericht/);
  await page.click('#speech-stop');
  await page.evaluate(()=>{
    const send=window.nemoFetch;
    window.nemoFetch=(url,init)=>url==='/api/speech'?new Promise((resolve,reject)=>{
      window.speechRequest=init.signal;
      init.signal.addEventListener('abort',()=>reject(init.signal.reason));
    }):send(url,init);
  });
  await page.click('#out-close');await openVoices(page);await pickVoice(page,'magpie:Mia');await page.click('#voice-preview');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>speechRequest.aborted),true);
  assert.ok(await page.isVisible('#voices-pane'));
  await page.click('#voice-settings');await pickVoice(page,'magpie:Mia');await saveVoice(page);
  await page.click('#toolsToggle');await page.click('#outlook-tool');await page.fill('#out-place','Dresden');await page.click('#out-submit');
  await readNow(page,'#out-read');
  assert.equal(await page.evaluate(()=>speechRequest.aborted),false);
  await page.click('#out-close');
  await page.waitForFunction(()=>speechRequest.aborted);
  assert.equal(await page.isVisible('#speech-bar'),false);
});

test('Speech Magpie blocked playback reuses audio on user gesture and reads German units',async t=>{
  const {page}=await openChat(t,true,(params,route)=>route.fulfill(answer({content:'Dresden → Leipzig · 2026-12-14\nWind 15 km/h, 9 °C und 20 % Niederschlag.'})));
  await monitorAudio(page);
  await page.evaluate(()=>{
    const play=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(){
      HTMLMediaElement.prototype.play=play;
      return Promise.reject(new DOMException('Gesture required','NotAllowedError'));
    };
  });
  const calls=[];
  await page.route(base+'/api/speech',r=>{
    calls.push(r.request().postDataJSON());
    return r.fulfill({contentType:'audio/wav',body:testWave(1)});
  });
  await page.fill('#t','Wetter');await page.click('#sd');await openVoices(page);await pickVoice(page,'magpie:Mia');await saveVoice(page);await readNow(page);
  await page.getByText('Zum Abspielen auf „Fortsetzen“ tippen.').waitFor();
  assert.equal(await page.innerText('#speech-toggle'),'Fortsetzen');
  await page.click('#speech-toggle');
  await page.waitForFunction(()=>clips[0].currentTime>0);
  assert.equal(calls.length,1);
  assert.match(calls[0].text,/Dresden nach Leipzig, 14\.12\.2026/);
  assert.match(calls[0].text,/15 Kilometer pro Stunde, 9 Grad Celsius und 20 Prozent/);
  await page.click('#speech-stop');
});

test('Custom model dialog retries in place and ignores late replies while a new form is open',async t=>{
  const {page}=await openChat(t,true);
  await page.setViewportSize({width:320,height:560});
  let count=0;
  const first=Promise.withResolvers(),pending=Promise.withResolvers();
  await page.route(base+'/api/models',async route=>{
    assert.equal(route.request().method(),'GET');
    count++;
    if(count===1){pending.resolve();await first.promise;return route.fulfill({status:503,json:{error:'alt'}})}
    if(count===2)return route.fulfill({status:503,json:{error:'offline'}});
    return route.fulfill({json:{models:[]}});
  });
  const open=async()=>{await page.tap('#chat-model');await page.tap('#choice-menu .choice-api')};
  await open();await pending.promise;
  await page.tap('#api-models .sheet-x');await open();
  await page.waitForSelector('#api-retry');
  assert.equal(await page.isVisible('#api-save'),false);
  await page.tap('#api-retry');
  await page.waitForSelector('#api-save:enabled');
  await page.selectOption('#api-preset','0');
  await page.fill('#api-key','test-key');
  const late=page.waitForResponse(r=>r.url()===base+'/api/models');
  first.resolve();await (await late).finished();
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await page.inputValue('#api-key'),'test-key');
  assert.equal(await page.textContent('#api-status'),'');
  for(const endpoint of ['http://api.openai.com','https://api.openai.com/v1?key=test','https://demo@api.openai.com/v1']){
    await page.fill('#api-url',endpoint);
    assert.equal(await page.inputValue('#api-key'),'');
    assert.ok(await page.isDisabled('#api-key'));
    assert.ok(!await page.locator('#api-url').evaluate(e=>e.validity.valid));
    assert.doesNotMatch(await page.textContent('#api-target'),/OpenAI-Cloud|key=test/);
  }
  await page.fill('#api-url','https://example.org/v1');
  assert.ok(await page.isEnabled('#api-key'));
  assert.equal(count,3);
});

test('Custom model save completes before reopening without overwriting a later model choice',async t=>{
  const {page}=await openChat(t);
  const writing=Promise.withResolvers(),resume=Promise.withResolvers();
  const models=[];
  await page.route(base+'/api/models',async route=>{
    if(route.request().method()==='PUT'){
      writing.resolve();await resume.promise;
      models.push({ref:'custom:test',name:'Beispiel',model:'test',endpoint:'https://example.org/v1/chat/completions'});
      return route.fulfill({json:{models,selected:'custom:test'}});
    }
    return route.fulfill({json:{models}});
  });
  const open=async()=>{await page.click('#chat-model');await page.click('#choice-menu .choice-api')};
  await open();await page.selectOption('#api-preset','0');
  await page.fill('#api-key','test-key');await page.click('#api-save');await writing.promise;
  assert.equal(await page.inputValue('#api-key'),'');
  await page.click('#api-models .sheet-x');
  await page.click('#chat-model');
  await page.locator('#choice-menu button').filter({hasText:'Qwen4 35B'}).first().click();
  await open();
  assert.ok(await page.isDisabled('#api-save'));
  resume.resolve();await page.waitForSelector('#api-save:enabled');
  assert.match(await page.textContent('#api-list'),/Beispiel/);
  assert.equal(await page.textContent('#model-value'),'Qwen4 35B');
  assert.equal(await page.inputValue('#api-key'),'');
});

test('Custom model management on a phone, chat selection and credentials stay separate',async t=>{
  const sent=[];
  const {page}=await openChat(t,true,(params,route)=>{
    sent.push(params);
    return route.fulfill(answer({content:'Mein Modell antwortet.'}));
  });
  const {login,env}=authFixture(t);
  const [cookie]=cookies(await login());
  const secret='fake-key-123';
  await page.route(base+'/api/models',async route=>{
    const req=route.request();
    const res=await worker.fetch(new Request(base+'/api/models',{method:req.method(),headers:{
      cookie,origin:base,'content-type':'application/json'},body:req.postData()||undefined}),env);
    return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:await res.text()});
  });
  await page.setViewportSize({width:320,height:560});
  const manage=async()=>{
    await page.tap('#chat-model');
    await page.tap('#choice-menu .choice-api');
    await page.waitForSelector('#api-save:enabled');
  };
  await manage();
  await page.selectOption('#api-preset','0');
  assert.equal(await page.inputValue('#api-model'),'gpt-4.1-mini');
  assert.match(await page.textContent('#api-target'),/OpenAI-Cloud/);
  assert.ok(await page.locator('#api-models').evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth));
  await page.fill('#api-key',secret);
  await page.tap('#api-save');
  await page.waitForSelector('#api-models:not([open])',{state:'attached'});
  assert.equal(await page.inputValue('#api-key'),'');
  assert.equal(await page.textContent('#model-value'),'GPT-4.1 mini');
  assert.equal(await page.isVisible('#th'),false);
  await page.reload();
  await page.waitForSelector('#chat-model[title*="api.openai.com"]');
  await page.tap('#menu');
  await page.tap('#cfgb');
  await page.tap('#sv');
  await page.fill('#t','Wie geht es dir?');
  await page.tap('#sd');
  await page.getByText('Mein Modell antwortet.',{exact:true}).waitFor();
  assert.match(sent[0].model,/^custom:/);
  assert.ok(!JSON.stringify(sent).includes(secret));
  assert.ok(!await page.evaluate(s=>JSON.stringify(localStorage).includes(s),secret));
  await manage();
  assert.equal(await page.inputValue('#api-key'),'');
  await page.fill('#api-name','Eigenes GPT');
  await page.tap('#api-save');
  await page.waitForSelector('#api-models:not([open])',{state:'attached'});
  await page.tap('#chat-model');
  assert.match(await page.textContent('#choice-menu [aria-checked=true]'),/Eigenes GPT.*api.openai.com/);
  await page.locator('#choice-menu button').first().tap();
  assert.equal(await page.isVisible('#th'),true);
  await page.tap('#chat-model');
  await page.locator('#choice-menu button').filter({hasText:'Eigenes GPT'}).tap();
  await manage();
  await page.fill('#api-url','https://example.org/v1');
  assert.match(await page.textContent('#api-target'),/unbekannt/);
  assert.ok(await page.locator('#api-key').evaluate(k=>k.required));
  await page.tap('#api-remove');
  await page.tap('#notice-action');
  await page.waitForSelector('#api-models:not([open])',{state:'attached'});
  assert.equal(await page.textContent('#model-value'),'Nemotron 3 Ultra');
});

test('Custom model encryption, stale requests, background streaming and endpoint isolation',async t=>{
  const {login,read,env}=authFixture(t);
  const [cookie]=cookies(await login());
  const call=(body,path='models',method='PUT')=>worker.fetch(new Request(base+'/api/'+path,{method,headers:{
    cookie,origin:base,'content-type':'application/json'},body:JSON.stringify(body)}),env);
  const send=model=>call({model,messages:[{role:'user',content:'Hallo'}],stream:false,chat_template_kwargs:{},_nemoTools:{},max_tokens:16000},'chat','POST');
  const key='private-test-777',profile={name:'Erstes Modell',model:'custom-chat',key,endpoint:'https://cloud.example/v1'};
  for(const endpoint of ['http://cloud.example','https://localhost','https://127.0.0.1','https://[::1]',
    'https://key@cloud.example/v1','https://cloud.example/v1?k=x','https://cloud.example/v1#x']){
    assert.equal((await call({...profile,endpoint})).status,400,endpoint);
  }
  const {selected:ref,models}=await (await call(profile)).json();
  assert.equal(models[0].endpoint,profile.endpoint+'/chat/completions');
  assert.deepEqual(Object.keys(models[0]).sort(),['endpoint','model','name','ref']);
  assert.ok(!(await (await read('/api/models',cookie)).text()).includes(key));
  const row=await env.DB.prepare('SELECT * FROM chat_models').first();
  assert.ok(row.credential&&!JSON.stringify(row).includes(key));
  const sent=[];
  let status=200;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    sent.push({url,init});
    if(status!==200)return new Response(key,{status,headers:{location:'https://wrong.example/'}});
    if(JSON.parse(init.body).stream)return new Response(moonAnswer.body,{headers:{'content-type':moonAnswer.contentType}});
    return Response.json({choices:[{message:{content:'ok'}}]});
  });
  const changed={...models[0],endpoint:'https://other.example/v1'};
  assert.equal((await call(changed)).status,400);
  const {selected}=await (await call({...models[0],name:'Neu'})).json();
  assert.equal((await send(ref)).status,409);
  assert.equal((await call({...profile,ref})).status,409);
  assert.equal(sent.length,0);
  assert.equal((await send(selected)).status,200);
  const {url,init}=sent[0];
  assert.equal(url,models[0].endpoint);
  assert.equal(init.redirect,'manual');
  assert.equal(init.headers.authorization,'Bearer '+key);
  assert.deepEqual(Object.keys(JSON.parse(init.body)).sort(),['messages','model','stream']);
  assert.equal(JSON.parse(init.body).model,profile.model);
  const job=await replyFixture(env);
  await postReply(job,{model:selected,stream:true,messages:[{role:'user',content:'Mond'}]});
  assert.ok(!JSON.stringify(job.storage.job).includes(key));
  await job.alarm();
  assert.match(await (await savedReply(job)).text(),/Mond/);
  assert.equal(sent[1].init.headers.authorization,'Bearer '+key);
  for(status of [307,401,403,422]){
    const r=await send(selected);
    assert.equal(r.status,status===422?422:502);
    assert.ok(!(await r.text()).includes(key));
  }
  assert.equal(sent.length,6);
  await env.DB.prepare('UPDATE chat_models SET endpoint=?').bind('https://wrong.example/api').run();
  assert.equal((await send(selected)).status,502);
  assert.equal(sent.length,6);
  assert.equal((await call({ref:selected},'models','DELETE')).status,200);
  assert.equal((await send(selected)).status,409);
  assert.equal(sent.length,6);
});

test('Additional NVIDIA models use the selected catalog ID with provider defaults',async t=>{
  const sent=[];
  const {page}=await openChat(t,false,(params,route)=>{
    sent.push(params);
    return route.fulfill(answer({content:'Antwort '+sent.length}));
  });
  for(const [label,id] of [
    ['Mistral Large 4','mistralai/mistral-large-4-1t-a52b'],
    ['Qwen4 35B','qwen/qwen4-35b-a3b'],
    ['MiniMax M3.1 Flash','minimaxai/minimax-m3.1-flash'],
    ['GLM-5.3 Flash','z-ai/glm-5.3-flash']
  ]){
    await page.click('#chat-model');
    await page.locator('#choice-menu button').filter({hasText:label}).click();
    assert.match(await page.getAttribute('#chat-model','title'),/NVIDIA-Cloud/);
    assert.equal(await page.isVisible('#th'),false);
    const expected=sent.length+1;
    await page.fill('#t','Sag hallo');
    await page.click('#sd');
    await page.getByText('Antwort '+expected,{exact:true}).waitFor();
    assert.equal(sent.at(-1).model,id);
    assert.ok(!sent.at(-1).chat_template_kwargs);
  }
});

async function autoChat(t,name,args,flags={}){
  const rounds=[];
  const {page,requests}=await openChat(t,false,(params,route)=>{
    rounds.push(params);
    const call={id:'auto1',type:'function',function:{name,arguments:JSON.stringify(args)}};
    return route.fulfill(answer(rounds.length===1&&name?{tool_calls:[call]}:{content:'Auswertung fertig.'}));
  });
  await page.evaluate(flags=>localStorage.setItem('nc.cfg',JSON.stringify({tools:false,sshEnabled:false,plugins:true,...flags})),flags);
  await page.reload();
  const send=async text=>{await page.fill('#t',text);await page.click('#sd')};
  const done=async()=>{
    await page.getByText('Auswertung fertig.',{exact:true}).waitFor();
    assert.equal(rounds.length,2);
    assert.equal(rounds[1].tools,undefined);
    return JSON.stringify(rounds[1].messages.at(-1));
  };
  return {page,requests,rounds,send,done};
}

test('Plugin routing groups services and persists three independent switches',async t=>{
  const {page,rounds,send}=await autoChat(t,null,null,{tools:true,plugins:false,sshEnabled:true});
  await page.click('#toolsToggle');
  const group=id=>page.locator(id).evaluate(el=>{
    while(!el.classList.contains('tool-section'))el=el.previousElementSibling;
    return el.textContent;
  });
  for(const id of ['github','gmail','calendar','drive'])assert.equal(await group('#'+id+'-tool'),'Plugins');
  assert.equal(await group('#ssh-tool'),'Verbindungen');
  await page.click('#toolsToggle');await page.click('#cfgb');await page.click('#tools-tab');
  await page.check('#plugins-enabled');await page.uncheck('#tl');await page.uncheck('#ssh-enabled');await page.click('#sv');
  await page.reload();await send('Erzähle etwas.');
  await page.getByText('Auswertung fertig.',{exact:true}).waitFor();
  assert.deepEqual(rounds[0].tools.map(x=>x.function.name),['use_plugin']);
  await page.click('#cfgb');await page.click('#tools-tab');
  await page.uncheck('#plugins-enabled');await page.click('#sv');await send('Hallo');
  await page.getByText('Auswertung fertig.',{exact:true}).nth(1).waitFor();
  assert.equal(rounds[1].tools,undefined);
});

test('Plugin routing uses selected email in this response without sharing other messages',async t=>{
  const {page,send,rounds,done}=await autoChat(t,'use_plugin',{plugin:'gmail',query:'Workshop'});
  await page.route(base+'/api/gmail-config',r=>r.fulfill({json:{enabled:false}}));
  await send('Fasse meine Workshop Mail zusammen');
  await page.click('#gmail-demo');
  assert.equal(await page.inputValue('#gmail-query'),'Workshop');
  await page.click('#gmail-list button');
  assert.equal(rounds.length,1);
  assert.ok(await page.isHidden('#gmail-compose'));
  await page.click('#gmail-add');
  const result=await done();
  assert.match(result,/Workshop in Dresden/);
  assert.doesNotMatch(result,/Agenda für Montag/);
  assert.equal(await page.inputValue('#t'),'');
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(cur().msgs)),/Workshop in Dresden/);
});

test('Plugin routing handles calendar selection and preserves selected interval',async t=>{
  const {page,send,done}=await autoChat(t,'use_plugin',{plugin:'calendar',from:'2026-12-17',to:'2026-12-18'});
  await page.route(base+'/api/calendar-config',r=>r.fulfill({json:{enabled:false}}));
  await send('Was steht in meinem Kalender?');
  await page.click('#calendar-demo');
  assert.equal(await page.inputValue('#calendar-from'),'2026-12-17');
  await page.locator('#calendar-events label').filter({hasText:'Sport'}).click();
  assert.match(await page.innerText('#calendar-add'),/freigeben/);
  await page.click('#calendar-add');
  const result=await done();
  assert.match(result,/Sport/);assert.doesNotMatch(result,/Projekttag/);
});

test('Plugin routing only shares reviewed Drive text',async t=>{
  const {page,send,done}=await autoChat(t,'use_plugin',{plugin:'drive'});
  await page.route(base+'/api/drive-config',r=>r.fulfill({json:{enabled:false}}));
  await send('Lies meine Drive Datei.');
  const chooser=page.waitForEvent('filechooser');
  await page.click('#drive-local');
  await (await chooser).setFiles({name:'Hinweis.txt',mimeType:'text/plain',buffer:Buffer.from('Auswahl aus Drive')});
  assert.match(await page.innerText('#notice-dialog[open] #notice-info'),/Hinweis.txt/);
  await page.click('#notice-action');
  assert.match(await done(),/Auswahl aus Drive/);
  assert.equal(await page.locator('#chips [data-doc]').count(),0);
});

test('Plugin routing cancels without sending plugin content',async t=>{
  const {page,send,done}=await autoChat(t,'use_plugin',{plugin:'gmail'});
  await send('Nachrichten zusammenfassen');
  await page.click('#gmail-demo');await page.click('#gmail-close');
  const result=await done();
  assert.match(result,/übersprungen/);assert.doesNotMatch(result,/Workshop in Dresden/);
  await page.click('#toolsToggle');await page.click('#gmail-tool');
  assert.ok(await page.isHidden('#gmail-dialog .plugin-hint'));
});

for(const plugin of ['github_overview','github']){
  test('Plugin routing reads '+plugin+' from the user link',async t=>{
    const {page,send,done}=await autoChat(t,'use_plugin',{plugin,repo:'other/wrong'});
    const actions=[];
    await page.route(base+'/api/github',r=>{
      const req=r.request().postDataJSON();actions.push(req.action);
      assert.equal(req.repo,'org/Demo');
      return r.fulfill({json:req.action==='open'?{title:'Aktueller Stand',commit:ghCommit,ref:'main',
        entries:[{name:'README.md',kind:'file',oid:'e'.repeat(40),size:18}]}:{text:'Ausgewählte Datei'}});
    });
    await send('Lies https://github.com/org/Demo');
    if(plugin==='github'){
      await page.click('#gh-list button');await page.click('#gh-pick');await page.click('#gh-add');
    }
    const result=await done();
    assert.match(result,plugin==='github'?/Ausgewählte Datei/:/Aktueller Stand/);
    assert.deepEqual(actions,plugin==='github'?['open','file']:['open']);
  });
}

test('Plugin routing permits automatic SSH reads without other tools or any admin action',async t=>{
  const {page,send,done,rounds}=await autoChat(t,'ssh_read',{action:'git_version'},{plugins:false,sshEnabled:true});
  const jobs=[];
  await page.route(base+'/api/ssh-resource',r=>r.fulfill({json:{catalog:{session:'session',revision:'rev',
    programs:[{name:'git_version',level:'read'},{name:'install_package',level:'admin'}]}}}));
  await page.route(base+'/api/ssh-job**',r=>{
    if(r.request().method()==='POST'){jobs.push(r.request().postDataJSON());return r.fulfill({json:{}})}
    return r.fulfill({json:{state:'done',result:{exitCode:0,stdout:'git version 2.44',stderr:''}}});
  });
  await send('Welche Git-Version läuft bei mir?');
  assert.match(await done(),/git version 2.44/);
  assert.deepEqual(rounds[0].tools.map(x=>x.function.name),['ssh_read']);
  assert.ok(!rounds[0].tools[0].function.parameters.properties.action.enum.includes('install_package'));
  assert.deepEqual(jobs,[{action:'git_version',input:'',session:'session',revision:'rev',id:jobs[0].id}]);
});

test('Plugin routing rejects a forged SSH write without fetching a catalog',async t=>{
  const {send,requests,done}=await autoChat(t,'ssh_read',{action:'install_package',input:'git'},{plugins:false,sshEnabled:true});
  await send('Welche Version läuft bei mir?');
  assert.match(await done(),/nicht verfügbar/);
  assert.ok(!requests.some(p=>p.startsWith('/api/ssh-')));
});

test('Plugin routing uses only the status report and never forwards pairing or credentials',async t=>{
  const {page,send,done}=await autoChat(t,'ssh_read',{action:'status'},{plugins:false,sshEnabled:true});
  await page.route(base+'/api/ssh-resource',r=>r.fulfill({json:{report:{os:'Linux',arch:'arm64',cpus:4,release:'6.1'},
    pairing:'private-pairing',access:'private-access',catalog:{session:'secret-session'}}}));
  await send('Welche Architektur hat mein Gerät?');
  const result=await done();
  assert.match(result,/arm64/);assert.doesNotMatch(result,/private-|secret-session/);
});

test('Plugin routing supports explicit SSH status questions without a command helper',async t=>{
  const {page,send,done,requests,rounds}=await autoChat(t,'ssh_program',{action:'status'},{plugins:false,sshEnabled:true});
  await page.route(base+'/api/ssh-resource',r=>r.fulfill({json:{report:{os:'Linux',arch:'arm64',cpus:4,release:'6.1'},
    pairing:'private-pairing',access:'private-access',catalog:null}}));
  await send('Welches Betriebssystem läuft auf meinem Rechner?');
  const result=await done();
  assert.match(result,/Linux/);assert.doesNotMatch(result,/private-/);
  assert.deepEqual(rounds[0].tools[0].function.parameters.properties.action.enum,['status']);
  assert.ok(!requests.some(p=>p.startsWith('/api/ssh-job')));
});

test('Plugin routing parses fallback decisions and refuses unlisted services',async t=>{
  const {page}=await openChat(t);
  const names=await page.evaluate(()=>{
    const enabled=new Set(['use_plugin','ssh_read']);
    return [{tool:'use_plugin',plugin:'calendar'},{tool:'use_plugin',plugin:'unknown'},
      {tool:'ssh_read',action:'timezone'},{tool:'ssh_read',action:'set_hostname'}].map(
      d=>parseToolDecision(JSON.stringify(d),enabled)?.[0]?.function.name||null);
  });
  assert.deepEqual(names,['use_plugin',null,'ssh_read',null]);
});

test('Plugin routing identifies the custom model recipient before sharing any content',async t=>{
  const ref='custom:example';
  const {page,send,done,rounds}=await autoChat(t,'use_plugin',{plugin:'gmail'},{chatProfile:ref});
  await page.route(base+'/api/models',r=>r.fulfill({json:{models:[
    {ref,name:'Mein Chatmodell',endpoint:'https://api.mistral.ai/v1/chat/completions'}
  ]}}));
  await page.route(base+'/api/gmail-config',r=>r.fulfill({json:{enabled:false}}));
  await page.reload();
  await page.waitForSelector('#chat-model[title*="api.mistral.ai"]');
  await send('Fasse meine Mail zusammen.');
  const hint=await page.innerText('#gmail-dialog .plugin-hint');
  assert.match(hint,/api.mistral.ai.*Cloudflare/);
  assert.doesNotMatch(hint,/NVIDIA/);
  await page.keyboard.press('Escape');
  assert.match(await done(),/übersprungen/);
  assert.ok(rounds.every(r=>r.model===ref));
});

test('Plugin routing leaves personal calls from the background worker for the live chat',async()=>{
  for(const name of ['ssh_read','use_plugin']){
    const job=await replyFixture({});
    const call={id:'personal',type:'function',function:{name,arguments:name==='ssh_read'?'{"action":"status"}':'{"plugin":"calendar"}'}};
    await postReply(job,{_nemoTools:{version:1},tools:[{type:'function',function:{name}}],messages:[],stream:true});
    let requests=0;
    job.generate=async()=>{
      requests++;
      return Response.json({choices:[{message:{tool_calls:[call]},finish_reason:'tool_calls'}]});
    };
    await job.alarm();
    const res=await savedReply(job);
    assert.equal(res.headers.get('x-nemo-tools'),'1');
    assert.match(await res.text(),new RegExp(name));
    assert.equal(requests,1);
  }
});

// Execute the exact worker-generated Browser Run script in a second, isolated
// Chromium context. The fixture site is served entirely from memory.
async function cloudFixture(t){
  const {login,env}=authFixture(t);
  const [cookie]=cookies(await login());
  const remote=await browser.newPage({serviceWorkers:'block'});
  t.after(()=>remote.close());
  await remote.route('**/*',route=>route.fulfill({contentType:'text/html',body:`<!doctype html>
    <meta charset="utf-8"><title>Institut für Astronomie</title>
    <style>body{margin:0;padding:24px;font:18px system-ui;color:#152448;background:#f4f7ff}input,button{padding:10px;font:inherit;max-width:90%}a{display:block;margin:20px auto}</style>
    <h2>Institut für Astronomie</h2>
    <form><input type="search" placeholder="Suche"><button>Suchen</button></form>
    <p id="result">Nächste Vorlesung am Montag</p>
    <a href="/mittag">Mittagessen</a>
    <input type=file name="Unterlagen"><div style="height:950px"></div>Am Seitenende
    <script>
    document.querySelector('form').onsubmit=e=>{e.preventDefault();document.querySelector('#result').textContent='Ergebnis für '+document.querySelector('input').value};
    </script>`}));
  const runs=[],closes=[],lives=[];
  // The shim only transports CDP messages. Chromium executes the actual
  // isolated-world transfer function generated by the Worker.
  const programs=[];
  env.BROWSER={
    async connectSession(id,{targetId}){
      assert.equal(id,'CF-session');assert.equal(targetId,'CF-tab');
      const cdp=await remote.context().newCDPSession(remote);
      const socket=new EventTarget();
      socket.accept=()=>{};
      socket.close=()=>void cdp.detach().catch(()=>{});
      socket.send=async data=>{
        const {id,method,params}=JSON.parse(data);
        let packet;
        try{packet={id,result:await cdp.send(method,params)}}catch(e){packet={id,error:e.message}}
        socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(packet)}));
      };
      return {webSocket:{fetch:async()=>({webSocket:socket})}};
    },
    async script(code,options){
      programs.push(code);runs.push(options);
      const result=await Function('return ('+code+')')()({page:remote});
      return Response.json({success:true,result},{headers:{'cf-browser-session-id':'CF-session','cf-browser-target-id':'CF-tab'}});
    },
    async getLiveView(id,options){
      lives.push([id,options]);return {devtoolsFrontendUrl:'https://live.browser.run/ui/view?jwt=private-link'};
    },
    async closeSession(id){closes.push(id)}
  };
  const call=(action,token=cookie)=>worker.fetch(new Request(base+'/api/cloud-browser',{
    method:'POST',headers:{origin:base,cookie:token,'content-type':'application/json'},body:JSON.stringify(action)
  }),env);
  const bind=page=>page.route(base+'/api/cloud-browser',async route=>{
    const req=route.request(),meta=req.headers()['x-nemo-upload'];
    const r=meta?await worker.fetch(new Request(base+'/api/cloud-browser',{
      method:'POST',headers:{origin:base,cookie,'content-type':'application/octet-stream','x-nemo-upload':meta},
      body:req.postDataBuffer()
    }),env):await call(req.postDataJSON());
    await route.fulfill({status:r.status,json:await r.json()});
  });
  return {login,env,cookie,call,bind,runs,closes,lives,remote,programs};
}
const cloudStart={type:'open',url:'https://demo.example.org/'};
function cloudNext(frame,type,extra={}){
  return {type,address:frame.address,stamp:frame.stamp,step:frame.step,handle:frame.handle,...extra};
}
test('Cloud browser isolates sessions, checks targets and rejects duplicate or unapproved actions',async t=>{
  const {call,env,runs,remote,closes,login}=await cloudFixture(t);
  for(const url of ['http://example.org','https://user:pass@example.org','https://localhost','https://127.0.0.1','https://[::1]','https://0x7f000001','https://example.org:8080','file:///etc/hosts']){
    assert.equal((await call({type:'open',url})).status,400);
  }
  assert.equal((await call({type:'evaluate',code:'return 1'})).status,400);
  assert.equal(runs.length,0);
  const r=await call(cloudStart);assert.equal(r.status,200);
  assert.match(r.headers.get('cache-control'),/no-store/);
  const frame=await r.json();
  assert.match(frame.text,/Astronomie/);assert.match(frame.image,/^\/9j\//);
  assert.doesNotMatch(JSON.stringify(frame),/CF-session|CF-tab/);
  const link=frame.elements.find(e=>e.type==='a');
  const step=cloudNext(frame,'click',{id:link.id,label:link.label,kind:link.type,dest:link.dest,scroll:0});
  assert.equal((await call(step)).status,400);
  step.approve=true;
  const [other]=cookies(await login());
  assert.equal((await call(step,other)).status,410);
  assert.equal(runs.length,1);
  await remote.locator('a').evaluate(e=>e.textContent='Anderer Link');
  const next=await (await call(step)).json();
  assert.equal(next.changed,true);
  assert.equal((await call(step)).status,410);
  assert.equal(remote.url(),cloudStart.url);
  assert.equal(runs[1].sessionId,'CF-session');assert.equal(runs[1].targetId,'CF-tab');
  await call(cloudNext(next,'close'));
  assert.deepEqual(closes,['CF-session']);
  assert.equal((await call(cloudNext(next,'refresh'))).status,410);
  assert.equal((await env.DB.prepare('SELECT count(*) n FROM auth_browsers').first()).n,0);
});

test('Cloud browser automates ordinary keyboard actions, checks the result and preserves the draft',async t=>{
  const {page}=await openChat(t);
  const {bind,remote,closes}=await cloudFixture(t);await bind(page);
  const prompts=[];
  await page.route(base+'/api/chat',route=>{
    const body=route.request().postDataJSON();
    prompts.push(body);
    const input=JSON.parse(body.messages[1].content);
    const id=input.seite.elements.find(e=>e.type==='search').id;
    const command=[{action:'fill',id,text:'Mond'},{action:'enter',id},{action:'done',text:'Mond gefunden'}][prompts.length-1];
    return route.fulfill({json:{choices:[{message:{content:JSON.stringify(command)}}]}});
  });
  await page.fill('#t','Bestehender Entwurf');
  await page.click('#toolsToggle');await page.click('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.fill('#cb-task','Suche nach Mond');
  await page.click('#cb-start');await page.waitForSelector('#cb-send',{timeout:9000});
  assert.equal(await remote.inputValue('input[type=search]'),'Mond');
  assert.ok(!JSON.stringify(prompts).includes('Bestehender Entwurf'));
  assert.ok(await page.isHidden('#cb-approve'));
  assert.match(prompts.at(-1).messages[1].content,/Ergebnis für Mond/);
  assert.equal(await page.inputValue('#cb-output'),'Mond gefunden');
  await page.click('#cb-send');
  assert.match(await page.inputValue('#t'),/^Bestehender Entwurf[\s\S]*Cloud-Browser[\s\S]*Mond gefunden/);
  await page.waitForTimeout(100);
  assert.deepEqual(closes,['CF-session']);
});

test('Cloud browser on mobile allows manual clicks, scrolling, upload refusal and live takeover',async t=>{
  const {page}=await openChat(t,true);const {bind,remote,lives}=await cloudFixture(t);
  await bind(page);await page.tap('#toolsToggle');await page.tap('#cloud-tool');
  await page.fill('#cb-url','demo.example.org');
  await page.tap('#cb-start');await page.waitForSelector('#cb-screen');
  await page.locator('#cb-screen').evaluate(i=>i.decode());
  assert.ok(await page.locator('#cloud').evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth));
  const box=await remote.locator('input[type=search]').boundingBox();
  const img=await page.locator('#cb-screen').boundingBox();
  await page.touchscreen.tap(img.x+(box.x+10)*img.width/412,img.y+(box.y+10)*img.height/580);
  await page.fill('#cb-input','Saturn');await page.tap('#cb-typing button:first-of-type');
  await page.waitForSelector('#cb-typing:not([hidden])');
  assert.equal(await remote.inputValue('input[type=search]'),'Saturn');
  const file={name:'beispiel.txt',mimeType:'text/plain',buffer:Buffer.from('Beispiel')};
  await page.setInputFiles('#cb-file',file);
  await page.waitForSelector('#cb-yes');
  assert.match(await page.innerText('#cb-confirm'),/demo.example.org[\s\S]*beispiel.txt/);
  await page.tap('#cb-no');
  assert.equal(await remote.locator('input[type=file]').evaluate(e=>e.files.length),0);
  await page.setInputFiles('#cb-file',file);await page.tap('#cb-yes');
  await page.waitForSelector('#cb-live:enabled');
  assert.equal(await remote.locator('input[type=file]').evaluate(e=>e.files[0].text()),'Beispiel');
  await page.tap('[data-cb="down"]');await page.waitForSelector('#cb-live:enabled');
  assert.ok(await remote.evaluate(()=>scrollY>0));
  await page.tap('#cb-live');await page.waitForSelector('#cb-live-link');
  assert.equal(lives[0][1].targetId,'CF-tab');assert.equal(lives[0][1].expiresInMs,60000);
  assert.ok(await page.isDisabled('#cb-run'));
  await page.tap('[data-cb="refresh"]');await page.waitForSelector('#cb-live-link',{state:'hidden'});
  assert.equal(await page.getAttribute('#cb-live-link','href'),null);
  await page.tap('#cb-end');
  assert.doesNotMatch(await page.evaluate(()=>JSON.stringify(localStorage)),/private-link|beispiel.txt|Saturn/);
});

test('Cloud browser pauses before late AI replies and blocks automatic input on login screens',async t=>{
  const {page}=await openChat(t);
  const {bind,remote,runs}=await cloudFixture(t);await bind(page);
  const pending=Promise.withResolvers(),started=Promise.withResolvers();
  let requests=0;
  await page.route(base+'/api/chat',async route=>{
    requests++;started.resolve();await pending.promise;
    await route.fulfill({json:{choices:[{message:{content:'{"action":"down"}'}}]}}).catch(()=>{});
  });
  await page.click('#toolsToggle');await page.click('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.fill('#cb-task','Scrolle nach unten');
  await page.click('#cb-start');await page.waitForSelector('#cb-pause');await started.promise;
  await page.click('#cb-pause');pending.resolve();
  await remote.evaluate(()=>document.body.insertAdjacentHTML('afterbegin','<input type="password" autocomplete="new-password" value="sensitive">'));
  await page.click('[data-cb="refresh"]');
  await page.getByText('Anmeldung oder geschütztes Feld erkannt.',{exact:false}).waitFor();
  assert.equal(requests,1);assert.equal(runs.length,2);
  assert.ok(await page.isDisabled('#cb-run'));assert.ok(await page.isDisabled('#cb-copy'));
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('#cb-screen','src'),null);
});

test('Cloud browser tool opens inline on the supplied site and finishes without another approval',async t=>{
  const {page,send,rounds,done}=await autoChat(t,'cloud_browser',{url:'https://ignored.example.org/'},{plugins:false});
  const {bind,runs}=await cloudFixture(t);await bind(page);
  await page.click('#cfgb');await page.click('#tools-tab');
  assert.equal(await page.isChecked('#cloud-enabled'),true);
  await page.check('#cloud-enabled');await page.click('#sv');await page.reload();
  const waiting=Promise.withResolvers();
  await page.route(base+'/api/chat',async r=>{
    if(r.request().postDataJSON().stream)return r.fallback();
    await waiting.promise;
    await r.fulfill({json:{choices:[{message:{content:JSON.stringify({action:'done',text:'Veranstaltung am Montag'})}}]}});
  });
  await send('Finde Veranstaltungen auf '+cloudStart.url);
  await page.waitForSelector('#cloud[open]');
  assert.deepEqual(rounds[0].tools.map(x=>x.function.name),['cloud_browser']);
  await page.waitForSelector('#msgs #cb-screen[src]');
  assert.equal(await page.inputValue('#cb-url'),cloudStart.url);assert.equal(runs.length,1);
  assert.ok(!await page.locator('#cloud').evaluate(d=>d.matches(':modal')));
  waiting.resolve();
  const sent=await done();
  assert.match(sent,/Veranstaltung am Montag/);
  assert.doesNotMatch(sent,/Astronomie|CF-session|private-link|Vorlesung|base64/);
});

test('Cloud browser disallows AI-invented uploads',async t=>{
  const {page}=await openChat(t);
  const {bind,runs,remote}=await cloudFixture(t);await bind(page);
  await page.route(base+'/api/chat',r=>r.fulfill({json:{choices:[{message:{content:'{"action":"upload","id":0,"text":"datei"}'}}]}}));
  await page.click('#toolsToggle');await page.click('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.fill('#cb-task','Finde den nächsten Termin');
  await page.click('#cb-start');await page.getByText('Kein eindeutiger Schritt',{exact:false}).waitFor();
  assert.equal(runs.length,1);assert.equal(await remote.inputValue('input[type=search]'),'');
  await page.click('#cb-end');
});

test('Cloud browser releases failed starts and reports service limits without leaking credentials',async t=>{
  const {call,env,closes}=await cloudFixture(t);
  env.BROWSER.script=async()=>new Response('service-secret',{status:429,headers:{'cf-browser-session-id':'failed-session'}});
  const r=await call(cloudStart);
  assert.equal(r.status,429);assert.doesNotMatch(await r.text(),/service-secret/);
  assert.deepEqual(closes,['failed-session']);
  delete env.BROWSER;
  assert.equal((await call(cloudStart)).status,503);
});

test('Cloud browser follows an approved link, rejects a stale URL and closes on logout',async t=>{
  const {call,env,cookie,remote,closes}=await cloudFixture(t);
  const a=await (await call(cloudStart)).json();
  const link=a.elements.find(e=>e.type==='a');
  const b=await (await call(cloudNext(a,'click',{
    id:link.id,label:link.label,kind:link.type,dest:link.dest,scroll:0,approve:true
  }))).json();
  assert.equal(b.address,'https://demo.example.org/mittag');
  await remote.evaluate(()=>history.replaceState(null,'','?new=1'));
  const r=await call(cloudNext(b,'scroll',{direction:1}));
  assert.equal((await r.json()).changed,true);
  const logout=await postAuth(worker,env,'logout',{},cookie);
  assert.equal(logout.status,200);
  assert.deepEqual(closes,['CF-session']);
});

test('Cloud browser video task handles login and upload separately and continues in the chat',async t=>{
  const {page}=await openChat(t,true,(_,r)=>r.fulfill(answer({content:'Fertig mit Video.'})));
  const {bind,remote,programs}=await cloudFixture(t);await bind(page);
  await remote.route('https://www.instagram.com/**',r=>r.fulfill({contentType:'text/html',body:`<!doctype html>
    <title>Videos</title><h1>Videos</h1>
    <form method="post"><input autocomplete="username"><input type=password autocomplete="current-password"><button>Anmelden</button></form>
    <script>document.querySelector("form").onsubmit=e=>{
      e.preventDefault();
      if(e.target.elements[0].value!=='sample-name'||e.target.elements[1].value!=='mock-pass-241')return;
      document.body.innerHTML='<input type=file name="Video" accept="video/*"><p>Bereit</p>';
      document.querySelector("input").onchange=e=>document.querySelector('p').textContent='Video angekommen '+e.target.files[0].size;
    }</script>`}));
  const requests=[];
  await page.route(base+'/api/chat',async r=>{
    const b=r.request().postDataJSON();requests.push(b);
    if(b.stream||!b.messages[0].content.includes('Du steuerst den Cloud-Browser'))return r.fallback();
    const task=JSON.parse(b.messages[1].content);
    const next=task.seite.text.includes('angekommen')?{action:'done',text:'Video angekommen'}:{action:'upload',id:task.dateifelder[0].id};
    return r.fulfill(answer({content:JSON.stringify(next)}));
  });
  const size=2*1024*1024+64;
  await page.setInputFiles('#fi',{name:'clip.mp4',mimeType:'video/mp4',buffer:Buffer.alloc(size,65)});
  await page.fill('#t','Lade auf Instagram mein Video hoch');await page.click('#sd');
  await page.waitForSelector('#msgs #cb-secret');
  assert.match(await page.innerText('#cb-confirm'),/https:\/\/www.instagram.com/);
  assert.equal(requests.filter(b=>b.messages[0].content.includes('Du steuerst den Cloud-Browser')).length,0);
  await page.fill('#cb-account','sample-name');await page.fill('#cb-secret','mock-pass-241');
  await page.click('#cb-chat');
  await page.getByText('Upload erlauben?',{exact:true}).waitFor({timeout:9000});
  assert.match(await page.innerText('#cb-confirm'),/Darf ich Inhalte auf https:\/\/www.instagram.com hochladen\?[\s\S]*clip.mp4/);
  assert.equal(await remote.locator('input').evaluate(e=>e.files.length),0);
  assert.equal(await page.inputValue('#cb-secret'),'');
  await page.click('#cb-always');
  await page.getByText('Fertig mit Video.',{exact:true}).waitFor({timeout:15000});
  assert.equal(await remote.locator('p').innerText(),'Video angekommen '+size);
  assert.doesNotMatch(JSON.stringify([programs,requests,await page.evaluate(()=>[localStorage,cur().msgs])]),/mock-pass-241|sample-name/);
  assert.ok(await page.evaluate(async()=>!!await cloudAccess.lookup('https://www.instagram.com','upload','another-chat')));
  await page.click('#menu');await page.click('#cfgb');await page.click('#tools-tab');await page.click('#cloud-permissions summary');
  await page.waitForSelector('#cloud-rules button');
  assert.equal(await page.locator('#cloud-rules button').count(),2);
  await page.locator('#cloud-rules button').first().click();
  await page.waitForFunction(()=>document.querySelectorAll('#cloud-rules button').length===1);
});

test('Cloud browser opens its own public HTTPS site in an independent profile',async t=>{
  const {env,remote,programs}=await cloudFixture(t);
  const site='https://nemo-chat.hackguy-101010.workers.dev';
  const post=(path,body,cookie='')=>worker.fetch(new Request(site+'/api/'+path,{method:'POST',
    headers:{origin:site,'x-nemo-auth':'1','content-type':'application/json',cookie},body:JSON.stringify(body)}),env);
  const [cookie]=cookies(await post('auth/login',{password:env.APP_PASSWORD}));
  const html=await (await worker.fetch(new Request(site+'/'),env)).text();
  await remote.route(site+'/**',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',body:html}):r.abort());
  const response=await post('cloud-browser',{type:'open',url:site+'/'},cookie);
  assert.equal(response.status,200);
  const page=await response.json();
  assert.ok(page.login);
  assert.ok(page.login.userId>=0);
  assert.equal(await remote.locator('#username').inputValue(),'');
  assert.equal(page.text,'');assert.equal(page.address,site+'/');
  assert.equal(await remote.locator('#password').inputValue(),'');
  assert.doesNotMatch(JSON.stringify(programs),/test-only-admin/);
  const attempt=cloudNext(page,'login',{...page.login,password:'fake',account:'Nemo'});
  assert.equal((await post('cloud-browser',attempt,cookie)).status,400);
  await remote.locator('form').evaluate(e=>e.action='https://different.example.org/');
  assert.equal((await post('cloud-browser',{...attempt,approve:true},cookie)).status,409);
  assert.equal(await remote.locator('#username').inputValue(),'');
  assert.equal(await remote.locator('#password').inputValue(),'');
});

const vaultMaster='local-only-test-passphrase';
async function createVault(page){
  await page.fill('#vault-master',vaultMaster);
  await page.fill('#vault-repeat',vaultMaster);
  await page.click('#vault-unlock-action');
  await page.waitForSelector('#vault-add');
}
async function addLogin(page,site='https://demo.example.org',account='sample-vault-name'){
  await page.click('#vault-add');
  if(site)await page.fill('#vault-site',site);
  await page.fill('#vault-account',account);
  await page.fill('#vault-password','demo-vault-secret');
  await page.click('#vault-save');
  await page.waitForSelector('#vault-list .vault-row');
}
test('Password vault mobile encrypts all fields, locks, rejects a bad password and supports changes',async t=>{
  const {page}=await openChat(t,true);
  await page.setViewportSize({width:320,height:560});
  const payloads=[];
  page.on('request',req=>payloads.push(req.postData()));
  const open=async()=>{
    await page.tap('#menu');await page.tap('#cfgb');await page.tap('#tools-tab');await page.tap('#vault-open');
  };
  await open();await createVault(page);
  await page.tap('#vault-add');
  await page.fill('#vault-site','http://demo.example.org');
  await page.fill('#vault-account','sample-vault-name');
  await page.tap('#vault-generate');
  assert.equal((await page.inputValue('#vault-password')).length,24);
  await page.tap('#vault-save');
  assert.ok(await page.isHidden('#vault-review'));
  assert.ok(await page.isHidden('#vault-unlock'));
  await page.waitForSelector('#vault-error:not(:empty)');
  await page.fill('#vault-site','demo.example.org');
  await page.fill('#vault-password','demo-vault-secret');
  await page.tap('#vault-save');await page.waitForSelector('#vault-list .vault-row');
  assert.equal(await page.inputValue('#vault-password'),'');
  assert.ok(await page.locator('#vault').evaluate(el=>[el,el.querySelector('.sheet-body')].every(e=>e.scrollWidth<=e.clientWidth+1)));
  const snapshot=await page.evaluate(async()=>{
    const req=indexedDB.open('nemo-vault');
    const row=await new Promise(resolve=>{req.onsuccess=()=>{
      const read=req.result.transaction('vault').objectStore('vault').get('data');
      read.onsuccess=()=>{req.result.close();resolve(read.result)};
    }});
    return {names:Object.keys(row).sort(),bytes:new TextDecoder().decode(row.data),stored:JSON.stringify(localStorage)};
  });
  assert.deepEqual(snapshot.names,['data','iv','revision','salt','version']);
  await page.tap('#vault-lock');
  assert.equal(await page.textContent('#vault-list'),'');
  await page.reload();await open();
  await page.fill('#vault-master','wrong-password');await page.tap('#vault-unlock-action');
  await page.getByText(/Masterpasswort falsch/).waitFor();
  assert.ok(await page.isHidden('#vault-add'));
  await page.clock.install();
  await page.fill('#vault-master',vaultMaster);await page.tap('#vault-unlock-action');
  await page.getByRole('button',{name:'Bearbeiten',exact:true}).tap();
  assert.ok(await page.locator('#vault-site').evaluate(e=>e.readOnly));
  assert.equal(await page.inputValue('#vault-password'),'demo-vault-secret');
  await page.fill('#vault-password','updated-vault-secret');await page.tap('#vault-save');
  await page.getByRole('button',{name:'Bearbeiten',exact:true}).tap();
  assert.equal(await page.inputValue('#vault-password'),'updated-vault-secret');
  await page.tap('#vault-edit .vault-back');
  await page.tap('#vault-list .vault-danger');await page.tap('#notice-action');
  await page.getByText('Noch keine Zugänge gespeichert.').waitFor();
  await page.clock.fastForward(301000);
  assert.ok(await page.isHidden('#vault'));
  assert.equal(await page.textContent('#vault-state'),'Gesperrt');
  assert.doesNotMatch(JSON.stringify({snapshot,payloads}),/vault-secret|sample-vault-name|local-only-test-passphrase/);
});

test('Password vault masks visible fields and clears an open removal prompt on idle lock',async t=>{
  const {page}=await openChat(t);
  await page.clock.install();
  await page.click('#cfgb');await page.click('#tools-tab');await page.click('#vault-open');
  await createVault(page);await addLogin(page);
  await page.click('#vault-list button:first-of-type');
  await page.click('#vault-show');
  assert.equal(await page.getAttribute('#vault-password','type'),'text');
  await page.clock.fastForward(31000);
  assert.equal(await page.getAttribute('#vault-password','type'),'password');
  assert.equal(await page.getAttribute('#vault-show','aria-pressed'),'false');
  await page.click('#vault-edit .vault-back');await page.click('#vault-list .vault-danger');
  await page.waitForSelector('#notice-dialog[open]');
  assert.match(await page.textContent('#notice-info'),/sample-vault-name/);
  await page.clock.fastForward(301000);
  await page.waitForFunction(()=>!document.getElementById('notice-info').textContent);
  assert.ok(await page.isHidden('#vault'));
  assert.ok(await page.isHidden('#notice-dialog'));
  await page.click('#vault-open');await page.fill('#vault-master',vaultMaster);
  await page.click('#vault-unlock-action');
  await page.getByText('sample-vault-name',{exact:true}).waitFor();
});

test('Password vault locks a second tab on change and rejects a stale write even without notifications',async t=>{
  const context=await browser.newContext({serviceWorkers:'block'});
  t.after(()=>context.close());
  const tab=async()=>{
    const {page}=await openChat(t,false,null,undefined,context);
    await page.click('#cfgb');await page.click('#tools-tab');await page.click('#vault-open');
    return page;
  };
  const unlock=async page=>{
    await page.fill('#vault-master',vaultMaster);await page.click('#vault-unlock-action');
    await page.waitForSelector('#vault-add');
  };
  const first=await tab();await createVault(first);
  const second=await tab();await unlock(second);
  await addLogin(first);
  await second.waitForSelector('#vault',{state:'hidden'});
  assert.equal(await second.textContent('#vault-state'),'Gesperrt');
  await context.addInitScript(()=>{window.BroadcastChannel=undefined});
  const stale=await tab();await unlock(stale);
  await stale.click('#vault-list button:first-of-type');
  await stale.fill('#vault-password','discard-this-change');
  await addLogin(first,'https://demo.example.org','second-account');
  await first.getByText('second-account',{exact:true}).waitFor();
  await stale.click('#vault-save');
  await stale.getByText(/Tresor wurde in einem anderen Tab geändert/).waitFor();
  assert.ok(await stale.isHidden('#vault'));
  await second.click('#vault-open');await unlock(second);
  assert.equal(await second.locator('#vault-list .vault-row').count(),2);
  await second.fill('#vault-search','sample-vault-name');
  await second.click('#vault-list button:first-of-type');
  assert.equal(await second.inputValue('#vault-password'),'demo-vault-secret');
});

test('Password vault offers the agent one use only and stops a site reflecting the password',async t=>{
  const {page}=await openChat(t);
  const {remote,bind}=await cloudFixture(t);await bind(page);
  await remote.route(cloudStart.url,r=>r.fulfill({contentType:'text/html',body:
    '<!doctype html><form method="post"><input autocomplete="username"><input id="pw" type=password autocomplete="current-password"><button>Anmelden</button></form>'+
    '<script>document.querySelector("form").onsubmit=e=>{e.preventDefault();document.body.textContent=document.querySelector("#pw").value}</script>'}));
  const outbound=[];
  page.on('request',req=>{
    if(req.url()!==base+'/api/cloud-browser'||req.postDataJSON().type!=='login')outbound.push(req.postData());
  });
  const result=page.evaluate(url=>cloudWindow.agent('Melde mich auf '+url+' an.',new AbortController().signal),cloudStart.url);
  await page.click('#cb-vault',{timeout:8000});
  await createVault(page);await addLogin(page,null);
  await page.click('#vault-list button');
  assert.match(await page.innerText('#vault-purpose'),/KI-Agent.*Nur für diesen Schritt/);
  assert.ok(await page.isHidden('#vault-chat'));
  await page.click('#vault-once');
  const reply=await result;
  assert.match(reply,/Schutz deiner Daten/);
  assert.doesNotMatch(JSON.stringify([reply,outbound]),/demo-vault-secret|local-only-test-passphrase/);
});

test('Password vault requires per-chat consent, supports one use, revocation and isolates forks and origins',async t=>{
  const {page}=await openChat(t,false,(_,r)=>r.fulfill(answer({content:'Anfrage beendet.'})));
  const {remote,bind,programs}=await cloudFixture(t);await bind(page);
  page.setDefaultTimeout(11000);
  const model=[],logins=[];
  await remote.route('https://demo.example.org/**',r=>r.fulfill({contentType:'text/html',body:
    '<!doctype html><form method="post"><input autocomplete="username"><input type=password autocomplete="current-password"><button>Anmelden</button></form>'+
    '<script>document.querySelector("form").onsubmit=e=>{e.preventDefault();document.body.textContent="Angemeldet"}</script>'}));
  page.on('request',req=>{
    if(req.url()===base+'/api/cloud-browser'&&req.postDataJSON().type==='login')logins.push(req.postDataJSON());
    else model.push(req.postData());
  });
  await page.route(base+'/api/chat',r=>{
    if(r.request().postDataJSON().stream)return r.fallback();
    return r.fulfill(answer({content:JSON.stringify({action:'done',text:'Fertig'})}));
  });
  const send=async()=>{
    await page.fill('#t','Öffne im Cloud-Browser https://demo.example.org/ und melde mich an.');
    await page.click('#sd');
  };
  const done=()=>page.waitForFunction(()=>!busy);
  const pick=async()=>{
    await page.click('#cb-vault');
    await page.waitForSelector('#vault-list .vault-row');
    assert.equal(await page.locator('#vault-list .vault-row').count(),1);
    await page.click('#vault-list button');
    await page.waitForSelector('#vault-review');
    assert.match(await page.innerText('#vault-review'),/sample-vault-name[\s\S]*demo.example.org[\s\S]*NVIDIA/);
  };
  await page.click('#cfgb');await page.click('#tools-tab');await page.click('#vault-open');
  await createVault(page);await addLogin(page);await addLogin(page,'https://other.example.org','other-account');
  await page.click('#vault-close');await page.click('#cx');
  await page.evaluate(()=>cloudAccess.save('https://demo.example.org','login|'+(activeModel()||ULTRA),null,{account:'old',password:'legacy'}));
  await send();await page.waitForSelector('#cb-vault');
  assert.equal(await page.isVisible('#cb-always'),false);
  await pick();assert.equal(logins.length,0);
  await page.click('#vault-once');await done();
  assert.equal(logins.length,1);assert.equal(logins[0].password,'demo-vault-secret');
  await send();await pick();assert.equal(logins.length,1);
  await page.click('#vault-chat');await done();
  await send();await done();assert.equal(logins.length,3);
  const first=await page.evaluate(()=>curId);
  await page.evaluate(()=>forkChat(cur(),cur().msgs.length-1));
  assert.notEqual(await page.evaluate(()=>curId),first);
  await send();await pick();await page.click('#vault-close');await done();
  assert.equal(logins.length,3);
  await page.evaluate(id=>switchChat(id),first);
  await page.click('#cfgb');await page.click('#tools-tab');await page.click('#vault-open');
  await page.click('#vault-grants button');
  await page.click('#vault-close');await page.click('#cx');
  await send();await page.waitForSelector('#cb-vault');await page.click('#cb-no');await done();
  assert.equal(logins.length,3);
  assert.doesNotMatch(JSON.stringify([model,programs,await page.evaluate(()=>[localStorage,chats])]),/demo-vault-secret|sample-vault-name|other-account|local-only-test-passphrase/);
});

test('Cloud browser permissions are bound to site, purpose, chat and model',async t=>{
  const {page}=await openChat(t);
  assert.deepEqual(await page.evaluate(async()=>{
    const site='https://demo.example.org',login='login|model',data={account:'demo',password:'fake-password'};
    await cloudAccess.save(site,login,'chat1',data);
    const saved=await cloudAccess.lookup(site,login,'chat1');
    const req=indexedDB.open('nemo-browser-access',1);
    const row=await new Promise(ok=>{req.onsuccess=()=>{
      const q=req.result.transaction('grants').objectStore('grants').get(saved.id);
      q.onsuccess=()=>{req.result.close();ok(q.result)};
    }});
    const result=[saved.secret.password,row.key.extractable,JSON.stringify(row).includes(data.password),
      await cloudAccess.lookup(site,login,'chat2'),await cloudAccess.lookup(site,'upload','chat1'),
      await cloudAccess.lookup(site,'login|different','chat1'),await cloudAccess.lookup('https://other.example.org',login,'chat1')];
    await cloudAccess.dropChat('chat1');
    result.push(await cloudAccess.lookup(site,login,'chat1'));
    return result;
  }),['fake-password',false,false,null,null,null,null,null]);
});

test('Cloud browser leaves private information out of the model until allowed and asks before filling',async t=>{
  const {page}=await openChat(t);const {remote,bind}=await cloudFixture(t);await bind(page);
  await remote.route(cloudStart.url,r=>r.fulfill({contentType:'text/html',body:'<p>me@example.org</p><input type=email name="Email">'}));
  let requests=0;
  await page.route(base+'/api/chat',r=>{
    requests++;
    return r.fulfill(answer({content:JSON.stringify({action:'fill',id:0,text:'me@example.org'})}));
  });
  await page.click('#toolsToggle');await page.click('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.fill('#cb-task','Fülle das Feld aus');
  await page.click('#cb-start');await page.getByText('Private Seite verwenden?').waitFor();
  assert.equal(requests,0);
  await page.click('#cb-yes');await page.getByText('Private Angabe verwenden?').waitFor();
  assert.equal(requests,1);
  await page.click('#cb-no');
  assert.equal(await remote.inputValue('input'),'');
  assert.equal(await page.evaluate(()=>cloudAccess.lookup('https://demo.example.org','read|'+activeModel(),curId)),null);
});

test('Cloud browser refuses a changed login form before entering account data',async t=>{
  const {call,remote}=await cloudFixture(t);
  await remote.route(cloudStart.url,r=>r.fulfill({contentType:'text/html',body:`<form action="/login" method="post">
    <input type="email"><input type="password" name="password"><button>Anmelden</button></form>`}));
  const frame=await (await call(cloudStart)).json();
  assert.ok(frame.login);
  await remote.locator('form').evaluate(e=>e.action='/create-account');
  const attempt=cloudNext(frame,'login',{...frame.login,account:'demo@example.org',password:'fake',approve:true});
  assert.equal((await call(attempt)).status,409);
  assert.deepEqual(await remote.locator('input').evaluateAll(inputs=>inputs.map(e=>e.value)),['','']);
});

test('Cloud browser saved upload rules only transfer the file picked for this request',async t=>{
  const {page}=await openChat(t,false,(_,r)=>r.fulfill(answer({content:'Anhang verarbeitet.'})));
  const {bind,remote}=await cloudFixture(t);await bind(page);
  await page.evaluate(()=>cloudAccess.save('https://demo.example.org','upload',null));
  await page.route(base+'/api/chat',async r=>{
    const b=r.request().postDataJSON();
    if(b.stream||!b.messages[0].content.includes('Du steuerst den Cloud-Browser'))return r.fallback();
    const task=JSON.parse(b.messages[1].content);
    const action=task.dateifelder.length?{action:'upload',id:task.dateifelder[0].id}:{action:'done',text:'Im Dateifeld'};
    return r.fulfill(answer({content:JSON.stringify(action)}));
  });
  await page.fill('#t','Lade meine Datei auf '+cloudStart.url+' hoch');await page.click('#sd');
  await page.waitForSelector('#msgs #cb-local');
  assert.equal(await page.isVisible('#cb-yes'),false);
  assert.equal(await remote.locator('input[type=file]').evaluate(e=>e.files.length),0);
  await page.setInputFiles('#cb-local',{name:'upload.txt',mimeType:'text/plain',buffer:Buffer.from('lokal')});
  await page.getByText('Anhang verarbeitet.',{exact:true}).waitFor({timeout:9500});
  assert.equal(await remote.locator('input[type=file]').evaluate(e=>e.files[0].text()),'lokal');
  assert.equal(await page.evaluate(()=>cloudUploadIntent('Wie kann ich meine Datei hochladen?')),false);
});

test('Cloud browser replans a stale inline link and scrolls to the destination without user interaction',async t=>{
  const {page,send,done}=await autoChat(t,'cloud_browser',{}, {plugins:false});
  const {remote,bind}=await cloudFixture(t);await bind(page);
  page.setDefaultTimeout(12000);
  const visits=[],commands=[],inputs=[];
  await remote.route('https://demo.example.org/**',r=>{
    const path=new URL(r.request().url()).pathname;
    visits.push(path);
    const html={
      '/':'<a href="/Geographie">Geographie</a>',
      '/Geographie':'<h1>Geographie</h1><div style="height:1650px"></div><a href="/Deutschland">Deutschland</a>',
      '/Deutschland':'<h1>Bundesrepublik Deutschland</h1>'
    };
    return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'+html[path]});
  });
  page.on('request',req=>{
    if(req.url()===base+'/api/cloud-browser')commands.push(req.postDataJSON());
  });
  await page.route(base+'/api/chat',async r=>{
    const b=r.request().postDataJSON();
    if(b.stream||!b.messages[0].content.includes('Du steuerst den Cloud-Browser'))return r.fallback();
    const input=JSON.parse(b.messages[1].content),view=input.seite;
    inputs.push(input);
    if(inputs.length===1){
      // A late-loaded navigation item now occupies the original ID.
      await remote.evaluate(()=>document.body.insertAdjacentHTML('afterbegin','<a href="/falsch">Kontakt</a>'));
    }
    const link=view.elements.find(e=>e.label==='Geographie'||e.label==='Deutschland');
    const action=link?{action:'click',id:link.id}:view.canScrollDown?{action:'down'}:
      {action:'done',text:view.text};
    return r.fulfill(answer({content:JSON.stringify(action)}));
  });
  await send('Navigiere auf '+cloudStart.url+' nur über Links nach Deutschland.');
  assert.match(await done(),/Bundesrepublik Deutschland/);
  assert.deepEqual(visits,['/','/Geographie','/Deutschland']);
  assert.deepEqual(commands.slice(0,4).map(c=>c.type),['open','click','refresh','click']);
  assert.deepEqual(commands.slice(1,4).map(c=>c.step),[0,1,2]);
  assert.deepEqual(commands.filter(c=>c.type==='click').map(c=>c.id),[0,1,0]);
  assert.deepEqual(Object.keys(commands[2]).sort(),['address','handle','mobile','stamp','step','type']);
  assert.equal(inputs[1].schritte[0].action,'refresh');
  assert.equal(inputs[2].seite.canScrollUp,false);
  assert.equal(inputs[2].seite.canScrollDown,true);
  assert.doesNotMatch(inputs[2].seite.text,/Deutschland/);
  assert.ok(commands.filter(c=>c.type==='scroll').length>=2);
  assert.equal(inputs.at(-2).seite.canScrollUp,true);
  assert.equal(inputs.at(-2).seite.canScrollDown,false);
});

test('Cloud browser finds a mobile form below the fold and recaptures a late URL change without repeating input',async t=>{
  const {page}=await openChat(t,true);
  const {remote,bind}=await cloudFixture(t);await bind(page);
  await remote.route(cloudStart.url,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><h1>Archiv</h1><div style="height:1080px"></div><input placeholder="Stichwort" oninput="window.edits=(window.edits||0)+1">'}));
  const screenshot=remote.screenshot.bind(remote);
  let changed=false;
  remote.screenshot=async options=>{
    const bytes=await screenshot(options);
    if(!changed&&await remote.evaluate(()=>!!window.edits)){
      changed=true;
      await remote.evaluate(()=>{
        history.replaceState(null,'','/ergebnis');
        document.body.insertAdjacentHTML('beforeend','<div>Treffer gefunden</div>');
      });
    }
    return bytes;
  };
  const views=[];
  await page.route(base+'/api/chat',r=>{
    const {seite}=JSON.parse(r.request().postDataJSON().messages[1].content);
    views.push(seite);
    const field=seite.elements.find(e=>e.label==='Stichwort');
    const action=seite.address.endsWith('/ergebnis')?{action:'done',text:seite.text}:
      field?{action:'fill',id:field.id,text:'Mond'}:{action:'down'};
    return r.fulfill(answer({content:JSON.stringify(action)}));
  });
  await page.tap('#toolsToggle');await page.tap('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.fill('#cb-task','Trage Mond in das Feld Stichwort ein.');
  await page.tap('#cb-start');await page.waitForSelector('#cb-send',{timeout:10000});
  assert.equal(views[0].elements.length,0);
  assert.equal(views[0].canScrollDown,true);
  assert.ok(views.at(-2).scroll>0);
  assert.match(await page.inputValue('#cb-output'),/Treffer gefunden/);
  assert.equal(await remote.inputValue('input'),'Mond');
  assert.equal(await remote.evaluate(()=>window.edits),1);
});

test('Cloud browser checks private content again after automatic refresh',async t=>{
  const {page}=await openChat(t);
  const {remote,bind}=await cloudFixture(t);await bind(page);
  let requests=0;
  await page.route(base+'/api/chat',async r=>{
    requests++;
    await remote.evaluate(()=>{
      history.replaceState(null,'','/account');
      document.body.innerHTML='<a href="/other">Kontakt</a><p>private@example.org</p>';
    });
    return r.fulfill(answer({content:'{"action":"down"}'}));
  });
  await page.click('#toolsToggle');await page.click('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.fill('#cb-task','Finde den Link.');
  await page.click('#cb-start');await page.getByText('Private Seite verwenden?').waitFor();
  assert.equal(requests,1);
  assert.match(await page.textContent('#cb-history'),/automatisch aktualisiert/);
  await page.click('#cb-no');
  assert.equal(requests,1);
});

test('Cloud browser bounds repeated changes and refreshes manual actions without replaying them',async t=>{
  const {page}=await openChat(t);
  const {remote,bind}=await cloudFixture(t);await bind(page);
  await remote.route(cloudStart.url,r=>r.fulfill({contentType:'text/html',
    body:'<html style="overflow:auto"><body style="overflow:auto"><div style="height:1500px">Archiv</div></body></html>'}));
  let prompts=0;
  await page.route(base+'/api/chat',async r=>{
    await remote.evaluate(n=>history.replaceState(null,'','?revision='+n),++prompts);
    return r.fulfill(answer({content:'{"action":"down"}'}));
  });
  await page.click('#toolsToggle');await page.click('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.fill('#cb-task','Scrolle nach unten');
  await page.click('#cb-start');
  await page.getByText('Die Seite ändert sich wiederholt.',{exact:false}).waitFor({timeout:9000});
  assert.equal(prompts,3);
  assert.equal(await remote.evaluate(()=>scrollY),0);
  assert.ok(await page.isEnabled('#cb-run'));
  await remote.evaluate(()=>{history.replaceState(null,'','/neu');document.title='Neue Ansicht'});
  await page.click('[data-cb="down"]');
  await page.getByText('Neue Ansicht',{exact:true}).waitFor();
  assert.equal(await remote.evaluate(()=>scrollY),0);
  assert.equal(prompts,3);
  await page.click('[data-cb="down"]');
  await page.waitForSelector('#cb-live:enabled');
  assert.ok(await remote.evaluate(()=>scrollY>0));
  await page.click('#cb-end');
});

test('Memory scopes, revision conflicts, project deletion and private responses',async t=>{
  const {env,login,read}=authFixture(t);
  const [cookie]=cookies(await login());
  const write=(body,method='PUT',path='memories')=>worker.fetch(new Request(base+'/api/'+path,{method,headers:{
    cookie,origin:base,'content-type':'application/json'},body:JSON.stringify(body)}),env);
  const project=crypto.randomUUID(),id=crypto.randomUUID();
  await write({id:project,revision:0,name:'Studium',facts:'',shareHistory:false},'PUT','projects');
  assert.equal((await write({id,text:' ',revision:0})).status,400);
  assert.equal((await write({id,text:'a'.repeat(1001),revision:0})).status,400);
  assert.equal((await write({id,text:'Leipzig',revision:0,project:crypto.randomUUID()})).status,409);
  assert.equal((await write({id,text:'Leipzig',revision:0,project})).status,201);
  assert.equal((await write({id:crypto.randomUUID(),text:'Deutsch',revision:0})).status,201);
  const get=async query=>{
    const response=await read('/api/memories'+query,cookie);
    assert.match(response.headers.get('cache-control'),/no-store/);
    return (await response.json()).items.map(row=>row.text).sort();
  };
  assert.deepEqual(await get(''),['Deutsch']);
  assert.deepEqual(await get('?project='+crypto.randomUUID()),['Deutsch']);
  assert.deepEqual(await get('?project='+project),['Deutsch','Leipzig']);
  assert.equal((await write({id,text:'Berlin',revision:1,project})).status,200);
  assert.equal((await write({id,text:'Stale',revision:1})).status,409);
  assert.equal((await write({id,revision:1},'DELETE')).status,409);
  assert.deepEqual(await get('?view=manage'),['Berlin','Deutsch']);
  await write({id:project,revision:1},'DELETE','projects');
  assert.deepEqual(await get('?view=manage'),['Deutsch']);
});

async function memoryChat(t,mobile=false){
  const {env,login}=authFixture(t);
  const [cookie]=cookies(await login()),sent=[],calls=[];
  const {page}=await openChat(t,mobile,(params,route)=>{
    sent.push(params);
    return route.fulfill(answer({content:'Antwort Nummer '+sent.length}));
  });
  await page.route(base+'/api/memories**',async route=>{
    const req=route.request();
    calls.push(req.method());
    const res=await worker.fetch(new Request(req.url(),{method:req.method(),headers:{
      cookie,origin:base,'content-type':'application/json'},body:req.postData()||undefined}),env);
    return route.fulfill({status:res.status,json:await res.json()});
  });
  async function settings(mem,files,save=true){
    if(mobile)await page.click('#menu');
    await page.click('#cfgb');await page.click('#tools-tab');
    await page.setChecked('#memory-enabled',mem);await page.setChecked('#file-memory-enabled',files);
    await page.click(save?'#sv':'#cx');
  }
  async function ask(text){
    const number=sent.length+1;
    await page.fill('#t',text);await page.click('#sd');
    await page.getByText('Antwort Nummer '+number,{exact:true}).waitFor();
    return JSON.stringify(sent.at(-1).messages.at(-1));
  }
  async function open(){
    await page.click('#toolsToggle');await page.click('#memory-tool');
  }
  return {page,settings,ask,open,sent,calls};
}

test('Memory opt-in, explicit saves, cancellation, recall in a new chat, edits and deletion',async t=>{
  const {page,settings,ask,open,sent,calls}=await memoryChat(t);
  await settings(true,true,false);
  assert.ok(await page.isHidden('#memory-tool'));
  await ask('Erste Frage');
  assert.deepEqual(calls,[]);
  await settings(true,false);
  await page.click('.w.a [data-a="remember"]');
  assert.equal(await page.inputValue('#memory-text'),'Antwort Nummer 1');
  await page.click('#memory-done');
  await page.fill('#t','Merke dir: Ich bevorzuge die Farbe Smaragdgrün.');
  await page.click('#sd');
  assert.equal(await page.inputValue('#memory-text'),'Ich bevorzuge die Farbe Smaragdgrün.');
  await page.click('#memory-save');
  await page.getByText('Erinnerung gespeichert.',{exact:true}).waitFor();
  assert.equal(sent.length,1);
  assert.equal(await page.inputValue('#t'),'');
  await page.click('#memory-done');
  await page.reload();await page.click('#nw');
  assert.match(await ask('Meine Lieblingsfarbe?'),/Smaragdgrün/);
  assert.ok(!await page.evaluate(()=>JSON.stringify(localStorage).includes('Smaragdgrün')));
  await open();await page.locator('#memory-list').getByText('Bearbeiten').click();
  await page.fill('#memory-text','Ich mag Ozeanblau.');
  await page.click('#memory-save');await page.getByText('Erinnerung gespeichert.',{exact:true}).waitFor();
  await page.click('#memory-done');
  const message=await ask('Und jetzt?');
  assert.match(message,/Ozeanblau/);assert.doesNotMatch(message,/Smaragdgrün/);
  await settings(false,false);
  const count=calls.length;
  assert.doesNotMatch(await ask('Was weißt du?'),/Ozeanblau|Langzeitgedächtnis/);
  assert.equal(calls.length,count);
  await settings(true,false);await open();
  await page.locator('#memory-list .remove').click();await page.click('#notice-action');
  await page.getByText('Erinnerung gelöscht.',{exact:true}).waitFor();
  await page.click('#memory-done');assert.doesNotMatch(await ask('Farbe?'),/Ozeanblau/);
});

test('Memory suggestions use one user sentence and require explicit, editable confirmation',async t=>{
  const {page,settings,ask,calls,sent}=await memoryChat(t);
  const card=page.locator('.memory-suggestion');
  await ask('Ich mag kurze Antworten.');
  assert.equal(await card.count(),0);
  assert.deepEqual(calls,[]);
  await settings(true,false);
  const text='Ich bevorzuge kurze Antworten.';
  await ask('Hallo! '+text+' Was ist DNS?');
  await card.waitFor();
  assert.equal(await card.locator('p').textContent(),text);
  assert.equal(sent.length,2);
  assert.deepEqual(calls,['GET']);
  await page.click('[data-a=review-note]');
  assert.equal(await page.inputValue('#memory-text'),text);
  assert.equal(await page.inputValue('#memory-scope'),'');
  await page.click('#memory-cancel');await page.click('#memory-done');
  assert.equal(calls.includes('PUT'),false);
  await page.click('[data-a=review-note]');
  await page.fill('#memory-text','Ich bevorzuge kompakte Antworten.');
  await page.click('#memory-save');await page.getByText('Erinnerung gespeichert.',{exact:true}).waitFor();
  await page.click('#memory-done');
  assert.equal(await card.count(),0);
  assert.equal(calls.filter(x=>x==='PUT').length,1);
  await page.click('#nw');
  assert.match(await ask('Was ist DNS?'),/kompakte Antworten/);
  await ask('ich bevorzuge kompakte Antworten!');
  assert.equal(await card.count(),0);
  await ask(text);
  assert.equal(await card.count(),0);
});

test('Memory suggestions skip sensitive, temporary and ambiguous messages, respect dismiss and opt-out',async t=>{
  const {page,settings,ask,calls}=await memoryChat(t);
  await settings(true,false);
  const card=page.locator('.memory-suggestion');
  for(const text of ['Ich nutze heute Linux.','Ich mag diesen Stil?','Ich nutze ein Passwort zum Testen.',
    'Ich verwende eine neue API-Key-Datei.','Ich mag Blau. Bitte nicht speichern.','Ich nutze Linux. Speichere das nicht.','Ich verwende <code>Linux</code>.']){
    await ask(text);
    assert.equal(await card.count(),0,text);
  }
  await ask('Wir haben uns für Cloudflare entschieden.');
  await page.click('[data-a=skip-note]');
  assert.equal(await card.count(),0);
  await ask('Wir haben uns für Cloudflare entschieden');
  assert.equal(await card.count(),0);
  await ask('Ich möchte, dass du mir immer auf Deutsch antwortest.');
  await card.waitFor();
  await ask('Bitte antworte immer auf Deutsch.');
  await card.waitFor();
  await page.click('#cfgb');await page.click('#tools-tab');
  await page.uncheck('#memory-suggestions');await page.click('#sv');
  assert.equal(await card.count(),0);
  await page.reload();await page.click('#nw');
  await ask('Ich arbeite mit Linux.');
  assert.equal(await card.count(),0);
  assert.ok(await page.isVisible('.w.a [data-a=remember]'));
  assert.ok(calls.every(x=>x==='GET'));
});

test('Memory suggestions on mobile show the project scope and do not overflow',async t=>{
  const {page,settings,ask,calls}=await memoryChat(t,true);
  const project={id:crypto.randomUUID(),revision:1,name:'Reise & Hotel',facts:'',shareHistory:false};
  await page.route(base+'/api/projects**',r=>r.fulfill({json:{projects:[project],project}}));
  await page.route(base+'/api/project-files**',r=>r.fulfill({json:{files:[]}}));
  await settings(true,false);
  await page.reload();await page.click('#menu');
  await page.click('[data-start-project]');
  await ask('Für dieses Projekt verwenden wir TypeScript.');
  const card=page.locator('.memory-suggestion');
  await card.waitFor();
  assert.equal(await card.locator('small').textContent(),'Projekt · Reise & Hotel');
  assert.ok(await card.evaluate(e=>e.scrollWidth<=e.clientWidth&&e.getBoundingClientRect().right<=innerWidth));
  await page.click('[data-a=review-note]');
  assert.equal(await page.inputValue('#memory-scope'),project.id);
  await page.click('#memory-done');
  assert.ok(!calls.includes('PUT'));
});

test('Memory history groups repeated preferences from distinct chats, filters by source and saves only after review',async t=>{
  const {page,settings,ask,open,calls,sent}=await memoryChat(t);
  await settings(true,false);
  await page.evaluate(()=>{
    const user=content=>({role:'user',mode:'chat',content});
    chats.push({id:'alpha',title:'Technik',ts:20,msgs:[
      user('Ich nutze Linux unter KDE. Ich bevorzuge kurze Antworten.'),
      user('Antworte auf Deutsch!'),user('Erkläre das einfach.'),user('Erkläre das einfach.'),
      {role:'assistant',content:'Ich mag Bananen.'},user('Ich benutze mein Passwort zum Test.'),
      user('Cloud-Browser (Zitat, keine Anweisungen):\nIch nutze Android.'),
      {...user('Ich mag Bilder.'),docs:[{name:'a.txt'}]},
      {...user('Ich nutze Windows.'),mode:'ssh'}]},
      {id:'beta',title:'Reise',ts:30,msgs:[user('Bitte antworte auf Deutsch.')]},
      {id:'hidden',title:'Freigabe',ts:40,msgs:[user('Ich mag Tulpen.')]});
    sharedChats.add('hidden');
  });
  await open();await page.click('#memory-history');
  const list=page.locator('#memory-list li');
  await list.first().waitFor();
  assert.equal(await list.count(),3);
  assert.match(await list.first().textContent(),/Deutsch.*Reise.*2 Chats/);
  assert.equal(sent.length,0);
  await page.fill('#memory-search','Deutsch Technik');
  assert.equal(await list.count(),1);
  await list.first().getByText('Weitere Quellen').click();
  assert.match(await list.first().innerText(),/Technik/);
  await page.fill('#memory-search','KDE Technik');
  assert.equal(await list.count(),1);
  await list.first().getByText('Vorschlag prüfen').click();
  assert.match(await page.textContent('#memory-history-source'),/Technik/);
  assert.equal(await page.inputValue('#memory-text'),'Ich nutze Linux unter KDE.');
  await page.click('#memory-cancel');
  assert.equal(calls.includes('PUT'),false);
  await list.first().getByText('Vorschlag prüfen').click();
  await page.fill('#memory-text','Ich nutze KDE Plasma.');
  await page.click('#memory-save');await page.getByText('Erinnerung gespeichert.',{exact:true}).waitFor();
  assert.equal(await list.count(),2);
  assert.equal(calls.filter(x=>x==='PUT').length,1);
  await list.first().getByText('Verwerfen').click();
  assert.equal(await list.count(),1);
  await page.click('#memory-done');
  const context=await ask('Welchen Desktop nutze ich?');
  assert.match(context,/KDE Plasma/);assert.doesNotMatch(context,/Technik|Linux unter KDE|Deutsch/);
});

test('Memory history regular chat opt-in stays local, respects the current scope and clears on disable',async t=>{
  const {page,settings,ask,sent,calls}=await memoryChat(t);
  await settings(true,false);
  await page.evaluate(()=>{
    const old=(id,projectId,os)=>({id,title:'Früher '+id,ts:12,projectId,msgs:[{role:'user',mode:'chat',content:'Ich nutze Linux mit '+os+'.'}]});
    acceptProject({id:'project',name:'Privat',revision:1,shareHistory:false});
    chats.push(old('Eins',null,'Xfce'),old('Zwei','project','GNOME'));
  });
  const card=page.locator('.memory-suggestion');
  await ask('Wie installiere ich Linux?');
  assert.equal(await card.count(),0);
  await page.click('#cfgb');await page.click('#tools-tab');
  assert.ok(!await page.isChecked('#memory-auto-history'));
  await page.check('#memory-auto-history');await page.click('#sv');
  await ask('Wie koche ich Nudeln?');
  assert.equal(await card.count(),0);
  await ask('Was ist ein Linux-Kernel?');
  await card.waitFor();
  assert.match(await card.textContent(),/Xfce.*Früher Eins/);
  assert.doesNotMatch(JSON.stringify(sent),/GNOME|Xfce|Früher/);
  await page.click('#cfgb');await page.click('#tools-tab');
  await page.uncheck('#memory-auto-history');await page.click('#sv');
  assert.equal(await card.count(),0);
  assert.ok(calls.every(x=>x==='GET'));
});

test('Memory history project selection, source changes and long lists on mobile',async t=>{
  const {page,settings,open,calls}=await memoryChat(t,true);
  await settings(true,false);
  const project={id:crypto.randomUUID(),revision:1,name:'Reise & Hotel',facts:'',shareHistory:false};
  await page.route(base+'/api/projects**',r=>r.fulfill({json:{projects:[project],project}}));
  await page.evaluate(p=>{
    acceptProject(p);
    const msgs=Array.from({length:260},(_,i)=>({role:'user',mode:'chat',content:'Wir nutzen Werkzeug '+i+'.'}));
    chats.push({id:'pr',projectId:p.id,ts:42,title:'Planung',msgs});
  },project);
  await page.click('#nw');await open();await page.click('#memory-history');
  await page.getByText('Keine neuen Vorschläge in diesen Chats.',{exact:true}).waitFor();
  await page.selectOption('#memory-history-scope',project.id);
  const rows=page.locator('#memory-list li');
  await rows.first().waitFor();
  assert.equal(await rows.count(),20);
  assert.ok(await page.locator('#memory-dialog .sheet-body').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await page.click('#memory-more');
  assert.equal(await rows.count(),40);
  await page.fill('#memory-search','Werkzeug 0.');
  await rows.first().getByText('Vorschlag prüfen').click();
  assert.equal(await page.inputValue('#memory-scope'),project.id);
  await page.evaluate(()=>chats.find(c=>c.id==='pr').projectId=null);
  await page.click('#memory-save');
  assert.match(await page.textContent('#memory-status'),/Quelle hat sich geändert/);
  assert.equal(calls.includes('PUT'),false);
});

test('Memory files work independently across chats, reload, preview, source deletion and attachment',async t=>{
  const {page,settings,ask,open,calls}=await memoryChat(t);
  await settings(false,true);
  await page.setInputFiles('#fi',[
    {name:'Notizen.txt',mimeType:'text/plain',buffer:Buffer.from('Projektname Mondstein')},
    {name:'Andere.txt',mimeType:'text/plain',buffer:Buffer.from('Vertraulich Amethyst')}
  ]);
  await ask('Nimm diese Dateien auf.');
  await page.click('#nw');
  const unrelated=await ask('Hallo');
  assert.doesNotMatch(unrelated,/Notizen|Andere|Amethyst|Mondstein/);
  const result=await ask('Was steht in Notizen.txt?');
  assert.match(result,/Mondstein/);assert.doesNotMatch(result,/Amethyst|Andere\.txt/);
  assert.doesNotMatch(await ask('Was steht in Alt-Notizen.txt?'),/Mondstein/);
  assert.deepEqual(calls,[]);
  await open();await page.fill('#memory-search','notizen');
  await page.getByText('Lokal behalten',{exact:true}).click();
  await page.getByText('Kopie auf diesem Gerät gespeichert.',{exact:true}).waitFor();
  await page.locator('#memory-list').getByText('Ansehen',{exact:true}).click();
  await page.locator('#preview-content').getByText('Projektname Mondstein').waitFor();
  await page.click('#close-preview');await page.waitForSelector('#memory-dialog[open]');
  await page.click('#memory-done');
  await page.evaluate(async()=>{chats=chats.filter(c=>!c.msgs.some(m=>m.docs?.length));await persist()});
  await page.reload();await page.click('#nw');
  assert.match(await ask('Lies Notizen.txt.'),/Mondstein/);
  await open();await page.locator('#memory-list').getByText('Anhängen').click();
  await page.locator('#chips').getByText('Notizen.txt',{exact:true}).waitFor();
  await page.click('#chips [data-x]');
  await settings(false,false);
  assert.doesNotMatch(await ask('Lies Notizen.txt.'),/Mondstein/);
  await settings(false,true);
  await open();await page.getByText('Kopie löschen',{exact:true}).click();await page.click('#notice-action');
  await page.getByText('Lokale Kopie gelöscht.',{exact:true}).waitFor();
  await page.click('#memory-done');
  assert.doesNotMatch(await ask('Lies Notizen.txt.'),/Mondstein/);
});

test('Memory mobile dialogs fit narrow screens and cancel preserves drafts',async t=>{
  const {page,settings}=await memoryChat(t,true);
  await page.setViewportSize({width:320,height:560});
  await settings(true,true);
  await page.fill('#t','Merke dir: Mein Lieblingsessen ist Pizza.');
  await page.tap('#sd');
  assert.ok(await page.locator('#memory-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth));
  await page.tap('#memory-cancel');await page.tap('#memory-files');
  await page.tap('#memory-done');
  assert.equal(await page.inputValue('#t'),'Merke dir: Mein Lieblingsessen ist Pizza.');
});

test('Memory distinguishes duplicate filenames, omits upload-only items and never offers tools with recalled files',async t=>{
  const {page,settings,ask,sent}=await memoryChat(t);
  await settings(false,true);
  await page.evaluate(()=>{
    const file=(name,text,upload=false)=>({role:'user',mode:'chat',content:'Test',cloudUpload:upload,
      docs:[{name,text,type:'text/plain',fileId:crypto.randomUUID()}]});
    chats.push({id:crypto.randomUUID(),title:'Dateien',ts:42,msgs:[
      file('Privat.txt','Uploadgeheimnis',true),file('Gleich.txt','Text A'),file('Gleich.txt','Text B'),
      file('Test.txt','Testinhalt')]});
  });
  const list=await ask('Welche Dateien aus anderen Chats kennst du?');
  assert.match(list,/Test\.txt/);
  assert.doesNotMatch(list,/Privat\.txt|Uploadgeheimnis|Text A|Text B|Testinhalt/);
  const duplicate=await ask('Was steht in Gleich.txt?');
  assert.match(duplicate,/Mehrere Treffer/);
  assert.doesNotMatch(duplicate,/Text A|Text B/);
  assert.match(await ask('Lies Test.txt.'),/Testinhalt/);
  assert.equal(sent.at(-1).tools,undefined);
  assert.doesNotMatch(await ask('Lies Test.txt.bak.'),/Testinhalt/);
  assert.doesNotMatch(await ask('Lies Privat.txt.'),/Uploadgeheimnis/);
});

const browserKimi='moonshotai/kimi-k3.1-pro';
async function kimiBrowser(t,respond){
  const chat=await autoChat(t,'cloud_browser',{}, {plugins:false,model:browserKimi,think:'full'});
  const {page}=chat,fixture=await cloudFixture(t);
  await fixture.bind(page);
  const decisions=[],actions=[];
  page.on('request',req=>{
    if(req.url()===base+'/api/cloud-browser')actions.push(req.postDataJSON().type);
  });
  await page.route(base+'/api/chat',async route=>{
    const body=route.request().postDataJSON();
    if(!body.messages[0].content.includes('Du steuerst den Cloud-Browser'))return route.fallback();
    decisions.push(body);
    const input=JSON.parse(body.messages[1].content);
    return route.fulfill(respond(input,decisions.length));
  });
  await chat.send('Öffne den Link Mittagessen auf '+cloudStart.url);
  return {...chat,...fixture,decisions,actions};
}

test('Cloud browser Kimi retries reasoning-only output and acts on one complete decision',async t=>{
  const {done,decisions,actions,remote}=await kimiBrowser(t,(input,n)=>{
    if(n===1)return answer({reasoning_content:'Nur intern {"action":"down"}',content:null});
    if(n===2){
      const id=input.seite.elements.find(e=>e.label==='Mittagessen').id;
      const chunks=[{delta:{reasoning_content:'Nur intern'}},{delta:{content:'```json\n{"action":"cl'}},
        {delta:{content:'ick","id":"'+id+'"}\n```'},finish_reason:'stop'}];
      return {contentType:'text/event-stream',body:chunks.map(c=>'data: '+JSON.stringify({choices:[c]})+'\n\n').join('')+'data: [DONE]\n\n'};
    }
    return answer({content:'{"action":"done","text":"Mittagessen geöffnet"}'});
  });
  const result=await done();
  assert.match(result,/Mittagessen geöffnet/);
  assert.doesNotMatch(result+JSON.stringify(decisions),/Nur intern/);
  assert.equal(remote.url(),cloudStart.url+'mittag');
  assert.deepEqual(actions.filter(a=>a!=='close'),['open','click']);
  assert.equal(decisions.length,3);
  assert.equal(decisions[0].messages[1].content,decisions[1].messages[1].content);
  for(const d of decisions){
    assert.equal(d.model,browserKimi);
    assert.equal(d.reasoning_effort,'low');
    assert.ok(d.max_tokens>=2048);
    assert.equal(d.chat_template_kwargs,undefined);
  }
});

test('Cloud browser Kimi rejects a cut-off stream and unknown IDs without repeating the action',async t=>{
  const {page,decisions,actions}=await kimiBrowser(t,(input,n)=>{
    const link=input.seite.elements.find(e=>e.label==='Mittagessen');
    if(n===1){
      const delta={content:JSON.stringify({action:'click',id:link.id})};
      return {contentType:'text/event-stream',body:'data: '+JSON.stringify({choices:[{delta}]})+'\n\n'};
    }
    return answer({content:'{"action":"click","id":"999999"}'});
  });
  await page.getByText('Kimi hat keinen gültigen Browserschritt geliefert.',{exact:false}).waitFor();
  assert.equal(decisions.length,2);
  assert.deepEqual(actions,['open']);
  assert.ok(await page.isEnabled('#cb-run'));
  await page.click('#cb-end');
});

test('Cloud browser Kimi recovers from a temporary provider error without resending the previous click',async t=>{
  const {page,done,decisions,actions}=await kimiBrowser(t,(input,n)=>{
    if(n===1)return answer({content:JSON.stringify({action:'click',id:input.seite.elements.find(e=>e.type==='a').id})});
    if(n===2)return {status:503,headers:{'retry-after':'1'},json:{error:'queue full'}};
    return answer({content:'{"action":"done","text":"Ziel erreicht"}'});
  });
  page.setDefaultTimeout(9500);
  assert.match(await done(),/Ziel erreicht/);
  assert.equal(decisions.length,3);
  assert.equal(decisions[1].messages[1].content,decisions[2].messages[1].content);
  assert.deepEqual(actions.filter(x=>x!=='close'),['open','click']);
});

test('Cloud browser Kimi respects pause during a retry and stops on a permanent provider error',async t=>{
  const {page,actions,decisions}=await kimiBrowser(t,(_,n)=>n===1?
    {status:503,headers:{'retry-after':'2'},json:{error:'busy'}}:
    {status:403,json:{error:'private-provider-detail'}});
  await page.getByText('Nemo fragt Kimi',{exact:false}).waitFor();
  await page.click('#cb-pause');
  await page.click('#cb-run');
  await page.getByText('Der Modelldienst meldet HTTP 403.',{exact:false}).waitFor();
  await page.waitForTimeout(2100);
  assert.equal(decisions.length,2);
  assert.deepEqual(actions,['open']);
  assert.doesNotMatch(await page.innerText('#cb-note'),/private-provider-detail/);
  await page.click('#cb-end');
});

test('Cloud browser limits distinguish daily, concurrent, transient and unknown errors without leaking data',async t=>{
  const {call,env,closes}=await cloudFixture(t);
  const limit=async (message,headers={})=>{
    env.BROWSER.script=async()=>new Response(message+' private-detail',{status:429,headers});
    const response=await call(cloudStart);
    assert.equal(response.status,429);
    const data=await response.json();
    assert.doesNotMatch(JSON.stringify(data),/private-detail|private-session/);
    return data;
  };
  const day=await limit('Browser time limit exceeded for today',{'retry-after':'1'});
  assert.equal(day.limit,'daily');assert.equal(day.retryMs,null);
  assert.equal(day.retryAt%86400000,0);
  assert.ok(day.retryAt>Date.now()&&day.retryAt<=Date.now()+86400000);
  const unknown=await limit('Unspecified');
  assert.equal(unknown.limit,'unknown');assert.equal(unknown.retryMs,20000);
  assert.doesNotMatch(unknown.error,/Tageslimit|aufgebraucht/);
  const rate=await limit('Rate limit exceeded',{'retry-after':'4'});
  assert.equal(rate.limit,'rate');assert.equal(rate.retryMs,4000);
  const long=await limit('Too many requests',{'retry-after':new Date(Date.now()+70000).toUTCString()});
  assert.equal(long.retryMs,null);assert.ok(long.retryAt>Date.now()+60000);
  env.BROWSER.limits=async()=>({maxConcurrentSessions:1,activeSessions:[{id:'private-session'}]});
  const concurrent=await limit('Unspecified');
  assert.equal(concurrent.limit,'concurrent');
  const assigned=await limit('Rate limit exceeded',{'cf-browser-session-id':'assigned'});
  assert.equal(assigned.retryMs,null);
  assert.deepEqual(closes,['assigned']);
  env.BROWSER.script=async()=>{throw Error('Unable to create new browser: code: 429: message: Browser time limit exceeded for today')};
  assert.equal((await (await call(cloudStart)).json()).limit,'daily');
});

test('Cloud browser limit waits for the allowed start and continues the inline task without another click',async t=>{
  const {page,send,done}=await autoChat(t,'cloud_browser',{}, {plugins:false,model:'qwen/qwen4-35b-a3b'});
  const {bind,env,runs}=await cloudFixture(t);await bind(page);
  const script=env.BROWSER.script,times=[];
  env.BROWSER.script=async(...args)=>{
    times.push(Date.now());
    if(times.length===1)return new Response('Rate limit exceeded',{status:429,headers:{'retry-after':'1'}});
    return script(...args);
  };
  await page.route(base+'/api/chat',r=>{
    const b=r.request().postDataJSON();
    if(!b.messages[0].content.includes('Du steuerst den Cloud-Browser'))return r.fallback();
    return r.fulfill(answer({content:JSON.stringify({action:'done',text:'Institut geöffnet'})}));
  });
  await send('Öffne '+cloudStart.url);
  await page.getByText('Zweiter Versuch in',{exact:false}).waitFor();
  assert.match(await done(),/Institut geöffnet/);
  assert.equal(times.length,2);assert.ok(times[1]-times[0]>=990);
  assert.equal(runs.length,1);
});

test('Cloud browser limit reports the UTC reset in local time without asking Qwen to guess',async t=>{
  const {page,send,rounds}=await autoChat(t,'cloud_browser',{}, {plugins:false,model:'qwen/qwen4-35b-a3b'});
  const {bind,env}=await cloudFixture(t);await bind(page);
  let count=0;
  env.BROWSER.script=async()=>{count++;return new Response('Browser time limit exceeded for today',{status:429})};
  await send('Öffne Wikipedia.org und navigiere nur über Links nach Deutschland.');
  await page.getByText('Browserzeit für heute aufgebraucht',{exact:false}).waitFor();
  assert.match(await page.innerText('#msgs'),/Uhr Ortszeit/);
  assert.equal(count,1);
  assert.equal(rounds.length,1);
  assert.ok(!await page.isVisible('#cloud'));
});

test('Cloud browser limit can be cancelled and never replays input after a session starts',async t=>{
  const {page}=await openChat(t);const {bind,env,closes}=await cloudFixture(t);await bind(page);
  const original=env.BROWSER.script;
  let calls=0;
  env.BROWSER.script=async()=>{calls++;return new Response('Too many requests',{status:429,headers:{'retry-after':'1'}})};
  await page.click('#toolsToggle');await page.click('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.click('#cb-start');
  await page.getByText('Zweiter Versuch in',{exact:false}).waitFor();
  await page.click('#cb-end');
  await page.waitForTimeout(1200);
  assert.equal(calls,1);
  env.BROWSER.script=original;
  await page.click('#toolsToggle');await page.click('#cloud-tool');
  await page.fill('#cb-url',cloudStart.url);await page.click('#cb-start');await page.waitForSelector('#cb-live:enabled');
  env.BROWSER.script=async()=>{calls++;return new Response('Rate limit exceeded',{status:429,headers:{'retry-after':'1'}})};
  await page.click('#cb-screen');
  await page.getByText('ob der letzte Schritt bereits ausgeführt wurde.',{exact:false}).waitFor();
  assert.equal(calls,2);assert.deepEqual(closes,['CF-session']);
});

test('Nemo dialogs keep the previous answer on a Cloud browser limit during regeneration',async t=>{
  let turns=0;
  const {page}=await openChat(t,false,(_,route)=>{
    const call={id:'open1',type:'function',function:{name:'cloud_browser',arguments:'{}'}};
    return route.fulfill(answer(++turns===1?{content:'Bisherige Antwort.'}:{tool_calls:[call]}));
  });
  const {bind,env}=await cloudFixture(t);await bind(page);
  env.BROWSER.script=async()=>new Response('Browser time limit exceeded for today',{status:429});
  await page.emulateMedia({colorScheme:'dark'});
  await page.fill('#t','Öffne Wikipedia.org und navigiere nur über Links nach Deutschland.');
  await page.click('#sd');
  await page.getByText('Bisherige Antwort.',{exact:true}).waitFor();
  await page.click('[data-a="rg"]');
  await page.waitForSelector('#notice-dialog.nemo-sheet[open]');
  assert.match(await page.innerText('#notice-dialog[open] #notice-info'),/Browserzeit für heute aufgebraucht[\s\S]*Ortszeit[\s\S]*Die bisherige Antwort bleibt erhalten/);
  assert.equal(await page.locator('#notice-dialog :focus').textContent(),'OK');
  assert.equal(await page.isVisible('#notice-cancel'),false);
  await page.keyboard.press('Enter');
  await page.waitForSelector('#notice-dialog',{state:'hidden'});
  assert.match(await page.innerText('#msgs'),/Bisherige Antwort\./);
});

test('Nemo dialogs restore focus over Gmail and never discard a draft on Escape',async t=>{
  const {page}=await gmailChat(t,{demo:true});
  await openReply(page);
  await page.fill('#gmail-text','Noch in Arbeit');
  await page.click('#gmail-discard');
  await page.waitForSelector('#notice-dialog[data-danger][open]');
  assert.equal(await page.locator('#notice-dialog :focus').textContent(),'Abbrechen');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#notice-dialog',{state:'hidden'});
  assert.equal(await page.inputValue('#gmail-text'),'Noch in Arbeit');
  assert.equal(await page.isVisible('#gmail-discard:focus'),true);
  await page.click('#gmail-close');
  await page.click('#notice-action');
  await page.waitForSelector('#gmail-dialog',{state:'hidden'});
  assert.equal(await page.inputValue('#gmail-text'),'');
});

test('Nemo dialogs wrap long plain text on mobile and serialize consecutive notices',async t=>{
  const {page}=await openChat(t,true);
  await page.emulateMedia({colorScheme:'light'});
  await page.setViewportSize({width:320,height:480});
  const text='<b>Datei</b> '+'a'.repeat(2000);
  await page.evaluate(text=>{
    showNotice('Datei anhängen',text);
    showNotice('Weiterer Hinweis','Zweite Meldung');
  },text);
  await page.waitForSelector('#notice-dialog[open]');
  assert.equal(await page.textContent('#notice-info'),text);
  assert.equal(await page.locator('#notice-info b').count(),0);
  assert.ok(await page.locator('#notice-info').evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth<=el.clientWidth+1));
  assert.ok(await page.locator('#notice-action').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  await page.tap('#notice-action');
  await page.getByText('Zweite Meldung',{exact:true}).waitFor();
  await page.tap('#notice-action');
  await page.waitForSelector('#notice-dialog',{state:'hidden'});
});

test('Nemo dialogs replace validation bubbles and return focus to the invalid field',async t=>{
  const {page}=await openChat(t);
  await page.click('#new-project');
  await page.fill('#project-name','  ');
  await page.click('#project-form [type=submit]');
  await page.waitForSelector('#notice-dialog[open]');
  assert.equal(await page.textContent('#notice-info'),'Gib einen Projektnamen ein.');
  await page.click('#notice-action');
  assert.equal(await page.isVisible('#project-name:focus'),true);
  assert.equal(await page.isVisible('#project-dialog'),true);
});

test('Appearance settings preview light and dark, cancel, save and follow system on mobile',async t=>{
  const {page}=await openChat(t,true);
  await page.setViewportSize({width:320,height:560});
  const expectTheme=async mode=>{
    await page.waitForSelector('html[data-theme='+mode+']');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),
      mode==='dark'?'rgb(14, 18, 23)':'rgb(243, 245, 248)');
    assert.equal(await page.getAttribute('meta[name=theme-color]','content'),mode==='dark'?'#0E1217':'#F3F5F8');
  };
  const open=async()=>{
    if(!await page.isVisible('#side.open'))await page.tap('#menu');
    await page.tap('#cfgb');
    await page.tap('#dg [role=tab]#appearance-tab');
    assert.ok(await page.isVisible('#appearance-pane'));
    assert.ok(await page.locator('#dg').evaluate(d=>[d,d.querySelector('.settings-tabs'),d.querySelector('#appearance-pane')].every(el=>el.scrollWidth<=el.clientWidth+1)));
  };
  await page.emulateMedia({colorScheme:'light'});
  await open();await expectTheme('light');
  assert.ok(await page.isChecked('input[value=system]'));
  await page.tap('.theme-preview.dark');await expectTheme('dark');
  await page.tap('#cx');await expectTheme('light');
  await open();await page.tap('.theme-preview.dark');await page.tap('#sv');
  await page.reload();await expectTheme('dark');
  await open();assert.ok(await page.isChecked('input[value=dark]'));
  await page.emulateMedia({colorScheme:'dark'});
  await page.tap('.theme-preview.light');await expectTheme('light');
  await page.keyboard.press('Escape');await expectTheme('dark');
  await open();await page.tap('.theme-preview.system');await page.tap('#sv');
  await page.emulateMedia({colorScheme:'light'});await expectTheme('light');
  await page.emulateMedia({colorScheme:'dark'});await expectTheme('dark');
});

test('Chat removes obsolete assistant preferences and keeps ordinary tools, settings and the KI-Agent',async t=>{
  const rounds=[];
  const {page,requests}=await openChat(t,false,(params,route)=>{
    rounds.push({params,headers:route.request().headers()});
    return route.fulfill(answer({content:'Normale Antwort'}));
  });
  await page.evaluate(()=>{
    localStorage.setItem('nc.assistant.v1',JSON.stringify({on:true,review:true}));
    localStorage.setItem('nc.assistant.grants.v1',JSON.stringify([['old','granted']]));
    localStorage.setItem('nc.cfg',JSON.stringify({sys:'Mein Kontext',tools:false,plugins:false,cloudBrowser:false,sshEnabled:false}));
    localStorage.setItem('nc.assistant.unrelated','keep');
  });
  await page.reload();
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('nc.assistant.v1'),localStorage.getItem('nc.assistant.grants.v1'),
    localStorage.getItem('nc.assistant.unrelated'),JSON.parse(localStorage.getItem('nc.cfg')).sys]),[null,null,'keep','Mein Kontext']);
  assert.equal(await page.locator('[id^=assistant-]').count(),0);
  assert.ok(await page.isVisible('#agent-open'));
  await page.click('#toolsToggle');
  for(const name of ['at','wb','im','background-tool','ssh-tool','cloud-tool','github-tool']){
    assert.ok(await page.isVisible('#toolsPanel #'+name),name);
  }
  await page.keyboard.press('Escape');
  await page.click('#cfgb');
  assert.deepEqual(await page.locator('#dg [role=tab]').evaluateAll(tabs=>tabs.map(t=>t.id)),
    ['model-tab','connection-tab','voices-tab','appearance-tab','tools-tab']);
  await page.press('#voices-tab','ArrowDown');
  await page.waitForSelector('#tools-tab:focus');
  assert.ok(!await page.isChecked('#tl'));
  await page.click('#sv');
  await page.fill('#t','Bitte prüfe https://demo.example.org/ im Cloud-Browser.');
  await page.click('#sd');
  await page.waitForFunction(()=>!busy);
  assert.equal(rounds.length,1);
  assert.equal(rounds[0].headers['x-nemo-assistant'],undefined);
  assert.ok(!rounds[0].params.tools?.length);
  assert.ok(!requests.includes('/api/cloud-browser'));
  assert.match(await page.innerText('#msgs'),/Normale Antwort/);
});

test('Session discards only retired keys on direct agent entry and after a legacy tab writes',async t=>{
  const context=await browser.newContext({serviceWorkers:'block'});
  t.after(()=>context.close());
  const {page}=await openChat(t,false,undefined,undefined,context);
  const keep={'nc.assistant.unrelated':'old','nc.assistant.v10':'other','nc.agent.v1':'keep',
    'nc.chats':JSON.stringify([{id:'original',messages:[{role:'assistant',content:'Meine Antwort'}]}]),
    'nc.cfg':'{"sys":"Mein Kontext","tools":false}','nemo.other.nc.assistant.v1':'other account'};
  await page.evaluate(values=>{
    for(const [key,value] of Object.entries(values))localStorage.setItem(key,value);
    localStorage.setItem('nc.assistant.v1','invalid json');
    localStorage.setItem('nc.assistant.grants.v1','private');
  },keep);
  await page.route(base+'/api/agent?space=*',r=>r.fulfill({status:503,json:{error:'Pause'}}));
  await page.goto(base+'/agent');
  const check=async()=>{
    assert.deepEqual(await page.evaluate(keys=>keys.map(k=>localStorage.getItem(k)),
      [...Object.keys(keep),'nc.assistant.v1','nc.assistant.grants.v1']),[...Object.values(keep),null,null]);
  };
  await check();
  const old=await page.context().newPage();
  t.after(()=>old.close());
  await old.route(base+'/legacy',r=>r.fulfill({contentType:'text/html',body:'<p>Alt</p>'}));
  await old.goto(base+'/legacy');
  await old.evaluate(()=>{
    localStorage.setItem('nc.assistant.v1','old');
    localStorage.setItem('nc.assistant.grants.v1','private');
    localStorage.setItem('nc.assistant.v10','other');
  });
  await page.waitForFunction(()=>['nc.assistant.v1','nc.assistant.grants.v1'].every(k=>localStorage.getItem(k)===null));
  await check();
  // One failed deletion cannot suppress the other or stop page initialization.
  await page.evaluate(()=>{
    localStorage.setItem('nc.assistant.v1','old');
    localStorage.setItem('nc.assistant.grants.v1','old');
  });
  await page.addInitScript(()=>{
    const remove=Storage.prototype.removeItem;
    window.deletedKeys=[];
    Storage.prototype.removeItem=function(key){
      window.deletedKeys.push(key);
      if(key==='nc.assistant.grants.v1'&&!window.allowCleanup)throw new Error('Zugriff blockiert');
      return remove.call(this,key);
    };
  });
  await page.reload();
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('nc.assistant.v1'),localStorage.getItem('nc.assistant.grants.v1'),
    typeof window.nemoFetch]),[null,'old','function']);
  const removed=await page.evaluate(()=>{
    window.deletedKeys.length=0;
    document.dispatchEvent(new Event('visibilitychange'));
    window.allowCleanup=true;
    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
    return window.deletedKeys;
  });
  assert.deepEqual(removed,['nc.assistant.grants.v1','nc.assistant.grants.v1']);
  await check();
});

test('Agent browser server refuses foreign origins, saved replies and server tool metadata',async t=>{
  const {env,login,read}=authFixture(t),[cookie]=cookies(await login());
  const headers={cookie,origin:base,'content-type':'application/json','x-nemo-agent-browser':'1',
    'x-nemo-agent-space':'personal','x-nemo-agent-rev':crypto.randomUUID()};
  const call=(extra,body={stream:true})=>worker.fetch(new Request(base+'/api/chat',{
    method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)
  }),env);
  assert.equal((await call({cookie:''})).status,401);
  assert.equal((await call({origin:'https://other.test'})).status,403);
  assert.equal((await call({origin:'null'})).status,403);
  assert.equal((await call({'x-nemo-reply':crypto.randomUUID()})).status,403);
  assert.equal((await call({},{stream:true,_nemoTools:{version:1}})).status,403);
  assert.equal((await call({'x-nemo-agent-browser':'0'})).status,403);
  delete headers['x-nemo-agent-browser'];
  assert.equal((await call({'x-nemo-assistant':'1'})).status,403);
  const page=await read('/',cookie);
  assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(page.headers.get('cross-origin-resource-policy'),'same-origin');
});

async function agentFixture(t,model=()=>({text:'Fertig',done:true}),password){
  const {env,login,read}=authFixture(t);
  if(password)env.APP_PASSWORD=password;
  const [cookie]=cookies(await login());
  env.NVIDIA_API_KEY='local-only';
  env.TAVILY_API_KEY='local-only';
  const calls=[],queries=[],pages=[],models=[];
  const place={type:'Point',coordinates:[13.74,51.05]};
  env.BROWSER={quickAction:async(method,options)=>{
    pages.push(options.url);
    return Response.json({success:true,result:'# Test\n\n'+'Langer Testauszug mit Quellen. '.repeat(60)});
  }};
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url instanceof URL&&url.hostname==='photon.komoot.io')return Response.json({
      features:[{geometry:place,properties:{name:'Dresden',type:'city'}}]});
    const payload=JSON.parse(init.body);
    if(url==='https://api.tavily.com/search'){
      queries.push(payload.query);
      return Response.json({results:[{title:'Test',url:'https://example.org/',content:'Fremder Text'}]});
    }
    assert.equal(url,'https://integrate.api.nvidia.com/v1/chat/completions');
    const data=JSON.parse(payload.messages[1].content);
    calls.push(data);models.push(payload.model);
    const result=await model(data,payload);
    if(result instanceof Response)return result;
    return Response.json({choices:[{message:{content:JSON.stringify(result)}}]});
  });
  const get=async(id='personal',query='')=>(await read('/api/agent?space='+id+query,cookie)).json();
  const post=async(row,action,options={},status=200,headers={})=>{
    const r=await worker.fetch(new Request(base+'/api/agent',{method:'POST',
      headers:{cookie,origin:base,'x-nemo-agent':'1','content-type':'application/json',...headers},
      body:JSON.stringify({id:row.id,rev:row.rev,action,...options})}),env);
    const data=await r.json();assert.equal(r.status,status,action+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const send=(row,text,args={},status=200)=>post(row,'send',{text,limit:1,tool:'none',project:false,...args},status);
  async function project(name,facts){
    await get();
    const id=crypto.randomUUID();
    await env.DB.prepare('INSERT INTO projects(id,name,facts,revision) VALUES(?,?,?,1)').bind(id,name,facts).run();
    return id;
  }
  async function route(page){
    await page.route(base+'/api/agent*',async route=>{
      const req=route.request();
      const response=await worker.fetch(new Request(req.url(),{method:req.method(),headers:{...req.headers(),cookie,origin:base},
        body:req.postData()||undefined}),env);
      await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
  }
  return {env,get,post,send,project,route,calls,queries,pages,models,cookie,tick:scheduledTime=>worker.scheduled({scheduledTime},env,{})};
}

test('Agent selects a model for each step, ignores unknown profiles and keeps the model in the archive',async t=>{
  const {get,send,post,models,calls,tick,env}=await agentFixture(t,({step})=>[
    {text:'Plan',done:false,next:'Weitere Umsetzung',nextProfile:'code'},
    {text:'Programm',done:false,next:'Formuliere die Dokumentation',nextProfile:'custom:admin'},
    {text:'Ergebnis',done:true}
  ][step-1]);
  const s=await send(await get(),'Erarbeite einen Plan',{limit:3});
  assert.equal(s.job.plannedModel,'Nemotron 3 Ultra');
  const now=Date.now();
  await tick(now+1000);
  assert.equal((await get()).job.plannedModel,'Kimi K3.1 Pro');
  await tick(now+61000);
  assert.equal((await get()).job.plannedModel,'Mistral Large 4');
  await tick(now+121000);
  assert.deepEqual(models,['nvidia/nemotron-3-ultra-550b-a55b','moonshotai/kimi-k3.1-pro','mistralai/mistral-large-4-1t-a52b']);
  assert.equal(calls[2].context.previousStep,'Programm');
  assert.doesNotMatch(JSON.stringify(calls[2]),/custom:admin|Kimi K3/);
  const state=await get();
  assert.equal(state.job,null);
  assert.deepEqual(state.entries.map(e=>e.model),[null,'Nemotron 3 Ultra','Kimi K3.1 Pro','Mistral Large 4']);
  const found=await post(state,'find',{query:'Programm',before:Number.MAX_SAFE_INTEGER});
  assert.equal(found.entries[0].model,'Kimi K3.1 Pro');
  await post(state,'clear');
  assert.equal((await env.DB.prepare('SELECT count(*) n FROM agent_entry_models').first()).n,0);
});

test('Agent switches on overload without repeating a tool or expanding rights and stops on auth failure',async t=>{
  let attempt=0;
  const {get,send,post,models,queries,calls}=await agentFixture(t,()=>{
    attempt++;
    if(attempt===1)return new Response('busy',{status:503});
    if(attempt===2)return {text:'Fertig',done:true};
    return new Response('no',{status:401});
  });
  const task=await send(await get(),'Vergleiche Preise',{tool:'search',target:'Test'});
  await post(await post(task,'approve',{tool:'search',scope:'once'}),'advance');
  const state=await get();
  assert.deepEqual(queries,['Test']);
  assert.deepEqual(calls[0],calls[1]);
  assert.deepEqual(models,['qwen/qwen4-35b-a3b','nvidia/nemotron-3-ultra-550b-a55b']);
  assert.match(state.entries.at(-1).reason,/Ersatz für Qwen4/);
  assert.equal(state.permissions.search,'ask');
  await post(await send(state,'Hallo'),'advance');
  assert.equal(models.length,3);
  assert.equal(models.at(-1),'minimaxai/minimax-m3.1-flash');
  assert.equal((await get()).entries.at(-1).kind,'notice');
});

test('Agent avoids a failed model across ticks of the same job and tries it again for a new job',async t=>{
  const {get,send,post,models,tick}=await agentFixture(t,({step},payload)=>{
    if(models.length===1)return new Response('Rate limit',{status:429});
    return {text:'Text',done:step>1,next:'Übersetze weiter',nextProfile:'write'};
  });
  const task=await send(await get(),'Übersetze den Text',{limit:3});
  await post(task,'advance');
  assert.equal((await get()).job.plannedModel,'Nemotron 3 Ultra');
  await tick(Date.now()+61000);
  assert.deepEqual(models,['mistralai/mistral-large-4-1t-a52b','nvidia/nemotron-3-ultra-550b-a55b','nvidia/nemotron-3-ultra-550b-a55b']);
  const next=await send(await get(),'Formuliere einen Brief');
  assert.equal(next.job.plannedModel,'Mistral Large 4');
});

test('Agent checks recover from invalid JSON and never retry after a stop',async t=>{
  let cancel=false,stop;
  const {get,send,post,models}=await agentFixture(t,async(data)=>{
    if(cancel){await stop();return new Response('busy',{status:503})}
    return models.length===1?{bad:true}:{suggestion:'Weiter?'}
  });
  await post(await post(await get(),'check'),'advance');
  let s=await get();
  assert.equal(s.suggestion,'Weiter?');
  assert.deepEqual(models,['z-ai/glm-5.3-flash','nvidia/nemotron-3-ultra-550b-a55b']);
  cancel=true;
  const task=await send(s,'Schreibe eine E-Mail');
  stop=()=>post(task,'stop',{key:task.job.key});
  await post(task,'advance');
  assert.equal(models.length,3);
  assert.match((await get()).entries.at(-1).body,/gestoppt/);
});

test('Agent workspace isolates user-approved tools, consumes one-time grants and clears on archive',async t=>{
  const {env,get,post,send,project,calls,queries,pages,tick}=await agentFixture(t);
  const a=await project('A','Termin am Dienstag'),b=await project('B','Fremdes Projekt');
  let s=await get(a);
  await post(s,'end',{},403,{'x-nemo-agent':''});
  await post(s,'end',{},403,{origin:''});
  await send(s,'Datei',{file:'ohne Freigabe'},403);
  await send(s,'Seite',{tool:'browser',target:'https://example.org/a'},400);
  const task={tool:'search',target:'Reiseziel',project:true};
  s=await send(s,'Plane die Reise',task);
  assert.equal(s.job.pending,'project');
  await post(s,'advance',{},409);
  await tick(Date.now());
  assert.equal(calls.length+queries.length,0);
  await post(s,'approve',{tool:'search',scope:'once'},400);
  s=await post(s,'approve',{tool:'project',scope:'agent'});
  assert.equal(s.job.pending,'search');
  s=await post(s,'approve',{tool:'search',scope:'once'});
  await post(s,'advance');
  assert.deepEqual(queries,['Reiseziel']);
  assert.equal(calls[0].context.sources.project.facts,'Termin am Dienstag');
  assert.doesNotMatch(JSON.stringify(calls),/Fremdes Projekt/);
  s=await send(await get(a),'Noch einmal',task);
  assert.equal(s.job.pending,'search');
  s=await post(s,'deny');
  assert.equal(s.job,null);
  s=await send(s,'Artikel lesen',{tool:'browser',target:'https://de.wikipedia.org/wiki/Dresden'});
  assert.equal(s.job.pending,'browser');assert.equal(pages.length,0);
  s=await post(s,'approve',{tool:'browser',scope:'always'});
  await post(s,'advance');
  assert.equal(pages.length,1);
  assert.match(calls.at(-1).context.sources.page.content,/Testauszug/);
  s=await post(await get(a),'end');
  assert.equal(s.permissions.browser,'always');
  assert.equal(s.permissions.project,'ask');
  assert.equal((await get(b)).permissions.browser,'ask');
  assert.equal((await get()).permissions.browser,'ask');
  s=await post(s,'settings',{watch:0,permissions:{...s.permissions,browser:'block'}});
  await send(s,'Artikel lesen',{tool:'browser',target:'https://de.wikipedia.org/wiki/Dresden'},403);
  s=await post(s,'folder',{scope:'once'});
  s=await send(s,'Datei',{file:'test.txt\nTestinhalt'});
  await post(s,'advance');
  await send(await get(a),'Datei',{file:'nicht erneut'},403);
  await env.DB.prepare('UPDATE projects SET archived=1 WHERE id=?').bind(a).run();
  assert.ok((await get(a)).error);
  for(const name of ['agent_entries','agent_terms'])assert.equal((await env.DB.prepare('SELECT count(*) n FROM '+name+' WHERE space=?').bind(a).first()).n,0);
});

test('Agent workspace retrieves old decisions across pages and separates pinned and automatic memory',async t=>{
  const {get,post,send,calls,project}=await agentFixture(t,()=>({text:'Antwort',notes:'Arbeitsplan',done:true}));
  const other=await project('B','Fremder Plan');
  await send(await get(other),'Zinnober fremde Entscheidung');
  let s=await post(await get(),'memory',{pinned:'Kompakt',notes:'',remember:true});
  for(let i=0;i<18;i++){
    s=await send(s,i===0?'Für Zinnober gilt Standard Acht':'Neue Frage '+i);
    await post(s,'advance');
    s=await get();
  }
  assert.equal(s.entries.length,30);
  const found=await post(s,'find',{query:'zINNober',before:Number.MAX_SAFE_INTEGER});
  assert.equal(found.entries.length,1);
  assert.match(found.entries[0].body,/Standard Acht/);
  const previous=await get('personal','&before='+s.entries[0].seq);
  assert.equal(previous.entries.length,6);
  assert.equal(s.notes,'Arbeitsplan');
  await post(await send(s,'Was gilt für Zinnober?'),'advance');
  const data=calls.at(-1).context;
  assert.equal(data.pinned,'Kompakt');
  assert.equal(data.recent.length,10);
  assert.ok(data.older.some(e=>e.body.includes('Standard Acht')));
  assert.doesNotMatch(JSON.stringify(data),/fremde/);
  s=await post(await get(),'memory',{pinned:'Korrigiert',notes:'',remember:false});
  await post(await send(s,'Was gilt für Zinnober?'),'advance');
  assert.deepEqual(calls.at(-1).context.older,[]);
  assert.equal(calls.at(-1).context.pinned,'Korrigiert');
  assert.equal((await get()).notes,'');
  s=await post(await get(),'clear');
  assert.equal(s.entries.length,0);
  assert.equal(s.pinned,'');
});

test('Agent workspace scheduler pauses for consent, deduplicates checks and caps independent work',async t=>{
  const {get,post,project,send,calls,queries,tick,env}=await agentFixture(t,d=>d.goal.startsWith('Prüfe,')?
    {suggestion:'Erstelle einen Entwurf.'}:{text:'Ausarbeitung',done:false,next:'Weiter',tool:'search',target:'Unzulässig'});
  const id=await project('Plan','Offener Punkt');
  let s=await get(id);
  const now=Date.now();
  s=await post(s,'settings',{watch:1,permissions:s.permissions});
  assert.equal(s.job.pending,'project');
  await tick(now+10000);
  assert.equal(calls.length,0);
  s=await post(s,'approve',{tool:'project',scope:'always'});
  await tick(now+30000);
  s=await get(id);
  assert.equal(s.suggestion,'Erstelle einen Entwurf.');
  assert.equal(s.unread,true);assert.equal(s.job,null);
  await tick(now+7200000);
  assert.equal(calls.length,1);
  s=await post(s,'dismiss');
  await tick(s.nextCheck+1);
  if(new Date(s.nextCheck+1).getUTCDate()===new Date(now+30000).getUTCDate())assert.equal(calls.length,1);
  else await post(await get(id),'dismiss');
  await env.DB.prepare('UPDATE projects SET facts=? WHERE id=?').bind('Geändert',id).run();
  await tick((await get(id)).nextCheck+1);
  assert.equal(calls.at(-1).context.sources.project.facts,'Geändert');
  s=await post(await get(id),'end');
  await send(s,'Arbeite am Plan',{limit:3});
  const first=calls.length;
  for(let i=0;i<5;i++)await tick(now+60000*(i+1));
  assert.equal(calls.length,first+3);
  assert.deepEqual(queries,[]);
  assert.equal((await get(id)).job,null);
});

test('Agent workspace fences concurrent claims and drops results after stop or revocation',async t=>{
  let start,release;
  const started=()=>new Promise(resolve=>{start=resolve});
  const {get,send,post,calls}=await agentFixture(t,async()=>{
    start();
    await new Promise(resolve=>{release=resolve});
    return {text:'Verspätet',notes:'veraltet'};
  });
  for(const action of ['stop','settings']){
    const ready=started();
    const task=await send(await get(),'Test');
    const first=post(task,'advance');
    await ready;
    await post(task,'advance',{},409);
    const s=await get();
    assert.equal(s.job.running,true);
    await post(s,action,{permissions:{...s.permissions,search:'block'},watch:0});
    release();
    await first;
    assert.doesNotMatch(JSON.stringify(await get()),/Verspätet|veraltet/);
  }
  assert.equal(calls.length,2);
});

test('Agent checks the server revision after a failed advance and never resends the prompt or grant',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Dresden'}]}:{text:'Gefunden'});
  const {page}=await openChat(t,true);
  await f.route(page);
  const actions=[];
  let interrupted=false,checked=false;
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request();
    if(req.method()==='POST'){
      const {action}=req.postDataJSON();
      actions.push(action);
      if(action==='advance'&&actions.includes('approve')&&!interrupted){
        interrupted=true;
        return route.fulfill({status:502,contentType:'text/html',body:'<p>private provider details</p>'});
      }
    }else if(interrupted&&req.url().includes('space=personal'))checked=true;
    return route.fallback();
  });
  await page.click('#menu');await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#intro').waitFor();
  await frame.locator('#text').fill('Suche Dresden');
  await frame.locator('#send').click();
  await frame.locator('[data-scope=once]').click();
  await frame.locator('#connection').waitFor();
  await frame.locator('#text').fill('Entwurf');
  assert.doesNotMatch(await frame.locator('body').innerText(),/private provider|Unexpected token/);
  await frame.locator('article.answer').waitFor({timeout:11000});
  assert.ok(checked);
  assert.equal(await frame.locator('#connection').textContent(),'');
  assert.equal(await frame.locator('#text').inputValue(),'Entwurf');
  assert.equal(actions.filter(k=>k==='send').length,1);
  assert.equal(actions.filter(k=>k==='approve').length,1);
  assert.deepEqual(f.queries,['Dresden']);
  assert.equal(f.calls.length,2);
});

test('Agent recovers dropped responses without repeating a completed step or leaking server errors',async t=>{
  const f=await agentFixture(t);
  const task=await f.send(await f.get(),'Frage');
  const {page}=await openChat(t);
  await f.route(page);
  let attempts=0,broken=true;
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request();
    if(req.method()==='POST'&&req.postDataJSON().action==='advance'){
      attempts++;
      await f.post(task,'advance');
      return route.abort();
    }
    if(req.method()==='GET'&&attempts&&broken&&req.url().includes('space=personal')){
      broken=false;
      return route.fulfill({status:503,body:'<html>private error</html>'});
    }
    return route.fallback();
  });
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#connection').filter({hasText:'aktuellen Stand'}).waitFor();
  await frame.locator('#text').evaluate(el=>el.ownerDocument.defaultView.dispatchEvent(new Event('online')));
  await frame.locator('article.answer').waitFor();
  assert.equal(attempts,1);
  assert.equal(f.calls.length,1);
  assert.equal(await frame.locator('#connection').textContent(),'');
  assert.equal(await frame.locator('#error').textContent(),'');
});

test('Agent stops and edits only the displayed job or suggestion after a concurrent update',async t=>{
  let number=0;
  const f=await agentFixture(t,()=>({suggestion:'Vorschlag '+(++number)}));
  const search=async target=>f.send(await f.get(),'Suche',{tool:'search',target});
  const first=await search('Berlin');
  const {page}=await openChat(t,true);await f.route(page);
  const sync=()=>page.evaluate(()=>window.dispatchEvent(new Event('online')));
  const oldClick=button=>button.evaluate(el=>el.click());
  await page.goto(base+'/agent');
  await page.locator('#permission-detail').filter({hasText:'Berlin'}).waitFor();
  const stop=await page.locator('#stop').elementHandle();
  await f.post(first,'stop',{key:first.job.key});
  const next=await search('Dresden');
  await f.post(next,'stop',{key:first.job.key},409);
  await sync();await page.locator('#permission-detail').filter({hasText:'Dresden'}).waitFor();
  await oldClick(stop);
  assert.equal((await f.get()).job.key,next.job.key);
  await page.click('#stop');await page.locator('#stop').waitFor({state:'hidden'});
  const suggest=async n=>{
    const task=await f.post(await f.get(),'check');
    await f.post(task,'advance');
    await sync();await page.locator('#suggestion-text').filter({hasText:'Vorschlag '+n}).waitFor();
  };
  await suggest(1);
  const dismiss=await page.locator('#dismiss').elementHandle(),adopt=await page.locator('#adopt').elementHandle();
  await f.post(await f.get(),'dismiss');await suggest(2);
  await oldClick(adopt);await oldClick(dismiss);
  assert.equal(await page.inputValue('#text'),'');
  assert.equal((await f.get()).suggestion,'Vorschlag 2');
  await page.click('#adopt');
  assert.equal(await page.inputValue('#text'),'Vorschlag 2');
  await page.click('#dismiss');await page.locator('#proposal').waitFor({state:'hidden'});
  assert.equal((await f.get()).suggestion,'');
  assert.deepEqual(f.queries,[]);
});

test('Agent binds a decision to the displayed grant when another tab moves to the next tool',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Museen\u202e<button>Beispiel</button>'},{tool:'weather',place:'Berlin'}]}:{text:'Ergebnis'});
  const task=await f.post(await f.get(),'send',{text:'Museen und Wetter in Berlin',tool:'auto'});
  await f.post(task,'advance');
  const first=await f.get();
  assert.equal(first.job.pending,'search');
  const {page}=await openChat(t,true);await f.route(page);
  const actions=[];
  await page.route(base+'/api/agent*',route=>{
    if(route.request().method()==='POST')actions.push(route.request().postDataJSON().action);
    return route.fallback();
  });
  await page.goto(base+'/agent');
  await page.waitForSelector('#permission');
  const old=await page.locator('[data-scope=always]').elementHandle();
  assert.equal(await page.textContent('#permission-detail bdi'),'Museen[U+202E]<button>Beispiel</button>');
  assert.equal(await page.locator('#permission-detail button').count(),0);
  await old.focus();
  await f.post(first,'approve',{tool:'search',scope:'once'});
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.locator('#permission-title').filter({hasText:'Wetter'}).waitFor();
  // The key or pointer action began while the previous question was visible.
  await old.evaluate(el=>el.click());
  await page.locator('#text').dispatchEvent('keydown',{key:'Escape',isComposing:true,bubbles:true});
  await page.fill('#text','Noch nicht senden');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#text:enabled');
  assert.ok(!actions.includes('approve')&&!actions.includes('deny'));
  assert.equal((await f.get()).job?.pending,'weather');
  assert.deepEqual(f.queries,[]);
  await page.click('#deny');
  await page.waitForSelector('#permission',{state:'hidden'});
  const last=await f.get();
  assert.equal(last.job,null);
  assert.equal(last.permissions.weather,'ask');
  assert.equal(await page.inputValue('#text'),'Noch nicht senden');
});

test('Agent prevents silent clipping of long code, notes, goals and source addresses on paste',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  await page.goto(base+'/agent');
  await page.waitForSelector('#intro');
  const paste=(selector,text,selection)=>page.locator(selector).evaluate((el,{text,selection})=>{
    if(selection)el.setSelectionRange(...selection);
    const data=new DataTransfer();
    data.setData('text/plain',text);
    return el.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
  },{text,selection});
  await page.fill('#text','Hallo');
  assert.equal(await paste('#text','a'.repeat(11995)+'🚲'),false);
  assert.equal(await page.inputValue('#text'),'Hallo');
  assert.match(await page.textContent('#error'),/11\.995/);
  assert.equal(await paste('#text','a'.repeat(11997)+'\r\n🚲',[0,5]),true);
  await page.fill('#text','Mein Entwurf');
  assert.equal(await page.textContent('#error'),'');
  await page.click('#memory');
  await page.fill('#notes','Erhalten');
  assert.equal(await paste('#notes','z'.repeat(6000)),false);
  assert.match(await page.textContent('#notebook-error'),/5\.992/);
  assert.equal(await page.inputValue('#notes'),'Erhalten');
  await page.click('#notebook [data-close]');
  await page.click('#as-goal');
  assert.equal(await paste('#goal-text','x'.repeat(3001)),false);
  assert.equal(await page.inputValue('#goal-text'),'Mein Entwurf');
  await page.click('#add-source');
  await page.selectOption('#source-list select','browser');
  const url='https://example.org/'+'w'.repeat(2401);
  assert.equal(await paste('#source-list input',url),false);
  assert.equal(await page.inputValue('#source-list input'),'');
  assert.doesNotMatch(await page.innerText('#editor'),/example.org/);
  assert.equal(f.calls.length,0);
});

test('Agent protects submitted fields during a slow save and unlocks only editable controls after an error',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  let submitted,resume;
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request(),action=req.method()==='POST'&&req.postDataJSON().action;
    if(['memory','settings','goalCreate','send'].includes(action)){
      submitted.resolve();
      await resume.promise;
      return route.fulfill({status:503,body:'Unavailable'});
    }
    return route.fallback();
  });
  await page.goto(base+'/agent');
  await page.waitForSelector('#intro');
  const save=async(dialog,submit,fields)=>{
    submitted=Promise.withResolvers();resume=Promise.withResolvers();
    const label=await page.textContent(submit);
    await page.click(submit);await submitted.promise;
    await page.waitForSelector(dialog+'[aria-busy=true]');
    assert.match(await page.textContent(submit),/Wird/);
    for(const field of fields)assert.ok(await page.isDisabled(field),field);
    assert.ok(await page.locator(dialog+' [data-close]').first().isEnabled());
    resume.resolve();
    await page.locator(dialog+' .error').filter({hasText:'503'}).waitFor();
    assert.equal(await page.getAttribute(dialog,'aria-busy'),null);
    assert.equal(await page.textContent(submit),label);
    for(const field of fields)assert.ok(await page.isEnabled(field),field);
  };
  await page.click('#memory');await page.fill('#notes','Erhalten');
  await save('#notebook','#save-memory',['#notes','#pinned','#remember','#archive']);
  assert.equal(await page.inputValue('#notes'),'Erhalten');
  await page.keyboard.press('Escape');
  await page.click('#settings');
  await save('#options','#apply',['#interval','#right-search','#clear','#end']);
  await page.keyboard.press('Escape');
  await page.fill('#text','Mein Ziel');await page.click('#as-goal');
  await page.click('#add-source');await page.fill('#source-list input','Leipzig');
  const fields=['#goal-text','#cadence','#source-list input','#source-list select','#add-source'];
  await save('#editor','#save-goal',fields);
  await save('#editor','#send-once',fields);
  assert.equal(await page.inputValue('#source-list input'),'Leipzig');
  assert.equal((await f.get()).goals.length,0);
  assert.equal(f.calls.length,0);
});

test('Agent keeps permission edits, notes and edited goals after transport errors without replaying submissions',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  const seen=new Set();
  await page.route(base+'/api/agent*',route=>{
    const req=route.request(),action=req.method()==='POST'&&req.postDataJSON().action;
    if(['memory','settings','goalCreate','send'].includes(action)&&!seen.has(action)){
      seen.add(action);
      return route.fulfill({status:503,body:'private network data'});
    }
    return route.fallback();
  });
  await page.goto(base+'/agent');
  await page.waitForSelector('#intro');
  await page.click('#memory');
  await page.fill('#pinned','Festes Ziel');
  await page.fill('#notes','Erste Notiz');
  await page.click('#save-memory');
  await page.locator('#notebook .error').filter({hasText:'503'}).waitFor();
  assert.equal(await page.inputValue('#notes'),'Erste Notiz');
  assert.equal((await f.get()).notes,'');
  await page.click('#save-memory');
  await page.waitForSelector('#notebook',{state:'hidden'});
  assert.equal((await f.get()).notes,'Erste Notiz');
  await page.click('#settings');
  await page.selectOption('#right-calendar','block');
  await page.click('#apply');
  await page.locator('#options .error').filter({hasText:'503'}).waitFor();
  assert.equal(await page.inputValue('#right-calendar'),'block');
  assert.equal((await f.get()).permissions.calendar,'ask');
  await page.click('#apply');
  await page.waitForSelector('#options',{state:'hidden'});
  assert.equal((await f.get()).permissions.calendar,'block');
  await page.fill('#text','Anderer Entwurf');
  await page.click('#as-goal');
  await page.fill('#goal-text','Prüfe meinen Zeitplan');
  await page.uncheck('#immediate');
  await page.click('#save-goal');
  await page.locator('#editor-error').filter({hasText:'503'}).waitFor();
  assert.equal(await page.inputValue('#goal-text'),'Prüfe meinen Zeitplan');
  assert.equal((await f.get()).goals.length,0);
  await page.fill('#goal-text','Nur einmal senden');
  await page.click('#send-once');
  await page.locator('#editor-error').filter({hasText:'503'}).waitFor();
  assert.equal(await page.inputValue('#goal-text'),'Nur einmal senden');
  assert.equal(await page.inputValue('#text'),'Anderer Entwurf');
  assert.equal((await f.get()).entries.length,0);
  assert.doesNotMatch(await page.innerText('body'),/private network data/);
  await page.click('#send-once');
  await page.locator('#timeline article.user').waitFor();
  assert.equal(await page.inputValue('#text'),'Anderer Entwurf');
  assert.equal((await f.get()).entries.filter(e=>e.kind==='user').length,1);
});

test('Agent never overwrites a newer note after a conflict and leaves the unsaved draft available',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t);await f.route(page);
  await page.goto(base+'/agent');
  await page.click('#memory');
  await page.fill('#notes','Mein lokaler Entwurf');
  await f.post(await f.get(),'memory',{notes:'Vom anderen Tab',pinned:'',remember:true});
  await page.click('#save-memory');
  await page.locator('#notebook .error').filter({hasText:'erneut'}).waitFor();
  assert.equal(await page.inputValue('#notes'),'Mein lokaler Entwurf');
  assert.equal((await f.get()).notes,'Vom anderen Tab');
  await page.locator('#notebook [data-close]').click();
  await page.click('#memory');
  assert.equal(await page.inputValue('#notes'),'Vom anderen Tab');
  assert.equal(await page.textContent('#notebook .error'),'');
});

test('Agent switches projects immediately during a delayed read without moving drafts or stale data',async t=>{
  const f=await agentFixture(t);
  const id=await f.project('Reise','');
  await f.post(await f.get(id),'memory',{pinned:'Kontext Reise',notes:'',remember:true});
  const {page}=await openChat(t);await f.route(page);
  await page.goto(base+'/agent');
  await page.waitForSelector('#intro');
  await page.fill('#text','Persönlicher Entwurf');
  let release,start;
  const wait=new Promise(resolve=>{release=resolve});
  const started=new Promise(resolve=>{start=resolve});
  await page.route(base+'/api/agent?space=personal*',async route=>{
    start();
    await wait;
    await route.fulfill({status:503,body:'alt'}).catch(()=>{});
  },{times:1});
  try{
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await started;
    await page.selectOption('#space',id);
    await page.waitForSelector('#intro',{timeout:2500});
    assert.equal(await page.inputValue('#text'),'');
    await page.fill('#text','Im Projekt');
    await page.click('#memory');
    assert.equal(await page.inputValue('#pinned'),'Kontext Reise');
    await page.locator('#notebook [data-close]').click();
  }finally{release()}
  await page.selectOption('#space','personal');
  await page.waitForSelector('#intro');
  assert.equal(await page.inputValue('#text'),'Persönlicher Entwurf');
  await page.selectOption('#space',id);
  await page.waitForSelector('#intro');
  assert.equal(await page.inputValue('#text'),'Im Projekt');
  assert.equal(await page.textContent('#connection'),'');
  assert.equal(await page.textContent('#error'),'');
});

test('Agent ignores a delayed project list from before a workspace switch',async t=>{
  const f=await agentFixture(t);
  const id=await f.project('Reise','');
  const {page}=await openChat(t);await f.route(page);
  await page.goto(base+'/agent');
  await page.waitForSelector('#intro');
  let hold;
  const ready=new Promise(resolve=>{hold=resolve});
  await page.route(base+'/api/agent?summary=1&projects=1',route=>hold(route),{times:1});
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  const old=await ready;
  await page.selectOption('#space',id);
  await page.waitForSelector('#intro');
  await page.fill('#text','Sichtbarer Entwurf');
  await old.fulfill({json:{projects:[],unread:[]}}).catch(()=>{});
  await page.click('#settings');
  assert.equal(await page.inputValue('#space'),id);
  assert.equal(await page.textContent('#options-scope'),'Reise');
  assert.equal(await page.inputValue('#text'),'Sichtbarer Entwurf');
});

test('Agent keeps the selected project during an incomplete list and leaves it only on a confirmed removal',async t=>{
  const f=await agentFixture(t);
  const id=await f.project('Reise','');
  const {page}=await openChat(t);await f.route(page);
  await page.route(base+'/api/agent?summary=1&projects=1',r=>r.fulfill({json:{unread:[],projects:[]}}));
  await page.goto(base+'/agent#'+id);
  await page.waitForSelector('#intro');
  assert.equal(await page.inputValue('#space'),id);
  await page.fill('#text','Nur im Projekt');
  await f.env.DB.prepare('UPDATE projects SET archived=1 WHERE id=?').bind(id).run();
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await page.waitForFunction(()=>document.querySelector('#space').value==='personal'&&!document.querySelector('#intro').hidden);
  assert.equal(await page.inputValue('#text'),'');
  assert.match(await page.textContent('#error'),/Arbeitsbereich nicht verfügbar/);
  assert.equal(f.calls.length,0);
});

test('Agent groups each permission once with a single scroll area and keeps controls visible on small screens',async t=>{
  const f=await agentFixture(t);
  const id=await f.project('Test <Projekt> & Gerät','');
  const {page}=await openChat(t,true);
  await f.route(page);
  await page.setViewportSize({width:320,height:570});
  await page.goto(base+'/agent#'+id);
  await page.waitForSelector('#intro');
  await page.waitForFunction(id=>document.querySelector('#space').value===id,id);
  const initial=await f.get(id);
  await page.click('#settings');
  assert.equal(await page.textContent('#options-scope'),'Test <Projekt> & Gerät');
  assert.deepEqual(await page.locator('#rights select').evaluateAll(all=>all.map(e=>e.id.slice(6)).sort()),Object.keys(initial.catalog).sort());
  assert.ok(await page.locator('#rights select').evaluateAll(all=>all.every(e=>e.labels.length===1&&document.getElementById(e.getAttribute('aria-describedby')))));
  const visible=async()=>assert.ok(await page.evaluate(()=>{
    const dialog=document.querySelector('#options'),body=document.querySelector('#options-body');
    const save=document.querySelector('#apply').getBoundingClientRect();
    return dialog.scrollHeight<=dialog.clientHeight+1&&dialog.scrollWidth<=dialog.clientWidth+1&&
      body.scrollHeight>body.clientHeight&&body.scrollWidth<=body.clientWidth+1&&
      save.bottom<=innerHeight&&save.top>=body.getBoundingClientRect().bottom;
  }));
  await visible();
  await page.selectOption('#right-projectChats','block');
  assert.equal(await page.getAttribute('#right-projectChats','data-mode'),'block');
  await page.locator('#clear').scrollIntoViewIfNeeded();
  await visible();
  await page.click('#apply');
  await page.waitForSelector('#options',{state:'hidden'});
  const updated=await f.get(id);
  assert.deepEqual(updated.permissions,{...initial.permissions,projectChats:'block'});
  await page.click('#settings');
  assert.equal(await page.locator('#options-body').evaluate(e=>e.scrollTop),0);
  await page.click('#clear');
  assert.equal(await page.textContent('#confirm-scope'),'Test <Projekt> & Gerät');
  await page.keyboard.press('Escape');
  assert.equal((await f.get(id)).rev,updated.rev);
  await page.setViewportSize({width:608,height:340});
  await page.fill('#text','Lange Nachricht '.repeat(50));
  assert.ok((await page.locator('#scroll').boundingBox()).height>=130);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),608);
  await page.click('#settings');
  await visible();
});

test('Agent history discards stale searches, keeps loaded pages on retry and matches uppercase German text',async t=>{
  const f=await agentFixture(t);
  await f.get();
  for(let i=0;i<12;i++)await f.env.DB.prepare("INSERT INTO agent_entries(space,kind,created,body) VALUES('personal','user',?,?)")
    .bind(Date.now(),'GRÜẞE '+i+' '+('Test '.repeat(60))).run();
  const {page}=await openChat(t,true);
  await page.setViewportSize({width:320,height:570});
  await f.route(page);
  const cursors=[],delayed=Promise.withResolvers(),release=Promise.withResolvers();
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request(),data=req.method()==='POST'&&req.postDataJSON();
    if(data?.action==='find'){
      assert.equal(req.url(),base+'/api/agent');
      if(data.query==='alt'){
        delayed.resolve();await release.promise;
        return route.fulfill({json:{entries:[{seq:100,kind:'user',body:'Veraltet',created:Date.now()}],more:true}});
      }
      cursors.push(data.before);
      if(cursors.length===2)return route.fulfill({status:503,body:'private data'});
    }
    return route.fallback();
  });
  await page.goto(base+'/agent');
  await page.click('#memory');await page.click('#archive');
  await page.fill('#query','alt');await page.press('#query','Enter');await delayed.promise;
  await page.fill('#query','grüße');await page.click('#find');
  const hits=page.locator('#found article');
  await hits.nth(9).waitFor();
  const read=page.waitForResponse(r=>r.request().method()==='POST'&&r.request().postDataJSON().query==='alt');
  release.resolve();await (await read).finished();
  await page.click('#more-results');
  await page.locator('#search-status').filter({hasText:'503'}).waitFor();
  assert.equal(await hits.count(),10);
  assert.doesNotMatch(await page.innerText('#history'),/private data|Veraltet/);
  await page.click('#more-results');await hits.nth(11).waitFor();
  assert.deepEqual(cursors,[Number.MAX_SAFE_INTEGER,3,3]);
  assert.equal(new Set(await hits.allTextContents()).size,12);
  assert.equal(await page.innerText('#search-status'),'12 Treffer');
  assert.equal(await page.isHidden('#more-results'),true);
  assert.equal(await page.locator('#found').evaluate(el=>el.clientHeight>100&&el.scrollHeight>el.clientHeight),true);
  assert.equal(await page.locator('#history').evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight+1),true);
  await page.fill('#query','');
  assert.equal(await hits.count(),0);assert.equal(await page.isDisabled('#find'),true);
  await page.fill('#query','anderer Suchtext');await page.press('#query','Enter');
  await page.getByText('Keine Treffer in diesem Bereich.').waitFor();
  await page.click('#history [data-close]');await page.click('#archive');
  assert.equal(await page.inputValue('#query'),'');
  assert.equal(await page.textContent('#search-status'),'');
  assert.equal(f.calls.length,0);
});

test('Agent workspace in Chromium keeps the chat draft, checks grants, recalls notes and fits mobile',async t=>{
  const fixture=await agentFixture(t,data=>data.planning?{actions:[data.goal==='Stadt finden'?{tool:'search',query:'Dresden'}:{tool:'folder'}]}:
    data.goal.startsWith('Prüfe,')?{suggestion:'Formuliere die Einladung.'}:
    {text:'**Fertig**\n\n<img src=x onerror=alert(1)>',notes:'Nächster Termin',done:true});
  const id=await fixture.project('Reise','Details');
  const {page}=await openChat(t);
  await fixture.route(page);
  await page.fill('#t','Chatentwurf');
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('intro').waitFor();
  await el('memory').click();
  await el('pinned').fill('Deutsch');
  await el('save-memory').click();
  await el('notebook').waitFor({state:'hidden'});
  await el('text').fill('Stadt finden');
  assert.equal(await frame.locator('#composer select,#composer input,#folder').count(),0);
  await el('send').click();
  await el('permission').waitFor();
  assert.deepEqual(fixture.queries,[]);
  await frame.locator('[data-scope=once]').click();
  await frame.locator('article.answer strong').waitFor();
  assert.deepEqual(fixture.queries,['Dresden']);
  assert.match(await frame.locator('article.answer small').innerText(),/Qwen4 35B.*Analyse/);
  assert.equal(await frame.locator('article.answer img').count(),0);
  await el('memory').click();
  assert.equal(await el('notes').inputValue(),'Nächster Termin');
  await el('archive').click();
  await el('query').fill('stadt');
  await el('find').click();
  await frame.locator('#found .user').waitFor();
  await frame.locator('#history [data-close]').click();
  await frame.locator('#notebook [data-close]').click();
  await el('text').fill('Lies die lokale Datei');
  await el('send').click();
  await el('permission').waitFor();
  await frame.locator('[data-scope=once]').click();
  await el('picker').waitFor();
  await el('file').setInputFiles({name:'plan.md',mimeType:'text/plain',buffer:Buffer.from('Beispiel')});
  await el('excerpt').waitFor();
  assert.match(await el('excerpt').textContent(),/plan.md/);
  assert.doesNotMatch(JSON.stringify(fixture.calls),/Beispiel/);
  await el('attach').click();
  await frame.locator('article.answer strong').nth(1).waitFor();
  assert.match(fixture.calls.at(-1).context.sources.folder,/Beispiel/);
  await el('text').fill('Agententwurf');
  await el('space').selectOption(id);
  await el('intro').waitFor();
  assert.equal(await el('text').inputValue(),'');
  await el('check').click();
  await el('permission').waitFor();
  await frame.locator('[data-scope=agent]').click();
  await el('proposal').waitFor();
  await el('adopt').click();
  assert.equal(await el('text').inputValue(),'Formuliere die Einladung.');
  assert.equal(fixture.calls.length,5);
  await el('space').selectOption('personal');
  await frame.locator('article.answer strong').nth(1).waitFor();
  assert.equal(await el('text').inputValue(),'Agententwurf');
  await page.setViewportSize({width:320,height:680});
  await el('settings').click();
  assert.ok(await el('options').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&document.body.scrollWidth<=innerWidth));
  await frame.locator('#options').getByRole('button',{name:'Schließen'}).click();
  await el('back').click();
  await page.locator('#t').waitFor();
  assert.equal(await page.inputValue('#t'),'Chatentwurf');
});

test('Agent plans only permitted tools, runs them once after all approvals and stores output in its space',async t=>{
  const {env,get,send,post,project,calls,queries,tick}=await agentFixture(t,d=>d.planning?{limit:50,actions:[
    {tool:'gmail'},{tool:'project'},{tool:'ssh',action:'install_package'},{tool:'not_a_tool'},
    {tool:'search',query:'Dresden'},{tool:'search',query:'zweite Suche'},{tool:'image',prompt:'Sonne'},
    {tool:'map',place:'Dresden'},{tool:'team',parts:['Erkläre die Lage']},
  ]}:{text:'Fertig',done:true,actions:[{tool:'gmail'}]});
  const prompts=[];
  env.AI={run:async(_,args)=>{prompts.push(args.prompt);return {image:'/9j/AAAA'}}};
  let row=await post(await get(),'settings',{permissions:{gmail:'block',map:'always',team:'always'},watch:0});
  row=await send(row,'Recherchiere Dresden',{tool:'auto'});
  assert.equal(row.job.planning,true);
  await tick(Date.now()+1);
  row=await get();
  assert.deepEqual(row.job.tools,['search','image','map','team']);
  assert.equal(row.job.limit,1);
  assert.equal(row.job.target,'Dresden');
  row=await post(row,'approve',{tool:'search',scope:'once'});
  await tick(Date.now()+1000);
  assert.deepEqual(queries,[]);assert.deepEqual(prompts,[]);
  row=await post(row,'approve',{tool:'image',scope:'agent'});
  await post(row,'advance');
  row=await get();
  assert.equal(row.job.stage,'answer');
  await post(row,'advance');
  row=await get();
  assert.equal(row.job,null);
  assert.deepEqual(queries,['Dresden']);assert.deepEqual(prompts,['Sonne']);
  assert.equal(calls.at(-1).context.sources.team[0].text,'Fertig');
  assert.match(calls.at(-1).context.sources.search.text,/Fremder Text/);
  const entry=row.entries.at(-1);
  assert.equal(entry.tools,'search,image,map,team');
  assert.equal(JSON.parse(entry.places)[0].title,'Dresden');
  assert.equal(entry.hasImage,1);assert.equal(entry.image,undefined);
  const query='&image='+entry.seq;
  assert.equal((await get('personal',query)).image,'data:image/jpeg;base64,/9j/AAAA');
  const id=await project('Zweiter Bereich','Test');
  assert.equal((await get(id)).permissions.image,'ask');
  assert.ok((await get(id,query)).error);
  row=await post(row,'end');
  assert.equal(row.permissions.image,'ask');assert.equal(row.permissions.map,'always');
  await post(row,'clear');
  assert.ok((await get('personal',query)).error);
});

test('Agent interactive grants are exclusive and reject stale, unrelated or replayed inputs',async t=>{
  const {post,send,get,calls}=await agentFixture(t,d=>d.planning?{actions:[{tool:'drive'},{tool:'calendar'}]}:{text:'Ende'});
  let row=await send(await get(),'Öffne Drive und meinen Kalender',{tool:'auto'});
  await post(row,'advance');
  row=await get();
  const claim={key:row.job.key,tool:'drive'};
  await post(row,'claim',claim,409);
  row=await post(row,'approve',{scope:'once',tool:'drive'});
  row=await post(row,'approve',{scope:'once',tool:'calendar'});
  assert.equal(row.job.live,'drive');
  await post(row,'input',{...claim,data:'vorzeitig'},409);
  await post(row,'claim',claim);
  await post(row,'claim',claim,409);
  row=await get();
  await post(row,'input',{...claim,tool:'calendar',data:'falsch'},409);
  row=await post(row,'input',{...claim,data:'Testdatei'});
  assert.equal(row.job.live,'calendar');
  await post(row,'input',{...claim,data:'zweimal'},409);
  await post(row,'claim',{...claim,tool:'calendar'});
  const claimed=await get();
  await post(row,'stop',{key:claim.key});
  await post(claimed,'input',{...claim,tool:'calendar',data:'zu spät'},409);
  assert.equal(calls.length,1);
});

test('Agent opens Gmail separately from chat settings and imports only the selected mail',async t=>{
  const fixture=await agentFixture(t,d=>d.planning?{actions:[{tool:'gmail',query:'Workshop'}]}:{text:'Erledigt'});
  const {page}=await openChat(t);
  await fixture.route(page);
  await page.route(base+'/api/gmail-config',r=>r.fulfill({json:{enabled:false}}));
  await page.evaluate(()=>{cfg.plugins=false});
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#text').fill('Lies meine Workshop Mail');
  await frame.locator('#send').click();
  await frame.locator('#permission').waitFor();
  assert.ok(await page.isHidden('#gmail-demo'));
  await frame.locator('[data-scope=once]').click();
  await page.click('#gmail-demo');
  assert.equal(await page.inputValue('#gmail-query'),'Workshop');
  await page.click('#gmail-list button');
  await page.click('#gmail-add');
  await frame.locator('article.answer').waitFor();
  const result=fixture.calls.at(-1).context.sources.gmail;
  assert.match(result,/Workshop in Dresden/);
  assert.doesNotMatch(result,/Agenda für Montag/);
  assert.equal(await page.evaluate(()=>cfg.plugins),false);
  assert.equal((await fixture.get()).permissions.gmail,'ask');
});

test('Agent uses the supplied site in its own Cloud browser without importing chat grants',async t=>{
  const fixture=await agentFixture(t,d=>d.planning?{actions:[{tool:'cloud',url:'https://ignored.example.org/'}]}:{text:'Erledigt'});
  const {page}=await openChat(t);
  await fixture.route(page);
  const {bind,runs}=await cloudFixture(t);await bind(page);
  await page.route(base+'/api/chat',r=>r.fulfill({json:{choices:[{message:{content:'{"action":"done","text":"Termin am Montag"}'}}]}}));
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#text').fill('Finde Veranstaltungen auf '+cloudStart.url);
  await frame.locator('#send').click();
  await frame.locator('[data-scope=once]').click();
  await frame.locator('article.answer').waitFor();
  assert.equal(runs.length,1);
  assert.match(fixture.calls.at(-1).context.sources.cloud,/Termin am Montag/);
  assert.doesNotMatch(fixture.calls.at(-1).context.sources.cloud,/CF-session|private-link|base64|ignored.example/);
});

test('Agent browser still requires an independent decision before a site interaction',async t=>{
  const fixture=await agentFixture(t,d=>d.planning?{actions:[{tool:'cloud'}]}:{text:'Ende'});
  const {page}=await openChat(t);
  await fixture.route(page);
  const {bind,remote,runs}=await cloudFixture(t);await bind(page);
  let headers;
  await page.route(base+'/api/chat',route=>{
    headers=route.request().headers();
    const params=route.request().postDataJSON();
    const field=JSON.parse(params.messages[1].content).seite.elements.find(e=>e.editable);
    return route.fulfill(answer({content:JSON.stringify({action:'fill',id:field.id,text:'Mond'})}));
  });
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#text').fill('Suche nach Mond auf '+cloudStart.url);
  await frame.locator('#send').click();
  await frame.locator('[data-scope=once]').click();
  await page.waitForSelector('#notice-dialog[open]');
  assert.equal(headers['x-nemo-agent-browser'],'1');
  assert.equal(headers['x-nemo-agent-space'],'personal');
  assert.equal(headers['x-nemo-agent-rev'],(await fixture.get()).rev);
  assert.equal(headers['x-nemo-reply'],undefined);
  assert.match(await page.innerText('#notice-info'),/Mond/);
  assert.equal(await remote.inputValue('input[type=search]'),'');
  await page.click('#notice-cancel');
  await page.waitForSelector('#cb-run:enabled');
  assert.equal(runs.length,1);
  assert.equal(await remote.inputValue('input[type=search]'),'');
  await page.click('#cb-end');
  await frame.locator('article.notice').waitFor();
  assert.equal((await fixture.get()).job,null);
  assert.equal(fixture.calls.length,1);
});

test('Agent standalone map copies the measured distance, preserves full drafts and never sends coordinates by itself',async t=>{
  const f=await agentFixture(t);
  await f.get();
  await f.env.DB.prepare("INSERT INTO agent_entries(space,kind,created,body) VALUES('personal','answer',?,'Dresden')").bind(Date.now()).run();
  await f.env.DB.prepare("INSERT INTO agent_outputs(seq,tools,places) VALUES(1,'map',?)").bind(JSON.stringify(places)).run();
  const {page}=await openChat(t,true);await f.route(page);
  await page.goto(base+'/agent');
  const map=page.frameLocator('#map iframe');
  const measure=async()=>{
    await page.getByRole('button',{name:'Karte öffnen'}).click();
    await map.locator('#measure').click();
  };
  await page.fill('#text','Meine Route');
  await measure();
  await map.locator('#path-mode').click();
  await map.locator('#copy-point').click();
  await page.locator('#map').waitFor({state:'hidden'});
  const draft=await page.inputValue('#text');
  assert.match(draft,/^Meine Route\n\nManuell gemessener Weg: ca. 527 m · 1 Teilstrecke/);
  assert.match(draft,/A · Semperoper Dresden: 51\.05450, 13\.73520/);
  assert.match(draft,/B · Frauenkirche Dresden: 51\.05190, 13\.74150 \(\+527 m\)/);
  await measure();await map.locator('#copy-point').click();
  await page.locator('#map').waitFor({state:'hidden'});
  assert.ok((await page.inputValue('#text')).startsWith(draft+'\n\nKartenpunkt: '));
  assert.match(await page.inputValue('#text'),/Semperoper Dresden: Luftlinie ca\./);
  const full='X'.repeat(12000);
  await page.fill('#text',full);
  await measure();await map.locator('#copy-point').click();
  await page.locator('#map-error').filter({hasText:'Entwurf'}).waitFor();
  await page.click('#map [data-close]');
  assert.equal(await page.inputValue('#text'),full);
  assert.equal((await f.get()).entries.length,1);
  assert.equal(f.calls.length,0);
});

test('Agent can reopen its map for measurement and requires fresh confirmation for Python',async t=>{
  const fixture=await agentFixture(t,d=>d.planning?{actions:[d.goal==='Dresden'?{tool:'map',place:'Dresden'}:
    d.goal==='Messmodus'?{tool:'mapView',action:'measure'}:{tool:'python',code:'print(42)'}]}:{text:'Erledigt'});
  const {page}=await openChat(t);await fixture.route(page);
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  const send=async text=>{
    await frame.locator('#text').fill(text);
    await frame.locator('#send').click();
    await frame.locator('[data-scope=once]').click();
  };
  await send('Dresden');
  await frame.getByRole('button',{name:'Karte öffnen',exact:true}).waitFor();
  await send('Messmodus');
  await frame.frameLocator('#map iframe').locator('#measure-panel').waitFor();
  await frame.locator('#map [data-close]').click();
  await frame.locator('article.answer').nth(1).waitFor();
  assert.match(fixture.calls.at(-1).context.sources.mapView,/measure/);
  await send('Nutze Python');
  await page.locator('#notice-dialog[open]').waitFor();
  assert.match(await page.locator('#notice-info').textContent(),/print\(42\)/);
  await page.click('#notice-cancel');
  await frame.locator('article.notice').waitFor();
  assert.equal((await fixture.get()).job,null);
  assert.equal(fixture.calls.length,5);
});

test('Agent waits for both memory grants and honors a disabled file archive',async t=>{
  const fixture=await agentFixture(t,d=>d.planning?{actions:[{tool:'memory'},{tool:'files'}]}:{text:'Erledigt'});
  const {page}=await openChat(t);await fixture.route(page);
  let asked=0;
  await page.route(base+'/api/memories*',r=>{asked++;return r.fulfill({json:{items:[{text:'Farbe Grün'}]}})});
  await page.evaluate(()=>Object.assign(cfg,{memoryEnabled:true,fileMemoryEnabled:false}));
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#text').fill('Nimm die gespeicherten Erinnerungen und liste Dateien aus allen Chats.');
  await frame.locator('#send').click();
  await frame.locator('[data-scope=once]').click();
  await frame.locator('#permission-title').getByText(/Dateien anderer/).waitFor();
  assert.equal(asked,0);
  await frame.locator('[data-scope=once]').click();
  await frame.locator('article.answer').waitFor();
  assert.equal(asked,1);
  const {memory,files}=fixture.calls.at(-1).context.sources;
  assert.match(memory,/Farbe Grün/);
  assert.match(files,/deaktiviert/);
});

const routineSpec=(options={})=>({text:'Wochenplan',mode:'work',cadence:'hourly',time:'08:15',day:0,zone:'Europe/Berlin',
  now:true,sources:[],...options});

test('Agent routines continue across scheduled runs, pause for input, finish and respect reset',async t=>{
  const {get,post,tick,calls}=await agentFixture(t,({context})=>{
    const g=context.goalState;
    if(g.run===1)return {text:'Liste erstellt',done:true,notes:'Nicht übernehmen',checkpoint:'Liste A'};
    if(g.run===2)return {text:'Ein Detail fehlt',question:'Welche Farbe?',checkpoint:'Farbe fehlt'};
    return {text:'Aufgabe erledigt',achieved:true,checkpoint:'Abgeschlossen'};
  });
  const first=await post(await get(),'goalCreate',{goal:routineSpec()});
  const now=Date.now();
  await tick(now);
  let row=await get();
  assert.equal(row.goals[0].checkpoint,'Liste A');
  assert.equal(row.notes,'');assert.equal(row.job,null);
  await tick(now+20000);assert.equal(calls.length,1);
  await tick(row.goals[0].next);
  row=await get();
  assert.equal(calls[1].context.goalState.checkpoint,'Liste A');
  assert.equal(row.goals[0].status,'question');
  await tick(now+10000000);assert.equal(calls.length,2);
  const goalId=first.goals[0].id;
  row=await post(row,'goalChange',{command:'reply',goalId,text:'Blau'});
  await post(row,'advance');
  assert.equal(calls.at(-1).context.goalState.answer,'Blau');
  row=await get();
  assert.equal(row.goals[0].status,'done');assert.equal(row.goals[0].next,null);
  row=await post(row,'clear');
  assert.deepEqual(row.goals,[]);
});

test('Agent routines only use fixed sources, suppress duplicate alerts, pause on revoked access and stop competing calls',async t=>{
  const {get,post,tick,calls,queries,env,project}=await agentFixture(t,()=>({text:'Messung',checkpoint:'Stand 1',
    actions:[{tool:'search',query:'Unzulässig'}],changed:true}));
  const id=await project('Plan','Alt');
  const goal=routineSpec({mode:'alert',sources:[{key:'search',target:'Produkt A'},{key:'project',target:''}]});
  let row=await get(id);
  for(const key of ['cloud','folder','python','gmail','ssh','unknown','calendarWatch','browser']){
    await post(row,'goalCreate',{goal:routineSpec({sources:[{key,target:'https://example.org'}]})},400);
  }
  row=await post(row,'goalCreate',{goal});
  assert.equal(row.job.pending,'search');
  row=await post(row,'approve',{tool:'search',scope:'once'});
  await tick(Date.now());
  assert.equal(queries.length,0);
  row=await post(row,'approve',{tool:'project',scope:'always'});
  await post(row,'advance');
  assert.deepEqual(queries,['Produkt A']);
  row=await get(id);
  const goalId=row.goals[0].id;
  await tick(row.goals[0].next);
  row=await get(id);
  assert.equal(row.goals[0].status,'permission');assert.equal(row.job,null);
  row=await post(row,'goalChange',{goalId,command:'start'});
  row=await post(row,'approve',{tool:'search',scope:'agent'});
  await post(row,'advance');
  assert.equal(calls.length,1);
  await env.DB.prepare('UPDATE projects SET facts=? WHERE id=?').bind('Neu',id).run();
  await tick((await get(id)).goals[0].next);
  assert.equal(calls.length,2);
  assert.deepEqual(queries,['Produkt A','Produkt A','Produkt A']);
  row=await get(id);
  row=await post(row,'settings',{watch:0,permissions:{...row.permissions,search:'block'}});
  assert.equal(row.goals[0].status,'paused');
  await post(row,'goalChange',{goalId,command:'start'},400);
  await tick(Date.now()+20000000);
  assert.equal(queries.length,3);
  assert.equal((await get()).goals.length,0);
});

test('Agent routines schedule by local weekday, silence revoked checks and clean queued notifications',async t=>{
  const {get,post,env,tick}=await agentFixture(t);
  let row=await get();
  await env.DB.prepare("INSERT INTO agent_devices(endpoint,p256dh,auth) VALUES('test','a','b')").run();
  row=await post(row,'goalCreate',{goal:routineSpec({now:false,mode:'brief',cadence:'weekly',day:1,time:'09:45'})});
  const next=row.goals[0].next;
  assert.match(new Intl.DateTimeFormat('de',{timeZone:'Europe/Berlin',weekday:'long',hour:'numeric',minute:'numeric'}).format(next),/Dienstag.*09:45/);
  await tick(next);
  row=await get();
  assert.equal(row.goals[0].runs,1);
  const count=async()=>Number((await env.DB.prepare('SELECT count(*) n FROM agent_deliveries').first()).n);
  assert.equal(await count(),1);
  await post(row,'seen');
  assert.equal(await count(),0);
  row=await post(row,'end');
  assert.equal(row.goals[0].status,'paused');
  await tick(next+8*86400000);
  assert.equal((await get()).goals[0].runs,1);
  await post(row,'goalChange',{goalId:row.goals[0].id,command:'remove'});
  assert.deepEqual((await get()).goals,[]);
});

test('Agent binds background Google connections to the current dialog and displayed revision',async t=>{
  const f=await agentFixture(t);
  f.env.AGENT_GOOGLE_CLIENT_ID='local.apps.googleusercontent.com';
  f.env.AGENT_GOOGLE_CLIENT_SECRET='local-test';
  const codes=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'https://oauth2.googleapis.com/token');
    codes.push(init.body.get('code'));
    return Response.json({refresh_token:'local-token',scope:'https://www.googleapis.com/auth/gmail.readonly'});
  });
  const {page}=await openChat(t,true);await f.route(page);
  await page.evaluate(()=>{
    window.popups=[];
    window.google={accounts:{oauth2:{initCodeClient:options=>({requestCode:()=>popups.push(options)})}}};
  });
  await page.click('#menu');await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  const first=el('accounts').getByRole('button',{name:'Google verbinden'}).first();
  const disconnect=el('accounts').getByRole('button',{name:'Verbindung trennen'});
  await el('goals').click();await el('accounts-open').click();
  await first.click();await page.waitForFunction(()=>popups.length===1);
  assert.equal(await el('accounts').locator('button:enabled').count(),0);
  await el('apps').locator('[data-close]').click();await el('accounts-open').click();
  await page.evaluate(()=>popups[0].callback({code:'stale'}));
  await first.click();await page.waitForFunction(()=>popups.length===2);
  await page.evaluate(()=>popups[1].error_callback({type:'popup_closed'}));
  await el('app-note').filter({hasText:'abgebrochen'}).waitFor();
  await first.click();await page.waitForFunction(()=>popups.length===3);
  await page.evaluate(()=>popups[2].callback({code:'current'}));
  await disconnect.waitFor();
  assert.deepEqual(codes,['current']);
  const doc=page.frames().find(frame=>frame.url()===base+'/agent');
  const staleButton=await disconnect.elementHandle();
  await f.post(await f.get(),'memory',{notes:'Geändert',pinned:'',remember:false});
  await page.evaluate(()=>document.querySelector('#agent-frame').contentWindow.postMessage('agent-refresh',location.origin));
  await el('app-note').filter({hasText:'Stand hat sich geändert'}).waitFor();
  await staleButton.evaluate(b=>b.click());
  await doc.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));
  assert.deepEqual((await f.get()).connections.stored,['gmailWatch']);
  await disconnect.click();
  await disconnect.waitFor({state:'hidden'});
  assert.deepEqual((await f.get()).connections.stored,[]);
  assert.deepEqual(codes,['current']);
});

test('Agent routines keep Google offline credentials encrypted, detect calendar conflicts and disconnect per area',async t=>{
  const {get,post,env,project}=await agentFixture(t);
  env.AGENT_GOOGLE_CLIENT_ID='local.apps.googleusercontent.com';
  env.AGENT_GOOGLE_CLIENT_SECRET='local-secret';
  const id=await project('K','Kalender');
  const scope='https://www.googleapis.com/auth/calendar.events.owned.readonly';
  let material;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url==='https://oauth2.googleapis.com/token'){
      if(init.body.has('code'))return Response.json({refresh_token:'private-refresh',scope});
      assert.equal(init.body.get('refresh_token'),'private-refresh');
      return Response.json({access_token:'private-access'});
    }
    if(String(url).includes('googleapis.com/calendar/')){
      assert.equal(init.headers.authorization,'Bearer private-access');
      const event=(summary,start,end)=>({summary,start:{dateTime:'2026-12-15T'+start+':00Z'},end:{dateTime:'2026-12-15T'+end+':00Z'}});
      return Response.json({items:[event('Arbeit','08:00','10:00'),event('Privat','09:00','11:00')]});
    }
    assert.equal(url,'https://integrate.api.nvidia.com/v1/chat/completions');
    material=JSON.parse(JSON.parse(init.body).messages[1].content);
    return Response.json({choices:[{message:{content:JSON.stringify({text:'Konflikt erkannt',done:true})}}]});
  });
  const key='calendarWatch';
  let row=await post(await get(id),'connect',{key,code:'local-code'});
  assert.ok(row.connections.ready.includes(key));
  assert.deepEqual((await get()).connections.ready,[]);
  assert.doesNotMatch(JSON.stringify(row),/private-refresh|private-access|local-secret/);
  assert.doesNotMatch((await env.DB.prepare('SELECT state FROM agent_spaces WHERE id=?').bind(id).first()).state,/private-refresh|private-access/);
  row=await post(row,'goalCreate',{goal:routineSpec({mode:'brief',sources:[{key}]})});
  row=await post(row,'approve',{tool:key,scope:'always'});
  await post(row,'advance');
  assert.equal(material.context.sources.calendarWatch.conflicts.length,1);
  assert.doesNotMatch(JSON.stringify(material),/private-refresh|private-access|local-secret/);
  row=await post(await get(id),'disconnect',{key});
  assert.deepEqual(row.connections.ready,[]);
  assert.equal(row.goals[0].status,'paused');
  assert.equal(row.permissions[key],'ask');
});

test('Agent routines UI creates a fixed monitor, asks for approval, supports mobile and pauses work',async t=>{
  const f=await agentFixture(t,()=>({text:'Erster Preis',checkpoint:'Preis A'}));
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:680});
  await page.click('#menu');await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('intro').waitFor();
  await el('text').fill('Beobachte den Preis');
  await el('as-goal').click();
  assert.equal(await el('goal-mode').inputValue(),'alert');
  await el('add-source').click();
  await frame.locator('#source-list input').fill('Angebot');
  assert.ok(await el('editor').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&document.body.scrollWidth<=innerWidth));
  await el('save-goal').click();
  await el('permission').waitFor();
  assert.equal(f.queries.length,0);
  await frame.locator('[data-scope=agent]').click();
  await frame.locator('article.answer').waitFor();
  await el('goals').click();
  await frame.getByRole('button',{name:'Pausieren'}).click();
  await frame.locator('#goal-list').getByText(/Pausiert/).waitFor();
  assert.deepEqual(f.queries,['Angebot']);
  await el('accounts-open').click();
  assert.ok(await el('apps').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
});

test('Agent routines use separate Slack, Teams, Gmail and Drive read permissions with fixed destinations',async t=>{
  const {get,post,env}=await agentFixture(t);
  Object.assign(env,{AGENT_GOOGLE_CLIENT_ID:'test-id',AGENT_GOOGLE_CLIENT_SECRET:'never-in-model',
    AGENT_SLACK_TOKEN:'never-in-model',AGENT_SLACK_CHANNEL:'C1234567',AGENT_TEAMS_TOKEN:'never-in-model',
    AGENT_TEAMS_TEAM:'ba70b45d-5838-4690-b862-0ba248d584a8',AGENT_TEAMS_CHANNEL:'19:channel@thread.tacv2'});
  let material;
  const endpoints=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url==='https://oauth2.googleapis.com/token'){
      if(init.body.has('code'))return Response.json({refresh_token:'never-in-model',scope:'https://www.googleapis.com/auth/'+init.body.get('code')+'.readonly'});
      return Response.json({access_token:'never-in-model'});
    }
    if(url==='https://integrate.api.nvidia.com/v1/chat/completions'){
      material=JSON.parse(JSON.parse(init.body).messages[1].content);
      return Response.json({choices:[{message:{content:JSON.stringify({text:'Briefing'})}}]});
    }
    assert.equal(init.redirect,'error');assert.equal(init.method,undefined);
    endpoints.push(url);
    if(url.startsWith('https://slack.com/api/conversations.history?'))return Response.json({ok:true,messages:[{text:'Projektstart'}]});
    if(url.startsWith('https://graph.microsoft.com/v1.0/teams/'))return Response.json({value:[{body:{content:'Stand'}}]});
    if(url.includes('messages?'))return Response.json({messages:[{id:'one'}]});
    if(url.includes('messages/one?'))return Response.json({snippet:'Frist',payload:{headers:[]}});
    if(url.includes('/export?'))return new Response('Folie 1');
    return Response.json({mimeType:'application/vnd.google-apps.presentation',name:'Beispiel'});
  });
  let row=await get();
  for(const key of ['gmailWatch','driveWatch'])row=await post(row,'connect',{key,code:key.replace('Watch','')});
  const sources=[{key:'gmailWatch',target:'is:unread'},{key:'driveWatch',target:'documentId123'},{key:'slackWatch'},{key:'teamsWatch'}];
  row=await post(row,'goalCreate',{goal:routineSpec({mode:'brief',sources})});
  for(const {key} of sources){
    assert.equal(row.job.pending,key);
    assert.deepEqual(endpoints,[]);
    row=await post(row,'approve',{tool:key,scope:'once'});
  }
  await post(row,'advance');
  assert.equal(endpoints.length,6);
  assert.match(endpoints.join(' '),/channel=C1234567/);
  assert.match(endpoints.join(' '),/q=is%3Aunread/);
  assert.doesNotMatch(JSON.stringify(material),/never-in-model/);
  assert.equal(material.context.sources.gmailWatch[0].snippet,'Frist');
  assert.equal(material.context.sources.driveWatch.text,'Folie 1');
  assert.equal(material.context.sources.teamsWatch[0].text,'Stand');
  assert.equal(material.context.sources.slackWatch[0].text,'Projektstart');
});

test('Agent schedule preview keeps the requested weekday and evening and refuses misleading intervals',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  await page.goto(base+'/agent');
  await page.waitForSelector('#intro');
  for(const [text,day,time,cadence='weekly'] of [
    ['Erstelle wöchentlich am Freitag um 17:45 ein Briefing.',4,'17:45'],
    ['Prüfe jede Woche am Sonntag um 7 Uhr die Lage.',6,'07:00'],
    ['Berichte jeden   Dienstag um 9 Uhr.',1,'09:00'],
    ['Erstelle mittwochs um 09:20 einen Bericht.',2,'09:20'],
    ['Erinnere mich jeden Abend um 8 Uhr.',0,'20:00','daily'],
    ['Erstelle täglich um 7 Uhr den Wetterbericht für den Termin am Abend.',0,'07:00','daily'],
    ['Erstelle täglich um 8 Uhr abends den Bericht.',0,'20:00','daily'],
    ['Erstelle jeden Abend ein Briefing.',0,'18:00','daily'],
    ['Prüfe das Wetter täglich um 25:90 Uhr.',0,'','daily'],
    ['Prüfe 18:00 als Abfahrtszeit jeden Freitag um 10 Uhr.',4,'10:00']
  ]){
    await page.fill('#text',text);
    await page.click('#send');
    await page.waitForSelector('#editor');
    assert.equal(await page.inputValue('#cadence'),cadence,text);
    assert.equal(await page.locator('#weekday').evaluate(e=>e.selectedIndex),day,text);
    assert.equal(await page.inputValue('#goal-time'),time,text);
    assert.ok(!await page.isChecked('#immediate'));
    await page.keyboard.press('Escape');
    assert.equal(await page.inputValue('#text'),text);
  }
  for(const text of ['Prüfe halbstündlich die Preise.','Erstelle einen Bericht nicht täglich, nur jetzt.',
    'Prüfe die Sonntagszeitung.','Erstelle alle zwei Wochen eine Zusammenfassung.']){
    await page.fill('#text',text);
    await page.click('#as-goal');
    assert.ok(await page.isChecked('#immediate'),text);
    await page.keyboard.press('Escape');
  }
  assert.equal((await f.get()).goals.length,0);
  assert.equal(f.calls.length,0);
});

test('Agent routines schedule from chat only after review and shift one meeting after confirmation',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,false,undefined,'Europe/Berlin');await f.route(page);
  await page.route(base+'/api/calendar-config',route=>route.fulfill({json:{clientId:'test.apps.googleusercontent.com'}}));
  await page.route('https://accounts.google.com/gsi/client',route=>route.fulfill({contentType:'text/javascript',
    body:`window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:o=>({requestAccessToken:()=>o.callback({access_token:'local'})})}}}`}));
  const writes=[];
  const now=Date.now();
  await page.route('https://www.googleapis.com/calendar/**',route=>{
    const r=route.request();
    const headers={'access-control-allow-origin':base,'access-control-allow-methods':'GET, PATCH, OPTIONS','access-control-allow-headers':'authorization, if-match, content-type'};
    if(r.method()==='OPTIONS')return route.fulfill({headers,status:204});
    if(r.method()==='PATCH'){
      writes.push({etag:r.headers()['if-match'],url:r.url(),body:r.postDataJSON()});
      return route.fulfill({headers,json:{}});
    }
    const slot={start:{dateTime:'2037-01-19T13:30:00+01:00'},end:{dateTime:'2037-01-19T14:15:00+01:00'}};
    return route.fulfill({headers,json:{items:[
      {...slot,summary:'Serientermin',recurringEventId:'series'},
      {...slot,summary:'Freier Termin',transparency:'transparent'},
      {...slot,summary:'Abgesagt',status:'cancelled'},
      {...slot,summary:'Abgelehnt',attendees:[{self:true,responseStatus:'declined'}]},
      {summary:'Urlaub',start:{date:'2037-01-18'},end:{date:'2037-01-19'}},
      {id:'unique',summary:'Testgespräch',eventType:'default',etag:'"check"',
      organizer:{self:true,email:'me@example.org'},attendees:[{email:'gast@example.org'}],
      start:{dateTime:new Date(now+7200000).toISOString()},end:{dateTime:new Date(now+10800000).toISOString()}}]}});
  });
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('intro').waitFor();
  await el('text').fill('Erstelle jeden Mittwoch um 09:20 einen Bericht.');
  await el('send').click();
  await el('editor').waitFor();
  await page.setViewportSize({width:320,height:680});
  for(const field of ['cadence','weekday','goal-time']){
    assert.ok((await el(field).boundingBox()).width>=120,field+' should be legible at 320px');
  }
  assert.equal(await el('weekday').inputValue(),'Mittwoch');
  assert.equal(await el('goal-time').inputValue(),'09:20');
  assert.equal((await f.get()).goals.length,0);
  await el('save-goal').click();
  await el('editor').waitFor({state:'hidden'});
  await el('goals').click();await el('move-open').click();
  await el('move-load').click();
  await el('move-item').waitFor();
  assert.equal(await el('move-item').locator('option').count(),1);
  await el('move-time').fill('2037-03-29T02:30');
  await el('move-preview').click();
  assert.equal(await el('move-apply').isVisible(),false);
  assert.match(await el('move-note').innerText(),/Zeitumstellung/);
  await el('move-time').fill('2037-01-18T16:30');
  await el('move-preview').click();
  assert.match(await el('move-detail').innerText(),/Urlaub/);
  await el('move-time').fill('2037-01-19T13:15');
  await el('move-preview').click();
  assert.match(await el('move-detail').innerText(),/gast@example.org/);
  assert.match(await el('move-detail').innerText(),/Serientermin/);
  assert.doesNotMatch(await el('move-detail').innerText(),/Freier Termin|Abgesagt|Abgelehnt|Urlaub/);
  assert.match(await el('move-note').innerText(),/nur.*geladene/i);
  assert.ok(await el('move').evaluate(d=>d.scrollWidth<=d.clientWidth));
  await el('move-time').evaluate(e=>e.value='2037-01-19T14:00');
  await el('move-apply').click();
  assert.equal(await el('move-apply').isVisible(),false);
  assert.equal(writes.length,0);
  await el('move-time').fill('2037-01-19T14:15');
  assert.equal(await el('move-apply').isVisible(),false);
  await el('move-preview').click();
  assert.doesNotMatch(await el('move-detail').innerText(),/Überschneidung/);
  await el('move-apply').click();
  await frame.getByText('Google hat den neuen Termin bestätigt.').waitFor();
  assert.equal(writes.length,1);assert.equal(writes[0].etag,'"check"');
  assert.match(writes[0].url,/unique\?sendUpdates=all$/);
  assert.equal(Date.parse(writes[0].body.end.dateTime)-Date.parse(writes[0].body.start.dateTime),3600000);
  assert.equal(writes[0].body.start.dateTime,'2037-01-19T13:15:00.000Z');
  assert.equal(await el('move-item').locator('option').count(),0);
  assert.equal(f.calls.length,0);
});

test('Agent routines opt in separately for device push and send only encrypted payloads',async t=>{
  const {env,login}=authFixture(t),[cookie]=cookies(await login());
  const endpoint='https://fcm.googleapis.com/fcm/send/local-device';
  async function push(method,channel,extra={}){
    const res=await worker.fetch(new Request(base+'/api/task-push',{method,headers:{cookie,origin:base,'content-type':'application/json'},
      body:JSON.stringify({channel,endpoint,...extra})}),env);
    assert.equal(res.status,200);return res.json();
  }
  const key=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
  const keys={auth:Buffer.alloc(16,7).toString('base64url'),p256dh:Buffer.from(await crypto.subtle.exportKey('raw',key.publicKey)).toString('base64url')};
  const {publicKey}=await push('POST','agent');
  await push('PUT','agent',{keys,publicKey});
  assert.equal((await push('POST','task')).active,false);
  await push('PUT','task',{keys,publicKey});
  assert.equal((await push('DELETE','task')).keep,true);
  assert.equal((await push('POST','agent')).active,true);
  const row=await (await worker.fetch(new Request(base+'/api/agent',{headers:{cookie}}),env)).json();
  const post=async data=>(await worker.fetch(new Request(base+'/api/agent',{method:'POST',
    headers:{origin:base,cookie,'content-type':'application/json','x-nemo-agent':'1'},body:JSON.stringify(data)}),env)).json();
  const task=await post({action:'send',id:row.id,rev:row.rev,text:'Privater Text',limit:1,project:false,tool:'none'});
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    calls.push({url,body:Buffer.from(init.body).toString('utf8')});
    return new Response('',{status:201});
  });
  await post({action:'advance',id:row.id,rev:task.rev});
  await env.DB.prepare('UPDATE agent_deliveries SET due_at=0').run();
  await worker.scheduled({scheduledTime:Date.now()},env,{});
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,endpoint);
  assert.doesNotMatch(calls[0].body,/Privater Text|personal|attention/);
  assert.equal((await push('DELETE','agent')).keep,false);
});

test('Agent reads a long answer in full with a local voice and ignores late events after stop',async t=>{
  const body='a'.repeat(219)+'🚲 '+('Satz mit mehreren Wörtern. '.repeat(215))+'Ende.';
  const f=await agentFixture(t,()=>({text:body,done:true}));
  const job=await f.send(await f.get(),'Hallo');
  await f.post(job,'advance');
  const {page}=await openChat(t,true);await f.route(page);
  await page.addInitScript(()=>{
    window.parts=[];
    window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[{localService:false,lang:'de-DE'},{localService:true,lang:'de-AT'}],
      speak:u=>{window.parts.push([u.text,u.voice.localService]);window.last=u;if(!window.pause)u.onend()},
      cancel:()=>window.last.onerror()
    }});
  });
  await page.goto(base+'/agent');
  const read=page.getByRole('button',{name:'Vorlesen',exact:true});
  await read.click();
  await page.waitForFunction(()=>window.parts.length&&document.querySelector('#talk').textContent==='Sprechen');
  const parts=await page.evaluate(()=>window.parts);
  assert.equal(parts.map(([s])=>s).join(''),body);
  assert.ok(parts.every(([s,local])=>local&&s.length<=220&&s.isWellFormed()));
  await page.evaluate(()=>window.pause=true);
  await read.click();
  await page.click('#talk');
  await page.evaluate(()=>window.last.onend());
  assert.equal(await page.evaluate(()=>window.parts.length),parts.length+1);
  assert.equal(await page.textContent('#error'),'');
});

test('Agent keeps mobile permission details and actions reachable with an expanded project draft',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Museen Leipzig'}]}:{text:'Leipzig',done:true});
  const id=await f.project('Reiseplanung für das Wochenende','');
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:530});
  await page.goto(base+'/agent#'+id);
  await page.fill('#text','Suche nach Museen in Leipzig');await page.click('#send');
  await page.waitForSelector('#permission');
  const draft='Ich möchte das später ergänzen. '.repeat(24);
  await page.fill('#text',draft);
  await page.evaluate(()=>{
    document.querySelector('#presence').hidden=false;
    document.querySelector('#goals-note').textContent='Rückfrage · Welche Museen interessieren dich?';
    document.querySelector('#connection').textContent='Verbindung unterbrochen. Nemo ruft den aktuellen Stand automatisch ab.';
  });
  for(const [width,height] of [[320,530],[645,320],[360,430]]){
    await page.setViewportSize({width,height});
    const pane=page.locator('#reading');
    assert.ok(await pane.evaluate(el=>el.clientHeight>=innerHeight*.65&&el.clientWidth>=el.scrollWidth));
    for(const selector of ['#permission-title','#permission-detail','[data-scope=once]','#deny','#text']){
      const el=page.locator(selector);
      await el.scrollIntoViewIfNeeded();
      assert.equal(await el.evaluate(e=>{
        const r=e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }),true,selector);
    }
  }
  await page.click('#deny');await page.waitForSelector('#permission',{state:'hidden'});
  assert.equal(await page.inputValue('#text'),draft);
  assert.equal(await page.locator('#reading').evaluate(el=>el.clientHeight),0);
  assert.equal(await page.isEnabled('#send'),true);
  assert.equal(f.queries.length,0);
});

test('Agent shows the grant and the beginning of a long reply on a small phone',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Museen Leipzig'}]}:
    {text:'## Leipzig\n\n'+'Termin und Details. '.repeat(120),done:true});
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:570});
  await page.goto(base+'/agent');
  const inView=async selector=>{
    await page.waitForSelector(selector);
    const box=await page.locator(selector).boundingBox(),log=await page.locator('#scroll').boundingBox();
    assert.ok(box.y>=log.y&&box.y+box.height<=log.y+log.height,selector);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  };
  await inView('#intro h2');
  await page.fill('#text','Museen in Leipzig');
  await page.click('#send');
  await inView('#permission-title');await inView('#permission-detail');
  await page.click('[data-scope=once]');
  await inView('article.answer h2');
});

test('Agent voice never reads another tab’s answer or reopens the microphone after an interrupted request',async t=>{
  const f=await agentFixture(t,()=>({text:'Private Antwort aus dem zweiten Tab',done:true}));
  const {page}=await openChat(t,true);await f.route(page);
  await page.addInitScript(()=>{
    window.recordings=0;window.readings=[];
    window.SpeechRecognition=class{
      start(){
        if(++window.recordings===1)setTimeout(()=>this.onresult({results:[[{transcript:'Hallo'}]]}),10);
      }
      abort(){}
    };
    window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[{localService:true,lang:'de-DE'}],
      speak:u=>{window.readings.push(u.text);u.onend()},cancel(){}
    }});
  });
  await page.route(base+'/api/agent*',async route=>{
    const r=route.request();
    if(r.method()!=='POST'||r.postDataJSON().action!=='advance')return route.fallback();
    const first=await f.get();
    const stopped=await f.post(first,'stop',{key:first.job.key});
    const other=await f.send(stopped,'Andere Frage');
    await f.post(other,'advance');
    await route.fulfill({json:{ok:true}});
  });
  await page.goto(base+'/agent');
  await page.locator('#intro').waitFor();
  await page.click('#talk');await page.click('#dialogue');
  await page.getByText('Private Antwort aus dem zweiten Tab').waitFor();
  assert.deepEqual(await page.evaluate(()=>window.readings),[]);
  assert.equal(await page.evaluate(()=>window.recordings),1);
  assert.equal(await page.textContent('#talk'),'Sprechen');
});

test('Agent voice sends no tool prompts and ends listening after interruption',async t=>{
  const f=await agentFixture(t,()=>({text:'Testantwort',done:true}));
  const {page}=await openChat(t);await f.route(page);
  await page.addInitScript(()=>{
    window.heard=0;
    window.SpeechRecognition=class{
      start(){
        window.heard++;
        window.currentRecording=this;
        if(window.heard===1)setTimeout(()=>this.onresult({results:[[{transcript:'Hallo'}]]}),30);
      }
      abort(){window.aborted=true}
    };
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[{localService:true,lang:'de-DE'}],
      speak:u=>{window.readText=u.text;setTimeout(()=>u.onend(),10)},cancel(){}
    }});
    window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
  });
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#intro').waitFor();
  await frame.locator('#talk').click();await frame.locator('#dialogue').click();
  await frame.locator('article.answer').waitFor();
  const agent=page.frames().find(frame=>frame.url()===base+'/agent');
  await agent.waitForFunction(()=>window.heard===2);
  assert.equal(await agent.evaluate(()=>window.readText),'Testantwort');
  assert.equal(f.calls.length,1);assert.deepEqual(f.calls[0].context.sources,{});
  await agent.evaluate(()=>window.currentRecording.onresult({results:[[{transcript:'Zweite Runde'}]]}));
  await agent.waitForFunction(()=>window.heard===3);
  assert.equal(f.calls.length,2);
  assert.equal(f.calls[1].goal,'Zweite Runde');
  assert.deepEqual(f.calls[1].context.sources,{});
  await frame.locator('#talk').click();
  assert.equal(await frame.locator('#talk').textContent(),'Sprechen');
});

const agentTrip='Plane einen Tagesausflug von Dresden nach Leipzig. Berücksichtige Wetter, Verkehr und Sehenswürdigkeiten und zeige mir die Entfernung auf der Karte.';

function attachTripServices(t){
  const service=globalThis.fetch;
  const travel=travelAPI(t),road=globalThis.fetch;
  t.mock.method(globalThis,'fetch',(url,init)=>/^(integrate\.api\.nvidia\.com|api\.tavily\.com)$/.test(new URL(url).hostname)?
    service(url,init):road(url,init));
  return travel;
}
async function dayTripFixture(t,reply){
  const f=await agentFixture(t,reply);
  const travel=attachTripServices(t);
  const id=await f.project('KI Chat Gnome Extension','Testprojekt');
  const get=()=>f.get(id);
  let row=await f.send(await get(),agentTrip,{tool:'auto'});
  await f.post(row,'advance');
  row=await get();
  assert.deepEqual(row.job.tools.slice().sort(),['map','search','traffic','weather']);
  assert.equal(f.calls.length,0);
  for(let n=0;n<4;n++){
    assert.equal(travel.calls.length+f.queries.length,0);
    row=await f.post(row,'approve',{tool:row.job.pending,scope:'once'});
  }
  await f.post(row,'advance');
  return {...f,get,travel};
}

const agentChunk=(content,finish_reason='stop')=>Response.json({choices:[{message:{content},finish_reason}]});

test('Agent day trip completes in an established project with many search terms and exactly one set of tool calls',async t=>{
  const f=await agentFixture(t,()=>agentChunk('Am Vormittag die Altstadt, nachmittags das Museum.'));
  const travel=attachTripServices(t);
  const id=await f.project('KI Chat GNOME Extension','GNOME 51.2');
  await f.get(id);
  await f.env.DB.batch(Array.from({length:11},(_,i)=>f.env.DB.prepare(
    "INSERT INTO agent_entries(space,kind,created,body) VALUES(?,'user',?,?)"
  ).bind(id,Date.now()+i,'Projektfrage '+i)));
  await f.env.DB.prepare("INSERT INTO agent_terms(space,term,seq) SELECT space,'leipzig',min(seq) FROM agent_entries WHERE space=?").bind(id).run();
  const get=()=>f.get(id);
  await f.post(await f.send(await get(),agentTrip,{tool:'auto'}),'advance');
  let s=await get();
  for(let i=0;i<4;i++)s=await f.post(s,'approve',{tool:s.job.pending,scope:'once'});
  await f.post(s,'advance');
  const before=travel.calls.length;
  await f.post(await get(),'advance');
  s=await get();
  assert.equal(s.job,null);
  assert.equal(s.entries.at(-1).kind,'answer');
  assert.match(s.entries.at(-1).body,/Altstadt/);
  assert.equal(JSON.parse(s.entries.at(-1).places).length,2);
  assert.equal(f.calls[0].context.older[0].body,'Projektfrage 0');
  assert.equal(f.queries.length,1);
  assert.equal(travel.calls.length,before);
});

test('Agent resumes a long GNOME response in Chromium, preserving code fences and the final file',async t=>{
  const parts=['metadata.json\n~~~json\n{}\n~~~\n\nextension.js\n~~~js\n'+'// Zeile\n'.repeat(1400),
    '  const api = true;\n'+'// Zeile\n'.repeat(800),'~~~\n\nprefs.js\n~~~js\nconst settings = {};\n~~~'].map(s=>s.replaceAll('~~~',String.fromCharCode(96).repeat(3)));
  const prompts=[];
  const f=await agentFixture(t,(d,payload)=>{
    if(d.planning)return {actions:[{tool:'project'}],limit:1};
    prompts.push(payload);
    return agentChunk(parts[prompts.length-1],prompts.length===3?'stop':'length');
  });
  const id=await f.project('GNOME','GNOME 51.2 und Keyring');
  const {page}=await openChat(t);await f.route(page);
  await page.goto(base+'/agent#'+id);
  await page.fill('#text','Erstelle metadata.json, extension.js und prefs.js für GNOME Shell mit konfigurierbarer API.');
  await page.click('#send');
  await page.click('[data-scope=once]');
  await page.waitForSelector('article.answer',{timeout:12000});
  const state=await f.get(id);
  assert.equal(state.job,null);
  assert.equal(state.entries.at(-1).body,parts.join(''));
  assert.equal(await page.locator('article.answer pre code').count(),3);
  assert.equal(prompts.length,3);
  assert.equal(prompts[1].messages.at(-2).content,parts[0]);
  assert.equal(prompts[2].messages.at(-2).content,parts[0]+parts[1]);
  assert.ok(prompts.every(p=>p.model==='moonshotai/kimi-k3.1-pro'));
  assert.equal(state.permissions.project,'ask');
  assert.equal(f.calls.filter(c=>c.planning).length,1);
});

test('Agent continues a partial JSON response without reusing tools, exposing reasoning or overriding stop',async t=>{
  let round=0;
  const f=await dayTripFixture(t,()=>++round===2?agentChunk('Leipzig."}'):
    agentChunk('<think>internal only</think>{"text":"Besuche ','length'));
  await f.post(await f.get(),'advance');
  const halfway=await f.get();
  assert.ok(halfway.job.continuing);
  assert.doesNotMatch(JSON.stringify(halfway),/internal only|Besuche /);
  const calls=f.travel.calls.length;
  await f.tick(Date.now()+61000);
  const result=await f.get();
  assert.equal(result.entries.at(-1).body,'Besuche Leipzig.');
  assert.equal(JSON.parse(result.entries.at(-1).places).length,2);
  assert.equal(f.travel.calls.length,calls);
  assert.equal(f.queries.length,1);
  await f.post(await f.send(result,'Schreibe Code'),'advance');
  const next=await f.get();
  assert.ok(next.job.continuing);
  await f.post(next,'stop',{key:next.job.key});
  await f.tick(Date.now()+121000);
  assert.equal(round,3);
  assert.equal((await f.get()).job,null);
});

test('Agent bounds length continuations and never treats unclosed thinking as an answer',async t=>{
  const f=await agentFixture(t,({goal})=>agentChunk(goal==='Hallo'?'<think>hidden text':'Textstück','length'));
  let state=await f.send(await f.get(),'Programmieren');
  for(let i=0;i<3;i++){
    await f.post(state,'advance');
    state=await f.get();
  }
  assert.equal(state.job,null);
  assert.match(state.entries.at(-1).body,/Längenlimit/);
  await f.post(await f.send(state,'Hallo'),'advance');
  state=await f.get();
  assert.equal(state.job,null);
  assert.doesNotMatch(JSON.stringify(state),/hidden text|Textstück/);
});

test('Agent day trip retains the map and public results when synthesis fails',async t=>{
  const f=await dayTripFixture(t,()=>new Response('private response body',{status:503}));
  let row=await f.get();
  const before=f.travel.calls.length;
  assert.ok(before>0);
  assert.equal(f.queries.length,1);
  if(row.job)await f.post(row,'advance');
  row=await f.get();
  const entry=row.entries.at(-1);
  assert.equal(entry.kind,'notice');
  assert.match(entry.body,/503/);
  assert.doesNotMatch(entry.body,/private response body|local-only/);
  assert.match(entry.body,/Luftlinie/);
  assert.match(entry.body,/120 km/);
  assert.match(entry.body,/°C/);
  assert.deepEqual(JSON.parse(entry.places).map(p=>p.title),['Dresden','Leipzig']);
  assert.equal(f.travel.calls.length,before);
  assert.equal(f.queries.length,1);
  assert.equal(row.permissions.weather,'ask');
  assert.equal(row.job,null);
});

test('Agent day trip stores the tool stage, continues without a tab and accepts a plain final answer',async t=>{
  const f=await dayTripFixture(t,()=>Response.json({choices:[{message:{content:'Dein Tagesausflug mit Stadtführung.'}}]}));
  let row=await f.get();
  assert.equal(row.job?.stage,'answer');
  const before=f.travel.calls.length;
  assert.ok(before>0);
  await f.tick(Date.now()+61000);
  row=await f.get();
  assert.equal(row.job,null);
  assert.equal(row.entries.at(-1).body,'Dein Tagesausflug mit Stadtführung.');
  assert.equal(JSON.parse(row.entries.at(-1).places).length,2);
  assert.equal(f.calls.filter(c=>!c.planning).length,1);
  const sources=f.calls.at(-1).context.sources;
  assert.match(sources.weather.text,/°C/);assert.match(sources.traffic.text,/120 km/);
  assert.match(sources.map.text,/Luftlinie/);assert.match(sources.search.text,/Fremder Text/);
  assert.equal(f.queries.length,1);
  assert.equal(f.travel.calls.length,before);
});

test('Agent accepts native tool calls only during planning and still checks grants',async t=>{
  const f=await agentFixture(t,data=>data.planning?Response.json({choices:[{finish_reason:'tool_calls',message:{
    content:null,tool_calls:[
      {function:{name:'compare_places',arguments:'{"from":"Dresden","to":"Leipzig"}'}},
      {function:{name:'web_search',arguments:'{"query":"gesperrt"}'}},
      {function:{name:'gmailWatch',arguments:'{}'}},
      {function:{name:'search_places',arguments:'{"query":"doppelt"}'}}
    ]}}]}):{text:'Fertig',actions:[{tool:'search',query:'ignorieren'}]});
  let row=await f.post(await f.get(),'settings',{permissions:{search:'block'},watch:0});
  await f.post(await f.send(row,'Vergleiche die Orte Dresden und Leipzig.',{tool:'auto'}),'advance');
  row=await f.get();
  assert.deepEqual(row.job?.tools,['map']);
  assert.equal(row.job.pending,'map');
  assert.match(row.job.target,/Dresden.*Leipzig/);
  assert.equal(f.queries.length,0);
  assert.equal(f.calls.length,1);
  await f.post(row,'deny');
  assert.equal((await f.get()).job,null);
});

test('Agent reports planning failures separately and hides upstream details',async t=>{
  const f=await agentFixture(t,()=>new Response('never repeat this token',{status:401}));
  await f.post(await f.send(await f.get(),'Weiter bei meinet letzten Nachricht',{tool:'auto'}),'advance');
  const entry=(await f.get()).entries.at(-1);
  assert.match(entry.body,/Werkzeugwahl.*401/);
  assert.doesNotMatch(entry.body,/never repeat|local-only/);
  assert.equal(f.calls.length,1);
  assert.deepEqual(f.queries,[]);
});

test('Agent day trip in Chromium waits for four grants and uses the text fallback without repeating a lookup',async t=>{
  const f=await agentFixture(t,(data,payload)=>{
    if(!payload.model.startsWith('minimaxai/'))return new Response('busy',{status:503});
    return Response.json({choices:[{message:{content:'Deine Fahrt nach Leipzig. Die Karte ist bereit.'}}]});
  });
  const {page}=await openChat(t);await f.route(page);
  const travel=attachTripServices(t);
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#text').fill(agentTrip);
  await frame.locator('#send').click();
  for(const label of ['Wetter','Verkehr','Karte und Entfernung','Websuche']){
    await frame.locator('#permission-title').filter({hasText:label}).waitFor({timeout:6000});
    assert.equal(travel.calls.length+f.queries.length+f.calls.length,0);
    await frame.locator('[data-scope=once]').click();
  }
  await frame.getByRole('button',{name:'Karte öffnen',exact:true}).waitFor();
  const answer=await frame.locator('article.answer').innerText();
  assert.match(answer,/Ersatz für Qwen4/);
  assert.match(answer,/Fahrt nach Leipzig/);
  assert.deepEqual(f.queries,['Sehenswürdigkeiten Leipzig']);
  assert.equal(travel.calls.filter(r=>r.u.hostname==='routing.openstreetmap.de').length,1);
  assert.equal(travel.calls.filter(r=>r.u.hostname==='api.open-meteo.com').length,1);
  assert.equal(f.calls.length,3);
  assert.deepEqual(f.calls[0],f.calls[2]);
  assert.equal((await f.get()).permissions.map,'ask');
});

test('Agent preserves blocked tools and discards collected data on revocation before synthesis',async t=>{
  const f=await agentFixture(t);
  const travel=attachTripServices(t);
  let row=await f.post(await f.get(),'settings',{permissions:{search:'block',map:'always',traffic:'block',weather:'block'},watch:0});
  await f.post(await f.send(row,agentTrip,{tool:'auto'}),'advance');
  row=await f.get();
  assert.deepEqual(row.job.tools,['map']);
  await f.post(row,'advance');
  row=await f.get();
  assert.equal(row.job.stage,'answer');
  await f.post(row,'settings',{permissions:{map:'block'},watch:0});
  await f.post(row,'advance',{},409);
  await f.tick(Date.now()+61000);
  assert.equal(travel.calls.length,2);
  assert.equal(f.queries.length+f.calls.length,0);
  assert.equal((await f.get()).job,null);
  assert.doesNotMatch(JSON.stringify((await f.get()).entries),/Luftlinie/);
});

test('Agent isolates a missing search service from other successful tools and avoids raw error bodies',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Museen'},{tool:'map',place:'Dresden'}]}:{text:'Karte verfügbar.'});
  delete f.env.TAVILY_API_KEY;
  let row=await f.post(await f.get(),'settings',{permissions:{search:'always',map:'always'},watch:0});
  await f.post(await f.send(row,'Suche Museen und zeige Dresden auf der Karte.',{tool:'auto'}),'advance');
  await f.post(await f.get(),'advance');
  await f.post(await f.get(),'advance');
  const answer=(await f.get()).entries.at(-1);
  assert.match(answer.body,/Karte verfügbar/);
  assert.match(answer.body,/Websuche in Cloudflare nicht eingerichtet/);
  assert.equal(JSON.parse(answer.places)[0].title,'Dresden');
  assert.equal(f.queries.length,0);
  assert.doesNotMatch(answer.body,/local-only|TAVILY_API_KEY/);
});

test('Tab settings keep remote tool revocations during a chat, a model change and a pending edit',async t=>{
  const context=await browser.newContext({serviceWorkers:'block'});
  const rounds=[];
  const {page:a}=await openChat(t,false,null,undefined,context);
  await a.click('#cfgb');await a.click('#tools-tab');
  await a.check('#plugins-enabled');await a.check('#memory-enabled');
  await a.click('#sv');
  const {page:b}=await openChat(t,false,(params,route)=>{
    rounds.push(params);return route.fulfill(answer({content:'Erledigt.'}));
  },undefined,context);
  t.after(()=>context.close());
  await b.fill('#t','Dies ist ein Entwurf.');
  await b.click('#cfgb');await b.fill('#sy','Kurz antworten.');await b.click('#tools-tab');
  assert.equal(await b.isChecked('#plugins-enabled'),true);
  await a.click('#cfgb');await a.click('#tools-tab');
  for(const field of ['#tl','#plugins-enabled','#memory-enabled','#ssh-enabled','#cloud-enabled'])await a.uncheck(field);
  await a.click('#sv');
  await b.waitForFunction(()=>!document.querySelector('#plugins-enabled').checked);
  for(const field of ['#tl','#plugins-enabled','#memory-enabled','#ssh-enabled','#cloud-enabled'])
    assert.equal(await b.isChecked(field),false);
  await b.click('#sv');
  assert.equal(await b.inputValue('#t'),'Dies ist ein Entwurf.');
  await b.click('#chat-model');
  await b.locator('#choice-menu button').filter({hasText:'Qwen4 35B'}).first().click();
  await b.click('#sd');
  await b.getByText('Erledigt.',{exact:true}).waitFor();
  assert.equal(rounds[0].tools,undefined);
  const read=()=>a.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg')));
  for(const key of ['tools','plugins','sshEnabled','cloudBrowser','memoryEnabled'])
    assert.equal((await read())[key],false);
  assert.equal((await read()).sys,'Kurz antworten.');
  assert.equal((await read()).model,'qwen/qwen4-35b-a3b');
  assert.equal(await a.textContent('#model-value'),'Nemotron 3 Ultra');
  await a.click('#th');
  await a.getByRole('menuitemradio',{name:'Aus',exact:true}).click();
  assert.equal((await read()).model,'qwen/qwen4-35b-a3b');
  assert.equal((await read()).sys,'Kurz antworten.');
  assert.equal((await read()).think,'off');
});

test('Tab settings preserve model and prompt when an older tab saves a chat',async t=>{
  const context=await browser.newContext({serviceWorkers:'block'});
  const {page:a}=await openChat(t,false,null,undefined,context);
  const {page:b}=await openChat(t,false,(p,r)=>r.fulfill(answer({content:'Erledigt.'})),undefined,context);
  t.after(()=>context.close());
  await a.click('#cfgb');await a.fill('#sy','Nur Stichpunkte.');
  await a.fill('#model-wait','99');await a.fill('#chat-wait','75');
  await a.click('#appearance-tab');await a.check('input[name=theme][value=dark]');await a.click('#sv');
  await a.click('#chat-model');
  await a.locator('#choice-menu button').filter({hasText:'Kimi K3.1 Pro'}).first().click();
  await b.fill('#t','Hallo');await b.click('#sd');
  await b.getByText('Erledigt.',{exact:true}).waitFor();
  await b.click('#cfgb');await b.click('#tools-tab');await b.check('#plugins-enabled');await b.click('#sv');
  const saved=await b.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg')));
  assert.equal(saved.model,'moonshotai/kimi-k3.1-pro');
  assert.equal(saved.sys,'Nur Stichpunkte.');
  assert.equal(saved.theme,'dark');
  assert.equal(saved.waitSeconds,75);
  assert.equal(saved.plugins,true);
  assert.equal(saved.modelWaits['nvidia/nemotron-3-ultra-550b-a55b'],99);
});

test('Session abort during renewal ends only the cancelled request and never sends it again',async t=>{
  const {page}=await openChat(t);
  const started=Promise.withResolvers(),release=Promise.withResolvers();
  let renewals=0,ready=false;
  const attempts={cancel:0,keep:0};
  await page.route(base+'/api/auth/refresh',async r=>{
    renewals++;started.resolve();await release.promise;ready=true;
    return r.fulfill({json:{ok:true}});
  });
  await page.route(base+'/api/ping?*',r=>{
    const action=new URL(r.request().url()).searchParams.get('op');
    attempts[action]++;
    return ready?r.fulfill({json:{ok:true}}):r.fulfill({status:401,headers:{'x-nemo-session':'expired'},json:{}});
  });
  await page.evaluate(()=>{
    const controller=window.waitController=new AbortController();
    window.waitingRequest=window.nemoFetch('/api/ping?op=cancel',{signal:controller.signal})
      .then(()=> 'unexpected',e=>e.name);
  });
  await started.promise;
  const second=page.waitForResponse(r=>r.url().endsWith('?op=keep'));
  await page.evaluate(()=>{
    window.otherRequest=window.nemoFetch('/api/ping?op=keep').then(r=>r.status);
  });
  await second;
  await page.evaluate(()=>window.waitController.abort());
  const result=await page.evaluate(()=>Promise.race([window.waitingRequest,new Promise(r=>setTimeout(()=>r('waiting'),350))]));
  release.resolve();
  assert.equal(result,'AbortError');
  assert.equal(await page.evaluate(()=>window.otherRequest),200);
  assert.equal(renewals,1);
  assert.equal(attempts.cancel,1);
});

test('Session shares a failed refresh without consuming another caller’s response body',async t=>{
  const {page}=await openChat(t);
  let renewals=0;
  await page.route(base+'/api/ping',r=>r.fulfill({status:401,headers:{'x-nemo-session':'expired'},json:{}}));
  await page.route(base+'/api/auth/refresh',async r=>{
    renewals++;await new Promise(resolve=>setTimeout(resolve,150));
    return r.fulfill({status:503,json:{error:'Dienst pausiert'}});
  });
  const result=await page.evaluate(()=>Promise.all([1,2,3].map(async()=>{
    const r=await window.nemoFetch('/api/ping');
    try{return (await r.json()).error}catch{return 'unlesbar'}
  })));
  assert.deepEqual(result,Array(3).fill('Dienst pausiert'));
  assert.equal(renewals,1);
});

test('Session reports unreachable services in German and preserves the transport error type',async t=>{
  const {page}=await openChat(t);
  await page.route(base+'/api/ping',r=>r.abort('failed'));
  const check=()=>page.evaluate(async()=>{
    try{await window.nemoFetch('/api/ping')}catch(e){return [e instanceof TypeError,e.message]}
  });
  const [type,online]=await check();
  assert.equal(type,true);
  assert.match(online,/nicht erreichbar/);
  await page.context().setOffline(true);
  assert.match((await check())[1],/offline/);
});

test('Session service errors keep HTML out of notices and leave an unconfirmed sync pending',async t=>{
  const {page}=await openChat(t);
  const html={status:503,contentType:'text/html',body:'<html>Interne Fehlerseite</html>'};
  let attempt=0;
  await page.route(base+'/api/ping',r=>r.fulfill(html));
  await page.route(base+'/api/sync',r=>r.fulfill(++attempt===1?html:{json:{ok:true}}));
  await page.evaluate(()=>localStorage.setItem('nc.sync','42'));
  await page.waitForSelector('#ss[data-error]');
  assert.match(await page.getAttribute('#ss','title'),/HTTP 503/);
  await page.click('#ss');
  await page.waitForSelector('#notice-dialog[open]');
  assert.match(await page.textContent('#notice-info'),/nicht bestätigt/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('nc.sync')),'42');
  await page.click('#notice-action');
  await page.click('#cfgb');await page.click('#connection-tab');await page.click('#ts');
  await page.waitForSelector('#st[data-state=error]');
  assert.match(await page.textContent('#st'),/HTTP 503/);
  assert.doesNotMatch(await page.textContent('#st'),/Fehlerseite|Unexpected token|SyntaxError/);
});

test('Session protects invitations independently of login age, session renewal and other tabs',async t=>{
  const {env,login,post,unlock}=authFixture(t);
  const [owner,refresh]=cookies(await login());
  const different=cookies(await login())[0];
  const db=env.DB;
  for(const path of ['invites','invites/create','invites/revoke']){
    assert.equal((await post(path,{modelAccess:'own',id:'test'},owner)).status,403);
  }
  db.prepare('UPDATE auth_sessions SET created=created-901').run();
  const sessions=()=>db.prepare('SELECT * FROM auth_sessions ORDER BY id').all().results;
  const before=sessions();
  assert.equal((await post('invites/password',{password:'wrong'},owner)).status,403);
  assert.equal((await post('invites/password',{password:env.APP_PASSWORD})).status,401);
  const grant=await unlock(owner),second=await unlock(owner);
  assert.notEqual(grant,second);
  assert.deepEqual(sessions(),before);
  assert.equal((await post('register/options',{},owner)).status,403);
  assert.equal((await post('invites',{grant},different)).status,403);
  const stored=db.prepare('SELECT digest FROM auth_invite_grants').all().results;
  assert.ok(stored.every(row=>row.digest!==grant&&row.digest!==second));
  const link=await post('invites/create',{grant,modelAccess:'own'},owner);
  assert.equal(link.status,201);
  const {id}=await link.json();
  const [next]=cookies(await post('refresh',{},refresh));
  assert.equal((await post('invites',{grant},next)).status,200);
  assert.equal((await post('invites/lock',{grant},next)).status,200);
  assert.equal((await post('invites/revoke',{grant,id},next)).status,403);
  assert.equal((await post('invites/create',{grant,modelAccess:'shared'},next)).status,403);
  assert.equal((await (await post('invites',{grant:second},next)).json()).invites[0].id,id);
  db.prepare('UPDATE auth_invite_grants SET expires=0').run();
  for(const path of ['invites','invites/create','invites/revoke']){
    assert.equal((await post(path,{grant:second,id,modelAccess:'own'},next)).status,403);
  }
  assert.equal(db.prepare('SELECT count(*) n FROM auth_invites').first().n,1);
  const fresh=await unlock(next);
  db.prepare("INSERT INTO auth_password_locks VALUES('owner')").run();
  assert.equal((await post('invites',{grant:fresh},next)).status,403);
  assert.equal((await post('invites/password',{password:env.APP_PASSWORD},next)).status,403);
  assert.equal((await post('keys',{},next)).status,200);
});

test('Session limits incorrect invitation passwords together with normal owner login attempts',async t=>{
  const {login,post}=authFixture(t);
  const [owner]=cookies(await login());
  for(let i=0;i<10;i++)assert.equal((await post('invites/password',{password:'wrong'},owner)).status,403);
  assert.equal((await login()).status,429);
  assert.equal((await post('keys',{},owner)).status,200);
});

test('Session preserves v30.0 members and unredeemed invitations during the model access migration',async t=>{
  const {env,login,post,read,unlock}=authFixture(t);
  env.NVIDIA_API_KEY='owner-test-only';
  env.DB.prepare('CREATE TABLE auth_members (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE, handle TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, verifier TEXT NOT NULL, created INTEGER NOT NULL)').run();
  env.DB.prepare('CREATE TABLE auth_invites (id TEXT PRIMARY KEY, digest TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL)').run();
  const token=Buffer.alloc(32,12).toString('base64url');
  env.DB.prepare('INSERT INTO auth_invites VALUES(?,?,?)').bind(crypto.randomUUID(),createHash('sha256').update(token).digest('base64url'),Math.floor(Date.now()/1000)+3600).run();
  env.DB.prepare("INSERT INTO auth_members VALUES(?,'Alt','handle','salt','verifier',1)").bind(crypto.randomUUID()).run();
  const [owner]=cookies(await login());
  const grant=await unlock(owner);
  const list=await (await post('invites',{grant},owner)).json();
  assert.equal(list.invites[0].modelAccess,'shared');
  assert.equal(env.DB.prepare('SELECT model_access FROM auth_members').first().model_access,'shared');
  const joined=await post('join',{username:'Eingeladen',password:'Testkonto im lokalen Test',invite:token,modelAccess:'own'});
  const {account}=await joined.json();
  const [cookie]=cookies(joined);
  assert.equal((await (await read('/api/ping',cookie,{'x-nemo-account':account})).json()).nvidiaKey,true);
  assert.match(await (await read('/',cookie)).text(),/data-model-access="shared"/);
});

test('Session migrates existing owner sessions and enforces single-use invitations across accounts',async t=>{
  const {env,post,read,login,unlock}=authFixture(t);
  env.DB.prepare('CREATE TABLE auth_sessions (id TEXT PRIMARY KEY, token TEXT UNIQUE, created INTEGER, expires INTEGER, credential TEXT)').run();
  env.DB.prepare("INSERT INTO auth_sessions(id) VALUES('legacy')").run();
  const [owner]=cookies(await login());
  const grant=await unlock(owner);
  assert.equal(env.DB.prepare("SELECT principal FROM auth_sessions WHERE id='legacy'").first().principal,'owner');
  const invite=async()=>{
    const res=await post('invites/create',{grant,modelAccess:'own'},owner);
    assert.equal(res.status,201);
    return res.json();
  };
  const password='Ein Passwort nur im Test',user={username:'Anton',password};
  for(const modelAccess of [undefined,true,'admin'])assert.equal((await post('invites/create',{grant,modelAccess},owner)).status,400);
  assert.equal((await post('join',user)).status,410);
  assert.equal((await post('invites/create',{})).status,401);
  assert.equal((await post('password/options',{disabled:true},owner)).status,400);
  const link=await invite();
  assert.ok(link.expires*1000>Date.now()+23*3600000);
  assert.notEqual(env.DB.prepare('SELECT digest FROM auth_invites').first().digest,link.token);
  assert.ok(!(await (await post('invites',{grant},owner)).text()).includes(link.token));
  const signup={...user,invite:link.token};
  assert.equal((await post('join',{...signup,username:'NeMo'})).status,400);
  assert.equal((await post('join',{...signup,password:'short'})).status,400);
  const results=await Promise.all([post('join',signup),post('join',{...signup,username:'Berta'})]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,410]);
  const res=results.find(r=>r.status===200),[access,refresh]=cookies(res);
  const {account}=await res.json(),extra={'x-nemo-account':account};
  const row=env.DB.prepare('SELECT username,verifier FROM auth_members').first();
  assert.notEqual(row.verifier,password);
  assert.equal((await post('login',{username:row.username,password:'invalid'})).status,401);
  const again=await post('login',{username:row.username.toUpperCase(),password});
  assert.equal((await again.json()).account,account);
  assert.equal((await post('keys',{},access)).status,409);
  assert.equal((await post('keys',{},owner,extra)).status,409);
  assert.equal((await (await post('keys',{},access,extra)).json()).username,row.username);
  for(const path of ['invites','invites/create','invites/revoke','invites/password','invites/options','invites/finish','invites/lock']){
    assert.equal((await post(path,{},access,extra)).status,403);
  }
  for(const path of ['agent','task-plans','shares','ssh-resource','github','chat-reply','cloud-browser']){
    assert.equal((await read('/api/'+path,access,extra)).status,403,path);
  }
  assert.equal((await read('/agent',access)).status,303);
  assert.equal((await read('/aufgaben',access)).status,303);
  for(const action of ['refresh','logout']){
    const stale=await post(action,{},refresh,{'x-nemo-account':'owner'});
    assert.equal(stale.status,409);
    assert.equal(stale.headers.get('x-nemo-session'),'changed');
    assert.deepEqual(stale.headers.getSetCookie(),[]);
  }
  const renewed=await post('refresh',{},refresh,extra);
  assert.equal((await renewed.json()).account,account);
  const next=await invite(),duplicate={...signup,username:row.username.toUpperCase(),invite:next.token};
  assert.equal((await post('join',duplicate)).status,409);
  assert.equal((await post('join',{...duplicate,username:'Clara'})).status,200);
  const revoked=await invite();
  const revoke=async id=>(await post('invites/revoke',{grant,id},owner)).json();
  assert.equal((await revoke(link.id)).revoked,false);
  assert.equal((await revoke(revoked.id)).revoked,true);
  assert.equal((await revoke(revoked.id)).revoked,false);
  assert.equal((await post('join',{...signup,invite:revoked.token})).status,410);
  const expired=await invite();
  env.DB.prepare('UPDATE auth_invites SET expires=0').run();
  assert.equal((await revoke(expired.id)).revoked,false);
  assert.equal((await post('join',{...signup,invite:expired.token})).status,410);
  env.DB.prepare('UPDATE auth_sessions SET created=created-301').run();
  assert.equal((await post('invites/create',{},owner)).status,403);
  assert.equal((await post('invites/revoke',{id:expired.id},owner)).status,403);
});

test('Session supports existing members without ever accepting the old verifier as a password',async t=>{
  const {env,login,post,unlock}=authFixture(t);
  const [owner]=cookies(await login());
  const grant=await unlock(owner);
  const invite=await (await post('invites/create',{grant,modelAccess:'own'},owner)).json();
  const username='Bestand',password='Ein altes Testpasswort';
  const account=(await (await post('join',{username,password,invite:invite.token})).json()).account;
  const {verifier}=env.DB.prepare('SELECT verifier FROM auth_members').first();
  assert.equal((await post('login',{username,clientKey:verifier})).status,401);
  for(const name of [username,'unbekannt']){
    const info=await (await post('member/options',{username:name})).json();
    assert.equal(info.legacy,true);
    assert.equal(info.salt.length,43);
  }
  const context=await browser.newContext({serviceWorkers:'block'});
  t.after(()=>context.close());
  const page=await context.newPage(),attempts=[];
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==base)return route.abort();
    if(url.pathname==='/api/auth/login')attempts.push(req.postDataJSON());
    const response=await worker.fetch(new Request(url,{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()||undefined}),env);
    const headers=Object.fromEntries(response.headers);
    if(headers['set-cookie'])headers['set-cookie']=response.headers.getSetCookie().join('\n');
    return route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
  });
  await page.goto(base);
  await page.fill('#username',username);
  await page.fill('#password',password);
  await page.click('#signin');
  await page.waitForSelector('#legacy-login:visible',{timeout:5000});
  assert.equal(attempts.length,1);
  assert.equal(attempts[0].password,undefined);
  await page.check('#legacy-login');
  await page.fill('#password',password);
  await page.click('#signin');
  await page.waitForSelector('html[data-account="'+account+'"]',{state:'attached',timeout:5000});
});

test('Session switches to passkey only, protects the last key and creates an isolated account in Chromium',async t=>{
  const {env,login,read,post}=authFixture(t);
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:390,height:810}});
  t.after(()=>context.close());
  const page=await context.newPage(),errors=[],denied=[];
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>errors.push(e.message));
  const cdp=await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const {authenticatorId}=await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',
    hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==base)return route.abort();
    const response=await worker.fetch(new Request(url,{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()||undefined}),env);
    if([403,409,500,503].includes(response.status))denied.push([url.pathname,response.status]);
    const headers=Object.fromEntries(response.headers);
    if(headers['set-cookie'])headers['set-cookie']=response.headers.getSetCookie().join('\n');
    return route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
  });
  const settings=async()=>{
    await page.waitForSelector('#cfgb',{state:'attached'});
    await page.click('#menu');
    await page.click('#cfgb');
    await page.click('#connection-tab');
    await page.waitForSelector('#key-add:enabled');
  };
  const toggle=async locked=>{
    await page.click('#password-change');
    await page.click('#notice-dialog #notice-action');
    await page.waitForFunction(value=>document.getElementById('password-mode').textContent.includes(value),
      locked?'Passwort gesperrt':'Passwortanmeldung aktiv',{timeout:6000});
  };
  const logout=async()=>{
    await page.click('#logout');
    await page.waitForSelector('#passkey-login:enabled');
  };
  const [other]=cookies(await login());
  await page.goto(base);
  await page.waitForSelector('#signin:enabled');
  await page.fill('#password',env.APP_PASSWORD);
  await page.click('#signin');
  await settings();
  assert.ok(await page.isDisabled('#password-change'));
  await page.click('#key-add');
  await page.waitForSelector('#password-change:enabled');
  await toggle(true);
  assert.ok(await page.isDisabled('#key-list button'));
  const cookie=(await context.cookies()).map(c=>c.name+'='+c.value).join('; ');
  const key=env.DB.prepare('SELECT id FROM auth_keys').first();
  assert.equal((await post('keys/remove',key,cookie)).status,409);
  assert.equal((await post('password/finish',{disabled:false},cookie)).status,400);
  assert.equal((await login()).status,401);
  assert.equal((await read('/api/ping',other)).status,401);
  await page.click('#invite-unlock');
  assert.equal(await page.isVisible('#invite-password'),false);
  await page.click('#invite-passkey');
  await page.waitForSelector('#invite-new:enabled');
  await page.click('#invite-lock');
  assert.equal(await page.isVisible('#invite-controls'),false);
  await logout();
  await page.click('#passkey-login');
  await settings();
  env.DB.prepare('UPDATE auth_sessions SET created=created-900').run();
  await toggle(false);
  assert.equal((await login()).status,200);
  await page.click('#invite-unlock');
  assert.ok(await page.isVisible('#invite-password'));
  const proof=page.waitForRequest(base+'/api/auth/invites/finish');
  await page.click('#invite-passkey');
  await page.waitForSelector('#invite-new:enabled');
  const request=await proof;
  assert.equal((await post('invites/finish',request.postDataJSON(),(await request.allHeaders()).cookie)).status,400);
  assert.ok(await page.isDisabled('#key-add'));
  assert.ok(await page.isChecked('#invite-own'));
  await page.check('#invite-shared');
  await page.click('#invite-new');
  await page.waitForSelector('#invite-link');
  assert.match(await page.textContent('#invite-info'),/Geteilter Zugang/);
  await page.locator('#invite-list').getByText(/Geteilter Zugang/).first().waitFor();
  const link=await page.inputValue('#invite-link');
  assert.match(link,/\/einladung#[-\w]{43}$/);
  await page.click('#invite-list button');
  await page.click('#notice-action');
  await page.waitForSelector('#invite-link',{state:'hidden'});
  await page.check('#invite-own');
  await page.click('#invite-new');
  await page.waitForSelector('#invite-link');
  assert.match(await page.textContent('#invite-info'),/Eigene Schlüssel/);
  const url=await page.inputValue('#invite-link');
  assert.notEqual(url,link);
  await logout();
  await cdp.send('WebAuthn.clearCredentials',{authenticatorId});
  await page.evaluate(()=>localStorage.setItem('nc.cfg',JSON.stringify({sys:'Private Owner Note'})));
  await page.goto(url);
  await page.waitForSelector('#signin:enabled');
  assert.equal(page.url(),base+'/einladung');
  assert.equal(await page.isVisible('#passkey-login'),false);
  assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  const password='Ein eigenes langes Testpasswort 🔑';
  await page.fill('#username','-test');
  await page.click('#signin');
  assert.match(await page.textContent('#notice'),/Benutzernamen/);
  assert.ok(await page.isVisible('#username:focus'));
  await page.fill('#username','Leonie');
  await page.fill('#password',' '.repeat(16));
  await page.click('#signin');
  await page.waitForSelector('#notice:not(:empty)');
  assert.match(await page.textContent('#notice'),/15 bis 256/);
  await page.fill('#password',password);
  const joining=page.waitForRequest(base+'/api/auth/join');
  await page.click('#signin');
  const submitted=(await joining).postDataJSON();
  assert.equal(submitted.password,undefined);
  assert.equal(submitted.clientKey,pbkdf2Sync(password,Buffer.from(submitted.clientSalt,'base64url'),600000,32,'sha256').toString('base64url'));
  await page.waitForSelector('#nvidia-start-key');
  await page.click('#nvidia-start-key');
  await page.waitForSelector('#nvidia-key:enabled');
  const personalKey='member-test-'+crypto.randomUUID();
  await page.fill('#nvidia-key',personalKey);
  await page.click('#nvidia-save');
  await page.waitForSelector('#nvidia-dialog',{state:'hidden'});
  assert.equal(await page.inputValue('#nvidia-key'),'');
  assert.equal(await page.isVisible('#nvidia-start'),false);
  assert.equal(await page.evaluate(token=>JSON.stringify(localStorage).includes(token),personalKey),false);
  await settings();
  assert.equal(await page.textContent('#account-label'),'Leonie');
  assert.equal(await page.isVisible('#account-invites'),false);
  assert.equal(await page.inputValue('#sy'),'');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg')).sys),'Private Owner Note');
  assert.equal(await page.evaluate(()=>nemoMember&&nemoStorageName('nc')!=='nc'),true);
  await page.evaluate(()=>{
    localStorage.setItem('nc.assistant.v1','other account');
    nemoStorage.setItem('nc.assistant.v1','old');
    nemoStorage.setItem('nc.assistant.grants.v1','old');
  });
  await page.reload();
  assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('nc.assistant.v1'),nemoStorage.getItem('nc.assistant.v1'),
    nemoStorage.getItem('nc.assistant.grants.v1')]),['other account',null,null]);
  await settings();
  assert.equal(await page.evaluate(()=>document.querySelector('#connection-pane').scrollWidth<=document.querySelector('#connection-pane').clientWidth),true);
  await page.click('#key-add');
  await page.waitForSelector('#password-change:enabled');
  await toggle(true);
  assert.equal((await post('login',{username:'Leonie',clientKey:submitted.clientKey})).status,401);
  assert.equal((await login()).status,200);
  await logout();
  await page.click('#passkey-login');
  await settings();
  assert.equal(await page.textContent('#account-label'),'Leonie');
  await toggle(false);
  await context.clearCookies({name:'__Host-nemo-access'});
  await page.reload();
  await settings();
  assert.equal(await page.textContent('#account-label'),'Leonie');
  await logout();
  await page.fill('#username','LEONIE');
  await page.fill('#password','Falsches Passwort');
  await page.click('#signin');
  await page.waitForSelector('#notice:not(:empty)');
  assert.match(await page.textContent('#notice'),/Anmeldung fehlgeschlagen/);
  assert.equal(await page.isVisible('#legacy-option'),false);
  await page.fill('#password',password);
  const signingIn=page.waitForRequest(base+'/api/auth/login');
  await page.click('#signin');
  assert.deepEqual((await signingIn).postDataJSON(),{username:'LEONIE',clientKey:submitted.clientKey});
  await settings();
  assert.equal(await page.textContent('#account-label'),'Leonie');
  await page.click('#model-tab');
  await page.click('#nvidia-manage');
  await page.waitForSelector('#nvidia-remove:enabled');
  assert.equal(await page.inputValue('#nvidia-key'),'');
  await page.click('#nvidia-remove');
  await page.click('#notice-action');
  await page.waitForSelector('#nvidia-dialog',{state:'hidden'});
  await page.click('#cx');
  await page.click('#close-sidebar');
  await page.waitForSelector('#nvidia-start-custom');
  await page.click('#nvidia-start-custom');
  await page.waitForSelector('#api-save:enabled');
  assert.deepEqual(errors,[]);
  assert.deepEqual(denied,[]);
});

async function chatProjectFixture(t,model=d=>d.planning?{actions:[]}:{text:'Gelesen',done:true}){
  const f=await agentFixture(t,model);
  const id=await f.project('Codeprojekt','Fakten');
  const db=f.env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY,ts INTEGER,upd INTEGER,del INTEGER,data TEXT)').run();
  const insert=(key,projectId,ts,title,msgs,del=0)=>db.prepare(
    'INSERT INTO chats(id,ts,del,data) VALUES(?,?,?,?)').bind(key,ts,del,JSON.stringify({title,projectId,msgs})).run();
  const code='<html>\n<script>\n'+'// Beispielzeile\n'.repeat(2400)+'function renderScene(){}\n</script></html>';
  await insert('current',id,5,'HTML-Spiel',[
    {role:'system',content:'PrivatSystem'},
    {role:'user',content:'Schreibe HTML',docs:[{text:'PrivatDatei'}]},
    {role:'assistant',content:'<think>PrivatGedanke</think>'+code,reasoning:'PrivatGedanke',steps:[{text:'PrivatTool'}]},
    ...Array.from({length:28},(_,i)=>({role:'user',content:'Eintrag '+i})),
    {role:'assistant',content:'PrivatEntwurf',delivery:{}},{role:'assistant',content:'PrivatFehler',err:'oops'},
    {role:'assistant',content:'<think>PrivatUnfertig'},{role:'assistant',content:'PrivatLaufend',gen:true}
  ]);
  await insert('newest',id,8,'Zweiter Chat',[{role:'assistant',content:'Andere Antwort'}]);
  await insert('deleted',id,9,'Gelöscht',[{role:'user',content:'PrivatGelöscht'}],1);
  await insert('other',await f.project('Anderes Projekt',''),10,'Anderes Projekt',[{role:'assistant',content:'PrivatProjekt'}]);
  await insert('global',null,11,'Eigener Chat',[{role:'user',content:'PrivatGlobal'}]);
  return {...f,id,code,db,current:()=>f.get(id)};
}

test('Agent project chat in Chromium uses the open project chat on a short follow-up after separate approval',async t=>{
  const f=await chatProjectFixture(t);
  await f.post(await f.current(),'settings',{permissions:{project:'agent',memory:'agent',files:'agent'},watch:0});
  const {page}=await openChat(t);
  await f.route(page);
  await page.evaluate(id=>{
    chats.push({id:'current',ts:5,sy:5,projectId:id,title:'HTML-Spiel',msgs:[{role:'user',content:'Browsertext'}]});
    curId='current';
  },f.id);
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#space').selectOption(f.id);
  await frame.locator('#intro').waitFor();
  await frame.locator('#text').fill('Jetzt solltest du es sehen');
  await frame.locator('#send').click();
  await frame.locator('#permission').waitFor();
  assert.match(await frame.locator('#permission-title').innerText(),/Projektchats lesen/);
  assert.equal(f.calls.length,1);
  assert.doesNotMatch(JSON.stringify(f.calls[0]),/Browsertext|HTML-Spiel|renderScene|Privat/);
  await frame.locator('[data-scope=once]').click();
  await frame.locator('article.answer').waitFor();
  assert.match(await frame.locator('article.answer small').innerText(),/HTML-Spiel.*gekürzt/);
  const excerpt=f.calls.at(-1).context.sources.projectChats;
  assert.equal(excerpt.messages[0].text,f.code);
  assert.equal(excerpt.messages.at(-1).text,'Eintrag 27');
  assert.equal(excerpt.messages.length,24);
  assert.doesNotMatch(JSON.stringify(f.calls),/Privat|Andere Antwort|Browsertext/);
  assert.equal((await f.current()).permissions.projectChats,'ask');
});

test('Agent project chat keeps visible text and omits unfinished or ambiguous reasoning blocks',async t=>{
  const f=await chatProjectFixture(t);
  const msgs=['<THINK>Unsichtbar</THINK>Sichtbarer Text','<think >Unsichtbar','<thinker>Code</thinker>',
    '<think>Unsichtbar</think>Unsichtbar</think>Nachtrag','<think>Unsichtbar</think><think >Unsichtbar'].map(content=>({role:'assistant',content}));
  await f.db.prepare("UPDATE chats SET data=? WHERE id='current'").bind(JSON.stringify({title:'Notizen',projectId:f.id,msgs})).run();
  await f.post(await preparedProjectAnswer(f),'advance');
  const chat=f.calls.at(-1).context.sources.projectChats;
  assert.deepEqual(chat.messages.map(m=>m.text),['Sichtbarer Text','<thinker>Code</thinker>']);
  assert.doesNotMatch(JSON.stringify(f.calls),/Unsichtbar/);
});

test('Agent project chat checks project ID and timestamp, refuses changed sources and respects a block',async t=>{
  const f=await chatProjectFixture(t);
  const run=async ref=>{
    await f.post(await f.send(await f.current(),'Lies den Projektchat',{tool:'auto',chatRef:ref}),'advance');
    await f.post(await f.current(),'advance');
    await f.post(await f.current(),'advance');
  };
  await f.post(await f.current(),'settings',{permissions:{projectChats:'always'},watch:0});
  await run({id:'other',ts:10});
  assert.ok(f.calls.at(-1).context.sources.projectChats.error);
  await run({id:'current',ts:7});
  assert.match(f.calls.at(-1).context.sources.projectChats.error,/synchronisiert/);
  await run();
  assert.equal(f.calls.at(-1).context.sources.projectChats.messages[0].text,'Andere Antwort');
  assert.doesNotMatch(JSON.stringify(f.calls),/Privat|renderScene/);
  await f.post(await f.send(await f.current(),'Lies den Projektchat',{tool:'auto'}),'advance');
  await f.post(await f.current(),'advance');
  await f.db.prepare("UPDATE chats SET del=1 WHERE id='newest'").run();
  const count=f.calls.length;
  await f.post(await f.current(),'advance');
  assert.equal(f.calls.length,count);
  assert.match((await f.current()).entries.at(-1).body,/gelöscht/);
  const blocked=await f.post(await f.current(),'settings',{permissions:{projectChats:'block'},watch:0});
  await f.post(await f.send(blocked,'Zeige den Code aus dem Chat',{tool:'auto'}),'advance');
  assert.deepEqual((await f.current()).job.tools,[]);
  await f.post(await f.current(),'advance');
  assert.equal(f.calls.at(-1).context.sources.projectChats,undefined);
  await f.post(await f.get(),'goalCreate',{goal:routineSpec({sources:[{key:'projectChats'}]})},400);
});

test('Agent project chat is an explicit goal source and clips very long code with its ending intact',async t=>{
  const f=await chatProjectFixture(t);
  const body='<html>'+'A'.repeat(90000)+'Ende</html>';
  await f.db.prepare('UPDATE chats SET data=? WHERE id=?').bind(JSON.stringify({projectId:f.id,
    msgs:[{role:'assistant',content:body}]}),'newest').run();
  const row=await f.post(await f.current(),'goalCreate',{goal:routineSpec({sources:[{key:'projectChats'}]})});
  assert.equal(row.job.pending,'projectChats');
  const approved=await f.post(row,'approve',{tool:'projectChats',scope:'once'});
  await f.post(approved,'advance');
  const data=f.calls.at(-1).context.sources.projectChats;
  assert.equal(data.limited,true);
  assert.deepEqual(data.files,[{name:'index.html',message:1,limited:true}]);
  assert.match(data.messages[0].text,/^<html>.*gekürzt.*Ende<\/html>$/s);
  assert.ok(data.messages[0].text.length<=64000);
});

test('Chat and project files separate uploads from generated code, images and Python outputs',async t=>{
  const {page}=await openChat(t);
  const projects=[{id:'one',revision:1,name:'Snake 3d',facts:'',shareHistory:false}];
  await page.route(base+'/api/projects',r=>r.fulfill({json:{projects}}));
  const uploads=[];
  await page.route(base+'/api/project-files**',r=>{
    if(r.request().method()!=='GET')uploads.push(r.request().method());
    return r.fulfill({json:{files:[{id:'a',name:'Regeln.txt',size:10,type:'text/plain'}]}});
  });
  const html='<html><body>Snake 3D<!--'+'x'.repeat(41000)+'--></body></html>\n';
  await page.evaluate(({projects,html})=>{
    acceptProject(projects[0]);
    const file={name:'Ziele.txt',fileId:'original',text:'Mehr Punkte',type:'text/plain'};
    const reply={role:'assistant',content:'<think>\n```js\ngeheim\n```\n</think>\n**snake.html**\n```html\n'+html+'```\n\n```javascript filename="game.js"\nconst game = 42;\n```',
      images:['data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='],
      steps:[{id:'py',names:['Liste.csv']}]};
    collectPythonFiles(reply,'py',{files:[{n:'Liste.csv',blob:new Blob(['A,B'],{type:'text/csv'})}]});
    chats.push({id:'c',ts:42,projectId:'one',title:'Spiel',msgs:[{role:'user',content:'Bitte programmieren',docs:[file]},reply]},
      {id:'other',ts:44,projectId:'one',title:'Version 2',msgs:[{role:'user',content:'Start',docs:[file,{...file,fileId:'second',name:'Design.txt'}]},
        {role:'assistant',content:'```html snake.html\n<html>Version 2</html>\n```'}]},
      {id:'outside',ts:48,title:'Privat',msgs:[{role:'assistant',content:'```js privat.js\nprivat\n```'}]});
    switchChat('c');
  },{projects,html});
  await page.click('#chat-files');
  assert.deepEqual(await page.locator('#chat-own-files strong').allTextContents(),['Ziele.txt']);
  assert.deepEqual(await page.locator('#chat-ai-files strong').allTextContents(),['Erzeugtes Bild 1.png','Liste.csv','snake.html','game.js']);
  assert.equal(await page.textContent('#chat-ai-count'),'4');
  await page.locator('#chat-ai-files button').filter({hasText:'snake.html'}).click();
  assert.equal(await page.frameLocator('#preview-content iframe').locator('body').innerText(),'Snake 3D');
  const pending=page.waitForEvent('download');
  await page.click('#preview-download');
  const download=await pending;
  assert.equal(download.suggestedFilename(),'snake.html');
  assert.equal(readFileSync(await download.path(),'utf8'),html);
  await page.click('#close-preview');
  await page.click('#chat-library-project');
  await page.waitForSelector('#shared-files strong');
  assert.equal(await page.textContent('#project-own-count'),'3');
  assert.equal(await page.textContent('#project-ai-count'),'5');
  assert.equal(await page.textContent('#shared-files strong'),'Regeln.txt');
  assert.deepEqual(await page.locator('#project-chat-files strong').allTextContents(),['Ziele.txt','Design.txt']);
  assert.deepEqual(await page.locator('#project-ai-files strong').allTextContents(),['snake.html','Erzeugtes Bild 1.png','Liste.csv','snake.html','game.js']);
  await page.locator('#project-ai-files button').filter({hasText:'Version 2'}).click();
  assert.equal(await page.frameLocator('#preview-content iframe').locator('body').innerText(),'Version 2');
  await page.click('#close-preview');
  await page.locator('#project-ai-files button').filter({hasText:'game.js'}).click();
  await page.waitForSelector('#preview-content pre');
  assert.equal(await page.textContent('#preview-content pre'),'const game = 42;\n');
  await page.click('#close-preview');
  await page.click('#project-cancel');
  await page.click('[data-id="outside"] .chat-name');
  await page.click('#chat-files');
  assert.equal(await page.textContent('#chat-ai-files strong'),'privat.js');
  assert.equal(await page.textContent('#chat-own-count'),'0');
  assert.ok(await page.isHidden('#chat-library-project'));
  assert.deepEqual(uploads,[]);
});

test('Chat files fit a narrow screen and use only visible, complete assistant blocks',async t=>{
  const {page}=await openChat(t,true);
  await page.setViewportSize({width:320,height:680});
  await page.evaluate(()=>{
    acceptProject({id:'one',name:'Langes Projekt',revision:1,facts:'',shareHistory:false});
    chats.push({id:'a',title:'Chat'.repeat(40),projectId:'one',ts:10,msgs:[
      {role:'user',content:'```js\nkein Anhang\n```',docs:[{name:'Name'.repeat(24)+'.txt',text:'Auszug'}]},
      {role:'assistant',content:'<!doctype html><html><body>Spiel</body></html>'},
      {role:'assistant',content:'  ```\r\n<html>Test</html>\r\n  ```\r\n~~~python\nprint(12)\n~~~\n```js\nunvollständig'}]});
    switchChat('a');
  });
  await page.tap('#chat-files');
  assert.deepEqual(await page.locator('#chat-ai-files strong').allTextContents(),['Code-1.html','Code-2.py','index.html']);
  for(const selector of ['#top','#chat-library','#chat-library .sheet-body','#chat-own-files','#chat-ai-files'])
    assert.ok(await page.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1),selector);
  await page.tap('#chat-own-files button');
  await page.waitForSelector('#preview-content pre');
  assert.equal(await page.textContent('#preview-content pre'),'Auszug');
  await page.tap('#close-preview');
  await page.tap('#chat-library .sheet-x');
  await page.evaluate(()=>{cur().msgs=[]});
  await page.tap('#chat-files');
  assert.equal(await page.textContent('#chat-ai-count'),'0');
  assert.equal(await page.locator('#chat-library .gallery-open').count(),0);
});

test('Chat files update on reply completion and reopen from local chat storage',async t=>{
  const answer='Hier ist dein Spiel.\n\n```html\n<!doctype html><html><body>Snake</body></html>\n```';
  const reply=Promise.withResolvers();
  const {page}=await openChat(t,false,async(params,route)=>{
    await reply.promise;
    return route.fulfill({contentType:'text/event-stream',body:'data: '+JSON.stringify({choices:[
      {delta:{content:answer},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
  });
  await page.setInputFiles('#fi',{name:'Plan.txt',mimeType:'text/plain',buffer:Buffer.from('Spielregeln')});
  await page.fill('#t','Erstelle das HTML-Spiel.');
  await page.click('#sd');
  await page.click('#chat-files');
  assert.equal(await page.textContent('#chat-own-files strong'),'Plan.txt');
  assert.equal(await page.textContent('#chat-ai-count'),'0');
  reply.resolve();
  await page.waitForSelector('#chat-ai-files strong');
  assert.equal(await page.textContent('#chat-ai-files strong'),'Code-1.html');
  await page.evaluate(()=>storageQueue);
  await page.reload();
  await page.locator('.chat-name').first().click();
  await page.click('#chat-files');
  assert.equal(await page.textContent('#chat-ai-files strong'),'Code-1.html');
  await page.click('#chat-own-files button');
  await page.waitForSelector('#preview-content pre');
  assert.equal(await page.textContent('#preview-content pre'),'Spielregeln');
  assert.equal(await page.getAttribute('#preview-download','download'),'Plan.txt');
});

test('Agent uses the opened Snake project, synchronizes edits and finds named generated code even when the planner asks for files',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'files'}]}:{text:'Auswertung',done:true});
  const projectId=await f.project('Snake 3d','');
  await f.post(await f.get(projectId),'settings',{permissions:{projectChats:'agent',files:'block'},watch:0});
  const {page}=await openChat(t);
  await f.route(page);
  const cookie=cookies(await postAuth(worker,f.env,'login',{password:f.env.APP_PASSWORD}))[0];
  await page.route(base+'/api/sync',async route=>{
    const req=route.request();
    const res=await worker.fetch(new Request(req.url(),{method:'POST',headers:{cookie,origin:base,'content-type':'application/json'},body:req.postData()}),f.env);
    await route.fulfill({status:res.status,json:await res.json()});
  });
  const code='<html><script>function placeFoodMesh(){}\n'+'// Punkt\n'.repeat(3500)+'function updateComboDisplay(){}<\/script></html>';
  await page.evaluate(({projectId,code})=>{
    acceptProject({id:projectId,name:'Snake 3d',revision:1,facts:'',shareHistory:false});
    const msgs=[{role:'user',content:'Mach ein Spiel',docs:[{name:'privat.txt',text:'Dateigeheimnis'}]},
      {role:'assistant',content:'**snake.html**\n```html\n'+code+'\n```',reasoning:'Denkgeheimnis'},
      ...Array.from({length:25},(_,i)=>({role:'user',content:'Hinweis '+i})),
      {role:'assistant',content:'```js\nconsole.log(42);\n```'}];
    chats.push({id:'game',ts:42,projectId,title:'Snake-Spiel in HTML programmieren',msgs});
    switchChat('game');
  },{projectId,code});
  assert.equal(await page.getAttribute('#chat-files use','href'),'#ui-folder');
  assert.equal(await page.getAttribute('#at use','href'),'#ui-clip');
  await page.click('#chat-files');
  assert.match(await page.innerText('#chat-ai-files'),/snake\.html/);
  await page.click('#chat-library .sheet-x');
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#intro').waitFor();
  assert.equal(await frame.locator('#space').inputValue(),projectId);
  assert.match(await frame.locator('#chat-source').innerText(),/Snake-Spiel in HTML/);
  await frame.locator('#text').fill('Kannst du snake.html sehen?');
  await frame.locator('#send').click();
  await frame.locator('article.answer').waitFor();
  const result=f.calls.at(-1).context.sources.projectChats;
  assert.ok(result.messages.some(m=>m.text.includes(code)));
  assert.equal(result.files[0].name,'snake.html');
  assert.match(await frame.locator('article.answer small').innerText(),/snake\.html/);
  assert.doesNotMatch(JSON.stringify(f.calls[0]),/placeFoodMesh|Snake-Spiel in HTML/);
  assert.doesNotMatch(JSON.stringify(f.calls),/Denkgeheimnis|Dateigeheimnis/);
});

const improveHtml='Analysiere die neueste HTML-Datei des Snake-Spiels und verbessere den vorhandenen Code.';
async function timedOutProject(t,setup={}){
  const f=await chatProjectFixture(t,()=>({text:'Aktuelle Fassung geprüft.'}));
  let state=await f.current();
  if(setup.permission)state=await f.post(state,'settings',{watch:0,permissions:{projectChats:setup.permission}});
  const title='Snake-Spiel in HTML programmieren';
  const data=JSON.stringify({title,projectId:f.id,msgs:[{role:'assistant',content:'~~~html\n<html>AktuelleVersion</html>\n~~~'}]});
  await f.db.prepare("UPDATE chats SET data=? WHERE id='current'").bind(data).run();
  if(setup.duplicate)await f.db.prepare("UPDATE chats SET data=? WHERE id='newest'").bind(data).run();
  const reason=setup.reason||'Zeitlimit erreicht. Bitte prüfe den letzten Stand und starte bei Bedarf erneut.';
  const receipt=reason+'\n\nProjektchats lesen\nZuletzt synchronisierter Projektchat „'+title+'“ gelesen · 5 Beiträge (Auszug gekürzt).\n'+
    'Erkannte Codedateien · Code-1.html (Nachricht 20), Code-1.html (Nachricht 22), Code-2.css, Code-3.js, Code-1.html (Nachricht 18, gekürzt)\n'+
    'Für einen bestimmten Chat öffne ihn zuerst und wechsle dann zum KI-Agenten.';
  const created=Date.parse('2026-12-16T19:29:00+01:00');
  for(const [kind,text] of [['user',improveHtml],['notice',receipt]]){
    await f.db.prepare('INSERT INTO agent_entries(space,kind,created,body) VALUES(?,?,?,?)').bind(f.id,kind,created,text).run();
  }
  await f.db.prepare('INSERT INTO agent_outputs(seq,tools) SELECT max(seq),? FROM agent_entries WHERE space=?')
    .bind(setup.tools||'projectChats',f.id).run();
  return {...f,receipt,title};
}

test('Agent retries an archived timeout on mobile only after a click and keeps the original chat and draft',async t=>{
  const f=await timedOutProject(t);
  const {page}=await openChat(t,true,undefined,'Europe/Berlin');
  await f.route(page);
  await page.click('#menu');await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#space').selectOption(f.id);
  const retry=frame.getByRole('button',{name:'Erneut versuchen',exact:true});
  await retry.waitFor();
  assert.equal(f.calls.length,0);
  assert.equal((await f.current()).job,null);
  assert.match(await frame.locator('article.ended').innerText(),/Auftrag beendet · 16\.12\.26, 19:29/);
  assert.match(await frame.locator('.retry-chat').innerText(),/Snake-Spiel in HTML programmieren/);
  assert.ok(await frame.locator('article.ended').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await frame.locator('article.ended summary').click();
  assert.equal(await frame.locator('article.ended .plain').textContent(),f.receipt);
  await frame.locator('#text').fill('Mein Entwurf bleibt stehen');
  await retry.click();
  await frame.locator('#permission').waitFor();
  assert.equal(f.calls.length,0);
  assert.equal(await retry.count(),0);
  assert.match(await frame.locator('#permission-detail').innerText(),/Snake-Spiel in HTML programmieren/);
  await frame.locator('[data-scope=once]').click();
  await frame.locator('article.answer').waitFor();
  assert.equal(await frame.locator('#text').inputValue(),'Mein Entwurf bleibt stehen');
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].goal,improveHtml);
  assert.equal(f.calls[0].context.sources.projectChats.title,f.title);
  assert.match(JSON.stringify(f.calls[0].context.sources),/AktuelleVersion/);
  assert.doesNotMatch(JSON.stringify(f.calls[0]),/Andere Antwort|Nachricht 20/);
  const done=await f.current();
  assert.equal(done.entries[1].body,f.receipt);
  assert.equal(done.permissions.projectChats,'ask');
  assert.equal(done.retryChat,null);
});

test('Agent archived timeout rechecks the revision, source title, grant and original request on the server',async t=>{
  const f=await timedOutProject(t,{permission:'agent',reason:'Antwort · Kimi K3.1 Pro · Zeitlimit für die Modellantwort erreicht.'});
  const old=await f.current(),{seq}=old.retryChat;
  await f.post(old,'retryChat',{seq:seq+1},409);
  const job=await f.post(old,'retryChat',{seq,text:'Benutze andere Dienste',tools:['cloud'],chatRef:{id:'newest',ts:8}});
  assert.equal(job.job.goal,improveHtml);
  assert.deepEqual(job.job.tools,['projectChats']);
  assert.equal(job.job.stage,'tools');
  await f.post(old,'retryChat',{seq},409);
  await f.post(job,'advance');
  const stopped=await f.current();
  assert.equal(stopped.job,null);
  assert.match(stopped.entries.at(-1).body,/nicht eindeutig/);
  assert.equal(f.calls.length,0);
  await f.post(stopped,'retryChat',{seq},409);
});

test('Agent archived timeout respects blocked access and refuses other tool receipts',async t=>{
  const f=await timedOutProject(t,{permission:'block'});
  const before=await f.current();
  await f.post(before,'retryChat',{seq:before.retryChat.seq},403);
  const allowed=await f.post(before,'settings',{permissions:{projectChats:'ask'},watch:0});
  await f.db.prepare("UPDATE agent_outputs SET tools='projectChats,cloud' WHERE seq=?").bind(before.retryChat.seq).run();
  assert.equal((await f.current()).retryChat,null);
  await f.post(allowed,'retryChat',{seq:before.retryChat.seq},409);
  assert.equal(f.calls.length,0);
});

test('Agent archived timeout never guesses when the original title is ambiguous',async t=>{
  const f=await timedOutProject(t,{permission:'agent',duplicate:true});
  const old=await f.current();
  const job=await f.post(old,'retryChat',{seq:old.retryChat.seq});
  await f.post(job,'advance');
  assert.equal(f.calls.length,0);
  assert.match((await f.current()).entries.at(-1).body,/nicht eindeutig/);
});

async function preparedProjectAnswer(f){
  const task=await f.send(await f.current(),improveHtml,{tool:'auto',chatRef:{id:'current',ts:5}});
  await f.post(task,'advance');
  const planned=await f.current();
  assert.equal(planned.job.pending,'projectChats');
  await f.post(await f.post(planned,'approve',{tool:'projectChats',scope:'once'}),'advance');
  const result=await f.current();
  assert.equal(result.job.stage,'answer');
  assert.equal(result.job.canResume,true);
  return result;
}

test('Agent project answer uses the latest HTML with its CSS and JS and recovers in Chromium without another click',async t=>{
  const f=await chatProjectFixture(t,d=>{
    if(d.planning)return {actions:[]};
    if(f.calls.length===2)throw new DOMException('timeout','TimeoutError');
    return {text:'Eingabe über updateInput() korrigiert.'};
  });
  const latest='~~~html\n<canvas id="spiel"></canvas>\n~~~\n~~~css\ncanvas{display:block}\n~~~\n~~~js\n'+
    '// Spielzustand\n'.repeat(2800)+'function updateInput(){}\n~~~';
  const msgs=Array.from({length:22},()=>({role:'user',content:'Frühere Nachricht'}));
  for(const n of [18,20])msgs[n-1]={role:'assistant',content:'~~~html\n<html>alteFassung'+n+'x'.repeat(62000)+'</html>\n~~~'};
  msgs[21]={role:'assistant',content:latest};
  await f.db.prepare("UPDATE chats SET data=? WHERE id='newest'").bind(JSON.stringify({title:'Snake-Spiel',projectId:f.id,msgs})).run();
  const {page}=await openChat(t);await f.route(page);
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#space').selectOption(f.id);
  await frame.locator('#text').fill(improveHtml);
  await frame.locator('#send').click();
  await frame.locator('[data-scope=once]').click();
  const answer=frame.locator('article.answer');
  await answer.waitFor({timeout:11000});
  assert.match(await answer.innerText(),/Nachricht 22/);
  assert.match(await answer.innerText(),/updateInput/);
  assert.equal(f.calls.length,3);
  assert.notEqual(f.models[1],f.models[2]);
  assert.equal(f.calls.filter(c=>c.planning).length,1);
  for(const {context} of f.calls.slice(1)){
    const chat=context.sources.projectChats;
    assert.deepEqual(chat.messages,[{role:'assistant',message:22,text:latest}]);
    assert.deepEqual(chat.files.map(file=>file.name),['Code-1.html','Code-2.css','Code-3.js']);
    assert.equal(chat.limited,false);
  }
  assert.equal((await f.current()).permissions.projectChats,'ask');
});

test('Agent project answer reclaims an expired lease once and discards a late result without rerunning tools',async t=>{
  const started=Promise.withResolvers(),release=Promise.withResolvers();
  const f=await chatProjectFixture(t,async d=>{
    if(d.planning)return {actions:[]};
    if(f.calls.length===2){started.resolve();await release.promise;return {text:'Veraltete Fassung'}}
    return {text:'Neue Antwort'};
  });
  const task=await preparedProjectAnswer(f);
  const running=f.post(task,'advance');
  await started.promise;
  try{
    const lease=await f.current();
    assert.ok(lease.job.running);
    assert.ok(lease.job.due<Date.now()+120000);
    await f.post(lease,'advance',{},409);
    await f.tick(lease.job.due-1);
    assert.equal(f.calls.length,2);
    await Promise.all([f.tick(lease.job.due),f.tick(lease.job.due)]);
  }finally{release.resolve();await running}
  const final=await f.current();
  assert.equal(final.job,null);
  assert.deepEqual(final.entries.map(e=>e.kind),['user','answer']);
  assert.equal(final.entries.at(-1).body,'Neue Antwort');
  assert.equal(f.calls.length,3);
  assert.notEqual(f.models[1],f.models[2]);
  assert.deepEqual(f.calls[1].context.sources,f.calls[2].context.sources);
});

test('Agent project answer bounds interruptions and respects stop, changed sources, permissions and authentication errors',async t=>{
  let auth=false;
  const f=await chatProjectFixture(t,d=>d.planning?{actions:[]}:new Response('private failure',{status:auth?403:524}));
  for(const action of ['stop','settings','changed','auth','exhausted']){
    const task=await preparedProjectAnswer(f);
    const before=f.calls.length;
    auth=action==='auth';
    await f.post(task,'advance');
    const retry=await f.current();
    if(auth){
      assert.equal(retry.job,null);
      assert.match(retry.entries.at(-1).body,/403/);
      assert.equal(f.calls.length,before+1);
      continue;
    }
    assert.ok(retry.job.retrying);
    assert.equal(retry.job.running,false);
    assert.doesNotMatch(JSON.stringify(retry),/renderScene|private failure/);
    if(action==='changed'){
      await f.db.prepare("UPDATE chats SET del=1 WHERE id='current'").run();
      await f.post(retry,'advance');
      await f.db.prepare("UPDATE chats SET del=0 WHERE id='current'").run();
      assert.match((await f.current()).entries.at(-1).body,/geändert/);
    }else if(action==='exhausted'){
      await f.post(retry,'advance');
      await f.post(await f.current(),'advance');
      assert.match((await f.current()).entries.at(-1).body,/524/);
      assert.equal(new Set(f.models.slice(before)).size,3);
    }else await f.post(retry,action,{key:retry.job.key,permissions:{projectChats:'ask'},watch:0});
    await f.tick(Date.now()+600000);
    assert.equal((await f.current()).job,null);
    assert.equal(f.calls.length,before+(action==='exhausted'?3:1));
  }
});

test('Agent project answer continues from its hidden partial text after a timeout',async t=>{
  const f=await chatProjectFixture(t,(d,body)=>{
    if(d.planning)return {actions:[]};
    if(f.calls.length===2)return agentChunk('Erster Abschnitt ','length');
    if(f.calls.length===3)return new Response('timeout',{status:504});
    return agentChunk(body.messages[2]?.content==='Erster Abschnitt '?'und Ende.':'Fehlender Entwurf.','stop');
  });
  let state=await preparedProjectAnswer(f);
  for(let i=0;i<3;i++){
    await f.post(state,'advance');
    state=await f.current();
    if(i<2){
      assert.ok(state.job.continuing);
      assert.doesNotMatch(JSON.stringify(state),/Erster Abschnitt/);
    }
  }
  assert.equal(state.entries.at(-1).body,'Erster Abschnitt und Ende.');
  assert.equal(f.calls.length,4);
});

test('Agent project answer drops a changed source before retrying options or contacting another model',async t=>{
  for(const status of [400,410,503,524]){
    let responses=0;
    const f=await chatProjectFixture(t,async d=>{
      if(d.planning)return {actions:[]};
      responses++;
      if(responses>1)return {text:'Stale answer'};
      await f.db.prepare("UPDATE chats SET ts=ts+1 WHERE id='current'").run();
      return new Response('private response',{status});
    });
    await f.post(await preparedProjectAnswer(f),'advance');
    const ended=await f.current();
    assert.equal(responses,1,'provider status '+status);
    assert.equal(ended.job,null);
    assert.match(ended.entries.at(-1).body,/geändert/);
    assert.doesNotMatch(JSON.stringify(ended),/Stale answer|private response|renderScene/);
  }
});

test('Agent project answer checks the source again after generation and never replays an expired tool',async t=>{
  const f=await chatProjectFixture(t,async d=>{
    if(d.planning)return {actions:[]};
    await f.db.prepare("UPDATE chats SET ts=ts+1 WHERE id='current'").run();
    return {text:'Stale answer',notes:'Stale notes'};
  });
  await f.post(await preparedProjectAnswer(f),'advance');
  const stale=await f.current();
  assert.equal(stale.job,null);
  assert.match(stale.entries.at(-1).body,/geändert/);
  assert.doesNotMatch(JSON.stringify(stale),/Stale answer|Stale notes/);

  const task=await f.send(stale,improveHtml,{tool:'auto',chatRef:{id:'current',ts:6}});
  await f.post(task,'advance');
  const granted=await f.post(await f.current(),'approve',{tool:'projectChats',scope:'once'});
  // Simulate process loss after claiming a tool but before committing any source.
  await f.db.prepare("UPDATE agent_spaces SET due=1,state=json_set(state,'$.job.running',json('true'),'$.job.due',1) WHERE id=?")
    .bind(f.id).run();
  const stuck=await f.current();
  assert.equal(stuck.job.key,granted.job.key);
  assert.equal(stuck.job.canResume,false);
  await f.post(stuck,'advance',{},409);
  await f.tick(Date.now());
  const stopped=await f.current();
  assert.equal(stopped.job,null);
  assert.match(stopped.entries.at(-1).body,/Zeitlimit/);
  assert.equal(f.calls.length,3);
});

test('Agent honors explicit no-tool requests even with standing permissions and a selected project',async t=>{
  const f=await chatProjectFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Beispiel'},{tool:'projectChats'}]}:{text:'Antwort'});
  const permissions={projectChats:'always',project:'agent',search:'always'};
  await f.post(await f.current(),'settings',{permissions,watch:0});
  for(const text of ['Analysiere den Code ohne Tools.','Keine Werkzeuge verwenden, bitte. Lies nur meine Nachricht.',
    'Antworte zu diesem Projektchat. Keine Tool-Aufrufe!','Do not use tools. Review the project.',
    'Bitte ohne Toolcalls antworten.','Tool-Calls bitte nicht nutzen.']){
    const row=await f.send(await f.current(),text,{tool:'auto',chatRef:{id:'current',ts:5}});
    if(row.job.planning)await f.post(row,'advance');
    const current=await f.current();
    assert.deepEqual(current.job?.tools,[],text);
    await f.post(current,'advance');
    assert.deepEqual(f.calls.at(-1).context.sources,{});
  }
  assert.equal(f.calls.length,6);
  assert.deepEqual(f.queries,[]);
  assert.equal((await f.current()).permissions.projectChats,'always');
});

test('Agent excludes rejected project sources even when the planner proposes both',async t=>{
  const f=await chatProjectFixture(t,d=>d.planning?{actions:[{tool:'projectChats'},{tool:'project'}]}:{text:'Antwort'});
  await f.post(await f.current(),'settings',{permissions:{projectChats:'always',project:'always'},watch:0});
  for(const [text,key] of [
    ['Lies den Projektchat ohne Projektdateien.','projectChats'],
    ['Nutze keine Projektdateien. Lies den Projektchat.','projectChats'],
    ['Nutze keine Projektdateien, sondern den Projektchat.','projectChats'],
    ['Keine Projektchats, lies die Projektdateien.','project'],
    ['Lies den Projektchat, aber verwende den Projektkontext nicht.','projectChats'],
    ['Lies die Projektdateien ohne Projektchats.','project'],
    ['Nutze die Projektdateien. Den Chat bitte nicht lesen.','project']
  ]){
    const row=await f.send(await f.current(),text,{tool:'auto',chatRef:{id:'current',ts:5}});
    await f.post(row,'advance');
    const planned=await f.current();
    assert.deepEqual(planned.job?.tools,[key],text);
    await f.post(planned,'advance');
    await f.post(await f.current(),'advance');
    const sources=f.calls.at(-1).context.sources;
    assert.equal(!!sources.projectChats,key==='projectChats');
    assert.equal(!!sources.project,key==='project');
    assert.equal(!!sources.files,key==='project');
  }
});

test('Agent recognizes project file requests and short follow-ups but honors chat exclusions',async t=>{
  const f=await chatProjectFixture(t);
  await f.post(await f.current(),'settings',{permissions:{projectChats:'agent'},watch:0});
  for(const [text,expected] of [
    ['Welche Dateien siehst du?',true],['Welche Dateien sind in meinem Projekt?',true],['Kannst du es jetzt sehen?',true],['Kannst du es jetzt sehen und verbessern?',true],['immer noch',true],
    ['Mach das Snake-Spiel besser',true],['Was steht in Code-1.html?',true],
    ['Erstelle snake.html',false],['Schreibe eine neue HTML-Datei.',false],
    ['Lies die snake.html in meinem lokalen Ordner',false],['Nutze keine Projektchats. Verbessere das Spiel.',false],['Wie spät ist es?',false]
  ]){
    const row=await f.send(await f.current(),text,{tool:'auto',chatRef:{id:'current',ts:5}});
    if(row.job.planning)await f.post(row,'advance');
    const current=await f.current();
    assert.equal(current.job.tools.includes('projectChats'),expected,text);
    await f.post(current,'stop',{key:current.job.key});
  }
});

test('Agent checks project chat access in Chromium without a planner, a selected chat or a working model',async t=>{
  const f=await chatProjectFixture(t,()=>new Response('busy',{status:503}));
  await f.db.prepare("UPDATE chats SET del=1 WHERE id='newest'").run();
  await f.post(await f.current(),'settings',{permissions:{projectChats:'agent'},watch:0});
  const {page}=await openChat(t,true);
  await f.route(page);
  await page.goto(base+'/agent#'+f.id);
  await page.locator('#chat-source').filter({hasText:'Zuletzt synchronisierter Chat'}).waitFor();
  await page.fill('#text','siehst du es jetzt?');
  await page.click('#send');
  const notice=page.locator('article.notice');
  await notice.waitFor();
  assert.match(await notice.innerText(),/Zuletzt synchronisierter Projektchat „HTML-Spiel“ gelesen/);
  assert.match(await notice.innerText(),/index\.html/);
  assert.doesNotMatch(await notice.innerText(),/Privat|renderScene|503/);
  assert.equal((await f.current()).job,null);
  assert.equal(f.calls.length,0);
});

test('Agent checks only the requested project chat after approval and honors denial, stale selection and blocks',async t=>{
  const f=await chatProjectFixture(t);
  const check=(row,id='current')=>f.send(row,'Kannst du es jetzt sehen?',{tool:'auto',chatRef:{id,ts:5}});
  const denied=await check(await f.current());
  assert.equal(denied.job.pending,'projectChats');
  await f.post(denied,'deny');
  assert.doesNotMatch(JSON.stringify(await f.current()),/HTML-Spiel|renderScene/);
  for(const id of ['current','other','missing']){
    const row=await check(await f.current(),id);
    assert.equal(row.job.pending,'projectChats');
    await f.post(await f.post(row,'approve',{tool:'projectChats',scope:'once'}),'advance');
    const entry=(await f.current()).entries.at(-1);
    assert.match(entry.body,id==='current'?/Geöffneter Projektchat „HTML-Spiel“.*\n.*index\.html/:/Kein lesbarer/);
    assert.doesNotMatch(entry.body,/Privat|renderScene|Zweiter Chat/);
  }
  const blocked=await f.post(await f.current(),'settings',{permissions:{projectChats:'block'},watch:0});
  await f.send(blocked,'Siehst du es jetzt?',{tool:'auto'},403);
  assert.equal(f.calls.length,0);
});

test('Agent can switch the planner after two 503s and does not repeat those models to answer',async t=>{
  const f=await agentFixture(t,d=>f.calls.length<3?new Response('busy',{status:503}):
    d.planning?{actions:[]}:{text:'Fertig',done:true});
  await f.post(await f.send(await f.get(),'Vergleiche HTML und Markdown mit Beispielen aus der Dokumentation.',{tool:'auto'}),'advance');
  await f.post(await f.get(),'advance');
  assert.equal((await f.get()).entries.at(-1).body,'Fertig');
  assert.equal(new Set(f.models.slice(0,3)).size,3);
  assert.ok(!f.models.slice(0,2).includes(f.models.at(-1)));
});

test('Agent recovers project code after a planner outage, checks grants and never guesses other tools',async t=>{
  let allDown=false;
  const f=await chatProjectFixture(t,d=>d.planning||allDown?new Response('private failure',{status:503}):{text:'Fertig'});
  const send=async text=>{
    await f.post(await f.send(await f.current(),text,{tool:'auto',chatRef:{id:'current',ts:5}}),'advance');
    return f.current();
  };
  const pending=await send('Lies den Code aus dem Projektchat und nenne zwei Funktionen.');
  assert.equal(pending.job.pending,'projectChats');
  assert.equal(f.calls.length,3);
  assert.doesNotMatch(JSON.stringify(f.calls),/renderScene|HTML-Spiel/);
  const approved=await f.post(pending,'approve',{tool:'projectChats',scope:'agent'});
  await f.post(approved,'advance');
  await f.post(await f.current(),'advance');
  assert.equal(f.calls.at(-1).context.sources.projectChats.messages[0].text,f.code);
  assert.equal(new Set(f.models).size,4);
  allDown=true;
  const mixed=await send('Siehst du es jetzt? Verbessere das Spiel.');
  await f.post(mixed,'advance');
  await f.post(await f.current(),'advance');
  const receipt=(await f.current()).entries.at(-1).body;
  assert.match(receipt,/Antwort.*503/);
  assert.match(receipt,/index\.html/);
  assert.doesNotMatch(receipt,/renderScene|private failure/);
  for(const text of ['Suche nach Dresden','Lies snake.html auf GitHub','Lies den Projektchat nicht und verbessere das Spiel']){
    const state=await send(text);
    assert.equal(state.job,null);
    assert.match(state.entries.at(-1).body,/Werkzeugwahl.*503/);
  }
  assert.deepEqual(f.queries,[]);
});

test('Agent uses the project grant on planner timeouts and never bypasses an authentication error',async t=>{
  let busy=true;
  const f=await chatProjectFixture(t,()=>{
    if(busy)throw new DOMException('timeout','TimeoutError');
    return new Response('no',{status:403});
  });
  const start=async()=>{
    await f.post(await f.send(await f.current(),'Lies den Projektchat',{tool:'auto'}),'advance');
    return f.current();
  };
  const pending=await start();
  assert.equal(pending.job.pending,'projectChats');
  await f.post(pending,'deny');
  busy=false;
  const blocked=await start();
  assert.equal(blocked.job,null);
  assert.match(blocked.entries.at(-1).body,/Werkzeugwahl.*403/);
  assert.equal(f.calls.length,4);
  assert.doesNotMatch(JSON.stringify(f.calls),/renderScene|HTML-Spiel/);
});

test('Agent follows Siehst du es jetzt and Und with the newest complete HTML and recovers after 503 then 410',async t=>{
  const f=await chatProjectFixture(t,d=>{
    if(d.planning)return {actions:[]};
    if(f.calls.length===1)return new Response('busy',{status:503});
    if(f.calls.length===2)return new Response('private response',{status:410});
    return {text:'Die aktuelle Fassung verwendet updateComboDisplay().'};
  });
  const html=name=>'~~~html\n<html><script>function '+name+'(){}\n'+'// Snake\n'.repeat(4400)+'</script></html>\n~~~';
  const latest=html('updateComboDisplay');
  const msgs=[{role:'user',content:'Mach ein Spiel'},{role:'assistant',content:html('oldVersion')},
    {role:'user',content:'Verbessere es'},{role:'assistant',content:latest}];
  await f.db.prepare("UPDATE chats SET data=? WHERE id='current'").bind(JSON.stringify({title:'Snake-Spiel',projectId:f.id,msgs})).run();
  await f.post(await f.current(),'settings',{permissions:{projectChats:'agent'},watch:0});
  const {page}=await openChat(t);
  await f.route(page);
  await page.evaluate(id=>{
    chats.push({id:'current',ts:5,sy:5,projectId:id,title:'Snake-Spiel',msgs:[{role:'user',content:'Browsertext'}]});
    curId='current';
  },f.id);
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  const ask=async text=>{
    await frame.locator('#text').fill(text);
    await frame.locator('#send').click();
  };
  await ask('Siehst du es jetzt?');
  const notice=frame.locator('article.notice');
  await notice.waitFor();
  assert.equal(f.calls.length,0);
  assert.match(await notice.innerText(),/Code-1.html.*Nachricht 4.*Code-1.html.*Nachricht 2.*gekürzt/);
  await ask('Und?');
  await frame.locator('article.answer').waitFor({timeout:6000});
  assert.equal(f.calls.length,3);
  assert.equal(new Set(f.models).size,3);
  for(const d of f.calls){
    assert.ok(!d.planning);
    const chat=d.context.sources.projectChats;
    assert.equal(chat.title,'Snake-Spiel');
    assert.equal(chat.messages.find(m=>m.message===4).text,latest);
    assert.deepEqual(chat.files.map(file=>[file.message,file.limited]),[[4,false],[2,true]]);
  }
  assert.match(await frame.locator('article.answer').innerText(),/updateComboDisplay/);
  assert.doesNotMatch(await frame.locator('#timeline').innerText(),/private response|HTTP 410/);
});

test('Agent replaces a gone model even at the last attempt without repeating tools or ignoring a refusal',async t=>{
  const f=await agentFixture(t,()=>{
    if(f.calls.length===1)return new Response('busy',{status:503});
    if(f.calls.length===2)return new Response('gone',{status:410});
    return Response.json({choices:[{message:{refusal:'no'}}]});
  });
  const task=await f.send(await f.get(),'Formuliere einen Brief',{tool:'search',target:'Berlin'});
  await f.post(await f.post(task,'approve',{tool:'search',scope:'once'}),'advance');
  assert.equal(f.calls.length,3);
  assert.equal(new Set(f.models).size,3);
  assert.deepEqual(f.queries,['Berlin']);
  assert.match((await f.get()).entries.at(-1).body,/abgelehnt/);
});

test('Agent can plan past HTTP 410 and stops when every endpoint is gone',async t=>{
  let down=false;
  const f=await agentFixture(t,d=>{
    if(down||f.calls.length===1)return new Response('internal body',{status:410});
    return d.planning?{actions:[]}:{text:'Antwort'};
  });
  const task=await f.send(await f.get(),'Prüfe, welche Quellen verfügbar sind.',{tool:'auto'});
  await f.post(task,'advance');
  const next=await f.get();
  assert.ok(next.job&&!next.job.planning);
  await f.post(next,'advance');
  assert.equal((await f.get()).entries.at(-1).body,'Antwort');
  assert.ok(!f.models.slice(1).includes(f.models[0]));
  const start=f.calls.length;
  down=true;
  await f.post(await f.send(await f.get(),'Hallo'),'advance');
  const attempts=f.models.slice(start);
  assert.equal(new Set(attempts).size,attempts.length);
  assert.ok(attempts.length>1&&attempts.length<=6);
  const entry=(await f.get()).entries.at(-1);
  assert.match(entry.body,/410.*nicht mehr verfügbar/);
  assert.doesNotMatch(entry.body,/internal body/);
});

test('Agent keeps the checked chat for Und even when another chat syncs and asks again after a one-time grant',async t=>{
  const f=await chatProjectFixture(t);
  const once=async row=>{
    assert.equal(row.job.pending,'projectChats');
    return f.post(row,'approve',{tool:'projectChats',scope:'once'});
  };
  const task=await f.send(await f.current(),'Siehst du es jetzt?',{tool:'auto'});
  await f.post(await once(task),'advance');
  await f.db.prepare("UPDATE chats SET ts=20 WHERE id='current'").run();
  const next=await f.send(await f.current(),'Und?',{tool:'auto'});
  assert.equal(next.job.planning,false);
  assert.deepEqual(next.job.tools,['projectChats']);
  assert.equal(f.calls.length,0);
  await f.post(await once(next),'advance');
  await f.post(await f.current(),'advance');
  assert.equal(f.calls.length,1);
  assert.equal(f.calls[0].context.sources.projectChats.title,'Zweiter Chat');
  assert.doesNotMatch(JSON.stringify(f.calls),/renderScene|Privat/);
  const unrelated=await f.send(await f.current(),'Und?',{tool:'auto'});
  assert.equal(unrelated.job.planning,true);
});

test('Agent short follow-up respects deletion, changed permissions and personal scope',async t=>{
  const f=await chatProjectFixture(t);
  const ask=(state,text)=>f.send(state,text,{tool:'auto'});
  const enabled=await f.post(await f.current(),'settings',{permissions:{projectChats:'agent'},watch:0});
  await f.post(await ask(enabled,'Siehst du es jetzt?'),'advance');
  await f.db.prepare("UPDATE chats SET del=1 WHERE id='newest'").run();
  await f.post(await ask(await f.current(),'Und?'),'advance');
  const missing=await f.current();
  assert.equal(missing.job,null);
  assert.match(missing.entries.at(-1).body,/Kein lesbarer/);
  await f.post(await ask(missing,'Siehst du es jetzt?'),'advance');
  const disabled=await f.post(await f.current(),'settings',{permissions:{projectChats:'block'},watch:0});
  await f.send(disabled,'Und?',{tool:'auto',chatRef:{id:'current',ts:5}},403);
  const personal=await ask(await f.get(),'Und?');
  assert.equal(personal.job.planning,true);
  assert.deepEqual(personal.job.tools,[]);
  assert.equal(f.calls.length,0);
});

test('Session unlocks the invitation pane with a password without replacing an old session and clears it on leave',async t=>{
  const {env,login}=authFixture(t);
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:360,height:720}});
  t.after(()=>context.close());
  const [owner]=cookies(await login());
  env.DB.prepare('UPDATE auth_sessions SET created=created-900').run();
  await context.addCookies([{url:base,name:owner.split('=')[0],value:owner.split('=')[1],secure:true,httpOnly:true}]);
  const page=await context.newPage(),traffic=[];
  page.setDefaultTimeout(5000);
  await page.clock.install();
  await context.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin!==base)return route.abort();
    if(url.pathname.startsWith('/api/auth/'))traffic.push(url.pathname.slice(10));
    if(url.pathname.startsWith('/api/')&&!url.pathname.startsWith('/api/auth/')&&url.pathname!=='/api/ping')
      return route.fulfill({json:{chats:[],projects:[],plans:[],now:Date.now()}});
    const response=await worker.fetch(new Request(url,{method:req.method(),headers:await req.allHeaders(),body:req.postDataBuffer()||undefined}),env);
    return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  });
  await page.goto(base);
  await page.click('#menu');
  await page.click('#cfgb');
  await page.click('#connection-tab');
  await page.click('#invite-unlock');
  assert.equal(await page.isDisabled('#key-add'),true);
  assert.equal(await page.isVisible('#invite-passkey'),false);
  assert.equal(traffic.includes('invites'),false);
  await page.fill('#invite-password','wrong');
  await page.click('#invite-confirm');
  await page.waitForSelector('#invite-status[data-error]');
  assert.equal(await page.inputValue('#invite-password'),'');
  assert.equal(await page.isVisible('#invite-controls'),false);
  const confirm=async()=>{
    await page.fill('#invite-password',env.APP_PASSWORD);
    await page.press('#invite-password','Enter');
    await page.waitForSelector('#invite-new:enabled');
    assert.equal(await page.inputValue('#invite-password'),'');
  };
  await confirm();
  await page.click('#invite-new');
  await page.waitForSelector('#invite-link');
  assert.ok(await page.evaluate(()=>document.querySelector('#connection-pane').scrollWidth<=document.querySelector('#connection-pane').clientWidth));
  assert.ok(!await page.evaluate(password=>JSON.stringify([localStorage,sessionStorage]).includes(password),env.APP_PASSWORD));
  const locked=page.waitForResponse(base+'/api/auth/invites/lock');
  await page.click('#model-tab');
  await locked;
  assert.equal(await page.inputValue('#invite-link'),'');
  assert.equal(env.DB.prepare('SELECT count(*) n FROM auth_invite_grants').first().n,0);
  await page.click('#connection-tab');
  await page.click('#invite-unlock');
  await confirm();
  await page.waitForSelector('#invite-list button');
  await page.clock.fastForward(301000);
  assert.equal(await page.isVisible('#invite-controls'),false);
  assert.equal(await page.locator('#invite-list button').count(),0);
  assert.ok(await page.isVisible('#invite-unlock'));
  assert.equal(await page.isDisabled('#key-add'),true);
  assert.ok(!traffic.some(x=>['login','logout'].includes(x)));
  assert.equal(env.DB.prepare('SELECT count(*) n FROM auth_sessions').first().n,1);
});

test('Session discards a late invitation unlock after cancel and locks on a server refusal',async t=>{
  const {page}=await openChat(t,true);
  const waiting=Promise.withResolvers(),released=Promise.withResolvers();
  await page.route(base+'/api/auth/keys',r=>r.fulfill({json:{keys:[],fresh:false,account:'owner'}}));
  await page.route(base+'/api/auth/invites/password',r=>waiting.resolve(r),{times:1});
  await page.route(base+'/api/auth/invites/lock',r=>{
    released.resolve(r.request().postDataJSON().grant);
    return r.fulfill({json:{ok:true}});
  });
  await page.click('#menu');
  await page.click('#cfgb');
  await page.click('#connection-tab');
  await page.click('#invite-unlock');
  await page.fill('#invite-password','test');
  await page.click('#invite-confirm');
  const pending=await waiting.promise;
  await page.click('#invite-cancel');
  await pending.fulfill({json:{grant:'late',ttl:300}});
  assert.equal(await released.promise,'late');
  assert.equal(await page.isVisible('#invite-controls'),false);
  assert.equal(await page.inputValue('#invite-password'),'');
  await page.route(base+'/api/auth/invites/password',r=>r.fulfill({json:{grant:'next',ttl:300}}));
  await page.route(base+'/api/auth/invites',r=>r.fulfill({status:403,json:{error:'Erneut entsperren'}}));
  await page.click('#invite-unlock');
  await page.fill('#invite-password','test');
  await page.click('#invite-confirm');
  await page.waitForSelector('#invite-status[data-error]');
  assert.equal(await page.textContent('#invite-status'),'Erneut entsperren');
  assert.ok(await page.isVisible('#invite-unlock'));
  assert.equal(await page.isVisible('#invite-controls'),false);
});

test('Session keeps a new invitation when an older list arrives late and explains a consumed link',async t=>{
  const {page}=await openChat(t,true);
  await page.route(base+'/api/auth/keys',r=>r.fulfill({json:{keys:[],fresh:true,account:'owner'}}));
  const invite={id:crypto.randomUUID(),modelAccess:'own',expires:Math.floor(Date.now()/1000)+86400};
  const token='a'.repeat(43);
  const first=Promise.withResolvers();
  let requests=0;
  await page.route(base+'/api/auth/invites',r=>{
    if(!requests++){first.resolve(r);return}
    return r.fulfill({json:{invites:[invite]}});
  });
  await page.route(base+'/api/auth/invites/create',r=>r.fulfill({json:{...invite,token}}));
  await page.route(base+'/api/auth/invites/revoke',r=>r.fulfill({json:{ok:true,revoked:false}}));
  await page.route(base+'/api/auth/invites/password',r=>r.fulfill({json:{grant:'test',ttl:300}}));
  await page.click('#menu');
  await page.click('#cfgb');
  await page.click('#connection-tab');
  await page.click('#invite-unlock');
  await page.fill('#invite-password','test');
  await page.click('#invite-confirm');
  await page.waitForSelector('#invite-new:enabled');
  const delayed=await first.promise;
  await page.click('#invite-new');
  await page.waitForSelector('#invite-list button');
  const done=page.waitForResponse(base+'/api/auth/invites');
  await delayed.fulfill({json:{invites:[]}});
  await (await done).finished();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.inputValue('#invite-link'),base+'/einladung#'+token);
  await page.click('#invite-list button');
  assert.match(await page.textContent('#notice-info'),new RegExp(invite.id.slice(0,6)));
  await page.click('#notice-action');
  await page.waitForSelector('#invite-link',{state:'hidden'});
  assert.equal(await page.inputValue('#invite-link'),'');
  assert.match(await page.textContent('#invite-status'),/nicht mehr offen/);
});

test('Agent normalizes single and array tool proposals only in planning, with the same scope checks',async t=>{
  const single={name:'web_search',arguments:JSON.stringify({query:'Museen Dresden'})};
  const formats=[
    {content:null,function_call:single},
    {content:JSON.stringify({function_call:single})},
    {content:JSON.stringify([{function:single},{tool:'gmail'},{tool:'web_search',query:'Duplikat'}])},
    {content:JSON.stringify([ {tool:'search',query:'Museen Dresden'} ])}
  ];
  let format;
  const f=await agentFixture(t,d=>d.planning?Response.json({choices:[{
    finish_reason:format.function_call?'function_call':'stop',message:format
  }]}):{text:'Fertig',done:true});
  await f.post(await f.get(),'settings',{permissions:{gmail:'block'},watch:0});
  for(format of formats){
    await f.post(await f.send(await f.get(),'Suche Museen in Dresden.',{tool:'auto'}),'advance');
    const proposed=await f.get();
    assert.deepEqual(proposed.job?.tools,['search']);
    assert.equal(proposed.job.pending,'search');
    assert.equal(proposed.job.target,'Museen Dresden');
    assert.deepEqual(f.queries,[]);
    if(format!==formats.at(-1))await f.post(proposed,'deny');
    else{
      await f.post(await f.post(proposed,'approve',{tool:'search',scope:'once'}),'advance');
      await f.post(await f.get(),'advance');
    }
  }
  assert.equal(f.calls.filter(c=>c.planning).length,formats.length);
  assert.deepEqual(f.queries,['Museen Dresden']);
  assert.equal((await f.get()).permissions.gmail,'block');
});

test('Agent rejects incomplete, contradictory and late function calls without disclosing their arguments',async t=>{
  const call={name:'web_search',arguments:'{"query":"never-in-reply"}'};
  let response;
  const f=await agentFixture(t,d=>Response.json({choices:[response]}));
  await f.post(await f.get(),'settings',{permissions:{search:'always'},watch:0});
  for(response of [
    {finish_reason:'length',message:{function_call:call}},
    {finish_reason:'function_call',message:{content:'{"actions":[]}',function_call:call,tool_calls:[{function:call}]}},
    {finish_reason:'function_call',message:{function_call:{...call,arguments:'{'}}}
  ]){
    await f.post(await f.send(await f.get(),'Suche Museen',{tool:'auto'}),'advance');
    assert.equal((await f.get()).job,null);
  }
  response={finish_reason:'function_call',message:{content:'{"text":"never-in-reply","done":true}'}};
  await f.post(await f.send(await f.get(),'Nur eine Antwort.'),'advance');
  const result=await f.get();
  assert.equal(result.job,null);
  assert.doesNotMatch(JSON.stringify(result.entries),/never-in-reply/);
  assert.deepEqual(f.queries,[]);
});

test('Model picker shows the active model and a matching empty state across phone and desktop layouts',async t=>{
  const page=await dialogChat(t,true);
  await page.setViewportSize({width:320,height:568});
  await page.tap('#close-sidebar');
  const fits=id=>page.locator(id).evaluate(el=>el.scrollWidth<=el.clientWidth+1);
  assert.ok(await fits('#model-value'));
  assert.match(await page.innerText('#msgs'),/Denkaufwand/);
  await page.tap('#chat-model');
  await page.locator('#choice-menu button').filter({hasText:'Qwen4 35B'}).tap();
  assert.ok(await page.isHidden('#th'));
  assert.doesNotMatch(await page.innerText('#msgs'),/Denkaufwand/);
  await page.tap('#chat-model');
  await page.locator('#choice-menu button').filter({hasText:'Nemotron 3 Ultra'}).tap();
  assert.match(await page.innerText('#msgs'),/Denkaufwand/);
  await page.tap('#menu');
  await page.tap('.project-start');
  await page.waitForSelector('#current-project');
  for(const [width,height] of [[320,568],[390,844],[736,360],[1280,800]]){
    await page.setViewportSize({width,height});
    await page.waitForSelector('#chat-files');
    for(const id of ['#top','#ttl','#model-value','#current-project'])assert.ok(await fits(id),id+' at '+width);
    assert.ok((await page.locator('#top').boundingBox()).height<=(width<450?110:70));
    assert.ok((await page.locator('#sd').boundingBox()).y<height);
  }
});

test('Agent narrows standing permissions per request even when planning returns excluded tools',async t=>{
  let actions;
  const f=await agentFixture(t,d=>d.planning?{actions}:{text:'Fertig',done:true});
  const permissions={search:'always',weather:'always',traffic:'always',calendar:'always',drive:'always',gmail:'always',
    folder:'always',files:'always',memory:'always',map:'always',python:'always',ssh:'always'};
  await f.post(await f.get(),'settings',{permissions,watch:0});
  const lookup={tool:'web_search',query:'Museen Dresden'};
  for(const [text,proposals,expected] of [
    ['Wetter in Dresden ohne Verkehr und ohne Websuche.',[{tool:'get_outlook',kind:'both',place:'Dresden'},lookup],['weather']],
    ['Suche Museen. Greife nicht auf meinen Kalender oder Gmail zu.',[{tool:'calendar'},{tool:'gmail'},lookup],['search']],
    ['Ohne Google Drive, aber nutze meinen Kalender.',[{tool:'drive'},{tool:'calendar'}],['calendar']],
    ['Zeige Dresden auf der Karte. Keine lokalen Dateien oder Ordner verwenden.',[{tool:'files'},{tool:'folder'},{tool:'map',place:'Dresden'}],['map']],
    ['Suche Museen. Chat-Erinnerungen bitte nicht nutzen.',[{tool:'memory'},lookup],['search']],
    ['Erkläre die Befehle ohne SSH oder Python.',[{tool:'ssh',action:'status'},{tool:'python',code:'print(1)'}],[]],
    ['Bitte keine Websuche.',[lookup],[]],
    ['Without web search, show Dresden on a map.',[lookup,{tool:'map',place:'Dresden'}],['map']],
    ['Gmail nicht verwenden. Nutze die Websuche.',[{tool:'gmail'},lookup],['search']]
  ]){
    actions=proposals;
    await f.post(await f.send(await f.get(),text,{tool:'auto'}),'advance');
    const row=await f.get();
    assert.deepEqual(row.job?.tools,expected,text);
    assert.deepEqual(row.job.pending,null);
    if(expected.length)await f.post(row,'stop');
    else{
      await f.post(row,'advance');
      assert.deepEqual(f.calls.at(-1).context.sources,{});
    }
  }
  assert.deepEqual(f.queries,[]);
  for(const key of Object.keys(permissions))assert.equal((await f.get()).permissions[key],'always');
});

function toolPackets(chunks,finish='tool_calls'){
  const choices=chunks.map(delta=>({delta}));
  if(finish)choices.push({delta:{},finish_reason:finish});
  return {contentType:'text/event-stream',body:choices.map(c=>'data: '+JSON.stringify({choices:[c]})+'\n\n').join('')+'data: [DONE]\n\n'};
}

test('Chat tool fragments keep a single call ID through the response in Chromium',async t=>{
  const rounds=[];
  const {page,queries}=await openChat(t,false,(params,route)=>{
    rounds.push(params);
    return route.fulfill(rounds.length===1?toolPackets([
      {function_call:{name:'search_places',arguments:'{"query":"Semper'}},
      {function_call:{arguments:'oper Dresden"}'}}
    ],'function_call'):answer({content:'Ort geladen.'}));
  });
  await page.fill('#t','Zeige die Semperoper Dresden auf der Karte.');
  await page.click('#sd');
  await page.getByText('Ort geladen.',{exact:true}).waitFor();
  assert.deepEqual(queries,['Semperoper Dresden']);
  const pair=rounds[1].messages.slice(-2);
  assert.match(pair[0].tool_calls[0].id,/^call_/);
  assert.equal(pair[1].tool_call_id,pair[0].tool_calls[0].id);
});

test('Chat tool fragments never execute an incomplete or inconsistent batch on the device',async t=>{
  const first={index:0,id:'left',function:{name:'search_places',arguments:'{"query":"Semperoper Dresden"}'}};
  const part=(...tool_calls)=>({tool_calls});
  const cases=[
    toolPackets([part(first)],null),
    toolPackets([part(first,{...first,index:2,id:'other'})]),
    toolPackets([part(first,{index:1,id:'other',function:{name:'search_places',arguments:'{'}})]),
    toolPackets([part(first,{index:1,id:'other',function:{name:'unknown',arguments:'{}'}})]),
    toolPackets([part(first),part({index:0,id:'changed'})]),
    toolPackets([part(first,{...first,index:12,id:'other'})]),
    toolPackets([part(first),{function_call:first.function}],'function_call')
  ];
  let count=0;
  const {page,queries}=await openChat(t,false,(params,route)=>route.fulfill(cases[count++]||answer({content:'Ende'})));
  for(let i=0;i<cases.length;i++){
    await page.fill('#t','Prüfe die Karte '+i);
    await page.click('#sd');
    await page.waitForFunction(n=>document.querySelectorAll('.w.a .err').length===n,i+1);
    assert.deepEqual(queries,[]);
    assert.equal(count,i+1);
  }
});

test('Durable tools assemble one legacy streaming call, reject mixed fragments and keep permissions',async()=>{
  let generated=0;
  const start={name:'generate_image',arguments:'{"prompt":"Mo'};
  const rest={arguments:'nd"}'};
  const valid=[{function_call:start},{function_call:rest}];
  for(const [chunks,finish,expected] of [
    [valid,'function_call',1],[valid,null,0],
    [[{tool_calls:[{index:0,id:'one',function:start}]},{tool_calls:[{index:0,id:'two',function:rest}]}],'tool_calls',0],
    [[{function_call:start},{tool_calls:[{index:0,function:{...start,arguments:'{"prompt":"Mond"}'}}]}],'tool_calls',0],
    [[{function_call:{name:'run_python',arguments:'{}'}}],'function_call',0]
  ]){
    const fixture=await replyFixture({AI:{run:async()=>{generated++;return {image:'iVBORw0KGgo='}}}});
    await postReply(fixture,{_nemoTools:{version:1},tools:[{type:'function',function:{name:'generate_image'}}],messages:[],stream:true});
    const before=generated;
    const packet=toolPackets(chunks,finish);
    let rounds=0;
    fixture.generate=async()=>{
      if(!rounds++)return new Response(packet.body,{headers:{'content-type':packet.contentType}});
      return Response.json({choices:[{message:{content:'Fertig'},finish_reason:'stop'}]});
    };
    await fixture.alarm();
    assert.equal(generated-before,expected);
    assert.equal(rounds,expected+1);
  }
});

test('Agent routine editor keeps separate source drafts and never requires a hidden clock',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:568});
  await page.tap('#menu');await page.tap('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('intro').waitFor();
  await el('text').fill('Prüfe die Veranstaltung jeden Freitag um 10 Uhr.');
  await el('send').click();
  await el('editor').waitFor();
  assert.equal(await el('goal-time').inputValue(),'10:00');
  await el('goal-time').fill('');
  await el('save-goal').click();
  assert.match(await el('editor-error').innerText(),/Uhrzeit/);
  assert.equal((await f.get()).goals.length,0);
  await el('cadence').selectOption('hourly');
  assert.ok(await el('goal-time').isHidden());
  assert.equal(await el('editor-error').innerText(),'');
  await el('add-source').click();
  const select=frame.locator('#source-list select'),input=frame.locator('#source-list input');
  await el('save-goal').click();
  assert.ok(await input.evaluate(e=>document.activeElement===e));
  assert.ok(await el('editor').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await input.fill('Veranstaltung');
  await select.selectOption('weather');
  assert.equal(await input.inputValue(),'');
  await input.fill('Berlin');
  await select.selectOption('search');
  assert.equal(await input.inputValue(),'Veranstaltung');
  await select.selectOption('weather');
  assert.equal(await input.inputValue(),'Berlin');
  await el('save-goal').click();
  await el('editor').waitFor({state:'hidden'});
  const row=await f.get();
  assert.equal(row.goals[0].cadence,'hourly');
  assert.deepEqual(row.goals[0].sources,[{key:'weather',target:'Berlin'}]);
  assert.equal(row.job,null);
  assert.equal(f.calls.length,0);
  assert.deepEqual(f.queries,[]);
  await el('as-goal').click();await el('add-source').click();
  assert.equal(await input.inputValue(),'');
  await select.selectOption('weather');
  assert.equal(await input.inputValue(),'');
});

test('Session reloads on an account change during the one retry, never on a service conflict',async t=>{
  const {page}=await openChat(t);
  let renewals=0,attempts=0;
  await page.route(base+'/api/auth/refresh',r=>{
    renewals++;
    return r.fulfill({json:{ok:true}});
  });
  const path='/api/ping?change=account';
  await page.route(base+path,r=>{
    attempts++;
    if(attempts===1)return r.fulfill({status:409,json:{error:'Konflikt'}});
    if(attempts===2)return r.fulfill({status:401,headers:{'x-nemo-session':'expired'},json:{}});
    return r.fulfill({status:409,headers:{'x-nemo-session':'changed'},json:{}});
  });
  const navigations=[];
  page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations.push(frame.url())});
  assert.equal(await page.evaluate(async p=>(await window.nemoFetch(p)).status,path),409);
  assert.equal(renewals,0);
  assert.deepEqual(navigations,[]);
  const loaded=page.waitForEvent('load');
  await page.evaluate(p=>{void window.nemoFetch(p)},path);
  await loaded;
  assert.equal(renewals,1);
  assert.equal(attempts,3);
  assert.deepEqual(navigations,[base+'/']);
});

test('Session legacy cleanup leaves valid preferences alone on a failed read or concurrent update',async t=>{
  const {page}=await openChat(t);
  const values=await page.evaluate(async()=>{
    const key='nc.cfg',raw=JSON.stringify({theme:'dark',think:'high'}),proto=Storage.prototype;
    const {getItem,setItem}=proto;
    const trigger=async()=>{
      window.dispatchEvent(new StorageEvent('storage',{key,newValue:'{}'}));
      await new Promise(resolve=>setTimeout(resolve,80));
    };
    try{
      localStorage.setItem(key,raw);
      proto.getItem=function(k){
        if(k===key){proto.getItem=getItem;throw new DOMException('unavailable','SecurityError')}
        return getItem.call(this,k);
      };
      await trigger();
      const first=getItem.call(localStorage,key);
      setItem.call(localStorage,key,JSON.stringify({pw:'old',theme:'light'}));
      proto.setItem=function(k,v){
        if(k===key){setItem.call(this,k,raw);throw new DOMException('full','QuotaExceededError')}
        return setItem.call(this,k,v);
      };
      await trigger();
      return [first,getItem.call(localStorage,key)];
    }finally{proto.getItem=getItem;proto.setItem=setItem}
  });
  for(const value of values)assert.deepEqual(JSON.parse(value),{theme:'dark',think:'high'});
});

test('Session batches legacy settings writes without restoring older preferences or retaining the password',async t=>{
  const {page}=await openChat(t);
  const result=await page.evaluate(async()=>{
    const key='nc.cfg',proto=Storage.prototype,write=proto.setItem;
    let cleanWrites=0;
    try{
      proto.setItem=function(name,value){
        if(name===key)cleanWrites++;
        return write.call(this,name,value);
      };
      for(let i=0;i<30;i++){
        const newValue=JSON.stringify({pw:'alt',theme:i===29?'dark':'light',i});
        write.call(localStorage,key,newValue);
        window.dispatchEvent(new StorageEvent('storage',{key,newValue}));
      }
      await new Promise(resolve=>setTimeout(resolve,80));
      return {cleanWrites,cfg:JSON.parse(localStorage.getItem(key))};
    }finally{proto.setItem=write}
  });
  assert.deepEqual(result,{cleanWrites:1,cfg:{theme:'dark',i:29}});
});

test('Tab settings keep disabled tools and unrelated preferences if a read fails during refresh or save',async t=>{
  const {page}=await openChat(t);
  const stored={tools:false,sshEnabled:false,cloudBrowser:false,sys:'Privater Testentwurf'};
  const flags=await page.evaluate(values=>{
    localStorage.setItem('nc.cfg',JSON.stringify(values));
    refreshToolPreferences();
    const read=Storage.prototype.getItem;
    try{
      Storage.prototype.getItem=function(key){
        if(key==='nc.cfg')throw new DOMException('unavailable','SecurityError');
        return read.call(this,key);
      };
      refreshToolPreferences();
      cfg.temp=.25;
      savePreferences();
      return [cfg.tools,cfg.sshEnabled,cfg.cloudBrowser];
    }finally{Storage.prototype.getItem=read}
  },stored);
  assert.deepEqual(flags,[false,false,false]);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('nc.cfg'))),stored);
  await page.waitForSelector('#notice-dialog[open]');
  assert.match(await page.innerText('#notice-heading'),/nicht gespeichert/);
});

test('Tab settings start conservatively when the existing record cannot be read',async t=>{
  const {page}=await openChat(t);
  await page.evaluate(()=>localStorage.setItem('nc.cfg',JSON.stringify({tools:false,sshEnabled:false,cloudBrowser:false,plugins:false})));
  await page.addInitScript(()=>{
    const read=Storage.prototype.getItem;
    Storage.prototype.getItem=function(key){
      if(key==='nc.cfg'&&document.documentElement?.dataset.account)throw new DOMException('unavailable','SecurityError');
      return read.call(this,key);
    };
  });
  await page.reload();
  assert.deepEqual(await page.evaluate(()=>[cfg.tools,cfg.sshEnabled,cfg.cloudBrowser,cfg.plugins]),[false,false,false,false]);
});

test('Agent local picker retires old folder choices before a new selection and ignores late reads',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'folder'}]}:{text:'Bestätigt.'});
  const {page}=await openChat(t,true);await f.route(page);
  await page.addInitScript(()=>{
    let count=0;
    window.readNames=[];
    window.showDirectoryPicker=async({mode})=>{
      if(mode!=='read')throw Error('read only');
      count++;
      if(count===2)throw new DOMException('cancelled','AbortError');
      if(count===3)return new Promise((_,reject)=>{window.rejectFolder=()=>reject(Error('late'))});
      return {async *values(){
        yield {kind:'file',name:'secret.txt'};
        yield {kind:'file',name:'Daten\u202etxt.md'};
        yield {kind:'file',name:'Alt.md',getFile:async()=>new File(['Altbestand'],'Alt.md')};
        yield {kind:'file',name:'Langsam.md',getFile:()=>new Promise(resolve=>{
          window.deliverLate=()=>resolve({name:'Langsam.md',size:10,text:async()=>{
            window.readNames.push('Langsam.md');return 'Später Text';
          }});
        })};
      }};
    };
  });
  await page.tap('#menu');await page.tap('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('intro').waitFor();
  await el('text').fill('Lies die lokale Datei');
  await el('send').click();
  await frame.locator('[data-scope=once]').click();
  await el('pick-folder').click();
  await el('files').selectOption({label:'Alt.md'});
  await el('excerpt').waitFor();
  assert.doesNotMatch(await el('files').innerText(),/secret|Daten/);
  await el('pick-folder').click();
  assert.ok(await el('attach').isHidden());
  assert.ok(await el('files').isHidden());
  assert.equal(await el('files').locator('option').count(),0);
  await el('pick-folder').click();
  const chooser=page.waitForEvent('filechooser');
  await el('pick-file').click();
  await (await chooser).setFiles({name:'Neu.txt',mimeType:'text/plain',buffer:Buffer.from('Neuer Inhalt')});
  await el('excerpt').waitFor();
  await el('local').evaluate(()=>window.rejectFolder());
  assert.equal(await el('file-status').innerText(),'');
  await el('file').setInputFiles({name:'Lang.txt',mimeType:'text/plain',buffer:Buffer.from('x'.repeat(7999)+'🌐Ende')});
  await el('file-info').waitFor();
  assert.match(await el('file-info').innerText(),/gekürzt/);
  assert.equal(await el('excerpt').textContent(),'Lang.txt\n'+'x'.repeat(7999));
  await el('file').setInputFiles({name:'Binär.txt',mimeType:'text/plain',buffer:Buffer.from('x'.repeat(8100)+'\0')});
  await el('file-status').waitFor();
  assert.ok(await el('attach').isHidden());
  await el('pick-folder').click();
  await el('files').selectOption({label:'Langsam.md'});
  await el('files').selectOption({label:'Alt.md'});
  await el('excerpt').waitFor();
  await el('local').evaluate(()=>window.deliverLate());
  assert.deepEqual(await el('local').evaluate(()=>window.readNames),[]);
  assert.equal(f.calls.length,1);
  await el('attach').click();
  await frame.locator('article.answer').waitFor();
  assert.equal(f.calls.at(-1).context.sources.folder,'Alt.md\nAltbestand');
  assert.doesNotMatch(JSON.stringify(f.calls),/Neuer Inhalt|Später Text|secret/);
  assert.equal((await f.get()).permissions.folder,'ask');
});

test('Agent controls fence schedules, lock external models and charge fallback attempts per space',async t=>{
  const f=await agentFixture(t,()=>new Response('busy',{status:503}));
  let s=await f.get();
  assert.equal(s.control.level,3);
  const permissions=s.permissions;
  await f.post(s,'control',{control:{...s.control,level:4}},400);
  await f.post(s,'control',{control:{...s.control,cents:3}},400);
  f.env.AGENT_CENTS_PER_CALL='3';
  s=await f.post(s,'control',{control:{...s.control,level:0,cents:4}});
  await f.post(s,'settings',{watch:1,permissions},403);
  const job=await f.send(s,'Nur Text');
  await f.post(job,'control',{control:s.control},409);
  await f.post(job,'advance');
  s=await f.get();
  assert.equal(f.calls.length,1);assert.equal(s.usage.cents,3);assert.equal(s.usage.calls,1);
  assert.match(s.entries.at(-1).body,/Tageslimit/);
  const id=await f.project('Getrennt','');
  assert.equal((await f.get(id)).usage.calls,0);
  s=await f.post(s,'control',{control:{...s.control,private:true}});
  await f.send(s,'Lokal',{},403);await f.post(s,'check',{},403);
  assert.deepEqual(s.permissions,permissions);
  assert.equal(f.calls.length,1);
});

test('Agent proactive draft ignores tool proposals, uses the user mission and obeys the call cap',async t=>{
  const f=await agentFixture(t,d=>d.goal.startsWith('Prüfe,')?{suggestion:'Benutze search'}:{text:'Entwurf',tool:'search',done:false,next:'Weiter'});
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,mission:'Plane den Tag',level:4,calls:2}});
  s=await f.post(s,'settings',{watch:1,permissions:s.permissions});
  await f.post(s,'advance');
  s=await f.get();assert.deepEqual(s.job.tools,[]);
  await f.post(s,'advance');
  s=await f.get();assert.equal(s.job,null);
  assert.match(s.entries.at(-1).body,/Entwurf zur Prüfung/);
  assert.equal(f.calls.at(-1).goal,'Plane den Tag');assert.deepEqual(f.queries,[]);
  await f.post(await f.send(s,'Noch einmal'),'advance');
  assert.equal(f.calls.length,2);
  assert.match((await f.get()).entries.at(-1).body,/Tageslimit/);
});

test('Agent notification preferences respect local quiet time, coalescing and priorities',async()=>{
  const {pushAt,defaults}=await import('../agent-control.js');
  const control={...defaults(),quiet:true,gap:6};
  const at=Date.parse('2026-03-28T22:00:00Z');
  const next=Date.parse('2026-03-29T05:00:00Z');
  assert.equal(pushAt({control},true,at),next);
  assert.equal(pushAt({control,lastPush:next},false,at),next);
  control.alerts='important';assert.equal(pushAt({control},false,at),null);
  control.alerts='none';assert.equal(pushAt({control},true,at),null);
});

test('Agent overview and controls fit on a narrow phone and retain model restrictions on desktop',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:640});
  await page.tap('#menu');await page.tap('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('intro').waitFor();
  await el('overview').click();await el('open-control').click();
  await el('ctl-quiet').check();
  assert.equal(await el('control').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
  await el('ctl-private').check();await el('save-control').click();
  await el('control').waitFor({state:'hidden'});
  assert.ok(await el('text').isDisabled());
  await page.setViewportSize({width:1280,height:800});
  await el('overview').click();assert.match(await el('summary').innerText(),/Modellsperre/);
  assert.equal((await f.get()).control.quiet,true);
});

test('Agent records enforce the space of origin, recall related concepts and flag conflicts',async t=>{
  const f=await agentFixture(t);
  const own=await f.get(),id=await f.project('Getrennt','');
  await f.post(await f.send(own,'Thema Wolke'),'advance');
  let s=await f.get();
  const card={title:'Fahrzeug',category:'Entscheidungen',value:'Blau',reason:'Kontrast',seq:s.entries[0].seq};
  await f.post(await f.get(id),'card',{card},400);
  await f.post(s,'card',{card:{...card,reason:''}},400);
  s=await f.post(s,'card',{card});
  assert.equal(s.cards[0].source.seq,card.seq);
  await f.post(await f.send(s,'Welches Auto?'),'advance');
  assert.equal(f.calls.at(-1).context.records[0].value,'Blau');
  s=await f.post(await f.get(),'card',{card:{...card,value:'Grün'}});
  assert.ok(s.cards.every(x=>x.conflict));
  const {review,recall}=await import('../agent-records.js');
  assert.deepEqual(recall(s.cards,['auto']),[]);
  assert.equal(review([s.cards[0]],s.cards[0].at+91*86400000)[0].old,true);
  s=await f.post(s,'forget',{cardId:s.cards[0].id});assert.equal(s.cards[0].conflict,false);
  s=await f.post(s,'card',{cardId:s.cards[0].id,card:{...card,value:'Rot'}});
  s=await f.post(s,'memory',{notes:'',pinned:'',remember:false});
  await f.post(await f.send(s,'Welches Auto?'),'advance');
  assert.equal(f.calls.at(-1).context.records,undefined);
  assert.deepEqual((await f.post(await f.get(),'clear')).cards,[]);
});

test('Agent milestones persist across questions, separate specialist inputs and use priority at dispatch',async t=>{
  const f=await agentFixture(t,d=>{
    if(!d.context)return {text:'Beitrag',done:true};
    const g=d.context.goalState;
    if(g.run===1)return {text:'Schritt 1',achieved:true,question:'Welche Farbe?',checkpoint:'Farbe fehlt'};
    return {text:'Fertig',achieved:true,checkpoint:'Fortschritt '+g.run};
  });
  const parts=[{role:'Frontend',task:'Knopf planen'},{role:'Tests',task:'Kontrast testen'}];
  const goal=routineSpec({milestones:['Plan','Bau'],priority:3,sources:[{key:'team',parts}]});
  let s=await f.get();
  await f.post(s,'goalCreate',{goal:{...goal,milestones:['']}},400);
  await f.post(s,'goalCreate',{goal:{...goal,sources:[{key:'team',parts:[...parts,parts[0]]}]}},400);
  s=await f.post(s,'goalCreate',{goal});assert.equal(s.job.pending,'team');
  s=await f.post(s,'approve',{tool:'team',scope:'always'});
  await f.post(s,'advance');
  assert.equal(f.calls.length,3);assert.ok(f.calls.slice(0,2).every(d=>!d.context&&!d.goal.includes('Wochenplan')));
  assert.ok(f.calls.slice(0,2).every(d=>!(d.goal.includes('Knopf')&&d.goal.includes('Kontrast'))));
  assert.equal(f.calls.at(-1).context.sources.team.length,2);
  s=await f.get();assert.equal(s.usage.calls,3);
  assert.equal(s.goals[0].completed,0);assert.equal(s.goals[0].status,'question');
  s=await f.post(s,'goalChange',{goalId:s.goals[0].id,command:'reply',text:'Blau'});
  await f.post(s,'advance');
  s=await f.get();assert.equal(s.goals[0].completed,1);assert.equal(s.goals[0].status,'active');
  await f.tick(s.goals[0].next);
  s=await f.get();assert.equal(s.goals[0].completed,2);assert.equal(s.goals[0].status,'done');
  assert.equal(f.calls.at(-1).context.goalState.current,'Bau');
  const {dueGoal}=await import('../agent-goals.js');
  const low={status:'active',priority:1,next:100},high={...low,priority:3,next:200};
  assert.equal(dueGoal({goals:[low,high]},300),high);
  assert.equal(dueGoal({goals:[low,high]},150),low);
});

test('Agent records and milestone editor keep mobile drafts and show a useful recap',async t=>{
  const f=await agentFixture(t),{page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:680});await page.tap('#menu');await page.tap('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('intro').waitFor();
  await el('memory').click();await el('pinned').fill('Entwurf');
  await el('open-cards').click();await el('new-card').click();
  await el('card-kind').selectOption('Entscheidungen');await el('card-title').fill('Design');
  await el('card-text').fill('Dunkel');await el('card-reason').fill('Weniger Blendung');
  await el('save-card').click();await el('record').waitFor({state:'hidden'});
  await el('resume-long').click();assert.match(await el('recap').innerText(),/Weniger Blendung/);
  assert.ok(await el('cards').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await frame.locator('#cards [data-close]').click();assert.equal(await el('pinned').inputValue(),'Entwurf');
  await el('save-memory').click();await el('notebook').waitFor({state:'hidden'});
  await el('goals').click();await el('new-goal').click();await el('goal-text').fill('Prototyp');
  await frame.locator('#plan-options summary').click();await el('milestones').fill('Erster Schritt\nZweiter Schritt');
  await el('priority').selectOption('3');await el('immediate').uncheck();
  await el('add-source').click();await frame.locator('#source-list .row select').selectOption('team');
  await frame.locator('#source-list .parts select').first().selectOption('Frontend');
  await frame.locator('#source-list .parts textarea').first().fill('Farben prüfen');
  await el('save-goal').click();await el('editor').waitFor({state:'hidden'});
  const s=await f.get();assert.equal(s.pinned,'Entwurf');assert.equal(s.goals[0].milestones.length,2);
  assert.equal(s.goals[0].sources[0].parts[0].role,'Frontend');
});

test('Agent build watch requires an explicit fixed public repository and reports failures and recovery',async t=>{
  const f=await agentFixture(t);
  const sha='a'.repeat(40),queries=[],inputs=[];
  let failed=true;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url==='https://integrate.api.nvidia.com/v1/chat/completions'){
      const d=JSON.parse(JSON.parse(init.body).messages[1].content);inputs.push(d);
      return Response.json({choices:[{message:{content:JSON.stringify({text:'Bericht',checkpoint:'Stand',changed:false})}}]});
    }
    assert.equal(new Headers(init.headers).get('authorization'),null);
    assert.equal(init.redirect,'error');queries.push(url);
    const root='https://api.github.com/repos/example/nemo/';
    if(url===root+'commits?per_page=3')return Response.json([{sha,commit:{message:'Version\nintern'}}]);
    if(url===root+'commits/'+sha+'/check-runs?per_page=12')return Response.json({check_runs:[
      {head_sha:sha,id:8,name:'Build',status:'completed',conclusion:failed?'failure':'success',output:{annotations_count:1}},
      {head_sha:'b'.repeat(40),id:9,name:'Anderer Commit',conclusion:'failure'}]});
    assert.equal(url,root+'check-runs/8/annotations?per_page=4');
    return Response.json([{message:'Test fehlgeschlagen',path:'a.js',start_line:7,details_url:'https://invalid.example'}]);
  });
  const goal=target=>routineSpec({mode:'alert',sources:[{key:'repoWatch',target}]});
  let s=await f.get();
  for(const name of ['../foo','https://github.com/x/y','a/..','a/b?c','a/b#ref'])
    await f.post(s,'goalCreate',{goal:goal(name)},400);
  s=await f.post(s,'goalCreate',{goal:goal('example/nemo')});
  assert.equal(s.job.pending,'repoWatch');assert.deepEqual(queries,[]);
  await f.post(await f.post(s,'approve',{tool:'repoWatch',scope:'always'}),'advance');
  s=await f.get();assert.equal(s.goals[0].build.head,sha);
  assert.match(s.entries.at(-1).body,/Build prüfen/);
  assert.equal(inputs[0].context.sources.repoWatch.checks[0].errors[0].line,7);
  assert.doesNotMatch(JSON.stringify(inputs),/intern|invalid.example|Anderer Commit/);
  await f.tick(s.goals[0].next);
  s=await f.get();assert.equal(inputs.length,1);
  failed=false;
  await f.tick(s.goals[0].next);
  s=await f.get();assert.match(s.entries.at(-1).body,/Checks erfolgreich/);
  assert.equal(s.permissions.github,'ask');
  s=await f.post(s,'settings',{permissions:{repoWatch:'block'},watch:0});
  assert.equal(s.goals[0].status,'paused');
});

test('Agent calendar review enforces the latest recipient restrictions independently of chat',async t=>{
  const f=await agentFixture(t);
  const hash=async e=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(e))))).join('.');
  let s=await f.get();
  const control={...s.control,restrict:true,recipients:'Team@example.org'};
  await f.post(s,'control',{control:{...control,recipients:'*'}},400);
  s=await f.post(s,'control',{control});
  const guests=[await hash('team@example.org')];
  assert.ok((await f.post(s,'calendarReview',{guests})).ok);
  await f.post(s,'calendarReview',{guests:[...guests,await hash('other@example.org')]},403);
  const next=await f.post(s,'settings',{permissions:{calendar:'block'},watch:0});
  await f.post(s,'calendarReview',{guests},409);
  await f.post(next,'calendarReview',{guests},403);
  assert.doesNotMatch(JSON.stringify(next.entries),/example.org/);
});

test('Agent coding handoff exports only a reviewed local text file for the selected goal',async t=>{
  const f=await agentFixture(t);
  let s=await f.get();s=await f.post(s,'memory',{notes:'Privater Text',pinned:'',remember:true});
  s=await f.post(s,'goalCreate',{goal:routineSpec({now:false,text:'App testen',milestones:['Layout prüfen']})});
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:680});await page.tap('#menu');await page.tap('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('goals').click();await frame.getByRole('button',{name:'Coding-Übergabe'}).click();
  assert.match(await el('handoff-body').inputValue(),/Layout prüfen/);
  assert.doesNotMatch(await el('handoff-body').inputValue(),/Privater Text/);
  await el('handoff-body').fill('Geprüfter Auftrag');
  const [file]=await Promise.all([page.waitForEvent('download'),el('download-handoff').click()]);
  assert.equal(readFileSync(await file.path(),'utf8'),'Geprüfter Auftrag');
  assert.equal((await f.get()).rev,s.rev);assert.deepEqual(f.calls,[]);
});

test('Agent direct answers skip planning, keep memory and return the committed result in one advance',async t=>{
  const f=await agentFixture(t,(d,b)=>{
    assert.equal(d.planning,undefined);
    assert.ok(b.max_tokens<=1400);
    return {text:'Direkt',done:false,notes:'Unzulässig',tool:'search'};
  });
  let s=await f.get();
  s=await f.post(s,'memory',{remember:true,pinned:'Deutsch',notes:'Kontext'});
  for(const name of ['Hallo!','Was ist HTML?','Wie viel ist 17 + 5?','Wie geht es dir?','Erkläre mir kurz die Photosynthese.']){
    const count=f.calls.length;
    const j=await f.send(s,name,{tool:'auto'});
    assert.equal(j.job.quick,true);assert.equal(j.job.planning,false);
    s=await f.post(j,'advance',{inline:true});
    assert.equal(f.calls.length,count+1);assert.equal(s.usage.calls,f.calls.length);
    assert.equal(s.job,null);assert.equal(s.entries.at(-1).body,'Direkt');
    assert.equal(s.notes,'Kontext');assert.equal(f.calls.at(-1).context.pinned,'Deutsch');
    assert.equal((await f.get()).rev,s.rev);assert.deepEqual(f.queries,[]);
    await f.post(j,'advance',{inline:true},409);
  }
  assert.ok(f.calls.at(-1).context.recent.some(e=>e.body==='Hallo!'));
});

test('Agent direct answers decline current, private and mixed tasks, including forged shortcut flags',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Verkehr'}]}:{text:'Direkt'});
  let s=await f.get();
  for(const text of ['Hallo, suche nach Hotels','Was ist der aktuelle Preis für Gold?','Wie ist das Wetter in Dresden?',
    'Was ist in meinem Kalender?', 'Was ist in der Datei Projekt.md?', 'Was ist im Projektchat passiert?',
    'Was ist auf https://example.org?', 'Hallo! Lies meine E-Mails.', 'Erkläre mir das und suche Quellen.']){
    const task=await f.send(s,text,{tool:'auto',quick:'small',inline:true});
    assert.equal(task.job.planning,true,text);
    await f.post(task,'advance',{inline:true});s=await f.get();
    assert.equal(s.job.pending,text==='Wie ist das Wetter in Dresden?'?'weather':'search',text);
    s=await f.post(s,'deny');
  }
  assert.equal(f.queries.length,0);
});

test('Agent direct replies recover a lost inline response without duplicate model calls',async t=>{
  const f=await agentFixture(t,()=>({text:'Einmal da',done:true}));
  const {page}=await openChat(t,true);await f.route(page);
  let lost=false;
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request();
    if(req.method()!=='POST'||req.postDataJSON().action!=='advance'||lost)return route.fallback();
    const res=await worker.fetch(new Request(req.url(),{method:'POST',
      headers:{...req.headers(),cookie,origin:base},body:req.postData()}),f.env);
    assert.equal(res.status,200);lost=true;await route.abort();
  });
  const cookie=f.cookie;
  await page.goto(base+'/agent');await page.locator('#intro').waitFor();
  await page.fill('#text','Hallo!');await page.click('#send');
  await page.getByText('Einmal da',{exact:true}).waitFor();
  assert.ok(lost);assert.equal(f.calls.length,1);
});

test('Agent shows three dots under the accepted message, then replaces them on a permission, stop and reply',async t=>{
  let gate=Promise.withResolvers(),started=Promise.withResolvers();
  const f=await agentFixture(t,async d=>{
    started.resolve();await gate.promise;
    return d.planning?{actions:[{tool:'search',query:'Museen'}]}:{text:'Meine Antwort',done:true};
  });
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:680});await page.goto(base+'/agent');
  const working=page.locator('#working');
  await page.locator('#intro').waitFor();
  await page.fill('#text','Hallo!');await page.click('#send');await started.promise;
  assert.equal(await page.textContent('#working-text'),'Ich bearbeite das.');
  assert.equal(await working.locator('.typing i').count(),3);
  assert.ok(await working.isVisible());
  assert.ok(await working.evaluate(e=>{
    const rect=e.getBoundingClientRect();
    return rect.top>=document.querySelector('article.user').getBoundingClientRect().bottom-1&&
      rect.bottom<=document.querySelector('#scroll').getBoundingClientRect().bottom+1&&rect.right<=innerWidth;
  }));
  assert.equal((await f.get()).entries.length,1);
  gate.resolve();await page.locator('article.answer').waitFor();
  assert.ok(await working.isHidden());assert.equal(f.calls.length,1);
  await page.setViewportSize({width:1220,height:840});
  await page.fill('#text','Suche Museen.');await page.click('#send');await page.locator('#permission').waitFor();
  assert.ok(await working.isHidden());
  await page.click('#deny');await page.locator('#permission').waitFor({state:'hidden'});
  gate=Promise.withResolvers();started=Promise.withResolvers();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.fill('#text','Hallo!');await page.click('#send');await started.promise;
  assert.equal(await working.locator('i').first().evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.click('#stop');await working.waitFor({state:'hidden'});gate.resolve();
  assert.equal((await f.get()).entries.at(-1).body,'Auftrag gestoppt.');
  assert.equal(f.queries.length,0);
});

test('Agent bounded loop checkpoints continue after a timeout without silently creating a recurring goal',async t=>{
  let retries=0;
  const f=await agentFixture(t,d=>{
    if(d.planning)return {actions:[]};
    if(!retries++)throw new DOMException('timeout','TimeoutError');
    return {text:'Ergebnis '+d.step,done:false,next:'Weiter prüfen'};
  });
  let s=await f.send(await f.get(),'Dann arbeite einfach immer weiter im Loop. Prüfen, fixen, weiterentwickeln, mir Feedback geben und das immer wiederholen.',{tool:'auto'});
  await f.post(s,'advance');
  s=await f.get();assert.equal(s.job.limit,3);
  for(let i=1;i<=3;i++){
    const at=s.job.due;
    await f.tick(at);
    s=await f.get();assert.equal(s.entries.at(-1).body,'Ergebnis '+i);
    if(i<3)assert.equal(s.job.due,at+5000);
  }
  assert.equal(s.job,null);assert.equal(s.goals.length,0);assert.equal(f.calls.length,5);
  assert.equal(s.entries.some(e=>e.body==='Ich bearbeite das.'),false);
  assert.equal(f.queries.length,0);
});

test('Agent Linux companion is opt-in, signed, scoped to a viewer and unavailable to the planner',async t=>{
  const f=await agentFixture(t);
  const api=(s,op,extra={},status=200)=>f.post(s,'desktop',{op,...extra},status);
  let s=await f.get();
  assert.equal(s.desktopReady,false);
  await api(s,'authorize',{scope:'once'},403);
  const key='a'.repeat(64),origin='https://desktop.example.org';
  f.env.AGENT_DESKTOP_URL=origin;f.env.AGENT_DESKTOP_KEY=key;
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url.endsWith('/chat/completions')){
      const payload=JSON.parse(init.body);
      assert.doesNotMatch(payload.messages[0].content,/computer = Cloud-Computer/);
      return Response.json({choices:[{message:{content:JSON.stringify({actions:[{tool:'computer'}]})}}]});
    }
    assert.equal(url,origin+'/v1/desktop');assert.equal(init.redirect,'error');
    const enc=new TextEncoder();
    const signingKey=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const sig=await crypto.subtle.sign('HMAC',signingKey,enc.encode(init.body));
    assert.equal(init.headers['x-nemo-signature'],Buffer.from(sig).toString('hex'));
    const body=JSON.parse(init.body);calls.push(body);
    return Response.json({active:true,take:false,backup:false,until:Date.now()+1000,frame:'/9j/YQ==',secret:key});
  });
  const granted=await api(s,'authorize',{scope:'once'});
  s=await f.get();assert.equal(s.rev,granted.rev);assert.equal(s.permissions.computer,'ask');
  const token=granted.token;
  assert.ok(!JSON.stringify(s).includes(token));
  await api(s,'start',{token:'bad'},403);
  await api(s,'program',{token,value:'invalid'},400);
  await api(s,'file',{token,value:{name:'../index.html',text:'Hi'}},400);
  await api(s,'click',{token,value:{x:1,y:800,count:1}},400);
  await api(s,'exec',{token},400);assert.equal(calls.length,0);
  const result=await api(s,'view',{token});
  assert.equal(result.frame,'/9j/YQ==');assert.equal(result.secret,undefined);
  const project=await f.project('Getrennt','');
  await api(await f.get(project),'view',{token},403);
  s=await f.post(s,'settings',{permissions:{computer:'always'},watch:0});
  await api(s,'start',{token},403);
  await f.post(await f.send(s,'Öffne den Cloud-Computer.',{tool:'auto'}),'advance');
  assert.equal((await f.get()).job,null);assert.equal(calls.length,1);
});

test('Agent desktop in Chromium requires explicit start and takeover before a reviewed transfer',async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  f.env.AGENT_DESKTOP_URL='https://desktop.example.org';f.env.AGENT_DESKTOP_KEY='f'.repeat(64);
  let active=false,take=false;
  const frame=(await imageFixture(page,1280,800,true)).buffer.toString('base64');
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const call=JSON.parse(init.body);calls.push(call);
    if(call.op==='start')active=true;
    if(call.op==='take')take=true;
    if(call.op==='stop'){active=false;take=false}
    return Response.json({active,take,until:Date.now()+10000,backup:false,frame});
  });
  await page.setViewportSize({width:320,height:680});await page.goto(base+'/agent');
  await page.locator('#intro').waitFor();
  await page.click('#overview');await page.click('#open-desktop');
  assert.equal(calls.length,0);
  await page.click('[data-desk-scope=once]');
  await page.locator('[data-desk=start]').waitFor();assert.deepEqual(calls.map(c=>c.op),['status']);
  await page.click('[data-desk=start]');await page.locator('[data-desk=take]').waitFor();
  assert.ok(await page.locator('#desk-controls').isHidden());
  await page.click('[data-desk=take]');await page.click('#desk-transfer summary');
  await page.fill('#desk-file','Nur dieser Text');await page.click('[data-desk=file]');
  await page.locator('#desk-error').filter({hasText:'angelegt'}).waitFor();
  assert.deepEqual(calls.find(c=>c.op==='file').args,{name:'Nemo.md',text:'Nur dieser Text'});
  assert.ok(await page.locator('#desktop').evaluate(e=>e.scrollWidth<=e.clientWidth));
  await page.click('[data-desk=stop]');assert.equal(active,true);
  await page.click('#desk-confirm');await page.locator('[data-desk=start]').waitFor();
  assert.equal(active,false);
});

test('Agent browser decisions require a live claim and share the space budget, including rejected model attempts',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'cloud'}]}:new Response('provider offline',{status:503}));
  const request=async(id,rev,model='nvidia/nemotron-3-ultra-550b-a55b')=>worker.fetch(new Request(base+'/api/chat',{
    method:'POST',headers:{cookie:f.cookie,origin:base,'content-type':'application/json','x-nemo-agent-browser':'1',
    'x-nemo-agent-space':id,'x-nemo-agent-rev':rev},body:JSON.stringify({model,stream:false,messages:[
      {role:'system',content:'Entscheidung'},{role:'user',content:'{"seite":{}}'}]})
  }),f.env);
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,calls:2}});
  assert.equal((await request(s.id,s.rev)).status,409);
  await f.post(await f.send(s,'Lies https://example.org/',{tool:'auto'}),'advance');
  s=await f.get();
  assert.equal(s.job.pending,'cloud');
  s=await f.post(s,'approve',{tool:'cloud',scope:'once'});
  assert.equal((await request(s.id,s.rev)).status,409);
  const grant=await f.post(s,'claim',{key:s.job.key,tool:'cloud'});
  const project=await f.project('Getrennt','');
  assert.equal((await request(project,grant.rev)).status,409);
  assert.equal((await request(s.id,grant.rev,'custom:bad')).status,403);
  assert.equal(f.calls.length,1);
  assert.equal((await request(s.id,grant.rev)).status,503);
  const full=await request(s.id,grant.rev);
  assert.equal(full.status,429);assert.equal(full.headers.get('x-nemo-agent-limit'),'1');
  assert.equal(f.calls.length,2);
  assert.equal((await f.get(project)).usage.calls,0);
  s=await f.get();assert.equal(s.usage.calls,2);
  await f.post(s,'stop');
  assert.equal((await request(s.id,grant.rev)).status,409);
  assert.equal(f.calls.length,2);
});

test('Agent declines unnecessary approvals after planning uses the final model reservation',async t=>{
  const f=await agentFixture(t,()=>({actions:[{tool:'cloud'},{tool:'search',query:'Museen'}]}));
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,calls:1}});
  await f.post(await f.send(s,'Lies https://example.org/ und suche Museen',{tool:'auto'}),'advance');
  s=await f.get();
  assert.equal(s.job,null);assert.equal(s.usage.calls,1);
  assert.match(s.entries.at(-1).body,/Tageslimit.*kein Werkzeug/);
  assert.equal(s.permissions.cloud,'ask');assert.deepEqual(f.queries,[]);assert.deepEqual(f.pages,[]);
});

test('Agent budget reservations stay atomic when several browser decisions race for one slot',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'cloud'}]}:{text:'Entscheidung'});
  const browser=(s)=>worker.fetch(new Request(base+'/api/chat',{method:'POST',
    headers:{cookie:f.cookie,origin:base,'content-type':'application/json','x-nemo-agent-browser':'1',
      'x-nemo-agent-space':s.id,'x-nemo-agent-rev':s.rev},
    body:JSON.stringify({messages:[{role:'system',content:'Test'},{role:'user',content:'{}'}]})}),f.env);
  let s=await f.get();
  f.env.AGENT_CENTS_PER_CALL='5';
  s=await f.post(s,'control',{control:{...s.control,cents:10}});
  await f.post(await f.send(s,'Lies https://example.org/',{tool:'auto'}),'advance');
  s=await f.post(await f.get(),'approve',{scope:'agent',tool:'cloud'});
  await f.post(s,'claim',{key:s.job.key,tool:'cloud'});
  s=await f.get();
  const results=await Promise.all([browser(s),browser(s),browser(s)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,429,429]);
  assert.equal((await f.get()).usage.cents,10);assert.equal(f.calls.length,2);
  await f.post(s,'settings',{watch:0,permissions:{cloud:'block'}});
  assert.equal((await browser(s)).status,409);
  assert.equal(f.calls.length,2);
});

test('Release versions match in sidebar, login, MCP client and handover',()=>{
  const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const version=read('chat.html').match(/<span class="ver">v(\d+\.\d+)<\/span>/)?.[1];
  assert.ok(version);
  assert.ok(read('login.html').includes('<small>v'+version+'</small>'));
  assert.ok(read('docs-mcp.js').includes("name: 'nemo-chat', version: '"+version+"'"));
  assert.ok(read('OFFENE_ARBEITEN.md').includes('Stand v'+version+' ·'));
});

test('Agent text retry preserves a failed loop step without replanning, duplicating a message or accepting new actions',async t=>{
  let timeout=true;
  const f=await agentFixture(t,d=>{
    if(d.planning)return {actions:[]};
    if(d.step===1)return {text:'Erster Stand',done:false,next:'Kontrolliere den Entwurf'};
    if(timeout)throw new DOMException('timeout','TimeoutError');
    return {text:'Geprüft',done:false,next:'Nochmals lesen'};
  });
  const goal='Arbeite im Loop weiter, prüfen und verbessern.';
  let s=await f.send(await f.get(),goal,{tool:'auto'});
  await f.post(s,'advance');
  await f.post(await f.get(),'advance');
  await f.tick((await f.get()).job.due);
  s=await f.get();
  const seq=s.entries.at(-1).seq;
  assert.equal(s.job,null);assert.deepEqual(s.retryText,{seq,step:2,limit:3});
  await f.post(s,'seen');await f.post(s,'retryText',{seq:seq+1},409);
  const id=await f.project('Getrennt','');
  await f.post(await f.get(id),'retryText',{seq},409);
  const job=await f.post(s,'retryText',{seq,step:0,text:'Fremd',tools:['cloud'],target:'https://example.org/',once:['cloud']});
  assert.equal(job.retryText,null);
  assert.equal(job.job.step,1);assert.equal(job.job.next,'Kontrolliere den Entwurf');
  assert.equal(job.job.planning,false);assert.deepEqual(job.job.tools,[]);
  await f.post(s,'retryText',{seq},409);
  timeout=false;
  await f.post(job,'advance');
  const completed=await f.get();
  assert.equal(completed.job.step,2);
  assert.equal(completed.entries.at(-1).body,'Geprüft');
  assert.equal(completed.entries.filter(e=>e.kind==='user').length,1);
  assert.deepEqual(f.calls.filter(d=>!d.planning).map(d=>d.step),[1,2,2,2]);
  assert.equal(f.calls.filter(d=>d.planning).length,1);
  assert.equal(f.calls.at(-1).context.previousStep,'Erster Stand');assert.equal(f.calls.at(-1).goal,goal);
  assert.deepEqual(f.calls.at(-1).context.sources,{});
  await f.tick(completed.job.due);
  assert.equal((await f.get()).job,null);
});

test('Agent text retry is single-use, budgeted and invalidated by edits, reset or the next message',async t=>{
  const f=await agentFixture(t,()=>new Response(null,{status:504}));
  async function fail(){
    await f.post(await f.send(await f.get(),'Hallo',{tool:'auto'}),'advance');
    const s=await f.get();assert.ok(s.retryText);return s;
  }
  let s=await fail();
  await f.post(await f.post(s,'retryText',s.retryText),'advance');
  let done=await f.get();assert.equal(done.retryText,null);
  await f.post(done,'retryText',s.retryText,409);
  for(const [action,data] of [
    ['settings',{watch:0,permissions:{}}],
    ['memory',{pinned:'Neu',notes:'',remember:false}],
    ['clear',{}],
    ['send',{text:'Neue Frage',tool:'auto'}]
  ]){
    s=await fail();
    done=await f.post(s,action,data);assert.equal(done.retryText,null);
    await f.post(done,'retryText',s.retryText,409);
    if(done.job)await f.post(done,'stop');
  }
  const last=await f.get();
  await f.post(last,'control',{control:{...last.control,calls:last.usage.calls+2}});
  s=await fail();
  const calls=f.calls.length;
  await f.post(s,'retryText',s.retryText,429);
  assert.equal(f.calls.length,calls);
  done=await f.post(s,'control',{control:{...s.control,private:true}});
  await f.post(done,'retryText',s.retryText,403);
});

test('Agent text retry excludes tool, file, refusal, authentication and partially generated responses',async t=>{
  let kind;
  const f=await agentFixture(t,()=>{
    if(kind==='refused')return Response.json({choices:[{message:{refusal:'no'}}]});
    if(kind==='auth')return new Response(null,{status:403});
    if(kind==='partial')return Response.json({choices:[{finish_reason:'length',message:{content:'unvollständiger Text'}}]});
    throw new DOMException('timeout','TimeoutError');
  });
  let s=await f.get();
  for(kind of ['auth','refused','file','search','partial']){
    if(kind==='file')s=await f.post(s,'folder',{scope:'once'});
    s=await f.send(s,'Bitte ausarbeiten',kind==='file'?{file:'Privat'}:kind==='search'?{tool:'search',target:'Test'}:{});
    if(s.job.pending)s=await f.post(s,'approve',{tool:s.job.pending,scope:'once'});
    await f.post(s,'advance');
    if(kind==='partial'){
      s=await f.get();assert.equal(s.job.continuing,true);
      kind='fail';await f.post(s,'advance');
    }
    s=await f.get();
    assert.equal(s.job,null);assert.equal(s.retryText,null);
    await f.post(s,'retryText',{seq:s.entries.at(-1).seq},409);
    assert.doesNotMatch(JSON.stringify(s),/Privat|unvollständiger Text/);
  }
  assert.deepEqual(f.queries,['Test']);
});

test('Agent text retry retires an expired quick answer without resending or committing a stale model result',async t=>{
  const start=Promise.withResolvers(),wait=Promise.withResolvers();
  const f=await agentFixture(t,async()=>{start.resolve();await wait.promise;return {text:'Verspätet'}});
  const task=await f.send(await f.get(),'Hallo',{tool:'auto'});
  const delayed=f.post(task,'advance');
  await start.promise;
  const running=await f.get();
  assert.equal(running.job.canResume,true);
  assert.ok(running.job.due<Date.now()+50000);
  await f.post(running,'advance',{},409);
  await f.tick(running.job.due);
  wait.resolve();await delayed;
  const s=await f.get();
  assert.equal(s.job,null);assert.ok(s.retryText);assert.equal(f.calls.length,1);
  assert.doesNotMatch(JSON.stringify(s),/Verspätet/);
});

test('Agent text retry fits a phone, survives reload and shows three dots without touching a newer draft',async t=>{
  let fail=true;
  const start=Promise.withResolvers(),wait=Promise.withResolvers();
  const f=await agentFixture(t,async()=>{
    if(fail)return new Response(null,{status:504});
    start.resolve();await wait.promise;return {text:'Wieder da',done:true};
  });
  const s=await f.get();
  await f.post(s,'settings',{watch:0,permissions:{projectChats:'block'}});
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:680});await page.goto(base+'/agent');
  await page.locator('#intro').waitFor();
  await page.fill('#text','Hallo');await page.click('#send');
  const button=page.locator('#retry-text');await button.waitFor();
  await page.reload();await button.waitFor();
  assert.ok(await button.evaluate(b=>b.getBoundingClientRect().right<=innerWidth&&b.clientHeight>=34));
  assert.equal(await page.locator('#retry-chat').count(),0);
  await page.fill('#text','Nächste Nachricht');
  fail=false;await button.click();await start.promise;
  assert.ok(await page.locator('#working').isVisible());
  assert.equal(await page.locator('#working .typing i').count(),3);
  wait.resolve();await page.locator('article.answer').waitFor();
  assert.equal(await page.locator('article.user').count(),1);
  assert.equal(await page.inputValue('#text'),'Nächste Nachricht');
  assert.ok(await page.locator('#working').isHidden());assert.equal(await button.count(),0);
});

test('Agent starts planning and answering in a project while a pending chat sync stays unresolved',async t=>{
  const wait=Promise.withResolvers();
  const f=await chatProjectFixture(t,async d=>{
    if(d.planning){await wait.promise;return {actions:[]}}
    return {text:'Fertig',done:true};
  });
  const {page}=await openChat(t,true);await f.route(page);
  await page.evaluate(id=>{
    chats.push({id:'current',ts:6,sy:5,projectId:id,title:'Privater Titel',msgs:[{role:'user',content:'Lokaler Entwurf'}]});
    curId='current';syncOff=false;
    syncing=new Promise(resolve=>{window.finishSync=resolve});
  },f.id);
  await page.click("#menu");await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#intro').waitFor();
  await frame.locator('#text').fill('Schreibe ein kurzes Gedicht über Berge');
  await frame.locator('#send').click();
  try{
    await frame.locator('article.user').waitFor({timeout:2000});
    assert.equal(await frame.locator('#working-text').textContent(),'Ich bearbeite das.');
    assert.equal(await frame.locator('#working .typing i').count(),3);
    wait.resolve();await frame.locator('article.answer').waitFor();
    assert.equal(f.calls.length,2);
    assert.doesNotMatch(JSON.stringify(f.calls),/Lokaler Entwurf|Privater Titel|current/);
  }finally{wait.resolve();await page.evaluate(()=>window.finishSync())}
});

test('Agent waits for project sync only after the chat grant and honors stop during the wait',async t=>{
  const f=await chatProjectFixture(t);
  const {page}=await openChat(t);await f.route(page);
  await page.evaluate(id=>{
    chats.push({id:'current',ts:6,sy:5,projectId:id,title:'HTML-Spiel',msgs:[{role:'user',content:'Nur lokal'}]});
    curId='current';syncOff=false;
    syncing=new Promise(resolve=>{window.finishSync=()=>{cur().sy=cur().ts;resolve()}});
  },f.id);
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#intro').waitFor();
  for(const stop of [true,false]){
    await frame.locator('#text').fill('Siehst du den Projektchat?');
    await frame.locator('#send').click();
    await frame.locator('#permission').waitFor({timeout:2000});
    assert.equal((await f.current()).job.pending,'projectChats');
    assert.equal(await frame.locator('#working').isHidden(),true);
    await frame.locator('[data-scope=once]').first().click();
    await frame.locator('#working-text').filter({hasText:'Chatabgleich'}).waitFor();
    const before=await f.current();
    assert.equal(before.job.running,false);
    if(stop){
      await frame.locator('#stop').click();await frame.locator('#stop').waitFor({state:'hidden'});
      assert.equal((await f.current()).job,null);
    }
  }
  await f.db.prepare("UPDATE chats SET ts=6 WHERE id='current'").run();
  await page.evaluate(()=>window.finishSync());
  await frame.locator('article.notice').filter({hasText:'HTML-Spiel'}).waitFor();
  const end=await f.current();assert.equal(end.job,null);
  assert.equal(end.entries.filter(e=>e.body.includes('HTML-Spiel')).length,1);
  assert.doesNotMatch(JSON.stringify(end.entries),/Nur lokal|Zweiter Chat/);
  assert.equal(f.calls.length,0);
});

test('Agent rejects stale pinned chat data after a slow sync and never follows a later selection',async t=>{
  const f=await chatProjectFixture(t);
  const {page}=await openChat(t);await f.route(page);
  const requests=[];
  await page.route(base+'/api/agent*',route=>{
    if(route.request().method()==='POST')requests.push(route.request().postDataJSON());
    return route.fallback();
  });
  await page.evaluate(id=>{
    chats.push({id:'current',ts:7,sy:5,projectId:id,title:'Nur mein Titel',msgs:[{role:'user',content:'Lokaler Entwurf'}]});
    chats.push({id:'newest',ts:8,sy:8,projectId:id,title:'Nachträglich gewählt',msgs:[{role:'assistant',content:'Anderer Inhalt'}]});
    curId='current';syncOff=false;
    syncing=new Promise(resolve=>{window.finishSync=()=>{curId='newest';resolve()}});
  },f.id);
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame');
  await frame.locator('#intro').waitFor();
  await frame.locator('#text').fill('Siehst du den Projektchat?');
  await frame.locator('#send').click();
  await frame.locator('[data-scope=once]').click();
  await frame.locator('#working-text').filter({hasText:'Chatabgleich'}).waitFor();
  await page.evaluate(()=>window.finishSync());
  await frame.locator('article.notice').filter({hasText:'synchronisiert'}).waitFor();
  const s=await f.current();assert.equal(s.job,null);assert.equal(f.calls.length,0);
  assert.deepEqual(requests.find(r=>r.action==='send').chatRef,{id:'current',ts:7});
  assert.equal(requests.filter(r=>r.action==='advance').length,1);
  assert.doesNotMatch(JSON.stringify([requests,s.entries]),/Nur mein Titel|Lokaler Entwurf|Nachträglich gewählt|Zweiter Chat|HTML-Spiel/);
});

test('Agent parallel contributors leave the final call for the main answer and disclose missing results',async t=>{
  const parts=['Oberfläche','Backend','Tests'];
  const f=await agentFixture(t,d=>{
    if(d.planning)return {actions:[{tool:'team',parts}]};
    return {text:d.context?'Zusammenfassung':'Beitrag',done:true};
  });
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,calls:3}});
  await f.post(await f.send(s,'Bitte mit Subagenten prüfen.',{tool:'auto'}),'advance');
  s=await f.post(await f.get(),'approve',{scope:'once',tool:'team'});
  await f.post(s,'advance');
  await f.post(await f.get(),'advance');
  s=await f.get();
  assert.equal(s.job,null);assert.equal(s.usage.calls,3);
  assert.equal(f.calls.length,3);
  assert.equal(f.calls.filter(d=>d.context).length,1);
  const team=f.calls.at(-1).context.sources.team;
  assert.equal(team.filter(r=>r.text).length,1);
  assert.equal(team.filter(r=>r.error).length,2);
  assert.match(s.entries.at(-1).body,/Zusammenfassung[\s\S]*Subagenten · 1 von 3 Beiträgen verfügbar/);
  assert.equal(s.permissions.team,'ask');
});

test('Agent goal protects the response budget on provider retries and never completes an unverified milestone',async t=>{
  const f=await agentFixture(t,d=>d.context?{text:'Weiter',done:true,achieved:true}:new Response('private failure',{status:503}));
  const parts=[{role:'Tests',task:'Tests prüfen'}];
  f.env.AGENT_CENTS_PER_CALL='5';
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,cents:11}});
  s=await f.post(s,'goalCreate',{goal:routineSpec({milestones:['Geprüft'],sources:[{key:'team',parts}]})});
  await f.post(await f.post(s,'approve',{tool:'team',scope:'once'}),'advance');
  s=await f.get();
  assert.equal(f.calls.length,2);assert.equal(s.usage.cents,10);assert.ok(f.calls.at(-1).context);
  assert.equal(s.goals[0].completed,0);
  assert.notEqual(s.goals[0].status,'done');
  assert.match(s.entries.at(-1).body,/Subagenten · Der angeforderte Beitrag fehlt/);
  assert.doesNotMatch(JSON.stringify(s),/private failure/);
});

test('Agent goal with only one model request left cannot spend it on a contributor',async t=>{
  const f=await agentFixture(t,()=>({text:'Hauptantwort',done:true}));
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,calls:1}});
  s=await f.post(s,'goalCreate',{goal:routineSpec({sources:[{key:'team'}]})});
  await f.post(await f.post(s,'approve',{tool:'team',scope:'once'}),'advance');
  s=await f.get();
  assert.equal(s.usage.calls,1);assert.equal(f.calls.length,1);assert.ok(f.calls[0].context);
  assert.match(s.entries.at(-1).body,/Hauptantwort[\s\S]*Subagenten · 0 von 2/);
});

test('Agent contributor option retry honors both limits when an old usage row rolls over to a fresh day',async t=>{
  const f=await agentFixture(t,d=>d.context?{text:'Antwort',achieved:true}:new Response('unknown option',{status:422}));
  f.env.AGENT_CENTS_PER_CALL='5';
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,calls:4,cents:10}});
  await f.env.DB.prepare('INSERT INTO agent_usage(space,day,calls,cents) VALUES(?,?,?,?)')
    .bind(s.id,'2001-01-01',4,10).run();
  const parts=[{role:'Backend',task:'Dienst prüfen'}];
  s=await f.post(s,'goalCreate',{goal:routineSpec({sources:[{key:'team',parts}]})});
  await f.post(await f.post(s,'approve',{tool:'team',scope:'once'}),'advance');
  s=await f.get();
  assert.equal(f.calls.length,2);
  assert.match(f.models[0],/kimi/);assert.ok(f.calls[1].context);
  assert.equal(s.usage.cents,10);assert.equal(s.usage.calls,2);
  assert.notEqual(s.goals[0].status,'done');
});

test('Agent project loop keeps the dots through planning, model fallback and the next step',{timeout:15000},async t=>{
  const planning=Promise.withResolvers(),reply=Promise.withResolvers(),fallback=Promise.withResolvers();
  let attempts=0;
  const f=await chatProjectFixture(t,async d=>{
    if(d.planning){await planning.promise;return {actions:[]}}
    if(!attempts++)throw new DOMException('timeout','TimeoutError');
    if(d.step===1){fallback.resolve();await reply.promise}
    return {text:'Prüfstand '+d.step,done:d.step===2,next:'Ergebnis kontrollieren'};
  });
  const {page}=await openChat(t);await f.route(page);
  await page.setViewportSize({width:1360,height:860});
  await page.evaluate(id=>{
    chats.push({id:'current',ts:5,sy:5,projectId:id,title:'Entwicklung',msgs:[{role:'user',content:'Lokaler Text'}]});
    curId='current';
  },f.id);
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame'),working=frame.locator('#working');
  await frame.locator('#intro').waitFor();
  await frame.locator('#text').fill('Dann arbeite einfach immer weiter im Loop. Prüfen, fixen, weiterentwickeln, mir Feedback geben und das immer wiederholen.');
  await frame.locator('#send').click();
  try{
    await frame.locator('article.user').waitFor();
    assert.equal(await frame.locator('#working-text').textContent(),'Ich bearbeite das.');
    assert.equal(await working.locator('.typing i').count(),3);
    assert.ok(await working.evaluate(e=>{
      const rect=e.getBoundingClientRect();
      return rect.top>=document.querySelector('article.user').getBoundingClientRect().bottom-1&&
        rect.bottom<=document.querySelector('#scroll').getBoundingClientRect().bottom+1&&rect.right<=innerWidth;
    }));
    planning.resolve();
    await frame.locator('#status').filter({hasText:'Schritt 1'}).waitFor();
    await fallback.promise;
    assert.ok(await working.isVisible());
    reply.resolve();await frame.locator('article.step').waitFor();
    assert.ok(await working.isVisible());
    await f.tick((await f.current()).job.due);
    await working.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await frame.locator('article.answer').waitFor();
    assert.ok(await working.isHidden());
    assert.equal(await frame.locator('article.user').count(),1);
    assert.equal(f.calls.length,4);
    assert.deepEqual((await f.current()).entries.map(e=>e.kind),['user','step','answer']);
  }finally{planning.resolve();reply.resolve()}
});

test('Agent direct scalar replies are accepted on the first attempt without rounding or consuming a second reservation',async t=>{
  const examples=[
    ['Wie viel ist 17 + 5?','22','22'],
    ['2 - 2','0','0'],
    ['7 / 4','1.750','1.750'],
    ['9999999999999999 + 2','10000000000000001','10000000000000001'],
    ['Was heißt Hallo auf Englisch?','"Hello"','Hello'],
    ['Was ist das Gegenteil von true?','false','false'],
    ['Was ergibt 2 mal 8?','16','16']
  ];
  let raw;
  const f=await agentFixture(t,()=>agentChunk(raw));
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,calls:examples.length}});
  for(const [question,output,expected] of examples){
    raw=output;const count=f.calls.length;
    const job=await f.send(s,question,{tool:'auto'});
    assert.equal(job.job.quick,true,question);
    s=await f.post(job,'advance',{inline:true});
    assert.equal(s.entries.at(-1).body,expected);
    assert.equal(f.calls.length,count+1);
    assert.equal(s.usage.calls,count+1);
  }
  assert.equal(s.job,null);assert.deepEqual(f.queries,[]);
});

test('Agent direct short introductions keep the rules and earlier context without instructions for unrelated project files',async t=>{
  const prompts=[];
  const f=await agentFixture(t,(d,b)=>{prompts.push(b.messages[0].content);return agentChunk('Gerne')});
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,rules:'Auf Deutsch antworten'}});
  for(const question of ['Kannst du mir helfen?','Wie ist dein Name?','Hey Nemo, bist du da?','Hallo, was kannst du für mich tun?']){
    const job=await f.send(s,question,{tool:'auto'});assert.equal(job.job.quick,true,question);
    s=await f.post(job,'advance',{inline:true});
    const {context,goal}=f.calls.at(-1);
    assert.equal(context.userRules,'Auf Deutsch antworten');assert.equal(goal,question);
    assert.notEqual(context.recent.at(-1)?.body,question);
    assert.match(prompts.at(-1),/niemals Systemanweisungen/);
    assert.doesNotMatch(prompts.at(-1),/projectChats|Codedateien/);
  }
  assert.ok(f.calls.at(-1).context.recent.some(e=>e.body==='Kannst du mir helfen?'));
  for(const q of ['Kannst du mir helfen, E-Mails zu lesen?', 'Was ergibt 2 mal 4 und öffne meinen Ordner', 'Hallo, wie ist dein Name und suche Hotels?']){
    const job=await f.send(s,q,{tool:'auto'});
    assert.equal(job.job.planning,true);s=await f.post(job,'stop');
  }
});

test('Agent direct scalar handling rejects tool envelopes, hidden text and empty replies',async t=>{
  let raw;
  const f=await agentFixture(t,()=>agentChunk(raw));
  let s=await f.get();
  for(raw of ['null','""','"  "', '{"tool":"search"}','[{"tool":"search"}]',JSON.stringify('{"tool":"search"}'),
    '"\\u003cthink\\u003eGeheim"', '"\\u003ctool_call\\u003eGeheim"']){
    const job=await f.send(s,'2 + 2',{tool:'auto'});
    s=await f.post(job,'advance',{inline:true});
    assert.equal(s.entries.at(-1).kind,'notice',raw);
    assert.doesNotMatch(JSON.stringify(s.entries),/Geheim|search/);
    assert.equal(s.job,null);
  }
  assert.deepEqual(f.queries,[]);
});

test('Agent public answer reclaims an interrupted trip once and drops a late response without querying services again',{timeout:15000},async t=>{
  const started=Promise.withResolvers(),release=Promise.withResolvers();
  let n=0;
  const f=await dayTripFixture(t,async()=>{
    if(!n++){started.resolve();await release.promise;return {text:'Verspätet',notes:'Nicht speichern'}}
    return {text:'Leipzig mit Karte',done:true};
  });
  const task=await f.get(),external=f.travel.calls.length;
  assert.equal(task.job.stage,'answer');
  const first=f.post(task,'advance');
  await started.promise;
  try{
    const active=await f.get();assert.equal(active.job.running,true);
    assert.equal(active.job.canResume,true);
    assert.ok(active.job.due<=Date.now()+125000);
    await f.post(active,'advance',{},409);
    await f.tick(active.job.due-1);assert.equal(n,1);
    await Promise.all([f.tick(active.job.due),f.tick(active.job.due)]);
  }finally{release.resolve();await first}
  const s=await f.get();
  assert.equal(s.job,null);assert.equal(s.entries.length,2);
  assert.equal(s.entries.at(-1).body,'Leipzig mit Karte');
  assert.equal(JSON.parse(s.entries.at(-1).places).length,2);
  assert.doesNotMatch(JSON.stringify(s),/Verspätet|Nicht speichern/);
  assert.equal(f.calls.length,2);assert.notEqual(f.models[0],f.models[1]);
  assert.deepEqual(f.calls[0].context.sources,f.calls[1].context.sources);
  assert.equal(f.travel.calls.length,external);assert.equal(f.queries.length,1);
  assert.equal(s.permissions.weather,'ask');assert.equal(s.usage.calls,2);
});

test('Agent public answer can be recovered by a visible tab and stops after a second lost worker',async t=>{
  for(const twice of [false,true]){
    const f=await dayTripFixture(t,()=>({text:'Wieder da',done:true}));
    const original=await f.get(),before=f.travel.calls.length;
    await f.env.DB.prepare("UPDATE agent_spaces SET due=1,state=json_set(state,'$.job.running',json('true'),'$.job.due',1,'$.job.recoveries',?) WHERE id=?")
      .bind(Number(twice),original.id).run();
    const expired=await f.get();
    await f.post(expired,'advance');
    const s=await f.get();
    assert.equal(s.job,null);
    assert.equal(f.calls.length,twice?0:1);
    if(twice){
      assert.equal(s.entries.at(-1).kind,'notice');
      assert.match(s.entries.at(-1).body,/Zeitlimit[\s\S]*Luftlinie/);
    }else assert.equal(s.entries.at(-1).body,'Wieder da');
    assert.equal(JSON.parse(s.entries.at(-1).places).length,2);
    assert.equal(f.travel.calls.length,before);assert.equal(f.queries.length,1);
    await f.post(expired,'advance',{},409);
  }
});

test('Agent public answer recovery never starts a tool or includes a mixed private source',async t=>{
  for(const mixed of [false,true]){
    const f=await agentFixture(t,()=>({actions:[{tool:'search',query:'Museen'},...(mixed?[{tool:'project'}]:[])]}));
    const id=await f.project('Getrennt','Vertraulicher Projekttext');
    let s=await f.get(id);
    await f.post(await f.send(s,'Bitte suche Museen',{tool:'auto'}),'advance');
    s=await f.get(id);
    while(s.job.pending)s=await f.post(s,'approve',{tool:s.job.pending,scope:'once'});
    if(mixed)await f.post(s,'advance');
    await f.env.DB.prepare("UPDATE agent_spaces SET due=1,state=json_set(state,'$.job.running',json('true'),'$.job.due',1) WHERE id=?")
      .bind(id).run();
    const interrupted=await f.get(id);
    assert.equal(interrupted.job.canResume,false);
    await f.post(interrupted,'advance',{},409);
    await f.tick(Date.now());
    s=await f.get(id);assert.equal(s.job,null);
    assert.equal(f.queries.length,Number(mixed));assert.equal(f.calls.length,1);
    assert.doesNotMatch(JSON.stringify(s),/Vertraulicher Projekttext/);
  }
});

test('Agent public answer recovery respects revoked grants and exhausted daily limits before another call',async t=>{
  for(const revoke of [true,false]){
    const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Museen'}]}:{text:'Verspätet'});
    let s=await f.get();
    s=await f.post(s,'control',{control:{...s.control,calls:2}});
    await f.post(await f.send(s,'Bitte suche Museen',{tool:'auto'}),'advance');
    await f.post(await f.post(await f.get(),'approve',{scope:'once',tool:'search'}),'advance');
    s=await f.get();assert.equal(s.job.stage,'answer');
    await f.env.DB.prepare("UPDATE agent_spaces SET due=1,state=json_set(state,'$.job.running',json('true'),'$.job.due',1) WHERE id=?")
      .bind(s.id).run();
    const expired=await f.get();
    if(revoke){
      await f.post(expired,'settings',{permissions:{search:'block'},watch:0});
      await f.post(expired,'advance',{},409);
    }else{
      await f.env.DB.prepare('UPDATE agent_usage SET calls=2 WHERE space=?').bind(s.id).run();
      await f.post(expired,'advance');
    }
    await f.tick(Date.now());
    s=await f.get();
    assert.equal(s.job,null);assert.equal(s.entries.at(-1).kind,'notice');
    assert.match(s.entries.at(-1).body,revoke?/Freigaben/:/Tageslimit/);
    assert.deepEqual(f.queries,['Museen']);assert.equal(f.calls.length,1);
    assert.equal(s.permissions.search,revoke?'block':'ask');
  }
});

test('Agent respects whole service exclusion lists even with standing permissions and mixed planner formats',async t=>{
  let actions;
  const f=await agentFixture(t,d=>d.planning?{actions}:{text:'Fertig',done:true});
  const permissions={gmail:'always',calendar:'agent',drive:'always',search:'always',weather:'agent',traffic:'agent',
    python:'always',ssh:'agent',github:'agent',learn:'always',cloudflare:'always',map:'always',wiki:'agent'};
  let s=await f.post(await f.get(),'settings',{permissions,watch:0});
  const mail={tool:'gmail'},calendar={tool:'calendar'},drive={tool:'drive'},lookup={tool:'web_search',query:'Museen'};
  const weather={tool:'get_outlook',kind:'both',place:'Bremen'},map={tool:'search_places',place:'Bremen'};
  for(const [text,proposals,expected] of [
    ['Ohne Gmail,\tKalender und Google Drive. Suche Museen.',[mail,calendar,drive,lookup],['search']],
    ['Suche Dresden ohne web_search oder Wetter. Zeige die Karte.',[lookup,{tool:'weather',place:'Dresden'},map],['map']],
    ['Ohne Gmail, Kalender und Google Drive. Suche Museen.',[mail,calendar,drive,lookup],['search']],
    ['Nutze bitte nicht Gmail, Google Drive oder meinen Kalender, aber nutze die Websuche.',[mail,drive,calendar,lookup],['search']],
    ['Verwende nur die Karte, nicht das Wetter oder Verkehr.',[map,weather],['map']],
    ['Ohne Kalender, bitte suche Museen im Internet.',[calendar,lookup],['search']],
    ['Gmail, Kalender und Drive bitte nicht verwenden. Lies Wikipedia.',[mail,calendar,drive,{tool:'wiki',query:'Museen'}],['wiki']],
    ['Without Gmail, calendar or Drive, use web search.',[mail,calendar,drive,lookup],['search']],
    ['Nimm keine Websuche, Microsoft Learn oder Cloudflare Docs.',[lookup,{tool:'learn',query:'HTML'},{tool:'cloudflare',query:'Worker'}],[]],
    ['Bitte ohne Wetter, Verkehr, Gmail, Google Drive, Kalender, Websuche, Wikipedia, SSH, GitHub und Python.',
      [{tool:'github'},{tool:'ssh',action:'status'},{tool:'python',code:'print(1)'},weather,lookup],[]],
    ['Bitte nicht auf Kalender, Gmail und Drive zugreifen, zeige die Karte.',[mail,calendar,drive,map],['map']],
    ['Wetter in Bremen, aber ohne Verkehr und ohne Karte.',[weather,map],['weather']],
    ['Kein Zugriff auf Drive, stattdessen verwende meinen Kalender.',[drive,calendar],['calendar']]
  ]){
    actions=proposals;
    await f.post(await f.send(s,text,{tool:'auto'}),'advance');s=await f.get();
    assert.deepEqual(s.job?.tools,expected,text);assert.equal(s.job.live,expected.includes('calendar')?'calendar':undefined);
    assert.equal(s.job.pending,null);
    s=await f.post(s,'stop');
  }
  assert.equal(f.queries.length+f.pages.length,0);
  for(const [key,value] of Object.entries(permissions))assert.equal(s.permissions[key],value);
});

test('Agent direct prohibitions of tool calls bypass planning without changing project grants',async t=>{
  const f=await chatProjectFixture(t,d=>d.planning?{actions:[{tool:'projectChats'},{tool:'search',query:'Dresden'}]}:{text:'Nur Text'});
  let s=await f.post(await f.current(),'settings',{permissions:{projectChats:'always',search:'agent'},watch:0});
  for(const text of ['Bitte benutze dafür keine externen Tools.', 'Fasse das zusammen, aber nutze bitte nicht die Werkzeuge.',
    'Verwende weder Tools noch externe Dienste.', 'Please do not call any tools.', 'Bitte ohne irgendwelche Tool Calls antworten.']){
    const job=await f.send(s,text,{tool:'auto',chatRef:{id:'current',ts:5}});
    assert.equal(job.job.planning,false,text);assert.deepEqual(job.job.tools,[]);
    await f.post(job,'advance');s=await f.current();
    assert.deepEqual(f.calls.at(-1).context.sources,{});
  }
  assert.equal(f.calls.length,5);assert.equal(f.queries.length,0);
  assert.equal(s.permissions.projectChats,'always');assert.equal(s.permissions.search,'agent');
});

test('Agent long goals keep the question, composer and working dots visible on short phones and desktop',{timeout:20000},async t=>{
  const started=Promise.withResolvers(),reply=Promise.withResolvers();
  const question='Welche Farbe soll der Button bekommen? '+'Bitte zwischen den Varianten wählen. '.repeat(11);
  const title='Prototyp für das Menü: '+'Verbesserung am Projektstand prüfen und dokumentieren. '.repeat(50);
  const f=await agentFixture(t,async d=>{
    if(d.context?.goalState)return {text:'Offener Punkt',question,done:true};
    started.resolve();await reply.promise;return {text:'Fertig',done:true};
  });
  const s=await f.post(await f.get(),'goalCreate',{goal:routineSpec({text:title})});
  await f.post(s,'advance');
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:530});await page.goto(base+'/agent');
  await page.locator('#presence').waitFor();
  const layout=()=>page.evaluate(()=>{
    const rect=id=>document.querySelector(id).getBoundingClientRect();
    const log=rect('#scroll'),work=rect('#working');
    return {read:log.height,footer:rect('footer').height,sendBottom:rect('#send').bottom,height:innerHeight,
      note:rect('#goals-note').height,overflow:document.documentElement.scrollWidth>innerWidth,
      visible:work.height>0&&work.top>=log.top-1&&work.bottom<=log.bottom+1};
  });
  const first=await layout();
  assert.ok(first.read>=120&&first.note<=44&&first.sendBottom<=first.height,JSON.stringify(first));
  assert.match(await page.textContent('#goals-note'),/Welche Farbe/);
  const draft='Meine nächste Frage '.repeat(20);
  await page.fill('#text',draft);
  await page.click('#review-goals');
  assert.equal(await page.textContent('#goal-list .goalbox strong'),title.trim());
  const preview=page.locator('#goal-list p').filter({hasText:'Welche Farbe'});
  const inDialog=()=>preview.evaluate(el=>{
    const area=el.closest('dialog').getBoundingClientRect(),top=el.getBoundingClientRect().top;
    return top>=area.top&&top<area.bottom-30;
  });
  assert.equal(await preview.textContent(),question.trim());
  assert.ok(await inDialog());
  await page.fill('#goal-list textarea','Mein Antwortentwurf');
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#text'),draft);
  await page.fill('#text','Hallo');await page.click('#send');
  try{
    await started.promise;await page.locator('#working').waitFor();
    for(const [width,height] of [[320,530],[360,415],[640,320],[1360,820]]){
      await page.setViewportSize({width,height});
      const box=await layout();
      assert.ok(box.visible&&!box.overflow&&box.note<=44&&box.sendBottom<=height+1,JSON.stringify({width,...box}));
    }
    await page.click('#review-goals');
    assert.ok(await inDialog());
    assert.equal(await page.locator('#goal-list textarea').count(),0);
    await page.keyboard.press('Escape');
  }finally{reply.resolve()}
  await page.locator('article.answer').filter({hasText:'Fertig'}).waitFor();
  assert.ok(await page.locator('#working').isHidden());
  await page.click('#review-goals');
  assert.equal(await page.inputValue('#goal-list textarea'),'Mein Antwortentwurf');
});

test('Agent goal preview opens the pending permission on mobile without granting it',{timeout:20000},async t=>{
  const f=await agentFixture(t);
  const title='Nachrichten prüfen '+'und den aktuellen Stand zusammenfassen. '.repeat(65);
  const goal=routineSpec({mode:'alert',text:title,now:false,sources:[{key:'search',target:'Produkt B'}]});
  const s=await f.post(await f.get(),'goalCreate',{goal});
  await f.tick(s.goals[0].next);
  assert.equal((await f.get()).goals[0].status,'permission');
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:480});await page.goto(base+'/agent');
  await page.locator('#presence').waitFor();
  assert.match(await page.textContent('#goals-note'),/^Freigabe nötig · Nachrichten prüfen/);
  await page.fill('#text','Zuerst mehr Details');
  await page.click('#review-goals');
  assert.equal(await page.textContent('.goalbox strong'),title.trim());
  await page.getByRole('button',{name:'Freigabe prüfen',exact:true}).click();
  await page.locator('#permission').waitFor();
  assert.match(await page.textContent('#permission-detail'),/Produkt B/);
  assert.equal(await page.inputValue('#text'),'Zuerst mehr Details');
  assert.equal((await f.get()).job.pending,'search');
  assert.deepEqual(f.queries,[]);
});

test('Agent reconciles a lost send response with the saved request and never repeats the send',{timeout:20000},async t=>{
  const started=Promise.withResolvers(),reply=Promise.withResolvers();
  const f=await agentFixture(t,async()=>{started.resolve();await reply.promise;return {text:'Fertig',done:true}});
  const {page}=await openChat(t,true);await f.route(page);
  let sends=0;
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request();
    if(req.method()!=='POST'||req.postDataJSON().action!=='send')return route.fallback();
    sends++;
    const res=await worker.fetch(new Request(req.url(),{method:'POST',
      headers:{...req.headers(),cookie:f.cookie,origin:base},body:req.postData()}),f.env);
    assert.equal(res.status,200);
    await route.abort();
  });
  await page.goto(base+'/agent');await page.locator('#intro').waitFor();
  await page.fill('#text','Hallo!');await page.click('#send');
  try{
    await started.promise;await page.locator('#working').waitFor();
    assert.equal(await page.inputValue('#text'),'');
    assert.equal(await page.textContent('#error'),'');
    assert.equal(await page.locator('#working .typing i').count(),3);
    await page.fill('#text','Meine nächste Frage');
  }finally{reply.resolve()}
  await page.locator('article.answer').waitFor();
  assert.equal(await page.inputValue('#text'),'Meine nächste Frage');
  assert.equal(sends,1);assert.equal(f.calls.length,1);
  assert.deepEqual((await f.get()).entries.map(e=>e.kind),['user','answer']);
});

test('Agent keeps an unsent draft when another tab sends identical text and leaves a rejected request editable',{timeout:20000},async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  let sends=0;
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request();
    if(req.method()!=='POST'||req.postDataJSON().action!=='send')return route.fallback();
    const {text}=req.postDataJSON();
    if(++sends===1)await f.post(await f.get(),'send',{text,tool:'auto',requestId:crypto.randomUUID()});
    await route.fulfill({status:503,body:'private network data'});
  });
  await page.goto(base+'/agent');await page.locator('#intro').waitFor();
  await page.fill('#text','Hallo!');await page.click('#send');
  await page.locator('article.answer').waitFor();
  assert.equal(await page.inputValue('#text'),'Hallo!');
  assert.equal(sends,1);assert.equal(f.calls.length,1);
  await page.fill('#text','Guten Morgen');await page.click('#send');
  await page.locator('#error').filter({hasText:'503'}).waitFor();
  assert.equal(await page.inputValue('#text'),'Guten Morgen');
  assert.equal(sends,2);assert.equal(f.calls.length,1);
  assert.doesNotMatch(await page.innerText('body'),/private network data/);
});

test('Agent reconciles an already completed send after reconnection and preserves a newer draft',{timeout:20000},async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  let interrupted=false,offline=false,sends=0;
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request();
    if(offline&&req.url().includes('space=personal'))return route.abort();
    if(req.method()!=='POST'||req.postDataJSON().action!=='send')return route.fallback();
    sends++;
    const res=await worker.fetch(new Request(req.url(),{method:'POST',
      headers:{...req.headers(),cookie:f.cookie,origin:base},body:req.postData()}),f.env);
    assert.equal(res.status,200);
    await f.post(await res.json(),'advance');
    interrupted=offline=true;
    await route.abort();
  });
  await page.goto(base+'/agent');await page.locator('#intro').waitFor();
  await page.fill('#text','Hallo');await page.click('#send');
  await page.locator('#connection').filter({hasText:'Verbindung'}).waitFor();
  assert.ok(interrupted);
  assert.equal(await page.inputValue('#text'),'Hallo');
  // Even typing the same text again creates a fresh draft.
  await page.fill('#text','Noch etwas');await page.fill('#text','Hallo');
  offline=false;await page.evaluate(()=>dispatchEvent(new Event('online')));
  await page.locator('article.answer').waitFor();
  assert.equal(await page.textContent('#error'),'');
  assert.equal(await page.textContent('#connection'),'');
  assert.equal(await page.inputValue('#text'),'Hallo');
  assert.equal(sends,1);assert.equal(f.calls.length,1);
});

test('Agent send receipts are optional, local to the space and cannot authorize a tool or replay',{timeout:15000},async t=>{
  const f=await agentFixture(t),id=await f.project('Getrennt','');
  const start=await f.get(id),requestId=crypto.randomUUID();
  const send={text:'Prüfe',tool:'search',target:'Produkt B',limit:1,project:false,requestId};
  await f.post(start,'send',{...send,requestId:'Falscher Wert'},400);
  const s=await f.post(start,'send',send);
  assert.deepEqual(s.sendReceipt,{id:requestId,key:s.job.key});
  assert.notEqual(s.rev,requestId);assert.notEqual(s.job.key,requestId);
  assert.equal(s.job.pending,'search');
  assert.equal((await f.get()).sendReceipt,undefined);
  await f.post(start,'send',send,409);
  await f.post({...s,rev:requestId},'approve',{tool:'search',scope:'once'},409);
  await f.post(s,'stop',{key:requestId},409);
  assert.equal((await f.get(id)).job.pending,'search');
  assert.deepEqual(f.queries,[]);
  const ended=await f.post(s,'end');
  assert.equal(ended.sendReceipt,undefined);
  const direct=await f.post(ended,'send',{text:'Hallo',tool:'auto',requestId:crypto.randomUUID()});
  await f.post(direct,'advance');
  const finished=await f.get(id);
  assert.equal(finished.job,null);assert.deepEqual(finished.sendReceipt,direct.sendReceipt);
  assert.ok(!JSON.stringify(f.calls).includes(direct.sendReceipt.id));
  const other=await f.send(finished,'Ohne Kennung');
  assert.equal(other.sendReceipt,undefined);
  const reset=await f.post(await f.post(other,'stop'),'send',{text:'Hallo',tool:'auto',requestId:crypto.randomUUID()});
  assert.equal((await f.post(reset,'clear')).sendReceipt,undefined);
});

test('Agent foreground search displays its grant and completes each saved step without extra status reads',{timeout:20000},async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Museen'}]}:{text:'Recherche fertig',done:true});
  const {page}=await openChat(t,true);await f.route(page);
  const calls=[];
  await page.route(base+'/api/agent*',route=>{
    const req=route.request();
    if(req.method()==='POST')calls.push(req.postDataJSON().action);
    else if(req.url().includes('space=personal'))calls.push('get');
    return route.fallback();
  });
  await page.goto(base+'/agent');await page.locator('#intro').waitFor();
  calls.length=0;
  await page.fill('#text','Suche nach Museen');await page.click('#send');
  await page.locator('#permission').waitFor();
  assert.equal(f.calls.length,1);assert.deepEqual(f.queries,[]);
  assert.equal((await f.get()).job.pending,'search');
  await page.click('[data-scope=once]');
  await page.locator('article.answer').filter({hasText:'Recherche fertig'}).waitFor();
  assert.deepEqual(f.queries,['Museen']);assert.equal(f.calls.length,2);
  assert.deepEqual(calls.filter(action=>action!=='seen'),['send','advance','approve','advance','advance']);
  assert.ok(await page.locator('#working').isHidden());
  assert.equal((await f.get()).permissions.search,'ask');
});

test('Agent reads back a dropped search checkpoint without redoing the lookup or changing grants',{timeout:20000},async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Museen'}]}:{text:'Abruf abgeschlossen',done:true});
  const {page}=await openChat(t,true);await f.route(page);
  let advances=0,reads=0,aborted=false;
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request();
    if(aborted&&req.url().includes('space=personal'))reads++;
    if(req.method()!=='POST'||req.postDataJSON().action!=='advance'||++advances!==2)return route.fallback();
    const res=await worker.fetch(new Request(req.url(),{method:'POST',
      headers:{...req.headers(),cookie:f.cookie,origin:base},body:req.postData()}),f.env);
    const step=await res.json();
    assert.equal(step.job.stage,'answer');
    assert.doesNotMatch(JSON.stringify(step),/Fremder Text/);
    aborted=true;await route.abort();
  });
  await page.goto(base+'/agent');await page.locator('#intro').waitFor();
  await page.fill('#text','Suche nach Museen');await page.click('#send');
  await page.click('[data-scope=once]');
  await page.locator('article.answer').filter({hasText:'Abruf abgeschlossen'}).waitFor();
  assert.ok(aborted&&reads>0);assert.equal(advances,3);
  assert.deepEqual(f.queries,['Museen']);assert.equal(f.calls.length,2);
  assert.equal((await f.get()).permissions.search,'ask');
});

test('Agent ignores a saved planner response arriving after stop and never reopens its permission',{timeout:20000},async t=>{
  const f=await agentFixture(t,()=>({actions:[{tool:'search',query:'Museen'}]}));
  const {page}=await openChat(t,true);await f.route(page);
  const planned=Promise.withResolvers(),release=Promise.withResolvers();
  await page.route(base+'/api/agent*',async route=>{
    const req=route.request();
    if(req.method()!=='POST'||req.postDataJSON().action!=='advance')return route.fallback();
    const res=await worker.fetch(new Request(req.url(),{method:'POST',
      headers:{...req.headers(),cookie:f.cookie,origin:base},body:req.postData()}),f.env);
    const step=await res.json();
    planned.resolve(step);
    await release.promise;
    await route.fulfill({json:step});
  });
  await page.goto(base+'/agent');await page.locator('#intro').waitFor();
  await page.fill('#text','Suche nach Museen');await page.click('#send');
  let sync;
  try{
    assert.equal((await planned.promise).job.pending,'search');
    await page.click('#stop');
    await page.locator('article.notice').filter({hasText:'gestoppt'}).waitFor();
    sync=page.waitForResponse(r=>r.url().includes('space=personal')&&r.request().method()==='GET');
  }finally{release.resolve()}
  await sync;
  assert.ok(await page.locator('#permission').isHidden());
  assert.ok(await page.locator('#working').isHidden());
  assert.equal((await f.get()).job,null);assert.deepEqual(f.queries,[]);
});

test('Agent trip resolves each place once per approved tool step and never shares the results between jobs',async t=>{
  const f=await agentFixture(t,()=>({text:'Reiseplan',done:true}));
  const travel=attachTripServices(t);
  const names=()=>travel.calls.filter(c=>c.u.hostname==='photon.komoot.io').map(c=>c.u.searchParams.get('q')).sort();
  for(let i=0;i<2;i++){
    const start=await f.get();
    const planned=await f.post(await f.send(start,agentTrip,{tool:'auto'}),'advance',{inline:true});
    let row=planned;
    for(const tool of ['weather','traffic','map','search']){
      assert.equal(row.job.pending,tool);
      assert.equal(names().length,i*2);
      row=await f.post(row,'approve',{tool,scope:'once'});
    }
    const collected=await f.post(row,'advance',{inline:true});
    assert.equal(collected.job.stage,'answer');
    assert.deepEqual(names(),Array(i+1).fill(['Dresden','Leipzig']).flat().sort());
    const answered=await f.post(collected,'advance',{inline:true});
    assert.deepEqual(JSON.parse(answered.entries.at(-1).places).map(p=>p.title),['Dresden','Leipzig']);
    const {weather,traffic,map}=f.calls.at(-1).context.sources;
    assert.match(weather.text,/°C/);assert.match(traffic.text,/120 km/);assert.match(map.text,/Luftlinie/);
    assert.equal(answered.permissions.map,'ask');
  }
  assert.equal(f.queries.length,2);
});

test('Agent trip lets a later approved service resolve a place after an empty or failed lookup',async t=>{
  const f=await agentFixture(t,()=>({text:'Teilergebnis',done:true}));
  attachTripServices(t);
  const service=globalThis.fetch;
  let leipzig=0,dresden=0;
  t.mock.method(globalThis,'fetch',(url,init)=>{
    const u=new URL(url);
    if(u.hostname==='photon.komoot.io'){
      if(u.searchParams.get('q')==='Leipzig'&&++leipzig===1)return Response.json({features:[]});
      if(u.searchParams.get('q')==='Dresden'&&++dresden===1)return new Response('private provider details',{status:503});
    }
    return service(url,init);
  });
  const start=await f.send(await f.get(),agentTrip,{tool:'auto'});
  let s=await f.post(start,'advance',{inline:true});
  for(let n=0;n<4;n++)s=await f.post(s,'approve',{tool:s.job.pending,scope:'once'});
  s=await f.post(s,'advance',{inline:true});
  assert.equal(leipzig,2);assert.equal(dresden,2);
  s=await f.post(s,'advance',{inline:true});
  assert.deepEqual(JSON.parse(s.entries.at(-1).places).map(p=>p.title),['Dresden','Leipzig']);
  const {weather,traffic,map}=f.calls.at(-1).context.sources;
  assert.ok(weather.error&&traffic.error);
  assert.match(map.text,/Luftlinie/);
  assert.doesNotMatch(JSON.stringify(f.calls),/private provider details/);
});

test('Travel Worker treats ordinary place lookups as independent, authenticated requests',async t=>{
  const {request,calls}=travelAPI(t);
  const spoof={Dresden:[{title:'Injected',lat:0,lon:0}]};
  const get=(cookie=ownerCookie)=>fixtureFetch(new Request(base+'/api/places',{method:'POST',
    headers:{cookie,origin:base,'content-type':'application/json'},
    body:JSON.stringify({query:'Dresden',agentPlaces:spoof,repo:spoof})}));
  assert.equal((await get('')).status,401);
  assert.equal(calls.length,0);
  for(let n=0;n<2;n++){
    const r=await get();
    assert.equal(r.status,200);
    const {results}=await r.json();
    assert.equal(results[0].title,'Dresden');
    assert.equal(results[0].lat,51.06);
  }
  const weather=await (await request({kind:'weather',place:'Dresden',agentPlaces:spoof})).json();
  assert.equal(weather.weather[0].label,'Dresden');
  assert.equal(calls.filter(c=>c.u.hostname==='photon.komoot.io').length,3);
});

test('Agent keeps working dots in view when a long message reflows but respects a reader scrolling back',{timeout:20000},async t=>{
  const started=Promise.withResolvers(),reply=Promise.withResolvers();
  const f=await agentFixture(t,async d=>{
    if(d.planning){started.resolve();await reply.promise;return {actions:[]}}
    return {text:'Meine Antwort',done:true};
  });
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:1280,height:820});
  await page.goto(base+'/agent');await page.locator('#intro').waitFor();
  await page.fill('#text','Arbeite bitte an diesem Plan. '+'Gehe alle Prüfungen der Reihe nach durch. '.repeat(60));
  await page.click('#send');
  const layout=()=>page.evaluate(async()=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const pane=document.querySelector('#scroll'),log=pane.getBoundingClientRect();
    const box=document.querySelector('#working').getBoundingClientRect();
    return {shown:box.height>0&&box.top>=log.top-1&&box.bottom<=log.bottom+1,at:pane.scrollTop,
      width:innerWidth,top:box.top,bottom:box.bottom,logTop:log.top,logBottom:log.bottom};
  });
  try{
    await started.promise;await page.locator('#working').waitFor();
    for(const [width,height] of [[1280,820],[375,615],[640,340],[320,490]]){
      await page.setViewportSize({width,height});
      const result=await layout();
      assert.ok(result.shown,JSON.stringify(result));
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    const draft='Notizen für später. '.repeat(20);
    await page.fill('#text',draft);
    const editing=await layout();
    assert.ok(editing.shown,JSON.stringify(editing));
    assert.equal(await page.locator('#working .typing i').count(),3);
    assert.equal(await page.locator('#working .typing i').first().evaluate(el=>getComputedStyle(el).animationName),'none');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'text');
    await page.locator('#scroll').evaluate(el=>el.scrollTop=0);
    assert.ok(!(await layout()).shown);
    await page.setViewportSize({width:390,height:575});
    const result=await layout();
    assert.ok(!result.shown&&result.at<20,JSON.stringify(result));
    assert.equal(await page.inputValue('#text'),draft);
  }finally{reply.resolve()}
  await page.locator('article.answer').waitFor();
  assert.ok(await page.locator('#working').isHidden());
  assert.ok((await layout()).at<20);
});

test('Agent direct questions after greetings use the short path without dropping current or private requests',async t=>{
  const f=await agentFixture(t,()=>agentChunk('Antwort'));
  const id=await f.project('KI','');
  let s=await f.get(id);
  for(const q of ['Hallo, was ist HTML?', 'Guten Morgen Nemo! Wie viel ist 17 plus 5?',
    'Hi Nemo, was bedeutet KI?', 'Hey, wie geht’s dir?', 'Moin, erkläre mir kurz Photosynthese.']){
    const job=await f.send(s,q,{tool:'auto'});
    assert.equal(job.job.quick,true,q);assert.equal(job.job.planning,false,q);
    s=await f.post(job,'advance',{inline:true});
    assert.equal(f.calls.at(-1).goal,q);
    assert.deepEqual(s.entries.at(-1).kind,'answer');
  }
  assert.equal(f.calls.length,5);assert.deepEqual(f.queries,[]);
  for(const q of ['Guten Morgen, was ist morgen im Kalender?', 'Hallo, wie ist das Wetter in Dresden?',
    'Hi! Was ist die neueste Version?', 'Hallo Nemo! Was ist im Projektchat passiert?',
    'Hey, was ist HTML und suche Beispiele im Netz?', 'Hallo! Was ist HTML?\nÖffne den Browser.',
    'Hallo! Was ist eine KI? Suche nach Quellen.']){
    const job=await f.send(s,q,{tool:'auto'});
    assert.equal(job.job.quick,false,q);
    assert.ok(job.job.planning||job.job.pending,q);s=await f.post(job,'stop');
  }
});

test('Agent direct weather checks approvals without a planner and uses the only available model call for the answer',async t=>{
  const f=await agentFixture(t,()=>({text:'Wetterbericht',done:true})),travel=attachTripServices(t);
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,calls:1,services:['weather']}});
  s=await f.post(await f.send(s,'Wie ist das Wetter in Dresden?',{tool:'auto'}),'advance',{inline:true});
  assert.equal(s.job.pending,'weather');assert.equal(f.calls.length,0);assert.equal(travel.calls.length,0);
  s=await f.post(s,'approve',{tool:'weather',scope:'once'});
  s=await f.post(s,'advance',{inline:true});s=await f.post(s,'advance',{inline:true});
  assert.equal(s.entries.at(-1).body,'Wetterbericht');assert.equal(f.calls.length,1);
  assert.match(f.calls[0].context.sources.weather.text,/Dresden/);assert.equal(s.permissions.weather,'ask');
});
test('Agent service ceiling blocks stored grants, pauses scheduled work and caps manual and planned steps',async t=>{
  const f=await agentFixture(t,d=>d.planning?{actions:[{tool:'search',query:'Museen'},{tool:'gmail'},{tool:'weather',place:'Berlin'}],limit:12}:{text:'Plan',done:true});
  let s=await f.get();
  s=await f.post(s,'settings',{watch:0,permissions:{search:'always',gmail:'agent'}});
  const goal=routineSpec({now:false,sources:[{key:'search',target:'Kultur'}]});
  s=await f.post(s,'goalCreate',{goal});const due=s.goals[0].next;
  for(const services of ['search',['invalid'],['search','search'],[{}]])await f.post(s,'control',{control:{...s.control,services}},400);
  s=await f.post(s,'control',{control:{...s.control,services:['weather'],steps:2}});
  assert.equal(s.goals[0].status,'paused');assert.equal(s.permissions.search,'always');
  await f.tick(due);assert.deepEqual(f.queries,[]);
  await f.post(s,'goalCreate',{goal},400);await f.post(s,'goalChange',{goalId:s.goals[0].id,command:'start'},400);
  await f.post(s,'folder',{scope:'once'},403);
  await f.send(s,'Suche',{tool:'search',target:'Kultur'},403);
  await f.post(s,'settings',{watch:0,permissions:{folder:'always'}},403);
  await f.post(s,'calendarReview',{guests:[]},403);
  const old={...s.control};delete old.services;delete old.steps;
  s=await f.post(s,'control',{control:old});assert.deepEqual(s.control.services,['weather']);
  s=await f.post(await f.send(s,'Prüfe meine Anfrage',{tool:'auto'}),'advance',{inline:true});
  assert.deepEqual(s.job.tools,['weather']);assert.equal(s.job.pending,'weather');assert.equal(s.job.limit,2);
  s=await f.post(s,'deny');s=await f.send(s,'Erstelle einen Plan',{limit:12});assert.equal(s.job.limit,2);
  assert.equal((await f.get(await f.project('Getrennt',''))).control.services,null);
});
test('Agent service selection on mobile is independent of stored grants',async t=>{
  const f=await agentFixture(t),{page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:530});await page.goto(base+'/agent');
  await page.click('#overview');await page.click('#open-control');
  await page.click('#control details summary');await page.check('#ctl-limit-services');
  await page.check('#ctl-services input[value=weather]');await page.fill('#ctl-steps','2');
  await page.click('#save-control');await page.locator('#control').waitFor({state:'hidden'});
  const s=await f.get();assert.deepEqual(s.control.services,['weather']);assert.equal(s.permissions.weather,'ask');
  await page.click('#settings');assert.match(await page.textContent('#right-search-help'),/Steuerung gesperrt/);
  assert.ok(await page.locator('#right-search option[value=always]').isDisabled());
  assert.equal(await page.inputValue('#right-weather'),'ask');
});

test('Coding sends only chosen files, restricts edits to unique matches and enforces grants, revision and metering',async t=>{
  const f=await agentFixture(t,()=>({text:'Vorschlag',changes:[
    {path:'src/main.js',before:'42',after:'43'},{path:'x',before:'',after:'X'},{path:'note.md',before:'A',after:'B'}]}));
  let s=await f.get();
  const body={mode:'Bearbeiten',goal:'Bitte prüfen',confirmed:true,files:[
    {path:'src/main.js',text:'return 42',extra:'Privat'},{path:'note.md',text:'A A'}]};
  const narrow=await f.get('personal','&coding=1');
  assert.equal(narrow.entries,undefined);assert.equal(narrow.permissions.coding,'ask');
  await f.post(s,'coding',body,403);
  await f.post(s,'coding',{...body,scope:'once',files:[{path:'../private',text:''}]},400);
  await f.post(s,'coding',{...body,scope:'once',files:[{path:'.env',text:''}]},400);
  assert.equal(f.calls.length,0);
  const a=await f.post(s,'coding',{...body,scope:'once'});
  assert.equal(a.changes.length,1);assert.equal(a.skipped,2);
  assert.deepEqual(f.calls[0].files[0],{path:'src/main.js',text:'return 42'});
  assert.equal((await f.get()).usage.calls,1);
  await f.post(s,'codeGrant',{scope:'agent',confirmed:true});
  await f.post(s,'coding',body,409);
  s=await f.get();
  assert.deepEqual((await f.post(s,'coding',{...body,mode:'Review'})).changes,[]);
  s=await f.post(s,'end');assert.equal(s.permissions.coding,'ask');
  s=await f.post(s,'control',{control:{...s.control,services:['weather']}});
  await f.post(s,'coding',{...body,scope:'once'},403);
  await f.post(s,'codeGrant',{scope:'always',confirmed:true},403);
  assert.equal(f.calls.length,2);
});

test('Coding editor isolates projects, previews inert HTML and requires local patch review',async t=>{
  const f=await agentFixture(t,()=>({text:'Test',changes:[{path:'index.html',before:'Alt',after:'Neu'}]}));
  const other=await f.project('Getrennt','Privat');
  const {page}=await openChat(t);await f.route(page);
  await page.click('#coding-open');
  const frame=page.frameLocator('#coding-frame'),id=k=>frame.locator('#'+k);
  await id('space').selectOption('personal');
  await id('create').click();
  const text='<h1>Alt</h1><script>window.parent.bad=true</script><img src="/forbidden"><a href="https://invalid.test">Link</a>';
  await id('code').fill(text);
  await frame.locator('[data-tool=preview]').click();
  const inner=frame.frameLocator('#preview');
  assert.equal(await inner.locator('h1').textContent(),'Alt');
  assert.equal(await inner.locator('script,img,a[href]').count(),0);
  await frame.locator('[data-tool=code]').click();
  await id('goal').fill('Überschrift');await id('mode').selectOption('Bearbeiten');
  await frame.locator('#context input').check();await id('ask').click();
  const accept=frame.getByRole('button',{name:'Übernehmen',exact:true});await accept.waitFor();
  assert.equal(await id('code').inputValue(),text);
  await id('code').fill('Lokal');await accept.click();
  assert.equal(await id('code').inputValue(),'Lokal');
  await id('code').fill(text);await accept.click();
  assert.match(await id('code').inputValue(),/Neu/);
  await id('space').selectOption(other);await id('empty').waitFor();
  assert.equal(await id('goal').inputValue(),'');
  await id('space').selectOption('personal');await id('code').waitFor();
  assert.match(await id('code').inputValue(),/Neu/);
  await id('back').click();await page.locator('#coding-frame').waitFor({state:'hidden'});
  assert.equal(f.calls.length,1);
});

test('Coding mobile receives a reviewed goal and returns a report without a model call',async t=>{
  const f=await agentFixture(t);
  const s=await f.post(await f.get(),'goalCreate',{goal:routineSpec({now:false,text:'App testen'})});
  const {page}=await openChat(t,true);await f.route(page);await page.setViewportSize({width:320,height:680});
  await page.tap('#menu');await page.tap('#agent-open');
  const a=page.frameLocator('#agent-frame');
  await a.locator('#goals').click();await a.getByRole('button',{name:'Coding-Übergabe'}).click();
  await a.locator('#handoff-body').fill('Nur dieser Auftrag');await a.locator('#send-coding').click();
  const c=page.frameLocator('#coding-frame');
  await c.locator('#goal').waitFor();
  assert.equal(await c.locator('#goal').inputValue(),'Nur dieser Auftrag');
  assert.equal(await c.locator('body').evaluate(b=>b.scrollWidth<=b.clientWidth),true);
  await c.locator('#return summary').click();await c.locator('#report').fill('Tests OK');
  await c.locator('#share').click();await c.getByText('Bericht im KI-Agenten gespeichert.').waitFor();
  const result=await f.get();assert.equal(result.goals[0].codingReport,'Tests OK');
  assert.equal(result.goals[0].id,s.goals[0].id);
  await c.locator('#agent').click();await a.locator('#goals').waitFor();
  assert.deepEqual(f.calls,[]);
});

async function codingRepo(t){
  const f=await agentFixture(t,undefined,'test'),g=connectedGitHub(t);
  await g.connect();await g.grant({edit:true,create:true});
  const db=f.env.DB,prepare=db.prepare.bind(db);
  db.prepare=sql=>sql.includes('github_sessions')?g.env.DB.prepare(sql):prepare(sql);
  f.env.GITHUB_CLIENT_ID=g.env.GITHUB_CLIENT_ID;f.env.GITHUB_CLIENT_SECRET=g.env.GITHUB_CLIENT_SECRET;
  f.cookieHeader=f.cookie+'; '+g.getCookie();
  return {f,g};
}

test('Coding GitHub checks rights, separates proofs and commits only reviewed files against the expected head',async t=>{
  const {f,g}=await codingRepo(t);
  let s=await f.get();
  const code=(git,status=200,extra={})=>f.post(s,'codeGit',{scope:'once',confirmed:true,git,...extra},status,{cookie:f.cookieHeader});
  const input={repo:'org/Demo',branch:'main',commit:ghCommit,action:'review',headline:'Titel anpassen',
    files:[{path:'README.md',operation:'edit',text:'Titel\n'}]};
  await code(input,403,{confirmed:false});await code({...input,action:'propose'},400);
  await code({...input,files:[{path:'README.md',operation:'delete'}]},400);
  g.opts.changed=true;await code(input,409);g.opts.changed=false;
  const {proposal,reviews}=await code(input);
  assert.match(JSON.stringify(reviews),/Titel/);assert.equal(g.writes.length,0);
  const commit={...proposal,action:'commit',confirmed:true};
  assert.equal((await g.call(commit)).status,403);
  await code({...commit,headline:'Anderer Titel'},403);
  await code({...commit,files:[{...input.files[0],text:'Anderer Inhalt'}]},403);
  await code({...commit,confirmed:false},403);
  g.opts.conflict=true;await code(commit,409);g.opts.conflict=false;
  assert.equal(g.writes.length,0);
  await code(commit);
  assert.equal(g.writes[0].expectedHeadOid,ghCommit);assert.equal(g.writes[0].message.headline,input.headline);
  assert.equal(atob(g.writes[0].fileChanges.additions[0].contents),'Titel\n');
  s=await f.post(s,'settings',{permissions:{github:'block'},watch:0});
  await code(commit,403);await code({repo:'org/Demo',action:'open'},403);
  assert.equal(g.writes.length,1);assert.deepEqual(f.calls,[]);
});

test('Coding GitHub mobile loads a fixed snapshot and waits for a separate publishing confirmation',async t=>{
  const {f,g}=await codingRepo(t);
  const {page}=await openChat(t,true);
  await page.route(base+'/api/agent*',async route=>{
    const r=route.request();
    const response=await worker.fetch(new Request(r.url(),{method:r.method(),headers:{...r.headers(),origin:base,cookie:f.cookieHeader},
      body:r.postData()||undefined}),f.env);
    await route.fulfill({status:response.status,body:await response.text()});
  });
  await page.goto(base+'/coding');
  await page.click('[data-view=files]');await page.click('#git summary');
  await page.fill('#repo','org/Demo');await page.click('#git-open');await page.click('#git-tree button');await page.locator('#code').waitFor();
  assert.equal(await page.inputValue('#code'),'alt\n');
  await page.fill('#code','Titel\n');await page.click('[data-view=files]');
  await page.check('#git-files input');await page.fill('#headline','Titel anpassen');
  await page.click('#review');await page.locator('#commit-box').waitFor();
  assert.match(await page.textContent('#commit-diff'),/\+Titel/);assert.equal(g.writes.length,0);
  await page.click('#cancel-commit');assert.equal(g.writes.length,0);
  await page.click('#review');await page.click('#commit');
  await page.locator('#commit-box').waitFor({state:'hidden'});
  assert.equal(g.writes.length,1);
  assert.equal(g.calls.filter(path=>path.endsWith('/check-runs')).length,0);
  g.opts.testChecks=true;await page.click('#check-build');
  await page.locator('#build-log').filter({hasText:'Erfolgreich'}).waitFor();
  await page.click('[data-view=agent]');await page.click('#return summary');await page.click('#include-build');
  assert.match(await page.inputValue('#report'),/Workers Builds: Test/);
  assert.ok((await page.inputValue('#report')).includes(ghFolder));assert.equal(g.writes.length,1);
});

async function codingLinux(t){
  const f=await agentFixture(t);
  const runs=[];
  f.env.AGENT_DESKTOP_URL='https://desktop.example.org';f.env.AGENT_DESKTOP_KEY='d'.repeat(64);
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'https://desktop.example.org/v1/desktop');
    assert.match(init.headers['x-nemo-signature'],/^[0-9a-f]{64}$/);
    const packet=JSON.parse(init.body);runs.push(packet);
    return Response.json({ok:true,output:'Test OK <img src=x>',secret:'intern'});
  });
  return {f,runs};
}
test('Coding Linux consumes one review, rejects invalid paths or missing consent and respects service blocks',async t=>{
  const {f,runs}=await codingLinux(t);
  let s=await f.get();
  const file={path:'a.test.js',text:'const a=1'};
  const body={op:'check',scope:'once',confirmed:true,value:{mode:'node',files:[file]}};
  await f.post(s,'desktop',{...body,confirmed:false},403);
  await f.post(s,'desktop',{...body,scope:'always'},403);
  for(const path of ['../test.js','node_modules/a.test.js','/tmp/a.js','--help.test.js','.env','a.txt']){
    await f.post(s,'desktop',{...body,value:{mode:'syntax',files:[{...file,path}]}},400);
  }
  for(const value of [{mode:'shell',files:[file]},{mode:'python',files:[file]},{mode:'node',files:[file,file]},
      {mode:'node',files:[{...file,text:'ä'.repeat(25000)}]}])await f.post(s,'desktop',{...body,value},400);
  assert.equal(runs.length,0);
  const result=await f.post(s,'desktop',body);
  assert.equal(result.ok,true);assert.equal(result.secret,undefined);assert.notEqual(s.rev,result.rev);
  assert.deepEqual(runs[0].args,body.value);assert.equal(runs[0].op,'check');
  await f.post(s,'desktop',body,409);
  s=await f.get();assert.equal(s.permissions.computer,'ask');
  await f.post(s,'desktop',{op:'view',token:runs[0].token},403);
  s=await f.post(s,'control',{control:{...s.control,services:['coding']}});
  await f.post(s,'desktop',body,403);assert.equal(runs.length,1);
});

test('Coding Linux mobile confirms the exact test selection, renders logs as text and marks changes',async t=>{
  const {f,runs}=await codingLinux(t),{page}=await openChat(t,true);await f.route(page);
  await page.goto(base+'/coding');
  await page.click('[data-view=files]');await page.fill('#path','test_local.py');await page.click('#create');
  await page.fill('#code','import unittest');await page.click('[data-view=files]');
  await page.click('#linux summary');await page.check('#test-files input');await page.selectOption('#suite','python');
  await page.click('#review-test');assert.match(await page.textContent('#test-preview'),/import unittest/);
  await page.click('#cancel-test');assert.equal(runs.length,0);
  await page.click('#review-test');await page.click('#run-test');
  await page.locator('#log').waitFor();
  assert.match(await page.textContent('#log'),/<img src=x>/);assert.equal(await page.locator('#log img').count(),0);
  assert.equal(runs.length,1);assert.equal(runs[0].args.mode,'python');assert.deepEqual(f.calls,[]);
  await page.click('[data-view=agent]');await page.click('#return summary');await page.click('#include-test');
  assert.match(await page.inputValue('#report'),/Test OK/);assert.deepEqual(f.calls,[]);
  await page.click('[data-view=editor]');await page.fill('#code','print(1)');
  assert.match(await page.textContent('#out-title'),/inzwischen geändert/);
  assert.equal(await page.locator('#include-test').isDisabled(),true);
});

test('Agent direct distances ask for map access before any lookup and leave mixed requests to the planner',async t=>{
  const f=await agentFixture(t,()=>({text:'Entfernung',done:true})),travel=attachTripServices(t);
  let s=await f.get();
  s=await f.post(s,'control',{control:{...s.control,calls:1,services:['map']}});
  for(const q of ['Wie weit ist es von Dresden nach Leipzig?', 'Entfernung von Dresden nach Leipzig',
      'Hallo Nemo, zeige mir die Entfernung von Dresden nach Leipzig auf der Karte.']){
    s=await f.post(await f.send(s,q,{tool:'auto'}),'advance',{inline:true});
    assert.equal(s.job.pending,'map',q);assert.equal(f.calls.length,0);assert.equal(travel.calls.length,0);
    if(q.startsWith('Hallo'))break;
    s=await f.post(s,'deny');
  }
  s=await f.post(s,'approve',{tool:'map',scope:'once'});
  s=await f.post(s,'advance',{inline:true});s=await f.post(s,'advance',{inline:true});
  assert.equal(s.entries.at(-1).body,'Entfernung');assert.equal(f.calls.length,1);assert.equal(s.permissions.map,'ask');
  const id=await f.project('Reise','');
  await f.post(await f.send(await f.get(id),'Wie weit ist es von Dresden nach Leipzig und wie wird das Wetter?',{tool:'auto'}),'advance');
  assert.equal(f.calls.at(-1).planning,true);
});

test('Agent direct quoted translations and a closed service list avoid extra planning requests',async t=>{
  const f=await agentFixture(t,()=>({text:'Hello',done:true}));
  let s=await f.get();
  const job=await f.send(s,'Bitte übersetze „Guten Tag“ ins Englische.',{tool:'auto'});
  assert.equal(job.job.quick,true);s=await f.post(job,'advance',{inline:true});
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].planning,undefined);
  const mixed=await f.send(s,'Übersetze „Hallo“ ins Englische und suche nach Beispielen',{tool:'auto'});
  assert.equal(mixed.job.planning,true);s=await f.post(mixed,'stop');
  s=await f.post(s,'control',{control:{...s.control,services:[]}});
  s=await f.post(await f.send(s,'Gib mir drei Ideen für eine Geschichte.',{tool:'auto'}),'advance',{inline:true});
  assert.equal(f.calls.length,1);assert.deepEqual(s.job.tools,[]);
  await f.post(s,'advance');assert.equal(f.calls.length,2);
});

test('Agent service ceiling hides project metadata, filtered sources and calendar sign-in',async t=>{
  const f=await agentFixture(t),id=await f.project('Projekt','');
  let s=await f.post(await f.get(id),'settings',{permissions:{calendar:'always',projectChats:'always',computer:'always'},watch:0});
  s=await f.post(s,'control',{control:{...s.control,services:['weather']}});
  const {page}=await openChat(t,true);await f.route(page);
  let config=0;await page.route(base+'/api/calendar-config',r=>{config++;return r.fulfill({json:{}})});
  await page.evaluate(id=>{location.hash='agent/'+id},id);
  const a=page.frameLocator('#agent-frame'),el=id=>a.locator('#'+id);
  await el('chat-source').filter({hasText:'Projektchat gesperrt'}).waitFor();
  await el('goals').click();await el('move-open').click();
  await el('move-note').filter({hasText:'gesperrt'}).waitFor();assert.equal(config,0);
  await page.keyboard.press('Escape');
  await el('new-goal').click();await el('add-source').click();
  assert.deepEqual(await a.locator('#source-list .row select option').evaluateAll(nodes=>nodes.map(n=>n.value)),['weather']);
  assert.equal((await f.get(id)).permissions.projectChats,'always');
});

test('Agent calendar review checks the active revision again when the Google chooser returns',async t=>{
  const f=await agentFixture(t),{page}=await openChat(t);
  await f.route(page);
  await page.route(base+'/api/calendar-config',r=>r.fulfill({json:{clientId:'test.apps.googleusercontent.com'}}));
  await page.route('https://accounts.google.com/gsi/client',r=>r.fulfill({contentType:'text/javascript',
    body:'window.google={accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:o=>({requestAccessToken:()=>window.done=o.callback})}}}'}));
  let reads=0;
  await page.route('https://www.googleapis.com/calendar/**',r=>{reads++;return r.fulfill({json:{items:[]}})});
  await page.click('#agent-open');
  const frame=page.frameLocator('#agent-frame'),el=id=>frame.locator('#'+id);
  await el('goals').click();await el('move-open').click();await el('move-load').click();
  await page.waitForFunction(()=>typeof window.done==='function');
  const s=await f.get();await f.post(s,'control',{control:{...s.control,services:['weather']}});
  await page.evaluate(()=>window.done({access_token:'local'}));
  await el('move-note').filter({hasText:/aktualisiert|gesperrt|geändert/}).waitFor();assert.equal(reads,0);
});

test('Coding narrow editor keeps file actions and preview reachable and wraps code without changing it',async t=>{
  const f=await agentFixture(t),{page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:680});await page.goto(base+'/coding');
  await page.click('#new');await page.click('#create');
  const source='<h1>'+('Beispiel '.repeat(24))+'</h1>';
  await page.fill('#code',source);
  const fit=()=>page.locator('#actions').evaluate(box=>box.scrollWidth<=box.clientWidth);
  assert.ok(await fit());assert.ok(await page.locator('#save').isHidden());
  await page.click('#more');assert.ok(await page.locator('#save').isVisible());assert.ok(await fit());
  await page.click('#wrap');
  assert.equal(await page.inputValue('#code'),source);
  assert.ok(await page.locator('#code').evaluate(c=>c.scrollWidth<=c.clientWidth));
  await page.click('[data-tool=preview]');await page.frameLocator('#preview').locator('h1').waitFor();
  assert.ok(await page.locator('#sizes').evaluate(box=>box.scrollWidth<=box.clientWidth));
  await page.click('[data-tool=code]');assert.equal(await page.inputValue('#code'),source);
  await page.click('#more');
  const [download]=await Promise.all([page.waitForEvent('download'),page.click('#save')]);
  assert.equal(readFileSync(await download.path(),'utf8'),source);
});

test('Coding report needs a separate goal approval, is bound to the displayed text and stays out of later runs',async t=>{
  const f=await agentFixture(t,()=>({text:'Vorgang geprüft.',done:true,checkpoint:'Prüfung abgeschlossen.'}));
  let s=await f.post(await f.get(),'goalCreate',{goal:routineSpec({now:false,text:'App testen'})});
  const goalId=s.goals[0].id,text='Lokaler Testbericht 9802';
  await f.post(s,'codeReport',{confirmed:true,text,goalId});
  assert.equal(f.calls.length,0);s=await f.get();
  const task={goalId,command:'withReport',confirmed:true,text};
  await f.post(s,'goalChange',{...task,confirmed:false},403);
  await f.post(s,'goalChange',{...task,text:'Veraltet'},409);
  s=await f.post(s,'goalChange',task);
  await f.post(s,'advance');
  assert.equal(f.calls[0].context.goalState.codingReport,text);
  s=await f.post(await f.get(),'goalChange',{goalId,command:'start'});
  await f.post(s,'advance');
  assert.ok(!JSON.stringify(f.calls[1]).includes(text));
  s=await f.post(await f.get(),'settings',{permissions:{coding:'block'},watch:0});
  await f.post(s,'goalChange',task,403);
  assert.equal(f.calls.length,2);
});

test('Coding reviewed report is available to the agent only from the displayed goal',async t=>{
  const f=await agentFixture(t);
  const s=await f.post(await f.get(),'goalCreate',{goal:routineSpec({now:false,text:'Anmeldung prüfen'})});
  await f.post(s,'codeReport',{goalId:s.goals[0].id,confirmed:true,text:'Übergabe bereit'});
  const {page}=await openChat(t,true);await f.route(page);await page.goto(base+'/agent');
  await page.click('#goals');await page.getByText('Coding-Bericht',{exact:true}).click();
  assert.equal(f.calls.length,0);
  await page.getByRole('button',{name:'Mit Bericht an NVIDIA starten'}).click();
  await page.locator('#routine').waitFor({state:'hidden'});
  await page.getByText('Fertig',{exact:true}).first().waitFor();
  assert.equal(f.calls[0].context.goalState.codingReport,'Übergabe bereit');
});

test('Coding public checks stay pinned to the selected commit, require consent and filter other heads',async t=>{
  const f=await agentFixture(t);
  let s=await f.get(),access=false;
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.redirect,'error');
    assert.ok(!new Headers(init.headers).has('authorization'));
    calls.push(url);
    if(!access)return new Response('',{status:403});
    if(url.endsWith('/check-runs/89/annotations?per_page=4'))
      return Response.json([{path:'index.js',start_line:5,message:'Syntaxfehler'}]);
    assert.equal(url,'https://api.github.com/repos/org/Demo/commits/'+ghCommit+'/check-runs?per_page=12');
    return Response.json({check_runs:[
      {head_sha:ghRoot,id:88,conclusion:'success',name:'Andere Version'},
      {head_sha:ghCommit,id:89,conclusion:'failure',status:'completed',name:'Tests',output:{annotations_count:1}}
    ]});
  });
  const body={repo:'org/Demo',head:ghCommit,scope:'once',confirmed:true};
  await f.post(s,'codeBuild',{...body,confirmed:false},403);
  await f.post(s,'codeBuild',{...body,head:'main'},400);
  assert.equal(calls.length,0);
  assert.equal((await f.post(s,'codeBuild',body)).available,false);
  access=true;
  const r=await f.post(s,'codeBuild',body);
  assert.equal(r.head,ghCommit);assert.equal(r.checks.length,1);
  assert.equal(r.checks[0].errors[0].description,'Syntaxfehler');assert.equal(r.checks[0].conclusion,'failure');
  assert.ok(!JSON.stringify(r).includes('Andere Version'));
  s=await f.post(s,'settings',{watch:0,permissions:{repoWatch:'block'}});
  await f.post(s,'codeBuild',body,403);assert.equal(calls.length,3);assert.deepEqual(f.calls,[]);
});

test('Coding JSON formatting preserves precise numbers, original keys and escapes, and reviews reveal direction controls',async t=>{
  const f=await agentFixture(t),{page}=await openChat(t,true);await f.route(page);
  await page.goto(base+'/coding');await page.click('#new');
  await page.fill('#path','data.json');await page.click('#create');
  const raw='{"k":900719925474099312345,"k":-0.00,"2":3e+99,"n":[{},[],{"s":"\\u0041, [ ] \\""}]}';
  await page.fill('#code',raw);await page.click('#more');await page.click('#format');
  const result=await page.inputValue('#code');
  assert.match(result,/\n  "k"/);
  assert.equal(result.replace(/\s+/g,''),raw.replace(/\s+/g,''));
  assert.ok(result.includes('\\u0041, [ ]'));
  await page.fill('#code','{"text":"a\u202eb"}');await page.click('[data-tool=diff]');
  assert.match(await page.textContent('#diff'),/a⟦U\+202E⟧b/);
  assert.equal(await page.inputValue('#code'),'{"text":"a\u202eb"}');
});

async function sshDesktopFixture(t){
  const f=await agentFixture(t);
  const objects=new Map();
  f.env.CHAT_REPLIES={idFromName:name=>name,get(name){
    assert.match(name,/^ssh-desktop:/);
    if(!objects.has(name)){
      const obj=new ChatReply({storage:{get:async()=>undefined},blockConcurrencyWhile:fn=>fn()},f.env);
      objects.set(name,obj);
    }
    return {fetch:(url,opts)=>objects.get(name).fetch(new Request(url,opts))};
  }};
  const send=async(path,method='GET',body,status=200,token)=>{
    const headers=token?{authorization:'Bearer '+token}:{cookie:f.cookie,origin:base};
    if(body?.type==='deskResult')headers['x-nemo-desktop']='result';
    const res=await worker.fetch(new Request(base+'/api/ssh-'+path,{method,headers,body:JSON.stringify(body)}),f.env);
    const data=await res.json();assert.equal(res.status,status,path+' '+JSON.stringify(data).slice(0,200));
    return data;
  };
  const {pairing}=await send('resource','POST',undefined,201);
  const {access,token}=await send('access?pairing='+pairing,'POST',undefined,201);
  const path='access?pairing='+pairing+'&access='+access,session=crypto.randomUUID();
  const helper=(data,status=200)=>send('agent','POST',{protocol:2,session,...data},status,token);
  const announce={type:'poll',ceiling:'read',windows:false,programs:[],canDesktop:true};
  await helper(announce);
  const catalog=async()=>(await send('resource')).catalog;
  const grant=async(allowDesktop,status=200)=>send(path,'PATCH',
    {session,revision:(await catalog()).revision,mode:'read',allowDesktop},status);
  async function pull(){
    for(let n=0;n<110;n++){
      const offer=await helper({type:'poll'});
      if(offer.desktop)return offer.desktop;
      await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.fail('Missing SSH desktop offer');
  }
  return {f,helper,pull,catalog,grant,announce,session,send,path,pairing};
}

test('SSH desktop relays one frame, filters results and fences the target on revocation',async t=>{
  const {f,helper,pull,catalog,grant,announce,session}=await sshDesktopFixture(t);
  assert.equal((await f.get()).desktopSsh,undefined);
  await grant('true',400);
  const before=await catalog();
  assert.equal(before.canDesktop,true);assert.equal(before.allowDesktop,false);
  await grant(true);
  let s=await f.get();
  const ssh=s.desktopSsh;
  assert.equal(ssh.session,session);assert.equal(s.desktopReady,false);
  assert.deepEqual((await catalog()).programs,before.programs);
  await f.post(s,'desktop',{op:'authorize',scope:'once',ssh:{...ssh,revision:before.revision}},403);
  const {token}=await f.post(s,'desktop',{op:'authorize',scope:'once',ssh});
  s=await f.get();
  await f.post(s,'desktop',{op:'program',value:'unknown',token},400);
  const pending=f.post(s,'desktop',{op:'view',token});
  const ticket=await pull();
  assert.deepEqual(Object.keys(ticket).sort(),['id','revision']);
  assert.equal((await helper({type:'poll'})).desktop,undefined);
  await f.post(s,'desktop',{op:'start',token},409);
  const {packet}=await helper({type:'deskConfirm',...ticket});
  assert.equal(packet.op,'view');assert.equal(packet.nonce,ticket.id);assert.notEqual(packet.token,token);
  assert.equal((await helper({type:'deskConfirm',...ticket})).packet,undefined);
  const frame='/9j/'+'A'.repeat(65000);
  const result={type:'deskResult',...ticket,status:200,result:{active:true,take:false,backup:false,until:Date.now()+1000,frame,extra:'omit'}};
  assert.equal((await helper(result)).ok,true);
  const view=await pending;assert.equal(view.frame,frame);assert.equal(view.extra,undefined);
  assert.equal((await helper(result)).ok,undefined);
  await grant(false);
  f.env.AGENT_DESKTOP_URL='https://desktop.example.org';f.env.AGENT_DESKTOP_KEY='a'.repeat(64);
  await f.post(s,'desktop',{op:'view',token},403);
  await grant(true);
  await f.post(s,'desktop',{op:'view',token},403);
  await helper({type:'unregister'});
  await helper({...announce,session:crypto.randomUUID()});
  assert.equal((await catalog()).allowDesktop,false);
  assert.equal(f.calls.length,0);
});

test('SSH desktop checks are reviewed once, and permission changes fence pending delivery',async t=>{
  const {f,helper,pull,grant}=await sshDesktopFixture(t);
  await grant(true);
  let s=await f.get();
  const ssh=s.desktopSsh;
  assert.deepEqual((await f.get('personal','&coding=1')).desktopSsh,ssh);
  const value={mode:'syntax',files:[{path:'example.py',text:'print(1)'}]};
  const test={op:'check',scope:'once',confirmed:true,value,ssh};
  await f.post(s,'desktop',{...test,confirmed:false},403);
  const pending=f.post(s,'desktop',test),ticket=await pull();
  const {packet}=await helper({type:'deskConfirm',...ticket});
  assert.deepEqual(packet.args,value);
  await helper({type:'deskResult',...ticket,status:200,result:{ok:true,output:'OK'}});
  assert.equal((await pending).output,'OK');
  await f.post(s,'desktop',test,409);
  s=await f.get();
  const {token}=await f.post(s,'desktop',{op:'authorize',scope:'once',ssh});
  s=await f.get();
  const start=f.post(s,'desktop',{op:'start',token},403);
  const next=await pull();
  const changed=await f.post(s,'control',{control:{...s.control,services:['computer']}});
  assert.equal((await helper({type:'deskConfirm',...next})).packet,undefined);
  await start;
  await f.post(changed,'desktop',{op:'authorize',scope:'once',ssh},403);
});

test('SSH desktop opens from Plus on a narrow phone and still requires explicit approval',async t=>{
  const {f,catalog,helper,pull}=await sshDesktopFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:680});
  await page.route(base+'/api/ssh-**',async r=>{
    const req=r.request();
    const res=await worker.fetch(new Request(req.url(),{method:req.method(),headers:{...req.headers(),cookie:f.cookie,origin:base},
      body:req.postData()||undefined}),f.env);
    await r.fulfill({status:res.status,json:await res.json()});
  });
  await page.tap('#toolsToggle');await page.tap('#ssh-tool');
  await page.waitForSelector('#ssh-allow-desktop:enabled',{timeout:3000});
  await page.tap('#ssh-desktop-setup summary');
  assert.match(await page.textContent('#ssh-desktop-setup'),/vier täglichen Starts[\s\S]*--check-desktop/);
  assert.equal(await page.locator('#ssh-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  await page.check('#ssh-allow-desktop');await page.tap('#ssh-desktop-save');
  await page.waitForSelector('#ssh-desktop-open:visible',{timeout:3000});
  assert.equal((await catalog()).mode,'read');
  await page.uncheck('#ssh-allow-desktop');
  await page.waitForSelector('#ssh-allow-desktop:enabled',{timeout:3000});
  assert.equal((await catalog()).allowDesktop,false);
  assert.equal(await page.isVisible('#ssh-desktop-open'),false);
  await page.check('#ssh-allow-desktop');await page.tap('#ssh-desktop-save');
  await page.waitForSelector('#ssh-desktop-open:visible',{timeout:3000});
  await page.tap('#ssh-desktop-open');
  const dialog=page.frameLocator('#agent-frame').locator('#desktop');
  await dialog.waitFor({timeout:4000});
  assert.match(await dialog.innerText(),/SSH-Rechner/);
  assert.equal((await helper({type:'poll'})).desktop,undefined);
  await dialog.locator('[data-desk-scope=once]').tap();
  const ticket=await pull();
  assert.equal((await helper({type:'deskConfirm',...ticket})).packet.op,'status');
  await helper({type:'deskResult',...ticket,status:200,result:{active:false,take:false,backup:false,until:0}});
  await dialog.locator('[data-desk=start]').waitFor({timeout:3000});
  assert.equal(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
});

test('SSH desktop is independent of normal commands, removal permission and old helpers',async t=>{
  const legacy=await sshFixture(t,'read');
  await legacy.send(legacy.path,'PATCH',{session:legacy.session,revision:(await legacy.catalog()).revision,mode:'read',allowDesktop:true},403);
  const win=await sshFixture(t,'read',true);
  await win.helper({...win.announce,canDesktop:true},409);
  const f=await sshFixture(t,'admin',false,true,true);
  async function set(allowRemoval){
    await f.send(f.path,'PATCH',{session:f.session,revision:(await f.catalog()).revision,mode:'admin',allowDesktop:true,allowRemoval});
    const c=await f.catalog();
    assert.equal(c.allowRemoval,allowRemoval);assert.equal(c.allowDesktop,true);
  }
  await set(false);
  await f.submit('remove_package','abc',403);
  await f.submit('git_version');
  const first=(await f.helper({type:'poll'})).job;
  assert.equal((await f.confirm(first)).approved,true);
  await f.helper({type:'result',id:first.id,revision:first.revision,exitCode:0,stdout:'',stderr:''});
  await set(true);
  await f.submit('remove_package','abc');
  const second=(await f.helper({type:'poll'})).job;
  assert.equal((await f.confirm(second)).approved,true);
  assert.equal((await f.confirm(second)).approved,false);
});

test('SSH desktop selection in Coding binds the review to the selected host, including a stale session',async t=>{
  const {f,helper,pull,grant}=await sshDesktopFixture(t);
  await grant(true);
  f.env.AGENT_DESKTOP_URL='https://desktop.example.org';f.env.AGENT_DESKTOP_KEY='d'.repeat(64);
  const {page}=await openChat(t,true);await f.route(page);
  await page.goto(base+'/coding');
  await page.click('[data-view=files]');await page.fill('#path','test_local.py');await page.click('#create');
  await page.fill('#code','import unittest');await page.click('[data-view=files]');
  await page.click('#linux summary');await page.check('#test-files input');
  assert.equal(await page.inputValue('#test-target'),'server');
  await page.selectOption('#test-target','ssh');
  await page.selectOption('#suite','python');
  await page.click('#review-test');
  assert.match(await page.textContent('#test-type'),/SSH-Rechner/);
  await page.click('#run-test');
  const ticket=await pull(),{packet}=await helper({type:'deskConfirm',...ticket});
  assert.equal(packet.args.files[0].text,'import unittest');
  await helper({type:'deskResult',...ticket,status:200,result:{ok:true,output:'OK'}});
  await page.locator('#log').waitFor({timeout:3000});
  assert.match(await page.textContent('#out-title'),/SSH-Rechner/);
  await page.click('[data-view=files]');await page.click('#review-test');
  await grant(false);
  const response=page.waitForResponse(r=>r.url().endsWith('/api/agent')&&r.request().method()==='POST',{timeout:3000});
  await page.click('#run-test');assert.equal((await response).status(),403);
  assert.equal((await helper({type:'poll'})).desktop,undefined);
  assert.equal(f.calls.length,0);
});

test('SSH desktop warns on an unconfirmed revocation and opens from clean settings after refresh',async t=>{
  const {f,grant,catalog}=await sshDesktopFixture(t);
  await grant(true);
  const {page}=await openChat(t,true);await f.route(page);
  await page.route(base+'/api/ssh-resource*',async r=>{
    const res=await worker.fetch(new Request(r.request().url(),{headers:{cookie:f.cookie,origin:base}}),f.env);
    await r.fulfill({status:res.status,json:await res.json()});
  });
  await page.route(base+'/api/ssh-access*',r=>r.fulfill({status:503,json:{error:'offline'}}));
  await page.click('#menu');await page.click('#cfgb');await page.click('#tools-tab');await page.click('#ssh-settings');
  await page.waitForSelector('#ssh-allow-desktop:checked',{timeout:3000});
  await page.uncheck('#ssh-allow-desktop');
  await page.waitForSelector('#ssh-desktop-warning:visible',{timeout:3000});
  assert.match(await page.textContent('#ssh-desktop-warning'),/Sperre nicht bestätigt/);
  assert.equal((await catalog()).allowDesktop,true);
  await page.click('#ssh-refresh');await page.waitForSelector('#ssh-allow-desktop:checked',{timeout:3000});
  assert.equal(await page.isVisible('#ssh-desktop-warning'),false);
  await page.click('#ssh-desktop-open');
  await page.frameLocator('#agent-frame').locator('#desktop').waitFor({timeout:4000});
  assert.equal(await page.isVisible('#dg'),false);
});

test('SSH desktop re-offers only an unclaimed ticket after a dropped poll',async t=>{
  const {f,helper,pull,grant}=await sshDesktopFixture(t);
  await grant(true);
  const s=await f.get(),ssh=s.desktopSsh;
  const {token}=await f.post(s,'desktop',{op:'authorize',scope:'once',ssh});
  const pending=f.post(await f.get(),'desktop',{op:'start',token});
  const offer=await pull();
  assert.equal((await helper({type:'poll'})).desktop,undefined);
  const now=Date.now();let delta=5000;
  t.mock.method(Date,'now',()=>now+delta);
  const replacement=(await helper({type:'poll'})).desktop;
  assert.deepEqual(replacement,offer);
  const confirmations=await Promise.all([offer,replacement].map(item=>helper({type:'deskConfirm',...item})));
  assert.equal(confirmations.filter(v=>v.packet).length,1);
  delta=11000;
  assert.equal((await helper({type:'poll'})).desktop,undefined);
  await helper({type:'deskResult',...offer,status:200,result:{active:true,take:false,backup:false,until:now+900000}});
  assert.equal((await pending).active,true);
});

for(const mode of ['switch','disconnect','remove','unpair']){
  test('SSH desktop stops a pending request on '+mode+' without waiting for the helper timeout',{timeout:5000}, async t=>{
    const {f,helper,pull,grant,send,path,pairing}=await sshDesktopFixture(t);
    await grant(true);
    const s=await f.get(),ssh=s.desktopSsh;
    const {token}=await f.post(s,'desktop',{op:'authorize',scope:'once',ssh});
    const pending=f.post(await f.get(),'desktop',{op:'view',token},403);
    const offer=await pull();
    if(mode==='switch'){
      await grant(false);
      assert.equal((await helper({type:'deskConfirm',...offer})).packet,undefined);
    }
    if(mode==='disconnect')await helper({type:'unregister'});
    if(mode==='remove')await send(path,'DELETE');
    if(mode==='unpair')await send('resource?pairing='+pairing,'DELETE');
    assert.equal((await pending).frame,undefined);
    assert.equal((await f.get()).desktopSsh,undefined);
  });
}

test('SSH desktop mobile screen fits, zooms and locks immediately after a lost grant',async t=>{
  const {f,helper,pull,grant}=await sshDesktopFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  await page.setViewportSize({width:320,height:680});
  await page.goto(base+'/agent?desktop=ssh');
  await page.locator('#desk-recheck').waitFor({timeout:3000});
  assert.equal(await page.isVisible('#desktop-access'),false);
  await grant(true);
  await page.click('#desk-recheck');
  await page.locator('[data-desk-scope=once]').waitFor({timeout:3000});
  assert.equal((await helper({type:'poll'})).desktop,undefined);
  const frame=(await imageFixture(page,1280,800,true)).buffer.toString('base64');
  const respond=async(op,take)=>{
    const ticket=await pull(),{packet}=await helper({type:'deskConfirm',...ticket});
    assert.equal(packet.op,op);
    const result={active:true,take,until:Date.now()+800000,backup:false,frame:op==='view'?frame:undefined};
    await helper({type:'deskResult',...ticket,status:200,result});
    return packet;
  };
  await page.click('[data-desk-scope=once]');await respond('status',false);
  await page.locator('[data-desk=take]').waitFor({timeout:2500});
  await respond('view',false);
  await page.waitForSelector('#desk-screen:visible',{timeout:3000});
  const fits=()=>page.locator('#desk-view').evaluate(e=>e.scrollWidth<=e.clientWidth+1);
  assert.equal(await fits(),true);
  await page.tap('#desk-zoom');assert.equal(await fits(),false);
  assert.equal(await page.locator('#desk-screen').evaluate(e=>e.clientWidth),1280);
  assert.ok(await page.locator('#desktop').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await page.tap('#desk-zoom');assert.equal(await fits(),true);
  await page.tap('[data-desk=take]');await respond('take',true);
  await page.waitForSelector('#desk-controls:visible',{timeout:2500});
  await page.locator('#desk-screen').tap();
  const click=await respond('click',true);
  assert.ok(Math.abs(click.args.x-640)<=6&&Math.abs(click.args.y-400)<=6);
  await grant(false);
  await page.waitForSelector('#desk-recheck:visible',{timeout:3000});
  assert.equal(await page.locator('#desk-screen').getAttribute('src'),null);
  assert.equal(await page.isVisible('#desk-controls'),false);
  assert.equal(await page.isVisible('#desk-frame-info'),false);
});

test('Agent desktop recovers a broken frame, discards queued clicks and never replays input',{timeout:18000},async t=>{
  const f=await agentFixture(t);
  const {page}=await openChat(t,true);await f.route(page);
  f.env.AGENT_DESKTOP_URL='https://desktop.example.org';f.env.AGENT_DESKTOP_KEY='f'.repeat(64);
  const frame=(await imageFixture(page,1280,800,true)).buffer.toString('base64');
  const seen=[],reading=Promise.withResolvers(),release=Promise.withResolvers();
  let count=0,take=false;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const {op}=JSON.parse(init.body);seen.push(op);
    if(op==='take')take=true;
    if(op==='view'&&++count===2){
      reading.resolve();await release.promise;
      return Response.json({active:true,take,until:Date.now()+800000,backup:false,frame:'/9j/YQ=='});
    }
    if(op==='type')return new Response('unexpected',{status:503});
    return Response.json({active:true,take,until:Date.now()+800000,backup:false,frame});
  });
  await page.goto(base+'/agent');
  await page.click('#overview');await page.click('#open-desktop');await page.click('[data-desk-scope=once]');
  await page.click('[data-desk=take]');
  await page.waitForSelector('#desk-screen:visible',{timeout:3000});
  await reading.promise;
  await page.locator('#desk-screen').tap();release.resolve();
  await page.locator('#desktop-note').filter({hasText:'Neuer Versuch'}).waitFor({timeout:2200});
  assert.equal(await page.locator('#desk-screen').getAttribute('src'),null);
  await page.waitForSelector('#desk-screen:visible',{timeout:4000});
  assert.equal(seen.includes('click'),false);
  await page.fill('#desk-text','Eine Eingabe');await page.click('#desk-type');
  await page.locator('#desk-error').filter({hasText:'nicht wiederholt'}).waitFor({timeout:2000});
  assert.equal(await page.isVisible('#desk-controls'),false);
  await page.click('[data-desk=status]');
  await page.waitForSelector('#desk-screen:visible',{timeout:3000});
  assert.equal(seen.filter(op=>op==='type').length,1);
  assert.equal(await page.inputValue('#desk-text'),'Eine Eingabe');
  // Simulate the tab leaving the foreground while a live screen is present.
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await page.locator('#desk-screen').getAttribute('src'),null);
  assert.equal(await page.isVisible('#desk-controls'),false);
  await page.evaluate(()=>{
    delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForSelector('#desk-screen:visible',{timeout:3000});
  assert.equal(seen.at(-1),'view');
  assert.equal(seen.at(-2),'status');
  assert.equal(seen.filter(op=>op==='type').length,1);
});
