import json, sys, time
sys.path.insert(0, '/tmp/claude-1000/s/347345003157/scratchpad/audit')
import packlib as P
t0 = time.time(); out = []; hist = {}
for key in P.IDX:
    t = P.tile(key); names = t.get('n', [])
    for rec in t.get('b', []):
        h, base, src, kind, name, outer = rec[:6]
        if name >= 0 or h >= 300:
            r = P.ring_abs(key, outer); a, c = P.area_centroid(r)
            out.append([key, names[name] if name >= 0 else '', h/10, base/10, src, P.M['building_types'][kind], round(c[0], 1), round(c[1], 1), round(a)])
json.dump({'stamp': P.M['stamp'], 'b': out}, open('named_buildings.json', 'w'))
print(len(out), 'records', round(time.time()-t0), 's')
