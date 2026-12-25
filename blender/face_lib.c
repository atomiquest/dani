// Small CPU helpers for src/guy_face.py (task "face"): triangle raster, preview shading, ambient occlusion, UV-space baking.
// gcc -O3 -march=native -ffast-math -shared -fPIC src/face_lib.c -o out/face_lib.so -lm
#include <math.h>
#include <stdlib.h>
#include <string.h>
typedef float f; typedef unsigned char u8;
#define MIN(a,b) ((a)<(b)?(a):(b))
#define MAX(a,b) ((a)>(b)?(a):(b))
static inline f cl(f x,f a,f b){return x<a?a:x>b?b:x;}
static inline f dot3(const f*a,const f*b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
static inline void nrm(f*a){f l=sqrtf(dot3(a,a))+1e-20f;a[0]/=l;a[1]/=l;a[2]/=l;}
// S: screen x,y and depth value (smaller = nearer), one per vertex; W1: 1/w per vertex (perspective correction of barycentrics), 0 -> skip
void raster(const f*S,const f*W1,const int*T,int nt,int W,int H,f*zb,int*id,f*ba,int cull){
  for(int t=0;t<nt;t++){const int*q=T+3*t;const f*a=S+3*q[0],*b=S+3*q[1],*c=S+3*q[2]; f wa=W1?W1[q[0]]:1,wb=W1?W1[q[1]]:1,wc=W1?W1[q[2]]:1; if(wa<=0||wb<=0||wc<=0)continue;
    f ar=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]); if(ar==0)continue; if(cull>0&&ar>0)continue; if(cull<0&&ar<0)continue; f ia=1/ar;
    int x0=MAX(0,(int)floorf(MIN(a[0],MIN(b[0],c[0])))),x1=MIN(W-1,(int)ceilf(MAX(a[0],MAX(b[0],c[0])))),y0=MAX(0,(int)floorf(MIN(a[1],MIN(b[1],c[1])))),y1=MIN(H-1,(int)ceilf(MAX(a[1],MAX(b[1],c[1]))));
    for(int y=y0;y<=y1;y++){f py=y+.5f;for(int x=x0;x<=x1;x++){f px=x+.5f;
      f u=((b[0]-px)*(c[1]-py)-(b[1]-py)*(c[0]-px))*ia,v=((c[0]-px)*(a[1]-py)-(c[1]-py)*(a[0]-px))*ia,w=1-u-v; if(u<-1e-5f||v<-1e-5f||w<-1e-5f)continue;
      f z=u*a[2]+v*b[2]+w*c[2]; int i=y*W+x; if(z>=zb[i])continue; zb[i]=z; if(id){id[i]=t; f k=1/(u*wa+v*wb+w*wc); ba[2*i]=u*wa*k; ba[2*i+1]=v*wb*k;}}}}}
