"""The doll's lower body: dark grey-green denim jeans and chunky white low-top sneakers (doll space: cm, Z up, faces -Y, soles z=0).
build() -> [guy_jeans, guy_shoes] with materials, UVs and vertex groups named after rig.py's bones. Run as a script: assets/guy_legs.glb (rest pose, no armature); with `poses`: out/legs_<pose>.glb.
Shapes come from src/legs_mesh.npz (made by legs_geo.py from the simulated drape in legs_cloth.npz and the sneaker in legs_shoe.py), textures from legs_tex_jeans.py / legs_tex_shoes.py."""
import sys; sys.path.insert(0,'/home/claude/div/lib'); sys.path.insert(0,'/home/claude/div/src')
from bl import *
BN=['hips','spine','thigh_L','shin_L','foot_L','toe_L','thigh_R','shin_R','foot_R','toe_R']; T='assets/tex/guy_legs_'
def _obj(d,name,material):
    g=lambda k:d[name+'.'+k]; v,n,q,t,w=g('v'),g('n'),g('q'),g('t'),g('w'); me=bpy.data.meshes.new(name); me.from_pydata(v.tolist(),[],q.tolist()+t.tolist()); me.update()
    uv=np.concatenate([g('qu').reshape(-1,2),g('tu').reshape(-1,2)])/2048.; uv[:,1]=1-uv[:,1]; me.uv_layers.new(name='UVMap').data.foreach_set('uv',uv.astype(np.float32).ravel()); me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool)); me.normals_split_custom_set_from_vertices(n.tolist())
    o=bpy.data.objects.new(name,me); link(o); setmat(o,material)
    for i,b in enumerate(BN):
        idx=np.where(w[:,i]>0)[0]
        if len(idx)==0: continue
        vg=o.vertex_groups.new(name=b); r=np.round(w[:,i],3)
        for val in np.unique(r[idx]): vg.add(idx[r[idx]==val].tolist(),float(max(val,.001)),'REPLACE')
    return o
def build():
    d=np.load(ROOT+'/src/legs_mesh.npz'); jeans=mat('mat_jeans',(.05,.055,.05),.92,map=T+'jeans_col.jpg',normal=T+'jeans_nrm.png',orm=T+'jeans_orm.png',sheen=SHEEN); shoes=mat('mat_sneaker',(.8,.8,.79),.5,map=T+'shoes_col.jpg',normal=T+'shoes_nrm.png',orm=T+'shoes_orm.png')
    b=jeans.node_tree.nodes['Principled BSDF'].inputs; b['Sheen Tint'].default_value=(.80,.86,.81,1); b['Sheen Roughness'].default_value=.55      # soft fuzz of cotton at grazing angles
    return [_obj(d,'guy_jeans',jeans),_obj(d,'guy_shoes',shoes)]
SHEEN=0.
if __name__=='__main__':
    reset(); obs=build(); export('assets/guy_legs.glb',obs)
    if 'poses' in sys.argv:
        import rig, legs_geo as G
        A=rig.build(); [rig.bind(o,A) for o in obs]; sheet=[]
        for nm in (sys.argv[sys.argv.index('poses')+1].split(',') if len(sys.argv)>sys.argv.index('poses')+1 else ['squat','splits','knee','step']):
            for pb in A.pose.bones: pb.rotation_mode='QUATERNION'; pb.rotation_quaternion=(1,0,0,0)
            for b,R in G.POSES[nm][0].items(): pb=A.pose.bones[b]; r=pb.bone.matrix_local.to_3x3(); pb.rotation_quaternion=(r.inverted()@Matrix(R.tolist())@r).to_quaternion()
            bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); cp=[]
            for o in obs: me=bpy.data.meshes.new_from_object(o.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg); c=bpy.data.objects.new(o.name+'_'+nm,me); link(c); cp.append(c)
            export('out/legs_'+nm+'.glb',cp); k=len(sheet)//2; z0=min((c.matrix_world@v.co).z for c in cp for v in c.data.vertices)
            for c in cp: c.data.transform(Matrix.Translation(((k%3-1)*15.,(k//3)*17.,-z0)))
            sheet+=cp
        export('out/legs_poses.glb',sheet)
