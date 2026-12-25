"""The doll's head without hair (task "face"): cranium, face, ears, neck, mouth interior, lashes and two eyes, sculpted from the user's picture (depth map + landmarks).
build() -> [guy_face, eye_L, eye_R] in doll space with materials, UVs, vertex groups (head, neck, chest) and shape keys. It only reads the caches
(assets/tex/guy_face_geo.npz and guy_face_*.jpg/png, guy_eye_*), so it takes about a second.
Script: writes assets/guy_face.glb.  --geo rebuilds the sculpture, --tex also repaints (needs src/face_lib.c and gcc), --keys adds out/face_keys.glb with every expression.
For other parts: on_skin(points) gives the nearest place on the face, its normal and how every shape key moves it.
Shape keys: blink_L blink_R brow_up brow_down mouth_open smile cheeks strain; on the eyes look_left look_right look_up look_down (left = the doll's own left, +X)."""
import sys, os, math, numpy as np, cv2
sys.path[:0]=['/home/claude/div/lib','/home/claude/div/src']
ROOT='/home/claude/div'; TEX=ROOT+'/assets/tex/'
from scipy.interpolate import RBFInterpolator, PchipInterpolator, CubicSpline
S4=.0149125                                         # cm per pixel of the x4 pictures
ST=.0125; CX=np.arange(-3.6,3.6+1e-6,ST,np.float32); CZ=np.arange(34.,22.5-1e-6,-ST,np.float32); X,Z=np.meshgrid(CX,CZ)     # the front canvas (x right = doll's left, z up)
sm=lambda e0,e1,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-e0)/(e1-e0),0,1))
def blur(a,s):                                      # Gaussian on the canvas, s in cm (wide ones on a reduced picture)
    k=s/ST; f=int(k/5)
    if f<2: return cv2.GaussianBlur(a,(0,0),k)
    h,w=a.shape[:2]; b=cv2.resize(a.astype(np.float32),(w//f,h//f),interpolation=cv2.INTER_AREA); return cv2.resize(cv2.GaussianBlur(b,(0,0),k/f),(w,h),interpolation=cv2.INTER_CUBIC)
g1=lambda d,s:np.exp(-.5*(d/s)**2)
# ---------------------------------------------------------------- picture -> symmetrical canvas
PAIRS=[((-.825,29.24),(1.0,29.29),(.91,29.27)),((-2.247,29.27),(2.316,29.30),(2.28,29.31)),((-1.61,29.63),(1.67,29.70),(1.62,29.67)),((-1.585,29.10),(1.67,29.16),(1.62,29.13)),((-1.57,29.82),(1.57,29.84),(1.60,29.84)),
 ((-.49,30.0),(.48,30.0),(.48,30.02)),((-2.39,30.24),(2.56,30.15),(2.47,30.2)),((-1.31,30.57),(1.45,30.54),(1.38,30.56)),((-1.04,27.74),(1.12,27.52),(1.07,27.62)),((-1.11,25.80),(1.42,25.95),(1.27,25.87)),((-.18,26.6),(.54,26.65),(.36,26.63)),
 ((-1.73,25.2),(2.12,25.2),(1.92,25.2)),((-2.43,27.0),(2.64,27.0),(2.54,27.0)),((-2.73,28.33),(3.09,28.33),(2.91,28.33)),((-1.6,31.5),(1.6,31.5),(1.6,31.5)),((-3.6,34.2),(3.6,34.2),(3.6,34.2)),((-3.6,22.3),(3.6,22.3),(3.6,22.3)),((-3.6,28),(3.6,28),(3.6,28))]
MID=[((-.1,31.),(0,31.)),((-.11,29.6),(0,29.6)),((-.08,28.6),(0,28.6)),((.03,27.7),(0,27.7)),((.1,27.17),(0,27.17)),((.165,26.08),(0,26.08)),((.2,26.57),(0,26.55)),((.23,25.4),(0,25.4)),((.16,24.6),(0,24.6)),((.16,24.0),(0,24.0)),((.17,23.3),(0,23.3)),((0,33.),(0,33.)),((0,34.2),(0,34.2)),((.1,22.3),(0,22.3))]
def warp():                                         # canvas -> picture pixel maps (x4 images)
    src,dst=[],[]
    for r,l,c in PAIRS: dst+=[(-c[0],c[1]),(c[0],c[1])]; src+=[r,l]
    for a,b in MID: dst.append(b); src.append(a)
    r=RBFInterpolator(np.array(dst),np.array(src)-np.array(dst),kernel='thin_plate_spline',smoothing=.002); g=8; Xs,Zs=np.meshgrid(CX[::g],CZ[::g]); w=r(np.c_[Xs.ravel(),Zs.ravel()]).reshape(*Xs.shape,2).astype(np.float32)
    W=cv2.remap(w,((X-CX[0])/ST/g).astype(np.float32),((CZ[0]-Z)/ST/g).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE); return (428+(X+W[...,0])/S4-.5).astype(np.float32),(2360-(Z+W[...,1])/S4-.5).astype(np.float32)
def on_canvas(name,sig=0,dy=0):
    im=cv2.imread(f'{ROOT}/ref/{name}',cv2.IMREAD_UNCHANGED); im=im.astype(np.float32)/(65535 if im.dtype==np.uint16 else 255); im=cv2.GaussianBlur(im,(0,0),sig) if sig else im
    global _W
    try: _W
    except NameError: _W=warp()
    return cv2.remap(im,_W[0],_W[1]-dy,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)
# ---------------------------------------------------------------- base head: lofted rings (a smooth mannequin that carries the relief)
EC=np.array([0,.2,29.2]); ER=np.array([3.35,3.7,4.55])        # shared skull ellipsoid
def rings():                                        # each: z at t=0,30,60,90,135,180 deg, half width A, front F(=-y), back K, centre y, exponent
    R=[]
    for e in (90,80,68,55,42,30,18,8,0): w=math.cos(math.radians(e)); z=29.2+4.55*math.sin(math.radians(e)); R.append(([z]*6,3.35*w,3.7*w-.2,3.7*w+.2,.2,2.))
    R+=[([28.2,28.2,28.2,28.2,28.15,28.1],3.2,3.5,3.82,.2,2.4),([27.1,27.1,27.15,27.3,27.2,27.1],2.86,3.6,3.5,.15,2.6),([26.1,26.1,26.2,26.5,26.5,26.4],2.54,3.72,3.05,.1,2.6),([25.3,25.3,25.45,25.95,26.05,25.9],2.29,3.68,2.65,.05,2.6),([24.4,24.45,24.75,25.5,25.7,25.45],2.0,3.7,2.2,-.1,2.6),
        ([23.92,23.98,24.32,25.12,25.38,25.05],1.74,3.50,1.86,-.2,2.4),([23.62,23.68,24.05,24.82,25.08,24.7],1.50,2.98,1.62,-.2,2.2),([23.54,23.58,23.86,24.42,24.62,24.25],1.22,2.1,1.38,-.1,2.05),([23.42,23.42,23.5,23.8,23.95,23.75],1.02,1.2,1.2,.05,2.),([22.9]*6,.97,.98,1.08,.05,2.),([22.2]*6,1.02,1.0,1.12,.05,2.),([21.6]*6,1.13,1.08,1.2,.05,2.)]
    return R
NT,NS=721,601; TT=np.linspace(-np.pi,np.pi,NT); SS=np.linspace(0,1,NS)
def base():                                         # dense tables Bx,By,Bz [s,t]
    R=rings(); a=np.radians([0,30,60,90,135,180]); zt=np.array([CubicSpline(np.r_[-a[:0:-1],a],np.r_[r[0][:0:-1],r[0]],bc_type='periodic')(TT) for r in R]); p=np.array([r[1:] for r in R],float)
    P=[]
    for r,z in zip(p,zt):
        A,F,K,yc,n=r; c,s=np.cos(TT),np.sin(TT); k=1/(np.abs(s)**n+np.abs(c)**n)**(1/n); P.append(np.stack([A*s*k,yc-np.where(c>0,F+yc,K-yc)*c*k,z],-1))
    P=np.array(P); d=np.linalg.norm(np.diff(P,axis=0),axis=2); m=(np.abs(TT)<2.2); L=np.r_[0,np.cumsum(d[:,m].mean(1))]; L/=L[-1]; B=PchipInterpolator(L,P,axis=0)(SS)
    from scipy.ndimage import gaussian_filter1d as gf
    w=sm(.36,.46,SS)[:,None,None]*(1-sm(.93,1.,SS))[:,None,None]; return B*(1-w)+gf(B,11,axis=0,mode='nearest')*w,L

def front_height(B):                                # height map (-y) of the base seen from the front, on the canvas (nan outside)
    h=np.full(X.shape,-9.,np.float32); 
    t=np.linspace(-1.6,1.6,1400); from scipy.ndimage import map_coordinates as mc; s=np.linspace(0,NS-1,2600); G,Q=np.meshgrid((t+np.pi)/(2*np.pi)*(NT-1),s); P=[mc(B[...,k],[Q,G],order=1) for k in range(3)]; c=np.round((P[0]-CX[0])/ST).astype(int); r=np.round((CZ[0]-P[2])/ST).astype(int); ok=(c>=0)&(c<len(CX))&(r>=0)&(r<len(CZ)); hh=h.ravel(); np.maximum.at(hh,(r*len(CX)+c)[ok],-P[1][ok].astype(np.float32)); h=hh.reshape(X.shape)
    m=h<-8; h=np.where(m,0,h); w=(~m).astype(np.float32); f=cv2.GaussianBlur(h,(0,0),1.2)/np.maximum(cv2.GaussianBlur(w,(0,0),1.2),1e-6); near=cv2.GaussianBlur(w,(0,0),1.2)>.25; h=np.where(near,f,-9.); return h
# ---------------------------------------------------------------- the relief sculpture on the front canvas (right half, mirrored)
from scipy.spatial import cKDTree
NH=len(CX)//2; Xh,Zh=X[:,NH:],Z[:,NH:]              # half canvas, x>=0
def curve(pts,n=400):                               # smooth curve through (x,z[,extra...]) points, evenly sampled
    p=np.asarray(pts,float); d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p[:,:2],axis=0),axis=1))]; f=CubicSpline(d/d[-1],p,axis=0,bc_type='natural') if len(p)>2 else (lambda q:p[0]+(p[1]-p[0])*np.asarray(q)[:,None]); return f(np.linspace(0,1,n))
_G=lambda h:(Xh,Zh) if h.shape[1]==Xh.shape[1] else (X,Z)         # brushes work on the half or on the full canvas
def ncurve(q,c):
    import ctypes as C; q=np.ascontiguousarray(q,np.float32); k=np.ascontiguousarray(c.T,np.float32); d=np.zeros(len(q),np.float32); i=np.zeros(len(q),np.int32); F=C.POINTER(C.c_float); lib().ncurve(q.ctypes.data_as(F),len(q),k.ctypes.data_as(F),len(c),d.ctypes.data_as(F),i.ctypes.data_as(C.POINTER(C.c_int))); return d,i
def near(pts,reach,x,z):                            # per pixel: signed distance (left of the direction = +), position 0..1 along the curve
    c=curve(pts)[:,:2]; t=np.gradient(c,axis=0); t/=np.linalg.norm(t,axis=1,keepdims=True); m=(x>c[:,0].min()-reach)&(x<c[:,0].max()+reach)&(z>c[:,1].min()-reach)&(z<c[:,1].max()+reach); q=np.c_[x[m],z[m]]; d=np.full(x.shape,9.,np.float32); u=np.zeros(x.shape,np.float32)
    if len(q): dd,i=ncurve(q,c); s=(t[i,0]*(q[:,1]-c[i,1])-t[i,1]*(q[:,0]-c[i,0])); d[m]=np.where(s>=0,dd,-dd); u[m]=i/(len(c)-1)
    return d,u
taper=lambda u,a=.18,b=.18:sm(0,a,u)*sm(0,b,1-u)
def crease(h,pts,depth,width,left=0.,right=0.,spread=.12,a=.18,b=.18):      # groove along a curve with soft swellings on its left/right side
    d,u=near(pts,spread*3.2+width*3,*_G(h)); w=taper(u,a,b); return h+w*(-depth*np.exp(-np.abs(d/width)**1.5)+left*(d>0)*(1-np.exp(-(d/width)**2))*g1(d-spread*.6,spread)+right*(d<0)*(1-np.exp(-(d/width)**2))*g1(d+spread*.6,spread))
def bump(h,x,z,sx,sz,a,rot=0.):
    X_,Z_=_G(h); c,s=math.cos(rot),math.sin(rot); e=lambda dx,dz:np.exp(-.5*(((dx*c+dz*s)/sx)**2+((-dx*s+dz*c)/sz)**2)); r=e(X_-x,Z_-z); return h+a*(r+e(-X_-x,Z_-z) if x and h.shape[1]==Xh.shape[1] else r)
def extend(r,m,reach):                              # spread r (valid where m>0) smoothly beyond its mask, fading to zero over reach cm; works on mirrored halves
    R=np.hstack([r[:,:0:-1],r]).astype(np.float32); M=np.hstack([m[:,:0:-1],m]).astype(np.float32); a=np.zeros_like(R); b=np.full_like(R,1e-12)
    for k,s in enumerate((.03,.08,.2,.45,1.)): q=30.**-k; a+=q*blur(R*M,s); b+=q*blur(M,s)
    d=cv2.distanceTransform((M<.5).astype(np.uint8),cv2.DIST_L2,5)*ST; return ((R*M+(1-M)*a/b)*(1-sm(0,reach,d)))[:,NH:].astype(np.float32)
