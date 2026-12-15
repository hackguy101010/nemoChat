// Runs in an isolated JS world in the top frame. Never read credentials back.
function receive(meta,payload){
  if(window!==window.top||location.origin!==meta.origin||location.href!==meta.href)return false;
  const shown=e=>e&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&getComputedStyle(e).opacity!=='0';
  const visible=e=>shown(e)&&!e.disabled;
  const fields=document.querySelectorAll('a[href],button,input,textarea,select,[role="button"],[role="link"],[contenteditable="true"]');
  const field=fields[meta.id];
  if(!field||field.disabled||field.localName!=='input')return false;
  if(field.form&&new URL(field.form.action).origin!==meta.origin)return false;
  if(meta.type==='upload'){
    if(field.type!=='file'||(field.name||'')!==meta.fieldName||field.accept!==meta.accept)return false;
    const transfer=new DataTransfer();
    transfer.items.add(new File(this,meta.name,{type:meta.mime}));
    field.files=transfer.files;
    field.dispatchEvent(new Event('input',{bubbles:true}));
    field.dispatchEvent(new Event('change',{bubbles:true}));
    return true;
  }
  const validLogin=()=>field.isConnected&&location.href===meta.href&&visible(field)&&field.type==='password'&&
    !/new-password|one-time-code|cc-/.test(field.autocomplete)&&!field.readOnly&&field.name===meta.fieldName&&
    (field.form?.action.split(/[?#]/)[0]||'')===meta.formPath&&(!field.form||field.form.method==='post');
  if(!validLogin())return false;
  const group=field.form||document;
  const boxes=Array.from(group.querySelectorAll('input[type=password]')).filter(visible);
  if(boxes.length!==1||boxes[0]!==field)return false;
  const user=meta.userId>=0?fields[meta.userId]:null;
  if(meta.userId>=0&&(!visible(user)||user.form!==field.form||!['email','text','tel'].includes(user.type)))return false;
  const loginButton=()=>Array.from(group.querySelectorAll('button,input[type=submit]')).find(el=>
    shown(el)&&el.form===field.form&&/^(log ?in|sign ?in|anmelden|einloggen|weiter|continue|login)(\s|$)/i.test((el.innerText||el.value||'').trim()));
  const validButton=el=>el?(!el.hasAttribute('formaction')||new URL(el.formAction).origin===meta.origin)&&
    (!el.hasAttribute('formmethod')||el.formMethod==='post'):field.autocomplete==='current-password';
  if(!validButton(loginButton()))return false;
  const set=(el,value)=>{
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    setter.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));
    el.dispatchEvent(new Event('change',{bubbles:true}));
  };
  if(user)set(user,payload.account);
  if(!validLogin()||!validButton(loginButton()))return false;
  set(field,payload.password);
  const submit=loginButton();
  if(!validLogin()||!validButton(submit))return false;
  if(submit){if(submit.disabled)return false;submit.click();return true}
  if(field.form&&field.form.method==='post'){field.form.requestSubmit();return true}
  field.focus();
  return 'enter';
}
