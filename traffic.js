// German motorway feeds are per road, not per trip. Keep directions and
// individual delays intact. A match in the corridor is not an ETA.
const berlin=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',
  day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const local=ms=>Number.isFinite(ms)?berlin.format(ms).replace(' ','T'):'';
const serviceNames={warning:'Verkehrsmeldung',closure:'Sperrung',roadworks:'Baustelle'};
const fail=message=>{throw Object.assign(Error(message),{publicMessage:message})};
const clean=s=>String(s??'').trim().replace(/\s+/g,' ').slice(0,175);
const refs=s=>Array.from(String(s).matchAll(/\bA\s?([1-9]\d{0,2})\b/g),m=>'A'+m[1]);
const name=p=>[p.title,p.address].filter(Boolean).join(', ');
async function load(url,signal,ttl,ms=12000,dates=null){
  const res=await fetch(url,{headers:{accept:'application/json','user-agent':'NemoChat/23.0 (+https://github.com/hackguy101010/nemoChat)'},
    signal:AbortSignal.any([signal,AbortSignal.timeout(ms)]),redirect:'error',
    cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':ttl,'400-599':-1}}});
  if(!res.ok)throw Error();
  const data=await res.json();
  if(dates){
    const stamp=Date.parse(res.headers.get('date'));
    if(Number.isFinite(stamp)){
      if(Date.now()-stamp>15*60000)throw Error('Veraltete Dienstantwort');
      dates.push(stamp);
    }
  }
  return data;
}

// Fallback to the main roads of the city if the public OSM query is busy.
const cityRoads=new Map(Object.entries({
  Berlin:'A100 A111 A113 A115',Hamburg:'A1 A7 A23 A24',München:'A9 A99 A8 A96',Köln:'A1 A3 A4 A57',
  'Frankfurt am Main':'A3 A5 A66 A661',Stuttgart:'A8 A81',Dresden:'A4 A17 A13',Leipzig:'A9 A14 A38',
  Düsseldorf:'A3 A46 A52 A57',Dortmund:'A1 A2 A40 A45',Essen:'A40 A42 A52 A2',Bremen:'A1 A27 A281',
  Nürnberg:'A3 A6 A9 A73',Hannover:'A2 A7 A37 A352',Duisburg:'A3 A40 A42 A59',Chemnitz:'A4 A72',
  Bochum:'A40 A43 A448',Bonn:'A59 A555 A565 A3',Münster:'A1 A43',Aachen:'A4 A44 A544',
  Mannheim:'A6 A5 A656',Karlsruhe:'A5 A8',Kiel:'A7 A210 A215',Magdeburg:'A2 A14',Erfurt:'A4 A71',
  Rostock:'A19 A20',Mainz:'A60 A63 A643',Potsdam:'A10 A115',Wiesbaden:'A3 A66 A643 A671',
  Kassel:'A7 A44 A49',Augsburg:'A8',Lübeck:'A1 A20',Würzburg:'A3 A7 A81',Regensburg:'A3 A93'
}));
async function nearby(p,signal,warnings){
  const lat=p.lat.toFixed(3),lon=p.lon.toFixed(3);
  const query='[out:json][timeout:6];way(around:20000,'+lat+','+lon+')["highway"="motorway"]["ref"];out tags 800;';
  try{
    const data=await load('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query),signal,86400,7000);
    if(data.remark||!Array.isArray(data.elements))throw Error();
    return [...new Set(data.elements.flatMap(e=>refs(e.tags?.ref)))];
  }catch{
    const roads=cityRoads.get(p.title);
    if(!roads)fail('Die Autobahnen am Ort konnten nicht ermittelt werden. Bitte eine Autobahn wie A4 oder ein Ziel angeben.');
    warnings.push('Umkreissuche nicht erreichbar. Geprüft wurde eine Auswahl der wichtigsten Autobahnen.');
    return roads.split(' ');
  }
}

// Pre-index small groups of route segments by bounding box to avoid scanning every vertex
// for every incident on longer motorway routes.
function corridor(steps){
  const boxes=[];
  for(const coords of steps){
    for(let i=0;i<coords.length-1;i+=24){
      const points=coords.slice(i,i+25),xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
      boxes.push({left:Math.min(...xs)-.04,right:Math.max(...xs)+.04,bottom:Math.min(...ys)-.022,top:Math.max(...ys)+.022,points});
    }
  }
  return ([x,y])=>boxes.some(b=>{
    if(x<b.left||x>b.right||y<b.bottom||y>b.top)return false;
    const k=111*Math.cos(y*Math.PI/180);
    for(let j=1;j<b.points.length;j++){
      const [x0,y0]=b.points[j-1],[x1,y1]=b.points[j];
      const px=(x-x0)*k,py=(y-y0)*111,dx=(x1-x0)*k,dy=(y1-y0)*111;
      const t=Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy||1)));
      if((px-dx*t)**2+(py-dy*t)**2<=4)return true;
    }
    return false;
  });
}
async function route(points,signal){
  const path=points.map(p=>p.lon.toFixed(5)+','+p.lat.toFixed(5)).join(';');
  const data=await load('https://routing.openstreetmap.de/routed-car/route/v1/driving/'+path+'?overview=simplified&geometries=geojson&steps=true',signal,1800)
    .catch(()=>fail('Routenplanung nicht erreichbar. Versuche eine Autobahn wie A4 oder einen einzelnen Ort.'));
  const trip=data.routes?.[0],parts=new Map();
  if(!trip?.legs?.length)fail('Keine Autoroute gefunden. Überprüfe Start und Ziel.');
  for(const leg of trip.legs)for(const step of leg.steps){
    for(const ref of refs(step.ref)){
      const part=parts.get(ref)||{length:0,steps:[]};
      part.length+=step.distance;
      if(step.geometry?.coordinates?.length>1)part.steps.push(step.geometry.coordinates);
      parts.set(ref,part);
    }
  }
  const roads=[...parts.keys()].filter(r=>parts.get(r).steps.length).sort((a,b)=>parts.get(b).length-parts.get(a).length);
  return {roads,km:Math.round(trip.distance/1000),test:r=>corridor(parts.get(r).steps)};
}