def smax(a,b,k): h=np.maximum(k-np.abs(a-b),0); return np.maximum(a,b)+h*h/(4*k)      # smooth maximum with compact support
def smin(a,b,k): return -smax(-a,-b,k)
# eye and mouth layout (right half; mirrored for the other side)
EYE=np.array([1.615,29.43]); EH,ER_=2.15,.80; LIDT=.092        # eyeball centre (x,z), its height (-y), radius, lid thickness
UPLID=[(.91,29.27),(1.08,29.44),(1.33,29.59),(1.62,29.635),(1.9,29.555),(2.12,29.40),(2.28,29.265)]
LOLID=[(.91,29.27),(1.08,29.175),(1.33,29.125),(1.62,29.11),(1.9,29.13),(2.12,29.19),(2.28,29.265)]
CREASE=[(.84,29.38),(1.0,29.60),(1.22,29.75),(1.57,29.835),(1.94,29.765),(2.17,29.60),(2.33,29.40)]
MLINE=PchipInterpolator([-.05,.05,.18,.45,.8,1.05,1.27,1.6],[26.068,26.068,26.082,26.09,26.03,25.945,25.84,25.77]); MUP=PchipInterpolator([-.04,.04,.17,.34,.7,1.0,1.2,1.27,1.6],[26.555,26.555,26.59,26.63,26.49,26.24,25.985,25.85,25.77]); MLO=PchipInterpolator([0,.4,.8,1.1,1.27,1.6],[25.41,25.435,25.60,25.765,25.83,25.77]); MW=1.27
def lips():                                         # lip coordinates: u 0 at the mouth line .. 1 at the border, for upper and lower lip
    zm,zu,zl=MLINE(Xh),MUP(Xh),MLO(Xh); return zm,zu,zl
def sculpt(B,detail=True):
    h0=front_height(B)[:,NH:]; ok=h0>-8; h0=np.where(ok,h0,0); D=on_canvas('guy_head_depth16.png',1.2,40); hd=4.9+(D-.996)*5.31; hd=(hd+hd[:,::-1])/2
    hb=[blur(hd,q)[:,NH:] for q in (.05,.14,.30)]
    # where the picture shows skin (the rest is hair -> smooth mannequin)
    lim=PchipInterpolator([22.5,23.4,24.,24.6,25.2,26.1,27.,28.,29.,30.,30.6,31.,31.5,32.,32.6,33.,34.],[.5,.9,1.15,1.45,1.7,1.95,2.12,2.25,2.3,2.3,2.05,1.7,1.35,1.0,.6,.4,.2])(Zh); w=(1-sm(-.25,.05,Xh-lim))*ok*sm(23.8,24.4,Zh)*(1-sm(31.9,32.6,Zh))
    muzzle=np.clip(1.25*g1(Xh,1.05)*g1(Zh-25.95,.85),0,1); s=hb[0]*(1-muzzle)+hb[2]*muzzle; nose=sm(26.75,27.05,Zh)*(1-sm(1.0,1.3,Xh)); s=s*(1-nose)+hb[0]*nose
    s=s-.12*sm(25.6,24.4,Zh); Rr=extend(s-h0,w,1.3); mir=lambda a:np.hstack([a[:,:0:-1],a]); low=blur(mir(Rr),.40)[:,NH:]; keep=sm(26.6,27.2,Zh)*(1-sm(.9,1.5,Xh))*(1-sm(29.6,30.6,Zh)); fall=np.maximum(1-sm(.15,1.35,Xh/np.maximum(lim,1.6)),0); fall=np.maximum(fall,keep)
    R=low*fall+(Rr-low)*np.maximum(1-sm(.6,1.05,Xh/lim),keep); R*=(1-.6*sm(30.5,31.3,Zh))*(1-sm(31.6,33.2,Zh))*sm(23.3,24.7,Zh); h=h0+blur(mir(R),.03)[:,NH:]
    # ---- forehead, glabella, brow ridge, temples
    h=bump(h,.80,31.85,.55,.50,.045); h=bump(h,0,30.38,.34,.24,.07); h=bump(h,.55,30.30,.26,.15,.05,.25); h=bump(h,1.35,30.38,.50,.17,.10,-.08); h=bump(h,2.05,30.15,.28,.22,.06,-.5); h=bump(h,0,29.88,.26,.11,-.05); h=bump(h,2.65,30.4,.35,.6,-.04)
    # ---- eye socket, eyeball under lids, hood, bag
    ex,ez=Xh-EYE[0],Zh-EYE[1]; r=np.hypot(ex,ez); h=h-.20*g1((ex+.10)/np.where(ex>0,.86,1.1),.60)*g1((ez+.10)/.62,.60); h=bump(h,.80,29.33,.13,.20,-.10); h=bump(h,1.75,30.02,.46,.11,.07,-.12)
    rl,r0=ER_+LIDT,.70; s0=math.sqrt(rl*rl-r0*r0); sh=EH+np.where(r<r0,np.sqrt(np.maximum(rl*rl-r*r,0)),s0-r0/s0*(r-r0)); k_=.13+.22*sm(.15,.75,ex)+.12*sm(-.2,-.7,ez); h=smax(h,sh,k_); h=bump(h,2.42,29.38,.18,.34,.025)
    h=bump(h,1.62,28.80,.46,.15,.055,.02); h=crease(h,[(.70,29.05),(.90,28.86),(1.17,28.66),(1.52,28.50),(1.92,28.49),(2.35,28.72)],.030,.115,.0,.030,.18,.30,.40)      # tear trough and tired bag
    h=crease(h,[(1.02,29.0),(1.3,28.945),(1.65,28.925),(2.0,28.98),(2.25,29.1)],.011,.034,.012,.008,.05,.3,.3)
    h=crease(h,CREASE,.058,.038,.040,.010,.075,.20,.26)
    # ---- nose: wings, tip, nostrils
    h=crease(h,[(.98,27.17),(1.10,27.36),(1.11,27.60),(1.01,27.82),(.82,27.95),(.62,27.98)],.085,.060,.055,-.02,.13,.12,.55); h=bump(h,.30,27.74,.17,.17,.035); h=bump(h,.0,27.55,.055,.16,-.018); h=bump(h,.55,27.86,.14,.10,-.045)
    h=bump(h,.93,27.50,.10,.17,.07)
    nq=((Xh-.47)*math.cos(.45)+(Zh-27.225)*math.sin(.45))/.185,(-(Xh-.47)*math.sin(.45)+(Zh-27.225)*math.cos(.45))/.088; h=h-.21*(1-sm(.25,1.20,np.hypot(*nq)))          # nostrils
    # ---- folds from the nose, cheeks
    h=crease(h,[(1.12,27.78),(1.25,27.42),(1.45,27.02),(1.62,26.60),(1.71,26.15),(1.70,25.75)],.032,.100,.036,-.010,.27,.40,.55)
    h=bump(h,1.95,28.05,.42,.36,.05,.4)
    # ---- lips
    zm,zu,zl=lips(); ux=np.clip(Xh/MW,0,1); A=np.where(Zh>=zm,np.power(1-ux**3.2,1.25),np.power(1-ux**1.9,1.35)); gap=np.maximum(zu-zm,.02); up=np.clip((Zh-zm)/gap,-9,9); dn=np.clip((zm-Zh)/np.maximum(zm-zl,.02),-9,9)
    fu=PchipInterpolator([-9,0,.10,.28,.5,.75,.95,1.04,1.20,1.45,9],[-.20,-.20,-.045,.085,.150,.130,.065,.055,.010,-.012,0])(up); fl=PchipInterpolator([-9,0,.08,.22,.45,.7,.92,1.02,1.25,1.7,9],[-.20,-.20,-.035,.095,.150,.115,.035,-.02,-.045,0,0])(dn); lip=np.where(Zh>=zm,fu,fl)
    ed=1-sm(1.02,1.10,ux*1.27/MW); h=h+lip*A*(Xh<MW)
    h=crease(h,[(1.10,25.93),(1.24,25.86),(1.35,25.77),(1.42,25.64),(1.44,25.50)],.060,.050,.022,.018,.08,.55,.6); h=bump(h,1.50,25.88,.14,.24,.045); h=bump(h,0,26.80,.075,.17,-.035); h=bump(h,.17,26.80,.055,.17,.022)
    # ---- chin
    h=bump(h,0,25.16,.62,.13,-.055); h=bump(h,.22,24.45,.40,.34,.06); h=bump(h,1.15,25.25,.3,.35,.03)
    return np.where(ok,blur(mir(h-h0),.014)[:,NH:],0)
def wrinkles(R):                                    # hand-made, not mirrored: frown lines, forehead lines, crow's feet, a slightly crooked mouth
    h=R
    for m,k in ((1,1.),(-1,.75)):
        h=crease(h,[(m*x,z) for x,z in ((.13,30.04),(.18,30.30),(.21,30.56),(.20,30.80))][::m],.009*k,.036,.010,.010,.10,.35,.45)
        for p in ([(2.36,29.32),(2.52,29.36),(2.70,29.46)],[(2.36,29.24),(2.54,29.19),(2.74,29.17)],[(2.30,29.14),(2.46,29.0),(2.62,28.90)]): h=crease(h,[(m*x,z+.02*(m<0)) for x,z in p],.007,.020,.003,.003,.04,.2,.7)
    for q,a in (([(-1.35,30.98),(-.7,31.06),(-.1,30.96),(.5,31.03),(1.05,31.0)],.007),([(-1.25,31.36),(-.6,31.42),(.05,31.31),(.75,31.41),(1.5,31.33)],.010),([(-.9,31.72),(-.35,31.74),(.2,31.68),(.8,31.79),(1.2,31.74)],.007)): h=crease(h,q,a*.45,.040,a*.4,a*.4,.12,.35,.45)
    return h
def full(h): return np.hstack([h[:,:0:-1],h])
def surface(B,H,tt=None,ss=None):                   # chart (t,s) -> 3D: base with the front relief laid on it
    from scipy.ndimage import map_coordinates as mc
    if tt is None: P=B.copy(); t=np.broadcast_to(TT,P.shape[:2]); s=np.broadcast_to(SS[:,None],P.shape[:2])
    else:
        t,s=np.broadcast_arrays(np.asarray(tt,float),np.asarray(ss,float)); c=[np.clip(s,0,1)*(NS-1),(t+np.pi)/(2*np.pi)*(NT-1)]; P=np.stack([mc(B[...,k],c,order=1,mode='nearest') for k in range(3)],-1)
    x,z=P[...,0].astype(np.float32),P[...,2].astype(np.float32); y=cv2.remap(H.astype(np.float32),(x-CX[0])/np.float32(ST),(CZ[0]-z)/np.float32(ST),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE) if x.ndim==2 else None
    w=(1-sm(1.25,1.57,np.abs(t)))*(1-sm(SJ-.045,SJ+.01,s)); P[...,1]-=y*w; return P
SJ=.80                                              # s where the relief ends (chin edge)
# ---------------------------------------------------------------- the grid: rows from crown to collar, columns from nose to nape, slits for eyes and mouth
CA,CB,CM,CS,CE=13,36,23,51,65                       # columns (half): inner canthus, outer canthus, mouth corner, side of the head, back seam
def lib():                                          # small C helpers (raster, ambient occlusion, relaxation), compiled on first use
    import ctypes, subprocess; so,src=ROOT+'/out/face_lib.so',ROOT+'/src/face_lib.c'
    if not os.path.exists(so) or os.path.getmtime(so)<os.path.getmtime(src): subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-shared','-fPIC',src,'-o',so,'-lm'])
    return ctypes.CDLL(so)
def bil(T,r,c):                                      # bilinear lookup in a table [rows,cols(,k)] at float positions
    r=np.clip(np.asarray(r,float),0,T.shape[0]-1); c=np.clip(np.asarray(c,float),0,T.shape[1]-1); r,c=np.broadcast_arrays(r,c); i=np.minimum(r.astype(int),T.shape[0]-2); j=np.minimum(c.astype(int),T.shape[1]-2); f,g=r-i,c-j
    if T.ndim==3: f,g=f[...,None],g[...,None]
    return (T[i,j]*(1-g)+T[i,j+1]*g)*(1-f)+(T[i+1,j]*(1-g)+T[i+1,j+1]*g)*f
class Chart:                                        # lookups on the base tables
    def __init__(s,B,R):
        s.B,s.R=B,R; s.D=surface(B,R); zg=np.linspace(33.75,23.75,1200); s.zg=zg; s.Si=np.array([np.interp(-zg,-np.minimum.accumulate(B[:,j,2]),SS) for j in range(NT)])      # [t,z] -> s
    def tab(s,T,t,q): return bil(T,np.asarray(q)*(NS-1),(np.asarray(t)+np.pi)/(2*np.pi)*(NT-1))
    def s_of(s,t,z): return bil(s.Si,(np.asarray(t)+np.pi)/(2*np.pi)*(NT-1),(s.zg[0]-np.asarray(z))/(s.zg[0]-s.zg[-1])*(len(s.zg)-1))
    def of_xz(s,x,z):                               # chart position of a front point
        x=np.asarray(x,float); t=np.arcsin(np.clip(x/3.4,-1,1))
        for _ in range(40): q=s.s_of(t,z); p=s.tab(s.B,t,q); t=np.clip(t+(x-p[...,0])/(3.*np.maximum(np.cos(t),.25))*.8,-1.55,1.55)
        return t,s.s_of(t,z)
    def pos(s,t,q): P=s.tab(s.B,t,q); x,z=P[...,0],P[...,2]; y=cv2.remap(s.R.astype(np.float32),((x-CX[0])/ST).astype(np.float32),((CZ[0]-z)/ST).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE).reshape(x.shape); w=(1-sm(1.25,1.57,np.abs(t)))*(1-sm(SJ-.045,SJ+.01,q)); P[...,1]-=y*w; return P
def even(pts,a,b,n,pw=1.):                          # n+1 points spaced along the curve's length from x=a to x=b
    c=curve(pts,2000); m=(c[:,0]>=a-1e-6)&(c[:,0]<=b+1e-6); c=c[m]; d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(c,axis=0),axis=1))]; q=np.linspace(0,1,n+1); return np.stack([np.interp(q*d[-1],d,c[:,k]) for k in (0,1)],-1)
