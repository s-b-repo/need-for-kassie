#!/usr/bin/env python3
"""Height estimator for buildings without a height or storey tag.

Trained on the OpenStreetMap buildings in the import area that do carry `height` or
`building:levels`, and measured by cross-validation on those same buildings. Two splits are
reported: a random 5-fold split, and a spatial split where whole 2 km blocks are held out so
that a building is never predicted from tagged neighbours in its own block.

Features: building type, footprint area and shape, how built-up the surroundings are at two
scales, the typical footprint size nearby, distance to the nearest city/town/suburb place
node, the surface model minus the derived bare earth at the footprint, and the tagged heights
of the nearest tagged buildings.

The model is gradient-boosted trees (scikit-learn HistGradientBoostingRegressor, absolute-error
loss on log height, fixed seed). Its output is an estimate and is stored as such (src 0 or 4).

Tagged buildings are not a random sample: mappers tag towers, malls and landmarks far more often
than houses. Each split is therefore scored twice: once counting every tagged building equally,
and once reweighted so that building type, footprint size and how built-up the surroundings are
occur in the proportions found among the buildings that actually receive an estimate. Training
itself is unweighted: with the weights the model collapsed to one storey for every building,
large sheds included. About two thirds of the "true" heights are storey counts converted to
metres, so the measured error partly reflects that conversion rather than surveyed heights.

Height dataset. Where the importer is given the Open Buildings 2.5D height rasters, every outline
also carries statistics of the raster cells inside it (RASTER). A second model is trained on the
same tagged buildings, in two steps: a monotone calibration curve from the raster's 75th percentile
inside the outline to the tagged height (isotonic regression on log height), then the same trees as
above predicting what is left over from the outline's shape, type and surroundings and the raster
statistics. The tagged-neighbour inputs are left out of that second step: with them the trees
leaned on neighbours and did worse on tall buildings in held-out blocks. The second model is used
for an outline when the raster shows a building there (seen()); otherwise the first model is used.
Both are scored on the same held-out buildings, next to the raster's own value with no model at
all, and by height class, so the gain of each step is on record. The raster is itself a model
output from 10 m satellite imagery, and the tags it is calibrated to are not a survey either.
"""
import numpy as np

FEATURES = ['type', 'log_area', 'compactness', 'vertices', 'rectangularity', 'elongation', 'old_rule',
            'cover_100m', 'cover_500m', 'footprint_scale', 'km_city', 'km_town', 'km_suburb',
            'ndsm', 'ndsm_max', 'ndsm_mean', 'near_log_height', 'near_distance', 'near_count', 'named']
KNN = 8
# Statistics of the height raster inside an outline, in the order of buildingheights.STATS.
RASTER = ['ob_cells', 'ob_mean', 'ob_max', 'ob_p50', 'ob_p75', 'ob_p90']
RAW = 1            # column of RASTER reported as the dataset's own value: the mean of the cells inside the outline
CAL = 4            # column of RASTER the calibration curve is fitted to: the 75th percentile inside the outline
SEEN_CELLS = 1     # the raster must have at least this many valid cells inside the outline
SEEN_MEAN = 1.0    # ... and a mean of at least this many metres, or it shows no building there
H_MIN, H_MAX = 2.4, 230.0   # clamps for heights taken from the height dataset
CLASSES = (('all', 0.0, 1e9), ('under_6m', 0.0, 6.0), ('6_to_12m', 6.0, 12.0), ('12m_or_taller', 12.0, 1e9))


def seen(R):
    """Outlines in which the height raster shows a building: enough valid cells and a mean above SEEN_MEAN."""
    with np.errstate(invalid='ignore'):
        return (R[:, 0] >= SEEN_CELLS) & (R[:, RAW] >= SEEN_MEAN)


