# Map accuracy audit, first pass

Date 2026-12-17. Pack stamp `49ff3a88f1d7` (the build described in MAP.md on that date). Everything here was read from the pack without changing it. The one file written outside this folder is `public/map/landmarks.json`.

## What was checked

| Check | Coverage | Result |
| --- | --- | --- |
| Heights of landmark buildings against published figures | 29 buildings matched to a footprint, 5 not located | 11 need correcting, 12 agree within 3 m, 5 have conflicting sources, 1 needs a closer look |
| Implausible tagged heights | all 4,064,360 building records | 244 flagged |
| Pack geometry over satellite imagery | 12 sites rendered, 7 inspected by eye | roads sit on the imagery; building coverage is thin in informal settlements and new developments |
| Duplicate (nested) outlines | 938 random tiles, 103,710 outlines | 7 cases, negligible |
| Ground elevation at airports | 6 aerodromes | inconclusive, see below |

Not done in this pass: no numeric position-error measurement (the imagery comparison is by eye), no road-network completeness test against an independent dataset, no check of road widths, lanes or speed limits, and no comparison with Google Maps. Google Maps and its satellite view may be looked at to spot errors, but nothing may be traced or copied from them into the pack.

## 1. Landmark heights

Full table: [landmark-heights.csv](landmark-heights.csv). Reference heights come from the CTBUH/CVU Skyscraper Center pages for Johannesburg and Pretoria (read 2026-12-17), and from Wikidata (CC0) or Wikipedia where CTBUH has no page in its city top ten. Each row says which.

Corrections delivered in `public/map/landmarks.json` (11 entries):

| Building | Pack | Reference | Error |
| --- | ---: | ---: | ---: |
| Civitas Building, Pretoria | 16.8 m (estimate) | 112.8 m | −96.0 m |
| Southern Life Centre | 60.0 m | 138.0 m | −78.0 m |
| Michelangelo Towers | 71.8 m (estimate) | 140.0 m | −68.2 m |
| Carlton Centre | 222.5 m | 201.2 m | +21.3 m |
| ABSA Tower, Johannesburg | 120.0 m | 140.0 m | −20.0 m |
| PwC Tower, Waterfall | 87.5 m | 106.0 m | −18.5 m |
| Radio Park (SABC) | 140.0 m | 150.9 m | −10.9 m |
| Telkom Tower South, Pretoria | 108.0 m | 118.9 m | −10.9 m |
| SA Reserve Bank, Pretoria | 142.0 m | 148.0 m | −6.0 m |
| Marble Towers | 148.0 m | 152.1 m | −4.1 m |
| Trust Bank Centre | 136.0 m | 140.0 m | −4.0 m |

Notes for whoever applies the file:

- `lat`/`lon` is a point inside the footprint to change. `height_m` is the top of the structure and `height_kind` says which measure it is. `footprints_at_point` is how many pack records contain the point: it is 2 for Michelangelo Towers (a 938 m² shaft and a 340 m² crown, concentric), so apply the height to the tallest record there or to both.
- **Carlton Centre is too tall, not too short.** OpenStreetMap's 222.5 m is the height to the tip of the rooftop mast. CTBUH gives 201.2 m architectural and 222.5 m to tip.
- Civitas is one 8,189 m² outline covering podium and tower. At 112.8 m the whole block becomes a slab. It is still closer than 16.8 m.
- Southern Life Centre and PwC Tower rest on Wikidata/Wikipedia only.

Left alone, with reasons in the CSV: Sandton City Office Tower (110 m in OSM, 141 m on Wikipedia), Schlesinger Building (70 m against 110 m), UCS Building/Braamfontein Gate (120 against 128), Kine Centre (128 against 123), 11 Diagonal Street (82 against 75) and KwaDukuza eGoli Tower 1 (130 against 140, built from several parts). Not located by name in OpenStreetMap: Carlton Hotel (119 m), Agricultural Union Centre (110 m), Poyntons Building (110 m), Saambou Bank Building (102 m) and Kruger Park (100 m).

## 2. Importer findings

**A tagged outline height is lost when the outline is replaced by untagged parts.** OSM way 851859415 "Michelangelo Towers" carries `height=140` and `building:levels=34`. Its two `building:part` members have no height, so the pack stores them as estimates of 60.1 m and 71.8 m. The Forum next door (way 851859408, `height=61`) is stored as four parts estimated at 63.5 to 83.5 m. Suggested rule: a part without its own height inherits the height of the outline that contains it. How many buildings this affects province-wide was not counted.

