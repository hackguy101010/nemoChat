import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {visibleAnswer} from '../shared-tools.js';

async function openDraft(t){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:480},locale:'de-DE'});
  page.setDefaultTimeout(4000);
  const html=readFileSync('chat.html','utf8');
  const dialog=html.match(/<dialog id="gmail-dialog"[\s\S]*?<\/dialog>/)[0];
  const styles=html.match(/<style>[\s\S]*?<\/style>/)?.[0]||'';
  await page.setContent('<!doctype html>'+styles+'<button id="toolsToggle"></button><button id="gmail-tool">Mail</button>'+dialog);
  await page.evaluate(()=>{
    window.$=s=>document.querySelector(s);
    window.pluginPickers={};
    window.pluginView=window.showTools=()=>{};
    window.curId='example';
    window.docs=[];
    window.cfg={};
    window.KIMI='kimi';
    window.confirmations=0;
    window.confirmRemoval=async()=>{window.confirmations++;return false};
    window.answer='<THINK>intern</THINK>Guten Tag';
    window.nemoFetch=async url=>{
      if(url==='/api/gmail-config')return Response.json({enabled:false});
      if(url==='/api/chat')return Response.json({choices:[{message:{content:window.answer}}]});
      throw Error('Unexpected request');
    };
  });
  await page.addScriptTag({content:'const NemoTools={visibleAnswer:'+visibleAnswer.toString()+'};'});
  await page.addScriptTag({path:'gmail.client.js'});
  await page.click('#gmail-tool');
  await page.click('#gmail-demo');
  await page.click('#gmail-list button:first-child');
  await page.click('#gmail-compose');
  return page;
}

test('Gmail removes stale suggestions on edit and failed retry',async t=>{
  const page=await openDraft(t);
  await page.fill('#gmail-text','Meine Antwort');
  await page.click('#gmail-generate');
  await page.waitForSelector('#gmail-generate:enabled');
  assert.equal(await page.innerText('#gmail-suggestion'),'Guten Tag',await page.innerText('#gmail-draft-status'));
  assert.ok(await page.isVisible('#gmail-suggestion:focus'));
  await page.fill('#gmail-instructions','Kurz');
  assert.ok(await page.isHidden('#gmail-use'));
  await page.click('#gmail-generate');
  await page.waitForSelector('#gmail-generate:enabled');
  await page.fill('#gmail-text','Geändert');
  assert.ok(await page.isHidden('#gmail-use'));
  await page.click('#gmail-generate');
  await page.waitForSelector('#gmail-generate:enabled');
  await page.evaluate(()=>window.answer='<think >intern');
  await page.click('#gmail-generate');
  await page.waitForSelector('#gmail-generate:enabled');
  assert.match(await page.innerText('#gmail-draft-status'),/Kein vollständiger Vorschlag/);
  assert.ok(await page.isHidden('#gmail-use'));
  assert.equal(await page.textContent('#gmail-suggestion'),'');
  assert.equal(await page.inputValue('#gmail-text'),'Geändert');
});

test('Gmail protects unsaved instructions and moves focus to the review',async t=>{
  const page=await openDraft(t);
  await page.fill('#gmail-instructions','Bitte auf Deutsch');
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>window.confirmations),1);
  assert.equal(await page.inputValue('#gmail-instructions'),'Bitte auf Deutsch');
  await page.click('#gmail-discard');
  assert.equal(await page.evaluate(()=>window.confirmations),2);
  await page.fill('#gmail-text','Hallo '.repeat(400));
  await page.focus('#gmail-check');
  await page.keyboard.press('Enter');
  assert.ok(await page.isVisible('#gmail-review-body:focus'));
  await page.keyboard.press('End');
  await page.waitForFunction(()=>document.querySelector('#gmail-review-body').scrollTop>0);
  await page.keyboard.press('Tab');
  assert.ok(await page.isVisible('#gmail-revise:focus'));
  await page.keyboard.press('Enter');
  assert.ok(await page.isVisible('#gmail-text:focus'));
});
