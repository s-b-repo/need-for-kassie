// How people look close to: skin with a sheen, lips, eyes with whites and irises, combed hair, and cloth
// with a weave, folds, prints and denim, all painted in the fragment shader from the figure's rest pose
// (so nothing swims as they move) with no textures. walkers.js and cutscene.js share it.
//
//   dressPeople(material, time, vertex)   a MeshStandardMaterial without vertexColors; vertex: walkers.js walkerVertex
//
// Per person, aSkin.w = hair colour (whole part, HAIR) + make-up 0..0.9 (fraction). A mesh with only three
// numbers there reads 1: near-black hair and no make-up. aLook is described in tools/people_hd.py; packs
// without it (people2, people3) read 0 and are told apart by height alone.
export const HAIR = [[0.012, 0.01, 0.01], [0.02, 0.015, 0.013], [0.05, 0.026, 0.016], [0.13, 0.058, 0.026], [0.42, 0.25, 0.1], [0.14, 0.012, 0.022], [0.3, 0.29, 0.28]]

// What sort of looks somebody has, on top of their figure: aSkin.w = hair and make-up + 8 * LOOK. 0 leaves the
// face as it was modelled (children, the cut scenes). Everyone else has a face of their own, from their seed:
// MODEL high cheekbones, a clean jaw, large eyes, a long neck, even skin; PLAIN an ordinary face; ROUGH the ones
// a mother loves: a crooked or a big nose, ears that stick out, a chin too many or too few, bags and spots.
// Which of them somebody is has nothing to do with skin, sex or build (walkers.js wear).
export const LOOK = { built: 0, model: 1, plain: 2, rough: 3 }

