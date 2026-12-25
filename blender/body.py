"""The solid double-cutaway body -> assets/body.glb.   bin/heavy python3 src/body.py
Outline: silhouette of the user's photo, strap buttons and neck cut away, fitted with one periodic spline that penalises jumps in curvature.
Surface: the outline swept with an eased 1.2 cm round-over that tapers towards the neck joint; inside it a dense Delaunay sheet; every normal is
analytic, so the highlights do not depend on the triangulation. Other scripts may import outline() / surface functions, or read out/body_outline.npz."""
import sys; sys.path.insert(0,'/home/claude/div/lib')
from bl import *
import cv2, time, scipy.sparse as sp, scipy.sparse.linalg as sl
from scipy.interpolate import CubicSpline
from scipy.spatial import cKDTree
T0=time.time(); say=lambda *a:print(f'{time.time()-T0:5.1f}s',*a,flush=True)
BACK=-4.4; RR=1.2; FLOOR=-1.6; POCKET_X=16.6
sst=lambda a,b,x:(lambda t:t*t*t*(t*(6*t-15)+10))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))       # C2 smooth step
hw=lambda x:2.10+(SCALE-np.asarray(x,float))*(2.83-2.10)/(SCALE-18.4)+.02                               # half width of the neck pocket: follows the neck, 0.02 gap (5.7 wide)

# ---------------------------------------------------------------- outline
def bspl(X,q):
    n=len(X); i=np.floor(q).astype(int); f=q-i; w=((1-f)**3/6,(3*f**3-6*f**2+4)/6,(-3*f**3+3*f**2+3*f+1)/6,f**3/6); return sum(c[:,None]*X[(i+o)%n] for o,c in zip((-1,0,1,2),w))
HEEL=np.array([(21.6,-2.28),(22.95,-1.45),(24.2,-.35),(25.05,.85),(25.38,1.95)])                          # guide points under the neck
def silhouette():
    from skimage import measure
    a=cv2.imread(ROOT+'/ref/guitar_x4.png',cv2.IMREAD_UNCHANGED)[...,3]; c=max(measure.find_contours(np.pad(a[:,:2400],((2,2),(2,0))).astype(np.float32),127.5),key=len)-2
    c=(c+.5)/4-.5; p=np.c_[px2x(c[:,1]),px2y(c[:,0])][::-1]; x,y=p.T                                       # counter-clockwise seen from the front: interior on the left
    k=x<33; k&=~((x<-13.60)&(y>-1.05)&(y<.95)); k&=~((x>31.33)&(y<11.15)&(y>9.3))&~((x>30.86)&(y>9.3)&(y<10.9)); k&=~((x>24.40)&(y<2.86)&(y>0))&~((x>20.42)&(y>-3.6)&(y<0)); k&=~((x>26)&(np.abs(y)<4))
    p=p[k]; i=np.argmax(np.hypot(*(np.roll(p,-1,0)-p).T)); return np.roll(p,-i-1,0)                          # starts at the bass side of the neck joint
def outline(N=1500):                                                                                        # -> dense arc-length table: s, P, L (s=0 in the middle of the heel)
    D=silhouette(); P=np.r_[HEEL,D]; w=np.r_[np.full(len(HEEL),25.),np.ones(len(D))]; s=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; L=s[-1]+np.hypot(*(P[0]-P[-1])); u=s/L*N
    tight=np.array([(30.95,9.75),(25.4,-10.8),(24.9,2.6),(20.6,-2.95)]); I=sp.identity(N,format='csr'); S=sp.csr_matrix((np.ones(N),(np.arange(N),(np.arange(N)+1)%N)),shape=(N,N)); d3=(S-I)@(S-I)@(S-I); Q=None
    for k in range(9):
        i=np.floor(u).astype(int); f=u-i; r=np.arange(len(P)); B=sum(sp.csr_matrix((c,(r,(i+o)%N)),shape=(len(P),N)) for o,c in ((-1,(1-f)**3/6),(0,(3*f**3-6*f**2+4)/6),(1,(-3*f**3+3*f**2+3*f+1)/6),(2,f**3/6)))
        lam=np.full(N,.25)
        if Q is not None:
            X0=Q[::12]
            for t,l in zip(tight,(.012,.02,.012,.012)): dd=np.hypot(*(X0-t).T); lam=np.minimum(lam,np.exp(np.log(l)+(np.log(.25)-np.log(l))*sst(.8,4.,dd)))
        A=(B.T@sp.diags(w)@B+(L/N)**-6*len(P)/N*(d3.T@sp.diags(lam)@d3)).tocsc(); lu=sl.splu(A); X=np.c_[lu.solve(B.T@(w*P[:,0])),lu.solve(B.T@(w*P[:,1]))]
        Q=bspl(X,np.arange(N*12)/12); seg=np.hypot(*(np.roll(Q,-1,0)-Q).T); cum=np.r_[0,np.cumsum(seg)]; L=cum[-1]; j=cKDTree(Q).query(P)[1]; u=cum[j]/L*N
        X=np.c_[tuple(np.interp((np.arange(N)/N*L),cum,np.r_[Q[:,a],Q[0,a]]) for a in (0,1))]                # (only used for the next start)
    e=cKDTree(Q).query(D)[0]; say(f'outline {L:.2f} cm, fit rms {np.sqrt((e**2).mean()):.4f} max {e.max():.3f} at {D[e.argmax()].round(2)}')
    m=np.argmin(np.hypot(*(Q-HEEL[2]).T)); Q=np.roll(Q,-m,0); Q=np.r_[Q,Q[:1]]; s=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; return s,Q,s[-1]
