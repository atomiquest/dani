// Optical close-ups in the existing takes. The path is sampled from the 3D
// performance at fixed times, so frame requests can arrive in any order.
import * as THREE from 'three';
const {sin,cos,tan,atan,PI,hypot,exp,min,max}=Math;
const rad=PI/180, V=THREE.Vector3, blend=(a,b,u)=>a+(b-a)*u;
const step=(a,b,t)=>{const u=max(0,min(1,(t-a)/(b-a)));return u*u*u*(10+u*(6*u-15))};
const windowAt=(a,b,c,d,t)=>step(a,b,t)*(1-step(c,d,t));
const smoothing=(p,sigma)=>{
  const radius=Math.ceil(sigma*3);
  const K=Array.from({length:radius+1},(_,i)=>exp(-.5*(i/sigma)**2));
  return p.map((_,i)=>{
    const point=new V();let total=0;
    for(let j=-radius;j<=radius;j++){
      const w=K[Math.abs(j)];
      point.addScaledVector(p[min(p.length-1,max(0,i+j))],w);total+=w;
    }
    return point.multiplyScalar(1/total);
  });
};
const sample=(points,t)=>{
  const k=min(points.length-1.00001,max(0,t*60)),i=Math.floor(k);
  return points[i].clone().lerp(points[i+1],k-i);
};
// Lens changes begin on the approach and hold across each phrase.
const cues={
  glide:t=>{
    const arm=windowAt(5.35,6.33,7.05,8.06,t);
    return [step(5.35,6.41,t)*(1-step(8.56,9.85,t)),805-186*arm,-69+19*arm,13+6*arm];
  },
  travel:t=>[windowAt(10.61,11.63,12.55,13.44,t),605,58,19],
  behind:t=>[1,777-321*step(21.43,22.18,t),-38-23*step(19.75,22.15,t),17+8*step(19.75,22.15,t)],
  orbit:t=>[windowAt(32.76,33.83,34.7,35.56,t),625,56,28],
  strings:t=>[1,735+55*step(17.33,19.5,t),82-11*step(17.3,19.77,t),12],
  high:t=>[windowAt(24.05,25.09,25.72,26.94,t),660,56,36],
  crane:t=>[windowAt(27.64,28.53,31.13,31.77,t),625+45*step(29.27,30.16,t)+90*step(30.36,30.66,t)+420*step(30.435,30.94,t)-445*step(31.11,31.57,t),-48+16*step(29.3,31.5,t),16],
  hero:t=>[1,751+25*step(37,39.55,t),60+6*step(37,39.55,t),12],
  closeB:t=>[1,735,-49-6*step(39.54,42.1,t),19],
  closeA:t=>[1,855+25*step(42.12,42.84,t)-232*step(43.66,44.18,t),-58-8*step(43.59,44.2,t),10],
  finale:t=>[1,615+85*step(45.75,46.19,t)+475*step(46.015,46.428,t)-324*step(46.68,46.99,t)+230*step(47.06,48.85,t),51-16*step(45.64,46.21,t)+26*step(47.12,50.7,t),20-5*step(45.88,46.26,t)-8*step(46.9,51.58,t)]
};
// A second camera watches the same performance, with no feedback into
// the performer's eye line or foot positions during the director's rehearsal.
export function danceCuts(name,frame){
  if(name==='closeA')return 2510;  // first displayed tap
  if(name==='finale')return 2676;  // take-off after the last tap
  return frame;
}
function footCamera(F,NS){
  const steps=Array.from({length:NS},(_,i)=>{
    const j=min(2675,max(2510,i));
    return new V().fromArray(F,j*3);
  });
  const rail=smoothing(steps,1.67);
  return (pose,t)=>{
    const foot=sample(steps,t), glide=sample(rail,t);
    const settle=step(41.84,42.29,t), exit=step(43.51,44.18,t);
    const a=(23-9*step(41.84,43.36,t)+8*exit)*rad;
    const b=(22+6*step(42.05,44.22,t))*rad;
    const units=530+27*settle-84*exit, distance=11;
    const away=new V(sin(a)*cos(b),sin(b),cos(a)*cos(b));
    const up=new V(-sin(a)*sin(b),cos(b),-cos(a)*sin(b));
    // Let the shoes travel across the frame on a slide. Limit the lag
    // on a fast reversal and leave room for the illuminated fret wire.
    const dx=glide.x-foot.x;
    const move=sample(steps,t+.5/60).x-sample(steps,t-.5/60).x;
    const drift=(.12+.07*exit)*Math.tanh(dx/.5);
    const trail=.20*Math.tanh(move/.69)*step(28.29,28.85,foot.x);
    // At frets 15 and 13 (on B), he lands further from the left wire.
    const lead=.19-.21*step(28.4,31.1,foot.x)+.28*windowAt(31.38,31.79,32.2,34.4,foot.x);
    const mark=new V(foot.x-lead+min(drift,.04+.12*exit)-trail,1.13,glide.z);
    pose.pos.copy(mark).addScaledVector(away,distance);
    pose.target.copy(mark).addScaledVector(up,-42/units);
    pose.roll=0;
    pose.fov=2*atan(960/(units*distance))/rad;
    pose.focus=foot.sub(pose.pos).dot(pose.target.clone().sub(pose.pos).normalize())-.08;
    pose.aperture=20;
    pose.footDetail=true;
    return pose;
  };
}

