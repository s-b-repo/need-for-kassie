#!/usr/bin/env python3
"""Airfields from OpenStreetMap (aeroway=*) for public/aero.js: the paved ground round the terminals.

Writes public/map/aero.json, cut to the map pack's 500 m tiles. The pack already draws airport buildings (they
are building outlines); this adds the runways, taxiways, aprons and helipads it leaves out, and where each
runway ends, so aero.js can paint its threshold, number and aiming points.

    python3 tools/osm_aero.py [--pbf data/osm/south-africa-*.osm.pbf] [--out public/map/aero.json]

Needs osmium (the command-line tool) and pyproj. Reads only the local extract; nothing is fetched. Rerun after a
pack rebuild. Names and operators are dropped (public/map/places.json carries the searchable places).

Rows per tile, in decimetres from the tile's south-west corner, y north (game z = -(tile y * 500 + y / 10)):
  [0, paved, width dm, along dm, length dm, [x, y, ...]]
                                                 a piece of runway centre line; `along` is how far the piece's
                                                 first point is from the runway's first end, `length` the
                                                 whole runway's (for the dashes, which stop short of each end)
  [1, paved, width dm, [x, y, ...]]              a piece of taxiway centre line
  [2, paved, kind, [x, y, ...]]                  a paved area cut to the tile: kind 0 apron, 1 runway,
                                                 2 taxiway, 3 helipad
  [3, x, y]                                      a helipad mapped as a point
  [4, x, y, heading deg, width dm, length dm, label]
                                                 a runway end (its threshold): heading is true bearing from
                                                 this end along the runway; label like '03L', from the ref
                                                 where tagged, else from the heading (magnetic, see DECLINATION)

Widths: OpenStreetMap's `width` where tagged (2-100 m), else a typical width: a paved runway longer than 2.4 km
45 m, another paved runway 23 m, a grass strip 18 m, a taxiway 18 m, a taxilane 10 m.
"""
import argparse, glob, hashlib, json, math, os, re, subprocess, sys, tempfile, time

from pyproj import Transformer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILE = 500  # the map pack tile size (public/roam.js TILE)
KINDS = ('runway', 'taxiway', 'taxilane', 'apron', 'helipad', 'stopway')
AREA = {'apron': 0, 'runway': 1, 'taxiway': 2, 'helipad': 3}
PAVED = {'asphalt', 'concrete', 'paved', 'concrete:plates', 'bitumen', 'tarmac', 'sealed', 'chipseal'}
# Magnetic declination over Gauteng, about 18 degrees west in 2026 (NOAA World Magnetic Model 2025): a runway's
# number is its magnetic heading, which is the true heading plus 18 here.
DECLINATION = -18.0


def load(pbf, bounds):
    with tempfile.TemporaryDirectory() as tmp:
        sel, clip, out = (os.path.join(tmp, n) for n in ('s.osm.pbf', 'clip.osm.pbf', 's.geojsonseq'))
        subprocess.run(['osmium', 'tags-filter', pbf, 'nwr/aeroway=' + ','.join(KINDS), '-o', sel, '--overwrite', '--no-progress'], check=True)
        subprocess.run(['osmium', 'extract', '-b', ','.join(map(str, bounds)), sel, '-o', clip, '--overwrite', '--no-progress'], check=True)
        subprocess.run(['osmium', 'export', clip, '-f', 'geojsonseq', '-o', out, '--overwrite', '--no-progress', '--add-unique-id=type_id'], check=True)
        stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                               capture_output=True, text=True).stdout.strip()
        with open(out) as f:
            return [json.loads(line.lstrip('\x1e')) for line in f if line.strip()], stamp


def number(text):
    m = re.match(r'\s*(\d+(?:\.\d+)?)', str(text or ''))
    return float(m.group(1)) if m else None


def bearing(ax, ay, bx, by):
    """True bearing in degrees from a to b, x east and y north."""
    return math.degrees(math.atan2(bx - ax, by - ay)) % 360


def label_of(heading, refs):
    """A runway end's designator: the tagged ref whose number fits this heading, else one from the heading."""
    mag = (heading - DECLINATION) % 360
    best = None
    for r in refs:
        m = re.match(r'\s*(\d{1,2})\s*([LRC]?)\s*$', r.upper())
        if not m:
            continue
        n = int(m.group(1))
        off = abs((n * 10 - mag + 180) % 360 - 180)
        if off <= 40 and (best is None or off < best[0]):
            best = (off, f'{n:02d}{m.group(2)}')
    if best:
        return best[1]
    n = round(mag / 10) % 36 or 36
    return f'{n:02d}'


