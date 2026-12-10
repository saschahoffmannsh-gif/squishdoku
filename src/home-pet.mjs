// The start-screen island's hamster: the painted one (home-hamster.webp) is replaced, once the page is up, by the real
// rigged animal-1 (natural grey, near LOD) in a tiny transparent canvas over exactly that spot. It breathes, sways,
// looks around, blinks, winks now and then, hops hello when the signs pop in and when tapped.
// Cheap by design: one canvas the size of the hamster only, ~30 fps cap, idle when the start screen / tab is hidden,
// created lazily after the first paint. Software renderers (headless, no GPU) and any failure keep the painted one.
// ?pet=1 forces the live one, ?pet=0 turns it off; prefers-reduced-motion: blinks only.
import {THREE} from '../vendor/squish-attack/squish/squish-graphics.js?v=play-sharp-1';
import {createHerd} from './animals.mjs?v=w10';

const H=document.documentElement,RM=matchMedia('(prefers-reduced-motion:reduce)').matches;
const Q=new URLSearchParams(location.search).get('pet');
const FPS=30;
// camera: the art looks slightly down on the hamster; the view is the painted sprite's rectangle (197×254 art px)
const VIEW={w:1.18,h:1.42,feet:.223,elev:12,x:0};   // world units; feet = distance of the soles above the bottom edge
const SCALE=1.10;   // the painted hamster fills ~80% of the box height (the 3D one was ~71%); feet stay on the same ground line
let S=null,starting=null;                           // singleton: scene, renderer, herd, loop state

