// Fixed set in world centimetres. The whole stage shares the guitar camera.
// The kit is on the headstock side. One arc of fabric runs behind the wings.
// Every spotlight wash on the set is baked once when the meshes are made.
import * as T from 'three';
import {makeDrums} from './drums.js';
import {makeStack,makeMic} from './backline.js';
const {sin,cos,sqrt,pow,exp,abs,max,min,PI,hypot}=Math;
const rad=PI/180,FL=-46.5,CX=35,BEARING=-53.5,DRUM=134,CL=166;
const clamp=x=>max(0,min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,t)=>{const u=clamp((t-a)/(b-a));return u*u*(3-2*u)};
const bell=x=>exp(-x*x);
const material=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true});
const attr=(a,n=3)=>new T.Float32BufferAttribute(a,n);
function stageMesh(name,positions,rgb,index){
  const g=new T.BufferGeometry();
  g.setAttribute('position',attr(positions));
  // Store light in the linear buffer of the same HDR pipeline as the guitar.
  const response=x=>{const c=max(.002,x/255);return c**2.25*(.72+1.37*c*c)};
  g.setAttribute('color',attr(rgb.map(response)));
  g.setIndex(index);
  const obj=new T.Mesh(g,material);obj.name=name;obj.userData.print=rgb;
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
function hang(root,obj,degrees,r,y,side=0,yaw=0){
  const a=degrees*rad;
  obj.position.set(CX-r*sin(a)+side*cos(a),y,-r*cos(a)-side*sin(a));
  obj.rotation.y=a+yaw*rad;root.add(obj);return obj;
}
function satin(section){
  const a0=-180+section*15;
  return patch('Pleated silk '+section,136,28,(u,v)=>{
    const a=rad*(a0+15*u),h=125*v,l=a*CL;
    const wave=60*a+.42*sin(16*a)+.14*sin(23*a+v*6)+.06*sin(70*a+5*v)+.14*sin(7*a-v*4);
    const phase=2*wave+.39*sin(43*a)+.34*sin(69*a+v*7);
    const pleat=1.38*cos(wave)+.68*sin(phase)+.27*sin(4*wave+1.2*sin(27*a))+ .075*sin(9*wave);
    const r=CL+pleat*(1+.58*exp(-v*15))+.38*sin(26*a+v*6);
    // Warm footlights against bronze silk, fine specular folds over the
    // broader pleats, falloff between the pools of light.
    const facing=.50+.5*cos(wave-.86+.47*sin(11*a+.6*v));
    const fine=.5+.5*cos(phase-.7*cos(4*wave));
    const key=.5+.5*sin(29*a+1.2*sin(5*a)+.00085*h*h);
    const k=pow(key,2.1)*.84+.16;
    const V= .35+.65*bell((h-24)/42);
    const light= (.15+.87*facing**1.05)*(.45+.55*fine)*(.65+.57*k)*V;
    const glint=pow(fine,6)*(.35+facing)*(.3+k)*(.31+.69*V);
    const flame=bell((h-10)/29)*k**1.5*(.28+facing*.66+fine*.36);
    const shade=1-.36*bell((a-BEARING*rad)*16)*bell((h-25)/13);
    const crimp=.5+.5*cos(waypoint(wave,v));
    const thread=.34+.66*pow(crimp,2);
    const e=(light*(.69+.45*thread)+.45*glint+.83*flame+.18*thread*facing)*shade*(.50+.50*smooth(-.4,6,h));
    function waypoint(w,v){return 3*w+1.5*sin(18*a+v*5)+.1*sin(6*w)}
    return [CX-r*sin(a),FL+h,-r*cos(a),min(336,24+236*e),min(298,6+141*e+27*e*e),min(240,5+45*e+35*e*e)];
  });
}
function prop(src,scale=1){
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
      pos.push(q.x*scale,q.y*scale,q.z*scale);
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
function emblem(){
  const o=new T.Group();o.name='Red eight-point marquee';
  const face=solid('Black medallion',new T.CylinderGeometry(8.65,8.65,.64,80),(x,y,z)=>[10+6*(1-z/9),5,7]);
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
  const g=new T.ExtrudeGeometry(path,{depth:.23,bevelSegments:1,bevelSize:.034,bevelThickness:.045});
  const star=solid('Scarlet light',g,(x,y,z)=>{
    const w=bell((x+.4)/5)*bell((y+.9)/5);
    return z<.2?[142,6,9]:[205+125*w,5+48*w,13+48*w];
  });
  star.position.z=.34;o.add(star);
  const core=solid('Marquee centre',new T.CircleGeometry(2.12,56), (x,y)=>[255,61-4*(x*x+y*y),72-3*(x*x+y*y)]);
  core.position.z=.704;o.add(core);
  for(let k=0;k<8;k++){
    const glow=patch('Marquee glow '+k,12,24,(u,v)=>{
      const x=(u-.5)*2.96,y=1.46+v*6.67;
      const w=bell(x/3.5)*bell((y-.8)/4.25);
      return [x,y,.70,202+125*w,4+57*w,15+58*w];
    });
    glow.rotation.z=k*PI/4;o.add(glow);
  }
  return o;
}
function deck(footprints){
  const g=new T.Group();g.name='Lower stage';
  for(let j=0;j<12;j++)g.add(patch('Rosewood floor '+j,94,83,(u,v)=>{
    const a=(j+u)*PI/6,r=v<.25?320*v:80+(v-.25)*124;
    const px=-r*sin(a),pz=-r*cos(a);
    const spec=(.5+.5*cos(29*a+sin(7*a)))**3*(.5+.5*sin(64*a+sin(9*a)));
    const glow=v**2.4*spec, lamp=(.5+.5*sin(66*a+1.4*sin(27*a)))**3*smooth(38,148,r);
    let shade=1;
    for(const f of footprints){
      if(r>f.r+f.d+12)continue;
      const dx=abs(px*f.c-pz*f.s-f.offset),dz=px*f.s+pz*f.c+f.r;
      const d=hypot(max(0,dx-f.w),max(0,abs(dz)-f.d));
      if(d<9)shade*=1-.76*bell(d/3.1);
      const streak=(1-smooth(f.w-1,f.w+2,dx))*(1-smooth(.6,33,dz-f.d));
      if(dz>0)shade*=1-.52*streak;
    }
    const edge=1-.72*smooth(157,167,r);
    const L=shade*edge,reflect=.83+.17*lamp;
    return [CX+px,FL,pz,L*(130+103*v+73*glow)*reflect,L*(12+19*v+167*glow+24*lamp*v),L*(49+49*v+35*glow)*reflect];
  }));
  return g;
}
const HULL=[[-14.7,0],[-13.5,-7.4],[-12,-11.9],[-9.3,-14.7],[-5,-16],[1,-15.3],[4.2,-14.1],[9.4,-11.7],[13.8,-11.6],[20,-13.6],[24.6,-12.8],[25.6,-11.2],[21,-7],[19.4,-3],[65,-2.3],[69.5,-4.6],[80.5,-5.5],[83.3,-3.5],[82,1.2],[74.6,3.4],[69.1,4.5],[65,2.3],[19.4,3],[21,5.5],[26,8],[31.9,9.5],[32.4,10.5],[29.4,13.1],[24.6,13.8],[9.2,11.7],[1.2,14.8],[-4.5,15.6],[-9,14],[-12.2,9.5]].map(([x,y])=>[x,-y]);
// Bake a soft shadow from the guitar footprint. Planar coordinates in cm.
// The neck sits higher than the body, so its shadow spreads farther.
export function shadowMap(){
  const w=768,h=384,dat=new Uint8Array(w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const x=(i+.5)/6-30,z=(j+.5)/6-32;
    const neck=smooth(21,32,x), px=x-.38*neck, pz=z+.32+1.5*neck;
    let d2=1e6,inside=false;
    for(let a=0,b=HULL.length-1;a<HULL.length;b=a++){
      const [x0,z0]=HULL[b],[x1,z1]=HULL[a],dx=x1-x0,dz=z1-z0;
      const t=clamp(((px-x0)*dx+(pz-z0)*dz)/(dx*dx+dz*dz));
      const d=(px-x0-dx*t)**2+(pz-z0-dz*t)**2;
      if(d<d2)d2=d;
      if((z0>pz)!==(z1>pz)&&px<x0+(pz-z0)*dx/dz) inside=!inside;
    }
    const d=sqrt(d2)*(inside?-1:1);
    const contact=1-smooth(-.4-neck,1+neck*3,d);
    const soft=exp(-(max(0,d)**2)/(12+17*neck));
    dat[j*w+i]=Math.round(255*min(.90,(.54-.25*neck)*contact+(.40-.07*neck)*soft));
  }
  return dat;
}

// Glossy lacquer on the raised centre of the stage. A view-dependent,
// brushed reflection of the footlights is evaluated on the actual plane.
function platform(){
  const map=new T.DataTexture(shadowMap(),768,384,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  const m=new T.ShaderMaterial({
    uniforms:{footprint:{value:map}},
    vertexShader:`varying vec3 P;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:`varying vec3 P;
      uniform sampler2D footprint;
      void main(){
        if(P.z< -7.6-15.*(1.-smoothstep(22.,35.,P.x))) discard;
        vec2 st=(P.xz+vec2(30.,32.))/vec2(128.,64.);
        float shade=texture2D(footprint,st).r;
        vec2 a=P.xz-vec2(34.,-16.);
        vec3 D=normalize(P-cameraPosition);
        vec2 R=P.xz+D.xz*32.;
        float glint=pow(.5+.5*sin(.205*R.y+.012*R.x+.35*sin(R.y*.67)),4.);
        float gold=pow(.5+.5*cos(.125*R.y+.033*R.x+.35*sin(.62*R.y)),4.);
        float glow=exp(-dot(a*a,vec2(.00076,.00113)));
        float grain=.97+.03*sin(P.x*1.67+.4*sin(.07*P.z));
        vec3 c=vec3(119.,11.,39.)+vec3(89.,36.,43.)*glow
          +vec3(42.,43.,33.)*glint+vec3(46.,29.,25.)*gold;
        c*=grain*(1.-.86*shade)/255.;
        gl_FragColor=vec4(pow(c,vec3(2.25))*(.72+1.37*c*c),1.);
      }`
  });
  const top=new T.Mesh(new T.PlaneGeometry(128,58),m);
  top.name='Guitar deck';top.position.set(34,-4.53,0);top.rotation.x=-PI/2;
  return top;
}
export function buildSet(){
  const root=new T.Group();root.name='Gold room';
  for(let i=0;i<24;i++)root.add(satin(i));
  const footprints=[];
  function cast(angle,r,w,d,offset=0){
    footprints.push({c:cos(angle*rad),s:sin(angle*rad),r,w,d,offset});
  }
  cast(BEARING,DRUM,13.50,7.50);cast(BEARING,113,.65,.76,-10.7);
  const top=platform();root.add(top);
  // The downstage lip tapers under the neck. Its top follows the floor plane.
  root.add(patch('Back edge',112,1,(u,v)=>{
    const x=-30+128*u;
    return [x,FL+v*41.96,-7.59-15*(1-smooth(22,35,x)),36,6,11];
  }));
  // Positions relative to the centre of the neck. Props never follow a lens.
  hang(root,prop(makeDrums(T)),BEARING,DRUM,FL);
  hang(root,emblem(),BEARING,154,FL+25.75);
  hang(root,prop(makeMic(T)),BEARING,113,FL,-10.7,11);
  const amp=prop(makeStack(T));
  function bank(angle,range,y,count,scale){
    const W=count*7.85*scale,dy=y-FL;
    cast(angle,range,W/2,2*scale);
    if(dy>0)hang(root,solid('Cabinet support',new T.BoxGeometry(W+.65,dy,5.1*scale),[17,8,11]),angle,range,FL+dy/2);
    for(let i=0;i<count;i++){
      const cab=new T.Mesh(amp.geometry,amp.material);
      cab.userData.print=amp.userData.print;
      cab.name='Amp '+angle+' / '+(i+1);
      cab.scale.setScalar(scale);
      hang(root,cab,angle,range,y,7.85*scale*(i-(count-1)/2));
    }
  }
  bank(-66,121,FL,2,1.31);
  bank(-41,127,FL,2,1.14);
  bank(-86,110,-23,2,1.6);
  bank(-19,124,-20,2,1.51);
  bank(25,118,-14,2,1.39);
  bank(43,129,-21,2,1.48);
  bank(66,122,-23,3,1.66);
  bank(87,110,-24,2,1.56);
  bank(109,131,-37,2,1.55);
  root.add(deck(footprints));
  root.updateMatrixWorld(true);
  return root;
}
export async function create(ctx){
  const group=buildSet();
  // Discard the optional preview colors. Only the linear data is needed here.
  group.traverse(o=>{delete o.userData.print});
  ctx.scene.add(group);
  return {group,update(){}};
}
