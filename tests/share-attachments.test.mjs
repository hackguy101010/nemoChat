import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chatShares} from '../shares.js';
import {memoryD1,base} from './auth-helper.mjs';

test('Sharing rejects ambiguous filenames before storing a room or attachment',async t=>{
  const DB=memoryD1();
  t.after(()=>DB.close());
  const env={DB,APP_PASSWORD:crypto.randomUUID()};
  async function create(name){
    const body=new FormData();
    body.append('data',JSON.stringify({chat:'example',action:'create',hours:1,role:'view',title:'Dateien',messages:[]}));
    body.append('file',new Blob(['Text']),name);
    return chatShares(new Request(base+'/api/shares',{method:'POST',body}),env,true);
  }
  for(const name of ['Schein\u202egnp.txt','Foto\u2066.jpg','   ','..']){
    const result=await create(name);
    assert.equal(result.status,400);
    assert.match((await result.json()).error,/Dateiname/);
    assert.equal(DB.prepare('SELECT count(*) n FROM share_rooms').first().n,0);
  }
  assert.equal((await create('Übersicht 1.txt')).status,201);
});
