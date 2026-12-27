// Floor combo in cm. The jack lip lies in the front plane, facing local +Z.
import * as T from 'three';
import {script} from './backline.js?v=16';
export const socket=[-11.4,19.5,7.06];
const knobs=[-7.9,-4.55,-1.2,2.15,5.5,8.85];

// One canvas for the brushed fascia, silk-screening and cloth. Each strand
// alternates in front of its neighbour. The cone sits behind the dark weave.
function front(software){
  const c=document.createElement('canvas'),s=software?19:31;
  c.width=30*s;c.height=20*s;
  const g=c.getContext('2d');
  g.scale(s,s);g.translate(15,21.5);g.scale(1,-1);
  function rect(color,x,y,w,h){g.fillStyle=color;g.fillRect(x,y,w,h)}
  function gradient(y,h,stops){
    const fill=g.createLinearGradient(0,y,0,y+h);
    stops.forEach(([a,col])=>fill.addColorStop(a,col));return fill;
  }
  rect('#131116',-15,1.5,30,20);
  g.save();g.beginPath();g.rect(-14.63,1.83,29.26,15.34);g.clip();
  const cone=g.createRadialGradient(0,9.3,.3,0,9.3,8.8);
  for(const [a,col] of [[0,'#1b191d'],[.32,'#100d10'],[.72,'#161318'],[.79,'#100f11'],[.88,'#282124'],[1,'#211d21']])cone.addColorStop(a,col);
  rect(cone,-15,1.5,30,16);
  const step=software ? .242:.19;
  for(let i=0;i<30/step;i++){
    const x=i*step-15;
    rect(i%4?'#5c525147':'#b89f7548',x,1.5,.068,16);
  }
  for(let i=0;i<16/step;i++){
    const y=i*step+1.5;
    rect(i%3?'#92897b39':'#61514f66',-15,y,30,.065);
    for(let j=i%2;j<30/step;j+=2)rect('#ccc3a223',j*step-15,y-.032,.065,.132);
  }
  rect(gradient(1.7,15.6,[[0,'#000b'],[.08,'#0002'],[.84,'#0000'],[1,'#000d']]),-15,1.7,30,15.6);
  g.restore();
  rect(gradient(17.65,3.54,[[0,'#704520'],[.09,'#c89344'],[.58,'#ecd18a'],[.94,'#cc934d'],[1,'#8e5f31']]),-14.64,17.65,29.28,3.54);
  for(let y=17.7;y<21.19;y+=.075)rect('#ffefb91b',-14.6,y,29.2,.03);
  const ink='#40230f';
  function text(x,y,label){
    g.save();g.translate(x,y);g.scale(.01,-.01);g.fillStyle=ink;
    g.font='bold 34px sans-serif';g.textAlign='center';g.fillText(label,0,0);g.restore();
  }
  knobs.forEach((x,i)=>{
    g.save();g.translate(x,19.5);
    for(let k=-5;k<=5;k++){
      g.save();g.rotate(k*.452);rect(ink,-.027,1.03,.054,.18);g.restore();
    }
    const shade=g.createRadialGradient(.1,-.28,.6,.1,-.28,1.22);
    shade.addColorStop(0,'#29170cce');shade.addColorStop(1,'#35211200');rect(shade,-1.6,-1.6,3.2,3.2);
    g.restore();
    text(x,18.05,['GAIN','BASS','MIDDLE','TREBLE','REVERB','VOLUME'][i]);
  });
  text(socket[0],18.05,'INPUT');text(12.1,18.05,'POWER');
  const lamp=g.createRadialGradient(12.1,19.5,.24,12.1,19.5,1.4);
  lamp.addColorStop(0,'#ff4400cc');lamp.addColorStop(1,'#ff330000');
  rect(lamp,10.6,18,3,3);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

// The casing and trim share a silhouette. UVs follow the original box
// faces so the vinyl grain follows the material around the soft corners.
function tolex(g){
  const n=128,bytes=new Uint8Array(4*n*n);
  let seed=814;
  for(let i=0;i<bytes.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const c=166+(seed>>>26);
    bytes[i]=bytes[i+1]=bytes[i+2]=c;bytes[i+3]=255;
  }
  const map=new T.DataTexture(bytes,n,n);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  const uv=g.attributes.uv,p=g.attributes.position;
  for(let i=0;i<uv.count;i++){
    const face=Math.floor(i/128);
    uv.setXY(i,(face===0?p.getZ(i):p.getX(i))/9,(face===1?p.getZ(i):p.getY(i))/9);
  }
  return map;
}

export function makeCombo(software=false){
  const group=new T.Group();group.name='Stage combo';
  // Static batches include a warm key and a copper edge from the curtains.
  const xyz=[],rgb=[],idx=[];
  function put(g,tint,x,y,z,chrome=false){
    const p=g.attributes.position,n=g.attributes.normal,base=xyz.length/3;
    const c=new T.Color(tint);
    for(let i=0;i<p.count;i++){
      const a=n.getX(i),b=n.getY(i),d=n.getZ(i);
      const key=Math.max(0,-.52*a+.82*b+.24*d);
      const rim=Math.max(0,.71*a+.45*b-.52*d);
      const power=chrome ? .22+.7*key+1.2*Math.pow(Math.max(0,b*.66+d*.75),8)+.33*Math.sin(13*b+4*a+2*d)**2:.65+.96*key;
      xyz.push(x+p.getX(i),y+p.getY(i),z+p.getZ(i));
      rgb.push(c.r*(power+.54*rim),c.g*(power+.14*rim),c.b*(power+.18*rim));
    }
    for(const j of g.index.array)idx.push(base+j);
  }
  const box=(x,y,z,w,h,d,c,metal=false)=>put(new T.BoxGeometry(w,h,d),c,x,y,z,metal);
  const silver=0xd4c9b9,black=0x141114,gold=0xd8a255;
  const disc=(x,y,z,r,depth,color,metal=false,N=14)=>{
    put(new T.CylinderGeometry(r,r,depth,N).rotateX(Math.PI/2),color,x,y,z,metal);
  };
  // Project a sparse cube onto a rounded box. A second skin around the
  // eight corners forms the individual pressed metal caps.
  const center=11.4;
  function casing(trim){
    const ext=[15.88,10.8,6.69],radius=.82;
    const g=new T.BoxGeometry(2,2,2,7,7,7),p=g.attributes.position,n=g.attributes.normal;
    const q=new T.Vector3(),v=new T.Vector3();
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);
      for(let j=0;j<3;j++){
        const a=v.getComponent(j),k=Math.round((1-Math.abs(a))*3.5);
        v.setComponent(j,Math.sign(a)*(ext[j]-[0,.38,.82,1.85][k]));
      }
      q.set(...ext).addScalar(-radius);
      const foot=v.clone().clamp(q.clone().negate(),q);
      v.sub(foot).normalize();n.setXYZ(i,v.x,v.y,v.z);
      v.multiplyScalar(radius+(trim ? .095:0)).add(foot);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    if(trim){
      const ids=[];
      for(let i=0;i<g.index.count;i+=3){
        const a=g.index.array.slice(i,i+3);
        if(a.every(k=>p.getX(k)*Math.sign(p.getX(a[0]))>13.96&&
                     p.getY(k)*Math.sign(p.getY(a[0]))>8.85&&
                     p.getZ(k)*Math.sign(p.getZ(a[0]))>4.77))ids.push(...a);
      }
      g.setIndex(ids);
    }
    if(trim)put(g,silver,0,center,-.16,true);
    else{
      put(g,0x322d33,0,center,-.16);
      g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
      g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
      const cabinet=new T.Mesh(g,new T.MeshBasicMaterial({map:tolex(g),vertexColors:true}));
      cabinet.name='Pebbled black vinyl';group.add(cabinet);
      xyz.length=rgb.length=idx.length=0;
    }
  }
  casing(false);casing(true);
  for(const side of [-1,1]){
    for(const z of [-5,5])put(new T.CylinderGeometry(.94,.88,.61,10),black,side*13.6,.305,z);
    box(side*5.96,22.35,-.3,2,.34,2.13,silver,true);
    put(new T.CylinderGeometry(.21,.21,.08,8),black,side*6.37,22.56,-.3);
    box(side*14.75,11.5,6.72,.13,19.86,.13,gold,true);
    for(const y of [2.4,20.54])disc(side*14.54,y,6.695,.128,.09,0x443630,false,8);
  }
  // Arched leather strap with polished end buckles.
  const knots=[[-5.7,22.38],[-4.8,22.57],[-3.65,23.5],[-2.8,23.71],[2.8,23.71],[3.65,23.5],[4.8,22.57],[5.7,22.38]];
  for(let i=1;i<knots.length;i++){
    const [x,y]=knots[i-1],[u,v]=knots[i];
    put(new T.BoxGeometry(Math.hypot(u-x,v-y)+.12,.51,1.83).rotateZ(Math.atan2(v-y,u-x)),0x221d21,(x+u)/2,(y+v)/2,-.3);
  }
  for(let i=0;i<4;i++)box(0,14+i*1.1,-6.9,22,.53,.085,0x09090d);
  for(const y of [1.71,17.31,21.29])box(0,y,6.72,29.52,.13,.13,gold,true);
  box(0,17.45,6.68,29.28,.2,.13,black);
  const panel=new T.Mesh(new T.PlaneGeometry(30,20),new T.MeshBasicMaterial({map:front(software)}));
  panel.position.set(0,11.5,6.655);panel.name='Woven grille and satin brass panel';group.add(panel);
  const badge=script(T).scale(3.43,3.43,1);
  put(badge,0x0d0b10,.07,13.69,6.62);
  put(badge,0xffedcd,0,13.84,6.68);
  knobs.forEach((x,i)=>{
    disc(x,19.5,6.82,.94,.31,black);
    disc(x,19.5,7.19,.79,.53,0x292326);
    disc(x,19.5,7.51,.71,.13,0xffda8b,true);
    disc(x,19.5,7.59,.61,.038,0xd59f54);
    const a=[.74,-.47,.05,.97,-1.02,.58][i];
    put(new T.BoxGeometry(.091,.47,.045).rotateZ(-a),black,x+.455*Math.sin(a),19.5+.455*Math.cos(a),7.623);
  });
  const [x,y,z]=socket;
  disc(x,y,z-.32,.91,.16,black);
  disc(x,y,z-.18,.795,.25,silver,true,6);
  disc(x,y,z-.065,.57,.13,0xd9d3ca,true,20);
  disc(x,y,z-.002,.345,.015,0x0a0808,false,20);
  disc(12.1,19.5,6.79,.61,.26,black);
  disc(12.1,19.5,6.94,.5,.18,silver,true);
  disc(12.1,19.5,7.063,.404,.18,0xff2a08);
  disc(12.04,19.62,7.162,.202,.04,0xffcf6a,false,10);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);
  const hardware=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true}));
  hardware.name='Chrome corners, leather handle and gold controls';
  group.add(hardware);
  return group;
}
