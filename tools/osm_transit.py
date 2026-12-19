#!/usr/bin/env python3
"""Bus lanes, BRT platforms and stations, taxi rank areas, give-way signs, crossings and named places, from OpenStreetMap.

Writes two files beside the map pack, so none of it needs a pack rebuild:

  public/map/transit.json   per 500 m tile, read by public/transit.js:
    b  bus lanes: [dir, mask, n, x, y, x, y, ...]
         dir   1 along the way as mapped, -1 against it, 0 the whole carriageway is for buses
               (psv=designated or bus=designated on a road closed to other traffic)
         mask  which lanes, counted from the kerb in that direction of travel (bit 0 the kerb lane).
               OSM lists lanes left to right as seen by the driver, and South Africa drives on the
               left, so the first lane in a bus:lanes list is the kerb lane.
         n     lanes in that direction when the tags say (0 when they do not)
    p  platforms and stations: [kind, closed, x, y, ...]  kind 0 bus platform, 1 rail platform,
         2 station or bus station area, 3 taxi rank area
    g  give-way signs: [x, y, dir]  dir 1 forward, -1 backward, 0 not tagged
    c  crossings: [type, x, y]  type 0 marked (zebra, marked, uncontrolled), 1 at a robot (traffic
         signals), 2 unmarked, 3 not said
  Coordinates are decimetres from the tile's south-west corner, y north, in the pack's projection.

  public/map/places.json    read by world.js for search:
    add   [[name, kind, x, y]]  named areas (airports, stadiums, malls, universities, hospitals,
          stations, ranks, police stations, sights), metres, y north, like index.json pois. The
          pack takes its points of interest from nodes only, so places mapped as an outline (OR
          Tambo, FNB Stadium, Sandton City, Wits, the Union Buildings) were not in search.
    hide  [[name, x, y]]  attraction nodes that are animal enclosures inside a zoo ("Seals"), which
          the pack lists as sights

    python3 tools/osm_transit.py [--pbf data/osm/south-africa-*.osm.pbf]

Needs osmium (the command-line tool) and pyproj. Reads only the local extract; nothing is fetched.
OpenStreetMap data, ODbL 1.0; the game's credits already name it. Run it again after a pack rebuild.
"""
import argparse, glob, json, math, os, subprocess, sys, tempfile, time

from pyproj import Transformer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILE = 500.0
VERSION = 1
BUS = {'designated', 'only'}
YES = {'yes', '1', 'true'}
CROSS = {'zebra': 0, 'marked': 0, 'uncontrolled': 0, 'traffic_signals': 1, 'unmarked': 2, 'no': 2}
PLACE_TAGS = [('aeroway', 'aerodrome', 'airport'), ('leisure', 'stadium', 'stadium'), ('shop', 'mall', 'mall'),
              ('amenity', 'university', 'university'), ('amenity', 'college', 'university'),
              ('amenity', 'hospital', 'hospital'), ('amenity', 'police', 'police'), ('railway', 'station', 'station'),
              ('public_transport', 'station', 'station'), ('amenity', 'bus_station', 'rank'), ('amenity', 'taxi', 'rank'),
              ('tourism', 'attraction', 'sight'), ('tourism', 'museum', 'sight'), ('tourism', 'zoo', 'sight'),
              ('historic', 'monument', 'sight'), ('historic', 'memorial', 'sight'),
              # Landmark public buildings (the Union Buildings is amenity=public_building): only with a
              # Wikidata entry, so the municipal offices and magistrates' courts of every town stay out.
              ('amenity', 'public_building', 'sight'), ('amenity', 'townhall', 'sight'), ('amenity', 'courthouse', 'sight')]
NOTED = {'public_building', 'townhall', 'courthouse'}


