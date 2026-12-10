# SquishDoku animal-1 (the mouse, v2) pipeline: weld + yaw-fix, decimate (2 LODs) + eyelid shells + armature + weights + clips -> GLB (webp 1024)
# Run: ~/opt/blender-4.2.3-linux-x64/blender -b --python tools/animal-rig.py -- src/models/animal-1.glb   (source: /workspace/squish-doku-refs/animals/animal-1-v2.glb)
# Env: LOD0 (near tris, default 5400), LOD1 (light tris, default 1150), VIS=1 renders weight maps to /tmp/wvis-*.png and exits
import os,bpy,bmesh,mathutils,math,numpy as np,sys
from mathutils import Vector,Quaternion,Matrix
from mathutils.bvhtree import BVHTree
OUT=sys.argv[sys.argv.index('--')+1] if '--' in sys.argv else '/tmp/animal-1.glb'
SRC='/workspace/squish-doku-refs/animals/animal-1-v2.glb'
YAW=-16.6   # the source mouse looks ~17 deg to its right: turn it to face +X
SHIFT=-.06  # body centre -> x=0 (the herd stands it on its feet at the cell centre)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
src=[x for x in bpy.data.objects if x.type=='MESH'][0];m=src.data
bpy.context.view_layer.objects.active=src;src.select_set(True);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
img=[i for i in bpy.data.images if i.name.startswith('Color')][0];W,H=img.size;px=np.array(img.pixels[:]).reshape(H,W,4)
uvl=m.uv_layers.active.data;uvs=np.zeros((len(m.vertices),2))
for l in m.loops:uvs[l.vertex_index]=uvl[l.index].uv
m.transform(Matrix.Translation((SHIFT,0,0))@Matrix.Rotation(math.radians(YAW),4,'Z'))
P=np.array([v.co[:] for v in m.vertices]);NV=len(P)
C=px[np.clip((uvs[:,1]%1*H).astype(int),0,H-1),np.clip((uvs[:,0]%1*W).astype(int),0,W-1),:3];lum=C@[.3,.59,.11]
sat=(C.max(1)-C.min(1))/np.maximum(C.max(1),1e-3)
def sx(p):return (p[0]+SHIFT,p[1],p[2])   # landmarks below are measured in the yaw-fixed, unshifted frame
# ---------- eyes: painted brown eyes sit in two tiny UV islands (found by hand in the 2048 atlas); the head surface there is ~a sphere ----------
EYEUV={'L':(110/1024,1-312/1024),'R':(450/1024,1-62/1024)}
def sphere_fit(Q):
  c=Q.mean(0);R=.3
  for it in range(3):
    A=np.c_[2*Q,np.ones(len(Q))];b=(Q**2).sum(1);x=np.linalg.lstsq(A,b,rcond=None)[0];c=x[:3];R=float(np.sqrt(x[3]+c@c))
    r=np.abs(np.linalg.norm(Q-c,axis=1)-R);keep=r<max(1.5*r.std(),.004)
    if keep.sum()<20:break
    Q=Q[keep]
  return c,R
eyes={}
for s,(u,v) in EYEUV.items():
  sel=np.hypot(uvs[:,0]-u,uvs[:,1]-v)<.03;e=P[sel].mean(0)-np.array([0,0,.014])   # the vertex mean sits a little above the visible pupil
  near=np.linalg.norm(P-e,axis=1);reg=(near<.30)&(P[:,2]>-.04)&(np.abs(P[:,1])<.26)&(P[:,0]>.0)
  c,R=sphere_fit(P[reg]);a=e-c;a/=np.linalg.norm(a)
  # fur colour for the lid: the median fur-like texel ring around the eye
  ring=(near>.075)&(near<.15)&(lum>.55)&(sat<.26);med=np.median(C[ring],axis=0)
  idx=np.nonzero(ring)[0];fi=idx[np.argmin(np.linalg.norm(C[idx]-med,axis=1))]
  eyes[s]=dict(e=Vector(e),c=Vector(c),R=R,a=Vector(a),fur=uvs[fi])
  print('eye',s,e.round(3),'sphere',c.round(3),round(R,3),'fur',C[fi].round(2))
# ---------- landmarks (from the grid renders; yaw-fixed frame, Blender Z up, +X = face, L = -Y) ----------
L=dict(root=(.06,0,-.5),hip=(.06,0,-.36),neck=(.10,0,-.03),top=(.12,0,.30),
  earL=((.02,-.22,.17),(.03,-.41,.36)),earR=((.03,.18,.27),(.05,.41,.45)),
  armL=((.20,-.20,-.09),(.37,-.09,-.19)),armR=((.20,.22,-.09),(.37,.16,-.19)),
  legL=((.10,-.20,-.33),(.20,-.155,-.47)),legR=((.10,.20,-.33),(.20,.16,-.47)),
  tail=((-.19,-.03,-.41),(-.36,-.20,-.33)),tail2=((-.36,-.20,-.33),(-.45,-.27,-.10)))
