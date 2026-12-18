#!/usr/bin/env python3
"""Building heights from the Google Open Buildings 2.5D Temporal dataset (v1), for the map importer.

The dataset is a set of GeoTIFF rasters on a public Cloud Storage bucket, 12.5 km squares in UTM
with three float bands (building_fractional_count, building_height, building_presence) at 0.5 m
and a pyramid of overviews. Its stated effective resolution is about 4 m, and the full files for
Gauteng are about 47 GB, so this tool reads only what is needed with HTTP range requests: the
`building_height` band of the 2 m overview of the newest epoch (2023-06-30). Each source file
becomes one small single-band GeoTIFF here, values unchanged (lossless).

  python -I tools/buildingheights.py fetch data/heights-google-open-buildings \
      --boundary public/map/overview.json
  python -I tools/buildingheights.py info data/heights-google-open-buildings

The heights are a machine-learning estimate from Sentinel-2 imagery, in metres above ground. They
are not a survey. The files are treated as untrusted data: they are only decoded as rasters,
nothing in them is executed. Licence: CC BY 4.0 or ODbL 1.0 at the user's choice.

Used by tools/osm_tiles.py through sample().
"""
import hashlib, io, json, sys, threading, time
from pathlib import Path

import numpy as np

BUCKET = 'open-buildings-temporal-data'
BASE = f'https://storage.googleapis.com/{BUCKET}/'
EPOCH = '2023_06_30'
MANIFESTS = ['v1/manifests/19_EPSG_32735_2023_06_30.json', 'v1/manifests/1f_EPSG_32735_2023_06_30.json']
CRS = 'EPSG:32735'              # WGS 84 / UTM zone 35S: every tile over Gauteng
GAME = '+proj=tmerc +lat_0=-26 +lon_0=28 +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m'
PIXEL = 2.0                     # metres: the overview level that is read
BAND = 1                        # building_height
NODATA = -99.0
AGENT = 'Mozilla/5.0 (X11; Linux x86_64) python-requests'
QUANTILES = (0.5, 0.75, 0.9)
STATS = ('count', 'mean', 'max', 'p50', 'p75', 'p90')


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        for block in iter(lambda: fh.read(1 << 22), b''):
            h.update(block)
    return h.hexdigest()


