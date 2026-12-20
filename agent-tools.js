import { feeds } from './agent-feeds.js';
import { PolicyStop,disabled } from './agent-control.js';
import { agentCompletion, AgentModelError } from './agent-model.js';
import { createChatTools } from './shared-tools.js';
import { cleanProductText, productProblem } from './browser-reader.js';
import { toolRoutes } from './tool-routes.js';

// Registry and grants belong exclusively to the agent space. Input from the
// planner is filtered here before a request is shown or a service is called.
export const catalog={
  ...feeds,
  coding:['Coding','Nur im Coding-Tab ausgewählte Texte an NVIDIA senden und geprüfte Berichte am Ziel hinterlegen. Keine Schreibrechte für GitHub.'],
  computer:['Cloud-Computer','Isolierter Linux-Desktop auf dem freigegebenen SSH-Rechner oder einem separaten Dienst. Eingaben nur im Desktop-Dialog. Jeder Coding-Test braucht eine eigene Bestätigung.'],
  project:['Projektkontext','Projektfakten und bis zu sechs Dateiauszüge für NVIDIA. Für Nachrichten gibt es „Projektchats lesen“.'],
  projectChats:['Projektchats lesen','Sichtbare Texte und Code im geöffneten Chat dieses Projekts, sonst im zuletzt synchronisierten Projektchat. Bis zu 24 Beiträge und 64.000 Zeichen an NVIDIA. Eigene Freigabe unabhängig von normalen Chats.'],
  search:['Websuche','Suchbegriff an Tavily.'],
  browser:['Links lesen','Cloudflare liest direkt verlinkte Artikel oder Produktseiten.'],
  wiki:['Wikipedia','Suchbegriff über den Lesebrowser an Wikipedia.'],
  price:['Preisvergleich','Produktname an die Preisportale über Cloudflare.'],
  map:['Karte und Entfernung','Ein oder zwei öffentliche Orte an die Ortssuche.'],
  mapView:['Kartenansicht','Letzte Karte dieses Agenten öffnen und die Ansicht ändern. Kartenkacheln kommen von OpenStreetMap.'],
  weather:['Wetter','Ort und Zeit für die Wettervorhersage an die Orts- und Wetterdienste.'],
  traffic:['Verkehr','Straße oder Strecke an die Karten- und Verkehrsdienste.'],
  learn:['Microsoft Learn','Frage an die Microsoft-Dokumentation.'],
  cloudflare:['Cloudflare Docs','Frage an die Cloudflare-Dokumentation.'],
  deepwiki:['DeepWiki','Öffentlicher GitHub-Link aus dem Auftrag und Frage an DeepWiki.'],
  image:['Bild erzeugen','Beschreibung an Cloudflare Workers AI.'],
  team:['Subagenten','Bis zu drei Teilaufträge an NVIDIA ohne eigene Werkzeuge.'],
  memory:['Chat-Erinnerungen','Gespeicherte persönliche Erinnerungen und ggf. Projektnotizen bei eingeschaltetem Chat-Gedächtnis.'],
  files:['Dateien anderer Chats','Bei aktiviertem Dateigedächtnis auch aus anderen Projekten auf diesem Gerät. Dateiliste oder Auszüge ausdrücklich genannter Dateien.'],
  folder:['Lokale Ordner','Eine selbst gewählte Textdatei mit Vorschau. Kein Schreibzugriff.'],
  github:['GitHub','Verlinktes Repository lesen oder Dateien im GitHub-Dialog auswählen.'],
  gmail:['Gmail','Eine E-Mail im Gmail-Dialog auswählen. Kein Versand.'],
  calendar:['Google Kalender','Termine im Kalenderdialog auswählen.'],
  drive:['Google Drive','Datei im Google-Dialog auswählen.'],
  ssh:['SSH-Leseabfragen','Systembericht und freigegebene Versionsabfragen am gekoppelten Rechner. Eine Sperre blockiert auch den SSH-Desktop. Seine Freigabe erfolgt separat unter + → SSH-Rechner.'],
  python:['Python','Python im geöffneten Browser in einer eigenen Sitzung ausführen.'],
  cloud:['Cloud-Browser','Im geöffneten Browser eine angegebene Website bedienen. Aktionen einzeln bestätigen.']
};
export const keys=Object.keys(catalog);
export const interactive=['mapView','memory','files','folder','github','gmail','calendar','drive','ssh','python','cloud'];
const publicNames={search:'web_search',browser:'read_linked_pages',wiki:'search_wikipedia',price:'compare_product_prices',
  weather:'get_outlook',traffic:'get_outlook',learn:'search_microsoft_learn',cloudflare:'search_cloudflare_docs',
  deepwiki:'ask_deepwiki',image:'generate_image',map:'search_places'};
