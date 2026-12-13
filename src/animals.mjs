// SquishDoku animals: the meadow friends that stand on the fields (replacing the interim tokens).
// One InstancedMesh per animal model; every instance has its own little rig (bones + AnimationMixer, GLB clips)
// whose bone matrices go into one float texture (row = instance) that the vertex shader skins from.
// So a whole 8×8 herd is ONE draw call, shares one geometry/texture, and the CPU only runs a few mixers.
//
// Region -> animal: REGION_ANIMALS maps every region colour value to {model, tint}. Today all 8 regions use
// animal-1 tinted in the region colour (fur only, eyes/nose/paws stay natural). When the other animals arrive,
// add them to MODELS and point their region at them (tint '' = untinted).
import {THREE} from '../vendor/squish-attack/squish/squish-graphics.js?v=play-sharp-1';
import {GLTFLoader} from '../vendor/three-addons/GLTFLoader.js?v=r180';

const V='w26';
export const MODELS={'animal-1':'src/models/animal-1.glb?v='+V,'animal-2':'src/models/animal-2.glb?v='+V,'animal-3':'src/models/animal-3.glb?v='+V,
  'animal-4':'src/models/animal-4.glb?v='+V,'animal-5':'src/models/animal-5.glb?v='+V};
// species table: region index g (0-based, the board's region letter) -> model. Boards with up to 5 regions give every region its own
// species, untinted. Regions beyond the table use the (tinted) mouse. To add animals 6..8, add their GLBs to MODELS and append them here.
export const SPECIES=['animal-1','animal-2','animal-3','animal-4','animal-5'];
// per-species size factor (visual fill of a cell; the mouse reads small, the tall-eared bunny already fills its height)
export const SPECIES_SIZE={'animal-1':1.05,'animal-2':1.15,'animal-3':1.1,'animal-4':1.05,'animal-5':1};
// mouse for regions without their own species / the start screen: tinted per region colour value (fur only)
export const REGION_ANIMALS={
  0:{model:'animal-1',tint:''},                       // natural grey (start-screen friend)
  1:{model:'animal-1',tint:'#3d8bff'},2:{model:'animal-1',tint:'#ff4a5a'},3:{model:'animal-1',tint:'#ffc414'},4:{model:'animal-1',tint:'#ff9a2a'},
  5:{model:'animal-1',tint:'#a46bff'},7:{model:'animal-1',tint:'#ff69c4'},8:{model:'animal-1',tint:'#1fd0c6'},9:{model:'animal-1',tint:'#f4f5fb'},
};
const regionOf=v=>REGION_ANIMALS[v]||REGION_ANIMALS[(v-1)%8+1]||REGION_ANIMALS[1];
export const speciesOf=(g,v)=>g>=0&&g<SPECIES.length?{model:SPECIES[g],tint:''}:{model:'animal-1',tint:regionOf(v).tint};
const SIZE=.78;          // ~26% bigger than the first version (.62)         // animal height in field pitches
const LEAN=-.55;         // lean back toward the (steep) board camera so the faces read, like looking up at the player
const IDLE_CLIPS=['idle'];
const LOOPED=new Set(['cheer','sitcheer','run']);
// burrow of a found animal: its offset inside the field (pitches); the finder digs it itself, then drops in
export const HOLE_OFF={x:.22,z:.04};
// w24: where the viewer is (world x,z of the base camera, set by the board when a dig starts): the digger turns to face it, whatever its row
export const VIEW={x:0,z:99};
// w23 burrow (Sascha: "richtig wühlen und dann reinspringen, nicht nur kleiner werden"; "Skelett anlegen und richtig animieren"):
// one skeletal clip per species ('burrow', hand-keyed in tools/rig/burrow-clips.py, same times as here):
// ready (look down, rub paws) → 6 alternating scoops (BEATS: dirt flies, the hole grows) → crouch → jump with a forward flip
// (the game carries it along the arc to the hole) → headfirst dive (LAND) → only the feet stick out and kick → zip → PLOP.
// The animal never scales down: the opaque lawn + the dark pit hide whatever is below the ground.
// w24: longer anticipation (crouch 1.0-1.28) and ~.45 s of hang time (TAKEOFF 1.33 -> LAND 1.77) at ~1.5 cells high
export const DIG={READY:.25,BEATS:[.3125,.4375,.5625,.6875,.8125,.9375],CROUCH:1.0,JUMP:1.28,TAKEOFF:1.33,LAND:1.77,DIVE:1.89,WIG:2.22,PLOP:2.32};
export const DIG_PLOP=DIG.PLOP;
const SINK=1.18;   // fully under ground (model heights); the opaque lawn hides what is below it
const FEET=.62,GONE=2.1;   // upside down after the dive: sunk so far that only the feet stick out / fully under
// leap of a runner (the 'leap' clip = burrow from CROUCH on): local times
const LP={TAKEOFF:.21,LAND:.5,DIVE:.62,WIG:.95,END:1.05};   // the runners' 'leap' clip keeps the w23 pose times (from its crouch on)
const c01=x=>x<0?0:x>1?1:x,sm01=x=>{x=c01(x);return x*x*(3-2*x);};

