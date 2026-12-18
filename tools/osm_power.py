#!/usr/bin/env python3
"""Mapped power lines, pylons and substations from OpenStreetMap, cut to the map's 500 m tiles.

Writes public/map/power.json, which public/power.js reads (through public/barriers.js). Gauteng's
landscape is crossed by Eskom and municipal lines at 88, 132, 275 and 400 kV; none of it was in the
game. This keeps:
  - every pylon and pole (power=tower, pole, portal) that stands on a mapped line, with the model it
    is drawn as and the direction of its line;
  - every span between two of them, with both ends, so the conductors can be strung;
  - substation outlines, filled with transformers and fenced where no fence is mapped.

    python3 tools/osm_power.py [--pbf data/osm/south-africa-*.osm.pbf] [--out public/map/power.json]

Needs osmium (the command-line tool) and pyproj. Reads only the local extract; nothing is fetched.

Models (heights in public/power.js and tools/power_assets.py). OpenStreetMap gives a design for about
one pylon in four and no heights, so the model follows the design where it is tagged, else the line's
voltage. One Eskom 400 kV line specification (Mercury-Perseus) gives towers 25 to 50 m tall about
420 m apart with conductors 18 to 33 m up; the game draws the 400 and 275 kV towers 36 m tall.
  delta       self-supporting lattice, 275 and 400 kV (and design=delta at those voltages)
  guyedv      guyed V (design=guyed_v-frame), Eskom's 400 kV line tower on open ground
  lattice     self-supporting double-circuit lattice, 88 and 132 kV
  monopole    steel pole (design=monopolar or triangle, structure=tubular), 88 and 132 kV
  hframe      two-pole H-frame (design=h-frame or guyed_h-frame)
  pole        distribution pole, 44 kV and below, and power=pole on any line under 66 kV
  portal      substation gantry (power=portal), and where a line ends with no pylon mapped
"""
import argparse, collections, glob, hashlib, json, math, os, subprocess, sys, tempfile, time

from pyproj import Transformer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TILE = 500.0

MODELS = ['delta', 'guyedv', 'lattice', 'monopole', 'hframe', 'pole', 'portal']
M = {k: i for i, k in enumerate(MODELS)}
# Row kinds: 0 pylon [0, x dm, y dm, model, angle deg*10]; 1 span [1, [x0, y0, x1, y1] dm, m0, a0, m1, a1, phases];
# 2 substation [2, [x, y, ...] dm outline, kV].
KINDS = ['pylon', 'span', 'substation', 'bare']
BARE_PIECE = 100  # metres: railway without overhead wires is filed in pieces this long at most
# Typical span by model, metres (the medians in this extract: 330 m for 275/400 kV lattice, 166 m for
# 88/132 kV lattice, 79 m for poles), and the longest span kept before pylons are put in between:
# a line mapped with a few far-apart nodes has pylons the map leaves out.
SPACING = {'delta': 420, 'guyedv': 420, 'lattice': 300, 'monopole': 250, 'hframe': 250, 'pole': 100, 'portal': 300}
LONGEST = {'delta': 750, 'guyedv': 750, 'lattice': 600, 'monopole': 500, 'hframe': 500, 'pole': 250, 'portal': 600}


def volts(text):
    best = 0
    for part in (text or '').replace(',', ';').split(';'):
        try:
            best = max(best, int(float(part.strip())))
        except ValueError:
            pass
    return best


def model_for(tags, kv):
    p = tags.get('power')
    if p == 'portal':
        return 'portal'
    design, structure = tags.get('design', ''), tags.get('structure', '')
    if p == 'pole':
        return 'monopole' if kv >= 66000 else 'hframe' if 'h-frame' in design else 'pole'
    if design == 'guyed_v-frame':
        return 'guyedv'
    if 'h-frame' in design:
        return 'hframe'
    if design in ('monopolar', 'triangle') or structure == 'tubular':
        return 'monopole'
    if kv >= 220000:
        return 'delta'
    if kv >= 66000 or kv == 0:
        return 'lattice'
    return 'pole'


