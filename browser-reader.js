import wikipediaSearch from './wikipedia.browser.js';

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

export async function readBrowserPage(req, browser) {
  const fail = (error, status) => Response.json({ error }, { status });
  let input;
  try { input = await req.json(); } catch { return fail('Ungültige Anfrage.', 400); }
  const url = articleUrl(input?.url);
  if (!url) return fail('Unterstützt werden Artikel der deutschen und englischen Wikipedia, MDN, Microsoft Learn sowie Produktseiten von Geizhals.de und Idealo.de. Verwende den direkten HTTPS-Link zur Seite.', 400);
  if (!browser?.quickAction) return fail('Der Recherchebrowser ist für diesen Worker nicht verfügbar.', 503);
  try {
    if (req.signal.aborted) return fail('Browserabruf gestoppt.', 499);
    const response = await browser.quickAction('markdown', {
      url: url.href,
      gotoOptions: { waitUntil: 'domcontentloaded', timeout: 20000 },
      actionTimeout: 10000,
      allowRequestPattern: ['^https://(?:' + allowedOrigins + ')/'],
      rejectResourceTypes: ['image', 'media', 'font']
    });
    if (response.status === 429) return fail('Das Cloudflare-Browserlimit wurde erreicht. Versuche es später erneut.', 429);
    if (!response.ok) return fail('Der Browserdienst meldet HTTP ' + response.status + '.', 502);
    const data = await response.json();
    if (!data.success || typeof data.result !== 'string') return fail('Der Browser konnte den Seiteninhalt nicht auslesen.', 502);
    const meta = data.meta || {};
    const finalUrl = meta.finalUrl ? articleUrl(meta.finalUrl) : url;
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
    return Response.json({ url: finalUrl.href, title, content: article.slice(0, 7500), sectionMissed: Boolean(url.hash && !section), truncated: article.length > 7500 },
      { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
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
