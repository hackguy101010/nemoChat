import { transfer,maxUpload } from './cloud-transfer.js';
import program from './cloud-page.browser.js';
import { browserLimit } from './browser-reader.js';

const reply=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store','referrer-policy':'no-referrer'}});
const fail=(error,status=400)=>reply({error},status);
const now=()=>Math.floor(Date.now()/1000);
const missing=()=>fail('Sitzung beendet oder abgelaufen. Öffne die Seite erneut.',410);

// HTTP 429 covers several different Browser Run limits. Return only a
// classification, never Cloudflare's response body or other session IDs.
async function limited(response,browser,unopened){
  let {kind,waitMs}=await browserLimit(response,20000);
  if(unopened&&kind==='unknown'&&browser.limits){
    try{
      const info=await browser.limits();
      if(info.maxConcurrentSessions>0&&info.activeSessions?.length>=info.maxConcurrentSessions)kind='concurrent';
      else if(info.allowedBrowserAcquisitions===0)kind='rate';
    }catch{/* An unavailable limits API does not establish a daily cap. */}
  }
  const error={
    daily:'Cloudflare meldet, dass die Browserzeit für heute aufgebraucht ist.',
    concurrent:'Alle Cloudflare-Browserplätze sind belegt. Schließe ungenutzte Browser-Sitzungen oder warte, bis ein Platz frei wird.',
    rate:'Cloudflare begrenzt die Häufigkeit der Browseranfragen.',
    unknown:'Cloudflare hat die Browseranfrage begrenzt (HTTP 429). Der genaue Grund ist unbekannt.'
  }[kind];
  const retryAt=kind==='daily'?(Math.floor(Date.now()/86400000)+1)*86400000:
    response.headers.has('retry-after')&&Number.isFinite(waitMs)?Date.now()+waitMs:null;
  // A retry is only safe if the initial request never acquired a tab.
  const retryMs=unopened&&waitMs!==null&&waitMs<=25000?Math.max(1000,Math.ceil(waitMs)):null;
  return reply({error,limit:kind,retryAt,retryMs},429);
}

// Also serialized into the Playwright runner. Never grant a scheme, port or
// network address supplied by the model. The remote browser has no Nemo cookies.
function publicSite(value){
  if(typeof value!=='string'||value.length>3000)return false;
  try{
    const u=new URL(value),host=u.hostname.toLowerCase();
    return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&
      /^(?:[a-z0-9][a-z0-9-]*\.)+[a-z][a-z0-9-]+$/.test(host)&&
      !/(^|\.)(localhost|internal|local|lan|home|invalid|test|onion|localdomain|arpa|nip\.io|sslip\.io)$/.test(host);
  }catch{return false}
}

function command(b,binary){
  const small=(s,n)=>typeof s==='string'&&s.length<=n;
  const {type}=b;
  if(type==='open'||type==='visit')return publicSite(b.url)?{type,url:b.url}:null;
  if(['close','refresh','back','live'].includes(type))return {type};
  if(type==='tap'&&Number.isInteger(b.x)&&b.x>=0&&b.x<1120&&Number.isInteger(b.y)&&b.y>=0&&b.y<700)
    return {type,x:b.x,y:b.y};
  if(type==='scroll'&&[1,-1].includes(b.direction))return {type,direction:b.direction};
  if(type==='key'&&['Enter','Tab','Escape','Backspace','ArrowDown','ArrowUp'].includes(b.key))return {type,key:b.key};
  if(type==='type'&&small(b.text,1500)&&small(b.focus,100)&&b.focus)return {type,text:b.text,focus:b.focus};
  if(type==='login'&&!binary&&b.approve===true&&Number.isInteger(b.id)&&b.id>=0&&Number.isInteger(b.userId)&&b.userId>=-1&&
     small(b.password,1024)&&b.password&&small(b.account,320)&&(b.userId<0||b.account)&&small(b.fieldName,250)&&small(b.formPath,3000))
    return {type,id:b.id,userId:b.userId,password:b.password,account:b.account,fieldName:b.fieldName,formPath:b.formPath};
  if(b.approve!==true||!Number.isInteger(b.id)||b.id<0||!small(b.label,100)||!Number.isInteger(b.scroll))return null;
  const target={type,id:b.id,label:b.label,scroll:b.scroll};
  if(type==='upload'){
    if(!small(b.name,160)||!b.name||/[\\/\x00-\x1f]/.test(b.name)||['.','..'].includes(b.name)||
       !small(b.mime,100)||!/^[-\w.+]+\/[-\w.+]+$/.test(b.mime))return null;
    if(binary&&Number.isSafeInteger(b.size)&&b.size>0&&b.size<=maxUpload&&small(b.fieldName,250)&&small(b.accept,500))
      return {...target,name:b.name,size:b.size,mime:b.mime,fieldName:b.fieldName,accept:b.accept};
    return null;
  }
  if(!['click','fill','enter'].includes(type)||!small(b.kind,32)||!small(b.dest,260))return null;
  if(type==='fill'&&(!small(b.text,500)||!b.text))return null;
  return {...target,kind:b.kind,dest:b.dest,...(type==='fill'?{text:b.text}:{})};
}

