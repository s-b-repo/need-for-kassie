#!/usr/bin/env python3
"""Import streets, buildings, land cover and terrain into Need for Kassie map tiles.

Geometry is projected with a Transverse Mercator centred on Gauteng (scale factor 1), so one
game unit is one metre on the ground. Tiles are 500 m squares, quantised to 0.1 m.

  python -I tools/osm_tiles.py data/osm/south-africa.osm.pbf --clip gauteng \
      --dem data/dem-copernicus-glo30 --footprints data/footprints-microsoft \
      --heights data/heights-google-open-buildings --out <staging dir>
  python -I tools/osm_tiles.py data/osm/johannesburg.osm.pbf --bbox 27.98,-26.24,28.09,-26.16

Needs pyosmium, shapely 2, pyproj, numpy; with --dem also tifffile, imagecodecs and scipy; the
height estimator needs scikit-learn. Output:
  index.json     projection, extent, provenance, measured coverage statistics, places
  overview.json  simplified major roads, water and boundary for the province map
  tiles.pack     gzip members, one per tile        tiles.idx.json  byte ranges for the launcher
  heights.bin    approximate bare-earth elevation, 50 m grid, little-endian int16 decimetres

Sources: streets and most buildings (c) OpenStreetMap contributors, ODbL 1.0. Elevation derived
from Copernicus DEM GLO-30. Extra building outlines from Microsoft GlobalMLBuildingFootprints,
CDLA-Permissive-2.0. Building heights, where untagged, from the Google Open Buildings 2.5D Temporal
height raster (--heights), CC BY 4.0 / ODbL 1.0. Downloaded files are only parsed as data, never executed.
"""
import argparse, collections, gzip, hashlib, json, math, pickle, re, sys, time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # sibling modules, also under python -I

import numpy as np
import osmium
import shapely
from pyproj import Transformer
from shapely.geometry import Polygon, box
from shapely.prepared import prep

import buildingheights
import check_map
import footprints
import heightmodel
import lifts
import terrain

TILE = 5000  # decimetres
PROJ = dict(lat0=-26.0, lon0=28.0, k=1.0, a=6378137.0, rf=298.257223563)
GAUTENG = (27.10, -26.95, 29.15, -25.05)

KINDS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
         'living_street', 'service', 'track', 'pedestrian', 'busway', 'raceway']
# Carriageway width in metres when neither width nor lanes is tagged: (one-way, two-way).
DEFAULT_WIDTH = [(11.0, 14.0), (9.0, 12.0), (7.4, 11.0), (7.0, 9.0), (6.5, 7.5), (6.0, 6.5), (5.5, 6.5),
                 (5.0, 5.5), (3.8, 4.5), (3.5, 3.5), (6.0, 6.0), (4.0, 7.0), (10.0, 10.0)]
DEFAULT_SPEED = [120, 100, 60, 60, 60, 60, 60, 30, 20, 40, 10, 60, 250]
LANE = 3.5
F_ONEWAY, F_BRIDGE, F_TUNNEL, F_UNPAVED, F_ROUNDABOUT, F_LIT, F_LINK, F_WIDTH, F_LANES, F_SPEED = (
    1, 2, 4, 8, 16, 32, 64, 128, 256, 512)

BUILDING_TYPES = ['yes', 'house', 'residential', 'apartments', 'commercial', 'retail', 'office',
                  'industrial', 'warehouse', 'school', 'church', 'roof', 'shed', 'garage', 'hut',
                  'hospital', 'hotel', 'university', 'stadium', 'tank', 'tower', 'cooling_tower',
                  'chimney', 'station', 'part']
B_ALIAS = dict(detached='house', semidetached_house='house', bungalow='house', terrace='house',
               static_caravan='hut', cabin='hut', shack='hut', carport='roof', garages='garage',
               farm_auxiliary='shed', hangar='warehouse', supermarket='retail', kiosk='retail',
               college='school', kindergarten='school', chapel='church', mosque='church',
               temple='church', cathedral='church', synagogue='church', dormitory='apartments',
               civic='office', government='office', public='office', train_station='station',
               transportation='station', grandstand='stadium', service='shed', manufacture='industrial')
# Estimated eave height in metres for untagged buildings. Storeys are counted at 3.1 m.
EST = dict(house=3.4, residential=3.6, apartments=12.5, commercial=9.0, retail=6.5, office=14.0,
           industrial=8.0, warehouse=8.5, school=5.0, church=9.0, roof=3.2, shed=2.6, garage=2.8,
           hut=2.4, hospital=14.0, hotel=18.0, university=11.0, stadium=22.0, tank=9.0, tower=40.0,
           cooling_tower=95.0, chimney=60.0, station=8.0, part=9.0)
LEVEL = 3.1
# Building height source codes stored in each record. Codes 0-3 are OpenStreetMap outlines, 4 and 5 outlines
# from the footprint dataset (Microsoft), 6 and 7 from the second footprint dataset (Google Open Buildings),
# added only where neither of the others has a building. Codes 3, 5 and 7 take their height from the height
# dataset (a model with the raster among its inputs, see heightmodel.py); 0, 4 and 6 are estimates made
# without it.
SRC = ['estimate', 'osm_height_tag', 'osm_levels_tag', 'height_dataset', 'footprint_dataset_outline_estimate',
       'footprint_dataset_outline_height_dataset', 'footprint2_dataset_outline_estimate',
       'footprint2_dataset_outline_height_dataset']
# A height or storey tag is not believed when it is out of all proportion (see Importer.clean_tags).
NEEDLE = 10.0            # taller than this many times the side of a square with the same footprint area
SMALL_TYPES = ('house', 'hut', 'shed', 'garage', 'roof')
SMALL_MAX = 25.0         # metres: a building of a small type tagged taller than this ...
SMALL_AREA = 1000.0      # ... on a footprint under this many square metres
TINY_AREA = 150.0        # a footprint under this many square metres tagged above TINY_MAX metres is questioned too,
TINY_MAX = 30.0          # but only when the height raster is there to check it against
TOWER_TYPES = ('tank', 'tower', 'cooling_tower', 'chimney')   # slender by nature: never questioned
CORROBORATE = 0.5        # the tag is kept after all if the height raster's 90th percentile reaches this share of it
MIN_FOOTPRINT = 12.0    # m²: smallest non-OSM footprint added
MIN_CONFIDENCE = 0.5    # footprints carrying a lower detection confidence are left out
MIN_CONFIDENCE_2 = 0.7  # the same for the second footprint dataset, which only fills gaps
NEAR_2 = 20             # dm: a second-dataset outline this close to an OSM or first-dataset building is the same one
AREAS = {'green': 0, 'water': 1, 'parking': 2, 'dump': 3, 'wood': 4, 'pitch': 5, 'sand': 6}
AREA_TAGS = {
    ('leisure', 'park'): 0, ('leisure', 'garden'): 0, ('leisure', 'golf_course'): 0,
    ('leisure', 'nature_reserve'): None, ('landuse', 'grass'): 0, ('landuse', 'recreation_ground'): 0,
    ('landuse', 'meadow'): 0, ('landuse', 'cemetery'): 0, ('landuse', 'village_green'): 0,
    ('natural', 'grassland'): 0, ('natural', 'scrub'): 0, ('natural', 'water'): 1,
    ('landuse', 'reservoir'): 1, ('landuse', 'basin'): 1, ('waterway', 'riverbank'): 1,
    ('amenity', 'parking'): 2, ('landuse', 'landfill'): 3, ('landuse', 'quarry'): 3,
    ('man_made', 'spoil_heap'): 3, ('natural', 'wood'): 4, ('landuse', 'forest'): 4,
    ('leisure', 'pitch'): 5, ('natural', 'sand'): 6, ('natural', 'wetland'): 0,
}
POINTS = {('highway', 'traffic_signals'): 0, ('natural', 'tree'): 1, ('highway', 'street_lamp'): 2,
          ('highway', 'stop'): 3, ('man_made', 'mast'): 4, ('man_made', 'tower'): 4,
          ('amenity', 'fuel'): 5, ('highway', 'bus_stop'): 6, ('amenity', 'taxi'): 6,
          ('highway', 'mini_roundabout'): 7, ('highway', 'speed_camera'): 8,
          ('highway', 'toll_gantry'): 9, ('highway', 'crossing'): 10}
POI_TAGS = {('railway', 'station'): 'station', ('amenity', 'taxi'): 'rank', ('amenity', 'bus_station'): 'rank',
            ('amenity', 'fuel'): 'fuel', ('amenity', 'police'): 'police', ('tourism', 'attraction'): 'sight',
            ('amenity', 'hospital'): 'hospital', ('leisure', 'stadium'): 'stadium', ('aeroway', 'aerodrome'): 'airport',
            ('shop', 'mall'): 'mall', ('amenity', 'university'): 'university'}
PLACES = {'city', 'town', 'suburb', 'village', 'neighbourhood', 'quarter'}
KEYS = ('highway', 'building', 'building:part', 'man_made', 'landuse', 'leisure', 'natural', 'railway',
        'waterway', 'amenity', 'place', 'boundary', 'tourism', 'aeroway', 'shop')


def number(text, unit=1.0):
    m = re.match(r'\s*(-?\d+(?:[.,]\d+)?)\s*(m|ft|\')?', text or '')
    if not m:
        return None
    v = float(m.group(1).replace(',', '.'))
    return v * (0.3048 if m.group(2) in ('ft', "'") else unit)


def old_rule(kind, area, cx, cy):
    """The estimate used before the trained estimator: a constant per type, or by footprint area."""
    base = EST.get(BUILDING_TYPES[kind])
    if base is None:  # building=yes
        base = 2.6 if area < 40 else 3.4 if area < 350 else 5.5 if area < 1500 else 8.5
    spread = (hashlib.blake2s(f'{cx},{cy}'.encode(), digest_size=1).digest()[0] / 255 - 0.5) * 0.24
    return base * (1 + spread)


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        for block in iter(lambda: fh.read(1 << 22), b''):
            h.update(block)
    return h.hexdigest()


