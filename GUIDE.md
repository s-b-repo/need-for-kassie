# Need for Kassie · Player guide

New here? Install or update in one command (no manual Node.js setup required; saves & map pack preserved):

- **Windows (PowerShell):**
  ```powershell
  irm https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.ps1 | iex
  ```
- **Linux / macOS (Terminal):**
  ```sh
  curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh
  ```

See the [README](README.md) for manual downloads & launch flags, and [NETWORK.md](NETWORK.md#instant-1-command-install--download-security) for SHA-256 verification and security details.

- [Controls](#controls)
- [Ways to play](#ways-to-play)
- [Driving](#driving)
- [Crashes and damage](#crashes-and-damage)
- [Police](#police)
- [Street life](#street-life)
- [Traffic](#traffic)
- [Your cars](#your-cars)
- [Sound, saves and settings](#sound-saves-and-settings)
- [How real is it?](#how-real-is-it)

## Controls

### Driving

| Key | Action |
| --- | --- |
| **W**, **S**, **A**/**D** or arrows | Accelerate, brake, steer. Hold S after stopping to reverse. Hold **W+S** under 36 km/h for a line-lock burnout and launch control; add **A** or **D** for Kasi spinning donuts |
| **Shift** | Boost. Release to refill (drifting, oncoming speed and clean landings also refill the tank) |
| **Space** | Handbrake in free roam, boost in arcade sprints |
| **/** or Right-click | Kinetic Shunt / body-check: directional ram lunge, Counter-Shunt Parry against KSS PIT/Box plays and roadblock breach |
| **]** | Flash high-beam brights (hold for brights): moves slower traffic left, dazzles oncoming night KSS and challenges Outrun runners |
| **;** | Hazards: single-tap for a 2-blink SA *Sharp! Thanks* or *Hazard Taunt*; double-tap for continuous hazards |
| **,** | Anti-lag flame purge (electric arc pulse on the Igoli Hyper); mid-combo overclocks your Hustle multiplier (+35 % to +125 %) |
| **-** / **=** | Left / right turn indicators (auto-cancel after the turn) |
| **C** | Camera |
| **R** | Put the car back on the street |
| **L** | Slow motion. Drift, jump and drive on the edge to fill the meter |
| **1** | Tactical gadget |
| **2** | Taxi hoot. Hold it to keep hooting; double-tap near a minibus taxi for a hoot-back salute |

### Free roam

| Key | Action |
| --- | --- |
| **J** | Job board. Press it again during a job to abandon it |
| **Tab** | Map, search, fast travel and sat-nav |
| **N** | Minimap zoom |
| **F3** | Parts and paint |
| **I** | Pockets and boot |
| **\`** | Quick-action Toy Wheel (then **1–8** or pointer aim for brights, flame pop, dance, hazards, neon, stealth, photo or GPS: Nearest Fun) |
| **5–8** | Car dances: hop, sway, light show, beat rev (works solo under 15 km/h as well as online) |
| **0** | Whistle at the nearest person. Offline only: online this key is the dance-off |
| **4** | Walk in, buy or tip |
| **3** | Film a street scene |
| **G** | Give, pay for a wash or buy at a robot; away from robots, tip an orange-bib car guard R20 for protection and intel |
| **Z** / **X** | Pay the fine / offer a cooldrink |
| **Q** / **E** | Call the bent dispatcher / the docket clerk, once you have bought the number. The first press shows the price; press again within 4 seconds to pay |
| **Enter** | Fire, if you carry a gun |
| **F4** / **F6** / **F7** | Your business / guild / mods |
| **F10** | Papers: money, messages, records, ladder, story |
| **[** | KSS dash light, once you have one |
| **F8** | Free will: just because, dares, race the clock, who you are |
| **.** | Get out and do something for no reason, or join in with somebody |

### Online world

| Key | Action |
| --- | --- |
| **U** | Go online or offline |
| **5–8** | Car dances (also work solo offline under 15 km/h) |
| **9** | Fair game: other players who also switch it on can shoot at your car, and you at theirs |
| **0** | Ask for a dance-off, or accept one |
| **Y** | Phone |

### World, picture and sound

| Key | Action |
| --- | --- |
| **T** / **K** | Three hours later / next weather |
| **B** | Traffic signals: mixed, all working, power cut, metro directing |
| **V** | Photo mode (inside photo mode: **1–4** presets, **G** composition grids, **P** Car-Pose bar, **H** hide UI) |
| **F9** | Record a clip |
| **F2** | Telemetry |
| **F** | Fullscreen |
| **M** | Sound |
| **P** | Music: the menu theme in the garage and story, the car radio on the road |
| **O** | Next radio station |
| **Esc** or **H** | Pause |

In the garage, **1–9** pick a car, the left and right arrows change it, and holding **Space** revs the car in the 3D showroom.

### Controller

Works in free roam with a standard layout. It has been checked with a simulated pad, not on real hardware.

| Button | Action |
| --- | --- |
| Left stick | Steer |
| Right / left trigger | Accelerate / brake and reverse |
| A | Handbrake |
| B or right bumper | Boost |
| Y | Camera |
| X | Recover |
| Left bumper | Signals |
| D-pad Up / Down | Tactical gadget (**1**) / Taxi hoot (**2**) |
| D-pad Left / Right | Slow motion (**L**) / Records clerk or drag upshift (**E**) |
| Start / Back | Pause / jobs |

## Ways to play

### Free roam

Open the map with **Tab** and search for a town, suburb or landmark to travel there. You can also drive the whole way. Fast travel is locked during jobs.

**On the map** opens eight switches: taxi ranks, racers, police and court, business and crews, petrol and shops, homes and hideouts, power cuts, and cars on the road. Power cuts and cars start hidden. The game remembers what you choose. The search ring of a chase and the stop of your job always show.

Switch the map to **Sat-nav** and pick a place, and Mavis talks you there turn by turn. She also reads out the turns of jobs and races, and has opinions on your driving. To quieten her, set `localStorage` `kassie-satnav` to `quiet` (captions only) or `off`.

### Jobs

Press **J**, then a number:

- **1–8:** lift club (in the Vaya 16, a taxi load), Hot parts, Cable crew, Cash van tail, Simmonds Dash and three izinkabi jobs. In those you stop a hit car before it reaches its target, drive two hired guns away, or carry a witness across town. Only the driving is shown.
- **R:** a street sprint through four gates about 400 m apart. Beat par for the whole purse. Up to a fifth over pays 60 %, and slower pays 30 %.
- **9** and **0:** the two crews, below.
- **V**, **C**, **B:** tonight's race, cups and race records.
- **L** and **G:** the Street Ladder and drag nights.
- **M:** the black market.

The three big motorcade contracts want a street name and some motorcade experience first, have a waiting time, and pay mostly in **hot money**. Hot money buys on the black market; wash the rest under **F10** → *Money*, or in a front of your own (**F4**).

Follow the gold line and the direction arrow. For the last stop of a fare, slow below 32 km/h within 22 m. If you miss a turn, the route stays on the map.

**Simmonds Dash** is a 680 m strip on the mapped M27 in central Johannesburg. The pink coupé runs a fixed 14.30 seconds and can't touch you.

### Crews

You can work for two invented crews: **Ghost Plates**, a car-theft syndicate, and **The Ledger**, izinkabi who need a driver. Each has six jobs and six ranks.

- Every job counts towards your next rank with that crew.
- A rank pays a one-time bonus, from R2 500 to R180 000.
- Ranks raise what the crew pays, up to ×2 for one and ×2.25 for the other.
- Ranks also open harder jobs and garage parts, and some give you a car.
- Stopping the hit car or carrying the witness costs you one job of standing with The Ledger.

### Races

Press **J**, then **S** for city courses or **N** for the eight freeway routes on the N1 and N14. You can also choose a course at the lower left of the garage, or stop under one of the start frames that stand over the road. You race rival crews from gate to gate through live traffic.

The panel before a start shows the course, the medal times and what each place pays.

| Difficulty | Purse | Opens |
| --- | ---: | --- |
| Street | ×0.8 | from the start |
| Pro | ×1 | from the start |
| Expert | ×1.6 | after a win on Pro on that course |
| Kasi legend | ×2.2 | after a win on Expert on that course |

Second place takes 45 % and third 25 %; everybody else gets the start fee back in cash. Wins in a row add 10 % each, up to 50 %. After three wins on one course in a game day it pays less.

| Way to race | What changes | Purse |
| --- | --- | ---: |
| Police heat | KSS is told at the start | +50 % |
| Eliminator | The last car at every second gate is out, and each gate survived pays | the usual |
| Lights out | No robots, no street lights | +35 % |
| Loaded run | A boot full of glass; every knock costs | up to +50 % |
| Rush hour | Half as much traffic again | +25 % |
| Wager | One rival, for money you both put up | the stake |
| Time attack | You, the clock and a ghost of your best run | medals only |

- **Grid launches.** Open-world races open with a 3-2-1-GO gantry and a green rev window on the shift bar. Hold throttle in the green zone on GO for a **PERFECT LAUNCH!** boost surge; over-revving triggers **WHEELSPIN** with tyre smoke.
- **Tonight's race** (**J**, **V**) changes during the day. The first win of the day pays double.
- **Records** (**J**, **B**, or **F10**) keep best times, splits and medals for every course.
- **Slipstream.** Sit close behind a car at speed and it pulls you along. Pull out and pass soon after for a slingshot, which adds boost.
- **Rivals** overtake, use boost with visible exhaust flames, block and make mistakes under pressure. Rubber-banding uses a smooth curve that fades completely over the final 300 m so close finishes stay fair.

### Outrun battles

Eight roaming Jozi street runners cruise Gauteng's main roads in glowing custom cars. Pull within range and flash brights (**]**) or hoot (**2**) to start an instant rolling-start **Outrun** battle with zero menus.

- **Leader calls the route.** There are no checkpoints: pull **250 m** clear of your rival anywhere across Gauteng to take the pot.
- **Heat Outrun.** If KSS joins mid-duel, the payout jumps by **+75 %**.
- **Double-or-Nothing.** Within 5.5 seconds after a win, flash brights again to chain straight into a higher-multiplier streak.

### Cups

Press **J**, then **C**. A cup is three or four races against the same field. Places score 10, 7, 5, 3, 2 and 1 points, and damage carries over to the next round. You can stop after any round and go on later. Each cup can be raced on Pro, Expert and Kasi legend.

| Cup | Rounds | Entry | First prize on Pro |
| --- | ---: | ---: | ---: |
| Kasi Cup (class C and D cars) | 3 | free | R12 000 |
| Jozi Nights | 3 | R1 500 | R20 000 |
| Jacaranda Cup | 3 | R2 500 | R28 000 |
| N1 Masters (class B and up) | 4 | R5 000 | R60 000 |
| Cabinet Reshuffle | 4 | R10 000 | R90 000 |

Winning one also gives a lasting perk.

### The Street Ladder

Press **J**, then **L**. Sixteen named racers stand above you. Finish a race ahead of somebody higher up and their place is yours, three places a race at most. Captains give way only one to one, for a stake, and each leaves you a perk. They remember: wreck somebody and they shut the door on you; race them clean and they may let you sit in their slipstream.

They also cruise the city near home. Hoot (**2**) next to one for a duel.

### Drag racing

- **At a red robot** somebody may pull up beside you. Rev on the handbrake to say yes, and go on green.
- **Drag nights** run from 19:00 to 02:00: Fridays in Simmonds Street, Saturdays out of town. Press **J**, then **G**. Two runs won wins the night. **E** changes up; do it near the top of the rev bar.

### The taxi trade

In the Vaya 16, taxi work is a trade of its own. Press **J** and open **Taxi**.

- **Load** at a rank, where the marshal asks which line you want, or at the kerb with **1**. Hoot to bring one more running.
- **On the road** people call their stops, pass money forward for change and put up a hand at the kerb. Rough driving lowers the mood; a happy taxi tips.
- **Fifteen seats.** You can squeeze in eighteen, but KSS sometimes counts heads: R1 500 for overloading and R2 000 for driving without a permit.
- **Six steps**, from *Spare driver* to *Line legend* at 2 000 people carried, bring better pay, longer lines, a helper and charters.
- **Five invented associations** run the ranks. Load at theirs too often and tension rises until they box you in. Talk it over at the grill, or join one. On stay-away days nobody drives, unless you take the risk or bring the mediator round.
- **The signwriter** at a big rank sells boards, slogans, seats and sound.

### Driving for KSS

After the first chapter, a big enough bust can end in court with an offer: drive for KSS instead of paying. You then get a **KSS** tab on the job board (**J**, **K**) with ten jobs and six ranks, from *Informant* to *Task force liaison*.

- The first five jobs are probation. Fail three and the deal is off.
- Working for crews and networks as well raises **suspicion**. At 100 KSS turns on you. KSS jobs lower it.
- From *Pursuit driver* on, **\[** switches on a blue dash light and the cars ahead pull over.

### Story

Play 24 chapters in three acts as Sbu Maseko: sprints, night stops, a chase with an unmarked unit, and two showdowns with the Copper Kings. In a showdown, **J** strikes when there is an opening, **K** blocks and **L** feints. Each chapter's prize is paid once.

Every chapter's reward also does something in free roam, from a free workshop in Orlando to your own weekly race, the Maseko Cup. **F10** → *Story* lists what you have. Two of your choices, about Koos and about whom to trust, have consequences there as well.

### Goals, honours and the logbook

Press **J**, then **H** (or **Esc**, Goals). The garage has a Goals button with today's list.

- **Today**: three tasks for the day and one for the week, chosen from what you can do now. Pin one with *Show on screen* and it stays under the street name while you have no job. You may swap one task a day.
- A daily task pays R2 000 to R7 000, a weekly one R25 000 to R55 000. All three of the day done pays R2 500 more.
- Days in a row pay more: x1.25 at 3 days, x1.5 at 7, x1.75 at 14, x2 at 30. One missed day a week is forgiven.
- A new list needs a new day in the game and 25 minutes of driving since the last one.
- **Honours**: 32 honours in bronze, silver and gold for R2 500, R10 000 and R35 000, each paid once, and the 19 street honours with how to get them.
- **Logbook**: how much of the game you have done, counting only what you can still reach. It pays R10 000 at 25%, R25 000 at 50%, R60 000 at 75% and R150 000 at 100%.
- When it is quiet for a while, one line says what is closest. Switch it off in **Esc**, Services, *Say what is closest*.

### Lessons

New players get short lessons from Auntie Palesa when they apply: one key, one line. Each pays R250. All of them together pay R5 000 and a bag with a spare wheel, tape and a cooldrink. They are off for anyone who has driven more than an hour. The switch is in **Esc**, Services, *Lessons from Auntie Palesa*.

### Papers (F10)

The pages are in five folders: Money, The road, The law, The story and Notes.

- **The law, Docket**: what the KSS calls you, points to the next level, charges, shootings, what you paid under the table, and who you could phone.
- **The law, Licence**: demerit points (more than 12 and the licence is suspended), your plates, and your fines. A fine is half price for the first 30 minutes of driving. Twenty minutes after that it becomes an order, and any unit may stop you for it. Pay here or with **Z**.
- A red mark on Papers in the pause menu means something is due.
- **Notes, Keys**: every key of the open world.

### Peer race

Race one friend on an arcade course: Jozi Gold (2.48 km), Jacaranda Run (3.21 km) or Soweto Rush (3.61 km). There is no traffic, no police and no prize money.

- Press the accelerator around GO for a quick launch.
- Brake before tight bends, and stay near the centre through fast corners to refill boost.
- Cars can overlap. The best time wins.
- After the first finish, the other driver has 15 seconds.

[How to connect](NETWORK.md#peer-races).

### Online world

Press **U** in free roam to share the streets with up to 70 players. The game asks first, because joining makes your IP address public. [How it works](NETWORK.md).

## Driving

The free-roam car behaves like a road car:

- **Grip has a limit.** With the Street assist, standard tyres hold about 1.4 g in a corner; Sport gives less and Raw about 0.95 g. They stop from 100 km/h in 38 m on a dry road. Wet and snowy roads take far longer.
- **Braking and power use up grip** that you need for cornering, but with the Street assist a braking car still turns in. Brake and steer together for a tight corner.
- **The handbrake turns the car, not only its nose.** Hold it with the steering at speed and the car slides round the corner at an angle. Let go and accelerate to leave it. At low speed it still swings you right round.
- **The gearbox** is a six-speed automatic, with the gear shown beside your speed.
- **Steering and stability aids** for the keyboard are always on, with last-key-wins countersteering so rapid A/D transitions never cancel out. Hold the throttle through a corner and they ease it off until the front tyres grip. Lifting off yourself still turns tighter. Drift mode and the handbrake switch the easing off.
- **Everybody has the same grip.** Race rivals, police and convoys brake for corners as you do.
- **Risk-reward nitro flow and Apex Exit.** Besides near misses, sustained drifting, driving fast in the oncoming lane and landing clean jumps refill your boost tank. Straightening out cleanly under throttle after a sustained drift fires an **APEX EXIT!** acceleration surge and exhaust pop.
- **Tactile dash.** Turbo builds show a live **PSI** spool bar and the electric Igoli Hyper shows a live **kW** load bar tucked under the shift strip, with progressive shift lights, upshift gear pops and speed-milestone shimmers at 100, 160, 220 and 280 km/h. Click the speed-limiter badge on the dash to cycle **Off → 60 → 120 km/h**.

### Stunts, spinning and shunts

- **Line-lock burnouts and Launch Control:** hold **W + S** below 36 km/h to hold the front brakes, build revs and tyre smoke, then release **S** in the sweet spot for a Launch Control surge.
- **Kasi spinning (Gusheshe donuts):** hold **W + S + A** or **D** below 36 km/h to lock into tight donuts with thick smoke and skidmarks (classic RWD spinners such as the Shisa Spinner, Kasi Box 325, Bhubesi SS and Tlokwe Slam earn an extra bonus).
- **Stunt chains:** whip a **Rockford J-turn** from reverse, link left-to-right **switchback drifts**, or land a jump straight into a **touchdown drift** for Hustle points and boost.
- **Kinetic Shunt** (**/** or Right-click): spends 22 % boost for a directional side or forward lunge with 60 % incoming damage resistance while braced and 1.65× knockback. Shunting during an active KSS PIT or Box-in triggers a **Counter-Shunt Parry** (`PIT COUNTER!` / `BOX BREAK!`), cutting cooldown and refunding boost.
- **Signature Takedowns:** wrecking a pursuit unit off a flyover (`FLYOVER SEND!` ×2.0), under a Pursuit Breaker (`DROP CRUSH!` ×1.6), into traffic (`TRAFFIC CHECK!` ×1.5), into a wall (`WALL SLAM!` ×1.4) or via shunt/PIT (`×1.35`) multiplies the takedown bounty and refills boost and slow motion.
- **Anti-Lag Flame Purge and Hustle Overclock** (**,**): anytime, fires a triple-pop exhaust flame burst (or electric arc pulse on the Igoli Hyper) that people on the pavement react to. Pressed during a live Hustle combo, it spends 10 % boost to stack **Overclock** (+35 %, +75 %, +125 %), adds 2.5 s to the decay timer, and escalates KSS heat risk at stacks 2 and 3. Pulling over unseen lets you cash out safely early at 85 %.

### Road language, Toy Wheel and action cues

- **Flash brights** (**]**): flashes or holds high-beams. Slower fast-lane drivers pull left onto the shoulder, oncoming KSS units at night are briefly dazzled, and nearby Outrun runners accept a rolling duel.
- **SA hazards** (**;**): single-tap flashes two courtesy blinks — **Sharp! Thanks** (+R50) after a driver yields or a near miss, or **Hazard Taunt** (+1.5 s Hustle combo extension) after an overtake. Double-tap locks continuous hazards, letting you bluff a breakdown on the verge below 3 stars for extra spotting grace.
- **Turn indicators** (**-** / **=**): signal left or right and cancel automatically once you finish the turn.
- **Quick-action Toy Wheel** (**`** or the Toy Wheel button beside the gadget button): 8-slice radial menu (pointer aim or **1–8**) for Brights, Flame Pop, Car Dance, Hazards, Cycle Neon, Stealth Lights, Photo Mode and **GPS: Nearest Fun** (routes sat-nav to the closest Speed Blitz, Stash Drop, roaming racer, un-3-starred strip, Kasi Spin Pitch or workshop).
- **Contextual Action Cues and Blitz/Stash GPS:** when free roam is calm, a single clickable prompt pill highlights the closest street opportunity without ever overriding legal or robot prompts. Clicking the active **Speed Blitz** or **Stash Drop** HUD badge sets sat-nav straight to it.

Hills pull on the car. Flyovers can be driven over and under, and leaving a bridge at speed means a fall. Potholes jolt the car, tug the steering and do a little damage. There are none on freeways and most are on residential streets.

Passing another car within 0.9 m at 50 km/h or more, or threading the gap between two, tops up your boost.

## Crashes and damage

Cars crash as two boxes, not as circles. Each crash takes account of where each car was struck, how hard, and how stiff that part of the car is. A nose driven into a door hurts the car hit broadside about twice as much as the car that hit it, and a blow behind a car's middle spins it, which is how a pursuit stop works. A 60 km/h T-bone wrecks an ordinary traffic car. Two to four hard rams wreck a KSS patrol car. A wrecked unit drops out of the chase and stays where it stopped, dark and dented, and dispatch sends another. A wreck closes its lane and the traffic queues behind it.

Your own car shows its dents where it was hit, and what breaks depends on where:
- The nose takes the engine: it smokes, misfires, and dies after about three hard hits.
- A corner bends a wheel, which pulls and shakes the steering.
- The tail splits the boost tank, which then holds less and leaks.
- A hard blow to the middle of a door smashes its window. A smashed window on the kerb side leaves nothing to stop a smash-and-grab, whatever glass is fitted.

Workshops and hideouts mend the parts as well as the body.

A slow, side-on touch is a scrape, not a crash: you slide along the other car in a shower of sparks. Passing another car within 0.9 m at 50 km/h or more, or threading the gap between two, tops up the boost tank.

### Breaking the city

- Lamp posts, signals, signs, stalls, bins, awnings and garden walls break when you hit them.
- Cones, barriers, bags and signs fly. Skips, brick stacks, sand piles and scaffold legs stop you.
- A house or shed falls to one fast strike, and a small shop needs several. Anything over about four storeys only loses masonry.
- Rubble stays for the session, and you can drive over it slowly.

Damage stays with the car until you mend it: see [Your cars](#your-cars). After a wreck a tow truck takes the car in.

## Police

The police are the Kassie Street Squad (KSS), an invented unit.

### A chase

| Stars | What joins in |
| --- | --- |
| 2 | An Ironhorn Response bakkie, on residential streets |
| 3 | Unmarked Kestrels, from the direction you are heading |
| 4 | A heavy Tactical unit, and roadblocks with a spike strip in the gap |
| 5 | An air unit, until you reach a bridge or tunnel or it goes to refuel |

- Staying in sight for about 50 seconds at three stars or more adds a star.
- Spiked tyres halve your grip and top speed for about half a minute.
- Jackal Recovery follows the tracker in any car you drive for Ghost Plates.
- Police, security and convoy cars knock ordinary traffic out of their way.
- Hitting a pedestrian is a two-star offence if a patrol sees it.
- **Pursuit HUD and minimap hazards:** a bust-proximity gauge appears as units pin you in, and the minimap marks roadblocks (solid red bar) and Kestrel stingers (dashed gold bar).
- **Domino roadblock breaches and Pursuit Breakers:** clipping the nose or tail of a non-armoured roadblock car at speed (or while shunting) keeps 86 % speed, cuts damage by 55 %, flings it sideways into neighbouring units (`DOMINO BREACH!`), refunds boost and trims 5 s off your gadget cooldown; 8-star armoured vehicles stay solid. Crushing multiple pursuit cars under a single Pursuit Breaker scales bounties (`DOUBLE-CRUSH!` / `MULTI-CRUSH!`) and throws up a 4-second debris dust cloud that breaks KSS line-of-sight.

**A bust** ends your job and costs R400, plus R350 for each star the chase reached and R500 more on a hot job. It never takes more than you have. **A wreck** loses your takedown bounty.

### Losing the KSS

The line under the stars tells you where you stand.

- **Seen**: a unit has you in view and the radio tells the rest.
- **Searching 0:24**: they have lost you. The time is how long until the stars are gone if nobody sees you. The ring on the map is where they think you are, and it grows. Outside it the stars fall twice as fast.
- **Cold**: they are driving home.

Units see ahead of them, and all round only when close. Walls hide you. Rain, storms and the dark help, if your lights are out: **F3**, Lights, or **Esc**, Car, Lights.

**Change the car.** A unit that stays close for 3 seconds takes down your colour, car and plates. The card under the stars shows what they know, and patrols remember it for a day. Change enough of it while nobody is looking and the search ends. A respray in the street costs R2 500 and takes 6 seconds. Cloned plates last 30 minutes.

Get lost once and never be seen again, and the escape pays half as much again.

**No easy way out.** With stars on you there is no fast travel and no skipping time. **R** takes 3 seconds standing still, and does not work with a unit within 12 m. Wreck the car and they pull you out of it, unless nobody has seen you for 8 seconds: then you walk away and pay the tow, R800 or more. What you cannot pay goes on your record; **Z** pays it.

### Officers with names

From two stars one of ten officers may join the chase. Whoever catches you comes back keener. Whoever you wreck goes on leave for two days, and after the third time to a desk. Pay back one who caught you for double bounty. See them all under **F10**, Officers.

### Their plays

One at a time, and always called before it comes.

| Play | From | Way out |
|---|---|---|
| Box-in | 3 stars | Brake late, or push out of the open side |
| PIT | 4 stars | Brake, or steer into it |
| Rolling block | 4 stars | Go round by the shoulder or the other lane |
| Funnel | 5 stars | Leave that road, or use the open end |
| Night net | 5 stars, at night | Do not drive a straight line; 3 seconds in the light and everybody knows |
| Rhino ram | 6 stars | Swerve late; it is out for 8 seconds |

Each play you beat pays R800 times your multiplier for the first six in a chase, then R200, and takes 5 seconds off your gadget.

### When you are pulled over

You have six seconds. **Z** pays the fine and **X** offers a cooldrink:

- Patrols usually take it, Kestrels about half the time, and Tactical and the Rhinos rarely.
- Task Force Ndlovu and road closures never do.
- If it is refused, the fine doubles. Now and then the officer is undercover, and the chase restarts two stars hotter.

### Your docket

KSS keeps a docket on your car that does not reset after a chase. It runs from *Clean* through *On file*, *Person of interest*, *Wanted* and *Most wanted* to *Public enemy*.

A higher docket means more plate checks, hotter chases, earlier roadblocks and dearer bribes. Lying low drains it to the bottom of its level. Only the bent clerk takes a level away.

### Caught
- **1 or 2 stars:** a fine at the roadside, as before.
- **3 to 5 stars:** the cells. Press 1 to 4:
  1. **Pay bail**: R1 500, R900 a star and 2 % of your cash. Out at once.
  2. **Phone Mr Seabi**: R4 000, three hours, and +20 in court.
  3. **Sit it out**: free, eight hours. If you sat within the last day, two hours.
  4. **Give them a front**: free, but that network will know who talked.
- **6 to 8 stars:** the same, and the car goes to the pound. Your last car and a lent car are never taken, and only one car stands there at a time.
- If you are out on bail already, bail is half.

Go to the garage with stars on and it counts as caught the next time you open free roam. The game tells you first.

**Light instead of full:** Esc, World, Consequences. Light is only the fine.

### The pound
R2 500, 8 % of the car's value and R600 for every day, ten days at most. Pay at the gate by day or in the garage. Between 20:00 and 04:30 two patrols watch it and you can drive the car out yourself.

### Court
Two days later at 09:00. The doors open at 07:30 and close at 10:30. The date is in F10, The law, Court, and on the map. You can move it once by a day for R1 500.

Plead guilty (+12, but never a dismissal), say nothing, or not guilty (+20 or −15).

| Score | Verdict |
| --- | --- |
| 75 or more | Dismissed, the docket gets lighter |
| 50 to 74 | A fine of 5 % of your cash, at least R1 500 |
| 32 to 49 | Three deliveries in three days (job board, Work), docket −120 |
| under 32 | Suspended: for ten days the next booking costs double |

Miss it and there is a warrant: every chase opens at three stars until you hand yourself in.

### Tolls and the licence
- A gantry you fly past, or cannot pay, puts three times the fee and R60 on your account. After five dodges a patrol waits behind the next one. From R5 000 any unit stops you. Pay in F10, Licence, Tolls and test.
- Over 12 points the licence is suspended. An officer close by asks for it: R2 500, or R800 for a cooldrink. The third time the car goes to the pound.
- Points off: thirty clean minutes take one. A **testing yard** (Booysens, Halfway House, Pretoria West, Comet) takes six for R450: reverse into the dock, park between the cones, pull away on the steel plate. The examiner takes R1 500, and about one in seven is a colleague.
- The bus lane costs R500 after six seconds, on working days 06:00 to 09:00 and 15:30 to 18:30.

### Precincts
Every part of the city belongs to one of 128 KSS stations. What you do there draws attention, 0 to 100:
- **25** they know your plate
- **50** plates are read twice as fast, twice as many traps
- **75** a roadblock every night
- **90** a chase opens a star higher

It fades by four an hour. Stopping a crime there takes 6 off, an honest job 10, a braai at the station (R2 000) 15. Commanders are by the book, hungry, lazy or hunters. A lazy one gives up at his border up to three stars. See the Tab map and F10, Court, Precincts.

### The case
F10, Court, The case: six corners with three pins each, and you only see what you found out.

| Corner | What takes pins off |
| --- | --- |
| Number plates | New plates |
| The car | Another colour |
| Where he hides | Two days without lying low |
| Friends | A new phone (R400), or no answer |
| Money | Spend under R25 000 at a time |
| Shells | A day without the pistol in the car |

A friend who asks for exact things may be asking for somebody else. The truth pins you, and they wait there at night. A lie sends two cars to the wrong place.

When all six are full they come at 05:00. A loyal friend texts you ninety seconds before. Get out of the 400 m cordon and lose them, and most of the board is gone.

### Hideouts

Sixteen real parkades and workshops are hideouts, shown as purple squares on both maps. Pull in and stop out of sight:

- the chase cools four times as fast, and the helicopter can't see you;
- the docket drains;
- a workshop patches up the car.

If a unit watches you go in, that hideout is burnt for five minutes.

### Traffic offences

Running a red light, a stop sign or a marshal's stop is an offence when a patrol is near. Three clean stops in a row pay R150.

**Speed traps** park beside main roads. If you are caught, pull over within 350 m and pay or offer a cooldrink. Drive off and you have two stars.

**Speed cameras.** The 15 fixed speed cameras mapped in OpenStreetMap are drawn with their warning boards, and the game tells you when one is ahead. Passing one at more than 10 km/h over the limit sets off its flash. The fine and demerit points follow the shape of South Africa's AARTO speeding schedule:
- R250 and no points, up to R1 500 and five points.
- 30 km/h over in a 60 zone or slower, or 40 over elsewhere, is a summons: six points and a docket entry.

Fines are paid with Z when you stop, at half price for the first half hour of play. An unpaid fine later becomes an enforcement order: any officer who sees the car pulls it over. More than 12 points suspends the licence. The licence runs on your total play time, saved between sessions, and that clock is far faster than the Act's months, so this is AARTO-shaped, not AARTO.

### Your street name

Your name runs from *Nobody* through *Known at the rank*, *Street name*, *Wanted* and *Most wanted* to *Kasi legend*. Escapes, hot jobs, forced roadblocks, crew promotions and story chapters raise it. A bust lowers it.

### The black market

Press **J**, then **M**. Among other things it sells:

- **a police scanner** (R3 500, once you are *Known at the rank*), to hear KSS and private security over the air;
- **a KSS dispatcher's number**, to send units the wrong way: up to two stars off and ten seconds unseen;
- **a records clerk's number**, to lose a docket.

### Blue-light convoys

Now and then a minister's convoy comes up behind you at 110 to 140 km/h. Hold it up and you get two stars; hit the principal's car and it is four. Tuck in behind it and nobody stops you for speeding.

### Ministers racing at night

From 20:00 to 05:00 the ministers sometimes come past without an escort, racing each other in their official cars. There are no blue lights, no siren, and they are not good at it: they run wide, lock the brakes and spin.

- **Stay in front of all of them for ten seconds** at speed and it pays R5 000.
- **Wreck one and stop beside the car** for the dashcam, worth R9 000. They won't report you, so there are no stars.
- **Race them yourself:** press **J** and pick *Midnight ministers*. It uses one of the city sprint courses and pays R24 000 to the winner. KSS looks the other way. It only runs after dark; **T** moves the clock on.

### Everybody makes mistakes

KSS units, private security and hit squads miss turns, lock their brakes, spin, stall and take the wrong street. It happens more in bends, in the wet, at night and in a damaged car, and patrols do it far more often than Kestrels or the army.

- When you break out of sight, KSS control sometimes sends the units to the wrong street or stops the wrong car. That gives you 7 to 10 seconds.
- Now and then the officer writes down the wrong number plate, and you leave without a fine. This only happens outside a job.
- Other drivers sleep at a green robot, drive through a red one, drift over the line, brake for nothing, indicate for nothing or stall.

### Road rage

Hit a driver, scrape them, squeeze past, hoot at them, sit on their bumper or block the road, and they get angry. Careful drivers take a lot; speedsters and chancers don't. Left alone, they cool down.

1. First they hoot.
2. Then they shout. If you are on their bumper, they may brake hard to scare you.
3. If they snap, they come after you in their own car, shown in pink on the minimap. There is only ever one at a time.

To end it, get 180 m away, last out their temper (25 to 45 seconds), or stop and let them say it to your face, which costs a slap on the roof. They also give up when KSS is after you. Nobody gives chase during a race or a story drive.

## Street life

### At the robots

Every signal junction has someone asking for help, washing windows or selling something. Wait, and they come to your window. **G** gives R10, pays R10 for a wash or buys for R50. You can also just drive off.

At night a few junctions are known for smash-and-grabs. Drive off in time, or fit laminated glass (holds half the time) or bulletproof glass (always holds).

### Free will

Press **F8** for things you do because you feel like it.

- **Just because.** Stop by a pavement and Sbu gets out to do something for no reason: dance with no music, walk the kerb like a tightrope, ask a stranger for a bite of their apple. There are twelve, with three kinds of game: press **Space** on the beat, keep your balance with **A** and **D**, or read a stranger and answer with **1**, **2** or **3**. Good clips bring cash and followers, and followers raise the pay. Something different every time pays more. The full stop key (**.**) picks one for you. Driving off ends it.
- **Join in.** Other people on the pavement use their free will too. Stop within 20 m and press **.** to do it with them for half as many views again, or **3** to film them.
- **Dares.** Eight of them, from holding 120 km/h to driving like a model citizen, each at Easy, Hard and Mad. Bet up to R10 000 on yourself: a win returns 1.5, 2 or 3 times the bet and a purse, a loss takes it. Doing the same dare again soon pays less.
- **Race the clock.** Pick a place, or set the sat-nav anywhere on the map, and get there in time.
- **The street asks.** While you drive with nothing else going on, somebody now and then wants something. **1**, **2** and **3** answer; driving on is fine too. Your answers make you Heart (wins repair the car), Hustle (wins pay more) or Chaos (more time, and wins fill the boost). Some people come back later because of what you said.

Everything fills one list. Finishing it pays R250 000.

### Characters on the pavement

Up to six people near you are up to something of their own (three on the low setting). Stop near one, or hoot with **2**, and they react to you.

- **Funny:** a man who photographs strangers, a selfie taker, a news reader with no channel, a dancer with no music, a gangster in slippers, a boss ordering kotas.
- **Strange:** walking backwards, freezing mid-step, a silver statue that comes alive, copying the person in front, arguing with a robot, walking an iron, judging your hair.
- **Suspicious:** trying car doors, peeping over walls, clicking a remote, pacing, whispering "psst". Nearly always it is nothing: his own car, her cat, or avocados. Most run if you hoot.
- **Ordinary:** a greeter, somebody late for work, a car guard, a taxi passenger, a loud phone call, a shoelace.

Who does what is drawn at random, so looks tell you nothing. They run from trouble like anybody else.

### Scenes on the pavement

Small scenes play out beside the road: arguments, TikTok dancers, a prank, a proposal, a braai, a street preacher and more. Stop within 20 m and press **3** to film one for six seconds. The clip pays by its views, up to R1 500.

### Crimes on the street

Now and then you drive past a crime: a hijacking, a mugging, a phone snatch, a smash-and-grab on a parked car, a shoplifter, cable thieves, wheel thieves or a burglar. A red marker hangs over each crook.

- **Stop them.** Drive at them. Knocking them down stops it, and hooting (**2**) scares some off. If hijackers get away in the car, ram it until they jump out. It pays R350 to R2 400.
- **Help.** A green marker shows who was robbed. Stop within 9 m of them for a moment. They thank you, and it pays a little more.
- Small bumps on the way are forgiven by the police while you are after a crook. Knocking down anybody else is not.
- Your count of crimes stopped is saved and gives you a title.

### Hooting and whistling at people

Hoot (**2**) or whistle (**0**) at somebody and they answer. Keep going at the same person and they get more and more annoyed, in ten steps. How it ends depends on who they are: some kick your car, some film you, one sends a bill, one dances. There are about 380 lines, and what people say also depends on the hour, the rain and how fast you are going. Everybody has a voice of their own.

### The open mic

Very rarely, a married constable forgets that he is married, and that his radio is on. All of Gauteng hears about ten minutes of what follows. While it lasts there are fewer patrols about, small offences are often missed, people on the pavement talk about it, and so does Mavis if you are on a job. The next day in the game everybody is still talking about it, and there are still fewer patrols.

### Carjacking hotspots

The big map shades the police precincts that recorded the most carjackings, using [published SAPS figures](NOTICE.md#credits-for-the-map-data). In a hotspot, a car that stops for a few seconds can be boxed in.

- **Get away:** drive round or back out within about five seconds.
- **Protection:** laminated glass buys two and a half seconds more. Bulletproof glass, or laminated glass with full armour, keeps them out.
- **If you are caught:** you lose up to R2 000 cash, pay up to R1 200 to get the car back damaged, and lose your job. Nobody is hurt.

How often it happens is a game choice, not a statistic. It is at most a 12 % chance per stop by day, and 2.2 times as likely after dark. There are at least three minutes between tries, and none in races, story drives, chases, hideouts or speed traps.

The areas are approximate: 3.5 km around each station, not the real precinct boundaries. Olievenhoutbosch is on the list but has no open position, so it is left out.

### Kasi spinning pitches and crowd hype

Six Gauteng spinning and showoff pitches are marked across the province: **Orlando West Spin Corner**, **Newtown Precinct Pitch**, **Alex Pan-Africa Ring**, **Tembisa Corner Pitch**, **Vosloorus Sunday Lot** and **Pretoria West Showground**.

- Performing tight donuts (**W+S+A/D**), rev-pops (**,**) or solo car dances (**5–8** under 15 km/h) draws a safe ring of 6 to 14 cheering spectators around your car.
- Four Hype Tiers (*Curb Lookers*, *Corner Crowd*, *Kasi Block Party* and *Gusheshe Legend*) pay rolling crowd tips up to **R4 500** when you finish cleanly or roll out of the ring.
- Holding Tier 3 or higher for too long triggers a KSS noise complaint. Touching any spectator immediately scatters the crowd and voids your tips.

### Drive-up car washes, street stands and Gauteng bazaars

Roadside **Kasi Car Washes**, **Chicken Dust**, **Hot Magwinya** and **Braaied Mielies** stands — plus the five historic Gauteng Indian Bazaars (**Fordsburg**, **Marabastad**, **Laudium**, **Lenasia** and **Actonville**) — work as live drive-up stops with no modal freeze.

- **Kasi Car Wash:** pull up under the shade net and pick a full foam wash or quick rinse. Attendants spray and scrub road grime off live over four seconds and grant up to 15 minutes of *Showroom Shine* (slowing dirt buildup).
- **Street food and bazaars:** pick up chicken dust, kotas, magwinya, mielies, mutton bunny chow, samoosas, mithai, homemade atchar, kebabs or an **Oudh mirror charm** (20 minutes of cabin calm that lifts taxi mood and eases road rage) for boost, slow-motion and sobering perks.

### Two-way street language and car guards

- **Live scene reactions:** hooting (**2**), flashing brights (**]**) or popping flames (**,**) beside a pavement scene makes it react — lighting up TikTok dancers for up to **×2** film payout, earning a pavement braai wors roll offer, drawing drama heckles or getting roasted by the street preacher.
- **Orange-bib car guards:** stop beside a car guard and tip R20 (**G** away from robots, or accept the prompt) for a **5-minute, 180 m shield** against night smash-and-grabs and hotspot carjackings, plus a live minimap intel pin (speed traps, stash drops or cruising racers).
- **Taxi salute and rev-pops:** double-tapping **2** beside a traffic minibus taxi gets a stereo twin-tone hoot-back; rev-pops beside walkers draw youth phone-filming cheers or elder scolding.

### Spontaneous street encounters

In calm free roam (never overlapping jobs, races, chases or protests), four short Jozi street-culture encounters can unfold ahead of you:

- **Weekend Lobola Wedding Convoy:** tuck into the Saturday/Sunday convoy and match its rhythmic hoot (**2**) for R1 800.
- **Stranded Taxi / Gogo Emergency Relay:** give a stranded gogo a smooth 600 m lift for up to R2 200 and precinct goodwill.
- **Township Street Diski:** slow down below 34 km/h and give a polite hoot (**2**) so the players clear their crates and ball off the tar for R350 Ubuntu.
- **Lost Rental SUV:** escort the lost driver for R2 000, give quick directions for R400, or send them down the scenic dirt alley for R250 and Chaos flavour.

### Shops and taverns

The 919 bottle stores, taverns, clubs, markets and spaza shops stand where OpenStreetMap has them. Their signs show only the kind of place, never a real name. OpenStreetMap is thin here, so most townships have fewer than they really do. People gather outside, more of them after dark.

Each shop has its own keeper, and it is always the same one: Mama Blessing from Lagos, Uncle Emeka from Enugu, Tannie Marlene from Brakpan, Oom Kobus, Craig from Parkhurst, Gogo Thandi and Uncle Yusuf. Stop outside and press **4**. Buy something to eat or drink and they add their special sauce, free, once every eight minutes: it fills some of the boost or the slow motion.

### Kasi: petrol, shops, sweets and a stokvel

Everything here has a page: **F10, Business, Kasi**. On the **Tab** map you can type `petrol`, a keeper's name or `sweets`.

#### Petrol
- The fuel line is under the speed. On **Easy** a full tank is about 45 minutes of driving, on **Real** about 28, and **Off** switches it all off. If you had already played for more than two hours, it starts switched off.
- Green dots are filling stations. Stop at a pump and answer with **1, 2 or 3**. *What else is there?* opens the card: fill up, R200, R100, tyres (8% less petrol for 30 km), oil and water (R85), windscreen, pie and cooldrink (R45), a jerry can (R250, ten litres), a patch, and the service.
- The price changes on the **first Wednesday** of the month. The evening before a rise there is a queue: wait, or pay R50 to go in front.
- No power, no pumps, unless the station has a generator (10% dearer).
- Tip R10 or more. After three good tips they wave you past the queue; every fourth brings news.
- A **service** is due every 60 minutes of play. Late costs 3% power for every 15 minutes, 12% at most.
- Empty, the car still crawls at about 40 km/h. Races and the story use no petrol, and a job never leaves you dry.
- Driving off without paying brings the KSS, and that station does not serve you for a day.

#### The shops
- Press **4** outside a shop. One stop with a purchase is one visit: **5** visits 10% off, **15** visits 15%, **40** visits 20%.
- From 15 visits you may put up to **R500 on the book** (pay within an hour of play), and they hide you behind the shop for 75 seconds when the KSS has lost sight of you.
- Something to eat can bring the keeper's special sauce. All seven make you the **Sauce Boss**: free sauces work half as strongly again.
- **Sauce run:** take a pot to another keeper. The pot on the card tips with the car. R300 plus R10 for every per cent left; under 30% nobody takes it.

#### Mama Sugar
- Lucky texts you after the seventh sauce, or once you are on the KSS docket. Lekker Lekker Sweets is the pink dot in Orlando West.
- 3 to 8 boxes a run for **R1 500 to R7 000**, and every third run an envelope with half as much again. You need room in the boot for three boxes.
- A constable may wave you down: say it is sweets, leave him a box, or put your foot down (2 stars).
- If the KSS finds the boxes, you drive two runs for nothing. After the raid she never gives you a sweet again.

#### The stokvel
- After your first R5 000 Gogo Dlamini offers you the tenth chair. Everybody pays **R200, R1 000 or R5 000** a round, and one of the ten takes the whole pot: **R2 000, R10 000 or R50 000**.
- A round is **20 minutes of play**. With the game off nothing is due, and a standing order pays by itself.
- On time is +2 trust, late is -5. Behind twice and you are out, and two keepers give you 5% less off for an hour.
- Members ask to swap turns or borrow money: yes, half or no. With **60 trust** you may ask for your turn early.
- Now and then the treasurer drives off with the pot. Ram his bakkie to a standstill and pull up beside him: 90% comes back.
- You can leave from the Kasi page. You get back what you put in, less one round; if you have had the pot, you still owe the rounds that are left. It costs 8 trust.
- Ten rounds on time bring 10% of the pot on top and open the next club. The last round in December is double, with a street party.

### Protests

Street protests with burning tyres can close a road. The crowd chants, shouts at cars that push in, and runs if you drive at it. Speech bubbles show what people say, with the English meaning under other languages.

People you hit fall and may bleed, and there is no reward for it.

### Load-shedding and weather

**Blocks.** Every suburb belongs to one of twelve blocks. At stage 2 a block is off for four hours a day, at stage 4 for eight, at stage 6 for twelve, always in slots of two hours. The chip at the top right shows the stage, your block and its hours.

**Look it up.** Press **F10** and open **Grid and weather** for today's table, a search for any suburb or town, and the forecast. **Tab** shows the blocks on the map. The Block WhatsApp group warns you ten game minutes before your block goes off.

**In the dark.** Robots are four-way stops, cameras and toll booms are dead, and nobody sees far, the KSS neither. Some shops run on a generator, some sell by candle (half the stock, a fifth dearer), some are shut. A job in a block that is really off pays 15% more. A stage you force in the menu pays nothing extra.

**Work in the dark** (press **J**):

- **Diesel for the dancefloor:** R2 800 plus R350 a km. Bring five drums before the power is back. Every crash costs a drum.
- **Night watch:** R6 000. Stay within 110 m of the substation for three minutes. Four bakkies come for the cable; one hard hit stops each. Win, and the block gets its lights back early.
- **Copper harvest:** R9 000 and three stars. Stand still for 30 seconds at the yard, then get to the scrapyard. The block stays dark two hours longer.

**Weather.** Each day has its own weather by season, and the twelve-hour forecast is what happens. It is in the Papers and in the pause menu (**Esc**). **K** changes the weather by hand for four minutes.

- **Hail** dents the car, up to half its body in one storm, but never wrecks it. Shelter under a bridge, in a tunnel or under a filling station roof; filling stations show on the small map.
- **Flooded dips:** stay under 40 km/h, or the engine drowns for four seconds.
- **First rain after a dry day** is greasy for two hours on the clock.
- **Mist** lies in low ground at dawn: nobody sees further than 120 m.
- **Black ice** forms on bridges on cold winter mornings.
- **Storms** keep the KSS helicopter on the ground, and three in ten take the block's power with them.

## Traffic

About 3 500 vehicles drive around you (650 on the low setting). Change that from 500 to 5 000 in the pause menu under World. The game keeps your choice, like the ones for street unrest, camera effects and sun shadows. Traffic keeps left.

How busy the roads are follows the game's hour on your computer's date: the two weekday rush hours, quiet Sundays, minibus taxis from four in the morning, lorries on the freeways at night, the payday weekend at the end of the month, public holidays and school holidays. From 15 December to 6 January the city empties and the roads to the coast fill. These shares are game choices shaped on how Gauteng drives, not counts.

Every car but a taxi has a driver: careful, ordinary, chancer, dawdler, speedster or, at night especially, someone who has been drinking.
- Careful drivers indicate for about three seconds and move one lane at a time. A chancer often doesn't indicate and cuts across two lanes.
- Dawdlers sit in the fast lane at 40 to 60 in a 120, and everyone else passes them on either side.
- Drivers indicate for turns and move to the right lane first.
- Now and then a driver crashes on their own, more often at night, in the wet and in thick traffic. The car stands in its lane with its hazards on for one and a half to four minutes, with its driver beside it. Nobody is hurt.

Taxis keep their own rules.

### Minibus taxis

Taxis drive 10 to 30 % faster than the rest and follow closely. They brake late, squeeze into gaps, push through amber and fresh red lights, and stop anywhere for a passenger.

### Junctions and roadworks

Signals work, flash or go dark by area, and dead ones can have a marshal. Other junctions have stop signs, and traffic crosses in turn. At roadworks, cars slow to about 25 km/h and move over.

## Your cars

![Garage](Screenshots/Garage.png)

In the 3D garage showroom, hold **REV** (or **Space**) to hear your car's live engine note, torque rock, exhaust pops and turbo blow-off flutter, tap **HONK**, cycle four **LIGHTS** states (Lights On, High Beams, Hazards, Stealth), switch four **CAM** angles (Hero 3/4, Rear Exhaust, Wheel & Stance, Low Hero) and pick three lighting **MOOD** presets (Studio, Jozi Night, Wet Sheen). Fitting engine, turbo or exhaust upgrades automatically gives a rev blip, and crossing into a higher performance class highlights the badge.

There are eighteen cars to drive. You can buy fourteen; the other four are prizes.

| Vehicle | Price | Character |
| --- | ---: | --- |
| Vaya 16 | Starter | Minibus taxi with a quick launch |
| Bafana 1.6 | R3 000 | Plain family saloon, the commonest car in the traffic |
| Spaza GT | R4 500 | Agile hatchback |
| Veld 4×4 | R38 000 | Bakkie with strong acceleration and bed options |
| Kasi Turbo | R85 000 | Hot hatch: quick off the line, sharp steering |
| Kasi Box 325 | R95 000 | Box-shape spinner that likes to slide |
| Kairo R7 | R120 000 | Coupé with high straight-line speed |
| Tlokwe Slam | R165 000 | Slammed double-cab bakkie with a hard launch |
| **Bergwind R** | R175 000 | Sports hatch: low and wide, faster and grippier than the Kasi Turbo |
| Bhubesi SS | R220 000 | Muscle saloon: big top speed and launch, a loose rear |
| Indlovu V8 | R480 000 | Armoured SUV that shrugs off hits |
| Highveld RS | R650 000 | Rally hatch with high grip |
| Ingwe X1 | R1 200 000 | Supercar |
| Igoli Hyper | R1 650 000 | Electric hyper-GT: the fastest car in the game |

**Prizes, won and never sold:** Shisa Spinner, Inkosi Royale, Phezulu TA and Inyathi Armour. The garage shows how to win each one.

The names are invented. *Ibhubesi* is isiZulu for lion and *ingwe* for leopard. A berg wind is the hot, dry wind that blows down off the escarpment.

### Your car: class, tuning, damage

**Class.** Every car is measured and gets a class: D, C, B, A or S. The badge is on its card in the garage. Parts can move a car up a class.

**Tuning.** In the garage open **Tech & Tune**. On the street press **F3** and choose **Tune** near a workshop or your hideout. You see the figures before and after, and a drawing of the pull, before you pay. These are the base prices; a dearer car pays more.

| Part | Base price | What it does |
|---|---|---|
| Stage 1, 2, 3 | R6 000, R14 000, R30 000 | More engine. What you paid for the stage below comes off |
| Quick or big turbo | R5 000, R12 000 | A little at once, or a lot after a breath |
| Short or long gears | R3 200 | Quicker away, or more at the top |
| Sport or race brakes | R2 400, R5 200 | Stops about 7 % or 13 % shorter |
| Soft or hard springs | R1 800, R2 200 | Better over the verge, or more grip on tar |
| Stripped | R3 500 | Lighter, but every knock does a quarter more harm |
| Limited slip or locked diff | R3 800, R6 500 | More engine out of a bend |

Stage 3 opens after five jobs for a crew, or when you beat a captain. Off the line the tyres are the limit: Grip tyres help at once, more engine helps from about 80 km/h.

**Set-ups and looks.** Three of each per car. **Keep** stores the car as it stands, and the name puts it back. You can change set-up on the start panel of a race.

**Damage.** What breaks stays broken until you mend it.
- **Garage, My car:** tick the jobs and pay.
- **Six workshops:** full price, done properly.
- **Shaya Shaya Panel Beaters** (Jeppestown, Alexandra, Germiston, Vosloorus, Soshanguve): 55 % of the price, but one job in eight is only half done.
- **Roadside patch:** R120, once, then the car needs a workshop.
- **Wreck:** a tow truck takes the car in. It asks from R350.

Discounts together never take more than 60 % off.

**Knowing a car.** You earn 10 points a kilometre, 60 a race and 120 more for a win, 80 a star on a strip, 40 a takedown and 30 a delivery.

| Level | What you get, in that car only |
|---|---|
| 4 | Parts cost 10 % less |
| 8 | Boost lasts 5 % longer |
| 12 | Knocks do 15 % less harm |
| 16 | 2 % more grip |
| 20 | Race purses pay 10 % more |

Give the car a name on its page: garage **My car**, or **F10**, My car.

**Plates.** Choose the province and up to eight letters or figures under **My car** or in **F3**, Look. The plate stays on your machine; other players do not see it.

**Test drive.** On the dealer's card choose **Drive it for a minute first**. Damage to the car costs you nothing. Trouble with KSS is your own. **Esc** opens the menu if you want to go back sooner.

### Buying parts

You buy a part once for each car, and can then switch freely between the parts it owns. The garage shows each price. Nothing is charged until you agree at Start. Parts cost more on dearer cars, from ×1 on the Vaya to about ×6.5 on the Ingwe.

### Performance and protection

| Part | Effect |
| --- | --- |
| Torque engine | Better launch |
| High-rev engine | Better on straights |
| Grip tyres | More control, less speed |
| Burst boost | Stronger but shorter |
| Plated / Armoured | Takes 30 % / 50 % off every hit, but costs speed and acceleration |
| Laminated / Bulletproof glass | Protects against smash-and-grabs |
| Run-flat tyres | Drive on for 8 seconds after a spike strip, with less grip |
| Solid rubber tyres | Can't be spiked, with less grip |

Ghost Plates unlocks the tyre casings. The Ledger unlocks armour and bulletproof glass.

### Looks

Choose from eight paints, seven neon colours, graphics, rims and rear equipment. **Appearance** adds paint finish, glass tint, stance, front end, roof, body kit, exhaust and calipers. None of the **Appearance** parts changes how a car drives. A locked part shows which crew and rank opens it.

| Part | Choices |
| --- | --- |
| Wheels | Forged, Turbine, Crosslace, Five star, Mesh, Blade, Steelie, Turbofan |
| Spoiler | Lip, GT wing, Ducktail, Swan neck. Bakkies: Tonneau, Sports bar, Canopy, Load hoops. Minibus: Lip, Roof wing, Rear ladder, Air-con pod |
| Front end | Splitter, Nudge bar, Aero bumper. Some cars have others, such as a Bull bar or Winch bumper |
| Roof | Roof rack, Light bar, Roof box |
| Body kit | Side skirts, Wide arches, Aero kit. Bakkies and the SUV: Rock sliders, Wide arches, Side steps |
| Exhaust | Twin tips, Big bore, Quad tips, Centre exit |

The item in the spoiler slot adds a little grip and takes off a little top speed; the bigger ones do more of both.

### Cars on show

The garage also shows vehicles you can't drive: **KSS units**, **Private security** and **Ministerial** cars.

## Your own business

**F4** opens your business from anywhere. The six fronts are real places: choose one, follow the route, stop at the door and press **4** to look at it or buy it.

- **The till.** Stand still at your own front for 3 seconds and it is emptied, with no fee. R50 000 or more goes into a bag on the seat: get 1.5 km away with nobody behind you and it is in the vault. If they catch you, 40% of the bag is gone. A runner can collect for you for a tenth.
- **Supply runs.** Fetch the load, bring it back, and the takings double for a while. Some loads break when you crash, some interest KSS, and some interest your rivals.
- **Raids.** A text says who is at the door and how long you have. Go there and wreck two of the three cars or hold the door for 45 seconds. If it is KSS, hoot or bump them to draw them away, then lose them. Or leave it to the guards at the odds shown.
- **The bigger, the thinner.** Up to R4 000 a minute every front pays in full. Above that each rand more counts for less, so a full empire makes about R49 000 a minute by itself and R81 000 when you drive for it.
- **The wash.** One machine for the tills and for hot money. The quick wash does ten minutes of work at once for six points more.
- **People.** They have names, a trait and wages, and now and then they ask for something. Answer texts with **1** and **2**.

### Street trade

Stop at the front of a network that knows you and press **4**. Each one buys and sells different goods. Prices change every day and by suburb, and fall 6% for each one you sell. Night markets and spazas buy some things too. **Papers, Business, Trade** has the prices.

### Networks

**U** opens the networks. Besides the old work you can tail a car (it waits until you are near, then stay 20 to 60 metres behind it), watch a front, collect a debt or do a favour.

| Network | At 20 standing | At 60 standing |
| --- | --- | --- |
| Ghost Plates | Cloned plates every 20 minutes | Every 10 minutes |
| The Ledger | An escort for 90 seconds, every 2 hours | Every hour |
| Copper Kings | 10% more for cable | 20% more, and street lights out for 2 minutes |
| The Long Line | No tolls | Also cigarettes at cost |
| Silk Purse | 8% more at fences, wash 1 point cheaper | 15% more, wash 2 points cheaper |

Two rivals are at it each week. Whoever you help first holds two suburbs more until Monday.

### Crew contracts

At the top rank with Ghost Plates or The Ledger, press **J** and open the crew's page. A contract is three jobs and one pay: R60 000 at first, up to R150 000 with five stars. There are 30 minutes of driving between the parts.

- What you do is remembered. If KSS or the guard sees you, expect company later. A car with more than 30% damage costs you a fifth of the pay.
- One part may go wrong, for a tenth of the pay. After a second, they find somebody else.
- Every second contract is a star, up to five. Each star adds 5% to that crew's job pay, never above 2.5 times.
- After the first contract you get R2 000 every 20 minutes of driving. Each star doubles it.
- Signing with one crew shuts the other's door for an hour. With three stars at one and none at the other, the other sends a squad once an evening.
- At five stars there is one last job for R250 000. It gives a paint nobody sells: **F3**, Paint finish.

## A place of your own

Stop at a **For sale** board in free roam and press **1**, or open **Papers > Business > Property**: a press on a place puts it on the sat-nav.

**Lock-ups** (R35 000 to R450 000). All 16 hideouts can be bought. Drive in and stand still to lay low. Ten slots of shelf, and four things to build in:

- **Roller door**: shut in three seconds, and a find is forgotten in one day, not two.
- **Paint booth**: any colour for nothing, and new plates once an hour of play that take a level off the docket.
- **Stash**: 40 slots and a safe for R500 000 of hot money.
- **Lookout**: warns you of a patrol or a tail, and gives four hours' notice of a raid, not two.

When KSS find a lock-up it is hot. The third time they come with a van and take half of what is there. Move it in time and they find a broom.

**Homes** (R18 000 to R180 million): Orlando East, Hillbrow, Kensington, Doringkloof, Rosebank, Bryanston, Sandown, Beaulieu.

- **Sleep** to any hour. Four hours or more mends 30 % of the damage once a day, and sobers you up.
- **Garage** for 2 to 12 cars. Your own cars stand outside, and you can take another one there.
- **Shelves and safe**: what lies there stays. Goods in the boot are gone when you leave free roam.
- **What to put on**: an overall, a church suit or a rank jacket, each with one small effect.
- **Inverter** (R45 000): your windows stay lit in load-shedding, and neighbours come to charge a phone.
- **Rates** once an hour of play. Miss three and the lights are cut; the house is never taken.
- **Rent**: let a home you do not live in. The tenant pays once an hour of play, from about R900 for the backyard room to R270 000 for the estate, and sometimes phones with a problem.

**Tab** has **Go home**.

### My taxis

**Papers > The road > Taxi > My taxis**, from **Route captain** (450 people carried) on.

- One **Vaya 16** for R95 000. As a **Line legend** (2 000 people) up to eight, with a licence for R45 000.
- A taxi can only work a line you have driven ten times yourself.
- Three people a day want to drive. Skill, honesty and temper are what they say of themselves: stay behind your taxi for a minute and you know.
- They hand in every ten minutes of play. Fuel and tyres take 12 %, and a service is R1 800 after 90 minutes of work.
- They phone: a breakdown (R1 200, or tow it yourself for R400), the pound (R2 500), money that is short, a fight about the line, or good news.
- Hoot at one of your own and the driver answers.
- While the game is closed they bring a quarter, for four hours at most.

## Trips, drink and Bra Zakes

Press **I** to use what you carry. The spaza, bottle store and tavern sell food and drink, cannabis clubs sell dagga, and the market sells mushrooms after dark.

| Take | What you see | What everybody else sees |
| --- | --- | --- |
| Mushrooms | Giant hadedas. Drive into a building and the road goes up it: W climbs, A and D steer. Five knocks and you wake up | A car against a wall, wheels spinning |
| Dagga, two in a row | Tokoloshes in the road. Drive through them for points | You, swerving at nothing |
| Drink, until properly drunk | Ghost taxis. Dodge them. The other taxis are real | You, all over the road |

Food brings you down from dagga and mushrooms, and bunny chow works best. Only time sobers you up from drink.

It is a crime. A patrol that sees you swerving comes after you, a trip up a wall ends with a charge, and a roadside breath test can cost R10 000.

**Bra Zakes** offers five jobs by phone, one after the other. He gives you what you need; the pay runs from R2 500 to R16 000. When all five are done he phones now and then to ask for one of them again, for half the money.

**Kasi taal.** The messages on the screen speak tsotsitaal. **Pause → Kasi taal** turns it down or off and explains the words.

## Sound, saves and settings

**Radio and engine audio.** There are seven radio stations. The first is an original Gqom score that follows your driving. The other six are instrumentals: *Jozi Gold Rush*, *N1 Night Run*, *Kassie Drift*, *Taxi Rank Turbo*, *M1 Midnight Pursuit* and *Soweto Sunrise Sprint*. [Track credits](public/assets/music/CREDITS.txt). Every drivable vehicle also has its own RPM-true synthesized engine voice (including electric inverter whine on the Igoli Hyper), turbo spool and blow-off flutter, exhaust backfires and stereo near-miss cues.

**Boot sound system.** Under **Pause → Services**, switch on the trunk sub-bass for *Soweto Sunday* (113 BPM Amapiano, synced to pedestrian dance motion) or *Jozi '98* (104 BPM Kwaito). Cruising slowly or parking with the boot pumping draws nearby walkers into a pavement groove, drops groove tips, boosts Kasi spinning hype and pulses subtle night bass rings under the car — though playing it late at night in quiet suburbs brings neighbour complaints and KSS attention.

**Photo mode (V).** Freezes the world with a free orbit camera, film looks, aspect frames, composition grids (**G**: Rule of thirds, Golden ratio, Center cross), four car-relative camera presets (**1–4**), and a live **Pose (P)** bar to steer the front wheels, toggle lights/brakes/hazards/stealth, fire exhaust flames, switch neon patterns or wash the car clean for the shot before restoring everything on exit.

**Saves and updates.** Your cars, money and story are stored on this computer, for each browser and each address. Re-running the 1-line installer (`install.ps1` / `install.sh`) updates the game while keeping your saves, downloaded map pack and portable `.node/` Node.js 24 LTS runtime safe. The game prefers port 42770 and moves up to 42780 if it is busy, which can make your progress look lost. Close other copies and start again.

**Pause menu.** Change the camera, weather, time, traffic, signals, street events and camera effects there. It also sets the language of street and police voices: clean, mild or strong (which includes swearing). Camera effects turn themselves down if the game runs slowly.

The dashcam's REC display is only for looks. It records nothing.

## How real is it?

The street layout, names, hills, building outlines and scale are real Gauteng: Johannesburg's centre sits near 1,740 m and Pretoria's near 1,320 m, and you climb and descend between them. Flyovers stand on piers over the streets they cross. The colour of the ground and of large roofs comes from a March 2026 satellite picture at 10 m a pixel, so veld, sports fields, mine dumps and red township soil are where they really are, and blurred when you stand on them.

Everything else you see is made up to fit. Trees are placed from mapped trees and from where the satellite picture is green; they are five painted kinds (plane, jacaranda in and out of flower, bluegum, thorn tree), not the real trees. Garden walls, driveways and the cars parked in them, the people on the pavements, shop fronts, awnings, balconies, roof tanks and every sign are generated. So are the stop signs (placed by rule at junctions without mapped signals, not from a survey of real signs), the potholes, roadworks, building sites, rubbish and security cameras: none of them marks a real one. A mapped building part that starts above the ground with nothing mapped under it is drawn down to the ground, and a block mapped across a street stands on columns. The signs are invented businesses. Walls, windows and roofs are generated too, not photographed.

It is not photoreal, and this build does not claim to be. Buildings are plain extruded outlines with painted detail, people are generated models with painted skin, hair and cloth that hold up a few metres away but move stiffly and get much simpler with distance, cars are generated models, trees are flat cards, and the lighting is what an integrated laptop GPU can draw at speed. It is a long way short of a big-studio open world. [Flyover](Screenshots/Flyover.png) · [Under the deck](Screenshots/UnderDeck.png) · [Soweto houses](Screenshots/Township.png) · [Hills](Screenshots/Hills.png) · [A building brought down](Screenshots/Collapse.png).

[MAP.md](MAP.md) has the sources and measured accuracy.
