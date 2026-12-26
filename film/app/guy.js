import {makeRelay} from './relay.js';
import {makeTap} from './tap.js';
import {makeSkate} from './skate.js';
import {encore} from './encore.js';
// The doll's performance: createGuy(ctx) -> {group, bones, state(t), update(t), film}. Everything is a pure function of time.
//  1 plan     data.moves -> ground periods and flights: where each sole stands, when it lifts, steps, glides; yaw; pelvis path (C1 keys, true ballistics)
//  2 poses    silhouettes keyed on that plan: anticipation, take-off, air, reach, contact, squash, rebound, groove styles, faces
//  3 springs  run once over the whole film at 120 Hz: drag and follow-through of spine, head and arms, gaze, blinks, hair chains
//  4 solve    forward kinematics + two-bone IK in world centimetres -> bone matrices (soles and hands exactly on the strings)
// Pose tables are in degrees and doll centimetres, seen from the limb: x = outward from the body, y = up, z = forward.
// state(t) -> {pos Vector3 midpoint between the soles (in the air: the ballistic path between the two landings), grounded, type, move (the object from data.moves), index, u 0..1, vel Vector3 cm/s,
//   head Vector3 centre of the skull, yaw radians (0 = towards +Z, + = towards +X), contacts [{s 0..5, x, y, z, w 0..1}] (y = string surface under the sole, dipped by .06*w),
//   haul null | {s, x, y, z} centre of the string between his fists, next null | {t, x, y, z} the coming landing}. Fresh objects every call, about .01 ms.
// Optional move fields: run.path [[x,s] per step], haul.peak, spin.turns / dir, flip.dir (1 forwards, -1 backwards), slide.ease 'out' (enters at full speed), pose (name of an AIRPOSE for a jump).
// Face: the neutral lids of the doll hang, so awake eyes are blink_* of about -.45 (down to -.8 in the air) and smile may reach 1.25. Blinks last .12 s, 2.2 s apart or more, never in a jump or a pull; strain only while a string is held out (.6 at the peak).
// Head: its own turning is limited to about 500 deg/s (free in a headbang; in a spin it spots the lens and whips round; in a flip the whole body turns).
// ctx: {data, loadGLB, scene?, guyURL?, playToCamera?}. Unless playToCamera is false he turns and looks towards the film camera that app/director.js plans for him.
import * as THREE from 'three';
import {stringY,stringZ,stringR} from './core.js';

const {sin,cos,abs,min,max,sqrt,exp,hypot,atan2,asin,floor,round,sign,tanh,pow,PI}=Math, TAU=2*PI, DEG=PI/180, SQ=Math.SQRT1_2, K=.1, HZ=120;
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v, lerp=(a,b,k)=>a+(b-a)*k, ss=(a,b,v)=>{v=clamp((v-a)/(b-a));return v*v*(3-2*v)}, s5=(a,b,v)=>{v=clamp((v-a)/(b-a));return v*v*v*(v*(v*6-15)+10)}, wrap=a=>a-TAU*round(a/TAU), softp=(v,k)=>v>8*k?v:v<-8*k?0:k*Math.log(1+exp(v/k));
const rnd=(a,b=0)=>{let h=Math.imul((a|0)+1,374761393)^Math.imul((b|0)+7,668265263);h=Math.imul(h^(h>>>13),1274126177);h^=h>>>16;return (h>>>0)/4294967296};
const noise=(t,s)=>{const i=floor(t),f=t-i,u=f*f*f*(f*(f*6-15)+10);return lerp(rnd(i,s),rnd(i+1,s),u)*2-1};
// vectors [x,y,z], quaternions [x,y,z,w], 3x3 matrices row by row
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k], sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k], dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], len=a=>hypot(a[0],a[1],a[2]), unit=a=>{const l=len(a)||1e-9;return [a[0]/l,a[1]/l,a[2]/l]}, mix=(a,b,k)=>[lerp(a[0],b[0],k),lerp(a[1],b[1],k),lerp(a[2],b[2],k)], perp=(v,d)=>add(v,d,-dot(v,d));
const qm=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]], qc=q=>[-q[0],-q[1],-q[2],q[3]], qa=(u,a)=>{const s=sin(a/2);return [u[0]*s,u[1]*s,u[2]*s,cos(a/2)]}, rx=a=>[sin(a/2),0,0,cos(a/2)], ry=a=>[0,sin(a/2),0,cos(a/2)], rz=a=>[0,0,sin(a/2),cos(a/2)];
const qv=(q,v)=>{const [x,y,z,w]=q,a=2*(y*v[2]-z*v[1]),b=2*(z*v[0]-x*v[2]),c=2*(x*v[1]-y*v[0]);return [v[0]+w*a+y*c-z*b,v[1]+w*b+z*a-x*c,v[2]+w*c+x*b-y*a]};
const qn=q=>{const l=hypot(q[0],q[1],q[2],q[3])||1;return [q[0]/l,q[1]/l,q[2]/l,q[3]/l]}, qs=(a,b,k)=>{let d=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3],s=1;if(d<0){d=-d;s=-1}if(d>.9995)return qn([0,1,2,3].map(i=>lerp(a[i],b[i]*s,k)));const o=Math.acos(min(1,d)),n=sin(o),p=sin((1-k)*o)/n,r=sin(k*o)/n*s;return [a[0]*p+b[0]*r,a[1]*p+b[1]*r,a[2]*p+b[2]*r,a[3]*p+b[3]*r]};
const q2=(a,b)=>{const d=dot(a,b);if(d<-.99999){const p=unit(cross(abs(a[0])<.8?[1,0,0]:[0,1,0],a));return [p[0],p[1],p[2],0]}const c=cross(a,b);return qn([c[0],c[1],c[2],1+d])};     // smallest turn a -> b
const qbase=(X,Y,Z)=>{const a=X[0],b=Y[0],c=Z[0],d=X[1],e=Y[1],f=Z[1],g=X[2],h=Y[2],i=Z[2],t=a+e+i;let s;if(t>0){s=.5/sqrt(t+1);return [(h-f)*s,(c-g)*s,(d-b)*s,.25/s]}if(a>e&&a>i){s=2*sqrt(1+a-e-i);return [.25*s,(b+d)/s,(c+g)/s,(h-f)/s]}if(e>i){s=2*sqrt(1+e-a-i);return [(b+d)/s,.25*s,(f+h)/s,(c-g)/s]}s=2*sqrt(1+i-a-e);return [(c+g)/s,(f+h)/s,.25*s,(d-b)/s]};
const frameQ=(a,n)=>qbase(a,n,cross(a,n)), pairQ=(a,n,a0,n0)=>qm(frameQ(a,n),qc(frameQ(a0,n0)));                        // turn that carries the pair (a0,n0) onto (a,n)
const twist=(q,u)=>wrap(2*atan2(q[0]*u[0]+q[1]*u[1]+q[2]*u[2],q[3]));
const mq=([x,y,z,w])=>[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)], mv=(m,v)=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];
// rotation q after a volume-true stretch k along the rest axis u
const lin=(q,u,k=1)=>{const m=mq(q);if(abs(k-1)<1e-6)return m;const w=1/sqrt(k),e=k-w,o=[];for(let r=0;r<3;r++){const p=m[r*3]*u[0]+m[r*3+1]*u[1]+m[r*3+2]*u[2];for(let c=0;c<3;c++)o.push(m[r*3+c]*w+p*u[c]*e)}return o};

// ------------------------------------------------------------------------------------------------ keyed curves: Hermite, missing slopes never overshoot
class Track{
  constructor(keys){ const T=this.T=[],V=this.V=[],M=this.M=[]; for(const k of keys.slice().sort((a,b)=>a[0]-b[0])){ const n=T.length; if(n&&k[0]-T[n-1]<2e-4){V[n-1]=k[1];if(k[2]!=null)M[n-1]=k[2];continue} T.push(k[0]);V.push(k[1]);M.push(k[2]??null)} slopes(T,V,M) }
  i(t){const T=this.T;let a=0,b=T.length-1;while(b-a>1){const m=(a+b)>>1;if(T[m]>t)b=m;else a=m}return a}
  at(t){const {T,V,M}=this,n=T.length;if(n<2||t<=T[0])return V[0];if(t>=T[n-1])return V[n-1];const i=this.i(t),h=T[i+1]-T[i],u=(t-T[i])/h,w=1-u;return V[i]*(1+2*u)*w*w+V[i+1]*u*u*(3-2*u)+h*(M[i]*u*w*w-M[i+1]*u*u*w)}
  vel(t){const {T,V,M}=this,n=T.length;if(n<2||t<T[0]||t>T[n-1])return 0;const i=this.i(t),h=T[i+1]-T[i],u=(t-T[i])/h;return 6*u*(1-u)*(V[i+1]-V[i])/h+M[i]*(1-u)*(1-3*u)+M[i+1]*u*(3*u-2)}
}
function slopes(T,V,M){ const n=T.length; for(let i=0;i<n;i++){ if(M[i]!==null) continue; if(!i||i===n-1){M[i]=0;continue} const a=T[i]-T[i-1],b=T[i+1]-T[i],p=(V[i]-V[i-1])/a,q=(V[i+1]-V[i])/b; M[i]=p*q<=0?0:3*(a+b)/((2*b+a)/p+(b+2*a)/q) } }
// keys with priorities {t,v,m,pr}: a weaker key gives way to a stronger one closer than gap
const settle=(keys,gap=.034)=>{const o=[];for(const k of keys.slice().sort((a,b)=>b.pr-a.pr||a.t-b.t)) if(!o.some(q=>abs(q.t-k.t)<gap)) o.push(k);return o.sort((a,b)=>a.t-b.t)};
const track=(keys,gap,room=.35)=>{ const K=settle(keys,gap); K.forEach((k,i)=>{ if(k.m==null) return; for(const q of [K[i-1],K[i+1]]) if(q){const h=abs(q.t-k.t),m=(3*abs(q.v-k.v)+room)/h; k.m=clamp(k.m,-m,m)} }); return new Track(K.map(k=>[k.t,k.v,k.m])) };       // given slopes may overshoot the next key by a hair only

// ------------------------------------------------------------------------------------------------ pose channels
const N0=['hP','hR','hY','sP','sR','sY','cP','cR','cY','dP','dR','dY','lx','lz','ST'], C0={}; N0.forEach((n,i)=>C0[n]=i);   // pelvis, spine, chest, head: Pitch (+ forward), Roll (+ to his left), Yaw (+ to his left); world lean; stretch %
const AL=15, AR=24, LL=33, LR=37, FACE=['mo','sm','st','ck','bu','bd'], FC=41; FACE.forEach((n,i)=>C0[n]=FC+i); C0.gw=47;
const RK=48, HY=49, HP=50, HR=51, EX=52, EY=53, BL=54, OL=55, OR=58, NC=61; C0.rk=RK;                        // filled by the springs: head yaw from chest, head pitch and roll, eyes, blink, hand drag
// wrist from shoulder | where the elbow points | thumb-in roll (0 thumb up, 90 palm down), wrist bend, finger curl
const A={
  relax:[2.9,-7.1,1.7,.8,-.1,-.7,15,6,38], loose:[3.6,-6.1,3.2,.9,-.2,-.6,28,4,42], ready:[4.6,-4.3,4.4,.9,-.5,-.3,45,-6,24], pump:[3.5,-3.4,5.2,.9,-.6,-.3,10,0,95], back:[3.8,-4.9,-4.9,.7,.5,-.6,20,-14,30], backWide:[5.6,-3.6,-3.9,.5,.4,-.8,30,-14,20],
  wide:[7.6,-.6,1.3,.1,-.8,-.5,72,-16,8], wideUp:[7.0,2.7,1.5,.2,-.8,-.5,55,-14,8], wideLow:[6.6,-4.1,1.6,.3,-.2,-.9,60,-18,10], vee:[5.5,5.6,.8,.6,-.6,-.4,8,-8,10], fist:[5.4,5.0,2.2,.9,-.4,-.2,0,0,108], fistHigh:[4.9,6.6,1.4,.9,-.3,0,-10,0,108],
  fwd:[3.2,-.2,7.1,.9,-.7,0,60,-6,20], fwdUp:[4.2,1.5,6.6,.7,-.8,0,50,-10,12], fwdLow:[3.0,-3.4,6.3,.9,-.5,-.2,70,-10,20], out:[6.4,1.6,4.4,.4,-.9,-.2,65,-10,10], hang:[4.8,-5.8,-1.6,.6,.1,-.8,30,-10,22], chestIn:[.6,-2.2,4.6,1,-.5,.1,40,8,80], crown:[4.3,6.4,.6,1,-.2,.1,20,-20,20]};
const ARM0=[SQ,-SQ,0], elbowRef=a=>qv(q2(ARM0,a),[0,0,-1]);                                // a = unit shoulder -> wrist (outward x); rest: arm 45 degrees out, elbow to the back
for(const k in A){ A[k]=swivel(A[k]) } function swivel(v){ const a=unit(v),e=elbowRef(a),p=unit(perp([v[3],v[4],v[5]],a)); return [v[0],v[1],v[2],atan2(dot(cross(e,p),a),dot(e,p))/DEG,0,0,v[6],v[7],v[8]] }
const pose=(o,base)=>{const p=base?base.slice():new Float64Array(NC); if(!base){p.set(A.relax,AL);p.set(A.relax,AR);p.set([4,4,12,8],LL);p.set([4,4,12,8],LR);p[C0.gw]=1} for(const k in o){const v=o[k]; if(k==='L')p.set(v[4]||v[5]?swivel(v):v,AL); else if(k==='R')p.set(v[4]||v[5]?swivel(v):v,AR); else if(k==='l')p.set(v,LL); else if(k==='r')p.set(v,LR); else p[C0[k]]=v} return p};
const E2=[-SQ,-SQ,0], toArc=(o,i)=>{const v=[o[i],o[i+1],o[i+2]],r=len(v)||1e-6,a=mul(v,1/r),d=clamp(dot(a,ARM0),-1,1),th=Math.acos(d),t=perp(a,ARM0),n=len(t)||1,k=th/n;o[i]=k*t[2];o[i+1]=k*dot(t,E2);o[i+2]=r}, fromArc=(o,i)=>{const p=o[i],q=o[i+1],r=o[i+2],th=hypot(p,q),c=cos(th),s=th>1e-6?sin(th)/th:1;o[i]=r*(c*SQ-s*q*SQ);o[i+1]=r*(-c*SQ-s*q*SQ);o[i+2]=r*s*p};
const blend=(a,b,k)=>{const o=new Float64Array(NC);for(let i=0;i<NC;i++)o[i]=lerp(a[i],b[i],k);return o};
const ODD=[C0.hR,C0.hY,C0.sR,C0.sY,C0.cR,C0.cY,C0.dR,C0.dY];
const flipSide=p=>{const o=p.slice();o.set(p.subarray(AR,AR+9),AL);o.set(p.subarray(AL,AL+9),AR);o.set(p.subarray(LR,LR+4),LL);o.set(p.subarray(LL,LL+4),LR);for(const i of ODD)o[i]=-p[i];return o};
const nudge=(p,seed,k=1)=>{const o=p.slice(),r=i=>(rnd(seed,i)*2-1)*k;for(let j=0;j<3;j++){o[AL+j]+=.45*r(j);o[AR+j]+=.45*r(j+3)}o[C0.dR]+=3*r(7);o[C0.cR]+=2*r(8);o[C0.sY]+=2*r(9);return o};
// in the air: l / r = [thigh forward, thigh out, knee, toes down]. Written with the left side leading.
const AIRPOSE={
  skip:   {l:[46,8,66,22],r:[8,8,48,40],L:[4.6,-4.2,3.4,.9,-.3,-.5,35,-6,24],R:[5.4,-2.2,3.6,.8,-.6,-.4,50,-8,18],hP:6,sP:3,cP:0,ST:1,mo:.15,sm:.7,bu:.2},
  hopIn:  {l:[58,14,92,30],r:[48,12,84,34],L:[6.0,-.6,2.6,.4,-.8,-.4,55,-10,14],R:[6.3,.2,2.2,.4,-.8,-.4,55,-10,14],hP:6,sP:8,cP:4,ST:0,sm:.8,mo:.2,bu:.3},
  kickS:  {l:[14,8,34,30],r:[-26,10,78,46],L:[5.6,-1.6,3.6,.7,-.6,-.4,45,-8,18],R:[6.4,-.8,-1.8,.3,-.6,-.6,50,-12,16],hP:8,sP:-3,cP:-5,ST:2,sm:.8,mo:.25,bu:.3},
  tuck:   {l:[96,16,118,30],r:[84,14,108,34],L:[6.6,2.0,2.4,.3,-.8,-.4,55,-14,10],R:[6.2,3.0,2.4,.3,-.8,-.4,55,-14,10],hP:4,sP:16,cP:9,dP:-4,ST:-3,sm:.9,ck:.5,mo:.45,bu:.4},
  scissor:{l:[74,4,22,18],r:[-46,8,30,48],L:[5.0,-1.4,-5.6,.6,.4,-.7,30,-14,20],R:[4.0,1.2,6.7,.9,-.7,0,45,-10,14],hP:6,hR:-6,hY:-16,sP:-3,sY:10,cP:-7,cR:7,cY:13,dP:-6,ST:3,sm:.9,mo:.55,bu:.5},
  star:   {l:[8,46,8,40],r:[6,44,10,40],L:[6.4,4.7,.5,.4,-.8,-.4,40,-12,6],R:[6.2,4.9,.5,.4,-.8,-.4,40,-12,6],hP:-2,sP:-9,cP:-9,dP:-9,ST:4,sm:1,mo:.7,bu:.8},
  knee:   {l:[106,8,112,24],r:[-16,6,18,48],L:[4.2,-4.0,-5.2,.7,.5,-.6,20,-12,60],R:[5.0,5.9,1.9,.9,-.4,0,-10,0,108],hP:-2,hR:-8,sP:2,sR:4,cP:-6,cR:9,dP:-8,dR:-6,ST:4,sm:.9,mo:.6,bu:.5},
  kick:   {l:[20,8,30,24],r:[-36,12,104,46],L:[6.4,3.2,2.8,.4,-.8,-.4,45,-12,8],R:[6.9,1.2,-3.0,.2,-.6,-.7,45,-14,8],hP:14,hR:7,sP:-10,sR:-5,cP:-12,cR:-9,cY:-8,dP:-9,dR:6,ST:3,sm:1,mo:.45,bu:.35},
  arch:   {l:[-24,18,112,46],r:[-14,16,98,46],L:[5.0,6.1,-.8,.7,-.5,-.5,10,-10,10],R:[5.4,5.7,-.6,.7,-.5,-.5,10,-10,10],hP:10,sP:-13,cP:-15,dP:-12,ST:4,sm:.9,mo:.7,bu:.7},
  pike:   {l:[84,44,6,34],r:[80,42,10,34],L:[5.4,-2.2,5.6,.6,-.6,-.4,60,-6,10],R:[5.6,-1.8,5.4,.6,-.6,-.4,60,-6,10],hP:-10,sP:20,cP:14,dP:-12,ST:0,sm:1,mo:.8,bu:.8},
  fly:    {l:[62,6,40,20],r:[-54,8,22,50],L:[6.0,2.6,-4.4,.3,-.2,-.9,50,-14,10],R:[3.4,.7,7.3,.9,-.7,0,30,-6,100],hP:18,hR:-5,hY:-12,sP:-5,sY:9,cP:-9,cR:6,cY:12,dP:-12,ST:5,sm:.9,mo:.5,bu:.6},
  mill:   {l:[66,10,58,24],r:[-22,10,60,44],L:A.wideUp,R:A.wideLow,hP:4,sP:0,cP:-4,ST:3,mo:.8,bu:.9,sm:.5},
  ball:   {l:[122,14,132,34],r:[116,14,128,34],L:[3.0,-6.4,4.6,.9,-.1,-.3,30,10,70],R:[3.0,-6.4,4.6,.9,-.1,-.3,30,10,70],hP:8,sP:26,cP:18,dP:16,ST:-4,sm:.8,mo:.4,bu:.6,gw:.2},
  twirl:  {l:[10,-2,10,50],r:[34,2,84,46],L:[1.6,-1.6,5.0,1,-.5,.1,40,6,60],R:[1.4,-2.4,4.8,1,-.5,.1,40,6,60],hP:0,sP:-3,cP:-4,dP:-4,ST:6,sm:1,ck:.6,mo:.4,bu:.4,gw:.9}};
