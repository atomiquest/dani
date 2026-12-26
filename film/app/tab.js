// The glow is centered on the *moving string*. The same 3D sample path
// drives the browser and the offline renderer. No marks on the wood or frets.
const start = n => n.attack ?? n.t;
const sat = u => Math.max(0, Math.min(1, u));
const channels = n => Number.isInteger(n.pair) && n.pair >= 0 &&
  n.pair < 6 && n.pair !== n.s ? [n.s, n.pair] : [n.s];
export function makeNoteLight(THREE, notes) {
  const taps = notes.filter(n => n.t >= 41.82 && n.t < 44.56);
  const clip = new THREE.Vector3();
  function sample(t, cam, strings, state) {
    if (!cam || !strings || !state) return [];
    const note = notes.findLast(n => start(n) <= t);
    const m = state.move;
    const slide = m?.type === 'slide';
    if (!slide && (!note || t >= note.end)) return [];
    const active = slide ? Array.from(new Set([Math.floor(m.s0), Math.ceil(m.s0)]))
                         : channels(note);
    const index = taps.indexOf(note);
    const kick = note ? Math.exp(-Math.max(0, t-start(note)) * (index < 0 ? 20 : 32)) : 0;
    const world = (s, x) => {
      const p = strings.centreAt(s, x, true);
      return clip.set(x,p.y,p.z);
    };
    const screen = (s,x) => {
      world(s,x).project(cam);
      return [(1+clip.x)*540,(1-clip.y)*960];
    };
    const strokes = [];
    for (const s of active) {
      // Ignore the bracing foot. Keep both strings for a double stop.
      // During a bend prefer the grip, even when he braces on a nearby wire.
      const contacts = (state.contacts || []).filter(c => c.s===s && !c.support);
      const hand = (state.haul?.s===s ? state.haul : null) || contacts.findLast(c=>c.hand);
      const feet = contacts.filter(c=>!c.hand);
      const tap = index >= 0 && feet.length ? feet[Math.min(1-index%2, feet.length-1)] : null;
      const held = !!(hand || feet.length);
      const age = note ? t-start(note) : 0;
      // When a finger has already lifted, let the last note ring faintly
      // at its playing position. A moving foot takes its glow with it.
      if (!held && (slide || !note || age > .16 || !state.grounded)) continue;
      const x = hand?.x ?? tap?.x ?? (feet.length ? (feet[0].x+feet.at(-1).x)/2 : note.x);
      if (!Number.isFinite(x)) continue;
      const depth = -world(s,x).applyMatrix4(cam.matrixWorldInverse).z;
      if (depth <= cam.near+.12) continue;
      const P = screen(s,x), A = screen(s,x-.15), B = screen(s,x+.15);
      const scale = 960/Math.tan(cam.fov*Math.PI/360)/depth;
      const speed = Math.max(1,Math.hypot(B[0]-A[0],B[1]-A[1])/.3);
      const reach = Math.min(2.62, Math.max(Math.min(hand ? 1.15 : 1.25, 318/speed), 122/speed));
      const width = Math.min(10, Math.max(3,scale*.031))*(1+.275*kick);
      const strength = held ? 1 : .73*Math.exp(-age*15);
      const path = [];
      for (let j=-24;j<=24;j++) {
        const d = Math.min(64.74,Math.max(.5,x+reach*j/24));
        const point = screen(s,d);
        if (Math.abs(clip.z)>1 || !point.every(Number.isFinite)) break;
        path.push(point);
      }
      if (path.length!==49) continue;
      strokes.push({x,s,width,kick,strength,center:P,reach,path});
    }
    return strokes;
  }
  return sample;
}

