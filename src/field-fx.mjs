// SquishDoku field effects: what appears ON a meadow field. These are the drop-in points for the coming
// graphics (Sascha): an excluded field (tap / swipe) will release animals, a marked field (hold) gets the cage.
// Until then: placeholders that stay out of the way.
//   marked(cell, on, instant)  hold → a neutral cream token on the field (stand-in for the cage), a warm halo
//                              and a sparkle; the field itself turns golden in the meadow shader
//   excluded(cell, instant)    tap / swipe → a light dust-and-leaf puff (the field darkens in the meadow shader)
//   restored(cell)             undo / tap again → puff gone, nothing to remove yet
// All pieces are pooled (one instanced token mesh, one points cloud for the puffs): no per-field draw calls.
import {THREE} from '../vendor/squish-attack/squish/squish-graphics.js?v=play-sharp-1';
import {comicSparkTexture} from '../vendor/squish-attack/game/comic-style.mjs?v=launch-26';

// dust/leaf colours per surface (meadow3d SURFACES order)
const PUFF=[[0x3f8a3a,0x8bc45a],[0x9ccf57,0xd8ef8f],[0xc89252,0xf0cf98],[0xf2dfb0,0xfff6dc],[0xffcf3a,0x7fbf52],[0xe8403a,0x7fbf52],[0x9a68e0,0x7fbf52],[0xa7b0bf,0xe0dcd2]].map(p=>p.map(h=>new THREE.Color(h)));

const softDot=(()=>{let t=null;return()=>{if(t)return t;const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d');
  const g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.55,'rgba(255,255,255,.75)');g.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle=g;x.fillRect(0,0,64,64);t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;};})();
const haloTexture=(()=>{let t=null;return()=>{if(t)return t;const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');const g=x.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.46,'rgba(255,255,255,.04)');g.addColorStop(.6,'rgba(255,255,255,1)');g.addColorStop(.74,'rgba(255,255,255,.42)');g.addColorStop(1,'rgba(255,255,255,0)');
  x.fillStyle=g;x.fillRect(0,0,128,128);t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;};})();

