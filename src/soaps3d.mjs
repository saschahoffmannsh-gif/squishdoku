// SquishDoku soap pieces (replace the cookies): a glossy soap bar with rounded edges and a pillow top,
// one Soap Shop sort per region colour (see soap-looks.mjs). Like in Soap Shop the bar is made of small
// cubes: the top shows the sort's pattern with very faint cube joints, and a popped soap falls apart into
// exactly those cubes (same colours), which tumble and slide down the tilted table and leave at the bottom
// of the screen. Everything heavy is shared and built once in idle time: one bar geometry, one texture and
// three materials (normal / lit / wrong) per sort, a cube colour table per sort, and one preallocated
// InstancedMesh pool for all loose cubes (one draw call, no allocation per pop).
import {THREE} from '../vendor/squish-attack/squish/squish-graphics.js?v=play-sharp-1';
import {GRID,SOAP_SORTS,sortOf,soapColorAt} from './soap-looks.mjs?v=so2';

// ---------- dimensions (soap units: the cell is 2 wide, like the cookies' radius 1) ----------
export const CUBES={nx:9,ny:2,nz:9};
const E=1.86/CUBES.nx;                       // cube edge
export const SOAP={w:CUBES.nx*E,h:CUBES.ny*E,d:CUBES.nz*E,radius:.13,bulge:.035};
export const SOAP_TOP=SOAP.h+SOAP.bulge;     // height of the pillow top (lift unit for the board)
const TEX=128;

// lifts saturation in the shader (the game's glass-table tone mapping washes colours out)
function saturate(m,k){m.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
  diffuseColor.rgb=max(mix(vec3(dot(diffuseColor.rgb,vec3(.299,.587,.114))),diffuseColor.rgb,${k.toFixed(2)}),0.);`);};m.customProgramCacheKey=()=>'sat'+k;}

// lit look: mix the sort's colours toward gold in the shader (a plain colour multiplier turned blue soaps green)
function tintGold(m,k){m.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
  diffuseColor.rgb=max(mix(vec3(dot(diffuseColor.rgb,vec3(.299,.587,.114))),diffuseColor.rgb,${k.toFixed(2)}),0.);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.80,.30)*(.55+.6*dot(diffuseColor.rgb,vec3(.299,.587,.114))),.62);`);};m.customProgramCacheKey=()=>'gold'+k;}
// rounded box: a subdivided box whose vertices are pushed into the rounded edge zone, projected onto the
// rounding radius (analytic normals), with a pillow bulge on top. Bottom at y = 0.
function roundedBox(w,h,d,r,seg,bulge=0){
  const S=seg*2+1,g=new THREE.BoxGeometry(1,1,1,S,S,S),p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv;
  const half=[w/2,h/2,d/2],inner=half.map(v=>v-r);
  // per axis: grid coordinate t (-.5..5) → mostly inside the rounded zone, the middle segment spans the flat part
  const map=(t,a)=>{const s=Math.sign(t),k=Math.round((.5-Math.abs(t))*S);/* 0 = edge … seg = inner end */
    if(k>seg)return s*0;return s*(inner[a]+r*Math.sin(Math.PI/2*(1-k/seg)));};
  const q=[0,0,0],v=[0,0,0];
  for(let i=0;i<p.count;i++){
    v[0]=map(p.getX(i),0);v[1]=map(p.getY(i),1);v[2]=map(p.getZ(i),2);
    let dl=0;for(let a=0;a<3;a++){q[a]=Math.max(-inner[a],Math.min(inner[a],v[a]));dl+=(v[a]-q[a])**2;}dl=Math.sqrt(dl);
    let nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
    if(dl>1e-6){nx=(v[0]-q[0])/dl;ny=(v[1]-q[1])/dl;nz=(v[2]-q[2])/dl;for(let a=0;a<3;a++)v[a]=q[a]+(v[a]-q[a])/dl*r;}
    let y=v[1]+h/2;
    if(bulge&&ny>0){const fx=v[0]/half[0],fz=v[2]/half[2],wx=1-fx*fx,wz=1-fz*fz;y+=bulge*wx*wz*ny;
      nx+=2*bulge*fx/half[0]*wz*ny;nz+=2*bulge*fz/half[2]*wx*ny;const l=Math.hypot(nx,ny,nz);nx/=l;ny/=l;nz/=l;}
    p.setXYZ(i,v[0],y,v[2]);n.setXYZ(i,nx,ny,nz);
    uv.setXY(i,v[0]/w+.5,1-(v[2]/d+.5));     // top projection: the pattern runs through the bar (cut soap)
  }
  g.computeBoundingBox();g.computeBoundingSphere();return g;
}

