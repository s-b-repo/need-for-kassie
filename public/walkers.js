// People on the pavements around the player. They walk, jog, stand about talking or on the phone,
// step round each other, run from trouble, and get out of the way of cars when they have the time.
// A car that reaches one of them at speed knocks them over: a tumble, a few seconds on the ground,
// then they get up and go. Nothing more graphic than that is drawn.
//
// Every figure is posed in the vertex shader from a few numbers per person (walkerPose below), so
// standing, walking, running and lying down are one shader and one draw call per kind of figure.
import * as THREE from './three.module.min.js'
import { along } from './roam.js'
import { streetPack } from './streetPack.js'
import { walkerSoft } from './softbody.js'
import { dressPeople, LOOK } from './peoplelook.js'

const { sin, cos, hypot, floor, min, max, abs, atan2, sqrt, exp, sign, PI } = Math
const TAU = 2 * PI
export const HIT_SPEED = 2 // m/s: a car slower than this only nudges people aside
const BODY = 0.25 // metres: the room a person takes up, as a radius
const LEAD = 1.5 // metres between a walker and the point on the pavement they are making for
const RISE = 1.7 // seconds to get back up
const HOP = 0.36 // seconds a jump out of the way lasts
const UP = 'up', THROWN = 'thrown', DOWN = 'down', RISING = 'rising'

