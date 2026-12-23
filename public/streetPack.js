// Indexed meshes exported by tools/street_assets.py. Typed views retain the original small buffer.
import * as THREE from './three.module.min.js'

export async function streetPack(name, base = new URL('./assets/', import.meta.url), query = '') {
  const [meta, data] = await Promise.all(['json', 'bin'].map(async ext => {
    const r = await fetch(new URL(name + '.' + ext + query, base))
    if (!r.ok) throw Error(name + '.' + ext + ' ' + r.status)
    return ext === 'json' ? r.json() : r.arrayBuffer()
  }))
  return (meta.props ?? meta.figures).map(p => {
    const attr = (type, field, size, normal = false) => new THREE.BufferAttribute(new type(data, ...p[field]), size, normal)
    const geometry = new THREE.BufferGeometry()
    geometry.name = p.name
    geometry.setAttribute('position', attr(Float32Array, 'position', 3))
    geometry.setAttribute('normal', attr(Int8Array, 'normal', 3, true))
    geometry.setIndex(attr(p.vertices < 65536 ? Uint16Array : Uint32Array, 'index', 1))
    if (p.part) {
      geometry.setAttribute('aPart', attr(Uint8Array, 'part', 1))
      geometry.setAttribute('aLimb', attr(Uint8Array, 'limb', 1))
      // Soft-tissue weights (chest or belly, then seat) for softbody.js, in people3 and people3c.
      if (p.soft) geometry.setAttribute('aSoft', attr(Uint8Array, 'soft', 2, true))
      // What each vertex is, for the close-up shading (walkers.js peopleSurface), in people4.
      if (p.look) geometry.setAttribute('aLook', attr(Uint8Array, 'look', 4, true))
    } else {
      geometry.setAttribute('paint', attr(Uint8Array, 'colour', 4, true))
    }
    return geometry
  })
}
