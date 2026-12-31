# Changelog

What changed in Need for Kassie, newest first. The changelog starts here; for anything older, see the git history.

## 0.11.0 (31 December 2026)

Everything changed since version 0.10.0: the multiplayer/P2P overlay release and the Bergwind/world-events flesh-out.

### Added

**Multiplayer & living world online**

- **Online hub, driver roster and rooms** (`mpLobby.js`, `mpSocial.js`, `mpSocialLife.js`, `mpArenaLife.js`): meet other drivers, see who is around, join rooms and chat with quick or custom messages.
- **Kasi Crown, street races, convoy and flash-to-duel** (`mpCrown.js`, `mpRace.js`, `mpConvoy.js`, `mpDuel.js`): crown battles, races against real players, driving in convoy, and duels started by flashing your lights — with car-to-car shunts (`mpFx.js`) and 12-bit vivid car FX sync so you see other players' lights, flames and effects as they see yours.
- **Live keepalive RTT** (`mpTransport.js`, `netplay.js`): ping shown from real keepalives, so a laggy connection is visible before it ruins a race.

**P2P overlay — play without a central server**

- **LAN auto-discovery** (`net/lan.mjs`): nearby players on the same Wi-Fi/LAN find each other over UDP with no setup.
- **Onion relay, 1–3 hops** (`net/onion.mjs`): X25519 + ChaCha20-Poly1305 encrypted relaying, so peers do not have to see your real address.
- **NetDB gossip & Universal Invite Tickets** (`net/netdb.mjs`): signed peer records gossip between players, and `nfk1:` invite tickets let a friend join you directly.
- **Native cloudflared Quick Tunnel** (`net/capnp.mjs`, `net/cfnative.mjs`, `net/tunnel.mjs`, `net/bridge.mjs`): a pure zero-dependency Node.js implementation of the Cloudflare tunnel handshake as automatic failover — no `cloudflared` binary to install.
- **Full bidirectional I2P transport** (`net/i2p.mjs`): SAM v3 peer discovery and transport over I2P, loopback-only.
- Same-version matching still applies (`net/bridge.mjs` `compatOf`): online play only meets players on this version and map pack. Details in `NETWORK.md`.

**Bergwind, dust devils, veld fires and world events**

- **Highveld Bergwind** (`bergwind.js`): deterministic seasonal dry-season NW/W winds (peaking August–October) with dust gusts, brief dust devils and peri-urban veld-fire smoke corridors (N14, R21, Midrand, the southern ridge, Centurion/Irene), plus dirt build-up and a warning when it hits.
- **World events** (`worldevents.js`, `worldeventslife.js`) and fleshed-out living systems across the city: blue-light work (`bluework.js`, `blueside.js`), a career path (`career.js`), the grid (`grid.js`, `gridlife.js`, `gridwork.js`), mastery (`mastery.js`, `masterylife.js`), corruption, courts, contracts, networks, precincts, the ladder, outrun, drag, kerb services, oddballs and reactions all gained their life-side behaviour (`*life.js` companions) and fixes. Climate (`climate.js`, `climatelife.js`), car wear (`carwear.js`), handling (`handling.js`), bench (`bench.js`) and road wear (`roadwear.js`) were fleshed out too.

### Changed

- **Installer & server hardening:** fail-closed SHA-256 and HTTPS allowlist checks in `install.sh`/`install.ps1`, security headers plus `ETag`/`304` and gzip caching in `play.mjs`, the Electron window locked down with `sandbox: true` (`desktop/main.cjs`), and DOM XSS sanitisation in the UI.
- **Performance:** hot-loop, early-Z, occlusion and SwiftShader rendering optimisations across the 3D world (`look.js`, `cars3d.js`, `meshcars.js`, `skidmarks.js`, `smokeFx.js`, walkers and commuters) — the SwiftShader path runs about 2.5× faster.
- **Tests:** the multiplayer, transport, LAN, onion, NetDB, I2P, native-tunnel and installer suites plus four new `flesh_*` suites (garage/tune, law/crime, racing/stunts, taxi/story) covering the Bergwind and world-event systems.

## 0.10.0 (28 December 2026)

Everything changed since version 0.9.0.

### Added

**Instant 1-command install & zero-setup launchers**

