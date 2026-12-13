// Service worker: la app funciona sin conexión. Sube VERSION al cambiar archivos para forzar la actualización.
const VERSION = 'gastos-v39';
const CDN_CACHE = 'gastos-cdn-1';          // lector de tickets (WASM): se guarda para usarlo sin conexión
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'core.js', 'ui.js', 'photos.js', 'shared.js', 'shared-ui.js',
  'ocr.js', 'ticket.js', 'statement.js', 'pdfread.js', 'import-ui.js', 'sync.js', 'fb.js', 'account.js', 'account-ui.js', 'cloud.js', 'swipe.js', 'drawer.js', 'help.js', 'snaps.js', 'quota.js', 'exportxl.js', 'backup.js', 'invite.js', 'sheetdrag.js', 'manual.js', 'manualview.js', 'calc.js', 'interes.js', 'lists.js', 'lists-sync.js', 'lists-ui.js', 'push.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== CDN_CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) {
    // Red primero revalidando contra el servidor (siempre la versión más nueva); sin conexión, desde caché.
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request)));
  } else if ((url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'cdnjs.cloudflare.com' || url.hostname === 'www.gstatic.com')) {
    // Versiones fijadas e inmutables: caché primero.
    e.respondWith(caches.open(CDN_CACHE).then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
  }
});

// ---- Avisos push (v39): los manda el mini PC por FCM como mensaje de datos; aquí se muestran ----
self.addEventListener('push', (e) => {
  let d = {};
  try { const raw = e.data?.json() || {}; d = { ...(raw.notification || {}), ...(raw.data || raw) }; } catch { d = { body: e.data?.text() || '' }; }
  // En iOS cada push tiene que mostrar una notificación (si no, Safari deja de entregarlas)
  e.waitUntil(self.registration.showNotification(d.title || 'Gastos', {
    body: d.body || '', tag: d.tag || undefined, icon: 'icon-192.png', badge: 'icon-192.png', data: { url: d.url || './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => c.url.startsWith(self.registration.scope));
    if (open) { open.navigate?.(url).catch(() => {}); return open.focus(); }
    return self.clients.openWindow(url);
  }));
});
