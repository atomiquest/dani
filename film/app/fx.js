// Small practical effects around the doll: landing dust and flecks, slide sparks and smoke, step ticks, sweat, warm light pulses.
// Everything is born from data.moves with a seeded random and evaluated in closed form, so update(t) depends on t (and the camera) only.
// create(ctx) -> {group, update(t,camera), lamps, counts(), lists()}. It adds its group to the scene. Feet, hands and head come from ctx.guy.state(t), or from a
// stand-in. The director is taken from ctx.dir or window.F.dir, so that pans smear sparks and flecks correctly. Draw order 1000-1004: after the stage, before its lights.
import * as THREE from 'three';
import {SCALE,boardY,stringY,stringZ,stringR} from './core.js';
const TAU=Math.PI*2, SMEAR=1/400, STREAK=1/60, AIR=new Set(['hop','leap','flip','spin']), {min,max,abs,sin,cos,exp,sqrt,round,ceil}=Math;
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v, mix=(a,b,u)=>a+(b-a)*u, smooth=(a,b,v)=>{const u=clamp((v-a)/(b-a));return u*u*(3-2*u)}, mix3=(a,b,u)=>[mix(a[0],b[0],u),mix(a[1],b[1],u),mix(a[2],b[2],u)];
function rng(seed){let a=Math.imul(seed|0,0x9E3779B1)^0x5bd1e995; const R=()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}; R.r=(p,q)=>p+(q-p)*R(); R.n=()=>(R()+R()+R()-1.5)/.87; R(); return R}
// what a falling grain meets: fingerboard, pickguard, bare body beside the heel, headstock, or nothing
const half=x=>2.10+(SCALE-x)*.73/(SCALE-18.4), floorAt=(x,z)=>x<18.4?.23:x>65?(x<83&&abs(z)<3?-.25:-20):abs(z)<=half(x)?boardY(z):x<23?0:-20;

// ---------- closed-form flight with linear drag k, gravity g and precomputed bounces ----------
const at=(s,q,o)=>{const e=(1-exp(-s.k*q))/s.k,w=s.g/s.k;o[0]=s.p[0]+s.v[0]*e;o[1]=s.p[1]+(s.v[1]+w)*e-w*q;o[2]=s.p[2]+s.v[2]*e;return o};
const vel=(s,q,o)=>{const f=exp(-s.k*q),w=s.g/s.k;o[0]=s.v[0]*f;o[1]=(s.v[1]+w)*f-w;o[2]=s.v[2]*f;return o};
function fly(p,v,{k=3,g=330,e=.35,mu=.65,r=.01,L=1,n=3}){
  const S=[{t:0,p,v,k,g}],a=[0,0,0],b=[0,0,0],H=1/240;
  for(;;){ const s=S[S.length-1]; let lo=0,hit=0,up=true;
    for(let q=H;s.t+q<=L+H;q+=H){at(s,q,a);const d=a[1]-r-floorAt(a[0],a[2]);if(d>=0){up=true;lo=q}else if(up&&d>-.4){hit=q;break}else up=false}
    if(!hit) return S;
    for(let i=0;i<12;i++){const m=(lo+hit)/2;at(s,m,a);if(a[1]-r<floorAt(a[0],a[2]))hit=m;else lo=m}
    at(s,hit,a); vel(s,hit,b); a[1]=floorAt(a[0],a[2])+r; const nz=a[0]>18.4?a[2]/18.4:0,c=1/sqrt(1+nz*nz),vn=(b[1]+b[2]*nz)*c,t=s.t+hit,tv=[b[0]*mu,(b[1]-vn*c)*mu,(b[2]-vn*nz*c)*mu];
    if(-vn*e<7||S.length>n){S.push({t,p:a.slice(),v:[tv[0],0,tv[2]],k:15,g:0,rest:true});return S}
    S.push({t,p:a.slice(),v:[tv[0],tv[1]-e*vn*c,tv[2]-e*vn*nz*c],k,g}) } }
const segAt=(S,a)=>{let i=S.length-1;while(i>0&&S[i].t>a)i--;return i}, posAt=(S,a,o)=>{const s=S[segAt(S,a)];return at(s,a-s.t,o)};

// ---------- stand-in doll for tests and for the case that guy.js is missing ----------
export function standIn(data){
  const M=data.moves,V=(x,y,z)=>new THREE.Vector3(x,y,z), P=t=>{let i=0;while(i<M.length-1&&M[i].t1<=t)i++;const m=M[i],u=clamp((t-m.t0)/max(1e-6,m.t1-m.t0)),air=AIR.has(m.type),e=m.type=='slide'?u*u*(3-2*u)*.6+u*.4:m.type=='haul'||m.type=='groove'?0:u,x=mix(m.x0,m.x1,e),s=mix(m.s0,m.s1,e); return {m,u,air,s,x,y:stringY(s,x)+stringR(s)+(air?4*(m.h||1)*u*(1-u):0),z:stringZ(s,x)}};
  return {state(t){const q=P(t),a=P(t-.004),b=P(t+.004),g=!q.air||q.u<=0||q.u>=1,pull=q.m.type=='haul'?(q.m.pull||.5)*smooth(0,.35,q.u)*smooth(1,.9,q.u):0; return {pos:V(q.x,q.y,q.z),grounded:g,type:q.m.type,move:q.m,u:q.u,vel:V((b.x-a.x)/.008,(b.y-a.y)/.008,(b.z-a.z)/.008),head:V(q.x,q.y+2.92,q.z),yaw:0,contacts:g?[-1,1].map(k=>({s:q.s,x:q.x+k*.23,y:q.y,z:stringZ(q.s,q.x+k*.23),w:.5})):[],haul:q.m.type=='haul'?{s:q.m.s1,x:q.x,y:q.y+.4*pull,z:q.z-pull}:null}}} }

