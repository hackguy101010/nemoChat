import portalSearch from './portal.browser.js';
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

export function articleUrl(value) {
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

// Standalone because the same scoring function runs in the isolated portal browser.
function scoreProduct(query, title, path, snippet) {
  let slug;
  try { slug = decodeURIComponent(path.split('/').pop()); } catch { return 0; }
  const terms = new Set(query.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || []);
  const tokens = new Set((title + ' ' + slug).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) || []);
  const numbers = new Set(String(snippet).match(/\b\d{4,}\b/g) || []);
  let score = 0, matched = 0;
  for (const term of terms) {
    if (!tokens.has(term)) {
      if (!/^\d{4,}$/.test(term)) continue;
      if (!numbers.has(term)) return 0;
    }
    matched++;
    score += /\d/.test(term) ? 3 : 1;
  }
  return matched >= Math.ceil(terms.size * 0.6) ? score : 0;
}

function productCandidate(results, domain, query) {
  let best = null, bestScore = 0;
  for (const hit of results) {
    const url = productUrl(hit?.url, domain);
    if (!url) continue;
    const score = scoreProduct(query, hit.title || '', url.pathname, hit.content || '');
    if (score > bestScore) { best = { url, hit }; bestScore = score; }
  }
  return best;
}

// Used before the character limit and when displaying excerpts saved in older chats.
export function cleanProductText(text) {
  const cleaned = text
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/?[a-z][^>\n]{0,8000}(?:>|$)/gim,' ')
    .replace(/!\[([^\]\n]{0,500})\]\([^\n)]*(?:\)|$)/gm,(_,alt) =>
      / - Shop aus /i.test(alt) ? alt.split(/ - Shop aus /i)[0] : ' ')
    .replace(/\[([^\]\n]{0,600})\]\([^\n)]*(?:\)|$)/gm,'$1')
    .replace(/(?:https?:)?\/\/[^\s]+/gi,' ')
    .replace(/&(?:nbsp|#160);|\u00a0/gi,' ')
    .replace(/&amp;/gi,'&')
    .replace(/\\([*#|])/g,'$1')
    .replace(/\*\*/g,'');
  const lines = [];
  for (const raw of cleaned.split(/\r?\n/)) {
    const line = raw.trim().replace(/^(?:#{1,6}\s+|[-*]\s+|\|\s*)/,'').replace(/\s*\|$/,'').replace(/[ \t]+/g,' ').trim();
    if (!line || /^(?:[-:| ]+|Zum (?:Shop|Angebot)|Details|Preisalarm bearbeiten.*|Zur Wunschliste hinzufügen|Feedback senden)$/i.test(line)) continue;
    if (/NaN\.NaN|^Alle [\d.]+ Varianten anzeigen\b/i.test(line)) continue;
    if (line !== lines.at(-1)) lines.push(line);
  }
  return lines.join('\n');
}

function productExcerpt(text) {
  // Recommendation carousels can include much cheaper, unrelated models.
  const cleaned = cleanProductText(text).replace(/^(?:Top 10 Produkte[^\n]*|Zurzeit beliebt auf idealo)\n[\s\S]*?(?=^(?:Produktdetails|Preisvergleich|Angebotsbezeichnung[^\n]*)$)/im,'');
  if (cleaned.length <= 7500) return {content:cleaned,truncated:false};
  // Keep contiguous rows so that a shipping fee stays with its own offer.
  const offers = /^(?:[\d.]+\s+Angebote\b|Angebotsbezeichnung|Preis (?:exkl|inkl)\.?\s*Versand|Angebote für\b)/im.exec(cleaned);
  const firstPrice = /€\s*\d|\d[\d.,]{0,20}\s*(?:€|EUR\b)/i.exec(cleaned);
  const start = offers?.index ?? firstPrice?.index ?? 0;
  let content = cleaned;
  if (start > 1400) {
    const header = cleaned.slice(0,1000);
    const from = cleaned.lastIndexOf('\n',start-240);
    if (from >= header.length) content = header.trimEnd() + '\n[…]\n' + cleaned.slice(from+1);
  }
  if (content.length > 7500) {
    const end = content.lastIndexOf('\n',7500);
    content = content.slice(0,end > 6500 ? end : 7500);
  }
  return {content,truncated:true};
}

// Shared by the worker and the chat, including previously saved portal excerpts.
export function productProblem(text, requirePrice = true) {
  const beginning = text.slice(0,650);
  if (/^(?:\s|[#*])+$/u.test(text) || !text.trim()) return 'Die Produktseite enthält keinen lesbaren Text.';
  if (/just a moment|access denied|verify (?:that )?you are human|zugriff verweigert|captcha|powered and protected by privacy|bitte bestätigen sie, dass sie ein mensch sind/i.test(beginning)) {
    return 'Das Portal zeigt eine Schutz- oder Datenschutzseite.';
  }
  if (!requirePrice) return '';
  const amounts = /(?:€|\bEUR\b)\s*(\d[\d.,]{0,16})|(\d[\d.,]{0,16})\s*(?:€|\bEUR\b)/gi;
  for (const match of text.matchAll(amounts)) {
    if (/[1-9]/.test(match[1] || match[2])) return '';
  }
  return 'Im Seitentext ist kein Preis erkennbar.';
}

function priceSearchFallback(hit, query, retrievedAt) {
  const sourceUrl = articleUrl(hit.url);
  const title = String(hit.title || sourceUrl.hostname).slice(0,180);
  if (productProblem(title,false)) return null;
  const raw = typeof hit.raw_content === 'string' ? hit.raw_content.trim() : '';
  const heading = /^# +.+$/m.exec(raw);
  const excerpt = productExcerpt(raw.slice(heading?.index ?? 0));
  const pageMatches = !productProblem(excerpt.content) && scoreProduct(query,excerpt.content,'','');
  const metadata = {url:sourceUrl.href,title,retrievedAt};
  if (pageMatches) return {...metadata,...excerpt,sourceKind:'searchPage'};

  // A price in a search title alone is a hint, never a verified offer.
  const snippet = productExcerpt(typeof hit.content === 'string' ? hit.content : '');
  const hint = !productProblem(snippet.content) ? snippet.content : title;
  if (productProblem(hint) || !scoreProduct(query,title + ' ' + hint,'','')) return null;
  return {...metadata,content:hint,truncated:hint!==title && snippet.truncated,sourceKind:'searchSnippet'};
}

export async function browserLimit(response, defaultWait) {
  const details = await response.text().catch(() => '');
  if (/browser time limit exceeded for today|daily (?:browser )?(?:time )?(?:limit|quota)|daily browser time/i.test(details))
    return { kind:'daily', message: 'Das Tageslimit des Cloudflare-Recherchebrowsers ist erreicht.', waitMs: null };
  const header = response.headers.get('retry-after')?.trim() || '';
  const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  const waitMs = Number.isNaN(delay) ? defaultWait : Math.max(0, delay);
  const kind = /concurrent (?:browser|session)|too many (?:active|concurrent) (?:browser|session)/i.test(details) ? 'concurrent' :
    /acquisition rate|rate limit exceeded|too many requests/i.test(details) ? 'rate' : 'unknown';
  return { kind, message: 'Cloudflare hat den Browserabruf begrenzt (HTTP 429).', waitMs };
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

async function openBrowser(open, signal, retry, defaultWait = 10000) {
  let response = await open();
  if (response.status !== 429) return {response};
  const limit = await browserLimit(response,defaultWait);
  if (!retry || limit.waitMs === null || limit.waitMs > 25000) return {limit};
  await waitForBrowser(limit.waitMs + 250,signal);
  signal.throwIfAborted();
  response = await open();
  return response.status === 429 ? {limit:await browserLimit(response,defaultWait)} : {response};
}

function portalResult(result, domain, query) {
  if (!result) return {error:'Der Recherchebrowser hat kein Ergebnis geliefert.'};
  const actions = Array.isArray(result.actions) ? result.actions.slice(0,6) : [];
  if (result.error) return {actions,error:result.error};
  const url = productUrl(result.url,domain);
  if (!url || !result.title || typeof result.content !== 'string' || !scoreProduct(query,result.title,url.pathname,'')) {
    return {actions,error:'Die geöffnete Produktseite konnte nicht zugeordnet werden.'};
  }
  const excerpt = productExcerpt(result.content);
  const problem = productProblem(excerpt.content);
  if (problem) return {actions,error:problem,foundUrl:url.href};
  return {actions,url:url.href,title:result.title.slice(0,180),content:excerpt.content,
    truncated:result.truncated || excerpt.truncated,sourceKind:'portal',checkedAt:new Date().toISOString()};
}

async function searchPortals(browser, domains, query, signal) {
  const fail = (error,limited=false) => domains.map(() => ({error,limited}));
  if (!browser?.script) return fail('Die interaktive Browsersuche ist nicht verfügbar.');
  const code = 'async session => (' + portalSearch + ')(session,' + JSON.stringify(domains) + ',' +
    JSON.stringify(query) + ',(' + scoreProduct.toString() + '))';
  let session;
  try {
    signal.throwIfAborted();
    const open = () => browser.script(code, {library:'playwright',timeout:80000,keepAlive:10000});
    const {response,limit} = await openBrowser(open,signal,true,20000);
    if (limit) return fail(limit.message,true);
    session = response.headers.get('cf-browser-session-id');
    signal.throwIfAborted();
    if (!response.ok) return fail('Der Recherchebrowser meldet HTTP ' + response.status + '.');
    const data = await response.json();
    if (!data.success || !Array.isArray(data.result?.pages)) return fail('Der Recherchebrowser hat kein Ergebnis geliefert.');
    return domains.map((domain,index) => portalResult(data.result.pages[index],domain,query));
  } catch {
    signal.throwIfAborted();
    return fail('Die Verbindung zum interaktiven Recherchebrowser ist fehlgeschlagen.');
  } finally {
    if (session) await browser.closeSession(session).catch(() => {});
  }
}

export async function compareProductPage(req, env) {
  const fail = (error, status) => Response.json({ error }, { status });
  let input;
  try { input = await req.json(); } catch { return fail('Ungültige Anfrage.', 400); }
  const domain = input?.portal;
  const query = typeof input?.query === 'string' ? input.query.trim() : '';
  const both = domain === 'both' && input.interactive === true;
  if ((!both && !productDomains.has(domain)) || !query || query.length > 160 || /[\u0000-\u001f\u007f]/u.test(query))
    return fail('Gib ein unterstütztes Portal und eine einzeilige Produktbezeichnung mit höchstens 160 Zeichen an.', 400);
  const domains = both ? [...productDomains] : [domain];
  const interactive = input.interactive === true || !env.TAVILY_API_KEY;
  try {
    const results = interactive ? await searchPortals(env.BROWSER,domains,query,req.signal) : [];
    if (!both) return await productPage(req,env,domain,query,results[0]);
    const pages = [];
    // Only failed tabs need fallback requests. Keep them sequential and retain each successful result.
    for (const [index,portal] of domains.entries()) {
      req.signal.throwIfAborted();
      const response = await productPage(req,env,portal,query,results[index]);
      pages.push({portal,...await response.json()});
    }
    return Response.json({pages},{headers:{'cache-control':'no-store'}});
  } catch {
    return fail(req.signal.aborted ? 'Preisvergleich gestoppt.' : 'Die Produktsuche ist fehlgeschlagen.',req.signal.aborted ? 499 : 502);
  }
}

async function readSelectedProduct(req, env, domain, query, portal) {
  const selected = productUrl(portal.foundUrl,domain);
  if (!selected) return portal;
  const response = await readArticle(selected,env.BROWSER,req.signal,domain,query);
  req.signal.throwIfAborted();
  const data = await response.json();
  if (!response.ok) return {...portal,error:data.error,limited:response.status===429};
  return {...data,actions:[...portal.actions,'Preisangaben auf der ausgewählten Produktseite nachgelesen']};
}

async function productPage(req, env, domain, query, portal) {
  const reply = (value, status = 200) => Response.json(value, {status,headers:{'cache-control':'no-store'}});
  try {
    req.signal.throwIfAborted();
    if (portal?.foundUrl) portal = await readSelectedProduct(req,env,domain,query,portal);
    if (portal?.content) return reply(portal);
    if (!env.TAVILY_API_KEY) return reply(portal,portal.limited ? 429 : 422);
    const search = await postSearch(env,query,req.signal,domain);
    const data = search.ok ? await search.json() : null;
    const candidate = productCandidate(Array.isArray(data?.results) ? data.results : [],domain,query);
    if (!candidate) {
      if (!portal) {
        [portal] = await searchPortals(env.BROWSER,[domain],query,req.signal);
        if (portal.foundUrl) portal = await readSelectedProduct(req,env,domain,query,portal);
        if (portal.content) return reply(portal);
      }
      const reason = search.ok ? 'Die Websuche hat keine passende Produktseite gefunden.' : 'Die Produktsuche meldet HTTP ' + search.status + '.';
      return reply({actions:portal.actions,error:portal.error + ' ' + reason},portal.limited ? 429 : 422);
    }

    const retrievedAt = new Date().toISOString();
    const alreadyRead = portal?.foundUrl === candidate.url.href;
    const direct = portal?.limited || alreadyRead ? null : await readArticle(candidate.url,env.BROWSER,req.signal,domain,query);
    req.signal.throwIfAborted();
    if (direct?.ok) {
      if (!portal) return direct;
      const result = await direct.json();
      return reply({...result,actions:[...(portal.actions||[]),portal.error,
        'Produktlink über die Websuche gefunden und Produktseite direkt gelesen']});
    }

    const failure = direct ? await direct.json() : {error:portal.error};
    const reason = [...new Set([portal?.error,failure.error].filter(Boolean))].join(' ');
    const fallback = priceSearchFallback(candidate.hit,query,retrievedAt);
    if (fallback) return reply({...fallback,actions:portal?.actions,browserNotice:reason});
    return reply({actions:portal?.actions,foundUrl:candidate.url.href,
      error:reason + ' Auch die Websuche liefert keinen passenden Preis.'},direct?.status || (portal?.limited ? 429 : 422));
  } catch {
    return reply({actions:portal?.actions,error:req.signal.aborted ? 'Preisvergleich gestoppt.' : 'Die Produktsuche ist fehlgeschlagen.'},req.signal.aborted ? 499 : 502);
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

async function readArticle(url, browser, signal, productDomain = '', query = '') {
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
    const {response,limit} = await openBrowser(open,signal,!!productDomain);
    if (limit) return fail(limit.message,429);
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
    const excerpt = productDomain ? productExcerpt(article) : {content:article.slice(0,7500),truncated:article.length>7500};
    if (!excerpt.content) return fail('Die Seite enthält keinen lesbaren Text.',422);
    if (productDomains.has(finalUrl.hostname.replace(/^www\./,''))) {
      const problem = productProblem(excerpt.content,!!productDomain);
      if (problem) return fail(problem,422);
      if (query && !scoreProduct(query,excerpt.content,'','')) {
        return fail('Der gelesene Seitentext lässt sich dem gesuchten Produkt nicht sicher zuordnen.',422);
      }
    }
    return Response.json({ url: finalUrl.href, title, ...excerpt,
      ...(productDomain ? { checkedAt: new Date().toISOString() } : {}), sectionMissed: Boolean(url.hash && !section) },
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
