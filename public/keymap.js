// Every key of the open world, once. The page Keys in the Papers, the paragraph in the pause menu, the first card on the
// screen and the lessons (lessons.js) all read this table, so none of them can say something the others do not.
//
//   KEYS             [{ id, cap, codes, does, group, short }]   cap: what stands on the key; codes: KeyboardEvent.code, for
//                    the test that looks for keys nobody wrote down; short: the words for the paragraph (none: not in it)
//   key(id)          one of them     capOf(id)   what stands on it
//   keyLine()        the paragraph     keyGroups()   [{ name, keys }] for the page     FIRST   the first card
const drive = 'Driving', street = 'On the street', law = 'The law', look = 'Look and listen', menus = 'Menus', board = 'On the job board (J)', online = 'Online'
export const KEYS = [
  { id: 'drive', cap: 'W A S D', codes: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], group: drive, does: 'Drive, brake and steer. The arrow keys do the same', short: 'WASD / Arrows drive' },
  { id: 'handbrake', cap: 'Space', codes: ['Space'], group: drive, does: 'Handbrake: tap it into a corner to slide. At a red robot, hold it with W to race whoever is beside you', short: 'Space handbrake' },
  { id: 'boost', cap: 'Shift', codes: ['ShiftLeft', 'ShiftRight'], group: drive, does: 'Boost, while there is some in the tank', short: 'Shift boost' },
  { id: 'recover', cap: 'R', codes: ['KeyR'], group: drive, does: 'Back on the road, wherever you ended up', short: 'R recover' },
  { id: 'slowmo', cap: 'L', codes: ['KeyL'], group: drive, does: 'Slow motion. Risky driving fills it', short: 'L slow-mo' },
  { id: 'gadget', cap: '1', codes: ['Digit1'], group: drive, does: 'The gadget on the car: jammer, EMP, smoke, flipper or surge (fit one with F3)', short: '1 tactical gadget (Jammer/EMP/Smoke/Flipper/Surge)' },
  { id: 'shunt', cap: '/', codes: ['Slash'], group: drive, does: 'Kinetic Shunt / Body-check (or Right-click): sideways ram, PIT counter-parry and roadblock breach', short: '/ shunt' },
  { id: 'brights', cap: ']', codes: ['BracketRight'], group: drive, does: 'Flash brights (hold for high-beams): clears slow traffic left, dazzles night KSS, challenges Outrun runners', short: '] brights' },
  { id: 'hazards', cap: ';', codes: ['Semicolon'], group: drive, does: 'Hazards: tap for 2-blink SA Sharp! thanks or taunt; double-tap for continuous hazards', short: '; hazards' },
  { id: 'purge', cap: ',', codes: ['Comma'], group: drive, does: 'Flame purge / anti-lag pop; mid-combo overclocks your Hustle multiplier (+35% to +125%)', short: ', flame purge' },
  { id: 'signals', cap: '- =', codes: ['Minus', 'Equal'], group: drive, does: 'Left and right turn indicators (auto-cancel after the turn)' },
  { id: 'gear', cap: 'E', codes: ['KeyE'], group: drive, does: 'The next gear, in a drag race' },
  { id: 'hoot', cap: '2', codes: ['Digit2'], group: street, does: 'Hoot; hold it to keep hooting. Moves traffic, chases off skelms, fills a taxi, dares a street racer', short: '2 taxi hoot (hold to keep hooting)' },
  { id: 'toywheel', cap: '`', codes: ['Backquote'], group: street, does: 'Quick-action Toy Wheel: lights, hazards, flame purge, neon, photo and solo car dance', short: '` toy wheel' },
  { id: 'whistle', cap: '0', codes: ['Digit0'], group: street, does: 'Whistle', short: '0 whistle' },
  { id: 'film', cap: '3', codes: ['Digit3'], group: street, does: 'Film what is going on beside you', short: '3 film' },
  { id: 'enter', cap: '4', codes: ['Digit4'], group: street, does: 'Walk in, buy, or tip the dancers, where you have stopped', short: '4 walk in' },
  { id: 'give', cap: 'G', codes: ['KeyG'], group: street, does: 'Give to whoever is at the window at a red robot', short: 'G give' },
  { id: 'act', cap: '.', codes: ['Period'], group: street, does: 'Get out and do something for no reason, beside a pavement', short: '. just because' },
  { id: 'answer', cap: '1 2 3', codes: ['Digit1', 'Digit2', 'Digit3'], group: street, does: 'Answer when somebody asks you something', short: '1–3 answer a question' },
  { id: 'phone', cap: 'Y', codes: ['KeyY'], group: street, does: 'Your phone. Online without a text: Quick-Chat & short callouts', short: 'Y phone, or Quick-Chat online' },
  { id: 'boot', cap: 'I', codes: ['KeyI'], group: street, does: 'Pockets and boot: use, wear, eat or hide what is in them', short: 'I boot/carry' },
  { id: 'shoot', cap: 'Enter', codes: ['Enter'], group: street, does: 'Shoot, once you have something to do it with. So does the left mouse button', short: 'Enter shoot, if you must' },
  { id: 'fine', cap: 'Z', codes: ['KeyZ'], group: law, does: 'Pay the fine at the window, or the traffic fines you owe', short: 'Z fine' },
  { id: 'cooldrink', cap: 'X', codes: ['KeyX'], group: law, does: 'Offer the officer a cooldrink', short: 'X cooldrink' },
  { id: 'dispatcher', cap: 'Q', codes: ['KeyQ'], group: law, does: 'Phone the bent dispatcher, once you have the number', short: 'Q/E contacts (E: next gear in a drag race)' },
  { id: 'clerk', cap: 'E', codes: ['KeyE'], group: law, does: 'Phone the records clerk, once you have the number' },
  { id: 'dashlight', cap: '[', codes: ['BracketLeft'], group: law, does: 'The KSS light on your dash, once you have one', short: '[ KSS dash light, once you have one' },
  { id: 'camera', cap: 'C', codes: ['KeyC'], group: look, does: 'The next camera', short: 'C camera' },
  { id: 'zoom', cap: 'N', codes: ['KeyN'], group: look, does: 'Zoom the small map', short: 'N map zoom' },
  { id: 'photo', cap: 'V', codes: ['KeyV'], group: look, does: 'Photo mode', short: 'V photo' },
  { id: 'clip', cap: 'F9', codes: ['F9'], group: look, does: 'Record a clip, and stop', short: 'F9 record' },
  { id: 'radio', cap: 'O', codes: ['KeyO'], group: look, does: 'The next song', short: 'O radio' },
  { id: 'music', cap: 'P', codes: ['KeyP'], group: look, does: 'Radio on or off', short: 'P radio off' },
  { id: 'sound', cap: 'M', codes: ['KeyM'], group: look, does: 'All sound on or off', short: 'M mute' },
  { id: 'full', cap: 'F', codes: ['KeyF'], group: look, does: 'Full screen', short: 'F full screen' },
  { id: 'robots', cap: 'B', codes: ['KeyB'], group: look, does: 'How the robots work: normal, all night, dead', short: 'B robots' },
  { id: 'weather', cap: 'K', codes: ['KeyK'], group: look, does: 'The next weather', short: 'K weather' },
  { id: 'time', cap: 'T', codes: ['KeyT'], group: look, does: 'Three hours later', short: 'T three hours on' },
  { id: 'telemetry', cap: 'F2', codes: ['F2'], group: look, does: 'Figures for people who like figures', short: 'F2 telemetry' },
  { id: 'jobs', cap: 'J', codes: ['KeyJ'], group: menus, does: 'The job board: work, races, crews, and your goals', short: 'J jobs (there H goals, V race of the day, C cups, B race records)' },
  { id: 'map', cap: 'Tab', codes: ['Tab'], group: menus, does: 'The map of Gauteng, and fast travel', short: 'Tab map' },
  { id: 'garage', cap: 'F3', codes: ['F3'], group: menus, does: 'Lights, colours and gadgets, without leaving the road', short: 'F3 live car & lights editor' },
  { id: 'empire', cap: 'F4', codes: ['F4'], group: menus, does: 'The Crime empire: fronts of your own', short: 'F4 empire' },
  { id: 'guild', cap: 'F6', codes: ['F6'], group: menus, does: 'Guild and crew', short: 'F6 guild' },
  { id: 'mod', cap: 'F7', codes: ['F7'], group: menus, does: 'Moderation and I2P', short: 'F7 mod/I2P' },
  { id: 'will', cap: 'F8', codes: ['F8'], group: menus, does: 'Free will: dares, bets and who you are', short: 'F8 free will' },
  { id: 'papers', cap: 'F10', codes: ['F10'], group: menus, does: 'Papers: money, records, the law, messages and this page', short: 'F10 papers' },
  { id: 'menu', cap: 'Esc', codes: ['Escape', 'KeyH'], group: menus, does: 'The menu, and out of any other. H opens it as well', short: 'Esc or H menu' },
  { id: 'goals', cap: 'H', codes: [], group: board, does: 'Goals: today’s tasks, the honours and the logbook' },
  { id: 'events', cap: '1–8 R', codes: [], group: board, does: 'Start the job or the race with that number' },
  { id: 'ladder', cap: 'L G', codes: [], group: board, does: 'The Street Ladder, and drag nights' },
  { id: 'cups', cap: 'V C B', codes: [], group: board, does: 'The race of the day, the cups, and your race records' },
  { id: 'courses', cap: 'S N D', codes: [], group: board, does: 'Races in town, on the freeways, and the drift and flat-out strips' },
  { id: 'crews', cap: '9 0 U', codes: [], group: board, does: 'Ghost Plates, The Ledger, and the crime networks' },
  { id: 'trade', cap: 'T M K', codes: [], group: board, does: 'Loads, the black market, and the KSS side of things' },
  { id: 'online', cap: 'U', codes: ['KeyU'], group: online, does: 'Online Hub (roster, races, modes, room code) or go online/offline', short: 'U online hub' },
  { id: 'dances', cap: '5 – 8', codes: ['Digit5', 'Digit6', 'Digit7', 'Digit8'], group: street, does: 'Your car dances: hop, sway, light show, beat rev (solo under 15 km/h or online)', short: '5–8 car dances' },
  { id: 'fair', cap: '9', codes: ['Digit9'], group: online, does: 'Shooting between players, for you: on or off', short: '9 fair game online' },
  { id: 'danceoff', cap: '0', codes: ['Digit0'], group: online, does: 'A dance-off with whoever is nearest' },
]
const byId = new Map(KEYS.map((k) => [k.id, k]))
export const key = (id) => byId.get(id) ?? null
export const capOf = (id) => byId.get(id)?.cap ?? ''
export const keyLine = () => 'Keys: ' + KEYS.filter((k) => k.short).map((k) => k.short).join(' · ') + '.'
export const keyGroups = () => [...new Set(KEYS.map((k) => k.group))].map((name) => ({ name, keys: KEYS.filter((k) => k.group === name) }))
export const FIRST = [['drive', 'Drive and brake'], ['handbrake', 'Handbrake'], ['boost', 'Boost'], ['recover', 'Back on the road'], ['jobs', 'Jobs'], ['map', 'Map'], ['menu', 'Menu, all keys']].map(([id, what]) => [capOf(id), what])