- **1-line instant installers for Windows, Linux and macOS:** run `irm https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.ps1 | iex` (Windows PowerShell) or `curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh` (Linux / macOS Terminal) to auto-detect OS/CPU, download the matching native desktop build (falling back to `portable-all-os.zip`) over HTTPS (TLS 1.2+) from an allowlisted origin, perform fail-closed SHA-256 checksum verification (`--allow-unverified` / `$env:NFK_ALLOW_UNVERIFIED=1` opt-in for missing checksum files only), inspect archives against zip-slip and symlink escapes, reuse or bootstrap portable Node.js 24 LTS, preserve user saves and map tiles across updates, create Desktop/Start Menu/application-launcher shortcuts and launch immediately. (`install.sh`, `install.ps1`)
- **Zero-sudo / zero-admin automatic Node.js 24 LTS bootstrap:** both the instant installers and self-healing `run.sh` / `run.bat` launchers prefer a bundled `.node` runtime and automatically download and SHA-256-verify official portable Node.js 24 LTS from `https://nodejs.org/dist/` into `.node/` when Node 20+ is missing, with HTTPS origin allowlisting, archive traversal checks, private temp cleanup, `--offline` support and clear `https://nodejs.org/` fallback. (`run.sh`, `run.bat`, `desktop/main.cjs`)
- **Hardened & accelerated local game server and Electron desktop isolation:** `play.mjs` adds `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, and restrictive `Permissions-Policy` headers, enforces symlink-contained static serving inside `public/`, adds loopback/connection-cap/message-rate/prototype-key guards on WebSockets, and speeds up reloads with weak `ETag` + `If-None-Match` (`304 Not Modified`), `private, no-cache`, and bounded LRU gzip caching; `desktop/main.cjs` enforces fail-closed `will-navigate`/`will-redirect`/`will-attach-webview`, `setPermissionCheckHandler`, `setDevicePermissionHandler`, and strict HTTPS `openExternal` checks. (`play.mjs`, `desktop/main.cjs`)

**Interactive garage, driving stunts, road language and living Gauteng**

- **Interactive 3D Garage Showroom:** hold **REV** or **Space** to rev your car with RPM-true engine audio, chassis torque rock, exhaust backfire pops and turbo flutter; trigger **HONK**, cycle four **LIGHTS** modes (Lights On, High Beams, Hazards, Stealth), switch four **CAM** angles (Hero 3/4, Rear Exhaust, Wheel & Stance, Low Hero) and three lighting **MOOD** presets (Studio, Jozi Night, Wet Sheen) with an animated floor underglow pool, automatic rev blips when fitting engine/turbo/exhaust upgrades, and a golden class-up badge pulse. (`showroom.js`, `garage3d.js`, `game.js`)
- **8-Slice Radial Quick-Action Toy Wheel** (**`** or the Toy Wheel button beside the gadget button): pointer aim or **1–8** for Flash Brights, Rev & Flame Pop, Car Dance, Hazards, Cycle Neon, Lights On/Off, Photo Mode and **GPS: Nearest Fun** (routes to the closest Speed Blitz, Stash Drop, roaming racer, un-3-starred strip, Kasi Spin Pitch or workshop). (`toywheel.js`)
- **Contextual Action Cues and clickable Blitz/Stash GPS:** when free roam is calm, the nearest nearby opportunity (Outrun or Ladder racer, filmable scene, venue/car wash/bazaar, car guard, damaged-car workshop, fines, strip, spin pitch or unread text) shows as a single clickable action pill without ever overriding legal or robot prompts. The Speed Blitz / Stash Drop HUD badge shows live distance and time left and clicks straight to sat-nav GPS. (`actioncues.js`, `drivefeel.js`)
- **Tactile dash:** live **PSI** boost-pressure or electric **kW** power micro-bar tucked under the shift strip (hidden on naturally aspirated cars), progressive shift lights, upshift gear pop, speed-milestone shimmer (`100` / `160` / `220` / `280 km/h`) and a clickable speed-limiter badge (`Off → 60 → 120 km/h`). (`dashfeel.js`)
- **Photo Mode Car-Pose and composition tools:** four car-relative camera presets (**1–4**: Hero 3/4, Rear Exhaust, Wheel Stance, High Street), composition grids (**G**: Rule of thirds, Golden ratio, Center cross) and a live **Pose (P)** bar for front-wheel steering, lights/brakes/hazards/stealth, exhaust flames (backfire, boost, surge), neon pattern and clean car wash, restoring exact car state when closed. (`photomode.js`)
- **Kasi spinning, line-lock burnouts, launch control and stunt chains:** hold **W+S** under 36 km/h for a line-lock burnout and Launch Control release surge; hold **W+S+A/D** for Kasi Gusheshe donut spinning (with extra bonus on classic RWD spinners), plus Rockford J-turns, switchback drift chains and touchdown drifts. (`stuntdrive.js`)
- **Kinetic Shunt and Signature Takedowns:** press **/** or Right-click for a directional side or forward shunt lunge (22 % boost, 60 % incoming damage brace, 1.65× knockback), **Counter-Shunt Parry** against active KSS PIT or Box-in plays (`PIT COUNTER!` / `BOX BREAK!`), and Signature Takedown multipliers (`FLYOVER SEND!` ×2.0, `DROP CRUSH!` ×1.6, `TRAFFIC CHECK!` ×1.5, `WALL SLAM!` ×1.4, `SHUNT KO!` / `PIT SPINOUT!` ×1.35). (`shunt.js`)
- **South African road language:** **]** flashes or holds high-beam brights (moves slower fast-lane traffic left onto the shoulder, dazzles oncoming KSS units at night and challenges Outrun runners); **;** single-taps a 2-blink SA *Sharp! Thanks* courtesy flash (+R50) or *Hazard Taunt* (+1.5 s Hustle combo extension) and double-taps continuous hazards (enabling a verge breakdown bluff below 3 stars); **-** and **=** run auto-cancelling left and right turn indicators. (`carlights.js`)
- **Zero-menu Flash-to-Outrun battles:** flash brights (**]**) or hoot (**2**) near eight roaming Jozi street runners to launch an instant rolling-start distance battle — the leader calls the route across open Gauteng streets, pull 250 m clear to win, earn **+75 % HEAT OUTRUN** if KSS joins mid-duel, and chain Double-or-Nothing streaks within 5.5 s. (`outrun.js`, `outrunlife.js`)
- **Domino roadblock breaches and Pursuit Breaker Multi-Crush:** clip the nose or tail of a non-armoured roadblock cruiser at speed (or while shunting) to keep 86 % speed, cut damage by 55 %, fling it into adjacent units (`DOMINO BREACH!`), refund boost and shave 5 s off gadget cooldown while 8-star armoured units stay solid; Pursuit Breaker drops scale bounties across multiple crushed cruisers (`DOUBLE-CRUSH!` / `MULTI-CRUSH!`) and kick up a 4 s KSS-blinding dust cloud. (`breach.js`)
- **Anti-Lag Flame Purge and Push-Your-Luck Hustle Overclock** (**,**): anytime triple-pop exhaust flame burst (or electric arc pulse on the Igoli Hyper) that street crowds react to; mid-combo it spends 10 % boost to stack Overclock (+35 % / +75 % / +125 %), extends the decay timer by 2.5 s, escalates KSS alert risk at stacks 2–3, and allows a safe 85 % early cash-out when stopped unseen. (`hustlepush.js`)
- **Kasi Spinning Crowd Ring and offline car dances:** six Gauteng Spin Pitches (Orlando West Spin Corner, Newtown Precinct Pitch, Alex Pan-Africa Ring, Tembisa Corner Pitch, Vosloorus Sunday Lot, Pretoria West Showground); donuts, rev-pops and offline solo **5–8** car dances (under 15 km/h) gather a safe 6–14 spectator ring climbing four Hype Tiers (*Curb Lookers* to *Gusheshe Legend*) with cheers, vuvuzelas, rolling tips up to R4 500, a Tier 3+ KSS noise timer, and instant scatter and voided tips if any pedestrian is hit. (`spinshow.js`, `spinshowlife.js`)
- **Live drive-up Kasi car washes, street stands and interactive Gauteng bazaars:** non-blocking 4-second live foam/rinse car wash with wash attendants, spray SFX, live grime scrubbing and a 15-minute *Showroom Shine* buff; drive-up Chicken Dust, Hot Magwinya and Braaied Mielies stands; and interactive bazaar stops across all five historic Gauteng Indian Bazaars (Fordsburg, Marabastad, Laudium, Lenasia, Actonville: bunny chow & roti, samoosas, mithai, masala/atchar, oudh mirror charm and halaal butchery). (`kerbservice.js`, `kerbservicelife.js`, `traders.js`)
- **Two-way street language and car-guard intel:** live pavement scenes react to hooting, brights and rev-pops (viral ×2 TikTok backdrop, pavement braai wors roll, drama heckles, preacher roasts); tipping an orange-bib car guard R20 (**G** away from robots) grants a 5-minute 180 m anti-smash-and-grab and anti-carjacking shield plus a minimap intel pin; double-hooting (**2, 2**) near traffic minibus taxis gets a stereo twin-tone hoot-back; stationary rev-pops draw youth cheers or elder scolding. (`streetvoice.js`, `streetvoicelife.js`, `streetmoments.js`, `oddballs.js`)
- **Kasi Boot Sound System (113-BPM Amapiano & 104-BPM Kwaito):** toggle in **Pause → Services** for *Soweto Sunday* (113 BPM Amapiano synced to pedestrian dance motion) and *Jozi '98* (104 BPM Kwaito) with low-shelf sub-bass boost, DJ airhorn, expanding night ground bass rings, subtle chassis bounce, pavement dancing crowds and tips, and late-night quiet-suburb noise complaints. (`boombox.js`, `boomboxlife.js`, `beat.js`)
- **Four spontaneous Jozi micro-encounters** in calm free roam, gated so they never collide with jobs, races, chases or protests: Weekend Lobola Wedding Convoy, Stranded Taxi / Gogo Emergency Relay, Township Street Diski (with 3D crate and ball props) and Lost Rental SUV. (`encounters.js`, `encounterslife.js`)

**Gameplay, audio and visual engines**

- **RPM-true per-vehicle engine synthesizer** (`engineAudio.js`): distinct engine pitch and harmonics per vehicle, electric inverter whine for the Igoli Hyper, gear-shift cuts, turbo spool and blow-off valve flutter, exhaust backfire pops and slow-motion pitch scaling.
- **Dynamic chase camera** (`camfeel.js`): velocity-blended drift swing, corner apex look-ahead, boost/brake G pullback, subtle corner horizon roll (respecting reduced-motion preferences) and progressive wall clearance without roof-teleport flicker.
- **Risk-reward nitro flow and 3-2-1-GO race grid launches** (`drivefeel.js`): drifting, oncoming speed and clean airtime landings refill boost; straightening out cleanly from a sustained drift fires an `APEX EXIT!` surge; open-world races add a 3-2-1-GO start gantry, green rev window on the shift bar, stationary grid revving with tyre smoke and `PERFECT LAUNCH!` / `GOOD LAUNCH` / `WHEELSPIN` grading.
- **Pursuit and input readability:** police bust-proximity gauge (`#rw-bust`), minimap roadblock (solid red) and Kestrel stinger (dashed gold) hazard bars, stereo near-miss cues and multiplier-scaled Hustle audio, last-key-wins keyboard countersteering, and driving-mode gamepad D-pad shortcuts (`Up`: gadget, `Down`: hoot, `Left`: slow-mo, `Right`: records clerk / drag shift).
- **Volumetric smoke, exhaust flares and persistent skidmarks:** 2-draw instanced billowing smoke clouds (day/night ambient shaded) and elongated exhaust backfire flares (`smokeFx.js`), plus 2-draw persistent surface-aware tyre skidmarks (dry tar, wet asphalt, red-earth off-road, snow ruts) and wet/snow/dust rooster-tail spray (`skidmarks.js`).

**City systems, racing, taxi trade, law and property (since 0.9.0)**

- **A warning when your progress is not being saved**, because the browser's storage is full or blocked. It goes away when saving works again. (`savewarn.js`)
- **The taxi trade.** Real ranks with a marshal and a queue, fares, change, moods and tips, head counts by KSS, charters, five invented associations, stay-away days, a signwriter and passengers you can see in the seats. (`taxi.js`, `taxiwork.js`, `taxifeud.js`)
- **A proper race day.** Four difficulties, seven ways to race, medals, splits, ghosts, car classes, records, a race of the day and full results. (`raceday.js`, `racebook.js`, `racemodes.js`, `ghosts.js`)
- **Five cups** with points, carried-over damage, trophies and perks. (`cups.js`)
- **The Street Ladder.** Sixteen named rivals with grudges, captains, stakes, calls and perks, who also cruise the city and can be challenged. (`ladder.js`, `streetracers.js`)
- **Drag racing** at red robots, and drag nights on Fridays and Saturdays. (`drag.js`, `dragstrip.js`)
- **Slipstream and slingshots** for you and your rivals. (`slipstream.js`)
- **Driving for KSS in free roam.** Ten jobs, six ranks, probation, suspicion, tip-offs and a dash light. (`kss.js`, `kssjobs.js`)
- **The story leaves its mark.** All 24 chapter rewards and both big choices now do something in free roam. (`legacy.js`)
- **The slim jim, signal jammer and minister's dossier work.** (`handylife.js`)
- **Papers** (**F10**): a money book, past messages, records, the ladder and the story. (`papers.js`, `money.js`)
- **A calendar.** The clock shows the weekday, and days turn. (`worldclock.js`)
- Every car is measured and has a class from D to S, the same in the garage, in races and in cups.
- Front, rear and all-wheel drive, and a character of its own for every car.
- Tuning: three engine stages, turbo, gears, brakes, springs, weight and differential, with figures before and after.
- Three set-ups and three looks per car, also from F3 and the race start panel.
- Damage stays with the car: mend it part by part in the garage, at six workshops or at five back-street panel beaters.
- One roadside patch for R120, and a tow truck after a wreck.
- Get to know a car: 20 levels, five small gifts, a nickname and a logbook.
- Your own number plate on the car in the colours of nine provinces, and a plate flipper you can see turning.
- Take a car for a minute's test drive before you buy it.
- The KSS now search for you: they see, lose and look for your car in a ring that grows on the map.
- Hide with your lights out, or change colour, plates or car out of sight to end a search.
- Ten KSS officers with names, grudges, leave and promotions, on a new Officers page in the Papers.
- Six police plays, each with a warning, a way out and a reward: box-in, PIT, rolling block, funnel, night net and Rhino ram.
- Cloned plates last 30 minutes, and two offences somebody sees burn them.
- Load-shedding now goes block by block, on a table you can look up on the map, in the Papers and on your phone.
- Three jobs for when the lights are out: diesel for a club, guarding a substation, and stripping one for the Copper Kings.
- The weather follows the season, and the twelve-hour forecast is what happens.
- Hail, flooded dips, greasy first rain, mist, winter smoke, black ice and very rare snow.
- No KSS helicopter in a storm, and a strike can take out your block's power.
- Goals: three tasks a day and one a week, with a bonus for days in a row (J, then H).
- A wall of honours: 32 new ones in bronze, silver and gold, and hints for the 19 street honours.
- A logbook with one completion figure and four paid milestones.
- Papers: new Docket and Licence pages, a Pay button for traffic fines, and a red mark in the pause menu when something is due.
- Papers are grouped in folders, with a new page that lists every key.
- Auntie Palesa teaches new players: 24 short lessons, one key each, can be switched off.
- When it is quiet, the game says what you are closest to finishing.
- Old saves get the honours they already earned in one payment.
- Fronts are real places now: drive there, empty the till, bring supplies and stand at the door when it is raided.
- One wash for all dirty money, in your own front.
- People at your fronts have names, wages and requests, and tips come as texts you can drive to.
- Street trade: buy at one crew's counter, sell at another's, at prices that change every day.
- Networks have tails, watches, debts and favours, perks at 20 and 60 standing, and a rivalry every week.
- Crew contracts at the top rank: three linked jobs, stars, a share, and one last job with a scene and a paint nobody sells.
- Nobody carjacks you at the door of your own front.
- Being caught with three stars or more now means the cells, a court date and a verdict; from six stars the car goes to the pound.
- Break your car out of the pound at night, or pay for it at the gate or in the garage.
- Leaving free roam with stars on counts as caught next time, and the game says so first.
- New setting: Consequences, full or light.
- The Gantry Office keeps an account of unpaid tolls and writes letters about it.
- Officers ask for a suspended licence, and four testing yards let you drive the points off.
- A camera watches the bus lane in rush hour.
- 128 KSS stations, each with a commander, a habit and a memory of you, shown on the map.
- The investigation is now a board with six kinds of evidence, and each has an answer.
- Lie to a friend who was turned and KSS waits in the wrong place; tell the truth and they wait for you.
- A full board brings a dawn raid with a cordon to break through.
- Papers: Court has the dates, the precincts and the case on one page.
- Petrol: a tank for every car, prices that change on the first Wednesday, attendants, queues, dark stations, jerry cans and an hourly service. Easy, real or off.
- The seven shopkeepers remember you: up to 20% off, a credit book, gossip and a place to hide behind the shop.
- Sauce runs: carry a pot across town without spilling it. Taste all seven sauces to become the Sauce Boss.
- Mama Sugar opens in Orlando West, with boxes for a party, a constable at the roadside and four recorded scenes.
- A stokvel with ten chairs: monthly-style payouts, swaps, loans, a treasurer who may run, and a party in December.
- A Kasi page in the Papers, and a map search that finds shops and petrol with their prices.
- Buy any of the 16 hideouts as a lock-up, with a roller door, a paint booth, a stash and a lookout. After three finds KSS come with a van.
- Eight homes from R18 000 to R180 million: sleep, change clothes, store goods and hot money, and park your own cars outside.
- Let the homes you do not live in to tenants with names and problems, and pay rates on everything you own.
- An inverter keeps your windows lit in load-shedding, and the neighbours know it.
- Own up to eight taxis with hired drivers who phone, hand in money and drive past you on the road.
- Go home from the big map, and a Property page in the Papers.
- Eight switches on the Tab map show or hide taxi ranks, racers, police, business, shops, homes, power cuts and cars. (`viewprefs.js`)
- Bra Zakes phones again when his five jobs are done, for half the money.
- You can leave a stokvel yourself.
- Four new daily tasks and five new honours, for court, dawn raids, clean escapes, taxis of your own and sauce runs.

### Changed

- **Fair final-stretch AI racing and drag punch:** rival pacing replaces the stepped rubber-band curve with a smooth continuous curve that fades out over the final 300 m (`racefield.js`), rivals emit boost flames and drift trails, and drag-race Perfect Launches and Perfect Shifts trigger a tree flash, exhaust backfire and boosted audio punch (`dragrun.js`).
- **Lighting, street surfaces and reactive post-FX:** Gaussian streetlamp and highway light pools, nighttime wet-road robot signal coronas and tarmac halos (`junctions.js`), sculpted rounded-chassis contact shadows with wheel-well pads and sill-hugging rail underglow, night traffic headlight glare, snow tyre-track ruts, concrete patina, water glints, koppie breakup, ACESFilmic 3D garage showroom lighting, rotating North (`N`) compass and depth vignette on the minimap, and reactive post-processing (`look.js`: boost radial rush and chroma, dashcam windshield raindrops, golden-hour solar scatter, slow-mo cool tint and close-pursuit blue/red wash).
- **Rivals drive better.** They overtake, use boost, block and make mistakes under pressure. (`freeway.js`, `racefield.js`)
- **Race purses are higher** and depend on difficulty, place and how often you have won there that day.
- **The three big motorcade contracts have to be earned.** They want a street name and motorcade experience, have a waiting time, and pay 90 % in hot money.
- **Messages wait their turn** instead of overwriting each other, and only one question is asked at a time. (`toasts.js`, `prompts.js`)
- **A full business earns less, houses earn more.** All six fronts together make about R49 000 a minute left alone, down from R513 000. Rent is two to three times as high. Small businesses earn the same.
- No more free exits from a chase: no travel or time skips with stars, a wreck is a bust or a walk, and unpaid fines stay on your record.

### Fixed

**Existing fixes since 0.9.0**

- Traffic, street unrest, camera effects and sun shadows are remembered. They went back to the default at every start.
- Online, **Y** sends a callout again when nothing new is on the phone.
- A car you have to tail waits until you are near. It used to be out of reach within five seconds. The guard car in The Ledger's contract does the same.
- An arrest car that cannot get closer now stops instead of driving on past its own officers.
- A respray in the street no longer charges for the paint twice.
- What street vendors sell you at the robots now reaches your pockets, and a window wash cleans the car.
- The guide and README said the story has eight chapters. It has 24.

**Physics, driving and streets (10 fixes)**

- Wrecked or dead cars now brake cleanly in either direction and never engage reverse thrust (`handling.js`).
- Bridge parapet impacts deflect the nose away from the barrier instead of pulling into it, and weaker secondary brushes no longer overwrite the primary impact normal (`handling.js`).
- Stopping a fleeing hijacked car updates its world coordinates so distant stops no longer fail immediately (`crimes.js`).
- Dark and flashing robot legal stops stay latched across fast frames or slow crossings, and `untilGreen` returns `null` for KSS-held robots (`signals.js`).
- Reverse-side bus-lane lettering renders in true edge coordinates, and solid transit geometry sets `castShadow` directly (`transit.js`).
- Parking-bay theft stays within the current road edge (`baddrivers.js`), and narrow-lane toll plazas mount and swing booms exclusively from outer concrete islands (`tollgates.js`).

**Racing, drag nights, Street Ladder and Story (8 fixes)**

- Maseko Cup runs use an isolated key so regular Cup wins no longer consume the weekly Maseko Cup cooldown (`legacylife.js`).
- Drag-night semifinal transition panels reopen reliably if another overlay dismissed them (`dragstrip.js`), and post-finish rollout wrecks or timeouts never overwrite a completed drag win (`dragrun.js`).
- Early Eliminator eliminations no longer promote the player over faster still-running rivals, pre-GO ladder abandons refund the stake without recording a loss (`ladderlife.js`), and winning an Eliminator before Gate 1 records as a win rather than DNF (`raceday.js`).
- Wrecked race rivals stay out of sight and clear stop markers cleanly (`racefield.js`), and refusing the blue-side court deal records `'refused'` and passes the verdict to `blueside.hearing()` (`story.js`).

**Police, court, gantries and taxi trade (9 fixes)**

- Busted case, officer, manhunt and court consequences now fire only after bribe, sting and wrong-plate outcomes settle, with the court raid flag preserved (`caselife.js`, `officers.js`, `manhunt.js`, `courtlife.js`).
- Emergency street resprays refuse lent cars and cancel if the vehicle swaps mid-spray (`manhunt.js`); despawned KSS units cleanly release named officers (`kssfaces.js`).
- The fifth unpaid gantry dodge warns and ambushes behind the next gantry without double-counting (`gantrylife.js`), and court impound/return flows always target the booked vehicle (`courtlife.js`).
- Taxi breakdowns tow before dismissing the phone event and wrap Tab-map drawing in `save()`/`restore()` (`taxifleetlife.js`), vehicle swaps clear ghost seated passengers (`taxiseats.js`), and charter/feud cooldowns save only after the route actually lays (`taxiwork.js`, `taxifeud.js`).

**Empire, property, Mama Sugar, stokvel, trade and guilds (19 fixes)**

- Papers shows the cousin's car wash when zero fronts are owned (`papers.js`); Mama Sugar clears stale carried boxes on reload/dispose, checks boot-only space, preserves Ledger-bought boxes and penalises driving past an unanswered roadside constable (`sugarlife.js`).
- Multi-day property rate bills emit once per tick, `pistol`/`bluelight`/`dossier` cannot be stashed away, owned lock-ups with a paint booth prompt while hot and unseen, and departing tenants never emit ghost problems (`property.js`, `propertylife.js`, `propertypages.js`).
- Guild cash-goal progress handles full safe integers and syncs live online peer identity (`guild.js`); stokvel split-pot payouts settle accurately and active heist chases pause expiry (`stokvel.js`, `stokvellife.js`).
- Network front watches check actual headlight state (`networkLife.js`); empire wash top-ups, persisted raid rivals, robbery-adjusted net vault accounting, post-bribe bag confiscation and unpaid turf-tax/audit fallbacks all behave cleanly (`empire.js`, `empireLife.js`); street-trade boot overflow persists across saves (`tradeLife.js`).

**World clock, nightlife, grid, weather, goals, visions, fuel, gunplay, adverts and profiles (13 fixes)**

- Midnight saves near `23.9995` roll cleanly to day + 1 instead of writing `hour: 24` (`worldclock.js`); nightlife reads the in-game calendar day/date and announces drink absorption once per level step (`nightlife.js`), while venue dance-offs tear down cleanly and block leaked keys (`venueUI.js`).
- Ongoing load-shedding outages spanning past `within` no longer report as a future outage (`grid.js`); manual storms use a monotonic ID (`climatelife.js`); jump drop height tracks below `y = 0` (`goalslife.js`); vision wall climbs avoid geometry leaks/double-disposal (`visions.js`); forecourt reprompts require stopping near pumps (`forecourt.js`); traffic gunshot wear survives intersection edge transitions (`gunwork.js`).
- Paid ad slots reset shared state on dispose, abort stale async draws and retain sub-second view time across flushes (`adslots.js`); ad-network canvas draws always restore state in `finally` (`adnetwork.js`); profile migration includes `GARAGE_KEY` and never double-prefixes existing profile keys (`accounts.js`).

**Core world, menus, visuals and garage (16 fixes)**

- Fixed Just Because input overflow and negative-star clamping (`impulse.js`, `world.js`), online `mesh-world`/`mesh-start` listener replay and deferred start poses (`game.js`, `world.js`), online guild identity binding (`world.js`), simultaneous bust/wreck and chase-wreck double-tow/impound conflicts (`world.js`, `workshop.js`), emergency respray ownership adoption (`world.js`), cells modal key/travel/customizer locks (`world.js`), online consent overlay z-index/pause/Escape handling (`game.js`, `world.js`), local player car-dance animation (`world.js`), paid ad-slot wiring and known-peer/nightlife calendar sync (`world.js`), lent-car customizer guard (`world.js`), prop-drop/protest-bubble/freewill NaN guards (`world.js`), and workshop multi-part affordability checks and damage swap easing (`workshop.js`).
- Fixed the KSS chopper searchlight clipping veil with Fresnel feathering and near-camera fade (`beams.js`), highway `lampPower` vertex shader declaration (`highway.js`), 3D garage Lights-tab glass speckle (`garage3d.js`), signal distance orphan-wrapping (`world.js`, `world.css`), dashcam REC / Blitz pill overlap, and solo race countdown gantry / toast overlap.

**Online mesh, I2P, DHT and anti-cheat hardening (11 fixes)**

- Hardened `public/adnetwork.js`, `public/moderation.js`, and `net/*.mjs` against `javascript:`/`data:`/`vbscript:` schemes, unsafe local base paths, malformed DoH TXT framing / non-IP `A` answers, non-HTTPS DoH resolvers, and prototype-pollution keys across objects and arrays.
- Streaming SAM v3 datagram framing discards oversized I2P payloads cleanly without control-line injection and preserves verifiable signed envelopes (`net/i2p.mjs`), wired into live mesh record sync and publishing (`net/bridge.mjs`, `net/mesh.mjs`).
- Mesh connections enforce expected peer IDs without clobbering live sessions, fail closed on prototype-pollution keys and deep/array payloads in `mesh-world-event`, isolate `joinRandom()` to discovered room peers, and tear down links and pending joins idempotently on close (`net/mesh.mjs`, `net/bridge.mjs`).
- Anti-cheat rejects non-increasing timestamps (`dt <= 0`) with a clock strike without updating last position or build, closing a teleport bypass (`public/anticheat.js`).
- DHT lookups track failed nodes, prevent peer-ID overwrites on existing `host:port` entries and guard destroyed instances (`net/dht.mjs`); bridge resets held state and sequence cleanly on validation failure (`net/bridge.mjs`); remote cars render fallback meshes after dropped build packets and refresh Fair Game nameplate stripes live (`public/meshcars.js`); dance-off invites cancel cleanly after match completion (`public/netplay.js`).

### Tests

- Expanded the Node unit test suite with regression suites across physics, game modes, law/taxi, empire/property, world systems, networking/anti-cheat, security hardening and core world (`fix_physics_audit`, `fix_modes`, `fix_law_taxi`, `fix_empire`, `fix_systems`, `fix_net`, `fix_core_world`, `security_hardening`), plus unit and integration coverage for every new audio, camera, graphics, interactive feature and instant installer (`engine_audio`, `camfeel`, `drivefeel`, `graphics_vfx`, `showroom`, `toywheel`, `actioncues`, `dashfeel`, `stuntdrive`, `shunt`, `carlights`, `outrun`, `breach`, `hustlepush`, `spinshow`, `kerbservice`, `streetvoice`, `boombox`, `encounters`, `installer`).

## 0.9.0 (24 December 2026)

Everything changed since version 0.8.0.

### Added

- **Stop crimes.** Eight kinds of street crime, from hijackings to cable theft. Drive at the crooks to stop them, ram the getaway car, then stop beside the victim to help. (`crimes.js`)
- **People react to being hooted and whistled at.** Hold **2** or press **0**. About 380 lines in eight tempers, getting angrier the longer you go on, with a different ending for each temper. (`reactions.js`)
- **Voices on the pavement.** Those lines are spoken in a different style for each temper, by one of three men or three women, at a pitch of each person's own. The 241 story and police lines that were only subtitles have voices as well. (`tools/street_voices.mjs`)
- **The open mic.** Very rarely, a constable leaves his radio on at the worst possible moment: a ten-minute scene in 103 lines, with fewer patrols on the road and the whole city talking about it the next day. (`openmic.js`)
- **Shacks and more kinds of houses.** Seventeen new kinds, from zinc shacks and backyard rooms to thatch, Cape Dutch, Tuscan and flat-roofed modern homes, placed by area. (`dwellings.js`)
- **Side streets as narrow as the real ones,** with houses moved or trimmed where they stood in the road. (`roadwidths.js`)
- **A fresh copy builds its own map.** On the first start the game opens straight away and builds the map in the background, with a progress bar in the garage. A drive waits for it on the loading screen. A dropped download goes on where it stopped, a damaged map is replaced, and a failure says why and can be tried again. Before, this only showed in a terminal, and a failure left free roam empty. (`mapsetup.js`, `tools/get-map.mjs`)
- **Drunk drivers.** Most are on the road from 18:00 to midnight, busiest from 20:00 to 23:00, and more on Friday and Saturday nights, on payday weekends and in December. The hours follow Johannesburg metro police arrests from 2023 to 2025. They weave over the line, turn wide, change speed for no reason, stop short of the line or past it, and sit at a green robot. A few drive without lights. (`baddrivers.js`, `rhythm.js`)
- **Drivers with no sense.** About one car in 25. They ignore red robots and stop signs, overtake on the shoulder over the yellow line or into the oncoming traffic, and take the bay somebody else was about to reverse into. (`baddrivers.js`)
- **Trips.** Eat mushrooms and drive into a building: on your screen the car goes straight up the wall, with imaginary KSS cars around you, golden mushrooms to collect and a jump off the roof. Everybody else, online too, sees a car stuck against a wall with its wheels spinning. Two bankies of dagga bring out tokoloshes, mushrooms bring giant hadedas, and too much drink brings ghost taxis. Each starts with an anime close-up. (`visions.js`)
- **Bra Zakes's five jobs**, offered by phone in free roam, from "Zol and behold" to "The full buffet".
- **It is a crime.** Swerve past a patrol drunk or high and KSS comes after you. A trip up a wall ends with a drug-driving charge and at least one star. Officers at a roadside stop now notice mushrooms as well.
- **Kasi taal.** Messages on the screen speak tsotsitaal. Pause → "Kasi taal" sets it to off, a bit or full, and explains the words. More street talk in the trick captions. (`taal.js`)
- **More to eat and drink:** umqombothi, bunny chow, gemmer and a muffin with something extra in the shops; magwinya, mogodu and umqombothi at the tavern.
- **Online: who is around.** Each driver gets a street name over the car, and a list shows the five nearest with distance and connection quality. The name is worked out from the random player id, so nothing about you is sent.
- **Everybody has a face of their own.** About a third of the people on the street look like fashion models: high cheekbones, a clean jaw, full lips, even skin, a little taller. A quarter are the opposite: big or crooked noses, ears that stick out, double chins, bushy brows, spots and bags. The rest are in between. It is the same for men and women, slim and full-figured, and every skin colour, from the deepest brown to pale. Heads are in better proportion, and eyes look less staring. The figures were rebuilt too: shoulders that slope and run into the arms, slimmer necks, fuller braids and locs, soft hairlines and tips, and hips and chests without hard edges. Afros have a soft, uneven edge, front braids hang as one bundle, and somebody with a big belly puts their hands on their hips instead of folding their arms through it. The finest figures are kept for the eight people nearest the car, within 16 metres. (`peoplelook.js`, `walkers.js`, `tools/people_hd.py`)
- **Characters on the pavement.** Twenty-four kinds of people who act funny, strange or suspicious, or just go about their day: a man photographing strangers, a dancer with no music, a gangster in slippers, a silver statue, somebody walking an iron, a skelm at the car doors, a car guard, people late for work. They bother passers-by, who react, and answer when you hoot (**2**). (`oddballs.js`)
- **Road rage.** Drivers you hit, scrape, squeeze past, hoot at, tailgate or block get angry. They hoot, shout and brake-test you, and one who snaps chases you in their own car. (`roadrage.js`)
- **Mistakes.** Police, private security, hit squads and ordinary drivers get things wrong: missed turns, spins, stalls, wrong streets, sleeping at a green robot. KSS control can send units to the wrong street, and an officer can write down the wrong number plate. (`mistakes.js`)
- **Ministers race at night.** From 20:00 to 05:00 they race past on the main roads without an escort, and the job board has a R24 000 race against them, *Midnight ministers*. (`ministers.js`, `bluelights.js`)
- **Every car has its own face and tail.** Each of the 17 body styles has its own headlamps, tail lamps, grille and invented badge, plus details that suit it: fog lamps, air ducts, chrome bumper lines, rear diffusers, side steps, roof rails, mud flaps or a tow bar.
- **More garage parts.** Five wheels (Five star, Mesh, Blade, Steelie, Turbofan), two spoilers (Ducktail, Swan neck), two exhausts (Quad tips, Centre exit), an Aero bumper, an Aero kit and a Roof box. Bakkies get a Canopy, Load hoops, Side steps and, on the 4×4s, a Winch bumper. The minibus gets a Rear ladder and an Air-con pod. Friends need this version to see a car that uses them.
- **Fuller interiors.** Lit dials, a screen or radio, a centre console with a gear lever, door panels with armrests, and a rear-view mirror.
- **More realistic cars.** All 22 vehicles, and the traffic, have sculpted doors with a shoulder line, gloss-black window frames, closed door tops, new mirrors and door handles, bumper seams and better lamps: dark angled housings with light blades on modern cars, square ones on older cars. Seats and steering wheels have proper shapes, and the garage is lit like a photo studio.
- **New car: Bergwind R** (R175 000). A low, wide three-door sports hatch with a long black roof, a mesh intake, twin pipes and a lamp bar across the back.
- **Scenes on the pavement.** Small scenes play out beside the road: arguments, dancers filming a TikTok, a prank, a proposal, a braai, a street preacher and more. Stop within 20 m and press **3** to film one for six seconds; the clip pays by its views. (`streetmoments.js`)
- **More vehicles on show in the garage.** KSS units, Private security and Ministerial each have their own tab. They are view only. (`services.js`)
- **Ministerial cars** are black with smoked glass, hidden blue strobes and four roof antennas. The deputy minister rides in a saloon.
- **Close-up people.** The ten people nearest the car have sculpted faces and painted skin, eyes, hair and cloth. The low setting leaves them out. (`people4`, `peoplelook.js`)
- **New poses** for people on the street: filming, dancing, pointing and shouting, hands on the head.
- **Different street surfaces.** Side streets can be worn tar, fresh tar, brick paving, tar worn down to stone, or gravel. (`roadwear.js`)
- **Tree roots** lift and crack the road at the kerb, and the car feels it.
- **Guild withdrawals.** A "Withdraw R5 000" button for the boss or underboss.
- **One simple way to start on every system.** `run.sh` (Linux, macOS), `run.bat` (Windows) and `Need-for-Kassie.desktop` (double-click on Linux). The older launchers still work. The first start fetches a missing package and the map by itself, and `--help` lists the options.
- **Shopkeepers with jokes and a special sauce.** Seven invented keepers run the spazas, bottle stores and markets, each with their own lines. Buy food and they add a free sauce that fills some boost or slow motion. New jokes in the tips and stunt captions too. (`keepers.js`)
- **Free will (F8).** Eight dares at three levels with bets on yourself, races against the clock to any place on the map, and sixteen people on the street who ask you something and may come back later. Your answers earn titles with perks: Heart, Hustle or Chaos. Finishing everything pays R250 000. (`freewill.js`)
- **Just because (F8 or the full stop key).** Sbu stops, gets out and does one of twelve random things on the pavement while people film him: keep a beat, keep your balance, or say the right thing to a stranger. Clips earn views, cash and followers. (`impulse.js`)
- **People with free will.** Six new pavement scenes of people doing things because they can. Film them or join in. (`streetmoments.js`)
- **Menu music.** "Garage lights", an original theme, plays in the garage, the story screens and while the map loads. P turns it off; the car radio has its own setting. It drops while somebody speaks. (`beat.js`)
- **Animated loading screen.** Your own car drives through Joburg at night while the map loads, with a real progress bar, the current step and tips. KSS lights follow you in a police heat or a story drive. Fast travel has a small version. (`loading.js`)

### Changed

- **Releases have their own folder.** `tools/build-release.mjs` and `tools/build-playgama.mjs` write to `releases/v<version>/`; the older packages moved to `releases/old/`. A Windows or macOS package never gets another system's desktop runtime any more.
- **Faster corners.** In free roam, braking while you turn now turns the car, and a handbrake turn bends the car's path instead of spinning its nose while it slides straight on. Cars also hold about 45 % more grip in a bend, and keep more power through it. Rivals and police drive by the same rules; the Raw assist is unchanged. (`handling.js`)
- **Online play is smoother and lighter.** Other cars are drawn closer to live on a good line, and stay smooth on an uneven one or far away. The car's build is sent only when it changes and every five seconds, not twenty times a second. Distant drivers use the lighter car model.
- **Online reconnects.** If everybody goes quiet at once (sleep, a new Wi-Fi), the game looks for drivers again by itself.
- **Potholes are real holes** with broken edges, stones and rainwater. On ruined streets some are most of a lane wide. Each wheel drops into them separately.
- **People** at street corners and in protests use the real character models instead of simple shapes.
- **Cars** have smoother, more detailed bodies, both the player's and the traffic.
- **Daylight shade** is less blue.
- **Leaving a guild** pays its bank back to you.
- **Minimap** shows ordinary traffic. Patrol cars look like any other car unless the burner phone's lookout is active.
- **Wrecking your car** loses the takedown bounty. Fitting cloned plates to shake off KSS banks it.
- **The first story race** now has two police units.
- **The Daily Gogga** stays on screen until you close it.

### Removed

- The slim jim and signal jammer are no longer sold, because nothing in the game used them.

### Fixed

- **Steep streets no longer throw the car about.** Down a slope of more than one in five the car hopped, and was damaged each time it came down. (`handling.js`)
- **No more garden walls in the road** inside sharp bends. (`roam.js`)
- **New players see the keys.** A small card shows the main keys on a first drive and goes away after twelve seconds of driving. Before, nothing on screen said how to drive.
- **Black screen before the Simmonds Dash.** The three-second countdown now shows the street and your rival.
**Money and jobs**

- City sprints and Solo races paid for the last leg only, so wins were underpaid and losers got nothing.
- The supply run could be repeated without waiting, for unlimited money.
- Cargo stayed in the boot after leaving in the middle of a cargo job.
- A failed sat-nav recalculation cancelled the job. The old route is now kept.
- Accepting a phone offer while busy gave no explanation.
- The hoodie, burner phone, dagga and mushrooms did not have all the effects they describe.
- The pistol could be dropped to dodge a police search.
- Drinks could still be ordered after a venue was raided.
- Closing a dance battle while waiting avoided the loss.

**Driving and police**

- **One set of driving rules for everybody.** Holding the throttle through a corner no longer pushes your car wide: the driving aids ease off until the front tyres grip. Drift mode and the handbrake still slide. Convoys, racing ministers, race rivals and the sprint rival now keep to the grip your car has, and rivals feel potholes and use their own car's size and weight. Your own driving settings no longer change how other cars drive. (`handling.js`, `bluelights.js`, `model.js`)
- Other players' front wheels turn when they steer.
- A route no longer starts by going out to the corner and straight back. (`navigation.js`)
- Parts bought during a drive now work straight away.
- Fast travel to a strip or a network pick-up could face the car the wrong way.
- Fleeing cars pointed the wrong way when heading east or west.
- Some U-turns were not recognised.
- The court and police-side story branch could not be reached.
- The parts shop (F3) was blocked while a crew scene was only waiting.

**Roads and bridges**

- Overlapping freeway carriageways, uneven decks, ramps that were too steep and buildings standing on roads are corrected when the map loads. The map pack itself is unchanged. (`roadfixes.js`, made by `tools/road_fixes.mjs`)
- Cars were thrown up, dropped or stopped by invisible walls where ramps meet bridges.
- Guardrails and parapets stood across slip-road lanes.
- Fast travel to a bridge could put the car underneath it.
- Routes, rivals and road names could pick the wrong level where streets cross.

**Menus and saves**

- The pause menu could open over a shop, stop, venue or newspaper while the world kept running.
- Cancelling "Loading map…" could still open the world.
- The pause timer was not reset between races.
- A full disk could lose an old save during the move to profiles.
- A deleted profile could be written back as the page reloaded.
- Held keys could close the newspaper by accident.

**Online**

- Going online teleported the car into streets that had not loaded, so it could fall and be wrecked. It now travels there normally, and stays put if you are busy.
- Resets and tows could look like cheating to other players.
- An older, slower join could overtake a newer one.
- Returning to the garage now leaves online play.
- The game now says so when the local launcher has stopped.

**Starting the game**

- The window and browser start only worked on Linux; Windows and macOS had no way to open the game without the desktop runtime.
- Starting the game twice could leave a dead window, or show an empty garage on another address. It now opens the running game again.
- Node.js was not found when the game was started from the desktop.
- The map download needed tools that macOS and Windows may not have.
- `Play.sh` ignored `--offline`.
- On a busy or slow computer, starting the game twice could open a second game with an empty garage.
- Filming a clip on the pavement made no sound.
- With two or more player profiles, the Switch, Rename and Delete buttons lay on top of each other.
- The sound button did not tell screen readers whether sound was on.
- Eight saves, such as the tone of the story and the crimes you stopped, were missing from a profile's list of saves. On a browser that cannot list its storage, deleting the profile left them behind.

**Graphics**

- Black bumpers and trim were drawn as window glass.
- Rear number plates were hidden inside some bumpers.
- Billboards counted as landed while still in the air.
- Protest placards kept bobbing after their holders stopped.
- One bad pixel in the street reflections could turn every car black.
- The radio read the wrong field for the road name.

### Performance

- Crowds, trees and other repeated objects are sorted in one pass instead of several.
- Only lit street lamps are sent to the graphics card.
- Always-visible panels no longer blur the picture behind them.
- Picture quality is no longer lowered when the game code, not the graphics, is the slow part.
- Left-over physics bodies and online listeners are removed when streets unload or you leave the world.

### Documentation

- The README is now short, and the full player guide is in `GUIDE.md`.
- Map details moved to `MAP.md`, and peer races and downloads to `NETWORK.md`.
- The controls list was completed and corrected.

### Tests

- New: `carFaces`, `bughunt`, `bridges`, `roadwear`, `services`, `streetmoments` and `launch`.
- New checks for all of the code: every import, file, element and save name (`everyfile`), the drawing modules on a stand-in page (`fakepage`), street rules (`streetrules`), and every key, panel, car, part and dialog in a real browser (`tests/keys.py`, `tests/garage.py`).
- Updated for new save names, the newspaper, the garage tabs and the story side-goal pay.
- Triangle limits raised for the more detailed cars and street objects.
