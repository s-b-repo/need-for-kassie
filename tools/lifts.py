#!/usr/bin/env python3
"""Bridge deck heights for Need for Kassie.

Every road or railway vertex gets a `lift`: metres above the terrain surface of heights.bin.
Most are zero. Lifts are derived, not surveyed: OpenStreetMap records that a way is a bridge and
which `layer` it is on, not how high it is.

Model
  * A grade-separated crossing is a place where a bridge way crosses another road or railway in
    plan without sharing a node. The way with the higher layer (default 1 for bridges) is the
    upper one. Its lift there must exceed the lower way's lift by CLEAR metres. Both sit on the
    same terrain sample, so that difference is the clearance.
  * Along a bridge the deck is the lowest surface that stays above the terrain and above every
    clearance requirement and is otherwise a straight line in absolute elevation between its
    ends: the upper convex hull of those lower bounds, taken chain by chain between deck ends
    and branch points, with branch points balanced so the slopes meeting there cancel. It
    therefore spans dips instead of following them.
  * Bridge ends are raised where a crossing is too close to reach at G_DECK from the ground.
    That lift then decays along every connected carriageway at G_ROAD (railways G_RAIL) with a
    rounded toe, through shared nodes, so a junction node has one lift for all its ways.
  * The two nodes of a lower way either side of a crossing are never raised by a neighbouring
    ramp. Where that conflicts with the decay rule the ramp is steeper; such edges are counted.
  * Tunnels stay at lift zero and do not carry ramps. Their nodes are held at zero, so a bridge
    that runs straight into a tunnel portal cannot be raised there.
  * A road tunnel is drawn at ground level. Where one passes under a road or railway without
    sharing a node, that upper way must clear it like any other crossing. If the upper way is a
    mapped bridge, the tunnel is simply one more way to clear. If it is not (in reality it runs
    on an embankment or on the natural ground above the tunnel), a short deck is assumed on it:
    the stretch over the tunnel's width plus EMB_MARGIN either side is treated as a bridge, with
    the usual ramps. embankment_decks() finds these stretches; solve() is then run on the ways
    with those stretches split off, and the pieces are joined again afterwards. Railway tunnels
    are not drawn at ground level and are not treated this way.
"""
import heapq
import math

import numpy as np

G_ROAD = 0.05     # decay of lift along approaches, metres per metre
G_RAIL = 0.02
G_DECK = 0.025    # deck slope allowed, on top of the terrain chord, before an end is raised
CLEAR = 6.0       # clearance aimed for
CLEAR_MIN = 5.5   # clearance guaranteed
TOE = 1.0         # height over which a ramp toe is rounded
STATION = 15.0    # spacing of deck samples on bridges
DENSE = 18.0      # spacing of vertices on lifted ground-level sections (<= 20 m after rounding)
ROUNDS = 10
EMB_MARGIN = 3.0  # assumed deck beyond each edge of a road tunnel that passes under a way with no bridge tag
EMB_MERGE = 25.0  # assumed decks on one way closer than this are joined
EMB_WIDTH = 8.0   # tunnel width when the caller gives none


def toe(p):
    """Ramp profile with a parabolic toe: slope 0 at the foot, 1 above TOE."""
    p = np.maximum(p, 0.0)
    return np.where(p < TOE, p * p / (2 * TOE), p - TOE / 2)


