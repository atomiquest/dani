#!/usr/bin/env python3
"""The neck: rosewood fingerboard, 21 frets, bone nut, maple neck -> assets/neck.glb
bin/heavy python3 src/neck.py [--paint]      textures are cached in assets/tex/neck_* and repainted when the painting code changes (or with --paint)"""
import os, sys, math, time, hashlib, re
import numpy as np, cv2
from numba import njit
ROOT='/home/claude/div'; TEX=ROOT+'/assets/tex/'; F=np.float32; T0=time.time(); say=lambda *a: print(f'{time.time()-T0:5.1f}s',*a,flush=True)
# ---- geometry, same numbers as lib/bl.py (kept here so that the painting runs without Blender)
SCALE=64.77; fret=lambda n: SCALE/2**(n/12)
half=lambda x: 2.10+(SCALE-x)*(2.83-2.10)/(SCALE-18.4)
def string_y(i,x): a=2.76-1.104*i; b=1.71-.684*i; return a+(b-a)*x/SCALE
XA,XB=18.4,64.27; FW=.105; PX=8192/(XB-XA); YT=512/PX                      # texture: 8192 px over x 18.4..64.27, 1024 px over y +YT..-YT (178.6 px/cm both ways)
DOTS=[(n,0.) for n in (3,5,7,9,15,17,19,21)]+[(12,1.25),(12,-1.25)]; dotx=lambda n:(fret(n)+fret(n-1))/2
# ==== PAINT =====================================================================================================================================
sst=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
mix=lambda a,b,k:a+(b-a)*k
@njit(fastmath=True,cache=True)
def _samp(g,x0,dx,sx,YW,sy,oy,out,amp):                                      # adds B-spline noise sampled at (x, YW) to out; anisotropic, exact, window independent
    H,W=YW.shape; gh,gw=g.shape; t=np.empty((gh,W),np.float32); ii=np.empty(W,np.int64); w=np.empty((4,W),np.float32)
    for c in range(W):
        u=(x0+c*dx)/sx+2; i=int(u); f=u-i; ii[c]=i; w[0,c]=(1-f)**3/6; w[1,c]=(3*f**3-6*f*f+4)/6; w[2,c]=(-3*f**3+3*f*f+3*f+1)/6; w[3,c]=f**3/6
    for r in range(gh):
        for c in range(W): i=ii[c]; t[r,c]=w[0,c]*g[r,i-1]+w[1,c]*g[r,i]+w[2,c]*g[r,i+1]+w[3,c]*g[r,i+2]
    for r in range(H):
        for c in range(W):
            v=YW[r,c]/sy+oy; j=min(max(int(v),1),gh-3); f=np.float32(v-j); q=1-f; out[r,c]+=amp*(q*q*q/6*t[j-1,c]+(3*f*f*f-6*f*f+4)/6*t[j,c]+(-3*f*f*f+3*f*f+3*f+1)/6*t[j+1,c]+f*f*f/6*t[j+2,c])
class Win:                                                                   # a window of a texture in world centimetres; every feature is placed in world coordinates, so any window equals the full picture
    def __init__(s,x0,W,y1,H,px,seed,span=(XA,XB),yhi=4.2): s.x0,s.W,s.y1,s.H,s.px,s.seed,s.span,s.yhi=x0,W,y1,H,px,seed,span,yhi; s.X=(x0+(np.arange(W,dtype=F)+.5)/px)[None,:]; s.Y=(y1-(np.arange(H,dtype=F)+.5)/px)[:,None]; s.YW=np.repeat(s.Y,W,1).astype(F)
    def n(s,k,sx,sy,amp=1.,out=None,yw=None):                                # unit-variance noise number k with feature size sx by sy cm
        yw=s.YW if yw is None else yw; a=s.span[0]-1; r=np.random.default_rng(s.seed*1000+k); gw=int((s.span[1]-a+1)/sx)+6; oy=4.2/sy+2; gh=int((4.2+s.yhi)/sy)+7; g=r.standard_normal((gh,gw)).astype(F)
        out=np.zeros((s.H,s.W),F) if out is None else out; _samp(g,s.x0-a+.5/s.px,1/s.px,sx,yw,sy,oy,out,F(amp*2.084)); return out
@njit(fastmath=True,cache=True)
def _pores(P,YW,x0,y1,px,out):                                               # P rows: x, grain coordinate, length, half width, depth, phase; each pore follows the grain
    H,W=YW.shape
    for k in range(P.shape[0]):
        x,yw,L,w0,d,ph=P[k]; c0=(x-x0)*px; n=L*px
        if c0+n<0 or c0>W-1: continue
        a=max(0,int(c0)); r=(y1-yw)*px
        for _ in range(6): q=min(max(int(r),0),H-1); r+=(YW[q,a]-yw)*px
        for c in range(a,min(W,int(c0+n)+1)):
            q=int(r)
            if q<2 or q>H-3: break
            f=r-q; r+=((YW[q,c]*(1-f)+YW[q+1,c]*f)-yw)*px*.5; s=(c-c0)/n
            if s<0 or s>1: continue
            w=w0*px*(min(1.,4*s*(1-s)*1.25)**.85)*(1+.28*math.sin(ph+c*.11)+.2*math.sin(ph*3+c*.037)); w=max(w,.45); dd=d*(.75+.25*math.sin(ph*2+c*.05))*min(1.,w0*px*1.4)
            for rr in range(max(0,int(r-w-1)),min(H,int(r+w+2))):
                e=abs(rr-r)/(w+.35); v=dd*(1-e*e)
                if v>out[rr,c]: out[rr,c]=v
@njit(fastmath=True,cache=True)
def _strokes(S,x0,y1,px,out,mode):                                            # S rows: x, y, angle, length, half width cm, value, curl, seed; soft hairlines (scratches, fibres). mode 0 max, 1 add
    H,W=out.shape
    for k in range(S.shape[0]):
        x,y,a,L,hw,val,curl,sd=S[k]
        if x+L<x0 or x-L>x0+W/px: continue
        n=max(2,int(L*px)); s=sd
        for i in range(n):
            s=(s*16807.)%2147483647.; a+=curl*(s/2147483647.-.5); x+=math.cos(a)/px; y+=math.sin(a)/px; c=(x-x0)*px; r=(y1-y)*px; t=i/(n-1); w=max(hw*px,.35); v0=val*min(1.,6*t)*min(1.,6*(1-t))*min(1.,hw*px/.5)
            for rr in range(int(r-w-1),int(r+w+2)):
                for cc in range(int(c-w-1),int(c+w+2)):
                    if 0<=rr<H and 0<=cc<W:
                        d=math.sqrt((rr-r)**2+(cc-c)**2)/(w+.5); v=v0*(1-d*d)
                        if d<1:
                            if mode==0:
                                if abs(v)>abs(out[rr,cc]): out[rr,cc]=v
                            else: out[rr,cc]+=v
@njit(fastmath=True,cache=True)
def _blobs(B,x0,y1,px,out):                                                   # B rows: x, y, rx, ry, angle, value, exponent; soft ellipses combined with "screen"
    H,W=out.shape
    for k in range(B.shape[0]):
        x,y,rx,ry,a,val,e=B[k]; c=(x-x0)*px; r=(y1-y)*px; R=max(rx,ry)*px+1; ca,sa=math.cos(a),math.sin(a)
        if c+R<0 or c-R>W: continue
        for rr in range(max(0,int(r-R)),min(H,int(r+R)+1)):
            for cc in range(max(0,int(c-R)),min(W,int(c+R)+1)):
                dx,dy=(cc-c)/px,(r-rr)/px; u=(dx*ca+dy*sa)/rx; v=(-dx*sa+dy*ca)/ry; d=u*u+v*v
                if d<1: q=val*(1-d)**e; out[rr,cc]=out[rr,cc]+q-out[rr,cc]*q
def ramp(t,stops):                                                            # colour ramp: stops [(t,(r,g,b) sRGB 0..255)] -> float RGB 0..1
    p=[a for a,_ in stops]; q=np.linspace(0,1,1024); lut=np.stack([np.interp(q,p,[c[i]/255 for _,c in stops]) for i in range(3)],-1).astype(F); return lut[np.clip(t*1023,0,1023).astype(np.int16)]
def rgb(r,g,b): return np.array([r,g,b],F)/255
def normal(h,px,py=None,limit=1.2):                                           # height in cm -> OpenGL normal map; slopes are softly limited
    h=h.astype(F); gx=cv2.Sobel(h,cv2.CV_32F,1,0,ksize=3)*(px/8); gy=cv2.Sobel(h,cv2.CV_32F,0,1,ksize=3)*((py or px)/8); m=np.sqrt(gx*gx+gy*gy); k=1/(1+m/limit); gx*=k; gy*=k; z=1/np.sqrt(gx*gx+gy*gy+1); return np.dstack([(-gx*z*.5+.5)*255+.5,(gy*z*.5+.5)*255+.5,(z*.5+.5)*255+.5]).astype(np.uint8)
