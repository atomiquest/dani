// The night-time stage: everything the lens sees behind and below the guitar.
// Worn black boards with soft reflections, a dark velvet cloth, tube amplifiers, cables, pedals, strings of small warm bulbs, stage lamps, haze, dust.
// create(ctx) -> {group, update(t,camera,view)}, view = {focus (cm), aperture (blur radius px = aperture*(d-focus)/d), maxBlur, W, H, glow (optional, 1 = normal: brightness of all discs and beams)}.
//
// Bokeh: post.js blurs by at most maxBlur px, the real lens would blur far things more. So
//  - far pictures (amplifiers, reflections, boards) blur the missing part themselves by reading a coarser mip level;
//  - every small light is an additive disc of the true lens size. It reads a copy of the depth buffer: sharp things in front (doll, strings) cut it
//    exactly, blurred ones (body, headstock) let it fade out softly. At the very end the discs write a depth near the focus plane, so that post.js
//    keeps their rim crisp instead of blurring them a second time.
// Order inside the transparent list: amplifiers -210.., beams -100, (strings -20..), discs 500/501, dust 502, (fx 1000..), depth marks 9000/9001.
// Surfaces take only the key light (first spot light, one cheap shadow lookup) and the stage's own lamps from a painted lamp map; rim and fill are ignored.
// Pure function of t (and the camera). Rebuild the pictures and the cloth with src/stage.py.
import * as THREE from 'three';
import {EXRLoader} from 'three/addons/loaders/EXRLoader.js';

