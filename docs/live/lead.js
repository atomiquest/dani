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
  // A soft loop of slack. The crossing rises one cable diameter, then
  // settles back on the deck. Both end tangents match the rubber boots.
  const path=[
    point(A,axis,-.14),point(A,axis,.75),new T.Vector3(-10.2,2.38,15.38),
    new T.Vector3(-12.15,.84,17.82),new T.Vector3(-14.6,-2.62,20.12),
    atFloor(-17.75,21.8),atFloor(-24.4,20.65),atFloor(-31,16.9),
    atFloor(-33.7,11.4),atFloor(-31.8,5.4),atFloor(-25.8,3.8),
    atFloor(-21.22,7.8),atFloor(-22.8,13.2),atFloor(-28.5,15.02),
    atFloor(-31.1,14.4,.33),atFloor(-33.1,13.11,.76),atFloor(-35.6,10.3,.19),
    atFloor(-36.5,5.5),atFloor(-33.8,-1.7),atFloor(-27.2,-7.2),atFloor(-23.3,-13.1),
    atFloor(-22.74,-17.8),new T.Vector3(-22.5,-2.65,-20.4),
    new T.Vector3(-22.31,.1,-21.55),new T.Vector3(-21.93,8.35,-22.58),
    new T.Vector3(-21.03,13.12,-24.12),point(B,outward,1.65),point(B,outward,.42),point(B,outward,-.14)
  ];
  const curve=new T.CatmullRomCurve3(path,false,'centripetal');
  const raw=curve.getPoint.bind(curve);
  curve.getPoint=(t,out)=>{const p=raw(t,out);p.y=Math.max(low,p.y);return p};
  curve.arcLengthDivisions=512;
  const tubing=new T.TubeGeometry(curve,software?136:240,radius,software?7:12,false);
  const rubber=new T.MeshStandardMaterial({color:0x221f23,metalness:.06,roughness:.46});
  const wire=new T.Mesh(tubing,rubber);
  wire.name='Instrument cable';root.add(wire,plugs([[tip,axis],[input,outward]],software));
  return curve.getSpacedPoints(230);
}
