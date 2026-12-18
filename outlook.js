import { searchPlaces } from './maps.js';
import { trafficReport } from './traffic.js';

export class OutlookInputError extends Error {}
const modes={wetter:'weather',verkehr:'traffic',fahrt:'both'};
const two=n=>String(n).padStart(2,'0');
const label=p=>[p.title,p.address].filter(Boolean).join(', ');
const value=(v,unit='')=>Number.isFinite(v)?Math.round(v)+unit:'–';
const berlin='Europe/Berlin';
const dateFormat=new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:berlin});

export function outlookParams(input){
  const {kind,place,to='',day=0,hour=null}=input||{};
  const valid=s=>typeof s==='string' && s.length<=100 && !/[\x00-\x1f|→<>@]|https?:|www\./i.test(s);
  if(!Object.values(modes).includes(kind)||!valid(place)||!place.trim()||!valid(to)||
    !Number.isInteger(day)||day<0||day>6||hour!==null&&(!Number.isInteger(hour)||hour<0||hour>23))
    throw new OutlookInputError('Gib einen öffentlichen Ort, einen Tag von 0 bis 6 und optional eine volle Stunde an.');
  const road=/^A\s?([1-9]\d{0,2})$/i.exec(place.trim());
  if(road&&(kind!=='traffic'||to.trim()))throw new OutlookInputError('Für eine Autobahn allein wähle Verkehr ohne Zielort. Für Wetter oder Routen gib einen Startort ein.');
  return {kind,place:place.trim(),to:to.trim(),day,hour:hour??(day?12:null),road:road?'A'+road[1]:null};
}

// Relative dates are resolved on every run, in each location's own time zone.
export function scheduledOutlook(task){
  if(!/^\/(wetter|verkehr|fahrt)(?:\s|$)/i.test(task))return null;
  const m=/^\/(wetter|verkehr|fahrt) +([^|→\n]+?)(?: *→ *([^|→\n]+?))?(?: *\| *\+([0-6])(?: +([01]?\d|2[0-3]):00)?)?$/i.exec(task.trim());
  if(!m)throw new OutlookInputError('Prüfe das Format, z. B. /fahrt Dresden → Leipzig | +1 08:00');
  return outlookParams({kind:modes[m[1].toLowerCase()],place:m[2],to:m[3],day:Number(m[4]||0),hour:m[5]?Number(m[5]):null});
}

function condition(code){
  if(!Number.isInteger(code))return 'Keine Wetterangabe';
  if(code>=0&&code<=3)return ['Klar','Überwiegend klar','Teils bewölkt','Bedeckt'][code];
  if(code===45||code===48)return 'Nebel';
  if(code>=51&&code<=55)return 'Nieselregen';
  if([56,57,66,67].includes(code))return 'Gefrierender Regen';
  if(code>=61&&code<=65)return code===65?'Starker Regen':'Regen';
  if(code>=71&&code<=77)return 'Schneefall';
  if(code>=80&&code<=82)return 'Regenschauer';
  if(code===85||code===86)return 'Schneeschauer';
  return code>=95?'Gewitter':'Wechselhaft';
}

