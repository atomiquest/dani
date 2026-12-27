import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createPerformer} from './pose.js';
import {createStage} from './stage.js?v=19';
import {createWires} from './wires.js';
import {createCamera} from './camera.js?v=19';
import {makeTab} from './tab.js';

async function assets(progress){
  const files=['models/guy.glb.gz','pose.bin','notes.json',...['neck','body','pickups','guard','bridge','headstock'].map(name=>'models/'+name+'.glb')];
  const loader=new GLTFLoader();
  let complete=0;
  const data=await Promise.all(files.map(async file=>{
    const response=await fetch(new URL(file,import.meta.url));
    if(!response.ok)throw Error('Missing '+file);
    let bytes=await response.arrayBuffer();
    const prefix=new Uint8Array(bytes,0,2);
    // Hosts may have already decoded the gzip content.
    if(prefix[0]===31&&prefix[1]===139){
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes=await new Response(stream).arrayBuffer();
    }
    const asset=file.endsWith('.json')?JSON.parse(new TextDecoder().decode(bytes)):
      file.includes('.glb')?await loader.parseAsync(bytes,''):bytes;
    progress(.08+.77*(++complete/files.length));
    return asset;
  }));
  const [guy,pose,notes,...guitar]=data;
  return {performer:createPerformer(T,guy,pose),notes,guitar:guitar.map(g=>g.scene)};
}

function lights(scene,renderer,performer,guitar){
  // Reflection cards for the chrome and lacquer. The backdrop has its own
  // lighting so these highlights move with the viewer, not with the camera rig.
  const cards=document.createElement('canvas');
  cards.width=512;cards.height=256;
  const c=cards.getContext('2d'),wash=c.createLinearGradient(0,0,0,256);
  for(const [x,col] of [[0,'#574d58'],[.38,'#a68678'],[.5,'#402127'],[.73,'#411018'],[1,'#210e19']])wash.addColorStop(x,col);
  c.fillStyle=wash;c.fillRect(0,0,512,256);
  for(const [x,y,w,h,col] of [[16,68,124,13,'#fff7dd'],[295,37,48,84,'#fff9ee'],[205,88,52,22,'#ffb16e'],[425,80,40,52,'#f7502f'],[168,12,120,23,'#fff3da']]){
    c.fillStyle=col;c.fillRect(x,y,w,h);
  }
  const env=new T.CanvasTexture(cards);
  env.colorSpace=T.SRGBColorSpace;env.mapping=T.EquirectangularReflectionMapping;
  scene.environment=env;scene.environmentIntensity=.68;
  const key=new T.DirectionalLight(0xffeed9,2.1);
  const rim=new T.DirectionalLight(0xff6042,2.65);
  rim.position.set(6,5,-8);
  scene.add(new T.HemisphereLight(0xfff2ee,0x966372,1.14),key,key.target,rim);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  key.castShadow=true;
  key.shadow.mapSize.set(512,512);
  Object.assign(key.shadow.camera,{left:-4.8,right:4.8,bottom:-4.8,top:4.8,near:.1,far:28});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.018;key.shadow.bias=-.0004;
  performer.group.traverse(o=>{if(o.isMesh)o.castShadow=true});
  for(const model of guitar)model.traverse(o=>{if(o.isMesh)o.receiveShadow=true});
  const offset=new T.Vector3(-6,11,7);
  return state=>{
    key.position.copy(state.pos).add(offset);
    key.target.position.copy(state.pos);
  };
}

async function softwareRenderer(surface,scene,camera,wires){
  const {createRaster}=await import('./raster.js');
  const raster=await createRaster(),vp=new T.Matrix4(),frustum=new T.Frustum();
  const ctx=surface.getContext('2d',{alpha:false});
  return (width,height)=>{
    if(surface.width!==width||surface.height!==height){surface.width=width;surface.height=height}
    scene.updateMatrixWorld();
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    raster.begin(width,height,vp,camera.position,scene.background);
    scene.traverseVisible(o=>{
      if(!o.isMesh||(!o.isSkinnedMesh&&o.frustumCulled&&!frustum.intersectsObject(o)))return;
      o.skeleton?.update();
      raster.draw(o);
    });
    ctx.putImageData(new ImageData(raster.finish(),width,height),0,0);
    wires.paint(ctx,vp,camera,raster.depth());
  };
}

