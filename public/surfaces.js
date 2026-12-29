// One deterministic, tileable detail texture serves the entire city. Linear channels:
// gravel, weathering, tar fractures, fine pigment variation. Mipmaps remove distant sparkle.
import * as THREE from './three.module.min.js'
import { rng } from './roam.js'
import { power, POWER_VERTEX } from './powermap.js'

export function detailTexture(size=512,anisotropy=8) {
  const random = rng(190947)
  const bytes = new Uint8Array(size * size * 4)
  const tone = new Float32Array(size * size)
  const mix = (x,y,u)=>x+(y-x)*u
  for(let count=4;count<=128;count*=2){
    const field=Float32Array.from({length:count*count},random)
    const weight=0.34*(4/count)**.35
    for(let y=0;y<size;y++){
      const v=y*count/size, j=Math.floor(v), b=(v-j)**2*(3-2*(v-j))
      const low=j*count, high=(j+1)%count*count
      for(let x=0;x<size;x++){
        const u=x*count/size,i=Math.floor(u),next=(i+1)%count,a=(u-i)**2*(3-2*(u-i))
        const f=mix(mix(field[low+i],field[low+next],a),mix(field[high+i],field[high+next],a),b)
        tone[x+y*size] += (f-.5)*weight
      }
    }
  }
  // Aggregate micro-clumps in channel A (2-3 px rolled stone grit) + fine gravel flecks in R.
  for(let i=0;i<tone.length;i++){
    bytes[i*4]=Math.min(255,Math.max(0,random()*256))
    bytes[i*4+1]=Math.min(255,Math.max(0,128+tone[i]*320))
    bytes[i*4+3]=Math.min(255,Math.max(0,96+tone[i]*120+(random()-.5)*110))
  }
  for(let i=0;i<2400;i++){
    const cx=Math.floor(random()*size), cy=Math.floor(random()*size), v=random()<.5?42+random()*58:180+random()*74
    const rad=random()<.28?2:1
    for(let dy=-rad;dy<=rad;dy++)for(let dx=-rad;dx<=rad;dx++){
      if(dx*dx+dy*dy>rad*rad+1)continue
      const j=4*(((cx+dx+size)%size)+size*((cy+dy+size)%size))+3
      bytes[j]=Math.min(255,Math.max(0,Math.round(bytes[j]*.45+v*.55)))
    }
  }
  // Branching, imperfect crack lines with feathered tar-sealed shoulders, wrapping at texture boundaries.
  const mark=(x,y,steps,angle,branch)=>{
    for(let i=0;i<steps;i++){
      const ix=(Math.floor(x)+size)%size, iy=(Math.floor(y)+size)%size
      const j=4*(ix+size*iy)+2
      bytes[j]=Math.max(bytes[j],(branch?130:222)+random()*33)
      const sOff=branch?0:1
      if(sOff){
        const nx=(ix+1)%size, ny=(iy+1)%size
        const j1=4*(nx+size*iy)+2, j2=4*(ix+size*ny)+2
        bytes[j1]=Math.max(bytes[j1],92+random()*42)
        bytes[j2]=Math.max(bytes[j2],78+random()*38)
      }
      angle+=(random()-.5)*.9
      x+=Math.cos(angle); y+=Math.sin(angle)
      if(!branch&&random()<.028)mark(x,y,14+random()*32,angle+1.15,true)
    }
  }
  for(let i=0;i<20;i++)mark(random()*size,random()*size,42+random()*115,random()*6.28,false)
  const tex=new THREE.DataTexture(bytes,size,size)
  tex.generateMipmaps=true
  tex.minFilter=THREE.LinearMipmapLinearFilter
  tex.magFilter=THREE.LinearFilter
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping
  tex.anisotropy=anisotropy
  tex.needsUpdate=true
  return tex
}

