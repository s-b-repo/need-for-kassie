import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { projection } from '../public/geo.js'
import { City, TILE } from '../public/roam.js'
import { load, manifest } from './tiles.mjs'

const source = JSON.parse(readFileSync(new URL('../public/map/landmarks.json', import.meta.url)))
const proj = projection(manifest.projection)

test('landmark heights bind to the expected street-map footprints', () => {
  const city = new City()
  city.scenery = 'later'
  city.landmarks = source.map(({ lat, lon, height_m, name }) => {
    const [x, z] = proj.world(lat, lon)
    return { x, z, h: height_m, name }
  })
  // A footprint may be stored in a neighbouring tile if it crosses the tile boundary.
  for (const { x, z } of city.landmarks) load(city, Math.floor(x / TILE), Math.floor(-z / TILE), 1)
  const buildings = [...city.tiles.values()].flatMap(tile => tile.buildings)
  assert.ok(source.length >= 11)
  for (const { name, height_m, footprints_at_point } of source) {
    const parts = buildings.filter(b => b.landmark === name)
    assert.equal(parts.length, footprints_at_point, name)
    assert.equal(Math.max(...parts.map(b => b.h)), height_m, name)
    assert.ok(parts.every(b => b.src === 9 && b.h > b.base), name)
  }
})
