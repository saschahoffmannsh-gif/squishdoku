# SquishDoku animal-1 pipeline: decimate (2 LODs) + eyelids + armature + weights + clips -> GLB (webp 1024)
# Run: ~/opt/blender-4.2.3-linux-x64/blender -b --python tools/animal-rig.py -- src/models/animal-1.glb   (source: /workspace/squish-doku-refs/animals/animal-1.glb)
import os,bpy,bmesh,mathutils,math,numpy as np,sys
from mathutils import Vector,Quaternion,Matrix
OUT=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else '/tmp/animal-1.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath='/workspace/squish-doku-refs/animals/animal-1.glb')
src=[x for x in bpy.data.objects if x.type=='MESH'][0];m=src.data
bpy.context.view_layer.objects.active=src;src.select_set(True);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
img=[i for i in bpy.data.images if i.name.startswith('Color')][0];W,H=img.size;px=np.array(img.pixels[:]).reshape(H,W,4)
uvl=m.uv_layers.active.data;uvs=np.zeros((len(m.vertices),2))
for l in m.loops:uvs[l.vertex_index]=uvl[l.index].uv
P=np.array([v.co[:] for v in m.vertices]);NV=len(P)
C=px[np.clip((uvs[:,1]%1*H).astype(int),0,H-1),np.clip((uvs[:,0]%1*W).astype(int),0,W-1),:3];lum=C@[.3,.59,.11]
sat=C.max(1)-C.min(1)
# ---------- eyes ----------
eyes={}
for name,g in {'L':(-.13,.27),'R':(.11,.27)}.items():
  sel=(lum<.12)&(np.abs(P[:,1]-g[0])<.09)&(np.abs(P[:,2]-g[1])<.09)&(P[:,0]>.15)
  Q=P[sel];A=np.c_[2*Q,np.ones(len(Q))];b=(Q**2).sum(1);x=np.linalg.lstsq(A,b,rcond=None)[0];c=x[:3];R=float(np.sqrt(x[3]+c@c))
  a=Q.mean(0)-c;a/=np.linalg.norm(a)
  # widest angle of the visible eye (dark + its highlight rim) from the axis
  near=(np.linalg.norm(P-c,axis=1)<R*1.6)&(P[:,0]>.15)
  ang=np.degrees(np.arccos(np.clip(((Q-c)/np.linalg.norm(Q-c,axis=1)[:,None])@a,-1,1)))
  eyes[name]=dict(c=Vector(c),R=R,a=Vector(a),alpha=math.radians(float(np.percentile(ang,98))))
  print('eye',name,c.round(3),round(R,3),a.round(2),'alpha',round(math.degrees(eyes[name]['alpha']),1))
# fur uv for the lids: a fur texel just above each eye
def furUV(e):
  t=np.array(e['c']+Vector((0,0,1))*e['R']*1.55+e['a']*e['R']*.4)
  ok=(lum>.35)&(sat<.12);d=np.linalg.norm(P-t,axis=1);d[~ok]=9;return uvs[int(d.argmin())]
# ---------- landmarks (from the reference renders, Blender Z up, +X = face) ----------
L=dict(root=(0,0,-.5),hip=(0,0,-.36),neck=(.03,0,.02),top=(.03,0,.44),
  earL=((.07,-.27,.35),(.06,-.34,.45)),earR=((.07,.19,.36),(.06,.24,.46)),
  armL=((.25,-.15,-.02),(.37,-.07,-.17)),armR=((.25,.17,-.02),(.37,.12,-.17)),
  legL=((.12,-.21,-.40),(.22,-.22,-.495)),legR=((.12,.23,-.40),(.21,.24,-.495)),
  tail=((-.30,-.02,-.40),(-.40,-.02,-.44)))
# ---------- LOD meshes ----------
def dup(name):
  o=src.copy();o.data=src.data.copy();o.name=name;bpy.context.collection.objects.link(o);return o
# ---------- weights on the full mesh (decimation keeps them) ----------
def seg_d(p,a,b):
  a=np.array(a);b=np.array(b);ab=b-a;t=np.clip(((p-a)@ab)/(ab@ab),0,1);return np.linalg.norm(p-(a+t[:,None]*ab),axis=1),t