// ---- the pose --------------------------------------------------------------------------------
// Rest pose: limbs straight down, joints on z = 0, facing +z. Hip 0.86, knee 0.47, ankle 0.08,
// shoulder 1.38, elbow 1.10. aLimb: 0 body, 1 and 2 legs, 3 and 4 arms (1 and 3 on −x).
// Per person:
//   aGait = (phase 0..1 of the stride, gait 0 standing .. 1 walking .. 2 running,
//            tilt in radians: 0 upright, +π/2 lying face up, −π/2 face down, seed 0..1)
//   aPose = (arm pose 0 none, 1 phone, 2 talking, 3 arms folded, 4 filming with a phone, 5 dancing,
//            6 pointing and shouting, 7 hands on the head, 8 hands on the hips; plus the arm pivot's x as the fraction,
//            head turn in radians towards +x, limp 0..1, crouch 0..1 or −(flailing in the air) 0..1)
// The feet are placed first (a path over the ground for each ankle) and the legs solved to reach
// them, so a planted foot stays where it is while the body passes over it. The part between the
// "core" marks uses only scalars and is also run by the tests as JavaScript.
export const walkerPose = /* glsl */ `
uniform float uTime;
attribute float aLimb;
attribute vec4 aGait;
attribute vec4 aPose;
attribute vec2 aSoft;
const float WK_PI = 3.14159265;
const float WK_HIP = 0.86;
const float WK_KNEE = 0.47;
const float WK_ANK = 0.08;
const float WK_SHO = 1.38;
const float WK_ELB = 1.10;
const float WK_LT = 0.39;
const float WK_LS = 0.39;
const float WK_BALL = 0.15;
const float WK_HEEL = 0.06;
// core>
float wkSmin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
// Share of the stride each foot spends on the ground.
float wkDuty(float g) {
  return mix(0.62, 0.38, clamp(g - 1.0, 0.0, 1.0));
}
// Ground covered by one full stride (two steps) of a figure 1.75 m tall.
float wkStride(float g, float seed) {
  float walk = (1.12 + 0.3 * seed) * (0.35 + 0.65 * min(g, 1.0));
  return mix(walk, 2.1 + 0.4 * seed, clamp(g - 1.0, 0.0, 1.0));
}
// Where the ankle is at phase u of its own cycle: x ahead of the hip, y above the ground, and z
// the pitch of the foot (toes up positive). Down from u = 0 (heel strike) to the duty, then swung.
vec3 wkFoot(float u, float g, float seed) {
  float run = clamp(g - 1.0, 0.0, 1.0);
  float amp = smoothstep(0.0, 0.3, g);
  float d = wkDuty(g);
  float x2 = d * wkStride(g, seed);
  float zf = x2 * mix(0.42, 0.34, run);
  float rise = mix(1.0, 1.1, run);
  float strike = mix(0.25, 0.06, run);
  float z0 = zf - x2 + WK_BALL * (1.0 - cos(rise)) + WK_ANK * sin(rise);
  float y0 = WK_ANK * cos(rise) + WK_BALL * sin(rise);
  float z1 = zf + WK_HEEL * (cos(strike) - 1.0) - WK_ANK * sin(strike);
  float y1 = WK_ANK * cos(strike) + WK_HEEL * sin(strike);
  float z = 0.0;
  float y = 0.0;
  float psi = 0.0;
  if (u < d) {
    // On the heel, then flat, then up onto the ball of the foot, which stays where it is.
    float s = u / d;
    float up = strike * (1.0 - smoothstep(0.0, 0.16, s));
    float off = rise * smoothstep(0.55, 1.0, s);
    z = zf - x2 * s + WK_HEEL * (cos(up) - 1.0) - WK_ANK * sin(up) + WK_BALL * (1.0 - cos(off)) + WK_ANK * sin(off);
    y = WK_ANK * (cos(up) + cos(off) - 1.0) + WK_HEEL * sin(up) + WK_BALL * sin(off);
    psi = up - off;
  } else {
    float t = (u - d) / (1.0 - d);
    float m = -0.5 * x2 * (1.0 - d) / d;
    float t2 = t * t;
    float t3 = t2 * t;
    z = (2.0 * t3 - 3.0 * t2 + 1.0) * z0 + (t3 - 2.0 * t2 + t) * m + (3.0 * t2 - 2.0 * t3) * z1 + (t3 - t2) * m;
    float lift = sin(WK_PI * pow(t, 0.75));
    y = mix(y0, y1, smoothstep(0.0, 1.0, t)) + mix(0.05, 0.3, run) * lift * lift;
    psi = mix(-rise, strike, smoothstep(0.0, 0.9, t));
  }
  return vec3(z * amp, WK_ANK + (y - WK_ANK) * amp, psi * amp);
}
// The highest the hip can be with this ankle still in reach. A foot that has just left the ground
// behind holds nothing down: it counts again as it comes forward to land.
float wkReach(vec3 f, float u, float d) {
  float leg = WK_LT + WK_LS;
  float t = (u - d) / (1.0 - d);
  float free = u < d ? 0.0 : smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(0.55, 0.9, t));
  return f.y + sqrt(max(leg * leg - f.x * f.x, 0.04)) + 0.4 * free;
}
// Height of the hips: as high as both legs allow, which gives the bob of a walk for nothing.
float wkHipY(float ph, float g, float seed) {
  float run = clamp(g - 1.0, 0.0, 1.0);
  float amp = smoothstep(0.0, 0.3, g);
  float d = wkDuty(g);
  float ua = fract(ph);
  float ub = fract(ph + 0.5);
  vec3 a = wkFoot(ua, g, seed);
  vec3 b = wkFoot(ub, g, seed);
  float k = 0.0005 + 0.02 * amp;
  float top = WK_HIP - 0.001 - 0.003 * amp - run * (0.045 + 0.04 * cos(4.0 * WK_PI * (ph - 0.13)));
  return wkSmin(wkSmin(wkReach(a, ua, d), wkReach(b, ub, d), k), top, k);
}
// Angles that put the ankle on its mark: x the thigh forward of straight down, y the knee's bend,
// z the ankle's own turn so the foot keeps the pitch asked for.
vec3 wkLeg(vec3 f, float hipY) {
  float dy = hipY - f.y;
  float dz = f.x;
  float reach = clamp(sqrt(dy * dy + dz * dz), 0.1, WK_LT + WK_LS - 0.0004);
  float bend = WK_PI - acos(clamp((WK_LT * WK_LT + WK_LS * WK_LS - reach * reach) / (2.0 * WK_LT * WK_LS), -1.0, 1.0));
  float fore = acos(clamp((WK_LT * WK_LT + reach * reach - WK_LS * WK_LS) / (2.0 * WK_LT * reach), -1.0, 1.0));
  // dz + 0.000001: standing, the foot's forward offset is a signed zero, and atan(+0, dy) gave π on some
  // drivers (SwiftShader), throwing a standing figure's leg up behind it.
  float hip = atan(dz + 0.000001, dy) + fore;
  return vec3(hip, bend, f.z - hip + bend);
}
// <core
// Turns (up, forward) about the sideways axis: what hangs below the pivot swings forward.
vec2 wkTurn(vec2 v, float a) {
  float s = sin(a);
  float c = cos(a);
  return vec2(v.x * c + v.y * s, v.y * c - v.x * s);
}
${walkerSoft}
void wkPose(inout vec3 p, inout vec3 n) {
  float ph = aGait.x;
  float g = aGait.y;
  float tilt = aGait.z;
  float seed = aGait.w;
  float act = floor(aPose.x);
  float armX = fract(aPose.x);
  float limp = aPose.z;
  float air = max(-aPose.w, 0.0);
  float crouch = max(aPose.w, 0.0);
  float run = clamp(g - 1.0, 0.0, 1.0);
  float amp = smoothstep(0.0, 0.3, g);
  float still = 1.0 - amp;
  float y0 = p.y;
  float side = (aLimb == 1.0 || aLimb == 3.0) ? -1.0 : 1.0;
  float odd = side * (seed > 0.5 ? 1.0 : -1.0);
  float faceUp = tilt > 0.0 ? 1.0 : 0.0;
  float groove = (act > 4.5 && act < 5.5) ? still * (1.0 - limp) : 0.0;
  float beats = uTime * 5.9; // 113 to the minute, everyone on the same beat
  float hipY = mix(wkHipY(ph, g, seed) - 0.3 * crouch - groove * (0.045 + 0.035 * cos(2.0 * beats)), WK_HIP, limp);
  float beat = cos(2.0 * WK_PI * ph);
  float flail = air * sin(uTime * 11.0 + seed * 40.0 + side * 1.7);
  float lean = (0.02 + 0.03 * amp + 0.12 * run + 0.5 * crouch) * (1.0 - limp) + still * 0.012 * sin(uTime * 0.8 + seed * 30.0);
  float chest = -beat * amp * (0.08 + 0.07 * run);
  float upper = 1.0;
  float body = 1.0;
  if (aLimb > 0.5 && aLimb < 2.5) {
    // A leg: the ankle, then everything below the knee, then the whole leg from the hip.
    vec3 leg = wkLeg(wkFoot(fract(ph + (side > 0.0 ? 0.5 : 0.0)), g, seed), hipY);
    float hipA = mix(leg.x, faceUp * (0.3 + 0.28 * odd) + 0.7 * flail, limp);
    float knee = mix(leg.y, mix(0.2 + 0.2 * odd, 0.55 + 0.45 * odd, faceUp) + 0.5 * air, limp);
    float foot = mix(leg.z, -0.45, limp);
    float wa = smoothstep(0.105, 0.085, y0) * foot;
    float wk = -smoothstep(WK_KNEE + 0.05, WK_KNEE - 0.05, y0) * knee;
    vec2 q = wkTurn(vec2(p.y - WK_ANK, p.z), wa);
    q = wkTurn(vec2(q.x + WK_ANK - WK_KNEE, q.y), wk);
    q = wkTurn(vec2(q.x + WK_KNEE - WK_HIP, q.y), hipA);
    n.yz = wkTurn(n.yz, wa + wk + hipA);
    float spread = side * limp * (0.12 + 0.1 * air);
    vec2 o = wkTurn(vec2(q.x, p.x - side * 0.1), spread);
    n.yx = wkTurn(n.yx, spread);
    p = vec3(o.y + side * 0.1, o.x + WK_HIP, q.y);
    upper = 0.0;
    body = smoothstep(0.05, 0.8, y0);
  } else if (aLimb > 2.5) {
    // An arm: swings against the leg on its own side, the forearm carried a little bent.
    float c1 = cos(2.0 * WK_PI * (ph - 0.04) + (side > 0.0 ? 0.0 : WK_PI));
    float sh = amp * ((0.34 + 0.4 * run) * c1 + 0.03 + 0.1 * run) + still * 0.03 * sin(uTime * 0.7 + seed * 23.0 + side) + 0.5 * crouch;
    float el = 0.14 + amp * (0.2 + 1.2 * run + 0.22 * (0.5 + 0.5 * c1)) + 0.5 * crouch;
    float tw = 0.12 + 0.3 * run;
    float ab = 0.03 + 0.07 * run;
    float w1 = (act > 0.5 && act < 1.5 && side < 0.0) ? 1.0 - run : 0.0;
    float w2 = (act > 1.5 && act < 2.5) ? still : 0.0;
    float w3 = (act > 2.5 && act < 3.5) ? still : 0.0;
    // A phone held to the ear.
    sh = mix(sh, 0.85, w1);
    el = mix(el, 2.65 + 0.04 * sin(uTime * 0.9 + seed * 9.0), w1);
    tw = mix(tw, 0.2, w1);
    ab = mix(ab, 0.1, w1);
    // Talking with the hands.
    sh = mix(sh, 0.3 + 0.22 * sin(uTime * 1.9 + seed * 50.0 + side * 2.0), w2);
    el = mix(el, 1.25 + 0.4 * sin(uTime * 2.7 + seed * 33.0 + side), w2);
    tw = mix(tw, 0.35, w2);
    // Arms folded.
    sh = mix(sh, 0.32 + 0.05 * side, w3);
    el = mix(el, 1.55 - 0.12 * side, w3);
    tw = mix(tw, 1.25, w3);
    ab = mix(ab, 0.1, w3);
    // Holding a phone up in both hands to film.
    float w4 = (act > 3.5 && act < 4.5) ? still : 0.0;
    sh = mix(sh, 0.95 + 0.02 * sin(uTime * 1.3 + seed * 20.0), w4);
    el = mix(el, 1.1, w4);
    tw = mix(tw, 0.62, w4);
    ab = mix(ab, 0.02, w4);
    // Dancing: the arms take turns.
    sh = mix(sh, 0.75 + 0.55 * sin(beats + side * 1.57), groove);
    el = mix(el, 1.35 + 0.5 * cos(beats + side * 1.57), groove);
    tw = mix(tw, 0.25, groove);
    ab = mix(ab, 0.35 + 0.2 * sin(0.5 * beats), groove);
    // One arm jabbing at whoever is to blame, the other hand on the hip.
    float w6 = (act > 5.5 && act < 6.5) ? still : 0.0;
    float jab = 0.5 + 0.5 * sin(uTime * 6.5 + seed * 30.0);
    sh = mix(sh, side > 0.0 ? 1.15 + 0.3 * jab : -0.25, w6);
    el = mix(el, side > 0.0 ? 0.75 - 0.6 * jab : 1.5, w6);
    tw = mix(tw, side > 0.0 ? 0.1 : 0.9, w6);
    ab = mix(ab, side > 0.0 ? 0.08 : 0.6, w6);
    // Both hands on the head.
    float w7 = (act > 6.5 && act < 7.5) ? still : 0.0;
    sh = mix(sh, 1.75, w7);
    el = mix(el, 2.25, w7);
    tw = mix(tw, 0.35, w7);
    ab = mix(ab, 0.45, w7);
    // Hands on the hips: how somebody with a belly stands, whose arms do not fold across it.
    float w8 = act > 7.5 ? still : 0.0;
    sh = mix(sh, -0.3, w8);
    el = mix(el, 1.45, w8);
    tw = mix(tw, 0.95, w8);
    ab = mix(ab, 0.62, w8);
    // Thrown, and lying where they landed: arms out, bent in the plane of the ground.
    sh = mix(sh, 1.3 * flail, limp);
    el = mix(el, 0.55 + 0.35 * odd, limp);
    tw = mix(tw, -1.5 * (1.0 - air), limp);
    ab = mix(ab, 0.85 - 0.3 * odd + 0.4 * air, limp);
    float we = smoothstep(WK_ELB + 0.05, WK_ELB - 0.05, y0);
    float ax = side * armX;
    vec2 q = wkTurn(vec2(p.y - WK_ELB, p.z), el * we);
    vec2 t = wkTurn(vec2(p.x - ax, q.y), -side * tw * we);
    n.yz = wkTurn(n.yz, el * we);
    n.xz = wkTurn(n.xz, -side * tw * we);
    q = wkTurn(vec2(q.x + WK_ELB - WK_SHO, t.y), sh);
    n.yz = wkTurn(n.yz, sh);
    vec2 o = wkTurn(vec2(q.x, t.x), side * ab);
    n.yx = wkTurn(n.yx, side * ab);
    p = vec3(o.y + ax, o.x + WK_SHO, q.y);
    p.xz = wkTurn(p.xz, chest);
    n.xz = wkTurn(n.xz, chest);
  } else {
    // Soft tissue moving with the stride, on the rest pose (softbody.js; aSoft is 0 on most figures and
    // on packs without it).
    p += wkSoft(p, aSoft, ph, g);
    if (y0 < 0.8) {
      // The hem of a skirt or a coat goes with the thighs.
      vec3 a = wkLeg(wkFoot(fract(ph), g, seed), hipY);
      vec3 b = wkLeg(wkFoot(fract(ph + 0.5), g, seed), hipY);
      float fore = max(max(sin(a.x), sin(b.x)), 0.0);
      float back = min(min(sin(a.x), sin(b.x)), 0.0);
      p.z += 1.2 * (WK_HIP - y0) * mix(back, fore, smoothstep(-0.05, 0.05, p.z)) * smoothstep(0.8, 0.68, y0) * (1.0 - limp);
    }
    // Hips turn with the leading leg, shoulders against them, and the head looks where it likes.
    upper = smoothstep(0.8, 1.02, y0);
    float turn = mix(mix(beat * amp * 0.06, chest, smoothstep(0.9, 1.34, y0)), aPose.y, smoothstep(1.43, 1.5, y0));
    p.xz = wkTurn(p.xz, turn);
    n.xz = wkTurn(n.xz, turn);
  }
  // Lean from the hips, ride up and down with them, and shift the weight over the standing leg.
  vec2 r = wkTurn(vec2(p.y - WK_HIP, p.z), -lean * upper);
  n.yz = wkTurn(n.yz, -lean * upper);
  p.y = r.x + hipY;
  p.z = r.y;
  p.x += body * (1.0 - limp) * (still * 0.012 * sin(uTime * 0.6 + seed * 20.0) - amp * (0.02 + 0.01 * run) * sin(2.0 * WK_PI * (ph - 0.06)));
  p.x += groove * body * 0.05 * sin(beats);
  // Falling over: the whole figure turns about its middle and is kept resting on the ground.
  float c = cos(tilt);
  r = wkTurn(vec2(p.y - 0.95, p.z), tilt);
  n.yz = wkTurn(n.yz, tilt);
  p.y = r.x + max(0.95 * c, -0.8 * c) + 0.13 * abs(sin(tilt));
  p.z = r.y;
}
`

