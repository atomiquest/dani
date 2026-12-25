"""Blender helpers shared by every modelling script. Run scripts with:  bin/heavy python3 src/<part>.py
Space: centimetres, Z up, X runs along the neck towards the headstock, +Y = bass (low E) side, z=0 = front face of the body."""
import bpy, bmesh, math, os, sys, warnings, numpy as np
from mathutils import Vector, Matrix, Euler, Quaternion
warnings.filterwarnings('ignore'); ROOT='/home/claude/div'
SCALE=64.77                                   # saddle line x=0, nut x=64.77
fret=lambda n: SCALE/2**(n/12)                # x of fret n (0 = nut)
px2x=lambda px: (px-180.0)*0.081780           # user's guitar photo (1200x387 px) -> x cm   (ref/guitar_x4.png is the same picture x4)
px2y=lambda py: (190.5-py)*0.081780
def string_y(i,x):                            # i: 0 low E ... 5 high e
    a=2.76-1.104*i; b=1.71-0.684*i; return a+(b-a)*x/SCALE
def board_half(x): return 2.10+(SCALE-x)*(2.83-2.10)/(SCALE-18.4)     # half width of the fingerboard at x
BOARD_R=18.4; BOARD_Z=0.95; FRET_H=0.11
def board_z(y): return BOARD_Z-(BOARD_R-math.sqrt(BOARD_R**2-y*y))    # cambered fingerboard surface
STR_R=[0.0584,0.0457,0.0330,0.0216,0.0165,0.0127]                     # string radii (.046 .036 .026 .017 .013 .010)
def string_z(i,x):                            # height of the string centre
    y=string_y(i,x); d=BOARD_R-math.sqrt(BOARD_R**2-y*y); return 1.40+(1.13-1.40)*x/SCALE-d+STR_R[i]
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; s.unit_settings.system='NONE'; return s
def link(o):
    if o.name not in bpy.context.scene.collection.objects: bpy.context.scene.collection.objects.link(o)
    return o
def mesh(name,verts,faces,uvs=None,smooth=True):       # uvs: one (u,v) per vertex
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(map(float,v)) for v in verts],[],[tuple(map(int,f)) for f in faces]); me.update()
    if uvs is not None:
        l=me.uv_layers.new(name='UVMap'); vi=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',vi); l.data.foreach_set('uv',np.asarray(uvs,np.float32)[vi].ravel())
    if smooth: me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool))
    o=bpy.data.objects.new(name,me); return link(o)
def img(path,srgb=True):
    i=bpy.data.images.load(path if path.startswith('/') else os.path.join(ROOT,path),check_existing=True); i.colorspace_settings.name='sRGB' if srgb else 'Non-Color'; return i
def mat(name,color=(.8,.8,.8),rough=.5,metal=0.,coat=0.,coat_rough=.05,map=None,normal=None,normal_strength=1.,orm=None,sheen=0.,emission=None,emission_strength=1.,alpha=False,double=False):
    """Principled material that survives glTF export. map: colour image; normal: tangent-space normal map; orm: R=occlusion G=roughness B=metallic."""
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']; I=b.inputs
    I['Base Color'].default_value=(*color,1); I['Roughness'].default_value=rough; I['Metallic'].default_value=metal; I['Coat Weight'].default_value=coat; I['Coat Roughness'].default_value=coat_rough
    if sheen: I['Sheen Weight'].default_value=sheen
    if emission: I['Emission Color'].default_value=(*emission,1); I['Emission Strength'].default_value=emission_strength
    def tex(p,s): n=nt.nodes.new('ShaderNodeTexImage'); n.image=img(p,s); return n
    if map:
        t=tex(map,True); nt.links.new(t.outputs['Color'],I['Base Color'])
        if alpha: nt.links.new(t.outputs['Alpha'],I['Alpha'])
    if normal: t=tex(normal,False); n=nt.nodes.new('ShaderNodeNormalMap'); n.inputs['Strength'].default_value=normal_strength; nt.links.new(t.outputs['Color'],n.inputs['Color']); nt.links.new(n.outputs['Normal'],I['Normal'])
    if orm:
        t=tex(orm,False); s=nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs['Color'],s.inputs['Color']); nt.links.new(s.outputs['Green'],I['Roughness']); nt.links.new(s.outputs['Blue'],I['Metallic'])
        g=bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output','ShaderNodeTree')
        if not [x for x in g.interface.items_tree if x.name=='Occlusion']: g.interface.new_socket('Occlusion',in_out='INPUT',socket_type='NodeSocketFloat')
        gn=nt.nodes.new('ShaderNodeGroup'); gn.node_tree=g; nt.links.new(s.outputs['Red'],gn.inputs['Occlusion'])
    m.use_backface_culling=not double; return m
