import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

async function openSharedPage(t){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:320},locale:'de-DE'});
  page.setDefaultTimeout(4500);
  await page.setContent('<!doctype html><body style="margin:0">'+readFileSync('shared-view.html','utf8')+'</body>');
  await page.addScriptTag({path:'shared-view.client.js'});
  await page.evaluate(()=>{
    const messages=[{author:'guest',text:'Ein langer Beitrag. '.repeat(60)}];
    const pending=Promise.withResolvers();
    window.finishSend=pending.resolve;
    window.sent=[];
    window.cleanup=mountShared(async request=>{
      if(request.action==='send'){
        window.sent.push(request);
        await pending.promise;
        messages.push({author:'guest',text:request.text});
        return {ok:true};
      }
      return {role:'edit',title:'Gemeinsam planen',rev:messages.length,messages,files:[{name:'Plan.txt',size:10}]};
    });
  });
  await page.waitForSelector('#shared-compose');
  return page;
}

test('Shared view reserves room for the conversation and keeps controls reachable',async t=>{
  const page=await openSharedPage(t);
  for(const [width,height] of [[320,320],[568,320],[720,280],[320,240],[390,740]]){
    await page.setViewportSize({width,height});
    const layout=await page.evaluate(()=>({
      log:document.querySelector('#shared-log').clientHeight,
      fits:document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight
    }));
    assert.ok(layout.fits&&layout.log>=80,JSON.stringify({width,height,...layout}));
    await page.focus('#shared-input');
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('#shared-compose button').evaluate(b=>{
      const r=b.getBoundingClientRect();
      return document.activeElement===b&&r.bottom<=innerHeight&&r.top>=0;
    }));
  }
});

test('Shared view preserves keyboard focus during refresh and delayed sends',async t=>{
  const page=await openSharedPage(t);
  const focused=()=>page.evaluate(()=>document.activeElement.id);
  await page.focus('#shared-reload');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#shared-reload[aria-disabled=false]');
  assert.equal(await focused(),'shared-reload');
  await page.keyboard.press('Tab');
  assert.equal(await focused(),'shared-log');
  await page.keyboard.press('Home');
  await page.waitForFunction(()=>document.querySelector('#shared-log').scrollTop===0);
  await page.uncheck('#shared-ai');
  await page.fill('#shared-input','   ');
  await page.keyboard.press('Enter');
  assert.match(await page.innerText('#shared-state'),/Nachricht ein/);
  await page.fill('#shared-input','Erster Satz');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('Zweiter Satz');
  await page.keyboard.press('Enter');
  await page.focus('#shared-log');
  await page.evaluate(()=>window.finishSend());
  await page.getByText('Erster Satz Zweiter Satz',{exact:true}).waitFor();
  assert.equal(await focused(),'shared-log');
  assert.deepEqual(await page.evaluate(()=>window.sent),[
    {action:'send',rev:1,ai:false,text:'Erster Satz\nZweiter Satz'}
  ]);
  assert.equal(await page.inputValue('#shared-input'),'');
});
