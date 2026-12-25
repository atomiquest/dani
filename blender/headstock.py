#!/usr/bin/env python3
"""The headstock: our own calm six-in-line outline (straight tuner edge, broad round end, one long lower curve), deep amber maple, six split-post tuners, string ends, butterfly string guide -> assets/headstock.glb
bin/heavy python3 src/headstock.py [--paint]     textures are cached in assets/tex/headstock_* and repainted when the painting code (or the neck's maple) changes, or with --paint
Objects: headstock_wood, tuner_0..5 (0 = low E), string_tree (the butterfly guide), string_after_0..5."""
import os, sys, math, time, hashlib
import numpy as np, cv2
from numba import njit
ROOT='/home/claude/div'; TEX=ROOT+'/assets/tex/headstock_'; F=np.float32; T0=time.time(); say=lambda *a: print(f'{time.time()-T0:5.1f}s',*a,flush=True); rad=math.radians
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
mix=lambda a,b,k:a+(b-a)*k
# ==== SHAPE (numbers shared by painting and modelling) ==========================================================================================
SC=64.77; FACE,BACK=-.25,-1.60; STR_R=[.0584,.0457,.0330,.0216,.0165,.0127]
def string_y(i,x): a=2.76-1.104*i; b=1.71-.684*i; return a+(b-a)*x/SC
def camber(y): return 18.4-np.sqrt(18.4**2-np.minimum(np.abs(y),6.)**2)
string_z=lambda i,x: 1.40+(1.13-1.40)*x/SC-float(camber(string_y(i,x)))+STR_R[i]
SLOPE=-.682/2.34; ROW=math.atan(SLOPE); POST=[(SC+3.9+2.34*i,2.05-.682*i) for i in range(6)]      # straight, evenly spaced slanted row
TREE=(SC+6.5,-1.343); EDGE_D=1.08                                    # string guide; distance of the tuner edge from the row of posts
def round_(y,z): t=np.arctan2(-(z+.3),-y); return np.where(t<-math.pi/2,t+2*math.pi,t)      # angle round the neck: treble edge -> back -> bass edge
def neck_end():                                                              # the neck's last section, read from assets/neck.glb so that both parts always meet: half widths, |y| as a function of z for either side, texture row and colours
    try:
        import json,struct; f=open(ROOT+'/assets/neck.glb','rb').read(); n=struct.unpack('<I',f[12:16])[0]; j=json.loads(f[20:20+n]); o=28+n; nd=next(a for a in j['nodes'] if a['name']=='neck_wood'); pr=j['meshes'][nd['mesh']]['primitives'][0]
        def view(i): b=j['bufferViews'][i]; return f[o+b.get('byteOffset',0):o+b.get('byteOffset',0)+b['byteLength']]
        def acc(k): a=j['accessors'][pr['attributes'][k]]; c=3 if a['type']=='VEC3' else 2; return np.frombuffer(view(a['bufferView']),'<f4',a['count']*c,a.get('byteOffset',0)).reshape(-1,c).astype(float)
        P,U=acc('POSITION'),acc('TEXCOORD_0'); X,Y,Z=P[:,0],-P[:,2],P[:,1]; x=X[(X>65.40)&(X<65.565)].max(); q=np.abs(X-x)<.003; y,z,v=Y[q],Z[q],U[q,1]; k=np.polyfit(X[X>60],U[X>60,0],1); R=dict(x=x,u=k,w={},yz={})
        for s in (-1,1):
            a=(y*s>.02)&(z<.6); yy,zz=y[a]*s,z[a]; R['w'][s]=yy.max(); c=[(b,yy[np.abs(zz-b)<.004].max()) for b in np.unique(np.round(zz,3))]; R['yz'][s]=np.array(c).T
        a=(y*y>4e-4)&(z<R['yz'][-1][0].max()-.004); t=round_(y[a],z[a]); i=np.argsort(t); R['t'],R['v']=np.r_[-.313,t[i],math.pi+.313],np.r_[.002,v[a][i],.998]; m=j['materials'][pr['material']]['pbrMetallicRoughness']['baseColorTexture']['index']; b=view(j['images'][j['textures'][m]['source']]['bufferView']); R['im']=cv2.imdecode(np.frombuffer(b,np.uint8),1)[...,::-1]; R['key']=hashlib.md5(y.tobytes()+z.tobytes()+v.tobytes()+b).digest(); return R
    except Exception as e: say('no neck to match:',e); return None
NK=neck_end()
XS=65.30                                                                     # the block starts hidden inside the neck and surfaces at x=65.42, under the end of the fingerboard
def _bez(a,b):
    p0,p3=np.array(a[:2],float),np.array(b[:2],float); o,i=rad(a[3]),rad(b[2]); t=np.linspace(0,1,80,endpoint=False)[:,None]
    return (1-t)**3*p0+3*(1-t)**2*t*(p0+np.array([math.cos(o),math.sin(o)])*a[5])+3*(1-t)*t*t*(p3-np.array([math.cos(i),math.sin(i)])*b[4])+t**3*p3
def _curve(nodes,sig=.17,step=.01):                                          # nodes (x, y, angle in, angle out, handle in, handle out) -> evenly spaced, slightly relaxed polyline
    from scipy.ndimage import gaussian_filter1d
    P=np.vstack([_bez(a,b) for a,b in zip(nodes[:-1],nodes[1:])]+[[nodes[-1][:2]]]); d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; s=np.linspace(0,d[-1],int(d[-1]/step)); Q=np.stack([np.interp(s,d,P[:,k]) for k in (0,1)],1)
    pad=80; Q=np.vstack([2*Q[0]-Q[pad:0:-1],Q,2*Q[-1]-Q[-2:-pad-2:-1]]); return np.stack([gaussian_filter1d(Q[:,k],sig/step) for k in (0,1)],1)[pad:-pad]
def _nrm(P): d=np.gradient(P,axis=0); d/=np.linalg.norm(d,axis=1)[:,None]; return np.stack([-d[:,1],d[:,0]],1)          # outward, because the outline runs bass side -> tip -> treble side
def outline():                                                               # drawn from the hardware: a straight edge beside the tuners, a broad soft end, one long curve back to the neck
    S=lambda x,y,a,l,m=None:(x,y,a,a,l,m or l); r=math.degrees(ROW); ln=lambda x: POST[0][1]+EDGE_D*math.cos(ROW)+SLOPE*(x-POST[0][0]+EDGE_D*math.sin(ROW))
    Q=_curve([S(XS,2.104,1,.3),S(65.55,2.125,9,.12,.38),S(66.72,2.78,42,.66,.60),S(68.0,3.34,-8,.62,.60),S(69.6,ln(69.6),r,.85,3.2),S(80.3,ln(80.3),r-.5,3.2,1.15),S(83.27,-2.40,-89,1.30,1.35),S(80.9,-4.50,-171,1.25,1.7),S(76.0,-4.98,-178,1.9,1.9),S(71.6,-4.86,172,1.7,1.05),S(68.75,-3.52,141,1.15,.95),S(66.55,-2.25,162,.85,.4),S(XS,-2.104,179.3,.35)],.20)
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; t=np.linspace(0,d[-1],int(d[-1]/.01)); Q=np.stack([np.interp(t,d,Q[:,q]) for q in (0,1)],1); near=lambda x,y:int(np.argmin((Q[:,0]-x)**2+(Q[:,1]-y)**2)); ic=(near(81.2,ln(81.2)),near(80.6,-4.55))
    h=len(Q)//2; sg=np.r_[np.ones(h),-np.ones(len(Q)-h)]; w=np.where(sg>0,NK['w'][1],NK['w'][-1]) if NK else 2.115; Q[:,1]+=(sg*(w+.004)-Q[:,1])*ss(66.5,65.64,Q[:,0])          # exactly the neck's width where they meet
    e=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; return Q,_nrm(Q),e,ic
OP,ON,OS,(IC1,IC2)=outline(); OL=OS[-1]                                      # points, outward normals, arc length, indices of the two tail corners
iatx=lambda x,y: int(np.argmin((OP[:,0]-x)**2+(OP[:,1]-y)**2))                # outline index nearest to a point
_n1=lambda seed,x,L: (lambda r:np.interp(x,np.arange(-2,int(60/L)+3)*L,r))(np.random.default_rng(seed).standard_normal(int(60/L)+5))        # 1-D noise along the outline
RT=(.012+.198*ss(65.62,66.75,OP[:,0]))*(1+.09*_n1(1,OS,2.1)+.05*_n1(2,OS,.7))                                                                 # radius of the hand-sanded front edge
_m=ss(67.6,65.45,OP[:,0]); RH=.27+1.17*_m; RV=.27+.95*_m; RM=_m*(NK is not None)                       # back edge: round like the neck where they meet, a plain rounded edge further out
OQ=OP-ON*RT[:,None]
def neck_inset(z,side):                                                      # how far the neck's section has curved in at height z, treble (-1) or bass (1) side
    a=NK['yz'][side]; return NK['w'][side]-np.interp(z,a[0],a[1])-.004*ss(.2,-.3,z)
def scoop_u(x,y): return x-.075*np.maximum(0,1-(np.asarray(y)/2.1)**2)          # the glue line under the fingerboard's end is slightly bowed
def ztop(x,y):                                                               # front surface: the glue plane hidden under the end of the fingerboard, the scoop, the flat face
    x,y=np.asarray(x,float),np.asarray(y,float); R=1.9; h=.642; xf=65.58+math.sqrt(R*R-(R-h)**2); return FACE+h*np.minimum((R-np.sqrt(np.maximum(R*R-np.clip(xf-scoop_u(x,y),0,R)**2,0)))/h,1)
# dings: on the edges (outline point, offset over the edge, half length, half width, depth, bare wood 0..1) and on the face (x, y, half sizes, angle, depth, bare)
EDGE=[((82.95,-1.35),.02,.15,.10,.024,.8),((82.35,-3.85),.03,.22,.12,.030,.9),((76.4,-4.97),.0,.14,.09,.022,.75),((71.5,-4.84),.04,.20,.11,.026,.88),((67.6,3.3),-.01,.22,.10,.024,.88),((74.6,1.45),.02,.08,.07,.016,.6),((69.4,-4.0),.03,.07,.06,.016,.55),((79.0,.17),.03,.06,.06,.014,.5)]
EDGE=[(float(OS[iatx(*p)]),*t) for p,*t in EDGE]
FACED=[(78.35,-2.75,.10,.040,35,.020,-9),(73.1,-2.60,.06,.045,0,.013,-9),(81.6,-2.6,.12,.040,-52,.020,-9),(76.2,-3.3,.05,.04,10,.012,-9),(80.0,-3.55,.06,.045,20,.015,-9),(69.3,-2.3,.04,.03,0,.010,-9),(74.6,-3.9,.035,.03,0,.010,-9),(71.6,1.9,.04,.03,20,.010,-9)]
def ding(u,v,q0,ru,rv,depth,lip=.07):                                                # returns normalised distance and height of one ding
    q=np.sqrt((u/ru)**2+(v/rv)**2)+q0; return q,-depth*(1-ss(0.,1.,q))+lip*depth*np.exp(-((q-1.12)/.17)**2)