const toolsFor=env=>createChatTools({
  nemoFetch:(path,init)=>toolRoutes.request(path.slice(4),init,env),
  ph:()=>{},loadCap:()=>!!env.TAVILY_API_KEY,enabled:()=>true,
  cleanProductText,productProblem,okImg:url=>/^data:image\/(jpeg|png);base64,/.test(url)
});
const trim=(v,n=400)=>typeof v==='string'?v.trim().slice(0,n):'';
const views=['focus_a','focus_b','overview','zoom_in','zoom_out','north','south','east','west','measure','end_measure'];
const readonly=['status','git_version','python_version','node_version','ffmpeg_version','pandoc_version','timezone'];
function parameters(key,raw,goal,tools){
  const q=trim(raw.query),to=trim(raw.to,100);
  if(['weather','traffic','map'].includes(key)){
    const place=trim(raw.place||raw.from||q,100);
    if(!place)return;
    if(key==='map')return to?{from:place,to}:{query:place};
    const args={kind:key,place,to};
    if(Number.isInteger(raw.day)&&raw.day>=0&&raw.day<=6)args.day=raw.day;
    if(Number.isInteger(raw.hour)&&raw.hour>=0&&raw.hour<=23)args.hour=raw.hour;
    return args;
  }
  if(key==='mapView')return views.includes(raw.action)?{action:raw.action}:null;
  if(key==='image')return {prompt:trim(raw.prompt||q||goal,2000)};
  if(key==='python')return trim(raw.code,6000)?{code:trim(raw.code,6000)}:null;
  if(key==='ssh')return readonly.includes(raw.action)?{action:raw.action}:null;
  if(key==='team'){
    const parts=Array.isArray(raw.parts)?raw.parts.slice(0,3).map(p=>trim(p,900)).filter(Boolean):[];
    return parts.length?{parts}:null;
  }
  if(key==='browser'||key==='cloud'){
    const links=tools.browserLinks(goal);
    if(key==='browser'&&(!links.length||links.length>2))return;
    if(key==='cloud'&&links.length>1)return;
    return {links:links.slice(0,2)};
  }
  if(key==='github'||key==='deepwiki'){
    const repo=tools.linkedRepository(tools.browserLinks(goal));
    if(key==='deepwiki'&&!repo)return;
    return key==='github'?{repo}:{repo,query:q};
  }
  if(key==='gmail')return {query:q&&goal.includes(q)?q:''};
  if(key==='calendar'){
    const date=v=>/^\d{4}-\d\d-\d\d$/.test(v)&&goal.includes(v)?v:'';
    return {from:date(trim(raw.from)),to:date(to)};
  }
  if(['memory','files','folder','drive','project','projectChats'].includes(key))return {};
  return q?{query:q}:null;
}
// Explicit weather questions and trips do not need a model to select tools.
// Ambiguous phrases stay with the planner. All proposals use the same grants.
function weatherPlan(goal){
  if(goal.length>110||/[\r\n]/.test(goal))return;
  const m=goal.match(/^(?:(?:wie (?:ist|wird) (?:das )?)|(?:zeige? (?:mir )?(?:das )?))?wetter(?: (heute|morgen|übermorgen))? (?:in|für) ([\p{L}-]+(?: (?:am|an der|im) [\p{L}-]+)?)(?: (heute|morgen|übermorgen))?[?.!]?$/iu);
  if(!m||m[1]&&m[3]||!/^\p{Lu}[\p{L}-]{1,60}(?: (?:am|an der|im) \p{Lu}[\p{L}-]{1,35})?$/u.test(m[2]))return;
  const day=(m[1]||m[3]||'heute').toLowerCase();
  return {actions:[{tool:'weather',place:m[2],day:['heute','morgen','übermorgen'].indexOf(day)}],limit:1};
}
function distancePlan(goal){
  if(goal.length>145||/[\r\n]/.test(goal))return;
  const question=goal.replace(/^(?:hallo|hey|hi|moin|servus|guten (?:tag|morgen|abend))(?: nemo)?[,! ]+/iu,'');
  const match=question.match(/^(?:bitte )?(?:wie weit (?:ist es )?|(?:zeige? (?:mir )?|berechne )?(?:die )?(?:entfernung|luftlinie) )von (.+?) nach (.+?)(?: auf (?:der|einer) karte)?[?!.]?$/iu);
  // Only a named pair. Ambiguous dates, extra clauses or means of transport require planning.
  const town=/^\p{Lu}[\p{L}-]{1,39}(?: (?:am|an der|im) \p{Lu}[\p{L}-]{1,29})?$/u;
  if(!match||!town.test(match[1])||!town.test(match[2])||match[1]===match[2])return;
  return {actions:[{tool:'map',place:match[1],to:match[2]}],limit:1};
}
function tripPlan(goal){
  if(goal.length>400||/\b(?:nicht|ohne|kein\w*|nur|statt|beispiel|niemals|weder|ignorier\w*)\b|[<>@/:"`]/iu.test(goal))return;
  if(!/^(?:bitte\s+)?(?:plane?|organisiere?|erstelle?|zeige?|berechne?)\s/iu.test(goal))return;
  const pair=goal.match(/\bvon\s+(\p{Lu}[\p{L}-]*(?:\s+(?:(?:am|an der|im)\s+)?\p{Lu}[\p{L}-]*){0,3})\s+nach\s+(\p{Lu}[\p{L}-]*(?:\s+(?:(?:am|an der|im)\s+)?\p{Lu}[\p{L}-]*){0,3})(?=[.!?,]|$)/u);
  if(!pair||!/\b(?:ausflug|tagesausflug|fahrt|reise|route|entfernung|luftlinie)\b/i.test(goal))return;
  if(/\d|\b(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|woche|wochenende|kalender|datei\w*|browser|mail|projekt\w*|python|bild|github|wikipedia|tool\w*)\b/i.test(goal))return;
  const [,from,to]=pair;
  const day=/übermorgen/i.test(goal)?2:/\bmorgen\b/i.test(goal)?1:0;
  const actions=[];
  if(/\bwetter\b/i.test(goal))actions.push({tool:'weather',place:to,day});
  if(/\bverkehr\b/i.test(goal))actions.push({tool:'traffic',place:from,to,day});
  if(/\b(?:karte|entfernung|luftlinie)\b/i.test(goal))actions.push({tool:'map',place:from,to});
  if(/\bsehenswürdigkeiten\b/i.test(goal))actions.push({tool:'search',query:'Sehenswürdigkeiten '+to});
  if(actions.length)return {actions,limit:1};
}

// Normalize common chat and function-call envelopes before validating all
// keys, arguments, URLs, duplicate calls and the per-space allowlist.
function proposals(actions){
  const out=[];
  for(const item of actions.slice(0,20)){
    const call=item?.function??item;
    let key=call?.tool??call?.name;
    if(typeof key!=='string')continue;
    let raw=call.arguments??call.args??call.parameters??call;
    if(typeof raw==='string'){try{raw=JSON.parse(raw)}catch{continue}}
    if(!raw||typeof raw!=='object'||Array.isArray(raw))continue;
    if(key==='get_outlook'){
      if(raw.kind==='both'){out.push({...raw,tool:'weather'},{...raw,tool:'traffic'});continue}
      if(!['weather','traffic'].includes(raw.kind))continue;
      key=raw.kind;
    }else if(key==='compare_places')key='map';
    else key=Object.keys(publicNames).find(k=>publicNames[k]===key)||key;
    out.push({...raw,tool:key});
  }
  return out;
}
// Apply explicit service exclusions to canonical keys, including aliases and
// combined weather/traffic proposals. Never turn prose into a new grant.
const serviceNames=[
  [/\b(?:web[- _]?suche|web[- _]?search|internetsuche|webrecherche|tavily)\b/iu,['search']],
  [/\b(?:internet|online[- ]?recherche|webzugriff)\b/iu,['search','browser','cloud','wiki','price','learn','deepwiki','cloudflare','map','mapView','traffic','weather']],
  [/\b(?:cloud[- ]?)?browser\b/iu,['cloud','browser']],
  [/\b(?:wikipedia|wiki)\b/iu,['wiki']],
  [/\bmicrosoft[- ]?learn\b/iu,['learn']],
  [/\bcloudflare(?:[- ]?(?:docs|dokumentation))?\b/iu,['cloudflare']],
  [/\bprojekt[- ]?chats?\b/iu,['projectChats']],
  [/\bprojekt[- ]?(?:datei\w*|kontext|fakten|daten)\b/iu,['project']],
  [/\b(?:preisvergleich|preissuche)\b/iu,['price']],
  [/\b(?:karten?|map|maps|kartenansicht)\b/iu,['map','mapView']],
  [/\b(?:wetter|wettervorhersage|weather)\b/iu,['weather']],
  [/\b(?:verkehr|verkehrslage|verkehrsdaten|traffic)\b/iu,['traffic']],
  [/\b(?:kalender|kalenderzugriff|calendar)\b/iu,['calendar']],
  [/\b(?:gmail|e-?mails?|mails?)\b/iu,['gmail']],
  [/\b(?:drive|google[- ]?drive)\b/iu,['drive']],
  [/\b(?:github|deepwiki)\b/iu,['github','deepwiki']],
  [/\b(?:chat[- ]?)?(?:erinnerungen|gedächtnis|memory)\b/iu,['memory']],
  [/\b(?:ordner\w*|folder\w*)\b/iu,['folder']],
  [/\b(?:dateien|dateizugriff|dateigedächtnis|files)\b/iu,['files','folder','project']],
  [/\bssh\b/iu,['ssh']],
  [/\bpython\b/iu,['python']],
  [/\b(?:subagenten|teilagenten)\b/iu,['team']],
  [/\b(?:bilderzeugung|bildgenerierung)\b/iu,['image']]
];
// Keep lists together ("ohne Gmail, Kalender und Drive"). Only a new
// instruction ends a list at a comma. A verb after "und" starts a new
// instruction too. The request size is bounded by the Worker.
function serviceClauses(goal){
  return goal.replace(/(?:,\s*|\b(?:und|and)\s+)(?=(?:(?:bitte|please)\s+)?(?:lies|nutze?|benutze?|verwende?|prüfe?|nimm|greif\w*|zeige?|suche?|öffne|starte?|use|show|read|open|check|search)\b)/giu,';')
    .replace(/\b(?:aber|sondern|stattdessen|but|instead)\b/giu,';');
}
function deniedServices(clauses){
  const denied=new Set();
  const deny=text=>{
    for(const [pattern,names] of serviceNames)if(pattern.test(text))for(const name of names)denied.add(name);
  };
  const prefix=/\b(?:ohne|kein(?:e[nrsm]?|erlei)?|weder|nicht auf|verzichte auf|ignoriere|without|no|(?:do not|don't|never) (?:use|call|read|open|access)|(?:nutze?|benutze?|verwende?|öffne|lies|starte?|nimm)\s+(?:bitte\s+)?nicht)\s+|(?:^|,)\s*(?:bitte\s+)?nicht\s+/iu;
  const suffix=/\s+(?:bitte\s+)?(?:nicht\s+(?:verwenden|benutzen|nutzen|aufrufen|einsetzen|lesen|abfragen|öffnen)|weglassen|ausschließen)\b/iu;
  for(const part of clauses.split(/[.!?;\n]/u)){
    const start=prefix.exec(part),end=suffix.exec(part);
    if(start)deny(part.slice(start.index+start[0].length));
    if(end)deny(part.slice(0,end.index));
  }
  return denied;
}

// Standing permissions are a ceiling. A narrower request still wins over
// planner proposals and deterministic shortcuts for this single job.
export function exclusions(goal){
  const all=/\b(?:ohne|kein(?:e|erlei)?|weder|no|without|(?:do not|don't|never) (?:use|call)|(?:verwende?|benutze?|nutze?)\s+(?:bitte\s+)?nicht)\s+(?:(?:die|jegliche|irgendwelche|externen?|any|the|external)\s+){0,2}(?:tools?|werkzeuge?|tool[- ]?aufrufe?|tool[- ]?calls?)\b|\b(?:tools?|werkzeuge?|tool[- ]?aufrufe?|tool[- ]?calls?)\s+(?:bitte\s+)?nicht\s+(?:verwenden|benutzen|nutzen|aufrufen|einsetzen)\b/iu.test(goal);
  const clauses=serviceClauses(goal.replace(/[^\S\n]+/gu,' '));
  const chat=/\b(?:ohne|kein\w*|nicht|ignoriere)\b[^.!?;\n]{0,45}\b(?:projekt[- ]?)?chat\w*|\b(?:projekt[- ]?)?chat\w*\s+(?:bitte\s+)?nicht\b|\b(?:projekt[- ]?)?chat\w*[^.!?;\n]{0,30}\bnicht (?:lesen|verwenden|benutzen|nutzen|einbeziehen)\b/iu.test(clauses);
  const project=/\b(?:ohne|kein\w*|nicht|ignoriere)\b[^.!?;\n]{0,40}\bprojekt[- ]?(?:datei\w*|kontext|fakten|daten)\b|\bprojekt[- ]?(?:datei\w*|kontext|fakten|daten)\s+(?:bitte\s+)?nicht\b/iu.test(clauses);
  const denied=all?new Set():deniedServices(clauses);
  if(chat)denied.add('projectChats');
  if(project)denied.add('project');
  return {all,chat:denied.has('projectChats'),project:denied.has('project'),denied};
}

export async function planTools(env,row,active){
  const {job:j}=row.state;
  const skip=exclusions(j.goal);
  if(skip.all){
    j.actions=[];j.tools=[];j.planning=false;
    return;
  }
  const possible=keys.filter(k=>k!=='computer'&&k!=='coding'&&!Object.hasOwn(feeds,k)&&!disabled(row.state,k)&&!skip.denied.has(k)&&
    (k!=='project'||row.id!=='personal'&&!skip.project)&&
    (k!=='projectChats'||row.id!=='personal'&&!skip.chat));
  const system=`Wähle die passenden Werkzeuge für Nemos KI-Agenten. Plane nur für den aktuellen Nutzerauftrag. Antworte ausschließlich als JSON:
{"actions":[{"tool":"search","query":"Dresden"}],"limit":1}. Keine Aktionen nötig: actions ist []. limit ist 1 für eine Antwort, 3, 6 oder 12 für komplexe Aufgaben.
Wähle nur notwendige Werkzeuge, höchstens fünf, jedes einmal. Niemals für verneinte oder nur erklärte Aktionen. Alle Parameter gehen an die jeweiligen Dienste. Keine Geheimnisse, privaten Inhalte oder Kontodaten in öffentlichen Suchanfragen. Keine URLs erfinden. Verwende nur Schlüssel aus der folgenden Liste:
`+possible.map(k=>k+' = '+catalog[k][0]).join('\n')+`
search, wiki, price, learn, cloudflare, deepwiki brauchen query. map, traffic und weather brauchen place und optional to, day (0 bis 6 ab heute), hour (0 bis 23). Beispiel für zwei Orte: {"tool":"map","place":"Bonn","to":"Köln"}. Jeder Eintrag ist ein flaches Objekt. mapView nur für die bestehende letzte Karte mit action aus ${views.join(', ')}. image braucht prompt. team braucht parts als Liste von bis zu drei kurzen Teilaufträgen. python braucht ausführbaren Python-Code in code ohne Netzwerk, Datei- oder Systemzugriff. ssh braucht action aus `+readonly.join(', ')+`. gmail optional query wörtlich aus dem Auftrag. calendar optional from und to als Datum YYYY-MM-DD. browser liest direkte Artikel-Links. cloud für interaktive Navigation. memory für gespeicherte Erinnerungen aus normalen Chats, files für frühere Dateianhänge aus Chats. memory, files, github, folder, drive, project, cloud und browser brauchen keine Parameter. Projektkontext nur bei Projektbezug. projectChats ohne Parameter liest frühere Nachrichten und daraus erzeugte Codedateien im Projektchat, auch für Rückfragen und Dateinamen wie Code-1.html. project allein enthält keine Codedateien aus Chatantworten. Nutze dafür weder memory noch files noch folder, sofern keine eigenen Notizen oder Dateien verlangt sind. Persönliche Dienste nur auf ausdrücklichen Wunsch. Kein Werkzeug darf selbst weitere Werkzeuge anfordern.`;
  let result=weatherPlan(j.goal)||distancePlan(j.goal)||tripPlan(j.goal),outage;
  if(!possible.length&&!result){
    j.actions=[];j.tools=[];j.planning=false;j.noServices=true;
    return;
  }
  if(!result){
    const planner={...j,profile:'brief'};
    try{
      const reply=await agentCompletion(env,planner,[{role:'system',content:system},{role:'user',content:JSON.stringify({goal:j.goal,planning:true})}],active);
      result=reply.result;
      j.plannedBy=reply.id;
      if(planner.unavailable)j.unavailable=planner.unavailable;
    }catch(error){
      if(!(error instanceof AgentModelError)||!error.unavailable||!possible.includes('projectChats'))throw error;
      outage=error;
      result={actions:[]};
    }
  }
  const actions=[],tools=toolsFor(env);
  // A short follow-up contains no history when the planner sees it. Resolve
  // explicit chat requests and continuations even for an empty tool plan.
  const refersToChat=/\b(?:projekt[- ]?chats?|chat(?:s|verlauf|nachrichten?)?|verlauf)\b/i.test(j.goal);
  const continuation=/\b(?:jetzt|nun|inzwischen)\b.{0,70}\b(?:sehen|lesen|zugriff|siehst|liest|freigegeben)\b|^(?:bitte\s+)?(?:weiter|mach(?:e)? weiter|fortsetzen|arbeite weiter)\b/iu.test(j.goal);
  const existingCode=/(?:verbess\w*|überarbeite\w*|weiterentwick\w*|analysier\w*|prüf\w*|finde\w*|lies|siehst|zeig\w*|vorhanden\w*|bisherig\w*|bestehend\w*)/iu.test(j.goal)&&
    /\b(?:\w*code|codeblock|html|projekt|spiel|skript)\b/i.test(j.goal);
  const projectFiles=!skip.project&&/\b(?:projekt[- ]?datei\w*|datei\w*\b.{0,60}\bprojekt|projekt\b.{0,60}\bdatei\w*)\b/iu.test(j.goal)&&
    !/\b(?:ohne|kein\w*|nicht|ignoriere)\b.{0,40}\b(?:projekt[- ]?)?datei/iu.test(j.goal);
  const localOrExternal=/\b(?:github|gitlab|drive|gmail|ordner|lokal\w*|anhänge|anhang|(?:allen|anderen|früheren) chats)\b|https?:\/\//iu.test(j.goal);
  const fileRequest=/\b[\p{L}\d_-][\p{L}\d_.-]{0,119}\.(?:html?|js|mjs|jsx|css|tsx?|py|svg|json|md|sql|cpp|rs|go|java|sh)\b|\b(?:quellcode|codeblock|html[- ]?datei|spielcode)\b/iu.test(j.goal);
  const followUp=j.chatRef&&(/^(?:immer noch|und jetzt|nochmal|erneut versuchen|noch mal versuchen)[.!? ]*$/iu.test(j.goal)||
    /\b(?:siehst|liest|findest|erkennst) du (?:es|ihn|sie|den code|die datei)\b|\b(?:mache?|entwickle|optimiere|erweiter\w*|bearbeite|ändere)\b.{0,60}\b(?:spiel|code|weiter|besser|datei)\b/iu.test(j.goal)||
    /\b(?:welche|wo|zeige?|lies|siehst|findest|öffne|kannst)\b.{0,60}\bdatei(?:en)?\b/iu.test(j.goal));
  const proposed=proposals(result.actions);
  // Naming a new output file does not imply access to an existing conversation.
  const createNew=/\b(?:erstelle?n?|erzeuge?n?|generiere?n?|programmiere?n?|schreibe?n?|baue?n?|neu(?:e[nrms]?)?)\b/iu.test(j.goal);
  const chatWanted=row.id!=='personal'&&!skip.chat&&(refersToChat||!localOrExternal&&(
    continuation||existingCode||projectFiles||!createNew&&(fileRequest||followUp||
    j.chatRef&&/\b(?:datei\w*|code|spiel|html)\b/iu.test(j.goal)&&proposed.some(a=>['files','project','projectChats'].includes(a.tool)))));
  if(outage){
    // No guessed external actions or other sources when the planner is offline.
    if(!chatWanted||localOrExternal||projectFiles)throw outage;
    j.unavailable=outage.unavailable;
  }
  if(possible.includes('projectChats')&&chatWanted)actions.push({key:'projectChats',args:{}});
  if(projectFiles&&possible.includes('project'))actions.push({key:'project',args:{}});
  for(const raw of proposed){
    const key=raw?.tool;
    // A project code block lives in the message, not in the optional global archive.
    if(chatWanted&&!localOrExternal&&['files','folder'].includes(key))continue;
    if(!possible.includes(key)||actions.some(a=>a.key===key))continue;
    if(['mapView','map'].includes(key)&&actions.some(a=>['mapView','map'].includes(a.key)))continue;
    const args=parameters(key,raw,j.goal,tools);
    if(!args)continue;
    actions.push({key,args});
    if(actions.length===5)break;
  }
  const excludedOnly=proposed.length>0&&proposed.every(a=>skip.denied.has(a.tool));
  if(!actions.length&&!excludedOnly&&result.actions.some(a=>a?.tool!=='none'))j.noValidTool=true;
  j.actions=actions;j.tools=actions.map(a=>a.key);
  j.limit=[1,3,6,12].includes(result.limit)?result.limit:1;
  j.planning=false;
}

export async function publicSources(env,j,active){
  // Only this approved batch may reuse successful lookups. No references
  // survive a new job, workspace, scheduled run or background checkpoint.
  const tools=toolsFor({...env,agentPlaces:new Map()}),data={},signal=AbortSignal.timeout(90000);
  for(const {key,args} of j.actions){
    if(key==='project'||key==='projectChats'||Object.hasOwn(feeds,key)||interactive.includes(key))continue;
    if(!await active())throw Error('Auftrag beendet');
    if(signal.aborted){data[key]={error:'Zeitlimit erreicht'};continue}
    if(key==='team'){
      data.team=await Promise.all(args.parts.map(async goal=>{
        try{
          const profile=/^(Frontend|Backend|Entwicklung) · /.test(goal)?'code':/^(Tests|Prüfung) · /.test(goal)?'check':
            /^Recherche · /.test(goal)?'analyse':/^Organisation · /.test(goal)?'plan':undefined;
          const answer=await agentCompletion(env,{goal,tools:[],limit:1,step:0,profile,contributor:true},[
            {role:'system',content:'Bearbeite nur den Teilauftrag ohne Werkzeuge. Antworte als JSON {"text":"Beitrag","done":true}.'},
            {role:'user',content:JSON.stringify({goal})}],active);
          return {goal,model:answer.model,text:answer.result.text.slice(0,3000)};
        }catch(e){return {goal,error:e instanceof PolicyStop?'Tageslimit':'Kein Ergebnis'}}
      }));
      continue;
    }
    const a={steps:[],images:[],sources:[]};
    const name=key==='map'&&args.to?'compare_places':publicNames[key];
    try{
      const answer=await tools.runPublicTool({function:{name}},args,a,()=>{},signal,{message:{content:j.goal}});
      data[key]={text:String(answer).slice(0,7000),sources:a.sources.slice(0,6).map(s=>({title:s.title,url:s.url}))};
      // Error bodies and access details do not belong in journal entries or prompts.
      if(a.steps.some(s=>s.err)||/^(Suche fehlgeschlagen|Abruf fehlgeschlagen|Bilderzeugung fehlgeschlagen|Fehler:)/i.test(answer)){
        data[key]={error:key==='search'&&!env.TAVILY_API_KEY?'Websuche in Cloudflare nicht eingerichtet.':'Abruf fehlgeschlagen.'};
      }else if(a.steps[0]?.kind==='outlook'&&a.steps[0].summary){
        data[key].text=a.steps[0].summary;
      }
      if(a.images[0]){
        if(a.images[0].length>1600000)throw Error();
        j.image=a.images[0];
      }
      if(key==='map'&&a.steps[0]?.kind==='placePair'&&a.steps[0].ends.some(e=>e.error)){
        data[key]={error:'Mindestens ein Kartenpunkt konnte nicht ermittelt werden.'};
      }
      if(key==='map')j.places=a.sources.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon))
        .slice(0,args.to?2:1).map(({title,lat,lon,area})=>({title,lat,lon,area:!!area}));
    }catch{data[key]={error:'Werkzeug nicht verfügbar. Keine Ergebnisse erfinden.'}}
  }
  return data;
}
