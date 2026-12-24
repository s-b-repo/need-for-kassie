// The open mic: once in a long while Constable Mokoena, who is married, forgets that, and that his radio is
// on. All of Gauteng hears about ten minutes of what follows. Units park to listen, so there are fewer about;
// people on the pavement and whoever is on a job with you talk about it while it happens; and the next day
// nobody talks about anything else. Everyone in it is invented. Nobody is badly hurt, except his marriage.
//
//   const mic = createOpenMic({ storage, random, tell, noise })
//     tell({ who, text, file })   one line on the radio: true when it could be said now (soundstage.js broadcast)
//     noise(name, gain)           something breaking in the background
//   mic.frame(dt, { hours, free, clear })   free: nothing big going on, so it may begin. clear: the radio may talk
//        -> 'start' | 'end' | 'next-day' or null
//   mic.live, mic.after (the day everyone talks about it), mic.away (0..1, the share of patrols not on the road)
//   mic.remark('live' | 'job' | 'after')    something for a bystander, or for whoever is on the job, to say
//   mic.start()                             now (tests, tools)
export const KEY = 'need-for-kassie:open-mic:1'
export const FIRST = 480 // seconds of driving before it can happen at all
export const EVERY = 60 // then it is drawn for once in this many seconds,
export const ODDS = [1 / 22, 1 / 140] // with this chance: until it has been heard once, and after that
export const REST = 3 * 864e5 // and not within three days of the last time
export const DAWN = 6 // the next day begins

