# Need for Kassie · Gauteng

A street-racing and crime game set on the real streets of Gauteng, South Africa. You start with R40 and a Vaya 16 minibus taxi. Drive fares, race, work for crews, dodge the police and build better cars.

It runs on your own computer, in 3D, on Linux, Windows and macOS. All crews, companies, police units and people in it are invented.

![A Parkwood street with jacarandas, garden walls and parked cars](Screenshots/Suburb.png)

## Instant 1-Command Install & Play

**No manual Node.js setup needed** — the installer picks the right build for your OS, enforces HTTPS (TLS 1.2+) with a strict download origin allowlist, performs fail-closed SHA-256 verification against release `SHA256SUMS*.txt` (and Node.js `SHASUMS256.txt`), blocks zip-slip / symlink archive traversal, reuses or sets up portable Node.js 24 LTS automatically (zero admin / zero sudo), creates shortcuts, preserves your garage saves across updates, and launches straight into the game:

- **Windows (PowerShell):**
  ```powershell
  irm https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.ps1 | iex
  ```
- **Linux / macOS (Terminal):**
  ```sh
  curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh
  ```

Re-run the same command anytime to update while keeping your saves, map pack, and `.node` runtime intact. (`install.sh --help` lists options including `--dir`, `--version`, `--portable`, `--no-launch`, and `--allow-unverified`; on Windows set `$env:NFK_DIR`, `$env:NFK_VERSION`, `$env:NFK_NO_LAUNCH=1`, or `$env:NFK_ALLOW_UNVERIFIED=1`. See [NETWORK.md](NETWORK.md#instant-1-command-install--download-security) for verification details.)

## Or Download & Double-Click

Prefer a manual download? Grab a release archive from [GitHub Releases](https://github.com/s-b-repo/need-for-kassie/releases/latest) (or clone this repo) and launch — **no manual Node.js install needed here either** (the launchers automatically bootstrap portable Node.js 24 LTS into `.node/` on first start if Node 20+ is missing):

| System | Start |
| --- | --- |
| Linux | Double-click `Need-for-Kassie.desktop` (choose *Execute* or *Allow launching* if asked), or run `sh run.sh` |
| Windows | Double-click `run.bat` |
| macOS | Double-click `Launch-macOS.command`, or run `sh run.sh` |

The first start builds the map: about 150 MB, downloaded and checked once. The game opens straight away and shows how far it is; your first drive starts when it is ready. After that you can play without internet.

The 3D world needs WebGL 2, and a graphics card is strongly recommended. Without WebGL the garage, arcade sprints and peer races still work.

### Options

Add these after `sh run.sh` or `run.bat`:

| Option | What it does |
| --- | --- |
| `--browser` | Plays in your default browser |
| `--fullscreen` | Starts in fullscreen |
| `--software` | Draws without the graphics card (slow) |
| `--offline` | Uses no internet, apart from peer races |
| `--no-open` | Starts only the game service and prints its address |
| `--help` | Lists the options |

### If something goes wrong

| Problem | Try this |
| --- | --- |
| `run.sh` opens in a text editor | Double-click `Need-for-Kassie.desktop` instead |
| "Needs Node.js" | Start once without `--offline` so `run.sh`/`run.bat` downloads portable Node.js 24 LTS automatically, or install [Node.js](https://nodejs.org/) 24+ by hand |
| "The map is not ready" | Check the internet connection and press **Try again**. A download that stopped goes on where it was. By hand: `node tools/get-map.mjs` |
| Your garage looks empty | Close every copy of the game and start it once. Saves belong to one browser and one address, so a second copy can show an empty garage |
| A blank page | Start the game with the launcher. Opening `index.html` directly does not work |

## Your first drive

1. In the garage, pick **Free roam → Drive Gauteng**.
2. Press **J**, then **5**, for the Simmonds Dash.
3. Hold **W**. Once the taxi is moving, hold **Shift** to boost.
4. Reach the chequered gate in under 14.30 seconds to win R900.

## Main controls

| Key | Action |
| --- | --- |
| **W A S D** or arrows | Drive (hold **W+S** / **W+S+A/D** for burnouts and Kasi spinning) |
| **Shift** | Boost |
| **Space** | Handbrake |
| **/** or Right-click | Kinetic Shunt / PIT counter-parry |
| **]** / **;** / **,** | Brights / SA hazards / flame purge & Hustle Overclock |
| **\`** | Quick-action Toy Wheel |
| **C** | Change camera |
| **R** | Put the car back on the road |
| **J** | Jobs |
| **Tab** | Map, search and fast travel |
| **F3** | Parts and paint |
| **Z** / **X** | Pay a fine / offer a cooldrink |
| **Esc** | Pause and settings |

The [player guide](GUIDE.md#controls) lists every key and the controller buttons.

## What you can do

- **Free roam** across the whole province, with traffic, weather, load-shedding, day and night, and police.
- **Jobs, fronts and crews:** taxi fares, dashes, street sprints, six ownable business fronts, homes, lock-ups, a stokvel and work for two invented crews and five crime networks.
- **Races:** city courses, eight freeway races, five cups, a ladder of sixteen rivals, drag nights, zero-menu Flash-to-Outrun battles and quick arcade sprints.
- **Taxi trade:** ranks, queues, fares, five invented associations and a fleet of up to eight hired taxis of your own.
- **Street culture:** six Gauteng Kasi spinning pitches with cheering crowds, drive-up Kasi car washes and five interactive Indian bazaars, two-way street language and car-guard intel, an Amapiano/Kwaito boot sound system and spontaneous Jozi micro-encounters.
- **Story:** 24 chapters in three acts as Sbu Maseko, with rewards that count in free roam.
- **Garage:** eighteen cars to drive in an interactive 3D showroom (rev, honk, lights, cameras and lighting moods), with tuning, paint, neon, performance and protection parts.
- **Other players:** race a friend directly, or join an online world of up to 70 players.

| | |
| --- | --- |
| ![Garage](Screenshots/Garage.png) | ![Neon signs in the rain](Screenshots/NeonRain.png) |
| ![Roadblock at night](Screenshots/Roadblock.png) | ![Soweto houses](Screenshots/Township.png) |

## Internet and privacy

There are no accounts and no cookies, and the game never sends your name. By default it does two things online when it starts: it checks GitHub for a newer version, and it fetches billboard adverts from cybersec.org.za. `--offline` turns both off.

- **Advert counts.** Views are counted on your computer, and sent on only if the advert list asks for them. [How to stop that](NETWORK.md#what-the-game-fetches-online).
- **Online worlds** start only after you agree, because joining makes your IP address public.
- **Peer races** show your IP address to the other player.

## More to read

| Document | What is in it |
| --- | --- |
| [GUIDE.md](GUIDE.md) | The full player guide: controls, modes, police, traffic, cars |
| [CHANGELOG.md](CHANGELOG.md) | What changed |
| [NETWORK.md](NETWORK.md) | Peer races, online worlds, security, and what the game fetches |
| [MAP.md](MAP.md) | Where the map comes from, how accurate it is, how to rebuild it |
| [STORY.md](STORY.md) | The story, and how to edit it (spoilers) |
| [ADVERTISING.md](ADVERTISING.md) | How billboard adverts work |
| [PLAN.md](PLAN.md) | Test evidence and plans |
| [NOTICE.md](NOTICE.md) | Licences and credits |

## For developers

The game is plain JavaScript in `public/`, served by `play.mjs`. There is no build step. `launch.mjs` starts it, and `net/` holds the online code.

| Command | What it checks |
| --- | --- |
| `npm test` | All unit tests. They use local sockets and the `openssl` command |
| `python3 tests/browser.py all` | Garage, solo, heat, story and peer race in a browser |
| `python3 tests/world.py` | The 3D world: a full dash, travel, fares and the story drives |
| `python3 tests/garage.py` | The garage and the menus: every car, part, dialog and profile button, and buying |
| `python3 tests/keys.py` | Every key and every panel of the open world, failing on any page error |
| `python3 tests/street.py` | Radio stations and traffic-signal modes |
| `python3 -B tools/check_map.py --snapshot --scenery` | The whole map pack |

The browser tests need Playwright and `/usr/bin/chromium`. They use a throwaway profile, so your save is safe.

The desktop window is optional: `(cd desktop && npm ci --no-bin-links && node node_modules/electron/install.js)`. Without it the game uses Chrome, Chromium, Edge or Brave. The desktop window keeps its own save.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), supplied under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Building footprints © Microsoft, GlobalMLBuildingFootprints, [CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/). Building outlines: Google Open Buildings v3, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/legalcode). Building heights derived from the Open Buildings 2.5D Temporal Dataset © Google, CC BY 4.0 / ODbL 1.0. Ground colour contains modified Copernicus Sentinel data 2026. Landmark heights are quoted from CTBUH Skyscraper Center, Wikidata and Wikipedia. The full notices are in [public/map/NOTICE.txt](public/map/NOTICE.txt) and in the game's pause menu.

The voices, music, libraries and full licences are in [NOTICE.md](NOTICE.md).
