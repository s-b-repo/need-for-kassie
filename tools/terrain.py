#!/usr/bin/env python3
"""Approximate bare-earth terrain for Need for Kassie from the Copernicus GLO-30 surface model.

Copernicus DEM GLO-30 is a digital SURFACE model at one arc-second (about 28 m x 31 m here): it
includes buildings, bridges and tree canopy. Driving on it directly would put streets on top of
tower blocks. This module derives an approximation of the ground:

 1. The DSM tiles are mosaicked and resampled bilinearly to a 25 m grid in the game projection.
 2. Cells covered by a large or tall building (footprint grown by 5 m) or lying within 20 m of a
    bridge centreline are discarded as structure.
 3. Around those structures (within 75 m) the remaining cells are replaced by a grey-scale
    morphological closing with a 75 m window (which fills the one- or two-cell pits that radar
    shadow leaves between tall buildings) followed by an opening with a 125 m window (minimum,
    then maximum, over the cells that were kept), blended in over 50 m. An opening is a lower
    envelope that leaves planes untouched and removes bumps narrower than the window, such as
    the DSM bleeding up the sides of buildings into street canyons.
 4. Discarded cells are filled from their surroundings by multi-scale normalised convolution and
    then relaxed towards a harmonic (membrane) surface.
 5. Everything is smoothed with a Gaussian whose radius grows from 30 m in open country to 60 m
    in built-up or wooded cells, which removes the 2-4 m cell-to-cell noise that houses and trees
    put into the DSM.
 6. Every second sample is kept (50 m) and stored in decimetres as little-endian int16.

It is an approximation, not a surveyed terrain model: see MAP.md for the measured differences.

Heights are metres above the EGM2008 geoid as delivered by Copernicus.
"""
import math
from pathlib import Path

import numpy as np

FINE = 25.0     # working cell in metres
STEP = 2        # keep every STEP-th sample: 50 m
SPACING = FINE * STEP
BIG_AREA = 800.0    # m²: footprints this large always count as structure
TALL = 7.5          # m: buildings at least this tall count as structure


def tile_names(lon0, lon1, lat0, lat1):
    out = []
    for la in range(math.floor(lat0), math.floor(lat1) + 1):
        for lo in range(math.floor(lon0), math.floor(lon1) + 1):
            ns = f"{'S' if la < 0 else 'N'}{abs(la):02d}_00"
            ew = f"{'W' if lo < 0 else 'E'}{abs(lo):03d}_00"
            out.append((la, lo, f'Copernicus_DSM_COG_10_{ns}_{ew}_DEM.tif'))
    return out


def load_dsm(folder, lon0, lon1, lat0, lat1):
    """Mosaic of the one-degree tiles covering the box. Returns (array north->south, west lon, north lat, px)."""
    import tifffile
    names = tile_names(lon0, lon1, lat0, lat1)
    las = sorted({n[0] for n in names}, reverse=True)
    los = sorted({n[1] for n in names})
    px = 3600
    mosaic = np.full((len(las) * px, len(los) * px), np.nan, dtype=np.float32)
    used = []
    for la, lo, name in names:
        path = Path(folder) / name
        if not path.exists():
            continue
        with tifffile.TiffFile(path) as tif:
            page = tif.pages[0]
            tie = page.tags['ModelTiepointTag'].value
            scale = page.tags['ModelPixelScaleTag'].value
            # Pixel (0, 0) is the sample at the tile's north-west integer-degree corner.
            if page.shape != (px, px) or abs(tie[3] - lo) > 1e-9 or abs(tie[4] - (la + 1)) > 1e-9 \
                    or abs(scale[0] - 1 / px) > 1e-12:
                raise SystemExit(f'unexpected georeferencing in {name}')
            a = page.asarray()
        r, c = las.index(la) * px, los.index(lo) * px
        mosaic[r:r + px, c:c + px] = a
        used.append(name)
    if not used:
        raise SystemExit(f'no Copernicus DEM tiles found in {folder}')
    return mosaic, float(los[0]), float(las[0] + 1), px, used


def bilinear(grid, r, c):
    """Bilinear sample of grid at fractional row/col arrays (clamped to the edge)."""
    h, w = grid.shape
    r = np.clip(r, 0, h - 1.000001)
    c = np.clip(c, 0, w - 1.000001)
    r0 = np.floor(r).astype(np.intp)
    c0 = np.floor(c).astype(np.intp)
    fr = (r - r0).astype(np.float32)
    fc = (c - c0).astype(np.float32)
    a = grid[r0, c0]
    b = grid[r0, c0 + 1]
    d = grid[r0 + 1, c0]
    e = grid[r0 + 1, c0 + 1]
    return (a * (1 - fc) + b * fc) * (1 - fr) + (d * (1 - fc) + e * fc) * fr