def ss(e0,e1,x):t=np.clip((x-e0)/(e1-e0),0,1);return t*t*(3-2*t)
z=P[:,2]
wHead=ss(-.07,.10,z)
wBody=(1-wHead)*ss(-.47,-.30,z);wRoot=(1-wHead)*(1-ss(-.47,-.30,z))
G={'root':wRoot,'body':wBody,'head':wHead}
def local(name,w):
  for k in G:G[k]=G[k]*(1-w)
  G[name]=w
d,t=seg_d(P,*L['armL']);local('arm.L',(1-ss(.04,.085,d))*ss(.24,.34,P[:,0])*(t>0.25))
d,t=seg_d(P,*L['armR']);local('arm.R',(1-ss(.04,.085,d))*ss(.24,.34,P[:,0])*(t>0.25))
d,t=seg_d(P,*L['legL']);local('leg.L',(1-ss(.05,.10,d))*(1-ss(-.43,-.38,z)))
d,t=seg_d(P,*L['legR']);local('leg.R',(1-ss(.05,.10,d))*(1-ss(-.43,-.38,z)))
for s,k in (('L','earL'),('R','earR')):
  d,t=seg_d(P,*L[k]);local('ear.'+s,(1-ss(.06,.11,d))*ss(.30,.36,z)*(t>.05))
d,t=seg_d(P,*L['tail']);local('tail',(1-ss(.05,.11,d))*(P[:,0]<-.22))
tot=sum(G.values());
for k in G:G[k]=G[k]/np.maximum(tot,1e-6)
for k,w in G.items():
  vg=src.vertex_groups.new(name=k);idx=np.nonzero(w>.004)[0]
  for i in idx:vg.add([int(i)],float(w[i]),'REPLACE')
print('weights',{k:int((w>.5).sum()) for k,w in G.items()})
# ---------- material: base colour only (fur detail lives in the texture) ----------
mat=src.data.materials[0];nt=mat.node_tree;bsdf=[n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0]
for inp in ('Normal','Roughness','Metallic'):
  for lk in list(bsdf.inputs[inp].links):nt.links.remove(lk)
bsdf.inputs['Roughness'].default_value=.78;bsdf.inputs['Metallic'].default_value=0
for n in list(nt.nodes):
  if n.type in('NORMAL_MAP','SEPARATE_COLOR') or (n.type=='TEX_IMAGE' and not n.image.name.startswith('Color')):nt.nodes.remove(n)
img.scale(1024,1024)
# ---------- LODs ----------
def decimate(o,tris):
  m=o.data;m.calc_loop_triangles();n=len(m.loop_triangles)
  md=o.modifiers.new('dec','DECIMATE');md.ratio=tris/n;md.use_collapse_triangulate=True
  bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier='dec')
  o.data.calc_loop_triangles();print(o.name,'tris',len(o.data.loop_triangles))
lod0=dup('animal_lod0');lod1=dup('animal_lod1')
decimate(lod0,int(sys.argv[-2]) if len(sys.argv)>3 and sys.argv[-2].isdigit() else 5200);decimate(lod1,int(os.environ.get("LOD1","1100")))
bpy.data.objects.remove(src)
# ---------- eyelids: a fur cap per eye; rest pose = open (rotated up into the head), blink rotates it down ----------
def lid(o,e,s,rings,segs):
  bm=bmesh.new();c=e['c'];a=e['a'];up=(Vector((0,0,1))-a*a.z).normalized();side=a.cross(up).normalized()
  Rl=e['R']*1.10;al=e['alpha']*1.18;open_=2.05*al
  rot=Quaternion(side,-open_) # tip the cap up/back
  verts=[]
  for i in range(rings+1):
    phi=al*i/rings;row=[]
    for j in range(segs if i else 1):
      psi=2*math.pi*j/segs;dirv=(a*math.cos(phi)+(up*math.cos(psi)+side*math.sin(psi))*math.sin(phi))
      row.append(bm.verts.new(c+rot@(dirv*Rl)))
    verts.append(row)
  for j in range(segs):bm.faces.new((verts[0][0],verts[1][j],verts[1][(j+1)%segs]))
  for i in range(1,rings):
    for j in range(segs):bm.faces.new((verts[i][j],verts[i+1][j],verts[i+1][(j+1)%segs],verts[i][(j+1)%segs]))
  bmesh.ops.triangulate(bm,faces=bm.faces)
  me=bpy.data.meshes.new('lid');bm.to_mesh(me);bm.free()
  lo=bpy.data.objects.new('lid.'+s,me);bpy.context.collection.objects.link(lo)
  uv=me.uv_layers.new(name=o.data.uv_layers.active.name);fu=furUV(e)
  for l in uv.data:l.uv=fu
  me.materials.append(mat);vg=lo.vertex_groups.new(name='lid.'+s);vg.add(list(range(len(me.vertices))),1.,'REPLACE')
  for p in me.polygons:p.use_smooth=True
  bpy.ops.object.select_all(action='DESELECT');lo.select_set(True);o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.join()
  e['open']=open_;e['side']=side