def load(pbf, bounds, tmp):
    sel, clip, out = (os.path.join(tmp, n) for n in ('t.osm.pbf', 'clip.osm.pbf', 't.geojsonseq'))
    keys = ['bus:lanes', 'bus:lanes:forward', 'bus:lanes:backward', 'psv:lanes', 'psv:lanes:forward', 'psv:lanes:backward',
            'lanes:bus', 'lanes:bus:forward', 'lanes:bus:backward', 'lanes:psv', 'lanes:psv:forward', 'lanes:psv:backward',
            'busway', 'busway:left', 'busway:right', 'busway:both']
    filters = ['w/' + k for k in keys] + ['w/psv=designated', 'w/bus=designated',
               'nw/public_transport=platform,station', 'nwr/amenity=bus_station,taxi', 'w/railway=platform', 'w/highway=platform',
               'n/highway=give_way,crossing', 'wr/aeroway=aerodrome', 'wr/leisure=stadium', 'wr/shop=mall',
               'wr/amenity=university,college,hospital,police,public_building,townhall,courthouse', 'wr/railway=station', 'nwr/tourism=attraction,museum,zoo',
               'wr/historic=monument,memorial']
    subprocess.run(['osmium', 'tags-filter', pbf, *filters, '-o', sel, '--overwrite', '--no-progress'], check=True)
    subprocess.run(['osmium', 'extract', '-b', ','.join(map(str, bounds)), sel, '-o', clip, '--overwrite', '--no-progress',
                    '-s', 'smart'], check=True)
    subprocess.run(['osmium', 'export', clip, '-f', 'geojsonseq', '-o', out, '--overwrite', '--no-progress',
                    '--add-unique-id=type_id', '-a', 'type,id'], check=True)
    stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                           capture_output=True, text=True).stdout.strip()
    with open(out) as f:
        return [json.loads(line.lstrip('\x1e')) for line in f], stamp


def lanes_mask(text):
    """'no|no|designated' -> (mask from the left, count). Left is the kerb on South African roads."""
    parts = [p.strip() for p in text.split('|')]
    mask = 0
    for j, p in enumerate(parts):
        if p in BUS:
            mask |= 1 << j
    return mask, len(parts)


def number(text):
    try:
        return max(0, int(float(str(text).split(';')[0])))
    except (TypeError, ValueError):
        return 0


def bus_runs(t):
    """[(dir, mask, n)] for a way's tags: which of its lanes are bus lanes, by direction of travel."""
    # Only carriageways: a busway is already a road of its own in the pack (kind 11).
    if t.get('highway') in (None, 'busway', 'platform', 'footway', 'cycleway', 'path', 'steps', 'pedestrian', 'construction'):
        return []
    oneway = t.get('oneway') in YES or t.get('oneway') == '-1' or t.get('highway') == 'motorway' or t.get('junction') == 'roundabout'
    flip = -1 if t.get('oneway') == '-1' else 1
    lanes = number(t.get('lanes'))
    # A road closed to everything but buses: the whole carriageway.
    closed = t.get('access') in ('no', 'private') or t.get('motor_vehicle') == 'no' or t.get('motorcar') == 'no'
    if closed and (t.get('psv') in BUS or t.get('bus') in BUS):
        return [(0, 255, lanes)]
    out = {}

    def add(d, mask, n):
        if mask:
            m, k = out.get(d, (0, 0))
            out[d] = (m | mask, max(k, n))
    for d, suffix in ((1, ''), (-1, ':backward')) if oneway else ((1, ':forward'), (-1, ':backward')):
        if oneway and d == -1:
            continue
        for key in ('bus:lanes', 'psv:lanes'):
            v = t.get(key + suffix) if suffix or oneway else None
            if v:
                add(d * flip, *lanes_mask(v))
        for key in ('lanes:bus', 'lanes:psv'):
            k = number(t.get(key + (suffix if suffix else '')))
            if k:
                add(d * flip, (1 << min(k, 8)) - 1, lanes if oneway else 0)
    if not oneway:
        # A plain lanes:psv on a two-way road: one kerb lane each way when it says two or more.
        for key in ('lanes:bus', 'lanes:psv'):
            k = number(t.get(key))
            if k >= 2:
                add(1, 1, 0)
                add(-1, 1, 0)
    # The older busway scheme: left is the forward kerb here, right the backward kerb on a two-way road.
    for key, dirs in (('busway', (1, -1) if not oneway else (1,)), ('busway:both', (1, -1)), ('busway:left', (1,)),
                      ('busway:right', (-1,) if not oneway else ())):
        if t.get(key) == 'lane':
            for d in dirs:
                add(d * flip, 1, lanes if oneway else 0)
    return [(d, m, n) for d, (m, n) in out.items()]


def simplify(pts, tol=0.4):
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (ax, ay), (bx, by) = pts[a], pts[b]
        dx, dy = bx - ax, by - ay
        l = math.hypot(dx, dy)
        far, at = -1.0, -1
        for i in range(a + 1, b):
            d = abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / l if l > 1e-6 else math.hypot(pts[i][0] - ax, pts[i][1] - ay)
            if d > far:
                far, at = d, i
        if at >= 0 and far > tol:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(pts, keep) if k]


