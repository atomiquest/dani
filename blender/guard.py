#!/usr/bin/env python3
"""Pickguard with screws, three knobs, blade switch, jack plate and strap buttons -> assets/guard.glb
bin/heavy python3 src/guard.py            paints assets/tex/guard_* and builds everything (deterministic)
bin/heavy python3 src/guard.py --geo      geometry only, keeps the textures that are already there
All outlines were traced from ref/guitar_x4.png (numbers below are photo px); every normal is analytic, so highlights do not depend on the triangulation."""
import sys; sys.path.insert(0,'/home/claude/div/lib')
from bl import *
import cv2, time
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
from mathutils.geometry import delaunay_2d_cdt
cv2.setNumThreads(2); F=np.float32; T0=time.time(); say=lambda *a:print(f'{time.time()-T0:5.1f}s',*a,flush=True); TEX=ROOT+'/assets/tex/guard_'; rad=np.radians
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1)); mix=lambda a,b,k:a+(b-a)*k; rgb=lambda r,g,b:np.array([r,g,b],F)/255
cm=lambda p:np.stack([px2x(np.asarray(p,float)[...,0]),px2y(np.asarray(p,float)[...,1])],-1)                      # photo px -> cm

# ------------------------------------------------------------------------------------------------ traced numbers
OUT_B='182.26,234.95 182.16,252.05 180.77,269.32 178.38,282.77 173.92,293.88 165.92,306.59 155.07,320.10 143.90,333.35 134.79,345.74 132.08,352.22 131.95,358.53 133.96,363.89 138.01,367.87 144.26,370.54 152.32,371.18 165.68,368.96 182.40,364.45 198.79,358.82 214.89,352.42 230.80,345.54 246.55,338.32 262.21,330.92 278.10,324.00 294.51,318.47 310.35,315.35 324.46,314.80 338.92,316.74 355.38,321.40 371.58,327.56 387.66,334.02 404.06,339.59 420.85,343.22 436.54,344.37 450.78,343.17 463.02,339.95 472.52,335.37 475.16,332.52 475.00,329.64 472.65,327.49 461.68,325.28 446.09,321.89 434.09,317.07 423.66,310.40 414.97,302.09 408.21,292.43 403.45,281.53 401.00,270.21 400.94,259.30 403.44,247.96 409.50,232.53 415.22,217.56'
OUT_A='435.74,168.25 441.70,152.71 446.09,141.19 446.45,135.33 444.47,131.03 440.65,128.07 435.31,127.23 423.73,129.46 406.58,132.84 389.25,135.13 371.81,136.07 354.37,135.01 337.21,131.75 320.52,126.60 304.18,120.37 287.89,114.05 271.28,108.60 254.22,104.86 237.03,103.30 220.83,104.14 207.89,106.80 200.54,110.31 191.03,118.46 185.56,125.61 182.35,133.57 181.44,143.14 181.70,157.48'
SCREWS=cm([(191.3,133.2),(253.7,112.9),(315.25,132.4),(437.1,136.9),(400,234.5),(459,332.75),(387.1,325.1),(273,317.5),(212.6,345.1),(144.5,358.4),(190.9,245.6)])
SW_SCREWS=cm([(269.9,292.1),(232.75,326.)]); KNOBS=cm([(222.7,258.8),(197.7,306.3),(162.8,346.7)]); SLOT_C=cm((251.3,309.2)); SLOT_D=np.array([23.7,22.1])/math.hypot(23.7,22.1); SLOT_L=2.62; SLOT_R=.062
PU_R=11.2*.08178; PU_H=(84-22.4)/2*.08178; PU_GAP=.04                                                           # pickup covers: end radius, half length of the straight part
def _pu(c,a=None,b=None): d=np.array([0,1.]) if a is None else cm(a)-cm(b); return cm(c),d/np.linalg.norm(d)
PICKUPS=[_pu((374.6,192.2)),_pu((302.8,192.2)),_pu((234.2,193.),(238.8,162.),(229.6,224.))]
BR_X,BR_T,BR_B,BR_R=px2x(797.5/4),px2y(590.5/4),px2y(955.5/4),.55                                               # opening for the bridge plate
NK_X,NK_BU,NK_R,NK_GAP=18.40,.40,.25,.03                                                                       # body end of the neck as in src/neck.py: middle of the end, how far its corners lie back, corner radius; clearance
PU_SCREWS=np.array([c+d*(px2y(y)-c[1])/d[1] for c,d in PICKUPS for y in (146.,239.)]); T_G=.23; PLY=(.0955,.1646)                                                                                        # thickness; off-white / black / mint boundaries
JS2,JS1=cm((83.4,343.1)),cm((136.7,274.1)); JU=(JS1-JS2)/np.linalg.norm(JS1-JS2); JV=np.array([-JU[1],JU[0]]); JL=float(np.linalg.norm(JS1-JS2))   # jack plate frame: u from the lower to the upper screw

# ------------------------------------------------------------------------------------------------ mesh builder
class Geo:
    def __init__(s): s.P,s.N,s.U,s.T,s.M,s.n=[],[],[],[],[],0
    def add(s,P,N,U,T,m=0):                                                                                      # triangles; each is turned to agree with the given normals
        P=np.asarray(P,float).reshape(-1,3); N=np.array(np.broadcast_to(np.asarray(N,float).reshape(-1,3),P.shape)); N/=np.linalg.norm(N,axis=1,keepdims=True); T=np.array(T,int)
        g=np.cross(P[T[:,1]]-P[T[:,0]],P[T[:,2]]-P[T[:,0]]); ok=np.linalg.norm(g,axis=1)>1e-9; T,g=T[ok],g[ok]; f=(g*N[T].sum(1)).sum(1)<0; T[f]=T[f][:,::-1]
        s.P.append(P); s.N.append(N); s.U.append(np.asarray(U,float).reshape(-1,2)); s.T.append(T+s.n); s.M.append(np.full(len(T),m)); s.n+=len(P); return s
    def grid(s,P,N,U,m=0):                                                                                       # P[rows,columns,3]
        P=np.asarray(P,float); R,K=P.shape[:2]; i=np.arange(R*K).reshape(R,K); a,b,c,d=i[:-1,:-1].ravel(),i[:-1,1:].ravel(),i[1:,1:].ravel(),i[1:,:-1].ravel(); Q=P.reshape(-1,3)
        k=np.linalg.norm(Q[a]-Q[c],axis=1)<np.linalg.norm(Q[b]-Q[d],axis=1); return s.add(Q,np.asarray(N,float).reshape(-1,3),U,np.where(k[:,None,None],np.stack([np.c_[a,b,c],np.c_[a,c,d]],1),np.stack([np.c_[a,b,d],np.c_[b,c,d]],1)).reshape(-1,3),m)
    def put(s,g,M,loc=(0,0,0)):                                                                                  # add another Geo, turned by the 3x3 matrix M and moved to loc
        for P,N,U,T,m in zip(g.P,g.N,g.U,g.T,g.M): s.P.append(P@np.asarray(M).T+np.asarray(loc)); s.N.append(N@np.asarray(M).T); s.U.append(U); s.T.append(T+s.n); s.M.append(m)
        s.n+=g.n; return s
    def build(s,name,mats,loc=None):
        P,N,U,T,M=map(np.concatenate,(s.P,s.N,s.U,s.T,s.M)); me=bpy.data.meshes.new(name); me.from_pydata(P.tolist(),[],T.tolist()); l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',U[T.ravel()].astype(F).ravel())
        for m in mats: me.materials.append(m)
        me.polygons.foreach_set('material_index',M.astype(np.int32)); me.polygons.foreach_set('use_smooth',np.ones(len(T),bool)); me.normals_split_custom_set_from_vertices(N.tolist()); me.update(); o=link(bpy.data.objects.new(name,me))
        if loc is not None: o.location=tuple(map(float,loc))
        print(f'  {name}: {len(T)} triangles'); return o
def cdt(loops,free):                                                                                              # triangulate the area between closed loops (even-odd rule)
    V=np.vstack([*loops,free]) if len(free) else np.vstack(loops); E=[]; b=0
    for l in loops: n=len(l); E+=[(b+i,b+(i+1)%n) for i in range(n)]; b+=n
    r=delaunay_2d_cdt([Vector(p) for p in V.tolist()],E,[],1,1e-7); P=np.array([tuple(v) for v in r[0]]); T=np.array([f for f in r[2] if len(f)==3]); return P,T[inside(P[T].mean(1),loops)]
def inside(c,loops):
    k=np.zeros(len(c),int)
    for l in loops: a,b=l,np.roll(l,-1,0); y=c[:,1:2]; h=(a[:,1]>y)!=(b[:,1]>y); d=b[:,1]-a[:,1]; xs=a[:,0]+(y-a[:,1])*(b[:,0]-a[:,0])/np.where(np.abs(d)<1e-15,1e-15,d); k+=(h&(c[:,0:1]<xs)).sum(1)
    return k%2==1
def capsule(c,d,h,r,n=12):                                                                                        # counter-clockwise loop: points, outward normals
    d=np.asarray(d); e=np.array([d[1],-d[0]]); a=np.linspace(0,np.pi,n+1); N=np.r_[np.outer(np.cos(a),e)+np.outer(np.sin(a),d),-(np.outer(np.cos(a),e)+np.outer(np.sin(a),d))]; C=np.r_[np.tile(c+h*d,(n+1,1)),np.tile(c-h*d,(n+1,1))]
    m=max(2,int(2*h/.8)); s=np.linspace(0,1,m+1)[1:-1]; P=C+r*N; L1=mix(P[n],P[n+1],s[:,None]); L2=mix(P[-1],P[0],s[:,None]); return np.r_[P[:n+1],L1,P[n+1:],L2],np.r_[N[:n+1],np.tile(-e,(len(s),1)),N[n+1:],np.tile(e,(len(s),1))]
def rev(g,prof,n,uv,m=0,shape=None,close=False):                                                                  # surface of revolution about z; prof (r,z) from outside-bottom to top, normals from the profile (length weighted)
    p=np.array(prof,float); d=np.diff(p,axis=0); q=np.c_[d[:,1],-d[:,0]]; N=np.zeros_like(p); N[:-1]+=q; N[1:]+=q; N/=np.linalg.norm(N,axis=1,keepdims=True); a=np.linspace(0,2*np.pi,n+1); c,s=np.cos(a),np.sin(a); arc=np.r_[0,np.cumsum(np.hypot(*d.T))]
    kx,ky=shape or (1,1); P=np.stack([p[:,:1]*c*kx,p[:,:1]*s*ky,np.repeat(p[:,1:],n+1,1)],-1); Nn=np.stack([N[:,:1]*c/kx,N[:,:1]*s/ky,np.repeat(N[:,1:],n+1,1)],-1); return g.grid(P,Nn,uv(p,arc,a),m)
def frame(z,x=(1,0,0)): z=np.asarray(z,float)/np.linalg.norm(z); x=np.asarray(x,float); x=x-z*(x@z); x/=np.linalg.norm(x); return np.c_[x,np.cross(z,x),z]

# ------------------------------------------------------------------------------------------------ outline of the guard
class Curve:
    def __init__(s,t): P=cm([tuple(map(float,q.split(','))) for q in t.split()]); u=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; s.f=CubicSpline(u,P); s.d=s.f.derivative(); s.dd=s.d.derivative(); s.L=u[-1]
    def pn(s,t): p,d=s.f(t),s.d(t); d=d/np.linalg.norm(d,axis=-1,keepdims=True); return p,np.stack([d[...,1],-d[...,0]],-1)                       # point, outward normal (the plastic lies on the left)
    def off(s,t,d): p,n=s.pn(t); return p-n*np.asarray(d)[...,None]
    def cols(s,a,b,e=.002): t=np.linspace(a,b,6000); v,w=s.d(t),s.dd(t); k=np.abs(v[:,0]*w[:,1]-v[:,1]*w[:,0])/np.linalg.norm(v,axis=1)**3; c=1/np.clip(np.sqrt(8*e/np.maximum(k,1e-4)),.035,.42); c=cv2.GaussianBlur(c[None].astype(F),(0,0),25)[0]; I=np.r_[0,np.cumsum((c[1:]+c[:-1])/2*np.diff(t))]; return np.interp(np.linspace(0,I[-1],int(np.ceil(I[-1]))+1),I,t)
def solve(f,a,b):                                                                                                  # bisection
    fa=f(a)
    for _ in range(46):
        m=(a+b)/2
        if (f(m)>0)==(fa>0): a=m
        else: b=m
    return (a+b)/2