def grid(B,R,iters=420):
    ch=Chart(B,R); xs=np.arange(CE+1)
    keys=[('pole',33.75,0),('hair',33.0,6),('brow1',30.64,11),('brow0',30.03,5),('crease',29.76,3),('up',29.40,4),('lo',29.40,1),('fold',29.08,3),('bag',28.55,5),('wing',27.98,5),('tip',27.36,7),('sub',27.08,5),('lipu',26.55,5),('mu',26.065,7),('ml',26.065,1),('lipl',25.41,7),('ment',24.95,4),('jaw',SJ,8),('throat',.905,7),('end',1.,5)]
    row={}; k=0; sc=[]; 
    for n,z,c in keys: k+=c; row[n]=k; sc.append((k,float(ch.s_of(0.,z)) if z>2 else z))
    rr=np.arange(k+1); sc=np.array(sc,float); s0=PchipInterpolator(sc[:,0],np.maximum.accumulate(sc[:,1]+1e-6*sc[:,0]))(rr); NR=k+1
    te=np.r_[np.arcsin(np.linspace(0,.91,CA+1)/3.35),np.arcsin(even([(a,0) for a in (0.91,1.5,2.28)],.91,2.28,CB-CA)[1:,0]/3.35)]; q=np.linspace(0,1,CS-CB+1)[1:]; a=te[-1]; te=np.r_[te,a+(np.pi/2-a)*(q*.80+q**2*.20)]; q=np.linspace(0,1,CE-CS+1)[1:]; te=np.r_[te,np.pi/2+np.pi/2*q]
    t=np.tile(te,(NR,1)); s=np.tile(s0[:,None],(1,CE+1)); fix=np.zeros((NR,CE+1),bool); U,Lr=row['up'],row['lo']; MU,ML=row['mu'],row['ml']
    um,lm=even(UPLID,.91,2.28,CB-CA),even(LOLID,.91,2.28,CB-CA); ec=slice(CA,CB+1)
    t[U,ec],s[U,ec]=ch.of_xz(um[:,0],um[:,1]); t[Lr,ec],s[Lr,ec]=ch.of_xz(lm[:,0],lm[:,1]); fix[U,ec]=fix[Lr,ec]=True
    cr=even(CREASE,.86,2.33,CB-CA); cr[:,0]=.55*cr[:,0]+.45*um[:,0]; cr[:,1]=np.interp(cr[:,0],*curve(CREASE,800).T); r=row['crease']; t[r,ec],s[r,ec]=ch.of_xz(cr[:,0],cr[:,1]); fix[r,CA+5:CB-4]=True
    mc_=slice(0,CM+1); xm=np.linspace(0,1,CM+1); xm=MW*(1-(1-xm)**1.12); zm=MLINE(xm); t[MU,mc_],s[MU,mc_]=ch.of_xz(xm,zm); t[ML,mc_],s[ML,mc_]=t[MU,mc_],s[MU,mc_]; fix[MU,mc_]=fix[ML,mc_]=True
    xf=np.r_[xm,MW+.082*np.arange(1,8)]; m=slice(0,len(xf))
    for n,q in (('lipu',[(-.04,26.555),(.04,26.555),(.17,26.59),(.34,26.63),(.7,26.49),(.98,26.33),(1.27,26.23),(1.6,26.27),(1.95,26.36)]),('lipl',[(-.05,25.41),(.05,25.41),(.4,25.435),(.8,25.585),(1.02,25.61),(1.27,25.55),(1.6,25.49),(1.95,25.46)])): r=row[n]; t[r,m],s[r,m]=ch.of_xz(xf,PchipInterpolator(*np.array(q).T)(xf)); fix[r,m]=True
    # spread the pinned rows into the free ones so the start is untangled
    key=[row[n] for n,_,_ in keys]
    for A_ in (t,s):
        for n in ('up','lo','mu','ml'):
            r=row[n]; i=np.where(fix[r])[0]; o=np.where(~fix[r])[0]; o=o[o<CS]; 
            if A_ is s: d=A_[r,i]-s0[r]; A_[r,o]+=np.interp(o,np.r_[i,i[-1]+9],np.r_[d,0])
        f=PchipInterpolator(key,A_[key],axis=0)(rr); A_[~fix]=f[~fix]
    s=np.maximum.accumulate(s,axis=0)
    cols=np.r_[np.full(CA,.083),np.full(CB-CA,.060),np.linspace(.09,.22,CS-CB),np.linspace(.26,.5,CE-CS)]; rowl=np.full(NR-1,.12); rowl[:row['hair']]=.32; rowl[row['hair']:row['brow1']]=.21; rowl[row['brow1']:row['brow0']]=.12; rowl[row['brow0']:row['up']]=.050; rowl[row['lo']:row['fold']]=.055; rowl[row['fold']:row['bag']]=.095; rowl[row['tip']:row['sub']]=.11; rowl[row['lipu']:row['mu']]=.075; rowl[row['ml']:row['lipl']]=.09; rowl[row['jaw']:]=.33
    c_=np.arange(CE+1)[None]; r_=np.arange(NR)[:,None]; ns=1+3.2*g1(r_-(row['tip']-1.5),5.)*g1(c_,8.)+.7*g1(r_-row['sub'],3.)*g1(c_-6,7.); wh=np.zeros((NR,CE+1)); wh[:,:-1]=1/cols; wh*=ns; wv=np.zeros((NR,CE+1)); wv[:-1]=1/rowl[:,None]; wv*=ns; wv[U]=0; wv[MU]=0; import ctypes as C; dp=lambda a:a.ctypes.data_as(C.POINTER(C.c_double)); t=np.ascontiguousarray(t); s=np.ascontiguousarray(s); fx=np.ascontiguousarray(fix,np.uint8); D=np.ascontiguousarray(ch.D,np.float32)
    go=lambda f,n:lib().relax(D.ctypes.data_as(C.POINTER(C.c_float)),NS,NT,dp(t),dp(s),np.ascontiguousarray(f,np.uint8).ctypes.data_as(C.POINTER(C.c_ubyte)),dp(wh),dp(wv),NR,CE+1,n,U,CA,CB,MU,CM,row['jaw'],C.c_double(SJ),C.c_double(.75))
    go(fix,iters); f2=fix.copy()                    # then let go of the guide rows so that they melt into their neighbours
    for n,c in (('lipu',CM-6),('lipl',CM-6)): f2[row[n],c:]=False
    f2[row['crease'],:CA+7]=f2[row['crease'],CB-6:]=False; go(f2,45)
    q=np.stack([t,s],-1); a,b,c,d=q[:-1,:-1],q[1:,:-1],q[1:,1:],q[:-1,1:]; cr=lambda u,v:u[...,0]*v[...,1]-u[...,1]*v[...,0]; bad=(np.minimum(cr(b-a,d-a),cr(d-c,b-c))>1e-9); bad[[U,MU]]=False; bad[0]=False; n_bad=int(bad.sum())
    if n_bad: print('  folded cells:',[(int(i),int(j)) for i,j in np.argwhere(bad)][:12])
    return ch,row,t,s
# ---------------------------------------------------------------- atlas: the head chart fills the picture above a strip for ears, mouth, teeth, tongue and lashes
TS=2048; HS=1760                                    # texture size, height of the head chart in px
_ut=PchipInterpolator([0,1.30,1.75,np.pi,3.8],[0,765,875,1021,1096]); _vs=PchipInterpolator([0,.10,.45,.80,1.],[2,56,790,1512,HS-3])
def uv_head(t,s): t=np.asarray(t); return np.stack([(1024+np.sign(t)*_ut(np.abs(t)))/TS,1-_vs(np.clip(s,0,1))/TS],-1)
STRIP=dict(ear_L=(4,1766,300,276),ear_R=(312,1766,300,276),mouth=(620,1766,390,276),teeth_u=(1018,1766,420,134),teeth_l=(1018,1908,420,134),tongue=(1446,1766,200,276),lash=(1654,1766,60,276),car=(1722,1766,120,120))
def uv_strip(n,a,b): x,y,w,h=STRIP[n]; return np.stack([(x+2+np.asarray(a)*(w-4))/TS,1-(y+2+np.asarray(b)*(h-4))/TS],-1)
class Mesh:                                         # growing polygon mesh: vertices, faces with one uv per corner, part tags
    def __init__(s): s.P=[]; s.F=[]; s.UV=[]; s.n=0; s.part=[]; s.tag={}
    def add(s,P,tag): P=np.asarray(P,float).reshape(-1,3); i=np.arange(s.n,s.n+len(P)); s.P.append(P); s.n+=len(P); s.tag[tag]=np.r_[s.tag.get(tag,np.zeros(0,int)),i]; return i
    def faces(s,ix,uv): s.F.append(np.asarray(ix)); s.UV.append(np.asarray(uv,float))
    def quads(s,I,U,flip=False):                    # I: index grid [r,c]; U: uv grid [r,c,2]; rows downwards, columns to the right = facing the viewer
        g=lambda A:np.stack([A[:-1,:-1],A[1:,:-1],A[1:,1:],A[:-1,1:]],2).reshape(-1,4,*A.shape[2:]); f,u=g(I),g(U); 
        if flip: f,u=f[:,::-1],u[:,::-1]
        s.faces(f,u)
    def done(s):                                    # quads with repeated corners become triangles
        P=np.concatenate(s.P); F=np.concatenate(s.F); U=np.concatenate(s.UV); out,uo=[],[]
        same=np.stack([F[:,k]==F[:,(k+1)%4] for k in range(4)],1); bad=same.sum(1)
        q=bad==0; Q,QU=F[q],U[q]; T,TU=[],[]
        for k in range(4):
            m=(bad==1)&same[:,k]; o=[j for j in range(4) if j!=(k+1)%4]; T.append(F[m][:,o]); TU.append(U[m][:,o])
        return P,Q,QU,np.concatenate(T),np.concatenate(TU)
def unit(v): return v/(np.linalg.norm(v,axis=-1,keepdims=True)+1e-12)
def asym(V):                                        # no face is a mirror: the mouth hangs a little lower on his right, the nose leans, one brow sits higher (as in the picture)
    x,y,z=V.T; f=y<-.5; d=np.zeros_like(V); g=np.exp(-.5*((x/1.5)**2+((z-26.05)/.85)**2))*f; k=math.tan(math.radians(1.9)); d[:,2]+=k*x*g; d[:,0]-=k*(z-26.05)*g; d[:,0]+=.035*np.exp(-.5*((x/.8)**2+((z-27.6)/.55)**2))*f
    d[:,2]+=(.040*np.exp(-.5*(((x-1.45)/.75)**2+((z-30.5)/.30)**2))-.018*np.exp(-.5*(((x+1.2)/.7)**2+((z-30.4)/.30)**2)))*f; return d
def assemble(B,R,ch,row,t,s):
    M=Mesh(); NR=t.shape[0]; J=np.arange(-CE,CE+1); tt=np.sign(J)[None]*t[:,np.abs(J)]; ssq=s[:,np.abs(J)]; P=ch.pos(tt,ssq); UV=uv_head(tt,ssq); U,Lr,MU,ML=row['up'],row['lo'],row['mu'],row['ml']; j0=CE
    I=np.full(tt.shape,-1); a=np.abs(J); new=np.ones(tt.shape,bool); new[0]=False; new[:,-1]=False; new[Lr]=(a>CA)&(a<CB); new[ML]=a<CM; I[new]=M.add(P[new],'head'); I[0]=M.add(P[0,:1],'head')[0]; I[Lr]=np.where(I[Lr]<0,I[U],I[Lr]); I[ML]=np.where(I[ML]<0,I[MU],I[ML]); I[:,-1]=I[:,0]
    for r0,r1 in ((0,U),(Lr,MU),(ML,NR-1)): M.quads(I[r0:r1+1],UV[r0:r1+1])
    G=dict(I=I,P=P,row=row,t=tt,s=ssq,J=J)
    # ---- eyelid edges: a rounded wet margin that dives behind the eyeball
    G['lid']={}
    for sg,nm in ((1,'L'),(-1,'R')):
        E=np.array([sg*EYE[0],-EH,EYE[1]]); cu=j0+sg*np.arange(CA,CB+1); cl=j0+sg*np.arange(CB-1,CA,-1); ids=np.r_[I[U,cu],I[Lr,cl]]; m0=np.r_[P[U,cu],P[Lr,cl]]; uv0=np.r_[UV[U,cu],UV[Lr,cl]]; d=unit(m0-E); T=unit(np.roll(m0,-1,0)-np.roll(m0,1,0)); n=unit(np.cross(d,T)); cen=m0.mean(0); n*=np.sign(((cen-m0)*n).sum(1).mean()); uc=uv0.mean(0); rings=[ids]; uvs=[uv0]; pos=[m0]
        k=sm(0,.10,np.minimum(np.abs(m0[:,0]-m0[0,0]),np.abs(m0[:,0]-m0[len(cu)-1,0])))[:,None]
        for rad,off,q in ((ER_+.062,.017,.10),(ER_+.014,.021,.20),(ER_-.045,-.09,.34)): p=E+unit(d+n*off*(.35+.65*k)/ER_)*rad; pos.append(p); rings.append(M.add(p,'lid_'+nm)); uvs.append(uv0+(uc-uv0)*q)
        A=np.array(rings); A=np.c_[A,A[:,:1]]; Q=np.array(uvs); Q=np.concatenate([Q,Q[:,:1]],1); M.quads(A,Q,flip=sg<0); G['lid'][nm]=dict(ids=np.array(rings),cu=cu,cl=cl,E=E,nu=len(cu),n=n)
        # caruncle: a little pink bead in the inner corner
        th=np.linspace(0,2*np.pi,9); ph=np.linspace(0,1.45,4); c0=E+unit(np.array([sg*-.650,-.44,-.140]))*(ER_-.030); f=unit(c0-E); xh=unit(np.cross([0,0,1.],f)); yh=np.cross(f,xh); cp=np.array([[c0+f*.052*math.cos(p_)+(xh*.085*math.cos(q_)+yh*.055*math.sin(q_))*math.sin(p_) for q_ in th[:-1]] for p_ in ph]); ci=M.add(cp,'car_'+nm).reshape(4,8); ci[0]=ci[0,0]; ci=np.c_[ci,ci[:,:1]]; M.quads(ci,uv_strip('car',.5+.45*np.outer(np.sin(ph),np.cos(th)),.5+.45*np.outer(np.sin(ph),np.sin(th))))
    # ---- mouth: lips roll in, then a pouch
    cu=j0+np.arange(-CM,CM+1); cl=j0+np.arange(CM-1,-CM,-1); ids=np.r_[I[MU,cu],I[ML,cl]]; m0=np.r_[P[MU,cu],P[ML,cl]]; up=np.r_[np.ones(len(cu)),-np.ones(len(cl))]; up[[0,len(cu)-1]]=0; x=m0[:,0]; q=np.sqrt(np.clip(1-(x/MW)**2,0,1)); rings=[ids]
    ring=[m0+np.c_[0*x,.09*np.ones_like(x),.018*up*q],m0+np.c_[-.03*x,.21*np.ones_like(x),.075*up*q],np.c_[x*.97,m0[:,1]+.33,np.where(up>0,26.58,np.where(up<0,25.55,26.0))*q+(1-q)*m0[:,2]]]
    an=np.arctan2(up*q*1.0,x/MW)
    for cy,cz,rx,rz in ((-2.35,26.10,1.12,.62),(-1.55,26.0,.85,.50),(-1.05,25.9,.42,.26)): ring.append(np.c_[rx*np.cos(an),cy+.25*(np.cos(an)**2),cz+rz*np.sin(an)])
    for p in ring: rings.append(M.add(p,'mouth'))
    A=np.array(rings+[np.repeat(M.add([[0,-.95,25.88]],'mouth'),len(ids))]); A=np.c_[A,A[:,:1]]; b=np.linspace(0,1,A.shape[0]); M.quads(A,uv_strip('mouth',np.tile(np.linspace(0,1,A.shape[1]),(A.shape[0],1)),np.tile(b[:,None],(1,A.shape[1])))); G['lipring']=dict(ids=np.array(rings),up=up)
    teeth(M); tongue(M)
    for sg,nm in ((1,'L'),(-1,'R')): ear(M,sg,nm,ch); lashes(M,G,sg,nm)
    m=M.done(); G['mesh']=(m[0]+asym(m[0]),*m[1:]); G['tag']=M.tag; G['uvh']=UV; return G
