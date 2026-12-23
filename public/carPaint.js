// Car finish: a clear coat over the paint and glass that mirrors the sky, the sun and, where the
// neon pack is running, the signs along the street. One extra lobe on a MeshStandardMaterial; no
// extra draw calls, textures or passes.
//
//   lacquer(material)                   every face of the mesh is paintwork
//   lacquer(material, { glass: true })  every face is glass
//   lacquer(material, { mixed: true })  faces say what they are in a 'coat' attribute: 0 trim,
//                                       1 paint, 2 glass (see coats() and COAT below)
//   lacquer(material, { mixed: true, finish: { strength, pearl, trim: [roughness, metalness] } })
//                                       a special paint: the material's own roughness and
//                                       metalness then apply to painted faces only and trim
//                                       gets the pair given; strength scales the lacquer on
//                                       the paint (0.1 matt, 1 gloss, 2.6 chrome) and pearl
//                                       (0..1) shifts its colour with the angle of view
//   finish.hook = neon.paint            optional, before the first car is built: paint then also
//                                       picks up the nearest neon signs
//   lacquer(material, { dirt })         how dusty the car is, 0 clean to 1 filthy (default 0.5):
//                                       Highveld dust and road spray, thickest at the sills,
//                                       settled lighter on the roof and bonnet, in uneven streaks;
//                                       it dulls the paint and the lacquer. Each car drawn from an
//                                       instanced mesh gets its own share of it. Glass is wiped.
//   lacquer(material, { dent })         crash damage (impacts.js dents): dent = dentUniforms(), one
//                                       set per car shared by all its materials. Panels crumple
//                                       in the vertex shader, with their normals bent to match,
//                                       and scuff to primer where they fold; glass crazes round
//                                       the blow and side and rear glass falls out of its frame
//                                       when the hit is hard. The windscreen is laminated and stays.
//   lacquer(material, { dentInstanced: true })  the same, read per instance from the attributes
//                                       instanceDent and instanceDentAt (vec4 each: front, rear,
//                                       left, right), which the geometry must then carry.
//   dentable(material, dent)            moves another material's faces with the panels (lamps,
//                                       plates, decals) so nothing floats off a dented car.
//
// The grime reads the mesh's own height: y = 0 is the ground under the wheels. The dents read
// the car's own frame: nose towards −z, right +x; dentUniforms().uDentBox gives its size.
import * as THREE from './three.module.min.js'

export const COAT = { trim: 0, paint: 1, glass: 2 }
// glow: how strongly underglow shows, 1 in the dark. The world turns it down by day (sunlight on the
// road is thousands of times brighter than an LED strip).
export const finish = { hook: null, gain: 1, glow: 1 }

