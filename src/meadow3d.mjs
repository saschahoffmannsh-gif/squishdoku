// SquishDoku meadow: one seamless lawn on the glass table, real 3D. No grid lines and no region info in the
// ground: every field looks the same; who stands on a field (tokens now, animals later) says which region it is.
//   ground  one gently rolling soil-green surface (vertex colours, darker = fake AO under the blades)
//   grass   one InstancedMesh of curved, tapered 5-triangle blades with rounded tips, clumped into tufts,
//           root-to-tip gradient (dark roots, sunlit tips = soft sheen), colour drifting across the lawn
//   flowers one InstancedMesh of small daisies/buttercups (stem, leaves, petal ring, domed centre)
// All lit by the table's real lights (warm directional key, cool hemisphere fill) through Lambert materials.
// Per-field state (dip, excluded, marked, wrong) lives in a tiny float texture: the blades and flowers of an
// excluded field flatten and darken, a marked field turns golden, all in the vertex/fragment shader, so a state
// change uploads 4 floats and never rebuilds geometry. The lawn itself is built once per page and only its
// field mapping changes with the board size.
import {THREE} from '../vendor/squish-attack/squish/squish-graphics.js?v=play-sharp-1';

const MAXC=81;
export const EXTENT=5.3;
const STRIPE=.86;                 // mowing stripe width (world)           // half size of the lawn (world): fills the board and runs under the frame
// lawn relief: soft, slow rolls (world units)
export function groundY(x,z){
  return .012*Math.sin(x*.85+.6)*Math.cos(z*.7-.3)+.008*Math.sin(x*1.9-z*1.4+1.1);
}
let rs=13579;const rnd=()=>(rs=(rs*16807)%2147483647)/2147483647;
function vnoise(x,z){const s=Math.sin(x*1.3+z*.7)*.5+Math.sin(x*.45-z*1.1+2.)*.35+Math.sin(x*2.3+z*2.9)*.15;return .5+.5*s;}

// ---- one blade: 7 vertices, 5 triangles, height 1, base width 1, curving toward +z
function bladeGeo(){
  const T=[[0,1],[.45,.78],[.78,.5],[1,0]];
  const pos=[],col=[],nor=[];
  const bend=.26,shade=[.72,.9,1.05,1.18];
  for(let k=0;k<3;k++){const [t,w]=T[k],z=bend*t*t,y=t*(1-.12*t);
    for(const s of [-1,1]){pos.push(s*.5*w,y,z);nor.push(s*.06,1,.18);const c=shade[k];col.push(c,c,c);}}
  const [t]=T[3];pos.push(0,t*(1-.12*t)-.02,bend*t*t);nor.push(0,1,.18);col.push(shade[3],shade[3],shade[3]);
  // the tip triangle is short and wide (blunt, reads as a rounded tip at blade size)
  const idx=[0,1,2,2,1,3,2,3,4,4,3,5,4,5,6];
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setIndex(idx);g.normalizeNormals?.();
  const n=g.attributes.normal;for(let i=0;i<n.count;i++){const v=new THREE.Vector3().fromBufferAttribute(n,i).normalize();n.setXYZ(i,v.x,v.y,v.z);}
  return g;
}
// ---- one flower: stem + 2 leaves (green), 5 petals (tinted per instance), domed centre (yellow). Height 1.
function flowerGeo(){
  const pos=[],nor=[],col=[],tint=[],idx=[];
  const add=(p,n,c,t)=>{pos.push(...p);nor.push(...n);col.push(...c);tint.push(t);return pos.length/3-1;};
  const G=[.32,.62,.22],GL=[.42,.74,.28];
  // stem: two crossed thin quads
  for(const [ax,az] of [[1,0],[0,1]]){const w=.035;
    const a=add([-w*ax,0,-w*az],[az,.3,ax],G,0),b=add([w*ax,0,w*az],[az,.3,ax],G,0),c=add([-w*ax*.7,.96,-w*az*.7],[az,.3,ax],G,0),d=add([w*ax*.7,.96,w*az*.7],[az,.3,ax],G,0);
    idx.push(a,b,c,c,b,d);}
  // leaves: two diamonds near the base
  for(const s of [-1,1]){const y=.22+(s>0?.1:0);
    const a=add([0,y,0],[0,1,0],GL,0),b=add([s*.22,y+.12,.06],[0,1,0],GL,0),c=add([s*.42,y+.18,0],[0,1,0],GL,0),d=add([s*.2,y+.04,-.06],[0,1,0],GL,0);
    idx.push(a,b,c,a,c,d);}
  // petals: rounded fans tilted up (a shallow cup)
  const P=5,R=.36,top=1;
  for(let i=0;i<P;i++){const a=i/P*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
    const c0=add([ca*.05,top,sa*.05],[0,1,0],[1,1,1],1);
    const pts=[];for(let j=0;j<=4;j++){const b=a+(j/4-.5)*1.1,r=R*(.72+.28*Math.sin(j/4*Math.PI));
      pts.push(add([Math.cos(b)*r,top+.1*r/R,Math.sin(b)*r],[Math.cos(b)*-.2,1,Math.sin(b)*-.2],[1,1,1],1));}
    for(let j=0;j<4;j++)idx.push(c0,pts[j+1],pts[j]);}
  // domed centre
  const Y=[1,.78,.22],cr=.13,ring=[];
  const tip=add([0,top+.08,0],[0,1,0],Y,0);
  for(let j=0;j<7;j++){const b=j/7*Math.PI*2;ring.push(add([Math.cos(b)*cr,top+.025,Math.sin(b)*cr],[Math.cos(b)*.6,.8,Math.sin(b)*.6],Y.map(v=>v*.85),0));}
  for(let j=0;j<7;j++)idx.push(tip,ring[(j+1)%7],ring[j]);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setAttribute('aTint',new THREE.Float32BufferAttribute(tint,1));g.setIndex(idx);
  const n=g.attributes.normal;for(let i=0;i<n.count;i++){const v=new THREE.Vector3().fromBufferAttribute(n,i).normalize();n.setXYZ(i,v.x,v.y,v.z);}
  return g;
}

