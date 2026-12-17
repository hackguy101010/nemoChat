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
    await page.locator('#shared-surface footer').evaluate(el=>el.scrollTop=0);
    const bottom=await page.locator('#shared-compose button').evaluate(el=>el.getBoundingClientRect().bottom);
    assert.ok(bottom<=height-1,JSON.stringify({height,bottom}));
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

test('Share manager preserves the last link on failure and retires stale controls after a write',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:320,height:480}});
  page.setDefaultTimeout(4500);
  const html=readFileSync('chat.html','utf8');
  const dialog=html.match(/<dialog id="share-dialog"[\s\S]*?<\/dialog>/)[0];
  await page.setContent('<!doctype html><button id="share-chat">Teilen</button><button id="share-enter"></button>'+
    '<div id="share-bar"></div><dialog id="shared-dialog"></dialog>'+dialog);
  await page.evaluate(()=>{
    window.$=s=>document.querySelector(s);
    window.nemoMember=false;
    window.curId='test';
    window.editingChat={id:curId,title:'Test',msgs:[{role:'user',content:'Hallo'}]};
    window.chats=[editingChat];
    window.confirmRemoval=async(...args)=>{window.confirmed=args[1];return true};
    const links=[];
    window.shareRequest=async(_path,_auth,body)=>{
      if(body.action==='index')return {chats:[]};
      if(body.action==='manage'){
        if(window.offline)throw Error('Offline');
        return links.length?{room:'r',title:'Test',messages:[{author:'owner',text:'Hallo'}],files:[],links:[...links],rev:1}:{room:null,links:[]};
      }
      if(body instanceof FormData){
        links.push({id:'abcdef',role:'view',created:Date.now(),expires:0});
        return {id:'abcdef',token:'example',expires:0};
      }
      if(body.action==='issue')throw Error('Limit erreicht');
      if(body.action==='revoke'){window.offline=true;return {ok:true}}
      throw Error('Unerwartete Aktion');
    };
  });
  await page.addScriptTag({path:'share-owner.client.js'});
  await page.click('#share-chat');
  await page.check('#share-checked');
  await page.click('#share-create');
  await page.waitForSelector('#share-links button');
  const first=await page.inputValue('#share-url');
  assert.match(first,/example$/);
  await page.check('[name=share-role][value=edit]');
  await page.check('#share-checked');
  await page.click('#share-create');
  await page.getByText(/Limit erreicht/).waitFor();
  assert.equal(await page.inputValue('#share-url'),first);
  assert.match(await page.innerText('#share-link-info'),/Nur ansehen/);
  assert.ok(await page.isDisabled('#share-create'));
  await page.click('#share-links button');
  assert.match(await page.evaluate(()=>window.confirmed),/abcdef.*Nur ansehen/);
  assert.equal(await page.inputValue('#share-url'),'');
  assert.match(await page.innerText('#share-feedback'),/widerrufen.*aktualisiert/i);
  assert.ok(await page.isHidden('#share-options'));
  assert.ok(await page.isDisabled('#share-create'));
});

test('Shared attachments use the same legible name for display and download, even for old links',async t=>{
  const page=await openSharedPage(t);
  await page.evaluate(()=>{
    window.cleanup();
    const files=[{id:'a',name:'Plan\u202egnp.txt',size:10},{id:'b',name:'Überblick.txt',size:9}];
    mountShared(async request=>request.action==='file'?new Blob(['Beispiel']):{
      title:'Dateien',role:'view',rev:1,files,messages:[]
    });
  });
  const button=page.locator('#shared-files button').first();
  assert.equal(await button.innerText(),'↓ Plan_gnp.txt · 1 KB');
  assert.match(await page.locator('#shared-files button').last().innerText(),/Überblick.txt/);
  const event=page.waitForEvent('download');
  await button.click();
  const file=await event;
  assert.equal(file.suggestedFilename(),'Plan_gnp.txt');
  assert.equal(readFileSync(await file.path(),'utf8'),'Beispiel');
});

test('Embedded shared files leave the project list and its buttons untouched',async t=>{
  const page=await openSharedPage(t);
  const state=await page.evaluate(()=>{
    window.cleanup();
    document.querySelector('#shared-files').removeAttribute('id');
    document.body.insertAdjacentHTML('afterbegin','<ul id="shared-files"><li><button>Projekt</button></li></ul>');
    mountShared(async()=>({role:'view',title:'Lesen',rev:1,files:[],messages:[]}));
    const list=document.querySelector('#shared-files');
    return [getComputedStyle(list).display,list.innerText.trim()];
  });
  assert.deepEqual(state,['block','Projekt']);
});

test('Shared view keeps a second draft while the confirmed revision is still missing',async t=>{
  const page=await openSharedPage(t);
  await page.evaluate(()=>{
    window.cleanup();
    const pending=Promise.withResolvers();
    window.failRead=()=>pending.reject(Error('Verbindung unterbrochen'));
    const messages=[{author:'guest',text:'Start'}];
    let reads=0;
    mountShared(async request=>{
      if(request.action==='send'){
        window.sent.push(request);
        messages.push({author:'guest',text:request.text});
        return {ok:true};
      }
      if(++reads===2)return pending.promise;
      if(reads===3)return {unchanged:true};
      return {role:'edit',title:'Zwei Beiträge',rev:messages.length,messages,files:[]};
    });
  });
  const input=page.locator('#shared-input');
  await input.fill('Erster Beitrag');
  await input.press('Enter');
  await input.fill('Zweiter Beitrag');
  await input.press('Enter');
  assert.equal(await page.evaluate(()=>sent.length),1);
  assert.equal(await input.inputValue(),'Zweiter Beitrag');
  await page.evaluate(()=>window.failRead());
  await page.getByText(/Nachricht gesendet.*Verbindung unterbrochen/).waitFor();
  await page.click('#shared-reload');
  await page.getByText(/vor dem nächsten Beitrag/).waitFor();
  assert.ok(await page.isDisabled('#shared-compose button'));
  await page.click('#shared-reload');
  await page.getByText('Erster Beitrag',{exact:true}).waitFor();
  assert.ok(await page.isEnabled('#shared-compose button'));
  assert.equal(await input.inputValue(),'Zweiter Beitrag');
  await input.press('Enter');
  await page.getByText('Zweiter Beitrag',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>sent.map(request=>request.rev)),[1,2]);
});
