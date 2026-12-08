importScripts('spine-art.js');

const CACHE_PREFIX = 'chapter-shell-';
const CACHE_NAME = CACHE_PREFIX + 'v25';
const scope = new URL(self.registration.scope);
const indexUrl = new URL('index.html', scope);
const shellUrls = [
  indexUrl,
  new URL('styles.css', scope),
  new URL('library.css', scope),
  new URL('library.js', scope),
  new URL('book-metadata.js', scope),
  new URL('audio-metadata.js', scope),
  new URL('spine-editions.js', scope),
  new URL('spine-art.js', scope),
  new URL('spine-palette.js', scope),
  new URL('app.js', scope),
  new URL('cover.webp', scope),
  new URL('books.json', scope),
  new URL('covers/game-changer.webp', scope),
  new URL('covers/role-model.webp', scope),
  new URL('covers/spine-9780063240803.webp', scope),
  new URL('covers/spine-9780062457790.webp', scope),
  new URL('covers/spine-9780312426781.webp', scope),
  new URL('covers/spine-9780593135204.webp', scope),
  new URL('covers/spine-9781590385814.webp', scope),
  new URL('covers/spine-9781590388983.webp', scope),
  new URL('covers/spine-9781606412381.webp', scope),
  new URL('covers/spine-9781590387429.webp', scope),
  new URL('covers/spine-9781606410424.webp', scope),
  new URL('covers/spine-9780385539258.webp', scope),
  new URL('covers/spine-9780525559474.webp', scope),
  new URL('covers/spine-9780345539816.webp', scope),
  new URL('covers/spine-9780345539786.webp', scope),
  new URL('covers/spine-9781649374042.webp', scope),
  new URL('covers/spine-9781649374172.webp', scope),
  new URL('covers/spine-9781649374189.webp', scope),
  new URL('covers/spine-9780786856299.webp', scope),
  new URL('covers/spine-9780786856862.webp', scope),
  new URL('covers/spine-9781635575620.webp', scope),
  new URL('covers/spine-9781635575583.webp', scope),
  new URL('covers/spine-9781635577990.webp', scope),
  new URL('covers/spine-9781635575569.webp', scope),
  new URL('covers/spine-9781635575606.webp', scope),
  new URL('covers/spine-9780439023498.webp', scope),
  new URL('covers/spine-9780439023511.webp', scope),
  new URL('covers/spine-9780439023481.webp', scope),
  new URL('covers/spine-9780593158685.webp', scope),
  new URL('covers/spine-9781524798642.webp', scope),
  new URL('covers/spine-9781524798673.webp', scope),
  new URL('covers/spine-9781476776903.webp', scope),
  new URL('covers/spine-9781501161933.webp', scope),
  ...self.chapterSuppliedSpineArt.map(([, , slug]) => new URL(`covers/spine-art-${slug}.webp`, scope)),
  new URL('manifest.webmanifest', scope),
  new URL('icon-192.png', scope),
  new URL('icon-512.png', scope),
];
const shellByPath = new Map(shellUrls.map(url => [url.pathname, url.href]));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // The offline copy should come from this release, even if HTTP cached an older shell.
    await cache.addAll(shellUrls.map(url => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const outdated = keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
    await Promise.all(outdated.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function fetchShell(request, fallbackUrl) {
  let response;
  try {
    response = await fetch(request, { cache: 'no-cache' });
    if (response.ok || response.type === 'opaqueredirect') return response;
  } catch {
    // The install-time shell lets the player reopen offline.
  }

  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(fallbackUrl)) ?? response ?? Response.error();
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== scope.origin || request.headers.has('Range')) return;

  if (request.mode === 'navigate') {
    if (url.pathname === scope.pathname || url.pathname === indexUrl.pathname) {
      event.respondWith(fetchShell(request, indexUrl.href));
    }
    return;
  }

  const fallbackUrl = shellByPath.get(url.pathname);
  if (fallbackUrl) event.respondWith(fetchShell(request, fallbackUrl));
});
