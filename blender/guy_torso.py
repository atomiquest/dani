"""The doll's upper body: striped polo with zip collar over an off-white long-sleeved shirt, and both hands (doll space, A-pose).
build() -> list of mesh objects with materials, UVs, vertex groups named like the bones (max 4, normalised) and hand shape keys (fist_, spread_, rock_ + L/R).
The shapes come from a cloth simulation and an implicit hand, made by the helper scripts next to this file:
  python3 src/torso_cloth.py polo ; python3 src/torso_cloth.py tee ; python3 src/torso_geo.py ; python3 src/torso_tex.py polo,shirt ; python3 src/torso_hand.py final
which leave src/torso_parts.npz, src/torso_hand.npz and assets/tex/torso_*.  `python3 src/guy_torso.py` writes assets/guy_torso.glb, `... poses` also out/torso_poses.glb."""
import sys; sys.path.insert(0,'/home/claude/div/lib'); sys.path.insert(0,'/home/claude/div/src')
from bl import *
SRC=ROOT+'/src/'; ATLAS=dict(polo=2048/118.,shirt=2048/155.,hand=1024/133.,zip=1.,fuzz_polo=2048/118.,fuzz_shirt=2048/155.)
SQ=math.sqrt(.5); SH=np.array([2.92,0,20.9]); WR=4.79+3.55; HAND_SCALE=1.07        # shoulder joint, wrist distance along the arm
def _step(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def _object(name,V,T,C,W,bones,m,atlas,N=None):
    me=bpy.data.meshes.new(name); me.vertices.add(len(V)); me.vertices.foreach_set('co',np.asarray(V,np.float32).ravel()); nt=len(T); me.loops.add(nt*3); me.loops.foreach_set('vertex_index',np.asarray(T,np.int32).ravel()); me.polygons.add(nt); me.polygons.foreach_set('loop_start',np.arange(0,nt*3,3,dtype=np.int32)); me.update(calc_edges=True); me.validate(clean_customdata=False)
    uv=me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv',(np.asarray(C,np.float32)/atlas).ravel()); me.polygons.foreach_set('use_smooth',np.ones(nt,bool)); o=link(bpy.data.objects.new(name,me)); o.data.materials.append(m)
    if N is not None: me.normals_split_custom_set(np.asarray(N,float)[np.asarray(T).ravel()].tolist())      # fibres are lit like the cloth they grow from
    for i,b in enumerate(bones):
        g=o.vertex_groups.new(name=str(b)); w=W[:,i]
        for q in np.unique(np.round(w[w>.003],3)): g.add(np.where(np.round(w,3)==q)[0].tolist(),float(q),'REPLACE')
    return o
def _sheen(m,tint,rough):                               # glTF export keeps the tint and ignores the weight: the strength is in the tint
    b=m.node_tree.nodes['Principled BSDF'].inputs; b['Sheen Tint'].default_value=(*tint,1); b['Sheen Roughness'].default_value=rough; return m
def _hand_frame(V,sx):                                  # hand space (x fingers, y thumb, z back of the hand) -> doll space
    d=np.array([sx*SQ,0,-SQ]); V=np.asarray(V,float)*HAND_SCALE; return SH*[sx,1,1]+d*WR+V[:,:1]*d+V[:,1:2]*np.array([0,-1.,0])+V[:,2:3]*np.array([sx*SQ,0,SQ])
def build():
    t='assets/tex/torso_'; tx=lambda k: dict(map=t+k+'_c.jpg',normal=t+k+'_n.png',orm=t+k+'_orm.png')
    M=dict(polo=_sheen(mat('mat_polo',(.4,.4,.45),.9,sheen=1.,**tx('polo')),(.050,.054,.070),.42),shirt=_sheen(mat('mat_shirt',(.75,.72,.66),.88,sheen=1.,**tx('shirt')),(.070,.067,.060),.45),fuzz_polo=mat('mat_fuzz_polo',(.4,.4,.45),.95,map=t+'polo_c.jpg'),fuzz_shirt=mat('mat_fuzz_shirt',(.75,.72,.66),.95,map=t+'shirt_c.jpg'),zip=mat('mat_zip',(.46,.45,.43),.34,metal=1.),hand=_sheen(mat('mat_hand',(.478,.243,.152),.5,sheen=1.,**tx('hand')),(.14,.070,.050),.40))
    Z=np.load(SRC+'torso_parts.npz'); nm=dict(polo='polo',collar='polo_collar',placket='polo_placket',zip='polo_zip',neckfloor='polo_inside',shirt='shirt',fuzzpolo='fuzz_polo',fuzzshirt='fuzz_shirt'); out=[]
    for k in map(str,Z['names']): mk=str(Z[k+'_M']); out.append(_object(nm[k],Z[k+'_V'],Z[k+'_T'],Z[k+'_C'],Z[k+'_W'],Z[k+'_B'],M[mk],ATLAS[mk],Z[k+'_N'] if k+'_N' in Z.files else None))
    cloth=[o for o in out if o.name in ('polo','polo_collar','polo_placket','polo_inside')]; rest=[o for o in out if o not in cloth]; out=[_merge_cloth(cloth)]+rest
    H=np.load(SRC+'torso_hand.npz'); T,C,act,x=H['T'],H['C'],H['act'],H['flat'][:,0]*HAND_SCALE; fo=(1-_step(-.55,.32,x))*(1-act); W=np.stack([fo,1-fo-act,act],1)
    for s,sx in (('L',1),('R',-1)):
        flip=slice(None,None,-1) if sx>0 else slice(None); o=_object('hand_'+s,_hand_frame(H['K_relaxed'],sx),T[:,flip],C[:,flip],W,['forearm_'+s,'hand_'+s,'fingers_'+s],M['hand'],ATLAS['hand']); o.shape_key_add(name='Basis',from_mix=False)
        for k in ('fist','spread','rock'): q=o.shape_key_add(name=f'{k}_{s}',from_mix=False); q.data.foreach_set('co',_hand_frame(H['K_'+k],sx).astype(np.float32).ravel()); q.value=0
        out.append(o)
    return out
def _merge_cloth(obs):                                  # polo + collar + placket + inside share one material: one object, no welding, so the edges stay crisp
    return join('polo',sorted(obs,key=lambda o: o.name!='polo'))
def pose(arm,rots):                                     # rots: bone -> 3x3 rotation in rest (world) axes about the bone's head
    import rig
    bpy.context.view_layer.update()
    for n in rig.B:
        pb=arm.pose.bones[n]; r=rots.get(n)
        if r is None: continue
        rest=pb.bone.matrix_local.to_3x3(); pb.rotation_mode='QUATERNION'; pb.rotation_quaternion=(rest.inverted()@Matrix(np.asarray(r).tolist())@rest).to_quaternion()
    bpy.context.view_layer.update()
def _R(ax,a): return np.array(Matrix.Rotation(math.radians(a),3,Vector(ax)))
def test_poses():                                       # arms down, straight up, forward, elbows bent + torso bend, twist -> name: (rotations, hand shape)
    both=lambda f: {k:v for s,x in (('L',1),('R',-1)) for k,v in f(s,x).items()}; el=lambda x,a: _R(np.cross((x*SQ,0,-SQ),(0,-1,0)),a)
    return dict(down=(both(lambda s,x:{'upperarm_'+s:_R((0,1,0),x*41)}),None),up=(both(lambda s,x:{'upperarm_'+s:_R((0,1,0),-x*133)}),'spread'),forward=(both(lambda s,x:{'upperarm_'+s:_R((0,0,1),-x*85)@_R((0,1,0),-x*40)}),None),
        haul=(dict(both(lambda s,x:{'upperarm_'+s:_R((0,0,1),-x*62)@_R((0,1,0),-x*12),'forearm_'+s:el(x,95)}),chest=_R((0,0,1),18),spine=_R((1,0,0),16)@_R((0,0,1),12)),'fist'),
        twist=(dict(both(lambda s,x:{'upperarm_'+s:_R((0,1,0),-x*50),'forearm_'+s:el(x,138)}),chest=_R((0,0,1),28)@_R((1,0,0),-10),spine=_R((0,0,1),18)@_R((0,1,0),12)),'rock'))
if __name__=='__main__':
    reset(); obs=build(); tri={o.name:len(o.data.polygons) for o in obs}; print(tri,'total',sum(tri.values()))
    for o in obs:
        n=[0]*6; s=[]
        for v in o.data.vertices: g=[x.weight for x in v.groups if x.weight>0]; n[min(len(g),5)]+=1; s.append(sum(g))
        print(o.name,'bones per vertex',n,'weight sum',round(min(s),3),round(max(s),3),'keys',[k.name for k in o.data.shape_keys.key_blocks] if o.data.shape_keys else [])
    export('assets/guy_torso.glb',obs)
    if 'poses' in sys.argv:
        import rig; A=rig.build(); [rig.bind(o,A) for o in obs]; res=[]
        for i,(n,(r,key)) in enumerate(test_poses().items()):
            for b in A.pose.bones: b.rotation_quaternion=(1,0,0,0); b.rotation_mode='QUATERNION'
            for o in obs:
                if o.data.shape_keys:
                    for k in o.data.shape_keys.key_blocks[1:]: k.value=1. if key and k.name.startswith(key) else 0.
            pose(A,r); dg=bpy.context.evaluated_depsgraph_get()
            for o in obs: me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); q=link(bpy.data.objects.new(f'{o.name}_{n}',me)); q.location=((i-2)*15.,0,0); res.append(q)
        for o in obs+[A]: o.hide_render=True
        export('out/torso_poses.glb',res)