// [seconds from the start, who, what they say, something breaking]
export const CAST = { mok: 'Constable Mokoena', con: 'KSS control', pil: 'Sergeant Pillay', ven: 'Captain Venter', dub: 'Constable Dube', nom: 'Mrs Mokoena', zan: 'Zandile the paramedic' }
export const SCRIPT = [
  [0, 'mok', 'Yoh, Dube. Did you SEE that new paramedic? Zandile. What a hot hun.'],
  [7, 'dub', 'Mokoena…'],
  [10, 'mok', 'I am telling you. I would fake a heart attack. I would fake two.'],
  [17, 'dub', 'Mokoena. Your radio.'],
  [21, 'mok', 'What about my radio? She said I have strong arms. I told her I am single.'],
  [28, 'pil', 'Constable, you are on the open channel.'],
  [33, 'mok', 'No, I am not. The light is only red when… oh.'],
  [39, 'dub', 'HAIBO!'],
  [44, 'con', 'Control to Constable Mokoena. You are married.'],
  [50, 'mok', 'I forgot! For one second! I FORGOT!'],
  [56, 'con', 'Thirteen years, Mokoena. With two children and a joint account.'],
  [64, 'pil', 'Mokoena, whose wife does the catering for the station?'],
  [70, 'mok', '…Mine.'],
  [73, 'pil', 'And what is on in the kitchen, all day, while she cooks?'],
  [79, 'mok', '…The scanner.'],
  [84, 'dub', 'Haibo, haibo, haibo.'],
  [92, 'con', 'All units. Prepare for a suspected murder.'],
  [98, 'mok', 'Where? I am close! I can go!'],
  [103, 'con', 'Your location, Constable. It has not happened yet. Two ladies, on the way.'],
  [111, 'mok', 'Two? Why two?'],
  [115, 'con', 'The ambulance also has a radio.'],
  [120, 'dub', 'HAIBO!'],
  [127, 'ven', 'This is Captain Venter. Who is blocking my channel?'],
  [133, 'pil', 'Mokoena is about to be murdered, Captain.'],
  [138, 'ven', 'By whom?'],
  [141, 'pil', 'Everybody, Captain.'],
  [146, 'ven', 'I see. Leave the channel open.'],
  [154, 'mok', 'Control, I need backup.'],
  [158, 'con', 'Backup is parked across the road from you, Constable. They brought chairs.'],
  [166, 'dub', 'I have chips. Does anybody want chips?'],
  [174, 'mok', 'I see a white hatchback. Oh no. That is her mother’s car. She only takes it when she is serious.'],
  [184, 'nom', 'SIPHO!', ['crash-light', 0.35]],
  [188, 'mok', 'My love! You look… you are holding a pot.'],
  [194, 'nom', 'Single? SINGLE? Who ironed that shirt, Sipho? A GHOST?'],
  [202, 'mok', 'It was a work joke!'],
  [206, 'nom', 'Then laugh! LAUGH!', ['body-thud', 0.5]],
  [212, 'dub', 'She threw the pot. Control, the pot has been thrown.'],
  [219, 'con', 'Noted. Was there food in it?'],
  [223, 'dub', 'Tripe.'],
  [226, 'con', 'Send the evidence team.'],
  [233, 'zan', 'Excuse me. Are you the husband with the strong arms?'],
  [239, 'nom', 'And who is THIS?'],
  [242, 'zan', 'I am the hot hun, mama. I came to check if he was really single.'],
  [250, 'nom', 'My girl, he cries when he gets a splinter.'],
  [256, 'zan', 'He told me he was a captain!'],
  [260, 'ven', 'He told her WHAT?'],
  [265, 'mok', 'Ladies, please, let us all just…', ['glass', 0.45]],
  [270, 'pil', 'That was the windscreen.'],
  [275, 'nom', 'Hold his legs!'],
  [278, 'zan', 'I have his legs!', ['body-thud', 0.55]],
  [282, 'mok', 'Officer down! Officer DOWN! Not my moustache! NOT THE MOUSTACHE!', ['crash-light', 0.4]],
  [290, 'dub', 'HAAAAIBO!'],
  [294, 'nom', 'Thirteen YEARS I pack your lunch!', ['body-thud', 0.5]],
  [300, 'mok', 'I shared the lunch! I shared it with Pillay!'],
  [305, 'pil', 'Leave me out of this, Mokoena.'],
  [309, 'zan', 'He told me he makes his own lunch!', ['crash-light', 0.35]],
  [315, 'nom', 'He burns CEREAL!'],
  [320, 'con', 'All units, suspects are two ladies, extremely reasonable. Do not approach.'],
  [329, 'mok', 'Dube! Help me! You are RIGHT THERE!'],
  [334, 'dub', 'I am off duty.'],
  [337, 'mok', 'Since when?'],
  [340, 'dub', 'Since the pot.'],
  [346, 'mok', 'I am locking myself in the van! I am in the van!', ['crash-light', 0.3]],
  [353, 'nom', 'Sipho. Who has the spare key?'],
  [358, 'mok', '…You have the spare key.'],
  [362, 'dub', 'Haibo.'],
  [368, 'zan', 'Sisi, let me hold your earrings.'],
  [373, 'nom', 'Thank you, my dear. What is your surname? You are a very polite girl.'],
  [382, 'con', 'Control to all units. They are becoming friends. I repeat, they are becoming FRIENDS.'],
  [391, 'pil', 'It is over for him.'],
  [396, 'ven', 'Mokoena, this is your captain. Come out with your hands up, and apologise.'],
  [404, 'mok', 'To who, Captain?'],
  [407, 'ven', 'Start from the left.'],
  [413, 'mok', 'Nomsa, I am sorry. Zandile, I am sorry. Captain, I am sorry I said I was you.'],
  [424, 'nom', 'And the pot?'],
  [427, 'mok', 'Sorry, pot.'],
  [433, 'zan', 'I must check his pulse. Yes. Still a liar.'],
  [441, 'con', 'Control, for the record: is this a murder or not?'],
  [447, 'pil', 'The victim is alive, Control. Everything else about him is finished.'],
  [455, 'con', 'So, attempted.'],
  [458, 'pil', 'Very well attempted.'],
  [465, 'nom', 'Control, this is Mrs Mokoena. Is this thing still on?'],
  [471, 'con', 'Yes, Mrs Mokoena. Everybody can hear you.'],
  [476, 'nom', 'Good. Gauteng! The man is on the couch until Easter!'],
  [484, 'dub', 'The people are clapping, Control. There is a man selling mielies.'],
  [492, 'ven', 'Mokoena, you are suspended.'],
  [496, 'mok', 'For how long, Captain?'],
  [499, 'ven', 'Ask your wife.'],
  [504, 'nom', 'I will think about it.'],
  [511, 'zan', 'Sisi Nomsa, are you hungry? There is a place that does wings.'],
  [518, 'nom', 'Sipho is paying. Sipho, give us the card.'],
  [525, 'mok', '…The joint account?'],
  [529, 'nom', 'It is not so joint any more.'],
  [536, 'dub', 'They took the van, Control. They took the police van to go for wings.'],
  [545, 'con', 'Did they put on the siren?'],
  [549, 'dub', 'They put on the siren.'],
  [555, 'con', 'Good for them.'],
  [562, 'mok', 'Control… can somebody fetch me? I have one shoe.'],
  [570, 'con', 'Negative, Constable. All units are busy laughing.'],
  [577, 'ven', 'Everybody back to work. And Mokoena?'],
  [582, 'mok', 'Yes, Captain?'],
  [585, 'ven', 'Let. Go. Of. The button.'],
  [591, 'dub', 'Haibo.'],
]
export const LONG = SCRIPT.at(-1)[0] + 9

