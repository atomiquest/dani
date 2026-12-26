export function makeTab(notes, duration = 51.6) {
  const W = 1080, H = 308, top = 16, height = 272;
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
  function update(t){
    g.clearRect(0,0,W,H);
    if (!columns.length) return;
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
  }
  return {canvas,update};
}
