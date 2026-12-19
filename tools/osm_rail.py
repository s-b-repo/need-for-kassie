#!/usr/bin/env python3
"""Passenger train routes from OpenStreetMap (route=train relations) for public/trains.js.

Writes public/map/rail.json: each route as one line in game space (decimetres, x east, z south), which of its
points are in a tunnel or on a bridge, the stops along it (metres from its start), its kind (0 commuter,
1 rapid: standard gauge, 1435 mm) and the route that runs back the other way on the other track, if any.
trains.js runs invented trains to a made-up timetable on them; no operator, line or brand name is kept.

    python3 tools/osm_rail.py [--pbf data/osm/south-africa-*.osm.pbf] [--out public/map/rail.json]

Needs osmium (the command-line tool) and pyproj. Reads only the local extract; nothing is fetched.

Routes are the relations' member ways chained end to end, cut where the chain breaks or leaves the map and
kept from 2 km. A route that mostly runs over one already kept, in the same direction, is left out (an
express over a stopping line, a long-distance train over the commuter tracks), so trains on the same
track in the same direction are rare. Heritage narrow gauge (610 mm) is left out.
"""
import argparse, glob, hashlib, json, math, os, subprocess, sys, tempfile, time

from pyproj import Transformer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILE = 500
MIN_LENGTH = 2000     # metres: shorter pieces are dropped
COVERED = 0.6         # a route this much over kept ones (same direction, within NEAR m) is dropped
NEAR = 6.0
SNAP = 80.0           # metres: a stop further than this from its route is ignored
TUNNEL, BRIDGE = 1, 2


def opl_tags(field):
    out = {}
    for kv in field.split(','):
        if '=' in kv:
            k, v = kv.split('=', 1)
            out[decode(k)] = decode(v)
    return out


def decode(s):
    """OPL escapes: %xxxx% is a Unicode code point in hex."""
    out, i = [], 0
    while i < len(s):
        if s[i] == '%':
            j = s.index('%', i + 1)
            out.append(chr(int(s[i + 1:j], 16)))
            i = j + 1
        else:
            out.append(s[i])
            i += 1
    return ''.join(out)


def read(pbf):
    with tempfile.TemporaryDirectory() as tmp:
        sel = os.path.join(tmp, 'routes.osm.pbf')
        subprocess.run(['osmium', 'tags-filter', pbf, 'r/route=train', '-o', sel, '--overwrite', '--no-progress'], check=True)
        opl = subprocess.run(['osmium', 'cat', sel, '-f', 'opl'], check=True, capture_output=True, text=True).stdout
        stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                               capture_output=True, text=True).stdout.strip()
    nodes, ways, rels = {}, {}, []
    for line in opl.splitlines():
        parts = line.split(' ')
        kind, oid = parts[0][0], int(parts[0][1:])
        fields = {p[0]: p[1:] for p in parts[1:] if p}
        if kind == 'n':
            if fields.get('x'):
                nodes[oid] = (float(fields['x']), float(fields['y']))
        elif kind == 'w':
            refs = [int(r[1:]) for r in fields.get('N', '').split(',') if r]
            ways[oid] = (refs, opl_tags(fields.get('T', '')))
        elif kind == 'r':
            members = []
            for m in fields.get('M', '').split(','):
                if not m:
                    continue
                ref, role = m.split('@', 1)
                members.append((ref[0], int(ref[1:]), decode(role)))
            rels.append((oid, opl_tags(fields.get('T', '')), members))
    return nodes, ways, rels, stamp


def chain(member_ways, ways):
    """The member ways joined end to end: lists of (node id, flags of the stretch ending at that node)."""
    pieces, cur, count = [], None, 0
    for wid in member_ways:
        if wid not in ways:
            if cur:
                pieces.append(cur)
            cur, count = None, 0
            continue
        refs, tags = ways[wid]
        flag = (TUNNEL if tags.get('tunnel') in ('yes', 'building_passage') else 0) | (BRIDGE if tags.get('bridge') and tags.get('bridge') != 'no' else 0)
        seq = [(r, flag) for r in refs]
        if cur is None:
            cur, count = [(seq[0][0], 0)] + seq[1:], 1
            continue
        end = cur[-1][0]
        if count == 1 and end not in (refs[0], refs[-1]) and cur[0][0] in (refs[0], refs[-1]):
            # The first way runs the other way round.
            flags = [f for _, f in cur][1:] + [0]
            cur = [(n, f) for (n, _), f in zip(reversed(cur), reversed(flags))]
            cur[0] = (cur[0][0], 0)
            end = cur[-1][0]
        if end == refs[0]:
            cur += seq[1:]
        elif end == refs[-1]:
            cur += list(reversed(seq))[1:]
        else:
            pieces.append(cur)
            cur, count = [(seq[0][0], 0)] + seq[1:], 0
        count += 1
    if cur:
        pieces.append(cur)
    return pieces