// field state in the shaders: flatten + darken (excluded), gold (marked), red (wrong), dip (lift)
function patch(mat,{stateTex,uniforms,tinted=false,flat=.55}){
  mat.onBeforeCompile=sh=>{
    sh.uniforms.uState={value:stateTex};sh.uniforms.uPitch=uniforms.uPitch;
    sh.vertexShader=sh.vertexShader.replace('#include <common>',`#include <common>
      uniform sampler2D uState;uniform float uPitch;attribute vec3 aInst;varying vec4 vSt;${tinted?'attribute float aTint;':''}`)
      .replace('#include <color_vertex>',tinted?`vColor=vec3(1.);
        #ifdef USE_COLOR
          vColor=color;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vColor*=mix(vec3(1.),instanceColor,aTint);
        #endif`:'#include <color_vertex>')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 st=vec4(0.);float ins=0.;
        if(aInst.x>-.5){st=texelFetch(uState,ivec2(int(aInst.x+.5),0),0);ins=pow(max(sin(3.14159*aInst.y)*sin(3.14159*aInst.z),0.),.45);}
        float sy=length(vec3(instanceMatrix[1].xyz));
        float fl=st.y*ins;
        transformed.y*=1.-${flat.toFixed(2)}*fl;
        transformed.z+=fl*.55*position.y;
        transformed.y+=st.x*uPitch*ins/max(sy,1e-4);
        vSt=vec4(st.x,fl,st.z*ins,st.w*ins);`);
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vSt;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        float lum=dot(diffuseColor.rgb,vec3(.3,.59,.11));
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(lum),diffuseColor.rgb,.75)*vec3(.62,.62,.66),vSt.y);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.25,1.08,.62)+vec3(.10,.07,0.),.55*vSt.z);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.22,.16),.5*vSt.w);`)
      .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
        normal=normalize(vNormal); // thin cards: both faces lit like the front (no black backsides)`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance+=vec3(1.,.68,.22)*.22*vSt.z;`);
  };
  mat.customProgramCacheKey=()=>'lawn'+(tinted?'t':'')+flat;
}