def solve(ways, heights, log=print):
    """ways: list of dicts with x, y (int decimetre arrays), ids (int64 array), bridge, tunnel,
    rail (bool), level (int), cut (bool array: vertices where the way is cut into pieces).

    Returns (out, stats). out[i] = (x_dm, y_dm, lift_dm, cut) for ways with a non-zero lift.
    """
    import shapely
    n_ways = len(ways)
    lens = np.array([len(w['ids']) for w in ways], dtype=np.int64)
    off = np.concatenate([[0], np.cumsum(lens)])
    ids_all = np.concatenate([w['ids'] for w in ways])
    X = np.concatenate([w['x'] for w in ways]) / 10.0
    Y = np.concatenate([w['y'] for w in ways]) / 10.0
    uniq, nv = np.unique(ids_all, return_inverse=True)
    n_nodes = len(uniq)
    del ids_all, uniq
    wbridge = np.array([w['bridge'] and not w['tunnel'] for w in ways])
    wtunnel = np.array([w['tunnel'] for w in ways])
    wassumed = np.array([bool(w.get('assumed')) for w in ways]) & wbridge   # decks from embankment_decks()
    wrail = np.array([w['rail'] for w in ways])
    wlevel = np.array([w['level'] for w in ways])
    # Edges between consecutive vertices of a way.
    k = np.ones(off[-1], dtype=bool)
    k[off[1:] - 1] = False
    k = np.flatnonzero(k)
    eu, ev = nv[k], nv[k + 1]
    elen = np.hypot(X[k + 1] - X[k], Y[k + 1] - Y[k])
    eway = np.repeat(np.arange(n_ways), lens - 1)
    ebridge, etunnel, erail = wbridge[eway], wtunnel[eway], wrail[eway]
    # Ground-level adjacency for ramp propagation (no bridges, no tunnels).
    op = ~ebridge & ~etunnel
    src = np.concatenate([eu[op], ev[op]])
    dst = np.concatenate([ev[op], eu[op]])
    cost = np.concatenate([elen[op] * np.where(erail[op], G_RAIL, G_ROAD)] * 2)
    order = np.argsort(src, kind='stable')
    src, dst, cost = src[order], dst[order], cost[order]
    ptr = np.searchsorted(src, np.arange(n_nodes + 1))
    del order
    frozen = np.zeros(n_nodes, dtype=bool)
    frozen[np.concatenate([eu[etunnel], ev[etunnel]])] = True
    deg_all = np.bincount(np.concatenate([eu, ev]), minlength=n_nodes)
    deg_bridge = np.bincount(np.concatenate([eu[ebridge], ev[ebridge]]), minlength=n_nodes)

    # ---- deck stations ---------------------------------------------------------------------
    bridges = np.flatnonzero(wbridge)
    st_x, st_y, st_node = [], [], []      # per station
    way_st = {}                            # bridge way -> (station ids, cumulative distance)
    node_station = {}                      # node index -> station id
    for i in bridges:
        a, b = off[i], off[i + 1]
        x, y, nodes = X[a:b], Y[a:b], nv[a:b]
        sids, cum, vpos = [], [0.0], []
        for j in range(len(x)):
            sid = node_station.get(int(nodes[j]))
            if sid is None:
                sid = len(st_x)
                node_station[int(nodes[j])] = sid
                st_x.append(x[j]); st_y.append(y[j]); st_node.append(int(nodes[j]))
            if j:
                seg = math.hypot(x[j] - x[j - 1], y[j] - y[j - 1])
                m = max(1, math.ceil(seg / STATION))
                for q in range(1, m):
                    t = q / m
                    sids.append(len(st_x))
                    st_x.append(x[j - 1] + (x[j] - x[j - 1]) * t)
                    st_y.append(y[j - 1] + (y[j] - y[j - 1]) * t)
                    st_node.append(-1)
                    cum.append(cum[-1] + seg / m)
                cum.append(cum[-1] + seg / m)
            vpos.append(len(sids))
            sids.append(sid)
        way_st[int(i)] = (np.array(sids), np.array(cum), np.array(vpos))
    n_st = len(st_x)
    st_x, st_y, st_node = np.array(st_x), np.array(st_y), np.array(st_node, dtype=np.int64)
    st_real = np.zeros(n_st, dtype=bool)
    for i, (sids, _, _) in way_st.items():
        if not wassumed[i]:
            st_real[sids] = True
    st_T = heights.sample(st_x, st_y) if n_st else np.zeros(0)
    nbr = [[] for _ in range(n_st)]
    for i, (sids, cum, _) in way_st.items():
        for j in range(1, len(sids)):
            d = max(cum[j] - cum[j - 1], 0.05)
            a, b = int(sids[j - 1]), int(sids[j])
            if a != b:
                nbr[a].append((b, d)); nbr[b].append((a, d))
    # Components of the deck graph.
    comp = np.full(n_st, -1, dtype=np.int64)
    comps = []
    for s in range(n_st):
        if comp[s] >= 0:
            continue
        c = len(comps)
        stack, members = [s], []
        comp[s] = c
        while stack:
            u = stack.pop()
            members.append(u)
            for v, _ in nbr[u]:
                if comp[v] < 0:
                    comp[v] = c
                    stack.append(v)
        comps.append(members)
    # A deck end: a node where a non-bridge way connects, or where the deck simply stops.
    terminal = np.zeros(n_st, dtype=bool)
    for s in range(n_st):
        nd = st_node[s]
        if nd >= 0 and (deg_all[nd] > deg_bridge[nd] or len(nbr[s]) <= 1):
            terminal[s] = True
    for members in comps:
        if not terminal[members].any():
            terminal[members[0]] = True

    # Each structure as chains of stations between fixed points (deck ends and branch points).
    comp_chains = []
    for members in comps:
        fixed = {s for s in members if terminal[s] or len(nbr[s]) != 2}
        chains, seen = [], set()
        for f in fixed:
            for v, d in nbr[f]:
                if (f, v) in seen:
                    continue
                sids, cum, prev, cur = [f, v], [0.0, d], f, v
                while cur not in fixed:
                    nxt = [(u, w) for u, w in nbr[cur] if u != prev]
                    if not nxt:     # a doubled edge: stop here, the station keeps its lower bound
                        break
                    prev, cur = cur, nxt[0][0]
                    sids.append(cur); cum.append(cum[-1] + nxt[0][1])
                seen.add((f, v)); seen.add((sids[-1], sids[-2]))
                chains.append((sids, np.array(cum)))
        comp_chains.append((chains, [s for s in fixed if not terminal[s]]))

    def deck_dist(sources):
        """Shortest deck distance from [(station, d0), ...] to every station of the component."""
        dist = {}
        heap = [(d0, s) for s, d0 in sources]
        heapq.heapify(heap)
        while heap:
            d, u = heapq.heappop(heap)
            if u in dist:
                continue
            dist[u] = d
            for v, w in nbr[u]:
                if v not in dist:
                    heapq.heappush(heap, (d + w, v))
        return dist

    # Ramps pass from one end of a deck to the others at the road rate.
    term_links = {}
    for members in comps:
        ts = [s for s in members if terminal[s]]
        if len(ts) < 2:
            continue
        for s in ts:
            d = deck_dist([(s, 0.0)])
            term_links[s] = [(t, d[t]) for t in ts if t != s and t in d]
    st_rail = np.zeros(n_st, dtype=bool)
    for i, (sids, _, _) in way_st.items():
        if wrail[i]:
            st_rail[sids] = True

    # ---- crossings -------------------------------------------------------------------------
    coords = np.column_stack([X, Y])
    lines = shapely.linestrings(coords, indices=np.repeat(np.arange(n_ways), lens))
    tree = shapely.STRtree(lines)
    stats = dict(bridge_ways=int((wbridge & ~wassumed).sum()),
                 bridge_structures=int(sum(1 for members in comps if st_real[members].any())),
                 road_tunnel_ways=int((wtunnel & ~wrail).sum()),
                 same_layer_bridges=0, lower_way_layer_above_bridge=0, over_tunnel=0,
                 bridges_over_road_tunnels=0, embankment_crossings=0)
    crossings = []   # [upper way, s on upper, lower way, s on lower, x, y]
    pairs = tree.query(lines[bridges], predicate='intersects') if len(bridges) else np.zeros((2, 0), int)
    node_sets = {}

    def nodes_of(i):
        s = node_sets.get(i)
        if s is None:
            s = node_sets[i] = set(nv[off[i]:off[i + 1]].tolist())
        return s

    for bi, wi in zip(pairs[0], pairs[1]):
        u, w = int(bridges[bi]), int(wi)
        if u == w:
            continue
        inter = shapely.intersection(lines[u], lines[w])
        pts = [g for g in shapely.get_parts(inter) if g.geom_type == 'Point'] if not inter.is_empty else []
        if not pts:
            continue
        shared = nodes_of(u) & nodes_of(w)
        sx = [(X[off[u] + j], Y[off[u] + j]) for j in range(lens[u]) if int(nv[off[u] + j]) in shared]
        for p in pts:
            if any(math.hypot(p.x - a, p.y - b) < 1.0 for a, b in sx):
                continue
            if wtunnel[w] and wrail[w]:
                stats['over_tunnel'] += 1
                continue
            if wtunnel[w]:
                # A road tunnel is drawn at ground level and is always the lower way.
                stats['embankment_crossings' if wassumed[u] else 'bridges_over_road_tunnels'] += 1
                crossings.append([u, float(shapely.line_locate_point(lines[u], p)),
                                  w, float(shapely.line_locate_point(lines[w], p)), p.x, p.y])
                continue
            lu, lw = wlevel[u], wlevel[w]
            if wbridge[w] and lw > lu:
                continue        # recorded when w is the bridge being examined
            if wbridge[w] and lw == lu:
                stats['same_layer_bridges'] += u < w
                continue
            if not wbridge[w] and lw > lu:
                # The lower way claims a layer above the bridge, but it carries no bridge tag
                # and no lift, so it is drawn at ground level under the deck: the deck must
                # clear it like any other crossing, or its ramp walls the street off.
                stats['lower_way_layer_above_bridge'] += 1
                crossings.append([u, float(shapely.line_locate_point(lines[u], p)),
                                  w, float(shapely.line_locate_point(lines[w], p)), p.x, p.y])
                continue
            crossings.append([u, float(shapely.line_locate_point(lines[u], p)),
                              w, float(shapely.line_locate_point(lines[w], p)), p.x, p.y])
    del tree, pairs
    n_cross = len(crossings)
    log(f'  {stats["bridge_ways"]:,} bridge ways in {stats["bridge_structures"]:,} structures, '
        f'{int(wassumed.sum()):,} assumed decks over road tunnels, {n_cross:,} grade-separated crossings')

    # Pin the lower way's nodes either side of each crossing.
    pinned = np.zeros(n_nodes, dtype=bool)
    way_cum = {}

    def cum_of(i):
        c = way_cum.get(i)
        if c is None:
            a, b = off[i], off[i + 1]
            c = way_cum[i] = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(X[a:b]), np.diff(Y[a:b])))])
        return c

    for u, su, w, sw, px, py in crossings:
        if not wbridge[w]:
            c = cum_of(w)
            j = int(np.clip(np.searchsorted(c, sw, side='right') - 1, 0, len(c) - 2))
            pinned[nv[off[w] + j]] = True
            pinned[nv[off[w] + j + 1]] = True
    # Stations either side of each crossing on the upper deck.
    brackets = []
    for u, su, w, sw, px, py in crossings:
        sids, cum, _ = way_st[u]
        j = int(np.clip(np.searchsorted(cum, su, side='right') - 1, 0, len(cum) - 2))
        brackets.append((int(sids[j]), int(sids[j + 1]), su - cum[j], cum[j + 1] - su))
    cross_T = heights.sample(np.array([c[4] for c in crossings]), np.array([c[5] for c in crossings])) if n_cross else np.zeros(0)
    by_comp = {}
    for ci, (a, b, da, db) in enumerate(brackets):
        by_comp.setdefault(int(comp[a]), []).append(ci)

    lower = np.zeros(n_cross)       # lift of the lower way at each crossing, from the last round
    P = np.zeros(n_nodes)
    st_lift = np.zeros(n_st)

    def ground_profile(i):
        """(distance, lift) samples along a non-bridge way from the node potentials."""
        a, b = off[i], off[i + 1]
        c = cum_of(i)
        p = P[nv[a:b]]
        if not (p > 0).any():
            return c, np.zeros(len(c)), np.arange(len(c))
        g = G_RAIL if wrail[i] else G_ROAD
        ds, ps, vpos = [0.0], [p[0]], [0]
        for j in range(1, len(c)):
            seg = c[j] - c[j - 1]
            if (p[j - 1] > 0 or p[j] > 0) and seg > DENSE:
                m = math.ceil(seg / DENSE)
                for q in range(1, m):
                    s = seg * q / m
                    if abs(p[j] - p[j - 1]) <= g * seg + 1e-6:
                        v = max(p[j - 1] - g * s, p[j] - g * (seg - s), 0.0)
                    else:
                        v = p[j - 1] + (p[j] - p[j - 1]) * q / m
                    ds.append(c[j - 1] + s); ps.append(v)
            vpos.append(len(ds))
            ds.append(c[j]); ps.append(p[j])
        return np.array(ds), toe(np.array(ps)), np.array(vpos)

    def lift_at(i, s):
        if wbridge[i]:
            sids, cum, _ = way_st[i]
            return float(np.interp(s, cum, st_lift[sids]))
        if wtunnel[i]:
            return 0.0
        d, l, _ = ground_profile(i)
        return float(np.interp(s, d, l))

    rounds = 0
    failing = n_cross
    for rounds in range(1, ROUNDS + 1):
        need = lower + CLEAR
        # 1. Lowest lift each deck end can have and still reach its clearances at G_DECK.
        base = {}
        for c, cis in by_comp.items():
            for ci in cis:
                a, b, da, db = brackets[ci]
                d = deck_dist([(a, da), (b, db)])
                for s, ds in d.items():
                    if not terminal[s]:
                        continue
                    rise = cross_T[ci] - st_T[s]
                    v = need[ci] + min(0.0, rise) - G_DECK * ds
                    if s in (a, b):
                        v = max(v, need[ci])
                    if v > base.get(s, 0.0):
                        base[s] = v
        # 2. Ramps: decay along ground-level edges and across decks, never onto pinned nodes.
        P[:] = 0.0
        heap = []
        for s, v in base.items():
            nd = int(st_node[s])
            if v > 0.01 and not frozen[nd]:
                P[nd] = v + TOE / 2
                heap.append((-P[nd], nd))
        heapq.heapify(heap)
        while heap:
            p, u = heapq.heappop(heap)
            p = -p
            if p < P[u] - 1e-9:
                continue
            for e in range(ptr[u], ptr[u + 1]):
                v = dst[e]
                q = p - cost[e]
                if q > P[v] + 1e-6 and q > 0.02 and not pinned[v] and not frozen[v]:
                    P[v] = q
                    heapq.heappush(heap, (-q, int(v)))
            s = node_station.get(u)
            if s is not None and s in term_links:
                g = G_RAIL if st_rail[s] else G_ROAD
                for t, d in term_links[s]:
                    v = int(st_node[t])
                    q = p - g * d
                    if q > P[v] + 1e-6 and q > 0.02 and not pinned[v] and not frozen[v]:
                        P[v] = q
                        heapq.heappush(heap, (-q, v))
        # 3. Decks.
        for c, members in enumerate(comps):
            ob = {s: st_T[s] for s in members}
            for ci in by_comp.get(c, ()):
                a, b, da, db = brackets[ci]
                for s in (a, b):
                    ob[s] = max(ob[s], st_T[s] + need[ci])
            z = {}
            for s in members:
                if terminal[s]:
                    z[s] = st_T[s] if frozen[st_node[s]] else max(ob[s], st_T[s] + float(toe(P[st_node[s]])))
                else:
                    z[s] = ob[s]
            chains, branches = comp_chains[c]
            for it in range(400):
                tangent = {s: [] for s in branches}
                for sids, cum in chains:
                    f0, f1 = sids[0], sids[-1]
                    # Upper hull of (distance, lower bound) with both ends fixed.
                    hull = [(0.0, z[f0])]
                    pts = [(cum[j], ob[sids[j]]) for j in range(1, len(sids) - 1)] + [(cum[-1], z[f1])]
                    for q in pts:
                        while len(hull) >= 2:
                            (x1, y1), (x2, y2) = hull[-2], hull[-1]
                            if (x2 - x1) * (q[1] - y1) - (y2 - y1) * (q[0] - x1) >= 0:
                                hull.pop()
                            else:
                                break
                        hull.append(q)
                    if len(sids) > 2:
                        hx = [h[0] for h in hull]
                        hy = [h[1] for h in hull]
                        vals = np.interp(cum[1:-1], hx, hy)
                        for j in range(1, len(sids) - 1):
                            z[sids[j]] = float(vals[j - 1])
                    if f0 in tangent:
                        tangent[f0].append((max(hull[1][0], 0.05), hull[1][1]))
                    if f1 in tangent:
                        tangent[f1].append((max(cum[-1] - hull[-2][0], 0.05), hull[-2][1]))
                if not branches:
                    break
                change = 0.0
                for s in branches:
                    t = tangent[s]
                    new = max(ob[s], sum(y / d for d, y in t) / sum(1.0 / d for d, y in t))
                    change = max(change, abs(new - z[s]))
                    z[s] = new
                if change < 2e-4:
                    break
            for s in members:
                if terminal[s] and frozen[st_node[s]]:
                    st_lift[s] = 0.0
                elif terminal[s]:   # exactly the value the connecting ways use for this node
                    st_lift[s] = max(float(toe(P[st_node[s]])), ob[s] - st_T[s])
                else:
                    st_lift[s] = max(0.0, z[s] - st_T[s])
        # 4. Check every crossing against what the lower way now does.
        failing = 0
        for ci, (u, su, w, sw, px, py) in enumerate(crossings):
            lo = lift_at(w, sw)
            up = lift_at(u, su)
            if up - lo < CLEAR_MIN + 0.2:
                failing += 1
            if lo > lower[ci] + 1e-3:
                lower[ci] = lo
        log(f'  round {rounds}: {failing:,} crossings below clearance')
        if not failing:
            break

    # ---- output ------------------------------------------------------------------------------
    out = {}
    lifted_nodes = P > 0
    cand = set(int(i) for i in bridges)
    vert_lifted = lifted_nodes[nv]
    cand.update(np.unique(np.repeat(np.arange(n_ways), lens)[vert_lifted]).tolist())
    steep = 0
    max_lift = 0.0
    for i in sorted(cand):
        if wtunnel[i]:
            continue
        w = ways[i]
        a, b = off[i], off[i + 1]
        xd, yd = np.asarray(w['x']), np.asarray(w['y'])
        cutflag = np.asarray(w['cut'], dtype=bool)
        c = cum_of(i)
        if wbridge[i]:
            sids, d, pos = way_st[i]
            l = st_lift[sids]
        else:
            d, l, pos = ground_profile(i)
            g = G_RAIL if wrail[i] else G_ROAD
            p = P[nv[a:b]]
            seg = np.diff(c)
            steep += int((np.abs(np.diff(p)) > g * seg + 0.3).sum())
        if not (l >= 0.05).any():
            continue
        max_lift = max(max_lift, float(l.max()))
        nx, ny, nl, nc = [], [], [], []
        cuts = [0] + [j for j in range(1, len(c) - 1) if cutflag[j]] + [len(c) - 1]
        for s0, s1 in zip(cuts[:-1], cuts[1:]):
            lifted = (l[pos[s0]:pos[s1] + 1] >= 0.05).any()
            for j in range(s0, s1):
                nx.append(int(xd[j])); ny.append(int(yd[j])); nl.append(l[pos[j]] if lifted else 0.0)
                nc.append(bool(cutflag[j]) or j == s0)
                if not lifted:
                    continue
                seg = c[j + 1] - c[j]
                if seg <= 0:
                    continue
                inner = list(range(pos[j] + 1, pos[j + 1]))
                # Bridge stations are at most STATION apart; ground samples at most DENSE apart,
                # but only where the edge itself was lifted. Fill the rest of a lifted section.
                if not inner and seg > DENSE:
                    m = math.ceil(seg / DENSE)
                    stops = [(seg * q / m, 0.0) for q in range(1, m)]
                else:
                    stops = [(d[q] - c[j], l[q]) for q in inner]
                for s, lv in stops:
                    t = s / seg
                    nx.append(int(round(xd[j] + (xd[j + 1] - xd[j]) * t)))
                    ny.append(int(round(yd[j] + (yd[j + 1] - yd[j]) * t)))
                    nl.append(lv); nc.append(False)
        nx.append(int(xd[-1])); ny.append(int(yd[-1])); nl.append(l[pos[-1]] if (l[pos[cuts[-2]]:] >= 0.05).any() else 0.0)
        nc.append(True)
        nl = np.rint(np.array(nl) * 10).astype(np.int64)
        nl[nl < 0] = 0
        out[i] = (np.array(nx, dtype=np.int64), np.array(ny, dtype=np.int64), nl, np.array(nc, dtype=bool))
    # Junction consistency: a node has one lift whichever way reports it.
    stats['bridge_ends_at_tunnel_portals'] = int(sum(1 for s in range(n_st) if terminal[s] and frozen[st_node[s]]))
    stats.update(crossings=n_cross, crossings_below_clearance=int(failing), rounds=rounds,
                 ramp_edges_steeper_than_rule=int(steep), max_lift_m=round(max_lift, 1), lifted_ways=len(out))
    final = []
    for ci, (u, su, w, sw, px, py) in enumerate(crossings):
        final.append((px, py, lift_at(u, su), lift_at(w, sw), u, w))
    over = [f for f in final if wtunnel[f[5]]]
    stats['road_tunnel_crossings_below_clearance'] = int(sum(1 for f in over if f[2] - f[3] < CLEAR_MIN))
    return out, stats, final


