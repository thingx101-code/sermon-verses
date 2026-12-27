// Lets the speech model use several of the phone's cores at once (about twice as fast).
// Browsers only allow that when the page is served with two extra headers, which GitHub Pages can't send,
// so this adds them to the app's own files. Everything else passes straight through untouched.
// The verse text (bible/ folder) is also kept on the phone, so verses show at once, even offline;
// a kept copy is shown straight away and quietly refreshed in the background for next time.
const BIBLE = 'sv-bible-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('sv-bible-') && k !== BIBLE) await caches.delete(k);
  await self.clients.claim();
})()));
const coi = res => {
  if (!res || res.status === 0) return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
};
async function bible(e) {
  const c = await caches.open(BIBLE), r = e.request;
  const get = () => fetch(r).then(res => { if (res && res.ok) c.put(r, res.clone()).catch(() => {}); return res; });
  const hit = await c.match(r);
  if (hit) { // (checked again at most once a day, in case a verse was corrected)
    const d = Date.parse(hit.headers.get('date') || '');
    if (!(Date.now() - d < 864e5)) { const p = get().catch(() => {}); try { e.waitUntil(p); } catch (x) {} } // (Safari may refuse waitUntil here)
    return coi(hit);
  }
  return coi(await get());
}
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.cache === 'only-if-cached' && r.mode !== 'same-origin') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  if (r.method === 'GET' && /\/bible\/[^/]+\/[^/]+\.json$/.test(u.pathname)) { e.respondWith(bible(e).catch(() => fetch(r).then(coi))); return; }
  e.respondWith(fetch(r).then(coi));
});
