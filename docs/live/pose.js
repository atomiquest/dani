// The same 60 Hz choreography as the master, baked by tools/bake-pose.cjs.
// Decode deltas once, then every frame is a direct function of the audio clock.
const slots=[0,1,2,4,5,6,8,9,10,12,13,14];
export function createPerformer(T,glb,uncompressedArrayBuffer){
  const bytes=new Uint8Array(uncompressedArrayBuffer);
  if(new DataView(bytes.buffer).getUint32(0)!==0x54475031)throw Error('Invalid character recording');
  const end=8+new DataView(bytes.buffer).getUint32(4,true);
  const meta=JSON.parse(new TextDecoder().decode(bytes.subarray(8,end)));
  const {fps,frames,targets,moves,ranges,states}=meta;
  const stride=ranges.length, samples=new Float32Array(frames*stride);
  let cursor=end;
  for(let j=0;j<stride;j++){
    const [lo,step]=ranges[j];
    if(!step){
      for(let f=0;f<frames;f++)samples[f*stride+j]=lo;
    }else{
      let q=0;
      for(let f=0;f<frames;f++){
        q=(q+bytes[cursor+f]+(bytes[cursor+frames+f]<<8))&65535;
        samples[f*stride+j]=lo+q*step;
      }
      cursor+=2*frames;
    }
  }
  if(cursor!==bytes.length)throw Error('Incomplete character recording');
  const group=new T.Group(),bones={},channels=[];
  group.name='guy';
  group.scale.setScalar(.1);
  group.add(glb.scene);
  const rig=meta.bones.map(name=>{
    const bone=glb.scene.getObjectByName(name);
    if(!bone)throw Error('Character rig is missing '+name);
    bone.matrixAutoUpdate=false;
    bones[name]=bone;
    return bone;
  });
  const facial=3+12*rig.length,info=facial+targets.length;
  group.traverse(o=>{
    if(!o.isMesh)return;
    o.frustumCulled=false;
    for(const [name,index] of Object.entries(o.morphTargetDictionary||{})){
      const channel=targets.indexOf(name);
      if(channel>=0)channels.push([o.morphTargetInfluences,index,facial+channel]);
    }
  });
  const frame=t=>Math.max(0,Math.min(frames-1,t*fps));
  // Local matrices include stretch and shear. Decompose the upper 3x3 into
  // an orthonormal frame and a triangular stretch. Interpolate the rotation
  // on the unit sphere so fast turns never flatten a limb or a strand of hair.
  const x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3(),r=new T.Matrix4();
  const a=new T.Quaternion(),b=new T.Quaternion();
  const sa=new Float64Array(6),sb=new Float64Array(6);
  function split(i,q,s){
    x.fromArray(samples,i);
    s[0]=x.length(); x.multiplyScalar(1/s[0]);
    y.fromArray(samples,i+3);
    s[1]=x.dot(y); y.addScaledVector(x,-s[1]);
    s[2]=y.length(); y.multiplyScalar(1/s[2]);
    z.crossVectors(x,y);
    q.setFromRotationMatrix(r.makeBasis(x,y,z));
    const u=samples[i+6],v=samples[i+7],w=samples[i+8];
    s[3]=x.x*u+x.y*v+x.z*w;
    s[4]=y.x*u+y.y*v+y.z*w;
    s[5]=z.x*u+z.y*v+z.z*w;
  }
  function update(t){
    const f=frame(t),l=Math.floor(f),p=l*stride,d=l===frames-1?0:stride,u=f-l;
    const at=i=>samples[i]+(samples[i+d]-samples[i])*u;
    group.position.set(at(p),at(p+1),at(p+2));
    let i=p+3;
    for(const bone of rig){
      const e=bone.matrix.elements;
      if(u<1e-8){
        for(let k=0;k<12;k++)e[slots[k]]=samples[i+k];
      }else{
        split(i,a,sa);split(i+d,b,sb);
        const m=r.makeRotationFromQuaternion(a.slerp(b,u)).elements;
        for(let k=0;k<6;k++)sa[k]+=(sb[k]-sa[k])*u;
        for(let k=0;k<3;k++){
          e[k]=m[k]*sa[0];
          e[k+4]=m[k]*sa[1]+m[k+4]*sa[2];
          e[k+8]=m[k]*sa[3]+m[k+4]*sa[4]+m[k+8]*sa[5];
          e[k+12]=at(i+9+k);
        }
      }
      bone.matrixWorldNeedsUpdate=true;
      i+=12;
    }
    for(const [out,k,j] of channels)out[k]=at(p+j);
    group.updateMatrixWorld(true);
  }
  const mix=(a,b,u)=>a+(b-a)*u;
  function contact(a,b,u){
    if(!a||!b||a.s!==b.s||a.hand!==b.hand||a.support!==b.support||a.side!==b.side){
      const v=u<.5?a:b;
      return v?{...v}:null;
    }
    const p={...a,x:mix(a.x,b.x,u),y:mix(a.y,b.y,u),z:mix(a.z,b.z,u)};
    if(a.w!=null&&b.w!=null)p.w=mix(a.w,b.w,u);
    return p;
  }
  function state(t){
    const f=frame(t),l=Math.floor(f),h=Math.min(l+1,frames-1),u=f-l;
    const left=states[l],right=states[h],s=u<.5?left:right;
    const i=l*stride+info,j=h*stride+info;
    const vec=k=>new T.Vector3().fromArray(samples,i+k).lerp(new T.Vector3().fromArray(samples,j+k),u);
    let index=s[0];
    while(index>0&&t<moves[index].t0)index--;
    while(index+1<moves.length&&t>=moves[index+1].t0)index++;
    const move=moves[index];
    const y0=samples[i+9],dy=samples[j+9]-y0;
    const contacts=s[2].map((c,k)=>contact(left[2][k],right[2][k],u));
    return {pos:vec(0),head:vec(3),vel:vec(6),
      yaw:y0+Math.atan2(Math.sin(dy),Math.cos(dy))*u,
      grounded:s[1],type:move.type,move,index,
      u:Math.max(0,Math.min(1,(t-move.t0)/Math.max(1e-6,move.t1-move.t0))),
      contacts,haul:contact(left[3],right[3],u),next:s[4]?{...s[4]}:null};
  }
  update(0);
  return {group,bones,update,state};
}
