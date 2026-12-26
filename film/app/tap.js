import {stringY,stringZ,stringR} from './core.js';

const {sin,PI,max,min}=Math,rad=PI/180;
function ease(a,b,x){
  const u=max(0,min(1,(x-a)/(b-a)));
  return u*u*(3-2*u);
}

// Each attack has a landing shoe, including the entrance and two jumps
// across strings. Only the free shoe brushes. The other rides the actual
// slide track and keeps pressing until its partner has landed.
export function makeTap(data){
  const notes=(data.notes||[]).filter(n=>n.t>=41.82&&n.t<44.56);
  const steps=notes.map((n,i)=>{
    const start=n.attack??n.t, next=notes[i+1];
    const stop=next?.s===n.s ? (next.attack??next.t) :
      (data.moves.find(m=>m.type==='hop'&&m.t0>start)?.t0??n.end);
    const side=1-(i%2), travel=next?.s===n.s, same=travel&&n.f===next.f;
    const duration=stop-start, strength=ease(.05,.14,duration);
    return {start,stop,duration,n,side,same,travel,brush:i%4>=2,
      // Lead the landing with the new foot, even across strings.
      entry:notes[i-1]?.s!==n.s,
      exit:!next,
      height:(same?.41:.29)+(same?.175:.137)*strength,
      swing:(same?.169:.084)+strength*.077};
  });
  function body(t,r){
    if(r.air||!steps.length||t<steps[0].start||t>=steps.at(-1).stop)return;
    const s=steps.find(k=>t>=k.start&&t<k.stop);
    if(!s)return;
    if(r.tap){
      r.P[1]-=.092*r.tapLift;
      r.P[0]-=(r.tap.tap?1:-1)*.067*r.tapLift;
      r.tap=null;
    }
    const v=(t-s.start)/s.duration, sign=s.side?-1:1;
    // Hold the raised knee until the last third. Drop the toe quickly,
    // load the shoe at contact and settle the heel on the next frame.
    const lift=s.travel ? ease(0,.45,v)*(1-ease(.606,1,v)):0;
    const shift=s.travel ? sin(PI*v)**2:0;
    const stamp=sin(PI*min(1,v/.45))**2;
    r.dancing={s,v,lift,shift,sign};
    r.P[0]+=sign*(s.same?.102:.047)*shift;
    r.P[1]+=(s.same?.078:.046)*shift-(s.travel?.046:.021)*stamp;
    r.P[2]-=.042*shift;
  }
  // Keep the tap centered on the string. The standing foot carries the
  // slide, then rolls aside while the free toe drops into its place.
  const space=.42, raised=.16;
  function foot(i,t,r,f){
    const d=r.dancing;
    if(!d||d.s.n.s!==f.s)return f;
    const {s,v,lift,shift,sign}=d;
    const roll=s.travel?ease(.33,.93,v):0;
    const leave=s.exit?ease(.3,1,v):0;
    if(i===s.side){
      f.x=r.B[0]+sign*space*roll+(f.x-r.B[0])*leave;
      f.h+=sign*rad*7*shift;
      f.th=max(f.th,rad*((s.entry?24:26)*(1-ease(0,.35,v))+12*roll));
      return f;
    }
    const flip=s.brush?-1:1, fan=sin(2*PI*v)*shift;
    const x=r.B[0]-sign*(space*(1-roll)+.48*s.swing*shift)*(1-leave)
      +(f.x-r.B[0])*leave;
    const up=s.travel?s.height*lift+(s.entry?raised*(1-ease(0,.45,v)):0)
      :raised*(s.entry?1:ease(0,.6,v))*(1-leave);
    const y=stringY(f.s,x)+stringR(f.s)+up;
    const forward=s.start<42.1?sign:-sign;
    const z=stringZ(f.s,x)+(.075+forward*(s.brush?.30:.215))*shift-.09*fan;
    const h=f.h-sign*rad*(16*shift-14*flip*fan);
    const th=s.travel?rad*(12+14*roll+shift*(s.brush?-23:-8)+16*fan)
      +(s.entry?12*rad*(1-ease(0,.32,v)):0)
      :rad*((s.entry?24:12)+(s.entry?26:38)*ease(0,1,v));
    return {pl:0,step:v,e:{kind:1},C:[x,y,z],h,th,s:f.s,v};
  }
  // Match the endpoints used by the airborne leg solver. A single toe
  // takes each landing. Keep the trailing shoe clear through the bounce.
  function flight(i,f){
    const {e0,e1,a}=f;
    if(!steps.length||a.b<steps[0].start||a.a>=steps.at(-1).stop)return f;
    const to=steps.find(s=>s.entry&&s.start===e1.a);
    if(!to)return f;
    const side=i?-1:1;
    const from=steps.find(s=>!s.travel&&s.stop===e0.b);
    if(from){
      f.e0={...e0,x:from.n.x};
      if(i!==from.side)Object.assign(f.e0,{kind:3,a:e0.b-.16,
        x:from.n.x+side*space,up:raised,z:0});
    }
    f.e1={...e1,x:to.n.x};
    if(i!==to.side){
      // Open the trailing leg as the hips turn, closing again at contact.
      const fan=.14*ease(.45,.73,f.u)*(1-ease(.78,1,f.u));
      f.e1.x+=side*(space+fan);
      f.left+=raised/min(26,.85*max(4,-a.v1[1]));
    }
    return f;
  }
  return {body,foot,flight};
}