# ---- download ------------------------------------------------------------------------------------
class RangeFile(io.RawIOBase):
    """Read-only seekable file over HTTP range requests, cached in blocks."""

    def __init__(self, url, session, block=1 << 18):
        self.url, self.s, self.block = url, session, block
        r = session.head(url, timeout=60)
        r.raise_for_status()
        self.size = int(r.headers['Content-Length'])
        self.pos, self.cache, self.fetched = 0, {}, 0
        self.name = url.rsplit('/', 1)[-1]

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off
        return self.pos

    def get(self, a, b):
        err = None
        for attempt in range(6):
            try:
                r = self.s.get(self.url, headers={'Range': f'bytes={a}-{b - 1}'}, timeout=180)
                r.raise_for_status()
                if len(r.content) != b - a:
                    raise IOError('short range response')
                self.fetched += len(r.content)
                return r.content
            except Exception as exc:  # network trouble: wait and retry
                err = exc
                time.sleep(2 + 3 * attempt)
        raise err

    def read(self, n=-1):
        if n < 0:
            n = self.size - self.pos
        n = min(n, self.size - self.pos)
        if n <= 0:
            return b''
        a, b = self.pos, self.pos + n
        if n > 4 * self.block:
            data = self.get(a, b)
        else:
            parts = []
            for k in range(a // self.block, (b - 1) // self.block + 1):
                if k not in self.cache:
                    self.cache[k] = self.get(k * self.block, min(self.size, (k + 1) * self.block))
                parts.append(self.cache[k])
            data = b''.join(parts)[a - (a // self.block) * self.block:][:n]
        self.pos = b
        return data

    def readinto(self, buf):
        d = self.read(len(buf))
        buf[:len(d)] = d
        return len(d)


def fetch_band(url, session):
    """The building_height band of the PIXEL overview of one source file.

    Returns (array float32, x0, y_top, GeoTIFF keys, bytes fetched, sha256 of the compressed band as stored
    at the source)."""
    import tifffile
    f = RangeFile(url, session)
    with tifffile.TiffFile(f, name='source.tif') as t:
        p0 = t.pages[0]
        scale0 = float(p0.tags['ModelPixelScaleTag'].value[0])
        tie = p0.tags['ModelTiepointTag'].value
        if float(p0.tags['GDAL_NODATA'].value) != NODATA:
            raise ValueError('unexpected nodata value')
        if 'building_height' not in str(p0.tags['GDAL_METADATA'].value).split('sample="1"')[1][:80]:
            raise ValueError('band 1 is not building_height')
        if 'UTM zone 35S' not in str(p0.tags['GeoAsciiParamsTag'].value):
            raise ValueError('unexpected projection')
        width = int(round(p0.shape[-1] * scale0 / PIXEL))
        page = next(p for p in t.pages if p.shape[-1] == width)
        spp, H, W = page.shape
        if spp != 3 or page.planarconfig != 2 or page.dtype != np.float32:
            raise ValueError('unexpected raster layout')
        tl, tw = page.tilelength, page.tilewidth
        ny, nx = (H + tl - 1) // tl, (W + tw - 1) // tw
        n = ny * nx
        offs = np.array(page.dataoffsets[BAND * n:(BAND + 1) * n], dtype=np.int64)
        cnts = np.array(page.databytecounts[BAND * n:(BAND + 1) * n], dtype=np.int64)
        a, b = int(offs.min()), int((offs + cnts).max())
        f.seek(a)
        blob = f.read(b - a)
        digest = hashlib.sha256()
        out = np.full((ny * tl, nx * tw), NODATA, dtype=np.float32)
        for i in range(n):
            if not cnts[i]:
                continue
            raw = blob[offs[i] - a:offs[i] - a + cnts[i]]
            digest.update(raw)
            seg = page.decode(raw, BAND * n + i)[0]
            r, c = divmod(i, nx)
            out[r * tl:(r + 1) * tl, c * tw:(c + 1) * tw] = np.squeeze(seg)
        keys = (tuple(int(v) for v in p0.tags['GeoKeyDirectoryTag'].value), str(p0.tags['GeoAsciiParamsTag'].value))
        return np.ascontiguousarray(out[:H, :W]), float(tie[3]), float(tie[4]), keys, f.fetched, digest.hexdigest()


def write_tif(path, a, x0, ytop, keys):
    """Single-band GeoTIFF carrying the source's own georeferencing keys (WGS 84 / UTM zone 35S)."""
    import tifffile
    geokeys, ascii_params = keys
    meta = '<GDALMetadata>\n  <Item name="DESCRIPTION" sample="0" role="description">building_height</Item>\n</GDALMetadata>\n'
    tifffile.imwrite(path, a, tile=(512, 512), compression='zlib', compressionargs={'level': 6}, predictor=True,
                     photometric='minisblack', metadata=None,
                     extratags=[(33550, 'd', 3, (PIXEL, PIXEL, 0.0), True),
                                (33922, 'd', 6, (0.0, 0.0, 0.0, x0, ytop, 0.0), True),
                                (34735, 'H', len(geokeys), geokeys, True),
                                (34737, 's', 0, ascii_params, True),
                                (42112, 's', 0, meta, True), (42113, 's', 0, '-99', True)])


def read_tif(path):
    """(array, x0, y_top, pixel size) of one file written by write_tif. Data only: no code is run."""
    import tifffile
    with tifffile.TiffFile(path) as t:
        p = t.pages[0]
        a = p.asarray()
        scale = float(p.tags['ModelPixelScaleTag'].value[0])
        tie = p.tags['ModelTiepointTag'].value
    if a.ndim != 2 or a.dtype != np.float32:
        raise ValueError(f'{path}: unexpected raster')
    return a, float(tie[3]), float(tie[4]), scale


def boundary_utm(overview):
    """The province boundary from overview.json (game metres) as a shapely geometry in UTM 35S."""
    import shapely
    from pyproj import Transformer
    tr = Transformer.from_crs(GAME, CRS, always_xy=True)
    polys = []
    for ring in json.loads(Path(overview).read_bytes())['boundary']:
        a = np.array(ring, dtype=float).reshape(-1, 2)
        x, y = tr.transform(a[:, 0], a[:, 1])
        polys.append(shapely.Polygon(np.column_stack([x, y])))
    return shapely.union_all(polys).buffer(0)


def fetch(folder, overview, workers=6, log=print):
    import requests, shapely
    from concurrent.futures import ThreadPoolExecutor
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    area = boundary_utm(overview).buffer(1000.0)   # the overview boundary is simplified by up to 800 m
    session = requests.Session()
    session.headers['User-Agent'] = AGENT
    wanted = []
    for m in MANIFESTS:
        dest = folder / m.rsplit('/', 1)[1]
        if not dest.exists():
            r = session.get(BASE + m, timeout=300)
            r.raise_for_status()
            dest.write_bytes(r.content)
        d = json.loads(dest.read_bytes())
        prefix = d['uriPrefix'].split(f'gs://{BUCKET}/')[1]
        for ts in d['tilesets']:
            for s in ts['sources']:
                t, dim = s['affineTransform'], s['dimensions']
                x0, y1 = t['translateX'], t['translateY']
                x1, y0 = x0 + t['scaleX'] * dim['width'], y1 + t['scaleY'] * dim['height']
                if area.intersects(shapely.box(x0, y0, x1, y1)):
                    wanted.append(prefix + s['uris'][0])
    wanted = sorted(set(wanted))
    log(f'{len(wanted)} source files intersect the province')
    # Size, MD5 and generation of every source object, from the bucket listing.
    listing = {}
    for p in sorted({w.rsplit('/', 1)[0] for w in wanted}):
        token = ''
        while True:
            r = session.get(f'https://storage.googleapis.com/storage/v1/b/{BUCKET}/o', timeout=120,
                            params=dict(prefix=p + '/', maxResults=1000, pageToken=token,
                                        fields='items(name,size,md5Hash,generation,updated),nextPageToken'))
            r.raise_for_status()
            d = r.json()
            for it in d.get('items', []):
                listing[it['name']] = it
            token = d.get('nextPageToken', '')
            if not token:
                break
    record_path = folder / 'extracts.json'
    record = json.loads(record_path.read_bytes()) if record_path.exists() else {}

    local = threading.local()

    def one(name):
        cell, tile = name.split('/')[-2:]
        out = f"{cell}__{tile[:-4]}__height_2m.tif"
        if out in record and (folder / out).exists():
            return out, None
        if not hasattr(local, 'session'):   # one connection pool per worker thread
            local.session = requests.Session()
            local.session.headers['User-Agent'] = AGENT
        a, x0, ytop, keys, fetched, digest = fetch_band(BASE + name, local.session)
        tmp = folder / (out + '.part')
        write_tif(tmp, a, x0, ytop, keys)
        tmp.replace(folder / out)
        src = listing[name]
        return out, dict(source=BASE + name, source_bytes=int(src['size']), source_md5_base64=src['md5Hash'],
                         source_generation=src['generation'], source_updated=src['updated'],
                         band='building_height', overview_pixel_m=PIXEL, shape=list(a.shape), x0=x0, y_top=ytop,
                         bytes_fetched=fetched, source_band_sha256=digest)

    t0, done, got = time.time(), 0, 0
    with ThreadPoolExecutor(workers) as pool:
        for out, rec in pool.map(one, wanted):
            done += 1
            if rec:
                record[out] = rec
                got += rec['bytes_fetched']
                record_path.write_text(json.dumps(record, indent=1, sort_keys=True))
            if done % 10 == 0 or done == len(wanted):
                log(f'  {done}/{len(wanted)} files, {got / 1e6:,.0f} MB fetched in this run ({time.time() - t0:.0f}s)')
    record = {k: record[k] for k in sorted(record)}
    record_path.write_text(json.dumps(record, indent=1, sort_keys=True))
    lines = ['# Google Open Buildings 2.5D Temporal v1, epoch 2023-06-30, WGS 84 / UTM zone 35S.',
             '# Manifests (downloaded whole):'] + [BASE + m for m in MANIFESTS]
    lines += ['# Source rasters. Only the building_height band of the 2 m overview was read from each, by HTTP',
              '# range requests (tools/buildingheights.py fetch); extracts.json records what was read.']
    lines += [record[k]['source'] for k in record]
    (folder / 'urls.txt').write_text('\n'.join(lines) + '\n')
    sums = []
    for f in sorted(folder.iterdir()):
        if f.is_file() and f.name != 'SHA256SUMS' and not f.name.endswith('.part'):
            sums.append(f'{sha256_file(f)}  {f.name}')
    (folder / 'SHA256SUMS').write_text('\n'.join(sums) + '\n')
    total = sum(v['bytes_fetched'] for v in record.values())
    log(f'{len(record)} extracts, {total / 1e6:,.0f} MB read from the source rasters in total')


# ---- per-building statistics ----------------------------------------------------------------------
def zonal(ex0, ey0, ex1, ey1, epoly, n, grid, nodata=NODATA, qs=QUANTILES, chunk=2000000):
    """Statistics of the grid cells whose centre lies inside each polygon (even-odd rule).

    Edges (ex0, ey0)-(ex1, ey1) are in pixel units in which cell (row r, column c) has its centre at
    x = c, y = r. epoly gives each edge's polygon, 0..n-1, sorted ascending. All rings of a polygon,
    holes included, simply contribute their edges. Returns count, mean, max and the quantiles qs,
    each of length n; nan where a polygon holds no valid cell.
    """
    H, W = grid.shape
    cnt = np.zeros(n, dtype=np.int32)
    mean = np.full(n, np.nan, dtype=np.float32)
    top = np.full(n, np.nan, dtype=np.float32)
    quant = np.full((n, len(qs)), np.nan, dtype=np.float32)
    cuts = [0]
    while cuts[-1] < len(epoly):
        nxt = min(len(epoly), cuts[-1] + chunk)
        if nxt < len(epoly):   # never split a polygon between chunks
            nxt = int(np.searchsorted(epoly, epoly[nxt], side='left'))
            if nxt <= cuts[-1]:
                nxt = int(np.searchsorted(epoly, epoly[cuts[-1] + chunk], side='right'))
        cuts.append(nxt)
    for s, e in zip(cuts[:-1], cuts[1:]):
        x0, y0, x1, y1, pid = ex0[s:e], ey0[s:e], ex1[s:e], ey1[s:e], epoly[s:e]
        r0 = np.ceil(np.minimum(y0, y1)).astype(np.int64)
        r1 = np.ceil(np.maximum(y0, y1)).astype(np.int64)   # an edge crosses rows r0 .. r1 - 1
        r0, r1 = np.maximum(r0, 0), np.minimum(r1, H)
        k = np.maximum(r1 - r0, 0)
        keep = np.flatnonzero(k > 0)
        if not len(keep):
            continue
        kk = k[keep]
        ei = np.repeat(keep, kk)
        rows = r0[ei] + (np.arange(len(ei)) - np.repeat(np.cumsum(kk) - kk, kk))
        xc = x0[ei] + (rows - y0[ei]) * (x1[ei] - x0[ei]) / (y1[ei] - y0[ei])
        p = pid[ei]
        order = np.lexsort((xc, rows, p))
        p, rows, xc = p[order], rows[order], xc[order]
        # Crossings of one polygon on one row come in pairs: entering, leaving.
        pa, ra, xa, xb = p[0::2], rows[0::2], xc[0::2], xc[1::2]
        c0 = np.maximum(np.ceil(xa).astype(np.int64), 0)
        c1 = np.minimum(np.ceil(xb).astype(np.int64), W)    # columns c0 .. c1 - 1
        m = np.maximum(c1 - c0, 0)
        ok = m > 0
        if not ok.any():
            continue
        pa, ra, c0, m = pa[ok], ra[ok], c0[ok], m[ok]
        si = np.repeat(np.arange(len(m)), m)
        cols = c0[si] + (np.arange(len(si)) - (np.cumsum(m) - m)[si])
        vals = grid[ra[si], cols]
        pp = pa[si]
        good = vals != nodata
        vals, pp = vals[good], pp[good]
        if not len(vals):
            continue
        order = np.lexsort((vals, pp))
        vals, pp = vals[order], pp[order]
        ids, st, c = np.unique(pp, return_index=True, return_counts=True)
        cnt[ids] = c
        mean[ids] = np.add.reduceat(vals.astype(np.float64), st) / c
        top[ids] = vals[st + c - 1]
        for j, q in enumerate(qs):
            pos = st + q * (c - 1)
            f = np.floor(pos).astype(np.int64)
            g = np.minimum(f + 1, st + c - 1)
            quant[ids, j] = vals[f] + (vals[g] - vals[f]) * (pos - f)
    return cnt, mean, top, quant


def tiles(folder):
    """[(file name, x0, y_top, columns, rows)] of the extracts in a folder, from extracts.json."""
    folder = Path(folder)
    record = json.loads((folder / 'extracts.json').read_bytes())
    out = []
    for name in sorted(record):
        r = record[name]
        if not (folder / name).exists():
            raise SystemExit(f'{folder / name} is listed in extracts.json but missing')
        out.append((name, float(r['x0']), float(r['y_top']), int(r['shape'][1]), int(r['shape'][0])))
    if not out:
        raise SystemExit(f'no height rasters in {folder}')
    return out


def sample(folder, x_dm, y_dm, ring_start, ring_poly, n, log=print):
    """Raster statistics for n polygons given in game decimetres.

    x_dm, y_dm: ring vertices (rings not closed); ring_start: offsets (rings + 1); ring_poly: polygon
    of each ring, ascending. Returns a dict of float32 arrays named in STATS. A polygon is measured in
    the one source raster that gives it the most valid cells (the first by name on a tie), so that
    tile edges and the overlap between neighbouring rasters are handled the same way every run.
    """
    from pyproj import Transformer
    tr = Transformer.from_crs(GAME, CRS, always_xy=True)
    ux, uy = tr.transform(np.asarray(x_dm, dtype=np.float64) / 10.0, np.asarray(y_dm, dtype=np.float64) / 10.0)
    sizes = np.diff(ring_start)
    nxt = np.arange(len(ux)) + 1
    nxt[ring_start[1:] - 1] = ring_start[:-1]
    epoly = np.repeat(np.asarray(ring_poly, dtype=np.int64), sizes)
    if np.any(np.diff(epoly) < 0):
        raise ValueError('rings must be grouped by polygon')
    # Polygon bounding boxes and edge offsets.
    estart = np.searchsorted(epoly, np.arange(n + 1))
    has = estart[1:] > estart[:-1]
    first = np.minimum(estart[:-1], len(ux) - 1)
    bx0 = np.where(has, np.minimum.reduceat(ux, first), np.inf)
    bx1 = np.where(has, np.maximum.reduceat(ux, first), -np.inf)
    by0 = np.where(has, np.minimum.reduceat(uy, first), np.inf)
    by1 = np.where(has, np.maximum.reduceat(uy, first), -np.inf)
    best = {k: np.full(n, np.nan, dtype=np.float32) for k in STATS}
    best['count'] = np.zeros(n, dtype=np.float32)
    t0 = time.time()
    listing = tiles(folder)
    for ti, (name, x0, ytop, cols, rows) in enumerate(listing):
        x1, ybot = x0 + cols * PIXEL, ytop - rows * PIXEL
        sel = np.flatnonzero((bx1 > x0) & (bx0 < x1) & (by1 > ybot) & (by0 < ytop))
        if not len(sel):
            continue
        grid, gx0, gytop, scale = read_tif(Path(folder) / name)
        if (gx0, gytop, scale) != (x0, ytop, PIXEL) or grid.shape != (rows, cols):
            raise SystemExit(f'{name} does not match extracts.json')
        k = estart[sel + 1] - estart[sel]
        ei = np.repeat(estart[sel], k) + (np.arange(int(k.sum())) - np.repeat(np.cumsum(k) - k, k))
        local = np.repeat(np.arange(len(sel)), k)
        ej = nxt[ei]
        cnt, mean, top, quant = zonal((ux[ei] - x0) / PIXEL - 0.5, (ytop - uy[ei]) / PIXEL - 0.5,
                                      (ux[ej] - x0) / PIXEL - 0.5, (ytop - uy[ej]) / PIXEL - 0.5, local, len(sel), grid)
        better = cnt > best['count'][sel]
        idx = sel[better]
        best['count'][idx] = cnt[better]
        best['mean'][idx] = mean[better]
        best['max'][idx] = top[better]
        for j, q in enumerate(QUANTILES):
            best[f'p{int(q * 100)}'][idx] = quant[better, j]
        if (ti + 1) % 40 == 0 or ti + 1 == len(listing):
            log(f'  height rasters {ti + 1}/{len(listing)}: {int((best["count"] > 0).sum()):,} of {n:,} outlines measured '
                f'({time.time() - t0:.0f}s)')
    return best


def source_entry(folder, today):
    """The manifest's `sources` entry for this dataset."""
    folder = Path(folder)
    record = json.loads((folder / 'extracts.json').read_bytes())
    return dict(
        id='heights', data='Google Open Buildings 2.5D Temporal Dataset v1 (building_height, epoch 2023-06-30)',
        use='building heights where OpenStreetMap has no height or storey tag',
        licence='CC BY 4.0 or ODbL 1.0, at the user\'s choice (dual-licensed by Google); used here under ODbL 1.0, '
                'the licence of the tile database, with the attribution both licences require',
        licence_url='https://sites.research.google/gr/open-buildings/temporal/',
        licence_texts=['https://creativecommons.org/licenses/by/4.0/legalcode', 'https://opendatacommons.org/licenses/odbl/1-0/'],
        attribution='Building heights derived from the Open Buildings 2.5D Temporal Dataset © Google (W. Sirko et al., '
                    'High-Resolution Building and Road Detection from Sentinel-2, arXiv:2310.11622, 2023), CC BY 4.0 / ODbL 1.0. '
                    'Contains modified Copernicus Sentinel data (2016-2023) processed by the European Space Agency.',
        notice='Heights in this dataset are model estimates from 10 m satellite imagery, not surveyed. The values were '
               'changed here: summarised per building outline and recalibrated against OpenStreetMap tags. '
               'Not endorsed by Google.',
        url='https://sites.research.google/gr/open-buildings/temporal/',
        distribution=f'gs://{BUCKET}/v1/ (public bucket, read over HTTPS)',
        epoch='2023-06-30', crs=CRS, pixel_m=PIXEL, heights_in_dataset=len(record),
        read='building_height band of the 2 m overview of each source raster, by HTTP range requests',
        bytes_read=sum(v['bytes_fetched'] for v in record.values()),
        files=[dict(name=k, bytes=(folder / k).stat().st_size, sha256=sha256_file(folder / k), source=v['source'],
                    source_bytes=v['source_bytes'], source_md5_base64=v['source_md5_base64'],
                    source_generation=v['source_generation'], source_band_sha256=v['source_band_sha256'])
               for k, v in sorted(record.items())],
        imported=today)


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('command', choices=['fetch', 'info'])
    ap.add_argument('folder')
    ap.add_argument('--boundary', help='overview.json holding the province boundary (fetch)')
    ap.add_argument('--workers', type=int, default=6)
    args = ap.parse_args()
    if args.command == 'fetch':
        if not args.boundary:
            sys.exit('fetch needs --boundary public/map/overview.json')
        fetch(args.folder, args.boundary, args.workers)
    else:
        ts = tiles(args.folder)
        print(len(ts), 'rasters;', sum((Path(args.folder) / t[0]).stat().st_size for t in ts) / 1e6, 'MB on disk')
        a, x0, ytop, scale = read_tif(Path(args.folder) / ts[0][0])
        v = a[a != NODATA]
        print(ts[0][0], a.shape, x0, ytop, scale, 'valid share', round(len(v) / a.size, 4),
              'percentiles 50/90/99/100', np.percentile(v, [50, 90, 99, 100]).round(2) if len(v) else None)
