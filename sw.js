/* Salva il gioco sul dispositivo. Il numero arriva da versione.js. */
importScripts('versione.js');
const V='quizzone-'+self.VERSIONE.n;
const F=['./','index.html','stile.css','gioco.js','domande.js','versione.js','media.js','memi.js','canzoni.js','basi.js','melodie.js','battute.js','peerjs.min.js','qrcode.js','lilita.woff2','manifest.webmanifest','icona-192.png','icona-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin||e.request.headers.has('range')||e.request.url.includes('/voci/'))return; // le voci vanno chieste direttamente: Safari non accetta audio passato di qui
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(V).then(k=>k.put(e.request,c)))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true})));
});