def shape_features(polys):
    """area m², perimeter m, compactness, vertices, rectangularity, elongation for shapely polygons in dm."""
    import shapely
    area = shapely.area(polys) / 100.0
    perim = shapely.length(polys) / 10.0
    nvert = shapely.get_num_coordinates(polys) - 1
    env = shapely.oriented_envelope(polys)
    env_area = shapely.area(env) / 100.0
    env_perim = shapely.length(env) / 10.0
    # Sides a, b of the rectangle from its area and perimeter.
    half = env_perim / 2
    disc = np.sqrt(np.maximum(half * half - 4 * env_area, 0))
    long_side = (half + disc) / 2
    short_side = np.maximum((half - disc) / 2, 1e-3)
    with np.errstate(divide='ignore', invalid='ignore'):
        compact = np.where(perim > 0, 4 * np.pi * area / (perim * perim), 0)
        rect = np.where(env_area > 0, area / env_area, 1)
        elong = np.where(long_side > 0, short_side / long_side, 1)
    return area, perim, np.clip(compact, 0, 1), nvert, np.clip(rect, 0, 1), np.clip(elong, 0, 1)


def near_features(x, y, tx, ty, tlog, exclude_self=False):
    """IDW mean log-height of the KNN nearest tagged buildings, distance to the nearest, count in 300 m."""
    from scipy.spatial import cKDTree
    n = len(x)
    if len(tx) == 0:
        return np.full(n, np.nan), np.full(n, np.nan), np.zeros(n)
    tree = cKDTree(np.column_stack([tx, ty]))
    k = min(KNN + (1 if exclude_self else 0), len(tx))
    d, i = tree.query(np.column_stack([x, y]), k=k, distance_upper_bound=3000.0)
    if d.ndim == 1:
        d, i = d[:, None], i[:, None]
    if exclude_self:
        d, i = d[:, 1:], i[:, 1:]
    ok = np.isfinite(d)
    vals = np.where(ok, tlog[np.minimum(i, len(tlog) - 1)], 0.0)
    w = np.where(ok, 1.0 / (d + 15.0), 0.0)
    sw = w.sum(axis=1)
    with np.errstate(invalid='ignore', divide='ignore'):
        mean = np.where(sw > 0, (vals * w).sum(axis=1) / sw, np.nan)
    nearest = np.where(ok[:, 0], d[:, 0], np.nan) if d.shape[1] else np.full(n, np.nan)
    count = (ok & (d <= 300.0)).sum(axis=1).astype(float)
    return mean, nearest, count


def model():
    from sklearn.ensemble import HistGradientBoostingRegressor
    return HistGradientBoostingRegressor(loss='absolute_error', max_iter=300, learning_rate=0.06,
                                         max_leaf_nodes=31, min_samples_leaf=20, l2_regularization=1.0,
                                         categorical_features=[0], random_state=0)


def errors(true, pred, w=None):
    e = np.abs(pred - true)
    if w is None:
        return dict(mae_m=round(float(e.mean()), 2), median_abs_m=round(float(np.median(e)), 2),
                    p90_abs_m=round(float(np.percentile(e, 90)), 2),
                    within_25pct=round(float((e <= 0.25 * true).mean()), 3), n=int(len(true)))
    order = np.argsort(e)
    cw = np.cumsum(w[order]) / w.sum()
    q = lambda p: float(e[order][min(np.searchsorted(cw, p), len(e) - 1)])
    return dict(mae_m=round(float((e * w).sum() / w.sum()), 2), median_abs_m=round(q(0.5), 2), p90_abs_m=round(q(0.9), 2),
                within_25pct=round(float(((e <= 0.25 * true) * w).sum() / w.sum()), 3), n=int(len(true)))


def signed(true, pred, w=None):
    """Mean absolute error, median absolute error and bias (prediction minus tag), optionally weighted."""
    e = pred - true
    out = errors(true, pred, w)
    out['bias_m'] = round(float(e.mean() if w is None else (e * w).sum() / w.sum()), 2)
    return out


def by_class(true, preds, w=None):
    """{method: {class: errors}} for the height classes in CLASSES, classes taken from the tagged height."""
    out = {}
    for name, pred in preds.items():
        rows = {}
        for label, lo, hi in CLASSES:
            sel = (true >= lo) & (true < hi)
            if sel.sum() >= 20:
                rows[label] = signed(true[sel], pred[sel])
        if w is not None:
            rows['all_reweighted_to_untagged_mix'] = signed(true, pred, w)
        out[name] = rows
    return out


