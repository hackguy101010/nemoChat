// Local workerd smoke test. Real D1, ChatReply, worker/helper handlers and
// desktop grants, with an ephemeral owner fixture and synthetic helper frame.
import * as runtime from 'miniflare';
import { buildSync } from 'esbuild';
import assert from 'node:assert/strict';

const script=buildSync({stdin:{contents:`
  import { desktop } from './agent-desktop.js';
  import { ensureAgent,getSpace } from './agent-store.js';
  import { chatSshCommands,helperSshCommands } from './ssh-commands.js';
  import { manageSshResource } from './ssh-resource.js';
  export { ChatReply } from './chat-reply.js';
  export default {async fetch(r,env){
    const path=new URL(r.url).pathname;
    if(path==='/api/ssh-agent')return helperSshCommands(r,env.DB,env);
    if(r.headers.get('x-test-owner')!==env.OWNER)return new Response(null,{status:403});
    if(path==='/api/ssh-resource')return manageSshResource(r,env.DB,env);
    if(path==='/api/ssh-access')return chatSshCommands(r,env.DB,env);
    await ensureAgent(env.DB);
    const row=await getSpace(env.DB,'personal',true);
    return desktop(env,row,await r.json(),Date.now());
  }}`,resolveDir:process.cwd()},loader:{'.browser.js':'text'},bundle:true,format:'esm',write:false}).outputFiles[0].text;
const owner=crypto.randomUUID();
const options={workers:[{name:'test',script,modules:true,compatibilityDate:'2025-08-01',bindings:{OWNER:owner},
  durableObjects:{CHAT_REPLIES:{className:'ChatReply',useSQLite:true}},d1Databases:['DB']}]};
const mf=new runtime.Miniflare(runtime.convertV4MiniflareOptions?.(options)??options);
try {
  const request=async(path,data,method='POST',status=200,token)=>{
    const headers=token?{authorization:'Bearer '+token}:{'x-test-owner':owner};
    if(data?.type==='deskResult')headers['x-nemo-desktop']='result';
    const r=await mf.dispatchFetch('https://example.test'+path,{method,headers,body:JSON.stringify(data)});
    assert.equal(r.status,status,path);
    return r.json();
  };
  const db=await mf.getD1Database('DB');
  const {pairing}=await request('/api/ssh-resource',undefined,'POST',201);
  const {access,token}=await request('/api/ssh-access?pairing='+pairing,undefined,'POST',201);
  const session=crypto.randomUUID();
  const helper=data=>request('/api/ssh-agent',{session,protocol:2,...data},'POST',200,token);
  await helper({type:'poll',programs:[],ceiling:'read',windows:false,canDesktop:true});
  const toggle=async allowDesktop=>{
    const {catalog}=await request('/api/ssh-resource',undefined,'GET');
    return request('/api/ssh-access?pairing='+pairing+'&access='+access,
      {session,revision:catalog.revision,allowDesktop,mode:'read'},'PATCH');
  };
  const {catalog}=await toggle(true);
  const ssh={session,revision:catalog.revision};
  const {token:viewer}=await request('/desktop',{op:'authorize',scope:'once',ssh});
  const pull=async()=>{
    for(let n=0;n<40;n++){
      await new Promise(resolve=>setTimeout(resolve,30));
      const {desktop}=await helper({type:'poll'});
      if(desktop)return desktop;
    }
    assert.fail('No desktop ticket');
  };
  const pending=request('/desktop',{op:'view',token:viewer,ssh});
  const ticket=await pull();
  const {packet}=await helper({type:'deskConfirm',...ticket});
  assert.equal(packet.op,'view');
  assert.notEqual(packet.token,viewer);
  assert.equal((await helper({type:'deskConfirm',...ticket})).packet,undefined);
  const frame='/9j/'+'A'.repeat(2199996);
  const result={frame,active:true,take:false,backup:false,until:Date.now()+60000};
  assert.equal((await helper({type:'deskResult',...ticket,status:200,result})).ok,true);
  assert.equal((await pending).frame?.length,frame.length);
  const next=request('/desktop',{op:'view',token:viewer,ssh},'POST',403);
  const abandoned=await pull();
  await toggle(false);
  assert.equal((await next).frame,undefined);
  assert.equal((await helper({type:'deskConfirm',...abandoned})).packet,undefined);
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM ssh_requests').first('n'),0);
  console.log('workerd: pairing, read-only grant, 2,200,000-byte frame, single delivery and revocation passed');
}finally{await mf.dispose()}
