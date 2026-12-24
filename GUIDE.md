# Need for Kassie · Player guide

New here? Start with the [README](README.md).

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
| **W**, **S**, **A**/**D** or arrows | Accelerate, brake, steer. Hold S after stopping to reverse |
| **Shift** | Boost. Release to refill |
| **Space** | Handbrake in free roam, boost in arcade sprints |
| **C** | Camera |
| **R** | Put the car back on the street |
| **L** | Slow motion. Drift, jump and drive on the edge to fill the meter |
| **1** | Tactical gadget |
| **2** | Taxi hoot. Hold it to keep hooting |

### Free roam

| Key | Action |
| --- | --- |
| **J** | Job board. Press it again during a job to abandon it |
| **Tab** | Map, search, fast travel and sat-nav |
| **N** | Minimap zoom |
| **F3** | Parts and paint |
| **I** | Pockets and boot |
| **0** | Whistle at the nearest person. Offline only: online this key is the dance-off |
| **4** | Walk in, buy or tip |
| **3** | Film a street scene |
| **G** | Give, pay for a wash or buy at a robot |
| **Z** / **X** | Pay the fine / offer a cooldrink |
| **Q** / **E** | Call the bent dispatcher / the docket clerk, once you have bought the number. The first press shows the price; press again within 4 seconds to pay |
| **Enter** | Fire, if you carry a gun |
| **F4** / **F6** / **F7** | Empire / guild / mods |
| **F8** | Free will: just because, dares, race the clock, who you are |
| **.** | Get out and do something for no reason, or join in with somebody |

### Online world

| Key | Action |
| --- | --- |
| **U** | Go online or offline |
| **5–8** | Car dances |
| **9** | Fair game: other players who also switch it on can shoot at your car, and you at theirs |
| **0** | Ask for a dance-off, or accept one |
| **Y** | Callout |

### World, picture and sound

| Key | Action |
| --- | --- |
| **T** / **K** | Three hours later / next weather |
| **B** | Traffic signals: mixed, all working, power cut, metro directing |
| **V** | Photo mode |
| **F9** | Record a clip |
| **F2** | Telemetry |
| **F** | Fullscreen |
| **M** | Sound |
| **P** | Music: the menu theme in the garage and story, the car radio on the road |
| **O** | Next radio station |
| **Esc** or **H** | Pause |

In the garage, **1–9** pick a car and the left and right arrows change it.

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
| Start / Back | Pause / jobs |

## Ways to play

### Free roam

Open the map with **Tab** and search for a town, suburb or landmark to travel there. You can also drive the whole way. Fast travel is locked during jobs.

Switch the map to **Sat-nav** and pick a place, and Mavis talks you there turn by turn. She also reads out the turns of jobs and races, and has opinions on your driving. To quieten her, set `localStorage` `kassie-satnav` to `quiet` (captions only) or `off`.

### Jobs

Press **J**, then a number:

- **1–8:** taxi fare, Hot parts, Cable crew, Cash van tail, Simmonds Dash and three izinkabi jobs. In those you stop a hit car before it reaches its target, drive two hired guns away, or carry a witness across town. Only the driving is shown.
- **R:** a street sprint through four gates about 400 m apart. Beat par for the whole purse. Up to a fifth over pays 60 %, and slower pays 30 %.
- **9** and **0:** the two crews, below.
- **M:** the black market.

Follow the gold line and the direction arrow. For the last stop of a fare, slow below 32 km/h within 22 m. If you miss a turn, the route stays on the map.

**Simmonds Dash** is a 680 m strip on the mapped M27 in central Johannesburg. The pink coupé runs a fixed 14.30 seconds and can't touch you.

### Crews

You can work for two invented crews: **Ghost Plates**, a car-theft syndicate, and **The Ledger**, izinkabi who need a driver. Each has six jobs and six ranks.

- Every job counts towards your next rank with that crew.
- A rank pays a one-time bonus, from R2 500 to R180 000.
- Ranks raise what the crew pays, up to ×2 for one and ×2.25 for the other.
- Ranks also open harder jobs and garage parts, and some give you a car.
- Stopping the hit car or carrying the witness costs you one job of standing with The Ledger.

### City races

Choose a course at the lower left of the garage and press Start. You can also press **J**, then **S**, in free roam. You race three rival crews through live traffic.

| Course | Where | Purse | Start fee if you don't win |
| --- | --- | ---: | ---: |
| Jozi Gold | Johannesburg CBD | R1 500 | R150 |
| Jacaranda Run | Pretoria | R2 500 | R250 |
| Soweto Rush | Soweto | R4 000 | R400 |

- **Police heat** starts the race with two stars and pays half as much again. If you are pulled over, you lose.
- **Rivals grow with your street name.** For a new driver they corner at about 72 % of the limit; for the best names, at all of it.

### Freeway races

Press **J**, then **N**. There are five races on the N1 (Western Bypass, Ben Schoeman, Midrand south, the Pretoria run and the 69 km Jozi–Pitori run) and three on the N14 (Brakfontein to Lanseria, Lanseria to Krugersdorp, and Pretoria to Krugersdorp).

You face five rivals through gates about 1.2 km apart, in ordinary traffic. The police treat it as speeding. The winner takes the purse, second gets half and third 30 %.

### Story

Play eight chapters as Sbu Maseko: sprints, night stops, a chase with an unmarked unit, and two showdowns with the Copper Kings. In a showdown, **J** strikes when there is an opening, **K** blocks and **L** feints. Each chapter's prize is paid once.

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
- **Steering and stability aids** for the keyboard are always on. Hold the throttle through a corner and they ease it off until the front tyres grip. Lifting off yourself still turns tighter. Drift mode and the handbrake switch the easing off.
- **Everybody has the same grip.** Race rivals, police and convoys brake for corners as you do.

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

Stop near a mapped fuel station for repairs, or wait for recovery after a wreck.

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

**A bust** ends your job and costs R400, plus R350 for each star the chase reached and R500 more on a hot job. It never takes more than you have. **A wreck** loses your takedown bounty.

### When you are pulled over

You have six seconds. **Z** pays the fine and **X** offers a cooldrink:

- Patrols usually take it, Kestrels about half the time, and Tactical and the Rhinos rarely.
- Task Force Ndlovu and road closures never do.
- If it is refused, the fine doubles. Now and then the officer is undercover, and the chase restarts two stars hotter.

### Your docket

KSS keeps a docket on your car that does not reset after a chase. It runs from *Clean* through *On file*, *Person of interest*, *Wanted* and *Most wanted* to *Public enemy*.

A higher docket means more plate checks, hotter chases, earlier roadblocks and dearer bribes. Lying low drains it to the bottom of its level. Only the bent clerk takes a level away.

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

### Shops and taverns

The 919 bottle stores, taverns, clubs, markets and spaza shops stand where OpenStreetMap has them. Their signs show only the kind of place, never a real name. OpenStreetMap is thin here, so most townships have fewer than they really do. People gather outside, more of them after dark.

Each shop has its own keeper, and it is always the same one: Mama Blessing from Lagos, Uncle Emeka from Enugu, Tannie Marlene from Brakpan, Oom Kobus, Craig from Parkhurst, Gogo Thandi and Uncle Yusuf. Stop outside and press **4**. Buy something to eat or drink and they add their special sauce, free, once every eight minutes: it fills some of the boost or the slow motion.

### Protests

Street protests with burning tyres can close a road. The crowd chants, shouts at cars that push in, and runs if you drive at it. Speech bubbles show what people say, with the English meaning under other languages.

People you hit fall and may bleed, and there is no reward for it.

## Traffic

About 2 500 vehicles drive around you. Change that from 500 to 4 000 in the pause menu. Traffic keeps left.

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

## Trips, drink and Bra Zakes

Press **I** to use what you carry. The spaza, bottle store and tavern sell food and drink, cannabis clubs sell dagga, and the market sells mushrooms after dark.

| Take | What you see | What everybody else sees |
| --- | --- | --- |
| Mushrooms | Giant hadedas. Drive into a building and the road goes up it: W climbs, A and D steer. Five knocks and you wake up | A car against a wall, wheels spinning |
| Dagga, two in a row | Tokoloshes in the road. Drive through them for points | You, swerving at nothing |
| Drink, until properly drunk | Ghost taxis. Dodge them. The other taxis are real | You, all over the road |

Food brings you down from dagga and mushrooms, and bunny chow works best. Only time sobers you up from drink.

It is a crime. A patrol that sees you swerving comes after you, a trip up a wall ends with a charge, and a roadside breath test can cost R10 000.

**Bra Zakes** offers five jobs by phone, one after the other. He gives you what you need; the pay runs from R2 500 to R16 000.

**Kasi taal.** The messages on the screen speak tsotsitaal. **Pause → Kasi taal** turns it down or off and explains the words.

## Sound, saves and settings

**Radio.** There are seven stations. The first is an original Gqom score that follows your driving. The other six are instrumentals: *Jozi Gold Rush*, *N1 Night Run*, *Kassie Drift*, *Taxi Rank Turbo*, *M1 Midnight Pursuit* and *Soweto Sunrise Sprint*. [Track credits](public/assets/music/CREDITS.txt).

**Saves.** Your cars, money and story are stored on this computer, for each browser and each address. The game prefers port 42770 and moves up to 42780 if it is busy, which can make your progress look lost. Close other copies and start again.

**Pause menu.** Change the camera, weather, time, traffic, signals, street events and camera effects there. It also sets the language of street and police voices: clean, mild or strong (which includes swearing). Camera effects turn themselves down if the game runs slowly.

The dashcam's REC display is only for looks. It records nothing.

## How real is it?

The street layout, names, hills, building outlines and scale are real Gauteng: Johannesburg's centre sits near 1,740 m and Pretoria's near 1,320 m, and you climb and descend between them. Flyovers stand on piers over the streets they cross. The colour of the ground and of large roofs comes from a March 2026 satellite picture at 10 m a pixel, so veld, sports fields, mine dumps and red township soil are where they really are, and blurred when you stand on them.

Everything else you see is made up to fit. Trees are placed from mapped trees and from where the satellite picture is green; they are five painted kinds (plane, jacaranda in and out of flower, bluegum, thorn tree), not the real trees. Garden walls, driveways and the cars parked in them, the people on the pavements, shop fronts, awnings, balconies, roof tanks and every sign are generated. So are the stop signs (placed by rule at junctions without mapped signals, not from a survey of real signs), the potholes, roadworks, building sites, rubbish and security cameras: none of them marks a real one. A mapped building part that starts above the ground with nothing mapped under it is drawn down to the ground, and a block mapped across a street stands on columns. The signs are invented businesses. Walls, windows and roofs are generated too, not photographed.

It is not photoreal, and this build does not claim to be. Buildings are plain extruded outlines with painted detail, people are generated models with painted skin, hair and cloth that hold up a few metres away but move stiffly and get much simpler with distance, cars are generated models, trees are flat cards, and the lighting is what an integrated laptop GPU can draw at speed. It is a long way short of a big-studio open world. [Flyover](Screenshots/Flyover.png) · [Under the deck](Screenshots/UnderDeck.png) · [Soweto houses](Screenshots/Township.png) · [Hills](Screenshots/Hills.png) · [A building brought down](Screenshots/Collapse.png).

[MAP.md](MAP.md) has the sources and measured accuracy.
