# SquishDoku w22 burrow clips, exec'd by animal-rig.py after the shared clips (uses its BODY, clip(), A, SIDE/FWD/UP).
# Hand-keyed as functions of time and sampled on every frame (30 fps), so arcs, overlap and follow-through come out exactly.
#   burrow (2.32 s, w24 timeline): ready (look down, rub paws, bottom wiggle) -> dig: 6 alternating scoops, body rocks, head bobs,
#                    ears + tail follow through -> crouch (anticipation squash) -> jump: stretch, tuck, forward flip about the
#                    body centre -> headfirst dive pose (arms ahead, stretched) -> feet stick out and kick -> zip (legs together).
#   leap   (1.05 s): the same from the crouch on (neighbours that ran to the rim).
# The game (src/animals.mjs, DIG table) moves the animal along the jump arc to the hole and sinks it; the clip never translates.
# Keep these times in sync with DIG in src/animals.mjs.
READY,DIG_END,CROUCH,JUMP,DIVE,WIG,ZIP=.25,1.0,1.18,1.5,1.62,1.95,2.05   # pose times of burrowPose() (the 'leap' clip plays them as they are)
# w24: the finder's own 'burrow' clip plays on a stretched timeline: a longer crouch (anticipation), then a ~.5 s hang time in the air
# (was .3 s) before the dive. BW maps clip time -> pose time; the new key times are DIG in src/animals.mjs (CROUCH 1.0, JUMP 1.28, LAND 1.77, DIVE 1.89, WIG 2.22, PLOP 2.32).
BW=[(0.,0.),(1.0,1.0),(1.28,1.18),(1.77,1.5),(2.32,2.05)]
def warp(t):
  for (a,b),(c,d) in zip(BW,BW[1:]):   # points are (clip time, pose time)
    if t<=c:return b+(d-b)*(t-a)/(c-a)
  return BW[-1][1]
SCOOP=.25   # one L+R cycle; scoop beats (paw at its back-most point, dirt flies) at .3125 + k*.125
def _sm(a,b,x):
  t=min(1.,max(0.,(x-a)/(b-a)));return t*t*(3-2*t)
def _io(x):x=min(1.,max(0.,x));return 4*x*x*x if x<.5 else 1-pow(-2*x+2,3)/2
LIFT=A['lift'];HC=.45
def burrowPose(t):
  sin=math.sin;tau=2*math.pi
  P={b:{'rs':0.,'rf':0.,'ru':0.,'l':[0.,0.,0.],'s':[1.,1.,1.]} for b in BODY}
  def add(b,k,v):P[b][k]+=v
  look=_sm(0,.2,t)*(1-_sm(1.15,1.3,t))                 # bent over the hole
  rw=_sm(0,.05,t)*(1-_sm(.19,.27,t))                   # ready wiggle
  env=_sm(.2,.3,t)*(1-_sm(.95,1.03,t))                 # dig motion
  ph=tau*(t-READY)/SCOOP
  cr=_sm(.98,1.15,t)*(1-_sm(1.18,1.24,t))              # crouch
  st=_sm(1.18,1.22,t)*(1-_sm(1.25,1.33,t))             # take-off stretch
  tk=_sm(1.25,1.31,t)*(1-_sm(1.39,1.46,t))             # tuck
  F=180*_io((t-1.2)/.3)                                # forward flip
  dv=_sm(1.41,1.49,t)                                  # dive pose (held to the end)
  wg=_sm(1.6,1.65,t)*(1-_sm(1.92,1.97,t))              # feet kick
  zp=_sm(1.93,2.0,t)
  trail=sin(math.pi*min(1,max(0,(t-1.2)/.32)))         # ears/tail trail behind the flip
  # spine chain: bend over + rock with every scoop (overlapping phases down the chain)
  add('body','rs',12*look+9*env*sin(2*ph)+10*cr+12*tk);add('spine','rs',8*look+4*env*sin(2*ph-.6)+18*tk);add('chest','rs',6*look+3*env*sin(2*ph-1.2)+12*tk)
  add('chest','rf',10*env*sin(ph));add('body','rf',-4*env*sin(ph)+6*rw*sin(t*tau*9+1))
  add('neck','rs',6*look+8*tk);add('head','rs',10*look+10*env*sin(2*ph-1.6)-14*cr+22*tk-12*dv)
  add('head','rf',4*env*sin(ph-.8))
  add('root','ru',9*rw*sin(t*tau*9))
  # arms: rub paws (ready) -> alternating scoops (negative = forward/up) -> swing back (crouch) -> up (take-off) -> in (tuck) -> ahead (dive)
  ahead=-min(110,170*LIFT*2.5)
  for s,o in (('L',0.),('R',math.pi)):
    sg=1 if s=='L' else -1
    add('arm.'+s,'rs',-30*rw+sg*15*rw*sin(t*tau*12)+env*(28+80*sin(ph+o))+45*cr-60*st+30*tk+ahead*dv)
    add('paw.'+s,'rs',-20*rw+env*60*sin(ph+o-1.2)+20*cr-25*st-30*dv)
    add('leg.'+s,'rs',(8 if s=='L' else -6)*look-22*cr+10*st-70*tk+10*dv+(sg*40*wg*sin(tau*7*(t-1.6)+(0 if s=='L' else .6)))-10*zp)
    add('foot.'+s,'rs',-15*cr+20*st+25*dv+30*wg*sin(tau*7*(t-1.6)-1.2+(0 if s=='L' else .6)))
    add('ear.'+s,'rs',8*look-env*10*sin(2*ph-1.8)-18*cr-25*trail-35*dv)
    add('ear.'+s,'rf',sg*(10*rw+6*env*sin(ph-1)+8*st))
  add('tail','rs',20*look+25*cr+30*tk-20*dv-15*trail);add('tail2','rs',10*look+15*cr-15*trail)
  add('tail','ru',env*28*sin(ph-1)+35*wg*sin(tau*9*(t-1.6)));add('tail2','ru',env*32*sin(ph-2)+30*wg*sin(tau*9*(t-1.6)-1))
  # root: squash on each scoop, crouch squash, stretch at take-off, slight tuck, long stretch in the dive; flip about the body centre
  sy=1-.05*env*(.5+.5*sin(2*ph))-.28*cr+.28*st-.08*tk+.3*dv+.08*zp-.06*rw*(.5+.5*sin(t*tau*9))
  sx=1+.04*env*(.5+.5*sin(2*ph))+.2*cr-.15*st+.05*tk-.2*dv-.05*zp
  P['root']['s']=[sx,sy,sx]
  P['root']['rs']=F;P['root']['rf']=5*wg*sin(tau*3.5*(t-1.6))
  th=math.radians(F);P['root']['l']=[-HC*sy*math.sin(th),0.,HC-HC*sy*math.cos(th)-.03*env*(1-sin(2*ph))]
  return P
