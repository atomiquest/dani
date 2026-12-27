// Touring trunk. Centimetres, Y up. The flat padded surface coincides with
// the guitar's contact plane. All metalwork sits below the padding.
import * as T from 'three';
const body=[[-14.6,0],[-13.7,-7.2],[-12.1,-11.6],[-9,-14.5],[-5,-15.6],[1,-14.9],[8.9,-11.6],[14,-11.6],[25,-13.7],[29.5,-12.6],[32.2,-10.7],[31.7,-9.6],[27.2,-8.1],[22,-6],[19.1,-2.5],[19.3,3.8],[22,7],[25.5,10.5],[25.1,12.5],[21,13.3],[13,11.3],[8,11.7],[2,14.4],[-5,15.7],[-10,13.8],[-13.4,8]];
const neck=[[17,-3],[65,-2.2],[71,-4.2],[83,-1.7],[84,3.8],[81,5.5],[70,4.3],[65,2.4],[17,3]];

function finish(software,pad){
  const canvas=document.createElement('canvas'),s=software?7:12;
  const h=pad?42:60;
  canvas.width=s*110;canvas.height=s*h;
  const g=canvas.getContext('2d',{alpha:false});
  g.scale(s,s);
  const base=g.createLinearGradient(0,0,0,h);
  const colors=pad?['#26212a','#41393b','#2d2c31','#31272d']:['#221820','#14131a','#111016','#23151c'];
  colors.forEach((v,i)=>base.addColorStop(i/3,v));
  g.fillStyle=base;g.fillRect(0,0,110,h);
  // Fixed variations in the dark fabric under the warm and red stage lights.
  let seed=441;
  const roll=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  for(let i=0;i<19500;i++){
    g.fillStyle=i%2?'#03040e29':'#ffe1c810';
    g.fillRect(110*roll(),h*roll(),.08+roll()*.28,.08+roll()*.12);
  }
  if(pad){
    const glow=g.createRadialGradient(36,16,2,36,16,42);
    glow.addColorStop(0,'#ffb6832f');glow.addColorStop(1,'#ffaf7100');
    g.fillStyle=glow;g.fillRect(0,0,110,h);
    g.strokeStyle='#c9a4974f';g.lineWidth=.07;
    g.setLineDash([.33,.16]);g.strokeRect(1.56,1.56,106.88,38.88);
    // Shadow silhouettes are in world X,Z and are independent of the lens.
    g.translate(21,21);
    function shadow(shape,blur,x,z,alpha){
      g.save();g.translate(-128,0);
      g.shadowColor='rgba(6,1,7,'+alpha+')';g.shadowBlur=s*blur;
      g.shadowOffsetX=s*(128+x);g.shadowOffsetY=s*z;
      g.fillStyle='#000';g.beginPath();g.moveTo(...shape[0]);
      for(const p of shape.slice(1))g.lineTo(...p);
      g.closePath();g.fill();g.restore();
    }
    shadow(neck,1.6,1.3,-1.65,.53);
    shadow(neck,2.2,0,-.4,.51);
    shadow(body,1.9,1.7,-1.8,.53);
    shadow(body,1.3,0,0,.78);
    shadow(body,.36,0,0,.71);
    g.save();g.translate(-128,0);g.shadowOffsetX=128*s;
    g.shadowBlur=1.2*s;g.shadowColor='rgba(6,1,7,.47)';
    g.setLineDash([]);g.strokeStyle='#000';g.lineCap='round';g.lineWidth=1;
    g.beginPath();g.moveTo(-10,15.8);g.lineTo(-14,21);g.stroke();g.restore();
  }else{
    for(let i=0;i<42;i++){
      const x=roll()*110,y=roll()*60;
      g.beginPath();g.moveTo(x,y);g.lineTo(x+roll()*3,y+1.6*roll()-.8);
      g.lineWidth=.039;g.strokeStyle='#ceb9a32f';g.stroke();
    }
  }
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;return map;
}

