/* Modo 3D service worker
   - ऐप की अपनी फ़ाइलें: पहले इंटरनेट से ताज़ा लाता है (इसलिए अपडेट अपने आप आते हैं), इंटरनेट न हो तो सेव की हुई फ़ाइल चलाता है।
   - three.js लाइब्रेरी: एक बार आने के बाद फोन में सेव रहती है, फिर इंटरनेट नहीं चाहिए। */
var CACHE = 'modo3d-v1';
var CORE = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
var THREE_URLS = [
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
  'https://cdn.jsdelivr.net/npm/three@0.128.0/build/three.min.js',
  'https://unpkg.com/three@0.128.0/build/three.min.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      var jobs = [c.addAll(CORE).catch(function () {})];
      // three.js को पहले ही सेव करने की कोशिश (न मिले तो कोई बात नहीं)
      jobs.push(
        c.match(THREE_URLS[0]).then(function (hit) {
          if (hit) return;
          return fetch(new Request(THREE_URLS[0], { mode: 'cors' }))
            .then(function (r) { if (r && r.ok) return c.put(THREE_URLS[0], r); })
            .catch(function () {});
        })
      );
      return Promise.all(jobs);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  // three.js: पहले फोन में सेव की हुई, नहीं तो इंटरनेट से लाकर सेव करो
  if (THREE_URLS.indexOf(req.url) !== -1) {
    e.respondWith(
      caches.match(req.url).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req.url, copy); });
          }
          return res;
        });
      })
    );
    return;
  }

  // ऐप की अपनी फ़ाइलें: पहले इंटरनेट (ताज़ा), फिर सेव की हुई
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(req, { cache: 'no-cache' }).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) { return hit || caches.match('index.html'); });
      })
    );
  }
});