def simplify(pts, flags, tol=0.6):
    """Douglas-Peucker within runs of equal flags (points where the flags change are kept)."""
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    for i in range(1, len(pts)):
        if flags[i] != flags[i - 1]:
            keep[i - 1] = keep[i] = True
    stack = []
    marks = [i for i, k in enumerate(keep) if k]
    for a, b in zip(marks, marks[1:]):
        stack.append((a, b))
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        (ax, az), (bx, bz) = pts[a], pts[b]
        dx, dz = bx - ax, bz - az
        l2 = dx * dx + dz * dz or 1e-9
        best, at = -1, -1
        for i in range(a + 1, b):
            px, pz = pts[i]
            t = max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / l2))
            d = math.hypot(px - ax - dx * t, pz - az - dz * t)
            if d > best:
                best, at = d, i
        if best > tol:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [i for i, k in enumerate(keep) if k]


def cumulative(pts):
    out = [0.0]
    for i in range(1, len(pts)):
        out.append(out[-1] + math.dist(pts[i - 1], pts[i]))
    return out


def project_onto(pts, cum, x, z):
    """(distance from the line, metres along it) of the nearest point."""
    best = (math.inf, 0.0)
    for i in range(len(pts) - 1):
        (ax, az), (bx, bz) = pts[i], pts[i + 1]
        dx, dz = bx - ax, bz - az
        l2 = dx * dx + dz * dz or 1e-9
        t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2))
        d = math.hypot(x - ax - dx * t, z - az - dz * t)
        if d < best[0]:
            best = (d, cum[i] + math.sqrt(l2) * t)
    return best


class Grid:
    """Segments of the routes kept so far, for the covered test."""
    def __init__(self, cell=60):
        self.cell, self.cells = cell, {}

    def add(self, pts):
        for i in range(len(pts) - 1):
            (ax, az), (bx, bz) = pts[i], pts[i + 1]
            for cx in range(math.floor(min(ax, bx) / self.cell) - 1, math.floor(max(ax, bx) / self.cell) + 2):
                for cz in range(math.floor(min(az, bz) / self.cell) - 1, math.floor(max(az, bz) / self.cell) + 2):
                    self.cells.setdefault((cx, cz), []).append((ax, az, bx, bz))

    def along(self, x, z, hx, hz):
        """Whether a kept segment runs within NEAR m of (x, z) in direction (hx, hz)."""
        for ax, az, bx, bz in self.cells.get((math.floor(x / self.cell), math.floor(z / self.cell)), ()):
            dx, dz = bx - ax, bz - az
            l = math.hypot(dx, dz) or 1e-9
            t = max(0, min(1, ((x - ax) * dx + (z - az) * dz) / (l * l)))
            if math.hypot(x - ax - dx * t, z - az - dz * t) < NEAR and (dx * hx + dz * hz) / l > 0.7:
                return True
        return False