// What people say about it, as it happens, on a job with you, and the day after.
export const REMARKS = {
  live: ['Shh! She found the car!', 'Turn it UP!', 'Is this the radio or my neighbours?', 'He said SINGLE. On the police radio!', 'Who is Zandile? I need a photo', 'Not the pot! Oh, she threw the pot', 'My wife is listening too. I’m going straight home', 'Quiet! The captain is talking', 'I’ve got R50 on Mrs Mokoena', 'This is better than the soapies', 'I called in sick for this', 'Hayi, Mokoena, just RUN', 'My taxi stopped so we could all hear', 'Haibo! Did you hear “haibo”?', 'Somebody record it! RECORD IT!', 'That’s my cousin’s captain!', 'I feel sorry for the tripe', 'No police anywhere. They’re all listening', 'Thirteen years! And two children!', 'She sounds like my mother. I’m scared'],
  job: ['Eh, are you hearing this? Turn it up. No, first drive. Then turn it up', 'Forget the police, they are all parked at Mokoena’s funeral', 'This is the best night to do a job. Nobody is on the road', 'I had a plan to brief you on. But she just threw a pot', 'I know that woman. She catered my cousin’s wedding. He is finished', 'If I ever say “single” on a radio, drive me into the river', 'Slow down a bit, I can’t hear the fight', 'Two ladies, one Mokoena. I don’t like his chances', 'You see? This is why I never talk on a radio', 'After this job I am phoning my wife. Just to say hello', 'They are becoming friends! That is the worst thing that can happen to a man', 'Concentrate on the road. I’ll tell you what happens'],
  after: ['Did you hear Mokoena last night?', 'On the couch until EASTER!', 'My wife made me listen to it twice', 'They’re selling T-shirts. “Sorry, pot”', 'They say he’s got one shoe', 'Zandile and Nomsa went for wings again today', 'Half the station is suspended for laughing', 'That’s why there’s no police today, hey', 'My phone’s ringtone is “HAIBO”', 'The pot is on auction. R9 000 already', 'I ironed my own shirt this morning. Just in case', 'The pastor is doing a sermon on it', 'Everybody at work is saying “I’m off duty since the pot”', 'He told her he was a captain! A CAPTAIN!', 'He burns cereal. How do you burn cereal?', 'I heard he’s sleeping in the holding cells. For safety', 'She put on the siren! To get WINGS!', 'My husband has been very polite today', 'They played it at the taxi rank. We missed three taxis', 'There’s a remix already', 'Mrs Mokoena for president', 'Somebody asked me if I’m single. I said ASK MY WIFE', 'He was here buying flowers. Garage flowers', 'My gogo knows the whole thing by heart'],
}
// Not before it has happened: [seconds into it, what gives it away].
const SINCE = [[24, /SINGLE/], [42, /haibo/i], [62, /Thirteen/], [130, /captain/], [194, /found the car|neighbours|like my mother|Mrs Mokoena|two ladies/i], [214, /\bpot\b/], [228, /tripe/], [300, /RUN/], [388, /becoming friends/]]
export const early = (text, t) => SINCE.some(([from, say]) => t < from && say.test(text))
// Everything on the radio, for the voices (tools/street_voices.mjs): [who, text].
export const SPOKEN = SCRIPT.map(([, who, text]) => [who, text])

