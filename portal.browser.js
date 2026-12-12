async function searchPortals({ page }, domains, query, scoreProduct) {
  // A separate page keeps each portal's request filters local to that tab.
  async function searchPortal(page, domain) {
    const geizhals = domain === 'geizhals.de';
    const home = geizhals ? 'https://geizhals.de/' : 'https://www.idealo.de/';
    const origins = new Set(['https://' + domain, 'https://www.' + domain]);
    const cdn = geizhals ? 'https://gzhls.at' : 'https://cdn.idealo.com';
    const isPortal = url => origins.has(url.origin) && !url.username && !url.password;
    const productPath = geizhals ? /^\/[^/]*-a\d+\.html$/i : /^\/preisvergleich\/OffersOfProduct\/\d+(?:_[^/]+)?\.html$/i;
    const isProduct = url => isPortal(url) && productPath.test(url.pathname);
    const actions = [];
    let stage = 'Portal öffnen';
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(12000);
    try {
      await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        const type = request.resourceType();
        const asset = url.origin === cdn && ['script','stylesheet'].includes(type);
        const allowed = request.method() === 'GET' && (isPortal(url) || asset) &&
          !['image','media','font'].includes(type);
        return allowed ? route.continue() : route.abort();
      });
      let first = await page.goto(home, {waitUntil:'domcontentloaded'});
      if (first && isPortal(new URL(page.url())) && [408,502,503,504].includes(first.status())) {
        const retryAfter = first.headers()['retry-after'];
        const delay = retryAfter == null ? 1 : Number(retryAfter);
        if (Number.isFinite(delay) && delay >= 0 && delay <= 5) {
          actions.push('Startseite meldete HTTP ' + first.status() + '. Zweiter Versuch');
          await page.waitForTimeout(Math.max(1000,delay*1000));
          first = await page.goto(home, {waitUntil:'domcontentloaded'});
        }
      }
      if (!first) return {actions,error:'Die Startseite von ' + domain + ' hat keine Antwort geliefert.'};
      if (!isPortal(new URL(page.url()))) return {actions,error:'Die Startseite von ' + domain + ' hat auf ein anderes Ziel weitergeleitet.'};
      if (!first.ok()) return {actions,error:'Die Startseite von ' + domain + ' meldet HTTP ' + first.status() + '.'};
      actions.push('Startseite von ' + domain + ' geöffnet');
      stage = 'Suchfeld bedienen';
      const field = page.locator('input[placeholder*="suche" i]:visible, input[type="search"]:visible, input[name="fs"]:visible, input[name="q"]:visible').first();
      await field.click();
      await field.fill('');
      await page.keyboard.type(query);
      if (await field.inputValue() !== query) return {actions,error:'Der Suchbegriff wurde nicht vollständig übernommen.'};
      actions.push('Produkt ins Suchfeld eingegeben');
      stage = 'Suche abschicken';
      const start = page.url();
      await Promise.all([
        page.waitForURL(url => isPortal(url) && url.href !== start, {waitUntil:'domcontentloaded'}),
        field.press('Enter')
      ]);
      actions.push('Suche mit Enter abgeschickt');

      if (!isProduct(new URL(page.url()))) {
        stage = 'Produkt auswählen';
        const selector = geizhals ? 'a[href*=".html"]:visible' : 'a[href*="/OffersOfProduct/"]:visible';
        const links = page.locator(selector);
        await links.first().waitFor({state:'visible'});
        const candidates = await links.evaluateAll(nodes => nodes.slice(0,150).map((a,index) => ({
          index, href:a.href, title:[a.innerText,a.title,a.getAttribute('aria-label')].filter(Boolean).join(' ').slice(0,400)
        })));
        let best = null, bestScore = 0;
        for (const candidate of candidates) {
          const url = new URL(candidate.href);
          if (!isProduct(url)) continue;
          const score = scoreProduct(query, candidate.title, url.pathname, '');
          if (score > bestScore) { best = candidate; bestScore = score; }
        }
        if (!best) return {actions,error:'Kein ausreichend passender Produkttreffer auf ' + domain + '.'};
        const link = links.nth(best.index);
        const valid = await link.evaluate((a,href) => {
          if (a.href !== href) return false;
          // Keep the selected product in the tab with the portal request restrictions.
          a.target = '_self';
          return true;
        },best.href);
        if (!valid) return {actions,error:'Der ausgewählte Treffer hat sich während der Suche geändert.'};
        stage = 'Produktseite öffnen';
        await Promise.all([
          page.waitForURL(isProduct,{waitUntil:'domcontentloaded'}),
          link.click()
        ]);
        actions.push('Passenden Produkttreffer angeklickt');
      } else {
        actions.push('Portal hat eine Produktseite direkt geöffnet');
      }

      stage = 'Produktseite lesen';
      const title = await page.locator('h1:visible').first().innerText();
      const url = new URL(page.url());
      if (!isProduct(url) || !scoreProduct(query,title,url.pathname,'')) {
        return {actions,error:'Die geöffnete Produktseite passt nicht eindeutig zum Suchbegriff.'};
      }
      const offerList = page.locator('#offerlist, [id*="offer-list"], [data-testid="offer-list"]').first();
      if (await offerList.count()) await offerList.scrollIntoViewIfNeeded({timeout:1500}).catch(() => {});
      // Prices may be outside <main> or loaded after the product heading.
      const price = /(?:€|\bEUR\b)\s*\d|\d[\d.,]*\s*(?:€|\bEUR\b)/i;
      await page.waitForFunction(pattern => {
        const offers = document.querySelector('#offerlist, [id*="offer-list"], [data-testid="offer-list"]');
        const text = (offers || document.body).innerText;
        return new RegExp(pattern,'i').test(text);
      },price.source,{timeout:6500,polling:350}).catch(() => {});
      const content = await page.locator('body').innerText();
      if (!price.test(content)) {
        actions.push('Produktseite zugeordnet, im ersten Auszug fehlt der Preis');
        return {actions,url:url.href,title,content:''};
      }
      actions.push('Produkttitel geprüft und Seitentext gelesen');
      return {actions,url:url.href,title,content:content.slice(0,60000),truncated:content.length>60000};
    } catch {
      return {actions,error:'Die Portalsuche auf ' + domain + ' wurde beim Schritt „' + stage + '“ unterbrochen.'};
    }
  }

  const pages = await Promise.all(domains.map(async (domain,index) => {
    try {
      const tab = index === 0 ? page : await page.context().newPage();
      return await searchPortal(tab,domain);
    } catch {
      return {error:'Das Portal ' + domain + ' konnte nicht geöffnet werden.'};
    }
  }));
  return {pages};
}