class Importer:
    def __init__(self, args):
        self.args = args
        p = PROJ
        self.tm = Transformer.from_crs(
            'EPSG:4326',
            f"+proj=tmerc +lat_0={p['lat0']} +lon_0={p['lon0']} +k={p['k']} +x_0=0 +y_0=0 +ellps=WGS84 +units=m",
            always_xy=True)
        self.bbox = args.bbox or (GAUTENG if args.clip == 'gauteng' else None)
        self.roads, self.buildings, self.parts, self.areas, self.lines = [], [], [], [], []
        self.points, self.places, self.pois, self.ele = [], [], [], []
        self.use = collections.Counter()
        self.boundary = None
        self.osm_time = None

    def inside(self, lon, lat):
        b = self.bbox
        return b is None or (b[0] <= lon <= b[2] and b[1] <= lat <= b[3])

    def project(self, lons, lats):
        x, y = self.tm.transform(np.asarray(lons, dtype=float), np.asarray(lats, dtype=float))
        return np.rint(np.asarray(x) * 10).astype(np.int64), np.rint(np.asarray(y) * 10).astype(np.int64)

    # ---- reading -------------------------------------------------------------------------
    RAW = ('roads', 'buildings', 'parts', 'areas', 'lines', 'points', 'places', 'pois', 'ele', 'use',
           'boundary', 'osm_time')

    def read(self):
        path = self.args.pbf
        cache = None
        if self.args.cache:
            st = Path(path).stat()
            tag = hashlib.sha256(f'{Path(path).name}:{st.st_size}:{self.bbox}:v3'.encode()).hexdigest()[:12]
            cache = Path(self.args.cache) / f'osm-read-{tag}.pkl'
            if cache.exists():   # our own earlier output, not downloaded data
                with open(cache, 'rb') as fh:
                    for k, v in pickle.load(fh).items():
                        setattr(self, k, v)
                print(f'  OSM objects from cache {cache.name}', flush=True)
                return
        self._read(path)
        if cache:
            cache.parent.mkdir(parents=True, exist_ok=True)
            with open(cache, 'wb') as fh:
                pickle.dump({k: getattr(self, k) for k in self.RAW}, fh, protocol=pickle.HIGHEST_PROTOCOL)

    def _read(self, path):
        reader = osmium.io.Reader(path)
        self.osm_time = reader.header().get('osmosis_replication_timestamp') or reader.header().get('timestamp')
        reader.close()
        keys = osmium.filter.KeyFilter(*KEYS)
        fp = osmium.FileProcessor(path).with_locations().with_areas(keys).with_filter(keys)
        n = 0
        for o in fp:
            n += 1
            if n % 500000 == 0:
                print(f'  {n:,} objects, {len(self.roads):,} roads, {len(self.buildings):,} buildings', flush=True)
            try:
                if o.is_node():
                    self.node(o)
                elif o.is_way():
                    self.way(o)
                elif o.is_area():
                    self.area(o)
            except osmium.InvalidLocationError:
                continue

    def node(self, o):
        if not self.inside(o.lon, o.lat):
            return
        tags = o.tags
        for (k, v), t in POINTS.items():
            if tags.get(k) == v:
                extra = number(tags.get('height')) if t == 4 else None
                self.points.append((t, o.lon, o.lat, extra, tags.get('name') if t in (5, 6) else None))
                break
        if 'ele' in tags and (tags.get('natural') in ('peak', 'saddle') or tags.get('man_made') == 'survey_point'):
            e = number(tags.get('ele'))
            if e is not None and 500 < e < 2500:
                self.ele.append((o.lon, o.lat, e, tags.get('natural') or 'survey_point'))
        place = tags.get('place')
        if place in PLACES and 'name' in tags:
            self.places.append((tags['name'], place, o.lon, o.lat, number(tags.get('population')) or 0))
        for (k, v), kind in POI_TAGS.items():
            if tags.get(k) == v and 'name' in tags:
                self.pois.append((tags['name'], kind, o.lon, o.lat))
                break

    def way(self, o):
        tags = o.tags
        h = tags.get('highway')
        rail = tags.get('railway')
        water = tags.get('waterway')
        if not (h or rail in ('rail', 'light_rail', 'narrow_gauge') or water in ('river', 'stream', 'canal', 'drain')):
            return
        nodes = o.nodes
        if len(nodes) < 2:
            return
        if self.bbox:
            # Keep the way when any segment's extent reaches the box. Testing only the first,
            # middle and last node drops a long way that crosses the box between sparse nodes,
            # silently and uncounted, leaving a missing stub at the boundary.
            w, s, e, n = self.bbox
            if not any(min(a.lon, b.lon) <= e and max(a.lon, b.lon) >= w
                       and min(a.lat, b.lat) <= n and max(a.lat, b.lat) >= s
                       for a, b in zip(nodes, nodes[1:])):
                return
        lons = [nd.lon for nd in nodes]
        lats = [nd.lat for nd in nodes]
        if not h or h not in KINDS and not h.endswith('_link'):
            if h:
                return
            kind = 0 if rail else 1
            flags = (F_BRIDGE if tags.get('bridge') not in (None, 'no') else 0) | (
                F_TUNNEL if tags.get('tunnel') not in (None, 'no') else 0)
            if rail and tags.get('service') in ('yard', 'siding', 'spur') and self.args.clip == 'gauteng':
                return
            layer = int(number(tags.get('layer')) or (1 if flags & F_BRIDGE else -1 if flags & F_TUNNEL else 0))
            self.lines.append((kind, flags, lons, lats, [nd.ref for nd in nodes] if rail else None, layer))
            return
        if tags.get('area') == 'yes' or tags.get('access') in ('no',) and h == 'service':
            return
        link = h.endswith('_link')
        base = h[:-5] if link else h
        if base not in KINDS:
            return
        kind = KINDS.index(base)
        if kind == 8 and tags.get('service') in ('driveway', 'drive-through', 'emergency_access'):
            return
        oneway = tags.get('oneway')
        one = oneway in ('yes', '1', 'true', '-1') or base == 'motorway' or tags.get('junction') in ('roundabout', 'circular')
        if oneway == 'no':
            one = False
        flags = (F_ONEWAY if one else 0) | (F_LINK if link else 0)
        if tags.get('bridge') not in (None, 'no'):
            flags |= F_BRIDGE
        if tags.get('tunnel') not in (None, 'no'):
            flags |= F_TUNNEL
        if tags.get('surface') in ('unpaved', 'dirt', 'ground', 'gravel', 'earth', 'sand', 'grass', 'compacted') or (
                kind == 9 and tags.get('surface') not in ('asphalt', 'paved', 'concrete')):
            flags |= F_UNPAVED
        if tags.get('junction') in ('roundabout', 'circular'):
            flags |= F_ROUNDABOUT
        if tags.get('lit') == 'yes':
            flags |= F_LIT
        lanes = number(tags.get('lanes'))
        width = number(tags.get('width'))
        if width and 2 <= width <= 40:
            flags |= F_WIDTH
        elif lanes and 1 <= lanes <= 10:
            width = lanes * LANE + (1.2 if kind <= 1 else 0.4)
            flags |= F_LANES
        else:
            width = DEFAULT_WIDTH[kind][0 if one else 1]
            if link:
                width = min(width, 6.0)
        if not lanes or not 1 <= lanes <= 10:
            lanes = max(1, round(width / LANE)) if kind < 8 else 1
        speed = number(tags.get('maxspeed'))
        if speed and 5 <= speed <= 140:
            flags |= F_SPEED
        else:
            speed = 60 if link else DEFAULT_SPEED[kind]
        layer = int(number(tags.get('layer')) or (1 if flags & F_BRIDGE else -1 if flags & F_TUNNEL else 0))
        name = tags.get('name')
        ref = tags.get('ref')
        label = (ref + ' ' + name) if ref and name and ref not in name else name or ref
        ids = [nd.ref for nd in nodes]
        if oneway == '-1':
            ids.reverse(); lons.reverse(); lats.reverse()
        for i in ids:
            self.use[i] += 1
        self.use[ids[0]] += 1
        self.use[ids[-1]] += 1
        self.roads.append((kind, label, flags, int(round(width * 10)), int(lanes), layer, int(speed), ids, lons, lats))

    def area(self, o):
        tags = o.tags
        if tags.get('ISO3166-2') == 'ZA-GP' and tags.get('boundary') == 'administrative':
            self.boundary = self.rings(o)
            return
        building = tags.get('building')
        part = tags.get('building:part')
        man = tags.get('man_made')
        tower = man if man in ('storage_tank', 'water_tower', 'chimney', 'cooling_tower', 'silo', 'tower', 'gasometer') else None
        if building or (part and part != 'no') or tower:
            rings = self.rings(o, True)
            if not rings:
                return
            kind = building or 'yes'
            if tower:
                kind = {'storage_tank': 'tank', 'silo': 'tank', 'gasometer': 'tank', 'water_tower': 'tower'}.get(tower, tower)
            kind = B_ALIAS.get(kind, kind)
            if part and not building:
                kind = 'part'
            if kind not in BUILDING_TYPES:
                kind = 'yes'
            height = number(tags.get('height')) or number(tags.get('building:height'))
            levels = number(tags.get('building:levels'))
            low = number(tags.get('min_height')) or (number(tags.get('building:min_level')) or 0) * LEVEL
            if not (height and 1 <= height <= 400):
                height = None
            if not (levels and 0 < levels <= 80):
                levels = None
            src = 1 if height else 2 if levels else 0
            # Storeys are turned into metres in prepare_buildings, once the storey height is calibrated.
            rec = (BUILDING_TYPES.index(kind), height, low, src, tags.get('name'), rings, levels,
                   number(tags.get('roof:levels')) or 0)
            (self.parts if kind == 'part' else self.buildings).append(rec)
            return
        for (k, v), t in AREA_TAGS.items():
            if tags.get(k) == v and t is not None:
                if t == 1 and tags.get('water') in ('pool',) or tags.get('intermittent') == 'yes' and t == 1:
                    return
                rings = self.rings(o, True)
                if rings:
                    self.areas.append((t, tags.get('name'), rings))
                return

    def rings(self, o, check=False):
        out = []
        for outer in o.outer_rings():
            pts = [(nd.lon, nd.lat) for nd in outer]
            if len(pts) < 4:
                continue
            if check and self.bbox:
                # Keep the ring when its extent reaches the box. Testing only the first vertex
                # drops a building that straddles the border with its first vertex outside.
                w, s, e, n = self.bbox
                lons = [p[0] for p in pts]
                lats = [p[1] for p in pts]
                if not (min(lons) <= e and max(lons) >= w and min(lats) <= n and max(lats) >= s):
                    continue
            holes = [[(nd.lon, nd.lat) for nd in inner] for inner in o.inner_rings(outer)]
            out.append((pts, [h for h in holes if len(h) >= 4]))
        return out

    # ---- processing ----------------------------------------------------------------------
    def poly(self, ring):
        pts, holes = ring
        x, y = self.project(*zip(*pts))
        shell = np.column_stack([x, y])
        inner = []
        for h in holes:
            hx, hy = self.project(*zip(*h))
            inner.append(np.column_stack([hx, hy]))
        return shell, inner

    def build(self):
        self.t0 = time.time()
        clip = None
        if self.args.clip == 'gauteng':
            if not self.boundary:
                sys.exit('Gauteng boundary relation (ISO3166-2=ZA-GP) not found in this extract.')
            polys = []
            for ring in self.boundary:
                shell, inner = self.poly(ring)
                polys.append(Polygon(shell, inner))
            clip = shapely.union_all(polys).buffer(0)
            shapely.prepare(clip)
            print(f'Gauteng boundary: {clip.area / 1e8:,.0f} km²')
        self.clip_geom = clip
        self.stats = collections.Counter()
        self.km = collections.Counter()
        self.report = {}
        self.prepare_ways()
        self.prepare_buildings()
        self.prepare_footprints()
        self.prepare_areas()
        self.prepare_terrain()
        self.prepare_lifts()
        self.prepare_heights()
        self.make_tiles()

    def tick(self, what):
        print(f'{what} [{time.time() - self.t0:.0f}s]', flush=True)

    # ---- roads and railways ---------------------------------------------------------------
    def prepare_ways(self):
        clip, stats, km = self.clip_geom, self.stats, self.km
        keep = (lambda xs, ys: True) if clip is None else (
            lambda xs, ys, c=clip: bool(shapely.contains_xy(c, xs, ys).any()))
        ways, overview = [], []
        for kind, label, flags, width, lanes, layer, speed, ids, lons, lats in self.roads:
            xs, ys = self.project(lons, lats)
            if not keep(xs, ys):
                continue
            stats['road_ways'] += 1
            stats['road_named'] += bool(label)
            stats['width_tag' if flags & F_WIDTH else 'width_lanes' if flags & F_LANES else 'width_default'] += 1
            stats['speed_tag' if flags & F_SPEED else 'speed_default'] += 1
            length = float(np.hypot(np.diff(xs), np.diff(ys)).sum()) / 10
            km[KINDS[kind]] += length / 1000
            if flags & F_BRIDGE:
                km['bridge'] += length / 1000
            if flags & F_TUNNEL:
                km['tunnel'] += length / 1000
                stats['road_tunnel_ways'] += 1
            if kind <= 3:
                overview.append((kind, label, flags, xs, ys))
            cut = np.fromiter((self.use[i] > 1 for i in ids), dtype=bool, count=len(ids))
            cut[0] = cut[-1] = True
            ways.append(dict(kind=kind, label=label, flags=flags, width=width, lanes=lanes, layer=layer, speed=speed,
                             x=xs, y=ys, osm=np.asarray(ids, dtype=np.int64), cut=cut))
        self.roads = self.use = None
        rails, waters = [], []
        for kind, flags, lons, lats, ids, layer in self.lines:
            xs, ys = self.project(lons, lats)
            if not keep(xs, ys):
                continue
            km['rail' if kind == 0 else 'waterway'] += float(np.hypot(np.diff(xs), np.diff(ys)).sum()) / 1e4
            (rails if kind == 0 else waters).append(dict(kind=kind, flags=flags, layer=layer, x=xs, y=ys,
                                                         osm=None if ids is None else np.asarray(ids, dtype=np.int64)))
        self.lines = None
        self.ways, self.rails, self.waters, self.overview_roads = ways, rails, waters, overview
        self.tick(f'{len(ways):,} roads, {len(rails):,} railways, {len(waters):,} waterways kept')

    # ---- OpenStreetMap buildings ----------------------------------------------------------
    def calibrate_storeys(self):
        """Metres for a storey count, measured on the buildings that carry both tags.

        Returns f(type index, levels) -> metres. One-storey buildings use the median tagged height of
        one-storey buildings in their group; taller ones the group's median metres per storey. A
        group with fewer than 25 such buildings uses all groups together, and failing that the
        former rule of 3.1 m per storey plus 0.6 m.
        """
        groups = dict(house='homes', residential='homes', apartments='homes', hut='homes', hotel='homes',
                      shed='outbuildings', garage='outbuildings', roof='outbuildings',
                      commercial='commercial', retail='commercial', office='commercial', school='commercial',
                      church='commercial', hospital='commercial', university='commercial', station='commercial',
                      industrial='industrial', warehouse='industrial')
        group = [groups.get(t, 'other') for t in BUILDING_TYPES]
        one, per = collections.defaultdict(list), collections.defaultdict(list)
        for rec in list(self.buildings) + list(self.parts):
            kind, height, levels, roof = rec[0], rec[1], rec[6], rec[7]
            if height is None or levels is None or roof or rec[2]:
                continue
            if levels == 1:
                if 2.0 <= height <= 12.0:
                    one[group[kind]].append(height)
            elif levels >= 2 and 2.2 <= height / levels <= 6.0:
                per[group[kind]].append(height / levels)
        all_one = [v for g in one.values() for v in g]
        all_per = [v for g in per.values() for v in g]
        table, report = {}, {}
        for g in sorted(set(group)):
            a = one[g] if len(one[g]) >= 25 else all_one if len(all_one) >= 25 else None
            b = per[g] if len(per[g]) >= 25 else all_per if len(all_per) >= 25 else None
            h1 = float(np.clip(np.median(a), 2.4, 9.0)) if a else LEVEL + 0.6
            hs = float(np.clip(np.median(b), 2.6, 5.0)) if b else LEVEL
            table[g] = (h1, hs)
            report[g] = dict(one_storey_m=round(h1, 2), one_storey_samples=len(one[g]),
                             per_storey_m=round(hs, 2), multi_storey_samples=len(per[g]))
        self.report['storeys'] = dict(
            method='median over buildings in the import window that carry both a height and a building:levels tag',
            former_rule='3.1 m per storey plus 0.6 m', groups=report)
        print('  storey heights:', json.dumps(report), flush=True)

        def metres(kind, levels):
            h1, hs = table[group[kind]]
            return h1 if levels <= 1 else max(h1, levels * hs)
        return metres

    def prepare_buildings(self):
        clip, stats = self.clip_geom, self.stats

        def footprint(ring):
            shell, inner = self.poly(ring)
            if len(shell) < 4:
                return None
            x, y = shell[:-1, 0], shell[:-1, 1]
            area = abs(float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))) / 200
            if area < 2:
                return None
            return shell, inner, area, int(x.mean()), int(y.mean())

        storey = self.calibrate_storeys()
        recs = []   # [kind, height or None, low, src, name, shell, inner, area, cx, cy, is_part]
        for group, is_part in ((self.buildings, False), (self.parts, True)):
            for kind, height, low, src, name, rings, levels, roof in group:
                if src == 2:
                    height = storey(kind, levels) + roof * 2.0
                for ring in rings:
                    f = footprint(ring)
                    if not f:
                        continue
                    shell, inner, area, cx, cy = f
                    if clip is not None and not shapely.contains_xy(clip, cx, cy):
                        continue
                    recs.append([kind, height, low, src, name, shell, inner, area, cx, cy, is_part])
                    stats['parts' if is_part else 'buildings'] += 1
                    if not is_part:
                        stats[('height_est', 'height_tag', 'height_levels')[src]] += 1
        self.buildings = self.parts = None
        polys = np.empty(len(recs), dtype=object)
        for i, r in enumerate(recs):
            try:
                polys[i] = Polygon(r[5], [h for h in r[6] if len(h) >= 4])
            except Exception:
                polys[i] = Polygon(r[5])
        # Where 3D parts exist, draw the parts and drop the enclosing outline.
        dropped = np.zeros(len(recs), dtype=bool)
        by_tile = collections.defaultdict(list)
        part_tiles = collections.defaultdict(list)
        part_outline = {}
        for i, r in enumerate(recs):
            (part_tiles if r[10] else by_tile)[(r[8] // TILE, r[9] // TILE)].append(i)
        for key, parts in part_tiles.items():
            near = [i for dx in (-1, 0, 1) for dy in (-1, 0, 1) for i in by_tile.get((key[0] + dx, key[1] + dy), [])]
            if not near:
                continue
            tree = shapely.STRtree([Polygon(recs[i][5]) for i in near])
            for p in parts:
                c = Polygon(recs[p][5]).representative_point()
                hits = [near[j] for j in tree.query(c, predicate='within')]
                for i in hits:
                    dropped[i] = True
                if hits:   # the outline this part belongs to: a tagged one first, then the smallest
                    part_outline[p] = min(hits, key=lambda i: (recs[i][3] == 0, recs[i][7], i))
        stats['outlines_replaced_by_parts'] = int(dropped.sum())
        self.recs, self.osm_polys, self.dropped, self.part_outline = recs, polys, dropped, part_outline
        self.tick(f'{len(recs):,} OpenStreetMap buildings and parts')

    # ---- extra footprints ------------------------------------------------------------------
    def prepare_footprints(self):
        self.ms = None
        folder = self.args.footprints
        if not folder:
            return
        clip, stats = self.clip_geom, self.stats
        if self.bbox is None:
            sys.exit('--footprints needs --clip or --bbox')
        cache = Path(self.args.cache) / 'footprints.npz' if self.args.cache else None
        raw = footprints.cached(folder, self.bbox, self.project, cache)
        stats['fp_read'] = raw['stats']['in_bbox']
        stats['fp_under_min_area'] = raw['stats']['small']
        osm_tree = shapely.STRtree(self.osm_polys) if len(self.osm_polys) else None
        roads = [w for w in self.ways if not w['flags'] & F_TUNNEL]
        road_lines = shapely.linestrings(np.concatenate([np.column_stack([w['x'], w['y']]) for w in roads]).astype(float),
                                         indices=np.repeat(np.arange(len(roads)), [len(w['x']) for w in roads]))
        # A footprint (shrunk by 0.5 m) must stay this far from a centreline, in decimetres.
        road_thr = np.array([max(3.0, w['width'] / 2 - 10.0) for w in roads])
        road_tree = shapely.STRtree(road_lines)
        ctx = (clip, osm_tree, road_tree, road_lines, road_thr)
        xy, cnt, feats = self.filter_outlines(raw, 'fp_', MIN_CONFIDENCE, ctx)
        origin = np.zeros(len(cnt), dtype=np.int8)
        del raw
        folder2 = getattr(self.args, 'footprints2', None)
        if folder2:
            cache2 = Path(self.args.cache) / 'footprints2.npz' if self.args.cache else None
            raw2 = footprints.cached(folder2, self.bbox, self.project, cache2)
            stats['gp_read'] = raw2['stats']['in_bbox']
            stats['gp_under_min_area'] = raw2['stats']['small']
            gxy, gcnt, gfeats = self.filter_outlines(raw2, 'gp_', MIN_CONFIDENCE_2, ctx)
            del raw2
            near = self.near_outlines(xy, cnt, gxy, gcnt, NEAR_2)
            stats['gp_near_first_dataset'] = int(near.sum())
            gstart = np.concatenate([[0], np.cumsum(gcnt)])
            keepv = np.repeat(~near, gcnt)
            xy = np.concatenate([xy, gxy[keepv]])
            cnt = np.concatenate([cnt, gcnt[~near]])
            feats = np.concatenate([feats, gfeats[~near]])
            origin = np.concatenate([origin, np.ones(int((~near).sum()), dtype=np.int8)])
            del gxy, gstart
            self.tick(f'{int((~near).sum()):,} second-dataset footprints kept of {len(gcnt):,} filtered')
        del osm_tree, road_tree, road_lines
        start = np.concatenate([[0], np.cumsum(cnt)]).astype(np.int64)
        # Tile = the one holding the mean of the outline's vertices, as for OSM buildings.
        mx = (np.add.reduceat(xy[:, 0].astype(np.int64), start[:-1]) // cnt)
        my = (np.add.reduceat(xy[:, 1].astype(np.int64), start[:-1]) // cnt)
        tx, ty = mx // TILE, my // TILE
        order = np.lexsort((ty, tx))
        vidx = np.concatenate([np.arange(start[i], start[i + 1]) for i in order]) if len(order) else np.zeros(0, int)
        self.ms = dict(xy=xy[vidx], start=np.concatenate([[0], np.cumsum(cnt[order])]).astype(np.int64),
                       tx=tx[order], ty=ty[order], cx=feats[order, 0].astype(np.float64), cy=feats[order, 1].astype(np.float64),
                       area=feats[order, 2], perim=feats[order, 3], compact=feats[order, 4], nvert=feats[order, 5],
                       rect=feats[order, 6], elong=feats[order, 7], origin=origin[order])
        stats['fp_added'] = int((origin == 0).sum())
        if folder2:
            stats['gp_added'] = int((origin == 1).sum())
        self.tick(f'{len(cnt):,} extra footprints kept')

    def filter_outlines(self, raw, pre, min_conf, ctx):
        """The checks every extra footprint passes: a valid, simplified outline of at least MIN_FOOTPRINT m²
        and min_conf confidence, inside the boundary, thicker than 1 m, off the carriageways and clear of
        OSM buildings. The first dataset is clear when its outline shrunk by 0.5 m touches none; the second
        only fills gaps, so it must be more than NEAR_2 from any. Returns (xy, counts, features)."""
        clip, osm_tree, road_tree, road_lines, road_thr = ctx
        stats, n = self.stats, len(raw['area'])
        thr_max = float(road_thr.max())
        start, xy = raw['start'], raw['xy']
        out_xy, out_n, feats = [], [], []
        step = 250000
        for s in range(0, n, step):
            e = min(n, s + step)
            a, b = start[s], start[e]
            sizes = np.diff(start[s:e + 1])
            polys = shapely.polygons(shapely.linearrings(xy[a:b].astype(float), indices=np.repeat(np.arange(e - s), sizes)))
            bad = np.flatnonzero(~shapely.is_valid(polys))
            for i in bad:
                parts = [g for g in shapely.get_parts(shapely.make_valid(polys[i])) if g.geom_type == 'Polygon']
                polys[i] = max(parts, key=lambda g: g.area) if parts else None
            stats[pre + 'invalid_repaired'] += len(bad)
            polys = shapely.simplify(polys, 3.0, preserve_topology=True)
            ok = ~shapely.is_missing(polys)
            ok[ok] &= ~shapely.is_empty(polys[ok])
            conf = raw['conf'][s:e]
            low = np.isfinite(conf) & (conf < min_conf)
            stats[pre + 'low_confidence'] += int((ok & low).sum())
            ok &= ~low
            area = np.zeros(e - s)
            area[ok] = shapely.area(polys[ok]) / 100
            small = ok & (area < MIN_FOOTPRINT)
            stats[pre + 'under_min_area'] += int(small.sum())
            ok &= ~small
            cen = np.zeros((e - s, 2))
            cen[ok] = shapely.get_coordinates(shapely.centroid(polys[ok]))
            if clip is not None:
                outside = ok.copy()
                outside[ok] = ~shapely.contains_xy(clip, cen[ok, 0], cen[ok, 1])
                stats[pre + 'outside_boundary'] += int(outside.sum())
                ok &= ~outside
            q = np.flatnonzero(ok)
            shrunk = shapely.buffer(polys[q], -5.0)
            thin = shapely.is_empty(shrunk)
            stats[pre + 'thinner_than_1m'] += int(thin.sum())
            q, shrunk = q[~thin], shrunk[~thin]
            hit = np.zeros(len(q), dtype=bool)
            if osm_tree is not None:
                if pre == 'fp_':
                    pairs = osm_tree.query(shrunk, predicate='intersects')
                else:
                    pairs = osm_tree.query(polys[q], predicate='dwithin', distance=NEAR_2)
                hit[pairs[0]] = True
            stats[pre + 'overlaps_osm_building'] += int(hit.sum())
            pairs = road_tree.query(shrunk, predicate='dwithin', distance=thr_max)
            if len(pairs[0]):
                d = shapely.distance(shrunk[pairs[0]], road_lines[pairs[1]])
                on = np.zeros(len(q), dtype=bool)
                on[pairs[0][d < road_thr[pairs[1]]]] = True
                stats[pre + 'on_carriageway'] += int((on & ~hit).sum())
                hit |= on
            q = q[~hit]
            if not len(q):
                continue
            kept = polys[q]
            coords, idx = shapely.get_coordinates(shapely.get_exterior_ring(kept), return_index=True)
            coords = np.rint(coords).astype(np.int32)
            # Drop each ring's closing vertex and any vertex equal to its predecessor after rounding.
            first = np.r_[True, idx[1:] != idx[:-1]]
            last = np.r_[idx[1:] != idx[:-1], True]
            same = np.r_[False, (coords[1:] == coords[:-1]).all(axis=1)] & ~first
            keepv = ~last & ~same
            cnt = np.bincount(idx[keepv], minlength=len(q))
            good = cnt >= 3
            stats[pre + 'degenerate'] += int((~good).sum())
            keepv &= good[idx]
            out_xy.append(coords[keepv])
            out_n.append(cnt[good])
            kept = kept[good]
            f = heightmodel.shape_features(kept)
            c = cen[q[good]]
            feats.append(np.column_stack([c[:, 0], c[:, 1], *f]).astype(np.float32))
            print(f'  {pre}footprints {e:,}/{n:,}: {sum(len(x) for x in out_n):,} kept', flush=True)
        if not out_n:
            return np.zeros((0, 2), np.int32), np.zeros(0, np.int64), np.zeros((0, 8), np.float32)
        return np.concatenate(out_xy), np.concatenate(out_n).astype(np.int64), np.concatenate(feats)

    def near_outlines(self, xy, cnt, gxy, gcnt, dist):
        """For every outline of the second set, whether an outline of the first lies within dist (dm).
        Worked through tile by tile, the first set's outlines in the 3 x 3 tiles around each, so the
        whole first set is never held as geometry at once."""
        def tiles(xy, cnt):
            start = np.concatenate([[0], np.cumsum(cnt)]).astype(np.int64)
            if not len(cnt):
                return start, np.zeros(0, np.int64), np.zeros(0, np.int64)
            mx = np.add.reduceat(xy[:, 0].astype(np.int64), start[:-1]) // cnt
            my = np.add.reduceat(xy[:, 1].astype(np.int64), start[:-1]) // cnt
            return start, mx // TILE, my // TILE
        fs, ftx, fty = tiles(xy, cnt)
        gs, gtx, gty = tiles(gxy, gcnt)
        first = collections.defaultdict(list)
        for i, k in enumerate(zip(ftx.tolist(), fty.tolist())):
            first[k].append(i)
        second = collections.defaultdict(list)
        for i, k in enumerate(zip(gtx.tolist(), gty.tolist())):
            second[k].append(i)
        def polys(x, start, ids):
            ids = np.asarray(ids, dtype=np.int64)
            sizes = start[ids + 1] - start[ids]
            v = np.concatenate([np.arange(start[i], start[i + 1]) for i in ids])
            return shapely.polygons(shapely.linearrings(x[v].astype(float), indices=np.repeat(np.arange(len(ids)), sizes)))
        made = collections.OrderedDict()
        def tile_polys(k):
            if k in made:
                made.move_to_end(k)
                return made[k]
            p = polys(xy, fs, first[k]) if k in first else np.zeros(0, dtype=object)
            made[k] = p
            while len(made) > 3000:
                made.popitem(last=False)
            return p
        near = np.zeros(len(gcnt), dtype=bool)
        for n, k in enumerate(sorted(second)):
            ids = np.asarray(second[k])
            around = [tile_polys((k[0] + dx, k[1] + dy)) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
            around = np.concatenate([a for a in around if len(a)]) if any(len(a) for a in around) else []
            if not len(around):
                continue
            tree = shapely.STRtree(around)
            hit = tree.query(polys(gxy, gs, ids), predicate='dwithin', distance=dist)[0]
            near[ids[np.unique(hit)]] = True
            if n % 5000 == 0:
                print(f'  second dataset against the first: {n:,}/{len(second):,} tiles', flush=True)
        return near

    # ---- land cover -------------------------------------------------------------------------
    def prepare_areas(self):
        clip, stats = self.clip_geom, self.stats
        geoms = []
        for kind, name, rings in self.areas:
            for ring in rings:
                shell, inner = self.poly(ring)
                try:
                    g = Polygon(shell, inner).buffer(0).simplify(4)
                except Exception:
                    continue
                if g.is_empty or g.area < 40000:  # under 400 m²
                    continue
                if clip is not None and not clip.intersects(g):
                    continue
                stats['areas'] += 1
                geoms.append((kind, g))
        self.areas = None
        self.area_geoms = geoms
        self.tick(f'{len(geoms):,} land-cover polygons')

    # ---- terrain ----------------------------------------------------------------------------
    def prepare_terrain(self):
        self.heights = None
        self.grid_feats = None
        folder = self.args.dem
        ways = self.ways + self.rails
        x0 = min(int(w['x'].min()) for w in ways + self.waters)
        x1 = max(int(w['x'].max()) for w in ways + self.waters)
        y0 = min(int(w['y'].min()) for w in ways + self.waters)
        y1 = max(int(w['y'].max()) for w in ways + self.waters)
        boxes = [g.bounds for _, g in self.area_geoms]
        if self.clip_geom is not None:
            boxes.append(self.clip_geom.bounds)
        # Buildings and extra footprints can reach beyond the roads and waterways. Their cover
        # cells and estimator features are sampled from this grid, so it must contain them too.
        if self.recs:
            cx = np.fromiter((r[8] for r in self.recs), dtype=np.int64)
            cy = np.fromiter((r[9] for r in self.recs), dtype=np.int64)
            boxes.append((int(cx.min()), int(cy.min()), int(cx.max()), int(cy.max())))
        if self.ms is not None and len(self.ms['cx']):
            boxes.append((int(self.ms['cx'].min()), int(self.ms['cy'].min()),
                          int(self.ms['cx'].max()), int(self.ms['cy'].max())))
        for b in boxes:
            x0, y0, x1, y1 = min(x0, b[0]), min(y0, b[1]), max(x1, b[2]), max(y1, b[3])
        pad = 2
        tx0, ty0 = int(x0 // TILE) - pad, int(y0 // TILE) - pad
        tx1, ty1 = int(x1 // TILE) + pad, int(y1 // TILE) + pad
        gx0, gy0 = tx0 * TILE / 10.0, ty0 * TILE / 10.0
        cols50 = (tx1 - tx0 + 1) * 10 + 1
        rows50 = (ty1 - ty0 + 1) * 10 + 1
        if not folder:
            self.flat = terrain.Heights(np.zeros((rows50, cols50), dtype='<i2'), gx0, gy0)
            return
        from scipy import ndimage
        F = terrain.FINE
        cols, rows = (cols50 - 1) * terrain.STEP + 1, (rows50 - 1) * terrain.STEP + 1
        inverse = lambda x, y: self.tm.transform(x, y, direction='INVERSE')
        dsm, used = terrain.resample(folder, inverse, gx0, gy0, cols, rows)
        self.dem_files = used
        self.tick(f'surface model resampled to {cols}x{rows} cells of {F:.0f} m')
        # Structures: large or tall buildings and bridges.
        structure = np.zeros((rows, cols), dtype=bool)
        cover = np.zeros((rows, cols), dtype=np.float32)
        scale2 = np.zeros((rows, cols), dtype=np.float32)
        big = []
        recs = self.recs
        if recs:
            area = np.array([r[7] for r in recs])
            cx = np.array([r[8] for r in recs]) / 10.0
            cy = np.array([r[9] for r in recs]) / 10.0
            for i, r in enumerate(recs):
                h = r[1] if r[1] is not None else old_rule(r[0], r[7], r[8], r[9])
                if r[7] >= terrain.BIG_AREA or h >= terrain.TALL:
                    big.append(shapely.transform(self.osm_polys[i], lambda c: c / 10.0))
            self._cell_add(cover, scale2, cx, cy, area, gx0, gy0)
        ms = self.ms
        if ms is not None:
            self._cell_add(cover, scale2, ms['cx'] / 10.0, ms['cy'] / 10.0, ms['area'], gx0, gy0)
            for i in np.flatnonzero(ms['area'] >= terrain.BIG_AREA):
                big.append(Polygon(ms['xy'][ms['start'][i]:ms['start'][i + 1]] / 10.0))
        terrain.mark_polygons(structure, big, gx0, gy0, grow=5.0)
        n_big = len(big)
        del big
        bridge = np.zeros((rows, cols), dtype=bool)
        for w in ways:
            if w['flags'] & F_BRIDGE:
                px, py = terrain.densify(w['x'] / 10.0, w['y'] / 10.0, 10.0)
                terrain.mark_points(bridge, px, py, gx0, gy0)
        structure |= ndimage.binary_dilation(bridge, structure=np.ones((3, 3), bool))
        del bridge
        # Woodland counts as "rough" for the smoothing radius.
        rough = np.clip(cover / (F * F), 0, 1)
        woods = [shapely.transform(g, lambda c: c / 10.0) for kind, g in self.area_geoms if kind == 4]
        woods = [p for g in woods for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
        wood = np.zeros((rows, cols), dtype=bool)
        terrain.mark_polygons(wood, woods, gx0, gy0, grow=0.0)
        rough = np.maximum(rough, wood.astype(np.float32) * 0.5)
        del wood, woods
        self.tick(f'{n_big:,} large or tall buildings and the bridges masked as structure')
        ground = terrain.bare_earth(dsm, structure, rough)
        self.tick('bare-earth surface derived')
        raw50 = terrain.to_heights(dsm, gx0, gy0)
        self.heights = terrain.to_heights(ground, gx0, gy0)
        if self.args.debug:
            Path(self.args.debug).mkdir(parents=True, exist_ok=True)
            np.savez(Path(self.args.debug) / 'terrain-debug.npz', dsm=dsm, ground=ground, structure=structure,
                     rough=rough, x0=gx0, y0=gy0)
        diff = dsm - ground
        self.report['terrain'] = self.terrain_report(raw50, diff, structure, rough)
        # Grids sampled by the height estimator.
        cov = np.clip(cover / (F * F), 0, 1)
        g = dict(cover_100m=ndimage.gaussian_filter(cov, 4.0, mode='nearest'),
                 cover_500m=ndimage.gaussian_filter(cov, 20.0, mode='nearest'),
                 ndsm=diff, ndsm_max=ndimage.maximum_filter(diff, size=3, mode='nearest'),
                 ndsm_mean=ndimage.uniform_filter(diff, size=5, mode='nearest'))
        num = ndimage.gaussian_filter(scale2, 10.0, mode='nearest')
        den = ndimage.gaussian_filter(cover, 10.0, mode='nearest')
        with np.errstate(divide='ignore', invalid='ignore'):
            g['footprint_scale'] = np.where(den > 1e-3, np.log10(np.maximum(num / np.maximum(den, 1e-3), 1.0)), np.nan).astype(np.float32)
        del cov, num, den, scale2, cover, dsm, ground, structure, rough
        self.grid = (g, gx0, gy0)

    @staticmethod
    def _cell_add(cover, scale2, x, y, area, gx0, gy0):
        c = np.rint((x - gx0) / terrain.FINE).astype(np.intp)
        r = np.rint((y - gy0) / terrain.FINE).astype(np.intp)
        ok = (r >= 0) & (r < cover.shape[0]) & (c >= 0) & (c < cover.shape[1])
        np.add.at(cover, (r[ok], c[ok]), area[ok])
        np.add.at(scale2, (r[ok], c[ok]), (area[ok].astype(np.float64) ** 2).astype(np.float32))

    def grid_sample(self, x_m, y_m):
        """Estimator grid features at points in metres: dict name -> array."""
        g, gx0, gy0 = self.grid
        any_grid = next(iter(g.values()))
        c = np.clip(np.rint((x_m - gx0) / terrain.FINE).astype(np.intp), 0, any_grid.shape[1] - 1)
        r = np.clip(np.rint((y_m - gy0) / terrain.FINE).astype(np.intp), 0, any_grid.shape[0] - 1)
        return {k: v[r, c] for k, v in g.items()}

    def terrain_report(self, raw50, diff, structure, rough):
        """Measured properties of the derived surface, for index.json and MAP.md."""
        H = self.heights
        rep = dict(cells_structure_pct=round(float(structure.mean()) * 100, 3))
        d = diff[~structure]
        rep['surface_minus_ground_m'] = dict(
            open_cells=dict(mean=round(float(d.mean()), 2), p05=round(float(np.percentile(d[::7], 5)), 2),
                            p95=round(float(np.percentile(d[::7], 95)), 2)),
            structure_cells=dict(mean=round(float(diff[structure].mean()), 2),
                                 p95=round(float(np.percentile(diff[structure], 95)), 2),
                                 max=round(float(diff[structure].max()), 1)) if structure.any() else None)
        # Road grades: terrain sampled every 50 m along every surface road.
        g50 = {'ground': [], 'surface': []}
        g100 = {'ground': [], 'surface': []}
        steep_ways = 0
        for w in self.ways:
            if w['flags'] & (F_BRIDGE | F_TUNNEL):
                continue
            x, y = w['x'] / 10.0, w['y'] / 10.0
            c = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))])
            if c[-1] < 100:
                continue
            s = np.arange(0.0, c[-1], 50.0)
            px, py = np.interp(s, c, x), np.interp(s, c, y)
            for name, src in (('ground', H), ('surface', raw50)):
                z = src.sample(px, py)
                g50[name].append(np.abs(np.diff(z)) / 50.0)
                if len(z) > 2:
                    a = np.abs(z[2:] - z[:-2]) / 100.0
                    g100[name].append(a)
                    if name == 'ground' and (a > 0.15).any():
                        steep_ways += 1
        for name in ('ground', 'surface'):
            a = np.concatenate(g50[name]) * 100
            b = np.concatenate(g100[name]) * 100
            rep[f'road_grade_pct_{name}'] = dict(
                samples=int(len(a)), median_50m=round(float(np.median(a)), 2), p99_50m=round(float(np.percentile(a, 99)), 2),
                max_50m=round(float(a.max()), 1), p99_100m=round(float(np.percentile(b, 99)), 2),
                max_100m=round(float(b.max()), 1), share_over_15pct_100m=round(float((b > 15).mean()), 6))
        rep['road_ways_with_over_15pct_100m'] = steep_ways
        # Independent spot heights: OSM peaks and survey points carrying an `ele` tag.
        if self.ele:
            lon, lat, e, kind = zip(*self.ele)
            x, y = self.tm.transform(np.array(lon), np.array(lat))
            inside = np.ones(len(x), bool) if self.clip_geom is None else shapely.contains_xy(self.clip_geom, x * 10, y * 10)
            if inside.sum() >= 5:
                e = np.array(e)[inside]
                dg = H.sample(x[inside], y[inside]) - e
                ds = raw50.sample(x[inside], y[inside]) - e
                rep['osm_ele_tags'] = dict(
                    n=int(inside.sum()), kinds=dict(collections.Counter(np.array(kind)[inside].tolist())),
                    ground_minus_tag_m=dict(median=round(float(np.median(dg)), 2), mean_abs=round(float(np.abs(dg).mean()), 2),
                                            p90_abs=round(float(np.percentile(np.abs(dg), 90)), 2)),
                    surface_minus_tag_m=dict(median=round(float(np.median(ds)), 2), mean_abs=round(float(np.abs(ds).mean()), 2),
                                             p90_abs=round(float(np.percentile(np.abs(ds), 90)), 2)))
        print(json.dumps(rep, indent=1), flush=True)
        return rep

    # ---- bridge decks -----------------------------------------------------------------------
    def prepare_lifts(self):
        H = self.heights or self.flat
        cut_keys = []
        key = lambda x, y: -(1 + (x + (1 << 24)) * (1 << 26) + (y + (1 << 24)))
        items = []
        for w in self.ways:
            # Piece ends are matched by position in the game, so they are matched by position here.
            k = key(w['x'], w['y'])
            ids = np.where(w['cut'], k, w['osm'])
            cut_keys.append(k[w['cut']])
            items.append(dict(x=w['x'], y=w['y'], ids=ids, bridge=bool(w['flags'] & F_BRIDGE), tunnel=bool(w['flags'] & F_TUNNEL),
                              rail=False, level=w['layer'], cut=w['cut'], width=w['width'] / 10.0))
        cut_keys = np.unique(np.concatenate(cut_keys)) if cut_keys else np.zeros(0, np.int64)
        rail_keys = [key(w['x'], w['y']) for w in self.rails]
        on_road = np.isin(np.concatenate(rail_keys), cut_keys) if rail_keys else np.zeros(0, bool)
        at = 0
        for w, k in zip(self.rails, rail_keys):
            ids = np.where(on_road[at:at + len(k)], k, w['osm'])
            at += len(k)
            cut = np.zeros(len(ids), dtype=bool)
            cut[0] = cut[-1] = True
            items.append(dict(x=w['x'], y=w['y'], ids=ids, bridge=bool(w['flags'] & F_BRIDGE), tunnel=bool(w['flags'] & F_TUNNEL),
                              rail=True, level=w['layer'], cut=cut))
        if self.args.debug:
            with open(Path(self.args.debug) / 'lift-input.pkl', 'wb') as fh:
                pickle.dump(dict(items=items, dm=H.dm, x0=H.x0, y0=H.y0,
                                 labels=[w['label'] for w in self.ways]), fh, protocol=pickle.HIGHEST_PROTOCOL)
        self.lift, stats, final = lifts.solve_all(items, H)
        n = len(self.ways)
        clear = np.array([f[2] - f[3] for f in final]) if final else np.zeros(0)
        stats['clearance_m'] = dict(min=round(float(clear.min()), 2), median=round(float(np.median(clear)), 2)) if len(clear) else None
        tunnel = np.array([bool(items[f[5]]['tunnel']) for f in final], dtype=bool)
        if tunnel.any():
            stats['clearance_over_road_tunnels_m'] = dict(min=round(float(clear[tunnel].min()), 2),
                                                          median=round(float(np.median(clear[tunnel])), 2))
        stats['embankment_crossings_on_railways'] = int(sum(1 for k, f in enumerate(final) if tunnel[k] and f[4] >= n
                                                            and not items[f[4]]['bridge']))
        stats['crossings_upper_is_rail'] = int(sum(1 for f in final if f[4] >= n))
        stats['crossings_lower_is_rail'] = int(sum(1 for f in final if f[5] >= n))
        self.report['lifts'] = stats
        self.crossings = final
        self.tick(f'bridge decks: {json.dumps(stats)}')

    # ---- building heights ---------------------------------------------------------------------
    def raster_heights(self):
        """Statistics of the height raster under every outline: (OSM records, extra footprints), one
        column per name in buildingheights.STATS. Kept in --cache between runs."""
        recs, ms = self.recs, self.ms
        folder = Path(self.args.heights)
        xs, ys, sizes, owner = [], [], [], []
        for i, r in enumerate(recs):
            for ring in [r[5]] + [h for h in r[6] if len(h) >= 4]:
                xs.append(ring[:-1, 0]); ys.append(ring[:-1, 1]); sizes.append(len(ring) - 1); owner.append(i)
        ox = np.concatenate(xs) if xs else np.zeros(0, np.int64)
        oy = np.concatenate(ys) if ys else np.zeros(0, np.int64)
        ostart = np.concatenate([[0], np.cumsum(sizes)]).astype(np.int64)
        n_ms = len(ms['area']) if ms is not None else 0
        h = hashlib.sha256((folder / 'extracts.json').read_bytes())
        for a in (ox, oy, ostart) + ((ms['xy'], ms['start']) if n_ms else ()):
            h.update(np.ascontiguousarray(a).tobytes())
        cache = Path(self.args.cache) / f'heights-zonal-{h.hexdigest()[:12]}.npz' if self.args.cache else None
        if cache and cache.exists():   # our own earlier output
            z = np.load(cache, allow_pickle=False)
            print(f'  raster statistics from cache {cache.name}', flush=True)
            return z['osm'], z['ms']
        names = buildingheights.STATS
        got = buildingheights.sample(folder, ox, oy, ostart, np.array(owner, dtype=np.int64), len(recs),
                                     log=lambda t: print(t, flush=True))
        R_osm = np.column_stack([got[k] for k in names]).astype(np.float32)
        R_ms = np.zeros((0, len(names)), dtype=np.float32)
        if n_ms:
            got = buildingheights.sample(folder, ms['xy'][:, 0], ms['xy'][:, 1], ms['start'], np.arange(n_ms), n_ms,
                                         log=lambda t: print(t, flush=True))
            R_ms = np.column_stack([got[k] for k in names]).astype(np.float32)
        if cache:
            cache.parent.mkdir(parents=True, exist_ok=True)
            np.savez(cache, osm=R_osm, ms=R_ms)
        return R_osm, R_ms

    def clean_tags(self, R):
        """Repairs to height tags, made after the terrain is fixed so that they cannot move it.

        1. A height or storey tag out of all proportion is dropped and the building treated as untagged:
           taller than NEEDLE times the side of a square of its footprint area, or a house, hut, shed,
           garage or roof tagged above SMALL_MAX metres on less than SMALL_AREA square metres, or (only
           when the height raster is there to check against) any footprint under TINY_AREA square metres
           tagged above TINY_MAX metres. Parts and tower-like types are exempt. Where the height raster
           itself reaches CORROBORATE of the tagged height inside the outline, the tag is kept.
        2. A building:part with no height or storey tag of its own takes the tagged height of the outline
           it stands in (the outline itself is not drawn once it has parts).
        3. A base (min_height) that is not below the top is dropped: the record then stands on the ground.
           For records whose top is estimated this is applied when the tiles are written.
        Returns a mask of the records whose height was inherited; they are not used as ground truth.
        """
        recs, stats = self.recs, self.stats
        p90 = buildingheights.STATS.index('p90')
        rejected, kept = [], []
        for i, r in enumerate(recs):
            kind, height, src, area = BUILDING_TYPES[r[0]], r[1], r[3], r[7]
            if src == 0 or r[10] or kind in TOWER_TYPES:
                continue
            seen = None if R is None or not R[i, 0] else round(float(R[i, p90]), 1)
            needle = height > NEEDLE * math.sqrt(area)
            small = kind in SMALL_TYPES and height > SMALL_MAX and area < SMALL_AREA
            tiny = seen is not None and area < TINY_AREA and height > TINY_MAX
            if not (needle or small or tiny):
                continue
            lon, lat = self.tm.transform(r[8] / 10.0, r[9] / 10.0, direction='INVERSE')
            item = dict(type=kind, tagged_m=round(float(height), 1), from_tag='height' if src == 1 else 'building:levels',
                        footprint_m2=round(float(area)), lat=round(lat, 6), lon=round(lon, 6), name=r[4],
                        rule='needle' if needle else 'small type' if small else 'small footprint', raster_p90_m=seen)
            if seen is not None and seen >= CORROBORATE * height:
                kept.append(item)
                continue
            rejected.append(item)
            r[1], r[3] = None, 0
            stats['height_tag' if src == 1 else 'height_levels'] -= 1
            stats['height_est'] += 1
        inherited = np.zeros(len(recs), dtype=bool)
        for p, o in self.part_outline.items():
            part, outline = recs[p], recs[o]
            if part[3] == 0 and outline[3] > 0:
                part[1], part[3] = outline[1], outline[3]
                inherited[p] = True
        bases = 0
        for r in recs:
            if r[1] is not None and r[2] and r[2] >= r[1]:
                r[2] = 0
                bases += 1
        self.bases_rejected = bases
        self.report['tag_repairs'] = dict(
            height_tags_rejected=len(rejected), rejected=rejected,
            implausible_but_kept_because_the_height_raster_agrees=kept,
            rule=f'not a building:part, not {"/".join(TOWER_TYPES)}; taller than {NEEDLE:g} times the square root of the '
                 f'footprint area, or a {"/".join(SMALL_TYPES)} tagged above {SMALL_MAX:g} m on under {SMALL_AREA:g} m², or '
                 f'(only with the height raster) any footprint under {TINY_AREA:g} m² tagged above {TINY_MAX:g} m; '
                 f'kept if the 90th percentile of the height raster inside the outline is at least {CORROBORATE:g} of the tag',
            parts_inheriting_outline_height=int(inherited.sum()))
        print(f'  tag repairs: {len(rejected)} tags rejected, {len(kept)} implausible but kept, '
              f'{int(inherited.sum())} parts inherit their outline\'s height, {bases} bases dropped so far', flush=True)
        for item in rejected + kept:
            print('   ', json.dumps(item, ensure_ascii=False), flush=True)
        return inherited

    def prepare_heights(self):
        recs, ms, stats = self.recs, self.ms, self.stats
        n_osm = len(recs)
        R_osm = R_ms = None
        if self.args.heights:
            R_osm, R_ms = self.raster_heights()
            self.tick('height raster sampled under every outline')
        inherited = self.clean_tags(R_osm)
        names = heightmodel.FEATURES
        col = {k: i for i, k in enumerate(names)}
        from scipy.spatial import cKDTree
        place_sets = []
        for kinds in (('city',), ('city', 'town'), tuple(PLACES)):
            pts = [(lon, lat) for name, place, lon, lat, pop in self.places if place in kinds]
            if pts:
                px, py = self.tm.transform(*np.array(pts).T)
                place_sets.append(cKDTree(np.column_stack([px, py])))
            else:
                place_sets.append(None)

        def fill(F, x_m, y_m, kind, area, compact, nvert, rect, elong, old, named):
            F[:, col['type']] = kind
            F[:, col['log_area']] = np.log10(np.maximum(area, 1.0))
            F[:, col['compactness']] = compact
            F[:, col['vertices']] = nvert
            F[:, col['rectangularity']] = rect
            F[:, col['elongation']] = elong
            F[:, col['old_rule']] = old
            F[:, col['named']] = named
            for name, tree in zip(('km_city', 'km_town', 'km_suburb'), place_sets):
                F[:, col[name]] = np.nan if tree is None else tree.query(np.column_stack([x_m, y_m]))[0] / 1000.0
            if getattr(self, 'grid', None):
                for k, v in self.grid_sample(x_m, y_m).items():
                    F[:, col[k]] = v
            else:
                for k in ('cover_100m', 'cover_500m', 'footprint_scale', 'ndsm', 'ndsm_max', 'ndsm_mean'):
                    F[:, col[k]] = np.nan

        Fo = np.full((n_osm, len(names)), np.nan, dtype=np.float32)
        ox = np.array([r[8] for r in recs], dtype=float) / 10.0
        oy = np.array([r[9] for r in recs], dtype=float) / 10.0
        okind = np.array([r[0] for r in recs], dtype=np.int64)
        oold = np.array([old_rule(r[0], r[7], r[8], r[9]) for r in recs])
        osrc = np.array([r[3] for r in recs], dtype=np.int64)
        oh = np.array([r[1] if r[1] is not None else np.nan for r in recs], dtype=float)
        if n_osm:
            area, perim, compact, nvert, rect, elong = heightmodel.shape_features(self.osm_polys)
            fill(Fo, ox, oy, okind, area, compact, nvert, rect, elong, oold,
                 np.array([r[4] is not None for r in recs], dtype=float))
        tagged = osrc > 0
        truth = tagged & ~inherited      # ground truth for training and scoring: the building's own tag
        self.est_osm = oold.copy()
        self.est_ms = None
        # Strata of the buildings that will receive an estimate, to reweight the tagged sample.
        cov = Fo[:, col['cover_500m']]
        oarea = np.array([r[7] for r in recs], dtype=float)
        pop = [heightmodel.cells(okind[~tagged], oarea[~tagged], cov[~tagged])] if n_osm else []
        if ms is not None and len(ms['area']):
            mcov = self.grid_sample(ms['cx'] / 10.0, ms['cy'] / 10.0)['cover_500m'] if getattr(self, 'grid', None) \
                else np.full(len(ms['area']), np.nan)
            pop.append(heightmodel.cells(np.zeros(len(mcov), dtype=np.int64), ms['area'], mcov))
        pop = np.concatenate(pop) if pop else np.zeros(0, np.int64)
        rep = dict(trained_on=int(truth.sum()), features=names, method='old rule (too few tagged buildings to train)')
        model = blend = None
        self.osm_raster = np.zeros(n_osm, dtype=bool)     # records whose height comes from the height dataset
        self.ms_raster = None
        lo, hi = heightmodel.H_MIN, heightmodel.H_MAX
        if truth.sum() >= 500:
            rep['method'] = 'gradient-boosted trees on log height (scikit-learn HistGradientBoostingRegressor, absolute-error loss)'
            w = heightmodel.weights(heightmodel.cells(okind[truth], oarea[truth], cov[truth]), pop)
            rep['reweighting'] = dict(strata='type x footprint size (half decades) x built-up share within 500 m',
                                      weight_range=[round(float(w.min()), 3), round(float(w.max()), 1)],
                                      effective_sample=int(round(w.sum() ** 2 / (w * w).sum())))
            rep['cross_validation'] = heightmodel.evaluate(Fo[truth], ox[truth], oy[truth], oh[truth], oold[truth], osrc[truth], w,
                                                           R=None if R_osm is None else R_osm[truth])
            model = heightmodel.fit(Fo[truth], ox[truth], oy[truth], oh[truth])
            un = ~tagged
            self.est_osm[un] = heightmodel.predict(model, Fo[un], ox[un], oy[un], ox[truth], oy[truth], oh[truth])
            # How much of the tagged height the surface model alone explains for large footprints.
            bigf = truth & (np.array([r[7] for r in recs]) >= 2000) & np.isfinite(Fo[:, col['ndsm_mean']])
            if bigf.sum() >= 30:
                nd = np.maximum(Fo[bigf, col['ndsm']], 2.5)
                rep['surface_model_alone_on_footprints_over_2000m2'] = heightmodel.errors(oh[bigf], nd)
            if R_osm is not None:
                # The model with the raster among its inputs replaces the estimator only if it did better on
                # buildings neither model had seen, in whole 2 km blocks held out.
                cv = rep['cross_validation']['spatial_2km_blocks_5fold']['height_dataset']['methods']
                better = all(cv['calibrated_raster_model'][c]['mae_m'] < cv['estimator'][c]['mae_m'] for c in cv['estimator'])
                rep['height_dataset'] = dict(
                    statistics=heightmodel.RASTER, adopted=bool(better),
                    method='isotonic calibration of the 75th percentile of the 2 m raster cells inside the outline against tagged '
                           'heights, then gradient-boosted trees on the remainder (outline shape, type, surroundings, raster statistics)',
                    used_where=f'the raster has at least {heightmodel.SEEN_CELLS} valid 2 m cell inside the outline and their mean '
                               f'is at least {heightmodel.SEEN_MEAN:g} m', clamp_m=[lo, hi],
                    decision='adopted: its mean absolute error on held-out 2 km blocks is lower than the estimator\'s overall, '
                             'in each height class and after reweighting'
                             if better else 'not adopted: not better than the estimator in every height class on held-out 2 km blocks')
                if better:
                    blend = heightmodel.RasterModel(Fo[truth], R_osm[truth], oh[truth])
                    rep['height_dataset'].update(trained_on=blend.trained_on, calibration_curve_p75_to_m=blend.curve_points())
                    use = un & heightmodel.seen(R_osm)
                    self.est_osm[use] = blend.predict(Fo[use], R_osm[use])
                    self.osm_raster = use
        if ms is not None and len(ms['area']):
            n = len(ms['area'])
            mx, my = ms['cx'] / 10.0, ms['cy'] / 10.0
            mold = np.where(ms['area'] < 40, 2.6, np.where(ms['area'] < 350, 3.4, np.where(ms['area'] < 1500, 5.5, 8.5)))
            self.ms_raster = np.zeros(n, dtype=bool)
            if model is not None:
                est = np.empty(n)
                for s in range(0, n, 500000):
                    e = min(n, s + 500000)
                    F = np.full((e - s, len(names)), np.nan, dtype=np.float32)
                    fill(F, mx[s:e], my[s:e], 0, ms['area'][s:e], ms['compact'][s:e], ms['nvert'][s:e], ms['rect'][s:e],
                         ms['elong'][s:e], mold[s:e], 0.0)
                    est[s:e] = heightmodel.predict(model, F, mx[s:e], my[s:e], ox[truth], oy[truth], oh[truth])
                    if blend is not None:
                        use = np.flatnonzero(heightmodel.seen(R_ms[s:e]))
                        est[s + use] = blend.predict(F[use], R_ms[s:e][use])
                        self.ms_raster[s + use] = True
                self.est_ms = est
            else:
                self.est_ms = mold
        if model is not None:
            def spread(v):
                return dict(n=int(len(v)), median_m=round(float(np.median(v)), 2), p95_m=round(float(np.percentile(v, 95)), 2),
                            p99_m=round(float(np.percentile(v, 99)), 2), max_m=round(float(v.max()), 1)) if len(v) else None
            un = ~tagged
            rep['estimates_written'] = dict(
                osm_untagged=spread(self.est_osm[un & ~self.osm_raster]),
                footprints=spread(self.est_ms[~self.ms_raster]) if self.est_ms is not None else None)
            if blend is not None:
                rep['height_dataset']['heights_written'] = dict(
                    osm_outlines=spread(self.est_osm[self.osm_raster]),
                    footprint_outlines=spread(self.est_ms[self.ms_raster]) if self.est_ms is not None else None,
                    raster_shows_no_building=dict(
                        osm_outlines=int((un & ~self.osm_raster).sum()),
                        footprint_outlines=int((~self.ms_raster).sum()) if self.est_ms is not None else 0))
        self.report['estimator'] = rep
        if self.args.debug:
            np.savez(Path(self.args.debug) / 'estimator-input.npz', F=Fo, x=ox, y=oy, kind=okind, old=oold, src=osrc,
                     h=oh, area=oarea, pop=pop, est=self.est_osm,
                     R=R_osm if R_osm is not None else np.zeros(0), R_ms=R_ms if R_ms is not None else np.zeros(0),
                     part=np.array([r[10] for r in recs], dtype=bool), low=np.array([r[2] or 0 for r in recs], dtype=float),
                     dropped=self.dropped, inherited=inherited, osm_raster=self.osm_raster,
                     ms_raster=self.ms_raster if self.ms_raster is not None else np.zeros(0, bool),
                     ms_est=self.est_ms if self.est_ms is not None else np.zeros(0),
                     ms_area=ms['area'] if ms is not None else np.zeros(0),
                     ms_x=ms['cx'] if ms is not None else np.zeros(0), ms_y=ms['cy'] if ms is not None else np.zeros(0))
        self.grid = None
        self.tick('building heights estimated')

    # ---- tiles --------------------------------------------------------------------------------
    def make_tiles(self):
        clip, stats, km = self.clip_geom, self.stats, self.km
        tiles = collections.defaultdict(lambda: dict(r=[], b=[], a=[], l=[], p=[], n={}))

        def name_index(tile, name):
            if not name:
                return -1
            return tile['n'].setdefault(name, len(tile['n']))

        def split(xs, ys, lf=None):
            """Cut a polyline at tile borders. Yields ((tx, ty), [x, y, ...], lifts) in absolute decimetres."""
            cur, key = [int(xs[0]), int(ys[0])], None
            cl = None if lf is None else [int(lf[0])]
            for i in range(1, len(xs)):
                x0, y0, x1, y1 = int(xs[i - 1]), int(ys[i - 1]), int(xs[i]), int(ys[i])
                if x0 == x1 and y0 == y1:
                    continue
                ts = []
                for a0, a1 in ((x0, x1), (y0, y1)):
                    lo, hi = sorted((a0, a1))
                    g = (lo // TILE + 1) * TILE
                    while g < hi:
                        ts.append((g - a0) / (a1 - a0))
                        g += TILE
                ts = sorted(set(ts)) + [1.0]
                px, py = x0, y0
                pl = None if lf is None else cl[-1]
                for t in ts:
                    cx, cy = (x1, y1) if t == 1.0 else (round(x0 + (x1 - x0) * t), round(y0 + (y1 - y0) * t))
                    if cx == px and cy == py:
                        continue
                    k = ((px + cx) // 2 // TILE, (py + cy) // 2 // TILE)
                    if k != key:
                        if key is not None and len(cur) >= 4:
                            yield key, cur, cl
                        cur, key = [px, py], k
                        cl = None if lf is None else [pl]
                    cur += [cx, cy]
                    if lf is not None:
                        pl = int(lf[i]) if t == 1.0 else int(round(lf[i - 1] + (lf[i] - lf[i - 1]) * t))
                        cl.append(pl)
                    px, py = cx, cy
            if key is not None and len(cur) >= 4:
                yield key, cur, cl

        def rel(key, flat):
            ox, oy = key[0] * TILE, key[1] * TILE
            return [v - (oy if i & 1 else ox) for i, v in enumerate(flat)]

        # Roads: cut at junction nodes so every piece is one graph edge, then at tile borders.
        lift = self.lift
        for wi, w in enumerate(self.ways):
            if wi in lift:
                xs, ys, lf, cut = lift[wi]
            else:
                xs, ys, lf, cut = w['x'], w['y'], None, w['cut']
            start = 0
            for i in range(1, len(xs)):
                if i == len(xs) - 1 or cut[i]:
                    for key, flat, pl in split(xs[start:i + 1], ys[start:i + 1], None if lf is None else lf[start:i + 1]):
                        t = tiles[key]
                        rec = [w['kind'], name_index(t, w['label']), w['flags'], w['width'], w['lanes'], w['layer'], w['speed'], rel(key, flat)]
                        if pl is not None and any(pl):
                            rec.append(pl)
                            stats['road_pieces_lifted'] += 1
                            km['lifted'] += sum(math.hypot(flat[j] - flat[j - 2], flat[j + 1] - flat[j - 1])
                                                for j in range(2, len(flat), 2)) / 1e4
                        t['r'].append(rec)
                        stats['road_pieces'] += 1
                    start = i
        n_roads = len(self.ways)
        for li, w in enumerate(self.rails + self.waters):
            got = lift.get(n_roads + li) if li < len(self.rails) else None
            xs, ys, lf = (got[0], got[1], got[2]) if got else (w['x'], w['y'], None)
            for key, flat, pl in split(xs, ys, lf):
                rec = [w['kind'], w['flags'], rel(key, flat)]
                if pl is not None and any(pl):
                    rec.append(pl)
                    stats['rail_pieces_lifted'] += 1
                tiles[key]['l'].append(rec)
        self.ways = self.rails = self.waters = self.lift = None
        self.tick('roads placed')

        # Buildings. A footprint belongs to the tile holding the mean of its outline vertices.
        src_count = collections.Counter()
        for i, r in enumerate(self.recs):
            if self.dropped[i]:
                continue
            kind, height, low, src, name, shell, inner, area, cx, cy, is_part = r
            key = (cx // TILE, cy // TILE)
            ox, oy = key[0] * TILE, key[1] * TILE
            t = tiles[key]
            h = height if height is not None else float(self.est_osm[i])
            if height is None and self.osm_raster[i]:
                src = 3
            if low and low >= h:      # a base above the estimated top: the record stands on the ground instead
                low = 0
                self.bases_rejected += 1
            ring = lambda a: [int(v) for v in (a[:-1] - (ox, oy)).ravel()]
            item = [max(1, int(round(h * 10))), int(round((low or 0) * 10)), src, kind, name_index(t, name), ring(shell)]
            if inner:
                item.append([ring(a) for a in inner if len(a) >= 4])
            t['b'].append(item)
            src_count[src] += 1
        self.recs = self.osm_polys = None
        self.ms_tiles = {}
        ms = self.ms
        if ms is not None and len(ms['area']):
            tk = ms['tx'].astype(np.int64) * 100000 + ms['ty']
            edges = np.flatnonzero(np.r_[True, tk[1:] != tk[:-1], True])
            for a, b in zip(edges[:-1], edges[1:]):
                key = (int(ms['tx'][a]), int(ms['ty'][a]))
                self.ms_tiles[key] = (int(a), int(b))
                tiles[key]  # make sure the tile exists
            second = ms['origin'] == 1
            src_count[5] += int((self.ms_raster & ~second).sum())
            src_count[4] += int((~self.ms_raster & ~second).sum())
            src_count[7] += int((self.ms_raster & second).sum())
            src_count[6] += int((~self.ms_raster & second).sum())
        self.src_count = src_count
        self.tick('buildings placed')

        # Land cover, clipped to each tile.
        big_water = []
        for kind, g in self.area_geoms:
            if kind == 1 and g.area > 2.5e7:
                big_water.append(g.simplify(150))
            x0, y0, x1, y1 = g.bounds
            span = (x1 - x0) * (y1 - y0) > 4 * TILE * TILE
            pg = prep(g) if span else None
            for tx in range(int(x0 // TILE), int(x1 // TILE) + 1):
                for ty in range(int(y0 // TILE), int(y1 // TILE) + 1):
                    cell = box(tx * TILE, ty * TILE, (tx + 1) * TILE, (ty + 1) * TILE)
                    if pg is not None and not pg.intersects(cell):
                        continue
                    piece = g if (x0 >= tx * TILE and y0 >= ty * TILE and x1 <= (tx + 1) * TILE and y1 <= (ty + 1) * TILE) else g.intersection(cell)
                    for part in getattr(piece, 'geoms', [piece]):
                        if part.geom_type != 'Polygon' or part.area < 20000:
                            continue
                        flat = lambda cs: [int(round(v - (ty * TILE if i & 1 else tx * TILE))) for i, v in enumerate(np.asarray(cs)[:-1].ravel())]
                        item = [kind, flat(part.exterior.coords)]
                        holes = [flat(h.coords) for h in part.interiors if len(h.coords) >= 4]
                        if holes:
                            item.append(holes)
                        tiles[(tx, ty)]['a'].append(item)
        for t, lon, lat, extra, name in self.points:
            x, y = self.project([lon], [lat])
            x, y = int(x[0]), int(y[0])
            if clip is not None and not shapely.contains_xy(clip, x, y):
                continue
            key = (x // TILE, y // TILE)
            tile = tiles[key]
            item = [t, x - key[0] * TILE, y - key[1] * TILE]
            if extra:
                item.append(int(round(extra * 10)))
            elif name:
                item.append(name_index(tile, name))
            tile['p'].append(item)
            stats['points'] += 1
        self.tick('land cover and points placed')
        self.tiles, self.big_water = tiles, big_water

    # ---- writing -------------------------------------------------------------------------
    def write(self):
        out = Path(self.args.out)
        out.mkdir(parents=True, exist_ok=True)
        dump = lambda o: json.dumps(o, separators=(',', ':'), ensure_ascii=False).encode()
        index, rows = {}, collections.defaultdict(list)
        offset = 0
        raw = 0
        ms = self.ms
        sizes = []
        cross = collections.Counter()
        with open(out / 'tiles.pack', 'wb') as pack:
            for key in sorted(self.tiles):
                t = self.tiles[key]
                extra = self.ms_tiles.get(key)
                if not (t['r'] or t['b'] or t['a'] or t['l'] or t['p'] or extra):
                    continue
                b = t['b']
                if extra:
                    ox, oy = key[0] * TILE, key[1] * TILE
                    xy, start, est, measured, origin = ms['xy'], ms['start'], self.est_ms, self.ms_raster, ms['origin']
                    b = list(b)
                    for i in range(*extra):
                        ring = (xy[start[i]:start[i + 1]] - (ox, oy)).ravel().tolist()
                        b.append([max(1, int(round(float(est[i]) * 10))), 0, (5 if measured[i] else 4) + 2 * int(origin[i]), 0, -1, ring])
                body = dict(r=t['r'], b=b, a=t['a'], l=t['l'], p=t['p'], n=list(t['n']))
                body = {k: v for k, v in body.items() if v}
                cross.update(check_map.tile_crossings(body, True))
                data = dump(body)
                raw += len(data)
                blob = gzip.compress(data, 6, mtime=0)
                pack.write(blob)
                name = f'{key[0]}_{key[1]}'
                index[name] = [offset, len(blob)]
                offset += len(blob)
                rows[key[1]].append(key[0])
                sizes.append((len(blob), len(data), len(b), name))
        (out / 'tiles.idx.json').write_bytes(dump(index))
        spans = {}
        for y, xs in rows.items():
            xs.sort()
            run = []
            for x in xs:
                if run and run[-1][1] == x - 1:
                    run[-1][1] = x
                else:
                    run.append([x, x])
            spans[str(y)] = run
        xs = [x for y, v in rows.items() for x in v]
        ys = [y for y in rows]
        back = lambda x, y: self.tm.transform(x, y, direction='INVERSE')
        sw = back(min(xs) * TILE / 10, min(ys) * TILE / 10)
        ne = back((max(xs) + 1) * TILE / 10, (max(ys) + 1) * TILE / 10)
        clip = self.clip_geom
        rng = [min(xs), min(ys), max(xs), max(ys)]

        def located(items):
            res = []
            for name, kind, lon, lat, *rest in items:
                x, y = self.project([lon], [lat])
                x, y = int(x[0]), int(y[0])
                if (x // TILE, y // TILE) not in self.tiles and clip is None:
                    continue
                if clip is not None and not shapely.contains_xy(clip, x, y):
                    continue
                res.append([name, kind, round(x / 10), round(y / 10)] + [int(r) for r in rest if r])
            return res

        control = []
        for lat, lon in ((-26.2044, 28.0456), (-25.7461, 28.1881), (-26.2678, 27.8585), (-26.1076, 28.0567), (-26.6731, 27.9261), (-25.6051, 28.3929)):
            x, y = self.tm.transform(lon, lat)
            control.append([lat, lon, round(x, 4), round(y, 4)])
        s = self.stats
        today = time.strftime('%Y-%m-%d')
        sources = [dict(
            id='osm', data='OpenStreetMap', use='streets, railways, water, land cover, places and most buildings',
            licence='ODbL 1.0', licence_url='https://opendatacommons.org/licenses/odbl/1-0/',
            attribution='© OpenStreetMap contributors', url='https://www.openstreetmap.org/copyright',
            file=Path(self.args.pbf).name, osm_timestamp=self.osm_time, imported=today)]
        # Elevation.
        heights = None
        if self.heights is not None:
            H = self.heights.crop(*rng)
            blob = H.dm.astype('<i2').tobytes()
            (out / 'heights.bin').write_bytes(blob)
            dem = dict(
                id='dem', data='Copernicus DEM GLO-30 (digital surface model, one arc-second)',
                use='terrain elevation, filtered to an approximate bare-earth surface',
                licence='Licence for Copernicus DEM instance COP-DEM-GLO-30-F Global 30m Full, Free & Open',
                licence_url='https://docs.sentinel-hub.com/api/latest/static/files/data/dem/resources/license/License-COPDEM-30.pdf',
                attribution='Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH '
                            '2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.',
                notice='The organisations in charge of the Copernicus programme by law or by delegation do not incur any '
                       'liability for any use of the Copernicus WorldDEM-30.',
                url='https://registry.opendata.aws/copernicus-dem/',
                files=[dict(name=n, bytes=(Path(self.args.dem) / n).stat().st_size, sha256=sha256_file(Path(self.args.dem) / n))
                       for n in self.dem_files],
                vertical_datum='EGM2008 geoid, as delivered', imported=today)
            sources.append(dem)
            heights = dict(
                file='heights.bin', spacing=terrain.SPACING, x0=H.x0, y0=H.y0, cols=H.cols, rows=H.rows, unit=0.1,
                min=int(H.dm.min()), max=int(H.dm.max()), dtype='int16 little-endian', order='rows south to north, columns west to east',
                triangulation='each cell split along its south-east to north-west diagonal',
                bytes=len(blob), sha256=hashlib.sha256(blob).hexdigest(),
                source=dict(data=dem['data'], attribution=dem['attribution'], licence=dem['licence'],
                            processing='Resampled to 25 m, large and tall buildings and bridges removed, lower envelope '
                                       '(125 m opening) near them, gaps filled, Gaussian smoothing 30-60 m, sampled at 50 m. '
                                       'An approximation of the ground, not a surveyed terrain model.'),
                measured=self.report.get('terrain'))
        if ms is not None:
            folder = Path(self.args.footprints)
            files = sorted(folder.glob('*.csv.gz'))
            sources.append(dict(
                id='footprints', data='Microsoft GlobalMLBuildingFootprints', use='building outlines where OpenStreetMap has none',
                licence='CDLA-Permissive-2.0', licence_url='https://cdla.dev/permissive-2-0/',
                attribution='Building footprints © Microsoft, GlobalMLBuildingFootprints, CDLA-Permissive-2.0',
                url='https://github.com/microsoft/GlobalMLBuildingFootprints',
                files=[dict(name=f.name, bytes=f.stat().st_size, sha256=sha256_file(f)) for f in files],
                heights_in_dataset=0, imported=today))
        folder2 = getattr(self.args, 'footprints2', None)
        if ms is not None and folder2:
            files = sorted(Path(folder2).glob('*.csv.gz'))
            sources.append(dict(
                id='footprints2', data='Google Open Buildings v3 (polygons)',
                use='building outlines where neither OpenStreetMap nor Microsoft has one within 2 m, at confidence 0.7 or more',
                licence='CC BY 4.0 or ODbL 1.0, at the user\'s option', licence_url='https://creativecommons.org/licenses/by/4.0/legalcode',
                attribution='Building outlines: Google Open Buildings v3, CC BY 4.0',
                url='https://sites.research.google/gr/open-buildings/',
                files=[dict(name=f.name, bytes=f.stat().st_size, sha256=sha256_file(f)) for f in files],
                heights_in_dataset=0, imported=today))
        from_dataset = self.src_count.get(3, 0) + self.src_count.get(5, 0) + self.src_count.get(7, 0)
        if from_dataset:
            sources.append(buildingheights.source_entry(self.args.heights, today))
        total_km = sum(v for k, v in self.km.items() if k in KINDS)
        stamp = hashlib.sha256(json.dumps(index, sort_keys=True).encode()).hexdigest()[:12]
        sizes.sort(reverse=True)
        fp = {k[3:]: v for k, v in s.items() if k.startswith('fp_')}
        gp = {k[3:]: v for k, v in s.items() if k.startswith('gp_')}
        lifts_rep = dict(self.report.get('lifts') or {})
        lifts_rep.update(lifted_road_km=round(self.km['lifted'], 1), road_pieces_lifted=s['road_pieces_lifted'],
                         rail_pieces_lifted=s['rail_pieces_lifted'],
                         crossings_separated=cross['separated'], crossings_flat=cross['flat'],
                         crossings_over_road_tunnels=dict(separated=cross['tunnel_separated'], flat=cross['tunnel_flat']),
                         rule='bridge road pieces crossing another road piece or railway in the same tile without a shared vertex, '
                              'and any road or railway piece crossing a road tunnel piece in the same way; '
                              'separated means the lifts differ by at least 5.5 m',
                         embankment_rule='Road tunnels are drawn at ground level. Where one passes under a road or railway that '
                                         'has no bridge tag, a short deck is assumed on that way (tunnel width plus 3 m each side, '
                                         'usual ramps). In reality these are embankments or natural ground. Modelled, not surveyed.')
        limits = [
            'Terrain is an approximate bare-earth surface filtered from a 30 m surface model and sampled every 50 m; '
            'it is not a surveyed terrain model, and cuttings, embankments and kerbs narrower than about 100 m are smoothed away.'
            if heights else 'Terrain is flat. No elevation model is applied.',
            'Bridge deck heights are derived from OSM bridge and layer tags with an assumed 6 m clearance and 5 % approach ramps; '
            'they are not surveyed. Tunnels follow the terrain surface.',
            'Building heights come from OSM height tags (src 1) or building:levels storey counts converted at a calibrated '
            'storey height (src 2) where present. '
            + ('Most others (src 3 and 5) come from a model whose main input is the Google Open Buildings 2.5D height raster '
               '(epoch 2023), which is itself estimated from 10 m satellite imagery; they are remote-sensing estimates '
               'calibrated to OSM tags, not surveyed heights, and tall buildings are still underestimated. The rest '
               '(src 0 and 4), where the raster shows no building, are statistical estimates.' if from_dataset else
               'All others are statistical estimates (src 0 and 4) and are not measurements.'),
            'Tags are taken as mapped apart from three repairs: tags out of all proportion are dropped, parts without a '
            'height take their outline\'s, and a base at or above the top is dropped. A tagged height may include a mast.',
            'Building outlines not in OpenStreetMap come from Microsoft GlobalMLBuildingFootprints, which are machine-detected '
            'from imagery of varying date and may be missing, merged or misplaced by a few metres.',
            'Facades, roofs, signage and street furniture are generated, not surveyed.',
            'Road widths use width or lanes tags where present, otherwise a default for the road class.',
        ]
        manifest = dict(
            name='Gauteng' if self.args.clip == 'gauteng' else self.args.name,
            stamp=stamp,
            source=dict(
                data='OpenStreetMap', licence='ODbL 1.0', attribution='© OpenStreetMap contributors',
                url='https://www.openstreetmap.org/copyright', extract=Path(self.args.pbf).name,
                osm_timestamp=self.osm_time, imported=today,
                clip='Gauteng administrative boundary (ISO3166-2 ZA-GP)' if self.args.clip else 'bounding box'),
            sources=sources,
            projection=dict(type='tmerc', **PROJ),
            tile=TILE / 10, unit=0.1,
            range=rng,
            bounds=[round(sw[0], 5), round(sw[1], 5), round(ne[0], 5), round(ne[1], 5)],
            area_km2=round(clip.area / 1e8) if clip is not None else None,
            tiles=len(index), rows=spans, control=control,
            kinds=KINDS, building_types=BUILDING_TYPES, area_types=list(AREAS), building_src=SRC,
            heights=heights,
            stats=dict(
                road_km={k: round(v, 1) for k, v in sorted(self.km.items())}, drivable_km=round(total_km, 1),
                road_ways=s['road_ways'], road_pieces=s['road_pieces'], road_named=s['road_named'],
                width_source=dict(tag=s['width_tag'], lanes=s['width_lanes'], default=s['width_default']),
                speed_source=dict(tag=s['speed_tag'], default=s['speed_default']),
                buildings=s['buildings'], building_parts=s['parts'], outlines_replaced_by_parts=s['outlines_replaced_by_parts'],
                height_source=dict(tag=s['height_tag'], levels=s['height_levels'], estimate=s['height_est']),
                height_tags_rejected=(self.report.get('tag_repairs') or {}).get('height_tags_rejected', 0),
                parts_inheriting_outline_height=(self.report.get('tag_repairs') or {}).get('parts_inheriting_outline_height', 0),
                bases_rejected=getattr(self, 'bases_rejected', 0),
                tag_repairs=self.report.get('tag_repairs'),
                storey_heights=self.report.get('storeys'),
                footprint_buildings=s['fp_added'], footprints=fp,
                **(dict(footprint2_buildings=s['gp_added'], footprints2=gp) if 'gp_added' in s else {}),
                building_records=sum(self.src_count.values()),
                building_src={str(k): self.src_count.get(k, 0) for k in range(len(SRC))},
                height_estimator=self.report.get('estimator'),
                lifts=lifts_rep,
                road_tunnel_ways=s['road_tunnel_ways'],
                land_cover_polygons=s['areas'], points=s['points'],
                largest_tiles=[dict(tile=n, buildings=b, pack_bytes=p, json_bytes=j) for p, j, b, n in sizes[:8]],
                most_buildings_in_a_tile=max((b for _, _, b, _ in sizes), default=0),
                pack_bytes=offset, json_bytes=raw),
            limits=limits,
            places=sorted(located(self.places), key=lambda p: -(p[4] if len(p) > 4 else 0)),
            pois=located(self.pois),
        )
        (out / 'index.json').write_bytes(dump(manifest))
        self.write_notice(out, sources)
        # Province overview in whole metres.
        names, roads = {}, []
        for kind, label, flags, xs_, ys_ in self.overview_roads:
            line = shapely.LineString(np.column_stack([xs_, ys_]) / 10).simplify(12 if kind < 2 else 20)
            flat = [int(round(v)) for v in np.asarray(line.coords).ravel()]
            roads.append([kind, names.setdefault(label, len(names)) if label else -1, flat])
        ring = lambda g: [int(round(v / 10)) for v in np.asarray(g.exterior.coords).ravel()]
        over = dict(roads=roads, names=list(names), water=[ring(g) for g in self.big_water if g.geom_type == 'Polygon'])
        if clip is not None:
            over['boundary'] = [ring(g.simplify(800)) for g in getattr(clip, 'geoms', [clip])]
        (out / 'overview.json').write_bytes(dump(over))
        show = {k: v for k, v in manifest['stats'].items() if k not in ('height_estimator',)}
        print(json.dumps(show, indent=1))
        print(json.dumps(manifest['stats']['height_estimator'], indent=1))
        print(f"{len(index):,} tiles, pack {offset / 1e6:.1f} MB (JSON {raw / 1e6:.1f} MB), stamp {stamp}")
        print('bounds', manifest['bounds'], 'range', manifest['range'])


    def write_notice(self, out, sources):
        """NOTICE.txt travels with the map files: who the data comes from and on what terms."""
        lines = ['Need for Kassie map data: sources, licences and required notices', '=' * 66, '',
                 'These notices cover the files in this folder (index.json, overview.json, tiles.idx.json,',
                 'tiles.pack, heights.bin). Keep this file with them.', '']
        for s in sources:
            lines += [s['data'], f"  Used for: {s['use']}", f"  Licence: {s['licence']}  {s['licence_url']}",
                      f"  Attribution: {s['attribution']}", f"  Source: {s['url']}", '']
        ids = [s['id'] for s in sources]
        lines += ['The tile database (tiles.pack, tiles.idx.json, overview.json, index.json) is a database derived from',
                  'OpenStreetMap and is made available under the Open Database Licence 1.0:',
                  'https://opendatacommons.org/licenses/odbl/1-0/', '']
        if 'dem' in ids:
            lines += ['heights.bin was adapted from the Copernicus DEM (filtered and resampled). The organisations in charge',
                      'of the Copernicus programme by law or by delegation do not incur any liability for any use of the',
                      'Copernicus WorldDEM-30. This game is not endorsed by them.', '']
        if 'heights' in ids:
            lines += ['Building records with height source 3 or 5 take their height from a model whose main input is the',
                      'building_height raster of the Open Buildings 2.5D Temporal Dataset (Google Research), epoch 2023-06-30.',
                      'Google shares that dataset under CC BY 4.0 and under ODbL 1.0, at the user\'s choice:',
                      'https://creativecommons.org/licenses/by/4.0/legalcode  https://opendatacommons.org/licenses/odbl/1-0/',
                      'It is used here under ODbL 1.0, the licence of the tile database. The heights were changed: summarised',
                      'per building outline and recalibrated against OpenStreetMap tags. They are model estimates from',
                      'Copernicus Sentinel-2 imagery, not surveyed heights. The licensors accept no liability for any use of',
                      'the dataset (see the disclaimer on the dataset page). This game is not endorsed by Google.', '']
        # The satellite ground picture (tools/ground.py) and the landmark list are built separately and share this notice.
        lines += [
            'Optional scenery beside the tile database, when present in this folder:',
            '',
            'ground/ (satellite ground colour) contains modified Copernicus Sentinel data 2026. Source: Copernicus',
            'Sentinel-2 Level-2A true-colour imagery (Sentinel-2B, 11 March 2026; Sentinel-2C, 9 March 2026; cloud',
            'patches from 2 and 9 February, 8 March and 10 April 2026), obtained from the Earth Search open-data',
            'catalogue on AWS (https://earth-search.aws.element84.com/v1, collection sentinel-2-c1-l2a). Licence: Legal',
            'notice on the use of Copernicus Sentinel Data and Service Information (free, full and open access;',
            'reproduction, distribution, communication to the public, adaptation, modification and combination with',
            'other data are permitted): https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice',
            'Changes made: mosaicked, colour-balanced between orbits, cloud-patched, reprojected, tone-adjusted and',
            'compressed. The scene list and checksums are in ground/index.json. This game is not endorsed by the',
            'European Union or the European Space Agency.',
            '',
            'landmarks.json lists published heights of well-known buildings. Each entry names its source and address',
            '(CTBUH Skyscraper Center, Wikidata or Wikipedia). The heights are facts quoted with their source; no',
            'text, picture or model was copied.',
            '',
        ]
        if 'footprints' in ids:
            lines += ['Building records with height source 4 or 5 are simplified outlines from Microsoft GlobalMLBuildingFootprints,',
                      'shared under the Community Data License Agreement - Permissive - Version 2.0, whose text follows.', '']
            text = Path(__file__).resolve().parent / 'CDLA-Permissive-2.0.txt'
            lines += ['-' * 66, text.read_text(encoding='utf-8').strip() if text.exists()
                      else 'Text: https://cdla.dev/permissive-2-0/', '-' * 66, '']
        (out / 'NOTICE.txt').write_text('\n'.join(lines), encoding='utf-8')


def main():
    root = Path(__file__).resolve().parents[1]
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('pbf')
    ap.add_argument('--out', default=str(root / 'public' / 'map'))
    ap.add_argument('--clip', choices=['gauteng'])
    ap.add_argument('--bbox', type=lambda s: tuple(float(v) for v in s.split(',')), help='west,south,east,north')
    ap.add_argument('--name', default='Johannesburg')
    ap.add_argument('--dem', help='folder of Copernicus GLO-30 GeoTIFF tiles; without it the terrain is flat')
    ap.add_argument('--footprints', help='folder of GlobalMLBuildingFootprints quadkey .csv.gz files')
    ap.add_argument('--footprints2', help='folder of Google Open Buildings v3 polygon files (<cell>_buildings.csv.gz), '
                    'added only where OpenStreetMap and --footprints have no building')
    ap.add_argument('--heights', help='folder of Open Buildings 2.5D height rasters (tools/buildingheights.py fetch)')
    ap.add_argument('--cache', help='folder for intermediate results of this tool (speeds up repeat runs)')
    ap.add_argument('--debug', help='folder for the 25 m working grids (large), for inspection')
    args = ap.parse_args()
    imp = Importer(args)
    t = time.time()
    imp.read()
    print(f'read in {time.time() - t:.0f}s: {len(imp.roads):,} roads, {len(imp.buildings):,} buildings, '
          f'{len(imp.parts):,} parts, {len(imp.areas):,} areas, {len(imp.points):,} points', flush=True)
    imp.build()
    imp.write()
    print(f'done in {time.time() - t:.0f}s')


if __name__ == '__main__':
    main()
