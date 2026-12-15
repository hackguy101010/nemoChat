// Fixed Playwright program, run by Browser Run. No user-provided JavaScript.
// Each request attaches to the same target. Nothing is installed in its DOM.
async function cloudPage({page}, action, allowed) {
  const valid = value => allowed(value, action.self);
  const width=action.mobile?412:1120, height=action.mobile?580:700;
  page.setDefaultTimeout(4500);
  page.setDefaultNavigationTimeout(14000);
  const context=page.context();
  const route=route=>valid(route.request().url()) ? route.continue() : route.abort();
  await context.route('**/*',route);
  try {
    await page.setViewportSize({width,height});
    const selector='a[href],button,input,textarea,select,[role="button"],[role="link"],[contenteditable="true"]';
    // Describe only controls a user can see. Never extract input values.
    const snapshot=()=>page.evaluate(selector=>{
      const clean=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,100);
      const visible=e=>{
        const r=e.getBoundingClientRect();
        return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.top<innerHeight&&r.left<innerWidth&&
          getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).opacity!=='0';
      };
      const elements=[],files=[];
      let sensitive=false,focus='';
      const nodes=document.querySelectorAll(selector);
      for(let i=0;i<nodes.length;i++){
        const e=nodes[i],tag=e.localName,type=tag==='input'?e.type:tag;
        const label=clean(e.getAttribute('aria-label')||e.labels?.[0]?.innerText||e.placeholder||e.innerText||e.title||e.name||type);
        if(type==='file'&&!e.disabled&&files.length<8)files.push({id:i,label,accept:clean(e.accept)});
        if(!visible(e)||e.disabled)continue;
        if(/^(password|file|hidden)$/.test(type)||/password|one-time-code|cc-|webauthn/.test(e.autocomplete||'')){
          if(type!=='file')sensitive=true;
          continue;
        }
        const editable=['text','search','url','email','tel','textarea','number'].includes(type)&&!e.readOnly;
        if(e===document.activeElement&&editable)focus=label;
        if(elements.length>=65)continue;
        const r=e.getBoundingClientRect(),x=Math.max(0,Math.min(innerWidth-1,r.x+r.width/2)),y=Math.max(0,Math.min(innerHeight-1,r.y+r.height/2));
        if(!e.contains(document.elementFromPoint(x,y)))continue;
        let dest='';
        const link=e.closest('a[href]');
        if(link){try{const u=new URL(link.href);dest=u.origin+u.pathname}catch{continue}}
        else if(e.form)dest=e.form.action.split(/[?#]/)[0];
        elements.push({id:i,type,label,editable,dest:dest.slice(0,260)});
      }
      const lines=[];
      const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
      const range=document.createRange();
      for(let n,count=0,size=0;(n=walker.nextNode())&&count++<20000&&size<6500;){
        if(!n.textContent.trim()||n.parentElement.closest('script,style,noscript,textarea,input,select,[contenteditable]'))continue;
        range.selectNodeContents(n);
        const box=range.getBoundingClientRect();
        if(box.height&&box.width&&box.bottom>0&&box.top<innerHeight&&box.right>0&&box.left<innerWidth&&getComputedStyle(n.parentElement).visibility==='visible'){
          const text=n.textContent.trim().slice(0,2000);lines.push(text);size+=text.length;
        }
      }
      return {elements,files,focus,sensitive,text:sensitive?'':lines.join('\n'),title:clean(document.title),scroll:Math.round(scrollY)};
    },selector);
    const address=()=>page.url().split(/[?#]/)[0];
    const stamp=async()=>{
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(page.url()));
      return Array.from(new Uint8Array(digest)).join('.');
    };
    const type=action.type;
    if(type==='open'||type==='visit'){
      const response=await page.goto(action.url,{waitUntil:'domcontentloaded'});
      if(!response)return {error:'navigation'};
    }else{
      if(!valid(page.url()))return {error:'navigation'};
      if(type!=='refresh'&&(action.address!==address()||action.stamp!==await stamp()))return {error:'changed'};
      if(type==='back')await page.goBack({waitUntil:'domcontentloaded'});
      if(type==='scroll')await page.mouse.wheel(0,action.direction*Math.round(height*.77));
      if(type==='tap'){
        const external=await page.evaluate(({x,y})=>{
          const a=document.elementFromPoint(x,y)?.closest('a[href]');
          return a?.target==='_blank'?a.href:null;
        },{x:action.x,y:action.y});
        if(external&&!valid(external))return {error:'navigation'};
        if(external)await page.goto(external,{waitUntil:'domcontentloaded'});
        else await page.mouse.click(action.x,action.y);
      }
      if(type==='key')await page.keyboard.press(action.key);
      if(type==='type'){
        const s=await snapshot();
        if(!s.focus||s.sensitive||s.focus!==action.focus)return {error:'changed'};
        await page.keyboard.insertText(action.text);
      }
      if(['click','fill','enter','upload'].includes(type)){
        const s=await snapshot(),file=type==='upload';
        const found=(file?s.files:s.elements).find(el=>el.id===action.id);
        if(!found||found.label!==action.label||s.sensitive||s.scroll!==action.scroll||
           (!file&&(found.type!==action.kind||found.dest!==action.dest)))return {error:'changed'};
        // Match the exact light DOM used to build the list, even on pages
        // with shadow roots. A detached target must fail, never retarget.
        const handle=await page.evaluateHandle(({selector,id})=>document.querySelectorAll(selector)[id],{selector,id:found.id});
        const field=handle.asElement();
        if(!field)return {error:'changed'};
        if(file){
          await field.setInputFiles({name:action.name,mimeType:action.mime,buffer:Buffer.from(action.data,'base64')});
        }else if(type==='click'){
          const link=await field.evaluate(el=>el.closest('a[href]')?.href||'');
          if(link&&!valid(link))return {error:'navigation'};
          if(link&&await field.evaluate(el=>el.closest('a')?.target==='_blank'))await page.goto(link,{waitUntil:'domcontentloaded'});
          else await field.click();
        }else if(!found.editable)return {error:'changed'};
        else if(type==='fill')await field.fill(action.text);
        else await field.press('Enter');
      }
    }
    await page.waitForTimeout(type==='refresh'?60:350);
    await page.waitForLoadState('domcontentloaded',{timeout:4500}).catch(()=>{});
    if(!valid(page.url()))return {error:'navigation'};
    const url=page.url(),state=await snapshot();
    const bytes=await page.screenshot({type:'jpeg',quality:68,timeout:6000,scale:'css'});
    if(page.url()!==url)return {error:'changed'};
    let binary='';
    for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    return {...state,width,height,address:address(),stamp:await stamp(),image:btoa(binary)};
  }finally{await context.unroute('**/*',route).catch(()=>{})}
}