def main():
    started = time.time()
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--root', default=ROOT, help='the game folder (for public/map/index.json and tiles.idx.json)')
    ap.add_argument('--pbf', default=None)
    ap.add_argument('--out', default=None)
    args = ap.parse_args()
    root = args.root
    pbf = args.pbf or sorted(glob.glob(os.path.join(root, 'data', 'osm', 'south-africa-*.osm.pbf')))[-1]
    out_path = args.out or os.path.join(root, 'public', 'map', 'rail.json')
    index = json.load(open(os.path.join(root, 'public', 'map', 'index.json')))
    have = set(json.load(open(os.path.join(root, 'public', 'map', 'tiles.idx.json'))))
    pr = index['projection']
    fwd = Transformer.from_crs('EPSG:4326', f"+proj=tmerc +lat_0={pr['lat0']} +lon_0={pr['lon0']} +k={pr['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
                               always_xy=True)
    nodes, ways, rels, stamp = read(pbf)
    xy = {}

    def game(nid):
        if nid not in xy:
            e, n = fwd.transform(*nodes[nid])
            xy[nid] = (e, -n)  # game space: z south
        return xy[nid]

    inside = lambda p: f'{math.floor(p[0] / TILE)}_{math.floor(-p[1] / TILE)}' in have
    stats = {'relations': len(rels), 'pieces': 0, 'covered': 0, 'routes': 0, 'km': 0.0, 'stops': 0, 'paired': 0}
    found = []
    for rid, tags, members in rels:
        member_ways = [ref for t, ref, role in members if t == 'w' and not role.startswith('platform')]
        gauges = [ways[w][1].get('gauge') for w in member_ways if w in ways]
        if gauges and gauges.count('610') > len(gauges) / 2:
            continue
        kind = 1 if gauges and gauges.count('1435') > len(gauges) / 2 else 0
        stops = [game(ref) for t, ref, role in members if t == 'n' and role.startswith('stop') and ref in nodes]
        for piece in chain(member_ways, ways):
            piece = [(n, f) for n, f in piece if n in nodes]
            # Cut where it leaves the map.
            run = []
            for n, f in piece + [(None, 0)]:
                p = game(n) if n is not None else None
                if p is not None and inside(p):
                    run.append((p, f if run else 0))
                    continue
                if len(run) >= 2:
                    pts = [p for p, _ in run]
                    if cumulative(pts)[-1] >= MIN_LENGTH:
                        found.append({'kind': kind, 'pts': pts, 'flags': [f for _, f in run], 'stops': stops, 'members': len(member_ways)})
                run = []
    stats['pieces'] = len(found)
    # Stopping services first: they keep the track; what runs over them is dropped.
    found.sort(key=lambda r: (-len(r['stops']), -cumulative(r['pts'])[-1]))
    grid, routes = Grid(), []
    for r in found:
        pts, cum = r['pts'], cumulative(r['pts'])
        samples, over = 0, 0
        s = 0.0
        i = 0
        while s < cum[-1]:
            while i < len(cum) - 2 and cum[i + 1] < s:
                i += 1
            (ax, az), (bx, bz) = pts[i], pts[i + 1]
            l = cum[i + 1] - cum[i] or 1e-9
            t = (s - cum[i]) / l
            samples += 1
            over += grid.along(ax + (bx - ax) * t, az + (bz - az) * t, (bx - ax) / l, (bz - az) / l)
            s += 100
        if samples and over / samples >= COVERED:
            stats['covered'] += 1
            continue
        grid.add(pts)
        keep = simplify(pts, r['flags'])
        spts, sflags = [pts[i] for i in keep], [max(r['flags'][a + 1:b + 1] or [r['flags'][b]]) for a, b in zip([keep[0]] + keep[:-1], keep)]
        sflags[0] = 0
        scum = cumulative(spts)
        at = []
        for x, z in r['stops']:
            d, s = project_onto(spts, scum, x, z)
            if d <= SNAP and all(abs(s - o) > 150 for o in at):
                at.append(s)
        at.sort()
        routes.append({'kind': r['kind'], 'pts': spts, 'flags': sflags, 'stops': at, 'length': scum[-1]})
    # The route back on the other track: its start near this one's end and its end near this one's start.
    for i, a in enumerate(routes):
        a['pair'] = -1
    for i, a in enumerate(routes):
        if a['pair'] >= 0:
            continue
        best = None
        for j, b in enumerate(routes):
            if j == i or b['pair'] >= 0 or b['kind'] != a['kind']:
                continue
            d = math.dist(a['pts'][-1], b['pts'][0]) + math.dist(a['pts'][0], b['pts'][-1])
            if d < 800 and 0.8 < a['length'] / b['length'] < 1.25 and (best is None or d < best[0]):
                best = (d, j)
        if best:
            a['pair'], routes[best[1]]['pair'] = best[1], i
            stats['paired'] += 2
    out = []
    for r in routes:
        flat = []
        for x, z in r['pts']:
            flat += [round(x * 10), round(z * 10)]
        out.append({'kind': r['kind'], 'pts': flat, 'flags': r['flags'], 'stops': [round(s, 1) for s in r['stops']], 'pair': r['pair']})
        stats['km'] += r['length'] / 1000
        stats['stops'] += len(r['stops'])
    stats['routes'] = len(out)
    stats['km'] = round(stats['km'], 1)
    doc = {
        'about': 'Passenger train routes from OpenStreetMap (route=train), for public/trains.js. Routes: pts the line in game '
                 'space (decimetres, x east, z south), flags per point (1 tunnel, 2 bridge: for the stretch ending at it), '
                 'stops in metres from the start, kind 0 commuter or 1 rapid (standard gauge), pair the route back on the other '
                 'track or -1. No operator, line or brand names. See tools/osm_rail.py.',
        'sources': {'data': 'OpenStreetMap contributors, ODbL 1.0 (extract ' + (stamp or 'unknown') + ')'},
        'stamp': hashlib.sha1(json.dumps(out, separators=(',', ':')).encode()).hexdigest()[:12],
        'stats': stats,
        'routes': out,
    }
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp = out_path + '.part'
    with open(tmp, 'w') as fh:
        json.dump(doc, fh, separators=(',', ':'))
        fh.write('\n')
    os.replace(tmp, out_path)
    print(f'{out_path}: {os.path.getsize(out_path) / 1e6:.2f} MB, {len(out)} routes, {time.time() - started:.0f} s')
    print('  ' + ', '.join(f'{k} {v}' for k, v in stats.items()))


if __name__ == '__main__':
    sys.exit(main())