def tiled(pts):
    """Split a polyline at the tile lines: ((tx, ty), run) pieces, each inside one tile."""
    run, cur = [], None
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        ts = {0.0, 1.0}
        for a, b in ((ax, bx), (ay, by)):
            if a != b:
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
            tile = (math.floor((p[0] + q[0]) / 2 / TILE), math.floor((p[1] + q[1]) / 2 / TILE))
            if tile != cur:
                if cur is not None and len(run) > 1:
                    yield cur, run
                cur, run = tile, [p]
            run.append(q)
    if cur is not None and len(run) > 1:
        yield cur, run


def rings(geom):
    """The outer rings of a polygon or multipolygon, or the line of a linestring."""
    t, c = geom['type'], geom['coordinates']
    if t == 'Polygon':
        return [c[0]], True
    if t == 'MultiPolygon':
        return [p[0] for p in c], True
    if t == 'LineString':
        return [c], False
    return [], False


def area_centre(pts):
    """Centroid and area of a ring of (x, y)."""
    a = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        k = x0 * y1 - x1 * y0
        a += k
        cx += (x0 + x1) * k
        cy += (y0 + y1) * k
    if abs(a) < 1e-6:
        return sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts), 0.0
    return cx / (3 * a), cy / (3 * a), abs(a) / 2


