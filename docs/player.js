import {attachStream} from './stream.js';
import peaks from './wave.js';
const $=name=>document.getElementById(name),all=q=>[...document.querySelectorAll(q)];
const deck=$('deck'),video=$('film'),wave=$('waveform'),seek=$('seek'),waveBox=wave.parentNode;
const solo=new Audio(),query=new URL(location.href).searchParams;
let film=video,live=null,loadingScene=null,getting=false,attempt=0,stream=null,recording=null;
const isLive=()=>film===solo;
const length=51.6,clip=t=>Math.max(0,Math.min(length,t)),time=t=>'0:'+String(Math.floor(clip(t))).padStart(2,'0');
const icon=(button,name,label)=>{
  button.querySelector('use').setAttribute('href','#'+name);
  button.setAttribute('aria-label',label);
  button.title=label;
};
let onScreen=false,drag=false,raf=0,timeout,toastTimer,chosen=0,resumeOnClose=false,stopped=false,pending=false;
const initial=Number(new URL(location.href).searchParams.get('t'));
let at=Number.isFinite(initial)&&initial>0&&initial<length?initial:0;
const updateLabel=()=>{
  $('start').querySelector('span').textContent=at?'Play '+time(at):stopped?'Replay video':'Play video';
  $('start').querySelector('use').setAttribute('href',stopped&&!at?'#again':'#play');
};
function toast(msg){
 clearTimeout(toastTimer);
 $('toast').textContent=msg;toastTimer=setTimeout(()=>$('toast').textContent='',2900);
}
function atmosphere(){
 let seed=180;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const count=matchMedia('(prefers-reduced-motion: reduce)').matches?0:64;
 for(let j=0;j<count;j++){
    const spark=document.createElement('i'),r=random()**3*3+.7;
    spark.style.cssText='left:'+random()*100+'%;top:'+(random()*92+7)+'%;height:'+r+'px;width:'+r+'px;animation-duration:'+(random()*9+5)+'s;animation-delay:-'+random()*14+'s';
    $('dust').append(spark);
 }
}
let track=[],prev=-1;
function layoutWave(){
 const w=wave.clientWidth,h=wave.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
 wave.width=w*dpr;wave.height=h*dpr;
 const count=Math.max(1,Math.floor(w/4));
 track=Array.from({length:count},(_,i)=>{
    const start=Math.floor(i*peaks.length/count),end=Math.ceil((i+1)*peaks.length/count);
    const v=peaks.slice(start,end);
    const avg=v.reduce((r,n)=>r+n,0)/v.length;
    return h*(.08+Math.min(.67,(.58*avg+.42*peaks[start])/148));
 });
 prev=-1;progress(onScreen?film.currentTime:at);
}
function progress(t){
 const p=clip(t||0)/length;
 if(!drag)seek.value=t;
 seek.setAttribute('aria-valuetext',time(t)+' of 0:52');
 const stamp=t>=length-.025?'0:52':time(t);
 if($('time').textContent!==stamp)$('time').textContent=stamp;
 waveBox.style.setProperty('--progress',p*100+'%');
 let end=Math.floor(p*track.length);
 if(prev===end)return;
 prev=end;
 const c=wave.getContext('2d'),dpr=Math.min(2,window.devicePixelRatio||1);
 c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,wave.width,wave.height);
 let dx=wave.clientWidth/track.length;
 c.lineWidth=2;c.lineCap='round';
 track.forEach((v,i)=>{
    const x=(i+.5)*dx,y=wave.clientHeight*.5;
    c.strokeStyle=i<end?'#ff432d':'rgba(255,244,226,.60)';
    c.beginPath();c.moveTo(x,y-v/2);c.lineTo(x,y+v/2);c.stroke();
 });
}
function tick(){
 if(!drag)progress(pending?at:film.currentTime);
 if(!film.paused&&onScreen)raf=requestAnimationFrame(tick);
}
function show(){
 clearTimeout(timeout);deck.classList.remove('idle');
 if(!film.paused&&onScreen)timeout=setTimeout(()=>{
   if(!film.paused&&!drag&&!document.querySelector('dialog[open]')&&$('rates').hidden&&!document.querySelector('.controls button:focus-visible, header button:focus-visible, #camBar:focus-within:not(:has(:focus:not(:focus-visible))), .sound:hover'))deck.classList.add('idle');
 },isLive()?4300:2400);
}
function setView(value){
 onScreen=value;deck.classList.toggle('watching',value);
 document.querySelector('.intro').inert=value;
 $('screen').inert=!value||isLive();
 deck.classList.toggle('live',value&&isLive());
 $('world').hidden=!(value&&isLive());
 live?.enable(value&&isLive());
 const mode=$('changeMode'),label=isLive()?'Watch video':'Explore 3D';
 icon(mode,isLive()?'movie':'cube',label);
 mode.querySelector('span').textContent=label;
 show();
}
function to(t){
 const pos=clip(t);
 if(!isLive())ensureStream(pos);
 if(film.readyState>=1&&film.duration>0&&Number.isFinite(film.duration)){pending=false;film.currentTime=pos;}
 else {at=pos;pending=true}
 progress(pos);
}
function ensureStream(t){
 if(!stream)stream=attachStream(video,t,()=>{if(!isLive()){deck.classList.add('paused');$('loading').hidden=true;toast('Couldn’t load the video. Tap play to retry.')}});
 else stream(t);
}
async function play(start){
 if(getting)return;
 setView(true);
 if(typeof start==='number')to(start);
 else if(film.ended)to(0);
 const expected=film;
 try{await film.play()}catch(err){
   if(film!==expected)return;
   if(err.name==='AbortError')return;
   deck.classList.add('paused');
   $('loading').hidden=true;
   if(err.name!=='NotAllowedError')toast('Playback failed. Tap play to try again.');
 }
}
function toggle(){
 if(!onScreen)play(at);
 else if(film.paused)play();else film.pause();
}
function cover(finished=false){
 if(getting){cancelOpen();return}
 live?.restartCamera();
 if(isLive())changeMedia(video);
 film.pause();at=0;pending=false;stopped=finished;setView(false);updateLabel();progress(0);
 if(location.search){
  const here=new URL(location.href);for(const key of ['t','view','cam','tab','intro'])here.searchParams.delete(key);history.replaceState(null,'',here);
 }
}
function closeRates(){
 $('rates').hidden=true;$('speed').setAttribute('aria-expanded','false');show();
}
function openDialog(d){
 closeRates();
 resumeOnClose=onScreen&&!film.paused;
 if(resumeOnClose)film.pause();
 d.showModal();
}
function jump(t){
 resumeOnClose=false;
 $('picker').close();play(t);
}
for(const [name,seconds,still] of [['Opening',0,12],['String slide',4.86,300],['String bend',30.67,1860],['Tap dance',41.83,2549],['Finale',44.6,2970]]){
 const b=document.createElement('button');
 b.innerHTML='<img alt="" src="scenes/'+still+'.webp"><span>'+name+'</span><span class="time">'+time(seconds)+'</span>';
 b.onclick=()=>jump(seconds);$('list').append(b);
}
all('dialog').forEach(d=>{
 d.querySelector('.close').onclick=()=>d.close();
 d.onclick=e=>{if(e.target===d){const b=d.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)d.close()}};
 d.addEventListener('close',()=>{if(resumeOnClose&&onScreen)play();resumeOnClose=false;show()});
});
all('.scene').forEach(b=>b.onclick=()=>openDialog($('picker')));
$('exitPlayer').onclick=()=>cover();
$('start').onclick=()=>play(at);
$('screen').onclick=e=>{
 if(deck.classList.contains('idle')&&matchMedia('(pointer:coarse)').matches){show();return}
 toggle();
};
$('toggle').onclick=toggle;
function applyQueuedStart(){
 if(pending&&film.readyState>=1&&film.duration>0&&Number.isFinite(film.duration)){
   pending=false;to(at);
 }
}
for(const media of [video,solo]){
 const on=(name,fn)=>media.addEventListener(name,()=>{if(film===media)fn()});
 on('loadedmetadata',applyQueuedStart);
on('durationchange',applyQueuedStart);
on('canplay',applyQueuedStart);
on('pause',()=>{
 cancelAnimationFrame(raf);
 deck.classList.add('paused');icon($('toggle'),'play','Play');$('loading').hidden=true;show();
});
on('play',()=>{
 cancelAnimationFrame(raf);deck.classList.remove('paused');
 icon($('toggle'),'pause','Pause');show();tick();
});
 on('playing',()=>$('loading').hidden=true);
 on('canplay',()=>$('loading').hidden=true);
on('waiting',()=>{if(onScreen&&!film.paused)$('loading').hidden=false});
on('ended',()=>{if(isLive()){to(0);show()}else cover(true)});
on('seeked',()=>{if(onScreen&&!drag)progress(film.currentTime)});
 on('volumechange',sound);
}
function seekTip(value){
 const t=clip(value);
 $('seekLabel').style.left='clamp(16px,'+100*t/length+'%,calc(100% - 16px))';
 $('seekLabel').value=time(t);
}
seek.onpointermove=e=>{const r=seek.getBoundingClientRect();seekTip(length*(e.clientX-r.left)/r.width)};
seek.onpointerdown=e=>{
 const r=seek.getBoundingClientRect();
 waveBox.classList.add('moving');drag=true;show();
 seekTip(length*(e.clientX-r.left)/r.width);
};
seek.oninput=()=>{
 let n=Number(seek.value);
 seekTip(n);progress(n);
 if(onScreen)to(n);else{at=n;updateLabel()}
};
function endSeek(){
 if(!drag)return;
 const t=Math.min(length-.04,Number(seek.value));
 drag=false;waveBox.classList.remove('moving');
 if(!onScreen)play(t);
 else to(t);
 show()
}
seek.onchange=endSeek;seek.onpointerup=endSeek;seek.onpointercancel=()=>{drag=false;waveBox.classList.remove('moving')};
seek.onblur=()=>{if(!onScreen)updateLabel()};
function sound(){
 const muted=film.muted||film.volume===0;
 icon($('volume'),muted?'mute':'speaker',muted?'Unmute':'Mute');
 $('level').value=muted?0:film.volume;
}
$('volume').onclick=()=>{
 if(!film.volume) {film.volume=1;film.muted=false}else film.muted=!film.muted;
 sound();
};
$('level').oninput=()=>{film.volume=Number($('level').value);film.muted=film.volume===0;sound()};

