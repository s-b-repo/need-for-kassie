// Multiplayer Competitive Arena plugin (features.js): wires P2P Flash-to-Duel (Outrun & 400 m
// Drag), Multiplayer Street Races (preset courses & custom Tab-map pin checkpoints), and Kasi Crown
// (room-wide Golden Crown keep-away with zero-alloc reusable 3D Crown + light beam) into world.js.
//
// Zero untrusted innerHTML, zero per-frame Three.js allocations, zero new raw keybinds, and zero
// new accounts.js storage keys (records streaks/wins via existing deeds.js).

import * as THREE from './three.module.min.js'
import { createMpDuel, DUEL_DRAG_LEN, findChallengeTarget } from './mpDuel.js'
import { createMpRace, gridSlotOf, RACE_GATE_RADIUS } from './mpRace.js'
import { createMpCrown, CROWN_DEFAULT_DUR_S, CROWN_DEFAULT_RADIUS } from './mpCrown.js'
import { isReliableType } from './mpProtocol.js'
import { createRaceMarks } from './racemarks.js'
import { sprints } from './sprints.js'
import { at as lineAt, join, locate } from './freeway.js'
import { streetName } from './taal.js'

const { abs, cos, hypot, max, min, PI, round, sin } = Math

// Reusable zero-alloc 3D Golden Crown + vertical light beam mesh (built once on demand, disposed cleanly).
function createCrownVisual(scene) {
  if (!scene || !THREE?.Group) return null
  const group = new THREE.Group()
  const goldMat = new THREE.MeshBasicMaterial({ color: 0xffd13b, toneMapped: false })
  const gemMat = new THREE.MeshBasicMaterial({ color: 0x45ffd0, toneMapped: false })
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffcf3a,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  })

  const geos = []
  const ringGeo = new THREE.TorusGeometry(0.92, 0.14, 8, 18)
  ringGeo.rotateX(PI / 2)
  geos.push(ringGeo)
  const ring = new THREE.Mesh(ringGeo, goldMat)

  const crown = new THREE.Group()
  crown.add(ring)

  const spikeGeo = new THREE.ConeGeometry(0.22, 0.72, 5)
  geos.push(spikeGeo)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 2 * PI
    const spike = new THREE.Mesh(spikeGeo, goldMat)
    spike.position.set(sin(a) * 0.85, 0.38, cos(a) * 0.85)
    crown.add(spike)
  }

  const gemGeo = new THREE.OctahedronGeometry(0.24, 0)
  geos.push(gemGeo)
  const gem = new THREE.Mesh(gemGeo, gemMat)
  gem.position.y = 0.28
  crown.add(gem)

  const beamGeo = new THREE.CylinderGeometry(0.45, 1.35, 75, 10, 1, true)
  geos.push(beamGeo)
  const beam = new THREE.Mesh(beamGeo, beamMat)
  beam.position.y = 37.5

  group.add(crown, beam)
  group.visible = false
  scene.add(group)

  return {
    update(x, y, z, clock, showBeam = true) {
      group.visible = true
      group.position.set(x, y, z)
      crown.position.y = 3.1 + sin(clock * 3.5) * 0.28
      crown.rotation.y = clock * 1.9
      beam.visible = showBeam
    },
    hide() {
      group.visible = false
    },
    dispose() {
      scene.remove(group)
      for (const g of geos) g.dispose()
      goldMat.dispose()
      gemMat.dispose()
      beamMat.dispose()
    },
  }
}

const fmtSec = (s) => {
  const sec = max(0, round(s))
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
}

