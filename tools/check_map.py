#!/usr/bin/env python3
"""Check every Need for Kassie tile and the elevation grid locally, without importing or
downloading anything. Standard library only."""

import argparse
from array import array
from collections import Counter
import hashlib
import json
from math import hypot
from pathlib import Path
import sys
import zlib

ROOT = Path(__file__).resolve().parents[1]
CLEARANCE = 55      # decimetres between the lifts of two ways that cross on different levels
MAX_GAP = 201       # decimetres between vertices of a lifted piece (20 m plus rounding)
MAX_LIFT = 1500     # decimetres; nothing in the province stands higher above the ground
DATASET_HEIGHT = (24, 2300)   # decimetres: clamps on heights taken from the height dataset (codes 3 and 5)

# Optional byte-for-byte check of the supplied 2026-12-18 build (stamp b4379e618f04, with Google Open
# Buildings outlines as codes 6 and 7).
SNAPSHOT = {
    'index.json': '422d67f702bd9ec66469381e4879842b9a7d6ea5d29e951d25d97a501900b264',
    'overview.json': 'ba00086953794d5aa2825aee5774581b804b7b833a6b294a253550392dd3ee2c',
    'tiles.idx.json': '5a320a82f05888e0967449233fabdf14b77ac3a63fe99248de7991ee3a7ab74c',
    'tiles.pack': '3c7336353d2face0583f0e58a42a0b096ce0c9c00a95a77e28927dda5e944a9b',
    'heights.bin': 'd468510ad577070862c7c2f6f379b3ad57e43280fdfe9c00e25019d39d4c4a6c',
    'source': '5c666a8b52ca230224bcb03ac5d4b1c6df99d14b619b91e7823793f121216fbc',
    # landmarks.json and the satellite ground images, as listed by --scenery.
    'scenery': 'acdff84bdc55f655fefed6a6aedbd8966441168b7003f7a1f1971d90b51f277c',
}
# The builds this one replaced are kept with their own SHA256SUMS: stamp 49ff3a88f1d7 (2026-12-17,
# estimated building heights only) in data/map-backup-49ff3a88f1d7, where heights.bin was not copied
# because it is unchanged, and stamp 4c204f956e12 (2026-12-16) in data/map-backup-4c204f956e12.
# On 2026-12-18 the same build was imported again with the revised tools/lifts.py: every file but
# index.json came out byte for byte the same. The 2026-12-17 index.json is in
# data/map-backup-e59d4c36db61-2026-12-17, and all six files of that build as they were replaced later
# on 2026-12-18 are in data/map-backup-e59d4c36db61-2026-12-18.


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "duplicate JSON key")
    return obj


def read(path):
    return json.loads(path.read_bytes(), object_pairs_hook=unique)


def geometry(xy, minimum, limit=None):
    require(isinstance(xy, list) and len(xy) >= minimum and len(xy) % 2 == 0,
            "invalid coordinate array")
    require(all(type(v) is int for v in xy), "non-integer coordinate")
    if limit is not None:
        require(min(xy) >= 0 and max(xy) <= limit, "coordinate outside tile")


def distance(xy):
    return sum(hypot(xy[i] - xy[i-2], xy[i+1] - xy[i-1]) for i in range(2, len(xy), 2))


def check_lift(lift, coords):
    require(isinstance(lift, list) and len(lift) * 2 == len(coords), "lift does not match vertex count")
    require(all(type(v) is int and 0 <= v <= MAX_LIFT for v in lift) and any(lift), "invalid lift values")
    for i in range(2, len(coords), 2):
        require(hypot(coords[i] - coords[i-2], coords[i+1] - coords[i-1]) <= MAX_GAP,
                "lifted piece has vertices more than 20 m apart")


