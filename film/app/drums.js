// Fixed backline in centimetres. The riser's centre at floor level is the
// origin, and the perforated resonant head faces the front of the stage (+Z).
export function makeDrums(T) {
  const TAU=2*Math.PI, {sin,cos}=Math, V=T.Vector3;
  const metal=(name,color,roughness,metalness=0)=>{
    const m=new T.MeshStandardMaterial({color,roughness,metalness});
    m.name='Kit '+name;
    return m;
  };
  const black=metal('skirt',0x130e13,.93), deck=metal('deck',0x322124,.66);
  const rubber=metal('rubber',0x161318,.69), ebony=metal('ebony',0x100b10,.38);
  const lacquer=metal('scarlet lacquer',0xd51125,.24,.31);
  const burgundy=metal('cherry lacquer',0x911126,.31,.25);
  const tint=metal('tinted head',0x71221c,.33,.2);
  const silver=metal('chrome',0xe8e5e2,.17,.89), dark=metal('steel',0x696369,.25,.83);
  const brass=metal('brass',0xffb345,.22,.71), edge=metal('polished brass',0xffdf8d,.18,.76);
  const spark=metal('flakes',0xff9685,.24,.45), skin=metal('coated head',0xc2b7ac,.56);
  const root=new T.Group();
  root.name='Red drum kit and riser';
  function at(p,o,x,y,z){o.position.set(x,y,z);p.add(o);return o;}
  const group=(p,x,y,z,label)=>{const a=at(p,new T.Group(),x,y,z);a.name=label;return a;};
  const mesh=(p,g,m,x=0,y=0,z=0)=>at(p,new T.Mesh(g,m),x,y,z);
  const cube=new T.BoxGeometry();
  function box(p,m,x,y,z,w,h,d){
    const o=mesh(p,cube,m,x,y,z);o.scale.set(w,h,d);return o;
  }
  const barrels=new Map();
  function barrel(p,m,x,y,z,r,h,n=8,open=false){
    const k=open?-n:n;
    if(!barrels.has(k))barrels.set(k,new T.CylinderGeometry(1,1,1,n,1,open));
    const o=mesh(p,barrels.get(k),m,x,y,z);
    o.scale.set(r,h,r);return o;
  }
  const up=new V(0,1,0);
  function strut(p,m,a,b,r){
    const d=new V().fromArray(b).sub(new V().fromArray(a));
    const o=barrel(p,m,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,d.length(),7,true);
    o.quaternion.setFromUnitVectors(up,d.normalize());
    return o;
  }
  const ellipse=new T.SphereGeometry(1,10,5);
  function joint(p,m,x,y,z,r){
    const o=mesh(p,ellipse,m,x,y,z);o.scale.setScalar(r);return o;
  }
  box(root,black,0,1.56,0,26.98,3.12,14.98);
  box(root,deck,0,3.16,0,27,.08,15);
  box(root,ebony,0,.085,0,27,.17,15);
  const kit=group(root,0,3.2,0,'Hardware');
  // Tiny flakes are fixed to the painted shells, even in a reverse seek.
  function glitter(p,r,h,n){
    const positions=[];
    for(let i=0;i<n;i++){
      const a=i*2.39996323,y=((i*.71398731)%1-.5)*(h-.55);
      const size=.018+.024*((i*.82498)%1),R=r+.009;
      for(const [da,dy] of [[-1,-1],[1,-.5],[0,1.5]]){
        const t=a+size*da/r;
        positions.push(R*sin(t),y+size*dy,R*cos(t));
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.computeVertexNormals();mesh(p,g,spark);
  }
  function shell(p,r,h,n,isKick=false,red=lacquer){
    barrel(p,red,0,0,0,r,h,40,true);
    glitter(p,r,h,isKick?350:270);
    for(const side of [-1,1]){
      const y=side*h/2;
      if(!(isKick&&side===1))barrel(p,side>0?skin:tint,0,y,0,r-.02,.055,36);
      const hoop=mesh(p,new T.TorusGeometry(r,.102,6,40),silver,0,y+side*.065,0);
      hoop.rotation.x=Math.PI/2;
      barrel(p,isKick?burgundy:dark,0,y-side*.04,0,r+.04,.22,40,true);
      for(let j=0;j<n;j++){
        const a=TAU*(j+.5)/n,x=(r+.087)*sin(a),z=(r+.087)*cos(a);
        box(p,silver,x,y-side*.51,z,.17,.39,.19).rotation.y=a;
        barrel(p,silver,x,y-side*.17,z,.044,.51,6,true);
        barrel(p,dark,x,y+side*.058,z,.115,.12,6);
      }
    }
  }
  const kick=group(kit,-.35,3.99,1.54,'Bass drum');
  kick.rotation.x=Math.PI/2;
  shell(kick,3.78,5.7,10,true);
  const resonant=new T.Shape(),port=new T.Path();
  resonant.absarc(0,0,3.78,0,TAU,false);
  port.absarc(1.37,-.98,.735,0,TAU,true);
  resonant.holes.push(port);
  mesh(kick,new T.ShapeGeometry(resonant,24),ebony,0,2.9,0).rotation.x=-Math.PI/2;
  mesh(kick,new T.TorusGeometry(.736,.055,6,24),brass,1.37,2.927,.98).rotation.x=Math.PI/2;
  barrel(kick,brass,1.37,2.48,.98,.69,.07,24);
  barrel(kick,black,1.37,2.53,.98,.515,.045,24);
  box(kick,silver,0,2.935,2.99,.53,.035,.092);
  // A pair of spurs support the bass drum at its front hoop.
  for(const s of [-1,1]){
    const x=-.35+4.47*s;
    strut(kit,silver,[-.35+3.38*s,2.64,3.24],[x,.14,4.07],.082);
    barrel(kit,rubber,x,.12,4.07,.15,.24);
  }
  box(kit,dark,-.35,.17,-2.36,.74,.12,2.49).rotation.x=.095;
  strut(kit,silver,[-.35,.15,-1.7],[-.35,3.73,-1.54],.057);
  joint(kit,skin,-.35,3.8,-1.56,.212);

  function tripod(x,z,height,length,phase){
    const foot=group(kit,x,0,z,'Tripod');
    const knee=length*1.04;
    barrel(foot,dark,0,knee*.62,0,.103,knee*.91);
    barrel(foot,silver,0,(height+1.3)*.5,0,.079,height-1.3);
    for(const y of [knee,1,height*.61,height-.14]){
      barrel(foot,dark,0,y,0,.162,.2);
      box(foot,silver,.16,y,0,.25,.075,.09);
    }
    for(let j=0;j<3;j++){
      const a=phase+TAU*j/3,X=length*sin(a),Z=length*cos(a);
      strut(foot,silver,[0,knee,0],[X,.12,Z],.078);
      strut(foot,dark,[0,1,0],[X*.64,knee*.36+.078,Z*.64],.058);
      barrel(foot,rubber,X,.12,Z,.137,.24);
    }
    return foot;
  }
  const floorTom=group(kit,-5.24,5.14,1.25,'Floor tom');
  shell(floorTom,2.49,4.02,8);
  for(let i=0;i<3;i++){
    const a=TAU*i/3+.51,dx=sin(a),dz=cos(a);
    strut(floorTom,silver,[dx*2.61,-.77,dz*2.61],[dx*2.61,-4.14,dz*2.61],.07);
    strut(floorTom,silver,[dx*2.61,-4.14,dz*2.61],[dx*2.86,-5.05,dz*2.86],.082);
    barrel(floorTom,rubber,dx*2.86,-5.02,dz*2.86,.125,.24);
    joint(floorTom,dark,dx*2.57,-1.47,dz*2.57,.18);
  }
  const rack=group(kit,2.09,9.12,-.63,'Rack tom');
  rack.rotation.set(-.35,-.16,-.098);
  shell(rack,1.93,2.23,6);
  strut(kit,dark,[.03,7.63,.37],[.03,9.1,.37],.145);
  strut(kit,silver,[.03,9.1,.37],[.93,9.1,.09],.124);
  joint(kit,dark,.03,9.1,.37,.22);
  const snare=group(kit,3.99,6.12,-2.01,'Snare');
  snare.rotation.z=.049;
  shell(snare,2.08,1.35,8,false,burgundy);
  tripod(3.99,-2.01,4.79,1.87,.39);
  for(let i=0;i<3;i++){
    const a=TAU*i/3;
    strut(snare,dark,[0,-1.41,0],[2.12*sin(a),-.64,2.12*cos(a)],.117);
  }
  // Hi-hat and crashes have a thin turned lip and a raised central bell.
  function cymbal(x,y,z,r,tilt,roll,boom,hat=false){
    const height=y-.52-Math.abs(boom)*.89;
    tripod(x-boom,z-.25,height,2.55,.83);
    strut(kit,silver,[x-boom,height-.075,z-.25],[x,y-.35,z],.085);
    joint(kit,dark,x-boom,height-.1,z-.25,.145);
    const head=group(kit,x,y,z,hat?'Hi-hat':'Crash');
    head.rotation.set(tilt,0,roll);
    const meridian=[
      [.02,.105],[.125,.099],[.228,.052],[.51,.031],[.995,-.006],
      [1,.009],[.515,.056],[.246,.077],[.16,.124],[.02,.134]
    ].map(([a,b])=>new T.Vector2(a*r,b*r));
    const metalwork=new T.LatheGeometry(meridian,36);
    mesh(head,metalwork,brass);
    mesh(head,new T.TorusGeometry(r,.028,5,36),edge).rotation.x=Math.PI/2;
    if(hat)mesh(head,metalwork,brass,0,-.15,0).rotation.x=Math.PI;
    barrel(head,rubber,0,r*.145,0,.17,.175);
    barrel(head,dark,0,.08,0,.056,r*.315+.88);
    box(head,silver,0,r*.145+.134,0,.31,.106,.08);
  }
  cymbal(-7.3,12.03,.66,3.03,-.155,-.149,1.25);
  cymbal(-4.06,8.92,4.14,3.03,-.088,-.049,2.94);
  cymbal(6.43,12.24,.71,2.75,.171,.089,.03);
  cymbal(8.68,10.48,-1.76,2.01,-.062,.026,0,true);
  return root;
}
