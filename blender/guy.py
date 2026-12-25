"""The finished doll: imports face, hair, legs and torso, fits them together, throws away what can never be seen, joins what shares a material,
binds everything to rig.py's skeleton and writes assets/guy.glb (one skin, morph targets).   bin/heavy python3 src/guy.py
All corrections work on plain arrays (fix), so they can be tried without Blender; the parts' own scripts are never touched."""
import sys, os, json, struct, time, math, numpy as np
ROOT='/home/claude/div'
for p in ('/lib','/src'):
    if ROOT+p not in sys.path: sys.path.insert(0,ROOT+p)
OUT=ROOT+'/assets/guy.glb'
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))
unit=lambda v:v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-12)

# ------------------------------------------------------------------------------------------------ Blender mesh <-> arrays
def grab(o):
    """V verts, L vertex of every corner, ls/lt/mi per polygon, UV and N per corner, W weights [n, groups], keys {name: offsets}, Col"""
    me=o.data; n,nl,q=len(me.vertices),len(me.loops),len(me.polygons)
    def get(c,a,k,t=np.float32): x=np.empty(k,t); c.foreach_get(a,x); return x
    d=dict(name=o.name,mats=[m.name for m in me.materials],V=get(me.vertices,'co',n*3).reshape(-1,3),L=get(me.loops,'vertex_index',nl,np.int32),ls=get(me.polygons,'loop_start',q,np.int32),lt=get(me.polygons,'loop_total',q,np.int32),mi=get(me.polygons,'material_index',q,np.int32),UV=get(me.uv_layers[0].data,'uv',nl*2).reshape(-1,2),N=get(me.corner_normals,'vector',nl*3).reshape(-1,3),custom=me.has_custom_normals,groups=[g.name for g in o.vertex_groups],keys={})
    W=np.zeros((n,len(d['groups'])),np.float32)
    for v in me.vertices:
        for g in v.groups: W[v.index,g.group]=g.weight
    d['W']=W
    if me.shape_keys:
        for k in me.shape_keys.key_blocks[1:]: d['keys'][k.name]=get(k.data,'co',n*3).reshape(-1,3)-d['V']
    if 'Col' in me.color_attributes: d['Col']=get(me.color_attributes['Col'].data,'color',n*4).reshape(-1,4)
    return d
def make(d,mats):
    import bpy, bmesh
    from bl import link
    me=bpy.data.meshes.new(d['name']); n,nl,q=len(d['V']),len(d['L']),len(d['lt']); me.vertices.add(n); me.vertices.foreach_set('co',d['V'].astype(np.float32).ravel()); me.loops.add(nl); me.loops.foreach_set('vertex_index',d['L'].astype(np.int32)); me.polygons.add(q); me.polygons.foreach_set('loop_start',d['ls'].astype(np.int32)); me.update(calc_edges=True)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv',d['UV'].astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth',np.ones(q,bool))
    for m in d['mats']: me.materials.append(mats[m])
    me.polygons.foreach_set('material_index',d['mi'].astype(np.int32))
    if 'Col' in d: c=me.color_attributes.new('Col','FLOAT_COLOR','POINT'); c.data.foreach_set('color',d['Col'].astype(np.float32).ravel()); me.color_attributes.active_color=c
    if d['custom']: me.normals_split_custom_set(unit(d['N']).astype(np.float32).tolist())
    o=link(bpy.data.objects.new(d['name'],me)); use=np.where((d['W']>0).any(0))[0]
    for i in use: o.vertex_groups.new(name=d['groups'][i])
    bm=bmesh.new(); bm.from_mesh(me); y=bm.verts.layers.deform.verify(); W=d['W'][:,use]
    for v,w in zip(bm.verts,W):
        a=v[y]
        for k in np.nonzero(w)[0]: a[int(k)]=float(w[k])
    bm.to_mesh(me); bm.free()
    if d['keys']:
        o.shape_key_add(name='Basis',from_mix=False)
        for k,x in d['keys'].items(): s=o.shape_key_add(name=k,from_mix=False); s.value=0.; s.data.foreach_set('co',(d['V']+x).astype(np.float32).ravel())
    return o
