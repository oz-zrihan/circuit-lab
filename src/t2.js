const fs=require('fs');const sim=require('./eng.js')();
eval(fs.readFileSync('defs.js','utf8').replace(/^const /gm,'var ')+fs.readFileSync('tpl.js','utf8').replace(/^const /gm,'var '));
const only=process.argv[2];
for(const t of TPL){if(only&&t.id!=only)continue;const ck=t.f(),N=nets(ck),nl=netlist(ck,N);const t0=Date.now(),r=sim(nl);
 console.log('==',t.id,'n',N.n,'open',N.open.join(';'),N.noG?'NOGND':'',r.err||'',Date.now()-t0+'ms','steps',r.steps,'fail',r.fails,r.warn||'');if(r.err)continue;
 const a=Math.max(ck.set.tstop*.8,0);
 for(const p of ck.probes){const q=N.cn[p.c];let fn;if(p.k=='v')fn=i=>q[p.pin]?r.d[i*r.M+q[p.pin]-1]:0;else if(p.k=='u')fn=i=>(q[0]?r.d[i*r.M+q[0]-1]:0)-(q[1]?r.d[i*r.M+q[1]-1]:0);else{const j=r.sigs.findIndex(s=>s.c==ck.comps.find(c=>c.id==p.c).name&&s.k==p.k);fn=i=>r.d[i*r.M+j]}
  let s=0,w=0,mi=1e9,mx=-1e9,gx=-1e9,ga=1e9;for(let i=1;i<r.t.length;i++){gx=Math.max(gx,fn(i));ga=Math.min(ga,fn(i));if(r.t[i]<a)continue;const h=r.t[i]-r.t[i-1];s+=fn(i)*h;w+=h;mi=Math.min(mi,fn(i));mx=Math.max(mx,fn(i))}
  console.log('  ',p.n.padEnd(16),'avg',(s/w).toPrecision(4),'min',mi.toPrecision(4),'max',mx.toPrecision(4),' | whole',ga.toPrecision(4),gx.toPrecision(4))}}
