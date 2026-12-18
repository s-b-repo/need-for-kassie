#!/usr/bin/env python3
"""Real-colour ground imagery for Need for Kassie from Copernicus Sentinel-2.

Builds public/map/ground/ (5 km WebP tiles at 10 m per pixel, a 100 m overview and index.json)
from Sentinel-2 Level-2A true-colour images (TCI) of March 2026: Sentinel-2B on relative orbit
135 on 2026-03-11 (the centre and east, with Johannesburg and Pretoria) and Sentinel-2C on
relative orbit 35 on 2026-03-09 (the west).

    python -I -B tools/ground.py              fetch what is needed, mosaic, tiles, manifest
    python -I -B tools/ground.py --check      verify the output; reads only public/map/
    python -I -B tools/ground.py --register   measure the offset against OpenStreetMap water
    python -I -B tools/ground.py --download   fetch every raw file completely and verify it
    python -I -B tools/ground.py --offline --output data/ground-staging
                                              rebuild separately using only cached blocks

Steps
 1. Raw data. The TCI and scene-classification (SCL) cloud-optimised GeoTIFFs listed in SCENES
    and PATCHES come from the Earth Search open-data bucket on AWS. The small SCL files are
    fetched whole. Of the large TCI files a normal build fetches only the byte ranges it reads:
    the header, the 80 m overview level and the 10 m blocks (10.24 km squares) that cover map
    tiles. Ranges are written at their own offsets into <name>.tif.part beside a
    <name>.tif.ranges.json list; once a file is complete it is checked against the SHA-256
    published in the STAC catalogue and renamed to <name>.tif. Every block is a zlib stream
    with its own checksum, so a damaged range fails to decode. Nothing in the files is executed.
 2. Mosaic. All scenes share the UTM zone 35S 10 m pixel lattice, so blocks are pasted without
    resampling. The two orbits overlap in a strip about 50 km wide through the West Rand; they
    are cross-faded over FADE_M metres about the middle of that strip.
 3. Colour balance. The overlap is seen from the east by one orbit and from the west by the
    other, which makes vegetation there about 14 % brighter in the eastern orbit. One straight
    line per channel is fitted between the two renderings of the overlap, and each orbit is
    moved half of that difference at the middle of the overlap, less in a straight line towards
    its sub-satellite track and not at all beyond it. Nothing else is colour-corrected.
 4. Cloud. Where the scene classification of the main scenes shows cloud or cloud shadow inside
    the map, and a scene of the same orbit from another day (PATCHES) is clear there, a patch
    300 m larger than the cloud is taken from that day, matched in mean and contrast to the
    600 m around it and faded in over 100 m.
 5. Tone. TCI is linear surface reflectance (0.2 maps to 255) and looks dark on screen. One
    fixed curve is applied to all three channels: out = 255 * (TCI / 255) ** (1 / GAMMA).
    No sharpening, no saturation change, no per-tile adjustment.
 6. Tiles. The mosaic is resampled once, with a cubic spline, to the game's transverse Mercator
    grid and written as 500 x 500 px WebP files, one for every 5 km cell that contains a map
    tile. The 100 m overview is the 10 x 10 mean of those tiles where they exist and the 80 m
    overview level of the same scenes elsewhere.

Sentinel-2A also passed on 2026-03-11, ten minutes after Sentinel-2B, but that product was not
refined against the global reference image and lies about 25 m off the others, so it is not used.

It is a picture of two mornings, not a survey: see MAP.md.
"""
import argparse
import concurrent.futures
import gzip
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'data' / 'ground-sentinel2'
CACHE = ROOT / 'data' / 'cache' / 'ground'
MAP = ROOT / 'public' / 'map'
OUT = MAP / 'ground'

STAC = 'https://earth-search.aws.element84.com/v1'
COLLECTION = 'sentinel-2-c1-l2a'
BUCKET = 'https://e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com/sentinel-2-c1-l2a'
AGENT = 'ground-tiles-build/1.0'
LICENCE = ('Legal notice on the use of Copernicus Sentinel Data and Service Information '
           '(free, full and open access; reproduction, distribution, communication to the public, '
           'adaptation, modification and combination with other data are permitted)')
LICENCE_URL = 'https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice'
ATTRIBUTION = 'Contains modified Copernicus Sentinel data 2026'

# Output grid, in metres of the game projection (x east, north).
SIZE_M, PX, MPP = 5000, 500, 10
OV = dict(x0=-100000, x1=115000, north0=-130000, north1=105000, metres_per_px=100)
GAME_PROJ = '+proj=tmerc +lat_0=-26 +lon_0=28 +k=1 +x_0=0 +y_0=0 +ellps=WGS84'
CONTROL = [[-26.2044, 28.0456, 4557.4385, -22646.1871], [-25.7461, 28.1881, 18872.4608, 28115.1219],
           [-26.2678, 27.8585, -14134.3908, -29677.2994], [-26.1076, 28.0567, 5671.4936, -11922.1117],
           [-26.6731, 27.9261, -7356.0281, -74577.0191], [-25.6051, 28.3929, 39467.0282, 43690.5065]]

# Working canvas: UTM zone 35S (EPSG:32735), 10 m pixels on the Sentinel-2 lattice.
E0, N1 = 499980, 7230200            # north-west corner
COLS, ROWS = 21630, 23800
CELL = 10                           # bookkeeping on 100 m cells (10 pixels)
ERODE = 3                           # cells cut from each orbit's edge before weighting
FADE_M = 10000                      # width of the cross-fade between the two orbits
RAMP = 10                           # cells over which a weight is forced to 0 or 1 at a swath edge
MARGIN = 3                          # cells of 10 m data kept around the map tiles
WEST = 'R035'                       # the orbit that is faded in from the west
HALF_SWATH = 1450                   # cells from a swath edge to the sub-satellite track (145 km)

GAMMA = 1.4
QUALITY = 88                        # WebP quality, method 6

