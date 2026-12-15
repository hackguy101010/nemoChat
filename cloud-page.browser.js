// Fixed Playwright program, run by Browser Run. No user-provided JavaScript.
// Each request attaches to the same target. Nothing is installed in its DOM.
async function cloudPage({page}, action, allowed) {
  const valid = value => allowed(value);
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
      let sensitive=false,focus='',login=null,protectedFields=0;
      const nodes=document.querySelectorAll(selector);
      for(let i=0;i<nodes.length;i++){
        const e=nodes[i],tag=e.localName,type=tag==='input'?e.type:tag;
        const label=clean(e.getAttribute('aria-label')||e.labels?.[0]?.innerText||e.placeholder||e.innerText||e.title||e.name||type);
        if(type==='file'&&!e.disabled&&files.length<8)files.push({id:i,label,fieldName:e.name,accept:e.accept});
        if(!visible(e)||e.disabled)continue;
        if(/^(password|file|hidden)$/.test(type)||/password|one-time-code|cc-|webauthn/.test(e.autocomplete||'')){
          if(type!=='file'){sensitive=true;protectedFields++}
          if(type==='password'&&!e.readOnly&&!/new-password|one-time-code|cc-/.test(e.autocomplete)&&
             (!e.form||e.form.method==='post'&&new URL(e.form.action).origin===location.origin)){
            const group=e.form||document;
            const possible=[...nodes].slice(0,i).findLastIndex(n=>n.localName==='input'&&['text','email','tel'].includes(n.type)&&
              n.form===e.form&&visible(n)&&!n.disabled&&!n.readOnly&&n.autocomplete!=='one-time-code');
            const button=Array.from(group.querySelectorAll('button,input[type=submit]')).some(el=>
              visible(el)&&/^(log ?in|sign ?in|anmelden|einloggen|weiter|continue|login)(\s|$)/i.test((el.innerText||el.value||'').trim()));
            if((button||e.autocomplete==='current-password')&&[...group.querySelectorAll('input[type=password]')].filter(visible).length===1)
              login={id:i,userId:possible,fieldName:e.name,formPath:e.form?.action.split(/[?#]/)[0]||''};
          }
          continue;
        }
        const editable=['text','search','url','email','tel','textarea','number'].includes(type)&&!e.readOnly;
        const privateField=editable&&(['email','tel'].includes(type)||/email|e-mail|user.?name|benutzer|telefon|address|adresse|straße|name|geburt|birth|postal|ortschaft|plz|phone|mobile|bank|iban|private/i.test([label,e.name,e.autocomplete].join(' ')));
        if(e===document.activeElement&&editable)focus=label;
        if(elements.length>=65)continue;
        const r=e.getBoundingClientRect(),x=Math.max(0,Math.min(innerWidth-1,r.x+r.width/2)),y=Math.max(0,Math.min(innerHeight-1,r.y+r.height/2));
        if(!e.contains(document.elementFromPoint(x,y)))continue;
        let dest='';
        const link=e.closest('a[href]');
        if(link){try{const u=new URL(link.href);dest=u.origin+u.pathname}catch{continue}}
        else if(e.form)dest=e.form.action.split(/[?#]/)[0];
        elements.push({id:i,type,label,editable,privateField,dest:dest.slice(0,260)});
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
      // Quirks-mode pages can have no scrollingElement.
      const root=document.scrollingElement||document.documentElement;
      const scroll=Math.round(scrollY),maxScroll=Math.max(0,root.scrollHeight-innerHeight);
      return {elements,files,focus,sensitive,login:protectedFields===1?login:null,text:sensitive?'':lines.join('\n'),
        title:clean(document.title),scroll,canScrollUp:scroll>0,canScrollDown:scroll<maxScroll-1};
    },selector);
    const address=()=>page.url().split(/[?#]/)[0];
    const stamp=async()=>{
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(page.url()));
      return Array.from(new Uint8Array(digest)).join('.');
    };
    const type=action.type;
    if(type==='afterTransfer'){
      await page.waitForTimeout(1000);
    }else if(type==='open'||type==='visit'){
      const response=await page.goto(action.url,{waitUntil:'domcontentloaded'});
      if(!response)return {error:'navigation'};
    }else{
      if(!valid(page.url()))return {error:'navigation'};
      if(type!=='refresh'&&(action.address!==address()||action.stamp!==await stamp()))return {error:'changed'};
      if(type==='back')await page.goBack({waitUntil:'domcontentloaded'});
      // A previous click may have left the mouse over a menu or widget.
      // Move the document itself, retaining some context between views.
      if(type==='scroll')await page.evaluate(direction=>{
        window.scrollBy({top:direction*Math.round(innerHeight*.77),behavior:'instant'});
      },action.direction);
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
      if(['click','fill','enter'].includes(type)){
        const s=await snapshot();
        const found=s.elements.find(el=>el.id===action.id);
        if(!found||found.label!==action.label||s.sensitive||s.scroll!==action.scroll||
           found.type!==action.kind||found.dest!==action.dest)return {error:'changed'};
        // Match the exact light DOM used to build the list, even on pages
        // with shadow roots. A detached target must fail, never retarget.
        const handle=await page.evaluateHandle(({selector,id})=>document.querySelectorAll(selector)[id],{selector,id:found.id});
        const field=handle.asElement();
        if(!field)return {error:'changed'};
        if(type==='click'){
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
    // A redirect may finish while taking the screenshot. Only repeat the
    // observation, never the action (in particular login, upload or Enter).
    for(let attempt=0;attempt<3;attempt++){
      if(attempt)await page.waitForTimeout(250);
      await page.waitForLoadState('domcontentloaded',{timeout:3000}).catch(()=>{});
      const url=page.url();
      if(!valid(url))return {error:'navigation'};
      try{
        const state=await snapshot();
        const bytes=await page.screenshot({type:'jpeg',quality:68,timeout:4000,scale:'css'});
        const token=await stamp();
        if(page.url()!==url)continue;
        let binary='';
        for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
        return {...state,width,height,address:address(),stamp:token,image:btoa(binary)};
      }catch(error){
        if(page.url()===url&&!/navigation|context was destroyed/i.test(error.message))throw error;
      }
    }
    return {error:'unstable'};
  }finally{await context.unroute('**/*',route).catch(()=>{})}
}
