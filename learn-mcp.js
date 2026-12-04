import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const endpoint = new URL('https://learn.microsoft.com/api/mcp');
const searchName = 'microsoft_docs_search';

function learnResults(reply) {
  const sources = new Map();
  function add(url, title, content) {
    let source;
    try { source = new URL(url); } catch { return; }
    if (source.origin !== endpoint.origin || source.username || source.password || sources.has(source.href) || sources.size >= 5) return;
    sources.set(source.href, {
      url: source.href, title: String(title || source.pathname).slice(0, 140),
      content: String(content || '').slice(0, 1400)
    });
  }
  function collect(value) {
    const rows = Array.isArray(value) ? value : value?.results ?? value?.items ?? value?.documents ?? [value];
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (row && typeof row === 'object') add(row.contentUrl || row.url, row.title, row.content || row.description || row.excerpt);
    }
  }
  collect(reply.structuredContent);
  for (const block of reply.content || []) {
    if (block.type === 'resource_link') add(block.uri, block.title || block.name, block.description);
    if (block.type !== 'text' || !block.text) continue;
    try { collect(JSON.parse(block.text)); continue; } catch { /* Some server versions return Markdown. */ }
    const chunks = block.text.split(/(?=^(?:#{1,3}\s+|Title:\s+))/mi);
    for (const chunk of chunks) {
      const match = chunk.match(/https:\/\/learn\.microsoft\.com\/[^\s<>"\])]+/i);
      if (match) add(match[0].replace(/[.,;]+$/, ''), chunk.split('\n')[0].replace(/^(?:#{1,3}\s+|Title:\s*)/i, '').trim(), chunk);
    }
  }
  return [...sources.values()];
}

export async function searchLearn(query, signal) {
  const client = new Client({ name: 'nemo-chat', version: '9.19.1' });
  const transport = new StreamableHTTPClientTransport(endpoint, {
    requestInit: { redirect: 'error' },
    fetch: (url, init) => fetch(url, init?.method === 'DELETE' ? { ...init, signal: AbortSignal.timeout(2000) } : init)
  });
  const options = { signal, timeout: 20000 };
  try {
    await client.connect(transport, options);
    const { tools } = await client.listTools(undefined, options);
    const tool = tools.find(item => item.name === searchName);
    const fields = tool?.inputSchema?.properties || {};
    const inputs = ['query', 'question'].filter(name => Object.hasOwn(fields, name));
    const field = inputs.find(name => tool.inputSchema.required?.includes(name)) || inputs[0];
    if (!field) throw new Error('Microsoft Learn bietet die erwartete Dokumentationssuche derzeit nicht an.');
    const reply = await client.callTool({ name: searchName, arguments: { [field]: query } }, options);
    if (reply.isError) throw new Error('Microsoft Learn konnte die Suchanfrage nicht verarbeiten.');
    return learnResults(reply);
  } finally {
    try {
      if (transport.sessionId && !signal.aborted) await transport.terminateSession().catch(() => {});
    } finally { await client.close(); }
  }
}