class Curve:                                                                                                 # periodic arc-length curve with exact tangents
    def __init__(o,s,P): o.L=s[-1]; o.f=CubicSpline(s,P,bc_type='periodic'); o.d=o.f.derivative(); o.dd=o.d.derivative()
    def p(o,s): return o.f(np.mod(s,o.L))
    def t(o,s): v=o.d(np.mod(s,o.L)); return v/np.linalg.norm(v,axis=-1,keepdims=True)
    def n(o,s): t=o.t(s); return np.stack([-t[...,1],t[...,0]],-1)                                         # inward normal
    def k(o,s): a=o.d(np.mod(s,o.L)); b=o.dd(np.mod(s,o.L)); return (a[...,0]*b[...,1]-a[...,1]*b[...,0])/np.linalg.norm(a,axis=-1)**3

# ---------------------------------------------------------------- surfaces
_h=lambda t,c=.62:(lambda t:t**3/(t*t+c*c)*(1+c*c))(np.clip(t,0,None))                                     # soft start, then a straight slope; 1 at t=1
def forearm(x,y): q=np.hypot((x-.9)/13.2,(y-24.2)/15.9); return 1.3*_h((1-q)/.452)                          # an elliptical cone shaves the bass-side lower bout
def belly(x,y): q=np.hypot((x-11.5)/14.5,(y-22.5)/16.5); return 1.5*_h((1-q)/.30)*(1-sst(15,24,x)*.35)      # carve on the back, bass side, at the waist
def sway(x,y):                                                                                              # hand-sanded top: a few hundredths of a millimetre over 7-22 cm, slopes below 0.4 degrees; mostly above z=0 so that plates sit without gaps
    return .007+sum(a*np.sin(2*np.pi/l*(x*math.cos(w)+y*math.sin(w))+p) for a,l,w,p in ((.0075,22,.35,.4),(.0045,14,1.31,2.1),(.0013,9.3,2.27,4.4),(.0005,6.8,-.61,1.2)))
def zf(x,y): return sway(x,y)-forearm(x,y)
def zb(x,y): return BACK+np.minimum(belly(x,y),1.7)
def grad(f,x,y,e=1e-3): return (f(x+e,y)-f(x-e,y))/(2*e),(f(x,y+e)-f(x,y-e))/(2*e)
def profile():                                                                                               # eased quarter round of radius 1: phi (normal elevation, deg) -> inset, drop
    s=np.linspace(0,1,4001); w=.22; k=np.minimum(sst(0,w,s),1-sst(1-w,1,s)); ph=np.r_[0,np.cumsum((k[1:]+k[:-1])/2)]; ph*=np.pi/2/ph[-1]; f=lambda g:np.r_[0,np.cumsum((g[1:]+g[:-1])/2)]
    d=f(np.sin(ph)); z=f(np.cos(ph)); z=z[-1]-z; m=d[-1]; return lambda deg:(np.interp(np.radians(deg),ph,d/m),np.interp(np.radians(deg),ph,z/m))
PROF=profile()
PHI=np.array([90,82,74,66,58,50,43,36,30,24,18,12,6,0.])                                                     # rows of the round-over; 30 deg = border between front and side material
def norm(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-12)

# ---------------------------------------------------------------- building blocks
class Part:                                                                                                  # one material: vertices, normals, uvs, triangles/quads
    def __init__(o): o.v,o.n,o.uv,o.uv2,o.f,o.c=[],[],[],[],[],0
    def add(o,v,n,uv,uv2=None): i=o.c; o.v.append(v); o.n.append(norm(n)); o.uv.append(uv); o.uv2.append(uv if uv2 is None else uv2); o.c+=len(v); return i+np.arange(len(v))
    def strip(o,I,wrap=False):                                                                               # I[column,row]: columns run counter-clockwise, rows from the front to the back
        J=np.roll(I,-1,0) if wrap else I[1:]; K=I if wrap else I[:-1]; o.f.append(np.stack([K[:,:-1],K[:,1:],J[:,1:],J[:,:-1]],-1).reshape(-1,4))
