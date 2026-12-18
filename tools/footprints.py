#!/usr/bin/env python3
"""Read Microsoft GlobalMLBuildingFootprints quadkey files, and Google Open Buildings v3 polygon
files, into compact arrays.

Each .csv.gz member is line-delimited GeoJSON: one Polygon feature per line with the properties
`height` (metres above ground, model estimate from imagery; -1 or null when absent) and
`confidence` (0..1; -1 or null when absent). The files are treated as untrusted data: they are only
parsed as JSON text, nothing in them is executed.

Google Open Buildings v3 files (`<S2 cell>_buildings.csv.gz`) are CSV with the columns latitude,
longitude, area_in_meters, confidence, geometry (WKT) and full_plus_code. They are read the same
way: as text, parsed by shapely's WKT reader, nothing executed. read() and cached() tell the two
apart by their file names.

Used by tools/osm_tiles.py. Run on its own to print a summary:

  python -I tools/footprints.py data/footprints-microsoft
  python -I tools/footprints.py data/footprints-google-open-buildings
"""
import csv, gzip, hashlib, json, sys, time
from pathlib import Path

import numpy as np


def sha256(path, block=1 << 22):
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        while True:
            b = fh.read(block)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def read(folder, bbox, project, min_area=12.0, log=print):
    """Return a dict of arrays for footprints whose first vertex lies inside bbox (w, s, e, n).

    project(lons, lats) -> (x_dm, y_dm) integer decimetres. Only exterior rings are kept.
    xy      int32 (n_vertices, 2), closing vertex dropped
    start   int64 (n + 1) offsets into xy
    height  float32 metres, nan when the dataset has none
    conf    float32, nan when absent
    area    float32 m²
    """
    files = sorted(Path(folder).glob('*.csv.gz'))
    if not files:
        raise SystemExit(f'no footprint files (*.csv.gz) in {folder}')
    if all(f.name.endswith('_buildings.csv.gz') for f in files):
        return read_google(files, bbox, project, min_area, log)
    w, s, e, n = bbox
    xy_parts, counts, heights, confs, areas = [], [], [], [], []
    stats = dict(files=len(files), rows=0, in_bbox=0, small=0, bad=0, holes=0, kept=0)
    t0 = time.time()
    for path in files:
        lons, lats, sizes, hs, cs = [], [], [], [], []
        with gzip.open(path, 'rt', encoding='utf-8') as fh:
            for line in fh:
                stats['rows'] += 1
                # Cheap reject on the first coordinate before parsing the whole feature.
                i = line.find('[[[')
                if i < 0:
                    stats['bad'] += 1
                    continue
                j = line.find(']', i)
                try:
                    lon, lat = line[i + 3:j].split(',')
                    lon, lat = float(lon), float(lat)
                except ValueError:
                    stats['bad'] += 1
                    continue
                if not (w <= lon <= e and s <= lat <= n):
                    continue
                try:
                    o = json.loads(line)
                    g = o['geometry']
                    if g['type'] != 'Polygon':
                        stats['bad'] += 1
                        continue
                    rings = g['coordinates']
                    ring = rings[0]
                    if len(ring) < 4 or len(ring) > 400:
                        stats['bad'] += 1
                        continue
                    p = o.get('properties') or {}
                    h, c = p.get('height'), p.get('confidence')
                    lo = [float(v[0]) for v in ring[:-1]]
                    la = [float(v[1]) for v in ring[:-1]]
                except (ValueError, KeyError, TypeError, IndexError):
                    stats['bad'] += 1
                    continue
                stats['in_bbox'] += 1
                stats['holes'] += len(rings) > 1
                lons += lo
                lats += la
                sizes.append(len(lo))
                hs.append(float(h) if isinstance(h, (int, float)) and 1.0 <= h <= 400 else np.nan)
                cs.append(float(c) if isinstance(c, (int, float)) and 0 <= c <= 1 else np.nan)
        if not sizes:
            log(f'  {path.name}: nothing inside the bounding box')
            continue
        x, y = project(lons, lats)
        sizes = np.asarray(sizes, dtype=np.int64)
        start = np.concatenate([[0], np.cumsum(sizes)])
        # Shoelace area per ring, vectorised with reduceat.
        nxt = np.arange(len(x)) + 1
        nxt[start[1:] - 1] = start[:-1]
        cross = x * y[nxt] - y * x[nxt]
        area = np.abs(np.add.reduceat(cross, start[:-1])) / 200.0
        keep = area >= min_area
        stats['small'] += int((~keep).sum())
        vkeep = np.repeat(keep, sizes)
        xy_parts.append(np.column_stack([x[vkeep], y[vkeep]]).astype(np.int32))
        counts.append(sizes[keep])
        heights.append(np.asarray(hs, dtype=np.float32)[keep])
        confs.append(np.asarray(cs, dtype=np.float32)[keep])
        areas.append(area[keep].astype(np.float32))
        stats['kept'] += int(keep.sum())
        log(f'  {path.name}: {int(keep.sum()):,} footprints kept ({time.time() - t0:.0f}s)')
    counts = np.concatenate(counts)
    out = dict(xy=np.concatenate(xy_parts), start=np.concatenate([[0], np.cumsum(counts)]).astype(np.int64),
               height=np.concatenate(heights), conf=np.concatenate(confs), area=np.concatenate(areas))
    out['stats'] = stats
    return out


