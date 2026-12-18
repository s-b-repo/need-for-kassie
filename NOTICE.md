# Notices: data, voices and licences

## The map is an open database

The map pack in `public/map/` and the files the tools derive from OpenStreetMap are produced works and derived databases of OpenStreetMap:

- the tiles (`tiles.pack`), heights and index;
- `barriers.json`, `power.json`, `shops.json`, `cameras.json`, `zones.json` and `boards.json`;
- the building looks pack (`looks.pack`).

These are made available under the [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/) (ODbL). The individual contents are under the [Database Contents Licence 1.0](https://opendatacommons.org/licenses/dbcl/1-0/). If you publicly use or adapt them, you must:

- credit OpenStreetMap;
- keep these databases open;
- release any database you derive from them under the ODbL as well.

The tools in `tools/` and `data/audit/scripts/` rebuild them from the sources below. `tiles.pack` is too big for git; it's attached to the GitHub Release named after the pack's stamp, and `sh tools/get-map.sh` downloads it.

## Credits for the map data

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved.
- Building footprints © Microsoft, GlobalMLBuildingFootprints, under [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/).
- Building outlines from Google Open Buildings v3, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode).
- Building heights derived from the Open Buildings 2.5D Temporal Dataset © Google, under CC BY 4.0 / ODbL 1.0.
- Ground colour contains modified Copernicus Sentinel data 2026.
- Carjacking figures from the South African Police Service's quarterly crime statistics; README.md gives the tables used.

README.md explains how each source is used and where it is known to be wrong. `data/audit/` is the accuracy audit. Satellite imagery was used only to compare by eye; nothing is traced from it, and none of it is in this repository.

## Voices

The spoken voice lines (`public/assets/voice-*.ogg`) were generated with [ElevenLabs](https://elevenlabs.io) text-to-speech, using its stock voices. They were made on the free plan, which allows non-commercial use with this attribution. Lines without a recording are shown as subtitles only.

## Everything else

- The game code, its art (made with Blender scripts in `tools/`), the synthesised music and sound effects, and the story are original to this project.
- No downloaded models, textures or photographs are used.
- Every business, brand, police unit, firm, gang, paper, station and politician in the game is invented.
- Bundled libraries and fonts keep their own licences: three.js (MIT, `public/three-LICENSE.txt`), ws (MIT), Barlow Condensed and Space Grotesk (SIL Open Font Licence).
