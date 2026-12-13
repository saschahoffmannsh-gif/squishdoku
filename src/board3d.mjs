// SquishDoku 3D board: one seamless 3D lawn (src/meadow3d.mjs) on Squish Attack's glass table, seen through
// Squish Attack's own tilted camera. The table pieces are the unmodified Squish Attack modules in
// /vendor/squish-attack (copied from saschahoffmannsh-gif/squish-attack @ 9a61cc9, worktree launch-26);
// this file arranges the N x N meadow on it, maps touches to fields and animates the field states.
// What stands ON a field (region tokens now, animals and the cage later) lives in src/field-fx.mjs.
// NOTE: import specifiers must match the vendor files' own specifiers (including ?v=…), otherwise ES modules
// would load twice.
import {createSquishGraphics,THREE,PARAMETERS} from '../vendor/squish-attack/squish/squish-graphics.js?v=play-sharp-1';
import {applyNeonGlassLighting} from '../vendor/squish-attack/game/gel-lighting.mjs?v=launch-26';
import {configureRenderQuality} from '../vendor/squish-attack/game/render-quality.mjs?v=launch-26';
import {installCleanScreen} from '../vendor/squish-attack/game/clean-screen.mjs?v=launch-26';
import {createMeadow} from './meadow3d.mjs?v=w25';
// w23: clean, light region hues for the meadow (flowers + a whisper in the grass); same colour family as the tokens
const REGION_PASTEL={1:'#5ab8ff',2:'#ff6f7d',3:'#ffe14a',4:'#ffa552',5:'#b58cff',7:'#ff8fd0',8:'#46e0c0',9:'#ffffff'};
import {createFieldFx,OCCUPANT_COLORS} from './field-fx.mjs?v=w25';
import {DIG,VIEW} from './animals.mjs?v=w25';

