// A workshop's board on two posts, painted by hand. One material, one picture: the posts take a dark corner of it.
import * as THREE from './three.module.min.js'

export function shopSign(name, { line = 'Panels  •  Lifts  •  Tyres  •  Taxis welcome', foot = 'Est. on forty rand', board = '#f4ead2', trim = '#16355f', ink = '#b3261e' } = {}) {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 288
  const g = c.getContext('2d')
  g.fillStyle = board; g.fillRect(0, 0, 768, 288)
  g.fillStyle = trim; g.fillRect(0, 0, 768, 26); g.fillRect(0, 226, 768, 62)
  g.fillStyle = '#ffb62e'; g.fillRect(0, 26, 768, 10)
  g.textAlign = 'center'
  g.fillStyle = ink
  g.font = 'italic 900 92px Barlow, sans-serif'
  g.fillText(name.toUpperCase(), 384, 138, 716)
  g.fillStyle = trim
  g.font = '700 40px Barlow, sans-serif'
  g.fillText(line, 384, 196, 700)
  g.fillStyle = '#fff'
  g.font = '700 34px Barlow, sans-serif'
  g.fillText(foot, 384, 268, 700)
  g.fillStyle = '#2a2d33'; g.fillRect(0, 280, 8, 8)
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const p = [], n = [], uv = [], idx = []
  const quad = (a, b, d, e, normal, u) => { const i = p.length / 3; for (const v of [a, b, d, e]) { p.push(...v); n.push(...normal) } uv.push(...u); idx.push(i, i + 1, i + 2, i, i + 2, i + 3) }
  const face = [0, 0, 1, 0, 1, 1, 0, 1], dark = Array(8).fill(0.004)
  const W = 1.9, B = 1.75, T = 3.18, D = 0.04
  quad([-W, B, D], [W, B, D], [W, T, D], [-W, T, D], [0, 0, 1], face)
  quad([W, B, -D], [-W, B, -D], [-W, T, -D], [W, T, -D], [0, 0, -1], face)
  for (const x of [-1.5, 1.5]) for (const [dx, dz, nx, nz] of [[0.06, 0, 0, 1], [0, -0.06, 1, 0], [-0.06, 0, 0, -1], [0, 0.06, -1, 0]]) {
    const ox = x + nx * 0.06, oz = nz * 0.06 - 0.13
    quad([ox - dx, 0, oz - dz], [ox + dx, 0, oz + dz], [ox + dx, T, oz + dz], [ox - dx, T, oz - dz], [nx, 0, nz], dark)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.7, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12, side: THREE.DoubleSide }))
  mesh.castShadow = true
  return mesh
}
