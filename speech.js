// Fixed German voices on the published Magpie Multilingual NIM. The client
// receives this list, never the provider credential or an arbitrary API URL.
export const germanVoices=['Mia','Pascal','Aria','Diego','Sofia','Jason','Louise','Leo','Isabela','Ray'];
export const speechLimit=320;
const endpoint='https://877104f7-e885-42b9-8de8-f6e4c6303969.invocation.api.nvcf.nvidia.com/v1/audio/synthesize';
const fail=(error,status)=>Response.json({error},{status,headers:{'cache-control':'no-store'}});

async function readWave(res){
  // NVIDIA returns a complete 16-bit PCM WAV. Bound memory even without
  // Content-Length and never pass provider error pages to the audio player.
  const limit=4*1024*1024;
  if(!res.body||Number(res.headers.get('content-length'))>limit){
    await res.body?.cancel();
    return null;
  }
  const reader=res.body.getReader(),blocks=[];
  let size=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>limit){await reader.cancel();return null}
    blocks.push(value);
  }
  const audio=new Blob(blocks,{type:'audio/wav'});
  if(size<=44)return null;
  const header=await audio.slice(0,12).text();
  return header.startsWith('RIFF')&&header.endsWith('WAVE')?audio:null;
}

export async function synthesizeSpeech(req,env){
  if(!env.NVIDIA_API_KEY)return fail('Für KI-Stimmen fehlt der NVIDIA-Schlüssel in Cloudflare.',503);
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||'')||
    Number(req.headers.get('content-length'))>4096)return fail('Ungültige Sprachanfrage.',400);
  const input=await req.json().catch(()=>null);
  const text=typeof input?.text==='string'?input.text.trim():'';
  if(!text||text.length>speechLimit||/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)||!germanVoices.includes(input?.voice))
    return fail('Prüfe Textlänge und KI-Stimme.',400);

  const body=new FormData();
  body.set('language','de-DE');
  body.set('voice','Magpie-Multilingual.DE-DE.'+input.voice);
  body.set('text',text);
  body.set('encoding','LINEAR_PCM');
  body.set('sample_rate_hz','22050');
  try{
    const res=await fetch(endpoint,{method:'POST',redirect:'error',body,
      signal:AbortSignal.any([req.signal,AbortSignal.timeout(35000)]),
      headers:{authorization:'Bearer '+env.NVIDIA_API_KEY,'nvcf-poll-seconds':'30'}});
    if(res.status!==200){
      await res.body?.cancel();
      if([401,403].includes(res.status))return fail('NVIDIA hat den Zugriff auf Magpie abgelehnt. Bitte prüfe die Freigabe des API-Schlüssels.',503);
      if(res.status===429)return fail('Das NVIDIA-Limit für KI-Stimmen ist erreicht. Bitte später erneut versuchen.',429);
      if(res.status===400||res.status===422)return fail('NVIDIA konnte diese Passage nicht sprechen. Versuche eine andere Stimme.',422);
      return fail('Die KI-Stimme ist momentan nicht verfügbar. Bitte später erneut versuchen.',503);
    }
    const audio=await readWave(res);
    if(!audio)return fail('NVIDIA hat keine abspielbare Sprachaufnahme geliefert.',502);
    return new Response(audio,{headers:{'content-type':'audio/wav','cache-control':'private, no-store',
      'x-content-type-options':'nosniff','cross-origin-resource-policy':'same-origin'}});
  }catch{
    return fail('Keine Verbindung zur KI-Stimme. Bitte erneut versuchen.',502);
  }
}
