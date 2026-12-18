#!/usr/bin/env python3
"""Bottle stores, taverns, pubs, clubs, cannabis shops, markets, corner shops and police stations from OpenStreetMap.

Writes public/map/shops.json, which public/streetTrade.js (signs, stalls, people outside) and
public/hotspots.js (carjacking hotspots around real police stations) read.

    python3 tools/osm_shops.py [--pbf data/osm/south-africa-*.osm.pbf] [--out public/map/shops.json]

Needs osmium (the command-line tool) and pyproj. Reads only the local extract; nothing is fetched.
Runs in under a minute.

What is kept, by kind:
  liquor    shop=alcohol, shop=beverages, shop=wine: bottle stores
  tavern    amenity=bar
  pub       amenity=pub, amenity=biergarten
  club      amenity=nightclub
  cannabis  shop=cannabis
  market    amenity=marketplace
  spaza     shop=convenience or shop=kiosk with no brand tag and more than 60 m from a fuel station:
            independent corner shops, not chain stores or forecourt shops
  police    amenity=police, with the station's name (kept: it is a public institution, and
            public/hotspots.js matches it to the police's published statistics)

Business names, brands and operators are dropped: the game signs every place by its kind only
("BOTTLE STORE", "TAVERN"), so no real business is tied to anything that happens in the game.

OpenStreetMap is thin here, and the game says so: Gauteng has thousands of taverns and shebeens and
hundreds of cannabis clubs, and only a few hundred bars and eleven cannabis shops are mapped.
"""
import argparse, collections, glob, hashlib, json, math, os, re, subprocess, tempfile, time

from pyproj import Transformer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TILE = 500
KINDS = ['liquor', 'tavern', 'pub', 'club', 'cannabis', 'market', 'spaza']
FUEL_CLEAR = 60.0  # metres: a corner shop closer than this to a fuel station is taken as its forecourt shop


def kind_of(p):
    shop, amenity = p.get('shop'), p.get('amenity')
    if shop in ('alcohol', 'beverages', 'wine'):
        return 'liquor'
    if amenity == 'bar':
        return 'tavern'
    if amenity in ('pub', 'biergarten'):
        return 'pub'
    if amenity == 'nightclub':
        return 'club'
    if shop == 'cannabis':
        return 'cannabis'
    if amenity == 'marketplace':
        return 'market'
    if shop in ('convenience', 'kiosk'):
        return 'spaza'
    if amenity == 'police':
        return 'police'
    if amenity == 'fuel':
        return 'fuel'
    return None


def middle(g):
    """A point for a feature: the node, or the mean of an outline's ring."""
    if g['type'] == 'Point':
        return g['coordinates']
    ring = g['coordinates'][0] if g['type'] == 'Polygon' else g['coordinates'][0][0] if g['type'] == 'MultiPolygon' else g['coordinates']
    if g['type'] == 'LineString':
        ring = g['coordinates']
    xs = [c[0] for c in ring[:-1] or ring]
    ys = [c[1] for c in ring[:-1] or ring]
    return [sum(xs) / len(xs), sum(ys) / len(ys)]


# "SAPS Edenvale", "Ivory Park Police Station", "Moroka SAPS" -> "Edenvale", "Ivory Park", "Moroka"
def station_name(name):
    n = re.sub(r'\b(SAPS|S\.A\.P\.S\.?|South African Police Service|Police Station|Police Department|Police|Station|Satellite|Contact Point)\b', ' ', name, flags=re.I)
    return re.sub(r'\s+', ' ', n).strip(' -,()')