let rs=24681;const rnd=()=>(rs=(rs*16807)%2147483647)/2147483647;
const loader=new GLTFLoader();
const cache={};
function loadModel(name){
  return cache[name]||(cache[name]=new Promise((ok,fail)=>loader.load(MODELS[name],g=>{
    const meshes=[];g.scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);});
    meshes.sort((a,b)=>a.name.localeCompare(b.name));          // animal_lod0, animal_lod1
    g.scene.updateMatrixWorld(true);
    const sk=meshes[0].skeleton,rootBone=sk.bones.find(b=>!b.parent?.isBone);
    const lid=t=>/lid/i.test(t.name),lidClip=n=>/^(blink|wink)/.test(n);
    const clips={};for(const c of g.animations){const k=c.clone();k.tracks=k.tracks.filter(t=>lidClip(c.name)?lid(t):!lid(t));clips[c.name]=k;}
    ok({lods:meshes.map(m=>m.geometry),map:meshes[0].material.map,boneNames:sk.bones.map(b=>b.name),boneInverses:sk.boneInverses,
      bind:meshes[0].bindMatrix.clone(),bindInv:meshes[0].bindMatrixInverse.clone(),rootBone,rootParentWorld:rootBone.parent.matrixWorld.clone(),clips});
  },undefined,fail)));
}