// ---------- dust sprites: eight little puffs, ray-marched once with their own self-shadowing ----------
// R = brightness under even light, G/B = extra when lit from the right / from above (signed), A = opacity
export function makeAtlas(){
  const N=96,D=28,C=4,W=N*C,H=N*2,out=new Uint8Array(W*H*4),R=rng(77),M=32,tab=new Float32Array(M*M*M).map(()=>R()),f=v=>v*v*v*(v*(v*6-15)+10);
  const noise=(x,y,z)=>{const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z),u=f(x-X),v=f(y-Y),w=f(z-Z),i=X&31,j=(Y&31)<<5,k=(Z&31)<<10,I=(X+1)&31,J=((Y+1)&31)<<5,K=((Z+1)&31)<<10,a=tab[i+j+k],b=tab[i+J+k],c=tab[i+j+K],d=tab[i+J+K],p=a+(tab[I+j+k]-a)*u,q=b+(tab[I+J+k]-b)*u,r=c+(tab[I+j+K]-c)*u,s=d+(tab[I+J+K]-d)*u,m=p+(q-p)*v; return m+(r+(s-r)*v-m)*w};
  // octaves turned against each other, so the lattice never shows
  const fbm=(x,y,z,n)=>{let v=0,a=.55,t=0;for(let i=0;i<n;i++){v+=a*noise(x,y,z);t+=a;a*=.52;const X=(.6*x+.64*y-.48*z)*2.13+3.1,Y=(-.8*x+.48*y-.36*z)*2.13+7.7,Z=(.6*y+.8*z)*2.13+1.3;x=X;y=Y;z=Z}return v/t};
  const d=new Float32Array(N*N*D),Tr=[0,1,2,3].map(()=>new Float32Array(N*N*D)),I=(x,y,z)=>x+N*(y+N*z),ds=2/N,dz=2/D,ext=1.7;
  for(let k=0;k<8;k++){ const o=R()*20+3,wisp=k>5,turn=R()*TAU,ct=cos(turn),st=sin(turn),blob=[]; d.fill(0); for(let i=0;i<7;i++){const a=TAU*R(),q=.52*R()**.7;blob.push([cos(a)*q,sin(a)*q*.85,R.r(-.3,.3),1/R.r(.24,.46)**2,R.r(.4,.9)])}
    for(let z=0;z<D;z++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){ const px=(x+.5)*ds-1,py=(y+.5)*ds-1,pz=(z+.5)*dz-1,rr=px*px+py*py+pz*pz; if(rr>.9)continue; const ux=ct*px+st*py,uy=ct*py-st*px,w1=noise(ux*2.3+o,uy*2.3+9,pz*2.3+1)-.5,w2=noise(ux*2.3+5,uy*2.3+o,pz*2.3+7)-.5; let v=0;
      if(wisp){const qx=ux+w1*1.3,qy=uy*.55+w2*.8,a=1-abs(2*fbm(qx*2.1+o,qy*2.1,pz*1.2+o,2)-1),b=fbm(qx*5+o,qy*5+4,pz*4,2);v=1.7*smooth(.66,1,a)**2*smooth(.2,.75,b)*exp(-((ux-.1)**2*2.2+uy*uy*1.6+pz*pz*2.5))}
      else{let g=0;for(const q of blob){const A=px+w1*.5-q[0],B=py+w2*.5-q[1],c=pz-q[2];g+=q[4]*exp(-(A*A+B*B+c*c)*q[3])} if(g<.01)continue; v=g*smooth(.1,.95,fbm(ux*2.2+w1*1.5+o,uy*2.2+w2*1.5,pz*2.2+o,3))*.85}
      d[I(x,y,z)]=v*smooth(.9,.2,rr) }
    for(let z=0;z<D;z++)for(let q=0;q<N;q++){let a=0,b=0,c=0,e=0;for(let i=0;i<N;i++){const j=N-1-i;let n=I(j,q,z);Tr[0][n]=exp(-a*ext*ds);a+=d[n];n=I(i,q,z);Tr[1][n]=exp(-b*ext*ds);b+=d[n];n=I(q,j,z);Tr[2][n]=exp(-c*ext*ds);c+=d[n];n=I(q,i,z);Tr[3][n]=exp(-e*ext*ds);e+=d[n]}}
    for(let y=0;y<N;y++)for(let x=0;x<N;x++){let T=1,A=0,s=0,gx=0,gy=0;for(let z=0;z<D;z++){const n=I(x,y,z),v=d[n];if(!v)continue;const a=1-exp(-v*dz*2.4),c=T*a;A+=c;gx+=c*(Tr[0][n]-Tr[1][n]);gy+=c*(Tr[2][n]-Tr[3][n]);s+=c*(Tr[0][n]+Tr[1][n]+Tr[2][n]+Tr[3][n])*.25;T*=1-a}
      const p=(x+(k%C)*N+W*(y+(k>>2)*N))*4,iA=1/max(A,1e-4);out[p]=clamp(s*iA)*255;out[p+1]=clamp(gx*iA*.5+.5)*255;out[p+2]=clamp(gy*iA*.5+.5)*255;out[p+3]=clamp(A)*255} }
  const t=new THREE.DataTexture(out,W,H,THREE.RGBAFormat); t.generateMipmaps=true; t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter; t.needsUpdate=true; return t }

// ---------- shaders ----------
// Vertex-side lighting from the scene's own lights (key with its shadow map, rim, fill, our pulses) and its environment
const LIT=`#include <common>
 uniform samplerCube fxEnv; uniform float fxEnvI,fxEnvLod,uFlag; uniform vec3 ambientLightColor; void fxAdd(vec3 l,vec3 c);
 #if NUM_DIR_LIGHTS > 0
  struct DirectionalLight{vec3 direction;vec3 color;}; uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
 #endif
 #if NUM_SPOT_LIGHTS > 0
  struct SpotLight{vec3 position;vec3 direction;vec3 color;float distance;float decay;float coneCos;float penumbraCos;}; uniform SpotLight spotLights[NUM_SPOT_LIGHTS];
 #endif
 #if NUM_POINT_LIGHTS > 0
  struct PointLight{vec3 position;vec3 color;float distance;float decay;}; uniform PointLight pointLights[NUM_POINT_LIGHTS];
 #endif
 #if NUM_RECT_AREA_LIGHTS > 0
  struct RectAreaLight{vec3 color;vec3 position;vec3 halfWidth;vec3 halfHeight;}; uniform RectAreaLight rectAreaLights[NUM_RECT_AREA_LIGHTS];
 #endif
 #if NUM_HEMI_LIGHTS > 0
  struct HemisphereLight{vec3 direction;vec3 skyColor;vec3 groundColor;}; uniform HemisphereLight hemisphereLights[NUM_HEMI_LIGHTS];
 #endif
 #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SPOT_LIGHT_SHADOWS > 0
  struct SpotLightShadow{float shadowIntensity;float shadowBias;float shadowNormalBias;float shadowRadius;vec2 shadowMapSize;}; uniform SpotLightShadow spotLightShadows[NUM_SPOT_LIGHT_SHADOWS]; uniform mat4 spotLightMatrix[NUM_SPOT_LIGHT_COORDS]; uniform sampler2DShadow spotShadowMap[NUM_SPOT_LIGHT_SHADOWS];
  float fxShadow(vec3 w){vec4 c=spotLightMatrix[0]*vec4(w,1.);c.xyz/=c.w;if(c.x<0.||c.x>1.||c.y<0.||c.y>1.||c.z>1.)return 1.;return mix(1.,textureLod(spotShadowMap[0],vec3(c.xy,c.z+spotLightShadows[0].shadowBias),0.),spotLightShadows[0].shadowIntensity);}
 #else
  float fxShadow(vec3 w){return 1.;}
 #endif
 #if defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_DIR_LIGHT_SHADOWS > 0
  struct DirectionalLightShadow{float shadowIntensity;float shadowBias;float shadowNormalBias;float shadowRadius;vec2 shadowMapSize;}; uniform DirectionalLightShadow directionalLightShadows[NUM_DIR_LIGHT_SHADOWS]; uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS]; uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
  float fxShadowD(vec3 w){vec4 c=directionalShadowMatrix[0]*vec4(w,1.);c.xyz/=c.w;if(c.x<0.||c.x>1.||c.y<0.||c.y>1.||c.z>1.)return 1.;return mix(1.,textureLod(directionalShadowMap[0],vec3(c.xy,c.z+directionalLightShadows[0].shadowBias),0.),directionalLightShadows[0].shadowIntensity);}
 #else
  float fxShadowD(vec3 w){return 1.;}
 #endif
 float fxAtt(float d,float cut,float dec){float f=1./(pow(d,dec)+.22);if(cut>0.)f*=pow2(saturate(1.-pow4(d/cut)));return f;}
 vec3 fxWorld(vec3 v){return (vec4(v-viewMatrix[3].xyz,0.)*viewMatrix).xyz;}
 vec3 fxAmb(vec3 n){vec3 e=PI*textureLod(fxEnv,(vec4(n,0.)*viewMatrix).xyz,fxEnvLod).rgb*fxEnvI+ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
   for(int i=0;i<NUM_HEMI_LIGHTS;i++) e+=mix(hemisphereLights[i].groundColor,hemisphereLights[i].skyColor,.5*dot(n,hemisphereLights[i].direction)+.5);
  #endif
  return e;}
 void fxLights(vec3 v){ vec3 w=fxWorld(v);
  #if NUM_DIR_LIGHTS > 0
   for(int i=0;i<NUM_DIR_LIGHTS;i++) fxAdd(directionalLights[i].direction,directionalLights[i].color*(i==0?fxShadowD(w):1.)*(i<2?mix(1.,smoothstep(1.35,2.30,w.y),uFlag):1.));      // rim and kicker are flagged off the table, see lights.js
  #endif
  #if NUM_SPOT_LIGHTS > 0
   for(int i=0;i<NUM_SPOT_LIGHTS;i++){vec3 l=spotLights[i].position-v;float d=length(l);l/=d;float a=smoothstep(spotLights[i].coneCos,spotLights[i].penumbraCos,dot(l,spotLights[i].direction))*fxAtt(d,spotLights[i].distance,spotLights[i].decay);fxAdd(l,spotLights[i].color*a*(i==0?fxShadow(w):1.));}
  #endif
  #if NUM_POINT_LIGHTS > 0
   for(int i=0;i<NUM_POINT_LIGHTS;i++){vec3 l=pointLights[i].position-v;float d=length(l)+1e-4;fxAdd(l/d,pointLights[i].color*fxAtt(d,pointLights[i].distance,pointLights[i].decay));}
  #endif
  #if NUM_RECT_AREA_LIGHTS > 0
   for(int i=0;i<NUM_RECT_AREA_LIGHTS;i++){vec3 l=rectAreaLights[i].position-v;float d=length(l);l/=d;vec3 n=cross(rectAreaLights[i].halfWidth,rectAreaLights[i].halfHeight);fxAdd(l,rectAreaLights[i].color*max(dot(l,n),0.)*4./(d*d+1.));}
  #endif
 }`;
