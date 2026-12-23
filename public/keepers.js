// The people behind the counters: who runs each spaza, bottle store and market table, what they say, and the
// special sauce they keep for a customer they like. nightlife.js shows them; the sauce is an event of
// inventory.js use() ('boost' or 'slowmo-fill').
//
// The jokes follow banter.js's house rules: the keeper is the funny one and wins every exchange. The joke is on
// Sbu, his car, prices, load-shedding and neighbours; where somebody comes from is never the punchline, and
// nobody is cast as a crook for it. Everybody is invented.
//
//   keeperAt(kind, x, z)                       who runs the shop at this place: always the same person
//   const counter = createCounter({ random, now })   now() in seconds
//     counter.hello(keeper)                    the greeting
//     counter.sold(keeper, food)               food earns the sauce -> { text, sauce: null | { name, event } }
//     counter.refuse(keeper)                   what they say when he cannot pay or carry it
export const SAUCE_EVERY = 480 // s before the same keeper gives another
const { abs, floor, min } = Math

export const KEEPERS = [
  { id: 'blessing', name: 'Mama Blessing', from: 'Lagos', shop: 'Blessing’s Provisions', kinds: ['spaza', 'market'],
    hello: ['“My customer! You have lost weight. Sit. Buy something.”', '“Welcome! Don’t mind the generator. The generator is the only one here who works weekends.”', '“Ah, it’s you! I told my sister in Lagos about your driving. She is fasting for you.”', '“Customer, there are two kinds of jollof. Mine, and an apology.”'],
    sold: ['“God bless you. And your gearbox. Mostly your gearbox.”', '“For you, special price. It is the same price, but I say it with love.”', '“Good choice. The last man who bought that is now somebody’s husband.”', '“Take it. Greet your mother. Tell her I am feeding you.”'],
    refuse: ['“Customer, love is free. This one is not.”', '“You want credit? I want a house in Sandton. Let us both keep praying.”'],
    sauce: { name: 'Mama Blessing’s pepper sauce', event: 'boost', lines: ['“Wait! Special sauce, only for you. If you see your ancestors, greet them.”', '“Small-small pepper. In Lagos we give this to babies.” It is not small. The boost tank fills itself in fear.'] } },
  { id: 'emeka', name: 'Uncle Emeka', from: 'Enugu', shop: 'Emeka Everything Store', kinds: ['spaza', 'liquor', 'market'],
    hello: ['“Boss! Chairman! Director! What can I get for the whole board?”', '“I have two degrees and a shop. The shop is the one that phones me back.”', '“If I don’t have it, you don’t need it. If you need it, come back Thursday.”', '“Chairman, is that your car, or did it follow you?”'],
    sold: ['“Quality! My own brother uses that one. He complains, but he complains about everything.”', '“Receipt? Chairman, my face is the receipt. Fine, here is a receipt.”', '“Pleasure doing business. I have already told everybody you shop here.”'],
    refuse: ['“Chairman, the board has rejected your application.”', '“Come back with money. Or come back with stories. But the money first.”'],
    sauce: { name: 'Emeka’s suya spice', event: 'boost', lines: ['“Special sauce for the chairman. My grandmother’s recipe. She said never share it, but she also said never open a shop.”', '“Try this one. No, sit down first.” The engine can smell it too.'] } },
  { id: 'marlene', name: 'Tannie Marlene', from: 'Brakpan', shop: 'Marlene se Tuisnywerheid', kinds: ['spaza', 'market'],
    hello: ['“Hello my skat! Wipe your feet. Wipe your tyres also.”', '“Ag shame, look how thin. Your car as well.”', '“The koeksisters are fresh. The gossip is fresher.”', '“No swearing in here, please. That’s what the parking lot is for.”'],
    sold: ['“Lekker, my skat. And that Tupperware comes BACK, hey. I have your number plate.”', '“I put in an extra one. Don’t tell the dominee, I told him we’re out.”', '“Drive safely. I say that to everybody, but with you I mean it.”'],
    refuse: ['“Ag no, my skat. Prayers I give away. Stock I sell.”', '“Not today, liefie. I still have an unpaid milk tart from 1998.”'],
    sauce: { name: 'Tannie Marlene’s blatjang', event: 'slowmo-fill', lines: ['“Here’s my special sauce. Three people know the recipe and I’m not speaking to two of them.”', '“Blatjang, my skat. It goes on everything. Oom Piet put it on a wasp sting.” Time slows down respectfully.'] } },
  { id: 'kobus', name: 'Oom Kobus', from: 'Krugersdorp', shop: 'Kobus Drankwinkel', kinds: ['liquor'],
    hello: ['“Middag! I’m only here for five minutes.” He has been here since 1987.', '“Ja, no, well, fine. What are we braaiing?”', '“You know what your problem is? Tyre pressure. Everybody’s problem is tyre pressure.”', '“Quiet, the rugby’s on. Okay, it’s a replay. Still quiet.”'],
    sold: ['“That’s not for driving, hey. That’s for the fire. The fire is thirsty.”', '“Now you just need wood, meat, a grid and somebody who listens to advice.”', '“Good man. My shorts and I salute you.”'],
    refuse: ['“Boet, even my brother-in-law pays. Eventually.”', '“No money? Ag, then at least hold this torch while I fix the inverter.”'],
    sauce: { name: 'Oom Kobus’s braai sauce', event: 'boost', lines: ['“Special sauce. Secret ingredient: more of it.”', '“Don’t get it on the paint. Actually, the rust might like it.” The boost tank gets some as well.'] } },
  { id: 'craig', name: 'Craig', from: 'Parkhurst', shop: 'Craig’s Small-Batch Goods', kinds: ['market', 'liquor'],
    hello: ['“Hey bru. Everything here is hand-made, slowly, by somebody with a trust fund. Me.”', '“Welcome to the space. It’s not a shop, it’s a journey. The journey takes card.”', '“I left corporate for this. Corporate threw a party.”', '“That’s not dust, that’s patina. Your car has amazing patina.”'],
    sold: ['“Beautiful choice. It pairs well with a second one.”', '“I’ve wrapped it in newspaper. The newspaper is R60, but I’m not charging you. This once.”', '“Thanks bru. You’re basically family. I don’t give family discounts either.”'],
    refuse: ['“Ja, it’s not about the money, bru. But it’s a bit about the money.”', '“No stress. You can just look at it. Looking is artisanal.”'],
    sauce: { name: 'Craig’s heritage tomato reduction', event: 'slowmo-fill', lines: ['“Special sauce, just for you. It’s a sun-kissed heritage tomato reduction.” It is tomato sauce in a jam jar.', '“Aged eleven days. I check on it at night.” Everything slows down while he explains it.'] } },
  { id: 'thandi', name: 'Gogo Thandi', from: 'Orlando West', shop: 'Kwa-Gogo Tuck Shop', kinds: ['spaza'], voice: true,
    hello: ['“Sbu. I heard you before I saw you. The whole street did.”', '“Take off the cap when you greet me. Now put it back, that hair needs a clinic.”', '“You are late. For what? For everything, my child.”', '“The stove is on, the lights are on. Buy quickly, before the municipality notices.”'],
    sold: ['“Eat it here, where I can see you eat it.”', '“Good. Now you have food and no excuse.”', '“Keep the change? With what change, my child? You gave me the exact money and a button.”'],
    refuse: ['“I have a book for people who will pay tomorrow. It is a long book and a short tomorrow.”', '“No. And stand up straight while I say it.”'],
    sauce: { name: 'Gogo’s atchar', event: 'slowmo-fill', lines: ['“Special sauce for you. Not because you are special. Because you are thin.”', '“My atchar. It has buried three husbands and it is still good.” You see the whole street very slowly.'] } },
  { id: 'yusuf', name: 'Uncle Yusuf', from: 'Fordsburg', shop: 'Yusuf & Daughters', kinds: ['spaza', 'market'],
    hello: ['“Come in, come in! My daughters run the shop. I run the talking.”', '“For you, my friend, the best price. For the car, my condolences.”', '“You want mild, medium, or the one my doctor asked me to stop selling?”'],
    sold: ['“Excellent! My eldest says I must not give a discount, so I give you advice: change your oil.”', '“There we go. Fresh today. Yesterday was also today, once.”', '“Take a samoosa for the road. The road is long and the samoosa is short.”'],
    refuse: ['“My friend, I would, but the eldest is looking at me.”', '“Your pocket is fasting? Come back when it breaks.”'],
    sauce: { name: 'Uncle Yusuf’s green chutney', event: 'boost', lines: ['“Special sauce! Free! Don’t tell the daughters. They can see us. Act normal.”', '“One drop.” He gives you four. The boost tank says a small prayer.'] } },
]

