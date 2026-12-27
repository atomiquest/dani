// Fixed set in world centimetres. The whole stage shares the guitar camera.
// Stage right carries two stacks. The guitar lies downstage of the drums.
// Every spotlight wash on the set is baked once when the meshes are made.
import * as T from 'three';
import {makeDrums} from './drums.js?v=18';
import {bassRig} from './bass.js';
import {makeMic} from './backline.js?v=17';
import {makeStack,socket} from './combo.js?v=18';
import {makeFloor} from './floor.js?v=18';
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
      const e=(.08+pleat*(.66+.97*beam)+.65*shine+low)*falloff*facing*.82;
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
      if(m.name==='Kit chrome'||m.name==='Kit steel'){
        const band=bell((n.x+.43)/.16)+.68*bell((n.x-.8)/.11);
        base*=.43+.4*up+.15*n.z;
        shine+=112*band*(.68+.32*n.z);
      }
      if(m.name==='Kit brass'){
        const x=A.position.getX(i),z=A.position.getZ(i);
        const sweep=Math.cos(2*Math.atan2(x,z)+1.2+q.y*.38);
        base=.55+.19*sweep+.28*pow(abs(sweep),12);
        shine=10+80*pow(abs(sweep),18)+13*sin(42*hypot(x,z));
      }
      if(m.name.includes('lacquer')){
        base*=.69+.29*K;shine+=75*pow(max(0,n.dot(hr)),18);
      }
      const ao=(A.shade?.getX(i)??1)*(.52+.48*smooth(.0,.58,q.y))*(.84+.16*smooth(0.,8.,q.y));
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
  const Nseg=software?64:112;
  const face=solid('Black medallion',new T.CylinderGeometry(8.65,8.65,.64,Nseg),(x,y,z)=>[11+5*(1-z/9),6,9]);
  face.rotation.x=PI*.5;o.add(face);
  const edgeProfile=[[8.51,.324,0],[8.54,.39,.62],[8.6,.41,.19],[8.66,.35,1],[8.68,.22,.11],[8.68,-.31,0]];
  o.add(patch('Spun metal rim',Nseg,edgeProfile.length-1,(u,v,i,j)=>{
    const [r,z,w]=edgeProfile[j],a=TAU*u;
    const s=w*(42+71*pow(abs(sin(2*a+.44)),14)+114*pow(abs(cos(3*a+.4)),32));
    return [r*cos(a),r*sin(a),z,26+s,12+.66*s,14+.46*s];
  }));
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
  const g=new T.ExtrudeGeometry(path,{depth:.27,bevelSegments:1,bevelSize:.05,bevelThickness:.044});
  const N=160,pixels=new Uint8Array(N*N*4);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const x=2*(i+.5)/N-1,y=2*(j+.5)/N-1,k=4*(i+N*j);
    const spot=bell((x+.005)/.24)*bell((y+.34)/.54);
    const light=bell(x/.68)*bell((y+.13)/.81);
    const edge=smooth(.6,1,hypot(x,y));
    pixels[k]=min(255,184+57*light+38*spot-56*edge);
    pixels[k+1]=5+13*light+69*spot**1.5;
    pixels[k+2]=17+23*light+76*spot;
    pixels[k+3]=255;
  }
  const lamp=new T.DataTexture(pixels,N,N);
  lamp.minFilter=T.LinearFilter;lamp.magFilter=T.LinearFilter;lamp.needsUpdate=true;
  lamp.colorSpace=T.SRGBColorSpace;
  const {uv,position,normal}=g.attributes,lighting=[];
  for(let i=0;i<position.count;i++){
    uv.setXY(i,.5+position.getX(i)/17,.5+position.getY(i)/17);
    const f=normal.getZ(i)>.99?1:normal.getZ(i)>.1?.52+.38*normal.getY(i):.14;
    lighting.push(f,f,f);
  }
  g.setAttribute('color',attr(lighting));
  const mark=new T.Mesh(g,new T.MeshBasicMaterial({map:lamp,vertexColors:true,side:T.DoubleSide,toneMapped:false}));
  mark.name='Scarlet light';mark.position.z=.38;o.add(mark);
  return o;
}
function drums(software){
  const kit=makeDrums(T,software),face=kit.getObjectByName('Resonant head');
  // Keep the print on the actual perforated skin. Everything else in the
  // kit can share one stationary mesh and a single vertex-lit draw call.
  kit.attach(face);
  face.removeFromParent();
  const c=document.createElement('canvas');
  c.width=c.height=software?256:512;
  const g=c.getContext('2d',{alpha:false});
  g.scale(c.width/512,c.height/512);
  const skin=g.createLinearGradient(36,43,437,485);
  for(const [x,color] of [[0,'#2d1516'],[.18,'#100d10'],[.25,'#222128'],[.37,'#100f11'],[.59,'#09080b'],[.9,'#1c0c10'],[1,'#29171a']])
    skin.addColorStop(x,color);
  g.fillStyle=skin;g.fillRect(0,0,512,512);
  const edge=g.createRadialGradient(256,256,186,256,256,256);
  edge.addColorStop(0,'#07040500');edge.addColorStop(.85,'#0000006b');edge.addColorStop(1,'#000');
  g.fillStyle=edge;g.fillRect(0,0,512,512);
  g.strokeStyle='#c89c7969';g.lineWidth=1.6;
  g.beginPath();g.arc(256,256,241,0,TAU);g.stroke();
  g.translate(256,128);g.transform(1,-.05,-.21,1,0,0);
  // Small hand-lettered band initials and a tapered brush stroke.
  g.fillStyle='#ffefd7';
  g.fill(new Path2D('M-100 26V-26H-71Q-56 -26 -56 -10Q-56 2 -65 5L-54 26H-70L-80 8H-85V26Z M-85 -15V-3H-77Q-70 -3 -70 -9Q-70 -15 -77 -15Z M-49 -26H-34V-6H-20V-26H-5V26H-20V5H-34V26H-49Z M49 -7H34Q34 -16 26 -16Q17 -16 17 0Q17 16 26 16Q34 16 34 7H49Q48 27 26 27Q2 27 2 0Q2 -27 26 -27Q49 -27 49 -7Z M56 26V-26H82Q102 -26 102 -8Q102 10 82 10H71V26Z M71 -15V-1H80Q87 -1 87 -8Q87 -15 80 -15Z'),'evenodd');
  g.fillStyle='#d74232';g.fill(new Path2D('M-112 42Q-36 24 113 37Q-15 35 -112 49Z'));
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  face.material=new T.MeshBasicMaterial({map,side:T.DoubleSide,toneMapped:false});
  const group=new T.Group();
  group.add(prop(kit),face);
  return group;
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
  const bass=place(bassRig(software),-225,0,-180,9);
  mark(bass,46,22,110);
  const base=place(riser(),-32,0,-246);
  mark(base,108,60,55);
  // 60.5 cm kick drum, 55.5 cm total deck height, 1.6 m microphone.
  place(drums(software), -32,29.9,-246,0,8);
  place(emblem(software),-34,247,-336,0,14.4);
  const mic=place(prop(makeMic(T)),-62,0,-87,-5,10.4);
  mark(mic,11.6,11.6,3);
  root.add(makeFloor(FL,footprints,cable,software));
  scene.add(root);
  root.updateMatrixWorld(true);
  root.traverse(o=>{o.matrixAutoUpdate=false;});
  return {group:root,update(){}};
}
