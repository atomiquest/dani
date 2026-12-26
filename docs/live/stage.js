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
function hang(root,obj,degrees,r,y,side=0,yaw=0){
  const a=degrees*rad;
  obj.position.set(CX-r*sin(a)+side*cos(a),y,-r*cos(a)-side*sin(a));
  obj.rotation.y=a+yaw*rad;root.add(obj);return obj;
}
// Lay the silk lighting out in angular coordinates. Fine glints live in a
// mipmapped map, while the actual 3D folds determine the curtain silhouette.
const TAU=2*PI;
const house=a=>.32+.68*smooth(-.62,.76,cos(a-BEARING*rad));
function silkMap(){
  const W=2048,H=40,rgba=new Uint8Array(W*H*4);
  for(let i=0;i<W;i++){
    const a=TAU*((i+.5)/W-.5),u=60*a+.42*sin(16*a),offset=.39*sin(43*a);
    const keyOffset=29*a+1.2*sin(5*a),shadow=.36*bell((a-BEARING*rad)*16);
    const side=house(a);
    for(let j=0;j<H;j++){
      const v=(j+.5)/H,h=125*v;
      const wave=u+.14*sin(23*a+v*6)+.06*sin(70*a+5*v)+.14*sin(7*a-v*4);
      const phase=2*wave+offset+.34*sin(69*a+v*7);
      const facing=.50+.5*cos(wave-.86+.47*sin(11*a+.6*v));
      const fine=.5+.5*cos(phase-.7*cos(4*wave));
      const key=.5+.5*sin(keyOffset+.00085*h*h);
      const k=key*key*.84+.16,V=.35+.65*bell((h-24)/42);
      const light=(.15+.87*facing)*(.45+.55*fine)*(.65+.57*k)*V;
      const glint=fine**6*(.35+facing)*(.3+k)*(.31+.69*V);
      const flame=bell((h-10)/29)*k**1.5*(.28+facing*.66+fine*.36);
      const shade=1-shadow*bell((h-25)/13);
      const crimp=.5+.5*cos(3*wave+1.5*sin(18*a+v*5)+.1*sin(6*wave));
      const thread=.34+.66*crimp*crimp;
      const e=(light*(.69+.45*thread)+.45*glint+.83*flame+.18*thread*facing)*shade*
        (.44+.56*smooth(-.4,6,h))*(1-smooth(64,124,h))*side;
      const p=4*(j*W+i);
      rgba[p]=min(252,22+196*e);
      rgba[p+1]=min(226,8+111*e+16*e*e);
      rgba[p+2]=min(179,14+31*e+27*e*e);
      rgba[p+3]=255;
    }
  }
  const map=new T.DataTexture(rgba,W,H);
  map.wrapS=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  return map;
}
function satin(){
  const p=[],uv=[],ix=[],N=696,M=5;
  for(let j=0;j<=M+1;j++)for(let i=0;i<=N;i++){
    const v=j/M,a=TAU*(i/N-.5);
    const wave=60*a+.42*sin(16*a)+.14*sin(23*a+v*6)+.06*sin(70*a+5*v)+.14*sin(7*a-v*4);
    const phase=2*wave+.39*sin(43*a)+.34*sin(69*a+v*7);
    const pleat=1.38*cos(wave)+.68*sin(phase)+.27*sin(4*wave+1.2*sin(27*a));
    const r=j>M?0:CL+pleat*(1+.58*exp(-v*15))+.38*sin(26*a+v*6);
    // Last strip closes the ceiling so even an overhead view sees no void.
    p.push(CX-r*sin(a),FL+125*v-.2,-r*cos(a));uv.push(i/N,min(v,1));
    const k=j*(N+1)+i;
    if(i&&j){ix.push(k-N-2,k-1,k-N-1);if(j<=M)ix.push(k-1,k,k-N-1)}
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',attr(p));g.setAttribute('uv',attr(uv,2));g.setIndex(ix);
  const o=new T.Mesh(g,new T.MeshBasicMaterial({map:silkMap(),side:T.DoubleSide,toneMapped:false,fog:false}));
  o.name='Pleated silk';return o;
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
  if(software){
    const mark=solid('Scarlet light',new T.ShapeGeometry(path),[244,19,32]);
    mark.position.z=.59;o.add(mark);return o;
  }
  const g=new T.ExtrudeGeometry(path,{depth:.23,bevelSegments:1,bevelSize:.034,bevelThickness:.045});
  const star=solid('Scarlet light',g,(x,y,z)=>{
    const w=bell((x+.4)/5)*bell((y+.9)/5);
    return z<.2?[142,6,9]:[205+125*w,5+48*w,13+48*w];
  });
  star.position.z=.34;o.add(star);
  const core=solid('Marquee centre',new T.CircleGeometry(2.12,56), (x,y)=>[255,61-4*(x*x+y*y),72-3*(x*x+y*y)]);
  core.position.z=.704;o.add(core);
  for(let k=0;k<8;k++){
    const glow=patch('Marquee glow '+k,4,7,(u,v)=>{
      const x=(u-.5)*2.96,y=2.05+v*6.08;
      const w=bell(x/3.5)*bell((y-.8)/4.25);
      return [x,y,.70,202+125*w,4+57*w,15+58*w];
    });
    glow.rotation.z=k*PI/4;o.add(glow);
  }
  return o;
}
function deck(footprints,software){
  // Pack more rings around the riser and speaker footprints.
  const rings=software?[0,68,101,110,121,134,148,169]:[0,24,44,61,73,82,91,99,104,108,111,114,117,120,123,126,129,132,135,138,141,145,151,157,162,165,170];
  return patch('Rosewood floor',software?80:330,rings.length-1,(u,_,i,j)=>{
    const a=TAU*u,r=rings[j],v=r<80?r/320:.25+(r-80)/124;
    const px=-r*sin(a),pz=-r*cos(a);
    const spec=(.5+.5*cos(29*a+sin(7*a)))**3*(.5+.5*sin(64*a+sin(9*a)));
    const glow=v**2.4*spec, lamp=(.5+.5*sin(66*a+1.4*sin(27*a)))**3*smooth(38,148,r);
    let shade=1;
    for(const f of footprints){
      if(r>f.r+f.d+12||r<f.r-f.d-39)continue;
      const dx=abs(px*f.c-pz*f.s-f.offset),dz=px*f.s+pz*f.c+f.r;
      const d=hypot(max(0,dx-f.w),max(0,abs(dz)-f.d));
      if(d<9)shade*=1-.76*bell(d/3.1);
      const streak=(1-smooth(f.w-1,f.w+2,dx))*(1-smooth(.6,33,dz-f.d));
      if(dz>0)shade*=1-.52*streak;
    }
    const edge=1-.72*smooth(157,167,r);
    const L=shade*edge*mix(.8,.3+.64*house(a),smooth(38,130,r)),reflect=.83+.17*lamp;
    return [CX+px,FL,pz,L*(130+103*v+73*glow)*reflect,L*(12+19*v+167*glow+24*lamp*v),L*(49+49*v+35*glow)*reflect];
  });
}
const HULL=[[-14.7,0],[-13.5,-7.4],[-12,-11.9],[-9.3,-14.7],[-5,-16],[1,-15.3],[4.2,-14.1],[9.4,-11.7],[13.8,-11.6],[20,-13.6],[24.6,-12.8],[25.6,-11.2],[21,-7],[19.4,-3],[65,-2.3],[69.5,-4.6],[80.5,-5.5],[83.3,-3.5],[82,1.2],[74.6,3.4],[69.1,4.5],[65,2.3],[19.4,3],[21,5.5],[26,8],[31.9,9.5],[32.4,10.5],[29.4,13.1],[24.6,13.8],[9.2,11.7],[1.2,14.8],[-4.5,15.6],[-9,14],[-12.2,9.5]].map(([x,y])=>[x,-y]);
// Bake a soft shadow from the guitar footprint. Planar coordinates in cm.
// The neck sits higher than the body, so its shadow spreads farther.
function shadowStrength(x,z){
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
    return min(.90,(.54-.25*neck)*contact+(.40-.07*neck)*soft);
}
function shadowMap(){
  const w=256,h=128,dat=new Uint8Array(w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    dat[j*w+i]=Math.round(255*shadowStrength((i+.5)/2-30,(j+.5)/2-32));
  }
  return dat;
}
// Glossy lacquer on the raised centre of the stage. A view-dependent,
// brushed reflection of the footlights is evaluated on the actual plane.
const topY=-4.53,edgeZ=x=>-7.6-15*(1-smooth(22,35,x));
function platform(){
  const map=new T.DataTexture(shadowMap(),256,128,T.RedFormat);
  map.minFilter=map.magFilter=T.LinearFilter;map.needsUpdate=true;
  const m=new T.ShaderMaterial({
    uniforms:{footprint:{value:map}},toneMapped:false,
    vertexShader:`varying vec3 P;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:`varying vec3 P;
      uniform sampler2D footprint;
      void main(){
        vec2 st=(P.xz+vec2(30.,32.))/vec2(128.,64.);
        float shade=texture2D(footprint,st).r;
        vec2 a=P.xz-vec2(34.,-16.);
        vec3 D=normalize(P-cameraPosition);
        vec2 R=P.xz+D.xz*32.;
        float glint=.5+.5*sin(.205*R.y+.012*R.x+.35*sin(R.y*.67));
        float gold=.5+.5*cos(.125*R.y+.033*R.x+.35*sin(.62*R.y));
        glint*=glint; gold*=gold;
        float glow=exp(-dot(a*a,vec2(.00076,.00113)));
        float grain=.985+.015*sin(P.x*1.67+.4*sin(.07*P.z));
        vec3 c=vec3(108.,11.,37.)+vec3(77.,34.,43.)*glow
          +vec3(39.,35.,31.)*glint*glint+vec3(41.,24.,22.)*gold*gold;
        c*=grain*(1.-.86*shade)/255.;
        gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
        #include <colorspace_fragment>
      }`
  });
  const points=[],indices=[];
  const span=[-30,...Array.from({length:27},(_,i)=>22+i/2),98];
  const rim=span.map(x=>[x,edgeZ(x)]).concat([[98,29],[-30,29]]);
  for(let i=0;i<span.length;i++){
    const x=span[i],k=i*2;
    points.push(x,topY,edgeZ(x),x,topY,29);
    if(i)indices.push(k-2,k-1,k,k-1,k+1,k);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',attr(points));g.setIndex(indices);
  const top=new T.Mesh(g,m);top.name='Guitar deck';
  // A continuous skirt seals the riser from all reverse and side angles.
  const tones=[[19,7,10],[44,9,16],[57,12,19],[91,28,30],[63,13,22]];
  const skirt=patch('Riser skirt',rim.length,4,(u,v,i,j)=>{
    const [x,z]=rim[i%rim.length],h=[0,4,40.5,41.73,topY-FL][j];
    return [x,FL+h,z,...tones[j]];
  });
  top.add(skirt);
  return top;
}
// Fixed-color geometry for software rasterizers. Keep the same world-space
// positions, including the separate limbs of the stands, and avoid sampling
// images or using custom shaders on this path.
function compactSilk(){
  const heights=[-.25,15,51,88,125,155];
  return patch('Pleated silk',354,5,(u,v,i,j)=>{
    const a=TAU*(u-.5),h=heights[j],p=60*a+.42*sin(16*a)+.14*sin(23*a+v*6);
    const r=j===5?0:CL+1.4*cos(p)+.68*sin(2*p+.39*sin(43*a));
    const key=.5+.5*sin(29*a+1.2*sin(5*a)+.00085*h*h);
    const face=.5+.5*cos(p-.86+.47*sin(11*a+.6*v));
    const glint=(.5+.5*cos(2*p+.39*sin(43*a)))**3;
    const strength=[.54,1.35,.91,.32,0,0][j]*house(a)*(.67+.48*key);
    const e=(.11+.78*face+.59*glint*(.3+face))*strength;
    return [CX-r*sin(a),FL+h,-r*cos(a),22+203*e,8+126*e+16*e*e,14+31*e+18*e*e];
  });
}
function compactDeck(){
  const span=[-30,-20,-16,-14,-12,-9,-5,0,4,9,14,19,21,23,25,27,29,31,33,35,42,52,62,66,69,74,79,82,84,86,90,98];
  const zs=[-23,-17,-14,-11,-7,-5,-3,-1,1,3,5,7,10,13,16,19,24,29];
  const top=patch('Guitar deck',span.length-1,zs.length-1,(u,v,i,j)=>{
    const x=span[i],z=max(edgeZ(x),zs[j]);
    const d=1-.86*shadowStrength(x,z),g=bell((x-34)/36)*bell((z+16)/30);
    const shine=(.5+.5*cos(.245*z+.022*x))**3;
    return [x,topY,z,d*(118+73*g+30*shine),d*(13+33*g+22*shine),d*(39+38*g+18*shine)];
  });
  const rim=span.map(x=>[x,edgeZ(x)]).concat([[98,29],[-30,29]]);
  top.add(patch('Riser skirt',rim.length,1,(u,v,i)=>{
    const [x,z]=rim[i%rim.length];return [x,mix(FL,topY,v),z,20+43*v,7+7*v,10+11*v];
  }));
  return top;
}
function compactRig(){
  let p=[],rgb=[],ix=[];
  function finish(label){
    const o=stageMesh(label,p,rgb,ix);
    p=[];rgb=[];ix=[];
    return o;
  }
  function quad(a,b,c,d,C){
    const k=p.length/3;
    for(const v of [a,b,c,d]){p.push(...v);rgb.push(...C);}
    ix.push(k,k+1,k+2,k,k+2,k+3);
  }
  function panel(x,y,z,w,h,C,skew=0){
    quad([x-w,y-h-skew,z],[x+w,y-h+skew,z],[x+w,y+h+skew,z],[x-w,y+h-skew,z],C);
  }
  function box(x,y,z,w,h,d,C){
    panel(x,y,z+d,w,h,C);panel(x,y,z-d,w,h,C);
    for(const a of [-1,1]){
      const l=x+a*w,k=y+a*h;
      quad([l,y-h,z-d],[l,y+h,z-d],[l,y+h,z+d],[l,y-h,z+d],C);
      quad([x-w,k,z-d],[x+w,k,z-d],[x+w,k,z+d],[x-w,k,z+d],C);
    }
  }
  // Sweep a profile around Y (+Z for the kick) including its end caps.
  function turned(x,y,z,rings,n=12,front=false){
    for(let i=0;i<rings.length;i++)for(let j=0;j<=n;j++){
      const [r,h,c]=rings[i],a=TAU*j/n,X=r*sin(a),Z=r*cos(a),k=p.length/3;
      p.push(x+X,y+(front?-Z:h),z+(front?h:Z));
      const l=.79+.17*sin(a)+.11*cos(a*3);
      rgb.push(c[0]*l,c[1]*l,c[2]*l);
      if(i&&j){
        if(rings[i-1][0]>0)ix.push(k-n-2,k-n-1,k);
        if(r>0)ix.push(k-n-2,k,k-1);
      }
    }
  }
  const metal=[208,176,154],brass=[227,152,55],dark=[23,16,21],red=[221,17,33];
  box(0,8.31,0,3.72,8.31,1.55,dark);
  for(const [y,h] of [[3.48,3.22],[10.4,3.22],[15.58,.81]]){
    panel(0,y,1.57,3.56,h,[130,94,55]);
    panel(0,y,1.60,3.49,h-.065,[26,20,28]);
    for(let i=0;i<6;i++)panel((i-2.5)*.443,y+.06,1.63,.213,.066,metal,.11-(i%2)*.15);
  }
  panel(0,14.438,1.64,3.44,.27,brass);
  for(let i=0;i<7;i++)panel(-1.98+.59*i,14.438,1.67,.147,.147,dark);
  panel(-2.6,14.438,1.67,.107,.107,red);
  const stack=finish('Amp');
  box(0,1.6,0,13.5,1.6,7.5,dark);
  const post=(x,y,z)=>turned(x,3.2,z,[[.085,0,metal],[.085,y,metal]],4);
  for(const [x,y,z,r,h,kick] of [[-.35,3.99,1.54,3.78,2.85,true],[-5.24,5.14,1.25,2.49,2.01],[2.09,9.12,-.63,1.93,1.115],[3.99,6.12,-2.01,2.08,.675]]){
    const cloth=kick?[11,7,12]:[188,151,121];
    turned(x,y+3.2,z,[[0,-h,dark],[r,-h,metal],[r,.19-h,red],[r,h-.19,red],[r,h,metal],[r-.13,h,metal],[r-.15,h,cloth],[0,h,cloth]],kick?24:12,kick);
    if(!kick)post(x,y-h,z);
  }
  for(const [x,y,z,r] of [[-7.3,12.03,.66,3.03],[-4.06,8.92,4.14,3.03],[6.43,12.24,.71,2.75],[8.68,10.48,-1.76,2.01]]){
    post(x,y+.22,z);
    turned(x,y+3.2,z,[[r,0,metal],[r*.24,.18,brass],[0,.4,metal]]);
  }
  const kit=finish('Red drum kit and riser');
  turned(0,0,0,[[1.12,0,dark],[1,.16,dark],[.11,.36,metal],[.09,15.46,[73,53,48]]],8);
  box(0,15.45,0,1.02,.16,.32,dark);
  const mic=finish('Vocal microphone');
  return {kit,stack,mic};
}
export function createStage({scene,software=false}){
  const rig=software?compactRig():null;
  const root=new T.Group();root.name='Gold room';
  root.add(software?compactSilk():satin());
  const footprints=[];
  function cast(angle,r,w,d,offset=0){
    footprints.push({c:cos(angle*rad),s:sin(angle*rad),r,w,d,offset});
  }
  cast(BEARING,DRUM,13.50,7.50);cast(BEARING,113,.65,.76,-10.7);
  root.add(software?compactDeck():platform());
  // Positions relative to the centre of the neck. Props never follow a lens.
  hang(root,rig?.kit??prop(makeDrums(T)),BEARING,DRUM,FL);
  hang(root,emblem(software),BEARING,154,FL+25.75);
  hang(root,rig?.mic??prop(makeMic(T)),BEARING,113,FL,-10.7,11);
  const amp=rig?.stack??prop(makeStack(T));
  function bank(angle,range,y,count,scale){
    const W=count*7.85*scale,dy=y-FL;
    cast(angle,range,W/2,2*scale);
    if(dy>0)hang(root,solid('Cabinet support',new T.BoxGeometry(W+.65,dy,5.1*scale),[17,8,11]),angle,range,FL+dy/2);
    if(software){
      for(let i=0;i<count;i++){
        const cab=amp.clone();
        cab.scale.setScalar(scale);hang(root,cab,angle,range,y,7.85*scale*(i-(count-1)/2));
      }
      return;
    }
    // Repeated stacks share one geometry. Each bank culls independently.
    const speakers=new T.InstancedMesh(amp.geometry,amp.material,count);
    speakers.name='Amp bank '+angle;
    for(let i=0;i<count;i++)speakers.setMatrixAt(i,new T.Matrix4().makeTranslation(7.85*(i-(count-1)/2),0,0));
    speakers.scale.setScalar(scale);
    hang(root,speakers,angle,range,y);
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
  root.add(deck(footprints,software));
  scene.add(root);
  root.updateMatrixWorld(true);
  root.traverse(o=>{o.matrixAutoUpdate=false;});
  // Static lighting and props make time jumps and 360° orbits repeatable.
  return {group:root,update(){}};
}
