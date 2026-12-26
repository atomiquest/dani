// The six strings. The shape of each one (bend through the doll's feet and hands, twang, vibration) is computed on the CPU
// for ~300 sections and sent to the GPU as a small float texture. The mesh is a camera-facing half tube that is shaded per
// pixel as a true round wire, so highlights stay correct at any distance; strings 0-2 get real windings (the ray is
// intersected with the individual wraps). Where a string swings wide it dissolves into a translucent blur, as in a photo.
// Everything is a pure function of t.
import {stringZ, stringY, stringR, STR_R, BOARD_R, BOARD_Z, FRET_H} from './core.js';

const XE = 64.4, N = 300, M = N + 1, FACES = 5, ROWS = 4;           // string length, sections, facets of the half tube, texels per section
const AMAX = [.110, .102, .094, .086, .078, .070];                  // largest swing, cm
const PITCH = [.0400, .0310, .0225];                                // wrap wire diameter, cm
const MODE = [1, 2, 3, 5, 9], MA = [.72, .42, .30, .20, .16], NM = 5; // harmonics and their share
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** rest height (three.js y) of the top surface of string s at x; s may be fractional */
export const surfaceAt = (s, x) => stringY(s, x) + stringR(s);

// ------------------------------------------------------------------------------------------------ taut string through held points
// f(x) = sum of rounded tents that vanish at both ends and pass exactly through every held point; r = radius of the kinks
function bend(K, r) {
  const n = K.length, P = K.map(k => [Math.hypot(k.x, r), Math.hypot(XE - k.x, r)]);
  const psi = (k, x) => { const d = x - K[k].x; return Math.sqrt(d * d + r * r) - P[k][0] * (1 - x / XE) - P[k][1] * x / XE };
  const A = K.map(q => [...K.map((_, k) => psi(k, q.x)), q.dy, q.dz]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    const s = A[c]; A[c] = A[p]; A[p] = s;
    for (let i = 0; i < n; i++) if (i !== c) { const f = A[i][c] / A[c][c]; for (let k = c; k < n + 2; k++) A[i][k] -= f * A[c][k] }
  }
  return {n, psi, cy: A.map((a, k) => a[n] / a[k]), cz: A.map((a, k) => a[n + 1] / a[k])};
}
// sections: even along the string, about six times denser within half a centimetre of the held points
const EVEN = Float64Array.from({length: M}, (_, j) => j / N * XE);
function place(X, pts) {
  if (!pts.length) { X.set(EVEN); return }
  const B = 5, w = .5, n = pts.length, a0 = pts.map(p => Math.atan(p / w));
  const cdf = x => { let s = x; for (let k = 0; k < n; k++) s += B * w * (Math.atan((x - pts[k]) / w) + a0[k]); return s };
  const T = cdf(XE); let x = 0; X[0] = 0; X[N] = XE;
  for (let j = 1; j < N; j++) {
    const g = j / N * T;
    for (let it = 0; it < 3; it++) { let d = 1; for (let k = 0; k < n; k++) { const u = (x - pts[k]) / w; d += B / (1 + u * u) } x = clamp(x + (g - cdf(x)) / d, 0, XE) }
    X[j] = x = Math.max(x, X[j - 1] + 1e-4);
  }
}