// The same stride length the shader uses, so the phase can be advanced by distance covered.
export function strideLength(g, seed) {
  const walk = (1.12 + 0.3 * seed) * (0.35 + 0.65 * min(g, 1))
  return walk + (2.1 + 0.4 * seed - walk) * min(1, max(0, g - 1))
}

function patch(source, anchor, text) {
  if (!source.includes(anchor)) throw Error('walkers: the shader has no ' + anchor)
  return source.replace(anchor, text)
}
// three's Lambert vertex shader, with the pose applied to position and normal and the colours
// taken from the person: aPart 0 top, 1 trousers, 2 skin, 3 hair and shoes.
export function walkerVertex(source) {
  source = patch(source, '#include <common>', '#include <common>\nattribute float aPart;\nattribute vec3 aTop;\nattribute vec3 aLegs;\nattribute vec4 aSkin;\n' + walkerPose)
  source = patch(source, '#include <color_vertex>', '#include <color_vertex>\n  vColor.rgb = aPart < 0.5 ? aTop : aPart < 1.5 ? aLegs : aPart < 2.5 ? aSkin.rgb : vec3(0.05, 0.045, 0.045);')
  source = patch(source, '#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  vec3 wkPosition = vec3(position);\n  wkPose(wkPosition, objectNormal);')
  return patch(source, '#include <begin_vertex>', '#include <begin_vertex>\n  transformed = wkPosition;')
}
// The depth shader the sun's shadow pass uses, posed the same way.
export function walkerDepthVertex(source) {
  source = patch(source, '#include <common>', '#include <common>\n' + walkerPose)
  return patch(source, '#include <begin_vertex>', '#include <begin_vertex>\n  vec3 wkNormal = vec3(0.0, 1.0, 0.0);\n  wkPose(transformed, wkNormal);')
}

// ---- the plain figure --------------------------------------------------------------------------
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
function figure() {
  // part: 0 top, 1 trousers, 2 skin, 3 hair and shoes. limb: 1, 2 legs and 3, 4 arms.
  // Thigh and shin, upper arm and forearm meet in a ring of corners at the joint, which the
  // shader turns by half the bend: the limb folds there without opening up.
  const parts = []
  for (const s of [-1, 1]) {
    const leg = s < 0 ? 1 : 2, arm = s < 0 ? 3 : 4
    parts.push([box(0.15, 0.41, 0.17, s * 0.1, 0.675, 0), 1, leg])
    parts.push([box(0.13, 0.39, 0.15, s * 0.1, 0.275, 0), 1, leg])
    parts.push([box(0.14, 0.08, 0.26, s * 0.1, 0.04, 0.04), 3, leg])
    parts.push([box(0.11, 0.3, 0.13, s * 0.27, 1.25, 0), 0, arm])
    parts.push([box(0.09, 0.32, 0.1, s * 0.27, 0.94, 0), 2, arm])
  }
  parts.push([box(0.4, 0.56, 0.23, 0, 1.13, 0), 0, 0])
  parts.push([box(0.4, 0.1, 0.24, 0, 0.84, 0), 1, 0])
  parts.push([box(0.1, 0.08, 0.1, 0, 1.45, 0), 2, 0])
  parts.push([box(0.2, 0.23, 0.22, 0, 1.6, 0), 2, 0])
  parts.push([box(0.21, 0.08, 0.23, 0, 1.73, -0.01), 3, 0])
  const pos = [], nor = [], part = [], limb = []
  for (const [g, p, l] of parts) {
    const flat = g.toNonIndexed()
    pos.push(...flat.attributes.position.array)
    nor.push(...flat.attributes.normal.array)
    for (let i = 0; i < flat.attributes.position.count; i++) { part.push(p); limb.push(l) }
    g.dispose(); flat.dispose()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1))
  geo.setAttribute('aLimb', new THREE.Float32BufferAttribute(limb, 1))
  return geo
}
// How far out from the middle a figure's shoulders are: the arms fold and spread about that line.
function shoulder(g) {
  const pos = g.attributes.position, limb = g.attributes.aLimb
  let sum = 0, n = 0
  for (let i = 0; i < pos.count; i++) if (limb.getX(i) === 3 && pos.getY(i) > 1.2) { sum += abs(pos.getX(i)); n++ }
  return n ? min(0.45, max(0.1, sum / n)) : 0.2
}

