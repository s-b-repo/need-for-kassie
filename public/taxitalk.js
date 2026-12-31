// What is said in and around the taxi (taxiwork.js knows when): the marshal at the rank, the people in the seats and
// the officer who counts heads. Written lines; the few that somebody recorded carry the name of the recording
// (taxi-02 and so on, soundstage.js), so that what is heard is what is written.
//
//   const tongue = createTongue(random)
//   tongue.line('robot', { type, to, n })   { text, clip, told }: never the same line twice running. type: whoever
//                                            says it, for the kinds that have lines of their own for some people
//   tongue.name(type)                       who says it: 'Back row', 'Gogo'
//   tongue.story()                          the uncle's next sentence, or null when he has finished
//   tongue.chair(id, what)                  the head of an association: 'open', or what an answer gets: 'pay', 'share', 'refuse'

const { floor } = Math

// [text, clip]. {to} is where the taxi goes, {n} a number.
export const LINES = {
  // ---- the marshal ----
  call: [['{to}! {to}! Ngena, ngena!'], ['{to} this side! {to} this side!'], ['Straight to {to}! No changing, no waiting!'], ['{to}! One more and you’re gone!'],
    ['Mama, you’re going to {to}? Sit, sit, they’re leaving now!'], ['{to}! The taxi is clean and the driver is sober!'], ['Last seats to {to}! I said that before, but now it’s true!'], ['{to}, {to}! Don’t stand there like a robot, get in!']],
  town: [['Bree! Bree! Noord! Wanderers! Ngena, ngena!', 'taxi-01']],
  pretoria: [['Bosman! Marabastad! Klim in, klim in!', 'taxi-10']],
  heard: [['Somebody heard you. She’s running!'], ['Here comes one with his shoes in his hand!'], ['That hoot woke up the whole street. Here’s one more.'], ['He says wait. He’s bringing his cousin. No, only him.']],
  deaf: [['Hoot as you like, driver. Whoever could hear you is sitting already.'], ['Enough with the hooter. They’re walking, not sleeping.']],
  full: [['Hamba, hamba! Asinaso isikhathi!', 'taxi-05'], ['Fifteen. The door shuts, just. Hamba, driver!'], ['Full! Off you go. Drive nicely, they’ve paid.']],
  few: [['You’re leaving with {n}? Then watch the kerb, driver. There’s money standing there.'], ['{n} only? Fill up on the road, driver.'], ['With {n}? That doesn’t pay the petrol. Look for hands, driver.']],
  shove: [['Four-four masihlalisane! Shova, shova!', 'taxi-07'], ['One more! Breathe in, everybody, breathe in!'], ['There’s space. There’s always space. Knees, people, knees!']],
  // ---- asking for a stop, by what is there ----
  robot: [['After robot, driver!', 'taxi-03'], ['Driver, by die robot, asseblief!', 'taxi-09'], ['Past the robot, please, driver.'], ['After robot, left side. Thank you, driver.'], ['The robot, driver. After it, not on it.']],
  corner: [['Sho’t left, driver!', 'taxi-02'], ['By the corner, driver.'], ['Just after the corner, please.'], ['At the next street, driver, I’ll walk the rest.'], ['After the turn, please. Where people are standing.']],
  street: [['Here by the tree, driver.'], ['At the blue gate, please.'], ['Here, here, driver!'], ['By the wall with the writing, driver.'], ['Where that dog is standing. He’s mine.'], ['After the hump, please.'], ['Anywhere here, driver, my legs still work.']],
  garage: [['By the garage, driver. I’m not filling up, I live there.'], ['At the garage, please, driver.']],
  // ---- and what they make of it ----
  thanks: [['Sharp, driver.'], ['Right where I said. Keep that for yourself.'], ['Ngiyabonga, driver.'], ['Dankie, drywer. Mooi gestop.'], ['Ke a leboga, ntate.'], ['That’s how you stop a taxi.'], ['Enkosi, bhuti. Drive nicely.'], ['At the gate! Now I must buy airtime with what I saved on shoes.']],
  far: [['I said the robot, not the next suburb.'], ['Now I’m walking back. Thank you very much.'], ['Driver, my gate is over there. Far over there.'], ['Close, driver. To somebody else’s house.']],
  past: [['Driver! That was my stop!'], ['Hau! After robot, I said. We’ve seen three robots!'], ['Is this a tour? Stop the taxi!'], ['Haibo! You’ve passed my whole street!']],
  woken: [['I’m awake! I was resting my eyes.'], ['Huh? Yes. Here. After robot.'], ['Who hooted? Oh. Thank you, driver.']],
  slept: [['Where are we? Who are all of you?'], ['Eish. This is not my street. This is not even my suburb.'], ['Nobody woke me? A whole taxi full of people, and nobody woke me?']],
  asleep: [['The man by the window is asleep already.', null, 1], ['One in the back row has started to snore.', null, 1], ['Somebody’s head has found the window. He won’t hear his own stop.', null, 1]],
  missed: [['He keeps his hand up a while, then swears at the exhaust.', null, 1], ['In the mirror somebody lowers an arm and looks at a watch.', null, 1], ['She shouts something after you. It isn’t a compliment.', null, 1]],
  wrong: [['He looks in, shakes his head and waves you on. He wanted {to}.', null, 1], ['“{to}?” No. He steps back from the door.', null, 1], ['The door opens, the door shuts. He’s going to {to}.', null, 1]],
  brake: [['Hau! Slowly, driver!'], ['We’re people, not potatoes!'], ['Brakes are for stopping, driver, not for fighting!'], ['I’ve moved two rows without standing up.'], ['My airtime fell out. All of it.']],
  corners: [['Eish, this corner! I’m sitting on a stranger.'], ['The left side says hello to the right side.'], ['The road turns, driver. The people don’t!'], ['Hold on to somebody you know!']],
  speeding: [['Slow down, driver. I want to arrive, not land.'], ['Driver, the board says sixty!'], ['My wig is leaving without me!'], ['I’m going to phone the number at the back of this taxi.'], ['Where’s the fire, driver?']],
  flying: [['Yes, driver! Fly! She locks the door at eight!'], ['Now this is a taxi!'], ['Faster than my alarm clock. Go, go!']],
  crash: [['Yho! Is everybody still in their seats?'], ['That was a whole car, driver!'], ['One taxi, driver. We need to get there in one taxi.'], ['Haibo! Who gave this man a licence?']],
  bumped: [['That was him, driver! You stood still. I’m a witness.'], ['He hit us! Get his number!'], ['Yho. And we weren’t even moving.']],
  scrape: [['That was the paint, neh?'], ['You’ve kissed somebody’s car, driver.'], ['The mirror! Mind the mirror!']],
  pothole: [['My back!'], ['That wasn’t a pothole, that was a swimming pool.'], ['Go round them, driver. Everybody goes round them.'], ['Somebody’s tea is in my shoe.']],
  chase: [['Driver, those blue lights are for you!'], ['What did you do? Stop and say sorry!'], ['I’ve got a job interview, not a court case!'], ['Let us out, driver! Let us out!']],
  escaped: [['He lost them! Ten rand each, everybody, ten rand each!'], ['Yho! And I nearly took the bus!'], ['I closed my eyes. Did we win? We won!']],
  refund: [['We’re getting out here. And we want our money back.'], ['Not my trouble, driver. My fare, please.'], ['I’ll walk, thank you. Walking has no blue lights.']],
  radio: [['Switch it off, driver, please. We’re singing.'], ['P for peace, driver. The radio off, so we can sing.']],
  song: [['The choir starts softly. By the next robot the whole taxi sings.', null, 1], ['Row two has a soprano. Row three finds that out.', null, 1], ['They sing, and a man in the back who only wanted to go home hums the bass.', null, 1]],
  waiting: [['Are we waiting for somebody?'], ['Driver, my ice cream is soup now.'], ['Is this the stop, or did the taxi die?'], ['I could have walked and been hungry by now.']],
  money: [['Sicela nidlulise imali phambili! Money to the front, please!', 'taxi-04'], ['Pass it forward, pass it forward. Who gave the two hundred?'], ['Money’s coming, driver. Count it, it’s been through four hands.'], ['From the back row, driver. And the back row wants change.']],
  right: [['Right to the rand. Sharp.'], ['Thank you. The last driver counted with his feet.'], ['Correct, driver.']],
  little: [['This is short, driver. Count again!'], ['Somebody’s change is missing. It’s mine.'], ['Hau, driver. I can also count.']],
  much: [['Nobody says a word. Row two is smiling.', null, 1], ['Row three goes very quiet, and puts it away.', null, 1], ['Somebody says thank you, a bit too quickly.', null, 1]],
  silent: [['Driver! My change!'], ['He’s pretending he can’t hear us.'], ['He’s driving off with my change. You’ve all seen it.']],
  kind: [['You’re a good man, driver. Tomorrow, I promise.'], ['Did you hear that? He said sit down. I’m sitting down.'], ['I’ll pay double tomorrow, driver. Nearly double.']],
  hard: [['Fifteen rand, and he makes a noise like a lawyer.'], ['Here, take it. That was the bread.'], ['Fine. I’ll think about you every time I walk.']],
  // ---- the taxi itself (taxidress.js) ----
  dirty: [['Driver, is this mud, or is that the colour?'], ['Somebody has written “wash me” on your window. It was me.'], ['I put on a white shirt for this. Look at my white shirt.']],
  seats: [['Yho, these seats! My couch at home should see this.'], ['I’m not getting out at my stop. I live here now.'], ['Feel this, Mama. No spring in the back. None.']],
  loud: [['That bass is massaging my back, driver.'], ['Turn it up! My ex lives on this street!'], ['I can feel this song in my fillings.']],
  slogan: [['“{to}”. Ha! Who thinks of these?'], ['It says “{to}” on the back. My husband is getting one for his bakkie.'], ['“{to}”. I got in because of that, driver.']],
  squeezed: [['Who’s sitting on my leg?'], ['Four on this seat? We’re three and a half!'], ['I’m half in this taxi and half in the next one.']],
  end: [['All out! Thank you, driver.'], ['That was quick. Are you new?'], ['Sharp, driver. Same time tomorrow.'], ['Look at that. All of us, and all our shoes.'], ['We’re here. I’m as surprised as you are.'], ['Go home, driver. Or go back and do it again, you’re good at it.'], ['Mind the step, Mama. Thank you, driver.']],
  sour: [['Next time I take the train. Even if it isn’t there.'], ['I’m phoning the number at the back.'], ['My cousin also drives. Like a person.'], ['I paid for one ride and got three.']],
  // ---- KSS counts heads ----
  count: [['One, two, three… {n}. Go well, driver.'], ['Permit’s right, {n} heads. Shut that door properly and go.']],
  over: [['{n} people in a sixteen-seater. That’s a sport, driver, not transport.'], ['Whoever has no seat, out, please. No, your neighbour’s knee is not a seat.']],
  permit: [['No permit, no passengers. The fine is on the paper. The paper is for you.'], ['You again, and still no permit. I admire the consistency. Here’s the paper.']],
  warning: [['No permit? Today I write a warning. I only have one of those in the book, driver.']],
  flash: [['The taxis coming the other way flash their lights: KSS is counting heads ahead.', null, 1], ['Two flashes from a taxi on the other side. That means KSS, with a pen.', null, 1]],
  roadworthy: [['Look at these tyres, driver. I can see the air inside them.'], ['Broken glass and tired brakes? That is another ticket on the pad.']],
  bribe: [['Cold drink received. Drive nicely and fix that mirror tomorrow, driver.'], ['Thank you, driver. Move along before the sergeant comes round the bend.']],
  badge: [['Captain Mokoena’s desk? Go right ahead, driver. Sorry to hold you up.'], ['Blue-side pass checked. Roll on through, driver.']],
  petrol: [['Petrol went up on Wednesday, so now we pay extra for the same potholes!'], ['Four rand more because of the pump price? Eish, the month is long already!'], ['Even the taxi fare climbs with petrol now. Soon we walk to town.']],
  express: [['{to} express! Non-stop to the other side, climb in!'], ['Straight highway run to {to}! No local stops!']],
  flashpoint: [['Two associations are barking at {to}. Double queue and emergency fares!'], ['Rival pickets at {to} today, driver. Move smart and take the surge.']],
  rack: [['A roof rack! Now my tomatoes ride first class up top.'], ['Putting the stock on the roof? That is a clever taxi, driver.']],
  bullbar: [['Look at that steel bar in front. Even the buses give way now.'], ['Heavy bumper on the nose. We feel safe in row one today.']],
  // ---- the associations ----
  noticed: [['{to} asked me whose taxi this is. I said I only look at shoes.'], ['Driver, the people of {to} are writing down number plates. Yours fills a page.'], ['{to} knows your name now, driver. I didn’t give it. I only spelled it.']],
  box: [['Switch it off, driver. This is our line.'], ['Nice taxi. Wrong rank. Everybody out, please, and mind the step.'], ['We don’t fight, driver. We only park.']],
  boxed: [['He says get out. I paid until the end, but he looks like he parks for a living.'], ['Hau. Three taxis, and none of them is going my way.']],
  away: [['Did you see their faces? I’m telling my wife.'], ['They hooted all the way to the corner. We hooted back.']],
  strike: [['You’re driving today? I’m not here. I never saw you. Load, load!'], ['Nobody drives today, so everybody wants to go. Quickly, driver.'], ['I’m only here for the shade today, driver. If somebody gets in, I’m looking at the sky.']],
  nodrive: [['Nobody drives today!'], ['Go home, driver! Put your feet up!'], ['Turn round, turn round!'], ['Today we sit, my friend! Come and sit!']],
  own: [['You drive for us, and you drive today? Shame on you, brother!'], ['I know that taxi. That’s one of ours! Hau!']],
  through: [['Yho. For three hundred rand they moved like dancers.'], ['Cold drink money. The oldest road tax there is.']],
  mediator: [['Good day. Drive as if there were soup in my lap. There is soup in my lap.'], ['Three ranks, eight minutes. They have waited ten years, but now it’s urgent.']],
  talked: [['That is one. He cried a little. Drive on.'], ['They agree that they disagree. That is progress. Next.'], ['He wants an apology, a fence and a new kettle. I can do the kettle.']],
  agreed: [['Finished. Tomorrow they drive again, and fight about the parking like decent people.'], ['Signed, all of it, on the back of a menu. You can hoot, driver.']],
}

