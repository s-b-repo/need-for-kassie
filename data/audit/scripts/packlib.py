"""Read-only helpers for the Need for Kassie map pack (audit use)."""
import json, gzip, math
from pathlib import Path
MAP = Path('/run/media/kali/632F-C23C/Game Files/Need for Kassie/public/map')
M = json.loads((MAP/'index.json').read_text())
IDX = json.loads((MAP/'tiles.idx.json').read_text())
_pack = open(MAP/'tiles.pack', 'rb')
P = M['projection']; A = P['a']; F = 1/P['rf']; K0 = P['k']; LAT0 = math.radians(P['lat0']); LON0 = math.radians(P['lon0'])
_n = F/(2-F); _A = A/(1+_n)*(1+_n**2/4+_n**4/64)
_al = [_n/2-2*_n**2/3+5*_n**3/16, 13*_n**2/48-3*_n**3/5, 61*_n**3/240]
_be = [_n/2-2*_n**2/3+37*_n**3/96, _n**2/48+_n**3/15, 17*_n**3/480]
_de = [2*_n-2*_n**2/3-2*_n**3, 7*_n**2/3-8*_n**3/5, 56*_n**3/15]
def _north(lat):
    e = math.sqrt(F*(2-F)); t = math.sinh(math.atanh(math.sin(lat))-e*math.atanh(e*math.sin(lat)))
    xi = math.atan2(t, 1.0)
    return _A*K0*(xi+sum(a*math.sin(2*(j+1)*xi) for j, a in enumerate(_al)))
_N0 = _north(LAT0)
def fwd(lat, lon):
    lat = math.radians(lat); dl = math.radians(lon)-LON0
    e = math.sqrt(F*(2-F)); t = math.sinh(math.atanh(math.sin(lat))-e*math.atanh(e*math.sin(lat)))
    xi = math.atan2(t, math.cos(dl)); eta = math.atanh(math.sin(dl)/math.sqrt(1+t*t))
    x = K0*_A*(eta+sum(a*math.cos(2*(j+1)*xi)*math.sinh(2*(j+1)*eta) for j, a in enumerate(_al)))
    y = K0*_A*(xi+sum(a*math.sin(2*(j+1)*xi)*math.cosh(2*(j+1)*eta) for j, a in enumerate(_al)))
    return x, y-_N0
def inv(x, y):
    xi = (y+_N0)/(K0*_A); eta = x/(K0*_A)
    xi1 = xi-sum(b*math.sin(2*(j+1)*xi)*math.cosh(2*(j+1)*eta) for j, b in enumerate(_be))
    eta1 = eta-sum(b*math.cos(2*(j+1)*xi)*math.sinh(2*(j+1)*eta) for j, b in enumerate(_be))
    chi = math.asin(math.sin(xi1)/math.cosh(eta1))
    lat = chi+sum(d*math.sin(2*(j+1)*chi) for j, d in enumerate(_de))
    lon = LON0+math.atan2(math.sinh(eta1), math.cos(xi1))
    return math.degrees(lat), math.degrees(lon)
def tile(key):
    if key not in IDX: return None
    o, s = IDX[key]; _pack.seek(o); return json.loads(gzip.decompress(_pack.read(s)))
def key_of(x, y): return f'{math.floor(x/500)}_{math.floor(y/500)}'
def ring_abs(key, coords):
    tx, ty = (int(v) for v in key.split('_'))
    return [(tx*500+coords[i]*0.1, ty*500+coords[i+1]*0.1) for i in range(0, len(coords), 2)]
def area_centroid(r):
    a = cx = cy = 0
    for (x1, y1), (x2, y2) in zip(r, r[1:]+r[:1]):
        c = x1*y2-x2*y1; a += c; cx += (x1+x2)*c; cy += (y1+y2)*c
    if abs(a) < 1e-9: return 0, r[0]
    return abs(a)/2, (cx/(3*a), cy/(3*a))
def inside(r, x, y):
    c = False
    for (x1, y1), (x2, y2) in zip(r, r[1:]+r[:1]):
        if (y1 > y) != (y2 > y) and x < (x2-x1)*(y-y1)/(y2-y1)+x1: c = not c
    return c
def dist_ring(r, x, y):
    best = 1e18
    for (x1, y1), (x2, y2) in zip(r, r[1:]+r[:1]):
        dx, dy = x2-x1, y2-y1; L = dx*dx+dy*dy
        t = 0 if L == 0 else max(0, min(1, ((x-x1)*dx+(y-y1)*dy)/L))
        best = min(best, math.hypot(x-x1-t*dx, y-y1-t*dy))
    return best
def interior_point(r, holes=()):
    """Point well inside the ring: centroid if it is inside and clear of holes, else best of a grid."""
    a, c = area_centroid(r)
    ok = lambda p: inside(r, *p) and not any(inside(h, *p) for h in holes)
    if ok(c) and dist_ring(r, *c) > 1: return c
    xs = [p[0] for p in r]; ys = [p[1] for p in r]; best = None
    for i in range(1, 30):
        for j in range(1, 30):
            p = (min(xs)+(max(xs)-min(xs))*i/30, min(ys)+(max(ys)-min(ys))*j/30)
            if ok(p):
                d = min([dist_ring(r, *p)]+[dist_ring(h, *p) for h in holes])
                if best is None or d > best[0]: best = (d, p)
    return best[1] if best else c
if __name__ == '__main__':
    worst = 0
    for lat, lon, x, y in M['control']:
        px, py = fwd(lat, lon); la, lo = inv(x, y)
        worst = max(worst, math.hypot(px-x, py-y)); assert abs(la-lat) < 1e-7 and abs(lo-lon) < 1e-7, (la, lo)
    print('projection check: worst control-point error %.4f m' % worst, 'stamp', M['stamp'])