def split_line(pts):
    """Cut a polyline at tile edges: [(tile, [x, y, ...], along of its first point)], pieces in order."""
    out, cur, cur_tile, along = [], [], None, 0.0
    first_along = 0.0
    for i in range(len(pts) - 1):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        cuts = [0.0, 1.0]
        for k in range(math.floor(min(ax, bx) / TILE) + 1, math.floor(max(ax, bx) / TILE) + 1):
            cuts.append((k * TILE - ax) / (bx - ax))
        for k in range(math.floor(min(ay, by) / TILE) + 1, math.floor(max(ay, by) / TILE) + 1):
            cuts.append((k * TILE - ay) / (by - ay))
        cuts = sorted(set(c for c in cuts if 0 <= c <= 1))
        seg = math.hypot(bx - ax, by - ay)
        for c0, c1 in zip(cuts, cuts[1:]):
            if c1 - c0 < 1e-9:
                continue
            x0, y0, x1, y1 = ax + (bx - ax) * c0, ay + (by - ay) * c0, ax + (bx - ax) * c1, ay + (by - ay) * c1
            mid = ((x0 + x1) / 2, (y0 + y1) / 2)
            tile = (math.floor(mid[0] / TILE), math.floor(mid[1] / TILE))
            if tile != cur_tile:
                if len(cur) >= 2:
                    out.append((cur_tile, cur, first_along))
                cur, cur_tile, first_along = [(x0, y0)], tile, along + seg * c0
            cur.append((x1, y1))
        along += seg
    if len(cur) >= 2:
        out.append((cur_tile, cur, first_along))
    return out


def clip_ring(ring, x0, y0, x1, y1):
    """Sutherland-Hodgman: a ring cut to the box [x0, x1] x [y0, y1]."""
    def cut(points, inside, cross):
        res = []
        for i in range(len(points)):
            p, q = points[i - 1], points[i]
            if inside(q):
                if not inside(p):
                    res.append(cross(p, q))
                res.append(q)
            elif inside(p):
                res.append(cross(p, q))
        return res

    def at_x(x):
        return lambda p, q: (x, p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]))

    def at_y(y):
        return lambda p, q: (p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1]), y)

    pts = list(ring)
    for inside, cross in ((lambda p: p[0] >= x0, at_x(x0)), (lambda p: p[0] <= x1, at_x(x1)),
                          (lambda p: p[1] >= y0, at_y(y0)), (lambda p: p[1] <= y1, at_y(y1))):
        if not pts:
            break
        pts = cut(pts, inside, cross)
    return pts


def area(ring):
    return abs(sum(ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1] for i in range(len(ring)))) / 2


