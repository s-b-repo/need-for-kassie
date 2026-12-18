"""Draw pack roads and buildings over reference imagery for visual audit. Read-only on the pack."""
import sys, math, os, io, time, urllib.request
sys.path.insert(0, '.')
import packlib as P
from PIL import Image, ImageDraw
Z = 18; OUT = os.path.expanduser('~/need-for-kassie-audit/overlays'); TC = os.path.expanduser('~/need-for-kassie-audit/tiles')
def merc(lat, lon):
    n = 2**Z*256; return (lon+180)/360*n, (1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
def tile(tx, ty):
    f = f'{TC}/{Z}_{tx}_{ty}.jpg'
    if not os.path.exists(f):
        u = f'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{Z}/{ty}/{tx}'
        d = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'map-audit-script/1.0'}), timeout=40).read()
        with open(f, 'wb') as out: out.write(d)
        time.sleep(0.15)
    return Image.open(f).convert('RGB')
def render(label, lat, lon, half=260):
    cx, cy = P.fwd(lat, lon); px, py = merc(lat, lon)
    mpp = 40075016.686*math.cos(math.radians(lat))/(2**Z*256); r = half/mpp
    x0, y0 = px-r, py-r; W = int(2*r)
    img = Image.new('RGB', (W, W))
    for tx in range(int(x0//256), int((x0+W)//256)+1):
        for ty in range(int(y0//256), int((y0+W)//256)+1):
            img.paste(tile(tx, ty), (int(tx*256-x0), int(ty*256-y0)))
    base = img.copy(); d = ImageDraw.Draw(img, 'RGBA')
    def pix(x, y):
        la, lo = P.inv(x, y); a, b = merc(la, lo); return (a-x0, b-y0)
    nb = [0, 0, 0]; nr = 0
    for tx in range(math.floor((cx-half)/500), math.floor((cx+half)/500)+1):
        for ty in range(math.floor((cy-half)/500), math.floor((cy+half)/500)+1):
            k = f'{tx}_{ty}'; t = P.tile(k)
            if not t: continue
            for rec in t.get('b', []):
                ring = [pix(*p) for p in P.ring_abs(k, rec[5])]
                # Draw any outline whose box meets the window, so a mall or block larger than the window shows too.
                xs = [p[0] for p in ring]; ys = [p[1] for p in ring]
                if max(xs) < 0 or min(xs) >= W or max(ys) < 0 or min(ys) >= W: continue
                # building_src 0-3: OpenStreetMap outline; 4-5: Microsoft; 6-7: Google Open Buildings.
                who = 0 if rec[2] <= 3 else 1 if rec[2] <= 5 else 2
                col = [(0, 255, 255, 255), (255, 230, 0, 255), (255, 60, 220, 255)][who]
                d.line(ring+ring[:1], fill=col, width=2); nb[who] += 1
            for rec in t.get('r', []):
                line = [pix(*p) for p in P.ring_abs(k, rec[7])]
                if not any(-50 <= p[0] < W+50 and -50 <= p[1] < W+50 for p in line): continue
                d.line(line, fill=(255, 40, 40, 230) if rec[0] < 7 else (255, 140, 0, 230), width=2); nr += 1
    # 50 m scale bar and 100 m grid ticks
    d.rectangle([10, W-22, 10+50/mpp, W-14], fill=(255, 255, 255, 255)); d.text((14+50/mpp, W-25), '50 m', fill=(255, 255, 255, 255))
    d.text((8, 6), f'{label}  {lat:.4f},{lon:.4f}  pack {P.M["stamp"]}  cyan=OSM yellow=Microsoft magenta=Google red=road', fill=(255, 255, 255, 255))
    both = Image.new('RGB', (W*2+6, W), (0, 0, 0)); both.paste(base, (0, 0)); both.paste(img, (W+6, 0))
    f = f'{OUT}/{label}.jpg'; both.save(f, quality=82)
    print(f'{label}: {W}px osm={nb[0]} microsoft={nb[1]} google={nb[2]} roads={nr} -> {f}')
SITES = [('jhb-cbd', -26.2050, 28.0440), ('sandton', -26.1070, 28.0550), ('soweto-orlando', -26.2380, 27.9080), ('pretoria-church-sq', -25.7461, 28.1881),
         ('alexandra', -26.1040, 28.0980), ('tembisa', -25.9960, 28.2270), ('diepsloot', -25.9330, 28.0120), ('waterfall-midrand', -26.0150, 28.1070),
         ('mamelodi', -25.7100, 28.3600), ('vereeniging', -26.6730, 27.9260), ('or-tambo', -26.1330, 28.2310), ('soshanguve', -25.5300, 28.1000)]
if __name__ == '__main__':
    want = sys.argv[1:]
    for s in SITES:
        if not want or s[0] in want:
            try: render(*s)
            except Exception as e: print(s[0], 'FAILED', e)
