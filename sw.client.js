// Authenticated HTML must never be available from the offline cache.
self.addEventListener('install', e => e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', e => e.waitUntil((async()=>{
  for(const name of await caches.keys())if(/^nc-v\d+$/.test(name))await caches.delete(name);
  await self.clients.claim();
})()));

function resultUrl(data) {
  if(data?.agent==='personal'||typeof data?.agent==='string'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(data.agent))
    return new URL('/#agent/'+data.agent,self.location.origin).href;
  const url = new URL('/aufgaben',self.location.origin);
  if (typeof data?.plan === 'string' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(data.plan)
      && Number.isSafeInteger(data.run) && data.run > 0) {
    url.searchParams.set('plan',data.plan);
    url.searchParams.set('run',data.run);
  }
  return url.href;
}

self.addEventListener('push',event => {
  let data = null;
  try { data = event.data?.json(); } catch { /* Show the overview for an unreadable notification. */ }
  if(data?.agent&&new URL(resultUrl(data)).hash){
    event.waitUntil(self.registration.showNotification('Nemo · KI-Agent',{
      body:data.attention?'Eine Entscheidung steht aus.':'Ein neues Ergebnis ist da.',
      icon:'/icon-192.png',tag:'nemo-agent-'+data.agent,data:{agent:data.agent}
    }));
    return;
  }
  event.waitUntil(self.registration.showNotification('Nemo Chat · Aufgabe fertig',{
    body:'Dein Ergebnis ist da. Tippe hier, um es zu lesen.',
    icon:'/icon-192.png',tag:'nemo-run-'+(data?.run || 'overview'),data:{plan:data?.plan,run:data?.run}
  }));
});

self.addEventListener('notificationclick',event => {
  event.notification.close();
  const url = resultUrl(event.notification.data);
  event.waitUntil((async () => {
    if(event.notification.data?.agent){await self.clients.openWindow(url);return}
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const pages = windows.filter(client => {
      const current = new URL(client.url);
      return current.origin === self.location.origin && ['/','/index.html','/aufgaben','/aufgaben/'].includes(current.pathname);
    });
    const priority = client => client.url === url ? 0 : new URL(client.url).pathname.startsWith('/aufgaben') ? 1 : 2;
    for (const client of pages.sort((a,b) => priority(a)-priority(b))) {
      try {
        const tab = client.url === url ? client : await client.navigate(url);
        if (tab) { await tab.focus(); return; }
      } catch { /* The selected tab may already have closed. */ }
    }
    await self.clients.openWindow(url);
  })());
});