def main():
    started = time.time()
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--root', default=ROOT, help='the game folder (for public/map/index.json and tiles.idx.json)')
    ap.add_argument('--pbf', default=None)
    ap.add_argument('--out', default=None)
    args = ap.parse_args()
    root = args.root
    pbf = args.pbf or sorted(glob.glob(os.path.join(root, 'data', 'osm', 'south-africa-*.osm.pbf')))[-1]
    out_path = args.out or os.path.join(root, 'public', 'map', 'aero.json')
    index = json.load(open(os.path.join(root, 'public', 'map', 'index.json')))
    have = set(json.load(open(os.path.join(root, 'public', 'map', 'tiles.idx.json'))))
    pr = index['projection']
    fwd = Transformer.from_crs('EPSG:4326', f"+proj=tmerc +lat_0={pr['lat0']} +lon_0={pr['lon0']} +k={pr['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
                               always_xy=True)
    features, stamp = load(pbf, index['bounds'])
    proj = lambda coords: [fwd.transform(lon, lat) for lon, lat in coords]
    out = {}
    stats = {'runway km': 0.0, 'taxiway km': 0.0, 'paved areas': 0, 'helipads': 0, 'runway ends': 0}

    def put(tile, row):
        key = f'{tile[0]}_{tile[1]}'
        if key in have:
            out.setdefault(key, []).append(row)
            return True
        return False

    dm = lambda v, o: round((v - o * TILE) * 10)
    flat = lambda tile, pts: [c for x, y in pts for c in (dm(x, tile[0]), dm(y, tile[1]))]

    for f in features:
        p, g = f['properties'], f['geometry']
        kind = p.get('aeroway')
        surface = (p.get('surface') or '').lower()
        paved = 0 if surface and surface not in PAVED else 1
        w = number(p.get('width'))
        w = w if w and 2 <= w <= 100 else None
        if kind in ('runway', 'stopway', 'taxiway', 'taxilane') and g['type'] == 'LineString':
            pts = proj(g['coordinates'])
            length = sum(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) for i in range(len(pts) - 1))
            if length < 20:
                continue
            if kind in ('runway', 'stopway'):
                if w is None:
                    w = 45 if paved and length > 2400 else 23 if paved else 18
                placed = False
                for tile, piece, along in split_line(pts):
                    placed |= put(tile, [0, paved, round(w * 10), round(along * 10), round(length * 10), flat(tile, piece)])
                if placed:
                    stats['runway km'] += length / 1000
                if kind == 'runway' and placed:
                    refs = re.split(r'[/;]', p.get('ref') or '')
                    # Each end's heading looks along the runway from that end, taken over its first 300 m.
                    for end, nxt in ((pts, None), (pts[::-1], None)):
                        ax, ay = end[0]
                        d, k = 0.0, 1
                        while k < len(end) - 1 and d + math.hypot(end[k][0] - end[k - 1][0], end[k][1] - end[k - 1][1]) < 300:
                            d += math.hypot(end[k][0] - end[k - 1][0], end[k][1] - end[k - 1][1])
                            k += 1
                        h = bearing(ax, ay, *end[k])
                        tile = (math.floor(ax / TILE), math.floor(ay / TILE))
                        if put(tile, [4, dm(ax, tile[0]), dm(ay, tile[1]), round(h, 1), round(w * 10), round(length * 10), label_of(h, refs)]):
                            stats['runway ends'] += 1
            else:
                if w is None:
                    w = 10 if kind == 'taxilane' else 18
                placed = False
                for tile, piece, along in split_line(pts):
                    placed |= put(tile, [1, paved, round(w * 10), flat(tile, piece)])
                if placed:
                    stats['taxiway km'] += length / 1000
        elif kind in AREA and g['type'] in ('Polygon', 'MultiPolygon'):
            polys = [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']
            for poly in polys:
                ring = proj(poly[0])  # the outer ring; holes are rare in aprons and are left out
                if len(ring) > 1 and ring[0] == ring[-1]:
                    ring = ring[:-1]
                if len(ring) < 3 or area(ring) < 50:
                    continue
                xs, ys = [q[0] for q in ring], [q[1] for q in ring]
                for tx in range(math.floor(min(xs) / TILE), math.floor(max(xs) / TILE) + 1):
                    for ty in range(math.floor(min(ys) / TILE), math.floor(max(ys) / TILE) + 1):
                        piece = clip_ring(ring, tx * TILE, ty * TILE, (tx + 1) * TILE, (ty + 1) * TILE)
                        if len(piece) >= 3 and area(piece) >= 1:
                            if put((tx, ty), [2, paved, AREA[kind], flat((tx, ty), piece)]):
                                stats['paved areas'] += 1
        elif kind == 'helipad' and g['type'] == 'Point':
            x, y = fwd.transform(*g['coordinates'])
            tile = (math.floor(x / TILE), math.floor(y / TILE))
            if put(tile, [3, dm(x, tile[0]), dm(y, tile[1])]):
                stats['helipads'] += 1

    doc = {
        'about': 'Runways, taxiways, aprons and helipads (aeroway=*) from OpenStreetMap, cut to 500 m tiles, for public/aero.js. '
                 'Rows, in dm from the tile corner with y north (game z = -(tile y * 500 + y / 10)): '
                 '[0, paved, width dm, along dm, runway length dm, [x, y, ...]] runway centre line; [1, paved, width dm, [x, y, ...]] taxiway centre line; '
                 '[2, paved, kind (0 apron, 1 runway, 2 taxiway, 3 helipad), [x, y, ...]] paved area; [3, x, y] helipad; '
                 '[4, x, y, true heading deg, width dm, length dm, label] runway end. See tools/osm_aero.py.',
        'sources': {
            'data': 'OpenStreetMap contributors, ODbL 1.0 (extract ' + (stamp or 'unknown') + ')',
            'widths': 'OSM width where tagged; else typical widths (45 m for a main runway, 23 m for a paved runway, 18 m for a grass strip or a taxiway, 10 m for a taxilane)',
            'declination': 'About 18 degrees west over Gauteng in 2026 (NOAA World Magnetic Model 2025), for runway numbers not tagged',
        },
        'stamp': hashlib.sha1(json.dumps(sorted(out.items()), separators=(',', ':')).encode()).hexdigest()[:12],
        'stats': {k: round(v, 1) if isinstance(v, float) else v for k, v in stats.items()},
        'tiles': dict(sorted(out.items())),
    }
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp = out_path + '.part'
    with open(tmp, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
        f.write('\n')
    os.replace(tmp, out_path)
    print(f'{out_path}: {os.path.getsize(out_path) / 1e6:.2f} MB, {len(out)} tiles, {time.time() - started:.0f} s')
    for k, v in doc['stats'].items():
        print(f'  {k}: {v}')


if __name__ == '__main__':
    sys.exit(main())