def tinted(m):                                          # colour texture x vertex colour
    nt=m.node_tree; b=nt.nodes['Principled BSDF']; t=b.inputs['Base Color'].links[0].from_socket; x=nt.nodes.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1.; v=nt.nodes.new('ShaderNodeVertexColor'); v.layer_name='Col'; nt.links.new(t,x.inputs[6]); nt.links.new(v.outputs['Color'],x.inputs[7]); nt.links.new(x.outputs[2],b.inputs['Base Color'])
def tris(d):                                            # corner indices of all triangles (fans), and the polygon each one belongs to
    a,p=[],[]
    for n in np.unique(d['lt']):
        i=np.where(d['lt']==n)[0]; s=d['ls'][i]
        for k in range(1,n-1): a.append(np.stack([s,s+k,s+k+1],1)); p.append(i)
    return np.concatenate(a),np.concatenate(p)
def drop(d,bad):                                        # remove polygons and the vertices nobody uses any more
    keep=~bad; c=np.repeat(keep,d['lt']); L=d['L'][c]; use=np.unique(L); mp=np.full(len(d['V']),-1); mp[use]=np.arange(len(use)); lt=d['lt'][keep]
    o={**d,'V':d['V'][use],'L':mp[L],'lt':lt,'ls':np.r_[0,np.cumsum(lt)[:-1]],'mi':d['mi'][keep],'UV':d['UV'][c],'N':d['N'][c],'W':d['W'][use],'keys':{k:x[use] for k,x in d['keys'].items()}}
    if 'Col' in d: o['Col']=d['Col'][use]
    return o
def merge(name,ds,mats=None):                           # one mesh out of several; missing shape keys stay still
    G=[g for g in dict.fromkeys(g for d in ds for g in d['groups'])]; K=list(dict.fromkeys(k for d in ds for k in d['keys'])); M=mats or list(dict.fromkeys(m for d in ds for m in d['mats'])); n=np.cumsum([0]+[len(d['V']) for d in ds]); l=np.cumsum([0]+[len(d['L']) for d in ds]); W=np.zeros((n[-1],len(G)),np.float32)
    for i,d in enumerate(ds):
        for j,g in enumerate(d['groups']): W[n[i]:n[i+1],G.index(g)]=d['W'][:,j]
    cat=lambda f:np.concatenate([f(i,d) for i,d in enumerate(ds)]); o=dict(name=name,mats=M,groups=G,W=W,V=cat(lambda i,d:d['V']),L=cat(lambda i,d:d['L']+n[i]),ls=cat(lambda i,d:d['ls']+l[i]),lt=cat(lambda i,d:d['lt']),mi=cat(lambda i,d:np.array([M.index(m) if m in M else 0 for m in d['mats']])[d['mi']]),UV=cat(lambda i,d:d['UV']),N=cat(lambda i,d:d['N']),custom=any(d['custom'] for d in ds),keys={k:cat(lambda i,d:d['keys'].get(k,np.zeros_like(d['V']))) for k in K})
    if any('Col' in d for d in ds): o['Col']=cat(lambda i,d:d.get('Col',np.ones((len(d['V']),4),np.float32)))
    return o
def pieces(d):                                          # connected component of every vertex
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    nx=np.arange(len(d['L']))+1; e=d['ls']+d['lt']-1; nx[e]=d['ls']; return connected_components(coo_matrix((np.ones(len(nx)),(d['L'],d['L'][nx])),(len(d['V']),)*2),directed=False)[1]
def pmin(d,x): return np.minimum.reduceat(x[d['L']],d['ls'])      # smallest / largest value of a vertex quantity on each polygon
def pmax(d,x): return np.maximum.reduceat(x[d['L']],d['ls'])