// Who talks for each of the associations (taxiassoc.js) at the grill, and how: the welcome, and what each answer gets.
export const CHAIRS = {
  crown: { open: ['You load at my rank, my brother, and I hear it from my barber. Sit. Eat. Then we talk.', 'I knew your taxi by the hooter. My whole family knows it by now. Sit down.'], pay: 'Cash. A man of few words. I’ve never seen you before in my life.', share: 'Seventy for you, thirty for us. That’s how marriages work.', refuse: 'No? Ha! Bring this man another chop. He’s mad, and I like him.' },
  star: { open: ['Twelve loads from my rank, driver. I counted. I count everything.', 'You again. Take a plate, take a chair, and take your cap off when I’m angry with you.'], pay: 'Three thousand. Somebody raised you right. Eat before it gets cold.', share: 'Thirty in every hundred, ten loads. I’ll count those too.', refuse: 'No, he says. With his mouth full of my meat, he says no.' },
  reef: { open: ['Sit, man, sit. We have a small problem and a big grill. Let’s start with the grill.', 'I told the boys: he looks hungry, not dangerous. Was I right?'], pay: 'Lekker. Now it was never a problem. Pass the mustard.', share: 'Thirty percent. My accountant will cry, but that’s his normal face.', refuse: 'Yislaaik, but you’ve got cheek. I was the same, before the knees.' },
  jacaranda: { open: ['Good day. I have a form here with your number plate on it. Several times.', 'Please sit. This is the first notice. There is no second notice, there is only me.'], pay: 'Thank you. I’ll write “misunderstanding” in the book.', share: 'Approved. Thirty percent, ten loads. Sign here, and here.', refuse: 'Then I must use the red pen. I like the red pen.' },
  farm: { open: ['The river doesn’t ask who drinks from it. I do. Sit down.', 'A stranger who eats is a guest. A stranger who loads is a question. Which are you?'], pay: 'Good. The river has forgotten. I have too, nearly.', share: 'A man who shares his road never walks it alone.', refuse: 'Hm. The goat that says no to the whole herd. We’ll see how long it stands.' },
}

