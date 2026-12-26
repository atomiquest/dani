// Rebuild the interactive player's deterministic 60 Hz rehearsal.
// Node 24+, no packages required. Run from the repository root:
// node tools/bake-pose.cjs
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {registerHooks}=require('node:module');
const {gzipSync}=require('node:zlib');
const source=path.resolve(process.argv[2]||path.join(__dirname,'../film'));
const url=s=>pathToFileURL(path.join(source,s)).href;
const output=path.resolve(__dirname,'../docs/live/pose.bin');
registerHooks({resolve(spec,ctx,next){
  if(spec==='three'||spec.startsWith('three/addons/')){
    return {url:url('lib/'+(spec==='three'?'three.module.js':spec.slice(6))),shortCircuit:true};
  }
  return next(spec,ctx);
}});
// Bone planning only reads the hierarchy, rest transforms and target names.
// No textures are sampled and no WebGL context is needed for this bake.
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
globalThis.ProgressEvent=class {};
const fps=60;
const slots=[0,1,2,4,5,6,8,9,10,12,13,14];
async function bake(){
  const T=await import('three');
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {createGuy}=await import(url('app/guy.js'));
  const {createDirector}=await import(url('app/director.js'));
  const loader=new GLTFLoader();
  const loadGLB=async name=>{
    const f=fs.readFileSync(path.join(source,'assets/film',path.basename(name)));
    return loader.parseAsync(f.buffer.slice(f.byteOffset,f.byteOffset+f.byteLength),'');
  };
  const data=JSON.parse(fs.readFileSync(path.join(source,'data/timeline.json'),'utf8'));
  const moves=structuredClone(data.moves);
  const ctx={THREE:T,data,guyURL:'guy.glb',loadGLB,scene:new T.Scene(),
    renderer:{getDrawingBufferSize:q=>q.set(1080,1920)},
    camera:new T.PerspectiveCamera(30,9/16,.5,700)};
  const guy=ctx.guy=await createGuy(ctx);
  ctx.dir=createDirector(ctx);
  ctx.fps=fps;
  const bones=Object.keys(guy.bones),keys=new Map();
  guy.group.traverse(o=>{
    for(const [name,index] of Object.entries(o.morphTargetDictionary||{}))
      keys.set(name,()=>o.morphTargetInfluences[index]);
  });
  const targets=Array.from(keys.keys());
  const frames=Math.round(data.duration*fps)+1; // inclusive end guard for subframes
  const samples=[],states=[];
  for(let f=0;f<frames;f++){
    const t=f/fps;
    guy.update(t);
    const row=guy.group.position.toArray();
    for(const name of bones){
      const e=guy.bones[name].matrix.elements;
      for(const k of slots)row.push(e[k]);
    }
    for(const get of keys.values())row.push(get());
    const s=guy.state(t);
    row.push(...s.pos.toArray(),...s.head.toArray(),...s.vel.toArray(),s.yaw);
    if(!row.every(Number.isFinite))throw Error('Non-finite pose at frame '+f);
    samples.push(row);
    states.push([s.index,s.grounded,s.contacts,s.haul,s.next]);
  }
  // Delta coding runs along each channel, never across bones. Split low/high
  // byte streams to make gzip efficient. Reconstruction happens once on load.
  const ranges=[],chunks=[];
  for(let j=0;j<samples[0].length;j++){
    const col=samples.map(v=>v[j]);
    const lo=Math.min(...col),hi=Math.max(...col);
    const step=hi-lo<1e-8?0:(hi-lo)/65535;
    ranges.push([lo,step]);
    if(!step)continue;
    const bytes=Buffer.alloc(frames*2);
    let last=0;
    for(let i=0;i<frames;i++){
      const n=Math.round((col[i]-lo)/step);
      const delta=n-last;
      bytes[i]=delta&255;
      bytes[frames+i]=(delta>>>8)&255;
      last=n;
    }
    chunks.push(bytes);
  }
  const header=Buffer.from(JSON.stringify({fps,frames,bones,targets,moves,ranges,states},
    (k,v)=>typeof v==='number'&&Math.abs(v)>1e-4&&!Number.isInteger(v)?+v.toPrecision(10):v));
  const signature=Buffer.from('TGP1____');
  signature.writeUInt32LE(header.length,4);
  const raw=Buffer.concat([signature,header,...chunks]);
  const packed=gzipSync(raw,{level:9});
  console.log({frames,bones:bones.length,targets:targets.length,header:header.length,raw:raw.length,bytes:packed.length});
  fs.writeFileSync(output,packed);
  return {T,guy,raw,frames};
}
if(require.main===module)bake().catch(error=>{console.error(error);process.exitCode=1});
module.exports=bake;
