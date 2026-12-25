#!/usr/bin/env python3
"""Paints the worn three-tone sunburst finish of the guitar body: colour, normal, ORM and coat maps (front, side, back).
Planar domain x -15..33 cm, y -18..18 cm. Stages: analyse (photo -> layer fields), wood, front, side, back.  bin/heavy python3 src/finish.py [stage ...]"""
import cv2, numpy as np, os, sys, time
ROOT='/home/claude/div'; OUT=ROOT+'/assets/tex/'; TMP='/tmp/finish_'; cv2.setNumThreads(2)
W,H=4096,3072; PX=W/48.; F32=np.float32
KX,OX,KY,OY=.02044500*PX,(15-180*.08178)*PX,.02044500*PX,(18-190.5*.08178)*PX        # photo x4 px -> domain px
T0=time.time(); say=lambda *a:print(f'{time.time()-T0:6.1f}s',*a,flush=True)
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
G=lambda im,s:cv2.GaussianBlur(im,(0,0),float(s),borderType=cv2.BORDER_REFLECT)
lin=lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4).astype(F32)
srgb=lambda c:np.where(c<=.0031308,c*12.92,1.055*np.clip(c,0,None)**(1/2.4)-.055).astype(F32)
hexlin=lambda r,g,b:lin(np.array([b,g,r],F32)/255.)                                   # sRGB 0..255 -> linear, OpenCV channel order
def domain(im,w=W,h=H,interp=cv2.INTER_CUBIC,border=cv2.BORDER_REPLICATE):              # photo x4 image -> planar domain
    s=w/W; M=np.float32([[KX*s,0,OX*s],[0,KY*s,OY*s]]); return cv2.warpAffine(im,M,(w,h),flags=interp,borderMode=border)
def poly(pts,s=1.): p=np.array(pts,np.float64); return np.round(np.c_[p[:,0]*KX+OX,p[:,1]*KY+OY]*s).astype(np.int32)
GUARD=[(790,1005),(735,1000),(735,990),(733,1030),(725,1090),(700,1160),(660,1220),(600,1295),(550,1350),(530,1380),(527,1420),(550,1460),(590,1485),(650,1485),(720,1470),(800,1430),(900,1380),(980,1340),(1060,1300),(1130,1270),(1200,1255),(1300,1255),(1400,1280),(1500,1325),(1580,1355),(1680,1375),(1760,1377),(1840,1365),(1890,1340),(1905,1320),(1895,1310),(1840,1305),(1760,1290),(1690,1260),(1640,1210),(1610,1150),(1597,1070),(1602,1000),(1625,930),(1645,900),(1753,635),(1780,580),(1790,545),(1775,515),(1745,505),(1700,512),(1620,530),(1540,545),(1470,550),(1400,545),(1330,530),(1260,505),(1200,478),(1170,460),(1100,435),(1030,418),(960,410),(900,412),(850,420),(810,440),(780,465),(755,495),(740,530),(735,560),(732,592)]
BRIDGE=[(572,590),(800,590),(800,955),(745,1006),(588,1006),(572,900)]
JACK=[(312,1385),(312,1330),(345,1240),(400,1155),(460,1090),(510,1062),(545,1064),(575,1085),(588,1125),(575,1190),(520,1270),(440,1345),(370,1390),(335,1398)]
def outline():                                                                            # body silhouette in photo x4 space without strap buttons and neck
    im=cv2.imread(ROOT+'/ref/guitar_x4.png',cv2.IMREAD_UNCHANGED)[:,:2480]; a=(im[...,3]>140).astype(np.uint8)
    cv2.rectangle(a,(1606,628),(2480,912),0,-1); cv2.fillPoly(a,[np.array([[1590,560],[1900,560],[1972,641],[1738,903],[1700,925],[1590,925]],np.int32)],1)
    k=cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(21,21)); h,w=a.shape; q=cv2.copyMakeBorder(cv2.resize(a*255,(w//4,h//4),interpolation=cv2.INTER_AREA),30,30,30,30,cv2.BORDER_CONSTANT,value=0); o=cv2.resize(cv2.dilate(cv2.morphologyEx(q,cv2.MORPH_OPEN,k)[30:-30,30:-30],np.ones((3,3),np.uint8)),(w,h),interpolation=cv2.INTER_LINEAR); o=((o>127)&(a>0)).astype(np.uint8)
    o[440:960,1600:2100]|=a[440:960,1600:2100]; return im[...,:3],(G(o.astype(F32),2.)>.5).astype(np.uint8)
def hidden(bgr):                                                                          # everything that is modelled separately
    h,s,v=cv2.split(cv2.cvtColor(cv2.GaussianBlur(bgr,(0,0),1.5).astype(F32)/255,cv2.COLOR_BGR2HSV)); m=((h>45)&(h<80)&(s>.12)&(s<.45)&(v>.55)).astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_OPEN,np.ones((9,9),np.uint8)); hull=np.zeros_like(m); cv2.fillPoly(hull,[np.array(GUARD,np.int32)],1); m&=cv2.dilate(hull,np.ones((31,31),np.uint8)); m=cv2.dilate(m|hull,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(29,29)))
    q=np.zeros_like(m); cv2.fillPoly(q,[np.array(BRIDGE,np.int32)],1); cv2.fillPoly(q,[np.array(JACK,np.int32)],1); m|=cv2.dilate(q,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(17,17)))
    cv2.fillPoly(m,[np.array([[1590,620],[1740,616],[1990,612],[2480,630],[2480,912],[1740,912],[1728,898],[1640,900],[1590,940]],np.int32)],1); return m