export function createOpenMic({ storage = null, random = Math.random, tell = () => true, noise = () => {}, file = () => '', now = () => Date.now() } = {}) {
  let s = {}
  try { s = JSON.parse(storage?.getItem(KEY) ?? 'null') ?? {} } catch {}
  let last = +s.last || 0, since = Number.isFinite(s.since) ? s.since : null // game hours since it ended, while it is still news
  let morning = !!s.morning, driven = 0, draw = EVERY, on = false, t = 0, line = 0, hour = null, saved = 0
  const told = []
  const save = () => { try { storage?.setItem(KEY, JSON.stringify({ last, since, morning })) } catch {} }
  function start() { on = true; t = 0; line = 0; last = now(); since = null; morning = false; save() }
  return {
    get live() { return on },
    get after() { return morning && since !== null },
    // Most of them are parked where they can hear it; the day after, half the shift is at home in disgrace.
    get away() { return on ? min(0.85, 0.2 + t / 120) : morning && since !== null ? 0.6 : 0 },
    get at() { return t },
    start,
    finish() { if (on) { line = SCRIPT.length; t = LONG } }, // straight to the end (tests, tools)
    remark(when) {
      const list = REMARKS[when].filter((r) => when === 'after' || !early(r, t)), fresh = list.filter((r) => !told.includes(r)), from = fresh.length ? fresh : list
      const r = from[Math.floor(random() * from.length) % from.length]
      told.push(r); if (told.length > 40) told.shift()
      return r
    },
    frame(dt, { hours = 12, free = true, clear = true } = {}) {
      let news = null
      const passed = hour === null ? 0 : (((hours - hour) % 24) + 24) % 24
      // The next day starts at dawn, and is over at the dawn after it.
      if (since !== null) {
        const before = hour ?? hours
        since += passed
        const dawn = passed > 0 && passed < 12 && (((DAWN - before) % 24) + 24) % 24 < passed
        if (dawn && !morning) { morning = true; news = 'next-day'; save() }
        else if (dawn || since > 60) { since = null; morning = false; save() }
        else if (since - saved > 1) { saved = since; save() }
      }
      hour = hours
      if (!on) {
        driven += dt
        if (free && driven > FIRST && (draw -= dt) <= 0) {
          draw = EVERY
          if (now() - last > REST && random() < ODDS[last ? 1 : 0]) { start(); return 'start' }
        }
        return news
      }
      // Time stands still for it while something else has the radio.
      if (!clear) return news
      t += dt
      const next = SCRIPT[line]
      if (!next) { if (t >= LONG) { on = false; since = 0; saved = 0; morning = false; save(); return 'end' } return news }
      if (t < next[0]) return news
      const [at, who, text, bang] = next
      if (!tell({ who: CAST[who], text, file: file(who, text) })) { t = at; return news }
      if (bang) noise(...bang)
      line++
      return news
    },
  }
}
const min = Math.min
