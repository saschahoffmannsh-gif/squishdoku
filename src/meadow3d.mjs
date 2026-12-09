// SquishDoku meadow board: the board is one continuous meadow on the glass table. Every colour region is one
// surface (lawn, sand, flower meadow, gravel); same-region cells merge into one soft patch, and every patch is
// a rounded, slightly raised turf cushion, so region borders read as soft creases at a glance (like Queens).
//
// One mesh, one material, one draw call: all cells share the procedural surface atlas
// (src/img/meadow-atlas.webp, made by tools/gen-meadow.py). Per-cell state (dip/bounce, excluded, marked,
// wrong) lives in a tiny float texture read by the shaders, so a state change uploads a few texels and no
// geometry. Light: warm key, cool fill, soft ambient occlusion in the creases, a soft sheen on the turf.
import {THREE} from '../vendor/squish-attack/squish/squish-graphics.js?v=play-sharp-1';

// region colour value → surface. Tile order = tools/gen-meadow.py KINDS.
export const SURFACES=['Rasen dunkel','Rasen hell','Sand dunkel','Sand hell','Blumenwiese gelb','Blumenwiese rot','Blumenwiese lila','Kies'];
export const SURFACE_OF={3:0,8:1,4:2,9:3,7:4,2:5,5:6,1:7};
export const surfaceOf=v=>SURFACE_OF[v]??SURFACE_OF[(v-1)%8+1]??0;
// cushion height (in cell pitches) and whether the patch has a raised turf lip along its edge
const HEIGHT=[.1,.095,.045,.05,.11,.11,.11,.065],TURF=[1,1,0,0,1,1,1,0];
export const TOP=.11;              // highest cushion (pitch units): picking / screen anchors
const BEV=.2,LIP=.2,SKIRT=.09;    // rounded edge width (cells), lip strength, soil skirt depth (pitches)
const MAXC=81;
const TS=[0,.045,.1,.17,.27,.5,.73,.83,.9,.955,1];   // cell subdivision: dense at the edges (the rounding)

let atlasTex=null;
export const meadowReady=new Promise((ok,fail)=>{
  new THREE.TextureLoader().load(new URL('./img/meadow-atlas.webp?v=w1',import.meta.url).href,t=>{
    t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;
    t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;atlasTex=t;ok(t);},undefined,fail);
});

const VERT=`
uniform sampler2D uState;uniform float uPitch;
attribute vec4 aData;   // kind, cell index, distance to the next foreign region (cells), 1 = soil skirt
attribute vec2 aLocal;  // position inside the cell 0..1
varying vec3 vW;varying vec3 vN;varying vec4 vData;varying vec2 vLocal;varying vec4 vState;
void main(){
  vec4 st=texelFetch(uState,ivec2(int(aData.y+.5),0),0);
  vec3 p=position;
  float inside=pow(max(sin(3.14159*aLocal.x)*sin(3.14159*aLocal.y),0.),.6);
  p.y+=st.x*uPitch*inside*(1.-aData.w);
  vec4 w=modelMatrix*vec4(p,1.);
  vW=w.xyz;vN=normalize(mat3(modelMatrix)*normal);vData=aData;vLocal=aLocal;vState=st;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const FRAG=`