// ------------------------------------------------------------------------------------------------ surface variation
const rng = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };
function tile(w, h, gx, gy, seed) {                                // tileable value noise
  const g = Float32Array.from({length: gx * gy}, rng(seed)), o = new Float32Array(w * h), S = f => f * f * (3 - 2 * f);
  for (let y = 0; y < h; y++) { const v = y / h * gy, j = v | 0, b = S(v - j), j1 = (j + 1) % gy;
    for (let x = 0; x < w; x++) { const u = x / w * gx, i = u | 0, a = S(u - i), i1 = (i + 1) % gx; o[y * w + x] = (g[j * gx + i] * (1 - a) + g[j * gx + i1] * a) * (1 - b) + (g[j1 * gx + i] * (1 - a) + g[j1 * gx + i1] * a) * b } }
  return o;
}
function grainTexture(THREE) {                                     // x along the string (21.3 cm per repeat), y around it. R tarnish, G lengthwise scratches, B pits, A smudges
  const w = 1024, h = 32, px = new Uint8Array(w * h * 4), T = (a, b, s) => tile(w, h, a, b, s), r1 = T(14, 2, 1), r2 = T(48, 3, 2), r3 = T(170, 6, 3), g1 = T(22, 32, 4), g2 = T(110, 32, 5), a1 = T(110, 5, 6), a2 = T(330, 12, 7), pit = new Float32Array(w * h), R = rng(8);
  for (let n = 0; n < 260; n++) { const cx = R() * w | 0, cy = R() * h | 0, r = .5 + R() * R() * 2.2, k = .4 + .6 * R(); for (let dy = -4; dy <= 4; dy++) for (let dx = -5; dx <= 5; dx++) { const i = ((cy + dy + h) % h) * w + (cx + dx + w) % w; pit[i] = Math.max(pit[i], k * Math.exp(-(dx * dx + dy * dy) / (r * r))) } }
  for (let i = 0; i < w * h; i++) { px[i * 4] = 255 * clamp((r1[i] * .55 + r2[i] * .28 + r3[i] * .17 - .5) * 1.9 + .5, 0, 1); px[i * 4 + 1] = 255 * (g1[i] * .6 + g2[i] * .4); px[i * 4 + 2] = 255 * pit[i]; px[i * 4 + 3] = 255 * clamp((a1[i] * .6 + a2[i] * .4 - .5) * 1.6 + .5, 0, 1) }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ------------------------------------------------------------------------------------------------ shaders
const FETCH = /* glsl */`
uniform highp sampler2D uData; uniform int uRow; uniform float uR, uResY, uJit;
#define TEX(k) texelFetch(uData,ivec2(int(position.x+.5),uRow+k),0)
`;
const VS = /* glsl */`
#define STANDARD
${FETCH}
varying vec3 vC, vT, vIrr; varying vec4 vQ, vA;
#include <common>
#include <envmap_common_pars_fragment>
#include <shadowmap_pars_vertex>
void main(){
  vec4 a=TEX(0), b=TEX(1), c=TEX(2), d=TEX(3);
  #ifdef RIBBON
    vec3 P=vec3(a.x,c.xy), t=vec3(1.,b.zw);
  #else
    vec3 P=a.xyz, t=vec3(1.,b.xy);
  #endif
  bool persp=isPerspectiveMatrix(projectionMatrix);
  vec3 C=(modelViewMatrix*vec4(P,1.)).xyz, T=normalize((modelViewMatrix*vec4(t,0.)).xyz), E=persp?normalize(-C):vec3(0.,0.,1.);
  vec3 U=normalize(E-T*dot(E,T)+vec3(0.,1e-5,0.)), S=cross(T,U);                // U: from the axis towards the viewer, S: sideways on screen
  float wpp=(persp?-C.z:1.)*2./(projectionMatrix[1][1]*uResY);                  // cm per pixel here
  vec3 Sw=(vec4(S,0.)*viewMatrix).xyz;
  float A=2.8*sqrt(max(0.,Sw.y*Sw.y*d.x+Sw.z*Sw.z*d.y+2.*Sw.y*Sw.z*d.z));      // half width of the swing as seen from the camera
  float blur=.86*smoothstep(.30,1.50,A/max(uR,.45*wpp));
  #ifdef RIBBON
    float W=blur>.004?A+uR+wpp:0., q=position.y*W; vec3 p=C+S*q-U*min(A+uR,.16);              // just behind anything the string itself does
     vA=vec4(blur,max(A,1e-4),c.z,a.w);
  #else
    float ang=position.y*1.5707963, q=sin(ang)*(1.+.8*wpp/uR); vec3 p=C+S*(q*uR*a.w)+U*(cos(ang)*uR*a.w); vA=vec4(1.-blur,A,c.z,a.w);
  #endif
  vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz; up=normalize(up-T*dot(up,T)); vec3 sd=cross(T,up);
  vQ=vec4(q,a.x,uR/wpp,atan(dot(U,sd),dot(U,up)));
  vC=C; vT=T; vIrr=vec3(0.);
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    vIrr=textureLod(envMap,envMapRotation*vec3(0.,1.,0.),ENVMAP_MAX_LOD).rgb*envMapIntensity;          // soft light falling on the board, as radiance
  #endif
  vec4 mvPosition=vec4(p,1.); gl_Position=projectionMatrix*mvPosition;
  #ifdef RIBBON
    P+=Sw*q;
  #endif
  vec4 worldPosition=modelMatrix*vec4(P+vec3((uJit-.5)*.11,.16,0.),1.); vec3 transformedNormal=U;      // look the shadow up just above the string, so it never shadows itself; edges soften over the sub-frames
  #include <shadowmap_vertex>
}`;
const FS = /* glsl */`
#define STANDARD
uniform vec3 uF0, uTarn, uBoard, uGuard; uniform float uR, uPitch, uRough, uSeed, uJit; uniform sampler2D uGrain;
varying vec3 vC, vT, vIrr; varying vec4 vQ, vA;
#include <common>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#define NLG (NUM_SPOT_LIGHTS+NUM_DIR_LIGHTS+NUM_POINT_LIGHTS)
vec3 LD[NLG+1], LC[NLG+1]; vec2 LW[NLG+1];                                                         // direction, colour, half size of each lamp (lengthwise, across)
#ifdef DOLLCAP
uniform vec4 dollCap[8];                                                                           // the doll as four capsules, from lights.js: he mirrors dimly in the strings
float mirrored(vec3 p,vec3 r,float k){
  vec3 e=p-dollCap[2].xyz; float o=1.; if(dollCap[0].w<=0.||dot(e,e)>560.*dollCap[2].w*dollCap[2].w) return 1.;
  for(int i=0;i<8;i+=2){ vec3 a=dollCap[i].xyz, ba=dollCap[i+1].xyz-a, oa=p-a; float R=dollCap[i].w, bb=dot(ba,ba), od=dot(oa,r), db=dot(r,ba), ob=dot(oa,ba), y=clamp((ob-od*db)/max(bb-db*db,1e-5),0.,1.), x=max(y*db-od,1e-3);
    vec3 d=oa-ba*clamp(ob/bb,0.,1.); o*=1.-smoothstep(1.1,1.9,length(d)/R)*(1.-smoothstep(0.,1.,k*(length(oa+r*x-ba*y)-R)/x+.5)); }
  return o; }
#endif
float p5(float x){ float y=x*x; return y*y*x; }
float hash(float n){ n=fract(n*.1031); n*=n+33.33; n*=n+n; return fract(n); }
float asn(float q){ float y=q*q; return q*(1.+.5708*y*y); }                                           // cheap arcsine
float cdf(float s){ s=clamp(s,-1.,1.); float y=s*s; return mix(1.09375*s*(1.-y*(1.-y*(.6-y*.142857))),asin(clamp(s*1.6,-1.,1.))*.31831,.12); }   // where a swinging string spends its time: many harmonics make a bell, the ground note adds the brighter rims

void gatherLights(vec3 P){
  IncidentLight d; int n=0; float filmY=dot(viewMatrix[1].xyz,P-viewMatrix[3].xyz);
  #if NUM_SPOT_LIGHTS > 0
    SpotLight sl;
    #if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
      SpotLightShadow ss;
    #endif
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
      sl=spotLights[ i ]; getSpotLightInfo(sl,P,d);
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
        ss=spotLightShadows[ i ]; if(d.visible&&receiveShadow) d.color*=getShadow(spotShadowMap[ i ],ss.shadowMapSize,ss.shadowIntensity,ss.shadowBias,ss.shadowRadius,vSpotLightCoord[ i ]);
      #endif
      LD[n]=d.direction; LC[n]=d.color; LW[n]=vec2(.070,.030); n++;
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_DIR_LIGHTS > 0
    DirectionalLight dl;
    #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow ds;
    #endif
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
      dl=directionalLights[ i ]; getDirectionalLightInfo(dl,d);
      #if UNROLLED_LOOP_INDEX < 2
        d.color*=FLAG*mix(UNROLLED_LOOP_INDEX==0?vec3(.20,.27,.42):vec3(1.25,.68,.42),vec3(1.),1.-smoothstep(-.30,.40,dot(d.direction,normalize(-P))));      // as in lights.js: rim and kicker are flagged off the table (only a string he lifts reaches them) and toned down when they come from the camera side
      #endif
      #if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
        ds=directionalLightShadows[ i ]; d.color*=receiveShadow?getShadow(directionalShadowMap[ i ],ds.shadowMapSize,ds.shadowIntensity,ds.shadowBias,ds.shadowRadius,vDirectionalShadowCoord[ i ]):1.;
      #endif
      LD[n]=d.direction; LC[n]=d.color; LW[n]=vec2(.030,.015); n++;
    }
    #pragma unroll_loop_end
  #endif
  #if NUM_POINT_LIGHTS > 0
    PointLight pl;
    #pragma unroll_loop_start
    for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
      pl=pointLights[ i ]; getPointLightInfo(pl,P,d); LD[n]=d.direction; LC[n]=d.color; LW[n]=vec2(.02); n++;
    }
    #pragma unroll_loop_end
  #endif
}
// light reflected by a small metal facet: n normal, t lengthwise direction in the facet, at/ab GGX widths along and across, r blur of the mirrored surroundings, sky = how open it is upwards
vec3 facet(vec3 n,vec3 t,vec3 V,vec3 Pw,float at0,float ab0,float r,vec3 F0,vec3 under,float sky){
  vec3 b=cross(n,t), s=vec3(0.); float nv=max(dot(n,V),.03);
  for(int l=0;l<NLG;l++){ float nl=dot(n,LD[l]); if(nl>0.&&dot(LC[l],vec3(1.))>1e-4){ float at=min(at0+LW[l].x,1.), ab=min(ab0+LW[l].y,1.), am=.5*(at+ab);
    vec3 h=normalize(V+LD[l]), k=vec3(dot(h,t)/at,dot(h,b)/ab,dot(h,n)); float d=dot(k,k), D=1./(PI*at*ab*d*d), vis=.5/max(mix(2.*nl*nv,nl+nv,am),1e-3);
    s+=LC[l]*(nl*D*vis)*(F0+(1.-F0)*p5(1.-max(dot(V,h),0.))); } }
  vec3 R=normalize(mix(reflect(-V,n),n,r*r*r*r)), Rw=(vec4(R,0.)*viewMatrix).xyz, E=vec3(0.);
  #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    E=textureLod(envMap,envMapRotation*Rw,roughnessToMip(r)).rgb*envMapIntensity;
  #endif
  E+=getIndirectLightRadiance(R,n,r);
  #ifdef DOLLCAP
    E=mix(vec3(.075,.062,.052),E,mirrored(Pw,Rw,.5/max(r*r*1.6,.05)));
  #endif
  float hz=.08+.45*r; E=mix(under*(1.+.55*min(Rw.y,0.)),E*sky,smoothstep(-hz,hz,Rw.y));                 // below the horizon a string mirrors the wood or the pickguard, not the studio
  return s*sky+E*(F0+(max(vec3(1.-r),F0)-F0)*p5(1.-nv));
}
#ifdef WOUND
// first wrap hit by a ray that enters the string's envelope at phase p (in turns) with lengthwise slope m: tilt of the normal, height above the wrap centres, turn number
vec3 wire(float p,float m){
  float id=floor(p), e0=2.*(p-id)-1., a=1.+m*m, g=m>0.?1.:-1., e=clamp(e0,-1.,1.), h=0., k=id, s=9., b=1.+m*e0, d=b*b-a*e0*e0;
  if(d>0.){ float s0=(b-sqrt(d))/a, q=e0-m*s0; if(s0>-1e-3&&abs(q)<=1.){ s=s0; e=q; h=1.-s0; } }
  float e1=e0+2.*g; b=1.+m*e1; d=b*b-a*e1*e1;
  if(d>0.){ float s1=(b-sqrt(d))/a, q=e1-m*s1; if(s1>-1e-3&&s1<s&&abs(q)<=1.){ e=q; h=1.-s1; k=id-g; } }
  return vec3(e,h,k);
}
#endif
void main(){
  vec3 V=normalize(-vC), T=normalize(vT), U=normalize(V-T*dot(V,T)+vec3(0.,1e-5,0.)), S=cross(T,U);
  float x=vQ.y, rpx=vQ.z, thU=vQ.w, q=vQ.x, Re=1.; vec2 gx=vec2(dFdx(x),dFdy(x)), gq=vec2(dFdx(q),dFdy(q));
  #ifdef WOUND
    float tpp=length(gx)/uPitch, kx=min(1.,1./max(tpp,1e-4)), near=1.-smoothstep(.25,.7,tpp);      // turns per pixel
  #endif
  #ifdef RIBBON
    float A=vA.y, cov=(cdf((q+uR)/A)-cdf((q-uR)/A)); cov=(1.-pow(1.-min(cov,.995),mix(2.0,1.15,smoothstep(.012,.045,uR))))*vA.x; q=0.;
  #else
    #ifdef WOUND
      float es=2.*fract(x/uPitch-(thU+sign(q)*1.5707963)/PI2)-1.; Re=1.-.5*uPitch/uR*min(.42,1.-sqrt(max(0.,1.-es*es)))*near;     // scalloped outline
    #endif
    float cov=(clamp((Re-q)*rpx+.5,0.,1.)-clamp((-Re-q)*rpx+.5,0.,1.))*vA.x;
  #endif
  #ifdef RIBBON
    if(cov<.035) discard;                                                                             // the blur also writes depth, otherwise the lens blur takes it for background
  #else
    if(cov<.004) discard;
  #endif
  gatherLights(vC);
  vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz, irr=vec3(0.);
  for(int l=0;l<NLG;l++) irr+=LC[l]*max(dot(up,LD[l]),0.);
  irr=irr*RECIPROCAL_PI+vIrr; float onNeck=smoothstep(18.0,18.8,x); vec3 under=mix(uGuard,uBoard,onNeck)*irr*.62;
  float sky=1.-vA.z; vec3 Pw=(vec4(vC-viewMatrix[3].xyz,0.)*viewMatrix).xyz;
  #ifdef KEYAO
    sky*=mix(1.,keyAO,.85); irr*=keyAO;
  #endif
  float qc=clamp(q,-.99,.99), th=thU+asn(qc);
  vec4 g=texture2D(uGrain,vec2(x*.04695+uSeed,th/PI2+uSeed*3.7)), gl=textureLod(uGrain,vec2(x*.0113+uSeed*1.9,uSeed),0.);
  float played=mix(.35,1.,smoothstep(15.,26.,x)), tarn=clamp((gl.r*.95+g.r*.70-.56)*1.25*played,0.,1.);
  vec3 col=vec3(0.);
  for(int k=0;k<2;k++){                                                                               // two samples here, times the sub-frames
    float fk=float(k); vec2 O=vec2(.5*fk-.25,.25-.5*fk);
    #ifdef RIBBON
      float qk=clamp(fk-1.+uJit,-.96,.96), dq=.6;
    #else
      float lim=Re*.992, qk=clamp(q+dot(gq,O),-lim,lim)/Re, dq=min(.6/rpx,.6);
    #endif
    vec3 nc=S*qk+U*sqrt(max(1.-qk*qk,0.)), C=cross(T,nc);
    #ifdef WOUND
      float ph=(x+dot(gx,O)*kx)/uPitch-(thU+asn(qk))/PI2, de=min(tpp,1.)*.6;
      #ifdef RIBBON
        ph+=(fk-.5)*.42; de=max(de,.70);                                                               // the wraps smear as well
      #endif
      float m=clamp(dot(V,T)/max(dot(V,nc),.05),-7.,7.); vec3 w=wire(ph,m); float e=w.x, h=max(w.y,0.);
      float h1=hash(w.z), h2=hash(w.z+17.3), top=smoothstep(.80,.99,h);
      e*=.55+.45*smoothstep(.05,.60,abs(e)); e=clamp(e+(h1-.5)*.07*near,-.985,.985);                                       // tops rubbed a little flat, no two wraps lie quite alike
      vec3 ax=normalize(T-C*(uPitch/(PI2*uR))), n=normalize(nc*sqrt(1.-e*e)+ax*e), t=normalize(ax-n*dot(ax,n));
      float gm=(1.-smoothstep(.30,.80,h))*(.30+.70*tarn+.25*(g.a-.5)), open=.10+.90*smoothstep(-.05,.85,h);
      float dull=clamp(tarn*(1.-.75*top)+.20*(h2-.5)*near,0.,1.), r=uRough+.16*dull-.07*top+.05*(g.a-.5); vec3 F0=mix(uF0,uTarn,dull*.85)*(1.+.10*(h1-.5)*near)*(1.-.80*gm); r=mix(r,.62,gm);
    #else
      float open=1., gm=clamp(g.b*(.35+.65*played),0.,1.)*.75, de=0.; vec3 n=nc, t=T;
      float smear=smoothstep(.45,.85,g.a)*played, dull=clamp(tarn*.55+gm,0.,1.), r=uRough+.09*smear+.08*tarn+.20*gm; vec3 F0=mix(uF0,uTarn,dull*.7)*(1.-.5*gm);
      n=normalize(n+C*((g.g-.5)*.10)+T*((fk-.5)*.24));                                               // drawn wire: faint lengthwise scratches; sheen stretched along the string, as under a long softbox
    #endif
    #ifdef WOUND
      float a2=r*r*r*r, at=sqrt(a2+.25*de*de), ab=sqrt(a2*1.6+.25*dq*dq), re=sqrt(sqrt(at*ab));
    #else
      float a2=r*r*r*r, at=sqrt(a2+.045), ab=sqrt(a2*1.6+.25*dq*dq), re=sqrt(ab);
    #endif
    col+=facet(n,t,V,Pw,min(at,.9),min(ab,.9),clamp(re,.05,1.),F0,under,sky)*open+vec3(.050,.034,.022)*irr*(gm*sky*(.35+.65*open)*max(dot(n,up)*.5+.5,0.));
  }
  gl_FragColor=vec4(min(col*.5,vec3(300.)),cov);
}`;
const DVS = /* glsl */`
${FETCH}
#include <common>
void main(){                                                                                       // same tube, turned towards the light and never thinner than a shadow-map texel
  vec4 a=TEX(0), b=TEX(1); bool persp=isPerspectiveMatrix(projectionMatrix);
  vec3 C=(modelViewMatrix*vec4(a.xyz,1.)).xyz, T=normalize((modelViewMatrix*vec4(1.,b.xy,0.)).xyz), E=persp?normalize(-C):vec3(0.,0.,1.), U=normalize(E-T*dot(E,T)+vec3(0.,1e-5,0.)), S=cross(T,U);
  float wpp=(persp?-C.z:1.)*2./(projectionMatrix[1][1]*uResY), r=max(uR,.62*wpp)*a.w, ang=position.y*1.5707963;
  gl_Position=projectionMatrix*vec4(C+S*(sin(ang)*r)+U*(cos(ang)*uR*a.w),1.);
}`;

// ------------------------------------------------------------------------------------------------ module
export async function create(ctx) {
  const {THREE, scene, data} = ctx, jit = {value: 0}, group = new THREE.Group(); group.name = 'strings'; if (scene) scene.add(group);
  const D = new Float32Array(M * 6 * ROWS * 4), tex = new THREE.DataTexture(D, M, 6 * ROWS, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const CH = THREE.ShaderChunk, fl = CH.lights_fragment_begin.match(/UNROLLED_LOOP_INDEX < 2[\s\S]{0,160}?smoothstep\( ([\d.]+), ([\d.]+), filmY \)/);      // only the two heights are taken over, so edits in lights.js cannot break this shader
  const fs = FS.replace('FLAG', fl ? `smoothstep(${(+fl[1]).toFixed(3)}, ${(+fl[2]).toFixed(3)}, filmY)` : '1.');
  const rig = {...(CH.lights_pars_begin.includes('keyAO') ? {KEYAO: ''} : {}), ...(THREE.ShaderLib.physical.uniforms.dollCap ? {DOLLCAP: ''} : {})};
  const grain = grainTexture(THREE), col = (r, g, b) => new THREE.Vector3(r, g, b);

  // geometry: position = (section, place across -1..1)
  const strip = faces => { const p = [], ix = [], w = faces + 1; for (let j = 0; j < M; j++) for (let k = 0; k < w; k++) p.push(j, k / faces * 2 - 1, 0); for (let j = 0; j < N; j++) for (let k = 0; k < faces; k++) { const a = j * w + k; ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1) } return [new THREE.Float32BufferAttribute(p, 3), new THREE.Uint16BufferAttribute(ix, 1)] };
  const tube = strip(FACES), flat = strip(1), solids = [], ribbons = [];
  for (let i = 0; i < 6; i++) {
    const wound = i < 3, U = {uData: {value: tex}, uRow: {value: i * ROWS}, uR: {value: STR_R[i]}, uResY: {value: 1920}, uPitch: {value: PITCH[i] || 1}, uRough: {value: wound ? .27 : .165}, uSeed: {value: (i * .6180339 + .137) % 1}, uGrain: {value: grain}, uJit: jit,
      uF0: {value: wound ? col(.660, .620, .560) : col(.640, .635, .620)}, uTarn: {value: wound ? col(.400, .325, .235) : col(.430, .380, .315)}, uBoard: {value: col(.027, .019, .015)}, uGuard: {value: col(.52, .50, .36)}};
    const sphere = new THREE.Sphere(new THREE.Vector3(XE / 2, stringY(i, XE / 2), stringZ(i, XE / 2)), XE);
    const make = (at, ribbon) => {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', at[0]); geo.setIndex(at[1]); geo.boundingSphere = sphere;
      const mat = new THREE.MeshStandardMaterial({color: 0xffffff, metalness: 1, roughness: .3, transparent: true, side: THREE.DoubleSide}); mat.name = ribbon ? 'mat_string_blur' : wound ? 'mat_string_wound' : 'mat_string_plain'; mat.forceSinglePass = true; mat.shadowSide = THREE.DoubleSide;
      mat.defines = {STANDARD: '', ...rig, ...(wound ? {WOUND: ''} : {}), ...(ribbon ? {RIBBON: ''} : {})}; mat.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = VS; s.fragmentShader = fs };
      const o = new THREE.Mesh(geo, mat); o.name = `string_${i}${ribbon ? '_blur' : ''}`; o.frustumCulled = false; o.receiveShadow = true; o.castShadow = !ribbon; o.matrixAutoUpdate = false; group.add(o);
      o.onBeforeRender = r => { const rt = r.getRenderTarget(); U.uResY.value = rt ? rt.height : r.domElement.height }; return o;
    };
    ribbons.push(make(flat, true)); const o = make(tube, false); solids.push(o);
    const du = {uData: U.uData, uRow: U.uRow, uR: U.uR, uJit: jit, uResY: {value: 2048}}; o.customDepthMaterial = new THREE.ShaderMaterial({uniforms: du, vertexShader: DVS, fragmentShader: 'void main(){gl_FragColor=vec4(1.);}', side: THREE.DoubleSide});
    o.onBeforeShadow = r => { const rt = r.getRenderTarget(); if (rt) du.uResY.value = rt.height };
  }

  // ---- the recording
  const cv = data.curves, rate = cv.rate || 60, at = (a, t) => { const f = clamp(t * rate, 0, a.length - 1.001), j = f | 0; return a[j] + (a[j + 1] - a[j]) * (f - j) };
  const moves = data.moves || [], sAt = t => { let m = null; for (const q of moves) { if (q.t0 > t) break; m = q } return m ? m.s0 + (m.s1 - m.s0) * clamp((t - m.t0) / Math.max(m.t1 - m.t0, 1e-3), 0, 1) : 2.5 };
  // Both strings in a double stop receive the same impulse at the same time.
  const onsets = data.onsets.flatMap(([t, s]) => {
    const n=data.notes?.find(k=>k.t===t), d=n?.s ?? sAt(t+(data.notes?0:.02));
    const lanes=Number.isInteger(n?.pair) ? [d,n.pair] : [d];
    return lanes.map(lane=>({t,s:clamp(.10+.82*s,0,1),d:lane}));
  });
  const tau = i => .27 - .022 * i, prox = d => data.notes ? (d===0 ? 1 : .022 / (1+d*d)) : 1 / (1 + (d / 1.05) ** 2);

  // ---- where the doll touches each string, and when that changed
  const doll = t => ctx.guy && ctx.guy.state ? ctx.guy.state(Math.max(0, t)) : null, held = t => holds(doll(t)), holds = g => {
    const out = [[], [], [], [], [], []]; if (!g) return out;
    const add = (c, haul) => { if (!c || !isFinite(c.x + c.y + c.z)) return; const i = clamp(Math.round(c.s), 0, 5), x = clamp(c.x, .6, XE - .5); out[i].push({x, dy: c.y - (haul ? 0 : STR_R[i]) - stringY(i, x), dz: c.z - stringZ(i, x), w: haul ? 1 : clamp(c.w ?? 1, 0, 1), haul}) };
    for (const c of g.contacts || []) add(c, !!c.hand); add(g.haul, true);
    for (const K of out) { K.sort((a, b) => a.x - b.x); for (let k = K.length - 1; k > 0; k--) if (K[k].x - K[k - 1].x < .1) { const a = K[k - 1], b = K[k]; if (b.haul && !a.haul) K[k - 1] = b; else if (a.haul === b.haul) { a.dy = (a.dy + b.dy) / 2; a.dz = (a.dz + b.dz) / 2; a.x = (a.x + b.x) / 2; a.w = Math.max(a.w, b.w) } K.splice(k, 1) } }
    return out;
  };
  const HZ = 30, BACK = Math.ceil(.7 * HZ), snaps = new Map(), flips = new Map(), marks = [...new Set(moves.flatMap(m => [m.t0, m.t1]))].sort((a, b) => a - b);
  const snap = j => { let s = snaps.get(j); if (!s) snaps.set(j, s = held(j / HZ)); return s };
  const change = (i, lo, hi, was) => {                               // string i was held (or free) at lo and is not at hi: when did that happen, and what held it before / after?
    for (const m of marks) if (m > lo && m < hi && held(m - 1e-5)[i].length > 0 === was && held(m + 1e-5)[i].length > 0 !== was) { lo = m - 1e-5; hi = m; break }
    for (let n = 0; hi - lo > 6e-5 && n < 11; n++) { const m = (lo + hi) / 2; if (held(m)[i].length > 0 === was) lo = m; else hi = m }
    const K = held(was ? lo : hi + 1e-5)[i]; const v = was ? doll(hi + .006) : null; return {t: hi, on: !was, K, xs: K.map(k => k.x), kick: .036 + .034 * clamp(v && v.vel ? v.vel.y / 80 : .5, 0, 1.15)};
  };
  const flip = (i, j) => { const key = i * 1e6 + j; let e = flips.get(key); if (e === undefined) { const a = snap(j)[i].length > 0; e = a !== snap(j + 1)[i].length > 0 ? change(i, j / HZ, (j + 1) / HZ, a) : null; flips.set(key, e) } return e };
  const events = (i, t, on) => {                                     // newest first; the first one always agrees with the present state
    const out = [], j0 = Math.floor(t * HZ + 1e-9), a = snap(j0)[i].length > 0; if (a !== on) { const e = change(i, j0 / HZ, t, a); e.t = Math.min(e.t, t); out.push(e) }
    for (let j = j0 - 1; j >= j0 - BACK && j >= 0; j--) { const e = flip(i, j); if (e) out.push(e) } return out;
  };

  // ---- vibration phases: several kHz, so the sub-frames of one picture land all around the ellipse. Multiples of 60 Hz that share no factor with 4..8 spread any 4-8 sub-frames of a half-open shutter evenly; the small offset makes the pattern dance from frame to frame.
  const PR = [11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73], R0 = rng(42);
  const osc = Array.from({length: 6}, (_, i) => MODE.map((_, m) => [0, 1].map(k => ({f: 60 * PR[(i * 5 + m * 3 + k * 7) % PR.length] + (3 + 5 * R0()) * (R0() < .5 ? -1 : 1), p: R0()}))));
  const X = new Float64Array(M), Y0 = new Float64Array(M), Z0 = new Float64Array(M), Y1 = new Float64Array(M), Z1 = new Float64Array(M), my = [[], []], mz = [[], []];
  const f12 = i => 10.5 + .8 * i;                                    // visible part of the twang, Hz

  function update(t, cam = ctx.camera) {
    const g = doll(t), now = holds(g), e0 = Math.min(1, at(cv.energy, t) / .8);
    for (let i = 0; i < 6; i++) {
      const K = now[i], on = K.length > 0, ev = events(i, t, on), r = STR_R[i], last = ev[0], age = last ? t - last.t : 9, hasHaul = K.some(k => k.haul);
      const stops = on ? K.map(k => k.x) : last && age < .25 ? last.xs : [], xl = stops.length ? stops[0] : XE, xr = stops.length ? stops[stops.length - 1] : XE;
      // loudness of this string
      let side = 1 - (data.notes ? .028 : .46) * Math.pow(at(cv.bands[Math.min(i, cv.bands.length - 1)], t), .8) * Math.pow(e0, .6);
      for (let k = onsets.length - 1; k >= 0; k--) { const o = onsets[k], a = t - o.t; if (a > 1.8) break; if (a >= 0) side *= 1 - Math.min(.96, o.s * prox(i - o.d)) * Math.exp(-a / tau(i)) * (1 - Math.exp(-a / .005)) }
      let up = 1; for (const v of ev) { const a = t - v.t; up *= 1 - (v.on ? .45 * Math.exp(-a / .10) : .94 * Math.exp(-a / .16)) * (1 - Math.exp(-a / .008)) }      // his jumps shake it up and down, the pick shakes it sideways
      const A = AMAX[i] * (1 - side * up), jump = (1 - up) / Math.max(1e-6, 2 - up - side), wf = on ? Math.exp(-age / .03) : 1 - Math.exp(-age / .02), ws = on ? 1 - Math.exp(-age / .025) : stops.length ? Math.exp(-age / .03) : 0;
      const buzz = on && g && g.type === 'slide' && g.vel ? .55 * AMAX[i] * Math.min(1, Math.hypot(g.vel.x, g.vel.z) / 30) : 0;
      // ellipse, slowly turning
      const tilt = .34 * Math.sin(TAU * (.23 * t + i * .37)), rz = 1 - .5 * jump, ry = .55 + .23 * jump, e1y = Math.sin(tilt) * rz, e1z = Math.cos(tilt) * rz, e2y = ry * Math.cos(tilt), e2z = -ry * Math.sin(tilt), cyy = e1y * e1y + e2y * e2y, czz = e1z * e1z + e2z * e2z, cyz = e1y * e1z + e2y * e2z;
      for (let k = 0; k < 2; k++) for (let m = 0; m < NM; m++) { const q = osc[i][m][k], p = TAU * ((q.f * t + q.p) % 1), c = Math.cos(p) * A * MA[m], s = Math.sin(p) * A * MA[m]; my[k][m] = c * e1y + s * e2y; mz[k][m] = c * e1z + s * e2z }
      const qb = osc[i][0][1], pb = TAU * ((qb.f * 1.37 * t) % 1), by = buzz * (Math.cos(pb) * e1y + Math.sin(pb) * e2y) * 1.6, bz = buzz * (Math.cos(pb) * e1z + Math.sin(pb) * e2z);
      // bends: where he holds it now, and the ones he has just let go of
      const cur = on ? bend(K, .4) : null, old = [];
      for (const v of ev) if (!v.on) {
        const a = t - v.t, sol = bend(v.K, .4 + 26 * a), mag = v.K.reduce((s, k) => Math.max(s, Math.hypot(k.dy, k.dz)), 1e-6), sm = Math.min(1, .07 / mag), dmp = Math.exp(-a / .125), ph = TAU * f12(i) * a, haul = v.K.some(k => k.haul), xm = v.xs.reduce((s, x) => s + x, 0) / v.xs.length;
        const tent = bend([{x: xm, dy: 1, dz: 0}], .4 + 26 * a), mute = on ? Math.exp(-age / .03) : 1; old.push({sol, k: (sm * Math.cos(ph) * dmp + (1 - sm) * Math.exp(-((a / .018) ** 2))) * mute, tent, up: (haul ? .02 : v.kick) * Math.sin(ph) * dmp * mute});
      }
      place(X, [...new Set([...stops, ...ev.filter(v => !v.on && t - v.t < .12).flatMap(v => v.xs)])].slice(0, 5));
      const o0 = i * ROWS * M * 4, o1 = o0 + M * 4, o2 = o1 + M * 4, o3 = o2 + M * 4, nst = stops.length, relax = on ? 1 : Math.exp(-age / .02);
      for (let j = 0; j < M; j++) {
        const x = X[j]; let z = stringZ(i, x), y = 1.40 - .27 * x / 64.77 - (BOARD_R - Math.sqrt(BOARD_R * BOARD_R - z * z)) + r, dy = 0, dz = 0, notch = 1, co = 0;
        if (nst) for (let k = 0; k < nst; k++) { const d = x - stops[k], q = d / 1.5; if (q > -3 && q < 3) { notch *= 1 - relax * Math.exp(-q * q); if (on) { const c = K[k], u = d / (c.haul ? .20 : .15); co = Math.max(co, (c.haul ? .55 : .30 + .55 * c.w) * Math.exp(-u * u)) } } }
        for (const v of old) { const s = v.sol; for (let k = 0; k < s.n; k++) { const f = s.psi(k, x) * v.k; dy += s.cy[k] * f; dz += s.cz[k] * f } dy += v.tent.cy[0] * v.tent.psi(0, x) * v.up }
        if (old.length && on) { dy *= notch; dz *= notch }
        if (cur) for (let k = 0; k < cur.n; k++) { const f = cur.psi(k, x); dy += cur.cy[k] * f; dz += cur.cz[k] * f }
        y += dy; z += dz;
        if (hasHaul && x > 18.4) { const top = BOARD_Z - (BOARD_R - Math.sqrt(BOARD_R * BOARD_R - z * z)) + FRET_H + r + .003, u = y - top; y = top + .5 * (u + Math.sqrt(u * u + 1e-4)) }     // never through the frets
        // standing waves
        let vy = 0, vz = 0, E = 0;
        if (wf > .01) { const a = Math.PI * x / XE, c2 = 2 * Math.cos(a), w = wf * notch; let s0 = 0, s1 = Math.sin(a), n = 1; for (let m = 0; m < NM; m++) { while (n < MODE[m]) { const q = c2 * s1 - s0; s0 = s1; s1 = q; n++ } const s = s1 * w; vy += s * my[0][m]; vz += s * mz[0][m]; E += s * s * MA[m] * MA[m] } }
        if (ws > .01 && (x < xl || x > xr)) { const left = x < xl, a = Math.PI * (left ? x / xl : (XE - x) / (XE - xr)), c2 = 2 * Math.cos(a), w = ws * (left ? 1 : .14); let s0 = 0, s1 = Math.sin(a), n = 1; for (let m = 0; m < NM; m++) { while (n < MODE[m]) { const q = c2 * s1 - s0; s0 = s1; s1 = q; n++ } const s = s1 * w; vy += s * my[1][m]; vz += s * mz[1][m]; E += s * s * MA[m] * MA[m] } }
        let cv2 = .5 * A * A * E;
        if (buzz) { const d = x < xl ? xl - x : x > xr ? x - xr : 0, s = (1 - Math.exp(-((d / .55) ** 2))) * Math.exp(-d / 3); vy += by * s; vz += bz * s; cv2 += .5 * buzz * buzz * s * s }
        Y0[j] = y; Z0[j] = z; Y1[j] = y + vy; Z1[j] = z + vz;
        const q = j * 4, end = Math.min(x, XE - x) / r, rs = end < 1 ? Math.sqrt(Math.max(.02, 1 - (1 - end) * (1 - end))) : 1;
        D[o0 + q] = x; D[o0 + q + 1] = y + vy; D[o0 + q + 2] = z + vz; D[o0 + q + 3] = rs; D[o2 + q] = y; D[o2 + q + 1] = z; D[o2 + q + 2] = co; D[o3 + q] = cv2 * cyy; D[o3 + q + 1] = cv2 * czz; D[o3 + q + 2] = cv2 * cyz;
      }
      for (let j = 0; j < M; j++) { const a = Math.max(0, j - 1), b = Math.min(N, j + 1), h = 1 / (X[b] - X[a]), q = o1 + j * 4; D[q] = (Y1[b] - Y1[a]) * h; D[q + 1] = (Z1[b] - Z1[a]) * h; D[q + 2] = (Y0[b] - Y0[a]) * h; D[q + 3] = (Z0[b] - Z0[a]) * h }
    }
    tex.needsUpdate = true; jit.value = (t * 2223.7 + .31) % 1;
    const near = !cam || cam.position.z > 0; for (let i = 0; i < 6; i++) { const k = near ? i : 5 - i; ribbons[i].renderOrder = -20 + 2 * k; solids[i].renderOrder = -19 + 2 * k }      // far strings first
  }
  /** centre of string i at x, as of the last update (rest = without the fast vibration) */
  function centreAt(i, x, rest = true) { const o = i * ROWS * M * 4, y = rest ? o + 2 * M * 4 : o + 1, z = rest ? y + 1 : o + 2; let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (D[o + m * 4] > x) b = m; else a = m } const f = clamp((x - D[o + a * 4]) / (D[o + b * 4] - D[o + a * 4]), 0, 1), L = k => D[k + a * 4] + (D[k + b * 4] - D[k + a * 4]) * f; return {y: L(y), z: L(z)} }
  update(0);
  return {group, update, surfaceAt, centreAt, solids, ribbons, data: D};
}
