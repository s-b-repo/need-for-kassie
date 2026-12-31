// The characters of a Gauteng pavement, one at a time and on the move: somebody photographing strangers, a dancer with
// no music, a gangster in slippers, a skelm trying car doors (it is his car), a man arguing with a robot, a silver
// statue that comes alive; and ordinary people between them, late for work, greeting everybody or watching parked cars.
//
// Each is a walker with a script (walkers.send), so they step out of the way, run from trouble and can be knocked down
// like anyone else; whoever takes fright gives up the act and becomes a passer-by. What somebody is up to has nothing to
// do with what they look like: figure and clothes are drawn at random. The people they bother are always grown-ups.
// From what is written about the streets here: car guards with a stretch they call the office, silver men who stand
// as statues, half-hearted pen sellers, strangers with an opinion on your hair, an iron taken for a walk; and the
// neighbourhood-watch list (peering into cars, over walls, up and down), most of which turns out to be nothing.
//
//   const odd = createOddballs({ scene, city, ground, walkers, random, layer, low })
//   odd.frame(dt, { car, hour, wet, parked, quiet })   before walkers.update. parked: { n, x, z }. quiet: nobody new
//   odd.after(camera, w, h)   once the walkers have moved: bubbles, and the iron on its lead
//   odd.hoot(car)             the player hooted: those near answer, or run
//   odd.spawn(id, x, z), odd.live, odd.clear(), odd.dispose()
import * as THREE from './three.module.min.js'
import { along } from './roam.js'
import { ACT } from './streetmoments.js'
import { FIGURES } from './walkers.js'

const { sin, cos, hypot, atan2, abs, min, max, floor, PI } = Math
export const MOST = 6, MOST_LOW = 3 // at once
export const GAP = [4, 11] // seconds between new ones
export const LIFE = 110 // seconds of the act before they walk on
export const HEAR = 40 // metres at which a bubble is shown
const FAR = 230
export const ANYONE = ['man', 'strong', 'locs', 'heavy', 'hoodie', 'scrawny', 'youth', 'baddie', 'curvy', 'thick', 'lady', 'braids', 'woman', 'hoodgirl', 'elder', 'gogo']
const CHILD = FIGURES.indexOf('child')

// Five standout pavement oddballs with genuine stop / hoot / brights / E micro-interactions.
export const ODDBALL_VERBS = {
  psst: {
    id: 'psst',
    title: 'Mystery Boot Bargain',
    trigger: 'use',
    cost: 30,
    reach: 16,
    bargains: [
      { kind: 'avos', label: 'Homegrown avos (4 for R30)', boost: 0.25, line: '“Fresh from Tzaneen, boss! Put them on the dash.”' },
      { kind: 'vetkoek', label: 'Gogo’s warm vetkoek', boost: 0.2, sober: 0.3, line: '“Still hot! Tell nobody where you got these.”' },
      { kind: 'tip', label: 'Shady KSS road tip', intel: true, line: '“Keep it quiet — KSS is sitting round the next corner.”' },
    ],
  },
  'silver-statue': {
    id: 'silver-statue',
    title: 'Silver Statue Coin Drop',
    trigger: 'use',
    cost: 10,
    hustle: 180,
    reach: 16,
    line: 'CLINK! The statue whirs to life with a crisp robotic salute!',
  },
  paparazzo: {
    id: 'paparazzo',
    title: 'Paparazzo Street Pose',
    trigger: 'pose', // hoot / brights / revpop / use
    fame: 25,
    followers: 120,
    reach: 20,
    line: '“YES! That angle is front-page Jozi! Tagging you right now!”',
  },
  'taxi-hand': {
    id: 'taxi-hand',
    title: '400m Informal Kerb Lift',
    trigger: 'use',
    pay: 80,
    liftDist: 400,
    reach: 16,
    line: '“Sharp, driver! Just 400 metres down this road — here is R80!”',
  },
  'door-tester': {
    id: 'door-tester',
    title: 'Scare Off Door-Tester',
    trigger: 'scare', // hoot / brights
    pay: 100,
    reach: 26,
    line: 'Car owner from the stoep: “Dankie, my bra! You saved my stereo — take R100!”',
  },
}
export const INTERACTIVE_ODDBALLS = Object.keys(ODDBALL_VERBS)