const VERTEX_PARS = /* glsl */ `
#ifdef COAT_MIXED
attribute float coat;
#endif
varying float vCoat;
varying vec3 vGrimeP;
varying float vGrimeUp;
varying float vGrimeSeed;`
// ---- crash damage ---------------------------------------------------------------------------
// dentOffset(p): how far a point of the car moves for the dents. uDentBox: half width, half length,
// height and the middle along z of the body. Crumple zones fold back over up to a metre and lift
// the bonnet or boot lid in a ridge behind the crush; doors give most at the belt, little at the
// sill and the roof rail. Wrinkles are value noise in the car's own frame, so they stay put.
const DENT_PARS = /* glsl */ `
#ifdef DENT_INSTANCED
attribute vec4 instanceDent;
attribute vec4 instanceDentAt;
#else
uniform vec4 uDent;
uniform vec4 uDentAt;
#endif
uniform vec4 uDentBox;
varying vec4 vDent;
varying vec4 vDentAt;
varying vec3 vDentN;
varying float vDentK;
float dentHash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
float dentSq(float x) { return x * x; }
float dentNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0 + i.z * 113.0;
  return mix(mix(mix(dentHash(n), dentHash(n + 1.0), f.x), mix(dentHash(n + 57.0), dentHash(n + 58.0), f.x), f.y),
             mix(mix(dentHash(n + 113.0), dentHash(n + 114.0), f.x), mix(dentHash(n + 170.0), dentHash(n + 171.0), f.x), f.y), f.z);
}
vec3 dentOffset(vec3 p, vec4 dent, vec4 at) {
  vec3 d = vec3(0.0);
  float hw = uDentBox.x, hl = uDentBox.y, ht = uDentBox.z, zc = p.z - uDentBox.w;
  vec3 wrinkle = vec3(dentNoise(p * 6.0), dentNoise(p * 6.0 + 7.3), dentNoise(p * 13.0 + 2.1)) - 0.5;
  float lid = smoothstep(0.45 * ht, 0.62 * ht, p.y) * (1.0 - smoothstep(0.75 * ht, 0.9 * ht, p.y));
  float low = 1.0 - smoothstep(0.15, 0.5, p.y);
  if (dent.x > 0.0) {
    float reach = 0.3 + 0.95 * dent.x;
    float t = clamp(1.0 - (zc + hl) / reach, 0.0, 1.0);
    float across = exp(-dentSq((p.x / hw - at.x) / (0.55 + 0.8 * dent.x)));
    float k = dent.x * t * t * across;
    d.z += 0.68 * k;
    d.x -= 0.16 * k * sign(p.x) * smoothstep(0.45, 0.95, abs(p.x) / hw);
    // The bonnet folds up in a peak behind the crush, sharpest across its middle.
    float fold = clamp((zc + hl) / (reach * 1.7), 0.0, 1.0);
    d.y += 0.22 * dent.x * lid * across * pow(sin(3.1416 * fold), 3.0);
    d.y -= 0.1 * k * low;
    d += wrinkle * 0.13 * k;
  }
  if (dent.y > 0.0) {
    float reach = 0.3 + 0.8 * dent.y;
    float t = clamp(1.0 - (hl - zc) / reach, 0.0, 1.0);
    float across = exp(-dentSq((p.x / hw - at.y) / (0.55 + 0.8 * dent.y)));
    float k = dent.y * t * t * across;
    d.z -= 0.58 * k;
    d.x -= 0.12 * k * sign(p.x) * smoothstep(0.45, 0.95, abs(p.x) / hw);
    float fold = clamp((hl - zc) / (reach * 1.7), 0.0, 1.0);
    d.y += 0.16 * dent.y * lid * across * pow(sin(3.1416 * fold), 3.0);
    d.y -= 0.1 * k * low;
    d += wrinkle * 0.12 * k;
  }
  float along = -zc / hl;
  float band = smoothstep(0.12, 0.32, p.y) * (1.0 - 0.8 * smoothstep(0.62 * ht, 0.9 * ht, p.y));
  // A side blow: a deep, round-bottomed hollow where the nose went in, its rim folded in a crease.
  if (dent.z > 0.0) {
    float t = clamp(1.0 - (p.x + hw) / (0.15 + 0.8 * dent.z), 0.0, 1.0);
    float k = dent.z * sqrt(t) * exp(-dentSq((along - at.z) / (0.22 + 0.32 * dent.z))) * band;
    d.x += 0.55 * k;
    d.y -= 0.05 * k * sin(p.y * 9.0);
    d += wrinkle * 0.11 * k;
  }
  if (dent.w > 0.0) {
    float t = clamp(1.0 - (hw - p.x) / (0.15 + 0.8 * dent.w), 0.0, 1.0);
    float k = dent.w * sqrt(t) * exp(-dentSq((along - at.w) / (0.22 + 0.32 * dent.w))) * band;
    d.x -= 0.55 * k;
    d.y -= 0.05 * k * sin(p.y * 9.0);
    d += wrinkle * 0.11 * k;
  }
  return d;
}`
// After the grime has read the undented shape. With DENT_NORMALS the normal is bent by the
// offset's slope (first order: n − Gᵀn), so the folds catch the light.
const DENT_VERTEX = /* glsl */ `
{
#ifdef DENT_INSTANCED
  vec4 dentNow = instanceDent, dentWhere = instanceDentAt;
#else
  vec4 dentNow = uDent, dentWhere = uDentAt;
#endif
  vDent = dentNow;
  vDentAt = dentWhere;
#ifdef DENT_NORMALS
  vDentN = objectNormal;
#else
  vDentN = vec3(0.0, 1.0, 0.0);
#endif
  vDentK = 0.0;
  if (dot(dentNow, vec4(1.0)) > 0.001) {
    vec3 dentP = transformed;
    vec3 dent0 = dentOffset(dentP, dentNow, dentWhere);
    transformed += dent0;
#if defined(DENT_NORMALS) && !defined(FLAT_SHADED)
    const float dentE = 0.035;
    vec3 gx = (dentOffset(dentP + vec3(dentE, 0.0, 0.0), dentNow, dentWhere) - dent0) / dentE;
    vec3 gy = (dentOffset(dentP + vec3(0.0, dentE, 0.0), dentNow, dentWhere) - dent0) / dentE;
    vec3 gz = (dentOffset(dentP + vec3(0.0, 0.0, dentE), dentNow, dentWhere) - dent0) / dentE;
    vec3 dentNrm = objectNormal - vec3(dot(gx, objectNormal), dot(gy, objectNormal), dot(gz, objectNormal));
    // How sharply the panel bends here: paint cracks along the folds, not across the whole dent.
    vDentK = clamp(length(normalize(dentNrm) - normalize(objectNormal)) * 1.6, 0.0, 1.0);
  #ifdef USE_INSTANCING
    dentNrm = mat3(instanceMatrix) * dentNrm;
  #endif
    dentNrm = normalMatrix * dentNrm;
  #ifdef FLIP_SIDED
    dentNrm = -dentNrm;
  #endif
    vNormal = normalize(dentNrm);
#endif
  }
}`
// Fragment side: paint scuffed to grey primer and bare steel where it folded, and glass crazed in
// the pane the blow came through. Tempered side and rear glass falls out when the hit is hard.
const DENT_FRAGMENT_PARS = /* glsl */ `
uniform vec4 uDentBox;
uniform vec4 uDentGlass;
varying vec4 vDent;
varying vec4 vDentAt;
varying vec3 vDentN;
varying float vDentK;
float coatCrack;
float dentSq(float x) { return x * x; }
vec2 dentCell(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = vec2(coatHash(dot(i + g, vec2(1.0, 57.0))), coatHash(dot(i + g, vec2(1.0, 57.0)) + 13.7));
      float d = length(g + o - f);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
  return vec2(d1, d2);
}`
const DENT_FRAGMENT = /* glsl */ `
coatCrack = 0.0;
if (dot(vDent, vec4(1.0)) + uDentGlass.x + uDentGlass.y > 0.01) {
  float dentGlass = saturate(vCoat - 1.0);
  if (dentGlass > 0.5) {
    float hl = uDentBox.y, along = -(vGrimeP.z - uDentBox.w) / hl;
    vec3 n = normalize(vDentN);
    float hit = vDent.x * (1.0 - smoothstep(-0.55, -0.2, n.z)) * smoothstep(0.25, 0.6, vDent.x)
      + vDent.y * smoothstep(0.2, 0.55, n.z) * smoothstep(0.25, 0.6, vDent.y)
      + vDent.z * (1.0 - smoothstep(-0.75, -0.4, n.x)) * exp(-dentSq((along - vDentAt.z) / 0.55))
      + vDent.w * smoothstep(0.4, 0.75, n.x) * exp(-dentSq((along - vDentAt.w) / 0.55))
      // A window smashed on its own (a smash-and-grab, a bent door): the front door's glass.
      + uDentGlass.x * 0.65 * (1.0 - smoothstep(-0.75, -0.4, n.x)) * exp(-dentSq((along - 0.12) / 0.45))
      + uDentGlass.y * 0.65 * smoothstep(0.4, 0.75, n.x) * exp(-dentSq((along - 0.12) / 0.45));
    hit = saturate(hit * 1.6);
    if (hit > 0.02) {
      vec2 pane = abs(n.x) > 0.5 ? vGrimeP.zy : vGrimeP.xy;
      vec2 c = dentCell(pane * mix(5.0, 14.0, hit));
      float line = 1.0 - smoothstep(0.0, 0.06, c.y - c.x);
      float frost = coatNoise(vec3(pane * 40.0, 1.0));
      coatCrack = saturate(line * hit * 1.4 + hit * hit * 0.35 * frost);
      // Side and rear glass is tempered: hit hard, it crumbles out and leaves the frame empty.
      bool tempered = abs(n.x) > 0.5 || n.z > 0.2;
      if (tempered && hit > 0.55 && coatNoise(vec3(pane * 9.0, 3.0)) < (hit - 0.55) * 2.6) discard;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.58, 0.62, 0.66), coatCrack * 0.85);
    }
  } else if (vDentK > 0.06) {
    // Paint cracked off the sharpest folds to grey primer, in small flakes, and bright scratches
    // run along the car where the other car's bumper dragged.
    float crease = smoothstep(0.1, 0.55, vDentK);
    float flake = smoothstep(0.58, 0.78, coatNoise(vGrimeP * vec3(60.0, 45.0, 60.0)) * 0.65 + crease * 0.4) * crease;
    float scratch = smoothstep(0.74, 0.92, coatNoise(vGrimeP * vec3(4.0, 170.0, 4.0))) * smoothstep(0.06, 0.3, vDentK);
    vec3 primer = vec3(0.32, 0.33, 0.32), steel = vec3(0.62, 0.63, 0.64);
    float paintOnly = min(vCoat, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, primer, flake * paintOnly * 0.9);
    diffuseColor.rgb = mix(diffuseColor.rgb, steel, scratch * paintOnly * 0.6);
    coatCrack = max(flake, scratch) * 0.7;
  }
}`