// Some people say it in their own way.
export const OWN = {
  gogo: {
    brake: [['My bags, my boy! My bags!'], ['There were eggs in there. Were.'], ['I’m seventy-four. I stop slower than that when I walk.']],
    chase: [['I’m a grandmother, driver! Behave!']], thanks: [['God bless you, my boy. And your brakes.']], in: [['Wait, my boy. The bags first, then me.']],
  },
  late: { in: [['If I’m late again she writes it in the book, driver.'], ['I told them I’m at the robot. Which robot, I didn’t say.']], waiting: [['Driver, please. I’m on my last warning.']] },
  student: { in: [['Half, driver. Here’s my student card.'], ['I write at ten, and I’ve read the first page.']] },
  trader: { in: [['Two seats, driver. The tomatoes pay too.'], ['Careful with those bags, that’s my whole shop.']], brake: [['The tomatoes, driver! That’s soup now!']] },
  choir: { in: [['Sit, sisters. Driver, the radio off, please. We sing.']] },
  uncle: { in: [['Evening, driver. Did I ever tell you…']] },
}

// The uncle's stories, a sentence at a time, as long as the trip lasts.
export const STORIES = [
  ['I once drove from here to Durban in reverse.', 'The gearbox had one gear. Guess which one.', 'They stopped me in Harrismith and asked where I was going.', 'I said, I’ve just been there.'],
  ['My brother bought a cow on his phone.', 'They sent him a picture of the cow.', 'So he sent them a picture of the money.', 'Now they’re both waiting.'],
  ['In my day I had a perm, a hat and two girlfriends.', 'The hat was to hide the perm.', 'The perm was to hide from one of the girlfriends.', 'It didn’t help. They were sisters.'],
  ['The robot at my corner has been broken since the election.', 'Which election, I asked the man who came to fix it.', 'He said: yes.'],
  ['When the lights went out I shaved my own head in the dark.', 'When they came back on I saw it was the dog.', 'He looks good. He’s walking differently now.'],
  ['I was a marshal once, years ago.', 'For a whole week I sent people to the wrong taxis.', 'Nobody complained.', 'Two of them are married now.'],
  ['My nephew is a doctor.', 'He looked at my knee and said: Uncle, it’s the other one.', 'Seven years he studied for that.'],
  ['My wife says I talk too much in taxis.', 'So for a week I took the train.', 'The train didn’t come.', 'I’ve never had such a good talk with a bench.'],
]