// Highveld veld and soil seen from close by, tileable, linear, 2 m across at the scale the ground
// shader uses it nearest:
//   r  grass: tufts of bunch grass from above, blades radiating from each crown, bright tips and
//      dark gaps (mean 0.5)
//   g  bare soil: clods, pits and drying cracks (mean 0.5)
//   b  patches: soft blotches a few times larger, which decide where grass gives way to soil
//   a  pebbles and grit
export function turfTexture(size = 512, anisotropy = 8) {
  const random = rng(77321)
  const n = size * size, R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), A = new Float32Array(n)
  const at = (x, y) => (((Math.floor(y) % size) + size) % size) * size + (((Math.floor(x) % size) + size) % size)
  const smooth = (counts, out, gain) => {
    for (const count of counts) {
      const field = Float32Array.from({ length: count * count }, random), weight = gain * (4 / count) ** 0.3
      for (let y = 0; y < size; y++) {
        const v = (y * count) / size, j = Math.floor(v), b = (v - j) ** 2 * (3 - 2 * (v - j)), lo = j * count, hi = ((j + 1) % count) * count
        for (let x = 0; x < size; x++) {
          const u = (x * count) / size, i = Math.floor(u), nx = (i + 1) % count, a = (u - i) ** 2 * (3 - 2 * (u - i))
          const f = field[lo + i] + (field[lo + nx] - field[lo + i]) * a, g = field[hi + i] + (field[hi + nx] - field[hi + i]) * a
          out[x + y * size] += (f + (g - f) * b - 0.5) * weight
        }
      }
    }
  }
  const level = (buf, mean, spread) => {
    let m = 0, d = 0
    for (let i = 0; i < n; i++) m += buf[i]
    m /= n
    for (let i = 0; i < n; i++) d += (buf[i] - m) ** 2
    d = Math.sqrt(d / n) || 1
    for (let i = 0; i < n; i++) buf[i] = Math.min(1, Math.max(0, mean + ((buf[i] - m) / d) * spread))
  }
  // Patches and soil.
  smooth([2, 4, 8], B, 1)
  level(B, 0.5, 0.2)
  smooth([8, 16, 32, 64, 128], G, 1)
  const line = (buf, x, y, steps, angle, value, wander) => {
    for (let i = 0; i < steps; i++) {
      const k = at(x, y)
      buf[k] = Math.min(buf[k], value)
      angle += (random() - 0.5) * wander
      x += Math.cos(angle); y += Math.sin(angle)
    }
  }
  for (let i = 0; i < 26; i++) line(G, random() * size, random() * size, 30 + random() * 90, random() * 6.28, -0.35, 0.8)
  for (let i = 0; i < 900; i++) {
    const x = random() * size, y = random() * size, r = 0.8 + random() * 1.6
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (dx * dx + dy * dy <= r * r) G[at(x + dx, y + dy)] -= 0.18
  }
  level(G, 0.5, 0.17)
  // Grass: the ground between the tufts is dark; each tuft is a crown of blades, lit at the tips.
  for (let i = 0; i < n; i++) R[i] = 0.18 + 0.12 * G[i]
  const blade = (x, y, angle, length, base, tip) => {
    const steps = Math.ceil(length * 1.4)
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, k = at(x + Math.cos(angle) * length * t, y + Math.sin(angle) * length * t)
      R[k] = Math.max(R[k], base + (tip - base) * t)
    }
  }
  for (let i = 0; i < 420; i++) {
    const x = random() * size, y = random() * size, r = 8 + random() * 18, bright = 0.75 + 0.25 * random()
    // The crown of the tuft is shaded by its own blades.
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (dx * dx + dy * dy <= 16) { const k = at(x + dx, y + dy); R[k] = Math.min(R[k], 0.12) }
    for (let b = 0, m = 16 + Math.floor(random() * 22); b < m; b++) {
      const a = random() * 6.2832, len = r * (0.55 + 0.55 * random())
      blade(x + Math.cos(a) * 2, y + Math.sin(a) * 2, a + (random() - 0.5) * 0.5, len, 0.35, bright * (0.8 + 0.2 * random()))
    }
  }
  for (let i = 0; i < 3200; i++) blade(random() * size, random() * size, random() * 6.2832, 3 + random() * 8, 0.3, 0.55 + 0.35 * random())
  level(R, 0.5, 0.22)
  // Pebbles, each with a shadow on the soil beside it.
  for (let i = 0; i < 1100; i++) {
    const x = random() * size, y = random() * size, r = 0.7 + random() * random() * 3.2, v = 0.55 + 0.45 * random()
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const d = (dx * dx) / (r * r) + (dy * dy) / (r * r * 0.7)
        if (d <= 1) A[at(x + dx, y + dy)] = Math.max(A[at(x + dx, y + dy)], v * (1 - 0.3 * d))
        else if ((dx - 1) ** 2 / (r * r) + (dy - 1) ** 2 / (r * r * 0.7) <= 1) G[at(x + dx, y + dy)] *= 0.7
      }
  }
  const bytes = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) {
    bytes[i * 4] = R[i] * 255
    bytes[i * 4 + 1] = G[i] * 255
    bytes[i * 4 + 2] = B[i] * 255
    bytes[i * 4 + 3] = A[i] * 255
  }
  const tex = new THREE.DataTexture(bytes, size, size)
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = anisotropy
  tex.needsUpdate = true
  return tex
}

