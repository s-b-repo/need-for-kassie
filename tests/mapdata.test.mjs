// Checks the offline map pack's terrain, bridge lifts and building sources straight from
// public/map, without the game modules. The full verifier is tools/check_map.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, openSync, readSync, closeSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../public/map/', import.meta.url));
const manifest = JSON.parse(readFileSync(dir + 'index.json', 'utf8'));
const index = JSON.parse(readFileSync(dir + 'tiles.idx.json', 'utf8'));
const hasTerrain = Boolean(manifest.heights) && existsSync(dir + 'heights.bin');

function tile(x, y) {
  const span = index[`${x}_${y}`];
  if (!span) return null;
  const fd = openSync(dir + 'tiles.pack', 'r');
  const buf = Buffer.alloc(span[1]);
  readSync(fd, buf, 0, span[1], span[0]);
  closeSync(fd);
  return JSON.parse(gunzipSync(buf).toString('utf8'));
}

let grid = null;
function heights() {
  if (!grid) {
    const raw = readFileSync(dir + 'heights.bin');
    grid = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  }
  return grid;
}

// Metres above sea level on the surface the game draws: each 50 m cell is two triangles split
// along the diagonal from its south-east to its north-west corner.
function ground(x, y) {
  const h = manifest.heights, g = heights();
  const fx = Math.min(Math.max((x - h.x0) / h.spacing, 0), h.cols - 1.000001);
  const fy = Math.min(Math.max((y - h.y0) / h.spacing, 0), h.rows - 1.000001);
  const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
  const sw = g[j * h.cols + i], se = g[j * h.cols + i + 1];
  const nw = g[(j + 1) * h.cols + i], ne = g[(j + 1) * h.cols + i + 1];
  const z = u + v <= 1 ? sw + u * (se - sw) + v * (nw - sw) : ne + (1 - u) * (nw - ne) + (1 - v) * (se - ne);
  return z * h.unit;
}

const control = (lat, lon) => manifest.control.find(c => c[0] === lat && c[1] === lon);

test('manifest lists every data source with its licence and attribution', () => {
  // Packs built before terrain was added only have the single OpenStreetMap `source`.
  const sources = manifest.sources ?? [{ id: 'osm', ...manifest.source }];
  assert.ok(sources.length >= 1);
  for (const s of sources) {
    assert.ok(s.id && s.licence && s.attribution, `source ${s.id}`);
  }
  assert.ok(sources.some(s => s.id === 'osm'));
  if (hasTerrain) assert.ok(sources.some(s => s.id === 'dem'));
  const count = code => Number(manifest.stats.building_src?.[code] ?? 0);
  // Codes 4 and 5 are outlines from the footprint dataset; codes 3 and 5 take their height from the height dataset.
  if (count('4') + count('5') > 0) assert.ok(sources.some(s => s.id === 'footprints'));
  if (count('3') + count('5') > 0) {
    const heights = sources.find(s => s.id === 'heights');
    assert.ok(heights, 'the height dataset is listed');
    assert.match(heights.licence, /CC BY 4\.0|ODbL/);
    assert.match(heights.attribution, /Google/);
  }
});

test('heights.bin spans the tile range with shared edge samples and matches its hash', { skip: !hasTerrain }, () => {
  const h = manifest.heights;
  const [x0, y0, x1, y1] = manifest.range;
  const per = manifest.tile / h.spacing;
  assert.equal(h.cols, (x1 - x0 + 1) * per + 1);
  assert.equal(h.rows, (y1 - y0 + 1) * per + 1);
  assert.equal(h.x0, x0 * manifest.tile);
  assert.equal(h.y0, y0 * manifest.tile);
  const raw = readFileSync(dir + 'heights.bin');
  assert.equal(raw.length, h.cols * h.rows * 2);
  assert.equal(createHash('sha256').update(raw).digest('hex'), h.sha256);
});

test('terrain has Gauteng elevations: Johannesburg high, Pretoria about 400 m lower', { skip: !hasTerrain }, () => {
  const jhb = control(-26.2044, 28.0456), pta = control(-25.7461, 28.1881);
  const zj = ground(jhb[2], jhb[3]), zp = ground(pta[2], pta[3]);
  assert.ok(zj > 1700 && zj < 1800, `Johannesburg CBD ${zj.toFixed(1)} m`);
  assert.ok(zp > 1280 && zp < 1380, `Pretoria Church Square ${zp.toFixed(1)} m`);
  assert.ok(zj - zp > 350);
});

test('streets in the Johannesburg CBD are not lumpy', { skip: !hasTerrain }, () => {
  const [, , cx, cy] = control(-26.2044, 28.0456);
  let worst = 0;
  for (let dx = -600; dx <= 600; dx += 50) {
    for (let dy = -600; dy <= 600; dy += 50) {
      const z = ground(cx + dx, cy + dy);
      worst = Math.max(worst, Math.abs(ground(cx + dx + 50, cy + dy) - z), Math.abs(ground(cx + dx, cy + dy + 50) - z));
    }
  }
  assert.ok(worst / 50 < 0.12, `steepest 50 m step ${(worst / 50 * 100).toFixed(1)} %`);
});