// A script yields what to do next:
//   { walk: metres, v?, pace?, run?, act?, back? }   along the pavement, turning round at its end; v: metres from its edge
//   { stay: seconds, act?, face?, until?, bend?, tilt? }   face: 'car' | 'road' | 'wall' | 'on' | { x, z }
//   { follow: person, gap, stay: seconds, pace?, act?, reach? }   behind somebody; reach: done once beside them
// kind: funny, odd, shady or normal. hours: [from, to]. bolt: runs when hooted at. limp: how they walk.
export const TYPES = {
  // ---- phones out ----
  paparazzo: {
    kind: 'funny', hoot: ['Hoot again, I was not recording!', 'Yes! Give me angry! Beautiful!'],
    *act(o) {
      for (;;) {
        const q = o.mate(28)
        if (!q) { yield { walk: 9 }; if (o.near(16)) { o.say(o.pick(['Nice car! Is it yours, or are you the driver?', 'Hold it there! No, the car. You can move'])); yield { stay: 3.5, act: 'film', face: 'car' } } continue }
        yield { follow: q, gap: 1.7, stay: 9, reach: true, pace: 1.5 }
        if (!o.beside(q, 3.2)) continue
        o.say(o.pick(['Smile! You are going on my story', 'Don’t move. The light is hitting your forehead', 'One for the family album. Whose family? We’ll see', 'Act natural! No, more natural']))
        o.stop(q, 4.5, o.pick(['shock', 'fold', 'talk', 'dance']))
        yield { stay: 2.4, act: 'film', face: q }
        o.say(o.pick(['Hayibo! Who ARE you?', 'Delete it! My wife thinks I’m in Durban', 'Wait, take it from my good side', 'That will be fifty rand']), '', '', q)
        yield { stay: 2.2, act: 'film', face: q }
        o.say(o.pick(['Eish, my thumb was over the lens', 'It’s art, my friend!', 'Storage full? AGAIN?']))
        yield { walk: 14, run: o.chance(0.5), act: 'none' }
      }
    },
  },
  selfie: {
    kind: 'funny', hoot: ['You ruined take forty-one!', 'Hoot in the background, nice, very Joburg'],
    *act(o) {
      for (let k = 38; ; k++) {
        o.say(o.pick(['Take ' + k + '. This is the one', 'No filter. Only four filters', 'Must look like I’m not looking', 'Sucking it in… sucking it in… okay breathe']))
        yield { stay: 4, act: 'film', face: o.pick(['road', 'wall', 'on']) }
        if (o.near(15)) { o.say('Wait there! I’m going to say this is my car'); yield { stay: 5, act: 'film', face: 'car' } }
        yield { stay: 2.5, act: 'phone', face: 'road' }
        yield { walk: 5 }
      }
    },
  },
  'weather-girl': {
    kind: 'funny', hoot: ['And there we have a live hooter, back to the studio!'],
    *act(o) {
      const news = ['Breaking news: this pavement is still broken', 'I’m live at the pothole. It has asked for privacy', 'Sources say the robot will be fixed “now now”', 'Eyewitnesses saw nothing, and they saw it clearly', 'Back to you in the studio. There is no studio']
      for (let i = 0; ; i++) { o.say(news[i % news.length]); yield { stay: 5, act: 'film', face: i % 2 ? 'road' : 'on' }; yield { walk: 4 } }
    },
  },
  // ---- dancing and showing off ----
  'silent-disco': {
    kind: 'funny', hoot: ['That’s the beat! Do it again!', 'Finally, a DJ!'],
    *act(o) {
      for (;;) {
        yield { walk: 7 + 6 * o.rnd() }
        o.say(o.pick(['Wait, wait… here comes the drop!', 'There is no music. I AM the music', 'My doctor said ten thousand steps. He didn’t say which steps', 'Yebo! Feel that log drum!']))
        yield { stay: 5 + 4 * o.rnd(), act: 'dance', face: o.near(25) ? 'car' : 'road' }
        const q = o.mate(5)
        if (q && o.chance(0.6)) { o.stop(q, 4, 'dance'); o.say(o.pick(['Okay, only because it’s Friday', 'Not in my work shoes!']), '', '', q); yield { stay: 4, act: 'dance', face: q } }
      }
    },
  },
  'strut': {
    kind: 'funny', limp: 0.32, hoot: ['Hey! You are messing up my entrance', 'I heard you. I’m walking slowly on purpose'],
    *act(o) {
      for (;;) {
        yield { walk: 9, pace: 0.62 }
        if (o.near(22)) { o.say(o.pick(['Wat kyk jy?', 'You know who I am? …No, really, I lost my ID']), '', 'angry'); yield { stay: 3.5, act: 'fold', face: 'car' }; o.say('Nice rims though'); yield { stay: 2.2, act: 'none', face: 'car' } } else {
          o.say(o.pick(['They call me Number One. It’s a bus route', 'I run this street. Until six, then my mom calls', 'Everybody respects me here. Hello Mrs Dlamini!', 'These are not slippers. They are street shoes for inside']))
          yield { stay: 3.5, act: 'fold', face: 'road' }
        }
      }
    },
  },
  'gang-boss': {
    kind: 'funny', limp: 0.25, hours: [16, 28], hoot: ['Who sent you? …Is it about the library book?'],
    *act(o) {
      yield { walk: 6, pace: 0.6 }
      for (;;) {
        for (const line of ['Is the package ready?', 'I said NO onions. Do you want a war?', 'Bring it to the corner. Come alone. Bring serviettes', 'If he talks… say thank you from me', 'Listen carefully: two kotas, extra atchar']) { o.say(line); yield { stay: 4, act: 'phone', face: o.pick(['wall', 'road']) }; yield { walk: 3, pace: 0.6, act: 'phone' } }
      }
    },
  },
  // ---- just strange ----
  backwards: {
    kind: 'odd', hoot: ['I can’t see you, but I felt that'],
    *act(o) { for (;;) { o.say(o.pick(['I forgot something. I’m rewinding', 'This way nobody can follow me', 'Beep. Beep. Beep. Vehicle reversing', 'Going to work backwards. Then I’m leaving already'])); yield { walk: 14, pace: 0.7, back: true }; yield { stay: 1.6, act: 'shock', face: 'on' } } },
  },
  frozen: {
    kind: 'odd', hoot: ['Buffering…'],
    *act(o) {
      for (;;) {
        yield { walk: 5 + 5 * o.rnd() }
        yield { stay: 5, act: 'point', face: 'on', until: () => o.near(6) }
        o.say(o.pick(['Sorry. Load-shedding', 'Where was I? WHO was I?', 'Update installed', 'My battery does that'])); yield { stay: 1.5, act: 'shock', face: 'on' }
      }
    },
  },
  'silver-statue': {
    kind: 'odd', hours: [8, 18], figure: ['man', 'strong', 'scrawny'], wear: { top: 0xb9bdc4, legs: 0xa9adb4 }, silver: true, hoot: ['Statues have feelings, my bra'],
    *act(o) {
      for (;;) {
        yield { stay: 14, act: 'point', face: 'road', until: () => o.near(12) || o.mate(2.6) }
        const q = o.mate(4)
        if (q) { o.say('BOO!', '', 'angry'); o.stop(q, 3.2, 'shock'); yield { stay: 1.6, act: 'dance', face: q }; o.say(o.pick(['Yoh! My heart! I was paying him respect', 'Statue, I will phone your mother']), '', '', q); yield { stay: 2, act: 'none', face: q } } else { o.say(o.pick(['Clink a coin and I do the robot', 'I’ve been standing here since 2019'])); yield { stay: 5, act: 'dance', face: 'car' } }
      }
    },
  },
  shadow: {
    kind: 'odd', hoot: ['Shh! You’ll scare them'],
    *act(o) {
      for (;;) {
        const q = o.mate(26)
        if (!q) { yield { walk: 8 }; continue }
        yield { follow: q, gap: 1.6, stay: 9, copy: true }
        if (!o.beside(q, 4)) continue
        o.stop(q, 3.4, 'fold'); o.say(o.pick(['Are you walking like me?', 'Can I help you?']), '', '', q)
        o.say(o.pick(['Me? I’m looking at that cloud', 'No. Are YOU walking like ME?', 'We’re just going to the same everywhere'])); yield { stay: 3.4, act: 'fold', face: 'wall' }
        yield { walk: 9 }
      }
    },
  },
  'robot-argument': {
    kind: 'odd', hoot: ['Tell HIM to hoot, he started it!'],
    *act(o) {
      const row = ['You said green. We BOTH heard you', 'Don’t blink at me when I’m talking!', 'You were off all of Tuesday and nobody shouted at you', 'Fine. FINE. You win again, pole', 'I’m sorry. You light up my life', 'And you, dustbin, stay out of this']
      for (let i = 0; ; i++) { o.say(row[i % row.length], '', i % 6 < 3 ? 'angry' : ''); yield { stay: 4.2, act: i % 6 < 3 ? 'point' : 'talk', face: o.spot }; if (i % 6 === 3) { yield { walk: 5 }; o.dir *= -1; yield { walk: 5 } } }
    },
  },
  'iron-walker': {
    kind: 'odd', prop: 'iron', hoot: ['Don’t hoot, he’s a rescue!'],
    *act(o) {
      for (;;) {
        yield { walk: 8, pace: 0.7 }
        o.say(o.pick(['Come, Steamy. Good boy', 'He doesn’t bite. He burns', 'Sit. …He’s very well trained', 'He’s off today. Load-shedding']))
        const q = o.mate(4); if (q) o.stop(q, 3.5, o.pick(['shock', 'film']))
        yield { stay: 3.4, act: 'talk', face: q ?? 'road' }
      }
    },
  },
  critic: {
    kind: 'odd', hoot: ['And that hooter? Two out of ten'],
    *act(o) {
      for (;;) {
        const q = o.mate(24)
        if (!q) { yield { walk: 8 }; if (o.near(16)) { o.say(o.pick(['You parked like you were reading', 'That colour? On purpose?'])); yield { stay: 3, act: 'fold', face: 'car' } } continue }
        yield { follow: q, gap: 1.5, stay: 8, reach: true, pace: 1.35 }
        if (!o.beside(q, 3)) continue
        o.say(o.pick(['You know this drizzle is not helping your hair', 'Those shoes and that shirt have never met', 'You walk like you owe somebody money', 'Seven out of ten. The bag lost you points'])); o.stop(q, 5, 'fold')
        yield { stay: 2.6, act: 'point', face: q }
        o.say(o.pick(['Did I ASK?', 'You’re wearing two different socks, sir', 'Thank you, Gogo sent you, neh?']), '', '', q)
        yield { stay: 2.2, act: 'fold', face: q }
        yield { walk: 12 }
      }
    },
  },
  // ---- suspicious, mostly for no reason ----
  'door-tester': {
    kind: 'shady', bolt: true, hoot: ['Haibo! I was only LOOKING!', 'It’s my cousin’s car! Which cousin? Bye!'],
    *act(o) {
      for (;;) {
        const c = o.parked(26)
        if (c) yield { walk: c.ds, pace: 0.8 }; else yield { walk: 7, pace: 0.75 }
        yield { stay: 1.6, act: 'none', face: 'on' }; yield { stay: 1.2, face: 'road' }
        o.say(o.pick(['Which one was it now…', 'Nobody is looking. Everybody is looking', 'Click, my darling. Please click']))
        yield { stay: 3, act: 'point', bend: 0.35, face: c ?? 'wall' }
        if (o.near(16)) { o.say('Just checking the tyres! Lovely tyres!'); yield { stay: 3, act: 'fold', face: 'car' }; yield { walk: 16, pace: 1.4 } } else { o.say(o.pick(['Found it! It’s mine. The keys are inside', 'Not my car. Not my car either', 'Wait. I came by taxi'])); yield { stay: 3, act: 'shock', face: c ?? 'wall' } }
      }
    },
  },
  'wall-peeper': {
    kind: 'shady', bolt: true, hoot: ['I’m from the… the wall department!'],
    *act(o) {
      for (;;) {
        yield { walk: 8, v: 1.1, pace: 0.6 }
        yield { stay: 1.2, act: 'none', face: 'road' }
        yield { stay: 3.4, act: 'shock', tilt: -0.12, face: 'wall' }
        o.say(o.pick(['Kitty? Kitty kitty? Biscuit!', 'They DID paint the kitchen', 'Is that my lawnmower?', 'Quiet… very quiet. Too quiet… oh, they’re waving']))
        yield { stay: 3, act: 'talk', face: 'wall' }
        yield { stay: 1.2, bend: 0.5, face: 'on' }
      }
    },
  },
  'remote-man': {
    kind: 'shady', bolt: true, hoot: ['It’s a garage remote! For my garage! I have a garage!'],
    *act(o) {
      for (;;) {
        yield { stay: 4, act: 'fold', face: 'road' }
        o.say(o.pick(['Click. Nothing. Click. Nothing', 'Somewhere, a gate is opening', 'Why does the TV not go off?'])); yield { stay: 3, act: 'point', face: o.near(24) ? 'car' : 'road' }
        if (o.near(12)) { o.say(o.pick(['You locked it? Check again. No reason', 'Pull the handle, my friend. Always pull the handle'])); yield { stay: 3.5, act: 'fold', face: 'car' } }
        yield { walk: 6, pace: 0.8 }; o.dir *= -1
      }
    },
  },
  pacer: {
    kind: 'shady', hoot: ['One minute! She said ONE minute!'],
    *act(o) {
      for (;;) {
        yield { walk: 6, pace: 1.15 }; o.dir *= -1
        if (o.chance(0.6)) { o.say(o.pick(['She said “five minutes”. That was at lunch', 'Is this the right corner? They’re all corners', 'Look relaxed. Nobody relaxed looks relaxed', 'Don’t look at the car. I looked at the car'])); yield { stay: 2.6, act: o.pick(['phone', 'fold', 'shock']), face: o.near(24) ? 'car' : 'road' } }
      }
    },
  },
  psst: {
    kind: 'shady', bolt: true, hoot: ['I don’t know you! You don’t know me!'],
    *act(o) {
      for (;;) {
        yield { stay: 4, act: 'fold', face: 'road', until: () => o.near(18) }
        if (o.near(18)) { o.say('Psst! Hey! You want… the good stuff?'); yield { stay: 3.2, act: 'talk', face: 'car' }; o.say(o.pick(['Homegrown avos. Four for thirty', 'Gogo’s vetkoek. Still warm. Tell nobody', 'Pens. I’ve got pens. Blue AND black'])); yield { stay: 4, act: 'talk', bend: 0.15, face: 'car' } } else { o.say(o.pick(['Pens… pens… nobody? Fine', 'Psst! Not you, sir'])); yield { stay: 3, act: 'none', face: 'on' } }
        yield { walk: 6, pace: 0.8 }
      }
    },
  },
  // ---- ordinary people ----
  greeter: {
    kind: 'normal', hoot: ['Heita! Heita! Yes, you too!'],
    *act(o) {
      for (;;) {
        const q = o.mate(5)
        if (q) { o.say(o.pick(['Sawubona, my friend!', 'Dumela! How is your mother?', 'Morning! Or evening! Welcome!']), ''); o.stop(q, 2.6, 'talk'); yield { stay: 1.4, act: 'talk', face: q }; o.say(o.pick(['Sharp sharp!', 'Yebo! …Who was that?', 'Hello! Still paying, but alive']), '', '', q); yield { stay: 1.6, act: 'none', face: q } } else if (o.near(12)) { o.say('Drive nicely, hey!'); yield { stay: 2.4, act: 'talk', face: 'car' } }
        yield { walk: 9 }
      }
    },
  },
  late: {
    kind: 'normal', hours: [5, 19], hoot: ['Can you give me a lift? No? Okay!'],
    *act(o) {
      yield { walk: 30, run: true }
      for (;;) { o.say(o.pick(['I’m around the corner! …Which corner? A corner', 'I’m in the lift already, you’re breaking up', 'Traffic! Terrible traffic! On foot, yes'])); yield { stay: 3.2, act: 'phone', face: 'on', bend: 0.15 }; yield { walk: 28, run: true, act: 'none' } }
    },
  },
  'car-guard': {
    kind: 'normal', hours: [7, 23], wear: { top: 0xf06a12, legs: 0x23262e }, hoot: ['Sharp, boss! I see you!'],
    *act(o) {
      for (;;) {
        yield { stay: 6, act: 'fold', face: 'road', until: () => o.near(20) }
        if (o.near(20)) { o.say(o.pick(['Come, come, come… STOP. Perfect', 'Left! Your other left!', 'Welcome to my office, boss'])); yield { stay: 4, act: 'point', face: 'car' }; o.say(o.pick(['I’m watching it like it’s mine', 'Even an ant won’t touch it'])); yield { stay: 4, act: 'talk', face: 'car' } } else { if (o.chance(0.5)) o.say(o.pick(['This pole to that pole. My office', 'Yes, that one is safe. That one also'])); yield { walk: 5, pace: 0.7 }; o.dir *= -1 }
      }
    },
  },
  'taxi-hand': {
    kind: 'normal', hours: [4, 21], hoot: ['You’re not a taxi! …Are you a taxi?'],
    *act(o) {
      for (;;) { yield { stay: 5, act: 'point', face: 'road' }; o.say(o.pick(['One finger up. Town. TOWN!', 'Full? There’s space on the wheel arch!', 'I’ll do the change. I’m good at maths. I’m not good at maths'])); yield { stay: 3, act: 'fold', face: 'road' }; if (o.chance(0.3)) yield { walk: 5 } }
    },
  },
  'loud-call': {
    kind: 'normal', hoot: ['WHAT? No, Ma, it’s a car! A CAR!'],
    *act(o) {
      const call = ['HELLO? CAN YOU HEAR ME? I CAN HEAR ME', 'No Ma, I’m whispering!', 'He said WHAT? Start again, from the wedding', 'You’re on speaker. The whole street says hi', 'Okay bye. Bye. Bye-bye. Bye. …And another thing']
      for (let i = 0; ; i++) { o.say(call[i % call.length], '', i % 3 ? '' : 'angry'); yield { walk: 8, act: 'phone', pace: 0.8 }; yield { stay: 2.6, act: 'phone', face: 'road' } }
    },
  },
  shoelace: {
    kind: 'normal', hoot: ['I’m tying! I’m tying!'],
    *act(o) { for (;;) { yield { walk: 13 }; yield { stay: 3.2, bend: 0.85, face: 'on' }; o.say(o.pick(['Double knot. Like a boss', 'Eish. These don’t even have laces'])); yield { stay: 1.2, act: 'none', face: 'on' } } },
  },
}

