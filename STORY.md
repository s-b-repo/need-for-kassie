# Need for Kassie · Story

**Road to Riches** is the campaign in Story mode: three acts of eight chapters, 24 in all. Sbu Maseko, a 24-year-old mechanic from Soweto, starts with his last forty rand and a borrowed minibus taxi. He ends up owning a workshop, beating the Copper Kings twice, outrunning the army, and switching Soweto's lights back on.

The story lives in `public/saga.js`, and `public/story.js` plays it. Every person, gang, firm and police or army unit in it is invented. The places are real Gauteng streets and suburbs.

## Cast

| Character | Who they are | Arc |
| --- | --- | --- |
| Sbu Maseko | The player. Mechanic, Soweto | Goes from forty rand to Maseko Motor Works, loses it in a fire and builds it again. |
| Auntie Palesa | His aunt. Tyre shop, Orlando | The heart of the story. Wants bread, and wants him home. |
| Bra Zakes | Rank marshal, Newtown | Gives Sbu his first job, and later the ranks' protection. |
| Lerato | Parts dealer, Pretoria | His sponsor, and organiser of the benefit race. |
| Fuse | Copper Kings collector | First fight in Act I. Quits the Kings in Act III and turns witness. |
| Chrome | Boss of the Copper Kings | Villain of Act I. Out of jail in Act III, he strips Soweto's power cables. Final race. |
| Steel | Copper Kings enforcer (Act III) | Chrome's new muscle. Runs the copper yard in Alrode. |
| Zee Dube | Racer from Tembisa | Rival in Act II, then a friend. |
| Koos Venter | Jackal Recovery (repo firm) | Enemy in Act II. Ally or enemy in Act III, depending on the player's choice. |
| Captain Thandi Mokoena | KSS Kestrels (fictional police) | A lieutenant with a photo in Act I. Hunts Sbu in Act II. Ally or obstacle in Act III. |
| Colonel Dlamini | Task Force Ndlovu (fictional army unit) | Loses Sbu at eight stars, then calls him for help against the convoy. |
| Magistrate Mthembu | Regional court, Courtroom 4 | Hears Sbu's case if he is caught at the first race. Does not like taxis. |
| Prosecutor Mahlangu | For the State | Reads the charges; withdraws them if Sbu takes the deal. |
| Mr Seabi | Legal Aid | Sbu's lawyer. "My client means that he regrets the whole morning." |
| Mama Sugar | Lekker Lekker Sweets, Orlando West | Runs a sweet shop with a back room. Sweets on top. |
| Lucky | Mama Sugar's lookout | Watches the street from the corner, on his phone. |

## The acts

**Act I · Forty rand.** These are the first release's eight chapters, in the same order:

1. The fare
2. Fuse's cut
3. Bra Zakes's night shift
4. Lerato's sponsorship
5. Losing the tail
6. The KSS on the course
7. Refusing Chrome's bribe
8. The final in Soweto

The act ends one year later, with the Copper Kings gone quiet.

**Act II · Wanted.**

9. Zee Dube challenges Sbu.
10. Jackal Recovery tries to repossess a customer's bakkie.
11. Captain Mokoena's Kestrels.
12. Koos impounds Auntie Palesa's taxi, and Sbu takes it back.
13. Seven stars: the KSS closes the city.
14. Zee's rematch in Soweto.
15. Task Force Ndlovu at eight stars.
16. The Maseko Cup clears his name. At midnight Orlando's lights go out.

**Act III · Lights out.**

17. *Blackout* (Soweto, drive): deliver paraffin and candles to the gogos. Fuse flags Sbu down. Chrome is out of jail, and his crews are stealing the cables.
18. *The witness* (drive with two Copper Kings cars hunting): get Fuse and his photos to safety.
19. *Ashes* (police chase): the workshop burns, and an anonymous tip blames Sbu.
20. *Benefit night* (sprint, Pretoria): a race to pay for rebuilding. Chrome's man Steel races for the purse.
21. *Tow rope* (drive under heat, bakkie): get a stolen cable drum to a radio studio in Newtown.
22. *Copper yard* (showdown with Steel, Alrode): the trucks have gone, but the route is on Steel's desk.
23. *Last convoy* (drive under heat, storm): catch the copper convoy at Boksburg alongside the army.
24. *Lights on* (sprint, Soweto Rush): one last race against Chrome. As the cuffs click, Soweto's streetlights come back on.

## Choices

Each choice is asked once, after a chapter's closing scene, and is saved under `need-for-kassie:saga:1`.

- **Koos** (after chapter 12): *pull him out of the truck* or *leave him for the KSS*.
  - Pulled out: Koos phones Sbu during the closure. His yellow bakkies help with the cable drum (`tow`: heat 2, one hunter).
  - Left: Jackal Recovery works for Chrome (`tow-hard`: heat 3, two hunters, and Jackal following the car).
