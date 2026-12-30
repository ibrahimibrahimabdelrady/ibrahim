/* service worker — بيخزّن هيكل التطبيق بس.
   أي طلب لسوبابيز أو أي دومين تاني بيعدي عادي ومش بيتخزن ولا بيتقرأ من الكاش. */
const VERSION = 'v3';
const CACHE = 'sakan-shell-' + VERSION;
const SHELL = [
  './', './index.html', './app.css', './app.js', './manifest.json',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (k) {
          return k === CACHE ? null : caches.delete(k);
        }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // دومين تاني = سوبابيز أو CDN: مفيش تدخل خالص
  if (url.origin !== self.location.origin) return;

  const shell = SHELL.some(function (p) {
    return new URL(p, self.location.href).pathname === url.pathname;
  });
  if (!shell) return;

  // الصفحة: من الشبكة الأول عشان أي نسخة جديدة تبان، ولو مفيش نت من الكاش
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () { return caches.match('./index.html'); })
    );
    return;
  }

  // ملفات التطبيق: من الكاش على طول وبنحدّثها في الخلفية
  e.respondWith(
    caches.match(req).then(function (hit) {
      const fresh = fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || fresh;
    })
  );
});
