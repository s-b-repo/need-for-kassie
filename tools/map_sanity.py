#!/usr/bin/env python3
"""Spot checks of a Need for Kassie map pack against things that can be looked up.

  python3 -B tools/map_sanity.py [map folder] [--before older map folder]

Prints terrain elevations at known places, named grade-separated crossings with the lift of
both ways (bridges, and ways crossing over a road tunnel), and building counts by height source
with the median stored height for a Soweto, a Sandton and a Johannesburg tile. Standard library
only. It reads; it does not judge: compare the numbers with a topographic map.
"""
import argparse
import json
import sys
import zlib
from array import array
from collections import Counter
from math import atan, atanh, cos, cosh, hypot, radians, sin, sinh, sqrt, tan
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_map

ROOT = Path(__file__).resolve().parents[1]
PLACES = [   # label, latitude, longitude, search radius in metres (0 = the point itself), reference
    ('Johannesburg CBD', -26.2044, 28.0456, 0, 'the city is usually quoted at about 1 753 m'),
    ('Pretoria, Church Square', -25.7461, 28.1881, 0, 'the city is usually quoted at about 1 339 m'),
    ('Northcliff Hill, highest sample within 500 m', -26.1457, 27.9707, 500, 'summit about 1 807 m'),
    ('Soweto, Orlando', -26.2678, 27.8585, 0, 'no reference; compare with Northcliff'),
    ('Sandton CBD', -26.1076, 28.0567, 0, 'no reference'),
    ('Vereeniging, near the Vaal River', -26.6731, 27.9261, 0, 'no reference'),
    ('OR Tambo airport, terminal area', -26.1337, 28.2310, 0, 'published aerodrome elevation 1 694 m'),
]
CROSSING_AREAS = [
    ('M1 / M2 Crown Interchange, Johannesburg', -26.2135, 28.0290),
    ('N1 / M1 Buccleuch Interchange', -26.0530, 28.1020),
    ('N1 over William Nicol Drive (R511 / Winnie Mandela Drive)', -26.0195, 28.0130),
    ('Gillooly\'s Interchange (N3 / N12 / R24)', -26.1670, 28.1330),
    ('M1 over a road tunnel, Forest Town (no bridge tag: an assumed deck)', -26.1707, 28.0433),
]


def project(m, lat, lon):
    """WGS84 -> game metres (east, north): Transverse Mercator, Krueger series."""
    p = m['projection']
    f = 1 / p['rf']
    n = f / (2 - f)
    A = p['a'] / (1 + n) * (1 + n * n / 4 + n ** 4 / 64)
    a1 = n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16
    a2 = 13 * n * n / 48 - 3 * n ** 3 / 5
    a3 = 61 * n ** 3 / 240
    e = sqrt(f * (2 - f))

    def north(lat_deg, dlon):
        phi = radians(lat_deg)
        t = sinh(atanh(sin(phi)) - e * atanh(e * sin(phi)))
        xi = atan(t / cos(dlon)) if cos(dlon) else 0
        eta = atanh(sin(dlon) / sqrt(1 + t * t))
        y = xi + sum(c * sin(2 * k * xi) * cosh(2 * k * eta) for k, c in ((1, a1), (2, a2), (3, a3)))
        x = eta + sum(c * cos(2 * k * xi) * sinh(2 * k * eta) for k, c in ((1, a1), (2, a2), (3, a3)))
        return p['k'] * A * x, p['k'] * A * y

    x, y = north(lat, radians(lon - p['lon0']))
    return x, y - north(p['lat0'], 0.0)[1]


class Pack:
    def __init__(self, folder):
        self.folder = Path(folder)
        self.m = json.loads((self.folder / 'index.json').read_bytes())
        self.index = json.loads((self.folder / 'tiles.idx.json').read_bytes())
        self.grid = None
        if self.m.get('heights'):
            self.grid = array('h')
            self.grid.frombytes((self.folder / self.m['heights']['file']).read_bytes())
            if sys.byteorder != 'little':
                self.grid.byteswap()

    def tile(self, tx, ty):
        span = self.index.get(f'{tx}_{ty}')
        if not span:
            return None
        with open(self.folder / 'tiles.pack', 'rb') as fh:
            fh.seek(span[0])
            return json.loads(zlib.decompress(fh.read(span[1]), 16 + zlib.MAX_WBITS))

    def ground(self, x, y):
        return check_map.height_at(self.m, self.grid, x, y) if self.grid is not None else None