def resample(folder, inverse, x0, y0, cols, rows, log=print):
    """DSM on a FINE grid. Row 0 is the southern edge (y0), column 0 the western edge (x0)."""
    # Geographic extent of the grid, with a margin.
    xs = np.array([x0, x0 + (cols - 1) * FINE])
    ys = np.array([y0, y0 + (rows - 1) * FINE])
    cx, cy = np.meshgrid(np.linspace(xs[0], xs[1], 9), np.linspace(ys[0], ys[1], 9))
    lon, lat = inverse(cx.ravel(), cy.ravel())
    mosaic, west, north, px, used = load_dsm(folder, lon.min() - 0.01, lon.max() + 0.01, lat.min() - 0.01, lat.max() + 0.01)
    bad = ~np.isfinite(mosaic)
    if bad.any():
        # Nearest valid value outside the model (missing tiles, voids).
        from scipy import ndimage
        idx = ndimage.distance_transform_edt(bad, return_distances=False, return_indices=True)
        mosaic = mosaic[tuple(idx)]
    log(f'  DSM mosaic {mosaic.shape[1]}x{mosaic.shape[0]} from {len(used)} tiles, '
        f'{int(bad.sum()):,} void samples filled')
    # Inverse projection on a 500 m lattice, interpolated to every cell (error far below 1 mm).
    lat_step = 20
    lx = np.arange(0, cols + lat_step, lat_step)
    ly = np.arange(0, rows + lat_step, lat_step)
    gx, gy = np.meshgrid(x0 + lx * FINE, y0 + ly * FINE)
    glon, glat = inverse(gx.ravel(), gy.ravel())
    glon = np.asarray(glon).reshape(gx.shape)
    glat = np.asarray(glat).reshape(gx.shape)
    out = np.empty((rows, cols), dtype=np.float32)
    cidx = np.arange(cols) / lat_step
    for r in range(rows):
        f = r / lat_step
        i = int(f)
        t = f - i
        lon_row = np.interp(cidx, np.arange(glon.shape[1]), glon[i] * (1 - t) + glon[i + 1] * t)
        lat_row = np.interp(cidx, np.arange(glat.shape[1]), glat[i] * (1 - t) + glat[i + 1] * t)
        out[r] = bilinear(mosaic, (north - lat_row) * px, (lon_row - west) * px)
    return out, used


def mark_points(mask, x, y, x0, y0):
    """Set mask cells containing the points (metres)."""
    c = np.rint((np.asarray(x) - x0) / FINE).astype(np.intp)
    r = np.rint((np.asarray(y) - y0) / FINE).astype(np.intp)
    ok = (r >= 0) & (r < mask.shape[0]) & (c >= 0) & (c < mask.shape[1])
    mask[r[ok], c[ok]] = True


def mark_polygons(mask, polys, x0, y0, grow=5.0):
    """Set cells whose centre lies inside any polygon (shapely, metres) grown by `grow`."""
    import shapely
    for g in polys:
        bx0, by0, bx1, by1 = g.bounds
        c0 = max(0, int(math.ceil((bx0 - grow - x0) / FINE)))
        c1 = min(mask.shape[1] - 1, int(math.floor((bx1 + grow - x0) / FINE)))
        r0 = max(0, int(math.ceil((by0 - grow - y0) / FINE)))
        r1 = min(mask.shape[0] - 1, int(math.floor((by1 + grow - y0) / FINE)))
        if c1 < c0 or r1 < r0:
            # Smaller than a cell: mark the nearest cell centre.
            p = g.representative_point()
            mark_points(mask, [p.x], [p.y], x0, y0)
            continue
        gx, gy = np.meshgrid(x0 + np.arange(c0, c1 + 1) * FINE, y0 + np.arange(r0, r1 + 1) * FINE)
        inside = shapely.contains_xy(g.buffer(grow) if grow else g, gx, gy)
        mask[r0:r1 + 1, c0:c1 + 1] |= inside


def densify(x, y, step):
    """Points every <= step metres along a polyline (metres)."""
    x = np.asarray(x, dtype=float)
    y = np.asarray(y, dtype=float)
    seg = np.hypot(np.diff(x), np.diff(y))
    n = np.maximum(1, np.ceil(seg / step).astype(int))
    t = np.concatenate([np.arange(k) / k for k in n] + [[0.0]])
    i = np.concatenate([np.full(k, j) for j, k in enumerate(n)] + [[len(x) - 1]])
    j = np.minimum(i + 1, len(x) - 1)
    return x[i] + (x[j] - x[i]) * t, y[i] + (y[j] - y[i]) * t


