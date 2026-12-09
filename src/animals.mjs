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

export const MODELS={'animal-1':'src/models/animal-1.glb?v=w6'};
export const REGION_ANIMALS={
  1:{model:'animal-1',tint:'#3d8bff'},2:{model:'animal-1',tint:'#ff4a5a'},3:{model:'animal-1',tint:'#ffc414'},4:{model:'animal-1',tint:'#ff9a2a'},
  5:{model:'animal-1',tint:'#a46bff'},7:{model:'animal-1',tint:'#ff69c4'},8:{model:'animal-1',tint:'#1fd0c6'},9:{model:'animal-1',tint:'#f4f5fb'},
};
const regionOf=v=>REGION_ANIMALS[v]||REGION_ANIMALS[(v-1)%8+1]||REGION_ANIMALS[1];
const SIZE=.62;          // animal height in field pitches
const LEAN=-.55;         // lean back toward the (steep) board camera so the faces read, like looking up at the player
const IDLE_CLIPS=['idle'];

let rs=24681;const rnd=()=>(rs=(rs*16807)%2147483647)/2147483647;
const loader=new GLTFLoader();
const cache={};
function loadModel(name){
  return cache[name]||(cache[name]=new Promise((ok,fail)=>loader.load(MODELS[name],g=>{
    const meshes=[];g.scene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);});
    meshes.sort((a,b)=>a.name.localeCompare(b.name));          // animal_lod0, animal_lod1
    g.scene.updateMatrixWorld(true);
    const sk=meshes[0].skeleton,rootBone=sk.bones.find(b=>!b.parent?.isBone);
    const lid=t=>/lid/i.test(t.name);
    const clips={};for(const c of g.animations){const k=c.clone();k.tracks=k.tracks.filter(t=>c.name==='blink'?lid(t):!lid(t));clips[c.name]=k;}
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
uniform highp sampler2D uBones;attribute vec4 skinIndex;attribute vec4 skinWeight;attribute vec4 aTint;varying vec4 vTint;
mat4 hBone(float i){int x=int(i)*4,y=gl_InstanceID;return mat4(texelFetch(uBones,ivec2(x,y),0),texelFetch(uBones,ivec2(x+1,y),0),texelFetch(uBones,ivec2(x+2,y),0),texelFetch(uBones,ivec2(x+3,y),0));}`)
      .replace('#include <beginnormal_vertex>',`mat4 hSk=skinWeight.x*hBone(skinIndex.x)+skinWeight.y*hBone(skinIndex.y)+skinWeight.z*hBone(skinIndex.z)+skinWeight.w*hBone(skinIndex.w);
vTint=aTint;
#include <beginnormal_vertex>
objectNormal=normalize(mat3(hSk)*objectNormal);`)
      .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=(hSk*vec4(transformed,1.)).xyz;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vTint;')
      .replace('#include <map_fragment>',`#include <map_fragment>
{ vec3 t=diffuseColor.rgb;float mx=max(t.r,max(t.g,t.b)),mn=min(t.r,min(t.g,t.b)),l=dot(t,vec3(.2126,.7152,.0722));
  // fur = light, unsaturated texels (eyes are dark, ears/nose/paws pink): only those take the region colour
  float fur=(1.-smoothstep(.10,.24,(mx-mn)/max(mx,1e-3)))*smoothstep(.025,.07,l)*vTint.a;
  vec3 tinted=vTint.rgb*clamp(l*2.35,0.,1.25)+vec3(l*.12);
  diffuseColor.rgb=mix(t,tinted,fur); }`);
  };
  m.customProgramCacheKey=()=>'herd-skin';
  return m;
}
function blobTex(){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba(0,0,0,.5)');g.addColorStop(.55,'rgba(0,0,0,.28)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}

export function createHerd(scene,{maxCells=81,idleHz=30}={}){
  const _e=new THREE.Euler(),_qi=new THREE.Quaternion(),_m=new THREE.Matrix4(),_m2=new THREE.Matrix4(),_q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.PI/2),_p=new THREE.Vector3(),_s=new THREE.Vector3(),_c=new THREE.Color(),_q0=new THREE.Quaternion();
  const herd={ready:null,mesh:null,shadow:null,lod:0,model:null,boneTex:null,animals:[],idleHz,idleAcc:0,count:0,visible:true};
  // soft contact shadows (no shadow-map work while the animals move)
  const shGeo=new THREE.PlaneGeometry(1,1);shGeo.rotateX(-Math.PI/2);
  const shadow=new THREE.InstancedMesh(shGeo,new THREE.MeshBasicMaterial({map:blobTex(),transparent:true,depthWrite:false,toneMapped:false}),maxCells);
  shadow.name='Herd_shadow';shadow.frustumCulled=false;shadow.count=0;shadow.renderOrder=5;herd.shadow=shadow;
  herd.ready=loadModel('animal-1').then(M=>{
    herd.model=M;const nB=M.boneNames.length;
    const data=new Float32Array(nB*4*maxCells*4);
    const tex=new THREE.DataTexture(data,nB*4,maxCells,THREE.RGBAFormat,THREE.FloatType);tex.needsUpdate=true;herd.boneTex=tex;
    const geo=M.lods[0];
    herd.tint=new THREE.InstancedBufferAttribute(new Float32Array(maxCells*4),4);
    for(const g of M.lods)g.setAttribute('aTint',herd.tint);
    const mesh=new THREE.InstancedMesh(geo,herdMaterial(M.map,tex,nB),maxCells);
    mesh.name='Herd_animal-1';mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;mesh.count=0;mesh.renderOrder=6;
    herd.mesh=mesh;scene.add(mesh);scene.add(shadow);
    return herd;
  });
  // one rig per field: cloned bones, a mixer, and the clip actions
  function rig(i){
    const M=herd.model;let A=herd.animals[i];if(A)return A;
    const holder=new THREE.Object3D();holder.matrixAutoUpdate=false;holder.matrix.copy(M.rootParentWorld);
    const root=M.rootBone.clone(true);holder.add(root);
    const bones=M.boneNames.map(n=>root.name===n?root:root.getObjectByName(n));
    const mixer=new THREE.AnimationMixer(holder),act={};
    for(const k in M.clips)act[k]=mixer.clipAction(M.clips[k]);
    A=herd.animals[i]={holder,root,bones,mixer,act,at:null,a:1,dy:0,mark:0,cur:null,busy:0,blinkIn:1+rnd()*4,yaw:(rnd()-.5)*.5,dirty:true,live:false,hopIn:0};
    mixer.addEventListener('finished',e=>{if(e.action===act.blink){if(A.dbl){A.dbl=false;act.blink.reset().play();}return;}
      if(e.action===act.hop){A.busy=0;play(A,'idle',.25);}});
    const idle=act.idle;idle.play();idle.time=rnd()*idle.getClip().duration;idle.timeScale=.85+rnd()*.3;A.cur='idle';
    return A;
  }
  function play(A,name,fade=.12,once=true){
    const to=A.act[name],from=A.act[A.cur];if(!to)return;
    if(once){to.reset();to.setLoop(name==='cheer'?THREE.LoopRepeat:THREE.LoopOnce,Infinity);to.clampWhenFinished=true;}
    to.enabled=true;to.setEffectiveWeight(1);to.play();
    if(from&&from!==to)from.crossFadeTo(to,fade,false);else to.fadeIn(fade);
    A.cur=name;A.busy=name==='idle'?0:1;A.live=true;
  }
  function writeRig(i){
    const A=herd.animals[i],M=herd.model,nB=A.bones.length,d=herd.boneTex.image.data,o=i*nB*16;
    A.holder.updateMatrixWorld(true);
    for(let b=0;b<nB;b++){_m.multiplyMatrices(A.bones[b].matrixWorld,M.boneInverses[b]);_m.premultiply(M.bindInv).multiply(M.bind);d.set(_m.elements,o+b*16);}
    herd.boneTex.needsUpdate=true;
  }
  function writeInst(i){
    const A=herd.animals[i];if(!A||!A.at||!herd.mesh)return;const at=A.at,a=A.a,s=at.pitch*SIZE;
    // model origin = body centre (feet at -0.5): stand on the feet, leaning back around them toward the camera
    const h=.5*s*a;_p.set(at.x,at.y-.004-(1-a)*s*.55+A.dy+h*Math.cos(LEAN),at.z+h*Math.sin(LEAN));
    _s.set(s*(.5+.5*a),s*a,s*(.5+.5*a));if(a<=0)_s.setScalar(0);
    _e.set(LEAN,A.yaw-Math.PI/2,0,'XYZ');_qi.setFromEuler(_e);
    _m.compose(_p,_qi,_s);herd.mesh.setMatrixAt(i,_m);herd.mesh.instanceMatrix.needsUpdate=true;
    const r=s*.62*(.4+.6*a);_p.set(at.x,at.y+.004,at.z+s*.04);_s.set(r,1,r*.85);if(a<=0)_s.setScalar(0);
    _m.compose(_p,_q0,_s);shadow.setMatrixAt(i,_m);shadow.instanceMatrix.needsUpdate=true;
  }
  const api={
    herd,ready:herd.ready,
    get loaded(){return !!herd.mesh;},
    // LOD: the near-res body for small boards, the light one from 6×6 on
    setBoard(N){if(!herd.mesh)return;const l=N>=6?1:0;if(l!==herd.lod){herd.lod=l;herd.mesh.geometry=herd.model.lods[Math.min(l,herd.model.lods.length-1)];}},
    set(i,value,at,{hop=0}={}){
      if(!herd.mesh)return;const A=rig(i),R=regionOf(value);A.at=at;A.a=1;A.dy=0;A.mark=0;
      _c.set(R.tint||'#ffffff');herd.tint.setXYZW(i,_c.r,_c.g,_c.b,R.tint?1:0);herd.tint.needsUpdate=true;
      if(i+1>herd.mesh.count)herd.mesh.count=shadow.count=i+1;
      A.act.caught.stop();A.act.duck.stop();A.act.cheer.stop();A.act.hop.stop();A.act.idle.play().setEffectiveWeight(1);A.cur='idle';A.busy=0;
      A.hopIn=hop;A.live=true;writeInst(i);A.mixer.update(0);writeRig(i);
    },
    occupant(i,a,dy=0){const A=herd.animals[i];if(!A||!herd.mesh)return;
      const was=A.a;A.a=Math.max(0,a);A.dy=dy;
      if(was>=.999&&A.a<.999&&A.cur!=='duck')play(A,'duck',.06);
      else if(was<=0&&A.a>0)play(A,'hop',.05);
      writeInst(i);},
    marked(i,a){const A=herd.animals[i];if(!A||!herd.mesh)return;
      if(A.mark<=0&&a>0&&A.cur!=='caught'){play(A,'caught',.06);}
      else if(A.mark>0&&a<=0&&A.cur==='caught'){play(A,'idle',.3);}
      A.mark=a;},
    cheer(){for(const A of herd.animals)if(A&&A.at&&A.a>0){A.cheerIn=rnd()*.35;}},
    clear(){if(!herd.mesh)return;herd.mesh.count=shadow.count=0;for(const A of herd.animals)if(A){A.at=null;A.live=false;}},
    // per frame: returns true when the animals need a new picture
    update(dt){
      if(!herd.mesh||!herd.mesh.count)return false;
      let busy=false;
      for(const A of herd.animals){if(!A||!A.at||A.a<=0&&A.cur!=='hop')continue;
        if(A.hopIn>0){A.hopIn-=dt;if(A.hopIn<=0){A.hopIn=0;play(A,'hop',.05);}}
        if(A.cheerIn>0){A.cheerIn-=dt;if(A.cheerIn<=0){A.cheerIn=0;play(A,'cheer',.1);}}
        A.blinkIn-=dt;if(A.blinkIn<=0){A.blinkIn=2.2+rnd()*4.5;A.dbl=rnd()<.18;A.act.blink.reset().setLoop(THREE.LoopOnce,1).play();A.blinking=.25;}
        if(A.blinking>0){A.blinking-=dt;busy=true;}
        if(A.busy||A.act.idle.getEffectiveWeight()<.999||A.blinking>0)busy=true;
      }
      // idle-only frames run at a capped rate (idleHz; 0 = still pose) – reactions and blinks at full rate
      let step=dt;
      if(!busy){if(!herd.idleHz)return false;herd.idleAcc+=dt;if(herd.idleAcc<1/herd.idleHz)return false;step=herd.idleAcc;}
      herd.idleAcc=0;
      for(let i=0;i<herd.animals.length;i++){const A=herd.animals[i];if(!A||!A.at||A.a<=0&&A.cur!=='hop')continue;A.mixer.update(step);writeRig(i);}
      return true;
    },
    setIdleHz(v){herd.idleHz=v;},
    get stats(){return {loaded:!!herd.mesh,count:herd.mesh?.count||0,lod:herd.lod,idleHz:herd.idleHz,tris:herd.mesh?(herd.mesh.geometry.index?herd.mesh.geometry.index.count/3:0):0};},
  };
  return api;
}
