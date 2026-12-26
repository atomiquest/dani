// WebAssembly software path. Compile with Zig 0.13 or clang for wasm32-freestanding:
// zig cc -target wasm32-freestanding -O3 -flto -ffast-math -fno-stack-protector -nostdlib -Wl,--no-entry -Wl,--export-memory -Wl,--export=__heap_base -Wl,--strip-all -o docs/live/raster.wasm tools/raster.c
typedef unsigned int U;
typedef unsigned char B;
typedef struct {float x,y,z;} V;
typedef struct {V pos,norm,color;float u,v;} Vertex;
typedef struct {V p,n;} Delta;
typedef struct {float joints[4],w[4];} Skin;
typedef struct {float x,y,z,w,u,v,r,g,b,s,f,sx,sy,q;U reject;} Out;
typedef struct {float a[16];} Mat;
static int W,H,TW,TH;static float *depth;static U *rgba;static B *tex;
static V camera;static const float *vp;static int side,wrapU,wrapV,flip;
#define API(x) __attribute__((export_name(#x)))
static inline float lo(float a,float b){return a<b?a:b;}
static inline float hi(float a,float b){return a>b?a:b;}
static inline float pos(float a){return hi(0,a);}
static inline float sq(float x){return x*x;}
static inline float pow4(float x){return sq(sq(x));}
static inline float root(float x){return __builtin_sqrtf(x);}
static inline V plus(V a,V b,float s){return(V){a.x+b.x*s,a.y+b.y*s,a.z+b.z*s};}
static inline V unit(V x){float q=1/root(x.x*x.x+x.y*x.y+x.z*x.z+1e-22f);return(V){x.x*q,x.y*q,x.z*q};}
static inline float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static inline V mul(const float *m,V p,float w){
 return(V){m[0]*p.x+m[4]*p.y+m[8]*p.z+m[12]*w,m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13]*w,m[2]*p.x+m[6]*p.y+m[10]*p.z+m[14]*w};
}
static Mat compose(Mat x,Mat y){
 Mat z;
 for(int k=0;k<16;k+=4)for(int j=0;j<4;j++)z.a[k+j]=x.a[j]*y.a[k]+x.a[j+4]*y.a[k+1]+x.a[j+8]*y.a[k+2]+x.a[j+12]*y.a[k+3];
 return z;
}
API(begin) void begin(int w,int h,U *pixels,float *z,const float *m,U color){
 W=w;H=h;rgba=pixels;depth=z;vp=m;camera=(V){m[16],m[17],m[18]};
 for(int i=0;i<w*h;i++){pixels[i]=color;z[i]=0;}
}
API(linearDepth) void linearDepth(float *result){for(int i=0;i<W*H;i++)result[i]=1/depth[i];}
static inline U channel(float x){return (U)lo(x,255.f);}
static inline float uv(float a,int wrap){return wrap?a-__builtin_floorf(a):hi(0,lo(a,1));}
// Bilinear sampling in the display space of the diffuse texture.
static inline V sample(float u,float v){
 float x=uv(u,wrapU)*(TW-1),y=uv(flip?1-v:v,wrapV)*(TH-1);
 int ix=(int)x,iy=(int)y,n=ix+1<TW?4:0,t=iy+1<TH?TW*4:0;
 const B *p=tex+4*(ix+iy*TW);
 x-=ix;y-=iy;
 float a=(1-x)*(1-y),b=x*(1-y),c=(1-x)*y,d=x*y;
 #define PIX(i) (p[i]*a+p[i+n]*b+p[i+t]*c+p[i+t+n]*d)
 return (V){PIX(0),PIX(1),PIX(2)};
 #undef PIX
}
static inline void project(Out *p){
 float q=p->q=1/p->w;
 p->sx=(1+p->x*q)*(.5f*W);p->sy=(1-p->y*q)*(.5f*H);
}
static void triangle(const Out *a,const Out *b,const Out *c){
 float x=a->sx,y=a->sy,bx=b->sx-x,by=b->sy-y,cx=c->sx-x,cy=c->sy-y;
 float area=bx*cy-cx*by;
 if((side==0&&area>=0)||(side==1&&area<=0)||__builtin_fabsf(area)<1e-6f)return;
 int l=(int)hi(0,lo(x,lo(b->sx,c->sx))+.5f),r=(int)lo(W,hi(x,hi(b->sx,c->sx))+.5f);
 int t=(int)hi(0,lo(y,lo(b->sy,c->sy))+.5f),e=(int)lo(H,hi(y,hi(b->sy,c->sy))+.5f);
 if(r<=l||e<=t)return;
 float inv=1/area,db=cy*inv,dc=-by*inv,da=-db-dc;
 // Skinny triangles crossing the near plane can cover the entire screen
 // in projection. Start each scanline at its first possible covered pixel.
 int broad=r-l>24;float ib=1/db,ic=1/dc,ia=1/da;
 float maxQ=hi(a->q,hi(b->q,c->q));
 for(int j=t;j<e;j++){
   float yy=j+.5f-y,lb=(l+.5f-x)*db-yy*cx*inv,lc=(l+.5f-x)*dc+yy*bx*inv;
   int inside=0,first=l;
   if(broad){
     float shift=0;
     if(lb<0){if(db<=0)continue;shift=-lb*ib;}
     if(lc<0){if(dc<=0)continue;shift=hi(shift,-lc*ic);}
     if(lb+lc>1){if(da<=0)continue;shift=hi(shift,(lb+lc-1)*ia);}
     if(shift>r-l)continue;
     int skip=(int)shift;first+=skip;lb+=skip*db;lc+=skip*dc;
   }
   for(int i=first,p=j*W+first;i<r;i++,p++,lb+=db,lc+=dc){
     float la=1-lb-lc;
     if(la<-.00001f||lb<-.00001f||lc<-.00001f){if(inside)break;continue;}
     inside=1;
     if(depth[p]>=maxQ)continue;
     float A=la*a->q,B=lb*b->q,C=lc*c->q,Q=A+B+C;
     if(Q<=depth[p])continue;
     depth[p]=Q;
     float k=1/Q; A*=k;B*=k;C*=k;
     #define interp(d) (a->d*A+b->d*B+c->d*C)
     V color=tex?sample(interp(u),interp(v)):(V){255,255,255};
     float s=interp(s),f=interp(f);
     float red=color.x*interp(r)+s+f,green=color.y*interp(g)+.93f*s+.38f*f,blue=color.z*interp(b)+.82f*s+.22f*f;
     rgba[p]=0xff000000|channel(red)|(channel(green)<<8)|(channel(blue)<<16);
     #undef interp
   }
 }
}
static void nearClip(const Out *a,const Out *b,const Out *c){
 const Out *src[3]={a,b,c},*out[4];Out clipped[2];int n=0,k=0;
 for(int j=0;j<3;j++){
  const Out *p=src[j],*q=src[(j+1)%3];float z=p->z+p->w,v=q->z+q->w;
  if(z>=0)out[n++]=p;
  if((z>=0)!=(v>=0)){
   float t=z/(z-v);Out *r=clipped+k++;
   #define blend(x) r->x=p->x+t*(q->x-p->x)
   blend(x);blend(y);blend(z);blend(w);blend(r);blend(g);blend(b);blend(u);blend(v);blend(s);blend(f);
   #undef blend
   project(r);out[n++]=r;
  }
 }
 if(n>=3)triangle(out[0],out[1],out[2]);if(n==4)triangle(out[0],out[2],out[3]);
}
static Mat bones[256];
API(draw) void draw(const Vertex *vertices,int count,const U *ix,int ni,Out *out,const float *par,
  const Skin *skin,const Mat *joints,int nj,const Delta *morph,int nm,const float *weights,B *pixels,int tw,int th){
 tex=pixels;TW=tw;TH=th;side=(int)par[51];wrapU=(int)par[52];wrapV=(int)par[53];flip=(int)par[54];
 int unlit=(int)par[55];float metal=par[56],gloss=par[57],coat=par[58];
 V tint={par[48],par[49],par[50]};
 if(skin){const Mat *m=(const Mat*)par;Mat w=compose(m[0],m[2]);for(int i=0;i<nj;i++)bones[i]=compose(w,compose(joints[i],m[1]));}
 int active[64],na=0;for(int j=0;j<nm;j++)if(__builtin_fabsf(weights[j])>.0001f)active[na++]=j;
 for(int i=0;i<count;i++){
  const Vertex *a=vertices+i;V p=a->pos,n=a->norm;
  for(int j=0;j<na;j++){int k=active[j];const Delta *d=morph+k*count+i;p=plus(p,d->p,weights[k]);n=plus(n,d->n,weights[k]);}
  if(skin){
   V tp={0},tn={0};const Skin *s=skin+i;
   for(int j=0;j<4;j++)if(s->w[j]>0){
     const float *bone=bones[(int)s->joints[j]].a;
     tp=plus(tp,mul(bone,p,1),s->w[j]);tn=plus(tn,mul(bone,n,0),s->w[j]);
   }
   p=tp;n=tn;
  }else{p=mul(par,p,1);if(!unlit)n=mul(par,n,0);}
  Out *o=out+i;V h=mul(vp,p,1);float w=vp[3]*p.x+vp[7]*p.y+vp[11]*p.z+vp[15];
  o->x=h.x;o->y=h.y;o->z=h.z;o->w=w;
  o->reject=(h.x<-w)|((h.x>w)<<1)|((h.y<-w)<<2)|((h.y>w)<<3)|((h.z<-w)<<4)|((h.z>w)<<5);
  if(h.z>=-w)project(o);
  o->u=a->u;o->v=a->v;
  V col=a->color;
  float r=tint.x*col.x,g=tint.y*col.y,b=tint.z*col.z;
  if(unlit){o->r=r;o->g=g;o->b=b;o->s=o->f=0;continue;}
  n=unit(n);V view=unit(plus(camera,p,-1));
  float facing=dot(view,n),rim=pow4(1-lo(__builtin_fabsf(facing),1));
  const V key={-.41f,.75f,.52f},back={.52f,.54f,-.66f};
  float K=pos(dot(key,n)),F=pos(dot(back,n)),sky=.5f+.5f*n.y;
  float base=.51f+.18f*sky+.40f*K+.12f*pos(n.z),rear=.31f*F;
  o->r=r*(base+rear+.045f-.27f*metal);o->g=g*(base+.45f*rear-.27f*metal);o->b=b*(base*.98f+.2f*rear-.24f*metal);
  float reflection=2*facing*dot(key,n)-dot(key,view);
  float h4=pow4(.5f+.5f*reflection),spec=pow4(h4);
  float silver=metal*(6+18*sq(n.y)+45*pow4(pos(2*n.y*facing-view.y)));
  o->s=spec*(7+46*gloss+48*metal+20*coat)+silver;
  o->f=rim*(15+42*F+31*sky+18*metal)+pow4(F)*(22+25*metal);
 }
 for(int i=0;i+2<ni;i+=3){
  const Out *a=out+ix[i],*b=out+ix[i+1],*c=out+ix[i+2];
  if(a->reject&b->reject&c->reject)continue;
  if((a->reject|b->reject|c->reject)&16)nearClip(a,b,c);else triangle(a,b,c);
 }
}