export function createMeadow(scene,{quality=1}={}){
  const state=new Float32Array(MAXC*4);
  const stateTex=new THREE.DataTexture(state,MAXC,1,THREE.RGBAFormat,THREE.FloatType);
  stateTex.minFilter=stateTex.magFilter=THREE.NearestFilter;stateTex.needsUpdate=true;
  const uniforms={uPitch:{value:1}};
  const group=new THREE.Group();group.name='Meadow';scene.add(group);
  let base=0;

  // ---- ground: a soft garden cushion (rounded square, bevelled grass edge, warm soil sides), one draw call
  const E=EXTENT,R=1.05,TH=.55,BV=.16;
  const shape=new THREE.Shape();
  shape.moveTo(-E+R,-E);shape.lineTo(E-R,-E);shape.quadraticCurveTo(E,-E,E,-E+R);shape.lineTo(E,E-R);shape.quadraticCurveTo(E,E,E-R,E);
  shape.lineTo(-E+R,E);shape.quadraticCurveTo(-E,E,-E,E-R);shape.lineTo(-E,-E+R);shape.quadraticCurveTo(-E,-E,-E+R,-E);
  const gg=new THREE.ExtrudeGeometry(shape,{depth:TH,bevelEnabled:true,bevelThickness:BV,bevelSize:BV,bevelSegments:4,curveSegments:10});
  gg.rotateX(-Math.PI/2);gg.translate(0,-TH-BV-.005,0); // top cap (with its bevel) ends just under the blade roots
  {const p=gg.attributes.position,c=[];
    const top=new THREE.Color('#3f9a26'),lip=new THREE.Color('#3f9a26'),soil=new THREE.Color('#2f8420'),soilD=new THREE.Color('#1f6618'),col=new THREE.Color();
    for(let i=0;i<p.count;i++){const y=p.getY(i),x=p.getX(i),z=p.getZ(i);
      if(y>-.03){const n=vnoise(x*.8,z*.8);col.copy(top).offsetHSL(0,0,(n-.5)*.05-z/E*.035+x/E*.015);}
      else if(y>-.2)col.copy(lip);
      else{const t=Math.min(1,(-.2-y)/(TH+2*BV-.2));col.copy(soil).lerp(soilD,t);}
      c.push(col.r,col.g,col.b);}
    gg.setAttribute('color',new THREE.Float32BufferAttribute(c,3));gg.computeVertexNormals();
    gg.setAttribute('aInst',new THREE.Float32BufferAttribute(new Float32Array(p.count*3).fill(-1),3));}
  const groundMat=new THREE.MeshLambertMaterial({vertexColors:true});
  const uN={value:5};
  groundMat.onBeforeCompile=sh=>{
    sh.uniforms.uState={value:stateTex};sh.uniforms.uPitch=uniforms.uPitch;sh.uniforms.uN=uN;
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vLP;').replace('#include <begin_vertex>','#include <begin_vertex>\nvLP=position;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
      uniform sampler2D uState;uniform float uPitch,uN;varying vec3 vLP;
      float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
      float rbox(vec2 p,float e,float r){vec2 q=abs(p)-vec2(e-r);return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}`)
    .replace('#include <color_fragment>',`#include <color_fragment>
      if(vLP.y>-.035){
        vec2 p=vLP.xz;
        // soft mowing stripes (lengthwise, like the reference) + slow light/dark drift
        float s=sin(p.x*${(Math.PI/STRIPE).toFixed(4)});float band=smoothstep(-.35,.35,s);
        vec3 lite=vec3(.17,.50,.035),dark=vec3(.105,.37,.025);
        vec3 c=mix(dark,lite,band);
        float g=vn(p*28.)*.6+vn(p*67.)*.4;           // velvet grain
        float d=vn(p*1.3);                             // big soft patches
        c*=.96+.07*g;c*=.96+.08*d;
        c*=1.+.05*(-p.y/${E.toFixed(2)})+.02*(p.x/${E.toFixed(2)}); // warm sunlit back
        float rim=rbox(p,${E.toFixed(2)},${R.toFixed(2)});
        c*=mix(1.,.82,smoothstep(-.55,0.,rim));        // soft shade towards the rounded edge
        // field state under this spot: excluded = flattened, darker; marked = golden
        float half_=uN*uPitch*.5;vec2 uv=(p+half_)/uPitch;vec2 ce=floor(uv);
        if(ce.x>=0.&&ce.y>=0.&&ce.x<uN&&ce.y<uN){
          vec4 st=texelFetch(uState,ivec2(int(ce.y*uN+ce.x+.5),0),0);vec2 f=fract(uv);
          float ins=pow(max(sin(3.14159*f.x)*sin(3.14159*f.y),0.),.45);
          float lum=dot(c,vec3(.3,.59,.11));
          c=mix(c,mix(vec3(lum),c,.75)*vec3(.70,.72,.74),st.y*ins*.85);
          c=mix(c,c*vec3(1.22,1.08,.62)+vec3(.08,.06,0.),.5*st.z*ins);
          c=mix(c,vec3(.92,.25,.18),.45*st.w*ins);
        }
        diffuseColor.rgb=c;
      }`);
  };
  groundMat.customProgramCacheKey=()=>'lawn-ground';
  const ground=new THREE.Mesh(gg,groundMat);ground.receiveShadow=true;ground.castShadow=false;ground.name='Lawn_ground';ground.renderOrder=1;group.add(ground);
  // inside the rounded cushion (with a margin), for blade and flower placement
  const inside=(x,z,m=.08)=>{const ax=Math.abs(x),az=Math.abs(z),e=E+BV*.6-m;if(ax>e||az>e)return false;
    const cx=ax-(e-R),cz=az-(e-R);return cx<=0||cz<=0||cx*cx+cz*cz<=R*R;};

  // ---- velvet fuzz: short, dense, rounded blades coloured by the mowing stripe they stand in (no spiky tufts);
  // a little longer along the rim, so the edge reads soft and grassy like the reference
  const BLADES=Math.round(16000*quality);
  const bladeMat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  patch(bladeMat,{stateTex,uniforms});
  const blades=new THREE.InstancedMesh(bladeGeo(),bladeMat,BLADES);blades.name='Lawn_grass';blades.frustumCulled=false;blades.receiveShadow=true;blades.renderOrder=2;
  const bladeXZ=new Float32Array(BLADES*2);
  {
    const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),sc=new THREE.Vector3(),p=new THREE.Vector3(),col=new THREE.Color();
    const LITE=new THREE.Color('#56bd22'),DARK=new THREE.Color('#41a018');
    const rimD=(x,z)=>{const qx=Math.abs(x)-(E-R),qz=Math.abs(z)-(E-R);return Math.hypot(Math.max(qx,0),Math.max(qz,0))+Math.min(Math.max(qx,qz),0)-R;};
    let i=0;
    while(i<BLADES){
      const x=(rnd()*2-1)*EXTENT,z=(rnd()*2-1)*EXTENT;if(!inside(x,z,.02))continue;
      const rim=rimD(x,z),edge=Math.max(0,Math.min(1,(rim+.45)/.45)); // 0 inside .. 1 at the rim
      const band=Math.max(0,Math.min(1,(Math.sin(x*Math.PI/STRIPE)+.35)/.7));
      col.copy(DARK).lerp(LITE,band).offsetHSL((rnd()-.5)*.015,(rnd()-.5)*.04,(rnd()-.5)*.03);
      const yaw=rnd()*Math.PI*2,lean=.15+rnd()*.25;
      e.set(lean*.5,yaw,0,'YXZ');q.setFromEuler(e);
      const h=(.05+rnd()*.03)*(1+edge*1.3),w=.06+rnd()*.03;
      p.set(x,groundY(x,z)-.006,z);sc.set(w,h,h*.6);m.compose(p,q,sc);blades.setMatrixAt(i,m);
      blades.setColorAt(i,col);bladeXZ[i*2]=x;bladeXZ[i*2+1]=z;i++;
    }
  }
  const bladeInst=new THREE.InstancedBufferAttribute(new Float32Array(BLADES*3).fill(-1),3);blades.geometry.setAttribute('aInst',bladeInst);
  group.add(blades);

  // ---- flowers: a light scatter of small daisies and buttercups (soft colours, never the token colours)
  const FLOWERS=Math.round(70*Math.max(.5,quality));
  const flowerMat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
  patch(flowerMat,{stateTex,uniforms,tinted:true,flat:.7});
  const flowers=new THREE.InstancedMesh(flowerGeo(),flowerMat,FLOWERS);flowers.name='Lawn_flowers';flowers.frustumCulled=false;flowers.receiveShadow=true;flowers.renderOrder=3;
  const flowerXZ=new Float32Array(FLOWERS*2);
  {
    const m=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),sc=new THREE.Vector3(),p=new THREE.Vector3();
    const tints=['#ffffff','#fff8e6','#ffd84a','#ffe07a','#ffd6e8'].map(c=>new THREE.Color(c));
    for(let i=0;i<FLOWERS;i++){
      // in little groups, like real lawn flowers
      const g=i%3===0?null:i-1;let gx,gz;if(g===null){const t=rnd()*4,u=rnd()*2-1,side=Math.floor(t),o=EXTENT-.12-rnd()*.25;gx=side<2?(side?o:-o):u*EXTENT;gz=side<2?u*EXTENT:(side===2?o:-o);}else{gx=flowerXZ[g*2]+(rnd()-.5)*.3;gz=flowerXZ[g*2+1]+(rnd()-.5)*.3;}
      let x=Math.max(-EXTENT,Math.min(EXTENT,gx)),z=Math.max(-EXTENT,Math.min(EXTENT,gz));if(!inside(x,z,.2)){x*=.9;z*=.9;}
      e.set((rnd()-.5)*.35,rnd()*Math.PI*2,(rnd()-.5)*.35,'YXZ');q.setFromEuler(e);
      const h=.12+rnd()*.06,s=.09+rnd()*.04;
      p.set(x,groundY(x,z),z);sc.set(s,h,s);m.compose(p,q,sc);flowers.setMatrixAt(i,m);
      flowers.setColorAt(i,tints[Math.floor(rnd()*tints.length)]);
      flowerXZ[i*2]=x;flowerXZ[i*2+1]=z;
    }
  }
  const flowerInst=new THREE.InstancedBufferAttribute(new Float32Array(FLOWERS*3).fill(-1),3);flowers.geometry.setAttribute('aInst',flowerInst);
  group.add(flowers);

  // map every blade/flower to the field under it (cell index + position inside the cell) for this board size
  let N=0,pitch=1;
  function mapCells(attr,xz,count){
    const a=attr.array,half=N*pitch/2;
    for(let i=0;i<count;i++){
      const u=(xz[i*2]+half)/pitch,v=(xz[i*2+1]+half)/pitch,c=Math.floor(u),r=Math.floor(v);
      if(c<0||r<0||c>=N||r>=N){a[i*3]=-1;continue;}
      a[i*3]=r*N+c;a[i*3+1]=u-c;a[i*3+2]=v-r;
    }
    attr.needsUpdate=true;
  }
  return {
    group,blades,flowers,ground,
    build(n,p,y0){
      N=n;pitch=p;base=y0;group.position.y=y0;uniforms.uPitch.value=p;uN.value=n;
      mapCells(bladeInst,bladeXZ,BLADES);mapCells(flowerInst,flowerXZ,FLOWERS);
      state.fill(0);stateTex.needsUpdate=true;
    },
    // per-field look: lift (pitches), dim (excluded 0..1), gold (marked 0..1), red (wrong 0..1)
    set(i,{lift,dim,gold,red}){
      const o=i*4;let ch=false;
      if(lift!==undefined&&state[o]!==lift){state[o]=lift;ch=true;}
      if(dim!==undefined&&state[o+1]!==dim){state[o+1]=dim;ch=true;}
      if(gold!==undefined&&state[o+2]!==gold){state[o+2]=gold;ch=true;}
      if(red!==undefined&&state[o+3]!==red){state[o+3]=red;ch=true;}
      if(ch)stateTex.needsUpdate=true;return ch;
    },
    groundAt:(x,z)=>base+groundY(x,z),
    get base(){return base;},
    stats:{blades:BLADES,flowers:FLOWERS},
    dispose(){group.traverse(o=>{o.geometry?.dispose?.();o.material?.dispose?.();});stateTex.dispose();scene.remove(group);},
  };
}
