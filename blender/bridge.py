#!/usr/bin/env python3
"""bridge: vintage six-screw vibrato (base plate, bent-steel saddles, screws, springs, arm, string ends) -> assets/bridge.glb
Run:  bin/heavy python3 src/bridge.py          Made only from numbers and fixed seeds, so every run gives the same file."""
import os, sys, math, time, hashlib, numpy as np, cv2
sys.path.insert(0,'/home/claude/div/lib'); import bl
from bl import px2x, px2y, string_y, string_z, STR_R, ROOT
T0=time.time(); say=lambda *a: print(f'[{time.time()-T0:5.1f}s]',*a,flush=True)
PI=math.pi; rad=math.radians

# ------------------------------------------------------------------ atlas layout (pixels)
A_W=A_H=2048; A_PPC=234.; A_X0=-3.567; A_Y0=3.655; A_OY=8.; A_OX2=1222.; A_X2=-2.0          # atlas A: plate, screw heads
HEAD_PPC=330.; HEAD_C=[(1548+125+250*(k%2),6+125+250*(k//2)) for k in range(6)]               # pivot screw heads
IHEAD_PPC=300.; IHEAD_C=[(1548+83+166*(k%3),770+83+168*(k//3)) for k in range(6)]             # heads of the intonation screws
DARK=(1560,1140,80,80)                                                                       # near-black patch: bottoms of holes
B_W=B_H=2048; B_PPC=236.; B_CW=2048/6; B_SF=0.82; B_OY=6.; B_UY=806.; B_UPPC=95.            # atlas B: saddles (top strip, then underside), threads, springs
HT_PPC=310.; HT_C=[(52+104*k,1168) for k in range(12)]; HS_X=[2+104*k for k in range(12)]; HS_Y=1226.; HS_W=100.
IS_X=[1256+104*k for k in range(6)]; IS_Y=1226.; IS_W=100.; SPR_Y=[1660+24*k for k in range(6)]; SPR_W=20.; BAR_C=[(170.5+341*k,1896.) for k in range(6)]
C_W,C_H=2048,1024; ARM_Y,ARM_HH=4.,250.; ATH=(8.,900.,210.,110.); TIP=(8.,270.,1100.,600.); TAIL_X,TAIL_Y,TAIL_W,TAIL_HH=1130.,270.,900.,96.   # atlas C: arm, tip, string ends

# ------------------------------------------------------------------ geometry helpers
def M_(R=None,t=(0,0,0)): m=np.eye(4); m[:3,:3]=np.eye(3) if R is None else R; m[:3,3]=t; return m
def R_(ax,deg):
    c,s=math.cos(rad(deg)),math.sin(rad(deg)); return np.array({'x':[[1,0,0],[0,c,-s],[0,s,c]],'y':[[c,0,s],[0,1,0],[-s,0,c]],'z':[[c,-s,0],[s,c,0],[0,0,1]]}[ax])
unit=lambda v: v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-12)
class Geo:
    def __init__(s): s.V=[];s.N=[];s.U=[];s.F=[];s.c=0
    def add(s,v,n,u,f): v=np.asarray(v,float).reshape(-1,3); s.V.append(v); s.N.append(np.asarray(n,float).reshape(-1,3)); s.U.append(np.asarray(u,float).reshape(-1,2)); s.F.append(np.asarray(f,int).reshape(-1,3)+s.c); s.c+=len(v); return s
    def put(s,g,M=None):
        v,n,u,f=g.arr();
        if M is not None: v=v@M[:3,:3].T+M[:3,3]; n=n@M[:3,:3].T
        return s.add(v,n,u,f)
    def arr(s): return np.vstack(s.V),unit(np.vstack(s.N)),np.vstack(s.U),np.vstack(s.F)
def loft(rings,uv,wrap=True,flip=False,close=True):
    """rings (R,N,3) joined into a surface; normals = area-weighted face normals. close: join column N-1 to 0; wrap: first and last column are the same line."""
    R,N=rings.shape[:2]; I=np.arange(R*N).reshape(R,N); a,b=I[:-1],I[1:]
    if close: a2,b2=np.roll(a,-1,1),np.roll(b,-1,1)
    else: a,a2,b,b2=a[:,:-1],a[:,1:],b[:,:-1],b[:,1:]
    f=np.concatenate([np.stack([a,a2,b2],-1).reshape(-1,3),np.stack([a,b2,b],-1).reshape(-1,3)]); f=f[:,::-1] if flip else f
    v=rings.reshape(-1,3); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]); keep=np.linalg.norm(c,axis=1)>1e-10; f,c=f[keep],c[keep]
    n=np.zeros_like(v); [np.add.at(n,f[:,k],c) for k in range(3)]
    if not close and wrap: m=n.reshape(R,N,3); m[:,0]+=m[:,-1]; m[:,-1]=m[:,0]
    return v,unit(n),np.asarray(uv,float).reshape(-1,2),f
def rpoly(c):
    """rounded polygon from corners (x,y,radius[,segments]) counter-clockwise -> points and outward normals (exact on the arcs)"""
    P,N,n=[],[],len(c)
    for k in range(n):
        p0,p,p1=(np.array(c[j%n][:2],float) for j in (k-1,k,k+1)); r=c[k][2]; a,b=unit(p0-p),unit(p1-p); ang=math.acos(np.clip(a@b,-1,1)); ctr=p+unit(a+b)*r/math.sin(ang/2); d=r/math.tan(ang/2)
        s,e=p+a*d-ctr,p+b*d-ctr; a0=math.atan2(s[1],s[0]); da=(math.atan2(e[1],e[0])-a0+PI)%(2*PI)-PI; sg=c[k][3] if len(c[k])>3 else 4; w=1 if da>0 else -1
        for j in range(sg+1): t=a0+da*j/sg; q=np.array([math.cos(t),math.sin(t)]); P.append(ctr+r*q); N.append(w*q)
    return np.array(P),np.array(N)
def hole(P,N): return P[::-1].copy(),-N[::-1]
def circle(x,y,r,n): t=np.arange(n)*2*PI/n; q=np.stack([np.cos(t),np.sin(t)],1); return q*r+[x,y],q
def sheet(loops,T,bends,nt=3,nb=2):
    """A sheet of metal with rounded edges, still flat: loops = [(points, outward normals, top radius, bottom radius)], outer loop counter-clockwise, holes clockwise.
    bends: x values that need a row of vertices. -> position (x,y,h), normal, unfolded (x,y) for the texture, side (0 top and walls, 1 bottom), triangles"""
    B=[]
    for P,M,bt,bb in loops:
        n=len(P); bt=np.broadcast_to(bt,(n,)).reshape(-1,1).astype(float); bb=np.broadcast_to(bb,(n,)).reshape(-1,1).astype(float); L=[]; col=lambda v: np.full((n,1),v)
        for k in range(nt+1): a=PI/2*k/nt; L.append(np.hstack([P-M*bt*(1-math.sin(a)),T-bt*(1-math.cos(a)),M*math.sin(a),col(math.cos(a)),P-M*bt+M*bt*a]))
        for k in range(nb+1): a=PI/2*k/nb; L.append(np.hstack([P-M*bb*(1-math.cos(a)),bb*(1-math.sin(a)),M*math.cos(a),col(-math.sin(a)),P-M*bt+M*(bt*PI/2+T-bt-bb+bb*a)]))
        B.append(np.stack(L))
    c=np.sort(np.concatenate([b[0,:,0] for b in B])); c=[g.mean() for g in np.split(c,np.nonzero(np.diff(c)>.004)[0]+1)]; c=np.unique(np.concatenate([[q for q in c if np.abs(np.asarray(bends)-q).min()>.004],bends]))
    out=[]
    for b in B:
        b[0,:,0]=c[np.abs(b[0,:,0][:,None]-c).argmin(1)]; n=b.shape[1]; L=[]
        for k in range(n):
            q0,q1=b[:,k],b[:,(k+1)%n]; L.append(q0); s0,s1=q0[0,0],q1[0,0]; mid=c[(c>min(s0,s1)+1e-7)&(c<max(s0,s1)-1e-7)]
            for m in (mid if s1>s0 else mid[::-1]): t=(m-s0)/(s1-s0); q=q0*(1-t)+q1*t; q[0,0]=m; L.append(q)
        out.append(np.stack(L,1))
    rim=np.concatenate([b[0,:,:2] for b in out]); off=np.cumsum([0]+[b.shape[1] for b in out]); row=np.searchsorted(c,rim[:,0]-1e-6); E=[[] for _ in c]; tri=[]
    for l in range(len(out)):
        n=off[l+1]-off[l]
        for k in range(n):
            i,j=off[l]+k,off[l]+(k+1)%n
            if row[i]!=row[j]: i,j=(i,j) if row[i]<row[j] else (j,i); E[row[i]].append((rim[i,1]+rim[j,1],i,j))
    onrow=[np.nonzero(row==r)[0] for r in range(len(c))]
    for r in range(len(c)-1):
        e=sorted(E[r])
        for (_,i0,j0),(_,i1,j1) in zip(e[::2],e[1::2]):
            side=[]
            for lo,hi,q in ((i0,i1,onrow[r]),(j0,j1,onrow[r+1])): m=q[(rim[q,1]>rim[lo,1]+1e-7)&(rim[q,1]<rim[hi,1]-1e-7)]; side.append([lo]+list(m[np.argsort(rim[m,1])])+([hi] if hi!=lo else []))
            L,R=side; a=b=0
            while a<len(L)-1 or b<len(R)-1:
                if b==len(R)-1 or (a<len(L)-1 and rim[L[a+1],1]<=rim[R[b+1],1]): tri.append((L[a],R[b],L[a+1])); a+=1
                else: tri.append((L[a],R[b],R[b+1])); b+=1
    tri=np.array(tri); V,S,F=[],[],[]; nr=out[0].shape[0]; tot=off[-1]
    for r in range(nr): V.append(np.concatenate([b[r] for b in out]))
    for r in range(nr-1):
        for l in range(len(out)): i=np.arange(off[l],off[l+1]); j=np.roll(i,-1); a,b_,c_,d=i+r*tot,j+r*tot,j+(r+1)*tot,i+(r+1)*tot; F+=[np.stack([a,d,c_],1),np.stack([a,c_,b_],1)]
    F.append(tri); low=V[-1].copy(); low[:,3:6]=(0,0,-1); low[:,6:8]=low[:,:2]; V.append(low); F.append(tri[:,::-1]+nr*tot); V=np.vstack(V); s=np.zeros(len(V),int); s[nr*tot:]=1
    return V[:,:3],unit(V[:,3:6]),V[:,6:8],s,np.vstack(F)
class Profile:
    """bend line of a sheet: heading angle psi of the +x direction; segments (length, turn in degrees) walked forwards and backwards from s=0"""
    def __init__(s,front,rear): s.sg=((1,front),(-1,rear))
    def __call__(s,S):
        S=np.asarray(S,float); x,z,p=np.zeros_like(S),np.zeros_like(S),np.zeros_like(S)
        for sg,segs in s.sg:
            t=S*sg; pos=x0=z0=p0=0.
            for L,d in segs:
                m=(t>=pos) if pos else (t>0); u=t[m]-pos; k=rad(d)/L; q=p0+k*np.minimum(u,L) if d else np.full_like(u,p0); f=lambda u,q:(x0+sg*(np.sin(q)-math.sin(p0))/k,z0-sg*(np.cos(q)-math.cos(p0))/k) if d else (x0+sg*u*math.cos(p0),z0+sg*u*math.sin(p0))
                x[m],z[m]=f(u,q); p[m]=q; e=f(L,p0+rad(d)); pos+=L; x0,z0=float(e[0]),float(e[1]); p0+=rad(d)
        return x,z,p
    def bend(s,v,n,T):
        x,z,p=s(v[:,0]); o=v[:,2]-T/2; sn,cs=np.sin(p),np.cos(p); return np.stack([x-sn*o,v[:,1],z+cs*o],1),np.stack([n[:,0]*cs-n[:,2]*sn,n[:,1],n[:,0]*sn+n[:,2]*cs],1)
def frames(P,up):
    """parallel-transport frames, seeded with `up` at the last point"""
    P=np.asarray(P,float); T=unit(np.gradient(P,axis=0)); A=np.zeros_like(P); a=np.asarray(up,float);
    for i in range(len(P)-1,-1,-1): a=a-T[i]*(a@T[i]); a/=np.linalg.norm(a); A[i]=a
    return T,A,np.cross(T,A)
def tube(P,r,seg,uvf,up=(0,0,1)):
    P=np.asarray(P,float); T,A,B=frames(P,up); r=np.broadcast_to(r,(len(P),)).astype(float); s=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]); a=np.linspace(0,2*PI,seg+1); a[-1]=0; d=np.cos(a)[None,:,None]*A[:,None]+np.sin(a)[None,:,None]*B[:,None]
    dr=np.gradient(r,s); n=unit(d-T[:,None]*dr[:,None,None]); S,K=np.meshgrid(s,np.arange(seg+1)/seg,indexing='ij'); v,_,uv,f=loft(P[:,None]+d*r[:,None,None],np.stack(uvf(S,K),-1),close=False); return v,n.reshape(-1,3),uv,f
def uvpx(W,H): return lambda x,y: np.stack([np.asarray(x,float)/W,1-np.asarray(y,float)/H],-1)
uvA,uvB,uvC=uvpx(A_W,A_H),uvpx(B_W,B_H),uvpx(C_W,C_H)
def thread(L,r,pitch,depth,seg,uvf,r0=1.,t0=.05,r1=1.,t1=.05):
    """real helical V-thread along +z from 0 to L; the radius shrinks to r0/r1 over t0/t1 at the two ends"""
    g=Geo(); th=np.linspace(0,2*PI,seg+1); fr=th/(2*PI); cs=np.stack([np.cos(th),np.sin(th)],1); cs[-1]=cs[0]; k=lambda z: np.minimum(np.clip(r0+(1-r0)*z/t0,r0,1),np.clip(r1+(1-r1)*(L-z)/t1,r1,1)); nl=math.hypot(pitch/2,depth); nr,nz=pitch/2/nl,depth/nl
    for t in range(-1,int(math.ceil(L/pitch))):
        def ring(o,rr): z=np.clip((t+fr+o)*pitch,0,L); q=rr*k(z); return np.column_stack([cs*q[:,None],z])
        lo,cr,hi=ring(0,r-depth),ring(.5,r),ring(1,r-depth)
        for a,b,sg in ((lo,cr,-1),(cr,hi,1)):
            i=np.arange(seg); f=np.concatenate([np.stack([i,i+1,i+seg+2],1),np.stack([i,i+seg+2,i+seg+1],1)]); v=np.vstack([a,b]); ar=np.linalg.norm(np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]),axis=1); f=f[ar>1e-9]
            if len(f)==0: continue
            n=np.vstack([np.column_stack([cs*(nr+w),np.full(seg+1,sg*nz)]) for w in ((.12,.5) if sg<0 else (.5,.12))]); g.add(v,n,uvf(np.tile(fr,2),v[:,2]),f)
    return g