**Implausible tagged heights are taken as given.** [height-anomalies.csv](height-anomalies.csv) lists 244 records:

| Flag | Records | Worst examples |
| --- | ---: | --- |
| House, shed, garage, hut or roof taller than 25 m | 8 | a 69 m² house at 333 m (−25.517976, 28.042655); houses at 80.5 m, 74 m, 55 m and 38.5 m |
| Base at or above the top | 4 | top 45.5 m with base 120.9 m (−26.189534, 28.044995); top 33.3 m with base 102.3 m |
| Stand-alone footprint under 30 m² at 40 m or more | 1 | a 17 m² tower at 85 m, possibly a real mast |
| Residential over 120 m | 1 | Ponte Tower, which is correct |
| Tagged height of 1.0 m | 230 | mostly 36 to 37 m² outlines south of Meyerton, probably pylon bases or tanks |

Suggested rule: for house, shed, garage and hut, ignore a height tag above about 20 m and fall back to the estimate; drop a base that is not below the top.

**Outlines with only some of their parts mapped lose the rest of the building** (found 2026-12-18). `tools/osm_tiles.py` drops every outline that holds a part's representative point and draws the parts alone. Where mappers drew only the towers of a mall or a station as parts, the podium under them is not drawn at all. [parts-cover.csv](parts-cover.csv), from `scripts/parts-cover.mjs`, measures each such outline:

- 561 outlines are dropped for their parts.
- 326 of them are covered less than 90% by their parts, and 96 less than half.
- About 614,000 m² of floor plan is missing from the game.

The worst cases:
- Sandton City (way 223646718): 114,454 m², four tower parts, 7% covered, so about 106,000 m² of mall is missing. The game shows the Sandton Sun, Atrium and office tower standing on open ground.
- An unnamed block in Braamfontein (way 762808607): 17,000 m² missing.
- An unnamed block in Pretoria (way 21567862): 15,500 m² missing.
- Park Station: 13,500 m² missing (63% covered).
- Old Chadrien Place, the Sasol Building, Nedbank Plaza in Pretoria, Telkom Towers South, Eris Tower and the Union Buildings (69% covered).

The coverage figures ignore courtyards (inner rings), which makes them a little too low for buildings like the Union Buildings.

Suggested rule: drop an outline only when its parts cover at least 90% of it. Otherwise keep it, with a height no taller than its lowest part that stands on the ground. That way an outline tagged with the tower's height doesn't become a 140 m slab. Michelangelo Towers is pinned in landmarks.json for the same reason.

**Mast tips are stored as roof heights.** Besides the Carlton Centre, any OSM `height` that includes an antenna will draw the roof too high. Radio Park is the reverse case: 140 m in OSM, 150.9 m roof and 166.4 m tip.

## 3. Pack geometry over satellite imagery

Tool: `scripts/overlay.py` draws pack roads (red, service roads orange) and building outlines over Esri World Imagery at zoom 18, about 0.54 m per pixel, 520 m windows. The pictures are in `~/need-for-kassie-audit/overlays/` on the development machine, outside the project, because the imagery is not ours to redistribute. The imagery is undated and has its own position error of a few metres, so this is a comparison by eye.

Outline colours: cyan for OpenStreetMap, yellow for Microsoft, magenta for Google Open Buildings.

Until 2026-12-18 the script had two faults, and the six sites below the CBD rows were redrawn after both were fixed:
- It coloured only `building_src` 4 yellow, so most Microsoft outlines showed as cyan and Google ones were not told apart.
- It skipped any outline with no corner inside the window, so a building larger than the window disappeared.