plan=lambda p:np.c_[(p[:,0]+15)/48,(p[:,1]+18)/36]
def sheet(ring,g,hole=None):                                                                                  # Delaunay sheet inside a closed ring: -> extra points, triangles (index < len(ring) = ring vertex)
    from matplotlib.path import Path
    from mathutils.geometry import delaunay_2d_cdt
    lo,hi=ring.min(0),ring.max(0); ny=int((hi[1]-lo[1])/(g*.866))+2; yy=lo[1]+np.arange(ny)*g*.866; xx=np.arange(lo[0],hi[0]+g,g); G=np.concatenate([np.c_[xx+(g/2 if j%2 else 0),np.full(len(xx),y)] for j,y in enumerate(yy)])
    def along(r): seg=np.roll(r,-1,0)-r; m=np.maximum(np.ceil(np.hypot(*seg.T)/.05).astype(int),1); return np.concatenate([r[i]+seg[i]*(np.arange(m[i])/m[i])[:,None] for i in range(len(r))])
    G=G[Path(ring).contains_points(G)]; G=G[cKDTree(along(ring)).query(G)[0]>g*.55]; n=len(ring); ed=[]
    if hole is not None: G=G[~Path(hole).contains_points(G)]; G=G[cKDTree(along(hole)).query(G)[0]>g*.5]; k=len(hole); ed=[(n+i,n+(i+1)%k) for i in range(k)]; G=np.r_[hole,G]      # the hole's vertices come first
    pts=np.r_[ring,G]; r=delaunay_2d_cdt([Vector(p) for p in pts],ed,[list(range(n))],1,1e-7,True); assert len(r[0])==len(pts),(len(r[0]),len(pts)); src=np.array([o[0] for o in r[3]]); t=src[np.array([list(f) for f in r[2]])]
    if hole is not None: t=t[~Path(hole).contains_points(pts[t].mean(1))]
    a=pts[t]; e1,e2=a[:,1]-a[:,0],a[:,2]-a[:,0]; ar=e1[:,0]*e2[:,1]-e1[:,1]*e2[:,0]; t[ar<0]=t[ar<0][:,::-1]; return G,t[np.abs(ar)>1e-12]
def jack_hole():                                                                                              # rout for the dish of the jack plate, 0.22 cm inside the plate's rim (plate traced from the photo), so the plate always hides its edge
    a,b=np.array([px2x(83.4),px2y(343.1)]),np.array([px2x(136.7),px2y(274.1)]); U=(b-a)/np.linalg.norm(b-a); V=np.array([-U[1],U[0]]); u=np.array([.36,.77,1.227,1.68,2.136,2.59,3.045,3.59,4.136,4.68,5.10]); v=np.array([.90,1.108,1.262,1.37,1.448,1.509,1.552,1.584,1.598,1.588,1.56])-.22
    q=np.r_[np.c_[u,-v],np.c_[u,v][::-1]]; return a+q[:,:1]*U+q[:,1:]*V                                        # counter-clockwise
class Atlas:                                                                                                 # unrolled rim, no tiling: two rows of half the outline each, UV channel 1 of the side material
    W,H,TOP,M=6144,768,.1,.4                                                                                  # px, px, z of the upper row edge, overlap at the row ends (cm)
    def __init__(o,L): o.L=L; o.px=o.W/(L/2+2*o.M)
    def uv(o,s,z,row): return np.c_[(s-row*o.L/2+o.M)*o.px/o.W,1-(row*o.H/2+(o.TOP-z)*o.px)/o.H]