def cross(L,w,ro,ri):
    """outline of a Phillips recess: 60 points, counter-clockwise from the inner corner at -45 degrees"""
    q=[]; arc=lambda cx,cy,r,a: q.append((cx+r*math.cos(rad(a)),cy+r*math.sin(rad(a)))); x0,x1=w+ri,L-ro
    [arc(x0,-x0,ri,a) for a in (135,112.5,90)]; q+=[(x0+(x1-x0)*t,-w) for t in (.33,.7)]; [arc(x1,-w+ro,ro,a) for a in (-90,-45,0)]; [arc(x1,w-ro,ro,a) for a in (0,45,90)]; q+=[(x0+(x1-x0)*t,w) for t in (.7,.33)]; [arc(x0,x0,ri,a) for a in (-90,-112.5)]
    q=np.array(q); return np.concatenate([q@R_('z',90*k)[:2,:2].T for k in range(4)])
def head(R,H,L,w,depth,uvc,ppc,uvat,wear=.02,rings=(.18,.42,.7,.9,1.),skirt=.03):
    """domed Phillips head, seat at z=0, planar texture with the steep recess walls spread out"""
    dome=lambda r: H*np.maximum(1-(r/R)**2.3,1e-6)**(1/1.55); N=60; uni=-PI/4+np.arange(N)*2*PI/N; ln=lambda p: np.linalg.norm(p,axis=1); top=float(dome(0.)); C=lambda l,ww: cross(l*L,ww*w,.42*ww*w,wear*(.6+.4*ww)); V,U=[],[]
    def ring(p,z,uv=None): V.append(np.column_stack([p,np.broadcast_to(z,(N,))])); U.append(p if uv is None else uv)
    lowz=lambda p,q: top-.012-depth*q*(1-.62*np.clip(ln(p)/L,0,1)); ring(np.zeros((N,2)),top-.012-depth*1.04); p=C(.56,.55); ring(p,lowz(p,1.),C(.40,.40)); n_floor=2; p=C(.56,.55); ring(p,lowz(p,1.),C(.40,.40)); p=C(.80,.80); ring(p,lowz(p,.5),C(.72,.72)); p=C(1,1); ring(p,dome(ln(p))-.012); p=cross(L+.013,w+.013,.42*w+.008,wear); ring(p,dome(ln(p))); k0=len(V); c0=p
    ang=np.unwrap(np.arctan2(c0[:,1],c0[:,0])); un=uni+(ang[0]-uni[0])
    for b in rings: a=ang*(1-b)+un*b; r=(1-b)*ln(c0)+b*R; p=np.stack([np.cos(a),np.sin(a)],1)*r[:,None]; ring(p,dome(r))
    q=np.stack([np.cos(un),np.sin(un)],1); ring(q*(R+.002),-.004,q*(R+skirt)); ring(q*(R-.03),-.02,q*(R+skirt+.01))
    g=Geo(); V,U=np.array(V),np.array(U); uv=uvat(uvc[0]+U[...,0]*ppc,uvc[1]-U[...,1]*ppc); g.add(*loft(V[:n_floor],uv[:n_floor],flip=True)); v,n,u,f=loft(V[n_floor:],uv[n_floor:],flip=True); n=n.reshape(-1,N,3)
    for k in range(k0-1-n_floor,k0-n_floor+len(rings)-1):   # exact dome normals
        p=V[k+n_floor,:,:2]; r=np.maximum(ln(p),1e-6); e=1e-3; sl=(dome(np.minimum(r+e,R*.9995))-dome(np.minimum(r+e,R*.9995)-2*e))/(2*e); n[k]=unit(np.column_stack([-p/r[:,None]*sl[:,None],np.ones(N)]))
    return g.add(v,n.reshape(-1,3),u,f)
def hextop(uvc,ppc,uvat,af=.142):
    """top of a set screw (z=0) with a hex socket"""
    N=24; t=np.arange(N)*2*PI/N; q=np.stack([np.cos(t),np.sin(t)],1); hx=af/2/np.cos((t+PI/6)%(PI/3)-PI/6); D=[(hx*.001,-.135,0.),(hx*.93,-.125,.62),(hx*.93,-.125,.62),(hx,-.014,.95),(np.full(N,.0885),0,1.),(np.full(N,.112),0,1.),(np.full(N,.134),-.022,1.02),(np.full(N,.1),-.055,1.15)]
    V=np.array([np.column_stack([q*np.broadcast_to(r,(N,))[:,None],np.full(N,z)]) for r,z,_ in D]); U=np.array([q*(np.broadcast_to(r,(N,))*(s if s<1 else 1)+(max(s-1,0)*.13))[:,None] for r,z,s in D]); uv=uvat(uvc[0]+U[...,0]*ppc,uvc[1]-U[...,1]*ppc); return Geo().add(*loft(V[:2],uv[:2],flip=True)).add(*loft(V[2:],uv[2:],flip=True))