ARCH=lambda x:-3.44+.42*np.abs(x)**2.2                # y of the teeth's front along the arch
def teeth(M):
    w_u=np.array([.30,.235,.27,.25,.25,.29]); w_l=np.array([.20,.215,.245,.25,.26,.30])
    for nm,ws,z0,z1,hh in (('teeth_u',w_u,26.70,26.075,1),('teeth_l',w_l,25.50,26.095,-1)):
        ed=np.r_[-np.cumsum(ws)[::-1],0,np.cumsum(ws)]; cols=[]; 
        for a,b,k in zip(ed[:-1],ed[1:],range(len(ed)-1)): cols+=[(a+(b-a)*f,f,abs(k-5.5)) for f in (.02,.10,.32,.68,.90,.98)]
        c=np.array(cols); sx=c[:,0]; f=c[:,1]; k=c[:,2]; ln=np.interp(k,[.5,1.5,2.5,3.5,4.5,5.5],[0,-.045,.0,-.05,-.08,-.10] if hh>0 else [-.03,-.01,.02,-.01,-.04,-.06]); prof=np.power(np.clip(1-np.abs(2*f-1)**4,0,1),.5)
        # arc length along the arch -> x
        xx=np.linspace(-1.6,1.6,700); dl=np.r_[0,np.cumsum(np.hypot(np.diff(xx),np.diff(ARCH(xx))))]; dl-=np.interp(0,xx,dl); x=np.interp(sx,dl,xx); y=ARCH(x)+(0 if hh>0 else .085); tx=np.gradient(ARCH(xx),xx); n=np.stack([np.interp(x,xx,tx),-np.ones_like(x),0*x],-1); n=unit(n); rows=[]; uv=[]
        for v,out,sq in ((0,-.10,1.),(.10,.02,1.),(.22,.03,.55),(.30,.055,1.),(.60,.075,1.),(.88,.060,1.),(.985,.025,1.),(1.,-.035,1.),(.90,-.11,1.)):
            zt=z0+(z1+hh*ln*-1*0+ (ln*(-hh))*-1*0 -z0)*v; zt=z0+((z1-ln*hh*1.0)-z0)*v if hh>0 else z0+((z1+ln)-z0)*v; o=out*(.35+.65*prof) if v>.2 else np.full_like(x,out); rows.append(np.c_[x+n[:,0]*o,y+n[:,1]*o,zt+(-hh*.05*(1-prof) if v>.95 else 0)]); uv.append(uv_strip(nm,np.linspace(0,1,len(x)),np.full(len(x),v if len(rows)<9 else 1.)))
        I=M.add(rows,nm).reshape(9,-1); M.quads(I,np.array(uv),flip=hh<0)
def tongue(M):
    th=np.linspace(0,2*np.pi,19); r=np.linspace(0,1,8); rows=[]
    for q in r: 
        a=math.pi*q; w=math.sin(a)**.8; yy=-3.02+1.55*(1-math.cos(a))/2; rows.append(np.c_[.72*w*np.cos(th[:-1])*(1-.12*(1-q)),np.full(18,yy),25.72+.20*w*np.sin(th[:-1])*(1+.0*q)-.05*np.exp(-(np.cos(th[:-1])*w/.18)**2)*(np.sin(th[:-1])>0)*w+.08*math.sin(a)])
    I=M.add(rows,'tongue').reshape(8,18); I[0]=I[0,0]; I[-1]=I[-1,0]; I=np.c_[I,I[:,:1]]; M.quads(I,uv_strip('tongue',np.tile(np.linspace(0,1,19),(8,1)),np.tile(r[:,None],(1,19))),flip=True)
def ear_shape():                                    # local ear plane: a (towards the back of the head), b (up), relief out of the head; polar rings from the rim inwards
    out=curve([(-.18,-1.02),(-.30,-.62),(-.36,-.15),(-.34,.30),(-.20,.82),(.16,1.16),(.62,1.10),(.90,.70),(.92,.20),(.74,-.30),(.46,-.72),(.16,-1.08),(-.18,-1.02)],41)[:-1]; return out
def ear(M,sg,nm,ch):
    o=ear_shape(); n=len(o); c=np.array([.12,-.02]); rows=[]; uv=[]; ang=np.arctan2(o[:,1]-c[1],o[:,0]-c[0]); L=np.hypot(*(o-c).T)
    rim=.13*sm(-1.3,-.3,o[:,1])*np.where((o[:,0]<-.1)&(o[:,1]<.35),.25,1)          # helix thickness
    def rel(p):                                     # relief of the front of the ear at a local point
        a,b=p[:,0],p[:,1]; h=np.full(len(a),.30); h+=.10*np.exp(-(((a-.36)/.13)**2+((b-.10)/.42)**2)); h+=.05*np.exp(-(((a-.22)/.16)**2+((b-.62)/.16)**2)); h-=.26*np.exp(-(((a-.08)/.20)**2+((b+.10)/.30)**2)); h+=.10*np.exp(-(((a+.24)/.10)**2+((b+.16)/.16)**2)); h+=.05*np.exp(-(((a-.02)/.2)**2+((b+.80)/.22)**2)); h+=.22*(a-.0)*sm(-.9,.2,b)*.55; return h
    for k,(f,lift,mode) in enumerate(((1.02,-.30,'back'),(1.0,-.02,'back'),(1.03,.12,'rim'),(1.0,.17,'rim'),(.93,.17,'rim'),(.85,.09,'rim'),(.77,0,'in'),(.66,0,'in'),(.54,0,'in'),(.42,0,'in'),(.28,0,'in'),(.12,0,'in'))):
        p=c+(o-c)*f; h=rel(p); 
        if mode=='back': h=h*0+ (rel(o)-.16 if lift>-.1 else -.12); p=p if lift>-.1 else c+(o-c)*.80
        elif mode=='rim': h=rel(p)+lift*(rim/.13)
        pu=c+(o-c)*(1.30,1.18,1.08,1.00,.92,.84,.76,.65,.53,.41,.27,.12)[k]; rows.append(np.c_[p,h]); uv.append(uv_strip('ear_'+nm,.5+(pu[:,0]-.28)*.56,.5-(pu[:,1]-.04)*.345))
    Q=np.array(rows); Q[-1]=Q[-1].mean(0); a,b,h=Q[...,0],Q[...,1],Q[...,2]; z=28.42+b*1.0; y=.42+a*.95+.10*b; w=np.sqrt(np.clip(1-((z-29.2)/4.55)**2,.05,1)); xs=np.interp(z,[27.2,28.2,29.2,30],[2.86,3.16,3.30,3.28])*np.sqrt(np.clip(1-((y-.2)/3.75)**2,0,1)); X_=sg*(xs-.04+h*1.05)
    I=M.add(np.stack([X_,y,z],-1),'ear_'+nm).reshape(Q.shape[:2]); I[-1]=I[-1,0]; I=np.c_[I,I[:,:1]]; uv=np.array(uv); uv[-1]=uv[-1].mean(0); M.quads(I,np.concatenate([uv,uv[:,:1]],1),flip=sg<0)
def lashes(M,G,sg,nm):
    L=G['lid'][nm]; ids=L['ids'][0]; E=L['E']; nu=L['nu']; P=np.concatenate(M.P); rng=np.random.default_rng(5+(sg>0)); G.setdefault('lash',{})[nm]=[]
    for up,n,a,b in ((1,34,.10,.97),(-1,16,.25,.93)):
        idx=ids[:nu] if up>0 else np.r_[ids[nu-1:],ids[0]][::-1]; p=P[idx]; d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
        for q in np.linspace(a,b,n)+rng.normal(0,.007,n):
            u=q*d[-1]; k=min(max(int(np.searchsorted(d,u))-1,0),len(d)-2); f=(u-d[k])/(d[k+1]-d[k]); p0=p[k]*(1-f)+p[k+1]*f; o=unit(p0-E); tn=unit(p[k+1]-p[k])*sg; side=(q-.42)*1.1*sg+rng.normal(0,.06); ln=(.115 if up>0 else .055)*(.72+.5*math.sin(math.pi*min(max(q,0),1))**.7)*rng.uniform(.85,1.12); base=p0-o*.018; z=np.array([0,0,1.]); dr=unit(o*.95+np.array([side,0,0])+z*(-.10 if up>0 else -.42)); cv=z*(.62 if up>0 else -.10)
            pts=[base+dr*ln*v+cv*ln*v*v*.75 for v in (0,.5,1.)]; w=.0075 if up>0 else .005; rr=[w,w*.75,w*.08]; ax=unit(np.cross(dr,z)); ay=unit(np.cross(ax,dr)); V=[c+(ax*math.cos(g)+ay*math.sin(g))*r for c,r in zip(pts,rr) for g in (0,2.094,4.189)]
            i=M.add(V,'lash_'+nm).reshape(3,3); i=np.c_[i,i[:,:1]]; M.quads(i,uv_strip('lash',np.tile([.1,.4,.7,.9],(3,1)),np.tile([[.05],[.5],[.95]],(1,4))),flip=False); G['lash'][nm].append((i[:,:3].ravel(),up,idx[k],idx[k+1],f))
# ---------------------------------------------------------------- eyes
def eye_mesh():                                     # around the origin, looking to -Y; uv: azimuthal, iris edge at radius .30
    th=np.radians([0,3.5,7.5,11.5,15.5,19.5,23,26,28.5,31.5,36,43,53,66,82,100,120,145,180]); n=36; a=np.linspace(0,2*np.pi,n+1); b=.034*np.clip(1-(th/np.radians(33))**2,0,1)**1.3; r=ER_+b; x=np.outer(r*np.sin(th),np.cos(a)); z=np.outer(r*np.sin(th),np.sin(a)); y=-np.outer(r*np.cos(th),np.ones(n+1)); q=np.interp(th,np.radians([0,26.7,60,180]),[0,.150,.345,.495]); U=np.stack([.5+np.outer(q,np.cos(a)),.5+np.outer(q,np.sin(a))],-1); return np.stack([x,y,z],-1),U,th
# ---------------------------------------------------------------- expressions: handles + a smooth (biharmonic) skin
def solver(V,T,n):                                  # cotangent Laplacian of the skin -> solve(handles) for smooth displacement fields
    import scipy.sparse as sp, scipy.sparse.linalg as sl
    I,Jc,W=[],[],[]; ar=np.zeros(n)
    for k in range(3):
        i,j,o=T[:,k],T[:,(k+1)%3],T[:,(k+2)%3]; a,b=V[i]-V[o],V[j]-V[o]; cr=np.linalg.norm(np.cross(a,b),axis=1)+1e-9; c=np.clip((a*b).sum(1)/cr,.02,8)/2; I+=[i,j]; Jc+=[j,i]; W+=[c,c]; np.add.at(ar,i,cr/6)
    A=sp.csr_matrix((np.concatenate(W),(np.concatenate(I),np.concatenate(Jc))),(n,n)); L=sp.diags(np.asarray(A.sum(1)).ravel())-A; K1=L.tocsc(); K2=(L.T@sp.diags(1/np.maximum(ar,1e-5))@L).tocsc()
    K1,K2=K1.tocsr(),K2.tocsr()
    def solve(w,target,order=2): c=np.where(w>0)[0]; f=np.where(w<=0)[0]; K=(K2 if order==2 else K1)[f]; A_=sl.splu((K[:,f]+sp.identity(len(f))*1e-9).tocsc(),permc_spec='MMD_AT_PLUS_A',options=dict(SymmetricMode=True),diag_pivot_thresh=0.); r=np.array(target,float); b_=-(K[:,c]@target[c]); r[f]=np.stack([A_.solve(b_[:,k]) for k in range(target.shape[1])],1); return r
    return solve
JH=np.array([0,.35,27.45]); JA=math.radians(14.5)    # jaw hinge and opening angle
def jaw(P,w=1.):                                    # rotate by w*JA about the hinge, plus a little drop
    a=JA*np.asarray(w)*np.ones(len(P)); q=P-JH; c,s_=np.cos(a),np.sin(a); return np.c_[q[:,0],q[:,1]*c-q[:,2]*s_,q[:,1]*s_+q[:,2]*c-.16*w]+JH-P