- **Trust** (after chapter 17): take Fuse *to Captain Mokoena* or *to Bra Zakes's people in Riverlea*. This changes:
  - where the witness run ends (Marshalltown or Riverlea);
  - the fire chase (4 or 6 stars);
  - the convoy (5 or 8 stars);
  - who arrests Chrome;
  - many lines along the way.

## Endings

There are four endings, one for each pair of choices. The title comes from the trust choice: **Clean hands** (KSS) or **Kasi legend** (street). The Koos choice changes a further paragraph. Every ending closes on Sbu's line: "That first forty rand? Best money I ever spent."

## The court branch and the blue side

These are not chapters: they never move the chapter count, and they play as 3D cut scenes (`public/cutscene.js`) on three sets built in Blender (a courtroom, a KSS interview room and a sweet shop) or round the player's car.

- **The raid.** The KSS raids the first race ('fare') with two units (`court.raid`). A narration line at the end of its intro warns of a new lieutenant asking about the morning races.
- **Caught.** A bust there goes to court instead of "Try again": the interview room with Lieutenant Mokoena, then Courtroom 4 (`courtCase`).
  - **Every unit of the raid on him** (max stars): Mokoena asks for ten minutes and, under the court, offers a deal. **Take the deal**: the charges are withdrawn and Sbu drives for the KSS (`blueside.js`). **Refuse**: R5,000 and six months suspended.
  - **Caught earlier:** a first offence, R3,000 and three months suspended. Auntie Palesa pays what he cannot ("A loaf at a time").
  - **Caught again:** R6,000, or on the blue side the lieutenant makes it go away, once.
  - The chapter is then retried as before.
- **The blue side.** KSS jobs in free roam (raid rides, runner stops, witness escorts, cable bakkies, dawn raids, the boss car). Six ranks from Informant to Task force liaison, with a cut scene at each promotion (`blue-rank-1..5`). Mokoena is a captain from Kestrel on, as in Act II. Failing three of the first five jobs ends the deal (`blue-ended`, R6,000).
  - **The same deal without the story.** In free roam a bust with a peak of five stars or more, or with the docket at Wanted or worse, ends before the magistrate, at most once in five busts and never before the first chapter is won. The four scenes are the story's, with lines for this bust (`bluework.js` `courtScenes`); where no scene can play, Mokoena sends a text. Saying no costs R5,000 and she asks again another time. Where the story has made her a captain she is one here too.
  - **Two lives.** Nobody stops Sbu from working for the crews as well. What Mokoena hears of it is `blueside.suspicion`, 0 to 100: at 60 the warning (`blue-warning`), at 100 a sting, and the deal is over. It can be bought back after a while on the job board, dearer every time.
  - **The work goes round.** One open job is always the one she needs now: the one he has done least, first on the board and paid 25 % more. A boss who was caught is with his lawyer for forty minutes of driving (each network has its own), and The Ledger takes twenty before it moves another bag.
  - **The jobs.** The ten jobs are driven in `kssjobs.js` (props in `kssprops.js`), with their numbers in `bluework.js`; the board, the court, the dash light and the captain are in `kss.js`.
- **The sweet shop.** Mama Sugar's front for the candy-shop network: the first run, getting paid, a box seized at a search, and the KSS raid on the shop (`sweets-*`).
- **Wiring:** story.js plays the court scenes after a bust; game.js raids the first race and reports the bust; world.js plays the sweet-shop scenes, and any scene a feature asks for (`host.playScene`); kss.js asks for the ranks, the warning and the court in free roam.

## What the story leaves behind

Every reward of a chapter, both answers of both choices and the way Sbu talked do something in free roam afterwards. What each one is, its number and its sentence are in `public/legacy.js` (pure, `tests/legacy.test.mjs`), and `legacylife.js` gives it to the city. The sentence stands under the reward on the mission card and the result card, and all of them together on the Story page of Papers ("What the story left you"). The first time one of them saves or pays something, it says so. All discounts together stop at 60 %.

## Inside the missions

What happens while a chapter is played lives in `public/missionbeats.js` (styles in `public/missionbeats.css`). It draws on the same cast and choices as `saga.js`.

