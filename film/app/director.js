import {closeLens,danceCuts} from './closeup.js';
// Director of photography. createDirector(ctx) -> {at(t), shots, report(), apply(camera,t)}; at(t) is a pure function of time.
// Every shot is ONE slow, eased rig move (azimuth, elevation, size, lens, place in the picture) around an aim point that follows the doll.
// The aim path is solved once, when the film loads: the smoothest path (least squared jerk) that keeps his whole silhouette inside the
// safe part of the picture. The camera therefore anticipates and glides; it never copies a hop. Cuts sit on the bars. Which shot covers
// which bars is chosen by dynamic programming from his real movement and the music, so a new data/timeline.json needs no edit here.
// How to use a value c=at(t): camera.position.copy(c.pos); camera.up.set(0,1,0); camera.lookAt(c.target); camera.rotateZ(c.roll); camera.fov=c.fov.
// Azimuth 0 = from the treble side (his front), +90 = from the headstock looking back at the body, -90 = from the bridge looking up the neck.
import * as THREE from 'three';
import {stringY,stringZ,stringR} from './core.js';

const W=1080, H=1920, ASP=W/H, FPS=60, TALL=3.4, RAD=Math.PI/180;
const SAFE={l:.035,r:.875,t:.150,b:.720};                       // his silhouette stays in here (the brief: 14..78 % of the height, not in the right-most 11 %)
const {sin,cos,tan,abs,min,max,hypot,exp,log,PI,round,ceil,floor,sqrt,atan,asin}=Math;
const clamp=(v,a,b)=>v<a?a:v>b?b:v, mix=(a,b,k)=>a+(b-a)*k, sstep=(a,b,v)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v)};
// ease with chosen speeds at both ends (1 = the average speed), so that a shot can cut in and out on movement
const herm=(u,a,b)=>u<0?a*u:u>1?1+b*(u-1):((u-2)*u+1)*u*a+(3-2*u)*u*u+(u-1)*u*u*b;

/* ------------------------------------------------------------------ the shots
 n name | bars it may last | az, el degrees, alt: other azimuths to choose from | px his standing height in pixels | fov | at place of his middle in the picture (0..1 from the top left)
 roll degrees | tau seconds, how lazily the rig follows | pan share of the following done by turning instead of travelling | e speeds of the ease at both ends
 ap blur strength (null: from the distance) | w wish: [place in the film 0..1, strength] | live wish for dense playing (-1..1) | whole: the whole guitar fits at 'in' or 'out'
 deep how far he may come and go before the rig travels with him (share of the distance) | must: one shot of every such group has to be in the film | face: how much it matters that he looks towards the lens */
const SHOTS=[
 {n:'establish', bars:[2],  az:[86,60],    el:[20,14],  px:[130,430],fov:[38,31],at:[[.50,.50],[.45,.49]],roll:[4,0],  tau:1.3,pan:.6, e:[1.9,.35], ap:[24,62],whole:'in',first:1,hold:[0,0]},
 {n:'glide',     bars:[2],  az:[-93,-72],  el:[5,13],   px:[255,430],fov:[37,30],at:[[.50,.46],[.45,.48]],roll:[-1,0], tau:1.1,pan:.5, e:[.6,.35], ap:[48,84],deep:.2,second:1},
 {n:'dolly',     bars:[2],  az:[48,22],    alt:[[-48,-22]],el:[21,12],px:[430,510],fov:[27,27],at:[[.45,.49],[.50,.48]],roll:[0,0],tau:.9,pan:.35,e:[.5,.5],w:[.49,.8]},
 {n:'hero',      bars:[1],  az:[78,62],    alt:[[-80,-64],[60,42],[-62,-44]],el:[-1.5,-4],px:[590,700],fov:[36,36],at:[[.45,.47],[.46,.465]],roll:[1.5,0],tau:.7,pan:.25,e:[.5,.4],ap:[52,52],deep:.22,w:[.77,.8],must:1},
 {n:'behind',    bars:[1],az:[-66,-84],el:[14,20],  px:[430,390],fov:[31,31],at:[[.42,.54],[.44,.56]],roll:[0,0],  tau:.9, pan:.35,e:[.5,.5],  deep:.2,w:[.55,.8],must:1,face:0},
 {n:'orbit',     bars:[2],  az:[50,108],   el:[19,25],  px:[340,290],fov:[34,34],at:[[.48,.50],[.48,.52]],roll:[0,2],  tau:1.3,pan:.6, e:[.45,.45],ap:[56,34],deep:.3,w:[.60,2],must:1,face:0},
 {n:'high',      bars:[2,1],az:[58,82],    alt:[[34,56],[-42,-62]],el:[55,45],px:[385,430],fov:[26,26],at:[[.46,.50],[.50,.50]],roll:[-8,-3],tau:1.0,pan:.3,e:[.45,.5],ap:[80,80],w:[.43,.8],must:1,face:.6},
 {n:'macro',     bars:[1,2],az:[30,8],     alt:[[-30,-8],[44,22],[-44,-22]],el:[7,3],px:[720,820],fov:[25,25],at:[[.48,.46],[.45,.46]],roll:[0,0],tau:.6,pan:.2,e:[.5,.4],w:[.32,2],live:-.4,must:2},
 {n:'strings',   bars:[2,1],az:[90,74],    alt:[[68,50]],el:[7,11],px:[420,510],fov:[32,32],at:[[.46,.50],[.45,.50]],roll:[0,0],tau:.8,pan:.3,e:[.5,.5],ap:[70,84],deep:.2,w:[.42,.8]},
 {n:'travel',    bars:[2],  az:[86,70],    alt:[[66,48]],el:[11,16],px:[335,385],fov:[34,34],at:[[.47,.50],[.46,.50]],roll:[0,0],tau:1.1,pan:.4,e:[.5,.5],ap:[60,70],deep:.36,w:[.28,.8]},
 {n:'crane',     bars:[2],  az:[-46,-68],  alt:[[44,66]],el:[5,42],px:[470,400],fov:[29,29],at:[[.45,.48],[.48,.50]],roll:[0,4],tau:.9,pan:.3,e:[.4,.4],w:[.45,.6]},
 {n:'closeA',    bars:[1],  az:[-52,-34],  alt:[[-36,-16]],el:[8,6],px:[560,650],fov:[29,29],at:[[.46,.47],[.44,.47]],roll:[2,0],tau:.6,pan:.25,e:[.6,.6],w:[.87,.8],live:1,must:3},
 {n:'closeB',    bars:[1],  az:[52,32],    alt:[[36,16]],el:[10,6],px:[570,680],fov:[29,29],at:[[.44,.47],[.47,.47]],roll:[-2,0],tau:.6,pan:.25,e:[.6,.6],w:[.82,.8],live:1,must:4},
 {n:'macro2',    bars:[1],  az:[-34,-14],  alt:[[34,14]],el:[4,-1],px:[710,790],fov:[33,33],at:[[.45,.47],[.47,.465]],roll:[1.5,0],tau:.6,pan:.2,e:[.6,.5],w:[.57,.8],live:.4,must:2},
 {n:'finale',    bars:[2],  az:[34,80],    alt:[[16,80]],el:[13,20],px:[430,353],fov:[30,38],at:[[.46,.50],[.50,.50]],roll:[0,-4],tau:1.1,pan:.5,e:[.05,.1],ap:[90,24],last:1,hold:[0,.12]},
];

