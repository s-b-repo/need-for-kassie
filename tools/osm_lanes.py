#!/usr/bin/env python3
"""Turn lanes from OpenStreetMap (turn:lanes=*) for public/lanearrows.js: the arrows painted before junctions.

Writes public/map/lanes.json, cut to the map pack's 500 m tiles: for each way that tags its lanes' turns, the
point where traffic reaches the way's end (the junction, as a rule), the heading it arrives on, and each lane's
arrows, left to right as the driver sees them. lanearrows.js finds the street piece that ends there and paints
the arrows in its lanes (roam.js laneOffset), so they line up with the traffic and the bus lanes.

    python3 tools/osm_lanes.py [--pbf data/osm/south-africa-*.osm.pbf] [--out public/map/lanes.json]

Needs osmium (the command-line tool) and pyproj. Reads only the local extract; nothing is fetched. Rerun after a
pack rebuild.

Rows per tile: [x dm, y dm, heading deg, lanes, length m], x and y from the tile's south-west corner (y north; game z =
-(tile y * 500 + y / 10)), heading the true bearing of travel at the end, lanes a string such as 'l|t|tr': per
lane, l left, t through, r right, '' no arrow (merges, U-turns and 'none' are left unpainted; slight and sharp
turns count as left or right), length the way's length in metres (how far back the turn lanes reach).
"""
import argparse, glob, hashlib, json, math, os, subprocess, sys, tempfile, time

from pyproj import Transformer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILE = 500
ONEWAY_KINDS = {'motorway', 'motorway_link', 'trunk_link', 'primary_link'}  # roads oneway by default in osm_tiles.py
WORD = {'left': 'l', 'slight_left': 'l', 'sharp_left': 'l', 'through': 't', 'right': 'r', 'slight_right': 'r', 'sharp_right': 'r'}


def load(pbf, bounds):
    with tempfile.TemporaryDirectory() as tmp:
        sel, clip, out = (os.path.join(tmp, n) for n in ('s.osm.pbf', 'clip.osm.pbf', 's.geojsonseq'))
        subprocess.run(['osmium', 'tags-filter', pbf, 'w/turn:lanes', 'w/turn:lanes:forward', 'w/turn:lanes:backward',
                        '-o', sel, '--overwrite', '--no-progress'], check=True)
        subprocess.run(['osmium', 'extract', '-b', ','.join(map(str, bounds)), sel, '-o', clip, '--overwrite', '--no-progress'], check=True)
        subprocess.run(['osmium', 'export', clip, '-f', 'geojsonseq', '-o', out, '--overwrite', '--no-progress', '--geometry-types=linestring'], check=True)
        stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                               capture_output=True, text=True).stdout.strip()
        with open(out) as f:
            return [json.loads(line.lstrip('\x1e')) for line in f if line.strip()], stamp


def code(value):
    """'left;through|through|right' -> 'lt|t|r'. None when no lane has an arrow."""
    lanes = []
    for lane in str(value).split('|'):
        marks = {WORD[w.strip()] for w in lane.split(';') if w.strip() in WORD}
        lanes.append(''.join(k for k in 'ltr' if k in marks))
    return '|'.join(lanes) if any(lanes) else None


def bearing(a, b):
    return math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])) % 360


def main():
    started = time.time()
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--root', default=ROOT, help='the game folder (for public/map/index.json and tiles.idx.json)')
    ap.add_argument('--pbf', default=None)
    ap.add_argument('--out', default=None)
    args = ap.parse_args()
    root = args.root
    pbf = args.pbf or sorted(glob.glob(os.path.join(root, 'data', 'osm', 'south-africa-*.osm.pbf')))[-1]
    out_path = args.out or os.path.join(root, 'public', 'map', 'lanes.json')
    index = json.load(open(os.path.join(root, 'public', 'map', 'index.json')))
    have = set(json.load(open(os.path.join(root, 'public', 'map', 'tiles.idx.json'))))
    pr = index['projection']
    fwd = Transformer.from_crs('EPSG:4326', f"+proj=tmerc +lat_0={pr['lat0']} +lon_0={pr['lon0']} +k={pr['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
                               always_xy=True)
    features, stamp = load(pbf, index['bounds'])
    out, stats = {}, {'ways': 0, 'approaches': 0, 'lanes': 0, 'outside': 0}

    def put(end, prev, lanes, length):
        x, y = end
        tile = (math.floor(x / TILE), math.floor(y / TILE))
        key = f'{tile[0]}_{tile[1]}'
        if key not in have:
            stats['outside'] += 1
            return
        out.setdefault(key, []).append([round((x - tile[0] * TILE) * 10), round((y - tile[1] * TILE) * 10), round(bearing(prev, end), 1) % 360, lanes, round(length)])
        stats['approaches'] += 1
        stats['lanes'] += lanes.count('|') + 1

    for f in features:
        p = f['properties']
        if 'highway' not in p:
            continue
        pts = [fwd.transform(lon, lat) for lon, lat in f['geometry']['coordinates']]
        if len(pts) < 2:
            continue
        stats['ways'] += 1
        length = sum(math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))
        oneway = p.get('oneway')
        if oneway == '-1':
            pts = pts[::-1]
        one = oneway in ('yes', '1', 'true', '-1') or (oneway is None and (p['highway'] in ONEWAY_KINDS or p.get('junction') in ('roundabout', 'circular')))
        if one:
            c = code(p.get('turn:lanes') or p.get('turn:lanes:forward') or '')
            if c:
                put(pts[-1], pts[-2], c, length)
        else:
            c = code(p.get('turn:lanes:forward') or '')
            if c:
                put(pts[-1], pts[-2], c, length)
            c = code(p.get('turn:lanes:backward') or '')
            if c:
                put(pts[0], pts[1], c, length)

    doc = {
        'about': 'Turn-lane arrows (turn:lanes=*) from OpenStreetMap, cut to 500 m tiles, for public/lanearrows.js. '
                 'Rows: [x dm, y dm, heading deg, lanes, length m]: where traffic reaches the end of a way that tags its turn lanes, in dm '
                 'from the tile corner with y north (game z = -(tile y * 500 + y / 10)), the true bearing it arrives on, and its lanes '
                 'left to right as the driver sees them (l left, t through, r right, empty none), and the length of the way in metres. See tools/osm_lanes.py.',
        'sources': {'data': 'OpenStreetMap contributors, ODbL 1.0 (extract ' + (stamp or 'unknown') + ')'},
        'stamp': hashlib.sha1(json.dumps(sorted(out.items()), separators=(',', ':')).encode()).hexdigest()[:12],
        'stats': stats,
        'tiles': dict(sorted(out.items())),
    }
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    tmp = out_path + '.part'
    with open(tmp, 'w') as fh:
        json.dump(doc, fh, separators=(',', ':'))
        fh.write('\n')
    os.replace(tmp, out_path)
    print(f'{out_path}: {os.path.getsize(out_path) / 1e6:.2f} MB, {len(out)} tiles, {time.time() - started:.0f} s')
    print('  ' + ', '.join(f'{k} {v}' for k, v in stats.items()))


if __name__ == '__main__':
    sys.exit(main())