for o,(r,sg) in ((lod0,(5,14)),(lod1,(3,9))):
  for s in 'LR':lid(o,eyes[s],s,r,sg)
# ---------- armature ----------
ad=bpy.data.armatures.new('rig');arm=bpy.data.objects.new('animal',ad);bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm;bpy.ops.object.select_all(action='DESELECT');arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
def B(name,h,t,parent=None):
  b=ad.edit_bones.new(name);b.head=Vector(h);b.tail=Vector(t);b.roll=0
  if parent:b.parent=ad.edit_bones[parent]
  return b
B('root',L['root'],L['hip']);B('body',L['hip'],L['neck'],'root');B('head',L['neck'],L['top'],'body')
for s in 'LR':
  B('ear.'+s,*L['ear'+s],'head');B('arm.'+s,*L['arm'+s],'body');B('leg.'+s,*L['leg'+s],'root')
  e=eyes[s];B('lid.'+s,e['c'],e['c']+e['side']*.05,'head')
B('tail',*L['tail'],'root')
bpy.ops.object.mode_set(mode='OBJECT')
for o in (lod0,lod1):
  o.parent=arm;md=o.modifiers.new('arm','ARMATURE');md.object=arm
# ---------- clips ----------
pb=arm.pose.bones
def rest3(n):return ad.bones[n].matrix_local.to_3x3()
def rotA(n,axis,deg):  # armature-space rotation about the bone head -> pose quaternion
  R=rest3(n);q=Quaternion(Vector(axis),math.radians(deg));return (R.inverted()@q.to_matrix()@R).to_quaternion()
def locA(n,v):return rest3(n).inverted()@Vector(v)
FPS=30;bpy.context.scene.render.fps=FPS
FWD=(1,0,0);SIDE=(0,1,0);UP=(0,0,1)
def clip(name,keys,bones):
  """keys: list of (time_s, {bone:{'r':[(axis,deg),...],'l':(x,y,z),'s':(x,y,z)}})"""
  act=bpy.data.actions.new(name);arm.animation_data_create();arm.animation_data.action=act
  for t,pose in keys:
    f=1+round(t*FPS)
    for n in bones:
      p=pose.get(n,{});q=Quaternion()
      for ax,dg in p.get('r',[]):q=rotA(n,ax,dg)@q
      pb[n].rotation_mode='QUATERNION';pb[n].rotation_quaternion=q;pb[n].location=locA(n,p.get('l',(0,0,0)));pb[n].scale=Vector(p.get('s',(1,1,1)))
      for path in ('rotation_quaternion','location','scale'):pb[n].keyframe_insert(path,frame=f,group=n)
  act.use_fake_user=True
  tr=arm.animation_data.nla_tracks.new();tr.name=name;st=tr.strips.new(name,1,act);tr.mute=True
  arm.animation_data.action=None
BODY=['root','body','head','ear.L','ear.R','arm.L','arm.R','leg.L','leg.R','tail']
def armsUp(deg,wave=0):  # arms lift forward/up (rotate about the side axis), wave = side swing
  deg=deg*.42 if deg>0 else deg  # the arms are soft blobs fused with the belly: keep the lift small
  return {'arm.L':{'r':[(SIDE,-deg),(FWD,-wave)]},'arm.R':{'r':[(SIDE,-deg),(FWD,wave)]}}
