async function searchWikipedia({ page }, query) {
  const origin = 'https://de.wikipedia.org';
  const actions = [];
  let stage = 'Suchseite öffnen';
  page.setDefaultTimeout(6000);
  page.setDefaultNavigationTimeout(12000);
  try {
    await page.route('**/*', route => {
      const request = route.request();
      const allowed = new URL(request.url()).origin === origin && request.method() === 'GET';
      const optional = ['image', 'media', 'font', 'script'].includes(request.resourceType());
      return allowed && !optional ? route.continue() : route.abort();
    });
    const first = await page.goto(origin + '/wiki/Spezial:Suche', { waitUntil: 'domcontentloaded' });
    if (!first?.ok()) return { actions, error: 'Wikipedia konnte die Suchseite nicht laden' + (first ? ' (HTTP ' + first.status() + ').' : '.') };
    if (new URL(page.url()).origin !== origin) return { actions, error: 'Wikipedia hat die Suche auf ein anderes Ziel umgeleitet.' };
    actions.push('Wikipedia-Suchseite geöffnet');

    stage = 'Suchbegriff eingeben';
    const input = page.locator('#mw-content-text input[name="search"]:visible').first();
    await input.click();
    await page.keyboard.type(query);
    if (await input.inputValue() !== query) return { actions, error: 'Der eingegebene Suchbegriff stimmt nicht mit der Anfrage überein.' };
    actions.push('Suchbegriff ins Suchfeld eingegeben');

    stage = 'Suche abschicken';
    const start = page.url();
    await Promise.all([
      page.waitForURL(url => url.origin === origin && url.href !== start, { waitUntil: 'domcontentloaded' }),
      input.press('Enter')
    ]);
    actions.push('Suche mit Enter abgeschickt');

    const articleBody = page.locator('body.ns-0 #mw-content-text .mw-parser-output').first();
    if (!await articleBody.count()) {
      stage = 'Suchtreffer öffnen';
      const hit = page.locator('.mw-search-result-ns-0 .mw-search-result-heading a[href^="/wiki/"]').first();
      if (!await hit.count()) return { actions, error: 'Kein passender Wikipedia-Artikel in den Suchergebnissen gefunden.' };
      const resultsUrl = page.url();
      await Promise.all([
        page.waitForURL(url => url.origin === origin && url.href !== resultsUrl && url.pathname.startsWith('/wiki/'), { waitUntil: 'domcontentloaded' }),
        hit.click()
      ]);
      actions.push('Ersten Artikeltreffer angeklickt');
    } else {
      actions.push('Wikipedia hat den passenden Artikel direkt geöffnet');
    }

    stage = 'Artikel lesen';
    await articleBody.waitFor({ state: 'attached' });
    const article = await articleBody.evaluate(root => {
      const paragraphs = [];
      let length = 0;
      for (const p of root.querySelectorAll('p')) {
        if (p.closest('table, figure, aside, .noprint, .metadata')) continue;
        const text = p.innerText.trim();
        if (!text) continue;
        paragraphs.push(text);
        length += text.length + 2;
        if (length > 7502) break;
      }
      const text = paragraphs.join('\n\n');
      return { title: document.querySelector('#firstHeading')?.innerText.trim() || document.title,
        content: text.slice(0, 7500), truncated: text.length > 7500 };
    });
    if (!article.content) return { actions, error: 'Der geöffnete Artikel enthält keinen lesbaren Textauszug.' };
    actions.push('Artikelauszug gelesen');
    return { ...article, url: page.url(), actions };
  } catch {
    return { actions, error: 'Wikipedia-Recherche beim Schritt „' + stage + '“ unterbrochen.' };
  }
}
