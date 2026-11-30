const C = 'nc-v2';
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(['/', '/manifest.webmanifest']))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});

function resultUrl(data) {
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
  event.waitUntil(self.registration.showNotification('Nemo Chat · Aufgabe fertig',{
    body:'Dein Ergebnis ist da. Tippe hier, um es zu lesen.',
    icon:'/icon-192.png',tag:'nemo-run-'+(data?.run || 'overview'),data:{plan:data?.plan,run:data?.run}
  }));
});

self.addEventListener('notificationclick',event => {
  event.notification.close();
  const url = resultUrl(event.notification.data);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const sameResult = windows.find(client=>client.url === url);
    if (sameResult) {
      try { await sameResult.focus(); return; } catch { /* The tab may have closed. */ }
    }
    await self.clients.openWindow(url);
  })());
});
