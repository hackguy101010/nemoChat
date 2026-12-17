import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {visibleAnswer} from '../shared-tools.js';
import {taskBackground} from '../task-context.js';
import {completion} from '../task-model.js';

test('Only completed model answers reach previews and scheduled results',async t=>{
  for(const text of ['<THINK >intern','<think>offen','<think><think>Text</think>intern','intern</think','<think/>intern',null,{}])
    assert.equal(visibleAnswer(text),'');
  assert.equal(visibleAnswer('Text <thinker>'), 'Text <thinker>');
  assert.equal(visibleAnswer('intern</Think >Antwort'), 'Antwort');
  let content='<think >intern';
  t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{message:{content}}]}));
  await assert.rejects(completion({},[],10),{retryable:true});
  content='<THINK>intern</THINK>Fertig';
  assert.equal(await completion({},[],10),'Fertig');
});

test('Scheduled chat excerpts ignore active generations and incomplete reasoning before ranking',async t=>{
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  sql.exec('CREATE TABLE chats(id TEXT, ts INTEGER, data TEXT, del INTEGER)');
  const msgs=[
    {role:'user',content:'Frage zu <think>'},
    {role:'assistant',content:'<THINK>intern</THINK>Antwort'},
    {role:'assistant',content:'<think >intern'},
    {role:'assistant',content:'<think>intern</think><THINK>intern'},
    {role:'assistant',content:'intern',gen:true},
    {role:'assistant',content:'intern',delivery:{}},
    {role:'assistant',content:'intern',err:'Fehler'},
    {role:'assistant',content:'<thinker>Element</thinker>'}
  ];
  sql.prepare('INSERT INTO chats VALUES(?,?,?,0)').run('a',1,JSON.stringify({title:'Test',msgs}));
  const db={prepare:query=>({
    first:()=>sql.prepare(query).get(),
    bind:(...values)=>({all:()=>({results:sql.prepare(query).all(
      Object.fromEntries(values.map((v,i)=>['?'+(i+1),v]))
    )})})
  })};
  for(const task of ['Bitte','Antwort','Antwort Frage']){
    const result=await taskBackground(db,{task},{context_source:'all'});
    assert.deepEqual(result.chats.map(row=>row.text),['Frage zu <think>','Antwort','<thinker>Element</thinker>']);
  }
  assert.equal(await taskBackground(db,{task:'Antwort'},{context_source:'none'}),null);
});