// The downstroke and the catch are only a few frames apart. Frame the
// face and the string together. Let the hands rise in the image before
// following the shoulders up. Each key is an absolute frame at 60 fps,
// aim in cm, azimuth, elevation, pixels per cm at the aim point.
const pulls=[
  {shot:'crane',keys:[
    [1843, 27.81, 2.87, 1.3, -22, 12, 382],
    [1846, 27.67, 2.24, 1.47, -23, 11, 528],
    [1849, 27.62, 2.12, 1.47, -24, 9, 586],
    [1853, 27.69, 2.18, 1.45, -25, 7, 561],
    [1854, 27.7, 2.346, 1.34, -25.5, 6, 535],
    [1855, 27.84, 2.68, 1.16, -26, 5, 517],
    [1856, 27.98, 2.77, 0.97, -26.5, 4, 512],
    [1858, 28.07, 2.83, 0.53, -28, 4, 526],
    [1861, 28.1, 2.86, 0.53, -30, 5, 538],
    [1863, 28.09, 2.84, 0.66, -34, 6, 518],
    [1865, 27.89, 2.5, 1.2, -38, 7, 522],
    [1867, 27.79, 2.3, 1.34, -43, 8, 530],
    [1872, 27.59, 2.22, 1.41, -54, 7, 565],
    [1879, 27.55, 2.16, 1.41, -61, 5, 573],
    [1883, 27.67, 2.38, 0.99, -60, 6, 512]
  ]},
  {shot:'finale',keys:[
    [2774, 33.99, 2.84, 0.65, 19, 7, 410],
    [2775, 33.31, 2.365, 0.6, 21, 7, 474],
    [2777, 33.18, 2.21, 0.59, 24, 7, 555],
    [2781, 33.13, 2.35, 0.52, 27, 6, 565],
    [2784, 33.0, 2.6, 0.29, 28, 5, 527],
    [2786, 32.77, 2.87, -0.16, 29, 4, 509],
    [2790, 32.64, 2.845, -0.36, 31, 5, 535],
    [2795, 32.69, 2.83, -0.35, 35, 6, 535],
    [2799, 32.91, 2.9, -0.11, 39, 7, 524],
    [2802, 33.07, 2.89, 0.07, 42, 8, 504],
    [2804, 33.2, 2.66, 0.28, 44, 9, 514],
    [2806, 33.28, 2.27, 0.44, 45, 10, 544],
    [2808, 33.47, 2.44, 0.48, 44, 9, 499]
  ]}
];
// Monotone cubic interpolation eases changes of direction without
// overshooting a key. Replaying one isolated frame gives the same view.
function pullLens(pose,t){
  const frame=t*60;
  const take=pulls.find(q=>pose.name===q.shot && frame>=q.keys[0][0]-.5 && frame<q.keys.at(-1)[0]+.5);
  if(!take)return false;
  const K=take.keys, k=max(0,min(K.length-2,K.findLastIndex(p=>p[0]<=frame)));
  const A=K[k],B=K[k+1], span=B[0]-A[0], u=max(0,min(1,(frame-A[0])/span));
  const slope=(j,c)=>(K[j+1][c]-K[j][c])/(K[j+1][0]-K[j][0]);
  const tangent=(j,c)=>{
    if(j===0)return slope(0,c);
    if(j===K.length-1)return slope(j-1,c);
    const a=slope(j-1,c),b=slope(j,c);
    return a*b<=0?0:2*a*b/(a+b);
  };
  const key=c=>blend(A[c],B[c],u*u*(3-2*u))
    +span*u*(1-u)*((1-u)*tangent(k,c)-u*tangent(k+1,c));
  const a=key(4)*rad,b=key(5)*rad,distance=6.50;
  pose.target.set(key(1),key(2),key(3));
  pose.pos.copy(pose.target).addScaledVector(new V(sin(a)*cos(b),sin(b),cos(a)*cos(b)),distance);
  pose.fov=2*atan(960/(key(6)*distance))/rad;
  pose.roll=0;
  pose.focus=distance-.20;
  pose.aperture=13;
  pose.handDetail=true;
  return true;
}