// Sparse bevels on metal guards, denser grid on the padded lid.
function rounded(w,h,d,r,pad=false){
  const g=new T.BoxGeometry(2,2,2,pad?22:3,pad?5:3,pad?12:3);
  const {position:p,normal:n,uv}=g.attributes;
  const max=new T.Vector3(w/2-r,h/2-r,d/2-r),min=max.clone().negate();
  const v=new T.Vector3(),q=new T.Vector3();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    for(let j=0;j<3;j++){
      const a=v.getComponent(j),k=max.getComponent(j);
      const edge=pad?(j===0?10/11:j===2?5/6:.6):1/3;
      v.setComponent(j,Math.abs(a)>.99999?Math.sign(a)*(k+r):a*k/edge);
    }
    q.copy(v).clamp(min,max);
    v.sub(q).normalize();
    n.setXYZ(i,v.x,v.y,v.z);
    v.multiplyScalar(r).add(q);
    p.setXYZ(i,v.x,v.y,v.z);
    // Sample inward across the rolled edge to keep the weave continuous.
    if(pad){
      const fall=(h/2-v.y)*.45;
      uv.setXY(i,.5+(v.x-n.getX(i)*fall)/w,.5-(v.z-n.getZ(i)*fall)/d);
    }
  }
  return g;
}