class RasterModel:
    """Height from the raster statistics of an outline, calibrated on tagged buildings (see the module text)."""

    def __init__(self, F, R, height):
        from sklearn.isotonic import IsotonicRegression
        ok = seen(R)
        logh = np.log(height[ok])
        self.curve = IsotonicRegression(out_of_bounds='clip').fit(R[ok, CAL].astype(np.float64), logh)
        base = self.curve.predict(R[ok, CAL].astype(np.float64))
        self.trees = model().fit(self.inputs(F[ok], R[ok], base), logh - base)
        self.trained_on = int(ok.sum())

    @staticmethod
    def inputs(F, R, base):
        X = np.column_stack([F, R, base]).astype(np.float32)
        c0 = FEATURES.index('near_log_height')
        X[:, c0:c0 + 3] = np.nan
        return X

    def predict(self, F, R, chunk=500000):
        """Metres, clamped to H_MIN..H_MAX, for rows where seen(R) holds."""
        out = np.empty(len(F))
        for s in range(0, len(F), chunk):
            e = min(len(F), s + chunk)
            base = self.curve.predict(R[s:e, CAL].astype(np.float64))
            out[s:e] = np.exp(base + self.trees.predict(self.inputs(F[s:e], R[s:e], base)))
        return np.clip(out, H_MIN, H_MAX)

    def curve_points(self):
        """The calibration curve as (raster 75th percentile, calibrated metres) pairs, for the record."""
        q = np.array([1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 30, 40, 60, 80, 100], dtype=np.float64)
        return [[float(a), round(float(b), 2)] for a, b in zip(q, np.exp(self.curve.predict(q)))]


def cells(kind, area, cover):
    """Coarse strata (type, footprint size, how built-up) used to reweight the tagged sample."""
    a = np.clip(np.floor(np.log10(np.maximum(area, 1.0)) * 2), 2, 9).astype(np.int64)
    c = np.where(np.isnan(cover), 0, np.digitize(cover, [0.05, 0.15])).astype(np.int64)
    return np.asarray(kind, dtype=np.int64) * 100 + a * 10 + c


def weights(tag_cells, pop_cells):
    """Importance weights that make the tagged buildings resemble the buildings needing an estimate."""
    keys, inv = np.unique(tag_cells, return_inverse=True)
    tag_share = np.bincount(inv) / len(tag_cells)
    pk, pc = np.unique(pop_cells, return_counts=True)
    pop = dict(zip(pk.tolist(), (pc / max(1, len(pop_cells))).tolist()))
    ratio = np.array([pop.get(int(k), 0.0) for k in keys]) / tag_share
    w = np.clip(ratio[inv], 0.02, 50.0)
    return w / w.mean()


