import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

async function openStrip(t){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  await page.setContent('<section id="chat-project-files"><div id="chat-project-list"></div><div id="chat-project-status"></div></section>');
  await page.evaluate(()=>{
    window.$=s=>document.querySelector(s);
    window.curId='one';
    window.cur=()=>({projectId:'test'});
    window.previewType=()=>'text/plain';
    window.previews=[];
    window.showPreview=file=>previews.push(file.name);
    window.pending=[];
    window.nemoFetch=async (url,{signal})=>{
      const id=new URL(url,'https://nemo.test').searchParams.get('id');
      if(!id)return Response.json({files:['A','B'].map(id=>({id,name:id+'.txt'}))});
      const job=Promise.withResolvers();
      pending.push({...job,signal});
      return job.promise;
    };
  });
  await page.addScriptTag({path:'project-media.client.js'});
  await page.evaluate(()=>syncChatFileStrip('test'));
  return page;
}

test('Project file strip ignores delayed previews and stale errors after a newer selection',async t=>{
  const page=await openStrip(t);
  const a=page.getByText('A.txt'),b=page.getByText('B.txt');
  await a.click();await b.click();
  await page.evaluate(()=>pending[1].resolve(new Response('B')));
  await page.waitForFunction(()=>previews.length===1);
  await page.evaluate(()=>pending[0].resolve(new Response('A')));
  await page.waitForSelector('#chat-project-list button:first-child:enabled');
  assert.deepEqual(await page.evaluate(()=>previews),['B.txt']);
  await a.click();await b.click();
  await page.evaluate(()=>pending[2].reject(Error('Veraltet')));
  assert.equal(await page.innerText('#chat-project-status'),'Datei wird geladen …');
  await page.evaluate(()=>pending[3].reject(Error('Aktuell')));
  await page.getByText('Aktuell').waitFor();
  assert.ok(await page.evaluate(()=>pending[0].signal.aborted&&pending[2].signal.aborted));
});

test('Switching chats in one project cancels a preview even after returning',async t=>{
  const page=await openStrip(t);
  await page.getByText('A.txt').click();
  await page.evaluate(async()=>{
    curId='two';await syncChatFileStrip('test');
    curId='one';await syncChatFileStrip('test');
    pending[0].resolve(new Response('A'));
  });
  await page.waitForSelector('#chat-project-list button:first-child:enabled');
  assert.deepEqual(await page.evaluate(()=>previews),[]);
  assert.equal(await page.innerText('#chat-project-status'),'');
});
