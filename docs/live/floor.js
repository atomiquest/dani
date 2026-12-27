import * as T from 'three';

// The floor, plank joins, pools of light, and contact shadows all use world
// coordinates. This works from a low angle and from both sides of the guitar.
const deck=1024, detail=256;
const body=[[-14.6,0],[-13.7,-7.2],[-12.1,-11.6],[-9,-14.5],[-5,-15.6],[1,-14.9],[8.9,-11.6],[14,-11.6],[25,-13.7],[29.5,-12.6],[32.2,-10.7],[31.7,-9.6],[27.2,-8.1],[22,-6],[19.1,-2.5],[19.3,3.8],[22,7],[25.5,10.5],[25.1,12.5],[21,13.3],[13,11.3],[8,11.7],[2,14.4],[-5,15.7],[-10,13.8],[-13.4,8]];
const neck=[[17,-3],[65,-2.2],[71,-4.2],[83,-1.7],[84,3.8],[81,5.5],[70,4.3],[65,2.4],[17,3]];
function paint(shapes,lead,level,software,size){
  const c=document.createElement('canvas'),N=software?1024:1536;
  c.width=c.height=N;
  const g=c.getContext('2d',{alpha:false}),unit=N/size;
  g.scale(unit,unit);g.translate(size/2,size/2);
  let seed=3187;
  const dice=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function stroke(col,w,x,z,X,Z){
    g.beginPath();g.strokeStyle=col;g.lineWidth=w;g.moveTo(x,z);g.lineTo(X,Z);g.stroke();
  }
  g.fillStyle='#321819';g.fillRect(-512,-512,1024,1024);
  // Long lengths of stained timber. Grain and old varnish scratches use
  // a fixed seed and are drawn only when the room is built.
  const width=14.75;
  for(let z=-520;z<512;z+=width){
    for(let x=-520-dice()*141;x<512;){
      const length=146+123*dice(),v=dice();
      const close=x+length>-144&&x<144&&z>-144&&z<144;
      const f=g.createLinearGradient(0,z,0,z+width);
      f.addColorStop(0,'rgb('+(70+14*v)+','+(32+9*v)+','+(28+9*v)+')');
      f.addColorStop(.34,'rgb('+(85+15*v)+','+(43+10*v)+','+(36+8*v)+')');
      f.addColorStop(1,'rgb('+(72+14*v)+','+(33+10*v)+','+(29+8*v)+')');
      g.fillStyle=f;g.fillRect(x+.055,z+.055,length-.11,width-.11);
      stroke('#ffcb9050',.075,x,z+.165,x+length,z+.165);
      stroke('#260d13b0',.095,x,z+width-.08,x+length,z+width-.08);
      for(let j=0;j<(close?151:18);j++){
        const a=x+dice()*length,h=z+.18+dice()*(width-.36),b=Math.min(x+length,a+5+dice()*85);
        g.beginPath();g.moveTo(a,h);
        g.bezierCurveTo(a+.2*(b-a),h+.22-dice()*.44,b-.25*(b-a),h-.29+.58*dice(),b,h+.26*dice()-.13);
        g.strokeStyle=dice()<.46?'#ffc18d18':'#1f0d091a';g.lineWidth=.035+dice()*.14;g.stroke();
      }
      for(let j=0;j<(close?15:3);j++){
        const a=x+dice()*length,h=z+dice()*width;
        stroke('#ffd6bf44',.07,a,h,a+dice()*3,h+.8*dice()-.4);
      }
      for(const d of [1.35,width-1.35]){
        g.beginPath();g.fillStyle='#361a20bd';g.arc(x+.96,z+d,.124,0,Math.PI*2);g.fill();
      }
      x+=length;
    }
  }
  function pool(x,z,w,h,color){
    g.save();g.translate(x,z);g.scale(w,h);
    const l=g.createRadialGradient(0,0,0,0,0,1);
    l.addColorStop(0,color);
    l.addColorStop(.44,color.slice(0,7)+Math.floor(parseInt(color.slice(7),16)*.51).toString(16).padStart(2,'0'));
    l.addColorStop(1,color.slice(0,7)+'00');
    g.fillStyle=l;g.fillRect(-1,-1,2,2);g.restore();
  }
  // The gold curtain lights spill between the riser and the amp stacks.
  // Broad pink front lights overlap the warmer pools on the polished deck.
  g.globalCompositeOperation='screen';
  for(let i=0;i<18;i++){
    const x=-362+43*i+dice()*9;
    pool(x,-330,14+dice()*31,161+dice()*95,'#ff9126b7');
  }
  for(const x of [-308,-159,99,302]){
    pool(x,-217,49,236,'#ff9927a4');
    pool(x,-219,13,170,'#ffde98a7');
  }
  pool(0,-95,386,87,'#ff0e2052');
  pool(20,-26,432,126,'#ff032b81');
  pool(2,52,454,99,'#fc19418b');
  pool(102,48,138,84,'#ff42966e');
  pool(-174,42,101,63,'#fc4e944e');
  pool(-54,-61,109,66,'#fff2ca46');
  pool(157,-61,116,76,'#ffad7448');
  pool(201,14,144,72,'#ffe1f557');
  pool(-227,-40,127,99,'#ffaa745b');
  // Two overlapping beams, fixed to the instrument rather than the camera.
  pool(32,0,121,62,'#ffae79bc');
  pool(32,0,75,34,'#fff2d6c6');
  g.globalCompositeOperation='source-over';
  const dim=g.createRadialGradient(0,-96,172,0,-96,416);
  dim.addColorStop(0,'#1b080a00');dim.addColorStop(.63,'#19061051');dim.addColorStop(1,'#0e0509');
  g.fillStyle=dim;g.fillRect(-512,-512,1024,1024);
  // Paint dark contact and broader penumbra onto the same texture. Drawing
  // past the canvas and offsetting the shadow avoids an opaque hard edge.
  function shadow(blur,offsetX,offsetZ,alpha,draw){
    g.save();g.translate(-deck,0);
    g.shadowColor='rgba(12,2,9,'+alpha+')';g.shadowBlur=blur*unit;
    g.shadowOffsetX=unit*(deck+offsetX);g.shadowOffsetY=unit*offsetZ;
    g.fillStyle=g.strokeStyle='#000';draw();g.restore();
  }
  for(const {x,z,a,w,d,h} of shapes){
    const fill=()=>{
      g.translate(x,z);g.rotate(-a);
      if(w>14)g.fillRect(-w,-d,2*w,2*d);
      else{g.beginPath();g.ellipse(0,0,w,d,0,0,Math.PI*2);g.fill()}
    };
    const f=w>14?1:.3;
    shadow(30*f,5*f,27*f,.70,fill);
    shadow(15*f,-.12*h,-.14*h,.58,fill);
    shadow(7*f,0,0,.88,fill);
    shadow(1.4*f,0,0,.91,fill);
  }
  function shape(points){
    g.beginPath();g.moveTo(...points[0]);for(const p of points.slice(1))g.lineTo(...p);g.closePath();g.fill();
  }
  shadow(1.6,1.3,-1.65,.53,()=>shape(neck));
  shadow(2.2,0,-.4,.42,()=>shape(neck));
  shadow(1.9,1.7,-1.8,.53,()=>shape(body));
  shadow(1.3,0,0,.77,()=>shape(body));
  shadow(.36,0,0,.64,()=>shape(body));
  const trace=(start,end,w)=>{
    g.lineWidth=w;g.lineCap='round';g.lineJoin='round';g.beginPath();
    for(let i=start;i<=end;i++){
      const p=lead[i];if(i===start)g.moveTo(p.x,p.z);else g.lineTo(p.x,p.z);
    }
    g.stroke();
  };
  const last=lead.findLastIndex(p=>p.y<level+.65),first=lead.findIndex(p=>p.y<level+.65);
  // Only bake contact under the length resting on the stage. Stop at
  // the rise to the input so the hanging portion casts no dark stripe.
  if(first>=0){
    shadow(1.32,.68,-.68,.62,()=>trace(0,last,1.22));
    shadow(.36,.20,-.26,.76,()=>trace(first,last,.84));
    shadow(.13,0,0,.8,()=>trace(first,last,.76));
  }
  return c;
}
function finish(canvas,software){
  const wood=new T.CanvasTexture(canvas);wood.colorSpace=T.SRGBColorSpace;
  wood.anisotropy=4;
  return software?new T.MeshBasicMaterial({map:wood}):new T.ShaderMaterial({
    uniforms:{boards:{value:wood}},toneMapped:false,
    vertexShader:`
      varying vec3 P;
      varying vec2 st;
      void main(){
        st=uv;
        P=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader:`
      varying vec3 P;
      varying vec2 st;
      uniform sampler2D boards;
      void main(){
        vec3 wood=texture2D(boards,st).rgb;
        vec3 v=normalize(cameraPosition-P);
        vec2 R=P.xz-v.xz*71.;
        float phase=P.z*19.+sin(P.x*.59);
        float grain=.82+.18*sin(phase)*(1.-smoothstep(.85,3.,fwidth(phase)));
        float hot=.5+.5*cos(.042*R.x+.12*sin(R.x*.034)+.027*sin(R.y*2.7));
        float glancing=pow(1.-min(1.,abs(v.y)),2.);
        float spec=pow(hot,10.)*grain*(.083+.49*glancing);
        vec3 tint=vec3(1.,.54,.26)*spec+vec3(.22,.045,.086)*glancing;
        gl_FragColor=vec4(wood+sqrt(wood)*tint,1.);
        #include <colorspace_fragment>
      }`
  });
}

// Shared grid with two texel densities. The middle 256 cm retain the small
// scratches and cable shadows without allocating a stage-sized 6K texture.
export function makeFloor(y,shapes,lead,software){
  const floor=new T.Group();
  floor.name='Stage boards';floor.rotation.x=-Math.PI/2;floor.position.y=y;
  const n=32, m=n*detail/deck;
  const outer=new T.PlaneGeometry(deck,deck,n,n);
  const pos=outer.attributes.position,index=[];
  for(let k=0;k<pos.count;k++){
    const x=pos.getX(k),z=pos.getY(k);
    if(Math.abs(x)===deck/2)pos.setX(k,x*1.6);
    if(Math.abs(z)===deck/2)pos.setY(k,z*1.6);
  }
  // Omit central tiles so every point on the deck has a single surface.
  for(let i=0;i<n*n;i++){
    const x=i%n+.5-n/2,z=Math.floor(i/n)+.5-n/2;
    if(Math.max(Math.abs(x),Math.abs(z))>m/2)
      index.push(...outer.index.array.subarray(i*6,i*6+6));
  }
  outer.setIndex(index);
  const panel=(size,geometry)=>{
    const canvas=paint(shapes,lead,y,software,size);
    floor.add(new T.Mesh(geometry,finish(canvas,software)));
  };
  panel(deck,outer);
  panel(detail,new T.PlaneGeometry(detail,detail,m,m));
  return floor;
}