const VERTEX = /* glsl */ `
#ifdef COAT_MIXED
  vCoat = coat;
#else
  vCoat = COAT_ALL;
#endif
  vGrimeP = transformed;
  vGrimeUp = objectNormal.y;
#ifdef USE_INSTANCING
  vGrimeSeed = fract(sin(float(gl_InstanceID) * 12.9898 + 4.1) * 43758.5453);
#else
  vGrimeSeed = 0.5;
#endif`
const FRAGMENT_PARS = /* glsl */ `
uniform float uCoatGain;
uniform float uCoatNight;
uniform float uCoatProbe;
uniform float uGrime;
varying float vCoat;
varying vec3 vGrimeP;
varying float vGrimeUp;
varying float vGrimeSeed;
float coatGrime;
float coatHash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
float coatNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = i.x + i.y * 57.0 + i.z * 113.0;
  return mix(mix(mix(coatHash(n), coatHash(n + 1.0), f.x), mix(coatHash(n + 57.0), coatHash(n + 58.0), f.x), f.y),
             mix(mix(coatHash(n + 113.0), coatHash(n + 114.0), f.x), mix(coatHash(n + 170.0), coatHash(n + 171.0), f.x), f.y), f.z);
}
// What a car body mirrors in a city street: sky above a roofline of blocks, their lit windows
// and coloured signs after dark, and the dull road below. dir is a world direction. crisp is 1
// on an upright panel and falls to 0 on one that faces the sky: a roof or bonnet mirrors the
// street as a soft glow, never as a picture.
// Windows and signs are drawn only as finely as the screen can show them. Where the mirror
// turns faster than that (a rounded edge, a far-off car) each gives way to its average, so the
// panel keeps its brightness and does not sparkle.
vec3 coatStreet(vec3 dir, vec3 sky, float soft, float crisp) {
  float az = atan(dir.z, dir.x) * 7.0;
  float block = floor(az), along = fract(az);
  // The seam where the angle wraps round has a huge derivative: treat it as too fine to draw.
  float blocks = crisp * (1.0 - smoothstep(0.25, 0.8, fwidth(az)));
  float roof = 0.03 + 0.26 * coatHash(block) * step(0.3, coatHash(block + 40.0));
  roof *= smoothstep(0.0, 0.04, along) * smoothstep(1.0, 0.96, along);
  roof = mix(0.12, roof, blocks);
  float open = smoothstep(roof - soft, roof + soft, dir.y);
  float lum = dot(sky, vec3(0.3, 0.55, 0.15));
  vec3 wall = vec3(lum) * vec3(0.2, 0.2, 0.22);
  // Windows: a grid on each block, a share of them lit.
  vec2 pane = vec2(az * 9.0, dir.y * 70.0);
  vec2 grain = fwidth(pane);
  float panes = blocks * (1.0 - smoothstep(0.2, 0.55, max(grain.x, grain.y)));
  float lit = step(0.8, coatHash(floor(along * 9.0) + floor(pane.y) * 17.0 + block * 3.1)) * step(0.2, fract(along * 9.0)) * step(0.3, fract(pane.y));
  // One window in five is lit and glass is about half the wall: 0.11 of it glows on average.
  wall += mix(0.11, lit, panes) * vec3(1.0, 0.78, 0.45) * 0.32 * uCoatNight;
  // A sign band on some blocks.
  float band = step(0.62, coatHash(block + 7.0)) * smoothstep(0.03, 0.0, abs(dir.y - roof * 0.45) - 0.012);
  vec3 hue = 0.5 + 0.5 * cos(6.2832 * (coatHash(block + 3.0) + vec3(0.0, 0.33, 0.67)));
  wall += band * hue * hue * 2.6 * uCoatNight * blocks;
  vec3 road = vec3(lum) * 0.16 + wall * 0.25 * smoothstep(-0.5, 0.0, dir.y);
  return mix(road, mix(wall, sky, open), smoothstep(-soft, soft, dir.y));
}`
// Dust and spray over the colour, before the light: pale red-brown Highveld dust, in streaks that
// run along the car, heaviest low down and behind the wheels.
const GRIME = /* glsl */ `
{
  float grimeLow = 1.0 - smoothstep(0.12, 0.85, vGrimeP.y);
  float grimeTop = smoothstep(0.55, 0.95, vGrimeUp) * 0.3;
  float grimeN = coatNoise(vGrimeP * vec3(3.0, 11.0, 1.4)) * 0.7 + coatNoise(vGrimeP * vec3(9.0, 23.0, 5.0)) * 0.3;
  coatGrime = uGrime * (0.35 + 1.3 * vGrimeSeed) * max(grimeLow * (0.45 + 0.8 * grimeN), grimeTop * (0.5 + grimeN));
  coatGrime = clamp(coatGrime, 0.0, 0.85) * (1.0 - 0.7 * clamp(vCoat - 1.0, 0.0, 1.0));
  vec3 grimeDust = vec3(0.47, 0.41, 0.33) * (0.62 + 0.38 * dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)));
  diffuseColor.rgb = mix(diffuseColor.rgb, grimeDust, coatGrime * 0.62);
}`
// Dust is matt.
const DULL = /* glsl */ `
roughnessFactor = mix(roughnessFactor, 0.92, coatGrime * 0.85);
metalnessFactor *= 1.0 - coatGrime * 0.7;
roughnessFactor = mix(roughnessFactor, 0.7, coatCrack);`
// The base layer loses a little of what the lacquer reflects, as real paint does.
const FRAGMENT = /* glsl */ `
{
  float coatPaint = min(vCoat, 1.0), coatGlass = saturate(vCoat - 1.0);
  float coatWet = saturate((uCoatGain - 1.0) * 1.15);
  float coatDist = length(vViewPosition);
  // Uniform control-flow rain-bead derivatives (legal across all WebGL2/Metal/ANGLE drivers).
  vec3 coatBeadN = normal;
  if (uCoatGain > 1.08) {
    float bN = coatNoise(vGrimeP * 54.0);
    vec3 bDx = dFdx(vViewPosition), bDy = dFdy(vViewPosition);
    vec3 bR1 = cross(bDy, coatBeadN), bR2 = cross(coatBeadN, bDx);
    float bDet = dot(bDx, bR1);
    float beadFade = (1.0 - smoothstep(4.0, 12.0, coatDist)) * coatWet * (1.0 - smoothstep(0.55, 0.85, coatGrime)) * (0.35 + 0.65 * saturate(vGrimeUp));
    if (abs(bDet) > 1e-6 && beadFade > 0.005) {
      vec3 bGrad = sign(bDet) * (dFdx(bN) * bR1 + dFdy(bN) * bR2);
      coatBeadN = normalize(abs(bDet) * coatBeadN - bGrad * (0.045 * beadFade));
    }
  }
  if (coatPaint > 0.01) {
    vec3 coatN = coatBeadN;
    #ifdef COAT_STRENGTH
    float coatStr = float(COAT_STRENGTH);
    #else
    float coatStr = 1.0;
    #endif
    float coatEff = mix(coatStr, 1.0, coatGlass);
    float coatMatte = smoothstep(0.1, 0.55, coatEff);
    float coatNV = saturate(dot(coatN, geometryViewDir));
    // Dielectric Fresnel: low head-on (keeps dark/obsidian paint deep & rich), razor crisp at grazing angles.
    float coatF0 = mix(mix(0.045, 0.14, clamp(coatStr - 1.0, 0.0, 1.0)), 0.065, coatGlass);
    float coatF = coatF0 + (1.0 - coatF0) * pow(max(1.0 - coatNV, 0.0), mix(5.0, 4.8, coatGlass));
    // Deeper grounded sill, bumper valance & lower wheel-arch contact AO.
    float coatArch = 0.88 + 0.12 * smoothstep(0.0, 0.55, abs(vGrimeUp));
    float coatGroundAO = mix((0.68 + 0.32 * smoothstep(0.05, 0.5, vGrimeP.y)) * coatArch, 1.0, coatGlass);
    float coatGainEff = mix(0.28 + 0.72 * coatMatte, 1.0, coatGlass) * uCoatGain;
    float coatAmount = coatF * coatPaint * coatGainEff * (1.0 - 0.82 * coatGrime) * (1.0 - 0.75 * coatCrack);
    coatAmount *= coatEff;
    #ifdef COAT_PEARL
    // Pearl: the colour under the lacquer leans through the spectrum as the panel turns away.
    vec3 coatShift = 0.5 + 0.5 * cos(6.2832 * (coatNV * 0.9 + vec3(0.0, 0.33, 0.67)));
    float coatPearl = float(COAT_PEARL) * (1.0 - coatGlass);
    reflectedLight.directDiffuse *= mix(vec3(1.0), coatShift * 1.42, coatPearl);
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), coatShift * 1.42, coatPearl);
    #endif
    // Energy conservation clamped so wet chrome never drives diffuse negative.
    float coatDiffKeep = saturate(1.0 - 0.55 * min(coatAmount, 1.25)) * coatGroundAO;
    reflectedLight.directDiffuse *= coatDiffKeep;
    reflectedLight.indirectDiffuse *= coatDiffKeep;
    #ifdef USE_ENVMAP
    // Glass is optically sharp & subtly emerald-slate tinted; wet rain film sharpens paint clearcoat.
    float coatRoughIBL = mix(mix(0.055, 0.028, coatWet) + (1.0 - coatMatte) * 0.24, 0.018, coatGlass);
    vec3 coatSky = getIBLRadiance(geometryViewDir, coatN, coatRoughIBL) * mix(1.2, 1.3, coatGlass);
    vec3 coatDir = inverseTransformDirection(reflect(-geometryViewDir, coatN), viewMatrix);
    float coatCrisp = (1.0 - smoothstep(0.42, 0.82, inverseTransformDirection(coatN, viewMatrix).y)) * mix(coatMatte, 1.0, coatGlass);
    vec3 coatTint = mix(vec3(1.0), vec3(0.84, 0.94, 0.98), coatGlass * 0.75);
    float coatEnvAmt = min(coatAmount, mix(1.85, 2.35, clamp(coatStr - 1.0, 0.0, 1.0)));
    // A little over life: the sun on the walls is clipped to what the tone curve can hold.
    vec3 coatSeen = uCoatProbe > 0.5 ? coatSky * 1.35 : coatStreet(coatDir, coatSky, mix(0.028 + (1.0 - coatMatte) * 0.09, 0.006, coatGlass), coatCrisp);
    reflectedLight.indirectSpecular += coatSeen * coatTint * coatEnvAmt;
    #endif
    #if NUM_DIR_LIGHTS > 0
    vec3 coatL = directionalLights[0].direction;
    float coatNL = saturate(dot(coatN, coatL));
    float coatNH = saturate(dot(coatN, normalize(coatL + geometryViewDir)));
    // Dual-lobe clearcoat specular: razor lacquer highlight + soft basecoat sheen, capped to avoid bloom blowout.
    float lobeTight = pow(max(coatNH, 0.0), mix(1250.0, 1600.0, coatGlass)) * mix(16.0, 20.0, coatGlass) * mix(coatMatte, 1.0, coatGlass);
    float lobeSoft = pow(max(coatNH, 0.0), 72.0) * 0.42 * (0.35 + 0.65 * coatMatte);
    float coatSpot = lobeTight + lobeSoft;
    float flakeFar = 1.0 - smoothstep(6.0, 24.0, coatDist);
    if (flakeFar > 0.01 && coatGlass < 0.5 && coatGrime < 0.85 && coatStr > 0.35) {
      float fA = coatNoise(vGrimeP * 175.0);
      float fB = coatNoise(vGrimeP * 290.0 + 13.7);
      float flake = smoothstep(0.82, 0.985, fA * 0.65 + fB * 0.35) * flakeFar * (1.0 - coatGrime);
      vec3 flakeHue = mix(vec3(1.0), diffuseColor.rgb * 1.45 + 0.15, 0.42);
      float flakeGain = flake * pow(max(coatNH, 0.0), 20.0) * 0.68 * clamp(coatStr, 0.0, 1.15);
      reflectedLight.directSpecular += directionalLights[0].color * flakeHue * flakeGain * coatNL * min(coatAmount, 1.4);
    }
    reflectedLight.directSpecular += directionalLights[0].color * coatSpot * coatNL * min(coatAmount, mix(1.45, 2.0, coatGlass));
    #endif
  }
}`