def load(pbf, bounds):
    with tempfile.TemporaryDirectory() as tmp:
        sel, clip, out = (os.path.join(tmp, n) for n in ('s.osm.pbf', 'clip.osm.pbf', 's.geojsonseq'))
        subprocess.run(['osmium', 'tags-filter', pbf, 'nwr/shop=alcohol,beverages,wine,cannabis,convenience,kiosk',
                        'nwr/amenity=bar,pub,biergarten,nightclub,marketplace,police,fuel', '-o', sel, '--overwrite', '--no-progress'], check=True)
        subprocess.run(['osmium', 'extract', '-b', ','.join(map(str, bounds)), sel, '-o', clip, '--overwrite', '--no-progress',
                        '-s', 'complete_ways'], check=True)
        subprocess.run(['osmium', 'export', clip, '-f', 'geojsonseq', '-o', out, '--overwrite', '--no-progress', '--add-unique-id=type_id'],
                       check=True)
        stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                               capture_output=True, text=True).stdout.strip()
        with open(out) as f:
            return [json.loads(line.lstrip('\x1e')) for line in f], stamp


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--pbf', default=None)
    ap.add_argument('--out', default=os.path.join(ROOT, 'public', 'map', 'shops.json'))
    args = ap.parse_args()
    pbf = args.pbf or sorted(glob.glob(os.path.join(ROOT, 'data', 'osm', 'south-africa-*.osm.pbf')))[-1]
    index = json.load(open(os.path.join(ROOT, 'public', 'map', 'index.json')))
    have = set(json.load(open(os.path.join(ROOT, 'public', 'map', 'tiles.idx.json'))))
    pr = index['projection']
    fwd = Transformer.from_crs('EPSG:4326', f"+proj=tmerc +lat_0={pr['lat0']} +lon_0={pr['lon0']} +k={pr['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
                               always_xy=True)
    started = time.time()
    features, stamp = load(pbf, index['bounds'])
    found, fuel, police = [], [], []
    seen = set()
    for f in features:
        p = f['properties']
        k = kind_of(p)
        if not k:
            continue
        lon, lat = middle(f['geometry'])
        x, y = fwd.transform(lon, lat)
        if f'{math.floor(x / TILE)}_{math.floor(y / TILE)}' not in have:
            continue  # outside the province the pack covers
        key = (k, round(x), round(y))
        if key in seen:
            continue  # a node and an outline for the same place
        seen.add(key)
        if k == 'fuel':
            fuel.append((x, y))
        elif k == 'police':
            name = station_name(p.get('name', ''))
            if name:
                police.append([name, round(x, 1), round(-y, 1)])
        else:
            found.append((k, x, y, p))
    # Corner shops: independent ones only.
    grid = collections.defaultdict(list)
    for x, y in fuel:
        grid[(math.floor(x / 100), math.floor(y / 100))].append((x, y))
    def near_fuel(x, y):
        gx, gy = math.floor(x / 100), math.floor(y / 100)
        return any(math.hypot(x - a, y - b) < FUEL_CLEAR for i in (-1, 0, 1) for j in (-1, 0, 1) for a, b in grid[(gx + i, gy + j)])
    places, stats, dropped = [], collections.Counter(), collections.Counter()
    for k, x, y, p in found:
        if k == 'spaza' and (p.get('brand') or p.get('brand:wikidata') or near_fuel(x, y)):
            dropped['spaza_chain_or_forecourt'] += 1
            continue
        places.append([KINDS.index(k), round(x, 1), round(-y, 1)])
        stats[k] += 1
    places.sort()
    police.sort()
    doc = {
        'note': 'Places from OpenStreetMap, signed by kind only: names, brands and operators are dropped. Police stations keep their '
                'name, to be matched to the police\'s published crime statistics (public/hotspots.js). Coordinates are game metres '
                '(x east, z south).',
        'source': 'OpenStreetMap contributors, ODbL 1.0',
        'osm': stamp,
        'kinds': KINDS,
        'stats': {**{k: stats[k] for k in KINDS}, 'police': len(police), **dropped},
        'places': places,
        'police': police,
    }
    doc['stamp'] = hashlib.sha1(json.dumps([places, police], separators=(',', ':')).encode()).hexdigest()[:12]
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    tmp = args.out + '.part'
    with open(tmp, 'w') as f:
        json.dump(doc, f, separators=(',', ':'))
    os.replace(tmp, args.out)
    print(f'{args.out}: {os.path.getsize(args.out) / 1e3:.0f} kB, {len(places)} places, {len(police)} police stations, '
          f'{dict(doc["stats"])}, {time.time() - started:.0f} s')


if __name__ == '__main__':
    main()