const PUFF_V=LIT+`
 attribute vec4 a0,a1,a2; varying vec2 vU; varying vec3 vC,vX,vY,vK; vec3 gC,gX,gY,gV; vec2 gR,gU; float gc,gs;
 void fxAdd(vec3 l,vec3 c){float g=.28,m=dot(-l,gV);c*=(1.-g*g)/pow(1.+g*g-2.*g*m,1.5);vec2 q=vec2(dot(l.xy,gR),dot(l.xy,gU));q=vec2(gc*q.x+gs*q.y,gc*q.y-gs*q.x);gC+=c;gX+=c*q.x;gY+=c*q.y;}
 void main(){vec3 c=(viewMatrix*vec4(a0.xyz,1.)).xyz;gc=cos(a1.x);gs=sin(a1.x);vec2 up=(viewMatrix*vec4(0.,1.,0.,0.)).xy;float tl=length(up);gU=tl>1e-3?up/tl:vec2(0.,1.);gR=vec2(gU.y,-gU.x);
  vec2 p=position.xy*.88,o=vec2(gc*p.x-gs*p.y,gs*p.x+gc*p.y)*a0.w;o.y*=mix(1.,a1.y,tl);vec3 v=c+vec3(gR*o.x+gU*o.y,0.);gl_Position=projectionMatrix*vec4(v,1.);
  gV=normalize(-c);gC=.5*(fxAmb(vec3(0.,0.,1.))+fxAmb((viewMatrix*vec4(0.,1.,0.,0.)).xyz));gX=gY=vec3(0.);fxLights(mix(c,v,.75));vec3 k=a2.yzw*.82*RECIPROCAL_PI;vC=gC*k;vX=gX*k;vY=gY*k;
  vec3 w=fxWorld(v);float f=w.x<18.4?.23:.95-(18.4-sqrt(max(338.56-w.z*w.z,1.)));vK=vec3(a1.z,a1.w,(w.y-f)/(a0.w*.5+.03));
  vec2 t=vec2(mod(a2.x,4.),floor(a2.x*.25+.001));vU=(t+p*.485+.5)*vec2(.25,.5);}`;
const PUFF_F=`uniform sampler2D map; varying vec2 vU; varying vec3 vC,vX,vY,vK;
 void main(){vec4 s=texture2D(map,vU);float a=clamp((s.a-vK.y)/(1.-vK.y),0.,1.)*vK.x*smoothstep(0.,1.,vK.z);if(a<.0015)discard;gl_FragColor=vec4(max(vC*(.3+.7*s.r)+(vX*(s.g*2.-1.)+vY*(s.b*2.-1.))*.7,0.)*a,a);}`;
// a small body smeared from a to b during the exposure, always facing the lens, nudged towards it so it never sinks into the wood
const CAPSULE=`attribute vec4 a0,a1,a2,a3; uniform float uPx; varying vec4 vP;
 vec3 fxBody(float wide,float edge,float least,out float r,out float len,out float px,out vec3 T,out vec3 S){vec3 a=(viewMatrix*vec4(a0.xyz,1.)).xyz,b=(viewMatrix*vec4(a1.xyz,1.)).xyz,v=normalize(b);px=uPx*-b.z;r=max(a0.w,least*px);vec3 d=b-a;d-=v*dot(d,v);len=length(d);T=len>1e-5?d/len:normalize(cross(v,vec3(0.,1.,.01)));S=cross(v,T);float R=r*wide+px*edge;
  vP=vec4(position.x<0.?-R:len+R,position.y*R,len,px);vec3 p=(position.x<0.?a:b)+T*position.x*R+S*position.y*R;return p*(1.-2.*a0.w/-b.z);}`;
const FLECK_V=LIT+CAPSULE+`
 varying vec3 vA,vB; varying vec4 vQ; vec3 gn,gm,gA,gB,gV; float gloss;
 void fxAdd(vec3 l,vec3 c){float a=dot(gn,l),b=dot(gm,l);vec3 h=normalize(l+gV);gA+=c*((max(a,0.)+.22*max(-a,0.))*a2.rgb+gloss*pow(max(dot(gn,h),0.),36.)*step(0.,a));gB+=c*((max(b,0.)+.22*max(-b,0.))*a2.rgb+gloss*pow(max(dot(gm,h),0.),36.)*step(0.,b));}
 vec3 spin(vec3 n,vec3 k,float a){return n*cos(a)+cross(k,n)*sin(a)+k*dot(k,n)*(1.-cos(a));}
 void main(){float r,len,px;vec3 T,S,p=fxBody(1.45,1.,.62,r,len,px,T,S);gl_Position=projectionMatrix*vec4(p,1.);
  vec3 h=fract(vec3(a3.x*7.13,a3.x*13.7,a3.x*29.3)),k=normalize(h-.5);gn=spin(normalize(vec3(h.z-.5,h.x-.5,.6)),k,a1.w);gm=spin(normalize(vec3(.5-h.y,h.z-.2,.45)),k,a1.w);gn=gn.z<0.?-gn:gn;gm=gm.z<0.?-gm:gm;gV=normalize(-p);gloss=a2.w;gA=fxAmb(gn)*a2.rgb;gB=fxAmb(gm)*a2.rgb;fxLights(p);vA=gA*RECIPROCAL_PI;vB=gB*RECIPROCAL_PI;
  float c=a0.w/r;vQ=vec4(a3.x*40.+a1.w*.6,a3.y*mix(.4,1.,abs(gn.z)),r,a3.z*c*c);}`;
