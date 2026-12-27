import * as T from 'three';

// The floor, plank joins, pools of light, and contact shadows all use world
// coordinates. This works from a low angle and from both sides of the guitar.
const size=348,cx=35;
const body=[[-14.6,0],[-13.7,-7.2],[-12.1,-11.6],[-9,-14.5],[-5,-15.6],[1,-14.9],[8.9,-11.6],[14,-11.6],[25,-13.7],[29.5,-12.6],[32.2,-10.7],[31.7,-9.6],[27.2,-8.1],[22,-6],[19.1,-2.5],[19.3,3.8],[22,7],[25.5,10.5],[25.1,12.5],[21,13.3],[13,11.3],[8,11.7],[2,14.4],[-5,15.7],[-10,13.8],[-13.4,8]];
const neck=[[17,-3],[65,-2.2],[71,-4.2],[83,-1.7],[84,3.8],[81,5.5],[70,4.3],[65,2.4],[17,3]];
function paint(shapes,lead,level,software){
  const c=document.createElement('canvas'),N=software?1280:2048;
  c.width=c.height=N;
  const g=c.getContext('2d',{alpha:false}),unit=N/size;
  g.scale(unit,unit);g.translate(size/2-cx,size/2);
  let seed=3187;
  const dice=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function stroke(col,w,x,z,X,Z){
    g.beginPath();g.strokeStyle=col;g.lineWidth=w;g.moveTo(x,z);g.lineTo(X,Z);g.stroke();
  }
  g.fillStyle='#321c18';g.fillRect(-142,-176,355,355);
  // Long lengths of stained timber. Grain and old varnish scratches use
  // a fixed seed and are drawn only when the room is built.
  const width=10.4;
  for(let z=-176;z<175;z+=width){
    for(let x=-147-dice()*98;x<210;){
      const length=84+72*dice(),v=dice();
      const f=g.createLinearGradient(0,z,0,z+width);
      f.addColorStop(0,'rgb('+(91+19*v)+','+(48+12*v)+','+(41+9*v)+')');
      f.addColorStop(.34,'rgb('+(106+19*v)+','+(56+12*v)+','+(46+9*v)+')');
      f.addColorStop(1,'rgb('+(90+18*v)+','+(48+10*v)+','+(38+8*v)+')');
      g.fillStyle=f;g.fillRect(x+.055,z+.055,length-.11,width-.11);
      stroke('#ffcb9050',.075,x,z+.165,x+length,z+.165);
      stroke('#260d13b0',.095,x,z+width-.08,x+length,z+width-.08);
      for(let j=0;j<93;j++){
        const a=x+dice()*length,h=z+.18+dice()*(width-.36),b=Math.min(x+length,a+2+dice()*48);
        g.beginPath();g.moveTo(a,h);
        g.bezierCurveTo(a+.2*(b-a),h+.22-dice()*.44,b-.25*(b-a),h-.29+.58*dice(),b,h+.26*dice()-.13);
        g.strokeStyle=dice()<.46?'#ffc18d12':'#1f0d091a';g.lineWidth=.035+dice()*.14;g.stroke();
      }
      for(let j=0;j<11;j++){
        const a=x+dice()*length,h=z+dice()*width;
        stroke('#ffd6bf44',.07,a,h,a+dice()*3,h+.8*dice()-.4);
      }
      for(const d of [1.35,width-1.35]){
        g.beginPath();g.fillStyle='#361a20bd';g.arc(x+.96,z+d,.124,0,Math.PI*2);g.fill();
      }
      x+=length;
    }
  }
  function pool(x,z,w,h,color,falloff=1){
    g.save();g.translate(x,z);g.scale(w,h);
    const l=g.createRadialGradient(0,0,0,0,0,1);
    l.addColorStop(0,color);l.addColorStop(.44,color.slice(0,7)+Math.floor(parseInt(color.slice(7),16)*.51).toString(16).padStart(2,'0'));l.addColorStop(1,color.slice(0,7)+'00');
    g.globalAlpha=falloff;g.fillStyle=l;g.fillRect(-1,-1,2,2);g.restore();
  }
  g.globalCompositeOperation='multiply';
  pool(26,3,226,217,'#b0303375');
  g.globalCompositeOperation='screen';
  // Amber at the curtain. Red and pink footlights catch the downstage edge.
  for(let i=0;i<29;i++){
    const a=2*Math.PI*i/29;
    pool(cx+135*Math.sin(a),135*Math.cos(a),8+dice()*19,17+dice()*19,'#ff91264f');
  }
  pool(1,-16,74,60,'#ff8b4055');
  pool(77,-20,42,65,'#ff892c6c');
  pool(10,34,112,37,'#fe123979');
  pool(63,13,74,31,'#ee0d3649');
  pool(-28,0,21,66,'#ffbf624f');
  pool(46,-64,51,81,'#ff432841');
  g.globalCompositeOperation='source-over';
  const dim=g.createRadialGradient(cx,0,47,cx,0,171);
  dim.addColorStop(0,'#1b080a00');dim.addColorStop(.74,'#15030855');dim.addColorStop(1,'#0f030ae7');
  g.fillStyle=dim;g.fillRect(-145,-180,360,360);
  // Paint dark contact and broader penumbra onto the same texture. Drawing
  // past the canvas and offsetting the shadow avoids an opaque hard edge.
  function shadow(blur,offsetX,offsetZ,alpha,draw){
    g.save();g.translate(-400,0);
    g.shadowColor='rgba(12,2,9,'+alpha+')';g.shadowBlur=blur*unit;
    g.shadowOffsetX=unit*(400+offsetX);g.shadowOffsetY=unit*offsetZ;
    g.fillStyle=g.strokeStyle='#000';draw();g.restore();
  }
  for(const {x,z,a,w,d,h} of shapes){
    const fill=()=>{g.translate(x,z);g.rotate(-a);g.fillRect(-w,-d,2*w,2*d)};
    shadow(3.8,.18*h,-.24*h,.53,fill);
    shadow(1.8,0,0,.68,fill);
    shadow(.58,0,0,.68,fill);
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
  shadow(1.32,.68,-.68,.64,()=>trace(0,lead.length-1,1.22));
  shadow(.36,.20,-.26,.78,()=>trace(first,last,.84));
  shadow(.13,0,0,.8,()=>trace(first,last,.76));
  return c;
}
export function makeFloor(y,shapes,lead,software){
  const canvas=paint(shapes,lead,y,software);
  const wood=new T.CanvasTexture(canvas);wood.colorSpace=T.SRGBColorSpace;
  wood.anisotropy=4;
  const material=software?new T.MeshBasicMaterial({map:wood}):new T.ShaderMaterial({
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
        vec2 R=P.xz-v.xz*32.;
        float phase=P.z*19.+sin(P.x*.59);
        float grain=.8+.2*sin(phase)*(1.-smoothstep(.85,3.,fwidth(phase)));
        float hot=.5+.5*cos(.107*R.x+.019*R.y+.03*sin(R.y*4.));
        float spec=pow(hot,7.)*grain*(.1+.75*pow(1.-abs(v.y),2.));
        vec3 tint=vec3(1.,.51,.19)*spec+vec3(.11,.014,.025)*pow(1.-abs(v.y),4.);
        gl_FragColor=vec4(wood+sqrt(wood)*tint,1.);
        #include <colorspace_fragment>
      }`
  });
  const floor=new T.Mesh(new T.PlaneGeometry(size,size,software?16:1,software?16:1),material);
  floor.name='Stage boards';floor.rotation.x=-Math.PI/2;floor.position.set(cx,y,0);
  return floor;
}