def body(ds=.24,g=.52):
    s,P,L=outline(); AT=Atlas(L); C=Curve(s,P); np.savez(ROOT+'/out/body_outline.npz',s=s,P=P,L=L)
    # --- where the pocket walls leave through the rim: a tiny rounded tip at each side
    r=.05; al=.73/(SCALE-18.4); ca=1/math.hypot(1,al)
    q=np.linspace(1.,9.,8001); c=C.p(q)+r*C.n(q); f=(c[:,1]-hw(c[:,0]))*ca-r; sb=q[np.where((f[:-1]<0)&(f[1:]>=0))[0][0]+1]
    q=np.linspace(L-9.,L-1.,8001); c=C.p(q)+r*C.n(q); f=(-c[:,1]-hw(c[:,0]))*ca-r; st=q[np.where((f[:-1]>=0)&(f[1:]<0))[0][-1]]; say('pocket leaves the rim at',C.p(sb).round(2),C.p(st).round(2))
    ease=lambda x:PROF_E(np.clip(x,0,1)); toe=lambda q:np.minimum(q-sb,st-q)
    rf=lambda q:.04+(RR-.04)*ease(toe(q)/5.3); rb=lambda q:.55+(RR-.55)*ease((toe(q)+1.)/6.)
    def cap(R,q,share=.5): p=C.p(q); m=(zf(*p.T)-zb(*p.T)-.3)*share; return R/(1+(R/m)**10)**.1             # keep a flat band between both round-overs where the body is carved thin
    # --- closed outline of the front (runs around the pocket), as a dense table: position, inward normal, radius, side u
    def arc(c,r,a0,a1,n=25,sg=-1): a=np.linspace(a0,a1,n); d=np.c_[np.cos(a),np.sin(a)]; return c+r*d,sg*d
    S=np.linspace(sb,st,int((st-sb)/.02)+1); cb,ct=C.p(sb)+r*C.n(sb),C.p(st)+r*C.n(st); ab,at=np.arctan2(*-C.n(sb)[::-1]),np.arctan2(*-C.n(st)[::-1]); rc=.32
    nb,nt=np.array([al,1])*ca,np.array([al,-1])*ca                                                            # inward normals of the bass and treble walls
    A1=arc(ct,r,at,math.pi/2-al); A2=arc(cb,r,-math.pi/2+al,ab); h0=float(hw(POCKET_X+rc)); K1=arc(np.array([POCKET_X+rc,-h0+rc]),rc,-math.pi/2,-math.pi,25,1); K2=arc(np.array([POCKET_X+rc,h0-rc]),rc,math.pi,math.pi/2,25,1)
    wall=lambda a,b,n:(a+(b-a)*np.linspace(0,1,n+2)[1:-1,None])
    W1=wall(A1[0][-1],K1[0][0],100); W0=wall(K1[0][-1],K2[0][0],70); W2=wall(K2[0][-1],A2[0][0],150)
    Pd=np.r_[C.p(S),A1[0][1:],W1,K1[0],W0,K2[0],W2,A2[0][:-1]]; one=lambda a,v:np.tile(v,(len(a),1)); Nd=np.r_[C.n(S),A1[1][1:],one(W1,nt),K1[1],one(W0,(-1.,0)),K2[1],one(W2,nb),A2[1][:-1]]; nS=len(S)
    Rd=np.r_[cap(rf(S),S),np.full(len(Pd)-nS,.04)]; far=np.r_[0,np.cumsum(np.hypot(*np.diff(Pd,axis=0).T))]; Ud=np.r_[S,far[nS:]-far[nS-1]+st]/48
    # --- columns: denser where the outline turns
    def pick(q,dens): c=np.r_[0,np.cumsum((dens[1:]+dens[:-1])/2*np.diff(q))]; m=int(np.ceil(c[-1])); return np.unique(np.round(np.interp(np.linspace(0,c[-1],m+1),c,np.arange(len(q)))).astype(int))
    dens=lambda q:np.maximum(1/ds,np.minimum(np.sqrt(np.abs(C.k(q))/(8*.0016)),1/.13)); io=pick(S,cv2.GaussianBlur(dens(S)[None].astype(np.float32),(0,0),40)[0].astype(float)); a=nS
    iw=np.r_[a+2:a+24:3,a+24+9:a+124:10,a+124:a+149:4,a+149+7:a+219:10,a+219:a+244:4,a+244+7:a+394:10,a+394:len(Pd):3]; I=np.r_[io,iw]; no=len(io); nc=len(I)
    # --- front round-over: rows PHI; normals from the exact tangents of the swept surface
    d,z=PROF(PHI); X=Pd[:,None]+Nd[:,None]*(Rd[:,None]*d)[...,None]; Z=zf(X[...,0],X[...,1])-Rd[:,None]*z; V=np.dstack([X,Z]); Ts=np.roll(V,-1,0)-np.roll(V,1,0); gx,gy=grad(zf,X[...,0],X[...,1]); sp_,cp=np.sin(np.radians(PHI)),np.cos(np.radians(PHI))
    Tp=np.dstack([Nd[:,None]*sp_[None,:,None],cp+sp_*(gx*Nd[:,None,0]+gy*Nd[:,None,1])]); Nf=norm(np.cross(Ts,Tp)); Nf[:,PHI==90]=norm(np.dstack([-gx,-gy,np.ones_like(gx)]))[:,PHI==90]; w=np.arange(nS,len(Pd))
    Nf[w]=norm(np.dstack([-Nd[w,None]*cp[None,:,None],np.tile(sp_,(len(w),1))])); V,N=V[I],Nf[I]; b=int(np.where(PHI==30)[0][0])
    F,E,B=Part(),Part(),Part(); If=F.add(V[:,:b+1].reshape(-1,3),N[:,:b+1].reshape(-1,3),plan(V[:,:b+1].reshape(-1,3))).reshape(nc,-1); F.strip(If,True)
    JH=jack_hole(); G,t=sheet(V[:,0,:2],g,JH); gx,gy=grad(zf,*G.T); j=F.add(np.c_[G,zf(*G.T)],np.c_[-gx,-gy,np.ones(len(G))],plan(G)); F.f.append(np.r_[If[:,0],j][t]); say('front',nc,'columns',len(G),'inner points')
    # --- side of the outer rim: lower part of the front round-over, flat band, upper part of the back round-over
    def side_uv(v,u): return np.c_[np.broadcast_to(u[:,None],v.shape[:2]).ravel(),((v[...,2]-BACK)/-BACK).ravel()]
    def side(v,n,s,s2=None): u2=np.broadcast_to((s if s2 is None else s2)[:,None],v.shape[:2]).ravel(); E.strip(E.add(v.reshape(-1,3),n.reshape(-1,3),side_uv(v,s/48),AT.uv(u2,v[...,2].ravel(),int(u2.mean()>L/2))).reshape(len(s),-1))
    def back(q,share=.5):                                                                                    # back round-over for the outline positions q -> V,N (rows phi 0..90)
        ph=PHI[::-1]; d,z=PROF(ph); e=.01; Q=[]
        for k in (0,-e,e): p,n=C.p(q+k),C.n(q+k); R=cap(rb(q+k),q+k); X=p[:,None]+n[:,None]*(R[:,None]*d)[...,None]; Q.append(np.dstack([X,zb(X[...,0],X[...,1])+R[:,None]*z]))
        n=C.n(q); X=Q[0]; gx,gy=grad(zb,X[...,0],X[...,1]); s_,c_=np.sin(np.radians(ph)),np.cos(np.radians(ph)); Tp=np.dstack([n[:,None]*s_[None,:,None],-c_+s_*(gx*n[:,None,0]+gy*n[:,None,1])]); return X,norm(np.cross(Tp,Q[2]-Q[1]))
    q=S[io]; Vb,Nb=back(q); bb=len(PHI)-1-b; top,bot=V[:no,-1,2],Vb[:,0,2]; mid=np.stack([np.c_[Pd[io],top+(bot-top)*f] for f in (1/3,2/3)],1); Nm=np.repeat(N[:no,-1:],2,1)
    vs=np.concatenate([V[:no,b:],mid,Vb[:,:bb+1]],1); ns=np.concatenate([N[:no,b:],Nm,Nb[:,:bb+1]],1); m=int(np.argmin(np.abs(q-L/2))); side(vs[:m+1],ns[:m+1],q[:m+1]); side(vs[m:],ns[m:],q[m:])                # split at the tail for the two atlas rows
    # --- pocket walls (from the edge bevel down to the floor)
    iwl=np.r_[no-1:nc,0]; vw=V[iwl][:,b:]; low=vw[:,-1:].copy(); low[...,2]=FLOOR; vw=np.concatenate([vw,low],1); nw=np.concatenate([N[iwl][:,b:],N[iwl][:,-1:]],1); u=Ud[I[iwl]]*48; u[-1]=2*u[-2]-u[-3]; e=L-st-.3; side(vw,nw,u,st+.05+e-np.abs((u-u[0])%(2*e)-e))
    # --- heel under the neck: small edge at the pocket floor, side, back
    qa=np.linspace(st,L,int((L-st)/.13)+1); qb_=np.linspace(0,sb,int(sb/.13)+1); re=lambda q:.12*np.minimum(sst(0,1.,np.minimum(q-st if q[0]>L/2 else L-st+q,sb-q if q[0]<L/2 else sb+L-q)),1); ph=np.array([90,60,30,0.]); rim=[]; hb=[]
    for q in (qa,qb_):
        d,z=1-np.cos(np.radians(ph)),1-np.sin(np.radians(ph)); p,n,R=C.p(q),C.n(q),re(q); X=p[:,None]+n[:,None]*(R[:,None]*d)[...,None]; vt=np.dstack([X,FLOOR-R[:,None]*z]); nt_=np.dstack([-n[:,None]*np.cos(np.radians(ph))[None,:,None],np.tile(np.sin(np.radians(ph)),(len(q),1))])
        Vh,Nh=back(q); v=np.concatenate([vt,Vh[:,:bb+1]],1); nn=np.concatenate([nt_,Nh[:,:bb+1]],1); side(v,nn,q); rim.append(vt[:,0]); hb.append((Vh[:,bb:],Nh[:,bb:]))
    # --- pocket floor
    fr=np.r_[rim[0],rim[1][1:]]; wl=low[:,0]; poly=np.r_[fr[:,:2],wl[::-1][1:-1,:2]]; G,t=sheet(poly,.8); p=np.r_[poly,G]; j=F.add(np.c_[p,np.full(len(p),FLOOR)],np.tile((0,0,1.),(len(p),1)),plan(p)); F.f.append(j[t])
    # --- back: rows of the round-over, then the sheet
    vb=np.concatenate([Vb[:,bb:],hb[0][0][1:],hb[1][0][1:-1]]); nb_=np.concatenate([Nb[:,bb:],hb[0][1][1:],hb[1][1][1:-1]]); Ib=B.add(vb.reshape(-1,3),nb_.reshape(-1,3),plan(vb.reshape(-1,3))).reshape(len(vb),-1); B.strip(Ib,True)
    G,t=sheet(vb[:,-1,:2],.75); gx,gy=grad(zb,*G.T); j=B.add(np.c_[G,zb(*G.T)],np.c_[gx,gy,-np.ones(len(G))],plan(G)); B.f.append(np.r_[Ib[:,-1],j][t][:,::-1])
    # --- walls and bottom of the jack rout (dark, only there so that nothing shines through)
    k=len(JH); c=JH.mean(0); d=norm(c-JH); r=np.arange(k); wv=np.stack([np.c_[JH,np.zeros(k)],np.c_[JH,np.full(k,-2.4)]],1); i=B.add(wv.reshape(-1,3),np.repeat(np.c_[d,np.zeros(k)],2,0),plan(wv.reshape(-1,3))).reshape(k,2); B.strip(i[::-1],True); j=B.add(np.array([[*c,-2.4]]),np.array([[0,0,1.]]),plan(c[None])); f=B.add(wv[:,1],np.tile((0,0,1.),(k,1)),plan(JH)); B.f.append(np.c_[np.full(k,j[0]),f,np.roll(f,-1)])
    return dict(front=F,side=E,back=B),dict(C=C,L=L,AT=AT,sb=sb,st=st,rf=lambda q:cap(rf(q),q))