for(const k in AIRPOSE) AIRPOSE[k]=pose({mo:0,sm:0,...AIRPOSE[k]});
const STAND=pose({hP:5,sP:2,cP:0,L:A.loose,R:A.relax,sm:.5}), READY=pose({hP:12,sP:7,cP:3,dP:-4,L:A.ready,R:A.ready,sm:.5}), CROUCH=pose({hP:25,sP:12,cP:6,dP:-18,ST:-6,L:A.back,R:A.back,bd:.12,sm:.7}), PUSH=pose({hP:5,sP:-3,cP:-4,dP:-10,ST:8,L:A.fwdUp,R:A.fwdUp,bu:.6,mo:.35,sm:.7}),
  TOUCH=pose({hP:12,sP:3,cP:1,dP:8,ST:4,L:A.wideUp,R:A.wideUp,bu:.5,sm:.6,mo:.35}), SQUASH=pose({hP:25,sP:15,cP:11,dP:10,ST:-9,L:A.wideLow,R:A.wideLow,mo:.2,sm:.6}), REBOUND=pose({hP:3,sP:-3,cP:-4,dP:-6,ST:3,L:A.wide,R:A.wide,sm:.9,mo:.3,bu:.3}),
  SURF=pose({hP:17,sP:9,cP:4,hY:-10,sY:-8,cY:-12,hR:-5,cR:-4,dP:-6,dR:5,ST:-2,L:[7.5,1.4,2.2,.1,-.8,-.4,70,-18,6],R:[6.3,4.4,-1.0,.3,-.8,-.5,50,-16,6],sm:.8,mo:.35,bu:.3}), SURF2=pose({hP:13,sP:5,cP:0,hY:-10,sY:-6,cY:-8,hR:-6,cR:-5,dP:-8,dR:7,ST:1,L:[7.1,2.9,1.4,.1,-.8,-.4,70,-18,6],R:[7.0,1.6,-2.2,.3,-.6,-.7,55,-16,6],sm:1,mo:.5,ck:.5}),
  SKID=pose({hP:18,sP:12,cP:8,hY:6,sY:6,cY:8,dP:2,ST:-5,L:[5.6,5.0,2.6,.5,-.7,-.3,40,-14,8],R:[7.2,-2.2,-1.2,.2,-.4,-.8,60,-18,8],mo:.5,bu:.7,sm:.7}),
  GRAB=pose({hP:36,sP:18,cP:10,dP:-8,ST:-4,L:A.fwdLow,R:A.fwdLow,sm:1,mo:.45,bu:.75,gw:1}), HEAVE=pose({hP:-5,sP:-12,cP:-10,dP:-20,ST:5,L:A.fwdLow,R:A.fwdLow,st:1,bd:.62,mo:.42,sm:.2,bu:.12,gw:0}), HEAVE2=pose({hP:-9,sP:-15,cP:-12,dP:-27,ST:6,L:A.fwdLow,R:A.fwdLow,st:1,bd:.66,mo:.42,sm:.2,bu:.1,gw:0}), LETGO=pose({hP:-6,sP:-12,cP:-8,dP:6,ST:2,L:A.vee,R:A.wideUp,mo:.8,bu:1,sm:1,gw:.4});
const SHRUG=swivel([4.9,-3.4,4.6,.9,-.5,-.3,-40,-24,8]);
const STYLE={ // w = foot spread along the string, y = turn from the camera, low = how deep he stands, p = basic pose
  bob:{w:.54,y:18,low:.09,p:pose({hP:9,sP:4,cP:0,dP:0,L:[4.3,-4.3,5.0,.9,-.6,-.3,20,0,98],R:[4.4,-5.4,3.2,.9,-.3,-.5,25,4,60],sm:.65,mo:.10})}, headbang:{w:.86,y:24,low:.19,p:pose({hP:17,sP:10,cP:8,dP:6,L:[4.6,-3.9,4.6,.9,-.5,-.3,15,0,105],R:[6.0,4.4,2.9,.8,-.6,-.2,10,-6,100],rk:1,bd:.2,sm:.8,mo:.45,gw:.15})},
  airguitar:{w:.92,y:-16,low:.17,p:pose({hP:6,hR:5,sP:-9,cP:-12,cR:-10,dP:-2,dR:-6,L:[6.3,.9,4.2,.4,-.9,-.3,-62,-20,80],R:[-2.1,-4.6,5.0,1,.2,-.3,55,14,72],bd:.1,sm:.9,mo:.4,bu:.15,gw:.55})}, sway:{w:.52,y:14,low:.06,p:pose({hP:5,sP:0,cP:-4,dP:-4,L:[6.3,-2.9,2.6,.4,-.4,-.7,55,-16,14],R:[6.0,-3.6,2.4,.4,-.4,-.7,55,-16,14],sm:.8,bu:.35,mo:.15,gw:.6})},
  stomp:{w:.56,y:20,low:.09,p:pose({hP:12,sP:7,cP:4,dP:4,L:A.pump,R:A.pump,bd:.1,sm:.85,mo:.3})}, look:{w:.52,y:22,low:.12,p:pose({hP:20,sP:12,cP:6,dP:0,L:[4.2,-3.8,-3.4,.7,.5,-.6,20,-10,40],R:[2.4,6.4,4.6,1,-.2,.3,70,10,12],bu:.6,sm:.5})}, victory:{w:.66,y:8,low:.05,p:pose({hP:0,sP:-7,cP:-8,dP:-10,ST:3,L:A.fist,R:A.fistHigh,rk:1,sm:1,mo:.7,bu:.7,ck:.6})}};

