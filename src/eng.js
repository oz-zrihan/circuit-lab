function engine(){
/* מנוע זמן: ניתוח צמתים (MNA), אינטגרציה SDIRK2 (יציבה-L, סדר 2), ניוטון לרכיבים לא ליניאריים.
   net = {n, comps:[{t,name,n:[...],p:{}}], set:{tstop,tstart,fsw,dead,res}}  ; צומת 0 = הארקה */
const G=1-Math.SQRT1_2, GOFF=1e-10;
const sp=(u,w)=>{const x=u/w;return x>35?u:x<-35?w*Math.exp(x<-700?-700:x):w*Math.log1p(Math.exp(x))};
const sg=(u,w)=>{const x=u/w;return x>35?1:x<-35?Math.exp(x<-700?-700:x):1/(1+Math.exp(-x))};

const XW={X:1,CT:1,Y:1,XP:1,CM:1};
function simulate(net,onProg){                    // שני מעברים כשיש חימום: הראשון מוצא טמפרטורה, השני מחשב איתה
  const S=net.set,hot=S.heat&&net.comps.some(c=>c.p.rth>0&&c.p.tc);
  let r=pass(net,onProg&&(p=>onProg(hot?p/2:p)),{});
  if(hot&&!r.err)r=pass(net,onProg&&(p=>onProg(.5+p/2)),r.temp);
  return r}
function pass(net,onProg,T0){
  const S=net.set,T=1/S.fsw,tstop=S.tstop,C=net.comps,np0=net.n-1,warn=[],Ta=S.ta===undefined?25:+S.ta;
  const need=c=>c.p.rg>0&&c.p.ciss>0&&(c.t=='Q'||c.t=='QP'||c.t=='J')?1:0;
  let inext=net.n;const nn=np0+C.reduce((s,c)=>s+need(c),0);let N=nn;const sigs=[];
  const rx=[],nl=[],lin=[],src=[],trs=[],pw=[],ctl=[],sws=[],st=[],post=[],pend=[];
  let fmax=0,fmin=Infinity,fine=Infinity;const fr=f=>{fmax=Math.max(fmax,f);fmin=Math.min(fmin,f)};
  const res=(a,b,r)=>{const k={a,b,g:1/Math.max(r,1e-6)};lin.push(k);return k};
  const cap=(a,b,c,esr,v0,esl)=>{const k={cap:1,a,b,c,c0:c,esr:esr||0,esl:esl||0,x:v0||0,j:0,i:0,v:v0||0};rx.push(k);return k};
  const ind=(a,b,l,r,i0)=>{const k={a,b,l,l0:l,r:r||0,x:i0||0,v:0};rx.push(k);return k};
  const dio=(a,b,ron,vf,w,bv,o)=>{const d=Object.assign({k:'d',a,b,g:1/ron,vf,w:w||.03,bv:bv||0,bw:0,tt:0,x:0,y:0},o);nl.push(d);if(d.tt>0)st.push(d);return d};
  const late=(m,v,td)=>{pend.push({m,v,t:now+td})};let now=0;
  for(const c of C){const p=c.p,n=c.n,hotK=1+(p.tc||0)*((T0[c.name]===undefined?Ta:T0[c.name])-25);let loss=null;
    switch(c.t){
    case'R':{const r=Math.max(p.r,1e-6)*hotK;if(p.esl>0){const m=c.m=ind(n[0],n[1],p.esl,r,0);c.i=()=>m.x;loss=()=>m.x*m.x*r}else{const m=c.m=res(n[0],n[1],r);c.i=()=>m.g*(V(m.a)-V(m.b));loss=()=>m.g*(V(m.a)-V(m.b))**2}break}
    case'C':{const m=c.m=cap(n[0],n[1],Math.max(p.c,1e-15),p.esr,p.v0,p.esl);if(p.drop>0&&p.vmax>0){m.drop=p.drop;m.vr=p.vmax}const k=p.rp>0?res(n[0],n[1],p.rp):null;c.i=()=>m.i+(k?k.g*(V(k.a)-V(k.b)):0);loss=()=>m.i*m.i*m.esr+(k?k.g*(V(k.a)-V(k.b))**2:0);break}
    case'L':{const r=(p.dcr||0)*hotK,m=c.m=ind(n[0],n[1],Math.max(p.l,1e-12),r,p.i0);if(p.isat>0)m.isat=p.isat;const k=p.rp>0?res(n[0],n[1],p.rp):null,q=p.cp>0?cap(n[0],n[1],p.cp,10,0):null;c.i=()=>m.x+(q?q.i:0)+(k?k.g*(V(k.a)-V(k.b)):0);loss=()=>m.x*m.x*r+(k?k.g*(V(k.a)-V(k.b))**2:0);break}
    case'V':case'I':{const m=c.m={a:n[0],b:n[1],g:c.t=='V'?1/Math.max(p.rs||0,1e-3):0,p,cur:c.t=='I'};src.push(m);if(p.mode&&p.mode!='dc')fr(p.f);if(p.mode=='pulse')pw.push(m.pw={per:1/p.f,ph:0,d:p.d,on:false});
      c.i=m.cur?()=>srcV(m,now):()=>-(m.g*(V(m.a)-V(m.b)-srcV(m,now)));if(!m.cur&&p.rs>1e-3)loss=()=>c.i()**2*p.rs;break}
    case'LO':{const m=c.m=res(n[0],n[1],1e6);post.push(()=>{const v=V(n[0])-V(n[1]);m.g=p.mode=='i'?p.i/Math.max(Math.abs(v),p.vmin):p.pw/Math.max(v*v,p.vmin*p.vmin);return false});m.g=1e-6;c.i=()=>m.g*(V(m.a)-V(m.b));loss=()=>m.g*(V(m.a)-V(m.b))**2;break}
    case'D':case'Z':case'LD':{const m=c.m=dio(n[0],n[1],p.ron*hotK,p.vf,0,p.vz||p.vbr,{tt:(p.trr||0)*1.443}),q=p.cj>0?cap(n[0],n[1],p.cj,0,0):null;if(p.trr>0)fine=Math.min(fine,p.trr/8);c.i=()=>iD(m)+(q?q.i:0);loss=()=>iD(m)*(V(m.a)-V(m.b));break}
    case'TV':case'MV':{const w=c.t=='MV'?p.vz*.02:.05,m=c.m=dio(n[0],n[1],p.ron,p.vz,w,p.vz,{bw:w}),q=p.cj>0?cap(n[0],n[1],p.cj,0,0):null;c.i=()=>iD(m)+(q?q.i:0);loss=()=>iD(m)*(V(m.a)-V(m.b));break}
    case'BR':{const d=[[0,2],[1,2],[3,0],[3,1]].map(q=>dio(n[q[0]],n[q[1]],p.ron,p.vf,0,p.vbr));c.i=()=>iD(d[0])+iD(d[1]);loss=()=>d.reduce((s,m)=>s+iD(m)*(V(m.a)-V(m.b)),0);break}
    case'PT':{const k=Math.min(.9999,Math.max(1e-4,p.pos)),a=res(n[0],n[2],p.r*k),b=res(n[2],n[1],p.r*(1-k));c.i=()=>a.g*(V(a.a)-V(a.b));loss=()=>a.g*(V(a.a)-V(a.b))**2+b.g*(V(b.a)-V(b.b))**2;break}
    case'NT':{const m=c.m=res(n[0],n[1],p.r);m.T=Ta;const f=()=>{m.g=1/Math.max(1e-4,p.r*Math.exp(p.b*(1/(m.T+273.15)-1/298.15)))};f();c.i=()=>m.g*(V(m.a)-V(m.b));loss=()=>m.g*(V(m.a)-V(m.b))**2;c.T=()=>m.T;post.push(h=>{const P=loss();m.T+=h*(P-(m.T-Ta)/p.rth)/p.cth;m.T=Math.min(m.T,400);f();return false});break}
    case'FU':{const m=c.m=res(n[0],n[1],p.r);m.e=0;c.i=()=>m.g*(V(m.a)-V(m.b));loss=()=>m.g*(V(m.a)-V(m.b))**2;post.push((h,t)=>{if(m.open)return false;const i=c.i();m.e=Math.max(0,m.e+(i*i-1.5*p.inom*p.inom)*h);if(m.e>p.i2t){m.open=1;m.g=GOFF;warn.push(c.name+': הנתיך נשרף אחרי '+(t*1e3).toPrecision(3)+' ms.');return true}return false});break}
    case'H':case'TR':case'SG':{const bi=c.t!='H',sg=c.t=='SG',m=c.m=dio(n[0],n[1],p.ron,p.vf,.03,bi?p.vf:p.vbr,{bw:bi?.03:0,off:true}),gd=sg?null:dio(n[2],n[1],20,.7,0,bi?.7:0,{bw:bi?.03:0});m.t0=0;
      c.i=()=>iD(m);loss=()=>iD(m)*(V(m.a)-V(m.b));post.push((h,t)=>{const v=V(m.a)-V(m.b),i=iD(m),trig=sg?Math.abs(v)>p.vbr:Math.abs(iD(gd))>p.igt&&(bi?Math.abs(v)>1:v>1);
        if(m.off&&trig){m.off=false;m.t0=t;return true}if(!m.off&&t-m.t0>(sg?2e-7:0)&&Math.abs(i)<p.ih&&(sg||Math.abs(iD(gd))<p.igt)){m.off=true;return true}return false});break}
    case'Q':case'QP':case'J':{const P=c.t=='QP',J=c.t=='J',hi=P?n[2]:n[0],lo=P?n[0]:n[2],gs=n[2],gon=1/(p.ron*hotK),vdr=p.vdr>0?p.vdr:12,det=need(c);
      const m=c.m={name:c.name,p,on:false};let ch;
      const pinD=p.drive=='pin',gi=det?inext++:n[1];
      if(!pinD){if(p.drive=='pwm'){fr(S.fsw);pw.push(m.pw={per:T,ph:(((p.ph||0)/360)%1+1)%1,d:p.d,on:false})}else fr(S.fsw);sws.push(m)}
      if(det){const rg=p.rg,ci=Math.max(1e-13,p.ciss-(p.crss||0));cap(gi,gs,ci,.1,0);if(p.crss>0)cap(gi,n[0],p.crss,.1,0);
        fine=Math.min(fine,Math.max(5e-10,rg*p.ciss/6));
        if(pinD)res(n[1],gi,rg);else{const g={a:gi,b:gs,g:1/rg,p:{},val:()=>m.on?(P?-vdr:vdr):0};src.push(g)}}
      if(det||pinD||J)ch={k:'q',a:hi,b:lo,p:P?gs:gi,q:P?gi:gs,cv:!det&&!pinD?()=>m.on?vdr:0:null,gon,gm:p.gfs>0?p.gfs:Math.max(50,gon),vth:p.vth,v0:J?p.v0:0},nl.push(ch);else m.lin={a:hi,b:lo,gon};
      const bd=(!J||p.fwd!==false)?dio(lo,hi,Math.max(p.ron,.02),p.vsd||.8,0,p.vbr,{tt:(p.trr||0)*1.443}):dio(lo,hi,.05,1e5,0,p.vbr),co=p.coss>0?cap(hi,lo,p.coss,0,0):null;if(p.trr>0)fine=Math.min(fine,p.trr/8);
      const ich=()=>ch?qE(ch)[0]:(m.on?gon:GOFF)*(V(hi)-V(lo));c.i=()=>(P?-1:1)*(ich()-iD(bd)+(co?co.i:0));loss=()=>(ich()-iD(bd))*(V(hi)-V(lo));break}
    case'N':case'NP':{const P=c.t=='NP',m=c.m=P?{k:'n',b:n[2],e2:n[1],c:n[2],e:n[0]}:{k:'n',b:n[1],e2:n[2],c:n[0],e:n[2]};Object.assign(m,{beta:p.beta,g:20,vf:.65,w:.03,tau:0});nl.push(m);if(p.cbc>0)cap(n[1],n[0],p.cbc,1,0);if(p.cbe>0)cap(n[1],n[2],p.cbe,1,0);c.i=()=>(P?-1:1)*nE(m).ic;loss=()=>{const q=nE(m);return q.ic*q.v+q.ib*q.vb};break}
    case'O':{const m=c.m={k:'n',b:n[0],e2:n[1],c:n[2],e:n[3],beta:p.ctr/100,g:.1,vf:p.vf||1.05,w:.04,tau:(p.ton||0)/2.2,x:0,y:0};nl.push(m);if(m.tau>0)st.push(m);c.i=()=>nE(m).ic;c.i2=()=>nE(m).ib;loss=()=>{const q=nE(m);return q.ic*q.v+q.ib*q.vb};break}
    case'T':{const m=c.m={k:'t',kn:n[0],r:n[1],a:n[2],vr:p.vref,gm:2};nl.push(m);c.i=()=>m.gm*sp(V(m.r)-V(m.a)-m.vr,.004)*sg(V(m.kn)-V(m.a)-2,.08);loss=()=>c.i()*(V(m.kn)-V(m.a));break}
    case'S':{const m=c.m={a:n[0],b:n[1],gon:1/p.ron,on:p.t1<=0,t1:p.t1,t2:p.t2,sw:1};m.lin=m;sws.push(m);c.i=()=>(m.on?m.gon:GOFF)*(V(m.a)-V(m.b));loss=()=>c.i()*(V(m.a)-V(m.b));break}
    case'A':{const m=c.m={k:'a',p:n[1],m:n[0],o:n[2],hi:p.hi,lo:p.lo,w:2*Math.PI*p.gbw,sr:p.sr||0,vos:p.vos||0,g:1/(p.ro>0?p.ro:50),x:0,y:0};st.push(m);nl.push(m);c.i=()=>m.g*(m.y-V(m.o));break}
    case'CP':case'DR':{const d=c.t=='DR',m=c.m={a:d?n[2]:n[2],b:d?n[3]:0,g:1/Math.max(.1,p.ro||50),p:{},st:false};m.val=()=>m.st?p.hi:p.lo;src.push(m);let want=false;
      post.push(()=>{const v=d?V(n[0])-V(n[1])-p.vth:V(n[1])-V(n[0])+(p.vos||0),w=want?v>-(p.hys||0)/2:v>(p.hys||0)/2;if(w!=want){want=w;late(m,w,Math.max(1e-10,p.td||0));return true}return false});c.i=()=>-(m.g*(V(m.a)-V(m.b)-m.val()));break}
    case'X':case'CT':case'Y':case'XP':case'CM':{const r=p.n2/p.n1,w=c.t=='CM'?[[n[0],n[1],1],[n[2],n[3],1]]:c.t=='Y'?[[n[0],n[1],1],[n[2],n[3],r],[n[3],n[4],r]]:c.t=='XP'?[[n[0],n[1],1],[n[1],n[2],1],[n[3],n[4],r],[n[4],n[5],r]]:[[n[0],n[1],1],[n[2],n[3],r]];
      const k=Math.sqrt(Math.max(0,1-Math.min(.9,Math.max(p.lk/p.lm,2e-6))));if(p.inv)for(let j=1;j<w.length;j++)w[j][2]*=-1;
      const np=c.t=='XP'?2:1,m=c.m={w:w.map((q,j)=>({a:q[0],b:q[1],n:q[2],r:(j<np||c.t=='CM'?(p.rw||1e-4):(p.rw2>0?p.rw2:(p.rw||1e-4)*q[2]*q[2]))*hotK})),k,lm:p.lm,isat:p.isat||0,s:1,br:N,x:w.map(_=>0),x0:w.map(_=>0),base:w.map(_=>0),kk:[]};N+=w.length;trs.push(m);
      const rc=p.rc>0?res(w[0][0],w[0][1],p.rc):null;if(p.cw>0)cap(n[0],w[np][0],p.cw,5,0);if(p.cp>0)cap(w[0][0],w[0][1],p.cp,5,0);
      c.wi=w.map((q,j)=>j<np||c.t=='CM'?()=>m.x[j]:c.t!='XP'&&j==1||c.t=='XP'&&j==2?()=>-m.x[j]:()=>m.x[j]);c.im=()=>m.x.reduce((s,i,j)=>s+i*m.w[j].n,0);loss=()=>m.x.reduce((s,i,j)=>s+i*i*m.w[j].r,0)+(rc?rc.g*(V(rc.a)-V(rc.b))**2:0);break}
    case'K':{fr(S.fsw);const m=c.m={fb:n[0],com:n[1],g:n[2],s:n[3],p,I:p.d0*1,d:p.d0*1,on:false,pw:{per:T,ph:0,d:0,on:false,ctl:1}};m.pw.c=m;pw.push(m.pw);ctl.push(m);c.i=()=>m.d;break}
    }
    c.loss=loss}
  // איים צפים: קשר יחיד לייחוס, לא זורם בו זרם
  const pa=[...Array(net.n).keys()],f=x=>{while(pa[x]!=x)x=pa[x]=pa[pa[x]];return x},u=(a,b)=>pa[f(a)]=f(b);
  const GR={O:[[0,1],[2,3]],K:[[0,1],[2,3]],DR:[[0,1],[2,3]],X:[[0,1],[2,3]],CT:[[0,1],[2,3]],CM:[[0,1],[2,3]],Y:[[0,1],[2,3,4]],XP:[[0,1,2],[3,4,5]]};
  for(const c of C){const n=c.n;if(c.t=='A'||c.t=='CP')u(n[2],0);else if('Q QP J'.split(' ').includes(c.t)){u(n[0],n[2]);if(c.p.drive=='pin')u(n[1],n[2])}
    else for(const g of GR[c.t]||[n.map((_,i)=>i)])for(let j=1;j<g.length;j++)u(n[g[0]],n[g[j]]);
    if(XW[c.t]&&c.p.cw>0)u(c.m.w[0].a,c.m.w[c.t=='XP'?2:1].a)}
  const ties=[];for(let i=1;i<net.n;i++)if(f(i)!=f(0)){ties.push(i);u(i,0)}
  const byName={};for(const c of C)if('Q QP J'.split(' ').includes(c.t))byName[c.name]=c.m;
  for(const c of C)if(byName[c.name]==c.m&&c.m&&c.p.drive=='comp'){const r=byName[c.p.of];if(!r||!r.pw||r.p.drive!='pwm'){warn.push(c.name+': אין טרנזיסטור להשלמה, נשאר כבוי');continue}
    const dt=S.dead/T;pw.push(c.m.pw={per:T,ph:(r.pw.ph+r.pw.d+dt)%1,d:Math.max(0,1-r.pw.d-2*dt),on:false})}
  let hmax=tstop/1000;if(fmax)hmax=Math.min(hmax,1/fmax/S.res);
  const det=fine<Infinity,hev=Math.min(hmax/25,det?fine:Infinity),grow=det?1.18:1.6;
  const A=new Float64Array(N*N),b=new Float64Array(N),x=new Float64Array(N),xs=new Float64Array(N);
  const V=i=>i?x[i-1]:0;
  const g2=(a,c,g)=>{if(a){A[(a-1)*N+a-1]+=g;if(c){A[(a-1)*N+c-1]-=g;A[(c-1)*N+a-1]-=g}}if(c)A[(c-1)*N+c-1]+=g};
  const i2=(a,c,i)=>{if(a)b[a-1]-=i;if(c)b[c-1]+=i};         // זרם i יוצא מ-a ונכנס ל-c
  const gm=(a,c,p,q,g)=>{if(a){if(p)A[(a-1)*N+p-1]+=g;if(q)A[(a-1)*N+q-1]-=g}if(c){if(p)A[(c-1)*N+p-1]-=g;if(q)A[(c-1)*N+q-1]+=g}};
  let hc=1;
  function lu(){for(let k=0;k<N;k++){let m=k,mv=Math.abs(A[k*N+k]);for(let r=k+1;r<N;r++){const v=Math.abs(A[r*N+k]);if(v>mv*1.0001){mv=v;m=r}}
      if(!(mv>1e-18))return false;
      if(m!=k){for(let c=k;c<N;c++){const q=A[k*N+c];A[k*N+c]=A[m*N+c];A[m*N+c]=q}const q=b[k];b[k]=b[m];b[m]=q}
      const d=1/A[k*N+k];for(let r=k+1;r<N;r++){let l=A[r*N+k];if(l!==0){l*=d;for(let c=k+1;c<N;c++){const q=A[k*N+c];if(q!==0)A[r*N+c]-=l*q}b[r]-=l*b[k]}}}
    for(let r=N-1;r>=0;r--){let s=b[r];for(let c=r+1;c<N;c++){const q=A[r*N+c];if(q!==0)s-=q*x[c]}x[r]=s/A[r*N+r]}return true}
  function srcV(m,t){if(m.val)return m.val();const p=m.p;if(p.mode=='sin')return(p.off||0)+p.v*Math.sin(2*Math.PI*p.f*t+(p.ph||0)*Math.PI/180);if(p.mode=='pulse')return m.pw.on?p.v:p.lo||0;if(p.mode=='tri'){const q=(t*p.f)%1;return(p.lo||0)+(p.v-(p.lo||0))*(q<p.d?q/Math.max(p.d,1e-6):(1-q)/Math.max(1-p.d,1e-6))}return p.v}
  // דיודה: הולכה, פריצה, ומטען אגור Q = tt·i (התאוששות)
  const idf=(d,v)=>d.g*sp(v-d.vf,d.w),gdf=(d,v)=>d.g*sg(v-d.vf,d.w);
  function dEval(d,v,hg){if(d.off)return[GOFF*v,GOFF];let i=idf(d,v),g=gdf(d,v);if(d.tt>0){const q=1+d.tt/hg;i=i*q-d.base/hg;g*=q}i+=GOFF*v;g+=GOFF;
    if(d.bv>0){const w=d.bw||d.w*3;i-=d.g*sp(-v-d.bv,w);g+=d.g*sg(-v-d.bv,w)}return[i,g]}
  function iD(d){return dEval(d,V(d.a)-V(d.b),hc)[0]}
  const sat=v=>v>0?Math.tanh(v/.15):0,dsat=v=>{if(v<=0)return 0;const t=Math.tanh(v/.15);return(1-t*t)/.15};
  // ערוץ MOSFET/IGBT: ליניארי עד gon·v, מוגבל בזרם הרוויה gm·(vgs-vth)
  function qE(d){const vc=d.cv?d.cv():V(d.p)-V(d.q),v=V(d.a)-V(d.b),u=d.gm*sp(vc-d.vth,.1),du=d.gm*sg(vc-d.vth,.1);if(u<1e-9)return[GOFF*v,GOFF,0,vc,v];
    let e=v,de=1;if(d.v0>0){e=sp(v-d.v0,.05);de=sg(v-d.v0,.05)}const z=d.gon*e/u,t=Math.tanh(z),s=1-t*t;return[u*t+GOFF*v,d.gon*s*de+GOFF,d.cv?0:(t-z*s)*du,vc,v]}
  function nE(d){const vb=V(d.b)-V(d.e2),v=V(d.c)-V(d.e),ib=idf(d,vb),gb=gdf(d,vb)+1e-9;let y=ib,ky=1;if(d.tau>0){const r=hc/d.tau;y=(d.base+r*ib)/(1+r);ky=r/(1+r)}const s=sat(v);return{vb,v,ib,gb,y,ic:d.beta*y*s,go:d.beta*y*dsat(v)+1e-9,tm:d.beta*ky*gb*s}}
  const aE=(d,hg)=>{let r=d.w*(V(d.p)-V(d.m)+d.vos),c=0;if(d.sr>0&&Math.abs(r)>d.sr){r=Math.sign(r)*d.sr;c=3}let u=d.base+hg*r;if(u>d.hi){u=d.hi;c=1}else if(u<d.lo){u=d.lo;c=2}return[u,c]};
  function stampNL(hg){for(const d of nl){
      if(d.k=='d'){const v=V(d.a)-V(d.b),[i,g]=dEval(d,v,hg);d.li=i;d.lg=g;d.lv=v;g2(d.a,d.b,g);i2(d.a,d.b,i-g*v)}
      else if(d.k=='q'){const l=d.lp=qE(d);g2(d.a,d.b,l[1]);if(!d.cv)gm(d.a,d.b,d.p,d.q,l[2]);i2(d.a,d.b,l[0]-l[1]*l[4]-l[2]*l[3])}
      else if(d.k=='n'){const l=d.lp=nE(d);g2(d.b,d.e2,l.gb);i2(d.b,d.e2,l.ib-l.gb*l.vb);g2(d.c,d.e,l.go);gm(d.c,d.e,d.b,d.e2,l.tm);i2(d.c,d.e,l.ic-l.go*l.v-l.tm*l.vb)}
      else if(d.k=='t'){const vr=V(d.r)-V(d.a),v=V(d.kn)-V(d.a),y=d.gm*sp(vr-d.vr,.004),gy=d.gm*sg(vr-d.vr,.004),s=sg(v-2,.08),i=y*s,go=y*s*(1-s)/.08+1e-7,tm=gy*s;
        d.lp=[vr,v,i,go,tm];g2(d.kn,d.a,go);gm(d.kn,d.a,d.r,d.a,tm);i2(d.kn,d.a,i-go*v-tm*vr);g2(d.r,d.a,1e-8)}
      else if(d.k=='a'){const[y,c]=aE(d,hg),tm=c?0:hg*d.w;d.c=c;d.ly=y;g2(d.o,0,d.g);const r=d.o;if(r){b[r-1]+=d.g*(y-tm*(V(d.p)-V(d.m)));if(d.p)A[(r-1)*N+d.p-1]-=d.g*tm;if(d.m)A[(r-1)*N+d.m-1]+=d.g*tm}}
    }}
  function okNL(hg){for(const d of nl){let a,p;
      if(d.k=='d'){const v=V(d.a)-V(d.b);a=dEval(d,v,hg)[0];p=d.li+d.lg*(v-d.lv)}
      else if(d.k=='q'){const l=d.lp,q=qE(d);a=q[0];p=l[0]+l[1]*(q[4]-l[4])+l[2]*(q[3]-l[3])}
      else if(d.k=='n'){const q=nE(d),l=d.lp,z=l.ib+l.gb*(q.vb-l.vb);if(Math.abs(q.ib-z)>1e-7+1e-3*Math.abs(q.ib))return false;a=q.ic;p=l.ic+l.go*(q.v-l.v)+l.tm*(q.vb-l.vb)}
      else if(d.k=='t'){const vr=V(d.r)-V(d.a),v=V(d.kn)-V(d.a),l=d.lp;a=d.gm*sp(vr-d.vr,.004)*sg(v-2,.08);p=l[2]+l[3]*(v-l[1])+l[4]*(vr-l[0])}
      else{const[y,c]=aE(d,hg);if(c!=d.c)return false;a=p=0}
      if(!(Math.abs(a-p)<=1e-6+1e-3*Math.abs(a)))return false}return true}
  function stage(t,hg){hc=hg;now=t;let it=0,lim=1,lv=1,vs=1;const mxit=t<hmax/20?300:140;
    for(;it<mxit;it++){A.fill(0);b.fill(0);
      for(const r of ties)A[(r-1)*N+r-1]+=1;
      for(let i=0;i<nn;i++)A[i*N+i]+=1e-12;
      for(const m of lin)g2(m.a,m.b,m.g);
      for(const m of sws)if(m.lin)g2(m.lin.a,m.lin.b,m.on?m.lin.gon:GOFF);
      for(const m of src){const v=srcV(m,t);if(m.cur)i2(m.b,m.a,v);else{g2(m.a,m.b,m.g);i2(m.a,m.b,-m.g*v)}}
      for(const m of ctl){g2(m.g,m.s,.2);i2(m.g,m.s,-.2*(m.on?12:0))}
      for(const m of rx)if(m.cap){const ze=m.esl/hg,g=1/(m.esr+hg/m.c+ze);m.g=g;g2(m.a,m.b,g);i2(m.a,m.b,-g*(m.base-ze*m.jb))}
        else{const a=hg/m.l,g=a/(1+a*m.r);m.g=g;g2(m.a,m.b,g);i2(m.a,m.b,m.base/(1+a*m.r))}
      for(const m of trs){const q=m.w.length;for(let j=0;j<q;j++){const r=m.br+j,w=m.w[j];
          if(w.a){A[r*N+w.a-1]+=1;A[(w.a-1)*N+r]+=1}if(w.b){A[r*N+w.b-1]-=1;A[(w.b-1)*N+r]-=1}
          A[r*N+r]-=w.r;
          for(let l=0;l<q;l++){const M=m.lm*w.n*m.w[l].n*(m.k*m.s+(l==j?1-m.k:0));A[r*N+m.br+l]-=M/hg;b[r]-=M/hg*m.base[l]}}}
      stampNL(hg);
      if(lim<1)xs.set(x);
      if(!lu())return false;
      if(lim<1){let mx=0;for(let i=0;i<nn;i++)mx=Math.max(mx,Math.abs(x[i]-xs[i]));if(mx>lv){const s=lv/mx;for(let i=0;i<N;i++)x[i]=xs[i]+s*(x[i]-xs[i])}else lim=1}
      for(let i=0;i<N;i++)if(!isFinite(x[i]))return false;
      if(!nl.length)return true;
      if(lim==1&&okNL(hg))return true;
      if(it>=12){if(it==12)for(let i=0;i<nn;i++)vs=Math.max(vs,Math.min(1e5,Math.abs(x[i])));lim=.5;lv=Math.max(.02,vs*.3*.92**(it-12))}}
    return false}
  function pull(hg){for(const m of rx){const v=V(m.a)-V(m.b);if(m.cap){const ze=m.esl/hg;m.i=m.g*(v-m.base+ze*m.jb);m.x=m.base+hg*m.i/m.c;m.v=v;m.k=m.i/m.c;if(m.esl){m.kj=(m.i-m.jb)/hg;m.j=m.i}}else{const a=hg/m.l;m.x=(m.base+a*v)/(1+a*m.r);m.v=v;m.k=(v-m.r*m.x)/m.l}}
    for(const m of trs)for(let j=0;j<m.w.length;j++){const i=x[m.br+j];m.kk[j]=(i-m.base[j])/hg;m.x[j]=i}
    for(const m of st){m.y=m.k=='d'?m.tt*idf(m,V(m.a)-V(m.b)):m.k=='n'?nE(m).y:aE(m,hg)[0]}
    for(const m of st){m.x=m.y;m.kq=(m.y-m.base)/hg}}
  const keep=new Float64Array(N),lossC=C.filter(c=>c.loss),pl=new Float64Array(lossC.length),ps=new Float64Array(lossC.length);
  const per=fmin<Infinity?1/fmin:0,lw=per?Math.min(tstop,Math.ceil(.2*tstop/per-1e-6)*per):tstop*.2,tl=tstop-lw;
  function step(t,h){const hg=G*h;keep.set(x);
    for(const m of rx){m.x0=m.x;m.base=m.x;if(m.cap){m.j0=m.j;m.jb=m.j;if(m.drop){const q=Math.min(1,Math.abs(m.x)/m.vr);m.c=m.c0*(1-m.drop*q*(2-q))}}else if(m.isat){const q=(m.x/m.isat)**4;m.l=m.l0*(.05+.95/(1+.462*q))}}
    for(const m of trs){for(let j=0;j<m.x.length;j++){m.x0[j]=m.x[j];m.base[j]=m.x[j]}if(m.isat){let i=0;for(let j=0;j<m.x.length;j++)i+=m.x[j]*m.w[j].n;m.im=i;m.s=.01+.99/(1+.433*(i/m.isat)**4)}}
    for(const m of st){m.x0=m.x;m.base=m.x}
    let ok=stage(t+hg,hg);
    if(ok){pull(hg);if(t>=tl)for(let i=0;i<pl.length;i++)ps[i]=lossC[i].loss()*(1-G);
      const c=h*(1-G);for(const m of rx){m.base=m.x0+c*m.k;if(m.cap&&m.esl)m.jb=m.j0+c*m.kj}for(const m of trs)for(let j=0;j<m.x.length;j++)m.base[j]=m.x0[j]+c*m.kk[j];for(const m of st)m.base=m.x0+c*m.kq;
      ok=stage(t+h,hg);if(ok){pull(hg);if(t>=tl){for(let i=0;i<pl.length;i++)pl[i]+=h*(ps[i]+G*lossC[i].loss());tw+=h}}}
    if(!ok){x.set(keep);for(const m of rx){m.x=m.x0;if(m.cap)m.j=m.j0}for(const m of trs)for(let j=0;j<m.x.length;j++)m.x[j]=m.x0[j];for(const m of st)m.x=m.x0}
    return ok}
  let tw=0;
  // הקלטה
  for(let i=1;i<net.n;i++)sigs.push({k:'v',n:i});
  const iof=[];
  for(const c of C){if(c.i){iof.push(c.i);sigs.push({k:'i',c:c.name})}if(c.i2){iof.push(c.i2);sigs.push({k:'i2',c:c.name})}if(c.wi)c.wi.forEach((q,j)=>{iof.push(q);sigs.push({k:j?'i'+(j+1):'i',c:c.name})});if(c.im){iof.push(c.im);sigs.push({k:'im',c:c.name})}}
  const M=sigs.length,nt=np0;let capN=4096,tt=new Float64Array(capN),dat=new Float32Array(capN*M),np=0;
  const maxP=Math.max(2000,Math.floor(14e6/Math.max(1,M)));let stride=1,cnt=0;
  const est=(tstop-(S.tstart||0))/hmax*(fmax?1.3:1);if(est>maxP)stride=Math.ceil(est/maxP);
  function rec(t,force){if(t<(S.tstart||0)-1e-15)return;if(!force&&cnt++%stride)return;if(np>=maxP*1.5)return;
    if(np==capN){capN*=2;const a=new Float64Array(capN);a.set(tt);tt=a;const d=new Float32Array(capN*M);d.set(dat);dat=d}
    tt[np]=t;let o=np*M;for(let i=0;i<nt;i++)dat[o++]=x[i];for(const q of iof)dat[o++]=q();np++}
  // אירועי מיתוג
  const edge=(q,t)=>{const c=t/q.per-q.ph,k=Math.floor(c+1e-9),fr=c-k,e=1e-7;
      if(q.d>=1-1e-9){q.on=true;q.next=Infinity;return}if(q.d<=1e-9){q.on=false;q.next=Infinity;return}
      if(fr<q.d-e){q.on=true;q.next=(k+q.ph+q.d)*q.per}else{q.on=false;q.next=(k+1+q.ph)*q.per}};
  const edgeC=(q,t)=>{const c=t/q.per,k=Math.floor(c+1e-7),m=q.c,p=m.p;
      if(k!==q.kk){q.kk=k;const ref=p.vref*Math.min(1,p.ss>0?t/p.ss:1),e=ref-(V(m.fb)-V(m.com));
        m.I=Math.min(p.dmax,Math.max(0,m.I+p.ki*e*q.per));const de=q.e0===undefined?0:(e-q.e0)/q.per;q.e0=e;m.d=Math.min(p.dmax,Math.max(0,m.I+p.kp*e+(p.kd||0)*de));if(t==0)m.d=Math.min(p.dmax,p.d0)}
      if(c-k<m.d-1e-7){m.on=true;q.next=(k+m.d)*q.per}else{m.on=false;q.next=(k+1)*q.per}};
  const eps=hmax*1e-5;
  function events(t){let nx=Infinity,ch=false;
    for(const q of pw){if(q.next===undefined||q.next<=t+eps){const o=q.on,oc=q.c&&q.c.on;q.ctl?edgeC(q,t+eps*.5):edge(q,t+eps*.5);if(o!=q.on||(q.c&&oc!=q.c.on))ch=true}nx=Math.min(nx,q.next)}
    for(let i=pend.length-1;i>=0;i--){const q=pend[i];if(q.t<=t+eps){q.m.st=q.v;pend.splice(i,1);ch=true}else nx=Math.min(nx,q.t)}
    for(const m of sws){if(m.sw){const on=t+eps>=m.t1&&!(m.t2>0&&t+eps>=m.t2);if(on!=m.on){m.on=on;ch=true}for(const e of[m.t1,m.t2])if(e>t+eps)nx=Math.min(nx,e)}
      else m.on=m.pw?m.pw.on:false}
    return[nx,ch]}
  let t=0,h=Math.min(hmax/50,hev),fails=0,steps=0,lp=0,bad=0;
  while(t<tstop*(1-1e-9)){const[nx,ch]=events(t);if(ch)h=Math.min(h,hev);
    let hh=Math.min(h,tstop-t),hit=false;if(nx-t<=hh*1.0001){hh=nx-t;hit=true}else if(nx-t<hh*1.5)hh=(nx-t)/2;
    if(hh<=0)hh=eps;
    if(!step(t,hh)){fails++;h=hh/5;if(h<hmax*1e-7){if(bad++>20)return{err:'החישוב לא התכנס ב-t='+(t*1e6).toFixed(2)+'µs. בדקו אם יש קצר בין מקורות או רכיב עם ערך קיצוני.'};t+=hh;h=hmax*1e-3}continue}
    t=hit?nx:t+hh;steps++;now=t;rec(t);let pc=false;for(const q of post)if(q(hh,t))pc=true;h=pc?hev:Math.min(hmax,Math.max(hh,h)*grow);if(steps>6e6)return{err:'ההרצה ארוכה מדי. קצרו את הזמן או כבו ערכים לא אידיאליים.'};
    if(onProg&&t/tstop-lp>.02){lp=t/tstop;onProg(lp)}}
  if(bad)warn.push('החישוב התקשה ב-'+bad+' נקודות זמן; התוצאה סביבן משוערת.');
  if(stride>1)warn.push('ההרצה ארוכה, נשמרה כל דגימה '+stride+'.');
  const loss={},temp={};lossC.forEach((c,i)=>{loss[c.name]=pl[i]/(tw||1);temp[c.name]=c.T?c.T():Math.min(999,Ta+(c.p.rth||0)*loss[c.name])});
  return{loss,temp,lw:tw,t:tt.slice(0,np),d:dat.slice(0,np*M),M,sigs,warn,steps,fails}}
return simulate}
if(typeof module!=='undefined')module.exports=engine;
