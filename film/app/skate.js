// Feet follow the original contact tracks. Group the short glides so a change
// of fret doesn't reset his posture or send the arms through a whole new swing.
const smooth=(a,b,t)=>{
  const u=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return u*u*(3-2*u);
};
const mix=(a,b,w)=>a+(b-a)*w;
const endDance=37.16;
export function makeSkate(moves){
  // A fractional string lane is a double stop. Give both hands back to the
  // tap pose while he straddles the two strings, including its sliding exit.
  const reserved=m=>m.type==='haul'||m.type==='spin'||m.type==='flip'||
    m.pair!=null||(!Number.isInteger(m.s0)&&m.s0===m.s1);
  const runs=[],blocks=moves.filter(reserved);
  for(const m of moves){
    if(m.t0>=endDance) break;
    if(m.type!=='slide'||reserved(m))continue;
    const dx=m.x1-m.x0,d=m.t1-m.t0;
    const tuck=m.accent?smooth(.115,.19,d)*smooth(4,11,Math.abs(dx)):0;
    const leg={a:m.t0,b:m.t1,d,dir:Math.sign(dx),tuck,
      reach:smooth(3,14,Math.abs(dx))};
    const last=runs.at(-1);
    if(last && m.t0-last.b<.38 && !blocks.some(k=>k.t0>=last.b && k.t1<=m.t0)){
      last.b=m.t1;
      last.legs.push(leg);
    }else runs.push({a:m.t0,b:m.t1,legs:[leg]});
  }
  for(const r of runs){
    r.start=r.a-.17; r.end=Math.min(r.b+.21,endDance);
    for(const k of blocks){
      if(k.t1<=r.a)r.start=Math.max(r.start,k.t1);
      if(k.t0>=r.b)r.end=Math.min(r.end,k.t0);
    }
    const finish=r.legs.at(-1);
    r.stop=finish.dir<0 ? .55+.45*finish.reach : .22*finish.reach;
  }
  // Share the lean across the quick G and B exchanges. Let the
  // alternating tap steps and the final hand pull take over at each end.
  function runAt(t){
    const a=t<43?37.16:44.48, b=t<43?41.83:46.21;
    if(t<=a||t>=b)return null;
    const w=smooth(a,a+.19,t)*(1-smooth(b-.19,b,t));
    const age=t-a,phase=2*Math.PI*age/1.82;
    return {w,edge:-Math.cos(phase),pump:.5+.5*Math.cos(phase*2),
      tuck:0,extension:.1,brake:0,stop:0};
  }
  function at(t){
    if(t>=endDance)return runAt(t);
    const r=runs.find(v=>v.start<t&&t<v.end);
    if(!r)return null;
    const {a,b,start,end,legs,stop}=r;
    const w=smooth(start,Math.min(end,start+.16,a+.055),t)*
      (1-smooth(Math.max(start,Math.min(b,end-.145)),end,t));
    // Ease across changes of direction. Let the shoulders trail a reversal
    // and reserve the deepest tuck for the travelling part of long slides.
    let edge=legs[0].dir,tuck=0,extension=0;
    for(const l of legs){
      const cross=smooth(l.a-.10,l.a+.125,t);
      edge=mix(edge,l.dir,cross*(.58+.42*l.reach));
      const stroke=smooth(l.a-.105,l.a+Math.min(.055,.25*l.d),t)*
        (1-smooth(l.b-.046,l.b+.125,t));
      tuck+=stroke*l.tuck*(1-tuck);
      extension+=stroke*l.reach*(1-extension);
    }
    const brake=smooth(b-Math.min(.132,(b-a)*.39),b+.056,t);
    const pump=mix(.5+.5*Math.cos(2*Math.PI*(t-a-.04)/.86),1,tuck);
    return {w,brake,edge,pump,tuck,extension,stop};
  }
  function pose(t,c,C,AL,AR,OL,OR,HP,HR){
    const s=at(t); if(!s)return;
    const {w,brake,edge,pump,tuck,extension,stop}=s;
    const set=(i,v)=>{c[i]+=(v-c[i])*w};
    const ride=1-brake,low=tuck*ride,skid=stop*brake;
    // Carve with a low inside shoulder, then throw the weight back against
    // the direction of travel. On the way back to the body, turn sideways
    // into the stop. In the other direction, rise with arms out like a surfer.
    const lean=edge*(ride*(.77+.23*extension)-brake*.38-skid*.39);
    set(C.lx,lean*(8+3*low)); set(C.lz,0);
    set(C.hP,13+4*pump+8*low-11*brake+6*skid);
    set(C.sP,6+7*low-7*brake);set(C.cP,1+3*low-5*brake);
    set(C.hR,lean*3);set(C.sR,lean*(7+3*low));set(C.cR,lean*4);
    set(C.hY,edge*(4+9*skid));set(C.sY,edge*(-8+16*skid));set(C.cY,edge*(-8-6*low+19*skid));
    set(C.ST,-1-4*low+3*brake-4*skid);
    set(HP,-5+4*low-6*brake);set(HR,-lean*8);
    set(C.sm,.84+.15*brake);set(C.mo,.2+.15*pump+.3*brake);set(C.bu,.18+.53*brake);
    for(const i of [AL,AR]){
      // The leading hand skims low by his knee. The free arm sweeps high
      // behind him. Open both palms to catch the stop, one higher on a skid.
      const side=i===AL?1:-1, front=side*edge;
      const sweep=front*ride,catchArm=front*skid;
      set(i,6.6-1.6*low-(.75+.22*low)*sweep+.3*brake);
      set(i+1,.15-.5*low-(2.3+3.1*low)*sweep+.72*(1-pump)+2.4*brake+2.35*catchArm);
      set(i+2,.85+(3+1.05*low)*sweep-2.95*catchArm);
      set(i+3,19+sweep*9-6*catchArm);
      set(i+6,64+8*sweep-14*low-12*catchArm);
      set(i+7,-14+6*sweep+3*skid);set(i+8,7+14*low);
      const j=i===AL?OL:OR;set(j,0);set(j+1,0);set(j+2,0);
    }
  }
  return {at,pose};
}
