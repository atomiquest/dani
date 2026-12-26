// Shared renderer: linear HDR, sub-frame accumulation (anti-aliasing, soft shadows, motion blur), then post.
// World space (three.js): 1 unit = 1 cm, X = along the neck to the headstock, Y = up out of the guitar's face, Z = towards the treble (high e) side.
// Blender (x,y,z) -> three (x, z, -y).
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js';
import {makeLights} from './lights.js';
import {makePost} from './post.js';
export {THREE};
export const b2t=(x,y,z)=>new THREE.Vector3(x,z,-y);
// guitar geometry, identical to lib/bl.py
export const SCALE=64.77, fretX=n=>SCALE/2**(n/12), stringBY=(i,x)=>{const a=2.76-1.104*i,b=1.71-.684*i;return a+(b-a)*x/SCALE}, STR_R=[.0584,.0457,.0330,.0216,.0165,.0127];
export const BOARD_R=18.4, BOARD_Z=.95, FRET_H=.11, boardY=z=>BOARD_Z-(BOARD_R-Math.sqrt(BOARD_R*BOARD_R-z*z));
export const stringZ=(i,x)=>-stringBY(i,x);                                              // three z of string i (fractional i allowed)
export const stringR=i=>{const a=Math.max(0,Math.min(5,i)),k=Math.min(4,Math.floor(a));return STR_R[k]+(STR_R[k+1]-STR_R[k])*(a-k)};
export const stringY=(i,x)=>{const z=stringZ(i,x);return 1.40+(1.13-1.40)*x/SCALE-(BOARD_R-Math.sqrt(BOARD_R*BOARD_R-z*z))+stringR(i)};   // three y of the string centre
export const halton=(i,b)=>{let f=1,r=0;while(i>0){f/=b;r+=f*(i%b);i=Math.floor(i/b)}return r};
export async function makeCore({W=1080,H=1920,env='assets/env/studio.hdr',ss=1}={}){
  const w=Math.round(W*ss), h=Math.round(H*ss);      // sub-frames are drawn w x h and recombined to W x H through their jitter
  const renderer=new THREE.WebGLRenderer({antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'}); renderer.setPixelRatio(1); renderer.setSize(W,H,false); renderer.toneMapping=THREE.NoToneMapping; renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFShadowMap; renderer.shadowMap.autoUpdate=true;
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(30,W/H,.5,600);
  const hdr=await new HDRLoader().loadAsync(env); hdr.mapping=THREE.EquirectangularReflectionMapping; const pm=new THREE.PMREMGenerator(renderer); scene.environment=pm.fromEquirectangular(hdr).texture;
  const lights=makeLights({THREE,scene,renderer}); const post=makePost({THREE,renderer,W,H,FullScreenQuad});
  const rt=new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,depthBuffer:true,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}); rt.depthTexture=new THREE.DepthTexture(w,h,THREE.UnsignedIntType);
  const acc=new THREE.WebGLRenderTarget(W,H,{count:3,type:THREE.FloatType,depthBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});      // 0 all light, 1 only what the lens blurs, 2 its blur size (sum of 1/coc^2, signed sum)
  const add=new FullScreenQuad(new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,uniforms:{t:{value:rt.texture},z:{value:rt.depthTexture},j:{value:new THREE.Vector2()},S:{value:new THREE.Vector4(w,h,W/w,H/h)},K:{value:ss<1?2.1:0},nr:{value:.1},fr:{value:100},foc:{value:50},ap:{value:0}},
    vertexShader:'out vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:`precision highp float;uniform sampler2D t,z;uniform vec2 j;uniform vec4 S;uniform float K,nr,fr,foc,ap;in vec2 v;layout(location=0) out vec4 A;layout(location=1) out vec4 B;layout(location=2) out vec4 M;
     void g(ivec2 q,vec2 P){q=clamp(q,ivec2(0),ivec2(S.xy)-1);vec3 c=clamp(texelFetch(t,q,0).rgb,vec3(0.),vec3(60.));vec2 d=(vec2(q)+.5-P)*S.zw;float w=exp(-dot(d,d)*K)/(1.+max(c.r,max(c.g,c.b))*.6);vec4 k=vec4(c*w,w);A+=k;
      if(ap>0.){float n=texelFetch(z,q,0).r*2.-1.,D=2.*nr*fr/(fr+nr-n*(fr-nr)),s=clamp(ap*(D-foc)/D,-400.,400.),b=smoothstep(.8,2.6,abs(s));if(b>0.){B+=k*b;float m=w*b/(s*s);M+=vec4(m,s<0.?-m:m,0.,0.);}}}
     void main(){A=B=M=vec4(0.);if(K==0.){g(ivec2(gl_FragCoord.xy),gl_FragCoord.xy);return;}vec2 P=v*S.xy+j;ivec2 q=ivec2(floor(P));vec2 f=P-vec2(q)-.5;ivec2 n=ivec2(f.x<0.?-1:1,f.y<0.?-1:1);g(q,P);g(q+ivec2(n.x,0),P);g(q+ivec2(0,n.y),P);g(q+n,P);}`,
    blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor,depthTest:false,depthWrite:false,transparent:true}));
  // sharp cover of guitar and doll per sub-frame (anti-aliased, motion blurred): 1 = background visible
  const mk=new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType,depthBuffer:false}), drt=new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType,depthBuffer:false}); let discObj=null;
  const mq=new FullScreenQuad(new THREE.ShaderMaterial({uniforms:{z:{value:rt.depthTexture},t:{value:rt.texture},ju:{value:new THREE.Vector2()},ivp:{value:new THREE.Matrix4()},k:{value:1},nr:{value:.1},fr:{value:100},foc:{value:50},ap:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'uniform sampler2D z,t;uniform vec2 ju;uniform mat4 ivp;uniform float k,nr,fr,foc,ap;varying vec2 v;void main(){float raw=texture2D(z,v+ju).r;vec4 w=ivp*vec4(vec3(v,raw)*2.-1.,1.);w/=w.w;float n=raw*2.-1.,d=2.*nr*fr/(fr+nr-n*(fr-nr)),sc=ap*(d-foc)/d,c=abs(sc);bool h=texture2D(t,v+ju).a>.5&&w.y>-4.2&&abs(w.z)<19.&&w.x>-18.&&w.x<86.;gl_FragColor=vec4(h?step(4.,c)*k:k);}',blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,depthTest:false,depthWrite:false,transparent:true}));
  const setDiscs=o=>{discObj=o};
  // hand the graphics chip its work in small portions and wait for each one: Windows resets a chip that stays busy for two seconds
  const one=new Float32Array(4), times=[]; const pause=t=>{const a=performance.now(); renderer.readRenderTargetPixels(t,0,0,1,1,one); times.push(performance.now()-a)};
  // prep(k,n,u): set the scene for sub-frame k of n; u in [-.5,.5) is the shutter position
    function render({sub=4,prep=()=>{},post:pp={},toCanvas=true}={}){
    renderer.setRenderTarget(acc); renderer.setClearColor(0,0); renderer.clear(true,false,false);
    // Subpixel jitter is relative to the director's frame. Restore the
    // unjittered view for the disc layer and the projected fret guide.
    const view=camera.view?.enabled?{...camera.view}:null;
    const dx=view?view.offsetX/view.fullWidth*w:0;
    const dy=view?view.offsetY/view.fullHeight*h:0;
    for(let k=0;k<sub;k++){ prep(k,sub,(k+.5)/sub-.5); lights.jitter(halton(k+1,2),halton(k+1,3),k); const jx=halton(k+1,2)-.5,jy=halton(k+1,3)-.5; camera.setViewOffset(w,h,dx+jx,dy+jy,w,h); add.material.uniforms.j.value.set(-jx,jy); const ju=ss<1?[-jx/w,jy/h]:[0,0]; camera.updateMatrixWorld();
      renderer.setRenderTarget(rt); renderer.setClearColor(scene.userData.clear||0x000000,1); renderer.clear(); renderer.render(scene,camera); renderer.setRenderTarget(acc); renderer.autoClear=false; {const q=add.material.uniforms; q.nr.value=camera.near; q.fr.value=camera.far; q.foc.value=pp.focus||50; q.ap.value=pp.aperture||0} add.render(renderer); if(discObj){const q=mq.material.uniforms; q.ju.value.set(ju[0],ju[1]); q.ivp.value.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse); q.k.value=1/sub; q.nr.value=camera.near; q.fr.value=camera.far; q.foc.value=pp.focus||50; q.ap.value=pp.aperture||0; renderer.setRenderTarget(mk); if(k===0){renderer.setClearColor(0,0); renderer.clear(true,false,false)} mq.render(renderer)} renderer.autoClear=true; pause(acc) }
    if(view)camera.setViewOffset(view.fullWidth,view.fullHeight,view.offsetX,view.offsetY,view.width,view.height);
    else camera.clearViewOffset();
    let ex={}; if(discObj){const u=discObj.material.uniforms.uHas,o=u.value; u.value=0; camera.layers.set(5); renderer.setRenderTarget(drt); renderer.setClearColor(0,0); const sm=renderer.shadowMap.autoUpdate, bg=scene.background; renderer.shadowMap.autoUpdate=false; renderer.clear(); renderer.render(scene,camera); renderer.shadowMap.autoUpdate=sm; camera.layers.set(0); u.value=o; ex={discs:drt.texture,mask:mk.texture}}
    post.render({color:acc.textures[0],far:acc.textures[1],size:acc.textures[2],depth:rt.depthTexture,camera,out,show:toCanvas,...ex,...pp}); renderer.setRenderTarget(null); }

  // finished picture -> 4:2:0 video planes (BT.709, limited range, top row first), four bytes packed per texel
  const out=new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType,depthBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter});
  const plane=(pw,ph)=>new THREE.WebGLRenderTarget(pw/4,ph,{type:THREE.UnsignedByteType,depthBuffer:false,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}), pY=plane(W,H), pC=plane(W/2,H/2);
  const conv=(body)=>new FullScreenQuad(new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,uniforms:{s:{value:out.texture},H:{value:H},w:{value:new THREE.Vector4()}},vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:'precision highp float;uniform sampler2D s;uniform int H;uniform vec4 w;out vec4 o;vec3 g(int x,int y){return clamp(texelFetch(s,ivec2(x,H-1-y),0).rgb,0.,1.);}'+body,depthTest:false,depthWrite:false}));
  const qY=conv('float Y(int x,int y){return (16.+219.*dot(g(x,y),vec3(.2126,.7152,.0722)))/255.;}void main(){ivec2 q=ivec2(gl_FragCoord.xy);int x=q.x*4;o=vec4(Y(x,q.y),Y(x+1,q.y),Y(x+2,q.y),Y(x+3,q.y));}');
  const qC=conv('float c(int x,int y){vec3 a=(g(x,y)+g(x+1,y)+g(x,y+1)+g(x+1,y+1))*.25;return (128.+224.*dot(a,w.xyz))/255.;}void main(){ivec2 q=ivec2(gl_FragCoord.xy);int x=q.x*8,y=q.y*2;o=vec4(c(x,y),c(x+2,y),c(x+4,y),c(x+6,y));}');
  const CB=[-.2126/1.8556,-.7152/1.8556,.9278/1.8556,0], CR=[.7874/1.5748,-.7152/1.5748,-.0722/1.5748,0], yuv=new Uint8Array(W*H*3/2);
  function grab(){ const n=W*H, go=(q,t,off)=>{renderer.setRenderTarget(t); q.render(renderer); renderer.readRenderTargetPixels(t,0,0,t.width,t.height,yuv.subarray(off,off+t.width*t.height*4))};
    go(qY,pY,0); qC.material.uniforms.w.value.fromArray(CB); go(qC,pC,n); qC.material.uniforms.w.value.fromArray(CR); go(qC,pC,n+n/4); renderer.setRenderTarget(null); return yuv }
  const loader=new GLTFLoader(); const loadGLB=async u=>{const g=await loader.loadAsync(u); g.scene.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true; for(const m of [].concat(o.material)){for(const k of ['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap']) if(m[k]) m[k].anisotropy=6}}}); return g};
  // Draw notation exactly once after lens effects, into BOTH the encoder
  // target and the optional monitor. Restoring state keeps subframes independent.
  function overlay(layer,ortho,show){
    const target=renderer.getRenderTarget(),clear=renderer.autoClear;
    try{
      renderer.autoClear=false;
      renderer.setRenderTarget(out);
      renderer.render(layer,ortho);
      if(show){renderer.setRenderTarget(null);renderer.render(layer,ortho)}
    }finally{renderer.setRenderTarget(target);renderer.autoClear=clear}
  }
  return {THREE,renderer,scene,camera,lights,post,render,overlay,grab,times,setDiscs,loadGLB,W,H,canvas:renderer.domElement,jpeg:(q=.95)=>renderer.domElement.toDataURL('image/jpeg',q)};
}