def keys(G):
    V,Q,QU,T,TU=G['mesh']; row,I,J=G['row'],G['I'],G['J']; hd=G['tag']['head']; n=len(hd); tr=np.vstack([Q[:,[0,1,2]],Q[:,[0,2,3]],T]); th=tr[(tr<n).all(1)]; S=solver(V[:n],th,n); P=V[:n]; x,y,z=P.T; ax=np.abs(x); front=y<-1.2
    R_=np.zeros(n,int); C_=np.zeros(n,int); R_[I.ravel()]=np.repeat(np.arange(I.shape[0]),I.shape[1]); C_[I[::-1].ravel()]=np.tile(np.abs(J),I.shape[0])
    base=np.zeros(n); base[(ax>2.95)&(z>24.6)]=1; base[R_<=row['hair']]=1; base[R_>=row['throat']-1]=1; base[(y>-.2)]=1; out={}
    lid_rows={}; 
    for sg,nm in ((1,'L'),(-1,'R')):                # the opening is kept unless a key moves it
        L=G['lid'][nm]; lid_rows[nm]=(I[row['crease']:row['up']+1][:,L['cu']],I[row['lo']:row['fold']+1][:,np.r_[L['cu']]],L['E'],sg)
    def lids(nm,close,raise_lo,d,w):                # slide the lids over the eyeball: close 0..1 (upper lid), raise_lo cm (lower lid)
        up,lo,E,sg=lid_rows[nm]; c=np.arange(up.shape[1]); bell=sm(0,.22,np.minimum(c,c[::-1])/len(c)); xl=np.abs(P[up[-1],0]); zc=np.interp(xl,*curve(LOLID,400).T)+.030*bell; rho=ER_+LIDT+.004
        def ang(p): r=np.sqrt(np.maximum(rho**2-(p[:,0]-E[0])**2,.01)); return np.arctan2(p[:,2]-E[2],-(p[:,1]-E[1])),r
        a_m=ang(P[up[-1]])[0]; zc_=E[2]+0*zc; rm=ang(P[up[-1]])[1]; a_t=np.arcsin(np.clip((zc-E[2])/rm,-1,1)); a_c=ang(P[up[0]])[0]
        for k,r in enumerate(up): a,rr=ang(P[r]); q=np.clip((a_c-a)/np.maximum(a_c-a_m,.02),0,1) if k else 0*a; an=a+(a_t-a_m)*close*(q**.9 if k else .10); new=E+np.c_[P[r,0]-E[0],-rr*np.cos(an),rr*np.sin(an)]; old=E+np.c_[P[r,0]-E[0],-rr*np.cos(a),rr*np.sin(a)]; m=slice(1,-1); d[r[m]]=(new-old)[m]+(np.array([0,-.012,0])*close*(1-q)[:,None])[m]; w[r[m]]=1
        for k,r in enumerate(lo): a,rr=ang(P[r]); f=(1-k/len(lo))**1.2; an=a+raise_lo*bell/rr*f; new=np.c_[0*a,-rr*np.cos(an)+rr*np.cos(a),rr*np.sin(an)-rr*np.sin(a)]; m=slice(1,-1); d[r[m]]=new[m]; w[r[m]]=1
    def key(name,H=(),lid=(0,0),lid_R=None,order=2,free=None,extra=None):
        d=np.zeros((n,3)); w=base*1.; 
        for nm,(c,l) in (('L',lid),('R',lid if lid_R is None else lid_R)): lids(nm,c,l,d,w)
        for (hx,hz,r),v,*o in H:                    # handle: centre, radius, displacement of the doll's left half (mirrored)
            for sg in (1,-1):
                if o and o[0]=='c' and sg<0: continue
                m=front&(((x-sg*hx)**2+(z-hz)**2)<r*r); 
                if o and o[-1]=='up': m&=(R_<=row['mu'])
                if o and o[-1]=='lo': m&=(R_>=row['ml'])
                if o and o[-1]=='inner': m&=(R_>=row['up'])
                d[m]=np.array(v)*[sg,1,1]; w[m]=1
        if extra: extra(d,w)
        r=S(w*1e4,d,order); r[w>.5]=np.where((base>0)[w>.5][:,None],0,d[w>.5]); out[name]=r; return r
    G['fields']=dict(R=R_,C=C_); zero=lambda d,w:None
    keep=[((0,29.6,.16),(0,0,0),'c'),((0,28.4,.18),(0,0,0),'c')]; still_mouth=[((0,26.3,.2),(0,0,0),'c'),((.6,26.2,.15),(0,0,0)),((1.27,25.87,.1),(0,0,0)),((0,24.4,.25),(0,0,0),'c'),((1.2,24.9,.2),(0,0,0)),((1.9,27.4,.25),(0,0,0)),((.95,27.5,.15),(0,0,0))]; still_brow=[((.35,30.5,.14),(0,0,0)),((1.0,30.5,.14),(0,0,0)),((1.7,30.5,.14),(0,0,0)),((2.35,30.2,.14),(0,0,0))]; bag=[((1.6,28.45,.12),(0,0,0)),((2.3,28.7,.12),(0,0,0)),((.95,28.7,.10),(0,0,0))]
    bl=lambda nm:[((h[0],*h[1:]) if 1 else h) for h in (still_brow+bag+keep+still_mouth)]
    key('blink_L',bl('L'),lid=(1.,.035),lid_R=(0,0)); key('blink_R',bl('R'),lid=(0,0),lid_R=(1.,.035))
    key('brow_up',[((.30,30.35,.10),(.02,-.03,.22)),((.95,30.45,.12),(.01,-.03,.33)),((1.6,30.45,.12),(0,-.02,.36)),((2.25,30.2,.12),(0,0,.24)),((0,30.4,.10),(0,-.02,.17),'c'),((.6,31.6,.2),(0,-.03,.12)),((0,31.8,.2),(0,-.02,.08),'c'),((1.4,31.7,.2),(0,-.02,.14)),((0,32.6,.25),(0,0,0),'c'),((1.0,32.6,.25),(0,0,0))]+keep+still_mouth+bag,lid=(-.16,-.008))
    key('brow_down',[((.36,30.30,.10),(-.09,-.085,-.27)),((.85,30.42,.12),(-.05,-.055,-.22)),((1.5,30.45,.12),(-.02,-.03,-.14)),((2.25,30.2,.12),(0,0,-.05)),((0,30.35,.10),(0,-.055,-.17),'c'),((0,29.75,.08),(0,-.03,-.05),'c'),((.5,31.5,.2),(-.01,0,-.07)),((0,32.2,.2),(0,0,0),'c'),((1.5,31.6,.25),(0,0,-.03)),((0,28.4,.18),(0,0,0),'c')]+still_mouth+bag,lid=(.16,.02))
    # jaw
    w=base*0; tg=np.zeros((n,1)); 
    def pin(m,v): w[m]=1; tg[m,0]=v
    cm=CM-7; pin(base>0,0); pin(R_<=row['sub']+1,0); pin((R_>=row['lipu']-1)&(R_<=row['mu'])&(C_<=cm),0); pin((R_>=row['ml'])&(R_<=row['lipl']+1)&(C_<=cm),1); pin((z<25.4)&(ax<1.25)&(y<-2.6),1); pin((R_>=row['jaw'])&(R_<=row['jaw']+1)&(ax<.9)&(y<-2),1); k0=I[row['mu'],CE+CM],I[row['mu'],CE-CM]; pin(np.array(k0),.42)
    wj=np.clip(S(w*1e4,tg,2)[:,0],0,1.02); w1=np.clip(S(w*1e4,tg,1)[:,0],0,1); wj=.6*wj+.4*w1; G['wj']=wj; d=jaw(P,wj); bellm=np.exp(-.5*((x/1.0)**2+((z-26.1)/.9)**2)); d[:,0]-=.075*x*bellm; up_=(R_<=row['mu'])*np.exp(-.5*((x/.8)**2+((z-26.2)/.45)**2)); d[:,2]+=.10*up_; d[:,1]-=.03*up_; hollow=np.exp(-.5*(((ax-1.9)/.40)**2+((z-26.6)/.6)**2)); d[:,1]+=.06*hollow; d[:,0]-=np.sign(x)*.06*hollow; out['mouth_open']=d
    sml=[((1.27,25.87,.08),(.27,.13,.50)),((1.5,26.0,.10),(.25,.03,.44)),((.8,26.03,.07),(.13,.06,.15),'up'),((.8,26.03,.07),(.13,.06,.15),'lo'),((.4,26.08,.06),(.05,.05,.0),'up'),((.4,26.08,.06),(.05,.05,.0),'lo'),((0,26.07,.08),(0,.04,-.045),'c'),((.65,26.55,.09),(.09,.06,.09)),((0,26.55,.09),(0,.05,.03),'c'),((0,25.45,.12),(0,.03,.02),'c'),((.7,25.55,.12),(.05,.05,.07)),((1.75,27.45,.20),(.07,-.15,.24)),((2.25,27.7,.2),(.06,-.08,.18)),((1.5,28.0,.14),(.02,-.09,.13)),((1.02,27.45,.10),(.06,.01,.06)),((0,27.6,.2),(0,0,0),'c'),((0,24.3,.25),(0,0,0),'c'),((1.4,24.6,.2),(.02,0,.03)),((1.6,28.45,.10),(0,-.02,.07)),((2.25,28.85,.1),(0,-.01,.05)),((.95,28.75,.08),(0,0,.02))]
    key('smile',sml+still_brow+keep[:1],lid=(.05,.055))
    key('cheeks',[((1.75,27.25,.28),(.16,-.33,.13)),((2.2,26.8,.25),(.28,-.17,.05)),((1.75,26.4,.2),(.17,-.24,.02)),((1.27,25.87,.07),(-.05,.0,.02)),((.7,26.05,.06),(-.02,-.03,0),'up'),((.7,26.05,.06),(-.02,-.03,0),'lo'),((0,26.07,.07),(0,-.03,0),'c'),((0,24.3,.25),(0,0,0),'c'),((1.3,24.6,.2),(.02,-.02,0)),((0,27.4,.3),(0,0,0),'c'),((1.02,27.5,.1),(0,0,0)),((1.6,28.75,.08),(0,-.02,.04)),((2.3,28.9,.08),(0,-.01,.03))]+still_brow+keep[:1],lid=(.04,.045))
    # gritted teeth
    def grit(d,w):
        for r0,r1,sgz in ((row['lipu'],row['mu'],1),(row['ml'],row['lipl'],-1)):
            m=(R_>=r0)&(R_<=r1)&(C_<=CM); q=np.clip(ax[m]/MW,0,1); op=(1-q**2.6)*(.26 if sgz>0 else .27); d[m]=np.c_[np.sign(x[m])*.19*q**1.5,.05*q**2+.035,sgz*op+(.02-.05*q)*(q>0)]; w[m]=1
    key('strain',[((1.5,25.95,.10),(.20,.0,.02)),((1.75,27.4,.20),(.08,-.13,.17)),((2.25,27.6,.2),(.07,-.06,.12)),((1.5,28.0,.14),(.02,-.10,.15)),((1.02,27.5,.10),(.08,-.01,.09)),((0,27.6,.2),(0,0,.02),'c'),((0,24.35,.2),(0,-.05,.05),'c'),((1.2,24.7,.2),(.06,-.02,-.02)),((1.9,25.2,.2),(.09,-.03,-.03)),((1.6,28.45,.10),(0,-.04,.13)),((2.25,28.85,.1),(0,-.02,.09)),((.95,28.75,.08),(.0,-.02,.07)),((.36,30.30,.10),(-.09,-.08,-.26)),((.85,30.42,.12),(-.05,-.06,-.23)),((1.5,30.45,.12),(-.02,-.04,-.17)),((2.25,30.2,.12),(0,0,-.10)),((0,30.35,.10),(0,-.05,-.15),'c'),((0,29.75,.08),(0,-.04,-.02),'c'),((0,28.4,.18),(0,0,.0),'c')],lid=(.52,.16),extra=grit)
    # ---- everything that hangs on the skin
    full={}
    for nm,d in out.items():
        D=np.zeros_like(V); D[:n]=d
        for e in 'LR':
            L=G['lid'][e]; ids=L['ids']; m0=ids[0]; dm=d[m0]; E=L['E']
            for r in ids[1:]:                       # inner rings turn with the margin around the eyeball
                p=V[r]-E; q=V[m0]-E; q2=q+dm; f=np.linalg.norm(p,axis=1)/np.linalg.norm(q,axis=1); u0,u1=unit(q),unit(q2); ang=unit(p); D[r]=unit(ang+(u1-u0))*np.linalg.norm(p,axis=1,keepdims=True)-p
            for li,up,a,b,f in G['lash'][e]: da=d[a]*(1-f)+d[b]*f; k=(np.linalg.norm(da)/.45)*(1 if up>0 and da[2]<0 else 0); p=V[li]-V[li[:3]].mean(0); s_=math.sin(-.50*min(k,1.2)); c_=math.cos(.50*min(k,1.2)); o=unit(V[a]-E); D[li]=da+np.c_[0*p[:,0],p[:,1]*(c_-1)-p[:,2]*s_*-1*-1,p[:,1]*s_*-1*-1+p[:,2]*(c_-1)]*(k>0)
        ri=G['lipring']['ids']; up=G['lipring']['up']; dm=d[ri[0]]; op=nm=='mouth_open'
        for k,r in enumerate(ri[1:]): f=(1,1,.55,.25,.1,0)[min(k,5)]; D[r]=dm*f+(jaw(V[r],np.where(up<0,1.,np.where(up==0,.45,0)))*(1-f) if op else 0)
        if op:
            for g_ in ('teeth_l','tongue'): i=G['tag'][g_]; D[i]=jaw(V[i],1. if g_=='teeth_l' else .86)
        full[nm]=D
    return full
# ---------------------------------------------------------------- paint: colour, normal and occlusion/roughness maps, all computed from 3D positions
import ctypes as CT
_f=lambda a:a.ctypes.data_as(CT.POINTER(CT.c_float)); _i=lambda a:a.ctypes.data_as(CT.POINTER(CT.c_int)); f32=lambda a:np.ascontiguousarray(a,np.float32); i32=lambda a:np.ascontiguousarray(a,np.int32)
to_lin=lambda c:np.where(c<=.04045,c/12.92,((np.clip(c,0,1)+.055)/1.055)**2.4); to_srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.power(np.clip(c,1e-9,1),1/2.4)-.055)
def noise(h,w,scale,seed,octaves=4,gain=.5):        # smooth fractal noise, mean 0, about -1..1; scale in px (number or (sy,sx))
    r=np.random.default_rng(seed); sy,sx=(scale,scale) if np.isscalar(scale) else scale; out=np.zeros((h,w),np.float32); amp,tot=1.,0.
    for o in range(octaves):
        gh,gw=int(h/sy)+4,int(w/sx)+4; g=r.random((gh,gw)).astype(np.float32)*2-1; M_=np.float32([[1/sx,0,1+r.random()],[0,1/sy,1+r.random()]]); out+=amp*cv2.warpAffine(g,M_,(w,h),flags=cv2.INTER_CUBIC|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REFLECT); tot+=amp*.55; amp*=gain; sy,sx=max(sy/2,1.),max(sx/2,1.)
    return out/tot