# ==== PAINT =====================================================================================================================================
lin=lambda *c: (lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4).astype(F))(np.array(c,F)/255)
def srgb8(c): c=np.clip(c,0,1); return (np.where(c<=.0031308,c*12.92,1.055*np.power(np.maximum(c,1e-6),1/2.4)-.055)*255+.5).astype(np.uint8)
u8=lambda a: (np.clip(a,0,1)*255+.5).astype(np.uint8)
@njit(fastmath=True,cache=True)
def _ns(g,u,v,iu,iv,ou,ov,wrap,amp,out):                                      # cubic B-spline noise at arbitrary points, unit variance, optional period in u
    m=g.shape[0]-1
    for i in range(u.size):
        a=u[i]*iu; b=v[i]*iv+ov; ia=int(math.floor(a)); ib=int(math.floor(b)); f=a-ia; k=b-ib; e=1-f; h=1-k
        w0=e*e*e/6; w1=(3*f*f*f-6*f*f+4)/6; w2=(-3*f*f*f+3*f*f+3*f+1)/6; w3=f*f*f/6; c=(h*h*h/6,(3*k*k*k-6*k*k+4)/6,(-3*k*k*k+3*k*k+3*k+1)/6,k*k*k/6); t=0.
        if wrap>0: j0=(ia-1)%wrap+ou; j1=ia%wrap+ou; j2=(ia+1)%wrap+ou; j3=(ia+2)%wrap+ou
        else: j0=ia-1+ou; j1=ia+ou; j2=ia+1+ou; j3=ia+2+ou
        j0&=m; j1&=m; j2&=m; j3&=m
        for q in range(4): r=(ib-1+q)&m; t+=c[q]*(w0*g[r,j0]+w1*g[r,j1]+w2*g[r,j2]+w3*g[r,j3])
        out[i]+=amp*t
_G=np.random.default_rng(4242).standard_normal((1024,1024)).astype(F)
def N(seed,u,v,su,sv=None,amp=1.,out=None,per=0.):                            # noise number `seed` with feature size su x sv; per = period in u
    sv=sv or su; r=np.random.default_rng(7000+seed); ou,ov=int(r.integers(0,1024)),float(r.uniform(0,1024)); w=max(3,round(per/su)) if per else 0; iu=w/per if per else 1/su
    u,v=np.broadcast_arrays(np.asarray(u,F),np.asarray(v,F)); sh=u.shape; o=np.zeros(sh,F) if out is None else out; _ns(_G,np.ascontiguousarray(u).ravel(),np.ascontiguousarray(v).ravel(),F(iu),F(1/sv),ou,F(ov),w,F(amp*2.084),o.reshape(-1)); return o
def fbm(seed,u,v,su,sv=None,n=3,g=.5,per=0.):
    sv=sv or su; o=None
    for k in range(n): o=N(seed*10+k,u,v,su/2**k,sv/2**k,g**k,o,per)
    return o
@njit(fastmath=True,cache=True)
def _walk(S,out,occ,stop,seeds):                                              # soft hairlines in pixel units. S rows: x, y, angle, length, half width, value, curl, pull back to the first angle, seed
    H,W=out.shape; ns=0; px=np.empty(6000,np.int32); py=np.empty(6000,np.int32)
    for k in range(S.shape[0]):
        x,y,a,L,hw,val,curl,pull,sd=S[k]; a0=a; n=min(int(L),5999); s=float(int(sd)); da=0.; m=0; ph=sd*.001
        for i in range(n):
            s=(s*16807.)%2147483647.; da=.86*da+curl*(s/2147483647.-.5); a+=da+pull*(a0-a); x+=math.cos(a); y+=math.sin(a); ix=int(x); iy=int(y)
            if ix<1 or iy<1 or ix>=W-1 or iy>=H-1: break
            hit=stop and i>9 and occ[iy,ix]>0; t=i/max(n-1,1); v=val*min(1.,.35+7*t)*min(1.,5*(1-t)+.02)*(.78+.22*math.sin(ph+i*.027)); r=int(hw+1.6)
            for rr in range(max(iy-r,0),min(iy+r+1,H)):
                for cc in range(max(ix-r,0),min(ix+r+1,W)):
                    d=math.sqrt((rr+.5-y)**2+(cc+.5-x)**2)/(hw+.55)
                    if d<1:
                        q=v*(1-d*d)
                        if q>out[rr,cc]: out[rr,cc]=q
            px[m]=ix; py[m]=iy; m+=1
            if i%16==8 and ns<seeds.shape[0]: seeds[ns,0]=x; seeds[ns,1]=y; seeds[ns,2]=a; ns+=1
            if hit: break
        for i in range(m):
            for q in range(-1,2): occ[py[i]+q,px[i]]=1; occ[py[i],px[i]+q]=1
    return ns
@njit(fastmath=True,cache=True)
def _dots(B,out):                                                             # B rows: x, y, radius px, value, stretch, angle
    H,W=out.shape
    for k in range(B.shape[0]):
        x,y,r,v,st,an=B[k]; R=int(r*st+2); c,s=math.cos(an),math.sin(an)
        for rr in range(max(int(y)-R,0),min(int(y)+R+1,H)):
            for cc in range(max(int(x)-R,0),min(int(x)+R+1,W)):
                dx=cc+.5-x; dy=rr+.5-y; a=(dx*c+dy*s)/st; b=-dx*s+dy*c; d=(a*a+b*b)/((r+.5)**2)
                if d<1:
                    q=v*(1-d)*min(1.,r/.5)
                    if q>out[rr,cc]: out[rr,cc]=q
def hairs(sh,r,n,D,L,hw,val,ang=None,sa=.2,curl=.004,pull=0.,xy=None,stop=False,occ=None):          # n random hairlines; L cm range, hw cm, val range
    H,W=sh; x,y=(r.uniform(0,W,n),r.uniform(0,H,n)) if xy is None else xy; a=r.uniform(0,6.283,n) if ang is None else ang+r.normal(0,sa,n)+math.pi*(r.random(n)<.5); l=np.exp(r.uniform(math.log(L[0]),math.log(L[1]),n))*D
    S=np.c_[x,y,a,l,np.full(n,hw*D),r.uniform(*val,n)*min(1,.45+hw*D*.9),np.full(n,curl),np.full(n,pull),r.integers(1,2**31-2,n)].astype(np.float64); out=np.zeros(sh,F); oc=np.zeros(sh,np.uint8) if occ is None else occ; _walk(S,out,oc,stop,np.zeros((1,3))); return out
def slopes(h,D): return cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3)*(D/8),-cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3)*(D/8)       # d height / d u, d height / d v (v up)
def nmap(gx,gy,lim=1.1): m=np.sqrt(gx*gx+gy*gy); k=1/(1+(m/lim)**2)**.5; gx,gy=gx*k,gy*k; z=1/np.sqrt(gx*gx+gy*gy+1); r=np.random.default_rng(gx.size); q=r.random(gx.shape,F); return np.clip(np.dstack([(-gx*z*.5+.5)*255+q,(-gy*z*.5+.5)*255+q[::-1,::-1],(z*.5+.5)*255+.5]),0,255).astype(np.uint8)
def finger(seed,u,v,w=.62,h=.86):                                             # a fingerprint: ridges 0..1, already faded and broken up, and the greasy patch under them
    a=.35*N(seed+4,u,v,.55); c,s=np.cos(a),np.sin(a); x,y=u*c-v*s,u*s+v*c; q=np.sqrt((x*1.45+.10)**2+(y*.80-.16+.55*x*x)**2)+.030*N(seed,u,v,.20)+.010*N(seed+1,u,v,.08); m=ss(1.10,.35,(u/w)**2+(v/h)**2+.30*N(seed+2,u,v,.24))
    return ss(.25,.75,.5+.5*np.cos(6.2832*q/.044)+.22*N(seed+5,u,v,.03))*m*np.clip(.35+.55*N(seed+3,u,v,.13),0,1),m
# ---- wood
AW=-np.log(lin(233,206,166)); AL=np.array([.62,1.60,4.90],F)                # optical density of bare maple and of the amber lacquer
class Isle: pass
def _box(I,x,y,R): H,W=I.X.shape; a=lambda v,m:int(min(max(v,0),m)); r0,r1,c0,c1=a((I.y1-y-R)*I.D,H-1),a((I.y1-y+R)*I.D,H),a((x-R-I.x0)*I.D,W-1),a((x+R-I.x0)*I.D,W); return np.s_[r0:max(r1,r0+1),c0:max(c1,c0+1)]
def grain(I):                                                                 # solid maple: everything follows from the 3-D position, so faces and edges agree
    X,Y,Z=I.X,I.Y,I.Z; L=Y+.9*Z*np.tanh(Y/.8); W1=N(11,X,L,9,2.6,.055); N(12,X,L,3.5,.9,.010,W1); Lw=(L+W1).astype(F)
    rr=np.sqrt((Y+.62)**2+(Z+7.4)**2)+1.0*W1-.012*(X-74)+N(13,X,L,2.2,.5,.006); q=(rr/.31+.30*N(14,rr,X,.8,40)).astype(F); f=q-np.floor(q); late=np.exp(-(1-f)/.13)*ss(1.0,.965,f)*np.clip(.62+.35*N(15,X,Lw,3,.5),.1,1.2)
    f1=N(16,X,Lw,2.4,.034); f2=N(17,X,Lw,1.2,.0135); f3=N(18,X,Lw,6,.12); fl=ss(1.35,2.5,N(19,X,Lw,.060,.0075)); fl=np.maximum(fl,.6*ss(1.75,2.7,N(20,X,Lw,.20,.0095)))*np.clip(.62+.4*N(30,X,L,1.6,.5),.1,1)
    # flame: irregular bands across the grain, sharper on one side; it changes both the colour and the direction of the fibres
    ph=(X/.56+.62*N(21,X,L,2.4,1.6)+.34*N(22,X,L,.80,1.0)+.07*N(23,X,L,.25,.30)).astype(F)*6.2832; t=.62*np.sin(ph)+.26*np.sin(2*ph+.7)+.62*N(24,X,L,.30,1.7)+.30*N(29,X,L,.15,.9); A=np.clip(.60+.36*N(25,X,L,2.6,1.6),.10,1.25)*(1+.09*f1); tilt=A*t; m=N(26,X,Lw,7,.30)
    eg=I.EG; w=1+.105*f1*(1-.6*eg)+.110*f2*(1-.8*eg)+.085*f3+.24*late*(1+1.4*eg)+.45*fl*(1-eg)-.055*tilt*(1-.7*eg)+.10*np.maximum(m,0); 
    if np.max(eg)>.3: an=np.arctan2(Y+.62,Z+7.4)*8.; w=w+eg*(.36+.20*N(27,Y,Z,.035)+.42*ss(.9,2.2,N(28,Y,Z,.0135))+.20*N(48,an,rr,.013,.22)+.10*N(49,an,rr,.05,.5))
    return w.astype(F),late,f1,f2,fl,tilt.astype(F)*(1-eg),L,Lw