def u8(a): return np.clip(a*255+.5,0,255).astype(np.uint8)
def tone(w,I=1.):                                                             # rosewood figure in grain coordinates: tone 0..1 (dark..light), ring lines, redness
    ring=lambda v,a,b: np.where(v>0,np.exp(-np.maximum(v,0)/a),sst(-b,0,v))
    A=w.n(1,15,.95,.9); w.n(2,9,.36,.7,A); B=w.n(3,4.6,.14,.7); w.n(4,6.5,.075,.6,B); C=w.n(5,2.2,.032,.6); w.n(6,1.0,.013,.6,C)
    g=w.n(8,12,1.1); R1=ring(w.n(7,22,.40),.42,.08)*sst(-.9,.7,g); R2=ring(w.n(9,14,.17),.35,.12)*sst(-.2,1.,-g+.4*A)
    v=w.n(20,1.9,.062); w.n(21,.8,.027,.5,v); fl=sst(.75,2.0,v)*np.clip(.6+.5*w.n(22,4,.6),0,1.2)                 # short black flames, 1-4 cm long
    t=.525+.085*A+.07*B+.05*C-I*(.30*R1+.15*R2+.25*fl)+.09*sst(.8,2.2,-v); return t,R1,R2,C,w.n(10,13,.6,.8)
PAL=[(0,(13,9,8)),(.22,(25,17,13)),(.5,(46,31,23)),(.75,(70,48,35)),(1,(102,73,52))]
DEBUG=None
def paint_board(c0=0,c1=8192):
    w=Win(XA+c0/PX,c1-c0,YT,1024,PX,7); X,Y=w.X,w.Y; r=np.random.default_rng(70); xf=np.array([fret(n) for n in range(1,22)]); H,W=w.H,w.W
    D=w.n(80,9,2.2,.085); w.n(81,3.6,.95,.028,D); w.n(82,1.3,.42,.007,D); w.YW=(Y+D+.013*(X-41)).astype(F); flat=np.repeat(Y,W,1).astype(F); N=lambda k,sx,sy,a=1.: w.n(k,sx,sy,a,yw=flat)
    t,R1,R2,C,red=tone(w)
    # pores: long open vessels in bands, plus a dense field of tiny ones
    m=5600; g=r.standard_normal(400); g=np.convolve(g,np.hanning(9)/2.2,'same'); pos=r.uniform(-3.2,3.2,m*2); keep=r.random(m*2)<np.clip(.5+.35*np.interp(pos,np.linspace(-3.2,3.2,400),g),.08,1); pos=pos[keep][:m]; m=len(pos)
    P=np.c_[r.uniform(XA-1.5,XB,m),pos,np.clip(r.lognormal(-.95,.75,m),.07,2.6),.0022+.0068*r.random(m)**2.2,.22+.78*r.random(m)**1.3,r.uniform(0,6.28,m)]; q=r.random(m)<.38; j=np.flatnonzero(q); i=np.maximum(j-1,0); P[j,0]=P[i,0]+P[i,2]+r.uniform(.03,.35,len(j)); P[j,1]=P[i,1]+r.normal(0,.004,len(j)); po=np.zeros((H,W),F); _pores(P,w.YW,w.x0,YT,PX,po)
    m=34000; P=np.c_[r.uniform(XA-.5,XB,m),r.uniform(-3.2,3.2,m),np.clip(r.lognormal(-2.0,.65,m),.03,.8),r.uniform(.0018,.0036,m),r.uniform(.45,1.1,m),r.uniform(0,6.28,m)]; pf=np.zeros((H,W),F); _pores(P,w.YW,w.x0,YT,PX,pf)
    fib=w.n(11,.34,.0042,.55); w.n(12,.09,.0037,.5,fib); w.n(14,.024,.0036,.38,fib); fib*=np.clip(1+.35*N(15,.30,.12),.35,1.8); fib-=.22*(fib*fib-.8); silk=w.n(13,.9,.05); blot=N(16,.16,.13,.6)+N(17,.05,.045,.5)
    # where the fingers have been: two lobes beside each string, just behind the fret
    heat=np.array([.30,.5,.62,.35,.72,.42,.85,.6,.68,.72,.4,.95,.42,.78,.85,.42,.62,.3,.36,.25,.15]); hs=[.18,.35,.5,.75,.95,1.,.8]; B=[]
    for n in range(1,22):
        gap=fret(n-1)-fret(n); a=fret(n)+FW
        for k in range(7):
            for _ in range(2): B.append((a+min(.62,gap*.42)+r.normal(0,.10),string_y(k-.5,a)+r.normal(0,.05),min(.78,gap*.46)*r.uniform(.8,1.2),r.uniform(.24,.40),r.normal(0,.10),min(.97,heat[n-1]*hs[k]*r.uniform(.45,.95)),1.15))
    wear=np.zeros((H,W),F); _blobs(np.array(B),w.x0,YT,PX,wear); wear*=np.clip(.80+.20*N(20,.35,.16)+.16*N(21,.10,.05)+.12*w.n(22,1.2,.03),0,1.25); wear=np.clip(wear,0,1)
    dF=np.abs(X-xf[np.argmin(np.abs(X.T-xf[None]),1)][None])-FW; dn=(X-(xf[np.argmin(np.abs(X.T-xf[None]),1)])[None]); dN=XB-X; dF=np.minimum(dF,dN)     # distance to the nearest fret (or the nut)
    ed=half(X)-np.abs(Y); edge=sst(.20,.02,ed+.02*N(23,.8,.3))
    # colour of the bare wood
    t=t+.030*fib+.02*silk+.016*blot; col=ramp(t,PAL); col*=1+.055*red[...,None]*np.array([1.,-.25,-.55],F); lum=col.mean(2,keepdims=True)
    dry=np.clip(.35+.3*N(24,3.5,.9)+.22*w.n(25,2.2,.12),0,1)*.30; gr=np.clip(.74+.30*C+.22*fib+1.0*(t-.52),.10,1.4); k=np.clip((1.12*wear+dry*(1-wear))*gr,0,1)[...,None]; tan=rgb(150,116,88)*(.30+1.10*t[...,None]); col=mix(col,tan,.66*k)
    # dirt in the pores: dark, sometimes chalky with old dust
    chalk=sst(.7,1.6,N(26,2.0,.5))[...,None]*.5; col=mix(col,mix(rgb(15,9,7),rgb(112,95,78),chalk),np.clip(po*1.15,0,.9)[...,None]); col=mix(col,rgb(20,12,9),(pf*.62)[...,None])
    # scratches along the board, nicks, sanding marks
    m=1500; a=r.normal(0,.05,m)+np.pi*(r.random(m)<.5); q=r.random(m)<.16; a[q]=r.uniform(0,6.28,q.sum()); L=np.where(q,r.uniform(.1,.7,m),np.clip(r.lognormal(.1,.7,m),.2,6)); S=np.c_[r.uniform(XA,XB,m),r.uniform(-2.85,2.85,m),a,L,r.uniform(.0012,.0034,m),r.uniform(.25,1,m)*np.where(r.random(m)<.75,1,-.6),r.uniform(0,.004,m),r.integers(1,2**31-2,m)]
    m=900; nn=r.integers(0,21,m); S=np.r_[S,np.c_[xf[nn]+np.where(r.random(m)<.5,-1,1)*(FW+.03+np.abs(r.exponential(.11,m))),r.uniform(-2.7,2.7,m),1.571+r.normal(0,.07,m),r.uniform(.08,.8,m),r.uniform(.0012,.0024,m),r.uniform(.15,.6,m),r.uniform(0,.01,m),r.integers(1,2**31-2,m)]]
    sc=np.zeros((H,W),F); _strokes(S,w.x0,YT,PX,sc,0); m=60; B=np.c_[r.uniform(XA,XB,m),r.uniform(-2.7,2.7,m),r.uniform(.012,.05,m),r.uniform(.008,.022,m),r.uniform(0,3.14,m),r.uniform(.3,1,m),np.full(m,.8)]; nick=np.zeros((H,W),F); _blobs(B,w.x0,YT,PX,nick)
    col=mix(col,rgb(140,110,86),(np.clip(sc,0,1)*.30)[...,None]); col*=1-.35*np.clip(-sc,0,1)[...,None]-.25*nick[...,None]
    # edges: polished by the hand, sweat-dark in the hollows
    col=mix(col,rgb(112,78,56)*(.75+.5*t[...,None]),(.42*edge*np.clip(.75+.3*N(27,.7,.2),0,1))[...,None])
    # grime against the frets
    gw=np.clip(.085+.034*N(30,.5,.22)+.024*N(31,.12,.07)+.010*N(41,.04,.03),.018,.24); g1=sst(1,.12,dF/gw); g1*=np.clip(.92+.2*N(32,.2,.12),.45,1); g0=np.exp(-np.maximum(dF,0)/.19)*.68*np.clip(1+.4*N(33,.9,.35),0,1.6)
    line=sst(.034,.010,dF+.006*N(34,.15,.10)); mott=np.clip(.5+.35*N(35,.05,.045)+.25*N(36,.02,.018),0,1)
    col=mix(col,rgb(24,16,12),np.clip(g0,0,1)[...,None]); col=mix(col,mix(rgb(19,14,11),rgb(64,52,39),mott[...,None]**1.9),(g1*.90)[...,None]); col=mix(col,mix(rgb(38,34,23),rgb(84,79,56),mott[...,None]**1.4),(line*np.clip(.62+.35*N(42,.11,.09),0,.9))[...,None])
    # dust and lint: thin everywhere, packed in the corners
    m=13000; xx=r.uniform(XA,XB,m); q=r.random(m)<.74; nn=r.integers(0,21,m); xx[q]=(xf[nn]+np.where(r.random(m)<.5,-1,1)*(FW+np.abs(r.exponential(.05,m))))[q]; B=np.c_[xx,r.uniform(-2.85,2.85,m),np.clip(r.lognormal(-5.15,.42,m),.003,.021),np.clip(r.lognormal(-5.3,.35,m),.003,.014),r.uniform(0,3.14,m),r.uniform(.10,.85,m)*np.where(q,1,.75),np.full(m,.7)]; du=np.zeros((H,W),F); _blobs(B,w.x0,YT,PX,du)
    m=420; xx=r.uniform(XA,XB,m); q=r.random(m)<.55; nn=r.integers(0,21,m); xx[q]=(xf[nn]+np.where(r.random(m)<.5,-1,1)*(FW+r.uniform(.0,.09,m)))[q]; S=np.c_[xx,r.uniform(-2.8,2.8,m),np.where(q,1.57+r.normal(0,.5,m),r.uniform(0,6.28,m)),np.clip(r.lognormal(-1.9,.6,m),.04,.6),r.uniform(.0012,.0026,m),r.uniform(.25,.95,m),r.uniform(.03,.4,m),r.integers(1,2**31-2,m)]; li=np.zeros((H,W),F); _strokes(S,w.x0,YT,PX,li,0)
    col=mix(col,rgb(158,146,130),(du*.66)[...,None]); col=mix(col,rgb(176,172,168),(li*.58)[...,None])
    h=-.0095*po-.0030*pf+.00026*fib+.0009*C+.0005*blot-.0011*np.clip(sc,-1,1)-.006*nick-.013*cv2.GaussianBlur(wear,(0,0),14)+.0016*N(37,.7,.45); h=mix(h,.0085+.0022*mott,g1*.8); h+=.012*np.exp(-np.maximum(dF,0)/.022)*np.clip(.8+.3*N(38,.3,.1),0,1.3)+.0022*du+.0016*li
    ro=.63+.035*N(39,.6,.3)+.035*silk*.6-.07*R1-.05*sst(.3,.9,t)+.10*po+.05*pf+.022*fib+.022*blot; ro=mix(ro,.43+.06*po+.012*fib+.03*N(40,.25,.12)+.02*blot,np.clip(wear*1.1,0,1)); ro=mix(ro,.46,.55*edge); ro=mix(ro,.66+.10*mott-.05,g1*.8); ro=ro+.05*np.clip(sc,0,1); ro=mix(ro,.9,np.clip(du+li,0,1)*.7)
    ao=1-.45*np.clip(po,0,1)-.2*pf; ao*=1-.55*np.exp(-np.maximum(dF,0)/.07)
    # clay dots, flush, each with its own colour, dirt ring, pits and a hairline crack
    for j,(n,yc) in enumerate(DOTS):
        xc=dotx(n)
        if xc+.4<w.x0 or xc-.4>w.x0+W/PX: continue
        ca=int((xc-.36-w.x0)*PX); cb=int((xc+.36-w.x0)*PX); ra=int((YT-yc-.36)*PX); rb=int((YT-yc+.36)*PX); ca,cb=max(ca,0),min(cb,W); s=(slice(ra,rb),slice(ca,cb)); q=np.random.default_rng(900+j); dx=X[0,ca:cb][None]-xc; dy=Y[ra:rb]-yc; rr=np.hypot(dx,dy); th=np.arctan2(dy,dx)
        R=.300*(1+.007*np.cos(2*th+q.uniform(0,6))+.005*np.cos(3*th+q.uniform(0,6))+.003*np.cos(7*th+q.uniform(0,6))); d=R-rr; ma=sst(-.0035,.0035,d); a=np.random.default_rng(910+j); sh=rr.shape
        cl=lambda sc_,k: cv2.resize(np.random.default_rng(1000+j*20+k).standard_normal((int(sh[0]/sc_)+3,int(sh[1]/sc_)+3)).astype(F),(sh[1],sh[0]),interpolation=cv2.INTER_CUBIC)
        base=rgb(222,205,170)*(1+q.normal(0,.025)+q.normal(0,.016)*np.array([1,0,-1.6],F)); c=base*(1+.030*cl(26,0)+.022*cl(7,1)+.016*cl(2.2,2))[...,None]; stain=sst(.4,1.9,cl(30,3)+.5*cl(9,4))[...,None]; c=mix(c,rgb(172,138,92),.55*stain); pit=sst(1.75,2.6,cl(2.6,5)+.35*cl(9,6)); c=mix(c,rgb(96,72,48),(.75*pit)[...,None])
        ang=q.uniform(0,6.28); off=q.uniform(-.16,.16); al=dx*np.cos(ang)+dy*np.sin(ang); ac=-dx*np.sin(ang)+dy*np.cos(ang)-off-.012*np.sin(al*21+q.uniform(0,6))-.005*np.sin(al*63+q.uniform(0,6)); cr=sst(.0065,.0015,np.abs(ac))*sst(q.uniform(-.2,.05),.12,al)*(.75 if j in (1,3,6,8) else .10); c=mix(c,rgb(80,58,38),(.8*cr)[...,None]); rim=sst(.030,.0,d); c=mix(c,rgb(150,116,76),(.45*rim)[...,None])
        joint=np.exp(-(d/.0065)**2); m3=ma[...,None]; col[s]=mix(col[s],c,m3); col[s]=mix(col[s],rgb(22,14,10),(.85*joint)[...,None]); hd=.0012*cl(9,7)+.0007*cl(2.2,8)-.0035*pit-.006*cr+.002; h[s]=mix(h[s],hd,ma)-.006*joint; ro[s]=mix(ro[s],.40+.05*cl(12,9)+.25*pit+.2*cr+.08*rim,ma); ao[s]=mix(ao[s],1-.4*pit-.4*cr,ma)*(1-.4*joint)
    if DEBUG is not None: DEBUG.update(wear=wear,po=po,pf=pf)
    return col,h,np.clip(ro,.3,.95),np.clip(ao,.2,1)