def tile_crossings(t, tunnels=False):
    """Count places in one tile where a bridge piece crosses another road piece or a railway
    without sharing a vertex. 'separated': the two lifts there differ by at least 5.5 m.

    With tunnels=True, places where a road tunnel piece passes under any road or railway piece
    that is not a tunnel are counted as well, in the same two totals and again on their own as
    'tunnel_separated' and 'tunnel_flat'. Packs built before those crossings were modelled are
    counted without them."""
    items = []
    roads = len(t.get('r', []))
    for r in t.get('r', []):
        items.append((r[7], r[8] if len(r) > 8 else None, r[2]))
    for l in t.get('l', []):
        if l[0] == 0:
            items.append((l[2], l[3] if len(l) > 3 else None, l[1]))
    out = Counter()
    bridges = [(i, False) for i, it in enumerate(items) if it[2] & 2 and not it[2] & 4]
    if tunnels:
        bridges += [(i, True) for i, it in enumerate(items[:roads]) if it[2] & 4]
    if not bridges:
        return out
    boxes = [(min(c[0::2]), min(c[1::2]), max(c[0::2]), max(c[1::2])) for c, _, _ in items]
    for i, under in bridges:
        a, la, _ = items[i]
        ba = boxes[i]
        for j, (b, lb, fb) in enumerate(items):
            if j == i or fb & 4 or (fb & 2 and j < i and not under):
                continue
            bb = boxes[j]
            if ba[0] > bb[2] or bb[0] > ba[2] or ba[1] > bb[3] or bb[1] > ba[3]:
                continue
            seen = set()
            for m in range(0, len(a) - 2, 2):
                x1, y1, x2, y2 = a[m], a[m+1], a[m+2], a[m+3]
                if min(x1, x2) > bb[2] or max(x1, x2) < bb[0] or min(y1, y2) > bb[3] or max(y1, y2) < bb[1]:
                    continue
                for n in range(0, len(b) - 2, 2):
                    x3, y3, x4, y4 = b[n], b[n+1], b[n+2], b[n+3]
                    den = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3)
                    if not den:
                        continue
                    u = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / den
                    v = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / den
                    if not (0 <= u <= 1 and 0 <= v <= 1):
                        continue
                    px, py = x1 + (x2 - x1) * u, y1 + (y2 - y1) * u
                    on_a = min(hypot(px - x1, py - y1), hypot(px - x2, py - y2)) <= 1.5
                    on_b = min(hypot(px - x3, py - y3), hypot(px - x4, py - y4)) <= 1.5
                    if on_a and on_b:
                        continue        # a shared vertex: a junction or level crossing
                    key = (round(px / 5), round(py / 5))
                    if key in seen:
                        continue
                    seen.add(key)
                    za = la[m // 2] + (la[m // 2 + 1] - la[m // 2]) * u if la else 0
                    zb = lb[n // 2] + (lb[n // 2 + 1] - lb[n // 2]) * v if lb else 0
                    kind = 'separated' if abs(za - zb) >= CLEARANCE else 'flat'
                    out[kind] += 1
                    if under:
                        out['tunnel_' + kind] += 1
    return out


def check_heights(folder, m):
    h = m['heights']
    x0, y0, x1, y1 = m['range']
    per = round(m['tile'] / h['spacing'])
    require(h['file'] == 'heights.bin' and h['spacing'] == 50 and h['unit'] == 0.1, "unexpected height grid format")
    require(h['cols'] == (x1 - x0 + 1) * per + 1 and h['rows'] == (y1 - y0 + 1) * per + 1,
            "height grid does not span the tile range with shared edge samples")
    require(h['x0'] == x0 * m['tile'] and h['y0'] == y0 * m['tile'], "height grid origin is not the south-west tile corner")
    blob = (folder / h['file']).read_bytes()
    require(len(blob) == h['cols'] * h['rows'] * 2 == h['bytes'], "heights.bin has the wrong size")
    require(hashlib.sha256(blob).hexdigest() == h['sha256'], "heights.bin hash differs from the manifest")
    grid = array('h')
    grid.frombytes(blob)
    if sys.byteorder != 'little':
        grid.byteswap()
    require(min(grid) == h['min'] and max(grid) == h['max'], "height range differs from the manifest")
    require(8000 < h['min'] and h['max'] < 25000, "heights outside the plausible range for Gauteng")
    # Neighbouring samples are 50 m apart. The Magaliesberg cliffs reach about 67 m per sample;
    # a step over 100 m would be a decoding or filtering fault (byte order, row length).
    cols, worst = h['cols'], 0
    for r in range(0, h['rows'], 7):
        row = grid[r * cols:(r + 1) * cols]
        worst = max(worst, max(abs(row[i] - row[i-1]) for i in range(1, cols)))
    require(worst < 1000, "implausible step between neighbouring height samples")
    names = [s.get('id') for s in m.get('sources', [])]
    require('dem' in names, "elevation source is not listed")
    return blob, grid


def height_at(m, grid, x, y):
    """Metres above sea level at a point in metres, on the triangulated surface the game uses."""
    h = m['heights']
    fx = min(max((x - h['x0']) / h['spacing'], 0), h['cols'] - 1.000001)
    fy = min(max((y - h['y0']) / h['spacing'], 0), h['rows'] - 1.000001)
    i, j = int(fx), int(fy)
    u, v = fx - i, fy - j
    c = h['cols']
    sw, se, nw, ne = grid[j*c + i], grid[j*c + i + 1], grid[(j+1)*c + i], grid[(j+1)*c + i + 1]
    z = sw + u * (se - sw) + v * (nw - sw) if u + v <= 1 else ne + (1 - u) * (nw - ne) + (1 - v) * (se - ne)
    return z * h['unit']


def check_overview(view, boundary):
    names = view['names']
    require(all(isinstance(n, str) for n in names), "invalid overview name")
    for kind, name, coords in view['roads']:
        require(0 <= kind < 4 and -1 <= name < len(names), "bad overview road reference")
        geometry(coords, 4)
    if boundary:
        require(view.get('boundary'), "missing province boundary")
    for ring in view['water'] + view.get('boundary', []):
        geometry(ring, 8)
        require(ring[:2] == ring[-2:], "unclosed overview ring")


def check_index(m, index):
    require(m['tile'] == 500 and m['unit'] == 0.1 and m['projection']['type'] == 'tmerc',
            "unexpected map scale or projection")
    require(len(index) == m['tiles'] > 0, "wrong tile count")
    stamp = hashlib.sha256(json.dumps(index, sort_keys=True).encode()).hexdigest()[:12]
    require(stamp == m['stamp'], "index stamp mismatch")
    x0, y0, x1, y1 = m['range']
    total = 0
    for y, runs in m['rows'].items():
        require(y0 <= int(y) <= y1, "tile row out of range")
        last = x0 - 1
        for lo, hi in runs:
            require(last < lo <= hi <= x1 and hi-lo < len(index), "invalid row span")
            last = hi
            for x in range(lo, hi+1):
                require(f'{x}_{y}' in index, f'missing tile {x}_{y}')
                total += 1
    require(total == len(index), "row coverage differs from index")


def check_tile(t, m, totals, lengths, key=None, border=None):
    require(isinstance(t, dict) and set(t) <= set('rbalpn') and any(t.get(k) for k in 'rbalp'),
            "bad tile fields or empty tile")
    names = t.get('n', [])
    require(all(isinstance(n, str) for n in names), "invalid name table")
    for label, field in zip(('roads', 'buildings', 'land', 'lines', 'points'), 'rbalp'):
        size = len(t.get(field, []))
        totals[label] += size
        totals[label + '_tiles'] += int(size > 0)
    ends = {}
    ox, oy = (int(v) * 5000 for v in key.split('_')) if key else (0, 0)
    for record in t.get('r', []):
        require(len(record) in (8, 9), "bad road record")
        kind, name, flags, width, lanes, layer, speed, coords = record[:8]
        require(0 <= kind < len(m['kinds']) and -1 <= name < len(names), "bad road reference")
        require(0 <= flags < 1024 and width > 0 and lanes > 0 and speed > 0 and type(layer) is int,
                "invalid road attributes")
        geometry(coords, 4, 5000)
        length = distance(coords)
        lengths[m['kinds'][kind]] += length
        if flags & 2:
            lengths['bridge'] += length
        lift = record[8] if len(record) == 9 else None
        if lift is not None:
            check_lift(lift, coords)
            require(not flags & 4, "a tunnel carries a lift")
            lengths['lifted'] += length
            totals['lifted_roads'] += 1
        # Every piece meeting at a point must agree on the lift there, also across tile borders.
        for x, y, z in ((coords[0], coords[1], lift[0] if lift else 0), (coords[-2], coords[-1], lift[-1] if lift else 0)):
            require(ends.setdefault((x, y), z) == z, "pieces disagree on the lift at a shared end")
            if border is not None and (x in (0, 5000) or y in (0, 5000)):
                require(border.setdefault((ox + x, oy + y), z) == z, "lift differs across a tile border")
    for record in t.get('l', []):
        require(len(record) in (3, 4), "bad line record")
        kind, flags, coords = record[:3]
        require(kind in (0, 1) and not flags & ~6, "invalid line type")
        geometry(coords, 4, 5000)
        lengths['rail' if kind == 0 else 'waterway'] += distance(coords)
        if len(record) == 4:
            require(kind == 0, "only railways can carry a lift")
            check_lift(record[3], coords)
            totals['lifted_rails'] += 1
    for name, count in tile_crossings(t, 'crossings_over_road_tunnels' in m['stats'].get('lifts', {})).items():
        totals['crossings_' + name] += count
    for record in t.get('b', []):
        require(len(record) in (6, 7), "bad building record")
        height, base, src, kind, name, outer = record[:6]
        require(src in range(len(m.get('building_src', (0, 1, 2)))) and 0 <= kind < len(m['building_types'])
                and -1 <= name < len(names) and height > 0 and type(base) is int,
                "invalid building attributes")
        totals[f'src{src}'] += 1
        if src in (3, 5, 7):
            require(DATASET_HEIGHT[0] <= height <= DATASET_HEIGHT[1], "height from the height dataset outside its clamps")
        # Buildings are assigned by mean vertex. Their footprints can straddle cells.
        geometry(outer, 6)
        for hole in record[6] if len(record) == 7 else []:
            geometry(hole, 6)
    for record in t.get('a', []):
        require(len(record) in (2, 3) and 0 <= record[0] < len(m['area_types']), "bad land cover")
        geometry(record[1], 6, 5000)
        for hole in record[2] if len(record) == 3 else []:
            geometry(hole, 6, 5000)
    for record in t.get('p', []):
        require(len(record) in (3, 4) and 0 <= record[0] <= 10, "invalid point type")
        geometry(record[1:3], 2, 4999)
        if len(record) == 4 and record[0] in (5, 6):
            require(0 <= record[3] < len(names), "bad point name reference")


def check_scenery(folder, m, snapshot=False):
    """Check the optional scenery without installing the image build toolchain."""
    landmarks = read(folder / 'landmarks.json')
    require(len(landmarks) == len({r['name'] for r in landmarks}) > 0, 'empty or duplicate landmark list')
    for r in landmarks:
        require(-90 <= r['lat'] <= 90 and -180 <= r['lon'] <= 180 and 2 < r['height_m'] < 400
                and r['source'] and r['url'].startswith('https://'), f"invalid landmark {r['name']}")

    directory = folder / 'ground'
    meta = read(directory / 'index.json')
    require((meta['size_m'], meta['px'], meta['metres_per_px']) == (5000, 500, 10), 'unexpected ground grid')
    require(meta['source']['attribution'] == 'Contains modified Copernicus Sentinel data 2026',
            'missing or changed Sentinel notice')
    require(meta['overview']['file'] == 'overview.webp' and meta['overview']['metres_per_px'] == 100,
            'unexpected ground overview')
    per = round(meta['size_m'] / m['tile'])
    expected = {(x, int(y) // per) for y, spans in m['rows'].items() for a, b in spans
                for x in range(a // per, b // per + 1)}
    require(list(map(tuple, meta['tiles'])) == sorted(expected), 'ground cells differ from the street grid')
    images = {f'g_{x}_{y}.webp' for x, y in expected} | {'overview.webp'}
    require({p.name for p in directory.iterdir()} == images | {'index.json'}, 'missing or unlisted ground files')
    total = 0
    digest = hashlib.sha256()
    for name in sorted({'landmarks.json', 'ground/index.json'} | {'ground/' + n for n in images}):
        data = (folder / name).read_bytes()
        if name.endswith('.webp'):
            require(data[:4] == b'RIFF' and data[8:12] == b'WEBP' and len(data) >= 20
                    and int.from_bytes(data[4:8], 'little') + 8 == len(data), f'empty or truncated {name}')
            total += len(data)
        digest.update(f"{hashlib.sha256(data).hexdigest()}  {name}\n".encode('ascii'))
    require(len(images) == meta['files'] and total == meta['bytes'], 'ground size differs from its manifest')
    print(f"{len(landmarks)} landmarks | {len(images)} ground images | {total:,} bytes | "
          f"scenery list SHA-256 {digest.hexdigest()}")
    if snapshot:
        require(digest.hexdigest() == SNAPSHOT['scenery'], 'scenery differs from snapshot')


def verify(folder, original, snapshot=False, scenery=False):
    m = read(folder / 'index.json')
    if scenery:
        check_scenery(folder, m, snapshot)
    index = read(folder / 'tiles.idx.json')
    view = read(folder / 'overview.json')
    check_index(m, index)
    check_overview(view, m['area_km2'] is not None)
    stats = m['stats']
    files = ['index.json', 'overview.json', 'tiles.idx.json']
    grid = None
    if m.get('heights'):
        _, grid = check_heights(folder, m)
        files.append('heights.bin')
    border = {}
    digest = hashlib.sha256()
    totals, lengths = Counter(), Counter()
    packed = raw = 0
    with (folder / 'tiles.pack').open('rb') as fp:
        for key, (offset, size) in sorted(index.items(), key=lambda pair: pair[1][0]):
            try:
                require(offset == packed and size > 0, "gap, overlap or empty range")
                block = fp.read(size)
                require(len(block) == size, "short read")
                digest.update(block)
                dec = zlib.decompressobj(16 + zlib.MAX_WBITS)
                data = dec.decompress(block, 16 * 1024 * 1024)
                require(dec.eof and not dec.unused_data, "incomplete, oversized or trailing gzip data")
                check_tile(json.loads(data, object_pairs_hook=unique), m, totals, lengths, key, border)
                packed += size
                raw += len(data)
            except (ValueError, KeyError, TypeError, IndexError, zlib.error) as exc:
                raise ValueError(f'tile {key} at byte {offset}: {exc}') from exc
        require(not fp.read(1), "trailing bytes after last tile")
    require(packed == stats['pack_bytes'] and raw == stats['json_bytes'], "byte totals mismatch")
    require(totals['roads'] == stats['road_pieces'] and totals['points'] == stats['points'],
            "road or point count mismatch")
    require(totals['buildings'] == stats['buildings'] + stats['building_parts']
            - stats['outlines_replaced_by_parts'] + stats.get('footprint_buildings', 0)
            + stats.get('footprint2_buildings', 0), "building count mismatch")
    if 'building_src' in stats:
        require(all(totals[f'src{k}'] == n for k, n in stats['building_src'].items())
                and totals['buildings'] == stats['building_records'], "building source tally differs")
        ids = [s.get('id') for s in m['sources']]
        count = stats['building_src']
        require(not (count.get('4') or count.get('5')) or 'footprints' in ids, "footprint source is not listed")
        require(not (count.get('6') or count.get('7')) or 'footprints2' in ids, "second footprint source is not listed")
        require(not (count.get('3') or count.get('5') or count.get('7')) or any(s.get('heights_in_dataset') for s in m['sources']),
                "heights from a dataset are claimed but no listed dataset has heights")
        require(len(count) == len(m['building_src']), "building source codes and their counts differ in number")
        for s in m['sources']:
            require(s.get('licence') and s.get('attribution'), "a source lacks its licence or attribution")
    if 'lifts' in stats:
        lf = stats['lifts']
        require(totals['lifted_roads'] == lf['road_pieces_lifted'] and totals['lifted_rails'] == lf['rail_pieces_lifted'],
                "lifted piece count mismatch")
        require(totals['crossings_separated'] == lf['crossings_separated']
                and totals['crossings_flat'] == lf['crossings_flat'], "crossing tally differs")
        if 'crossings_over_road_tunnels' in lf:
            require(totals['crossings_tunnel_separated'] == lf['crossings_over_road_tunnels']['separated']
                    and totals['crossings_tunnel_flat'] == lf['crossings_over_road_tunnels']['flat'],
                    "tally of ways crossing over road tunnels differs")
        require(abs(lengths['lifted'] * m['unit'] / 1000 - lf['lifted_road_km']) < 0.1, "lifted road length mismatch")
    for field, total in [('width_source', 'road_ways'), ('speed_source', 'road_ways'),
                         ('height_source', 'buildings')]:
        require(sum(stats[field].values()) == stats[total], f'{field} tally differs')
    km = sum(lengths[k] for k in m['kinds']) * m['unit'] / 1000
    # The importer measures the projected ways before rounding at tile joins.
    require(abs(km - stats['drivable_km']) < 0.2, f'road length mismatch ({km:.3f} km)')
    print(f"{m['name']} | {m['source']['attribution']} | {m['source']['licence']} | {m['stamp']}")
    print(f'{len(index):,} members | {packed:,} packed bytes | {raw:,} decoded bytes')
    print(f'tiles.pack SHA-256 {digest.hexdigest()}')
    for key in ('roads', 'buildings', 'land', 'lines', 'points'):
        print(f"{key}: {totals[key]:,} records in {totals[key+'_tiles']:,} tiles")
    if 'building_src' in stats:
        print('buildings by height source: ' + ', '.join(
            f"{m['building_src'][int(k)]} {n:,}" for k, n in stats['building_src'].items()))
    if 'lifts' in stats:
        print(f"lifted: {totals['lifted_roads']:,} road pieces ({lengths['lifted'] * m['unit'] / 1000:,.1f} km), "
              f"{totals['lifted_rails']:,} rail pieces | crossings on different levels: "
              f"{totals['crossings_separated']:,} separated by 5.5 m or more, {totals['crossings_flat']:,} not")
        if 'crossings_over_road_tunnels' in lf:
            print(f"  of these over a road tunnel drawn at ground level: {totals['crossings_tunnel_separated']:,} separated, "
                  f"{totals['crossings_tunnel_flat']:,} not")
    if grid is not None:
        h = m['heights']
        print(f"heights.bin {h['cols']}x{h['rows']} samples at {h['spacing']} m | {h['min'] * h['unit']:.1f} to "
              f"{h['max'] * h['unit']:.1f} m | SHA-256 {h['sha256']}")
        for label, lat, lon in (('Johannesburg CBD', -26.2044, 28.0456), ('Pretoria Church Square', -25.7461, 28.1881)):
            for clat, clon, x, y in m['control']:
                if (clat, clon) == (lat, lon) and h['x0'] <= x <= h['x0'] + (h['cols'] - 1) * h['spacing'] \
                        and h['y0'] <= y <= h['y0'] + (h['rows'] - 1) * h['spacing']:
                    print(f'  {label}: {height_at(m, grid, x, y):.1f} m')
    print(f"{km:,.3f} km from packed road geometry | {len(m['places']):,} places | "
          f"{len(m['pois']):,} POIs | {len(view['roads']):,} overview roads")
    if snapshot:
        require(digest.hexdigest() == SNAPSHOT['tiles.pack'], 'tiles.pack differs from snapshot')
        for name in files:
            require(hashlib.sha256((folder / name).read_bytes()).hexdigest() == SNAPSHOT.get(name),
                    f'{name} differs from snapshot')
    if original:
        require(original.name == m['source']['extract'], "source filename mismatch")
        with original.open('rb') as fh:
            source_digest = hashlib.file_digest(fh, 'sha256')
        print(f'{original.name} SHA-256 {source_digest.hexdigest()}')
        if snapshot:
            require(source_digest.hexdigest() == SNAPSHOT['source'], 'source differs from snapshot')
    print('PASS')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', nargs='?', type=Path, default=ROOT / 'public/map')
    parser.add_argument('--source', type=Path, help='also hash this local source PBF for comparison')
    parser.add_argument('--scenery', action='store_true', help='include landmark corrections and satellite images')
    parser.add_argument('--snapshot', action='store_true',
                        help='also compare SHA-256 hashes with the bundled build')
    args = parser.parse_args()
    try:
        verify(args.directory, args.source, args.snapshot, args.scenery)
    except (ValueError, OSError, IndexError, TypeError, KeyError) as exc:
        sys.exit(f'FAIL: {exc}')
