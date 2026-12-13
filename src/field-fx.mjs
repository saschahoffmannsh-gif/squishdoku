// SquishDoku field effects: everything that stands ON a meadow field. These are the drop-in points for the
// coming graphics (Sascha): the 8 animal GLBs replace the occupant tokens, the cage replaces the cage stand-in.
//   setOccupant(i, value, at)   who stands on field i: now a soft rounded token in the region colour (later: the
//                               region's animal). value = region colour value (1–5, 7–9; 6 = gold is never a region)
//   occupant(i, a)              0..1: 1 = standing, 0 = gone (ducked into the grass when the field is excluded)
//   marked(i, a, at)            0..1: hold → the cage stand-in around the occupant, a warm halo ring, a sparkle
//   excluded(i, a, at, instant) 0..1: the small × on the flattened grass; a light leaf puff when it happens
// at = {x, y, z, pitch}: field centre on the lawn (world) and the field size. Everything is pooled
// (instanced meshes, one points cloud): a handful of draw calls for any board size.
import {THREE} from '../vendor/squish-attack/squish/squish-graphics.js?v=play-sharp-1';
import {createHerds,HOLE_OFF} from './animals.mjs?v=w26';
export {HOLE_OFF};
import {comicSparkTexture} from '../vendor/squish-attack/game/comic-style.mjs?v=launch-26';

// interim region colours: soft, cheerful and clearly apart (never gold: gold means "marked")
export const OCCUPANT_COLORS={1:'#3d8bff',2:'#ff4a5a',3:'#ffc414',4:'#ff9a2a',5:'#a46bff',7:'#ff69c4',8:'#1fd0c6',9:'#f4f5fb'};
const colorOf=v=>OCCUPANT_COLORS[v]||OCCUPANT_COLORS[(v-1)%8+1]||'#ffffff';