const WHO = ['Back row', 'Row two', 'By the window', 'Row three', 'Next to the door', 'Front seat']
const NAMES = { gogo: 'Gogo with bags', late: 'Late for work', student: 'Student', trader: 'Trader', choir: 'Church choir', uncle: 'Uncle', sleeper: 'By the window' }

export function createTongue(random = Math.random) {
  const last = new Map()
  let story = null, at = 0, told = -1
  const pick = (list) => floor(random() * list.length) % list.length
  return {
    line(kind, { type = 'plain', to = '', n = 0 } = {}) {
      const own = OWN[type]?.[kind], list = own && (random() < 0.7 || !LINES[kind]) ? own : LINES[kind] ?? own
      if (!list) return null
      const key = list === own ? type + kind : kind
      let i = pick(list)
      if (list.length > 1 && last.get(key) === i) i = (i + 1) % list.length
      last.set(key, i)
      const [text, clip, by] = list[i]
      return { text: text.replaceAll('{to}', to).replaceAll('{n}', n), clip: clip ?? null, told: !!by }
    },
    name: (type) => NAMES[type] ?? WHO[pick(WHO)],
    chair(id, what) {
      const said = CHAIRS[id][what]
      if (typeof said === 'string') return said
      const i = last.has(id) ? (last.get(id) + 1) % said.length : pick(said)
      last.set(id, i)
      return said[i]
    },
    story() {
      if (!story) { let i = pick(STORIES); if (i === told) i = (i + 1) % STORIES.length; told = i; story = STORIES[i]; at = 0 }
      return story[at++] ?? (story = null)
    },
  }
}