// loose cube: a plain 12-triangle box whose normals are bent toward the corners, so the edges catch the light
// like a soft bevel without the 108 triangles a real rounded box needs (hundreds of these are on screen at once)
function looseCube(){
  const g=new THREE.BoxGeometry(1,1,1),p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++){const x=p.getX(i)*2,y=p.getY(i)*2,z=p.getZ(i)*2,bx=n.getX(i)+x*.55,by=n.getY(i)+y*.55,bz=n.getZ(i)+z*.55,l=Math.hypot(bx,by,bz);n.setXYZ(i,bx/l,by/l,bz/l);}
  g.deleteAttribute('uv');g.computeBoundingBox();g.computeBoundingSphere();return g;
}

// ---------- per-sort kit (texture, materials, cube colours) ----------
const KIT={};let SHARED=null;
function shared(){
  if(SHARED)return SHARED;
  const bodyGeo=roundedBox(SOAP.w,SOAP.h,SOAP.d,SOAP.radius,2,SOAP.bulge);
  // loose cube: slightly rounded (glossy edges catch the light), unit size
  const cubeGeo=looseCube();
  return SHARED={bodyGeo,cubeGeo};
}
function paint(key){
  const c=document.createElement('canvas');c.width=c.height=TEX;const x=c.getContext('2d'),img=x.createImageData(TEX,TEX),d=img.data,o=[0,0,0];
  const cell=TEX/CUBES.nx;
  for(let py=0;py<TEX;py++)for(let px=0;px<TEX;px++){
    soapColorAt(key,(px+.5)/TEX*GRID,GRID-(py+.5)/TEX*GRID,4.5,o);
    // very fine cube joints (one hardly sees the grid, like Soap Shop's intact bar)
    const fx=(px+.5)%cell,fy=(py+.5)%cell,j=Math.min(fx,cell-fx,fy,cell-fy)<.9?.955:1;
    const k=(py*TEX+px)*4;d[k]=o[0]*255*j;d[k+1]=o[1]*255*j;d[k+2]=o[2]*255*j;d[k+3]=255;}
  x.putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;t.generateMipmaps=true;return t;
}
export function kit(v){
  const sort=sortOf(v);if(KIT[sort.key])return KIT[sort.key];
  const map=paint(sort.key);
  const mat=new THREE.MeshStandardMaterial({map,roughness:sort.rough,metalness:sort.metal,envMapIntensity:.9});saturate(mat,1.15);
  // lit: the game's golden glow (the soap turns warm gold whatever its colour, its pattern still shows)
  const lit=mat.clone();lit.emissive=new THREE.Color('#ffa21f');lit.emissiveIntensity=.34;tintGold(lit,1.15);
  const wrong=mat.clone();wrong.color=new THREE.Color('#ffb0b0');wrong.emissive=new THREE.Color('#ff2a2a');wrong.emissiveMap=map;wrong.emissiveIntensity=.35;saturate(wrong,1.15);
  // colour of every cube (linear RGB), sampled from the same look at the cube's centre
  const {nx,ny,nz}=CUBES,cols=new Float32Array(nx*ny*nz*3),o=[0,0,0],cc=new THREE.Color();
  for(let j=0;j<ny;j++)for(let k=0;k<nz;k++)for(let i=0;i<nx;i++){
    soapColorAt(sort.key,(i+.5)/nx*GRID,GRID-(k+.5)/nz*GRID,(j+.5)*3,o);cc.setRGB(o[0],o[1],o[2],THREE.SRGBColorSpace);
    const n=((j*nz+k)*nx+i)*3;cols[n]=cc.r;cols[n+1]=cc.g;cols[n+2]=cc.b;}
  return KIT[sort.key]={sort,map,mat,lit,wrong,cols};
}
// After start-up, build every sort's kit in idle time (one sort per idle slice); the first board waits for it.
const idle=f=>(globalThis.requestIdleCallback?requestIdleCallback(f,{timeout:1500}):setTimeout(f,30));
export const soapsReady=new Promise(res=>{const todo=Object.keys(SOAP_SORTS).map(Number);shared();
  const step=()=>{const v=todo.shift();if(v==null){res(true);return;}try{kit(v);}catch(e){console.warn('soap prep',e);}idle(step);};idle(step);});

// ---------- one soap instance ----------
// group (position/anim scale) > inner (press/wobble/tilt) > body
export function makeSoap(v){
  const K=kit(v),S=shared(),group=new THREE.Group(),inner=new THREE.Group();group.add(inner);
  const b=new THREE.Mesh(S.bodyGeo,K.mat);b.castShadow=true;b.receiveShadow=true;b.name='Soap_body';inner.add(b);
  return {group,inner,body:b,K,tone(mode){b.material=mode==='glow'?K.lit:mode==='wrong'?K.wrong:K.mat;}};
}
// a hidden set (one soap in each look) so every program/texture is linked at level load
export function warmSet(values){
  const g=new THREE.Group();g.position.set(0,-80,0);
  for(const v of values)for(const mode of ['normal','glow','wrong']){const s=makeSoap(v);s.tone(mode);g.add(s.group);}
  g.traverse(o=>{o.frustumCulled=false;});return g;
}