// ambient occlusion per vertex by many orthographic depth maps
void ao(const f*P,const f*N,int nv,const int*T,int nt,const f*D,int nd,int R,f bias,f maxd,f*out,f*bent){
  f mn[3]={1e9,1e9,1e9},mx[3]={-1e9,-1e9,-1e9}; for(int i=0;i<nv;i++)for(int k=0;k<3;k++){mn[k]=MIN(mn[k],P[3*i+k]);mx[k]=MAX(mx[k],P[3*i+k]);}
  f c[3],rad=0;for(int k=0;k<3;k++){c[k]=(mn[k]+mx[k])/2;rad+=(mx[k]-mn[k])*(mx[k]-mn[k]);}rad=sqrtf(rad)/2*1.02f; f*S=malloc(sizeof(f)*3*nv),*z=malloc(sizeof(f)*R*R),*w=calloc(nv,sizeof(f)); memset(out,0,sizeof(f)*nv); if(bent)memset(bent,0,sizeof(f)*3*nv); f s=R/(2*rad);
  for(int d=0;d<nd;d++){const f*L=D+3*d; f a[3]={fabsf(L[2])<.9f?0:1.f,0,fabsf(L[2])<.9f?1.f:0},X[3]={a[1]*L[2]-a[2]*L[1],a[2]*L[0]-a[0]*L[2],a[0]*L[1]-a[1]*L[0]};nrm(X);f Y[3]={L[1]*X[2]-L[2]*X[1],L[2]*X[0]-L[0]*X[2],L[0]*X[1]-L[1]*X[0]};
    for(int i=0;i<nv;i++){f q[3]={P[3*i]-c[0],P[3*i+1]-c[1],P[3*i+2]-c[2]};S[3*i]=dot3(q,X)*s+R*.5f;S[3*i+1]=dot3(q,Y)*s+R*.5f;S[3*i+2]=-dot3(q,L);}
    for(int i=0;i<R*R;i++)z[i]=1e9; raster(S,0,T,nt,R,R,z,0,0,0);
    for(int i=0;i<nv;i++){f nl=dot3(N+3*i,L);if(nl<=0)continue;w[i]+=nl; f x=S[3*i]-.5f,y=S[3*i+1]-.5f;int xi=(int)floorf(x),yi=(int)floorf(y);f fx=x-xi,fy=y-yi,v=0;
      f b=bias*(1+1.5f*sqrtf(1-nl*nl)/MAX(nl,.15f)); for(int k=0;k<4;k++){int xx=cl(xi+(k&1),0,R-1),yy=cl(yi+(k>>1),0,R-1);f g=((k&1)?fx:1-fx)*((k>>1)?fy:1-fy),dz=S[3*i+2]-z[yy*R+xx]; v+=g*(dz<b?1.f:dz>maxd?1.f:(maxd<1e8f?cl(dz/maxd,0,1)*cl(dz/maxd,0,1):0));}
      out[i]+=nl*v; if(bent)for(int k=0;k<3;k++)bent[3*i+k]+=L[k]*nl*v;}}
  for(int i=0;i<nv;i++)out[i]=w[i]>0?out[i]/w[i]:1; free(S);free(z);free(w);}
