// ================================================================
// SERVICE WORKER - "Ser · Ecosistema de Sanación Interior"
// ----------------------------------------------------------------
// Requisito indispensable para que Chrome ofrezca la instalación en
// Android, y de paso permite que la app abra sin conexión una vez
// visitada al menos una vez.
// ================================================================

const CACHE_NAME = 'ser-ecosistema-v1';
const ARCHIVOS_PARA_CACHEAR = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// Instalación: precarga los archivos base de la app
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ARCHIVOS_PARA_CACHEAR))
  );
  self.skipWaiting();
});

// Activación: elimina cachés de versiones anteriores
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((nombres) =>
      Promise.all(
        nombres
          .filter((nombre) => nombre !== CACHE_NAME)
          .map((nombre) => caches.delete(nombre))
      )
    )
  );
  self.clients.claim();
});

// Fetch: estrategia "cache first, luego red" con actualización en segundo plano
self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((respuestaCacheada) => {
      const fetchPromise = fetch(event.request)
        .then((respuestaRed) => {
          if (respuestaRed && respuestaRed.status === 200) {
            const clon = respuestaRed.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clon));
          }
          return respuestaRed;
        })
        .catch(() => respuestaCacheada);

      return respuestaCacheada || fetchPromise;
    })
  );
});
