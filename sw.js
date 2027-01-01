// Offline cache. The version changes with every build.
const V='circuit-lab-8f2fd43379',FILES=["./","index.html","manifest.webmanifest","icon-180.png","icon-512.png","fonts/heebo-hebrew-400-normal.woff2","fonts/heebo-hebrew-500-normal.woff2","fonts/heebo-hebrew-700-normal.woff2","fonts/heebo-latin-400-normal.woff2","fonts/heebo-latin-500-normal.woff2","fonts/heebo-latin-700-normal.woff2","fonts/ibm-plex-mono-latin-400-normal.woff2","fonts/ibm-plex-mono-latin-500-normal.woff2"];
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('circuit-lab-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(V).then(c=>c.match(e.request.mode==='navigate'?'index.html':e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))});