def inside(pts, x, y):
    hit = False
    for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--pbf', default=None)
    ap.add_argument('--out', default=os.path.join(ROOT, 'public', 'map', 'transit.json'))
    ap.add_argument('--places', default=os.path.join(ROOT, 'public', 'map', 'places.json'))
    args = ap.parse_args()
    pbf = args.pbf or sorted(glob.glob(os.path.join(ROOT, 'data', 'osm', 'south-africa-*.osm.pbf')))[-1]
    index = json.load(open(os.path.join(ROOT, 'public', 'map', 'index.json')))
    have = set(json.load(open(os.path.join(ROOT, 'public', 'map', 'tiles.idx.json'))))
    pr = index['projection']
    fwd = Transformer.from_crs('EPSG:4326', f"+proj=tmerc +lat_0={pr['lat0']} +lon_0={pr['lon0']} +k={pr['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
                               always_xy=True)
    started = time.time()
    with tempfile.TemporaryDirectory(dir=os.environ.get('TMPDIR')) as tmp:
        features, osm_stamp = load(pbf, index['bounds'], tmp)

    def project(coords):
        xs, ys = fwd.transform([c[0] for c in coords], [c[1] for c in coords])
        return list(zip(xs, ys))

    tiles = {}
    stats = {'bus ways': 0, 'bus runs': 0, 'whole bus roads': 0, 'platforms': 0, 'stations': 0, 'rank areas': 0,
             'give way': 0, 'crossings': [0, 0, 0, 0], 'places': 0, 'hidden': 0}

    def bucket(tx, ty):
        key = f'{tx}_{ty}'
        if key not in have:
            return None
        return tiles.setdefault(key, {'b': [], 'p': [], 'g': [], 'c': []})

    def dm(v, t):
        return round((v - t * TILE) * 10)

    def point(x, y):
        tx, ty = math.floor(x / TILE), math.floor(y / TILE)
        return bucket(tx, ty), dm(x, tx), dm(y, ty)

    zoos, attractions, places = [], [], []
    for f in features:
        p, g = f['properties'], f['geometry']
        if not g:
            continue
        kind_ = g['type']
        if kind_ == 'Point':
            x, y = project([g['coordinates']])[0]
            if p.get('highway') == 'give_way':
                b, px, py = point(x, y)
                if b is not None:
                    d = {'forward': 1, 'backward': -1}.get(p.get('direction'), 0)
                    b['g'].append([px, py, d])
                    stats['give way'] += 1
                continue
            if p.get('highway') == 'crossing':
                b, px, py = point(x, y)
                if b is not None:
                    c = CROSS.get(p.get('crossing'), 3)
                    if c == 3 and (p.get('crossing:markings') not in (None, 'no') or p.get('crossing_ref') == 'zebra'):
                        c = 0
                    b['c'].append([c, px, py])
                    stats['crossings'][c] += 1
                continue
            if p.get('tourism') == 'attraction' and p.get('name') and (p.get('zoo') or p.get('attraction') == 'animal'):
                attractions.append((p['name'], x, y, True))
            elif p.get('tourism') == 'attraction' and p.get('name'):
                attractions.append((p['name'], x, y, False))
            continue
        lines, closed = rings(g)
        if not lines:
            continue
        pts = [project(l) for l in lines]
        if p.get('tourism') == 'zoo':
            zoos.extend(pts)
        # Named outlines for search.
        if p.get('name') and closed:
            for k, v, kind in PLACE_TAGS:
                if p.get(k) == v and (v not in NOTED or p.get('wikidata')):
                    best = max(pts, key=lambda r: area_centre(r[:-1])[2])
                    cx, cy, area = area_centre(best[:-1])
                    places.append((p['name'], kind, cx, cy, area))
                    break
        # Bus lanes on ordinary roads.
        if kind_ == 'LineString' and p.get('highway'):
            runs = bus_runs(p)
            if runs:
                stats['bus ways'] += 1
                line = simplify(pts[0])
                for d, mask, n in runs:
                    if d == 0:
                        stats['whole bus roads'] += 1
                    for (tx, ty), run in tiled(line):
                        b = bucket(tx, ty)
                        if b is None:
                            continue
                        b['b'].append([d, mask, n] + [v for q in run for v in (dm(q[0], tx), dm(q[1], ty))])
                        stats['bus runs'] += 1
        # Platforms, stations and rank areas.
        kind = None
        if p.get('railway') == 'platform' or (p.get('public_transport') == 'platform' and (p.get('train') in YES or p.get('railway'))):
            kind = 1
        elif p.get('public_transport') == 'platform' or p.get('highway') == 'platform':
            kind = 0
        elif p.get('public_transport') == 'station' or p.get('amenity') == 'bus_station':
            kind = 2
        elif p.get('amenity') == 'taxi':
            kind = 3
        if kind is not None:
            stats[['platforms', 'platforms', 'stations', 'rank areas'][kind]] += 1
            for ring in pts:
                ring = simplify(ring, 0.3)
                cx, cy, _ = area_centre(ring)
                tx, ty = math.floor(cx / TILE), math.floor(cy / TILE)
                b = bucket(tx, ty)
                if b is not None and len(ring) >= 2:
                    # A platform keeps its tile by its middle; its points may run a little past the edge.
                    b['p'].append([kind, 1 if closed else 0] + [v for q in ring for v in (dm(q[0], tx), dm(q[1], ty))])

    # Search: an outline already named in the pack's points is not added twice; small outlines (a clinic's
    # police post, a shopping centre's corner) only when nothing of that name is near.
    pois = index['pois']
    names = {}
    for q in pois:
        names.setdefault(q[0], []).append((q[2], q[3]))
    add, seen = [], set()
    for name, kind, cx, cy, area in sorted(places, key=lambda q: -q[4]):
        if (name, kind) in seen:
            continue
        if any(math.hypot(cx - x, cy - y) < 800 for x, y in names.get(name, ())):
            continue
        b = math.floor(cx / TILE), math.floor(cy / TILE)
        if f'{b[0]}_{b[1]}' not in have:
            continue
        seen.add((name, kind))
        add.append([name, kind, round(cx), round(cy)])
    hide = []
    for name, x, y, animal in attractions:
        if animal or any(inside(z[:-1], x, y) for z in zoos):
            hide.append([name, round(x), round(y)])
    stats['places'], stats['hidden'] = len(add), len(hide)

    about = 'OpenStreetMap contributors, ODbL 1.0, read from ' + os.path.basename(pbf) + ' by tools/osm_transit.py'
    transit = {'about': about, 'version': VERSION, 'stamp': index['stamp'], 'osm': osm_stamp,
               'kinds': {'p': ['bus platform', 'rail platform', 'station', 'taxi rank'],
                         'c': ['marked', 'robot', 'unmarked', 'not said']},
               'stats': stats, 'tiles': dict(sorted(tiles.items()))}
    with open(args.out + '.part', 'w') as f:
        json.dump(transit, f, separators=(',', ':'))
    os.replace(args.out + '.part', args.out)
    with open(args.places + '.part', 'w') as f:
        json.dump({'about': about, 'version': VERSION, 'stamp': index['stamp'], 'osm': osm_stamp, 'add': add, 'hide': hide},
                  f, separators=(',', ':'), ensure_ascii=False)
    os.replace(args.places + '.part', args.places)
    print(json.dumps(stats), f'{time.time() - started:.0f} s', file=sys.stderr)


if __name__ == '__main__':
    main()