def _toM(P):
  return {b:{'r':[(SIDE,v['rs']),(FWD,v['rf']),(UP,v['ru'])],'l':tuple(v['l']),'s':tuple(v['s'])} for b,v in P.items()}
def _sampled(name,t0,t1,w=lambda t:t):
  n=round((t1-t0)*FPS);clip(name,[(k/FPS,_toM(burrowPose(w(t0+k/FPS)))) for k in range(n+1)],BODY)
_sampled('burrow',0,BW[-1][0],warp)
_sampled('leap',DIG_END,ZIP)
# w24 'hide' (held): the animals in FRONT of the digger duck out of its way - a quick crouch (modest squash, not a pancake), head tucked
# down, ears flattened back along the head, both paws up over the eyes; after a beat it peeks (head up a little, paws slip down).
# The game plays it when the dig starts and releases it with the 'hop' clip right before the dive (src/animals.mjs squash()).
def _hide(t):
  e=_sm(0,.2,t);pk=_sm(.62,.78,t)               # crouch in, peek
  P={b:{'rs':0.,'rf':0.,'ru':0.,'l':[0.,0.,0.],'s':[1.,1.,1.]} for b in BODY}
  def add(b,k,v):P[b][k]+=v
  sh=math.sin(t*2*math.pi*7)*(1-pk)*e           # tiny shiver
  add('body','rs',20*e-6*pk);add('spine','rs',14*e-4*pk);add('chest','rs',8*e);add('neck','rs',16*e-12*pk);add('head','rs',26*e-30*pk)
  add('head','rf',3*sh)
  for s in 'LR':
    sg=1 if s=='L' else -1
    add('arm.'+s,'rs',-95*e+55*pk);add('paw.'+s,'rs',-60*e+35*pk);add('arm.'+s,'rf',sg*6*sh)
    add('leg.'+s,'rs',-24*e);add('foot.'+s,'rs',-14*e)
    add('ear.'+s,'rs',-55*e+25*pk);add('ear.'+s,'rf',sg*(-8*e))
  add('tail','rs',18*e);add('tail2','rs',10*e)
  sy=1-.24*e+.05*pk;sx=1+.1*e-.02*pk
  P['root']['s']=[sx,sy,sx];P['root']['l']=[0.,0.,-.0]
  return P
clip('hide',[(k/FPS,_toM(_hide(k/FPS))) for k in range(int(1.0*FPS)+1)],BODY)
