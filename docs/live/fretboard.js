export const SCALE=64.77, fretX=n=>SCALE/2**(n/12), stringBY=(i,x)=>{const a=2.76-1.104*i,b=1.71-.684*i;return a+(b-a)*x/SCALE}, STR_R=[.0584,.0457,.0330,.0216,.0165,.0127];
export const BOARD_R=18.4, BOARD_Z=.95, FRET_H=.11, boardY=z=>BOARD_Z-(BOARD_R-Math.sqrt(BOARD_R*BOARD_R-z*z));
export const stringZ=(i,x)=>-stringBY(i,x);                                              // three z of string i (fractional i allowed)
export const stringR=i=>{const a=Math.max(0,Math.min(5,i)),k=Math.min(4,Math.floor(a));return STR_R[k]+(STR_R[k+1]-STR_R[k])*(a-k)};
export const stringY=(i,x)=>{const z=stringZ(i,x);return 1.40+(1.13-1.40)*x/SCALE-(BOARD_R-Math.sqrt(BOARD_R*BOARD_R-z*z))+stringR(i)};   // three y of the string centre
const XE=64.4;
export function bend(K, r) {
  const n = K.length, P = K.map(k => [Math.hypot(k.x, r), Math.hypot(XE - k.x, r)]);
  const psi = (k, x) => { const d = x - K[k].x; return Math.sqrt(d * d + r * r) - P[k][0] * (1 - x / XE) - P[k][1] * x / XE };
  const A = K.map(q => [...K.map((_, k) => psi(k, q.x)), q.dy, q.dz]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    const s = A[c]; A[c] = A[p]; A[p] = s;
    for (let i = 0; i < n; i++) if (i !== c) { const f = A[i][c] / A[c][c]; for (let k = c; k < n + 2; k++) A[i][k] -= f * A[c][k] }
  }
  return {n, psi, cy: A.map((a, k) => a[n] / a[k]), cz: A.map((a, k) => a[n + 1] / a[k])};
}