def embankment_decks(ways, log=print):
    """Stretches of ways that pass over a road tunnel without a bridge tag and without a shared node.

    ways: as for solve(); a road may carry `width` in metres. Returns {way index: [(s0, s1), ...]} in
    metres along the way, sorted and merged, and the number of crossing points found.
    """
    import shapely
    n = len(ways)
    lens = np.array([len(w['ids']) for w in ways], dtype=np.int64)
    coords = np.column_stack([np.concatenate([w['x'] for w in ways]), np.concatenate([w['y'] for w in ways])]) / 10.0
    lines = shapely.linestrings(coords, indices=np.repeat(np.arange(n), lens))
    tunnels = np.array([i for i, w in enumerate(ways) if w['tunnel'] and not w['rail']], dtype=np.int64)
    if not len(tunnels):
        return {}, 0
    tree = shapely.STRtree(lines)
    pairs = tree.query(lines[tunnels], predicate='intersects')
    spans, found = {}, 0

    def direction(i, s):
        w = ways[i]
        x, y = np.asarray(w['x']) / 10.0, np.asarray(w['y']) / 10.0
        c = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))])
        j = int(np.clip(np.searchsorted(c, s, side='right') - 1, 0, len(c) - 2))
        while j < len(c) - 2 and c[j + 1] - c[j] < 1e-6:
            j += 1
        d = max(c[j + 1] - c[j], 1e-6)
        return (x[j + 1] - x[j]) / d, (y[j + 1] - y[j]) / d, c[-1]

    for ti, wi in zip(pairs[0], pairs[1]):
        t, w = int(tunnels[ti]), int(wi)
        up = ways[w]
        if w == t or up['tunnel'] or up['bridge']:
            continue      # tunnels do not cross over each other here; mapped bridges are handled in solve()
        inter = shapely.intersection(lines[t], lines[w])
        pts = [g for g in shapely.get_parts(inter) if g.geom_type == 'Point'] if not inter.is_empty else []
        if not pts:
            continue
        shared = set(np.asarray(ways[t]['ids']).tolist()) & set(np.asarray(up['ids']).tolist())
        sx = [(up['x'][j] / 10.0, up['y'][j] / 10.0) for j in range(len(up['ids'])) if int(up['ids'][j]) in shared]
        for p in pts:
            if any(math.hypot(p.x - a, p.y - b) < 1.0 for a, b in sx):
                continue
            s = float(shapely.line_locate_point(lines[w], p))
            ux, uy, length = direction(w, s)
            tx, ty, _ = direction(t, float(shapely.line_locate_point(lines[t], p)))
            sin = abs(ux * ty - uy * tx)
            half = min((float(ways[t].get('width') or EMB_WIDTH) / 2 + EMB_MARGIN) / max(sin, 0.35), 40.0)
            spans.setdefault(w, []).append((max(0.0, s - half), min(length, s + half)))
            found += 1
    out = {}
    for w, iv in spans.items():
        iv.sort()
        merged = [list(iv[0])]
        for a, b in iv[1:]:
            if a <= merged[-1][1] + EMB_MERGE:
                merged[-1][1] = max(merged[-1][1], b)
            else:
                merged.append([a, b])
        merged = [(a, b) for a, b in merged if b - a >= 2.0]
        if merged:
            out[w] = merged
    return out, found


