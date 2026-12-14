// Photon returns GeoJSON points in longitude, latitude order.
function placeResult(feature) {
  const point=feature?.geometry, p=feature?.properties;
  if (!p || point?.type !== 'Point' || !Array.isArray(point.coordinates)) return null;
  const [lon,lat]=point.coordinates;
  if (!Number.isFinite(lat) || Math.abs(lat)>90 || !Number.isFinite(lon) || Math.abs(lon)>180) return null;
  const street=[p.street,p.housenumber].filter(Boolean).join(' ');
  const locality=[p.postcode,p.city].filter(Boolean).join(' ');
  const title=String(p.name || street || p.city || p.district || '').slice(0,160);
  if (!title) return null;
  const address=[...new Set([street,p.district,locality,p.state,p.country].filter(s=>s && s!==title))].join(', ').slice(0,320);
  const objectType={N:'node',W:'way',R:'relation'}[p.osm_type];
  const url=objectType && Number.isSafeInteger(p.osm_id) && p.osm_id>0
    ? 'https://www.openstreetmap.org/'+objectType+'/'+p.osm_id
    : 'https://www.openstreetmap.org/?mlat='+lat+'&mlon='+lon+'#map=16/'+lat+'/'+lon;
  return { title, address, url, lat, lon, countryCode:p.countrycode, area:p.type==='city'||p.osm_value==='city',
    content:[address,'Koordinaten: '+lat+', '+lon].filter(Boolean).join('\n') };
}

export async function searchPlaces(query,signal) {
  const url=new URL('https://photon.komoot.io/api');
  url.search=new URLSearchParams({q:query,lang:'de',limit:'5'}).toString();
  const controller=new AbortController();
  const stop=()=>controller.abort();
  if (signal.aborted) stop();
  signal.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(stop,10000);
  try {
    const response=await fetch(url,{headers:{accept:'application/json','user-agent':'NemoChat/10.0 (+https://github.com/hackguy101010/nemoChat)'},signal:controller.signal,
      cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':900,'400-599':-1}}});
    if (response.status===429) throw new Error('Der Kartendienst erhält gerade zu viele Anfragen. Bitte versuche es später erneut.');
    if (!response.ok) throw new Error('Kartendienst meldet HTTP '+response.status+'.');
    const data=await response.json();
    if (!Array.isArray(data.features)) throw new Error('Ungültige Antwort vom Kartendienst.');
    const places=new Map();
    for (const feature of data.features.slice(0,5)) {
      const place=placeResult(feature);
      if (place && !places.has(place.url)) places.set(place.url,place);
    }
    return [...places.values()];
  } catch (error) {
    if (controller.signal.aborted && !signal.aborted) throw new Error('Der Kartendienst hat das Zeitlimit von 10 Sekunden überschritten.');
    throw error;
  } finally { clearTimeout(timer);signal.removeEventListener('abort',stop); }
}
