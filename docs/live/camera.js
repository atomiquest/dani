import {Vector3, MathUtils} from 'three';
const {clamp,smoothstep,degToRad}=MathUtils;
const home=[-47,16,7.6],introDuration=3.2;
const $=id=>document.getElementById(id);
const wrap=a=>((a+180)%360+360)%360-180;

// The zoom setting is a visible height in cm at the subject. Only the orbit
// controls have inertia. All tracking samples come from the same audio time.
export function createCamera(camera,performer,query,invalidate,wake){
  const view=$('viewport'),tip=$('cameraTip'),notation=$('notation');
  const pointers=new Map(),target=new Vector3(),center=new Vector3(33,-1.2,0);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(matchMedia('(pointer:coarse)').matches)tip.textContent='Drag to rotate · Pinch to zoom';
  const limit=([a,b,z])=>[wrap(a),clamp(b,3,88),clamp(z,1.9,845)];
  const preset=query.get('cam'),cam=(preset||'').split(',').map(Number);
  const custom=cam.length===3&&cam.every(Number.isFinite);
  let automatic=!custom&&preset!=='wide'&&query.get('intro')!=='0';
  let release=0;
  let desired=custom?limit(cam):home.slice();
  let current=desired.slice(),previous=0,mode='';
  function tab(visible){
    notation.hidden=!visible;
    $('tabToggle').setAttribute('aria-pressed',String(visible));
    invalidate();
  }
  tab(query.get('tab')!=='0');
  $('tabToggle').onclick=()=>tab(notation.hidden);
  function select(name){
    if(mode===name)return;
    mode=name;
    for(const id of ['whole','closeup','fullStage'])$(id).setAttribute('aria-pressed',String(mode===id));
  }
  function go(params,name=''){
    if(automatic&&!reduce&&time>0&&time<introDuration)release=1;
    automatic=false;
    desired=limit(params);
    select(name);
    tip.classList.add('done');
    wake();invalidate();
  }
  function wide(){
    const a=view.clientWidth/view.clientHeight;
    if(a<.88)return [-74,51,clamp(70/a,notation.hidden?138:162,182)];
    return [-24,27,Math.max(76,127/a)];
  }
  function stage(a=view.clientWidth/view.clientHeight){
    const narrow=1-smoothstep(a,.5,1.4);
    return [8.5*narrow,17-4*narrow,clamp((307-68*narrow)/a,178,640)];
  }
  if(preset==='wide')select('whole');
  if(preset==='stage'||automatic)select('fullStage');
  // Logarithmic interpolation keeps the zoom even. Sampling the audio
  // clock handles pausing, rewinding and changing playback speed.
  function opening(t,wideShot){
    if(t<=0)return wideShot;
    if(reduce||t>=introDuration)return home.slice();
    const u=smoothstep(t,0,introDuration),[a,b,z]=wideShot;
    return [a+(home[0]-a)*u,b+(home[1]-b)*u+7*Math.sin(Math.PI*u)**2,
            z*Math.pow(home[2]/z,u)];
  }
  // Sample both sides of the playhead to ease rapid steps without any
  // dependence on the previous frame. Reuse this follow point at handoff.
  const soft=new Vector3(),p=new Vector3();
  function follow(out,t,state,z,aspect){
    const weight=.56+.39*(1-smoothstep(z,1.9,4.9));
    out.lerpVectors(state.pos,state.head,weight);
    soft.set(0,0,0);
    for(const shift of [-.12,-.06,.06,.12]){
      const other=performer.state(t+shift);
      soft.add(p.lerpVectors(other.pos,other.head,weight));
    }
    return out.add(soft.multiplyScalar(.25).sub(out).multiplyScalar(.52).clampLength(0,Math.min(.8,z*aspect*.085)));
  }
  // Hold the middle of the opening run while he alternates strings, then
  // pan with the last slide into the normal follow shot.
  function focus(t){
    const state=performer.state(t);
    return new Vector3().lerpVectors(state.pos,state.head,.56);
  }
  const phrase=focus(2.12).lerp(focus(2.23),.35),landing=focus(3.0);
  const endState=performer.state(introDuration),finish=new Vector3(),aim=new Vector3();
  const whole=()=>go(wide(),'whole');
  const close=()=>go([MathUtils.radToDeg(performer.state(time).yaw),13,5.25],'closeup');
  const zoom=factor=>go([desired[0],desired[1],desired[2]*factor]);
  const orbit=(x,y)=>go([desired[0]+x,desired[1]+y,desired[2]]);
  const reset=()=>go(home);
  let time=0;
  $('closeup').onclick=close;
  $('whole').onclick=whole;
  $('fullStage').onclick=()=>go(stage(),'fullStage');
  $('resetCam').onclick=reset;
  $('zoomIn').onclick=()=>zoom(.75);
  $('zoomOut').onclick=()=>zoom(4/3);
  view.ondblclick=()=>current[2]<5.5?reset():close();
  view.addEventListener('wheel',e=>{
    e.preventDefault();
    zoom(Math.exp(clamp(e.deltaY*(e.deltaMode===1?.035:e.deltaMode===2?.35:.0017),-.38,.38)));
  },{passive:false});
  function gap(){
    const [a,b]=pointers.values();
    return Math.max(12,Math.hypot(a.x-b.x,a.y-b.y));
  }
  view.onpointerdown=e=>{
    if(e.button!==0)return;
    view.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    view.classList.add('grabbing');
    wake();
  };
  view.onpointermove=e=>{
    const point=pointers.get(e.pointerId);
    if(!point)return;
    const dx=e.clientX-point.x,dy=e.clientY-point.y;
    const old=pointers.size===2?gap():0;
    point.x=e.clientX;point.y=e.clientY;
    if(old)zoom(old/gap());
    else if(pointers.size===1){
      const scale=245/Math.max(430,Math.min(980,view.clientWidth));
      orbit(-dx*scale,dy*scale*.72);
    }
  };
  view.onpointerup=view.onpointercancel=view.onlostpointercapture=e=>{
    pointers.delete(e.pointerId);
    if(!pointers.size)view.classList.remove('grabbing');
  };
  function key(e){
    if(e.altKey||e.ctrlKey||e.metaKey)return false;
    switch(e.key){
      case 'ArrowLeft': orbit(-9,0);break;
      case 'ArrowRight': orbit(9,0);break;
      case 'ArrowUp': orbit(0,6);break;
      case 'ArrowDown': orbit(0,-6);break;
      case '+':case '=':zoom(.81);break;
      case '-':case '_':zoom(1/.81);break;
      case 'r':case 'R':reset();break;
      default:return false;
    }
    return true;
  }
  function frame(t,state,aspect){
    time=t;
    const wideShot=stage(aspect);
    if(automatic){
      current=desired=opening(t,wideShot);
      select(t<=0?'fullStage':'');
    }else if(mode==='whole'||mode==='fullStage'){
      desired=mode==='whole'?wide():wideShot;
      if(previous===0)current=desired.slice();
    }
    const now=performance.now(),dt=clamp(now-previous,5,50);previous=now;
    const ease=reduce?1:1-Math.exp(-dt/(pointers.size?28:100));
    if(release)release=release<.001?0:release*(1-ease);
    const turn=wrap(desired[0]-current[0]),tilt=desired[1]-current[1],dolly=Math.log(desired[2]/current[2]);
    const moving=Math.abs(turn)+Math.abs(tilt)+Math.abs(dolly)*70>.045;
    if(!moving)current=desired.slice();
    else{
      current[0]=wrap(current[0]+ease*turn);
      current[1]+=ease*tilt;
      current[2]*=Math.exp(ease*dolly);
    }
    const a=degToRad(current[0]),z=current[2];
    // Keep the eye above the riser and stacks when looking from backstage.
    // From the audience side, low shots can include the full stage.
    const rear=smoothstep(Math.abs(current[0]),84,125);
    const minPitch=rear*54*smoothstep(z,63,160);
    const b=degToRad(Math.max(current[1],minPitch));
    const wideBlend=smoothstep(z,11,71);
    // Pull up from the guitar towards the kit as the view opens out.
    // The blend also works with pinch, mouse wheel and shared orbit links.
    const room=smoothstep(z,wideShot[2]*.55,wideShot[2])*(1-smoothstep(Math.abs(current[0]),26,91));
    const narrow=1-smoothstep(aspect,.5,1.4);
    const portrait=aspect<.88?smoothstep(z,65,161)*(1-rear)*(1-room)*smoothstep(Math.abs(current[0]),38,74):0;
    // Keep the neck in the middle as the camera opens out to the full set.
    const guitarX=29-10*portrait;
    center.set(guitarX+room*(32-guitarX),room*(21+27*narrow),-1-3*portrait);
    const glide=!reduce&&t<introDuration?(automatic?1:release):0;
    if(glide<1)follow(target,t,state,z,aspect).lerp(center,wideBlend);
    if(glide){
      const u=smoothstep(t,0,introDuration),end=smoothstep(t,2.98,introDuration);
      const pull=(1-u)*(wideShot[2]*Math.pow(home[2]/wideShot[2],u)-home[2])/(wideShot[2]-home[2]);
      aim.lerpVectors(phrase,landing,smoothstep(t,2.745,3));
      if(end>0)aim.lerp(follow(finish,introDuration,endState,home[2],aspect),end);
      aim.lerp(center.set(32,21+27*narrow,-1),pull);
      if(glide===1)target.copy(aim);else target.lerp(aim,glide);
    }
    const height=z*(1+(1-wideBlend)*Math.max(0,.52/aspect-1));
    // Blend a physical dolly with a lens change without a speed break.
    const reach=140-30*narrow*(1-smoothstep(Math.abs(current[0]),36,74))+Math.max(0,z-wideShot[2])*.33;
    const dollyDistance=height/(2*Math.tan(degToRad(17)));
    const d=dollyDistance/Math.pow(1+(dollyDistance/reach)**4,.25);
    camera.fov=MathUtils.radToDeg(2*Math.atan(height/(2*d)));
    camera.aspect=aspect;
    camera.near=Math.max(.04,d*.006);
    // Leave room under the guitar for the playback and camera controls.
    const vh=view.clientHeight;
    const controls=(vh<=560?96:view.clientWidth<=740?145:185)/vh;
    const margin=clamp(controls-.265,0,.07);
    const headroom=portrait*clamp((notation.hidden?24:10)/vh,.012,.064);
    const clearBody=clamp(controls-.196,0,.088)*wideBlend*(1-room)*(1-portrait);
    const lift=headroom+clearBody*(1-glide)+room*margin*(1-.49*narrow)
      +(1-wideBlend)*clamp(98/vh-.27,0,.076)*(1-.3*glide*(1-smoothstep(t,2.85,3.2)));
    if(lift)camera.setViewOffset(aspect,1,0,lift,aspect,1);
    else camera.clearViewOffset();
    camera.position.set(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)).multiplyScalar(d).add(target);
    camera.lookAt(target);camera.updateMatrixWorld();
    return moving||release>0;
  }
  function share(params){
    params.set('view','3d');
    if(automatic){
      if(preset==='stage')params.set('cam','stage');
    }else if(mode==='fullStage'){params.set('cam','stage');params.set('intro','0')}
    else if(mode==='whole')params.set('cam','wide');
    else params.set('cam',desired.map(n=>+n.toFixed(2)).join(','));
    if(notation.hidden)params.set('tab','0');
  }
  function restart(){automatic=true;release=0}
  return {frame,key,share,restart};
}