def M(*ds):
  out={}
  for d in ds:
    for k,v in d.items():out.setdefault(k,{}).update(v)
  return out
# idle: breathing, head tilt, arm sway, ear twitch (2.4 s loop)
clip('idle',[
 (0,  M({'body':{'s':(1,1,1)},'head':{'r':[(FWD,0)]}},armsUp(0))),
 (.6, M({'body':{'s':(1.025,.975,1.025)},'head':{'r':[(FWD,-5),(SIDE,-2)]},'ear.L':{'r':[(FWD,-6)]}},armsUp(6,3))),
 (1.2,M({'body':{'s':(1,1,1)},'head':{'r':[(FWD,0)]}},armsUp(0))),
 (1.8,M({'body':{'s':(1.025,.975,1.025)},'head':{'r':[(FWD,5),(SIDE,-2)]},'ear.R':{'r':[(FWD,6)]}},armsUp(6,-3))),
 (2.4,M({'body':{'s':(1,1,1)},'head':{'r':[(FWD,0)]}},armsUp(0))),
],BODY)
# hop + wave (reveal / restore): anticipation squash, stretch up, wave in the air, squash landing, settle
clip('hop',[
 (0,  {}),
 (.12,M({'root':{'s':(1.16,.8,1.16)},'head':{'r':[(SIDE,6)]}},armsUp(-10))),
 (.30,M({'root':{'l':(0,0,.34),'s':(.9,1.14,.9)},'ear.L':{'r':[(FWD,12)]},'ear.R':{'r':[(FWD,-12)]}},armsUp(150,25))),
 (.42,M({'root':{'l':(0,0,.40),'s':(.98,1.03,.98)},'head':{'r':[(FWD,-8)]}},armsUp(160,-10))),
 (.54,M({'root':{'l':(0,0,.30),'s':(.96,1.06,.96)},'head':{'r':[(FWD,6)]}},armsUp(150,25))),
 (.66,M({'root':{'l':(0,0,0),'s':(1.2,.78,1.2)},'ear.L':{'r':[(FWD,-14)]},'ear.R':{'r':[(FWD,14)]}},armsUp(40))),
 (.80,M({'root':{'s':(.95,1.06,.95)}},armsUp(-5))),
 (.95,M({'root':{'s':(1.02,.98,1.02)}},armsUp(0))),
 (1.05,{}),
],BODY)
# caught (cage drops): startle hop with arms up + ears perk, a quick head shake, then a sad droop (held)
clip('caught',[
 (0,  {}),
 (.08,M({'root':{'l':(0,0,.10),'s':(.86,1.18,.86)},'head':{'r':[(SIDE,-10)]},'ear.L':{'r':[(FWD,15)]},'ear.R':{'r':[(FWD,-15)]}},armsUp(120,-20))),
 (.22,M({'root':{'s':(1.12,.86,1.12)},'head':{'r':[(UP,14)]}},armsUp(90,-10))),
 (.34,M({'head':{'r':[(UP,-14)]}},armsUp(80))),
 (.46,M({'head':{'r':[(UP,8)]}},armsUp(60))),
 (.75,M({'root':{'s':(1.06,.93,1.06)},'head':{'r':[(SIDE,16),(FWD,-6)]},'ear.L':{'r':[(SIDE,30),(FWD,-25)]},'ear.R':{'r':[(SIDE,30),(FWD,25)]}},armsUp(25,8))),
 (1.1,M({'root':{'s':(1.05,.94,1.05)},'head':{'r':[(SIDE,18),(FWD,-8)]},'ear.L':{'r':[(SIDE,34),(FWD,-28)]},'ear.R':{'r':[(SIDE,34),(FWD,28)]}},armsUp(30,10))),
],BODY)
# duck away (excluded): quick squash, paws over the head, curl down (held; the field fx sinks it into the grass)
clip('duck',[
 (0,  {}),
 (.08,M({'root':{'s':(.9,1.12,.9)},'ear.L':{'r':[(FWD,12)]},'ear.R':{'r':[(FWD,-12)]}},armsUp(40))),
 (.22,M({'root':{'s':(1.22,.6,1.22)},'head':{'r':[(SIDE,22)]},'ear.L':{'r':[(SIDE,40)]},'ear.R':{'r':[(SIDE,40)]}},armsUp(165,-30))),
 (.34,M({'root':{'s':(1.25,.55,1.25)},'head':{'r':[(SIDE,26)]},'ear.L':{'r':[(SIDE,45)]},'ear.R':{'r':[(SIDE,45)]}},armsUp(170,-35))),
],BODY)
# cheer (level won): jump with both arms up, ears flap, little spin of the head (loop 0.9 s)
clip('cheer',[
 (0,  M({'root':{'s':(1.14,.84,1.14)}},armsUp(30))),
 (.18,M({'root':{'l':(0,0,.30),'s':(.9,1.14,.9)},'ear.L':{'r':[(FWD,18)]},'ear.R':{'r':[(FWD,-18)]}},armsUp(165,30))),
 (.36,M({'root':{'l':(0,0,.36),'s':(.98,1.03,.98)},'head':{'r':[(FWD,-10)]}},armsUp(170,10))),
 (.56,M({'root':{'l':(0,0,.12),'s':(.96,1.06,.96)},'head':{'r':[(FWD,10)]}},armsUp(150,35))),
 (.72,M({'root':{'s':(1.18,.8,1.18)}},armsUp(60))),
 (.9, M({'root':{'s':(1.14,.84,1.14)}},armsUp(30))),
],BODY)
# blink: lids only (layered over every body clip)
def lidQ(s,f):return {'lid.'+s:{'r':[(tuple(eyes[s]['side']),math.degrees(eyes[s]['open'])*f)]}}
clip('blink',[(0,M(lidQ('L',0),lidQ('R',0))),(.06,M(lidQ('L',.9),lidQ('R',.9))),(.09,M(lidQ('L',1),lidQ('R',1))),(.2,M(lidQ('L',0),lidQ('R',0)))],['lid.L','lid.R'])
# wink: ONE eye closes (slower than a blink, held), with a tiny cheeky head tilt; winkL/winkR = which eye. Lid tracks only.
def winkQ(s,f):return {'lid.'+s:{'r':[(tuple(eyes[s]['side']),math.degrees(eyes[s]['open'])*f)]}}
for s in 'LR':
  o='R' if s=='L' else 'L'
  clip('wink'+s,[(0,M(winkQ(s,0),winkQ(o,0))),(.10,M(winkQ(s,.9),winkQ(o,0))),(.16,M(winkQ(s,1),winkQ(o,0))),(.52,M(winkQ(s,1),winkQ(o,0))),(.70,M(winkQ(s,.5),winkQ(o,0))),(.82,M(winkQ(s,0),winkQ(o,0)))],['lid.L','lid.R'])