// A special paint keeps the trim on the same mesh as it was.
const SURFACE = /* glsl */ `
#ifdef COAT_TRIM_ROUGH
{
  float coatIsPaint = 1.0 - min(abs(vCoat - 1.0), 1.0);
  roughnessFactor = mix(float(COAT_TRIM_ROUGH), roughnessFactor, coatIsPaint);
  metalnessFactor = mix(float(COAT_TRIM_METAL), metalnessFactor, coatIsPaint);
}
#endif`

const gain = { value: 1 }, dark = { value: 0 }
export const DIRT = 0.5
const literal = (x) => (Number.isFinite(x) ? x : 1).toFixed(3)

// One car's dents, for lacquer(..., { dent }) and dentable(). uDent and uDentAt: front, rear, left,
// right (impacts.js car.dents and car.dents.at). uDentBox: half width, half length, height, middle z.
// uDentGlass: smashed side windows apart from any dent, left and right, 0..1 (0.5 crazed, 1 gone).
export function dentUniforms() {
  // Vector4() starts at (0, 0, 0, 1): every part is set, or a new car would carry a dent on its right.
  return { uDent: { value: new THREE.Vector4(0, 0, 0, 0) }, uDentAt: { value: new THREE.Vector4(0, 0, 0, 0) }, uDentBox: { value: new THREE.Vector4(0.9, 2.2, 1.45, 0) }, uDentGlass: { value: new THREE.Vector4(0, 0, 0, 0) } }
}
// Set a car's dent uniforms from impacts.js dents ({ front, rear, left, right, at }) or clear them.
export function setDents(u, d) {
  if (!d) { u.uDent.value.set(0, 0, 0, 0); u.uDentAt.value.set(0, 0, 0, 0); return u }
  const c = (x) => Math.max(0, Math.min(1, Number(x) || 0)), at = d.at ?? {}, a = (x) => Math.max(-1, Math.min(1, Number(x) || 0))
  u.uDent.value.set(c(d.front), c(d.rear), c(d.left), c(d.right))
  u.uDentAt.value.set(a(at.front), a(at.rear), a(at.left), a(at.right))
  return u
}
const plugDent = (shader, dent, normals) => {
  Object.assign(shader.uniforms, dent)
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + (normals ? '#define DENT_NORMALS\n' : '') + DENT_PARS)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + DENT_VERTEX)
}
// Move another material's faces with a car's dents: lamps, plates, decals.
export function dentable(material, dent) {
  const earlier = material.onBeforeCompile, normals = !material.isMeshBasicMaterial
  material.onBeforeCompile = (shader, renderer) => {
    earlier?.call(material, shader, renderer)
    plugDent(shader, dent, normals)
  }
  const key = material.customProgramCacheKey?.bind(material)
  material.customProgramCacheKey = () => (key ? key() : '') + '-dent'
  return material
}

