import wikipediaSearch from './wikipedia.browser.js';
import { postSearch } from './providers.js';

// Public article and product pages supported by the first browser reader.
const pagePaths = new Map([
  ['de.wikipedia.org', /^\/wiki\/[^:?#]+$/u],
  ['en.wikipedia.org', /^\/wiki\/[^:?#]+$/u],
  ['developer.mozilla.org', /^\/[\w-]+\/docs\/.+/],
  ['learn.microsoft.com', /^\/[\w-]+\/[\w-]+\/.+/],
  ['geizhals.de', /^\/[^/]*-a\d+\.html$/i],
  ['www.geizhals.de', /^\/[^/]*-a\d+\.html$/i],
  ['idealo.de', /^\/preisvergleich\/OffersOfProduct\/.+/i],
  ['www.idealo.de', /^\/preisvergleich\/OffersOfProduct\/.+/i]
]);

function articleUrl(value) {
  if (typeof value !== 'string' || value.length > 2400) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    if (!pagePaths.get(url.hostname)?.test(decodeURIComponent(url.pathname))) return null;
    if (url.hostname.endsWith('.wikipedia.org') && [...url.searchParams.keys()].some(k => k !== 'oldid' && !k.startsWith('utm_'))) return null;
    return url;
  } catch { return null; }
}

const allowedOrigins = [...pagePaths.keys(), 'cdn.idealo.com', 'gzhls.at']
  .map(host => host.replaceAll('.', '\\.')).join('|');

const productDomains = new Set(['geizhals.de', 'idealo.de']);

function productUrl(value, domain) {
  const url = articleUrl(value);
  if (!url || !productDomains.has(domain) || url.hostname.replace(/^www\./, '') !== domain) return null;
  if (domain === 'idealo.de' && !/^\/preisvergleich\/OffersOfProduct\/\d+(?:_[^/]+)?\.html$/i.test(url.pathname)) return null;
  url.search = '';
  url.hash = '';
  return url;
}

function productCandidate(results, domain, query) {
  const words = text => String(text).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || [];
  const terms = [...new Set(words(query))];
  if (!terms.length) return null;
  const modelNumbers = terms.filter(term => /^\d{4,}$/.test(term));
  let best = null, bestScore = 0;
  for (const hit of results) {
    const url = productUrl(hit?.url, domain);
    if (!url) continue;
    const tokens = new Set(words((hit.title || '') + ' ' + decodeURIComponent(url.pathname.split('/').pop())));
    const snippetNumbers = modelNumbers.length ? new Set(words(hit.content || '')) : null;
    for (const number of modelNumbers) if (snippetNumbers.has(number)) tokens.add(number);
    if (modelNumbers.some(number => !tokens.has(number))) continue;
    let score = 0, matched = 0;
    for (const term of terms) {
      if (!tokens.has(term)) continue;
      matched++;
      score += /\d/.test(term) ? 3 : 1;
    }
    if (matched >= Math.ceil(terms.length * 0.6) && score > bestScore) { best = { url, hit }; bestScore = score; }
  }
  return best;
}

function productExcerpt(text) {
  if (text.length <= 7500) return text;
  const lines = text.split('\n'), selected = new Set();
  let length = 0;
  for (let i = 0; i < lines.length && length < 3000; i++) {
    selected.add(i);
    length += lines[i].length + 1;
  }
  // Keep the surrounding offer text together when prices occur below the product description.
  for (let i = 0; i < lines.length && length < 7500; i++) {
    if (!/(?:€|\bEUR\b)\s*\d|\d[\d.,]*\s*(?:€|\bEUR\b)/i.test(lines[i])) continue;
    for (let j = Math.max(0, i - 2); j <= Math.min(lines.length - 1, i + 2); j++) {
      if (!selected.has(j)) { selected.add(j); length += lines[j].length + 1; }
    }
  }
  if (length < 7500 && selected.size && Math.max(...selected) === selected.size - 1) return text.slice(0, 7500);
  const indices = [...selected].sort((a, b) => a - b);
  return indices.map((n, i) => (i && n > indices[i - 1] + 1 ? '[…]\n' : '') + lines[n]).join('\n').slice(0, 7500);
}

function priceSearchFallback(hit, note, retrievedAt) {
  // The text belongs to this search hit, including any variant selected in its URL.
  const sourceUrl = articleUrl(hit.url);
  const title = String(hit.title || sourceUrl.hostname).slice(0, 180);
  const raw = typeof hit.raw_content === 'string' ? hit.raw_content.trim() : '';
  const snippet = typeof hit.content === 'string' ? hit.content.trim() : '';
  const blocked = /just a moment|access denied|verify (?:that )?you are human|zugriff verweigert|captcha/i;
  const usable = text => text && !blocked.test(text.slice(0, 300));
  if (blocked.test(title)) return null;
  const fromPage = !!usable(raw);
  const text = fromPage ? raw : usable(snippet) ? snippet : '';
  if (!text) return null;
  const heading = fromPage ? /^# +.+$/m.exec(text) : null;
  const article = text.slice(heading?.index ?? 0);
  return Response.json({
    url: sourceUrl.href, title, content: productExcerpt(article), truncated: article.length > 7500,
    sourceKind: fromPage ? 'searchPage' : 'searchSnippet', retrievedAt, browserNotice: note
  }, { headers: { 'cache-control': 'no-store' } });
}

async function browserLimit(response) {
  const details = await response.text().catch(() => '');
  if (/browser time limit exceeded for today|daily (?:browser )?(?:time )?(?:limit|quota)|daily browser time/i.test(details))
    return { message: 'Das Tageslimit des Cloudflare-Recherchebrowsers ist erreicht.', waitMs: null };
  const header = response.headers.get('retry-after')?.trim() || '';
  const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  // Cloudflare Free Quick Actions can be spaced ten seconds apart.
  const waitMs = Number.isNaN(delay) ? 10000 : Math.max(0, delay);
  return { message: 'Cloudflare hat den Browserabruf begrenzt (HTTP 429).', waitMs };
}

function waitForBrowser(ms, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    function stop() { clearTimeout(timer); reject(signal.reason); }
    signal.addEventListener('abort', stop, { once: true });
  });
}

export async function compareProductPage(req, env) {
  const fail = (error, status) => Response.json({ error }, { status });
  let input;
  try { input = await req.json(); } catch { return fail('Ungültige Anfrage.', 400); }
  const domain = input?.portal;
  const query = typeof input?.query === 'string' ? input.query.trim() : '';
  if (!productDomains.has(domain) || !query || query.length > 160 || /[\u0000-\u001f\u007f]/u.test(query))
    return fail('Gib ein unterstütztes Portal und eine einzeilige Produktbezeichnung mit höchstens 160 Zeichen an.', 400);
  if (!env.TAVILY_API_KEY) return fail('Für die Produktsuche fehlt der Tavily-Schlüssel der Websuche.', 503);
  if (!env.BROWSER?.quickAction) return fail('Der Recherchebrowser ist für diesen Worker nicht verfügbar.', 503);
  try {
    const search = await postSearch(env, query, req.signal, domain);
    if (!search.ok) return fail('Die Produktsuche meldet HTTP ' + search.status + '.', search.status === 429 ? 429 : 502);
    const data = await search.json();
    const candidate = productCandidate(Array.isArray(data.results) ? data.results : [], domain, query);
    if (!candidate) return fail('Keine passende Produktseite auf ' + domain + ' gefunden.', 404);
    const retrievedAt = new Date().toISOString();
    const direct = await readArticle(candidate.url, env.BROWSER, req.signal, domain);
    req.signal.throwIfAborted();
    if (direct.status !== 429) return direct;
    const limit = await direct.json();
    return priceSearchFallback(candidate.hit, limit.error, retrievedAt) ||
      Response.json({ ...limit, error: limit.error + ' Die Websuche liefert zu dieser Produktseite ebenfalls keinen nutzbaren Auszug.' },
        { status: 429, headers: { 'cache-control': 'no-store' } });
  } catch {
    return fail(req.signal.aborted ? 'Preisvergleich gestoppt.' : 'Die Produktsuche ist fehlgeschlagen.', req.signal.aborted ? 499 : 502);
  }
}

export async function readBrowserPage(req, browser) {
  const fail = (error, status) => Response.json({ error }, { status });
  let input;
  try { input = await req.json(); } catch { return fail('Ungültige Anfrage.', 400); }
  const url = articleUrl(input?.url);
  if (!url) return fail('Unterstützt werden Artikel der deutschen und englischen Wikipedia, MDN, Microsoft Learn sowie Produktseiten von Geizhals.de und Idealo.de. Verwende den direkten HTTPS-Link zur Seite.', 400);
  return readArticle(url, browser, req.signal);
}

async function readArticle(url, browser, signal, productDomain = '') {
  const fail = (error, status) => Response.json({ error, ...(productDomain ? { foundUrl: url.href } : {}) }, { status });
  if (!browser?.quickAction) return fail('Der Recherchebrowser ist für diesen Worker nicht verfügbar.', 503);
  try {
    if (signal.aborted) return fail('Browserabruf gestoppt.', 499);
    const open = () => browser.quickAction('markdown', {
      url: url.href,
      gotoOptions: { waitUntil: 'domcontentloaded', timeout: 20000 },
      actionTimeout: 10000,
      allowRequestPattern: ['^https://(?:' + allowedOrigins + ')/'],
      rejectResourceTypes: ['image', 'media', 'font']
    });
    let response = await open();
    if (response.status === 429) {
      let limit = await browserLimit(response);
      if (productDomain && limit.waitMs !== null && limit.waitMs <= 15000) {
        await waitForBrowser(limit.waitMs + 250, signal);
        signal.throwIfAborted();
        response = await open();
        if (response.status === 429) limit = await browserLimit(response);
      }
      if (response.status === 429) return fail(limit.message, 429);
    }
    signal.throwIfAborted();
    if (!response.ok) return fail('Der Browserdienst meldet HTTP ' + response.status + '.', 502);
    const data = await response.json();
    if (!data.success || typeof data.result !== 'string') return fail('Der Browser konnte den Seiteninhalt nicht auslesen.', 502);
    const meta = data.meta || {};
    const destination = meta.finalUrl || url.href;
    const finalUrl = productDomain ? productUrl(destination, productDomain) : articleUrl(destination);
    if (finalUrl && !finalUrl.hash) finalUrl.hash = url.hash;
    if (!finalUrl) return fail('Die Seite wurde auf ein nicht unterstütztes Ziel umgeleitet.', 422);
    if (meta.status >= 400) return fail('Die verlinkte Seite meldet HTTP ' + meta.status + '.', 422);
    const markdown = data.result.trim();
    const heading = /^#\s+(.+)$/m.exec(markdown);
    const title = String(meta.title || heading?.[1] || finalUrl.hostname).slice(0, 180);
    if (/just a moment|access denied|verify (?:that )?you are human|zugriff verweigert|captcha/i.test(title))
      return fail('Die Seite zeigt dem Browser eine Zugriffssperre.', 422);
    let section;
    if (url.hash) {
      const slug = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
      let anchor;
      try { anchor = slug(decodeURIComponent(url.hash.slice(1))); } catch { anchor = ''; }
      if (anchor) section = Array.from(markdown.matchAll(/^#{1,6}\s+(.+)$/gm)).find(match => slug(match[1]) === anchor);
    }
    const article = markdown.slice(section?.index ?? heading?.index ?? 0).trim();
    if (!article) return fail('Die Seite enthält keinen lesbaren Text.', 422);
    return Response.json({ url: finalUrl.href, title, content: productDomain ? productExcerpt(article) : article.slice(0, 7500),
      ...(productDomain ? { checkedAt: new Date().toISOString() } : {}), sectionMissed: Boolean(url.hash && !section), truncated: article.length > 7500 },
      { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    if (signal.aborted) return fail('Browserabruf gestoppt.', 499);
    return fail('Browserabruf fehlgeschlagen. ' + String(error.message || error).slice(0, 180), 502);
  }
}

export async function searchBrowserWikipedia(req, browser) {
  const reply = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
  let input;
  try { input = await req.json(); } catch { return reply({ error: 'Ungültige Anfrage.' }, 400); }
  const query = typeof input?.query === 'string' ? input.query.trim() : '';
  if (!query || query.length > 160 || /[\u0000-\u001f\u007f]/u.test(query))
    return reply({ error: 'Gib einen einzeiligen Wikipedia-Suchbegriff mit höchstens 160 Zeichen ein.' }, 400);
  if (!browser?.script) return reply({ error: 'Die interaktive Browsersuche ist für diesen Worker nicht verfügbar.' }, 503);
  let session;
  try {
    if (req.signal.aborted) return reply({ error: 'Wikipedia-Suche gestoppt.' }, 499);
    // Only the query is supplied by the caller, as a quoted string argument.
    const code = 'async session => (' + wikipediaSearch + ')(session, ' + JSON.stringify(query) + ')';
    const response = await browser.script(code, { library: 'playwright', timeout: 50000, keepAlive: 10000 });
    session = response.headers.get('cf-browser-session-id');
    if (req.signal.aborted) return reply({ error: 'Wikipedia-Suche gestoppt.' }, 499);
    if (response.status === 429) return reply({ error: 'Das Cloudflare-Browserlimit wurde erreicht. Versuche es später erneut.' }, 429);
    if (!response.ok) return reply({ error: 'Der Recherchebrowser meldet HTTP ' + response.status + '.' }, 502);
    const data = await response.json();
    const result = data.result;
    if (!data.success || !result) return reply({ error: 'Der Recherchebrowser hat kein Ergebnis geliefert.' }, 502);
    const actions = Array.isArray(result.actions) ? result.actions.slice(0, 6) : [];
    if (result.error) return reply({ actions, error: result.error }, 422);
    const url = new URL(result.url);
    if (url.origin !== 'https://de.wikipedia.org' || url.username || url.password || !url.pathname.startsWith('/wiki/') || !result.content)
      return reply({ actions, error: 'Der Browser hat keinen deutschen Wikipedia-Artikel gelesen.' }, 422);
    return reply({ actions, url: url.href, title: result.title.slice(0, 180), content: result.content.slice(0, 7500), truncated: !!result.truncated });
  } catch {
    return reply({ error: 'Die Verbindung zum Recherchebrowser ist fehlgeschlagen.' }, 502);
  } finally {
    if (session) await browser.closeSession(session).catch(() => {});
  }
}
