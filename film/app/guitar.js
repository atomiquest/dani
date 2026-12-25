// Assembles the Blender-made guitar parts and gives them their final film materials.
export async function createGuitar(ctx){
  const {THREE,scene,loadGLB}=ctx, group=new THREE.Group(), parts={}, missing=[]; scene.add(group);
  for(const n of ['body','guard','pickups','bridge','neck','headstock']){ try{ const g=await loadGLB(`assets/${n}.glb`); g.scene.name=n; group.add(g.scene); parts[n]=g.scene }catch(e){ missing.push(n) } }
  const tl=new THREE.TextureLoader(); const tex=async(u,srgb)=>{const t=await tl.loadAsync(u); t.flipY=false; t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=6; return t};
  const mats=new Map(); group.traverse(o=>{if(o.isMesh) for(const m of [].concat(o.material)) mats.set(m.name,m)});
  const bf=mats.get('mat_body_front'); if(bf){ try{ bf.clearcoatMap=await tex('assets/tex/body_front_coat.png'); bf.clearcoat=1; bf.needsUpdate=true }catch(e){ missing.push('coat map') } }
  return {group,parts,mats,missing};
}
