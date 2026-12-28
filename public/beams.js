// Car lights at night: the shape of a dipped headlamp beam, and what makes it read as one.
//
// A dipped beam (low beam) is not a cone. It throws a wide, flat band of light along the road with a sharp
// top edge, the cut-off, set just below the horizon so oncoming drivers are not dazzled. Where traffic
// keeps left (South Africa), the cut-off steps up by about 15° on the left, so the kerb, the pavement and
// the signs are lit further ahead. The brightest part sits just below the cut-off, a little left of centre,
// and the road right in front of the bumper gets less (it is near, so the light is strong there anyway).
// Two lamps 1.4 m apart merge into one pattern a few metres ahead.
//
// Here:
//   lowBeam(x, y)        the pattern, 0..1. x, y: the tangent of the angle from the beam's axis divided by
//                        tan(SPREAD), so -1..1 across the spotlight's frustum; +x is the car's right, +y up.
//   CUTOFF, KICK         the cut-off's height and the kerb-side step (tangent units, as x and y)
//   cookie(THREE, size)  lowBeam as a SpotLight.map: one spotlight with it lights the road as two dipped
//                        lamps do. three r180 projects a spotlight's map with or without shadows.
//   fan(THREE, size)     the same beam as it lands on a flat road, seen from above: a ground pool for
//                        the traffic, which has no lights of its own (commuters.js). Its v runs from the
//                        bumper (0) to the far end (1).
//   createBeams(THREE, { width, length, height })  the visible shafts of the two headlamps in the air,
//                        one draw. beams.update({ night, haze, wet }) sets how much they show: a clear night
//                        barely, rain or mist plainly. It has no light of its own: it is what the eye sees.
//   SPREAD               the spotlight's half-angle (radians) the cookie is drawn for
export const SPREAD = 0.62
const T = Math.tan(SPREAD)
// The cut-off: 0.9° below the axis (the light is aimed level), and the kerb-side step of 15°, at most 3.4°
// above the cut-off.
export const CUTOFF = Math.tan((-0.9 * Math.PI) / 180) / T
export const KICK = { start: -0.03, slope: Math.tan((15 * Math.PI) / 180), most: Math.tan((3.4 * Math.PI) / 180) / T }

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
// The cut-off's height at x: level on the right and in the middle, stepping up on the left (the kerb).
export function edge(x) {
  return CUTOFF + Math.min(KICK.most, Math.max(0, KICK.start - x) * KICK.slope)
}

export function lowBeam(x, y) {
  const top = edge(x)
  // Sharp at the cut-off: a real lamp's edge is about half a degree soft.
  const under = 1 - smooth(top - 0.012, top + 0.006, y)
  // The hot zone just under the cut-off, a little to the left, and the wide spread either side.
  const dy = y - (top - 0.045)
  const hot = Math.exp(-((x + 0.05) ** 2) / (2 * 0.2 ** 2) - (dy * dy) / (2 * 0.06 ** 2))
  const wide = 0.42 * Math.exp(-(x * x) / (2 * 0.55 ** 2) - ((y - top + 0.12) ** 2) / (2 * 0.3 ** 2))
  // Less on the road right in front of the bumper (steep below the axis), and nothing at the frame's edge.
  const near = 0.3 + 0.7 * smooth(-0.95, -0.25, y)
  const rim = smooth(1, 0.82, Math.abs(x)) * smooth(1, 0.82, Math.abs(y))
  // A little scatter above the cut-off: signs and the fronts of buildings catch some light.
  const glare = 0.012 * Math.exp(-(x * x) / 0.18) * smooth(top + 0.5, top, y)
  return Math.min(1, (under * Math.min(1, hot + wide) * near + glare) * rim)
}

// The beam's landing on a flat road, seen from above (u across, v along). The lamp sits `height` above
// the road and the band runs from the bumper to where the cut-off meets the road.
export function poolAt(u, v, { height = 0.7, reach = 16, width = 6 } = {}) {
  const ahead = 0.6 + v * reach, side = (u - 0.5) * width
  const x = side / ahead / T, y = -height / ahead / T
  // The light spreads, so a far patch of road gets less of it; the pattern's own fall-off does the rest.
  // Out to nothing at the sides and the far end too: this is laid on the road as a flat rectangle, and any
  // light left at its edge shows as a straight cut across the tar.
  return lowBeam(x, y) * Math.min(1, 9 / (ahead + 3)) * smooth(0, 0.08, v) * smooth(1, 0.7, v) * smooth(0.5, 0.34, Math.abs(u - 0.5))
}

function canvasOf(size, h, draw) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, h) : Object.assign(document.createElement('canvas'), { width: size, height: h })
  const g = c.getContext('2d'), img = g.createImageData(size, h)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < size; i++) {
      const [r, gr, b, a] = draw(i, j)
      const o = (j * size + i) * 4
      img.data[o] = r; img.data[o + 1] = gr; img.data[o + 2] = b; img.data[o + 3] = a
    }
  g.putImageData(img, 0, 0)
  return c
}