const FLECK_F=`uniform float uCut; varying vec4 vP,vQ; varying vec3 vA,vB;
 void main(){float r=vQ.z,len=vP.z,px=vP.w;vec2 q=vec2(vP.x-len*.5,vP.y);float c=cos(vQ.x),s=sin(vQ.x);q=vec2(c*q.x+s*q.y,c*q.y-s*q.x);float d=max(abs(q.x*.91+q.y*.42)-r,max(abs(q.y)-r*vQ.y,abs(q.x*.62-q.y*.78)-r*.92));float a=clamp(.5-d/px,0.,1.);
  float h=r*sqrt(max(1.-vP.y*vP.y/(r*r),0.)),L=max(len,px),m=clamp((min(vP.x+h,L)-max(vP.x-h,0.))/L,0.,1.)*mix(vQ.y,1.,.5);a=mix(a,m,smoothstep(.5,1.5,len/r))*vQ.w;if(a<uCut)discard;
  gl_FragColor=vec4(mix(vA,vB,smoothstep(-px,px,q.x*.5+q.y))*a,a);}`;
const SPARK_V=CAPSULE+`varying vec3 vI,vQ; void main(){float r,len,px;vec3 T,S,p=fxBody(a3.y,a3.z+.6,1.,r,len,px,T,S);gl_Position=projectionMatrix*vec4(p,1.);vI=a2.rgb*min(1.,a0.w/r);vQ=vec3(r,a3.x,a3.z);}`;
const SPARK_F=`varying vec4 vP; varying vec3 vI,vQ;
 void main(){float x=clamp(vP.x,0.,vP.z),l=length(vec2(vP.x-x,vP.y)),d=l/vQ.x,e=max(exp(-d*d*1.15)-.05,0.)+.16*vQ.z*exp(-l/vP.w*.9),b=vP.z>1e-4?mix(vQ.y,1.,x/vP.z):1.;if(l>vQ.x*1.6+vP.w*vQ.z)discard;gl_FragColor=vec4(vI*e*b*b,0.);}`;
const DROP_V=CAPSULE+`varying vec3 vN1,vN2,vC; varying vec4 vQ;
 void main(){float r,len,px;vec3 T,S,p=fxBody(1.6,1.,1.1,r,len,px,T,S);gl_Position=projectionMatrix*vec4(p,1.);vN1=T;vN2=S;vC=p;vQ=vec4(r,a3.x,a3.y,1.);}`;
const DROP_F=`#include <common>
 uniform samplerCube fxEnv; uniform float fxEnvI; uniform vec3 uKey,uKeyC,uRim,uRimC; varying vec4 vP,vQ; varying vec3 vN1,vN2,vC;
 vec3 env(vec3 d,float l){return textureLod(fxEnv,(vec4(d,0.)*viewMatrix).xyz,l).rgb*fxEnvI;}
 vec3 lit(vec3 l,vec3 c,vec3 n,vec3 v,vec3 rad,float ro){vec3 h=normalize(l-v),s=l-v*dot(l,v);float far=max(dot(rad/max(ro,.05),-s/max(length(s),.05)),0.);return c*(1.9*pow(max(dot(n,h),0.),90.)+.34*pow(far,5.)*smoothstep(.35,.8,ro)*(1.-smoothstep(.86,1.02,ro))+.05*far*ro);}
 void main(){float r=vQ.x,len=min(vP.z,r*2.),L=r+len*.5;vec2 q=vec2((vP.x-vP.z*.5)/L,vP.y/(r*vQ.y));float rr=dot(q,q),a=clamp((1.-sqrt(rr))*r/vP.w+.5,0.,1.)*vQ.z;if(a<.25)discard;rr=min(rr,.985);float ro=sqrt(rr);
  vec3 v=normalize(vC),rad=vN1*q.x+vN2*q.y,n=normalize(rad-v*sqrt(1.-rr)),back=env(normalize(v*cos(ro*(.5+.75*rr*rr))-rad/max(ro,.05)*sin(ro*(.5+.75*rr*rr))),1.5),refl=env(reflect(v,n),1.);float F=.03+.97*pow(1.-max(dot(n,-v),0.),4.);
  vec3 c=back*.6*(1.-F)+refl*F+lit(uKey,uKeyC,n,v,rad,ro)+lit(uRim,uRimC,n,v,rad,ro);gl_FragColor=vec4(c*a,mix(.12,.7,smoothstep(.3,1.,ro))*a);}`;

// one instanced quad batch: k vec4 attributes per particle
class Batch{
  constructor(cap,k,mat,order){ const g=this.g=new THREE.InstancedBufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3)); g.setIndex([0,1,2,0,2,3]); this.A=[]; for(let i=0;i<k;i++){const b=new THREE.InstancedBufferAttribute(new Float32Array(cap*4),4);b.setUsage(THREE.DynamicDrawUsage);g.setAttribute('a'+i,b);this.A.push(b)} g.instanceCount=0; this.cap=cap; this.n=0; this.mesh=new THREE.Mesh(g,mat); this.mesh.frustumCulled=false; this.mesh.renderOrder=order }
  put(i,j,a,b,c,d){const q=this.A[i].array,o=j*4;q[o]=a;q[o+1]=b;q[o+2]=c;q[o+3]=d}
  done(){this.g.instanceCount=this.n;this.mesh.visible=this.n>0;if(this.n)for(const b of this.A)b.needsUpdate=true}
}

const WOOD=[[.62,.42,.25],[.36,.21,.12],[.80,.66,.48]],ROSIN=[.92,.58,.20],PALE=[.86,.82,.75],DUST=[.86,.80,.72],SMOKE=[.70,.74,.80];
const HEAT=[[.4,.035,.002],[2.4,.38,.022],[6,1.8,.26],[10.5,4.5,1.1],[14,7.8,3.2]], heat=h=>{const u=clamp(h)*4,i=min(3,u|0);return mix3(HEAT[i],HEAT[i+1],u-i)};