export async function cloudBrowser(req,{DB:db,BROWSER:browser},sid){
  if(!browser?.script||!browser.closeSession)return fail('Cloudflare Browser Run ist nicht eingerichtet.',503);
  const binary=req.headers.get('content-type')==='application/octet-stream';
  if(!binary&&!req.headers.get('content-type')?.startsWith('application/json'))return fail('JSON erwartet.',415);
  if(Number(req.headers.get('content-length'))>(binary?maxUpload:48000))return fail('Datei zu groß.',413);
  let body;
  try{body=binary?JSON.parse(decodeURIComponent(req.headers.get('x-nemo-upload'))):await req.json()}
  catch{return fail('Ungültige Anfrage.')}
  let action=body&&command(body,binary);
  if(binary&&(action?.type!=='upload'||!req.body))return fail('Ungültige Datei.');
  if(!action)return fail('Prüfe die Aktion und verwende eine öffentliche HTTPS-Adresse.');
  const start=action.type==='open',handle=start?crypto.randomUUID():body.handle;
  if(!start&&(typeof handle!=='string'||!/^[a-f0-9-]{36}$/.test(handle)))return missing();
  const close=async session=>{if(session)await browser.closeSession(session).catch(()=>{})};
  const remove=()=>db.prepare('DELETE FROM auth_browsers WHERE handle=? AND sid=? RETURNING session').bind(handle,sid).first();
  if(action.type==='close'){
    await close((await remove())?.session);
    return reply({closed:true});
  }
  let sessionId,targetId,mobile=body.mobile===true,step=0;
  if(!start){
    if(!Number.isSafeInteger(body.step)||body.step<0)return fail('Schrittnummer fehlt.');
    if(!['refresh','live'].includes(action.type)&&!publicSite(body.address))return fail('Seite erneut prüfen.');
    // Atomic single-use revision: duplicate taps and a delayed approval cannot
    // execute the same action twice. Never persist URLs, form data or screenshots.
    const row=await db.prepare(`UPDATE auth_browsers SET busy=1,step=step+1
      WHERE handle=? AND sid=? AND step=? AND busy=0 AND expires>? RETURNING *`)
      .bind(handle,sid,body.step,now()).first();
    if(!row)return missing();
    ({session:sessionId,target:targetId,step}=row);mobile=!!row.mobile;
    action.address=body.address;
    action.stamp=typeof body.stamp==='string'?body.stamp.slice(0,128):'';
  }
  let keep=false;
  try{
    let data;
    if(action.type==='live'){
      const link=await browser.getLiveView(sessionId,{targetId,mode:'tab',expiresInMs:60000});
      const u=new URL(link.devtoolsFrontendUrl);
      if(u.origin!=='https://live.browser.run'||u.username||u.password)throw Error();
      data={live:u.href};
    }else{
      // Never serialize the credential payload or file into script source.
      if(action.type==='login'||action.type==='upload'){
        const sent=await transfer(browser,sessionId,targetId,action,req.body,req.signal);
        if(!sent)return fail('Das Formular hat sich geändert oder wird nicht unterstützt. Die Übertragung wurde gestoppt.',409);
        action={type:'afterTransfer'};
      }
      const code='async ctx => ('+program+')(ctx,'+JSON.stringify({...action,mobile})+',('+publicSite.toString()+'))';
      const opts={library:'playwright',timeout:30000,...(start?{keepAlive:120000,recording:false}:{sessionId,targetId})};
      let response;
      try{response=await browser.script(code,opts)}
      catch(error){
        if(error?.status!==429&&!/\b(?:code|status)[:= ]+429\b/i.test(error?.message||''))throw error;
        return await limited(new Response(String(error.message||''),{status:429}),browser,start);
      }
      if(start){
        sessionId=response.headers.get('cf-browser-session-id');
        targetId=response.headers.get('cf-browser-target-id');
      }
      if(response.status===429)return await limited(response,browser,start&&!sessionId&&!targetId);
      if(!start&&[404,410].includes(response.status))return missing();
      if(!response.ok||!sessionId||!targetId)return fail('Cloudflare konnte den Schritt nicht abschließen (HTTP '+response.status+').',502);
      const result=await response.json();
      if(!result.success||!result.result)throw Error();
      data=result.result;
      if(data.error==='unstable')return fail('Die Seite wechselt ständig. Prüfe vor einem neuen Versuch, ob die letzte Aktion schon ausgeführt wurde.',409);
      if(data.error==='changed'&&!start)data={changed:true};
      else if(data.error||!publicSite(data.address)||typeof data.image!=='string'||!data.image.startsWith('/9j/'))
        return fail('Diese Seite ist nicht erreichbar oder wird nicht unterstützt.',422);
    }
    if(req.signal.aborted)return fail('Abgebrochen.',499);
    // Browser Run releases idle browsers after two minutes. A user in Live
    // View may still be connected, so allow a longer window to return to Nemo.
    const expires=now()+1800;
    if(start)await db.prepare('INSERT INTO auth_browsers (handle,sid,session,target,mobile,step,busy,expires) VALUES (?,?,?,?,?,0,0,?)')
      .bind(handle,sid,sessionId,targetId,Number(mobile),expires).run();
    else if(!(await db.prepare('UPDATE auth_browsers SET busy=0,expires=? WHERE handle=? AND sid=? AND step=?')
      .bind(expires,handle,sid,step).run()).meta.changes)return missing();
    keep=true;
    return reply({...data,handle,step});
  }catch{
    return fail('Browser-Sitzung unterbrochen. Prüfe vor einem erneuten Versuch, ob die letzte Aktion bereits ausgeführt wurde.',502);
  }finally{
    if(!keep){
      await close(sessionId);
      if(!start)await remove();
    }
  }
}