export function createMpArenaLife(h) {
  if (h.mission) return null
  const { car, city, el, button, tags, say, money } = h
  const duel = createMpDuel()
  const race = createMpRace()
  const crown = createMpCrown()

  let raceMarks = null
  let crownMesh = null
  let raceCourse = null // { line, stops: [s...], gatePts: [[x,z]...] }
  let customPins = [] // [[x,z], ...] while picking custom race checkpoints on Tab map
  let lastCountdownNum = -1
  let goalOwned = false
  let hudClock = 0

  const meId = () => h.netplay?.me ?? null
  const mapStamp = () => h.online?.mapStamp ?? null
  const getPeers = () => h.netplay?.peers?.() ?? []
  const getPeer = (id) => h.netplay?.peer?.(id) ?? getPeers().find((p) => p.id === id) ?? null
  const pingOf = (id) => h.netplay?.pingOf?.(id) ?? getPeer(id)?.rtt ?? 60
  const social = () => h.features?.get?.('mpsocial') ?? null

  function emit(ev) {
    if (!ev || !h.online?.active) return false
    const stamp = mapStamp()
    if (!stamp) return false
    const stamped = ev.map ? ev : { ...ev, map: stamp }
    if (typeof h.emitWorldEvent === 'function') return h.emitWorldEvent(stamped, { reliable: isReliableType(stamped.type) })
    if (isReliableType(stamped.type) && typeof h.netplay?.transport?.sendReliable === 'function') {
      h.netplay.transport.sendReliable(stamped)
      return true
    }
    h.online?.event?.(stamped)
    return true
  }

  function ensureRaceMarks() {
    if (!raceMarks && h.scene && city && h.ground) {
      try { raceMarks = createRaceMarks({ scene: h.scene, city, ground: h.ground, low: h.low }) } catch {}
    }
    return raceMarks
  }

  function ensureCrownMesh() {
    if (!crownMesh && h.scene) {
      try { crownMesh = createCrownVisual(h.scene) } catch {}
    }
    return crownMesh
  }

  function clearGoal() {
    if (goalOwned) {
      goalOwned = false
      h.goal?.(null)
    }
  }

  function activeMode() {
    if (race.active && race.active.phase !== 'finished') return 'race'
    if (duel.active) return 'duel'
    if (crown.active && crown.active.phase === 'active') return 'crown'
    return null
  }

  const isBusy = () => Boolean(activeMode() || h.job || h.mission || h.travelling || h.bust || h.wreck > 0)

  // ---- Course Layout Helper for Preset & Custom Pin MP Races ---------------------------------------
  async function layoutRaceCourse(snap) {
    raceCourse = null
    if (!snap) return null
    if (snap.courseId) {
      let route = sprints.find((s) => s.id === snap.courseId) ?? null
      if (!route && typeof h.freewayRoutes === 'function') {
        try {
          const fws = await h.freewayRoutes()
          route = fws?.find((r) => r.id === snap.courseId) ?? null
        } catch {}
      }
      if (route && typeof h.layRace === 'function') {
        const town = sprints.some((s) => s.id === route.id)
        const laid = await h.layRace(route, town).catch(() => null)
        if (laid?.line && laid?.legs) {
          const stops = []
          let acc = 0
          for (const leg of laid.legs) {
            acc += leg.metres ?? 0
            stops.push(acc)
          }
          if (!stops.length) stops.push(laid.line.len)
          const gatePts = stops.map((s) => {
            const p = lineAt(laid.line, s)
            return [p.x, p.z]
          })
          raceCourse = { line: laid.line, stops, gatePts }
          race.configureCourse({ totalGates: stops.length, courseMetres: laid.line.len })
          return raceCourse
        }
      }
    }
    // Custom point-to-point / multi-checkpoint pin route!
    if (Array.isArray(snap.pts) && snap.pts.length >= 2) {
      const legs = []
      if (typeof h.planLeg === 'function') {
        for (let i = 0; i < snap.pts.length - 1; i++) {
          const leg = await h.planLeg(snap.pts[i], snap.pts[i + 1]).catch(() => null)
          if (leg?.points?.length >= 4) legs.push(leg)
        }
      }
      const line = legs.length
        ? join(legs)
        : join([{ points: snap.pts.flat() }])
      const stops = []
      if (legs.length === snap.pts.length - 1) {
        let acc = 0
        for (const leg of legs) {
          acc += leg.metres ?? 0
          stops.push(acc)
        }
      } else {
        for (let i = 1; i < snap.pts.length; i++) {
          const loc = locate(line, snap.pts[i][0], snap.pts[i][1])
          stops.push(max(loc.s, (stops.at(-1) ?? 0) + 20))
        }
      }
      const gatePts = snap.pts.slice(1)
      raceCourse = { line, stops, gatePts }
      race.configureCourse({ totalGates: stops.length, courseMetres: line.len })
      return raceCourse
    }
    return null
  }

  async function placeOnRaceGrid(snap) {
    if (!raceCourse?.line || !snap?.grid?.length) return
    const slot = gridSlotOf(snap.grid, meId())
    if (!slot) return
    const s0 = min(max(24, slot.backMetres + 18), max(12, raceCourse.line.len * 0.25))
    const myS = max(4, s0 - slot.backMetres)
    const p = lineAt(raceCourse.line, myS, slot.laneOff)
    if (typeof h.arrive === 'function' && hypot(p.x - car.x, p.z - car.z) > 120) {
      await h.arrive(p.x, p.z, (p.h * 180) / PI)
    }
    Object.assign(car, { x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, w: 0, speed: 0 })
    car.y = city?.roadAlong?.(p.x, p.z, p.h, 12)?.y ?? h.ground?.(p.x, p.z) ?? car.y
    h.netplay?.moved?.()
  }

  // ---- Host Race Panel (Preset Sprints + Freeways + Custom Pins) -----------------------------------
  let hostDraft = { pot: 1000, heat: false, contact: true }

  function openHostRacePanel(initialCustomPts = null) {
    if (!h.online?.active) { say('Go online (U) to host a multiplayer race', 3); return }
    if (isBusy()) { say('Finish your current activity before hosting a race', 3); return }
    const actions = el('div', 'rw-actions')
    actions.append(button('Back', () => h.closePanel?.(), 'rw-main'))

    const col = el('div', 'rw-settings mp-race-host-col')
    const optBox = el('div', 'rw-group')
    optBox.append(el('h3', '', 'Race Settings'))
    const pots = [0, 1000, 2500]
    optBox.append(
      button(`Entry Pot: ${hostDraft.pot ? money(hostDraft.pot) : 'Friendly (R0)'}`, () => {
        hostDraft.pot = pots[(pots.indexOf(hostDraft.pot) + 1) % pots.length]
        openHostRacePanel(initialCustomPts)
      }),
      button(`Car Contact: ${hostDraft.contact ? 'On (Rubs & Shunts)' : 'Ghost (No Contact)'}`, () => {
        hostDraft.contact = !hostDraft.contact
        openHostRacePanel(initialCustomPts)
      }),
      button(`KSS Police Heat: ${hostDraft.heat ? 'On' : 'Off'}`, () => {
        hostDraft.heat = !hostDraft.heat
        openHostRacePanel(initialCustomPts)
      }),
    )
    col.append(optBox)

    const ptsToUse = Array.isArray(initialCustomPts) && initialCustomPts.length >= 2 ? initialCustomPts : customPins.length >= 2 ? customPins : null
    if (ptsToUse) {
      const custBox = el('div', 'rw-group')
      custBox.append(
        el('h3', '', `Custom Map Pin Course (${ptsToUse.length - 1} checkpoints)`),
        button('Launch Custom Pin Race', () => {
          const pts = ptsToUse.slice(0, 8)
          customPins = []
          h.closePanel?.()
          hostRace({ name: `Custom Run (${pts.length - 1} pts)`, pts })
        }, 'rw-main'),
        button('Clear Custom Pins', () => { customPins = []; openHostRacePanel(null) }),
      )
      col.append(custBox)
    }

    const listBox = el('div', 'rw-group')
    listBox.append(
      el('h3', '', 'Gauteng City Sprints'),
      el('p', '', 'Or open the Tab Map (Tab) → "MP Race Pin" to drop custom checkpoints anywhere in Gauteng!'),
    )
    for (const c of sprints) {
      const b = button('', () => {
        h.closePanel?.()
        hostRace({ name: c.name, courseId: c.id })
      })
      b.append(
        el('strong', '', `${c.name} · ${c.city}`),
        el('small', '', `${(c.metres / 1000).toFixed(1)} km · ${c.gates.length - 1} gates`),
        tags([['pay', hostDraft.pot ? `Pot +${money(hostDraft.pot)}` : 'Friendly']]),
      )
      listBox.append(b)
    }
    col.append(listBox)

    h.panel('Host Multiplayer Race', [actions, col])
  }

  function hostRace({ name, courseId = null, pts = null } = {}) {
    const res = race.host({
      me: meId(),
      name,
      courseId,
      pts,
      pot: hostDraft.pot,
      contact: hostDraft.contact,
      heat: hostDraft.heat,
      vIdx: h.build?.vehicle ?? 0,
      map: mapStamp(),
    })
    if (!res.ok) {
      say(res.error === 'busy' ? 'Already in a race' : 'Could not host race', 3)
      return false
    }
    emit(res.event)
    social()?.systemNotice?.(`Hosted MP Race: ${res.race.name} (20 s lobby)`, 'gold')
    say(`Hosted "${res.race.name}"! Waiting 20 s for drivers to join…`, 4)
    void layoutRaceCourse(res.race)
    return true
  }

  function joinRaceLobby(raceId) {
    if (isBusy()) { say('Finish your current activity before joining a race', 3); return false }
    const res = race.join(raceId, { me: meId(), ready: true, vIdx: h.build?.vehicle ?? 0, map: mapStamp() })
    if (!res.ok) { say('Race lobby is closed or full', 3); return false }
    emit(res.event)
    social()?.systemNotice?.(`Joined MP Race: ${res.race.name}`, 'gold')
    say(`Joined "${res.race.name}" — staging soon!`, 3.5)
    void layoutRaceCourse(res.race)
    return true
  }

  // ---- Kasi Crown Launch / Join --------------------------------------------------------------------
  function startCrownMatch() {
    if (!h.online?.active) { say('Go online (U) to start Kasi Crown', 3); return false }
    if (isBusy()) { say('Finish your current run before starting Kasi Crown', 3); return false }
    const road = city?.nearestRoad?.(car.x, car.z, 60)
    const ax = road?.x ?? car.x
    const az = road?.z ?? car.z
    const res = crown.start({ me: meId(), x: ax, z: az, r: CROWN_DEFAULT_RADIUS, durS: CROWN_DEFAULT_DUR_S, map: mapStamp() })
    if (!res.ok) return false
    emit(res.event)
    h.playToneFX?.('streak')
    social()?.systemNotice?.('KASI CROWN started! Grab the Golden Crown!', 'gold')
    h.showCallout?.('KASI CROWN LIVE!', 'Grab the Golden Crown & hold it to score!', 'gold', 2.8)
    return true
  }

  async function joinCrownMatch(matchId, warpNear = false) {
    if (isBusy()) { say('Finish your current run before joining Kasi Crown', 3); return false }
    const res = crown.join(matchId, { me: meId(), map: mapStamp() })
    if (!res.ok) { say('Kasi Crown match has ended', 2.5); return false }
    emit(res.event)
    social()?.systemNotice?.('Joined Kasi Crown!', 'gold')
    if (warpNear && res.match?.arena) {
      const a = res.match.arena
      if (hypot(a.x - car.x, a.z - car.z) > 260) {
        const ok = await h.trailer?.('Kasi Crown Arena', a.x + 90, a.z + 90)
        if (ok) h.netplay?.moved?.()
      }
    }
    return true
  }

  function leaveCrown() {
    crown.leave()
    crownMesh?.hide()
    clearGoal()
    say('Left Kasi Crown', 2.2)
  }

  // ---- Flash/Hoot-to-Duel Challenge ----------------------------------------------------------------
  function challengePeer(peerId, forcedMode = null, stake = 1000) {
    if (!h.online?.active || isBusy()) return false
    const target = getPeer(peerId)
    if (!target) return false
    const mode = forcedMode ?? ((abs(car.speed ?? 0) < 4.5 && abs(target.speed ?? 0) < 4.5) ? 'drag' : 'outrun')
    const res = duel.request({
      me: meId(),
      to: peerId,
      mode,
      stake,
      car,
      walletCash: h.wallet?.cash ?? 0,
      map: mapStamp(),
    })
    if (!res.ok) {
      if (res.error === 'cooldown') say(`Wait ${Math.ceil((res.waitMs || 0) / 1000)} s before challenging again`, 2)
      return false
    }
    emit(res.event)
    const who = target.name || streetName(peerId)
    say(`Challenged ${who} to a ${mode === 'drag' ? '400 m Drag' : 'Outrun'} (${res.event.stake ? money(res.event.stake) : 'Friendly'})!`, 3.5, { key: 'mp-duel' })
    return true
  }

  // ---- Race / Duel / Crown Podium Results Helpers --------------------------------------------------
  function showRacePodium(results) {
    ensureRaceMarks()?.gate(null)
    ensureRaceMarks()?.arrows(null)
    clearGoal()
    if (results.cash > 0) h.pay?.(results.cash, `MP Race · ${results.name}`, 'races')
    if (results.myPlace === 1 && results.fieldSize >= 2) {
      h.deeds?.add?.('mp-race-won', 1)
      h.playToneFX?.('streak')
    }
    const list = el('div', 'rw-group mp-podium')
    list.append(el('h3', '', `${results.name} — Podium`))
    for (const row of results.standings) {
      const who = row.id === meId() ? 'You' : streetName(row.id)
      const timeStr = row.dnf ? 'DNF' : `${row.finishTime?.toFixed(2) ?? '—'} s${row.gapS ? ` (+${row.gapS.toFixed(2)} s)` : ''}`
      list.append(el('p', row.id === meId() ? 'is-me' : '', `#${row.place}  ${who}  ·  ${timeStr}`))
    }
    if (results.cash > 0) list.append(el('p', 'mp-payout', `Payout: +${money(results.cash)}`))
    h.showCallout?.(
      results.dnf ? 'RACE DNF' : results.myPlace === 1 ? 'MP RACE WINNER!' : `FINISHED #${results.myPlace} / ${results.fieldSize}`,
      results.cash > 0 ? `+${money(results.cash)}` : results.name,
      results.myPlace === 1 ? 'gold' : 'mint',
      3.5,
    )
    if (h.panel && h.$?.('panel')?.hidden && (h.chase?.heat ?? 0) <= 0) {
      h.panel(`MP Race · ${results.name}`, [list, button('Back to the streets', () => { race.clearFinished(); h.closePanel?.() }, 'rw-main')])
    } else {
      race.clearFinished()
    }
  }

  function handleDuelNews(news) {
    for (const n of news) {
      if (n.type === 'send') {
        emit(n.event)
      } else if (n.type === 'invite') {
        const who = streetName(n.invite.from)
        const modeLbl = n.invite.mode === 'drag' ? '400 m Drag' : 'Outrun (250 m gap)'
        const altMode = n.invite.mode === 'drag' ? 'outrun' : 'drag'
        const altLbl = altMode === 'drag' ? 'Switch to Drag' : 'Switch to Outrun'
        h.prompts?.ask?.({
          id: 'mp-duel-' + n.invite.id,
          who: `Challenge · ${who}`,
          colour: '#ffce38',
          text: `${who} flashed you for a ${modeLbl}!${n.invite.stake ? ` Pot: ${money(n.invite.stake)}` : ' Friendly run'}`,
          seconds: 12,
          options: [
            {
              label: `Accept ${n.invite.mode === 'drag' ? 'Drag' : 'Outrun'}`,
              note: n.invite.stake ? money(n.invite.stake) : 'Friendly',
              side: 'hustle',
              fn: () => {
                const r = duel.respond(n.invite.id, { ok: true, me: meId(), walletCash: h.wallet?.cash ?? 0, map: mapStamp() })
                if (r.event) emit(r.event)
                return r.ok ? 'Challenge accepted — get ready!' : 'Too late'
              },
            },
            {
              label: altLbl,
              note: 'Friendly R0',
              side: 'heart',
              fn: () => {
                const r = duel.respond(n.invite.id, { ok: true, mode: altMode, stake: 0, me: meId(), walletCash: h.wallet?.cash ?? 0, map: mapStamp() })
                if (r.event) emit(r.event)
                return r.ok ? `Countered with ${altMode}!` : 'Too late'
              },
            },
            {
              label: 'Decline',
              fn: () => {
                const r = duel.respond(n.invite.id, { ok: false, me: meId(), map: mapStamp() })
                if (r.event) emit(r.event)
                return ''
              },
            },
          ],
          pass: () => {
            const r = duel.respond(n.invite.id, { ok: false, me: meId(), map: mapStamp() })
            if (r.event) emit(r.event)
          },
        })
      } else if (n.type === 'declined') {
        say(`${streetName(n.rival)} declined the challenge`, 2.5, { key: 'mp-duel' })
      } else if (n.type === 'go') {
        h.playToneFX?.('beep', 0.4)
        say(`P2P ${n.duel.mode === 'drag' ? '400 m Drag' : 'Outrun'} — countdown!`, 2.5, { key: 'mp-duel' })
      } else if (n.type === 'started') {
        h.playToneFX?.('go')
        h.showCallout?.(n.mode === 'drag' ? 'DRAG — GO!' : 'OUTRUN — GO!', n.mode === 'drag' ? '400 m flat out!' : 'Pull 250 m clear to win!', 'gold', 2.0)
      } else if (n.type === 'lead-change') {
        h.showCallout?.(n.leader === 'player' ? 'YOU LEAD!' : 'RIVAL LEADS!', n.leader === 'player' ? 'Call the route!' : 'Reel them back in!', n.leader === 'player' ? 'mint' : 'gold', 1.6)
      } else if (n.type === 'heat-upgrade') {
        h.showCallout?.('HEAT OUTRUN ×1.75!', 'KSS joined the battle!', 'fire', 2.2)
      } else if (n.type === 'end') {
        if (n.event) emit(n.event)
        clearGoal()
        const who = streetName(n.rival)
        if (n.outcome === 'won') {
          if (n.cash > 0) h.pay?.(n.cash, `P2P ${n.mode} vs ${who}`, 'races')
          h.deeds?.add?.('mp-duel-won', 1)
          h.deeds?.top?.('mp-duel-streak', n.streak)
          h.guild?.progressGoal?.('duels', 1)
          h.playToneFX?.('streak')
          const marginTxt = n.margin !== null ? ` by ${n.margin.toFixed(2)} s` : ''
          h.showCallout?.(`DUEL WON${marginTxt}!`, `${n.cash > 0 ? `+${money(n.cash)} · ` : ''}Streak ×${n.streak} · Flash ] for rematch`, 'mint', 3.4)
          social()?.systemNotice?.(`Beat ${who} in P2P ${n.mode}${marginTxt} (Streak ×${n.streak})`, 'mint')
        } else if (n.outcome === 'lost') {
          if (n.cash < 0) h.charge?.(-n.cash, `P2P ${n.mode} vs ${who}`, 'stakes')
          h.showCallout?.('DUEL LOST', `${who} took it · Flash ] for rematch`, 'fire', 3.0)
        } else {
          h.showCallout?.('DUEL DRAW', `Dead heat with ${who}`, 'gold', 2.6)
        }
      }
    }
  }

  function handleRaceNews(news) {
    for (const n of news) {
      if (n.type === 'send') {
        emit(n.event)
      } else if (n.type === 'hosted') {
        const who = streetName(n.lobby.host)
        social()?.systemNotice?.(`${who} hosted MP Race: ${n.lobby.name}`, 'gold')
        if (!isBusy()) {
          h.prompts?.ask?.({
            id: 'mp-race-' + n.lobby.id,
            who: `MP Race · ${who}`,
            colour: '#ffce38',
            text: `${n.lobby.name} · ${n.lobby.count} driver${n.lobby.count === 1 ? '' : 's'} · starts in ${n.lobby.waitLeft}s`,
            seconds: min(16, max(5, n.lobby.waitLeft)),
            options: [
              { label: 'Join & Grid Up', note: n.lobby.pot ? money(n.lobby.pot) : 'Friendly', side: 'hustle', fn: () => (joinRaceLobby(n.lobby.id) ? 'Joined!' : 'Closed') },
              { label: 'Pass', fn: () => '' },
            ],
          })
        }
      } else if (n.type === 'joined') {
        if (race.active?.id === n.id) say(`${streetName(n.peerId)} joined the race (${n.count} drivers)`, 2.5, { key: 'mp-race' })
      } else if (n.type === 'host-migrated') {
        say(`Host disconnected — ${n.host === meId() ? 'you are' : streetName(n.host) + ' is'} now Race Coordinator`, 3)
      } else if (n.type === 'go') {
        lastCountdownNum = -1
        void (async () => {
          if (!raceCourse) await layoutRaceCourse(n.race)
          await placeOnRaceGrid(n.race)
          if (raceCourse?.line) ensureRaceMarks()?.gate(raceCourse.line, raceCourse.stops[0], raceCourse.stops.length === 1)
        })()
        h.showCallout?.('ON THE GRID!', `${n.race.name} · ${n.race.grid.length} drivers`, 'gold', 2.2)
      } else if (n.type === 'started') {
        h.playToneFX?.('go')
        h.showCallout?.('GO! GO! GO!', n.name, 'mint', 1.8)
      } else if (n.type === 'gate') {
        h.playToneFX?.('beep', 0.35)
        if (raceCourse?.line && n.gate < raceCourse.stops.length) {
          ensureRaceMarks()?.gate(raceCourse.line, raceCourse.stops[n.gate], n.gate === raceCourse.stops.length - 1)
        }
      } else if (n.type === 'my-finish') {
        ensureRaceMarks()?.gate(null)
        h.playToneFX?.('streak')
        say(`Finished in ${n.time.toFixed(2)} s! Waiting for remaining drivers…`, 3.5)
      } else if (n.type === 'finished') {
        if (n.witnessEvent) emit(n.witnessEvent)
        showRacePodium(n.results)
      }
    }
  }

  function handleCrownNews(news) {
    for (const n of news) {
      if (n.type === 'send') {
        emit(n.event)
      } else if (n.type === 'announced') {
        const who = streetName(n.match.host)
        social()?.systemNotice?.(`${who} started Kasi Crown (${fmtSec(n.match.durS)})!`, 'gold')
        if (!isBusy()) {
          h.prompts?.ask?.({
            id: 'mp-crown-' + n.match.id,
            who: `Kasi Crown · ${who}`,
            colour: '#ffcf3a',
            text: `Room-wide Golden Crown brawl (${fmtSec(n.match.durS)})! Grab & hold to win up to R12 000!`,
            seconds: 15,
            options: [
              { label: 'Join & Warp Near', side: 'hustle', fn: () => { void joinCrownMatch(n.match.id, true); return 'Joining Kasi Crown!' } },
              { label: 'Join from Here', side: 'heart', fn: () => { void joinCrownMatch(n.match.id, false); return 'Joined Kasi Crown!' } },
              { label: 'Spectate / Pass', fn: () => '' },
            ],
          })
        }
      } else if (n.type === 'claimed') {
        const who = n.holder === meId() ? 'YOU' : streetName(n.holder)
        h.playToneFX?.('streak')
        h.showCallout?.(`${who} CLAIMED THE CROWN!`, n.holder === meId() ? 'Keep moving (>40 km/h) for +15 pts/s!' : 'Hunt & shunt them to steal it!', 'gold', 2.4)
      } else if (n.type === 'stolen') {
        const taker = n.holder === meId() ? 'YOU' : streetName(n.holder)
        const prev = n.prev === meId() ? 'you' : streetName(n.prev)
        h.playToneFX?.(n.holder === meId() ? 'streak' : 'drop')
        h.punch?.(0.25, 0)
        h.showCallout?.('CROWN STOLEN!', `${taker} took the Crown from ${prev}!`, n.holder === meId() ? 'gold' : 'fire', 2.4)
        social()?.systemNotice?.(`${taker} stole the Crown from ${prev}!`, 'gold')
      } else if (n.type === 'dropped') {
        say('The Golden Crown was dropped — race to grab it!', 3, { key: 'mp-crown' })
      } else if (n.type === 'ended') {
        if (n.event) emit(n.event)
        crownMesh?.hide()
        clearGoal()
        const r = n.results
        if (r.cash > 0) h.pay?.(r.cash, 'Kasi Crown', 'races')
        if (r.winner === meId()) {
          h.deeds?.add?.('mp-crown-won', 1)
          h.playToneFX?.('streak')
        }
        const winName = r.winner ? (r.winner === meId() ? 'YOU WIN!' : `${streetName(r.winner)} WINS!`) : 'ROUND OVER'
        h.showCallout?.(`KASI CROWN — ${winName}`, r.cash > 0 ? `#${r.myPlace} · ${r.myPts} pts · +${money(r.cash)}` : `#${r.myPlace} · ${r.myPts} pts`, 'gold', 3.8)
        social()?.systemNotice?.(`Kasi Crown ended: ${winName} (${r.myPts} pts)`, 'gold')
        crown.clearEnded()
      }
    }
  }

  // ---- Register World Events & Peer Contact Listener -----------------------------------------------
  const unsubs = []
  const reg = (type, fn) => {
    const off = h.onWorldEvent?.(type, fn)
    if (typeof off === 'function') unsubs.push(off)
  }
  for (const t of ['mp-duel-req', 'mp-duel-ans', 'mp-duel-go', 'mp-duel-end']) {
    reg(t, (ev, ctx) => handleDuelNews(duel.onEvent(ev, ctx?.from, { me: meId(), car, rttMs: pingOf(ctx?.from), busy: isBusy(), map: mapStamp() })))
  }
  for (const t of ['mp-race-host', 'mp-race-join', 'mp-race-leave', 'mp-race-go', 'mp-race-prog', 'mp-race-fin', 'mp-race-witness']) {
    reg(t, (ev, ctx) => handleRaceNews(race.onEvent(ev, ctx?.from, { me: meId(), rttMs: pingOf(ctx?.from), map: mapStamp() })))
  }
  for (const t of ['mp-crown-start', 'mp-crown-join', 'mp-crown-take', 'mp-crown-score', 'mp-crown-end']) {
    reg(t, (ev, ctx) => handleCrownNews(crown.onEvent(ev, ctx?.from, { me: meId(), map: mapStamp() })))
  }

  // Hook player-to-player collision/shunt callback from netplay.js / mpFx.js for tactile Crown steals!
  const offContact = h.netplay?.onPeerContact?.((contact) => {
    const cSnap = crown.active
    if (!cSnap || cSnap.phase !== 'active' || !contact?.peerId) return
    const p = getPeer(contact.peerId)
    if (!p) return
    if (cSnap.holder === contact.peerId) {
      handleCrownNews(crown.tryTag({ hunterId: meId(), car, peer: p, wasShunt: !!contact.wasShunt, map: mapStamp() }))
    } else if (cSnap.holder === meId()) {
      handleCrownNews(crown.tryTag({ hunterId: contact.peerId, car, peer: p, wasShunt: !!contact.remoteShunt, map: mapStamp() }))
    }
  })
  if (typeof offContact === 'function') unsubs.push(offContact)

  const onMeshMsg = (m) => {
    if (m?.type === 'mesh-left') {
      duel.reset()
      race.reset()
      crown.reset()
      raceCourse = null
      customPins = []
      crownMesh?.hide()
      raceMarks?.gate(null)
      raceMarks?.arrows(null)
      clearGoal()
      return
    }
    if ((m?.type === 'mesh-leave' || m?.type === 'mesh-kicked') && typeof m.id === 'string') {
      handleDuelNews(duel.onPeerLeave(m.id, { map: mapStamp() }))
      handleRaceNews(race.onPeerLeave(m.id, { map: mapStamp() }))
      handleCrownNews(crown.onPeerLeave(m.id, { map: mapStamp() }))
    }
  }
  h.online?.on?.(onMeshMsg)

  // ---- Per-Frame Update & HUD Rendering ------------------------------------------------------------
  function updateHud(peers) {
    const rSnap = race.active
    if (rSnap && rSnap.phase !== 'finished') {
      goalOwned = true
      if (rSnap.phase === 'lobby') {
        h.goal?.({
          title: `MP RACE LOBBY · ${rSnap.participants.length} DRIVERS`,
          text: rSnap.name,
          meta: `Starts in ${rSnap.waitLeft} s${rSnap.coordinator === meId() ? ' · You are host' : ''}`,
          progress: 1 - rSnap.waitLeft / 20,
        })
      } else if (rSnap.phase === 'countdown') {
        const n = Math.ceil(rSnap.countdown)
        if (n !== lastCountdownNum && n > 0 && n <= 3) {
          lastCountdownNum = n
          h.playToneFX?.('beep', 0.35)
        }
        h.goal?.({
          title: `MP RACE · ${rSnap.name}`,
          text: n > 0 ? `GET READY · ${n}` : 'GO!',
          meta: `${rSnap.grid.length} drivers on grid`,
          progress: 1 - rSnap.countdown / 3.5,
        })
      } else if (rSnap.phase === 'racing') {
        const board = rSnap.standings
        const mine = board.find((x) => x.id === meId())
        const top3 = board.slice(0, 3).map((x) => `${x.place}. ${x.id === meId() ? 'You' : streetName(x.id)}`).join('  ·  ')
        h.goal?.({
          title: `MP RACE · ${mine ? `#${mine.place} / ${board.length}` : ''}`,
          text: `${rSnap.name} · Gate ${min(rSnap.totalGates, (mine?.gate ?? 0) + 1)} / ${rSnap.totalGates}`,
          meta: `${rSnap.elapsed.toFixed(1)} s · ${top3}`,
          progress: rSnap.totalGates > 0 ? (mine?.gate ?? 0) / rSnap.totalGates : 0,
        })
      }
      return
    }

    const dSnap = duel.active
    if (dSnap) {
      goalOwned = true
      const who = streetName(dSnap.rival)
      if (dSnap.phase === 'countdown' || dSnap.phase === 'sync') {
        h.goal?.({
          title: `P2P ${dSnap.mode.toUpperCase()} · ${who}`,
          text: dSnap.phase === 'sync' ? 'SYNCING…' : `READY · ${Math.ceil(dSnap.countdown)}`,
          meta: dSnap.stake ? `Pot ${money(dSnap.stake)}` : 'Friendly',
          progress: 0.5,
        })
      } else if (dSnap.mode === 'outrun') {
        const leadTxt = dSnap.leader === 'player' ? `YOU LEAD +${abs(dSnap.gap)} m` : `${who} LEADS -${abs(dSnap.gap)} m`
        h.goal?.({
          title: `P2P OUTRUN · ${who}`,
          text: `${leadTxt} / ${dSnap.winGap} m`,
          meta: `${dSnap.stake ? money(dSnap.stake) : 'Friendly'}${dSnap.heatBonus ? ' · HEAT ×1.75' : ''}`,
          progress: dSnap.progress,
        })
      } else {
        h.goal?.({
          title: `P2P 400M DRAG · ${who}`,
          text: `${max(0, dSnap.len - dSnap.dist)} m left · ${dSnap.elapsed.toFixed(2)} s`,
          meta: dSnap.stake ? `Pot ${money(dSnap.stake)}` : 'Friendly run',
          progress: dSnap.progress,
        })
      }
      return
    }

    const cSnap = crown.active
    if (cSnap && cSnap.phase === 'active') {
      goalOwned = true
      const holderName = !cSnap.holder ? 'UNCLAIMED — GRAB IT!' : cSnap.isHolding ? 'YOU HOLD THE CROWN!' : `${streetName(cSnap.holder)} HAS THE CROWN`
      const top3 = cSnap.scoreboard.slice(0, 3).map((x) => `${x.place}. ${x.id === meId() ? 'You' : streetName(x.id)} (${x.pts})`).join(' · ')
      const dist = round(hypot(cSnap.crown.x - car.x, cSnap.crown.z - car.z))
      h.goal?.({
        title: `KASI CROWN · ${fmtSec(cSnap.leftS)} LEFT`,
        text: holderName,
        meta: `${cSnap.isHolding ? 'Keep moving >40 km/h!' : `${dist} m away`} · ${top3}`,
        progress: cSnap.durS > 0 ? cSnap.leftS / cSnap.durS : 0,
      })
      return
    }

    clearGoal()
  }

  return {
    duel,
    race,
    crown,
    openHostRacePanel,
    hostRace,
    joinRaceLobby,
    startCrownMatch,
    joinCrownMatch,
    leaveCrown,
    challengePeer,
    // Custom Tab-map pin builder helpers for Phase 2B world.js bigMap() integration.
    addCustomPin(x, z) {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return customPins.length
      if (customPins.length === 0) customPins.push([round(car.x * 10) / 10, round(car.z * 10) / 10])
      if (customPins.length < 6) customPins.push([round(x * 10) / 10, round(z * 10) / 10])
      return customPins.length
    },
    clearCustomPins() { customPins = [] },
    get customPins() { return customPins.map((p) => [...p]) },
    get activeMode() { return activeMode() },
    get busy() { return activeMode() !== null },
    get openLobbies() { return race.openLobbies },
    get offeredCrown() { return crown.offered },
    get crownActive() { return !!(crown.active && crown.active.phase === 'active') },
    contactAllowed() {
      const rSnap = race.active
      if (rSnap && (rSnap.phase === 'countdown' || rSnap.phase === 'racing')) return rSnap.contact !== false
      return true
    },
    badge(id) {
      if (!id) return ''
      const cSnap = crown.active
      if (cSnap && cSnap.phase === 'active' && cSnap.holder === id) return 'CROWN'
      const rSnap = race.active
      if (rSnap && rSnap.phase !== 'finished' && rSnap.participants.includes(id)) return 'RACE'
      const dSnap = duel.active
      if (dSnap && dSnap.rival === id) return 'DUEL'
      return ''
    },
    peerStatuses() {
      const out = new Map()
      const cSnap = crown.active
      if (cSnap && cSnap.phase === 'active') {
        if (cSnap.holder) out.set(cSnap.holder, { label: 'CROWN HOLDER', tone: 'gold' })
        for (const r of cSnap.scoreboard) if (r.id !== cSnap.holder) out.set(r.id, { label: 'Kasi Crown', tone: 'mint' })
      }
      const rSnap = race.active
      if (rSnap && rSnap.phase !== 'finished') {
        for (const id of rSnap.participants) out.set(id, { label: rSnap.phase === 'lobby' ? 'Race Lobby' : 'Racing', tone: 'gold' })
      }
      const dSnap = duel.active
      if (dSnap) out.set(dSnap.rival, { label: 'In Duel', tone: 'fire' })
      return out
    },
    heard(name) {
      if (!h.online?.active) return false
      if (name !== 'brights' && name !== 'hoot') return false
      if (isBusy()) return false
      // Double-or-Nothing brights rematch right after finishing a P2P duel!
      if (name === 'brights' && duel.rematch) {
        return challengePeer(duel.rematch.peerId, duel.rematch.mode, duel.rematch.stake)
      }
      const cand = findChallengeTarget(car, getPeers(), { kind: name, me: meId() })
      if (!cand) return false
      return challengePeer(cand.peer.id, cand.mode, 1000)
    },
    frame(dt) {
      if (!h.online?.active) {
        crownMesh?.hide()
        clearGoal()
        return
      }
      hudClock += dt
      const peers = getPeers()

      // 1. Step P2P Duel
      const dSnap = duel.active
      const rivalPeer = dSnap ? getPeer(dSnap.rival) : null
      if (dSnap?.phase === 'countdown' && dSnap.mode === 'drag') {
        // Hold drag car cleanly on the line during 3-2-1-GO unless player breaks forward!
        car.speed = min(car.speed ?? 0, 4)
      }
      handleDuelNews(duel.frame(dt, {
        car,
        rivalPeer,
        heat: h.chase?.heat ?? 0,
        wrecked: Boolean(h.wreck > 0 || (car.damage ?? 0) >= 1),
        busted: Boolean(h.bust),
        map: mapStamp(),
      }))

      // 2. Step Multiplayer Street Race
      const rSnap = race.active
      let myS = 0
      const liveSByPeer = new Map()
      if (rSnap && rSnap.phase === 'countdown') {
        car.vx = 0; car.vz = 0; car.speed = 0
      } else if (rSnap && rSnap.phase === 'racing' && raceCourse?.line) {
        myS = locate(raceCourse.line, car.x, car.z).s
        for (const p of peers) {
          if (rSnap.grid.includes(p.id) && Number.isFinite(p.x) && Number.isFinite(p.z)) {
            liveSByPeer.set(p.id, locate(raceCourse.line, p.x, p.z).s)
          }
        }
        const mine = rSnap.standings.find((x) => x.id === meId())
        const nextGateIdx = mine?.gate ?? 0
        if (nextGateIdx < raceCourse.gatePts.length) {
          const [gx, gz] = raceCourse.gatePts[nextGateIdx]
          const distToGate = hypot(car.x - gx, car.z - gz)
          if (distToGate <= RACE_GATE_RADIUS || myS >= (raceCourse.stops[nextGateIdx] ?? Infinity) - 4) {
            handleRaceNews(race.passGate({ s: myS, distToGate: min(distToGate, RACE_GATE_RADIUS), map: mapStamp() }))
          }
        }
      }
      handleRaceNews(race.frame(dt, { myS, liveSByPeer, map: mapStamp() }))

      // 3. Step Kasi Crown & update zero-alloc 3D Golden Crown visual
      handleCrownNews(crown.frame(dt, {
        car,
        peers,
        wrecked: Boolean(h.wreck > 0 || (car.damage ?? 0) >= 1),
        busted: Boolean(h.bust),
        shunting: Boolean(h.shuntCombat?.state?.active),
        map: mapStamp(),
      }))
      const cSnap = crown.active
      if (cSnap && cSnap.phase === 'active') {
        const cm = ensureCrownMesh()
        if (cm) {
          const cx = cSnap.isHolding ? car.x : cSnap.crown.x
          const cz = cSnap.isHolding ? car.z : cSnap.crown.z
          const cy = cSnap.isHolding ? (car.y ?? 0) : (getPeer(cSnap.holder)?.y ?? h.ground?.(cx, cz) ?? 0)
          cm.update(cx, cy, cz, h.now ?? hudClock, !cSnap.isHolding)
        }
      } else {
        crownMesh?.hide()
      }

      updateHud(peers)
    },
    marks() {
      if (!h.online?.active) return []
      const out = []
      const cSnap = crown.active
      if (cSnap && cSnap.phase === 'active') {
        out.push({ x: cSnap.crown.x, z: cSnap.crown.z, colour: '#ffd13b', r: 7.5, edge: true })
      }
      const rSnap = race.active
      if (rSnap && rSnap.phase === 'racing' && raceCourse?.gatePts?.length) {
        const mine = rSnap.standings.find((x) => x.id === meId())
        const gIdx = mine?.gate ?? 0
        if (gIdx < raceCourse.gatePts.length) {
          const [gx, gz] = raceCourse.gatePts[gIdx]
          out.push({ x: gx, z: gz, colour: gIdx === raceCourse.gatePts.length - 1 ? '#ffffff' : '#ffce38', r: 7, edge: true })
        }
      }
      const dSnap = duel.active
      if (dSnap && dSnap.mode === 'drag') {
        const fx = dSnap.origin.x + sin(dSnap.origin.h) * dSnap.len
        const fz = dSnap.origin.z - cos(dSnap.origin.h) * dSnap.len
        out.push({ x: fx, z: fz, colour: '#ffce38', r: 7, edge: true })
      }
      return out
    },
    radar(g, { scale }) {
      const cSnap = crown.active
      if (!h.online?.active || !cSnap || cSnap.phase !== 'active') return
      g.save()
      g.strokeStyle = 'rgba(255, 209, 59, 0.72)'
      g.lineWidth = max(2, 2.5 / scale)
      g.setLineDash([12 / scale, 8 / scale])
      g.beginPath()
      g.arc(cSnap.arena.x, cSnap.arena.z, cSnap.arena.r, 0, 2 * PI)
      g.stroke()
      g.restore()
    },
    map(g, { X, Y, k }) {
      if (!h.online?.active) return
      const cSnap = crown.active
      if (cSnap && cSnap.phase === 'active') {
        g.save()
        g.strokeStyle = '#ffd13b'
        g.lineWidth = 2.5
        g.beginPath()
        g.arc(X(cSnap.arena.x), Y(-cSnap.arena.z), cSnap.arena.r * k, 0, 2 * PI)
        g.stroke()
        g.restore()
      }
      if (customPins.length) {
        g.save()
        g.strokeStyle = '#ffce38'
        g.fillStyle = '#ffce38'
        g.lineWidth = 2.5
        g.beginPath()
        customPins.forEach(([px, pz], i) => {
          const x = X(px), y = Y(-pz)
          if (i === 0) g.moveTo(x, y)
          else g.lineTo(x, y)
        })
        g.stroke()
        customPins.forEach(([px, pz]) => {
          g.beginPath()
          g.arc(X(px), Y(-pz), 5, 0, 2 * PI)
          g.fill()
        })
        g.restore()
      }
    },
    dispose() {
      for (const off of unsubs) try { off() } catch {}
      h.online?.off?.(onMeshMsg)
      crownMesh?.dispose()
      crownMesh = null
      raceMarks?.dispose()
      raceMarks = null
      clearGoal()
      duel.reset()
      race.reset()
      crown.reset()
    },
  }
}
