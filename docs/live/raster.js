// Client-side fallback for WebGL2-disabled browsers. This keeps the same scene,
// camera, skeleton and clip clock. Static mesh inputs live in Wasm memory once.
export async function createRaster(){
  const response=await fetch(new URL('./raster.wasm',import.meta.url));
  if(!response.ok)throw Error('Missing 3D software renderer');
  const {instance}=await WebAssembly.instantiate(await response.arrayBuffer());
  const wasm=instance.exports, mem=wasm.memory;
  let cursor=Number(wasm.__heap_base.value),width,height,pixels,z,linear,capacity=0;
  let temp=0,limit=0;
  function alloc(size){
    const address=cursor;cursor+=Math.ceil(size/16)*16;
    if(cursor>mem.buffer.byteLength)mem.grow(Math.max(32,Math.ceil((cursor-mem.buffer.byteLength)/65536)));
    return address;
  }
  const floats=(ptr,n)=>new Float32Array(mem.buffer,ptr,n);
  const vp=alloc(80),param=alloc(256),bones=alloc(256*64),influence=alloc(256);
  const geos=new WeakMap(),textures=new WeakMap();
  // The GLBs encode metalness and roughness in a second texture. Approximate
  // the hardware separately to avoid sampling an extra map per fragment.
  const metalParts=/nickel|chrome|screw|pole|metal|fret|saddle|jack|plate|bridge_|steel|tuner|string|zip/;
  const gamma=x=>x<=.0031308?Math.max(0,12.92*x):1.055*Math.pow(x,1/2.4)-.055;
  const byte=x=>Math.round(255*Math.min(1,gamma(x)));
  const encode=c=>c?0xff000000|byte(c.r)|byte(c.g)<<8|byte(c.b)<<16:0;
  function begin(w,h,viewProjection,cameraPosition,clearColor){
    width=w;height=h;
    if(w*h>capacity){
      capacity=Math.max(512*512,Math.ceil(w*h/65536)*65536);
      pixels=alloc(capacity*4);z=alloc(capacity*4);linear=alloc(capacity*4);
    }
    const p=floats(vp,20);
    p.set(viewProjection.elements);
    p[16]=cameraPosition.x;p[17]=cameraPosition.y;p[18]=cameraPosition.z;
    wasm.begin(w,h,pixels,z,vp,encode(clearColor));
  }
  // Diffuse samples are already sRGB. Linear albedo factors and vertex
  // colors are converted once when a mesh enters the renderer.
  function texture(map){
    const image=map?.image;
    if(!image?.width||!image.height)return null;
    const known=textures.get(image);if(known)return known;
    const w=image.width,h=image.height;
    const ptr=alloc(w*h*4);
    let bytes;
    if(image.data&&image.data.length===w*h*4)bytes=image.data;
    else{
      const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(w,h):document.createElement('canvas');
      canvas.width=w;canvas.height=h;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(image,0,0);
      bytes=ctx.getImageData(0,0,w,h).data;
      canvas.width=canvas.height=1;
    }
    new Uint8Array(mem.buffer,ptr,w*h*4).set(bytes);
    const info={ptr,w,h};textures.set(image,info);return info;
  }
  function geometry(g,channel){
    const a=g.attributes,v=a.position,n=a.normal,uv=(channel&&a['uv'+channel])||a.uv,c=a.color,N=v.count;
    const joints=a.skinIndex,weights=a.skinWeight;
    const p=alloc(44*N),dst=floats(p,N*11);
    for(let i=0,d=0;i<N;i++,d+=11){
      dst[d]=v.getX(i);dst[d+1]=v.getY(i);dst[d+2]=v.getZ(i);
      if(n){dst[d+3]=n.getX(i);dst[d+4]=n.getY(i);dst[d+5]=n.getZ(i);}
      else dst[d+4]=1;
      dst[d+6]=c?gamma(c.getX(i)):1;dst[d+7]=c?gamma(c.getY(i)):1;dst[d+8]=c?gamma(c.getZ(i)):1;
      if(uv){dst[d+9]=uv.getX(i);dst[d+10]=uv.getY(i);}
    }
    const count=g.index?.count??N,ix=alloc(4*count),ids=new Uint32Array(mem.buffer,ix,count);
    if(g.index)ids.set(g.index.array);
    else for(let i=0;i<N;i++)ids[i]=i;
    let s=0,m=0;
    if(joints&&weights){
      s=alloc(32*N);const skin=floats(s,N*8);
      for(let i=0,j=0;i<N;i++,j+=8){
        skin[j]=joints.getX(i);skin[j+1]=joints.getY(i);skin[j+2]=joints.getZ(i);skin[j+3]=joints.getW(i);
        skin[j+4]=weights.getX(i);skin[j+5]=weights.getY(i);skin[j+6]=weights.getZ(i);skin[j+7]=weights.getW(i);
      }
    }
    const morph=g.morphAttributes??{},poses=morph.position??[],nm=Math.min(64,poses.length);
    if(nm){
      m=alloc(nm*24*N);const delta=floats(m,nm*N*6);
      for(let k=0;k<nm;k++){
        const point=poses[k],normal=morph.normal?.[k];
        for(let i=0,d=6*N*k;i<N;i++,d+=6){
          delta[d]=point.getX(i);delta[d+1]=point.getY(i);delta[d+2]=point.getZ(i);
          if(normal){delta[d+3]=normal.getX(i);delta[d+4]=normal.getY(i);delta[d+5]=normal.getZ(i);}
          if(!g.morphTargetsRelative){
            delta[d]-=v.getX(i);delta[d+1]-=v.getY(i);delta[d+2]-=v.getZ(i);
            if(normal&&n){delta[d+3]-=n.getX(i);delta[d+4]-=n.getY(i);delta[d+5]-=n.getZ(i);}
          }
        }
      }
    }
    if(N>limit){limit=2**Math.ceil(Math.log2(N));temp=alloc(60*limit);}
    const info={p,N,count,ix,s,m,nm};geos.set(g,info);return info;
  }
  function draw(object,material=object.material){
    if(!material||material.visible===false||material.opacity===0||!(object.geometry?.attributes.position?.count))return;
    const geo=object.geometry,map=material.map,c=material.color;
    const {p,N,count,ix,s,m,nm}=geos.get(geo)||geometry(geo,map?.channel);
    const tex=texture(map);
    const v=floats(param,64);
    v.set(object.matrixWorld.elements,0);
    let skin=0,nj=0;
    if(s&&object.skeleton&&object.skeleton.bones.length<=256){
      skin=s;
      v.set(object.bindMatrix.elements,16);v.set(object.bindMatrixInverse.elements,32);
      nj=object.skeleton.bones.length;
      floats(bones,4096).set(object.skeleton.boneMatrices.subarray(0,nj*16));
    }
    if(nm)floats(influence,64).set(object.morphTargetInfluences);
    v[48]=gamma(c?.r??1);v[49]=gamma(c?.g??1);v[50]=gamma(c?.b??1);
    v[51]=material.side??0;v[52]=map?.wrapS===1000;v[53]=map?.wrapT===1000;v[54]=!!map?.flipY;
    v[55]=!!material.isMeshBasicMaterial;v[56]=material.metalnessMap?+metalParts.test(material.name):material.metalness??0;
    v[57]=material.roughnessMap?(v[56] ? .62 : .17):1-(material.roughness??.8);v[58]=material.clearcoat??0;
    const start=geo.drawRange?.start||0,len=Math.min(count-start,geo.drawRange?.count??Infinity);
    wasm.draw(p,N,ix+4*start,len,temp,param,skin,bones,nj,m,nm,influence,tex?.ptr??0,tex?.w??0,tex?.h??0);
  }
  function finish(){return new Uint8ClampedArray(mem.buffer,pixels,width*height*4);}
  function depth(){wasm.linearDepth(linear);return floats(linear,width*height);}
  return {begin,draw,finish,depth};
}
