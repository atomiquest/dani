"""Three aged single-coil pickups -> assets/pickups.glb.   Run: bin/heavy python3 src/pickups.py   (deterministic, about 20 s)
Local frame of a pickup: a = along the cover towards the bass side, b = across it towards the bridge, z up; (a,b,z) is right-handed.
A cover is one seamless texture island: the flat top is mapped 1:1, the rolled edge and the wall are unrolled outwards from it.
Every pole piece and every screw has its own painted cell in the metal atlas (top in the middle, chamfer and side unrolled around it)."""
import sys, os, math, time; sys.path.insert(0,'/home/claude/div/lib')
import numpy as np, cv2, bl
T0=time.time(); TEX='/home/claude/div/assets/tex/'; PX=.081780; os.makedirs(TEX,exist_ok=True); cv2.setNumThreads(2)
R=11.2*PX; RB=.13; TOP=.80; GUARD=.23; KW=.59; RF=R-.008-RB; DW=RF+RB*math.pi/2   # half width, edge radius, heights; KW = how much the wall is squeezed in the texture
RP=.24; RH=.2575; LR=.018                                                         # pole radius, hole radius, radius of the hole's lip
T,S,TH=2048,260.,2048//3                                                          # cover atlas: three strips of 2048x682 texels, S texels per cm
MT,CELL,SM,SC,SS=1024,204,290.,250.,3                                             # metal atlas: 5x5 cells, texels per cm for poles / screws, supersampling
SLOT=.036                                                                         # distance from the cover to the dark sleeve in the slot
RIM=.290; HEAD0,HEAD1,HEAD2=.226,.262,.388                                        # screw head: radius, underside, end of the straight rim, top
STYLE={'neck':  dict(k=0,p0=(374.6,161.4),p1=(374.6,223.0),tops=(.870,.888,.912,.919,.842,.861),base=(248,213,162),yel=(226,182,122),y=.60,grime=1.00,scr=300,ding=84,dust=1.0,ox=.40,rust=1.0,seed=11),
       'middle':dict(k=1,p0=(302.8,161.4),p1=(302.8,223.0),tops=(.875,.886,.916,.920,.846,.857),base=(249,217,168),yel=(229,190,132),y=.50,grime=.70,scr=420,ding=52,dust=1.3,ox=.22,rust=.45,seed=23),
       'bridge':dict(k=2,p0=(238.8,162.0),p1=(229.6,224.0),tops=(.878,.894,.909,.918,.840,.865),base=(244,206,153),yel=(217,171,109),y=.75,grime=1.55,scr=220,ding=44,dust=.9,ox=.62,rust=1.8,seed=37)}
class Pickup:
    def __init__(s,name):
        s.name=name; s.__dict__.update(STYLE[name]); p0,p1=[np.array([bl.px2x(p[0]),bl.px2y(p[1])]) for p in (s.p0,s.p1)]
        s.mid=(p0+p1)/2; s.h=30.8*PX; s.e=(p0-p1)/np.linalg.norm(p0-p1); s.f=np.array([-s.e[1],s.e[0]]); r=np.random.default_rng(s.seed)
        s.a=[]                                                                    # where each string crosses the axis of the pickup
        for i in range(6): A=bl.string_y(i,0); B=bl.string_y(i,1)-A; s.a.append((A+B*s.mid[0]-s.mid[1])/(s.e[1]-B*s.e[0]))
        s.holes=[(a+r.normal(0,.0035),r.normal(0,.0035)) for a in s.a]            # moulded holes are never dead centre on the magnets
        s.screws=[(bl.px2y(y)-s.mid[1])/s.e[1] for y in (146.,239.)]
    def world(s,p): p=np.asarray(p,float); return np.c_[s.mid+p[:,:1]*s.e+p[:,1:2]*s.f,p[:,2]]
    def turn(s,n): n=np.asarray(n,float); return np.c_[n[:,:1]*s.e+n[:,1:2]*s.f,n[:,2]]
PU=[Pickup(n) for n in STYLE]

# ---------------------------------------------------------------- painting helpers
def nz(h,w,scale,seed,octv=4,gain=.5): n=bl.noise(h,w,scale,seed,octv,gain); return (n-n.mean())/(n.std()+1e-6)       # zero mean, unit deviation
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)                                                       # smoothstep, a may be larger than b
def mix(c,col,m):                                                                  # blend towards a colour, in place (channel by channel: far fewer copies)
    for j,v in enumerate(np.asarray(col,np.float32)/255): t=v-c[...,j]; t*=m; c[...,j]+=t
    return c
def tint(c,rgb,m): return c*(1+m[...,None]*np.asarray(rgb,np.float32))
def normals(h,seed):                                                               # height in texels -> OpenGL normal map, dithered so that gentle waves do not band
    p=np.pad(h.astype(np.float32),1,mode='edge'); gx=(p[1:-1,2:]-p[1:-1,:-2])/2; gy=(p[2:,1:-1]-p[:-2,1:-1])/2; n=np.dstack([-gx,gy,np.ones_like(gx)]); n/=np.linalg.norm(n,axis=2,keepdims=True)
    n=(n*.5+.5)*255; n[...,:2]+=np.random.default_rng(seed).random(n.shape[:2]+(2,),np.float32)-.5; return np.clip(n+.5,0,255).astype(np.uint8)
def write(name,rgb,q=95): cv2.imwrite(TEX+name,rgb[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,q,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444] if name.endswith('jpg') else [cv2.IMWRITE_PNG_COMPRESSION,2])
def u8(x,seed): return np.clip(x*255+np.random.default_rng(seed).random(x.shape,np.float32),0,255).astype(np.uint8)

class Strokes:                                                                     # hairlines on a 2x supersampled strip, coordinates in cm
    def __init__(s): s.c=np.zeros((TH*2,T*2),np.uint8)
    def draw(s,a,b,v,w=1,taper=True):
        p=np.stack([(T/2+np.asarray(a)*S)*32,(TH/2-np.asarray(b)*S)*32],1).round().astype(np.int32); n=len(p)-1
        for j in range(n): cv2.line(s.c,p[j].tolist(),p[j+1].tolist(),int(v*(min(1,.3+2.4*min(j+.5,n-j-.5)/n) if taper else 1)),w,cv2.LINE_AA,4)
    def done(s): return cv2.resize(s.c,(T,TH),interpolation=cv2.INTER_AREA).astype(np.float32)/255
def scratches(rng,P,n,mess,vmin,vmax,wide=.1):
    st=Strokes(); lane=[(P.a[i]+P.a[i+1])/2 for i in range(5)]+[P.a[0]+.42,P.a[5]-.42]
    for _ in range(n):
        a=lane[rng.integers(7)]+rng.normal(0,.22); b=rng.uniform(-.9,.9); g=rng.normal(0,.28) if rng.random()>mess else rng.uniform(0,math.pi); L=min(2.4,.36*math.exp(rng.normal(0,.8))); bow=rng.normal(0,.05)*L
        v=255*(vmin+(vmax-vmin)*rng.random()**2.4); w=2 if rng.random()<wide else 1; t=np.linspace(-.5,.5,7); reps=rng.integers(3,8) if rng.random()<.22 else 1
        for r in range(reps):                                                      # now and then a whole bundle of parallel hairlines
            o=0 if reps==1 else rng.normal(0,.035); l=L*rng.uniform(.6,1.1); x=t*l+rng.normal(0,.03)*(reps>1); y=bow*(1-4*t*t)+o+rng.normal(0,.0012,7); st.draw(a+x*math.cos(g)-y*math.sin(g),b+x*math.sin(g)+y*math.cos(g),v*(rng.uniform(.4,1) if reps>1 else 1),w)
    return st.done()
