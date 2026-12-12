import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const microsoft = {
  label: 'Microsoft Learn',
  endpoint: new URL('https://learn.microsoft.com/api/mcp'),
  sourceOrigin: 'https://learn.microsoft.com',
  tool: 'microsoft_docs_search'
};
const cloudflare = {
  label: 'Cloudflare Docs',
  endpoint: new URL('https://docs.mcp.cloudflare.com/mcp'),
  sourceOrigin: 'https://developers.cloudflare.com',
  tool: 'search_cloudflare_documentation'
};

function documentationResults(reply, provider) {
  const sources = new Map();
  function add(url, title, content) {
    let source;
    try { source = new URL(url); } catch { return; }
    if (source.origin !== provider.sourceOrigin || source.username || source.password || sources.has(source.href) || sources.size >= 5) return;
    sources.set(source.href, {
      url: source.href, title: String(title || source.pathname).slice(0, 140),
      content: String(content || '').slice(0, 1400)
    });
  }
  function collect(value) {
    const rows = Array.isArray(value) ? value : value?.results ?? value?.items ?? value?.documents ?? [value];
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (row && typeof row === 'object') add(row.contentUrl || row.url, row.title, row.content || row.text || row.description || row.excerpt);
    }
  }
  collect(reply.structuredContent);
  for (const block of reply.content || []) {
    if (block.type === 'resource_link') add(block.uri, block.title || block.name, block.description);
    if (block.type !== 'text' || !block.text) continue;
    try { collect(JSON.parse(block.text)); continue; } catch { /* The provider can also supply formatted text. */ }
    if (provider === cloudflare) {
      for (const match of block.text.matchAll(/<result>\s*<url>([^<]+)<\/url>\s*<title>([\s\S]*?)<\/title>\s*<text>([\s\S]*?)<\/text>\s*<\/result>/g)) {
        add(match[1].trim(), match[2].trim(), match[3].trim());
      }
      continue;
    }
    const chunks = block.text.split(/(?=^(?:#{1,3}\s+|Title:\s+))/mi);
    for (const chunk of chunks) {
      const match = chunk.match(/https:\/\/learn\.microsoft\.com\/[^\s<>"\])]+/i);
      if (match) add(match[0].replace(/[.,;]+$/, ''), chunk.split('\n')[0].replace(/^(?:#{1,3}\s+|Title:\s*)/i, '').trim(), chunk);
    }
  }
  return [...sources.values()];
}

async function withMcpClient(endpoint, signal, run) {
  const client = new Client({ name: 'nemo-chat', version: '14.4.1' });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { redirect: 'error' },
    fetch: (url, init) => fetch(url, init?.method === 'DELETE' ? { ...init, signal: AbortSignal.timeout(2000) } : init)
  });
  const options = { signal, timeout: 20000 };
  try {
    await client.connect(transport, options);
    return await run(client, options);
  } finally {
    try {
      if (transport.sessionId && !signal.aborted) await transport.terminateSession().catch(() => {});
    } finally { await client.close(); }
  }
}

function searchDocumentation(provider, query, signal) {
  return withMcpClient(provider.endpoint, signal, async (client, options) => {
    const { tools } = await client.listTools(undefined, options);
    const tool = tools.find(item => item.name === provider.tool);
    const fields = tool?.inputSchema?.properties || {};
    const inputs = ['query', 'question'].filter(name => Object.hasOwn(fields, name));
    const field = inputs.find(name => tool.inputSchema.required?.includes(name)) || inputs[0];
    if (!field) throw new Error(provider.label + ' bietet die erwartete Dokumentationssuche derzeit nicht an.');
    const reply = await client.callTool({ name: provider.tool, arguments: { [field]: query } }, options);
    if (reply.isError) throw new Error(provider.label + ' konnte die Suchanfrage nicht verarbeiten.');
    return documentationResults(reply, provider);
  });
}

export function searchLearn(query, signal) {
  return searchDocumentation(microsoft, query, signal);
}

export function searchCloudflareDocs(query, signal) {
  return searchDocumentation(cloudflare, query, signal);
}

const deepWikiEndpoint = new URL('https://mcp.deepwiki.com/mcp');

export function validRepository(repo) {
  return typeof repo === 'string' && /^[a-z\d][a-z\d-]{0,38}\/[a-z\d._-]{1,100}$/i.test(repo)
    && !['.', '..'].includes(repo.split('/')[1]);
}

export function searchDeepWiki(query, signal, repo) {
  return withMcpClient(deepWikiEndpoint, signal, async (client, options) => {
    const { tools } = await client.listTools(undefined, options);
    const candidates = query ? ['ask_wiki_question', 'ask_question'] : ['read_wiki_structure'];
    const name = candidates.find(candidate => tools.some(tool => tool.name === candidate));
    if (!name) throw new Error('Das benötigte DeepWiki-Werkzeug ist derzeit nicht verfügbar.');
    const args = query ? { repoName: repo, question: query } : { repoName: repo };
    const reply = await client.callTool({ name, arguments: args }, { ...options, timeout: query ? 120000 : 30000 });
    const text = (reply.content || []).filter(part => part.type === 'text').map(part => part.text).join('\n\n').trim();
    if (reply.isError || !text || /^(?:error\b|repository (?:is )?not (?:found|indexed)|wiki (?:is )?not (?:found|available))/i.test(text)) {
      throw new Error('Für ' + repo + ' konnte DeepWiki keine Dokumentation liefern.' + (text ? ' ' + text.slice(0, 130) : ''));
    }
    const label = query ? 'DeepWiki-Antwort' : 'DeepWiki-Themenübersicht';
    return [{ title: label + ' · ' + repo, url: 'https://deepwiki.com/' + repo, content: text.slice(0, 6500) }];
  });
}