def evaluate(F, x, y, height, old, src, w, R=None, log=print):
    """Cross-validate on tagged buildings. F: feature matrix with the three near_* columns unset.

    Returns a report dict. x, y in metres, height in metres, old = the previous rule's estimate,
    w = importance weights (see weights()). 'as_tagged' scores every tagged building equally;
    'reweighted_to_untagged_mix' scores them in the proportions of type, size and surroundings
    found among the buildings that actually receive an estimate.

    R: raster statistics (columns RASTER) or None. With R, each split also reports under
    'height_dataset' the errors by height class of: the estimator alone, the raster's own value
    (its mean inside the outline, clamped, the estimator where the raster shows no building), and
    the calibrated raster model (RasterModel), used where the raster shows a building. All are
    predictions for buildings the models did not see.
    """
    n = len(height)
    logh = np.log(height)
    c0 = FEATURES.index('near_log_height')
    report = {}
    rng = np.random.default_rng(0)
    folds_random = rng.integers(0, 5, n)
    block = (np.floor(x / 2000).astype(np.int64) * 7919 + np.floor(y / 2000).astype(np.int64) * 104729)
    folds_spatial = np.abs(block) % 5
    ok = None if R is None else seen(R)
    for name, folds in (('random_5fold', folds_random), ('spatial_2km_blocks_5fold', folds_spatial)):
        pred = np.empty(n)
        blend = np.zeros(n)
        for f in range(5):
            te = folds == f
            tr = ~te
            Ftr, Fte = F[tr].copy(), F[te].copy()
            a, b, c = near_features(x[tr], y[tr], x[tr], y[tr], logh[tr], exclude_self=True)
            Ftr[:, c0], Ftr[:, c0 + 1], Ftr[:, c0 + 2] = a, b, c
            a, b, c = near_features(x[te], y[te], x[tr], y[tr], logh[tr])
            Fte[:, c0], Fte[:, c0 + 1], Fte[:, c0 + 2] = a, b, c
            m = model().fit(Ftr, logh[tr])
            pred[te] = np.exp(m.predict(Fte))
            if R is not None:
                use = te & ok
                blend[use] = RasterModel(F[tr], R[tr], height[tr]).predict(F[use], R[use])
        pred = np.clip(pred, 2.2, 200.0)
        rep = dict(new=errors(height, pred), old=errors(height, old),
                   reweighted_to_untagged_mix=dict(new=errors(height, pred, w), old=errors(height, old, w)))
        for label, sel in (('height_tag', src == 1), ('levels_tag', src == 2)):
            if sel.sum() >= 50:
                rep[label] = dict(new=errors(height[sel], pred[sel]), old=errors(height[sel], old[sel]))
        big = height >= 12
        if big.sum() >= 50:
            rep['tagged_12m_or_taller'] = dict(new=errors(height[big], pred[big]), old=errors(height[big], old[big]))
        if R is not None:
            raw = np.where(ok, np.clip(np.nan_to_num(R[:, RAW]), H_MIN, H_MAX), pred)
            used = np.where(ok, blend, pred)
            rep['height_dataset'] = dict(
                tagged_buildings=int(n), raster_shows_a_building=int(ok.sum()),
                methods=by_class(height, {'estimator': pred, 'raster_mean_uncalibrated': raw, 'calibrated_raster_model': used}, w),
                where_raster_shows_a_building=by_class(
                    height[ok], {'estimator': pred[ok], 'raster_mean_uncalibrated': raw[ok], 'calibrated_raster_model': used[ok]}),
                where_it_does_not=by_class(height[~ok], {'estimator': pred[~ok]}) if (~ok).sum() >= 20 else None)
            for k, v in rep['height_dataset']['methods'].items():
                log(f"  {name} {k}: " + '; '.join(f"{c} MAE {r['mae_m']} median {r['median_abs_m']} bias {r['bias_m']} (n={r['n']})"
                                                    for c, r in v.items()))
        report[name] = rep
        rw = rep['reweighted_to_untagged_mix']
        log(f"  estimator {name}: MAE {rep['new']['mae_m']} m (old rule {rep['old']['mae_m']} m), "
            f"median {rep['new']['median_abs_m']} m (old {rep['old']['median_abs_m']} m), n={n:,}; reweighted MAE "
            f"{rw['new']['mae_m']} m (old {rw['old']['mae_m']} m), median {rw['new']['median_abs_m']} m (old {rw['old']['median_abs_m']} m)")
    return report


def fit(F, x, y, height):
    """Final model on every tagged building, each counted once."""
    logh = np.log(height)
    F = F.copy()
    c0 = FEATURES.index('near_log_height')
    a, b, c = near_features(x, y, x, y, logh, exclude_self=True)
    F[:, c0], F[:, c0 + 1], F[:, c0 + 2] = a, b, c
    return model().fit(F, logh)


def predict(m, F, x, y, tx, ty, theight, chunk=500000, lo=2.2, hi=200.0):
    """Heights from either model. F may carry the RASTER columns after the FEATURES columns."""
    out = np.empty(len(F))
    c0 = FEATURES.index('near_log_height')
    tlog = np.log(theight)
    for s in range(0, len(F), chunk):
        e = min(len(F), s + chunk)
        Fc = F[s:e].copy()
        a, b, c = near_features(x[s:e], y[s:e], tx, ty, tlog)
        Fc[:, c0], Fc[:, c0 + 1], Fc[:, c0 + 2] = a, b, c
        out[s:e] = np.exp(m.predict(Fc))
    return np.clip(out, lo, hi)