# ------------------------------------------------------------------------------------------------ what can be seen
def lib():
    import ctypes,subprocess; so,src=ROOT+'/out/rig_lib.so',ROOT+'/src/rig_lib.c'
    if not os.path.exists(so) or os.path.getmtime(so)<os.path.getmtime(src): subprocess.check_call(['gcc','-O3','-march=native','-ffast-math','-shared','-fPIC',src,'-o',so,'-lm'])
    return ctypes.CDLL(so)
def cull(ds,margin,double=(),views=14,size=600,poses=None):
    """removes triangles that no camera sees in a spread of film poses and that are farther than margin[name] cm from anything seen"""
    import ctypes as C; from scipy.spatial import cKDTree
    Z=np.load(ROOT+'/src/rig_poses.npz'); bn=[str(b) for b in Z['bones']]; kn=[str(k) for k in Z['keys']]; T=[]; n=0; own=[]; tp=[]
    for i,d in enumerate(ds): t,p=tris(d); T.append(d['L'][t]+n); own.append(np.full(len(t),i)); tp.append(p); n+=len(d['V'])
    T=np.ascontiguousarray(np.concatenate(T),np.int32); own=np.concatenate(own); dbl=np.isin(own,[i for i,d in enumerate(ds) if d['name'] in double]).astype(np.uint8); cnt=np.zeros(len(T),np.int32); L=lib(); fp=lambda a,t=C.c_float:a.ctypes.data_as(C.POINTER(t))
    J=[np.argsort(-d['W'],1)[:,:4] for d in ds]; k=np.arange(views)+.5; ph=np.arccos(1-2*k/views); th=np.pi*(1+5**.5)*k; D=np.stack([np.cos(th)*np.sin(ph),np.sin(th)*np.sin(ph),np.cos(ph)],1)
    for q in range(len(Z['S']) if poses is None else poses):
        P=[]; a=.7*q; R=np.array([[math.cos(a),-math.sin(a),0],[math.sin(a),math.cos(a),0],[0,0,1]])
        for d,j in zip(ds,J):
            V=d['V']+sum((min(1,1.3*Z['E'][q][kn.index(k_)])*x for k_,x in d['keys'].items() if k_ in kn),0); S=np.stack([Z['S'][q][bn.index(g)] for g in d['groups']]); w=np.take_along_axis(d['W'],j,1); A=np.einsum('nk,nkij->nij',w/w.sum(1,keepdims=True),S[j]); P.append(np.einsum('nij,nj->ni',A[:,:,:3],V)+A[:,:,3])
        P=np.ascontiguousarray(np.concatenate(P),np.float32); c=(P.min(0)+P.max(0))/2; s=size/2/np.linalg.norm(P-c,axis=1).max(); cam=[]
        for v in D@R.T: x=unit(np.cross([0,0,1.],v)); y=np.cross(v,x); cam+=[np.r_[x*s,size/2-s*x@c],np.r_[-y*s,size/2+s*y@c],np.r_[-v,0]]
        cam=np.ascontiguousarray(np.array(cam),np.float32); L.seen(fp(P),len(P),fp(T,C.c_int),fp(dbl,C.c_ubyte),len(T),fp(cam),len(D),size,size,fp(cnt,C.c_int))
    out=[]; 
    for i,d in enumerate(ds):
        t=T[own==i]-sum(len(e['V']) for e in ds[:i]); s=cnt[own==i]>0; cen=d['V'][t].mean(1); m=margin.get(d['name'],margin.get('*',.15))
        far=np.zeros(len(t),bool) if m is None or s.all() else np.where(s,0,cKDTree(cen[s]).query(cen,distance_upper_bound=m)[0])>=m; keep=np.zeros(len(d['lt']),bool); np.logical_or.at(keep,tp[i],~far)
        for _ in range(2): u=np.zeros(len(d['V']),bool); u[d['L'][np.repeat(keep,d['lt'])]]=True; keep|=pmin(d,u)      # no pinholes: what is surrounded by kept faces stays
        out.append(drop(d,~keep)); print(f"   {d['name']:12s} {len(t):6d} triangles, seen {s.mean()*100:5.1f}%, kept {int((d['lt'][keep]-2).sum()):6d}")
    return out