# ---- shared wear model of the frets: the painting and the mesh use the same numbers
FH=.11; TANB=math.tan(math.radians(33)); _r=np.random.default_rng(31); HEAT=np.array([.95,.9,.85,.6,.8,.45,.75,.5,.6,.6,.35,.8,.35,.55,.6,.3,.4,.2,.25,.15,.1])
GD=np.clip(HEAT[:,None]*np.array([.55,.6,.75,.9,1.,.95])*_r.uniform(.55,1.15,(21,6)),0,1)*.0135; GW=np.array([.052,.045,.040,.036,.036,.032])*_r.uniform(.85,1.3,(21,6)); GP=_r.uniform(0,6.28,(21,6)); GO=_r.normal(0,.012,(21,6))
def crown_cut(n,y):                                                           # height to which fret n (1..21) is worn at y
    y=np.asarray(y,float); x=fret(n); f=.0022+.0012*np.sin(y*2.1+GP[n-1,0])+.0009*np.sin(y*5.3+GP[n-1,1]); L=FH-f
    for i in range(6): L=L-GD[n-1,i]*np.exp(-np.abs((y-string_y(i,x)-GO[n-1,i])/GW[n-1,i])**2.6)
    return L
SW,SH=8192,256; SA=2; SB=96; SC=190                                            # side texture: rows of the treble strip, bass strip, end grain and lip
FTW,FTH,FROW=2048,1536,72; FL=2.86                                             # fret atlas: y -FL..FL over 2048 px, 72 rows per fret around the crown
NTW,NTH=1024,512                                                               # nut
NXA,NXB,NW,NH=16.6,65.9,8192,768; NPX=NW/(NXB-NXA); PER=7.0; GS,VS=[0,.38,.62,1],[0,.47,.53,1]        # maple: rows follow the arc from the treble edge round the back to the bass edge; the unseen middle of the back is squeezed
def paint_side(k):                                                            # one long side of the board; row 0 is the seam on the rounded edge, depth grows downwards
    H=90; w=Win(XA,SW,0,H,PX,8+k); X,Y=w.X,w.Y; d=-Y; r=np.random.default_rng(80+k); W=SW; flat=w.YW.copy(); N=lambda q,sx,sy,a=1.: w.n(q,sx,sy,a,yw=flat)
    w.YW=(flat+N(80,7,2.,.06)+.01*(X-41)).astype(F); t,R1,R2,C,red=tone(w); m=700; P=np.c_[r.uniform(XA-1.5,XB,m),r.uniform(-.75,.25,m),np.clip(r.lognormal(-1.1,.6,m),.08,1.8),r.uniform(.003,.008,m),r.uniform(.45,1,m),r.uniform(0,6.28,m)]
    po=np.zeros((H,W),F); _pores(P,w.YW,XA,0,PX,po); fib=w.n(11,.42,.0085,.7); t=t+.02*fib; col=ramp(t,PAL); col*=1+.09*red[...,None]*np.array([1.,-.25,-.55],F); col=mix(col,rgb(15,9,7),(po*.85)[...,None])
    top=sst(.17,.0,d); col*=1.02; col=mix(col,rgb(110,78,58)*(.5+.9*t[...,None]),(np.clip(.42*top+.10+.12*N(33,1.1,.25),0,.7)*np.clip(.75+.3*N(27,.7,.2),0,1.2))[...,None])
    gr=np.clip(.45+.35*N(28,.8,.2)+.3*sst(.25,.5,d),0,1); col=mix(col,rgb(35,24,18),(.45*gr*(1-top*.7))[...,None]); xf=np.array([fret(n) for n in range(1,22)]); dn=X-xf[np.argmin(np.abs(X.T-xf[None]),1)][None]
    h=-.008*po+.0004*fib+.0008*C+.0012*N(29,.4,.1); ro=.50-.07*top+.12*po+.05*N(30,.5,.1); ao=1-.4*po; me=np.zeros((H,W),F)
    depth=.27+.012*np.sin(X*7); slot=sst(.043,.036,np.abs(dn)+.003*N(31,.08,.05))*sst(depth+.01,depth-.01,d); tang=sst(.029,.024,np.abs(dn))*sst(.245,.235,d); mott=np.clip(.5+.35*N(32,.04,.04),0,1)
    fil=mix(rgb(20,13,10),rgb(72,54,38),(.5*mott)[...,None]); col=mix(col,fil,slot[...,None]); col=mix(col,mix(rgb(120,110,88),rgb(178,168,146),mott[...,None]),(tang*.9)[...,None]); h=h-.006*slot+.0055*tang; ro=mix(ro,.8,slot); ro=mix(ro,.42,tang); me=np.maximum(me,tang*.85); ao*=1-.5*slot*(1-tang)
    if k==1:
        for j,(n,_) in enumerate(DOTS):
            if j==9: continue
            for xc in ([dotx(n)] if n!=12 else [dotx(n)-.28,dotx(n)+.28]): rr=np.hypot(X-xc,d-.255); R=.092; ma=sst(-.004,.004,R-rr); jo=np.exp(-((rr-R)/.007)**2); col=mix(col,rgb(206,186,146)*(1+.06*N(40,.05,.05))[...,None],ma[...,None]); col=mix(col,rgb(22,14,10),(.8*jo)[...,None]); ro=mix(ro,.42,ma); h=mix(h,.0008,ma)-.004*jo
    S=np.c_[r.uniform(XA,XB,300),r.uniform(-.5,0,300),r.normal(0,.07,300),r.uniform(.2,2.5,300),r.uniform(.0012,.003,300),r.uniform(.2,.9,300),r.uniform(0,.004,300),r.integers(1,2**31-2,300)]; sc=np.zeros((H,W),F); _strokes(S,XA,0,PX,sc,0); col=mix(col,rgb(140,110,86),(np.clip(sc,0,1)*.30)[...,None]); h-=.001*sc
    glue=sst(.03,.0,.485-d); col=mix(col,rgb(18,12,9),(.5*glue)[...,None]); return col,h,np.clip(ro,.25,.95),np.clip(ao,.2,1),me
