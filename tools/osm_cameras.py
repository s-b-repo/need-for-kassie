#!/usr/bin/env python3
"""Fixed speed cameras from OpenStreetMap (highway=speed_camera) for public/cameras.js.

Writes public/map/cameras.json: each camera's game position, the direction of travel it measures when
OpenStreetMap gives one, and its posted limit when tagged (`maxspeed`). public/cameras.js snaps each to the
nearest road at run time and takes the road's own limit where the camera has none.

OpenStreetMap's `direction` on these cameras is where the lens points, towards the cars coming at it: the two
tagged in Gauteng (Beyers Naude Drive) are named "facing South East" / "facing North West", and each stands
beside the carriageway whose traffic comes towards that way. The travel measured is that plus 180 degrees.

    python3 tools/osm_cameras.py [--pbf data/osm/south-africa-*.osm.pbf] [--out public/map/cameras.json]

Needs osmium (the command-line tool) and pyproj. Reads only the local extract; nothing is fetched. Rerun
after a pack rebuild. Operators and names are dropped.
"""
import argparse, glob, json, math, os, re, subprocess, tempfile

from pyproj import Transformer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TILE = 500  # the map pack tile size (public/roam.js TILE)


def load(pbf, bounds):
    with tempfile.TemporaryDirectory() as tmp:
        sel, clip, out = (os.path.join(tmp, n) for n in ('s.osm.pbf', 'clip.osm.pbf', 's.geojsonseq'))
        subprocess.run(['osmium', 'tags-filter', pbf, 'n/highway=speed_camera', '-o', sel, '--overwrite', '--no-progress'], check=True)
        subprocess.run(['osmium', 'extract', '-b', ','.join(map(str, bounds)), sel, '-o', clip, '--overwrite', '--no-progress'], check=True)
        subprocess.run(['osmium', 'export', clip, '-f', 'geojsonseq', '-o', out, '--overwrite', '--no-progress', '--add-unique-id=type_id'], check=True)
        stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                               capture_output=True, text=True).stdout.strip()
        with open(out) as f:
            return [json.loads(line.lstrip('\x1e')) for line in f if line.strip()], stamp


def number(text):
    m = re.match(r'\s*(\d+(?:\.\d+)?)', str(text or ''))
    return float(m.group(1)) if m else None


COMPASS = {'N': 0, 'NE': 45, 'E': 90, 'SE': 135, 'S': 180, 'SW': 225, 'W': 270, 'NW': 315}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--pbf', default=None)
    ap.add_argument('--out', default=os.path.join(ROOT, 'public', 'map', 'cameras.json'))
    args = ap.parse_args()
    pbf = args.pbf or sorted(glob.glob(os.path.join(ROOT, 'data', 'osm', 'south-africa-*.osm.pbf')))[-1]
    index = json.load(open(os.path.join(ROOT, 'public', 'map', 'index.json')))
    have = set(json.load(open(os.path.join(ROOT, 'public', 'map', 'tiles.idx.json'))))
    pr = index['projection']
    fwd = Transformer.from_crs('EPSG:4326', f"+proj=tmerc +lat_0={pr['lat0']} +lon_0={pr['lon0']} +k={pr['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
                               always_xy=True)
    features, stamp = load(pbf, index['bounds'])
    rows = []
    for f in features:
        lon, lat = f['geometry']['coordinates']
        x, y = fwd.transform(lon, lat)
        if f'{math.floor(x / TILE)}_{math.floor(y / TILE)}' not in have:
            continue
        p = f['properties']
        d = p.get('direction')
        facing = COMPASS.get(str(d).upper()) if d is not None and str(d).upper() in COMPASS else number(d)
        limit = number(p.get('maxspeed'))
        # Game metres: x east, z south.
        travel = None if facing is None else round(facing + 180) % 360
        rows.append([round(x, 1), round(-y, 1), travel, None if limit is None else round(limit)])
    rows.sort()
    out = {
        'note': 'Fixed speed cameras (highway=speed_camera) from OpenStreetMap. Rows are [x, z, direction of travel measured in degrees (0 north) or null for both ways, limit km/h or null] in game metres (x east, z south). OSM direction (the lens) + 180.',
        'source': 'OpenStreetMap contributors, ODbL 1.0',
        'osm': stamp,
        'cameras': rows,
    }
    with open(args.out, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
        f.write('\n')
    print(f'{len(rows)} cameras -> {os.path.relpath(args.out, ROOT)}')


if __name__ == '__main__':
    main()