def neck_colour(X,Y,Z):                                                       # colour of the neck's side and back carried over the seam and mirrored, or None
    if NK is None: return None
    H,W=NK['im'].shape[:2]; c0=int(NK['u'][0]*62*W+NK['u'][1]*W); im=NK['im'][:,c0:].astype(F)/255; im=np.where(im<=.04045,im/12.92,((im+.055)/1.055)**2.4).astype(F); v=np.interp(round_(Y,Z).ravel(),NK['t'],NK['v']).reshape(Z.shape); x=65.52-np.abs(X-65.52); return cv2.remap(im,((NK['u'][0]*x+NK['u'][1])*W-c0-.5).astype(F),(v*H-.5).astype(F),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def checks(I,r):                                                              # lacquer checking: long cracks across the grain, short ones between them that stop where they meet
    D=I.D; H,W=I.X.shape; out=np.zeros((H,W),F); occ=np.zeros((H,W),np.uint8); sd=np.zeros((4000,3)); S=[]; x=0
    while x<W: 
        x+=r.gamma(1.6,.44)*D; S.append((x,r.uniform(0,H) if r.random()<.5 else r.choice([.02,.5])*H,r.choice([-1,1])*1.5708+r.normal(0,.16),r.uniform(1.2,7.5)*D,.0026*D,r.uniform(.5,1.),.011,.012,r.integers(1,2**31-2)))
    n=_walk(np.array(S,np.float64),out,occ,False,sd); k=r.permutation(n)[:int(n*.15)]; m=len(k); a=np.where(r.random(m)<.5,0,math.pi)+r.normal(0,.22,m)
    S=np.c_[sd[k,0]+2*np.cos(a),sd[k,1]+2*np.sin(a),a,r.uniform(.15,1.7,m)*D,np.full(m,.0020*D),r.uniform(.35,.85,m),np.full(m,.018),np.full(m,.01),r.integers(1,2**31-2,m)]; _walk(S,out,occ,True,sd); return out
def wood(I):                                                                  # colour (linear), slopes of wood and lacquer, roughness, lacquer amount and gloss, occlusion
    X,Y,Z,D=I.X,I.Y,I.Z,I.D; r=np.random.default_rng(I.seed); sh=X.shape; w,late,f1,f2,fl,tilt,L,Lw=grain(I); face=I.kind=='front'; o=lambda *a:N(*a)
    n1=N(31,X,L,.24,.17); n2=N(32,X,L,.075,.055); n3=N(33,X,L,.024,.018); n0=N(34,X,L,1.6,1.1)
    et=np.exp(-(I.TB/.17)**2); eb=.75*np.exp(-(I.BB/.2)**2); s=I.S; kw=np.zeros(sh,F); along=.30+.17*_n1(41,s,2.7)+.13*_n1(42,s,.9)
    for c,wd,v in ((OS[iatx(83.,-1.7)],1.1,.20),(OS[iatx(82.2,-3.9)],1.2,.22),(OS[iatx(67.7,3.32)],.9,.30),(OS[iatx(71.2,-4.8)],1.2,.24)): along=along+v*np.exp(-((s-c)/wd)**2); kw=np.maximum(kw,np.exp(-((s-c)/wd)**2)*(1 if v>.21 else .6))
    e=np.maximum(et,eb)*np.clip(along,0,1.2); hd=np.zeros(sh,F); qmin=np.full(sh,9,F); ex=np.full(sh,-9,F)
    for k,(s0,t0,ru,rv,dp,b) in enumerate(EDGE):
        if np.min(np.abs(s-s0))>ru*2: continue
        u=(s-s0)*math.cos(.2*k)+(I.TB-t0)*math.sin(.2*k); v=-(s-s0)*math.sin(.2*k)+(I.TB-t0)*math.cos(.2*k); q,h=ding(u,v,.13*n1+.10*n2+.03*n3,ru,rv,dp); hd=hd+h; qmin=np.minimum(qmin,q); ex=np.maximum(ex,b-q)
    if face:
        for x,y,ru,rv,a,dp,b in FACED: a=rad(a); u=(X-x)*math.cos(a)+(Y-y)*math.sin(a); v=-(X-x)*math.sin(a)+(Y-y)*math.cos(a); q,h=ding(u,v,.20*n2+.14*n3,ru,rv,dp,0.); hd=hd+h; qmin=np.minimum(qmin,q); ex=np.maximum(ex,b-q)
    chip=e+.105*n1+.070*n2+.030*n3+.05*f1-1.12+.34*kw; lv=np.maximum(chip,.7*ex); E=ss(0,.035,lv).astype(F); halo=ss(-.16,.0,lv)*(1-E); rl=np.exp(-((I.TB+.012*n1+.010*n2)/.040)**2)*ss(.05,.75,.55*_n1(60,s,1.1)+.45*_n1(61,s,.28)+.28*n1+.12)*.85; E=np.maximum(E,rl*ss(-.9,.5,n2+.5*n3)).astype(F); thin=ss(.12,.95,e+.05*n1)                    # E bare wood; halo lifted lacquer beside it
    ck=checks(I,r)*(1-E)*np.clip(.72+.35*n0,.1,1); sc=hairs(sh,r,int(np.prod(sh)/D/D*5.0),D,(.08,1.6),.0028,(.15,1),curl=.006)
    if face:                                                                  # string ends swing round when strings are changed: arcs near the posts
        im=np.zeros(sh,np.uint8); P=[]
        for i,(px,py) in enumerate(POST):
            for _ in range(15): rr=r.uniform(.60,1.55); a0=r.uniform(0,6.28); a=a0+np.linspace(0,r.uniform(.15,.9)*r.choice([-1,1]),24); cx,cy=px+r.normal(0,.12),py+r.normal(0,.12); P.append((np.stack([I.c0+(cx+rr*np.cos(a)-I.x0)*D,I.r0+(I.y1-cy-rr*np.sin(a))*D],1),int(r.uniform(30,190))))
        for p,v in sorted(P,key=lambda a:a[1]): cv2.polylines(im,[(p*16).astype(np.int32)],False,v,1,cv2.LINE_AA,4)
        sc=np.maximum(sc,im.astype(F)/255)
    # colour from optical densities: wood figure, amber lacquer (thicker and darker towards the edges, thin where hands and cases rubbed it)
    ed=(.62*np.exp(-np.maximum(-I.TB-.06,0)/.28)+.38*np.exp(-np.maximum(-I.TB-.06,0)/1.25))*face+(1-face)*.22; d=.93+.035*n0+.020*N(35,X,L,.5,.4)+.12*ed-.30*thin+.05*halo; d=np.clip(d,.12,1.6)*(1-E)+.50*E; g=(1-.030*N(36,X,L,3,1.4)*(1-E))*(1-.16*I.EG)*(1-.30*ed*(1-E))*(1-(.34*ss(-.03,.13,I.TB)*(1-E) if face else 0))*(1-.30*np.exp(-((X-67.35)**2+(Y-3.25)**2)/.75**2)-.20*np.exp(-((X-69.2)**2+(Y+4.1)**2)/.9**2)-.16*ss(67.2,65.7,X)*face)
    col=np.exp(-(AW*w[...,None]+AL*d[...,None]))*g[...,None]
    grime=np.clip(.42+.30*n1+.22*n2+.55*fl+.18*f1,0,1); col*=1-(E*(.16+.42*grime))[...,None]*np.array([.80,.95,1.02],F)                      # bare wood has taken on hand dirt
    fd=np.exp(-(qmin/.8)**4)*(1-E); col*=1-(.20*fd)[...,None]*np.array([.7,1,1.2],F); col*=1+(.16*halo)[...,None]*np.array([1,1.15,1.5],F); rim=np.exp(-(lv/.030)**2); col*=1-(np.clip(rim,0,1)*.34)[...,None]; col*=1-(.50*ck)[...,None]*np.array([.75,.95,1],F); col*=1-.12*sc[...,None]*(1-E[...,None])+(.10*sc*E)[...,None]
    I.me=np.zeros(sh,F); ao=np.ones(sh,F); dirt=np.zeros(sh,F); dust=np.zeros(sh,F); gl=np.clip(.85*np.exp(-((I.TB-.105)/.050)**2)+.55*np.exp(-((I.TB+.100)/.045)**2),0,1)*np.clip(.55+.35*n1+.25*n2+.25*_n1(62,s,.7),0,1); cr=np.clip(.185+.030*n0+.020*N(37,X,L,.35)+.10*ss(.4,1.8,N(38,X,L,.9,.6)+.4*N(39,X,L,.2))+.10*thin+.22*halo+.10*sc,.06,.6); hc=.00075*N(43,X,L,.52,.36)+.00020*N(44,X,Lw,1.6,.05)+.00007*f1
    tx=.010*tilt; rb=.46+.04*f1-.03*tilt
    dirt=np.maximum(dirt,gl)
    if face:
        dp=np.min([np.hypot(X-x,Y-y) for x,y in POST],0); dt=np.hypot(X-TREE[0],Y-TREE[1]); a1=N(45,X,Y,.16); a2=N(46,X,Y,.05); u=scoop_u(X,Y)
        dirt=np.maximum(dirt,np.exp(-np.maximum(dp-.505,0)**2/.050**2)*np.clip(.80+.25*a1+.18*a2,0,1)); dirt=np.maximum(dirt,np.exp(-np.maximum(dp-.475,0)/.24)*np.clip(.44+.24*a1+.12*a2,0,1)); dirt=np.maximum(dirt,np.where(dp<.48,.9,0)); dirt=np.maximum(dirt,.7*np.exp(-np.maximum(dt-.24,0)/.12)*np.clip(.7+.3*a1,0,1))
        dirt=np.maximum(dirt,ss(65.95,65.60,u+.05*a1)*np.clip(.72+.25*a1+.15*a2,0,1)); ao=(1-.55*np.exp(-np.maximum(dp-.475,0)/.10))*(1-.45*ss(.62,.25,dt))*(1-.6*ss(65.85,65.58,u)); cr=cr+.10*np.exp(-np.maximum(dp-.475,0)/.35)
        n=2600; k=r.integers(0,6,n); q=r.random(n); rr=.50+np.abs(r.exponential(.10,n)); an=r.uniform(0,6.283,n); PX=np.array(POST); x=np.where(q<.42,PX[k,0]+rr*np.cos(an),np.where(q<.55,65.62+np.abs(r.exponential(.13,n)),np.where(q<.62,TREE[0]+(.2+rr*.5)*np.cos(an),r.uniform(65.4,83.2,n)))); y=np.where(q<.42,PX[k,1]+rr*np.sin(an),np.where(q<.55,r.uniform(-2.1,2.1,n),np.where(q<.62,TREE[1]+(.2+rr*.5)*np.sin(an),r.uniform(-4.6,3.4,n))))
        _dots(np.c_[I.c0+(x-I.x0)*D,I.r0+(I.y1-y)*D,r.uniform(.45,1.15,n),r.uniform(.2,.85,n),r.uniform(1,2.2,n),r.uniform(0,3.14,n)].astype(np.float64),dust); q=r.random(150)<.6; x=np.where(q,PX[r.integers(0,6,150),0]+r.normal(0,.6,150),r.uniform(65.5,83,150)); y=np.where(q,POST[0][1]+SLOPE*(x-POST[0][0])+r.normal(0,.55,150),r.uniform(-4,3,150)); li=hairs(sh,r,150,D,(.05,.34),.0017,(.35,.9),curl=.05,xy=(I.c0+(x-I.x0)*D,I.r0+(I.y1-y)*D)); dust=np.maximum(dust,li)
        for k,(x,y,a) in enumerate(((79.0,-1.95,.5),(70.6,-1.55,-.6),(75.2,2.0,1.2))): c,s_=math.cos(a),math.sin(a); u_,v_=(X-x)*c+(Y-y)*s_,-(X-x)*s_+(Y-y)*c; b=_box(I,x,y,1.3); f,m=finger(300+k*10,u_[b],v_[b]); cr[b]+=.17*f+.05*m
    elif I.kind=='strip': dirt=np.maximum(dirt,.30*np.clip(ss(.3,1.7,n0+.4*n1),0,1)); ao=np.where(I.TB>-9,1-.10*ss(.2,1.,I.TB),1)
    else: a_=(X-POST[0][0])*math.cos(ROW)+(Y-POST[0][1])*math.sin(ROW); v=-(X-POST[0][0])*math.sin(ROW)+(Y-POST[0][1])*math.cos(ROW); ed=np.maximum(np.maximum(-1.18-a_,a_-5*2.34/math.cos(ROW)-1.18),np.maximum(-1.50-v,v-.62)); dirt=.75*np.exp(-np.maximum(ed,0)/.10)*np.clip(.7+.3*n1,0,1)+.25*ss(.5,1.8,n0); ao=1-.5*np.exp(-np.maximum(ed,0)/.14)
    dc=mix(lin(46,29,16),lin(84,60,38),np.clip(.4+.3*n2+.2*n3,0,1)[...,None]); col=mix(col,dc,(np.clip(dirt,0,1)*.86)[...,None]); col=mix(col,lin(168,132,88),(dust*.24)[...,None])
    cw=.46*np.clip(1-E,0,1)*(1-.35*dust)*(1-.55*np.clip(dirt,0,1)**2); cr=cr+.35*np.clip(dirt,0,1)+.5*dust+.10*ck; rb=mix(rb,.70+.10*grime-.12*et,E); rb=mix(rb,.82,np.clip(dirt,0,1)*.8)
    q=X<67.2
    if q.any():
        b=np.s_[:,np.nonzero(q.any(0))[0].min():np.nonzero(q.any(0))[0].max()+1]; c=neck_colour(X[b],Y[b],Z[b])
        if c is not None: m=(ss(67.1,65.75,X[b]+.10*n1[b])*(ss(-.05,.12,I.TB[b]) if face else 1)).astype(F); col[b]=mix(col[b],c,m[...,None]); cw[b]*=1-m; rb[b]=mix(rb[b],.23,m); tx[b]*=1-m
    h=.00036*f1+.00017*f2-.0011*fl-.0007*late; h=h*(1+1.2*E)+hd; hc=hc+hd-.0040*cv2.GaussianBlur(E,(0,0),.8)-.0028*ck-.0008*sc+.0010*halo+.0008*dust+.0010*np.clip(dirt,0,1)*N(47,X,Y,.03) ; h=h-.0040*cv2.GaussianBlur(E,(0,0),.8)-.0010*ck
    bx,by=slopes(h.astype(F),D); cx,cy=slopes(hc.astype(F),D); return col,nmap(bx+tx,by),nmap(cx,cy),np.clip(rb,.2,.95),np.clip(cw,0,1),np.clip(cr,.05,.9),np.clip(ao,.15,1)
# ---- wood atlas, 2048 x 2048: the front with its rounded edge, two long side strips, the back, the end cut standing upright beside it
AT=2048; X0_,Y1_=XS-.04,float(OP[:,1].max())+.17; ZA=ztop(OP[:,0],OP[:,1])-RT; ZB=BACK+RV; HW=ZA-ZB; ARC=math.pi/2*np.sqrt((RH**2+RV**2)/2)          # wall top and bottom, wall height, length of the lower rounding
PF=dict(D=108.,c=12,r=6,W=2024,H=944); PB=dict(D=98.,c=12,r=1182,W=1794,H=862); _L=[(0,IC1),(IC2,len(OP)-1),(IC1,IC2)]; PS=[dict(D=2000/(OS[IC1]+.02),c=20,r=954,W=2020,H=110),dict(D=112.,c=20,r=1068,W=2020,H=110),dict(D=108.,c=1900,r=1190,W=None,H=116)]      # strips: bass side, treble side, end
SP=6                                                                         # rows of padding above the wall's top edge
def front_px(x,y): return PF['c']+(x-X0_)*PF['D'],PF['r']+(Y1_-y)*PF['D']
def back_px(x,y): return PB['c']+(x-X0_)*PB['D'],PB['r']+(Y1_-y)*PB['D']
def strip_px(k,s,t):                                                         # s along the outline, t = depth below the top of the wall
    p=PS[k]; a=p['c']+(s-OS[_L[k][0]])*p['D']; b=p['r']+SP+t*p['D']; return (a,b) if k<2 else (p['c']+SP+t*p['D'],p['r']+8+(s-OS[_L[k][0]])*p['D'])
def _near(poly,H,W):                                                         # signed distance (px, + outside) to a closed polygon and index of the nearest of its first n points
    m=np.zeros((H,W),np.uint8); cv2.fillPoly(m,[np.round(poly*16).astype(np.int32)],1,cv2.LINE_8,4); e=np.full((H,W),255,np.uint8); c=np.clip(np.round(poly-.5).astype(int),0,[W-1,H-1]); idx=np.zeros((H,W),np.int32); e[c[:,1],c[:,0]]=0; idx[c[:,1],c[:,0]]=np.arange(len(c))
    d,l=cv2.distanceTransformWithLabels(e,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL); lut=np.zeros(l.max()+1,np.int32); z=e==0; lut[l[z]]=idx[z]; return np.where(m>0,-d,d).astype(F),lut[l]
def isle_plane(kind,k=1.,win=None):                                          # win (x0,x1,y0,y1) paints only a window, for look development
    p=PF if kind=='front' else PB; D=p['D']*k; x0,y1,W,H=(X0_,Y1_,int(p['W']*k),int(p['H']*k)) if win is None else (win[0],win[3],int((win[1]-win[0])*D),int((win[3]-win[2])*D)); I=Isle(); I.kind,I.D,I.x0,I.y1,I.c0,I.r0,I.seed=kind,D,x0,y1,0,0,501 if kind=='front' else 502
    u=(x0+(np.arange(W,dtype=F)+.5)/D)[None].repeat(H,0); v=(y1-(np.arange(H,dtype=F)+.5)/D)[:,None].repeat(W,1); fr=kind=='front'; ins=RT if fr else RH; Q=OP-ON*ins[:,None]; d,i=_near(np.stack([(Q[:,0]-x0)*D,(y1-Q[:,1])*D],1),H,W); d/=D
    X,Y,S=u.copy(),v.copy(),OS[i].astype(F); t=np.zeros((H,W),F); nx=np.zeros((H,W),F); q=(d>-.7)&(d<(.6 if fr else 3.)); j=i[q].astype(F); L=np.arange(len(OP)); uq,vq=u[q],v[q]; kn=np.gradient(ON[:,0])*ON[:,1]-np.gradient(ON[:,1])*ON[:,0]; kn=np.convolve(kn/.01,np.ones(9)/9,'same')
    def ip(A,j): a=np.minimum(j.astype(np.int32),len(A)-2); w=j-a; A=A.astype(F); return A[a]*(1-w)+A[a+1]*w
    for _ in range(9 if not fr else 5):                                      # find the outline point whose normal passes through the texel: the mesh lays its uv out along the same normals
        n0,n1=ip(ON[:,0],j),ip(ON[:,1],j); du,dv=uq-ip(Q[:,0],j),vq-ip(Q[:,1],j); dd=du*n0+dv*n1; lat=du*n1-dv*n0; j=np.clip(j+np.clip(lat/.01/np.clip(1+(dd-ip(ins,j))*ip(kn,j),.35,4),-60,60),0,len(OP)-1)
    n0,n1=ip(ON[:,0],j),ip(ON[:,1],j); du,dv=uq-ip(Q[:,0],j),vq-ip(Q[:,1],j); dd=du*n0+dv*n1; ok=np.abs(du*n1-dv*n0)<.05; dd=np.where(ok,dd,d[q]); d[q]=dd; arc=RT*math.pi/2 if fr else ARC; tt=np.clip(dd/ip(arc,j),0,1.06)*math.pi/2; o=dd>0; rr=ip(ins,j)*np.sin(tt); X[q]=np.where(o,ip(Q[:,0],j)+n0*rr,uq); Y[q]=np.where(o,ip(Q[:,1],j)+n1*rr,vq); S[q]=ip(OS,j); t[q]=tt; nx[q]=np.where(o,np.abs(n0)*np.sin(tt),0); i=i.astype(F); i[q]=j; out=d>0; g_=lambda A:np.interp(i.ravel(),L,A).astype(F).reshape(H,W); I.S=S
    if fr: r_=g_(RT); I.Z=(ztop(X,Y)-np.where(out,r_*(1-np.cos(t)),0)).astype(F); I.TB=(d-r_*math.pi/4).astype(F); I.BB=np.full((H,W),9,F); g=np.abs(ztop(X+.02,Y)-ztop(X-.02,Y))/.04; nx=np.maximum(nx,g/np.sqrt(1+g*g))
    else: I.Z=(BACK+np.where(out,g_(RV)*(1-np.cos(t)),0)).astype(F); I.TB=np.full((H,W),9,F); I.BB=(d-g_(ARC)/2).astype(F)
    I.X,I.Y=X.astype(F),Y.astype(F); I.EG=ss(.5,.95,nx).astype(F); I.dist,I.idx=d,np.round(i).astype(np.int32); return I
def isle_strip(k):
    p=PS[k]; D=p['D']; a,b=_L[k]; n=int((OS[b]-OS[a])*D)+16; W,H=(p['W'],p['H']) if k<2 else (n,p['H']); I=Isle(); I.kind,I.D,I.seed='strip',D,503+k; s=OS[a]+((np.arange(W)+.5)-(0 if k<2 else 8))/D; s=np.clip(s,0,OL); t=((np.arange(H)+.5)-SP)/D; f=lambda q:np.interp(s,OS,q).astype(F)[None].repeat(H,0)
    T=t.astype(F)[:,None].repeat(W,1); I.X,I.Y,I.S=f(OP[:,0]),f(OP[:,1]),s.astype(F)[None].repeat(H,0); I.Z=f(ZA)-T; I.EG=ss(.5,.95,np.abs(f(ON[:,0]))).astype(F); I.TB=T+f(RT)*math.pi/4; I.BB=f(HW)-T+f(ARC)/2; return I
def paint_wood():
    C=np.zeros((AT,AT,3),np.uint8); C[:]=(206,136,58); NB=np.zeros((AT,AT,3),np.uint8); NB[:]=(128,128,255); NC=NB.copy(); R=np.zeros((AT,AT,3),np.uint8); R[:]=(255,120,0); K=np.zeros((AT,AT,3),np.uint8); K[:]=(255,32,0)
    for I,p,up in ((isle_plane('front'),PF,0),(isle_strip(0),PS[0],0),(isle_strip(1),PS[1],0),(isle_plane('back'),PB,0),(isle_strip(2),PS[2],1)):
        c,nb,nc,rb,cw,cr,ao=wood(I); c=srgb8(c); T=(lambda a:a) if not up else (lambda a:np.swapaxes(a,0,1))
        if up: nb,nc=[np.dstack([255-m[...,1],255-m[...,0],m[...,2]]) for m in (nb,nc)]      # upright strip: u runs down the wall, v runs against s
        c,nb,nc=T(c),T(nb),T(nc); H,W=c.shape[:2]; b=np.s_[p['r']:p['r']+H,p['c']-(8 if p is PS[0] or p is PS[1] else 0)*0:p['c']+W]; C[b]=c; NB[b]=nb; NC[b]=nc; R[b]=np.dstack([u8(T(ao)),u8(T(rb)),u8(T(I.me))]); K[b]=np.dstack([u8(T(cw)),u8(T(cr)),np.zeros((H,W),np.uint8)]); say('wood',I.kind,c.shape[:2])
    half=lambda a:cv2.resize(a,(AT//2,AT//2),interpolation=cv2.INTER_AREA); P=[cv2.IMWRITE_PNG_COMPRESSION,3]
    cv2.imwrite(TEX+'maple_color.jpg',C[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,95,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]); cv2.imwrite(TEX+'maple_normal.png',NB[...,::-1],P); cv2.imwrite(TEX+'maple_coat_normal.png',NC[...,::-1],P); cv2.imwrite(TEX+'maple_orm.png',half(R)[...,::-1],P); cv2.imwrite(TEX+'maple_coat.png',half(K)[...,::-1],P); say('wood atlas saved')
# ---- metal: two 1024 atlases. A = posts and bushings (150 px/cm), B = buttons, gear housings, shafts, string tree
AM=1024; DA,DB=150.,104.; HP=1.10; FLOOR,SLOT,HOLE=.68,.155,.10; BA,BB_=.83,.64                 # post height, slot floor (above the face), slot width, centre hole, button half sizes
NICK,NTAR,BRASS=lin(232,227,218),lin(196,187,170),lin(212,190,152); STEEL,STAR=lin(226,223,217),lin(188,181,169)
def cellA(i): return (i%2)*512,(i//2)*341
def cellB(i): return (i%4)*247,(i//4)*177
def metal(seed,u,v,D,ew=0.,cv=0.,steel=False,per=0.,gloss=.19,scr=11.,fp=None,h0=0.,rust=0.,lathe=0.):      # u, v surface cm; ew convex wear 0..1; cv crevice 0..1 -> colour, normal, roughness, metalness, occlusion
    u,v=np.broadcast_arrays(np.asarray(u,F),np.asarray(v,F)); sh=u.shape; r=np.random.default_rng(seed); n=lambda k,a,b=None,amp=1.:N(seed*40+k,u,v,a,b,amp,None,per); A,B,C=n(0,.62,.5),n(1,.21),n(2,.07); f=.62*A+.42*B+.25*C; g=n(3,.022)
    t=np.clip(ss(-.2,2.4,f+1.5*cv)*.62+.10*cv,0,1); c0,c1,c2=(STEEL,STAR,lin(204,202,198)) if steel else (NICK,NTAR,BRASS); col=mix(c0,c1,t[...,None]); W=ss(.60,.92,ew+.10*B+.10*C+.05*g); col=mix(col,c2*(.80+.10*C[...,None]),W[...,None]*(.45 if not steel else .4))
    s1=hairs(sh,r,int(np.prod(sh)/D/D*scr),D,(.05,.95),.0020,(.25,1),curl=.004); s2=hairs(sh,r,int(np.prod(sh)/D/D*scr*1.6),D,(.03,.4),.0011,(.1,.6),curl=.002); sc=np.maximum(s1,s2); smud=ss(.1,1.7,n(4,.8,.45)+.5*n(5,.16))
    pit=ss(2.05,2.9,n(6,.017))*ss(-.2,1.1,n(7,.45)+.9*cv+.5*ew); R=ss(.55,1.35,.55*n(8,.34)+.50*n(9,.085)+.28*g+1.25*cv+.35*ew+rust-1.62); rg=.5+.35*n(10,.03)+.25*n(11,.011); dt=ss(.38,.95,cv+.13*C+.05*g)
    col*=1-.05*smud[...,None]-.30*pit[...,None]; col=mix(col,mix(lin(56,30,16),lin(110,60,28),np.clip(rg,0,1)[...,None]),(R*.92)[...,None]); col=mix(col,mix(lin(40,31,23),lin(78,64,48),np.clip(.4+.3*C,0,1)[...,None]),(dt*.88)[...,None])
    hz=min(1.,gloss/.17); ro=gloss+hz*(.10*t+.05*smud+.012*A)+.06*W+.055*sc+.25*pit; me=1-.92*np.maximum(R,0)
    if fp is not None: q,m=fp; ro=ro+.085*q+.055*m; col*=1-.045*q[...,None]
    ro=mix(ro,.86,R); ro=mix(ro,.80,dt); me=me*(1-.95*dt); h=.00050*n(12,.34)+.00010*n(13,.09)-.00040*sc-.0018*pit+.0020*R*rg-.0008*W+.0010*dt*g+h0+lathe; ao=1-.55*ss(.2,1.,cv)-.3*pit
    gx,gy=slopes(np.asarray(h,F),D); return np.clip(col,0,1),nmap(gx,gy),np.clip(ro,.03,.95),np.clip(me,0,1),np.clip(ao,.1,1)
class Atlas:
    def __init__(s): s.C=np.zeros((AM,AM,3),np.uint8)+np.array([150,140,122],np.uint8); s.N=np.zeros((AM,AM,3),np.uint8); s.N[:]=(128,128,255); s.R=np.zeros((AM,AM,3),np.uint8); s.R[:]=(255,90,255)
    def put(s,c,r,m): col,nr,ro,me,ao=m; H,W=ro.shape; b=np.s_[r:r+H,c:c+W]; s.C[b]=srgb8(col); s.N[b]=nr; s.R[b]=np.dstack([u8(ao),u8(ro),u8(me)])
    def save(s,name): P=[cv2.IMWRITE_PNG_COMPRESSION,3]; cv2.imwrite(TEX+name+'_color.jpg',s.C[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,95,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]); cv2.imwrite(TEX+name+'_normal.png',s.N[...,::-1],P); cv2.imwrite(TEX+name+'_orm.png',s.R[...,::-1],P); say('painted',name)
def win(W,H,D,u0=None,v0=None): return ((np.arange(W,dtype=F)+.5)/D-(W/2/D if u0 is None else -u0))[None].repeat(H,0),((H/2/D if v0 is None else v0)-(np.arange(H,dtype=F)+.5)/D)[:,None].repeat(W,1)       # pixel window -> cm, centred or from a corner
def paint_metal():
    at=Atlas()
    for i in range(6):
        cx,cy=cellA(i); C=2*math.pi*.30; r_=STR_R[i]; zt=FLOOR-r_*1.15-.02; zl=zt-6.12*r_          # lowest and top turn of the string on this post
        u,z=win(295,175,DA,-6/DA,1.045+6/DA); th=(u/C*360)%360; da=np.minimum(np.abs((th+90)%180-90),180); sd=np.abs(da-15)*rad(1)*.30; up=ss(.655,.685,z); ew=np.maximum(np.exp(-((1.05-z)/.035)**2)*.75,up*np.exp(-(sd/.022)**2)*.72); wrap=ss(zl-r_*1.7,zl-r_*.6,z)*ss(zt+r_*1.7,zt+r_*.6,z); cv=np.maximum(np.exp(-np.maximum(z-.13,0)/.055)*.95,.36*wrap); lt=.00016*N(900+i,u,z,3,.006,1,None,C)+.00020*N(910+i,u,z,2,.017,1,None,C)
        at.put(cx+4,cy+4,metal(20+i,u,z,DA,ew,cv,True,C,.20,9.,None,0,.10,lt))
        x,y=win(205,205,DA); q=np.hypot(x,y); a=q-.325; ew=.40*np.exp(-((a-.060)/.03)**2)+.45*np.exp(-((a-.175)/.040)**2); cv=np.maximum(ss(.035,-.01,a),ss(.235,.290,a)); g=.00016*np.sin(q*2*math.pi/.021+N(930+i,x,y,.4)*1.2)*np.clip(.5+.4*N(931+i,x,y,.3),0,1); at.put(cx+302,cy+4,metal(30+i,x,y,DA,ew,cv,False,0,.085,12.,None,0,.0,g))
        x,y=win(101,101,DA); q=np.hypot(x,y); ey=np.abs(y)-SLOT/2; ew=np.maximum(np.exp(-((q-.272)/.028)**2)*.8,np.exp(-(ey/.022)**2)*.65); g=.00022*N(940+i,q,q*0+i,.0075)+.00012*N(950+i,q,q*0+i,.02); at.put(cx+4,cy+190,metal(40+i,x,y,DA,ew,ss(.0,-.03,ey)*.9,True,0,.19,16.,None,0,.12,g))
        for k in (0,1): x,z=win(97,72,DA,None,HP+.02); at.put(cx+113+k*103,cy+190,metal(50+i*2+k,x,z,DA,np.exp(-((HP-z)/.022)**2)*.7,ss(FLOOR+.20,FLOOR+.0,z)*.95,True,0,.30,9.,None,0,.22))
        x,z=win(24,24,DA); at.put(cx+4,cy+300,metal(65+i,x,z,DA,0,np.ones_like(x),True))
    at.save('post'); at=Atlas()
    for i in range(6):
        for k in (0,1):
            c,r=cellB(i*2+k); x,y=win(241,171,DB); q=(np.abs(x/(BA*(1+.06*y/BB_)))**2.25+np.abs(y/BB_)**2.25)**(1/2.25); q=np.minimum(q,1.18); an=np.arctan2(y/BB_,x/BA); m=.40+.30*N(960+i,np.cos(an),np.sin(an),.5)+.12*N(961+i,x,y,.12); ew=np.exp(-((q-1.0)/.055)**2)*np.clip(m+.18,0,1)+.30*np.exp(-((q-.86)/.10)**2)*np.clip(m,0,1); cv=np.maximum(np.exp(-np.maximum(np.hypot(x,(y+BB_)*1.2)-.26,0)/.07)*.85,0); g=np.random.default_rng(970+i*2+k); 
            sm=-.0016*np.exp(-((q-1.075)/.008)**2)                             # the seam where the two pressed halves meet
            at.put(c+2,r+2,metal(80+i*2+k,x,y,DB,ew,cv,False,0,.032,5.,None,sm,-.25))
        x,y=win(147,157,40.); q=np.maximum(np.abs(x)-.45,np.abs(y)-.57); ew=.55*np.exp(-((q-.24)/.05)**2); cv=np.exp(-((q-.86)/.06)**2)*.8+ss(1.28,1.36,q)*.6; at.put(6+i*152,536,metal(110+i,x,y,40.,ew,cv,False,0,.27,5.,None,0,.12))
        C=2*math.pi*.155; u,v=win(104+12,110,DB,-6/DB,1.76); cv=.7*np.exp(-((v-1.102)/.018)**2)+.7*np.exp(-((v-1.190)/.018)**2)+.45*ss(1.52,1.60,v); ew=.5*np.exp(-((np.abs(v-1.145)-.022)/.012)**2); at.put(4+i*118,700,metal(120+i,u,v,DB,ew,cv,True,C,.09,8.,None,0,-.1,.00015*N(990+i,u,v,2,.008,1,None,C)))
    x,y=win(160,160,110.); q=np.minimum(.285-np.abs(x),.66-np.abs(y)); k_=metal(131,x,y,110.,.75*np.exp(-(np.maximum(q,0)/.030)**2),.7*np.exp(-np.maximum(np.hypot(x,y)-.19,0)/.05),True,0,.30,14.,None,0,.25); W=ss(.55,.95,np.exp(-(np.maximum(q,0)/.022)**2)+.12*N(996,x,y,.09)); at.put(716,700,(mix(k_[0]*np.array([.050,.047,.044],F),k_[0]*.36,W[...,None]),k_[1],np.clip(k_[2]+.06*(1-W),0,1),k_[3],k_[4]))
    x,y=win(66,66,120.); q=np.hypot(x,y); ey=np.abs(y)-.034; at.put(880,700,metal(132,x,y,120.,np.maximum(np.exp(-((q-.225)/.03)**2)*.6,np.exp(-(ey/.02)**2)*.8),ss(.0,-.02,ey),True,0,.22,18.,None,0,.18)); x,y=win(66,66,150.); ey=np.minimum(np.abs(y)-.02,np.abs(x)-.02); q=np.hypot(x,y); at.put(880,770,metal(133,x,y,150.,np.exp(-(ey/.02)**2)*.6,np.maximum(ss(.0,-.012,ey)*(q<.10),0),True,0,.28,10.,None,-.02*ss(.004,-.004,ey)*(q<.10),.22))
    x,y=win(1024,150,120.); at.put(0,870,metal(134,x,y,120.,0,.12,False,0,.24,8.,None,0,.05)); at.save('nickel')
def paint_string():                                                          # nickel winding: 64 turns by 128 px round, the turns run as a true helix
    H,W=1024,128; v=(1-(np.arange(H,dtype=F)+.5)/H)[:,None].repeat(W,1)*64; u=((np.arange(W,dtype=F)+.5)/W)[None].repeat(H,0); k=v+u; f=k-np.floor(k); x=2*f-1; prof=np.sqrt(np.maximum(1-x*x*.985,0)); px=16.; r=np.random.default_rng(77); g=r.standard_normal((H//4,W//4)).astype(F); B=lambda s:cv2.GaussianBlur(np.tile(g,(3,3)),(0,0),s)[H//4:H//2,W//4:W//2]; up=lambda a:cv2.resize(np.pad(a,1,mode='wrap'),None,fx=4,fy=4,interpolation=cv2.INTER_CUBIC)[4:-4,4:-4]; n1=up(B(5)); n1/=n1.std(); n2=up(B(1.2)); n2/=n2.std()
    s=np.random.default_rng(78).standard_normal((H,W)).astype(F); hh=prof*px*.5+.10*n2; hp=np.pad(hh,4,mode='wrap'); gx=cv2.Sobel(hp,cv2.CV_32F,1,0,ksize=3)[4:-4,4:-4]/8; gy=-cv2.Sobel(hp,cv2.CV_32F,0,1,ksize=3)[4:-4,4:-4]/8; val=ss(.62,.12,prof); t=np.clip(.35+.25*n1+.12*n2,0,1); col=mix(np.array([.66,.62,.56],F),np.array([.40,.325,.235],F),(.75*t)[...,None])*(1+.03*s[...,None]); col=mix(col,lin(38,30,23),(val*.93)[...,None]); ro=.25+.12*t+.35*val+.02*n2; me=1-.8*val; ao=1-.65*val
    P=[cv2.IMWRITE_PNG_COMPRESSION,3]; cv2.imwrite(TEX+'wound_color.png',srgb8(col)[...,::-1],P); cv2.imwrite(TEX+'wound_normal.png',nmap(gx*.45,gy,1.35)[...,::-1],P); cv2.imwrite(TEX+'wound_orm.png',np.dstack([u8(me),u8(ro),u8(ao)]),P); say('painted string')
def paint(force=False):
    src=open(os.path.abspath(__file__)).read(); src=src[src.index('# ==== '+'SHAPE'):src.index('# ==== '+'BUILD')]; key=hashlib.md5(src.encode()+(NK['key'] if NK else b'')).hexdigest(); f=TEX+'key.txt'; os.makedirs(os.path.dirname(TEX),exist_ok=True)
    if not force and os.path.exists(f) and open(f).read()==key and all(os.path.exists(TEX+n) for n in ('maple_color.jpg','maple_normal.png','maple_coat_normal.png','maple_orm.png','maple_coat.png','post_color.jpg','post_normal.png','post_orm.png','nickel_color.jpg','nickel_normal.png','nickel_orm.png','wound_color.png','wound_normal.png','wound_orm.png')): say('textures cached'); return
    paint_metal(); paint_string(); paint_wood(); open(f,'w').write(key)
# ==== BUILD =====================================================================================================================================
class MB:                                                                    # mesh builder: shared vertices, one uv per corner, a material per face
    def __init__(s): s.V=[]; s.n=0; s.P=[]; s.fix=[]
    def verts(s,V,nrm=None): V=np.asarray(V,float).reshape(-1,3); a=s.n; s.V.append(V); s.n+=len(V); s.fix.append(np.full(V.shape,np.nan) if nrm is None else np.asarray(nrm,float).reshape(-1,3)); return a
    def poly(s,I,UV,mat=0): I=np.asarray(I,np.int64); I=I.reshape(-1,I.shape[-1]); s.P.append((I,np.asarray(UV,float).reshape(I.shape+(2,)),mat))
    def tris(s): return sum(len(I)*(I.shape[1]-2) for I,_,_ in s.P)
    def object(s,name,mats):
        import bpy; V=np.vstack(s.V); fx=np.vstack(s.fix); Nn=np.zeros_like(V)
        for I,_,_ in s.P:                                                    # area-weighted vertex normals keep flats flat and let the bevels roll
            for k in range(1,I.shape[1]-1): c=np.cross(V[I[:,k]]-V[I[:,0]],V[I[:,k+1]]-V[I[:,0]]); [np.add.at(Nn,I[:,q],c) for q in range(I.shape[1])]
        Nn/=np.maximum(np.linalg.norm(Nn,axis=1),1e-12)[:,None]; q=~np.isnan(fx[:,0]); Nn[q]=fx[q]; me=bpy.data.meshes.new(name); lv=np.concatenate([I.ravel() for I,_,_ in s.P]); lt=np.concatenate([np.full(len(I),I.shape[1]) for I,_,_ in s.P]); ls=np.r_[0,np.cumsum(lt)[:-1]]
        me.vertices.add(len(V)); me.vertices.foreach_set('co',V.astype(np.float32).ravel()); me.loops.add(len(lv)); me.loops.foreach_set('vertex_index',lv.astype(np.int32)); me.polygons.add(len(lt)); me.polygons.foreach_set('loop_start',ls.astype(np.int32)); me.polygons.foreach_set('material_index',np.concatenate([np.full(len(I),m) for I,_,m in s.P]).astype(np.int32)); me.update(calc_edges=True)
        l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',np.concatenate([U.reshape(-1,2) for _,U,_ in s.P]).astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth',np.ones(len(lt),bool)); me.normals_split_custom_set_from_vertices([tuple(v) for v in Nn])
        for m in mats: me.materials.append(m)
        assert not me.validate(verbose=False,clean_customdata=False),name; o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def uvA(c,r): return np.stack(np.broadcast_arrays(np.asarray(c,float)/AM,1-np.asarray(r,float)/AM),-1)
class Fr:                                                                    # a local frame: origin and axes
    def __init__(s,o,x,y,z): s.o=np.array(o,float); s.R=np.stack([x,y,z],1).astype(float)
    def __call__(s,P): return np.asarray(P,float)@s.R.T+s.o
    def sub(s,o,R): f=Fr((0,0,0),(1,0,0),(0,1,0),(0,0,1)); f.R=s.R@R; f.o=s(np.array(o,float)[None])[0]; return f
def rot(ax,a): c,s=math.cos(a),math.sin(a); return np.array({'z':[[c,-s,0],[s,c,0],[0,0,1]],'y':[[c,0,s],[0,1,0],[-s,0,c]],'x':[[1,0,0],[0,c,-s],[0,s,c]]}[ax])
ALONG_Y=np.array([[0,0,1.],[1,0,0],[0,1,0]]).T                                # turns the lathe axis (z) into local y:  x->z, y->x, z->y
def lathe(mb,prof,seg,fr,uv,mat=0,a0=0.):                                     # profile (radius, height), outside going up; uv(j, theta) -> atlas uv
    r=np.array([p[0] for p in prof],float); z=np.array([p[1] for p in prof],float); th=np.arange(seg+1)*2*math.pi/seg; ids=[]
    for j in range(len(r)): 
        if r[j]<1e-9: ids.append(np.full(seg+1,mb.verts(fr([[0,0,z[j]]]))))
        else: b=mb.verts(fr(np.stack([r[j]*np.cos(th[:-1]+a0),r[j]*np.sin(th[:-1]+a0),np.full(seg,z[j])],1))); ids.append(np.r_[b+np.arange(seg),b])
    for j in range(len(r)-1):
        A,B=ids[j],ids[j+1]; ua,ub=uv(j,th),uv(j+1,th)
        if r[j]<1e-9: mb.poly(np.stack([A[:-1],B[1:],B[:-1]],1),np.stack([(ua[:-1]+ua[1:])/2,ub[1:],ub[:-1]],1),mat)
        elif r[j+1]<1e-9: mb.poly(np.stack([A[:-1],A[1:],B[:-1]],1),np.stack([ua[:-1],ua[1:],(ub[:-1]+ub[1:])/2],1),mat)
        else: mb.poly(np.stack([A[:-1],A[1:],B[1:],B[:-1]],1),np.stack([ua[:-1],ua[1:],ub[1:],ub[:-1]],1),mat)
def prongs(mb,prof,w,hole,fr,uv_arc,uv_wall,uv_cap,seg=14,mat=0,ch=.012):      # the two halves above a slot; prof (radius, height, inset of the slot face)
    for side in (0,1):
        R=rot('z',math.pi*side); rows=[]
        for r,z,ci in prof:
            hw=w/2+ci; c=math.sqrt(max(r*r-hw*hw,1e-6)); d=min(ch,c*.3); a=math.asin(min(hw/r,1))+d/r; t=np.linspace(a,math.pi-a,seg+1); P=[(r*math.cos(q),r*math.sin(q)) for q in t]; k=len(P); P.append((-(c-d),hw))
            if hole: hr=hole+ci; b=math.asin(min(1,hw/hr)); P+=[(hr*math.cos(q),hr*math.sin(q)) for q in np.linspace(math.pi-b,b,5)]
            P.append((c-d,hw)); rows.append(np.array([(x,y,z) for x,y in P]))
        n=len(rows[0]); ids=[mb.verts(fr(q@R.T))+np.arange(n) for q in rows]; J=np.arange(n); K=(J+1)%n
        for j in range(len(rows)-1):
            A,B=rows[j]@R.T,rows[j+1]@R.T
            for sel,f in ((J<k,lambda P:uv_arc(P,j)),((J>=k)&(J<n-1),lambda P:uv_wall(side,P))):
                q=J[sel]; e=K[sel]; mb.poly(np.stack([ids[j][q],ids[j][e],ids[j+1][e],ids[j+1][q]],1),np.stack([f(A[q]),f(A[e]),f(B[e]),f(B[q])],1),mat)
            mb.poly([[ids[j][n-1],ids[j][0],ids[j+1][0],ids[j+1][n-1]]],np.stack([uv_wall(side,A[[n-1]]),uv_wall(side,A[[0]]),uv_wall(side,B[[0]]),uv_wall(side,B[[n-1]])],1),mat)
        T=rows[-1]; c=T.mean(0)+np.array([0,.02,0]); c[2]=T[0,2]; m=mb.verts(fr((c[None]@R.T))); TT=T@R.T; mb.poly(np.stack([np.full(n,m),ids[-1][J],ids[-1][K]],1),np.stack([np.repeat(uv_cap(c[None]@R.T),n,0),uv_cap(TT[J]),uv_cap(TT[K])],1),mat)
def loft(mb,rings,fr,uv,mat=0,flip=False):                                    # closed rings of equal size, the last one is capped with a fan
    ids=[mb.verts(fr(q))+np.arange(len(q)) for q in rings]; n=len(rings[0]); J=np.arange(n); K=(J+1)%n; o=(lambda *a:a[::-1]) if flip else (lambda *a:a)
    for j in range(len(rings)-1): U=[uv(j),uv(j+1)]; mb.poly(np.stack(o(ids[j][J],ids[j][K],ids[j+1][K],ids[j+1][J]),1),np.stack(o(U[0][J],U[0][K],U[1][K],U[1][J]),1),mat)
    m=mb.verts(fr(rings[-1].mean(0)[None])); u=uv(len(rings)-1); mb.poly(np.stack(o(np.full(n,m),ids[-1][J],ids[-1][K]),1),np.stack(o(np.repeat(u.mean(0)[None],n,0),u[J],u[K]),1),mat)
# ---- tuners
WAIST=[(.300,-.05),(.300,.16),(.296,.20),(.284,.27),(.275,.35),(.272,.43),(.275,.51),(.283,.59),(.289,.64),(.2905,.657)]; post_r=lambda h: float(np.interp(h,[z for _,z in WAIST],[r for r,_ in WAIST]))
TWIST=[35,-40,62,10,-60,45]; TURN=[-20,-23,-18,-21,-24,-19]                       # how far past three turns each string runs to its slot; how each button happens to stand (degrees)
AC=math.asin(SLOT/2/.2965)
def lead(i):                                                                 # where string i touches its post: start point, direction, contact point, contact angle, height, turns, slot angle
    r=STR_R[i]; c=np.array(POST[i]); zt=FLOOR-1.15*r-.02; n=(1080+TWIST[i]-75)/360; zl=zt-2.05*r*n; R=post_r(zl)+r; p=np.array([SC,string_y(i,SC)]); d=c-p; L=np.hypot(*d); g=math.atan2(d[1],d[0])-math.asin(R/L); q=p+np.array([math.cos(g),math.sin(g)])*math.sqrt(L*L-R*R); at=g-math.pi/2; return p,g,q,at,zl,zt,at+rad(1080+TWIST[i])
def tuner(i,mats):
    mb=MB(); x=np.array([math.cos(ROW),math.sin(ROW),0]); y=np.array([-x[1],x[0],0]); fr=Fr((*POST[i],FACE),x,y,(0,0,1)); cx,cy=cellA(i); C=2*math.pi*.30; sl=lead(i)[6]+AC; fp=Fr((*POST[i],FACE+(.012,-.010,.004,.014,-.012,.006)[i]),(math.cos(sl),math.sin(sl),0),(-math.sin(sl),math.cos(sl),0),(0,0,1)).sub((0,0,0),rot('x',rad((.5,-.4,.6,-.6,.3,-.5)[i]))@rot('y',rad((-.4,.6,.3,-.5,-.6,.4)[i])))
    strip=lambda th,z: uvA(cx+10+th*.30*DA,cy+10+(1.045-np.asarray(z))*DA); disc=lambda c,r,D,P: uvA(c+P[...,0]*D,r-P[...,1]*D); dark=lambda th: uvA(cx+16+5*np.cos(th),cy+312-5*np.sin(th))
    pr=WAIST+[(.284,.668),(.284,FLOOR)]; pr2=pr+[(HOLE+.004,FLOOR),(HOLE-.004,FLOOR-.012),(HOLE-.006,.32),(0,.32)]; lathe(mb,pr2,40,fp,lambda j,th: strip(th,pr2[j][1]) if j<len(pr) else dark(th))
    top=[(.2905,.655,0),(.2965,.72,0),(.300,.79,0),(.300,1.040,0),(.2975,1.066,.003),(.289,1.086,.010),(.272,1.097,.019),(.262,HP,.024)]; prongs(mb,top,SLOT,HOLE,fp,lambda P,j: strip(np.arctan2(P[:,1],P[:,0])%(2*math.pi),P[:,2]) if j<3 else disc(cx+54.5,cy+240.5,DA,P*(1+.13*ss(1.10,1.04,P[:,2]))[:,None]),lambda k,P: uvA(cx+113+k*103+48.5+P[:,0]*DA,cy+190+(HP+.02-P[:,2])*DA),lambda P: disc(cx+54.5,cy+240.5,DA,P),16)
    b=[(.326,-.10),(.326,.10),(.330,.128),(.341,.146),(.360,.155),(.392,.153),(.428,.143),(.460,.124),(.484,.096),(.497,.062),(.501,.028),(.501,-.03)][::-1]; b=[(.326+(r-.326)*.851,z) for r,z in b]; a=np.r_[0,np.cumsum([math.hypot(p[0]-q[0],p[1]-q[1]) for p,q in zip(b[::-1][1:-1],b[::-1][2:])])]; a=np.r_[-.05,a][::-1]
    lathe(mb,b,48,fr,lambda j,th: uvA(cx+404.5+(.325+a[j])*DA*np.cos(th),cy+106.5-(.325+a[j])*DA*np.sin(th)))
    # gear housing on the back: a stamped cover on a flange, the worm tube pressed into it, two screws
    def rr(hw,hh,r,z,cy_=-.44): return np.array([(sx*(hw-r)+r*math.cos(t),cy_+sy*(hh-r)+r*math.sin(t),z) for (sx,sy,a) in ((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)) for t in np.radians(a+np.linspace(0,90,6))])
    Z=BACK-FACE; H_=[(1.155,1.06,.24,-.0),(1.16,1.065,.24,-.052),(1.14,1.045,.23,-.074),(.875,.910,.33,-.080),(.842,.877,.31,-.098),(.820,.855,.30,-.145),(.803,.838,.29,-.40),(.795,.830,.29,-.60),(.775,.810,.28,-.70),(.725,.760,.24,-.758),(.62,.655,.17,-.778)]; R_=[rr(a,b_,r,Z+z) for a,b_,r,z in H_]; ext=[1.90,1.85,1.82,1.52,1.47,1.42,1.165,.965,.86,.785,.68]
    hu=lambda j: uvA(6+i*152+73.5+40*R_[j][:,0]*(ext[j]/H_[j][0]),536+78.5-40*(R_[j][:,1]+.44)*(ext[j]+.04)/H_[j][1]); loft(mb,R_,fr,hu,1,True)
    gen=lambda th,h,o=0.: uvA(512+(-3.6+i*1.2+np.asarray(th)*.17)*120,945-(np.asarray(h)*.5+o)*120); ax=fr.sub((.42,0,Z-.42),ALONG_Y); w=[(0,-.80),(.13,-.795),(.215,-.76),(.255,-.69),(.262,-.6),(.262,.84),(.255,.885),(.232,.905),(.12,.908)]; lathe(mb,w,20,ax,lambda j,th: gen(th,w[j][1]),1)
    for sx,sy in ((-1.005,-1.33),(1.005,-1.33),(-1.005,.45)): h=[(0,-.078),(.06,-.074),(.105,-.058),(.128,-.03),(.13,.0)]; f=fr.sub((sx,sy,Z-.072),rot('z',i*1.7+sx)); lathe(mb,h,16,f,lambda j,th: uvA(913+h[j][0]*150*np.cos(th),803-h[j][0]*150*np.sin(th)),1)
    s=[(.114,.80),(.114,1.090),(.122,1.098),(.150,1.104),(.162,1.116),(.166,1.130),(.166,1.158),(.162,1.172),(.150,1.184),(.120,1.190),(.106,1.200),(.103,1.25),(.103,1.44),(.108,1.49),(.124,1.535),(.150,1.575),(.165,1.62)]; lathe(mb,s,24,ax,lambda j,th: uvA(10+i*118+np.asarray(th)*.155*DB,700+(1.76-s[j][1])*DB),1)
    # the oval button: two pressed halves, soft crown, rim folded over
    f=fr.sub((.42,1.545+BB_,Z-.42),rot('y',rad(TURN[i]))); seg=48; t=np.arange(seg)*2*math.pi/seg; sp=lambda v:np.sign(v)*np.abs(v)**(2/2.25); q=np.array([0,.26,.47,.64,.775,.875,.94,.978,.996,1.0]); hz=.275*np.maximum(1-q**2.6,0)**(1/1.9); ux,uy=sp(np.cos(t)),sp(np.sin(t)); rim=None; J=np.arange(seg); K=(J+1)%seg
    for k in (0,1):
        c,r=cellB(i*2+k); g=1-2*k; pts=lambda j: np.stack([BA*q[j]*ux*(1+.06*uy*q[j]),BB_*q[j]*uy,np.full(seg,g*hz[j])],1); uv=lambda j: uvA(c+122.5+DB*BA*q[j]*(1+.085*ss(.7,1,q[j]))*ux*(1+.06*uy*q[j]),r+87.5-DB*BB_*q[j]*(1+.11*ss(.7,1,q[j]))*uy); ce=mb.verts(f([[0,0,g*hz[0]]])); prev=np.full(seg,ce); up=np.repeat(uvA([c+122.5],[r+87.5]),seg,0); o=(lambda *a:a) if k==0 else (lambda *a:a[::-1])
        for j in range(1,len(q)):
            if j==len(q)-1 and rim is not None: cur=rim
            else: cur=mb.verts(f(pts(j)))+J
            if j==len(q)-1: rim=cur
            u1=uv(j)
            if j==1: mb.poly(np.stack(o(prev[J],cur[J],cur[K]),1),np.stack(o(up[J],u1[J],u1[K]),1),1)
            else: mb.poly(np.stack(o(prev[J],cur[J],cur[K],prev[K]),1),np.stack(o(up[J],u1[J],u1[K],up[K]),1),1)
            prev,up=cur,u1
    return mb.object(f'tuner_{i}',mats),mb.tris()
GUIDE=(np.array([0,.09,.15,.21,.275,.343,.405,.455,.50,.545,.585]),np.array([.243,.244,.262,.318,.380,.400,.378,.324,.294,.300,.330]))      # |y| -> height of the clip's middle surface
def tree(mats):
    from scipy.interpolate import PchipInterpolator as PI
    mb=MB(); fr=Fr((*TREE,FACE),(1,0,0),(0,1,0),(0,0,1)); f=PI(*GUIDE); dk=lambda x,y: uvA(796+np.asarray(x)*110,780-np.asarray(y)*110); s=[(.150,-.02),(.150,.012),(.138,.022),(.128,.034),(.128,.222),(0,.222)]; lathe(mb,s,24,fr,lambda j,th: dk(.10*np.cos(th),s[j][1]-.1+.03*np.sin(th)))
    y=np.linspace(-.585,.585,53); z=f(np.abs(y)); dz=np.gradient(z,y); l=np.hypot(1,dz); ny,nz=-dz/l,1/l; hw=.200+.075*ss(.10,.32,np.abs(y))-.030*ss(.50,.585,np.abs(y)); t=.026; b=.013; arc=np.r_[0,np.cumsum(np.hypot(np.diff(y),np.diff(z)))]; arc-=arc[-1]/2; rings=[]; uv=[]
    for k in range(len(y)):
        q=.45 if k in (0,len(y)-1) else 1.; h,w=t*q,hw[k]-(b if q<1 else 0); L=[(-w+b,h),(w-b,h),(w,h-b*q),(w,-h+b*q),(w-b,-h),(-w+b,-h),(-w,-h+b*q),(-w,h-b*q)]; rings.append(np.array([(x,y[k]+ny[k]*o,z[k]+nz[k]*o) for x,o in L])); uv.append(dk(np.array([x for x,_ in L]),np.full(8,arc[k])))
    loft(mb,rings,fr,lambda j:uv[j]); m=mb.verts(fr(rings[0].mean(0)[None])); J=np.arange(8); r0=mb.verts(fr(rings[0]))+J; mb.poly(np.stack([np.full(8,m),r0[(J+1)%8],r0[J]],1),np.repeat(uv[0].mean(0)[None],24,0).reshape(8,3,2))
    g=fr.sub((0,0,0),rot('z',rad(33))); pl=lambda P,j=0: uvA(913+P[...,0]*150,733-P[...,1]*150); b=[(.196,.255),(.196,.288),(.192,.300),(.184,.306),(0,.306)]; lathe(mb,b,36,g,lambda j,th: pl(np.stack([b[j][0]*1.05*np.cos(th),b[j][0]*1.05*np.sin(th)],-1)))
    p=[(.1915,.299,0),(.1865,.314,0),(.174,.330,.001),(.153,.344,.002),(.124,.355,.003),(.088,.362,.004),(.058,.3645,.006)]; prongs(mb,p,.054,0,g,pl,lambda k,P: uvA(913+P[:,0]*150,733-(.034+.03*(P[:,2]-.30))*120*(1-2*k)),pl,14,0,.005); return mb.object('string_tree',mats),mb.tris()
def string(i,mats):
    r=STR_R[i]; p,g,q,at,zl,zt,ac=lead(i); c=np.array(POST[i]); d=np.array([math.cos(g),math.sin(g)]); z0=string_z(i,SC); zq=FACE+zl; L=np.hypot(*(q-p)); P=[]; Rr=[]
    def add(xy,z,k=1.): P.append((xy[0],xy[1],z)); Rr.append(r*k)
    for x in (64.385,64.56,64.74): add((x,string_y(i,x)),string_z(i,x))
    ks=[(0,z0)]                                                              # height profile along the free length
    if i>3: t=TREE[0]-SC; zz=FACE+GUIDE[1].max()-.026-r; ks+=[(t-.31,zz),(t+.31,zz)]
    ks+=[(L,zq)]; kx=np.array([k[0] for k in ks]); kz=np.array([k[1] for k in ks]); u=np.unique(np.r_[.02,.05,.10,np.linspace(.35,L,9),*[k+np.array([-.16,-.10,-.05,-.02,0,.02,.05,.10,.16]) for k in kx[1:-1]],L]); u=u[(u>0)&(u<=L+1e-9)]; f=lambda v:np.interp(v,kx,kz)
    for v in u: add(p+d*v,np.mean([f(np.clip(v+e,0,L)) for e in (-.08,-.05,-.02,0,.02,.05,.08)]) if v>.16 and v<L-.1 else f(v))
    A=ac-at; n=int(math.degrees(A)/(13 if i<3 else 15)); climb=rad(75)
    for k in range(1,n+1):                                                   # three neat turns, one on top of the other, then up to the slot
        a=A*k/n; h=zl+(zt-zl)*min(a/(A-climb),1); w=float(ss(0,1,(a-(A-climb))/climb)); h=h+(FLOOR+1.03*r-zt)*w; R=max(post_r(min(h,.657)) if h<.657 else .2965,.0)+r*1.01; add(c+R*np.array([math.cos(at+a),math.sin(at+a)]),FACE+h)
    co=c+.2965*np.array([math.cos(ac),math.sin(ac)]); sl=ac+AC; es=np.array([math.cos(sl),math.sin(sl)]); m=7; hs=FACE+FLOOR+1.03*r
    for k in range(1,m+1): a=ac+(sl+math.pi/2-ac)*k/m; add(co+1.03*r*np.array([math.cos(a),math.sin(a)]),hs)          # round the corner of the slot
    e=co+1.03*r*np.array([-es[1],es[0]]); x0=(e-c)@es; lat=(e-c)-es*x0; ro=.035+.7*r
    for v in np.linspace(x0,ro,4)[1:]: add(c+lat+es*v,hs)
    for k in range(1,6): a=math.pi/2*k/5; add(c+lat*(1-.35*k/5)+es*(ro-ro*math.sin(a)),hs-ro*(1-math.cos(a)))
    add(c+lat*.65+es*0,hs-ro-.18)
    P=np.array(P); Rr=np.array(Rr); seg=14 if i<3 else 10; T=np.gradient(P,axis=0); T/=np.linalg.norm(T,axis=1)[:,None]; mb=MB(); up=np.array([0,0,1.]); a=np.cross(T[0],up); a/=np.linalg.norm(a); th=np.arange(seg+1)*2*math.pi/seg; s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(P,axis=0),axis=1))]; pitch=(.0400,.0310,.0225,.03,.03,.03)[i]; ids=[]; U=[]
    for k in range(len(P)):
        a=a-T[k]*(a@T[k]); a/=np.linalg.norm(a); b=np.cross(T[k],a); o=np.outer(np.cos(th[:-1]),a)+np.outer(np.sin(th[:-1]),b); v=mb.verts(P[k]+o*Rr[k],o); ids.append(np.r_[v+np.arange(seg),v]); U.append(np.stack([th/(2*math.pi),np.full(seg+1,s[k]/(64*pitch))],1))
    for k in range(len(P)-1): mb.poly(np.stack([ids[k][:-1],ids[k][1:],ids[k+1][1:],ids[k+1][:-1]],1),np.stack([U[k][:-1],U[k][1:],U[k+1][1:],U[k+1][:-1]],1))
    mb.poly([ids[-1][:-1]],U[-1][:-1]); mb.poly([ids[0][:-1][::-1]],U[0][:-1][::-1]); return mb.object(f'string_after_{i}',mats),mb.tris()
# ---- the wooden head
def stations():                                                              # denser where the outline bends, near the neck and around the dings
    d=np.gradient(OP,axis=0); a=np.unwrap(np.arctan2(d[:,1],d[:,0])); k=np.abs(np.gradient(a)/np.maximum(np.gradient(OS),1e-6)); k=np.maximum(k,1e-3); ds=np.clip(np.sqrt(.008/k),.05,.42); ds=np.minimum(ds,np.where(OP[:,0]<68.7,.15,9)); ds=np.minimum(ds,np.where(OP[:,0]<65.6,.05,9))
    for s0,t0,ru,rv,dp,b in EDGE: ds=np.minimum(ds,np.where(np.abs(OS-s0)<ru*1.3,ru/4.5,9))
    from scipy.ndimage import minimum_filter1d; ds=cv2.blur(minimum_filter1d(ds,25).astype(np.float64).reshape(1,-1),(25,1)).ravel(); out=[]
    for a,b in ((0,IC1),(IC1,IC2),(IC2,len(OP)-1)): c=np.r_[0,np.cumsum(np.diff(OS[a:b+1])/ds[a:b])]; n=max(2,int(round(c[-1]))); out+=list(a+np.searchsorted(c,np.linspace(0,c[-1],n+1)[:-1]))
    n=len(OP)-1; j=[int(np.argmax(OP[:60,0]>=65.52))+k for k in (-1,0)]; j+=[n-int(np.argmax(OP[::-1][:60,0]>=65.52))+k for k in (0,1)]; return np.unique(np.r_[out,IC1,IC2,n,j].astype(int))
def wood_mesh(mats):
    from mathutils.geometry import delaunay_2d_cdt; from mathutils import Vector
    st=stations(); P,Nn,rt,rh,rv=OP[st],ON[st],RT[st][:,None],RH[st][:,None],RV[st][:,None]; Q=P-Nn*rt; phi=np.radians(np.linspace(0,90,7)); th=np.radians(np.linspace(0,90,7)); rm=RM[st][:,None]; ni=lambda z: np.where(P[:,1]>0,neck_inset(z,1),neck_inset(z,-1)) if NK else z*0; rows=[]; tb=[]; uvs=[]; za=ZA[st]; hw=HW[st]
    for a in phi: xy=Q+Nn*rt*math.sin(a); rows.append(np.c_[xy,ztop(xy[:,0],xy[:,1])-rt[:,0]*(1-math.cos(a))]); tb.append(rt[:,0]*(a-math.pi/4)); uvs.append(Q+Nn*rt*a)
    for f in (1/3,2/3): z=za-hw*f; rows.append(np.c_[P-Nn*(rm[:,0]*ni(z))[:,None],z]); tb.append(rt[:,0]*math.pi/4+hw*f)
    A=ARC[st]
    for a in th: z=BACK+rv[:,0]*(1-math.sin(a)); rows.append(np.c_[P-Nn*(rh*(1-math.cos(a))*(1-rm)+rm*ni(z)[:,None]),z]); tb.append(rt[:,0]*math.pi/4+hw+a*rv[:,0])
    G=np.stack(rows,1); TB=np.stack(tb,1); ns,nr=G.shape[:2]; gs=np.gradient(G,axis=0); gr=np.gradient(G,axis=1); NN=np.cross(gs,gr); NN/=np.maximum(np.linalg.norm(NN,axis=2),1e-12)[...,None]
    gz=lambda x,y: np.stack([-(ztop(x+.01,y)-ztop(x-.01,y))/.02,-(ztop(x,y+.01)-ztop(x,y-.01))/.02,np.ones_like(x)],-1); u=gz(G[:,0,0],G[:,0,1]); NN[:,0]=u/np.linalg.norm(u,axis=1)[:,None]; NN[:,-1]=(0,0,-1)
    H_=np.zeros((ns,nr))
    for k,(s0,t0,ru,rvv,dp,b) in enumerate(EDGE): c,s=math.cos(.2*k),math.sin(.2*k); a,b_=OS[st][:,None]-s0,TB-t0; H_+=ding(a*c+b_*s,-a*s+b_*c,0.,ru,rvv,dp)[1]
    G=G+NN*H_[...,None]; de=(.035+.34*(65.52-P[:,0]))*(P[:,0]<65.52); G[...,1]*=(1-de/2.1)[:,None]; G[...,2]=-.7+(G[...,2]+.7)*(1-de/.9)[:,None]          # the hidden start slips inside the neck
    mb=MB(); base=mb.verts(G,NN); ID=base+np.arange(ns*nr).reshape(ns,nr); fuv=lambda xy: uvw(*front_px(xy[...,0],xy[...,1])); buv=lambda xy: uvw(*back_px(xy[...,0],xy[...,1])); uvw=lambda c,r: np.stack([np.asarray(c)/AT,1-np.asarray(r)/AT],-1)
    def band(j,ua,ub,sel): a,b=sel[:-1],sel[1:]; mb.poly(np.stack([ID[a,j],ID[b,j],ID[b,j+1],ID[a,j+1]],1),np.stack([ua[:-1],ua[1:],ub[1:],ub[:-1]],1))
    al=np.arange(ns)
    for j in range(6): band(j,fuv(uvs[j]),fuv(uvs[j+1]),al)
    for k,(a,b) in enumerate(_L):
        sel=np.nonzero((st>=a)&(st<=b))[0]
        for j,(f0,f1) in zip((6,7,8),((0,1/3),(1/3,2/3),(2/3,1))): band(j,uvw(*strip_px(k,OS[st][sel],hw[sel]*f0)),uvw(*strip_px(k,OS[st][sel],hw[sel]*f1)),sel)
    I_=P-Nn*rh; low=[I_+Nn*(A*(1-a/(math.pi/2)))[:,None] for a in th]
    for j in range(6): band(9+j,buv(low[j]),buv(low[j+1]),al)
    def fill(ring,top):                                                      # Delaunay fill of the flat side: fine over the scoop, coarse elsewhere
        B=G[:,ring,:2]; close=np.stack([np.full(13,B[0,0]),np.linspace(B[-1,1],B[0,1],15)[1:-1]],1); loop=np.vstack([B,close]); r=[]
        if top: X_,Y_=np.meshgrid(np.r_[np.arange(65.42,66.1,.085),np.arange(66.1,67.3,.12)],np.arange(-2.6,3.2,.26)); r.append(np.stack([X_.ravel()+.10*np.maximum(0,1-(Y_.ravel()/2.1)**2),Y_.ravel()],1))
        X_,Y_=np.meshgrid(np.arange(67.6 if top else 65.9,83,1.15),np.arange(-4.4,3.3,.95)); r.append(np.stack([X_.ravel(),Y_.ravel()],1)); r=np.vstack(r); c=loop.astype(np.float32).reshape(-1,1,2); r=np.array([p for p in r if cv2.pointPolygonTest(c,(float(p[0]),float(p[1])),True)>.05]); pts=np.vstack([loop,r])
        co,_,fc,ov,_,_=delaunay_2d_cdt([Vector(p) for p in pts],[],[list(range(len(loop)))],1,1e-6,True); co=np.array([(v.x,v.y) for v in co]); z=ztop(co[:,0],co[:,1]) if top else np.full(len(co),BACK); n=gz(co[:,0],co[:,1]) if top else np.tile([0,0,-1.],(len(co),1)); n/=np.linalg.norm(n,axis=1)[:,None]; m=np.empty(len(co),int); new=[]
        for k in range(len(co)):
            o=[q for q in ov[k] if q<ns]
            if o: m[k]=ID[o[0],ring]
            else: new.append(k)
        new=np.array(new); m[new]=mb.verts(np.c_[co[new],z[new]],n[new])+np.arange(len(new)); T=np.array(fc); T=T if top else T[:,::-1]; e=(fuv if top else buv)(co); mb.poly(m[T],e[T])
    fill(0,True); fill(-1,False)
    E=np.vstack([G[0],G[-1][::-1]]); n=len(E); a=mb.verts(np.vstack([E,E.mean(0)[None]]),np.tile([-1.,0,0],(n+1,1))); J=np.arange(n); mb.poly(np.stack([np.full(n,a+n),a+J,a+(J+1)%n],1),np.tile(fuv(np.array([[65.5,0]])),(n,3,1))); return mb.object('headstock_wood',mats),mb.tris()
def materials():
    import bl; bpy=bl.bpy; M={}
    w=bl.mat('mat_headstock_maple',map=TEX+'maple_color.jpg',normal=TEX+'maple_normal.png',orm=TEX+'maple_orm.png',coat=1.,coat_rough=.12); nt=w.node_tree; I=nt.nodes['Principled BSDF'].inputs; I['Specular IOR Level'].default_value=.10; t=nt.nodes.new('ShaderNodeTexImage'); t.image=bl.img(TEX+'maple_coat.png',False); s=nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs['Color'],s.inputs['Color']); nt.links.new(s.outputs['Red'],I['Coat Weight']); nt.links.new(s.outputs['Green'],I['Coat Roughness'])
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=bl.img(TEX+'maple_coat_normal.png',False); n=nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs['Color'],n.inputs['Color']); nt.links.new(n.outputs['Normal'],I['Coat Normal']); M['wood']=w
    for k,n in (('post','mat_tuner_post'),('nickel','mat_tuner_nickel')): M[k]=bl.mat(n,map=TEX+k+'_color.jpg',normal=TEX+k+'_normal.png',orm=TEX+k+'_orm.png',metal=1.)
    M['wound']=bl.mat('mat_string_wound_after',map=TEX+'wound_color.png',normal=TEX+'wound_normal.png',orm=TEX+'wound_orm.png',metal=1.); M['plain']=bl.mat('mat_string_plain_after',color=(.64,.635,.62),rough=.19,metal=1.); return M
def build():
    sys.path.insert(0,ROOT+'/lib'); import bl; bl.reset(); M=materials(); n={}; n['wood']=wood_mesh([M['wood']])[1]; say('wood',n['wood']); n['tuners']=sum(tuner(i,[M['post'],M['nickel']])[1] for i in range(6)); n['tree']=tree([M['nickel']])[1]; n['strings']=sum(string(i,[M['wound' if i<3 else 'plain']])[1] for i in range(6)); say('triangles',n,'total',sum(n.values())); bl.export('assets/headstock.glb')
if __name__=='__main__': paint('--paint' in sys.argv); build(); say('done')
