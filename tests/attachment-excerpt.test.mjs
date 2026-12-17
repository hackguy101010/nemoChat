import {test} from 'node:test';
import assert from 'node:assert/strict';
import {attachmentExcerpt,textPrefix} from '../shared-tools.js';

test('Text attachments preserve UTF-8 across chunks and stop at a complete character',async()=>{
  for(const [text,limit] of [
    ['',8],['  \r\n',1],[' \ufeffHallo  ',5],['a'.repeat(65535)+'😀',65537],
    ['a'.repeat(65535)+'😀',65536],['x'.repeat(149999)+'😀',150000],
    [' '.repeat(70000)+'gut'+' '.repeat(70000),3],
    ['gut'+' '.repeat(70000)+'Ende',5],['漢字ÄÖÜ',3],['😀😀',3]
  ]){
    const original=text.trim();
    const result=await attachmentExcerpt(new Blob([text]),limit);
    const expected=original.slice(0,limit);
    assert.deepEqual(result,{text:expected.isWellFormed()?expected:expected.slice(0,-1),cut:original.length>limit});
  }
  assert.equal(textPrefix('x'.repeat(5999)+'😀',6000).length,5999);
});

test('Long text attachments do not read the full file for the excerpt',async()=>{
  const file=new Blob(['x'.repeat(1000000)]);
  let bytes=0;
  const source={size:file.size,slice(start,end){bytes+=end-start;return file.slice(start,end)}};
  assert.deepEqual(await attachmentExcerpt(source,150000),{text:'x'.repeat(150000),cut:true});
  assert.ok(bytes<=3*65536);
});
