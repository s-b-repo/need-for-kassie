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

The tools in `tools/` and `data/audit/scripts/` rebuild them from the sources below. `tiles.pack` is too big for git; it's attached to the GitHub Release named after the pack's stamp, and the first start of the game downloads it.

## Credits for the map data

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA; all rights reserved.
- Building footprints © Microsoft, GlobalMLBuildingFootprints, under [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/).
- Building outlines from Google Open Buildings v3, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode).
- Building heights derived from the Open Buildings 2.5D Temporal Dataset © Google, under CC BY 4.0 / ODbL 1.0.
- Ground colour contains modified Copernicus Sentinel data 2026.
- Carjacking figures from the South African Police Service's quarterly crime statistics; *Police Recorded Crime Statistics, Republic of South Africa*, First Quarter (April to June 2024) and Third Quarter (October to December 2024) of 2024-2025, "Carjacking: TOP 30 stations". The figures are in `public/hotspots.js`, and `tests/hijack.test.mjs` checks them.
- Bottle stores, taverns, markets, spaza shops, police stations and speed cameras: OpenStreetMap (ODbL).

[MAP.md](MAP.md) explains how each source is used and where it is known to be wrong. `data/audit/` is the accuracy audit. Satellite imagery was used only to compare by eye; nothing is traced from it, and none of it is in this repository.

## Voices

The spoken voice lines (`public/assets/voice-*.ogg`) were generated with [ElevenLabs](https://elevenlabs.io) text-to-speech, using its stock voices and the Eleven v3 model. They were recorded on a paid plan, whose licence allows commercial use; the credit is kept anyway. Lines without a recording are shown as subtitles only.

The lines of the drunk friends outside the bars (`public/assets/voice-bar-*.ogg`) are spoken by flite, the open-source speech engine built into ffmpeg. Their laughter is cut and layered from laughs in three of the recorded lines.

The people on the pavement and the open police radio (`public/assets/talk/`) are spoken by flite as well, and so are the 241 `voice-*.ogg` files at 24 kHz: lines of `soundstage.json` that were never recorded. All of them were made with `node tools/street_voices.mjs --all --flite`.

**Before publishing other voices:** without `--flite`, `tools/street_voices.mjs` uses edge-tts when it is installed, and `tools/bar_voices.py` always does. edge-tts uses the read-aloud service of Microsoft Edge unofficially, and no clear permission to publish its audio was found, so none of it is in this release.

## Everything else

- The game code, its art (made with Blender scripts in `tools/`), the synthesised music and sound effects, and the story are original to this project.
- No downloaded models or textures are used. The only photographs are the ten sky panoramas listed below.
- Every business, brand, police unit, firm, gang, paper, station and politician in the game is invented.
- Bundled libraries and fonts keep their own licences: three.js (MIT, `public/three-LICENSE.txt`), ws (MIT), Barlow Condensed and Space Grotesk (SIL Open Font Licence). The rendering libraries in `public/vendor-render.js`, `vendor-pathtracer.js` and `vendor-media.js` are pmndrs postprocessing (Zlib), N8AO (CC0), takram three-atmosphere and three-geospatial (MIT, with Eric Bruneton's BSD-licensed scattering code), three-mesh-bvh and three-gpu-pathtracer (MIT) and Mediabunny (MPL-2.0); `public/vendor-physics.js` is Rapier (Apache-2.0). Their notices are in `public/vendor-LICENSES.txt`, and Mediabunny ships unminified so its source stays readable.
- Sky panoramas: ten HDRIs from Poly Haven (polyhaven.com), CC0, by Greg Zaal, Dimitrios Savva, Jarod Guest, Dario Barresi and Jenelle van Heerden.
