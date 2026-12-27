// Fixed set in world centimetres. The whole stage shares the guitar camera.
// Stage right carries two stacks. The guitar lies downstage of the drums.
// Every spotlight wash on the set is baked once when the meshes are made.
import * as T from 'three';
import {makeDrums} from './drums.js';
import {makeMic} from './backline.js?v=17';
import {makeStack,socket} from './combo.js?v=17';
import {makeFloor} from './floor.js?v=17';
import {plugIn} from './lead.js?v=17';
const {sin,cos,sqrt,pow,exp,abs,max,min,PI,hypot}=Math;
const rad=PI/180,FL=-4.405,TAU=2*PI;
const clamp=x=>max(0,min(1,x));
const smooth=(a,b,t)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u)};
const bell=x=>exp(-x*x);
const material=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true,toneMapped:false,fog:false});
// Vertex colors replace the film's multiple offscreen lighting passes.
// Reserve a small shoulder for bright metal, keeping the dark grille detail.
const display=Float32Array.from({length:512},(_,i)=>{
  const v=i<198?i:198+57*(1-exp((198-i)/57));
  return new T.Color(v/255,0,0).convertSRGBToLinear().r;
});
const attr=(a,n=3)=>new T.Float32BufferAttribute(a,n);
function stageMesh(name,positions,rgb,index){
  const g=new T.BufferGeometry();
  g.setAttribute('position',attr(positions));
  for(let i=0;i<rgb.length;i++)rgb[i]=display[min(511,max(0,Math.round(rgb[i])))];
  g.setAttribute('color',attr(rgb));g.setIndex(index);
  const obj=new T.Mesh(g,material);obj.name=name;
  return obj;
}
function patch(name,cols,rows,point){
  const p=[],col=[],ix=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const [x,y,z,r,g,b]=point(i/cols,j/rows,i,j);
    p.push(x,y,z);col.push(r,g,b);
    const k=j*(cols+1)+i;
    if(i>0&&j>0)ix.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);
  }
  return stageMesh(name,p,col,ix);
}
// The back drape is broad and nearly straight behind the band. Its returns
// stay on the side walls so the room is closed even when orbiting backwards.

