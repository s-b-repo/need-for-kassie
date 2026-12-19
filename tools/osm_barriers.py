#!/usr/bin/env python3
"""Mapped walls, fences, gates, booms, toll plazas and speed humps from OpenStreetMap, cut to the map's 500 m tiles.

Writes public/map/barriers.json, which public/barriers.js reads. The game already generates garden
walls along residential streets. Those are invented; these are the ones that are mapped:
perimeter walls, palisade and mesh fences, precast panel fences, retaining and noise walls,
hedges, guardrail, driveway gates set into walls, estate booms, bollards, toll plazas and the open
road toll gantries over the freeways. Also the street's traffic calming: speed humps, short bumps,
raised tables at crossings and rumble strips (OSM traffic_calming), which barriers.js lays across
the road and the car rides over.

    python3 tools/osm_barriers.py [--pbf data/osm/south-africa-*.osm.pbf] [--out public/map/barriers.json]

Needs osmium (the command-line tool) and pyproj. Reads only the local extract; nothing is
fetched. Runs in under a minute.

Heights. OpenStreetMap gives a height for very few of these (about 120 of 24,000 ways), so the rest
take a typical South African figure:
  - Boundary walls: 2.0 m, varied 1.8 to 2.2 m by plot. The National Building Regulations treat a
    wall or fence up to 1.8 m as minor building work, and municipal by-laws commonly allow up to
    2.1 m (sans10400.org.za, "Boundary walls and fences").
  - Steel palisade: 1.8 m with posts 2.75 m apart. SANS 301-12 covers steel palisade fences up to
    2.4 m for general purposes, with posts at 2.75 m centres; 1.5, 1.8 and 2.4 m are the stock
    heights local installers list.
  - Precast concrete panel fences: 1.8 m. Mesh, electric and chain-link fences: 1.8 m. Farm wire
    fences: 1.2 m. Hedges 1.5 m, retaining walls 1.2 m above the low side, noise walls 3.0 m,
    W-beam guardrail 0.75 m.
These are estimates and the game says so; a tagged height always wins.

Names: toll plazas keep their place name (Pumulani, Grasmere). Operators and the open-road tolling
brand are dropped, and the gantries are named after the bird or place in their OSM name.
"""
import argparse, collections, glob, hashlib, json, math, os, re, subprocess, sys, tempfile, time

from pyproj import Transformer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

KINDS = ['wall', 'retaining', 'noise', 'panel', 'palisade', 'mesh', 'farm', 'fence', 'hedge', 'guardrail', 'jersey',
         'gate', 'bollard', 'block', 'boom', 'plaza', 'tollgantry', 'roadgate', 'hump', 'bump', 'table', 'rumble', 'fuel', 'railcross',
         'stop', 'busstop', 'shelter', 'mast']
K = {k: i for i, k in enumerate(KINDS)}
# Lines: default height in metres.
HEIGHT = {'wall': 2.0, 'retaining': 1.2, 'noise': 3.0, 'panel': 1.8, 'palisade': 1.8, 'mesh': 1.8, 'farm': 1.2, 'fence': 1.8,
          'hedge': 1.5, 'guardrail': 0.75, 'jersey': 0.82, 'gate': 1.8, 'bollard': 0.9}
# Gates set into a wall or fence: how wide an opening each kind of gate node makes.
GATES = {'gate': 4.0, 'sliding_gate': 4.5, 'swing_gate': 3.6, 'lift_gate': 4.0, 'entrance': 1.2, 'wicket_gate': 1.0,
         'kissing_gate': 1.2, 'hampshire_gate': 3.6, 'full-height_turnstile': 1.2, 'turnstile': 1.0}
# Traffic calming (a point on the street; barriers.js lays it across): OSM traffic_calming values.
# Chicanes, islands, chokers and dips are left to the street layout.
CALMING = {'hump': 'hump', 'yes': 'hump', 'cushion': 'hump', 'bump': 'bump', 'table': 'table',
           'rumble_strip': 'rumble', 'mini_bumps': 'rumble'}
