// node pwa.js <outdir> : builds the offline web app
const fs=require('fs'),path=require('path'),out=process.argv[2];fs.mkdirSync(out+'/fonts',{recursive:true});
const fonts=fs.readdirSync('pwa-src').filter(f=>f.endsWith('.woff2'));for(const f of fs.readdirSync('pwa-src'))fs.copyFileSync('pwa-src/'+f,out+(/\.png$/.test(f)?'/':'/fonts/')+f);
const css=fonts.map(f=>{const[,fam,sub,w]=f.match(/^(heebo|ibm-plex-mono)-(hebrew|latin)-(\d+)/);return`@font-face{font-family:"${fam=='heebo'?'Heebo':'IBM Plex Mono'}";font-weight:${w};font-display:swap;src:url(fonts/${f}) format("woff2");unicode-range:${sub=='hebrew'?'U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F':'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2212,U+2215'}}`}).join('\n');
let h=fs.readFileSync('index.html','utf8');const link=/<link rel="stylesheet" href="https:\/\/fonts[^>]*>/;if(!link.test(h))throw 1;
h=h.replace(link,()=>`<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" href="icon-512.png"><meta name="theme-color" content="#101820"><meta name="apple-mobile-web-app-status-bar-style" content="black"><style>${css}</style>`);
fs.writeFileSync(out+'/index.html',h);
fs.writeFileSync(out+'/manifest.webmanifest',JSON.stringify({name:'סימולטור מעגלי הספק',short_name:'סימולטור',lang:'he',dir:'rtl',start_url:'./',scope:'./',display:'standalone',background_color:'#101820',theme_color:'#101820',icons:[{src:'icon-180.png',sizes:'180x180',type:'image/png'},{src:'icon-512.png',sizes:'512x512',type:'image/png'}]},null,1));
const files=['./','index.html','manifest.webmanifest','icon-180.png','icon-512.png',...fonts.map(f=>'fonts/'+f)];
const v=require('crypto').createHash('sha256').update(h).digest('hex').slice(0,10);
fs.writeFileSync(out+'/sw.js',`// Offline cache. The version changes with every build.
const V='circuit-lab-${v}',FILES=${JSON.stringify(files)};
addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('circuit-lab-')&&x!==V).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(caches.open(V).then(c=>c.match(e.request.mode==='navigate'?'index.html':e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)))});
`);
fs.writeFileSync(out+'/.nojekyll','');console.log('v',v,files.length)
