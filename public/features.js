// What a feature may hook into in the open world. world.js makes one registry, adds the features listed in
// featureList.js once the whole world exists, and calls the hooks from its own loop. A feature's rules live
// in a pure module that Node can test; next to it a small module of glue takes the host (what world.js
// hands out: the car, the city, the wallet, the HUD) and returns a plain object with any of these hooks:
//
//   frame(dt, road)        every drawn frame that is not paused, after the rules of the road
//   step(dt)               every physics step, 1/120 s, after the car has moved. Keep it cheap
//   key(e)                 a key went down while the world has the keys; true when the feature used it
//   heard(name, detail)    everything that happens: each cue of the sound stage and each silent event
//   noted(name, detail)    what the street says about it (reputation.js)
//   filed(name, detail)    what KSS puts on the docket (wanted.js)
//   began(job)             a job, race or story drive has begun
//   race(news, job)        something happened in a race against others (racefield.js step): a rival went out, made a
//                          mistake, crossed the line, was passed or got by; as it happens, 120 times a second at most
//   gate(step, job)        a race passed its gate number step (from 1; the last one is the finish, see line)
//   line(job)              a race or a lap is over its finish: job.place, job.pay and job.rows (more lines for the
//                          card) may still be changed. ended comes right after it
//   ending({ job, won, why })        is about to be over: the last moment to change job.pay, or to put a line in
//                          job.rows for the results
//   ended({ job, won, why, paid })   and is over; the job's place is free again
//   moved(amount, label)   money in (above zero) or out of the wallet, whoever moved it
//   landed(x, z)           the car was put down somewhere else: travel, a grid, a recovery
//   people()               spots for walkers.js hold(): [{ key, kind, n, x, z, h, drunk }]
//   movers()               driven cars people have to get out of the way of
//   marks()                [{ x, z, colour, r, edge }] for the small map and the Tab map; edge: keep it at
//                          the rim of the small map when it is further off
//   map(g, { X, Y, k })    draws on the Tab map
//   find(q)                what the search of the Tab map can find besides places: [{ name, note, x, z }], a handful,
//                          the nearest first. q: what was typed, in small letters, '' for nothing yet
//   places()               [{ name, note, x, z, h, at }] of his own, above the suburbs in the list beside the Tab map: go there,
//                          or have the sat-nav do it. h: degrees to stand in; at: what is said on arrival
//   radar(g, { scale, reach })   draws on the small map, in metres of the world, under its dots; scale: pixels to a metre,
//                          reach: how far it shows
//   respray(paint, done)   another colour, in the middle of a chase: true when the feature takes it from there, and done()
//                          puts it on
//   jobs({ tab, entry, tags, button })    more for the job board: [{ tab, title, rows, first, label }]. tab is
//                          one of the board's (work, minister, crime, races, street) or a new one, which needs
//                          a label, and may have a key that opens it and the line about its keys (keys); first
//                          puts the section above the board's own (at: the lowest comes first). A button with a dataset.key of one letter or
//                          digit is pressed by that key
//   offers()               work somebody could text about: [{ from, title, pay, text, take(), sent() }]. sent is
//                          called when the text goes out, take when the player says yes
//   menu({ setting, action, go })         more for the pause menu: [{ group, rows, first }]; group 'go' is the
//                          column of actions on the left (first puts the rows right under Resume there), 'status'
//                          the line of facts above it (chip)
//   papers()               pages for the Papers panel (papers.js): [{ tab, at, body() }]
//   hold(def, go)          a job, a load or a run for a network is about to start: true to stop it there, and go()
//                          starts it after all (a question first, a briefing first)
//   caught({ peak, times, tow, borrowed })   times: 2 after a refused cooldrink; tow: out of a wreck; borrowed: not his car.
//                          The KSS has him, in free roam or on a job: true when the feature takes it from there,
//                          and then there is no fine at the roadside and no paper
//   item(event)            something used from the pockets or the boot that the world has no answer to:
//                          'unlock', 'jam', 'dossier', 'bluelight' (inventory.js use())
//   dossier({ amount, title }, sell)   a minister's dossier is in his hands: true when the feature asks him what to
//                          do with it, and then sell() is what brings the money
//   tune(what, value, detail)      a number of the world's own rules is about to be used: return another to
//                          change it. what: 'pay' (a job's whole pay, with the job), 'fine', 'repair' (discounts,
//                          0 to 1), 'mend' (what the back-street fix takes off), 'stakes' (what a dare may cost),
//                          'tip' (to the dancers), 'fee' (a lost sprint), 'front' (a tip-off's cash), 'wreck' (the
//                          damage a car comes back with), 'blackout' (the bonus on hot work), 'grace' (times
//                          the seconds a patrol lets speeding go, or needs to read the plates), 'scanner' (is
//                          the KSS radio in the car on), 'lenient' (0 to 1: how often a patrol lets a small thing go),
//                          'bounty' (times a takedown's, with the wreck), 'bribe' (times the price of a cooldrink, with
//                          { unit }; 0: this one takes none), 'block' (times the roadblocks' interval), 'dispatcher'
//                          (who picks up that phone), 'pass' (hours that are about to be skipped), 'open' (the stars a chase opens at), 'toll' (rand at a gantry, with { gantry }),
//                          'patrols' (times the share of KSS cars in the traffic)
//   save()                 a panel opens, the page goes away, free roam is left
//   dispose()              free roam is left
//
// A hook that throws must not stop the drive. It is reported, and after STRIKES times it is switched off.
export const HOOKS = ['frame', 'step', 'key', 'heard', 'noted', 'filed', 'began', 'race', 'gate', 'line', 'ending', 'ended', 'moved', 'landed', 'people', 'movers', 'marks', 'map', 'find', 'places', 'radar', 'respray', 'jobs', 'offers', 'menu', 'papers', 'hold', 'caught', 'item', 'dossier', 'tune', 'save', 'dispose']
export const STRIKES = 3