// ------------------------------------------------------------------------------------------------ the film: plan, poses, springs, solver. R = rest positions of the bones (doll cm)
export function makeFilm(data,R,cam=null,light=false,hands=false){                                       // cam(t) -> {az,el} of the film camera, if known: he plays to it
  if(!data.moves||!data.moves.length) data={...data,moves:[{type:'groove',style:'bob',t0:0,t1:data.duration||10,x0:45,s0:2,x1:45,s1:2,power:.5}]};
  const relay=makeRelay(data),skate=makeSkate(data.moves),tap=makeTap(data);
  const J={}; for(const n in R) J[n]=mul(R[n],K);
  const SD=['L','R'], sg=[1,-1], UP=[0,1,0], FWD=[0,0,1], dur=data.duration;
  const oSp=sub(J.spine,J.hips), oCh=sub(J.chest,J.spine), oNk=sub(J.neck,J.chest), oHd=sub(J.head,J.neck);
  const arm=SD.map((s,i)=>{const a=sub(J['forearm_'+s],J['upperarm_'+s]),b=sub(J['hand_'+s],J['forearm_'+s]),d=unit(a),h=unit(cross(d,FWD)); return {o:sub(J['upperarm_'+s],J.chest),l1:len(a),l2:len(b),d,h,n:mul(h,sg[i]),c:cross(d,mul(h,sg[i]))}});       // d along, h elbow hinge, n palm normal, c finger curl axis
  const leg=SD.map(s=>{const a=sub(J['shin_'+s],J['thigh_'+s]),b=sub(J['foot_'+s],J['shin_'+s]); return {o:sub(J['thigh_'+s],J.hips),l1:len(a),l2:len(b),L:len(a)+len(b),a:unit(a),b:unit(b)}});
  const ANK=J.foot_L[1], TOE=[0,J.toe_L[1],J.toe_L[2]], HEEL=[0,0,-.066], GRIP=arm.map(a=>add(mul(a.d,.143),a.n,.052));
  const surf=(s,x)=>stringY(s,x)+stringR(s), onset=data.onsets||[], strong=data.hits&&data.hits.length?data.hits:onset.filter(o=>o[1]>.62);
  const cv=data.curves||{}, en=cv.energy||[1], emax=max(...en)*.8||1, energy=t=>{let v=0;for(const d of [-.12,0,.12])v+=en[clamp(round((t+d)*(cv.rate||60)),0,en.length-1)]||0;return clamp(v/3/emax)};
  const beats=data.beats&&data.beats.length>1?data.beats:[0,.6], per=(beats.at(-1)-beats[0])/(beats.length-1), beatPos=t=>{if(t<=beats[0])return (t-beats[0])/per;let a=0,b=beats.length-1;if(t>=beats[b])return b+(t-beats[b])/per;while(b-a>1){const m=(a+b)>>1;if(beats[m]>t)b=m;else a=m}return a+(t-beats[a])/(beats[a+1]-beats[a])}, beatT=n=>n<0?beats[0]+n*per:n>=beats.length?beats.at(-1)+(n-beats.length+1)*per:beats[n];
  const pulse=(ph,k=1.5)=>pow(.5+.5*cos(TAU*ph),k);

  // Pitch changes from the take. For fast bends the player pushes sideways
  // with the planted foot. The contact and the shoe use the same coordinates.
  function offset(points,t){
    if(t<=0)return 0;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i];
      if(t<=b[0])return lerp(a[1],b[1],ss(a[0],b[0],t));
    }
    return points.at(-1)[1];
  }
  function footBend(t,f){
    if(!data.notes)return 0;
    let a=0,b=data.notes.length-1;
    while(a<b){const m=(a+b+1)>>1;if(data.notes[m].t<=t)a=m;else b=m-1}
    const n=data.notes[a],d=t-n.t;
    if(n.haul||f.s!==n.s||d<0||t>=n.end||abs(n.x-f.x)>.66)return 0;
    const D=max(.024,min(f.e.b,n.end)-n.t),u=clamp(d/D);
    const beforeLift=ss(0,min(.046,D*.29),D-d);
    if(n.b){
      // Play the recorded rise under load, then let the wire spring back under the soles.
      const last=n.curve?.at(-1)?.[0]||0;
      const pitch=last?offset(n.curve, d*max(1,last/(.74*D))):n.b*ss(0,.57,u);
      return -min(.55,.268*pitch)*ss(0,.19,u)*beforeLift;
    }
    if(n.vib)return -.157*(.5-.5*cos(TAU*5.7*d))*beforeLift;
    if(n.curve)return -.072*offset(n.curve,d)*beforeLift;
    return 0;
  }
  // ---------------------------------------------------------------- 1a moves -> grounds gs[k] and flights as[k] (from gs[k] to gs[k+1])
  const FLY={hop:1,leap:1,flip:1,spin:1}, seq=[], gs=[], as=[];
  data.moves.forEach((m,i)=>{ if(!(m.t1>m.t0+1e-4)) return; if(m.t1-m.t0<.01&&!FLY[m.type]&&seq.length){ seq.at(-1).t1=m.t1; return } // Preserve the entry and exit keys for the surrounding jumps.
    // Inside a relay the separate hand and foot tracks replace these paths.
    const e={...m,type:m.path??m.type,i,src:m,power:clamp(m.power??.5,.1,1.2)};
    if(!data.notes&&m.type==='groove'&&m.style==='victory'&&m.t1-m.t0>.62){ let t=m.t0,q=0; for(let n=Math.ceil(beatPos(m.t0+.40));beatT(n)<m.t1-.5&&q<2;n++,q++){const b=beatT(n),T=.29; seq.push({...e,t0:t,t1:b-T}); seq.push({...e,type:'hop',t0:b-T,t1:b,h:.85-.25*q,cheer:1}); t=b} seq.push({...e,t0:t,t1:m.t1}) } else seq.push(e) });
  { let g=null; const G=(a,x,s)=>({a,b:a,x,s,ms:[]});
    for(const m of seq){ if(FLY[m.type]){ if(!g) g=G(as.length?as.at(-1).b:m.t0,m.x0,m.s0); const T=m.t1-m.t0, off=g.ms.length&&g.ms.at(-1).type==='haul'?min(.06,.2*T):0; g.b=data.notes?m.t0:as.length?max(m.t0+off,min(g.a+.055,m.t0+.35*T)):m.t0+off; gs.push(g); as.push({m,a:g.b,b:m.t1,T:m.t1-g.b}); g=null } else { if(!g) g=G(m.t0,m.x0,m.s0); g.ms.push(m); g.b=m.t1 } }
    if(!g){const m=seq.at(-1); g=G(m.t1,m.x1,m.s1)} g.b=max(g.b,dur)+3; gs.push(g); }
  { const g=gs[0],m=g.ms[0],t=min(g.a,0)-3; g.a=t; if(m&&m.type==='groove') g.ms[0]={...m,t0:t}; else if(m) g.ms.unshift({type:'groove',style:'bob',t0:t,t1:m.t0,x0:m.x0,s0:m.s0,x1:m.x0,s1:m.s0,power:.5,pre:1,i:-1}) }
  gs.forEach((g,k)=>g.k=k); as.forEach((a,k)=>a.k=k);

  // ---------------------------------------------------------------- 1b who faces where, which silhouette, which stance
  const camAt=t=>cam?cam(clamp(t,0,dur)):{az:0,el:.22}, face=(y,t,k,show=false)=>{const a=camAt(t).az,w=show?1:1-.75*ss(1.68,1.95,abs(a)),m=show?2.0:1.6; return clamp(y+clamp(a,-m,m)*k*w,-m-.1,m+.1)}, camSide=t=>{const a=camAt(t).az;return abs(a)>.17?sign(a):0};      // turn a share k of the way to the lens; shots from behind stay shots from behind
  const dirX=v=>v<0?-1:1, yawTo=dx=>atan2(dx,1.1+.25*abs(dx)); let last=[];
  as.forEach((a,k)=>{ const m=a.m; a.dx=m.x1-m.x0; a.dz=stringZ(m.s1,m.x1)-stringZ(m.s0,m.x0); a.dist=hypot(a.dx,a.dz); a.h=max(m.h||.6,.055); a.dir=abs(a.dx)>.12?dirX(a.dx):rnd(k,3)<.5?-1:1;
    const small=a.T<.165||a.h<.62, big=m.type==='leap'||(a.T>.25&&a.h>1.35), far=abs(a.dx); let c;
    if(m.type==='flip') c=['ball']; else if(m.type==='spin') c=['twirl']; else if(m.cheer) c=['star','arch','tuck','star']; else if(small) c=['skip','hopIn','kickS','skip']; else if(big) c=far>5?['fly','scissor','mill','scissor','fly']:far<2.6?['star','pike','arch','tuck','knee']:['scissor','pike','mill','arch','kick','star']; else c=far>3?['scissor','kick','knee','fly','mill']:far<1.2?['tuck','kick','star','knee','hopIn','arch']:['knee','kick','tuck','scissor','arch'];
    const ok=c.filter(n=>!last.includes(n)), pick=(ok.length?ok:c)[floor(rnd(k,11)*(ok.length||c.length))]; if(!small){last.push(pick);if(last.length>3)last.shift()} a.name=AIRPOSE[m.pose]?m.pose:pick; a.small=small;
    a.amp=(m.quick?.51:1)*clamp(.62+.30*(a.T-.12)/.12+.14*(a.h-.6),.55,1); a.lead=a.dir>0?0:1; if(['tuck','star','pike','arch','ball','hopIn'].includes(a.name)&&rnd(k,5)<.5) a.lead^=1;
    const y=yawTo(a.dx); a.yaw={scissor:a.dir*62*DEG,fly:a.dir*64*DEG,star:.16*y,pike:.25*y,arch:.5*y,kick:.75*y+a.dir*8*DEG,knee:.7*y+a.dir*8*DEG,mill:.6*y}[a.name]??.85*y; a.yaw=face(a.yaw,a.a+.5*a.T,.62); if(m.type==='flip'){ a.fd=m.dir<0?-1:1; a.yaw=face(clamp(atan2(a.fd*a.dx,max(.35,a.fd*a.dz)),-66*DEG,66*DEG),a.a+.5*a.T,.30) } });
  gs.forEach((g,k)=>{ const I=as[k-1],O=as[k],D=g.b-g.a,f=g.ms[0],S=g.ms.find(m=>m.type!=='groove'),G=g.ms.find(m=>m.type==='groove'&&m.t1-m.t0>.5), hs0=(I?I.dir:O?O.dir:1); let y,w,st,hs=hs0;
    { const i=g.ms.findIndex(m=>m.type==='haul'); if(i>=0){ const nx=g.ms.slice(i+1).find(m=>abs(m.x1-m.x0)>.4)||(O&&abs(O.dx)>.4?O.m:null); hs=camSide(g.ms[i].t0+.2)||(nx?-dirX(nx.x1-nx.x0):hs) } } g.hs=hs; if(f&&f.type==='haul') y=hs*40*DEG; else if(S&&S.type==='slide') y=dirX(S.x1-S.x0)*(S.quick?5:21)*DEG; else if(S&&S.type==='run') y=dirX(S.x1-S.x0)*46*DEG; else if(S) y=hs*30*DEG; else if(G){const q=STYLE[G.style]||STYLE.bob; y=q.y*DEG*(G.style==='airguitar'?1:O&&abs(O.dx)>.4?O.dir:hs)} else y=clamp(.5*(I?yawTo(I.dx):0)+.5*(O?yawTo(O.dx):0),-.9,.9)*.9;
    const p=I?I.m.power:.5; w=G?(STYLE[G.style]||STYLE.bob).w:.42+.12*clamp(p)+.08*rnd(k,2); if(S&&S.type==='slide') w=.56; if(S&&S.type==='run') w=.44; g.y0=S&&S.type==='haul'?y:face(y,g.a+min(.3,D/2),G?.88:S&&S.type==='slide'?.72:.62,!!G&&(G.style!=='bob'||D>1)); g.w=w;
    // Both shoes ride the bass-side string. The hands can reach the
    // adjacent one without turning his back to the camera.
    if(g.s%1){
      g.pair=true;
      g.hs=camSide(g.a+.05)||hs||1;
      g.y0=g.hs*22*DEG;
    }
  });
  // stance = [left, right] of {s string, x, h heading}. The left foot is the one further up the neck (+X) when he faces the camera.
  const foot=(s,x,h)=>({s,x,h});
  function stance(x,s,y,w,to=25*DEG){ const r=round(s); if(abs(s-r)<.26) return [foot(r,x+w/2,y+to+.12*max(0,y)),foot(r,x-w/2,y-to+.12*min(0,y))]; const a=floor(s),b=a+1,q=min(w,.36)/2; return y>=0?[foot(a,x+q,y+to),foot(b,x-q,y-to)]:[foot(b,x+q,y+to),foot(a,x-q,y-to)] }
  const haulS=s=>clamp(round(s),1,5);                                                          // the string he pulls; he stands braced on its bass-side neighbour (landing on the low E he takes the next one)
  function haulStance(x,s,hs){ const y=hs*40*DEG,f=haulS(s)-1; return hs>0?[foot(f,x+.43,y+12*DEG),foot(f,x-.43,y-30*DEG)]:[foot(f,x+.43,y+30*DEG),foot(f,x-.43,y-12*DEG)] }
  const mid=st=>[(st[0].x+st[1].x)/2,(surf(st[0].s,st[0].x)+surf(st[1].s,st[1].x))/2,(stringZ(st[0].s,st[0].x)+stringZ(st[1].s,st[1].x))/2];
  let turn=0; gs.forEach((g,k)=>{ const I=as[k-1]; if(I&&I.m.type==='spin'){const n=I.m.turns||(I.T>.46?2:1); I.turn=n*TAU*(I.m.dir?sign(I.m.dir):rnd(k,9)<.75?I.dir:-I.dir); turn+=I.turn} g.turn=turn; g.yaw=g.y0+turn; const f=g.ms[0]; g.st=g.pair?[foot(floor(g.s),g.x+.31,g.yaw+17*DEG),foot(floor(g.s),g.x-.31,g.yaw-17*DEG)]:f&&f.type==='haul'?haulStance(f.x0,round(f.s1),g.hs):stance(g.x,g.s,g.yaw,g.w); if(f&&f.type==='haul') g.st.forEach(q=>q.h+=turn) });

  // ---------------------------------------------------------------- 1c soles
  const swingBy=(q)=>1.3+.5*abs(cos(q));                                                      // doll cm from ankle to the point of the sole that stands on the string: ball of the foot when he stands across it
  function solePose(i,C,h,th){                                                                // contact point, heading, heel lift -> ankle, foot turn, toe turn
    const cz=swingBy(h)*K, qh=ry(h), qf=qm(qh,rx(th)), r=sub(J['toe_'+SD[i]],J['foot_'+SD[i]]); if(th>=0){const T=add(C,qv(qh,[0,TOE[1],TOE[2]-cz])); return {N:sub(T,qv(qf,r)),qf,qt:qh}} const H=add(C,qv(qh,[0,0,HEEL[2]-cz])); return {N:add(H,qv(qf,[0,ANK,-HEEL[2]])),qf,qt:qf} }
  function reachY(st,x,z,yaw,th,slack){ let y=9; for(let i=0;i<2;i++){ const f=st[i]; if(!f) continue; const N=solePose(i,[f.x,surf(f.s,f.x),stringZ(f.s,f.x)],f.h,th).N,H=qv(ry(yaw),leg[i].o),r=leg[i].L*slack,d=r*r-(x+H[0]-N[0])**2-(z+H[2]-N[2])**2; y=min(y,N[1]+sqrt(max(d,.03))-H[1]) } return y }   // highest pelvis from which both legs reach
  const plantAt=(g,i,t)=>{const E=g.F[i];let k=0;while(k<E.length-1&&t>=E[k].b)k++;return E[k]};

  // ---------------------------------------------------------------- 1d every ground period: steps, slides, runs, hauls, and the pelvis over them
  const KEYS=[], key=(t,p,pr)=>KEYS.push({t,v:p,pr}), YK=[], LOOK=[], HAULS=[], STEPS=[]; const look=(t,k,p)=>LOOK.push({t,k,p});
  const slideTrack=(m,v0)=>{ const n=48,V=[],S=[0]; for(let i=0;i<=n;i++){const u=i/n;V.push(m.quick&&m.t0>36.9&&m.t0<46.2?ss(0,.15,u)*(1-ss(.85,1,u)):m.ease==='out'?pow(1-u,1.15)*(1-ss(.8,1,u)*.6):(v0+(1-v0)*ss(0,.26,u))*(1-ss(.58,1,u)))} for(let i=1;i<=n;i++)S.push(S[i-1]+(V[i]+V[i-1])/2/n); const T=m.t1-m.t0,L=m.x1-m.x0; return new Track(S.map((s,i)=>[m.t0+T*i/n,m.x0+L*s/S[n],L*V[i]/S[n]/T])) };
  gs.forEach((g,k)=>{ const I=as[k-1],O=as[k],D=g.b-g.a, ev=[[],[]], cur=[{...g.st[0]},{...g.st[1]}];
    g.lag=[0,0]; g.lead=[0,0]; if(I&&D>.2&&!I.small&&(I.name==='scissor'||I.name==='fly'||I.name==='knee'||rnd(k,21)<.4)) g.lag[I.lead^1]=.018+.03*rnd(k,22); if(I&&I.m.type==='leap'&&D>.2) g.lag[I.lead^1]=.055; if(O&&O.m.type==='leap'&&D>.16) g.lead[O.lead]=.06; { const b=g.ms.find(m=>m.type!=='groove'); if((b&&b.t0-g.a<.13)||g.s%1!==0) g.lag=[0,0]; if(g.ms.at(-1)?.type==="slide"||g.s%1!==0)g.lead=[0,0] }
    const open=[g.a+g.lag[0],g.a+g.lag[1]], close=(i,t)=>{if(t>open[i]+1e-5)ev[i].push({a:open[i],b:t,kind:0,...cur[i]})}, step=(i,t0,t1,to,lift=.15)=>{t0=max(t0,open[i]+.01);close(i,t0);ev[i].push({a:t0,b:t1,kind:1,from:{...cur[i]},lift,...to});cur[i]={...to};open[i]=t1};
    const bx=[],bz=[],by=[], gone=[false,false], base=(t,p,v,vz)=>{bx.push([t,p[0],v]);by.push([t,p[1]]);bz.push([t,p[2],vz])}; base(g.a,mid(cur)); g.lv=[]; g.yk=[[g.a,g.yaw]]; let yaw=g.yaw;
    g.ms.forEach((m,j)=>{ const T=m.t1-m.t0, nx=g.ms[j+1];
      if(m.type==='groove'){ const S=STYLE[m.style]||STYLE.bob; m.S=S; m.D=T; const w=abs(cur[0].x-cur[1].x), far=hypot(mid(cur)[0]-m.x0,mid(cur)[2]-stringZ(m.s0,m.x0));
        if(T>.62&&(abs(w-S.w)>.17||far>.2||(j&&abs(wrap(yaw-face(S.y*DEG*(m.style==='airguitar'?1:sign(wrap(yaw))||1),m.t0+.3,.88,true)-g.turn))>.45))){ const y2=face(S.y*DEG*(m.style==='airguitar'?1:sign(wrap(yaw))||1),m.t0+.3,.88,true)+g.turn, to=stance(m.x0,m.s0,y2,S.w), f=(j&&g.ms[j-1].type==='slide'&&g.ms[j-1].x1<g.ms[j-1].x0)?1:0, t=m.t0+.2; base(t,mid(cur)); g.yk.push([t,yaw]); step(f,t,t+.13,to[f]); step(1-f,t+.15,t+.28,to[1-f]); base(t+.3,mid(cur)); yaw=y2; g.yk.push([t+.3,yaw]) }
        if(m.style==='stomp'&&T>.22&&T<=.95){ const h=onset.find(o=>o[0]>m.t0+.17&&o[0]<m.t1-.045), ts=h?h[0]:m.t0+.66*T, f=nx||as[k]?(as[k]&&as[k].dx<0?0:1):0; step(f,max(m.t0+.05,ts-.19),ts,{...cur[f]},.36); STEPS.push({t:ts,f}); m.hit=ts }      // one short stomp, on an attack if there is one
        else if(m.style==='stomp'){ let f=rnd(m.i,4)<.5?0:1; for(let n=Math.ceil(beatPos(m.t0+.42));beatT(n)<m.t1-.16;n++){const b=beatT(n); step(f,b-.27,b,{...cur[f]},.40); STEPS.push({t:b,f}); if(n%2) f^=1} } }
      else if(m.type==='slide'){ const d=dirX(m.x1-m.x0), v0=j===0&&I&&I.dx*d>.8?.55:0, X=slideTrack(m,v0), y2=g.pair||m.quick?g.yaw:face(d*21*DEG,(m.t0+m.t1)/2,.72)+g.turn; m.X=X; m.d=d; m.y2=y2-g.turn; const cur0=[{...cur[0]},{...cur[1]}], ss_=floor(m.s0),spread=g.pair?.31:cur[0].s!==cur[1].s?.18:(m.quick?.265:.37); const w0=[cur[0].x-m.x0,cur[1].x-m.x0], L=d>0?0:1;
        for(let i=0;i<2;i++){ close(i,m.t0); const sd=i?-1:1,h1=y2+(m.quick?sd*22:i===L?d*36:d*-16-sd*4)*DEG, W=new Track([[m.t0+(i===L?0:.10*T),w0[i]],[m.t0+(i===L?.3:.5)*T,sd*spread]]), Hh=new Track([[m.t0,cur[i].h],[m.t0+.4*T,h1]]); ev[i].push({a:m.t0,b:m.t1,kind:2,s:cur0[i].s,X:t=>X.at(t)+W.at(t),V:t=>X.vel(t)+W.vel(t),H:t=>Hh.at(t)}); cur[i]=foot(cur0[i].s,m.x1+sd*spread,h1); open[i]=m.t1 }
        if(m.t0>g.a+.05) base(m.t0-.03,mid(cur0),0); for(let q=0;q<X.T.length;q++) base(X.T[q],[X.V[q],surf(ss_,X.V[q]),stringZ(ss_,X.V[q])],X.M[q],0); g.yk.push([m.t0,yaw],[m.t0+.35*T,y2]); yaw=y2; g.yk.push([m.t1,yaw]) }
      else if(m.type==='run') run(g,m,j,cur,open,ev,close,base,k,gone);
      else if(m.type==='haul'){ const s=round(m.s1); if(j>0){ const to=haulStance(m.x0,s,g.hs); to.forEach(q=>q.h+=g.turn); const h=min(.1,T*.14,m.peak?max(.05,(m.peak-m.t0)*.34):9),t=m.t0; base(t,mid(cur)); if(g.ms[j-1].type==='slide'){g.yk.pop();g.yk.push([t-min(.12,.3*(t-g.ms[j-1].t0)),yaw])} else g.yk.push([t,yaw]); step(0,t+.01,t+h,to[0],.1); step(1,t+h*.75,t+h*1.9,to[1],.1); base(t+h*2,mid(cur)); yaw=g.hs*40*DEG+g.turn; g.yk.push([t+h*2,yaw]) } haul(g,m,j,T,cur) }
      if(m.type==='run') yaw=g.yk.at(-1)[1];
    });
    g.gone=gone; if(gone[0]||gone[1]) g.lead=[0,0]; for(let i=0;i<2;i++){ if(gone[i]) continue; if(g.b-g.lead[i]>open[i]+1e-4) close(i,g.b-g.lead[i]); else {const e=ev[i].at(-1); if(e){e.b=max(g.b-g.lead[i],e.a+.01)} else ev[i].push({a:open[i],b:open[i]+.012,kind:0,...cur[i]})} }
    g.F=ev; g.end=cur; g.yawT=yaw; g.B1=gone[0]||gone[1]?g.ms.findLast(m=>m.type==='run').B1:mid(cur); base(g.b,g.B1); g.bx=new Track(bx); g.by=new Track(by); g.bz=new Track(bz); g.B0=mid(g.st); for(const y of g.yk) YK.push(y); YK.push([g.b,yaw]); });
  // a run: every footfall has its own place (m.path = [[x,s],...]), so he can also run across the strings; flights between the steps when they are long
  function run(g,m,j,cur,open,ev,close,base,k,gone){ const T=m.t1-m.t0,Dx=m.x1-m.x0,at=(x,s)=>[x,surf(s,x),stringZ(s,x)],hyp=(a,b)=>hypot(a[0]-b[0],a[2]-b[2]); let Q=(m.steps||[]).map((t,i)=>({t,p:m.path&&m.path[i]})).filter(q=>q.t>m.t0+.04&&q.t<m.t1+.02).sort((a,b)=>a.t-b.t);
    if(Q.length<2&&!(Q.length&&Q[0].p)){ const n=max(2,round(T/.14)); Q=Array.from({length:n},(_,i)=>({t:m.t0+T*(i+1)/n})) } const n=Q.length, S=Q.map(q=>q.t), chain=g.free, B0=chain?chain.B:mid(cur), Dz=stringZ(m.s1,m.x1)-stringZ(m.s0,m.x0);
    const P=Q.map((q,i)=>{const f=(i+1)/n,x=q.p?q.p[0]:m.x0+Dx*pow(f,.94),s=clamp(round(q.p?q.p[1]:lerp(m.s0,m.s1,f)),0,5); return {s,x,w:at(x,s)}}), dir=(a,b)=>{const l=hyp(a,b)||1;return [(b[0]-a[0])/l,0,(b[2]-a[2])/l]}, D_=P.map((q,i)=>dir(i?P[i-1].w:B0,(P[i+1]||q).w)), d=abs(Dx)>.4?dirX(Dx):g.hs;
    const y0r=(Dz<-.4*abs(Dx)?d*70*DEG:clamp(atan2(Dx,max(.3,.75*Dz+.35)),-68*DEG,68*DEG)), yr=face(y0r,m.t0+.5*T,.34), y1=yr+g.turn, y2=face(y0r*.5,m.t1,.62)+g.turn, busy=g.ms.slice(j+1).find(q=>q.type!=='groove'), on=busy&&busy.type==='run'&&busy.t0-S[n-1]<.2, rest=(busy?busy.t0:g.b)-S[n-1], stay=!on&&(rest>.2||!!busy), F0=cur.map(f=>at(f.x,f.s)), ahead=i=>(F0[i][0]-B0[0])*D_[0][0]+(F0[i][2]-B0[2])*D_[0][2]; let f=ahead(0)<ahead(1)?0:1; if(n%2===0&&abs(ahead(0)-ahead(1))<.12) f^=1; if(chain) f=chain.f; g.free=null;
    const lead=i=>min(.20,.09+.08*hyp(i?P[i-1].w:B0,P[i].w)), bk=[[m.t0,B0]]; for(let i=0;i<n;i++) bk.push([S[i],add(P[i].w,D_[i],-lead(i)*(i===n-1?.6:1))]); const side=wrap(y1-g.turn)>=0?-1:1, end=P[n-1], other=foot(end.s,end.x+side*.44,y2+side*24*DEG), tEnd=S[n-1]+.12, B1=stay?mid([foot(end.s,end.x,0),other]):end.w; const te=min(tEnd,busy?busy.t0:g.b); bk.push([max(te,S[n-1]+.012),B1]);
    const X=new Track(bk.map(q=>[q[0],q[1][0]])),Z=new Track(bk.map(q=>[q[0],q[1][2]])),Y=new Track(bk.map(q=>[q[0],q[1][1]])), dt=(te-m.t0)/max(8,Math.ceil((te-m.t0)*60)); for(let t=m.t0;t<te+1e-6;t+=dt) base(t,[X.at(t),Y.at(t),Z.at(t)],X.vel(t),Z.vel(t));
    const off=(i,t0,t1)=>{const w=i<0?F0[-1-i]:P[i].w,e=i<0?D_[0]:D_[min(n-1,i+1)];let t=t0;while(t<t1&&(X.at(t)-w[0])*e[0]+(Z.at(t)-w[2])*e[2]<.30&&hypot(X.at(t)-w[0],Z.at(t)-w[2])<.50)t+=.004;return min(t,t1)}; m.run=[];
    for(let i=0;i<n;i++){ const t1=S[i], t0=i===0?chain?max(open[f]+.02,chain.t):max(open[f]+.02,min(m.t0+.02,t1-.10)):i===1?max(open[f],off(-1-f,m.t0+.02,S[0]+.02)):off(i-2,S[i-2]+.024,S[i-1]+.012), h=i>=n-2?lerp(y1,y2,.6)+(f?-10:10)*DEG:y1+(f?-7:7)*DEG, to=foot(P[i].s,P[i].x,h), far=hyp(at(cur[f].x,cur[f].s),P[i].w); close(f,t0); ev[f].push({a:t0,b:t1,kind:1,from:{...cur[f]},lift:clamp(.16+.07*far,.17,.34),run:1,...to}); cur[f]=to; open[f]=t1; m.run.push({t:t1,f,off:t0}); STEPS.push({t:t1,f,light:1}); f^=1 }
    // the last foot stands; the other one joins it, or swings straight on into the jump that follows
    { const t0=n>1?off(n-2,S[n-2]+.024,S[n-1]+.012):S[0]+.02; if(on) g.free={f,t:t0,B:end.w}; else if(stay){ close(f,t0); ev[f].push({a:t0,b:S[n-1]+.13,kind:1,from:{...cur[f]},lift:.18,run:1,...other}); cur[f]=other; open[f]=S[n-1]+.13 } else { const a=max(t0,open[f]+.02); close(f,a); ev[f].push({a,b:max(g.b,a+.03),kind:3,from:{...cur[f]},up:.10,...foot(end.s,end.x-D_[n-1][0]*.36,y1+(f?-7:7)*DEG),z:-D_[n-1][2]*.36}); gone[f]=true } }
    g.yk.push([m.t0,g.yk.at(-1)[1]],[min(m.t0+.16,S[0]+.03),y1],[max(S[n-1]-.10,m.t0+.17),y1],[S[n-1]+.10,y2]); m.d=d; m.S0=S; m.B1=B1; m.y1=y1; m.Dz=Dz }
  function haul(g,m,j,T,cur){ const s=m.s0!==m.s1?clamp(round(m.s1),1,5):haulS(m.s1),pull=m.pull??.5,pk=m.peak?m.peak-m.t0:T*.5, tg0=m.grip??m.t0+(j?min(.24,T*.32,max(.11,pk-.17)):clamp(.42*pk,.062,.15)),tr=m.t1,last=HAULS.at(-1),tg=last&&tg0<last.tr+.24?min(last.tr+.24,tr-.12):tg0,th=m.peak?clamp(m.peak,tg+.07,tr-.05):tg+min(.26,(tr-tg)*.5),z=pull, up=clamp(.5+1.5*pull,.7,1.45), kk=[[tg,0],[th,1.03]]; const L=tr-th;
    if(L>.7&&!m.peak){ for(let n=Math.ceil(beatPos(th+.2));beatT(n)<tr-.12;n++){kk.push([beatT(n)-.10,.80],[beatT(n)+.07,1.06])} } else if(L>.12) kk.push([th+L*.38,.80],[th+L*.72,1.07]); kk.push([tr,1.06]); const Kt=new Track(kk);
    const H={m,g,s,x:m.x0+(m.grip!=null?0:.34*g.hs),t0:j?tg-.13:clamp(m.t0-.02,tg-.13,tg-.07),tg,th,tr,z,up,k:t=>m.curve?clamp(offset(m.curve,t-m.noteTime)/2,0,1.14)*ss(0,.064,tr-t)*ss(0,.025,t-tg):Kt.at(t)+.018*ss(th-.05,th+.1,t)*noise(t*23,m.i),yaw:g.hs*40*DEG+g.turn,B:mid(cur),hs:g.hs}; HAULS.push(H); m.H=H; m.st=[{...cur[0]},{...cur[1]}] }

  // pelvis: height q and shift ox, oz over the stance, launch and landing states first, then the ballistic flights, then the curves between
  const along=a=>a.dist>.05?[a.dx/a.dist,a.dz/a.dist]:[0,0];
  gs.forEach((g,k)=>{ const I=as[k-1],O=as[k]; g.qS=min(1.13,reachY(g.st,g.B0[0],g.B0[2],g.yaw,0,.985)-g.B0[1]); g.qE=min(1.13,reachY(g.end.map((f,i)=>g.gone[i]?null:f),g.B1[0],g.B1[2],g.yawT,0,.985)-g.B1[1]);
    if(I){ const u=along(I),r=min(.20,.03+.028*I.dist)*(I.m.type==='flip'?.5:1); g.oL=[-u[0]*r,-u[1]*r]; const st=g.st.map((f,i)=>g.lag[i]>0?null:f); g.qL=min(1.10,reachY(st,g.B0[0]+g.oL[0],g.B0[2]+g.oL[1],g.yaw,24*DEG,.965)-g.B0[1]) }
    if(O){ const u=along(O),r=min(.20,.03+.03*O.dist)*(O.m.type==='flip'?.4:1); g.oT=[u[0]*r,u[1]*r]; const st=g.end.map((f,i)=>g.lead[i]>0||g.gone[i]?null:f); g.qT=min(1.20,reachY(st,g.B1[0]+g.oT[0],g.B1[2]+g.oT[1],g.yawT,50*DEG,.99)-g.B1[1]) } });
  as.forEach((a,k)=>{ const g=gs[k],n=gs[k+1]; a.B0=g.B1; a.B1=n.B0; a.P0=[g.B1[0]+g.oT[0],g.B1[1]+g.qT,g.B1[2]+g.oT[1]]; a.P1=[n.B0[0]+n.oL[0],n.B0[1]+n.qL,n.B0[2]+n.oL[1]]; const v=mul(sub(a.P1,a.P0),1/a.T); a.v0=[v[0],v[1]+4*a.h/a.T,v[2]]; a.v1=[v[0],v[1]-4*a.h/a.T,v[2]] });
  gs.forEach((g,k)=>{ const I=as[k-1],O=as[k],D=g.b-g.a,Q=[],X=[],Z=[],W=[], put=(t,q,m,pr)=>Q.push({t,v:q,m,pr}), sh=(t,x,z,pr,mx=null,mz=null)=>{X.push({t,v:x,m:mx,pr});Z.push({t,v:z,m:mz,pr})}, ld=(t,v,pr)=>W.push({t,v,pr}); const calm=g.ms.find(m=>m.type==='groove'&&m.S), low=calm?calm.S.low:.05; g.low=low;
    const busyAt=g.busyAt=t=>g.ms.some(m=>m.type!=='groove'&&t>m.t0+.02&&t<m.t1+(m.type==='slide'?.10:.02));
    let dip=0,tb=g.a,v=0; if(I){ v=max(3,-I.v1[1]); dip=(I.m.quick?.21:.46)*(1-exp(-v*.043/.46))*(.86+.24*clamp(I.m.power)); tb=g.a+clamp(2.4*dip/v,.042,.088) }
    let dc=0,tc=g.b,vt=0; if(O){ vt=max(3,O.v0[1]); dc=(O.m.quick?.45:1)*clamp(.13+.0105*vt+.02*O.dist,.17,.44); tc=g.b-clamp(2.2*dc/vt,.045,.085); const h=g.ms.findLast(m=>m.type==='haul'); if(h&&tc<h.t1+.012) tc=lerp(h.t1,g.b,.4) }
    g.v=v; g.vt=vt; g.ta=max(tb,tc-.1);
    if(I) put(g.a,g.qL,-min(v,34),10); else put(g.a,g.qS-low,0,10); if(I) sh(g.a,g.oL[0],g.oL[1],10,clamp(I.v1[0],-16,16),clamp(I.v1[2],-16,16)); else sh(g.a,0,0,10);
    if(O){ put(g.b,g.qT,min(vt,34),10); sh(g.b,g.oT[0],g.oT[1],10,clamp(O.v0[0],-16,16),clamp(O.v0[2],-16,16)) } else {put(g.b,g.qE-low,0,10);sh(g.b,0,0,10)}
    ld(g.a,I?0:.62,10); if(O) ld(g.b,0,10); else ld(g.b,.62,10);
    if(I&&O&&tc-tb<.075){ const f=clamp(.5+.12*(v-vt)/(v+vt),.42,.58),t=g.a+D*f, e=min(max(dip,dc),.10+.20*D*(min(v,34)+min(vt,34))/2+D*1.2); tb=tc=t; put(t,min(g.qS,g.qE)-e,0,8); ld(t,1.1,8); g.one=1; dip=e }
    else { if(I){ put(tb,g.qS-low*.5-dip,0,8); ld(g.a+.026,1.0+.35*clamp(v/20),8); ld(tb,.95,8); ld(tb+.09,.45,5); if(!O||tc-tb>.16){ const r=min(.13,(tc-tb)*.5); put(tb+r,g.qS-low+.035*clamp(dip/.3),0,5); if(tc-tb>.34){put(tb+r+.13,g.qS-low-.03,0,4);put(tb+r+.27,g.qS-low,0,4);ld(tb+r+.1,.66,4)} } else if(tc-tb>.1) put((tb+tc)/2,g.qS-low-min(dip,dc)*.55,0,5); sh(tb+.05,-g.oL[0]*.45,-g.oL[1]*.45,6); if(D>.3) sh(tb+.2,0,0,4) }
      if(O){ put(tc,g.qE-dc,0,8); ld(tc,.5,7); ld(g.b-.028,1.15,8); const Ta=min(clamp(.12+.03*O.dist+.03*O.h,.13,.27),max(.07,.33*(tc-tb))), t0=tc-Ta; g.ta=t0; if(t0>tb+.1) put(t0,g.qE-low+.012,0,5); const u=along(O),r=min(.12,.02+.018*O.dist); sh(tc-.01,-u[0]*r,-u[1]*r,6); if(t0>tb+.12) sh(t0,0,0,4) } }
    for(const A of [Q,X,Z,W]) for(let i=A.length-1;i>=0;i--) if(A[i].pr<=6&&busyAt(A[i].t)) A.splice(i,1);        // a pull, slide or run overrides rebounds and preparations
    g.tb=tb; g.tc=tc; g.dip=dip; g.dc=dc;
    g.ms.forEach((m,j)=>{ const T=m.t1-m.t0; if(m.type==='slide'){
        const d=m.d,lo=m.quick?.905:.77, lean=m.quick?.055:.18;
        put(m.t0+.32*T,lo,0,8);put(m.t0+.8*T,lo+.045,0,8);
        sh(m.t0+.26*T,-d*lean,0,8);sh(m.t0+.86*T,d*lean*.48,0,8);
        ld(m.t0+.31*T,.8,6);ld(m.t1,1.08,6);
      }
      if(m.type==='run'){ const S=m.S0, lo=1.05; for(let i=0;i<S.length;i++){ const nx=S[i+1]??m.t1+.1, gap=nx-S[i]; put(S[i]+min(.045,.32*gap),lo-.13,0,7); ld(S[i]+.03,1.1,7); if(gap>.07&&i<S.length-1){put(S[i]+.70*gap,lo+.02+.35*(m.h||.2),0,7);ld(S[i]+.7*gap,.5,6)} } put(m.t0+.5*(S[0]-m.t0),lo-.12,0,6); sh(m.t0,0,0,5); sh(m.t1,0,0,5); }
      if(m.type==='haul'){ const H=m.H,h=H.hs, y=(x,z,q)=>min(q,reachY(m.st||g.end,H.B[0]+x,H.B[2]+z,H.yaw,0,.975)-H.B[1]); put(H.tg,y(h*.14,.08,.60),0,9); sh(H.tg,h*.14,.08,9); put(H.th,y(-h*.06,-.17,.78),0,9); sh(H.th,-h*.06,-.17,9); put(H.tr,y(-h*.11,-.24,.70),0,9); sh(H.tr,-h*.11,-.24,9); if(H.tr+.07<tc) {put(H.tr+.075,.80,0,6);sh(H.tr+.09,-h*.24,-.34,6);if(tc-H.tr>.3)sh(H.tr+.26,h*.05,.05,5)} ld(H.th,.95,7); ld(H.tr,1,7) } });
    g.q=track(Q,.034,.9); g.ox=track(X); g.oz=track(Z); g.W=track(W,.02) });
  as.forEach(a=>{ const g=gs[a.k],n=gs[a.k+1]; if(a.turn){const p=1.02;for(let i=1;i<8;i++){const u=i/8,s=u-.30/TAU*sin(TAU*u);YK.push([a.a+a.T*u,lerp(g.yawT,n.yaw,s)])}} else { const y=a.yaw+g.turn; if(a.T>.13) YK.push([a.a+.44*a.T,y],[a.a+.60*a.T,lerp(y,n.yaw,.15)]) } });
  const YAW=new Track(YK);

  // ---------------------------------------------------------------- where everything is at time t (closed form)
  const bounds=[]; gs.forEach((g,k)=>{bounds.push([g.a,0,k]); if(as[k]) bounds.push([as[k].a,1,k])});
  const where=t=>{let a=0,b=bounds.length;while(b-a>1){const m=(a+b)>>1;if(bounds[m][0]>t)b=m;else a=m}return bounds[a]};
  const moveAt=t=>{const M=data.moves;let a=0,b=M.length;while(b-a>1){const m=(a+b)>>1;if(M[m].t0>t)b=m;else a=m}return a};
  const spinS=(a,u)=>u-.62/TAU*sin(TAU*u);
  function rawRoot(t){ const [ , air,k]=where(t); if(!air){const g=gs[k],x=g.bx.at(t),y=g.by.at(t),z=g.bz.at(t); return {air:false,k,g,u:0,B:[x,y,z],P:[x+g.ox.at(t),y+g.q.at(t),z+g.oz.at(t)],flip:0}} const a=as[k],u=clamp((t-a.a)/a.T),h=4*a.h*u*(1-u),v=lerp(u,ss(0,1,u),a.m.quick?.59:.22),B=mix(a.B0,a.B1,v),P=mix(a.P0,a.P1,v); B[1]+=h; P[1]+=h; return {air:true,k,a,u,B,P,flip:a.m.type==='flip'?a.fd*TAU*spinS(a,u):0} }
  // Pre-sample the path at fixed times. Smooth the centre of mass independently
  // of the contacts, so the knees absorb rapid changes of direction.
  const pathHz=120, count=Math.ceil(dur*pathHz)+2;
  const raw=Array.from({length:count},(_,i)=>rawRoot(i/pathHz).P);
  const smooth=raw.map((p,i)=>{
    const dst=[0,0,0];let sum=0;
    for(let j=-12;j<=12;j++){
      const weight=exp(-.5*(j/4.55)**2),q=raw[clamp(i+j,0,count-1)];
      for(let axis=0;axis<3;axis++)dst[axis]+=weight*q[axis];
      sum+=weight;
    }
    for(let axis=0;axis<3;axis++)dst[axis]/=sum;
    return dst;
  });
  // Schedule hand contact independently of a bend. It moves along
  // the same fret path as the supporting feet, including on long slides.
  const duets=gs.filter(g=>g.pair).map(g=>({
    pair:true, g, s:floor(g.s)+1,
    t0:g.a-min(.152,.99*(as[g.k-1]?.T??.15)),tg:g.a,tr:g.b,
    release:g.b+min(.138,.98*(as[g.k]?.T??.14))
  }));
  // If a bend leads directly into the two-string slide, carry the
  // grip across with the jump. Both hands stay down through the transfer.
  for(const h of duets){
    const from=HAULS.find(a=>a.tr<=h.t0&&h.t0-a.tr<.012);
    if(from){h.from=from;h.t0=from.tr}
  }
  function duetAt(t){
    for(const h of duets)if(t>h.t0&&t<h.release)return h;
    return null;
  }
  const press=(h,t)=>ss(h.t0,h.tg,t)*(1-ss(h.tr,h.release,t));

  // Four accents, in cm above the line between the two string contacts.
  // Keep the rehearsal path for the camera, gaze and hair. The actual
  // performance uses the same ankle solver as the other airborne poses.
  const skips=new Map([[10.39487,1.03],[21.8722,1.12],[30.0892,.94],[33.28745,1.06]]);
  function root(t,perform=false){
    const r=rawRoot(t),P=r.P, si=clamp(t*pathHz,0,count-1.00001),j=floor(si);
    const goal=mix(smooth[j],smooth[j+1],si-j);
    const dx=goal[0]-P[0],dz=goal[2]-P[2],m=hypot(dx,dz);
    const cap=.46,weight=cap*tanh(m/cap)/max(m,.000001);
    P[0]+=dx*weight;P[2]+=dz*weight;
    P[1]+=clamp((goal[1]-P[1])*.64,-.105,.105);
    if(r.g){
      const f=plantAt(r.g,0,t);
      if(f&&f.kind===0){
        const dz=footBend(t,{s:f.s,x:f.x,e:f}),force=min(1,abs(dz)/.52);
        P[2]+=dz*.37;P[1]-=.122*force;
      }
      const m=data.moves[moveAt(t)];
      if(m?.type==='groove'&&m.tap!=null&&!m.bend){
        const D=m.t1-m.t0,u=clamp((t-m.t0)/min(.18,D));
        const strong=ss(.045,.1,D);
        r.tap=m;r.tapLift=sin(PI*u)**2*strong;
        P[1]+=.092*r.tapLift;
        P[0]+=(m.tap?1:-1)*.067*r.tapLift;
      }
    }
    const ride=skate.at(t);
    if(ride){
      r.ride=ride;
      P[1]-=ride.w*(.115+.068*ride.pump+.035*ride.brake);
      P[0]-=ride.w*ride.edge*(.055+.045*ride.brake);
    }
    tap.body(t,r);
    const h=duetAt(t);
    if(h){
      const w=press(h,t);
      r.duet=h;
      P[1]+=w*(r.B[1]+.64-P[1]);
      P[0]+=w*(r.B[0]-P[0])*.65;
      P[2]+=w*(r.B[2]+.08-P[2]);
    }
    const crest=perform&&r.air&&r.a.m.type==='hop'&&skips.get(r.a.m.src.t0);
    if(r.air&&!crest&&r.a.m.src.type==='step'){
      const u=r.u, w=sin(PI*u)**2;
      const h=4*r.a.h*u*(1-u);
      r.B[1]-=h;r.P[1]-=h+.082*w;
      r.step=true;
    }
    const play=relay.at(t);
    if(play){
      r.play=play;
      const {w,base,pelvis}=play;
      if(play.jump){
        const away=t>=play.R.b,T=away?play.R.b:play.R.a;
        const orig=rawRoot(T);
        for(let i=0;i<3;i++){
          r.B[i]+=(base[i]-orig.B[i])*w;
          P[i]=lerp(P[i],pelvis[i]+(i===1?r.B[i]-orig.B[i]:0),w);
        }
      }else{
        r.B=mix(r.B,base,w); r.P=mix(P,pelvis,w);
      }
    }
    if(crest){
      // The stance tracks already preload the knees and absorb the landing.
      // Ease into the extra height without changing either contact time.
      const arc=4*r.u*(1-r.u), rise=arc*(.55+.45*arc)*(crest-r.a.h);
      r.B[1]+=rise;
      r.P[1]+=rise;
      // HD stores the head height for the original, flattened steps.
      r.lift=rise+(r.a.m.src.type==='step'?arc*r.a.h+.082*sin(PI*r.u)**2:0);
    }
    return r;
  }

  const load=(g,t)=>max(0,g.W.at(t));
  const W1=.36,W2=.58,W3=.94;
  function plannedSole(i,t,r){
    const p=r.play;
    if(r.step){
      const o=soloFoot(i,t,r),from=o.e0,to=o.e1;
      const left=from.s===2 ? 0 : 1;
      // A short overlap transfers weight before the old shoe lifts.
      const u=i===left?clamp(r.u/.49):clamp((r.u-.51)/.49);
      const x0=from.kind===2?from.X(from.b):from.x, h0=from.kind===2?from.H(from.b):from.h;
      const x1=to.kind===2?to.X(to.a):to.x,h1=to.kind===2?to.H(to.a):to.h;
      const v=ss(0,1,u),x=lerp(x0,x1,v),h=h0+wrap(h1-h0)*v;
      const th=lerp(50-25*ss(0,.52,r.u),24,v)*DEG;
      if(u<=0||u>=1){
        const s=u<=0?from.s:to.s;
        return {pl:1,x,h,th,s,w:.51*sin(PI*r.u)**2,e:{kind:0,a:r.a.a,b:r.a.b}};
      }
      const C=[x,lerp(surf(from.s,x),surf(to.s,x),v)+.19*sin(PI*u)**2,
                 lerp(stringZ(from.s,x),stringZ(to.s,x),v)];
      return {pl:0,step:u,v:u,C,h,th,s:to.s,e:{kind:1}};
    }
    if(!p)return soloFoot(i,t,r);
    const f=p.feet[i];
    if(p.jump){
      const o=soloFoot(i,t,r),slot=t>=p.R.b?'e0':'e1';
      o[slot]={...o[slot],kind:0,s:f.s,x:f.x,h:f.h};
      return o;
    }
    if(p.roll && t>=p.roll-.058){
      const at=p.R.b, old=soloFoot(i,max(p.roll,t),t<p.roll?rawRoot(p.roll):r);
      const u=i===0?clamp((t-p.roll+.058)/.084):clamp((t-at)/.098);
      if(u>=1){ old.w=.55; return old }
      if(u>0){
        const v=ss(0,1,u),x=lerp(f.x,old.x,v),h=f.h+wrap(old.h-f.h)*v;
        const C=[x,lerp(surf(f.s,x),surf(old.s,x),v)+.205*sin(PI*u)**2,
              lerp(stringZ(f.s,x),stringZ(old.s,x),v)];
        return {s:old.s,pl:0,e:{kind:1},step:u,v:u,h,th:lerp(f.th,old.th,v),C};
      }
    }
    if(p.w<1){
      const old=soloFoot(i,t,r);
      f.x=lerp(old.x,f.x,p.w);f.th=lerp(old.th,f.th,p.w);
      f.h=old.h+wrap(f.h-old.h)*p.w;
    }
    f.z=footBend(t,f);
    return f;
  }
  // The hand strikes D10 while the right shoe still carries the weight on A.
  // Glide along A under the moving hips and plant the other toe just inside
  // fret 10. Leave an overlap before the second shoe steps across to the slide.
  // Keep the earlier timing for the rehearsed chest path and camera marks.
  function transfer(i,t,r){
    const p=r.play;
    if(!p?.roll)return null;
    const u=t-p.roll,land=.052,lift=.074,finish=p.R.finish-p.roll;
    const start=i===0?-.058:-.023;
    if(u<=start||u>=finish)return null;
    const src=p.feet[i],at=max(t,p.roll),dest=soloFoot(i,at,t<p.roll?rawRoot(at):r);
    const step=(a,b,v,height)=>{
      const w=ss(0,1,v),x=lerp(a.x,b.x,i?w:ss(0,.66,v));
      const y=lerp(surf(a.s,x)-.06*a.w,surf(b.s,x)-.06*b.w,w);
      const z=lerp(stringZ(a.s,x),stringZ(b.s,x),w);
      return {s:b.s,pl:0,e:{kind:1},step:v,v,h:a.h+wrap(b.h-a.h)*w,
        th:lerp(a.th,b.th,w)-(i?0:13*DEG*sin(PI*v)**2),C:[x,y+height*sin(PI*v)**2,z]};
    };
    if(i===0){
      const w=ss(land-.005,.093,u);
      if(w===1)return null;
      const h=26*DEG;
      const toe={...dest,x:lerp(36.51,dest.x,w),h:h+wrap(dest.h-h)*w,
        th:lerp(11*DEG,dest.th,w),w:.55*ss(land,lift,u)};
      return u>=land?toe:step(src,toe,(u-start)/(land-start),.068);
    }
    const brace={...src,x:src.x+1.335*ss(start,.090,u),
      w:src.w*(1-ss(land,lift,u))};
    return u<=lift?brace:step(brace,{...dest,w:.55},(u-lift)/(finish-lift),.14);
  }
  function sole(i,t,r){return transfer(i,t,r)??plannedSole(i,t,r)}
  function soloFoot(i,t,r){                                                                       // planted: {pl:1,C,h,th,s,x} | stepping | flying: {u,e0,e1,...}
    let k=r.k,fly=r.air; if(!fly){const E=r.g.F[i]; if(t<E[0].a&&k>0){fly=true;k--}else if(t>=E.at(-1).b&&as[k]) fly=true}
    if(fly){ const e0=gs[k].F[i].at(-1),e1=gs[k+1].F[i][0],u=clamp((t-e0.b)/(e1.a-e0.b)); return tap.flight(i,{pl:0,u,a:as[k],e0,e1,left:e1.a-t}) }
    const g=r.g,e=plantAt(g,i,t),E=g.F[i]; if(e.kind===3){ const v=clamp((t-e.a)/min(e.b-e.a,.16)),q=s5(0,1,v),x=lerp(e.from.x,e.x,ss(0,1,v)*.5+v*.5),z=lerp(stringZ(e.from.s,e.from.x),stringZ(e.s,e.x)+e.z,q),up=e.up*s5(0,.8,v); return {pl:0,step:v,e,C:[x,lerp(surf(e.from.s,e.from.x),surf(e.s,e.x),v)+up,z],h:e.from.h+wrap(e.h-e.from.h)*q,th:lerp(46,50,ss(0,1,v))*DEG,up,s:e.s,v} }
    if(e.kind===1){ const v=clamp((t-e.a)/(e.b-e.a)),x=lerp(e.from.x,e.x,e.run?ss(0,1,v)*.55+v*.45:s5(0,1,v)),z=lerp(stringZ(e.from.s,e.from.x),stringZ(e.s,e.x),s5(0,1,v)),y=lerp(surf(e.from.s,e.from.x),surf(e.s,e.x),v), up=e.run?e.lift*pow(sin(PI*pow(v,.82)),1.4):e.lift*pow(sin(PI*v),1.2); return {pl:0,step:v,e,C:[x,y+up,z],h:e.from.h+wrap(e.h-e.from.h)*s5(.05,.95,v),th:(e.run?(v<.2?lerp(46,64,ss(0,.2,v)):lerp(64,-9,ss(.2,.82,v))+9*ss(.82,1,v)):22*sin(PI*min(1,v*1.7))*(1-v))*DEG,up,s:e.s} }
    const x=e.kind===2?e.X(t):e.x,h=e.kind===2?e.H(t):e.h, first=e===E[0]&&as[g.k-1], lastE=e===E.at(-1)&&as[g.k], nx=E[E.indexOf(e)+1], runs=e.kind===0&&nx&&(nx.run||nx.kind===3); let th=0; if(as[g.k-1])th=24*DEG*(1-ss(0,.055,t-E[0].a));else if(first) th=24*DEG*(1-ss(0,.055,t-e.a)); if(lastE){const T=max(.03,min(g.b-g.tc,e.b-e.a)); th=max(th,50*DEG*pow(clamp((t-e.b+T)/T),1.8))} if(runs){const T=min(.09,(e.b-e.a)*.7); th=max(th,46*DEG*pow(clamp((t-e.b+T)/T),1.6))}
    if(r.tap && r.tap.tap===i) th=max(th,r.tapLift*28*DEG);
    // Pivot about the toe while it is on the string. Ease back to the
    // existing take-off and landing angles before a foot leaves its track.
    let turn=0;
    if(r.ride){
      const {edge,w,brake}=r.ride,trail=(i?1:-1)*edge;
      const contact=w*(1-brake)*ss(0,.055,t-E[0].a)*ss(0,.055,E.at(-1).b-t);
      th=max(th,contact*max(0,trail)*25*DEG);
      turn=contact*edge*(11-6*trail)*DEG;
    }
    return tap.foot(i,t,r,{pl:1,e,s:e.s,x,h:h+turn,th,since:t-E[0].a}) }
  function weights(r,t,F,P){                                                                  // how the load is shared between the soles -> string dip; every sole takes and gives its load smoothly
    if(r.play&&!r.play.jump)return;
    const g=r.g; if(!g) return; const W=load(g,t),k=F.map((f,i)=>{ if(!f.pl) return 0; const E=g.F[i],e=f.e,j=E.indexOf(e),on=q=>!q||q.kind===0||q.kind===2; return (on(E[j-1])?1:ss(0,.024,t-e.a))*(on(E[j+1])?1:ss(0,.020,e.b-t)) }), [a,b]=F; let q=.5; if(a.pl&&b.pl){ const zb=stringZ(b.s,b.x),dx=a.x-b.x,dz=stringZ(a.s,a.x)-zb; q=.5+.85*(clamp(((P[0]-b.x)*dx+(P[2]-zb)*dz)/max(.02,dx*dx+dz*dz))-.5) }
    if(a.pl){a.sh=lerp(1,q,k[1]);a.w=clamp(W*(.30+.75*a.sh))*k[0]} if(b.pl){b.sh=lerp(1,1-q,k[0]);b.w=clamp(W*(.30+.75*b.sh))*k[1]} }

  const sink=F=>{let a=0,b=1e-3;for(const f of F)if(f.pl){a+=f.w*f.w;b+=f.w}return .06*a/b};                       // how far the string under him gives way

  // ---------------------------------------------------------------- 2 poses on the plan
  const side=(p,lead)=>lead?flipSide(p):p, world=(p,a,k=1)=>{const o=p.slice();o[C0.lx]+=k*a[0];o[C0.lz]+=k*a[1];return o};
  const ARMS_LAND=[[A.wideUp,A.wideUp,A.wideLow,A.wideLow],[A.wideUp,A.vee,A.wideLow,A.ready],[A.out,A.wideUp,A.ready,A.wideLow],[A.wide,A.wideUp,A.hang,A.wideLow]];
  gs.forEach((g,k)=>{ const I=as[k-1],O=as[k],D=g.b-g.a, uI=I?along(I):[0,0],uO=O?along(O):[0,0], e=I?clamp(g.v/17,.35,1.1)*(.8+.25*clamp(I.m.power)):0, firstM=g.ms[0], busy=firstM&&firstM.type!=='groove';
    const main=g.ms.find(m=>m.type==='groove'&&(m.D>.3||(m.style!=='bob'&&m.D>.15))), sp0=main&&(main.style==='look'&&main.D<=1.3?STAND:main.S.p), rest=main?nudge(blend(blend(STAND,READY,.65),sp0,main.style==='bob'?1:clamp((main.D-.05)/.25)),k,.6):nudge(blend(STAND,READY,.65),k,1);
    if(I){ const s=ARMS_LAND[floor(rnd(k,31)*4)],lean=min(11,2.2*I.dist)*e; let c=pose({L:s[0],R:s[1]},TOUCH),q=pose({L:s[2],R:s[3]},SQUASH); if(rnd(k,32)<.5){c=flipSide(c);q=flipSide(q)} if(I.m.type==='flip'){c=pose({L:A.fwd,R:A.fwd,hP:20,dP:-2},c)} if(I.m.type==='spin'){c=pose({L:A.wide,R:A.wide},c)}
      c=blend(rest,c,clamp(e+.15)); q=blend(rest,q,clamp(e+.05)); if(busy&&firstM.type==='haul'){ q=blend(q,GRAB,.7); c=blend(c,GRAB,clamp(.55-2*(firstM.H.tg-g.a-.06),.15,.5)) }
      g.touch=c; key(g.a,world(c,uI,-lean*.8),10); if(!g.one) key(g.tb,world(q,uI,lean*.9),7); if(main&&main.style!=='bob'&&D<1.4&&!busy) key(g.tb+min(.11,.4*(g.tc-g.tb)),rest,6); else if(D>.32&&!busy&&(!O||g.tc-g.tb>.2)){ if(!g.busyAt(g.tb+.125)) key(g.tb+.125,world(blend(rest,REBOUND,.65*e),uI,-lean*.25),5); if(!g.busyAt(g.tb+.29)) key(g.tb+.29,rest,4) } }
    if(O){ const m=O.m,far=clamp(O.dist/4),e2=clamp(.45+.03*g.vt+.2*far,.5,1.1), y=wrap(YAW.at(O.a+.44*O.T)-g.yawT), tw=clamp(y/DEG*.28,-16,16); let c=pose({hY:-tw*.5,sY:-tw*.6,cY:-tw*.6},CROUCH), p=pose({hY:tw*.5,sY:tw*.6,cY:tw*.7},PUSH);
      if(m.type==='spin'){ const d=sign(O.turn)*22; c=pose({hY:-d*.6,sY:-d,cY:-d,L:d>0?A.fwd:A.wide,R:d>0?A.wide:A.fwd},c); p=pose({hY:d*.4,sY:d*.6,cY:d*.7,L:A.wide,R:A.wide},p) }
      if(m.type==='flip'){ p=pose({hP:12,sP:4,cP:2,dP:4,L:A.vee,R:A.vee},p) } const v=floor(rnd(k,41)*4); if(m.type!=='flip'&&m.type!=='spin'){ if(v===1){c=pose({R:A.backWide},c);p=pose({L:A.vee},p)} if(v===2){c=pose({L:A.fwdLow},c);p=pose({L:A.back},p)} if(v===3) p=pose({L:A.wideUp,R:A.fwdUp},p); if(O.lead) {const h=[c,p].map(q=>{const f=flipSide(q);for(const i of ODD)f[i]=q[i];return f});c=h[0];p=h[1]} }
      c=blend(rest,c,clamp(e2)); p=blend(rest,p,clamp(e2+.1)); const ln=(7+9*far)*e2; key(g.b,world(p,uO,ln),10); if(g.one){ const f=clamp((D-.03)/.16,.25,1), pA=I?g.touch:p; let q=blend(blend(rest,SQUASH,.7*max(e,.4)),c,.5); const m=blend(pA,p,.5); for(let i=0;i<NC;i++) q[i]=lerp(m[i],q[i],i<15?.45+.55*f:f); q[C0.lx]=q[C0.lz]=0; key(g.tb,world(q,uO,ln*.1),7) } else {{ const h=g.ms.findLast(m=>m.type==='haul'),t=g.tc-min(.03,.3*(g.tc-g.tb)); key(h?max(t,h.t1+.012):t,world(c,uO,-ln*.35),7) } if(D>.5&&g.ta>g.tb+.36&&!g.busyAt(g.ta-.02)) key(g.ta-.02,rest,4)} }
    else key(g.b,rest,3); if(!I) key(g.a,rest,10);
    g.rest=rest; g.ms.forEach((m,j)=>{ const T=m.t1-m.t0;
      if(m.type==='groove'&&T>.3){ const s=m===main?rest:nudge(m.style==='look'&&T<=1.3?STAND:m.S.p,k+j,.6), a=m.t0+(j===0&&I?.36:.2), b=m.t1-(j===g.ms.length-1&&O?.30:.1); if(b>a+.05){key(a,s,4);key(b,s,4)} else key((m.t0+m.t1)/2,s,3) }
      if(m.type==='slide'){
        const d=m.d, f=p=>d>0?p:flipSide(p), amt=m.quick?(m.accent?.55:.31):.87;
        key(m.t0+.33*T,world(blend(rest,f(SURF),amt),[1,0],-d*16*amt),8);
        if(!m.quick)key(m.t0+.72*T,world(blend(rest,f(SURF2),amt),[1,0],-d*20*amt),8);
        if(!m.quick)key(m.t1,world(blend(rest,f(SKID),.61),[1,0],d*11),8);
      }
      if(m.type==='run'){ for(const q of m.run){ const l=q.f===0?1:0, p=pose({hP:9,sP:6,cP:3,dP:-8,hY:l?-7:7,sY:l?7:-7,cY:l?8:-8,L:l?[3.8,-4.0,-3.9,.7,.5,-.5,10,0,95]:[3.0,-1.6,5.2,.9,-.7,-.1,10,0,95],R:l?[3.0,-1.6,5.2,.9,-.7,-.1,10,0,95]:[3.8,-4.0,-3.9,.7,.5,-.5,10,0,95],sm:1,mo:.45,bu:.4}); key(q.t+.01,world(p,[sin(m.y1-g.turn),cos(m.y1-g.turn)*.8],14),q===m.run.at(-1)?6:8) } if(g.b-m.run.at(-1).t>.2) key(m.run.at(-1).t+.09,world(pose({hP:14,sP:9,cP:5,L:A.wideUp,R:A.wideLow,mo:.45,sm:.9,bu:.5},READY),[sin(m.y1-g.turn),cos(m.y1-g.turn)],-9),6) }
      if(m.type==='haul'){ const H=m.H, hd=[.72*H.hs,.70]; key(H.tg-.004,GRAB,10); key(H.th,world(HEAVE,hd,-21),9); if(H.tr-H.th>.1) key(H.tr,world(HEAVE2,hd,-25),9); if(!O||g.tc-H.tr>.05) key(H.tr+.075,world(LETGO,hd,-15),8); if(!O||g.tc-H.tr>.25) key(H.tr+.23,world(blend(rest,SQUASH,.6),hd,9),6) } }) });
  as.forEach((a,k)=>{ const u=along(a),T=a.T,base=side(AIRPOSE[a.name],a.lead),p=nudge(blend(READY,base,a.amp),k+500,.8), ln=clamp(2.2*a.dist,0,13);
    if(a.m.type==='flip'){ key(a.a+.26*T,p,8); key(a.a+.62*T,p,8); key(a.a+.86*T,pose({l:[66,10,40,10],r:[62,10,46,10],sP:12,cP:6,hP:0,L:A.fwd,R:A.fwd,dP:8,bu:.4},p),8); return }
    if(a.m.type==='spin'){ key(a.a+.24*T,p,8); key(a.a+.72*T,p,8); key(a.a+.90*T,pose({L:A.wide,R:A.wide,l:[14,14,24,14],r:[10,14,24,14]},p),7); return }
    if(T<.15){ key(a.a+.5*T,world(p,u,ln*.3),8); return }
    const w=a.name==='mill'; let q=p.slice(); q[LL]+=(a.lead?-1:1)*7; q[LR]+=(a.lead?1:-1)*7; q[AL+1]+=.7; q[AR+1]+=.7; q[C0.dP]-=2; if(w){ for(let i=0;i<=5;i++){ const f=i/5,m=p.slice(),an=(i)=>TAU*(f*1.15)+i*PI; for(const [o,i] of [[AL,0],[AR,1]]){const c=an(i+.15);const q=[5.4,5.6*cos(c),5.6*sin(c),-15-40*cos(c),0,0,35,-10,10];for(let e=0;e<9;e++)m[o+e]=q[e]} const sw=sin(TAU*f*1.1+.6)*(a.lead?-1:1); m[LL]=24+44*sw;m[LR]=24-44*sw;m[LL+2]=60-18*sw;m[LR+2]=60+18*sw; key(a.a+T*lerp(.16,.86,f),world(m,u,ln*(.5-f)),8) } return }
    key(a.a+.42*T,world(p,u,ln*.45),8); if(T>.19) key(a.a+.64*T,world(q,u,-ln*.05),8); const r=pose({l:[34,8,30,16],r:[26,8,30,16]},blend(q,TOUCH,.62)); if(T>.17) key(a.a+.885*T,world(r,u,-ln*.7),7) });
  KEYS.sort((a,b)=>a.t-b.t); const PK=settle(KEYS,.031), PT=PK.map(k=>k.t), PS=PK.length, PV=PK.map(k=>{const v=k.v.slice();toArc(v,AL);toArc(v,AR);return v}), PM=PV.map(()=>new Float64Array(NC));
  // keys that follow each other too fast are drawn towards their neighbours: no limb is ever asked to teleport
  for(let r=0;r<2;r++){ const src=PV.map(v=>v.slice()); for(let i=1;i<PS-1;i++){ const a=PT[i]-PT[i-1],b=PT[i+1]-PT[i],d=min(a,b); if(d>.112) continue; const k=(1-ss(.022,.112,d))*(PK[i].pr>=10?.45:.7),f=a/(a+b); for(let c=0;c<HY;c++){const w=c<15?k*.55:c>=AL&&c<LL?k:0; if(w) PV[i][c]=lerp(src[i][c],lerp(src[i-1][c],src[i+1][c],f),w)} } }
  for(let c=0;c<HY;c++){const V=PV.map(v=>v[c]),M=new Array(PS).fill(null);slopes(PT,V,M);for(let i=0;i<PS;i++)PM[i][c]=M[i]}
  function keyed(t,o,c0,c1){ let a=0,b=PS-1; if(t<=PT[0]){for(let c=c0;c<c1;c++)o[c]=PV[0][c];return} if(t>=PT[b]){for(let c=c0;c<c1;c++)o[c]=PV[b][c];return} while(b-a>1){const m=(a+b)>>1;if(PT[m]>t)b=m;else a=m} const h=PT[b]-PT[a],u=(t-PT[a])/h,w=1-u,p=(1+2*u)*w*w,q=u*u*(3-2*u),r=h*u*w*w,s=-h*u*u*w,A=PV[a],B=PV[b],X=PM[a],Y=PM[b]; for(let c=c0;c<c1;c++)o[c]=A[c]*p+B[c]*q+X[c]*r+Y[c]*s }

  // ---------------------------------------------------------------- 2b grooves: everything that moves with the beat
  const strum=(()=>{const k=[[-9,1]];let up=1;const O=onset.filter(o=>o[1]>.2);O.forEach((o,i)=>{const t=o[0],n=O[i+1]?.[0]??1e9;k.push([t-.05,up],[t+.05,-up]);up=-up;if(n-t>.30&&up<0){k.push([t+.12,-1],[min(n-.08,t+.34),1]);up=1}});return new Track(k.sort((a,b)=>a[0]-b[0]).filter((q,i,a)=>!i||q[0]>a[i-1][0]+.012))})();
  const grooveAt=(g,t)=>{ for(const m of g.ms) if(m.type==='groove'&&t>=m.t0&&t<m.t1) return m; return null };
  function groove(g,t){ const m=grooveAt(g,t); if(!m||m.D<.12) return null; const a=g.ms[0]===m&&as[g.k-1]?min(.05,.15*m.D):.0, z=g.ms.at(-1)===m&&as[g.k], bold=m.style&&m.style!=='bob'; const e=ss(m.t0+a,m.t0+a+clamp(m.D*.35,.08,.26),t)*(z?1-ss(min(g.ta,g.tc-.10),g.tc-.01,t):g.ms.at(-1)===m?1:1-ss(m.t1-.14,m.t1,t))*clamp((m.D-(bold?.05:.1))/(bold?.18:.4)); if(e<=0) return null;
    const q=m.style==='headbang'&&m.D<1.4?2:1, b=beatPos(t)*q,ph=b-floor(b),E=e*(m.style==='victory'?.9:.62+.45*energy(t)),dn=pulse(ph-.03,1.4),sw=tanh(1.7*sin(PI*(b-.10)))/.935,sl=sin(PI*b/2-.3); return {m,t,st:m.style||'bob',e,E,b,ph,dn,sw,sl} }
  const lat=y=>[cos(y),0,-sin(y)], fwdOf=y=>[sin(y),0,cos(y)];
  function grooveBody(G,y){ const o=[0,0,0]; if(!G) return o; const {st,E,e,dn,sw,sl,b,ph,m,t}=G, L=lat(y),F=fwdOf(y), s=(l,q,f)=>{o[0]=L[0]*l+F[0]*f;o[1]=q;o[2]=L[2]*l+F[2]*f}; if(st==='headbang') s(.06*sl*E,-.17*dn*E,-.09*pulse(ph-.06)*E); else if(st==='airguitar') s(.11*sw*E,-.11*dn*E,.09*sin(TAU*ph)*E); else if(st==='sway') s(.17*sl*e,-.04*dn*E-.03*abs(sl)*e,0); else if(st==='stomp') s(.05*sw*E,m.hit?(-.16*exp(-(((t-m.hit-.025)/.04)**2))+.05*exp(-(((t-m.hit+.09)/.06)**2)))*e:-.09*pulse(ph-.04,3)*E,0); else if(st==='look') s(.03*sl*e,-.03*dn*E,0); else if(st==='victory') s(.05*sw*E,-.10*dn*E,0); else s(.125*sw*E,-.135*dn*E,.02*sin(TAU*ph)*E); return o }
  function grooveHeel(G,i){ if(!G) return 0; const {st,E,e,sw,sl,dn,ph}=G,s=i?-1:1, k=st==='sway'?max(0,-s*sl)*16*e:st==='bob'?max(0,-s*sw)*17*E*(.35+.65*pulse(ph-.5)):st==='victory'?max(0,-s*sw)*18*E:st==='airguitar'?(i?0:1)*14*pulse(ph-.45,2)*E:0; return k*DEG }
  function groovePose(G,c,t){ if(!G) return; const {st,E,e,dn,sw,sl,b,ph,m}=G,d2=pulse(ph-.10,1.3),d3=pulse(ph-.15,1.3); const n=(k,f=1.1)=>noise(t*f,m.i*7+k);
    c[AL]+=.35*n(1)*e;c[AL+1]+=.35*n(2)*e;c[AL+2]+=.35*n(3)*e;c[AR]+=.35*n(4)*e;c[AR+1]+=.35*n(5)*e;c[AR+2]+=.35*n(6)*e;c[C0.dR]+=2.5*n(7,.8)*e;c[C0.dY]+=5*n(8,.7)*e;
    if(st==='headbang'){ const fast=m.D<1.4,w=cos(TAU*(ph-(fast?.10:.05))),w2=cos(TAU*(ph-(fast?.22:.13))),k=fast?.75:1; c[C0.hP]+=9*w*E*k;c[C0.sP]+=12*w*E*k;c[C0.cP]+=11*w*E*k;c[C0.dP]+=(9+37*w2)*E*(fast?1.15:1);c[C0.dR]+=11*sin(PI*b/2)*E;c[C0.sY]+=7*sl*E;c[C0.ST]-=4*dn*E;c[AL+1]+=1.0*w2*E;c[AL+2]-=.6*w2*E;c[AR+1]-=1.7*w2*E;c[AR+2]+=1.2*w2*E }
    else if(st==='airguitar'){ const s=strum.at(t); c[AR+1]+=2.1*s*e;c[AR]+=.9*s*e;c[AR+2]+=(.6-.6*s*s)*e;c[AR+7]+=-24*s*e;c[C0.cR]+=4*sw*E;c[C0.hR]-=6*sw*E;c[C0.dP]+=19*d2*E;c[C0.sP]-=5*sin(TAU*ph)*E;c[C0.cP]+=4*d2*E;c[C0.cY]+=5*s*e;c[C0.dR]+=4*sl*E; const nk=noise(b*.5+3,m.i+90)*.5+.5*noise(b*.25,m.i+91); c[AL]+=1.5*nk*e;c[AL+1]+=.9*nk*e;c[AL+2]-=1.0*nk*e;c[AL+7]+=9*sin(TAU*t*5.4)*ss(.3,.7,noise(b*.5,77))*e }
    else if(st==='sway'){ c[C0.hR]+=5*sl*e;c[C0.sR]-=4*sl*e;c[C0.cR]-=5*sl*e;c[C0.dR]+=9*sin(PI*b/2-.75)*e;c[C0.sY]+=6*sl*e;c[AL+1]+=1.5*sin(PI*b/2-.9)*e;c[AR+1]-=1.5*sin(PI*b/2-.9)*e;c[C0.dP]+=4*d2*E;c[C0.sm]+=.2*e }
    else if(st==='stomp'){ const k=m.hit?exp(-(((t-m.hit-.02)/.05)**2)):pulse(ph-.04,3), up=m.hit?exp(-(((t-m.hit+.10)/.06)**2)):0; c[AL+1]+=2.4*up*e;c[AR+1]+=2.4*up*e;c[C0.dP]-=8*up*e;c[C0.ST]+=3*up*e; c[C0.sP]+=9*k*E;c[C0.cP]+=5*k*E;c[C0.dP]+=15*pulse(ph-.09,2.4)*E;c[C0.ST]-=5*k*E;c[AL+1]-=2.2*k*E-1.1*E;c[AR+1]-=2.2*pulse(ph-.07,3)*E-1.1*E;c[C0.hR]+=4*sw*E;c[C0.cR]-=4*sw*E }
    else if(st==='look'){ const u=clamp((t-m.t0)/m.D),long=m.D>1.3,cam=long?ss(.52,.68,u)*(1-ss(.93,1,u)):e; for(const [i,v] of [[C0.hP,-14],[C0.sP,-12],[C0.cP,-8],[C0.dP,-3]])c[i]+=v*cam*e; for(let i=0;i<9;i++){c[AR+i]=lerp(c[AR+i],SHRUG[i],cam);c[AL+i]=lerp(c[AL+i],SHRUG[i],cam)} c[C0.sm]+=.7*cam;c[C0.bu]+=.5*cam;c[C0.dR]+=10*cam;c[C0.cY]+=7*sin(TAU*u*1.5)*(1-cam)*e }
    else if(st==='victory'){ const p1=pulse(ph-.06,1.2),p2=pulse(ph-.56,1.2); c[AL+1]+=(2.2*p1-1.1)*E;c[AL]+=.9*p2*E;c[AR+1]+=(2.2*p2-1.1)*E;c[AR]+=.9*p1*E;c[C0.sY]+=6*(p1-p2)*E;c[C0.hR]+=5*sw*E;c[C0.cR]-=6*sw*E;c[C0.dR]+=6*sl*E;c[C0.dP]+=8*d3*E }
    else { c[C0.hR]+=8*sw*E;c[C0.sR]-=4*sw*E;c[C0.cR]-=9*sw*E;c[C0.dR]+=9*sin(PI*(b-.26))*E;c[C0.dP]+=16*d2*E-4;c[C0.sP]+=6*dn*E;c[C0.cP]+=3*d2*E;c[C0.hY]-=5*sw*E;c[C0.cY]+=11*sin(PI*(b-.18))*E;c[C0.ST]-=3*dn*E;const a=sin(PI*(b-.22));c[AL+1]+=(1.7*a-.9*d3)*E;c[AL+2]+=1.6*a*E;c[AR+1]-=(1.7*a+.9*d3)*E;c[AR+2]-=1.6*a*E } }

  // ---------------------------------------------------------------- gaze: where he looks, and when he decides to
  gs.forEach((g,k)=>{ const O=as[k],I=as[k-1],D=g.b-g.a; if(I) look(g.a+.03,rnd(k,51)<.35||D>.7?'cam':'mid'); if(O){ const p=[O.B1[0],O.B1[1]+.3,O.B1[2]+1.1+.4*O.dist]; look(max(g.a+.05,g.b-clamp(.16+.03*O.dist,.17,.30)),'pt',p); if(O.m.type==='spin') look(O.a-.06,'cam'); else if(O.m.cheer||(O.T>.19&&O.m.type!=='flip')){look(O.a+.02,'cam');look(O.a+.62*O.T,'pt',p)} }
    for(const m of g.ms){ if(m.pre) continue; if(m.type==='slide'&&m.ease==='out') {look(-9,'cam');look(m.t0+.66*(m.t1-m.t0),'mid')} else if(m.type==='slide'){look(m.t0-.05,'pt',[m.x1+m.d*3,surf(m.s0,m.x1)+1.6,stringZ(m.s0,m.x1)+1.5]);look(m.t0+.62*(m.t1-m.t0),rnd(k,52)<.6?'cam':'mid')} if(m.type==='run'){look(m.t0-.04,'pt',[m.x1+m.d*2,surf(m.s1,m.x1)+1.9,stringZ(m.s1,m.x1)+2.2]);look(m.t1-.02,'cam')} if(m.type==='haul'){const H=m.H;look(m.t0-.12,'pt',[H.x,surf(H.s,H.x),stringZ(H.s,H.x)]);look(H.tr+.02,'mid')}
      if(m.type==='groove'&&m.style==='look'&&m.D<=1.3) look(m.t0+.02,'cam');
      if(m.type==='groove'&&m.D>.7){ const n=floor(m.D/1.1); if(m.style==='look'&&m.D>1.3){look(m.t0+.12,'pt',[m.x0+1.2,-.6,stringZ(5,m.x0)+3.4]);look(m.t0+.3*m.D,'pt',[m.x0-2.6,-.4,stringZ(5,m.x0)+3.0]);look(m.t0+.53*m.D,'cam')} else for(let i=0;i<=n;i++){const r=rnd(m.i,60+i);look(m.t0+.5+i*1.1+.3*rnd(m.i,70+i),r<.45?'cam':r<.7?'mid':'pt',[m.x0+(rnd(m.i,80+i)*14-7),1.4,3+4*rnd(m.i,90+i)])} } } });
  LOOK.sort((a,b)=>a.t-b.t);

  // ---------------------------------------------------------------- 4 solver. c = channels; out = {bone: {p, m}} for every bone, in world cm
  const LEN=arm.map(a=>a.l1+a.l2); let SAG=null; const NS=Math.ceil((dur+.5)*HZ)+2;
  function twoBone(H,A,l1,l2,pole,give=0){ const v=sub(A,H),d=len(v),dir=d>1e-5?mul(v,1/d):[0,-1,0],L=(l1+l2)*.9992; let k=1,D=d; if(D>L){k=min(1+give,D/L);D=min(D,L*k)} const a=l1*k,b=l2*k; D=max(D,abs(a-b)+.03); const x=(a*a-b*b+D*D)/(2*D),h=sqrt(max(0,a*a-x*x)),p=unit(perp(pole,dir)); return {mid:add(add(H,dir,x),p,h),end:add(H,dir,D),dir,p,k,over:d-(l1+l2)*.9992} }
  function haulAt(t){ for(const h of HAULS) if(t>h.tg-.14&&t<h.tr+.10) return h; return null }
  const gripAt=(H,t)=>{
    if(H.pair){
      const s=H.s,x=H.g.bx.at(clamp(t,H.tg,H.tr));
      return {s,x,y:stringY(s,x)-.038,z:stringZ(s,x)};
    }
    const k=t<=H.tg?0:H.k(min(t,H.tr)); return {s:H.s,x:H.x,y:stringY(H.s,H.x)+H.up*k,z:stringZ(H.s,H.x)-H.z*k}};
  const torso=(x,y,z,a,b,m)=>{ const w=ss(2.2,.2,y)*ss(-13.5,-10.5,y); if(w<=0) return [x,z]; const r=pow(pow(x/a,4)+pow(z/b,4),.25)||1e-3, q=1+softp(r-1,m), f=lerp(1,q/r,w); return [x*f,z*f] };     // pushes a point out of the (inflated) trunk
  const out={};
  function solve(t,c,want,perform=false){ const B=want||out, r=root(t,perform);
    let y0=YAW.at(t);
    if(r.play){
      y0-=wrap(y0)*r.play.w;
      relay.pose(r.play,c,C0,HY,HP,HR,EX,EY);
    }
    if(r.duet){
      const w=press(r.duet,t);
      c=c.slice();
      for(let j=0;j<AL;j++) c[j]=lerp(c[j],GRAB[j],w);
      c[HP]=lerp(c[HP],12,w*.75);
      c[HR]=lerp(c[HR],0,w*.7);
    }
    const yaw=y0+c[C0.hY]*DEG, F=[plannedSole(0,t,r),plannedSole(1,t,r)]; let P=r.P; r.F=F; r.yaw=y0;
    const G=r.g?groove(r.g,t):null; if(G&&!r.play){ P=add(P,grooveBody(G,y0)) }
    if(r.g) weights(r,t,F,P); if((r.play&&!r.play.jump)||(r.g&&!r.air)){ P=add(P,UP,-.85*sink(F)) }
    // pelvis turn; the hips go back when the trunk bends forward, so that he stays over his feet
    const la=hypot(c[C0.lx],c[C0.lz])*DEG, Qt=la>1e-6?qa([c[C0.lz]*DEG/la,0,-c[C0.lx]*DEG/la],la):[0,0,0,1], Hh=r.duet||haulAt(t), wg=(1-(r.play?.w??0))*(r.air?1-ss(0,.3,r.u)+ss(.68,1,r.u):1)*(r.duet?(r.duet.from&&t<r.duet.tg?0:1-press(r.duet,t)):Hh?1-ss(Hh.tg-.12,Hh.tg,t)*(1-ss(Hh.tr,Hh.tr+.09,t)):1), bend=(c[C0.hP]+.55*c[C0.sP]+.35*c[C0.cP])*DEG; if(wg>0){ const b=-.26*sin(bend)*wg; P=add(P,fwdOf(yaw),b) }
    const fl=r.flip, Qf=fl?qa(lat(YAW.at(r.a.a+.45*r.a.T)),fl*1):null; let Qh=qm(qm(Qt,ry(yaw)),qm(rx(c[C0.hP]*DEG),rz(-c[C0.hR]*DEG))); if(fl){ const M=add(P,UP,.34); Qh=qm(Qf,Qh); P=add(M,qv(Qf,[0,-.34,0])) }
    // Allow 0.02 mm of sole compression to seat the curved shoe on the wire.
    const ankle=(i,f)=>{ if(f.pl){ const x=f.x,C=[x,surf(f.s,x)-.06*f.w,stringZ(f.s,x)+footBend(t,f)], th=f.th+(1-min(1,f.th/.3))*grooveHeel(G,i)*(f.e.kind===0?1:0); f.C=C; f.th2=th; const q=solePose(i,add(C,UP,-.002),f.h,th); return {...q,h:f.h,pl:1} } if(f.step!==undefined){ const q=solePose(i,f.C,f.h,max(0,f.th)); if(f.th<0){q.qf=qm(ry(f.h),rx(f.th));q.qt=q.qf} return {...q,h:f.h,pl:.5,step:1,v:f.step} } return null };
    const legs=F.map((f,i)=>ankle(i,f));
    let H=[0,1].map(i=>add(P,qv(Qh,leg[i].o))), drop=0; for(let it=0;it<2;it++){ let e=0; for(let i=0;i<2;i++) if(legs[i]&&legs[i].pl===1){ const N=legs[i].N,Hi=add(H[i],UP,-drop),R2=(leg[i].L*.998)**2,dx=Hi[0]-N[0],dz=Hi[2]-N[2],m=sqrt(max(.02,R2-dx*dx-dz*dz)); e=max(e,Hi[1]-N[1]-m) } if(e>0) drop+=e } if(SAG&&!r.play){ const f=clamp(t*HZ,0,NS-1.001),j=floor(f); drop=max(drop,lerp(SAG[j],SAG[j+1],f-j)*(r.air&&t<33?1-ss(0,.25,r.u)+ss(.75,1,r.u):1)) } if(drop>0){ P=add(P,UP,-drop); H=H.map(h=>add(h,UP,-drop)) } r.drop=drop;
    // trunk
    const st=exp(c[C0.ST]/100); let Qs=qm(Qh,qm(ry(c[C0.sY]*DEG),qm(rx(c[C0.sP]*DEG),rz(-c[C0.sR]*DEG)))), Qc=qm(Qs,qm(ry(c[C0.cY]*DEG),qm(rx(c[C0.cP]*DEG),rz(-c[C0.cR]*DEG)))); let hw=0,GR=null; if(Hh){hw=Hh.pair?press(Hh,t):s5(Hh.t0,Hh.tg,t)*(1-ss(Hh.tr,Hh.tr+.085,t)); GR=gripAt(Hh,t);
      if(t>Hh.tr||(Hh.pair&&t<Hh.tg)){ const a=root(t<Hh.tg?Hh.tg:Hh.tr).B; GR.x+=r.B[0]-a[0]; GR.y+=r.B[1]-a[1]; GR.z+=r.B[2]-a[2];
        if(Hh.from&&t<Hh.tg){
          const past=gripAt(Hh.from,Hh.t0),b=rawRoot(Hh.t0).B;
          const u=ss(Hh.t0,Hh.tg,t);
          GR.x=lerp(past.x+r.B[0]-b[0],GR.x,u);
          GR.y=lerp(past.y+r.B[1]-b[1],GR.y,u);
          GR.z=lerp(past.z+r.B[2]-b[2],GR.z,u);
          hw=1;
        }
      }
    }
    r.pull=0; const chain=P=>{ const Ps=add(P,mv(lin(Qh,UP,1+(st-1)*.5),oSp)),Pc=add(Ps,mv(lin(Qs,UP,st),oCh)); return [Ps,Pc] }; let [Ps,Pc]=chain(P);
    let Lc=lin(Qc,UP,st); if(hw>0){ const toG=unit([GR.x-P[0],0,GR.z-P[2]]),ax=cross(UP,toG),Q0h=Qh,Q0s=Qs,Q0c=Qc; let la=0;
      const err=()=>{let e=0,v=[0,0,0];for(let i=0;i<2;i++){const S=add(Pc,mv(Lc,arm[i].o)),w=sub(gripPoint(GR,i),S),d=len(w),o=softp(d-(LEN[i]+.105),.01)-softp(.80-d,.02);e+=o/2;v=add(v,w,o/d*.5)}return [e,v]}, lean=x=>{la=clamp(x,-.75,.95);const q=k=>qa(ax,la*k);Qh=qm(q(.35),Q0h);Qs=qm(q(.7),Q0s);Qc=qm(q(1),Q0c);Lc=lin(Qc,UP,st);[Ps,Pc]=chain(P)};
      for(let it=0;it<5;it++){ const e=err()[0]; if(abs(e)<1e-5) break; const l0=la; lean(l0+.02); const de=(err()[0]-e)/.02; lean(l0+(abs(de)>.12?clamp(-e/de,-.3,.3):clamp(e*.8,-.2,.2))) }
      lean(la*hw); for(let it=0;it<4;it++){ const v=err()[1]; P=add(P,[v[0],v[1]*.4,v[2]],hw); r.pull+=len(v)*hw; [Ps,Pc]=chain(P) } H=[0,1].map(i=>add(P,qv(Qh,leg[i].o))) }
    // The original stance planner adds toe splay from the accumulated spin.
    // Correct it here, after the camera rehearsal and pelvis height solve, so
    // the authored footfalls, timing, wire pressure and camera marks survive.
    const shoeYaw=(i,h,face)=>{
      const side=sg[i],a=wrap((h-face)*side-45*DEG)+45*DEG;
      const w=ss(69*DEG,137*DEG,a);
      return w?h+side*w*(32*DEG-a):h;
    };
    for(let i=0;i<2;i++){
      const l=legs[i],f=F[i];
      if(!l) continue;
      const h=shoeYaw(i,l.h,y0);
      if(h===l.h) continue;
      const C=f.pl?add(f.C,UP,-.002):f.C;
      const turn=h=>solePose(i,C,h,f.pl?f.th2:max(0,f.th));
      let q=turn(h);
      const reach=max(leg[i].L*1.025,len(sub(l.N,H[i])));
      let u=1;
      if(f.pl&&len(sub(q.N,H[i]))>reach){
        let a=0,b=1;
        for(let j=0;j<10;j++){
          const m=(a+b)*.5;
          if(len(sub(turn(lerp(l.h,h,m)).N,H[i]))<=reach)a=m;else b=m;
        }
        u=a;q=turn(lerp(l.h,h,u));
      }
      f.h=l.h=lerp(l.h,h,u);
      if(!f.pl&&f.th<0)q.qt=q.qf=qm(ry(f.h),rx(f.th));
      Object.assign(l,q);
    }
    // Rock back from the chest on a split stance. Keep the shoulders, hands
    // and toe anchors in place. Leave enough bend in the longer leg so a
    // wide reach cannot drag the supporting shoe off the wire.
    if(r.play && !Hh){
      const R=r.play;
      const amp=R.w*(R.early&&!R.brace?1:.76);
      const q0=Qh,q1=Qs;
      const setBack=a=>{
        const hip=qm(q0,rx(21*DEG*a)),spine=qm(q1,rx(13*DEG*a));
        const ps=sub(Pc,mv(lin(spine,UP,st),oCh));
        const p=sub(ps,mv(lin(hip,UP,1+(st-1)*.5),oSp));
        const h=leg.map(l=>add(p,qv(hip,l.o)));
        return {hip,spine,ps,p,h};
      };
      const valid=q=>legs.every((f,i)=>!f||f.pl!==1||
        len(sub(q.h[i],f.N))<=max(leg[i].L*.992,len(sub(H[i],f.N))));
      let pose=setBack(amp);
      if(!valid(pose)){
        let a=0,b=amp;
        for(let j=0;j<10;j++){
          const m=(a+b)*.5;
          if(valid(setBack(m))) a=m; else b=m;
        }
        pose=setBack(a);
      }
      Qh=pose.hip; Qs=pose.spine; Ps=pose.ps; P=pose.p; H=pose.h;
    }
    if(r.play?.roll)for(let i=0;i<2;i++){
      const f=transfer(i,t,r);
      if(f){
        f.h=shoeYaw(i,f.h,y0);
        F[i]=f;legs[i]=ankle(i,f);
      }
    }
    B.root={p:r.B,m:lin(ry(y0),UP)}; B.hips={p:P,m:lin(Qh,UP,1+(st-1)*.5),q:Qh}; B.spine={p:Ps,m:lin(Qs,UP,st),q:Qs}; B.chest={p:Pc,m:Lc,q:Qc};
    // head: keeps itself level, turned by the gaze springs
    const Q0=fl?qm(qc(Qf),Qc):Qc, cy=twist(Q0,UP), fv=qv(ry(-cy),qv(Q0,FWD)); let Qd=qm(ry(cy+c[HY]*DEG),qm(rx(c[HP]*DEG),rz(-c[HR]*DEG))); if(fl) Qd=qm(Qf,Qd); const Qn=qs(Qc,Qd,.5), Pn=add(Pc,mv(Lc,oNk)), Pd=add(Pn,mv(lin(Qn,UP),oHd)), hs=1+(st-1)*.8; B.neck={p:Pn,m:lin(Qn,UP),q:Qn}; B.head={p:Pd,m:lin(Qd,UP,hs),q:Qd}; r.chestYaw=cy; r.Qf=Qf; r.chestPitch=atan2(-fv[1],fv[2]);
    // arms
    for(let i=0;i<2;i++){ const a=arm[i],g=sg[i],o=i?AR:AL,s=SD[i],S=add(Pc,mv(Lc,a.o)), ox=a.o[0]/K*g, dr=i?OR:OL; let x=c[o]+c[dr]+ox,y=c[o+1]+c[dr+1],z=c[o+2]+c[dr+2]; [x,z]=torso(x,y,z,3.75,3.15,.05); { const d=unit([x-ox,y,z]),tx=x+d[0]*1.6+(x-ox)*.1,ty=y+d[1]*1.6,tz=z+d[2]*2.2+.4,[nx,nz]=torso(tx,ty,tz,3.5,2.95,.08); x+=nx-tx; z+=nz-tz } let T=add(S,qv(Qc,[g*(x-ox)*K,y*K,z*K])), hold=null, w=0; const poleOf=T=>{const v=qv(qc(Qc),sub(T,S)),a=unit([v[0]*g,v[1],v[2]]),e=qv(qa(a,c[o+3]*DEG),elbowRef(a)); return qv(Qc,[g*e[0],e[1],e[2]])}; let pole;
      { const v=sub(T,S),d=len(v),L=LEN[i],e=d/L; if(e>.90){ const k=.90+.095*(1-exp(-(e-.90)/.095)); T=add(S,v,k/e) } } pole=poleOf(T);
      if(hw<1){ // hands and wrists stay out of the big head
        const hc=add(Pd,mv(B.head.m,[0,.60,-.02])),iq=qc(Qd),dir=unit(sub(T,S)); for(const [k,m] of [[0,.13],[.24,.09]]){ const v=qv(iq,sub(add(T,dir,k),hc)),e=len([v[0]/(.335+m),v[1]/(.455+m*.8),v[2]/(.37+m)]); if(e<1.12){ const q=1+softp(e-1,.03),f=(q/max(e,.25)-1)*(1-hw); T=add(T,qv(Qd,[v[0]*f*1.3,v[1]*f*.35,v[2]*f])) } } pole=poleOf(T) }
      if(hw>0){ w=hw; const Gp=gripPoint(GR,i), dirH=unit(perp(sub(Gp,S),[1,0,0])), qh=gripTurn(i,dirH); hold=qh; { const G2=sub(Gp,qv(qh,GRIP[i])); if(w>.999) T=G2; else { const m=p=>{const v=qv(qc(Qc),sub(p,S)),o=[v[0]*g,v[1],v[2]];toArc(o,0);return o},u=mix(m(T),m(G2),w); fromArc(u,0); T=add(S,qv(Qc,[u[0]*g,u[1],u[2]])) } } pole=unit(mix(unit(pole),unit([g*.8,-.35,-.5]),w)) }
      if(r.play){
        const R=r.play,wrist=R.hands[i],x=(R.lanes??R.R.lanes)[i],wire=R.high??4;
        // The wrist stays behind the knuckles on an angled one-handed tap.
        // On the upbeat each hand lifts clear without crossing the face.
        const Y=stringY(wire,x)-.038,Z=stringZ(wire,x);
        const point=[x,Y,Z],dir=unit(sub(point,S));
        const plane=unit(perp([0,-1,-.38],dir)),a0=unit(GRIP[i]);
        const palm=pairQ(dir,plane,a0,unit(perp(a.n,a0)));
        const ready=add(S,[g*(.596+.06*R.pulse),-.14+.20*R.pulse+.20*R.stomp,.28]);
        const down=sub(point,qv(palm,GRIP[i]));
        const reach=sub(down,S),d=len(reach);
        // Keep the idle hand close to its next string without locking
        // the elbow straight during the weight transfer.
        const limit=LEN[i]*(.953+.131*wrist);
        const tap=add(S,reach,min(1,limit/d));
        T=mix(T,mix(ready,tap,wrist),R.w);
        pole=unit(mix(unit(pole),unit([g*.53,.41,-.82]),R.w));
        w=R.w*wrist;
        hold=palm;
      }
      const give=r.play?.w ? .095*r.play.w : hw>0?.07*hw:0;
      let k=twoBone(S,T,a.l1,a.l2,pole,give); { const e=qv(qc(Qc),sub(k.mid,S)),ex=(e[0]*g)/K+ox,ey=e[1]/K,ez=e[2]/K,[nx,nz]=torso(ex,ey,ez,3.55,2.95,.05),push=hypot(nx-ex,nz-ez); if(push>.01&&ey<.5){ pole=add(unit(pole),qv(Qc,[g*(nx-ex),0,nz-ez]),.9); k=twoBone(S,T,a.l1,a.l2,pole,give) } }
      const u=unit(sub(k.mid,S)),f=unit(sub(k.end,k.mid)),hn=unit(cross(k.p,k.dir)); const swing=qm(q2(qv(Qc,a.d),u),Qc), ideal=pairQ(u,hn,a.d,a.h), tu=twist(qm(ideal,qc(swing)),u), Qu=qm(qa(u,tu*.5),swing), b0=qm(q2(qv(Qu,a.d),f),Qu); let id2=pairQ(f,hn,a.d,a.h); id2=qm(qa(f,g*c[o+6]*DEG),id2); let Qh2=qm(id2,qa(a.c,c[o+7]*DEG)); if(hold) Qh2=qs(Qh2,hold,w); const ro=twist(qm(Qh2,qc(b0)),f), Qe=qm(qa(f,ro*.55),b0);
      B['upperarm_'+s]={p:S,m:lin(Qu,a.d,k.k),q:Qu}; B['forearm_'+s]={p:k.mid,m:lin(Qe,a.d,k.k),q:Qe}; B['hand_'+s]={p:k.end,m:lin(Qh2,UP),q:Qh2}; const Pf=add(k.end,qv(Qh2,sub(J['fingers_'+s],J['hand_'+s]))),cu=lerp(c[o+8],104,w),Qg=qm(Qh2,qa(a.c,hands?0:cu*DEG)); B['fingers_'+s]={p:Pf,m:lin(Qg,UP),q:Qg}; if(!r.tw)r.tw=[];r.tw[i]=[tu,ro,k.over]; (r.curl=r.curl||[])[i]=cu; (r.hold=r.hold||[])[i]=w }
    // A hand/foot phrase uses local shoe angles. After a spin the pelvis can
    // be several whole turns ahead of them. Blend only the small difference.
    const kneeHeading=h=>yaw+.62*wrap(h-yaw);
    const kv=[0,1].map(i=>{ const o=i?LR:LL,g=sg[i],ph=c[o]*DEG,al=c[o+1]*DEG,kn=c[o+2]*DEG,u=[g*sin(al),-cos(al)*cos(ph),cos(al)*sin(ph)],k=[0,sin(ph),cos(ph)],s=add(mul(u,cos(kn)),k,-sin(kn)); return {A:add(H[i],qv(Qh,add(mul(u,leg[i].l1),s,leg[i].l2))),ft:c[o+3]*DEG} });
    for(let i=0;i<2;i++){ const l=leg[i],s=SD[i],g=sg[i],f=F[i]; let N,pole,Qft=null,Qtoe=null,w=1, fl2=null; const legRef=(A,d)=>{const a=unit(sub(A,H[i])); return qv(q2([0,-1,0],a),d)}, knee=(h,A)=>legRef(A,qv(ry(kneeHeading(h)),[g*.14,0,1])), air=A=>{const a=qv(qc(Qh),unit(sub(A,H[i]))); return qv(Qh,qv(q2([0,-1,0],a),[g*.12,0,1]))};
      if(legs[i]){ const q=legs[i]; N=q.N; pole=knee(q.h,N); Qft=q.qf; Qtoe=q.qt }
      else { const a=f.a,ty=a.m.type,v=f.u,[a1,a2,a3]=ty==='flip'?[.24,.76,.97]:ty==='spin'?[.18,.74,.96]:a.T<.15?[.46,.50,.92]:[W1,W2,W3], wl=1-s5(0,a1,v),wr=s5(a2,a3,v),e0=f.e0,e1=f.e1,x0=e0.kind===2?e0.X(e0.b):e0.x,h0=shoeYaw(i,e0.kind===2?e0.H(e0.b):e0.h,YAW.at(e0.b)),ho=e0.kind===3,C0_=[x0,surf(e0.s,x0)+(ho?e0.up*s5(0,.8,min(1,(e0.b-e0.a)/.16)):0),stringZ(e0.s,x0)+(ho?e0.z:0)],C1=[e1.kind===2?e1.X(e1.a):e1.x,0,0],h1=shoeYaw(i,e1.kind===2?e1.H(e1.a):e1.h,YAW.at(e1.a)); {const lg=e1.a-a.b; C1[1]=surf(e1.s,C1[0])+max(0,f.left-lg)*min(26,.85*max(4,-a.v1[1]))+(lg>.004?.15*ss(0,lg,f.left):0)} C1[2]=stringZ(e1.s,C1[0]);
        const l0=solePose(i,C0_,h0,50*DEG),l1=solePose(i,C1,h1,24*DEG); const polar=p=>{const v=sub(p,H[i]),r=len(v)||1e-6,d=clamp(-v[1]/r,-1,1),th=Math.acos(d),n=hypot(v[0],v[2])||1;return [v[0]/n*th,v[2]/n*th,min(r,l.L*.9985)]},wa=max(0,1-wl-wr),q=[kv[i].A,l0.N,l1.N].map(polar),m=[0,1,2].map(e=>(q[0][e]*wa+q[1][e]*wl+q[2][e]*wr)/(wa+wl+wr)),th=hypot(m[0],m[1]),sn=th>1e-6?sin(th)/th:1; N=add(H[i],[m[0]*sn*m[2],-cos(th)*m[2],m[1]*sn*m[2]]); pole=add(add(mul(air(N),max(0,1-wl-wr)),knee(h0,N),wl),knee(h1,N),wr); fl2={wl,wr,l0,l1,ft:kv[i].ft} }
      const loose=fl2||(legs[i]&&legs[i].step); if(loose){ const near=len(sub(N,H[i])),v=fl2?(1-fl2.wl)*(1-fl2.wr):ss(0,.3,legs[i].v)*(F[i].e.kind===3?1:ss(1,.7,legs[i].v)); if(near<.60) N=add(N,UP,-softp(.42-near,.03)*v) }
      for(let it=0;it<3;it++){                                                                // a loose foot is posed, measured against the strings below it and lifted if it would dip under them
        const k=twoBone(H[i],N,l.l1,l.l2,pole,legs[i]&&legs[i].pl===1?.03:0), nn=unit(cross(k.dir,k.p)), at=unit(sub(k.mid,H[i])), as_=unit(sub(k.end,k.mid)), n0=unit(cross(l.a,FWD)), n1=unit(cross(l.b,FWD)); let Qth=pairQ(at,nn,l.a,n0), Qsh=pairQ(as_,nn,l.b,n1);
        if(fl2){ const iq=qc(Qsh); let rel=rx(fl2.ft); if(fl2.wl>0) rel=qs(rel,qm(iq,fl2.l0.qf),fl2.wl); if(fl2.wr>0) rel=qs(rel,qm(iq,fl2.l1.qf),fl2.wr); Qft=qm(Qsh,rel); const tb=.35*fl2.ft*(1-fl2.wr); Qtoe=qm(Qft,rx(-tb*.6-50*DEG*fl2.wl*fl2.wl)); if(fl2.wr>0) Qtoe=qm(Qft,qs(qm(qc(Qft),Qtoe),qm(qc(Qft),fl2.l1.qt),fl2.wr*fl2.wr)) }
        const Pt=add(k.end,qv(Qft,sub(J['toe_'+s],J['foot_'+s])));
        if(loose&&it<2){ let need=-1; for(const p of [add(k.end,qv(Qft,[0,-ANK,HEEL[2]])),add(Pt,qv(Qtoe,[0,-TOE[1],0])),add(Pt,qv(Qtoe,[0,-TOE[1]+.012,.125]))]){ const sz=clamp((p[2]-stringZ(0,p[0]))/(stringZ(5,p[0])-stringZ(0,p[0]))*5,0,5); need=max(need,surf(sz,p[0])+.001-p[1]) } if(need>0){ N=add(k.end,UP,need); continue } }
        { const ff=qv(Qft,FWD),sf=qv(Qsh,FWD),p1=unit(perp(ff,as_)),p2=unit(perp(sf,as_)),sz=len(perp(ff,as_))*len(perp(sf,as_)),an=atan2(dot(cross(p2,p1),as_),dot(p1,p2))*ss(.25,.75,sz),tw=.42*soft(an,1); Qsh=qm(qa(as_,tw),Qsh); (r.ft=r.ft||[])[i]=an }
        B['thigh_'+s]={p:H[i],m:lin(Qth,l.a,k.k),q:Qth}; B['shin_'+s]={p:k.mid,m:lin(Qsh,l.b,k.k),q:Qsh}; B['foot_'+s]={p:k.end,m:lin(Qft,UP),q:Qft}; B['toe_'+s]={p:Pt,m:lin(Qtoe,UP),q:Qtoe}; (r.over=r.over||[])[i]=k.over; break } }
    r.P=P; r.hw=hw; r.GR=GR; return r }
  const gripPoint=(G,i)=>[G.x+sg[i]*.092,G.y,G.z];
  function gripTurn(i,dirH){ const a=arm[i]; /* overhand: knuckles away from him, palm down on the string, thumbs together */ const ax=[sg[i]*0+1,0,0], d=unit([0,dirH[1],dirH[2]]); const c=mul(ax,1), n=cross(c,d); /* c x d = n for the finger axis */ return pairQ(d,cross(d,n),a.d,cross(a.d,a.n)) }

  // ---------------------------------------------------------------- 3 springs over the whole film
  const TB=new Float32Array(NS*NC), HD=new Float32Array(NS*3), CY=new Float32Array(NS), DR=new Float32Array(NS);
  const P1=new Float64Array(NS*3), c=new Float64Array(NC), tmp=new Float64Array(NC);
  for(let i=0;i<NS;i++){ const t=i/HZ,r=root(t),G=r.g?groove(r.g,t):null,p=G?add(r.P,grooveBody(G,YAW.at(t))):r.P; P1.set(p,3*i) }
  const acc=new Float64Array(NS*3); for(let i=1;i<NS-1;i++) for(let k=0;k<3;k++) acc[3*i+k]=(P1[3*i+3+k]-2*P1[3*i+k]+P1[3*i-3+k])*HZ*HZ; { const s=acc.slice(); for(let i=2;i<NS-2;i++) for(let k=0;k<3;k++) acc[3*i+k]=(s[3*i-6+k]+2*s[3*i-3+k]+3*s[3*i+k]+2*s[3*i+3+k]+s[3*i+6+k])/9 }
  const LAG=[[0,3,0],[3,6,.006],[6,9,.014],[9,12,.02],[12,15,.0],[AL,AL+6,.022],[AL+6,AL+9,.045],[AR,AR+6,.030],[AR+6,AR+9,.05],[LL,HY,0]];
  const S=()=>({x:0,v:0}), go=(s,target,force,w,z)=>{const h=1/HZ/2;for(let n=0;n<2;n++){s.v+=h*(w*w*(target-s.x)-2*z*w*s.v+force);s.x+=h*s.v}return s.x};
  const sp={sP:S(),sR:S(),sY:S(),dP:S(),dR:S(),hy:S(),hp:S(),hr:S(),ex:S(),ey:S(),f:[0,1,2,3,4,5,6].map(S),a:[0,1].map(()=>[S(),S(),S()])}; let prevYaw=0,yawV=0,look0=0; const blinkT=[], NOTE=[]; let first=true;
  // blinks: .12 s, 2.2 to 3.8 s apart, only while he stands (never in a jump, never at a pull)
  { let t=1.1,n=0; const free=t=>![-.04,.04,.12,.18].some(d=>where(t+d)[1])&&!HAULS.some(h=>t>h.t0-.15&&t<h.tr+.12); while(t<dur){ if(free(t)){blinkT.push([t,.12]);t+=2.2+1.6*rnd(n++,201)} else t+=.02 } }
  const hit=(t)=>{let v=0;for(const o of strong){const d=t-o[0];if(d>-.02&&d<.5)v+=min(1.1,o[1])*(d<0?0:(d/.05)*exp(1-d/.05))}return min(1.3,v)};
  const bones0={};
  if(light) for(let i=0;i<NS;i+=4){ const t=i/HZ; for(const [a,b,l] of LAG) keyed(t-l,c,a,b); fromArc(c,AL); fromArc(c,AR); for(let k=HY;k<NC;k++) c[k]=0; const r=root(t); groovePose(r.g?groove(r.g,t):null,c,t); solve(t,c,bones0); const h=add(bones0.head.p,mv(bones0.head.m,[0,.60,-.02])),j0=max(0,i-4); for(let j=i?j0+1:0;j<=min(i+3,NS-1);j++) HD.set(i&&j<=i?mix([HD[3*j0],HD[3*j0+1],HD[3*j0+2]],h,(j-j0)/4):h,3*j) }
  else for(let i=0;i<NS;i++){ const t=i/HZ; for(const [a,b,l] of LAG) keyed(t-l,c,a,b); fromArc(c,AL); fromArc(c,AR); const r0=root(t),G=r0.g?groove(r0.g,t):null; groovePose(G,c,t);
    // breath and small balance work on the string
    const br=sin(TAU*t*.62),gd=r0.air?0:1; c[C0.cP]-=1.3*br*gd; c[C0.sP]+=.6*br*gd; c[C0.lz]+=1.5*noise(t*1.9,401)*gd; c[C0.lx]+=1.1*noise(t*1.7,402)*gd; c[C0.hR]+=1.4*noise(t*2.3,403)*gd;
    if(G&&G.st!=='airguitar'){ const h=hit(t)*G.e; c[C0.dP]+=6*h; c[AL+1]+=.7*h; c[AR+1]+=.7*h }
    const H=haulAt(t); if(H){ const w=ss(H.tg,H.th,t)*(1-ss(H.tr-.01,H.tr+.02,t)),kk=(H.k(min(t,H.tr))-1)*w; c[C0.lx]-=34*kk*.72*H.hs;c[C0.lz]-=34*kk*.7;c[C0.sP]-=26*kk;c[C0.dP]-=18*kk; const q=(k,f)=>noise(t*f,410+k)*w; c[C0.lx]+=2.2*q(1,15);c[C0.lz]+=1.8*q(2,17);c[C0.sR]+=2.2*q(3,19);c[C0.cP]+=2*q(4,21);c[C0.dR]+=5*q(5,16);c[C0.dP]+=4*q(6,18) }
    const y=YAW.at(t), yd=i?wrap(y-prevYaw)*HZ:0, ya=clamp((yd-yawV)*HZ,-900,900); prevYaw=y; yawV=i>1?yd:0; const fl=r0.flip?1:0, hz=H?0:1;
    const ax=acc[3*i],ay=acc[3*i+1],az=acc[3*i+2], F_=fwdOf(y),L_=lat(y), af=clamp(ax*F_[0]+az*F_[2],-900,900)*(1-fl),al=clamp(ax*L_[0]+az*L_[2],-900,900)*(1-fl), au=clamp(ay,-900,900)*(1-fl)*hz;
    // cloth-like lag of spine and chest
    const eP=go(sp.sP,0,-.030*af*57+.013*au*57,21,.38), eR=go(sp.sR,0,.026*al*57,20,.38), eY=go(sp.sY,0,-ya*57*.10,17,.42); const p=soft(eP,13),q=soft(eR,12),yy=soft(eY,24)*(r0.a&&r0.a.turn?.5:1); c[C0.sP]+=p*.5;c[C0.cP]+=p*.6;c[C0.sR]+=q*.5;c[C0.cR]+=q*.6;c[C0.sY]+=yy*.45;c[C0.cY]+=yy*.55;
    // hands swing like small weights
    for(let k=0;k<2;k++){ const A3=sp.a[k],o=k?OR:OL,g=sg[k],m=hz*.62; const X=go(A3[0],0,-al*g*m*10,18,.36),Y=go(A3[1],0,-au*m*10,17+k,.34),Z=go(A3[2],0,-af*m*10,18,.36); c[o]=soft(X,2.0);c[o+1]=soft(Y,2.6);c[o+2]=soft(Z,2.0) }
    for(let k=HY;k<OL;k++) c[k]=0; const r=solve(t,c,bones0);
    // gaze. The eyes go to what he is looking at; the head goes most of the way and is cheated towards the lens, so that his face can be read
    while(look0<LOOK.length-1&&LOOK[look0+1].t<=t) look0++; const l=LOOK.length&&LOOK[look0].t<=t?LOOK[look0]:{k:'mid'}, hd=bones0.head.p, lens=camAt(t), cyw=wrap(r.chestYaw), off_=wrap(lens.az-cyw); let gy,gp,hyT,hpT;
    if(l.k==='pt'){ const v=sub(l.p,add(hd,UP,.3)); gy=atan2(v[0],v[2]); gp=atan2(-v[1],max(.6,hypot(v[0],v[2]))); const dc=wrap(lens.az-gy); hyT=gy+(abs(dc)<2.3?.34*dc:0); hpT=.45*gp-.35*lens.el } else if(l.k==='cam'&&abs(off_)<2.1){ gy=hyT=lens.az+.05*sin(t); gp=-lens.el; hpT=-.8*lens.el } else { gy=hyT=cyw+clamp(off_,-1.6,1.6)*.6; gp=-.05-.5*lens.el; hpT=-.05-.4*lens.el }
    const gw=c[C0.gw], rel=y=>clamp(wrap(y-r.chestYaw)/DEG,-150,150), tgtY=clamp(rel(hyT),-60,60)*gw+c[C0.dY], cp=r.chestPitch/DEG, tgtP=clamp(hpT/DEG,-24,14)*gw+c[C0.dP]*.75+.30*cp*(1-.35*gw), tgtR=c[C0.dR]-.12*tgtY*.4+.35*(c[C0.hR]+c[C0.sR]+c[C0.cR]);
    if(first){sp.hy.x=tgtY;sp.hp.x=tgtP;sp.hr.x=tgtR} c[HY]=clampSoft(go(sp.hy,tgtY,-ya*57*.05,24,.72),-70,70); c[HP]=go(sp.hp,tgtP,soft((.030*au+.02*-af)*57*1.0,900),23,.50); c[HR]=go(sp.hr,tgtR,.024*al*57,20,.45);
    // face: wide awake and delighted. The neutral lids of the doll hang, so awake is well below zero; wide open in the air. He grits his teeth only while the string is all the way out, and laughs when it snaps back
    { const air=r0.air?ss(0,.2,r0.u)*(1-.5*ss(.85,1,r0.u)):0, off=H?1-ss(H.tr-.03,H.tr+.02,t):0, pull=H?ss(H.th-.09,H.th+.02,t)*off:0, st=pull?pull*(.66+.16*exp(-max(0,t-H.th)/.16)):0, ac=G&&G.st!=='look'?hit(t)*G.e:0, sing=G&&G.st!=='look'?G.e*ss(-.15,.45,noise(t*.9,431))*(.5+.5*cos(TAU*(2*G.b-.15))):0, bd=clamp(c[C0.bd])*(1-air), bu=clamp(.75*c[C0.bu]+.18+.15*air+.20*ac-.6*bd,0,.68), sm=lerp(min(1.25,.40+.90*c[C0.sm]+.10*ac+.10*sing),.22,pull), mo=clamp(.13+.72*c[C0.mo]+.22*ac+.05*air+.22*sing,0,.62), ck=clamp(c[C0.ck]+.30*sm), lid=-.43-.13*air-.10*bu-.5*st+.05*ck;
      [mo,sm,st,ck,bu,bd,lid].forEach((v,k)=>{ const f=sp.f[k]; if(first) f.x=v; v=go(f,v,0,40,1); if(k<6) c[FC+k]=v; else c[BL]=v }); let bl=0; for(const [b,w] of blinkT) if(t>b&&t<b+w) bl=max(bl,pow(sin(PI*pow((t-b)/w,.8)),.8)); c[BL]=lerp(c[BL],1,bl) }
    first=false; NOTE.push({cy:r.chestYaw/DEG,cp,ey:rel(gy)*max(gw,.6),ep:gp/DEG,pn:bones0.neck.p.slice(),qc:bones0.chest.q.slice(),qf:r.Qf,ly:r0.a&&r0.a.turn?max(380,1.8*abs(r0.a.turn)/DEG/r0.a.T):380,lp:G&&G.st==='headbang'?900:300});
    TB.set(c,i*NC); CY[i]=y; DR[i]=r.drop }
  // the head may lead or follow, but it never whips: its turn in the world is limited forwards and backwards in time (the mean of both has no lag) and rounded off. Then the eyes make up for what the head leaves
  if(!light){ const calm=(W,L)=>{ const f=W.slice(),b=W.slice(),o=new Float64Array(NS); for(let i=1;i<NS;i++){const d=L[i]/HZ;f[i]=f[i-1]+clamp(W[i]-f[i-1],-d,d)} for(let i=NS-2;i>=0;i--){const d=L[i+1]/HZ;b[i]=b[i+1]+clamp(W[i]-b[i+1],-d,d)} for(let i=0;i<NS;i++){let v=0,w=0;for(let k=-4;k<=4;k++){const j=clamp(i+k,0,NS-1),g=exp(-k*k/7);v+=g*(f[j]+b[j]);w+=2*g} o[i]=v/w} return o };
    const wide=f=>{const v=NOTE.map(f);return v.map((x,i)=>{let m=x;for(let k=-6;k<=6;k+=2)m=max(m,v[clamp(i+k,0,NS-1)]);return m})}, near=d=>wrap(d*DEG)/DEG, W=[0,1,2].map(()=>new Float64Array(NS)); for(let i=0;i<NS;i++){ const o=i*NC,n=NOTE[i],y=n.cy+TB[o+HY]; W[0][i]=i?W[0][i-1]+near(y-W[0][i-1]):y; W[1][i]=n.cp+clampSoft(TB[o+HP]-n.cp,-74,44); W[2][i]=TB[o+HR] }
    { const w0=W[0].slice(), lead=NOTE.map(n=>n.ly>380?8:2); for(let i=0;i<NS;i++){ let a=0; for(let k=-12;k<=12;k++) a+=lead[clamp(i+k,0,NS-1)]/25; const f=min(i+a,NS-1.001),j=floor(f); W[0][i]=lerp(w0[j],w0[j+1],f-j) } }
    const Y=calm(W[0],wide(n=>n.ly)),P=calm(W[1],wide(n=>n.lp)),Z=calm(W[2],NOTE.map(()=>200)), ex=S(), ey=S();
    for(let i=0;i<NS;i++){ const o=i*NC,n=NOTE[i],hy=clampSoft(near(Y[i]-n.cy),-84,84),hp=n.cp+clampSoft(P[i]-n.cp,-86,66),hr=clampSoft(Z[i],-30,30); TB[o+HY]=hy; TB[o+HP]=hp; TB[o+HR]=hr; TB[o+EX]=go(ex,clamp((n.ey-hy)/30,-.9,.9),0,60,.9); TB[o+EY]=go(ey,clamp((n.ep-hp)/24,-.3,.38),0,60,.9);
      let q=qm(ry((n.cy+hy)*DEG),qm(rx(hp*DEG),rz(-hr*DEG))); if(n.qf) q=qm(n.qf,q); HD.set(add(add(n.pn,mv(lin(qs(n.qc,q,.5),UP),oHd)),qv(q,[0,.60,-.02])),3*i) } }
  // On the very fast run, the trunk and hands travel on a longer arc
  // than the feet. This symmetric filter reads only the precomputed pose.
  if(!light) {
    const src=TB.slice(), limbs=new Float64Array(NC);
    for(let i=0;i<NS;i++){
      const t=i/HZ,fast=ss(36.85,37.18,t)*(1-ss(46.015,46.224,t));
      const run=max(fast,.82*ss(.15,.55,t)*(1-ss(36.75,37.5,t)));
      if(!run)continue;
      let sum=0;limbs.fill(0);
      for(let j=-10;j<=10;j++){
        const w=exp(-.5*(j/4.4)**2);sum+=w;
        for(let l=0;l<NC;l++)limbs[l]+=w*src[(i+j)*NC+l];
      }
      for(let l=0;l<NC;l++){
        const amp=l<AL?.73:l<LL?.89:l<FC?.58:l>=OL?.75:0;
        const k=i*NC+l;
        TB[k]=lerp(src[k],limbs[l]/sum,amp*run);
      }
    }
  }
  // At lift-off or touchdown a reach peak can lie between samples.
  if(!light) {
    const pose=new Float64Array(NC), bones={};
    for (const a of as) for(const t of [a.a-.00001,a.b+.00001]) {
      if(t<=33||t>dur)continue;
      channels(t,pose);
      const h=solve(t,pose,bones).drop, i=floor(t*HZ);
      DR[i]=max(DR[i],h); DR[i+1]=max(DR[i+1],h);
    }
  }
  { const R=9,s=new Float32Array(NS); for(let i=0;i<NS;i++) for(let k=-R;k<=R;k++){const j=i+k; if(j>=0&&j<NS&&DR[j]>0) s[i]=max(s[i],DR[j]*(.5+.5*cos(PI*k/(R+1))))} SAG=new Float32Array(NS); for(let i=0;i<NS;i++){let v=0,w=0;for(let k=-3;k<=3;k++){const j=clamp(i+k,0,NS-1),g=4-abs(k);v+=g*s[j];w+=g} SAG[i]=max(v/w,DR[i])} }
  // sampled channels at any time
  function channels(t,o){ const f=clamp(t*HZ,0,NS-1.0001),i=floor(f),u=f-i,a=max(0,i-1)*NC,b=i*NC,d=min(NS-1,i+1)*NC,e=min(NS-1,i+2)*NC,u2=u*u,u3=u2*u,p=(-u3+2*u2-u)/2,q=(3*u3-5*u2+2)/2,r=(-3*u3+4*u2+u)/2,s=(u3-u2)/2; for(let k=0;k<NC;k++)o[k]=TB[a+k]*p+TB[b+k]*q+TB[d+k]*r+TB[e+k]*s; skate.pose(t,o,C0,AL,AR,OL,OR,HP,HR); return encore(t,o,C0,AL,AR,BL,RK,HY,HP,HR,EX,EY,OL,OR) }

  // ---------------------------------------------------------------- hair: seven chains of three links, simulated in the world, stored in the head's frame
  const names=['hfl','hfr','hsl','hsr','hbl','hbr','hbc'].filter(n=>R[n+'_1']&&R[n+'_2']&&R[n+'_3']), TIP={hfl:[4.8,21.6,1.4],hfr:[-4.8,21.6,1.4],hsl:[5.1,21.5,-1.1],hsr:[-5.1,21.5,-1.1],hbl:[2.9,21.3,-4.4],hbr:[-2.9,21.3,-4.4],hbc:[0,21.2,-4.8]};
  const HC=names.map(n=>{const p=[1,2,3].map(j=>sub(J[n+'_'+j],J.head)); p.push(sub(mul(TIP[n],K),J.head)); return {n,p,fr:n[1]==='f'||n[1]==='s'?sign(p[1][0]):0,l:[1,2,3].map(j=>len(sub(p[j],p[j-1])))}}), HN=HC.length*9; let HT=null;
  function hairSim(){                                                                         // runs once, when the hair is first asked for. Plain numbers only: 2 million point updates
    HT=new Float32Array(NS*max(1,HN)); const nC=HC.length; if(!nC) return; const X=new Float64Array(nC*12),Y=new Float64Array(nC*12),P=new Float64Array(nC*12),D=new Float64Array(nC*12),sb=5,dt=1/HZ/sb,d2=dt*dt,G=170,W2=[0,1100,520,300],LM=[0,cos(.72),cos(.80),cos(.85)],LS=[0,sin(.72),sin(.80),sin(.85)],o={}; HC.forEach((h,a)=>h.p.forEach((p,j)=>{P.set(p,a*12+j*3);if(j)D.set(unit(sub(p,h.p[j-1])),a*12+j*3)}));
    const headAt=i=>{ channels(i/HZ,c); solve(i/HZ,c,o); return {p:o.head.p,q:o.head.q,c:o.chest.p,cq:o.chest.q} };
    const advance=(A,B)=>{ for(let s=1;s<=sb;s++){ const f=s/sb,M=mq(qs(A.q,B.q,f)),N=mq(qs(A.cq,B.cq,f)),px=lerp(A.p[0],B.p[0],f),py=lerp(A.p[1],B.p[1],f),pz=lerp(A.p[2],B.p[2],f),cx=lerp(A.c[0],B.c[0],f),cy=lerp(A.c[1],B.c[1],f),cz=lerp(A.c[2],B.c[2],f), gx=G*M[1],gy=G*M[4]-G,gz=G*M[7];      // gravity, minus the part that shaped the hair at rest
      for(let a=0;a<nC;a++){ const h=HC[a],k=a*12; for(let j=0;j<4;j++){ const q=k+j*3,x=P[q],y=P[q+1],z=P[q+2],tx=px+M[0]*x+M[1]*y+M[2]*z,ty=py+M[3]*x+M[4]*y+M[5]*z,tz=pz+M[6]*x+M[7]*y+M[8]*z; if(!j){X[q]=tx;X[q+1]=ty;X[q+2]=tz;continue} const w=W2[j],vx=X[q]-Y[q],vy=X[q+1]-Y[q+1],vz=X[q+2]-Y[q+2],e=11.5/dt, ax=w*(tx-X[q])-e*vx+gx,ay=w*(ty-X[q+1])-e*vy+gy,az=w*(tz-X[q+2])-e*vz+gz; Y[q]=X[q];Y[q+1]=X[q+1];Y[q+2]=X[q+2]; X[q]+=vx+ax*d2;X[q+1]+=vy+ay*d2;X[q+2]+=vz+az*d2 }
        for(let it=0;it<3;it++) for(let j=1;j<4;j++){ const q=k+j*3,r=q-3,x=X[q]-X[r],y=X[q+1]-X[r+1],z=X[q+2]-X[r+2],l=sqrt(x*x+y*y+z*z)||1e-6,e=(l-h.l[j-1])/l,u=j===1?e:e*.6; X[q]-=x*u;X[q+1]-=y*u;X[q+2]-=z*u; if(j>1){X[r]+=x*e*.4;X[r+1]+=y*e*.4;X[r+2]+=z*e*.4} }
        // a lock bends only so far: rest directions are carried along the chain
        const T=[]; for(let j=1;j<4;j++){const q=k+j*3,x=D[q],y=D[q+1],z=D[q+2];T.push(M[0]*x+M[1]*y+M[2]*z,M[3]*x+M[4]*y+M[5]*z,M[6]*x+M[7]*y+M[8]*z)}
        for(let j=1;j<4;j++){ const q=k+j*3,r=q-3,i=j*3-3,ax=T[i],ay=T[i+1],az=T[i+2]; let x=X[q]-X[r],y=X[q+1]-X[r+1],z=X[q+2]-X[r+2]; const l=sqrt(x*x+y*y+z*z)||1e-6; x/=l;y/=l;z/=l; let d=x*ax+y*ay+z*az; if(d<LM[j]){ let ox=x-ax*d,oy=y-ay*d,oz=z-az*d; const n=sqrt(ox*ox+oy*oy+oz*oz)||1e-6; d=LM[j]; x=ax*d+ox/n*LS[j];y=ay*d+oy/n*LS[j];z=az*d+oz/n*LS[j]; const L=h.l[j-1]; X[q]=X[r]+x*L;X[q+1]=X[r+1]+y*L;X[q+2]=X[r+2]+z*L }
          const wx=ay*z-az*y,wy=az*x-ax*z,wz=ax*y-ay*x,m=1/(1+d); for(let e=j*3;e<9;e+=3){const vx=T[e],vy=T[e+1],vz=T[e+2],g=(wx*vx+wy*vy+wz*vz)*m;T[e]=d*vx+wy*vz-wz*vy+wx*g;T[e+1]=d*vy+wz*vx-wx*vz+wy*g;T[e+2]=d*vz+wx*vy-wy*vx+wz*g} }
        for(let j=1;j<4;j++){ const q=k+j*3; let dx=X[q]-px,dy=X[q+1]-py,dz=X[q+2]-pz,x=M[0]*dx+M[3]*dy+M[6]*dz,y=M[1]*dx+M[4]*dy+M[7]*dz,z=M[2]*dx+M[5]*dy+M[8]*dz,hit=false; if(h.fr&&z>-.04&&x*h.fr<.36){x=h.fr*.36;hit=true} const ex=x/.45,ey=(y-.60)/.535,ez=(z+.02)/.45,m=sqrt(ex*ex+ey*ey+ez*ez); if(m<1){const e=1/max(m,.2);x*=e;y=.60+(y-.60)*e;z=-.02+(z+.02)*e;hit=true} if(hit){X[q]=px+M[0]*x+M[1]*y+M[2]*z;X[q+1]=py+M[3]*x+M[4]*y+M[5]*z;X[q+2]=pz+M[6]*x+M[7]*y+M[8]*z}      // off the face, out of the skull
          dx=X[q]-cx;dy=X[q+1]-cy;dz=X[q+2]-cz; x=N[0]*dx+N[3]*dy+N[6]*dz;y=N[1]*dx+N[4]*dy+N[7]*dz;z=N[2]*dx+N[5]*dy+N[8]*dz; if(y>0){const bx=x/.40,by=(y-.27)/.17,bz=z/.30,n=sqrt(bx*bx+by*by+bz*bz); if(n<1){const e=1/max(n,.3);x*=.5+.5*e;y=.27+(y-.27)*e;z*=.5+.5*e;X[q]=cx+N[0]*x+N[1]*y+N[2]*z;X[q+1]=cy+N[3]*x+N[4]*y+N[5]*z;X[q+2]=cz+N[6]*x+N[7]*y+N[8]*z}} } } } };                              // and lying on the shoulders
    const a=headAt(0),b=headAt(1),v=sub(b.p,a.p),back=k=>({...a,p:add(a.p,v,k),c:add(a.c,v,k)}); let A=back(-60); for(let q=0;q<nC*4;q++){ const p=add(A.p,qv(A.q,[P[q*3],P[q*3+1],P[q*3+2]])); X.set(p,q*3); Y.set(add(p,v,-1/sb),q*3) } for(let k=-59;k<=0;k++){const n=back(k);advance(A,n);A=n}      // a run-up, so the first picture already streams
    for(let i=0;i<NS;i++){ const B=headAt(i),M=mq(B.q); if(i) advance(A,B); A=B; for(let n=0;n<nC;n++) for(let j=1;j<4;j++){ const q=n*12+j*3,x=X[q]-B.p[0],y=X[q+1]-B.p[1],z=X[q+2]-B.p[2],e=i*HN+n*9+(j-1)*3; HT[e]=M[0]*x+M[3]*y+M[6]*z;HT[e+1]=M[1]*x+M[4]*y+M[7]*z;HT[e+2]=M[2]*x+M[5]*y+M[8]*z } } }
  function hairAt(t,B){ if(!HC.length) return; if(!HT) hairSim(); const f=clamp(t*HZ,0,NS-1.0001),i=floor(f),u=f-i,hd=B.head; for(let a=0;a<HC.length;a++){ const h=HC[a]; let prev=h.p[0],Q=[0,0,0,1]; for(let j=1;j<4;j++){ const o=a*9+(j-1)*3,g=k=>lerp(HT[i*HN+o+k],HT[(i+1)*HN+o+k],u),p=[g(0),g(1),g(2)],d0=unit(sub(h.p[j],h.p[j-1])),d1=unit(sub(p,prev)); Q=qm(q2(qv(Q,d0),d1),Q); const W=qm(hd.q,Q); B[h.n+'_'+j]={p:add(hd.p,mv(hd.m,prev)),m:lin(W,UP),q:W}; prev=add(prev,d1,h.l[j-1]) } } }

  // ---------------------------------------------------------------- what the other modules see
  function state(t,perform=false){ t=clamp(t,0,dur+.4); const r=root(t,perform),i=moveAt(t),m=data.moves[i]||{type:'groove',t0:0,t1:dur}, F=[plannedSole(0,t,r),plannedSole(1,t,r)]; const G=r.g?groove(r.g,t):null,P=G?add(r.P,grooveBody(G,YAW.at(t))):r.P; if(r.g) weights(r,t,F,P);
    const contactFeet=r.play?.roll?F.map((f,i)=>transfer(i,t,r)??f):F;
    const contacts=[]; for(const f of contactFeet) if(f.pl) contacts.push({s:f.s,x:f.x,y:surf(f.s,f.x)-.06*f.w,z:stringZ(f.s,f.x)+footBend(t,f),w:f.w}); if(r.duet&&t>=r.duet.tg&&t<r.duet.tr)
      contacts.push({...gripAt(r.duet,t),hand:true,w:1});
    if(r.play&&!r.play.jump){
      if(r.play.side){
        for(const c of contacts)if(!r.play.roll||t<r.play.R.b||c.s!==r.play.high)c.support=true;
      }
      else if(r.play.brace && contacts.length>1)contacts[0].support=true;
      if(r.play.touches)contacts.push(...r.play.touches);
      if(r.play.hand)contacts.push(r.play.hand);
    }
    const grounded=F.some(f=>f.pl), f=clamp(t*HZ,0,NS-1.001),j=floor(f),u=f-j,H=haulAt(t), pos=r.B; if(grounded)pos[1]-=sink(F);
    const e=1/480,a=root(max(0,t-e),perform),b=root(t+e,perform),dt=t+e-max(0,t-e), k=r.air?r.k:r.k, nx=as[r.air?r.k:r.k]; const V=(x,y,z)=>new THREE.Vector3(x,y,z);
    return {pos:V(...pos),grounded,type:m.type,move:m,index:i,u:clamp((t-m.t0)/max(1e-6,m.t1-m.t0)),vel:V((b.B[0]-a.B[0])/dt,(b.B[1]-a.B[1])/dt,(b.B[2]-a.B[2])/dt),head:V(lerp(HD[3*j],HD[3*j+3],u),lerp(HD[3*j+1],HD[3*j+4],u)+(r.lift??0),lerp(HD[3*j+2],HD[3*j+5],u)),yaw:wrap(YAW.at(t))*(1-(r.play?.w??0)),contacts,haul:H&&t>=H.tg&&t<=H.tr?gripAt(H,t):null,next:nx?{t:nx.b,x:nx.B1[0],y:nx.B1[1],z:nx.B1[2]}:null} }
  return {gs,as,HAULS,STEPS,camAt,root,sole,solve,channels,hairAt,state,YAW,NC,C0,surf,PK,LOOK,arm,leg,where,groove,NS,TB,HC,J,names} }