# id, relative orbit, MGRS square, sensing time, scene cloud %, scene no-data %, ESA product,
# TCI bytes, TCI SHA-256, SCL bytes, SCL SHA-256   (from the STAC items, read 2026-12-17).
# The order is the priority within an orbit where scenes overlap.
SCENES = [
    ('S2C_T35JNM_20260309T082121_L2A', 'R035', 'JNM', '2026-03-09T08:27:22.015000Z', 0.2485, 7.38, 'S2C_MSIL2A_20260309T075751_N0512_R035_T35JNM_20260309T140812.SAFE',
     276231320, '270fa5bcd338b1673dc110be7dc362067f6c731f09aad258abf14c1fc994d658',
     2571954, 'f34a2bc5b041b83a91da52b59e462d25ccd2c41e66c172dc46347f46988d4770'),
    ('S2B_T35JPM_20260311T081104_L2A', 'R135', 'JPM', '2026-03-11T08:17:19.620000Z', 0.0559, 0.00, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JPM_20260311T114959.SAFE',
     321151624, '6df2ab98bcc71b789b7ebbe614d31f93e03a952b00320b413e4dd8e5233bc61f',
     3634115, '90ec3a38cc2a8c623bb8003c8bf503b1d0725960cff5aa6a67b6a3beb4e61eb0'),
    ('S2B_T35JNM_20260311T081104_L2A', 'R135', 'JNM', '2026-03-11T08:17:22.782000Z', 0.0114, 47.35, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JNM_20260311T114959.SAFE',
     172597156, '6b4d69ead4b23fad0184ce0d5e02ceabd1c94d21c2e3029614600926ad227c80',
     1806157, 'edcff32fee4d4baa2598b039ec06bf397d522cfe319c5efafbf6f30b1fb99f68'),
    ('S2C_T35JNL_20260309T082121_L2A', 'R035', 'JNL', '2026-03-09T08:27:36.596000Z', 0.6405, 27.64, 'S2C_MSIL2A_20260309T075751_N0512_R035_T35JNL_20260309T140812.SAFE',
     201052835, '0c35248ec3d780333bd56284596e812ede6a0810b78dd5d9f24f09577d682dce',
     1827212, '45a7babe71e0f694a714d706dd41331a891cec9e26531b8498d40a513a874887'),
    ('S2B_T35JPL_20260311T081104_L2A', 'R135', 'JPL', '2026-03-11T08:17:34.127000Z', 0.0004, 0.00, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JPL_20260311T114959.SAFE',
     287090209, 'e3a053e25980a865deac3f105365b68cfe2bc4e5b70d80e260a3384046baca05',
     2892985, '10fa95364d83060476e9b08a5e5f791f0dc3057d63a3dea131b05aa7159afa0e'),
    ('S2B_T35JNL_20260311T081104_L2A', 'R135', 'JNL', '2026-03-11T08:17:37.633000Z', 0.0043, 24.79, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JNL_20260311T114959.SAFE',
     223387473, 'a3e206d6272386ff2d255bf5d749b3fbb5a658ac8afa9fc3ea27e434108f70c6',
     2177887, 'd029b7c75c449e965ababa293cf1594dd5ecc8e02f4a4e7a813a9bd2adc6ce72'),
    ('S2C_T35JNN_20260309T082121_L2A', 'R035', 'JNN', '2026-03-09T08:27:07.722000Z', 8.0406, 0.00, 'S2C_MSIL2A_20260309T075751_N0512_R035_T35JNN_20260309T140812.SAFE',
     294557416, 'c17193a46606f9ca6681b5527b3e7c440a6bec73120ffb8ed291ef979f0add17',
     2932125, 'ec55ea7b8ad6346c3bacee2c4b4d5f8859b30e34aeec39dc30ed93d7f01bcab3'),
    ('S2B_T35JPN_20260311T081104_L2A', 'R135', 'JPN', '2026-03-11T08:17:05.056000Z', 7.7011, 0.00, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JPN_20260311T114959.SAFE',
     304710580, 'f3b81b184674b2987afcc68f166b2de84ad8dfbcf9a03667db957eb8a1794a47',
     3592153, '0c4c99220e90fee7bb5f625dbba0ba38e60b3822d5f1a853f5aecca6e465ad6b'),
    ('S2B_T35JNN_20260311T081104_L2A', 'R135', 'JNN', '2026-03-11T08:17:08.693000Z', 2.4626, 69.96, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JNN_20260311T114959.SAFE',
     93244361, 'bd43541dff490442a08ef884bfa4525784b4751e7bb818d084a0f174b6e99c34',
     921382, '6f653a137aa9bd91d57bbf6fddea0572530b7e3fc5076cdf748156fba4b5ab67'),
    ('S2B_T35JQM_20260311T081104_L2A', 'R135', 'JQM', '2026-03-11T08:17:16.024000Z', 0.9128, 0.00, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JQM_20260311T114959.SAFE',
     293095495, '30bf49d746f22bf38c3b8d1148867126f03a6dc3b4a0c306e061fb660c5e38d3',
     3043759, '081701cdeb8794a9403fd90abfc15e76b2dba16c9a731e598e21892d3463cb3e'),
    ('S2B_T35JQL_20260311T081104_L2A', 'R135', 'JQL', '2026-03-11T08:17:30.433000Z', 0.0001, 0.00, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JQL_20260311T114959.SAFE',
     275184633, '918f240b88fdf1b950a55c59c32b185ab6c7d06182dbe20e30344239e7f16248',
     2646258, '238067aa630a61d33ee453a866a327f9f1238f68e7e9c8fe65c1375b189bf6a6'),
    ('S2B_T35JQN_20260311T081104_L2A', 'R135', 'JQN', '2026-03-11T08:17:01.592000Z', 3.8368, 0.00, 'S2B_MSIL2A_20260311T074629_N0512_R135_T35JQN_20260311T114959.SAFE',
     318252978, '66a7f6c20b7f0750f5b47a85a6af5b04525124d6a1a15caf2f7855fd53315f4b',
     3741661, 'cdd6120ba3a822cd43c2d4578187621eab5d546a2ae2b06a7c10c6bc7990b153'),
]
# Scenes of other days over the same square. They are used only where the main scenes show cloud
# or cloud shadow, and only where they are clear themselves; the first clear one wins.
PATCHES = [
    ('S2A_T35JPM_20260308T080733_L2A', 'R135', 'JPM', '2026-03-08T08:17:41.366000Z', 13.5314, 0.00, 'S2A_MSIL2A_20260308T075031_N0512_R135_T35JPM_20260308T133717.SAFE',
     312990268, 'b106de40ca8a8ec8a0eed5a83e6910a64b8b84ff9be34abb56518489787db60f',
     4434012, '1d30a9ffdda64868da5891beea85c05ec5ee8cce4a5133d8f3835ec8eb8f0464'),
    ('S2B_T35JPM_20260410T081153_L2A', 'R135', 'JPM', '2026-04-10T08:17:20.200000Z', 2.2230, 0.00, 'S2B_MSIL2A_20260410T074609_N0512_R135_T35JPM_20260410T113945.SAFE',
     315958489, '3a8dbce0d3f21e2ac37490dadee137a3fc9f4450fab382d243b53ee0fc0dc82b',
     4338778, 'c19cb42312f6a35df572ebb9717e5963fba4c37fa715bf2a882bbf4565ac6ee6'),
    ('S2B_T35JPM_20260209T081136_L2A', 'R135', 'JPM', '2026-02-09T08:17:15.944000Z', 1.8440, 0.00, 'S2B_MSIL2A_20260209T074949_N0512_R135_T35JPM_20260209T114103.SAFE',
     325816898, '85747161365faa88f976cb365ee25d59abc62097b8555376b7a12d3c62da581c',
     3670190, 'c3846f5ee2ab1a5ab0a93d8de7469450771eafed4e80633b03804a1c5b18a434'),
    ('S2B_T35JNM_20260202T081832_L2A', 'R035', 'JNM', '2026-02-02T08:27:15.567000Z', 0.0005, 5.91, 'S2B_MSIL2A_20260202T080039_N0511_R035_T35JNM_20260202T115805.SAFE',
     277137169, '04c9264218f02341c8638a5d3f495282178489e074bf65b65879155dbfbc6fba',
     2327228, 'b17d981170c7589749203a44153ea0280f72d70aeca058f842bbd677550f0ca1'),
    ('S2B_T35JNL_20260202T081832_L2A', 'R035', 'JNL', '2026-02-02T08:27:30.135000Z', 0.0001, 25.71, 'S2B_MSIL2A_20260202T080039_N0511_R035_T35JNL_20260202T115805.SAFE',
     206293054, '250adb905df3d830db4760de12355702176d9aca9914adda478712bdc838b075',
     1649570, 'cc6977cc6ff654ec9b4ca324e54b2381d2dbe9de2216b127b396046d050aa004'),
    ('S2B_T35JNN_20260202T081832_L2A', 'R035', 'JNN', '2026-02-02T08:27:01.288000Z', 0.0864, 0.00, 'S2B_MSIL2A_20260202T080039_N0511_R035_T35JNN_20260202T115805.SAFE',
     294570917, '8c8713e0f28d03000e09c78f506388fb176a134f5145f5cd32ab7414c084eae3',
     1605620, '9b5faf2e715fa87a8301154c98b10ba23c4a1965c4fdb8d195cc4cf06dd4af94'),
]
PATCH_CLASSES = (3, 8, 9, 10)       # SCL: cloud shadow, cloud medium, cloud high, thin cirrus
PATCH_BAD = (0, 1, 3, 8, 9, 10)     # classes a replacement must not show
PATCH_GROW = 15                     # 20 m pixels (300 m) added around classified cloud and shadow
PATCH_RING = 30                     # 20 m pixels (600 m) around that, used to match the colour
PATCH_FEATHER = 10                  # 10 m pixels over which a replacement is faded in
SCL_NAMES = {0: 'no data', 1: 'saturated or defective', 2: 'dark or topographic shadow', 3: 'cloud shadow',
             4: 'vegetation', 5: 'not vegetated', 6: 'water', 7: 'unclassified', 8: 'cloud, medium probability',
             9: 'cloud, high probability', 10: 'thin cirrus', 11: 'snow or ice'}


def log(*a):
    print(*a, flush=True)


# ---------------------------------------------------------------------------- raw files

def merge(spans):
    out = []
    for a, b in sorted(spans):
        if out and a <= out[-1][1]:
            out[-1][1] = max(out[-1][1], b)
        elif b > a:
            out.append([a, b])
    return out


def subtract(want, have):
    out = []
    for a, b in merge(want):
        for c, d in have:
            if d <= a or c >= b:
                continue
            if c > a:
                out.append([a, c])
            a = max(a, d)
            if a >= b:
                break
        if a < b:
            out.append([a, b])
    return out


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, 'rb') as fp:
        while True:
            block = fp.read(1 << 22)
            if not block:
                return h.hexdigest()
            h.update(block)