for k,v in list(L.items()):L[k]=tuple(sx(p) for p in v) if isinstance(v[0],tuple) else sx(v)
# ---------- weights on the full mesh (decimation keeps them) ----------
def seg_d(p,a,b):
  a=np.array(a);b=np.array(b);ab=b-a;t=np.clip(((p-a)@ab)/(ab@ab),0,1);return np.linalg.norm(p-(a+t[:,None]*ab),axis=1),t
def ss(e0,e1,x):t=np.clip((x-e0)/(e1-e0),0,1);return t*t*(3-2*t)
z=P[:,2];x=P[:,0];y=P[:,1]
wHead=ss(-.12,.0,z)
wBody=(1-wHead)*ss(-.47,-.30,z);wRoot=(1-wHead)*(1-ss(-.47,-.30,z))
G={'root':wRoot,'body':wBody,'head':wHead}
def local(name,w):
  for k in G:G[k]=G[k]*(1-w)
  G[name]=w
d,t=seg_d(P,*L['armL']);local('arm.L',(1-ss(.045,.09,d))*ss(.17,.30,x)*(t>0.2)*(z<-.06))
d,t=seg_d(P,*L['armR']);local('arm.R',(1-ss(.045,.09,d))*ss(.17,.30,x)*(t>0.2)*(z<-.06))
d,t=seg_d(P,*L['legL']);local('leg.L',(1-ss(.06,.13,d))*(1-ss(-.40,-.33,z)))
d,t=seg_d(P,*L['legR']);local('leg.R',(1-ss(.06,.13,d))*(1-ss(-.40,-.33,z)))
# ears: big flat discs; everything beyond the head's side belongs to the ear, the outer part moves most
HC=np.array(sx((.17,.0,.10)));HR=np.array([.30,.30,.24])
outside=np.linalg.norm((P-HC)/HR,axis=1)
for s,k,sg in (('L','earL',-1),('R','earR',1)):
  a,b=np.array(L[k][0]),np.array(L[k][1]);ab=b-a;tt=((P-a)@ab)/(ab@ab)
  d,_=seg_d(P,a,b);mask=(1-ss(.20,.30,d))*(sg*y>.15)*(z>-.02)*ss(1.0,1.12,outside)
  local('ear.'+s,mask*ss(-.25,.45,tt))
# tail: two bones, the whole thing behind the body
d1,t1=seg_d(P,*L['tail']);d2,t2=seg_d(P,*L['tail2'])
dd=np.minimum(d1,d2);sp=np.where(d1<=d2,t1*.5,.5+t2*.5)
tm=(1-ss(.045,.10,dd))*(1-ss(-.23,-.15,x))
local('tail',tm*(1-ss(.35,.65,sp)));local('tail2',tm*ss(.35,.65,sp))
tot=sum(G.values());
for k in G:G[k]=G[k]/np.maximum(tot,1e-6)
for k,w in G.items():
  vg=src.vertex_groups.new(name=k);idx=np.nonzero(w>.004)[0]
  for i in idx:vg.add([int(i)],float(w[i]),'REPLACE')
print('weights',{k:int((w>.5).sum()) for k,w in G.items()})
if os.environ.get('VIS'):
  import colorsys
  cols={'root':(.5,.5,.5),'body':(.1,.3,1),'head':(1,.8,0),'arm.L':(1,0,0),'arm.R':(1,.4,0),'leg.L':(0,1,0),'leg.R':(0,.6,.3),'ear.L':(1,0,1),'ear.R':(.6,0,1),'tail':(0,1,1),'tail2':(1,1,1)}
  col=np.zeros((NV,4));col[:,3]=1
  for k,w in G.items():col[:,:3]+=np.array(cols[k])[None,:]*w[:,None]
  ca=m.color_attributes.new('vis','FLOAT_COLOR','POINT')
  for i in range(NV):ca.data[i].color=col[i]
  sc=bpy.context.scene;sc.render.engine='BLENDER_WORKBENCH';sc.display.shading.light='FLAT';sc.display.shading.color_type='VERTEX'
  sc.render.resolution_x=sc.render.resolution_y=640;sc.render.film_transparent=True
  cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));sc.collection.objects.link(cam);sc.camera=cam;cam.data.type='ORTHO';cam.data.ortho_scale=1.2
  for name,(cx,cy,cz,rx,rz) in {'face':(3,0,0,90,90),'side':(0,-3,0,90,0),'back':(-3,0,0,90,-90),'top':(0,0,3,0,0)}.items():
    cam.location=(cx,cy,cz);cam.rotation_euler=(math.radians(rx),0,math.radians(rz));sc.render.filepath=f'/tmp/wvis-{name}.png';bpy.ops.render.render(write_still=True)
  sys.exit(0)