# ------------------------------------------------------------------------------------------------ corrections
LID=-.08                                                # how far the lids hang in the neutral face, as a share of a blink (negative: opened wider, so that the eyes read at film size)
def turned(e,x,ax,deg,name):                            # eyeball key: turn by deg about its own centre (about x: + looks down)
    c=np.array([x,-2.15,29.43]); a=math.radians(deg); s,k=math.sin(a),math.cos(a); R=np.array([[1,0,0],[0,k,-s],[0,s,k]]) if ax=='x' else np.array([[k,-s,0],[s,k,0],[0,0,1]]); e['keys'][name]=((e['V']-c)@R.T-(e['V']-c)).astype(np.float32)
IRIS=.87                                                # size of the picture on the eyeball: iris 1/IRIS larger
def eye(e,x):
    """larger and darker iris, and one small catch light: a white dot on the cornea, on the side of the key light, that stays where it is when the eye turns"""
    e=dict(e); c=np.array([x,-2.15,29.43]); d=e['V']-c; y=e['V'][:,1]; e['keys']=dict(e['keys']); turned(e,x,'x',13,'look_down'); turned(e,x,'x',-18,'look_up'); e['UV']=.5+(e['UV']-.5)*IRIS; a=np.degrees(np.arccos(np.clip(-d[:,1]/np.linalg.norm(d,axis=1),-1,1))); e['Col']=np.c_[np.repeat((1-.45*(1-sm(31.8,35.5,a)))[:,None],3,1),np.ones(len(d))].astype(np.float32)
    e=drop(e,pmin(e,y)>(y.min()+y.max())/2+.22); g=unit(np.array([.215,-1.,.135])); u=unit(np.cross([0,0,1.],g)); v=np.cross(g,u); t=np.arange(14)*2*np.pi/14; V=c+.843*unit(np.r_[[g],g+.076*(np.cos(t)[:,None]*u+np.sin(t)[:,None]*v)]); i=np.arange(14); L=np.stack([0*i,1+i,1+(i+1)%14],1)
    if np.cross(V[L[0,1]]-V[0],V[L[0,2]]-V[0])@g<0: L=L[:,::-1]
    n=len(V); dot=dict(name='glint',mats=e['mats'],V=V.astype(np.float32),L=L.ravel(),ls=np.arange(14)*3,lt=np.full(14,3),mi=np.zeros(14,int),UV=np.full((42,2),(.5,.76),np.float32),N=np.repeat(g[None],42,0),custom=False,groups=['head'],W=np.ones((n,1),np.float32),keys={},Col=np.c_[np.full((n,3),3.2),np.ones(n)].astype(np.float32)); return merge(e['name'],[e,dot])
def mouth(f):                                           # teeth and tongue get their own, duller version of the face material; the upper teeth sit a little higher and deeper
    c=pieces(f); f=dict(f); f['V']=f['V'].copy(); f['mi']=f['mi'].copy(); f['mats']=['mat_guy_face','mat_guy_mouth']; own=c[f['L'][f['ls']]]
    u=np.add.reduceat(f['UV'],f['ls'],0)/np.asarray(f['lt'])[:,None]*2048; f['mi'][(u[:,0]>619)&(u[:,0]<1011)&(2048-u[:,1]>1765)]=1      # the pouch behind the lips too: no light reaches it, so it glows a little, like light through skin
    for k in np.unique(c):
        q=c==k; a,b=f['V'][q].min(0),f['V'][q].max(0)
        if q.sum()>60 and max(-a[0],b[0])<1.5 and 25.3<a[2] and b[2]<26.9 and b[1]<-1.3: f['mi'][own==k]=1; f['V'][q]+=np.float32([0,.05,.05]) if b[2]>26.5 else np.float32([0,.03,-.02])
    return f
