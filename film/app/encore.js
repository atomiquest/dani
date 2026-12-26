// Arm targets are shoulder-relative in rig centimetres. The existing two-bone
// solver still sets reach and keeps the wrists outside his hair and torso.
const ease = (a,b,t) => {
  const x = Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
};
const mix = (a,b,w) => a+(b-a)*w;
const {sin,cos,PI}=Math;

// Called after channel interpolation, so the hair solver also sees the gag.
export function encore(t,c,C,AL,AR,BL,RK,HY,HP,HR,EX,EY,OL,OR) {
  if (t<=41.91 || (t>=44.54 && t<=47.025)) return c;
  const wind=t<44.54;
  const e=wind ? ease(41.91,42.14,t)*(1-ease(44.33,44.54,t)) : ease(47.025,47.26,t);
  const set=(i,v) => { c[i]=mix(c[i],v,e); };
  const face=(mouth,smile,brows,lids,cheek,strain) => {
    set(C.mo,mouth); set(C.sm,smile); set(C.bu,brows); set(C.bd,0);
    set(C.ck,cheek); set(C.st,strain); set(BL,lids);
  };
  const arm=(i,x,y,z,swivel,roll,wrist,curl) => {
    set(i,x); set(i+1,y); set(i+2,z); set(i+3,swivel);
    set(i+6,roll); set(i+7,wrist); set(i+8,curl);
    // The drag channels belong to the previous pose, not to the pinwheel.
    const d=i===AL?OL:OR;
    set(d,0);set(d+1,0);set(d+2,0);
  };
  if (wind) {
    // He loses his balance, pedals faster and faster, then freezes with
    // both palms in the air as if that was exactly what he meant to do.
    const a=t-42.10, phase=2*PI*(1.68*a+.46*a*a);
    const stop=ease(43.89,44.14,t), run=1-stop;
    for (const i of [AL,AR]) {
      const side=i===AL?1:-1, u=phase+(side===1?0:PI-.31);
      const swoop=sin(u), lift=cos(u);
      arm(i, mix(4.7+2.7*swoop,5.15,stop), mix(6.32*lift,5.75,stop),
        mix(side*4.45*swoop+1.25,1.35,stop), 15+run*27*swoop,
        40+run*25*lift, -13+run*17*swoop, 1);
    }
    const bob=sin(phase-.54)*run;
    set(C.sR,5.4*bob);set(C.cR,3.8*bob);set(C.sY,-7+run*6*cos(phase));
    set(C.sP,-5);set(C.cP,-6+run*3*sin(phase));
    set(HP,-5+run*6*cos(phase-.48));set(HR,-10*bob-11*stop);
    set(HY,-7+run*9*sin(phase-.75));set(EX,.50*bob);set(EY,.04+.25*run*cos(phase-.45));
    face(.92-.79*stop+.07*bob,.015+.86*stop,1,-.8+.41*stop,.1+.42*stop,.16*run);
    set(RK,0);
  } else {
    // One grand salute, then the three little pitch dips make his arm
    // ratchet down a notch each time. He tries once more before folding.
    const pop=ease(47.22,47.45,t), swell=ease(47.38,49.70,t);
    const beat=(p)=>ease(p-.065,p+.025,t)*(1-ease(p+.025,p+.19,t));
    const a=beat(49.869), b=beat(50.249), d=beat(50.610);
    const dip=a+b+d, loss=.20*ease(49.81,49.91,t)+.25*ease(50.19,50.30,t)+.29*ease(50.55,50.66,t);
    const rally=ease(50.85,51.075,t), off=ease(51.119,51.385,t);
    const nod=ease(51.166,51.41,t), rebound=ease(51.41,51.495,t)*(1-ease(51.495,51.60,t));
    const power=(1-off)*(1-loss+.66*rally-.19*dip);
    const theta=(-72+117*power)*PI/180, flinch=dip*(1-off);
    arm(AR,7.95*cos(theta),7.95*sin(theta),1.75+flinch*1.25+2.7*off,
        12+30*(1-power),-6+35*(1-power),-13+11*power,13+81*flinch+15*off);
    arm(AL,mix(1.75,2.4,off),mix(-5.3,-6.15,off),mix(2.4,4.35,off),
        66-44*off,12+29*off,14-35*off,98-79*off);
    set(RK,1-off);
    set(C.sP,-7-2*pop+6*flinch+28*off);
    set(C.cP,-7+3*loss+8*flinch+28*off);
    set(C.sY,7+14*swell-13*off);set(C.cY,5+7*swell-16*off);
    set(C.sR,-2-5*flinch-4*off);set(C.cR,-1+7*flinch-8*off);
    set(HP,-24+6*pop+22*flinch+84*nod-7*rebound);
    set(HR,-8+6*swell+12*flinch-16*nod);
    set(HY,3+20*swell-23*flinch-29*nod);
    set(EX,-.7*flinch);set(EY,-.16+.50*flinch+.42*nod);
    const blink=beat(48.24);
    face((.88-.70*pop)*(1-off)+.65*flinch+.24*nod,
      (1.15-.72*loss+.39*rally)*(1-.88*flinch)*(1-off),
      .34+.52*flinch, mix(-.47+1.45*blink-.28*flinch,1,nod),
      .63*(1-off),.48*flinch);
  }
  return c;
}