function pleats(a,v){
  const u=82*a+.51*sin(19*a)+.20*sin(33*a+v*5)+.28*sin(45*a-v*4);
  const phase=u*2+.72*sin(41*a+v*.4);
  return [u,phase];
}
function silkMap(software){
  const W=software?3072:4096,H=software?72:120,rgba=new Uint8Array(W*H*4);
  for(let i=0;i<W;i++){
    const a=TAU*((i+.5)/W-.5),facing=.06+.94*smooth(-.52,.62,cos(a));
    const key=25*a+1.12*sin(7*a+.5);
    for(let j=0;j<H;j++){
      const v=(j+.5)/H,h=v*470,[u,p]=pleats(a,v);
      const n=.5+.5*cos(u-.58+.42*sin(p+.7));
      const fine=.5+.5*cos(p+.52*sin(3*u)+.07*sin(62*a-v*5));
      const light=.5+.5*cos(key+.72*v+1.6*v*sin(19*a));
      const satin=.5+.5*cos(3*u+.77*sin(1.7*p)+.49*sin(48*a));
      const beam=(.36+.92*light**1.5)*(.5+.5*bell((h-39)/184));
      const pleat=(.25+.75*n)*(.43+.48*fine+.19*satin*satin);
      const shine=(.12+.92*light)*fine**8*(.21+.64*n);
      const low=1.23*bell((h-63)/116)*light**2*(.64+.54*n);
      const falloff=(.4+.6*smooth(-1,13,h))*(1-smooth(242,465,h));
      const e=(.08+pleat*(.66+.97*beam)+.65*shine+low)*falloff*facing;
      const r=4*(j*W+i);
      rgba[r]=min(255,15+235*e);
      rgba[r+1]=min(251,6+85*e+51*e*e);
      rgba[r+2]=min(219,10+19*e+35*e*e);
      rgba[r+3]=255;
    }
  }
  const map=new T.DataTexture(rgba,W,H);
  map.wrapS=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  return map;
}
function satin(software){
  const p=[],uv=[],ix=[],N=software?520:984,M=software?4:8;
  for(let j=0;j<=M+1;j++)for(let i=0;i<=N;i++){
    const v=j/M,a=TAU*(i/N-.5),[u,phase]=pleats(a,v);
    const pleat=3.12*cos(u)+1.08*sin(phase)+.39*sin(4*u+1.2*sin(27*a));
    const depth=cos(a)>0?365:520;
    const wall=1/((sin(a)/505)**6+(cos(a)/depth)**6)**(1/6);
    const r=j>M?0:wall+pleat*(1+.55*exp(-v*15))+.38*sin(26*a+v*6);
    p.push(-r*sin(a),FL+470*v-.55,-r*cos(a));uv.push(i/N,min(v,1));
    const k=j*(N+1)+i;
    if(i&&j){ix.push(k-N-2,k-1,k-N-1);if(j<=M)ix.push(k-1,k,k-N-1)}
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',attr(p));g.setAttribute('uv',attr(uv,2));g.setIndex(ix);
  const o=new T.Mesh(g,new T.MeshBasicMaterial({map:silkMap(software),side:T.DoubleSide,toneMapped:false,fog:false}));
  o.name='Uplit gold drapery';return o;
}
function prop(src){
  src.updateMatrixWorld(true);
  const pos=[],rgb=[],idx=[],q=new T.Vector3(),n=new T.Vector3(),mt=new T.Matrix3();
  const key=new T.Vector3(-.57,.79,.43).normalize(),k2=new T.Vector3(.82,.36,-.45).normalize();
  const hv=new T.Vector3(-.37,.55,.75).normalize(),hr=new T.Vector3(.82,.19,.53).normalize();
  src.traverse(o=>{
    if(!o.isMesh)return;
    const g=o.geometry;if(!g.attributes.normal)g.computeVertexNormals();
    const A=g.attributes,off=pos.length/3,m=o.material,c=m.color.clone().convertLinearToSRGB();
    mt.getNormalMatrix(o.matrixWorld);
    for(let i=0;i<A.position.count;i++){
      q.fromBufferAttribute(A.position,i).applyMatrix4(o.matrixWorld);
      n.fromBufferAttribute(A.normal,i).applyNormalMatrix(mt);
      pos.push(q.x,q.y,q.z);
      const K=max(0,n.dot(key)),F=max(0,n.dot(k2)),up=.5+.5*n.y;
      const met=m.metalness??0, rough=m.roughness??1;
      let base=.22+.61*K+.34*up+.25*F+.16*n.z;
      const spec=(.16+.84*met)*(1-.68*rough)*(pow(max(0,n.dot(hv)),16+35*met)+.62*pow(max(0,n.dot(hr)),12));
      const rim=met*(.17+.98*F)*(.32+.68*abs(n.y));
      let shine=spec*263+rim*113;
      if(m.name==='Kit brass'){
        const x=A.position.getX(i),z=A.position.getZ(i);
        const sweep=Math.cos(2*Math.atan2(x,z)+1.2+q.y*.38);
        base=.55+.19*sweep+.28*pow(abs(sweep),12);
        shine=10+80*pow(abs(sweep),18)+13*sin(42*hypot(x,z));
      }
      if(m.name.includes('lacquer')){
        base*=.69+.29*K;shine+=75*pow(max(0,n.dot(hr)),18);
      }
      const ao=(.52+.48*smooth(.0,.58,q.y))*(.84+.16*smooth(0.,8.,q.y));
      rgb.push(ao*(c.r*265*(base+.23*F)+shine+5),ao*(c.g*246*base+shine*.87+1),ao*(c.b*238*(base-.08)+shine*.67+4+5*(1-up)));
    }
    for(let i=0;i<(g.index?.count??A.position.count);i++)idx.push(off+(g.index?g.index.getX(i):i));
  });
  return stageMesh(src.name,pos,rgb,idx);
}
function solid(name,g,c){
  const p=g.attributes.position,arr=[],ix=[];
  for(let j=0;j<p.count;j++)arr.push(...(typeof c==='function'?c(p.getX(j),p.getY(j),p.getZ(j)):c));
  for(let j=0;j<(g.index?.count??p.count);j++)ix.push(g.index?g.index.getX(j):j);
  return stageMesh(name,Array.from(p.array),arr,ix);
}
function emblem(software){
  const o=new T.Group();o.name='Red eight-point marquee';
  const face=solid('Black medallion',new T.CylinderGeometry(8.65,8.65,.64,software?24:80),(x,y,z)=>[10+6*(1-z/9),5,7]);
  face.rotation.x=PI*.5;o.add(face);
  // One continuous backlit extrusion, free of coplanar crossing faces.
  const path=new T.Shape();
  for(let i=0;i<8;i++){
    const a=PI*i/4, turn=(x,y)=>[cos(a)*x-sin(a)*y,sin(a)*x+cos(a)*y];
    const h=1.49,L=sqrt(8.28**2-h*h);
    if(i===0)path.moveTo(...turn(L,-h));else path.lineTo(...turn(L,-h));
    path.lineTo(...turn(L,h));path.lineTo(...turn(h/Math.tan(PI/8),h));
  }
  path.closePath();
  // Light from the floor blooms up the centre of all eight arms. One
  // continuous face avoids seams through the middle as the camera moves.
  const g=software?new T.ShapeGeometry(path):new T.ExtrudeGeometry(path,{depth:.23,bevelSegments:1,bevelSize:.034,bevelThickness:.045});
  const N=160,pixels=new Uint8Array(N*N*4);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const x=2*(i+.5)/N-1,y=2*(j+.5)/N-1,k=4*(i+N*j);
    const spot=bell((x+.005)/.24)*bell((y+.34)/.54);
    const light=bell(x/.68)*bell((y+.13)/.81);
    const edge=smooth(.6,1,hypot(x,y));
    pixels[k]=min(255,215+65*light+53*spot-47*edge);
    pixels[k+1]=6+21*light+153*spot**1.5;
    pixels[k+2]=13+27*light+168*spot;
    pixels[k+3]=255;
  }
  const lamp=new T.DataTexture(pixels,N,N);
  lamp.minFilter=T.LinearFilter;lamp.magFilter=T.LinearFilter;lamp.needsUpdate=true;
  lamp.colorSpace=T.SRGBColorSpace;
  const {uv,position}=g.attributes;
  for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i)/17,.5+position.getY(i)/17);
  const mark=new T.Mesh(g,new T.MeshBasicMaterial({map:lamp,side:T.DoubleSide,toneMapped:false}));
  mark.name='Scarlet light';mark.position.z=software?.57:.34;o.add(mark);
  return o;
}
// A black touring riser with a matte skirt below the kit's own deck.
function riser(){
  const skirt=new T.Group();
  const panel=solid('Pleated black skirting',new T.BoxGeometry(215.8,29.9,119.7),(x,y,z)=>[10+max(0,y)*.35,7,12+max(0,y)*.17]);
  panel.position.y=14.95;skirt.add(panel);
  const folds=patch('Riser apron',140,4,(u,v)=>{
    const x=215.6*(u-.5),wave=sin(41*u+.6*v)+.45*sin(124*u-.24*v);
    const stripe=3*wave+1.3*sin(86*u+v);
    return [x,55.15*v,60.44+.22*wave,8+stripe+6*v,6+stripe+6*v,10+stripe+7*v];
  });
  skirt.add(folds);
  return skirt;
}
// One lower bass cabinet at stage left, as in the reference.
function bassRig(){
  const group=new T.Group();
  const box=(name,c,x,y,z,w,h,d)=>{
    const m=solid(name,new T.BoxGeometry(w,h,d),c);m.position.set(x,y,z);group.add(m);
  };
  const black=[13,10,15],hardware=[65,46,43],chrome=[202,166,121];
  box('Road cabinet',black,0,50,0,92,98,44);
  box('Bass cloth',[21,15,19],0,50,22.1,88,94,.32);
  for(const s of [-1,1]){
    box('Piping',hardware,s*44,50,22.45,.42,94,.28);
    box('Piping',hardware,0,50+s*47,22.45,88,.42,.28);
    box('Feet',black,s*37,.5,0,9,1,39);
    for(const h of [2,98])box('Corner guard',hardware,s*44,h,22,4,2.4,1.8);
  }
  box('Bass head',[19,13,16],0,104.5,0,91,11,40);
  box('Knob panel',[56,40,36],0,104.8,20.2,86,5,.36);
  box('Badge',chrome,-34,104.8,20.7,12,1.9,.4);
  for(let i=0;i<11;i++){
    const knob=solid('Knob',new T.CylinderGeometry(1.4,1.4,1.7,10),i===10?[255,67,22]:chrome);
    knob.rotation.x=PI*.5;knob.position.set(-20+i*5.7,104.8,21);group.add(knob);
  }
  return group;
}
export function createStage({scene,software=false}){
  const root=new T.Group();root.name='Concert stage';
  const footprints=[];
  function place(obj,x,y,z,yaw=0,scale=1){
    obj.rotation.y=rad*yaw;
    obj.position.set(x,FL+y,z);obj.scale.setScalar(scale);root.add(obj);
    return obj;
  }
  function mark(o,w,d,h){
    footprints.push({x:o.position.x,z:o.position.z,a:o.rotation.y,w,d,h});
  }
  root.add(satin(software));
  // All measurements are cm. The 25.5-inch scale and the tiny performer
  // are the original ones. Only the rest of the set changes scale.
  const amp=place(makeStack(software),158,0,-190,-8);
  const second=place(amp.clone(),237.22,0,-178.87,-8);
  for(const cab of [amp,second])mark(cab,38,18,170);
  const cable=plugIn(root,amp,socket,FL,software);
  const bass=place(bassRig(),-225,0,-180,9);
  mark(bass,46,22,110);
  const base=place(riser(),-32,0,-246);
  mark(base,108,60,55);
  // 60.5 cm kick drum, 55.5 cm total deck height, 1.6 m microphone.
  place(prop(makeDrums(T)), -32,29.9,-246,0,8);
  place(emblem(software),-34,231,-336,0,11.65);
  const mic=place(prop(makeMic(T)),-62,0,-87,-5,10.4);
  mark(mic,11.6,11.6,3);
  root.add(makeFloor(FL,footprints,cable,software));
  scene.add(root);
  root.updateMatrixWorld(true);
  root.traverse(o=>{o.matrixAutoUpdate=false;});
  return {group:root,update(){}};
}