TILE = 500.0
SIMPLIFY = 0.25  # metres: points closer than this to the straight line between their neighbours go
TOLL_BRAND = re.compile(r'^\s*e-?\s*toll\s+', re.I)


def number(text):
    m = re.match(r'^\s*(\d+(?:[.,]\d+)?)\s*(m|cm|mm)?\s*$', str(text or ''))
    if not m:
        return None
    v = float(m.group(1).replace(',', '.'))
    return v / 100 if m.group(2) == 'cm' else v / 1000 if m.group(2) == 'mm' else v


def unit(key):
    """A stable number in [0, 1) for a feature, so its estimated height and finish never change between runs."""
    return int(hashlib.blake2b(key.encode(), digest_size=4).hexdigest(), 16) / 2 ** 32


def classify(p):
    """The kind of a mapped line, and the finish of a wall (0 plaster, 1 face brick, 2 precast), or None to skip it."""
    b = p.get('barrier')
    wall, ft, mat = p.get('wall', ''), (p.get('fence_type') or '').lower(), (p.get('material') or '').lower()
    look = 1 if mat in ('brick', 'bricks') or wall in ('brick', 'bri') else 2 if mat in ('concrete', 'precast') or wall == 'concrete' else 0 if mat in ('plaster', 'masonry', 'adobe') else -1
    if b == 'wall' or b == 'city_wall':
        if wall == 'noise_barrier':
            return 'noise', look
        if wall in ('retaining', 'retaining_wall'):
            return 'retaining', look
        if wall == 'steel_palisade':
            return 'palisade', -1
        return 'wall', look
    if b == 'retaining_wall':
        return 'retaining', look
    if b == 'noise_barrier':
        return 'noise', look
    if b == 'fence':
        if ft in ('concrete', 'wall', 'vibracrete', 'panel', 'precast'):
            return 'panel', 2
        if ft in ('metal', 'palisade', 'steel_palisade', 'bars', 'railing', 'metal_bars', 'pales'):
            return 'palisade', -1
        if ft in ('chain_link', 'electric', 'mesh', 'welded_mesh', 'chain', 'security'):
            return 'mesh', -1
        if ft in ('barbed_wire', 'wire', 'poles', 'pole', 'split_rail', 'post_and_rail', 'livestock'):
            return 'farm', -1
        return 'fence', -1
    if b == 'hedge':
        return 'hedge', -1
    if b == 'guard_rail':
        return 'guardrail', -1
    if b == 'jersey_barrier':
        return 'jersey', -1
    if b == 'bollard':
        return 'bollard', -1
    if b == 'gate':
        return 'gate', -1
    return None


def key7(c):
    return (round(c[0], 7), round(c[1], 7))


def load(pbf, bounds):
    with tempfile.TemporaryDirectory() as tmp:
        sel, clip, out = (os.path.join(tmp, n) for n in ('b.osm.pbf', 'clip.osm.pbf', 'b.geojsonseq'))
        subprocess.run(['osmium', 'tags-filter', pbf, 'w/barrier', 'n/barrier', 'n/traffic_calming', 'w/traffic_calming', 'nwr/amenity=fuel',
                        'n/railway=level_crossing', 'n/highway=bus_stop', 'n/highway=toll_gantry', 'nw/man_made=mast,tower', '-o', sel, '--overwrite',
                        '--no-progress'], check=True)
        subprocess.run(['osmium', 'extract', '-b', ','.join(map(str, bounds)), sel, '-o', clip, '--overwrite', '--no-progress',
                        '-s', 'complete_ways'], check=True)
        subprocess.run(['osmium', 'export', clip, '-f', 'geojsonseq', '-o', out, '--overwrite', '--no-progress', '--add-unique-id=type_id'],
                       check=True)
        stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                               capture_output=True, text=True).stdout.strip()
        with open(out) as f:
            return [json.loads(line.lstrip('\x1e')) for line in f], stamp