def crossings(pack, tx, ty):
    """Named detail for check_map.tile_crossings: (upper, lower, lift_upper, lift_lower, x, y) in metres."""
    t = pack.tile(tx, ty)
    if not t:
        return []
    names = t.get('n', [])
    items = []
    for r in t.get('r', []):
        label = names[r[1]] if r[1] >= 0 else pack.m['kinds'][r[0]]
        items.append((r[7], r[8] if len(r) > 8 else None, r[2], label, r[5]))
    for l in t.get('l', []):
        if l[0] == 0:
            items.append((l[2], l[3] if len(l) > 3 else None, l[1], 'railway', 0))
    out = []
    roads = len(t.get('r', []))
    tunnels = 'crossings_over_road_tunnels' in pack.m['stats'].get('lifts', {})
    for i, (a, la, fa, na, _) in enumerate(items):
        under = bool(fa & 4)      # a road tunnel, drawn at ground level: whatever crosses it must clear it
        if under and not (tunnels and i < roads):
            continue
        if not under and not fa & 2:
            continue
        if under:
            na += ' (tunnel)'
        for j, (b, lb, fb, nb, _) in enumerate(items):
            if j == i or fb & 4 or (fb & 2 and j < i and not under):
                continue
            for m in range(0, len(a) - 2, 2):
                x1, y1, x2, y2 = a[m:m + 4]
                for n in range(0, len(b) - 2, 2):
                    x3, y3, x4, y4 = b[n:n + 4]
                    den = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3)
                    if not den:
                        continue
                    u = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / den
                    v = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / den
                    if not (0 <= u <= 1 and 0 <= v <= 1):
                        continue
                    px, py = x1 + (x2 - x1) * u, y1 + (y2 - y1) * u
                    if min(hypot(px - x1, py - y1), hypot(px - x2, py - y2)) <= 1.5 and \
                            min(hypot(px - x3, py - y3), hypot(px - x4, py - y4)) <= 1.5:
                        continue
                    za = (la[m // 2] + (la[m // 2 + 1] - la[m // 2]) * u) / 10 if la else 0.0
                    zb = (lb[n // 2] + (lb[n // 2 + 1] - lb[n // 2]) * v) / 10 if lb else 0.0
                    gx, gy = (tx * 5000 + px) / 10, (ty * 5000 + py) / 10
                    out.append((na, nb, za, zb, gx, gy) if za >= zb else (nb, na, zb, za, gx, gy))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('directory', nargs='?', type=Path, default=ROOT / 'public/map')
    ap.add_argument('--before', type=Path, help='an older pack to compare building counts with')
    args = ap.parse_args()
    pack = Pack(args.directory)
    m = pack.m
    print(f"{m['name']} {m['stamp']}")
    if pack.grid is not None:
        print('\nTerrain (approximate bare earth, metres above the EGM2008 geoid):')
        for label, lat, lon, radius, expect in PLACES:
            x, y = project(m, lat, lon)
            z = max(pack.ground(x + dx, y + dy) for dx in range(-radius, radius + 1, 50)
                    for dy in range(-radius, radius + 1, 50) if hypot(dx, dy) <= radius)
            print(f'  {z:7.1f} m  {label}  [{expect}]')
    print('\nGrade-separated crossings (lift = metres above the terrain surface):')
    for label, lat, lon in CROSSING_AREAS:
        x, y = project(m, lat, lon)
        tx, ty = int(x // m['tile']), int(y // m['tile'])
        found = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                found += crossings(pack, tx + dx, ty + dy)
        found.sort(key=lambda c: hypot(c[4] - x, c[5] - y))
        print(f'  {label}: {len(found)} crossings within about 750 m')
        seen = set()
        for up, low, zu, zl, gx, gy in found:
            if (up, low) in seen or len(seen) >= 4:
                continue
            seen.add((up, low))
            g = pack.ground(gx, gy)
            abs_ = f', ground {g:.1f} m, decks at {g + zl:.1f} m and {g + zu:.1f} m' if g is not None else ''
            print(f'    {up} over {low}: lifts {zu:.1f} m over {zl:.1f} m, separation {zu - zl:.1f} m{abs_}')
    print('\nBuilding records by height source:')
    packs = [('this pack', pack)] + ([('before', Pack(args.before))] if args.before else [])
    for label, lat, lon in (('Soweto, Orlando', -26.2678, 27.8585), ('Sandton CBD', -26.1076, 28.0567),
                            ('Johannesburg CBD', -26.2044, 28.0456)):
        x, y = project(m, lat, lon)
        tx, ty = int(x // m['tile']), int(y // m['tile'])
        for name, p in packs:
            t = p.tile(tx, ty) or {}
            c = Counter(b[2] for b in t.get('b', []))
            src = p.m.get('building_src', ['estimate', 'osm_height_tag', 'osm_levels_tag'])
            detail = ', '.join(f'{src[k]} {n}' for k, n in sorted(c.items())) or 'none'
            hs = sorted(b[0] / 10 for b in t.get('b', []))
            spread = f'; heights median {hs[len(hs) // 2]:.1f} m, tallest {hs[-1]:.1f} m' if hs else ''
            print(f'  {label} tile {tx}_{ty} ({name}): {sum(c.values())} buildings ({detail}){spread}')


if __name__ == '__main__':
    main()