export function cookie(THREE, size = 256) {
  // Row 0 of a canvas is its top; with flipY that is v = 1, up.
  const c = canvasOf(size, size, (i, j) => {
    const x = ((i + 0.5) / size) * 2 - 1, y = 1 - ((j + 0.5) / size) * 2
    // A warm centre and a slightly cooler spread, as a halogen-to-LED mix looks on tarmac.
    const v = lowBeam(x, y), w = Math.round(255 * Math.sqrt(v))
    return [w, Math.round(w * 0.97), Math.round(w * 0.9), 255]
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  t.generateMipmaps = false
  t.minFilter = t.magFilter = THREE.LinearFilter
  return t
}

export function fan(THREE, size = 64) {
  // u across (left to right as the car sees it), v from the bumper (0) to the far end (1).
  const data = new Uint8Array(size * size * 4)
  let most = 0
  const raw = new Float32Array(size * size)
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const p = poolAt((i + 0.5) / size, (j + 0.5) / size)
      raw[j * size + i] = p
      most = Math.max(most, p)
    }
  for (let k = 0; k < raw.length; k++) {
    data[k * 4] = data[k * 4 + 1] = data[k * 4 + 2] = 255
    data[k * 4 + 3] = Math.round(255 * Math.min(1, raw[k] / (most || 1)))
  }
  const t = new THREE.DataTexture(data, size, size)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

// The shafts: two open cones from the lamps along the beam, drawn additively and soft at their sides. The
// brightness falls along the shaft and is strongest where the eye looks through the most air (the
// middle of a cone seen side-on).
export function createBeams(THREE, { width = 1.8, length = 4.4, height = 0.72, reach = 20, spread = 0.2 } = {}) {
  const parts = []
  for (const s of [-1, 1]) {
    // Narrow at the lamp (y 0), wide at the far end (y reach); then laid along −z, the car's forward,
    // dipped 0.9° like the cut-off.
    const g = new THREE.CylinderGeometry(reach * Math.tan(spread), 0.09, reach, 18, 6, true)
    g.translate(0, reach / 2, 0)
    g.rotateX(-Math.PI / 2 - (0.9 * Math.PI) / 180)
    // Inboard of the corners, as the lamps sit.
    g.translate(s * (width / 2 - 0.28), height, -length / 2 - 0.05)
    parts.push(g)
  }
  const geometry = mergeTwo(THREE, parts[0], parts[1])
  const material = new THREE.ShaderMaterial({
    uniforms: { uStrength: { value: 0 }, uColour: { value: new THREE.Color(1, 0.95, 0.84) }, uApex: { value: -length / 2 - 0.05 }, uReach: { value: reach } },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      uniform float uApex;
      uniform float uReach;
      void main() {
        vAlong = clamp((uApex - position.z) / uReach, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      uniform float uStrength;
      uniform vec3 uColour;
      void main() {
        // Seen side-on, a shaft is brightest through its middle; seen along it, as the driver sees it,
        // the whole of it glows. Both faces are drawn, so each gives half.
        float side = abs(dot(normalize(vNormal), normalize(vView)));
        float fall = pow(1.0 - vAlong, 1.7) * smoothstep(0.0, 0.05, vAlong);
        float a = 0.5 * uStrength * fall * mix(0.1, 1.0, side * side);
        gl_FragColor = vec4(uColour * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'headlamp-shafts'
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  return {
    mesh,
    // night 0..1; haze: fog density, as scene.fog.density; wet: the weather's rain 0..1.
    update({ night = 0, haze = 0, wet = 0 } = {}) {
      const air = 0.05 + Math.min(1, haze * 900) * 0.25 + Math.min(1, wet) * 0.3
      const on = night > 0.3 ? smooth(0.3, 0.6, night) : 0
      material.uniforms.uStrength.value = on * air
      // Not drawn by day; the program is built on the first frame, while the mesh is still shown.
      mesh.visible = on > 0 || !mesh.userData.drawn
      mesh.userData.drawn = true
    },
    dispose() { geometry.dispose(); material.dispose() },
  }
}

// Helicopter volumetric searchlight cone + soft Gaussian ground pool.
// Fixes the hard-edged diagonal clipping veil seen when the chase camera approaches or enters a
// flat-opacity cylinder: radial edge^3 Fresnel feathering dissolves the cone silhouette to zero,
// and near-camera distance fading prevents a bright sheet from slashing across the viewport.
export function createSearchlight(THREE, { radius = 6.5, segments = 28 } = {}) {
  const coneGeo = new THREE.CylinderGeometry(0.14, 1, 1, segments, 1, true)
  coneGeo.translate(0, -0.5, 0)
  const coneMat = new THREE.ShaderMaterial({
    uniforms: {
      uStrength: { value: 0.14 },
      uTime: { value: 0 },
      uColour: { value: new THREE.Color(0.82, 0.91, 1.0) },
    },
    vertexShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vCamDist;
      void main() {
        vAlong = clamp(-position.y, 0.0, 1.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        vCamDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlong;
      varying vec3 vNormal;
      varying vec3 vView;
      varying float vCamDist;
      uniform float uStrength;
      uniform float uTime;
      uniform vec3 uColour;
      void main() {
        float edge = clamp(abs(dot(normalize(vNormal), normalize(vView))), 0.0, 1.0);
        float radial = edge * edge * edge;
        float camFade = smoothstep(4.5, 14.5, vCamDist);
        float headFade = smoothstep(0.0, 0.06, vAlong);
        float tailFade = 1.0 - smoothstep(0.74, 1.0, vAlong) * 0.6;
        float spread = 0.26 + 0.74 * (1.0 - vAlong) * (1.0 - vAlong);
        float mote = 0.93 + 0.07 * sin(vAlong * 24.0 - uTime * 2.1);
        float a = uStrength * radial * camFade * headFade * tailFade * spread * mote;
        gl_FragColor = vec4(uColour * a, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    toneMapped: false,
    fog: false,
  })
  const cone = new THREE.Mesh(coneGeo, coneMat)
  cone.name = 'chopper-searchlight-cone'
  cone.frustumCulled = false
  cone.renderOrder = 3

  const poolGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const poolMat = new THREE.ShaderMaterial({
    uniforms: {
      uPoolStrength: { value: 0.34 },
      uColour: { value: new THREE.Color(0.82, 0.91, 1.0) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vLocal;
      uniform float uPoolStrength;
      uniform vec3 uColour;
      void main() {
        float r2 = dot(vLocal, vLocal);
        if (r2 >= 1.0) discard;
        float r = sqrt(r2);
        float rim = 1.0 - smoothstep(0.16, 1.0, r);
        float core = exp(-r2 * 4.2);
        float fall = (0.34 * rim * rim + 0.66 * core) * (1.0 - smoothstep(0.82, 1.0, r));
        vec3 tint = mix(uColour, vec3(1.0, 0.99, 0.95), core * 0.65);
        gl_FragColor = vec4(tint * (fall * uPoolStrength), 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    fog: false,
  })
  const pool = new THREE.Mesh(poolGeo, poolMat)
  pool.name = 'chopper-searchlight-pool'
  pool.frustumCulled = false
  pool.renderOrder = -1

  const down = new THREE.Vector3(0, -1, 0)
  const aim = new THREE.Vector3()
  function update({ from, target, night = 0, haze = 0, wet = 0, time = 0, lit = true, radius: rad = radius } = {}) {
    const show = !!lit && night > 0.2
    cone.visible = pool.visible = show
    if (!show) return
    const n = smooth(0.2, 0.55, night)
    const air = 0.11 + Math.min(1, haze * 700) * 0.08 + Math.min(1, wet) * 0.09
    coneMat.uniforms.uStrength.value = n * air
    coneMat.uniforms.uTime.value = time
    poolMat.uniforms.uPoolStrength.value = n * (0.28 + Math.min(1, wet) * 0.12)
    if (from && target) {
      const dx = target.x - from.x, dy = target.y - from.y, dz = target.z - from.z
      const d = Math.hypot(dx, dy, dz) || 1
      cone.position.set(from.x, from.y, from.z)
      cone.scale.set(rad, d, rad)
      cone.quaternion.setFromUnitVectors(down, aim.set(dx / d, dy / d, dz / d))
      pool.position.set(target.x, target.y + 0.12, target.z)
      pool.scale.setScalar(rad)
    }
  }
  function dispose() {
    cone.removeFromParent()
    pool.removeFromParent()
    coneGeo.dispose()
    coneMat.dispose()
    poolGeo.dispose()
    poolMat.dispose()
  }
  return { cone, pool, update, dispose }
}

function mergeTwo(THREE, a, b) {
  const g = new THREE.BufferGeometry()
  for (const name of ['position', 'normal']) {
    const x = a.attributes[name].array, y = b.attributes[name].array, out = new Float32Array(x.length + y.length)
    out.set(x); out.set(y, x.length)
    g.setAttribute(name, new THREE.BufferAttribute(out, 3))
  }
  const n = a.attributes.position.count, ia = a.index.array, ib = b.index.array, index = new Uint32Array(ia.length + ib.length)
  index.set(ia)
  for (let k = 0; k < ib.length; k++) index[ia.length + k] = ib[k] + n
  g.setIndex(new THREE.BufferAttribute(index, 1))
  a.dispose(); b.dispose()
  return g
}