def paint_end():                                                              # end grain of the board (x = y of the board) and the lip behind the nut; both 64 rows high
    H=64; W=1100; px=W/6.; w=Win(-3.,W,0,H,px,12,span=(-3,3)); r=np.random.default_rng(83); py=H/.75; d=-w.Y*px/py; Y=w.X; flat=np.repeat(d,W,1).astype(F); arc=(flat+.02*Y*Y).astype(F); N=lambda q,sx,sy,a=1.: w.n(q,sx,sy,a,yw=flat)
    t=.40+.10*w.n(1,2.4,.09,1,yw=arc)+.08*w.n(2,1.1,.035,1,yw=arc); col=ramp(t,PAL); m=2600; B=np.c_[r.uniform(-3,3,m),-r.uniform(0,.75,m)*py/px,r.uniform(.006,.013,m),r.uniform(.006,.012,m),np.zeros(m),r.uniform(.5,1,m),np.full(m,.5)]; po=np.zeros((H,W),F); _blobs(B,-3.,0,px,po)
    col=mix(col,rgb(12,8,6),(po*.85)[...,None]); top=sst(.14,.0,flat); col=mix(col,rgb(104,72,52),(.35*top)[...,None]); col=mix(col,rgb(26,18,13),(.55*np.clip(.4+.4*N(3,.8,.3)+.5*sst(.3,.65,flat),0,1))[...,None]); return col,-.006*po+.001*N(4,.3,.1),np.clip(.62+.05*N(5,.4,.1)-.1*top,.3,.95),1-.4*po,np.zeros((H,W),F)