for(const speed of [.25,.5,.75,1,1.25,1.5]){
 const b=document.createElement('button');b.textContent=speed+'×';
 b.setAttribute('aria-pressed',String(speed===1));
 b.onclick=()=>{
  film.playbackRate=speed;
  $('speed').textContent=b.textContent;
  all('#rates button').forEach(a=>a.setAttribute('aria-pressed',String(a===b)));
  closeRates();$('speed').focus();
 };
 $('rates').append(b);
}
$('speed').onclick=()=>{
 $('rates').hidden=!$('rates').hidden;
 $('speed').setAttribute('aria-expanded',String(!$('rates').hidden));show();
};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('.speedBox')&&!$('rates').hidden)closeRates()});
async function full(){
 try{
 if(document.fullscreenElement)await document.exitFullscreen();
 else if(document.webkitFullscreenElement)document.webkitExitFullscreen();
 else if(deck.requestFullscreen&&document.fullscreenEnabled)await deck.requestFullscreen();
 else if(deck.webkitRequestFullscreen)deck.webkitRequestFullscreen();
 else if(isLive())toast("Fullscreen is unavailable in this browser.");
 else if(film.webkitEnterFullscreen){if(!onScreen)play(at);film.webkitEnterFullscreen()}
 else {if(!onScreen)play(at);else toast('Use your browser’s fullscreen option.')}
 }catch{toast('Fullscreen is unavailable in this browser.')}
 show();
}
function fullLabel(){
 const open=document.fullscreenElement||document.webkitFullscreenElement;
 icon($('fullscreen'),open?'shrink':'full',open?'Exit fullscreen':'Enter fullscreen');
}
$('fullscreen').onclick=full;
document.addEventListener('fullscreenchange',fullLabel);
document.addEventListener('webkitfullscreenchange',fullLabel);
function link(){
 const clean=new URL(location.pathname,location.origin);
 if($('fromHere').checked&&chosen>0)clean.searchParams.set('t',Number(chosen.toFixed(2)));
 if(isLive())live.share(clean.searchParams);
 $('address').value=clean.href;
}
$('showShare').onclick=()=>{
 chosen=Math.min(length-.04,onScreen?film.currentTime:at);
 $('fromHere').checked=chosen>.1;
 $('fromHere').parentNode.hidden=chosen<=.1;
 $('stamp').textContent=time(chosen);
 $('other').hidden=typeof navigator.share!=='function';
 $('copyBtn').querySelector('span').textContent='Copy link';
 $('copyBtn').querySelector('use').setAttribute('href','#copy');
 link();openDialog($('sharebox'));
};
$('fromHere').onchange=()=>{
 $('copyBtn').querySelector('span').textContent='Copy link';
 $('copyBtn').querySelector('use').setAttribute('href','#copy');link();
};
$('address').onclick=()=>$('address').select();
$('copyBtn').onclick=async()=>{
 const address=$('address');
 let ok=false;
 try{await navigator.clipboard.writeText(address.value);ok=true}catch{address.focus();address.select();try{ok=document.execCommand('copy')}catch{}}
 if(ok){
   $('copyBtn').querySelector('span').textContent='Copied';
   $('copyBtn').querySelector('use').setAttribute('href','#tick');
 }else $('copyBtn').querySelector('span').textContent='Select and copy';
};
$('other').onclick=async()=>{
 try{await navigator.share({title:'Dani California — John Frusciante',url:$('address').value})}
 catch(e){if(e.name!=='AbortError')$('address').select()}
};
document.addEventListener('keydown',e=>{
 if(getting){if(e.key==='Escape')cancelOpen();return}
 if(document.querySelector('dialog[open]'))return;
 if(isLive()&&!e.target.matches('input')&&live.key(e)){show();e.preventDefault();return}
 show();
 if(e.key==='Escape'){if(!$('rates').hidden)closeRates();else if(onScreen)cover();return}
 if(e.target.matches('input')||e.metaKey||e.altKey||e.ctrlKey)return;
 if(e.code==='Space'&&e.target.matches('button:focus-visible'))return;
 if(['Space','KeyK'].includes(e.code)){toggle();e.preventDefault()}
 if(e.code==='KeyF')full();
 if(e.code==='KeyM')$('volume').click();
 if(['ArrowRight','ArrowLeft'].includes(e.code)){
    e.preventDefault();let t=clip((onScreen?film.currentTime:at)+(e.code==='ArrowRight'?5:-5));
    if(!onScreen)play(t);else to(t);
 }
});
deck.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')show()});
deck.addEventListener('focusin',show);
deck.addEventListener('pointerup',e=>{if(!e.target.closest('#screen'))show()});
// Switching views keeps the same moment and playback settings. 3D uses
// the small audio track alone so the phone never has two decoders running.
function changeMedia(next){
 const old=film;
 if(old===next)return;
 cancelAnimationFrame(raf);
 old.pause();film=next;pending=false;
 next.volume=old.volume;next.muted=old.muted;next.playbackRate=old.playbackRate;
 icon($('toggle'),'play','Play');deck.classList.add('paused');
 $('loading').hidden=true;sound();
}
function cancelOpen(){
 attempt++;getting=false;
 $('preparing').hidden=true;
 for(const x of ['header','footer','.intro'])document.querySelector(x).inert=x==='.intro'&&onScreen;
 $('screen').inert=!onScreen||isLive();
 if(onScreen)show();
}
function watchVideo(){
 const p=solo.currentTime,playing=!solo.paused;changeMedia(video);
 setView(true);to(p);
 if(playing)play();
}
async function openStage(fromLink=false){
 if(getting||isLive())return;
 const t=onScreen?(pending?at:film.currentTime):at;
 const autoplay=!fromLink&&(!onScreen||!film.paused);
 const token=++attempt;
 getting=true;
 film.pause();closeRates();
 $('stageProgress').value=.02;$('preparing').hidden=false;
 for(const x of ['header','footer','.intro','#screen'])document.querySelector(x).inert=true;
 $('cancelStage').focus({preventScroll:true});
 try{
   if(!recording)recording=fetch('./live/solo.m4a').then(r=>{if(!r.ok)throw Error('Missing audio');return r.blob()}).then(b=>{solo.src=URL.createObjectURL(new Blob([b],{type:'audio/mp4'}));solo.preload='auto'}).catch(e=>{recording=null;throw e});
   if(!loadingScene){
     loadingScene=import('./live/scene.js?v=19').then(({getStage})=>getStage(
       solo,query,v=>{$('stageProgress').value=v},show,
       ()=>{if(isLive()){watchVideo();toast('3D paused. Switched to the film.')}}
     )).catch(e=>{loadingScene=null;throw e});
   }
   [live]=await Promise.all([loadingScene,recording]);
   if(attempt!==token)return;
   changeMedia(solo);cancelOpen();setView(true);to(t);live.render(t);
   if(autoplay)play();
 }catch(e){
   console.error('Interactive stage:',e);
   if(attempt!==token&&film!==solo)return;
   cancelOpen();
   if(isLive())watchVideo();
   toast('The 3D stage couldn’t load. Try again or play the video.');
 }
}
$('explore').onclick=()=>openStage();
$('cancelStage').onclick=cancelOpen;
$('readyPlay').onclick=toggle;
$('changeMode').onclick=()=>isLive()?watchVideo():openStage();

setView(false);updateLabel();sound();atmosphere();new ResizeObserver(layoutWave).observe(wave);layoutWave();seekTip(at);

if(query.get('view')==='3d')openStage(true);
