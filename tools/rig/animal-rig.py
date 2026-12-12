# SquishDoku animal pipeline (all species): weld + yaw-fix, decimate (2 LODs) + eyelid shells + armature + weights + clips -> GLB (webp 1024)
# Run: ~/opt/blender-4.2.3-linux-x64/blender -b --python tools/rig/animal-rig.py -- <animal-N> [out.glb]     (default out: src/models/<animal-N>.glb)
# All five: tools/rig/build-all.sh. The rigged + animated scene is saved to tools/rig/blend/<animal-N>-rig.blend (open it in Blender to tweak).
# New animal: drop its source GLB into $REFS, add a CFG entry (landmarks measured in Blender), run this script.
# Env: LOD0 (near tris, default 5200), LOD1 (light tris, default 1100), VIS=1 renders weight maps to /tmp/wvis-*.png and exits
# Per-animal setup lives in CFG below (source GLB, landmarks, weight tuning); everything else is shared, so all species get the same
# bone names and the same clips. Skeleton (w22): root > body(hips) > spine > chest > neck > head > ear.L/R, lid.L/R;
# chest > arm.L/R > paw.L/R; root > leg.L/R > foot.L/R; root > tail > tail2. The w22 bones (spine chest neck paw foot) sit inside
# the old ones' chains, so every older clip plays exactly as before (they key the new bones at rest).
import os,bpy,bmesh,mathutils,math,numpy as np,sys
from mathutils import Vector,Quaternion,Matrix
from mathutils.bvhtree import BVHTree
ARGS=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
NAME=ARGS[0] if ARGS else 'animal-1'
OUT=ARGS[1] if len(ARGS)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','src','models',NAME+'.glb')
REFS=os.environ.get('REFS','/workspace/squish-doku-refs/animals/')
HERE=os.path.dirname(os.path.abspath(__file__))
# Landmarks: Blender Z up, +X = face, L = -Y, 1 unit tall, feet at z=-.5.
# frame='fixed': measured after the yaw/shift (the mouse). frame='src': measured on the raw source; yaw comes from the eye pair.
# eyes: 'uv' = painted eye UV islands (found by hand), or 'guess' = (y,z) near each painted eye -> found by dense texture sampling.
# arm/leg/ear/tail: smoothstep ranges for the weight masks. lift: how far the paws may lift in hop/cheer, wave: side swing factor.
CFG={
 'animal-1':dict(what='mouse',src='animal-1-v2.glb',frame='fixed',yaw=-16.6,shift=(-.06,0),
   eyes=dict(uv={'L':(110/1024,1-312/1024),'R':(450/1024,1-62/1024)}),rho=.072,
   L=dict(root=(.06,0,-.5),hip=(.06,0,-.36),neck=(.10,0,-.03),top=(.12,0,.30),
    earL=((.02,-.22,.17),(.03,-.41,.36)),earR=((.03,.18,.27),(.05,.41,.45)),
    armL=((.20,-.20,-.09),(.37,-.09,-.19)),armR=((.20,.22,-.09),(.37,.16,-.19)),
    legL=((.10,-.20,-.33),(.20,-.155,-.47)),legR=((.10,.20,-.33),(.20,.16,-.47)),
    tail=((-.19,-.03,-.41),(-.36,-.20,-.33)),tail2=((-.36,-.20,-.33),(-.45,-.27,-.10))),
   head=(-.12,.0),HC=(.17,.0,.10),HR=(.30,.30,.24),
   arm=dict(r=(.045,.09),x=(.17,.30),t=.2,z=-.06),leg=dict(r=(.06,.13),z=(-.40,-.33)),
   ear=dict(r=(.20,.30),y=.15,z=-.02,out=(1.0,1.12),tt=(-.25,.45)),tail=dict(r=(.045,.10),x=(-.23,-.15)),lift=.2,wave=1),
 'animal-2':dict(what='bunny',src='animal-2.glb',frame='src',centre=(.015,.05),eyepct=30,eyemax=.3,rhok=1.25,lidoff=(.008,.011),
   eyes=dict(guess={'L':(-.04,.066),'R':(.145,.096)}),
   L=dict(root=(.03,.05,-.5),hip=(.03,.05,-.36),neck=(.06,.05,-.08),top=(.07,.05,.25),
    earL=((-.05,-.05,.17),(-.09,-.21,.42)),earR=((-.05,.10,.20),(-.08,.17,.47)),
    armL=((.07,-.08,-.10),(.17,-.04,-.21)),armR=((.07,.20,-.10),(.17,.17,-.21)),
    legL=((.02,-.06,-.33),(.08,-.06,-.47)),legR=((.02,.15,-.33),(.08,.15,-.47)),
    tail=((-.10,.05,-.33),(-.19,.05,-.37)),tail2=((-.19,.05,-.37),(-.23,.05,-.38))),
   head=(-.13,-.04),HC=(.05,.05,.06),HR=(.19,.21,.18),
   arm=dict(r=(.04,.08),x=(.06,.12),t=.25,z=-.10),leg=dict(r=(.055,.11),z=(-.40,-.33)),
   ear=dict(r=(.06,.11),y=None,z=.10,out=(.95,1.04),tt=(-.15,.4)),tail=dict(r=(.05,.09),x=(-.15,-.09)),lift=.3,wave=1),
 'animal-3':dict(what='bear',src='animal-3.glb',frame='src',centre=(0,.03),eyewin=.045,eyepct=25,eyemax=.25,rho=.058,edz=-.007,lidoff=(.008,.011),
   eyes=dict(guess={'L':(-.045,.20),'R':(.155,.237)}),
   L=dict(root=(0,.03,-.5),hip=(0,.03,-.33),neck=(.03,.03,.0),top=(.05,.03,.40),
    earL=((-.01,-.155,.295),(-.01,-.28,.39)),earR=((-.01,.14,.34),(-.01,.245,.45)),
    armL=((.08,-.20,.0),(.27,-.14,-.08)),armR=((.08,.25,.0),(.27,.22,-.08)),
    legL=((0,-.11,-.30),(.02,-.11,-.47)),legR=((0,.15,-.30),(.02,.15,-.47)),
    tail=((-.18,.03,-.27),(-.27,.03,-.29)),tail2=((-.27,.03,-.29),(-.30,.03,-.30))),
   head=(-.05,.05),HC=(.05,.03,.21),HR=(.25,.27,.23),
   arm=dict(r=(.05,.10),x=(.10,.19),t=.25,z=.06),leg=dict(r=(.06,.12),z=(-.38,-.31)),
   ear=dict(r=(.07,.12),y=None,z=.22,out=(.98,1.08),tt=(-.3,.4)),tail=dict(r=(.05,.09),x=(-.22,-.16)),lift=.35,wave=1),
 'animal-4':dict(what='pig',src='animal-4.glb',frame='src',centre=(0,0),front=.4,eyenorm=1,eyewin=.05,eyepct=25,eyemax=.25,rhok=1.35,furpct=.6,lidoff=(.008,.011),
   eyes=dict(guess={'L':(-.108,.253),'R':(.145,.206)}),
   L=dict(root=(0,0,-.5),hip=(0,0,-.33),neck=(.03,0,.03),top=(.05,0,.42),
    earL=((.04,-.155,.32),(.04,-.32,.41)),earR=((.04,.15,.365),(.04,.34,.25)),
    armL=((.05,-.22,-.02),(.19,-.27,-.13)),armR=((.05,.18,-.02),(.19,.21,-.15)),
    legL=((0,-.20,-.33),(0,-.21,-.47)),legR=((0,.14,-.33),(0,.14,-.47)),
    tail=((-.25,0,-.23),(-.33,0,-.25)),tail2=((-.33,0,-.25),(-.36,0,-.26))),
   head=(-.03,.07),HC=(.08,0,.22),HR=(.27,.29,.22),
   arm=dict(r=(.05,.10),x=(-9,-8.9),t=.3,z=.0),leg=dict(r=(.06,.12),z=(-.40,-.33)),
   ear=dict(r=(.08,.14),y=None,z=.18,out=(.98,1.08),tt=(-.2,.35)),tail=dict(r=(.04,.08),x=(-.28,-.22)),lift=.3,wave=1),
 'animal-5':dict(what='penguin',src='animal-5.glb',frame='src',centre=(0,.015),
   eyes=dict(guess={'L':(-.112,.213),'R':(.145,.225)}),eyewin=.05,eyewhite=.2,eyemax=.2,eyepct=60,rhok=1.3,lidoff=(.008,.011),
   L=dict(root=(0,0,-.5),hip=(0,0,-.33),neck=(.02,0,.02),top=(.04,0,.42),
    earL=((0,-.10,.33),(0,-.15,.40)),earR=((0,.10,.33),(0,.15,.40)),
    armL=((.05,-.29,-.01),(.05,-.40,-.23)),armR=((.05,.30,-.01),(.05,.41,-.23)),
    legL=((.03,-.18,-.38),(.12,-.18,-.48)),legR=((.03,.15,-.38),(.12,.15,-.48)),
    tail=((-.20,0,-.35),(-.30,0,-.40)),tail2=((-.30,0,-.40),(-.36,0,-.42))),
   head=(-.05,.06),HC=(.05,0,.22),HR=(.28,.30,.24),
   arm=dict(r=(.06,.11),x=(-9,-8.9),t=.15,z=.05),leg=dict(r=(.06,.11),z=(-.45,-.40)),
   ear=None,tail=dict(r=(.06,.10),x=(-.26,-.18)),lift=.45,wave=2.2),
}
A=CFG[NAME]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=REFS+A['src'])
src=[x for x in bpy.data.objects if x.type=='MESH'][0];m=src.data
bpy.context.view_layer.objects.active=src;src.select_set(True);bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
img=[i for i in bpy.data.images if i.name.startswith('Color')][0];W,H=img.size;px=np.array(img.pixels[:]).reshape(H,W,4)
uvl=m.uv_layers.active.data;uvs=np.zeros((len(m.vertices),2))
for l in m.loops:uvs[l.vertex_index]=uvl[l.index].uv
def tex(uv):return px[np.clip((uv[:,1]%1*H).astype(int),0,H-1),np.clip((uv[:,0]%1*W).astype(int),0,W-1),:3]
def sphere_fit(Q):
  c=Q.mean(0);R=.3
  for it in range(3):
    A_=np.c_[2*Q,np.ones(len(Q))];b=(Q**2).sum(1);x=np.linalg.lstsq(A_,b,rcond=None)[0];c=x[:3];R=float(np.sqrt(x[3]+c@c))
    r=np.abs(np.linalg.norm(Q-c,axis=1)-R);keep=r<max(1.5*r.std(),.004)
    if keep.sum()<20:break
    Q=Q[keep]
  return c,R
