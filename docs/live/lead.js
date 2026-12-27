// Quarter-inch instrument lead in world centimetres. The socket in guard.glb
// points up by 27 degrees and back towards the lower edge of the body.
import * as T from 'three';
const tip = new T.Vector3(-5.33838809,-.55159394,9.16353731);
const axis = new T.Vector3(-.54468737,.45399050,.70512999).normalize();
const boot=5.5, radius=.343;
const point=(p,d,t)=>p.clone().addScaledVector(d,t);

// Both connectors share a machined nickel housing, insulating band, crimp,
// and flexible strain relief. The pin extends inside the actual input.
function plugs(ends,software){
  const steel=0xc4bdb4, nickel=0xe6ded0, ridge=0x938981, black=0x19171a, rubber=0x342e2e, red=0xf3421f;
  const profile=[
    [-.37,.3175,steel],[.05,.3175,steel],[.05,.50,nickel],[.12,.555,nickel],
    [.24,.555,steel],[.28,.527,ridge],[.30,.60,steel],[.39,.637,nickel],
    [.55,.637,steel],[.57,.62,black],[.64,.62,black],[.67,.637,nickel],
    [1.01,.637,steel],[1.05,.628,ridge],[1.13,.636,steel],[2.43,.636,steel],
    [2.50,.65,nickel],[2.67,.65,steel],[2.74,.612,ridge],[2.75,.615,black],
    [2.86,.612,black],[2.88,.62,red],[3.17,.62,red],[3.2,.615,black],
    [3.39,.61,rubber],[3.54,.56,rubber]
  ];
  for(let i=0;i<5;i++){
    const t=3.55+i*.32,r=.56-i*.031;
    profile.push([t,r,black],[t+.09,r-.058,black],[t+.12,r,rubber],[t+.27,r,rubber]);
  }
  profile.push([5.18,.41,black],[5.41,.4,rubber],[boot,.36,black],[boot,.31,black]);
  const vertices=[],colors=[],index=[],n=software?12:24;
  for(const [p,d] of ends){
    const u=new T.Vector3().crossVectors(d,new T.Vector3(0,1,0)).normalize();
    const v=new T.Vector3().crossVectors(d,u);
    profile.forEach(([at,r,c],j)=>{
      for(let i=0;i<n;i++){
        const angle=i*2*Math.PI/n;
        const normal=u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v,Math.sin(angle));
        const xyz=point(p,d,at).addScaledVector(normal,r);
        const rgb=new T.Color(c);
        if(software){
          const l=.37+.48*(.5+.5*normal.y)+.54*Math.max(0,Math.cos(angle*3+.4))**12;
          rgb.multiplyScalar(l);
        }
        const k=vertices.length/3,m=i===n-1?k-i:k+1;
        vertices.push(...xyz.toArray());colors.push(...rgb.toArray());
        if(j)index.push(k-n,m-n,k,m-n,m,k);
      }
    });
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(index);
  g.computeVertexNormals();
  // Both ends share one mesh. The software renderer uses a single draw.
  let mat;
  if(software)mat=new T.MeshBasicMaterial({vertexColors:true});
  else{
    // Split the metal from the rubber at the crimp.
    const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.84,roughness:.245});
    const grip=new T.MeshStandardMaterial({vertexColors:true,metalness:.04,roughness:.55});
    const half=index.length/2,brass=profile.findIndex(x=>x[0]===2.75)*n*6;
    for(const start of [0,half]){
      g.addGroup(start,brass,0);g.addGroup(start+brass,half-brass,1);
    }
    mat=[metal,grip];
  }
  const mesh=new T.Mesh(g,mat);mesh.name='Nickel instrument plugs';return mesh;
}