# ---------- material: base colour only (fur detail lives in the texture) ----------
mat=src.data.materials[0];nt=mat.node_tree;bsdf=[n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'][0]
for inp in ('Normal','Roughness','Metallic'):
  for lk in list(bsdf.inputs[inp].links):nt.links.remove(lk)
bsdf.inputs['Roughness'].default_value=.78;bsdf.inputs['Metallic'].default_value=0
for n in list(nt.nodes):
  if n.type in('NORMAL_MAP','SEPARATE_COLOR') or (n.type=='TEX_IMAGE' and not n.image.name.startswith('Color')):nt.nodes.remove(n)
img.scale(1024,1024)
# weld the tripo patches (they come split along every UV seam) so the decimator sees one closed surface
bm=bmesh.new();bm.from_mesh(src.data);bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5);bm.to_mesh(src.data);bm.free()
print('welded verts',len(src.data.vertices))
# ---------- LODs ----------
def dup(name):
  o=src.copy();o.data=src.data.copy();o.name=name;bpy.context.collection.objects.link(o);return o
def decimate(o,tris):
  m=o.data;m.calc_loop_triangles();n=len(m.loop_triangles)
  md=o.modifiers.new('dec','DECIMATE');md.ratio=tris/n;md.use_collapse_triangulate=True
  bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier='dec')
  o.data.calc_loop_triangles();print(o.name,'tris',len(o.data.loop_triangles))
lod0=dup('animal_lod0');lod1=dup('animal_lod1')
decimate(lod0,int(os.environ.get("LOD0","5200")));decimate(lod1,int(os.environ.get("LOD1","1100")))
bpy.data.objects.remove(src)
# ---------- eyelids: a fur shell per eye, hugging the head surface (ray-cast on THIS lod, so it follows the decimated shape).
# rest pose = open: the shell is tipped up and sunk into the head (hidden); blink rotates + scales it back onto the eye ----------
OPEN=.70;SINK=.88;RHO=float(os.environ.get('LIDR','.072'))
def lid(o,e,s,rings,segs,off):
  bm=bmesh.new();c=e['c'];a=e['a'];dist=(e['e']-c).length;up=(Vector((0,0,1))-a*a.z).normalized();side=a.cross(up).normalized()
  deps=bpy.context.evaluated_depsgraph_get();bvh=BVHTree.FromObject(o,deps)
  rot=Matrix.Translation(c)@Quaternion(side,OPEN).to_matrix().to_4x4()@Matrix.Scale(SINK,4)@Matrix.Translation(-c)
  def vert(off2):
    d=(a*dist+off2).normalized();hit=bvh.ray_cast(c,d)
    if hit[0] is None:return None
    return bm.verts.new(rot@(hit[0]+d*off))
  verts=[]
  for i in range(rings+1):
    row=[]
    for j in range(segs if i else 1):
      psi=2*math.pi*j/segs;row.append(vert((up*math.cos(psi)+side*math.sin(psi))*RHO*i/rings))
    verts.append(row)
  for j in range(segs):bm.faces.new((verts[0][0],verts[1][j],verts[1][(j+1)%segs]))
  for i in range(1,rings):
    for j in range(segs):bm.faces.new((verts[i][j],verts[i+1][j],verts[i+1][(j+1)%segs],verts[i][(j+1)%segs]))
  bmesh.ops.triangulate(bm,faces=bm.faces)
  me=bpy.data.meshes.new('lid');bm.to_mesh(me);bm.free()
  lo=bpy.data.objects.new('lid.'+s,me);bpy.context.collection.objects.link(lo)
  uv=me.uv_layers.new(name=o.data.uv_layers.active.name)
  for l in uv.data:l.uv=e['fur']
  me.materials.append(mat);vg=lo.vertex_groups.new(name='lid.'+s);vg.add(list(range(len(me.vertices))),1.,'REPLACE')
  for p in me.polygons:p.use_smooth=True
  bpy.ops.object.select_all(action='DESELECT');lo.select_set(True);o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.join()
  e['side']=side
for o,(r,sg,off) in ((lod0,(5,14,.004)),(lod1,(3,9,.007))):
  for s in 'LR':lid(o,eyes[s],s,r,sg,off)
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
B('tail',*L['tail'],'root');B('tail2',*L['tail2'],'tail')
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
BODY=['root','body','head','ear.L','ear.R','arm.L','arm.R','leg.L','leg.R','tail','tail2']
def armsUp(deg,wave=0):  # arms lift forward/up (rotate about the side axis), wave = side swing
  deg=deg*.2 if deg>0 else deg  # only the paws move (the arms are fused with the belly): keep the lift small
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
# blink: lids only (layered over every body clip). f: 0 = open (rest pose, tucked in), 1 = shut: the shell rotates down and scales out onto the eye
def lidQ(s,f):return {'lid.'+s:{'r':[(tuple(eyes[s]['side']),-math.degrees(OPEN)*f)],'s':(1+(1/SINK-1)*min(1,f*1.8),)*3}}
clip('blink',[(0,M(lidQ('L',0),lidQ('R',0))),(.07,M(lidQ('L',.9),lidQ('R',.9))),(.10,M(lidQ('L',1),lidQ('R',1))),(.15,M(lidQ('L',1),lidQ('R',1))),(.27,M(lidQ('L',0),lidQ('R',0)))],['lid.L','lid.R'])
# wink: ONE eye closes (slower than a blink, held); winkL/winkR = which eye. Lid tracks only.
winkQ=lidQ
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