function canvasTex(size,draw){const c=document.createElement('canvas');c.width=c.height=size;draw(c.getContext('2d'),size);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
const softDot=()=>canvasTex(64,(x,s)=>{const g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.55,'rgba(255,255,255,.75)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,s,s);});
const haloTex=()=>canvasTex(128,(x,s)=>{const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.46,'rgba(255,255,255,.04)');g.addColorStop(.6,'rgba(255,255,255,1)');g.addColorStop(.74,'rgba(255,255,255,.42)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,s,s);});
// the × of an excluded field: cream strokes with a soft dark edge, readable on grass
const crossTex=()=>canvasTex(128,(x,s)=>{x.lineCap='round';x.translate(64,64);
  for(const [w,c] of [[30,'rgba(20,40,10,.35)'],[20,'rgba(255,250,236,.95)']]){x.lineWidth=w;x.strokeStyle=c;x.beginPath();x.moveTo(-34,-34);x.lineTo(34,34);x.moveTo(34,-34);x.lineTo(-34,34);x.stroke();}});

// geometry helpers
function merge(list){
  const pos=[],nor=[];
  for(const g0 of list){const g=g0.index?g0.toNonIndexed():g0;pos.push(...g.attributes.position.array);nor.push(...g.attributes.normal.array);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));return g;
}
// occupant token: a soft jelly gumdrop dome (base radius 1, height 1)
function tokenGeo(){
  const prof=[[0,0],[.9,0],[.99,.05],[1,.18],[.98,.36],[.92,.56],[.8,.74],[.62,.88],[.36,.97],[0,1.0]].map(([x,y])=>new THREE.Vector2(x,y));
  return new THREE.LatheGeometry(prof,18); // lathe normals are smooth across the seam (no computeVertexNormals)
}
// burrow (found animal): a dark earth hole with a raised rim and the thrown-up dirt mound behind it (radius ~1)
function holeGeo(){
  const pos=[],nor=[],col=[],C=new THREE.Color();
  const add=(g0,hex)=>{const g=g0.index?g0.toNonIndexed():g0;pos.push(...g.attributes.position.array);nor.push(...g.attributes.normal.array);
    C.set(hex);const n=g.attributes.position.count;for(let k=0;k<n;k++){const y=g.attributes.position.array[k*3+1],f=.82+.35*Math.min(1,Math.max(0,y));col.push(C.r*f,C.g*f,C.b*f);}};
  const pit=new THREE.CircleGeometry(.62,20);pit.rotateX(-Math.PI/2);pit.translate(0,.03,0);add(pit,'#1c0f06');
  const pit2=new THREE.CylinderGeometry(.62,.5,.2,20,1,true);pit2.translate(0,-.05,0);add(pit2,'#2b170a');
  const rim=new THREE.TorusGeometry(.72,.16,6,22);rim.rotateX(Math.PI/2);rim.scale(1,.55,1);rim.translate(0,.04,0);add(rim,'#7b4a24');
  const patch=new THREE.CircleGeometry(1.2,22);patch.rotateX(-Math.PI/2);patch.scale(1,1,.75);patch.translate(.15,.012,.15);add(patch,'#7a5230'); // trodden dirt: the cell reads as "found" without any glow
  const mound=new THREE.SphereGeometry(.62,14,8,0,Math.PI*2,0,Math.PI/2);mound.scale(1.2,.9,.62);mound.translate(.45,0,1.0);add(mound,'#8d5a2b');
  for(const [x,z,r] of [[-.86,-.42,.17],[.92,-.5,.14],[1.25,.75,.15],[-.3,1.45,.13],[.95,.38,.1]]){const c=new THREE.SphereGeometry(r,7,5);c.scale(1,.75,1);c.translate(x,r*.4,z);add(c,'#6e4220');}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));return g;
}
// hole position inside its field: right of and a little behind the digging animal
const HOLE_R=.34;
// cage stand-in (unused since w23, kept for reference): base ring, 8 bars and a little dome with a knob (radius 1, height ~1.7)
function cageGeo(){
  const parts=[];
  const ring=new THREE.TorusGeometry(1,.07,6,28);ring.rotateX(Math.PI/2);ring.translate(0,.05,0);parts.push(ring);
  const ring2=new THREE.TorusGeometry(.98,.05,5,28);ring2.rotateX(Math.PI/2);ring2.translate(0,1.25,0);parts.push(ring2);
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2,b=new THREE.CylinderGeometry(.045,.045,1.22,5);b.translate(Math.cos(a)*.99,.65,Math.sin(a)*.99);parts.push(b);}
  // open bird-cage top: two crossing arches (so the caught animal stays visible) and a round knob
  for(const r of [0,Math.PI/2]){const arc=new THREE.TorusGeometry(.98,.045,5,18,Math.PI);arc.scale(1,.5,1);arc.rotateY(r);arc.translate(0,1.25,0);parts.push(arc);}
  const knob=new THREE.SphereGeometry(.13,10,6);knob.translate(0,1.74,0);parts.push(knob);
  return merge(parts);
}

export function createFieldFx(scene,{maxCells=81,maxPuff=300,idleHz}={}){
  const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_s=new THREE.Vector3(),_p=new THREE.Vector3(),_c=new THREE.Color();
  // ---- occupant tokens
  const tokMat=new THREE.MeshStandardMaterial({roughness:.32,metalness:0,envMapIntensity:.8});
  const tokens=new THREE.InstancedMesh(tokenGeo(),tokMat,maxCells);tokens.name='Field_occupant';tokens.frustumCulled=false;tokens.castShadow=true;tokens.renderOrder=6;
  for(let i=0;i<maxCells;i++)tokens.setColorAt(i,_c.set('#ffffff'));
  tokens.count=0;scene.add(tokens);
  const occ={at:[],a:new Float32Array(maxCells),dy:new Float32Array(maxCells),v:[]};
  // ---- the animals (src/animals.mjs): replace the tokens once the GLB is in; if it never loads, the tokens stay
  // one herd per species (lazy): a cell shows its token until its species' GLB is in; onLoaded fires after every species
  const herd=createHerds(scene,{maxCells,idleHz:idleHz??30,onLoaded:()=>{herd.setBoard(boardN);for(let i=0;i<occ.at.length;i++)if(occ.at[i])writeToken(i);onHerd?.();}});let onHerd=null;
  herd.ready.catch(e=>console.warn('animals: tokens stay',e));
  // a runner disappeared into its burrow: the hole squashes (pile-up wobble) and coughs a little dirt
  const runInto=[];let userLand=null;
  herd.onLand=(i,style)=>{const j=runInto[i];if(j>=0&&cageAt[j]){bump[j]=Math.min(1,(bump[j]||0)+(style==='flop'?.9:.55));bumping=1;puff(holeOf(cageAt[j]),DIRT,style==='flop'?9:4,true,style==='flop'?.9:.55);}userLand?.(i,j,style);};
  let boardN=5;
  function writeToken(i){
    const at=occ.at[i];if(!at)return;
    if(herd.shown(i)){_m.makeScale(0,0,0);tokens.setMatrixAt(i,_m);tokens.instanceMatrix.needsUpdate=true;return;}   // its animal is standing there
    const a=occ.a[i],s=at.pitch*.25;
    // gone = ducked into the grass: shrinks and sinks
    _p.set(at.x,at.y-(1-a)*s*.9+occ.dy[i],at.z);_s.set(s*(.4+.6*a),s*a,s*(.4+.6*a));if(a<=0)_s.setScalar(0);
    _m.compose(_p,_q,_s);tokens.setMatrixAt(i,_m);tokens.instanceMatrix.needsUpdate=true;
  }
  // ---- burrow (replaces the cage): pops up elastic, throws a little dirt
  const cageMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.95,metalness:0,envMapIntensity:.4,side:THREE.DoubleSide});
  const cages=new THREE.InstancedMesh(holeGeo(),cageMat,maxCells);cages.name='Field_burrow';cages.frustumCulled=false;cages.castShadow=false;cages.receiveShadow=true;cages.count=0;cages.renderOrder=5;scene.add(cages);
  const holeOf=at=>({x:at.x+HOLE_OFF.x*at.pitch,y:at.y,z:at.z+HOLE_OFF.z*at.pitch,pitch:at.pitch});
  const cageA=new Float32Array(maxCells),cageAt=[],bump=new Float32Array(maxCells);let bumping=0;
  function writeCages(){let n=0;for(let i=0;i<maxCells;i++)if(cageA[i]>0)n=i+1;
    for(let i=0;i<n;i++){const at=cageAt[i],a=cageA[i];if(!at||a<=0){_m.makeScale(0,0,0);cages.setMatrixAt(i,_m);continue;}
      const b=bump[i]>0?Math.sin((1-bump[i])*Math.PI*3)*bump[i]*.35:0,s=at.pitch*HOLE_R,h=Math.max(0,a)*(1+.35*Math.max(0,a-1)*4)*(1+b),w=Math.min(1.15,a)*(1-b*.4);const o=holeOf(at);_p.set(o.x,at.y-.005,o.z);_s.set(s*w,s*h,s*w);_m.compose(_p,_q,_s);cages.setMatrixAt(i,_m);}
    cages.count=n;cages.instanceMatrix.needsUpdate=true;}
  // ---- × marks
  const xMat=new THREE.MeshBasicMaterial({map:crossTex(),transparent:true,depthWrite:false,toneMapped:false});
  const xGeo=new THREE.PlaneGeometry(1,1);xGeo.rotateX(-Math.PI/2);
  const xs=new THREE.InstancedMesh(xGeo,xMat,maxCells);xs.name='Field_cross';xs.frustumCulled=false;xs.count=0;xs.renderOrder=8;scene.add(xs);
  const xA=new Float32Array(maxCells),xAt=[];
  function writeXs(){let n=0;for(let i=0;i<maxCells;i++)if(xA[i]>0)n=i+1;
    for(let i=0;i<n;i++){const at=xAt[i],a=xA[i];if(!at||a<=0){_m.makeScale(0,0,0);xs.setMatrixAt(i,_m);continue;}
      const s=at.pitch*.3*(.6+.4*a);_p.set(at.x,at.y+.11,at.z);_s.set(s,1,s);_m.compose(_p,_q,_s);xs.setMatrixAt(i,_m);
      xs.setColorAt(i,_c.setScalar(a));}
    xs.count=n;xs.instanceMatrix.needsUpdate=true;if(xs.instanceColor)xs.instanceColor.needsUpdate=true;}
  for(let i=0;i<maxCells;i++)xs.setColorAt(i,_c.setScalar(1));
  xMat.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n#ifdef USE_INSTANCING_COLOR\n diffuseColor.a*=vColor.r;diffuseColor.rgb/=max(vColor.r,1e-3);\n#endif');};
  // ---- halo + sparkle (pooled per field)
  const hTex=haloTex(),sparkTex=comicSparkTexture(),halos=[],sparks=[];
  function haloOf(i){
    if(!halos[i]){
      const h=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:hTex,color:new THREE.Color('#ffae2b'),transparent:true,depthWrite:false,depthTest:false,blending:THREE.AdditiveBlending,toneMapped:false,opacity:0}));
      h.rotation.x=-Math.PI/2;h.renderOrder=9;h.visible=false;h.name='Field_halo';scene.add(h);halos[i]=h;
      const s=new THREE.Sprite(new THREE.SpriteMaterial({map:sparkTex,color:0xffffff,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
      s.visible=false;s.renderOrder=10;s.name='Field_spark';scene.add(s);sparks[i]=s;
    }
    return [halos[i],sparks[i]];
  }
  // ---- leaf puff: one points cloud
  const hits=new Map(),P={k:new Uint8Array(maxPuff),bo:new Uint8Array(maxPuff),p:new Float32Array(maxPuff*3),v:new Float32Array(maxPuff*3),age:new Float32Array(maxPuff),life:new Float32Array(maxPuff),next:0,live:0};
  const pg=new THREE.BufferGeometry();
  const pPos=new THREE.BufferAttribute(new Float32Array(maxPuff*3),3).setUsage(THREE.DynamicDrawUsage),pCol=new THREE.BufferAttribute(new Float32Array(maxPuff*4),4).setUsage(THREE.DynamicDrawUsage);
  const pSize=new THREE.BufferAttribute(new Float32Array(maxPuff),1).setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('position',pPos);pg.setAttribute('color',pCol);pg.setAttribute('size',pSize);pg.setDrawRange(0,0);
  const pMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,uniforms:{uMap:{value:softDot()},uScale:{value:600}},
    vertexShader:`attribute vec4 color;attribute float size;uniform float uScale;varying vec4 vC;
      void main(){vC=color;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*uScale/-mv.z;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform sampler2D uMap;varying vec4 vC;void main(){vec4 t=texture2D(uMap,gl_PointCoord);gl_FragColor=vec4(vC.rgb,vC.a*t.a);
      #include <colorspace_fragment>
    }`});
  const puffs=new THREE.Points(pg,pMat);puffs.frustumCulled=false;puffs.renderOrder=11;puffs.name='Field_puff';scene.add(puffs);
  const LEAF=[0x4fae38,0x86c94a,0x2f8a2c,0xd8efa0].map(h=>new THREE.Color(h)),DIRT=new THREE.Color(0x8d5a2b),DIRT2=new THREE.Color(0x5a3517);
  let rs=97531;const rnd=()=>(rs=(rs*16807)%2147483647)/2147483647;
  function puff({x,y,z,pitch},tint,count=14,allTint=false,k=1){
    const size=pitch*.55*k;
    for(let n=0;n<count;n++){
      const i=P.next;P.next=(P.next+1)%maxPuff;if(P.life[i]<=0)P.live++;
      const a=rnd()*Math.PI*2,r=rnd()*.3*size;
      P.p[i*3]=x+Math.cos(a)*r;P.p[i*3+1]=y+.08*size;P.p[i*3+2]=z+Math.sin(a)*r;
      const sp=(.5+rnd()*.9)*size;P.v[i*3]=Math.cos(a)*sp*.9;P.v[i*3+1]=(1.1+rnd()*1.3)*size;P.v[i*3+2]=Math.sin(a)*sp*.9;
      P.age[i]=0;P.life[i]=.45+rnd()*.35;P.k[i]=0;hits.delete(i);
      _c.copy(allTint&&tint?(n%3?tint:DIRT2):n<3&&tint?tint:LEAF[Math.floor(rnd()*LEAF.length)]);
      pCol.array[i*4]=_c.r;pCol.array[i*4+1]=_c.g;pCol.array[i*4+2]=_c.b;pCol.array[i*4+3]=.9;
      pSize.array[i]=(.05+rnd()*.07)*size;
    }
    pg.setDrawRange(0,maxPuff);
  }
  // a dirt clod thrown in a comic arc from (a) to (b) in T seconds; onHit when it lands (b = a neighbour's head)
  const CLOD_G=9;
  function fling(a,b,T,onHit,n=0,bounce=0,sz=0){
    const i=P.next;P.next=(P.next+1)%maxPuff;if(P.life[i]<=0)P.live++;P.bo[i]=bounce;
    P.p[i*3]=a.x;P.p[i*3+1]=a.y;P.p[i*3+2]=a.z;
    P.v[i*3]=(b.x-a.x)/T;P.v[i*3+1]=(b.y-a.y)/T+.5*CLOD_G*T;P.v[i*3+2]=(b.z-a.z)/T;
    P.age[i]=0;P.life[i]=T;P.k[i]=1;if(onHit)hits.set(i,onHit);else hits.delete(i);
    _c.copy(n%2?DIRT2:DIRT);pCol.array[i*4]=_c.r;pCol.array[i*4+1]=_c.g;pCol.array[i*4+2]=_c.b;pCol.array[i*4+3]=1;
    pSize.array[i]=a.pitch*(sz||(n?.11:.24));pg.setDrawRange(0,maxPuff);
  }
  // a dug-out clod: from the paws at the rim, high over the digger's shoulder, lands behind it and bounces once (pooled points)
  function scoop(at,k){const o=holeOf(at),p=at.pitch,dx=o.x-at.x,dz=o.z-at.z,dl=Math.hypot(dx,dz)||1,ux=dx/dl,uz=dz/dl;
    const sx=at.x+ux*.17*p,sz=at.z+uz*.17*p;
    for(let n=0;n<7;n++){const back=(.3+rnd()*.3)*p,side=(rnd()-.5)*.36*p;
      fling({x:sx+(rnd()-.5)*.05*p,y:at.y+.1*p,z:sz,pitch:p},{x:at.x-ux*back-uz*side,y:at.y+.01*p,z:at.z-uz*back+ux*side-.1*p,pitch:p},.42+rnd()*.12,null,n+k,1,n?.09+rnd()*.05:.19);}
    puff({x:sx,y:at.y,z:sz,pitch:p},DIRT,9,true,.7);}
  function update(dt){
    if(bumping){bumping=0;for(let i=0;i<maxCells;i++)if(bump[i]>0){bump[i]=Math.max(0,bump[i]-dt*2.6);bumping++;}writeCages();if(!P.live)return 1;}
    if(!P.live)return 0;
    for(let i=0;i<maxPuff;i++){
      if(P.life[i]<=0)continue;
      P.age[i]+=dt;const t=P.age[i]/P.life[i];
      if(t>=1&&P.k[i]&&P.bo[i]){P.bo[i]=0;const o=i*3;P.v[o]*=.4;P.v[o+2]*=.4;P.v[o+1]=Math.abs(P.v[o+1])*.3;P.age[i]=0;P.life[i]=2*P.v[o+1]/CLOD_G+.02;continue;}
      if(t>=1){P.life[i]=0;P.live--;pCol.array[i*4+3]=0;if(P.k[i]){const h=hits.get(i);hits.delete(i);P.k[i]=0;h?.();}continue;}
      const o=i*3;
      if(P.k[i]){P.v[o+1]-=CLOD_G*dt;P.p[o]+=P.v[o]*dt;P.p[o+1]+=P.v[o+1]*dt;P.p[o+2]+=P.v[o+2]*dt;continue;}
      P.v[o+1]-=2.7*dt;const dr=Math.exp(-dt*3.2);P.v[o]*=dr;P.v[o+2]*=dr;P.v[o+1]*=Math.exp(-dt*1.2);
      P.p[o]+=P.v[o]*dt;P.p[o+1]+=P.v[o+1]*dt;P.p[o+2]+=P.v[o+2]*dt;
      pCol.array[i*4+3]=.9*(1-t*t);
    }
    pPos.array.set(P.p);pPos.needsUpdate=true;pCol.needsUpdate=true;pSize.needsUpdate=true;
    if(!P.live)pg.setDrawRange(0,0);
    return P.live;
  }
  return {
    get alive(){return P.live||bumping;},update,tokens,cages,herd,
    animate(dt){return herd.update(dt);},onHerdReady(f){onHerd=f;},setBoard(N){boardN=N;herd.setBoard(N);},cheer(){herd.cheer();},
    setOccupant(i,value,at,hop=0,region=-1){occ.at[i]=at;occ.v[i]=value;occ.a[i]=1;occ.dy[i]=0;herd.set(i,value,at,{hop,region});tokens.setColorAt(i,_c.set(colorOf(value)));tokens.instanceColor.needsUpdate=true;if(i+1>tokens.count)tokens.count=i+1;writeToken(i);},
    // seated board: excluded = the animal stands up; found elsewhere = it runs into that burrow (field index j)
    stand(i,on,instant){herd.stand(i,on,instant);},
    runTo(i,at,delay=0,instant=false,style='',j=-1){const o=holeOf(at);runInto[i]=j;herd.runTo(i,o.x,o.z,delay,instant,style);},
    fling(a,b,T,onHit){fling(a,b,T,onHit,0);for(let n=1;n<3;n++)fling({...a,x:a.x+(rnd()-.5)*.1*a.pitch},{...b,x:b.x+(rnd()-.5)*.3*b.pitch,y:b.y-.25*b.pitch},T*(.9+rnd()*.2),null,n);},
    bump(j,k=1){if(j<0||!cageAt[j])return;bump[j]=Math.max(bump[j],k);bumping=1;},
    set onLand(f){userLand=f;},
    unrun(i){herd.unrun(i);},holeOf,
    occupant(i,a,dy=0){if(occ.a[i]===Math.max(0,a)&&occ.dy[i]===dy)return;occ.a[i]=Math.max(0,a);occ.dy[i]=dy;writeToken(i);herd.occupant(i,occ.a[i],dy);},
    marked(i,a,at,instant){
      cageA[i]=Math.max(0,a);cageAt[i]=at;writeCages();herd.marked(i,cageA[i],instant);
    },
    // dirt flying from the digger's paws (small) / the burst when it drops into the hole (big)
    scoop,
    dirt(at,big,kick){if(kick)puff(holeOf(at),DIRT,3,true,.35);else if(big)puff(holeOf(at),DIRT,16,true,1);else puff({x:at.x+.05*at.pitch,y:at.y+.06*at.pitch,z:at.z+.17*at.pitch,pitch:at.pitch},DIRT,5,true,.6);},
    excluded(i,a,at,instant){xA[i]=Math.max(0,a);xAt[i]=at;writeXs();if(!instant&&a>0&&a<.2&&!xAt[i].puffed){xAt[i].puffed=true;puff(at,tokens.instanceColor?_c.fromArray(tokens.instanceColor.array,i*3).clone():null);}if(a<=0&&xAt[i])xAt[i].puffed=false;},
    clear(){herd.clear();occ.at.length=0;occ.a.fill(0);tokens.count=0;cageA.fill(0);cages.count=0;xA.fill(0);xs.count=0;
      for(const h of halos)if(h)h.visible=false;for(const s of sparks)if(s)s.visible=false;P.life.fill(0);P.k.fill(0);hits.clear();bump.fill(0);bumping=0;P.live=0;pg.setDrawRange(0,0);},
    // compile helper: everything visible once at level load (links the programs)
    warm(on){
      cages.count=xs.count=on?1:0;
      if(on){_m.makeScale(1e-4,1e-4,1e-4);cages.setMatrixAt(0,_m);xs.setMatrixAt(0,_m);cages.instanceMatrix.needsUpdate=xs.instanceMatrix.needsUpdate=true;}
      pg.setDrawRange(0,on?1:0);
      // the herd (animals + contact shadows) arrives asynchronously: compile its programs too
      for(const H of herd.all()){const hm=H.mesh;
        if(hm&&on&&!hm.count){H.warmN=Math.max(1,occ.at.length);hm.count=H.shadow.count=1;_m.makeScale(1e-4,1e-4,1e-4);hm.setMatrixAt(0,_m);H.shadow.setMatrixAt(0,_m);hm.instanceMatrix.needsUpdate=true;}
        if(!on&&hm&&H.warmN!==undefined){let n=0;H.animals.forEach((A,i)=>{if(A&&A.at)n=i+1;});hm.count=H.shadow.count=n;delete H.warmN;}}
      if(!on){writeCages();writeXs();}
    },
    setPointScale(v){pMat.uniforms.uScale.value=v;},
  };
}