/* ------------------------------------------------------------------ the guitar as simple solids (three.js cm) */
const OUT=[[-14.72,.12],[-13.9,-.53],[-13.49,-7.4],[-13.08,-9.36],[-12.02,-11.9],[-9.32,-14.68],[-7.28,-15.58],[-5.07,-15.99],[-2.04,-15.91],[1.06,-15.25],[4.17,-14.11],[9.4,-11.65],[13.82,-11.57],[17.91,-13.13],[20.04,-13.62],[22.73,-13.53],[24.62,-12.8],[25.6,-11.16],[24.7,-9.94],[20.2,-7.97],[19.55,-6.26],[20.61,-2.9],[26,-2.6],[26,2.6],[24.29,3.31],[24.21,6.58],[26.91,9.04],[31.89,9.53],[32.38,10.51],[31.08,11.82],[29.36,13.13],[27.23,13.7],[24.62,13.78],[21.26,13.13],[13.74,11],[9.16,11.65],[1.23,14.84],[-2.78,15.58],[-4.5,15.58],[-7.36,14.92],[-9,13.94],[-10.55,12.31],[-12.19,9.53],[-13.08,6.83],[-13.58,3.97]].map(([x,y])=>[x,-y]);   // body outline (x, three z)
const HEAD=[[65,2],[65,-2],[67.96,2.74],[69.51,4.62],[76.63,3.31],[80.55,5.52],[83.01,4.29],[83.33,3.48],[83.33,2.41],[82.03,-1.19],[79.41,-2],[76.95,-2.74],[74.58,-3.39],[72.29,-4.05],[70.09,-4.7],[69.1,-4.54]];                        // headstock with tuners
const BOXES=[ // x0,x1, y0,y1, z0,z1
 [18.3,64.8,-1.6,.95,-2.85,2.85],[64.2,64.9,.4,1.1,-2.1,2.1],[64.8,83.4,-1.7,-.2,-4.8,5.6],[66,82,-.2,.9,-3.2,1.6],       // neck with frets, nut, headstock, posts
 [-3,1.2,0,1.75,-3.3,4.6],[-1.5,14.2,.6,2.5,4.0,6.2],[4,6.6,0,.95,-3.4,3.4],[9,11.2,0,.95,-3.4,3.4],[14.8,17,0,.95,-3.4,3.4],   // bridge, arm, pickups
 [2.1,4.7,.2,1.6,4.2,6.8],[.2,2.8,.2,1.6,8.1,10.7],[-2.5,.1,.2,1.6,11.4,14],[5.2,6.5,.2,1.6,9,10.3]];                            // knobs, switch
const inBody=(x,z)=>{let c=false; for(let i=0,j=OUT.length-1;i<OUT.length;j=i++){const [a,b]=OUT[i],[p,q]=OUT[j]; if((b>z)!==(q>z)&&x<(p-a)*(z-b)/(q-b)+a) c=!c} return c};
const spread=x=>mix(2.76,1.71,clamp(x/64.77,0,1.05));                                              // outermost string
function lowest(x,z){                                                                             // lowest camera height allowed above a point of the table: beside the neck, over the body, over strings, over arm and knobs
  const side=abs(z)-spread(x); let y=mix(1.15,1.5,sstep(37,31,x)); y=mix(y,2.0,sstep(5.6,4.1,side)*sstep(-4,-2,x)*sstep(87,84.4,x)); return mix(y,3.4,sstep(18.5,15.5,x)*sstep(-6,-3.5,x)*sstep(1.6,3.4,z)*sstep(17,14.6,z))}
function hit(a,b){                                                                                 // does anything solid lie between two points?
  const d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]];
  for(const k of BOXES){let lo=0,hi=.985; for(let i=0;i<3;i++){const A=k[2*i],B=k[2*i+1]; if(abs(d[i])<1e-9){if(a[i]<A||a[i]>B){lo=2;break}}else{let p=(A-a[i])/d[i],q=(B-a[i])/d[i]; if(p>q)[p,q]=[q,p]; lo=max(lo,p); hi=min(hi,q)}} if(lo<hi) return true}
  if(a[1]<0||b[1]<0) return true; return false}

/* ------------------------------------------------------------------ stand-in for guy.state, used only when app/guy.js is not there */
export function standIn(data){
  const M=data.moves, V=(x,y,z)=>new THREE.Vector3(x,y,z), top=(x,s)=>V(x,stringY(s,x)+stringR(s)-.04,stringZ(s,x)), end=data.duration;
  const find=t=>{let a=0,b=M.length-1; while(a<b){const c=(a+b+1)>>1; if(M[c].t0<=t)a=c; else b=c-1} return M[a]};
  function body(t){ t=clamp(t,0,end); const m=find(t), u=clamp((t-m.t0)/max(m.t1-m.t0,1e-4),0,1), A=top(m.x0,m.s0), B=top(m.x1,m.s1), up=V(0,1,0), k=m.type, air=k=='hop'||k=='leap'||k=='flip'||k=='spin'; let p,g=!air;
    if(air){p=A.lerp(B,u); p.y+=4*(m.h||1)*u*(1-u); if(k=='flip'){const a=-2*PI*u*u*(3-2*u)*(m.x1>=m.x0?1:-1); up.set(-sin(a),cos(a),0); p.y+=1.7; p.addScaledVector(up,-1.7)}else up.set(.10*sin(PI*u)*Math.sign(m.x1-m.x0),1,0).normalize()}
    else if(k=='slide'||k=='run'){const v=k=='slide'?u*u*(3-2*u):u; p=A.lerp(B,v); if(k=='run')p.y+=.22*abs(sin(PI*u*((m.steps||[1,2,3]).length))); up.set(.22*sin(PI*u)*Math.sign(m.x1-m.x0),1,0).normalize()}
    else{p=B; if(k=='haul')up.set(0,1,.34*sin(PI*min(1,u*1.15))).normalize(); else up.set(.05*sin(t*5.1),1,.04*sin(t*3.7)).normalize()}
    return {pos:p,up,grounded:g,type:k,move:m,u}}
  return {state(t){const s=body(t), q=body(t+.004), r=body(t-.004); return {...s,head:s.pos.clone().addScaledVector(s.up,2.92),vel:q.pos.sub(r.pos).multiplyScalar(125),yaw:0,contacts:[],haul:null}},update(){}};
}

