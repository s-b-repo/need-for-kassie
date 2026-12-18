#!/usr/bin/env python3
"""A freeway through the map area, from OpenStreetMap: its carriageways, interchanges, lanes per
direction, lane corrections backed by a published source, and race routes along it. Knows the N1
and the N14 (see ROADS).

Writes public/map/n1.json or n14.json, which the game reads for open-world races, overhead signs
and lane corrections. The two directions are named after where each carriageway heads: north and
south on the N1, west and east on the N14 (west is Pretoria toward Krugersdorp).

  sources      where every fact comes from
  exits        [{ ref, name, km, at: { <dir>: [lat, lon] }, signs: { <dir>: [{ ref: [], to: [] }] } }]
               signs are the OSM destination tags of the slip roads leaving that exit
  sections     [{ from, to, exit_from, exit_to, km, lanes: { <dir>: ... }, osm: [way ids] }]
               lanes are the length-weighted most common OSM lane count on each carriageway,
               with min and max beside it
  corrections  [{ way, lanes, was, source, note }]  OSM ways whose lane count a source contradicts
  routes       [{ id, name, direction, from, to, metres, par, gates: [[lat, lon], ...] }]
  gantries     [{ exit, side, before, at: [lat, lon], bearing, boards: [{ kind, exit, routes, to, distance }] }]
               overhead signs 1 km before each signed exit and at the exit; bearing is the
               compass direction of the traffic under it

Usage:
  tools/n1_research.py [--ref N1|N14] [--pbf data/osm/south-africa-*.osm.pbf] [--out public/map/n1.json]

Needs osmium (the command-line tool). Reads only the extract; nothing is fetched. Runs in a few
seconds on the motorways alone.
"""
import argparse
import glob
import heapq
import json
import math
import os
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = 6371000.0

# The published source that says how many lanes a stretch has. Only this is used to correct OSM.
GFIP = {
    'id': 'wbho-gfip-n1-20',
    'title': 'Gauteng Freeway Improvement (WBHO project page)',
    'url': 'https://www.wbho.co.za/portfolio/gauteng-freeway-improvement/',
    'says': 'N1 Section 20, from 14th Avenue Interchange (km 27,00) to Buccleuch Interchange (km 48,20): each '
            'carriageway four 3,5 m lanes, a 2,20 m outside shoulder, a 2,35 m inside shoulder and a 0,8 m median '
            'barrier; five 3,5 m lanes where auxiliary lanes are added at interchanges.',
}
# 14th Avenue crosses the Western Bypass here (OSM way named 14th Avenue, secondary).
FOURTEENTH = (-26.1517, 27.9300)

# Races: a direction and two exits on the N1, by OSM exit number (junction ref).
ROUTES = [
    ('western-bypass', 'Western Bypass', 'north', '90', '104A'),
    ('ben-schoeman', 'Ben Schoeman', 'north', '104', '124'),
    ('midrand-south', 'Midrand southbound', 'south', '121', '104'),
    ('pretoria-run', 'Into Pretoria', 'north', '128', '145'),
    ('jozi-pitori', 'Jozi to Pitori', 'north', '75', '145'),
]
# Business names that OSM carries on exits and slip roads. The game shows no real businesses on its
# signs, so these words are taken out of names and sign text.
BUSINESSES = ('Petroport', 'Ultra City')
GATE = 1200.0
# Overhead signs: one gantry this many metres before each signed exit, and one at the exit itself.
ADVANCE = 1000.0
# The through destination on each carriageway, by distance along the N1 (km, northbound scale):
# northbound it is Pretoria until the Proefplaas interchange, then Polokwane; southbound it is
# Johannesburg until Buccleuch, then Bloemfontein. Taken from the N1 destination tags on the slip
# roads at Buccleuch (104A: Pretoria, Polokwane; 104: Bloemfontein) and Proefplaas.
THROUGH = {'north': [(153.5, 'Pretoria'), (1e9, 'Polokwane')], 'south': [(113.9, 'Bloemfontein'), (1e9, 'Johannesburg')]}  # metres between gates
PAR_SPEED = 150 / 3.6  # the average a good run holds, metres a second