uniform sampler2D uAtlas;uniform float uTile;
varying vec3 vW;varying vec3 vN;varying vec4 vData;varying vec2 vLocal;varying vec4 vState;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
vec3 tap(float k,vec2 p){
  vec2 t=vec2(mod(k,4.),1.-floor(k/4.));   // atlas row 0 is the image's top (the texture is flipped)
  vec2 a=(t*512.+16.+fract(p)*480.)/vec2(2048.,1024.);
  vec2 g=vec2(480.)/vec2(2048.,1024.);
  return textureGrad(uAtlas,a,dFdx(p)*g,dFdy(p)*g).rgb;
}
void main(){
  float k=floor(vData.x+.5),d=vData.z;
  vec3 n=normalize(vN);
  vec3 col;
  if(vData.w>.5){
    // soil skirt: warm earth, darker toward the glass
    float y=clamp(vLocal.y,0.,1.);
    col=mix(vec3(.20,.11,.06),vec3(.42,.25,.13),y)*(.9+.2*vn(vW.xz*7.+vW.y*9.));
  }else{
    vec2 p=vW.xz/uTile+vec2(k*.37,k*.61);
    vec3 A=tap(k,p);
    vec2 q=mat2(.8,-.6,.6,.8)*p*.83+vec2(.41,.17);
    vec3 B=tap(k,q);
    float m=smoothstep(.3,.7,vn(vW.xz*.55+k*3.1));
    col=mix(A,B,m);
    // gentle large-scale colour gradient inside the patch (no visible repeats, not noisy)
    col*=.92+.16*vn(vW.xz*.33+k*7.7);
  }
  // a soft pool of sunlight over the meadow: a touch brighter and warmer up right, cooler down left
  float sun=clamp(.5+(vW.x-vW.z)*.06,0.,1.);
  col*=mix(vec3(.9,.93,1.02),vec3(1.07,1.03,.95),sun);
  // light: warm key from the upper right (the table's own key), gentle cool fill from the front left, soft sky ambient
  vec3 L1=normalize(vec3(.55,1.,-.45)),L2=normalize(vec3(-.7,.45,.8));
  vec3 V=normalize(cameraPosition-vW);
  float k1=max(dot(n,L1),0.),k2=max(dot(n,L2),0.);
  vec3 light=vec3(.50,.52,.60)*(.55+.45*n.y)+vec3(1.,.90,.74)*k1*.62+vec3(.55,.68,.95)*k2*.22;
  col*=light*1.08;
  // ambient occlusion in the creases where two patches meet (and at the meadow's edge)
  float ao=mix(.3,1.,smoothstep(0.,.24,d));
  if(vData.w<.5)col*=ao;
  // soft sheen on the turf rim (grass and flowers), a dry glint on sand/gravel
  float fr=pow(1.-max(dot(n,V),0.),3.);
  bool turf=(k<1.5||k>3.5)&&k<6.5;
  col+=(turf?vec3(.95,.92,.55)*.16:vec3(1.,.95,.85)*.07)*fr*smoothstep(.02,.12,d)*(1.-vData.w);
  // states (placeholders until the animals and the cage arrive)
  vec2 c=vLocal-.5;float r=length(c);
  float dim=vState.y,gold=vState.z,red=vState.w;
  if(dim>0.){
    float g=dot(col,vec3(.3,.59,.11));
    float inner=.75+.25*smoothstep(.5,.38,max(abs(c.x),abs(c.y)));
    col=mix(col,mix(vec3(g),col,.78)*vec3(.6,.62,.68),dim*inner);
    // a small soft cross in the middle of an excluded field: dark on light ground, cream on dark ground
    vec2 e=mat2(.7071,-.7071,.7071,.7071)*c;
    float x=min(abs(e.x),abs(e.y)),len=max(abs(e.x),abs(e.y));
    float mk=(1.-smoothstep(.024,.042,x))*(1.-smoothstep(.12,.15,len));
    bool darkGround=k<.5||k>3.5;
    col=mix(col,darkGround?vec3(.95,.9,.8):vec3(.17,.11,.07),mk*(darkGround?.5:.6)*dim);
  }
  if(gold>0.){
    col=mix(col,col*vec3(1.22,1.06,.66)+vec3(.10,.07,.0),.55*gold);
    float ring=exp(-pow((r-.37)/.04,2.));
    float edge=smoothstep(.34,.5,max(abs(c.x),abs(c.y)));
    col+=vec3(1.,.78,.28)*(ring*.9+edge*edge*.28)*gold;
  }
  if(red>0.)col=mix(col,vec3(.95,.22,.16),.55*red);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

export function createMeadow(scene){
  const state=new Float32Array(MAXC*4);
  const stateTex=new THREE.DataTexture(state,MAXC,1,THREE.RGBAFormat,THREE.FloatType);
  stateTex.minFilter=stateTex.magFilter=THREE.NearestFilter;stateTex.needsUpdate=true;
  const mat=new THREE.ShaderMaterial({vertexShader:VERT,fragmentShader:FRAG,toneMapped:false,
    uniforms:{uState:{value:stateTex},uAtlas:{value:atlasTex},uTile:{value:3.6},uPitch:{value:1}}});
  const mesh=new THREE.Mesh(new THREE.BufferGeometry(),mat);mesh.name='Meadow';mesh.frustumCulled=false;mesh.renderOrder=1;
  scene.add(mesh);
  let N=0,pitch=1,base=0,kinds=[];
  // distance (cells) from a point (X, Z in cell units, origin = board corner) to the nearest cell of another
  // region seen from cell (r, c); outside the board counts as another region (the meadow's own edge)
  function foreign(r,c,X,Z){
    let best=1;
    for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
      if(!dr&&!dc)continue;const rr=r+dr,cc=c+dc;
      const out=rr<0||cc<0||rr>=N||cc>=N;
      if(!out&&kinds[rr*N+cc].g===kinds[r*N+c].g)continue;
      const dx=Math.max(cc-X,0,X-(cc+1)),dz=Math.max(rr-Z,0,Z-(rr+1));
      best=Math.min(best,Math.hypot(dx,dz));
    }
    return best;
  }
  function height(k,d,X,Z){
    const t=Math.min(1,d/BEV),prof=Math.sqrt(1-(1-t)*(1-t));
    const lip=TURF[k]?LIP*Math.exp(-(((d-BEV*1.05)/.075)**2)):0;
    const wave=.12*(Math.sin(X*2.1+Z*1.3)*Math.sin(Z*1.7-X*.8))*Math.min(1,d/(BEV*1.5));
    return HEIGHT[k]*pitch*(prof+lip+wave);
  }
  function build(n,p,grid,y0){
    // grid[r*n+c] = {k: surface, g: region id}
    N=n;pitch=p;kinds=grid;base=y0;
    const pos=[],nor=[],dat=[],loc=[],idx=[];
    const half=N/2,e=.004;
    const H=(r,c,X,Z)=>height(kinds[r*N+c].k,foreign(r,c,X,Z),X,Z);
    for(let r=0;r<N;r++)for(let c=0;c<N;c++){
      const ci=r*N+c,k=kinds[ci].k,v0=pos.length/3,S=TS.length;
      for(let j=0;j<S;j++)for(let i=0;i<S;i++){
        const X=c+TS[i],Z=r+TS[j],d=foreign(r,c,X,Z),h=H(r,c,X,Z);
        const hx=(H(r,c,X+e,Z)-H(r,c,X-e,Z))/(2*e*pitch),hz=(H(r,c,X,Z+e)-H(r,c,X,Z-e))/(2*e*pitch);
        const l=Math.hypot(hx,1,hz);
        pos.push((X-half)*pitch,base+h,(Z-half)*pitch);nor.push(-hx/l,1/l,-hz/l);dat.push(k,ci,d,0);loc.push(TS[i],TS[j]);
      }
      for(let j=0;j<S-1;j++)for(let i=0;i<S-1;i++){const a=v0+j*S+i,b=a+1,cc=a+S,dd=cc+1;idx.push(a,cc,b,b,cc,dd);}
      // soil skirt on the meadow's outer edge (front and sides show it under the tilted camera)
      const sides=[[r===N-1,[[0,1],[1,1]],[0,0,1]],[r===0,[[1,0],[0,0]],[0,0,-1]],[c===0,[[0,0],[0,1]],[-1,0,0]],[c===N-1,[[1,1],[1,0]],[1,0,0]]];
      for(const [on,[[ax,az],[bx,bz]],nn] of sides){
        if(!on)continue;const s0=pos.length/3,K=8;
        for(let q=0;q<=K;q++){const t=q/K,X=c+ax+(bx-ax)*t,Z=r+az+(bz-az)*t;
          pos.push((X-half)*pitch,base,(Z-half)*pitch);nor.push(...nn);dat.push(k,ci,0,1);loc.push(t,1);
          pos.push((X-half)*pitch,base-SKIRT*pitch,(Z-half)*pitch);nor.push(...nn);dat.push(k,ci,0,1);loc.push(t,0);}
        for(let q=0;q<K;q++){const a=s0+q*2;idx.push(a,a+1,a+2,a+2,a+1,a+3);}
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
    g.setAttribute('aData',new THREE.Float32BufferAttribute(dat,4));g.setAttribute('aLocal',new THREE.Float32BufferAttribute(loc,2));
    g.setIndex(idx);g.computeBoundingSphere();
    mesh.geometry.dispose();mesh.geometry=g;
    mat.uniforms.uPitch.value=pitch;mat.uniforms.uTile.value=3.6*Math.max(1,pitch/3.6);mat.uniforms.uAtlas.value=atlasTex;
    state.fill(0);stateTex.needsUpdate=true;
  }
  // per-cell look: lift (pitches, + up / - down), dim (excluded 0..1), gold (marked 0..1), red (wrong 0..1)
  function set(i,{lift,dim,gold,red}){
    const o=i*4;let ch=false;
    if(lift!==undefined&&state[o]!==lift){state[o]=lift;ch=true;}
    if(dim!==undefined&&state[o+1]!==dim){state[o+1]=dim;ch=true;}
    if(gold!==undefined&&state[o+2]!==gold){state[o+2]=gold;ch=true;}
    if(red!==undefined&&state[o+3]!==red){state[o+3]=red;ch=true;}
    if(ch)stateTex.needsUpdate=true;return ch;
  }
  const get=i=>({lift:state[i*4],dim:state[i*4+1],gold:state[i*4+2],red:state[i*4+3]});
  return {mesh,build,set,get,get top(){return base+TOP*pitch;},get base(){return base;},
    heightAt:(r,c)=>base+HEIGHT[kinds[r*N+c]?.k??0]*pitch,
    dispose(){mesh.geometry.dispose();mat.dispose();stateTex.dispose();scene.remove(mesh);}};
}
