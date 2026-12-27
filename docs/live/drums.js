// Fixed backline in centimetres. The riser's centre at floor level is the
// origin, and the perforated resonant head faces the front of the stage (+Z).
export function makeDrums(T,software=false) {
  const TAU=2*Math.PI, {sin,cos}=Math, V=T.Vector3;
  const metal=(name,color,roughness,metalness=0)=>{
    const m=new T.MeshStandardMaterial({color,roughness,metalness});
    m.name='Kit '+name;
    return m;
  };
  const black=metal('skirt',0x130e13,.93), deck=metal('deck',0x442729,.79);
  const rubber=metal('rubber',0x161318,.69), ebony=metal('ebony',0x100b10,.38);
  const lacquer=metal('scarlet lacquer',0xc50822,.17,.28);
  const burgundy=metal('cherry lacquer',0x88081d,.22,.21);
  const tint=metal('tinted head',0x71221c,.33,.2);
  const silver=metal('chrome',0xe8e5e2,.17,.89), dark=metal('steel',0x696369,.25,.83);
  const brass=metal('brass',0xeaaa51,.22,.71), edge=metal('polished brass',0xffdf8d,.18,.76);
  const spark=metal('flakes',0xff9685,.24,.45), skin=metal('coated head',0xded2c0,.56);
  const felt=metal('felt',0x2e2429,.96),leather=metal('leather',0x211c23,.48);
  const wood=metal('hickory',0xe8b87f,.49);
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
  function barrel(p,m,x,y,z,r,h,n=6,open=false){
    const k=open?-n:n;
    if(!barrels.has(k))barrels.set(k,new T.CylinderGeometry(1,1,1,n,1,open));
    const o=mesh(p,barrels.get(k),m,x,y,z);
    o.scale.set(r,h,r);return o;
  }
  const up=new V(0,1,0);
  function strut(p,m,a,b,r){
    const d=new V().fromArray(b).sub(new V().fromArray(a));
    const o=barrel(p,m,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,d.length(),5,true);
    o.quaternion.setFromUnitVectors(up,d.normalize());
    return o;
  }
  const ellipse=new T.SphereGeometry(1,6,4);
  function joint(p,m,x,y,z,r){
    const o=mesh(p,ellipse,m,x,y,z);o.scale.setScalar(r);return o;
  }
  function turned(p,m,x,y,z,profile,steps){
    return mesh(p,new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),steps),m,x,y,z);
  }
  function ring(p,m,x,y,z,r,thick,n=36){
    const o=mesh(p,new T.TorusGeometry(r,thick,4,n),m,x,y,z);
    o.rotation.x=Math.PI/2;return o;
  }
  box(root,black,0,1.56,0,26.98,3.12,14.98);
  box(root,deck,0,3.155,0,27,.07,15);
  // Fixed occlusion is baked into the stage mesh once. Values are local
  // brightness factors on each surface, independent of the current view.
  function shade(g,fn){
    const v=g.attributes.position,l=new Float32Array(v.count);
    for(let i=0;i<v.count;i++)l[i]=fn(v.getX(i),v.getY(i),v.getZ(i),i);
    g.setAttribute('shade',new T.BufferAttribute(l,1));return g;
  }
  const gaussian=(x,y)=>Math.exp(-x*x-y*y);
  const feet=[];
  const carpet=new T.PlaneGeometry(27,15,software?26:76,software?14:42).rotateX(-Math.PI/2);
  mesh(root,carpet,deck,0,3.2,0);
  box(root,ebony,0,.085,0,27,.17,15);
  const kit=group(root,0,3.2,0,'Hardware');
  // Tiny flakes are fixed to the painted shells, even in a reverse seek.
  function glitter(p,r,h,n){
    const positions=[];
    for(let i=0;i<n;i++){
      const a=i*2.39996323,y=((i*.71398731)%1-.5)*(h-.55);
      const size=.014+.025*((i*.82498)%1),R=r+.009;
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
    const steps=software?18:isKick?64:40;
    const cylinder=new T.CylinderGeometry(r,r,h,steps,software?2:8,true);
    mesh(p,shade(cylinder,(x,y,z)=>{
      const v=y/h*2, lip=1-.39*v**6;
      // Along the top of the kick the rack toms cast two soft shadows.
      const shade=isKick ? .57*gaussian(x*.37,(y+1.79)*.56)*Math.max(0,-z/r):0;
      return lip*(1-shade);
    }),red);
    if(!software){
      glitter(p,r,h,isKick?210:165);
      // Brass maker's cartouche between the two front lugs.
      if(!isKick){
        box(p,edge,0,.03,r+.012,.51,.245,.052);
        box(p,ebony,0,.03,r+.048,.39,.148,.025);
        box(p,silver,0,.03,r+.073,.25,.034,.022);
      }
    }
    for(const side of [-1,1]){
      const y=side*h/2;
      if(side<0)barrel(p,tint,0,y,0,r-.02,.055,steps);
      else if(!isKick){
        // Worn coating, radial depression beneath the rim, and shadows of
        // the hickory sticks resting on the snare.
        const head=new T.RingGeometry(0,r-.01,steps,software?3:9).rotateX(-Math.PI/2);
        mesh(p,shade(head,(x,y,z)=>{
          const u=Math.hypot(x,z)/r;
          const marks=.115*gaussian((x-.27)*1.85,(z+.17)*1.9);
          const sticks=p.name==='Snare' ? .41*gaussian((x*.887-z*.462-.051)*3.81,0):0;
          return .96-.416*u**14-marks-sticks+.025*sin(x*23+z*13);
        }),skin,0,y+.024,0);
      }
      barrel(p,isKick?burgundy:dark,0,y-side*.04,0,r+.04,.22,steps,true);
      if(software)ring(p,silver,0,y+side*.065,0,r,.097,steps);
      else{
        // Pressed steel flange, rolled edge and a narrow polished shoulder.
        const rim=[[r-.055,-.16],[r+.04,-.16],[r+.08,-.12],[r+.092,-.008],
          [r+.134,.006],[r+.136,.051],[r+.045,.082],[r+.043,.113],[r-.018,.127],[r-.068,.084]];
        turned(p,silver,0,y,0,side===1?rim:rim.map(([a,b])=>[a,-b]).reverse(),steps);
        barrel(p,burgundy,0,y-side*.192,0,r+.008,.08,steps,true);
      }
      for(let j=0;j<n;j++){
        const a=TAU*(j+.5)/n,x=(r+.128)*sin(a),z=(r+.128)*cos(a);
        const lug=group(p,x,y,z,'Claw and tension rod');lug.rotation.y=a;
        const span=Math.min(.91,h*.345);
        box(lug,dark,0,-side*span,-.057,.196,.37,.172);
        box(lug,silver,0,-side*span,.021,.163,.325,.125);
        barrel(lug,silver,0,-side*span*.45,.042,.044,span*.92,software?4:6,true);
        barrel(lug,silver,0,side*.098,.029,.081,.132,software?4:6);
        if(!software){
          barrel(lug,dark,0,side*.027,.029,.105,.068,8,true);
          barrel(lug,silver,0,-side*(span-.155),.04,.081,.20,6,true);
          box(lug,isKick?dark:silver,0,side*.036,-.049,.216,.074,.265);
          if(isKick)box(lug,silver,0,side*.103,-.113,.186,.095,.159);
        }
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
  const front=mesh(kick,new T.ShapeGeometry(resonant,24),ebony,0,2.9,0);
  front.rotation.x=-Math.PI/2;
  front.name='Resonant head';
  const {position,uv}=front.geometry.attributes;
  for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i)/7.56,.5+position.getY(i)/7.56);
  mesh(kick,new T.TorusGeometry(.736,.055,6,24),brass,1.37,2.927,.98).rotation.x=Math.PI/2;
  barrel(kick,brass,1.37,2.48,.98,.69,.07,24);
  barrel(kick,black,1.37,2.53,.98,.515,.045,24);
  box(kick,silver,0,2.935,2.99,.53,.035,.092);
  // A pair of spurs support the bass drum at its front hoop.
  for(const s of [-1,1]){
    const x=-.35+4.47*s;
    const anchor=group(kit,-.35+3.54*s,2.72,3.24,'Spur bracket');
    anchor.rotation.z=s*1.221;
    barrel(anchor,dark,0,0,0,.307,.248,8);
    barrel(anchor,silver,0,-.128,0,.241,.15,8);
    barrel(anchor,dark,0,-.218,0,.119,.101,6);
    strut(kit,silver,[-.35+3.38*s,2.64,3.24],[x,.14,4.07],.082);
    barrel(kit,rubber,x,.12,4.07,.15,.24);
    feet.push([x,4.07]);
  }
  // Shared pedal mechanism. The chain runs from the raised toe to the cam.
  function pedal(x,z,yaw,hat){
    const p=group(kit,x,0,z,hat?'Hi-hat foot controller':'Bass pedal');
    p.rotation.y=yaw;
    box(p,rubber,0,.049,-1.02,.91,.095,2.52);
    box(p,dark,0,.124,-2.085,.84,.14,.42);
    const board=group(p,0,.335,-1.036,'Pedal board');
    board.rotation.x=-.19;
    box(board,silver,0,0,0,.663,.102,1.93);
    if(!software){
      box(board,ebony,0,.064,0,.457,.035,1.61);
      for(let i=0;i<8;i++)box(board,dark,0,.094,-.623+i*.179,.369,.047,.058);
    }
    for(const s of [-1,1]){
      box(p,dark,s*.39,.82,0,.132,1.49,.32);
      box(p,silver,s*.39,.67,-.168,.064,1.1,.053);
    }
    barrel(p,silver,0,1.52,0,.116,1.11,8).rotation.z=Math.PI/2;
    barrel(p,ebony,0,1.52,0,.236,.245,10).rotation.z=Math.PI/2;
    box(p,dark,0,1.03,-.21,.124,1.01,.07);
    if(!software)for(let i=0;i<9;i++){
      barrel(p,silver,0,.644+i*.102,-.21,.025,.173,5,true).rotation.z=Math.PI/2;
    }
    if(!hat){
      strut(p,silver,[0,1.52,0],[0,3.8,.18],.057);
      barrel(p,skin,0,3.8,.22,.265,.334,12).rotation.x=Math.PI/2;
      barrel(p,ebony,0,3.8,.038,.193,.083,10).rotation.x=Math.PI/2;
    }
  }
  pedal(-.35,-1.75,0,false);

  function tripod(x,z,height,length,phase){
    const foot=group(kit,x,0,z,'Tripod');
    const knee=length*1.04;
    barrel(foot,dark,0,knee*.62,0,.103,knee*.91);
    barrel(foot,silver,0,(height+1.3)*.5,0,.079,height-1.3);
    for(const y of [knee,1,height*.61,height-.14]){
      barrel(foot,dark,0,y,0,.162,.2);
      box(foot,silver,.16,y,0,.25,.075,.09);
      if(!software){
        barrel(foot,silver,0,y-.103,0,.153,.045,10,true);
        box(foot,silver,.297,y,0,.08,.105,.298);
      }
    }
    for(let j=0;j<3;j++){
      const a=phase+TAU*j/3,X=length*sin(a),Z=length*cos(a);
      strut(foot,silver,[0,knee,0],[X,.12,Z],.078);
      strut(foot,dark,[0,1,0],[X*.64,knee*.36+.078,Z*.64],.058);
      barrel(foot,rubber,X,.12,Z,.137,.24);
      feet.push([x+X,z+Z]);
      if(!software){
        strut(foot,dark,[X*.94,.12+knee*.06,Z*.94],[X,.12,Z],.112);
        barrel(foot,dark,X*.64,knee*.36+.078,Z*.64,.112,.185);
      }
    }
    return foot;
  }
  // Adjustable throne facing the kick, with a folded seam around the seat.
  const throne=tripod(-.12,-5.29,5.64,1.84,.142);
  throne.name='Drum throne';
  barrel(throne,dark,0,5.63,0,1.47,.159,software?14:32);
  barrel(throne,silver,0,5.285,0,.233,.53,10);
  turned(throne,leather,0,5.67,0,[[0,0],[1.68,0],[1.89,.081],[1.97,.242],[1.95,.743],[1.82,.886],[1.63,.93],[0,.933]],software?14:36);
  if(!software)ring(throne,ebony,0,6.35,0,1.955,.031);
  const floorTom=group(kit,-6.95,5.14,.36,'Floor tom');
  shell(floorTom,2.49,4.02,8);
  for(let i=0;i<3;i++){
    const a=TAU*i/3+.51,dx=sin(a),dz=cos(a);
    strut(floorTom,silver,[dx*2.61,-.77,dz*2.61],[dx*2.61,-4.14,dz*2.61],.07);
    strut(floorTom,silver,[dx*2.61,-4.14,dz*2.61],[dx*2.86,-5.05,dz*2.86],.082);
    barrel(floorTom,rubber,dx*2.86,-5.02,dz*2.86,.125,.24);
    feet.push([floorTom.position.x+dx*2.86,floorTom.position.z+dz*2.86]);
    joint(floorTom,dark,dx*2.57,-1.47,dz*2.57,.18);
  }
  const rack=group(kit,2.09,9.41,-.63,'Rack tom');
  rack.rotation.set(-.35,-.16,-.098);
  shell(rack,1.93,2.23,6);
  // T-bar mounting plate and the two tom holders.
  barrel(kit,dark,.03,7.766,.37,.352,.14,10);
  barrel(kit,silver,.03,7.876,.37,.245,.203,10);
  strut(kit,dark,[.03,7.63,.37],[.03,9.1,.37],.145);
  strut(kit,silver,[.03,9.1,.37],[.93,9.1,.09],.124);
  joint(kit,dark,.03,9.1,.37,.22);
  const rack2=group(kit,-2.34,9.6,-.44,'Second rack tom');
  rack2.rotation.set(-.31,.09,.094);
  shell(rack2,2.011,2.44,6,false,burgundy);
  strut(kit,dark,[.03,9.1,.37],[.03,9.48,.37],.124);
  strut(kit,silver,[.03,9.48,.37],[-1.39,9.48,.135],.124);
  joint(kit,dark,.03,9.48,.37,.185);
  barrel(kit,silver,.03,9.408,.37,.158,.057,10);
  box(kit,dark,.03,9.243,.583,.421,.124,.234);
  box(kit,silver,.03,9.243,.729,.49,.088,.085);
  const snare=group(kit,4.24,6.12,-3.62,'Snare');
  snare.rotation.z=.049;
  shell(snare,2.08,1.35,8,false,burgundy);
  tripod(4.24,-3.62,4.79,1.87,.39);
  for(const s of [-1,1]){
    const stick=group(snare,s*.139,.921,0,'Hickory stick');stick.rotation.y=.48;
    barrel(stick,wood,0,0,-.074,.095,4.38,7).rotation.x=Math.PI/2;
    strut(stick,wood,[0,0,2.082],[0,0,2.53],.057);
    joint(stick,wood,0,0,2.555,.091);
  }
  for(let i=0;i<3;i++){
    const a=TAU*i/3;
    strut(snare,dark,[0,-1.41,0],[2.12*sin(a),-.64,2.12*cos(a)],.117);
  }
  // Hi-hat and crashes have a thin turned lip and a raised central bell.
  function cymbal(x,y,z,r,tilt,roll,boom,hat=false){
    const height=y-.52-Math.abs(boom)*.89;
    const sx=x-boom,sz=hat?z:z-.25;
    tripod(sx,sz,height,hat?1.92:2.33,hat ? .62:.87);
    if(hat)pedal(x,z,.92,true);
    const a=[sx,height-.075,sz],b=[x,y-.35,z];
    strut(kit,silver,a,b,.085);
    joint(kit,dark,sx,height-.1,sz,.189);
    if(!software){
      if(Math.abs(boom)>.5){
        const tail=a.map((v,i)=>v+.317*(v-b[i]));
        strut(kit,dark,a,tail,.094);
        strut(kit,rubber,tail,tail.map((v,i)=>v+.108*(a[i]-b[i])),.148);
      }
      barrel(kit,silver,sx,height-.1,sz,.143,.53,10).rotation.z=Math.PI/2;
      box(kit,dark,sx+.294,height-.1,sz,.079,.13,.482);
    }
    const head=group(kit,x,y,z,hat?'Hi-hat':'Crash');
    head.rotation.set(tilt,0,roll);
    const steps=software?22:52;
    // Thin hammered bronze dish with a raised bell. The radial subdivisions
    // catch alternating highlights from the stage's fixed brass lighting.
    const profile=[[.021,.096],[.117,.089],[.227,.047],[.54,.02],[.991,-.008],[1,.001]];
    const count=software?3:14;
    for(let i=0;i<=count;i++){
      const u=i/count;
      profile.push([.983-.736*u,.003+.032*u+.039*u*u+(!software&&i%2 ? .0014:0)]);
    }
    profile.push([.178,.113],[.114,.134],[.02,.141]);
    const metalwork=turned(head,brass,0,0,0,profile.map(([a,b])=>[r*a,r*b]),steps);
    shade(metalwork.geometry,(x,y,z,i)=>{
      const R=Math.hypot(x,z)/r;
      const grooves=i%profile.length;
      const brushing=.024*sin(x*121+z*67);
      return (R<.13 ? .72:.972)+brushing+(!software&&grooves>=6&&grooves<6+count?(grooves%2 ? .062:-.066):0);
    });
    if(!software){
      ring(head,edge,0,0,0,r,.019,steps);
      ring(head,edge,0,r*.073,0,r*.249,.013,steps);
    }
    if(hat){
      mesh(head,metalwork.geometry,brass,0,-.173,0).rotation.x=Math.PI;
      barrel(head,dark,0,-.394,0,.16,.187,8);
      barrel(head,silver,0,.856,0,.052,1.35,8);
    }
    barrel(head,rubber,0,-.348,0,.221,.21,8);
    barrel(head,dark,0,.08,0,.063,r*.315+.88);
    barrel(head,felt,0,r*.145,0,.168,.188,8);
    barrel(head,silver,0,r*.145+.119,0,.188,.064,8);
    for(const s of [-1,1])box(head,dark,s*.107,r*.145+.218,0,.24,.094,.093).rotation.z=.61*s;
  }
  cymbal(-7.3,12.03,.66,3.03,-.155,-.149,2.89);
  cymbal(-5.27,8.92,4.34,2.91,-.088,-.049,2.26);
  cymbal(6.43,12.24,.71,2.75,.171,.089,.03);
  cymbal(8.13,10.48,-2.93,2.01,-.062,.026,0,true);
  shade(carpet,(x,y,z)=>{
    const kick=gaussian((x+.35)/2.77,Math.max(0,Math.abs(z-1.54)-2.15)/1.46);
    const tom=gaussian((x+6.95)/3.1,(z-.36)/3);
    const snare=gaussian((x-4.24)/2.85,(z+3.62)/2.7);
    const seat=gaussian((x+.12)/2.5,(z+5.29)/2.52);
    let foot=0;
    for(const [u,v] of feet){
      const a=x-u,b=z-v;
      if(a*a+b*b<2)foot=Math.max(foot,gaussian(a*2.8,b*2.7));
    }
    const light=1+.39*gaussian((x-12)*.18,z*.095)+.24*gaussian((x+10)/5,(z-7)/3);
    const velvet=.018*sin(x*9.5+z*5.2);
    return (light+velvet)*(1-.84*kick)*(1-.51*tom)*(1-.49*snare)*(1-.48*seat)*(1-.61*foot);
  });
  return root;
}
