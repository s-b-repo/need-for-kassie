import sys, json, math
sys.path.insert(0, '.')
import packlib as P
BT = P.M['building_types']; small = {'house','shed','garage','hut','roof','residential'}
out = []; n = 0
for key in P.IDX:
    t = P.tile(key); names = t.get('n', [])
    for rec in t.get('b', []):
        n += 1
        h, base, src, kind, name, outer = rec[:6]
        h /= 10; base /= 10; k = BT[kind]
        if src not in (1, 2): continue
        r = P.ring_abs(key, outer); a, c = P.area_centroid(r)
        why = None
        if k in small and h > 25 and k != 'residential': why = 'small-type building taller than 25 m'
        elif k == 'residential' and h > 120: why = 'residential taller than 120 m'
        elif base == 0 and h >= 40 and a < 30 and k != 'part': why = 'stand-alone footprint under 30 m2 with height 40 m or more'
        elif h > 40 and a > 0 and h / math.sqrt(a) > 12 and k not in ('part','tower','chimney','cooling_tower','tank') and base == 0: why = 'height more than 12 x footprint width'
        elif base >= h: why = 'base not below top'
        elif h < 1.5 and k not in ('roof','part'): why = 'tagged height under 1.5 m'
        if why:
            la, lo = P.inv(*c)
            out.append(dict(why=why, lat=round(la, 6), lon=round(lo, 6), x=round(c[0], 1), z=round(-c[1], 1), tile=key, height_m=h, base_m=base, src=src, type=k, area_m2=round(a), name=names[name] if name >= 0 else ''))
json.dump(out, open('anomalies.json', 'w'), indent=0)
from collections import Counter
print(n, 'buildings scanned;', len(out), 'flagged'); print(Counter(o['why'] for o in out))
for o in sorted(out, key=lambda o: -o['height_m'])[:40]: print(o['why'][:34], '|', o['height_m'], o['base_m'], o['type'], o['area_m2'], o['name'][:30], o['lat'], o['lon'])