const TOPS = [0xc9c4b8, 0x2f4a7a, 0x8a2f2a, 0x3a6b4a, 0xd9b23a, 0x1d1f26, 0xe8e6e0, 0x6b4a8a, 0xc96a2a, 0x4f8fb8]
const LEGS = [0x23262e, 0x2c3e5e, 0x4a4238, 0x6f6a5e, 0x1a1c20, 0x3a4a6a]
// From the deepest brown to pale, in something like the shares met here and in Cape Town.
const SKIN = [0x5a3a28, 0x6b4630, 0x7a5238, 0x4a3022, 0x8a6244, 0xb98a66, 0x3a2419, 0x6b4630, 0x9c7150, 0xc99b78, 0xddb596]
// How many are striking and how many plain-faced; the rest are ordinary. Alike for men and women.
export const SHARES = { model: 0.32, rough: 0.24 }
// The figures of people3 and people4, in the packs' order, and how often each is seen (a weight).
export const FIGURES = ['man', 'worker', 'woman', 'lady', 'youth', 'child', 'elder', 'gogo', 'guard', 'braids', 'locs', 'jogger', 'baddie', 'curvy', 'thick', 'strong', 'heavy', 'scrawny', 'hoodie', 'hoodgirl']
const SEEN = [3, 2, 3, 3, 3, 1, 2, 2, 2, 4, 3, 2, 5, 5, 3, 3, 2, 2, 2, 3]
const CROWD = SEEN.flatMap((n, i) => Array(n).fill(i))
// Dressed up: brighter clothes, coloured hair and make-up. Grown women only.
const GLAM = new Set(['woman', 'lady', 'braids', 'baddie', 'curvy', 'thick', 'hoodgirl'].map((n) => FIGURES.indexOf(n)))
const ROUND = new Set([FIGURES.indexOf('heavy'), FIGURES.indexOf('elder')])
const CHILD = FIGURES.indexOf('child'), OLD = new Set([FIGURES.indexOf('elder'), FIGURES.indexOf('gogo')])
const GLAM_TOPS = [0xc2185b, 0xf5f1e8, 0x15161b, 0xd9a520, 0x0f7f74, 0xb01030, 0x7a4fc0, 0xff6f61, 0xe9c9b1, 0x3a6fd0]
const GLAM_LEGS = [0x15161b, 0x2c4f8a, 0x6b0f2a, 0x24406e, 0xe6ddd0, 0x3a1c4a, 0x1f5a50]
const TURNS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]
const wrap = (a) => a - TAU * Math.round(a / TAU)
const ease = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// city: roam.js City. ground(x, z): height. random: () => 0..1. packs: figure packs to try, best first.
export function createWalkers({ scene, city, ground, random = Math.random, capacity = 110, shadows = true, packs = ['people3', 'people2', 'people'], close = null, closeUp = 8, closeReach = 16 }) {
  const time = { value: 0 }
  const material = dressPeople(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide }), time, walkerVertex)
  // The shadow pass draws with its own material, so that needs the pose as well.
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = (s) => { s.uniforms.uTime = time; s.vertexShader = walkerDepthVertex(s.vertexShader) }
  function rig(g, name, size = 1, armX = shoulder(g), room = capacity) {
    for (const k of ['aGait', 'aPose']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(THREE.DynamicDrawUsage))
    for (const k of ['aTop', 'aLegs']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3))
    g.setAttribute('aSkin', new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4))
    const r = new THREE.InstancedMesh(g, material, room)
    r.name = name
    r.userData.size = size
    r.userData.armX = armX
    r.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    r.frustumCulled = false
    r.castShadow = shadows
    r.customDepthMaterial = depth
    r.count = 0
    scene.add(r)
    return r
  }
  const geo = figure(), mesh = rig(geo, 'walkers', 1, 0.27)
  const rigs = []
  // The finest figures (people4, about 18,000 triangles), for the few people nearest the car.
  const fine = [], nearest = []
  let gone = false, started = false, dirty = false, knocked = 0, down = 0, fleeing = 0, tick = 0, lastMeshCount = -1, lastTotalCount = -1, lastFineLen = 0
  // Before a pack arrives (or with no page to fetch from), the plain figure is drawn.
  async function fetched(names = packs) {
    for (const name of names) {
      try {
        const [pack, listed] = await Promise.all([
          streetPack(name),
          fetch(new URL('./assets/' + name + '.json', import.meta.url)).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ])
        return { pack, listed: listed?.figures ?? [] }
      } catch { /* try the next one */ }
    }
    return null
  }
  const ready = typeof document === 'undefined' ? Promise.resolve(false) : fetched().then((got) => {
    if (!got) return false
    if (gone) { for (const g of got.pack) g.dispose(); return false }
    for (const g of got.pack) {
      const told = got.listed.find((f) => f.name === g.name)
      rigs.push(rig(g, 'walker-' + g.name, told?.scale ?? 1, told?.armX))
    }
    dirty = true
    // The close-up pack comes after, and only stands in for the same figures in the same order.
    if (close) fetched([close]).then((more) => {
      if (!more) return
      if (gone || more.pack.some((g, i) => 'walker-' + g.name !== rigs[i]?.name)) { for (const g of more.pack) g.dispose(); return }
      for (const g of more.pack) {
        const told = more.listed.find((f) => f.name === g.name)
        fine.push(rig(g, 'walker-close-' + g.name, told?.scale ?? 1, told?.armX, closeUp))
      }
      dirty = true
    }).catch(() => {})
    return true
  }).catch(() => false)

  const people = [], hits = [], shapes = []
  const held = new Map() // spot key -> the people put there (hold)
  const colour = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), one = new THREE.Vector3()
  const pick = (list) => list[floor(random() * list.length) % list.length]
  const fits = (e) => e && !e.dead && e.kind >= 2 && e.kind <= 7 && !e.lift && !(e.flags & (4 | 8 | 64)) && e.len > 12
  const out = {}
  // The point on the pavement a person is making for, and the way the pavement runs there.
  function mark(p) {
    const a = along(p.e, p.d, out), off = p.e.width / 2 + 1.5 + p.lane
    // Left of the way is (−cos h, −sin h).
    p.cx = a.x - cos(a.h) * off * p.side
    p.cz = a.z - sin(a.h) * off * p.side
    p.ch = a.h + (p.dir < 0 ? PI : 0)
    return a.h
  }
  // Clothes, skin and hair for figure k.
  function wear(p, k) {
    const glam = GLAM.has(k), young = k === CHILD, dice = (n) => (p.seed * n) % 1
    p.kind = k
    p.top = colour.setHex(pick(glam && dice(31) < 0.75 ? GLAM_TOPS : TOPS)).toArray()
    p.legs = colour.setHex(pick(glam && dice(47) < 0.6 ? GLAM_LEGS : LEGS)).toArray()
    const tone = dice(73), hair = OLD.has(k) ? 6 : glam ? (tone < 0.5 ? 0 : tone < 0.66 ? 2 : tone < 0.82 ? 3 : tone < 0.92 ? 4 : 5) : young || tone < 0.85 ? 1 : 2
    const luck = dice(59), look = young ? LOOK.built : luck < SHARES.model ? LOOK.model : luck < SHARES.model + SHARES.rough ? LOOK.rough : LOOK.plain
    const made = !glam ? 0 : look === LOOK.model ? 0.3 + 0.3 * dice(97) : look === LOOK.rough ? (dice(97) < 0.3 ? 0.85 : 0) : 0.55 * dice(97)
    p.look = look
    // Models are a little taller; everybody is a little wider or narrower than the next one.
    p.tall ??= p.scale
    p.scale = p.tall * (look === LOOK.model ? 1.035 : 1)
    p.round = ROUND.has(k) || (look !== LOOK.model && !young && (((p.seed * 97.13) % 1) * 2 - 1) > 0.35) // a belly (peoplelook.js ppShape)
    p.girth = look === LOOK.model || young ? 1 : 0.95 + 0.13 * dice(37)
    p.skin = [...colour.setHex(pick(SKIN)).toArray(), hair + made + 8 * look]
    return p
  }
  function person(e, d, side, dir, lane) {
    const p = {
      e, d, side, dir, lane, cx: 0, cz: 0, ch: 0, x: 0, z: 0, h: 0, dx: 0, dz: 0, vx: 0, vz: 0,
      seed: random(), kind: pick(CROWD), scale: 0.92 + random() * 0.16, size: 1,
      pace: 1 + 0.75 * (random() + random()) / 2, run: 3.3 + 1.5 * random(), jog: false,
      act: 0, wait: 0, face: null, gait: 0, phase: random(), state: UP, t: 0,
      tilt: 0, limp: 0, bend: 0, lift: 0, head: 0, hop: 0,
      fear: 0, delay: 0, fx: 0, fz: 0, think: 0, ux: 0, uz: 0,
      wary: 0, reflex: 0.22 + 0.3 * random(), notice: 0.45 + 0.8 * random(), dodge: 0, hurry: 1,
      ax: 0, az: 0, slow: 1, shaken: 0, hard: 0, lie: 1, spin: 0, T: 1, apex: 0, x0: 0, z0: 0, tx: 0, tz: 0, hTo: 0, downFor: 0,
      _dt: 0, _moved: true, _y: 0, _d2: 0,
      top: null, legs: null, skin: null, role: null,
    }
    wear(p, p.kind)
    p.size = p.scale
    const h = mark(p)
    p.x = p.cx; p.z = p.cz
    p.h = h + (dir < 0 ? PI : 0)
    p.gx = sin(p.h); p.gz = -cos(p.h)
    return p
  }
  function spawn(car, far, want) {
    // A street some way off, so nobody appears beside the camera.
    const a = random() * 2 * PI, r = far ? 70 + random() * 110 : 25 + random() * 150
    const hit = city.nearestRoad(car.x + sin(a) * r, car.z - cos(a) * r, 40, fits)
    if (!hit || !fits(hit.e)) return false
    // Only where there are buildings: no one walks the open veld beside a road.
    if (!city.cell(floor(hit.x / 25), floor(hit.z / 25))?.walls.length && random() < 0.85) return false
    const e = hit.e, side = random() < 0.5 ? 1 : -1, dir = random() < 0.5 ? 1 : -1, role = random()
    const p = person(e, random() * e.len, side, dir, random() * 0.9)
    const sdX = p.x - car.x, sdZ = p.z - car.z, minR = far ? 60 : 12
    if (sdX * sdX + sdZ * sdZ < minR * minR || city.inBuilding(p.x, p.z)) return false
    const road = along(e, p.d, out).h + side * PI / 2 // facing the street from this pavement
    if (role < 0.06) p.jog = true
    else if (role < 0.15) {
      // Waiting near the corner, looking at the road.
      p.d = dir > 0 ? e.len - 2 - random() * 4 : 2 + random() * 4
      p.lane = random() * 0.3
      mark(p)
      p.x = p.cx; p.z = p.cz
      if (city.inBuilding(p.x, p.z)) return false
      p.wait = 5 + random() * 30
      p.act = pick([0, 3, 3, 1])
      p.h = p.face = road + (random() - 0.5) * 0.8
    } else if (role < 0.23 && people.length + 3 <= want) {
      // Two or three standing in a loose ring, talking.
      const n = random() < 0.6 ? 2 : 3, turn = random() * TAU, stay = 12 + random() * 40
      p.lane = 0.55 + random() * 0.35
      mark(p)
      const gx = p.cx, gz = p.cz
      for (let k = 0; k < n; k++) {
        const b = k ? person(e, p.d, side, random() < 0.5 ? 1 : -1, p.lane) : p
        const t = turn + (k * TAU) / n + (random() - 0.5) * 0.5, reach = (n === 2 ? 0.48 : 0.6) + random() * 0.08
        b.x = gx + sin(t) * reach; b.z = gz - cos(t) * reach
        if (city.inBuilding(b.x, b.z)) { if (k) continue; return false }
        b.h = b.face = t + PI + (random() - 0.5) * 0.3
        b.wait = stay + random() * 4
        b.act = random() < 0.75 ? 2 : 3
        if (k) people.push(b)
      }
    } else if (role < 0.34) { p.act = 1; p.pace *= 0.9 }
    else if (role < 0.4 && p.kind !== CHILD) {
      // Making a video: standing at the back of the pavement, phone up, or dancing for somebody else's.
      p.lane = 0.85 + random() * 0.05
      mark(p)
      p.x = p.cx; p.z = p.cz
      if (city.inBuilding(p.x, p.z)) return false
      p.wait = 14 + random() * 40
      p.act = 4
      p.h = p.face = road + (random() - 0.5)
      // The dancer a little further along the same pavement, the two facing each other.
      if (random() < 0.55 && people.length + 2 <= want && p.d + 1.9 < e.len - 4) {
        const b = person(e, p.d + 1.9, side, 1, p.lane)
        if (!city.inBuilding(b.x, b.z) && b.kind !== CHILD) {
          p.h = p.face = atan2(b.x - p.x, p.z - b.z)
          b.h = b.face = p.h + PI
          b.act = 5; b.wait = p.wait
          people.push(b)
        }
      }
    }
    people.push(p)
    dirty = true
    return true
  }
  function drop(i) {
    // The last person takes the freed place. What they look like is kept on the person and written
    // out again, so nobody changes clothes when somebody else leaves.
    people[i].gone = true
    const last = people.pop()
    if (i < people.length) people[i] = last
    dirty = true
  }
  // Back onto the nearest pavement, after running off or being thrown somewhere else.
  function rejoin(p) {
    if (p.path) return // on their own way, not the pavement's
    const hit = city.nearestRoad(p.x, p.z, 60, fits)
    if (!hit || !fits(hit.e)) return
    p.e = hit.e
    p.d = min(hit.e.len, max(0, hit.s))
    const a = along(p.e, p.d, out), left = (p.x - a.x) * -cos(a.h) + (p.z - a.z) * -sin(a.h)
    p.side = left >= 0 ? 1 : -1
    p.lane = min(0.9, max(0, abs(left) - p.e.width / 2 - 1.5))
    mark(p)
  }
  function advance(p, step) {
    p.d += p.dir * step
    if (p.d < 0 || p.d > p.e.len) {
      // At a corner: carry on along another street, or turn back. Some stop a while first.
      const node = city.nodes.get(p.d < 0 ? p.e.a : p.e.b), next = node?.edges.filter((e) => e !== p.e && fits(e))
      if (next?.length && random() < 0.8) {
        const e = pick(next), from = e.a === node.key
        p.e = e; p.d = from ? 0.01 : e.len - 0.01; p.dir = from ? 1 : -1
      } else { p.dir = -p.dir; p.d = max(0, min(p.e.len, p.d)) }
      if (!p.jog && random() < 0.2) { p.wait = 1.5 + random() * 6; p.face = null }
    }
    mark(p)
  }
  // A car as the people see it: an outline (a box where its heading is known, otherwise a circle)
  // and where it is going.
  function shape(c, k) {
    const s = shapes[k] ?? (shapes[k] = {})
    s.k = k; s.x = c.x; s.z = c.z
    s.vx = c.vx ?? 0; s.vz = c.vz ?? 0
    s.s = sqrt(s.vx * s.vx + s.vz * s.vz)
    s.boxed = Number.isFinite(c.h)
    if (s.boxed) { s.fx = sin(c.h); s.fz = -cos(c.h); s.hl = (c.length ?? 4.3) / 2; s.hw = (c.width ?? 1.8) / 2 }
    else { s.fx = 0; s.fz = -1; s.hl = s.hw = c.r ?? 1.6 }
    if (s.s > 0.01) { s.ux = s.vx / s.s; s.uz = s.vz / s.s } else { s.ux = s.fx; s.uz = s.fz }
    // Its reach ahead and to each side, measured along the way it is moving (it may be sliding).
    const straight = abs(s.ux * s.fx + s.uz * s.fz), across = abs(s.uz * s.fx - s.ux * s.fz)
    s.front = s.hl * straight + s.hw * across
    s.half = s.hw * straight + s.hl * across
    return s
  }
  // Somebody ahead: step to one side of them (to the left by default), and slow down behind them.
  function mind(a, b, ux, uz, d) {
    if (a.state !== UP || a.wait > 0) return
    // "Ahead" is the way they mean to go, not the way they happen to be facing: stepping aside is
    // then always across their path, and cannot cancel it and leave them standing.
    const fx = a.gx, fz = a.gz, front = fx * ux + fz * uz
    if (front < 0.25) return
    const right = fx * uz - fz * ux, w = (1 - d / 2.4) * front * 1.5, to = right < -0.05 ? 1 : -1
    a.ax += -fz * to * w; a.az += fx * to * w
    if (d < 1.3 && front > 0.8 && (a.vx - b.vx) * ux + (a.vz - b.vz) * uz > 0.2) a.slow = min(a.slow, max(0.2, (d - 0.5) / 0.8))
  }
  // byCar: a car knock-down, counted in hits and knocked; fell() passes false.
  function knock(p, c, lat, byCar = true) {
    const s = c.s, far = min(9, 0.9 + 0.3 * s), to = (abs(lat) > 0.1 ? sign(lat) : p.seed > 0.5 ? 1 : -1) * min(2.4, 1 + 0.05 * s)
    if (byCar) {
      hits.push({ x: p.x, z: p.z, y: ground(p.x, p.z) + 0.9 * p.size, speed: s, by: c.k, p })
      knocked++
    }
    p.state = THROWN; p.t = 0
    p.T = min(1.15, 0.45 + 0.03 * s)
    p.apex = min(1.3, 0.15 + 0.06 * s)
    p.x0 = p.x; p.z0 = p.z
    p.tx = c.ux * far - c.uz * to; p.tz = c.uz * far + c.ux * to
    // Not through a wall.
    for (let n = 0; n < 5 && city.inBuilding(p.x0 + p.tx, p.z0 + p.tz); n++) { p.tx *= 0.55; p.tz *= 0.55 }
    // Struck from behind, the feet go from under them and they land on their back; from in front,
    // they go over forwards. A harder hit turns them right over once or twice on the way.
    const facing = sin(p.h) * c.ux - cos(p.h) * c.uz
    p.lie = facing >= 0 ? 1 : -1
    p.spin = p.lie * (PI / 2 + TAU * (s > 22 ? 2 : s > 9 ? 1 : 0))
    p.hTo = atan2(c.ux, -c.uz) + (facing >= 0 ? 0 : PI)
    p.downFor = min(9, 2.5 + 0.25 * s) + random() * 1.5
    p.hard = s
    p.fx = c.x; p.fz = c.z
    p.vx = p.vz = 0
    p.fear = p.wait = p.dodge = p.hop = p.head = p.wary = 0
    p.act = 0
    p.face = null
  }
  // On the way down, on the ground, and getting up again.
  function fallen(p, dt) {
    p.t += dt
    if (p.state === THROWN) {
      const u = min(1, p.t / p.T), k = u * (2 - u)
      p.x = p.x0 + p.tx * k; p.z = p.z0 + p.tz * k
      p.lift = 4 * p.apex * u * (1 - u)
      p.tilt = p.spin * k
      p.limp = min(1, u * 5)
      p.bend = -sin(PI * u)
      p.gait *= max(0, 1 - 8 * dt)
      p.h += wrap(p.hTo - p.h) * (1 - exp(-6 * dt))
      if (u >= 1) { p.state = DOWN; p.t = 0; p.tilt = (p.lie * PI) / 2; p.lift = 0; p.bend = 0; p.gait = 0 }
    } else if (p.state === DOWN) {
      if (p.t >= p.downFor) { p.state = RISING; p.t = 0 }
    } else {
      const u = min(1, p.t / RISE)
      p.tilt = ((p.lie * PI) / 2) * (1 - ease(0.08, 0.72, u))
      p.limp = 1 - ease(0, 0.35, u)
      p.bend = ease(0.1, 0.45, u) * (1 - ease(0.6, 1, u))
      if (u >= 1) {
        p.state = UP; p.tilt = p.limp = p.bend = 0
        rejoin(p)
        // A light knock and they are off at a run; a hard one and they walk away slowly.
        if (p.hard < 9) { p.fear = 3 + random() * 2; p.delay = 0; p.think = 0 } else p.shaken = 25
      }
    }
  }
  // One person on their feet: decide where they want to go this moment, then move them.
  function walk(p, dt) {
    let wx = 0, wz = 0, acc = 3.5, quick = 7, gaze = null
    p.shaken = max(0, p.shaken - dt)
    // A car coming: is this person in its way, and near enough in time or distance to have noticed?
    let threat = null, when = 1e9, where = 0
    for (const c of shapes) {
      const rx = p.x - c.x, rz = p.z - c.z
      if (abs(rx) + abs(rz) > 90) continue
      if (c.s < 1) {
        // Standing or creeping: walk round it.
        const f = rx * c.fx + rz * c.fz, l = rz * c.fx - rx * c.fz
        if (abs(f) < c.hl + 1.2 && abs(l) < c.hw + 1) { const to = l >= 0 ? 1.3 : -1.3; p.ax += -c.fz * to; p.az += c.fx * to }
        continue
      }
      const ahead = rx * c.ux + rz * c.uz - c.front - BODY
      if (ahead < -2 * c.front - 1 || ahead > max(5, c.s * p.notice)) continue
      const lat = rz * c.ux - rx * c.uz
      if (abs(lat) > c.half + BODY + 0.6) continue
      if (ahead / c.s < when) { when = ahead / c.s; threat = c; where = lat }
    }
    // Half across a freeway there is no stepping back: head down and run for it.
    const leg = p.path?.[p.leg], committed = leg?.run && p.fear <= 0
    if (threat && committed) { gaze = atan2(threat.x - p.x, p.z - threat.z); p.rush = 1 }
    else if (threat) {
      gaze = atan2(threat.x - p.x, p.z - threat.z)
      p.wary += dt
      if (p.wary >= p.reflex) {
        // Straight out of its path, to whichever side is nearer. With no time left, a jump.
        const to = abs(where) > 0.15 ? sign(where) : p.seed > 0.5 ? 1 : -1
        if (p.dodge <= 0 && when < 0.7 && threat.s > 4) p.hop = HOP
        p.ux = -threat.uz * to; p.uz = threat.ux * to
        p.dodge = 0.45
        p.hurry = threat.s > 4 ? 1.15 : 0.6
        if (p.wait > 0) { p.wait = 0; p.face = null; if (p.act > 1) p.act = 0 }
      }
    } else p.wary = max(0, p.wary - dt)
    p.dodge = max(0, p.dodge - dt)
    if (p.dodge > 0) {
      wx = p.ux * p.run * p.hurry; wz = p.uz * p.run * p.hurry
      acc = 18; quick = 14
    } else if (p.fear > 0) {
      p.fear -= dt
      gaze = null
      if (p.delay > 0) { p.delay -= dt; gaze = atan2(p.fx - p.x, p.z - p.fz) } // has not taken it in yet
      else {
        p.think -= dt
        if (p.think <= 0) {
          // Directly away, or round the corner of a building rather than into it.
          p.think = 0.2
          let ax = p.x - p.fx, az = p.z - p.fz
          const d = sqrt(ax * ax + az * az) || 1
          ax /= d; az /= d
          p.ux = ax; p.uz = az
          for (let ti = 0; ti < TURNS.length; ti++) {
            const t = TURNS[ti], ct = cos(t), st = sin(t)
            const ux = ax * ct - az * st, uz = ax * st + az * ct
            if (!city.inBuilding(p.x + ux * 1.5, p.z + uz * 1.5)) { p.ux = ux; p.uz = uz; break }
          }
        }
        wx = p.ux * p.run + p.ax * 0.5; wz = p.uz * p.run + p.az * 0.5
        acc = 8; quick = 10
      }
      if (p.fear <= 0) rejoin(p)
    } else if (p.path) {
      // Point to point (send). go: may they set out yet? run: at a run. climb: over something this high.
      p.climb = 0
      if (!leg) gaze = p.h + 0.6 * sin(time.value * 0.5 + p.seed * 50)
      else if (leg.go && !leg.off && !(leg.off = leg.go(p, dt))) gaze = leg.look ?? null
      else {
        const dx = leg.x - p.x, dz = leg.z - p.z, d = sqrt(dx * dx + dz * dz)
        if (leg.far === undefined) leg.far = d
        const pace = leg.run ? p.run * (1.05 + 0.25 * (p.rush ?? 0)) : leg.climb ? 0.9 : p.pace * (leg.pace ?? 1)
        if (leg.climb) p.climb = leg.climb * sin(PI * min(1, max(0, 1 - d / (leg.far || 1))))
        if (d < 0.3) { p.leg++; p.rush = 0; if (p.leg >= p.path.length) { p.face = p.h } }
        else { wx = (dx / d) * pace; wz = (dz / d) * pace; acc = 6; quick = 9 }
      }
    } else if (p.wait > 0) {
      p.wait -= dt
      if (p.wait <= 0) { p.face = null; if (p.act > 1) p.act = 0 }
      else if (gaze === null) gaze = p.h + 0.5 * sin(time.value * 0.35 + p.seed * 50) // looking about
    } else {
      // The mark keeps ahead of them along the pavement, however far to one side they have stepped.
      const sinCh = sin(p.ch), cosCh = cos(p.ch)
      let dx = p.cx - p.x, dz = p.cz - p.z
      const on = dx * sinCh - dz * cosCh
      if (on < LEAD) { advance(p, min(LEAD - on + 0.02, 8 * dt)); dx = p.cx - p.x; dz = p.cz - p.z }
      const d = sqrt(dx * dx + dz * dz)
      // A small figure (a child) takes shorter steps and does not keep an adult's pace.
      const pace = (p.jog ? 0.78 * p.run : p.pace) * (0.4 + (0.6 * p.size) / p.scale) * (p.shaken > 0 ? 0.6 : 1) * p.slow * min(1, d / 0.4)
      if (d > 1e-3) { p.gx = dx / d; p.gz = dz / d; wx = p.gx * pace; wz = p.gz * pace }
      if (p.drunk) {
        const w = sin(time.value * 1.25 + p.seed * 40) * 0.55 * p.drunk, slow = 1 - 0.35 * p.drunk
        wx = wx * slow - p.gz * w; wz = wz * slow + p.gx * w
        if (random() < 0.06 * dt) { p.wait = 1.5 + random() * 4; p.face = null }
        if (p.reel > 0) { p.reel -= dt; if (p.reel <= 0) p.lane = p.home }
        else if (random() < 0.03 * dt * p.drunk) { p.home = p.lane; p.lane = -2.2; p.reel = 2 + random() * 2 }
      }
      const ox = -cosCh * p.dir * p.side, oz = -sinCh * p.dir * p.side, off = p.ax * ox + p.az * oz
      if (off < 0 && -dx * ox - dz * oz < -0.8) { p.ax -= off * ox; p.az -= off * oz }
      const push = sqrt(p.ax * p.ax + p.az * p.az), k = push > 1.3 ? 1.3 / push : 1
      wx += p.ax * k; wz += p.az * k
    }
    const ex = wx - p.vx, ez = wz - p.vz, e = sqrt(ex * ex + ez * ez), k = e > acc * dt ? (acc * dt) / e : 1
    p.vx += ex * k; p.vz += ez * k
    p.x += p.vx * dt; p.z += p.vz * dt
    const sp = sqrt(p.vx * p.vx + p.vz * p.vz)
    if (p.dodge > 0 || p.fear > 0) { p.gx = sp > 0.2 ? p.vx / sp : sin(p.h); p.gz = sp > 0.2 ? p.vz / sp : -cos(p.h) }
    p.h += max(-quick * dt, min(quick * dt, wrap((sp > 0.3 ? atan2(p.vx, -p.vz) + (p.back ? PI : 0) : p.face ?? p.h) - p.h) * (1 - exp(-quick * dt))))
    p.head += ((gaze === null ? 0 : max(-1.2, min(1.2, wrap(gaze - p.h)))) - p.head) * (1 - exp(-6 * dt))
    // The stride is driven by the ground covered, so the feet do not slide.
    const g = sp <= p.pace ? sp / p.pace : 1 + min(1, (sp - p.pace) / (p.run - p.pace))
    p.gait += (g - p.gait) * min(1, 8 * dt)
    // back: walking backwards (oddballs.js), so the stride runs the other way.
    p.phase = (p.phase + (p.back ? 1 : 0) + ((p.back ? -1 : 1) * sp * dt) / (p.size * strideLength(p.gait, p.seed))) % 1
    if (p.hop > 0) { p.hop = max(0, p.hop - dt); p.lift = 0.28 * sin((PI * p.hop) / HOP) } else p.lift = p.climb || 0
    // A drunk sways where he stands and walks with an uneven step.
    if (p.drunk) { p.limp = 0.3 * p.drunk; p.tilt = 0.1 * p.drunk * sin(time.value * 1.7 + p.seed * 30) }
  }
  // A car's outline against one person, after everybody has moved.
  const within = (c, f, l) => (c.boxed ? abs(f) < c.hl + BODY && abs(l) < c.hw + BODY : f * f + l * l < (c.hl + BODY) * (c.hl + BODY))
  function touch(p, c, dt) {
    const rx = p.x - c.x, rz = p.z - c.z
    if (abs(rx) + abs(rz) > c.hl + c.hw + 2 + c.s * dt) return
    const f = rx * c.fx + rz * c.fz, l = rz * c.fx - rx * c.fz
    let inside = within(c, f, l)
    if (!inside && c.s * dt > 0.5) {
      // A fast car covers metres in a frame: look at where it was on the way here as well.
      const vf = (c.vx * c.fx + c.vz * c.fz) * dt, vl = (c.vz * c.fx - c.vx * c.fz) * dt
      inside = within(c, f + vf * 0.5, l + vl * 0.5) || within(c, f + vf, l + vl)
    }
    if (!inside) return
    if (p.state !== UP) {
      // Already down: not struck again, in nobody's way, and stays down while a car is over them.
      if (p.state === DOWN) p.t = min(p.t, p.downFor - 0.6)
      return
    }
    if (c.s >= HIT_SPEED) return knock(p, c, rz * c.ux - rx * c.uz)
    // Slowly: moved out of the outline by the nearest side, and not left walking into it.
    let nx, nz, far
    if (c.boxed) {
      const pf = c.hl + BODY - abs(f), pl = c.hw + BODY - abs(l)
      const to = l >= 0 ? 1 : -1
      if (pl <= pf + (c.s > 0.3 ? 0.4 : 0)) { nx = -c.fz * to; nz = c.fx * to; far = pl }
      else {
        // Pushed by the bumper of a car still creeping forward: they shuffle off to the side of it.
        nx = f >= 0 ? c.fx : -c.fx; nz = f >= 0 ? c.fz : -c.fz; far = pf
        if (c.s > 0.3) { p.x += -c.fz * to * 1.5 * dt; p.z += c.fx * to * 1.5 * dt }
      }
    } else {
      const d = hypot(rx, rz)
      nx = d > 1e-6 ? rx / d : 1; nz = d > 1e-6 ? rz / d : 0; far = c.hl + BODY - d
    }
    p.x += nx * (far + 0.01); p.z += nz * (far + 0.01)
    const into = p.vx * nx + p.vz * nz
    if (into < 0) { p.vx -= into * nx; p.vz -= into * nz }
  }
  function draw() {
    const nPeople = people.length
    if (nPeople === 0 && lastTotalCount === 0 && !dirty) return
    lastTotalCount = nPeople
    const hasRigs = rigs.length > 0, rCount = rigs.length
    mesh.visible = !hasRigs && nPeople > 0
    for (let k = 0; k < rCount; k++) rigs[k].count = 0
    let fineChanged = fine.length !== lastFineLen
    lastFineLen = fine.length
    if (fine.length) {
      for (let k = 0; k < fine.length; k++) fine[k].count = 0
      // The nearest few. Someone already drawn finely keeps it a little further out, so nobody flickers.
      nearest.length = 0
      const reach = closeReach * closeReach
      for (let i = 0; i < nPeople; i++) {
        const p = people[i]
        p._wasFine = !!p.fine
        const d = p._d2 * (p.fine ? 0.8 : 1)
        p.fine = false
        if (d < reach) { p._near = d; nearest.push(p) }
      }
      nearest.sort((a, b) => a._near - b._near)
      if (nearest.length > closeUp) nearest.length = closeUp
      for (let i = 0, nl = nearest.length; i < nl; i++) nearest[i].fine = true
      if (!fineChanged) {
        for (let i = 0; i < nPeople; i++) {
          if (!!people[i].fine !== people[i]._wasFine) { fineChanged = true; break }
        }
      }
    }
    const writeColours = dirty || fineChanged
    for (let i = 0; i < nPeople; i++) {
      const p = people[i], r = p.fine && fine.length ? fine[p.kind % rCount] : hasRigs ? rigs[p.kind % rCount] : mesh, j = hasRigs ? r.count++ : i, a = r.geometry.attributes
      if (hasRigs || dirty || p._moved) {
        p.size = p.scale * r.userData.size
        if (dirty || p._moved) { p._y = ground(p.x, p.z); p._moved = false }
        // Heading 0 faces north (−z) and grows clockwise. The figure looks along local +z.
        q.setFromAxisAngle(up, PI - p.h)
        m.compose(v.set(p.x, p._y + p.lift, p.z), q, one.set(p.size * p.girth, p.size, p.size))
        r.setMatrixAt(j, m)
        const gait = a.aGait.array, pose = a.aPose.array, o = 4 * j
        gait[o] = p.phase; gait[o + 1] = p.gait; gait[o + 2] = p.tilt; gait[o + 3] = p.seed
        pose[o] = (p.act === 3 && p.round ? 8 : p.act) + r.userData.armX; pose[o + 1] = -p.head; pose[o + 2] = p.limp; pose[o + 3] = p.bend
      }
      // Re-pack static clothing/skin buffers only when membership or close-up rig assignment changed.
      if (writeColours) { a.aTop.array.set(p.top, 3 * j); a.aLegs.array.set(p.legs, 3 * j); a.aSkin.array.set(p.skin, 4 * j) }
    }
    mesh.count = hasRigs ? 0 : nPeople
    if (hasRigs) {
      for (let k = 0; k < rCount + fine.length; k++) {
        const r = k < rCount ? rigs[k] : fine[k - rCount], a = r.geometry.attributes
        r.visible = r.count > 0
        if (r.count > 0 || dirty) {
          r.instanceMatrix.needsUpdate = a.aGait.needsUpdate = a.aPose.needsUpdate = true
          if (writeColours) a.aTop.needsUpdate = a.aLegs.needsUpdate = a.aSkin.needsUpdate = true
        }
      }
    } else if (mesh.count > 0 || lastMeshCount > 0 || dirty) {
      const a = mesh.geometry.attributes
      mesh.instanceMatrix.needsUpdate = a.aGait.needsUpdate = a.aPose.needsUpdate = true
      if (dirty) a.aTop.needsUpdate = a.aLegs.needsUpdate = a.aSkin.needsUpdate = true
      lastMeshCount = mesh.count
    }
    dirty = false
  }
  return {
    ready,
    people,
    // This frame's knock-downs: { x, z, y, speed, by, p }, `by` the index of the car in `cars`, p the person.
    hits,
    get count() { return people.length },
    // Knocked over and not yet back on their feet; running from something; knocked over so far.
    get down() { return down },
    get fleeing() { return fleeing },
    get knocked() { return knocked },
    // cars: [{ x, z, vx, vz, h?, length?, width?, r? }], the player first. With a heading the outline is
    // the car's own box (4.3 × 1.8 m unless given), without one a circle of radius r.
    // busy: 0..1 share of capacity wanted.
    update(dt, car, cars = [car], busy = 1) {
      dt = min(0.1, max(0, dt || 0))
      tick = (tick + 1) % 3
      time.value = (time.value + dt) % 3600
      hits.length = 0
      const want = floor(capacity * busy)
      for (let tries = 0; people.length < want && tries < (started ? 2 : 400); tries++) spawn(car, started, want)
      started = true
      shapes.length = cars.length
      for (let k = 0; k < cars.length; k++) shape(cars[k], k)
      const carX = car.x, carZ = car.z, nP = people.length
      for (let i = 0; i < nP; i++) {
        const p = people[i], dx = p.x - carX, dz = p.z - carZ
        p.ax = 0; p.az = 0; p.slow = 1
        p._d2 = dx * dx + dz * dz
      }
      // Skip steering avoidance (mind) beyond the 140 m render ring while still preventing overlaps.
      for (let i = 0; i < nP; i++) {
        const a = people[i]
        const farPair = a._d2 >= 19600 && a.state === UP && a.fear <= 0
        const maxD2 = farPair ? 0.25 : 5.76
        for (let j = i + 1; j < nP; j++) {
          const b = people[j], dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz
          if (d2 > maxD2) continue
          const d = sqrt(d2) || 0.001, ux = dx / d, uz = dz / d
          if (!farPair) {
            mind(a, b, ux, uz, d)
            mind(b, a, -ux, -uz, d)
          }
          if (d < 0.5 && a.state === UP && b.state === UP) {
            const ka = a.wait > 0 === b.wait > 0 ? 0.5 : a.wait > 0 ? 0 : 1, kb = 1 - ka, apart = min(0.5 - d, 6 * dt)
            a.x -= ux * apart * ka; a.z -= uz * apart * ka
            b.x += ux * apart * kb; b.z += uz * apart * kb
            a._moved = b._moved = true
          }
        }
      }
      // Distance-tiered AI/animation update:
      //   < 60 m (d2 < 3600): full AI + animation every frame
      //   60-140 m (d2 < 19600): throttled AI (every 3rd frame) with lightweight stride/position step
      //   >= 140 m: skipped unless hit, falling, rising, fleeing, dodging, or settling from a run
      const fullStep = dt >= 0.08
      for (let i = people.length - 1; i >= 0; i--) {
        const p = people[i]
        if (p.e.dead || p._d2 > (p.path ? 122500 : 57600) || (p.path && p.leg >= p.path.length && (p.leaves || p._d2 > 6400)) || (people.length > want && p.state === UP && !p.pin && !p.drunk && !p.path && random() < 0.02)) { p.gone = true; drop(i); continue }
        const v2 = p.vx * p.vx + p.vz * p.vz
        const urgent = p.path || p.state !== UP || p.fear > 0 || p.dodge > 0 || p.hop > 0 || v2 > p.pace * p.pace * 2.5
        if (!urgent && p._d2 >= 19600) {
          p._dt = 0
          // Keep phase locked to residual velocity so calm walkers never desync stride/speed.
          if (v2 > 0) {
            const sp = sqrt(v2)
            p.x += p.vx * dt; p.z += p.vz * dt
            p.phase = (p.phase + (sp * dt) / (p.size * strideLength(p.gait, p.seed))) % 1
            p._moved = true
          }
          continue
        }
        if (!urgent && !fullStep && p._d2 >= 3600 && (i + tick) % 3 !== 0) {
          p._dt += dt
          if (v2 > 0) {
            const sp = sqrt(v2)
            p.x += p.vx * dt; p.z += p.vz * dt
            p.phase = (p.phase + (sp * dt) / (p.size * strideLength(p.gait, p.seed))) % 1
            p._moved = true
          }
          continue
        }
        if (p._dt > 0) {
          if (p.wait > 0) p.wait = max(0, p.wait - p._dt)
          p._dt = 0
        }
        if (p.state === UP) walk(p, dt)
        else fallen(p, dt)
        p._moved = true
      }
      down = fleeing = 0
      const sLen = shapes.length
      for (let i = 0, n = people.length; i < n; i++) {
        const p = people[i]
        for (let k = 0; k < sLen; k++) touch(p, shapes[k], dt)
        if (p.state !== UP) { down++; p._moved = true }
        else if (p.fear > 0 && p.delay <= 0) fleeing++
      }
      draw()
    },
    // People who belong to a place rather than the pavement (streetTrade.js): a vendor behind a stall, a
    // group standing outside a tavern or a bottle store, people leaving one drunk. spots: [{ key, x, z, h,
    // kind: 'vendor' | 'group' | 'drunk' | 'cast', n, drunk }] near the car. A cast (streetmoments.js) says who
    // stands where: cast: [{ role, x, z, h, act, figure, top?, legs? }]. A spot that is no longer listed lets its
    // people go: those still standing there are removed, and anyone who has walked off walks on.
    hold(spots) {
      const live = new Set()
      for (const s of spots) {
        live.add(s.key)
        if (held.has(s.key)) continue
        const hit = city.nearestRoad(s.x, s.z, 60, fits)
        if (!hit || !fits(hit.e)) continue
        const made = [], n = s.n ?? 1, turn = random() * TAU
        for (let k = 0; k < n; k++) {
          // Full: the passer-by furthest from here makes room.
          if (people.length >= capacity) {
            let far = -1, fd = 0
            for (let i = 0; i < people.length; i++) {
              const q = people[i], d = hypot(q.x - s.x, q.z - s.z)
              if (!q.pin && !q.drunk && !q.path && q.state === UP && d > fd) { fd = d; far = i }
            }
            if (far < 0) break
            drop(far)
          }
          const p = person(hit.e, min(hit.e.len, max(0, hit.s)), 1, random() < 0.5 ? 1 : -1, random() * 0.9)
          if (s.kind === 'cast') {
            const c = s.cast[k], kind = FIGURES.indexOf(c.figure)
            if (kind >= 0) wear(p, kind)
            p.x = c.x; p.z = c.z
            p.h = p.face = c.h
            p.act = c.act; p.role = c.role; p.drunk = c.drunk ?? 0
            if (c.top !== undefined) p.top = colour.setHex(c.top).toArray()
            if (c.legs !== undefined) p.legs = colour.setHex(c.legs).toArray()
          } else if (s.kind === 'group') {
            // Standing in a loose ring, talking.
            const t = turn + (k * TAU) / n + (random() - 0.5) * 0.4, r = n === 2 ? 0.5 : 0.65
            p.x = s.x + sin(t) * r; p.z = s.z - cos(t) * r
            p.h = p.face = t + PI
            p.act = random() < 0.7 ? 2 : 3
            p.drunk = random() < (s.drunk ?? 0) ? 0.5 + 0.4 * random() : 0
          } else if (s.kind === 'vendor') {
            p.x = s.x; p.z = s.z
            p.h = p.face = s.h
            p.act = random() < 0.5 ? 3 : 0
          } else {
            p.x = s.x + (random() - 0.5) * 2; p.z = s.z + (random() - 0.5) * 2
            p.drunk = 0.7 + 0.3 * random()
          }
          if (city.inBuilding(p.x, p.z)) continue
          if (s.kind !== 'drunk') { p.wait = 1e9; p.pin = s.key }
          rejoin(p)
          people.push(p)
          made.push(p)
          dirty = true
        }
        held.set(s.key, made)
      }
      for (const [key, list] of held) {
        if (live.has(key)) continue
        for (const p of list) {
          const i = people.indexOf(p)
          if (i >= 0 && p.pin === key && p.state === UP && p.wait > 0) drop(i)
          else p.pin = null
        }
        held.delete(key)
      }
    },
    // Somebody with their own way to go, off the pavements (crossers.js): path [{ x, z, run?, climb?, pace?, go?, look? }]
    // from its first point; go(p, dt) is asked until it says yes. e: a street of the tile they are on. Grown-ups only.
    // Returns the person ({ x, z, state, leg, gone }) or null when there is no room. leaves: at the end of the path they
    // are gone, through a door or into a car. redirect(p, path, leaves) sends somebody on another way from where they are.
    redirect(p, path, leaves = false) { if (!p.gone) Object.assign(p, { path: [{ x: p.x, z: p.z }, ...path], leg: 1, face: null, leaves }) },
    send(e, path, { figure = null, top, legs, act = 0, leaves = false } = {}) {
      if (people.length >= capacity) {
        let far = -1, fd = 3600
        for (let i = 0; i < people.length; i++) { const q = people[i]; if (!q.pin && !q.drunk && !q.path && q.state === UP && q._d2 > fd) { fd = q._d2; far = i } }
        if (far < 0) return null
        drop(far)
      }
      const p = person(e, 1, 1, 1, 0)
      let kind = figure ? FIGURES.indexOf(figure) : p.kind
      if (kind < 0 || kind === CHILD) kind = 0
      if (kind !== p.kind) wear(p, kind)
      if (top !== undefined) p.top = colour.setHex(top).toArray()
      if (legs !== undefined) p.legs = colour.setHex(legs).toArray()
      Object.assign(p, { x: path[0].x, z: path[0].z, path, leg: 1, act, jog: false, leaves })
      if (path[1]) p.h = atan2(path[1].x - p.x, p.z - path[1].z)
      p._d2 = 0
      people.push(p)
      dirty = true
      return p
    },
    // For whoever leads people about (taxipeople.js): gone, because he got into a taxi; free to walk the pavement
    // again; and dressed for a part (a figure of FIGURES, the colours of the top and the trousers).
    remove(p) { const i = people.indexOf(p); if (i >= 0) drop(i) },
    release(p) { p.path = p.face = null; p.act = p.wait = 0; rejoin(p) },
    dress(p, figure, top, legs) {
      wear(p, max(0, FIGURES.indexOf(figure)))
      p.top = colour.setHex(top).toArray()
      p.legs = colour.setHex(legs).toArray()
      dirty = true
    },
    // Something frightening at (x, z): everyone on their feet within `radius` runs from it for about
    // `seconds`, those further off a moment later. Returns how many took fright.
    scare(x, z, radius = 40, seconds = 6) {
      let n = 0
      const r2 = radius * radius
      for (const p of people) {
        const dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz
        if (p.state !== UP || d2 > r2) continue
        const d = sqrt(d2)
        p.fear = max(p.fear, seconds * (0.75 + 0.5 * random()))
        p.delay = (0.5 * d) / radius + 0.3 * random()
        p.fx = x; p.fz = z
        p.think = 0
        p.wait = 0; p.face = null
        if (p.act > 1) p.act = 0
        p._moved = true
        n++
      }
      return n
    },
    fell(x, z, radius = 3, from = null) {
      let i = -1, best2 = radius * radius
      for (let k = 0; k < people.length; k++) {
        const p = people[k], dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz
        if (p.state === UP && d2 <= best2) { best2 = d2; i = k }
      }
      if (i < 0) return -1
      const p = people[i]
      let ux = from ? p.x - from.x : sin(p.h), uz = from ? p.z - from.z : -cos(p.h)
      const d = sqrt(ux * ux + uz * uz) || 1
      ux /= d; uz /= d
      knock(p, { s: 2, ux, uz, x: from?.x ?? p.x - ux, z: from?.z ?? p.z - uz }, 0, false)
      p.downFor = Infinity
      p.pin = null; p.wait = 0; p._moved = true
      return i
    },
    clear() {
      people.length = 0; hits.length = 0
      held.clear()
      down = fleeing = 0
      mesh.count = 0
      for (const r of [...rigs, ...fine]) r.count = 0
      started = false
    },
    dispose() {
      gone = true
      for (const r of [...rigs, ...fine, mesh]) { scene.remove(r); r.geometry.dispose(); r.dispose() }
      material.dispose()
      depth.dispose()
    },
  }
}
