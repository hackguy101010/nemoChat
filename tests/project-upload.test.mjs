import {test} from 'node:test';
import assert from 'node:assert/strict';
import {base,memoryD1} from './auth-helper.mjs';
import {ensureProjects} from '../projects.js';
import {handleProjectFiles} from '../project-files.js';

async function fixture(t){
  const DB=memoryD1(),project=crypto.randomUUID();
  t.after(()=>DB.close());
  await ensureProjects(DB);
  DB.prepare('INSERT INTO projects(id,name,facts,revision) VALUES(?,?,?,1)').bind(project,'Beispiel','').run();
  const url=base+'/api/project-files?project='+project;
  const upload=(name,text,excerpt)=>{
    const body=new FormData();
    body.append('file',new Blob([text],{type:'text/plain'}),name);
    body.append('excerpt',excerpt);
    return handleProjectFiles(new Request(url+'&id='+crypto.randomUUID(),{method:'PUT',body}),{DB});
  };
  return {DB,upload};
}

test('Project upload counts normalized line endings and enforces the excerpt budget',async t=>{
  const {DB,upload}=await fixture(t);
  const excerpt='abc\n'.repeat(3000);
  const response=await upload('Zeilen.txt',excerpt+'Ende',excerpt);
  assert.equal(response.status,201);
  const row=DB.prepare('SELECT size,excerpt FROM project_files').first();
  assert.equal(row.size,12004);
  assert.equal(row.excerpt,excerpt);
  assert.equal((await upload('Mehr.txt','Text',excerpt+'x')).status,400);
  assert.equal(DB.prepare('SELECT count(*) n FROM project_files').first().n,1);
});

test('Project upload rejects direction overrides but keeps international filenames',async t=>{
  const {DB,upload}=await fixture(t);
  for(const name of ['Bericht\u202egnp.txt','Abc\u2066.txt']){
    assert.equal((await upload(name,'Hi','Hi')).status,400);
  }
  assert.equal((await upload('Grüße 世界.txt','Hi','Hi')).status,201);
  assert.equal(DB.prepare('SELECT count(*) n FROM project_files').first().n,1);
});
