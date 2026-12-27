// The short rig at stage left. Cabinet footprint 92 × 44 cm, total height
// 110 cm. Two baked face maps and two batches for the case and hardware.
import * as T from 'three';
const controls=[-14,-7.8,-1.6,4.6,10.8,17,24.5];
const tau=2*Math.PI;
function surface(w,h,s,paint){
  const c=document.createElement('canvas');
  c.width=w*s;c.height=h*s;
  const g=c.getContext('2d',{alpha:false});
  g.scale(s,s);g.translate(w/2,h/2);
  const fill=(col,x,y,W,H)=>{g.fillStyle=col;g.fillRect(x,y,W,H)};
  let seed=1762;
  const dice=()=>(seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  paint(g,fill,dice);
  const t=new T.CanvasTexture(c);
  t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  return t;
}

function fabric(software){
  return surface(86,92,software?6:12,(g,fill,dice)=>{
    fill('#222126',-43,-46,86,92);
    for(const x of [-20.25,20.25])for(const y of [-23.8,16.9]){
      const cone=g.createRadialGradient(x+2,y-2,0,x,y,19.65);
      for(const [a,c] of [[0,'#383335'],[.18,'#18161c'],[.26,'#07070a'],[.29,'#1b191e'],
        [.67,'#100e14'],[.79,'#09090b'],[.82,'#252328'],[.87,'#0d0a11'],[.93,'#09080b'],[1,'#222126']])
        cone.addColorStop(a,c);
      fill(cone,x-20,y-20,40,40);
      for(let i=0;i<8;i++){
        const a=tau*(i+.5)/8;
        fill('#0e0a0e',x+19*Math.sin(a)-.46,y+19*Math.cos(a)-.46,.92,.92);
      }
    }
    for(const x of [-20,20]){
      fill('#09070d',x-17,39,34,4.5);
      fill('#15141a',x-17,42.85,34,.65);
    }
    // A close basket weave. Use scattered threads without repeating lines
    // on the fallback rasterizer as it does not support mip filters.
    if(software){
      fill('#aca89b12',-43,-46,86,92);
      for(let i=0;i<13200;i++)fill('#fff7e713',86*dice()-43,92*dice()-46,.27,.12);
    }else{
      const step=.35;
      for(let i=0;i<246;i++)fill(i%5?'#92867825':'#99887838',i*step-43,-46,.113,92);
      for(let j=0;j<263;j++){
        fill('#c1a5811a',-43,j*step-46,86,.092);
        for(let i=j%2;i<246;i+=2)fill('#eddeb020',i*step-43,j*step-46,.12,.17);
      }
    }
    const shade=g.createLinearGradient(0,-46,0,46);
    for(const [a,c] of [[0,'#030304ed'],[.05,'#06030725'],[.5,'#03030708'],[.98,'#09041262'],[1,'#000c']])
      shade.addColorStop(a,c);
    fill(shade,-43,-46,86,92);
  });
}

function panel(software){
  return surface(86,8,software?9:18,(g,fill,dice)=>{
    const steel=g.createLinearGradient(-43,-3,43,4);
    for(const [a,c] of [[0,'#636d76'],[.17,'#b2baad'],[.36,'#748597'],[.57,'#bbc3c1'],[.92,'#677892'],[1,'#a4a89e']])
      steel.addColorStop(a,c);
    fill(steel,-43,-4,86,8);
    for(let i=0;i<640;i++)fill(i%2?'#fff5d918':'#1909221a',86*dice()-43,8*dice()-4,2+12*dice(),.05);
    fill('#172333',-43,-3.67,86,.94);
    fill('#182333',-43,2.7,86,.65);
    for(const x of controls){
      const halo=g.createRadialGradient(x,.5,1.4,x,.5,2.66);
      halo.addColorStop(0,'#140716bf');halo.addColorStop(1,'#27111700');
      fill(halo,x-2.7,-2.5,5.4,5.4);
      for(let i=-5;i<=5;i++){
        g.save();g.translate(x,0);g.rotate(i*.444);
        fill('#111122',-.075,-2.42,.15,i%5?.4:.64);g.restore();
      }
    }
    // Warm incandescent analog meter and a stationary needle.
    fill('#0b1017',-31.4,-3.19,12.8,6.38);
    const meter=g.createRadialGradient(-25,1.5,.4,-25,-.4,6);
    meter.addColorStop(0,'#fff5c3');meter.addColorStop(.64,'#ffd174');meter.addColorStop(1,'#b77535');
    fill(meter,-30.8,-2.62,11.6,5.24);
    g.save();g.translate(-25,5.8);
    for(let i=-8;i<=8;i++){
      g.save();g.rotate(i*.08);
      fill(i>4?'#b32c0a':'#533828',-.057,-7.63,.114,i%4?.49:.9);g.restore();
    }
    g.rotate(.22);fill('#a02209',-.075,-7.4,.15,4.2);g.restore();
    fill('#ffffff31',-30.8,-2.62,11.6,1.42);
    const light=g.createRadialGradient(31,0,.4,31,0,3.8);
    light.addColorStop(0,'#ff4328');light.addColorStop(1,'#ef200800');
    fill(light,27,-4,8,8);
  });
}

export function bassRig(software=false){
  const root=new T.Group();root.name='Stage left · vintage bass cabinet';
  const face=(name,w,h,y,z,map)=>{
    const o=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
    o.name=name;o.position.set(0,y,z);root.add(o);
  };
  face('Four fifteen-inch speakers',86,92,50.4,22.17,fabric(software));
  face('Brushed aluminium panel',86,8,104.9,20.22,panel(software));
  const black=0x100d13,silver=0xccbfac,trim=0x877b72,ink=0x19161c;
  let xyz=[],rgb=[],uv=[],ix=[];
  // Bake a wide overhead softbox, the curtain rim and the pink stage
  // bounce into local vertex colors, including the bevels on the case.
  function add(g,x,y,z,tint,metal=false){
    const c=new T.Color(tint),{position:p,normal:n,uv:st}=g.attributes,offset=xyz.length/3;
    for(let i=0;i<p.count;i++){
      const a=n.getX(i),b=n.getY(i),d=n.getZ(i);
      const key=Math.max(0,.37*a+.81*b+.45*d);
      const rim=Math.max(0,-.8*a+.33*b-.59*d);
      const glint=metal ? .36+.36*key+1.23*Math.pow(Math.max(0,.64*b+.76*d),8)+.39*Math.sin(12*a+9*b+3*d)**2 : .52+1.37*key;
      xyz.push(x+p.getX(i),y+p.getY(i),z+p.getZ(i));
      rgb.push(c.r*(glint+1.3*rim+.42*Math.max(0,-b)),c.g*(glint+.54*rim),c.b*(glint+.2*rim));
      if(st)uv.push(st.getX(i),st.getY(i));
    }
    for(const j of g.index.array)ix.push(offset+j);
  }
  function batch(name,map=null){
    const geo=new T.BufferGeometry();
    geo.setIndex(ix);
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    if(map)geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    const o=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,map}));
    o.name=name;root.add(o);
    xyz=[];rgb=[];uv=[];ix=[];
  }
  const box=(x,y,z,w,h,d,c,metal)=>add(new T.BoxGeometry(w,h,d),x,y,z,c,metal);
  const dial=(x,y,z,r,h,c,metal=false,n=12)=>add(new T.CylinderGeometry(r,r,h,n).rotateX(Math.PI/2),x,y,z,c,metal);
  const vinyl=surface(64,64,software?4:8,(g,fill,dice)=>{
    fill('#dedede',-32,-32,64,64);
    for(let i=0;i<18000;i++)fill(i%3?'#1f0e2d45':'#fff3d989',64*dice()-32,64*dice()-32,.12+.59*dice(),.23);
  });
  // Recess the wood behind the cloth and fascia to retain depth precision
  // when the camera is close to the strings, metres away from the backline.
  function shell(y,w,h,d,panelHeight,col){
    const g=new T.BoxGeometry(w,h,d,3,3,1),p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const X=p.getX(i),Y=p.getY(i),Z=p.getZ(i);
      const innerX=Math.abs(X)<w*.4,innerY=Math.abs(Y)<h*.4;
      p.setXYZ(i,innerX?Math.sign(X)*42.5:X,innerY?Math.sign(Y)*(panelHeight/2-.4):Y,
        innerX&&innerY&&Z>0?Z-1.6:Z);
    }
    add(g,0,y,0,col);
  }
  shell(50.4,92,97.2,44,92,0x211e24);
  shell(104.9,91,10.2,40,8,0x201e26);
  batch('Black pebbled road case',vinyl);
  for(const s of [-1,1]){
    box(0,50.4+s*46,22.34,86.6,.6,.62,0xc0ad8e,true);
    box(s*43,50.4,22.34,.6,92,.62,0xc0ad8e,true);
    box(s*37,.9,0,8,1.8,38,black);
    box(s*37,99.4,0,6,.8,31,black);
    box(s*46,59,0,.3,17,23,black);
    box(s*46.21,59,0,.3,2.52,20,trim,true);
    box(s*46.38,59,0,.35,1.87,17,ink);
    box(s*43.45,104.9,20.31,1,8.5,.69,silver,true);
    for(const d of [-1,1]){
      for(const t of [-1,1]){
        const y=50.4+t*46.14;
        box(s*43.57,y,d*22.25,5.5,4.84,.77,trim,true);
        box(s*46.04,y,d*19.69,.55,4.84,4.82,silver,true);
        box(s*43.57,50.4+t*48.67,d*19.69,5.5,.53,5.1,silver,true);
        dial(s*42.15,y,d*22.78,.41,.32,ink,false,8);
        dial(s*42.15,y,d*22.98,.25,.13,silver,true,8);
      }
      box(s*44.86,104.9,d*17.82,1.5,10.35,4.48,trim,true);
    }
    for(let i=0;i<12;i++)box(s*(21.6+i*1.35),110.06,0,.69,.14,18,0x070609);
  }
  for(const x of [-38.4,-34.2]){
    dial(x,104.9,20.47,1.11,.47,ink);
    dial(x,104.9,20.85,.94,.46,silver,true,6);
    dial(x,104.9,21.13,.53,.2,black);
  }
  controls.forEach((x,i)=>{
    const a=[.12,-.75,.29,.88,-.25,-.62,.45][i];
    dial(x,104.9,20.54,1.78,.49,black);
    dial(x,104.9,21.52,1.48,1.65,0x242126);
    dial(x,104.9,22.39,1.21,.23,silver,true);
    add(new T.BoxGeometry(.21,1.19,.1).rotateZ(-a),x+.81*Math.sin(a),104.9+.81*Math.cos(a),22.56,ink);
  });
  for(const x of [36,40]){
    box(x,104.9,20.54,2.86,4.44,.78,black);
    add(new T.BoxGeometry(1.95,3.46,.91).rotateX(.27),x,104.9,21.04,x===40?0xd11e0c:0x322d37);
  }
  dial(31,104.9,20.62,1.18,.79,silver,true);
  dial(31,104.9,21.12,.9,.42,0xff3d0a);
  dial(30.87,105.15,21.36,.42,.14,0xffe6a1);
  // A short speaker lead links the head to the cabinet on the back.
  box(0,76,-22.2,12,8,.6,black);
  for(const [x,y,z] of [[-13,104.9,-20],[0,76,-22.5]]){
    dial(x,y,z-.32,1.24,.63,trim,true);
    dial(x,y,z-2,.82,3.31,ink);
  }
  const lead=[[-13,104.9,-23],[-13,104,-27],[-12.6,100,-28],[-10,80,-29],[-6,70,-29],[-.65,72,-28],[0,76,-25.5]];
  add(new T.TubeGeometry(new T.CatmullRomCurve3(lead.map(p=>new T.Vector3(...p))),26,.48,6),0,0,0,black);
  batch('Nickel corner guards, piping, speaker lead and controls');
  return root;
}