# tilt: curious look (head cocks to one side and a bit up, ears perk), a body clip for the start-screen friend
clip('tilt',[
 (0,{}),
 (.35,M({'head':{'r':[(FWD,13),(SIDE,-4)]},'ear.L':{'r':[(FWD,10)]},'ear.R':{'r':[(FWD,-6)]},'body':{'r':[(UP,4)]}})),
 (1.1,M({'head':{'r':[(FWD,13),(SIDE,-4)]},'ear.L':{'r':[(FWD,10)]},'ear.R':{'r':[(FWD,-6)]},'body':{'r':[(UP,4)]}})),
 (1.5,M({'head':{'r':[(FWD,-8),(UP,-8)]},'ear.R':{'r':[(FWD,8)]}})),
 (1.9,{}),
],BODY)
for p in pb:p.rotation_quaternion=Quaternion();p.location=Vector();p.scale=Vector((1,1,1))
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_image_format='WEBP',export_image_quality=80,export_animation_mode='NLA_TRACKS',
  export_skins=True,export_all_influences=False,export_def_bones=False,export_optimize_animation_size=True,export_force_sampling=True,export_frame_step=1,
  export_texcoords=True,export_normals=True,export_tangents=False,export_materials='EXPORT',use_selection=False,export_yup=True,export_apply=False,export_morph=False)
bpy.ops.wm.save_as_mainfile(filepath='/workspace/squish-doku-refs/animals/work/animal-1-rig.blend')
print('EXPORTED',OUT)