def xform(yaw,shift):return Matrix.Translation((shift[0],shift[1],0))@Matrix.Rotation(math.radians(yaw),4,'Z')
eyes={}
if A['frame']=='fixed':
  T=xform(A['yaw'],A['shift']);m.transform(T)
  P=np.array([v.co[:] for v in m.vertices])
  C=tex(uvs);lum=C@[.3,.59,.11];sat=(C.max(1)-C.min(1))/np.maximum(C.max(1),1e-3)
  for s,(u,v) in A['eyes']['uv'].items():
    sel=np.hypot(uvs[:,0]-u,uvs[:,1]-v)<.03;e=P[sel].mean(0)-np.array([0,0,.014])   # the vertex mean sits a little above the visible pupil
    near=np.linalg.norm(P-e,axis=1);reg=(near<.30)&(P[:,2]>-.04)&(np.abs(P[:,1])<.26)&(P[:,0]>.0)
    c,R=sphere_fit(P[reg]);a=e-c;a/=np.linalg.norm(a)
    ring=(near>.075)&(near<.15)&(lum>.55)&(sat<.26);med=np.median(C[ring],axis=0)
    idx=np.nonzero(ring)[0];fi=idx[np.argmin(np.linalg.norm(C[idx]-med,axis=1))]
    eyes[s]=dict(e=Vector(e),c=Vector(c),R=R,a=Vector(a),fur=uvs[fi],rho=A['rho'])
  sh=A['shift'];L={k:(tuple((p[0]+sh[0],p[1]+sh[1],p[2]) for p in v) if isinstance(v[0],tuple) else (v[0]+sh[0],v[1]+sh[1],v[2])) for k,v in A['L'].items()}
