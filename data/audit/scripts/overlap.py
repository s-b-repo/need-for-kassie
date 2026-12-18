import sys, random, json
sys.path.insert(0, '.')
import packlib as P
random.seed(7)
keys = [k for k in P.IDX]; random.shuffle(keys)
tot = {4: 0, 0: 0}; dup = {'ms_in_ms': 0, 'ms_in_osm': 0, 'osm_in_ms': 0}; ex = []; n = 0
for k in keys[:1500]:
    t = P.tile(k); B = t.get('b', [])
    if not B: continue
    n += 1
    recs = []
    for rec in B:
        if rec[3] == 24: continue  # building parts stack by design
        r = P.ring_abs(k, rec[5]); a, c = P.area_centroid(r)
        xs = [p[0] for p in r]; ys = [p[1] for p in r]
        recs.append((rec[2], r, a, c, min(xs), max(xs), min(ys), max(ys), rec[1]))
    for i, (s, r, a, c, x0, x1, y0, y1, base) in enumerate(recs):
        ms = s == 4; tot[4 if ms else 0] += 1
        for j, (s2, r2, a2, c2, u0, u1, v0, v1, base2) in enumerate(recs):
            if i == j or not (u0 <= c[0] <= u1 and v0 <= c[1] <= v1): continue
            if a <= a2 and P.inside(r2, *c):
                key = 'ms_in_ms' if ms and s2 == 4 else 'ms_in_osm' if ms else 'osm_in_ms' if s2 == 4 else None
                if key:
                    dup[key] += 1
                    if len(ex) < 12 and key == 'ms_in_ms': la, lo = P.inv(*c); ex.append((round(la, 6), round(lo, 6), round(a), round(a2), k))
                break
print('tiles with buildings sampled', n, 'totals', tot, 'nested', dup)
print('share of Microsoft outlines whose centre lies inside another, larger Microsoft outline: %.2f %%' % (100*dup['ms_in_ms']/max(1, tot[4])))
print('share of Microsoft outlines whose centre lies inside an OSM outline: %.3f %%' % (100*dup['ms_in_osm']/max(1, tot[4])))
for e in ex: print(e)
json.dump(dict(tiles=n, totals=tot, nested=dup, examples=ex), open('overlap.json', 'w'))