const helpers = /* glsl */ `
uniform sampler2D uPatina;
uniform sampler2D uTurf;
uniform float uNight, uWet, uSnow, uGroundGain;
// The city's mains, 0 to 1: lit windows only (a blackout leaves a few candles). The night look stays.
uniform float uLights;
uniform vec3 uSkyTint;
uniform sampler2D uGround;
uniform vec4 uGroundBox;
varying vec3 vSurface;
float speck(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float edgeLine(float x,float h,float aa) {
  return 1.-smoothstep(h,h+aa,abs(x));
}
float border(vec2 p){
  return min(min(p.x,1.-p.x),min(p.y,1.-p.y));
}
`
const paving = /* glsl */ `
  // Across and along the edge of the carriageway, in metres.
  vec2 p=vPave;
  float gPaveBump=0.;
  float gPaveWet=0.;
  if (p.x>=0.) {
    vec4 dirt=texture2D(uPatina,vSurface.xz*.19);
    vec4 grain=texture2D(uPatina,vSurface.xz*.71);
    float aa=max(.002,max(fwidth(p.x),fwidth(p.y)));
    float nearDetail=1.-smoothstep(.04,.22,aa);
    bool kerb=p.x<.21;
    bool brick=diffuseColor.r>diffuseColor.b*1.3;
    vec2 scale=kerb?vec2(.21,1.):brick?vec2(.21,.105):vec2(.99,1.15);
    vec2 uv=(p-vec2(kerb?0.:.21,0.))/scale;
    if(brick&&!kerb)uv.x+=mod(floor(uv.y),2.)*.5;
    float gap=border(fract(uv));
    float seam=1.-smoothstep(.003,.009+aa,gap*min(scale.x,scale.y));
    float tint=speck(floor(uv));
    if(kerb){
      diffuseColor.rgb=vec3(.49,.455,.395);
      diffuseColor.rgb*=.38+.62*smoothstep(.035,.072,p.x)+.28*edgeLine(p.x-.072,.011,aa);
    }
    diffuseColor.rgb*=(.64+.28*tint+.28*(dirt.r-.5)+.42*(dirt.g-.5));
    // Red-earth grit & damp darkening tucked into seams; crisp gutter contact AO beside kerb.
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.17,.12),nearDetail*seam*dirt.g*.42);
    diffuseColor.rgb*=1.-nearDetail*(.62*seam+.28*dirt.b);
    float gutter=1.-smoothstep(0.,.48,p.x);
    diffuseColor.rgb*=1.-gutter*(.38+.18*uWet);
    gPaveWet=clamp((gutter*.75+smoothstep(.44,.76,dirt.g)*.65)*uWet,0.,1.);
    diffuseColor.rgb*=1.-.26*gPaveWet;
    gPaveBump=((-seam*.028+(grain.a-.5)*.012+(kerb?.016*smoothstep(.03,.075,p.x):0.))*nearDetail)*(1.-uSnow*.85);
  }
  // Settled snow on the paving and margins, patchy with the ground's own variation + subtle crystal sparkle.
  float paveSnow=uSnow*.8*(.65+.35*speck(floor(vSurface.xz*.45)));
  float paveGlint=paveSnow*smoothstep(.94,.995,speck(floor(vSurface.xz*7.2)))*(1.-smoothstep(8.,34.,length(vViewPosition)))*(1.-uNight*.55);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.79,.83,.89)+vec3(.14,.17,.22)*paveGlint,paveSnow);
`
const road = /* glsl */ `
  // What this street is made of (roadwear.js): 0 worn tar, 1 fresh, 2 brick, 3 raw, 4 gravel; and its width.
  float wCode=floor(vWear.x+.5), wide=floor(wCode/5.), made=wCode-5.*wide;
  float lifted=clamp(vWear.y*.01,0.,1.);
  bool isFresh=made>.5&&made<1.5, isBrick=made>1.5&&made<2.5, isRaw=made>2.5&&made<3.5, isGravel=made>3.5;
  // Metres across from the left edge and along; a round cap at a joint has neither and uses the map's.
  vec2 lay=wide>.5?vec2(fract(vMapUv.x*18.)*wide,vMapUv.y*36.):vSurface.xz;
  float brim=wide>.5?min(lay.x,wide-lay.x):9.;
  vec3 laid=vColor;
  vec4 tar=texture2D(uPatina,vSurface.xz*.098);
  vec4 stone=texture2D(uPatina,vSurface.xz*.53);
  float flecks=stone.r-.5;
  float chipA=stone.a-.5;
  float paint=isBrick||isRaw||isGravel?0.:smoothstep(.14,.45,diffuseColor.r);
  if(isFresh)tar.b*=.04;
  vec3 plainTar=diffuseColor.rgb;
  float chips=smoothstep(.61,.84,stone.g*.66+stone.a*.34);
  float grit=.2*flecks+.15*chipA+.36*(tar.g-.5)+.19*(stone.g-.5);
  diffuseColor.rgb*=max(.13,1.+grit-.56*tar.b-.84*paint*chips);
  float bare=1.-paint;
  // Repairs: irregular fresh patches, the odd pothole down to the gravel, and manhole covers.
  vec2 pc=vSurface.xz/vec2(13.,9.), pid=floor(pc);
  float pr=speck(pid+7.);
  vec2 pf=(fract(pc)-vec2(.25+.5*speck(pid+3.),.25+.5*speck(pid+5.)))*vec2(13.,9.);
  float pd=length(pf*vec2(.55+.6*speck(pid+11.),1.))+1.1*(tar.g-.5);
  float mend=(made<.5?1.:0.)*step(.8,pr)*(1.-smoothstep(1.1+1.6*pr,1.22+1.6*pr,pd));
  diffuseColor.rgb*=1.-bare*mend*(.24+.18*stone.g);
  // Trenches cut across the street for a pipe and filled again, darker and a little proud.
  float trench=0.;
  if(made<.5&&wide>.5&&wide<12.){
    float ti=floor(lay.y/37.), th=speck(vec2(ti,wide)+floor(vSurface.xz/300.));
    trench=step(.55,th)*(1.-smoothstep(.3+.25*th,.34+.25*th,abs(lay.y-(ti+.2+.6*th)*37.+.12*(tar.g-.5))));
    diffuseColor.rgb*=1.-bare*trench*(.3+.1*stone.g);
  }
  float streetBump=trench*.012;
  float streetRough=.89;
  float roadPx=max(.0005,max(fwidth(vSurface.x),fwidth(vSurface.z)));
  if(isFresh){
    // New black tar: even, fine, and still a little oily.
    diffuseColor.rgb=mix(vec3(.021,.021,.023)*(1.+.35*flecks+.3*chipA+.25*(tar.g-.5)),diffuseColor.rgb*1.25,paint);
    streetRough=.74;
  } else if(isBrick){
    // Blocks of 200 x 100 mm in herringbone, turned an eighth so that wheels lock them.
    vec2 q=mat2(.70711,.70711,-.70711,.70711)*lay/.1, ci=floor(q), cf=q-ci;
    float c4=mod(ci.x-ci.y,4.);
    vec2 inB=c4<.5?cf:c4<1.5?vec2(cf.x+1.,cf.y):c4<2.5?vec2(cf.x,cf.y+1.):cf;
    vec2 sz=c4<1.5?vec2(2.,1.):vec2(1.,2.);
    vec2 id=ci-(c4>.5&&c4<1.5?vec2(1.,0.):c4>1.5&&c4<2.5?vec2(0.,1.):vec2(0.));
    vec2 eb=min(inB,sz-inB);
    float near=1.-smoothstep(.02,.07,roadPx), joint=1.-smoothstep(.03,.1+roadPx*8.,min(eb.x,eb.y));
    float tone=mix(.5,speck(id),near);
    diffuseColor.rgb=laid*(.62+.62*tone+.4*(tar.g-.5)+.16*chipA);
    // A soldier course along each edge, sand in the joints, darker where wheels have polished it.
    if(brim<.21){ float sj=abs(fract(lay.y/.1)-.5); joint=max(1.-smoothstep(.0,.06,.5-sj),1.-smoothstep(.004,.012+roadPx,abs(brim-.2))); diffuseColor.rgb=laid*(.55+.4*speck(vec2(floor(lay.y/.1),3.))); }
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.15,.115,.075)*(.6+.6*tar.g),joint*(.35+.4*near));
    diffuseColor.rgb*=1.-.14*smoothstep(.5,.75,tar.g);
    tar.b=0.;
    streetBump=-joint*.006*near+(tone-.5)*.003*near+(tar.g-.5)*.012;
    streetRough=.82;
  } else if(isRaw){
    // Tar worn down to its stone, gone altogether in places, and breaking off along the edges.
    vec4 far=texture2D(uPatina,vSurface.xz*.031);
    float gone=smoothstep(.5,.66,.5*tar.g+.36*far.g+.14*stone.g+.1*(1.-smoothstep(0.,1.1,brim)));
    gone=max(gone,1.-smoothstep(.1,.22,brim-.75*far.g*tar.g-.35*(stone.g-.35)));
    vec3 chipped=plainTar*mix(vec3(1.05),vec3(1.75,1.62,1.44),smoothstep(.45,.8,stone.a))*(.8+.5*tar.g);
    vec3 soilC=mix(vec3(.15,.082,.045),vec3(.215,.15,.098),far.g)*(.55+.45*stone.g+.4*stone.a);
    diffuseColor.rgb=mix(chipped,soilC,gone);
    streetBump=-.02*gone+(stone.a-.5)*(.012+.01*gone);
    streetRough=.95;
  } else if(isGravel){
    // Red gravel: loose stones thrown to the sides and the middle, ripples across the wheel tracks.
    float loose=smoothstep(.35,.7,stone.a*.6+tar.g*.4);
    diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.05,.8,.62),vec3(.33,.25,.18),.45*loose)*(.7+.5*stone.a+.3*(tar.g-.5));
    streetBump=(stone.a-.5)*.016+.012*sin(lay.y*9.+3.*tar.g)*smoothstep(.4,.6,tar.g);
    streetRough=.97;
  }
  // Tar that roots have pushed up breaks into plates.
  if(lifted>.02&&!isBrick){
    vec2 vp=vSurface.xz*1.9+.5*(tar.rg-.5), vc=floor(vp); float d1=9.,d2=9.;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vc+vec2(float(i),float(j)); float vd=distance(vp,g+vec2(speck(g),speck(g+31.))); if(vd<d1){d2=d1;d1=vd;}else if(vd<d2)d2=vd; }
    float split=(1.-smoothstep(.03,.075+roadPx*2.,d2-d1))*smoothstep(.05,.35,lifted);
    diffuseColor.rgb=mix(diffuseColor.rgb*(1.+.22*lifted),vec3(.03,.024,.018),.88*split);
    streetBump-=.009*split;
  }
  vec2 mc=vSurface.xz/31., mid=floor(mc);
  vec2 mf=(fract(mc)-.5)*31.-(vec2(speck(mid),speck(mid+9.))-.5)*20.;
  float cover=(isGravel||isRaw?0.:1.)*step(.62,speck(mid+2.))*(1.-smoothstep(.33,.36,length(mf)));
  float tread=step(.5,fract(mf.x*6.))*step(.5,fract(mf.y*6.));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.065,.062,.058)*(.72+.54*tread)+.05*edgeLine(length(mf)-.3,.02,.02),bare*cover);
  // Subtle oil-sheen darkening around repaired spots & manhole covers.
  float oilSpot=bare*smoothstep(.45,.88,mend*.65+cover*.85)*smoothstep(.35,.78,tar.g);
  float crackSeal=bare*smoothstep(.52,.86,tar.b);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.026,.028,.032),crackSeal*.72);
  // Keep exact declaration name 'float pool =' so neon.js syncs wet puddle reflections with surfaces.js.
  float pool=clamp(smoothstep(.41,.75,tar.g+.19*(stone.g-.5)),0.,1.)*uWet*(isBrick?.55:1.);
  float roadFar=length(vViewPosition);
  float roadNear=1.-smoothstep(9.,52.,roadFar);
  // Ploughed/packed darker tyre-track ruts along each lane's wheel paths when snow settles,
  // keeping road lanes clearly readable from kerbs and snowy verges.
  float snowRut=0.;
  if(uSnow>.04&&wide>2.5){
    float laneW=clamp(wide/max(1.,floor(wide/3.3+.45)),2.8,4.2);
    float inL=fract(lay.x/laneW);
    float rutL=1.-smoothstep(.045,.155,abs(inL-.27));
    float rutR=1.-smoothstep(.045,.155,abs(inL-.73));
    snowRut=max(rutL,rutR)*smoothstep(.15,.75,brim)*(.68+.32*tar.g)*uSnow;
  }
  // The slope comes from 2x2 pixel derivatives: more grain than this shows as a woven pattern, not as stone.
  float roadBump=((stone.a-.5)*.007*bare+(stone.r-.5)*.004*bare+(tar.g-.5)*.011-tar.b*.013*bare+paint*.008+streetBump)*roadNear*(1.-pool*.94)*(1.-uSnow*.85)-snowRut*.014*roadNear;
  // Dry asphalt stays authentically matte; damp non-puddle tarmac drops satin; puddles mirror crisply.
  float trackSheen=bare*smoothstep(.48,.76,stone.g)*0.11*(1.-uSnow);
  float dryRoadRough=mix(mix(streetRough,streetRough-.13,trackSheen*3.5),isGravel||isRaw?.6:.36,uWet*(1.-uSnow));
  float gRoadRough=mix(dryRoadRough,mix(.42,.048,pool),max(pool,crackSeal*.55));
  gRoadRough=mix(gRoadRough,.28,oilSpot*(.35+.65*uWet));
  gRoadRough=mix(gRoadRough,.88,uSnow*.85);
  gRoadRough=mix(gRoadRough,.34,snowRut*.75);
  diffuseColor.rgb*=1.-.42*pool-.14*uWet*(1.-pool)-.12*oilSpot-.22*snowRut;
  // Settled snow lies patchy on the tar, thinner over markings and carved clear along wheel ruts, with cold micro-sparkle.
  float drift=smoothstep(.3,.78,tar.g*.55+stone.g*.45);
  float snowCover=uSnow*(.62+.33*drift)*(1.-.3*paint)*(1.-.68*snowRut);
  float snowSpark=snowCover*(1.-snowRut)*smoothstep(.935,.995,speck(floor(vSurface.xz*7.5+stone.rg*2.)))*roadNear*(1.-uNight*.55);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.85,.92)+vec3(.16,.18,.22)*snowSpark,snowCover);
`
const roof = /* glsl */ `
  vec4 dust=texture2D(uPatina,vSurface.xz*.074);
  vec4 micro=texture2D(uPatina,vSurface.xz*.43);
  float detail=1.-smoothstep(.025,.28,length(fwidth(vSurface.xz)));
  float rib=fract(4.*vSurface.x);
  float wave=sin(rib*6.2831853);
  float gap=edgeLine(rib-.5,.04,.09)+edgeLine(fract(1.88*vSurface.z)-.5,.015,.04);
  diffuseColor.rgb*=.75+.46*(dust.g-.5)+dust.r*.18-.14*gap*detail+.04*wave*detail;
  // Rust and water staining gather in patches and run down the sheets.
  float rust=smoothstep(.50,.78,dust.g*.55+texture2D(uPatina,vSurface.xz*vec2(.31,.045)).g*.45);
  float zinc=step(diffuseColor.b,diffuseColor.r*1.15);
  float gRoofRust=rust*zinc;
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.1,.68,.43),.48*gRoofRust);
  float gRoofBump=((wave*.016-gap*.018+(micro.a-.5)*.008)*detail)*(1.-uSnow*.9);
  float gRoofRough=mix(mix(.58,.86,1.-zinc),.94,gRoofRust);
  gRoofRough=mix(gRoofRough,.22,uWet*(1.-uSnow)*.55);
  // Snow settles on the roof: near-full cover, broken a little by the dust's own patches.
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.82,.85,.9),uSnow*.92*(.8+.2*dust.r));
`
// share: how far the satellite picture replaces the generated colour (1 on open ground, less on
// mapped parks, car parks and sand, which keep some of their own).
const earth = (share) => /* glsl */ `
  vec4 soil=texture2D(uPatina,vSurface.xz*.073);
  vec4 scrub=texture2D(uPatina,vSurface.xz*.61);
  float shade=texture2D(uPatina,vSurface.xz*.012).g;
  // Two samples of everything, the second turned and shifted, so no tiling shows.
  vec2 gp=vSurface.xz, gq=mat2(.8,-.6,.6,.8)*gp+vec2(17.3,4.1);
  vec4 macro=texture2D(uTurf,gp*.0137), macro2=texture2D(uTurf,gq*.0051);
  float patchy=(macro.b-.5)*.9+(macro2.b-.5)*.7+(shade-.5)*.5;
  float tuft=smoothstep(.27,.65,soil.g*.55+shade*.25+scrub.g*.2);
  float rough=(soil.g-.5)*.68+(shade-.5)*.77;
  vec3 made=diffuseColor.rgb*mix(vec3(1.32,.92,.78),vec3(.64,.82,.56),tuft)*max(.18,1.+rough);
  if(uGroundBox.w>.5){
    // The real ground from orbit at 10 m, with grass and soil worked into it below.
    vec2 gu=(vSurface.xz-uGroundBox.xy)*uGroundBox.z;
    vec3 seen=pow(texture2D(uGround,gu).rgb,vec3(2.2))*uGroundGain;
    // Haze in the picture flattens it: put back some of the colour the ground has close to.
    seen=max(vec3(0.),mix(vec3(dot(seen,vec3(.2126,.7152,.0722))),seen,1.35));
    made=mix(made,seen,${share});
  }
  // Highveld grass and soil, in the ground's own colours. Grass where the ground is green and in
  // patches elsewhere; bare red-brown earth, clods and pebbles between. The detail is in the
  // mipmaps of uTurf, which average to 1, so far off only the patches remain.
  float lum=dot(made,vec3(.2126,.7152,.0722));
  float veg=smoothstep(-.015,.05,made.g-made.r*.92);
  float groundFar=length(vViewPosition), underfoot=1.-smoothstep(4.,30.,groundFar), close=1.-smoothstep(6.,26.,groundFar);
  // Four bands, each with contrast where it shows: blades by the wheels (2 m tiles), tufts of
  // bunch grass to about 40 m (8 m tiles), clumps and bare patches (22 m), and drifts of colour
  // across the veld (60 m).
  // Past 32 m the two finest bands are flat in their mipmaps anyway: skip reading them there.
  vec4 nearA=vec4(.5,.5,.5,.02), nearB=nearA;
  float fineBlades=.5;
  vec2 uvA=gp*.53, uvB=gq*.29, uvF=gq*1.7;
  vec2 dxA=dFdx(uvA), dyA=dFdy(uvA), dxB=dFdx(uvB), dyB=dFdy(uvB), dxF=dFdx(uvF), dyF=dFdy(uvF);
  if(groundFar<32.){
    nearA=textureGrad(uTurf,uvA,dxA,dyA);
    nearB=textureGrad(uTurf,uvB,dxB,dyB);
    fineBlades=textureGrad(uTurf,uvF,dxF,dyF).r;
  }
  vec4 tufts=texture2D(uTurf,gq*.13+.5), mid=texture2D(uTurf,gp*.045), wide=texture2D(uTurf,gq*.017+.2);
  // Most open ground on the Highveld is grassed, and dry grass is as beige as sand from orbit:
  // only reddish or grey ground is taken for bare earth or gravel.
  float sat=(max(made.r,max(made.g,made.b))-min(made.r,min(made.g,made.b)))/max(lum,.004);
  float red=smoothstep(.06,.2,(made.r-made.g)/max(lum,.004));
  float cover=.6+.3*veg-.45*red-.35*(1.-smoothstep(.08,.22,sat))+patchy+(mid.b-.5)*1.1+(wide.g-.5)*.7+(tufts.b-.5)*.35;
  float grass=smoothstep(.3,.7,cover);
  vec3 straw=vec3(lum)*vec3(1.28,1.1,.68), fresh=mix(vec3(lum),made,.85)*vec3(.94,1.,.88);
  vec3 turf=mix(straw,fresh,clamp(veg*.85+(macro.g-.5)*1.1+(mid.g-.5)*.9,0.,1.));
  // Burnt-off and trampled patches go brown.
  turf=mix(turf,turf*vec3(.8,.7,.58),smoothstep(.56,.8,wide.b)*.55);
  float blades=nearA.r*.55+nearB.r*.45+underfoot*.5*(fineBlades-.5);
  // Sunlit veld sits high on the tone curve, where small changes vanish: the shade between the
  // tufts has to be deep to show. Both factors average 1, so the ground keeps its colour from afar.
  float clumps=mix(tufts.r,blades,close*.65);
  turf=mix(turf*vec3(.86,.8,.72),turf,smoothstep(.25,.75,clumps))*(.32+1.36*clumps)*(.76+.48*mid.g);
  vec3 dirt=mix(made,vec3(lum)*vec3(1.3,.96,.72),.42)*(.45+1.1*(nearA.g*.3+tufts.g*.45+mid.g*.25));
  dirt=mix(dirt,vec3(lum*1.2+.03)*vec3(1.04,1.,.93),nearA.a*.7+nearB.a*.3+tufts.a*.4*(1.-close));
  // Highveld soil runs from ochre to the red-brown of laterite, in broad patches, at the same
  // brightness; close by, the hollows between the clods hold shade and damp.
  vec3 soilHue=mix(vec3(1.05,.98,.86),vec3(1.17,.9,.72),smoothstep(.32,.68,mid.b*.55+macro2.b*.45));
  dirt*=soilHue/dot(soilHue,vec3(.2126,.7152,.0722));
  dirt*=1.-.2*close*smoothstep(.5,.82,1.-nearB.g);
  // Relief in metres for the bump in relief below: the tufts stand up from the soil, and the clods
  // and pebbles of bare ground. Only near the camera, where the light can show it.
  float earthBump=(grass*(clumps-.5)*.07*close+(1.-grass)*((nearA.g-.5)*.04+nearA.a*.03+nearB.a*.018+(tufts.g-.5)*.05)*(1.-smoothstep(10.,40.,groundFar)))*(1.-.75*uSnow);
  made=mix(dirt,turf,grass)*(1.+.24*(macro.g-.5)+.16*(macro2.g-.5));
  made*=1.-.32*uWet*${share};
  made=mix(made,vec3(.8,.83,.87),uSnow*.86*(1.-.4*grass*nearA.r));
  diffuseColor.rgb=made;
`
// The ground's clods, pebbles and tufts in relief: a bump map from earthBump (earth, metres), in
// the light of the view-space derivatives, so it costs no texture.
const relief = /* glsl */ `
  {
    vec3 dpx=dFdx(-vViewPosition), dpy=dFdy(-vViewPosition);
    vec3 r1=cross(dpy,normal), r2=cross(normal,dpx);
    float det=dot(dpx,r1);
    if(abs(det)>1e-6){
      vec3 grad=sign(det)*(dFdx(earthBump)*r1+dFdy(earthBump)*r2);
      normal=normalize(abs(det)*normal-grad);
    }
  }
`
const facade=/* glsl */ `
  float style=floor(vBay.z+.5), seed=floor(vBay.w*8192.+.5)/8192.;
  bool home=style<.5||style==9., matchbox=style==9., flats=style==1., office=style==2., factory=style==3., tower=style==4.;
  vec2 size=home?vec2(3.8,3.):flats?vec2(3.24,3.1):office?vec2(2.8,3.4):factory?vec2(5.6,5.2):vec2(2.05,3.55);
  vec2 uv=vBay.xy/size;
  vec2 f=fract(uv), cell=floor(uv);
  float r=speck(cell+seed*1024.);
  vec2 aa=max(fwidth(uv),vec2(.001));
  float px=max(aa.x,aa.y), close=1.-smoothstep(.012,.12,px);
  float detail=1.-smoothstep(.009,.045,px);
  vec2 uvWall=vBay.xy+seed*37.;
  vec4 grit=texture2D(uPatina,uvWall*.16);
  vec4 streak=texture2D(uPatina,uvWall*vec2(.62,.036));
  float stain=.56*(grit.g-.5)+.4*(streak.g-.5)+.16*(grit.a-.5);
  vec3 base=diffuseColor.rgb;
  gFacadeBump=0.;
  gFacadeRough=.88;
  bool brick=(home&&seed<.42)||(flats&&seed<.3)||style==7.;
  if(brick){
    vec2 course=vBay.xy/vec2(.245,.093);
    course.x+=.5*mod(floor(course.y),2.);
    float mortar=1.-smoothstep(.014,.082,border(fract(course)));
    // Each brick its own shade, but only while a brick is bigger than a pixel: beyond that it sparkles.
    vec2 brickPx=fwidth(vBay.xy)/vec2(.245,.093);
    base=mix(base*(.76+.44*mix(speck(floor(course)),.5,smoothstep(.25,.7,max(brickPx.x,brickPx.y)))),vec3(.36,.285,.215),.6*mortar*detail);
    gFacadeBump=-.016*mortar*detail;
    gFacadeRough=mix(.81,.96,mortar*detail);
  } else if(factory||style==5.) {
    float rib=sin(vBay.x*6.7*6.2831853);
    base*=1.-detail*.24*edgeLine(fract(vBay.x*6.7)-.5,.035,.19)+detail*.04*rib;
    gFacadeBump=.018*rib*detail;
    gFacadeRough=mix(.54,.84,smoothstep(.45,.8,grit.g));
  }
  if(style==8.){
    // Precast concrete panels slotted between posts.
    float slot=edgeLine(fract(vBay.y/.3)-.5,.03,.08)+1.2*edgeLine(fract(vBay.x/1.52)-.5,.05,.06);
    base*=1.-detail*.3*slot;
    gFacadeBump=-.02*min(slot,1.)*detail;
    gFacadeRough=.92;
  }
  base*=max(.24,.89+stain-.36*grit.b*detail);
  // Crisp kerb/pavement contact AO at base + warm subtle sky-bounce lift on upper storeys.
  base*=.44+.56*smoothstep(.06,style>6.5?.65:1.58,vBay.y+.4*(streak.g-.5));
  base*=mix(.92,1.08,smoothstep(.5,14.,vBay.y));
  if(style<4.5||matchbox) {
    // Stone lintels, vertical columns, metal floor spandrels.
    float cornice=edgeLine(f.y-.045,.03,px)*close;
    float pillar=edgeLine(f.x-.5,.43,px);
    base*=1.-.29*cornice+.12*(1.-pillar)*close;
    base*=1.-.31*close*edgeLine(f.y-.93,.018,px);
  }
  bool entry=cell.y==0.&&mod(cell.x+floor(seed*11.),home?4.:3.)==0.;
  bool shop=cell.y==0.&&(flats||office||factory||tower);
  // Matchbox township houses get few small windows and a door; suburban houses keep larger windows;
  // offices and flats get three mullion columns.
  vec2 lo=matchbox?vec2(.3,.4):home?vec2(.25,.32):flats?vec2(.15,.2):office?vec2(.12,.22):factory?vec2(.06,.62):vec2(.012,.035);
  vec2 hi=matchbox?vec2(.7,.68):home?vec2(.75,.78):flats?vec2(.85,.9):office?vec2(.88,.8):factory?vec2(.94,.87):vec2(.988,.965);
  if(shop){
    lo=vec2(.065,.02);
    hi=vec2(.935,factory?.73:2.5/size.y);
    base*=vec3(.44,.49,.56);
  }
  if(home&&entry){lo=vec2(.36,.02);hi=vec2(.65,.74);}
  vec2 pane=(f-lo)/(hi-lo);
  float edge=border(pane);
  float has=((style<4.5||matchbox)&&(entry||!home||r>(matchbox?.34:.22)))?1.:0.;
  float win=smoothstep(.0,.012+px,edge)*has;
  float frame=edgeLine(edge,.026,px)*has;
  float verticalBars=edgeLine(fract(pane.x*(shop?4.:(flats||office)?3.:2.))-.5,.022,px);
  float mullion=max(verticalBars,edgeLine(pane.y-.77,.009,px));
  float opacity=1.-smoothstep(.13,.46,px);
  vec3 glass=tower?mix(vec3(.026,.042,.054),vec3(.095,.125,.145),r*r):mix(vec3(.026,.036,.042),vec3(.12,.135,.142),r*r);
  float blind=step(.73,r)*smoothstep(.25,.31,pane.y)*close;
  glass=mix(glass,vec3(.34,.32,.28)*(.92+.08*detail*sin(pane.y*140.)),blind*.65);
  // Net curtains and drawn curtains in homes and flats.
  float drape=(home||flats)?step(.3,r)*step(r,.62)*close:0.;
  vec3 cloth=mix(vec3(.5,.47,.41),vec3(.36,.2,.16),step(.52,r))*(.82+.18*sin(pane.x*46.+r*40.));
  glass=mix(glass,cloth,drape*(.38+.3*step(.52,r))*smoothstep(.04,.1,min(pane.x,1.-pane.x)));
  glass*=.52+.48*smoothstep(.02,.16,edge);
  float shade=has*close*edgeLine(pane.y-.99,.07,.14)*step(-.05,pane.x)*step(pane.x,1.05);
  base*=1.-.36*shade;
  vec3 wall=mix(base,glass,win);
  float barMask=close*max(frame,win*mullion);
  wall=mix(wall,vec3(.062,.064,.062),barMask);
  float clear=win*(1.-close*mullion)*(1.-blind*.65);
  gFacadeRough=mix(gFacadeRough,.52,barMask);
  if(shop&&(r<.39)&&!entry){
    float slat=fract(vBay.y*11.5);
    vec3 steel=mix(vec3(.12,.15,.18),vec3(.34,.31,.28),seed);
    steel*=.83+stain-.31*detail*edgeLine(slat-.15,.05,.13);
    steel*=.55+.45*smoothstep(.0,.18,edge);
    wall=mix(wall,steel,win);
    gFacadeRough=mix(gFacadeRough,.44,win);
    clear=0.;
  }
  if(home&&entry){
    wall=mix(wall,vec3(.118,.057,.029)*(.77+.25*pane.y),win);
    gFacadeRough=mix(gFacadeRough,.68,win);
    clear=0.;
  }
  if(flats&&cell.y>0.&&mod(cell.x+floor(seed*8.),3.)==0.){
    // Cast shadow beneath projecting slab and painted balcony railings.
    float span=step(.06,f.x)*step(f.x,.94);
    float rail=edgeLine(f.y-.37,.013,px)+step(f.y,.37)*edgeLine(fract(f.x*13.)-.5,.065,.078)*detail;
    float deck=edgeLine(f.y-.095,.036,px);
    float bars=span*close*clamp(rail+deck,0.,1.);
    wall=mix(wall,mix(vec3(.04,.046,.048),base*.94,deck),bars);
    wall*=1.-.45*span*close*(1.-smoothstep(.02,.08,f.y));
    clear*=1.-bars;
  }
  diffuseColor.rgb=mix(mix(base,glass,has*.42),wall,opacity);
  gWindow=clear*opacity;
  gPaneJitter=(speck(cell*1.7+seed*512.)-.5)*(tower?.055:.025);
  // Without power (powermap.js) a few buildings run a generator; in the others there is a candle here and there.
  float mains=max(vPower,max(step(.96,fract(seed*37.7)),.3*step(.92,fract(r*13.7))));
  gLit=clear*opacity*step(mix(.97,.66,uNight),r)*uNight*uLights*mains;
  gShopGlow=(shop&&!entry?clear*opacity*step(.24,r)*uNight*uLights*mains*.55:0.);
`
const reflection=/* glsl */ `
  // Analytic sky and distant skyline blocks, with per-pane glass warp for architectural curtain walls.
  vec3 eye=normalize(vViewPosition);
  vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
  ray.y+=gPaneJitter;
  ray=normalize(ray);
  float fresnel=.12+.82*pow(max(1.-clamp(dot(normal,eye),0.,1.),0.),4.4);
  float azimuth=atan(ray.x,ray.z)*21.+gPaneJitter*12.;
  float skyline=.015+.19*speck(vec2(floor(azimuth),2.));
  vec3 tint=mix(mix(vec3(.02,.03,.044),uSkyTint*vec3(.34,.31,.27)*(.7+.6*speck(vec2(floor(azimuth),5.))),1.-uNight),uSkyTint*vec3(.8,.89,1.),smoothstep(skyline-.03,skyline+.05,ray.y));
  tint*=1.-.4*smoothstep(.05,.6,ray.y);
  // Bright horizon haze band reflected in curtain-wall glass without blowing out daylight facades.
  tint+=uSkyTint*.38*(1.-uNight)*smoothstep(skyline,skyline+.05,ray.y)*(1.-smoothstep(.1,.45,ray.y));
  totalEmissiveRadiance += tint*gWindow*fresnel*(1.-gLit);
  vec3 winWarm=mix(vec3(1.18,.66,.24),vec3(.66,.78,.95),step(.68,r));
  totalEmissiveRadiance += gLit*winWarm*(.12+.28*fract(r*7.31));
  totalEmissiveRadiance += gShopGlow*vec3(1.05,.72,.38)*.32;
`

