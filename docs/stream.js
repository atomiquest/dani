// Some hosts only serve whole assets. Load short keyframe-aligned sections so
// the viewer can start at any point without downloading the preceding solo.
const type='video/mp4; codecs="avc1.640029, mp4a.40.2"';
const base=new URL('./film/',import.meta.url);
const file=name=>new URL(name,base);
const part=n=>file(n<0?'init.mp4':'s'+String(n).padStart(2,'0')+'.mp4');
const starts=[0,3,6,9,11.466667,14.466667,17.333333,21.266667,23.733333,26.733333,29.733333,31.4,35.166667,37.066667,41.033333,43.033333,45.7,49.816667,51.316667];
const n=starts.length;
const duration=51.605333;

export function attachStream(video,initial,onFailure){
 let target=initial,mode='start',url,stream,buffer,busy=false,started=false;
 const cache=new Map(),added=new Set();
 const read=i=>{
   if(!cache.has(i))cache.set(i,(async()=>{
     for(let attempt=0;attempt<3;attempt++)try{
       const r=await fetch(part(i));
       if(!r.ok)throw Error('Missing media');
       const bytes=await r.arrayBuffer();
       if(bytes.byteLength<400)throw Error('Incomplete media');
       return bytes;
     }catch(err){
       if(attempt===2){cache.delete(i);throw err}
       await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
     }
   })());
   return cache.get(i);
 };
 function bind(value){
   if(url)URL.revokeObjectURL(url);
   video.src=url=URL.createObjectURL(value);
 }
 // Browsers without streaming support can decode the same fMP4 as one file.
 async function fallback(){
   if(mode==='file'||mode==='failed'){mode='failed';onFailure();return}
   if(mode==='loading')return;
   const resume=!video.paused||started;
   const point=video.currentTime||target;
   mode='loading';
   try{
     const chunks=await Promise.all(Array.from({length:n+1},(_,i)=>read(i-1)));
     mode='file';
     video.addEventListener('loadedmetadata',()=>{video.currentTime=point},{once:true});
     bind(new Blob(chunks,{type:'video/mp4'}));
     cache.clear();
     if(resume)video.play().catch(()=>onFailure());
   }catch{mode='failed';onFailure()}
 }
 function append(data){
   return new Promise((resolve,reject)=>{
     buffer.addEventListener('updateend',resolve,{once:true});
     buffer.appendBuffer(data);
   });
 }
 function needed(){
   // Audio may end just before a video keyframe. Include that adjacent
   // section at boundaries so both tracks have data around a requested time.
   let i=0;
   while(i+1<n && starts[i+1]<=target-.085)i++;
   const last=started?n:Math.min(i+2,n);
   for(let j=i;j<last;j++)if(!added.has(j))return j;
   return -1;
 }
 async function pump(){
   if(busy||mode!=='stream'||!buffer)return;
   busy=true;
   try{
     let j;
     while(mode==='stream'&&(j=needed())!==-1){
       if(started&&j+1<n&&!added.has(j+1))read(j+1).catch(()=>{});
       const data=await read(j);
       if(mode!=='stream')return;
       await append(data);
       added.add(j);cache.delete(j);
     }
     if(mode==='stream'&&added.has(n-1)&&stream.readyState==='open')stream.endOfStream();
   }catch{fallback()}
   finally{busy=false}
 }
 function aim(seconds){
   target=seconds;
   if(mode==='failed'){mode='start';fallback();return}
   pump();
 }
 video.addEventListener('play',()=>{started=true;pump()});
 video.addEventListener('seeking',()=>{if(mode==='stream'&&video.currentTime>0)aim(video.currentTime)});
 video.addEventListener('error',fallback);
 if(window.MediaSource?.isTypeSupported(type)){
   mode='init';
   stream=new MediaSource();
   stream.addEventListener('sourceopen',async()=>{
     try{
       buffer=stream.addSourceBuffer(type);
       buffer.addEventListener('error',fallback);
       stream.duration=duration;
       await append(await read(-1));
       // The fragment muxer adds 33 ms of shared decoding lead-in.
       buffer.timestampOffset=-.0329;
       mode='stream';pump();
     }catch{fallback()}
   },{once:true});
   bind(stream);
 }else if(video.canPlayType('application/vnd.apple.mpegurl')){
   mode='native';video.src=file('solo.m3u8').href;
 }else fallback();
 return aim;
}