# The freeways this tool knows.
#   dirs     the two carriageways, named for where each heads; the first runs along axis
#   axis     that direction as (east, north) components
#   kinds    OSM highway values that count as the road itself (the N14 is a trunk road west of the
#            R28 at Krugersdorp)
#   through  the through destination table, or None to take it from the OSM destination tags of
#            the main carriageway leaving each exit (and show only the route number where none)
ROADS = {
    'N1': {'dirs': ('north', 'south'), 'axis': (0.0, 1.0), 'kinds': ('motorway',), 'routes': ROUTES, 'through': THROUGH,
           'sources': [GFIP], 'section20': True, 'out': 'public/map/n1.json',
           'about': 'The N1 through the Gauteng map area, made by tools/n1_research.py from OpenStreetMap. Lanes are per '
                    'direction. Corrections apply only where the source listed with them says otherwise.'},
    'N14': {'dirs': ('west', 'east'), 'axis': (-0.72, -0.69), 'kinds': ('motorway', 'trunk'),
            # Exit numbers on the N14: 335 Eeufees Road (Pretoria), 124 Brakfontein (shared with the
            # N1), 295 the R512 to Lanseria and Randburg, 289 the R114 where the motorway ends
            # north-east of Krugersdorp. West of the R28 the N14 is a single carriageway.
            'routes': [('brakfontein-lanseria', 'Brakfontein to Lanseria', 'west', '124', '295'),
                       ('lanseria-krugersdorp', 'Lanseria to Krugersdorp', 'west', '295', '289'),
                       ('pitori-krugersdorp', 'Pretoria to Krugersdorp', 'west', '335', '289')],
            'through': None, 'sources': [], 'section20': False, 'out': 'public/map/n14.json',
            # Westbound, the drive through Brakfontein passes the ramp node of exit 124B, whose sign
            # ("N14 North, Pretoria") is for traffic joining from the N1, not for the westbound N14.
            'skip': {('west', '124B')},
            'about': 'The N14 through the Gauteng map area, Pretoria to the western edge, made by tools/n1_research.py from '
                     'OpenStreetMap. Lanes are per direction. It is a motorway as far as the R114 and R28 near Krugersdorp '
                     'and a single carriageway west of there.'},
}


def dist(a, b):
    x = math.radians(b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2))
    y = math.radians(b[1] - a[1])
    return R * math.hypot(x, y)


def key(p):
    return (round(p[0], 7), round(p[1], 7))


def unbranded(text):
    for b in BUSINESSES:
        if b.lower() in text.lower():
            return ''
    return text


def lanes_of(tags):
    try:
        n = int(str(tags.get('lanes', '')).split(';')[0])
        return n if 1 <= n <= 10 else None
    except ValueError:
        return None


def load(pbf, bounds, kinds=('motorway',)):
    with tempfile.TemporaryDirectory() as tmp:
        roads = os.path.join(tmp, 'mw.osm.pbf')
        clip = os.path.join(tmp, 'clip.osm.pbf')
        out = os.path.join(tmp, 'mw.geojsonseq')
        wanted = ','.join(k + s for k in kinds for s in ('', '_link'))
        subprocess.run(['osmium', 'tags-filter', pbf, 'w/highway=' + wanted, 'n/highway=motorway_junction',
                        '-o', roads, '--overwrite', '--no-progress'], check=True)
        subprocess.run(['osmium', 'extract', '-b', ','.join(map(str, bounds)), roads, '-o', clip, '--overwrite', '--no-progress',
                        '-s', 'complete_ways'], check=True)
        subprocess.run(['osmium', 'export', clip, '-f', 'geojsonseq', '-o', out, '--overwrite', '--no-progress',
                        '--add-unique-id=type_id'], check=True)
        stamp = subprocess.run(['osmium', 'fileinfo', '-g', 'header.option.osmosis_replication_timestamp', pbf],
                               capture_output=True, text=True).stdout.strip()
        with open(out) as f:
            return [json.loads(line.lstrip('\x1e')) for line in f], stamp