def _pe():
    s=np.linspace(0,1,2001); w=.24; k=np.minimum(sst(0,w,s),1-sst(1-w,1,s)); c=np.r_[0,np.cumsum((k[1:]+k[:-1])/2)]; return lambda x:np.interp(x,s,c/c[-1])
PROF_E=_pe()                                                                                                 # straight ramp with soft ends

# ---------------------------------------------------------------- Blender
def tris(p): return np.concatenate([f if f.shape[1]==3 else np.r_[f[:,[0,1,2]],f[:,[0,2,3]]] for f in p.f])
def make(name,parts,mats,two=True):                                                                                   # one object, one material per part, explicit normals
    v,n,uv,uv2,t,mi=[],[],[],[],[],[]; k=0
    for i,p in enumerate(parts): a=np.concatenate(p.v); v.append(a); n.append(np.concatenate(p.n)); uv.append(np.concatenate(p.uv)); uv2.append(np.concatenate(p.uv2)); f=tris(p)+k; t.append(f); mi.append(np.full(len(f),i)); k+=len(a)
    v,n,uv,uv2,t,mi=map(np.concatenate,(v,n,uv,uv2,t,mi)); d=v[t]; ar=np.linalg.norm(np.cross(d[:,1]-d[:,0],d[:,2]-d[:,0]),axis=1); t,mi=t[ar>1e-7],mi[ar>1e-7]
    me=bpy.data.meshes.new(name); me.vertices.add(len(v)); me.vertices.foreach_set('co',v.astype(np.float32).ravel()); me.loops.add(t.size); me.loops.foreach_set('vertex_index',t.astype(np.int32).ravel()); me.polygons.add(len(t)); me.polygons.foreach_set('loop_start',np.arange(0,t.size,3,dtype=np.int32)); me.polygons.foreach_set('material_index',mi.astype(np.int32))
    me.update(calc_edges=True)
    for nm,q in (('UVMap',uv),('UVRim',uv2))[:1+two]: me.uv_layers.new(name=nm).data.foreach_set('uv',q[t].astype(np.float32).ravel())
    me.polygons.foreach_set('use_smooth',np.ones(len(t),bool))
    for m in mats: me.materials.append(m)
    me.uv_layers.active_index=0; me.uv_layers[0].active_render=True; me.normals_split_custom_set_from_vertices(n.astype(np.float32)); me.update(); assert len(me.polygons)==len(t); return link(bpy.data.objects.new(name,me))