const soft=(v,m)=>m*tanh(v/m), clampSoft=(v,a,b)=>v>b*.7?b*.7+soft(v-b*.7,b*.3):v<a*.7?a*.7+soft(v-a*.7,-a*.3):v;

// ------------------------------------------------------------------------------------------------ the rig: finds the bones in the GLB and writes their matrices
const affine=(e,m,p)=>{e[0]=m[0];e[4]=m[1];e[8]=m[2];e[12]=p[0];e[1]=m[3];e[5]=m[4];e[9]=m[5];e[13]=p[1];e[2]=m[6];e[6]=m[7];e[10]=m[8];e[14]=p[2];e[3]=e[7]=e[11]=0;e[15]=1};
export async function createGuy(ctx){
  const {data,loadGLB}=ctx, T=ctx.THREE||THREE; let g=null; const url=ctx.guyURL||'assets/guy.glb', there=ctx.guyURL?true:await fetch(url,{method:'HEAD'}).then(r=>r.ok).catch(()=>false);
  if(there) try{g=await loadGLB(url)}catch(e){console.warn('guy.glb could not be read, using the proxy',String(e).slice(0,200))} if(!g) g=await loadGLB('assets/guy_proxy.glb');
  const group=new T.Group(); group.name='guy'; group.add(g.scene); group.scale.setScalar(K); if(ctx.scene) ctx.scene.add(group); g.scene.updateMatrixWorld(true);
  const bones={}, R={}, rest={}, inv=new T.Matrix4(), M=new T.Matrix4(), W={}, scene=g.scene; group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert();
  scene.traverse(o=>{ if(o.isBone||/^(root|hips|spine|chest|neck|head|(upperarm|forearm|hand|fingers|thigh|shin|foot|toe)_[LR]|h[fsb][lrc]_[123])$/.test(o.name)&&!o.isMesh){ if(bones[o.name]) return; bones[o.name]=o; rest[o.name]=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld); const e=rest[o.name].elements; R[o.name]=[e[12],e[13],e[14]] } });
  let hands=false; scene.traverse(o=>{if(o.morphTargetDictionary&&o.morphTargetDictionary.fist_L!==undefined) hands=true});
  // Who is he playing to? The director plans his shots from where the doll goes, so: a quick rehearsal, the camera plan for it, then the real performance.
  let film=makeFilm(data,R,null,ctx.playToCamera!==false,hands), cam=null; if(ctx.playToCamera!==false){ let full=false; try{ const {createDirector}=await import('./director.js'), n=Math.ceil(data.duration*30)+2; for(let r=0;r<3;r++){ const d=createDirector({...ctx,aimHeight:r===0?2.9434951640707787:undefined,guy:{state:film.state}}), A=new Float32Array(n), E=new Float32Array(n); let off=cam?0:n; for(let i=0;i<n;i++){const t=min(i/30,data.duration-1e-3),q=d.at(t).pos,p=film.state(t).pos; A[i]=atan2(q.x-p.x,q.z-p.z); E[i]=atan2(q.y-p.y-1.7,hypot(q.x-p.x,q.z-p.z)); if(cam&&abs(wrap(A[i]-cam(t).az))>.12) off++} if(off<n*.02) break; cam=t=>{const i=clamp(round(t*30),0,n-1);return {az:A[i],el:E[i]}}; film=makeFilm(data,R,cam,false,hands); full=true; if(off<n*.12) break } }catch(e){ console.warn('no camera plan, he plays to the front:',String(e).slice(0,160)) } if(!full) film=makeFilm(data,R,null,false,hands) }
  const faces=[]; scene.traverse(o=>{ if(o.isMesh||o.isSkinnedMesh){o.frustumCulled=false; if(o.morphTargetDictionary) faces.push(o)} });
  const order=[]; (function walk(o){ if(bones[o.name]===o) order.push(o); for(const c of o.children) walk(c) })(scene); for(const b of order){ b.matrixAutoUpdate=false; W[b.name]=new T.Matrix4() }
  const parentInv=order.map(b=>{ let p=b.parent; while(p&&bones[p.name]!==p&&p!==group) p=p.parent; if(p&&bones[p.name]===p) return {bone:p.name}; const m=new T.Matrix4(); let q=b.parent; m.identity(); const c=[]; while(q&&q!==group){c.push(q);q=q.parent} for(const o of c.reverse()){o.updateMatrix();m.multiply(o.matrix)} return {fix:m.invert()} });
  const c=new Float64Array(film.NC), B={}, tr=new T.Matrix4(), i2=new T.Matrix4(), C0_=film.C0;
  function update(t){ t=clamp(t,0,data.duration+.4); film.channels(t,c); const r=film.solve(t,c,B,true); film.hairAt(t,B); const o=r.B; group.position.set(o[0],o[1],o[2]); group.updateMatrix();
    order.forEach((b,i)=>{ const q=B[b.name], w=W[b.name]; if(q){ affine(M.elements,q.m,[(q.p[0]-o[0])/K,(q.p[1]-o[1])/K,(q.p[2]-o[2])/K]); const p=R[b.name]; tr.makeTranslation(-p[0],-p[1],-p[2]); w.multiplyMatrices(M,tr).multiply(rest[b.name]) } else { const a=parentInv[i]; if(a.bone) w.multiplyMatrices(W[a.bone],i2.copy(rest[a.bone]).invert().multiply(rest[b.name])); else w.copy(rest[b.name]) }
      const a=parentInv[i]; if(a.bone) b.matrix.copy(i2.copy(W[a.bone]).invert()).multiply(w); else b.matrix.multiplyMatrices(a.fix,w); b.matrixWorldNeedsUpdate=true });
    if(faces.length){ const v={blink_L:c[BL],blink_R:c[BL],brow_up:c[C0_.bu],brow_down:c[C0_.bd],mouth_open:c[C0_.mo],smile:c[C0_.sm],strain:c[C0_.st],cheeks:c[C0_.ck],look_left:max(0,c[EX]),look_right:max(0,-c[EX]),look_down:max(0,c[EY]),look_up:max(0,-c[EY])}; for(let i=0;i<2;i++){ const s='LR'[i],q=r.curl[i],k=i?clamp(c[RK])*(1-r.hold[i]):0; v['rock_'+s]=k; v['fist_'+s]=ss(44,98,q)*(1-k); v['spread_'+s]=.85*(1-ss(6,30,q))*(1-k) } for(const f of faces) for(const n in v){const k=f.morphTargetDictionary[n]; if(k!==undefined) f.morphTargetInfluences[k]=clamp(v[n],n[0]==='b'&&n[1]==='l'?-.8:0,n==='smile'?1.25:1)} }
    group.updateMatrixWorld(true); return r }
  update(0); return {group,bones,update,state:t=>film.state(t,!!ctx.dir),film};
}
