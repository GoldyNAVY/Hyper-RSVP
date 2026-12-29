/* Hyper-RSVP — travailleur de service (r48, 2026-12-28) — version du site en plusieurs fichiers.
   · L'appli s'ouvre tout de suite, même hors ligne : la page est servie depuis le cache de l'appareil ; en arrière-plan, la page
     publiée est revérifiée (requête conditionnelle) ; une nouvelle version est gardée et la page propose « Recharger ».
   · Modules (pack-….txt : traducteur, dictionnaire, lecteurs…) : téléchargés au premier besoin puis servis depuis l'appareil ; leur
     nom contient une empreinte, donc ils ne changent jamais ; à l'activation, les packs qui ne servent plus sont effacés.
   · Seuls les fichiers de ce site passent par ici : modèles de traduction (Mozilla, Hugging Face) et voix neuronales n'y passent jamais. */
const CACHE = 'hyper-rsvp-v1', PCACHE = 'hyper-rsvp-packs';
const PACKS = ["pack-z-engine.c47cc99133.txt", "pack-z-dico.e1811af175.txt", "pack-z-freq.a77998956f.txt", "pack-v-pdfworker.5782bde2ce.txt", "pack-z-bergamot-wasm.aef3cd9820.txt"];
const SHELL = ['./', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
const key = u => { const x = new URL(u, self.registration.scope); x.search = ''; x.hash = ''; x.pathname = x.pathname.replace(/\/index\.html$/, '/'); return x.href; };
const sig = r => ['etag', 'last-modified', 'content-length'].map(h => r.headers.get(h) || '').join('|');
const isPage = r => r.ok && /text\/html/i.test(r.headers.get('content-type') || '');
const plain = r => r.redirected ? new Response(r.body, { status: r.status, statusText: r.statusText, headers: r.headers }) : r;
const isPack = u => /\/pack-[^/]+\.txt$/.test(new URL(u).pathname);

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u =>
    fetch(u, { cache: 'no-cache' }).then(r => r.ok && (u !== './' || isPage(r)) ? c.put(key(u), plain(r)) : null).catch(() => null)))));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k !== PCACHE && k.startsWith('hyper-rsvp-')) await caches.delete(k);
  const keep = new Set(PACKS.map(p => key(p))), pc = await caches.open(PCACHE);
  for (const r of await pc.keys()) if (!keep.has(key(r.url))) await pc.delete(r);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method === 'POST' && key(r.url) === key('partage')) return e.respondWith(share(r));   // menu « Partager » d'Android
  if (r.method !== 'GET') return;
  if (new URL(r.url).origin !== self.location.origin) return;
  if (r.mode === 'navigate') return e.respondWith(page(e));
  if (isPack(r.url)) return e.respondWith(pack(r));
  if (SHELL.slice(1).some(s => key(s) === key(r.url))) e.respondWith(caches.match(key(r.url)).then(m => m || fetch(r)));
});
async function pack(r) {
  const c = await caches.open(PCACHE), k = key(r.url), hit = await c.match(k);
  if (hit) return hit;
  const res = await fetch(k, { credentials: 'same-origin' });
  if (res.ok) await c.put(k, res.clone());
  return res;
}
// reçu par « Partager » (share_target du manifeste) : gardé dans un cache à part, sur l'appareil, puis repris par la page (module WEBART)
async function share(r) {
  const to = q => Response.redirect(new URL('./?partage=' + q, self.registration.scope).href, 303);
  try {
    const f = await r.formData(), files = f.getAll('fichiers').filter(x => x && typeof x !== 'string' && x.size);
    const c = await caches.open('rsvp-partage'), base = new URL('__partage__/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '/', self.registration.scope).href;
    for (let i = 0; i < files.length; i++) await c.put(base + 'f' + i, new Response(files[i], { headers: { 'content-type': files[i].type || 'application/octet-stream' } }));
    const s = k => { const v = f.get(k); return typeof v === 'string' ? v : ''; };
    await c.put(base + 'meta', new Response(JSON.stringify({ title: s('titre'), text: s('texte'), url: s('lien'), files: files.map(x => ({ name: x.name || 'Document', type: x.type || '' })) }), { headers: { 'content-type': 'application/json' } }));
    return to('1');
  } catch (e) { return to('erreur'); }
}
async function tell() { for (const cl of await self.clients.matchAll({ type: 'window' })) cl.postMessage({ type: 'rsvp-update' }); }
async function page(e) {
  const k = key(e.request.url), c = await caches.open(CACHE), hit = await c.match(k);
  const net = fetch(k, { cache: 'no-cache', credentials: 'same-origin' }).then(async res0 => {
    const res = plain(res0);
    if (isPage(res)) {
      const s1 = sig(res), s0 = hit ? sig(hit) : '';
      if (!hit || s1 !== s0 || s1 === '||') {
        await c.put(k, res.clone());
        if (hit && s1 !== s0 && s1 !== '||') await tell();
      }
    }
    return res;
  });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  try { return await net; }
  catch (err) {
    return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hyper-RSVP</title>'
      + '<p style="font:16px/1.5 system-ui,sans-serif;padding:2em;color:#eee;background:#000">Hors ligne, et Hyper-RSVP n\'est pas encore gardé sur cet appareil : ouvre-le une première fois avec du réseau.</p>',
      { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
}