/* ------------------------------------------------------------------ small numerics */
// symmetric banded solve: A[i*(m+1)+d] holds A(i,i-d), d=0..m; A is destroyed, b becomes the answer
function solve(A,b,n,m){const w=m+1;
  for(let i=0;i<n;i++){ for(let j=max(0,i-m);j<=i;j++){ let s=A[i*w+i-j]; for(let k=max(0,i-m,j-m);k<j;k++) s-=A[i*w+i-k]*A[j*w+j-k]; A[i*w+i-j]= i===j?sqrt(max(s,1e-12)):s/A[j*w] } }
  for(let i=0;i<n;i++){let s=b[i]; for(let k=max(0,i-m);k<i;k++) s-=A[i*w+i-k]*b[k]; b[i]=s/A[i*w]}
  for(let i=n-1;i>=0;i--){let s=b[i]; for(let k=min(n-1,i+m);k>i;k--) s-=A[k*w+k-i]*b[k]; b[i]=s/A[i*w]} return b}
const D3=[-1,3,-3,1];
// smoothest curve near g (n points x 3): weights a[i], stiffness lam on the third difference; optional tube: for each point three axes R[9] with lo[3], hi[3].
// The tube is a stiff spring outside its walls; Newton steps with a line search, the spring tightened in three stages.
function smoothest(g,a,lam,n,tube,q0){const N=3*n,w=10,M=new Float64Array(N*w),r0=new Float64Array(N);
  for(let i=0;i<n;i++) for(let c=0;c<3;c++){const j=3*i+c; M[j*w]+=a[i]; r0[j]=a[i]*g[j]}
  for(let j=0;j+3<n;j++) for(let p=0;p<4;p++) for(let q=0;q<=p;q++) for(let c=0;c<3;c++) M[(3*(j+p)+c)*w+3*(p-q)]+=lam*D3[p]*D3[q];
  if(!tube) return solve(M,r0,N,9);
  const {R,lo,hi}=tube, A=new Float64Array(N*w), r=new Float64Array(N), v=new Float64Array(N), dv=new Float64Array(N), Mp=new Float64Array(N), Mq=new Float64Array(N);
  const rot=(x,o)=>{for(let i=0;i<n;i++) for(let k=0;k<3;k++){const e=9*i+3*k; o[3*i+k]=R[e]*x[3*i]+R[e+1]*x[3*i+1]+R[e+2]*x[3*i+2]}};
  const mul=(x,o)=>{o.fill(0); for(let i=0;i<N;i++){const e=i*w; o[i]+=M[e]*x[i]; for(let d=3;d<=9;d+=3) if(i>=d){const m=M[e+d]; o[i]+=m*x[i-d]; o[i-d]+=m*x[i]}}};
  let q=q0?Float64Array.from(q0):solve(M.slice(),r0.slice(),N,9);
  for(const K of [lam*.004+20,lam*.05+400,lam*.6+8000]) for(let it=0;it<14;it++){
    rot(q,v); A.set(M); r.set(r0); for(let i=0;i<n;i++) for(let k=0;k<3;k++){const j=3*i+k,t=v[j]>hi[j]?hi[j]:v[j]<lo[j]?lo[j]:NaN; if(t!==t) continue; const o=9*i+3*k; for(let p=0;p<3;p++){r[3*i+p]+=K*t*R[o+p]; for(let c=0;c<=p;c++) A[(3*i+p)*w+p-c]+=K*R[o+p]*R[o+c]}}
    const p=solve(A,r,N,9); let big=0; for(let j=0;j<N;j++){p[j]-=q[j]; big=max(big,abs(p[j]))} if(big<2e-4) break;
    mul(p,Mp); mul(q,Mq); rot(p,dv); let c0=0,c1=0; for(let j=0;j<N;j++){c0+=p[j]*(Mq[j]-r0[j]); c1+=p[j]*Mp[j]}                    // slope of the price along p: c0 + s c1 + spring terms, grows with s
    const slope=x=>{let y=c0+x*c1; for(let j=0;j<N;j++){const z=v[j]+x*dv[j],e=z>hi[j]?z-hi[j]:z<lo[j]?z-lo[j]:0; if(e) y+=K*e*dv[j]} return y}; let x0=0,x1=1; if(slope(1)>0){for(let k=0;k<12;k++){const m=(x0+x1)/2; if(slope(m)>0)x1=m; else x0=m}} else x0=1; for(let j=0;j<N;j++) q[j]+=x0*p[j] }
  return q}
function nelder(f,x0,step,iters=420){let S=[x0,...x0.map((_,i)=>x0.map((v,j)=>i===j?v+step[i]:v))].map(x=>({x,f:f(x)})); const n=x0.length, at=(c,w,k)=>c.map((v,i)=>v+k*(w[i]-v));
  for(let k=0;k<iters;k++){S.sort((a,b)=>a.f-b.f); const w=S[n], c=x0.map((_,i)=>S.slice(0,n).reduce((s,p)=>s+p.x[i],0)/n), T=q=>({x:q,f:f(q)}); const r=T(at(c,w.x,-1));
    if(r.f<S[0].f){const e=T(at(c,w.x,-2)); S[n]=e.f<r.f?e:r} else if(r.f<S[n-1].f) S[n]=r; else{const h=T(at(c,r.f<w.f?r.x:w.x,.5)); if(h.f<min(r.f,w.f)) S[n]=h; else S=S.map((p,i)=>i?T(at(S[0].x,p.x,.5)):p)}}
  return S.sort((a,b)=>a.f-b.f)[0]}

/* ------------------------------------------------------------------ geometry of a view */
const dirOf=(az,el)=>[sin(az)*cos(el),sin(el),cos(az)*cos(el)];
// axes of a camera that shows direction d (unit) at the tangent-plane point (a,b) once it has been rolled -> [right, up, forward] flat
function axes(d,a,b,roll,o=new Float64Array(9)){const cr=cos(roll),sr=sin(roll),X=a*cr-b*sr,Y=a*sr+b*cr,n=hypot(1,X,Y),th=asin(clamp(d[1]*n/hypot(1,Y),-1,1))-atan(Y),ct=cos(th),st=sin(th),k=hypot(d[0],d[2])||1e-9,dx=d[0]/k,dz=d[2]/k,m=ct-Y*st,L=hypot(m,X),c=m/L,s=X/L,hx=c*dx+s*dz,hz=c*dz-s*dx;
  const rx=-hz,rz=hx,ux=-hx*st,uy=ct,uz=-hz*st; o[0]=rx*cr+ux*sr;o[1]=uy*sr;o[2]=rz*cr+uz*sr; o[3]=ux*cr-rx*sr;o[4]=uy*cr;o[5]=uz*cr-rz*sr; o[6]=hx*ct;o[7]=st;o[8]=hz*ct; return o}