export function createFieldFx(scene,{maxCells=81,maxPuff=240}={}){
  // --- cage placeholder: a soft cream token (lathe: rounded peg with a little knob)
  const prof=[[0,0],[.95,0],[1,.06],[1,.34],[.92,.44],[.62,.52],[.5,.6],[.5,.78],[.38,.9],[.2,.96],[0,.97]].map(([x,y])=>new THREE.Vector2(x,y));
  const tokGeo=new THREE.LatheGeometry(prof,22);
  const tokMat=new THREE.MeshStandardMaterial({color:'#fff1d2',roughness:.42,metalness:0,emissive:new THREE.Color('#5a3a10'),emissiveIntensity:.25});
  const tokens=new THREE.InstancedMesh(tokGeo,tokMat,maxCells);tokens.count=0;tokens.frustumCulled=false;tokens.castShadow=false;tokens.name='Cage_placeholder';tokens.renderOrder=6;
  scene.add(tokens);
  const tokScale=new Float32Array(maxCells),tokPos=new Float32Array(maxCells*3);
  const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_s=new THREE.Vector3(),_p=new THREE.Vector3();
  function writeTokens(){
    let n=0;for(let i=0;i<maxCells;i++)if(tokScale[i]>0)n=i+1;
    for(let i=0;i<n;i++){const s=tokScale[i];_p.set(tokPos[i*3],tokPos[i*3+1],tokPos[i*3+2]);_s.set(s,s*(s>0?1:0),s);_m.compose(_p,_q,_s);tokens.setMatrixAt(i,_m);}
    tokens.count=n;tokens.instanceMatrix.needsUpdate=true;
  }
  // --- halo + sparkle (one each per marked field, pooled per cell)
  const sparkTex=comicSparkTexture();
  const halos=[],sparks=[];
  function haloOf(i){
    if(!halos[i]){
      const h=new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:haloTexture(),color:new THREE.Color('#ffae2b'),transparent:true,depthWrite:false,depthTest:false,blending:THREE.AdditiveBlending,toneMapped:false,opacity:0}));
      h.rotation.x=-Math.PI/2;h.renderOrder=8;h.visible=false;h.name='Field_halo';scene.add(h);halos[i]=h;
      const s=new THREE.Sprite(new THREE.SpriteMaterial({map:sparkTex,color:0xffffff,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));
      s.visible=false;s.renderOrder=9;s.name='Field_spark';scene.add(s);sparks[i]=s;
    }
    return [halos[i],sparks[i]];
  }
  // --- puffs: one points cloud
  const P={p:new Float32Array(maxPuff*3),v:new Float32Array(maxPuff*3),age:new Float32Array(maxPuff),life:new Float32Array(maxPuff),next:0,live:0};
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
  const puffs=new THREE.Points(pg,pMat);puffs.frustumCulled=false;puffs.renderOrder=7;puffs.name='Field_puff';scene.add(puffs);
  let rs=97531;const rnd=()=>(rs=(rs*16807)%2147483647)/2147483647;
  const tmpC=new THREE.Color();
  function puff(x,y,z,size,kind,count=14){
    const cols=PUFF[kind]||PUFF[0];
    for(let n=0;n<count;n++){
      const i=P.next;P.next=(P.next+1)%maxPuff;if(P.life[i]<=0)P.live++;
      const a=rnd()*Math.PI*2,r=rnd()*.32*size;
      P.p[i*3]=x+Math.cos(a)*r;P.p[i*3+1]=y+.02*size;P.p[i*3+2]=z+Math.sin(a)*r;
      const sp=(.5+rnd()*.9)*size;P.v[i*3]=Math.cos(a)*sp*.9;P.v[i*3+1]=(1.1+rnd()*1.3)*size;P.v[i*3+2]=Math.sin(a)*sp*.9;
      P.age[i]=0;P.life[i]=.45+rnd()*.35;
      tmpC.copy(cols[rnd()<.6?0:1]).offsetHSL(0,0,(rnd()-.5)*.08);
      pCol.array[i*4]=tmpC.r;pCol.array[i*4+1]=tmpC.g;pCol.array[i*4+2]=tmpC.b;pCol.array[i*4+3]=.9;
      pSize.array[i]=(.05+rnd()*.07)*size;
    }
    pg.setDrawRange(0,maxPuff);
  }
  function update(dt){
    if(!P.live)return 0;
    const g=4.5;
    for(let i=0;i<maxPuff;i++){
      if(P.life[i]<=0)continue;
      P.age[i]+=dt;const t=P.age[i]/P.life[i];
      if(t>=1){P.life[i]=0;P.live--;pCol.array[i*4+3]=0;continue;}
      const o=i*3;P.v[o+1]-=g*dt*.6;const dr=Math.exp(-dt*3.2);P.v[o]*=dr;P.v[o+2]*=dr;P.v[o+1]*=Math.exp(-dt*1.2);
      P.p[o]+=P.v[o]*dt;P.p[o+1]+=P.v[o+1]*dt;P.p[o+2]+=P.v[o+2]*dt;
      pCol.array[i*4+3]=.9*(1-t*t);
    }
    pPos.array.set(P.p);pPos.needsUpdate=true;pCol.needsUpdate=true;pSize.needsUpdate=true;
    if(!P.live)pg.setDrawRange(0,0);
    return P.live;
  }
  return {
    get alive(){return P.live;},update,puff,
    // a: 0..1 appearance (animated by the board); at (x, y, z) world, pitch = cell size
    marked(i,a,{x,y,z,pitch}){
      tokScale[i]=a>0?pitch*.2*a:0;tokPos[i*3]=x+pitch*.0;tokPos[i*3+1]=y;tokPos[i*3+2]=z+pitch*.02;writeTokens();
      const [h,s]=haloOf(i);h.visible=s.visible=a>0;
      h.position.set(x,y+pitch*.02,z);h.scale.setScalar(pitch*1.5);h.material.opacity=.85*Math.min(1,a);
      s.position.set(x-pitch*.24,y+pitch*.32,z-pitch*.2);s.scale.setScalar(pitch*.5*Math.min(1.2,a));s.material.rotation=a*2;
    },
    excluded(i,kind,{x,y,z,pitch},instant){if(!instant)puff(x,y,z,pitch,kind);},
    restored(){},
    clear(){tokScale.fill(0);writeTokens();for(const h of halos)if(h)h.visible=false;for(const s of sparks)if(s)s.visible=false;P.life.fill(0);P.live=0;pg.setDrawRange(0,0);},
    // compile helper: everything visible once at level load (links the programs)
    warm(on){tokens.count=on?1:0;if(on){_m.makeScale(.0001,.0001,.0001);tokens.setMatrixAt(0,_m);tokens.instanceMatrix.needsUpdate=true;}const [h,s]=haloOf(0);h.visible=s.visible=on;pg.setDrawRange(0,on?1:0);if(!on)writeTokens();},
    setPointScale(v){pMat.uniforms.uScale.value=v;},
  };
}
