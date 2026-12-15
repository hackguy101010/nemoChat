// Read-only sources for explicitly configured recurring goals. Normal chat
// pickers and interactive accounts never supply credentials to this module.
export const feeds={
  calendarWatch:['Kalender im Hintergrund','Hauptkalender · nächste 7 Tage, bis zu 60 Termine mit Titel und Zeiten.'],
  gmailWatch:['Gmail im Hintergrund','Bis zu 6 Treffer zum festgelegten Filter mit Betreff, Absender und Textvorschau.'],
  driveWatch:['Drive im Hintergrund','Eine festgelegte Google-Datei (Docs, Sheets oder Slides) als Textauszug.'],
  slackWatch:['Slack-Kanal','Bis zu 10 neue Nachrichten aus dem eingerichteten Kanal.'],
  teamsWatch:['Teams-Kanal','Bis zu 10 Beiträge aus dem eingerichteten Kanal.']
};
const prefix='https://www.googleapis.com/auth/';
const scopes={gmailWatch:prefix+'gmail.readonly',calendarWatch:prefix+'calendar.events.owned.readonly',driveWatch:prefix+'drive.readonly'};
const utf8=new TextEncoder();
const encode=v=>btoa(String.fromCharCode(...new Uint8Array(v)));
const decode=v=>Uint8Array.from(atob(v),c=>c.charCodeAt(0));
const configured=env=>!!(env.AGENT_GOOGLE_CLIENT_ID&&env.AGENT_GOOGLE_CLIENT_SECRET&&env.APP_PASSWORD);
export function connected(env,row,key){
  if(key==='slackWatch')return !!(env.AGENT_SLACK_TOKEN&&/^[CG][A-Z0-9]{5,30}$/.test(env.AGENT_SLACK_CHANNEL||''));
  if(key==='teamsWatch')return !!(env.AGENT_TEAMS_TOKEN&&/^[a-f0-9-]{36}$/i.test(env.AGENT_TEAMS_TEAM||'')&&
    /^19:[\w.-]+@thread\.[\w.-]+$/.test(env.AGENT_TEAMS_CHANNEL||''));
  return Object.hasOwn(scopes,key)&&configured(env)&&!!row.state.connections?.[key];
}
export function connectionInfo(env,row){
  return {google:configured(env)?env.AGENT_GOOGLE_CLIENT_ID:null,scopes,
    stored:Object.keys(row.state.connections||{}),
    ready:Object.keys(feeds).filter(key=>connected(env,row,key))};
}
async function secret(env,space,key,iv){
  const raw=await crypto.subtle.digest('SHA-256',utf8.encode(JSON.stringify(['agent-google',env.AGENT_GOOGLE_CLIENT_ID,
    env.AGENT_GOOGLE_CLIENT_SECRET,env.APP_PASSWORD])));
  const cryptoKey=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  return [{name:'AES-GCM',iv,additionalData:utf8.encode(JSON.stringify([space,key]))},cryptoKey];
}
async function exchange(env,params){
  const body=new URLSearchParams({client_id:env.AGENT_GOOGLE_CLIENT_ID,client_secret:env.AGENT_GOOGLE_CLIENT_SECRET,...params});
  const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error();
  return response.json();
}
export async function connectGoogle(env,row,key,code,origin){
  if(!Object.hasOwn(scopes,key)||!configured(env)||typeof code!=='string'||!code||code.length>4096)throw Error();
  const data=await exchange(env,{grant_type:'authorization_code',code,redirect_uri:origin});
  if(!data.refresh_token||data.refresh_token.length>4096||!data.scope?.split(' ').includes(scopes[key]))throw Error();
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt(...await secret(env,row.id,key,iv),utf8.encode(data.refresh_token));
  (row.state.connections??={})[key]=[encode(iv),encode(cipher)];
}
async function access(env,row,key){
  const [iv,cipher]=row.state.connections[key];
  const plain=await crypto.subtle.decrypt(...await secret(env,row.id,key,decode(iv)),decode(cipher));
  const result=await exchange(env,{grant_type:'refresh_token',refresh_token:new TextDecoder().decode(plain)});
  if(!result.access_token)throw Error();
  return result.access_token;
}