export function createDirector(ctx){
  // Offset the vertical framing to leave a clear strip for the top tab.
  // Keep the orbit, focus distance and cut selection unchanged.
  const inset=ctx.data.notes?316:0;
  if(inset)ctx.camera?.setViewOffset(1080,1920,0,-inset,1080,1920);
  const data=ctx.data, spare=standIn(data), fine=s=>s&&s.pos&&isFinite(s.pos.x+s.pos.y+s.pos.z)&&(!s.head||isFinite(s.head.x+s.head.y+s.head.z)), real=ctx.guy&&ctx.guy.state?ctx.guy:spare, guy={state(t){let s=null; try{s=real.state(t)}catch(e){} return fine(s)?s:spare.state(t)}}, END=data.duration, SR=60, NS=round(END*SR)+1;
  /* his track, 60 samples a second: feet F, top of the head TP, middle B, chest CH, facing YAW */
  const F=new Float64Array(NS*3),TP=new Float64Array(NS*3),B=new Float64Array(NS*3),CH=new Float64Array(NS*3),YAW=new Float64Array(NS); { const L=[]; const hd=new Float64Array(NS*3);
    for(let i=0;i<NS;i++){const s=guy.state(min(i/SR,END-1e-4)),p=s.pos,h=s.head||{x:p.x,y:p.y+2.92,z:p.z}; F.set([p.x,p.y,p.z],3*i); hd.set([h.x,h.y,h.z],3*i); L.push(hypot(h.x-p.x,h.y-p.y,h.z-p.z)); YAW[i]=s.yaw||0}
    const Lh=ctx.aimHeight || data.aimHeight || clamp(L.slice().sort((a,b)=>a-b)[floor(NS*.9)],2.2,3.5);
    for(let i=0;i<NS;i++) for(let c=0;c<3;c++){const l=max(L[i],.6),u=(hd[3*i+c]-F[3*i+c])/l, top=hd[3*i+c]+u*(TALL-Lh); TP[3*i+c]=top; B[3*i+c]=(F[3*i+c]+top)/2; CH[3*i+c]=mix(F[3*i+c],top,.60)} }
  const gauss=(A,s)=>{const o=new Float64Array(A.length),R=ceil(3*s); for(let i=0;i<NS;i++){let w=0; for(let k=-R;k<=R;k++){const j=clamp(i+k,0,NS-1),g=exp(-k*k/(2*s*s)); w+=g; for(let c=0;c<3;c++)o[3*i+c]+=g*A[3*j+c]} for(let c=0;c<3;c++)o[3*i+c]/=w} return o};
  const CHs=gauss(CH,1), samp=(A,t,o)=>{const q=clamp(t*SR,0,NS-1.001),i=floor(q),k=q-i; for(let c=0;c<3;c++) o[c]=A[3*i+c]+(A[3*i+3+c]-A[3*i+c])*k; return o};

  /* bars -> cut points. The cut falls half a frame before the frame nearest to the bar, so no motion-blur sample straddles it. */
  const bars=(data.bars||[]).map(Number).filter(b=>b>=0&&b<END-.05).sort((a,b)=>a-b); if(!bars.length) for(let b=0;b<END;b+=2.4)bars.push(b);
  const barLen=bars.length>1?(bars[bars.length-1]-bars[0])/(bars.length-1):2.4; let G=bars.slice(); if(G[0]>1.2)G.unshift(0); if(END-G[G.length-1]<barLen*.7&&G.length>2)G.pop(); G[0]=0; { // a bar line that falls in the middle of a jump moves to the landing next to it, so no cut splits a jump
    const La=(data.moves||[]).filter(m=>/hop|leap|flip|spin/.test(m.type)).map(m=>m.t1); for(let k=1;k<G.length;k++){ const s=guy.state(G[k]); if(s.grounded) continue; let q=null; for(const t of La) if(abs(t-G[k])<.45&&(q===null||abs(t-G[k])<abs(q-G[k]))) q=t; if(q!==null) G[k]=q+.034 } }
  const nb=G.length;  // G[k] = start of unit k, the last unit runs to the end
  const snap=b=>b<=0?0:(round(b*FPS)-.5)/FPS, T0=k=>k>=nb?END:snap(G[k]);
  const secs=(data.sections||[]).map(s=>typeof s=='number'?s:+(s.t0??s.start??s.t??s[0])).filter(v=>v>.5&&v<END-.5);

  /* rig parameters of shot s at time t; seams (picture places shared by both sides of a cut) are filled in later */
  function par(s,t){const d=s.d,u=(t-s.t0)/(s.t1-s.t0),H0=s.hold0||0,e=herm((u-H0)/(1-H0-(d.hold?d.hold[1]:0)),d.e[0],d.e[1]),L=a=>mix(a[0],a[1],e),px=exp(mix(log(s.px[0]),log(s.px[1]),e)),fov=L(s.fov),ty=tan(fov*RAD/2),D=H/2/ty/(px/TALL);
    return {u,e,az:L(s.az)*RAD,el:L(s.el)*RAD,px,fov,ty,tx:ty*ASP,D,a:(2*mix(s.at[0][0],s.at[1][0],e)-1)*ty*ASP,b:(1-2*mix(s.at[0][1],s.at[1][1],e))*ty,roll:L(s.roll)*RAD}}

  /* solve the aim path of one shot. rate = knots per second. q = where the lens points, qp = where the rig travels (q, smoothed once more) */
  const PART=[[.857,.60,.52],[.09,.55,.30],[.50,1.34,.35]];                                          // round parts of him: head with hair, feet, hands: height on the body, half width, half height (cm)
  function solveShot(s,rate=15,outer=4){
    const h=1/rate,pad=rate>=15?3:1,k0=floor(s.t0*rate)-pad,n=ceil(s.t1*rate)+pad-k0+1,d=s.d,N=3*n,g=new Float64Array(N),a=new Float64Array(n),P=[],lam=(d.tau/h)**6*.02,R=new Float64Array(9*n),lo=new Float64Array(N),hi=new Float64Array(N),ax=new Float64Array(9),c=[0,0,0],x=[0,0,0];
    let my=0,mw=0; for(let j=floor(s.t0*SR);j<=min(NS-1,s.t1*SR);j++){my+=B[3*j+1];mw++} my/=mw;
    for(let i=0;i<n;i++){const t=(k0+i)*h,j=clamp(round(t*SR),0,NS-1); P.push(par(s,t)); for(let k=0;k<3;k++) g[3*i+k]=B[3*j+k]; g[3*i+1]=mix(my,g[3*i+1],.35);
      const seam=min(s.first?9:abs(t-s.t0),s.last?9:abs(t-s.t1)); a[i]=1+(t<s.t0||t>s.t1?0:14*exp(-((seam/.12)**2)));
      if(s.hold){const k=1-sstep(0,.55,s.hold.end?1-P[i].e:P[i].e); if(k>0){for(let e=0;e<3;e++) g[3*i+e]=mix(g[3*i+e],s.hold.q[e],k); a[i]*=1+60*k}} }
    const lamS=(1.4/h)**6*.02, one=new Float64Array(n).fill(1), travel=q=>{const o=q.slice(); if(d.pan){const S=smoothest(q,one,lamS,n); for(let j=0;j<N;j++) o[j]=mix(q[j],S[j],d.pan)} return o};
    let q=smoothest(g,a,lam,n), qp=q, viol=0;
    for(let o=0;o<outer;o++){ qp=travel(q); viol=0;
      for(let i=0;i<n;i++){const p=P[i],ce=cos(p.el),t=(k0+i)*h,qx=q[3*i],qy=q[3*i+1],qz=q[3*i+2]; c[0]=qp[3*i]+sin(p.az)*ce*p.D; c[1]=qp[3*i+1]+sin(p.el)*p.D; c[2]=qp[3*i+2]+cos(p.az)*ce*p.D; c[1]=lift(c);
        x[0]=qx-c[0]; x[1]=qy-c[1]; x[2]=qz-c[2]; const l=hypot(x[0],x[1],x[2]); x[0]/=l; x[1]/=l; x[2]/=l; axes(x,p.a,p.b,p.roll,ax); R.set(ax,9*i);
        const [r0,r1,r2,u0,u1,u2,f0,f1,f2]=ax, qr=r0*qx+r1*qy+r2*qz, qu=u0*qx+u1*qy+u2*qz, xa=(2*SAFE.l-1)*p.tx, xb=(2*SAFE.r-1)*p.tx, ya=(1-2*SAFE.b)*p.ty, yb=(1-2*SAFE.t)*p.ty, tol=(d.deep||.13)*p.D;
        let l0=-1e9,l1=-1e9,l2=-1e9,h0=1e9,h1=1e9,h2=1e9;                                           // moving the aim by +d along an axis moves him by -d in the picture
        if(t>=s.t0-1e-6&&t<=s.t1+1e-6) for(let j=max(0,round((t-h/2)*SR)),je=min(NS-1,round((t+h/2)*SR));j<=je;j++){ if(j/SR<s.t0-.02||j/SR>s.t1+.02) continue;
          for(const [f,rx,ry] of PART){const X=mix(F[3*j],TP[3*j],f)-c[0],Y=mix(F[3*j+1],TP[3*j+1],f)-c[1],Z=mix(F[3*j+2],TP[3*j+2],f)-c[2],sx=r0*X+r1*Y+r2*Z,sy=u0*X+u1*Y+u2*Z,z=max(1,f0*X+f1*Y+f2*Z);
            l0=max(l0,qr+sx+rx-xb*z); h0=min(h0,qr+sx-rx-xa*z); l1=max(l1,qu+sy+ry-yb*z); h1=min(h1,qu+sy-ry-ya*z) }
          const zb=f0*B[3*j]+f1*B[3*j+1]+f2*B[3*j+2]; l2=max(l2,zb-tol); h2=min(h2,zb+tol) }
        const m=p.px/TALL/2; if(l0>h0){viol=max(viol,(l0-h0)*m); l0=h0=(l0+h0)/2} if(l1>h1){viol=max(viol,(l1-h1)*m); l1=h1=(l1+h1)/2} if(l2>h2) l2=h2=(l2+h2)/2;
        lo[3*i]=l0; lo[3*i+1]=l1; lo[3*i+2]=l2; hi[3*i]=h0; hi[3*i+1]=h1; hi[3*i+2]=h2 }
      q=smoothest(g,a,lam,n,{R,lo,hi},q) }
    qp=travel(q); let v=0,acc=0,deep=0; for(let i=1;i+1<n;i++){const t=(k0+i)*h; if(t<s.t0||t>s.t1) continue; const m=P[i].px/TALL,A=3*i+3,Z=3*i-3,C=3*i,e=9*i,on=(k,a,b,c)=>R[e+k]*a+R[e+k+1]*b+R[e+k+2]*c;   // how hard the camera works, in picture pixels
      const V=[0,1,2].map(k=>(q[A+k]-q[Z+k])/2/h),U=[0,1,2].map(k=>(q[A+k]-2*q[C+k]+q[Z+k])/h/h); v=max(v,m*hypot(on(0,...V),on(3,...V))); acc=max(acc,m*hypot(on(0,...U),on(3,...U))); deep=max(deep,abs(on(6,...V))/P[i].D)}
    return Object.assign(s,{q,qp,n,k0,h,viol,speed:v,acc,deep}) }
  const lift=c=>{const f=lowest(c[0],c[2]),x=c[1]-f; return f+.5*(x+sqrt(x*x+.06))};                       // soft floor for the camera
  const knot=(A,s,t,o)=>{const x=clamp(t/s.h-s.k0,1,s.n-2.001),i=floor(x),k=x-i,k2=k*k,k3=k2*k,a=(1-3*k+3*k2-k3)/6,b=(4-6*k2+3*k3)/6,c=(1+3*k+3*k2-3*k3)/6,d=k3/6; for(let j=0;j<3;j++) o[j]=a*A[3*i-3+j]+b*A[3*i+j]+c*A[3*i+3+j]+d*A[3*i+6+j]; return o};

  /* the pose from which the whole guitar fits into the picture with him as large as possible */
  function wholePose(s,t,end){const d=s.d,i=end?1:0,fov=d.fov[i],ty=tan(fov*RAD/2),tx=ty*ASP,q=[0,0,0]; let w=0; for(let k=-20;k<=20;k++){const j=clamp(round((t+(end?-.9:.7)+k*.035)*SR),0,NS-1); w++; for(let c=0;c<3;c++)q[c]+=B[3*j+c]} for(let c=0;c<3;c++)q[c]/=w; q[1]=min(q[1],3.3);
    const pts=[...OUT.map(p=>[p[0],0,p[1]]),...OUT.map(p=>[p[0],-3.6,p[1]]),...HEAD.map(p=>[p[0],.2,p[1]]),...HEAD.map(p=>[p[0],-1.5,p[1]])], M=.035;
    const pose=x=>{const [lp,ax,ay,ro,az,el]=x,D=H/2/ty/(exp(lp)/TALL),v=dirOf(az*RAD,el*RAD),c=[0,1,2].map(k=>q[k]+v[k]*D); return {c,A:axes(v.map(k=>-k),(2*ax-1)*tx,(1-2*ay)*ty,ro*RAD)}};
    const cost=x=>{const {c,A}=pose(x); let v=0; for(const p of pts){const X=p[0]-c[0],Y=p[1]-c[1],Z=p[2]-c[2],z=A[6]*X+A[7]*Y+A[8]*Z; if(z<4){v+=9;continue} const a=.5+.5*(A[0]*X+A[1]*Y+A[2]*Z)/z/tx,b=.5-.5*(A[3]*X+A[4]*Y+A[5]*Z)/z/ty; v+=max(0,M-a)+max(0,a-1+M)+max(0,M-b)+max(0,b-1+M)}
      return -x[0]+v*60+.0011*(x[4]-d.az[i])**2+.006*(x[5]-d.el[i])**2+.0008*(x[3]-d.roll[i])**2+40*(max(0,.2-x[2])+max(0,x[2]-.72)+max(0,x[1]-.78)+max(0,.16-x[1]))};
    let best=null; for(const y of [.36,.55]){const r=nelder(cost,[log(d.px[i]),d.at[i][0],y,d.roll[i],d.az[i],d.el[i]],[-.2,.08,.1,3,5,4]); if(!best||r.f<best.f)best=r}
    const x=best.x; return {q,px:exp(x[0]),at:[x[1],x[2]],roll:x[3],az:x[4],el:x[5]}}

  /* one candidate: a shot description placed on units [k,k+m) */
  function place(d,k,m,az=d.az){const s={d,k,m,t0:T0(k),t1:T0(k+m),first:k===0,last:k+m>=nb,az:az.slice(),el:d.el.slice(),px:d.px.slice(),fov:d.fov.slice(),at:d.at.map(a=>a.slice()),roll:d.roll.slice(),hold0:d.hold?d.hold[0]:0};
    if(d.last){const z=data.moves[data.moves.length-1]; if(z&&z.type==='groove'&&z.t0>s.t0+.5) s.hold0=clamp((z.t0-s.t0)/(s.t1-s.t0)-.13,0,.5)}                         // the final crane starts with the last landing
    if(d.whole){const end=d.whole==='out',i=end?1:0,w=wholePose(s,end?s.t1:s.t0,end); s.px[i]=w.px; s.at[i]=w.at; s.roll[i]=w.roll; s.az[i]=w.az; s.el[i]=w.el; s.hold={end,q:w.q}} return s}

  /* choose the running order: every candidate is really solved on a coarse grid; the price is how hard the camera has to work, plus taste */
  const cv=data.curves||{}, loud=(a,b)=>{const E=cv.drive||cv.energy; if(!E) return 0; const r=cv.rate||60; let v=0,n=0; for(let i=floor(a*r);i<b*r&&i<E.length;i++){v+=E[i];n++} return n?v/n:0}, act=(a,b)=>{let n=0; for(const o of data.onsets||[]) if(o[0]>=a&&o[0]<b) n+=1+.6*min(1.5,o[1]); return n/(b-a)/6+1.2*loud(a,b)}, dens=G.map((_,k)=>act(T0(k),T0(k+1))), srt=dens.slice().sort((a,b)=>a-b), rank=(k,m)=>{let r=0; for(let j=k;j<k+m;j++) r+=srt.indexOf(dens[j])/max(1,nb-1); return r/m*2-1};
  const I=SHOTS.map((d,i)=>i), C=new Map(), key=(i,k,m)=>(i*64+k)*4+m, away=(s,az)=>{const j0=floor(s.t0*SR),j1=min(NS-1,floor(s.t1*SR)); let f=0; for(let j=j0;j<=j1;j+=3) f+=1-cos(mix(az[0],az[1],(j-j0)/(j1-j0))*RAD-YAW[j]); return f*3/(j1-j0+1)};
  if (!data.shots) for(const i of I){const d=SHOTS[i]; for(let k=0;k<nb;k++) for(const m of [1,2,3]){ const e=k+m, len=T0(min(e,nb))-T0(k), mid=(T0(k)+T0(min(e,nb)))/2/END; if(e>nb||(d.first?k!==0:k===0)||(d.last?e!==nb:e===nb)||len>7.05||len<2.2) continue;
      if((d.first||d.last)?len<3.6:!d.bars.includes(m)) continue; if(d.w&&!d.must&&abs(mid-d.w[0])>.32) continue; let win=null;
      for(const az of [d.az,...(d.alt||[])]){ const s=solveShot(place(d,k,m,az),12,2); let c=(s.speed/1300)**2+(s.acc/5000)**2+(s.viol/25)**2+(s.deep/.55)**2+(d.face??1)*2.2*away(s,s.az); if(ctx.debug) ctx.debug(d.n+(az===d.az?'':az[0]),k,m,s,c); if(!win||c<win.c) win={c,s} }
      if(d.w) win.c+=d.w[1]*6*(mid-d.w[0])**2; if(d.live) win.c-=.35*d.live*rank(k,m); if(m!==d.bars[0]) win.c+=.25; for(const v of secs) if(v>T0(k)+.6&&v<T0(e)-.6) win.c+=d.last?0:4; C.set(key(i,k,m),win) }}
  const turn=(a,b)=>{const da=hypot(a.az[1]-b.az[0],a.el[1]-b.el[0]),r=abs(log(a.px[1]/b.px[0])); let c=0; if(da<50&&r<.5) c+=1.9*(1-da/50)*(1-r/.5)+(da<28?.5:0); if(a.px[1]>600&&b.px[0]>600) c+=.8; if(da>165) c+=.4; return c};                // a cut needs a clearly different angle or size
  const memo=new Map(), BAD={c:1e6,next:null}, need=[...new Set(SHOTS.map((d,i)=>d.must===1?100+i:d.must).filter(Boolean))].map(g=>I.reduce((m,i)=>m|((SHOTS[i].must===1?100+i:SHOTS[i].must)===g?1<<i:0),0)), fin=(set,n)=>n<10||n>13?BAD:{c:.4*(n-12)**2+need.reduce((a,g)=>a+(set&g?0:3),0),next:null};
  // cheapest way through the bars from unit k on. After the two opening shots no wide shot comes third, and the first close look at him must not wait longer than a third of the film
  const CLOSE=I.reduce((m,i)=>m|(SHOTS[i].px[1]>=600?1<<i:0),0);
  function best(k,set,last,lm,cnt){ if(k===nb) return fin(set,cnt); if(cnt>=13) return BAD; const K=((set*32+last+1)*4+lm)*64+k, mk=memo.get(K); if(mk) return mk; let r=BAD; const from=last>=0?C.get(key(last,k-lm,lm)).s:null;
    for(const i of I){ if(set&(1<<i)||(SHOTS[i].second?cnt!==1:cnt===1&&nb>=14)) continue; for(let m=1;m<=3&&k+m<=nb;m++){const q=C.get(key(i,k,m)); if(!q) continue; const n=best(k+m,set|(1<<i),i,m,cnt+1), c=q.c+(from?turn(from,q.s):0)+(cnt===2&&q.s.d.px[0]<320?4:0)+(!((set|(1<<i))&CLOSE)&&T0(k+m)>END*.33?2:0)+n.c; if(c<r.c) r={c,next:{i,k,m,az:q.s.d.whole?null:q.s.az},n}} } memo.set(K,r); return r}
  let plan=[]; if(!data.shots && nb>=10){const b0=best(0,0,-1,0,0); plan.cost=b0.c; for(let r=b0;r&&r.next;r=r.n) plan.push(r.next)}
  if(!plan.length||plan.reduce((a,p)=>a+p.m,0)<nb){ plan=[]; const per=max(1,round(nb/11)); let k=0,i=0; while(k<nb){const left=nb-k, lastOne=left<=per+1, m=lastOne?left:per; plan.push({i:lastOne?SHOTS.length-1:i%(SHOTS.length-1),k,m}); i++; k+=m} }      // odd data: simply run through the list

  /* match the cuts: both sides show him at the same place of the picture */
  // Keep the approved running order while still solving each moving lens
  // against the new performance. Cut halfway between two video samples.
  if(data.shots){
    plan=data.shots.map(({name,frame},k)=>{
      const i=SHOTS.findIndex(d=>d.n===name);
      if(i<0||!Number.isInteger(frame)||(k&&frame<=data.shots[k-1].frame))throw Error('Bad shot '+name);
      return {i,k,m:1,frame};
    });
  }
  const list=plan.map((p,j)=>{
    if(!data.shots)return place(SHOTS[p.i],p.k,p.m,p.az||undefined);
    const d=SHOTS[p.i],s=place({...d,whole:null},p.k,1);
    s.d=d;s.t0=j?(p.frame-.5)/FPS:0;s.t1=j+1<plan.length?(plan[j+1].frame-.5)/FPS:END;
    s.first=j===0;s.last=j===plan.length-1;
    if(d.whole){
      // Start over the body so the six tuners clear the bottom tab.
      s.d={...d,az:[-79,-43],el:[61,14],roll:[-8,0],ap:[1.5,62],e:[1.12,.35]};
      s.az=s.d.az.slice();s.el=s.d.el.slice();s.roll=s.d.roll.slice();
      const w=(ctx.aimHeight && data.rehearsalOpening) || data.opening || wholePose(s,s.t0,false);s.px[0]=w.px*.79;s.at[0]=[w.at[0],w.at[1]-.06];s.roll[0]=w.roll;s.az[0]=w.az;s.el[0]=w.el;s.hold={end:false,q:w.q}}
    if(s.last)s.hold0=clamp((data.notes.at(-1).t-s.t0)/(s.t1-s.t0)-.055,0,.5);
    // Keep detail but give high-speed string crossings room in the portrait frame.
    if(d.n==='hero'){s.el=[5,4];s.az=[69,84];s.px=[465,500]}
    if(d.n==='closeB'){s.az=[66,52];s.el=[9,7];s.px=[405,400]}
    if(d.n==='behind')s.az=[-111,-99];
    if(d.n==='orbit')s.az=[64,108];
    if(d.n==='high')s.az=[58,82];
    if(d.n==='macro')s.az=[44,22];
    return s;
  }); for(let j=0;j+1<list.length;j++){const a=list[j],b=list[j+1],fa=a.d.whole==='out',fb=b.d.whole==='in'; const m=[0,1].map(c=>fa?a.at[1][c]:fb?b.at[0][c]:mix(a.at[1][c],b.at[0][c],.5)); a.at[1]=m; b.at[0]=m.slice()}
  const place2=(s,t)=>{const p=par(s,t),a=[0,0,0],b=[0,0,0],h=[0,0,0]; knot(s.q,s,t,a); knot(s.qp,s,t,b); const v=dirOf(p.az,p.el),c=b.map((x,k)=>x+v[k]*p.D); c[1]=lift(c); const x=a.map((z,k)=>z-c[k]),l=hypot(...x),A=axes(x.map(z=>z/l),p.a,p.b,p.roll); samp(CH,t,h); const X=h.map((z,k)=>z-c[k]),z=A[6]*X[0]+A[7]*X[1]+A[8]*X[2]; return [.5+.5*(A[0]*X[0]+A[1]*X[1]+A[2]*X[2])/z/p.tx,.5-.5*(A[3]*X[0]+A[4]*X[1]+A[5]*X[2])/z/p.ty]};
  for(let r=0;r<3;r++){ if(r) for(let j=0;j+1<list.length;j++){const a=list[j],b=list[j+1],fa=a.d.whole==='out',fb=b.d.whole==='in',p=place2(a,a.t1-.001),q=place2(b,b.t0+.001); for(const c of [0,1]){const e=p[c]-q[c],lim=c?[.38,.62]:[.30,.66]; if(!fa) a.at[1][c]=clamp(a.at[1][c]-e*(fb?1:.5),...lim); if(!fb) b.at[0][c]=clamp(b.at[0][c]+e*(fa?1:.5),...lim)}} for(const s of list) solveShot(s,15,r<2?2:4) }
  for(const s of list){ for(let k=0;k<14&&!s.d.whole&&(s.viol>1.5||s.speed>2300||s.acc>12000);k++){s.px=s.px.map(v=>v*.94); solveShot(s)} }          // too wild for this lens: step back a little

  /* landings that shake the camera a little */
  const hits=[]; { const c=(data.moves||[]).filter(m=>['hop','leap','flip','spin'].includes(m.type)).map(m=>({t:m.t1,p:clamp(((m.h||1)-.9)/2.6,0,1)*.65+.35*clamp((m.power||0)/1.1,0,1)})), lim=c.map(q=>q.p).sort((a,b)=>b-a)[floor(c.length*.22)]||1; for(const q of c) if(q.p>=lim&&q.p>.3) hits.push(q) }
  const dip=x=>x<=0?0:x*x*exp(2-2*x), bump=t=>{let y=0; for(const q of hits){const d=t-q.t; if(d>0&&d<1.4) y-=q.p*(dip(d/.075)-.42*dip(d/.19))} return y};                // unit 1 = the full dip; starts without a kink, swings back once
  const drift=(t,k)=>.55*sin(t*.83+k*2.1)+.3*sin(t*1.37+k*4.7+1)+.15*sin(t*2.29+k*1.3+2);

  const shots=list.map((s,i)=>({i,name:s.d.n,t0:s.t0,t1:s.t1,bar:s.k,bars:s.m,px:s.px.map(round),az:s.az.map(round),el:s.el.map(round)}));
  // The rehearsal uses a state-only stand-in. Change the final edit after
  // solving all 13 paths so no neighbouring shot or shoe strike shifts.
  const take=!!(ctx.guy?.update && data.shots);
  if(take)for(let i=1;i<shots.length;i++){
    const frame=danceCuts(shots[i].name,plan[i].frame);
    if(frame!==plan[i].frame){
      plan[i].frame=frame;
      shots[i-1].t1=shots[i].t0=(frame-.5)/FPS;
    }
  }
  const find=t=>{let i=0; while(i+1<shots.length&&t>=shots[i+1].t0) i++; return i};
  const q=[0,0,0],qp=[0,0,0],ch=[0,0,0],ax=new Float64Array(9);
  const detail=closeLens(B,CH,F,NS,take);
  function at(t,ref=t){                                                                              // ref: the frame's own time, if t is one of its motion-blur samples
    const si=find(ref),s=list[si],p=par(s,t),d=s.d,m=p.px/TALL; knot(s.q,s,t,q); knot(s.qp,s,t,qp); const v=dirOf(p.az,p.el),hh=.0024*p.D,c=[0,1,2].map(k=>qp[k]+v[k]*p.D+hh*drift(t,k+si)); c[1]=lift(c)+bump(t)*6/m;
    const x=[q[0]-c[0],q[1]-c[1],q[2]-c[2]],l=hypot(...x); axes(x.map(k=>k/l),p.a+.0016*p.tx*drift(t*1.1,7+si),p.b+.0016*p.ty*drift(t*1.1,9+si)+bump(t)*3/H*2*p.ty,p.roll+.0011*drift(t*.9,5+si),ax); samp(CHs,t,ch);
    // focus: the front of his chest and face, a quarter of a centimetre before the middle of his body
    let foc=(ch[0]-c[0])*ax[6]+(ch[1]-c[1])*ax[7]+(ch[2]-c[2])*ax[8]-.26; if(d.rack){const k=1-sstep(.02,.34,p.u); foc*=mix(1,d.rack,k)}
    const ap=d.ap?mix(d.ap[0],d.ap[1],p.e):clamp(3.4*foc,48,96);
    // Clear the headstock below the tab during the initial push-in.
    const extra=inset ? .215*(1-sstep(.47,2.38,t)):0;
    const lens=extra?2*atan((1+extra)*tan(p.fov*RAD/2))/RAD:p.fov;
    return detail({pos:new THREE.Vector3(...c),target:new THREE.Vector3(c[0]+ax[6]*foc,c[1]+ax[7]*foc,c[2]+ax[8]*foc),roll:p.roll+.0011*drift(t*.9,5+si),fov:lens,focus:foc,aperture:ap,maxBlur:d.mb||46,exposure:d.ex||1,bloom:d.bl||.6,vignette:d.vg||.36,shot:si,name:d.n,u:p.u},t)}

  function report(fps=60){ /* checks the whole film the way a viewer sees it */ const O=[]; let prev=null; for(const [si,s] of list.entries()){ const r={i:si,name:s.d.n,t0:+s.t0.toFixed(3),t1:+s.t1.toFixed(3),viol:+s.viol.toFixed(1),speed:round(s.speed),acc:round(s.acc),px:[1e9,0],x:[1e9,0],y:[1e9,0],feet:[1e9,0],focus:0,minY:1e9,low:0,blocked:0,whole:0,pan:0,v:0,a:0,n:0}; let pv=null,pp=null; const f0=ceil(s.t0*fps-1e-6);
      for(let i=f0;i/fps<s.t1-1e-6;i++){const t=i/fps,c=at(t),j=min(NS-1,round(t*SR)),ty=tan(c.fov*RAD/2),tx=ty*ASP,p=[c.pos.x,c.pos.y,c.pos.z],fw=c.target.clone().sub(c.pos).normalize(),A=axes2(fw,c.roll); const pr=P=>{const X=P.map((v,k)=>v-p[k]),z=A[6]*X[0]+A[7]*X[1]+A[8]*X[2]; return [W/2+(A[0]*X[0]+A[1]*X[1]+A[2]*X[2])/z/tx*W/2,H/2+inset-(A[3]*X[0]+A[4]*X[1]+A[5]*X[2])/z/ty*H/2,z]};
        const ft=[0,1,2].map(k=>F[3*j+k]),tp=[0,1,2].map(k=>TP[3*j+k]),hd=ft.map((v,k)=>mix(v,tp[k],.857)),md=ft.map((v,k)=>mix(v,tp[k],.46)),cc=[0,1,2].map(k=>CH[3*j+k]); const a=pr(ft),b=pr(hd),m=pr(md),e=pr(cc),S=H/2/ty; const X0=min(a[0]-.45*S/a[2],b[0]-.55*S/b[2],m[0]-.95*S/m[2]),X1=max(a[0]+.45*S/a[2],b[0]+.55*S/b[2],m[0]+.95*S/m[2]),Y0=min(b[1]-.48*S/b[2],a[1]-.2*S/a[2]),Y1=max(a[1]+.05*S/a[2],b[1]+.48*S/b[2]); const tall=TALL*S/m[2];
        r.n++; r.px=[min(r.px[0],tall),max(r.px[1],tall)]; r.x=[min(r.x[0],X0/W),max(r.x[1],X1/W)]; r.y=[min(r.y[0],Y0/H),max(r.y[1],Y1/H)]; if(!s.d.rack||c.u>.35) r.focus=max(r.focus,abs(e[2]-c.focus-.26)); r.minY=min(r.minY,p[1]); if(p[1]<1.9&&abs(p[2])<spread(p[0])+4&&p[0]>-3&&p[0]<85) r.low++; if(p[1]<.3||(inBody(p[0],p[2])&&p[1]<.6)) r.low++; if([ft.map((v,k)=>k===1?v+.1:v),md,hd].some(P=>hit(p,P))) r.blocked++;
        let ok=true; for(const P of [...OUT.map(o=>[o[0],0,o[1]]),...HEAD.map(o=>[o[0],0,o[1]])]){const z=pr(P); if(z[2]<1||z[0]<0||z[0]>W||z[1]<(inset?428:0)||z[1]>H){ok=false;break}} if(ok) r.whole+=1/fps;
        const V=pp?p.map((v,k)=>(v-pp[k])*fps):null; if(V){const k=S/m[2]; r.v=max(r.v,hypot(...V)); if(pv) r.a=max(r.a,hypot(...V.map((v,k)=>(v-pv[k])*fps)))} pv=V; pp=p; if(i===f0&&prev) r.cut=[round(e[0]-prev[0]),round(e[1]-prev[1])]; var last=e } prev=last; O.push(r) } return O }
  const axes2=(f,roll)=>{const h=hypot(f.x,f.z)||1e-9,rx=-f.z/h,rz=f.x/h,ux=-rz*f.y,uy=rz*f.x-rx*f.z,uz=rx*f.y,c=cos(roll),s=sin(roll); return [rx*c+ux*s,uy*s,rz*c+uz*s,ux*c-rx*s,uy*c,uz*c-rz*s,f.x,f.y,f.z]};
  // a free view of him at time t, for scouting angles: o={az,el,px,fov,at:[x,y],roll,ap}
  function view(t,o){const ty=tan(o.fov*RAD/2),tx=ty*ASP,D=H/2/ty/(o.px/TALL),v=dirOf(o.az*RAD,o.el*RAD),b=samp(B,t,[0,0,0]),c=[0,1,2].map(k=>b[k]+v[k]*D); c[1]=lift(c); const x=[0,1,2].map(k=>b[k]-c[k]),l=hypot(...x),A=axes(x.map(k=>k/l),(2*o.at[0]-1)*tx,(1-2*o.at[1])*ty,(o.roll||0)*RAD),h=samp(CH,t,[0,0,0]),f=(h[0]-c[0])*A[6]+(h[1]-c[1])*A[7]+(h[2]-c[2])*A[8]; return {pos:new THREE.Vector3(...c),target:new THREE.Vector3(c[0]+A[6]*f,c[1]+A[7]*f,c[2]+A[8]*f),roll:(o.roll||0)*RAD,fov:o.fov,focus:f,aperture:o.ap||clamp(3.4*f,48,96),maxBlur:46,exposure:1,bloom:.6,vignette:.36,shot:0,name:'scout'}}
  const apply=(cam,t)=>{const c=typeof t=='number'?at(t):t; cam.position.copy(c.pos); cam.up.set(0,1,0); cam.lookAt(c.target); if(c.roll) cam.rotateZ(c.roll); cam.fov=c.fov; cam.near=max(.4,c.focus*.04); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return c};
  return {at,shots,report,apply,view,cost:plan.cost,list,guy,plan,track:{F,TP,B,CH,SR,NS}};
}
