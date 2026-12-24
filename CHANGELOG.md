# Changelog

What changed in Need for Kassie, newest first. The changelog starts here; for anything older, see the git history.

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