def split_decks(ways, spans):
    """Cut the stretches found by embankment_decks() out of their ways as bridge items.

    Returns (items, parts): items is the list for solve(), in which a split way keeps its index for
    its first part and the other parts are appended; parts maps each split way to its part indices
    in order. New vertices are placed on the way and get node numbers of their own.
    """
    items = list(ways)
    parts = {}
    fresh = 1 << 61
    for w in sorted(spans):
        way = ways[w]
        x, y = np.asarray(way['x'], dtype=np.int64), np.asarray(way['y'], dtype=np.int64)
        ids, cut = np.asarray(way['ids'], dtype=np.int64), np.asarray(way['cut'], dtype=bool)
        c = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))]) / 10.0
        # Vertex list with the span ends inserted; `mark` holds the vertex index of every span end.
        vx, vy, vid, vcut, vs = x.tolist(), y.tolist(), ids.tolist(), cut.tolist(), c.tolist()
        marks = []
        for a, b in spans[w]:
            pair = []
            for s in (a, b):
                near = int(np.argmin(np.abs(np.asarray(vs) - s)))
                if abs(vs[near] - s) <= 0.5:
                    pair.append(near)
                    continue
                j = int(np.searchsorted(vs, s))            # insert before vertex j
                t = (s - vs[j - 1]) / (vs[j] - vs[j - 1])
                px = int(round(vx[j - 1] + (vx[j] - vx[j - 1]) * t))
                py = int(round(vy[j - 1] + (vy[j] - vy[j - 1]) * t))
                if (px, py) in ((vx[j - 1], vy[j - 1]), (vx[j], vy[j])):
                    pair.append(j - 1 if (px, py) == (vx[j - 1], vy[j - 1]) else j)
                    continue
                vx.insert(j, px); vy.insert(j, py); vid.insert(j, fresh); vcut.insert(j, False); vs.insert(j, s)
                fresh += 1
                marks = [[m + (m >= j) for m in pr] for pr in marks]
                pair = [m + (m >= j) for m in pair]
                pair.append(j)
            if pair[1] > pair[0]:
                marks.append(pair)
        if not marks:
            continue
        bounds, deck = [0], []
        for a, b in marks:
            a = max(a, bounds[-1])
            if b <= a:
                continue
            if a > bounds[-1]:
                bounds.append(a); deck.append(False)
            bounds.append(b); deck.append(True)
        if not any(deck):
            continue
        if bounds[-1] < len(vx) - 1:
            bounds.append(len(vx) - 1); deck.append(False)
        idx = []
        for k, (a, b) in enumerate(zip(bounds[:-1], bounds[1:])):
            part = dict(way)
            part.update(x=np.array(vx[a:b + 1], dtype=np.int64), y=np.array(vy[a:b + 1], dtype=np.int64),
                        ids=np.array(vid[a:b + 1], dtype=np.int64), cut=np.array(vcut[a:b + 1], dtype=bool))
            if deck[k]:
                part.update(bridge=True, assumed=True)
            if k == 0:
                items[w] = part
                idx.append(w)
            else:
                idx.append(len(items))
                items.append(part)
        parts[w] = idx
    return items, parts