def fill(col,w,sig=(2.2,5,12,30,80,200),tot=None):                                                 # masked blur: detail where weight is present, smooth continuation elsewhere
    h,ww=w.shape; res=None; tot=(col*w[...,None]).sum((0,1))/w.sum() if tot is None else np.float32(tot); A={1:cv2.merge([col[...,0]*w,col[...,1]*w,col[...,2]*w,w])}
    for k in (2,4,16): A[k]=cv2.resize(A[1],(ww//k,h//k),interpolation=cv2.INTER_AREA)
    for s in sig[::-1]:
        k=1 if s<4 else 2 if s<10 else 4 if s<40 else 16; a=G(A[k],s/k); d=a[...,3]; m=sst(.015,.30,d); d=1/np.maximum(d,1e-5)
        res=np.broadcast_to(tot,a.shape[:2]+(3,)).astype(F32).copy() if res is None else cv2.resize(res,(a.shape[1],a.shape[0]),interpolation=cv2.INTER_CUBIC) if res.shape[:2]!=a.shape[:2] else res; res=cv2.merge([res[...,j]+(a[...,j]*d-res[...,j])*m for j in range(3)])
    return res.astype(F32)
BOUT=[(300,0),(395,60),(480,300),(700,330),(1000,215),(1190,225),(1250,190),(1000,60),(800,-20),(600,-60),(300,-60)]    # forearm area: worn through to stained wood, no black left at the edge
BURST=[(-9,17,11,8),(1.25,18,11,8),(1.9,60,18,7),(2.5,118,38,8),(3.9,168,72,9),(5.6,206,107,10),(7.6,232,140,12),(30,236,145,13)]       # cm from the edge -> colour of the sprayed burst
def burst(D): k=np.array(BURST,F32); return np.dstack([np.interp(D,k[:,0],np.log(lin(k[:,c]/255.))) for c in (3,2,1)]).astype(F32)   # log linear, B G R
def tame(C,keep):                                                                          # pull lacquer colours onto the hue of the sprayed burst (no green or grey halos); keep = share of the original colour
    k=np.array(BURST[1:],F32); L=lin(k[:,1:]/255.); lum=np.log(L@np.array([.2126,.7152,.0722],F32)); y=np.log(np.maximum(C@np.array([.0722,.7152,.2126],F32),1e-5)); pal=np.dstack([np.interp(y,lum,np.log(L[:,c])) for c in (2,1,0)]).astype(F32); py=np.log(np.exp(pal)@np.array([.0722,.7152,.2126],F32)); pal+=(y-py)[...,None]; keep=keep*sst(-4.4,-3.0,y); return np.exp(np.log(np.maximum(C,1e-5))*keep[...,None]+pal*(1-keep[...,None])).astype(F32)
def analyse():
    """photo x4 space -> chipness P, then planar domain fields at half size: lacquer colour, wood colour, yellow undercoat, distance to the outline, photo confidence."""
    bgr,body=outline(); hid=hidden(bgr); hh,ww=body.shape; D=(cv2.distanceTransform(body,cv2.DIST_L2,5)-cv2.distanceTransform(1-body,cv2.DIST_L2,5))*.020445
    f=G(bgr.astype(F32)/255,.8); h,s,v=cv2.split(cv2.cvtColor(f,cv2.COLOR_BGR2HSV)); g=f[...,1]; val=((D>.10)&(hid==0)).astype(F32); half=lambda a:cv2.resize(a,(ww//2,hh//2),interpolation=cv2.INTER_AREA); full=lambda a:cv2.resize(a,(ww,hh))
    el=lambda r:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*r+1,2*r+1)); bout=np.zeros((hh,ww),np.uint8); cv2.fillPoly(bout,[np.array(BOUT,np.int32)],1); bout=G(bout.astype(F32),10)
    g0=half(np.where(val>0,g,1.).astype(F32)); er=cv2.erode(g0,el(13)); er[(half(val)<.5)|(er>.97)]=0; gl=full(G(cv2.dilate(er,el(13)),5)); gm=full(G(cv2.dilate(half(np.where(val>0,g,0.).astype(F32)),el(6)),3))
    soft=np.zeros((hh,ww),np.uint8); cv2.fillPoly(soft,[np.array([(480,60),(480,330),(560,420),(1290,430),(1275,330),(1330,290),(1220,225),(900,60)],np.int32)],1); soft=G(soft.astype(F32),8)      # amber cloud above the guard: colour drift, not chips
    gate=np.maximum(sst(.30,.42,s),bout*sst(.5,.7,v)); Pg=np.clip((g-gl)/np.maximum(gm-gl,.05),0,1)*sst(.07,.14,gm-gl)*(1-soft); Ps=np.clip((.99-s)/(.99-.62),0,1)*sst(.40,.55,v); P=np.maximum(Pg*sst(.34,.52,v),Ps)*gate*val
    c=full(cv2.morphologyEx(half(P),cv2.MORPH_CLOSE,el(8))); pt=np.zeros((hh,ww),np.uint8); cv2.rectangle(pt,(1255,290),(1780,550),1,-1); P=np.maximum(P,c*sst(.50,.62,v)*val*sst(.05,.3,G(P,12))*np.maximum(pt,sst(1.5,1.1,D))); P=np.maximum(P,bout*sst(1.5,.7,D)*sst(.45,.6,v)); P=np.maximum(P,c*bout*sst(.86,.94,v)*sst(3.2,2.4,D)); P=np.maximum(P,full(cv2.morphologyEx(half(P),cv2.MORPH_CLOSE,el(3)))*sst(.62,.42,D)*val)
    cr=np.zeros((hh,ww),np.uint8); cv2.fillPoly(cr,[np.array([(392,84),(478,276),(462,312),(530,300),(520,150),(505,120),(420,78)],np.int32)],1); cr=G(cr.astype(F32),4); P=P*(1-.95*cr); dl=np.zeros((hh,ww),np.uint8); cv2.polylines(dl,[np.array([(389,92),(404,128),(428,184),(451,236),(470,286)],np.int32)],False,255,9,cv2.LINE_AA); dl=G(dl.astype(F32)/255,1.6); bl_=np.zeros((hh,ww),np.uint8); cv2.polylines(bl_,[np.array([(376,66),(386,104),(400,142),(419,190),(438,238),(455,276)],np.int32)],False,255,4,cv2.LINE_AA); P=np.maximum(P,G(bl_.astype(F32)/255,.8))
    lc=lin(f); chip=cv2.dilate((P>.30).astype(np.uint8),el(4),iterations=1).astype(F32); w=val*(1-chip)*(1-((s<.38)&(v>.17)))*(1-((cr>.1)&(s<.80)&(v>.6)))*np.maximum(sst(1.15,1.6,D),(bout>.5)*sst(.3,.6,D)); amb=np.log(hexlin(216,130,26)); wb=np.zeros((hh,ww),np.uint8); cv2.fillPoly(wb,[np.array([(372,-20),(392,60),(470,300),(700,250),(960,215),(1100,235),(1215,232),(1215,150),(900,-20)],np.int32)],1); wb=G(wb.astype(F32),14)[...,None]; bm=burst(D+0.)*(1-wb)+amb*wb; LAC=np.exp(np.clip(fill(np.log(np.maximum(lc,8e-4))-bm,w.astype(F32),tot=(0,0,0)),-3.2,2.6)+bm); LAC=np.minimum(LAC,hexlin(246,158,44)); y0=LAC@np.array([.0722,.7152,.2126],F32); q=sst(.055,.014,y0)*sst(6.5,3.2,LAC[...,2]/LAC[...,1]); LAC=LAC*(1-q[...,None])+q[...,None]*hexlin(19,12,9)*np.clip(y0/.0045,.6,2.2)[...,None]**.45; q=bout*sst(1.0,.3,D); LAC=LAC*(1-q[...,None])+hexlin(214,128,26)*q[...,None]; conf=np.clip(G(w.astype(F32),2.)*1.3,0,1)
    blk=hexlin(17,11,8); ly=np.log(np.maximum(G(LAC@np.array([.0722,.7152,.2126],F32),1.5),1e-4)); mb=G(np.sqrt(cv2.Sobel(ly,cv2.CV_32F,1,0,ksize=3)**2+cv2.Sobel(ly,cv2.CV_32F,0,1,ksize=3)**2)/8/.020445,4); mb=G(sst(1.6,4.5,mb)*conf*sst(1.2,1.8,D+2*bout),5); LAC=tame(LAC,.62*conf); y0=LAC@np.array([.0722,.7152,.2126],F32); q=sst(.004,.02,y0)*(1-sst(.09,.30,y0))*sst(3.,5.6,LAC[...,2]/LAC[...,1]); LAC[...,2]*=1-.31*q; LAC[...,1]*=1+.08*q; e=sst(.75,1.75,D+.0)*(1-bout)+bout; LAC=LAC*e[...,None]+blk*(1-e[...,None]); LAC*=1-dl[...,None]*np.array([.85,.80,.68],F32); LAC[...,0]=np.maximum(LAC[...,0]*.5,.010*LAC[...,1]+.0012)           # never a dead blue channel: real amber lacquer keeps a little
    wd=val*(cv2.erode((P>.62).astype(np.uint8),el(2)))*(s<.86); hs=cv2.cvtColor(f,cv2.COLOR_BGR2HSV); r=sst(.8,2.,D); hs[...,0]=np.clip(hs[...,0],28.5,33.5); hs[...,1]=np.clip(hs[...,1],.46+.10*(1-r)+.08*bout,.80); hs[...,2]=.785+(np.clip(hs[...,2],.6,.97)-.875)*(.30+.45*r); WD=fill(lin(cv2.cvtColor(hs,cv2.COLOR_HSV2BGR)),wd.astype(F32),(1.6,4,12,40,120)); wconf=np.clip(G(wd.astype(F32),2.)*1.3,0,1)
    hu=cv2.cvtColor(f,cv2.COLOR_BGR2HSV); hu[...,0]=np.clip(hu[...,0],28,40); hu[...,1]=np.clip(hu[...,1],.74,.95); hu[...,2]=np.clip(hu[...,2]*.97,.58,.88); UC=fill(lin(cv2.cvtColor(hu,cv2.COLOR_HSV2BGR)),(val*(cv2.erode((P>.55).astype(np.uint8),el(1)))).astype(F32),(2,5,12,40,120),tot=hexlin(206,138,38))
    Y=fill(np.dstack([sst(.76,.92,s)]*3).astype(F32),(val*(P>.5)).astype(F32),(3,9,30,90))[...,0]
    np.savez(TMP+'photo.npz',P=(P*255).astype(np.uint8),hid=hid); say('photo layers')
    # planar domain, with everything beyond the outline mirrored from just inside it
    w2,h2=W//2,H//2; b=domain(body.astype(F32),w2,h2,cv2.INTER_LINEAR,cv2.BORDER_CONSTANT); b=cv2.copyMakeBorder((b>.5).astype(np.uint8),40,40,40,40,cv2.BORDER_CONSTANT,value=0); q=2/PX; d=(cv2.distanceTransform(b,cv2.DIST_L2,5)-cv2.distanceTransform(1-b,cv2.DIST_L2,5))*q; ds=G(d,5); cut=np.s_[40:-40,40:-40]; nx=cv2.Sobel(ds,cv2.CV_32F,1,0)[cut]; ny=cv2.Sobel(ds,cv2.CV_32F,0,1)[cut]; d=d[cut]; l=np.sqrt(nx*nx+ny*ny)+.004; nx/=l; ny/=l
    o=np.clip(.17-d,0,None); m=np.where(o<.45,o,.45+.3*(o-.45)); sh=(o+m)/q; sh=G(sh.astype(F32),1.5); yy,xx=np.mgrid[0:h2,0:w2].astype(F32); mx=((xx+nx*sh)*2+.5-OX)/KX; my=((yy+ny*sh)*2+.5-OY)/KY
    R=lambda a,i=cv2.INTER_LINEAR:cv2.remap(a,mx,my,i,borderMode=cv2.BORDER_REPLICATE); np.savez(TMP+'fields.npz',mx=mx,my=my,D=d.astype(np.float16),LAC=R(LAC),WD=R(WD),UC=R(UC),mb=R(mb).astype(np.float16),Y=R(Y).astype(np.float16),conf=R(conf).astype(np.float16),wconf=R(wconf).astype(np.float16),hid=R(hid.astype(F32)).astype(np.float16),bout=R(bout).astype(np.float16)); say('domain fields')

# ---------------------------------------------------------------- noise, lines, wood: every layer is a function of the absolute position, so bands and test windows fit together without seams
_f=np.linspace(0,1,512,endpoint=False)+1/1024; _cr=lambda f:(-.5*f**3+f*f-.5*f,1.5*f**3-2.5*f*f+1,-1.5*f**3+2*f*f+.5*f,.5*f**3-.5*f*f); CV=float(np.mean(sum(v*v for v in _cr(_f))))       # Catmull-Rom weights and their mean power
PATHS={}
class Canvas:
    """Window (x0,y0,w,h) of a surface of W0 x H0 px with px, py pixels per cm. wrap=True: periodic along x, 64 px overlap on both sides."""
    def __init__(c,W0,H0,px,py,win=None,wrap=False): x0,y0,w,h=win or (0,0,W0,H0); c.pad=64 if wrap else 0; c.W0,c.H0,c.px,c.py,c.wrap,c.x0,c.y0,c.w,c.h=W0,H0,px,py,wrap,x0-c.pad,y0,w+2*c.pad,h
    def rows(c,key,i0,n,gw,flat=False):                                                     # rows i0.. of an endless random sheet gw wide
        o=[]; b0,b1=i0//32,(i0+n-1)//32
        for b in range(b0,b1+1): r=np.random.Generator(np.random.SFC64([key,b+100000])); o.append(r.random((32,gw),dtype=F32) if flat else r.standard_normal((32,gw),dtype=F32))
        return np.concatenate(o)[i0-b0*32:][:n]
    def nz(c,cy,cx,seed,oct=1,gain=.5):                                                     # smooth noise, feature size cy x cx cm, zero mean, unit deviation
        out=np.zeros((c.h,c.w),F32); a=1.; var=0.; sy,sx=max(cy*c.py,1.),max(cx*c.px,1.); ax=lambda n,off,s:(lambda t:(np.floor(t).astype(np.int64)-1,[v.astype(F32) for v in _cr(t-np.floor(t))]))((np.arange(n)+off+.5)/s)
        for o in range(oct):
            gw=max(int(round(c.W0/sx)),4) if c.wrap else int(c.W0/sx)+6; s=c.W0/gw if c.wrap else sx; ph=(seed*.37+o*.61)%1; key=seed*16+o
            if sy>1: iy,wy=ax(c.h,c.y0+ph*sy,sy); i0=int(iy[0]); g=c.rows(key,i0,int(iy[-1])-i0+4,gw)
            else: g=c.rows(key,c.y0,c.h,gw)
            if s>1: ix,wx=ax(c.w,c.x0+(0 if c.wrap else ph*s),s); t=np.take(g,ix%gw,1)*wx[0]; t+=np.take(g,(ix+1)%gw,1)*wx[1]; t+=np.take(g,(ix+2)%gw,1)*wx[2]; t+=np.take(g,(ix+3)%gw,1)*wx[3]
            else: t=np.take(g,(np.arange(c.w)+c.x0)%gw,1)
            if sy>1:
                for k in range(4): out+=(a*wy[k])[:,None]*t[iy-i0+k]
            else: out+=a*t
            var+=a*a*(CV if s>1 else 1)*(CV if sy>1 else 1); a*=gain; sy=max(sy/2,1.); sx=max(sx/2,1.)
        out/=var**.5; return out
    def dashes(c,dens,length,seed,width=1,mod=None):                                        # short dashes along the grain, dens per cm2, 0..1
        p=dens/(c.px*c.py); u=np.take(c.rows(seed*16+9,c.y0,c.h,c.W0,True),(np.arange(c.w)+c.x0)%c.W0,1); a=np.where(u<p,.45+.55*(u/p),0).astype(F32); a=a if mod is None else a*mod; L=max(int(length*c.px),2); a=np.minimum(cv2.blur(a,(L,1))*L,1); return cv2.GaussianBlur(cv2.dilate(a,np.ones((width,1),np.uint8)),(5,3),0) if width>1 else cv2.GaussianBlur(a,(5,1),0)
    def cells(c,size,seed):                                                                 # one random vector per irregular cell (Voronoi): angular flake edges
        n=max(int(c.W0*256/(size*size*c.px*c.py)),4); X,Y_,T=[],[],[]
        for b in range((c.y0-32)//256,(c.y0+c.h+32)//256+1):
            r=np.random.default_rng([seed,b+1000]); x=(r.random(n)*c.W0).astype(int); y=(r.random(n)*256).astype(int)+b*256-c.y0; t=r.uniform(-1,1,(n,2))
            for o in ((-c.W0,0,c.W0) if c.wrap else (0,)): q=x+o-c.x0; k=(q>=0)&(q<c.w)&(y>=0)&(y<c.h); X.append(q[k]); Y_.append(y[k]); T.append(t[k])
        X,Y_,T=np.concatenate(X),np.concatenate(Y_),np.concatenate(T).astype(F32); m=np.ones((c.h,c.w),np.uint8); m[Y_,X]=0; l=cv2.distanceTransformWithLabels(m,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)[1]; t=np.zeros((l.max()+1,2),F32); t[l[Y_,X]]=T; return t[:,0][l],t[:,1][l]
    def lines(c,paths):                                                                     # paths: [(Nx2 points in cm (x right, y down), intensity 0..1, thickness px)] -> 0..1 layer
        im=np.zeros((c.h,c.w),np.uint8); q=np.array([c.px,c.py])
        for p,i,t in paths:
            P=np.asarray(p)*q-[c.x0,c.y0]
            if P[:,1].max()<-2 or P[:,1].min()>c.h+2: continue
            for o in ((-c.W0,0,c.W0) if c.wrap else (0,)):
                Q=P+[o,0]
                if Q[:,0].max()>-2 and Q[:,0].min()<c.w+2: cv2.polylines(im,[np.round(Q*16).astype(np.int32)],False,int(np.clip(i,0,1)*255),int(t),cv2.LINE_AA,4)
        return im.astype(F32)/255
    def once(c,fn,*a):                                                                      # path lists belong to the whole surface: make them once
        k=(fn.__name__,c.W0,c.H0,c.px,c.py)+a
        if k not in PATHS: PATHS[k]=fn(c,*a)
        return PATHS[k]
def wood(c,seed,boards):
    """Alder, grain along x. Returns log-luminance modulation (fine part, broad part), pores 0..1, height in cm. boards: rows y0..y1 cm, pith at y=py, depth pz below the face, ring spacing."""
    h,w,nz=c.h,c.w,c.nz; yy=((np.arange(h,dtype=F32)+c.y0+.5)/c.py)[:,None]; wy=.30*nz(9,20,seed+1)+.10*nz(1.6,5,seed+2)+.016*nz(.5,1.6,seed+3); v=yy+wy; pit=np.zeros((h,w),F32)
    for k,(y0,y1,py,pz,sp) in enumerate(boards):
        i=np.where((yy[:,0]>=y0)&(yy[:,0]<y1))[0]
        if len(i): j=slice(i[0],i[-1]+1); pit[j]=np.sqrt((v[j]-py)**2+(pz+.5*wy[j])**2)/sp+k*37
    pit+=.10*nz(.25,2.2,seed+4); n=np.floor(pit); fr=pit-n; amp=np.random.default_rng(seed).random(4096).astype(F32)[(n.astype(np.int64)*7)%4096]; ring=sst(.30,.95,fr)*sst(1.,.965,fr)*(.35+.9*amp); pale=np.exp(-((fr-.03)/.045)**2)*(.3+.9*amp); del pit,n,fr,amp,v
    mapx,mapy=np.meshgrid(np.arange(w,dtype=F32),np.arange(h,dtype=F32)); mapy+=np.clip(wy,-1.4,1.4)*c.py; del wy; T=lambda a:cv2.remap(a,mapx,mapy,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REFLECT)       # the grain wanders
    fine=.50*nz(.012,.9,seed+5); fine+=.42*nz(.045,2.6,seed+6); fine+=.38*nz(.008,.16,seed+7); fine=T(fine); den=np.clip(.62+.55*nz(.35,1.4,seed+8)+.35*nz(2.2,3.5,seed+16),.05,2)
    po=np.maximum(.60*c.dashes(120,.045,seed+9,1,den),.62*c.dashes(17,.11,seed+10,1,den)); po=np.clip(T(np.maximum(po,.50*c.dashes(.7,.26,seed+11,2,den))),0,1); del den; fig=nz(1.7,.55,seed+13,2)*.5+nz(4.,2.2,seed+14)*.6+.67*T(nz(.16,5.,seed+15))
    return .092*fine-.24*T(c.dashes(.7,.42,seed+12,3)),.045*fig-.20*ring+.07*pale,po,.00075*fine-.0034*po-.0009*ring
def checking(c,seed,spacing=.85,extra=2.2):
    """Lacquer checking: long hairline cracks across the grain that stop where they meet another crack, plus short oblique ones between them."""
    r=np.random.default_rng(seed); Lx,Ly=c.W0/c.px,c.H0/c.py; q=18.; occ=np.zeros((int(Ly*q)+3,int(Lx*q)+3),bool); out=[]; ph=r.random(6)*6.28; lean=lambda x,y:.16*np.sin(x*.31+ph[0]+.5*np.sin(y*.22+ph[1]))+.10*np.sin(y*.45+ph[2]+x*.2)
    def walk(x,y,a,L,sg,kick,free):
        P=[(x,y)]; cl=[]; b=0.; n=int(L/.055); z=r.standard_normal((n+1,2)); u=r.random(n+1)
        for i in range(n):
            b+=-.10*b+sg*z[i,0]
            if u[i]<.05: b+=kick*z[i,1]
            t=a+b+(lean(x,y) if free else 0); x+=.055*np.sin(t); y+=.055*np.cos(t)
            if y<-.1 or y>Ly+.1 or (not c.wrap and (x<-.1 or x>Lx+.1)): break
            P.append((x,y)); ix=int((x%Lx)*q); iy=int(min(max(y,0),Ly)*q)
            if i>5 and occ[iy,ix] and (iy,ix) not in cl[-4:]: break
            cl.append((iy,ix))
        for e in cl: occ[e]=True
        return P
    main=[]
    for x0 in r.permutation(np.arange(0,Lx,spacing)):
        y=-r.random()*3
        while y<Ly:
            L=np.exp(r.normal(1.65,.75)); P=walk(x0+r.normal(0,.32)*spacing,y,0 if r.random()<.9 else r.normal(0,.5),L,.045,.35,True)
            if len(P)>6: main.append(P); out.append((P,float(np.clip(r.normal(.72,.22),.25,1)),1))
            if len(P)>30 and r.random()<.10: k=int(len(P)*.35); out.append((P[k:-k],.6,2))
            y+=L+np.exp(r.normal(-.2,.9))
    for _ in range(int(extra*Lx*Ly/10)):
        P=main[r.integers(len(main))]; p=P[r.integers(len(P))]; S=walk(p[0],p[1],r.choice([-1,1])*r.normal(1.35,.4),np.exp(r.normal(-.35,.7)),.10,.5,False)
        if len(S)>4: out.append((S,float(np.clip(r.normal(.5,.2),.15,.9)),1))
    return out
def scratches(c,seed,n,clusters,length=1.3,along=.6,turn=False):                            # turn: mostly across the grain (strumming) instead of along it
    r=np.random.default_rng(seed); Lx,Ly=c.W0/c.px,c.H0/c.py; q=np.pi/2 if turn else 0; out=[]
    def one(x,y,a,L,i): k=max(int(L/.12),4); u=np.linspace(-.5,.5,k); b=r.normal(0,.10)*L*u*u+np.cumsum(r.normal(0,.0018,k)); a+=q; out.append((np.c_[x+u*L*np.cos(a)-b*np.sin(a),y+u*L*np.sin(a)+b*np.cos(a)],i,1))
    for _ in range(n): a=r.normal(0,.35) if r.random()<along else r.random()*np.pi; one(r.random()*Lx,r.random()*Ly,a,length*np.exp(r.normal(0,.8)),float(np.clip(np.exp(r.normal(-1.35,.6)),.05,.95)))
    for _ in range(clusters):
        x,y,a,s,L=r.random()*Lx,r.random()*Ly,r.normal(0,.9),.12+.5*r.random(),.25+1.1*r.random()
        for _ in range(r.integers(6,30)): one(x+r.normal(0,s),y+r.normal(0,s*.6),a+r.normal(0,.09),L*np.exp(r.normal(0,.45)),float(np.clip(np.exp(r.normal(-1.,.5)),.05,1)))
    return out
def lint(c,seed,n):                                                                         # a few curled dust fibres
    r=np.random.default_rng(seed); out=[]
    for _ in range(n): k=r.integers(8,30); t=r.random()*6.28+np.cumsum(r.normal(r.normal(0,.10),.16,k)); out.append((np.c_[r.random()*c.W0/c.px+np.cumsum(np.cos(t))*.013,r.random()*c.H0/c.py+np.cumsum(np.sin(t))*.013],float(.25+.5*r.random()),1))
    return out
def stamps(c,items,fn,out):                                                                 # items: (x,y,reach cm,...) -> fn(X,Y in cm from the centre, item) added to out
    for it in items:
        for o in ((-c.W0,0,c.W0) if c.wrap else (0,)):
            cx,cy=it[0]*c.px+o-c.x0,it[1]*c.py-c.y0; x0,x1,y0,y1=int(max(cx-it[2]*c.px,0)),int(min(cx+it[2]*c.px+1,c.w)),int(max(cy-it[2]*c.py,0)),int(min(cy+it[2]*c.py+1,c.h))
            if x1-x0>1 and y1-y0>1: out[y0:y1,x0:x1]+=fn((np.arange(x0,x1,dtype=F32)-cx)[None]/c.px,(np.arange(y0,y1,dtype=F32)-cy)[:,None]/c.py,it).astype(F32)
    return out
def dents(c,seed,n):                                                                        # list of dents and of half-moon cracks around some of them
    r=np.random.default_rng(seed); it,arcs=[],[]; Lx,Ly=c.W0/c.px,c.H0/c.py
    for k in range(n):
        x,y=r.random()*Lx,r.random()*Ly; R=.03+.15*r.random()**2.6; e=1+2.6*r.random()**1.6; a=r.random()*np.pi; it.append((x,y,3.*R*e,R,e,a,R*(.035+.07*r.random()),.8+.2*(k%5)))
        if r.random()<.22:
            for j in range(r.integers(1,3)): t0=r.random()*6.28; t=np.linspace(t0,t0+.5+1.1*r.random(),16); rr=R*(1.2+.8*j+.5*r.random())*(1+.10*np.sin(t*5+k)+.05*np.sin(t*13)); arcs.append((np.c_[x+rr*e*np.cos(t)*np.cos(a)-rr*np.sin(t)*np.sin(a),y+rr*e*np.cos(t)*np.sin(a)+rr*np.sin(t)*np.cos(a)],.35+.4*r.random(),1))
    return it,arcs
def dent(X,Y_,it): _,_,_,R,e,a,dep,p=it; U=(X*np.cos(a)+Y_*np.sin(a))/e; V=Y_*np.cos(a)-X*np.sin(a); d=(U*U+V*V)/(R*R); return -dep*(np.exp(-d**p*1.6)-.05*np.exp(-(np.sqrt(d)-1.5)**2*5))
def prints(c,seed,n): r=np.random.default_rng(seed); return [(r.random()*c.W0/c.px,r.random()*c.H0/c.py,1.2,r.random()*6.28,.62+.12*r.random(),.95+.25*r.random(),.35+.65*r.random(),r.random()*9,r.random(2)*.5-.25) for _ in range(n)]
def fingerprint(X,Y_,it):                                                                   # greasy ridges, only ever seen in the gloss
    _,_,_,a,rx,ry,amp,ph,o=it; U=X*np.cos(a)+Y_*np.sin(a); V=Y_*np.cos(a)-X*np.sin(a); m=1-sst(.72,1.05,np.sqrt((U/rx)**2+(V/ry)**2)+.10*np.sin(U*9+ph)*np.sin(V*7-ph)); u,v=U-o[0]*.4,V-o[1]*.6+.5*U*U; q=np.sqrt(u*u*1.5+v*v+.004)+.020*np.sin(U*11+ph)+.018*np.sin(V*13-ph*2)+.05*np.sin(np.arctan2(v,u)*2+ph)
    return amp*m*(.35+.65*sst(-.35,.55,np.sin(q*2*np.pi/.052)))*(.55+.45*np.sin(U*4.3+ph)*np.sin(V*3.7+ph*1.7))
def mixc(a,b,t): return a+(b-a)*t[...,None]
BGR=lambda *v:np.array(v,F32); YL=BGR(.0722,.7152,.2126)
def paint(c,P,LAC,WD,UC,conf,wconf,Y,D,soft,seed,boards,dens=1.):
    """Layer stack bare wood / yellow undercoat / colour lacquer on canvas c. P = chipness 0..1, colours linear B G R, D = cm inside the outline."""
    nz,px=c.nz,c.px; area=c.W0*c.H0/(c.px*c.py); hi,lo,po,hg=wood(c,seed,boards)
    # t1 = colour lacquer still there. P is steep at chips (crisp lip) and shallow where the finish is rubbed through (patchy, following the grain)
    near=np.clip(G(P,.35*px)*3.,0,1); P=np.maximum(P,sst(3.9,4.4,nz(.045,.07,seed+30,2)+1.5*near)*.95); del near; mid=np.clip(P*(1-P)*4,0,1); n1=nz(.05,.16,seed+31,2); sf=sst(.5,2.,G(mid,.10*px)*2.2)*soft; P=P+(.11*n1*(1-.55*sf)-26.5*hg*(1+.5*sf))*(.25+.75*mid); t1=cv2.GaussianBlur(sst(.60+.22*sf,.42-.22*sf,P).astype(F32),(5,5),.62); del P
    k=(t1<.5).astype(np.uint8); sd=cv2.distanceTransform(k,cv2.DIST_L2,5)/px; so=cv2.distanceTransform(1-k,cv2.DIST_L2,5)/px; big=np.clip(G(k.astype(F32),.12*px)*1.6-.5,0,1); y0=LAC@YL; n3=nz(.06,.10,seed+32,2)
    Y=np.maximum(Y,sst(.09,.17,y0)*(1-big)); rw=.003+.017*np.clip(n3+.30,0,None)**1.5+3*sst(.45,.75,Y+.10*n3)+.05*sst(1.3,2.6,nz(.5,.9,seed+33)); t2=cv2.GaussianBlur(sst(rw+.7/px,rw-.7/px,sd).astype(F32),(5,5),.55); del rw; crisp=1-sf; t2*=.25+.75*crisp
    # bare wood: the photo carries the broad figure, the synthetic grain everything below a millimetre; grime in the pores and along the lacquer edge
    Lw=hi+(1-.8*wconf)*lo; e=BGR(1.35,1.,.78); dk=nz(.03,.05,seed+35); gr=np.clip((.10+.20*big)*np.exp(-sd/.05)+.10*nz(1.1,2.,seed+34,3)+.05,0,.6); poW=np.clip(po*(.9+.9*gr),0,1); B=WD*np.exp(Lw[...,None]*e); B*=1-poW[...,None]*BGR(.76,.66,.55); B*=1-(gr*(.75+.25*np.clip(dk,-1,1)))[...,None]*BGR(.95,.80,.66)
    amb=sst(.05,.16,y0); B*=(1+.22*amb*(1-big))[...,None]; U=(UC*(1-amb[...,None])+hexlin(236,157,26)*amb[...,None])*np.exp((.95*Lw+.09*n3)[...,None]*e); U=mixc(U,(UC*.45+hexlin(244,206,146)*.55)*np.exp(.5*Lw[...,None]*e),np.clip(1.25-sd/.014,0,1)*.72); U*=(1-.42*po-.24*gr-.10*sst(.9,2.4,dk))[...,None]; B=mixc(B,U,t2); del U,amb,Lw,big
    # translucent lacquer: grain shows in the amber, fades through the red and is gone in the black; spray droplets in the transition
    a=sst(.012,.22,y0); tr=np.clip(4*sst(.01,.12,y0)*(1-sst(.10,.30,y0)),0,1); L=(.80*hi+(1-.65*conf)*.75*lo)*a+.055*np.clip(nz(.013,.013,seed+36),-1.5,2.5)*tr+.035*nz(1.3,1.9,seed+37,4); C=LAC*np.exp(L[...,None]*BGR(1.5,1.,.62)); C*=1-(po*a*.34)[...,None]*BGR(1.,.85,.6); del L,tr,hi,lo,y0
    halo=np.exp(-so/.035)*(.5+.5*np.clip(n1,-1,1)); C*=(1+.30*halo*a)[...,None]; C+=(halo*(1-a)*.004)[...,None]*BGR(.6,.8,1.); C+=(np.exp(-so/.010)*(1-a))[...,None]*BGR(.0008,.0045,.016); C*=1-(sst(2.7,3.6,nz(.055,.13,seed+38,3))*a*.5)[...,None]*BGR(1.,.85,.65); del halo
    # cracks, dents, scratches, dust
    it,arcs=c.once(dents,seed+42,int(area*.085*dens)); dh=stamps(c,it,dent,np.zeros((c.h,c.w),F32)); crk=np.maximum(c.lines(c.once(checking,seed+40))*np.clip(.62+.42*nz(1.4,1.1,seed+41,2),0,1),c.lines(arcs))*t1; scr=c.lines(c.once(scratches,seed+43,int(area*dens),int(area*.030*dens)))*np.clip(.75+.45*nz(.7,.7,seed+44,2),0,1.2)
    C=mixc(C,C*BGR(.10,.17,.28)+BGR(.0035,.005,.0075),np.clip(crk*.78,0,1)); C+=(crk*.0065*(1-a)+np.minimum(G(crk,1.3)*1.2,1)*(.0022*(1-a)+.022*a))[...,None]*BGR(.30,.66,1.); C+=(scr*t1*.013*(1-a))[...,None]*BGR(.75,.88,1.); C+=(scr*t1*.05*a)[...,None]*BGR(.10,.55,1.); dust=np.maximum(sst(3.0,4.2,nz(.016,.022,seed+45)),.8*c.lines(c.once(lint,seed+48,int(area*.10)))); C+=(dust*(1-.5*a)*.045)[...,None]*BGR(.82,.93,1.)
    scw=c.lines(c.once(scratches,seed+46,int(area*1.1),int(area*.05),.9,.85,True))*np.clip(.55+.5*nz(1.6,1.6,seed+47,2),0,1); B*=1-(.20*scr+.26*scw)[...,None]*BGR(1.,.9,.75); B*=np.exp((dh*8)[...,None]*BGR(1.2,1.,.8)); col=mixc(B,C,t1); del B,C,a; r=np.random.default_rng([seed,60,c.y0]); dt=lambda s:s*(r.random((c.h,c.w),dtype=F32)+r.random((c.h,c.w),dtype=F32)-1)+.5
    u8=lambda v,s=0.:np.clip(v*255+dt(s),0,255).astype(np.uint8); col=cv2.merge([u8(srgb(np.clip(col[...,i],0,1)),.35) for i in range(3)])
    # relief in cm: lacquer surface at 0, undercoat and wood below it
    tele=cv2.GaussianBlur(hg,(0,0),sigmaX=.03*px,sigmaY=.022*c.py); h=t1*(.03*hg+.17*tele+.00016*nz(.10,.10,seed+50)+.00045*nz(.55,.62,seed+51)+.0008*nz(1.6,1.9,seed+57)-.0019*crk+.00022*np.minimum(G(crk,2.2)*2.,1)-.0005*scr+.0010*np.exp(-so*px/1.6)); del tele
    h+=(1-t1)*(t2*(-.0085*(.2+.8*crisp)+.25*hg+.0004*n3)+(1-t2)*(-.0185*(.12+.88*crisp)+hg-.0012*np.maximum(scr,scw)+.00035*dk)); h+=dh*(.55+.45*t1); gx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3)*(c.px/8); gy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3)*(c.py/8); l=1/np.sqrt(gx*gx+gy*gy+1); nrm=cv2.merge([u8(v*.5+.5,.5) for v in (l,gy*l,-gx*l)]); del h,gx,gy,l,hg      # B G R order for OpenCV
    # roughness, occlusion, coat
    sm=nz(1.5,2.6,seed+52,4); mx,my=np.meshgrid(np.arange(c.w,dtype=F32),np.arange(c.h,dtype=F32)); wipe=cv2.remap(nz(.07,1.6,seed+53,2),mx,my+.45*c.py*np.clip(nz(2.2,2.6,seed+55),-2,2)+.25*c.py*np.sin(mx/px*.9),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REFLECT); del mx,my; fp=stamps(c,c.once(prints,seed+56,int(area*.009)),fingerprint,np.zeros((c.h,c.w),F32))
    Rl=np.clip(.135+.028*sm+.007*wipe+.055*sst(.2,2.2,nz(2.6,3.4,seed+54,3))+.055*fp+.20*scr+.35*crk+.22*G(mid,.05*px)*(1-crisp)+.25*dust+.015*np.exp(-so/.08),.10,.62); Rw=np.clip(.765-.045*n1+.10*poW-.10*sst(.3,2.,sm)+.05*gr,.62,.88); del sm,wipe,fp
    R=t1*Rl+(1-t1)*(t2*(.42+.05*n3)+(1-t2)*Rw); O=1-(1-t1)*(.42*np.exp(-sd/.022)+.08)-.35*crk-.30*poW*(1-t1)*(1-t2); coat=t1*(1-.60*crk-.18*scr-.5*dust)+(1-t1)*t2*.35; orm=cv2.merge([np.zeros((c.h,c.w),np.uint8),u8(R,.5),u8(O)]); coat=u8(coat); p=c.pad; return [v[:,p:c.w-p] for v in (col,nrm,orm,coat)]
def rough_edges(c,mx,my,seed,k=1.):
    """Domain warp (photo px) that turns blurred photo edges into broken lacquer: angular flakes, a little splintering along the grain."""
    a,b=c.cells(.16,seed); u,v=c.cells(.055,seed+1); g=np.clip(.45+.75*c.nz(.7,.9,seed+2,2),0,1.6); mx+=k*(3.0*a+1.5*u*g+.7*g*c.nz(.03,.4,seed+3)+1.2*c.nz(.22,.22,seed+4,2)); my+=k*(2.2*b+1.1*v*g+1.0*c.nz(.22,.22,seed+5,2)+.35*c.nz(.03,.03,seed+6))
BOARDS=[(-9,10.6,3.,2.6,.33),(10.6,25.4,31.,3.4,.30),(25.4,99,12.,5.,.36)]
def front_part(z,ph,win):
    x0,y0,w,h=win; c=Canvas(W,H,PX,PX,win); M=np.float32([[.5,0,x0*.5],[0,.5,y0*.5]]); up=lambda k:cv2.warpAffine(z[k].astype(F32),M,(w,h),flags=cv2.INTER_LINEAR|cv2.WARP_INVERSE_MAP,borderMode=cv2.BORDER_REPLICATE); mx,my=up('mx'),up('my'); rough_edges(c,mx,my,90); P=cv2.remap(ph,mx,my,cv2.INTER_CUBIC,borderMode=cv2.BORDER_REPLICATE).astype(F32)/255
    mb=up('mb'); mx,my=np.meshgrid(np.arange(w,dtype=F32)+x0,np.arange(h,dtype=F32)+y0); q=.055*PX*(.15+mb); mx+=1.3*q*c.nz(.05,.17,95,4); my+=q*c.nz(.05,.10,96,4); LAC=cv2.remap(z['LAC'],mx*.5,my*.5,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE); del mx,my,q; LAC*=np.exp((mb*.42*np.clip(c.nz(.035,.20,97,4),-2.2,1.6))[...,None]*BGR(1.2,1.,.75)); del mb       # leftover dark lacquer: ragged, streaky edges
    return paint(c,P,LAC,*[up(k) for k in ('WD','UC','conf','wconf','Y','D','bout')],seed=700,boards=BOARDS)
def front(win=None,bands=4,M=128):
    """The whole front in overlapping bands (little memory), or one window (x0,y0,w,h px) of exactly the same painting."""
    z=dict(np.load(TMP+'fields.npz')); ph=np.load(TMP+'photo.npz')['P']
    if win: return front_part(z,ph,win)
    out=[np.empty((H,W,3),np.uint8) for _ in range(3)]+[np.empty((H,W),np.uint8)]; n=H//bands
    for b in range(bands):
        y0,y1=max(b*n-M,0),min((b+1)*n+M,H); r=front_part(z,ph,(0,y0,W,y1-y0)); say('band',b+1,'of',bands)
        for o,v in zip(out,r): o[b*n:(b+1)*n]=v[b*n-y0:(b+1)*n-y0]
        del r
    return out
def steep(F,wd=5.):                                                                         # noise field -> chipness with a constant edge width of wd px
    gx=cv2.Sobel(F,cv2.CV_32F,1,0,ksize=3)/8; gy=cv2.Sobel(F,cv2.CV_32F,0,1,ksize=3)/8; return np.clip(.5+F/(G(np.sqrt(gx*gx+gy*gy),4)*wd+1e-4),0,1)
def warp(c,F,seed,k=1.): mx,my=np.meshgrid(np.arange(c.w,dtype=F32),np.arange(c.h,dtype=F32)); rough_edges(c,mx,my,seed,1.745*k); return cv2.remap(F,mx,my,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def side():
    """48 cm of rim, seamless along x; top edge = front rim, bottom = back rim. Black lacquer, chipped where the edges get knocked."""
    c=Canvas(4096,512,PX,512/4.4,None,True); nz=c.nz; y=np.linspace(0,4.4,c.h,dtype=F32)[:,None]*np.ones((1,c.w),F32); e1=np.exp(-(y/.42)**2); e2=np.exp(-((4.4-y)/.36)**2); pa=nz(3.,5.,301,2)
    F=nz(.30,.85,302,4)+.35*nz(.12,.16,303,2)+(2.75+.85*pa)*e1+(2.05-.8*pa)*e2-2.75+.45*np.clip(nz(2.,3.6,304),0,3); P=steep(warp(c,F.astype(F32),305),4.); LAC=hexlin(18,12,9)*np.exp(.18*nz(1.,3.,306,3))[...,None]; LAC=np.broadcast_to(LAC,(c.h,c.w,3)).astype(F32)
    WD=hexlin(209,151,94)*np.exp((.07*nz(.9,4.,307,2))[...,None]*np.array([1.5,1.,.8],F32)); q=np.zeros((c.h,c.w),F32); return paint(c,P,LAC,WD.astype(F32),np.broadcast_to(hexlin(204,136,42),WD.shape),q,q,.38+.16*nz(.5,1.2,308),q+3,q,seed=320,boards=[(-9,99,-2.6,2.0,.31)],dens=1.3)
def back():
    """Back of the body at half size: same burst, belt-buckle rash in the middle, knocked edges."""
    z=np.load(TMP+'fields.npz'); D=z['D'].astype(F32); w,h=W//2,H//2; c=Canvas(w,h,PX/2,PX/2); nz=c.nz; X=(np.arange(w,dtype=F32)/(PX/2)-15)[None,:]; Y_=(18-np.arange(h,dtype=F32)/(PX/2))[:,None]; Dn=D+.10*nz(5,5,401)+.05*nz(1.2,1.2,411,2)
    LAC=np.exp(burst(Dn)+(.10*nz(3.,5.,402,4))[...,None]*np.array([1.4,1.,.7],F32)); belt=np.exp(-((X+1.5)/5.2)**2-((Y_-.6)/2.7)**2); arm=np.exp(-((X+8.)/6.)**2-((Y_-14.)/2.6)**2); F=nz(.55,1.5,403,4)+.3*nz(.14,.2,404,2)+3.3*belt+1.7*arm+1.7*np.exp(-((D-.1)/.6)**2)*(1+.5*nz(5,5,405))-2.95
    P=steep(warp(c,F.astype(F32),406,.5),4.); WD=hexlin(228,170,102)*np.exp((.08*nz(1.4,5.,407,2))[...,None]*np.array([1.5,1.,.8],F32)); q=np.zeros((h,w),F32); return paint(c,P,LAC.astype(F32),WD.astype(F32),np.broadcast_to(hexlin(206,138,40),WD.shape),q,q,.42+.2*nz(.8,1.2,408),D,q,seed=420,boards=[(-9,14.,8.,2.8,.34),(14.,99,22.,3.6,.3)],dens=1.6)
J=[cv2.IMWRITE_JPEG_QUALITY,95,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]; PNG=[cv2.IMWRITE_PNG_COMPRESSION,4]
if __name__=='__main__':
    os.makedirs(OUT,exist_ok=True); st=sys.argv[1:] or ['analyse','front','side','back']
    if 'analyse' in st or not os.path.exists(TMP+'fields.npz'): analyse()
    if 'front' in st:
        a,n,o,k=front(); cv2.imwrite(OUT+'body_front_color.jpg',a,J); cv2.imwrite(OUT+'body_front_normal.png',n,PNG); cv2.imwrite(OUT+'body_front_orm.png',o,PNG); cv2.imwrite(OUT+'body_front_coat.png',k,PNG); say('front written'); del a,n,o,k
    if 'side' in st: a,n,o,k=side(); cv2.imwrite(OUT+'body_side_color.jpg',a,J); cv2.imwrite(OUT+'body_side_normal.png',n,PNG); cv2.imwrite(OUT+'body_side_orm.png',o,PNG); cv2.imwrite(OUT+'body_side_coat.png',k,PNG); say('side written')
    if 'back' in st: a=back()[0]; cv2.imwrite(OUT+'body_back_color.jpg',a,J); say('back written')