const clip=(v,n)=>typeof v==='string'?v.slice(0,n):'';
export function calendarData(items){
  const events=items.filter(e=>e.status!=='cancelled'&&e.transparency!=='transparent').slice(0,60).map(e=>({
    title:clip(e.summary,150),start:e.start?.dateTime||e.start?.date,end:e.end?.dateTime||e.end?.date
  }));
  const conflicts=[];
  const timed=events.filter(e=>e.start?.includes('T')&&e.end?.includes('T')).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
  for(let i=0;i<timed.length&&conflicts.length<10;i++){
    const a=timed[i];
    for(const b of timed.slice(i+1)){
      if(Date.parse(b.start)>=Date.parse(a.end)||conflicts.length>=10)break;
      const duration=Date.parse(b.end)-Date.parse(b.start);
      let slot=Date.parse(a.end);
      for(const event of timed){
        if(Date.parse(event.start)<slot+duration&&Date.parse(event.end)>slot)slot=Date.parse(event.end);
      }
      conflicts.push({first:a.title,second:b.title,alternative:new Date(slot).toISOString()});
    }
  }
  return {events,conflicts};
}

export async function readFeed(env,row,{key,args},active,now){
  if(!connected(env,row,key)||!await active())throw Error();
  const token=key==='slackWatch'?env.AGENT_SLACK_TOKEN:key==='teamsWatch'?env.AGENT_TEAMS_TOKEN:await access(env,row,key);
  const get=async(url,text=false)=>{
    if(!await active())throw Error();
    const res=await fetch(url,{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(15000),redirect:'error'});
    if(!res.ok)throw Error();
    if(!text)return res.json();
    const reader=res.body.getReader(),decoder=new TextDecoder();
    let out='';
    while(out.length<10000){
      const {done,value}=await reader.read();
      if(done)break;
      out+=decoder.decode(value,{stream:true});
    }
    void reader.cancel();
    return out.slice(0,10000);
  };
  if(key==='calendarWatch'){
    const params=new URLSearchParams({singleEvents:true,orderBy:'startTime',maxResults:60,
      timeMin:new Date(now).toISOString(),timeMax:new Date(now+7*86400000).toISOString(),
      fields:'items(summary,start,end,transparency,status)'});
    const result=await get('https://www.googleapis.com/calendar/v3/calendars/primary/events?'+params);
    return calendarData(result.items||[]);
  }
  if(key==='gmailWatch'){
    const base='https://gmail.googleapis.com/gmail/v1/users/me/messages';
    const list=await get(base+'?'+new URLSearchParams({q:args.query,maxResults:6}));
    return Promise.all((list.messages||[]).slice(0,6).map(async item=>{
      const data=await get(base+'/'+encodeURIComponent(item.id)+'?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&fields=snippet,payload(headers),internalDate');
      return {headers:data.payload?.headers?.slice(0,3).map(h=>[h.name,clip(h.value,180)]),snippet:clip(data.snippet,400),time:data.internalDate};
    }));
  }
  if(key==='driveWatch'){
    const url='https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(args.query);
    const file=await get(url+'?fields=name,mimeType,modifiedTime');
    const mime={'application/vnd.google-apps.document':'text/plain','application/vnd.google-apps.spreadsheet':'text/csv',
      'application/vnd.google-apps.presentation':'text/plain'}[file.mimeType];
    if(!mime)throw Error();
    return {name:clip(file.name,180),modified:file.modifiedTime,text:await get(url+'/export?mimeType='+encodeURIComponent(mime),true)};
  }
  if(key==='slackWatch'){
    const data=await get('https://slack.com/api/conversations.history?limit=10&channel='+env.AGENT_SLACK_CHANNEL);
    if(!data.ok)throw Error();
    return data.messages.slice(0,10).map(m=>({time:m.ts,text:clip(m.text,1100)}));
  }
  if(key==='teamsWatch'){
    const data=await get('https://graph.microsoft.com/v1.0/teams/'+env.AGENT_TEAMS_TEAM+'/channels/'+encodeURIComponent(env.AGENT_TEAMS_CHANNEL)+'/messages?$top=10');
    return data.value.slice(0,10).map(m=>({time:m.createdDateTime,text:clip(m.body?.content,1100)}));
  }
  throw Error();
}
