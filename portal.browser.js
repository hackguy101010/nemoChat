async function searchPortal({ page }, domain, query, scoreProduct) {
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
    const first = await page.goto(home, {waitUntil:'domcontentloaded'});
    if (!first?.ok() || !isPortal(new URL(page.url()))) {
      return {actions,error:'Die Startseite von ' + domain + ' ist nicht erreichbar.'};
    }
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
    const main = page.locator('main:visible, [role="main"]:visible').first();
    const content = await (await main.count() ? main : page.locator('body')).innerText();
    if (!/(?:€|\bEUR\b)\s*\d|\d[\d.,]*\s*(?:€|\bEUR\b)/i.test(content)) {
      return {actions,error:'Auf der Produktseite war keine Preisangabe lesbar.'};
    }
    actions.push('Produkttitel geprüft und Seitentext gelesen');
    return {actions,url:url.href,title,content:content.slice(0,60000),truncated:content.length>60000};
  } catch {
    return {actions,error:'Die Portalsuche auf ' + domain + ' wurde beim Schritt „' + stage + '“ unterbrochen.'};
  }
}