def solve_all(ways, heights, log=print):
    """solve(), with a short deck assumed wherever a road tunnel passes under a way that has no bridge tag.

    Same arguments and results as solve(); way indices in the results are those of `ways`.
    """
    spans, found = embankment_decks(ways, log)
    if not spans:
        out, stats, final = solve(ways, heights, log)
        stats.update(embankment_decks=0, embankment_ways=0)
        return out, stats, final
    items, parts = split_decks(ways, spans)
    log(f'  {found:,} places where a road tunnel passes under a way without a bridge tag: '
        f'{sum(len(v) for v in spans.values()):,} assumed decks on {len(parts):,} ways')
    out, stats, final = solve(items, heights, log)
    origin = {}
    for w, idx in parts.items():
        for i in idx:
            origin[i] = w
    for w, idx in parts.items():
        if not any(i in out for i in idx):
            continue
        xs, ys, ls, cs = [], [], [], []
        for k, i in enumerate(idx):
            if i in out:
                x, y, l, c = (np.asarray(a).tolist() for a in out.pop(i))
            else:   # a part that stays on the ground: zero lift, with a vertex at least every DENSE metres
                it = items[i]
                px, py, pc = np.asarray(it['x']), np.asarray(it['y']), np.asarray(it['cut'], dtype=bool)
                x, y, c = [int(px[0])], [int(py[0])], [bool(pc[0])]
                for j in range(1, len(px)):
                    m = max(1, math.ceil(math.hypot(px[j] - px[j - 1], py[j] - py[j - 1]) / 10.0 / DENSE))
                    for q in range(1, m):
                        x.append(int(round(px[j - 1] + (px[j] - px[j - 1]) * q / m)))
                        y.append(int(round(py[j - 1] + (py[j] - py[j - 1]) * q / m)))
                        c.append(False)
                    x.append(int(px[j])); y.append(int(py[j])); c.append(bool(pc[j]))
                l = [0] * len(x)
            join = bool(items[i]['cut'][0])   # a joint is a cut only if it was one before the split
            if k:
                ls[-1] = max(ls[-1], l[0])
                cs[-1] = join
                x, y, l, c = x[1:], y[1:], l[1:], c[1:]
            xs += x; ys += y; ls += l; cs += c
        cs[0] = cs[-1] = True
        out[w] = (np.array(xs, dtype=np.int64), np.array(ys, dtype=np.int64), np.array(ls, dtype=np.int64),
                  np.array(cs, dtype=bool))
    final = [(px, py, up, lo, origin.get(u, u), origin.get(w, w)) for px, py, up, lo, u, w in final]
    stats.update(embankment_decks=sum(len(v) for v in spans.values()), embankment_ways=len(parts),
                 lifted_ways=len(out))
    return out, stats, final
