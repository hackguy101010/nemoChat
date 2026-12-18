import { PolicyStop } from './agent-control.js';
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
  if(/programmier|implementier|debug|quellcode|code.review|unit.?test|fehlersuche|\b(?:code|python|javascript|typescript|sql|html|css|rust|refactor|bug)\b|\b[\w-]+\.(?:js|ts|py|rs)\b/iu.test(task))return 'code';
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
  const resume=available.find(m=>m.id===job.partial?.id);
  const candidates=resume?[resume,...available.filter(m=>m!==resume)]:available;
  // Old saved jobs may have exhausted the pool before a checkpoint.
  if(!candidates.length)candidates.push(...pool);
  return {preferred,primary:candidates[0],candidates};
}

export class AgentModelError extends Error {
  constructor(model,problem,status){
    super(problem);
    this.model=model.name;
    this.status=status;
  }
}

// A project excerpt must have a version so the Worker can revalidate it.
// Goal runs, planning and a still-running tool must never be resubmitted.
export function projectAnswer(job){
  return job.kind==='work'&&!job.planning&&!job.chatCheck&&!!job.chatVersion&&
    job.actions?.some(a=>a.key==='projectChats')&&!!job.data?.projectChats?.messages?.length;
}

// Only the already committed read-only results can be reused. No new tool
// is eligible by default, even if a future adapter also returns plain text.
const publicReads=new Set(['weather','traffic','map','search','wiki','price','learn','deepwiki','cloudflare','browser']);
export function publicAnswer(j){
  return j.kind==='work'&&!j.planning&&!j.chatCheck&&!j.goalId&&!j.initiative&&!j.chatVersion&&
    !j.file&&!j.inputs&&!j.claimed&&!j.partial&&!!j.tools?.length&&j.actions?.length===j.tools.length&&
    j.tools.every((k,i)=>publicReads.has(k)&&j.actions[i]?.key===k&&!!j.data?.[k])&&
    Object.keys(j.data).every(k=>j.tools.includes(k));
}

// Use the same time budget for a model request and its recovery deadline.
function modelBudget(job,coding){
  if(job.quick)return 22000;
  if(projectAnswer(job))return 75000;
  if(job.planning)return job.cycle?36000:80000;
  const autoTools=job.kind==='work'&&job.actions?.length>0;
  if(job.cycle&&!autoTools)return 70000;
  return autoTools&&!coding?100000:160000;
}
export function answerLease(job){
  return modelBudget(job,selection(job).preferred===profiles.code)+20000;
}

export function resumeAnswer(job,failed){
  // A lost Worker can be replaced once after public reads. Ordinary
  // provider errors keep their existing bounded in-request fallback.
  const limit=projectAnswer(job)?2:!failed&&publicAnswer(job)?1:0;
  if((job.recoveries||0)>=limit)return false;
  const {primary,candidates}=selection(job);
  const unavailable=new Set([...(job.unavailable||[]),...(failed||[primary.id])]);
  if(!candidates.some(m=>!unavailable.has(m.id)))return false;
  job.unavailable=[...unavailable];
  job.recoveries=(job.recoveries||0)+1;
  job.retrying=true;
  return true;
}

// Normalize transport formats only. Tool names, arguments, exclusions and
// permissions are still checked by the same planner as for an actions array.
function toolPlan(value){
  if(Array.isArray(value)){
    return value.every(item=>typeof (item?.function?.name??item?.tool??item?.name)==='string')?{actions:value}:null;
  }
  if(!value||typeof value!=='object')return null;
  const forms=['actions','tool_calls','function_call','tool'].filter(key=>value[key]!=null);
  if(forms.length!==1)return null;
  if(Array.isArray(value.actions))return value;
  if(Array.isArray(value.tool_calls))return {actions:value.tool_calls};
  if(typeof value.function_call?.name==='string'&&value.function_call.arguments!=null)
    return {actions:[{function:value.function_call}]};
  if(typeof value.tool==='string')return {actions:value.tool==='none'?[]:[value]};
  return null;
}