export function plugIn(root,amp,socket,floor,software){
  amp.updateWorldMatrix(true,false);
  const input=amp.localToWorld(new T.Vector3(...socket));
  const outward=new T.Vector3(0,0,1).transformDirection(amp.matrixWorld);
  const A=point(tip,axis,boot),B=point(input,outward,boot),low=floor+radius;
  const atFloor=(x,z,h=0)=>new T.Vector3(x,low+h,z);

  // Coordinates from the head's socket. The front edge of the cabinets
  // projects 6.2 cm past the fascia. The hanging section clears that lip.
  const hang=(left,down,forward)=>amp.localToWorld(new T.Vector3(
    socket[0]-left,socket[1]-down,socket[2]+forward
  ));
  const path=[
    // The short bend after the boot clears the padded lip at z=21.
    // From there the cable hangs nearly straight under its own weight.
    point(A,axis,-.14),point(A,axis,.85),new T.Vector3(-10.4,2.43,15.85),
    new T.Vector3(-12.18,1.01,17.96),new T.Vector3(-13.5,-1.94,19.86),
    new T.Vector3(-14.04,-3.85,20.89),new T.Vector3(-15.09,-8.12,22.19),
    new T.Vector3(-16.45,-19.8,24.17),new T.Vector3(-18.2,-47.16,25.29),
    atFloor(-19.05,26.12,14.792),atFloor(-21.08,27.24,6.472),
    atFloor(-25.39,28.43,1.852),atFloor(-31,28.66,.042),
    // A broad coil of slack on the floor to the left of the guitar.
    atFloor(-35.6,27.7),atFloor(-49.3,23.1),atFloor(-58.2,12.9),
    atFloor(-60.5,.4),atFloor(-55.9,-10.7),atFloor(-43.8,-14.5),
    atFloor(-31.8,-9.6),atFloor(-26.7,.2),atFloor(-30.8,10.6),
    atFloor(-42.1,15.9),atFloor(-51.5,15.4),atFloor(-55.1,14.1,.29),
    atFloor(-58.2,12.9,.75),atFloor(-61.1,11.1,.31),atFloor(-64.2,7.8),
    // The slack runs behind the guitar, then arcs upstage towards the stack.
    atFloor(-68.1,-3.1),atFloor(-63.2,-19.5),atFloor(-43.1,-32.8),
    atFloor(-9.8,-36.4),atFloor(34.2,-44.3),atFloor(80.6,-40.6),
    atFloor(115,-47.6),atFloor(147,-71.8),atFloor(163,-104.5),
    atFloor(169,-126.5),atFloor(171,-136.6),
    // Ease off the boards and into the nearly vertical gravity drop.
    hang(9.4,147.44,30.5),hang(8.7,145.8,26.8),hang(8.1,142.3,23.9),
    hang(7.5,135.2,21.5),hang(6.6,115.5,18.8),hang(4.5,73.4,16.9),
    hang(1.7,30.1,15.6),hang(.68,11.7,15.1),hang(.25,5.73,14.3),
    hang(.08,2.41,12.6),hang(0,.61,10.1),point(B,outward,1.76),
    point(B,outward,.54),point(B,outward,-.14)
  ];
  const curve=new T.CatmullRomCurve3(path,false,'centripetal');
  const raw=curve.getPoint.bind(curve);
  curve.getPoint=(t,out)=>{const p=raw(t,out);p.y=Math.max(low,p.y);return p};
  curve.arcLengthDivisions=1728;
  const tubing=new T.TubeGeometry(curve,software?480:660,radius,software?7:10,false);
  // The speaker cloth and the case each catch a warm sidelight along
  // the hanging cable. Bake this once for the hardware and fallback views.
  const {position,normal}=tubing.attributes;
  const colors=new Float32Array(position.count*3);
  const dark=new T.Color(0x1e1b21),lit=new T.Color(0xf49b66),col=new T.Color();
  for(let i=0;i<position.count;i++){
    const raised=T.MathUtils.smoothstep(position.getY(i),floor+2,floor+15);
    const edge=Math.max(0,.61*normal.getZ(i)-.79*normal.getX(i));
    const strength=position.getX(i)<0 ? .38:1;
    col.copy(dark).lerp(lit,raised*strength*(.055+.90*edge**3)).toArray(colors,i*3);
  }
  tubing.setAttribute('color',new T.BufferAttribute(colors,3));
  const rubber=new T.MeshStandardMaterial({vertexColors:true,metalness:.08,roughness:.37});
  const wire=new T.Mesh(tubing,rubber);
  wire.name='Instrument cable';root.add(wire,plugs([[tip,axis],[input,outward]],software));
  return curve.getSpacedPoints(660);
}
