import { visibleAnswer } from './shared-tools.js';
import { MODEL, postChat, postSearch, searchResults } from './providers.js';

export const retryable = message => Object.assign(new Error(message), {retryable:true});
export const isTransportError = error => ['TimeoutError','AbortError','TypeError','SyntaxError'].includes(error.name);

export async function completion(env, messages, maxTokens) {
  const body = {model:MODEL, messages, stream:false, temperature:0.2, max_tokens:maxTokens,
    chat_template_kwargs:{enable_thinking:false}};
  const signal = AbortSignal.timeout(110000);
  let response = await postChat(env,body,signal);
  if ([400,422].includes(response.status)) {
    await response.body?.cancel();
    delete body.chat_template_kwargs;
    response = await postChat(env,body,signal);
  }
  checkProvider(response,'Der KI-Dienst');
  const data = await response.json();
  const choice = data.choices?.[0];
  const answer = visibleAnswer(choice?.message?.content).trim();
  if (!answer) throw retryable('Der KI-Dienst hat keine Antwort geliefert.');
  return answer;
}

function checkProvider(response, name) {
  if (response.ok) return;
  const message = name + ' meldet HTTP ' + response.status + '.';
  if (response.status === 429 || response.status === 408 || response.status >= 500) throw retryable(message);
  throw new Error(message);
}

export async function search(env,query){
  if(query===null)return [];
  if(!env.TAVILY_API_KEY)throw new Error('Für diese Recherche fehlt der Websuche-Schlüssel in Cloudflare.');
  const response=await postSearch(env,query.trim().slice(0,400),AbortSignal.timeout(25000));
  checkProvider(response,'Die Websuche');
  return searchResults(await response.json());
}