export async function create(ctx,opt={}){
  const {scene,renderer,data}=ctx,group=new THREE.Group(); group.name='fx'; scene.add(group);
  const U={uPx:{value:.001},uFlag:{value:0},fxEnv:{value:null},fxEnvI:{value:.5},fxEnvLod:{value:5},uKey:{value:new THREE.Vector3(0,1,0)},uKeyC:{value:new THREE.Color()},uRim:{value:new THREE.Vector3(1,0,0)},uRimC:{value:new THREE.Color()}};
  const mat=(v,f,lit,{uniforms:own,...o}={})=>{const m=new THREE.ShaderMaterial({uniforms:lit?THREE.UniformsUtils.clone(THREE.UniformsLib.lights):{},vertexShader:v,fragmentShader:f,lights:lit,transparent:true,premultipliedAlpha:true,depthWrite:false,side:THREE.DoubleSide,...o});Object.assign(m.uniforms,U,own);return m};
  const puffM=mat(PUFF_V,PUFF_F,true); puffM.uniforms.map={value:makeAtlas()};
  const B={solid:new Batch(420,4,mat(FLECK_V,FLECK_F,true,{depthWrite:true,uniforms:{uCut:{value:.22}}}),1000),drop:new Batch(24,4,mat(DROP_V,DROP_F,false,{depthWrite:true}),1001),puff:new Batch(260,3,puffM,1002),fast:new Batch(260,4,mat(FLECK_V,FLECK_F,true,{uniforms:{uCut:{value:.015}}}),1003),spark:new Batch(300,4,mat(SPARK_V,SPARK_F,false,{depthWrite:true}),1004)}; for(const k in B) group.add(B[k].mesh);
  const lamps=[0,1].map(()=>{const l=new THREE.PointLight(0xffa04c,0,14,2);l.castShadow=false;group.add(l);return l});
  const FPS=ctx.fps||30; let makeDir=null; if(!ctx.dir&&ctx.core&&ctx.guy&&opt.director!==false) try{makeDir=(await import('./director.js')).createDirector}catch(e){}

  // ---------- birth lists ----------
  let P,F,S,D,pulses,slides,life;
  function build(){
    const guy=ctx.guy&&ctx.guy.state?ctx.guy:standIn(data); P=[];F=[];S=[];D=[];pulses=[];slides=[]; const v3=v=>[v.x,v.y,v.z];
    const get=t=>{let s;try{s=guy.state(clamp(t,0,data.duration||1e9))}catch(e){s=standIn(data).state(t)} const p=v3(s.pos),c=(s.contacts||[]).filter(q=>q.w>.03).map(q=>[q.x,q.y,q.z]); return {p,seen:c.length,c:c.length?c:[-.23,.23].map(k=>[p[0]+k,p[1],p[2]]),h:s.head?v3(s.head):[p[0],p[1]+2.9,p[2]],haul:s.haul?v3(s.haul):null}};
    const puff=(t,p,v,o)=>P.push({t,p,v,k:6,vs:.8,L:1,r0:.08,r1:.4,kr:6,A:.12,e:.03,tile:0,rot:0,spin:0,sq:1,c:DUST,w:[0,0,5,0],...o});
    const fleck=(t,p,v,R,o)=>{const q={t,L:.8,r:.01,c:PALE,gl:.1,el:.6,w:20,a:1,id:R(),k:3.2,g:330,e:.34,mu:.62,...o};q.S=fly(p,v,q);const z=q.S[q.S.length-1];q.stop=z.rest?z.t:q.L;F.push(q)};
    const grain=(t,p,v,R,o)=>fleck(t,p,v,R,{r:R.r(.0028,.0062),c:R()<.3?ROSIN:PALE,gl:R.r(.2,1.6),el:.9,w:R.r(8,30),k:R.r(7,12),g:R.r(35,75),e:.05,L:R.r(.45,1.15),...o});
    const touch=(m,nx)=>{const out=[],still=nx&&(nx.type=='groove'||nx.type=='haul'),end=still?min(m.t1+.16,nx.t1-.004):m.t1+.012; for(let t=m.t1+.006;t<=end+1e-6;t+=1/150){const g=get(t);if(g.seen)for(const c of g.c)if(out.length<2&&!out.some(o=>abs(o.p[0]-c[0])+abs(o.p[2]-c[2])<.3))out.push({t:max(m.t1,t-.008),p:c})} if(!out.length)for(const p of get(m.t1+.006).c)out.push({t:m.t1,p}); return out};      // {time, place} of each sole
    const wood=R=>R()<.34?ROSIN:R()<.25?PALE:WOOD[R()*3|0];
    function impact(C,pw,big,R){ const s=pw*(big?1.08:.8),mean=C[0].p,foot=()=>C[C.length>1&&R()<.38?1:0],drop=clamp(mean[1]-floorAt(mean[0],mean[2]),.05,1.3);
      for(let i=0,n=round(14+29*s);i<n;i++){ const {t,p:c}=foot(),az=TAU*(i+R.r(.1,.9))/n,sp=(3+8.5*s)*R.r(.25,1.3); // low haze rolling outwards
        puff(t+R.r(0,.012),[c[0]+cos(az)*.08,c[1]-R.r(.1,.95)*min(drop,.45),c[2]+sin(az)*.08],[cos(az)*sp,R.r(.3,1.7)*(.6+.6*s),sin(az)*sp],{k:R.r(5.5,8.5),vs:R.r(.25,.7),L:R.r(.5,1.05)*(.75+.35*s),r0:R.r(.15,.23),r1:R.r(.35,.56)*(.68+.46*s),kr:R.r(5,9),A:R.r(.16,.31)*(.6+.45*s),e:R.r(0,.04),tile:R()*6|0,rot:TAU*R(),spin:R.r(.6,1.6),sq:R.r(.45,.66),w:[R.r(-.08,.08),R.r(-.08,.08),R.r(3,8),TAU*R()]}) }
      for(let i=0,n=round(5+10*s);i<n;i++){ const {t,p:c}=foot(),az=TAU*R(),sp=R.r(1,5); // skirt round the shoes
        puff(t+R.r(0,.01),[c[0]+cos(az)*.08,c[1]+R.r(-.08,.08),c[2]+sin(az)*.08],[cos(az)*sp,R.r(.8,3.4)*(.5+.5*s),sin(az)*sp],{k:R.r(5,8),vs:R.r(.4,1),L:R.r(.36,.7)*(.8+.3*s),r0:R.r(.12,.18),r1:R.r(.26,.44)*(.7+.4*s),kr:R.r(6,10),A:R.r(.16,.35)*(.55+.5*s),e:R.r(0,.05),tile:R()*7|0,rot:TAU*R(),spin:R.r(.6,1.6),sq:R.r(.7,.95),w:[R.r(-.06,.06),R.r(-.06,.06),R.r(3,8),TAU*R()]}) }
      for(let i=0,m=round(6+14*clamp(s));i<m;i++){ const {t,p:c}=foot(),az=TAU*R(),low=R()<.4,up=(14+46*R()**1.7)*(.55+.5*s),sp=R.r(5,30)*(.5+.55*s),rr=low?R.r(.05,.5):R.r(0,.12),x=c[0]+cos(az)*rr,z=c[2]+sin(az)*rr,r=.006+.028*R()**2.5; fleck(t+R.r(0,.012),[x,low?floorAt(x,z)+r+.01:c[1]+.01,z],[cos(az)*sp,up*(low?.75:1),sin(az)*sp],R,{r,c:wood(R),gl:R()<.3?R.r(.5,2):.08,el:R()<.25?.28:R.r(.5,.95),w:R.r(9,34)*(R()<.5?-1:1),k:R.r(1.8,4.5),e:R.r(.22,.46),mu:R.r(.5,.75),L:R.r(.6,1.25)}) }
      for(let i=0,m=round(12+44*clamp(s));i<m;i++){ const {t,p:c}=foot(),az=TAU*R(),sp=R()**1.5*52*(.4+.7*s); if(R()<.28)grain(t+R.r(.004,.05),[c[0]+R.n()*1.3,c[1],c[2]+R.r(-.02,.02)],[R.r(-3,3),R.r(8,26)*(.5+.6*s),R.r(-9,9)],R); else grain(t+R.r(0,.014),[c[0]+cos(az)*.06,c[1]+R.r(-.12,.02),c[2]+sin(az)*.06],[cos(az)*sp,R.r(4,40)*(.4+.7*s),sin(az)*sp],R) }
      return mean }
    data.moves.forEach((m,mi)=>{ const R=rng(round(m.t0*1000)*31+m.type.length*7+round(m.x1*10)),pw=clamp(m.power??.5,.15,1.15),big=m.type=='leap'||m.type=='flip';
      if(AIR.has(m.type)){ const c=impact(touch(m,data.moves[mi+1]),big?max(pw,.62):pw,big,R); if(big||(m.power??0)>.75) pulses.push({t:m.t1,I:mix(3,6.2,clamp(pw))*(big?1.15:1),p:[c[0]+R.r(-.25,.25),c[1]+.62,c[2]-.95]}) }
      if(m.type=='run') (m.steps||[]).forEach((t,i)=>{const g=get(t+.008),c=g.c[g.c.length>1?i%g.c.length:0],Q=rng(round(t*1000)*17+i),d=Math.sign(m.x1-m.x0)||1; for(let j=0;j<6;j++)puff(t+Q.r(0,.008),[c[0]+Q.r(-.09,.09),c[1]+Q.r(-.2,.03),c[2]+Q.r(-.07,.07)],[-d*Q.r(0,8),Q.r(.8,3.6),Q.r(-5,5)],{k:7,L:Q.r(.34,.66),r0:.07,r1:Q.r(.18,.34),kr:8,A:Q.r(.25,.48),e:.02,tile:Q()*6|0,rot:TAU*Q(),spin:Q.r(.5,2),sq:Q.r(.55,.8)}); for(let j=0;j<3;j++)fleck(t+Q.r(0,.008),c.slice(),[-d*Q.r(2,22),Q.r(12,30),Q.r(-12,12)],Q,{r:Q.r(.004,.011),c:wood(Q),k:3.5,L:Q.r(.4,.7)}); for(let j=0;j<7;j++)grain(t+Q.r(0,.01),c.slice(),[-d*Q.r(0,22),Q.r(4,20),Q.r(-12,12)],Q,{L:Q.r(.3,.6)}) });
      if(m.type=='slide') slide(m,R);
      if(m.type=='haul') haul(m,R);
    });
    function slide(m,R){ const T=m.t1-m.t0,N=max(4,ceil(T*120)),q=[];for(let i=0;i<=N;i++)q.push(get(m.t0+T*i/N)); const V=q.map((_,i)=>{const a=q[max(0,i-1)].p,b=q[min(N,i+1)].p,h=T/N*(min(N,i+1)-max(0,i-1));return[(b[0]-a[0])/h,(b[1]-a[1])/h,(b[2]-a[2])/h]}),sp=V.map(v=>Math.hypot(v[0],v[2])); slides.push({t0:m.t0,t1:m.t1,c:q.map(g=>g.c),sp});
      let cs=R(),cm=R(),cg=R(); const M=ceil(T*960); for(let i=0;i<M;i++){ const u=(i+R())/M,f=u*N,j=min(N-1,f|0),w=f-j,t=m.t0+T*u,a=q[j],b=q[j+1],s=mix(sp[j],sp[j+1],w),v=mix3(V[j],V[j+1],w),n=max(s,1e-3),dx=v[0]/n,dz=v[2]/n,z=R()*a.c.length|0,c=mix3(a.c[z],b.c[min(z,b.c.length-1)],w),hot=clamp(s/42,0,1.4);
        cs+=(s>3?40+9*s:0)*T/M; while(cs>1){cs--; const fwd=R()<.2,bk=fwd?-R.r(.2,.9)*s:R.r(4,16)+R()**1.6*34*(.4+.6*hot),L=(.09+.36*R()**1.7)*(.75+.4*hot),k=R.r(2.2,4.5); spark(t,[c[0]+R.r(-.05,.05),c[1]+.004,c[2]+R.r(-.03,.03)],[-dx*bk+R.n()*5,R.r(4,17)+58*R()**1.9*(.45+.6*hot),-dz*bk+R.n()*19*(.5+.5*hot)],{L,k,r:.0022+.0042*R()**1.8,I:(.25+1.1*R()**1.5)*(.55+.45*min(hot,1.1))},R,true)}
        cm+=(s>4?3.2*s:0)*T/M; while(cm>1){cm--; puff(t,[c[0]-dx*.12,c[1]+R.r(-.02,.06),c[2]+R.r(-.04,.04)],[-dx*R.r(-1,4)+R.n(),R.r(.5,2.6),R.n()*1.8],{k:R.r(2.2,4.5),vs:-R.r(.7,1.7),L:R.r(.6,1.2),r0:.18,r1:R.r(.45,.78),kr:R.r(2.4,4),A:R.r(.08,.16)*(.55+.45*hot),e:0,tile:R()<.16?6+(R()*2|0):R()*6|0,rot:TAU*R(),spin:R.r(-.7,.7),sq:R.r(.26,.42),smoke:1,c:SMOKE,w:[R.r(-.1,.1),R.r(-.08,.08),R.r(3,7),TAU*R()]})}
        cg+=60*T/M*min(1,hot); while(cg>1){cg--;grain(t,[c[0],c[1],c[2]],[-dx*R.r(2,24),R.r(2,20),R.n()*10],R,{L:R.r(.3,.7)})} } }
    function spark(t,p,v,o,R,kids){ const q={t,k:3,g:290,e:R.r(.32,.6),mu:R.r(.55,.8),n:2,...o}; q.S=fly(p,v,q); S.push(q); if(kids&&R()<.17){const e=posAt(q.S,q.L,[0,0,0]);for(let i=0,n=3+(R()*3|0);i<n;i++){const az=TAU*R();spark(t+q.L*.98,e.slice(),[cos(az)*R.r(6,24),R.r(-6,22),sin(az)*R.r(6,24)],{L:R.r(.04,.11),k:7,r:q.r*.7,I:q.I*.8},R,false)}} }
    function haul(m,R){ const pw=clamp(m.power??.6,.2,1),N=max(8,ceil((m.t1-m.t0)*90)),q=[]; for(let i=0;i<=N;i++){const t=mix(m.t0,m.t1,i/N),g=get(t);if(g.haul)q.push([t,g.haul])} const t0=q.length?q[0][0]:m.t0,t1=q.length?q[q.length-1][0]:m.t1,T=max(.08,t1-t0);
      const grip=t=>{if(!q.length)return [m.x1,stringY(m.s1,m.x1),stringZ(m.s1,m.x1)];const f=clamp((t-t0)/T)*(q.length-1),i=min(max(0,q.length-2),f|0);return q.length<2?q[0][1]:mix3(q[i][1],q[i+1][1],f-i)}, S=round(clamp(guy.state(mix(t0,t1,.5)).haul?.s??m.s1,0,5));
      const shed=(t,wide)=>{const g=grip(t),dx=R.n()*wide,x=clamp(g[0]+dx,1,64),k=dx<0?1-(-dx)/g[0]:1-dx/(SCALE-g[0]); return [x,mix(stringY(S,x),g[1],k)+(R()<.5?1:-1)*stringR(S),mix(stringZ(S,x),g[2],k)]};      // a point on the bent string
      const n=round(clamp(2.4+6.2*pw*min(1.15,T/.4),3,8)); for(let i=0;i<n;i++){ const t=t0+T*clamp(.16+.84*(i+R.r(.1,.9))/n),g=get(t),b=get(t+.01),az=TAU*R(),out=R.r(6,19),d=[cos(az),R.r(.1,.9),sin(az)*.9],r=.026+.030*R()**1.4; // sweat
        const q={t,L:R.r(.8,1.1),k:.8,g:210,e:.02,mu:.12,n:0,r,id:R()}; q.S=fly([g.h[0]+d[0]*.42,g.h[1]+d[1]*.34,g.h[2]+d[2]*.40],[d[0]*out+(b.h[0]-g.h[0])*45,R.r(9,27),d[2]*out+(b.h[2]-g.h[2])*45],q); const z=q.S[q.S.length-1];q.stop=z.rest?z.t:9;D.push(q) }
      const c=T/.45; for(let i=0,k=round(18+26*c);i<k;i++){const t=t0+T*R();grain(t,shed(t,2),[R.r(-4,4),R.r(-6,22),R.r(-14,14)],R,{L:R.r(.4,.95)})}                       // it trembles: dust hangs along it
      for(let i=0,k=round(12+16*c);i<k;i++){const t=t0+T*R.r(0,.95);puff(t,shed(t,1.9),[R.r(-1,1),R.r(-.6,1.4),R.r(-2.4,2.4)],{k:5,vs:R.r(.6,1.8),L:R.r(.5,.95),r0:.13,r1:R.r(.34,.62),kr:4,A:R.r(.08,.17),tile:R()*6|0,rot:TAU*R(),spin:R.r(-1,1),sq:R.r(.3,.48)})}
      for(let i=0;i<20;i++)grain(t1+R.r(-.004,.05),shed(t1,2.6),[R.r(-5,5),R.r(4,32),R.r(2,26)],R,{L:R.r(.4,.9)});                                                      // and snaps back
      for(let i=0;i<7;i++)fleck(t1+R.r(0,.03),shed(t1,2.4),[R.r(-8,8),R.r(10,36),R.r(2,22)],R,{r:R.r(.005,.014),c:wood(R),L:R.r(.5,.9)});
      for(let i=0;i<12;i++)puff(t1+R.r(0,.03),shed(t1,2.3),[R.r(-2,2),R.r(-.5,3),R.r(1,8)],{k:6,vs:R.r(.6,1.6),L:R.r(.45,.9),r0:.13,r1:R.r(.34,.62),kr:5,A:R.r(.09,.19),tile:R()*6|0,rot:TAU*R(),spin:R.r(-1,1),sq:R.r(.32,.5)}) }
    const byT=(a,b)=>a.t-b.t; life={}; for(const [k,a] of Object.entries({P,F,S,D})){a.sort(byT);life[k]=a.reduce((m,q)=>max(m,q.L),0)} pulses.sort(byT);
  }
  const live=(a,L,t,f)=>{let lo=0,hi=a.length;while(lo<hi){const m=(lo+hi)>>1;if(a[m].t<t-L)lo=m+1;else hi=m}for(;lo<a.length&&a[lo].t<=t;lo++){const g=t-a[lo].t;if(g<a[lo].L)f(a[lo],g)}};

  // ---------- the lens. Small hard things are frozen at the middle of each film frame and smeared analytically (as the lens saw the
  // motion, pan included), so they never strobe between sub-frames and always own their depth. Soft things and lamps run continuously.
  const m0=new THREE.Matrix4(),m1=new THREE.Matrix4(),mr=new THREE.Matrix4(),q0=new THREE.Vector3(),nm=new THREE.Vector3(),up=new THREE.Vector3(),V2=new THREE.Vector2(),camD=new THREE.Vector3(),camR=new THREE.Vector3();
  const pose=(c,m)=>{up.set(0,1,0);if(abs(q0.copy(c.target).sub(c.pos).normalize().y)>.995)up.set(0,0,-1);m.lookAt(c.pos,c.target,up);if(c.roll)m.multiply(mr.makeRotationZ(c.roll));return m.setPosition(c.pos)};
  const lens=(ta,tb)=>{let c=dir.at(max(0,ta));const k=c.shot;pose(c,m0);c=dir.at(tb);return c.shot===k?pose(c,m1).multiply(m0.invert()).elements.slice():null};      // where a point seen at ta has to stand at tb to look the same
  const carry=(e,p)=>{if(e){const x=p[0],y=p[1],z=p[2];p[0]=e[0]*x+e[4]*y+e[8]*z+e[12];p[1]=e[1]*x+e[5]*y+e[9]*z+e[13];p[2]=e[2]*x+e[6]*y+e[10]*z+e[14]}return p};
  const a=[0,0,0],b=[0,0,0],only=opt.only,on=k=>!only||only.includes(k); let lights=null,dir;

  function update(t,cam=ctx.camera){
    if(!P) build(); if(dir===undefined){dir=ctx.dir||ctx.director||globalThis.F?.dir||null;if(!dir&&ctx.core&&makeDir){try{dir=makeDir(ctx)}catch(e){dir=null}}}
    cam.updateMatrixWorld(); const e=cam.matrixWorld.elements,cx=e[12],cy=e[13],cz=e[14],tq=max(0,round(t*FPS)/FPS); camR.set(e[0],e[1],e[2]); camD.set(-e[8],-e[9],-e[10]);
    U.uPx.value=2*Math.tan(cam.fov*Math.PI/360)/renderer.getDrawingBufferSize(V2).y*(cam.view&&cam.view.enabled?cam.view.height/cam.view.fullHeight:1); const env=scene.environment; if(env&&env.isPMREMTexture){U.fxEnv.value=env;U.fxEnvLod.value=max(0,(env.mipmaps?.length||6)-1);U.fxEnvI.value=scene.environmentIntensity}else U.fxEnvI.value=0;
    if(!lights){lights=[];scene.traverse(o=>{if((o.isSpotLight||o.isDirectionalLight)&&!lamps.includes(o))lights.push(o)});U.uFlag.value=scene.getObjectByName('rim')&&scene.getObjectByName('kick')?1:0}
    const eye=[];for(const l of lights){if(!l.visible||!l.intensity)continue;nm.setFromMatrixPosition(l.matrixWorld);const w=l.isSpotLight?l.intensity/nm.distanceToSquared(q0.set(cx,cy,cz)):l.intensity;nm.sub(l.isDirectionalLight?q0.setFromMatrixPosition(l.target.matrixWorld):q0.set(cx,cy,cz));eye.push([w,nm.clone().normalize().transformDirection(cam.matrixWorldInverse),l.color])} eye.sort((p,q)=>q[0]-p[0]);
    [[U.uKey,U.uKeyC,eye[0]],[U.uRim,U.uRimC,eye[1]]].forEach(([d,c,l])=>{if(l){d.value.copy(l[1]);c.value.copy(l[2]).multiplyScalar(l[0])}else c.value.setRGB(0,0,0)});
    let S0=null,S1=null,S2=null; if(dir)try{if(dir.at(t).pos.distanceToSquared(cam.position)<1e-4)S0=lens(tq,t);S1=lens(tq-SMEAR,tq);S2=lens(tq-STREAK,tq)}catch(e){dir=null}

    // 1 where a point is seen against the table, 0 where only the far dark lies behind it
    const over=p=>{const d=cy-p[1];if(d<.02||cy<1)return 0;const k=(cy-.95)/d,x=cx+(p[0]-cx)*k,z=abs(cz+(p[2]-cz)*k),l=(cy-.23)/d; return max(smooth(18,18.8,x)*smooth(65.5,64,x)*smooth(half(x)+.15,half(x)-.45,z),smooth(-13.5,-11,cx+(p[0]-cx)*l)*smooth(24,18,cx+(p[0]-cx)*l)*smooth(11,8,abs(cz+(p[2]-cz)*l)))}, kern=40/1920*2*Math.tan(cam.fov*Math.PI/360);

    // dust and smoke, far to near
    const doll=ctx.guy&&ctx.guy.state?ctx.guy.state(t).pos:null;      // dust in front of him stays thin, so his legs never look see-through
    const L=[]; if(on('puff')) live(P,life.P,t,(q,g)=>{ const E=(1-exp(-q.k*g))/q.k,u=g/q.L,k=min(1,g*3),r=q.r0+(q.r1-q.r0)*(1-exp(-q.kr*g)),x=q.p[0]+q.v[0]*E+q.w[0]*sin(q.w[2]*g+q.w[3])*k,z=q.p[2]+q.v[2]*E+q.w[1]*cos(q.w[2]*g*.83+q.w[3])*k,f=floorAt(x,z),A=min(.75,q.A*smooth(0,.02,g)*(1-u)**1.2*(q.smoke?1:(q.r0*2/r)**.8)); if(A<.002)return;
      let y=q.p[1]+q.v[1]*E-q.vs*g; if(f>-5)y=max(y,f+r*q.sq*.45); const rim=x>18.4?smooth(half(x)+.75,half(x)-.1,abs(z)):1; if(rim<.02)return; const zd=(x-cx)*camD.x+(y-cy)*camD.y+(z-cz)*camD.z,far=1-over([x,y,z]),R=sqrt(r*r+far*(1.25*kern*zd)**2); const dv=doll?abs((x-doll.x)*camR.x+(y-doll.y)*camR.y+(z-doll.z)*camR.z):9,hide=doll&&dv<1&&y>doll.y-.1&&y<doll.y+3.2&&zd<(doll.x-cx)*camD.x+(doll.y-cy)*camD.y+(doll.z-cz)*camD.z+.12?.22+.78*smooth(.55,1,dv):1; const roll=q.smoke?q.spin*g:-(q.v[0]*camR.x+q.v[2]*camR.z)*.12*(1-exp(-q.k*g))*q.spin; L.push([zd,x,y,z,R,q.rot+roll,q.sq,A*rim*(r/R)**1.5*(1-.3*far)*hide,q.e+(.5-q.e)*u*u,q.tile,q.c]) });
    L.sort((p,q)=>q[0]-p[0]); const pb=B.puff; pb.n=0; for(const q of L){if(pb.n>=pb.cap)break;const n=pb.n++;pb.put(0,n,q[1],q[2],q[3],q[4]);pb.put(1,n,q[5],q[6],q[7],q[8]);pb.put(2,n,q[9],...q[10])} pb.done();

    // flecks and grains: slow ones are solid little chips, fast ones faint smears
    const so=B.solid,fa=B.fast; so.n=fa.n=0; if(on('fleck')) live(F,life.F,tq,(q,g)=>{ const r=q.r*smooth(q.L,q.L-.22,g); if(r<4e-4)return; posAt(q.S,g,b); posAt(q.S,max(0,g-SMEAR),a); carry(S1,a); const T=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])>r*5?fa:so; if(T.n>=T.cap)return; carry(S0,a); carry(S0,b); const i=T.n++;
      T.put(0,i,a[0],a[1],a[2],r);T.put(1,i,b[0],b[1],b[2],q.w*.3*(1-exp(-min(g,q.stop)/.3)));T.put(2,i,q.c[0],q.c[1],q.c[2],q.gl);T.put(3,i,q.id,q.el,q.a,0) }); so.done(); fa.done();

    // sweat; a drop that reaches the wood sits there flattened for a moment
    const dr=B.drop; dr.n=0; if(on('drop')) live(D,life.D,tq,(q,g)=>{ if(dr.n>=dr.cap)return; posAt(q.S,g,b); posAt(q.S,max(0,g-SMEAR),a); carry(S1,a); const flat=smooth(q.stop,q.stop+.03,g),k=smooth(q.L,q.L-.25,g)*smooth(0,.03,g),r=q.r*(1+.35*flat),i=dr.n++; if(flat>0){a[0]=b[0]-camR.x*r*1.1*flat;a[1]=b[1];a[2]=b[2]-camR.z*r*1.1*flat} carry(S0,a); carry(S0,b);
      dr.put(0,i,a[0],a[1],a[2],r*mix(.4,1,k));dr.put(1,i,b[0],b[1],b[2],0);dr.put(2,i,0,0,0,0);dr.put(3,i,mix(1,.62,flat),smooth(0,.4,k),0,0) }); dr.done();

    // sparks: the path of the last 1/60 s, split where they bounced. In front of the far dark they also own a thin, faintly glowing margin of depth,
    // or the lens blur would smear them into feathers; in front of the table it is left out, because there it would show as an outline
    const sb=B.spark; sb.n=0; const seg=(r,c,I,tail,wide)=>{if(sb.n>=sb.cap)return;const i=sb.n++;sb.put(0,i,a[0],a[1],a[2],r);sb.put(1,i,b[0],b[1],b[2],0);sb.put(2,i,c[0]*I,c[1]*I,c[2]*I,0);sb.put(3,i,tail,wide,1-over(b),0)}, seen=(s,q,w,o)=>{at(s,q,o);if(S2&&w>0){const x=carry(S2,o.slice());for(let j=0;j<3;j++)o[j]=mix(o[j],x[j],w)}carry(S0,o)};
    if(on('spark')){ live(S,life.S,tq,(q,g)=>{ const h=1-(g/q.L)**1.5,c=heat(h*min(1,.35+q.I*.65)),I=q.I*smooth(1,.8,g/q.L),g0=max(0,g-STREAK),i1=segAt(q.S,g); for(let i=segAt(q.S,g0);i<=i1;i++){const s=q.S[i],lo=max(g0,s.t),hi=i<i1?q.S[i+1].t:g; seen(s,lo-s.t,(g-lo)/STREAK,a); seen(s,hi-s.t,(g-hi)/STREAK,b); seg(q.r,c,I*mix(1,.3,(g-hi)/STREAK),mix(1,.3,(g-lo)/STREAK),1.7)} });
      for(const q of slides){ if(t<q.t0||t>q.t1+.08)continue; const g=glow(q,t); if(g.I>.02) g.c.forEach((p,k)=>{for(let j=0;j<3;j++)a[j]=b[j]=p[j];const I=g.I*(.8+.4*sin(t*157+k*2.4)*sin(t*61+k));seg(.06,[1.3,.38,.06],I,1,2);seg(.015,[12,6.4,2.4],I,1,2)}) } } sb.done();

    // at most two lamps: the strongest of the landing flashes and the glow of the sparks
    const c=[]; for(const q of pulses){const g=t-q.t;if(g<0)break;if(g<.34)c.push([q.I*min(1,(g+.004)/.012)*exp(-g/.085)*smooth(.34,.2,g),q.p,1,.60,.30])} for(const q of slides)if(t>q.t0&&t<q.t1+.12){const g=glow(q,t);if(g.I>.01)c.push([g.I*1.5,[g.p[0],g.p[1]+.16,g.p[2]+.1],1,.42,.12])}
    c.sort((p,q)=>q[0]-p[0]); lamps.forEach((l,i)=>{const q=c[i];if(q&&on('lamp')){l.intensity=q[0];l.position.set(...q[1]);l.color.setRGB(q[2],q[3],q[4])}else l.intensity=0;l.updateMatrixWorld()});
  }
  const glow=(q,t)=>{const f=clamp((t-q.t0)/(q.t1-q.t0))*(q.sp.length-1),i=min(q.sp.length-2,f|0),w=f-i,c=q.c[i].map((p,k)=>mix3(p,q.c[i+1][min(k,q.c[i+1].length-1)],w));return {c,p:c.reduce((a,p)=>[a[0]+p[0]/c.length,a[1]+p[1]/c.length,a[2]+p[2]/c.length],[0,0,0]),I:clamp(mix(q.sp[i],q.sp[i+1],w)/38,0,1.25)*(.78+.22*sin(t*213)*sin(t*91+1))*smooth(q.t1+.1,q.t1,t)}};
  const api={group,update,lamps,batches:B,counts:()=>Object.fromEntries(Object.entries(B).map(([k,v])=>[k,v.n])),lists:()=>{if(!P)build();return {P,F,S,D,pulses,slides}}};
  if(ctx.guy) build(); return api;
}