CB,CA=Curve(OUT_B),Curve(OUT_A); nk=lambda x:board_half(x)+NK_GAP
# rows of the edge from the body up: (inset, z, elevation of the normal); first five = edge material, last four = mint top
BEV=[(.010,-.004,-50),(0,.008,0),(0,.013,10),(.0078,.0248,54),(.200,.1646,54),(.200,.1646,54),(.2821,.2243,54),(.2905,.2285,72),(.2998,.23,90)]; WAL=[(0,-.004,0),(0,.010,0),(0,.05,0),(0,.147,0),(0,.216,0),(0,.216,0),(.0015,.2235,22),(.0045,.2265,45),(.014,.23,90)]; WC=[0,0,0,0,0,0,0,.0045,.014]
def neck_path():                                                                                                   # outline of the neck end plus the clearance, treble side -> bass side: points, normals pointing at the neck
    xe=lambda y:NK_X+NK_BU*(y/2.83)**2; de=lambda y:2*NK_BU*y/2.83**2; cen=lambda y:np.array([xe(y)+NK_R/math.hypot(1,de(y)),y-NK_R*de(y)/math.hypot(1,de(y))]); ys=solve(lambda y:cen(y)[1]-board_half(cen(y)[0])+NK_R,2.,2.83); C=cen(ys); A1=math.pi-math.atan(de(ys)); a=np.linspace(math.pi/2,A1,9); O=np.c_[np.cos(a),np.sin(a)]; P1=C+(NK_R+NK_GAP)*O
    y=np.linspace(ys,-ys,15)[1:-1]; O2=np.c_[-np.ones(len(y)),de(y)]; O2/=np.linalg.norm(O2,axis=1,keepdims=True); P2=np.c_[xe(y),y]+NK_GAP*O2; x=np.linspace(C[0],22.,41)[1:][::-1]; P0=np.c_[x,nk(x)]; O0=np.tile([0,1.],(len(x),1)); f=np.array([1.,-1.]); P=np.r_[P0,P1,P2,(P1*f)[::-1],(P0*f)[::-1]][::-1]; O=np.r_[O0,O,O2,(O*f)[::-1],(O0*f)[::-1]][::-1]; return P,-O,C
NP,NN_,NC=neck_path()
def neckF(p): x,y=p[0],abs(p[1]); return y-board_half(x) if x>NC[0] else (math.hypot(x-NC[0],y-NC[1])-NK_R if y>NC[1] and x<NC[0]-(y-NC[1])*.13 else NK_X+NK_BU*(y/2.83)**2-x)      # > 0 outside the neck
def neck_core(a,b):                                                                                                # the part of that path between the two bevelled runs
    i,j=[int(np.argmin(np.hypot(*(NP-q).T))) for q in (a,b)]; ok=np.arange(len(NP)); s=np.r_[0,np.cumsum(np.hypot(*np.diff(NP,axis=0).T))]; k=(s>s[i]+.06)&(s<s[j]-.06); q=np.nonzero(k)[0]; q=np.array([t for t in q if abs(NP[t][0]-NC[0])<.45 or t in (q[0],q[-1]) or t%6==0]); return NP[q],NN_[q]
def bridge_core():                                                                                                 # wall around the bridge plate, bass side -> treble side
    a=rad(np.linspace(90,0,8)); c1=np.array([BR_X-BR_R,BR_T-BR_R]); c2=np.array([BR_X-BR_R,BR_B+BR_R]); D=np.c_[np.cos(a),np.sin(a)]; E=D[::-1]*[1,-1]; m=np.linspace(BR_T-BR_R,BR_B+BR_R,7)[1:-1]
    return np.r_[[[px2x(181.7)+.36,BR_T]],c1+BR_R*D,np.c_[np.full(5,BR_X),m],c2+BR_R*E,[[px2x(182.2)+.36,BR_B]]],np.r_[[[0,-1.]],-D,np.tile([-1.,0],(5,1)),-E,[[0,1.]]]
def trim(Q):                                                                                                       # an inset row that crosses itself at the tight tip of the horn is cut back to the crossing: a crisp corner, as in the photo
    n=len(Q)-1; i,j=[a.ravel() for a in np.meshgrid(np.arange(n),np.arange(n),indexing='ij')]; k=(j>i+1)&(j<i+90); i,j=i[k],j[k]; r=Q[i+1]-Q[i]; s=Q[j+1]-Q[j]; w=Q[j]-Q[i]; c=lambda a,b:a[:,0]*b[:,1]-a[:,1]*b[:,0]; d=c(r,s); d=np.where(np.abs(d)<1e-14,1e-14,d); t,u=c(w,s)/d,c(w,r)/d; h=np.nonzero((t>=0)&(t<=1)&(u>=0)&(u<=1))[0]
    if len(h): m=h[np.argmax(j[h]-i[h])]; Q=Q.copy(); Q[i[m]+1:j[m]+1]=Q[i[m]]+t[m]*r[m]
    return Q
def edge_rows():
    """closed rows of the edge -> list of patches (kind, P[9,K,2], N[9,K,2]); the bevelled runs end exactly in the vertical cuts for neck and bridge, with a tiny round corner"""
    rc=.014; g4=lambda p,w:NK_GAP+w-neckF(p); g3=lambda p,w:neckF(p)-NK_GAP-w; g1=lambda p,w:p[1]-BR_T-w; g2=lambda p,w:p[1]-BR_B+w
    def run(C,ga,gb,a0,a1,b0,b1):
        ta=[solve(lambda t:ga(C.off(t,b[0]),w),a0,a1) for b,w in zip(BEV,WC)]; tb=[solve(lambda t:gb(C.off(t,b[0]),w),b0,b1) for b,w in zip(BEV,WC)]; t=C.cols(ta[0]+rc,tb[0]-rc); K=len(t); f0=np.clip(1-np.arange(K)/6.,0,1)**2; f1=f0[::-1]; P,N,ca,cb=[],[],[],[]
        for r,(d,z,e) in enumerate(BEV): tr=t+(ta[r]-ta[0])*f0+(tb[r]-tb[0])*f1; P.append(trim(C.off(tr,d))); N.append(C.pn(tr)[1]); ca.append(C.off(ta[r],d)); cb.append(C.off(tb[r],d))
        return np.array(P),np.array(N),np.array(ca),np.array(cb)
    PB,NB,c2,c4=run(CB,g2,g4,.0,3.,CB.L-2.6,CB.L); PA,NA,c3,c1=run(CA,g3,g1,0.,2.4,CA.L-2.5,CA.L)
    def corner(Pa,Na,c,q,Nq):                                                                                     # quadratic arc from the end of one run over the corner c towards q
        u=q-c; u/=np.linalg.norm(u,axis=1,keepdims=True); e=c+u*rc; s=np.array([0,.25,.5,.75,1])[None,:,None]; P=(1-s)**2*Pa[:,None]+2*s*(1-s)*c[:,None]+s*s*e[:,None]; N=(1-s)*Na[:,None]+s*Nq; return P,N/np.linalg.norm(N,axis=2,keepdims=True)
    def wall(core,c0,c1): Pc,Nc=core; Pw=np.array([Pc-Nc*w[0] for w in WAL]); return Pw,np.tile(Nc,(9,1,1))
    Pn,Nn=wall(neck_core(c4[8],c3[8]),c4,c3); Pb,Nb=wall(bridge_core(),c1,c2)
    k4=corner(PB[:,-1],NB[:,-1],c4,np.repeat(Pn[:1,0],9,0),Nn[0,0]); k3=corner(PA[:,0],NA[:,0],c3,np.repeat(Pn[:1,-1],9,0),Nn[0,-1]); k1=corner(PA[:,-1],NA[:,-1],c1,np.repeat(Pb[:1,0],9,0),Nb[0,0]); k2=corner(PB[:,0],NB[:,0],c2,np.repeat(Pb[:1,-1],9,0),Nb[0,-1]); fl=lambda k:(k[0][:,::-1],k[1][:,::-1])
    return [('b',PB,NB),('c',*k4),('n',Pn,Nn),('d',*fl(k3)),('b',PA,NA),('c',*k1),('w',Pb,Nb),('d',*fl(k2))]
ROWS=edge_rows(); TOPLOOP=np.vstack([p[8] for _,p,_ in ROWS]); BOTLOOP=np.vstack([p[1] for _,p,_ in ROWS]); uniq=lambda L:L[np.linalg.norm(L-np.roll(L,1,0),axis=1)>2e-4]; TOPLOOP,BOTLOOP=uniq(TOPLOOP),uniq(BOTLOOP); _tree=cKDTree(BOTLOOP)
def und(x,y):                                                                                                      # the old plastic is not flat: slow waves, pulled down at every screw
    p=np.c_[np.ravel(x),np.ravel(y)]; x,y=p.T; d=_tree.query(p)[0]; w=.011*np.sin(.58*x+.21*y+1.1)*np.cos(.51*y-.17*x-.6)+.0055*np.sin(1.25*x-.93*y+2.)+.0035*np.sin(1.7*y+.6*x); w*=sst(0,2.2,d)
    for s in SCREWS: w-=.013*np.exp(-((x-s[0])**2+(y-s[1])**2)/.36)
    return w
def und_n(x,y,e=.01): gx=(und(x+e,y)-und(x-e,y))/(2*e); gy=(und(x,y+e)-und(x,y-e))/(2*e); n=np.c_[-gx,-gy,np.ones(len(gx))]; return n/np.linalg.norm(n,axis=1,keepdims=True)

# ------------------------------------------------------------------------------------------------ texture layout
TW,TH,PX=4096,3184,142.; X0,Y1=-4.35,7.42                                                                         # guard top: 142 px per cm, planar from above
uv_top=lambda p:np.stack([(p[...,0]-X0)*PX/TW,1-(Y1-p[...,1])*PX/TH],-1)
EW,EH,ECM=2048,128,16.                                                                                            # guard edge: u = 16 cm per tile; v .04-.46 bevel, .54-.96 vertical cut
v_bev=lambda t:.04+.42*t; v_wal=lambda z:.54+.42*np.clip(z/.216,0,1); _za=np.array([b[1] for b in BEV[:5]]); _da=np.array([b[0] for b in BEV[:5]]); BARC=np.r_[0,np.cumsum(np.hypot(np.diff(_da),np.diff(_za)))]; BT=BARC/BARC[-1]; T_WB=float((BARC[3]+(PLY[0]-_za[3])*math.hypot(1,(.200-.0078)/(.1646-.0248)))/BARC[-1])
def guard_mesh():
    g=Geo(); arc=0.; mv=lambda P2,Z:np.dstack([P2,Z+und(P2[...,0],P2[...,1]).reshape(P2.shape[:2])*np.clip(Z/T_G,0,1)]); zb=np.array([b[1] for b in BEV]); zw=np.array([w[1] for w in WAL]); eb=rad(np.array([b[2] for b in BEV])); ew=rad(np.array([w[2] for w in WAL]))
    prev=None; L=[]
    for j,(k,P,N) in enumerate(ROWS):
        Z=np.repeat((zw if k in 'nw' else zb)[:,None],P.shape[1],1); el=np.repeat((ew if k in 'nw' else eb)[:,None],P.shape[1],1); q=np.linspace(0,1,P.shape[1])[None]; el=mix(eb[:,None],ew[:,None],q if k=='c' else 1-q) if k in 'cd' else el; s=arc+np.r_[0,np.cumsum(np.linalg.norm(np.diff(P[1],axis=0),axis=1))]; arc=s[-1]; L.append([k,P,N,Z,el,s])
    for j,(k,P,N,Z,el,s) in enumerate(L):
        if k in 'nw':                                                                                              # a vertical cut starts and ends on the slanted end faces of the bevel
            a,b=L[j-1],L[(j+1)%len(L)]; P=np.concatenate([a[1][:,-1:],P,b[1][:,:1]],1); N=np.concatenate([N[:,:1],N,N[:,-1:]],1); Z=np.concatenate([a[3][:,-1:],Z,b[3][:,:1]],1); el=np.concatenate([a[4][:,-1:]*0+el[:,:1],el,el[:,-1:]],1); s=np.r_[a[5][-1],s+.05,s[-1]+.4]
        N3=np.dstack([N*np.cos(el)[...,None],np.sin(el)]); q=mv(P,Z); v=v_wal(Z) if k in 'nw' else np.repeat(np.interp(np.arange(9),np.arange(5),v_bev(BT))[:,None],P.shape[1],1); U=np.dstack([np.repeat(s[None]/ECM,9,0),v]); g.grid(q[:5],N3[:5],U[:5],1)
        n2=und_n(P[8][:,0],P[8][:,1]); N3[8]=n2; g.grid(q[5:],N3[5:],uv_top(q[5:]),0)
    holes=[]
    def hole(P,N,R,wallz,zz=lambda z:z):                                                                                    # P on the lip; N outward from the hole; R rows (offset, z, elevation of the normal)
        n=len(P); P=np.r_[P,P[:1]]; N=np.r_[N,N[:1]]; Q=np.array([P+N*r[0] for r in R]); Z=np.repeat(np.array([r[1] for r in R])[:,None],n+1,1); el=rad(np.array([r[2] for r in R]))[:,None]; q=mv(Q,Z); N3=np.dstack([-N[None]*np.cos(el)[...,None],np.repeat(np.sin(el),n+1,1)]); N3[0]=und_n(Q[0,:,0],Q[0,:,1]); g.grid(q[:3],N3[:3],uv_top(q[:3]),0); holes.append(Q[0,:-1])
        if wallz: s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]/ECM; g.grid(q[2:],N3[2:],np.dstack([np.repeat(s[None],len(R)-2,0),v_wal(zz(Z[2:]))]),1)
        else: g.grid(q[2:],N3[2:],uv_top(q[2:]),0)
    lip=[(.014,.23,90),(.0045,.2265,45),(0,.216,0),(0,-.004,0)]
    for c,d in PICKUPS: hole(*capsule(c,d,PU_H,PU_R+PU_GAP,34),lip,True)
    hole(*capsule(SLOT_C,SLOT_D,SLOT_L/2-SLOT_R,SLOT_R,9),lip[:3]+[(0,.17,0),(0,-.004,0)],True,lambda z:np.interp(z,[-.004,.17,.216],[0,.01,.12]))
    a=np.linspace(0,2*np.pi,31)[:-1]; ring=np.c_[np.cos(a),np.sin(a)]
    for s,r0 in [(s,.291) for s in SCREWS]+[(s,.335) for s in SW_SCREWS]: hole(s+ring*r0,ring,[(.016,.23,90),(.005,.2265,66),(0,.2195,45),(-.135,.06,45)],False)
    free=[]; hx=1.25; r=np.random.default_rng(3); allp=cKDTree(np.vstack([TOPLOOP]+holes))
    for j,y in enumerate(np.arange(-15,8,hx*.866)): x=np.arange(-5,25,hx)+(j%2)*hx/2; free.append(np.c_[x,np.full(len(x),y)]+r.uniform(-.12,.12,(len(x),2)))
    free=np.vstack(free); free=free[allp.query(free)[0]>.42]; free=free[np.min(np.linalg.norm(free[:,None]-SCREWS[None],axis=2),1)>1.35]
    for s in SCREWS:
        for q,n in ((.42,16),(.60,16),(.84,16),(1.15,14)): b=np.linspace(0,2*np.pi,n+1)[:-1]+q*3; free=np.vstack([free,s+q*np.c_[np.cos(b),np.sin(b)]])
    free=free[inside(free,[TOPLOOP]+holes)&(allp.query(free)[0]>.07)]; P,T=cdt([TOPLOOP]+holes,free); z=T_G+und(P[:,0],P[:,1]); g.add(np.c_[P,z],und_n(P[:,0],P[:,1]),uv_top(P),T,0); return g