export function keeperAt(kind, x, z) {
  const list = KEEPERS.filter((k) => k.kinds.includes(kind))
  if (!list.length) return null
  const h = Math.imul(floor(x) ^ 0x9e3779b9, 73856093) ^ Math.imul(floor(z), 19349663)
  return list[abs((h ^ (h >>> 13)) | 0) % list.length]
}

export function createCounter({ random = Math.random, now = () => Date.now() / 1000 } = {}) {
  const last = new Map(), given = new Map()
  // Never the same line twice running from one keeper.
  function line(keeper, part, list = keeper[part]) {
    const key = keeper.id + part
    let i = min(list.length - 1, floor(random() * list.length))
    if (i === last.get(key)) i = (i + 1) % list.length
    last.set(key, i)
    return list[i]
  }
  return {
    hello: (keeper) => line(keeper, 'hello'),
    refuse: (keeper) => line(keeper, 'refuse'),
    sold(keeper, food = false) {
      if (food && now() - (given.get(keeper.id) ?? -Infinity) >= SAUCE_EVERY) {
        given.set(keeper.id, now())
        return { text: line(keeper, 'sauce', keeper.sauce.lines), sauce: { name: keeper.sauce.name, event: keeper.sauce.event } }
      }
      return { text: line(keeper, 'sold'), sauce: null }
    },
  }
}
