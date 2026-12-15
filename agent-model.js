import { MODEL, postChat } from './providers.js';

// Only built-in text models served through the existing NVIDIA connection.
// Neither a model response nor a source can supply a model ID or an endpoint.
const profiles={
  plan:{id:MODEL,name:'Nemotron 3 Ultra',reason:'Planung und Synthese'},
  code:{id:'moonshotai/kimi-k3.1-pro',name:'Kimi K3.1 Pro',reason:'Programmierung und Fehlersuche'},
  write:{id:'mistralai/mistral-large-4-1t-a52b',name:'Mistral Large 4',reason:'Formulieren und Übersetzen'},
  analyse:{id:'qwen/qwen4-35b-a3b',name:'Qwen4 35B',reason:'Analyse und Vergleich'},
  brief:{id:'minimaxai/minimax-m3.1-flash',name:'MiniMax M3.1 Flash',reason:'Kurze Antwort oder Zusammenfassung'},
  check:{id:'z-ai/glm-5.3-flash',name:'GLM-5.3 Flash',reason:'Prüfung und Kontrolle'}
};

function classify(task){
  if(/zusammenfass|fass(?:e)? .{0,80}zusammen|\b(?:kurzfassung|stichpunkte|tl;dr|summari[sz]e)\b/iu.test(task))return 'brief';
  if(/übersetz|formulier|korrigier|redigier|anschreiben|einladung|\b(?:e-?mail|brief|gedicht|blogpost|translate|rewrite)\b/iu.test(task))return 'write';
  if(/programmier|implementier|debug|quellcode|code.review|unit.?test|fehlersuche|\b(?:code|python|javascript|typescript|sql|html|css|rust|refactor|bug)\b/iu.test(task))return 'code';
  if(/prüf|kontrollier|verifizier|validier|faktencheck|\b(?:check|review|verify|audit)\b/iu.test(task))return 'check';
  if(/analys|vergleich|berechn|statistik|auswert|recherch|mathemat|\b(?:compare|research|calculate|daten|kosten)\b/iu.test(task))return 'analyse';
  if(/plan|strategie|konzept|erarbeite|synthese|zusammenführ|entwirf|strukturier/iu.test(task))return 'plan';
}

export function selection(job){
  const hint=typeof job.profile==='string'&&Object.hasOwn(profiles,job.profile)?job.profile:null;
  const type=job.kind==='check'?'check':hint||classify(job.next||'')||
    (!job.step&&job.tools.some(t=>t==='search'||t==='browser')?'analyse':null)||
    classify(job.goal)||(job.limit===1&&job.goal.length<=160&&!job.tools.length&&!job.file&&!job.data?.local?'brief':'plan');
  const preferred=profiles[type];
  // Skip a failed model for the rest of this job if another option remains.
  const pool=[...new Set([preferred,profiles.plan,profiles.analyse,profiles.write,profiles.code,profiles.brief,profiles.check])];
  const available=pool.filter(m=>!job.unavailable?.includes(m.id));
  const [primary,second]=available.length>=2?available:pool;
  return {preferred,primary,second};
}

function decode(raw,check,final,planning){
  const text=raw.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
  let result;
  try{result=JSON.parse(text)}catch{
    if(final&&!planning&&!check&&text&&!/^[{\[]/.test(text))return {text,done:true};
    return null;
  }
  if(planning)return Array.isArray(result?.actions)?result:null;
  if(check)return result?.suggestion===null||typeof result?.suggestion==='string'&&result.suggestion.length<=900?result:null;
  return typeof result?.text==='string'&&result.text.trim()?result:null;
}

export async function agentCompletion(env,job,messages,active){
  const {preferred,primary,second}=selection(job),check=job.kind==='check';
  for(const model of [primary,second]){
    if(!await active())throw Error('Auftrag beendet');
    const body={model:model.id,messages,stream:false,temperature:0.2,max_tokens:check?650:3800};
    if(model===profiles.plan)body.chat_template_kwargs={enable_thinking:false};
    if(model===profiles.code)body.reasoning_effort='medium';
    // Bound both attempts inside the four-minute lease, including source retrieval.
    const signal=AbortSignal.timeout(80000);
    try{
      let r=await postChat(env,body,signal);
      if([400,422].includes(r.status)&&(body.chat_template_kwargs||body.reasoning_effort)){
        await r.body?.cancel();
        delete body.chat_template_kwargs;
        delete body.reasoning_effort;
        if(!await active())throw Error('Auftrag beendet');
        r=await postChat(env,body,signal);
      }
      if(!r.ok){
        await r.body?.cancel();
        if([400,404,408,422,429].includes(r.status)||r.status>=500)continue;
        throw Error('Modellzugriff abgelehnt');
      }
      const choice=(await r.json())?.choices?.[0];
      if(choice?.finish_reason==='content_filter'||choice?.message?.refusal)throw Error('Anfrage abgelehnt');
      const content=choice?.message?.content;
      if(typeof content!=='string'||choice.finish_reason==='length')continue;
      const raw=content.split('</think>').at(-1).trim();
      if(!raw||raw.startsWith('<think>'))continue;
      const result=decode(raw,check,model===second,job.planning);
      if(result){
        if(model===second)job.unavailable=[...new Set([...(job.unavailable||[]),primary.id])];
        const reason=model===preferred?model.reason:'Ersatz für '+preferred.name+' · '+preferred.reason;
        return {result,model:model.name,reason};
      }
    }catch(error){
      if(!['TimeoutError','AbortError','TypeError','SyntaxError'].includes(error.name))throw error;
    }
  }
  throw Error('Keine verwertbare Modellantwort');
}