// A steam iron on a lead: +z is ahead of it.
function ironMesh() {
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9ced4, roughness: 0.25, metalness: 0.8 }), blue = new THREE.MeshStandardMaterial({ color: 0x2f6fb5, roughness: 0.5 })
  const sole = new THREE.Shape([[-0.06, -0.13], [0.06, -0.13], [0.06, 0.02], [0, 0.15], [-0.06, 0.02]].map(([x, y]) => new THREE.Vector2(x, y)))
  const flat = (d, k, y) => new THREE.ExtrudeGeometry(sole, { depth: d, bevelEnabled: false }).scale(k, k, 1).rotateX(PI / 2).translate(0, y, 0)
  const g = new THREE.Group(), add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m) }
  // Extruded along z, laid flat with its nose towards +z.
  add(flat(0.02, 1, 0.03), steel); add(flat(0.05, 0.85, 0.08), blue)
  add(new THREE.TorusGeometry(0.06, 0.013, 8, 18, PI).rotateY(PI / 2).translate(0, 0.08, -0.03), blue)
  return g
}

export function createOddballs({ scene = null, city, ground = () => 0, walkers, random = Math.random, layer = null, low = false }) {
  const live = [], bubbles = [], bag = [], events = [], at = new THREE.Vector3()
  let wait = 5, car = { x: 0, z: 0, vx: 0, vz: 0, h: 0 }, parked = null, hour = 12
  const pick = (a) => a[floor(random() * a.length) % a.length]
  const fits = (e) => e && !e.dead && e.kind >= 3 && e.kind <= 7 && !e.lift && !(e.flags & (4 | 8 | 16 | 64)) && e.len > 40
  const open = (def) => !def.hours || (hour >= def.hours[0] && hour < def.hours[1]) || hour + 24 < def.hours[1]
  const slow = () => hypot(car.vx ?? 0, car.vz ?? 0) < 8
  // Somebody ordinary who can be bothered: a grown-up on their feet with nothing else going on.
  const free = (q) => q.state === 'up' && !q.gone && !q.pin && !q.path && !q.drunk && !(q.fear > 0) && !(q.dodge > 0) && q.kind !== CHILD
  const heading = (p, t) => atan2(t.x - p.x, p.z - t.z)

  function place(e, s, side, v) {
    const a = along(e, s, {}), k = e.width / 2 + 1.45 + v
    return { x: a.x - cos(a.h) * side * k, z: a.z - sin(a.h) * side * k, h: a.h }
  }
  const clear = (e, p) => { if (city.inBuilding(p.x, p.z)) return false; const r = city.nearestRoad(p.x, p.z, 12, (q) => q !== e && !q.dead); return !r || r.d > r.e.width / 2 + 0.3 }

  function say(p, text, meaning = '', mood = '') {
    if (hypot(p.x - car.x, p.z - car.z) > HEAR) return
    const old = bubbles.findIndex((b) => b.p === p)
    if (old >= 0) bubbles.splice(old, 1)[0].el?.remove()
    let el = null
    if (layer) {
      el = document.createElement('div'); el.className = 'yell' + (mood === 'angry' ? ' angry' : '')
      const b = document.createElement('b'); b.textContent = text; el.append(b)
      if (meaning) { const s = document.createElement('small'); s.textContent = meaning; el.append(s) }
      el.hidden = true
      layer.append(el)
    }
    bubbles.push({ p, el, text, left: 1.6 + text.length * 0.05 })
  }

  function setOut(id, x, z) {
    const def = TYPES[id], hit = def && city.nearestRoad(x, z, 60, fits)
    if (!hit || !fits(hit.e)) return null
    const e = hit.e, s = max(8, min(e.len - 8, hit.s)), first = random() < 0.5 ? 1 : -1
    let side = 0, start = null
    for (const k of [first, -first]) { const p = place(e, s, k, 0.4); if (clear(e, p) && city.cell(floor(p.x / 25), floor(p.z / 25))?.walls.length) { side = k; start = p; break } }
    if (!side) return null
    const p = walkers.send(e, [start], { figure: pick(def.figure ?? ANYONE), ...def.wear })
    if (!p) return null
    if (def.silver) p.skin = [0.62, 0.64, 0.68, p.skin[3]]
    const o = { id, def, p, e, side, s, v: 0.4, dir: random() < 0.5 ? 1 : -1, age: 0, t: 0, step: null, pause: 0, prop: null, spot: place(e, min(e.len - 4, s + 1.4), side, 0.1) }
    p.odd = id; p.limp = def.limp ?? 0
    p.h = start.h + (o.dir < 0 ? PI : 0)
    Object.assign(o, {
      // Never the same line twice running.
      rnd: random, pick: (a) => { let x = pick(a); if (x === o.told && a.length > 1) x = a[(a.indexOf(x) + 1) % a.length]; return (o.told = x) }, chance: (k) => random() < k,
      say: (text, meaning, mood, who = p) => say(who, text, meaning, mood),
      near: (r) => slow() && hypot(car.x - p.x, car.z - p.z) < r,
      beside: (q, r) => free(q) && hypot(q.x - p.x, q.z - p.z) < r,
      mate(r) {
        let best = null, bd = r
        for (const q of walkers.people) { if (q === p || q === o.last || !free(q) || q.e !== e || q.side !== side) continue; const d = hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q } }
        return best
      },
      // They stop and take it in, then go on their way (walkers.js drops the pose when the wait is over).
      stop(q, seconds, act) { if (!free(q)) return; q.wait = seconds; q.face = heading(q, p); q.act = ACT[act] ?? 0; o.last = q },
      // A parked car near this pavement: where it is, and how far along.
      parked(r) {
        let best = null, bd = r
        for (let i = 0; i < (parked?.n ?? 0); i++) {
          const c = { x: parked.x[i], z: parked.z[i] }, d = hypot(c.x - p.x, c.z - p.z)
          if (d >= bd || o.tried === c.x + c.z) continue
          const h = city.nearestRoad(c.x, c.z, 14, (q) => q === e)
          if (h?.e === e && h.s > 6 && h.s < e.len - 6) { bd = d; best = { ...c, s: h.s } }
        }
        if (best) { best.ds = abs(best.s - o.s); o.dir = best.s >= o.s ? 1 : -1; o.tried = best.x + best.z }
        return best
      },
    })
    if (def.prop === 'iron' && scene) { o.prop = ironMesh(); o.prop.position.set(p.x, ground(p.x, p.z), p.z + 1); scene.add(o.prop) }
    o.script = def.act(o)
    stand(o)
    live.push(o)
    return o
  }

  // ---- doing what the script says ----
  const no = () => false
  function stand(o) { o.p.path = [{ x: o.p.x, z: o.p.z, go: no }]; o.p.leg = 0 }
  function face(o, to) {
    const { p, e, side } = o, a = along(e, o.s, {}).h
    if (to === 'car') return heading(p, car)
    if (to === 'road') return a + (side * PI) / 2
    if (to === 'wall') return a - (side * PI) / 2
    if (to && typeof to === 'object') return heading(p, to)
    return a + (o.dir < 0 ? PI : 0)
  }
  function begin(o, step) {
    const { p, e } = o
    o.step = step; o.t = 0; o.look = 0
    p.back = !!step.back; p.bend = step.bend ?? 0; p.tilt = step.tilt ?? 0
    if (step.act !== undefined || !step.walk) p.act = ACT[step.act] ?? 0
    else if (p.act > 1) p.act = 0
    if (step.walk) {
      // In short legs, so that they follow a bend, and no further than there is pavement.
      const path = [{ x: p.x, z: p.z }]
      let left = step.walk, s = o.s, turned = false
      o.v = step.v ?? 0.25 + 0.4 * random()
      while (left > 0.1) {
        const d = min(3, left), to = s + o.dir * d, q = to > 5 && to < e.len - 5 ? place(e, to, o.side, o.v) : null
        if (!q || !clear(e, q)) { if (turned || path.length > 1) break; turned = true; o.dir *= -1; continue }
        path.push({ x: q.x, z: q.z, run: step.run, pace: step.pace, s: to })
        s = to; left -= d
      }
      if (path.length < 2) { stand(o); o.step = { stay: 1.5 }; return }
      p.path = path; p.leg = 1
    } else stand(o)
  }
  // True when the step is finished.
  function carryOn(o, dt) {
    const { p, step } = o
    o.t += dt
    if (step.walk) {
      const done = p.path[min(p.leg, p.path.length) - 1]
      if (done?.s !== undefined) o.s = done.s
      return p.leg >= p.path.length || o.t > 4 + step.walk * 2.5
    }
    if (step.follow) {
      const q = step.follow, d = hypot(q.x - p.x, q.z - p.z)
      if (!free(q) || q.e !== o.e || q.side !== o.side || d > 40 || o.t > step.stay || (step.reach && d < step.gap + 0.5)) { const h = city.nearestRoad(p.x, p.z, 20, (r) => r === o.e); if (h?.e === o.e) o.s = h.s; stand(o); return true }
      if ((o.look -= dt) <= 0) {
        o.look = 0.35
        const h = heading(p, q), to = { x: q.x - sin(h) * step.gap, z: q.z + cos(h) * step.gap }
        if (d > step.gap + 0.15 && clear(o.e, to)) { p.path = [{ x: p.x, z: p.z }, { ...to, pace: step.pace ?? 1.1 }]; p.leg = 1 } else { stand(o); p.face = h }
        if (step.copy) p.act = q.act
      }
      return false
    }
    p.face = face(o, step.face)
    return o.t >= step.stay || (o.t > 1 && !!step.until?.())
  }
  // The act is over: an ordinary passer-by from here on. The moment of fright puts them back on the pavement (walkers.js).
  function retire(o, fright = 0) {
    const { p } = o
    p.path = null; p.odd = null; p.back = false
    if (p.state === 'up') { p.limp = p.bend = p.tilt = 0; p.act = 0; p.face = null; if (!(p.fear > 0)) { p.fear = max(0.01, fright); p.delay = 0; p.think = 0; p.fx = car.x; p.fz = car.z } }
    drop(o)
  }
  function drop(o) {
    if (o.prop) { scene.remove(o.prop); o.prop.traverse((m) => { m.geometry?.dispose(); m.material?.dispose() }) }
    const i = live.indexOf(o); if (i >= 0) live.splice(i, 1)
  }

  return {
    live, bubbles,
    spawn(id, x = car.x, z = car.z) { return setOut(id, x, z) },
    frame(dt, ctx) {
      car = ctx.car; hour = ctx.hour ?? hour; parked = ctx.parked ?? parked
      if ((wait -= dt) <= 0) {
        wait = 1
        if (!ctx.quiet && (ctx.wet ?? 0) < 0.6 && live.length < (low ? MOST_LOW : MOST)) {
          // Everybody comes round once before anybody comes twice.
          if (!bag.length) { const all = Object.keys(TYPES); while (all.length) bag.push(all.splice(floor(random() * all.length) % all.length, 1)[0]) }
          const i = bag.findIndex((id) => open(TYPES[id]) && !live.some((o) => o.id === id))
          const a = (car.h ?? 0) + (random() - 0.5) * 1.8, d = 60 + random() * 90, x = car.x + sin(a) * d, z = car.z - cos(a) * d
          if (i < 0) bag.length = 0
          else if (!live.some((o) => hypot(o.p.x - x, o.p.z - z) < 22)) {
            const o = setOut(bag[i], x, z)
            // Not next to the car, where they would appear out of nothing.
            if (o) { bag.splice(i, 1); wait = GAP[0] + (GAP[1] - GAP[0]) * random() }
          }
        }
      }
      for (let i = live.length - 1; i >= 0; i--) {
        const o = live[i], { p } = o
        if (p.gone || !walkers.people.includes(p)) { drop(o); continue }
        if (p.state !== 'up' || p.fear > 0) { retire(o); continue }
        const d = hypot(p.x - car.x, p.z - car.z)
        o.age += dt
        if (o.e.dead || d > FAR || (o.age > LIFE && d > 45)) { retire(o); continue }
        if (o.pause > 0) {
          p.face = heading(p, car)
          if ((o.pause -= dt) <= 0) { p.path = o.kept.path; p.leg = o.kept.leg; p.act = o.kept.act; p.back = o.kept.back }
          continue
        }
        if (!o.step || carryOn(o, dt)) begin(o, o.script.next().value)
      }
      for (let i = bubbles.length - 1; i >= 0; i--) { const b = bubbles[i]; if ((b.left -= dt) <= 0 || b.p.gone || b.p.state !== 'up') { b.el?.remove(); bubbles.splice(i, 1) } }
    },
    after(camera, w, h) {
      for (const { p, prop } of live) {
        if (!prop) continue
        // Dragged on its lead: it follows where they went, not where they turn.
        const q = prop.position, dx = p.x - q.x, dz = p.z - q.z, d = hypot(dx, dz)
        if (d > 1.1) { q.x += dx * (1 - 1.1 / d); q.z += dz * (1 - 1.1 / d); prop.rotation.y = atan2(dx, dz) }
        q.y = ground(q.x, q.z) + 0.05
      }
      for (const { p, el } of bubbles) {
        if (!el) continue
        at.set(p.x, (p._y ?? 0) + 2.02 * p.size, p.z).project(camera)
        el.hidden = at.z > 1 || abs(at.x) > 1.05 || abs(at.y) > 1.05 || city.blocked(camera.position.x, camera.position.z, p.x, p.z, 2.2, false)
        if (!el.hidden) el.style.transform = 'translate(' + (((at.x + 1) / 2) * w).toFixed(1) + 'px, ' + (((1 - at.y) / 2) * h).toFixed(1) + 'px) translate(-50%, -100%)'
      }
    },
    // Returns how many heard it (numeric return preserved; micro-interaction events queued in consumeEvents()).
    hoot(from = car) {
      let n = 0
      for (const o of [...live]) {
        const { p, def } = o
        if (hypot(p.x - from.x, p.z - from.z) > 28 || o.pause > 0 || p.state !== 'up') continue
        n++
        say(p, pick(def.hoot), '', def.bolt ? 'angry' : '')
        if (o.id === 'door-tester' && !o.done) {
          o.done = true
          const v = ODDBALL_VERBS['door-tester']
          events.push({ type: 'door-tester-scared', id: 'door-tester', pay: v.pay, line: v.line, x: p.x, z: p.z })
        } else if (o.id === 'paparazzo' && !o.done && hypot(p.x - from.x, p.z - from.z) <= ODDBALL_VERBS.paparazzo.reach) {
          o.done = true
          const v = ODDBALL_VERBS.paparazzo
          events.push({ type: 'paparazzo-pose', id: 'paparazzo', how: 'hoot', fame: v.fame, followers: v.followers, line: v.line, x: p.x, z: p.z })
        }
        if (def.bolt) { retire(o, 4 + 2 * random()); continue }
        o.kept = { path: p.path, leg: p.leg, act: p.act, back: p.back }
        o.pause = 2.6; stand(o); p.back = false; p.act = o.id === 'paparazzo' ? ACT.film : ACT.talk
      }
      return n
    },
    // High-beam flash or rev-pop triggers door-tester scare-off & paparazzo pose shots.
    flash(from = car) {
      if (!from) return []
      const out = []
      for (const o of [...live]) {
        const { p } = o
        if (p.state !== 'up' || o.done) continue
        const d = hypot(p.x - from.x, p.z - from.z)
        if (o.id === 'door-tester' && d <= ODDBALL_VERBS['door-tester'].reach) {
          o.done = true
          say(p, pick(o.def.hoot), '', 'angry')
          const v = ODDBALL_VERBS['door-tester']
          const ev = { type: 'door-tester-scared', id: 'door-tester', how: 'brights', pay: v.pay, line: v.line, x: p.x, z: p.z }
          out.push(ev); events.push(ev)
          retire(o, 5 + 2 * random())
        } else if (o.id === 'paparazzo' && d <= ODDBALL_VERBS.paparazzo.reach) {
          o.done = true
          const v = ODDBALL_VERBS.paparazzo
          say(p, v.line)
          p.act = ACT.film; p.face = heading(p, from)
          const ev = { type: 'paparazzo-pose', id: 'paparazzo', how: 'brights', fame: v.fame, followers: v.followers, line: v.line, x: p.x, z: p.z }
          out.push(ev); events.push(ev)
        }
      }
      return out
    },
    rev(from = car) {
      if (!from) return []
      const out = []
      for (const o of live) {
        const { p } = o
        if (p.state !== 'up' || o.done) continue
        const d = hypot(p.x - from.x, p.z - from.z)
        if (o.id === 'paparazzo' && d <= ODDBALL_VERBS.paparazzo.reach) {
          o.done = true
          const v = ODDBALL_VERBS.paparazzo
          say(p, v.line)
          p.act = ACT.film; p.face = heading(p, from)
          const ev = { type: 'paparazzo-pose', id: 'paparazzo', how: 'revpop', fame: v.fame, followers: v.followers, line: v.line, x: p.x, z: p.z }
          out.push(ev); events.push(ev)
        }
      }
      return out
    },
    consumeEvents() { return events.splice(0) },
    // Generalized finder for any active oddball id (or array of ids).
    near(idOrIds, from = car, reach = 20, { includeDone = false } = {}) {
      if (!from) return null
      const wanted = Array.isArray(idOrIds) ? idOrIds : idOrIds ? [idOrIds] : null
      let best = null, bd = reach
      for (const o of live) {
        if (o.p.state !== 'up' || o.p.gone) continue
        if (!includeDone && o.done) continue
        if (wanted && !wanted.includes(o.id)) continue
        const d = hypot(o.p.x - from.x, o.p.z - from.z)
        if (d < bd) { bd = d; best = o }
      }
      if (!best) return null
      return {
        id: best.id, o: best, p: best.p, x: best.p.x, z: best.p.z, d: bd,
        verb: ODDBALL_VERBS[best.id] ?? null,
        say(text, mood = '') { say(best.p, text, '', mood) },
      }
    },
    // Stop / E / G micro-interaction for the 5 standout oddballs (psst, silver-statue, paparazzo, taxi-hand, door-tester).
    interact(from = car, how = 'use', { cash = Infinity } = {}) {
      if (!from) return { ok: false, reason: 'none' }
      const hit = this.near(INTERACTIVE_ODDBALLS, from, 22)
      if (!hit) return { ok: false, reason: 'none' }
      const { o, p } = hit
      const v = ODDBALL_VERBS[o.id]
      if (hit.d > v.reach) return { ok: false, reason: 'far' }
      if (o.id === 'psst') {
        if (cash < v.cost) return { ok: false, id: o.id, reason: `Need R${v.cost}` }
        o.done = true
        const b = pick(v.bargains)
        say(p, b.line)
        p.act = ACT.talk; p.face = heading(p, from)
        return { ok: true, id: o.id, kind: b.kind, cost: v.cost, label: b.label, boost: b.boost ?? 0, sober: b.sober ?? 0, intel: !!b.intel, line: b.line }
      }
      if (o.id === 'silver-statue') {
        if (cash < v.cost) return { ok: false, id: o.id, reason: `Need R${v.cost}` }
        o.done = true
        say(p, 'BEEP-BOOP! Thank you, patron of the arts!')
        o.kept = { path: p.path, leg: p.leg, act: p.act, back: p.back }
        o.pause = 4.2; stand(o); p.act = ACT.dance; p.face = heading(p, from)
        return { ok: true, id: o.id, cost: v.cost, hustle: v.hustle, line: v.line }
      }
      if (o.id === 'paparazzo') {
        o.done = true
        say(p, v.line)
        p.act = ACT.film; p.face = heading(p, from)
        return { ok: true, id: o.id, how, fame: v.fame, followers: v.followers, line: v.line }
      }
      if (o.id === 'taxi-hand') {
        o.done = true
        say(p, v.line)
        const dirH = Number.isFinite(from.h) ? from.h : 0
        const drop = { x: from.x + sin(dirH) * v.liftDist, z: from.z - cos(dirH) * v.liftDist, dist: v.liftDist }
        retire(o, 0)
        return { ok: true, id: o.id, pay: v.pay, liftDist: v.liftDist, drop, line: v.line }
      }
      if (o.id === 'door-tester') {
        o.done = true
        say(p, pick(o.def.hoot), '', 'angry')
        retire(o, 5 + 2 * random())
        return { ok: true, id: o.id, pay: v.pay, line: v.line }
      }
      return { ok: false, reason: 'none' }
    },
    // Nearest active car-guard oddball within reach metres (streetvoicelife.js).
    nearGuard(from = car, reach = 24) {
      if (!from) return null
      let best = null, bd = reach
      for (const o of live) {
        if (o.id !== 'car-guard' || o.p.state !== 'up' || o.p.gone) continue
        const d = hypot(o.p.x - from.x, o.p.z - from.z)
        if (d < bd) { bd = d; best = o }
      }
      if (!best) return null
      return {
        o: best, p: best.p, x: best.p.x, z: best.p.z, d: bd,
        say(text, mood = '') { say(best.p, text, '', mood) },
      }
    },
    clear() { while (live.length) retire(live[0]); while (bubbles.length) bubbles.pop().el?.remove(); events.length = 0; wait = 5 },
    dispose() { this.clear() },
  }
}
