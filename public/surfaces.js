// One deterministic, tileable detail texture serves the entire city. Linear channels:
// gravel, weathering, tar fractures, fine pigment variation. Mipmaps remove distant sparkle.
import * as THREE from './three.module.min.js'
import { rng } from './roam.js'

export function detailTexture(size=512) {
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
  for(let i=0;i<tone.length;i++){
    bytes[i*4]=random()*256
    bytes[i*4+1]=Math.min(255,Math.max(0,128+tone[i]*320))
    bytes[i*4+3]=random()*256
  }
  // Branching, imperfect crack lines, wrapping at texture boundaries.
  const mark=(x,y,steps,angle,branch)=>{
    for(let i=0;i<steps;i++){
      const j=4*(((Math.floor(x)+size)%size)+size*((Math.floor(y)+size)%size))+2
      bytes[j]=Math.max(bytes[j],(branch?120:205)+random()*48)
      angle+=(random()-.5)*.9
      x+=Math.cos(angle); y+=Math.sin(angle)
      if(!branch&&random()<.025)mark(x,y,12+random()*31,angle+1.15,true)
    }
  }
  for(let i=0;i<18;i++)mark(random()*size,random()*size,40+random()*110,random()*6.28,false)
  const tex=new THREE.DataTexture(bytes,size,size)
  tex.generateMipmaps=true
  tex.minFilter=THREE.LinearMipmapLinearFilter
  tex.magFilter=THREE.LinearFilter
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping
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
export function turfTexture(size = 512) {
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
  tex.anisotropy = 8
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
  if (p.x>=0.) {
    vec4 dirt=texture2D(uPatina,vSurface.xz*.19);
    float aa=max(.002,max(fwidth(p.x),fwidth(p.y)));
    float nearDetail=1.-smoothstep(.04,.21,aa);
    bool kerb=p.x<.21;
    bool brick=diffuseColor.r>diffuseColor.b*1.3;
    vec2 scale=kerb?vec2(.21,1.):brick?vec2(.21,.105):vec2(.99,1.15);
    vec2 uv=(p-vec2(kerb?0.:.21,0.))/scale;
    if(brick&&!kerb)uv.x+=mod(floor(uv.y),2.)*.5;
    float gap=border(fract(uv));
    float seam=1.-smoothstep(.003,.008+aa,gap*min(scale.x,scale.y));
    float tint=speck(floor(uv));
    if(kerb){
      diffuseColor.rgb=vec3(.48,.45,.39);
      diffuseColor.rgb*=.42+.58*smoothstep(.04,.07,p.x)+.24*edgeLine(p.x-.07,.012,aa);
    }
    diffuseColor.rgb*=(.66+.24*tint+.28*(dirt.r-.5)+.4*(dirt.g-.5));
    diffuseColor.rgb*=1.-nearDetail*(.58*seam+.26*dirt.b);
    // Subtle gutter darkening right alongside the kerb edge.
    diffuseColor.rgb*=.64+.36*smoothstep(0.,.42,p.x);
  }
  // Settled snow on the paving and margins, patchy with the ground's own variation.
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.79,.82,.87),uSnow*.8*(.65+.35*speck(floor(vSurface.xz*.45))));
`
const road = /* glsl */ `
  vec4 tar=texture2D(uPatina,vSurface.xz*.098);
  vec4 stone=texture2D(uPatina,vSurface.xz*.53);
  float flecks=stone.r-.5;
  float paint=smoothstep(.14,.45,diffuseColor.r);
  float chips=smoothstep(.63,.86,stone.g*.7+stone.a*.3);
  float grit=.37*flecks+.37*(tar.g-.5)+.21*(stone.g-.5);
  diffuseColor.rgb*=max(.14,1.+grit-.54*tar.b-.84*paint*chips);
  float bare=1.-paint;
  // Repairs: irregular fresh patches, the odd pothole down to the gravel, and manhole covers.
  vec2 pc=vSurface.xz/vec2(13.,9.), pid=floor(pc);
  float pr=speck(pid+7.);
  vec2 pf=(fract(pc)-vec2(.25+.5*speck(pid+3.),.25+.5*speck(pid+5.)))*vec2(13.,9.);
  float pd=length(pf*vec2(.55+.6*speck(pid+11.),1.))+1.1*(tar.g-.5);
  float mend=step(.8,pr)*(1.-smoothstep(1.1+1.6*pr,1.22+1.6*pr,pd));
  diffuseColor.rgb*=1.-bare*mend*(.2+.18*stone.g);
  float hole=step(pr,.07)*(1.-smoothstep(.2+2.*pr,.34+2.*pr,pd));
  float rim=step(pr,.07)*(1.-smoothstep(.34+2.*pr,.62+2.*pr,pd))-hole;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.04,.036)+.1*stone.a*vec3(.5,.45,.38),bare*hole);
  diffuseColor.rgb*=1.+.5*bare*rim*stone.a;
  vec2 mc=vSurface.xz/31., mid=floor(mc);
  vec2 mf=(fract(mc)-.5)*31.-(vec2(speck(mid),speck(mid+9.))-.5)*20.;
  float cover=step(.62,speck(mid+2.))*(1.-smoothstep(.33,.36,length(mf)));
  float tread=step(.5,fract(mf.x*6.))*step(.5,fract(mf.y*6.));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.066,.06)*(.75+.5*tread)+.05*edgeLine(length(mf)-.3,.02,.02),bare*cover);
  float pool=clamp(smoothstep(.4,.76,tar.g+.18*(stone.g-.5))+hole,0.,1.)*uWet;
  float roadFar=length(vViewPosition);
  float roadNear=1.-smoothstep(10.,55.,roadFar);
  float roadBump=((stone.r-.5)*.018*bare+(tar.g-.5)*.01-tar.b*.034*bare-hole*.06)*roadNear*(1.-pool*.88)*(1.-uSnow*.8);
  // Sealed glossy tar snakes along cracks and faint retro-reflective lift on thermoplastic lane paint.
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.032,.034,.038),bare*smoothstep(.55,.88,tar.b)*.65);
  float trackSheen=bare*smoothstep(.46,.72,stone.g)*0.12*(1.-uSnow);
  diffuseColor.rgb*=1.-.38*pool;
  // Settled snow lies patchy on the tar, thinner over the paint (the markings slush through first).
  float drift=smoothstep(.3,.78,tar.g*.55+stone.g*.45);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.8,.84,.9),uSnow*(.62+.33*drift)*(1.-.3*paint));