| Site | Centre | Seen |
| --- | --- | --- |
| Johannesburg CBD | −26.2050, 28.0440 | Streets on the grid. 291 OSM outlines, detailed. Outlines sit at ground position while roofs lean in the off-nadir image, as expected. |
| Soweto, Orlando West | −26.2380, 27.9080 | Streets on the imagery. 617 Microsoft outlines match houses to within a few metres. Some school blocks and one hall have no outline or a partial one. |
| Alexandra | −26.1040, 28.0980 | Streets on the imagery. 1,103 Microsoft outlines; in shack clusters they are jumbled and do not match single roofs. |
| Diepsloot | −25.9330, 28.0120 | Streets on the imagery, footpaths absent. In the informal northern half roughly half of the visible roofs have an outline (not counted). No OSM buildings at all. |
| Waterfall, Mall of Africa | −26.0150, 28.1070 | Mall outline fits. At least two office blocks north of the mall have no outline from either source. Mall of Africa is stored at 6.1 m, from a storey tag. |
| OR Tambo terminals | −26.1330, 28.2310 | Well mapped. Service roads tagged on the parkade roof and the airside apron road are in the pack and run through or beside the terminal at ground level. |
| Pretoria Church Square | −25.7461, 28.1881 | Very good. 119 OSM outlines, detailed down to the courtyards of the Old Raadsaal and the Palace of Justice. The roads around the square follow its curves. |
| Sandton | −26.1070, 28.0550 | The streets fit. The towers have outlines (OSM and Google). Most of Sandton City's mall roof has no building: see "Outlines with only some of their parts mapped" in §2. |
| Tembisa | −25.9960, 28.2270 | The streets fit. 1,167 Microsoft outlines cover nearly every house; a few merge a house with its backyard room. School blocks are outlined. |
| Mamelodi | −25.7100, 28.3600 | The streets fit, and Microsoft outlines cover the houses. A row of small Google outlines lines the main road east of the junction (stalls or containers). |
| Vereeniging | −26.6730, 27.9260 | The grid fits. Microsoft covers the town houses and offices; a sawtooth-roofed building comes as Google strips. The hospital and school (OSM) fit. |
| Soshanguve | −25.5300, 28.1000 | The streets fit, and Microsoft covers the houses. The church (OSM) and the school blocks fit. Small Google outlines on the school field are white shelters, not false hits. |

What this suggests: road position is not the problem. Google outlines rarely sit on roads: in 150 random tiles, 0.23% of Google outlines have their centre on a carriageway, against 0.21% for OpenStreetMap. The gaps are buildings missing where the Microsoft imagery predates construction or where roofs are too small and dense to separate, and roads on structures (parkade decks) drawn on the ground.

## 4. Smaller checks

- **Nested outlines.** In 938 random tiles, 7 of 96,853 Microsoft outlines have their centre inside a larger Microsoft outline, and none sit inside an OSM outline. The de-duplication in the importer works.
- **Airports.** Published aerodrome elevations against the pack surface at the Wikipedia coordinate: Rand −3.4 m, Swartkop −8.6 m, Grand Central −9.2 m, Waterkloof −11.8 m, Lanseria −19.0 m, OR Tambo −26.4 m. An aerodrome elevation is the highest point of the landing area and the coordinates are coarse, so these differences mostly measure where the point fell. At five of the six the published figure lies inside the range of the pack surface within 1.5 km; at OR Tambo the highest pack sample in that radius is 1,688.3 m against 1,694 m. Not evidence of a terrain error.
- **Road widths and lanes** (checked 2026-12-18). OpenStreetMap is still the best open source, and the importer already turns `lanes` into a carriageway width (`tools/osm_tiles.py`, `LANE` per lane plus a shoulder). Share of Gauteng ways that carry the tags:

  | Class | Ways | `lanes` | `width` |
  | --- | ---: | ---: | ---: |
  | motorway | 4,467 | 94.6% | 0.0% |
  | trunk | 758 | 75.5% | 0.0% |
  | primary | 11,490 | 85.1% | 0.0% |
  | secondary | 18,441 | 85.8% | 0.0% |
  | tertiary | 16,928 | 70.0% | 0.2% |
  | unclassified | 14,366 | 13.9% | 0.3% |
  | residential | 243,028 | 13.7% | 0.0% |

  Links are counted under their class. Main roads are well covered. Residential streets mostly use the importer's default width.

  Other sources:
  - Overture Maps transportation has `lanes` and `width_rules` and is ODbL, but in South Africa it is derived from OpenStreetMap and adds nothing new.
  - Two layers have WIDTH and LANES fields but state no open licence, so under the project's licence rule they can't be used:
    - the CSIR-hosted national roads layer, built from SANRAL data;
    - the World Bank's 2008 South African roads file.
  - No open City of Johannesburg or City of Tshwane road-centreline data with widths was found.
  - Improving residential widths would mean adding `lanes` or `width` tags in OpenStreetMap itself, from people's own survey, not copied from imagery products.