TEX=os.environ.get('BODY_TEX','assets/tex')                                                                  # folder of the painted finish maps (another folder for tests)
def tpath(part,k): q=f"{TEX}/body_{part}_{k}.{'jpg' if k=='color' else 'png'}"; return q if os.path.exists(ROOT+'/'+q) else None
def cloud(h,w,px,scales,seed):                                                                                # smooth noise, sum of (feature size cm, weight), unit deviation
    r=np.random.default_rng(seed); o=np.zeros((h,w),np.float32)
    for c,a in scales:
        q=max(c*px,1.); g=r.standard_normal((int(h/q)+4,int(w/q)+4)).astype(np.float32); M=np.float32([[q,0,-q*r.random()],[0,q,-q*r.random()]]); o+=a*cv2.warpAffine(g,M,(w,h),flags=cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)
    return o/o.std()
def rim_maps(q):
    """The wear at the front edge has to carry on around the rim. Unroll the rim (UV channel 1) and lay the tiling side finish down; wherever the front finish is worn to the wood at the 30 degree
    line, let that wear run on downwards: narrow chips close quickly, wide ones reach 1-2 cm and end in splintered lacquer. Bare wood comes from the largest clean patch of the front map, toned to
    match. Writes assets/tex/body_rim_*; returns their paths, or None while the painted maps are missing."""
    if not all(tpath(p,k) for p in ('front','side') for k in ('color','normal','orm')): return None
    AT,C,L=q['AT'],q['C'],q['L']; px=AT.px; h=AT.H//2; w=int(round((L+2*AT.M)*px)); s=(np.arange(w)+.5)/px-AT.M; z=AT.TOP-(np.arange(h)+.5)/px; f32=np.float32; G=lambda v,c:cv2.GaussianBlur(v,(0,0),c); mix=lambda a,b,k:a+(b-a)*k
    p,n,t=C.p(s),C.n(s),C.t(s); on=(s>q['sb'])&(s<q['st']); R=np.where(on,q['rf'](np.clip(s,q['sb'],q['st'])),.04); d30,z30=PROF(30.); p=p+n*(R*d30)[:,None]; ze=zf(*p.T)-R*z30; H=np.maximum(1.05*(ze[None]-z[:,None]),0).astype(f32)
    rd=lambda part,k,flag=1:cv2.imread(ROOT+'/'+tpath(part,k),flag); bf=255-rd('front','coat',0) if tpath('front','coat') else np.clip((rd('front','orm')[...,1].astype(np.int16)-115)*7,0,255).astype(np.uint8)   # 255 = bare wood
    look=lambda i,X,Y:cv2.remap(i,((X+15)/48*i.shape[1]-.5).astype(f32),((18-Y)/36*i.shape[0]-.5).astype(f32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).astype(f32)/255
    X,Y=(p[:,0]+n[:,0]*H).astype(f32),(p[:,1]+n[:,1]*H).astype(f32); bare=np.clip(look(bf,X,Y)*2.2-.6,0,1); wide=cv2.dilate(bare,np.ones((9,9),np.uint8)); core=cv2.erode(bare,np.ones((7,7),np.uint8)); del bare
    wA=np.exp(-(H/.14)**2)*G(core,1.2); lA=np.exp(-(H/.22)**2)*np.clip(1-1.6*G(wide,1.2),0,1); del wide,core                                          # the front map folded over the border: only for the first millimetres
    # clean wood: the barest rectangle of the front map, walked back and forth along the rim
    ii=cv2.integral(cv2.resize(bf,(480,360),interpolation=cv2.INTER_AREA)); best=None
    for ww,hh in ((130,42),(110,40),(90,36),(70,32),(50,28),(36,20)):
        m=(ii[hh:,ww:]-ii[:-hh,ww:]-ii[hh:,:-ww]+ii[:-hh,:-ww])/(ww*hh*255.); j=np.unravel_index(np.argmax(m),m.shape)
        if best is None or m[j]>best[0]+.01: best=(m[j],j[1]/10-15+.1,18-j[0]/10-.1,ww/10-.2,hh/10-.2)
        if m[j]>.985: break
    _,x0,y1,lx,ly=best; tri=lambda v,l:l-np.abs(v%(2*l)-l); sx=np.where((s%(2*lx))<lx,1.,-1.).astype(f32); wx1,wy1=x0+tri(s,lx),y1-tri(AT.TOP-z,ly); b0=(np.clip(look(bf,p[None,:,0],p[None,:,1])[0]*2.2-.6,0,1)*on).astype(f32); del bf
    # how far the wear runs down
    def flakes(seed,c,ax):                                                                                    # angular cells stretched ax:1 along the rim: the border breaks in straight facets
        r=np.random.default_rng(seed); q=c*px; gh,gw=int(h/q)+3,int(w/(q*ax))+3; jx=((np.arange(gw)[None]+r.random((gh,gw))-1)*q).ravel(); jy=((np.arange(gh)[:,None]+r.random((gh,gw))-1)*q).ravel(); wn=int(w/ax)+2; k=(jx>=0)&(jx<wn)&(jy>=0)&(jy<h); im=np.full((h,wn),255,np.uint8); im[jy[k].astype(int),jx[k].astype(int)]=0
        _,lab=cv2.distanceTransformWithLabels(im,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); return cv2.resize(r.standard_normal(lab.max()+1).astype(f32)[lab],(w,h),interpolation=cv2.INTER_NEAREST)
    def longn(cy,cx,seed): r=np.random.default_rng(seed); g=r.standard_normal((int(h/(cy*px))+4,int(w/(cx*px))+4)).astype(f32); return cv2.resize(g,(int(g.shape[1]*cx*px),int(g.shape[0]*cy*px)),interpolation=cv2.INTER_CUBIC)[7:h+7,9:w+9]
    g1=lambda v,c:cv2.GaussianBlur(v[None].astype(f32),(0,0),sigmaX=c*px,sigmaY=.01)[0]; K=72; lev=np.stack([g1(b0,.02+.85*2.4*i/(K-1)) for i in range(K)]); gx_=np.broadcast_to(np.arange(w,dtype=f32),(h,w)); gy_=np.broadcast_to(np.arange(h,dtype=f32)[:,None],(h,w))
    S=cv2.remap(lev,(gx_+.85*px*np.minimum(H,.55)*cloud(h,w,px,((1.2,1),(.4,.9),(.14,.45)),24)).astype(f32),H/2.4*(K-1),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); deep=np.interp(s,np.linspace(s[0],s[-1],58),np.clip(1.25+.5*np.random.default_rng(5).standard_normal(58),.5,2.3)).astype(f32)
    mx=(gx_+cloud(h,w,px,((.16,1),(.05,.5)),21)*.030*px).astype(f32); my=(gy_+cloud(h,w,px,((.16,1),(.05,.5)),22)*.018*px).astype(f32); br=cv2.remap(.36*flakes(31,.20,2.6)+.24*flakes(32,.075,2.8),mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT); del mx,my,gx_,gy_
    br+=.42*cloud(h,w,px,((1.6,1),(.6,.6)),13)+.17*longn(.035,.55,33); raw=S-.5-.5*(H/deep)**1.25+.27*br*np.minimum(H/.09,1); del S,br; hard=lambda v:np.clip(v/.035+.5,0,1).astype(f32); M=hard(raw); inner=hard(raw-.030-.035*np.clip(cloud(h,w,px,((.12,1),(.04,.6)),23),-.8,2)); del raw
    dirt=np.clip((1-G(M,1.4))*1.7,0,1)*M
    # paint map by map, block by block, to stay small in memory
    out={}; BL=1024; blocks=[(r,o,slice(c0+o,c0+o+BL)) for r,c0 in enumerate((0,w-AT.W)) for o in range(0,AT.W,BL)]; has=lambda part,k:tpath(part,k) is not None
    for k in ('color','normal','orm','coat'):
        fi=rd('front',k) if has('front',k) else None; si=rd('side',k if has('side',k) else 'orm'); e=si.shape[1]; si=np.concatenate([si,si[:,:8]],1); res=np.empty((AT.H,AT.W,3),np.uint8)
        if k=='color': e0=look(fi,p[None,:,0],p[None,:,1])[0]; mean=look(fi,np.broadcast_to(wx1[::6],(h,len(wx1[::6]))),np.broadcast_to(wy1[:,None],(h,len(wx1[::6])))).reshape(-1,3).mean(0); al=(e0*b0[:,None]).sum(0)/max(b0.sum(),1); d0=g1(b0,1.8)+.03; tone=np.clip(np.stack([(g1(e0[:,i]*b0,1.8)+al[i]*.03)/d0/mean[i] for i in range(3)],1),.72,1.35).astype(f32)
        if k=='normal': st=G(.6*M+.4*inner,.8); stx,sty=.0165*px/8*cv2.Sobel(st,cv2.CV_32F,1,0),-.0165*px/8*cv2.Sobel(st,cv2.CV_32F,0,1); del st
        for r,o,c in blocks:
            m,i3,a_,l_,d_=M[:,c,None],inner[:,c,None],wA[:,c,None],lA[:,c,None],dirt[:,c,None]; hw_=(h,BL); B=cv2.remap(si,np.broadcast_to(((s[c]/48%1*e-.5)%e).astype(f32),hw_),np.broadcast_to(((-z/-BACK)*si.shape[0]-.5).astype(f32)[:,None],hw_),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).astype(f32)/255
            if fi is None: v=np.zeros((*hw_,3),f32); A=W=1-v if k!='coat' else v
            else: A=look(fi,X[:,c],Y[:,c]); W=look(fi,np.broadcast_to(wx1[c],hw_),np.broadcast_to(wy1[:,None],hw_))
            if k=='color':                                                                                    # undercoat stain near the edge, plain wood further down; a line of yellow undercoat and a little dirt along the broken lacquer
                W=W*mix(tone[None,c],(np.array([80,137,194],f32)/255/mean).astype(f32),(.8*np.clip(H[:,c]/.55,0,1))[...,None]); W=mix(W,A,a_); U=mix(W,np.array([56,152,216],f32)/255*(W.mean(2,keepdims=True)/max(float(mean.mean()),1e-3))**.7,.55); v=mix(mix(B,A,l_),mix(U,W,i3),m)*(1-.34*d_*np.array([1.,.88,.75],f32))
            elif k=='orm': v=mix(mix(B,A,l_),mix(W,A,a_),m); v[...,1]=mix(v[...,1],.46,((m-i3)*.7)[...,0]); v[...,2]*=1-.35*d_[...,0]
            elif k=='coat':
                if not has('side','coat'): B=np.repeat(1-np.clip((B[...,1:2]-.40)/.16,0,1),3,2)
                v=mix(mix(B,A,l_),np.minimum(W,.05)+.30*(m-i3),m)
            else:                                                                                             # slopes (images are B G R); the lacquer is a step of 0.17 mm
                def dec(i): q=np.maximum(i[...,0]*2-1,.05); return (i[...,2]*2-1)/q,(i[...,1]*2-1)/q
                tx,ty,ux,uy=(u.astype(f32) for u in (t[c,0],t[c,1],n[c,0],n[c,1])); ax,ay=dec(A); ax,ay=ax*tx+ay*ty,-(ax*ux+ay*uy); bx,by=dec(B); gx,gy=dec(W); gx=gx*sx[c]; m,a_,l_=m[...,0],a_[...,0],l_[...,0]
                nx=mix(mix(bx,ax,l_),mix(gx,ax,a_),m)+stx[:,c]; ny=mix(mix(by,ay,l_),mix(gy,ay,a_),m)+sty[:,c]; nx=nx*AT.W/AT.H                  # three.js shrinks x by the UV density ratio of this strip: undo it here
                l=1/np.sqrt(nx*nx+ny*ny+1); v=np.dstack([l,ny*l,nx*l])*.5+.5
            res[r*h:(r+1)*h,o:o+BL]=(np.clip(v,0,1)*255+.5).astype(np.uint8)
        q_=f"{RIM}/body_rim_{k}.{'jpg' if k=='color' else 'png'}"; cv2.imwrite(ROOT+'/'+q_,res,[1,95] if k=='color' else [16,4]); out[k]=q_
    say('rim atlas',AT.W,'x',AT.H,f'{px:.0f} px/cm, wood patch x {x0:.1f}..{x0+lx:.1f} y {y1-ly:.1f}..{y1:.1f} ({best[0]:.2f} bare)',mem()); return out
def mem():
    import resource; return f'peak memory {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024:.0f} MB'
RIM='assets/tex' if TEX=='assets/tex' else TEX
STAND={'front':(.42,.10,.012),'side':(.012,.009,.008),'back':(.02,.012,.009)}                                 # used while a texture is missing
def material(part,maps=None):
    g=maps or {k:tpath(part,k) for k in ('color','normal','orm','coat')}; g={k:v for k,v in g.items() if v}; say(part,'maps:',', '.join(g) or 'none yet, stand-in colour')
    m=mat('mat_body_'+part,color=STAND[part],rough=.38,coat=1.,coat_rough=.07,map=g.get('color'),normal=g.get('normal'),orm=g.get('orm')); nt=m.node_tree; b=nt.nodes['Principled BSDF']
    if 'coat' in g:                                                                                           # lacquer mask (R): bare wood carries no clear coat
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=img(g['coat'],False); s=nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs['Color'],s.inputs['Color']); nt.links.new(s.outputs['Red'],b.inputs['Coat Weight'])
    if 'normal' in g:                                                                                         # the lacquer surface itself carries the dents and cracks, so its reflection breaks there too
        q=[x for x in nt.nodes if x.type=='NORMAL_MAP'][0]; r=nt.nodes.new('ShaderNodeNormalMap'); r.inputs['Strength'].default_value=COATN; nt.links.new(q.inputs['Color'].links[0].from_socket,r.inputs['Color']); nt.links.new(r.outputs['Normal'],b.inputs['Coat Normal'])
    if maps:
        for t in [x for x in nt.nodes if x.type=='TEX_IMAGE']: u=nt.nodes.new('ShaderNodeUVMap'); u.uv_map='UVRim'; nt.links.new(u.outputs['UV'],t.inputs['Vector'])
        for r in [x for x in nt.nodes if x.type=='NORMAL_MAP']: r.uv_map='UVRim'
    return m
COATN=.7
if __name__=='__main__':
    reset(); P,Q=body(); rim=rim_maps(Q); o=make('body',[P[k] for k in ('front','side','back')],[material('front'),material('side',rim),material('back')]); say('mesh',len(o.data.polygons),'triangles'); export(os.environ.get('BODY_OUT','assets/body.glb'),[o]); say('done',mem())