def stamp(maps,a,b,rad,fn):                                                        # add fn(x,y) -> one patch per map, x and y in cm around (a,b)
    x0,y0=T/2+a*S,TH/2-b*S; r=int(rad*S)+2; X0,X1,Y0,Y1=max(int(x0)-r,0),min(int(x0)+r,T),max(int(y0)-r,0),min(int(y0)+r,TH)
    if X1<=X0 or Y1<=Y0: return
    x=(np.arange(X0,X1)+.5-x0)/S; y=-(np.arange(Y0,Y1)+.5-y0)/S; x,y=np.meshgrid(x.astype(np.float32),y.astype(np.float32))
    for m,p in zip(maps,fn(x,y)): m[Y0:Y1,X0:X1]+=p

# ---------------------------------------------------------------- cream plastic covers
def paint_cover(P):
    sd=P.seed*100; rng=np.random.default_rng(sd); yy,xx=np.mgrid[0:TH,0:T].astype(np.float32); a=(xx+.5-T/2)/S; b=-(yy+.5-TH/2)/S
    d=np.hypot(a-np.clip(a,-P.h,P.h),b); ex=np.maximum(d-DW,0)*(1/KW-1)*S/(d+1e-6); mx=(xx+(a-np.clip(a,-P.h,P.h))*ex).astype(np.float32); my=(yy-b*ex).astype(np.float32); del xx,yy,ex
    N=lambda s,k,o=4: cv2.remap(nz(TH,T,s,sd+k,o),mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT)      # patterns keep their proportions on the squeezed wall
    th=np.clip((d-RF)/RB,0,math.pi/2); hz=TOP-RB*(1-np.cos(th))-np.maximum(d-DW,0)/KW-GUARD      # hz = height above the pickguard
    q=np.full_like(d,9.); hp=np.zeros_like(d); dx=np.zeros_like(d); dy=np.zeros_like(d)
    for i,(ha,hb) in enumerate(P.holes):
        x,y=a-ha,b-hb; r=np.hypot(x,y); m=r<q; q[m]=r[m]; hp[m]=P.tops[i]-TOP; dx[m]=x[m]; dy[m]=y[m]
    dx/=q+1e-6; dy/=q+1e-6; q-=RH; Q=np.maximum(q,0)                               # q = distance from the rim of the nearest hole
    n1,n2,n3,n4,n5=N(330,1,3),N(85,2),N(24,3),N(7,4,3),N(1.7,5,2); edge=np.sin(2*th); onwall=ss(DW-.05,DW+.03,d); flat=ss(RF+.05,RF-.03,d)
    lane=np.zeros_like(d)
    for i in range(5): lane=np.maximum(lane,np.exp(-((a-(P.a[i]+P.a[i+1])/2)/.30)**2))
    # colour: cream that yellowed in clouds, more towards the edges and around the magnets, paler where picks and fingers keep polishing it
    c=np.empty((TH,T,3),np.float32); c[:]=np.asarray(P.base,np.float32)/255
    Y=np.clip(.42+.17*n1+.045*n2+.24*ss(.30,.90,d)*(1-.5*ss(RF-.05,DW+.22,d))-.22*lane*flat+.20*np.exp(-Q/.14),0,1); pale=ss(RF-.05,DW+.22,d); c=mix(c,P.yel,Y*P.y*(1-.38*pale)); c=tint(c,(.0,.010,.045),pale); c=tint(c,(.8,.9,1.),.0035*n3+.0030*n4+.0035*n5)
    c=tint(c,(.014,-.006,-.036),edge); c=tint(c,(-.05,-.085,-.14),ss(.36,.0,hz)); c=tint(c,(-.03,-.08,-.15),np.exp(-Q/.055))              # light that wandered through the plastic comes back warmer
    h=.00011*n3+.000024*n4+.000008*n5; ro=.350+.040*n1+.042*n2+.022*n3+.012*n5; ro-=.095*lane*flat*np.clip(.6+.4*n2,0,1.4); ro-=.09*edge; ro+=.06*onwall
    # hairlines: pale fresh ones, dark ones that hold dirt, and a haze of tiny ones
    s1=scratches(rng,P,P.scr,.18,.10,1.); s2=scratches(rng,P,int(P.scr*.45*P.grime**.5),.3,.14,1.,.30); s3=scratches(rng,P,P.scr*4,.45,.05,.22,0); ff=1-.75*onwall; s1,s2,s3=s1*ff,s2*ff,s3*ff
    c=mix(c,(250,243,226),np.clip(s1*.72+s3*.42,0,1)); c=mix(c,(96,68,40),np.clip(s2*(.80+.25*n2),0,.88)); ro+=.22*s1+.18*s2+.16*s3; h-=.0012*s1+.0017*s2+.0005*s3
    # pick dings: dents, half-moon cuts, gouges and rubbed patches; outlines are warped so that no two look stamped
    H=np.zeros_like(d); M=np.zeros_like(d); W=np.zeros_like(d); wx,wy=N(15,11,3),N(15,12,3); sc=Strokes()
    def warped(a0,b0,rad,fn,amp):
        x0,y0=int(np.clip(T/2+a0*S,0,T-1)),int(np.clip(TH/2-b0*S,0,TH-1)); r=int(rad*S)+2; Y0,Y1,X0,X1=max(y0-r,0),min(y0+r,TH),max(x0-r,0),min(x0+r,T); g=np.s_[Y0:Y1,X0:X1]
        for m,p in zip((H,M,W),fn(a[g]-a0+amp*wx[g],b[g]-b0+amp*wy[g],n4[g])): m[g]+=p
    for j in range(P.ding*2):
        i=rng.integers(5); pa=(P.a[i]+P.a[i+1])/2+rng.normal(0,.16); pb=float(np.clip(rng.normal(0,.45),-.88,.88)); g=rng.uniform(0,math.pi) if rng.random()<.4 else rng.normal(0,.45); cg,sg=math.cos(g),math.sin(g); kind=rng.random(); dirt=rng.random()**1.3; D=rng.uniform(.0014,.0042)
        if kind<.62:                                                               # dent, mostly tiny
            sy=min(.0052*math.exp(abs(rng.normal(0,.78))),.023); sx=sy*rng.uniform(1.1,3.2); D=min(D,sy*.24)
            def f(x,y,k): u,v=(x*cg+y*sg)/sx,(-x*sg+y*cg)/sy; r=np.sqrt(u*u+v*v); core=ss(1.12,.55,r); rim=np.exp(-((r-1.35)/.30)**2); return D*(.28*rim-core),core*dirt*np.clip(.75+.3*k,0,1),rim*.45
            warped(pa,pb,sx*2.4+.01,f,sy*.45)
        elif kind<.80:                                                             # half-moon left by the edge of a pick, never a full arc
            rr=rng.uniform(.05,.20); wd=rng.uniform(.0022,.0050); sp=min(rng.uniform(.18,.62),.07/rr)
            def f(x,y,k): u,v=x*cg+y*sg,-x*sg+y*cg; an=np.arctan2(v,u); r=np.hypot(u,v)-rr; t=np.clip(1-(np.abs(an)/sp)**2,0,1)**.6; w=wd*(.35+.65*t); core=np.exp(-(r/w)**2)*t; rim=np.exp(-((r-w*1.8)/w)**2)*t; return D*(.35*rim-.9*core),core*dirt*np.clip(.6+.5*k,0,1),rim*.5
            warped(pa-rr*cg,pb-rr*sg,rr+.03,f,.0035)
        elif kind<.88:                                                             # gouge that gets deeper and stops dead
            ln=rng.uniform(.04,.13); wd=rng.uniform(.0035,.0085)
            def f(x,y,k): u,v=(x*cg+y*sg)/ln+.5,(-x*sg+y*cg); t=np.clip(u,0,1)**.7*ss(1.04,.96,u)*(u>0); r=v/(wd*(.3+.7*np.clip(u,0,1))); core=ss(1.2,.5,np.abs(r))*t; rim=np.exp(-((np.abs(r)-1.5)/.4)**2)*t; return D*1.6*(.33*rim-core),core*(.25+.6*dirt)*np.clip(.7+.4*k,0,1),rim*.6
            warped(pa,pb,ln+.03,f,.0025)
        else:                                                                      # rubbed patch: a tight bundle of very short hairlines
            for _ in range(rng.integers(7,20)): l=rng.uniform(.03,.19); o=rng.normal(0,.022); m=rng.normal(0,.05); t=np.linspace(-.5,.5,4)*l+m; sc.draw(pa+t*cg-o*sg,pb+t*sg+o*cg,rng.uniform(50,190))
    for j in range(int(P.ding*.7)):                                                # nicks on the rolled edge
        t=rng.uniform(-P.h,P.h); sgn=rng.choice([-1,1]); dd=rng.uniform(RF-.01,RF+.10); D=rng.uniform(.0010,.0034); dirt=rng.random()**2; pa,pb=t,sgn*dd
        if rng.random()<.3: an=rng.uniform(-1.4,1.4); pa,pb=sgn*(P.h+dd*math.cos(an)),dd*math.sin(an)
        sx=rng.uniform(.006,.034); sy=rng.uniform(.0025,.0065); g=rng.normal(0,.35); cg,sg=math.cos(g),math.sin(g); D*=.62
        def f(x,y,k): r=np.sqrt(((x*cg+y*sg)/sx)**2+((-x*sg+y*cg)/sy)**2); core=ss(1.2,.3,r); return D*(.10*np.exp(-((r-1.4)/.35)**2)-core),core*dirt*np.clip(.7+.4*k,0,1),core*(1-dirt)*.8
        warped(pa,pb,.09,f,.0055)
    sc=sc.done(); h-=.0007*sc; ro+=.20*sc; c=mix(c,(249,242,225),sc*.55)
    h+=H; c=mix(c,(250,241,220),np.clip(W*.34,0,.55)); c=mix(c,(88,62,38),np.clip(M*.95,0,.86)); ro+=.20*np.clip(M,0,1)-.06*np.clip(W,0,1)
    if P.name=='bridge':
        ck=Strokes(); g=2.55+np.cumsum(rng.normal(0,.30,15)); st=.031; ck.draw(P.holes[5][0]-RH*.80+np.cumsum(np.cos(g))*st,P.holes[5][1]+RH*.62+np.cumsum(np.sin(g))*st*.8,235,1,False); ck=ck.done()*np.clip(1.15-Q/.40,0,1); c=mix(c,(58,40,26),np.clip(ck*1.5,0,.88)); h-=.0024*ck
    # grime: a dark caked ring hugging every magnet, a stain bleeding out of it, wiped thinner on the sides the picks rub
    lee=.5+.5*np.abs(dy)-.25*np.abs(dx); gw=.0105*P.grime**.6*np.clip(.75+.35*n2+.45*lee-.2,.2,2.2); ring=ss(gw*1.25,gw*.15,Q+.0016*n4+.0014*n3)*np.clip(.80+.20*n2+.12*n3,.25,1); stain=np.exp(-Q/(.060+.045*P.grime))*np.clip(.50+.24*n2+.14*n3,0,1.2)*flat
    c=mix(c,(156,117,72),np.clip(stain*.20*P.grime**.7,0,.5)); tide=np.exp(-((Q-gw*1.25)/.006)**2)*np.clip(.5+.5*n3,0,1); c=mix(c,(112,82,50),tide*.10); c=mix(c,(57,43,31),np.clip(ring*(.90+.06*n4),0,.95)); h+=.0011*ring*(1+.35*n4+.3*n5); ro=ro+(.80-ro)*np.clip(ring,0,1); ro+=.10*stain
    if P.name=='neck':                                                             # one magnet has rusted and bled into the plastic
        x,y=a-P.holes[1][0],b-P.holes[1][1]; g=np.hypot(x,y); k=np.exp(-np.maximum(g-RH,0)/.075)*np.clip(.50+.5*(-.75*x-.65*y)/g.clip(.01)+.22*n3+.15*n2,0,1.2); c=mix(c,(188,108,48),np.clip(k*.62,0,.75))
    if P.name=='bridge':                                                           # sweat and dust where the picking hand rests, a warm stain lower down, a scab of old grime
        k=np.exp(-(((a-P.a[0]*.72)/.9)**2+((b-.25)/.7)**2))*np.clip(.60+.30*n2+.12*n3+.2*n1,0,1.3); c=mix(c,(172,138,98),np.clip(k*.30,0,.5)); ro+=.08*k
        k=np.exp(-(((a-(P.a[3]+P.a[4])/2)/.55)**2+((b+.1)/.8)**2))*np.clip(.6+.3*n1+.2*n2,0,1.2); c=mix(c,(214,140,84),np.clip(k*.34,0,.5))
    for i,u,v,z in {'neck':[(3,.10,-.25,.055)],'bridge':[(1,-.17,-.26,.115),(2,.13,-.25,.075)]}.get(P.name,[]):                                  # crumbs of black gunk beside a few magnets, exactly where the photo has them
        x,y=a-P.holes[i][0]-u,b-P.holes[i][1]-v; k=ss(z,z*.42,np.hypot(x,y*1.2)+z*(.30*n3+.12*n4)); c=mix(c,(52,40,30),k*.90); h+=.0018*k*(1+.4*n4); ro=ro+(.82-ro)*k
    # wall and crease: a dirt line just above the pickguard, then the dark slot
    crease=ss(.115,-.035,hz+.013*n3+.020*n2); c=mix(c,(120,92,60),np.clip(crease*(.52+.10*n2),0,.7)); ro+=.2*crease; slot=ss(.004,-.060,hz); c=mix(c,(56,41,27),slot*.93); hole=ss(-.004,-.030,q); c=mix(c,(26,19,13),hole*.96); ro=ro+(.9-ro)*np.maximum(slot,hole)
    # dust: specks that gather around the magnets and in the crease, loose grains on top, a few fibres with their own little shadow
    dens=(.0006+.0105*np.exp(-Q/.06)*(q>0)*(d<DW+.02))*np.clip(.7+.6*n2,.08,3); u=rng.random((TH,T),np.float32); dots=(u<dens*P.dust).astype(np.float32); big=cv2.resize((rng.random((TH//2,T//2),np.float32)<.0011*P.dust*cv2.resize(dens/.004,(T//2,TH//2))).astype(np.float32),(T,TH),interpolation=cv2.INTER_LINEAR)
    zt=TOP-RB-GUARD-(d-DW); wd=cv2.GaussianBlur((rng.random((TH,T),np.float32)<P.dust*(.0004+.0085*ss(.12,.0,zt)*(zt>-.03))*(d>DW)).astype(np.float32),(0,0),.95)*4.2; wd=cv2.remap(wd,mx,my,cv2.INTER_LINEAR)*(d>DW)
    du=np.clip(wd+cv2.GaussianBlur(dots,(0,0),.62)*2.1+cv2.GaussianBlur(big,(0,0),.7)*1.2,0,1)*(1-hole)*(1-slot); film=np.clip(.13*np.exp(-Q/.08)+.34*ss(.17,.0,hz)*(1-slot),0,1)*np.clip(.6+.4*n3+.2*n2,0,1.5)*P.dust
    fib,drk,shd=Strokes(),Strokes(),Strokes()
    for j in range(int(15*P.dust)):
        fa,fb=rng.uniform(-P.h-.4,P.h+.4),rng.uniform(-.75,.75)
        if j<7: i=rng.integers(6); an=rng.uniform(0,2*math.pi); fa,fb=P.a[i]+.33*math.cos(an),.33*math.sin(an)
        n=14; ang=rng.uniform(0,2*math.pi)+np.cumsum(rng.normal(0,.20,n)+rng.normal(0,.10)); st=rng.uniform(.10,.42)/n; x,y=fa+np.cumsum(np.cos(ang))*st,fb+np.cumsum(np.sin(ang))*st; v=rng.uniform(130,245); (drk if rng.random()<.4 else fib).draw(x,y,v,1+(j%3==0),False); shd.draw(x-.006,y,v*.6,2,False)
    fib,drk,shd=fib.done()*(1-hole),drk.done()*(1-hole),cv2.GaussianBlur(shd.done(),(0,0),1.3); c=tint(c,(-.26,-.32,-.38),shd*.7); c=mix(c,(190,180,160),np.clip(film,0,.5)); c=mix(c,(216,209,194),np.clip(du*.72,0,.9)); c=mix(c,(236,232,224),np.clip(fib*1.1,0,.95)); c=mix(c,(62,58,62),np.clip(drk*1.1,0,.9)); h+=.0011*du+.0007*(fib+drk); ro=ro+(.92-ro)*np.clip(du+fib+drk+film*.7,0,1)
    # occlusion: magnets stand up beside the plastic, the pickguard hides half of the sky from the foot of the wall
    t=Q+RH-RP; ao=1-.50*(1-t/np.sqrt(t*t+hp*hp)); ao*=np.where(hz>0,.50+.50*ss(0,.42,hz),.50*ss(-.13,.0,hz)+.03); ao*=1-.93*ss(.004,-.045,q); ao*=1-.18*np.clip(M,0,1)
    return np.clip(c,0,1),h*S,np.clip(ro,.16,.96),np.clip(ao,0,1)
def cover_textures(only=None):
    tiles=[paint_cover(P) for P in PU if only in (None,P.name)]; pad=T-TH*3 if only is None else 0
    c,h,r,o=[np.concatenate([t[j] for t in tiles]+([tiles[-1][j][-1:].repeat(pad,0)] if pad else [])) for j in range(4)]
    return u8(c,1),normals(h,2),np.dstack([u8(o,3),u8(r,4),np.zeros(r.shape,np.uint8)])

# ---------------------------------------------------------------- magnets and screws
CROWN,FLAT,SHW,SHH=.004,.140,.100,.058                                              # end of a magnet: slight crown, radius of the flat part, width and height of the rounded shoulder
_t=np.linspace(0,math.pi/2,2001); _A=np.r_[0,np.cumsum(np.hypot(SHW*np.cos(_t[1:]),SHH*np.sin(_t[1:]))*np.diff(_t))]; SIDE=FLAT+float(_A[-1])         # SIDE = unrolled radius at which the straight side begins
def foot_of(drop):                                                                 # unrolled radius of the line where a magnet that stands `drop` above the cover disappears in it
    d=np.maximum(drop-CROWN*((FLAT+SHW*np.sin(_t))/FLAT)**2-SHH*(1-np.cos(_t)),-1); k=np.nonzero(d<=0)[0]; return FLAT+float(_A[k[0]]) if len(k) else SIDE+float(d[-1])*.42
def dome(r): return HEAD1+(HEAD2-HEAD1)*np.maximum(1-(np.minimum(np.asarray(r,float),RIM)/RIM)**2.3,0)**(1/2.3)
_r=np.linspace(0,RIM,4001); _L=np.r_[0,np.cumsum(np.hypot(np.diff(_r),np.diff(dome(_r))))]; RIML=float(_L[-1])
def unroll(r): return np.interp(r,_r,_L)                                            # radius on the screw head -> distance along its surface
def cross(ww,f,L,ew):                                                              # outline of the driver recess, 4 x 14 points, counter-clockwise
    p=[(ww+f-f*math.cos(t),-(ww+f)+f*math.sin(t)) for t in np.radians((45,67.5,90))]; m=.5*(ww+f+L-ew); p+=[(m,-ww*.95)]+[(L-ew+ew*math.sin(u),-.9*ww*math.cos(u)) for u in np.linspace(0,math.pi,7)]+[(m,ww*.95)]; p+=[(ww+f,ww),(ww+f-f*math.cos(math.radians(67.5)),ww+f-f*math.sin(math.radians(67.5)))]
    p=np.array(p); return np.concatenate([p@np.array([[math.cos(k*math.pi/2),math.sin(k*math.pi/2)],[-math.sin(k*math.pi/2),math.cos(k*math.pi/2)]]) for k in range(4)])
RECESS=(.042,.060,.188,.032)
def cellgrid(scale): n=CELL*SS; g=(np.arange(n)+.5-n/2)/(scale*SS); x,y=np.meshgrid(g.astype(np.float32),(-g).astype(np.float32)); return n,x,y,np.hypot(x,y)
def streaks(n,across,along,ang,seed,octv=2):                                       # brushed noise: fine across, long along, turned by ang
    m=int(n*1.45); s=nz(m,m,(across,along),seed,octv); return cv2.warpAffine(s,cv2.getRotationMatrix2D((m/2,m/2),math.degrees(ang),1),(m,m),flags=cv2.INTER_LINEAR)[(m-n)//2:(m-n)//2+n,(m-n)//2:(m-n)//2+n]
def rings(r,px,seed):                                                              # lathe marks: only the finest ones, no broad bands
    t=np.random.default_rng(seed).normal(0,1,400).astype(np.float32); t=(t-cv2.GaussianBlur(t[None],(0,0),1.6)[0])*1.25; return np.interp(r*px,np.arange(400),t).astype(np.float32)
def spots(n,rng,num,where,r0,r1):                                                  # irregular round specks; where(rng) -> position in cell units 0..1
    m=np.zeros((n,n),np.uint8)
    for _ in range(num): x,y=where(rng); cv2.circle(m,(int(x*n*16),int(y*n*16)),int(16*rng.uniform(r0,r1)*rng.random()**.6)+8,int(rng.uniform(130,255)),-1,cv2.LINE_AA,4)
    return m.astype(np.float32)/255
def abrasion(n,rng,ang,num,jit,lo,hi,wmax=3):                                      # single grinding scratches: own length, depth and slightly different angle each
    m=np.zeros((n,n),np.uint8)
    for _ in range(num): g=ang+rng.normal(0,jit); L=n*rng.uniform(.06,.55)*rng.random()**.5; x,y=rng.uniform(.08,.92,2)*n; dx,dy=math.cos(g)*L/2,math.sin(g)*L/2; cv2.line(m,(int((x-dx)*16),int((y+dy)*16)),(int((x+dx)*16),int((y-dy)*16)),int(rng.uniform(lo,hi)),int(rng.integers(1,wmax+1)),cv2.LINE_AA,4)
    return m.astype(np.float32)/255
def polar(rng,lo,hi,scale): r=lo+(hi-lo)*rng.random(); t=rng.uniform(0,2*math.pi); return .5+r*math.cos(t)*scale/CELL,.5-r*math.sin(t)*scale/CELL
def paint_pole(P,i):
    sd=P.seed*1000+i*37; rng=np.random.default_rng(sd); n,x,y,r=cellgrid(SM); ex=np.maximum(r-SIDE,0)*(1/.42-1)/(r+1e-6); g=np.arange(n,dtype=np.float32); mx,my=(g+x*ex*SM*SS).astype(np.float32),(g[:,None]-y*ex*SM*SS).astype(np.float32); N=lambda s,k,o=4: cv2.remap(nz(n,n,s,sd+k,o),mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT); ang=rng.uniform(0,math.pi); turned=rng.uniform(.25,1.) if rng.random()<.6 else rng.uniform(1.2,2.0)
    n1,n2,n3,n4=N(170,1,3),N(44,2),N(13,3),N(3.6,4,3); top=ss(FLAT+.022,FLAT-.040,r); side=ss(SIDE-.010,SIDE+.004,r); sh=np.clip(1-top-side,0,1); face=1-side; foot=foot_of(P.tops[i]-TOP)
    s1=streaks(n,3.0,200,ang,sd+5); s2=N(2.6,6,2); s3=abrasion(n,rng,ang,190,.13,25,215,3); s4=abrasion(n,rng,ang,110,.11,40,235,3); s5=abrasion(n,rng,ang+rng.uniform(.5,1.4),30,.45,40,230,3); tr=rings(r,SM/1.15,sd+8); tr*=turned*np.clip(.75+.5*n1,.1,1.6)
    ox=np.clip(P.ox+.22*n1+.12*n2+.04*n3,0,1); co=np.cos(np.arctan2(y,x)-rng.normal(.26,.20)); wear=np.clip(.70+.16*n1+.20*n2+.16*n3,0,1)*np.abs(co)**1.7*np.where(co>0,rng.uniform(.75,1.1),rng.uniform(.85,1.2))*ss(FLAT+.006,FLAT+.046,r)*ss(SIDE-.002,SIDE-.040,r)       # black oxide, burnished to bare steel on the two flanks that the picks pass (bass and treble side)
    c=np.empty((n,n,3),np.float32); c[:]=np.array((45,42,37),np.float32)/255; c=mix(c,(33,31,28),ox*.75); c=mix(c,(56,52,46),sh*.6); c=mix(c,(208,202,190),np.clip(wear*.98,0,.96)); c=mix(c,(142,137,128),top*np.clip(.13*s3+.18*s5,0,.3)); c=mix(c,(30,27,24),top*s4*.35); c=tint(c,(1,.98,.95),.030*n3+.024*n4+.012*s2)
    ro=.255+.06*ox*top+top*(.010*s1+.014*s2-.05*s3+.10*s4+.04*s5)-.030*sh-.095*np.clip(wear,0,1)+.012*n3; me=.95-.05*ox; h=(top+.35*sh)*(.000020*s1+.000016*s2-.00025*s3-.00036*s4-.00042*s5+.000045*tr)+.000026*n4+.00005*n3*sh
    c=mix(c,(50,46,41),side*(.85+.1*n2).clip(0,1)); ro=ro*(1-side)+side*(.56+.05*n3); me=me*(1-side)+side*.70; h+=side*(.0008*n3+.0003*n4)                                                                        # sand-cast side
    por=spots(n,rng,rng.integers(5,12),lambda g:polar(g,.0,FLAT*1.2,SM),1.0,4.6); por=por*(.7+.3*np.clip(n4,-1,1)); c=mix(c,(20,17,15),np.clip(por,0,1)*.85); ro+=.3*por; h-=.0020*cv2.GaussianBlur(por,(0,0),1.3)                              # casting pores
    nick=spots(n,rng,rng.integers(3,8),lambda g:polar(g,FLAT+.02,SIDE-.03,SM),1.6,5.); c=mix(c,(40,37,33),nick*.55); h-=.0011*cv2.GaussianBlur(nick,(0,0),1.6)
    nr=P.rust*(1.7 if (P.name=='neck' and i==1) else rng.uniform(.12,.6)); ru=spots(n,rng,int(16*nr),lambda g:polar(g,FLAT-.02,SIDE+.02,SM),.9,4.4)+spots(n,rng,int(7*nr),lambda g:polar(g,0,FLAT,SM),.7,2.6); ru=np.clip(ru*(.75+.35*n4),0,1)
    k=np.clip(.45+.32*n3+.2*n4,0,1)[...,None]; rc=(np.array((66,40,26),np.float32)*(1-k)+np.array((124,76,43),np.float32)*k)/255; c=c+(rc-c)*(ru*.72)[...,None]; ro=ro+(.86-ro)*ru; me=me*(1-.9*ru); h+=.0006*ru*(1+.4*n4)
    gr=ss(foot-.010,foot+.006,r+.0022*n2+.0010*n3); c=mix(c,(26,20,15),gr*.88); ro=ro+(.84-ro)*gr; me=me*(1-.80*gr); du=spots(n,rng,int(15*P.dust),lambda g:(g.random(),g.random()),.6,1.8); c=mix(c,(168,160,146),du*.38); ro+=.3*du; me=me*(1-.6*du)
    return np.clip(c,0,1),h*SM*SS,np.clip(ro,.18,.96),np.clip(me,0,1),(1-.40*ss(foot-.045,foot+.002,r))*(1-.8*ss(foot,foot+.02,r))-.35*np.clip(por,0,1)
def paint_screw(P,j):
    sd=P.seed*1000+500+j*53; rng=np.random.default_rng(sd); n,x,y,r=cellgrid(SC); N=lambda s,k,o=4: nz(n,n,s,sd+k,o); n1,n2,n3,n4=N(150,1,3),N(40,2),N(12,3),N(3.4,4,3)
    m=np.zeros((n,n),np.uint8); o=cross(*RECESS); rr=np.hypot(*o.T); o=o*(unroll(rr)/rr)[:,None]; cv2.fillPoly(m,[np.round((np.c_[o[:,0],-o[:,1]]*SC*SS+n/2)*16).astype(np.int32)],255,cv2.LINE_AA,4); inside=m.astype(np.float32)/255; dist=cv2.distanceTransform((m<128).astype(np.uint8),cv2.DIST_L2,5)/(SC*SS)       # cm from the recess
    c=np.empty((n,n,3),np.float32); c[:]=np.array((184,170,146),np.float32)/255; tar=np.clip(P.ox*.8+.24*n1+.14*n2+.55*ss(.20,.31,r),0,1); c=mix(c,(84,67,46),tar*.80); c=tint(c,(1,.98,.94),.012*n3+.010*n4); lat=rings(r,SC/1.3,sd+5)*np.clip(.6+.5*n1,0,1.4)
    c=tint(c,(1,1,1),.028*lat); ro=.195+.16*tar+.030*n3+.02*n4; me=.97-.12*tar; h=.00010*lat+.00006*n4+.00012*n3
    for _ in range(26):                                                            # a driver slipped here more than once
        t=rng.uniform(0,2*math.pi); r0=rng.uniform(.05,.20); l=rng.uniform(.03,.15); g=t+rng.normal(0,.9); w=np.zeros((n,n),np.uint8); q0=[(n/2+(r0*math.cos(t))*SC*SS)*16,(n/2-(r0*math.sin(t))*SC*SS)*16]; q1=[q0[0]+l*math.cos(g)*SC*SS*16,q0[1]-l*math.sin(g)*SC*SS*16]
        cv2.line(w,(int(q0[0]),int(q0[1])),(int(q1[0]),int(q1[1])),int(rng.uniform(50,220)),int(rng.integers(1,4)),cv2.LINE_AA,4); w=w.astype(np.float32)/255; c=mix(c,(190,178,156),w*.30); h-=.0006*w; ro+=.12*w
    lip=np.exp(-dist/.011)*(1-inside); c=mix(c,(196,184,162),lip*np.clip(.50+.35*n3,0,1)); ro-=.04*lip; chew=spots(n,rng,16,lambda g:(lambda p:(.5+p[0]*SC/CELL,.5-p[1]*SC/CELL))(o[g.integers(56)]*1.03),2.,8.)*(1-inside); h-=.0018*cv2.GaussianBlur(chew,(0,0),1.5); c=mix(c,(120,104,80),chew*.4)
    pit=spots(n,rng,int(70*P.rust+40),lambda g:polar(g,.03,.36,SC),.8,4.8); pat=ss(1.55,2.5,n2*.75+n3*.35+n1*.4+.8*ss(.22,.34,r)); co=np.clip(pit*(.6+.3*n4)+pat*(.6+.3*n3),0,1); k=np.clip(.45+.35*n3,0,1)[...,None]; rc=(np.array((74,55,38),np.float32)*(1-k)+np.array((146,104,62),np.float32)*k)/255
    c=c+(rc-c)*(co*.82)[...,None]; ro=ro+(.80-ro)*co; me=me*(1-.72*co); h+=-.0010*cv2.GaussianBlur(pit,(0,0),1.2)+.0005*pat*n4; film=np.exp(-dist/.022)*(1-inside)*np.clip(.35+.4*n2,0,1); c=mix(c,(78,58,38),film*.5); ro+=.15*film; me=me*(1-.3*film)
    foot=ss(RIML+.004,RIML+.034,r+.006*n2); dark=np.clip(inside*(.90+.06*n3)+foot*.85,0,1); c=mix(c,(20,15,11),dark); ro=ro+(.80-ro)*dark; me=me*(1-.80*dark); du=spots(n,rng,int(60*P.dust),lambda g:(g.random(),g.random()),.7,2.4); c=mix(c,(196,188,174),du*.5); ro+=.35*du; me=me*(1-.7*du)
    return np.clip(c,0,1),h*SC*SS,np.clip(ro,.16,.96),np.clip(me,0,1),1-.90*inside-.5*foot
def metal_textures():
    C=np.zeros((MT,MT,3),np.float32)+.2; H,Ro,Me,O=[np.zeros((MT,MT),np.float32)+v for v in (0,.75,.4,.2)]; job=[(P.k*6+i,paint_pole,P,i) for P in PU for i in range(6)]+[(18+P.k*2+j,paint_screw,P,j) for P in PU for j in range(2)]
    for k,f,P,i in job:
        X,Y=2+CELL*(k%5),2+CELL*(k//5)
        for A,v in zip((C,H,Ro,Me,O),f(P,i)): A[Y:Y+CELL,X:X+CELL]=cv2.resize(v,(CELL,CELL),interpolation=cv2.INTER_AREA)/(SS if A is H else 1)
    return u8(C,5),normals(H,6),np.dstack([u8(np.clip(O,0,1),7),u8(Ro,8),u8(Me,9)])

# ---------------------------------------------------------------- geometry
def wave(P):                                                                       # moulded plastic is never quite flat: a few slow waves, a few hundredths of a millimetre
    r=np.random.default_rng(P.seed+5); W=[]
    for _ in range(8): l=r.uniform(.9,3.8); v=r.normal(0,1,3); v/=np.linalg.norm(v); W.append((v*2*math.pi/l,r.uniform(0,6.28),.00062*l))
    def f(p,n):
        p,n=np.asarray(p,float),np.asarray(n,float); w=np.zeros(len(p)); g=np.zeros_like(p)
        for k,ph,A in W: t=p@k+ph; w+=A*np.sin(t); g+=(A*np.cos(t))[:,None]*k
        g-=n*(g*n).sum(1,keepdims=True); m=n-g; return p+n*w[:,None],m/np.linalg.norm(m,axis=1,keepdims=True)
    return f
class Build:                                                                       # collects vertices, normals, uvs and faces of one object
    def __init__(s): s.v,s.n,s.t,s.f,s.c=[],[],[],[],0
    def add(s,v,n,t): s.v.append(np.asarray(v,float)); s.n.append(np.asarray(n,float)); s.t.append(np.asarray(t,float)); k=s.c; s.c+=len(v); return np.arange(k,s.c)
    def strip(s,A,B): s.f+=[(A[j],A[(j+1)%len(A)],B[(j+1)%len(A)],B[j]) for j in range(len(A))]
    def fan(s,A,c): s.f+=[(A[j],A[(j+1)%len(A)],c) for j in range(len(A))]
    def done(s,name,mat):
        V,N,U=np.concatenate(s.v),np.concatenate(s.n),np.concatenate(s.t); F=[]
        for f in s.f:                                                              # wind every face so that it looks the way its normals point
            p=V[list(f)]; g=np.cross(p[1]-p[0],p[2]-p[0]); g=g+(np.cross(p[2]-p[0],p[3]-p[0]) if len(f)==4 else 0); F.append(f if g@N[list(f)].sum(0)>=0 else f[::-1])
        o=bl.setmat(bl.mesh(name,V,F,U),mat); o.data.normals_split_custom_set_from_vertices(N.tolist()); return o
def contour(h,ne=30,ns=24):                                                        # (a of the axis point, normal a, normal b) counter-clockwise around the cover
    t=np.radians(np.linspace(-90,90,ne+1)[:-1]); k=2*h*np.arange(ns)/ns; z=np.zeros(ns); return np.concatenate([np.c_[np.full(ne,h),np.cos(t),np.sin(t)],np.c_[h-k,z,z+1],np.c_[np.full(ne,-h),-np.cos(t),-np.sin(t)],np.c_[k-h,z,z-1]])
def uv_cover(P,a,b): return np.c_[(T/2+a*S)/T,1-(P.k*TH+TH/2-b*S)/T]
def make_cover(P,mat):
    from mathutils.geometry import delaunay_2d_cdt
    B=Build(); C=contour(P.h); wv=wave(P)
    def ring(r,z,d,t): n=np.c_[C[:,1]*math.sin(t),C[:,2]*math.sin(t),np.full(len(C),math.cos(t))]; p,m=wv(np.c_[C[:,0]+r*C[:,1],r*C[:,2],np.full(len(C),z)],n); return B.add(P.world(p),P.turn(m),uv_cover(P,C[:,0]+d*C[:,1],d*C[:,2]))
    t=[math.pi/2*k/7 for k in range(8)]; L=[ring(RF+RB*math.sin(q),TOP-RB*(1-math.cos(q)),RF+RB*q,q) for q in t]; draft=math.radians(1.)
    for z in (.54,.38,.27,.20): L.append(ring(R-.008+(TOP-RB-z)*math.tan(draft),z,DW+(TOP-RB-z)*KW,math.pi/2-draft))
    L.append(ring(R+.0075,-.20,DW+(TOP-RB-.20)*KW+.018,math.pi/2-draft))
    for A,Z in zip(L,L[1:]): B.strip(A,Z)
    K=40; q=2*math.pi*np.arange(K)/K; co,si=np.cos(q),np.sin(q); pts=[np.c_[C[:,0]+RF*C[:,1],RF*C[:,2]]]; seg=[(j,(j+1)%len(C)) for j in range(len(C))]; idx=[L[0]]; n0=len(C)
    for ha,hb in P.holes:
        lip=[]
        for r,z,ruv,g in [(RH+LR-LR*math.sin(g),TOP-LR*(1-math.cos(g)),RH+LR-LR*g,g) for g in np.radians((0,30,60,90))]+[(RH-.003,TOP-.15,RH+LR-LR*math.pi/2-.08,math.pi/2)]:
            p,m=wv(np.c_[ha+r*co,hb+r*si,np.full(K,z)],np.c_[-co*math.sin(g),-si*math.sin(g),np.full(K,math.cos(g))]); lip.append(B.add(P.world(p),P.turn(m),uv_cover(P,ha+ruv*co,hb+ruv*si)))
        for A,Z in zip(lip,lip[1:]): B.strip(A,Z)
        pts.append(np.c_[ha+(RH+LR)*co,hb+(RH+LR)*si]); seg+=[(n0+j,n0+(j+1)%K) for j in range(K)]; idx.append(lip[0]); n0+=K
    g=.165; r=np.random.default_rng(P.seed+9); G=np.array([(i*g+(j%2)*g/2,j*g*.866) for i in range(-25,26) for j in range(-6,7)])+r.normal(0,.012,(51*13,2)); d=np.hypot(G[:,0]-np.clip(G[:,0],-P.h,P.h),G[:,1]); keep=d<RF-.05
    for ha,hb in P.holes: keep&=np.hypot(G[:,0]-ha,G[:,1]-hb)>RH+LR+.045
    G=G[keep]; p,m=wv(np.c_[G,np.full(len(G),TOP)],np.tile((0,0,1.),(len(G),1))); idx.append(B.add(P.world(p),P.turn(m),uv_cover(P,G[:,0],G[:,1]))); pts.append(G); idx=np.concatenate(idx); pts=np.concatenate(pts)
    from mathutils import Vector
    vo,_,fo,ov,_,_=delaunay_2d_cdt([Vector(p) for p in pts.tolist()],seg,[],0,1e-6,True); assert len(vo)==len(pts)
    for f in fo:
        w=[ov[j][0] for j in f]; c=pts[w].mean(0)
        if all(np.hypot(c[0]-ha,c[1]-hb)>RH+LR*.9 for ha,hb in P.holes): B.f.append(tuple(idx[w]))
    return B.done('pickup_cover_'+P.name,mat)
def uv_cell(k,x,y,s): return np.c_[(2+CELL*(k%5)+CELL/2+x*s)/MT,1-(2+CELL*(k//5)+CELL/2-y*s)/MT]
def make_poles(P,mat):
    B=Build(); K=40; q=2*math.pi*np.arange(K)/K; co,si=np.cos(q),np.sin(q); r=np.random.default_rng(P.seed+21)
    for i,a in enumerate(P.a):
        k=P.k*6+i; tilt=r.normal(0,.013,2).clip(-.026,.026); lean=r.normal(0,.004,2); zt=P.tops[i]; v=r.normal(0,.0035,5); w=sum(v[j]*np.cos((j+1)*q+j*2.1+i) for j in range(4))                               # ground slightly out of true, the shoulder rounded by hand
        def ring(rad,z,ruv,s0,off=0.,top=1):                                       # s0 = slope of the surface at that radius, None = vertical side
            rr=rad+w*off; x,y=rr*co,rr*si; zz=np.full(K,z,float)+(x*tilt[0]+y*tilt[1])*top; n=np.c_[co,si,np.zeros(K)] if s0 is None else np.c_[co*s0-tilt[0],si*s0-tilt[1],np.ones(K)]; n/=np.linalg.norm(n,axis=1,keepdims=True)
            return B.add(P.world(np.c_[a+x+lean[0]*(zz-TOP),y+lean[1]*(zz-TOP),zz]),P.turn(n),uv_cell(k,ruv*co,ruv*si,SM))
        cr=lambda x:CROWN*(x/FLAT)**2; cs=lambda x:2*CROWN*x/FLAT**2; L=[ring(.075,zt-cr(.075),.075,cs(.075)),ring(FLAT,zt-cr(FLAT),FLAT,cs(FLAT),1.)]
        for t in np.radians((14,28,41,53,65,77)): x=FLAT+SHW*math.sin(t); L.append(ring(x,zt-cr(x)-SHH*(1-math.cos(t)),FLAT+float(np.interp(t,_t,_A)),cs(x)+SHH/SHW*math.tan(t),math.cos(t)))
        zs=zt-cr(RP)-SHH; L+=[ring(RP,zs,SIDE,None),ring(RP,zs-.09,SIDE+.038,None,0.,0),ring(RP,.56,SIDE+.066,None,0.,0)]
        c=B.add(P.world([(a+lean[0]*(zt-TOP),lean[1]*(zt-TOP),zt)]),P.turn([(-tilt[0],-tilt[1],1)]),uv_cell(k,np.zeros(1),np.zeros(1),SM))[0]; B.fan(L[0],c)
        for A,Z in zip(L,L[1:]): B.strip(A,Z)
    return B.done('pickup_poles_'+P.name,mat)
def make_screws(P,mat):
    B=Build(); r=np.random.default_rng(P.seed+33); o=cross(*RECESS); K=len(o); tn=np.roll(o,-1,0)-np.roll(o,1,0); nn=np.c_[tn[:,1],-tn[:,0]]; nn/=np.linalg.norm(nn,axis=1,keepdims=True); ph=np.unwrap(np.arctan2(o[:,1],o[:,0])); un=ph[0]+2*math.pi*np.arange(K)/K
    for j,a in enumerate(P.screws):
        k=18+P.k*2+j; g=r.uniform(0,math.pi/2); Rz=np.array([[math.cos(g),math.sin(g)],[-math.sin(g),math.cos(g)]]); tilt=r.normal(0,.022,2).clip(-.04,.04); V,N,U=[],[],[]
        def put(xy,z,n,L):                                                         # L = unrolled radius per vertex
            xy=np.asarray(xy); rad=np.hypot(*xy.T); d=xy/np.maximum(rad,1e-9)[:,None]; w=xy@Rz; z=np.broadcast_to(z,rad.shape)+w@tilt; n=np.c_[n[:,:2]@Rz-tilt,n[:,2]]; n/=np.linalg.norm(n,axis=1,keepdims=True); return B.add(P.world(np.c_[a+w[:,0],w[:,1],z]),P.turn(n),uv_cell(k,d[:,0]*L,d[:,1]*L,SC))
        def dn(rad): e=1e-4; s=(dome(rad+e)-dome(np.maximum(rad-e,0)))/(2*e); return np.maximum(s,-14.)
        def circ(rad,z,t,flatn=None):
            p=ph+(un-ph)*t; d=np.c_[np.cos(p),np.sin(p)]; q=np.full(K,rad); s=dn(q); n=np.c_[-d*s[:,None],np.ones(K)] if flatn is None else np.c_[d,np.full(K,flatn)]; L=unroll(q) if z is None else np.full(K,RIML+HEAD1-z); return put(d*rad,dome(q) if z is None else z,n,L)
        Q=[circ(.282,HEAD0,1,-.6),circ(RIM,HEAD0+.010,1,0.),circ(RIM,HEAD1-.004,1,.02),circ(.2885,None,1),circ(.282,None,1),circ(.268,None,1),circ(.250,None,.85),circ(.230,None,.6),circ(.213,None,.35)]
        def lip(off,dz,up): p=o+nn*off; rad=np.hypot(*p.T); s=dn(rad); d=p/rad[:,None]; return put(p,dome(rad)-dz,np.c_[-d*s[:,None]*up-nn*(1-up),np.full(K,max(up,.05))],unroll(rad))
        Q+=[lip(.0065,0,1.),lip(.0015,.0010,.75),lip(-.0020,.0065,.2)]
        for pr,z in (((.030,.018,.122,.022),.305),((.025,.012,.074,.016),.258)): p=cross(*pr); m=np.roll(p,-1,0)-np.roll(p,1,0); m=np.c_[-m[:,1],m[:,0]]; m/=np.linalg.norm(m,axis=1,keepdims=True); Q.append(put(p,z,np.c_[m,np.full(K,.55)],unroll(np.hypot(*p.T))))
        for A,Z in zip(Q,Q[1:]): B.strip(A,Z)
        B.fan(Q[-1],put(np.zeros((1,2)),.243,np.array([[0,0,1.]]),np.zeros(1))[0]); q=2*math.pi*np.arange(16)/16; d=np.c_[np.cos(q),np.sin(q)]; X=[B.add(P.world(np.c_[a+d[:,0]*.17,d[:,1]*.17,np.full(16,z)]),P.turn(np.c_[d,np.zeros(16)]),uv_cell(24,d[:,0]*v,d[:,1]*v,SC)) for z,v in ((HEAD0+.01,.1),(-.30,.3))]; B.strip(*X)
    return B.done('pickup_screws_'+P.name,mat)
def make_dark(P,mat):                                                              # black fibre plates in the slot around the cover and below the magnet holes
    B=Build(); C=contour(P.h,20,2); up=np.tile((0,0,1.),(len(C),1)); f=lambda r,z:B.add(P.world(np.c_[C[:,0]+r*C[:,1],r*C[:,2],np.full(len(C),z)]),P.turn(up),np.zeros((len(C),2)))
    B.strip(f(R+.17,.15),f(R-.03,.15)); B.f.append(tuple(f(R-.03,.655))); inn=np.c_[P.turn(np.c_[-C[:,1:],np.zeros(len(C))])]; g=lambda r,z:B.add(P.world(np.c_[C[:,0]+r*C[:,1],r*C[:,2],np.full(len(C),z)]),inn,np.zeros((len(C),2))); B.strip(g(R+SLOT,.205),g(R+SLOT,.15))
    return B.done('pickup_plates_'+P.name,mat)
def main():
    c,n,o=cover_textures(); write('pickup_cover_color.jpg',c); write('pickup_cover_normal.png',n); write('pickup_cover_orm.png',o); del c,n,o; print('covers painted %.1f s'%(time.time()-T0))
    c,n,o=metal_textures(); write('pickup_metal_color.jpg',c); write('pickup_metal_normal.png',n); write('pickup_metal_orm.png',o); print('metal painted %.1f s'%(time.time()-T0))
    bl.reset(); M=lambda name,t:bl.mat(name,coat_rough=.03,map=TEX+t+'_color.jpg',normal=TEX+t+'_normal.png',orm=TEX+t+'_orm.png'); mc,mp,ms=M('mat_pickup_cover','pickup_cover'),M('mat_pickup_pole','pickup_metal'),M('mat_pickup_screw','pickup_metal'); md=bl.mat('mat_pickup_dark',(.066,.041,.023),rough=1.,coat_rough=.03)                        # Blender's own default (.03): no empty clearcoat extension, plain standard shader in three.js
    ob=[f(P,m) for P in PU for f,m in ((make_cover,mc),(make_poles,mp),(make_screws,ms),(make_dark,md))]
    for o in ob: print(o.name,sum(len(p.vertices)-2 for p in o.data.polygons))
    bl.export('assets/pickups.glb',ob); print('done %.1f s'%(time.time()-T0))
if __name__=='__main__': main()