def paint_lip():
    H=64; W=800; px=W/4.4; w=Win(-2.2,W,0,H,px,13,span=(-3,3)); Y=w.X; s=-w.Y*px*1.5/H; W0=np.repeat(s,W,1).astype(F); g=np.random.default_rng(84).standard_normal((3,W//3)).astype(F); n1=cv2.resize(g[:1],(W,H),interpolation=cv2.INTER_CUBIC); n2=cv2.GaussianBlur(np.repeat(np.random.default_rng(85).standard_normal((1,W)).astype(F),H,0),(7,1),1.2)
    t=.42+.13*cv2.GaussianBlur(n1,(0,0),9)*3+.07*n2; col=ramp(t,PAL); m=260; r=np.random.default_rng(86); S=np.c_[r.uniform(-2.2,2.2,m),-r.uniform(0,1.4,m)*H/px/1.5,np.full(m,-1.571),r.uniform(.05,.3,m)*H/px/1.5,r.uniform(.003,.007,m),r.uniform(.4,1,m),np.zeros(m),r.integers(1,2**31-2,m)]; po=np.zeros((H,W),F); _strokes(S,-2.2,0,px,po,0)
    col=mix(col,rgb(14,9,7),(po*.8)[...,None]); dirt=np.clip(sst(.22,.0,W0)+.25*w.n(3,.5,.3,1,yw=W0),0,1); col=mix(col,rgb(30,22,16),(.75*dirt)[...,None]); du=np.zeros((H,W),F); B=np.c_[r.uniform(-2.2,2.2,500),-np.abs(r.exponential(.22,500))*H/px/1.5,r.uniform(.004,.011,500),r.uniform(.004,.008,500),np.zeros(500),r.uniform(.10,.5,500),np.full(500,.7)]; _blobs(B[:190],-2.2,0,px,du); col=mix(col,rgb(148,134,116),(du*.38)[...,None])
    return col,-.007*po+.002*du,np.clip(.58+.15*dirt+.05*n2,.3,.95),(1-.4*po)*(1-.45*sst(.12,0,W0)),np.zeros((H,W),F)
def paint_frets():
    col=np.zeros((FTH,FTW,3),F); col[:]=rgb(120,112,96); h=np.zeros((FTH,FTW),F); ro=np.full((FTH,FTW),.4,F); me=np.ones((FTH,FTW),F); ao=np.ones((FTH,FTW),F); px=FTW/(2*FL); y=(-FL+(np.arange(FTW)+.5)/px)[None,:]; ph=((np.arange(FROW)+.5-4)/(FROW-8)); arc=.33
    for n in range(1,22):
        a=(n-1)*FROW; s=slice(a,a+FROW); w=Win(-FL,FTW,0,FROW,px,100+n,span=(-FL,FL)); q=np.random.default_rng(500+n); A=np.repeat((ph[:,None]*arc).astype(F),FTW,1); N=lambda k,sx,sy,g=1.: w.n(k,sx,sy,g,yw=A); phi=np.clip(ph,0,1)[:,None]*np.pi; z=FH*np.sin(phi); L=crown_cut(n,y[0])[None]
        cut=sst(-.0015,.0035,z-L); crown=sst(.62,.93,np.sin(phi)); base=sst(.42,.05,np.sin(phi)); edge=half(fret(n))-np.abs(y); gmap=np.zeros((1,FTW))
        for i in range(6): gmap=np.maximum(gmap,np.exp(-np.abs((y-string_y(i,fret(n))-GO[n-1,i])/(GW[n-1,i]*1.5))**2)*GD[n-1,i]/.0135)
        tar=np.clip(.45+.30*N(1,.5,.12)+.18*N(2,.09,.05)+.5*base-.75*crown-.5*cut,0,1); c=mix(rgb(222,216,204),rgb(150,132,98),tar[...,None]); green=np.clip(base*(.55+.45*N(3,.3,.06)),0,1); c=mix(c,rgb(84,80,54),(.75*green)[...,None]); dirt=sst(.18,.0,np.sin(phi))*np.clip(.8+.3*N(4,.2,.05),0,1); c=mix(c,rgb(38,29,20),(.9*dirt)[...,None])
        c=mix(c,rgb(236,232,222),(np.clip(cut*.6+gmap*crown*.7,0,1)*.8)[...,None]); fine=.6*N(5,.9,.0065)+.5*N(6,.25,.005); cross=.5*N(7,.004,.12)+.35*N(8,.010,.3); c*=1+.02*fine[...,None]
        m=120; S=np.c_[q.uniform(-FL,FL,m),-q.uniform(.02,.31,m),q.normal(0,.09,m),q.uniform(.1,1.6,m),q.uniform(.0014,.0032,m),q.uniform(.3,1,m)*np.where(q.random(m)<.7,1,-.7),q.uniform(0,.01,m),q.integers(1,2**31-2,m)]; m=70; S=np.r_[S,np.c_[q.uniform(-FL,FL,m),-q.uniform(.05,.28,m),1.57+q.normal(0,.25,m),q.uniform(.02,.12,m),q.uniform(.0014,.003,m),q.uniform(.3,.9,m),np.zeros(m),q.integers(1,2**31-2,m)]]
        sc=np.zeros((FROW,FTW),F); yy=S[:,1].copy(); S[:,1]=yy*(FROW-8)/arc/px-4/px; _strokes(S,-FL,0,px,sc,0)
        hh=.00010*fine+.00009*cross*(.35+.65*gmap)-.0007*sc+.0004*N(9,.35,.10)+.0010*dirt*N(10,.05,.03); col[s]=c; h[s]=hh; ro[s]=np.clip(.27+.05*N(11,.4,.08)+.16*tar-.09*crown-.07*cut-.05*gmap*crown+.05*np.abs(sc)+.30*dirt+.12*green,.13,.9); me[s]=1-.85*dirt-.35*green; ao[s]=1-.45*dirt
    return col,h,ro,ao,me,px,(FROW-8)/arc
def paint_nut():                                                              # u along y -2.2..2.2 (1024 px), rows: 0..NTR the profile from the front foot over the top to the back foot, below that the two ends
    px=NTW/4.4; H=NTH; w=Win(-2.2,NTW,0,H,px,21,span=(-2.2,2.2)); Y=w.X; S=-w.Y; r=np.random.default_rng(87); A=np.repeat(S.astype(F),NTW,1); N=lambda k,sx,sy,a=1.: w.n(k,sx,sy,a,yw=A); sx=64.5
    t=.09*N(1,.9,.3)+.06*N(2,.25,.10)+.030*w.n(3,.5,.022,1,yw=A); c=rgb(226,208,170)*(1+.5*t[...,None]*np.array([.6,.85,1.3],F)); amb=np.clip(.35+.35*N(4,.8,.35),0,1); c=mix(c,rgb(200,164,110),(.40*amb)[...,None])
    m=1500; P=np.c_[r.uniform(-2.2,2.2,m),-r.uniform(0,2.2,m),r.normal(0,.12,m),np.clip(r.lognormal(-3.4,.5,m),.01,.10),r.uniform(.0014,.0030,m),r.uniform(.15,.8,m),np.zeros(m),r.integers(1,2**31-2,m)]; po=np.zeros((H,NTW),F); _strokes(P,-2.2,0,px,po,0); c=mix(c,rgb(134,100,64),(po*.55)[...,None])
    g=np.zeros((H,NTW),F); halo=np.zeros((H,NTW),F)
    for i in range(6): d=np.abs(Y-string_y(i,sx)); R=RS[i]; g=np.maximum(g,sst(R+.012,R-.004,d)); halo=np.maximum(halo,np.exp(-np.maximum(d-R,0)/.035)*(.8 if i<3 else .55))
    topz=sst(.24,.34,S)*sst(1.05,.80,S); smear=np.clip(halo*(.75+.35*N(5,.10,.05)),0,1)*topz; c=mix(c,rgb(92,84,72),(.55*smear)[...,None]); c=mix(c,rgb(40,38,37),(g*topz*.92)[...,None]); foot=np.clip(sst(.13,.0,S)+sst(1.28,1.42,S)*(S<1.55),0,1)*np.clip(.8+.3*N(6,.3,.1),0,1); c=mix(c,rgb(74,54,34),(.8*foot)[...,None])
    m=260; Q=np.c_[r.uniform(-2.2,2.2,m),-r.uniform(.2,1.2,m),np.where(r.random(m)<.7,1.57+r.normal(0,.3,m),r.uniform(0,6.28,m)),r.uniform(.05,.5,m),r.uniform(.0014,.003,m),r.uniform(.2,.9,m),r.uniform(0,.01,m),r.integers(1,2**31-2,m)]; sc=np.zeros((H,NTW),F); _strokes(Q,-2.2,0,px,sc,0); c=mix(c,rgb(150,118,78),(sc*.35)[...,None])
    h=.0008*N(7,.4,.2)+.0003*N(8,.03,.03)-.0018*po-.0010*sc; ro=np.clip(.34+.06*N(9,.4,.2)+.25*po+.12*sc+.10*g*topz+.3*foot-.06*topz,.2,.9); return c,h,ro,1-.35*foot-.25*g*topz,np.zeros((H,NTW),F),px

def paint_neck():                                                             # maple: amber lacquer, worn to grey satin wood where the hand lives
    px=NPX; w=Win(NXA,NW,0,NH,px,33,span=(NXA,NXB),yhi=8.2); X=w.X; v=(np.arange(NH,dtype=F)[:,None]+.5)/NH; per=PER; s=(np.interp(v[:,0],VS,GS)*per).astype(F)[:,None]; A=np.repeat(s,NW,1); w.YW=A; e=np.minimum(s,per-s); q=np.random.default_rng(89); ry=lambda s:-np.interp(s/per,GS,VS)*NH/px
    A2=(A+w.n(80,8,2.5,.10)+w.n(81,2.5,.9,.02)).astype(F); n=lambda k,sx,sy,a=1.: w.n(k,sx,sy,a,yw=A2); fl=lambda k,sx,sy,a=1.: w.n(k,sx,sy,a)
    lin=lambda *c:(lambda c:np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4).astype(F))(np.array(c,F)/255); AW=-np.log(lin(233,206,166)); AL=np.array([.205,.81,2.02],F)
    f1=n(1,2.4,.034); f2=n(4,.8,.0135); f3=n(2,6,.12); late=np.exp(-np.maximum(n(3,14,.42),0)/.3)*sst(-.1,0,n(3,14,.42)); m=5200; S=np.c_[q.uniform(NXA,NXB,m),ry(q.uniform(0,per,m)),q.normal(0,.03,m),np.clip(q.lognormal(-2.3,.5,m),.03,.35),q.uniform(.0025,.0045,m),q.uniform(.2,.9,m),np.zeros(m),q.integers(1,2**31-2,m)]; fk=np.zeros((NH,NW),F); _strokes(S,NXA,0,px,fk,0)
    ph=(X/.56+.62*fl(21,2.4,1.6)+.34*fl(22,.8,1.0))*6.2832; flame=(.62*np.sin(ph)+.26*np.sin(2*ph+.7)+.5*fl(24,.30,1.7))*np.clip(.5+.32*fl(25,2.6,1.6),.05,1.1); del ph
    fig=1+.09*f1+.07*f2+.13*f3+.42*late+.55*fk-.34*flame; dn=.92+.08*fl(26,1.6,1.1)+.05*fl(27,.4,.3)
    # wear: chips and rubbed-through lacquer run along the grain; ragged at every scale
    thumb=sst(26.0,31,X)*sst(64.6,61.5,X); mid=np.exp(-(np.abs(s-per*.52)/1.7)**3.2)*1.2; tre=sst(.60,.06,e)*(s<per/2)*(.60+.24*np.sin(X*.55)+.20*np.sin(X*1.7+1)); bas=sst(.45,.05,e)*(s>per/2)*.6
    k=thumb*np.maximum(mid,np.maximum(tre,bas))+.24*fl(9,1.6,.42)+.15*fl(10,.50,.13)+.085*n(11,.17,.030)+.055*n(13,.06,.011)+.03*f1; wear=sst(.555,.585,k); rim=sst(.47,.556,k)*(1-wear); thin=sst(.15,.55,k)
    col=np.exp(-(AW*fig[...,None]+AL*(dn*(1-.38*thin)+.10*rim)[...,None])); gri=np.clip(.45+.30*fl(7,.9,.35)+.25*n(8,1.2,.05)+.5*fk+.1*f2,0,1); bare=np.exp(-AW*(1.0*fig[...,None]+.25))*(1-(.24+.50*gri)[...,None]*np.array([.86,.96,1.0],F)); col=mix(col,bare,wear[...,None]); col*=1-(.50*np.exp(-((k-.553)/.012)**2))[...,None]*np.array([.7,.95,1.],F); del bare,fig
    # checking: hairlines, mostly across the neck, only in the lacquer
    m=230; S=np.c_[q.uniform(NXA,NXB,m),ry(q.uniform(0,per,m)),1.571+q.normal(0,.20,m)+np.pi*(q.random(m)<.5),q.uniform(.3,2.6,m),q.uniform(.0018,.0032,m),q.uniform(.35,1,m),q.uniform(.02,.06,m),q.integers(1,2**31-2,m)]; ck=np.zeros((NH,NW),F); _strokes(S,NXA,0,px,ck,0); ck*=1-wear; col*=1-(.60*ck)[...,None]*np.array([.8,.95,1],F)
    m=1100; S=np.c_[q.uniform(NXA,NXB,m),ry(q.uniform(0,per,m)),q.normal(0,.3,m)+np.where(q.random(m)<.4,1.57,0),np.clip(q.lognormal(-1.,.8,m),.06,2.2),q.uniform(.0014,.0032,m),q.uniform(.2,1,m),q.uniform(0,.02,m),q.integers(1,2**31-2,m)]; sc=np.zeros((NH,NW),F); _strokes(S,NXA,0,px,sc,0); col=mix(col,np.minimum(col*1.5+.02,1),(.35*sc*(1-wear))[...,None]); col*=1-(.40*sc*wear)[...,None]
    m=90; B=np.c_[q.uniform(NXA,NXB,m),ry(q.uniform(0,per,m)),q.uniform(.02,.10,m),q.uniform(.015,.05,m),q.uniform(0,3.1,m),q.uniform(.4,1,m),np.full(m,1.)]; di=np.zeros((NH,NW),F); _blobs(B,NXA,0,px,di); col*=1-.45*di[...,None]
    E0=np.repeat(e,NW,1).astype(F); joint=np.exp(-E0/.016)*.9; grime=np.clip(sst(.20,.0,E0)*np.clip(.50+.35*fl(12,.7,.2)+.2*fl(17,.12,.06),0,1)+.30*sst(1.0,2.,fl(18,1.2,.5)+.4*fl(19,.2,.12)),0,1); col=mix(col,lin(58,40,25),(.60*grime)[...,None]); col=mix(col,lin(18,12,9),joint[...,None]); col=np.where(col<=.0031308,col*12.92,1.055*np.maximum(col,1e-6)**(1/2.4)-.055).astype(F)
    h=-.0032*cv2.GaussianBlur(wear.astype(F),(0,0),.8)+(.00035*f2+.0004*f1-.0008*fk)*(.15+.85*wear)-.0018*ck-.0010*sc-.008*di+.0008*fl(16,1.0,.6)-.008*joint+.0008*rim; ro=mix(.20+.035*fl(14,.8,.4)+.025*fl(15,.15,.1)+.12*np.abs(sc)+.08*ck+.10*thin+.12*di,.50+.04*f2+.05*fl(16,1.0,.6)+.06*gri,wear); ro=mix(ro,.62,.7*grime); return col,h,np.clip(ro,.12,.9),1-.5*joint,np.zeros((NH,NW),F),px,NH*.47/(.38*per)
RS=[.0584,.0457,.0330,.0216,.0165,.0127]
def save(name,col,nrm,ro,ao,me): 
    cv2.imwrite(TEX+f'neck_{name}_col.jpg',u8(col)[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,95,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]); cv2.imwrite(TEX+f'neck_{name}_nrm.png',nrm[...,::-1],[cv2.IMWRITE_PNG_COMPRESSION,2]); cv2.imwrite(TEX+f'neck_{name}_orm.png',np.dstack([u8(me),u8(ro),u8(ao)]),[cv2.IMWRITE_PNG_COMPRESSION,2]); say('painted',name)
def paint_all():
    os.makedirs(TEX,exist_ok=True); c,h,ro,ao=paint_board(); save('board',c,normal(h,PX),ro,ao,np.zeros((1,1),F)+np.zeros_like(ro)); del c,h,ro,ao
    C=np.zeros((SH,SW,3),F)+rgb(40,28,21); N=np.zeros((SH,SW,3),np.uint8); N[:]=(128,128,255); R=np.full((SH,SW),.6,F); O=np.ones((SH,SW),F); M=np.zeros((SH,SW),F)
    def put(a,b,p,px,py=None): c,h,ro,ao,me=p; H,W=h.shape; C[a:a+H,b:b+W]=c; N[a:a+H,b:b+W]=normal(h,px,py); R[a:a+H,b:b+W]=ro; O[a:a+H,b:b+W]=ao; M[a:a+H,b:b+W]=me
    put(SA,0,paint_side(0),PX); put(SB,0,paint_side(1),PX); put(SC,0,paint_end(),183,85); put(SC,1200,paint_lip(),182,46); save('side',C,N,R,O,M)
    c,h,ro,ao,me,px,py=paint_frets(); save('fret',c,normal(h,px,py),ro,ao,me); c,h,ro,ao,me,px=paint_nut(); save('nut',c,normal(h,px),ro,ao,me); c,h,ro,ao,me,px,py=paint_neck(); save('wood',c,normal(h,px,py),ro,ao,me)
def textures(force=False):                                                    # repaint only when the painting part of this file changed
    src=open(os.path.abspath(__file__)).read(); src=src[src.index('# ==== '+'PAINT'):src.index('# ==== '+'BUILD')]; key=hashlib.md5(src.encode()).hexdigest(); f=TEX+'neck_key.txt'
    if force or not os.path.exists(f) or open(f).read()!=key: paint_all(); open(f,'w').write(key)
    else: say('textures cached')
# ==== BUILD =====================================================================================================================================
def build():
    sys.path.insert(0,ROOT+'/lib'); import bl; from bl import board_z, BOARD_R; bpy=bl.bpy; bl.reset(); T='assets/tex/neck_'
    M={k:bl.mat('mat_'+m,map=T+f'{t}_col.jpg',normal=T+f'{t}_nrm.png',orm=T+f'{t}_orm.png') for k,m,t in (('top','fingerboard','board'),('side','fingerboard_side','side'),('fret','fret','fret'),('nut','nut','nut'),('wood','neck','wood'))}
    for k,v in (('top',.24),('side',.30)): M[k].node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=v
    bz=np.vectorize(board_z); drop=lambda y:.95-bz(y)
    def mk(name,V,Fc,UV,mats,mid=None,flat=()):                               # faces with one uv per corner
        me=bpy.data.meshes.new(name); me.from_pydata([tuple(map(float,v)) for v in V],[],[tuple(map(int,f)) for f in Fc]); l=me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv',np.concatenate([np.asarray(u,np.float32).ravel() for u in UV])); sm=np.ones(len(Fc),bool); sm[list(flat)]=False; me.polygons.foreach_set('use_smooth',sm)
        for m in mats: me.materials.append(m)
        if mid is not None: me.polygons.foreach_set('material_index',np.asarray(mid,np.int32))
        me.update(); o=bpy.data.objects.new(name,me); return bl.link(o)
    wob=lambda x,p:(math.sin(x*1.9+p)+.7*math.sin(x*4.3+2.1*p)+.5*math.sin(x*9.1+3.7*p))/2.2
    fd=lambda x: min(min(abs(x-fret(n)) for n in range(1,22)),abs(x-XB)+.06)
    zbot=lambda x: board_z(half(min(x,SCALE)))-.45
    rho=lambda x,p:.05+(.085+.016*wob(x,p))*float(sst(.10,.25,fd(x))); wear=lambda x,p:(.010+.008*wob(x,p+1))*float(sst(.10,.32,fd(x)))
    # ---- outline of the body end: a shallow arc with rounded corners
    BU,RC=.40,.25; xe=lambda y:XA+BU*(y/2.83)**2; de=lambda y:2*BU*y/2.83**2
    def off(y): q=math.hypot(1,de(y)); return xe(y)+RC/q,y-RC*de(y)/q
    a,b=2.,2.83
    for _ in range(50): c=(a+b)/2; p=off(c); a,b=(c,b) if p[1]<half(p[0])-RC else (a,c)
    ys=a; Cx,Cy=off(ys); A1=math.pi-math.atan(de(ys)); Am=(math.pi/2+A1)/2
    xend=lambda y: xe(y) if abs(y)<ys else Cx-math.sqrt(max(RC**2-(abs(y)-Cy)**2,0))
    # ---- fingerboard
    st=[XB]; ev=sorted([fret(n)+o for n in range(1,22) for o in (-.27,-.17,-.115,.115,.17,.27)]+[Cx+.004],reverse=True); ev=[x for x in ev if Cx<=x<XB-.05]
    for x in ev:
        g=st[-1]-x; m=max(1,round(g/.52)); st+= [st[-1]-g*(i+1)/m for i in range(m)]
    side=[]                                                                   # path points of one side: p, n, radius (bass side; the treble side is its mirror image with its own unevenness)
    def path(sg):
        P=[((x,sg*(half(x)-wear(x,sg*2+3))),(.0157,sg),rho(x,sg*2+3),wear(x,sg*2+3)+.0015) for x in st]
        for i in range(1,5): t=math.pi/2+(Am-math.pi/2)*i/4; P.append(((Cx+RC*math.cos(t),sg*(Cy+RC*math.sin(t))),(math.cos(t),sg*math.sin(t)),.05+.03*i/4,0.))
        return P
    TR,BA=path(-1),path(1); E=[]
    for i in range(1,4): t=Am+(A1-Am)*i/3; E.append(((Cx+RC*math.cos(t),-(Cy+RC*math.sin(t))),(math.cos(t),-math.sin(t)),.08,0.))
    for i in range(1,14): y=-ys+2*ys*i/14; q=math.hypot(1,de(y)); E.append(((xe(y),y),(-1/q,de(y)/q),.08,0.))
    for i in range(3,0,-1): t=Am+(A1-Am)*i/3; E.append(((Cx+RC*math.cos(t),Cy+RC*math.sin(t)),(math.cos(t),math.sin(t)),.08,0.))
    LOOP=TR+E+BA[::-1]; K=len(TR)-1; NY=len(E)+1; ring=[]
    for p,n,r,dw in LOOP:                                                        # inner loop point and the arc over the edge
        th=math.asin(max(-1,min(1,n[1]*p[1]/BOARD_R))); c=(p[0]-n[0]*r,p[1]-n[1]*r); q=(c[0]+n[0]*r*math.sin(th),c[1]+n[1]*r*math.sin(th)); z0=board_z(q[1])-r*math.cos(th); L=[]
        for l in range(7): f=th+(math.pi/4-th)*l/3 if l<=3 else math.pi/4*(1+(l-3)/3); L.append((c[0]+n[0]*r*math.sin(f),c[1]+n[1]*r*math.sin(f),z0+r*math.cos(f),max(0,r*(f-math.pi/4))))
        zb=zbot(max(p[0],18.6)); L.append((p[0]+n[0]*dw,p[1]+n[1]*dw,zb,L[-1][3]+z0-zb)); ring.append(L)
    V=[]; add=lambda v:(V.append(v),len(V)-1)[1]; G=np.zeros((K+1,NY+1),int); I0=[None]*len(LOOP); nL=len(LOOP); S0=len(st)-1
    inner=np.array([r[0][:3] for r in ring]); endrow=inner[K:K+NY+1]; fr=(endrow[:,1]-endrow[0,1])/(endrow[-1,1]-endrow[0,1])
    for k in range(K+1):
        a,b=inner[k],inner[nL-1-k]
        for j in range(NY+1):
            f=fr[j]
            if k==K: p=endrow[j]
            else:
                p=a*(1-f)+b*f
                if k>S0: t=(k-S0)/(K-S0); base=inner[K]*(1-f)+inner[K+NY]*f; p=p+(endrow[j]-base)*t
            G[k,j]=add((p[0],p[1],board_z(p[1])))
    for i in range(nL): I0[i]=G[i,0] if i<=K else (G[K,i-K] if i<=K+NY else G[nL-1-i,NY])
    R=np.zeros((nL,8),int); R[:,0]=I0
    for i in range(nL):
        for l in range(1,8): R[i,l]=add(ring[i][l][:3])
    top=lambda i:((V[i][0]-XA)/(XB-XA),(V[i][1]+YT)/(2*YT)); Fc,UV,mid=[],[],[]
    for k in range(K):
        for j in range(NY): f=(G[k,j],G[k,j+1],G[k+1,j+1],G[k+1,j]); Fc.append(f); UV.append([top(i) for i in f]); mid.append(0)
    for i in range(nL-1):
        for l in range(7):
            f=(R[i,l],R[i+1,l],R[i+1,l+1],R[i,l+1]); Fc.append(f); mid.append(0 if l<3 else 1)
            if l<3: UV.append([top(q) for q in f])
            else:
                u=[]
                for ii,ll in ((i,l),(i+1,l),(i+1,l+1),(i,l+1)):
                    x,y,_,arc=ring[ii][ll]; u.append(((x-XA)/(XB-XA),1-((SA if i<K else SB)+.5+arc*PX)/SH) if (i<K or i>=K+NY) else ((y+3)/6*1100/SW,1-(SC+.5+arc/.75*63)/SH))
                UV.append(u)
    mk('fingerboard',V,Fc,UV,[M['top'],M['side']],mid); say('fingerboard',len(Fc)*2)
    # ---- frets
    for n in range(1,22):
        NP=20 if n<15 else 14; x0=fret(n); yE=half(x0)-.014; pr=[(-FW,-.016,0.)]+[(-FW*math.cos(math.pi*j/NP),FH*math.sin(math.pi*j/NP),j/NP) for j in range(NP+1)]+[(FW,-.016,1.)]; m=len(pr); Y=[]
        yb=yE-FH*TANB-.045; Y=list(np.linspace(-yb,yb,17))
        for i in range(6): Y+= [string_y(i,x0)+GO[n-1,i]+GW[n-1,i]*o for o in (-1.7,-1.0,-.55,0,.55,1.0,1.7)]
        Y=sorted(y for y in Y if -yb<=y<=yb); Q=[Y[0]]
        for y in Y[1:]:
            if y-Q[-1]>.012: Q.append(y)
        Q[-1]=yb; L=crown_cut(n,np.array(Q)); V,Fc,UV=[],[],[]; row0=(n-1)*FROW
        uvp=lambda y,t:((y+FL)/(2*FL),1-(row0+4+(FROW-8)*t)/FTH)
        def ringat(pts): i=len(V); V.extend((x0+x,y,board_z(y)+z) for x,y,z,_ in pts); W.extend(uvp(y,t) for x,y,z,t in pts); return list(range(i,i+len(pts)))
        W=[]; rows=[]; c=.42*FH; flatten=lambda z,l: z if z<l else l+(z-l)*.14
        def endrings(sg):
            f=lambda s,ins:[(x*s,sg*(yE-(c+(z-c)*s)*TANB-ins),c+(z-c)*s,t) for x,z,t in pr]
            return [f(1.,.016),f(.985,.0045),f(.95,.0005),f(.86,.0)]
        lo=[ringat(q) for q in endrings(-1)[::-1]]; mi=[ringat([(x,y,flatten(z,l),t) for x,z,t in pr]) for y,l in zip(Q,L)]; hi=[ringat(q) for q in endrings(1)]; rows=lo+mi+hi
        for a,b in zip(rows[:-1],rows[1:]):
            for j in range(m): f=(a[j],a[(j+1)%m],b[(j+1)%m],b[j]); Fc.append(f)
        for sg,rw in ((-1,rows[0]),(1,rows[-1])):
            ci=ringat([(0,sg*(yE-c*TANB),c,.5)])[0]
            for j in range(m): a,b=rw[j],rw[(j+1)%m]; Fc.append((ci,a,b) if sg>0 else (ci,b,a))
        UV=[[W[i] for i in f] for f in Fc]; o=mk(f'fret_{n:02d}',V,Fc,UV,[M['fret']])
    say('frets',n,'last has',sum(len(f)-2 for f in Fc),'triangles')
    # ---- nut
    ys_=[-2.095,-2.085,-2.06,-2.02]; RSn=[r+.003 for r in RS]
    for i in range(6): y,r=string_y(i,64.5),RSn[i]; ys_+=[y+s*(r+o) for s in (-1,1) for o in (.04,.011,0)]+[y+r*o for o in (-.92,-.7,-.38,0,.38,.7,.92)]
    ys_+=list(np.linspace(-1.9,1.9,14))+[2.02,2.06,2.085,2.095]; ys_=sorted(ys_); keep=[ys_[0]]
    sl=[(string_y(i,64.5),RSn[i]) for i in range(6)]
    for y in ys_[1:]:
        if y-keep[-1]>.0015 : keep.append(y)
    prof=lambda Tt:[(64.27,.50),(64.27,.80),(64.27,.95),(64.272,Tt-.075),(64.283,Tt-.028),(64.31,Tt-.006),(64.36,Tt),(64.46,Tt-.003),(64.56,Tt-.012),(64.64,Tt-.029),(64.70,Tt-.062),(64.742,Tt-.112),(64.765,Tt-.180),(64.77,.88),(64.77,.50)]
    V,Fc,W=[],[],[]; npf=len(prof(1)); RSS=[]; sref=np.cumsum([0]+[math.hypot(b[0]-a[0],b[1]-a[1]) for a,b in zip(prof(1.18)[:-1],prof(1.18)[1:])]); sref=sref-sref[2]
    for y in keep:
        Tt=1.131+.050-.0145*(-y/1.7); e=max(0,abs(y)-2.02)/.075; Tt-=.045*(1-math.sqrt(max(0,1-min(1,e)**2)))
        for (x,z),s_ in zip(prof(Tt),sref):
            fl=1.1311-.0042*(x-64.5) if x<64.5 else 1.1311-.14*(x-64.5)
            for y0,r in sl:
                if abs(y-y0)<=r+1e-6: z=min(z,fl+r-.003-math.sqrt(max(0,r*r-(y-y0)**2))) if z>.95 else z
            V.append((x,y,z-drop(y))); W.append(((y+2.2)/4.4,1-(s_*NTW/4.4+.5)/NTH))
    nk=len(keep)
    for a in range(nk-1):
        for j in range(npf-1): Fc.append((a*npf+j,a*npf+j+1,(a+1)*npf+j+1,(a+1)*npf+j))
    UV=[[W[i] for i in f] for f in Fc]; flat=[]
    for a,sg in ((0,-1),(nk-1,1)):
        f=[a*npf+j for j in range(npf)]; f=f if sg>0 else f[::-1]; flat.append(len(Fc)); Fc.append(f); UV.append([(.1+(V[i][0]-64.27)*.23+(0 if sg<0 else .3),1-(1.60+(1.2-V[i][2])*.72)*NTW/4.4/NTH) for i in f])
    o=mk('nut',V,Fc,UV,[M['nut']],flat=flat); say('nut',sum(len(f)-2 for f in Fc))
    # ---- the strip behind the nut and the maple step down to the headstock
    LP=[(64.27,.50),(64.765,.50),(64.772,.845),(64.785,.868),(64.82,.878),(64.95,.876),(65.08,.862),(65.20,.835),(65.31,.785),(65.40,.710),(65.47,.610),(65.52,.500),(65.555,.385),(65.58,.285),(65.586,.250)]                       # headstock.glb carries on from here: its scoop starts at x=65.575, z=.285
    yy=np.r_[-2.10,-2.092,-2.07,np.linspace(-2.02,2.02,17),2.07,2.092,2.10]; edge=lambda y:.05-math.sqrt(max(0,.05**2-max(0,abs(y)-2.05)**2))
    def sheet(P,uv): 
        V,Fc,W=[],[],[]; s=np.cumsum([0]+[math.hypot(b[0]-a[0],b[1]-a[1]) for a,b in zip(P[:-1],P[1:])])
        for y in yy:
            for (x,z),q in zip(P,s): k=float(sst(-.2,.45,z)); V.append((x+(.10*(1-(y/2.1)**2)*float(sst(65.1,65.5,x))),y,z-drop(y)*k-(edge(y) if x>64.8 else 0))); W.append(uv(V[-1],q))
        m=len(P)
        for a in range(len(yy)-1):
            for j in range(m-1): Fc.append((a*m+j,(a+1)*m+j,(a+1)*m+j+1,a*m+j+1)[::-1])
        return V,Fc,W
    V,Fc,W=sheet(LP,lambda v,q:((1200+(v[1]+2.2)/4.4*800)/SW,1-(SC+min(62.5,max(.5,(q-.84)*42)))/SH)); UV=[[W[i] for i in f] for f in Fc]; m=len(LP)
    for a,sg,row in ((0,-1,SA),(len(yy)-1,1,SB)):                             # its sides, down to the glue line
        for j in range(m-1):
            i=[a*m+j,a*m+j+1]; n0=len(V); zb=zbot(64.7); V+= [(V[i[1]][0],V[i[1]][1],min(zb,V[i[1]][2]-.001)),(V[i[0]][0],V[i[0]][1],min(zb,V[i[0]][2]-.001))]; f=(i[0],i[1],n0,n0+1); f=f if sg>0 else f[::-1]; Fc.append(f); UV.append([((V[q][0]-2.6-XA)/(XB-XA),1-(row+4+(.80-V[q][2])*PX*.95)/SH) for q in f])
    mk('fingerboard_lip',V,Fc,UV,[M['side']])
    # ---- maple neck: superellipse sections, square at the heel
    from scipy.interpolate import PchipInterpolator as PI
    back=PI([16,23.0,24.6,26.6,32.385,61.13,63.2,64.5,65.6,66.5],[-1.6,-1.6,-1.565,-1.49,-1.45,-1.25,-1.262,-1.38,-1.6,-1.6]); ex=PI([16,22.6,24.6,27.5,45,61,64,66.5],[9,9,3.4,2.35,2.2,2.2,2.4,3.4]); ztop=lambda x: zbot(x) if x<65.56 else .288                             # the last station dips under the rolled end of the strip
    NS=34
    def section(x,zt):
        h=half(x) if x<64.27 else 2.100+(half(64.27)-2.100)*(1-float(sst(64.27,64.6,x))); D=zt-float(back(x)); e=2/float(ex(x)); t=np.linspace(0,math.pi,800); c,s=np.cos(t),np.sin(t); y=-h*np.sign(c)*np.abs(c)**e; z=zt-D*np.abs(s)**e; g=np.linspace(0,1,NS+1); g=.5-.5*np.sign(.5-g)*np.abs(1-2*g)**.82
        def even(y,z): a=np.r_[0,np.cumsum(np.hypot(np.diff(y),np.diff(z)))]; return np.interp(g*a[-1],a,y),np.interp(g*a[-1],a,z)
        y,z=even(y,z); k=float(sst(64.3,65.28,x))
        if k>0:
            f=float(sst(65.28,65.575,x)); wt,wb,RH,RV=2.109+.006*f,2.109+.023*f,1.44,1.22; t=np.linspace(0,math.pi/2,150); y2,z2=even(np.r_[-2.100,-wt,-wt+RH*(1-np.cos(t)),wb-RH*(1-np.cos(t[::-1])),wb,2.100],np.r_[zt,zt-.11,-1.6+RV*(1-np.sin(t)),-1.6+RV*(1-np.sin(t[::-1])),zt-.11,zt]); y,z=y+(y2-y)*k,z+(z2-z)*k
        return y,z,g
    def body(name,xs,zt,curved):
        V,W,Fc=[],[],[]
        for k,x in enumerate(xs):
            y,z,g=section(x,zt(x))
            for i in range(NS+1):
                X_=x
                if curved and x<20.5: X_=20.5+(xend(min(abs(y[i]),half(19)-1e-4))+.03-20.5)*(20.5-x)/(20.5-xs[0])
                V.append((X_,y[i],z[i])); W.append(((X_-NXA)/(NXB-NXA),1-(.002+.996*float(np.interp(g[i],GS,VS)))))
        m=NS+1
        for k in range(len(xs)-1):
            for i in range(NS): Fc.append((k*m+i,k*m+i+1,(k+1)*m+i+1,(k+1)*m+i))
        if curved:                                                           # closed on top under the strip behind the nut
            q=[k for k,x in enumerate(xs) if x>63.9]; n1=len(V)
            for k in q:
                for i in (0,NS): V.append((V[k*m+i][0],V[k*m+i][1],V[k*m+i][2]-.002)); W.append((W[k*m][0],.9995))
            for k in range(len(q)-1): Fc.append((n1+2*k,n1+2*k+2,n1+2*k+3,n1+2*k+1))
        n0=len(V)                                                            # end cap: a curtain up to the glue plane
        for i in range(m): V.append((V[i][0],V[i][1],zt(xs[0]))); W.append((W[i][0]+.002,W[i][1]))
        for i in range(NS): Fc.append((n0+i,n0+i+1,i+1,i))
        if not curved:                                                       # flat top of the tongue that sits under the pickguard
            q=(len(xs)-1)*m; n1=len(V)
            for i in range(m): V.append((V[q+i][0],V[q+i][1],zt(xs[-1]))); W.append(W[q+i])
            for i in range(NS): Fc.append((n1+i,n1+i+1,n0+i+1,n0+i))
        return mk(name,V,Fc,[[W[i] for i in f] for f in Fc],[M['wood']])
    xs=[18.45,18.9,19.4,20.5,21.5,22.3]+list(np.arange(22.8,28.2,.35))+list(np.arange(28.8,62.6,1.05))+list(np.arange(62.8,65.5,.25))+[65.50,65.552,65.576]
    body('neck_wood',xs,ztop,True); body('neck_heel_tongue',[16.6,17.6,18.8],lambda x:-.03,False)
    n=sum(len(p.vertices)-2 for o in bpy.context.scene.objects for p in o.data.polygons); say('total triangles',n); bl.export('assets/neck.glb')
if __name__=='__main__': textures('--paint' in sys.argv); build(); say('done')