export async function getStage(audio,query,progress,wake,fail){
  const view=document.getElementById('viewport'),notation=document.getElementById('notation');
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(34,1,.04,1400);
  scene.background=new T.Color(0x29121a);
  progress(.08);
  const {performer,notes,guitar}=await assets(progress);
  scene.add(performer.group,...guitar);
  let surface=document.createElement('canvas'),renderer=null;
  try{
    const options={antialias:true,alpha:false,powerPreference:'high-performance'};
    const context=surface.getContext('webgl2',options);
    if(context)renderer=new T.WebGLRenderer({canvas:surface,context,...options});
  }catch(e){console.warn('Switching to software rendering',e);surface=document.createElement('canvas')}
  const software=!renderer;
  surface.dataset.renderer=software?'wasm':'webgl2';
  const stage=createStage({scene,software});
  const wires=createWires(scene,software,notes);
  const light=software?null:lights(scene,renderer,performer,guitar);
  const paint=software?await softwareRenderer(surface,scene,camera,wires):null;
  const tab=makeTab(notes);
  notation.replaceChildren(tab.canvas);view.replaceChildren(surface);
  let enabled=false,raf=0,broken=false,previous=-1,previousTab=-1;
  let budget=software?365000:1750000,frames=0,then=0;
  function request(){
    if(!raf&&enabled&&!document.hidden&&!broken)raf=requestAnimationFrame(loop);
  }
  const orbit=createCamera(camera,performer,query,request,wake);
  function render(t){
    if(!enabled)return;
    const w=view.clientWidth,h=view.clientHeight;
    if(!w||!h)return;
    const state=performer.state(t);
    const moving=orbit.frame(t,state,w/h);
    if(t!==previous){
      performer.update(t);wires.update(t,state);
      if(light)light(state);
      previous=t;
    }
    stage.update(t,camera);
    if(!notation.hidden&&Math.round(t*60)!==previousTab){
      tab.update(t);previousTab=Math.round(t*60);
    }
    // Redraw at higher resolution when inspecting a paused frame.
    const pixels=audio.paused&&!moving?(software?950000:2850000):budget;
    const scale=Math.min(window.devicePixelRatio||1,Math.sqrt(pixels/(w*h)));
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    if(software)paint(width,height);
    else{
      if(surface.width!==width||surface.height!==height)renderer.setSize(width,height,false);
      renderer.render(scene,camera);
    }
    if(moving||!audio.paused)request();
  }
  function stop(err){
    if(broken)return;
    console.error('3D playback:',err);broken=true;
    if(enabled)fail();
  }
  function loop(now){
    raf=0;
    if(!enabled||broken||document.hidden)return;
    if(!audio.paused){
      if(!frames)then=now;
      else if(frames===30){
        if(now-then>(software?1800:1100))budget=Math.max(software?194000:565000,budget*.76);
        frames=0;then=now;
      }
      frames++;
    }else frames=0;
    try{render(audio.currentTime)}catch(e){stop(e)}
  }
  surface.addEventListener('webglcontextlost',stop);
  new ResizeObserver(request).observe(view);
  for(const event of ['play','pause','seeking','seeked','loadedmetadata','ended'])audio.addEventListener(event,request);
  document.addEventListener('visibilitychange',()=>{frames=0;request()});
  function enable(value){
    if(value&&broken)throw Error('3D context lost');
    if(value===enabled)return;
    enabled=value;frames=0;
    if(value)request();
    else {cancelAnimationFrame(raf);raf=0}
  }
  progress(1);
  return {enable,render,key:orbit.key,share:orbit.share,restartCamera:orbit.restart};
}