def read_google(files, bbox, project, min_area=12.0, log=print):
    """read() for Google Open Buildings v3 polygon files. Heights are not in the dataset (nan);
    conf is Google's detection confidence. A MultiPolygon keeps its largest part; holes are dropped."""
    import shapely
    csv.field_size_limit(1 << 24)
    w, s, e, n = bbox
    xy_parts, counts, confs, areas = [], [], [], []
    stats = dict(files=len(files), rows=0, in_bbox=0, small=0, bad=0, holes=0, kept=0)
    t0 = time.time()

    def flush(wkt, cs):
        if not wkt:
            return
        g = shapely.from_wkt(wkt, on_invalid='ignore')
        multi = shapely.get_type_id(g) == 6
        for i in np.flatnonzero(multi):
            parts = shapely.get_parts(g[i])
            g[i] = max(parts, key=lambda q: q.area) if len(parts) else None
        ok = ~shapely.is_missing(g)
        ok[ok] &= shapely.get_type_id(g[ok]) == 3
        stats['bad'] += int((~ok).sum())
        g, cs = g[ok], np.asarray(cs, dtype=np.float32)[ok]
        stats['holes'] += int((shapely.get_num_interior_rings(g) > 0).sum())
        coords, idx = shapely.get_coordinates(shapely.get_exterior_ring(g), return_index=True)
        last = np.r_[idx[1:] != idx[:-1], True]  # the closing vertex
        coords, idx = coords[~last], idx[~last]
        sizes = np.bincount(idx, minlength=len(g))
        good = (sizes >= 3) & (sizes <= 400)
        stats['bad'] += int((~good).sum())
        vgood = good[idx]
        x, y = project(coords[vgood, 0], coords[vgood, 1])
        sizes = sizes[good].astype(np.int64)
        start = np.concatenate([[0], np.cumsum(sizes)])
        nxt = np.arange(len(x)) + 1
        nxt[start[1:] - 1] = start[:-1]
        cross = x * y[nxt] - y * x[nxt]
        area = np.abs(np.add.reduceat(cross, start[:-1])) / 200.0 if len(sizes) else np.zeros(0)
        keep = area >= min_area
        stats['small'] += int((~keep).sum())
        xy_parts.append(np.column_stack([x[np.repeat(keep, sizes)], y[np.repeat(keep, sizes)]]).astype(np.int32))
        counts.append(sizes[keep])
        confs.append(cs[good][keep])
        areas.append(area[keep].astype(np.float32))
        stats['kept'] += int(keep.sum())

    for path in files:
        wkt, cs = [], []
        with gzip.open(path, 'rt', encoding='utf-8', newline='') as fh:
            head = fh.readline().strip().split(',')
            if head[:5] != ['latitude', 'longitude', 'area_in_meters', 'confidence', 'geometry']:
                raise SystemExit(f'{path.name}: not an Open Buildings v3 polygon file ({head[:5]})')
            for line in fh:
                stats['rows'] += 1
                # Cheap reject on the centre point before parsing the row.
                lat, lon, _ = line.split(',', 2)
                try:
                    lat, lon = float(lat), float(lon)
                except ValueError:
                    stats['bad'] += 1
                    continue
                if not (w <= lon <= e and s <= lat <= n):
                    continue
                try:
                    row = next(csv.reader([line]))
                    c = float(row[3])
                except (ValueError, IndexError, StopIteration, csv.Error):
                    stats['bad'] += 1
                    continue
                stats['in_bbox'] += 1
                wkt.append(row[4])
                cs.append(c if 0 <= c <= 1 else np.nan)
                if len(wkt) >= 200000:
                    flush(wkt, cs)
                    wkt, cs = [], []
        flush(wkt, cs)
        log(f'  {path.name}: {stats["kept"]:,} footprints kept so far ({time.time() - t0:.0f}s)')
    counts = np.concatenate(counts) if counts else np.zeros(0, np.int64)
    out = dict(xy=np.concatenate(xy_parts) if xy_parts else np.zeros((0, 2), np.int32),
               start=np.concatenate([[0], np.cumsum(counts)]).astype(np.int64),
               height=np.full(len(counts), np.nan, dtype=np.float32),
               conf=np.concatenate(confs) if confs else np.zeros(0, np.float32),
               area=np.concatenate(areas) if areas else np.zeros(0, np.float32))
    out['stats'] = stats
    return out