export function createFeatures({ report = (id, hook, e) => console.error('feature', id, hook, e) } = {}) {
  const lists = Object.fromEntries(HOOKS.map((h) => [h, []])), byId = new Map()
  function fault(f, hook, e) {
    report(f.id, hook, e)
    f.faults[hook] = (f.faults[hook] ?? 0) + 1
    if (f.faults[hook] >= STRIKES) lists[hook] = lists[hook].filter((x) => x !== f)
  }
  const features = {
    // make: the feature's object, or a function that returns it.
    add(id, make) {
      if (byId.has(id)) throw Error('Feature added twice: ' + id)
      let part = null
      try { part = typeof make === 'function' ? make() : make } catch (e) { report(id, 'create', e) }
      if (!part) return null
      const f = { id, part, faults: {} }
      byId.set(id, f)
      for (const h of HOOKS) if (typeof part[h] === 'function') lists[h] = lists[h].concat(f)
      return part
    },
    get: (id) => byId.get(id)?.part ?? null,
    has: (hook) => lists[hook].length > 0,
    // skip: a Set of ids that are left out this time (the layers of the Tab map, viewprefs.js).
    run(hook, a, b, skip = null) {
      for (const f of lists[hook]) if (!skip?.has(f.id)) try { f.part[hook](a, b) } catch (e) { fault(f, hook, e) }
    },
    // The first feature that answers something true.
    first(hook, a, b) {
      for (const f of lists[hook]) try { const r = f.part[hook](a, b); if (r) return r } catch (e) { fault(f, hook, e) }
      return null
    },
    // Everybody's lists in one.
    gather(hook, a, b, skip = null) {
      const out = []
      for (const f of lists[hook]) if (!skip?.has(f.id)) try { const r = f.part[hook](a, b); if (r) for (const x of r) if (x) out.push(x) } catch (e) { fault(f, hook, e) }
      return out
    },
    // One of the world's numbers past everybody who has something to say about it.
    tune(what, value, detail) {
      let v = value
      for (const f of lists.tune) try { v = f.part.tune(what, v, detail) ?? v } catch (e) { fault(f, 'tune', e) }
      return v
    },
    get ids() { return [...byId.keys()] },
  }
  return features
}

// Who has the street to themselves. A protest, a duel, a hold-up and a minister at once is noise: a feature
// that starts something out of nowhere asks for the street first and gives it back when it is over.
//
//   const spotlight = createSpotlight({ now, quiet, gap })
//     quiet()   the drive is calm: no job, chase, stop, race, story, panel, wreck
//     gap       seconds of nothing between two such things
//   spotlight.take(id, seconds)   true when it is yours, for at most so long
//   spotlight.give(id)            it is over      spotlight.holder   who has it, or null
//   spotlight.free                would take() work now
export function createSpotlight({ now = () => 0, quiet = () => true, gap = 25 } = {}) {
  let holder = null, until = 0, since = -Infinity
  const held = () => { if (holder !== null && now() >= until) { since = until; holder = null } return holder !== null }
  const spotlight = {
    get free() { return !held() && now() - since >= gap && !!quiet() },
    get holder() { return held() ? holder : null },
    take(id, seconds = 60) {
      if (holder === id && held()) { until = now() + seconds; return true }
      if (!spotlight.free) return false
      holder = id
      until = now() + seconds
      return true
    },
    give(id) { if (holder === id) { holder = null; since = now() } },
  }
  return spotlight
}
