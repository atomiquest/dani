"""The character's skeleton (doll space: cm, 34 cm tall, Z up, faces -Y, soles at z=0). import rig; arm=rig.build(). Running this file writes assets/guy_proxy.glb, a capsule dummy with the real bones."""
import sys; sys.path.insert(0,'/home/claude/div/lib'); sys.path.insert(0,'/home/claude/div/src')
from bl import *
S=math.sqrt(.5); L_UP,L_FO,L_HA=4.79,3.55,3.1       # arm lengths; rest pose is an A-pose, arms 45 degrees out
def arm(sx): a=Vector((sx*2.92,0,20.9)); d=Vector((sx*S,0,-S)); return a,a+d*L_UP,a+d*(L_UP+L_FO),a+d*(L_UP+L_FO+L_HA)
B={ # name: (head, tail, parent)
 'root':((0,0,0),(0,0,3),None),'hips':((0,0,11.6),(0,0,14.5),'root'),'spine':((0,0,14.5),(0,0,18.2),'hips'),'chest':((0,0,18.2),(0,0,22.2),'spine'),'neck':((0,0,22.2),(0,0,23.2),'chest'),'head':((0,0,23.2),(0,0,34.),'neck')}
for s,x in (('L',1),('R',-1)):       # L = the character's own left = +X
    a,b,c,d=arm(x); B['upperarm_'+s]=(a,b,'chest'); B['forearm_'+s]=(b,c,'upperarm_'+s); B['hand_'+s]=(c,d,'forearm_'+s); B['fingers_'+s]=(c+(d-c)*.48,d,'hand_'+s)
    B['thigh_'+s]=((x*1.6,0,11.4),(x*2.03,-.12,6.7),'hips'); B['shin_'+s]=((x*2.03,-.12,6.7),(x*2.24,0,2.6),'thigh_'+s); B['foot_'+s]=((x*2.24,0,2.6),(x*2.3,-1.9,.7),'shin_'+s); B['toe_'+s]=((x*2.3,-1.9,.7),(x*2.35,-3.2,.5),'foot_'+s)
# hair chains hang from the head: name -> list of points (3 bones each)
HAIR={'hfl':[(3.0,-1.7,28.6),(3.9,-1.6,26.2),(4.5,-1.5,23.8),(4.8,-1.4,21.6)],'hfr':[(-3.0,-1.7,28.6),(-3.9,-1.6,26.2),(-4.5,-1.5,23.8),(-4.8,-1.4,21.6)],'hsl':[(3.9,.6,28.8),(4.7,.8,26.2),(5.0,1.0,23.8),(5.1,1.1,21.5)],'hsr':[(-3.9,.6,28.8),(-4.7,.8,26.2),(-5.0,1.0,23.8),(-5.1,1.1,21.5)],
      'hbl':[(2.4,3.0,28.6),(2.8,3.9,26.0),(2.9,4.3,23.6),(2.9,4.4,21.3)],'hbr':[(-2.4,3.0,28.6),(-2.8,3.9,26.0),(-2.9,4.3,23.6),(-2.9,4.4,21.3)],'hbc':[(0,3.4,28.8),(0,4.4,26.0),(0,4.7,23.6),(0,4.8,21.2)]}
for k,p in HAIR.items():
    for j in range(3): B[f'{k}_{j+1}']=(p[j],p[j+1],'head' if j==0 else f'{k}_{j}')
def build():
    ad=bpy.data.armatures.new('Rig'); o=bpy.data.objects.new('Rig',ad); link(o); bpy.context.view_layer.objects.active=o; bpy.ops.object.mode_set(mode='EDIT')
    for n,(h,t,p) in B.items(): e=ad.edit_bones.new(n); e.head=Vector(h); e.tail=Vector(t); e.roll=0; e.parent=ad.edit_bones[p] if p else None
    bpy.ops.object.mode_set(mode='OBJECT'); return o
def bind(ob,arm_ob):                 # ob must have vertex groups named like bones, weights normalised
    m=ob.modifiers.new('Armature','ARMATURE'); m.object=arm_ob; ob.parent=arm_ob
if __name__=='__main__':
    reset(); A=build(); cols={'head':(.75,.5,.38),'chest':(.75,.78,.85),'spine':(.2,.22,.3),'hips':(.2,.23,.22)}; R=dict(head=3.6,chest=2.6,spine=2.5,hips=2.4,neck=.9); obs=[]
    for n,(h,t,p) in B.items():
        if n=='root': continue
        r=R.get(n,.85 if n[0]!='h' or n[:4]=='hand' else .35); h,t=Vector(h),Vector(t); d=t-h; o=tube('p_'+n,[h+d*f for f in (0,.05,.2,.5,.8,.95,1)],[r*q for q in (.35,.7,.95,1,.95,.7,.35)],14); setmat(o,mat('m_'+n,cols.get(n,(.85,.82,.76) if 'arm' in n else (.8,.55,.42) if n[:2] in('ha','fi') else (.22,.25,.24) if n[:2] in ('th','sh') else (.95,.95,.95) if n[:2] in('fo','to') else (.2,.13,.09)),.6)); g=o.vertex_groups.new(name=n); g.add(range(len(o.data.vertices)),1.,'REPLACE'); obs.append(o)
    o=join('dummy',obs); bind(o,A); export('assets/guy_proxy.glb',[A,o]); print(len(B),'bones')