def cached(folder, bbox, project, cache=None, log=print):
    """read(), with an optional .npz cache keyed on the file list, sizes and bounding box."""
    files = sorted(Path(folder).glob('*.csv.gz'))
    key = hashlib.sha256(json.dumps([[f.name, f.stat().st_size] for f in files] + [list(bbox)]).encode()).hexdigest()
    if cache:
        cache = Path(cache).with_name(f'{Path(cache).stem}-{key[:12]}.npz')
    if cache and Path(cache).exists():
        z = np.load(cache, allow_pickle=False)
        if str(z['key']) == key:
            out = {k: z[k] for k in ('xy', 'start', 'height', 'conf', 'area')}
            out['stats'] = json.loads(str(z['stats']))
            log(f'  footprints from cache: {len(out["area"]):,}')
            return out
    out = read(folder, bbox, project, log=log)
    if cache:
        Path(cache).parent.mkdir(parents=True, exist_ok=True)
        np.savez(cache, key=key, stats=json.dumps(out['stats']),
                 **{k: out[k] for k in ('xy', 'start', 'height', 'conf', 'area')})
    return out


if __name__ == '__main__':
    from pyproj import Transformer
    tm = Transformer.from_crs('EPSG:4326', '+proj=tmerc +lat_0=-26 +lon_0=28 +k=1 +x_0=0 +y_0=0 +ellps=WGS84 +units=m',
                              always_xy=True)

    def proj(lons, lats):
        x, y = tm.transform(np.asarray(lons, dtype=float), np.asarray(lats, dtype=float))
        return np.rint(x * 10).astype(np.int64), np.rint(y * 10).astype(np.int64)

    d = read(sys.argv[1], (27.10, -26.95, 29.15, -25.05), proj)
    print(d['stats'])
    h, c = d['height'], d['conf']
    print('with height', int(np.isfinite(h).sum()), 'with confidence', int(np.isfinite(c).sum()))
    if np.isfinite(h).any():
        print('height percentiles 1/10/50/90/99', np.nanpercentile(h, [1, 10, 50, 90, 99]))
    if np.isfinite(c).any():
        print('confidence percentiles 1/5/10/25/50', np.nanpercentile(c, [1, 5, 10, 25, 50]))
    print('area percentiles 1/10/50/90/99', np.percentile(d['area'], [1, 10, 50, 90, 99]))