def corner_normals(V,Q,T):                          # like Blender: face normals weighted by the corner angle
    N=np.zeros_like(V)
    for F in (Q,T):
        if not len(F): continue
        k=F.shape[1]; p=V[F]; fn=unit(sum(np.cross(p[:,i],p[:,(i+1)%k]) for i in range(k)))
        for i in range(k): a=unit(p[:,(i+1)%k]-p[:,i]); b=unit(p[:,i-1]-p[:,i]); an=np.arccos(np.clip((a*b).sum(1),-1,1))[:,None]*fn; [np.add.at(N[:,c],F[:,i],an[:,c]) for c in range(3)]
    return unit(N)
def uv_raster(UVc,H,W):                             # UVc: (tri,3,2) corner uvs -> triangle id and barycentrics per texel
    S=np.c_[UVc.reshape(-1,2)*[W,-H]+[0,H],np.zeros(len(UVc)*3)]; S=f32(S); Tq=i32(np.arange(len(S)).reshape(-1,3)); z=np.full(H*W,1e9,np.float32); i=np.full(H*W,-1,np.int32); b=np.zeros(H*W*2,np.float32); lib().raster(_f(S),None,_i(Tq),len(Tq),W,H,_f(z),_i(i),_f(b),0); return i,b
def uv_interp(i,b,A,H,W):                           # A: (tri*3,K) corner values
    A=f32(A); o=np.zeros((H*W,A.shape[1]),np.float32); T=i32(np.arange(len(A)).reshape(-1,3)); lib().interp(_i(i),_f(b),H*W,_i(T),_f(A),A.shape[1],_f(o)); return o.reshape(H,W,-1)
def vertex_ao(V,N,T,nd=220,res=560,maxd=1e9):
    i=np.arange(nd)+.5; z=1-2*i/nd; a=np.pi*(1+5**.5)*i; r=np.sqrt(1-z*z); D=f32(np.c_[r*np.cos(a),r*np.sin(a),z]); o=np.zeros(len(V),np.float32); P=f32(V); N=f32(N); T=i32(T); lib().ao(_f(P),_f(N),len(P),_i(T),len(T),_f(D),nd,res,CT.c_float(.035),CT.c_float(maxd),_f(o),None); return o
def poly(pts,n=300): c=curve(pts,n); return c
def fill(shape,pts,x,z,soft):                       # filled closed polygon on a canvas, softened (cm); drawn on both sides
    m=np.zeros(shape,np.float32); k=1/float(x[0,1]-x[0,0]); q=np.asarray(pts,float)
    for sg in (1,-1): p=np.round(np.stack([(sg*q[:,0]-x[0,0])*k,(z[0,0]-q[:,1])*k],-1)*16).astype(np.int32); cv2.fillPoly(m,[p],1.,cv2.LINE_AA,4)
    return cv2.GaussianBlur(m,(0,0),soft*k)
def vertex_occlusion(G,K,N,tri,EV,ET):               # closed mouth, open mouth
    V,Q,QU,T3,TU=G['mesh']; n=len(V); lash=np.zeros(n,bool); lash[G['tag']['lash_L']]=lash[G['tag']['lash_R']]=True; to=np.vstack([tri[~lash[tri].any(1)],ET+n]); Vo=V+K['mouth_open']; No=corner_normals(Vo,Q,T3); return [vertex_ao(np.r_[a,EV],np.r_[b,0*EV+[0,-1,0]],to)[:n] for a,b in ((V,N),(Vo,No))]