// skinning from the per-instance bone texture + fur-only tint
function herdMaterial(map,boneTex,nBones){
  const m=new THREE.MeshStandardMaterial({map,roughness:.8,metalness:0,envMapIntensity:.55});
  m.onBeforeCompile=sh=>{
    sh.uniforms.uBones={value:boneTex};
    sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
uniform highp sampler2D uBones;attribute vec4 skinIndex;attribute vec4 skinWeight;attribute vec4 aTint;varying vec4 vTint;attribute float aGrey;varying float vGrey;
mat4 hBone(float i){int x=int(i)*4,y=gl_InstanceID;return mat4(texelFetch(uBones,ivec2(x,y),0),texelFetch(uBones,ivec2(x+1,y),0),texelFetch(uBones,ivec2(x+2,y),0),texelFetch(uBones,ivec2(x+3,y),0));}`)
      .replace('#include <beginnormal_vertex>',`mat4 hSk=skinWeight.x*hBone(skinIndex.x)+skinWeight.y*hBone(skinIndex.y)+skinWeight.z*hBone(skinIndex.z)+skinWeight.w*hBone(skinIndex.w);
vTint=aTint;vGrey=aGrey;
#include <beginnormal_vertex>
objectNormal=normalize(mat3(hSk)*objectNormal);`)
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=(hSk*vec4(transformed,1.)).xyz;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vTint;varying float vGrey;')
      .replace('#include <map_fragment>',`#include <map_fragment>
{ vec3 t=diffuseColor.rgb;float mn=min(t.r,min(t.g,t.b)),l=dot(t,vec3(.2126,.7152,.0722));
  // fur = the beige/cream texels (green stays close to red); the pink ears/paws/tail/nose/tongue, the brown eyes and the white eye sparkles keep their own colour
  float fur=smoothstep(.40,.56,t.g/max(t.r,1e-3))*smoothstep(.05,.13,l)*(1.-smoothstep(.86,.95,mn))*vTint.a;
  vec3 tinted=vTint.rgb*clamp(l*1.6,0.,1.15)+vec3(l*.10);
  diffuseColor.rgb=mix(t,tinted,fur);
  // w26: marked animals turn grey (desaturated, kept light so they stay readable)
  float gl=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(gl*1.06+.02),vGrey*.94); }`);
  };
  m.customProgramCacheKey=()=>'herd-skin';
  return m;
}
function blobTex(){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(0,0,0,.5)');g.addColorStop(.55,'rgba(0,0,0,.28)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}

export function createHerd(scene,{maxCells=81,idleHz=30,lean:LN=LEAN,calm=false,still=false,model='animal-1',size=1,lazy=false,seated=false}={}){
  // seated board ("play the other way round"): every animal sits; excluded = stands up; found = sits and cheers by its burrow
  const REST=A=>A.sit?'sit':'idle';
  // w26: no size cue any more - a marked (standing) animal, a runner and the finder keep the size of a sitting one (Sascha: they must not get bigger)
  const HS=A=>!seated?1:.88;
  // w26: marked animals (standing, excluded) are drawn grey; the colour comes back as soon as they run (or dig / are un-marked)
  const GT=A=>seated&&!A.sit&&!A.dig&&!A.found&&!A.gone&&!(A.run&&A.run.t>=0)?1:0;
  const setGr=(i,A,v)=>{A.gr=v;if(herd.grey){herd.grey.setX(i,v);herd.grey.needsUpdate=true;}};
  const _e=new THREE.Euler(),_qi=new THREE.Quaternion(),_m=new THREE.Matrix4(),_m2=new THREE.Matrix4(),_q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.PI/2),_p=new THREE.Vector3(),_s=new THREE.Vector3(),_c=new THREE.Color(),_q0=new THREE.Quaternion(),_qt=new THREE.Quaternion(),_ax=new THREE.Vector3(1,0,0);
  const herd={ready:null,mesh:null,shadow:null,lod:0,model:null,boneTex:null,animals:[],idleHz,idleAcc:0,count:0,visible:true};
  // soft contact shadows (no shadow-map work while the animals move)
  const shGeo=new THREE.PlaneGeometry(1,1);shGeo.rotateX(-Math.PI/2);
  const shadow=new THREE.InstancedMesh(shGeo,new THREE.MeshBasicMaterial({map:blobTex(),transparent:true,depthWrite:false,toneMapped:false}),maxCells);
  shadow.name='Herd_shadow';shadow.frustumCulled=false;shadow.count=0;shadow.renderOrder=5;herd.shadow=shadow;
  function load(){return herd.ready||(herd.ready=loadModel(model).then(M=>{
    herd.model=M;const nB=M.boneNames.length;
    const data=new Float32Array(nB*4*maxCells*4);
    const tex=new THREE.DataTexture(data,nB*4,maxCells,THREE.RGBAFormat,THREE.FloatType);tex.needsUpdate=true;herd.boneTex=tex;
    const geo=M.lods[Math.min(1,M.lods.length-1)];
    herd.tint=new THREE.InstancedBufferAttribute(new Float32Array(maxCells*4),4);
    for(const g of M.lods)g.setAttribute('aTint',herd.tint);
    herd.grey=new THREE.InstancedBufferAttribute(new Float32Array(maxCells),1);
    for(const g of M.lods)g.setAttribute('aGrey',herd.grey);
    const mesh=new THREE.InstancedMesh(geo,herdMaterial(M.map,tex,nB),maxCells);
    mesh.name='Herd_'+model;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;mesh.count=0;mesh.renderOrder=6;
    _m.makeScale(0,0,0);for(let k=0;k<maxCells;k++){mesh.setMatrixAt(k,_m);shadow.setMatrixAt(k,_m);}   // cells of other species stay empty
    herd.mesh=mesh;scene.add(mesh);scene.add(shadow);
    return herd;
  }));}
  if(!lazy)load();
  // one rig per field: cloned bones, a mixer, and the clip actions
  function rig(i){
    const M=herd.model;let A=herd.animals[i];if(A)return A;
    const holder=new THREE.Object3D();holder.matrixAutoUpdate=false;holder.matrix.copy(M.rootParentWorld);
    const root=M.rootBone.clone(true);holder.add(root);
    const bones=M.boneNames.map(n=>root.name===n?root:root.getObjectByName(n));
    const mixer=new THREE.AnimationMixer(holder),act={};
    for(const k in M.clips)act[k]=mixer.clipAction(M.clips[k]);
    A=herd.animals[i]={idx:i,sink:0,tw:0,holder,root,bones,mixer,act,at:null,a:1,dy:0,mark:0,cur:null,busy:0,blinkIn:1+rnd()*4,yaw:0,seed:((i+1)*2654435761)>>>0,wk:{kind:'pause',t:0,dur:1+rnd()*3,yaw0:0,yaw1:0,x0:0,z0:0,x1:0,z1:0,steps:2},ox:0,oz:0,roll:0,wdY:0,dirty:true,live:false,hopIn:0,sit:seated&&!!act.sit,found:false,dig:null,run:null,gone:false,fall:0,hs:1};
    A.hs=HS(A);
    mixer.addEventListener('finished',e=>{if(e.action===act.blink){if(A.dbl){A.dbl=false;act.blink.reset().play();}return;}
      if(e.action===act.hop||e.action===act.tilt||e.action===act.stand){A.busy=0;if(!A.run)play(A,REST(A),.25);}});
    for(const k of ['idle','sit'])if(act[k]){act[k].time=rnd()*act[k].getClip().duration;act[k].timeScale=.85+rnd()*.3;}
    act[REST(A)].play();A.cur=REST(A);
    return A;
  }
  function play(A,name,fade=.12,once=true){
    const to=A.act[name],from=A.act[A.cur];if(!to)return;
    if(once){to.reset();to.setLoop(LOOPED.has(name)?THREE.LoopRepeat:THREE.LoopOnce,Infinity);to.clampWhenFinished=true;}
    to.enabled=true;to.setEffectiveWeight(1);to.play();
    if(from&&from!==to)from.crossFadeTo(to,fade,false);else to.fadeIn(fade);
    A.cur=name;A.busy=name==='idle'||name==='sit'?0:1;A.live=true;
  }
  function writeRig(i){
    const A=herd.animals[i],M=herd.model,nB=A.bones.length,d=herd.boneTex.image.data,o=i*nB*16;
    A.holder.updateMatrixWorld(true);
    for(let b=0;b<nB;b++){_m.multiplyMatrices(A.bones[b].matrixWorld,M.boneInverses[b]);_m.premultiply(M.bindInv).multiply(M.bind);d.set(_m.elements,o+b*16);}
    herd.boneTex.needsUpdate=true;
  }
  // ---- wandering idle (Sascha: "sich etwas bewegen auf ihrem Rasterfeld ... Alle ein wenig anders. Soll lebendig wirken.")
  // A seeded little state machine per animal: pause → look around (eased turn) / shuffle a step or two within the
  // cell (waddle) / tiny hop → pause → back toward the camera. Mostly facing the camera on average, calm, desynchronised.
  const ar=(A)=>{A.seed=(A.seed*1664525+1013904223)>>>0;return A.seed/4294967296;};
  const easeIO=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
  const clamp=(v,l)=>Math.max(-l,Math.min(l,v));
  const RANGE=.07; // max offset from the cell centre, in pitches
  function nextWander(A){
    const w=A.wk,r=ar(A);
    w.yaw0=A.yaw;w.x0=A.ox;w.z0=A.oz;w.t=0;
    if(w.kind!=='pause'&&ar(A)<.55){w.kind='pause';w.dur=1.2+ar(A)*3.2;return;}
    if(r<.42){ // look around: turn left or right, sometimes glance at a neighbour
      const big=ar(A)<.3,ang=(big?.55:.3)*(.6+ar(A)*.4);w.kind='turn';w.yaw1=clamp((ar(A)<.5?-1:1)*ang,.8);w.dur=.5+ar(A)*.4;
    }else if(r<.62){ // face the camera again
      w.kind='turn';w.yaw1=(ar(A)-.5)*.12;w.dur=.5+ar(A)*.4;
    }else if(A.sit){ // seated: no steps, just a calm look around
      w.kind='pause';w.dur=1+ar(A)*2.5;
    }else if(r<.86&&!calm){ // shuffle a small step within the cell, then drift back toward the centre
      w.kind='shuffle';const back=ar(A)<.35;
      w.x1=back?A.ox*.2:clamp(A.ox+(ar(A)-.5)*.1,RANGE);w.z1=back?A.oz*.2:clamp(A.oz+(ar(A)-.5)*.08,RANGE*.8);
      w.yaw1=clamp(Math.atan2(w.x1-A.ox,-(w.z1-A.oz))*.35+A.yaw*.3,.6);w.dur=.7+ar(A)*.5;w.steps=2+Math.floor(ar(A)*2);
    }else{ // tiny hop on the spot
      w.kind='hop';w.dur=.55;w.yaw1=A.yaw*.6;
    }
  }
  function wander(A,dt){
    if(A.sit&&(A.ox||A.oz)){const k=Math.exp(-dt*4);A.ox*=k;A.oz*=k;if(Math.abs(A.ox)+Math.abs(A.oz)<1e-3)A.ox=A.oz=0;}
    const w=A.wk;w.t+=dt;if(w.t>=w.dur){nextWander(A);return;}
    const e=easeIO(Math.min(1,w.t/w.dur));
    A.yaw=w.yaw0+(w.yaw1-w.yaw0)*e;
    if(w.kind==='shuffle'){A.ox=w.x0+(w.x1-w.x0)*e;A.oz=w.z0+(w.z1-w.z0)*e;A.roll=Math.sin(w.t/w.dur*Math.PI*2*w.steps)*.07*Math.sin(e*Math.PI);}
    else{A.roll*=Math.exp(-dt*8);}
    if(w.kind==='hop'){const t=w.t/w.dur;A.wdY=Math.sin(t*Math.PI)*.06*(1-.25*Math.cos(t*Math.PI*2));}else A.wdY*=Math.exp(-dt*8);
  }
  function settle(A,dt){ // reactions (cage, duck, cheer): ease back to the centre, facing the camera
    const k=Math.exp(-dt*5);A.ox*=k;A.oz*=k;A.roll*=k;A.wdY*=k;A.yaw*=k;A.wk.kind='pause';A.wk.t=0;A.wk.dur=1.5;
  }
  function writeInst(i){
    const A=herd.animals[i];if(!A||!A.at||!herd.mesh)return;const at=A.at,a=A.gone?0:A.a*(1-A.fall),s=at.pitch*SIZE*size*A.hs,lean=LN*(A.lk??1);
    // model origin = body centre (feet at -0.5): stand on the feet, leaning back around them toward the camera
    const fy=1-.12*(A.sq||0),fx=1+.03*(A.sq||0),h=.5*s*a*fy;_p.set(at.x+A.ox*at.pitch,at.y-.004-(1-a)*s*.55+A.dy+A.wdY*at.pitch+h*Math.cos(lean),at.z+A.oz*at.pitch+h*Math.sin(lean));
    _s.set(s*(.5+.5*a)*fx,s*a*fy,s*(.5+.5*a)*fx);if(a<=0)_s.setScalar(0);if(A.fall>0)_p.y-=A.fall*s*.5;if(A.sink)_p.y-=A.sink*s;
    _e.set(lean,A.yaw-Math.PI/2,A.roll,'XYZ');_qi.setFromEuler(_e);if(A.tw){_qt.setFromAxisAngle(_ax,A.tw);_qi.multiply(_qt);}
    _m.compose(_p,_qi,_s);herd.mesh.setMatrixAt(i,_m);herd.mesh.instanceMatrix.needsUpdate=true;
    const r=s*.62*(.4+.6*a)*Math.max(0,1-(A.sink||0)*1.6)*(1-Math.min(.55,(A.wdY||0)*.5));_p.set(at.x+A.ox*at.pitch,at.y+.004,at.z+A.oz*at.pitch+s*.04);_s.set(r,1,r*.85);if(a<=0)_s.setScalar(0);
    _m.compose(_p,_q0,_s);shadow.setMatrixAt(i,_m);shadow.instanceMatrix.needsUpdate=true;
  }
  // run-into-the-burrow: (sitting: stand up) → run to the hole's rim → crouch, jump with a flip, headfirst in ('leap' clip) → gone
  const UP=.3,SLOW=1.28,SPEED=2.6/SLOW,FALL=.28;   // w26: the run-in is ~28% slower (SLOW)
  function runStep(A,dt){const R=A.run;R.t+=dt;if(R.t<0)return;
    const lp=!!A.act.leap,dx=R.tx-R.sx,dz=R.tz-R.sz,d=Math.hypot(dx,dz)||1e-3,up=R.wasSit?UP:.06,rim=Math.max(0,d-(lp?.34:.12)),dur=Math.max(.22*SLOW,Math.min(.8*SLOW,rim/SPEED));   // far runners sprint
    if(R.ph===0){R.ph=1;if(R.wasSit&&A.act.stand)play(A,'stand',.06);}
    if(R.ph===1&&R.t>=up){R.ph=2;if(A.act.run)play(A,'run',.08);}
    const face=Math.atan2(-dz,dx)+Math.PI/2,k=Math.min(1,dt*14);
    if(R.ph>=2){A.yaw+=(((face-A.yaw+Math.PI)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)-Math.PI)*k;}
    const st=R.style;
    if(R.ph===2){const tr=st==='trip'?.32:0,u=Math.min(1,(R.t-up)/(dur+tr)),v=st==='trip'?Math.min(1,u<.4?u*1.0:u<.6?.4+(u-.4)*.35:.47+(u-.6)*1.325):u;
      A.ox=R.sx+dx*(v*rim/d);A.oz=R.sz+dz*(v*rim/d);A.wdY=Math.abs(Math.sin(u*dur*18))*.025;
      // trip: stumbles over its own feet halfway (nose dive + bounce), then scrambles on
      A.roll=st==='trip'&&u>.38&&u<.62?-.75*Math.sin((u-.38)/.24*Math.PI):A.roll*Math.exp(-dt*12);
      if(st==='trip'&&u>.5&&u<.62)A.wdY+=Math.sin((u-.5)/.12*Math.PI)*.06;
      if(u>=1){R.ph=lp?6:3;R.t6=R.t;if(lp)play(A,'leap',.07);}}
    if(R.ph===6){const w=R.t-R.t6,h=st==='flop'?.7:.55,v=sm01((w-LP.TAKEOFF)/((LP.LAND-LP.TAKEOFF)*.85)),f=(rim+(d-rim)*v)/d;   // skeletal leap (w23)
      A.ox=R.sx+dx*f;A.oz=R.sz+dz*f;A.roll*=Math.exp(-dt*12);
      const q=c01((w-LP.TAKEOFF)/(LP.LAND-LP.TAKEOFF));A.wdY=4*q*(1-q)*h;A.lk=1-sm01((w-.12)/.25);
      if(w>=LP.LAND){const z=c01((w-LP.LAND)/(LP.DIVE-LP.LAND));A.sink=FEET*z*z;}
      const stuck=st==='ear';   // the last one: feet stick out and kick for a moment
      if(w>=LP.DIVE){if(stuck&&w<LP.WIG)A.sink=FEET+Math.sin((w-LP.DIVE)*40)*.012;
        else{const z=c01((w-(stuck?LP.WIG:LP.DIVE))/.09);A.sink=FEET+(GONE-FEET)*z*z;
          if(z>=1){A.run=null;A.gone=true;A.fall=0;A.wdY=0;A.sink=0;A.roll=0;A.tw=0;A.lk=1;herd.onLand?.(A.idx,R.style);}}}
      return;}
    if(R.ph===3){const F=st==='flop'?.36:FALL,u=Math.min(1,(R.t-up-dur-(st==='trip'?.32:0))/F);A.ox=R.sx+dx*((rim+(d-rim)*u)/d);A.oz=R.sz+dz*((rim+(d-rim)*u)/d);
      if(st==='flop'){A.wdY=Math.sin(u*Math.PI)*.16;A.roll=-1.45*Math.min(1,u*1.6);A.sink=Math.max(0,u-.45)/.55*SINK;}   // belly flop: dives in head first
      else if(st==='ear'){A.wdY=Math.sin(u*Math.PI)*.05;A.sink=u*u*.86;}                                              // gets stuck: the ears stay out
      else{A.wdY=Math.sin(u*Math.PI)*.06;A.sink=u*u*SINK;}
      if(u>=1){if(st==='ear'&&!R.stuck){R.stuck=R.t;R.ph=4;}else{R.ph=5;}}}
    if(R.ph===4){const w=R.t-R.stuck;A.tw=Math.sin(w*26)*.22*(1-w/.55);A.sink=.86+Math.sin(w*30)*.015;if(w>=.55){R.ph=5;R.zip=R.t;}}
    if(R.ph===5){const z=R.zip!=null?Math.min(1,(R.t-R.zip)/.09):1;if(R.zip!=null)A.sink=.86+(SINK-.86)*z;
      if(z>=1){A.run=null;A.gone=true;A.fall=0;A.wdY=0;A.sink=0;A.roll=0;A.tw=0;herd.onLand?.(A.idx,R.style);}}
  }
  // w23 burrow: turn toward the hole, the skeletal 'burrow' clip does the digging; here only the jump arc, the lean and the sink
  function digStep(A,dt){const D=A.dig;D.t+=dt;const t=D.t;
    if(!D.clip){A.wdY=0;if(t<1.0)return;const u=c01((t-1)/.3);A.ox=D.hx*u;A.oz=D.hz*u;A.sink=u*u*SINK;if(u>=1){A.dig=null;A.gone=true;A.sink=0;}return;}   // old GLB without the clip
    const e=sm01(t/.2),u=sm01((t-DIG.CROUCH)/.18);A.yaw=D.y0+(D.yaw-D.y0)*e+Math.PI/2*sm01((t-DIG.TAKEOFF-.04)/(DIG.DIVE-DIG.TAKEOFF-.04));   // w25: faces the camera (3/4) through the crouch; during the flip it turns 90° so the leap and dive read side-on (the forward flip shows the back if it keeps facing the camera). was: back to the camera for the dive. base:: stays facing the camera (3/4 front) through crouch, leap and dive, so the dive and kicking feet read from the front
    A.lk=t<DIG.JUMP?1-.45*e:.55*(1-sm01((t-DIG.JUMP)/.3));
    const v=sm01((t-DIG.TAKEOFF)/((DIG.LAND-DIG.TAKEOFF)*.85)),q=c01((t-DIG.TAKEOFF)/(DIG.LAND-DIG.TAKEOFF));
    const bk=-.42*sm01((t-DIG.CROUCH)/.2)*(1-v);   // backs up a little step in the crouch (a run-up), then the leap carries it over the hole
    A.ox=D.hx*(v+bk);A.oz=D.hz*(v+bk);A.wdY=4*q*(1-q)*1.5;A.roll*=Math.exp(-dt*10);
    if(t<DIG.LAND){A.sink=0;return;}
    if(t<DIG.DIVE){const z=c01((t-DIG.LAND)/(DIG.DIVE-DIG.LAND));A.sink=FEET*z*z;return;}
    if(t<DIG.WIG){A.sink=FEET+Math.sin((t-DIG.DIVE)*40)*.012;return;}
    const z=c01((t-DIG.WIG)/(DIG.PLOP-DIG.WIG));A.sink=FEET+(GONE-FEET)*z*z;
    if(z>=1){A.dig=null;A.gone=true;A.fall=0;A.wdY=0;A.sink=0;A.tw=0;A.lk=1;}}
  const api={
    herd,load,get ready(){return herd.ready;},
    get loaded(){return !!herd.mesh;},
    // LOD: the near-res body for small boards, the light one from 6×6 on
    setBoard(N){if(!herd.mesh)return;const l=1; // light LOD on every board: 25 near-LOD animals alone were ~136k tris (5×5 total ~220k)
    if(l!==herd.lod){herd.lod=l;herd.mesh.geometry=herd.model.lods[Math.min(l,herd.model.lods.length-1)];}},
    set(i,value,at,{hop=0,spec=null}={}){
      if(!herd.mesh)return;const A=rig(i),R=spec||regionOf(value);A.at=at;A.a=1;A.dy=0;A.mark=0;
      _c.set(R.tint||'#ffffff');herd.tint.setXYZW(i,_c.r,_c.g,_c.b,R.tint?1:0);herd.tint.needsUpdate=true;
      if(i+1>herd.mesh.count)herd.mesh.count=shadow.count=i+1;
      A.sq=A.sqv=A.sqT=0;A.sit=seated&&!!A.act.sit;A.found=false;A.dig=null;A.run=null;A.gone=false;A.fall=0;A.sink=0;A.tw=0;A.lk=1;A.roll=0;A.ox=A.oz=0;A.yaw=0;A.hs=HS(A);setGr(i,A,GT(A));
      for(const k in A.act)if(!/^(blink|wink)/.test(k))A.act[k].stop();A.act[REST(A)].play().setEffectiveWeight(1);A.cur=REST(A);A.busy=0;
      A.hopIn=hop;A.live=true;writeInst(i);A.mixer.update(0);writeRig(i);
    },
    occupant(i,a,dy=0){const A=herd.animals[i];if(!A||!herd.mesh)return;
      const was=A.a;A.a=Math.max(0,a);A.dy=dy;
      if(was>=.999&&A.a<.999&&A.cur!=='duck')play(A,'duck',.06);
      else if(was<=0&&A.a>0)play(A,'hop',.05);
      writeInst(i);},
    marked(i,a,instant=false){const A=herd.animals[i];if(!A||!herd.mesh)return;
      // found: the animal digs its burrow (dig clip), then drops into it and is gone; un-find brings it back
      if(A.mark<=0&&a>0){A.found=true;A.gone=false;A.fall=0;
        if(instant){A.dig=null;A.gone=true;A.sink=0;A.tw=0;writeInst(i);}
        else{const hx=HOLE_OFF.x,hz=HOLE_OFF.z;const yc=Math.max(-.7,Math.min(.7,Math.atan2(-(VIEW.z-A.at.z),VIEW.x-A.at.x)+Math.PI/2));   // straight at the camera from this cell
          A.dig={t:0,clip:!!A.act.burrow,hx,hz,y0:A.yaw,yaw:yc+.16,face:Math.atan2(-hz,hx)+Math.PI/2};A.ox=A.oz=0;A.roll=0;
          play(A,A.act.burrow?'burrow':A.act.dig?'dig':REST(A),.12);}}
      else if(A.mark>0&&a<=0&&A.found){A.found=false;A.dig=null;A.gone=false;A.fall=0;A.sink=0;A.tw=0;A.lk=1;A.ox=A.oz=0;A.yaw=0;play(A,REST(A),.2);writeInst(i);}
      A.mark=a;},
    // excluded = stand up (on) / sit back down (off); instant = no transition (level start, lazy replay)
    stand(i,on,instant=false){const A=herd.animals[i];if(!A||!herd.mesh||!A.act.sit||!seated)return;
      const sit=!on;if(A.sit===sit&&!instant)return;A.sit=sit;if(A.run||A.gone||A.found)return;
      if(instant){A.hs=HS(A);setGr(i,A,GT(A));for(const k in A.act)if(!/^(blink|wink)/.test(k))A.act[k].stop();A.act[REST(A)].play().setEffectiveWeight(1);A.cur=REST(A);A.busy=0;A.live=true;A.mixer.update(0);writeRig(i);writeInst(i);return;}
      if(on)play(A,A.act.stand?'stand':'idle',.08);else play(A,'sit',.22);},
    // found elsewhere: stand up, run to the burrow at world (x,z), fall in, gone. delay = stagger (s)
    runTo(i,x,z,delay=0,instant=false,style=''){const A=herd.animals[i];if(!A||!herd.mesh||!A.at)return;
      const p=A.at.pitch;A.found=false;
      if(instant){A.run=null;A.gone=true;A.fall=0;A.sink=0;writeInst(i);return;}
      A.run={t:-delay,tx:(x-A.at.x)/p,tz:(z-A.at.z)/p,ph:0,sx:A.ox,sz:A.oz,wasSit:A.sit,style};A.gone=false;A.fall=0;A.sink=0;A.tw=0;A.live=true;},
    unrun(i){const A=herd.animals[i];if(!A||!herd.mesh)return;if(!A.run&&!A.gone)return;
      A.run=null;A.gone=false;A.fall=0;A.sink=0;A.tw=0;A.lk=1;A.roll=0;A.ox=A.oz=0;A.yaw=0;play(A,REST(A),.1);writeInst(i);},
    // start-screen friend: single reactions (hop = hop + wave, tilt = curious head cock) and a one-eye wink
    react(i,name,fade=.12){const A=herd.animals[i];if(A&&A.act[name]){play(A,name,fade);A.blinkIn=Math.max(A.blinkIn,1.4);}},
    wink(i,side='R'){const A=herd.animals[i],w=A&&A.act['wink'+side];if(!w)return;w.reset().setLoop(THREE.LoopOnce,1);w.clampWhenFinished=false;w.enabled=true;w.setEffectiveWeight(1).play();A.blinking=.95;A.blinkIn=Math.max(A.blinkIn,1.6);A.dbl=false;},
    // w24: duck down / squash flat out of the way (target 1) and pop back up with a hop (target 0); rig clip + a springy scale
    squash(i,on){const A=herd.animals[i];if(!A||!herd.mesh||!A.at)return;if(A.sq===undefined){A.sq=0;A.sqv=0;}A.sqT=on?1:0;A.live=true;
      const waiting=!A.run||A.run.t<0;   // (an animal already assigned to the burrow but not yet running still ducks)
      if(on){if(waiting&&!A.dig&&!A.gone&&A.act.hide&&A.cur!=='hide')play(A,'hide',.1);}
      else if(A.cur==='hide'&&waiting&&!A.dig&&!A.gone&&A.act.hop)play(A,'hop',.05);},   // happy hop back up
    // hide a cell's animal (its species changed)
    remove(i){const A=herd.animals[i];if(!A||!herd.mesh)return;A.at=null;A.live=false;_m.makeScale(0,0,0);herd.mesh.setMatrixAt(i,_m);shadow.setMatrixAt(i,_m);herd.mesh.instanceMatrix.needsUpdate=shadow.instanceMatrix.needsUpdate=true;},
    has(i){return !!(herd.animals[i]&&herd.animals[i].at);},
    cheer(){for(const A of herd.animals)if(A&&A.at&&A.a>0&&!A.gone&&!A.dig&&!A.run){A.cheerIn=rnd()*.35;}},
    clear(){if(!herd.mesh)return;
      // w15: a level start must leave NO stale instance behind. count=0 alone is not enough: the next level raises the count to
      // (highest own cell index + 1) and every slot below it that this level does not fill again (cells of OTHER species)
      // would still draw the previous level's matrix – doubled, off-grid animals (iPhone bug w15).
      _m.makeScale(0,0,0);const n=Math.max(herd.mesh.count,shadow.count,herd.animals.length);
      for(let k=0;k<n;k++){herd.mesh.setMatrixAt(k,_m);shadow.setMatrixAt(k,_m);}
      herd.mesh.instanceMatrix.needsUpdate=shadow.instanceMatrix.needsUpdate=true;herd.mesh.count=shadow.count=0;
      for(const A of herd.animals)if(A){A.at=null;A.live=false;A.run=null;A.dig=null;A.gone=false;A.fall=0;A.found=false;A.mark=0;A.hopIn=0;A.cheerIn=0;A.ox=A.oz=A.yaw=A.roll=A.wdY=A.sink=A.tw=0;A.lk=1;A.sq=A.sqv=A.sqT=0;}},
    // per frame: returns true when the animals need a new picture
    update(dt){
      if(!herd.mesh||!herd.mesh.count)return false;
      let busy=false;
      for(const A of herd.animals){if(!A||!A.at||A.a<=0&&A.cur!=='hop')continue;
        if(A.run||A.dig){busy=true;if(A.run)continue;}if(A.gone)continue;
        if(Math.abs(HS(A)-A.hs)>.002||Math.abs(GT(A)-(A.gr||0))>.004)busy=true;
        if(A.sqT!==undefined&&(Math.abs(A.sq-A.sqT)>.004||Math.abs(A.sqv)>.03))busy=true;
        if(A.hopIn>0){A.hopIn-=dt;if(A.hopIn<=0){A.hopIn=0;play(A,'hop',.05);}}
        if(A.cheerIn>0){A.cheerIn-=dt;if(A.cheerIn<=0){A.cheerIn=0;play(A,A.sit&&A.act.sitcheer?'sitcheer':'cheer',.1);}}
        A.blinkIn-=dt;if(A.blinkIn<=0){A.blinkIn=2.2+rnd()*4.5;A.dbl=rnd()<.18;A.act.blink.reset().setLoop(THREE.LoopOnce,1).play();A.blinking=.3;}
        if(A.blinking>0){A.blinking-=dt;busy=true;}
        if(A.busy||A.act[REST(A)].getEffectiveWeight()<.999||A.blinking>0)busy=true;
      }
      // idle-only frames run at a capped rate (idleHz; 0 = still pose) – reactions and blinks at full rate
      let step=dt;
      if(!busy){if(!herd.idleHz)return false;herd.idleAcc+=dt;if(herd.idleAcc<1/herd.idleHz)return false;step=herd.idleAcc;}
      herd.idleAcc=0;
      for(let i=0;i<herd.animals.length;i++){const A=herd.animals[i];if(!A||!A.at||A.a<=0&&A.cur!=='hop')continue;
        if(A.gone&&!A.run)continue;
        if(A.sqT!==undefined){const dts=Math.min(step,.034);A.sqv+=((A.sqT-A.sq)*260-A.sqv*17)*dts;A.sq+=A.sqv*dts;if(Math.abs(A.sq-A.sqT)<.004&&Math.abs(A.sqv)<.03){A.sq=A.sqT;A.sqv=0;}}
        {const t=HS(A),d=t-A.hs;A.hs=Math.abs(d)<.002?t:A.hs+d*Math.min(1,step*9);}
        {const t=GT(A),g=A.gr||0;if(Math.abs(t-g)>.004){setGr(i,A,t>g?Math.min(t,g+step/.3):Math.max(t,g-step/.28));}else if(g!==t)setGr(i,A,t);}   // w26: ~.3 s fade
        if(A.dig)digStep(A,step);else if(A.run)runStep(A,step);else if(A.cur===REST(A)&&!A.mark&&A.a>.999){if(!still)wander(A,step);}else settle(A,step);
        A.mixer.update(step);writeRig(i);writeInst(i);}
      return true;
    },
    setIdleHz(v){herd.idleHz=v;},
    get stats(){return {loaded:!!herd.mesh,count:herd.mesh?.count||0,lod:herd.lod,idleHz:herd.idleHz,tris:herd.mesh?(herd.mesh.geometry.index?herd.mesh.geometry.index.count/3:0):0};},
  };
  return api;
}

// ---- all species of the board: same api as createHerd, one createHerd (= one instanced draw + one shadow draw) per species.
// A species' GLB is fetched the first time a cell needs it (the mouse is loaded up front); the wrapper remembers every cell's
// state and replays it into a species herd as soon as that one is ready. onLoaded(model) fires after each species arrives.
export function createHerds(scene,{maxCells=81,idleHz=30,onLoaded=null,seated=true}={}){
  const hs={},cells=[];let boardN=5,hz=idleHz;
  let onLand=null;
  function herdFor(m){if(!hs[m]){hs[m]=createHerd(scene,{maxCells,idleHz:hz,model:m,size:SPECIES_SIZE[m]||1,lazy:true,seated});hs[m].herd.onLand=onLand;}return hs[m];}
  function replay(m){const h=hs[m];if(!h.loaded)return;h.setBoard(boardN);
    cells.forEach((c,i)=>{if(!c||c.model!==m)return;h.set(i,c.value,c.at,{hop:c.hop,spec:c.spec});h.occupant(i,c.a,c.dy);if(c.stand)h.stand(i,true,true);if(c.mark>0)h.marked(i,c.mark,true);if(c.gone)h.runTo(i,c.gone[0],c.gone[1],0,true);});}
  function need(m){const h=herdFor(m);if(!h.loaded&&!h.ready)h.load().then(()=>{replay(m);onLoaded?.(m);}).catch(e=>console.warn('animals: species',m,e));return h;}
  const live=()=>Object.values(hs).filter(h=>h.loaded);
  const api={
    herds:hs,all:()=>live().map(h=>h.herd),
    ready:need('animal-1').ready.then(()=>{},()=>{}).then(()=>hs['animal-1'].loaded?api:Promise.reject(new Error('mouse')) ),
    get loaded(){return !!hs['animal-1']?.loaded;},
    shown(i){const c=cells[i];return !!(c&&hs[c.model]?.has(i));},
    setBoard(N){boardN=N;for(const h of live())h.setBoard(N);},
    set(i,value,at,{hop=0,region=-1}={}){
      const spec=speciesOf(region,value),old=cells[i];
      if(old&&old.model!==spec.model&&hs[old.model]?.loaded)hs[old.model].remove(i);
      const c=cells[i]={model:spec.model,spec,value,at,hop,a:1,dy:0,mark:0,stand:false,gone:null},h=need(spec.model);
      if(h.loaded)h.set(i,value,at,{hop,spec});},
    occupant(i,a,dy=0){const c=cells[i];if(!c)return;c.a=Math.max(0,a);c.dy=dy;const h=hs[c.model];if(h?.loaded)h.occupant(i,a,dy);},
    marked(i,a,instant){const c=cells[i];if(!c)return;c.mark=a;const h=hs[c.model];if(h?.loaded)h.marked(i,a,instant);},
    stand(i,on,instant){const c=cells[i];if(!c)return;c.stand=!!on;const h=hs[c.model];if(h?.loaded)h.stand(i,on,instant);},
    runTo(i,x,z,delay,instant,style){const c=cells[i];if(!c)return;c.gone=[x,z];const h=hs[c.model];if(h?.loaded)h.runTo(i,x,z,delay,instant,style);},
    set onLand(f){onLand=f;for(const h of Object.values(hs))h.herd.onLand=f;},
    unrun(i){const c=cells[i];if(!c)return;c.gone=null;const h=hs[c.model];if(h?.loaded)h.unrun(i);},
    react(i,n,f){const c=cells[i];c&&hs[c.model]?.react(i,n,f);},
    squash(i,on){const c=cells[i];c&&hs[c.model]?.squash(i,on);},
    wink(i,side){const c=cells[i];c&&hs[c.model]?.wink(i,side);},
    cheer(){for(const h of live())h.cheer();},
    clear(){for(const h of live())h.clear();cells.length=0;},
    update(dt){let b=false;for(const h of live())if(h.update(dt))b=true;return b;},
    setIdleHz(v){hz=v;for(const h of Object.values(hs))h.setIdleHz(v);},
    get stats(){const L=live();return {loaded:api.loaded,count:L.reduce((n,h)=>n+(h.herd.mesh?.count||0),0),lod:1,idleHz:hz,species:L.length,
      tris:L.reduce((n,h)=>Math.max(n,h.stats.tris),0)};},
  };
  return api;
}