export function makePodium(software=false){
  const root=new T.Group();
  root.name='Touring road case';root.position.set(34,-76.405,0);
  const steel=0x9a8f85,edge=0xc4b49f,oxide=0x534c49,black=0x111016,shadow=0x09080b;
  let points=[],colors=[],index=[],uv=[];
  let angle=0;
  // Collect the hardware of each face into one statically lit mesh.
  function add(g,x,y,z,tint,metal=false){
    const {position:p,normal:n,uv:st}=g.attributes;
    const c=new T.Color(tint),base=points.length/3,cos=Math.cos(angle),sin=Math.sin(angle);
    for(let j=0;j<p.count;j++){
      const X=x+p.getX(j),Y=y+p.getY(j),Z=z+p.getZ(j);
      const a=cos*n.getX(j)+sin*n.getZ(j),b=n.getY(j),d=cos*n.getZ(j)-sin*n.getX(j);
      const key=Math.max(0,-.61*a+.79*b+.22*d);
      const rim=Math.max(0,.61*a+.5*b-.48*d);
      const hot=metal?Math.max(0,-.32*a+.55*b+.77*d)**16:0;
      const light=metal ? .17+.69*key+.56*hot+.18*Math.sin(a*7+b*14+d*3+.07*X)**2 : .77+.23*key;
      const red=Math.max(0,1-Y/32);
      points.push(X*cos+Z*sin,Y,Z*cos-X*sin);
      colors.push(c.r*(light+.81*rim+.37*red),c.g*(light+.36*rim),c.b*(light+.22*rim+.071*red));
      uv.push(st.getX(j),st.getY(j));
    }
    for(const i of g.index.array)index.push(base+i);
  }
  function batch(name,map=null){
    const g=new T.BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    if(map)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    const o=new T.Mesh(g,new T.MeshBasicMaterial({map,vertexColors:true}));
    o.name=name;root.add(o);
    points=[];colors=[];index=[];uv=[];
  }
  const box=(x,y,z,w,h,d,c)=>add(new T.BoxGeometry(w,h,d),x,y,z,c,c!==shadow&&c!==black);
  const disc=(x,y,z,r,d,c,N=8)=>add(new T.CylinderGeometry(r,r,d,N).rotateX(Math.PI/2),x,y,z,c,c!==black);
  add(rounded(110,2,42,.82,true),0,71,0,0xffffff);
  batch('Padded instrument deck',finish(software,true));
  add(new T.BoxGeometry(107.8,61.6,39.8),0,39.2,0,0xffffff);
  batch('Black phenolic panels',finish(software,false));

  // Short locking casters. Tyres rest at the bottom of the case's bounds.
  for(const s of [-1,1])for(const t of [-1,1]){
    const x=46*s,z=13.7*t;
    box(x,8.15,z,9.3,.52,8.6,oxide);
    add(new T.CylinderGeometry(3.55,3.55,.65,12),x,7.56,z,steel,true);
    disc(x+s,3.25,z,3.25,3.44,black,16);
    for(const k of [-1,1]){
      disc(x+s,3.25,z+k*1.74,2.06,.17,oxide,12);
      add(new T.BoxGeometry(3.3,4.52,.49).rotateZ(.23*s),x+.57*s,5.08,z+k*2.08,steel,true);
      disc(x+s,3.25,z+k*2.44,.75,.41,edge,6);
    }
    for(const y of [10.98,67.43]){
      add(rounded(5.6,4.76,5.6,1.21),52.2*s,y,18.2*t,steel,true);
      disc(51.5*s,y,20.86*t,.33,.28,oxide);
    }
  }

  for(let side=0;side<4;side++){
    angle=side*Math.PI/2;
    const end=side%2!==0,w=end?39.8:107.8,z=end?53.9:19.9;
    const plate=(x,y,d,W,H,D,c)=>box(x,y,z+d,W,H,D,c);
    const pin=(x,y)=>disc(x,y,z+.59,.28,.22,edge);
    // Grooved extrusions around the lid seam, base and vertical edges.
    for(const [y,h,c] of [[9.55,2.26,oxide],[56.82,1.82,steel],[58.05,.64,black],[59.29,1.84,steel],[68.9,2.11,oxide]]){
      plate(0,y,.13,w+.56,h,.51,c);
      if(c!==black)plate(0,y+h/2-.24,.42,w+.78,.17,.08,edge);
    }
    for(const s of [-1,1]){
      plate(s*(w/2-.76),39.15,.18,2.27,57.4,.47,oxide);
      plate(s*(w/2-1.63),39.15,.47,.22,57,.15,steel);
      for(const h of [15,34,53,64])pin(s*(w/2-.82),h);
      if(!end)for(const x of [10,23,44])for(const h of [9.5,59.15,68.8])pin(x*s,h);
    }
    // Recessed plates with folding steel bail and black-grip handles.
    plate(0,36,.12,18.5,12,.46,oxide);
    plate(0,36,.4,16.9,10.43,.17,shadow);
    for(const s of [-1,1]){
      plate(6.6*s,38.66,.58,2.5,2.84,.41,steel);
      plate(6.24*s,36.57,.69,.79,4.92,.38,edge);
      plate(5.64*s,34.2,.69,1.89,.8,.42,steel);
      disc(6.24*s,39.16,z+.83,.44,.32,edge);
      for(const h of [30.74,41.27])pin(8.49*s,h);
    }
    add(new T.CylinderGeometry(.56,.56,10.64,8).rotateZ(Math.PI/2),0,34.18,z+.5,0x353039,true);
    if(end)continue;
    for(const x of [-34,34]){
      plate(x,58,.38,9,10.9,.26,steel);
      plate(x,58,.56,7.6,9.49,.18,shadow);
      if(side===0){
        plate(x,60.87,.71,4.42,2.74,.19,oxide);
        plate(x,58.74,.83,2.68,3.81,.26,steel);
        disc(x,56.04,z+.78,1.66,.31,oxide,12);
        plate(x,61.83,.88,4.14,.36,.19,edge);
        plate(x,58.44,.98,2.71,.42,.09,oxide);
        for(const s of [-1,1]){
          add(new T.BoxGeometry(2.42,1.31,.27).rotateZ(-s*.36),x+1.04*s,56.09,z+.95,edge,true);
          pin(x+3.89*s,53.35);pin(x+3.89*s,62.65);
        }
      }else{
        plate(x,58,.66,6.52,8.38,.22,oxide);
        add(new T.CylinderGeometry(.5,.5,6.69,8).rotateZ(Math.PI/2),x,58,z+.58,steel,true);
      }
    }
  }
  batch('Oxidised trim, ball corners, handles, catches and wheels');
  return root;
}