def carriageway(ways, forward, axis=(0.0, 1.0)):
    """One carriageway of the road, end to end in one direction of travel: along axis (east, north)
    when forward, against it otherwise.

    Ways join at shared nodes anywhere along them, not only at their ends, so this searches the
    network of the road's ways (respecting one-way direction) for the shortest drive from one far
    end to the other. Returns (points, the way each segment belongs to)."""
    sign = 1 if forward else -1
    squeeze = math.cos(math.radians(26.0))  # degrees of longitude are this much shorter here

    def along(k):
        return (k[0] * squeeze * axis[0] + k[1] * axis[1]) * sign

    out = defaultdict(list)
    where = {}
    for w in ways:
        p = w['pts']
        # Where the road crosses a big interchange OSM sometimes carries it on a ramp tagged as a link or
        # under the other route's number (Buccleuch, Brakfontein). Those count, but cost more, so the
        # search uses them only to bridge a gap in the road itself.
        cost = 1.0 if w['n1'] else 4.0
        for a, b in zip(p, p[1:]):
            where[key(a)], where[key(b)] = a, b
            out[key(a)].append((key(b), dist(a, b) * cost, w))
            if w['twoway']:
                out[key(b)].append((key(a), dist(a, b) * cost, w))
    heading = [w for w in ways if w['n1'] and (along(w['pts'][-1]) - along(w['pts'][0]) > 0 or w['twoway'])]
    starts = sorted({key(w['pts'][i]) for w in heading for i in ((0, -1) if w['twoway'] else (0,))}, key=along)[:8]
    ends = {key(w['pts'][-1]) for w in heading}
    best = None
    for start in starts:
        far, prev, todo = {start: 0.0}, {}, [(0.0, start)]
        while todo:
            d, k = heapq.heappop(todo)
            if d > far[k]:
                continue
            for k2, l, w in out[k]:
                if d + l < far.get(k2, float('inf')):
                    far[k2], prev[k2] = d + l, (k, w)
                    heapq.heappush(todo, (d + l, k2))
        goal = max((k for k in far if any(w['n1'] for _, _, w in out[k]) or k in ends), key=along)
        reach = along(goal) - along(start)
        if best is None or reach > best[0]:
            best = (reach, start, goal, prev)
    _, start, goal, prev = best
    keys, segs = [goal], []
    while keys[-1] != start:
        k, w = prev[keys[-1]]
        keys.append(k)
        segs.append(w)
    return [where[k] for k in reversed(keys)], segs[::-1]


def walk(path):
    """Running distance along a carriageway, and the span (way, start, end, first and last point) of each way on it."""
    pts, segs = path
    at, spans, s = [0.0], [], 0.0
    for i, w in enumerate(segs):
        s += dist(pts[i], pts[i + 1])
        at.append(s)
        if spans and spans[-1][0] is w:
            spans[-1][2], spans[-1][4] = s, pts[i + 1]
        else:
            spans.append([w, at[i], s, pts[i], pts[i + 1]])
    return pts, at, spans


def point_at(pts, at, s):
    for i in range(1, len(pts)):
        if at[i] >= s:
            t = (s - at[i - 1]) / max(1e-9, at[i] - at[i - 1])
            return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]
    return list(pts[-1])


def nearest_s(pts, at, p):
    """Distance along a carriageway of its point nearest p, and how far p is from it in metres."""
    a = np.asarray(pts)
    d = ((a[:, 0] - p[0]) * math.cos(math.radians(p[1]))) ** 2 + (a[:, 1] - p[1]) ** 2
    i = int(np.argmin(d))
    return at[i], math.sqrt(d[i]) * 111195