def simplify(pts, tol=SIMPLIFY, keep=()):
    """Douglas-Peucker on a list of (x, y); indices in keep always stay."""
    if len(pts) < 3:
        return pts
    mark = [False] * len(pts)
    mark[0] = mark[-1] = True
    for i in keep:
        mark[i] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        l = math.hypot(dx, dy)
        far, at = -1.0, -1
        for i in range(a + 1, b):
            # A closed ring starts and ends at one point: measure from that point instead of a line.
            d = abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / l if l > 1e-6 else math.hypot(pts[i][0] - ax, pts[i][1] - ay)
            if mark[i]:
                d = float('inf')
            if d > far:
                far, at = d, i
        if at >= 0 and far > tol:
            mark[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, m in zip(pts, mark) if m]


def lengths(pts):
    cum = [0.0]
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        cum.append(cum[-1] + math.hypot(bx - ax, by - ay))
    return cum


def cut(pts, cum, s0, s1):
    """The part of the polyline between distances s0 and s1 along it."""
    out = []
    for i in range(len(pts) - 1):
        a, b = cum[i], cum[i + 1]
        if b < s0 or a > s1 or b == a:
            continue
        def at(s):
            t = (s - a) / (b - a)
            return (pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t)
        if not out:
            out.append(at(max(s0, a)))
        out.append(at(min(s1, b)))
    return out


