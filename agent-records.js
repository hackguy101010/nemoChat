// Manual records, scoped to the agent space. They never convey permissions.
export const kinds=['Persönliches','Projekte','Entscheidungen','Erfahrungen','Aufgaben','Beziehungen','Verlauf','Regeln'];
const clean=v=>v.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const families=[
  'auto autos wagen pkw fahrzeug fahrzeuge', 'reise reisen urlaub ferien ausflug', 'meeting besprechung termin termine kalender konferenz',
  'budget kosten preis preise ausgaben', 'frist deadline abgabe abgabetermin', 'arbeit beruf job', 'haus wohnung zuhause',
  'test tests testen prüfung überprüfen kontrolle', 'software code programm programmierung', 'fehler bug bugs problem probleme',
  'veröffentlichung release deployment deploy auslieferung', 'entwurf konzept plan skizze', 'aufgabe aufgaben todo todos',
  'kontakt ansprechpartner kontakte personen', 'regel regeln vorgabe vorgaben', 'entscheidung entscheidungen beschluss begründung'
].map(s=>s.split(' '));
export function related(words){
  const set=new Set(words);
  for(const group of families)if(group.some(w=>set.has(w)))for(const w of group)set.add(w);
  return [...set].slice(0,40);
}
const text=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n;
export async function changeCard(db,row,input,now){
  const cards=row.state.cards??=[];
  const old=cards.find(c=>c.id===input.cardId);
  if(input.cardId!==undefined&&!old)return false;
  if(input.action==='forget'){
    if(!old)return false;
    cards.splice(cards.indexOf(old),1);
    return true;
  }
  const v=input.card;
  if(!v||!kinds.includes(v.category)||!text(v.title,100)||!text(v.value,1200)||typeof v.reason!=='string'||
    v.reason.length>600||v.category==='Entscheidungen'&&!v.reason.trim()||(!old&&cards.length>=100))return false;
  let source=null;
  if(v.seq!=null){
    if(!Number.isSafeInteger(v.seq)||v.seq<1)return false;
    source=await db.prepare('SELECT seq,kind,created FROM agent_entries WHERE space=? AND seq=?').bind(row.id,v.seq).first();
    if(!source)return false;
  }
  const card={id:old?.id||crypto.randomUUID(),category:v.category,title:v.title.trim(),value:v.value.trim(),reason:v.reason.trim(),source,at:now};
  if(old)cards.splice(cards.indexOf(old),1);
  cards.unshift(card);
  return true;
}
export function review(cards=[],now=Date.now()){
  const byTopic=new Map();
  for(const c of cards){
    const topic=c.category+' '+clean(c.title);
    if(!byTopic.has(topic))byTopic.set(topic,new Set());
    byTopic.get(topic).add(clean(c.value));
  }
  return cards.map(c=>({...c,conflict:byTopic.get(c.category+' '+clean(c.title)).size>1,old:c.at<=now-90*86400000}));
}
export function recall(cards,words){
  const keys=related(words);
  return review(cards).filter(c=>!c.conflict&&!c.old).map(c=>{
    const title=clean(c.title),body=clean(c.value+' '+c.reason+' '+c.category);
    const score=keys.reduce((total,k)=>total+(title.includes(k)?4:body.includes(k)?1:0),0);
    return {c,score};
  }).filter(x=>x.score||x.c.category==='Regeln').sort((a,b)=>b.score-a.score||b.c.at-a.c.at)
    .slice(0,6).map(({c})=>({category:c.category,title:c.title,value:c.value,reason:c.reason,at:c.at,source:c.source?.seq}));
}