// Mark a material without lacquer (lamps, wheels, calipers) as part of a car, so that it mirrors the real
// street with the rest of it (reflect.js). Returns the same material.
export function mirrors(material) {
  material.userData.probe ??= { value: 0 }
  return material
}

// Give a standard material its lacquer. Returns the same material.
export function lacquer(material, { glass = false, mixed = false, finish: special = null, dirt = DIRT, dent = null, dentInstanced = false } = {}) {
  const earlier = material.onBeforeCompile
  // 1 once reflect.js has given this material the real street to mirror, in place of coatStreet's.
  const probe = (material.userData.probe = { value: 0 })
  const grime = { value: Math.max(0, Math.min(1, Number.isFinite(dirt) ? dirt : DIRT)) }
  material.userData.grime = grime
  const dents = (material.userData.dent = dent ?? dentUniforms())
  if (dentInstanced) material.defines = { ...material.defines, DENT_INSTANCED: '' }
  const hook = finish.hook
  material.defines = { ...material.defines, ...(mixed ? { COAT_MIXED: '' } : { COAT_ALL: glass ? '2.0' : '1.0' }) }
  if (special && mixed) {
    if (Number.isFinite(special.strength) && special.strength !== 1) material.defines.COAT_STRENGTH = literal(special.strength)
    if (special.pearl > 0) material.defines.COAT_PEARL = literal(special.pearl)
    if (special.trim) {
      material.defines.COAT_TRIM_ROUGH = literal(special.trim[0])
      material.defines.COAT_TRIM_METAL = literal(special.trim[1])
    }
  }
  material.onBeforeCompile = (shader, renderer) => {
    earlier?.call(material, shader, renderer)
    shader.uniforms.uCoatGain = gain
    shader.uniforms.uCoatNight = dark
    shader.uniforms.uGrime = grime
    shader.uniforms.uCoatProbe = probe
    // The dents go in first so that they run after the grime has read the undented shape.
    plugDent(shader, dents, true)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERTEX_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAGMENT_PARS + DENT_FRAGMENT_PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + GRIME + DENT_FRAGMENT)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + SURFACE + DULL)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAGMENT)
    hook?.(shader)
  }
  material.customProgramCacheKey = () => 'kassie-lacquer-' + (mixed ? 'mixed' : glass ? 'glass' : 'paint') + (hook ? '-lit' : '') + (dentInstanced ? '-di' : '')
  return material
}