const P=PARAMETERS;
let lightingApplied=false;
export function createBoard3D(host){
  // the table's own light setup (Squish Attack); camera: PARAMETERS.camera + clean-screen's fit, unchanged
  if(!lightingApplied){applyNeonGlassLighting(P);lightingApplied=true;}
  const graphics=createSquishGraphics(host,{tiles:[],bindPointer:false,autoStart:false,alpha:true});
  graphics.bloom.enabled=false;
  let dirty=true;
  function requestFrame({shadows=false}={}){dirty=true;if(shadows){if(graphics.quality?.invalidateShadows)graphics.quality.invalidateShadows();else graphics.renderer.shadowMap.needsUpdate=true;}}
  configureRenderQuality(graphics);
  const setSize=graphics.renderer.setSize.bind(graphics.renderer);
  graphics.renderer.setSize=(...a)=>{setSize(...a);requestFrame({shadows:true});};
  const setting=installCleanScreen(graphics,host,{direct:true});
  const scene=graphics.scene,camera=graphics.camera;
  // the stone table, its bowls and the chrome frame stay out: the board is a garden cushion on the meadow
  scene.traverse(o=>{if(/^(Stone_|25_recessed_bowls|Chrome_frame$)/.test(o.name))o.visible=false;});
  // installCleanScreen re-fits the camera from its own ResizeObserver; this one is created after it,
  // so it runs after the re-fit and redraws: the on-demand renderer would otherwise keep showing the
  // old picture while touches already map through the new camera.
  const refit=new ResizeObserver(()=>{fx.setPointScale(graphics.renderer.domElement.height*.9);cam.dirty=true;requestFrame({shadows:true});});
  refit.observe(host);if(host.parentElement?.querySelector(':scope > .board-slot'))refit.observe(host.parentElement.querySelector(':scope > .board-slot'));
  const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
  // lawn density: full on real GPUs; software renderers (SwiftShader/llvmpipe: headless test browsers, devices
  // without a GPU) get a lighter lawn so the animations and tests keep up. ?lawn=0.5 forces a value.
  const lawnQ=(()=>{const f=+new URLSearchParams(location.search).get('lawn');if(f>0)return Math.min(1,f);
    try{const gl=graphics.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
      const name=String(gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER));
      if(/swiftshader|llvmpipe|softpipe|software/i.test(name))return .65;}catch{}
    return 1;})();
  const meadow=createMeadow(scene,{quality:lawnQ}),fx=createFieldFx(scene,{idleHz:(()=>{const v=new URLSearchParams(location.search).get('idle');return v!=null?+v:lawnQ<1?0:30;})()});
  fx.onHerdReady(()=>{ // the GLB arrives after the level's prewarm: link the herd/contact-shadow programs now (hidden by the home screen or during play)
    fx.warm(true);try{graphics.renderer.compile(scene,camera);graphics.render(0);}catch(e){console.warn('herd prewarm',e);}finally{fx.warm(false);}
    requestFrame({shadows:true});});

  // ---------- board layout ----------
  // Y0 = lawn base on the glass, HU = height unit: lift 1.2 = top of a field's occupant
  let N=5,pitch=P.board.pitch,cells=[],Y0=P.board.top,HU=.1;
  const SPACING=1.03;
  function cellPos(r,c){return new THREE.Vector3((c-(N-1)/2)*pitch,P.board.floor,(r-(N-1)/2)*pitch);}
  function build(level,colorOf){
    clear();
    N=level.N;pitch=P.board.pitch*5/N*SPACING;Y0=P.board.top+.02;
    meadow.build(N,pitch,Y0);fx.setBoard(N);
    for(let r=0;r<N;r++)for(let c=0;c<N;c++){
      const g=level.regions[r].charCodeAt(c)-97,value=colorOf(g);
      const cl={r,c,i:r*N+c,value,state:'normal',anim:null,seq:0,
        spring:{held:false,releaseQueued:false,comp:0,vel:0},amp:0,wt:Math.random()*9,dim:0,gold:0,red:0,mark:0,occ:1,x:0,gone:false};
      cells.push(cl);cl.at=groundOf(cl);
      fx.setOccupant(cl.i,value,cl.at,.18+r*.07+c*.045,g); // the animals hop in row by row
    }
    meadow.setRegions(cells.map(cl=>level.regions[cl.r].charCodeAt(cl.c)-97),Array.from({length:12},(_,g)=>REGION_PASTEL[colorOf(g)]||OCCUPANT_COLORS[colorOf(g)]||'#ffffff'));
    HU=(pitch*.25+.03)/1.2;
    prewarm();
    requestFrame({shadows:true});
  }
  // link the meadow, token, halo/sparkle and puff programs at level load, so the first hold or pop never hitches
  let warmed=false;
  function prewarm(){
    if(warmed)return;
    fx.warm(true);
    try{graphics.renderer.compile(scene,camera);graphics.render(0);warmed=true;}catch(e){console.warn('prewarm',e);}
    finally{fx.warm(false);}
  }
  function clear(){cam.on=false;fx.clear();cells=[];requestFrame({shadows:true});}
  const cellAt=(r,c)=>cells[r*N+c];
  const groundOf=cl=>{const p=cellPos(cl.r,cl.c);return {x:p.x,y:meadow.groundAt(p.x,p.z)+.03,z:p.z,pitch};};

  // ---------- w23 camera push-in during the dig (Sascha) ----------
  // The camera eases ~32% closer to the hole and ~11° lower, holds through the scoops and the dive, then eases back while the
  // neighbours run in. It is a pure view transform of the fitted camera (position, orientation, projection offset), recomputed from
  // the fitted base every frame, so picking (which uses the camera) always matches the picture. Skipped for reduced motion.
  const reduceMQ=matchMedia('(prefers-reduced-motion: reduce)');
  const cam={on:false,t0:0,hole:new THREE.Vector3(),base:null,applied:null,dirty:false,k:0};
  const PUSH=.55,TILT=17*Math.PI/180,IN=.6,OUT0=2.9,OUT1=3.9,CEN_X=1,CEN_Y=1,Y_AIM=-.28;   // w24: ~2.2x closer, 17° lower, the digger's cell centred (x clamped to the board edge)
  const _cv=new THREE.Vector3(),_cq=new THREE.Quaternion(),_cd=new THREE.Vector3(),_cl=new THREE.Vector3();
  const easeIO=t=>{t=Math.max(0,Math.min(1,t));return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;};
  function camStart(at){{const bp=cam.applied&&cam.base?cam.base.p:camera.position;VIEW.x=bp.x;VIEW.z=bp.z;}if(reduceMQ.matches)return;{const tb=document.getElementById('tut-bubble');if(tb&&!tb.hidden&&tb.getBoundingClientRect().height>0)return;}   // w24: no push-in during the guided missions: the zoomed board would cover the tutorial bubble (SE)
    const o=fx.holeOf(at);cam.hole.set(o.x,o.y,o.z);cam.t0=clock;cam.on=true;}
  function camAmount(t){return t<IN?easeIO(t/IN):t<OUT0?1:t<OUT1?1-easeIO((t-OUT0)/(OUT1-OUT0)):0;}
  function camReapply(){if(cam.applied&&cam.pushed){const P2=cam.pushed;camera.position.copy(P2.p);camera.quaternion.copy(P2.q);camera.projectionMatrix.copy(P2.pm);camera.projectionMatrixInverse.copy(P2.pmi);camera.updateMatrixWorld();}}
  function camRestore(){if(cam.applied)cam.pushed={p:camera.position.clone(),q:camera.quaternion.clone(),pm:camera.projectionMatrix.clone(),pmi:camera.projectionMatrixInverse.clone()};
    if(cam.applied&&camera.position.equals(cam.applied.p)){camera.position.copy(cam.base.p);camera.quaternion.copy(cam.base.q);
      camera.projectionMatrix.copy(cam.base.pm);camera.projectionMatrixInverse.copy(cam.base.pmi);}cam.applied=null;cam.k=0;}
  const _m4=new THREE.Matrix4(),_one=new THREE.Vector3(1,1,1),_pa=new THREE.Vector3(),_pb=new THREE.Vector3();
  function camStep(){
    if(!cam.on){if(cam.applied)camRestore();return false;}
    // a refit (resize) since the last frame replaced the camera: that is the new base
    if(!cam.applied||!camera.position.equals(cam.applied.p)||cam.dirty){cam.base={p:camera.position.clone(),q:camera.quaternion.clone(),pm:camera.projectionMatrix.clone(),pmi:camera.projectionMatrixInverse.clone()};cam.dirty=false;}
    else camRestore();
    const t=clock-cam.t0,k=camAmount(t);
    if(t>=OUT1){cam.on=false;cam.applied=null;cam.k=0;return true;}
    cam.k=k;if(k<=0){cam.applied=null;return true;}
    const B=cam.base;
    _cv.copy(B.p).sub(cam.hole).multiplyScalar(1-PUSH*k);          // closer
    const horiz=Math.hypot(_cv.x,_cv.z),len=_cv.length();
    if(horiz>1e-4){const el2=Math.atan2(_cv.y,horiz)-TILT*k,f=Math.cos(el2)*len/horiz;_cv.x*=f;_cv.z*=f;_cv.y=Math.sin(el2)*len;}   // lower angle
    camera.position.copy(cam.hole).add(_cv);camera.quaternion.copy(B.q);camera.updateMatrixWorld();
    // keep the hole at its original screen spot: offset the projection by the difference
    _m4.compose(B.p,B.q,_one).invert();
    _pb.copy(cam.hole).applyMatrix4(_m4).applyMatrix4(B.pm);
    _pa.copy(cam.hole).project(camera);
    // w24: centre the digger's cell. Horizontal shift is clamped so the board's side edges never come inside the screen (no empty margin).
    const sxd=-_pb.x*CEN_X*k,syd=(Y_AIM-_pb.y)*CEN_Y*k;let sx=sxd;
    const hw=((N-1)/2+.5)*pitch;
    _cl.set(-hw,cam.hole.y,cam.hole.z).project(camera);const eL=_cl.x-_pa.x+_pb.x;
    _cl.set(hw,cam.hole.y,cam.hole.z).project(camera);const eR=_cl.x-_pa.x+_pb.x;
    sx=Math.max(Math.min(0,1-eR),Math.min(sx,Math.max(0,-1-eL)));
    camera.projectionMatrix.copy(B.pm);camera.projectionMatrix.elements[8]-=(_pb.x-_pa.x)+sx;camera.projectionMatrix.elements[9]-=(_pb.y-_pa.y)+syd;   // ndc shifts by -elements[8]
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    cam.applied={p:camera.position.clone()};
    return true;
  }
  // ---------- picking / projection ----------
  // The canvas rect is read fresh on every call (no cached rect), so rules bar folding, the tutorial
  // bubble or an iOS viewport change can never shift the touch mapping.
  function screenRay(x,y){const rc=graphics.renderer.domElement.getBoundingClientRect();pointer.set((x-rc.left)/rc.width*2-1,-(y-rc.top)/rc.height*2+1);ray.setFromCamera(pointer,camera);}
  const pickPlane=()=>new THREE.Plane(new THREE.Vector3(0,1,0),-(Y0+HU*1.1));
  const cellOfPoint=p=>{if(!p)return null;const c=Math.round(p.x/pitch+(N-1)/2),r=Math.round(p.z/pitch+(N-1)/2);return r<0||c<0||r>=N||c>=N?null:cellAt(r,c);};
  // the lawn is low and flat: the field under the finger is the one at occupant height
  function pick(x,y){
    screenRay(x,y);
    const p=ray.ray.intersectPlane(pickPlane(),new THREE.Vector3());
    const cl=cellOfPoint(p);if(!cl)return null;
    const {r,c}=cl;
    return {r,c,local:{x:p.x-(c-(N-1)/2)*pitch,z:p.z-(r-(N-1)/2)*pitch},world:p};
  }
  function worldOf(x,y){screenRay(x,y);return ray.ray.intersectPlane(pickPlane(),new THREE.Vector3());}
  // lift: height in height units (1.2 = meadow top); dz: offset toward the camera in cell pitches
  function screenOf(r,c,lift=1.2,dz=0){
    const v=cellPos(r,c);v.y=Y0+HU*lift;v.z+=dz*pitch;v.project(camera);
    const rc=graphics.renderer.domElement.getBoundingClientRect();
    const v2=cellPos(r,c+1);v2.y=Y0+HU*lift;v2.z+=dz*pitch;v2.project(camera);
    return {x:rc.left+(v.x+1)/2*rc.width,y:rc.top+(1-v.y)/2*rc.height,size:Math.abs(v2.x-v.x)/2*rc.width};
  }
  // screen rect of the chrome frame (outer edge) for the CSS glass plate under the canvas
  // w24: rects always describe the UN-pushed board (tutorial bubble, layout): evaluate on the base camera, then put the pushed pose back exactly
  function onBase(fn){if(!(cam.applied&&cam.base))return fn();
    const sv={p:camera.position.clone(),q:camera.quaternion.clone(),pm:camera.projectionMatrix.clone(),pmi:camera.projectionMatrixInverse.clone()},B=cam.base;
    camera.position.copy(B.p);camera.quaternion.copy(B.q);camera.projectionMatrix.copy(B.pm);camera.projectionMatrixInverse.copy(B.pmi);camera.updateMatrixWorld();
    try{return fn();}finally{camera.position.copy(sv.p);camera.quaternion.copy(sv.q);camera.projectionMatrix.copy(sv.pm);camera.projectionMatrixInverse.copy(sv.pmi);camera.updateMatrixWorld();}}
  function frameRect(){return onBase(frameRectRaw);}
  function frameRectRaw(){
    const H=2*P.board.pitch+P.board.cavityHalf+.28+.12,rc=graphics.renderer.domElement.getBoundingClientRect();
    const pts=[[-H,-H],[H,-H],[-H,H],[H,H]].map(([x,z])=>{const v=new THREE.Vector3(x,P.board.top,z).project(camera);return [rc.left+(v.x+1)/2*rc.width,rc.top+(1-v.y)/2*rc.height];});
    const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),l=Math.min(...xs),t=Math.min(...ys);
    return {left:l,top:t,width:Math.max(...xs)-l,height:Math.max(...ys)-t};
  }
  function boardRect(){return onBase(boardRectRaw);}
  function boardRectRaw(){const a=screenOf(0,0),b=screenOf(N-1,N-1);const h=a.size*.6;return {left:a.x-h,top:a.y-h,width:b.x-a.x+2*h,height:b.y-a.y+2*h};}

  // ---------- field motion ----------
  // A field reacts like soft turf: grass and occupant dip under the finger, spring back with a little bounce.
  // lift (pitches) = sequence offset + press spring + wobble; written to the lawn's state texture.
  let clock=0;
  function animate(cell,dur,fn,done){cell.anim={t0:clock,dur,fn,done};requestFrame();}
  const ease=t=>1-Math.pow(1-t,3);
  const backOut=t=>{const c=1.9;return 1+(c+1)*Math.pow(t-1,3)+c*Math.pow(t-1,2);};
  const DIP=.075;          // lift per unit of squash (sy 1 → 0)
  function setScale(cl,sx,sy){cl.seq=(sy-1)*DIP;}
  function wobble(cl,power=.25){cl.amp=Math.max(cl.amp,Math.min(1,power));requestFrame();}
  function live(cl){const s=cl.spring;return cl.amp>.02||s.held||s.releaseQueued||s.comp!==0||s.vel!==0;}
  function stepSpring(cl,dt){
    const s=cl.spring;dt=Math.min(dt,1/30);
    if(s.releaseQueued){s.held=false;s.releaseQueued=false;s.vel-=1.4;cl.amp=Math.max(cl.amp,.3);}
    const target=s.held?.11:0,K=s.held?320:210,C=s.held?30:10;
    s.vel+=(K*(target-s.comp)-C*s.vel)*dt;s.comp+=s.vel*dt;
    if(!s.held&&Math.abs(s.comp)<.002&&Math.abs(s.vel)<.02){s.comp=0;s.vel=0;}
    cl.wt+=dt;cl.amp=cl.amp>.02?Math.min(1,cl.amp)*Math.exp(-dt*6):0;
  }
  function write(cl){
    const lift=cl.seq-cl.spring.comp*.42+cl.amp*.03*Math.sin(cl.wt*21);
    if(meadow.set(cl.i,{lift,dim:cl.dim,gold:cl.gold,red:cl.red}))dirty=true;
    fx.occupant(cl.i,cl.occ,lift*pitch*.6);fx.excluded(cl.i,cl.x,cl.at,cl.xInstant);
  }
  function press(cl){const s=cl.spring;s.held=true;s.releaseQueued=false;s.comp=Math.max(.04,s.comp);s.vel=0;}
  function release(cl){if(cl.spring.held)cl.spring.releaseQueued=true;}

  // pop sequence timing (seconds) and shape
  const EX_DIM=.42; // grass dim of an excluded field (the standing animal is the main signal)
  const POP_GAP=.11;let lastBoom=-1,popIndex=0; // min. spacing between two pops in a swipe (s)
  const SEQ={squash:.09,spring:.08,wobble:.15,swell:.1,flat:.42,bulge:.2,overshoot:.12,amount:.2};
  function squashSequence(cl,withSwell,done){
    cl.spring.held=false;cl.spring.releaseQueued=false;
    const a=SEQ.squash,b=a+SEQ.spring,w=b+SEQ.wobble,T=w+(withSwell?SEQ.swell:0);
    let wobbled=false;
    animate(cl,T,t=>{
      const x=t*T;
      if(x<a){const e=Math.sin(x/a*Math.PI/2);setScale(cl,1,1-SEQ.flat*e);}
      else if(x<b){const e=backOut((x-a)/SEQ.spring);setScale(cl,1,1-SEQ.flat*(1-e));}
      else if(x<w){if(!wobbled){wobbled=true;setScale(cl,1,1);wobble(cl,1);}}
      else{const e=1-Math.pow(1-(x-w)/SEQ.swell,2);setScale(cl,1,1+SEQ.amount*1.2*e);}
    },done);
  }
  const api={
    graphics,meadow,fx,SEQ,get N(){return N;},get cells(){return cells;},
    build,clear,pick,worldOf,screenOf,boardRect,frameRect,cellAt,requestFrame,
    press(r,c){const cl=cellAt(r,c);if(cl.state==='popped')return;press(cl);requestFrame();},
    drag(){},   // turf does not lean with the finger; kept for the input code
    release(r,c){release(cellAt(r,c));requestFrame();},
    wobble(r,c,p=.5){wobble(cellAt(r,c),p);},
    // finger brushes over a field: a quick soft dip
    brush(r,c){const cl=cellAt(r,c);if(cl.state==='popped')return;press(cl);setTimeout(()=>release(cl),90);requestFrame();},
    wrong(r,c){
      const cl=cellAt(r,c);
      squashSequence(cl,false,()=>{setScale(cl,1,1);});
      const t0=clock;cl.redJob={t0};requestFrame();
    },
    // exclude (tap / swipe / found elsewhere) – played the other way round (w23): every animal sits; an excluded one
    // STANDS UP. The grass dims a little; no ×, the animal stays.
    pop(r,c){
      const cl=cellAt(r,c);if(cl.state==='popped')return false;
      cl.state='popped';cl.spring.held=false;cl.spring.releaseQueued=false;
      cl.gold=0;cl.mark=0;fx.marked(cl.i,0,cl.at);cl.xInstant=false;
      if(cl.gone===false)fx.stand(cl.i,true);
      const d0=cl.dim;
      animate(cl,.34,t=>{const e=ease(t);cl.dim=d0+(EX_DIM-d0)*e;setScale(cl,1,1-.3*Math.sin(t*Math.PI)*(1-t));},
        ()=>{cl.dim=EX_DIM;setScale(cl,1,1);});
      return true;
    },
    // a correct find at (r,c): the listed fields' animals stand up, run into its burrow one after another and vanish.
    // Every listed field counts as excluded (state 'popped'). Purely visual timing; input is never blocked.
    burrow(r,c,list){
      const h=cellAt(r,c);let k=0;
      const order=list.map(([rr,cc])=>[rr,cc,Math.hypot(rr-r,cc-c)]).sort((a,b)=>a[2]-b[2]);
      for(const [rr,cc] of order){const cl=cellAt(rr,cc);if(!cl||cl.gone!==false)continue;
        if(cl.state==='popping'){cl.anim=null;cl.state='normal';setScale(cl,1,1);}
        const wasPopped=cl.state==='popped';
        cl.state='popped';cl.gone=h.i;cl.gold=0;cl.mark=0;cl.x=0;
        // w23: they set off while the finder waves goodbye; every run-in gets a little personality (deterministic per field)
        const hsh=((rr*73856093)^(cc*19349663)^(r*83492791)^(c*2654435761))>>>0,
          last=order.every(o=>{const q=cellAt(o[0],o[1]);return !q||q===cl||q.gone!==false;});
        const style=last?'ear':hsh%7===0||hsh%7===3?'flop':hsh%5===1?'trip':'';
        fx.runTo(cl.i,h.at,DIG.PLOP+.35+k++*.07,false,style,h.i);   // w25: neighbours set off a beat after the PLOPP, so the dive and kicking feet stay clear   // they set off once the finder is in
        if(!wasPopped){const d0=cl.dim;animate(cl,.5,t=>{cl.dim=d0+(EX_DIM-d0)*ease(t);},()=>{cl.dim=EX_DIM;});}
      }
      requestFrame();
    },
    // undo of a find: the animals that ran in come back (standing if their field stays excluded, see restore)
    unburrow(list){for(const [rr,cc] of list){const cl=cellAt(rr,cc);if(!cl||cl.gone===false)continue;
      cl.gone=false;fx.unrun(cl.i);fx.stand(cl.i,cl.state==='popped',true);wobble(cl,.5);}requestFrame();},
    goneInto(r,c){const cl=cellAt(r,c);return cl&&cl.gone!==false?cl.gone:-1;},
    // Tap/swipe exclude (Sascha's sequence): 1 squash under the finger, 2 spring back up with a little
    // overshoot, 3 wobble, 4 swell, 5 the field is excluded. Each field runs its own clock-driven sequence
    // (no timers), so a swipe overlaps several naturally and they go one after another.
    popSequence(r,c,{onPop,power,amount}={}){
      const cl=cellAt(r,c);if(cl.state==='popped'||cl.state==='popping')return false;
      cl.state='popping';
      squashSequence(cl,false,()=>{
        if(cl.state!=='popping')return;
        const boomAt=Math.max(clock+SEQ.swell,lastBoom+POP_GAP);lastBoom=boomAt;
        const swell=()=>animate(cl,SEQ.swell,t=>{const e=1-Math.pow(1-t,2);setScale(cl,1,1+SEQ.amount*1.2*e);},()=>{
          if(cl.state!=='popping')return;cl.state='normal';setScale(cl,1,1);api.pop(r,c,{power,amount});onPop?.(popIndex++);});
        const wait=boomAt-SEQ.swell-clock;
        if(wait>.004)animate(cl,wait,t=>{setScale(cl,1,1-.012*Math.sin(t*wait*40));},()=>{if(cl.state==='popping')swell();});else swell();
      });
      return true;
    },
    // start state "already excluded" (tutorial): no puff
    vanish(r,c){const cl=cellAt(r,c);cl.state='popped';cl.anim=null;cl.gold=0;cl.mark=0;fx.marked(cl.i,0,cl.at);cl.dim=EX_DIM;cl.x=0;cl.xInstant=true;fx.stand(cl.i,true,true);setScale(cl,1,1);write(cl);requestFrame({shadows:true});},
    restore(r,c){
      const cl=cellAt(r,c);
      if(cl.state==='popping'){cl.anim=null;cl.state='normal';setScale(cl,1,1);wobble(cl,.4);requestFrame();return;}
      if(cl.state!=='popped')return;
      cl.state='normal';
      if(cl.gone!==false){cl.gone=false;fx.unrun(cl.i);}
      fx.stand(cl.i,false);
      const d0=cl.dim,x0=cl.x;animate(cl,.36,t=>{cl.dim=d0*(1-ease(t));cl.x=x0*(1-Math.min(1,t*2.5));cl.occ=1;setScale(cl,1,1+.25*Math.sin(t*Math.PI));},()=>{cl.dim=0;cl.x=0;cl.occ=1;setScale(cl,1,1);wobble(cl,.5);});
    },
    // find (w23): no golden glow. The animal digs its burrow with the skeletal 'burrow' clip (animals.mjs DIG): at every scoop dirt
    // clods arc over its shoulder and bounce, the hole grows a step (+ a little pop); it dives in head first (dust), the feet kick,
    // PLOPP. The cell keeps the hole + mound (+ trodden dirt) as the "found" sign.
    glow(r,c,on){
      const cl=cellAt(r,c),m0=cl.mark;
      if(on){cl.state='glow';let beat=0,flung=false,landed=false,kick=0,plopped=false,ducked=false,upped=false;
        // w24: the animals in FRONT of the digger (row below, three columns) duck flat so the hole and the jump stay visible, then pop back up
        let front=[];
        const B=DIG.BEATS,T=DIG.PLOP+.75,step=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
        // hole size: a scratch while it gets ready, a step per scoop, wide open for the dive, then it settles
        const hole=x=>{let a=.22*step(x/DIG.READY);for(const b of B)a+=.13*step((x-b+.02)/.09);return a+.28*step((x-DIG.LAND+.08)/.08)-.28*step((x-DIG.WIG)/.4);};
        // one clod flies in a big comic arc and bonks a neighbour on the head (it ducks + wobbles)
        const nb=[[-1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,0],[1,-1],[1,1]].map(([a,b])=>cellAt(r+a,c+b)).filter(q=>q&&q.r>=0&&q.r<N&&Math.abs(q.c-c)<=1&&q.gone===false&&q.state!=='glow');
        const victim=nb.length?nb[(r*7+c*3)%nb.length]:null;
        camStart(cl.at);
        animate(cl,T,t=>{const x=t*T;if(!ducked&&x>=.05){ducked=true;   // (the neighbours were already assigned to this hole by now: gone===cl.i)
            front=[-1,0,1].map(dc=>cellAt(r+1,c+dc)).filter(q=>q&&q.r===r+1&&Math.abs(q.c-c)<=1&&(q.gone===false||q.gone===cl.i));cl.front=front;for(const q of front)fx.herd.squash(q.i,true);}
          if(!upped&&x>=DIG.PLOP+.35){upped=true;   // w25: front row pops back a beat after the PLOPP
          for(const q of front)fx.herd.squash(q.i,false);}
          cl.mark=m0+(hole(x)-m0)*step(x/.12);fx.marked(cl.i,Math.max(.001,cl.mark),cl.at);
          while(beat<B.length&&x>=B[beat]){fx.scoop(cl.at,beat);fx.bump(cl.i,.32);beat++;}
          if(!flung&&x>=B[3]&&victim){flung=true;const a=victim.at,hp=a.pitch*.62,o=fx.holeOf(cl.at);
            fx.fling({x:o.x-.1*cl.at.pitch,y:cl.at.y+.15*cl.at.pitch,z:o.z,pitch:cl.at.pitch},{x:a.x,y:a.y+hp,z:a.z,pitch:a.pitch},.46,()=>{
              if(victim.gone!==false||cl.state!=='glow')return;wobble(victim,1);fx.herd.react(victim.i,'duck',.04);api.onFx?.('bonk',victim.r,victim.c);requestFrame();});}
          if(!landed&&x>=DIG.LAND){landed=true;fx.dirt(cl.at,true);fx.bump(cl.i,.6);}
          if(kick<2&&x>=DIG.DIVE+.08+kick*.14){kick++;fx.dirt(cl.at,false,true);}
          if(!plopped&&x>=DIG.PLOP){plopped=true;fx.dirt(cl.at,true);fx.bump(cl.i,.8);api.onFx?.('plop',r,c);}},
          ()=>{cl.mark=1;fx.marked(cl.i,1,cl.at);});
        wobble(cl,.3);
      }else{cl.state='normal';for(const q of cl.front||[])fx.herd.squash(q.i,false);cl.front=null;
        animate(cl,.25,t=>{const e=ease(t);cl.mark=m0*(1-e);fx.marked(cl.i,cl.mark,cl.at);},()=>{cl.mark=0;fx.marked(cl.i,0,cl.at);});
        wobble(cl,.4);
      }
    },
    refresh(){requestFrame({shadows:true});},
    celebrate(){fx.cheer();requestFrame();},
    dispose(){clear();refit.disconnect();cancelAnimationFrame(raf);setting.dispose?.();meadow.dispose();graphics.dispose();},
    camBusy(){return cam.on&&clock-cam.t0<OUT1;},
    get stats(){return {frames,cells:cells.length,popped:cells.filter(c=>c.state==='popped').length,lawn:{quality:lawnQ,...meadow.stats},animals:fx.herd.stats};},
  };

  // ---------- render loop (same scheme as Squish Attack's graphics-adapter: idle tables keep the last frame) ----------
  let last=null,raf=0,frames=0,renderedLast=false;
  function loop(now){
    raf=requestAnimationFrame(loop);
    try{
      const wall=last===null?0:(now-last)/1000;last=now;if(document.hidden)return;
      const dt=Math.min(P.motion.maximumFrameDelta,Math.max(0,wall));clock+=dt;
      let active=false,shadowMove=false;
      if(fx.alive){fx.update(dt);active=true;}
      if(fx.animate(dt))dirty=true; // animals: reactions at full rate, idle at a capped rate (no shadow-map work)
      for(const cl of cells){
        let touched=false;
        if(cl.anim){const t=Math.min(1,(clock-cl.anim.t0)/cl.anim.dur);cl.anim.fn(t);if(t>=1){const d=cl.anim.done;cl.anim=null;d?.();}touched=true;}
        if(cl.redJob){const t=Math.min(1,(clock-cl.redJob.t0)/.55);cl.red=Math.sin(t*Math.PI)*.9;if(t>=1){cl.red=0;cl.redJob=null;}touched=true;}
        if(live(cl)){stepSpring(cl,dt);touched=true;}
        if(touched){write(cl);active=true;shadowMove=true;}
      }
      if(cam.on||cam.applied){if(camStep()){dirty=true;shadowMove=true;}}
      graphics.quality?.update?.(wall,now/1000,!active,renderedLast);
      if(active)dirty=true;
      if(shadowMove)requestFrame({shadows:true}); // occupants and cages cast the only moving shadows
      renderedLast=dirty;
      if(dirty){graphics.render(dt);dirty=false;frames++;}

    }catch(e){console.warn('render loop',e);}
  }
  raf=requestAnimationFrame(loop);
  return api;
}
