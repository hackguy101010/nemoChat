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
  // A successful planner is a known working model for this request. Prefer it
  // as a fallback for synthesis, still restricted to the built-in IDs.
  const known=job.tools.length&&Object.values(profiles).find(p=>p.id===job.plannedBy);
  const pool=[...new Set([preferred,known,profiles.plan,profiles.analyse,profiles.write,profiles.code,profiles.brief,profiles.check].filter(Boolean))];
  const available=pool.filter(m=>!job.unavailable?.includes(m.id));
  const [primary,second]=available.length>=2?available:pool;
  return {preferred,primary,second};
}

export class AgentModelError extends Error {
  constructor(model,problem,status){
    super(problem);
    this.model=model.name;
    this.status=status;
  }
}

// Only the planning pass may return proposed calls. Normal output, including
// data from an external tool, is never fed back into the planner.
function decode(raw,check,final,planning){
  const text=raw.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
  let result;
  try{result=JSON.parse(text)}catch{
    if(final&&!planning&&!check&&text&&!/^(?:\{|<tool_call|\[\s*[{"])/i.test(text))return {text,done:true};
    return null;
  }
  if(planning){
    if(Array.isArray(result?.actions))return result;
    if(Array.isArray(result?.tool_calls))return {actions:result.tool_calls};
    if(result&&typeof result.tool==='string')return {actions:result.tool==='none'?[]:[result]};
    return null;
  }
  if(check)return result?.suggestion===null||typeof result?.suggestion==='string'&&result.suggestion.length<=900?result:null;
  if(typeof result?.text==='string'&&result.text.trim())return result;
  if(final&&typeof result?.answer==='string'&&result.answer.trim())return {text:result.answer,done:true};
  return null;
}

export async function agentCompletion(env,job,messages,active){
  const {preferred,primary,second}=selection(job),check=job.kind==='check';
  const autoTools=job.kind==='work'&&job.actions?.length>0;
  const attempts=[primary,second];
  // Small text models can remain available while the larger ones are busy.
  if(autoTools&&!attempts.includes(profiles.brief)&&!job.unavailable?.includes(profiles.brief.id))attempts.push(profiles.brief);
  const failed=[];
  let last;
  for(const model of attempts){
    if(!await active())throw Error('Auftrag beendet');
    const body={model:model.id,messages,stream:false,temperature:0.2,max_tokens:check?650:autoTools&&failed.length?1900:3800};
    if(model===profiles.plan)body.chat_template_kwargs={enable_thinking:false};
    if(model===profiles.code)body.reasoning_effort='medium';
    // Keep requests below the client deadline. Automatic tool collection
    // has its own checkpoint and does not consume this budget.
    const signal=AbortSignal.timeout(job.planning?40000:autoTools?Math.floor(100000/attempts.length):80000);
    last=new AgentModelError(model,'Das Modell hat kein lesbares Ergebnis geliefert.');
    failed.push(model.id);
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
        const auth=[401,403].includes(r.status);
        last=new AgentModelError(model,auth?'Zugriff verweigert. Prüfe den NVIDIA-Zugang in Cloudflare.':
          r.status===429?'Anfragelimit erreicht. Versuche es später erneut.':
          r.status>=500?'Der Modelldienst ist vorübergehend nicht verfügbar.':'Der Modelldienst hat die Anfrage abgelehnt.',r.status);
        if([400,404,408,413,422,429].includes(r.status)||r.status>=500)continue;
        throw last;
      }
      const choice=(await r.json())?.choices?.[0];
      const message=choice?.message;
      if(choice?.finish_reason==='content_filter'||message?.refusal)throw new AgentModelError(model,'Das Modell hat die Anfrage abgelehnt.');
      if(choice?.finish_reason==='length'){
        last=new AgentModelError(model,'Die Modellantwort wurde wegen des Längenlimits abgebrochen.');
        continue;
      }
      let result;
      if(job.planning&&Array.isArray(message?.tool_calls)&&message.tool_calls.length){
        result={actions:message.tool_calls};
      }else{
        const content=Array.isArray(message?.content)?message.content.filter(p=>p?.type==='text'&&typeof p.text==='string').map(p=>p.text).join(''):message?.content;
        if(typeof content!=='string')continue;
        const raw=content.split('</think>').at(-1).trim();
        if(!raw||raw.startsWith('<think>'))continue;
        result=decode(raw,check,autoTools||model===attempts.at(-1),job.planning);
      }
      if(result){
        if(failed.length>1)job.unavailable=[...new Set([...(job.unavailable||[]),...failed.slice(0,-1)])];
        const reason=model===preferred?model.reason:'Ersatz für '+preferred.name+' · '+preferred.reason;
        return {result,model:model.name,id:model.id,reason};
      }
    }catch(error){
      if(!['TimeoutError','AbortError','TypeError','SyntaxError'].includes(error.name))throw error;
      if(signal.aborted||['TimeoutError','AbortError'].includes(error.name))last=new AgentModelError(model,'Zeitlimit für die Modellantwort erreicht.');
      else if(error.name==='TypeError')last=new AgentModelError(model,'Verbindung zum Modelldienst fehlgeschlagen.');
    }
  }
  throw last;
}