const vertexHead = /* glsl */ `
float ppDie(float seed, float k) { return fract(seed * k) * 2.0 - 1.0; }
float ppNear(vec3 p, vec3 c, vec3 r) { vec3 q = (p - c) / r; return exp(-dot(q, q)); }
// Moves the rest pose about, before it is posed. What is painted on the face is found from the rest pose as it was
// modelled, so lids, lips and brows go along. Heights: chin 1.515, mouth 1.56, nose 1.59, eyes 1.634, brow 1.655.
void ppShape(inout vec3 p, float who, float seed, float limb) {
  float look = floor(who / 8.0 + 0.001);
  if (look < 0.5 || limb > 0.5) return;
  float model = look < 1.5 ? 1.0 : 0.0, rough = look > 2.5 ? 1.0 : 0.0, much = model > 0.5 ? 0.35 : rough > 0.5 ? 1.0 : 0.6;
  vec3 r = p;
  float side = r.x < 0.0 ? -1.0 : 1.0, ax = abs(r.x);
  vec3 m = vec3(ax, r.y, r.z);
  if (r.y > 1.4) {
    float a = ppDie(seed, 17.31), b = ppDie(seed, 29.77), c = ppDie(seed, 41.13), d = ppDie(seed, 53.91), e = ppDie(seed, 67.37), f = ppDie(seed, 83.59);
    float fore = smoothstep(0.02, 0.07, r.z);
    // The nose: how wide, how long, how far down, and on some rough faces off to one side.
    float nose = ppNear(m, vec3(0.0, 1.594, 0.105), vec3(0.03, 0.02, 0.028)), bridge = ppNear(m, vec3(0.0, 1.617, 0.1), vec3(0.016, 0.017, 0.022));
    p.x += r.x * nose * (0.3 * a * much + 0.3 * rough - 0.05 * model);
    p.z += nose * (0.0055 * b * much + 0.006 * rough * step(0.0, b)) + bridge * rough * 0.007 * step(0.0, c);
    p.y -= nose * rough * 0.006 * max(0.0, b);
    p.x += (nose + bridge) * rough * 0.0055 * sign(d) * step(0.35, abs(d));
    // Cheekbones out and the cheek under them in; or a round face, or a sunken one.
    float bone = ppNear(m, vec3(0.054, 1.61, 0.05), vec3(0.022, 0.014, 0.035)), cheek = ppNear(m, vec3(0.05, 1.572, 0.045), vec3(0.024, 0.02, 0.04));
    p.x += side * (bone * (0.0036 * model + 0.002 * e * much) + cheek * (-0.0016 * model + 0.006 * c * much * (1.0 - model)));
    p.z += bone * 0.0022 * model;
    // The jaw and the chin.
    float jaw = exp(-pow((r.y - 1.54) / 0.026, 2.0)) * smoothstep(-0.01, 0.05, r.z) * smoothstep(1.5, 1.52, r.y), chin = ppNear(m, vec3(0.0, 1.522, 0.088), vec3(0.024, 0.017, 0.03));
    p.x += r.x * jaw * (0.13 * d * much - 0.03 * model);
    p.z += chin * (0.003 * model + 0.011 * f * rough + 0.004 * f * much);
    p.y -= chin * (0.0015 * model + 0.008 * rough * max(0.0, a));
    // A second chin on some.
    p.y -= rough * step(0.25, e) * 0.012 * ppNear(m, vec3(0.0, 1.495, 0.055), vec3(0.045, 0.02, 0.035));
    // Eyes: larger, or small and close, one lower than the other.
    vec2 eye = vec2(ax - 0.0315, r.y - 1.634);
    float lid = exp(-dot(eye, eye) / 0.00042) * fore;
    p.xy += vec2(side * eye.x, eye.y) * lid * (0.1 * model + 0.12 * b * much * (1.0 - model) - 0.12 * rough);
    p.x -= side * lid * 0.0022 * rough * max(0.0, f);
    p.y += r.x * fore * smoothstep(1.52, 1.56, r.y) * smoothstep(1.7, 1.66, r.y) * 0.06 * rough * a;
    p.z += ppNear(m, vec3(0.028, 1.656, 0.09), vec3(0.024, 0.009, 0.02)) * rough * 0.005 * step(-0.2, d);
    // Lips.
    p.z += ppNear(m, vec3(0.0, 1.561, 0.095), vec3(0.022, 0.011, 0.02)) * (0.0032 * model + 0.0025 * e * much);
    // Ears.
    float ear = smoothstep(0.069, 0.082, ax) * exp(-pow((r.y - 1.622) / 0.034, 2.0)) * smoothstep(0.05, 0.02, abs(r.z + 0.004)) * smoothstep(1.57, 1.585, r.y);
    p.x += side * ear * (0.003 * a * much + 0.013 * rough * smoothstep(-0.2, 0.6, c));
    p.y += (r.y - 1.622) * ear * 0.3 * rough * smoothstep(-0.2, 0.6, c);
    // A longer or a shorter face, a head in proportion to the body and set down on the neck, upright or carried forward.
    p.y += (r.y - 1.5) * smoothstep(1.5, 1.56, r.y) * (0.045 * f * much);
    float up = smoothstep(1.42, 1.5, r.y);
    p.xz *= 1.0 + 0.09 * up * smoothstep(1.47, 1.53, r.y);
    p.y += (r.y - 1.5) * 0.08 * smoothstep(1.49, 1.53, r.y) - up * (0.024 - 0.005 * model + 0.012 * rough);
    p.z += smoothstep(1.42, 1.54, r.y) * (0.018 * rough - 0.004 * model);
  } else {
    // A paunch on some of the others.
    float paunch = (1.0 - model) * max(0.0, ppDie(seed, 97.13) - 0.1) * (0.025 + 0.015 * rough);
    p.z += paunch * exp(-pow((r.y - 1.03) / 0.1, 2.0)) * smoothstep(0.0, 0.08, r.z);
  }
}
attribute vec4 aLook;
varying vec3 vRest;
varying vec4 vLook;
varying vec4 vWho;
varying vec3 vPaint;
`
const vertexBody = /* glsl */ `
  vRest = vec3(position);
  vLook = vec4(floor(aLook.x * 255.0 + 0.5), aLook.yzw);
  // A hair over the whole number: interpolated, 5.0 may arrive as 4.9999, and one pixel in ten had the wrong hair.
  vWho = vec4(aPart, aGait.w, mod(aSkin.w, 8.0) + 0.004, aLimb + 8.0 * floor(aSkin.w / 8.0 + 0.001));
`
const fragmentHead = /* glsl */ `
varying vec3 vRest;
varying vec4 vLook;
varying vec4 vWho;
varying vec3 vPaint;
uniform float uTime;
float ppHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float ppNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(ppHash(i), ppHash(i + vec2(1.0, 0.0)), f.x), mix(ppHash(i + vec2(0.0, 1.0)), ppHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float ppRough, ppBump;
vec3 ppHair(float k) {
  return k < 0.5 ? vec3(${HAIR[0]}) : k < 1.5 ? vec3(${HAIR[1]}) : k < 2.5 ? vec3(${HAIR[2]}) : k < 3.5 ? vec3(${HAIR[3]}) : k < 4.5 ? vec3(${HAIR[4]}) : k < 5.5 ? vec3(${HAIR[5]}) : vec3(${HAIR[6]});
}
`
const fragmentColour = /* glsl */ `
  {
    vec3 col = diffuseColor.rgb * vPaint;
    float part = floor(vWho.x + 0.5), seed = vWho.y, who = floor(vWho.w + 0.5), limb = mod(who, 8.0), face = floor(who / 8.0 + 0.01), what = floor(vLook.x + 0.5);
    float hairKind = floor(vWho.z), glam = fract(vWho.z);
    vec3 r = vRest;
    // Round the trunk or a limb, and up it, in metres.
    float cx = limb < 0.5 ? 0.0 : (limb == 1.0 || limb == 3.0 ? -1.0 : 1.0) * (limb < 2.5 ? 0.1 : 0.19);
    float turn = atan(r.x - cx, r.z);
    vec2 wrap = vec2(turn * (limb < 0.5 ? 0.16 : 0.06), r.y);
    float px = max(length(fwidth(r)), 0.00005);
    float near = 1.0 - smoothstep(0.0025, 0.012, px); // detail a few millimetres across
    float mid = 1.0 - smoothstep(0.012, 0.05, px); // and a few centimetres
    float weave = 1.0 - smoothstep(0.00022, 0.0006, px); // and single threads, before they shimmer
    ppRough = 0.85; ppBump = 0.0;
    if (what > 4.5) {
      // A sculpted head (tools/people_face.py): what is painted on it, at the heights it was modelled to.
      float size = 0.9 + 0.5 * vLook.w, fx = abs(r.x) / size, fy = 1.47 + (r.y - 1.47) / size, fz = r.z / size;
      float aa = px / size, hollow = vLook.y;
      float model = abs(face - 1.0) < 0.5 ? 1.0 : 0.0, rough = face > 2.5 ? 1.0 : 0.0;
      bool man = what > 6.5, grown = abs(what - 6.0) > 0.5;
      float ahead = smoothstep(0.035, 0.06, fz);
      float pores = ppNoise(r.xy * 1500.0 + r.z * 1100.0), blotch = ppNoise(r.xy * 42.0 + r.z * 33.0), broad = ppNoise(r.xy * 17.0 - r.z * 21.0 + seed * 9.0);
      vec3 flesh = col;
      col *= mix(1.0, 0.9 + 0.12 * blotch + 0.1 * broad, 1.0 - 0.65 * model + 0.5 * rough) + (0.07 - 0.03 * model + 0.06 * rough) * (pores - 0.5) * near;
      if (rough > 0.5) {
        // Spots and old marks, more on some than on others, and lines across the forehead.
        float spots = smoothstep(0.8 - 0.1 * fract(seed * 7.7), 0.93, ppNoise(r.xy * 150.0 + r.z * 90.0 + seed * 31.0)) * ahead * mid;
        col = mix(col, flesh * vec3(0.78, 0.45, 0.42), 0.6 * spots);
        col *= 1.0 - 0.2 * ahead * near * step(1.668, fy) * step(fy, 1.698) * smoothstep(0.05, 0.03, fx) * smoothstep(0.9, 1.0, cos((fy + 0.0012 * sin(fx * 90.0)) * 700.0));
      }
      // Blood under thin skin, and shade in the folds.
      float thin = exp(-pow(length(vec2(fx, (fy - 1.594) * 1.2)) / 0.013, 2.0)) + 0.8 * exp(-pow(length(vec2(fx - 0.043, fy - 1.598)) / 0.02, 2.0));
      col = mix(col, col * vec3(1.2, 0.88, 0.82), min(1.0, thin * ahead + 0.5 * smoothstep(0.077, 0.084, fx)));
      col *= mix(vec3(1.0), vec3(0.5, 0.36, 0.33), smoothstep(0.08, 0.95, hollow));
      // Light along the cheekbone, shade in the hollow under it.
      col *= 1.0 + model * ahead * (0.1 * exp(-pow(length(vec2((fx - 0.05) * 0.6, fy - 1.613)) / 0.009, 2.0)) - 0.07 * exp(-pow(length(vec2((fx - 0.056) * 0.7, fy - 1.582)) / 0.012, 2.0)));
      ppRough = 0.56 - 0.12 * exp(-pow(fx / 0.03, 2.0)) * ahead + 0.1 * (pores - 0.5) * near;
      ppBump = 0.00006 * (pores - 0.5) * near;
      vec3 stick = seed < 0.3 ? vec3(0.36, 0.012, 0.024) : seed < 0.55 ? vec3(0.22, 0.02, 0.055) : seed < 0.78 ? flesh * vec3(1.35, 0.62, 0.6) : vec3(0.33, 0.09, 0.075);
      float made = smoothstep(0.12, 0.4, glam);
      // Lips: a bow above, a fuller curve below, the line between them.
      float lx = fx / 0.0238, my = fy - 1.5615 - (0.0016 + 0.0016 * model) * lx * lx, plump = 1.0 + (man ? 0.12 : 0.3) * model;
      float lipTop = plump * 0.0084 * (1.0 - pow(min(lx, 1.0), 1.7)) - 0.0017 * exp(-pow(fx / 0.0034, 2.0)), lipLow = -plump * 0.0102 * pow(max(0.0, 1.0 - lx * lx), 0.7);
      float lip = smoothstep(-0.0004 - aa, 0.0006 + aa, min(lipTop - my, my - lipLow)) * step(lx, 1.0) * ahead;
      vec3 bare = flesh * (my > 0.0 ? vec3(0.86, 0.62, 0.6) : vec3(1.12, 0.74, 0.72));
      col = mix(col, mix(bare, stick, made) * (0.88 + 0.24 * ppNoise(vec2(r.x * 1500.0, r.y * 260.0)) * near), 0.85 * lip);
      col *= 1.0 - 0.8 * (1.0 - smoothstep(0.0003, 0.0012 + aa, abs(my))) * smoothstep(1.04, 0.92, lx) * ahead;
      ppRough = mix(ppRough, mix(0.42, 0.22, made), lip);
      // Nostrils.
      col *= 1.0 - 0.75 * ahead * (1.0 - smoothstep(0.6, 1.15, length(vec2((fx - 0.0078) / 0.0042, (fy - 1.5848) / 0.0025))));
      // Eyes. ex runs from the nose (-1) to the temple (1).
      float ex = (fx - 0.0315) / 0.0148, ey = fy - 1.6340 - 0.0011 * ex, arc = max(0.0, 1.0 - ex * ex);
      float lidUp = (0.0056 + 0.0009 * glam) * pow(arc, 0.6), lidLow = -0.0043 * pow(arc, 0.8);
      lidUp = mix(lidUp, lidLow, step(0.968, fract(uTime * 0.23 + seed * 17.0))); // a blink
      float lidZone = smoothstep(1.55, 0.9, abs(ex)) * ahead;
      col *= 1.0 - 0.34 * lidZone * exp(-pow((ey - 0.0098 * pow(max(0.0, 1.0 - 0.6 * ex * ex), 0.6)) / 0.0011, 2.0)); // the crease
      col *= 1.0 - 0.2 * lidZone * exp(-pow((ey + 0.0075) / 0.0028, 2.0));
      col *= 1.0 - 0.3 * rough * lidZone * exp(-pow((ey + 0.0115 + 0.0015 * ex * ex) / 0.0022, 2.0)); // bags
      if (glam > 0.05) {
        float shadow = lidZone * smoothstep(0.0125, 0.007, ey) * step(0.0, ey);
        col = mix(col, fract(seed * 5.0) < 0.5 ? vec3(0.16, 0.06, 0.04) : vec3(0.11, 0.04, 0.075), 0.6 * made * shadow);
        col = mix(col, col * vec3(1.22, 0.82, 0.8), 0.32 * made * ahead * exp(-pow(length(vec2((fx - 0.046) * 0.8, fy - 1.605)) / 0.013, 2.0)));
        col += 0.07 * made * ahead * exp(-pow(length(vec2((fx - 0.049) * 0.6, fy - 1.618)) / 0.006, 2.0));
      }
      float open = smoothstep(-aa * 0.7, aa * 0.7 + 0.0001, min(lidUp - ey, ey - lidLow)) * step(abs(ex), 1.0) * ahead;
      if (open > 0.0) {
        vec2 eye = vec2((ex + 0.04) * 0.0148, ey - 0.0006);
        float d = length(eye), ea = aa * 0.8 + 0.0001;
        vec3 iris = mix(vec3(0.05, 0.022, 0.01), vec3(0.17, 0.08, 0.032), fract(seed * 3.7)) * (0.6 + 0.7 * ppNoise(vec2(atan(eye.y, eye.x) * 9.0, d * 900.0)) * near);
        iris *= 1.0 - 0.75 * smoothstep(0.0052, 0.0066, d);
        vec3 ball = mix(vec3(0.47, 0.43, 0.41), vec3(0.34, 0.18, 0.155), smoothstep(0.62, 1.0, abs(ex)) * (ex < 0.0 ? 0.9 : 0.5));
        ball = mix(iris, ball, smoothstep(0.0066 - ea, 0.0066 + ea, d));
        ball = mix(vec3(0.003), ball, smoothstep(0.0027 - ea, 0.0027 + ea, d));
        ball *= 0.42 + 0.58 * smoothstep(0.0, 0.0042, lidUp - ey);
        ball += 0.8 * (1.0 - smoothstep(0.0006, 0.0010 + ea, length(eye - vec2(0.0016 * sign(r.x), 0.0021)))) * step(0.0008, lidUp - ey);
        col = mix(col, ball, open);
        ppRough = mix(ppRough, 0.17, open);
        ppBump *= 1.0 - open;
      }
      // Lashes: a dark rim that thickens and lifts towards the temple.
      float rim = 0.0007 + (0.0014 * glam + 0.0002) * smoothstep(-0.8, 0.8, ex);
      float wing = made * smoothstep(0.8, 1.0, ex) * smoothstep(1.42, 1.0, ex) * smoothstep(0.0011 * (1.45 - ex) * 2.0 + aa, 0.0, abs(ey - 0.0062 * (ex - 0.92)));
      float lash = step(abs(ex), 1.02) * smoothstep(rim + aa, rim * 0.5, abs(ey - lidUp - rim * 0.4)) + 0.35 * step(abs(ex), 0.98) * smoothstep(0.0006 + aa, 0.0, abs(ey - lidLow));
      col = mix(col, vec3(0.008, 0.006, 0.006), min(1.0, max(lash, wing)) * ahead * 0.92);
      // Brows, hair by hair.
      float bx = (fx - 0.0128) / 0.037, thick = (man ? 0.0044 : 0.0031) * (grown ? 1.0 : 0.75) * (0.85 + 0.35 * fract(seed * 11.3)) * (1.0 + 0.55 * rough * fract(seed * 19.7));
      float by = fy - 1.6508 - 0.0058 * (1.0 - pow((bx - 0.66) / 0.66, 2.0)), taper = thick * (1.0 - 0.78 * pow(clamp(bx, 0.0, 1.0), 2.2));
      float strokes = mix(0.72, smoothstep(0.2, 0.62, ppNoise(vec2(fx * 1100.0 + fy * 900.0, fy * 330.0 - fx * 500.0))), near);
      float brow = smoothstep(-0.03, 0.09, bx) * smoothstep(1.05, 0.93, bx) * smoothstep(taper + 0.0006 + aa, taper * 0.45, abs(by)) * ahead;
      vec3 tone = ppHair(min(hairKind, 6.0) == 6.0 ? 6.0 : min(hairKind, 2.0));
      col = mix(col, tone * 0.8, brow * (0.45 + 0.5 * strokes));
      // Stubble or a trimmed beard on some men, and the shaved edge of the hair.
      float whiskers = 0.0;
      if (man && fract(seed * 23.0) > 0.3) {
        float jaw = smoothstep(1.593, 1.572, fy + 0.035 * smoothstep(0.045, 0.03, fx) * step(0.026, fx) - 0.022 * smoothstep(0.05, 0.07, fx)) * smoothstep(1.492, 1.512, fy);
        float tash = smoothstep(0.0265, 0.021, fx) * smoothstep(1.5675, 1.5705, fy) * smoothstep(1.5835, 1.5785, fy);
        whiskers = max(jaw, tash) * smoothstep(-0.005, 0.02, fz) * (1.0 - lip) * (fract(seed * 23.0) > 0.68 ? 0.9 : 0.42);
        whiskers *= 1.0 - smoothstep(0.012, 0.004, abs(fx - 0.03) + abs(fy - 1.58));
      }
      float grain = 0.72 + 0.28 * mix(0.5, ppNoise(vec2(atan(r.x, r.z) * 420.0, r.y * 2600.0)), near);
      float cover = max(whiskers, vLook.z) * grain;
      col = mix(col, tone * (hairKind > 5.5 ? 0.8 : 0.7) + flesh * 0.05, cover);
      ppRough = mix(ppRough, 0.8, cover);
    } else if (part == 2.0) {
      float pores = ppNoise(r.xy * 900.0 + r.z * 700.0), blotch = ppNoise(r.xy * 38.0 + r.z * 31.0);
      col *= 0.92 + 0.14 * blotch + 0.05 * (pores - 0.5) * near;
      // Knuckles and elbows a little darker.
      if (limb > 2.5) {
        col *= 1.0 - 0.12 * exp(-pow((r.y - 0.805) / 0.008, 2.0)) - 0.1 * exp(-pow((r.y - 1.1) / 0.02, 2.0));
      }
      ppRough = 0.55 + 0.1 * (pores - 0.5) * near;
      ppBump = 0.00007 * (pores - 0.5) * near;
    } else if (part == 3.0) {
      bool hair = what == 3.0 || (what == 0.0 && r.y > 1.3);
      if (hair) {
        vec3 tone = ppHair(hairKind);
        float a = atan(r.x, r.z + 0.02);
        float strand = ppNoise(vec2(a * 95.0, r.y * 9.0)) * 0.65 + ppNoise(vec2(a * 240.0, r.y * 22.0)) * 0.35;
        col = tone * (0.55 + 0.95 * strand * mid + 0.45 * (1.0 - mid));
        // The band of light round combed hair.
        col += tone * 1.6 * mid * strand * smoothstep(0.03, 0.0, abs(r.y - 1.705 + 0.012 * strand));
        // The edge breaks up into wisps over the scalp painted beneath it.
        if (what == 3.0 && vLook.z > 0.06 + 1.1 * (vLook.y < 0.5 ? ppNoise(vec2(a * 150.0, r.y * 700.0)) : ppNoise(vec2(a * 460.0, r.y * 90.0)))) discard;
        // Loose hair thins out towards its tips instead of ending in a cut edge.
        if (what == 3.0 && vLook.y > 0.5 && vLook.w > 0.8 + 0.3 * ppNoise(vec2((r.x + r.z * 0.6) * 620.0, r.y * 14.0))) discard;
        col *= 1.0 - 0.35 * vLook.z;
        ppRough = mix(0.62, 0.4, strand);
        ppBump = 0.0011 * (strand - 0.5) * mid;
        if (what == 3.0 && vLook.y < 0.5) {
          // Coils: a soft, matt, dense nap instead of combed strands.
          // An afro has no edge: seen along its surface, single coils stand against the light.
          if (vLook.w > 0.5) {
            float along = abs(dot(normalize(vNormal), normalize(vViewPosition)));
            if (along < 0.4 * ppNoise(vec2(a * 70.0 + r.z * 160.0, r.y * 260.0 + r.x * 90.0)) * mid) discard;
          }
          vec3 n = r * 340.0;
          float nap = ppNoise(n.xy + n.z * 0.7) * 0.55 + ppNoise(n.zy * 1.9 + n.x) * 0.45;
          col = tone * (0.45 + 1.0 * mix(0.5, nap, mid));
          ppRough = 0.88;
          ppBump = 0.0008 * (nap - 0.5) * near;
        }
      } else {
        float k = fract(seed * 7.13);
        vec3 leather = k < 0.38 ? vec3(0.62, 0.61, 0.58) : k < 0.72 ? vec3(0.022, 0.021, 0.022) : k < 0.88 ? vec3(0.05, 0.02, 0.01) : vec3(0.4, 0.03, 0.05);
        col = r.y > 0.3 ? vec3(0.03, 0.026, 0.024) : leather;
        if (r.y < 0.022) col = k < 0.38 ? vec3(0.5) : vec3(0.05);
        float lace = step(0.05, r.z) * step(r.z, 0.12) * step(abs(r.x - cx), 0.018) * step(0.05, r.y);
        col = mix(col, vec3(0.75), lace * near * step(0.4, fract(r.z * 90.0)) * step(k, 0.72));
        ppRough = 0.42;
      }
    } else {
      // Cloth. Folds pull at the waist, the elbows and the knees; the weave shows only close to.
      float kind = fract(seed * 13.7);
      float pull = limb < 0.5 ? exp(-pow((r.y - 1.02) / 0.09, 2.0)) : limb < 2.5 ? exp(-pow((r.y - 0.47) / 0.07, 2.0)) + 0.8 * exp(-pow((r.y - 0.12) / 0.05, 2.0)) : exp(-pow((r.y - 1.1) / 0.06, 2.0));
      float fold = ppNoise(vec2(turn * 1.7 + seed * 20.0 + r.y * 7.0, r.y * 15.0)) * 0.6 + ppNoise(vec2(turn * 3.1 - r.y * 13.0, r.y * 34.0 + seed * 9.0)) * 0.4;
      ppBump = (0.004 + 0.007 * pull) * (fold - 0.5) * mid;
      vec3 plain = col;
      col *= 0.82 + 0.36 * mix(0.5, fold, mid * (0.45 + 0.55 * pull));
      if (part == 1.0) {
        bool denim = col.b > col.r * 1.35;
        float twill = sin((wrap.x + wrap.y) * 3800.0);
        if (denim) {
          float worn = exp(-pow((r.y - 0.66) / (r.y > 0.66 ? 0.2 : 0.13), 2.0)) * smoothstep(0.0, 0.7, cos(turn));
          col = mix(col, vec3(0.2, 0.27, 0.36), 0.42 * worn + 0.16 * ppNoise(wrap * 160.0) * mid);
          if (limb > 0.5) col = mix(col, vec3(0.32, 0.17, 0.06), 0.8 * near * step(0.45, fract(r.y * 170.0)) * (1.0 - smoothstep(0.0006, 0.0016, abs(abs(turn) - 1.57) * 0.07)));
        }
        col *= 1.0 + 0.16 * twill * weave;
        ppRough = glam > 0.55 && !denim ? 0.42 : 0.88;
      } else {
        // Prints: stripes, a chest panel, small shweshwe dots, or plain.
        vec3 other = dot(plain, vec3(0.33)) > 0.22 ? col * 0.22 : mix(col, vec3(0.78, 0.75, 0.68), 0.75);
        if (kind < 0.2) col = mix(col, other, smoothstep(0.42, 0.48, abs(fract(r.y * 13.0) - 0.5) * 2.0 * 0.5 + 0.0) * mid * step(limb, 4.5));
        else if (kind < 0.36) { if (limb < 0.5) col = mix(col, other, step(1.19, r.y) * step(r.y, 1.31) * step(abs(r.x), 0.085) * step(0.0, r.z) * step(0.38, ppNoise(vec2(r.x * 60.0 + seed * 90.0, r.y * 44.0)))); }
        else if (kind < 0.5) { vec2 g = fract(vec2(wrap.x * 42.0 + 0.5 * floor(r.y * 42.0), r.y * 42.0)) - 0.5; col = mix(col, other, (1.0 - smoothstep(0.16, 0.24, length(g))) * (1.0 - smoothstep(0.004, 0.014, px))); }
        col *= 1.0 + 0.1 * sin(wrap.x * 4200.0) * sin(r.y * 3600.0) * weave;
        ppRough = glam > 0.6 ? 0.46 : 0.9;
      }
    }
    // Shade where parts meet: under the chin, inside the arms, between the legs.
    float tuck = limb < 0.5 && r.y > 1.4 && r.y < 1.5 && part == 2.0 && what < 0.5 ? 0.3 * smoothstep(1.4, 1.46, r.y) * smoothstep(1.52, 1.49, r.y) : 0.0;
    if (limb > 0.5 && limb < 2.5) tuck += 0.4 * smoothstep(0.55, 0.85, r.y) * smoothstep(0.2, -0.8, (r.x - cx) * cx * 200.0);
    diffuseColor.rgb = max(col, vec3(0.0)) * (1.0 - tuck);
  }
`
const fragmentNormal = /* glsl */ `
  {
    vec3 ppx = dFdx(-vViewPosition), ppy = dFdy(-vViewPosition);
    vec3 p1 = cross(ppy, normal), p2 = cross(normal, ppx);
    float ppDet = dot(ppx, p1);
    if (abs(ppDet) > 1e-9) normal = normalize(abs(ppDet) * normal - sign(ppDet) * (dFdx(ppBump) * p1 + dFdy(ppBump) * p2));
  }
`
const swap = (s, anchor, add) => {
  if (!s.includes(anchor)) throw Error('peoplelook: the shader has no ' + anchor)
  return s.replace(anchor, () => anchor + '\n' + add)
}
export function peopleVertex(source) {
  source = swap(swap(source, '#include <common>', vertexHead), '#include <color_vertex>', vertexBody)
  source = source.replace('vec3 wkPosition = vec3(position);', (s) => s + '\n  ppShape(wkPosition, aSkin.w, aGait.w, aLimb);')
  // A vertex shader may declare sixteen attributes, used or not, and three's own uv and instance matrix are
  // five of them. So the colour goes over in vPaint and the material leaves vertexColors off: with it on,
  // three declares a seventeenth, the program does not link, and nobody is drawn.
  return source.replace('#include <color_vertex>', '').replaceAll('vColor.rgb', 'vPaint')
}
export function peopleFragment(source) {
  source = swap(source, '#include <common>', fragmentHead)
  source = swap(source, '#include <color_fragment>', fragmentColour)
  source = swap(source, '#include <roughnessmap_fragment>', 'roughnessFactor = clamp(ppRough, 0.05, 1.0);')
  return swap(source, '#include <normal_fragment_maps>', fragmentNormal)
}
export function dressPeople(material, time, vertex) {
  material.customProgramCacheKey = () => 'kassie-people'
  material.onBeforeCompile = (s) => {
    s.uniforms.uTime = time
    s.vertexShader = peopleVertex(vertex(s.vertexShader))
    s.fragmentShader = peopleFragment(s.fragmentShader)
  }
  return material
}