def setmat(o,m): o.data.materials.clear(); o.data.materials.append(m); return o
def bevel(o,w,seg=3,angle=30): m=o.modifiers.new('bevel','BEVEL'); m.width=w; m.segments=seg; m.limit_method='ANGLE'; m.angle_limit=math.radians(angle); m.harden_normals=False; return o
def subsurf(o,n=2): m=o.modifiers.new('sub','SUBSURF'); m.levels=m.render_levels=n; return o
def boolean(o,cut,op='DIFFERENCE'): m=o.modifiers.new('bool','BOOLEAN'); m.operation=op; m.object=cut; m.solver='EXACT'; cut.hide_render=True; return o
def apply(o):                                  # bake all modifiers and the object transform into the mesh
    dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg); o.modifiers.clear(); o.data=me; me.transform(o.matrix_world); o.matrix_world=Matrix(); return o
def join(name,objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]; bpy.ops.object.join(); objs[0].name=name; return objs[0]
def lathe(name,profile,seg=48,axis='Z'):       # profile: [(radius, height), ...] from bottom to top
    v,f=[],[]; n=len(profile)
    for k in range(seg):
        a=2*math.pi*k/seg
        for r,h in profile: v.append((r*math.cos(a),r*math.sin(a),h))
    for k in range(seg):
        for j in range(n-1): a,b=k*n+j,((k+1)%seg)*n+j; f.append((a,b,b+1,a+1))
    o=mesh(name,v,f); bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(o.data); bm.free()
    if axis=='X': o.data.transform(Matrix.Rotation(math.pi/2,4,'Y'))
    if axis=='Y': o.data.transform(Matrix.Rotation(-math.pi/2,4,'X'))
    return o
def tube(name,pts,radius,seg=16,caps=True):    # radius: number or one per point
    pts=[Vector(p) for p in pts]; rs=[radius]*len(pts) if isinstance(radius,(int,float)) else list(radius); v,f=[],[]; up=Vector((0,0,1)); pn=None
    for i,p in enumerate(pts):
        t=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        if pn is None: pn=t.cross(up if abs(t.dot(up))<.95 else Vector((0,1,0))).normalized()
        pn=(pn-t*pn.dot(t)).normalized(); q=t.cross(pn)
        for k in range(seg): a=2*math.pi*k/seg; v.append(p+(pn*math.cos(a)+q*math.sin(a))*rs[i])
    for i in range(len(pts)-1):
        for k in range(seg): a,b=i*seg+k,i*seg+(k+1)%seg; f.append((a,b,b+seg,a+seg))
    if caps: f.append(tuple(range(seg))[::-1]); f.append(tuple(range((len(pts)-1)*seg,len(pts)*seg)))
    return mesh(name,v,f)
def export(path,objs=None,anim=False,morph=True,jpeg=True):
    path=path if path.startswith('/') else os.path.join(ROOT,path); os.makedirs(os.path.dirname(path),exist_ok=True); bpy.ops.object.select_all(action='DESELECT')
    for o in (objs or [o for o in bpy.context.scene.objects if not o.hide_render]): o.hide_set(False); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',use_selection=True,export_apply=not morph or not any(o.type=='MESH' and o.data.shape_keys for o in bpy.context.selected_objects),export_yup=True,export_tangents=False,export_animations=anim,export_morph=morph,export_skins=True,export_image_format='AUTO',export_jpeg_quality=92,export_cameras=False,export_lights=False)
    tris=sum(len(p.vertices)-2 for o in bpy.context.selected_objects if o.type=='MESH' for p in o.data.polygons); print(f'exported {path} {os.path.getsize(path)/1e6:.1f} MB, about {tris} triangles before modifiers')
def noise(h,w,scale,seed=0,octaves=5,gain=.5,tile=False):     # fractal noise image in 0..1, scale = feature size in px (number or (sy,sx))
    import cv2; r=np.random.default_rng(seed); sy,sx=(scale,scale) if isinstance(scale,(int,float)) else scale; out=np.zeros((h,w),np.float32); amp=1.; tot=0.
    for o in range(octaves):
        gh,gw=max(int(h/sy)+3,3),max(int(w/sx)+3,3); g=r.random((gh,gw)).astype(np.float32); big=cv2.resize(g,(int(gw*sx)+1,int(gh*sy)+1),interpolation=cv2.INTER_CUBIC)[:h,:w]
        if big.shape!=(h,w): big=cv2.resize(big,(w,h))
        out+=amp*big; tot+=amp; amp*=gain; sy=max(sy/2,1); sx=max(sx/2,1)
    return np.clip(out/tot,0,1)
def height_to_normal(hm,strength=1.):          # height image (float, up = towards viewer) -> OpenGL tangent normal map, uint8 RGB
    import cv2; gx=cv2.Sobel(hm.astype(np.float32),cv2.CV_32F,1,0,ksize=3)/8*strength; gy=cv2.Sobel(hm.astype(np.float32),cv2.CV_32F,0,1,ksize=3)/8*strength; n=np.dstack([-gx,gy,np.ones_like(gx)]); n/=np.linalg.norm(n,axis=2,keepdims=True); return ((n*.5+.5)*255+.5).astype(np.uint8)
