// The same world-space centreline drives the WebGL tubes and the depth-tested
// Canvas overlay. All motion is sampled from the transport clock.
import * as T from 'three';
import {STR_R,stringY,stringZ,boardY,FRET_H,bend} from './fretboard.js';

const end=64.4,N=320,S=10,TAU=2*Math.PI;
const attack=n=>n.attack??n.t;
const bound=(x,a,b)=>Math.max(a,Math.min(x,b));
function holds(contacts,haul,i){
  const stops=[];
  for(const p of [...contacts,haul]){
    if(!p||Math.round(p.s)!==i||!Number.isFinite(p.x+p.y+p.z))continue;
    const hand=p===haul||!!p.hand,x=bound(p.x,.6,end-.5);
    stops.push({x,hand,dy:p.y-(hand?0:STR_R[i])-stringY(i,x),dz:p.z-stringZ(i,x)});
  }
  stops.sort((a,b)=>a.x-b.x);
  for(let k=stops.length-1;k>0;k--){
    const a=stops[k-1],b=stops[k];
    if(b.x-a.x>=.1)continue;
    if(b.hand&&!a.hand)stops[k-1]=b;
    else if(a.hand===b.hand)for(const d of ['x','dy','dz'])a[d]=(a[d]+b[d])/2;
    stops.splice(k,1);
  }
  return stops;
}
function highlight(i,t,state,contacts,note,tap){
  const m=state.move,slide=m?.type==='slide';
  if(slide ? i!==Math.floor(m.s0)&&i!==Math.ceil(m.s0)
           : !note||t>=note.end||(note.s!==i&&note.pair!==i))return null;
  const live=contacts.filter(p=>p.s===i&&!p.support);
  const hand=state.haul?.s===i?state.haul:live.findLast(p=>p.hand);
  const feet=live.filter(p=>!p.hand);
  const age=note?t-attack(note):0,held=hand||feet.length;
  if(!held&&(slide||age>.16||!state.grounded))return null;
  const foot=tap>=0?feet[Math.min(1-tap%2,feet.length-1)]:null;
  const x=hand?.x??foot?.x??(feet.length?(feet[0].x+feet.at(-1).x)*.5:note.x);
  return Number.isFinite(x)?{x,reach:hand?1.15:1.25,kick:Math.exp(-age*(tap<0?20:32)),strength:held?1:.73*Math.exp(-15*age)}:null;
}
// A ring of ten vertices at each station. Evaluate the section in the
// vertex shader so only the bending centreline and slopes need updating.
function tube(scene,i){
  const g=new T.BufferGeometry(),indices=[];
  const xyz=new T.BufferAttribute(new Float32Array((N+1)*S*3),3).setUsage(T.DynamicDrawUsage);
  const axis=new T.BufferAttribute(new Float32Array((N+1)*S*2),2).setUsage(T.DynamicDrawUsage);
  const ring=new T.BufferAttribute(new Float32Array((N+1)*S*2),2);
  for(let j=0;j<=N;j++)for(let k=0;k<S;k++){
    const a=j*S+k,b=j*S+(k+1)%S;
    ring.setXY(a,Math.cos(k*TAU/S),Math.sin(k*TAU/S));
    if(j<N)indices.push(a,b,a+S,b,b+S,a+S);
  }
  g.setAttribute('position',xyz);g.setAttribute('slope',axis);g.setAttribute('ring',ring);g.setIndex(indices);
  const gold=new T.Vector4(),size=new T.Vector2();
  const mat=new T.ShaderMaterial({
    uniforms:{gold:{value:gold},radius:{value:STR_R[i]},screen:{value:size},pitch:{value:[.04,.031,.0225][i]||0}},
    vertexShader:`
      attribute vec2 slope,ring;
      uniform float radius; uniform vec2 screen; uniform vec4 gold;
      varying vec3 normalW,eye; varying float x,lit;
      void main(){
        vec3 tangent=normalize(vec3(1.,slope));
        vec3 up=normalize(vec3(-slope.x,1.,0.));
        normalW=ring.x*up+ring.y*cross(tangent,up);
        eye=cameraPosition-position;
        x=position.x;
        lit=gold.z*(1.-smoothstep(.38,1.,abs(x-gold.x)/gold.y));
        float pixel=-2.*(modelViewMatrix*vec4(position,1.)).z/(projectionMatrix[1][1]*screen.y);
        float r=max(radius,.44*pixel);
        r+=lit*(.012+gold.w*.009+.65*pixel);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position+r*normalW,1.);
      }`,
    fragmentShader:`
      uniform float pitch;
      varying vec3 normalW,eye; varying float x,lit;
      void main(){
        vec3 n=normalize(normalW),v=normalize(eye),r=reflect(-v,n);
        float sky=smoothstep(-.26,.56,r.y);
        vec3 color=mix(vec3(.085,.056,.046),vec3(.62,.60,.58),sky);
        color+=vec3(.72,.65,.56)*pow(max(0.,dot(r,normalize(vec3(.1,.77,.56)))),9.);
        color+=vec3(.44,.19,.075)*pow(max(0.,-r.z),8.);
        if(pitch>0.){
          float fade=1.-smoothstep(.18,.7,fwidth(x)/pitch);
          color*=.93+.26*fade*cos(x*6.283185/pitch+atan(n.z,n.y));
        }
        float core=smoothstep(.72,.99,dot(v,n));
        color=mix(color,mix(vec3(1.7,.44,.012),vec3(3.,2.2,.72),core),lit);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,mat);mesh.name='String '+(i+1);mesh.frustumCulled=false;
  mesh.onBeforeRender=renderer=>renderer.getDrawingBufferSize(size);
  scene.add(mesh);
  return ({y,z,light})=>{
    if(light)gold.set(light.x,light.reach,light.strength,light.kick);
    else gold.set(0,1,0,0);
    for(let j=0;j<=N;j++){
      const a=Math.max(0,j-1),b=Math.min(N,j+1),f=N/(end*(b-a));
      const dy=(y[b]-y[a])*f,dz=(z[b]-z[a])*f,x=end*j/N;
      for(let k=j*S;k<(j+1)*S;k++){
        xyz.setXYZ(k,x,y[j],z[j]);axis.setXY(k,dy,dz);
      }
    }
    xyz.needsUpdate=axis.needsUpdate=true;
  };
}

export function createWires(scene,software,notes){
  const taps=notes.filter(n=>n.t>=41.82&&n.t<44.56);
  const lanes=STR_R.map((r,i)=>({i,r,y:new Float32Array(N+1),z:new Float32Array(N+1),
    notes:notes.filter(n=>n.s===i||n.pair===i),upload:software?null:tube(scene,i)}));
  function update(t,state){
    const contacts=(state.contacts||[]).filter(Boolean);
    const note=notes.findLast(n=>attack(n)<=t),tap=taps.indexOf(note);
    for(const lane of lanes){
      const {i,r,y,z}=lane,points=holds(contacts,state.haul,i),sol=points.length?bend(points,.4):null;
      lane.light=highlight(i,t,state,contacts,note,tap);
      const n=lane.notes.findLast(n=>attack(n)<=t),age=n?t-attack(n):9;
      const amp=(.11-.008*i)*(.1+.82*(n?.power||0))*Math.exp(-age/(.27-.022*i))*(1-Math.exp(-age/.005));
      const a=TAU*(10.5+.8*i)*age,ay=.51*amp*Math.cos(a),az=amp*Math.sin(a),harm=.28*amp*Math.sin(2.07*a);
      const xl=points[0]?.x??end,xr=points.at(-1)?.x??end;
      const buzz=sol&&state.type==='slide'?.035*Math.sin(t*78)*Math.min(1,Math.abs(state.vel?.x||0)/30):0;
      for(let j=0;j<=N;j++){
        const x=end*j/N;
        let h=stringY(i,x),l=stringZ(i,x);
        if(sol)for(let k=0;k<sol.n;k++){
          const basis=sol.psi(k,x);h+=basis*sol.cy[k];l+=basis*sol.cz[k];
        }
        if(x<xl||x>xr){
          const theta=Math.PI*(x<xl?x/xl:(end-x)/(end-xr)),gain=x<xl?1:.14;
          const sine=gain*Math.sin(theta);
          h+=ay*sine;
          l+=az*sine+harm*gain*Math.sin(2*theta);
          if(buzz){const d=x<xl?xl-x:x-xr;l+=buzz*(1-Math.exp(-d*d/.3025))*Math.exp(-d/3);}
        }
        if(x>18.4)h=Math.max(h,boardY(l)+FRET_H+r+.003);
        y[j]=h;z[j]=l;
      }
      lane.upload?.(lane);
    }
  }
  function paint(ctx,viewProjection,camera,depth){
    const {width:w,height:h}=ctx.canvas,e=viewProjection.elements;
    const focal=h*camera.projectionMatrix.elements[5]/2;
    ctx.save();ctx.lineJoin=ctx.lineCap='round';
    const side=camera.position.z>=0?1:-1;
    for(let k=0;k<6;k++){
      const {r,y,z,light}=lanes[side>0?k:5-k];
      let px=0,py=0,pd=-1,pen=false,width=0;
      const glow=light?new Path2D():null,sections=[];
      let path;
      let lit=false,first=null,last=null;
      function flush(){
        if(!width)return;
        sections.push({path,width});
        width=0;pen=false;
      }
      for(let j=0;j<=N;j++){
        const x=j*end/N,b=y[j],c=z[j],d=e[3]*x+e[7]*b+e[11]*c+e[15];
        const u=(1+(e[0]*x+e[4]*b+e[8]*c+e[12])/d)*w/2;
        const v=(1-(e[1]*x+e[5]*b+e[9]*c+e[13])/d)*h/2;
        if(pd>camera.near&&d>camera.near&&Math.max(u,px)>=0&&Math.min(u,px)<w&&Math.max(v,py)>=0&&Math.min(v,py)<h){
          const count=bound(Math.ceil(Math.max(Math.abs(px-u),Math.abs(py-v))/1.8),1,512);
          for(let m=0;m<=count;m++){
            const f=m/count,X=px+f*(u-px),Y=py+f*(v-py),D=1/((1-f)/pd+f/d);
            if(X<0||X>=w||Y<0||Y>=h||D-r>depth[(Y|0)*w+(X|0)]+.006){pen=lit=false;continue;}
            const size=Math.max(.78,2*r*focal/D);
            if(width&&Math.abs(width-size)>.13*width){
              if(pen)path.lineTo(X,Y);
              flush();
            }
            if(!width){path=new Path2D();width=size;}
            if(!pen)path.moveTo(X,Y);else path.lineTo(X,Y);
            pen=true;
            if(glow&&Math.abs(x-(1-f)*D/pd*end/N-light.x)<=light.reach){
              if(lit)glow.lineTo(X,Y);else glow.moveTo(X,Y);
              lit=true;first??=[X,Y,D];last=[X,Y,D];
            }else lit=false;
          }
        }else pen=lit=false;
        px=u;py=v;pd=d;
      }
      flush();
      // Paint each metal layer across the full run, keeping seams out of the
      // specular stripe where a string narrows toward the vanishing point.
      for(const [color,factor,min,extra] of [['#51433e',1,0,.4],['#b8aaa1',.81,.65,0],['#fff3db',.34,.38,0]]){
        ctx.strokeStyle=color;
        for(const section of sections){
          ctx.lineWidth=Math.max(min,section.width*factor+extra);
          ctx.stroke(section.path);
        }
      }
      if(first&&last){
        const scale=2*focal/(first[2]+last[2]),size=Math.max(1.15,.031*scale)*(1+.275*light.kick);
        for(const [factor,color,alpha] of [[8.7,'255,109,8',.11],[4.8,'255,132,5',.19],[2.65,'255,150,12',.46],[1.8,'255,188,42',.97],[.86,'255,254,196',1]]){
          const grad=ctx.createLinearGradient(first[0],first[1],last[0],last[1]);
          for(const [pos,a] of [[0,0],[.22,.93],[.5,1],[.78,.93],[1,0]])grad.addColorStop(pos,'rgba('+color+','+a+')');
          ctx.globalAlpha=alpha*light.strength;ctx.strokeStyle=grad;ctx.lineWidth=factor*size;ctx.stroke(glow);
        }
        ctx.globalAlpha=1;
      }
    }
    ctx.restore();
  }
  return {update,paint};
}