// ---------- the break: pooled instanced soap cubes ----------
// pop: the soap is replaced by its cubes (same place, same colours); they come loose in a quick wave from
// the far side (top of the screen) to the near side, hop off a little, tumble and slide down the tilted
// table plane (+z = toward the screen bottom) and are recycled once they leave the screen.
export const BREAK_T=.26;   // s for the release wave to cross a soap
export function createCubes(scene,camera,{max=4096,dust=20}={}){
  const S=shared();
  const mat=new THREE.MeshStandardMaterial({roughness:.34,metalness:0,envMapIntensity:.9});saturate(mat,1.15);
  const mesh=new THREE.InstancedMesh(S.cubeGeo,mat,max);mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.setColorAt(0,new THREE.Color(1,1,1));mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceMatrix.array.fill(0);mesh.count=0;mesh.frustumCulled=false;mesh.castShadow=false;mesh.receiveShadow=false;mesh.renderOrder=6;mesh.name='Soap_cubes';scene.add(mesh);
  const P={p:new Float32Array(max*3),v:new Float32Array(max*3),r:new Float32Array(max*2),w:new Float32Array(max*2),sc:new Float32Array(max),wait:new Float32Array(max),age:new Float32Array(max),alive:new Uint8Array(max),next:0,live:0};
  const C=mesh.instanceColor.array,M=mesh.instanceMatrix.array;
  let rs=24680;const rnd=()=>(rs=(rs*16807)%2147483647)/2147483647;
  const pt=new THREE.Vector3(),stat={spawned:0,pops:0};
  // matrix in place: R = Ry(yaw)·Rx(tumble) × uniform scale, + position (cube centre)
  function writeM(i){const o=i*3,j=i*16,a=P.r[i*2],b=P.r[i*2+1],cx=Math.cos(a),sx=Math.sin(a),cy=Math.cos(b),sy=Math.sin(b),s=P.sc[i];
    M[j]=cy*s;M[j+1]=0;M[j+2]=-sy*s;M[j+3]=0;M[j+4]=sy*sx*s;M[j+5]=cx*s;M[j+6]=cy*sx*s;M[j+7]=0;
    M[j+8]=sy*cx*s;M[j+9]=-sx*s;M[j+10]=cy*cx*s;M[j+11]=0;M[j+12]=P.p[o];M[j+13]=P.p[o+1];M[j+14]=P.p[o+2];M[j+15]=1;}
  function spawn(x,y,z,s,r,g,b,yaw,wait,vx,vy,vz){
    const i=P.next;P.next=(i+1)%max;if(!P.alive[i]){P.alive[i]=1;P.live++;}
    const o=i*3;P.p[o]=x;P.p[o+1]=y;P.p[o+2]=z;P.v[o]=vx;P.v[o+1]=vy;P.v[o+2]=vz;
    P.r[i*2]=0;P.r[i*2+1]=yaw;P.w[i*2]=(rnd()-.3)*16;P.w[i*2+1]=(rnd()-.5)*9;P.sc[i]=s;P.wait[i]=wait;P.age[i]=0;
    C[o]=r;C[o+1]=g;C[o+2]=b;writeM(i);if(i+1>mesh.count)mesh.count=i+1;stat.spawned++;
  }
  const VP=new THREE.Matrix4(),plate={y:.32};
  // intact soaps on the table (world top height per cell, -1 = empty): sliding cubes ride over them
  const grid={N:0,pitch:1,half:.45,tops:new Float32Array(81).fill(-1)};
  return {
    mesh,stat,
    get alive(){return P.live;},
    // sp: the soap (its group gives position, yaw and size)
    emit(sp,{amount=1}={}){
      const g=sp.group;g.updateMatrixWorld(true);const size=g.scale.x,e=g.matrixWorld.elements,yaw=g.rotation.y,K=sp.K,cols=K.cols;
      const {nx,ny,nz}=CUBES,cx=g.position.x,edge=E*size*.97,pow=Math.max(.6,Math.min(1.4,amount));
      for(let j=0;j<ny;j++)for(let k=0;k<nz;k++)for(let i=0;i<nx;i++){
        const lx=(i-(nx-1)/2)*E,ly=(j+.5)*E,lz=(k-(nz-1)/2)*E;
        pt.set(lx,ly,lz).applyMatrix4(g.matrixWorld);
        // the wave runs far → near; the top layer lets go a moment before the bottom one
        const wait=(k/(nz-1))*BREAK_T*.85+(1-j)*.03+rnd()*.05;
        const out=(pt.x-cx)/size;      // -1..1 across the soap: spread sideways a little
        const n=((j*nz+k)*nx+i)*3;
        spawn(pt.x,pt.y,pt.z,edge,cols[n],cols[n+1],cols[n+2],yaw+(rnd()-.5)*.3,wait,
          (out*1.1+(rnd()-.5)*1.4)*size*pow,(1.1+rnd()*1.9+j*.6)*size*pow,(.4+rnd()*1.4+k/(nz-1)*.6)*size*pow);
      }
      // a little soap dust: tiny light cubes that pop off with the break
      for(let d=0;d<dust;d++){const i=(rnd()*nx)|0,k=(rnd()*nz)|0,n=((nz+k)*nx+i)*3;
        pt.set((i-(nx-1)/2)*E,SOAP.h,(k-(nz-1)/2)*E).applyMatrix4(g.matrixWorld);
        spawn(pt.x,pt.y,pt.z,edge*(.3+rnd()*.25),cols[n]*.6+.4,cols[n+1]*.6+.4,cols[n+2]*.6+.4,rnd()*6,(k/(nz-1))*BREAK_T*.85+rnd()*.05,
          (rnd()-.5)*3*size,(2+rnd()*2.4)*size,(.6+rnd()*1.6)*size);}
      mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;stat.pops++;
    },
    setPlate(o){Object.assign(plate,o);},
    setGrid(N,pitch,half){grid.N=N;grid.pitch=pitch;grid.half=half;if(grid.tops.length<N*N)grid.tops=new Float32Array(N*N);grid.tops.fill(-1);},
    setTop(r,c,y){if(r>=0&&c>=0&&r<grid.N&&c<grid.N)grid.tops[r*grid.N+c]=y;},
    update(dt){
      if(!P.live)return 0;
      VP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);const m=VP.elements;
      const PY=plate.y,G=30,A=30,fr=Math.exp(-dt*.6),air=Math.exp(-dt*.4),J=4;
      const GN=grid.N,gp=grid.pitch,go=(GN-1)/2,gh=grid.half;
      let top=0;
      for(let i=0;i<mesh.count;i++){
        if(!P.alive[i])continue;
        if(P.wait[i]>0){P.wait[i]-=dt;top=i+1;continue;}       // still part of the soap
        const o=i*3,p=P.p,v=P.v;P.age[i]+=dt;
        const s=P.sc[i],a=P.r[i*2],hh=s*.5*(Math.abs(Math.cos(a))+Math.abs(Math.sin(a)));let floor=PY+hh;
        if(GN){const fc=p[o]/gp+go,fr2=p[o+2]/gp+go,c=Math.round(fc),r=Math.round(fr2);
          if(c>=0&&r>=0&&c<GN&&r<GN&&Math.abs(fc-c)<gh&&Math.abs(fr2-r)<gh){const t=grid.tops[r*GN+c];if(t>0)floor=t+hh;}}
        // pushed against an intact soap from the side: climb onto it quickly (no cube inside a soap)
        if(p[o+1]<floor-.01){p[o+1]+=(floor-p[o+1])*Math.min(1,dt*30);if(v[o+1]<0)v[o+1]=0;}
        let ground=0;
        if(p[o+1]<=floor+.002&&v[o+1]<=0){p[o+1]=floor;if(v[o+1]<-1.5){v[o+1]*=-.22;}else{v[o+1]=0;ground=1;}}
        else v[o+1]-=G*dt;
        if(ground){v[o]=v[o]*fr+(rnd()-.5)*J*dt;v[o+2]=v[o+2]*fr+A*dt;
          // tumbling over its edges as it slides downhill, yaw settles a little
          P.w[i*2]=v[o+2]/Math.max(.01,s)*.55;P.w[i*2+1]*=Math.exp(-dt*3);}
        else{v[o]*=air;v[o+2]*=air;}
        p[o]+=v[o]*dt;p[o+1]+=v[o+1]*dt;p[o+2]+=v[o+2]*dt;
        P.r[i*2]+=P.w[i*2]*dt;P.r[i*2+1]+=P.w[i*2+1]*dt;
        // off screen (below / beside) or old → recycle; ndc = clip.xy / clip.w
        const x=p[o],y=p[o+1],z=p[o+2],w=m[3]*x+m[7]*y+m[11]*z+m[15],ny=(m[1]*x+m[5]*y+m[9]*z+m[13])/w,nx=(m[0]*x+m[4]*y+m[8]*z+m[12])/w;
        if(P.age[i]>4||ny<-1.15||nx<-1.3||nx>1.3){P.alive[i]=0;P.live--;M.fill(0,i*16,i*16+16);continue;}
        writeM(i);top=i+1;
      }
      mesh.count=top;mesh.instanceMatrix.needsUpdate=true;
      return P.live;
    },
    clear(){P.alive.fill(0);P.live=0;mesh.count=0;},
  };
}