def cavity_mesh():                                                                                                 # black floor well above the lacquer, seen only through the narrow gaps
    g=Geo()
    for c,d,h,r in [(c,d,PU_H,PU_R+PU_GAP+.03) for c,d in PICKUPS]+[(SLOT_C,SLOT_D,SLOT_L/2,SLOT_R+.05)]: P,_=capsule(c,d,h,r,18); n=len(P); P=np.r_[P,[c]]; g.add(np.c_[P,np.full(n+1,.06)],(0,0,1),P*0,[(i,(i+1)%n,n) for i in range(n)])
    return g

# ------------------------------------------------------------------------------------------------ screws
def plus(w,L,f=.012,c=.012):                                                                                       # rounded cross, 28 points counter-clockwise
    q=np.array([(L,w-c),(L-c,w),(w+f,w),(w+.293*f,w+.293*f),(w,w+f),(w,L-c),(w-c,L)]); return np.vstack([q@np.array([[math.cos(a),math.sin(a)],[-math.sin(a),math.cos(a)]]) for a in (0,math.pi/2,math.pi,1.5*math.pi)])
def screw(k,R=.272,dome=.072):
    """oval head with a cross recess; k = tile 0..3 of the screw texture; z=0 at the rim, axis +z"""
    g=Geo(); S=512/.60; ox,oy=((k%2)+.5)/2,((k//2)+.5)/2; uv=lambda p:np.c_[ox+p[:,0]*S/1024*.272/R,oy+p[:,1]*S/1024*.272/R]; Rs=(R*R+dome*dome)/(2*dome); zf=lambda r:np.sqrt(Rs*Rs-r*r)-(Rs-dome); q=R/.272
    a=np.linspace(0,2*np.pi,37)[:-1]; ring=lambda r:np.c_[r*np.cos(a),r*np.sin(a)]; o=plus(.045*q,.158*q); free=[ring(R*f)[(i%2)::2] if f<.72 else ring(R*f) for i,f in enumerate((.66,.80,.90))]; free=np.vstack(free); d=cKDTree(o).query(free)[0]; free=free[d>.012]
    P,T=cdt([ring(R*.965),o],free); r=np.hypot(*P.T); N=np.c_[P/Rs,np.sqrt(1-(r/Rs)**2)]; onlip=cKDTree(o).query(P)[0]<1e-5; g.add(np.c_[P,zf(r)],N,uv(P),T)
    c=ring(1.); rows=[(R*.965,zf(R*.965),None),(R*.992,-.0025,35),(R,-.012,0),(R*.985,-.022,-40),(R*.70,-.110,-45)]; PR,NR=[],[]
    for rr,z,e in rows: PR.append(np.c_[c*rr,np.full(36,z)]); n=np.c_[c*rr/Rs,np.full(36,math.sqrt(1-(rr/Rs)**2))] if e is None else np.c_[c*math.cos(rad(e)),np.full(36,math.sin(rad(e)))]; NR.append(n)
    w=lambda A:np.concatenate([A,A[:,:1]],1); PR,NR=w(np.array(PR)),w(np.array(NR)); g.grid(PR,NR,uv(PR.reshape(-1,3)[:,:2]))
    lv=[(.045,.158,0),(.037,.147,.012),(.031,.112,.055),(.022,.060,.098)]; Lp=[]                                     # recess: soft lip, tapering wings, shallow point
    for wd,ln,dp in lv: p=plus(wd*q,ln*q); Lp.append(np.c_[p,zf(np.hypot(*p.T))-dp*q])
    n=28
    for i in range(3):
        A,B=Lp[i],Lp[i+1]
        if i==0:
            t=np.roll(A,-1,0)-np.roll(A,1,0); nn=np.c_[-t[:,1],t[:,0]]; nn/=np.linalg.norm(nn,axis=1,keepdims=True); ra=np.hypot(*A[:,:2].T); N0=np.c_[A[:,:2]/Rs,np.sqrt(1-(ra/Rs)**2)]; g.grid(w(np.array([A,B])),w(np.array([N0,np.c_[nn*.8,np.full(n,.6)]])),np.r_[uv(np.r_[A,A[:1]][:,:2]),uv(np.r_[B,B[:1]][:,:2])]); continue
        j=np.arange(n); jj=(j+1)%n; Q=np.stack([A[j],A[jj],B[jj],B[j]],1); fn=np.cross(Q[:,2]-Q[:,0],Q[:,3]-Q[:,1]); fn/=np.maximum(np.linalg.norm(fn,axis=1,keepdims=True),1e-9); fn*=np.sign((fn[:,:2]*-Q[:,:,:2].mean(1)).sum(1)+1e-9)[:,None]*1.; fn[fn[:,2]<0]*=-1; V=Q.reshape(-1,3); b=np.arange(n)*4; g.add(V,np.repeat(fn,4,0),uv(V[:,:2]),np.r_[np.c_[b,b+1,b+2],np.c_[b,b+2,b+3]])
    A=Lp[3]; V=np.r_[A,[[0,0,A[:,2].min()-.018*q]]]; g.add(V,np.c_[-V[:,:2]*4,np.ones(n+1)],uv(V[:,:2]),[(i,(i+1)%n,n) for i in range(n)]); return g
def screws(pts,z,R=.272,seed=1,tilt=1.6,zj=.007,normal=None):
    g=Geo(); r=np.random.default_rng(seed); G=[screw(k,R) for k in range(4)]
    for i,p in enumerate(pts): a=r.uniform(0,np.pi/2)+.35*i; t=rad(r.normal(0,tilt,2)); M=np.array((Euler((t[0],t[1],a)).to_matrix())); g.put(G[(i*3+i//4)%4],M,(p[0],p[1],z+r.uniform(-zj,zj)))
    return g

# ------------------------------------------------------------------------------------------------ knobs and switch
KS,KC,KV=215.,302.,(812.,200.); NRIB=48                                                                                # knob atlas, 215 px per cm: skirt and TONE cap seen from above, second cap for VOLUME, below them two strips (ribbed cone, switch tip)
uv_disc=lambda rr,a,c=(KC,KC):np.stack([(c[0]+rr*KS*np.cos(a))/1024,1-(c[1]-rr*KS*np.sin(a))/1024],-1); strip=lambda a,t,y0,y1:np.stack([a/(2*np.pi)*np.ones_like(t),1-(y1+(y0-y1)*t)/1024],-1)
def knob(vol=False):
    """flat skirt with the numerals, ribbed cone, domed cap with the engraved word; +x = top of the word (towards the neck)"""
    g=Geo(); sk=[(1.150,-.045),(1.160,.004),(1.245,.0),(1.265,.006),(1.275,.022),(1.275,.074),(1.267,.092),(1.250,.104),(1.215,.114),(1.12,.138),(1.05,.162),(1.00,.186),(.965,.214),(.930,.236),(.870,.250)]; p=np.array(sk); arc=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
    ru=np.where(np.arange(len(p))<8,np.minimum(1.250+(arc[7]-arc)*.75,1.385),p[:,0]); rev(g,sk,96,lambda q,s,a:uv_disc(ru[:,None],a[None]))
    n=NRIB*4; a=np.arange(n+1)/n*2*np.pi; k=np.arange(n+1)%4; dep=np.array([.036,.007,0,.007])[k]; tilt=np.array([0,-1.0,0,1.0])[k]; Z=np.array([.17,.25,.60,.868,.900,.914]); R0=np.array([.960,.947,.888,.843,.836,.826]); A=np.array([1,1,1,1,.45,.0]); el=np.array([9.5,9.5,9.5,9.5,30,48])
    rr=R0[:,None]-dep[None]*A[:,None]; P=np.dstack([rr*np.cos(a),rr*np.sin(a),np.repeat(Z[:,None],n+1,1)]); an=a[None]+tilt[None]*A[:,None]*.8; e=rad(el)[:,None]; N=np.dstack([np.cos(an)*np.cos(e),np.sin(an)*np.cos(e),np.repeat(np.sin(e),n+1,1)]); t=(Z-Z[0])/(Z[-1]-Z[0]); g.grid(P,N,strip(a[None],np.repeat(t[:,None],n+1,1),816,916))
    top=[(.829,.911),(.830,.935),(.822,.962),(.803,.988),(.772,1.012),(.725,1.034),(.655,1.054),(.55,1.073),(.42,1.088),(.27,1.098),(.13,1.103),(.0001,1.104)]; rev(g,top,96,lambda q,s,a:uv_disc(q[:,:1],a[None],KV if vol else (KC,KC))); return g
def tip():                                                                                                          # small ball on a short collar
    R,zc=.405,.575; b=rad(np.linspace(-54,89.9,17)); p=[(.09,.0),(.178,.0),(.192,.008),(.198,.026),(.203,.12),(.214,.195)]+[(R*math.cos(q),zc+R*math.sin(q)) for q in b]; g=Geo(); rev(g,p,56,lambda q,s,a:strip(a[None],np.repeat(np.clip((s-.09)/(s[-1]-.09),0,1)[:,None],len(a),1),924,1020)); return g
def blade():
    P,N=capsule(np.zeros(2),(1.,0),.165,.040,4); P=np.r_[P,P[:1]]; N=np.r_[N,N[:1]]; Z=np.array([-.25,.45]); g=Geo(); s=np.linspace(0,1,len(P)); return g.grid(np.dstack([np.repeat(P[None],2,0),np.repeat(Z[:,None],len(P),1)]),np.dstack([np.repeat(N[None],2,0),np.zeros((2,len(P)))]),np.dstack([np.repeat(s[None]*.3,2,0),np.repeat(Z[:,None]*.6+.3,len(P),1)]))

# ------------------------------------------------------------------------------------------------ jack plate (frame: u along the plate, v across, z up; plate top at z=JT)
JT=.10; JA=rad(27); JR=1.13; JC=np.array([4.56,0,-.74]); ax_=np.array([-math.cos(JA),0,math.sin(JA)]); up_=np.array([math.sin(JA),0,math.cos(JA)])  # the dish is a half pipe whose axis dips by 27 degrees, closed by a wall across it
JOUT=[(-.455,0),(-.42,.19),(-.318,.345),(-.10,.60),(.318,.892),(.77,1.108),(1.227,1.262),(1.68,1.37),(2.136,1.448),(2.59,1.509),(3.045,1.552),(3.59,1.584),(4.136,1.598),(4.68,1.588),(5.227,1.552),(5.77,1.485),(6.227,1.378),(6.68,1.205),(7.045,.975),(7.318,.70),(7.50,.42),(7.61,.12),(7.622,0)]
def cavF(p):                                                                                                        # < 0 inside the dish; round concave crease between pipe and wall
    d=p-JC; w=d@up_; a=np.sqrt(d[...,1]**2+np.minimum(w,0)**2)-JR-.045*np.maximum(w,0); b=-(d@ax_); r=.17; return np.minimum(-r,np.maximum(a,b))+np.hypot(np.maximum(r+a,0),np.maximum(r+b,0))
def gradF(p,e=1e-4): g=np.stack([(cavF(p+e*np.eye(3)[i])-cavF(p-e*np.eye(3)[i]))/(2*e) for i in range(3)],-1); return g/np.linalg.norm(g,axis=-1,keepdims=True)
JPX,JDX=120.,96.; uv_plate=lambda p:np.stack([((p[...,0]+.55)*JPX+8)/1024,1-((1.72-p[...,1])*JPX+4)/1024],-1); JD0=(560.,722.)       # atlas: plate from above on top, unrolled dish below
def jack():
    g=Geo(); O=np.array([3.25,0,JT]); half=np.array(JOUT); P=np.r_[half[:-1],(half*[1,-1])[1:][::-1]]; P=np.r_[P,P[:1]][::-1]; u=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; f=CubicSpline(u,P,bc_type='periodic'); t=np.linspace(0,u[-1],121); Q=f(t); d=f(t,1); n=np.c_[d[:,1],-d[:,0]]; n/=np.linalg.norm(n,axis=1,keepdims=True)
    if (n*(Q-[3.5,0])).sum()<0: n=-n
    rows=[(0,-.03,0),(0,.050,0),(.004,.070,22),(.014,.086,45),(.032,.096,70),(.055,JT,90)]; PP=np.array([np.c_[Q-n*r[0],np.full(len(Q),r[1])] for r in rows]); NN=np.array([np.c_[n*math.cos(rad(r[2])),np.full(len(Q),math.sin(rad(r[2])))] for r in rows]); g.grid(PP,NN,uv_plate(PP)); outer=PP[-1,:-1,:2]
    # lip and dish, rays from O; columns evenly spaced along the rim
    ph=np.linspace(0,2*np.pi,2001); D=np.c_[np.cos(ph),np.sin(ph),0*ph]
    def hit(D,O=O): a=np.zeros(D.shape[:-1]); b=np.full(D.shape[:-1],6.);
    def shoot(D):
        a=np.zeros(D.shape[:-1]); b=np.full(D.shape[:-1],6.)
        for _ in range(40): m=(a+b)/2; i=cavF(O+D*m[...,None])<0; a=np.where(i,m,a); b=np.where(i,b,m)
        return O+D*((a+b)/2)[...,None]
    rim=shoot(D); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(rim,axis=0),axis=1))]; k=np.linalg.norm(np.diff(np.unwrap(np.arctan2(*gradF(rim)[:,1::-1].T)))[:,None],axis=1); s=s+np.r_[0,np.cumsum(k)]*.55; K=128; ph=np.interp(np.linspace(0,s[-1],K+1),s,ph); D=np.c_[np.cos(ph),np.sin(ph),0*ph]; p=shoot(D); N2=-gradF(p); N1=np.array([0,0,1.]); c=N2[:,2]; rf=.085+.42*np.clip(c,0,1)**3
    cen=p-rf[:,None]*(N1+N2)/(1+c)[:,None]; th=np.arccos(np.clip(c,-1,1)); L,LN=[],[]
    for q in np.linspace(0,1,6): m=(np.sin((1-q)*th)[:,None]*N1+np.sin(q*th)[:,None]*N2)/np.sin(th)[:,None]; L.append(cen+rf[:,None]*m); LN.append(m)
    J=24; e0=np.arctan2(O[2]-L[-1][:,2],np.hypot(*(L[-1]-O)[:,:2].T)); ray=lambda el:np.stack([np.cos(el)*np.cos(ph),np.cos(el)*np.sin(ph),-np.sin(el)],-1); q=np.linspace(0,1,260)[:,None]; ef=e0+(np.pi/2-1e-3-e0)*q; cf=shoot(ray(ef)); nf=gradF(cf)
    w=np.linalg.norm(np.diff(cf,axis=0),axis=2)+.30*np.arccos(np.clip((nf[1:]*nf[:-1]).sum(-1),-1,1)); w=cv2.GaussianBlur(np.concatenate([w[:,-13:-1],w,w[:,1:13]],1).astype(F),(0,0),sigmaX=1.6,sigmaY=5)[:,12:-12]; w=np.concatenate([np.zeros((1,K+1)),np.cumsum(w,0)]); el=np.stack([np.interp(np.linspace(0,1,J+1)[1:]*w[-1,k],w[:,k],ef[:,k]) for k in range(K+1)],1); C=shoot(ray(el)); CN=-gradF(C); C=np.concatenate([L[-1][None],C]); CN=np.concatenate([LN[-1][None],CN])
    A=np.concatenate([np.array(L)[:-1],C]); AN=np.concatenate([np.array(LN)[:-1],CN]); ar=np.concatenate([np.zeros((1,K+1)),np.cumsum(np.linalg.norm(np.diff(A,axis=0),axis=2),0)]); rr=ar[-1:]-ar; U=np.dstack([(JD0[0]+rr*JDX*np.cos(ph))/1024,1-(JD0[1]-rr*JDX*np.sin(ph))/1024]); g.grid(A,AN,U)
    # sky visibility inside the dish, for the texture
    r=np.random.default_rng(5); z=np.sqrt(r.random(160)); a=r.random(160)*2*np.pi; hs=np.c_[np.sqrt(1-z*z)*np.cos(a),np.sqrt(1-z*z)*np.sin(a),z]; T1=np.cross(AN,np.where(np.abs(AN[...,2:])<.9,[[[0,0,1.]]],[[[1.,0,0]]])); T1/=np.linalg.norm(T1,axis=-1,keepdims=True); T2=np.cross(AN,T1); dirs=T1[...,None,:]*hs[:,:1]+T2[...,None,:]*hs[:,1:2]+AN[...,None,:]*hs[:,2:]; zz=np.maximum(dirs[...,2],1e-4); tt=(JT+.001-A[...,None,2])/zz; hitp=A[...,None,:]+dirs*np.maximum(tt,0)[...,None]; vis=((dirs[...,2]>0)&((tt<=1e-3)|(cavF(hitp)<0))).mean(-1)
    dish=dict(ph=ph,rr=rr,vis=vis,A=A)
    a=np.linspace(0,2*np.pi,31)[:-1]; ring=np.c_[np.cos(a),np.sin(a)]; holes=[L[0][:-1,:2]]
    for c0 in ((0.,0.),(JL,0.)):
        Rw=[(.306,JT,90),(.296,.0965,66),(.288,.088,45),(.16,-.045,45)]; R1=np.r_[ring,ring[:1]]; Pq=np.array([np.c_[np.array(c0)+R1*r[0],np.full(31,r[1])] for r in Rw]); Nq=np.array([np.c_[-R1*math.cos(rad(r[2])),np.full(31,math.sin(rad(r[2])))] for r in Rw]); g.grid(Pq,Nq,uv_plate(Pq)); holes.append(Pq[0,:-1,:2])
    P,T=cdt([outer]+holes,np.zeros((0,2))); g.add(np.c_[P,np.full(len(P),JT)],(0,0,1),uv_plate(P),T); return g,dish
def socket():                                                                                                       # washer, hexagon nut, threaded barrel and the dark hole; axis +z, z=0 on the wall of the dish
    g=Geo(); fl=lambda q,s,a:np.stack([.05+.9*(1-np.abs(a[None]/np.pi-1))*np.ones((len(q),1)),.10+.25*(s/s[-1])[:,None]*np.ones((1,len(a)))],-1)
    rev(g,[(.735,-.02),(.738,.030),(.730,.046),(.712,.052),(.40,.052)],44,fl); n=48; a=np.arange(n+1)/n*2*np.pi; q=np.abs((a+np.pi/6)%(np.pi/3)-np.pi/6); hexr=.622/np.cos(q); hexr=np.minimum(hexr,.708); h0,h1=.052,.300; zc=h1-(hexr-.590)*.62; c,s=np.cos(a),np.sin(a); fa=np.round(a/(np.pi/3))*np.pi/3
    fn=np.stack([np.cos(fa),np.sin(fa),0*a],-1); P=np.array([np.c_[hexr*c,hexr*s,np.full(n+1,h0)],np.c_[hexr*c,hexr*s,zc-.006]]); g.grid(P,np.array([fn,fn]),fl(np.zeros((2,2)),np.array([0,1.]),a)); cone=np.stack([c*.53,s*.53,0*a+.85],-1); P=np.array([np.c_[hexr*c,hexr*s,zc-.006],np.c_[(hexr-.006)*c,(hexr-.006)*s,zc],np.c_[.594*c,.594*s,np.full(n+1,h1-.002)],np.c_[.575*c,.575*s,np.full(n+1,h1)],np.c_[.44*c,.44*s,np.full(n+1,h1)]]); zz=np.tile([0,0,1.],(n+1,1)); g.grid(P,np.array([fn*.7+cone*.5,cone,cone*.6+zz*.4,zz,zz]),fl(np.zeros((5,2)),np.linspace(0,1,5),a))
    rev(g,[(.470,.28),(.470,.392),(.462,.408),(.446,.415),(.372,.415),(.350,.408),(.335,.392),(.330,.36)],44,fl); rev(g,[(.332,.375),(.3285,.34),(.326,.20),(.322,.030),(.0001,.030)],44,lambda q,s,a:np.zeros((5,len(a),2)),1); return g

# ------------------------------------------------------------------------------------------------ strap buttons (axis +z = away from the body, z=0 on the wood)
def strap(k):
    g=Geo(); p=[(.505,.150),(.512,.158),(.512,.205),(.503,.222),(.480,.232),(.405,.246),(.350,.285),(.318,.350),(.305,.430),(.312,.510),(.345,.590),(.420,.655),(.540,.705),(.628,.742),(.655,.768),(.664,.800),(.664,.862),(.656,.888),(.636,.905),(.600,.914),(.420,.925),(.405,.922),(.392,.910),(.28,.80)]
    rev(g,p,60,lambda q,s,a:np.stack([np.repeat(.02+.96*np.abs(k-np.abs(a[None]/np.pi-1)),len(q),0),np.repeat((.02+.96*s/s[-1])[:,None],len(a),1)],-1)); return g
def felt(k,Rc=30.):                                                                                                        # washer squeezed by the button: a little uneven
    n=56; a=np.linspace(0,2*np.pi,n+1); r=np.random.default_rng(40+k); w=sum(r.normal(0,.006/(m**.5))*np.cos(m*a+r.uniform(0,6.3)) for m in range(2,9)); h=sum(r.normal(0,.0045)*np.cos(m*a+r.uniform(0,6.3)) for m in range(1,7)); p=np.array([(.755,-.045),(.775,.010),(.782,.060),(.775,.105),(.752,.140),(.710,.160),(.62,.166),(.53,.158),(.45,.150)]); e=np.array([-10,-4,3,28,52,74,90,96,90]); f=np.array([1,1,1,1,1,.8,.4,0,0.])
    R=p[:,:1]+w[None]*f[:,None]; Z=p[:,1:]+h[None]*f[:,None]-(R*np.sin(a))**2/(2*Rc)*np.interp(p[:,1:],[-.045,.166],[1.,.35]); E=rad(e)[:,None]; P=np.dstack([R*np.cos(a),R*np.sin(a),Z]); N=np.dstack([np.cos(a)*np.cos(E),np.sin(a)*np.cos(E),np.repeat(np.sin(E),n+1,1)]); s=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; g=Geo(); return g.grid(P,N,np.dstack([np.repeat(a[None]/(2*np.pi)*5,9,0),np.repeat(s[:,None]*1.02,n+1,1)]))

# ================================================================================================ PAINT
def nz(k,cell,w,h,px):                                                                                              # smooth noise, zero mean, unit variance; cell = feature size in cm
    S=max(cell*px,1.); r=np.random.default_rng(9000+k); g=r.standard_normal((int(h/S)+5,int(w/S)+5)).astype(F); M=np.array([[1/S,0,1+r.random()],[0,1/S,1+r.random()]],F); return cv2.warpAffine(g,M,(w,h),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT)*F(1.25)
def arcs(layer,T,x,y,a,L,k,val,w=1,m=12,lev=22):                                                                     # soft-ended curved hairlines; T=(x of the left edge, y of the top edge, px per cm)
    s=np.linspace(-.5,.5,m)[None]*L[:,None]; A=a[:,None]+k[:,None]*s; d=(L/(m-1))[:,None]; X=np.cumsum(np.cos(A)*d,1); Y=np.cumsum(np.sin(A)*d,1); X+=x[:,None]-X[:,m//2:m//2+1]; Y+=y[:,None]-Y[:,m//2:m//2+1]
    I=np.round(np.stack([(X-T[0])*T[2]-.5,(T[1]-Y)*T[2]-.5],-1)*16).astype(np.int32); q=np.clip(np.ceil(np.clip(val,0,1)*lev).astype(int),1,lev)
    for l in range(1,lev+1):
        j=np.nonzero(q==l)[0]
        if len(j): v=l/lev*255; cv2.polylines(layer,list(I[j]),False,v*.4,w,cv2.LINE_AA,4); cv2.polylines(layer,list(I[j][:,2:-2]),False,v,w,cv2.LINE_AA,4)
def specks(layer,T,x,y,rad_,val):
    X=np.round(((x-T[0])*T[2]-.5)*16).astype(int); Y=np.round(((T[1]-y)*T[2]-.5)*16).astype(int); R=np.maximum(np.round(rad_*T[2]*16),5).astype(int)
    for a,b,c,v in zip(X.tolist(),Y.tolist(),R.tolist(),np.clip(val*255,0,255).tolist()): cv2.circle(layer,(a,b),c,v,-1,cv2.LINE_AA,4)
f1=lambda u8:u8.astype(F)*F(1/255)
def save(name,col=None,h=None,px=1.,ro=None,ao=None,me=0.,q=93,scale=1.):                                             # colour jpg, normal png, occlusion/roughness/metal png
    if col is not None: cv2.imwrite(TEX+name+'_col.jpg',(np.clip(col[...,::-1],0,1)*255+.5).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,q])
    if h is not None: cv2.imwrite(TEX+name+'_nrm.png',height_to_normal(h,px)[...,::-1],[cv2.IMWRITE_PNG_COMPRESSION,3])
    if ro is not None: u=lambda a:(np.clip(np.broadcast_to(np.asarray(a,F),ro.shape),0,1)*255+.5).astype(np.uint8); cv2.imwrite(TEX+name+'_orm.png',np.dstack([u(me),u(ro),u(1. if ao is None else ao)]),[cv2.IMWRITE_PNG_COMPRESSION,3])
wall=lambda d,h:(1-np.clip(d,0,None)/np.sqrt(np.clip(d,0,None)**2+h*h))*F(.5)                                          # part of the sky hidden by a long wall of height h at distance d

def paint_top():
    T=(X0,Y1,PX); W,H=TW,TH; q=4; w4,h4=W//q,H//q; r=np.random.default_rng(77); x4=(X0+(np.arange(w4,dtype=F)+.5)*q/PX)[None]; y4=(Y1-(np.arange(h4,dtype=F)+.5)*q/PX)[:,None]
    n4=lambda k,c:nz(k,c,w4,h4,PX/q); n1=lambda k,c:nz(100+k,c,W,H,PX); up=lambda a:cv2.resize(np.asarray(a,F),(W,H),interpolation=cv2.INTER_LINEAR); dn=lambda a:cv2.resize(a,(w4,h4),interpolation=cv2.INTER_AREA)
    pl=lambda p:np.round(np.c_[(p[:,0]-X0)*PX-.5,(Y1-p[:,1])*PX-.5]*16).astype(np.int32)
    m=np.full((H,W),255,np.uint8); runs=[p[1] for k,p,_ in ROWS if k=='b']; [cv2.polylines(m,[pl(p)],False,0,1,cv2.LINE_8,4) for p in runs]; dO=cv2.distanceTransform(m,cv2.DIST_L2,5)/F(PX); m[:]=255
    for c,d in PICKUPS: cv2.fillPoly(m,[pl(capsule(c,d,PU_H,PU_R+PU_GAP)[0])],0,cv2.LINE_8,4)
    for c in KNOBS: x,y=pl(c[None])[0]; cv2.circle(m,(int(x),int(y)),int(1.262*PX*16),0,-1,cv2.LINE_8,4)
    b=lambda x0,x1,y0,y1:cv2.fillPoly(m,[pl(np.array([(x0,y0),(x1,y0),(x1,y1),(x0,y1)]))],0,cv2.LINE_8,4); cv2.fillPoly(m,[pl(NP)],0,cv2.LINE_8,4); b(-6,BR_X,BR_B,BR_T); cv2.fillPoly(m,[pl(capsule(SLOT_C,SLOT_D,SLOT_L/2-SLOT_R,SLOT_R)[0])],0,cv2.LINE_8,4); dH=cv2.distanceTransform(m,cv2.DIST_L2,5)/F(PX); del m; o4,h4d=dn(dO),dn(dH)
    # light that the tall neighbours take away
    ao=np.ones((h4,w4),F)
    for c,d in PICKUPS: u=(x4-c[0])*d[0]+(y4-c[1])*d[1]; v=(y4-c[1])*d[0]-(x4-c[0])*d[1]; ao*=1-wall(np.hypot(v,np.maximum(np.abs(u)-PU_H,0))-PU_R,.57)*.95
    for c in KNOBS: R=np.hypot(x4-c[0],y4-c[1]); ao*=(1-wall(R-1.27,.17)*.95)*(1-wall(np.maximum(R-.9,.02),1.2)*np.arcsin(np.clip(.9/np.maximum(R,.9),0,1))*(1.6/np.pi))
    ao*=1-wall(np.hypot(np.maximum(NK_X+NK_BU*np.minimum(np.abs(y4)/2.83,1.1)**2-x4,0),np.maximum(np.abs(y4)-2.83,0)),.6)*.95; R=np.hypot(x4-SLOT_C[0],y4-SLOT_C[1]); ao*=1-.30*np.exp(-(R/.55)**2)
    for s in [*SCREWS,*SW_SCREWS,*PU_SCREWS]: ao*=1-.30*np.exp(-np.clip(np.hypot(x4-s[0],y4-s[1])-.28,0,None)/.06)
    # colour: mint that has yellowed unevenly
    ye=.38+.12*n4(1,8.)+.045*n4(2,2.6)+.03*n4(3,.7)+.26*np.exp(-o4/.8)+.18*np.exp(-h4d/.55); st=sst(.5,2.1,n4(4,3.4)+.45*n4(5,1.0)+.2*n4(6,.35)); K=lambda a:np.asarray(a,F)[...,None]
    c4=mix(rgb(205,219,169),rgb(219,214,152),K(np.clip(ye,0,1.15))); c4=mix(c4,rgb(188,170,118),K(.05*st)); c4*=K(1+.012*n4(7,1.4)); col=up(c4); col*=K(1+.008*n1(1,.22)+.006*n1(2,.028)); del c4
    # hairlines: rubbing marks, pick strokes, a few deep ones
    fine=np.zeros((H,W),np.uint8); pick=fine.copy(); deep=fine.copy(); rx=lambda n:r.uniform(X0,X0+W/PX,n); ry=lambda n:r.uniform(Y1-H/PX,Y1,n)
    n=5200; arcs(fine,T,rx(n),ry(n),r.uniform(0,np.pi,n),np.clip(r.lognormal(-.35,.75,n),.08,5),r.normal(0,.18,n),r.beta(1.4,5,n)*.8)
    for _ in range(95): n=int(r.integers(14,46)); cx,cy=rx(1)[0],ry(1)[0]; R0=r.uniform(1.,4.); a0=r.uniform(0,6.28); th=a0+r.normal(0,.35,n); R=R0+r.normal(0,.35,n); sg=r.choice([-1,1]); arcs(fine,T,cx+R*np.cos(th),cy+R*np.sin(th),th+np.pi/2*sg,np.clip(r.lognormal(.25,.5,n),.3,6),sg/np.maximum(R,.5),r.uniform(.06,.5,n)*r.uniform(.4,1))
    def strum(n,cx,cy,sx,sy,a,sa,L,v): arcs(pick,T,r.normal(cx,sx,n),r.normal(cy,sy,n),r.normal(a,sa,n),np.clip(r.lognormal(np.log(L),.6,n),.08,3.6),r.normal(.03,.05,n),r.beta(1.5,3,n)*v)
    strum(520,12.9,-4.5,1.5,1.0,-1.40,.16,.62,.95); strum(260,12.4,-6.1,2.0,1.1,-1.30,.25,.75,.7); strum(190,8.9,-4.2,1.3,.8,-1.45,.2,.45,.8); strum(330,12.6,3.55,2.2,.75,-1.42,.2,.5,.9); strum(150,16.9,-4.0,.9,.7,-1.35,.25,.4,.7); strum(110,17.4,3.4,.8,.7,-1.4,.3,.4,.6)
    for _ in range(46): n=int(r.integers(3,8)); i=r.random()<.72; cx,cy=(r.normal(12.7,1.7),r.normal(-4.7,1.2)) if i else (r.normal(12.4,2.3),r.normal(3.6,.7)); a=r.normal(-1.4,.18); o=np.sort(r.normal(0,.10,n)); arcs(pick,T,cx+o*math.sin(-a),cy+o*math.cos(a),np.full(n,a)+r.normal(0,.03,n),r.uniform(.4,2.,n),np.full(n,r.normal(.04,.03)),r.uniform(.35,1.,n))
    n=78; arcs(deep,T,rx(n),ry(n),r.uniform(0,np.pi,n),np.clip(r.lognormal(.1,.8,n),.2,6),r.normal(0,.10,n),r.uniform(.3,1,n)); n=26; arcs(deep,T,r.normal(12.8,1.6,n),r.normal(-4.6,1.1,n),r.normal(-1.38,.14,n),r.uniform(.3,1.7,n),r.normal(.03,.03,n),r.uniform(.4,.9,n))
    ding=np.zeros((H,W),np.uint8); n=54; t=r.uniform(0,3.14,n); arcs(ding,T,rx(n),ry(n),t,r.uniform(.03,.15,n),r.uniform(-9,9,n),r.uniform(.4,1,n),w=4,m=8); fi,pk,dp,dg=f1(fine),f1(pick),f1(deep),f1(cv2.GaussianBlur(ding,(0,0),1.6)); del fine,pick,deep,ding
    dirty=sst(-.3,.5,n1(3,2.6)); col=mix(col,rgb(238,238,218),K(np.clip(.12*fi+.26*pk+.40*dp*(1-dirty),0,.6))); col=mix(col,rgb(104,92,62),K(.30*dp*dirty+.05*pk*dirty+.12*dg))
    # grime packed against the hardware, greasy film further out, worn upper edge
    g0=np.exp(-dH/F(.020))*np.clip(.62+.34*n1(4,.30)+.08*n1(5,.05),0,1.05); g1=np.exp(-dH/F(.13))*np.clip(.30+.34*n1(6,.55)+.16*n1(7,.09),0,1); mott=np.clip(.5+.3*n1(8,.03),0,1)
    ew=np.exp(-((dO-.291)/.018)**2)*np.clip(.25+.55*n1(9,.35)+.35*n1(10,.05),0,1); eg=sst(.285,.205,dO)*np.clip(.30+.35*n1(11,.4)+.3*n1(12,.05),0,1); col=mix(col,rgb(104,96,70),K(np.clip(.52*g0+.09*g1,0,.85))); col=mix(col,rgb(228,232,212),K(.55*ew)); col=mix(col,rgb(150,136,98),K(.26*eg))
    film=np.exp(-dH/F(.085))*sst(.0,.025,dH)*np.clip(.36+.42*n1(20,.35)+.26*n1(21,.045),0,1); col=mix(col,rgb(198,190,170),K(.22*film)); nick=np.zeros((H,W),np.uint8); n=130; ed=np.vstack([np.c_[a[:-1],a[1:]-a[:-1]] for a in runs]); j=r.choice(len(ed),n,p=(lambda L:L/L.sum())(np.hypot(*ed[:,2:].T))); e_=ed[:,2:]/np.linalg.norm(ed[:,2:],axis=1,keepdims=True); d=r.uniform(.25,.305,n); p=ed[j,:2]+ed[j,2:]*r.random((n,1))+np.c_[-e_[j,1],e_[j,0]]*d[:,None]; arcs(nick,T,p[:,0],p[:,1],np.arctan2(e_[j,1],e_[j,0])+r.normal(0,.6,n),r.uniform(.02,.11,n),r.normal(0,6,n),r.uniform(.35,1,n),w=3,m=8); nick=f1(cv2.GaussianBlur(nick,(0,0),.9)); col=mix(col,rgb(226,228,206),K(.45*nick))
    ro=np.zeros((H,W),F); hgt=np.zeros((H,W),F); rust=[.9,.35,.15,.5,.3,.75,.2,.55,.3,1.,.6,.4,.7,.35,.8,.2,.5,.15,.6]
    for i,s in enumerate([*SCREWS,*SW_SCREWS,*PU_SCREWS]):                                                                        # around the screws: a dark ring, rust that has crept outwards
        c0,r0=int((s[0]-X0)*PX),int((Y1-s[1])*PX); k=int(.75*PX); a,b0=slice(max(r0-k,0),r0+k),slice(max(c0-k,0),c0+k); X=(X0+(np.arange(W,dtype=F)[b0]+.5)/PX)[None]-F(s[0]); Y=(Y1-(np.arange(H,dtype=F)[a]+.5)/PX)[:,None]-F(s[1]); R=np.hypot(X,Y); R0=.291 if i<11 else .335 if i<13 else .286; an=np.arctan2(Y,X); j=np.random.default_rng(300+i); sh=R.shape; e=nz(400+i,.05,sh[1],sh[0],PX); f=nz(430+i,.16,sh[1],sh[0],PX)
        ring=np.exp(-np.clip(R-R0,0,None)/.016)*np.clip(.85+.35*f+.25*e,0,1.2); halo=np.exp(-np.clip(R-R0,0,None)/(.07+.05*np.cos(an-j.uniform(0,6.3))**2))*np.clip(.45+.5*f,0,1); col[a,b0]=mix(col[a,b0],rgb(142,92,44),K(np.clip(.55*rust[i]*halo,0,.6))); col[a,b0]=mix(col[a,b0],rgb(52,40,26),K(np.clip(.82*ring,0,.92))); ro[a,b0]+=.35*np.clip(ring,0,1)+.12*halo; hgt[a,b0]+=.0016*np.clip(ring,0,1)
    # dust and lint
    du=np.zeros((H,W),np.uint8); n=30000; x,y=rx(n),ry(n); c=np.clip(((x-X0)*PX).astype(int),0,W-1); l=np.clip(((Y1-y)*PX).astype(int),0,H-1); w=.26+.9*np.exp(-dH[l,c]/.16)+.35*np.exp(-dO[l,c]/.35)
    for s in [*SCREWS,*PU_SCREWS]: w+=.8*np.exp(-np.abs(np.hypot(x-s[0],y-s[1])-.31)/.05)
    k=(r.random(n)<w*.62); x,y=x[k],y[k]; n=len(x); specks(du,T,x,y,np.clip(r.lognormal(-5.35,.42,n),.0022,.013),r.beta(1.6,2.2,n)*.95+.05); n=1500; x,y=rx(n),ry(n); k=r.random(n)<.55; x[k]=(X0+(np.clip(((x-X0)*PX).astype(int),0,W-1))/PX)[k]; specks(du,T,x,y,r.uniform(.006,.0125,n)*r.uniform(.7,1.3,n),r.uniform(.35,.95,n)); n=300; arcs(du,T,rx(n),ry(n),r.uniform(0,np.pi,n),r.uniform(.06,.55,n),r.normal(0,5.,n),r.uniform(.3,.85,n)); du=f1(du); col=mix(col,rgb(206,201,188),K(.72*du))
    # sheen: wiped haze in arcs, greasy smudges, finger marks, polished by the hand
    wp=np.zeros((H,W),F); X=np.repeat((X0+(np.arange(W,dtype=F)+.5)/PX)[None],H,0); Y=np.repeat((Y1-(np.arange(H,dtype=F)+.5)/PX)[:,None],W,1)
    for i,(cx,cy) in enumerate([(2.,-24.),(27.,-3.),(9.,14.)]): R,A=cv2.cartToPolar(X-F(cx),Y-F(cy)); g=np.random.default_rng(500+i).standard_normal((1700,260)).astype(F); g=cv2.GaussianBlur(g,(0,0),1.1)*1.9; wp+=cv2.remap(g,A*F(40),R*F(1/.021),cv2.INTER_LINEAR,borderMode=cv2.BORDER_WRAP)*up(np.clip(.35+.6*n4(20+i,4.),0,1.2))
    del X,Y,R,A; sm=up(sst(.35,1.5,n4(30,1.7)+.55*n4(31,.55)))*np.clip(.8+.35*n1(13,.12)+.2*n1(14,.03),0,1.4); hand=up(np.clip(np.exp(-(((x4-3.6)/4.2)**2+((y4+8.2)/3.4)**2))+.8*np.exp(-(((x4-12.5)/3.2)**2+((y4+5.6)/1.6)**2))+.5*np.exp(-(((x4-9)/5)**2+((y4-4.6)/1.4)**2)),0,1))
    fp=np.zeros((H,W),F)
    for i,(x,y,a,z,v) in enumerate([(1.2,-7.9,.6,1.,1.),(2.2,-8.6,.9,.95,.8),(7.4,-10.7,-.5,1.05,.9),(9.2,-9.3,-.2,1.,.6),(12.2,-9.6,.4,1.1,.55),(16.3,-6.6,1.2,1.,.75),(17.2,-7.6,1.35,.95,.6),(5.6,5.0,-.7,1.,.7),(6.7,5.4,-.4,1.,.5),(-1.2,-11.6,.2,.95,.55),(14.4,-7.7,.1,1.,.45),(10.6,4.4,-1.1,.95,.5),(-.1,-6.3,.3,1.,.6),(20.6,-11.4,.5,.9,.6)]):
        k=int(1.15*PX); c0,r0=int((x-X0)*PX),int((Y1-y)*PX); g=np.mgrid[-k:k,-k:k].astype(F)/PX; U=(g[1]*math.cos(a)-g[0]*math.sin(a))/z; V=(g[1]*math.sin(a)+g[0]*math.cos(a))/z; n=nz(600+i,.40,2*k,2*k,PX); n2=nz(640+i,.10,2*k,2*k,PX); n3=nz(680+i,.018,2*k,2*k,PX); p=np.hypot(U*1.08,V*.72+.10)+.33*np.abs(V)*(V>0)*.6+.045*n+.006*n2
        rg=sst(-.35,.75,np.cos(p*2*np.pi/.047)+.35*n3); ms=sst(1.,.55,(U/.78)**2+(V/1.02)**2)*np.clip(.45+.50*n2+.42*n,0,1); a_,b_=slice(max(r0-k,0),min(r0+k,H)),slice(max(c0-k,0),min(c0+k,W)); q_=(rg*ms*v)[a_.start-(r0-k):a_.stop-(r0-k),b_.start-(c0-k):b_.stop-(c0-k)]; fp[a_,b_]=np.maximum(fp[a_,b_],q_)
    ro+=.235+up(.030*n4(40,2.6)+.018*n4(41,.8))+.012*n1(15,.10)+.010*n1(16,.022)+.006*wp+.10*sm+.070*fp-.055*hand+.10*fi+.17*pk+.20*dp+.08*dg; ro=mix(ro,.72,np.clip(.8*g0+.35*g1,0,1)); ro+=.10*ew+.14*eg+.14*film+.18*nick; hgt-=.0030*nick; ro=mix(ro,.93,np.clip(du*1.1,0,1))
    hgt+=.00010*n1(17,.055)+.00022*n1(18,.30)-.00034*fi-.00085*pk-.0020*dp-.0042*dg+.0012*np.clip(g0,0,1)*mott+.0026*du+.0006*ew*n1(19,.05)
    col*=K(1+.006*fp-.010*sm); save('top',col,hgt,PX,np.clip(ro,.17,.96),np.clip(up(ao),.25,1)); say('guard texture')

def paint_edge():                                                                                                     # the routed edge: off-white and black ply, wall of the openings
    W,H=EW,EH; px=W/ECM; T=lambda a:np.concatenate([a,a[:,:64]],1); v=1-(np.arange(H,dtype=F)+.5)/H; tb=((v-.04)/.42)[:,None]; tw=((v-.54)/.42*.216)[:,None]; bev=(v<.5)[:,None]; r=np.random.default_rng(31)
    def nt(k,su,sv): g=np.random.default_rng(800+k).standard_normal((int(H/sv)+5,int(W/su))).astype(F); g=np.concatenate([g,g[:,:4]],1); M=np.array([[g.shape[1]*0+(g.shape[1]-4)/W,0,1],[0,1/sv,1]],F); return cv2.warpAffine(g,M,(W,H),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT)*F(1.25)     # tiles in u
    wob=.010*nt(1,60,200)+.004*nt(2,9,200); t=np.where(bev,tb,0); z=np.where(bev,0,tw); blk=np.where(bev,sst(-.012,.012,t-T_WB+wob),sst(-.003,.003,z-PLY[0]+wob*.2)*sst(.003,-.003,z-PLY[1]+wob*.2)); mint=np.where(bev,0,sst(-.003,.003,z-PLY[1]+wob*.2)); K=lambda a:np.asarray(a,F)[...,None]
    c=mix(rgb(243,238,218),rgb(224,210,174),K(np.clip(.28+.22*nt(3,90,40)+.12*nt(4,14,9),0,1))); c=mix(c,rgb(200,206,160),K(mint)); c=mix(c,rgb(20,19,20)*(1+.2*K(nt(5,7,5))),K(blk)); low=np.where(bev,sst(.34,.0,t),sst(.17,.0,z)); c=mix(c,rgb(70,56,38),K(np.clip(low*np.where(bev,.55,1.)*(.50+.35*nt(6,22,30)),0,.9))); c=np.where(bev[...,None],c,c*K(mix(.02,1.,sst(.0,.20,z)**1.5)))
    chat=nt(7,3.1,400)+.6*nt(8,7,400); smear=np.clip(.5*nt(9,5,60)-.35,0,1); c=mix(c,rgb(150,142,120),K(blk*.12*smear)); du=np.clip(nt(10,1.6,1.6)-2.9,0,1); c=mix(c,rgb(196,190,176),K(.7*du)); c*=K(1+.018*chat)
    ao=np.where(bev,mix(1.,.62,sst(.30,0,t)),mix(.12,.75,sst(0,.2,z))); ro=np.clip(.40+.04*chat+.05*nt(11,30,20)-.06*blk+.25*low+.3*du,.2,.95); save('edge',np.broadcast_to(c,(H,W,3)),(.00022*chat+.0006*du-.0008*np.exp(-((t-T_WB)/.02)**2)*bev).astype(F),px,ro.astype(F),ao*np.ones((H,W),F))

def paint_screws():
    S=512/.60; col=np.zeros((1024,1024,3),F); ro=np.zeros((1024,1024),F); me=ro.copy(); hg=ro.copy(); ao=ro.copy(); K=lambda a:np.asarray(a,F)[...,None]
    for k in range(4):
        r=np.random.default_rng(60+k); w=512; T=(-.3,.3,S); g=(np.mgrid[0:w,0:w].astype(F)+.5)/S-.3; X,Y=g[1],-g[0]; R=np.hypot(X,Y); an=np.arctan2(Y,X); n=lambda j,c:nz(1000+k*40+j,c,w,w,S)
        ax,ay=np.abs(X),np.abs(Y); lo,sh=np.maximum(ax,ay),np.minimum(ax,ay); wd=.045-.03*np.clip(lo/.158,0,1)**3; cr=sst(.007,-.004,np.maximum(sh-.040,lo-.150)); edge=np.exp(-(np.maximum(sh-.045,lo-.158)/.010)**2)
        tar=np.clip([.50,.75,.35,.62][k]+.34*n(0,.11)+.20*n(1,.035)+.10*n(2,.010),0,1); c=mix(rgb(168,152,130),rgb(106,89,68),K(tar)); c=mix(c,rgb(198,185,163),K(.45*np.exp(-(R/.20)**2)*np.clip(.5+.4*n(3,.05),0,1)+.35*edge*np.clip(.6+.4*n(4,.03),0,1)))
        ru=sst(1.55,2.5,n(5,.06)+.7*n(6,.018)+.35*n(18,.007)+[.7,1.15,.3,.9][k]*(np.exp(-((R-.262)/.022)**2)+.6*edge)); gr=np.clip(sst(.236,.270,R)*(.72+.35*n(7,.05)),0,1); sc=np.zeros((w,w),np.uint8); m=90; arcs(sc,T,r.uniform(-.27,.27,m),r.uniform(-.27,.27,m),r.uniform(0,np.pi,m),r.uniform(.03,.35,m),r.normal(0,2,m),r.uniform(.15,.8,m)); m=16; b=r.integers(0,4,m)*np.pi/2+r.normal(0,.25,m); arcs(sc,T,.17*np.cos(b),.17*np.sin(b),b+r.normal(np.pi/2,.4,m),r.uniform(.04,.12,m),r.normal(0,4,m),r.uniform(.5,1,m),w=2); sc=f1(sc)
        c=mix(c,rgb(190,178,158),K(.30*sc)); c=mix(c,rgb(96,62,36)*(1+.25*K(n(8,.010))),K(.80*ru)); c=mix(c,rgb(46,36,25),K(.88*gr)); fill=np.clip(cr*(.86+.22*n(9,.03)),0,1); c=mix(c,rgb(30,24,18)*(1+.35*K(n(10,.012))),K(fill)); du=np.clip(n(11,.007)-2.1,0,1)*(.35+.65*np.maximum(cr,gr)); c=mix(c,rgb(170,160,140),K(.8*du))
        i=(slice(512*(1-k//2),512*(2-k//2)),slice(512*(k%2),512*(k%2+1))); col[i]=c; ro[i]=np.clip(.27+.17*tar+.03*n(12,.02)+.12*sc+.45*ru+.40*gr+.55*fill+.4*du,.14,.96); me[i]=np.clip(1-.95*ru-.85*gr-.88*fill-du,0,1); ao[i]=np.clip(1-.72*cr-.25*gr,0,1); hg[i]=.00005*n(13,.020)+.00012*n(19,.09)-.0005*sc-.0008*np.clip(n(14,.010)+.6*n(20,.08)-2.4,0,1)+.0007*ru*n(15,.010)+.0008*gr*n(16,.02)+.0008*fill*n(17,.02)
    save('screw',col,hg,S,ro,ao,me)

GLYPH={'T':(.62,[[(0,1),(1,1)],[(.5,1),(.5,0)]]),'O':(.72,None),'N':(.66,[[(0,0),(0,1),(1,0),(1,1)]]),'E':(.56,[[(1,1),(0,1),(0,0),(1,0)],[(0,.52),(.86,.52)]]),'V':(.70,[[(0,1),(.5,0),(1,1)]]),'L':(.52,[[(0,1),(0,0),(1,0)]]),'U':(.66,None),'M':(.80,[[(0,0),(0,1),(.5,.32),(1,1),(1,0)]])}
def engraved(word,h,sw,gap,q=4):                                                                                      # single-stroke letters as an engraver cuts them -> mask; reads from the bass to the treble side, top towards the neck
    W=int(1.8*KS)*q; m=np.zeros((W,W),np.uint8); L=sum(GLYPH[c][0] for c in word)*h+gap*h*(len(word)-1); x=-L/2
    for c in word:
        w,st=GLYPH[c]; t=np.linspace(0,2*np.pi,49)
        if c=='O': st=[[(.5+.5*np.sign(math.cos(a))*abs(math.cos(a))**.85,.5+.5*np.sign(math.sin(a))*abs(math.sin(a))**.85) for a in t]]
        if c=='U': st=[[(0,1),(0,.36)]+[(.5-.5*math.cos(a),.36-.36*math.sin(a)) for a in np.linspace(0,np.pi,17)]+[(1,1)]]
        for l in st: p=np.array(l); u=x+p[:,0]*w*h; v=(p[:,1]-.5)*h; cv2.polylines(m,[np.round(np.c_[W/2+v*KS*q,W/2+u*KS*q]*16).astype(np.int32)],False,255,max(1,int(round(sw*KS*q))),cv2.LINE_AA,4)      # top of the letters = +x = right in the atlas, reading direction = down
        x+=(w+gap)*h
    return cv2.resize(m,(W//q,W//q),interpolation=cv2.INTER_AREA).astype(F)/255
def paint_knob():
    w=1024; S=KS; K=lambda a:np.asarray(a,F)[...,None]; g=np.mgrid[0:w,0:w].astype(F)+.5; vol=(g[1]>606)&(g[0]<398); X=np.where(vol,g[1]-KV[0],g[1]-KC)/S; Y=-np.where(vol,g[0]-KV[1],g[0]-KC)/S; R=np.hypot(X,Y); n=lambda j,c:nz(1300+j,c,w,w,S); T=(-KC/S,KC/S,S); r=np.random.default_rng(90)
    ye=np.clip(.36+.20*n(0,.9)+.10*n(1,.25)+.18*sst(.95,1.25,R),0,1); c=mix(rgb(250,232,192),rgb(238,210,156),K(ye)); c=mix(c,rgb(246,236,214),K(.50*vol)); c*=K(1+.010*n(2,.05)+.008*n(3,.012))
    from PIL import Image, ImageDraw, ImageFont
    ink=np.zeros((w,w),F); fnt=ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',200)
    for i in range(10):                                                                                                # numerals, tops towards the middle, rising anti-clockwise, 5 beside the top of the word
        a=rad(-154+33.5*i); im=Image.new('L',(400,300),0); d=ImageDraw.Draw(im); t=str(i+1); b=d.textbbox((0,0),t,font=fnt); d.text((200-(b[0]+b[2])/2,150-(b[1]+b[3])/2),t,fill=255,font=fnt); s=.178*S/(b[3]-b[1]); px,py=KC+1.082*S*math.cos(a),KC-1.082*S*math.sin(a); upx,upy=-math.cos(a),math.sin(a); rx_,ry_=-upy,upx; M=np.array([[rx_*s*.95,-upx*s,px-(rx_*s*.95*200-upx*s*150)],[ry_*s*.95,-upy*s,py-(ry_*s*.95*200-upy*s*150)]],F); ink=np.maximum(ink,cv2.warpAffine(cv2.GaussianBlur(np.array(im),(0,0),2.2),M,(w,w),flags=cv2.INTER_LINEAR).astype(F)/255)
    word=np.zeros((w,w),F)
    for t,h,sw,gp,(x0,y0) in (('TONE',.272,.046,.30,(KC,KC)),('VOLUME',.262,.042,.25,KV)): m=engraved(t,h,sw,gp); k=m.shape[0]//2; x0,y0=int(round(x0)),int(round(y0)); word[y0-k:y0-k+m.shape[0],x0-k:x0-k+m.shape[1]]=np.maximum(word[y0-k:y0-k+m.shape[0],x0-k:x0-k+m.shape[1]],m)
    ink=np.maximum(ink,word); worn=np.clip(1.12+.13*n(4,.06)+.10*n(5,.018)-.10*sst(1.2,2.4,n(6,.35)),.45,1); halo=np.clip(cv2.GaussianBlur(ink,(0,0),2.2)*1.3-ink,0,1)
    sc=np.zeros((w,w),np.uint8); m=420; arcs(sc,T,r.uniform(-1.4,3.3,m),r.uniform(-1.4,1.4,m),r.uniform(0,np.pi,m),np.clip(r.lognormal(-1.3,.7,m),.03,1.2),r.normal(0,1.2,m),r.beta(1.5,3,m)*.8); m=60; b=r.uniform(0,6.28,m); arcs(sc,T,1.05*np.cos(b),1.05*np.sin(b),b+np.pi/2,r.uniform(.05,.6,m),np.full(m,1/1.05),r.uniform(.2,.7,m)); sc=f1(sc)
    gc=np.exp(-np.abs(R-.950)/.024)*np.clip(.70+.35*n(7,.12)+.2*n(8,.03),0,1.2)*(R>.89); gr=np.clip(.42*gc,0,1); rimw=np.exp(-((R-1.262)/.014)**2)*np.clip(.4+.6*n(9,.2),0,1); topw=np.exp(-((R-.80)/.03)**2)*np.clip(.3+.4*n(10,.2),0,1); sm=sst(.4,1.6,n(11,.45)+.4*n(12,.12)); low=sst(1.30,1.39,R)
    c=mix(c,rgb(252,246,230),K(np.clip(.16*sc+.30*rimw+.25*topw,0,1))); c=mix(c,rgb(176,146,98),K(.35*halo)); c=mix(c,rgb(54,42,29),K(ink*worn*.95)); c=mix(c,rgb(112,86,50),K(np.clip(gr*1.35+.55*low,0,.92))); du=np.zeros((w,w),np.uint8); m=700; b=r.uniform(0,6.28,m); q=np.sqrt(r.uniform(0,1.6,m)); q[:300]=.96+np.abs(r.normal(0,.06,300)); specks(du,T,q*np.cos(b),q*np.sin(b),r.uniform(.003,.008,m),r.uniform(.15,.7,m)); du=f1(du); c=mix(c,rgb(210,204,190),K(.5*du))
    ro=.30+.03*n(13,.3)+.015*n(14,.03)+.10*sc+.08*sm+.3*np.clip(gr,0,1)+.10*rimw+.25*ink+.4*du; hg=.00012*n(15,.05)+.0003*n(16,.3)-.0040*cv2.GaussianBlur(word,(0,0),.8)-.0010*(ink-word)-.0006*sc+.0010*gr*n(17,.03)+.0015*du; ao=1-.42*np.exp(-np.abs(R-.950)/.10)*(R>.89)-.35*low-.35*word; me=0*ro
    # strip 1: fluted wall, one dark line per groove; strip 2: switch tip
    y0,y1=812,920; h=y1-y0; t=(1-(np.arange(h,dtype=F)+.5-4)/100)[:,None]; u=(np.arange(w,dtype=F)+.5)/w; f=np.abs((u*NRIB+.5)%1-.5)[None]; nn=lambda j,cu,cv_:ring_noise(1500+j,int(w/cu)+2,int(h/cv_)+2,w,h)
    v=sst(.29,.06,f)*np.clip(.80+.18*nn(0,17,40)+.15*nn(1,5,14),0,1.1)*(.70+.35*sst(.9,.1,t)); cr_=sst(.16,.05,np.abs(f-.5)+.02*nn(2,6,10)); q=mix(rgb(249,231,190),rgb(234,206,150),K(np.clip(.5+.25*nn(3,60,40)+.3*sst(.4,0,t),0,1))); q=mix(q,rgb(247,240,222),K(.28*cr_)); q=mix(q,rgb(112,86,50),K(np.clip(v*.86,0,.93))); q=mix(q,rgb(76,56,34),K(sst(.16,.02,t)*.45*np.ones((1,w),F))); c[y0:y1]=q; ro[y0:y1]=.36+.30*np.clip(v,0,1)+.04*nn(4,9,9)-.05*cr_; hg[y0:y1]=.0004*v*nn(5,3,5)+.0001*nn(6,4,4); ao[y0:y1]=1-.45*sst(.35,.0,f)-.3*sst(.25,0,t)
    y0,y1=920,1024; h=y1-y0; t=(1-(np.arange(h,dtype=F)+.5-4)/96)[:,None]; sc=np.zeros((h,w),np.uint8); m=130; arcs(sc,(0.,h/180.,180.),r.uniform(0,5.7,m),r.uniform(0,.6,m),r.normal(0,.5,m),r.uniform(.05,.5,m),r.normal(0,1,m),r.uniform(.15,.8,m)); sc=f1(sc); seam=np.exp(-((np.abs(u-.25)[None]-0)/.0022)**2)+np.exp(-((u-.75)[None]/.0022)**2)
    fd=sst(.93,.62,t); nn0=nn; nn=lambda *k_:nn0(*k_)*fd; sc=sc*sst(.96,.75,t); ye=np.clip(.42+.28*nn(10,120,40)+.15*nn(11,30,16)+.45*sst(.35,0,t),0,1); q=mix(rgb(253,241,212),rgb(242,220,176),K(ye)); q=mix(q,rgb(250,244,230),K(.25*sc)); q=mix(q,rgb(96,72,42),K(np.clip(sst(.13,.0,t)*(.40+.2*nn0(12,70,30))+.10*seam,0,.9))); c[y0:y1]=q; ro[y0:y1]=.28+.028*nn(13,60,30)+.015*nn(14,6,6)+.13*sc+.25*sst(.2,0,t); hg[y0:y1]=.0002*nn(15,20,12)+.0005*seam-.0006*sc; ao[y0:y1]=1-.35*sst(.25,0,t)
    save('knob',c,hg,S,np.clip(ro,.17,.95),np.clip(ao,.2,1))

def ring_noise(k,c,r_,w,h): g=np.random.default_rng(k).standard_normal((r_,c)).astype(F); g=np.concatenate([g[:,-3:],g,g[:,:3]],1); m=int(round(w*3/c)); return cv2.resize(g,(w+2*m,h),interpolation=cv2.INTER_CUBIC)[:,m:m+w]*F(1.25)      # tiles in u
def worn_metal(w,h,S,seed,c0,c1,tarn,pits=1.,scr=300,Lm=.5,ang=None):                                                   # plated metal that has been handled for decades
    n=lambda j,c:nz(seed*100+j,c,w,h,S); r=np.random.default_rng(seed); K=lambda a:np.asarray(a,F)[...,None]; ta=np.clip(tarn+.26*n(0,.9)+.18*n(1,.25)+.08*n(2,.06),0,1); c=mix(c0,c1,K(ta)); sc=np.zeros((h,w),np.uint8); m=scr; arcs(sc,(0.,h/S,S),r.uniform(0,w/S,m),r.uniform(0,h/S,m),r.uniform(0,np.pi,m) if ang is None else r.normal(ang,.30,m),np.clip(r.lognormal(np.log(Lm),.7,m),.05,4),r.normal(0,.3,m),r.beta(1.3,3.5,m)); sc=f1(sc)
    pt=np.clip(n(3,.019)+.6*n(4,.10)+.9*n(11,.8)-4.45,0,1)*pits; c=mix(c,rgb(44,34,24),K(np.clip(pt*1.8,0,.92))); c=mix(c,rgb(236,236,234),K(.18*sc)); ro=.135+.07*ta+.014*n(5,.35)+.004*n(6,.03)+.11*sc+.5*np.clip(pt*1.6,0,1); hz=sst(.3,1.9,n(7,1.1)+.4*n(8,.25)); ro=ro+.055*hz; return c,ro,1-.9*np.clip(pt*1.6,0,1),-.0006*sc-.0020*np.clip(pt*2,0,1)+.000025*n(9,.04)+.00030*n(10,.6),n,r
def paint_strap():                                                                                                     # u = round the button, v = along its profile (flange, neck, head, face)
    w,h,S=1024,512,230.; c,ro,me,hg,n,r=worn_metal(w,h,S,21,rgb(206,200,186),rgb(166,148,116),.42); v=1-(np.arange(h,dtype=F)+.5)[:,None]/h; K=lambda a:np.asarray(a,F)[...,None]; g=np.clip((np.exp(-np.abs(v-.17)/.035)+.9*sst(.045,.0,v)+.5*np.exp(-np.abs(v-.93)/.02))*(.7+.35*n(20,.2)),0,1); br=np.clip(np.exp(-np.abs(v-.52)/.022)*(.55+.6*n(21,.35)),0,1)
    c=mix(c,rgb(196,156,84),K(.75*br)); c=mix(c,rgb(56,44,30),K(.85*g)); ln=np.random.default_rng(3).standard_normal((h,1)).astype(F); save('strap',c,hg+.00025*cv2.GaussianBlur(ln,(1,0),0,sigmaY=1.)*np.ones((1,w),F),S,np.clip(ro+.06*br+.45*g,.12,.95),np.clip(1-.5*np.exp(-np.abs(v-.22)/.08)-.2*g,.2,1)*np.ones((h,w),F),np.clip(me-.85*g,0,1))
def paint_jack(dish):
    w=1024; S=JPX; c,ro,me,hg,n,r=worn_metal(w,w,S,33,rgb(228,229,231),rgb(204,203,200),.24,pits=.0,scr=620,Lm=.7); K=lambda a:np.asarray(a,F)[...,None]; g=np.mgrid[0:w,0:w].astype(F)+.5; u=(g[1]-8)/JPX-.55; v=1.72-(g[0]-4)/JPX; pla=(g[0]<424); m=np.zeros((w,w),np.uint8); half=np.array(JOUT); P=np.r_[half,(half*[1,-1])[1:-1][::-1]]; cv2.fillPoly(m,[np.round(np.c_[(P[:,0]+.55)*JPX+8,(1.72-P[:,1])*JPX+4]*16).astype(np.int32)],255,cv2.LINE_8,4); d=cv2.distanceTransform(m,cv2.DIST_L2,5)/JPX
    Dr=((cavF(np.dstack([u,v,np.full_like(u,JT)])[:430]))).astype(F); Dr=np.concatenate([Dr,np.full((w-430,w),9,F)]); ed=np.exp(-np.clip(d-.03,0,None)/.035)*np.clip(.35+.5*n(30,.5)+.25*n(31,.08),0,1)*pla; lip=np.exp(-np.abs(Dr-.06)/.05)*np.clip(.3+.5*n(32,.4),0,1)*pla
    c=mix(c,rgb(188,152,92),K(.18*ed+.08*lip))                                                                          # brass shines through at the rubbed edges
    gs=np.zeros((w,w),F)
    for c0 in ((0,0),(JL,0)): R=np.hypot(u-c0[0],v-c0[1]); gs=np.maximum(gs,np.exp(-np.clip(R-.29,0,None)/.022)*np.clip(.75+.4*n(33,.08),0,1)*pla)
    c=mix(c,rgb(48,38,26),K(.85*gs)); ro+=.17+.05*ed+.4*gs; me-=.8*gs; ao=np.ones((w,w),F)*(1-.3*gs)
    # the unrolled dish: visibility of the sky, plug scrapes along the pipe, old dirt in the crease
    yy,xx=np.mgrid[440:w,0:w].astype(F)+.5; dx=(xx-JD0[0])/JDX; dy=(JD0[1]-yy)/JDX; rr=np.hypot(dx,dy); ph=np.arctan2(dy,dx)%(2*np.pi); K_=len(dish['ph'])-1; ki=np.interp(ph.ravel(),dish['ph'],np.arange(K_+1)); J=dish['rr'].shape[0]; G=np.linspace(0,dish['rr'].max(),256); Vt=np.array([np.interp(G,dish['rr'][::-1,k],dish['vis'][::-1,k]) for k in range(K_+1)]).astype(F); At=np.array([[np.interp(G,dish['rr'][::-1,k],dish['A'][::-1,k,i]) for i in range(3)] for k in range(K_+1)]).astype(F); mx=(rr/G[1]).ravel().reshape(rr.shape).astype(F); my=ki.reshape(rr.shape).astype(F); sm=lambda A:cv2.remap(A,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    vis=cv2.GaussianBlur(sm(Vt),(0,0),2.); pu,pv,pz=(sm(At[:,i].copy()) for i in range(3)); wd=np.dstack([pu,pv,pz])-JC; fw=-(wd@ax_); rad_=np.sqrt(pv**2+np.minimum(wd@up_,0)**2)-JR; crease=np.exp(-(np.hypot(np.minimum(fw+.10,0),np.minimum(rad_+.10,0)))/.10)*(fw>-.6); deep=sst(0.,-1.6,pz); a=np.arctan2(pv,-(wd@up_)); s=(4.56-pu)/math.cos(JA)
    st=cv2.remap(np.random.default_rng(71).standard_normal((900,40)).astype(F),(s*5).astype(F)%39,((a+1.6)*250).astype(F),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)*(fw<-.12)*np.exp(-(a/.75)**2); i=slice(440,w); scr=np.clip(st-.7,0,1); f=n(35,.35)[i]; f2=n(36,.06)[i]
    q=c[i]*K(.94+.06*sst(.1,.8,vis)); q=mix(q,rgb(236,236,234),K(.35*scr)); dirt=np.clip(crease**1.8*np.clip(.50+.28*f,.1,1)+.05*deep*np.clip(.5+.5*f,0,1),0,1); q=mix(q,rgb(84,70,54),K(.62*dirt)); c[i]=q; ro[i]=np.clip(ro[i]+.02+.07*scr+.05*deep+.38*dirt,.1,.9); me[i]=np.clip(me[i]-.72*dirt,0,1); hg[i]+=-.0007*scr+.00008*dirt*f2; ao[i]=np.clip(.30+.75*vis**.7,.05,1)
    save('jack',c,hg,S,np.clip(ro,.10,.95),ao,np.clip(me,0,1))
def paint_felt():
    w=512; S=w/1.02; r=np.random.default_rng(8); hg=np.zeros((w,w),F)
    for k in range(7): l=np.zeros((w,w),np.uint8); m=2600; arcs(l,(0.,w/S,S),r.uniform(0,1.02,m),r.uniform(0,1.02,m),r.uniform(0,np.pi,m),r.uniform(.04,.20,m),r.normal(0,11,m),r.uniform(.2,1,m),m=8); hg=hg*.62+f1(cv2.GaussianBlur(l,(0,0),.9))*(.30+.05*k)
    n=lambda j,c:nz(1700+j,c,w,w,S); K=lambda a:np.asarray(a,F)[...,None]; b=cv2.GaussianBlur(hg,(0,0),6); c=rgb(92,82,70)*K(.62+.38*hg+.30*b+.09*n(0,.25)+.05*n(2,.03)); c=mix(c,rgb(120,104,80),K(np.clip(.25*sst(.2,1.4,n(1,.25)),0,1))); save('felt',c,cv2.GaussianBlur(hg,(0,0),.6)*.0042+n(3,.12)*.0016,S,np.full((w,w),.95,F),np.clip(.45+.65*hg,0,1))

# ================================================================================================ MAIN
if __name__=='__main__':
    os.makedirs(ROOT+'/assets/tex',exist_ok=True); reset(); gd=guard_mesh(); jk,dish=jack(); say('geometry')
    if '--geo' not in sys.argv: paint_top(); paint_edge(); paint_screws(); paint_knob(); paint_strap(); paint_jack(dish); paint_felt(); say('all textures')
    tx=lambda n,**k:mat('mat_'+k.pop('name',n),map=TEX+n+'_col.jpg',normal=TEX+n+'_nrm.png',orm=TEX+n+'_orm.png',**k)
    M=dict(top=tx('top',name='guard_mint'),edge=tx('edge',name='guard_ply'),screw=tx('screw',name='screw_nickel'),knob=tx('knob',name='knob_cream'),tip=tx('knob',name='switch_tip_cream'),strap=tx('strap',name='strap_nickel'),jack=tx('jack',name='jack_chrome'),felt=tx('felt',name='strap_felt'),dark=mat('mat_cavity',(.0035,.0028,.0022),1.,1.),steel=mat('mat_switch_steel',(.42,.41,.40),.38,1.),nut=tx('strap',name='jack_nut'))
    for k_,ior in (('top',1.65),('knob',1.6),('tip',1.6)): M[k_].node_tree.nodes['Principled BSDF'].inputs['IOR'].default_value=ior      # glossy celluloid look: a little more sheen than plain acrylic
    O=[gd.build('pickguard',[M['top'],M['edge']]),cavity_mesh().build('guard_cavities',[M['dark']]),screws(SCREWS,.2255,.272,4).build('guard_screws',[M['screw']]),screws(SW_SCREWS,.224,.312,9,1.,.004).build('switch_screws',[M['screw']])]
    for i,(c,a) in enumerate(zip(KNOBS,(6.,3.,.5))): o=knob(i==0).build(f'knob_{i+1}',[M['knob']],(*c,T_G+.022)) if i<2 else link(bpy.data.objects.new(f'knob_{i+1}',O[-1].data)); o.location=(*map(float,c),T_G+.022); o.rotation_euler=(rad([.5,-.4,.3][i]),rad([.3,.5,-.5][i]),rad(a)); O.append(o)
    sa=math.atan2(SLOT_D[1],SLOT_D[0])
    for n,g,m,z in (('switch_blade',blade(),'steel',T_G),('switch_tip',tip(),'tip',T_G+.20)): o=g.build(n,[M[m]],(*SLOT_C,z)); o.rotation_euler=(0,rad(2.4),sa); O.append(o)
    ja=math.atan2(JU[1],JU[0]); jf=np.array(Matrix.Rotation(ja,3,'Z')); at=lambda u,v,z:jf@np.array([u,v,z])+np.array([*JS2,0]); fr=lambda g,n,ms:g.build(n,ms)
    G=Geo().put(jk,jf,at(0,0,0)); O.append(G.build('jack_plate',[M['jack']])); sk=frame(ax_,(0,1.,0)); G=Geo().put(socket(),jf@sk,at(*JC)); O.append(G.build('jack_socket',[M['nut'],M['dark']])); O.append(screws([at(0,0,0)[:2],at(JL,0,0)[:2]],JT-.007,.272,23,1.2,.004).build('jack_screws',[M['screw']]))
    for i,(n,p,ax) in enumerate((('strap_button_end',(-13.83,-.14,-2.2),(-1,.016,.0)),('strap_button_horn',(31.311,10.241,-2.2),(.927,-.375,0)))): B=frame(ax,(0,0,1.)); O.append(Geo().put(strap(i),B,p).build(n,[M['strap']])); O.append(Geo().put(felt(i,(52.,1.4)[i]),B,p).build(n+'_felt',[M['felt']])); g=Geo().put(screw(i*2+1,.36,.10),B@np.array(Euler((.03,-.02,.5+i*.8)).to_matrix()),np.array(p)+B[:,2]*.906); O.append(g.build(n+'_screw',[M['screw']]))
    say('objects'); export('assets/guard.glb',O); say('done')