- **Talk.** Every drive and sprint has its own lines: as it starts, on each leg, at half distance and near the end. The cast also answers what the player does: hard knocks, being seen or lost by the KSS, the Copper Kings closing in, passing and being passed, and the clock running down. `createDirector()` picks the lines. It waits for voiced lines and their subtitles, and says at most one answer every 7 seconds.
- **Replies.** Once in every intro the player picks what Sbu says (1 or 2). Each reply is `heart` or `fire`, gets its own answer, and is saved under `need-for-kassie:<profile>:saga-tone:1`. The way Sbu mostly talked adds a paragraph to the epilogue. A line can read it with `if: 'tone:heart'` or `if: 'tone:fire'`.
- **Stops.** At the stops of the rank run, Lights out and Repo men the car stands still while something is done there (passengers, paraffin, blankets, keys). Drives with the Copper Kings on the bumper have no such stops.
- **Side goals.** Every drive has one, shown on the mission card, such as keeping the damage under 25%. It pays once per chapter.
- **Checkpoints.** A drive lost after a stop can be carried on from that stop, with a fair share of the clock. A checkpoint lasts until the drive is won, another one is started or the page is closed.
- **Losing.** The result card quotes somebody on how it was lost: time, a bust, boxed in or a wreck.
- **Showdowns.** Each foe has moves and lines of his own, and gives less time as he weakens. Three quick answers in a row make the next strike count double. Knocked down once, Sbu can get up.
- **Free-roam jobs.** Work from the board has a contact on the phone (`contacts` and `jobBeats()`). Races and dashes do not.
- **Recordings.** These lines are text only. The voiced lines are the same as before.
- **Tests:** `tests/missionbeats.test.mjs`. The bot in `tests/saga-drive.mjs` stands still at the stops that ask for it.

## How it plays

- Before each chapter, an intro scene plays, opening with a title card on the first chapter of an act. A won chapter plays an outro scene, then any choice it asks, then the result card.
- To move on, press Space or Enter, or click. Esc skips the rest of a scene; a second Esc leaves Story mode.
- If the voice rating is `strong` (pause menu, or the `localStorage` key `kassie-voice-rating`), some lines show a ruder version.
- Saved progress is still the chapter count under `need-for-kassie:<profile>:career:2`, where the first profile is `p1`.
  - An old save carries on from where it stopped.
  - A save that reaches a chapter needing a choice it never made is asked that choice before the chapter starts.
- The scripted checks can read `window.kassieStory()`. It returns `{ progress, selected, total, id, act, flags, screen, line, lines }`, where `screen` is `menu`, `scene`, `choice`, `fight`, `result` or `hidden`.

## Editing the story

- **Chapters, scenes, choices and endings:** edit `public/saga.js`. Its header explains the fields.
- **The court branch and cut scenes:** `court`, `scenes`, `courtCase`, `dealOutcome`, `rankScene` and `sceneOf` at the end of `public/saga.js`. A scene names a cutscene.js set, and its lines may name one of that set's shots; the shot and mark ids are listed in the cutscene.js header.
- **Drives:** these are in the `missions` export of `public/saga.js`, and `world.js` merges them into its own `MISSIONS`.
  - Every start and stop must lie within 22 m of a drivable street.
  - Every leg must plan with `navigation.js` `planLeg`, which refuses legs whose area is too big (keep each leg under about 5 km).
  - `tests/saga.test.mjs` checks both of these against the map pack.
  - Give every drive a start heading as `start[2]`, in degrees (0 north, 90 east), facing the way the route leaves. `world.js` keeps it, squared up with the nearest street. Without one, a car can spawn facing away from the route.
  - `tests/saga-drive.mjs` is a bot that drives a mission in Node against the real map, traffic and police. Run `node tests/saga-drive.mjs <id>`, `node tests/saga-drive.mjs all 6` for six seeds, or add `--calm` for a drive with no police. The saga test makes it win every route in calm mode inside 70% of the limit. In a chase it is weaker than a person, so compare drives with each other, not with a person: on pack `b4379e618f04` it wins the Act II closure about 1 in 6 and Ndlovu never.
- **Act III tuning (2026-12-18):** after bot runs, these were eased.
  - Ashes now ends at Mandla's workshop in Meadowlands (lie low) instead of a far stop. It runs at 3 stars, or 4 on the street path, with limits of 600 / 660 s.
  - Last convoy runs at 3 stars, or 4 with one hunter on the street path.
  - Bot wins out of six seeds:
    - repo, blackout, witness (KSS) and tow: 6
    - tow-hard and convoy: 4
    - witness (street): 3
    - ashes: 3 (4 of 8), and ashes-hot 1.5 (2 of 8)
    - convoy-hot: 1, about as hard as Act II's closure.
- **Voice lines:** each chapter has three, `story-<id>-1..3`, in `AI Music/voice/build-npc-lines.py`.
  - Line 1 is the card quote, word for word, and the test checks this.
  - After editing, rebuild with `python3 -I build-npc-lines.py`, then `python3 -I ../install-game-audio.py`.
  - The chapter scenes themselves are text only.
  - Cut-scene lines (`scenes` in saga.js) have voice ids from `sceneOf()`: the scene's id and the line's place in it, such as `court-hearing-3`. Narration has none. Append new lines to a scene; never insert or reorder them, or the recorded clips no longer match.
- **Tests:** `tests/saga.test.mjs` covers the cast, the choices, variants, the endings, banned names, the voice lines and the drive legs. The Act I test is in `tests/career.test.mjs`.
- **Content rules:**
  - The police force is the fictional KSS.
  - No real police unit, company, brand, gang or person is named.
  - No slurs.
  - Fights and knock-downs stay non-graphic.
  - Protests have generic grievances only.