def load(pbf, bounds):
    with tempfile.TemporaryDirectory() as tmp:
        sel, clip, out = (os.path.join(tmp, n) for n in ('p.osm.pbf', 'clip.osm.pbf', 'p.geojsonseq'))
        env = dict(os.environ, OSMIUM_POOL_THREADS='2')
        subprocess.run(['osmium', 'tags-filter', pbf, 'nw/power=tower,pole,portal,line,minor_line', 'nwr/power=substation',
                        'w/railway=rail,light_rail', '-o', sel, '--overwrite', '--no-progress'], check=True, env=env)
        subprocess.run(['osmium', 'extract', '-b', ','.join(map(str, bounds)), sel, '-o', clip, '--overwrite', '--no-progress',
                        '-s', 'complete_ways'], check=True, env=env)
        subprocess.run(['osmium', 'export', clip, '-f', 'geojsonseq', '-o', out, '--overwrite', '--no-progress',
                        '--add-unique-id=type_id'], check=True, env=env)
        stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                               capture_output=True, text=True).stdout.strip()
        with open(out) as f:
            return [json.loads(line.lstrip('\x1e')) for line in f], stamp


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--pbf', default=None)
    ap.add_argument('--out', default=os.path.join(ROOT, 'public', 'map', 'power.json'))
    args = ap.parse_args()
    pbf = args.pbf or sorted(glob.glob(os.path.join(ROOT, 'data', 'osm', 'south-africa-*.osm.pbf')))[-1]
    index = json.load(open(os.path.join(ROOT, 'public', 'map', 'index.json')))
    have = set(json.load(open(os.path.join(ROOT, 'public', 'map', 'tiles.idx.json'))))
    pr = index['projection']
    fwd = Transformer.from_crs('EPSG:4326', f"+proj=tmerc +lat_0={pr['lat0']} +lon_0={pr['lon0']} +k={pr['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
                               always_xy=True)
    started = time.time()
    features, stamp = load(pbf, index['bounds'])

    def key(c):
        return (round(c[0], 7), round(c[1], 7))

    supports, lines, subs, bare = {}, [], [], []
    for f in features:
        p, g = f['properties'], f['geometry']
        pw = p.get('power')
        if pw in ('tower', 'pole', 'portal') and g['type'] == 'Point':
            supports[key(g['coordinates'])] = p
        elif pw in ('line', 'minor_line') and g['type'] == 'LineString':
            # Busbars and bays are the wiring inside a substation yard, drawn by its gantries.
            if p.get('line') in ('busbar', 'bay'):
                continue
            lines.append((volts(p.get('voltage')), p, [key(c) for c in g['coordinates']]))
        elif p.get('railway') in ('rail', 'light_rail') and g['type'] == 'LineString':
            # Railway mapped without overhead wires (electrified=no, or a third rail). Everything
            # else the map pack draws is taken as wired: 86 % of the main-line length is tagged
            # contact_line and 5 % untagged.
            # Yards, sidings and spurs are left out of the map pack, so of these too.
            if p.get('electrified') in ('no', 'rail', '4th_rail') and p.get('service') not in ('yard', 'siding', 'spur'):
                bare.append(g['coordinates'])
        elif pw == 'substation' and g['type'] in ('Polygon', 'MultiPolygon'):
            ring = g['coordinates'][0] if g['type'] == 'Polygon' else g['coordinates'][0][0]
            subs.append((volts(p.get('voltage')), ring))
    # The highest voltage first, so a pylon shared by two lines takes the bigger line's model.
    lines.sort(key=lambda l: -l[0])

    allc = list({c for _, _, cs in lines for c in cs} | set(supports))
    xs, ys = fwd.transform([c[0] for c in allc], [c[1] for c in allc])
    proj = {c: (x, y) for c, x, y in zip(allc, xs, ys)}

    out = collections.defaultdict(list)
    stats = collections.Counter()
    km = collections.Counter()

    def tile_of(x, y):
        return math.floor(x / TILE), math.floor(y / TILE)

    def dm(v, o):
        return round((v - o * TILE) * 10)

    placed = {}  # coordinate -> (model, angle)
    for li, (kv, tags, cs0) in enumerate(lines):
        if len(cs0) < 2:
            continue
        # Long gaps between mapped nodes get pylons at the typical spacing, on the straight between.
        usual = model_for({'power': 'tower' if tags.get('power') == 'line' else 'pole'}, kv)
        cs, pts = [cs0[0]], [proj[cs0[0]]]
        for i in range(1, len(cs0)):
            (x0, y0), (x1, y1) = proj[cs0[i - 1]], proj[cs0[i]]
            L = math.hypot(x1 - x0, y1 - y0)
            if L > LONGEST[usual]:
                k = math.ceil(L / SPACING[usual])
                for j in range(1, k):
                    cs.append(('estimated', li, i, j))
                    pts.append((x0 + (x1 - x0) * j / k, y0 + (y1 - y0) * j / k))
            cs.append(cs0[i])
            pts.append(proj[cs0[i]])
        n = len(pts)
        # The model and direction of every support along the line. A vertex with no pylon mapped is
        # a portal where the line enters a yard, at either end; mid-line it takes the line's default.
        ends = []
        for i, c in enumerate(cs):
            a = pts[max(0, i - 1)]
            b = pts[min(n - 1, i + 1)]
            ang = math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])) % 360
            if c in placed:
                ends.append(placed[c])
                continue
            s = supports.get(c)
            if s:
                mod = model_for(s, kv)
            elif c[0] == 'estimated':
                mod = usual
                stats['estimated'] += 1
            elif i in (0, n - 1):
                mod = 'portal'
            else:
                mod = usual
            placed[c] = (mod, ang, bool(s) or i in (0, n - 1))
            ends.append(placed[c])
            x, y = pts[i]
            tx, ty = tile_of(x, y)
            k = f'{tx}_{ty}'
            if k in have:
                out[k].append([0, dm(x, tx), dm(y, ty), M[mod], round(ang * 10) % 3600])
                stats['pylon:' + mod] += 1
        phases = 0
        try:
            phases = int(str(tags.get('cables', '0')).split(';')[0])
        except ValueError:
            pass
        for i in range(n - 1):
            (x0, y0), (x1, y1) = pts[i], pts[i + 1]
            L = math.hypot(x1 - x0, y1 - y0)
            if L < 2:
                continue
            tx, ty = tile_of((x0 + x1) / 2, (y0 + y1) / 2)
            k = f'{tx}_{ty}'
            km[tags.get('power')] += L / 1000
            if k not in have:
                continue
            m0, a0, _ = ends[i]
            m1, a1, _ = ends[i + 1]
            # The direction of travel along the span is the line's; both ends are turned to it.
            out[k].append([1, [dm(x0, tx), dm(y0, ty), dm(x1, tx), dm(y1, ty)], M[m0], round(a0 * 10) % 3600, M[m1],
                           round(a1 * 10) % 3600, phases])
            stats['span'] += 1

    # Portals not on any kept line (inside yards): drawn standing, facing north.
    for c, s in supports.items():
        if c in placed or s.get('power') != 'portal':
            continue
        x, y = fwd.transform(*c)
        tx, ty = tile_of(x, y)
        k = f'{tx}_{ty}'
        if k in have:
            out[k].append([0, dm(x, tx), dm(y, ty), M['portal'], 0])
            stats['pylon:portal'] += 1

    for kv, ring in subs:
        xs, ys = fwd.transform([c[0] for c in ring], [c[1] for c in ring])
        cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
        tx, ty = tile_of(cx, cy)
        k = f'{tx}_{ty}'
        if k not in have:
            continue
        flat = []
        for x, y in zip(xs, ys):
            flat += [dm(x, tx), dm(y, ty)]
        out[k].append([2, flat, round(kv / 1000)])
        stats['substation'] += 1

    for coords in bare:
        xs, ys = fwd.transform([c[0] for c in coords], [c[1] for c in coords])
        for x0, y0, x1, y1 in zip(xs, ys, xs[1:], ys[1:]):
            L = math.hypot(x1 - x0, y1 - y0)
            km['bare'] += L / 1000
            k = max(1, math.ceil(L / BARE_PIECE))
            for j in range(k):
                a, b = j / k, (j + 1) / k
                ax, ay, bx, by = x0 + (x1 - x0) * a, y0 + (y1 - y0) * a, x0 + (x1 - x0) * b, y0 + (y1 - y0) * b
                for tx, ty in {tile_of(ax, ay), tile_of(bx, by)}:
                    tk = f'{tx}_{ty}'
                    if tk in have:
                        out[tk].append([3, [dm(ax, tx), dm(ay, ty), dm(bx, tx), dm(by, ty)]])
                        stats['bare'] += 1

    doc = {
        'about': 'Mapped power lines from OpenStreetMap, cut to 500 m tiles. Rows: [0, x dm, y dm, model, angle] a pylon; '
                 '[1, [x0, y0, x1, y1] dm, model0, angle0, model1, angle1, phases or 0] a span, filed in the tile of its middle; '
                 '[2, [x, y, ...] dm, kV] a substation outline; [3, [x0, y0, x1, y1] dm] a piece of railway mapped without '
                 'overhead wires (filed in the tiles of both ends). Coordinates are dm from the tile corner, y north (spans may reach '
                 'outside their tile); game z = -(tile y * 500 + y / 10). Angles are the line\'s bearing, degrees * 10.',
        'sources': {
            'data': 'OpenStreetMap contributors, ODbL 1.0 (extract ' + (stamp or 'unknown') + ')',
            'heights': ['Eskom, "Technical specs. for Mercury-Perseus" (400 kV): towers 25 to 50 m tall, about 420 m apart, '
                        'conductors 18 to 33 m above the ground. Other heights are typical figures, not measurements.'],
            'railway': 'The game hangs contact wires over every railway the map pack draws except the bare pieces: OpenStreetMap '
                       'tags 86 % of the main-line length in the bounds electrified=contact_line, 9 % no and 5 % nothing. Mast '
                       'spacing and wire heights are typical figures, not measurements.',
            'note': 'OpenStreetMap tags a design for about a quarter of the pylons and a height for none: the model follows the '
                    'design where tagged, else the line voltage. Where a line is mapped with nodes further apart than any real span '
                    '(stats.estimated), pylons are put in between at the typical spacing.',
        },
        'stamp': hashlib.sha1(json.dumps(sorted(out.items()), separators=(',', ':')).encode()).hexdigest()[:12],
        'kinds': KINDS,
        'models': MODELS,
        'stats': {**dict(sorted(stats.items())), 'km': {k: round(v, 1) for k, v in km.items()}},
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
        print(f'  {k:16s} {v}')


if __name__ == '__main__':
    sys.exit(main())