// Once a frame, or whenever it changes. gloss: 0.6 dull and dusty, 1 clean, 1.6 rain-wet.
// night: 0 day to 1 night; it lights the windows and signs in what the cars mirror.
export function setCoat(gloss = 1, night = 0) {
  gain.value = finish.gain = gloss
  dark.value = night
}

// Tight: linear values of near-black trim and glass sit within a few thousandths of each other.
const close = (a, b) => Math.abs(a - b) < 1e-4
// Sort the faces of a vertex-coloured car mesh into trim, paint and glass by colour, and add
// the 'coat' attribute lacquer(..., { mixed: true }) reads. paint and panes: [r, g, b] arrays.
// gloss: colours lacquered like the paint, such as gloss-black window frames.
export function coats(geometry, paint, panes = [], gloss = []) {
  const colour = geometry.attributes.color, n = colour.count, out = new Float32Array(n)
  const is = (i, c) => close(colour.getX(i), c[0]) && close(colour.getY(i), c[1]) && close(colour.getZ(i), c[2])
  for (let i = 0; i < n; i++) out[i] = (paint && is(i, paint)) || gloss.some((c) => is(i, c)) ? COAT.paint : panes.some((c) => is(i, c)) ? COAT.glass : COAT.trim
  geometry.setAttribute('coat', new THREE.BufferAttribute(out, 1))
  return geometry
}