function endTime(item,lines){
  const iso=local(Date.parse(item.endTimestamp));
  if(iso)return iso;
  const line=lines.find(s=>/^Ende:/i.test(s));
  const m=/^Ende:\s*(\d\d)\.(\d\d)\.(\d{2}|\d{4}) um (\d\d:\d\d)/i.exec(line);
  return m?(m[3].length===2?'20':'')+m[3]+'-'+m[2]+'-'+m[1]+'T'+m[4]:'';
}
function matches(item,test){
  if(!test)return true;
  const c=item.coordinate,coords=item.geometry?.coordinates;
  if(c&&test([Number(c.long),Number(c.lat)]))return true;
  if(!Array.isArray(coords)||!coords.length)return false;
  return [coords[0],coords[Math.floor(coords.length/2)],coords.at(-1)].some(p=>Array.isArray(p)&&test(p));
}
function incident(item,service,when,planned,test){
  if(!item?.title||!matches(item,test))return;
  const lines=Array.isArray(item.description)?item.description.map(clean).filter(Boolean):[];
  const start=local(Date.parse(item.startTimestamp)),end=endTime(item,lines);
  if(start>when||(end&&end<=when)||(planned?(!start||!end):String(item.future)==='true'))return;
  const delay=Number(item.delayTimeValue),speed=Number(item.averageSpeed);
  const info=service==='warning'?[lines.find(l=>l.startsWith('- '))?.slice(2)||lines.at(-1),
    speed>0?'Ø '+speed+' km/h':'',delay>0?'+'+delay+' Min.':''].filter(Boolean).join(' · '):lines.at(-1);
  return {type:serviceNames[service],title:clean(item.title),direction:clean(item.subtitle).replace('->','→'),
    info:info===clean(item.title)?'':info||'',period:[start&&'ab '+start.replace('T',' '),end&&'bis '+end.replace('T',' ')].filter(Boolean).join(' ')};
}

