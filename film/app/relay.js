// Hands play the two outside notes while the shoes roll along the G string.
// Event timing is shared with the tab. All ramps are evaluated from the clock.
import {stringZ,stringY,stringR} from './core.js';
const {min,max,sin,cos,PI}=Math, rad=PI/180;
const mix=(x,y,k)=>x+(y-x)*k;
function ramp(a,b,t){
  const u=max(0,min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
}
export function makeRelay(data){
  const reachAt=makeReaches(data);
  const runs=(data.relay||[]).map(r=>{
    const notes=data.notes.filter(n=>n.t<r.b&&(n.t>=r.a||(!r.takeoff&&n.end>r.start)));
    const keys=notes.map(n=>{
      const side=n.s===3?0:n.f===10?1:-1;
      const hit=n.attack, release=max(n.t+.010,Math.ceil(n.t*60)/60+.0014);
      const end=side?release:n.t<r.a?r.a-.004:min(n.end-.033,Math.max(release,n.t+.48*(n.end-n.t)));
      return {n,hit,end,side,x:side>0?35.187:side<0?33.48:n.x};
    });
    const lanes=[1,-1].map(s=>keys.find(k=>k.side===s).n.x);
    return {...r,keys,lanes};
  });
  function at(t){
    const R=runs.find(q=>q.start<t&&t<q.finish);
    if(!R)return reachAt(t);
    const {keys,start,finish,a,b}=R, w=ramp(start,a,t)*(1-ramp(b,finish,t));
    let i=0;
    while(keys[i+1]&&keys[i+1].hit<=t)i++;
    const p=keys[i],q=keys[i+1]||p;
    const travel=max(p.end,q.hit-.132);
    const u=q===p?0:ramp(travel,q.hit,t);
    const dir=mix(p.side,q.side,u),x=mix(p.x,q.x,u);
    const push=t>=p.hit&&t<=p.end&&p.side!==0?p:null;
    const v=1-cos(u*2*PI), hands=[0,0];
    for(let k=max(i-2,0);k<=min(i+2,keys.length-1);k++){
      const n=keys[k];if(!n.side)continue;
      const h=n.side>0?0:1;
      const kf=ramp(n.hit-.057,n.hit,t)*(1-ramp(n.end,n.end+.062,t));
      hands[h]=max(hands[h],kf);
    }
    const jump=t>=b||R.takeoff&&t<a;
    const stance=x-dir*.268, gap=.385+.098*dir*dir;
    const surface=stringY(3,stance)+stringR(3);
    const feet=[1,-1].map(side=>({
      pl:1,s:3,x:stance+side*gap,h:rad*(side*28+5*dir),
      th:rad*(4+9*max(0,side*dir)+3*v),w:.49+.15*side*dir,
      e:{kind:0,a,b:p.side?p.n.end:p.end+.014},since:max(0,t-a)
    }));
    const stomp=keys.filter(k=>!k.side).reduce((a,k)=>max(a,
      ramp(k.hit-.072,k.hit,t)*(1-ramp(k.end,k.end+.049,t))),0);
    const pulse=.5-.5*cos(2*PI*(t-start)/.47);
    const base=[stance,surface,stringZ(3,stance)];
    const pelvis=[x,surface+.561-.039*(1-dir*dir)+.023*pulse+.078*stomp,base[2]+.111];
    const hand=push?{hand:true,side:push.side,s:4,x:push.n.x,
      y:stringY(4,push.n.x)-.038,z:stringZ(4,push.n.x),w:1}:null;
    const view=55-110*ramp(39.409,39.663,t);
    return {R,view,w,stomp,dir,pulse,hands,hand,base,pelvis,feet,jump,side:p.side};
  }
  function pose(z,o,C,HY,HP,HR,EX,EY){
    const {dir:d,pulse,w}=z;
    const set=(i,v)=>{o[i]=mix(o[i],v,w)};
    const load=.9+.1*d*d-.39*z.stomp;
    set(C.lx,29*d);set(C.lz,0);set(C.hP,31+12*load);
    set(C.sP,11+5*load);set(C.cP,7+2*load);
    set(C.hR,12*d);set(C.sR,10*d);set(C.cR,5*d);
    set(C.hY,0);set(C.sY,0);set(C.cY,0);set(C.ST,-1);
    set(C.dY,0);set(C.dR,0);set(C.dP,0);
    set(HP,2+5*load); set(HR,-10*d);
    const camera=z.R.takeoff?43:z.view;
    set(HY,camera+13*d);
    set(EX,.68*d);set(EY,.31+.19*load);
    set(C.sm,.42+.45*pulse);set(C.mo,.32+.43*(1-pulse));set(C.bu,.87);
    set(C.bd,.18);set(C.st,.15);set(C.ck,.44);
  }
  return {at,pose};
}

// Split stance for the earlier phrases. Hands, shoes and camera read
// the same clock. The outgoing slides keep their original foot tracks.
function makeReaches(data){
  const runs=(data.reaches||[]).map(r=>{
    const keys=data.notes.slice(r.first,r.last+1).map(n=>{
      const side=n.s===r.s?0:n.x>data.notes[r.first].x?1:-1;
      const hit=n.attack, end=max(n.t+.012,Math.ceil(n.t*60)/60+.002);
      const slide=(r.roll && n===data.notes[r.last])?null:data.moves.find(m=>m.type==='slide'&&m.t0>=hit&&m.t1<=n.end&&m.s0===n.s);
      return {n,hit,end,side,slide};
    });
    const lanes=[1,-1].map(side=>keys.find(k=>k.side===side)?.n.x??keys[0].n.x);
    return {...r,keys,lanes};
  });
  return t=>{
    const R=runs.find(r=>r.start<t&&t<r.finish);
    if(!R)return null;
    const {keys,start,finish,a,b,s}=R;
    const w=ramp(start,a,t)*(1-ramp(b,finish,t));
    const jump=t<a&&R.enterFlight||t>=b&&R.exitFlight;
    const split=s===3, wide=s===0, high=s+1;
    let i=0;
    while(i+1<keys.length&&keys[i+1].hit<=t)i++;
    const p=keys[i],q=keys[i+1]??p;
    const cross=p.side&&p.slide||null;
    const progress=p===q?0:ramp(cross?.t0??max(p.end,q.hit-.173),q.hit,t);
    const side=mix(p.side,q.side,progress);
    const pulse=.5-.5*cos(2*PI*(t-start)/.485);
    const hands=[0,0],lanes=R.lanes.slice(),touches=[];
    function hold(side,x){
      touches.push({s:high,side,hand:true,x,y:stringY(high,x)-.038,z:stringZ(high,x),w:1});
    }
    // One hand drags the string to the middle of a short glide. The
    // receiving fingers press before the first hand lets go.
    if(cross && t>=cross.t0){
      const u=(t-cross.t0)/(cross.t1-cross.t0);
      const x=mix(cross.x0,cross.x1,u*u*(3-2*u));
      const center=(cross.x0+cross.x1)*.5;
      lanes[1]=min(x,center-.143);
      lanes[0]=max(x,center+.143);
      hands[1]=1-ramp(.545,.992,u);
      hands[0]=ramp(.02,.455,u);
      if(u<=.545)hold(-1,lanes[1]);
      if(u>=.455)hold(1,lanes[0]);
    }else{
      for(let k=max(0,i-1);k<=min(keys.length-1,i+1);k++){
        const h=keys[k];if(!h.side)continue;
        const f=h.side===1?0:1, from=keys[k-1]?.slide;
        const until=h.slide?h.slide.t0:R.roll===h.hit?R.b:h.end;
        // A sweep supplies its own approach and release.
        if((from&&t<h.hit)||(h.slide&&t>until))continue;
        const strike=ramp(h.hit-.073,h.hit,t)*(1-ramp(until,until+.084,t));
        if(strike>hands[f]){hands[f]=strike;lanes[f]=h.n.x}
        if(t>=h.hit&&t<=until)hold(h.side,h.n.x);
      }
    }
    // The trailing shoe strikes the lower string, while the leading
    // shoe braces him. Only the wide intervals require a short glide.
    const anchor=split?29.71:wide?32.115:34.024;
    const d=split?side:.23+.77*side;
    const transfer=R.roll?ramp(R.roll-.067,R.roll,t):0;
    const x=split?anchor+.137*side:mix(anchor+.795,35.22,side)+.345*transfer;
    const footX=split?anchor+.055*side:mix(anchor,34.513,side);
    const lead=split?0:mix(anchor+1.46,35.615,side);
    const stance=split?footX:(lead+footX)*.5;
    const surface=stringY(s,stance)+stringR(s);
    const base=[stance,surface,stringZ(s,stance)];
    const stomp=keys.reduce((a,k)=>k.side?a:max(a,ramp(k.hit-.063,k.hit,t)*
       (1-ramp(k.end,k.end+.074,t))),0);
    const tuck=split && cross && t>=cross.t0 ? .084*(1-side*side) : 0;
    const pelvis=[x,surface+.542+.141*stomp+.032*pulse-tuck,base[2]+.116];
    const feet=[1,-1].map((sign,j)=>{
      const fx=split?footX+sign*.36:j===0?lead:footX;
      const h=rad*(sign*(split?24:32)+5*d);
      const th=rad*(4+11*max(0,d*sign)+8*stomp);
      const pressure=j===0?.46+.18*side:.41+.39*stomp;
      const foot={s,x:fx,pl:1,w:pressure,h,th,e:{kind:0,a,b},since:max(0,t-a)};
      // Lift the striking shoe well before the return, then roll
      // down through the toe. Never detach the supporting shoe.
      if(j===1&&i+1<keys.length&&p.side&&!q.side&&t>=p.hit&&t<q.hit){
        const v=ramp(max(p.hit,q.hit-.159),q.hit,t), lift=sin(PI*v)**2;
        if(lift>.0001)return {s,x:fx,pl:0,step:v,v,h,th:th+.29*lift,
          C:[fx,stringY(s,fx)+stringR(s)+.276*lift,stringZ(s,fx)-.125*lift],e:{kind:1}};
      }
      return foot;
    });
    // When the treble hand finishes a phrase, carry the weight to
    // that wire one shoe at a time. It becomes the next skating track.
    const view=split?R.az-112*ramp(19.634,19.884,t):R.az;
    return {R,w,view,jump,base,pelvis,feet,stomp,dir:d,pulse,hands,lanes,high,
      touches,brace:!split,side:p.side,early:true,roll:R.roll};
  };
}