// Final screen-space pass. Input times are seconds on the same clock as film.draw(t).
// A pair plays the same fret on two strings. inFrom/outTo are the other
// ends of the player's slide, not extra attacks. Low E = 0, high E = 5.
export function makeTab(THREE, notes, duration) {
  const W = 1080, H = 1920, top = 156, height = 272;
  const left = 124, right = 1014, cursor = 375;
  const names = ['E', 'A', 'D', 'G', 'B', 'e'];
  const row = s => top + 36 + (5 - s) * 40;
  const clamp = x => Math.max(0, Math.min(1, x));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const face = 'bold 37px Arial, sans-serif', small = 'bold 26px Arial, sans-serif';
  const num = n => Number(n.toFixed(2)).toString();

  // Reserve space for each glyph once. Simultaneous notes share one column.
  const columns = [], rows = names.map(() => []);
  const ordered = notes.filter(n => n && Number.isFinite(n.t) && Number.isInteger(n.s)
    && n.s >= 0 && n.s < 6 && Number.isFinite(n.f)).sort((a, b) => a.t - b.t);
  const stringsFor = n => Number.isInteger(n.pair) && n.pair >= 0 && n.pair < 6 && n.pair !== n.s
    ? [Math.min(n.s,n.pair),Math.max(n.s,n.pair)] : [n.s];
  for (const n of ordered) {
    let c = columns.at(-1);
    if (!c || n.t !== c.t) {
      c = {t:n.t, before:0, after:0, x:0};
      columns.push(c);
    }
    const label = num(n.f), bend = n.b > 0 ? 'b' + num(n.f + n.b) : '';
    g.font = face;
    const half = Math.ceil(g.measureText(label).width / 2);
    g.font = small;
    const suffix = bend ? Math.ceil(g.measureText(bend).width) + 2 : 0;
    const a = half + 7, b = a + suffix;
    const lead = Number.isInteger(n.inFrom) ? Math.sign(n.f-n.inFrom) : 0;
    const slant = Number.isInteger(n.outTo) ? Math.sign(n.outTo-n.f) : 0;
    const before = a + (lead ? 22 : 0), after = b + (slant || n.slide ? 22 : 0);
    c.before = Math.max(c.before, before);
    c.after = Math.max(c.after, after);
    for (const s of stringsFor(n)) {
      if (rows[s].at(-1)?.c !== c)
        rows[s].push({n, c, label, bend, half, suffix, a, b, lead, slant, before, after});
    }
  }
  for (const list of rows) list.forEach((v, i) => {
    const next = list[i + 1];
    const end = Number.isFinite(v.n.end) ? v.n.end : (next?.n.t ?? duration);
    v.end = Math.min(end, next?.n.t ?? duration, duration);
    if (!v.slant && v.n.slide) v.slant = next && next.n.f < v.n.f ? -1 : 1;
  });

  // Short intervals expand just enough to avoid collisions. Hermite interpolation
  // keeps scroll speed continuous and puts every onset exactly at the cursor.
  const speed = 336;
  for (let i = 1; i < columns.length; ++i) {
    const a = columns[i - 1], b = columns[i], dt = b.t - a.t;
    b.x = a.x + Math.max(a.after + b.before + 12, Math.min(dt * speed, 177));
    a.rate = (b.x - a.x) / dt;
  }
  columns.forEach((c, i) => {
    const v = columns[i - 1]?.rate, u = c.rate;
    c.slope = v && u ? 2 * v * u / (v + u) : (v || u || speed);
  });
  function position(t) {
    if (!columns.length) return 0;
    let lo = 0, hi = columns.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (columns[m].t <= t) lo = m;
      else hi = m - 1;
    }
    const a = columns[lo], b = columns[lo + 1];
    // Let the last note drift to a stop inside the frame for the final sustain.
    if (!b && t > a.t) return a.x + 150 * (1 - Math.exp((a.t-t) * a.slope / 150));
    if (t <= a.t) return a.x + (t - a.t) * a.slope;
    const dt = b.t - a.t, u = (t - a.t) / dt;
    return a.x + (b.x - a.x) * u * u * (3 - 2*u)
      + dt * u * (1-u) * ((1-u)*a.slope - u*b.slope);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  // post.js already emits display RGB. Match it without a second output transform.
  const material = new THREE.ShaderMaterial({
    transparent:true, depthTest:false, depthWrite:false, toneMapped:false,
    uniforms:{picture:{value:texture}},
    vertexShader:'varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'uniform sampler2D picture; varying vec2 v; void main(){gl_FragColor=texture2D(picture,v);}'
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  plane.frustumCulled = false;
  scene.add(plane);

  const gold = '#ffcb79', ink = '#191409', ivory = '#fff9eb';
  const background = g.createLinearGradient(0, top, 0, top + height);
  background.addColorStop(0, 'rgba(24,22,22,.92)');
  background.addColorStop(1, 'rgba(12,13,16,.91)');
  const ray = g.createLinearGradient(cursor-42,0,cursor+42,0);
  ray.addColorStop(0,'rgba(255,185,75,0)');
  ray.addColorStop(.5,'rgba(255,185,75,.115)');
  ray.addColorStop(1,'rgba(255,185,75,0)');
  const line = (x,y,x2,y2,w,color) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath(); g.moveTo(x,y); g.lineTo(x2,y2); g.stroke();
  };
  const sampleLight = makeNoteLight(THREE, ordered);
  function target(t,cam,strings,state,bones,footDetail,handDetail) {
    const lights = sampleLight(t,cam,strings,state);
    if (!lights.length) return;
    g.save();
    const below=top+height+5;
    g.beginPath(); g.rect(0,below,W,H-below); g.clip();
    g.lineJoin='round'; g.lineCap='round';
    for (const {width:w, kick:k, strength, path} of lights) {
      // Each side tapers away from the contact. Keep a hot thread inside
      // an amber bloom, then shrink the two flares back into the wire.
      g.beginPath();
      g.moveTo(...path[0]);
      for (let i=1;i<path.length;i++) g.lineTo(...path[i]);
      const layer=(size,color,opacity)=>{
        const grad=g.createLinearGradient(...path[0],...path.at(-1));
        for (const [pos,a] of [[0,0],[.09,.34],[.24,.92],[.5,1],[.76,.92],[.91,.34],[1,0]])
          grad.addColorStop(pos,'rgba('+color+','+a+')');
        g.lineWidth=size*w;
        g.strokeStyle=grad;
        g.globalAlpha=opacity*strength;
        g.stroke();
      };
      layer(8.7,'255,109,8',.075+.065*k);
      layer(5.1,'255,132,5',.16+.09*k);
      layer(2.85,'255,150,12',.42+.1*k);
      layer(1.86,'255,188,42',.97);
      layer(.90,'255,254,196',1);
    }
    if(bones?.head){
      // The note sits behind the shoe or gripping fingers. Cut their
      // silhouettes out of this overlay before writing the tab above it.
      const px=new THREE.Vector3();
      const p=(x,y,z)=>{
        px.set(x,y,z).project(cam);
        return [(px.x+1)*W*.5,(1-px.y)*H*.5];
      };
      const focal=H*.5/Math.tan(cam.fov*Math.PI/360);
      const stroke=(color,width,opacity)=>{
        g.lineWidth=width;g.strokeStyle=color;g.globalAlpha=opacity;g.stroke();
      };
      const world=(name,y=0,z=0)=>new THREE.Vector3(0,y,z).applyMatrix4(bones[name].matrixWorld);
      const limb=(from,to,diameter)=>{
        const a=typeof from==='string'?world(from):from;
        const b=typeof to==='string'?world(to):to;
        g.beginPath();g.moveTo(...p(a.x,a.y,a.z));g.lineTo(...p(b.x,b.y,b.z));
        const depth=Math.max(1,Math.min(-px.copy(a).applyMatrix4(cam.matrixWorldInverse).z,
                                         -px.copy(b).applyMatrix4(cam.matrixWorldInverse).z));
        stroke('#000',diameter*focal/depth,1);
      };
      g.globalCompositeOperation='destination-out';
      if(footDetail || handDetail)g.filter='blur(5px)';
      limb('hips','neck',.72);
      limb(world('head',3),world('head',9),.94);
      for(const s of ['L','R']){
        limb('thigh_'+s,'shin_'+s,.33);
        limb('shin_'+s,'foot_'+s,.29);
        limb('foot_'+s,'toe_'+s,.32);
        limb('upperarm_'+s,'forearm_'+s,.21);
        limb('forearm_'+s,'hand_'+s,.18);
        limb('hand_'+s,'fingers_'+s,.218);
      }
    }
    g.restore();
  }
  function update(t,cam,strings,state,bones,footDetail=false,handDetail=false) {
    g.clearRect(0,0,W,H);
    if(footDetail){
      // Feather out the cropped upper body behind the fixed tab.
      const shade=g.createLinearGradient(0,0,0,476);
      shade.addColorStop(0,'rgba(29,24,22,1)');
      shade.addColorStop(.33,'rgba(31,26,24,.97)');
      shade.addColorStop(.87,'rgba(33,28,26,.41)');
      shade.addColorStop(1,'rgba(33,28,26,0)');
      g.fillStyle=shade;
      g.fillRect(0,0,W,476);
    }
    target(t,cam,strings,state,bones,footDetail,handDetail);
    if (!columns.length) { plane.visible = false; return; }
    const offset = cursor - position(t);
    g.save();
    g.beginPath();
    g.roundRect(44, top, 992, height, 23);
    g.fillStyle = background;
    g.shadowColor = 'rgba(0,0,0,.32)';
    g.shadowBlur = 20;
    g.shadowOffsetY = 5;
    g.fill();
    g.shadowColor = 'transparent';
    g.strokeStyle = 'rgba(255,238,211,.18)';
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = ray;
    g.fillRect(cursor-42, top+1, 84, height-2);
    const guide = (a,b) => line(cursor,a,cursor,b,2.4,'rgba(255,198,103,.82)');
    guide(top+15, row(5)-20);
    guide(row(0)+20, top+height-13);
    g.fillStyle = gold;
    g.beginPath(); g.moveTo(cursor - 9, top + 5);
    g.lineTo(cursor + 9,top+5); g.lineTo(cursor,top+16); g.fill();
    line(left, row(5), left, row(0), 2.5, 'rgba(255,245,225,.46)');

    rows.forEach((list, s) => {
      const y = row(s);
      const visible = list.filter(v => v.c.x+offset+v.after > left && v.c.x+offset-v.before < right);
      const live = visible.find(v => v.n.t <= t && t < v.end);
      // Interrupt the playhead behind incoming digits so it never bisects them.
      if (!visible.some(v => v.c.x+offset-v.before < cursor && cursor < v.c.x+offset+v.after)) {
        guide(y-20, y+20);
      }
      g.font = 'bold 29px Arial, sans-serif';
      g.fillStyle = live ? gold : '#c9c4bb';
      g.fillText(names[s], 85, y + (s === 5 ? 7 : 10));
      g.save();
      g.beginPath(); g.rect(left+2, y-20, right-left-2, 40); g.clip();
      const wire = (x1,x2) => {
        if (x2 <= x1) return;
        line(x1,y,x2,y,1.55+(5-s)*.22,'rgba(245,239,222,.43)');
      };
      let start = left;
      for (const v of visible) {
        const x = v.c.x + offset;
        const alpha = clamp(Math.min((x - v.before - left)/30, (right - x - v.after)/36));
        if (!alpha) continue;
        const active = live === v;
        const color = active ? ink : t < v.n.t ? ivory : '#a9a39c';
        wire(start, x-v.before);
        start = x+v.after;
        if (alpha < 1) {
          g.globalAlpha = 1-alpha;
          wire(x-v.before, start);
        }
        g.globalAlpha = alpha;
        if (active) {
          const following = visible[visible.indexOf(v)+1];
          const stop = following ? Math.min(cursor,following.c.x+offset-following.before-4) : cursor;
          if (start < stop) {
            line(start-1, y, stop, y, 4, gold);
            g.fillStyle = gold;
            g.beginPath(); g.arc(stop,y,4.2,0,Math.PI*2); g.fill();
            start = stop;
          }
          g.fillStyle = gold;
          g.beginPath(); g.roundRect(x-v.a, y-19, v.a+v.b, 38, 9); g.fill();
        }
        g.fillStyle = color;
        g.font = face;
        g.fillText(v.label, x, y+13);
        if (v.bend) {
          g.font = small;
          g.fillText(v.bend, x+v.half+v.suffix/2+1, y+9);
        }
        if (v.lead) {
          line(x-v.a-18,y+11*v.lead,x-v.a-3,y-11*v.lead,3.8,active ? gold : color);
        }
        if (v.slant) {
          line(x+v.b+3,y+11*v.slant,x+v.b+18,y-11*v.slant,3.8,active ? gold : color);
        }
        g.globalAlpha = 1;
      }
      wire(start,right);
      g.restore();
    });
    g.restore();
    texture.needsUpdate = true;
  }
  return {scene, camera, update};
}