test('bridge pieces carry lifts that match their vertices and clear what they cross', () => {
  const [, , cx, cy] = control(-26.2044, 28.0456);
  const tx = Math.floor(cx / manifest.tile), ty = Math.floor(cy / manifest.tile);
  let lifted = 0, bridges = 0;
  const ends = new Map();
  for (let x = tx - 4; x <= tx + 4; x++) {
    for (let y = ty - 4; y <= ty + 4; y++) {
      const t = tile(x, y);
      if (!t) continue;
      for (const r of t.r ?? []) {
        const pts = r[7], lift = r[8];
        if (r[2] & 2) bridges++;
        if (lift) {
          lifted++;
          assert.equal(lift.length * 2, pts.length);
          assert.ok(lift.every(v => Number.isInteger(v) && v >= 0) && lift.some(v => v > 0));
          assert.ok(!(r[2] & 4), 'tunnels stay on the ground');
          for (let i = 2; i < pts.length; i += 2) {
            assert.ok(Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]) <= 201, 'lifted pieces have a vertex at least every 20 m');
          }
        }
        // Pieces that meet at a point agree on the lift there, also across tile borders.
        for (const [px, py, z] of [[pts[0], pts[1], lift ? lift[0] : 0], [pts.at(-2), pts.at(-1), lift ? lift.at(-1) : 0]]) {
          const key = `${x * 5000 + px},${y * 5000 + py}`;
          if (ends.has(key)) assert.equal(ends.get(key), z, `lift at ${key}`);
          else ends.set(key, z);
        }
      }
    }
  }
  assert.ok(bridges > 0);
  if (manifest.stats.lifts) {
    assert.ok(lifted > 0, 'bridges near the Johannesburg CBD are lifted');
    assert.ok(manifest.stats.lifts.crossings_separated > 0);
  }
});

test('building records name a known height source and estimates are not labelled as tags', () => {
  const [, , cx, cy] = control(-26.2678, 27.8585);     // Soweto
  const t = tile(Math.floor(cx / manifest.tile), Math.floor(cy / manifest.tile));
  assert.ok(t && t.b && t.b.length > 0);
  const known = manifest.building_src ? manifest.building_src.length : 3;
  for (const b of t.b) {
    assert.ok(Number.isInteger(b[2]) && b[2] >= 0 && b[2] < known);
    assert.ok(b[0] > 0 && b[5].length >= 6);
  }
  if (manifest.stats.building_src) {
    const total = Object.values(manifest.stats.building_src).reduce((a, n) => a + n, 0);
    assert.equal(total, manifest.stats.building_records);
  }
});

test('heights taken from the height dataset stay within its clamps and are labelled as such', () => {
  const names = manifest.building_src ?? [];
  const fromDataset = [3, 5].filter(code => /height_dataset/.test(names[code] ?? ''));
  if (!fromDataset.length) return;      // a pack built without the height dataset
  let seen = 0;
  for (const [lat, lon] of [[-26.2678, 27.8585], [-26.1076, 28.0567], [-26.2044, 28.0456]]) {
    const [, , cx, cy] = control(lat, lon);
    const t = tile(Math.floor(cx / manifest.tile), Math.floor(cy / manifest.tile));
    for (const b of t?.b ?? []) {
      if (!fromDataset.includes(b[2])) continue;
      seen++;
      assert.ok(b[0] >= 24 && b[0] <= 2300, `height ${b[0] / 10} m`);
    }
  }
  if (Number(manifest.stats.building_src['3']) + Number(manifest.stats.building_src['5'] ?? 0) > 0) assert.ok(seen > 0);
});

test('whatever crosses over a road tunnel clears it', () => {
  const tally = manifest.stats.lifts?.crossings_over_road_tunnels;
  if (!tally) return;                   // a pack built before these crossings were modelled
  assert.equal(tally.flat, 0);
  assert.ok(tally.separated > 0);
  // Forest Town, Johannesburg: a motorway-class tunnel way under the M1, which has no bridge tag there.
  const t = tile(8, -38);
  assert.ok(t);
  let found = 0;
  const all = [...(t.r ?? []).map(r => ({ pts: r[7], lift: r[8], flags: r[2] })),
    ...(t.l ?? []).filter(l => l[0] === 0).map(l => ({ pts: l[2], lift: l[3], flags: l[1] }))];
  for (const under of (t.r ?? []).filter(r => r[2] & 4)) {
    assert.equal(under.length, 8, 'tunnels carry no lift');
    const a = under[7];
    for (const over of all) {
      if (over.flags & 4) continue;
      const b = over.pts;
      for (let m = 0; m + 3 < a.length; m += 2) {
        for (let n = 0; n + 3 < b.length; n += 2) {
          const [x1, y1, x2, y2, x3, y3, x4, y4] = [a[m], a[m + 1], a[m + 2], a[m + 3], b[n], b[n + 1], b[n + 2], b[n + 3]];
          const den = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
          if (!den) continue;
          const u = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / den;
          const v = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / den;
          if (u < 0 || u > 1 || v < 0 || v > 1) continue;
          const px = x1 + (x2 - x1) * u, py = y1 + (y2 - y1) * u;
          const onA = Math.min(Math.hypot(px - x1, py - y1), Math.hypot(px - x2, py - y2)) <= 1.5;
          const onB = Math.min(Math.hypot(px - x3, py - y3), Math.hypot(px - x4, py - y4)) <= 1.5;
          if (onA && onB) continue;     // a shared vertex is a junction
          assert.ok(over.lift, 'the way above is raised');
          const z = over.lift[n / 2] + (over.lift[n / 2 + 1] - over.lift[n / 2]) * v;
          assert.ok(z >= 55, `deck ${z / 10} m above the tunnel road`);
          found++;
        }
      }
    }
  }
  assert.ok(found > 0, 'the Forest Town tunnel is crossed in this tile');
});