export function closeLens(B,CH,F,NS,performance=false){
  const feet=performance?footCamera(F,NS):null;
  const marks=Array.from({length:NS},(_,i)=>new V().fromArray(B,3*i));
  const soft=smoothing(marks,7.2),match=smoothing(marks,2.4),focus=smoothing(marks,1.55);
  const path=marks.map((p,i)=>{
    const v=match[i].clone().sub(soft[i]),d=hypot(v.x,v.z);
    const strength=step(.24,1.57,d);
    return soft[i].clone().add(new V(v.x*strength*.85,v.y*.24,v.z*strength*.85));
  });
  const centers=smoothing(path,1.35);
  return (pose,t)=>{
    if(performance && pullLens(pose,t))return pose;
    if(feet && pose.name==='closeA')return feet(pose,t);
    const cue=cues[pose.name]; if(!cue)return pose;
    const [w,height,az,el]=cue(t); if(w<=0)return pose;
    const a=az*rad,b=el*rad;
    const mid=sample(centers,t), subject=sample(focus,t);
    // Give both hands room. Follow the neck, not every alternating tap.
    const still=windowAt(37.09,37.31,41.69,41.89,t)+windowAt(44.50,44.72,46.10,46.29,t);
    if(still>0){
      const look=new V(34.33,2.57,.96);
      mid.lerp(look,still);
      subject.lerp(look,still);
    }
    // Hold the center of the stance as he reaches across two strings.
    for(const [start,a,b,end,x,y,z] of [
      [6.235,6.47,7.076,7.32,35.11,2.5,-.81],
      [11.49,11.82,12.58,12.836,34.39,2.5,-1.59],
      [19.32,19.51,21.68,21.906,29.71,2.5,.93],
      [28.39,28.60,29.14,29.434,35.11,2.5,-.81],
      [33.56,33.88,34.64,34.97,34.39,2.5,-1.59]
    ]){
      const k=windowAt(start,a,b,end,t);
      if(k>0){const look=new V(x,y,z); mid.lerp(look,k);subject.lerp(look,k*.75)}
    }
    const distance=18, units=height/3.4;
    const lensFov=2*atan(960/units/distance)/rad;
    const away=new V(sin(a)*cos(b),sin(b),cos(a)*cos(b));
    const camera=mid.clone().addScaledVector(away,distance);
    const down=new V(sin(a)*sin(b),-cos(b),cos(a)*sin(b));
    const target=mid.clone().addScaledVector(down,162/units);
    // Give the outstretched hand space to finish the last gesture.
    if(pose.name==='finale'){
      const handRoom=54*step(48.4,49.94,t);
      target.addScaledVector(new V(cos(a),0,-sin(a)),-handRoom/units);
    }
    const v=new V();
    const aim=pose.target.clone().lerp(target,w);
    pose.pos.lerp(camera,w);v.copy(aim).sub(pose.pos).normalize();
    pose.fov=blend(pose.fov,lensFov,w);
    pose.roll*=1-.70*w;
    pose.focus=blend(pose.focus,subject.sub(pose.pos).dot(v)-.18,w);
    pose.target.copy(pose.pos).addScaledVector(v,pose.focus);
    pose.aperture=blend(pose.aperture,36,w);
    return pose;
  };
}