// Only the planning pass may return proposed calls. Normal output, including
// data from an external tool, is never fed back into the planner.
function decode(raw,check,final,planning,quick){
  // Only unwrap a JSON envelope for parsing. Markdown code fences belong
  // to the answer, including a closing fence at the very end.
  const text=raw.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)?.[1]??raw;
  let result;
  try{result=JSON.parse(text)}catch{
    if(final&&!planning&&!check&&raw&&!/^(?:\{|<tool_call|\[\s*[{"])/i.test(text))return {text:raw,done:true};
    return null;
  }
  if(planning)return toolPlan(result);
  // A plain answer like "22" is valid JSON on its own. Preserve the exact
  // digits and formatting. Never unwrap a tool envelope or private reasoning.
  if(quick&&!check&&final){
    if(typeof result==='number'||typeof result==='boolean')return {text:text.trim(),done:true};
    if(typeof result==='string'&&result.trim()&&!/^\s*[\[{<]/.test(result)&&
      !/<\/?(?:think|tool_call)(?:[\s/>]|$)/i.test(result))return {text:result.trim(),done:true};
  }
  if(check)return result?.suggestion===null||typeof result?.suggestion==='string'&&result.suggestion.length<=900?result:null;
  if(typeof result?.text==='string'&&result.text.trim())return result;
  if(final&&typeof result?.answer==='string'&&result.answer.trim())return {text:result.answer,done:true};
  return null;
}

export async function agentCompletion(env,job,messages,active){
  const {preferred,candidates}=selection(job),check=job.kind==='check';
  const work=job.kind==='work'&&!job.planning;
  const partial=work&&job.partial;
  if(partial)messages=[...messages,{role:'assistant',content:partial.text},
    {role:'user',content:'Die Ausgabe wurde am Längenlimit unterbrochen. Setze exakt ab dem nächsten Zeichen fort. Wiederhole keinen Text, erhalte Einrückung und Format, schließe offene Codeblöcke oder JSON ab und bringe die Antwort zu Ende. Keine weiteren Werkzeugaufrufe.'}];
  const autoTools=job.kind==='work'&&job.actions?.length>0;
  const attempts=candidates.slice(0,2);
  // Small text models can remain available while the larger ones are busy.
  const coding=work&&preferred===profiles.code;
  if(autoTools&&!coding&&!attempts.includes(profiles.brief)&&candidates.includes(profiles.brief))attempts.push(profiles.brief);
  const failed=[];
  // A busy planner used to end the job before the source permissions were checked.
  // Give planning three choices within the original 80 s budget.
  if(job.planning&&candidates.includes(profiles.analyse)&&!attempts.includes(profiles.analyse))attempts.push(profiles.analyse);
  const savedChat=projectAnswer(job);
  const budget=modelBudget(job,coding);
  const perModel=savedChat?budget:Math.floor(budget/attempts.length),deadline=Date.now()+budget;
  const rememberFailures=()=>{
    if(failed.length>1)job.unavailable=[...new Set([...(job.unavailable||[]),...failed.slice(0,-1)])];
  };
  let last;
  for(const model of attempts){
    if(!await active())throw Error('Auftrag beendet');
    const remaining=deadline-Date.now();
    if(remaining<=0&&last)break;
    const body={model:model.id,messages,stream:false,temperature:0.2,max_tokens:job.quick?(job.quick==='small'?640:1400):job.cycle&&!autoTools&&!coding?1800:check?650:coding?6000:autoTools&&failed.length?1900:3800};
    if(model===profiles.plan)body.chat_template_kwargs={enable_thinking:false};
    if(model===profiles.code)body.reasoning_effort=savedChat?'low':'medium';
    // Keep requests below the client deadline. Automatic tool collection
    // has its own checkpoint and does not consume this budget.
    const signal=AbortSignal.timeout(Math.max(1,Math.min(perModel,remaining)));
    last=new AgentModelError(model,'Das Modell hat kein lesbares Ergebnis geliefert.');
    failed.push(model.id);
    try{
      await env.reserveAgentCall?.(job.contributor);
      let r=await postChat(env,body,signal);
      if([400,422].includes(r.status)&&(body.chat_template_kwargs||body.reasoning_effort)){
        await r.body?.cancel();
        delete body.chat_template_kwargs;
        delete body.reasoning_effort;
        if(!await active())throw Error('Auftrag beendet');
        await env.reserveAgentCall?.(job.contributor);
        r=await postChat(env,body,signal);
      }
      if(!r.ok){
        await r.body?.cancel();
        if(r.status===410){
          // A gone endpoint must not consume the last chance for an answer.
          // Extend only with an unused built-in model, never the deadline or tool scope.
          last=new AgentModelError(model,'Dieser Modell-Endpunkt ist nicht mehr verfügbar.',410);
          const spare=candidates.find(p=>!attempts.includes(p));
          if(spare)attempts.push(spare);
          continue;
        }
        const auth=[401,403].includes(r.status);
        last=new AgentModelError(model,auth?'Zugriff verweigert. Prüfe den NVIDIA-Zugang in Cloudflare.':
          r.status===429?'Anfragelimit erreicht. Versuche es später erneut.':
          r.status>=500?'Der Modelldienst ist vorübergehend nicht verfügbar.':'Der Modelldienst hat die Anfrage abgelehnt.',r.status);
        if(savedChat&&[408,504,524].includes(r.status))break;
        if([400,404,408,413,422,429].includes(r.status)||r.status>=500)continue;
        throw last;
      }
      const choice=(await r.json())?.choices?.[0];
      const message=choice?.message;
      if(choice?.finish_reason==='content_filter'||message?.refusal)throw new AgentModelError(model,'Das Modell hat die Anfrage abgelehnt.');
      const truncated=choice?.finish_reason==='length';
      if(truncated)last=new AgentModelError(model,'Die Modellantwort hat das Längenlimit erreicht.');
      if(truncated&&!work)continue;
      const hasCalls=message?.tool_calls?.length||message?.function_call!=null||
        ['tool_calls','function_call'].includes(choice?.finish_reason);
      let result;
      if(hasCalls){
        if(!job.planning)continue;
        result=toolPlan({tool_calls:message?.tool_calls?.length?message.tool_calls:null,function_call:message?.function_call});
      }else{
        const content=Array.isArray(message?.content)?message.content.filter(p=>p?.type==='text'&&typeof p.text==='string').map(p=>p.text).join(''):message?.content;
        if(typeof content!=='string')continue;
        const piece=content.split(/<\/think\s*>/i).at(-1);
        if(!piece.trim()||/<think(?:\s|>)/i.test(piece)||/^\s*<tool_call/i.test(piece))continue;
        const raw=(partial?.text||'')+piece;
        if(raw.length>64000){
          last=new AgentModelError(model,'Die Antwort ist zu lang. Teile den Auftrag in kleinere Teile auf.');
          continue;
        }
        if(truncated){
          // A separate revision gives the next request its own time budget.
          // Never put this incomplete envelope in the journal or planner.
          if((job.continuations||0)>=2)continue;
          rememberFailures();
          return {partial:{text:raw,id:model.id}};
        }
        result=decode(raw.trim(),check,autoTools||work&&job.step+1===job.limit||model===attempts.at(-1),job.planning,job.quick);
      }
      if(result){
        rememberFailures();
        const reason=model===preferred?model.reason:'Ersatz für '+preferred.name+' · '+preferred.reason;
        return {result,model:model.name,id:model.id,reason};
      }
    }catch(error){
      if(error instanceof AgentModelError||error instanceof PolicyStop)throw error;
      if(signal.aborted||['TimeoutError','AbortError'].includes(error.name)){
        last=new AgentModelError(model,'Zeitlimit für die Modellantwort erreicht.');
        last.transient=true;
      }else if(error.name!=='SyntaxError'){
        last=new AgentModelError(model,'Verbindung zum Modelldienst fehlgeschlagen.');
        last.transient=true;
      }
      if(savedChat&&last.transient)break;
    }
  }
  if(savedChat&&(last.transient||[408,504,524].includes(last.status))){
    last.interrupted=failed;
  }else if(job.planning&&failed.length<candidates.length&&(last.transient||last.status>=500||[408,429].includes(last.status))){
    last.unavailable=failed;
  }
  throw last;
}