// neon: the night-sign module (neon.js), or null. It adds sign light and reflections to the ground.
export function applySurfaces(scene,materials,uniforms,neon=null,{anisotropy=8}={}){
  const patina=detailTexture(512,anisotropy), turf=turfTexture(512,anisotropy)
  const shared={uPatina:{value:patina},uTurf:{value:turf},uSkyTint:{value:scene.fog?.color??new THREE.Color(.6,.72,.9)},uLights:{value:1},...power.uniforms,...uniforms}
  const effects={walls:facade,paving,roads:road,land:earth('.55'),roofs:roof,ground:earth('1.')}
  for(const [name,material] of Object.entries(materials)){
    const walls=name==='walls',paved=name==='paving'
    const worn=paved||name==='roads'
    const varyings=walls?'varying vec4 vBay;':paved?'varying vec2 vPave;':worn?'varying vec4 vWear;':''
    material.customProgramCacheKey=()=> 'kassie-'+name+(neon?.on?'-neon':'')
    material.onBeforeCompile=s=>{
      Object.assign(s.uniforms,shared)
      s.vertexShader=s.vertexShader.replace('#include <common>',
        '#include <common>\nvarying vec3 vSurface;'+varyings+(walls?POWER_VERTEX+'\nvarying float vPower;attribute vec4 bay;':worn?'attribute vec4 wear;':''))
        // Where roots lift the surface (city.js bend) the light must follow its slope.
        .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>'+(worn?'\nobjectNormal=normalize(objectNormal-vec3(wear.z,0.,wear.w)*.01);':''))
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvSurface=(modelMatrix*vec4(position,1.)).xyz;'+(walls?'vBay=bay;vPower=powerAt(vSurface.xz);':paved?'vPave=uv;':worn?'vWear=wear;':''))
      s.fragmentShader=s.fragmentShader.replace('#include <common>',
        '#include <common>\n'+helpers+varyings+(walls?'varying float vPower; float gWindow; float gLit; float gShopGlow; float gPaneJitter; float gFacadeBump; float gFacadeRough;':''))
        .replace('#include <color_fragment>','#include <color_fragment>\n'+effects[name])
      if(walls)s.fragmentShader=s.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(gFacadeRough,.078,gWindow);')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n{ vec3 wdpx=dFdx(-vViewPosition), wdpy=dFdy(-vViewPosition); vec3 wr1=cross(wdpy,normal), wr2=cross(normal,wdpx); float wdet=dot(wdpx,wr1); if(abs(wdet)>1e-6){ vec3 wgrad=sign(wdet)*(dFdx(gFacadeBump)*wr1+dFdy(gFacadeBump)*wr2); normal=normalize(abs(wdet)*normal-wgrad); } }')
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+reflection)
      if(paved)s.fragmentShader=s.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,mix(.24,.88,uSnow),max(gPaveWet,uSnow));')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n{ vec3 pdpx=dFdx(-vViewPosition), pdpy=dFdy(-vViewPosition); vec3 pr1=cross(pdpy,normal), pr2=cross(normal,pdpx); float pdet=dot(pdpx,pr1); if(abs(pdet)>1e-6){ vec3 pgrad=sign(pdet)*(dFdx(gPaveBump)*pr1+dFdy(gPaveBump)*pr2); normal=normalize(abs(pdet)*normal-pgrad); } }')
      if(name==='roofs')s.fragmentShader=s.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(gRoofRough,.9,uSnow*.85);')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n{ vec3 fdpx=dFdx(-vViewPosition), fdpy=dFdy(-vViewPosition); vec3 fr1=cross(fdpy,normal), fr2=cross(normal,fdpx); float fdet=dot(fdpx,fr1); if(abs(fdet)>1e-6){ vec3 fgrad=sign(fdet)*(dFdx(gRoofBump)*fr1+dFdy(gRoofBump)*fr2); normal=normalize(abs(fdet)*normal-fgrad); } }')
      if(name==='roads')s.fragmentShader=s.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=gRoadRough;')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n{ vec3 rdpx=dFdx(-vViewPosition), rdpy=dFdy(-vViewPosition); vec3 rr1=cross(rdpy,normal), rr2=cross(normal,rdpx); float rdet=dot(rdpx,rr1); if(abs(rdet)>1e-6){ vec3 rgrad=sign(rdet)*(dFdx(roadBump)*rr1+dFdy(roadBump)*rr2); normal=normalize(abs(rdet)*normal-rgrad); } }')
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nfloat rFres=pow(max(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),0.),3.6); totalEmissiveRadiance+=uSkyTint*(pool*.68+oilSpot*.18*uWet)*(1.-uSnow)*rFres+diffuseColor.rgb*paint*(.09*uNight+.03*(1.-uNight)*uWet);')
      if(name==='land'||name==='ground')s.fragmentShader=s.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.62,uWet*(1.-uSnow)*.5);')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+relief)
      if(neon)(name==='roads'||name==='paving'?neon.road(s):name==='land'||name==='ground'?neon.lit(s):0)
    }
  }
  return ()=>{patina.dispose();turf.dispose()}
}