# ------------------------------------------------------------------ the bridge
rng=np.random.default_rng(1962)
T_P=.15; XF=px2x(196.7); Y1,Y2=3.455,px2y(237.0); XR=px2x(148.6); RO=.24; RM=RO-T_P/2; XB=XR+RO; FLZ=1.02; XE=XB-RM*PI/2-(FLZ-RO)      # plate: front, bass and treble edges, rear face, fold
LOBE=(px2x(177.5),px2y(249.5)); ARM0=(px2x(163.0),px2y(237.0)); XH=-.62; XP=px2x(191.6); ZI=.655
PLATE=[(XF,Y2,.38,7),(XF,Y1,.38,7),(-2.2,Y1,.04,2),(-2.2,3.375,.03,2),(XE,3.375,.1,4),(XE,-4.02,.1,4),(-2.25,-4.02,.03,2),(-2.25,-4.09,.03,2),(-2.32,-4.09,.04,2),(-2.32,LOBE[1],.14,4),(LOBE[0],LOBE[1],.3,6),(LOBE[0],Y2,.12,4)]
T_S=.15; W_S=1.045; SL=.17; SLR=-.66; RAMP=.14                                                 # saddle: sheet, width, half slot, slot end, radius of the lip under the string
DX=[-.09,-.01,.06,-.05,.03,.085]; YAW=[.25,-.2,.1,-.3,.2,-.15]; ROLL=[-3.4,-1.7,-1.1,.9,1.5,3.9]; DZ=[(.03,.05),(.045,.02),(.01,.035),(.04,.03),(.03,.055),(.05,.015)]
SADDLE=[Profile([(.16,-20.),(9.,0.)],[(.12,5.),(1.30-dx,0.),(.3225,88.),(9.,0.)]) for dx in DX]; TAB=lambda dx: -(1.42-dx+.3225+.55)
def crown(i): return string_z(i,0)-STR_R[i]
def saddle_M(i): return M_(t=(0,string_y(i,0),crown(i)))@M_(R_('z',YAW[i])@R_('x',ROLL[i]))@M_(t=(0,0,-T_S/2))
def plate_warp(v): x,y=v[:,0],v[:,1]; o=v.copy(); o[:,0]+=.005*np.sin(1.9*y+.4)+.003*np.sin(4.3*y+1.7); o[:,1]+=.005*np.sin(2.3*x+1.1)+.003*np.sin(5.1*x); o[:,2]+=.004*(np.sin(1.3*x+.8*y)+1)*np.clip(v[:,2]/T_P,0,1); return o
def arm_path():
    """centre line of the arm: plan view measured on the photo, heights chosen to clear strings, guard and the volume knob"""
    K=np.array([(ARM0[0],ARM0[1],-.05),(ARM0[0]-.01,ARM0[1]-.02,.7),(ARM0[0]-.05,-3.9,2.12),(-.3,-4.2,2.2),(.82,-4.47,2.27),(2.86,-4.86,2.35),(4.9,-5.19,2.34),(6.95,-5.42,2.24),(8.8,-5.485,2.11),(9.42,-5.495,2.06),(13.42,-5.53,1.82)])
    s=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(K,axis=0),axis=1))]); q=np.arange(0,s[-1]+1e-6,.02); q=np.append(q,s[-1]); P=np.stack([np.interp(q,s,K[:,k]) for k in range(3)],1); n=int(3.2*.36/.02)
    ext=np.vstack([P[0]+(P[0]-P[1:n+1])[::-1],P,P[-1]+(P[-1]-P[-n-1:-1])[::-1]]); g=np.exp(-.5*(np.arange(-n,n+1)*.02/.36)**2); g/=g.sum(); return np.stack([np.convolve(ext[:,k],g,'valid') for k in range(3)],1)
TIPLEN=4.0
FEET=[]; HOLES={}; HLEN={}                                                                                # filled by build(): where the height screws stand, where the rods meet the saddles
def build():
    """-> {object name: (Geo, atlas letter, material name)}"""
    FEET.clear(); O={}; G=lambda n,a,m: O.setdefault(n,(Geo(),a,m))[0]
    # base plate: one folded sheet
    pr=Profile([(9.,0.)],[(-XB,0.),(RM*PI/2,-90.),(9.,0.)]); P,N=rpoly(PLATE); lo=[(P,N,.035,.035)]
    for i in range(6): y=string_y(i,0); lo.append((*hole(*rpoly([(-.785,y-.165,.16,5),(-.17,y-.165,.16,5),(-.17,y+.165,.16,5),(-.785,y+.165,.16,5)])),.025,.025))
    lo.append((*hole(*circle(ARM0[0],ARM0[1],.29,24)),.035,.03)); bends=np.concatenate([np.linspace(XB,XB-RM*PI/2,8),[A_X2]]); v,n,u,s,f=sheet(lo,T_P,bends); w,m=pr.bend(v,n,T_P); w[:,2]+=T_P/2+.004; w=plate_warp(w)
    g=G('bridge_plate','A','mat_bridge_plate'); top=s==0; uv=uvA((u[:,0]-A_X0)*A_PPC+4,(A_Y0-u[:,1])*A_PPC+A_OY); uv[~top]=uvA(A_OX2+(A_X2-u[~top,0])*A_PPC,(A_Y0-u[~top,1])*A_PPC+A_OY)
    fl=~top[f[:,0]]; back=fl&(u[f].mean(1)[:,0]<A_X2); hid=fl&~back; g.add(w,m,uv,f[~hid]); g.add(w,m,np.tile(uvA(DARK[0]+40,DARK[1]+40),(len(w),1)),f[hid])
    for x,y,r in [(XH,string_y(i,0),.2) for i in range(6)]+[(ARM0[0],ARM0[1],.33)]:      # dark bottoms of the holes
        p,_=circle(x,y,r,14); i=np.arange(1,13); p=np.column_stack([x+(p[:,0]-x)*(2. if x==XH else 1.)+(.14 if x==XH else 0.),p[:,1]]); g.add(np.column_stack([p,np.full(14,.02)]),np.tile([0,0,1.],(14,1)),uvA(DARK[0]+40+(p[:,0]-x)*90,DARK[1]+40-(p[:,1]-y)*90),np.stack([0*i,i,i+1],1))
    # pivot screws
    for i in range(6):
        t=rng.uniform(-1,1,5); g=G(f'bridge_pivot_screw_{i}','A','mat_bridge_screw'); g.put(head(.335+.004*t[0],.185,.196,.044,.15,HEAD_C[i],HEAD_PPC,uvA,wear=.018+.008*abs(t[1])),M_(R_('x',1.6*t[2])@R_('y',1.6*t[3])@R_('z',[17,63,-22,41,78,5][i]),(XP+.012*t[4],string_y(i,XP)+.012*t[1],T_P-.004+.008*abs(t[0]))))
    # saddles, height screws, intonation screws, springs
    for i in range(6):
        dx=DX[i]; prf=SADDLE[i]; Mi=saddle_M(i); w=W_S/2; sf=.58+dx; sr=TAB(dx); P,N=rpoly([(sf,-w,.08,4),(sf,w,.08,4),(sr,w,.07,3),(sr,-w,.07,3)]); s1=SLR+dx*.5; H,HN=rpoly([(-RAMP,-SL,.1,6),(-RAMP,SL,.1,6),(s1,SL,.06,3),(s1,.095,.012,1),(s1-.47,.095,.04,3),(s1-.47,-.095,.04,3),(s1,-.095,.012,1),(s1,-SL,.06,3)])
        ins=[]                                                                                  # extra points on the slot sides so the scooped lip can fade out
        for k in range(len(H)):
            a,b=H[k],H[(k+1)%len(H)]; ins.append((*a,*HN[k])); q=[t for t in (.12,.25,.4,.6)] if abs(b[0]-a[0])>.2 else []
            ins+=[(*(a+(b-a)*t),*HN[k]) for t in (q if a[0]>b[0] else [1-t for t in q[::-1]])]
        ins=np.array(ins); H,HN=hole(ins[:,:2],ins[:,2:]); k=np.clip(-HN[:,0],0,1); soft=lambda a,b,x:np.clip((x-a)/(b-a),0,1)**2*(3-2*np.clip((x-a)/(b-a),0,1)); bt=.024+.05*soft(-.44,-.22,H[:,0])*(1-k)+(RAMP-.024)*k*(H[:,0]>-.3); bbt=np.minimum(.018,T_S-.002-bt)
        b0=-(1.42-dx); v,n,u,s,f=sheet([(P,N,.026,.022),(H,HN,bt,bbt)],T_S,np.concatenate([[-.12,-.08,-.04,0,.04,.08,.12,.16],np.linspace(b0,b0-.3225,9)]),nt=4); p,m=prf.bend(v,n,T_S); g=G(f'saddle_{i}','B','mat_saddle')
        cx=B_CW*(i+.5); uv=uvB(cx+u[:,1]*B_PPC,B_OY+(B_SF-u[:,0])*B_PPC); lowr=s==1; uv[lowr]=uvB(cx-u[lowr,1]*B_UPPC,B_UY+(B_SF-u[lowr,0])*B_UPPC); h=Geo().add(p,m,uv,f); g.put(h,Mi)
        x,z,a=[float(q) for q in prf(b0)]; P,N=rpoly([(.095,-w-.004,.05,3),(.095,w+.004,.05,3),(-.305,w+.004,.05,3),(-.305,-w-.004,.05,3)]); v,n,u,s,f=sheet([(P,N,.032,.03)],.17,[-.105]); bx,by=BAR_C[i]; g.put(Geo().add(v,n,uvB(bx+u[:,1]*B_PPC,by-(u[:,0]+.105)*B_PPC),f),Mi@M_(R_('y',-math.degrees(a)),(x,0,z+T_S/2+.068-.17)))      # the raised bar across the back
        g=G(f'saddle_height_screws_{i}','B','mat_bridge_hardware'); xs=.215+.75*dx
        for k,sg in enumerate((1,-1)):
            j=2*i+k; topz=T_S/2+DZ[i][k]-.012; base=Mi@np.array([xs,sg*.345,topz,1]); L=(base[2]-T_P-.004)/math.cos(rad(ROLL[i])); spin=float(rng.uniform(0,60)); HLEN[j]=L; R=R_('z',YAW[i])@R_('x',ROLL[i])@R_('z',spin); FEET.append((base[:3]-R@np.array([0,0,L]))[:2])
            g.put(hextop(HT_C[j],HT_PPC,uvB),M_(R,base[:3])); g.put(thread(L-.02,.14,.0635,.034,18,lambda q,z,j=j,L=L: uvB(HS_X[j]+q*HS_W,HS_Y+(L-z)*B_PPC),r0=.62,t0=.075,r1=.96,t1=.03),M_(R,base[:3]-R@np.array([0,0,L])))
        yi=string_y(i,0)+[.01,-.015,.0,.012,-.01,.006][i]; tab=Mi@np.array([*[float(q) for q in prf(b0-.3225-.2)[:1]],0,0,1]); xt=tab[0]-T_S/2; q=np.linspace(b0-.32,sr,60); w3=(Mi@np.stack([*prf(q)[:1],0*q,prf(q)[1],0*q+1]))[2]; HOLES[i]=(float(np.interp(-ZI,-w3,q)),yi-string_y(i,0)); g=G(f'bridge_intonation_screw_{i}','A','mat_bridge_screw')
        g.put(head(.232,.135,.132,.03,.095,IHEAD_C[i],IHEAD_PPC,uvA,wear=.012,rings=(.3,.62,.88,1.),skirt=.03),M_(R_('y',-90)@R_('z',[80,22,51,11,67,36][i]),(XR+.004,yi,ZI)))
        x0,x1=XR+T_P-.03,-.70+.03*(i%3); Rr=np.array([[0,0,1],[1,0,0],[0,1,0]],float); g=G(f'bridge_intonation_rod_{i}','B','mat_bridge_hardware'); g.put(thread(x1-x0,.137,.0635,.033,16,lambda q,z,i=i: uvB(IS_X[i]+q*IS_W,IS_Y+z*B_PPC),r1=.55,t1=.07),M_(Rr,(x0,yi,ZI)))
        r=.137-.033; q=np.arange(14)*2*PI/14; c=np.column_stack([np.full(14,x1),yi+.55*r*np.cos(q),ZI+.55*r*np.sin(q)]); k=np.arange(1,13); g.add(c,np.tile([1.,0,0],(14,1)),uvB(IS_X[i]+50+20*np.cos(q),IS_Y+(x1-x0)*B_PPC-6+4*np.sin(q)),np.stack([0*k,k,k+1],1))
        a,b=XR+T_P+.034,xt-.03; turns=6.25+.5*(i%3); nn=int(turns*16); t=np.linspace(0,1,nn+1); e=.85/turns; tt=np.interp(t,[0,e,1-e,1],[0,.055*1.1/(b-a)*.9,1-.055*1.1/(b-a)*.9,1]); ph=2*PI*turns*t+i; rs=.196+.008*np.sin(ph*.5+i); path=np.column_stack([a+(b-a)*tt,yi+rs*np.cos(ph),ZI+rs*np.sin(ph)])
        g=G(f'bridge_intonation_spring_{i}','B','mat_bridge_hardware'); v,n,u,f=tube(path,.029,7,lambda S,K,i=i:(S/9.2,1-(SPR_Y[i]+K*SPR_W)/B_H),up=(1,0,0)); g.add(v,n,u,f)
        for e,sgn in ((0,-1),(-1,1)): p=v.reshape(-1,8,3)[e,:7]; d=np.cross(p[1]-p[0],p[2]-p[0]); q=unit(path[e]-path[e+(1 if e==0 else -1)]); F=np.array([(0,k,k+1) for k in range(1,6)]); g.add(p,np.tile(q,(7,1)),np.tile(u.reshape(-1,8,2)[e,3],(7,1)),F if d@q>0 else F[:,::-1])
    # arm: rod with a threaded foot, plastic tip
    P=arm_path(); s=np.concatenate([[0],np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]); Ltip=s[-1]-TIPLEN; z0=.5; keep=[]; last=-9.; Tn=unit(np.gradient(P,axis=0))
    for k in range(len(P)):                                                                   # sample by curvature
        if s[k]<z0 or s[k]>Ltip+.3: continue
        if not keep or (Tn[k]@Tn[keep[-1]]<math.cos(rad(3.6))) or s[k]-s[keep[-1]]>.42: keep.append(k)
    Q=P[keep]; sk=s[keep]; r=np.interp(sk,[z0,z0+.07,5.,Ltip],[.205,.248,.246,.212]); L0,L1=sk[0],sk[-1]; g=G('bridge_arm','C','mat_bridge_arm'); g.add(*tube(Q,r,26,lambda S,K:((8+S/(L1-L0)*2032)/C_W,1-(ARM_Y+K*ARM_HH)/C_H),up=(0,0,-1)))
    g.put(thread(z0+.05,.238,.079,.043,20,lambda q,z: uvC(ATH[0]+q*ATH[2],ATH[1]+z/(z0+.05)*ATH[3]),r1=.86,t1=.06),M_(t=(ARM0[0],ARM0[1],-.02)))
    prof=[(-.02,.242,0),(-.05,.262,.5),(.0,.300,1),(.012,.318,1),(.045,.336,1),(.2,.358,1),(.45,.388,1),(.8,.42,1),(1.2,.452,1),(1.7,.474,1),(2.2,.478,1),(2.7,.458,1),(3.1,.424,1),(3.45,.384,1),(3.7,.348,1),(3.85,.318,1),(3.925,.29,1),(3.965,.25,1),(3.985,.19,1),(3.995,.1,1),(3.998,.0008,1)]
    st=np.array([p[0] for p in prof])*TIPLEN/3.998; rt=np.array([p[1] for p in prof])*np.interp(np.arange(len(prof)),[0,3,6],[.92,.93,.955]); st[1]=.07; tt=np.interp(Ltip+st,s,np.arange(len(P))); C=np.stack([np.interp(tt,np.arange(len(P)),P[:,k]) for k in range(3)],1); ax=unit(P[-1]-P[-150]); C=P[-1]+ax*((st-TIPLEN)[:,None]); a=np.array([0,0,-1.])+ax*ax[2]; a/=np.linalg.norm(a); b=np.cross(ax,a)
    seg=36; q=np.linspace(0,2*PI,seg+1); q[-1]=0; D=np.cos(q)[:,None]*a+np.sin(q)[:,None]*b; V=C[:,None]+D[None]*rt[:,None,None]; al=np.concatenate([[0],np.cumsum(np.hypot(np.diff(st),np.diff(rt)))]); al/=al[-1]; U,K=np.meshgrid(TIP[0]+al*TIP[2],TIP[1]+np.arange(seg+1)/seg*TIP[3],indexing='ij')
    v,n,u,f=loft(V,uvC(U,K),close=False); G('bridge_arm_tip','C','mat_arm_tip').add(v,n,u,f)
    # string ends: over the crown and down into the plate
    for i in range(6):
        r=STR_R[i]; zc=string_z(i,0); y=string_y(i,0); R=RAMP+r; ph=rad(60)
        for _ in range(40): x,z=-R*math.sin(ph),zc-R+R*math.cos(ph); ph+=.5*(math.atan2(z-.03,x-XH)-ph)
        a=np.linspace(0,ph,10); arc=np.column_stack([-R*np.sin(a),np.full(10,y),zc-R+R*np.cos(a)]); e=arc[-1]; d=np.array([-math.cos(ph),0,-math.sin(ph)]); L=(e[2]-.012)/math.sin(ph); path=np.vstack([[.004,y,zc],arc,[e+d*L*t for t in (.25,.5,.75,1)]])
        G(f'string_tail_{i}','C','mat_string_tail').add(*tube(path,r,[14,12,12,10,10,8][i],lambda S,K,i=i:((TAIL_X+S*TAIL_W/2.1)/C_W,1-(TAIL_Y+i*(TAIL_HH+4)+K*TAIL_HH)/C_H),up=(0,1,0)))
    return O