`
const roof = /* glsl */ `
  vec4 dust=texture2D(uPatina,vSurface.xz*.074);
  float detail=1.-smoothstep(.025,.3,length(fwidth(vSurface.xz)));
  float rib=fract(4.*vSurface.x);
  float gap=edgeLine(rib-.5,.04,.09)+edgeLine(fract(1.88*vSurface.z)-.5,.015,.04);
  diffuseColor.rgb*=.76+.45*(dust.g-.5)+dust.r*.19-.13*gap*detail;
  // Rust and water staining gather in patches and run down the sheets.
  float rust=smoothstep(.52,.78,dust.g*.55+texture2D(uPatina,vSurface.xz*vec2(.31,.045)).g*.45);
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.08,.7,.47),.42*rust*step(diffuseColor.b,diffuseColor.r*1.15));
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
    vec3 grad=sign(det)*(dFdx(earthBump)*r1+dFdy(earthBump)*r2);
    normal=normalize(abs(det)*normal-grad);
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
  float stain=.55*(grit.g-.5)+.38*(streak.g-.5)+.17*(grit.r-.5);
  vec3 base=diffuseColor.rgb;
  bool brick=(home&&seed<.42)||(flats&&seed<.3)||style==7.;
  if(brick){
    vec2 course=vBay.xy/vec2(.245,.093);
    course.x+=.5*mod(floor(course.y),2.);
    float mortar=1.-smoothstep(.014,.082,border(fract(course)));
    base=mix(base*(.78+.41*speck(floor(course))),vec3(.36,.28,.21),.58*mortar*detail);
  } else if(factory||style==5.) {
    base*=1.-detail*.23*edgeLine(fract(vBay.x*6.7)-.5,.035,.19);
  }
  if(style==8.){
    // Precast concrete panels slotted between posts.
    base*=1.-detail*(.3*edgeLine(fract(vBay.y/.3)-.5,.03,.08)+.36*edgeLine(fract(vBay.x/1.52)-.5,.05,.06));
  }
  base*=max(.25,.89+stain-.35*grit.b*detail);
  base*=.48+.52*smoothstep(.08,style>6.5?.6:1.46,vBay.y+.43*(streak.g-.5));
  if(style<4.5||matchbox) {
    // Stone lintels, vertical columns, metal floor spandrels.
    float cornice=edgeLine(f.y-.045,.03,px)*close;
    float pillar=edgeLine(f.x-.5,.43,px);
    base*=1.-.27*cornice+.11*(1.-pillar)*close;
    base*=1.-.29*close*edgeLine(f.y-.93,.018,px);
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
  vec3 glass=mix(vec3(.022,.051,.068),vec3(.114,.145,.168),r*r);
  float blind=step(.73,r)*smoothstep(.25,.31,pane.y)*close;
  glass=mix(glass,vec3(.34,.32,.28)*(.92+.08*detail*sin(pane.y*140.)),blind*.65);
  // Net curtains and drawn curtains in homes and flats.
  float drape=(home||flats)?step(.3,r)*step(r,.62)*close:0.;
  vec3 cloth=mix(vec3(.5,.47,.41),vec3(.36,.2,.16),step(.52,r))*(.82+.18*sin(pane.x*46.+r*40.));
  glass=mix(glass,cloth,drape*(.38+.3*step(.52,r))*smoothstep(.04,.1,min(pane.x,1.-pane.x)));
  glass*=.54+.46*smoothstep(.02,.16,edge);
  float shade=has*close*edgeLine(pane.y-.99,.07,.14)*step(-.05,pane.x)*step(pane.x,1.05);
  base*=1.-.34*shade;
  vec3 wall=mix(base,glass,win);
  wall=mix(wall,vec3(.067,.066,.061),close*max(frame,win*mullion));
  float clear=win*(1.-close*mullion)*(1.-blind*.65);
  if(shop&&(r<.39)&&!entry){
    float slat=fract(vBay.y*11.5);
    vec3 steel=mix(vec3(.12,.15,.18),vec3(.34,.31,.28),seed);
    steel*=.83+stain-.31*detail*edgeLine(slat-.15,.05,.13);
    steel*=.55+.45*smoothstep(.0,.18,edge);
    wall=mix(wall,steel,win);
    clear=0.;
  }
  if(home&&entry){
    wall=mix(wall,vec3(.118,.057,.029)*(.77+.25*pane.y),win);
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
  gLit=clear*opacity*step(mix(.97,.68,uNight),r)*uNight*uLights;
`
const reflection=/* glsl */ `
  // Analytic sky and stylised distant blocks, sampled along the reflected view ray.
  vec3 eye=normalize(vViewPosition);
  vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
  float fresnel=.24+.66*pow(1.-clamp(dot(normal,eye),0.,1.),4.);
  float azimuth=atan(ray.x,ray.z)*21.;
  float skyline=.015+.19*speck(vec2(floor(azimuth),2.));
  vec3 tint=mix(vec3(.023,.034,.048),uSkyTint*vec3(.69,.81,1.),smoothstep(skyline-.02,skyline+.025,ray.y));
  tint*=1.-.42*smoothstep(.05,.6,ray.y);
  // A band of bright haze just above the roofline is what daylight glass mostly shows.
  tint+=uSkyTint*.35*(1.-uNight)*smoothstep(skyline,skyline+.05,ray.y)*(1.-smoothstep(.1,.45,ray.y));
  totalEmissiveRadiance += tint*gWindow*fresnel*(1.-gLit);
  totalEmissiveRadiance += gLit*mix(vec3(1.12,.62,.22),vec3(.64,.76,.93),step(.65,r))*(.1+.26*fract(r*7.31));
`

// neon: the night-sign module (neon.js), or null. It adds sign light and reflections to the ground.
export function applySurfaces(scene,materials,uniforms,neon=null){
  const patina=detailTexture(), turf=turfTexture()
  const shared={uPatina:{value:patina},uTurf:{value:turf},uSkyTint:{value:scene.fog?.color??new THREE.Color(.6,.72,.9)},uLights:{value:1},...uniforms}
  const effects={walls:facade,paving,roads:road,land:earth('.55'),roofs:roof,ground:earth('1.')}
  for(const [name,material] of Object.entries(materials)){
    const walls=name==='walls',paved=name==='paving'
    const varyings=walls?'varying vec4 vBay;':paved?'varying vec2 vPave;':''
    material.customProgramCacheKey=()=> 'kassie-'+name+(neon?.on?'-neon':'')
    material.onBeforeCompile=s=>{
      Object.assign(s.uniforms,shared)
      s.vertexShader=s.vertexShader.replace('#include <common>',
        '#include <common>\nvarying vec3 vSurface;'+varyings+(walls?'attribute vec4 bay;':''))
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvSurface=(modelMatrix*vec4(position,1.)).xyz;'+(walls?'vBay=bay;':paved?'vPave=uv;':''))
      s.fragmentShader=s.fragmentShader.replace('#include <common>',
        '#include <common>\n'+helpers+varyings+(walls?'float gWindow; float gLit;':''))
        .replace('#include <color_fragment>','#include <color_fragment>\n'+effects[name])
      if(walls)s.fragmentShader=s.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.105,gWindow);')
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+reflection)
      if(name==='roads')s.fragmentShader=s.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,mix(.52,.055,pool),max(pool,trackSheen*2.8));')
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n{ vec3 rdpx=dFdx(-vViewPosition), rdpy=dFdy(-vViewPosition); vec3 rr1=cross(rdpy,normal), rr2=cross(normal,rdpx); float rdet=dot(rdpx,rr1); vec3 rgrad=sign(rdet)*(dFdx(roadBump)*rr1+dFdy(roadBump)*rr2); normal=normalize(abs(rdet)*normal-rgrad); }')
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\nfloat rFres=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.2); totalEmissiveRadiance+=uSkyTint*(pool*.62+trackSheen*.35)*rFres+diffuseColor.rgb*paint*uNight*.08;')
      if(name==='land'||name==='ground')s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+relief)
      if(neon)(name==='roads'||name==='paving'?neon.road(s):name==='land'||name==='ground'?neon.lit(s):0)
    }
  }
  return ()=>{patina.dispose();turf.dispose()}
}