// interpolate K attributes over an id/bary buffer
void interp(const int*id,const f*ba,int n,const int*T,const f*A,int K,f*out){for(int i=0;i<n;i++){if(id[i]<0)continue;const int*q=T+3*id[i];f u=ba[2*i],v=ba[2*i+1],w=1-u-v;for(int k=0;k<K;k++)out[K*i+k]=u*A[K*q[0]+k]+v*A[K*q[1]+k]+w*A[K*q[2]+k];}}
static inline void samp(const u8*t,int W,int H,f u,f v,f*o){if(!t){return;} f x=u*W-.5f,y=(1-v)*H-.5f;int xi=(int)floorf(x),yi=(int)floorf(y);f fx=x-xi,fy=y-yi;o[0]=o[1]=o[2]=0;for(int k=0;k<4;k++){int xx=(xi+(k&1)+8*W)%W,yy=cl(yi+(k>>1),0,H-1);f g=((k&1)?fx:1-fx)*((k>>1)?fy:1-fy);const u8*p=t+3*(yy*W+xx);o[0]+=g*p[0];o[1]+=g*p[1];o[2]+=g*p[2];}o[0]/=255;o[1]/=255;o[2]/=255;}
static inline f lin(f c){return c<.04045f?c/12.92f:powf((c+.055f)/1.055f,2.4f);}
typedef struct{const u8*map;int mw,mh;const u8*nm;int nw,nh;const u8*orm;int ow,oh;f col[3],rough,metal,coat,coatr,nstr,sheen,sss;}Mat;
static f ggx(const f*N,const f*V,const f*L,f r,f f0){f h[3]={V[0]+L[0],V[1]+L[1],V[2]+L[2]};nrm(h);f nl=MAX(dot3(N,L),0),nv=MAX(dot3(N,V),1e-3f),nh=MAX(dot3(N,h),0),vh=MAX(dot3(V,h),0),a=r*r,a2=a*a,d=nh*nh*(a2-1)+1;f D=a2/(3.14159f*d*d),G=.5f/(nl*sqrtf(nv*nv*(1-a2)+a2)+nv*sqrtf(nl*nl*(1-a2)+a2)+1e-6f),F=f0+(1-f0)*powf(1-vh,5);return D*G*F*nl;}
// soft studio environment: big softbox left-front-top, weak strip right, floor bounce
static void env(const f*R,f rough,f*o){f up=R[2],s=.10f+.22f*cl(up*.5f+.5f,0,1); f k=MAX(6.f*(1-rough)+1.2f,1.2f); const f b1[3]={-.55f,-.62f,.56f},b2[3]={.86f,-.25f,.44f}; f a=dot3(R,b1),b=dot3(R,b2); f e1=1/(1+expf(-(a-.86f)*14*k/3)),e2=1/(1+expf(-(b-.93f)*22*k/3)); o[0]=s*.96f+e1*1.9f+e2*1.0f;o[1]=s*.98f+e1*1.82f+e2*.92f;o[2]=s*1.04f+e1*1.72f+e2*.82f;}
// full preview: gbuffer -> shaded linear RGB. L: nl*(dir3,rgb3); shadow for light 0 with jittered depth maps
void shade(const f*P,const f*N,const f*Tn,const f*UV,const f*AO,int nv,const int*T,const int*Mi,int nt,const Mat*M,const f*eye,const f*tgt,f fov,int W,int H,const f*Ls,int nl,int nsh,f shr,int SR,f amb,f*out){
  f F[3]={tgt[0]-eye[0],tgt[1]-eye[1],tgt[2]-eye[2]};nrm(F);f U0[3]={0,0,1};if(fabsf(F[2])>.98f){U0[2]=0;U0[1]=1;}f X[3]={F[1]*U0[2]-F[2]*U0[1],F[2]*U0[0]-F[0]*U0[2],F[0]*U0[1]-F[1]*U0[0]};nrm(X);f Y[3]={X[1]*F[2]-X[2]*F[1],X[2]*F[0]-X[0]*F[2],X[0]*F[1]-X[1]*F[0]}; f sc=H*.5f/tanf(fov*.5f*3.14159265f/180);
  f*S=malloc(sizeof(f)*3*nv),*w1=malloc(sizeof(f)*nv);for(int i=0;i<nv;i++){f q[3]={P[3*i]-eye[0],P[3*i+1]-eye[1],P[3*i+2]-eye[2]};f z=dot3(q,F);w1[i]=z>.01f?1/z:0;S[3*i]=W*.5f+dot3(q,X)*sc/z;S[3*i+1]=H*.5f-dot3(q,Y)*sc/z;S[3*i+2]=-w1[i];}
  f*zb=malloc(sizeof(f)*W*H),*ba=malloc(sizeof(f)*2*W*H);int*id=malloc(sizeof(int)*W*H);for(int i=0;i<W*H;i++){zb[i]=1e9;id[i]=-1;} raster(S,w1,T,nt,W,H,zb,id,ba,1);
  // shadow maps for light 0
  f mn[3]={1e9,1e9,1e9},mx[3]={-1e9,-1e9,-1e9}; for(int i=0;i<nv;i++)for(int k=0;k<3;k++){mn[k]=MIN(mn[k],P[3*i+k]);mx[k]=MAX(mx[k],P[3*i+k]);} f c[3],rad=0;for(int k=0;k<3;k++){c[k]=(mn[k]+mx[k])/2;rad+=(mx[k]-mn[k])*(mx[k]-mn[k]);}rad=sqrtf(rad)/2*1.02f; f ss=SR/(2*rad);
  f*sm=malloc(sizeof(f)*SR*SR*MAX(nsh,1)),*sb=malloc(sizeof(f)*9*MAX(nsh,1)); f*Q=malloc(sizeof(f)*3*nv);
  for(int s=0;s<nsh;s++){f*B=sb+9*s,*Lz=B+6;f a=2.399963f*s,r=shr*sqrtf((s+.5f)/nsh);const f*L=Ls;f A0[3]={0,0,1};f Xa[3]={A0[1]*L[2]-A0[2]*L[1],A0[2]*L[0]-A0[0]*L[2],A0[0]*L[1]-A0[1]*L[0]};nrm(Xa);f Ya[3]={L[1]*Xa[2]-L[2]*Xa[1],L[2]*Xa[0]-L[0]*Xa[2],L[0]*Xa[1]-L[1]*Xa[0]};
    for(int k=0;k<3;k++)Lz[k]=L[k]+Xa[k]*r*cosf(a)+Ya[k]*r*sinf(a);nrm(Lz);B[0]=A0[1]*Lz[2]-A0[2]*Lz[1];B[1]=A0[2]*Lz[0]-A0[0]*Lz[2];B[2]=A0[0]*Lz[1]-A0[1]*Lz[0];nrm(B);B[3]=Lz[1]*B[2]-Lz[2]*B[1];B[4]=Lz[2]*B[0]-Lz[0]*B[2];B[5]=Lz[0]*B[1]-Lz[1]*B[0];
    for(int i=0;i<nv;i++){f q[3]={P[3*i]-c[0],P[3*i+1]-c[1],P[3*i+2]-c[2]};Q[3*i]=dot3(q,B)*ss+SR*.5f;Q[3*i+1]=dot3(q,B+3)*ss+SR*.5f;Q[3*i+2]=-dot3(q,Lz);}f*z=sm+(size_t)SR*SR*s;for(int i=0;i<SR*SR;i++)z[i]=1e9;raster(Q,0,T,nt,SR,SR,z,0,0,0);}
  for(int i=0;i<W*H;i++){f*o=out+4*i;if(id[i]<0){o[3]=0;continue;}o[3]=1;int t=id[i];const int*q=T+3*t;f u=ba[2*i],v=ba[2*i+1],w=1-u-v;f p[3],n[3],tn[4],uv[2],a=u*AO[q[0]]+v*AO[q[1]]+w*AO[q[2]];
    for(int k=0;k<3;k++){p[k]=u*P[3*q[0]+k]+v*P[3*q[1]+k]+w*P[3*q[2]+k];n[k]=u*N[3*q[0]+k]+v*N[3*q[1]+k]+w*N[3*q[2]+k];tn[k]=u*Tn[4*q[0]+k]+v*Tn[4*q[1]+k]+w*Tn[4*q[2]+k];}tn[3]=Tn[4*q[0]+3];for(int k=0;k<2;k++)uv[k]=u*UV[2*q[0]+k]+v*UV[2*q[1]+k]+w*UV[2*q[2]+k];nrm(n);f ng[3]={n[0],n[1],n[2]};
    const Mat*m=M+Mi[t];f col[3]={m->col[0],m->col[1],m->col[2]},rough=m->rough,metal=m->metal;if(m->map){f x[3];samp(m->map,m->mw,m->mh,uv[0],uv[1],x);for(int k=0;k<3;k++)col[k]=lin(x[k]);} if(m->orm){f x[3];samp(m->orm,m->ow,m->oh,uv[0],uv[1],x);a*=x[0];rough=x[1];metal=x[2];}
    if(m->nm){f x[3];samp(m->nm,m->nw,m->nh,uv[0],uv[1],x);for(int k=0;k<3;k++)x[k]=x[k]*2-1;x[0]*=m->nstr;x[1]*=m->nstr;f d=dot3(tn,n);f tt[3]={tn[0]-d*n[0],tn[1]-d*n[1],tn[2]-d*n[2]};nrm(tt);f b[3]={(n[1]*tt[2]-n[2]*tt[1])*tn[3],(n[2]*tt[0]-n[0]*tt[2])*tn[3],(n[0]*tt[1]-n[1]*tt[0])*tn[3]};f nn[3];for(int k=0;k<3;k++)nn[k]=tt[k]*x[0]+b[k]*x[1]+n[k]*x[2];nrm(nn);memcpy(n,nn,12);}
    f V[3]={eye[0]-p[0],eye[1]-p[1],eye[2]-p[2]};nrm(V);f nv_=MAX(dot3(n,V),1e-3f); rough=cl(rough,.05f,1);
    f sh=1;if(nsh){sh=0;f nlg=MAX(dot3(ng,Ls),0);for(int s=0;s<nsh;s++){f*B=sb+9*s;f qx[3]={p[0]-c[0],p[1]-c[1],p[2]-c[2]};f x=dot3(qx,B)*ss+SR*.5f-.5f,y=dot3(qx,B+3)*ss+SR*.5f-.5f,z=-dot3(qx,B+6);int xi=(int)floorf(x),yi=(int)floorf(y);f fx=x-xi,fy=y-yi,g=0;f bi=(1.2f/ss)*(1+1.6f*sqrtf(1-nlg*nlg)/MAX(nlg,.12f));for(int k=0;k<4;k++){int xx=cl(xi+(k&1),0,SR-1),yy=cl(yi+(k>>1),0,SR-1);if(z-sm[(size_t)SR*SR*s+yy*SR+xx]<bi)g+=((k&1)?fx:1-fx)*((k>>1)?fy:1-fy);}sh+=g;}sh/=nsh;}
    f f0=.04f,dif[3]={0,0,0},spe[3]={0,0,0},ct[3]={0,0,0};
    for(int l=0;l<nl;l++){const f*L=Ls+6*l;f s=l?1:sh;f d=dot3(n,L);const f ws[3]={.34f*m->sss,.13f*m->sss,.07f*m->sss};f g=ggx(n,V,L,rough,f0)*s*3.14159f; for(int k=0;k<3;k++){f wr=ws[k];f dd=MAX((d+wr)/((1+wr)*(1+wr)),0);dif[k]+=L[3+k]*dd*s;spe[k]+=L[3+k]*g;} if(m->coat>0){f gc=ggx(ng,V,L,MAX(m->coatr,.06f),f0)*s*3.14159f;for(int k=0;k<3;k++)ct[k]+=L[3+k]*gc*m->coat;}}
    f e[3];env(n,1,e);f R[3];f d=2*dot3(n,V);for(int k=0;k<3;k++)R[k]=d*n[k]-V[k];f er[3];env(R,rough,er);f fr=f0+(MAX(1-rough,f0)-f0)*powf(1-nv_,5);f so=cl(powf(nv_+a,exp2f(-16*rough-1))-1+a,0,1);
    for(int k=0;k<3;k++){dif[k]+=e[k]*a*amb;spe[k]+=er[k]*fr*so*amb;} if(m->coat>0){f rg=2*dot3(ng,V);for(int k=0;k<3;k++)R[k]=rg*ng[k]-V[k];env(R,m->coatr,er);f fc=f0+(1-f0)*powf(1-MAX(dot3(ng,V),0),5);for(int k=0;k<3;k++)ct[k]+=er[k]*fc*m->coat*MAX(a,.3f)*amb;}
    for(int k=0;k<3;k++){f shn=m->sheen*powf(1-nv_,3)*(.5f*dif[k]);o[k]=col[k]*(1-metal)*dif[k]+spe[k]*(metal>0?(1-metal+metal*col[k]*20):1)+ct[k]+shn*col[k];}}
  free(S);free(w1);free(zb);free(ba);free(id);free(sm);free(sb);free(Q);}