# ------------------------------------------------------------------ paint kit (arrays are float32, colours sRGB 0..1, heights in cm)
f32=np.float32; s01=lambda a,b,x: (lambda t: t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); lerp=lambda a,b,t: a+(b-a)*t; rgb=lambda *c: np.array(c,f32)/255
def nz(h,w,sc,seed,o=5,g=.5):
    q=np.min(sc); n=cv2.resize(bl.noise((h+1)//2,(w+1)//2,tuple(k/2 for k in sc) if isinstance(sc,tuple) else sc/2,seed,o,g),(w,h),interpolation=cv2.INTER_LINEAR) if q>=30 and h*w>2e5 else bl.noise(h,w,sc,seed,o,g); return .5+.5*np.tanh((n-n.mean())/(1.25*n.std()+1e-6))        # fractal noise spread evenly over 0..1
class Paint:
    """one patch of an atlas: colour, roughness, metalness, height"""
    def __init__(s,h,w,ppc,c,r,m): s.h,s.w,s.ppc=h,w,ppc; s.c=np.empty((h,w,3),f32); s.c[:]=c; s.r=np.full((h,w),r,f32); s.m=np.full((h,w),m,f32); s.H=np.zeros((h,w),f32)
    def over(s,a,c=None,r=None,m=None):
        if c is not None: s.c+=(np.asarray(c,f32)-s.c)*a[...,None]
        if r is not None: s.r+=(r-s.r)*a
        if m is not None: s.m+=(m-s.m)*a
    def out(s,ao,kx=1.,ky=1.):
        H=cv2.GaussianBlur(s.H,(0,0),.6)*s.ppc; gx,gy=cv2.Sobel(H,cv2.CV_32F,1,0,ksize=3)/8*kx,cv2.Sobel(H,cv2.CV_32F,0,1,ksize=3)/8*ky; l=1/np.sqrt(gx*gx+gy*gy+1); n=np.dstack([-gx*l,gy*l,l]); u=lambda a: (np.clip(a,0,1)*255+.5).astype(np.uint8)
        return u(s.c),u(n*.5+.5),np.dstack([u(ao),u(np.clip(s.r,.06,1)),u(s.m)])
def scratches(h,w,n,ppc,g,ln=(.15,1.2),ang=(0.,PI),bend=.25,val=(60,255),where=None):
    """thin curved lines, brightest in the middle"""
    im=np.zeros((h,w),np.uint8); L=g.uniform(*ln,n)*ppc; A=g.normal(ang[0],ang[1],n); X,Y=g.uniform(0,w,n),g.uniform(0,h,n); B=g.normal(0,bend,n); V=g.uniform(*val,n)
    if where is not None: V*=where[Y.astype(int),X.astype(int)]
    t=np.linspace(-.5,.5,7)
    for x,y,l,a,b,v in zip(X,Y,L,A,B,V):
        if v<12: continue
        q=a+b*t; px,py=x+l*t*np.cos(q),y+l*t*np.sin(q); P=np.round(np.stack([px,py],1)*16).astype(np.int32)
        cv2.polylines(im,[P],False,int(v*.45),1,cv2.LINE_AA,4); cv2.polylines(im,[P[1:6]],False,int(v),1,cv2.LINE_AA,4)
    return im.astype(f32)/255
def pits(h,w,n,ppc,g,r=(.004,.018),prob=None,pw=3.,rag=.85):
    """corrosion pits: many small, few large, ragged edges"""
    X,Y=g.uniform(0,w,n),g.uniform(0,h,n)
    if prob is not None: k=g.random(n)<prob[Y.astype(int),X.astype(int)]; X,Y=X[k],Y[k]
    R=(r[0]+(r[1]-r[0])*g.random(len(X))**pw)*ppc; V=g.uniform(70,255,len(X)); im=np.zeros((h,w),np.uint8)
    for x,y,q,v in zip(X,Y,R,V): cv2.circle(im,(int(x*16),int(y*16)),max(int(q*16),9),int(v),-1,cv2.LINE_AA,4)
    im=im.astype(f32)/255
    if rag: im=wobble(im,rag*ppc/234,ppc*.03,int(g.integers(1e6)))
    return im
def wobble(im,amp,sc,seed):
    h,w=im.shape[:2]; a,b=bl.noise(h,w,sc,seed,3),bl.noise(h,w,sc,seed+1,3); X,Y=np.meshgrid(np.arange(w,dtype=f32),np.arange(h,dtype=f32)); return cv2.remap(im,X+(a-.5).astype(f32)*amp*5,Y+(b-.5).astype(f32)*amp*5,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def sdist(poly,h,w,ppc):
    """signed distance (cm) to polygons given in pixels, negative inside"""
    m=np.zeros((h,w),np.uint8); cv2.fillPoly(m,[np.round(p*16).astype(np.int32) for p in poly],255,cv2.LINE_8,4); return (cv2.distanceTransform(255-m,cv2.DIST_L2,5)-cv2.distanceTransform(m,cv2.DIST_L2,5))/ppc
blur=lambda a,s: cv2.GaussianBlur(a,(0,0),s)
NICKEL,NICKEL2,TARN,STEEL,PATINA,PAT_D=rgb(190,182,169),rgb(168,158,142),rgb(122,109,91),rgb(166,161,152),rgb(101,77,56),rgb(62,47,36)
RUST=[rgb(44,28,19),rgb(76,46,28),rgb(108,65,37),rgb(140,91,53)]; GRIME=rgb(34,27,21); VERD=rgb(118,128,104); DUST=rgb(150,140,124)
def rust(p,a,seed,sc=.03,bump=.0035,dark=0.):
    """crusty oxide where a>0: three browns, grain, rough, no metal"""
    if a.max()<.01: return
    n1,n2=nz(p.h,p.w,p.ppc*sc*3,seed,5,.62),nz(p.h,p.w,p.ppc*sc,seed+1,4,.7); t=np.clip(n1*.6+n2*.4-dark,0,1)*2.99; k=t.astype(int); R=np.array(RUST); c=R[k]+(R[np.minimum(k+1,3)]-R[k])*(t-k)[...,None]; p.over(a,c*(.82+.36*n2[...,None]),.78+.18*n2,.04); p.H+=a*(bump*(n2-.35)+bump*.8*(n1-.3))
def dust(p,a,seed):
    """soft film plus grains and a few fibres"""
    g=np.random.default_rng(seed); ar=p.h*p.w/p.ppc**2; n=nz(p.h,p.w,p.ppc*.05,seed,4,.6); gr=blur(pits(p.h,p.w,int(150*ar),p.ppc,g,(.0022,.0065),np.clip(a*1.4,0,1),2.4,0),.7); fb=blur(scratches(p.h,p.w,int(3.*ar)+1,p.ppc,g,(.05,.22),(0,2.),1.1,(110,230),np.clip(a*2.2,0,1)),.55); p.over(np.clip(a*(.15+.55*n),0,1),DUST*(.82+.3*n[...,None]),.92,0.); p.over(np.clip(gr*.5+fb*.7,0,1),DUST*1.08,.95,0.)
def metal(h,w,ppc,seed,edge,cav,base=NICKEL,second=NICKEL2,tarn=.5,rough=(.2,.5),loss=.5,pit=1.,scr=1.,rst=.5,wave=.0016,bare=PATINA,film=.5,crust=True,grain=1.):
    """worn plating over steel. edge 0..1: rubbed rims, cav 0..1: corners where dirt sits. Returns the patch and its masks"""
    g=np.random.default_rng(seed); p=Paint(h,w,ppc,base,rough[0],1.); area=h*w/ppc**2
    big,mid,fine=nz(h,w,ppc*1.1,seed+1),nz(h,w,ppc*.28,seed+2,6,.55),nz(h,w,ppc*.03,seed+3,4,.6); cl=np.clip(big*.55+mid*.6-.1,0,1)
    p.over(s01(.3,.9,cl)*.8,second); p.over(np.clip(s01(.45,1.,cl*.75+cav*.6+edge*.12)*tarn,0,1),TARN,None,.93); p.c*=(1+grain*(.09*fine[...,None]-.045)); wm=nz(h,w,ppc*.34,seed+4,4,.5); ring=np.exp(-((wm-.56)/.016)**2)*s01(.35,.8,big)*tarn; p.over(ring*.26,TARN*.85,None,.85); p.over(s01(.56,.60,wm)*s01(.35,.8,big)*tarn*.22,TARN,None,.93); haze=s01(.30,.82,mid*.5+big*.5)
    p.r+=(rough[1]-rough[0])*np.clip(haze*.75+cav*.5,0,1)+.05*(fine-.5)+.05*ring-.04*s01(.56,.60,wm); p.H+=wave*(big-.5)*2.+wave*.35*(mid-.5)
    # hair scratches and a few deep ones
    s1=scratches(h,w,int(85*area*scr),ppc,g,(.08,.7),(.6,1.2),.2,(25,140)); s2=scratches(h,w,int(2.6*area*scr)+1,ppc,g,(.2,1.4),(.5,1.3),.35,(90,255)); p.r+=.11*s1+.10*s2; p.H-=.00018*s1+.0007*s2; p.c+=((s1*.02+s2*.04)*(1-cav))[...,None]
    # greasy film: smears that change only the shine
    fm=nz(h,w,(ppc*.22,ppc*.9),seed+5,4,.55); p.r+=film*.22*(s01(.5,.95,fm)-.35*s01(.6,.2,fm))
    # plating gone: crisp islands along rims and corners
    rag=nz(h,w,ppc*.16,seed+7,6,.6); ls=edge*.62+cav*.22+rag*.62+big*.12; lo=s01(1.-.26*loss-.012,1.-.26*loss+.012,ls)*(loss>0); rim=np.clip(blur(lo,ppc*.012)*2,0,1)*(1-lo); p.over(lo*.92,lerp(bare,PAT_D,s01(.3,.9,nz(h,w,ppc*.09,seed+8,5,.6))[...,None]),.52+.2*fine,.72); p.over(rim*.45,base*1.06,None,None); p.H-=lo*.0008
    # pits
    pr=np.clip(.03+1.05*s01(.56,.97,nz(h,w,ppc*.42,seed+9,5,.6))+edge*.30+cav*.55,0,1); pi=pits(h,w,int(330*area*pit),ppc,g,(.0026,.0115),pr,2.6); pb=pits(h,w,int(10*area*pit),ppc,g,(.010,.030),pr**1.5,2.4,1.5); pp=np.maximum(pi,pb); halo=np.clip(blur(pp,ppc*.013)*1.8,0,1)*(1-pp); p.over(halo*.34,RUST[0]*1.5,.5,.86); p.over(np.clip(pp*1.1,0,1)*(.70+.30*mid),lerp(RUST[0],GRIME,.3),.86,.10); p.H-=.0021*pp
    # rust and grime in the corners
    ru=s01(1.02-.42*rst,1.16-.42*rst,cav*.85+edge*.16+rag*.42+lo*.16+fine*.10)
    if crust: rust(p,ru*.95,seed+11)
    p.over(s01(.35,1.,cav)*.55*(1-ru*.5),GRIME,.62,.25)
    return p,dict(big=big,mid=mid,fine=fine,rag=rag,loss=lo,rust=ru,pit=pp,g=g)

# ------------------------------------------------------------------ painting the three atlases
class Atlas:
    def __init__(s,w,h,ao): s.ao=ao; s.C=np.empty((h,w,3),np.uint8); s.C[:]=(58,46,36); s.N=np.empty_like(s.C); s.N[:]=(128,128,255); s.O=np.empty_like(s.C); s.O[:]=(255,190,90)
    def cut(s,x,y,w,h): return s.ao[y:y+h,x:x+w]
    def put(s,p,x,y,kx=1.,ky=1.): q=(slice(y,y+p.h),slice(x,x+p.w)); s.C[q],s.N[q],s.O[q]=p.out(s.ao[q],kx,ky)
def grid(w,h): X,Y=np.meshgrid(np.arange(w,dtype=f32)+.5,np.arange(h,dtype=f32)+.5); return X,Y
def wrapv(p,H,ov=40):
    """make a patch of H+8+ov rows run on seamlessly from row H to row 0 (4 px of padding each side)"""
    t=np.clip((np.arange(ov,dtype=f32)+.5)/ov,0,1)[:,None]
    for k in 'crmH':
        a=getattr(p,k); u=t[...,None] if a.ndim==3 else t; b=a[:H+8].copy(); b[:ov]=a[H:H+ov]*(1-u)+a[:ov]*u; b[H:H+8]=b[:8]; setattr(p,k,b)
    p.h=H+8; return p
def cavity(ao,a=.72,b=.12): return s01(a,b,ao)
def arcs(h,w,cx,cy,rr,n,g,val=(60,220)):
    im=np.zeros((h,w),np.uint8)
    for _ in range(n): r=g.uniform(*rr); a=g.uniform(0,360); cv2.ellipse(im,(int((cx+g.normal(0,.6))*16),int((cy+g.normal(0,.6))*16)),(int(r*16),int(r*16)),0,a,a+g.uniform(15,120),int(g.uniform(*val)),1,cv2.LINE_AA,4)
    return im.astype(f32)/255
def paint_A(ao):
    ao=np.concatenate([ao[:,:1546]**.5,ao[:,1546:]],1); A=Atlas(A_W,A_H,ao); q=A_PPC; w,h=1218,A_H; X,Y=grid(w,h); X=(X-4)/q+A_X0; Y=A_Y0-(Y-A_OY)/q; P,_=rpoly(PLATE); d=sdist([np.column_stack([(P[:,0]-A_X0)*q+3.5,(A_Y0-P[:,1])*q+A_OY-.5])],h,w,q); a=A.cut(0,0,w,h)
    hol=np.full((h,w),9.,f32); [np.minimum(hol,np.hypot(X-np.clip(X,-.62,-.335),Y-string_y(i,0))-.165,out=hol) for i in range(6)]; da=np.hypot(X-ARM0[0],Y-ARM0[1]); np.minimum(hol,da-.29,out=hol); piv=np.full((h,w),9.,f32); [np.minimum(piv,np.hypot(X-XP,(Y-string_y(i,XP)))-.335,out=piv) for i in range(6)]
    feet=np.full((h,w),9.,f32); [np.minimum(feet,np.hypot(X-x,Y-y),out=feet) for x,y in FEET]
    rim=np.exp(-((d+.008)/.03)**2)*.62+.42*np.exp(-np.abs(d+.01)/.085)*(d<.05); hr=np.exp(-((hol-.012)/.03)**2); top=np.exp(-((X-(XE+.03))/.05)**2)*(np.abs(Y+.3)<3.8); edge=np.clip(rim*.85+hr*.7+top*.5,0,1); wall=s01(.02,.13,d); under=s01(-1.85,-1.45,X)*s01(.5,.1,X)*s01(3.45,3.15,np.abs(Y)); fold=np.exp(-((X-(XB-.13))/.12)**2)
    a=A.ao[0:h,0:w]=np.maximum(a,.86*s01(-1.55,-1.85,X)*s01(XE-.1,XE+.1,X)); cav=np.clip(cavity(a,.62,.10)*.9+wall*.55+s01(.06,.0,np.abs(piv-.015))*.6+fold*.3+under*.12+s01(.14,.03,feet)*.55+s01(.0,-.05,hol)*.8,0,1)
    p,k=metal(h,w,q,101,edge,cav,base=rgb(238,241,245),second=rgb(233,236,241),tarn=.05,rough=(.05,.10),loss=0.,pit=.06,film=.14,scr=.45,rst=.25,wave=.0009,grain=.2); g=k['g']; p.m*=.80
    p.over(under*.30*k['mid'],TARN*.8,.45,.7); p.over(s01(.10,.02,np.abs(piv-.02))*.35*k['mid'],GRIME,.55,.4); sp=np.zeros((h,w),f32); [np.maximum(sp,np.exp(-(((Y-string_y(i,0)-.05)/.17)**2)),out=sp) for i in range(6)]; sp*=s01(-2.42,-2.25,X)*s01(-1.6,-1.9,X)*s01(.25,.75,k['mid']*.6+k['rag']*.4); p.over(sp*.55,rgb(92,80,66),.30,.8); fs=np.exp(-((X-(XB-.10))/.17)**2)*(np.abs(Y+.3)<3.75); rust(p,fs*s01(.70,.84,k['rag']*.62+k['mid']*.38)*.85,115,.02,.002)
    v=s01(.62,.9,k['rag']*.6+k['mid']*.5)*s01(.22,.02,piv)*(piv>-.05); v*=.35; p.over(v*.75,VERD*(.8+.4*k['fine'][...,None]),.92,.05); p.H+=v*.0022*k['fine']
    ac=arcs(h,w,(ARM0[0]-A_X0)*q+4,(A_Y0-ARM0[1])*q+A_OY,(.31*q,.56*q),70,g); p.r+=.16*ac; p.H-=.0009*ac; p.c+=(ac*.10)[...,None]; p.over(s01(.10,.0,np.abs(da-.33))*.55,GRIME,.6,.35)
    ft=s01(.085,.05,feet)*(1-s01(.05,.02,feet)); p.over(ft*.7,STEEL*1.05,.35,1.); p.H-=.004*s01(.08,.03,feet)
    st=np.zeros((h,w),f32); [np.maximum(st,np.exp(-((Y-string_y(i,0))/.05)**2)*s01(-.62,-.45,X)*s01(-.25,-.42,X),out=st) for i in range(6)]; p.over(st*.6,STEEL,.32,1.)
    fg=fingerprint(h,w,(-1.05-A_X0)*q,(A_Y0+4.43)*q,.62*q,q,g); p.r+=.13*fg; p.c-=(fg*.022)[...,None]
    dust(p,np.clip(.02+cav*.20+under*.16+fold*.22,0,1)*(d<.0),131); A.put(p,0,0)
    # rear face of the flange
    w2=int(A_OX2-1222+320); x0=1220; X,Y=grid(w2,h); X=A_X2-(X+x0-A_OX2)/q; Y=A_Y0-(Y-A_OY)/q; a=A.cut(x0,0,w2,h); e=np.maximum.reduce([np.exp(-((X-XE-.03)/.045)**2),np.exp(-((Y-3.345)/.045)**2),np.exp(-((Y+3.99)/.045)**2)]); hd=np.full((h,w2),9.,f32); zz=XB-RM*PI/2-(ZI-RO); [np.minimum(hd,np.hypot(X-zz,Y-string_y(i,0))-.232,out=hd) for i in range(6)]
    p,k=metal(h,w2,q,151,e*0,np.clip(cavity(a)*.6+s01(.07,.0,np.abs(hd-.01))*.7+s01(-2.6,-2.35,X)*.3,0,1),base=rgb(238,241,245),second=rgb(233,236,241),tarn=.06,rough=(.05,.10),film=.14,loss=0.,pit=.07,scr=.45,rst=.30,wave=.0009,grain=.2); p.m*=.80; v=s01(.6,.85,k['rag']*.6+k['mid']*.5)*s01(.16,.02,hd); p.over(v*.7,VERD,.92,.05); A.put(p,x0,0)
    # screw heads
    for i in range(12):
        big=i<6; cx,cy=(HEAD_C if big else IHEAD_C)[i%6]; q=HEAD_PPC if big else IHEAD_PPC; n=125 if big else 83; R,L,W=(.335,.196,.044) if big else (.232,.132,.03); X,Y=grid(2*n,2*n); X=(X-n)/q; Y=(n-Y)/q; r=np.hypot(X,Y); c=cross(L+.006,W+.006,.42*W+.004,.014); dr=sdist([np.column_stack([c[:,0]*q+n-.5,n-.5-c[:,1]*q])],2*n,2*n,q); a=A.cut(int(cx)-n,int(cy)-n,2*n,2*n); g=np.random.default_rng(900+i)
        inn=s01(.004,-.012,dr); e=np.clip(np.exp(-((dr-.008)/.016)**2)*(.6+.5*g.random())+.55*np.exp(-((r-R*.93)/.03)**2)+.18*s01(.8*R,.2*R,r),0,1); cv=np.clip(inn*(.75+.35*s01(L,.3*L,r))+s01(R-.025,R+.01,r)*.9+cavity(a)*.35,0,1); wear=float(g.uniform(.3,.75))
        p,k=metal(2*n,2*n,q,300+20*i,e,cv,base=rgb(198,190,176),tarn=float(g.uniform(.35,.7)),rough=(.12,.38),loss=wear,pit=1.2,scr=2.2,rst=.62,wave=.0012)
        for _ in range(int(g.integers(3,8))):                                               # driver slips
            t=g.uniform(0,2*PI); l=g.uniform(.05,.16); z=np.zeros((2*n,2*n),np.uint8); s0=L*g.uniform(.5,1.05); b=t+g.normal(0,.5); cv2.line(z,(int((n+s0*math.cos(t)*q)*16),int((n-s0*math.sin(t)*q)*16)),(int((n+(s0*math.cos(t)+l*math.cos(b))*q)*16),int((n-(s0*math.sin(t)+l*math.sin(b))*q)*16)),255,1 if g.random()<.6 else 2,cv2.LINE_AA,4); z=z.astype(f32)/255*(1-inn); p.H-=.0016*z; p.over(z*.5,STEEL*1.1,.3,1.)
        v=s01(.60,.86,k['rag']*.62+k['mid']*.5)*np.clip(s01(.55*R,.95*R,r)+inn*.5,0,1); v*=.55; p.over(v*.8,VERD*(.8+.4*k['fine'][...,None]),.93,.04); p.H+=v*.0025*k['fine']; p.over(inn*.45,GRIME,.8,.1); dust(p,(.10+.25*inn)*np.ones_like(r),700+i); A.put(p,int(cx)-n,int(cy)-n)
    x,y,w,h=DARK; A.C[y:y+h,x:x+w]=(13,10,8); A.O[y:y+h,x:x+w]=(60,235,0); return A
def fingerprint(h,w,cx,cy,R,q,g):
    X,Y=grid(w,h); X=(X-cx)/R; Y=(Y-cy)/(R*1.25); r=np.hypot(X,Y); wv=(bl.noise(h,w,q*.3,int(g.integers(1e6)),3)-.5)*1.1; f=.5+.5*np.sin((np.hypot(X*1.05,Y*.8+.25*X*X)+wv*.35)*R/q*2*PI/.047); return (s01(.35,.75,f)*s01(1.,.65,r+wv*.5)*(.35+.65*nz(h,w,q*.12,int(g.integers(1e6)),4,.6))).astype(f32)
def paint_B(ao):
    A=Atlas(B_W,B_H,ao); q=B_PPC; h=798
    keep=[.0,.0,.0,.0,.03,.06]; rs=[.50,.60,.50,.46,.40,.44]; warm=[1.,.9,.8,.45,.25,.12]; oxa=[.70,.80,.80,.90,.92,.92]
    for i in range(6):
        x0=int(B_CW*i); w=int(B_CW*(i+1))-x0; X,Y=grid(w,h); y=(X+x0-B_CW*(i+.5))/q; S=B_SF-(Y-B_OY)/q; dx=DX[i]; a=A.cut(x0,0,w,h); hw=W_S/2; px=lambda P: np.column_stack([B_CW*(i+.5)+P[:,1]*q-x0-.5,B_OY+(B_SF-P[:,0])*q-.5])
        sf,sr=.58+dx,TAB(dx); O_,_=rpoly([(sf,-hw,.08,4),(sf,hw,.08,4),(sr,hw,.07,3),(sr,-hw,.07,3)]); I_,_=rpoly([(-.02,-SL-.02,.1,6),(-.02,SL+.02,.1,6),(SLR+dx*.5,SL,.045,3),(SLR+dx*.5,-SL,.045,3)]); d=sdist([px(O_)],h,w,q); ds=sdist([px(I_)],h,w,q); xs=.215+.75*dx; sc=np.minimum(np.hypot(S-xs,y-.345),np.hypot(S-xs,y+.345)); rod=np.hypot(S-HOLES[i][0],y-HOLES[i][1]); bend=np.exp(-((S+1.42-dx+.10)/.12)**2)
        rim=np.exp(-((d+.006)/.026)**2); lip=np.exp(-((ds-.006)/.024)**2)*(S<-.1); crn=np.exp(-((S-.03)/.13)**2)*(np.abs(y)<hw); edge=np.clip(rim*.9+lip*.6+crn*.30+bend*.42,0,1); wall=s01(.02,.12,d); ins=s01(.0,-.05,ds)*s01(-.07,-.21,S)
        cav=np.clip(cavity(a,.62,.10)*.75+wall*.45+ins*.6+s01(.21,.145,sc)*.75+s01(.24,.14,rod)*.8+s01(-1.75+dx,-2.1+dx,S)*.25,0,1); lean=float(np.random.default_rng(40+i).uniform(-.5,.5))
        p,k=metal(h,w,q,1000+40*i,edge,cav,base=lerp(rgb(80,71,59),rgb(104,73,48),warm[i]),second=lerp(rgb(50,44,36),rgb(60,42,29),warm[i]),tarn=.30,rough=(.22,.50),loss=0.,crust=False,pit=.95,scr=1.5,rst=rs[i],wave=.0020); g=k['g']; f=k['fine']
        br=nz(h,w,(q*.9,q*.012),1007+40*i,4,.6); p.r+=.06*(br-.5); p.c*=(.97+.06*br)[...,None]; p.H+=.00013*(br-.5)                                             # rolled grain of the sheet
        ox=s01(.44,.57,k['big']*.36+k['mid']*.34+k['rag']*.30+cav*.12-edge*.16)*oxa[i]; p.over(ox*.88,lerp(rgb(27,22,18),lerp(rgb(44,37,30),rgb(56,36,22),warm[i]),(k['mid']*.6+f*.4)[...,None]),.40+.18*f,.50); p.H+=ox*.0006*f                                     # skin of dark oxide
        pl=s01(.985-keep[i],1.0-keep[i],nz(h,w,q*.42,1009+40*i,6,.58)*.72+k['big']*.25-cav*.35-crn*.25-rim*.4+.03); pr=np.clip(blur(pl,q*.012)*2,0,1)*(1-pl); p.over(pl*.9,NICKEL2*(.74+.18*k['mid'][...,None]),.30+.2*k['mid'],.95); p.over(pr*.5,RUST[0],.75,.3); p.H+=.0006*pl                                          # islands of plating that survived
        rub=np.clip(s01(.66,1.02,edge*.75+k['rag']*.38)*(1-cav*.7),0,1); p.over(rub*.62,lerp(STEEL*.80,STEEL*1.12,k['mid'][...,None]),.26+.16*f,1.)                 # bare steel on rubbed rims, crown and bend
        ru=np.maximum(s01(1.02-.42*rs[i],1.16-.42*rs[i],cav*.85+edge*.10+k['rag']*.42+f*.10),s01(.70,.80,k['mid']*.42+k['rag']*.40+cav*.42-edge*.25+.10*f+.10*(rs[i]-.6))*.92); rust(p,ru*.8,1011+40*i,.026,.0030,.30)
        p.over(s01(.10,.24,S)*(.35+.4*k['mid']),lerp(rgb(24,21,18),rgb(52,46,39),f[...,None]),.36+.14*f,.75)                                                                      # the lip bent down in front is almost black
        gr=np.exp(-(y/.020)**2)*s01(.30,.05,S)*(S>-.24); sg=np.exp(-((np.abs(y)-(STR_R[i]*.55+.022))/.013)**2)*s01(.26,.05,S)*(S>-.22); p.H-=.0035*np.exp(-(y/(STR_R[i]*.8+.006))**2)*s01(.12,.0,np.abs(S)); p.over(np.clip(gr,0,1)*.8,STEEL*1.12,.2,1.); p.over(sg*.65,GRIME,.7,.2)                           # the string has polished a line over the crown
        p.over(s01(.186,.150,sc)*.8,GRIME,.72,.12); v=s01(.62,.88,k['rag']*.6+k['mid']*.5)*np.clip(s01(.30,.16,sc)+s01(.34,.16,rod),0,1); v*=.22; p.over(v*.6,VERD*(.75+.4*f[...,None]),.92,.05); p.H+=v*.002*f; p.over(ins*.55,GRIME,.8,.2); dust(p,np.clip(.09+cav*.4,0,1)*(d<-.01)*(1-ins),1031+i); A.put(p,x0,0)
    # undersides: dark, dry rust
    h2=int((B_SF+2.35)*B_UPPC)+8; p,k=metal(h2,B_W,B_UPPC,2000,np.zeros((h2,B_W),f32),cavity(A.cut(0,B_UY_,B_W,h2),.8,.1)*.8+.12,base=PATINA*.8,second=PAT_D,rough=(.45,.7),loss=0.,rst=.8,pit=.6,scr=.4); rust(p,s01(.55,.7,k['mid'])*.9,2011); A.put(p,0,B_UY_)
    # hex sockets
    n=50
    for j in range(12):
        cx,cy=HT_C[j]; X,Y=grid(2*n,2*n); X=(X-n)/HT_PPC; Y=(n-Y)/HT_PPC; r=np.hypot(X,Y); a=A.cut(int(cx)-n,int(cy)-n,2*n,2*n); t=np.arctan2(Y,X); hx=.071/np.cos((t+PI/6)%(PI/3)-PI/6); inn=s01(.0,-.010,r-hx*.96); g=np.random.default_rng(60+j); e=np.clip(np.exp(-((r-.10)/.028)**2)*.9,0,1); p,k=metal(2*n,2*n,HT_PPC,2100+20*j,e,np.clip(inn+s01(.135,.16,r),0,1),base=rgb(246,241,231),tarn=.10,rough=(.12,.26),loss=.05+.12*g.random(),scr=2.,pit=.5,rst=.60); p.over(inn*.7,GRIME*.7,.85,.05); p.m*=1-.18*(1-inn); rust(p,inn*s01(.4,.8,k['mid'])*.5,2110+j,.02,.002,.4); p.over(e*.35,STEEL*1.2,.24,1.); A.put(p,int(cx)-n,int(cy)-n)
    # threads: roots full of rust, crests rubbed
    def screw(x0,y0,w,h,zf,pitch,seed,clean=.5,at=A,q=B_PPC,top=rgb(140,134,124)):
        X,Y=grid(w,h); ph=(zf((Y))/pitch-(X/w))%1.; cr=1-np.abs(2*ph-1); g=np.random.default_rng(seed); n1,n2=nz(h,w,q*.25,seed,5,.6),nz(h,w,q*.03,seed+1,4,.6); p=Paint(h,w,q,lerp(PAT_D*.8,top,s01(.30,.98,cr*.85+n1*.35*clean+.08)[...,None])*(.86+.28*n2[...,None]),.27,.97); p.r+=.34*(1-cr)**1.2+.16*(n1-.4); ru=s01(.66,.88,(1-cr)*.58+n1*.60+.10*n2-.22*(clean-.5)); rust(p,ru*.95,seed+3,.02,.0016); p.over(s01(.32,.0,cr)*.75,GRIME,.8,.2); v=s01(.80,.93,nz(h,w,q*.18,seed+5,5,.6)); p.over(v*.45,VERD*.85,.9,.08); at.put(p,x0,y0); return p
    for j in range(12): screw(int(HS_X[j]),int(HS_Y),int(HS_W),326,lambda Y,j=j:HLEN[j]-Y/q,.0635,2400+10*j,clean=.75)
    for i in range(6): screw(int(IS_X[i]),int(IS_Y),int(IS_W),430,lambda Y:Y/q,.0635,2600+10*i,clean=.8,top=rgb(206,166,98))
    # the raised bars, then the springs
    for i in range(6):
        w,h=340,184; X,Y=grid(w,h); x0,y0=int(BAR_C[i][0])-170,int(BAR_C[i][1])-92; d=np.maximum(np.abs(X-170)/q-(W_S/2-.028),np.abs(Y-92)/q-.168); rim=np.exp(-((d-.022)/.022)**2); a=A.cut(x0,y0,w,h); p,k=metal(h,w,q,2300+20*i,rim*.9,np.clip(cavity(a,.6,.1)*.5+s01(.03,.12,d)*.5,0,1),base=lerp(rgb(150,140,121),rgb(138,112,84),warm[i]),second=lerp(rgb(116,106,90),rgb(104,82,60),warm[i]),tarn=.3,rough=(.22,.48),loss=0.,crust=False,pit=.9,scr=1.6,rst=.5); ox=s01(.52,.66,k['big']*.3+k['mid']*.4+k['rag']*.3); p.over(ox*.60,rgb(44,36,29)*(.8+.5*k['fine'][...,None]),.45,.5); p.m*=.72; fr=s01(.02,-.12,(Y-92)/q); p.over(np.clip(rim*(.10+.95*fr)*(.35+.9*k['rag']),0,1)*.9,STEEL*1.2,.22,1.); rust(p,s01(.80,.92,k['mid']*.5+k['rag']*.45+.1*k['fine'])*.8,2310+i,.02,.002); A.put(p,x0,y0)
    h3,w3=int(24*6),B_W; X,Y=grid(w3,h3); r3=np.clip((Y/24).astype(int),0,5); n1,n2=nz(h3,w3,(8,60),2700,5,.6),nz(h3,w3,(5,9),2701,4,.6); A.ao[int(SPR_Y[0]):int(SPR_Y[0])+h3]=A.ao[int(SPR_Y[0]):int(SPR_Y[0])+h3]**.45; BR=np.array([rgb(212,194,152),rgb(204,188,150),rgb(222,208,170),rgb(250,226,172),rgb(250,230,182),rgb(246,230,190)]); p=Paint(h3,w3,220.,BR[r3]*(.90+.18*n2[...,None]),.20,1.); p.r+=.16*n1; p.over(s01(.45,.95,n1)*np.array([.60,.60,.45,.20,.20,.22],f32)[r3],rgb(104,82,52),.40,.8); A.put(p,0,int(SPR_Y[0]),.6,.6); return A
B_UY_=int(B_UY)-4
def paint_C(ao):
    A=Atlas(C_W,C_H,ao); h,w=int(ARM_HH)+48,C_W; X,Y=grid(w,h); s=(X-8)/123.; v=((Y-ARM_Y)/ARM_HH)%1.; end=(2040-X)/123.; a=ao[(4+(np.arange(h)-4)%int(ARM_HH))][:,:w]; up=-np.cos(2*PI*v)
    cav=np.clip(s01(.16,.0,s)+s01(.06,.0,end)*1.1,0,1); p,k=metal(h,w,140.,3000,np.zeros((h,w),f32),cav,base=rgb(248,249,250),second=rgb(245,246,248),tarn=.03,rough=(.04,.075),loss=.0,pit=.02,scr=.3,rst=.50,wave=.0005,film=.12,grain=.15); g=k['g']
    l=scratches(h,w,420,130.,g,(.3,3.),(0.,.05),.03,(25,110)); p.r+=.10*l; p.H-=.00012*l; l=scratches(h,w,26,130.,g,(.1,.8),(.4,1.),.2,(90,220)); p.r+=.12*l; p.H-=.0006*l
    lo=np.minimum(v,1-v); p.c*=(1-.42*np.exp(-((lo-.245)/.022)**2))[...,None]; tint=lerp(rgb(226,140,56),rgb(214,216,178),s01(3.2,4.0,s+.5)[...,None]); p.over(s01(.215,.15,lo)*s01(1.4,2.3,s+.5)*.55,tint,.10,.42); dust(p,.03*s01(.3,1.,up)+.2*cav,3030); A.put(wrapv(p,int(ARM_HH)),0,0,.9,1.18)
    x,y,w,h=[int(q) for q in ATH]; X,Y=grid(w,h); z=(Y-.5)/h*.55; ph=(z/.079-X/w)%1.; cr=1-np.abs(2*ph-1); n1,n2=nz(h,w,30,3040,5,.6),nz(h,w,5,3041,4,.6); p=Paint(h,w,200.,lerp(PAT_D,STEEL,s01(.25,.9,cr*.8+n1*.4)[...,None]),.34,.95); p.r+=.25*(1-cr); rust(p,s01(.55,.8,(1-cr)*.55+n1*.62)*.95,3043,.02,.002); p.over(s01(.25,0,cr)*.6,GRIME,.8,.2); A.put(p,x,y)
    # plastic tip
    x,y,w,H=[int(q) for q in TIP]; h=H+48; X,Y=grid(w,h); s=X/w; v=((Y-4)/H)%1.; q=228.; g=np.random.default_rng(3100); n0,n1,n2,n3=nz(h,w,260,3101,4),nz(h,w,60,3102,6,.55),nz(h,w,7,3103,4,.6),nz(h,w,(40,190),3104,5,.55); a=ao[y+(np.arange(h)-4)%H][:,x:x+w]; col=lerp(rgb(250,240,219),rgb(243,225,192),np.clip(.10+.5*n0*.8+.30*s01(.18,.0,s)+.15*(n1-.5),0,1)[...,None]); p=Paint(h,w,q,(0,0,0),.36,0.); p.c[:]=col*(.985+.03*n2[...,None]); p.r+=-.08+.12*(n3-.4)+.04*(n2-.5); p.H+=.0022*(n0-.5)+.0010*(n1-.5)+.00012*(n2-.5)
    sd=np.minimum(np.abs(v-.25),np.abs(v-.75))*2.8; wob=(n1-.5)*.006; seam=np.exp(-((sd+wob)/.010)**2); p.H+=.0022*seam*(.5+.8*n1); p.over(np.exp(-((sd+wob-.018)/.012)**2)*.30*n1,rgb(150,112,70),.55)
    s1=scratches(h,w,420,q,g,(.05,.6),(.3,1.1),.3,(40,200)); s2=scratches(h,w,26,q,g,(.2,1.1),(.2,1.),.4,(140,255)); p.H-=.0004*s1+.0016*s2; p.r+=.16*s1+.12*s2; p.over(np.clip(s1*.10+s2*.28,0,1),rgb(168,132,90),None); pi=pits(h,w,150,q,g,(.004,.012),np.clip(.2+n1,0,1)); p.H-=.0018*pi; p.over(pi*.35,rgb(112,80,48),.6)
    ck=np.zeros((h,w),np.uint8)
    for vv,ln in ((.41,.4),(.66,.7)):                                            # hairline cracks from the rod end
        m=26; xx=w*(.035+np.linspace(0,ln/4.4,m)); yy=H*vv+np.cumsum(g.normal(0,2.3,m)); cv2.polylines(ck,[np.round(np.column_stack([xx,yy])*16).astype(np.int32)],False,230,1,cv2.LINE_AA,4)
    ck=ck.astype(f32)/255; p.H-=.004*ck; p.over(ck*.8,rgb(74,48,28),.7); dirt=np.clip(s01(.10,.02,s)*(.55+.6*n1)+cavity(a,.55,.1)*.7+s01(.93,1.,s)*.25*n1,0,1); p.over(dirt*.30,rgb(140,104,66),.5); p.over(s01(.66,.98,n1*.6+n3*.5)*.07,rgb(170,138,96),None); fg=fingerprint(h,w,w*.52,H*.42,.55*q,q,g); p.r+=.12*fg; dust(p,.05*s01(.2,1.,-np.cos(2*PI*v))+0*s,3130); A.put(wrapv(p,H),x,y-4,1.07,.93)
    # string ends: wound (0..2) and plain (3..5)
    for i in range(6):
        w,h=int(TAIL_W)+10,int(TAIL_HH)+4; x,y=int(TAIL_X)-5,int(TAIL_Y+i*(TAIL_HH+4))-2; X,Y=grid(w,h); s=(X-5)/428.6; v=(Y-2)/TAIL_HH; n1,n2=nz(h,w,(30,70),3200+i,5,.6),nz(h,w,5,3210+i,4,.6); p=Paint(h,w,428.6,(rgb(208,202,192) if i<3 else rgb(205,204,201))*(.95+.10*n2[...,None]),.27 if i<3 else .19,1.); p.over(s01(.25,1.,n1)*.6,rgb(166,151,129),.40)      # same metal and winding pitch as app/strings.js
        if i<3: pw=[.0400,.0310,.0225][i]; ph=(s/pw+v)%1.; b=np.sqrt(np.maximum(1-(2*ph-1)**2,0)); p.H+=pw*.36*b; p.over(s01(.62,.0,b)*.85,GRIME*1.3,.7,.35)
        rust(p,s01(.74,.88,n1*.52+.38*s01(.25,1.3,s)+n2*.12)*.8,3220+i,.02,.0008); A.put(p,x,y,1.,.6 if i<3 else .4)
    return A

# ------------------------------------------------------------------ Blender: occlusion bake, materials, export
def bake(O):
    """ambient occlusion of the whole assembly into each atlas (Cycles, half resolution)"""
    import bpy
    sc=bl.reset(); sc.render.engine='CYCLES'; c=sc.cycles; c.device='CPU'; c.samples=16; c.use_denoising=False; c.seed=0; c.use_animated_seed=False; sc.render.threads_mode='FIXED'; sc.render.threads=2; w=bpy.data.worlds.new('w'); sc.world=w; w.light_settings.distance=1.3
    def slab(n,x0,x1,y0,y1,z): bl.mesh(n,[(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z),(x0,y0,-1),(x1,y0,-1),(x1,y1,-1),(x0,y1,-1)],[(0,1,2,3),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)],smooth=False)
    slab('floor',-30,40,-30,30,0.); slab('guard_front',1.62,40,-30,30,.23); slab('guard_side',.3,1.63,-30,-3.97,.23); B={}; out={}
    for a,(iw,ih) in {'A':(512,512),'B':(512,512),'C':(512,256)}.items():
        g=Geo(); [g.put(q) for q,k,_ in O.values() if k==a]; v,n,u,f=g.arr(); o=bl.mesh('bake_'+a,v,f,u); o.data.normals_split_custom_set_from_vertices(n.tolist()); im=bpy.data.images.new('ao_'+a,iw,ih,alpha=False,float_buffer=True); im.colorspace_settings.name='Non-Color'; m=bpy.data.materials.new('bake_'+a); m.use_nodes=True; t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=im; m.node_tree.nodes.active=t; bl.setmat(o,m); B[a]=(o,im)
    k=sc.render.bake; k.margin=4; k.use_clear=True; k.target='IMAGE_TEXTURES'
    for a,(o,im) in B.items():
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.bake(type='AO'); q=np.empty(im.size[0]*im.size[1]*4,f32); im.pixels.foreach_get(q); q=q.reshape(im.size[1],im.size[0],4)[::-1,:,0].copy(); out[a]=np.clip(blur(cv2.medianBlur(q,3),.6),0,1); say('baked',a,q.mean())
    return out
MATS={'mat_bridge_plate':'bridge_plate','mat_bridge_screw':'bridge_plate','mat_saddle':'bridge_saddles','mat_bridge_hardware':'bridge_saddles','mat_bridge_arm':'bridge_arm','mat_arm_tip':'bridge_arm','mat_string_tail':'bridge_arm'}
def main():
    O=build(); say('geometry',sum(len(np.vstack(g.F)) for g,_,_ in O.values()),'triangles'); d=ROOT+'/assets/tex/'; os.makedirs(d,exist_ok=True); fn=d+'bridge_ao.npz'
    key=hashlib.md5(b'bake 512/16 v5'+b''.join(np.round(np.hstack([q.arr()[0],q.arr()[2]]),4).astype(f32).tobytes() for q,_,_ in O.values())).hexdigest(); ao=None      # the occlusion bake is the slow step: reuse it while the shapes are the same
    if os.path.exists(fn):
        try: z=np.load(fn); ao={k:z[k]/f32(255) for k in 'ABC'} if str(z['key'])==key else None
        except Exception: ao=None
    if ao is None: ao={k:(v*255+.5).astype(np.uint8) for k,v in bake(O).items()}; np.savez_compressed(fn,key=key,**ao); ao={k:v/f32(255) for k,v in ao.items()}
    for a,(fn,n,(w,h)) in {'A':(paint_A,'bridge_plate',(A_W,A_H)),'B':(paint_B,'bridge_saddles',(B_W,B_H)),'C':(paint_C,'bridge_arm',(C_W,C_H))}.items():
        A=fn(cv2.resize(ao[a],(w,h),interpolation=cv2.INTER_LINEAR)); cv2.imwrite(d+n+'_color.jpg',A.C[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,93]); [cv2.imwrite(d+n+k,q[...,::-1],[cv2.IMWRITE_PNG_COMPRESSION,3]) for k,q in (('_normal.png',A.N),('_orm.png',A.O))]; say('painted',n)
    bl.reset(); M={m:bl.mat(m,map=f'assets/tex/{t}_color.jpg',normal=f'assets/tex/{t}_normal.png',orm=f'assets/tex/{t}_orm.png') for m,t in MATS.items()}; L=[]
    for k,(g,_,m) in O.items(): v,n,u,f=g.arr(); o=bl.mesh(k,v,f,u); o.data.normals_split_custom_set_from_vertices(n.tolist()); L.append(bl.setmat(o,M[m]))
    bl.export('assets/bridge.glb',L); say('done')
if __name__=='__main__': main()
