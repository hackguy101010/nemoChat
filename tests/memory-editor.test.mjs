import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

async function openEditor(t){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:540}});
  page.setDefaultTimeout(4000);
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto('https://nemo.test/');
  const html=readFileSync('chat.html','utf8');
  await page.setContent('<!doctype html><button id="memory-tool">Öffnen</button><button id="memory-manage"></button>'+
    html.match(/<dialog id="memory-dialog"[\s\S]*?<\/dialog>/)[0]);
  await page.evaluate(()=>{
    window.$=s=>document.querySelector(s);
    window.cfg={memoryEnabled:true};
    window.projects=[{id:'p',name:'Projekt'}];
    window.cur=window.displayedChat=window.projectById=window.showTools=()=>null;
    window.writes=[];
    window.nemoFetch=async(_url,{method,body})=>{
      if(method==='GET')return Response.json({items:[]});
      const job=Promise.withResolvers();
      writes.push({...job,body:JSON.parse(body)});
      return job.promise;
    };
  });
  await page.addScriptTag({path:'memory.client.js'});
  await page.click('#memory-tool');
  await page.click('#memory-new');
  await page.fill('#memory-text','Erster Entwurf');
  await page.selectOption('#memory-scope','p');
  await page.click('#memory-save');
  await page.waitForFunction(()=>writes.length===1);
  return page;
}

test('Memory locks the submitted fields and keeps text and scope after a failed save',async t=>{
  const page=await openEditor(t);
  assert.ok(await page.locator('#memory-text').evaluate(e=>e.readOnly));
  assert.ok(await page.isDisabled('#memory-scope'));
  assert.ok(await page.isDisabled('#memory-cancel'));
  await page.evaluate(()=>writes[0].resolve(Response.json({error:'Konflikt'},{status:409})));
  await page.getByText('Konflikt').waitFor();
  assert.ok(await page.isEditable('#memory-text'));
  assert.equal(await page.inputValue('#memory-text'),'Erster Entwurf');
  assert.equal(await page.inputValue('#memory-scope'),'p');
  assert.ok(await page.isEnabled('#memory-cancel'));
  assert.ok(await page.isEnabled('#memory-save'));
});

test('Memory ignores an earlier save when a different editor is open',async t=>{
  const page=await openEditor(t);
  await page.click('#memory-done');
  await page.click('#memory-tool');
  await page.click('#memory-new');
  await page.fill('#memory-text','Zweiter Entwurf');
  assert.ok(await page.isEnabled('#memory-save'));
  await page.click('#memory-save');
  await page.evaluate(()=>writes[0].resolve(Response.json({ok:true})));
  assert.ok(await page.isDisabled('#memory-save'));
  assert.equal(await page.inputValue('#memory-text'),'Zweiter Entwurf');
  assert.equal(await page.evaluate(()=>writes.length),2);
  await page.evaluate(()=>writes[1].resolve(Response.json({ok:true})));
  await page.getByText('Erinnerung gespeichert.').waitFor();
  assert.ok(await page.isHidden('#memory-editor'));
});
