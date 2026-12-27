// Stage right. Two 4x12 cabinets and a valve head. Units are centimetres,
// the bottom of the feet is at Y=0, and the inputs face local +Z.
import * as T from 'three';
import {script} from './backline.js?v=17';
export const socket=[29,148,11.8];
const knobs=[-16,-10.25,-4.5,1.25,7,12.75,18.5];

function cloth(software,head){
  const c=document.createElement('canvas'),s=software?7:13,h=head?22:64;
  c.width=72*s;c.height=h*s;
  const g=c.getContext('2d');
  g.scale(s,s);g.translate(36,h);g.scale(1,-1);
  function rect(color,x,y,w,height){g.fillStyle=color;g.fillRect(x,y,w,height)}
  function gradient(y,H,stops){
    const fill=g.createLinearGradient(0,y,0,y+H);
    stops.forEach(([a,col])=>fill.addColorStop(a,col));return fill;
  }
  rect('#100d11',-36,0,72,h);
  if(!head){
    // Cone shadows under the dark basket weave.
    for(const x of [-16,16])for(const y of [16,48]){
      const cone=g.createRadialGradient(x,y,.46,x,y,15.8);
      for(const [a,col] of [[0,'#100e11'],[.32,'#0a090c'],[.72,'#0b0a0c'],[.79,'#09080b'],[.88,'#151116'],[1,'#100d11']])cone.addColorStop(a,col);
      rect(cone,x-16,y-16,32,32);
    }
    // The fallback samples a single mip. Use random fibres there to
    // avoid a moving interference pattern on the distant grilles.
    const step=.28;
    if(software){
      let state=1431;
      const sample=()=>(state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
      rect('#af978511',-36,0,72,h);
      for(let i=0;i<18000;i++)rect('#ead6ac0d',sample()*72-36,sample()*h,.19,.32);
    }else{
      for(let i=0;i<72/step;i++)rect(i%4?'#66585125':'#9484742c',i*step-36,0,.082,h);
      for(let i=0;i<h/step;i++){
        const y=i*step;
        rect(i%3?'#92897b20':'#61514f38',-36,y,72,.084);
        for(let j=i%2;j<72/step;j+=2)rect('#ead6ac1b',j*step-36,y-.045,.083,.176);
      }
    }
    rect(gradient(0,h,[[0,'#0009'],[.05,'#0002'],[.94,'#0000'],[1,'#000c']]),-36,0,72,h);
  }else{
    rect(gradient(0,h,[[0,'#060507'],[.50,'#131014'],[.93,'#191719'],[1,'#070608']]),-36,0,72,h);
    rect(gradient(0,7,[[0,'#704520'],[.09,'#c89344'],[.58,'#ecd18a'],[.94,'#cc934d'],[1,'#8e5f31']]),-36,0,72,7);
    for(let y=.1;y<7;y+=.125)rect('#ffefb91b',-36,y,72,.055);
    const ink='#40230f';
    function label(x,y,text){
      g.save();g.translate(x,y);g.scale(.02,-.02);g.fillStyle=ink;
      g.font='bold 34px sans-serif';g.textAlign='center';g.fillText(text,0,0);g.restore();
    }
    knobs.forEach((x,i)=>{
      g.save();g.translate(x,3.55);
      for(let k=-5;k<=5;k++){
        g.save();g.rotate(k*.452);rect(ink,-.052,1.84,.104,.38);g.restore();
      }
      const shade=g.createRadialGradient(.1,-.38,.8,.1,-.38,2.1);
      shade.addColorStop(0,'#29170cce');shade.addColorStop(1,'#35211200');rect(shade,-2.8,-2.8,5.6,5.6);
      g.restore();
      label(x,.74,['PRESENCE','BASS','MIDDLE','TREBLE','VOLUME I','VOLUME II','MASTER'][i]);
    });
    label(26.65,.74,'INPUTS');label(-31,.74,'POWER');label(-26.5,.74,'STANDBY');
    const lamp=g.createRadialGradient(-21.75,3.5,.3,-21.75,3.5,3);
    lamp.addColorStop(0,'#ff4400cc');lamp.addColorStop(1,'#ff330000');
    rect(lamp,-25,0,6,7);
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;return new T.MeshBasicMaterial({map});
}

export function makeStack(software=false){
  const group=new T.Group();group.name='Full stack · valve head and two 4×12 cabinets';
  const xyz=[],rgb=[],idx=[];
  // All metal and leather pieces are lit in the same local space and merged.
  function put(g,tint,x,y,z,chrome=false){
    const p=g.attributes.position,n=g.attributes.normal,base=xyz.length/3,c=new T.Color(tint);
    for(let i=0;i<p.count;i++){
      const a=n.getX(i),b=n.getY(i),d=n.getZ(i);
      const key=Math.max(0,-.52*a+.82*b+.24*d);
      const rim=Math.max(0,.71*a+.45*b-.52*d);
      const power=chrome ? .19+.7*key+1.24*Math.pow(Math.max(0,b*.66+d*.75),8)+.33*Math.sin(13*b+4*a+2*d)**2:.58+1.2*key+.85*Math.max(0,-a*d);
      xyz.push(x+p.getX(i),y+p.getY(i),z+p.getZ(i));
      rgb.push(c.r*(power+.79*rim),c.g*(power+.24*rim),c.b*(power+.19*rim));
    }
    for(const j of g.index.array)idx.push(base+j);
  }
  const box=(x,y,z,w,h,d,c,metal=false)=>put(new T.BoxGeometry(w,h,d),c,x,y,z,metal);
  const silver=0xd4c9b9,black=0x100d0f,gold=0xd8a255,cream=0xbba780;
  const disc=(x,y,z,r,depth,color,metal=false,N=12)=>{
    put(new T.CylinderGeometry(r,r,depth,N).rotateX(Math.PI/2),color,x,y,z,metal);
  };
  // Project a sparse cube onto a rounded box. Only the front half of
  // the upper baffle tips back, starting between the two speaker rows.
  function casing(cy,head,tilt){
    const ext=head?[37.6,13.25,13.45]:[38,34.4,17.42],radius=1.44;
    const g=new T.BoxGeometry(2,2,2,5,6,5),p=g.attributes.position,n=g.attributes.normal;
    const q=new T.Vector3(),v=new T.Vector3();
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);
      for(let j=0;j<3;j++){
        const a=v.getComponent(j),k=Math.round((1-Math.abs(a))*(j===1?3:2.5));
        v.setComponent(j,Math.sign(a)*(ext[j]-[0,.43,1.51,ext[j]][k]));
      }
      q.set(...ext).addScalar(-radius);
      const foot=v.clone().clamp(q.clone().negate(),q);
      v.sub(foot).normalize();n.setXYZ(i,v.x,v.y,v.z);
      v.multiplyScalar(radius).add(foot);
      // Recess the baffle so even a long lens with a near clip at the
      // strings keeps depth precision between the wood and grille cloth.
      if(v.z>ext[2]-.01)v.z-=1.5;
      if(v.z>0)v.z-=tilt*Math.max(0,v.y);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    put(g,0x1e1a1e,0,cy,head?-2.45:-.45);
  }
  const grill=cloth(software,false),headPanel=cloth(software,true);
  function face(cy,z,head,tilt){
    const h=head?22:64,W=head?71:71.4;
    const g=new T.PlaneGeometry(W,h,1,2),p=g.attributes.position;
    for(let i=0;i<p.count;i++)p.setZ(i,-tilt*Math.max(0,p.getY(i)));
    const panel=new T.Mesh(g,head?headPanel:grill);
    panel.position.set(0,cy,z);panel.name=head?'Brushed gold fascia':'Basket weave';group.add(panel);
    for(const side of [-1,1]){
      const dy=side*h/2;
      box(0,cy+dy,z+.17-tilt*Math.max(0,dy),W+.66,.41,.42,cream,true);
      for(const sign of [-1,1]){
        const a=sign>0?tilt:0;
        put(new T.BoxGeometry(.4,h/2*Math.hypot(1,a),.42).rotateX(-Math.atan(a)),
          cream,side*W/2,cy+sign*h/4,z+.17-a*h/4,true);
      }
    }
    const badge=script(T).scale(9.45,9.45,1);
    put(badge,0xfff3da,0,cy+(head?3.36:0),z+.34);
  }
  for(const [cy,tilt] of [[35.9,0],[106.2,.173]]){
    casing(cy,false,tilt);face(cy,17.13,false,tilt);
    for(const side of [-1,1]){
      for(const z of [-13,12]){
        box(side*31.4,cy-35.15,z,5.6,1.5,5.6,black);
        for(const y of [-32.5,32.5]){
          const inset=z>0?tilt*Math.max(0,y):0;
          box(side*37.97,cy+y,z-inset,.28,2.8,3.6,0x574d47,true);
        }
      }
      box(side*38,cy+1,-2,.42,14.4,16,0x100e11);
      box(side*38.29,cy+1,-2,.33,1.9,13,0x706463,true);
      box(side*38.43,cy+1,-2,.33,1.23,11,0x191618);
    }
    box(30.1,cy-29,17.31,7.3,1.95,.27,0x786040,true);
    box(30.1,cy-29,17.48,6.6,1.42,.12,0x0d0a0e);
    box(30.1,cy-29,17.56,4.7,.32,.12,0xd3c2a1);
  }
  casing(155.25,true,0);face(155.45,11.33,true,0);
  for(const side of [-1,1]){
    box(side*30,141.3,-2.4,5.8,1.4,20,black);
    box(side*12.3,168.8,-2.5,4.2,.65,3.9,silver,true);
    put(new T.CylinderGeometry(.4,.4,.22,8),black,side*13.4,169.14,-2.5);
  }
  const knots=[[-11,168.98],[-9,169.27],[-7.4,171.1],[-5.7,171.48],[5.7,171.48],[7.4,171.1],[9,169.27],[11,168.98]];
  for(let i=1;i<knots.length;i++){
    const [x,y]=knots[i-1],[u,v]=knots[i];
    put(new T.BoxGeometry(Math.hypot(u-x,v-y)+.26,1,3.5).rotateZ(Math.atan2(v-y,u-x)),0x221d21,(x+u)/2,(y+v)/2,-2.5);
  }
  for(let i=0;i<4;i++)box(0,155+i*2,-16,48,.85,.39,0x09090d);
  box(0,151.53,11.57,71,.34,.41,gold,true);
  knobs.forEach((x,i)=>{
    disc(x,148,11.64,1.63,.57,black);
    disc(x,148,12.59,1.4,1.38,0x282325);
    disc(x,148,13.36,1.26,.21,0xffda8b,true);
    disc(x,148,13.49,1.08,.1,0xd59f54);
    const a=[.74,-.47,.05,.97,-1.02,.58,-.4][i];
    put(new T.BoxGeometry(.16,.88,.12).rotateZ(-a),black,x+.77*Math.sin(a),148+.77*Math.cos(a),13.58);
  });
  const [x,y,z]=socket;
  for(const X of [x-4.6,x]){
    disc(X,y,z-.32,.91,.2,black);
    disc(X,y,z-.18,.795,.25,silver,true,6);
    disc(X,y,z-.065,.57,.13,0xd9d3ca,true,16);
    disc(X,y,z-.002,.345,.015,0x0a0808,false,16);
  }
  for(const x of [-31,-26.5]){
    box(x,148,11.78,2.85,3.92,.86,black);
    put(new T.BoxGeometry(1.95,3,.69).rotateX(.24),x===-31?0xcb210f:0x3c2e28,x,148,12.27);
  }
  disc(-21.75,148,11.58,1.06,.53,black);
  disc(-21.75,148,11.96,.89,.26,silver,true);
  disc(-21.75,148,12.18,.74,.28,0xff2a08);
  disc(-21.9,148.22,12.36,.41,.09,0xffcf6a,false,10);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));g.setIndex(idx);
  const hardware=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true}));
  hardware.name='Black vinyl, leather strap, recessed grips and gold controls';
  group.add(hardware);
  return group;
}
