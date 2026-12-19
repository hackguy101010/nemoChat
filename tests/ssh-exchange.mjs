// Local workerd smoke test with disposable D1 and a synthetic frame.
import * as runtime from 'miniflare';
import { buildSync } from 'esbuild';
import assert from 'node:assert/strict';
const script=buildSync({stdin:{contents:`import { desktopExchange,relay } from './ssh-desktop.js';
  export class Exchange{
    constructor(state,env){this.env=env}
    async fetch(r){return desktopExchange(this,r)}
  }
  export default {async fetch(r,env){const {action,data}=await r.json();return relay(env,{session:'q',revision:'x'},action,data)}}`,
  resolveDir:process.cwd()},bundle:true,format:'esm',write:false}).outputFiles[0].text;
const options={workers:[{name:'test',script,modules:true,compatibilityDate:'2025-08-01',
  durableObjects:{CHAT_REPLIES:{className:'Exchange',useSQLite:true}},d1Databases:['DB']}]};
const mf=new runtime.Miniflare(runtime.convertV4MiniflareOptions?.(options)??options);
try {
  const db=await mf.getD1Database('DB');
  await db.exec(`CREATE TABLE ssh_sessions(access TEXT,session TEXT,revision TEXT,mode TEXT,ceiling TEXT,seen INTEGER);
CREATE TABLE ssh_access(id TEXT,pairing TEXT);
CREATE TABLE ssh_resource(slot INTEGER,pairing TEXT);
CREATE TABLE agent_spaces(id TEXT,rev TEXT);
INSERT INTO ssh_sessions VALUES ('a','q','x','read+desktop','read+desktop',${Date.now()});
INSERT INTO ssh_access VALUES ('a','p');
INSERT INTO ssh_resource VALUES (1,'p');
INSERT INTO agent_spaces VALUES ('personal','rev');`);
  const post=async(action,data={})=>{const r=await mf.dispatchFetch('https://example.test',{method:'POST',body:JSON.stringify({action,data})});return r.json()};
  const pending=post('submit',{packet:{nonce:'t',at:Date.now(),op:'view'},area:'personal',rev:'rev'});
  let ticket;
  for(let n=0;n<20&&!ticket;n++){await new Promise(r=>setTimeout(r,50));ticket=(await post('pull')).desktop}
  assert.equal(ticket?.id,'t');
  const confirm=await post('confirm',ticket);
  assert.equal(confirm.packet.op,'view');
  const frame='A'.repeat(2200000);
  assert.equal((await post('finish',{...ticket,status:200,result:{frame}})).ok,true);
  assert.equal((await pending).frame?.length,frame.length);
  console.log('workerd: confirmed one ticket and relayed 2,200,000 bytes');
}finally{await mf.dispose()}