export async function trafficReport(points,{road,day,hour},signal){
  if(points.some(p=>p.countryCode!=='DE'))fail('Verkehrsmeldungen gibt es derzeit nur für deutsche Autobahnen.');
  const now=local(Date.now()),date=new Date(now.slice(0,10)+'T00:00Z');
  date.setUTCDate(date.getUTCDate()+day);
  const when=hour===null?now:date.toISOString().slice(0,10)+'T'+String(hour).padStart(2,'0')+':00';
  if(when.slice(0,13)<now.slice(0,13))fail('Für vergangene Stunden sind keine Verkehrsmeldungen verfügbar. Wähle „Jetzt“ oder eine spätere Stunde.');
  const planned=when>now,warnings=[];
  let roads,km,test,label=road||points.map(name).join(' → ');
  if(road)roads=[road];
  else if(points.length===2)({roads,km,test}=await route(points,signal));
  else{
    const [p]=points,k=111*Math.cos(p.lat*Math.PI/180);
    roads=await nearby(p,signal,warnings);
    test=()=>coords=>((coords[0]-p.lon)*k)**2+((coords[1]-p.lat)*111)**2<=400;
  }
  if(!roads.length)fail('Keine unterstützte Autobahn in diesem Bereich gefunden. Stadt- und Landstraßen sind nicht erfasst.');
  if(roads.length>4)warnings.push('Auswahl von vier der '+roads.length+' ermittelten Autobahnen.');
  roads=roads.slice(0,4);
  const services=planned?['closure','roadworks']:Object.keys(serviceNames);
  const items=[],failed=[],dates=[],seen=new Set();
  // Run at most five service requests together, and keep warnings first.
  const tests=new Map(roads.map(r=>[r,test?.(r)]));
  const requests=services.flatMap(service=>roads.map(r=>({service,r})));
  for(let i=0;i<requests.length;i+=5){
    const group=requests.slice(i,i+5);
    const responses=await Promise.allSettled(group.map(({r,service})=>load(
      'https://verkehr.autobahn.de/o/autobahn/'+r+'/services/'+service,signal,60,12000,dates)));
    for(const [j,res] of responses.entries()){
      const {r,service}=group[j],list=res.value?.[service];
      if(!Array.isArray(list)){failed.push(r+' '+serviceNames[service]);continue}
      for(const row of list){
        const hit=incident(row,service,planned?when:now,planned,tests.get(r));
        if(!hit)continue;
        const id=JSON.stringify(hit);
        if(!seen.has(id)){items.push(hit);seen.add(id)}
      }
    }
  }
  if(failed.length===requests.length)fail('Keine Daten der Autobahn GmbH für '+roads.join(', ')+'. Prüfe die Autobahn oder versuche es später erneut.');
  if(failed.length)warnings.push('Nicht abrufbar · '+failed.join(', ')+'.');
  if(planned)warnings.push('Nur geplante Baustellen und Sperrungen mit Zeitangaben. Keine Stauprognose.');
  if(!items.length)warnings.push('Keine passenden Meldungen gefunden. Freie Fahrt ist damit nicht bestätigt.');
  if(items.length>12)warnings.push('12 von '+items.length+' Meldungen angezeigt.');
  const scope=[km!==undefined?km+' km · ca. 2 km beidseits der Route':road?'Gesamte Autobahn':'20 km Umkreis',
    roads.join(', '),'beide Richtungen'].join(' · ');
  const asOf=dates.length?local(Math.min(...dates)):null;
  return {label,roads,when:planned?when:now,planned,scope,asOf,items:items.slice(0,12),warnings};
}