const FL=-6, PC=[40,-5], PR=150, PH=150, BR=345, TAU=Math.PI*2, {sin,cos,exp,min,max,abs,hypot,sqrt,floor,round,ceil,PI}=Math;
const clamp=(v,a=0,b=1)=>v<a?a:v>b?b:v, mix=(a,b,k)=>a+(b-a)*k, sst=(a,b,v)=>{v=clamp((v-a)/(b-a));return v*v*(3-2*v)};
const rng=s=>()=>{s=(s+0x6D2B79F5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const AMBER=[1,.43,.105], TUNG=[1,.585,.255], TEAL=[.035,.52,.60], MAG=[.80,.085,.36], RED=[1,.13,.035];

/* ------------------------------------------------------------------ the set (three.js cm) */
// amplifier pictures: [picture, x, z, mirror, gain]; they stand on the floor and look at the guitar
const CARD={A:[84,72,56,47],B:[100,116,74,98],C:[74,64,51,44],D:[78,66,55,44]};                          // picture width, height, body width, body height
const AMPS=[['A',-30,-114,0,.46],['D',16,-108,0,.56],['B',86,-158,1,.50],['C',132,-94,1,.52],['A',176,-66,1,.42],['C',-114,-32,0,.50],['B',200,100,0,.44]];
const HULL=[[-14.7,0],[-13.5,-7.4],[-12,-11.9],[-9.3,-14.7],[-5,-16],[1,-15.3],[4.2,-14.1],[9.4,-11.7],[13.8,-11.6],[20,-13.6],[24.6,-12.8],[25.6,-11.2],[21,-7],[19.4,-3],[65,-2.3],[69.5,-4.6],[80.5,-5.5],[83.3,-3.5],[82,1.2],[74.6,3.4],[69.1,4.5],[65,2.3],[19.4,3],[21,5.5],[26,8],[31.9,9.5],[32.4,10.5],[29.4,13.1],[24.6,13.8],[9.2,11.7],[1.2,14.8],[-4.5,15.6],[-9,14],[-12.2,9.5]].map(([x,y])=>[x,-y]);
const curve=(p,closed=false)=>new THREE.CatmullRomCurve3(p.map(a=>new THREE.Vector3(...a)),closed,'centripetal');
const NEAR=[[-56,FL+.3,30],[-41,FL+.3,12],[-35,FL+.3,-6],[-28,FL+.3,-19],[-9,-5,-22.5],[8,-4.9,-19.5],[20,-4.7,-13],[31,-4.6,-8.4],[42,-4.6,-7.4],[53,-4.7,-10],[66,-4.8,-15.5],[84,FL+.4,-20],[101,FL+.3,-30],[116,FL+.3,-45]];
const MID=[[160,FL+.3,72],[147,FL+.3,37],[141,FL+.3,4],[137,FL+.3,-30],[124,FL+.3,-60],[99,FL+.3,-57],[78,FL+.3,-43],[54,FL+.3,-54],[31,FL+.3,-43],[6,FL+.3,-60],[-20,FL+.3,-49],[-46,FL+.3,-64],[-71,FL+.3,-54],[-84,FL+.3,-28],[-80,FL+.3,3],[-89,FL+.3,30],[-74,FL+.3,58]];
const FRONT=[[112,FL+.3,-4],[101,FL+.3,9],[86,FL+.3,13],[70,-4.9,10],[57,-4.7,7],[45,-4.7,7.6],[34,-4.8,11],[27,-4.9,19],[34,FL+.3,29],[52,FL+.3,35],[74,FL+.3,31]];
const HANG=[[-150,30,24],[-106,42,-46],[-66,46,-100],[-18,44,-114],[30,42,-104],[78,54,-148],[124,40,-92],[164,46,-74],[196,44,-6],[214,40,62]];
// stage lamps far away: direction seen from the middle of the neck (degrees, 0 = straight behind the guitar, + = headstock side), distance, height, colour, brightness.
// The low ones are seen directly in low shots, the high ones mostly as soft streaks in the boards.
const LAMPS=[[-116,240,30,TEAL,.95],[-106,248,84,AMBER,1.05],[-98,240,17,MAG,.75],[-90,236,58,TUNG,1.],[-82,252,22,TEAL,1.],[-75,240,104,AMBER,1.1],[-68,250,15,TUNG,.9],[-60,240,46,TEAL,1.],[-52,256,92,AMBER,1.05],[-45,250,18,MAG,.78],[-37,256,62,TEAL,1.],[-29,268,28,TUNG,1.],[-20,256,112,AMBER,1.05],[-11,270,20,TEAL,1.],[-2,262,72,MAG,.72],[8,270,30,AMBER,1.05],[17,258,96,TEAL,1.],[26,268,18,TUNG,.95],[34,254,50,AMBER,1.05],[41,266,15,TEAL,1.],[48,250,88,TUNG,1.],[55,262,24,MAG,.80],[62,246,56,AMBER,1.1],[69,256,14,TEAL,1.],[76,244,98,TUNG,1.],[83,258,34,AMBER,1.05],[90,246,20,MAG,.78],[97,256,70,TEAL,1.],[105,244,26,AMBER,1.05],[114,250,92,TUNG,.95],[122,240,22,TEAL,.95]].map(([a,d,y,c,b])=>[50+d*Math.sin(a*Math.PI/180),y,-d*Math.cos(a*Math.PI/180),c,b]);
const PEDALS=[[10,-37,.35,0x2b0d12,TEAL],[21,-39.5,-.12,0x0b1f22,RED],[96,-26,.5,0x231a0c,MAG],[-32,-41,.2,0x101214,TEAL],[-62,4,1.4,0x1c1409,AMBER],[122,4,-1.2,0x0c1c20,TEAL]];
const BEAMS=[[[222,225,-128],[166,FL,2],3,9,AMBER,0.109],[[214,235,-6],[116,FL,-70],3,9,TEAL,0.124],[[62,240,-206],[116,FL,-124],3,9,TUNG,0.071],[[36,235,-196],[-46,FL,-88],3,9,TEAL,0.124],[[-158,225,112],[-90,FL,-14],3,9,AMBER,0.102],[[-44,240,-214],[34,FL,-88],3,9,AMBER,0.078],[[246,225,-46],[150,FL,58],3,9,TEAL,0.115]];

// linear float RGBA (premultiplied) -> 8-bit square-root coded texture whose mip levels are blurred in linear light; cheap to sample, no banding (dithered)
function pack(a,w,h,range,wrap,levels=99){
  const mips=[], r=rng(9), ref=(i,n,cyc)=>cyc?(i+n)%n:i<0?0:i>=n?n-1:i;
  for(;;){ const o=new Uint8Array(w*h*4); for(let i=0;i<o.length;i+=4){for(let c=0;c<3;c++) o[i+c]=min(255,sqrt(max(a[i+c],0)/range)*255+r()); o[i+3]=clamp(a[i+3])*255+.5} mips.push({data:o,width:w,height:h}); if(w*h===1||mips.length>=levels) break;
    const W=max(1,w>>1),H=max(1,h>>1),b=new Float32Array(W*h*4),d=new Float32Array(W*H*4),K=[.125,.375,.375,.125];
    for(let y=0;y<h;y++)for(let x=0;x<W;x++)for(let k=0;k<4;k++){const q=(y*w+(w===1?0:ref(2*x-1+k,w,wrap)))*4,z=(y*W+x)*4; for(let c=0;c<4;c++) b[z+c]+=a[q+c]*K[k]}
    for(let y=0;y<H;y++)for(let k=0;k<4;k++){const q=(h===1?0:ref(2*y-1+k,h,false))*W*4,z=y*W*4; for(let i=0;i<W*4;i++) d[z+i]+=b[q+i]*K[k]} a=d; w=W; h=H }
  const t=new THREE.DataTexture(mips[0].data,mips[0].width,mips[0].height,THREE.RGBAFormat,THREE.UnsignedByteType); if(mips.length>1){t.mipmaps=mips; t.minFilter=THREE.LinearMipmapLinearFilter} else t.minFilter=THREE.LinearFilter; t.magFilter=THREE.LinearFilter; t.wrapS=wrap?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping; t.wrapT=THREE.ClampToEdgeWrapping; t.generateMipmaps=false; t.needsUpdate=true; return t}
const TOP=5.5, PTOP=12, LTOP=4;                                                                          // brightest value in amplifier pictures, panorama, lamp map

/* ------------------------------------------------------------------ shader pieces */
const LENS=`uniform vec4 uLens;uniform vec4 uPix;float lensR(float d){return uLens.y*(1.-uLens.x/d);}float extraR(float d){float r=lensR(d);return sqrt(max(r*r-uLens.z*uLens.z,0.));}`;   // uLens: focus, aperture, maxBlur, scale (W/1080); uPix: W, H, px*cm (screen px per cm at 1 cm), -
const PANO=`uniform sampler2D uPano;vec3 pow2v(vec3 a){return a*a;}vec3 pano(vec3 p,vec3 r,float rough,float d){vec2 o=p.xz-vec2(${PC[0].toFixed(1)},${PC[1].toFixed(1)}),q=r.xz;float a=dot(q,q)+1e-5,b=dot(o,q),c=dot(o,o)-${(PR*PR).toFixed(1)},t=min((-b+sqrt(max(b*b-a*c,0.)))/a,900.);vec3 h=p+r*t;vec2 e=h.xz-vec2(${PC[0].toFixed(1)},${PC[1].toFixed(1)});
 float w=length(vec2(rough*t,extraR(d+t)*(d+t)/uPix.z));return pow2v(textureLod(uPano,vec2(atan(e.x,-e.y)*.15915494+.5,(h.y-(${FL.toFixed(1)}))/${PH.toFixed(1)}),log2(max(w*${(1024/(TAU*PR)).toFixed(4)}*1.1,1.))).rgb)*${PTOP.toFixed(1)};}`;
const LAMPMAP=`uniform sampler2D uLM;uniform vec4 uLMr;uniform vec3 uWarm,uTeal,uMag,uAmb;vec4 lampMap(vec2 p){vec4 q=texture2D(uLM,(p-uLMr.xy)*uLMr.zw);q.rgb*=q.rgb*${LTOP.toFixed(1)};return q;}vec3 lampLight(vec4 m){return uWarm*m.r+uTeal*m.g+uMag*m.b+uAmb;}`;
const KEY=`float keyShadow(){float a=1.;
  #if NUM_SPOT_LIGHTS > 0 && defined(USE_SHADOWMAP) && defined(SHADOWMAP_TYPE_PCF) && NUM_SPOT_LIGHT_SHADOWS > 0
   vec3 c=vSpotLightCoord[0].xyz/vSpotLightCoord[0].w;float w=min(length(dFdx(c.xy))/max(length(dFdx(vW)),1e-5)*.46,.03);
   if(c.x>0.&&c.x<1.&&c.y>0.&&c.y<1.&&c.z<1.&&abs(vW.z-1.)<36.&&vW.x>-34.&&vW.x<102.){float n1=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uT*61.8),j=6.2832*n1;vec2 o=vec2(cos(j),sin(j))*w*sqrt(fract(n1*7.13)*.85+.15);c.z+=spotLightShadows[0].shadowBias;a=.5*(texture(spotShadowMap[0],vec3(c.xy+o,c.z))+texture(spotShadowMap[0],vec3(c.xy-o*.62,c.z)));}
  #endif
  return a;}
 vec3 keyE(vec3 n){
 #if NUM_SPOT_LIGHTS > 0
  vec3 lv=spotLights[0].position+vViewPosition;float l2=dot(lv,lv);vec3 ld=lv*inversesqrt(l2);float nl=dot(n,ld),a=nl>0.?smoothstep(spotLights[0].coneCos,spotLights[0].penumbraCos,dot(ld,spotLights[0].direction)):0.;
  return spotLights[0].color*(a*nl/l2);
 #else
  return vec3(0.);
 #endif
}`;
// the same light worked out per vertex: vKC = colour and strength, vKD = direction towards the lamp (view space)
const KEYV=[`varying vec3 vKC,vKD;
 #if NUM_SPOT_LIGHTS > 0
  struct SpotLight { vec3 position; vec3 direction; vec3 color; float distance; float decay; float coneCos; float penumbraCos; };
  uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
 #endif
`,`
 #if NUM_SPOT_LIGHTS > 0
  vec3 klv=spotLights[0].position-mvPosition.xyz;float kl2=dot(klv,klv);vKD=klv*inversesqrt(kl2);vKC=spotLights[0].color*smoothstep(spotLights[0].coneCos,spotLights[0].penumbraCos,dot(vKD,spotLights[0].direction))/kl2;
 #else
  vKC=vec3(0.);vKD=vec3(0.,1.,0.);
 #endif
`];
const SOFT=`float soft(float d){float r=abs(lensR(d));return 1.+.20*min(r,uLens.z)+.8*sqrt(max(r*r-uLens.z*uLens.z,0.));}`;   // how much coarser than the pixels a surface may be read, because the lens blurs it anyway
const HAZE=`uniform vec3 uHaze;vec3 haze(vec3 c,float d){float k=d*.0022;return mix(uHaze,c,1./(1.+k*k*(1.+.5*k*k)));}`;

/* ------------------------------------------------------------------ */
export async function create(ctx){
  const {scene,renderer,data}=ctx, group=new THREE.Group(); group.name='stage'; scene.add(group);
  const U={uLens:{value:new THREE.Vector4(35,60,40,1)},uPix:{value:new THREE.Vector4(1080,1920,3500,0)},uT:{value:0},uWarm:{value:new THREE.Vector3()},uTeal:{value:new THREE.Vector3()},uMag:{value:new THREE.Vector3()},uAmb:{value:new THREE.Vector3(.10,.145,.165)},uHaze:{value:new THREE.Vector3(.0042,.0078,.0092)},
    uPano:{value:null},uPG:{value:1},uLM:{value:null},uLMr:{value:new THREE.Vector4()},uGain:{value:new THREE.Vector4(1,1,1,1)},uD:{value:null},uHas:{value:0},uFloor:{value:new THREE.Vector3()},uR:{value:new THREE.Vector3()},uFw:{value:new THREE.Vector3()},uTan:{value:new THREE.Vector2()},uUp:{value:new THREE.Vector3()},uCam:{value:new THREE.Vector3()},uCtr:{value:new THREE.Vector3()},
    uHead:{value:new THREE.Vector4(0,0,1,0)},uVel:{value:null},uAmp:{value:AMPS.map(([k,x,z])=>new THREE.Vector4(x,z,CARD[k][2]/2,FL+CARD[k][3]))}};
  const pick=(...k)=>Object.fromEntries(k.map(n=>[n,U[n]]));

  /* files */
  const tl=new THREE.TextureLoader(), img=async(u,srgb,an=1)=>{const t=await tl.loadAsync(u); t.flipY=false; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace; t.anisotropy=an; t.needsUpdate=true; return t};
  const exr=async u=>{const t=await new EXRLoader().loadAsync(u), a=t.image.data, w=t.image.width, h=t.image.height, f=new Float32Array(a.length), F=THREE.DataUtils.fromHalfFloat; for(let i=0;i<a.length;i+=4){for(let c=0;c<4;c++) f[i+c]=F(a[i+c]); const m=max(f[i],f[i+1],f[i+2]); if(m>TOP) for(let c=0;c<3;c++) f[i+c]*=TOP/m} t.dispose(); return pack(f,w,h,TOP,false)};   // hottest texels (tubes, jewels) are tamed without changing their hue
  const [fc,fn,vel,eA,eB,eC,eD,cloth]=await Promise.all([img('assets/tex/stage_floor_c.jpg',true),img('assets/tex/stage_floor_n.png',false),img('assets/tex/stage_velvet.png',false),...['A','B','C','D'].map(k=>exr(`assets/tex/stage_amp_${k}.exr`)),ctx.loadGLB('assets/stage.glb')]);
  const EX={A:eA,B:eB,C:eC,D:eD}; U.uVel.value=vel;

  /* every small light: position, colour, radius of the glowing part (cm), brightness, group (0 bulbs, 1 lamps, 2 pilots), seed */
  const L=[], R=rng(77), add=(p,c,r,b,g)=>L.push({p,c,r,b,g,s:R()}), wires=[];
  const bulbs=(pts,step,b,hang)=>{const c=curve(pts), len=c.getLength(), n=round(len/step); wires.push([c,hang?0:round(len/1.6)]); for(let i=0;i<n;i++){const u=clamp((i+.5+(R()-.5)*.55)/n), p=c.getPointAt(u), a=R()*TAU, k=R(); if(R()<.09) continue; if(!hang&&(hypot(...near(p.x,p.z))<1.2||PEDALS.some(q=>hypot(q[0]-p.x,q[1]-p.z)<11))) continue; add([p.x+cos(a)*.9,p.y+(hang?-1.6:.35+.5*R()),p.z+sin(a)*.9],[0,1,2].map(j=>mix(AMBER[j],TUNG[j],.10+.55*k*k)),.30+.10*R(),b*(.34+.86*R()**.8),0)}};
  const near=(x,z)=>{let ins=false,d=1e9,v=[1e9,0]; for(let i=0,j=HULL.length-1;i<HULL.length;j=i++){const [a,b]=HULL[i],[c,e]=HULL[j]; if((b>z)!==(e>z)&&x<(c-a)*(z-b)/(e-b)+a) ins=!ins; const k=clamp(((x-a)*(c-a)+(z-b)*(e-b))/((c-a)**2+(e-b)**2)),q=[x-a-k*(c-a),z-b-k*(e-b)],l=hypot(...q); if(l<d){d=l;v=q}} return ins?[0,0]:v};
  bulbs(NEAR,6.6,.90); bulbs(MID,10.2,.98); bulbs(FRONT,9.6,.62);
  { const pts=[]; for(let i=0;i+1<HANG.length;i++){const a=HANG[i],b=HANG[i+1],l=hypot(a[0]-b[0],a[2]-b[2]); for(let k=0;k<8;k++){const u=k/8; pts.push([mix(a[0],b[0],u),mix(a[1],b[1],u)-4*u*(1-u)*l*(.30+.13*R()*0+.05*sin(i*2.3)),mix(a[2],b[2],u)])}} pts.push(HANG[HANG.length-1]); bulbs(pts,11.5,.80,true) }
  for(const [x,y,z,c,b] of LAMPS) add([x,y,z],c,1.6,b,1);
  // pilot lamps on the amplifiers: place in the picture (cm from the middle, cm above the floor)
  const PILOT={A:[[22.7,39.9,RED,.95]],B:[[24.2,79.6,RED,.8]],C:[],D:[[15.2,29.2,[.05,.74,.72],.9]]};
  for(const [k,x,z,m] of AMPS){const f=face(x,z); for(const [u,h,c,b] of PILOT[k]) add([x+f.rx*u*(m?-1:1)+f.nx*3,FL+h,z+f.rz*u*(m?-1:1)+f.nz*3],c,.8,b,2)}
  for(const [x,z,a,,c] of PEDALS) add([x+sin(a)*-3.2,FL+3.9,z+cos(a)*-3.2],c,.22,.85,2);
  function face(x,z){const dx=PC[0]-x,dz=PC[1]-z,l=hypot(dx,dz); return {nx:dx/l,nz:dz/l,rx:dz/l,rz:-dx/l,yaw:Math.atan2(dx,dz)}}   // n: towards the guitar, r: to the right in the picture

  /* light on the floor: R warm, G teal, B magenta, A openness */
  { const X0=-215,Z0=-335,w=512,h=480,cm=1.02,a=new Float32Array(w*h*4).map((_,i)=>i%4===3?1:0), xi=x=>(x-X0)/cm-.5, zi=z=>(z-Z0)/cm-.5;
    const splat=(x,z,rad,f)=>{for(let j=max(0,ceil(zi(z-rad)));j<=min(h-1,zi(z+rad));j++)for(let i=max(0,ceil(xi(x-rad)));i<=min(w-1,xi(x+rad));i++) f((j*w+i)*4,(i+.5)*cm+X0-x,(j+.5)*cm+Z0-z)};
    for(const l of L) if(l.g===0){const hh=max(2.6,l.p[1]-FL),I=l.b*(l.p[1]>FL+4?40:15),rad=min(70,hh*7); splat(l.p[0],l.p[2],rad,(o,x,z)=>{const r2=x*x+z*z; a[o]+=I*hh/(hh*hh+r2)**1.5*sst(1,.55,sqrt(r2)/rad)})}
    for(const [A,B,,r1,c,k] of BEAMS){const ch=c===TEAL?1:c===MAG?2:0,dx=B[0]-A[0],dz=B[2]-A[2],l=hypot(dx,dz),e=1.5; splat(B[0],B[2],r1*3,(o,x,z)=>{const p=(x*dx+z*dz)/l/e,q=(-x*dz+z*dx)/l; a[o+ch]+=k*15*exp(-(p*p+q*q)/(r1*r1*1.1))})}
    for(const l of L) if(l.g===1){const ch=l.c===TEAL?1:l.c===MAG?2:0,k=.80; splat(PC[0]+(l.p[0]-PC[0])*k,PC[1]+(l.p[2]-PC[1])*k,75,(o,x,z)=>{a[o+ch]+=l.b*.09*exp(-(x*x+z*z)/1500)})}
    for(const l of L) if(l.g===2&&l.p[1]<FL+6){const ch=l.c===TEAL?1:l.c===MAG?2:0; splat(l.p[0],l.p[2],16,(o,x,z)=>{a[o+ch]+=1.5*exp(-(x*x+z*z)/14)})}
    for(const [k,x,z] of AMPS){const f=face(x,z),hw=CARD[k][2]/2,g=k==='C'?1.5:k==='D'?1.1:.5; splat(x,z,75,(o,X,Z)=>{const u=X*f.rx+Z*f.rz,v=X*f.nx+Z*f.nz,dd=hypot(max(abs(u)-hw,0),max(v,0,-26-v)); a[o+3]*=mix(.10,1,1-exp(-dd/7)); if(v>0) a[o]+=g*exp(-(u*u)/(hw*hw*.5)-v*v/700)})}
    for(const [x,z] of PEDALS) splat(x,z,14,(o,X,Z)=>{a[o+3]*=1-.8*exp(-(X*X+Z*Z)/30)});
    splat(34,-4,95,(o,X,Z)=>{const x=X+34,z=Z-4,v=near(x,z),d=hypot(...v); a[o+3]*=mix(.12,1,1-exp(-d/3.2))*mix(.6,1,1-exp(-d/11))});
    for(let j=0;j<h;j++)for(let i=0;i<w;i++) for(let c=0;c<3;c++){const e=min(i,j,w-1-i,h-1-j)/12; if(e<1)a[(j*w+i)*4+c]*=e}
    U.uLM.value=pack(a,w,h,LTOP,false,1); U.uLMr.value.set(X0,Z0,1/(w*cm),1/(h*cm)) }

  /* curtain far behind: a small picture (angle x height) used for the wall and for the reflections */
  const wall=(()=>{const w=512,h=64,a=new Uint16Array(w*h*4),G=LAMPS.map(l=>({a:Math.atan2(l[0]-PC[0],-(l[2]-PC[1])),y:l[1],c:l[3],b:l[4]})); let ph=0; const r=rng(5),fold=new Float32Array(w); for(let i=0;i<w;i++){ph+=TAU/(9.5+3.5*sin(i*.021)+2.5*sin(i*.0573+1)); fold[i]=.5+.5*sin(ph)*(.75+.25*sin(i*.11))} for(let i=0;i<8;i++) fold[w-1-i]=mix(fold[0],fold[w-1-i],i/8);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){const an=(i+.5)/w*TAU-PI,y=(j+.5)/h*300,f=.32+.68*fold[i]**1.5,o=(j*w+i)*4,v=exp(-y/95); let c=[.0052*v+.0010,.0125*v+.0024,.0150*v+.0030];
      for(const g of G){let d=abs(an-g.a); d=min(d,TAU-d); const e=exp(-((d*300)**2+(y-g.y*1.15)**2)/3600)*g.b*.046; for(let k=0;k<3;k++) c[k]+=g.c[k]*e} for(let k=0;k<3;k++) a[o+k]=THREE.DataUtils.toHalfFloat(c[k]*f); a[o+3]=THREE.DataUtils.toHalfFloat(1)}
    const t=new THREE.DataTexture(a,w,h,THREE.RGBAFormat,THREE.HalfFloatType); t.wrapS=THREE.RepeatWrapping; t.minFilter=t.magFilter=THREE.LinearFilter; t.needsUpdate=true; return t})();
  { const n=384,r=18,P=[],K=[],I=[],d=wall.image.data,F=THREE.DataUtils.fromHalfFloat; for(let j=0;j<=r;j++)for(let i=0;i<=n;i++){const a=(i/n)*TAU-PI,y=330*(j/r)**1.6,px=min(511,floor((i%n)/n*512+.5)),py=min(63,floor(y/300*64)),o=(py*512+px)*4; P.push(sin(a)*BR,y,-cos(a)*BR); K.push(F(d[o]),F(d[o+1]),F(d[o+2])); if(i<n&&j<r){const q=j*(n+1)+i; I.push(q,q+1,q+n+1,q+1,q+n+2,q+n+1)}}
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('k',new THREE.Float32BufferAttribute(K,3)); g.setIndex(I);
    const m=new THREE.ShaderMaterial({uniforms:pick('uPG'),side:THREE.DoubleSide,vertexShader:'attribute vec3 k;uniform float uPG;varying vec3 c;void main(){c=k*uPG;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 c;void main(){gl_FragColor=vec4(c,1.);}'});
    const o=new THREE.Mesh(g,m); o.position.set(PC[0],FL,PC[1]); o.renderOrder=30; o.name='stage_wall'; group.add(o) }

  /* what the boards mirror: the whole set drawn once as a panorama seen from the floor in the middle (few rows, so a coarser mip smears it upwards as rough boards do) */
  { const rt=new THREE.WebGLRenderTarget(1024,48,{type:THREE.HalfFloatType,depthBuffer:false,generateMipmaps:false,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter}), s=new THREE.Scene(), cam=new THREE.OrthographicCamera(0,1,1,0,-1,1), q=new THREE.PlaneGeometry(1,1); let z=0;
    const put=(m,u,v,w,h,mir)=>{for(const k of [-1,0,1]){if(u+k+w/2<0||u+k-w/2>1) continue; const o=new THREE.Mesh(q,m); o.position.set(u+k,v,0); o.scale.set(mir?-w:w,h,1); o.renderOrder=z++; o.frustumCulled=false; s.add(o)}};
    const M=(fs,u,add)=>new THREE.ShaderMaterial({uniforms:u,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:fs,side:THREE.DoubleSide,depthTest:false,depthWrite:false,transparent:true,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:add?THREE.OneFactor:THREE.OneMinusSrcAlphaFactor});
    put(M('uniform sampler2D m;varying vec2 v;void main(){gl_FragColor=vec4(texture2D(m,vec2(v.x,v.y*1.1)).rgb,1.);}',{m:{value:wall}}),.5,.5,1,1);
    const ang=(x,zz)=>Math.atan2(x-PC[0],-(zz-PC[1]))/TAU+.5, D=(x,zz)=>hypot(x-PC[0],zz-PC[1]);
    const lamp=l=>{const d=D(l.p[0],l.p[2]),y=(l.p[1]-FL)*PR/d; put(M('uniform vec3 c;varying vec2 v;void main(){float r=length(v-.5)*2.;gl_FragColor=vec4(c*exp(-r*r*4.)*(1.-smoothstep(.8,1.,r)),0.);}',{c:{value:new THREE.Vector3(...l.c).multiplyScalar(l.b*(l.g===1?(l.c===TUNG?3.:l.c===AMBER?6.2:l.c===MAG?4.6:8.5):l.g===2?2.2:5.))}},true),ang(l.p[0],l.p[2]),y/PH,(l.g===1?13:6)/(TAU*PR),(l.g===1?20:9)/PH)};
    L.filter(l=>l.g===1).forEach(lamp); for(const [k,x,zz,m,g] of [...AMPS].sort((a,b)=>D(b[1],b[2])-D(a[1],a[2]))){const d=D(x,zz),[w,h]=CARD[k]; put(M('uniform sampler2D m;uniform float g;varying vec2 v;void main(){vec4 c=texture2D(m,v);gl_FragColor=vec4(c.rgb*c.rgb*'+TOP.toFixed(1)+'*g,c.a);}',{m:{value:EX[k]},g:{value:g}}),ang(x,zz),(h/2-6)*PR/d/PH,w/d/TAU,h*PR/d/PH,m)}
    L.filter(l=>l.g!==1&&l.p[1]>FL+5).forEach(lamp);
    const old=renderer.getRenderTarget(), ac=renderer.autoClear, cc=new THREE.Color(), ca=renderer.getClearAlpha(); renderer.getClearColor(cc); renderer.setRenderTarget(rt); renderer.setClearColor(0,1); renderer.autoClear=true; renderer.render(s,cam); const hf=new Uint16Array(1024*48*4), pf=new Float32Array(hf.length); renderer.readRenderTargetPixels(rt,0,0,1024,48,hf); renderer.setRenderTarget(old); renderer.setClearColor(cc,ca); renderer.autoClear=ac; for(let i=0;i<hf.length;i++) pf[i]=THREE.DataUtils.fromHalfFloat(hf[i]); U.uPano.value=pack(pf,1024,48,PTOP,true); rt.dispose() }

  /* ------------------------------------------------------------------ boards */
  const patch=(m,u,vs,fs)=>{m.onBeforeCompile=s=>{Object.assign(s.uniforms,u); s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vW;'+(vs.pars||'')).replace('#include <project_vertex>','#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;'+(vs.main||'')); let f=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vW;uniform float uT;'+LENS+SOFT+LAMPMAP+HAZE+(fs.pars||'')).replace('void main() {',KEY+'\nvoid main() {'); const at={lights_phong_fragment:'',lights_fragment_begin:'vec3 kE=keyE(normal)*keyShadow();',lights_fragment_maps:'',lights_fragment_end:'',...fs.at}; for(const [k,v] of Object.entries(at)) f=f.replace(`#include <${k}>`,v); s.fragmentShader=f}; m.customProgramCacheKey=()=>'stage_'+m.name; return m};
  const common=pick('uT','uLens','uPix','uLM','uLMr','uWarm','uTeal','uMag','uAmb','uHaze');
  const TURN=.30, ca=cos(TURN), sa=sin(TURN);                                                            // boards run away from the camera, turned a little
  { const m=new THREE.MeshPhongMaterial({color:0xffffff}), CA=ca.toFixed(5), SA=sa.toFixed(5); m.name='stage_boards';
    patch(m,{...common,...pick('uPano','uPG'),tC:{value:fc},tN:{value:fn}},{},{pars:PANO+`uniform sampler2D tC,tN;uniform float uPG;vec3 Nw,Vw;vec4 tn;float h1(float n){return fract(sin(n*12.9898)*43758.5453);}`,at:{
      map_fragment:`float dV=vViewPosition.z;Vw=normalize(cameraPosition-vW);float lod=log2(20.*dV/uPix.z*soft(dV)*inversesqrt(max(Vw.y,.1)));vec2 q=vec2(vW.x*${CA}+vW.z*${SA},-vW.x*${SA}+vW.z*${CA})*${(1/102.4).toFixed(7)};float bd=floor(q.x*8.),ha=h1(bd),hb=h1(bd+31.7),fl=hb>.5?1.:-1.;
       vec2 uq=vec2(q.x,q.y*fl+ha*5.);vec3 al=vec3(.0235,.0172,.0135);if(lod<6.)al=mix(textureLod(tC,uq,lod).rgb,al,smoothstep(5.,6.,lod));diffuseColor.rgb*=al*(.40+.22*hb);tn=vec4(.5,.5,.60,1.);if(lod<4.2)tn=mix(textureLod(tN,uq,lod),tn,smoothstep(3.2,4.2,lod));vec2 sl=(tn.xy*2.-1.)*.9;sl.y*=fl;sl+=vec2(ha-.5,hb*3.7-floor(hb*3.7)-.5)*vec2(.034,.018);Nw=vec3(sl.x*${CA}-sl.y*${SA},1.,sl.x*${SA}+sl.y*${CA});`,
      specularmap_fragment:'float specularStrength=1.;', normal_fragment_begin:'float faceDirection=1.;vec3 normal=normalize((viewMatrix*vec4(Nw,0.)).xyz);', normal_fragment_maps:'',
      aomap_fragment:`vec4 lm=lampMap(vW.xz);float c1=1.-clamp(Vw.y,0.,1.),c2=c1*c1,F=.045+.955*c2*c2*c1;vec3 rr=reflect(-Vw,normalize(vec3(Nw.x*.55,1.,Nw.z*.55)));rr.y=abs(rr.y);
       reflectedLight.directDiffuse=diffuseColor.rgb*(kE*RECIPROCAL_PI+lampLight(lm)*lm.a);reflectedLight.indirectSpecular=pano(vW,rr,mix(.22,.07,tn.z),dV)*uPG*F*(.10+2.3*tn.z*tn.z)*mix(.30,1.,lm.a);`,
      opaque_fragment:'outgoingLight=haze(outgoingLight,dV);\n#include <opaque_fragment>'}});
    const o=new THREE.Mesh(new THREE.CircleGeometry(BR+2,72),m); o.rotation.x=-PI/2; o.position.set(PC[0],FL,PC[1]); o.receiveShadow=true; o.renderOrder=20; o.name='stage_boards'; group.add(o) }

  /* velvet */
  { const m=new THREE.MeshPhongMaterial({color:new THREE.Color(.0024,.0088,.0112)}); m.name='stage_velvet';
    patch(m,{...common,uVel:U.uVel},{pars:'attribute vec3 color;varying float vAO,vB;varying vec2 vU;varying vec3 vL,vS;'+LAMPMAP+KEYV[0],main:'vAO=color.r;vU=uv;vec2 sd=max(vec2(dot(normal,vec3(-.77,.36,-.53)),dot(normal,vec3(.83,.33,-.45))),0.);vS=uTeal*sd.x*sd.x*.0150+uWarm*sd.y*sd.y*.0105;vL=lampLight(lampMap(vW.xz))-uAmb;vec2 bq=vW.xz*.145;vB=.5+.30*sin(bq.x+1.7*sin(bq.y*.9+.4))+.22*sin(bq.y*1.3-bq.x*.6+1.4*sin(bq.x*.8));'+KEYV[1]},{pars:'uniform sampler2D uVel;varying float vAO,vB;varying vec2 vU;varying vec3 vL,vS,vKC,vKD;',at:{
      map_fragment:'float dV=vViewPosition.z,px=dV/uPix.z*soft(dV)*1.25;vec3 vt=textureLod(uVel,vU,log2(40.*px)).rgb;float fine=.5,lf=148.*px;if(lf<4.5)fine=mix(textureLod(uVel,vec2(vU.y,-vU.x)*3.7,log2(lf)).r,.5,smoothstep(2.4,4.5,lf));vt.r=.5+(vt.r-.5)*.30+(fine-.5)*.42;',
      normal_fragment_maps:'normal=normalize(normal+vec3((vt.r-.5)*.16,0.,(vt.g-vB)*.13));', lights_fragment_begin:'vec3 E=vKC*(max(dot(normal,vKD),0.)*keyShadow()*RECIPROCAL_PI);',
      aomap_fragment:`float g1=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),pr=.6+.8*vt.r,sh=g1*g1*(.35+.65*g1)*(.40+.75*vt.g+.45*vB)*(.55+.9*vt.r);
       reflectedLight.directDiffuse=((vec3(.042,.1344,.1575)*E+vec3(.0079,.0191,.0247)+vec3(.0425,.0350,.0280)*vL)*sh+vS*(.55+.45*vt.g)*pr+(diffuseColor.rgb*(E+vec3(.160,.232,.264)*vAO)+vec3(.0070,.0066,.0066)*vL*vAO)*(.55+.5*vt.g+.4*vB)*pr+(vec3(.042)*E+vec3(.018)*vL)*vt.b)*vAO;`,
      opaque_fragment:'outgoingLight=haze(outgoingLight,dV);\n#include <opaque_fragment>'}});
    cloth.scene.traverse(o=>{if(o.isMesh){o.material=m; o.castShadow=false; o.receiveShadow=true; o.renderOrder=12}}); group.add(cloth.scene) }

  /* wires, cables, pedals: one small mesh with a colour per point (a = shine) */
  { const P=[],N=[],K=[],I=[]; const col=new THREE.Color(), push=(g,hex,sh,mat)=>{const p=g.attributes.position,n=g.attributes.normal,b=P.length/3,v=new THREE.Vector3(); col.set(hex); for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i); mat&&v.applyMatrix4(mat); P.push(v.x,v.y,v.z); v.fromBufferAttribute(n,i); mat&&v.transformDirection(mat); N.push(v.x,v.y,v.z); K.push(col.r,col.g,col.b,sh)} const ix=g.index; for(let i=0;i<ix.count;i++) I.push(ix.getX(i)+b); g.dispose()};
    for(const [c,n] of wires) if(n) push(new THREE.TubeGeometry(c,min(n,240),.15,5),0x0b0f0d,.25);
    const coil=[]; for(let k=0;k<=46;k++){const a=k/46*TAU*3.2,r=9.5+1.6*sin(a*.37)+k*.02; coil.push([-40+cos(a)*r*1.12,FL+.35+.22*(1+sin(a*1.7+k))*.8+k*.012,-52+sin(a)*r])}
    push(new THREE.TubeGeometry(curve([[-34,FL+.4,-104],[-30,FL+.35,-84],[-44,FL+.35,-72],...coil,[-26,FL+.35,-44],[-10,FL+.35,-35],[4,FL+.35,-34.5],[8,FL+1.2,-36]]),300,.34,7),0x090807,.9);
    push(new THREE.TubeGeometry(curve([[23.5,FL+1.2,-39],[30,FL+.35,-37],[42,FL+.35,-29],[58,FL+.35,-27.5],[70,FL+.35,-33],[84,FL+.35,-31],[94,FL+1.2,-27]]),140,.32,7),0x0a0808,.9);
    push(new THREE.TubeGeometry(curve([[98,FL+1.1,-25],[110,FL+.35,-20],[116,FL+.35,-8],[108,FL+.35,2],[118,FL+.35,12],[140,FL+.35,2],[150,FL+.35,-14],[176,FL+.35,-24]]),140,.33,7),0x0a0808,.9);
    push(new THREE.TubeGeometry(curve([[-60,FL+1.2,3],[-52,FL+.35,-6],[-40,FL+.35,-12],[-46,FL+.35,-22],[-70,FL+.35,-26],[-98,FL+.35,-32]]),120,.33,7),0x0a0808,.9);
    const mt=new THREE.Matrix4(), q=new THREE.Quaternion(), Y=new THREE.Vector3(0,1,0), one=new THREE.Vector3(1,1,1), box=(x,y,z,w,h,d,a,hex,sh)=>{const s=new THREE.Shape(),r=.55,W=w/2-r,D=d/2-r; s.absarc(W,D,r,0,PI/2); s.absarc(-W,D,r,PI/2,PI); s.absarc(-W,-D,r,PI,1.5*PI); s.absarc(W,-D,r,1.5*PI,TAU); let g=new THREE.ExtrudeGeometry(s,{depth:h-.36,bevelEnabled:true,bevelSize:.18,bevelThickness:.18,bevelSegments:2,curveSegments:4}); g.rotateX(-PI/2); if(!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); mt.compose(new THREE.Vector3(x,y,z),q.setFromAxisAngle(Y,a),one); push(g,hex,sh,mt)};
    for(const [x,z,a,hex] of PEDALS){const k=(u,v)=>[x+u*cos(a)+v*sin(a),z-u*sin(a)+v*cos(a)]; box(x,FL+.18,z,7,3.1,11.6,a,hex,.8); for(const [u,v] of [[-1.9,-3.6],[1.9,-3.6],[0,-1.4]]){const p=k(u,v),g=new THREE.CylinderGeometry(.62,.78,1.3,14); mt.makeTranslation(p[0],FL+4.05,p[1]); push(g,0x4d4433,.5,mt)} const f=k(0,3.6),g=new THREE.CylinderGeometry(.55,.62,1.1,12); mt.makeTranslation(f[0],FL+3.9,f[1]); push(g,0x5a5a5e,1.8,mt)}
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setAttribute('normal',new THREE.Float32BufferAttribute(N,3)); g.setAttribute('tone',new THREE.Float32BufferAttribute(K,4)); g.setIndex(I);
    const m=new THREE.MeshPhongMaterial({color:0xffffff}); m.name='stage_props'; patch(m,common,{pars:'attribute vec4 tone;varying vec4 vK;',main:'vK=tone;'},{pars:'varying vec4 vK;',at:{map_fragment:'diffuseColor.rgb*=vK.rgb;',aomap_fragment:'vec4 lm=lampMap(vW.xz);float up=.5+.5*dot(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz),rm=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);reflectedLight.directDiffuse=diffuseColor.rgb*kE*RECIPROCAL_PI+(diffuseColor.rgb+vec3(.040)*vK.a*rm*rm*rm)*lampLight(lm)*(.35+.65*up)+vec3(.05)*vK.a*rm*rm*rm*kE*RECIPROCAL_PI;',opaque_fragment:'outgoingLight=haze(outgoingLight,vViewPosition.z);\n#include <opaque_fragment>'}});
    const o=new THREE.Mesh(g,m); o.receiveShadow=true; o.renderOrder=14; o.name='stage_props'; group.add(o) }

  /* amplifiers: flat pictures that face the guitar, softened by the part of the lens blur that post.js cannot give */
  for(const [k,x,z,mir,gain] of AMPS){const [w,h]=CARD[k],t=EX[k],f=face(x,z),m=new THREE.ShaderMaterial({uniforms:{...pick('uLens','uPix','uHaze','uGain'),m:{value:t},g:{value:gain},tk:{value:t.image.width/w}},transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
      vertexShader:'varying vec2 v;varying float d;void main(){v=uv;vec4 p=modelViewMatrix*vec4(position,1.);d=-p.z;gl_Position=projectionMatrix*p;}',
      fragmentShader:LENS+HAZE+`uniform sampler2D m;uniform float g,tk;uniform vec4 uGain;varying vec2 v;varying float d;void main(){float px=uPix.z/d/tk;vec4 c=textureLod(m,v,log2(max((extraR(d)*.85+.30*min(abs(lensR(d)),uLens.z)+1.)/px,1.)));c.rgb*=c.rgb*${TOP.toFixed(1)};vec3 e=c.rgb*g*mix(1.,uGain.z,smoothstep(.25,1.4,c.r));float a=clamp(c.a,0.,1.);gl_FragColor=vec4(a>.001?haze(e/a,d)*a:vec3(0.),a);}`});
    const [,,bw,bh]=CARD[k], hx=min(w/2,bw/2+9), y0=-h/2+5, y1=min(h/2,-h/2+6+bh+9), g=new THREE.PlaneGeometry(1,1), P=g.attributes.position, Q=g.attributes.uv; for(let i=0;i<4;i++){const X=P.getX(i)*2*hx, Y=P.getY(i)>0?y1:y0; P.setXY(i,X,Y); Q.setXY(i,X/w+.5,Y/h+.5)}
    const o=new THREE.Mesh(g,m); o.position.set(x,FL+h/2-6,z); o.rotation.y=f.yaw; if(mir) o.scale.x=-1; o.renderOrder=-200-round(hypot(x-PC[0],z-PC[1])/10); o.name='stage_amp_'+k; group.add(o)}

  /* light beams: soft ribbons that turn towards the camera */
  { const n=BEAMS.length,pos=[],A=[],B=[],C=[],W=[],I=[]; BEAMS.forEach(([a,b,w0,w1,c,k],i)=>{for(const [s,u] of [[-1,0],[1,0],[1,1],[-1,1]]){pos.push(s,u,i*.37);A.push(...a);B.push(...b);C.push(...c.map(v=>v*k),0);W.push(w0,w1)} const o=i*4;I.push(o,o+1,o+2,o,o+2,o+3)});
    const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setAttribute('a',new THREE.Float32BufferAttribute(A,3)); g.setAttribute('b',new THREE.Float32BufferAttribute(B,3)); g.setAttribute('c',new THREE.Float32BufferAttribute(C,4)); g.setAttribute('w',new THREE.Float32BufferAttribute(W,2)); g.setIndex(I);
    const m=new THREE.ShaderMaterial({uniforms:pick('uT','uVel','uGain'),transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,
      vertexShader:'attribute vec3 a,b;attribute vec4 c;attribute vec2 w;varying vec3 v;varying vec3 k;varying float wd;void main(){vec3 p=mix(a,b,position.y);float W=mix(w.x,w.y,position.y)*1.5;vec3 s=normalize(cross(b-a,p-cameraPosition));p+=s*position.x*W;v=vec3(position.x,position.y,position.z);k=c.rgb;wd=W;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader:'uniform sampler2D uVel;uniform float uT;uniform vec4 uGain;varying vec3 v;varying vec3 k;varying float wd;void main(){float x=v.x*1.5,y=v.y;float e=exp(-x*x*1.55)-.0306;if(e<=0.)discard;float n=textureLod(uVel,vec2(x*wd*.0022+v.z-uT*.004,y*.47-uT*.010+v.z*2.),4.).g;gl_FragColor=vec4(k*e*(.35+1.2*n)*mix(1.3,.70,y)*smoothstep(0.,.10,y)*smoothstep(1.,.95,y)*uGain.y,0.);}'});
    const o=new THREE.Mesh(g,m); o.frustumCulled=false; o.renderOrder=-100; o.name='stage_beams'; group.add(o) }

  /* ------------------------------------------------------------------ discs and dust: drawn last, with their own look at the depth of the finished picture */
  const DEPTH=`uniform highp sampler2D uD;uniform float uHas;uniform vec3 uFloor;float invD(float raw){return (raw*2.-1.+projectionMatrix[2][2])/projectionMatrix[3][2];}float rawD(float inv){return (inv*projectionMatrix[3][2]-projectionMatrix[2][2])*.5+.5;}
   float floorInv(vec2 n){return dot(uFloor,vec3(n,1.));}`;                                           // inverse depth of the ray where it meets the plane y=-4.2
  const HIDE=`uniform vec3 uR,uUp,uFw,uCam;uniform vec2 uTan;vec3 rayTo(vec2 n){return uFw+uR*(n.x*uTan.x)+uUp*(n.y*uTan.y);}bool hides(vec3 p){return p.y>-4.2&&abs(p.z)<19.&&p.x>-18.&&p.x<86.;}`;   // whatever stands in this box is guitar or doll and hides the lights
  let copy=null, pickLights=()=>{}; const gl=renderer.getContext();
  function grab(r){ const rt=r.getRenderTarget(); U.uHas.value=0; if(!rt||!rt.depthTexture||rt.samples>0||rt.isWebGLCubeRenderTarget) return;
    if(!copy||copy.width!==rt.width||copy.height!==rt.height||copy.depthTexture.type!==rt.depthTexture.type){ copy&&copy.dispose(); copy=new THREE.WebGLRenderTarget(rt.width,rt.height,{depthBuffer:true,format:THREE.RedFormat,type:THREE.UnsignedByteType}); copy.depthTexture=new THREE.DepthTexture(rt.width,rt.height,rt.depthTexture.type); copy.depthTexture.format=rt.depthTexture.format; r.initRenderTarget(copy) }
    const a=r.properties.get(rt).__webglFramebuffer,b=r.properties.get(copy).__webglFramebuffer; if(!a||!b) return;
    r.state.bindFramebuffer(gl.READ_FRAMEBUFFER,a); r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER,b); gl.blitFramebuffer(0,0,rt.width,rt.height,0,0,rt.width,rt.height,gl.DEPTH_BUFFER_BIT,gl.NEAREST); r.state.bindFramebuffer(gl.READ_FRAMEBUFFER,null); r.state.bindFramebuffer(gl.DRAW_FRAMEBUFFER,a); U.uD.value=copy.depthTexture; U.uHas.value=1 }
  const ADD={transparent:true,depthTest:true,depthWrite:true,depthFunc:THREE.AlwaysDepth,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor};
  const inst=(g,name,arr,n)=>g.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(arr),n));

  { const g=new THREE.InstancedBufferGeometry(), seg=26, ring=[.36,.66,.88,1.05], P=[0,0,0], I=[]; ring.forEach((r,j)=>{for(let i=0;i<seg;i++){const a=i/seg*TAU,k=r>1?r/cos(PI/seg):r; P.push(cos(a)*k,sin(a)*k,0)}}); for(let i=0;i<seg;i++){const n=(i+1)%seg; I.push(0,1+i,1+n); for(let j=0;j+1<ring.length;j++){const a=1+j*seg+i,b=1+j*seg+n,c=a+seg,d=b+seg; I.push(a,c,d,a,d,b)}}
    g.setAttribute('position',new THREE.Float32BufferAttribute(P,3)); g.setIndex(I); inst(g,'iP',new Float32Array(L.length*4),4); inst(g,'iC',new Float32Array(L.length*4),4); inst(g,'iQ',new Float32Array(L.length*2),2); g.instanceCount=0; const aP=g.attributes.iP,aC=g.attributes.iC,aQ=g.attributes.iQ; for(const a of [aP,aC,aQ]) a.setUsage(THREE.DynamicDrawUsage);
    const SP=[]; for(let i=0;i<40;i++){const r=sqrt((i+.5)/40),a=2.39996323*(i+.5); SP.push(new THREE.Vector3(cos(a)*r,sin(a)*r,r))} U.uSp={value:SP};
    const px=new Float32Array(HULL.length*2), py=new Float32Array(HULL.length*2), gap=(x,y)=>{let best=1e9; for(let o=0;o<2;o++){const b=o*HULL.length; let ins=false; for(let i=0,j=HULL.length-1;i<HULL.length;j=i++){const ax=px[b+i],ay=py[b+i],ex=px[b+j]-ax,ey=py[b+j]-ay; if((ay>y)!==(ay+ey>y)&&x<ex*(y-ay)/(ey||1e-6)+ax) ins=!ins; const k=clamp(((x-ax)*ex+(y-ay)*ey)/(ex*ex+ey*ey+1e-6)); best=min(best,hypot(x-ax-k*ex,y-ay-k*ey))} if(ins) return 0} return best};
    pickLights=(e,fw,k,W,H,f,ap,mx,s,hx,hy,hr)=>{ const to=(x,y,z)=>{const dx=x-e[12],dy=y-e[13],dz=z-e[14]; return [dx*e[0]+dy*e[1]+dz*e[2],dx*e[4]+dy*e[5]+dz*e[6],dx*fw.x+dy*fw.y+dz*fw.z]}; let all=false,n=0; HULL.forEach((q,i)=>{for(let o=0;o<2;o++){const v=to(q[0],o?-4.4:.6,q[1]); if(v[2]<2) all=true; px[o*HULL.length+i]=v[0]/max(v[2],2)*k; py[o*HULL.length+i]=v[1]/max(v[2],2)*k}});
      for(const l of L){const v=to(...l.p),d=v[2]; if(d<4) continue; const r=clamp(abs(ap*(1-f/d))+l.r*k/d,15*s,95*s),x=v[0]/d*k,y=v[1]/d*k,m=r+14*s+(l.p[1]>-3?.7*k/d:0); if(abs(x)>W/2+m||abs(y)>H/2+m) continue;
        const close=all||hypot(x-hx,y-hy)<hr+r+mx||gap(x,y)<m+mx; aP.setXYZW(n,...l.p,l.r); aC.setXYZW(n,l.c[0]*l.b,l.c[1]*l.b,l.c[2]*l.b,l.g); aQ.setXY(n,l.s,close?1:0); n++}
      g.instanceCount=n; aP.needsUpdate=aC.needsUpdate=aQ.needsUpdate=true };
    const m=new THREE.ShaderMaterial({...ADD,depthWrite:false,name:'stage_discs',uniforms:pick('uLens','uPix','uGain','uD','uHas','uFloor','uR','uUp','uFw','uTan','uCam','uAmp','uT','uHead','uSp'),
      vertexShader:LENS+DEPTH+HIDE+`attribute vec4 iP,iC;attribute vec2 iQ;uniform vec3 uSp[40];uniform vec4 uGain;uniform vec4 uAmp[${AMPS.length}];uniform float uT;uniform vec4 uHead;varying vec2 vO;varying vec4 vC;varying vec4 vE;varying vec3 vI;varying vec3 vR;varying vec4 vU;varying float vB,vA;
#ifdef UNDER
`+PANO+LAMPMAP+`uniform float uPG;
#endif
       float covered(vec2 n){float occ=0.,cm=0.,mx=uLens.z,e=3.*uLens.w;ivec2 lim=ivec2(uPix.xy)-1;for(int i=0;i<40;i++){float r=mx*uSp[i].z;ivec2 p=ivec2((n*.5+.5)*uPix.xy+uSp[i].xy*mx);if(p.x<0||p.y<0||p.x>lim.x||p.y>lim.y)continue;float iv=invD(texelFetch(uD,p,0).r);vec2 q=(vec2(p)+.5)/uPix.xy*2.-1.;
         if(iv>vI.x&&hides(uCam+rayTo(q)/iv)){float c=min(abs(uLens.y*(1.-uLens.x*iv)),mx),w=smoothstep(r-e,r+e,c);occ+=w;if(w>.5)cm=max(cm,c);}}float k=40.*(cm/mx)*(cm/mx);return cm>5.*uLens.w?min(occ/max(k,1.),1.):0.;}
       void main(){float iS=iQ.x;vec3 ip=iP.xyz;if(iC.a<.5&&ip.y>-3.){float h=(ip.y+6.)*.011;ip+=h*vec3(sin(uT*.62+iS*3.+ip.z*.02),.35*sin(uT*.9+iS*5.),sin(uT*.47+iS*4.+ip.x*.02));}vec4 mv=viewMatrix*vec4(ip,1.);float d=-mv.z;gl_Position=vec4(2.,2.,2.,1.);vO=vec2(0.);vB=0.;vA=1.;vC=vec4(0.);vE=vec4(0.,0.,1.,1.);vI=vec3(0.);vR=vec3(0.);vU=vec4(0.);if(d<4.)return;vec4 c=projectionMatrix*mv;vec2 n=c.xy/c.w;float s=uLens.w,R=abs(lensR(d)),rb=iP.w*uPix.z/d,r=clamp(R+rb,15.*s,95.*s);vec2 hp=uPix.xy*.5;if(any(greaterThan(abs(n)*hp,hp+r)))return;
        vO=position.xy;vB=iC.a<.5?smoothstep(.38,.85,rb/(R+rb)):0.;vI.x=1./(d*.985);vec2 q=n+vO*r/hp;vI.y=floorInv(q);vR=rayTo(q);
        #ifdef UNDER
        if(vI.y>.0025){vec3 g=uCam+vR/vI.y,dr=normalize(vR);float fr=1.;for(int i=0;i<${AMPS.length};i++){vec4 a=uAmp[i];vec2 nn=normalize(vec2(${PC[0].toFixed(1)},${PC[1].toFixed(1)})-a.xy);float k=dot(a.xy-uCam.xz,nn)/dot(vR.xz,nn);vec3 x=uCam+vR*k;float u=abs(dot(x.xz-a.xy,vec2(nn.y,-nn.x)))-a.z,v=x.y-a.w;if(k>0.&&k*vI.y<1.)fr*=smoothstep(-2.,6.,max(u,v));}
          float c1=1.-clamp(-dr.y,0.,1.),fl=c1*c1*c1*c1*c1*.95+.045,onc=smoothstep(-30.,-9.,g.z)*smoothstep(-44.,-22.,g.x)*smoothstep(106.,84.,g.x)*smoothstep(38.,18.,g.z);vec4 lm=lampMap(g.xz);vU=vec4(mix(lampLight(lm)*.008+pano(vec3(g.x,${FL.toFixed(1)},g.z),vec3(dr.x,-dr.y,dr.z),.12,1./vI.y)*uPG*fl*.95*mix(.3,1.,lm.a),vec3(.005,.008,.010),onc),fr);}
        #endif
        float vis=1.;for(int i=0;i<${AMPS.length};i++){vec4 a=uAmp[i];vec2 nn=normalize(vec2(${PC[0].toFixed(1)},${PC[1].toFixed(1)})-a.xy),e=vec2(nn.y,-nn.x);vec3 o=uCam+(uR*vO.x+uUp*vO.y)*uLens.y*uLens.x/uPix.z,L=ip;float h0=dot(o.xz-a.xy,nn),h1=dot(L.xz-a.xy,nn);if(h0*h1<0.&&h1<-4.){float k=h0/(h0-h1);vec3 x=mix(o,L,k);float u=abs(dot(x.xz-a.xy,e))-a.z,v=x.y-a.w;vis*=smoothstep(-.7,.7,max(u,v));}}
        vA=vis;vis=uHas>.5&&iQ.y>.5?1.-smoothstep(.02,.36,covered(q)):1.;
        float grp=iC.a<.5?uGain.x:iC.a<1.5?uGain.y:uGain.z,tw=1.+.035*sin(uT*(1.1+iS*1.7)+iS*40.);vec2 hd=(n-uHead.xy)*vec2(uPix.x/uPix.y,1.)/uHead.z;float dim=pow(clamp(52.*s/r,.45,3.2),.95)*(1.-uHead.w*exp(-dot(hd,hd)));
        vC=vec4(iC.rgb*grp*tw*dim*.62,vis);vec2 w=n*hp/length(hp);vE=vec4(-w*.44*sqrt(dot(w,w)),1.04+.14*dot(w,w),1./r);vI.z=iS;gl_Position=vec4(q,clamp(rawD(max(vI.x,vI.y))*2.-1.,-1.,1.),1.);}`,
      fragmentShader:'uniform mat4 projectionMatrix;'+LENS+DEPTH+HIDE+`varying vec2 vO;varying vec4 vC;varying vec4 vE;varying vec3 vI;varying vec3 vR;varying vec4 vU;varying float vB,vA;void main(){float r=length(vO),r2=length(vO-vE.xy)/vE.z,q=max(r,r2),aa=2.1*uLens.w*vE.w+.012;float m=1.-smoothstep(1.-aa*2.,1.,q);if(m<=0.||vA<=.01)discard;
        float raw=0.,iv=0.;if(uHas>.5){raw=texelFetch(uD,ivec2(gl_FragCoord.xy),0).r;iv=invD(raw);if(iv>vI.x&&hides(uCam+vR/iv))discard;}
        float rim=exp(-pow((q-.93+aa*.6)/.055,2.)),p=.71+.13*q*q+.32*rim+.03*sin(q*19.+vI.z*50.)*(1.-q)+.05*dot(vO,vec2(.6,.8));vec3 c=vC.rgb*mix(vec3(1.),vec3(1.04,.94,.86),q*q);if(vB>0.){float g=exp(-q*q*3.4);p=mix(p,.40+1.35*g,vB);c+=vC.r*vec3(.10,.17,.15)*g*g*vB;}gl_FragColor=vec4(c*p*m*vC.a*vA,0.);
        #ifdef UNDER
        if(uHas<.5)discard;float al=smoothstep(.35,.92,vC.a)*m*smoothstep(.1,.7,vA)*vU.a;if(al<=.004)discard;gl_FragColor=vec4(vU.rgb*al,al);
        #endif
        #ifdef MARK
        if(uHas<.5||m<.5||vA<.45)discard;float ap=max(uLens.y,1e-3),bg=clamp(ap*(1.-uLens.x*iv),0.,uLens.z),k=smoothstep(.35,.92,vC.a);if(k<=.01)discard;gl_FragColor=vec4(0.);gl_FragDepth=rawD((1.-mix(bg,min(.6,bg),k)/ap)/uLens.x);
        #endif
        }`}), under=m.clone(), mark=m.clone(); mark.uniforms=m.uniforms; mark.defines={MARK:1}; mark.depthWrite=true; mark.colorWrite=false;
    under.uniforms={...m.uniforms,...pick('uPano','uPG','uLM','uLMr','uWarm','uTeal','uMag','uAmb')}; under.defines={UNDER:1}; under.blendDst=THREE.OneMinusSrcAlphaFactor;
    [[under,500],[m,501],[mark,9000]].forEach(([k,n])=>{const o=new THREE.Mesh(g,k); o.frustumCulled=false; o.renderOrder=n; o.name='stage_discs'; o.onBeforeRender=k===under?r=>grab(r):()=>{m.depthFunc=U.uHas.value?THREE.AlwaysDepth:THREE.LessEqualDepth}; group.add(o)}) }

  /* dust in the key light: a slowly drifting cloud that repeats every BOX cm around the focus point */
  { const N=1700, r=rng(4242), BOX=[54,24,54], g=new THREE.InstancedBufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3)); g.setIndex([0,1,2,0,2,3]);
    const a=[],b=[]; for(let i=0;i<N;i++){a.push(r()*BOX[0],r()*BOX[1],r()*BOX[2],r()); b.push((r()-.5)*.9+.25,(r()-.45)*.45,(r()-.5)*.8,.0035+.0115*r()**3)} inst(g,'iA',a,4); inst(g,'iB',b,4); g.instanceCount=N;
    const m=new THREE.ShaderMaterial({...ADD,name:'stage_dust',uniforms:pick('uLens','uPix','uT','uCtr','uD','uHas','uFloor'),
      vertexShader:LENS+`attribute vec4 iA,iB;uniform float uT;uniform vec3 uCtr,uFloor;varying vec2 vO;varying vec4 vC;varying float vB;void main(){gl_Position=vec4(2.,2.,2.,1.);vO=position.xy;vC=vec4(0.);vB=0.;const vec3 B=vec3(${BOX.map(v=>v.toFixed(1)).join(',')});float s=iA.w*6.2832;
        vec3 w=iA.xyz+iB.xyz*uT+vec3(sin(uT*.31+s),.6*sin(uT*.23+s*2.),sin(uT*.27+s*3.))*.9,q=mod(w-uCtr+B*.5,B)-B*.5,p=q+uCtr;vec3 e=1.-abs(q)/(B*.5);float fade=smoothstep(0.,.16,min(e.x,min(e.y,e.z)));vec4 mv=viewMatrix*vec4(p,1.);float d=-mv.z;if(d<4.||p.y<-5.6)return;float px=uPix.z/d,k=uLens.w,R=abs(lensR(d)),rs=iB.w*px,r=max(sqrt(R*R+rs*rs),.62*k);if(R>30.*k)return;
        float lit=.25+.75*smoothstep(-.35,.75,sin(dot(p,vec3(.17,.11,-.13))+1.3)+.35*sin(dot(p,vec3(-.31,.27,.22))));float I=min(rs*rs/(r*r)*(1.+9.*smoothstep(1.*k,9.*k,R)),1.)*1.15*lit*fade*(1.-smoothstep(16.*k,30.*k,R))*(.70+.30*sin(uT*(.7+iA.w)+s*5.));if(I<.004)return;
        vec4 c=projectionMatrix*mv;vC=vec4(vec3(1.,.83,.62)*I,r+.8*k);gl_Position=vec4(c.xy/c.w+position.xy*(r+.8*k)*2./uPix.xy,c.z/c.w,1.);vB=max(dot(uFloor,vec3(gl_Position.xy,1.)),.5/uLens.x);}`,
      fragmentShader:'uniform mat4 projectionMatrix;'+LENS+DEPTH+`varying vec2 vO;varying vec4 vC;varying float vB;void main(){float q=length(vO),m=1.-smoothstep(max(1.-2.2*uLens.w/vC.a,0.),1.,q);if(m<=0.)discard;float raw=gl_FragCoord.z;if(uHas>.5){raw=texelFetch(uD,ivec2(gl_FragCoord.xy),0).r;if(raw<gl_FragCoord.z)discard;}
        gl_FragColor=vec4(vC.rgb*m*(.8+.35*q*q),0.);float ap=max(uLens.y,1e-3),iv=invD(raw),bg=ap*(1.-uLens.x*iv);
        #ifdef MARK
        if(uHas<.5||bg<.6||iv>vB||m<.3||vC.a>14.*uLens.w||vC.r<.05)discard;gl_FragColor=vec4(0.);gl_FragDepth=rawD((1.-.6/ap)/uLens.x);
        #endif
        }`}), mark=m.clone(); mark.uniforms=m.uniforms; mark.defines={MARK:1}; mark.blendSrc=THREE.ZeroFactor; mark.blendDst=THREE.OneFactor; mark.blendSrcAlpha=mark.blendDstAlpha=THREE.ZeroFactor; m.depthWrite=false;      /* leaves the colour alone and sets alpha to 0: the renderer knows dust by that */
    const o=new THREE.Mesh(g,m), o2=new THREE.Mesh(g,mark); o.frustumCulled=o2.frustumCulled=false; o.renderOrder=502; o2.renderOrder=9001; o.name=o2.name='stage_dust'; o.onBeforeRender=()=>{m.depthFunc=U.uHas.value?THREE.AlwaysDepth:THREE.LessEqualDepth}; group.add(o,o2) }

  /* ------------------------------------------------------------------ music: slow swell from the energy, a small soft tick from the kick */
  const cv=data&&data.curves||{}, rate=cv.rate||60, gauss=(a,s)=>{const n=a.length,o=new Float32Array(n),w=ceil(3*s); for(let i=0;i<n;i++){let v=0,k=0; for(let j=max(0,i-w);j<=min(n-1,i+w);j++){const g=exp(-((i-j)**2)/(2*s*s)); v+=g*a[j]; k+=g} o[i]=v/k} return o};
  const en=cv.energy?.length?gauss(cv.energy,.20*rate).map(v=>clamp(v/.9,0,1.2)):new Float32Array(2).fill(.5); let kk=new Float32Array(2); if(cv.kick?.length){kk=new Float32Array(cv.kick.length); let y=0; const f=exp(-1/(rate*.17)); cv.kick.forEach((k,i)=>{y=max(y*f,min(k,1.2)); kk[i]=y}); kk=gauss(kk,.018*rate)}
  const at=(a,t)=>{const x=clamp(t*rate,0,a.length-1.001),i=floor(x); return a[i]+(a[i+1]-a[i])*(x-i)};

  const fw=new THREE.Vector3(), S=new THREE.Vector2();
  function update(t,camera,view={}){
    renderer.getDrawingBufferSize(S); const W=view.W||S.x, H=view.H||S.y, s=W/1080, f=view.focus||40, ap=max(view.aperture??60*s,.01), mx=max(view.maxBlur??40*s,.01), E=at(en,t), K=at(kk,t), G=view.glow??1;
    camera.updateMatrixWorld(); const e=camera.matrixWorld.elements, tn=Math.tan(camera.fov*PI/360)/(camera.zoom||1), as=camera.aspect; U.uR.value.set(e[0],e[1],e[2]); U.uUp.value.set(e[4],e[5],e[6]); fw.set(-e[8],-e[9],-e[10]); U.uCam.value.set(e[12],e[13],e[14]); U.uFw.value.copy(fw); U.uTan.value.set(tn*as,tn); U.uCtr.value.copy(U.uCam.value).addScaledVector(fw,f);
    U.uT.value=t; U.uLens.value.set(f,ap,mx,s); U.uPix.value.set(W,H,H/2/tn,0); const h=-4.2-e[13], q=abs(h)<.05?(h<0?-.05:.05):h; U.uFloor.value.set(e[1]*tn*as/q,e[5]*tn/q,fw.y/q); if(h>0) U.uFloor.value.set(0,0,-1);
    const g=ctx.guy&&ctx.guy.state?ctx.guy.state(t):null, hp=g&&(g.head||g.pos); if(hp){const dx=hp.x-e[12],dy=hp.y-.5-e[13],dz=hp.z-e[14],z=dx*fw.x+dy*fw.y+dz*fw.z; if(z>3) U.uHead.value.set((dx*e[0]+dy*e[1]+dz*e[2])/(z*tn*as),(dx*e[4]+dy*e[5]+dz*e[6])/(z*tn),2.7/(z*tn),.55); else U.uHead.value.w=0} else U.uHead.value.w=0;
    { const u=U.uHead.value, on=u.w>0; pickLights(e,fw,H/2/tn,W,H,f,ap,mx,s,on?u.x*W/2:1e6,on?u.y*H/2:1e6,on?u.z*H/2:0) }
    const gb=.80+.26*E+.15*K, gl_=.82+.26*E+.07*K, gp=.84+.14*E+.20*K; U.uGain.value.set(gb*G,gl_*G,gp*G,1); U.uPG.value=gl_; U.uWarm.value.set(...AMBER).multiplyScalar(2.5*gb); U.uTeal.value.set(...TEAL).multiplyScalar(2.3*gl_); U.uMag.value.set(...MAG).multiplyScalar(2.*gl_);
  }
  return {group,update,lights:L,uniforms:U};
}