function software(gl){
  try{const e=gl.getExtension('WEBGL_debug_renderer_info'),n=String(gl.getParameter(e?e.UNMASKED_RENDERER_WEBGL:gl.RENDERER));return /swiftshader|llvmpipe|softpipe|software/i.test(n);}catch{return false;}
}
function boot(){
  const canvas=document.createElement('canvas');
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power',premultipliedAlpha:true,preserveDrawingBuffer:true});
  if(Q!=='1'&&software(renderer.getContext())){renderer.dispose();throw new Error('software renderer');}
  renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;
  const scene=new THREE.Scene();
  const cam=new THREE.OrthographicCamera(-VIEW.w/2,VIEW.w/2,0,0,.1,20);
  // painted hamster: warm, bright, soft light from the upper left / front; sky-blue fill on the shadow side, warm bounce from the grass
  renderer.toneMapping=THREE.LinearToneMapping;renderer.toneMappingExposure=1.18;
  const key=new THREE.DirectionalLight('#ffe6c8',2.5);key.position.set(-2.2,3.0,2.6);scene.add(key);
  scene.add(new THREE.HemisphereLight('#ffe9d2','#d4d98a',1.35));
  const fill=new THREE.DirectionalLight('#dfe9ff',.55);fill.position.set(2.6,.8,2.2);scene.add(fill);
  const front=new THREE.DirectionalLight('#fff0e0',1.0);front.position.set(-.4,-.35,4);scene.add(front);
  const rim=new THREE.DirectionalLight('#fff8ee',.9);rim.position.set(1.6,2.4,-3);scene.add(rim);
  const herd=createHerd(scene,{maxCells:1,idleHz:RM?0:FPS,lean:-.08,calm:true,still:RM});
  herd.ready.then(()=>{});
  // near LOD (rig + lids), natural colours: the herd's own api drives one animal
  const api=herd;
  return {canvas,renderer,scene,cam,herd:api,ready:false,live:false,hosts:[],t:0,acc:0,last:0,raf:0,vis:false,timers:{}};
}
function frame(){
  const e=Math.PI/180*VIEW.elev,d=6;
  S.cam.top=VIEW.h-VIEW.feet;S.cam.bottom=-VIEW.feet;S.cam.left=-VIEW.w/2;S.cam.right=VIEW.w/2;
  S.cam.position.set(VIEW.x,Math.sin(e)*d,Math.cos(e)*d);S.cam.lookAt(VIEW.x,0,0);S.cam.updateProjectionMatrix();
  // the sprite is 197×254 art px: keep that aspect; scale by the vertical extent (cos for the tilt)
}
// eye catchlights (two little bright dots per eye, riding on the head bone, hidden while that lid is closed) and a
// stronger soft contact shadow under the feet – the painted hamster has both
const _m=new THREE.Matrix4(),_m2=new THREE.Matrix4(),_v=new THREE.Vector3(),_q=new THREE.Quaternion();
function softBlob(a){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,`rgba(40,30,10,${a})`);g.addColorStop(.6,`rgba(40,30,10,${a*.45})`);g.addColorStop(1,'rgba(40,30,10,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}
function extras(){
  const H=S.herd.herd,M=H.model,A=H.animals[0],names=M.boneNames;
  const head=names.indexOf('head'),lids=['lidL','lidR'].map(n=>names.indexOf(n));
  // eye centres in mesh space (found from the texture's pupils): +x = face, ±z = the two eyes
  const eyes=[new THREE.Vector3(.405,.255,.112),new THREE.Vector3(.405,.255,-.112)];
  // which lid belongs to which eye: the lid bone's rest position, in mesh space
  A.holder.updateMatrixWorld(true);
  const lidOf=eyes.map(e=>{let best=-1,bd=1e9;for(const li of lids){if(li<0)continue;_m.multiplyMatrices(A.bones[li].matrixWorld,M.boneInverses[li]);_m.premultiply(M.bindInv).multiply(M.bind);
    _v.setFromMatrixPosition(A.bones[li].matrixWorld).applyMatrix4(M.bindInv);const d=_v.distanceTo(e);if(d<bd){bd=d;best=li;}}return best;});
  const rest=lidOf.map(li=>li>=0?A.bones[li].quaternion.clone():null);
  const mat=new THREE.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.95,depthTest:false,toneMapped:false});
  const big=new THREE.CircleGeometry(.0135,12),small=new THREE.CircleGeometry(.0065,10);
  const dots=eyes.map(()=>[new THREE.Mesh(big,mat),new THREE.Mesh(small,mat)]);
  for(const d of dots)for(const m of d){m.renderOrder=20;S.scene.add(m);}
  const blob=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:softBlob(.62),transparent:true,depthWrite:false,toneMapped:false}));
  blob.rotation.x=-Math.PI/2;blob.renderOrder=4;S.scene.add(blob);
  S.fx={head,eyes,lidOf,rest,dots,blob};
}
function extrasUpdate(){
  const F=S.fx;if(!F)return;const H=S.herd.herd,M=H.model,A=H.animals[0];
  H.mesh.getMatrixAt(0,_m2);
  _m.multiplyMatrices(A.bones[F.head].matrixWorld,M.boneInverses[F.head]);_m.premultiply(M.bindInv).multiply(M.bind).premultiply(_m2);
  F.eyes.forEach((e,k)=>{
    const li=F.lidOf[k];let open=true;
    if(li>=0&&F.rest[k]){_q.copy(A.bones[li].quaternion);const ang=2*Math.acos(Math.min(1,Math.abs(_q.dot(F.rest[k]))));open=ang<.45;}
    _v.copy(e).applyMatrix4(_m);
    const [b,s]=F.dots[k];
    b.position.set(_v.x-.012,_v.y+.016,_v.z+.2);s.position.set(_v.x+.011,_v.y-.006,_v.z+.2);
    b.quaternion.copy(S.cam.quaternion);s.quaternion.copy(S.cam.quaternion);b.visible=s.visible=open;
  });
  // contact shadow: under the feet, smaller and lighter while hopping
  _v.setFromMatrixPosition(_m2);const up=Math.max(0,_v.y-.5*SCALE),k=Math.max(.35,1-up*2.2);
  F.blob.position.set(_v.x-.03,.004,.02);F.blob.scale.set(.74*SCALE*k,.34*SCALE*k,1);F.blob.material.opacity=k;
}
function size(){
  const h=S.hosts[0];if(!h||!h.isConnected)return;const w=Math.max(1,h.clientWidth),hh=Math.max(1,h.clientHeight),dpr=Math.min(devicePixelRatio||1,2);
  const bw=Math.round(w*dpr),bh=Math.round(hh*dpr);
  if(S.canvas.width!==bw||S.canvas.height!==bh){S.renderer.setPixelRatio(1);S.renderer.setSize(bw,bh,false);S.dirty=true;}
}
function draw(){extrasUpdate();S.renderer.render(S.scene,S.cam);S.dirty=false;}
function run(now){
  S.raf=0;if(!S.ready||!S.vis||document.hidden||!S.hosts[0]?.isConnected)return;
  const dt=Math.min(.1,(now-(S.last||now))/1000);S.acc+=dt;S.last=now;
  if(S.acc>=1/FPS-.002){const step=S.acc;S.acc=0;if(S.herd.update(step)||S.dirty)draw();}
  S.raf=requestAnimationFrame(run);
}
function wake(){if(S&&S.ready&&!S.raf&&S.vis&&!document.hidden){S.last=0;S.acc=0;S.raf=requestAnimationFrame(run);}}
// moods: a tilt every so often, a wink now and then (never together with a blink), a hello hop on the greeting / tap
function mood(){
  if(RM)return;const T=S.timers;clearTimeout(T.tilt);clearTimeout(T.wink);
  const R=(a,b)=>a+Math.random()*(b-a);
  const loop=(k,a,b,fn)=>{T[k]=setTimeout(()=>{if(S.vis&&!document.hidden&&S.hosts[0]?.isConnected&&(!S.busyUntil||S.busyUntil<performance.now()))fn();loop(k,a,b,fn);},R(a,b)*1000);};
  loop('tilt',6,11,()=>{S.herd.react(0,'tilt',.25);S.busyUntil=performance.now()+2000;wake();});
  loop('wink',9,16,()=>{S.herd.wink(0,Math.random()<.5?'L':'R');S.busyUntil=performance.now()+1000;wake();});
}
function hello(){if(!S?.ready||RM)return;S.herd.react(0,'hop',.08);S.busyUntil=performance.now()+1300;wake();}
function attach(host){
  if(!S||!S.ready)return;
  S.hosts=[host];host.append(S.canvas);size();frame();draw();
  requestAnimationFrame(()=>host.classList.add('is-live'));
  const io=S.io||(S.io=new IntersectionObserver(es=>{S.vis=es.some(e=>e.isIntersecting)&&!document.hidden;if(S.vis)wake();},{threshold:0}));
  io.disconnect();io.observe(host);
  const hit=host.parentElement?.querySelector('.is-pethit');
  if(hit&&!hit._pet){hit._pet=1;let n=0;hit.addEventListener('click',()=>{if(RM||!S?.ready)return;n++;
    if(n%3===0){S.herd.react(0,'tilt',.15);}else{S.herd.react(0,'hop',.06);if(n%2===0)setTimeout(()=>S?.herd.wink(0,'R'),700);}
    S.busyUntil=performance.now()+1400;wake();});}
  S.vis=true;wake();
}
export const _debug=()=>S;
export function mountPet(stage){
  if(Q==='0')return;
  const host=stage.querySelector('.is-pet');if(!host)return;
  if(S?.ready){attach(host);return;}
  if(starting){starting.then(()=>{if(host.isConnected)attach(host);hello();}).catch(()=>{});return;}
  // lazy: not before the loader has revealed the start screen (so the reveal stays smooth), then on an idle moment
  const go=()=>{
    starting=new Promise((ok,fail)=>{
      const idle=window.requestIdleCallback||(f=>setTimeout(f,60));
      idle(async()=>{
        try{
          S=boot();frame();
          await S.herd.ready;
          // one animal, natural colours, standing at the origin (1 unit tall)
          S.herd.herd.lod=0;S.herd.herd.mesh.geometry=S.herd.herd.model.lods[0];
          S.herd.set(0,0,{x:0,y:0,z:0,pitch:SCALE/.78},{hop:0});
          S.herd.herd.mesh.material.envMapIntensity=0;S.herd.herd.mesh.material.roughness=.95;
          extras();
          S.ready=true;ok();
        }catch(e){S=null;starting=null;fail(e);}
      },{timeout:900});
    });
    starting.then(()=>{
      const cur=document.querySelector('.is-pet');if(cur)attach(cur);
      mood();
      // hello hop with the signs popping in (if that already happened: right away)
      const pending=()=>H.classList.contains('bt-hold')||H.dataset.boot==='reveal';
      if(!pending())hello();else{const mo=new MutationObserver(()=>{if(!pending()){mo.disconnect();hello();}});mo.observe(H,{attributes:true,attributeFilter:['class','data-boot']});}
    },()=>{});
  };
  const booting=H.classList.contains('bt-on')||H.dataset.boot==='reveal';
  if(!booting)go();else{
    // start while the loader reveals (idle callback), so the hamster is ready when the signs pop
    const mo=new MutationObserver(()=>{if(H.dataset.boot==='reveal'||!H.classList.contains('bt-on')){mo.disconnect();go();}});
    mo.observe(H,{attributes:true,attributeFilter:['class','data-boot']});
  }
}
document.addEventListener('visibilitychange',()=>{if(!S)return;if(document.hidden){S.vis=false;}else{S.vis=!!S.hosts[0]?.isConnected;wake();}});
addEventListener('resize',()=>{if(S?.ready){size();wake();}});