def calm(h):
    """hair: the chains of the engine may curl by 45 degrees per link; the hair follows them a little less, so that tips swing instead of rolling up. The palest strands are toned down (rim and kick light make them glitter)."""
    G=h['groups']; W=h['W'].astype(float).copy(); hd=G.index('head')
    for c in ('hfl','hfr','hsl','hsr','hbl','hbr','hbc'):
        a,b,d=[G.index(f'{c}_{i}') for i in (1,2,3)]
        for i,o,k in ((d,b,.40),(b,a,.22),(a,hd,.10)): m=W[:,i]*k; W[:,i]-=m; W[:,o]+=m
    C=h['Col'].copy(); l=C[:,:3]@[.3,.6,.1]; C[:,:3]*=(np.where(l>.15,.15+(l-.15)*.34,l)/np.maximum(l,1e-6))[:,None]; h={**h,'W':W.astype(np.float32),'Col':C.astype(np.float32)}
    T,_=tris(h); p=h['V'][h['L'][T]]; e=np.stack([np.linalg.norm(p[:,i]-p[:,(i+1)%3],axis=1) for i in range(3)],1); thin=np.linalg.norm(np.cross(p[:,1]-p[:,0],p[:,2]-p[:,0]),axis=1)/np.maximum(e.max(1),1e-9)<.075      # height of the triangle
    a,b=drop(h,(h['mi']==1)|thin),drop(h,~((h['mi']==1)|thin)); b=dict(b); was=np.zeros(len(b['V']),bool); was[b['L'][np.repeat(b['mi']==1,b['lt'])]]=True; b['Col']=b['Col'].copy(); b['Col'][was,:3]*=np.float32([.62,.56,.52]); b['mi']=np.ones_like(b['mi']); return merge(h['name'],[a,b],h['mats'])
def fix(raw):
    P={d['name']:dict(d) for d in raw}
    # jeans: belt loops and button are hidden by the hem and would only poke through it; the waistband steps back behind it
    j=P['guy_jeans']; c=pieces(j); big=np.bincount(c).argmax(); j=drop(j,c[j['L'][j['ls']]]!=big); z=j['V'][:,2]; k=.075*sm(11.75,12.25,z); j['V']=j['V'].copy(); j['V'][:,:2]*=(1-k)[:,None]; P['guy_jeans']=j
    # eyes: only the front of the balls; one object
    eyes=[eye(P['eye_'+k],x) for k,x in (('L',1.615),('R',-1.615))]
    eyes=merge('guy_eyes',eyes)
    # face: neutral lids, a full blink stays a full blink
    f=mouth(P['guy_face']); b=f['keys']; f['V']=f['V']+LID*(b['blink_L']+b['blink_R']); f['keys']={k:x*(1-LID) if k[:5]=='blink' else x for k,x in b.items()}; lids=b['blink_L']+b['blink_R']; f['keys']['look_down'],f['keys']['look_up']=.24*lids,-.14*lids      # the lids follow the eyes
    fur=merge('guy_fur',[P['brows'],P['moustache'],P['beard']])
    # the loose fibres of polo and shirt (fuzz_*) are left out: they are thinner than half a pixel in every shot and only sparkle
    polo={**P['polo'],'name':'guy_polo'}; tee={**P['shirt'],'name':'guy_shirt'}
    hands=merge('guy_hands',[P['hand_L'],P['hand_R']]); zp={**P['polo_zip'],'name':'guy_zip'}; hair=calm({**P['hair'],'name':'guy_hair'}); shoes=P['guy_shoes']
    ds=cull([f,eyes,fur,hair,polo,zp,tee,hands,P['guy_jeans'],shoes],{'*':.12,'guy_hair':.22,'guy_fur':.10,'guy_zip':None,'guy_eyes':None})
    for d in ds:                                        # four bones per vertex at most
        W=d['W']; k=np.sort(W,1)[:,-4][:,None] if W.shape[1]>4 else 0; W=np.where((W<k)|(W<.004),0,W); d['W']=W/W.sum(1,keepdims=True)
    return ds