SKIN=np.array([.490,.260,.169],np.float32)
HAIRLINE=PchipInterpolator(np.radians([0,15,30,42,52,60,66,72,80,90,100,115,140,180]),[33.05,32.85,32.35,31.45,30.65,29.95,29.1,28.3,28.0,28.6,28.4,27.0,25.3,24.9])
def paint(G,B,R,K,size=TS,ao=None):
    import time; t0=time.time(); k=size/TS; W=size; HH=int(HS*k); V,Q,QU,T3,TU=G['mesh']; tag=G['tag']; row=G['row']; n=len(V); tri=np.vstack([Q[:,[0,1,2]],Q[:,[0,2,3]],T3]); tuv=np.concatenate([QU[:,[0,1,2]],QU[:,[0,2,3]],TU]); N=corner_normals(V,Q,T3)
    # ---- exact surface under every texel of the head chart
    px=(np.arange(W)+.5)/k-1024; tg=np.linspace(0,np.pi,4000); tu=np.sign(px)*np.interp(np.abs(px),_ut(tg),tg); sg_=np.linspace(0,1,4000); sv=np.interp((np.arange(HH)+.5)/k,_vs(sg_),sg_); tt,ss=np.meshgrid(tu,sv); mx=((tt+np.pi)/(2*np.pi)*(NT-1)).astype(np.float32); my=(ss*(NS-1)).astype(np.float32); P=np.dstack([cv2.remap(B[...,c].astype(np.float32),mx,my,cv2.INTER_LINEAR) for c in range(3)])
    cx,cz=((P[...,0]-CX[0])/ST).astype(np.float32),((CZ[0]-P[...,2])/ST).astype(np.float32); w=((1-sm(1.25,1.57,np.abs(tt)))*(1-sm(SJ-.045,SJ+.01,ss))).astype(np.float32); P[...,1]-=cv2.remap(R.astype(np.float32),cx,cz,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE)*w
    P=cv2.GaussianBlur(P,(0,0),1.3*k); du=np.gradient(P,axis=1); dv=-np.gradient(P,axis=0); Nh=np.cross(du,dv); Nh/=np.linalg.norm(Nh,axis=2,keepdims=True)+1e-12; lu=np.linalg.norm(du,axis=2); lv=np.linalg.norm(dv,axis=2)    # cm per texel
    ids,ba=uv_raster(tuv,size,W); Nl=uv_interp(ids,ba,N[tri].reshape(-1,3),size,W); Nl/=np.linalg.norm(Nl,axis=2,keepdims=True)+1e-12; print('  position map',round(time.time()-t0,1))
    # ---- the front picture layer
    pic=to_lin(np.clip(on_canvas('guy_soft.png')[...,:3][...,::-1],0,1)); C=(pic+pic[:,::-1])/2; x,z=X,Z; ax=np.abs(X); Hf=R+np.where(1,0,0)
    lim=PchipInterpolator([22.5,23.4,24.,24.6,25.2,26.1,27.,28.,29.,30.,30.6,31.,31.5,32.,32.6,33.,34.],[.0,.0,.0,1.2,1.5,1.9,2.2,2.55,2.45,2.35,2.1,1.65,1.25,.85,.45,.2,.0])(z); skin=(1-sm(-.42,-.16,ax-lim)); browm=fill(x.shape,[(.44,29.98),(.44,30.46),(.9,30.60),(1.45,30.64),(2.05,30.54),(2.65,30.2),(2.6,30.02),(2.0,30.12),(1.45,30.08),(.9,30.0)],x,z,.02)
    outer=[(0,27.12),(.45,27.10),(.8,27.02),(1.15,26.76),(1.46,26.42),(1.63,26.0),(1.73,25.6),(1.93,25.25),(2.02,24.9),(1.88,24.4),(1.52,23.9),(.9,23.5),(0,23.3)]; inner=[(0,26.60),(.34,26.67),(.7,26.54),(1.0,26.31),(1.22,26.10),(1.33,25.88),(1.30,25.5),(1.15,25.1),(.95,24.74),(.8,24.60),(0,24.57)]
    bo,bi=fill(x.shape,outer,x,z,.05),fill(x.shape,inner,x,z,.045); soul=fill(x.shape,[(0,25.42),(.23,25.40),(.19,25.0),(.12,24.5),(0,24.5)],x,z,.035); beard=np.clip(bo*(1-bi)+soul,0,1); eyes=fill(x.shape,[],x,z,.02) if 0 else np.clip(sum(np.exp(-.5*(((x-e*1.6)/.62)**2+((z-29.45)/.36)**2)) for e in (1,-1))*1.6,0,1)
    lipm=fill(x.shape,[(a,float(MUP(a))) for a in np.linspace(0,1.27,30)]+[(a,float(MLO(a))) for a in np.linspace(1.27,0,30)],x,z,.016); valid=np.clip(skin*(1-sm(.02,.3,browm))*(1-sm(.03,.25,beard))*(1-sm(.1,.5,eyes))*(1-sm(.05,.4,lipm)),0,1)*(1-sm(.0,.5,np.exp(-.5*((x/.7)**2+((z-27.12)/.12)**2))*1.5))
    lum=C@np.array([.3,.6,.1],np.float32); chroma=C/np.maximum(lum,1e-4)[...,None]; num=np.zeros_like(C); den=np.full(x.shape,1e-9,np.float32)
    for j,s in enumerate((.06,.18,.45,1.1)): q=25.**-j; num+=q*blur(chroma*(valid*np.sqrt(lum))[...,None],s); den+=q*blur((valid*np.sqrt(lum)).astype(np.float32),s)
    chroma=num/den[...,None]; ref=SKIN/(SKIN@np.array([.3,.6,.1])); tw=blur((skin*(1-sm(.1,.5,eyes))).astype(np.float32),.12)[...,None]; tint=np.clip(chroma/ref,.80,1.22)**(.25+.40*np.clip(tw,0,1))      # warm/cool variation of the picture
    detail=np.clip((blur(lum,.02)/np.maximum(blur(lum,.12),1e-3)),.7,1.25)**(.55*blur(valid.astype(np.float32),.05)); layer=np.dstack([tint*detail[...,None],beard,browm,lipm]).astype(np.float32); smp=lambda a:cv2.remap(a.astype(np.float32),cx,cz,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); front=sm(-.3,-1.1,P[...,1]).astype(np.float32)
    tn=smp(layer[...,:3]); bdm,brm,lpm=[smp(layer[...,c])*front for c in (3,4,5)]; print('  picture layer',round(time.time()-t0,1))
    # ---- skin
    xx,yy,zz=P[...,0],P[...,1],P[...,2]; axx=np.abs(xx); E=lambda x0,z0,sx,sz:np.exp(-.5*(((axx-x0)/sx)**2+((zz-z0)/sz)**2))*front; Aw=np.abs(B[...,0]).max(1); Bl=np.r_[0,np.cumsum(np.linalg.norm(np.diff(B[:,[NT//2,3*NT//4]],axis=0),axis=2).mean(1))]; ca=(tt*np.interp(ss,SS,Aw)).astype(np.float32); cb=np.interp(ss,SS,Bl).astype(np.float32); BL=float(Bl[-1])     # cm coordinates on the unrolled head
    def onhead(im,ppc): return cv2.remap(im,(ca+11)*ppc,cb*ppc,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)
    def nz(cm,seed,o=4,g=.5): ppc=min(7./cm,170*k); return onhead(noise(int(BL*ppc)+4,int(22*ppc)+4,max(cm*ppc,1.5),seed,o,g),ppc)
    n1,n2,n3=nz(1.1,1,3),nz(.22,2,3),nz(.045,3,2); col=SKIN*np.clip(tn,.6,1.5); mul=lambda m,c:(1-m[...,None])+m[...,None]*np.array(c,np.float32)
    col=col*(1+.05*n1+.045*n2+.03*n3)[...,None]*np.dstack([1+.015*n2,1-.02*n2,1-.03*n1]); blush=np.clip(E(2.0,27.85,.50,.42)+.55*E(0,27.70,.34,.26)+.7*E(.98,27.5,.16,.22)+.35*E(0,24.3,.5,.35),0,1)*(1+.25*n2); col*=mul(np.clip(blush,0,1.1)*.92,(1.03,.79,.75))
    sock=np.clip(1.0*E(.86,29.30,.20,.30)+.85*E(1.55,29.86,.62,.15)+.55*E(2.2,29.45,.25,.30)+.50*E(1.45,28.72,.50,.13)+.35*E(1.5,28.95,.6,.16),0,1.1); col*=mul(sock,(.70,.56,.56)); col*=mul(.35*E(0,31.6,1.0,.6),(1.03,1.03,.98)); col*=mul(.5*sm(26.9,25.2,zz)*sm(1.1,1.9,axx)*front,(.86,.84,.86))
    # creases washed with warm brown
    rel=R.astype(np.float32); cav=np.clip((blur(rel,.075)-blur(rel,.018))/.020,0,1.4); cav2=np.clip((blur(rel,.30)-blur(rel,.06))/.10,0,1.2); lidfree=1-smp(np.clip(sum(np.exp(-.5*(((x-e*1.6)/.60)**2+((z-29.36)/.17)**2)**2) for e in (1,-1)),0,1)); inn=1-sm(2.20,2.60,axx); col*=mul(np.clip(smp(cav),0,1)*.58*(front*lidfree*inn),(.60,.42,.37)); col*=mul(np.clip(smp(cav2),0,1)*.45*front*inn,(.74,.60,.58))
    nq=((axx-.47)*math.cos(.45)+(zz-27.225)*math.sin(.45))/.185,(-(axx-.47)*math.sin(.45)+(zz-27.225)*math.cos(.45))/.088; no=(1-sm(.70,1.28,np.hypot(*nq)))*front; col=col*(1-.93*no[...,None])+np.array([.030,.0095,.007])*(.93*no[...,None])
    # veins, broken capillaries, freckles
    r=np.random.default_rng(11); ov=np.zeros((HH,W),np.uint8); red=ov.copy(); fre=ov.copy(); to_px=lambda tq,sq:np.stack([(1024+np.sign(tq)*_ut(np.abs(tq)))*k,_vs(sq)*k],-1); ch=Chart(B,R)
    def line(im,pts,wid,val): xy=np.array(pts,float); c=curve(xy,60); a,b=ch.of_xz(c[:,0],c[:,1]); p=np.round(to_px(a,b)*16).astype(np.int32); cv2.polylines(im,[p],False,int(255*min(val,1)),max(int(round(wid)),1),cv2.LINE_AA,4)
    for sg in (1,-1):
        for v in ([(2.25,30.75),(2.35,31.1),(2.2,31.45),(2.3,31.8)],[(2.35,31.1),(2.6,31.35),(2.62,31.7)],[(.78,30.9),(.70,31.4),(.85,31.9),(.72,32.4)],[(2.05,28.9),(2.3,28.65),(2.45,28.3)]): line(ov,[(sg*(a+r.normal(0,.03)),b+r.normal(0,.03)) for a,b in v],5*k,.8)
        for _ in range(26): a,b=r.normal(1.12,.22),r.normal(27.75,.25); an=r.uniform(0,6.28); line(red,[(sg*a,b),(sg*(a+.05*math.cos(an)),b+.05*math.sin(an)),(sg*(a+.09*math.cos(an+.7)),b+.09*math.sin(an+.7))],1,.8)
    for _ in range(150): a,b=r.normal(0,1.5),r.uniform(26.8,31.9); p=to_px(*ch.of_xz(np.array([np.clip(a,-2.7,2.7)]),np.array([b])))[0]; cv2.circle(fre,tuple(np.round(p*16).astype(int).tolist()),int(r.uniform(1.6,4.2)*16*k),int(255*r.uniform(.12,.45)),-1,cv2.LINE_AA,4)
    ov,red,fre=[cv2.GaussianBlur(a_.astype(np.float32)/255,(0,0),q_*k) for a_,q_ in ((ov,4),(red,.8),(fre,1.1))]; col*=mul(np.clip(ov*.42,0,1),(.80,.93,1.02)); col*=mul(np.clip(red*.30,0,1),(1.0,.55,.55)); col*=mul(np.clip(fre*.5,0,1),(.72,.58,.50))
    # airbrushed speckle of a painted figure, pores
    dots=lambda dens,seed,sig,ppc=170*k:onhead(cv2.GaussianBlur((np.random.default_rng(seed).random((int(BL*ppc)+4,int(22*ppc)+4),np.float32)<dens/ppc**2).astype(np.float32),(0,0),max(sig*k,.6))*2*np.pi*max(sig*k,.6)**2,ppc); sp1,sp2=np.clip(dots(55.,21,1.5),0,1),np.clip(dots(40.,22,1.8),0,1); col*=mul(sp1*.16,(.92,.62,.58)); col*=mul(sp2*.12,(.66,.60,.58)); pore=np.clip(dots(150.,23,1.45),0,1.3); pw=np.clip(.35+.65*E(0,27.8,.9,.7)+.45*E(1.7,27.9,.7,.6)+.3*E(0,31.2,1.2,.8),0,1.1)*(1-lpm); col*=mul(np.clip(pore,0,1)*pw*.22,(.72,.60,.56))
    # lips
    u=smp(Z); zm=smp(MLINE(ax)); q=np.clip(axx/MW,0,1.2); up=(zz>zm); lipc=np.where(up[...,None],np.array([.345,.140,.096],np.float32),np.array([.430,.198,.136],np.float32))*(1+.07*n2+.05*n3)[...,None]; lipc*=mul(np.exp(-np.abs(zz-zm)/.045)*.75,(.42,.30,.30)); lipc*=mul(np.exp(-.5*((zz-zm+.20)/.09)**2)*(~up)*.35*(1-q**2),(1.18,1.14,1.14)); lw=np.clip(lpm*1.0,0,1)*np.where(up,1-.35*sm(.80,1.05,q),1-.75*sm(.45,.95,q)); col=col*(1-lw[...,None])+lipc*lw[...,None]; col*=mul(np.exp(-.5*((zz-zm)/.022)**2)*(axx<1.36)*front*.8,(.30,.20,.20))
    # painted brows and beard shadow
    hair=np.array([.017,.0095,.0065],np.float32); lay=np.zeros((HH,W),np.uint8)
    for sg in (1,-1):
        for _ in range(560):
            f=r.beta(1.15,1.2); a=.44+f*2.12; lo_=np.interp(a,[.44,.9,1.45,2.0,2.56],[30.02,30.05,30.14,30.17,30.08]); hi_=np.interp(a,[.44,.9,1.45,2.0,2.56],[30.42,30.54,30.58,30.48,30.18]); b=lo_+(hi_-lo_)*r.beta(1.3,1.3); an=np.interp(f,[0,.12,.4,.75,1],[1.25,.75,.28,-.05,-.35])+r.normal(0,.16)+(.25 if b<(lo_+hi_)/2 else -.25); L_=r.uniform(.12,.24); line(lay,[(sg*(a-.5*L_*math.cos(an)),b-.5*L_*math.sin(an)),(sg*a,b+.012),(sg*(a+.5*L_*math.cos(an)),b+.5*L_*math.sin(an))],1,r.uniform(.45,1))
    lay=lay.astype(np.float32)/255; brow_=np.clip(.80*np.clip(brm*1.05,0,1)**1.2*(1+.15*n2)+.75*np.clip(lay,0,1),0,.93); col=col*(1-brow_[...,None])+hair*(1+.3*n3)[...,None]*brow_[...,None]
    under=(sm(24.0,23.6,zz)*sm(-1.2,-2.1,yy)*(1-sm(1.0,1.75,axx))).astype(np.float32); bd=np.clip(np.maximum(bdm,under),0,1); stub=np.clip(dots(260.,31,1.0),0,1); jawm=np.clip(sm(27.2,25.4,zz)*sm(1.35,1.9,axx)*(1-sm(1.25,1.75,np.abs(tt)))*(1-sm(.0,.4,bd)),0,1)*.30+.12*sm(23.8,23.3,zz)*(yy<0); bn=np.clip(bd*(.80+.10*n2+.08*n3),0,.92); col=col*(1-bn[...,None])+np.array([.027,.0155,.011],np.float32)*bn[...,None]; col*=mul(np.clip(stub*(.55*bd+jawm*1.5),0,1),(.42,.40,.42)); col*=mul(jawm,(.80,.82,.86))
    # scalp under the hair
    hl=HAIRLINE(np.abs(tt)).astype(np.float32); sc=sm(-.10,.32,zz-hl+.10*n2+.05*n3).astype(np.float32); pp=110*k; strand=cv2.remap(noise(int(BL*pp)+4,int(20*pp)+4,(.9*pp,.034*pp),41,2),((tt*3.+9.9)*pp).astype(np.float32),cb*pp,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT); sc=np.clip(sc*(1+.12*strand),0,1); col=col*(1-sc[...,None])+np.array([.020,.0118,.0082],np.float32)*(1+.35*strand)[...,None]*sc[...,None]
    print('  skin',round(time.time()-t0,1))
    # ---- parts on the strip and the eyelid rims: colours per vertex
    vc=np.tile(SKIN,(n,1)).astype(np.float32); vr=np.full(n,.5,np.float32); ao_o=None
    def setp(t,c,rg): vc[tag[t]]=c; vr[tag[t]]=rg
    setp('mouth',(.34,.075,.066),.5); nr=len(G['lipring']['ids'])-1; m_=G['lipring']['ids']; 
    for j,c in ((1,(.21,.075,.058)),(2,(.18,.055,.045)),(3,(.14,.035,.03))): vc[m_[j]]=c; vr[m_[j]]=.55
    setp('tongue',(.46,.15,.13),.33); setp('teeth_u',(.74,.665,.53),.22); setp('teeth_l',(.70,.62,.49),.22); setp('lash_L',(.010,.007,.006),.6); setp('lash_R',(.010,.007,.006),.6); setp('car_L',(.33,.115,.092),.22); setp('car_R',(.33,.115,.092),.22)
    for e in 'LR':
        L=G['lid'][e]; ids_,nu=L['ids'],L['nu']; upv=np.arange(ids_.shape[1])<nu
        for j,cu_,cl_,rg in ((1,(.085,.038,.029),(.37,.165,.128),.24),(2,(.055,.025,.02),(.40,.165,.135),.12),(3,(.03,.012,.01),(.16,.06,.05),.3)): vc[ids_[j]]=np.where(upv[:,None],cu_,cl_); vr[ids_[j]]=rg
        i=tag['ear_'+e]; vc[i]=SKIN*np.array([1.02,.86,.82]); vr[i]=.55
    vm=np.zeros(n,np.float32); vm[tag['mouth']]=0; vm[m_[1]]=0; vm[m_[2]]=0; vr[tag['mouth']]=.8; vpaint=np.c_[vc,vr,vm]; at=uv_interp(ids,ba,vpaint[tri].reshape(-1,5),size,W); hd=np.zeros(n,bool); hd[tag['head']]=True; allhead=hd[tri].all(1); cover=ids.reshape(size,W)>=0; isH=np.zeros((size,W),bool); isH[cover]=allhead[ids[ids>=0]]
    # occlusion: closed mouth for the skin, open mouth for what is inside
    eP,_,eth=eye_mesh(); ge=eP.shape; eq=np.arange(ge[0]*ge[1]).reshape(ge[:2]); eqd=np.stack([eq[:-1,:-1],eq[1:,:-1],eq[1:,1:],eq[:-1,1:]],-1).reshape(-1,4); et=np.vstack([eqd[:,[0,1,2]],eqd[:,[0,2,3]]]); EV=np.concatenate([(eP+[sg*EYE[0],-EH,EYE[1]]).reshape(-1,3) for sg in (1,-1)]); ET=np.vstack([et,et+len(EV)//2])
    if ao is None: ao=vertex_occlusion(G,K,N,tri,EV,ET)
    ao1,ao2=[a_.copy() for a_ in ao]; paint.ao=ao
    lash=np.zeros(n,bool); lash[tag['lash_L']]=lash[tag['lash_R']]=True; ins=np.r_[tag['mouth'],tag['teeth_u'],tag['teeth_l'],tag['tongue']]; ao1[ins]=np.clip(ao2[ins]*1.25,.30,1); te_=np.r_[tag['teeth_u'],tag['teeth_l']]; ao1[te_]=np.clip(.45+.8*ao2[te_],0,1); ao1[lash]=.8; lr=np.concatenate([G['lid'][e]['ids'][1:].ravel() for e in 'LR']+[tag['car_L'],tag['car_R']]); ao1[lr]*=.55; aot=uv_interp(ids,ba,ao1[tri].reshape(-1,1),size,W)[...,0]; dk=np.ones(n,np.float32); dk[ins]=np.clip(ao2[ins]*1.5,.0,1)**1.5; dk[te_]=np.clip(.42+1.4*ao2[te_],0,1); dk[tag['tongue']]=np.clip(.22+1.7*ao2[tag['tongue']],0,1); dkt=uv_interp(ids,ba,dk[tri].reshape(-1,1),size,W)[...,0]; print('  occlusion',round(time.time()-t0,1))
    # ---- compose
    out=at[...,:3].copy(); rough=at[...,3].copy(); metal=at[...,4].copy(); metal[:HH][isH[:HH]]=0; out[:HH][isH[:HH]]=col[isH[:HH]]; stripn=noise(size,W,24*k,51,3); y0=int(HS*k)
    rg=.585-.03*n1-.20*np.clip(E(0,27.75,.42,.50)+.55*E(0,28.7,.22,.7)+.90*E(0,31.3,1.25,.8)+.35*E(1.85,28.35,.45,.25),0,1)-.13*lw+.05*n3; rg=rg+pore*pw*.10+.08*bd+.10*sc-.10*sock*.4; rg=rg+.10*np.exp(-np.abs(zz-zm)/.07)*lw+.35*no+.42*np.exp(-(np.abs(zz-zm)/.13)**2)*(~up)*(axx<1.35)*front; rough[:HH][isH[:HH]]=np.clip(rg,.30,.95)[isH[:HH]]
    out[y0:]*=(1+.08*stripn[y0:])[...,None]
    # teeth: gums, gaps, translucent edges; ears: red rim and dark bowl through the occlusion; tongue: groove
    for nm in ('teeth_u','teeth_l'):
        a,b,w_,h_=[int(round(v*k)) for v in STRIP[nm]]; f=np.linspace(0,1,h_)[:,None]; g=np.linspace(0,1,w_)[None]; seg=np.abs(((g*12)%1)-.5)*2; gum=1-sm(.215,.27,f+.045*(seg**2)); c=np.array([.78,.715,.61])*(1-.42*(seg[...,None]**14))*(1-.18*(1-f[...,None])**1.5)*(1-np.array([.10,.05,-.02])*sm(.86,1.,f)[...,None]); c=c*(1-gum[...,None])+np.array([.42,.135,.115])*gum[...,None]; out[b:b+h_,a:a+w_]=c*(1+.05*stripn[b:b+h_,a:a+w_,None]); rough[b:b+h_,a:a+w_]=.34
    a,b,w_,h_=[int(round(v*k)) for v in STRIP['mouth']]; out[y0:]*=np.where(cover[y0:],dkt[y0:],1)[...,None]
    ao3=np.clip(aot,0,1); ao3[:HH]*=1-np.where(isH[:HH],np.where(up,.72*np.exp(-(np.abs(zz-zm)/.055)**1.5),.85*np.exp(-(np.abs(zz-zm)/.105)**2))*(axx<1.40)*front,0); out*=((1-.30)+.30*ao3[...,None])**1.0; ears=np.zeros((size,W),bool)
    for nm in ('ear_L','ear_R'):
        a,b,w_,h_=[int(round(v*k)) for v in STRIP[nm]]; o=out[b:b+h_,a:a+w_]; oa=ao3[b:b+h_,a:a+w_,None]; o*=np.array([1.,.80,.78])*(1-oa)*.9+oa
    # ---- normal map: sculpture minus low-poly normals, plus pores and fine wrinkles (three.js cotangent frame)
    hgt=np.zeros((HH,W),np.float32); fine=nz(.045,61,3); lipw=noise(HH,W,(60*k,5.5*k),62,3)
    hgt+=-pore*pw*.0019+fine*.0006*(1-.5*sc)+n3*.0008+strand*.003*sc-stub*bd*.0015-stub*jawm*.0022+lipw*np.where(up,.0018,.0012)*np.clip(lpm,0,1)*(1-.5*q)*sm(.04,.16,np.abs(zz-zm)); hgt+=-red*0
    gx=cv2.Sobel(hgt,cv2.CV_32F,1,0,ksize=3)/8/np.maximum(lu,2e-3); gy=-cv2.Sobel(hgt,cv2.CV_32F,0,1,ksize=3)/8/np.maximum(lv,2e-3); tu_=du/np.maximum(lu,1e-9)[...,None]; tv_=dv/np.maximum(lv,1e-9)[...,None]; Nd=Nh-(tu_*gx[...,None]+tv_*gy[...,None]); Nd/=np.linalg.norm(Nd,axis=2,keepdims=True)
    nl=Nl[:HH]; T_=du-nl*(du*nl).sum(2,keepdims=True); B_=np.cross(nl,T_); B_*=np.sign((B_*dv).sum(2,keepdims=True)); tl=np.linalg.norm(T_,axis=2)+1e-9; bl=np.abs((dv*unit(B_)).sum(2))+1e-9; gu,gv=1/tl,1/bl; mxx=np.maximum(gu,gv); nx=(Nd*unit(T_)).sum(2)/(gu/mxx); ny=(Nd*unit(B_)).sum(2)/(gv/mxx); nz_=np.maximum((Nd*nl).sum(2),.25); nm=np.zeros((size,W,3),np.float32); nm[...,2]=1; tn_=np.dstack([nx,ny,nz_]); fade=(1-sm(2.6,3.05,np.abs(tt)))*sm(.03,.07,ss)*isH[:HH]; tn_=tn_*fade[...,None]+np.array([0,0,1])*(1-fade[...,None]); nm[:HH]=tn_; sh=noise(size-y0,W,5*k,71,3)*.07; sh[:,:int(616*k)]=0; nm[y0:,:,0]=cv2.Sobel(sh,cv2.CV_32F,1,0)*.25; nm[y0:,:,1]=-cv2.Sobel(sh,cv2.CV_32F,0,1)*.25; nm/=np.linalg.norm(nm,axis=2,keepdims=True)
    # ---- spread the edges into the gaps
    hole=(~cover).astype(np.uint8); lab=cv2.distanceTransformWithLabels(hole,cv2.DIST_L2,3,labelType=cv2.DIST_LABEL_PIXEL); d_,lb=lab; idx=np.zeros(lb.max()+1,np.int64); yx=np.where(hole==0); idx[lb[yx]]=yx[0]*W+yx[1]; src=idx[lb]
    for A_ in (out,rough,metal,ao3,nm): F_=A_.reshape(size*W,-1); F_[:]=F_[src.ravel()]
    os.makedirs(TEX,exist_ok=True); c8=(np.clip(to_srgb(np.clip(out,0,1)),0,1)*255+np.random.default_rng(3).random(out.shape)-.0).clip(0,255).astype(np.uint8); n8=(np.clip(nm*.5+.5,0,1)*255+.5).astype(np.uint8); half=size//2; orm=np.dstack([np.clip(ao3,0,1),np.clip(rough,.05,1),np.clip(metal,0,1)]).astype(np.float32); orm=(cv2.resize(orm,(half,half),interpolation=cv2.INTER_AREA)*255+.5).astype(np.uint8); print('  maps',round(time.time()-t0,1)); return c8,n8,orm
def eye_texture(size=1024):                         # colour and normal of the eyeball (azimuthal): dished iris with fibres, dark limbus, veined sclera
    s=size; y,x=np.mgrid[0:s,0:s].astype(np.float32); x=(x+.5)/s-.5; y=.5-(y+.5)/s; r=np.hypot(x,y); a=np.arctan2(y,x); R0=.150; q=r/R0; rn=np.random.default_rng(8)
    def polar(sc_a,sc_r,seed,o=3): g=noise(256,1024,(sc_r,sc_a),seed,o); g=np.c_[g[:,-64:]*np.linspace(1,0,64)+g[:,:64]*0 if 0 else g]; w=np.linspace(0,1,1024); g=g*(1-sm(.9,1,w))+np.roll(g,-1024,1)*0+g[:,::-1]*sm(.9,1,w)*0+g[:,:1]*sm(.9,1,w); return cv2.remap(g.astype(np.float32),((a+np.pi)/(2*np.pi)*1023).astype(np.float32),(np.clip(q,0,1.3)*190).astype(np.float32),cv2.INTER_LINEAR)
    f1,f2=polar(9,70,1),polar(22,40,2); pup=.355+.0*x; iris=np.array([.044,.0195,.0082],np.float32)*(1+.45*f1+.25*f2)[...,None]; ringc=np.exp(-.5*((q-.50-.03*f2)/.10)**2)[...,None]; iris=iris*(1+.9*ringc*np.array([1.15,1.,.7])); iris*=(1-.62*sm(.72,1.0,q)[...,None]); iris*=(.72+.55*sm(.35,-.6,np.sin(a))*sm(.4,.9,q))[...,None]      # light gathers opposite the lamp
    iris=iris*(sm(pup,pup+.07,q+.012*f1)[...,None])+np.array([.0035,.003,.003])*(1-sm(pup,pup+.07,q+.012*f1)[...,None])
    n=noise(s,s,90,5,4); scl=np.array([.650,.590,.520],np.float32)*(1+.04*n)[...,None]; red=np.clip(sm(1.35,2.5,q),0,1)*.35; scl*=(1-red[...,None]*np.array([.12,.42,.46])); vein=np.zeros((s,s),np.float32)
    for _ in range(46):
        an=rn.uniform(0,2*np.pi); an=an if abs(math.cos(an))>.45 else an*.3; rr=.47; p=[]; w=rn.uniform(.5,1.)
        for j in range(16): p.append((s*(.5+rr*math.cos(an)),s*(.5-rr*math.sin(an)))); rr-=rn.uniform(.008,.017); an+=rn.normal(0,.05); 
        for j in range(len(p)-1): cv2.line(vein,tuple(int(v*16) for v in p[j]),tuple(int(v*16) for v in p[j+1]),float(w*(1-j/16)),1,cv2.LINE_AA,4)
    vein=cv2.GaussianBlur(vein,(0,0),.9*s/1024); scl*=(1-np.clip(vein*.75,0,.7)[...,None]*np.array([.18,.62,.62])); e=sm(.93,1.07,q)[...,None]; col=iris*(1-e)+scl*e; col*=(1-.45*np.exp(-.5*((q-1.0)/.055)**2))[...,None]
    col*=(1-.50*sm(.02,.125,y)-.10*sm(-.06,-.13,y))[...,None]
    h=np.where(q<1,-.55*(1-q**2)*0+.16*f1*sm(.3,.5,q)*(1-sm(.9,1,q)),0).astype(np.float32); gx=cv2.Sobel(cv2.GaussianBlur(h,(0,0),1),cv2.CV_32F,1,0)*.5; gy=cv2.Sobel(cv2.GaussianBlur(h,(0,0),1),cv2.CV_32F,0,1)*.5; m=(1-sm(.88,1.0,q)); dish=.62*np.clip(q,0,1)*m; nx=-(-dish*np.cos(a))*-1-gx*m; ny=(-dish*np.sin(a))+gy*m; nm=np.dstack([nx,ny,np.ones_like(nx)]); nm/=np.linalg.norm(nm,axis=2,keepdims=True)
    return (np.clip(to_srgb(col),0,1)*255+.5).astype(np.uint8),(nm*127.5+128).clip(0,255).astype(np.uint8)
# ---------------------------------------------------------------- geometry cache, helpers for other parts, Blender objects
GEO=TEX+'guy_face_geo.npz'
def make_geometry():
    import time; t0=time.time(); B,_=base(); R=wrinkles(full(sculpt(B))); ch,row,t,s=grid(B,R,500); G=assemble(B,R,ch,row,t,s); K=keys(G); V,Q,QU,T,TU=G['mesh']; names=np.array(list(K)); os.makedirs(TEX,exist_ok=True)
    np.savez_compressed(GEO,V=V.astype(np.float32),Q=Q.astype(np.int32),QU=QU.astype(np.float32),T=T.astype(np.int32),TU=TU.astype(np.float32),names=names,D=np.stack([K[n] for n in names]).astype(np.float32),skin=G['tag']['head'].astype(np.int32)); print('geometry',round(time.time()-t0,1)); return B,R,G,K
def geometry():
    if not os.path.exists(GEO): make_geometry()
    return dict(np.load(GEO))
def on_skin(points,g=None):
    """For hair, brows and beard: nearest place on the face. points (N,3) -> (surface points, normals, {shape key: displacement (N,3)})."""
    g=g or geometry(); V=g['V'].astype(float); Q=g['Q']; T=g['T']; n=len(g['skin']); N=corner_normals(V,Q,T); d,i=cKDTree(V[:n]).query(np.asarray(points,float),k=4); w=1/(d+1e-4)**2; w/=w.sum(1,keepdims=True); f=lambda A:(A[i]*w[...,None]).sum(1); return f(V),unit(f(N)),{str(k):f(D) for k,D in zip(g['names'],g['D'])}
def textures(force=False,state=None):
    fs=[TEX+x for x in ('guy_face_color.jpg','guy_face_normal.png','guy_face_orm.png','guy_eye_color.jpg','guy_eye_normal.png')]
    if force or not all(map(os.path.exists,fs)):
        B,R,G,K=state or make_geometry(); c,n,o=paint(G,B,R,K); ec,en=eye_texture(512); w=lambda f,a,*p:cv2.imwrite(f,a[...,::-1],list(p)); w(fs[0],c,cv2.IMWRITE_JPEG_QUALITY,95); w(fs[1],n,cv2.IMWRITE_PNG_COMPRESSION,9); w(fs[2],o,cv2.IMWRITE_PNG_COMPRESSION,9); w(fs[3],ec,cv2.IMWRITE_JPEG_QUALITY,96); w(fs[4],en)
    return fs
def weights(o,V):
    z=V[:,2]; h=sm(22.55,23.2,z); c=1-sm(21.7,22.5,z); W=dict(head=h,neck=np.clip(1-h-c,0,1),chest=c); tot=sum(W.values())
    for n,w in W.items():
        g=o.vertex_groups.new(name=n); w=w/tot; one=np.where(w>.9995)[0]; g.add(one.tolist(),1.,'REPLACE'); [g.add([int(i)],float(w[i]),'REPLACE') for i in np.where((w>1e-3)&(w<=.9995))[0]]
def blender_mesh(name,V,faces,uvs,D=None):
    import bpy; from bl import link
    me=bpy.data.meshes.new(name); me.from_pydata(np.asarray(V,float).tolist(),[],[list(map(int,f)) for F in faces for f in F]); l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',np.concatenate([np.asarray(u,np.float32).ravel() for u in uvs])); me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool)); me.update(); o=link(bpy.data.objects.new(name,me))
    if D: 
        o.shape_key_add(name='Basis',from_mix=False)
        for n,d in D.items(): k=o.shape_key_add(name=n,from_mix=False); k.value=0.; k.data.foreach_set('co',(np.asarray(V)+d).astype(np.float32).ravel()); k.slider_min=0; k.slider_max=1
    return o
def eye_objects(m,D=True,look=None):
    P,U,th=eye_mesh(); r,c=P.shape[:2]; c-=1; idx=np.arange(r*c).reshape(r,c); idx[0]=idx[0,0]; idx[-1]=idx[-1,0]; used=np.unique(idx); mp=np.full(r*c,-1); mp[used]=np.arange(len(used)); idx=mp[idx]; ix=np.c_[idx,idx[:,:1]]; V=P[:,:-1].reshape(-1,3)[used]; g=lambda A:np.stack([A[:-1,:-1],A[1:,:-1],A[1:,1:],A[:-1,1:]],2).reshape(-1,4,*A.shape[2:]); F,FU=g(ix),g(U); a=(F[:,0]==F[:,3]); b=(F[:,1]==F[:,2]); q=~(a|b); faces=[F[q],F[a][:,[0,1,2]],F[b][:,[0,1,3]]]; uvs=[FU[q],FU[a][:,[0,1,2]],FU[b][:,[0,1,3]]]; A=math.radians(22); cs,sn=math.cos(A),math.sin(A)
    rot=dict(look_left=np.array([[cs,-sn,0],[sn,cs,0],[0,0,1]]),look_right=np.array([[cs,sn,0],[-sn,cs,0],[0,0,1]]),look_up=np.array([[1,0,0],[0,cs,sn],[0,-sn,cs]]),look_down=np.array([[1,0,0],[0,cs,-sn],[0,sn,cs]])); obs=[]
    for sg,nm in ((1,'L'),(-1,'R')):
        E=np.array([sg*EYE[0],-EH,EYE[1]]); W=V if look is None else V@rot[look].T; o=blender_mesh('eye_'+nm,W+E,faces,uvs,{k:V@M.T-V for k,M in rot.items()} if D and look is None else None); o.data.materials.append(m); gr=o.vertex_groups.new(name='head'); gr.add(list(range(len(V))),1.,'REPLACE'); obs.append(o)
    return obs
def build(applied=None,look=None,force=False,state=None):
    """-> [guy_face, eye_L, eye_R]. applied={'smile':1}: a frozen preview without shape keys."""
    from bl import mat
    tx=textures(force,state); g=geometry(); V=g['V'].astype(float); D={str(k):d for k,d in zip(g['names'],g['D'])}
    if applied is not None: V=V+sum((D[k]*f for k,f in applied.items()),np.zeros_like(V)); D=None
    m=mat('mat_guy_face',SKIN.tolist(),.5,map=tx[0],normal=tx[1],orm=tx[2],); me_=mat('mat_guy_eye',(.6,.54,.47),.34,coat=1.,coat_rough=.035,map=tx[3],normal=tx[4]); me_.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.12; m.node_tree.nodes['Principled BSDF'].inputs['Coat Roughness'].default_value=.03
    o=blender_mesh('guy_face',V,(g['Q'],g['T']),(g['QU'],g['TU']),D); o.data.materials.append(m); weights(o,g['V']); return [o]+eye_objects(me_,D is not None,look)
POSES=[('rest',{},None),('blink',dict(blink_L=1,blink_R=1),None),('brow_up',dict(brow_up=1),'look_up'),('brow_down',dict(brow_down=1),'look_left'),('mouth_open',dict(mouth_open=1),None),('smile',dict(smile=1),None),('strain',dict(strain=1),None),('cheeks',dict(cheeks=1),'look_right')]
if __name__=='__main__':
    a=sys.argv[1:]; st=make_geometry() if '--geo' in a or '--tex' in a or not os.path.exists(GEO) else None
    from bl import reset, export
    reset(); obs=build(force='--tex' in a,state=st); export('assets/guy_face.glb',obs)
    if '--keys' in a:                               # preview: every expression side by side
        reset(); al=[]
        for i,(nm,ap,lk) in enumerate(POSES):
            for o in build(ap,lk): o.name=nm+'_'+o.name; o.location=(9.6*(i%4)-14.4,0,-12.8*(i//4)); al.append(o)
        import bpy
        for o in al:                                # share one copy of the materials
            m=o.data.materials[0]; o.data.materials[0]=bpy.data.materials[m.name.split('.')[0]]
        export('out/face_keys.glb',al,morph=False)
