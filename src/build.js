const fs=require('fs');let h=fs.readFileSync('app.html','utf8');const r=f=>fs.readFileSync(f,'utf8').replace(/\nif\(typeof module[^\n]*/,'').trim();
for(const[k,f]of[['ENGINE','eng.js'],['DEFS','defs.js'],['TPL','tpl.js']])h=h.replace('/*'+k+'*/',()=>r(f));fs.writeFileSync('index.html',h);console.log(h.length)