async function forecast(p,{day,hour},signal){
  const params=new URLSearchParams({latitude:p.lat.toFixed(4),longitude:p.lon.toFixed(4),
    current:'temperature_2m,weather_code,wind_speed_10m',
    hourly:'temperature_2m,precipitation_probability,weather_code,wind_speed_10m',
    daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone:'auto',forecast_days:'7'});
  const response=await fetch('https://api.open-meteo.com/v1/forecast?'+params,{signal,redirect:'error',
    cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':300,'400-599':-1}}});
  if(!response.ok)throw Error();
  const {timezone,current:c,daily:d,hourly:h}=await response.json();
  if(!d.time?.[day]||!c.time||!Array.isArray(h.time))throw Error();
  const target=d.time[day]+'T'+(hour===null?c.time.slice(11,13):two(hour))+':00';
  const i=h.time.indexOf(target);
  if(i<0)throw Error();
  const at=j=>({time:h.time[j],temp:h.temperature_2m[j],rain:h.precipitation_probability[j],
    wind:h.wind_speed_10m[j],condition:condition(h.weather_code[j])});
  const selected=hour===null?{...at(i),time:c.time,temp:c.temperature_2m,wind:c.wind_speed_10m,condition:condition(c.weather_code)}:at(i);
  if(!Number.isFinite(selected.temp))throw Error();
  const days=d.time.slice(0,7).map((date,j)=>({date,min:d.temperature_2m_min[j],max:d.temperature_2m_max[j],
    condition:condition(d.weather_code[j]),rain:d.precipitation_probability_max[j]}));
  return {label:label(p),timezone,selected,days,past:target.slice(0,13)<c.time.slice(0,13),hours:h.time.slice(i+1,i+5).map((_,j)=>at(i+j+1))};
}

function describe(report){
  const lines=['Abruf am '+dateFormat.format(new Date(report.fetchedAt))+' Uhr (Berlin)'];
  for(const w of report.weather){
    const s=w.selected;
    lines.push('Wetter · '+w.label+' · '+s.time.replace('T',' ')+' ('+w.timezone+')',
      s.condition+', '+value(s.temp,' °C')+', Wind '+value(s.wind,' km/h')+', Niederschlag '+value(s.rain,' %')+'.',
      ...w.days.map(d=>d.date+' · '+d.condition+' · '+value(d.min,'°')+' bis '+value(d.max,' °C')+' · '+value(d.rain,' %')));
  }
  const t=report.traffic;
  if(t)lines.push('Verkehr · '+t.label+' · '+t.when.replace('T',' ')+' (Berlin)',
    t.scope,...(t.asOf?['Älteste Dienstantwort vom '+t.asOf.replace('T',' ')+' Uhr (Berlin)']:[]),...t.items.map(item=>[item.type,item.title,item.direction,item.info,item.period].filter(Boolean).join(' · ')));
  lines.push(...report.warnings);
  return lines.join('\n');
}

export async function getOutlook(input,outerSignal,lookup=searchPlaces){
  const params=outlookParams(input),{kind,place,to,road}=params;
  const timeout=AbortSignal.timeout(38000);
  const signal=outerSignal?AbortSignal.any([outerSignal,timeout]):timeout;
  const warnings=[],sources=[],weather=[],points=[];
  const source=(title,url)=>sources.push({title,url});
  if(!road){
    source('© OpenStreetMap-Mitwirkende · Photon','https://www.openstreetmap.org/copyright');
    // Keep endpoint order even when only one place resolves.
    const lookups=await Promise.allSettled([place,to].filter(Boolean).map(q=>lookup(q,signal)));
    for(const [i,result] of lookups.entries()){
      const point=result.value?.[0];
      if(point)points.push(point);
      else warnings.push(([place,to][i])+ (result.status==='rejected'?' · Ortssuche nicht erreichbar.':' · Ort nicht gefunden. Bitte genauer angeben.'));
    }
  }
  const jobs=kind==='traffic'?[]:points.map(p=>forecast(p,params,signal));
  let traffic=null;
  const withTraffic=kind!=='weather'&&(road||points.length===(to?2:1));
  if(withTraffic)jobs.push(trafficReport(points,params,signal));
  const results=await Promise.allSettled(jobs);
  outerSignal?.throwIfAborted();
  if(withTraffic){
    const result=results.pop();
    if(result.status==='fulfilled'){
      traffic=result.value;
      warnings.push(...traffic.warnings);
      source('Autobahn GmbH','https://www.autobahn.de/betrieb-verkehr/baustellenkarte');
      if(to)source('Routenberechnung · OSRM / FOSSGIS','https://routing.openstreetmap.de/');
    }else warnings.push(result.reason?.publicMessage||'Verkehrsdaten derzeit nicht erreichbar. Bitte später erneut versuchen.');
  }
  for(const [i,result] of results.entries()){
    if(result.status==='fulfilled'){
      weather.push(result.value);
      if(result.value.past)warnings.push(result.value.label+' · Die Wetterangabe für die vergangene Stunde ist ein Modellwert.');
    }
    else warnings.push('Wetter für '+points[i].title+' derzeit nicht verfügbar.');
  }
  if(!traffic&&!weather.length)throw Error(warnings.join(' ')||'Keine Daten verfügbar.');
  if(weather.length)source('Wetterdaten · Open-Meteo (CC BY 4.0)','https://open-meteo.com/');
  const report={weather,traffic,warnings,sources,fetchedAt:new Date().toISOString()};
  return {...report,summary:describe(report)};
}