else:
  # dense samples over every triangle (position, uv, colour, normal): painted eyes are small, vertices alone are too coarse
  P=np.array([v.co[:] for v in m.vertices])
  m.calc_loop_triangles();TV=np.array([t.vertices[:] for t in m.loop_triangles]);TL=np.array([t.loops[:] for t in m.loop_triangles])
  LUV=np.array([d.uv[:] for d in uvl]);rng=np.random.default_rng(1)
  K=8;bc=rng.dirichlet((1,1,1),size=(len(TV),K))
  SP=np.einsum('tkj,tjd->tkd',bc,P[TV]).reshape(-1,3);SU=np.einsum('tkj,tjd->tkd',bc,LUV[TL]).reshape(-1,2)
  FN=np.cross(P[TV[:,1]]-P[TV[:,0]],P[TV[:,2]]-P[TV[:,0]]);FN/=np.maximum(np.linalg.norm(FN,axis=1),1e-12)[:,None];SN=np.repeat(FN,K,0)
  SC=tex(SU);SL=SC@[.3,.59,.11]
  E={}
  for s,(gy,gz) in A['eyes']['guess'].items():
    ew=A.get('eyewin',.06);win=(np.abs(SP[:,1]-gy)<ew)&(np.abs(SP[:,2]-gz)<ew)&(SN[:,0]>.3)
    # front-most surface only (no back-of-head samples)
    win&=SP[:,0]>SP[win,0].max()-A.get('front',.12)
    wi=np.nonzero(win)[0]
    if A.get('eyewhite'):  # eye inside a pale patch next to a dark cap: only count dark samples with pale fur close by (numpy brute force)
      pale=SP[wi[SL[wi]>.5]];dkc=wi[SL[wi]<A['eyewhite']]
      if len(dkc)>2000:dkc=dkc[::len(dkc)//2000]
      cnt=(np.linalg.norm(SP[dkc][:,None,:]-pale[None,::max(1,len(pale)//1500),:],axis=2)<.035).sum(1)
      keep=np.zeros(len(SP),bool);keep[dkc[cnt>=A.get('eyepale',25)]]=True;win=win&keep
      print('pale-surrounded dark samples',keep.sum())
    thr=min(A.get('eyemax',.16),np.percentile(SL[win],A.get('eyepct',12)));dk=win&(SL<thr)
    e=SP[dk].mean(0);rr=np.percentile(np.hypot(SP[dk,1]-e[1],SP[dk,2]-e[2]),90)
    # re-centre on the dark blob nearest the guess (drops stray dark texels such as a nose or a black cap edge)
    dk&=np.linalg.norm(SP-e,axis=1)<rr*1.2;e=SP[dk].mean(0);rr=np.percentile(np.linalg.norm(SP[dk]-e,axis=1),92)
    E[s]=(e,rr,dk.sum());print('eye',s,e.round(3),'r',round(rr,3),'n',dk.sum(),'thr',round(thr,3))
  d=E['R'][0]-E['L'][0];yaw=-math.degrees(math.atan2(d[0],d[1]))
  Rz=Matrix.Rotation(math.radians(yaw),4,'Z');cc=Rz@Vector((A['centre'][0],A['centre'][1],0));T=Matrix.Translation((-cc.x,-cc.y,0))@Rz
  print('auto yaw',round(yaw,2),'shift',round(-cc.x,3),round(-cc.y,3))
  m.transform(T);TN=np.array(T);tp=lambda p:(TN[:3,:3]@np.array(p)+TN[:3,3])
  P=np.array([v.co[:] for v in m.vertices]);SP=SP@TN[:3,:3].T+TN[:3,3]
  for s,(e,rr,_) in E.items():
    e=tp(e)+np.array([0,0,A.get('edz',0)]);near=np.linalg.norm(P-e,axis=1);reg=(near<.22)&(P[:,0]>e[0]-.18)
    c,R=sphere_fit(P[reg]);a=e-c;a/=np.linalg.norm(a)
    if A.get('eyenorm'):  # the head is not a sphere here (pig snout): aim along the mean surface normal around the eye instead
      SNt=SN@TN[:3,:3].T;nb=np.linalg.norm(SP-e,axis=1)<rr*2;a=SNt[nb].mean(0);a/=np.linalg.norm(a);R=.15;c=e-a*R
    sn=np.linalg.norm(SP-e,axis=1);ring=(sn>rr*1.25)&(sn<rr*2.4)&(SL>.25)&(SP[:,2]>e[2]+rr*.6)   # fur above the eye (the brow), not the paler muzzle
    med=SC[ring][np.argsort(SL[ring])[int(ring.sum()*A.get('furpct',.35))]];fi=np.nonzero(ring)[0][np.argmin(np.linalg.norm(SC[ring]-med,axis=1))]
    eyes[s]=dict(e=Vector(e),c=Vector(c),R=R,a=Vector(a),fur=SU[fi],rho=A.get('rho',float(np.clip(rr*A.get('rhok',1.3),.035,.085))))
  L={k:(tuple(tuple(tp(p)) for p in v) if isinstance(v[0],tuple) else tuple(tp(v))) for k,v in A['L'].items()}
  # weights below use thresholds measured on the source frame: evaluate them on the un-transformed positions
  Pw=np.array([v.co[:] for v in m.vertices]);Pw=(Pw-TN[:3,3])@TN[:3,:3]
for s,e in eyes.items():print('eye',s,np.array(e['e']).round(3),'sphere',np.array(e['c']).round(3),round(e['R'],3),'rho',round(e['rho'],3),'fur uv',np.round(e['fur'],3))
NV=len(P)
# ---------- weights on the full mesh (decimation keeps them) ----------
def seg_d(p,a,b):
  a=np.array(a);b=np.array(b);ab=b-a;t=np.clip(((p-a)@ab)/(ab@ab),0,1);return np.linalg.norm(p-(a+t[:,None]*ab),axis=1),t
def ss(e0,e1,x):t=np.clip((x-e0)/(e1-e0),0,1);return t*t*(3-2*t)
if A['frame']=='fixed':Pw=P;LW=L
else:LW=A['L']
z=Pw[:,2];x=Pw[:,0];y=Pw[:,1]
wHead=ss(*A['head'],z)
wBody=(1-wHead)*ss(-.47,-.30,z);wRoot=(1-wHead)*(1-ss(-.47,-.30,z))
G={'root':wRoot,'body':wBody,'head':wHead}
def local(name,w):
  for k in G:G[k]=G[k]*(1-w)
  G[name]=w
ar=A['arm'];lg=A['leg']
for s in 'LR':
  d,t=seg_d(Pw,*LW['arm'+s]);local('arm.'+s,(1-ss(*ar['r'],d))*ss(*ar['x'],x)*(t>ar['t'])*(z<ar['z']))
  d,t=seg_d(Pw,*LW['leg'+s]);local('leg.'+s,(1-ss(*lg['r'],d))*(1-ss(*lg['z'],z)))
# ears: whatever sticks out of the head ellipsoid near the ear segment; the outer part moves most (penguin: none, the bones stay unweighted)
if A['ear']:
  er=A['ear'];HC=np.array(A['HC']);HR=np.array(A['HR'])
  if A['frame']=='fixed':HC=HC+np.array([A['shift'][0],A['shift'][1],0])
  outside=np.linalg.norm((Pw-HC)/HR,axis=1)
  dd={s:seg_d(Pw,*LW['ear'+s])[0] for s in 'LR'}
  for s,sg in (('L',-1),('R',1)):
    a,b=np.array(LW['ear'+s][0]),np.array(LW['ear'+s][1]);ab=b-a;tt=((Pw-a)@ab)/(ab@ab)
    o='R' if s=='L' else 'L';side=(sg*y>er['y']) if er['y'] is not None else (dd[s]<dd[o])
    mask=(1-ss(*er['r'],dd[s]))*side*(z>er['z'])*ss(*er['out'],outside)
    local('ear.'+s,mask*ss(*er['tt'],tt))
# tail: two bones, the whole thing behind the body
d1,t1=seg_d(Pw,*LW['tail']);d2,t2=seg_d(Pw,*LW['tail2'])
dd=np.minimum(d1,d2);sp=np.where(d1<=d2,t1*.5,.5+t2*.5)
tm=(1-ss(*A['tail']['r'],dd))*(1-ss(*A['tail']['x'],x))
local('tail',tm*(1-ss(.35,.65,sp)));local('tail2',tm*ss(.35,.65,sp))
tot=sum(G.values());
for k in G:G[k]=G[k]/np.maximum(tot,1e-6)
# w22: hips/spine/chest/neck share the body weight along the hip->neck line; arms and legs hand their outer part to paw/foot
h0=np.array(LW['hip']);h1=np.array(LW['neck']);hv=h1-h0;tb=np.clip(((Pw-h0)@hv)/(hv@hv),0,1);wb=G.pop('body')
G['body']=wb*(1-ss(.2,.45,tb));G['spine']=wb*ss(.2,.45,tb)*(1-ss(.55,.75,tb));G['chest']=wb*ss(.55,.75,tb)*(1-ss(.85,.98,tb));G['neck']=wb*ss(.85,.98,tb)
for s in 'LR':
  for a,b,k in (('arm','paw',(.45,.72)),('leg','foot',(.5,.8))):
    _,t=seg_d(Pw,*LW[a+s]);w=G[a+'.'+s];G[b+'.'+s]=w*ss(*k,t);G[a+'.'+s]=w*(1-ss(*k,t))
for k,w in G.items():
  vg=src.vertex_groups.new(name=k);idx=np.nonzero(w>.004)[0]
  for i in idx:vg.add([int(i)],float(w[i]),'REPLACE')
for s in 'LR':
  if 'ear.'+s not in src.vertex_groups:src.vertex_groups.new(name='ear.'+s)
print('weights',{k:int((w>.5).sum()) for k,w in G.items()})
if os.environ.get('VIS'):
  import colorsys
  cols={'root':(.5,.5,.5),'body':(.1,.3,1),'spine':(.2,.5,.9),'chest':(.4,.2,.8),'neck':(.9,.9,.5),'paw.L':(.6,0,0),'paw.R':(.6,.3,0),'foot.L':(0,.5,0),'foot.R':(0,.3,.2),'head':(1,.8,0),'arm.L':(1,0,0),'arm.R':(1,.4,0),'leg.L':(0,1,0),'leg.R':(0,.6,.3),'ear.L':(1,0,1),'ear.R':(.6,0,1),'tail':(0,1,1),'tail2':(1,1,1)}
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
OPEN=.70;SINK=.88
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
      psi=2*math.pi*j/segs;row.append(vert((up*math.cos(psi)+side*math.sin(psi))*float(os.environ.get('LIDR',e['rho']))*i/rings))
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
LO=A.get('lidoff',(.004,.007))
for o,(r,sg,off) in ((lod0,(5,14,LO[0])),(lod1,(3,9,LO[1]))):
  for s in 'LR':lid(o,eyes[s],s,r,sg,off)
# ---------- armature ----------
ad=bpy.data.armatures.new('rig');arm=bpy.data.objects.new('animal',ad);bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm;bpy.ops.object.select_all(action='DESELECT');arm.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
def B(name,h,t,parent=None):
  b=ad.edit_bones.new(name);b.head=Vector(h);b.tail=Vector(t);b.roll=0
  if parent:b.parent=ad.edit_bones[parent]
  return b
lp=lambda a,b,t:tuple(a[i]+(b[i]-a[i])*t for i in range(3))
hp,nk=L['hip'],L['neck']
B('root',L['root'],L['hip']);B('body',hp,lp(hp,nk,.34),'root');B('spine',lp(hp,nk,.34),lp(hp,nk,.67),'body');B('chest',lp(hp,nk,.67),lp(hp,nk,.88),'spine')
B('neck',lp(hp,nk,.88),nk,'chest');B('head',nk,L['top'],'neck')
for s in 'LR':
  a0,a1=L['arm'+s];l0,l1=L['leg'+s]
  B('ear.'+s,*L['ear'+s],'head');B('arm.'+s,a0,lp(a0,a1,.55),'chest');B('paw.'+s,lp(a0,a1,.55),lp(a0,a1,1.15),'arm.'+s)
  B('leg.'+s,l0,lp(l0,l1,.6),'root');B('foot.'+s,lp(l0,l1,.6),lp(l0,l1,1.1),'leg.'+s)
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
BODY=['root','body','spine','chest','neck','head','ear.L','ear.R','arm.L','arm.R','paw.L','paw.R','leg.L','leg.R','foot.L','foot.R','tail','tail2']
def armsUp(deg,wave=0):  # arms lift forward/up (rotate about the side axis), wave = side swing
  deg=deg*A['lift'] if deg>0 else deg;wave=wave*A['wave'] # only the paws move (the arms are fused with the belly): keep the lift small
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
# ---- "the other way round" (w13): every animal starts SITTING; excluded = it STANDS UP; found = burrow, the neighbours RUN in.
# sit: hips drop and squash a little, legs point forward (feet out in front), body leans back, paws rest on the belly (loop 2.4 s, breathing)
SIT=lambda br=0,hd=0:M({'root':{'l':(0,0,-.10),'s':(1.05+.02*br,.9-.02*br,1.05+.02*br)},'leg.L':{'r':[(SIDE,-55)]},'leg.R':{'r':[(SIDE,-55)]},
  'body':{'r':[(SIDE,-7)]},'head':{'r':[(SIDE,8),(FWD,hd)]},'tail':{'r':[(SIDE,35)]}},armsUp(-12))
clip('sit',[(0,SIT()),(.6,SIT(1,-4)),(1.2,SIT()),(1.8,SIT(1,4)),(2.4,SIT())],BODY)
# stand: sit -> spring up onto the feet (anticipation, a small hop, settle in the plain standing pose = idle frame 0)
clip('stand',[
 (0,SIT()),
 (.10,M(SIT(),{'root':{'l':(0,0,-.11),'s':(1.12,.84,1.12)}})),
 (.24,M({'root':{'l':(0,0,.10),'s':(.92,1.12,.92)},'ear.L':{'r':[(FWD,10)]},'ear.R':{'r':[(FWD,-10)]}},armsUp(30,8))),
 (.36,M({'root':{'l':(0,0,0),'s':(1.1,.9,1.1)}},armsUp(-6))),
 (.48,M({'root':{'s':(.98,1.03,.98)}},armsUp(0))),
 (.56,{}),
],BODY)
# run: quick scamper loop (legs alternate, body leans forward and bobs, paws pump), 0.36 s
RUN=lambda a,z:M({'root':{'l':(0,0,z)},'body':{'r':[(SIDE,12)]},'head':{'r':[(SIDE,-8)]},'leg.L':{'r':[(SIDE,a)]},'leg.R':{'r':[(SIDE,-a)]},
  'arm.L':{'r':[(SIDE,a*.8)]},'arm.R':{'r':[(SIDE,-a*.8)]},'ear.L':{'r':[(SIDE,-20)]},'ear.R':{'r':[(SIDE,-20)]},'tail':{'r':[(SIDE,-15)]}})
clip('run',[(0,RUN(38,0)),(.09,RUN(0,.06)),(.18,RUN(-38,0)),(.27,RUN(0,.06)),(.36,RUN(38,0))],BODY)
# sitcheer: the found animal stays seated and cheers (bounce on the bottom, paws up and waving), loop 0.9 s
clip('sitcheer',[
 (0,  M(SIT(),armsUp(60))),
 (.2, M(SIT(),{'root':{'l':(0,0,-.03),'s':(.98,.96,.98)},'ear.L':{'r':[(FWD,14)]},'ear.R':{'r':[(FWD,-14)]}},armsUp(160,28))),
 (.45,M(SIT(),{'root':{'l':(0,0,-.085),'s':(1.1,.86,1.1)},'head':{'r':[(FWD,-8),(SIDE,8)]}},armsUp(150,-20))),
 (.65,M(SIT(),{'root':{'l':(0,0,-.04),'s':(.99,.95,.99)}},armsUp(165,25))),
 (.9, M(SIT(),armsUp(60))),
],BODY)
# dig (1.0 s, once): bends over and scoops with alternating paws, head bobbing, bottom wiggle; the game flings dirt at the paw beats
DIG=lambda l,r,bd,hd,z=0:M(SIT(),{'root':{'l':(0,0,-.10+z)},'body':{'r':[(SIDE,-7+bd)]},'head':{'r':[(SIDE,8+hd)]},'tail':{'r':[(SIDE,35),(FWD,10*(1 if l>r else -1))]}},{'arm.L':{'r':[(SIDE,-l)]},'arm.R':{'r':[(SIDE,-r)]}})
clip('dig',[
 (0,  DIG(10,10,0,0)),
 (.12,DIG(55,10,10,12,-.01)),
 (.25,DIG(-20,50,16,16,-.02)),
 (.38,DIG(55,-20,16,14,-.02)),
 (.5, DIG(-20,50,16,16,-.02)),
 (.62,DIG(55,-20,16,14,-.02)),
 (.74,DIG(-20,50,16,16,-.02)),
 (.88,DIG(30,30,8,6,-.01)),
 (1.0,DIG(10,10,0,0)),
],BODY)
exec(open(os.path.join(HERE,'burrow-clips.py')).read())   # w22: burrow (dig + jump + headfirst dive), leap (neighbours), see that file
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
os.makedirs(os.path.join(HERE,'blend'),exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE,'blend',NAME+'-rig.blend'),compress=True)
print('EXPORTED',OUT)
