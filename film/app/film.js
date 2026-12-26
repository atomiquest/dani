import {makeTab} from './tab.js';
import {makeCore,THREE} from './core.js'; import {createGuitar} from './guitar.js';
export async function makeFilm({W=1080,H=1920,only=null,ss=.75,more=1,step=()=>{}}={}){
  const data=await (await fetch('data/timeline.json')).json(), C=await makeCore({W,H,ss}), T={}, tick=async(n,f)=>{const a=performance.now(); try{step(n); const r=await f(); T[n]=Math.round(performance.now()-a); return r}catch(e){console.log('MODULE FAILED',n,String(e.stack||e).slice(0,500)); return null}};
  const ctx={THREE,scene:C.scene,renderer:C.renderer,camera:C.camera,data,core:C}; // slim film versions of the models, and pixel data freed after upload
  ctx.guyURL='assets/guy.glb'; ctx.loadGLB=async u=>{ const g=await C.loadGLB(u.replace('assets/','assets/film/')); g.scene.traverse(o=>{if(o.isMesh) for(const m of [].concat(o.material)) for(const k in m){const t=m[k]; if(t&&t.isTexture&&!t.userData.freed){t.userData.freed=1; t.onUpdate=()=>{const i=t.source.data; t.onUpdate=null; if(i&&i.close) setTimeout(()=>{try{i.close()}catch(e){}},0)}}}}); return g };
  ctx.guy=await tick('guy',async()=>(await import('./guy.js')).createGuy(ctx)); const dir=await tick('director',async()=>(await import('./director.js')).createDirector(ctx)); ctx.dir=dir; ctx.fps=60;
  const guitar=await tick('guitar',()=>createGuitar(ctx)), strings=await tick('strings',async()=>(await import('./strings.js')).create(ctx)), stage=await tick('stage',async()=>(await import('./stage.js')).create(ctx)), fx=await tick('fx',async()=>(await import('./fx.js')).create(ctx));
  if(stage&&stage.group){ const ds=[]; stage.group.traverse(o=>{if(o.name==='stage_discs') ds.push(o)}); for(const o of ds){ if(o.renderOrder===500){o.material.colorWrite=false; o.material.depthWrite=false} else if(o.renderOrder===501){o.layers.set(5); C.setDiscs(o)} else o.visible=false } }
  if(stage&&stage.group) stage.group.traverse(o=>{if(o.name==='stage_dust'&&o.geometry.instanceCount>1000) o.geometry.instanceCount=950});
  if(data.notes && (!ctx.guy || !dir || !strings || !guitar || guitar.missing.length))
    throw new Error('Missing guitar, character or performance. Check the film assets.');
  const tab=data.notes?makeTab(THREE,data.notes,data.duration):null;
  const cam=C.camera, up=new THREE.Vector3(), tmp=new THREE.Vector3();
  function pose(t){ const c=dir.at(t); cam.position.copy(c.pos); cam.up.set(0,1,0); if(Math.abs(tmp.copy(c.target).sub(c.pos).normalize().y)>.995) cam.up.set(0,0,-1); cam.lookAt(c.target); if(c.roll) cam.rotateZ(c.roll); cam.fov=c.fov; cam.near=Math.max(.4,c.focus*.04); cam.far=700; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return c }
  const shotAt=t=>dir.at(t).shot;
  async function draw(t,o={}){
    const c0=pose(t);
    // The fast reversals are much larger on screen in the shoe insert.
    const shutter=(c0.footDetail ? .09 : c0.handDetail ? .11 : .32)/60;
    const s=ctx.guy?ctx.guy.state(t):null, near=Math.max(Math.min((W/1080)*c0.aperture,400),0), a=ctx.guy?ctx.guy.state(t-.5/60).pos.clone():null, b=ctx.guy?ctx.guy.state(t+.5/60).pos.clone():null; let sub=o.sub; if(!sub){ let px=0; if(a){a.project(cam); b.project(cam); px=Math.hypot((a.x-b.x)*W/2,(a.y-b.y)*H/2)} sub=Math.min(9,Math.max(4,Math.round(4.2+px*shutter*60/11.5))) }
    const same=t2=>shotAt(t2)===c0.shot, post={focus:c0.focus,aperture:near,maxBlur:(c0.maxBlur||40)*W/1080,exposure:(c0.exposure||1)*1.18,bloom:c0.bloom??.6,vignette:c0.vignette??.35,grain:o.grain??.011,sharpen:ss<1?.55:.15,seed:Math.round(t*60)%997*1.7};
    sub=Math.round(sub*more); C.render({sub,post,toCanvas:o.show!==false,prep(k,n,u){ const tt=Math.max(0,t+u*shutter); const c=pose(same(tt)?tt:t); ctx.guy&&ctx.guy.update(tt); const p=ctx.guy?ctx.guy.state(tt).pos:c.target; C.lights.focus(p,Math.min(45,Math.max(8,c.focus*Math.tan(c.fov*Math.PI/360)*2.1))); C.lights.update&&C.lights.update(tt,data); strings&&strings.update(tt,cam); fx&&fx.update(tt,cam); stage&&stage.update(tt,cam,{focus:c.focus,aperture:near,maxBlur:post.maxBlur,W,H}); }});
    if(tab){
      pose(t);
      strings.update(t,cam);
      ctx.guy.update(t);
      tab.update(t,cam,strings,s,ctx.guy.bones,c0.footDetail,c0.handDetail);
      C.overlay(tab.scene,tab.camera,o.show!==false);
    }
    return {sub,shot:c0.shot};
  }
  return {C,ctx,dir,guitar,strings,stage,fx,draw,data,T,missing:guitar?guitar.missing:['all']};
}
