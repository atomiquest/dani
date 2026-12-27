// Fixed backline. +Y is up. +Z points out through the front grille.
// The local origin of every prop is its footprint on the stage.
function kit(T, label) {
  const group = new T.Group();
  group.name = label;
  const mat = (name, color, roughness, metalness = 0) =>
    new T.MeshStandardMaterial({ name, color, roughness, metalness });
  function add(name, geo, material, x=0, y=0, z=0) {
    const mesh = new T.Mesh(geo,material);
    mesh.name = name;
    mesh.position.set(x,y,z);
    group.add(mesh);
    return mesh;
  }
  const box = (name, material, x,y,z, w,h,d) =>
    add(name,new T.BoxGeometry(w,h,d),material,x,y,z);
  function cyl(name, material, x,y,z, top,bot,h, n=10) {
    return add(name,new T.CylinderGeometry(top,bot,h,n),material,x,y,z);
  }
  return { group,mat,add,box,cyl };
}

// The raised insignia uses a single ribbon on each grille. The audience never
// gets close enough to resolve the thickness of individual strokes.
export function script(T) {
  const paths = [
    // M
    [[3,5],[1,3],[1,1.9],[2.5,.65],[4,.75],[6,2],[9,6],[12,11],[14.5,15.8],[10,1],[20.6,15.8],[17,5],[16.4,1.9],[17,.6],[19,1],[21,3]],
    // a
    [[25.9,6.6],[25,7.4],[23.4,7],[21.5,5],[20.3,2.4],[20.6,.9],[22,.55],[24.4,2.6],[27,7.6],[25,2],[25.3,.7],[27.2,1.4],[30.5,5.6]],
    // r
    [[29.7,4.7],[31.7,9],[31,9.7],[30,8.5],[30.6,7.2],[33.5,6.5],[31.4,2.4],[31.2,1.1],[32.5,.6],[34.6,2],[39.4,7.6]],
    // s
    [[39.5,7.6],[38.3,3.8],[38.1,2.2],[37,1],[35,.8],[34.2,1.8],[35.3,2.5],[37,.9],[39,.9],[41.4,3.3]],
    // h
    [[45.9,13.3],[39.8,.45],[43.5,5.5],[46.3,7.3],[47.4,6.6],[45.3,2.3],[45.3,1],[46.3,.6],[48.5,2.4]],
    // a
    [[54,6.8],[53,7.4],[51.6,7.1],[49.1,4.9],[48.3,2],[48.5,.9],[50,.55],[52.3,2.6],[55,7.5],[53,2.3],[53.5,.8],[55,.9],[57,3.1]],
    // ll
    ...[0,5.6].map(dx=>[[56,1.9],[60.6,6.5],[63,10.7],[63,12.7],[62,12.8],[60.1,10.9],[57.5,6.2],[55.9,2.3],[56.1,1],[57,.5],[59,1.1],[61.5,3.4]].map(([x,y])=>[x+dx,y]))
  ];
  const xyz=[], index=[];
  for(const path of paths){
    const base=xyz.length/3;
    for(let i=0;i<path.length;i++){
      const [x,y]=path[i], prev=path[Math.max(0,i-1)], next=path[Math.min(path.length-1,i+1)];
      const dx=next[0]-prev[0],dy=next[1]-prev[1];
      const half=(i===0||i===path.length-1 ? .69 : 1.04)/Math.hypot(dx,dy);
      for(const side of [1,-1])xyz.push((x-34.3-side*dy*half)*.044,(y-8+side*dx*half)*.044,.06);
      const a=base+i*2;
      if(i)index.push(a-2,a-1,a,a-1,a+1,a);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function makeStack(T) {
  const {group,mat,add,box,cyl}=kit(T,'Black amplifier stack');
  const vinyl=mat('Black tolex',0x1d1b20,.59,.09),
    rubber=mat('Corner protectors',0x100f12,.71),
    grille=mat('Woven speaker cloth',0x17141a,.93),
    piping=mat('Aged cream piping',0xbb925c,.35,.36),
    trim=mat('Metal trim',0x71646b,.33,.74),
    ivory=mat('Raised ivory script',0xfff1de,.34,.11),
    brass=mat('Anodized gold fascia',0xd09649,.27,.68),
    bright=mat('Knob caps',0xffde8d,.3,.64),
    red=mat('Pilot light',0xff3411,.29,.12);
  const badge=script(T);
  // The trim and baffle are in relief on the solid cabinet.
  function rim(name,material,cy,w,h,lip,z){
    const pos=[],idx=[];
    for(const inset of [0,lip]){
      for(let j=0;j<4;j++)pos.push((j===0||j===3?1:-1)*(w/2-inset),
                                       cy+(j<2?1:-1)*(h/2-inset),z);
    }
    for(let i=0;i<4;i++){const j=(i+1)%4;idx.push(i,j,4+i,j,4+j,4+i);}
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setIndex(idx);geo.computeVertexNormals();
    add(name,geo,material);
  }
  for(const y of [.12,7.03]){
    const cy=y+3.39;
    box('Speaker cabinet',vinyl,0,cy,-.135,7.44,6.78,3.33);
    box('Recessed grille',grille,0,cy,1.54,7.14,6.48,.06);
    rim('Front lip',rubber,cy,7.44,6.78,.17,1.64);
    rim('Grille piping',piping,cy,7.09,6.43,.058,1.618);
    add('Marshall badge',badge,ivory,0,cy+.12,1.57);
    for(const s of [-1,1]){
      box('Foot',rubber,s*3.08,y-.06,0,.55,.12,3);
      // Flush side handles on the road cabinets.
      box('Recessed handle',rubber,s*3.72,cy+.28,-.18,.026,1.30,1.53);
      box('Side grip',trim,s*3.73,cy+.36,-.18,.04,.16,1.15);
    }
  }
  for(const x of [-2.7,2.7])box('Head foot',rubber,x,13.88,0,.61,.14,2.05);
  box('Valve head',vinyl,0,15.255,.14,7.4,2.61,2.70);
  rim('Head bezel',rubber,15.255,7.40,2.61,.17,1.606);
  box('Head grille',grille,0,15.58,1.5,7.08,1.62,.08);
  rim('Head piping',piping,15.58,7.065,1.61,.05,1.596);
  add('Marshall badge',badge,ivory,0,15.57,1.54).scale.set(.91,.91,1);
  box('Carry strap',rubber,0,16.71,.15,2.3,.18,.32);
  for(const x of [-1.17,1.17])box('Strap clip',trim,x,16.65,.15,.41,.18,.40);
  box('Gold control strip',brass,0,14.438,1.52,6.91,.56,.11);
  const dial=(name,m,x,y,z,r)=>add(name,new T.CircleGeometry(r,7),m,x,y,z);
  for(let i=0;i<7;i++){
    const x=-1.98+.59*i;
    dial('Knob skirt',rubber,x,14.43,1.635,.174);
    dial('Knob face',bright,x,14.43,1.69,.124);

  }
  for(const x of [2.28,2.77]){
    const y=14.44;
    dial('Socket bezel',trim,x,y,1.595,.12);
    dial('Socket',rubber,x,y,1.632,.075);
  }
  for(const x of [-3.17,-2.83])box('Rocker',rubber,x,14.43,1.65,.225,.347,.167);
  dial('Red pilot',red,-2.5,14.44,1.608,.089);
  return group;
}

export function makeMic(T){
  const {group,mat,add,cyl}=kit(T,'Vocal microphone');
  const iron=mat('Stand enamel',0x201c22,.28,.5),
    rubber=mat('Cable',0x151317,.66),
    satin=mat('Mic barrel',0x28252c,.4,.44),
    collar=mat('Brushed nickel',0xbba99b,.24,.81),
    mesh=mat('Dark wire grille',0x675c57,.42,.71);
  cyl('Floor stand foot',rubber,0,.055,0,1.12,1.12,.11,32);
  cyl('Weighted base',iron,0,.144,0,.96,1.12,.12,32);
  cyl('Round flange',iron,0,.27,0,.31,.52,.16,24);
  cyl('Base socket',iron,0,.50,0,.205,.28,.40,18);
  cyl('Column',iron,0,4.7,0,.10,.10,8.25,12);
  cyl('Clutch',iron,0,8.83,0,.151,.166,.61,16);
  for(const y of [8.52,9.14,14.93])cyl('Bright ring',collar,0,y,0,.138,.138,.07,14);
  cyl('Extension',iron,0,12.04,0,.074,.074,6.02,12);
  cyl('Mic clip',rubber,0,15.18,0,.21,.157,.42,14);
  const axis=new T.Vector3(.84,.24,.49).normalize();
  const pivot=new T.Vector3(0,15.45,0);
  const stem=(label,m,t,r1,r2,h,n=9)=>{
    const part=cyl(label,m,0,0,0,r1,r2,h,n);
    part.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis);
    part.position.copy(pivot).addScaledVector(axis,t);
  };
  stem('XLR barrel',iron,-1.02,.108,.095,.47);
  stem('Cable strain relief',rubber,-1.33,.092,.057,.21);
  stem('Handle',satin,-.12,.185,.126,1.43);
  stem('Clamp',rubber,0,.208,.208,.31);
  stem('Ferrule',collar,.585,.20,.184,.078);
  stem('Basket base',mesh,.701,.256,.198,.18);
  stem('Basket',mesh,.85,.247,.257,.16);
  stem('Grille band',iron,.861,.27,.27,.057);
  stem('Basket cap',mesh,.993,.151,.248,.14);
  const cord=[
    [-1.19,15.11,-.70],[-1.40,14.78,-.82],[-1.03,13.68,-.58],[-.13,12.55,-.16],
    [.09,10,-.12],[.03,6.6,-.16],[-.11,4.3,-.12],[-.18,.77,-.32],[-.50,.32,-.90],
    [-1,.039,-1.34],[-2.5,.039,-1.69],[-3.31,.039,-2.62],[-2.92,.039,-3.93],
    [-.95,.039,-5.1],[.22,.039,-6.7],[.35,.039,-9.6]
  ];
  const curve=new T.CatmullRomCurve3(cord.map(p=>new T.Vector3(...p)));
  const g=new T.TubeGeometry(curve,52,.037,4,false),pos=g.attributes.position;
  for(let i=0;i<pos.count;i++)pos.setY(i,Math.max(0,pos.getY(i)));
  add('XLR cable',g,rubber);
  return group;
}
