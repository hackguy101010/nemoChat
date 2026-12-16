const BASE = 'https://integrate.api.nvidia.com/v1';
export const MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';

export function postChat(env, body, signal) {
  return fetch(BASE + '/chat/completions', {
    method:'POST', signal, redirect:'error',
    headers:{authorization:'Bearer ' + env.NVIDIA_API_KEY, 'content-type':'application/json',
      accept:body.stream ? 'text/event-stream' : 'application/json'},
    body:JSON.stringify(body)
  });
}

export function postSearch(env, query, signal, domain) {
  return fetch('https://api.tavily.com/search', {
    method:'POST', signal,
    headers:{authorization:'Bearer ' + env.TAVILY_API_KEY, 'content-type':'application/json'},
    body:JSON.stringify({query, max_results:5, search_depth:'basic', ...(domain ? {include_domains:[domain], include_raw_content:'markdown'} : {})})
  });
}

export function searchResults(j) {
  return (j.results || []).filter(x => /^https?:\/\//.test(x.url)).map(x => ({ title: String(x.title || x.url).slice(0, 120), url: x.url, content: String(x.content || '').slice(0, 800) }));
}