def bare_earth(dsm, structure, built, log=print):
    """Steps 3-5 of the module docstring. `structure` bool, `built` float 0..1 (cover fraction)."""
    from scipy import ndimage
    valid = ~structure
    near = ndimage.binary_dilation(structure, structure=np.ones((3, 3), bool), iterations=3)
    # Radar shadow between tall buildings leaves pits one or two cells wide: close them first
    # (maximum, then minimum, over a 75 m window of kept cells).
    lo = np.where(valid, dsm, np.float32(-np.inf))
    dil = ndimage.maximum_filter(lo, size=3, mode='nearest')
    del lo
    dil[~np.isfinite(dil)] = np.inf
    closed = ndimage.minimum_filter(dil, size=3, mode='nearest')
    del dil
    # Lower envelope over the kept cells, only used where a structure is near.
    hi = np.where(valid & np.isfinite(closed), closed, np.float32(np.inf))
    del closed
    ero = ndimage.minimum_filter(hi, size=5, mode='nearest')
    del hi
    ero[~np.isfinite(ero)] = -np.inf
    opened = ndimage.maximum_filter(ero, size=5, mode='nearest')
    del ero
    w = ndimage.gaussian_filter(near.astype(np.float32), 2.0, mode='nearest')
    w = np.clip(w * 1.6, 0, 1)
    ok = valid & np.isfinite(opened)
    ground = np.where(ok, dsm * (1 - w) + np.where(np.isfinite(opened), opened, 0) * w, 0).astype(np.float32)
    del opened, w, near
    log(f'  structure cells {int(structure.sum()):,} of {structure.size:,}')
    # Fill discarded cells: normalised convolution at growing scales, coarse scales only where needed.
    filled = ground.copy()
    known = ok.copy()
    wgt = ok.astype(np.float32)
    for sigma in (1.0, 2.0, 4.0, 8.0, 16.0, 32.0, 64.0):
        if known.all():
            break
        num = ndimage.gaussian_filter(ground * wgt, sigma, mode='nearest', truncate=3.0)
        den = ndimage.gaussian_filter(wgt, sigma, mode='nearest', truncate=3.0)
        take = ~known & (den > 0.08)
        filled[take] = num[take] / den[take]
        known |= take
        del num, den
    if not known.all():
        idx = ndimage.distance_transform_edt(~known, return_distances=False, return_indices=True)
        filled = filled[tuple(idx)]
    del ground, wgt, known
    # Relax the filled cells towards a membrane spanning their rim.
    hole = ~ok
    if hole.any():
        kernel = np.array([[0, 1, 0], [1, 0, 1], [0, 1, 0]], dtype=np.float32) / 4
        for _ in range(60):
            avg = ndimage.convolve(filled, kernel, mode='nearest')
            filled[hole] = avg[hole]
        del avg
    # Adaptive smoothing: 30 m in the open, 60 m where built-up or wooded.
    a = ndimage.gaussian_filter(filled, 30.0 / FINE, mode='nearest')
    b = ndimage.gaussian_filter(filled, 60.0 / FINE, mode='nearest')
    t = np.clip(ndimage.gaussian_filter(built.astype(np.float32), 3.0, mode='nearest') * 8.0, 0, 1)
    t = np.maximum(t, ndimage.gaussian_filter(structure.astype(np.float32), 2.0, mode='nearest').clip(0, 1))
    return a * (1 - t) + b * t


class Heights:
    """The 50 m grid as the game uses it: int16 decimetres, rows south->north."""

    def __init__(self, dm, x0, y0):
        self.dm = dm
        self.x0, self.y0 = float(x0), float(y0)
        self.rows, self.cols = dm.shape
        self.m = dm.astype(np.float32) / 10

    def sample(self, x, y):
        """Height in metres at points (metres), on the client's triangulated surface.

        Each cell is split along the diagonal from its south-east to its north-west corner:
        triangle A = SW, SE, NW and triangle B = NE, NW, SE.
        """
        fx = (np.asarray(x, dtype=float) - self.x0) / SPACING
        fy = (np.asarray(y, dtype=float) - self.y0) / SPACING
        fx = np.clip(fx, 0, self.cols - 1.000001)
        fy = np.clip(fy, 0, self.rows - 1.000001)
        i = np.floor(fx).astype(np.intp)
        j = np.floor(fy).astype(np.intp)
        u, v = fx - i, fy - j
        sw, se = self.m[j, i], self.m[j, i + 1]
        nw, ne = self.m[j + 1, i], self.m[j + 1, i + 1]
        low = sw + u * (se - sw) + v * (nw - sw)
        high = ne + (1 - u) * (nw - ne) + (1 - v) * (se - ne)
        return np.where(u + v <= 1, low, high)

    def crop(self, tx0, ty0, tx1, ty1, tile_m=500.0):
        """Sub-grid covering tiles tx0..tx1, ty0..ty1 inclusive (one shared sample on every edge)."""
        per = int(round(tile_m / SPACING))
        c0 = int(round((tx0 * tile_m - self.x0) / SPACING))
        r0 = int(round((ty0 * tile_m - self.y0) / SPACING))
        cols = (tx1 - tx0 + 1) * per + 1
        rows = (ty1 - ty0 + 1) * per + 1
        ri = np.clip(np.arange(r0, r0 + rows), 0, self.rows - 1)
        ci = np.clip(np.arange(c0, c0 + cols), 0, self.cols - 1)
        return Heights(np.ascontiguousarray(self.dm[np.ix_(ri, ci)]), tx0 * tile_m, ty0 * tile_m)


def to_heights(fine, x0, y0):
    dm = np.rint(fine[::STEP, ::STEP] * 10)
    return Heights(np.clip(dm, -32768, 32767).astype('<i2'), x0, y0)