class Cog:
    """A local copy, possibly partial, of one remote cloud-optimised GeoTIFF."""

    def __init__(self, scene, asset):
        self.scene, self.asset = scene, asset
        self.url = f'{BUCKET}/35/J/{scene[2][1:]}/{scene[3][:4]}/{int(scene[3][5:7])}/{scene[0]}/{asset}.tif'
        self.size, self.digest = (scene[7], scene[8]) if asset == 'TCI' else (scene[9], scene[10])
        self.path = RAW / f'{scene[0]}_{asset}.tif'
        self.part = self.path.with_name(self.path.name + '.part')
        self.side = self.path.with_name(self.path.name + '.ranges.json')
        self.lock = threading.Lock()
        self.fd = None
        self.tif = None
        if self.path.exists():
            self.have = [[0, self.size]]
        elif self.side.exists():
            self.have = merge(json.loads(self.side.read_text())['have'])
        elif self.part.exists():        # a plain interrupted download: a prefix of the file
            self.have = merge([[0, min(self.size, self.part.stat().st_size)]])
        else:
            self.have = []

    def complete(self):
        return self.path.exists()

    def local(self):
        return self.path if self.path.exists() else self.part

    def save(self):
        tmp = self.side.with_name(self.side.name + '.tmp')
        tmp.write_text(json.dumps({'url': self.url, 'bytes': self.size, 'sha256_of_complete_file': self.digest,
                                   'have': self.have}))
        os.replace(tmp, self.side)

    def writer(self):
        if self.fd is None:
            self.save()                 # before the file is grown to its full length
            self.fd = os.open(self.part, os.O_RDWR | os.O_CREAT, 0o644)
            if os.fstat(self.fd).st_size != self.size:
                os.ftruncate(self.fd, self.size)
        return self.fd

    def store(self, start, data):
        os.pwrite(self.writer(), data, start)
        with self.lock:
            self.have = merge(self.have + [[start, start + len(data)]])
            self.save()

    def finish(self):
        """Verify and rename a file whose every byte has arrived."""
        if self.complete() or self.have != [[0, self.size]]:
            return self.complete()
        self.close()
        if self.part.stat().st_size != self.size or sha256_of(self.part) != self.digest:
            raise SystemExit(f'{self.part.name}: complete but its SHA-256 differs from the STAC catalogue')
        os.replace(self.part, self.path)
        self.side.unlink(missing_ok=True)
        return True

    def close(self):
        if self.tif is not None:
            self.tif.close()
            self.tif = None
        if self.fd is not None:
            os.fsync(self.fd)
            os.close(self.fd)
            self.fd = None

    # -- reading

    def pages(self):
        import tifffile
        if self.tif is None:
            self.tif = tifffile.TiffFile(self.local())
        return self.tif.pages

    def georef(self):
        """(east of the west edge, north of the north edge, pixel size, rows, cols) of level 0."""
        page = self.pages()[0]
        geo = page.geotiff_tags
        tie, scale = geo['ModelTiepoint'], geo['ModelPixelScale']
        if int(geo['ProjectedCSTypeGeoKey']) != 32735 or tie[:3] != [0.0, 0.0, 0.0] or scale[0] != scale[1]:
            raise SystemExit(f'unexpected georeferencing in {self.path.name}')
        return tie[3], tie[4], scale[0], page.imagelength, page.imagewidth

    def block_span(self, level, index):
        page = self.pages()[level]
        return page.dataoffsets[index], page.dataoffsets[index] + page.databytecounts[index]

    def block(self, level, by, bx):
        """One decoded block (rows, cols, 3), cut to the image; None if it is empty."""
        import numpy as np
        page = self.pages()[level]
        across = -(-page.imagewidth // page.tilewidth)
        index = by * across + bx
        a, b = self.block_span(level, index)
        if b == a:
            return None
        if subtract([[a, b]], self.have):
            raise SystemExit(f'{self.path.name}: block {level}/{by}/{bx} has not been fetched')
        fd = os.open(self.local(), os.O_RDONLY)
        try:
            data = os.pread(fd, b - a, a)
        finally:
            os.close(fd)
        seg = page.decode(data, index)[0]
        seg = np.asarray(seg).reshape(page.tilelength, page.tilewidth, -1)
        return seg[:min(page.tilelength, page.imagelength - by * page.tilelength),
                   :min(page.tilewidth, page.imagewidth - bx * page.tilewidth)]


CONNECTIONS = 6
OFFLINE = False


def fetch(wanted):
    """Fetch byte ranges. wanted: list of (Cog, start, end)."""
    jobs, total = [], 0
    by_cog = {}
    for cog, a, b in wanted:
        by_cog.setdefault(id(cog), (cog, []))[1].append([a, b])
    for cog, spans in by_cog.values():
        if cog.complete():
            continue
        missing = subtract(spans, cog.have)
        joined = []
        for a, b in missing:            # one request for neighbours less than 64 kB apart
            if joined and a - joined[-1][1] < 65536:
                joined[-1][1] = b
            else:
                joined.append([a, b])
        for a, b in joined:
            while a < b:
                c = min(b, a + (1 << 20))
                jobs.append((cog, a, c))
                total += c - a
                a = c
    if not jobs:
        return 0
    if OFFLINE:
        raise SystemExit(f'Offline build needs {total:,} uncached bytes, starting with {jobs[0][0].path.name}')
    import requests
    log(f'  fetching {total / 1e6:,.1f} MB in {len(jobs)} requests')
    done = [0, time.time(), time.time()]
    tick = threading.Lock()
    local = threading.local()

    def one(job):
        cog, a, b = job
        for attempt in range(60):
            try:
                if not hasattr(local, 's'):
                    local.s = requests.Session()
                    local.s.headers['User-Agent'] = AGENT
                r = local.s.get(cog.url, headers={'Range': f'bytes={a}-{b - 1}'}, timeout=(20, 90))
                if r.status_code != 206 or len(r.content) != b - a:
                    raise OSError(f'HTTP {r.status_code}, {len(r.content)} bytes')
                cog.store(a, r.content)
                break
            except (requests.RequestException, OSError) as exc:
                if hasattr(local, 's'):
                    local.s.close()
                    del local.s
                time.sleep(min(30, 1 + attempt * 2))
        else:
            raise SystemExit(f'giving up on {cog.url} bytes {a}-{b}')
        with tick:
            done[0] += b - a
            if time.time() - done[2] > 30:
                done[2] = time.time()
                rate = done[0] / (time.time() - done[1])
                log(f'    {done[0] / 1e6:,.0f} of {total / 1e6:,.0f} MB, {rate / 1e3:,.0f} kB/s, '
                    f'about {(total - done[0]) / max(rate, 1) / 60:.0f} min left')

    with concurrent.futures.ThreadPoolExecutor(CONNECTIONS) as pool:
        list(pool.map(one, jobs))
    for cog, _ in by_cog.values():
        was = cog.complete()
        cog.close()
        if cog.finish() and not was:
            log(f'  {cog.path.name}: complete, SHA-256 verified')
    return total


def cogs(asset, scenes=None):
    return [Cog(s, asset) for s in (SCENES if scenes is None else scenes)]


def write_lists():
    """urls.txt and SHA256SUMS beside the raw files (complete files only in SHA256SUMS)."""
    RAW.mkdir(parents=True, exist_ok=True)
    every = sorted(cogs('SCL', SCENES + PATCHES) + cogs('TCI', SCENES + PATCHES), key=lambda c: c.path.name)
    (RAW / 'urls.txt').write_text(LICENCE_URL + '\n' + ''.join(c.url + '\n' for c in every))
    lines = [f'{c.digest}  {c.path.name}\n' for c in every if c.complete()]
    notice = RAW / 'Sentinel_Data_Legal_Notice.pdf'
    if notice.exists():
        lines.append(f'{sha256_of(notice)}  {notice.name}\n')
    (RAW / 'SHA256SUMS').write_text(''.join(sorted(lines, key=lambda l: l.split('  ')[1])))
    partial = [c for c in every if not c.complete()]
    note = RAW / 'PARTIAL.txt'
    if partial:
        note.write_text(
            'These files are partial copies of the remote GeoTIFFs: only the byte ranges listed in each\n'
            '<name>.tif.ranges.json have been fetched (the rest of <name>.tif.part is zero). They hold every\n'
            'block the build reads. "python -I -B tools/ground.py --download" fetches the remaining bytes,\n'
            'checks each file against the SHA-256 published in the STAC catalogue (below) and renames it.\n\n'
            + ''.join(f'{c.digest}  {c.path.name}  ({sum(b - a for a, b in c.have):,} of {c.size:,} bytes present)\n'
                      for c in partial)
            + '\nSHA-256 of the partial files as stored here:\n'
            + ''.join(f'{sha256_of(c.part)}  {c.part.name}\n' for c in partial if c.part.exists()))
    else:
        note.unlink(missing_ok=True)


def download_all():
    RAW.mkdir(parents=True, exist_ok=True)
    every = cogs('SCL', SCENES + PATCHES) + cogs('TCI', SCENES + PATCHES)
    log(f'{len(every)} raw files, {sum(c.size for c in every) / 1e9:.2f} GB, into {RAW}')
    fetch([(c, 0, c.size) for c in every])
    for c in every:
        c.finish()
    write_lists()
    log('all raw files complete and verified' if all(c.complete() for c in every) else 'some files are incomplete')


# ---------------------------------------------------------------------------- geometry

def transformers():
    from pyproj import Transformer
    to_game = Transformer.from_crs('EPSG:4326', GAME_PROJ, always_xy=True)
    worst = 0.0
    for lat, lon, x, north in CONTROL:
        gx, gn = to_game.transform(lon, lat)
        worst = max(worst, math.hypot(gx - x, gn - north))
    if worst > 0.1:
        raise SystemExit(f'projection check failed: {worst:.3f} m at a control point')
    index = MAP / 'index.json'
    if index.exists():
        m = json.loads(index.read_text())
        p = m['projection']
        if (p['type'], p['lat0'], p['lon0'], p['k'], p['a'], p['rf']) != ('tmerc', -26.0, 28.0, 1.0, 6378137.0, 298.257223563):
            raise SystemExit('public/map/index.json uses another projection')
        for lat, lon, x, north in m['control']:
            gx, gn = to_game.transform(lon, lat)
            worst = max(worst, math.hypot(gx - x, gn - north))
        if worst > 0.1:
            raise SystemExit(f'projection check failed: {worst:.3f} m at a control point of index.json')
    return (Transformer.from_crs(GAME_PROJ, 'EPSG:32735', always_xy=True),
            Transformer.from_crs('EPSG:32735', GAME_PROJ, always_xy=True), worst)


def map_cells():
    """5 km cells that contain at least one 500 m map tile, from public/map/index.json."""
    m = json.loads((MAP / 'index.json').read_text())
    per = round(SIZE_M / m['tile'])
    cells = set()
    for ty, spans in m['rows'].items():
        gy = int(ty) // per
        for a, b in spans:
            cells.update((gx, gy) for gx in range(a // per, b // per + 1))
    return sorted(cells), m


def tone(a):
    import numpy as np
    return 255.0 * np.power(np.clip(a, 0.0, 255.0) / 255.0, 1.0 / GAMMA)


# ---------------------------------------------------------------------------- mosaic

def plan(cells, to_game):
    """Weights, ownership and the list of blocks to read, all on 100 m cells of the canvas."""
    import numpy as np
    import tifffile
    from scipy import ndimage
    rows, cols = ROWS // CELL, COLS // CELL
    orbits = sorted({s[1] for s in SCENES})
    owner = {o: np.full((rows, cols), -1, np.int8) for o in orbits}
    scl = {o: np.zeros((ROWS // 2, COLS // 2), np.uint8) for o in orbits}
    for i, s in enumerate(SCENES):
        c = Cog(s, 'SCL')
        e0, n1, px, h, w = c.georef()
        c.close()
        a = tifffile.imread(c.local())
        if px != 20 or (e0 - E0) % 20 or (N1 - n1) % 20:
            raise SystemExit(f'{c.path.name} is not on the 20 m lattice of the canvas')
        r0, c0 = int((N1 - n1) // 20), int((e0 - E0) // 20)
        sr0, sc0 = max(0, -r0), max(0, -c0)
        sr1, sc1 = min(h, ROWS // 2 - r0), min(w, COLS // 2 - c0)
        if sr1 <= sr0 or sc1 <= sc0:
            continue
        src = a[sr0:sr1, sc0:sc1]
        valid = np.zeros((ROWS // 2, COLS // 2), bool)
        valid[r0 + sr0:r0 + sr1, c0 + sc0:c0 + sc1] = src != 0
        dst = scl[s[1]][r0 + sr0:r0 + sr1, c0 + sc0:c0 + sc1]
        np.copyto(dst, src, where=dst == 0)
        whole = valid.reshape(rows, 5, cols, 5).all(axis=(1, 3))
        own = owner[s[1]]
        own[(own < 0) & whole] = i
    east = [o for o in orbits if o != WEST][0]
    dist = {}
    for o in orbits:
        core = ndimage.binary_erosion(owner[o] >= 0, iterations=ERODE, border_value=1)
        dist[o] = ndimage.distance_transform_edt(core).astype(np.float32)
    dw, de = dist[WEST], dist[east]
    w = np.clip(0.5 + (dw - de) / (2.0 * FADE_M / (CELL * 10)), 0, 1)
    w = np.minimum(w, dw / RAMP)
    w = np.maximum(w, 1 - de / RAMP)
    w = np.where(dw <= 0, 0, w).astype(np.float32)
    hole = (dw <= 0) & (de <= 0)
    middle = (dw > 0) & (de > 0) & (np.abs(dw - de) <= 2)
    dmid = float(np.median(dw[middle])) if middle.any() else 0.0

    # 100 m cells that lie in (or within MARGIN cells of) a 5 km cell with map tiles
    e = E0 + (np.arange(cols) + 0.5) * CELL * 10
    n = N1 - (np.arange(rows) + 0.5) * CELL * 10
    ee, nn = np.meshgrid(e, n)
    x, north = to_game.transform(ee, nn)
    gx = np.floor(np.asarray(x) / SIZE_M).astype(int)
    gy = np.floor(np.asarray(north) / SIZE_M).astype(int)
    gx0, gy0 = min(c[0] for c in cells), min(c[1] for c in cells)
    table = np.zeros((max(c[1] for c in cells) - gy0 + 3, max(c[0] for c in cells) - gx0 + 3), bool)
    for cx, cy in cells:
        table[cy - gy0 + 1, cx - gx0 + 1] = True
    inside = table[np.clip(gy - gy0 + 1, 0, table.shape[0] - 1), np.clip(gx - gx0 + 1, 0, table.shape[1] - 1)]
    need = ndimage.binary_dilation(inside, iterations=MARGIN)
    if (need & hole).any():
        raise SystemExit(f'{int((need & hole).sum())} needed 100 m cells are covered by neither orbit')

    blocks = []      # (scene index, by, bx)
    for i, s in enumerate(SCENES):
        c = Cog(s, 'SCL')
        e0, n1, _, _, _ = c.georef()
        c.close()
        use = need & (owner[s[1]] == i) & ((w > 0) if s[1] == WEST else (w < 1))
        ri, ci = np.nonzero(use)
        if not len(ri):
            continue
        pr = ri * CELL - int((N1 - n1) // 10)       # first pixel row of the cell in the scene
        pc = ci * CELL - int((e0 - E0) // 10)
        found = set()
        for dr in (0, CELL - 1):
            for dc in (0, CELL - 1):
                found.update(zip(((pr + dr) // 1024).tolist(), ((pc + dc) // 1024).tolist()))
        blocks += [(i, by, bx) for by, bx in sorted(found)]
    return dict(owner=owner, scl=scl, w=w, need=need, inside=inside, blocks=blocks, east=east, dist=dist, dmid=dmid)


def final_scl(p):
    """Scene classification of the orbit that dominates each 20 m pixel, and the map-cell mask."""
    import numpy as np
    west = np.repeat(np.repeat(p['w'] >= 0.5, 5, axis=0), 5, axis=1)
    inside = np.repeat(np.repeat(p['inside'], 5, axis=0), 5, axis=1)
    a, b = p['scl'][WEST], p['scl'][p['east']]
    final = np.where(b != 0, b, a)
    np.copyto(final, a, where=west & (a != 0))
    return final, inside


def plan_patches(p):
    """Places where the main scenes show cloud or its shadow and a scene of another day is clear."""
    import numpy as np
    import tifffile
    from scipy import ndimage
    final, inside = final_scl(p)
    # cloud of either orbit shows wherever that orbit has any weight in the cross-fade
    flag = np.isin(p['scl'][WEST], PATCH_CLASSES) & np.repeat(np.repeat(p['w'] > 0, 5, axis=0), 5, axis=1)
    flag |= np.isin(p['scl'][p['east']], PATCH_CLASSES) & np.repeat(np.repeat(p['w'] < 1, 5, axis=0), 5, axis=1)
    flag &= inside
    p['patches'], p['patch_blocks'], p['scl_final'] = [], [], final
    cells = (ROWS // CELL, 5, COLS // CELL, 5)
    # per orbit: 100 m cells within 300 m of classified cloud or shadow; per patch scene: cells it cannot replace
    p['cloudy'] = {o: ndimage.binary_dilation(np.isin(a, PATCH_CLASSES).reshape(cells).any(axis=(1, 3)), iterations=3)
                   for o, a in p['scl'].items()}
    p['patch_bad'] = []
    grown = np.zeros(flag.shape, bool)
    lab = np.zeros(flag.shape, np.int32)
    if flag.any():
        rr, cc = np.flatnonzero(flag.any(axis=1)), np.flatnonzero(flag.any(axis=0))
        box = (slice(max(0, rr[0] - PATCH_GROW - 1), rr[-1] + PATCH_GROW + 2),
               slice(max(0, cc[0] - PATCH_GROW - 1), cc[-1] + PATCH_GROW + 2))
        grown[box] = ndimage.distance_transform_edt(~flag[box]) <= PATCH_GROW
        lab[box], count = ndimage.label(grown[box])
    other = []
    for s in PATCHES:
        c = Cog(s, 'SCL')
        e0, n1, px, h, w = c.georef()
        c.close()
        a = tifffile.imread(c.local())
        full = np.zeros(final.shape, np.uint8)
        r0, c0 = int((N1 - n1) // 20), int((e0 - E0) // 20)
        sr0, sc0 = max(0, -r0), max(0, -c0)
        sr1, sc1 = min(h, full.shape[0] - r0), min(w, full.shape[1] - c0)
        if sr1 > sr0 and sc1 > sc0:
            full[r0 + sr0:r0 + sr1, c0 + sc0:c0 + sc1] = a[sr0:sr1, sc0:sc1]
        other.append((full, int((N1 - n1) // 10), int((e0 - E0) // 10), h * 2, w * 2))
        p['patch_bad'].append(ndimage.binary_dilation(np.isin(full, PATCH_BAD).reshape(cells).any(axis=(1, 3))))
    pad = PATCH_RING + 2
    blocks = set()
    for k, sl in enumerate(ndimage.find_objects(lab), 1):
        r0, r1 = max(0, sl[0].start - pad), min(final.shape[0], sl[0].stop + pad)
        c0, c1 = max(0, sl[1].start - pad), min(final.shape[1], sl[1].stop + pad)
        region = lab[r0:r1, c0:c1] == k
        zone = ndimage.distance_transform_edt(~region) <= PATCH_RING
        ring = zone & ~region & ~np.isin(final[r0:r1, c0:c1], PATCH_BAD) & ~grown[r0:r1, c0:c1]
        item = dict(r0=r0, c0=c0, region=region, ring=ring, scene=None,
                    cloud_px=int((flag[r0:r1, c0:c1] & region).sum()))
        for j, (full, pr0, pc0, ph, pw) in enumerate(other):
            if not np.isin(full[r0:r1, c0:c1][zone], PATCH_BAD).any():
                item['scene'] = j
                for by in range((r0 * 2 - pr0) // 1024, (r1 * 2 - 1 - pr0) // 1024 + 1):
                    for bx in range((c0 * 2 - pc0) // 1024, (c1 * 2 - 1 - pc0) // 1024 + 1):
                        blocks.add((j, by, bx))
                final[r0:r1, c0:c1][region] = full[r0:r1, c0:c1][region]
                break
        p['patches'].append(item)
    p['patch_blocks'] = sorted(blocks)


def read_window(cog, r0, r1, c0, c1):
    """Canvas pixel window of one scene at 10 m, from its blocks."""
    import numpy as np
    e0, n1, px, h, w = cog.georef()
    pr0, pc0 = int((N1 - n1) // 10), int((e0 - E0) // 10)
    out = np.zeros((r1 - r0, c1 - c0, 3), np.uint8)
    for by in range((r0 - pr0) // 1024, (r1 - 1 - pr0) // 1024 + 1):
        for bx in range((c0 - pc0) // 1024, (c1 - 1 - pc0) // 1024 + 1):
            blk = cog.block(0, by, bx)
            if blk is None:
                continue
            br, bc = pr0 + by * 1024, pc0 + bx * 1024       # canvas position of the block
            a0, a1 = max(r0, br), min(r1, br + blk.shape[0])
            b0, b1 = max(c0, bc), min(c1, bc + blk.shape[1])
            if a1 > a0 and b1 > b0:
                out[a0 - r0:a1 - r0, b0 - c0:b1 - c0] = blk[a0 - br:a1 - br, b0 - bc:b1 - bc]
    return out


def apply_patches(p, mosaic):
    """Replace cloud and shadow by the clear scene of another day, matched in colour to its surroundings."""
    import numpy as np
    from scipy import ndimage
    patch = cogs('TCI', PATCHES)
    used = {}
    left = area = 0
    for item in p['patches']:
        if item['scene'] is None:
            left += item['cloud_px']
            continue
        r0, c0 = item['r0'] * 2, item['c0'] * 2
        region = np.repeat(np.repeat(item['region'], 2, axis=0), 2, axis=1)
        ring = np.repeat(np.repeat(item['ring'], 2, axis=0), 2, axis=1)
        r1, c1 = r0 + region.shape[0], c0 + region.shape[1]
        a = mosaic[r0:r1, c0:c1].astype(np.float32)
        b = read_window(patch[item['scene']], r0, r1, c0, c1).astype(np.float32)
        ok = (a > 0).any(axis=2) & (b > 0).any(axis=2)
        ring &= ok
        region &= ok
        if ring.sum() < 2000 or not region.any():
            left += item['cloud_px']
            continue
        for ch in range(3):
            ma, sa = a[ring, ch].mean(), a[ring, ch].std()
            mb, sb = b[ring, ch].mean(), b[ring, ch].std()
            b[..., ch] = (b[..., ch] - mb) * float(np.clip(sa / max(sb, 1e-3), 0.7, 1.4)) + ma
        f = np.clip(ndimage.distance_transform_edt(region) / PATCH_FEATHER, 0, 1)[..., None].astype(np.float32)
        mix = np.clip(a + (b - a) * f, 1, 255)
        np.copyto(mosaic[r0:r1, c0:c1], np.rint(mix).astype(np.uint8), where=region[..., None])
        name = PATCHES[item['scene']][0]
        used[name] = used.get(name, 0) + 1
        area += int(region.sum())
    for c in patch:
        c.close()
    return dict(places=len(p['patches']), replaced=sum(used.values()), by_scene=used,
                replaced_km2=round(area * 1e-4, 2), unreplaced_cloud_or_shadow_km2=round(left * 4e-4, 2))


def overview_blocks(cog):
    """Blocks of the 80 m level (page 3) that touch the canvas."""
    e0, n1, px, h, w = cog.georef()
    page = cog.pages()[3]
    step = px * w / page.imagewidth
    across, down = -(-page.imagewidth // page.tilewidth), -(-page.imagelength // page.tilelength)
    out = []
    for by in range(down):
        for bx in range(across):
            west, north = e0 + bx * page.tilewidth * step, n1 - by * page.tilelength * step
            if west < E0 + COLS * 10 + 2000 and west + page.tilewidth * step > E0 - 2000 \
                    and north > N1 - ROWS * 10 - 2000 and north - page.tilelength * step < N1 + 2000:
                out.append((by, bx))
    return out


def ensure_raw(p):
    """Fetch the header, the 80 m level and the planned 10 m blocks of every TCI."""
    tci = cogs('TCI')
    fetch([(c, 0, 16384) for c in tci])
    for c in tci:
        first = min(min(pg.dataoffsets) for pg in c.pages())
        c.close()
        if first > 16384:
            fetch([(c, 0, first)])
    wanted = []
    for i, c in enumerate(tci):
        if c.pages()[0].tilewidth != 1024 or c.pages()[0].tilelength != 1024 or len(c.pages()) < 4:
            raise SystemExit(f'{c.path.name}: unexpected block layout')
        across = -(-c.pages()[3].imagewidth // c.pages()[3].tilewidth)
        wanted += [(c, *c.block_span(3, by * across + bx)) for by, bx in overview_blocks(c)]
    for i, by, bx in p['blocks']:
        c = tci[i]
        across = -(-c.pages()[0].imagewidth // c.pages()[0].tilewidth)
        wanted.append((c, *c.block_span(0, by * across + bx)))
    if PATCHES:
        patch = cogs('TCI', PATCHES)
        fetch([(c, 0, 16384) for c in patch])
        for c in patch:
            across = -(-c.pages()[3].imagewidth // c.pages()[3].tilewidth)
            wanted += [(c, *c.block_span(3, by * across + bx)) for by, bx in overview_blocks(c)]
        for j, by, bx in p['patch_blocks']:
            c = patch[j]
            if c.pages()[0].tilewidth != 1024 or c.pages()[0].tilelength != 1024:
                raise SystemExit(f'{c.path.name}: unexpected block layout')
            across = -(-c.pages()[0].imagewidth // 1024)
            wanted.append((c, *c.block_span(0, by * across + bx)))
        for c in patch:
            c.close()
    for c in tci:
        c.close()
    need_bytes = sum(b - a for _, a, b in wanted)
    log(f'  build reads {need_bytes / 1e6:,.0f} MB of the {sum(c.size for c in tci) / 1e6:,.0f} MB of TCI files '
        f'({len(p["blocks"])} blocks of 10.24 km, and {len(p.get("patch_blocks", []))} blocks of other days for cloud patches)')
    fetch(wanted)
    return [Cog(s, 'TCI') for s in SCENES]


def at_cells(mask, cells):
    """A 100 m canvas mask read at fractional (row, column) cell positions, nearest cell."""
    import numpy as np
    r = np.clip(np.rint(cells[0]).astype(int), 0, mask.shape[0] - 1)
    c = np.clip(np.rint(cells[1]).astype(int), 0, mask.shape[1] - 1)
    return mask[r, c]


def cross_track(p, orbit):
    """Share of the orbit-to-orbit colour difference removed at each 100 m cell: half of it at the middle
    of the overlap, falling in a straight line to nothing at the sub-satellite track."""
    import numpy as np
    d = p['dist'][orbit]
    return (0.5 * np.clip((HALF_SWATH - d) / (HALF_SWATH - p['dmid']), 0, 1.25)).astype(np.float32)


def fit_balance(p, layers):
    """Per channel, the straight line that turns west-orbit values into east-orbit values where both
    orbits see the same ground (fitted to the 5th..95th percentiles of the 80 m level)."""
    import numpy as np
    comp, got, cells = layers
    a, b = comp[WEST], comp[p['east']]
    both = got[WEST] & got[p['east']] & (a.max(axis=2) < 250) & (b.max(axis=2) < 250)
    for o in comp:
        both &= ~at_cells(p['cloudy'][o], cells)
    if both.sum() < 10000:
        p['balance'] = dict(gain=[1.0, 1.0, 1.0], offset=[0.0, 0.0, 0.0], pixels=int(both.sum()))
        return
    qs = np.arange(5, 96, 5)
    gain, offset = [], []
    for ch in range(3):
        slope, icpt = np.polyfit(np.percentile(a[..., ch][both], qs), np.percentile(b[..., ch][both], qs), 1)
        gain.append(round(float(slope), 4))
        offset.append(round(float(icpt), 3))
    p['balance'] = dict(gain=gain, offset=offset, pixels=int(both.sum()),
                        mean_west=[round(float(v), 2) for v in a[both].mean(axis=0)],
                        mean_east=[round(float(v), 2) for v in b[both].mean(axis=0)])


def balanced(p, v, share, west):
    """Move linear TCI values v (..., 3) the given share of the way to the other orbit's rendering."""
    import numpy as np
    g = np.asarray(p['balance']['gain'], np.float32)
    o = np.asarray(p['balance']['offset'], np.float32)
    target = v * g + o if west else (v - o) / g
    return v + (target - v) * share[..., None]


def balance_canvas(p, canvas, orbit):
    import numpy as np
    share = cross_track(p, orbit)
    for r0 in range(0, ROWS, 500):
        r1 = min(ROWS, r0 + 500)
        f = upsample(share, r0, r1, canvas.shape[1])
        used = np.flatnonzero((f > 0.002).any(axis=0))
        if not len(used):
            continue
        c0, c1 = int(used[0]), int(used[-1]) + 1
        a = canvas[r0:r1, c0:c1]
        valid = a.any(axis=2)
        if not valid.any():
            continue
        v = balanced(p, a.astype(np.float32), f[:, c0:c1], orbit == WEST)
        np.copyto(a, np.rint(np.clip(v, 1, 255)).astype(np.uint8), where=valid[..., None])


def upsample(w, r0, r1, c1):
    """Bilinear 100 m -> 10 m weights for pixel rows r0..r1 and columns 0..c1."""
    import numpy as np
    def axis(a, b, n):
        f = (np.arange(a, b) + 0.5) / CELL - 0.5
        i = np.clip(np.floor(f).astype(int), 0, n - 2)
        return i, np.clip(f - i, 0, 1).astype(np.float32)
    ri, rf = axis(r0, r1, w.shape[0])
    ci, cf = axis(0, c1, w.shape[1])
    rowsv = w[ri] * (1 - rf)[:, None] + w[ri + 1] * rf[:, None]
    return rowsv[:, ci] * (1 - cf) + rowsv[:, ci + 1] * cf


def shift_between(a, b):
    """Sub-pixel (row, col) shift of image b relative to a by phase correlation."""
    import numpy as np
    win = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))
    fa, fb = np.fft.rfft2((a - a.mean()) * win), np.fft.rfft2((b - b.mean()) * win)
    cross = fa * np.conj(fb)
    corr = np.fft.fftshift(np.fft.irfft2(cross / np.maximum(np.abs(cross), 1e-9), s=a.shape))
    pr, pc = np.unravel_index(np.argmax(corr), corr.shape)
    if not (2 <= pr < corr.shape[0] - 2 and 2 <= pc < corr.shape[1] - 2):
        return None
    def peak(m, c, p):
        d = m - 2 * c + p
        return 0.0 if d == 0 else 0.5 * (m - p) / d
    dr = pr - corr.shape[0] // 2 + peak(corr[pr - 1, pc], corr[pr, pc], corr[pr + 1, pc])
    dc = pc - corr.shape[1] // 2 + peak(corr[pr, pc - 1], corr[pr, pc], corr[pr, pc + 1])
    return -dr, -dc, float(corr[pr, pc])


def assemble(p, tci):
    """The blended mosaic (ROWS, COLS, 3) uint8 on the canvas, 0 where nothing was read."""
    import numpy as np
    scles = [Cog(s, 'SCL') for s in SCENES if s[1] == WEST]
    try:
        wcols = max(int((c.georef()[0] - E0) // 10) + 10980 for c in scles)
    finally:
        # These throwaway readers cache an open TiffFile each; close them or the build leaks a
        # file descriptor per scene.
        for c in scles:
            c.close()
    wcols = min(COLS, -(-wcols // CELL) * CELL)
    canvas = {p['east']: np.zeros((ROWS, COLS, 3), np.uint8), WEST: np.zeros((ROWS, wcols, 3), np.uint8)}
    t0 = time.time()
    for k, (i, by, bx) in enumerate(p['blocks']):
        s, c = SCENES[i], tci[i]
        e0, n1, px, h, w = c.georef()
        if px != 10 or (e0 - E0) % 10 or (N1 - n1) % 10:
            raise SystemExit(f'{c.path.name} is not on the 10 m lattice of the canvas')
        src = c.block(0, by, bx)
        if src is None:
            continue
        cv = canvas[s[1]]
        r0, c0 = int((N1 - n1) // 10) + by * 1024, int((e0 - E0) // 10) + bx * 1024
        sr0, sc0 = max(0, -r0), max(0, -c0)
        sr1, sc1 = min(src.shape[0], cv.shape[0] - r0), min(src.shape[1], cv.shape[1] - c0)
        if sr1 <= sr0 or sc1 <= sc0:
            continue
        src = src[sr0:sr1, sc0:sc1]
        dst = cv[r0 + sr0:r0 + sr1, c0 + sc0:c0 + sc1]
        np.copyto(dst, src, where=((dst == 0).all(axis=2) & (src != 0).any(axis=2))[..., None])
    for c in tci:
        c.close()
    log(f'  pasted {len(p["blocks"])} blocks in {time.time() - t0:.0f} s')

    t0 = time.time()
    for o in canvas:
        balance_canvas(p, canvas[o], o)
    log(f'  colour balanced across track in {time.time() - t0:.0f} s')
    west, out = canvas[WEST], canvas[p['east']]
    sums = np.zeros((2, 3))
    count = 0
    shifts = []
    for r0 in range(0, ROWS, 1000):
        r1 = min(ROWS, r0 + 1000)
        a = west[r0:r1]
        va = a.any(axis=2)
        if not va.any():
            continue
        b = out[r0:r1, :wcols]
        vb = b.any(axis=2)
        w = upsample(p['w'], r0, r1, wcols)
        both = va & vb & (w > 0) & (w < 1)
        np.copyto(b, a, where=(va & (~vb | (w >= 1)))[..., None])
        used = np.flatnonzero(both.any(axis=0))
        if not len(used):
            continue
        c0, c1 = int(used[0]), int(used[-1]) + 1
        a, b, w, both = a[:, c0:c1], b[:, c0:c1], w[:, c0:c1], both[:, c0:c1]
        core = both & (w > 0.02) & (w < 0.98)
        if core.any():
            sums[0] += a[core].sum(axis=0)
            sums[1] += b[core].sum(axis=0)
            count += int(core.sum())
            for k in range(0, c1 - c0 - 511, 512):
                if r1 - r0 >= 512 and core[:512, k:k + 512].all():
                    la = a[:512, k:k + 512].astype(np.float32).sum(axis=2)
                    lb = b[:512, k:k + 512].astype(np.float32).sum(axis=2)
                    s = shift_between(la, lb)
                    if s:
                        shifts.append(s)
        mix = b + (a.astype(np.float32) - b) * w[..., None]
        np.copyto(b, np.rint(mix).astype(np.uint8), where=both[..., None])
    stats = dict(overlap_pixels=count)
    if count:
        stats['overlap_mean_west'] = [round(v, 2) for v in sums[0] / count]
        stats['overlap_mean_east'] = [round(v, 2) for v in sums[1] / count]
    if shifts:
        sh = np.array(shifts)
        stats['orbit_shift_windows'] = len(sh)
        stats['orbit_shift_median_m'] = dict(north=round(float(-np.median(sh[:, 0]) * 10), 2),
                                             east=round(float(np.median(sh[:, 1]) * 10), 2))
        stats['orbit_shift_p90_abs_m'] = round(float(np.percentile(np.hypot(sh[:, 0], sh[:, 1]) * 10, 90)), 2)
    return out, stats


def scl_stats(final, inside):
    """Share of each scene-classification class over the 5 km cells with map tiles (20 m samples)."""
    import numpy as np
    v = final[inside]
    counts = np.bincount(v, minlength=12)
    return {SCL_NAMES[i]: round(100.0 * int(counts[i]) / v.size, 4) for i in range(12) if counts[i]}


# ---------------------------------------------------------------------------- tiles

_MOSAIC = None
_TO_UTM = None


def sample(mosaic, e, n):
    """Cubic-spline sample of the mosaic at UTM points; returns float32 (..., 3) and a hole count."""
    import numpy as np
    from scipy import ndimage
    col = (np.asarray(e) - E0) / 10.0 - 0.5
    row = (N1 - np.asarray(n)) / 10.0 - 0.5
    pad = 16
    r0, r1 = max(0, int(row.min()) - pad), min(ROWS, int(row.max()) + pad + 2)
    c0, c1 = max(0, int(col.min()) - pad), min(COLS, int(col.max()) + pad + 2)
    win = np.asarray(mosaic[r0:r1, c0:c1])
    ri = np.clip(np.rint(row).astype(int) - r0, 0, win.shape[0] - 1)
    ci = np.clip(np.rint(col).astype(int) - c0, 0, win.shape[1] - 1)
    empty = ~win.any(axis=2)
    if empty.any():     # single black pixels are data (deep shadow, dark water); a 5 x 5 block is a gap
        empty = ndimage.binary_opening(empty, structure=np.ones((5, 5), bool))
        empty = ndimage.binary_dilation(empty, iterations=3)
    holes = int(empty[ri, ci].sum()) + int(((row < 1) | (row > ROWS - 2) | (col < 1) | (col > COLS - 2)).sum())
    out = np.empty(row.shape + (3,), np.float32)
    coords = np.array([row - r0, col - c0])
    for ch in range(3):
        out[..., ch] = ndimage.map_coordinates(win[..., ch].astype(np.float32), coords, order=3, mode='nearest')
    return out, holes


def cell_points(gx, gy):
    import numpy as np
    x = gx * SIZE_M + (np.arange(PX) + 0.5) * MPP
    north = (gy + 1) * SIZE_M - (np.arange(PX) + 0.5) * MPP
    return np.meshgrid(x, north)


def make_tile(cell):
    import numpy as np
    from PIL import Image
    gx, gy = cell
    xx, nn = cell_points(gx, gy)
    e, n = _TO_UTM.transform(xx, nn)
    lin, holes = sample(_MOSAIC, e, n)
    rgb = np.rint(tone(lin)).astype(np.uint8)
    path = OUT / f'g_{gx}_{gy}.webp'
    tmp = path.with_name(path.name + '.tmp')
    Image.fromarray(rgb).save(tmp, 'WEBP', quality=QUALITY, method=6)
    os.replace(tmp, path)
    small = rgb.reshape(PX // 10, 10, PX // 10, 10, 3).mean(axis=(1, 3))
    return gx, gy, path.stat().st_size, holes, rgb.reshape(-1, 3).sum(axis=0).astype(np.int64), small


def level3(cog, e, n, skip):
    """The 80 m level of one scene at UTM points (bilinear): indices into the flattened grid and values."""
    import numpy as np
    from scipy import ndimage
    e0, n1, px, h, w = cog.georef()
    page = cog.pages()[3]
    img = np.zeros((page.imagelength, page.imagewidth, 3), np.uint8)
    for by, bx in overview_blocks(cog):
        blk = cog.block(3, by, bx)
        if blk is not None:
            img[by * page.tilelength:by * page.tilelength + blk.shape[0],
                bx * page.tilewidth:bx * page.tilewidth + blk.shape[1]] = blk
    cog.close()
    sx, sy = px * w / page.imagewidth, px * h / page.imagelength
    col, row = (e - e0) / sx - 0.5, (n1 - n) / sy - 0.5
    sel = (col >= 0) & (col <= page.imagewidth - 2.001) & (row >= 0) & (row <= page.imagelength - 2.001) & ~skip
    if not sel.any():
        return np.zeros(0, np.intp), np.zeros((0, 3), np.float32)
    coords = np.array([row[sel], col[sel]])
    ok = ndimage.map_coordinates(img.any(axis=2).astype(np.float32), coords, order=1) > 0.9999
    vals = np.stack([ndimage.map_coordinates(img[..., ch].astype(np.float32), coords, order=1) for ch in range(3)], axis=1)
    return np.flatnonzero(sel)[ok], vals[ok]


def overview_layers(p, tci, to_utm):
    """Each orbit over the whole rectangle at 100 m, from the 80 m level of the scenes (linear TCI).
    Cloud and cloud shadow are replaced from the patch scenes of the same orbit where those are clear."""
    import numpy as np
    from scipy import ndimage
    step = OV['metres_per_px']
    x = OV['x0'] + (np.arange((OV['x1'] - OV['x0']) // step) + 0.5) * step
    north = OV['north1'] - (np.arange((OV['north1'] - OV['north0']) // step) + 0.5) * step
    xx, nn = np.meshgrid(x, north)
    e, n = to_utm.transform(xx, nn)
    e, n = np.asarray(e), np.asarray(n)
    comp = {o: np.zeros(e.shape + (3,), np.float32) for o in (WEST, p['east'])}
    got = {o: np.zeros(e.shape, bool) for o in comp}
    for i, s in enumerate(SCENES):
        idx, vals = level3(tci[i], e, n, got[s[1]])
        comp[s[1]].reshape(-1, 3)[idx] = vals
        got[s[1]].reshape(-1)[idx] = True
    cells = np.array([(N1 - n) / (CELL * 10) - 0.5, (e - E0) / (CELL * 10) - 0.5])
    replaced = 0
    qs = np.arange(5, 96, 5)
    for o in comp:
        todo = at_cells(p['cloudy'][o], cells) & got[o]
        clear = got[o] & ~todo
        for j, s in enumerate(PATCHES):
            if s[1] != o or not todo.any():
                continue
            idx, vals = level3(Cog(s, 'TCI'), e, n, np.zeros(e.shape, bool))
            alt = np.zeros(e.shape + (3,), np.float32)
            have = np.zeros(e.shape, bool)
            alt.reshape(-1, 3)[idx] = vals
            have.reshape(-1)[idx] = True
            have &= ~at_cells(p['patch_bad'][j], cells)
            ref = have & clear & (alt.max(axis=2) < 250) & (comp[o].max(axis=2) < 250)
            use = have & todo
            if ref.sum() < 20000 or not use.any():
                continue
            for ch in range(3):         # the other day rendered like this one, by a straight line per channel
                slope, icpt = np.polyfit(np.percentile(alt[..., ch][ref], qs), np.percentile(comp[o][..., ch][ref], qs), 1)
                alt[..., ch] = alt[..., ch] * slope + icpt
            soft = ndimage.uniform_filter(use.astype(np.float32), 3)[..., None]
            mixed = comp[o] + (np.clip(alt, 1, 255) - comp[o]) * soft
            np.copyto(comp[o], mixed, where=(have & (soft[..., 0] > 0))[..., None])
            todo &= ~use
            replaced += int(use.sum())
    p['overview_patched_px'] = replaced
    return comp, got, cells


def overview_compose(p, layers):
    """Balance and cross-fade the two orbit layers; fill what neither covers from the nearest pixel."""
    import numpy as np
    from scipy import ndimage
    comp, got, cells = layers
    part = {}
    for o in comp:
        share = ndimage.map_coordinates(cross_track(p, o), cells, order=1, mode='nearest')
        part[o] = np.clip(balanced(p, comp[o], share, o == WEST), 1, 255)
    w = ndimage.map_coordinates(p['w'], cells, order=1, mode='nearest')
    a, b, ga, gb = part[WEST], part[p['east']], got[WEST], got[p['east']]
    w = np.where(gb, np.where(ga, w, 0), 1)[..., None]
    out = b + (a - b) * w
    hole = ~(ga | gb)
    if hole.any():
        idx = ndimage.distance_transform_edt(hole, return_distances=False, return_indices=True)
        out = out[tuple(idx)]
    return out, int(hole.sum())


def scene_sources(stats):
    """Name every scene read, including candidates evaluated for cloud replacement."""
    out = []
    for s in SCENES + PATCHES:
        role = 'main' if s in SCENES else ('cloud patch' if s[0] in stats['cloud_patches']['by_scene']
                                            else 'overview / cloud candidate')
        out.append({'id': s[0], 'date': s[3], 'cloud_cover': s[4], 'orbit': s[1], 'product': s[6],
                    'url': Cog(s, 'TCI').url, 'sha256': s[8], 'role': role,
                    'scl_url': Cog(s, 'SCL').url, 'scl_sha256': s[10]})
    return out


def build(args):
    import multiprocessing
    import numpy as np
    from PIL import Image
    global _MOSAIC, _TO_UTM
    t_start = time.time()
    to_utm, to_game, worst = transformers()
    log(f'projection reproduces the control points to {worst * 1000:.2f} mm')
    cells, m = map_cells()
    log(f'{len(cells)} cells of 5 km contain map tiles (map stamp {m.get("stamp")})')
    RAW.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    fetch([(c, 0, c.size) for c in cogs('SCL', SCENES + PATCHES)])
    p = plan(cells, to_game)
    stats = {'scl_percent_of_map_cells_before_patching': scl_stats(*final_scl(p))}
    plan_patches(p)
    tci = ensure_raw(p)
    if args.fetch_only:
        write_lists()
        return 0
    layers = overview_layers(p, tci, to_utm)
    fit_balance(p, layers)
    stats['balance'] = dict(p['balance'], overlap_half_width_cells=p['dmid'])
    log(f'  west-to-east colour fit: {json.dumps(stats["balance"])}')
    mosaic, overlap = assemble(p, tci)
    stats.update(overlap)
    log(f'  orbit overlap after balancing: {json.dumps(overlap)}')
    stats['cloud_patches'] = apply_patches(p, mosaic)
    stats['cloud_patches']['overview_px'] = p.get('overview_patched_px', 0)
    log(f'  cloud patches: {json.dumps(stats["cloud_patches"])}')
    stats['scl_percent_of_map_cells'] = scl_stats(p['scl_final'], np.repeat(np.repeat(p['inside'], 5, axis=0), 5, axis=1))
    cloudy = sum(v for k, v in stats['scl_percent_of_map_cells'].items() if k.startswith(('cloud', 'thin')))
    log(f'  scene classification over the map cells: {json.dumps(stats["scl_percent_of_map_cells"])}')

    OUT.mkdir(parents=True, exist_ok=True)
    _MOSAIC, _TO_UTM = mosaic, to_utm
    t0 = time.time()
    total = np.zeros(3, np.int64)
    holes = size = 0
    smalls = {}
    with multiprocessing.get_context('fork').Pool(args.jobs) as pool:
        for k, (gx, gy, nbytes, h, s, small) in enumerate(pool.imap_unordered(make_tile, cells, chunksize=4)):
            total += s
            holes += h
            size += nbytes
            smalls[(gx, gy)] = small
            if (k + 1) % 200 == 0:
                log(f'  {k + 1} tiles, {size / 1e6:.1f} MB, {time.time() - t0:.0f} s')
    if holes:
        raise SystemExit(f'{holes} tile pixels fall on missing data')
    mean_rgb = [round(float(v), 2) for v in total / (len(cells) * PX * PX)]
    log(f'  {len(cells)} tiles, {size:,} bytes, mean colour {mean_rgb}')

    base, filled = overview_compose(p, layers)
    ov = np.rint(tone(base)).astype(np.float32)
    step = OV['metres_per_px']
    per = SIZE_M // step
    for (gx, gy), small in smalls.items():
        c0 = (gx * SIZE_M - OV['x0']) // step
        r0 = (OV['north1'] - (gy + 1) * SIZE_M) // step
        ov[r0:r0 + per, c0:c0 + per] = small
    path = OUT / 'overview.webp'
    tmp = path.with_name(path.name + '.tmp')
    Image.fromarray(np.rint(ov).astype(np.uint8)).save(tmp, 'WEBP', quality=QUALITY, method=6)
    os.replace(tmp, path)
    size += path.stat().st_size
    log(f'  overview {ov.shape[1]}x{ov.shape[0]}, {path.stat().st_size:,} bytes, {filled} px filled from the nearest edge')

    stale = sorted(f.name for f in OUT.glob('g_*.webp') if tuple(map(int, f.stem.split('_')[1:])) not in smalls)
    if stale:
        raise SystemExit(f'{len(stale)} tile files in {OUT} are not part of this build, e.g. {stale[0]}')
    manifest = {
        'size_m': SIZE_M, 'px': PX, 'metres_per_px': MPP,
        'tiles': [[gx, gy] for gx, gy in cells],
        'overview': {'file': 'overview.webp', **OV},
        'mean_rgb': mean_rgb,
        'source': {
            'data': 'Copernicus Sentinel-2 Level-2A true-colour image (TCI), 10 m, main scenes at processing baseline 05.12, '
                    'from the Earth Search open-data catalogue on AWS (collection sentinel-2-c1-l2a)',
            'licence': LICENCE,
            'licence_url': LICENCE_URL,
            'attribution': ATTRIBUTION,
            'catalogue': f'{STAC}/collections/{COLLECTION}',
            'scenes': scene_sources(stats),
            'processing': (
                f'Sentinel-2B scenes of 2026-03-11 (relative orbit 135) and Sentinel-2C scenes of 2026-03-09 '
                f'(relative orbit 35, the west) pasted on their common UTM 35S 10 m lattice and cross-faded over '
                f'{FADE_M // 1000} km in the middle of their overlap; colour balanced across track with one straight '
                f'line per channel fitted in the overlap (gain {p["balance"]["gain"]}, offset {p["balance"]["offset"]} '
                f'from west to east, half applied to each orbit at the seam, none beyond the sub-satellite track); '
                f'{stats["cloud_patches"]["replaced"]} places with cloud or cloud shadow ({stats["cloud_patches"]["replaced_km2"]} km2 '
                f'with their 300 m margins) replaced from the scenes marked "cloud patch", matched to their surroundings; '
                f'resampled once with a cubic spline to the game projection; one tone curve '
                f'out = 255 * (TCI / 255) ^ (1 / {GAMMA}) on all channels (TCI is linear reflectance, 0.2 = 255); '
                f'WebP quality {QUALITY}. Overview: 10 x 10 mean of the tiles where they exist, elsewhere the 80 m '
                f'overview level of the main scenes with the same balance and tone curve, with separate cloud patches. '
                f'Not sharpened, saturation unchanged.'),
            'gamma': GAMMA,
            'cloud_percent_scl': round(cloudy, 4),
            'cloud_shadow_percent_scl': stats['scl_percent_of_map_cells'].get('cloud shadow', 0.0),
            'map_stamp': m.get('stamp'),
        },
        'bytes': size, 'files': len(cells) + 1,
    }
    tmp = OUT / 'index.json.tmp'
    tmp.write_text(json.dumps(manifest, separators=(',', ':')) + '\n')
    os.replace(tmp, OUT / 'index.json')
    (CACHE / 'build-stats.json').write_text(json.dumps(stats, indent=1) + '\n')
    if not OFFLINE:
        write_lists()
    log(f'wrote {manifest["files"]} images, {size:,} bytes, in {time.time() - t_start:.0f} s')
    return 0


# ---------------------------------------------------------------------------- check

HOLE = 1            # a pixel whose three channels are all <= HOLE counts as missing data


def cloud_like(rgb):
    """Bright, colourless pixels that survive a 3 x 3 opening: cloud, but also large white roofs,
    tailings and salt pans, so this is an upper bound on cloud."""
    import numpy as np
    from scipy import ndimage
    a = rgb.astype(np.int16)
    bright = (a.min(axis=2) >= 222) & ((a.max(axis=2) - a.min(axis=2)) <= 22)
    return ndimage.binary_opening(bright, structure=np.ones((3, 3), bool)) if bright.any() else bright


def check():
    import numpy as np
    from PIL import Image
    from scipy import ndimage
    bad = []
    man = json.loads((OUT / 'index.json').read_text())
    keys = ['size_m', 'px', 'metres_per_px', 'tiles', 'overview', 'mean_rgb', 'source', 'bytes', 'files']
    if list(man) != keys:
        bad.append(f'manifest keys are {list(man)}')
    if (man['size_m'], man['px'], man['metres_per_px']) != (SIZE_M, PX, MPP):
        bad.append('manifest grid differs from 5000 m / 500 px / 10 m')
    if man['overview'] != {'file': 'overview.webp', **OV}:
        bad.append('manifest overview block differs')
    for k in ('data', 'licence', 'licence_url', 'attribution', 'scenes', 'processing'):
        if not man['source'].get(k):
            bad.append(f'manifest source.{k} is missing')
    if not man['source']['attribution'].startswith('Contains modified Copernicus Sentinel data 20'):
        bad.append('attribution text is not the notice the licence requires')
    tiles = [tuple(t) for t in man['tiles']]
    if len(set(tiles)) != len(tiles) or tiles != sorted(tiles):
        bad.append('manifest tiles are not unique and sorted')
    names = {f'g_{gx}_{gy}.webp' for gx, gy in tiles}
    on_disk = {f.name for f in OUT.iterdir()}
    for label, group in (('missing', names - on_disk), ('unlisted', on_disk - names - {'overview.webp', 'index.json'})):
        if group:
            bad.append(f'{len(group)} {label} files, e.g. {sorted(group)[0]}')
    if (MAP / 'index.json').exists():
        cells, m = map_cells()
        if cells != tiles:
            bad.append(f'tiles differ from the 5 km cells of public/map/index.json '
                       f'({len(set(cells) - set(tiles))} cells without a tile, {len(set(tiles) - set(cells))} tiles without a cell)')
        map_note = f'match the {len(cells)} cells of map stamp {m.get("stamp")}'
    else:
        map_note = 'public/map/index.json not present, cells not compared'

    total = np.zeros(3, np.int64)
    size = holes = worst_holes = cloud = decoded = 0
    cloud_tiles = []
    dark = []
    edges, small = {}, {}
    inner = [0.0, 0]
    for gx, gy in tiles:
        path = OUT / f'g_{gx}_{gy}.webp'
        if not path.exists():
            continue
        size += path.stat().st_size
        try:
            with Image.open(path) as im:
                fmt, mode, dims = im.format, im.mode, im.size
                a = np.asarray(im.convert('RGB'))
        except Exception as exc:        # any decoding failure is a finding, not a crash
            bad.append(f'{path.name} does not decode: {exc}')
            continue
        if (fmt, mode, dims) != ('WEBP', 'RGB', (PX, PX)):
            bad.append(f'{path.name} is {fmt} {mode} {dims}')
            continue
        decoded += 1
        total += a.reshape(-1, 3).sum(axis=0, dtype=np.int64)
        h = int((a.max(axis=2) <= HOLE).sum())
        holes += h
        worst_holes = max(worst_holes, h)
        c = int(cloud_like(a).sum())
        cloud += c
        if c:
            cloud_tiles.append((c, gx, gy))
        dark.append(np.percentile(a[::4, ::4].reshape(-1, 3), 1, axis=0))
        b = a.astype(np.int16)
        edges[(gx, gy)] = (b[0], b[-1], b[:, 0], b[:, -1])
        inner[0] += float(np.abs(b[:, 1:] - b[:, :-1]).mean() + np.abs(b[1:] - b[:-1]).mean()) / 2
        inner[1] += 1
        small[(gx, gy)] = a.reshape(PX // 10, 10, PX // 10, 10, 3).mean(axis=(1, 3))
    n_px = max(1, decoded * PX * PX)
    mean_rgb = total / n_px
    if any(abs(mean_rgb[i] - man['mean_rgb'][i]) > 0.5 for i in range(3)):
        bad.append(f'mean_rgb is {[round(float(v), 2) for v in mean_rgb]}, manifest says {man["mean_rgb"]}')
    if worst_holes > 25:
        bad.append(f'no-data holes: up to {worst_holes} black pixels in one tile')

    # continuity across tile borders, against the pixel-to-pixel difference inside tiles
    seam = [0.0, 0]
    for (gx, gy), (top, bottom, left, right) in edges.items():
        if (gx + 1, gy) in edges:
            seam[0] += float(np.abs(right - edges[(gx + 1, gy)][2]).mean())
            seam[1] += 1
        if (gx, gy + 1) in edges:
            seam[0] += float(np.abs(top - edges[(gx, gy + 1)][1]).mean())
            seam[1] += 1
    seam_ratio = (seam[0] / max(1, seam[1])) / max(1e-9, inner[0] / max(1, inner[1]))
    if not 0.7 < seam_ratio < 1.3:
        bad.append(f'neighbouring tiles do not continue each other (border/interior difference ratio {seam_ratio:.2f})')

    ov_note = 'missing'
    path = OUT / 'overview.webp'
    if path.exists():
        size += path.stat().st_size
        try:
            with Image.open(path) as im:
                fmt, mode, dims = im.format, im.mode, im.size
                ov = np.asarray(im.convert('RGB'))
        except OSError as exc:
            print(f'FAIL {path.name} does not decode: {exc}')
            return 1
        step = OV['metres_per_px']
        want = ((OV['x1'] - OV['x0']) // step, (OV['north1'] - OV['north0']) // step)
        if (fmt, mode, dims) != ('WEBP', 'RGB', want):
            bad.append(f'overview.webp is {fmt} {mode} {dims}, expected {want}')
        else:
            oh = int((ov.max(axis=2) <= HOLE).sum())
            if oh > 25:
                bad.append(f'overview has {oh} black pixels')
            diff, per = [], SIZE_M // step
            for (gx, gy), s in small.items():
                c0, r0 = (gx * SIZE_M - OV['x0']) // step, (OV['north1'] - (gy + 1) * SIZE_M) // step
                diff.append(float(np.abs(ov[r0:r0 + per, c0:c0 + per] - s).mean()))
            worst = max(diff) if diff else 0.0
            if worst > 8:
                bad.append(f'overview differs from a tile by {worst:.1f} levels on average: wrong position or orientation')
            ov_note = (f'{dims[0]}x{dims[1]}, {oh} black px, mean difference from the tiles '
                       f'{np.mean(diff) if diff else 0:.2f} levels (worst tile {worst:.2f})')
    if size != man['bytes'] or decoded + int(path.exists()) != man['files']:
        bad.append(f'{decoded + int(path.exists())} files and {size:,} bytes on disk, manifest says {man["files"]} and {man["bytes"]:,}')

    dark = np.array(dark) if dark else np.zeros((1, 3))
    haze = dark[:, 2]
    src = man['source']
    print(f'tiles: {decoded} of {len(tiles)} decode as {PX}x{PX} RGB WebP; {map_note}')
    print(f'bytes: {size:,} in {decoded + int(path.exists())} images (manifest {man["bytes"]:,} in {man["files"]})')
    print(f'mean_rgb: {[round(float(v), 2) for v in mean_rgb]} (manifest {man["mean_rgb"]})')
    print(f'no-data: {holes} pixels with all channels <= {HOLE} in the tiles ({100 * holes / n_px:.5f} %), at most {worst_holes} in one tile')
    print(f'tile borders: border/interior difference ratio {seam_ratio:.3f} over {seam[1]} shared edges (1.0 = seamless)')
    print(f'overview: {ov_note}')
    print(f'cloud estimate from the pixels: {100 * cloud / n_px:.4f} % bright colourless pixels (upper bound: includes white '
          f'roofs and tailings) in {len(cloud_tiles)} tiles; scene classification at build time: '
          f'{src.get("cloud_percent_scl")} % cloud, {src.get("cloud_shadow_percent_scl")} % cloud shadow')
    if cloud_tiles:
        print('  most affected tiles: ' + ', '.join(f'g_{gx}_{gy} {100 * c / PX / PX:.1f} %' for c, gx, gy in sorted(cloud_tiles, reverse=True)[:6]))
    print(f'haze estimate: darkest 1 % of blue per tile has median {np.median(haze):.0f}, 95th percentile {np.percentile(haze, 95):.0f}, '
          f'max {haze.max():.0f} of 255 ({int((haze > np.median(haze) + 25).sum())} tiles more than 25 above the median)')
    for b in bad:
        print('FAIL', b)
    print('ground check ' + ('FAILED' if bad else 'OK'))
    return 1 if bad else 0


# ---------------------------------------------------------------------------- registration

REG_MIN = 0.35      # lowest correlation between water outline and dark pixels for a cell to count


def water_masks(cells):
    """Fraction of each 10 m pixel covered by OpenStreetMap water, per 5 km cell, from tiles.pack."""
    import numpy as np
    from PIL import Image, ImageDraw
    m = json.loads((MAP / 'index.json').read_text())
    water = m['area_types'].index('water')
    index = json.loads((MAP / 'tiles.idx.json').read_text())
    per = round(SIZE_M / m['tile'])
    unit = m['unit']
    ss = 4                              # supersampling
    scale = unit * ss / MPP             # stored units -> supersampled pixels
    with open(MAP / 'tiles.pack', 'rb') as fp:
        for gx, gy in cells:
            img = None
            for ty in range(gy * per, (gy + 1) * per):
                for tx in range(gx * per, (gx + 1) * per):
                    span = index.get(f'{tx}_{ty}')
                    if not span:
                        continue
                    fp.seek(span[0])
                    t = json.loads(gzip.decompress(fp.read(span[1])))
                    for rec in t.get('a', []):
                        if rec[0] != water:
                            continue
                        if img is None:
                            img = Image.new('L', (PX * ss, PX * ss), 0)
                            draw = ImageDraw.Draw(img)
                        ox, oy = (tx - gx * per) * m['tile'] / unit, (ty - gy * per) * m['tile'] / unit
                        def ring(xy):
                            return [((xy[i] + ox) * scale, PX * ss - (xy[i + 1] + oy) * scale) for i in range(0, len(xy), 2)]
                        draw.polygon(ring(rec[1]), fill=255)
                        for hole in (rec[2] if len(rec) > 2 else []):
                            draw.polygon(ring(hole), fill=0)
            if img is not None:
                a = np.asarray(img, np.float32) / 255.0
                # Consume one cell at a time instead of retaining the province's masks.
                yield (gx, gy), a.reshape(PX, ss, PX, ss).mean(axis=(1, 3))


def register():
    """Offset of the imagery against OpenStreetMap water outlines, by correlation per 5 km cell."""
    import numpy as np
    from PIL import Image
    cells = sorted(tuple(map(int, f.stem.split('_')[1:])) for f in OUT.glob('g_*.webp'))
    reach = 6
    rows = []
    pooled = np.zeros((2 * reach + 1, 2 * reach + 1))
    for (gx, gy), mask in water_masks(cells):
        frac = float(mask.mean())
        if not 0.01 <= frac <= 0.6:
            continue
        with Image.open(OUT / f'g_{gx}_{gy}.webp') as im:
            a = np.asarray(im.convert('RGB')).astype(np.float32)
        lum = a @ np.array([0.299, 0.587, 0.114], np.float32)
        lum = np.minimum(lum, np.percentile(lum, 60))      # water is dark; ignore how bright the land is
        core = slice(reach, PX - reach)
        mm = mask[core, core]
        mm = mm - mm.mean()
        mask_energy = float((mm * mm).sum())
        score = np.zeros((2 * reach + 1, 2 * reach + 1))
        for dr in range(-reach, reach + 1):
            for dc in range(-reach, reach + 1):
                piece = lum[reach + dr:PX - reach + dr, reach + dc:PX - reach + dc]
                piece = piece - piece.mean()
                score[dr + reach, dc + reach] = -float((mm * piece).sum()) / math.sqrt(mask_energy * float((piece * piece).sum()) + 1e-9)
        pr, pc = np.unravel_index(np.argmax(score), score.shape)
        if score[pr, pc] < REG_MIN or not (0 < pr < 2 * reach and 0 < pc < 2 * reach):
            continue
        pooled += score * frac
        def peak(lo, mid, hi):
            d = lo - 2 * mid + hi
            return 0.0 if d >= 0 else 0.5 * (lo - hi) / d
        dr = pr - reach + peak(score[pr - 1, pc], score[pr, pc], score[pr + 1, pc])
        dc = pc - reach + peak(score[pr, pc - 1], score[pr, pc], score[pr, pc + 1])
        # the image had to be read dr rows down and dc columns right of the outline to match it
        rows.append((gx, gy, dc * MPP, -dr * MPP, float(score[pr, pc]), frac))
    if not rows:
        print('no cell has enough water to measure')
        return 1
    r = np.array([row[2:5] for row in rows])
    east, north = np.median(r[:, 0]), np.median(r[:, 1])
    spread = np.hypot(r[:, 0] - east, r[:, 1] - north)
    pr, pc = np.unravel_index(np.argmax(pooled), pooled.shape)
    if 0 < pr < 2 * reach and 0 < pc < 2 * reach:
        def vertex(lo, mid, hi):
            d = lo - 2 * mid + hi
            return 0.0 if d >= 0 else 0.5 * (lo - hi) / d
        p_north = -(pr - reach + vertex(pooled[pr - 1, pc], pooled[pr, pc], pooled[pr + 1, pc])) * MPP
        p_east = (pc - reach + vertex(pooled[pr, pc - 1], pooled[pr, pc], pooled[pr, pc + 1])) * MPP
        print(f'all cells pooled (correlation surfaces summed, weighted by water share): {p_east:+.1f} m east, {p_north:+.1f} m north')
    print(f'{len(rows)} cells with 1-60 % OpenStreetMap water and correlation >= {REG_MIN} '
          f'(map stamp {json.loads((MAP / "index.json").read_text()).get("stamp")})')
    print(f'imagery relative to the water outlines: median {east:+.1f} m east, {north:+.1f} m north '
          f'({math.hypot(east, north):.1f} m); mean {r[:, 0].mean():+.1f} m east, {r[:, 1].mean():+.1f} m north')
    print(f'scatter of single cells about the median: median {np.median(spread):.1f} m, 90th percentile {np.percentile(spread, 90):.1f} m')
    gxs, gys = np.array([row[0] for row in rows]), np.array([row[1] for row in rows])
    for name, sel in (('west half', gxs < np.median(gxs)), ('east half', gxs >= np.median(gxs)),
                      ('south half', gys < np.median(gys)), ('north half', gys >= np.median(gys))):
        if sel.sum() >= 3:
            print(f'  {name}: {int(sel.sum())} cells, median {np.median(r[sel, 0]):+.1f} m east, {np.median(r[sel, 1]):+.1f} m north')
    best = sorted(rows, key=lambda row: -row[4])[:8]
    print('  strongest cells: ' + '; '.join(f'g_{gx}_{gy} {e:+.0f}/{n:+.0f} m (r {s:.2f})' for gx, gy, e, n, s, _ in best))
    return 0


def main():
    global OUT, OFFLINE
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--check', action='store_true', help='verify public/map/ground without rebuilding')
    ap.add_argument('--register', action='store_true', help='measure the offset against OpenStreetMap water in the map tiles')
    ap.add_argument('--download', action='store_true', help='fetch every raw file completely and verify it')
    ap.add_argument('--fetch-only', action='store_true', help='fetch the byte ranges a build reads, then stop')
    ap.add_argument('--offline', action='store_true', help='read only cached source blocks and fail if any are missing')
    ap.add_argument('--output', type=Path, help='build or verify a separate ground directory')
    ap.add_argument('--jobs', type=int, default=min(6, os.cpu_count() or 1), help='processes that write tiles')
    ap.add_argument('--connections', type=int, default=CONNECTIONS, help='parallel downloads')
    args = ap.parse_args()
    if args.offline and (args.download or args.fetch_only):
        ap.error('--offline cannot be combined with --download or --fetch-only')
    OFFLINE = args.offline
    if args.output:
        OUT = args.output.resolve()
    globals()['CONNECTIONS'] = max(1, args.connections)
    if args.check:
        return check()
    if args.register:
        return register()
    if args.download:
        return download_all()
    return build(args)


if __name__ == '__main__':
    sys.exit(main())
