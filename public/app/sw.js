/*
 * The app's service worker. A phone's browser offers to install a page as an app only when one like
 * this answers its requests: the manifest alone gets the page a shortcut at most.
 *
 * It also lets the installed app open without the hub. The device on the screen is the firmware
 * itself, running here, so the ring, the keys and the timer work with nothing at home answering.
 * Talking does not: the ears are the hub's, and what goes to /api/ is never kept.
 *
 * Everything else is asked of the hub first, and kept for when it cannot answer.
 * shortcut: each build leaves its hashed assets in the cache until the cache's name changes. A few
 * hundred kilobytes a build; name the cache after the build if that ever matters.
 */
const CACHE = 'aro-app-1';

/* The start_url: what the installed app opens, so it must be here before the first time it is opened offline. */
const SHELL = ['./'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const stale = (keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)));
  event.waitUntil(caches.keys().then(stale).then(() => self.clients.claim()));
});

/** What this worker answers: the app's own files. Never the hub's answers, never another host. */
function kept(request) {
  const url = new URL(request.url);
  return request.method === 'GET' && url.origin === self.location.origin && !url.pathname.startsWith('/api/');
}

async function hubFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const answer = await fetch(request);
    if (answer.ok) await cache.put(request, answer.clone());
    return answer;
  } catch (unreachable) {
    const copy = await cache.match(request, { ignoreSearch: true });
    if (copy) return copy;
    throw unreachable; // never had it: the page sees the same failure it would without this worker
  }
}

self.addEventListener('fetch', (event) => {
  if (kept(event.request)) event.respondWith(hubFirst(event.request));
});