# ------------------------------------------------------------------------------------------------ materials: small factors on top of the delivered textures, written into the GLB
_spec=lambda f,**k:{'KHR_materials_specular':{'specularFactor':f,**k}}
TUNE=dict(                                              # cloth: less grey veil, so that stripes and dark denim read as in the picture. Hair: a soft band of light, no sparks from strands thinner than a pixel
    mat_polo=dict(color=(1.06,1.08,1.12),ao=.65,ext={**_spec(.35),'KHR_materials_sheen':{'sheenColorFactor':[.030,.033,.045]}}), mat_shirt=dict(ext=_spec(.5)), mat_jeans=dict(color=(.74,.80,.90),ao=.45,glow=(.0036,.0042,.0045),ext=_spec(.42))      # a breath of bounce light, or the shadow under a bent knee reads as a hole
   ,
    mat_hair=dict(rough=1.35,normal=.5,ext={**_spec(.22),'KHR_materials_anisotropy':{'anisotropyStrength':.5}}), mat_hair_under=dict(rough=1.5,normal=.4,ext={**_spec(0.),'KHR_materials_anisotropy':{'anisotropyStrength':0.}}), mat_fur=dict(rough=1.35,normal=.4,ext={**_spec(.18),'KHR_materials_anisotropy':{'anisotropyStrength':.3}}),
    mat_guy_eye=dict(color=(.70,.70,.70),ext={**_spec(.07),'KHR_materials_clearcoat':{'clearcoatFactor':.025,'clearcoatRoughnessFactor':.03}}), mat_guy_mouth=dict(color=(.92,.85,.76),rough=1.6,glow=(.030,.0072,.0062),ext=_spec(.25)))
def tune(path,rules):
    b=open(path,'rb').read(); n=struct.unpack_from('<I',b,12)[0]; j=json.loads(b[20:20+n]); rest=b[20+n:]
    for m in j['materials']:
        r=rules.get(m['name'],{}); p=m.setdefault('pbrMetallicRoughness',{}); e=m.setdefault('extensions',{})
        if 'color' in r: p['baseColorFactor']=[*r['color'],1.]
        if 'rough' in r: p['roughnessFactor']=r['rough']
        if 'glow' in r: m['emissiveFactor']=list(r['glow'])
        if 'ao' in r and 'occlusionTexture' in m: m['occlusionTexture']['strength']=r['ao']
        if 'normal' in r and 'normalTexture' in m: m['normalTexture']['scale']=r['normal']
        for k,v in r.get('ext',{}).items(): e.setdefault(k,{}).update(v); j['extensionsUsed']=sorted(set(j.get('extensionsUsed',[]))|{k})
        if not e: del m['extensions']
    s=json.dumps(j,separators=(',',':')).encode(); s+=b' '*(-len(s)%4); open(path,'wb').write(struct.pack('<4sII',b'glTF',2,20+len(s)+len(rest))+struct.pack('<I4s',len(s),b'JSON')+s+rest)

if __name__=='__main__':
    t0=time.time(); import importlib; from bl import *; import rig
    reset(); raw=[]
    for n in ('guy_face','guy_hair','guy_legs','guy_torso'): t=time.time(); raw+=[grab(o) for o in importlib.import_module(n).build()]; print(n,round(time.time()-t,1),'s',flush=True)
    if 'raw' in sys.argv: import pickle; pickle.dump(raw,open(ROOT+'/out/rig_raw.pkl','wb'))
    mats={m.name:m for m in bpy.data.materials}; mats['mat_guy_mouth']=mats['mat_guy_face'].copy(); mats['mat_guy_mouth'].name='mat_guy_mouth'; tinted(mats['mat_guy_eye'])
    for o in list(bpy.data.objects): bpy.data.objects.remove(o,do_unlink=True)
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)
    t=time.time(); ds=fix(raw); print('fitting',round(time.time()-t,1),'s',flush=True); A=rig.build(); obs=[make(d,mats) for d in ds]; [rig.bind(o,A) for o in obs]
    export(OUT,[A]+obs,anim=False,morph=True); tune(OUT,TUNE); print('triangles',sum(int((d['lt']-2).sum()) for d in ds),'vertices',sum(len(d['V']) for d in ds),'draw calls',sum(len(np.unique(d['mi'])) for d in ds),'| total',round(time.time()-t0,1),'s')
