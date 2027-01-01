const sim=require('./eng.js')();
function avg(r,fn,a){let s=0,w=0,mi=1e99,mx=-1e99,sq=0;for(let i=1;i<r.t.length;i++){if(r.t[i]<a)continue;const h=r.t[i]-r.t[i-1],v=(fn(i)+fn(i-1))/2;s+=v*h;sq+=v*v*h;w+=h;mi=Math.min(mi,fn(i));mx=Math.max(mx,fn(i))}return{avg:s/w,rms:Math.sqrt(sq/w),pp:mx-mi,mx,mi}}
const sigI=(r,c,k='i')=>{const j=r.sigs.findIndex(s=>s.c==c&&s.k==k);return i=>r.d[i*r.M+j]},sigV=(r,n)=>i=>n?r.d[i*r.M+n-1]:0;
const base={fsw:1e5,dead:1e-7,res:100,tstart:0};
const Q=(name,n,p)=>({t:'Q',name,n,p:Object.assign({ron:.01,vth:3,vbr:600,coss:0,drive:'pwm',d:.5,ph:0},p)});
const D=(name,n,p)=>({t:'D',name,n,p:Object.assign({ron:.01,vf:.5},p)}),R=(name,n,r)=>({t:'R',name,n,p:{r}}),Cc=(name,n,c,v0=0,esr=0)=>({t:'C',name,n,p:{c,v0,esr}}),L=(name,n,l,i0=0)=>({t:'L',name,n,p:{l,i0,dcr:0}}),V=(name,n,p)=>({t:'V',name,n,p:Object.assign({mode:'dc',rs:0},p)});
const run=(n,comps,set)=>{const t0=Date.now(),r=sim({n,comps,set:Object.assign({},base,set)});if(r.err)throw r.err;r.ms=Date.now()-t0;return r};
const chk=(name,got,exp,tol,r)=>{const e=Math.abs(got-exp)/Math.abs(exp);console.log((e<=tol?'ok  ':'FAIL'),name,'got',got.toPrecision(5),'exp',exp.toPrecision(5),(e*100).toFixed(2)+'%',r?r.ms+'ms steps '+r.steps+' fails '+r.fails:'')};
let r;
r=run(3,[V('V',[1,0],{v:10}),R('R',[1,2],1000),Cc('C',[2,0],1e-6)],{fsw:1,tstop:1e-3});chk('RC at tau',sigV(r,2)(r.t.length-1),10*(1-Math.exp(-1)),.002,r);
// LC ringing
r=run(2,[Cc('C',[1,0],1e-6,10),L('L',[1,0],1e-3)],{fsw:1,tstop:2*Math.PI*Math.sqrt(1e-9)*10});chk('LC 10 cycles amp',sigV(r,1)(r.t.length-1),10,.02,r);
// buck CCM
r=run(5,[V("V",[1,0],{v:24}),Q("Q1",[1,4,2],{d:.5}),D('D1',[0,2]),L('L',[2,3],47e-6,2),Cc('C',[3,0],100e-6,11.7),R('RL',[3,0],6)],{tstop:1e-2});
chk('buck Vout',avg(r,sigV(r,3),9e-3).avg,24*.5-.5*.5-.01*2,.005,r);chk('buck dI',avg(r,sigI(r,'L'),9.9e-3).pp,(24-11.73)*.5e-5/47e-6,.02);
// buck DCM: M=2/(1+sqrt(1+4K/D^2)), K=2L/(RT)
r=run(5,[V('V',[1,0],{v:24}),Q('Q1',[1,4,2],{d:.3}),D('D1',[0,2],{vf:.01,ron:1e-3}),L('L',[2,3],10e-6),Cc('C',[3,0],20e-6,14),R('RL',[3,0],50)],{tstop:1e-2});
{const K=2*10e-6/(50*1e-5);chk('buck DCM',avg(r,sigV(r,3),8e-3).avg,24*2/(1+Math.sqrt(1+4*K/.09)),.01,r)}
r=run(5,[V('V',[1,0],{v:12}),L('L',[1,2],47e-6,4),Q('Q1',[2,4,0],{d:.5}),D('D1',[2,3]),Cc('C',[3,0],100e-6,23.5),R('RL',[3,0],12)],{tstop:5e-3});
chk('boost',avg(r,sigV(r,3),4e-3).avg,23.5-.1,.01,r);
// flyback n=10:1... Vin 300 D .3 Np:Ns=10:1, DCM: Po=.5 L I^2 f
r=run(6,[V('V',[1,0],{v:300}),{t:'X',name:'T',n:[1,2,4,5],p:{n1:10,n2:1,lm:1e-3,lk:0,rw:1e-4,inv:true}},Q('Q1',[2,0,0],{d:.3,vbr:1200}),D('D1',[4,3],{vf:.05}),Cc('C',[3,5],100e-6,20),R("RL",[3,5],10)],{tstop:1.2e-2});
{const I=300*.3e-5/1e-3,P=.5*1e-3*I*I*1e5;chk('flyback DCM P',Math.pow(avg(r,i=>sigV(r,3)(i)-sigV(r,5)(i),1.1e-2).rms,2)/10,P,.03,r)}
// bridge rectifier peak
r=run(4,[V('V',[1,2],{mode:'sin',v:325,f:50}),D('D1',[1,3]),D('D2',[2,3]),D('D3',[0,1]),D('D4',[0,2]),Cc('C',[3,0],100e-6),R('RL',[3,0],1000)],{fsw:50,tstop:.1});
chk('rect peak',avg(r,sigV(r,3),.08).mx,324,.005,r);
// avalanche
r=run(4,[V('V',[1,0],{v:24}),L('L',[1,2],1e-4),Q('Q1',[2,0,0],{d:.5,vbr:100,coss:1e-10})],{tstop:1e-4});chk('avalanche clamp',avg(r,sigV(r,2),0).mx,100,.05,r);
// op-amp non-inverting x11
r=run(4,[V('V',[1,0],{mode:'sin',v:.5,f:1000}),{t:'A',name:'U',n:[2,1,3],p:{hi:12,lo:-12,gbw:1e6}},R('R1',[2,0],1000),R('R2',[3,2],10000)],{fsw:1e3,tstop:3e-3});chk('opamp',avg(r,sigV(r,3),1e-3).pp,11,.01,r);
// opto CTR
r=run(5,[V('V',[1,0],{v:5}),R('R1',[1,2],390),{t:'O',name:'U',n:[2,0,3,0],p:{ctr:100}},V('V2',[4,0],{v:5}),R('R2',[4,3],100)],{fsw:1e3,tstop:1e-3});chk('opto Ic',sigI(r,'U')(r.t.length-1),sigI(r,'U','i2')(r.t.length-1),.01,r);