def lane_mix(spans, s0, s1):
    mix = Counter()
    ids = []
    for w, a, b, *_ in spans:
        lo, hi = max(a, s0), min(b, s1)
        if hi > lo:
            mix[w['lanes'] or 0] += hi - lo
            ids.append(w['id'])
    known = {k: v for k, v in mix.items() if k}
    if not known:
        return None, ids
    common = max(known, key=known.get)
    return {'lanes': common, 'min': min(known), 'max': max(known),
            'km_by_lanes': {str(k): round(v / 1000, 2) for k, v in sorted(known.items())}}, ids


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--ref', default='N1', choices=sorted(ROADS))
    ap.add_argument('--pbf', default=(sorted(glob.glob(os.path.join(ROOT, 'data/osm/south-africa-*.osm.pbf'))) or [None])[-1])
    ap.add_argument('--out', default=None)
    args = ap.parse_args()
    road = ROADS[args.ref]
    fore, back = road['dirs']
    args.out = args.out or os.path.join(ROOT, road['out'])
    if not args.pbf:
        sys.exit('no South Africa extract in data/osm; pass --pbf')
    index = json.load(open(os.path.join(ROOT, 'public/map/index.json')))
    bounds = index['bounds']
    features, stamp = load(args.pbf, bounds, road['kinds'])

    links = tuple(k + '_link' for k in road['kinds'])
    ways, junctions = [], []
    for f in features:
        t, g = f['properties'], f['geometry']
        hw = t.get('highway')
        if g['type'] == 'Point' and hw == 'motorway_junction':
            junctions.append({'pt': g['coordinates'], 'ref': t.get('ref', ''), 'name': unbranded(t.get('name', ''))})
        elif g['type'] == 'LineString' and (hw in road['kinds'] or hw in links):
            pts = g['coordinates'][::-1] if t.get('oneway') == '-1' else g['coordinates']
            # A motorway is one-way unless tagged otherwise; any other road is two-way unless tagged one-way.
            twoway = t.get('oneway') == 'no' if hw.startswith('motorway') else t.get('oneway') not in ('yes', '1', 'true', '-1')
            lanes = lanes_of(t)
            if twoway and lanes:
                # The lanes tag of a two-way road counts both directions; this file counts one.
                lanes = max(1, round(lanes / 2))
            ways.append({'id': int(f['id'][1:]), 'pts': pts, 'lanes': lanes, 'name': t.get('name', ''),
                         'ref': t.get('ref', ''), 'twoway': twoway, 'link': hw in links,
                         'sign_ref': t.get('destination:ref', ''), 'sign_to': t.get('destination', ''),
                         'n1': hw in road['kinds'] and args.ref in [r.strip() for r in t.get('ref', '').split(';')]})
    npts, nat, nspans = walk(carriageway(ways, True, road['axis']))
    spts, sat, sspans = walk(carriageway(ways, False, road['axis']))
    # The southbound carriageway measured along the northbound one, so both share one scale.
    sproj = []
    for w, a, b, pa, pb in sspans:
        x, y = nearest_s(npts, nat, pa)[0], nearest_s(npts, nat, pb)[0]
        sproj.append((w, min(x, y), max(x, y)))

    # Exits along the northbound carriageway, one entry per exit number, named where OSM names it.
    on = {key(p) for p in npts} | {key(p) for p in spts}
    exits = {}
    for j in junctions:
        if key(j['pt']) not in on or not j['ref']:
            continue
        s, off = nearest_s(npts, nat, j['pt'])
        if off > 400:
            continue
        e = exits.setdefault(j['ref'], {'ref': j['ref'], 'name': '', 's': s, 'pt': j['pt']})
        e['s'] = min(e['s'], s)
        if j['name'] and not e['name']:
            e['name'] = j['name']
    order = sorted(exits.values(), key=lambda e: e['s'])
    for e in order:
        e['label'] = e['name'] or 'Exit ' + e['ref']
    # What the exit signs say: the destination tags of the slip roads that leave each exit node.
    leaving, onward = defaultdict(list), defaultdict(list)
    for w in ways:
        if w['link']:
            leaving[key(w['pts'][0])].append(w)
        elif w['n1'] and w['sign_to']:
            onward[key(w['pts'][0])].append(w)
    nkeys, skeys = {key(p) for p in npts}, {key(p) for p in spts}
    ahead = {}  # (exit, side) -> the destinations the main carriageway is signed for past the exit
    for j in junctions:
        e = exits.get(j['ref'])
        if not e:
            continue
        side = fore if key(j['pt']) in nkeys else back if key(j['pt']) in skeys else None
        if not side:
            continue
        e.setdefault('at', {})[side] = [round(j['pt'][1], 6), round(j['pt'][0], 6)]
        for w in leaving[key(j['pt'])]:
            sign = {'ref': [r.strip() for r in w['sign_ref'].split(';') if r.strip()],
                    'to': [x for x in (unbranded(y.strip()) for y in w['sign_to'].split(';')) if x]}
            if (sign['ref'] or sign['to']) and sign not in e.setdefault('signs', {}).setdefault(side, []):
                e['signs'][side].append(sign)
        for w in onward[key(j['pt'])]:
            ahead.setdefault((j['ref'], side), [x for x in (unbranded(y.strip()) for y in w['sign_to'].split(';')) if x])

    sections = []
    for a, b in zip(order, order[1:]):
        if b['s'] - a['s'] < 300:
            continue
        nl, nids = lane_mix(nspans, a['s'], b['s'])
        sl, sids = lane_mix(sproj, a['s'], b['s'])
        sections.append({'from': a['label'], 'to': b['label'], 'exit_from': a['ref'], 'exit_to': b['ref'],
                         'km': round((b['s'] - a['s']) / 1000, 2), 'start': [round(a['pt'][1], 5), round(a['pt'][0], 5)],
                         'lanes': {fore: nl, back: sl}, 'osm': sorted(set(nids + sids))})

    # Corrections: N1 Section 20 has four lanes each way. An OSM carriageway way inside it tagged
    # with fewer is corrected to four; more (auxiliary lanes at interchanges) is left as it is.
    corrections = []
    s20 = (nearest_s(npts, nat, (FOURTEENTH[1], FOURTEENTH[0]))[0], exits['104']['s'] if '104' in exits else None) if road['section20'] else (0, None)
    if s20[1]:
        seen = set()
        for w, a, b, *_ in list(nspans) + sproj:
            mid = (a + b) / 2
            if w['n1'] and s20[0] <= mid <= s20[1] and (w['lanes'] or 0) < 4 and w['id'] not in seen:
                seen.add(w['id'])
                corrections.append({'way': w['id'], 'lanes': 4, 'was': w['lanes'], 'source': GFIP['id'],
                                    'note': (w['name'] or 'N1') + ', N1 Section 20 (14th Avenue to Buccleuch)'})

    # Gantries: where they stand (on the centre line of the carriageway, facing the traffic), which
    # way the traffic under them travels (compass bearing), and what their boards say.
    gantries = []
    for side, (pts, at) in ((fore, (npts, nat)), (back, (spts, sat))):
        placed = []
        for e in sorted(order, key=lambda e: e['s'] * (1 if side == fore else -1)):
            signs = e.get('signs', {}).get(side)
            if not signs or side not in e.get('at', {}):
                continue
            if (side, e['ref']) in road.get('skip', ()):
                continue
            j = e['at'][side]
            s_exit, off = nearest_s(pts, at, (j[1], j[0]))
            if off > 60:
                continue
            km = e['s'] / 1000
            if road['through']:
                through = [next(name for limit, name in road['through'][side] if km < limit)]
            else:
                through = ahead.get((e['ref'], side), [])[:2]
            sign = signs[0]
            for before in (ADVANCE, 0.0):
                s0 = s_exit - before - (25.0 if before == 0 else 0.0)
                if s0 < 50 or any(abs(s0 - q) < 350 for q in placed):
                    continue
                placed.append(s0)
                a, b = point_at(pts, at, s0), point_at(pts, at, s0 + 15)
                bearing = math.degrees(math.atan2((b[0] - a[0]) * math.cos(math.radians(a[1])), b[1] - a[1])) % 360
                gantries.append({'exit': e['ref'], 'side': side, 'before': int(before), 'at': [round(a[1], 6), round(a[0], 6)],
                                 'bearing': round(bearing, 1),
                                 'boards': [{'kind': 'exit', 'exit': e['ref'], 'routes': sign['ref'][:3],
                                             'to': sign['to'][:3] or ([e['name']] if e['name'] and not e['name'].startswith(tuple(sign['ref'])) else []),
                                             'distance': '1 km' if before else ''},
                                            {'kind': 'through', 'routes': [args.ref], 'to': through}]})

    routes = []
    for rid, name, way, a, b in road['routes']:
        if a not in exits or b not in exits:
            print('route', rid, 'skipped: exit', a if a not in exits else b, 'not found', file=sys.stderr)
            continue
        pts, at = (npts, nat) if way == fore else (spts, sat)
        s0 = nearest_s(pts, at, exits[a]['pt'])[0]
        s1 = nearest_s(pts, at, exits[b]['pt'])[0]
        if s1 <= s0:
            print('route', rid, 'skipped: runs backwards', file=sys.stderr)
            continue
        n = max(2, round((s1 - s0) / GATE))
        gates = [point_at(pts, at, s0 + (s1 - s0) * k / n) for k in range(n + 1)]
        metres = s1 - s0
        routes.append({'id': rid, 'name': name, 'direction': way, 'from': exits[a]['label'], 'to': exits[b]['label'],
                       'exits': [a, b], 'metres': round(metres), 'par': int(5 * round(metres / PAR_SPEED / 5)),
                       'gates': [[round(p[1], 6), round(p[0], 6)] for p in gates]})

    def km(spans):
        c = Counter()
        for w, a, b, *_ in spans:
            c[w['lanes'] or 0] += b - a
        return {str(k): round(v / 1000, 1) for k, v in sorted(c.items())}
    out = {
        'about': road['about'],
        'sources': [
            {'id': 'osm', 'title': 'OpenStreetMap', 'licence': 'ODbL 1.0', 'attribution': '© OpenStreetMap contributors',
             'extract': os.path.basename(args.pbf), 'timestamp': stamp},
            *road['sources'],
        ],
        'pack': index.get('stamp'),
        'carriageways': {
            fore: {'km': round(nat[-1] / 1000, 1), 'ways': len({w['id'] for w, *_ in nspans}), 'km_by_lanes': km(nspans),
                   'from': [round(npts[0][1], 5), round(npts[0][0], 5)], 'to': [round(npts[-1][1], 5), round(npts[-1][0], 5)]},
            back: {'km': round(sat[-1] / 1000, 1), 'ways': len({w['id'] for w, *_ in sspans}), 'km_by_lanes': km(sspans),
                   'from': [round(spts[0][1], 5), round(spts[0][0], 5)], 'to': [round(spts[-1][1], 5), round(spts[-1][0], 5)]},
        },
        'gantries': gantries,
        'exits': [{'ref': e['ref'], 'name': e['label'], 'km': round(e['s'] / 1000, 2), 'at': e.get('at', {}),
                   'signs': e.get('signs', {})} for e in order],
        'sections': sections,
        'corrections': corrections,
        'routes': routes,
    }
    with open(args.out, 'w') as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
        f.write('\n')
    print(f"{args.out}: {len(sections)} sections, {len(corrections)} corrections, {len(routes)} routes, {len(gantries)} gantries; "
          f"{fore} {out['carriageways'][fore]['km']} km, {back} {out['carriageways'][back]['km']} km")


if __name__ == '__main__':
    main()