// ---- grid relaxation on the chart: every free vertex moves to the weighted mean of its neighbours, measured in 3D and projected on the surface
typedef double g;
static inline void look(const f*D,int NS,int NT,g t,g s,g*o){g r=s*(NS-1),c=(t+M_PI)/(2*M_PI)*(NT-1);r=r<0?0:r>NS-1.000001?NS-1.000001:r;c=c<0?0:c>NT-1.000001?NT-1.000001:c;int i=(int)r,j=(int)c;g a=r-i,b=c-j;const f*p=D+3*((size_t)i*NT+j),*q=p+3*NT;for(int k=0;k<3;k++)o[k]=(p[k]*(1-b)+p[k+3]*b)*(1-a)+(q[k]*(1-b)+q[k+3]*b)*a;}
void relax(const f*D,int NS,int NT,g*t,g*s,const u8*fix,const g*wh,const g*wv,int NR,int NC,int iters,int U,int CA,int CB,int MU,int CM,int J,g sj,g k){
  g*P=malloc(sizeof(g)*3*NR*NC),*nt=malloc(sizeof(g)*NR*NC),*ns=malloc(sizeof(g)*NR*NC);
  for(int it=0;it<iters;it++){for(int i=0;i<NR*NC;i++)look(D,NS,NT,t[i],s[i],P+3*i);
    for(int r=0;r<NR;r++)for(int c=0;c<NC;c++){int i=r*NC+c;nt[i]=t[i];ns[i]=s[i];if(fix[i]||r==0||r==NR-1)continue;g V[3]={0,0,0},w=0;
      #define AD(q,ww,mx) {const g*p=P+3*(q);g W=(ww);V[0]+=W*(mx)*p[0];V[1]+=W*p[1];V[2]+=W*p[2];w+=W;}
      if(c>0)AD(i-1,wh[i-1],1) else AD(i+1,wh[i],-1) if(c<NC-1)AD(i+1,wh[i],1) else AD(i-1,wh[i-1],-1) AD(i-NC,wv[i-NC],1) AD(i+NC,wv[i],1)
      for(int q=0;q<3;q++)V[q]=V[q]/w-P[3*i+q]; g a0[3],a1[3],b0[3],b1[3];look(D,NS,NT,t[i]-.012,s[i],a0);look(D,NS,NT,t[i]+.012,s[i],a1);g s0=s[i]-.004,s1=s[i]+.004;look(D,NS,NT,t[i],s0,b0);look(D,NS,NT,t[i],s1,b1);g a=1e-3,b=0,cc=1e-3,u=0,v=0;
      for(int q=0;q<3;q++){g x=(a1[q]-a0[q])/.024,y=(b1[q]-b0[q])/.008;a+=x*x;b+=x*y;cc+=y*y;u+=x*V[q];v+=y*V[q];}g de=a*cc-b*b+1e-6,dt=k*(cc*u-b*v)/de,ds=k*(a*v-b*u)/de;dt=dt<-.05?-.05:dt>.05?.05:dt;ds=ds<-.012?-.012:ds>.012?.012:ds;nt[i]+=dt;ns[i]+=ds;}
    memcpy(t,nt,sizeof(g)*NR*NC);memcpy(s,ns,sizeof(g)*NR*NC);
    for(int r=0;r<NR;r++){t[r*NC]=0;t[r*NC+NC-1]=M_PI;}
    for(int c=0;c<NC;c++){int a=U*NC+c,b=a+NC;if((c<CA||c>CB)){t[a]=t[b]=(t[a]+t[b])/2;s[a]=s[b]=(s[a]+s[b])/2;}a=MU*NC+c;b=a+NC;if(c>CM){t[a]=t[b]=(t[a]+t[b])/2;s[a]=s[b]=(s[a]+s[b])/2;}a=J*NC+c;s[a]=s[a]<sj-.02?sj-.02:s[a]>sj+.02?sj+.02:s[a];}}
  free(P);free(nt);free(ns);}
// nearest sample of a curve for many points
void ncurve(const f*q,int n,const f*c,int m,f*d,int*idx){for(int i=0;i<n;i++){f x=q[2*i],z=q[2*i+1],b=1e30f;int j=0;f t[512];for(int k=0;k<m;k++){f a=c[k]-x,e=c[m+k]-z;t[k]=a*a+e*e;}for(int k=0;k<m;k++)if(t[k]<b){b=t[k];j=k;}d[i]=sqrtf(b);idx[i]=j;}}