def tiled(pts):
    """Split a polyline at the 500 m tile lines. Yields ((tx, ty), points) runs, each inside one tile."""
    run, cur = [], None
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        ts = {0.0, 1.0}
        for a, b in ((ax, bx), (ay, by)):
            if a == b:
                continue
            lo, hi = sorted((a, b))
            k = math.floor(lo / TILE) + 1
            while k * TILE < hi:
                ts.add((k * TILE - a) / (b - a))
                k += 1
        ts = sorted(ts)
        for t0, t1 in zip(ts, ts[1:]):
            if t1 - t0 < 1e-9:
                continue
            p = (ax + (bx - ax) * t0, ay + (by - ay) * t0)
            q = (ax + (bx - ax) * t1, ay + (by - ay) * t1)
            m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            tile = (math.floor(m[0] / TILE), math.floor(m[1] / TILE))
            if tile != cur:
                if cur is not None and len(run) > 1:
                    yield cur, run
                cur, run = tile, [p]
            run.append(q)
    if cur is not None and len(run) > 1:
        yield cur, run


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--pbf', default=None)
    ap.add_argument('--out', default=os.path.join(ROOT, 'public', 'map', 'barriers.json'))
    args = ap.parse_args()
    pbf = args.pbf or sorted(glob.glob(os.path.join(ROOT, 'data', 'osm', 'south-africa-*.osm.pbf')))[-1]
    index = json.load(open(os.path.join(ROOT, 'public', 'map', 'index.json')))
    have = set(json.load(open(os.path.join(ROOT, 'public', 'map', 'tiles.idx.json'))))
    pr = index['projection']
    fwd = Transformer.from_crs('EPSG:4326', f"+proj=tmerc +lat_0={pr['lat0']} +lon_0={pr['lon0']} +k={pr['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
                               always_xy=True)
    started = time.time()
    features, stamp = load(pbf, index['bounds'])

    def project(coords):
        xs, ys = fwd.transform([c[0] for c in coords], [c[1] for c in coords])
        return list(zip(xs, ys))

    # Gate nodes, by their exact position, so the walls and fences they stand in can be opened there.
    gates, points = {}, []
    lines = []
    seen = set()
    for f in features:
        p, g, fid = f['properties'], f['geometry'], f['id']
        b = p.get('barrier')
        if not b and p.get('amenity') == 'fuel':
            # A filling station: a node, or the forecourt's outline (its middle).
            if g['type'] == 'Point':
                q = g['coordinates']
            else:
                ring = g['coordinates'] if g['type'] == 'LineString' else g['coordinates'][0] if g['type'] == 'Polygon' else g['coordinates'][0][0]
                q = (sum(c[0] for c in ring) / len(ring), sum(c[1] for c in ring) / len(ring))
            points.append(('fuel', (round(q[0], 7), round(q[1], 7)), p, fid))
            continue
        if not b and p.get('railway') == 'level_crossing' and g['type'] == 'Point':
            points.append(('railcross', key7(g['coordinates']), p, fid))
            continue
        if not b and p.get('highway') == 'toll_gantry' and g['type'] == 'Point':
            # An open-road toll gantry mapped only as highway=toll_gantry (most of Johannesburg's e-toll
            # gantries are tagged this way, with no barrier=toll_booth).
            points.append(('gantry', key7(g['coordinates']), p, fid))
            continue
        if not b and p.get('highway') == 'bus_stop' and g['type'] == 'Point':
            # A shelter where mapped (about 7 % say yes, 5 % no); the game picks for the rest.
            sh = p.get('shelter')
            points.append(('shelter' if sh == 'yes' else 'busstop' if sh == 'no' else 'stop', key7(g['coordinates']), p, fid))
            continue
        if not b and (p.get('man_made') == 'mast' or (p.get('man_made') == 'tower' and p.get('tower:type') == 'communication')):
            # Radio and cell masts. A tall tower (over 60 m) is a landmark the map pack draws itself.
            h = number(p.get('height'))
            if h is not None and h > 60:
                continue
            t = g['type']
            ring = [g['coordinates']] if t == 'Point' else g['coordinates'] if t == 'LineString' else g['coordinates'][0] if t == 'Polygon' else g['coordinates'][0][0]
            q = (sum(c[0] for c in ring) / len(ring), sum(c[1] for c in ring) / len(ring))
            points.append(('mast', (round(q[0], 7), round(q[1], 7)), p, fid))
            continue
        if not b:
            # Traffic calming: a node on the street, or now and then a short way across it (its middle).
            tc = CALMING.get(p.get('traffic_calming'))
            if tc and g['type'] in ('Point', 'LineString'):
                q = g['coordinates'] if g['type'] == 'Point' else g['coordinates'][len(g['coordinates']) // 2]
                if g['type'] == 'LineString' and len(g['coordinates']) == 2:
                    a, z = g['coordinates']
                    q = ((a[0] + z[0]) / 2, (a[1] + z[1]) / 2)
                points.append(('calming:' + tc, (round(q[0], 7), round(q[1], 7)), p, fid))
            continue
        if g['type'] == 'Point':
            c = (round(g['coordinates'][0], 7), round(g['coordinates'][1], 7))
            if b in GATES:
                gates[c] = (b, fid)
            points.append((b, c, p, fid))
            continue
        if b == 'toll_booth':
            # A booth or canopy outline, or a gantry drawn across the carriageways: a point at its middle.
            ring = g['coordinates'] if g['type'] == 'LineString' else g['coordinates'][0] if g['type'] == 'Polygon' else g['coordinates'][0][0]
            cx = sum(q[0] for q in ring) / len(ring)
            cy = sum(q[1] for q in ring) / len(ring)
            points.append((b, (round(cx, 7), round(cy, 7)), p, fid))
            continue
        if b == 'lift_gate':
            ring = g['coordinates'] if g['type'] == 'LineString' else g['coordinates'][0]
            points.append((b, (round(ring[0][0], 7), round(ring[0][1], 7)), p, fid))
            continue
        kind = classify(p)
        if not kind:
            continue
        # A closed way may come out both as a line and as an area. Keep one.
        num = int(fid[1:])
        wid = num if fid[0] == 'w' else num // 2 if fid[0] == 'a' and num % 2 == 0 else None
        if wid is not None:
            if wid in seen:
                continue
            seen.add(wid)
        if g['type'] == 'LineString':
            rings = [g['coordinates']]
        elif g['type'] == 'Polygon':
            rings = g['coordinates'][:1]
        elif g['type'] == 'MultiPolygon':
            rings = [poly[0] for poly in g['coordinates']]
        else:
            continue
        for r in rings:
            lines.append((kind, p, fid, r))

    out = collections.defaultdict(list)
    stats = collections.Counter()
    km = collections.Counter()
    tagged = collections.Counter()
    used_gates = set()
    for (kind, look), p, fid, ring in lines:
        h = number(p.get('height'))
        if h is not None and 0.3 <= h <= 8:
            tagged[kind] += 1
        else:
            h = HEIGHT[kind]
            if kind == 'wall':
                h = 1.8 + 0.4 * unit(fid)
        if kind in ('wall', 'retaining', 'noise') and look < 0:
            u = unit(fid + ':look')
            look = 0 if u < 0.4 else 1 if u < 0.72 else 2
        pts = project(ring)
        # Merge repeated points.
        clean = [pts[0]]
        keys = [(round(ring[0][0], 7), round(ring[0][1], 7))]
        for q, c in zip(pts[1:], ring[1:]):
            if math.hypot(q[0] - clean[-1][0], q[1] - clean[-1][1]) > 0.05:
                clean.append(q)
                keys.append((round(c[0], 7), round(c[1], 7)))
        if len(clean) < 2:
            continue
        cum = lengths(clean)
        total = cum[-1]
        # Openings where a gate node stands in the line.
        holes = []
        if kind not in ('gate', 'guardrail', 'jersey', 'bollard'):
            for i, c in enumerate(keys):
                gk = gates.get(c)
                if not gk:
                    continue
                w = GATES[gk[0]]
                s = cum[i]
                holes.append((max(0.0, s - w / 2), min(total, s + w / 2), gk[0]))
                used_gates.add(c)
        holes.sort()
        pieces, s = [], 0.0
        for a, b, g in holes:
            if a > s + 0.3:
                pieces.append((kind, cut(clean, cum, s, a)))
            if b - a > 0.5:
                gate_kind = 'roadgate' if g == 'lift_gate' else 'gate'
                pieces.append((gate_kind, cut(clean, cum, a, b)))
            s = max(s, b)
        if total > s + 0.3:
            pieces.append((kind, cut(clean, cum, s, total)))
        for k, run in pieces:
            run = simplify(run)
            ph = h if k == kind else min(h, 2.2) if k == 'gate' else 1.0
            for tile, part in tiled(run):
                key = f'{tile[0]}_{tile[1]}'
                if key not in have:
                    continue
                ox, oy = tile[0] * TILE, tile[1] * TILE
                flat = []
                for x, y in part:
                    flat += [min(5000, max(0, round((x - ox) * 10))), min(5000, max(0, round((y - oy) * 10)))]
                if len(flat) < 4 or (flat[0] == flat[-2] and flat[1] == flat[-1] and len(flat) == 4):
                    continue
                out[key].append([K[k], round(ph * 10), look if k in ('wall', 'retaining', 'noise', 'panel') else -1, flat])
                stats[k] += 1
                km[k] += lengths(part)[-1] / 1000

    # Points: booms, gates across roads, bollards, blocks, toll booths, toll gantries and traffic calming.
    names = []
    for b, c, p, fid in points:
        kind = None
        name = ''
        if b.startswith('calming:'):
            kind = b[8:]
        elif b in ('fuel', 'railcross', 'stop', 'busstop', 'shelter', 'mast'):
            kind = b
        elif b == 'lift_gate':
            kind = 'boom'
        elif b in GATES and c not in used_gates:
            kind = 'roadgate'
        elif b == 'bollard':
            kind = 'bollard'
        elif b in ('block', 'jersey_barrier'):
            kind = 'block'
        elif b == 'gantry':
            kind, name = 'tollgantry', TOLL_BRAND.sub('', (p.get('name') or '').strip()).strip()
        elif b == 'toll_booth':
            raw = (p.get('name') or '').strip()
            if TOLL_BRAND.match(raw) or (p.get('network') or '').lower() in ('e-toll', 'etoll'):
                kind, name = 'tollgantry', TOLL_BRAND.sub('', raw).strip()
            else:
                kind, name = 'plaza', re.sub(r'\s*(TOL Gate|Tollgate|Tollstation|Toll Plaza)$', ' Plaza', raw).strip()
                if name and not name.endswith('Plaza') and '(' not in name:
                    name += ' Plaza'
                name = name.replace('Doonpoort', 'Doornpoort')
        if not kind:
            continue
        x, y = project([c])[0]
        tile = (math.floor(x / TILE), math.floor(y / TILE))
        key = f'{tile[0]}_{tile[1]}'
        if key not in have:
            continue
        ni = -1
        if name:
            if name not in names:
                names.append(name)
            ni = names.index(name)
        row = [K[kind], round((x - tile[0] * TILE) * 10), round((y - tile[1] * TILE) * 10), ni]
        if kind == 'mast':
            # Its build where tagged (0 unknown, 1 lattice, 2 pole), and its height in dm where tagged.
            con = p.get('tower:construction', '')
            h = number(p.get('height'))
            row += [1 if 'lattice' in con else 2 if con in ('freestanding', 'tube', 'guyed_tube', 'mast', 'monopole') else 0,
                    round(h * 10) if h is not None and 8 <= h <= 60 else 0]
            if h is not None and 8 <= h <= 60:
                tagged[kind] += 1
        out[key].append(row)
        stats[kind] += 1

    doc = {
        'about': 'Mapped walls, fences, gates, booms, toll plazas, speed humps, filling stations, level crossings, bus stops and masts '
                 'from OpenStreetMap, '
                 'cut to 500 m tiles. '
                 'Lines: [kind, height dm, finish (0 plaster, 1 face brick, 2 precast, -1 none), [x, y dm from the tile corner, ...]]. '
                 'Points: [kind, x dm, y dm, name index or -1]; a mast adds [build (0 unknown, 1 lattice, 2 pole), height dm or 0]. '
                 'y is north; game z = -(tile y * 500 + y / 10).',
        'sources': {
            'data': 'OpenStreetMap contributors, ODbL 1.0 (extract ' + (stamp or 'unknown') + ')',
            'heights': ['sans10400.org.za "Boundary walls and fences": walls and fences up to 1.8 m are minor building work; '
                        'municipal by-laws commonly allow 2.1 m',
                        'SANS 301-12 (steel palisade fences and gates): up to 2.4 m for general purposes, posts at 2.75 m centres',
                        'Local installers list 1.5, 1.8 and 2.4 m stock palisade heights'],
            'calming': ['CSIR (Emslie 1997), "Design and implementation of speed humps: supplement to the National Guidelines for '
                        'Traffic Calming": round-top humps 3.6 to 4 m long (typically 3.7 m) and 120, 100 or 80 mm high for 30, 40 or '
                        '50 km/h; flat-top humps 100 to 120 mm high with a 2 to 2.4 m top and 1:15 to 1:40 ramps; 0.5 m speed bumps '
                        '(100 to 150 mm) only on private property. Drawn: 3.7 m by 100 mm, 5.4 m tables, 0.5 m by 100 mm bumps on '
                        'service roads only, since South African mappers tag street humps "bump". Rumble strips 12 mm: a typical figure.'],
            'note': 'Fewer than 1 % of these features carry a mapped height. The others are typical South African figures, not measurements.',
        },
        'stamp': hashlib.sha1(json.dumps(sorted(out.items()), separators=(',', ':')).encode()).hexdigest()[:12],
        'kinds': KINDS,
        'names': names,
        'stats': {k: {'pieces': stats[k], 'km': round(km[k], 1), 'tagged_height': tagged[k]} for k in KINDS if stats[k]},
        'tiles': dict(sorted(out.items())),
    }
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    tmp = args.out + '.part'
    with open(tmp, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
    os.replace(tmp, args.out)
    size = os.path.getsize(args.out)
    print(f'{args.out}: {size / 1e6:.1f} MB, {len(out)} tiles, {time.time() - started:.0f} s')
    for k, v in doc['stats'].items():
        print(f'  {k:11s} {v["pieces"]:7d} pieces  {v["km"]:8.1f} km  {v["tagged_height"]:5d} with a mapped height')
    print('  plazas:', ', '.join(names[:40]))


if __name__ == '__main__':
    sys.exit(main())