## 5. Building looks (2026-12-18)

94% of the pack's outlines carry no type: OpenStreetMap says `building=yes` and the Microsoft and Google outlines say nothing, so `city.js` guessed each facade from height and area alone. Every outline under 45 m² became a zinc shack, in Sandhurst as well as in Diepsloot. `scripts/looks-build.mjs` infers a look for every building in pack `b4379e618f04` and writes `public/map/looks.pack`, `looks.idx.json` and `looks.json`. `public/looks.js` reads them; its header has the record layout and the code tables.

What it uses, all openly licensed:

- The outline's area, its orientation and its height.
- Its neighbours within 40 m: buildings per hectare, the share under 45 m², the median area and the median height. Dense, small and irregular means an informal settlement; dense on a grid means a township; big and tall means an inner city.
- OpenStreetMap: about 10,000 land use areas (residential, industrial, commercial, retail, schools, churches, clinics, malls, and 69 `residential=irregular_settlement` areas) and 13,557 shops, bars, takeaways, schools, churches and clinics. Only their kinds are kept, never their names. A mapped business gives the building it stands in (or the nearest within 10 m) a sign kind.

Result: 1.62M houses, 1.17M township houses, 1.13M outbuildings, 821k shacks, 581k backyard shacks, 57k warehouses, 24k school buildings, 9.4k shops, 6.6k blocks of flats, 4.1k shops with floors over them, 3k clinic buildings, 2k offices, 1.5k churches, 1.4k malls, 395 towers and 25k left to `city.js`. `tests/looks.test.mjs` checks four places: Diepsloot, Soweto, Sandhurst and the Joburg CBD.

Known limits:

- In Alexandra and parts of Soweto, Microsoft and Google join neighbouring shacks into one outline. A joined outline in a dense pocket of small neighbours (at least 40 buildings a hectare, neighbour median under 90 m²) is only read as a shack when it is small enough to be one (drawn() in public/dwellings.js says); the rest still read as houses. At the Alexandra sample point that took shacks from 19 to 92 buildings and houses from 106 to 33.
- Township extensions (RDP and bonded houses on their own plots) are told from suburbs by their neighbours' median size, under 80 m². Old suburbs of small cottages (Brixton, Melville) get some township houses as a result, about one house in ten.
- Office parks with no land use mapped read as houses.
- Low buildings in the pack are almost all exactly 3.0 m high (p10, p50 and p90 for houses), which is a wall height with no roof. `looks.js` `height()` caps absurd tagged heights per look; for example, a house over 20 m falls back to 3–9 m.

To rebuild after a pack rebuild (`S` is any scratch directory; about 3 minutes on one core):

```
osmium extract -b 27.03,-27.16,29.11,-25.08 data/osm/south-africa-261215.osm.pbf -o $S/gp.osm.pbf -s smart
osmium tags-filter $S/gp.osm.pbf nwr/landuse=residential,industrial,commercial,retail,institutional,religious,education,construction \
  nwr/residential nwr/shop nwr/amenity=bar,pub,biergarten,nightclub,fast_food,restaurant,cafe,place_of_worship,school,college,university,hospital,clinic,doctors,pharmacy,fuel,marketplace,bank,post_office,police,car_wash,townhall,community_centre,library,kindergarten \
  nwr/craft nwr/office nwr/place=neighbourhood,suburb,quarter -o $S/ctx.osm.pbf
osmium export $S/ctx.osm.pbf -f geojsonseq -o $S/ctx.geojsonseq --add-unique-id=type_id
node data/audit/scripts/looks-context.mjs $S/ctx.geojsonseq $S/context.json
node --max-old-space-size=4096 data/audit/scripts/looks-build.mjs $S/context.json
```

To see why a building got its look, run `looks-build.mjs $S/context.json --sample lat,lon …` for per-place counts. Add `DETAIL=house` (or any other look) to print each building's features.

## Reproducing

The scripts in `scripts/` are the ones that produced these files. They read `public/map` and write to this folder, to `public/map/landmarks.json` and to `~/need-for-kassie-audit/`. They were run with `python3 -I` from a scratch directory holding all of them; paths at the top of `packlib.py`, `gen_heights.py` and `overlay.py` are absolute and need editing on another machine. `packlib.py` checks its projection against the six control points in the manifest (worst error 0.0001 m).
