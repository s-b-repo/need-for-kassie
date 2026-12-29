// Multiplayer Social, Online Hub, Live Player Roster, Warp-to-Friend, Quick-Chat / Short Text
// Feed, Convoy & Co-op Spin Meet world glue plugin (features.js).
//
// Zero untrusted innerHTML: all peer names, tags, chat text, and room codes render strictly via
// .textContent / safe DOM builders and pass through mpProtocol.js + moderation.js.

import { buildRoster, createMpChat, createWarpGuard, QUICK_CHATS, WARP_SHORT_CD_MS } from './mpSocial.js'
import { CONVOY_BONUS_MULT, createMpConvoy, createMpSpinMeet } from './mpConvoy.js'
import { isReliableType, sanitizeText } from './mpProtocol.js'
import { parseJoinTarget, transportBadge } from './mpLobby.js'
import { letterOf } from './raceclass.js'
import { streetName } from './taal.js'

const { hypot, max, round } = Math

export function createMpSocialLife(h) {
  if (h.mission) return null
  const { car, el, button, say, money } = h
  const chat = createMpChat({ mod: h.mod, nameOf: streetName })
  const warpGuard = createWarpGuard()
  const convoy = createMpConvoy()
  const spinMeet = createMpSpinMeet()

  const guildTags = new Map() // peerId -> tag
  const chatPins = [] // [{ x, z, colour, label, until }]
  let trackingPeer = null // live GPS tracking target peerId
  let gpsSyncIn = 0
  let hubOpen = false
  let chatOpen = false
  let chatFocused = false
  let chatIdleLeft = 0
  let feedRefreshIn = 0
  let lastConvoyBadge = ''
  const localEchoSkip = new Map() // key -> expiresAt ms (dedups bridge self-echo)

  const meId = () => h.netplay?.me ?? null
  const mapStamp = () => h.online?.mapStamp ?? null
  const getPeers = () => h.netplay?.peers?.() ?? []
  const getPeer = (id) => h.netplay?.peer?.(id) ?? getPeers().find((p) => p.id === id) ?? null
  const arena = () => h.features?.get?.('mparena') ?? null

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

  function isCalmForWarp() {
    const ar = arena()
    return Boolean(
      h.running && !h.paused && !h.travelling && !h.job && !h.mission &&
      !h.bust && !(h.wreck > 0) && (h.chase?.heat ?? 0) <= 0 && !ar?.busy,
    )
  }

  // ---- Compact Quick-Chat Strip & Fading Chat Feed Overlay (safe DOM, zero innerHTML) --------------
  let overlay = null
  let feedBox = null
  let stripBox = null
  let textInput = null
  let convoyPill = null

  function ensureOverlay() {
    if (overlay || !h.root || !globalThis.document?.createElement) return overlay
    overlay = el('div', 'mp-social-overlay')

    convoyPill = el('div', 'mp-convoy-pill')
    convoyPill.hidden = true

    feedBox = el('div', 'mp-chat-feed')
    feedBox.setAttribute('aria-live', 'polite')

    stripBox = el('div', 'mp-chat-strip')
    stripBox.hidden = true

    const quickRow = el('div', 'mp-quick-row')
    QUICK_CHATS.forEach((item, idx) => {
      const b = button('', () => sendQuickChat(idx), `mp-quick-btn tone-${item.tone}`)
      b.append(el('kbd', '', String(idx + 1)), el('span', '', item.label))
      b.title = item.desc
      quickRow.append(b)
    })

    const formRow = el('div', 'mp-chat-input-row')
    textInput = el('input', 'mp-chat-input')
    textInput.type = 'text'
    textInput.maxLength = 80
    textInput.placeholder = 'Short message (Enter to send, Esc closes)…'
    textInput.setAttribute('aria-label', 'Online chat message')
    textInput.addEventListener('focus', () => { chatFocused = true; chatIdleLeft = 18 })
    textInput.addEventListener('blur', () => { chatFocused = false })
    textInput.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (e.code === 'Enter') {
        e.preventDefault()
        sendCustomText(textInput.value)
        textInput.value = ''
        textInput.blur()
        closeChat()
      } else if (e.code === 'Escape') {
        e.preventDefault()
        textInput.blur()
        closeChat()
      }
    })
    const sendBtn = button('Send', () => {
      sendCustomText(textInput.value)
      textInput.value = ''
      textInput.blur()
      closeChat()
    }, 'mp-send-btn')
    const closeBtn = button('×', () => closeChat(), 'mp-close-btn')
    closeBtn.setAttribute('aria-label', 'Close quick chat')
    formRow.append(textInput, sendBtn, closeBtn)

    stripBox.append(quickRow, formRow)
    overlay.append(convoyPill, feedBox, stripBox)
    h.root.append(overlay)
    return overlay
  }

  function renderFeed() {
    if (!feedBox) return
    const items = h.online?.active ? chat.recent(4, { activeOnly: !chatOpen }) : []
    feedBox.hidden = !items.length
    if (!items.length) return
    feedBox.replaceChildren(...items.map((m) => {
      const line = el('div', `mp-chat-line tone-${m.tone}${m.system ? ' is-sys' : ''}`)
      const who = el('b', '', m.name)
      const msg = el('span', '', m.text)
      line.append(who, msg)
      return line
    }))
  }

  function openChat() {
    if (!h.online?.active) return false
    ensureOverlay()
    chatOpen = true
    chatIdleLeft = 10
    if (stripBox) stripBox.hidden = false
    renderFeed()
    return true
  }

  function closeChat() {
    chatOpen = false
    chatFocused = false
    if (textInput) textInput.blur()
    if (stripBox) stripBox.hidden = true
    renderFeed()
  }

  function toggleChat() {
    if (!h.online?.active) return false
    if (chatOpen) closeChat()
    else openChat()
    return true
  }

  function sendQuickChat(idx) {
    if (!h.online?.active) return false
    const res = chat.sendQuick(idx, { car, map: mapStamp(), me: meId() ?? 'local' })
    if (!res.ok) {
      if (res.error === 'rate-limited') say('Easy on the chat — wait a moment', 1.8, { key: 'mp-chat' })
      return false
    }
    emit(res.event)
    const echoKey = 'q:' + res.preset.q
    localEchoSkip.set(echoKey, Date.now() + 2500)
    chat.receive(res.event, meId() ?? 'local', { me: meId() ?? 'local' })
    h.playToneFX?.('beep', 0.2)
    closeChat()
    renderFeed()
    return true
  }

  function sendCustomText(raw) {
    if (!h.online?.active) return false
    const res = chat.sendText(raw, { car, map: mapStamp(), me: meId() ?? 'local' })
    if (!res.ok) {
      if (res.error === 'rate-limited') say('Wait a moment before sending again', 1.8, { key: 'mp-chat' })
      else if (res.error === 'duplicate') say('Already said that', 1.5, { key: 'mp-chat' })
      return false
    }
    emit(res.event)
    localEchoSkip.set('t:' + res.text, Date.now() + 2500)
    chat.receive(res.event, meId() ?? 'local', { me: meId() ?? 'local' })
    renderFeed()
    return true
  }

  function systemNotice(text, tone = 'gold') {
    chat.system(text, tone)
    ensureOverlay()
    renderFeed()
  }

  // ---- Warp-to-Friend (anti-cheat aligned: 4.5 s <= 400 m, 61 s > 400 m + netplay.moved()) ---------
  async function warpToPeer(peerId) {
    const target = getPeer(peerId)
    if (!target) {
      say('Driver is no longer reachable', 2.5, { key: 'mp-warp' })
      return false
    }
    const check = warpGuard.check({
      car,
      target,
      busy: !isCalmForWarp(),
      heat: h.chase?.heat ?? 0,
      online: !!h.online?.active,
    })
    if (!check.ok) {
      const waitS = Math.ceil((check.waitMs || 0) / 1000)
      const msg = check.reason === 'chase'
        ? 'Shake KSS before warping to a friend'
        : check.reason === 'busy'
          ? 'Finish your current run before warping'
          : check.reason === 'long-cooldown'
            ? `Long-range warp ready in ${waitS} s`
            : check.reason === 'cooldown'
              ? `Warp cooling down (${waitS} s)`
              : 'Cannot warp right now'
      say(msg, 3, { key: 'mp-warp' })
      return false
    }
    const label = target.name || streetName(peerId)
    h.closePanel?.()
    hubOpen = false
    const ok = await h.trailer?.(label, check.spot.x, check.spot.z, check.spot.deg)
    if (ok) {
      h.netplay?.moved?.()
      warpGuard.record(check.dist)
      say(`Warped near ${label}`, 2.8, { key: 'mp-warp' })
    }
    return !!ok
  }

  // ---- Online Hub Panel (Room Code, LAN Rooms, Mode Launchers, Live Player Roster) -----------------
  function allStatuses() {
    const map = new Map()
    const ar = arena()
    if (ar?.peerStatuses) {
      for (const [k, v] of ar.peerStatuses()) map.set(k, v)
    }
    for (const s of spinMeet.hotspots()) {
      if (!map.has(s.id)) map.set(s.id, { label: 'Spinning!', tone: 'pink' })
    }
    return map
  }

  function openHub() {
    if (!h.panel) return
    hubOpen = true
    closeChat()
    const isOnline = !!h.online?.active
    const peers = getPeers()
    const ar = arena()
    const cSnap = convoy.snapshot()
    const actions = el('div', 'rw-actions')
    actions.append(button('Back', () => { hubOpen = false; h.closePanel?.() }, 'rw-main'))

    if (isOnline) {
      actions.append(
        button('Host Street Race', () => { hubOpen = false; ar?.openHostRacePanel?.() }, 'mp-act-gold'),
        button(ar?.crownActive ? 'Leave Kasi Crown' : 'Start Kasi Crown', () => {
          hubOpen = false
          h.closePanel?.()
          if (ar?.crownActive) ar.leaveCrown()
          else ar?.startCrownMatch?.()
        }, 'mp-act-gold'),
        button(cSnap ? 'Leave Convoy' : 'Form Convoy', () => {
          if (cSnap) {
            const res = convoy.leave({ map: mapStamp() })
            if (res.event) emit(res.event)
            say('Left convoy', 2.5)
          } else {
            convoy.form({ me: meId() ?? 'local' })
            say('Convoy formed — invite friends from the roster!', 3)
          }
          openHub()
        }),
        button('Quick-Chat (Y)', () => { hubOpen = false; h.closePanel?.(); openChat() }),
        button('Go Offline', () => {
          hubOpen = false
          h.closePanel?.()
          h.netplay?.key?.({ code: 'KeyU' })
        }, 'rw-leave'),
      )
    } else {
      actions.append(
        button('Go Online Now', () => {
          hubOpen = false
          h.closePanel?.()
          h.netplay?.key?.({ code: 'KeyU' })
        }, 'rw-main'),
      )
    }

    const col = el('div', 'rw-settings mp-hub-col')

    // 1. Room, Transport Overlay Badge, NetDB & LAN discovery box
    const roomBox = el('div', 'rw-group mp-room-box')
    const roomCode = sanitizeText(String(h.online?.room || ''), 12)
    const lanOnly = !!h.online?.lanOnly
    const onionOnly = !!h.online?.onionOnly
    const i2pOnly = !!h.online?.i2pOnly
    const netdbCount = Number(h.online?.netdbCount) || 0
    const inviteTicket = typeof h.online?.inviteTicket === 'string' ? h.online.inviteTicket : ''
    const ownB32 = typeof (h.online?.ownB32 ?? h.online?.i2pB32) === 'string' ? (h.online?.ownB32 ?? h.online?.i2pB32) : ''
    const tunnelStatus = typeof h.online?.tunnelStatus === 'string' ? h.online.tunnelStatus : 'off'
    const tunnelHint = typeof h.online?.tunnelHint === 'string' ? h.online.tunnelHint : ''
    const badge = transportBadge({
      online: isOnline,
      state: h.online?.state ?? 'offline',
      transport: h.online?.transport ?? null,
      lanOnly,
      onionOnly,
      i2pOnly,
      onionHops: h.online?.onionHops ?? 2,
      tunnelStatus,
      peers: h.online?.peers ?? [],
      members: h.online?.members ?? [],
      i2p: h.online?.i2p ?? null,
      netdbCount,
    })
    const modeSuffix = i2pOnly ? ' · I2P .b32' : onionOnly ? ' · ONION' : lanOnly ? ' · LAN' : tunnelStatus === 'live' ? ' · CF TUNNEL' : ''
    const roomTitle = !isOnline
      ? 'Offline — Solo Gauteng'
      : roomCode
        ? `Room [${roomCode}]${modeSuffix}`
        : `Public Lobby${modeSuffix}`
    roomBox.append(el('h3', '', `${roomTitle} · ${isOnline ? peers.length + 1 : 1} driver${peers.length ? 's' : ''}`))

    const transportRow = el('div', 'mp-lobby-status')
    transportRow.append(
      el('span', `mp-badge-chip tone-${badge.tone}`, badge.label),
      el('span', 'mp-netdb-chip', `NetDB · ${netdbCount} peer${netdbCount === 1 ? '' : 's'}${h.online?.relay ? ' · Relay' : ''}${tunnelStatus === 'live' ? ' · CF Tunnel live' : tunnelStatus === 'starting' ? ' · CF Tunnel starting…' : ''}`),
    )
    roomBox.append(transportRow)
    if (tunnelHint && (tunnelStatus === 'missing-cloudflared' || tunnelStatus === 'error')) {
      roomBox.append(el('small', '', sanitizeText(tunnelHint, 160)))
    }

    const roomControls = el('div', 'mp-btn-row')
    const roomInput = el('input', 'mp-room-input')
    roomInput.placeholder = 'Room code, nfk1: ticket, or .b32.i2p'
    roomInput.maxLength = 1200
    roomInput.value = roomCode
    roomControls.append(
      roomInput,
      button('Join Target', () => {
        const parsed = parseJoinTarget(roomInput.value)
        if (parsed.kind === 'invalid') {
          say(parsed.reason || 'Enter a room code, nfk1: ticket, or .b32.i2p', 2.8)
          return
        }
        if (typeof h.online?.joinRoom === 'function') {
          h.online.joinRoom({
            room: parsed.kind === 'room' ? parsed.room : '',
            ticket: parsed.kind === 'ticket' ? parsed.ticket : '',
            b32: parsed.kind === 'b32' ? parsed.b32 : '',
            lanOnly: parsed.kind === 'b32' ? false : lanOnly,
            onionOnly: parsed.kind === 'b32' ? false : onionOnly,
            i2pOnly: parsed.kind === 'b32' ? true : i2pOnly,
          })
        } else {
          h.online?.setRoom?.(parsed.room || '')
          say(parsed.room ? `Room set to ${parsed.room} — reconnect to switch` : 'Switched to public lobby', 3)
        }
        openHub()
      }),
    )
    if (roomCode) {
      roomControls.append(button('Copy Code', () => {
        try { globalThis.navigator?.clipboard?.writeText?.(roomCode); say(`Copied room code ${roomCode}`, 2) }
        catch { say(`Room code: ${roomCode}`, 3) }
      }))
    }
    if (inviteTicket) {
      roomControls.append(button(tunnelStatus === 'live' ? 'Copy Invite Ticket (CF)' : 'Copy Invite Ticket', () => {
        try { globalThis.navigator?.clipboard?.writeText?.(inviteTicket); say('Copied nfk1: Universal Invite Ticket', 2.4) }
        catch { say('Invite ticket ready', 2.4) }
      }))
    }
    if (ownB32) {
      roomControls.append(button('Copy .b32.i2p', () => {
        try { globalThis.navigator?.clipboard?.writeText?.(ownB32); say('Copied your .b32.i2p address', 2.4) }
        catch { say(ownB32, 3.5) }
      }))
    }
    if (isOnline && !lanOnly && !i2pOnly && typeof h.online?.startTunnel === 'function') {
      roomControls.append(button(
        tunnelStatus === 'live' ? 'Stop CF Tunnel' : tunnelStatus === 'starting' ? 'CF Tunnel Starting…' : 'Spin up CF Tunnel',
        () => {
          if (tunnelStatus === 'live') {
            h.online?.stopTunnel?.()
            say('Stopped Cloudflare Quick Tunnel', 2.2)
          } else {
            h.online?.startTunnel?.()
            say('Spinning up Cloudflare Quick Tunnel (port-443 failover)…', 2.8)
          }
          h.schedule?.(() => { if (hubOpen && !h.$?.('panel')?.hidden) openHub() }, 900)
        },
      ))
    }
    if (typeof h.online?.lanScan === 'function') {
      roomControls.append(button('Scan Wi-Fi / LAN', () => {
        h.online.lanScan()
        say('Scanning local Wi-Fi for Gauteng rooms…', 2.2)
        h.schedule?.(() => { if (hubOpen && !h.$?.('panel')?.hidden) openHub() }, 800)
      }))
    }
    roomBox.append(roomControls)

    const lanRooms = Array.isArray(h.online?.lanRooms) ? h.online.lanRooms : []
    if (lanRooms.length) {
      const lanWrap = el('div', 'mp-lan-list')
      lanWrap.append(el('small', '', `Nearby Wi-Fi / LAN Rooms (${lanRooms.length}):`))
      for (const lr of lanRooms.slice(0, 6)) {
        const label = lr.room ? `[${sanitizeText(lr.room, 12)}]` : 'Public LAN'
        const cnt = Number(lr.players) || 1
        lanWrap.append(button(`Join ${label} · ${cnt} online`, () => {
          h.online?.joinRoom?.({ room: lr.room || null, lanOnly: true })
          hubOpen = false
          h.closePanel?.()
        }, 'mp-chip-btn'))
      }
      roomBox.append(lanWrap)
    }
    col.append(roomBox)

    // 2. Active Room Events (Joinable Race Lobbies / Kasi Crown / Live Spin Meets / Convoy)
    const openLobbies = ar?.openLobbies ?? []
    const crownOffer = ar?.offeredCrown ?? null
    const spinSpots = spinMeet.hotspots()
    if (openLobbies.length || crownOffer || cSnap || spinSpots.length) {
      const liveBox = el('div', 'rw-group mp-live-box')
      liveBox.append(el('h3', '', 'Happening Now'))
      for (const l of openLobbies) {
        liveBox.append(button(
          `Join Race: ${l.name} (${l.count} drivers · ${l.waitLeft}s)`,
          () => { hubOpen = false; h.closePanel?.(); ar?.joinRaceLobby?.(l.id) },
          'mp-act-gold',
        ))
      }
      if (crownOffer) {
        liveBox.append(button(
          `Join Kasi Crown (${crownOffer.count} players · ${crownOffer.leftS}s left)`,
          () => { hubOpen = false; h.closePanel?.(); ar?.joinCrownMatch?.(crownOffer.id, true) },
          'mp-act-gold',
        ))
      }
      if (cSnap) {
        const isLeader = cSnap.leader === meId()
        liveBox.append(el('p', '', `Convoy: ${cSnap.name} · ${cSnap.members.length}/8 drivers${cSnap.bonusActive ? ' · +25% CASH ACTIVE' : ''}`))
        if (isLeader) {
          liveBox.append(button('Summon Convoy Here', () => {
            const r = convoy.summonRally({ car, me: meId(), map: mapStamp() })
            if (r.ok) { emit(r.event); say('Convoy rally ping sent!', 2.5) }
            else say(`Rally available in ${Math.ceil((r.waitMs || 0) / 1000)} s`, 2)
          }))
        }
      }
      for (const sp of spinSpots.slice(0, 3)) {
        const who = streetName(sp.id)
        liveBox.append(button(`GPS → Spin Meet (${who})`, () => {
          hubOpen = false
          h.closePanel?.()
          h.setGps?.(`Spin Meet · ${who}`, sp.x, sp.z)
          say(`GPS routed to ${who}'s spin pitch`, 2.8)
        }))
      }
      col.append(liveBox)
    }

    // 3. Live Player Roster
    const rosterBox = el('div', 'rw-group mp-roster-box')
    const roster = isOnline
      ? buildRoster({
        peers,
        car,
        statuses: allStatuses(),
        guildTags,
        convoyMembers: convoy.members,
        carName: (v) => h.FLEET?.[v]?.name ?? 'Car',
        classLetter: (b) => letterOf(b),
        suburbAt: (x, z) => h.suburbAt?.(x, z) ?? 'Gauteng',
        mod: h.mod,
        warpGuard,
        calm: isCalmForWarp(),
        heat: h.chase?.heat ?? 0,
        online: isOnline,
      })
      : []

    rosterBox.append(el('h3', '', `Live Driver Roster (${roster.length})`))
    if (!roster.length) {
      rosterBox.append(el('p', '', isOnline ? 'No other drivers nearby yet — share your room code or scan LAN!' : 'Go online (U) to meet drivers across Gauteng.'))
    } else {
      for (const row of roster) {
        const card = el('div', 'mp-roster-row')
        const head = el('div', 'mp-roster-head')
        const dot = el('i', `mp-dot ${row.quality}`)
        const tag = row.guildTag ? `[${row.guildTag}] ` : ''
        const nameEl = el('strong', '', `${tag}${row.name}`)
        const statusEl = el('span', `mp-badge tone-${row.statusTone}`, row.status)
        head.append(dot, nameEl, statusEl)

        const statusPeer = (Array.isArray(h.online?.peers) ? h.online.peers : []).find((p) => p?.id === row.id)
        const netTag = statusPeer?.i2p ? ' I2P' : statusPeer?.onion ? ' onion' : (statusPeer?.tunnel || statusPeer?.transport === 'cf-tunnel') ? ' CF tunnel' : row.lan ? ' LAN' : row.relayed ? ' relay' : ''
        const meta = el('small', 'mp-roster-meta',
          `${row.carLabel}${row.carClass ? ` (${row.carClass})` : ''} · ${row.district} · ${row.distText}` +
          (row.rtt != null ? ` · ${row.rtt} ms${netTag}` : netTag ? ` ·${netTag}` : ''),
        )

        const btns = el('div', 'mp-roster-acts')
        btns.append(
          button(trackingPeer === row.id ? 'Tracking' : 'GPS', () => {
            trackingPeer = trackingPeer === row.id ? null : row.id
            if (trackingPeer && row.x !== null && row.z !== null) {
              h.setGps?.(row.name, row.x, row.z)
              say(`GPS tracking ${row.name}`, 2.5)
            } else {
              h.clearGps?.()
              say('Stopped tracking driver', 2)
            }
            hubOpen = false
            h.closePanel?.()
          }),
        )

        const warpBtn = button(row.warpWaitS ? `Warp (${row.warpWaitS}s)` : 'Warp', () => { void warpToPeer(row.id) })
        warpBtn.disabled = !row.canWarp
        if (!row.canWarp && row.warpReason) warpBtn.title = row.warpReason
        btns.append(warpBtn)

        btns.append(
          button('Duel', () => {
            hubOpen = false
            h.closePanel?.()
            ar?.challengePeer?.(row.id)
          }),
          button('Race', () => {
            hubOpen = false
            ar?.openHostRacePanel?.()
          }),
          button(row.inConvoy ? 'In Convoy' : 'Convoy', () => {
            const inv = convoy.invite(row.id, { me: meId() ?? 'local', car, map: mapStamp() })
            if (inv.ok) {
              emit(inv.event)
              say(`Convoy invite sent to ${row.name}`, 2.5)
            } else {
              say(inv.error === 'already-member' ? 'Already in your convoy' : 'Convoy full', 2.2)
            }
            openHub()
          }),
          button(row.muted ? 'Unmute' : 'Mute', () => {
            if (row.muted) { h.mod?.unmute?.(row.id); say(`Unmuted ${row.name}`, 2) }
            else { h.mod?.mute?.(row.id, 'roster'); say(`Muted ${row.name}`, 2) }
            openHub()
          }),
          button('Block', () => {
            h.mod?.block?.(row.id, 'roster')
            say(`Blocked ${row.name}`, 2.5)
            openHub()
          }),
        )
        card.append(head, meta, btns)
        rosterBox.append(card)
      }
    }
    col.append(rosterBox)

    h.panel('Online Hub', [actions, col])
    if (h.$?.('panel')) h.$('panel').dataset.menu = 'mp-hub'
  }

  // ---- Incoming World Events -----------------------------------------------------------------------
  function handleChatEvent(ev, ctx) {
    const from = ctx?.from
    if (from && from === meId()) {
      const echoKey = ev?.kind === 'quick' ? 'q:' + ev.q : 't:' + sanitizeText(ev?.text ?? '', 80)
      const exp = localEchoSkip.get(echoKey)
      if (exp && Date.now() <= exp) {
        localEchoSkip.delete(echoKey)
        return
      }
    }
    const res = chat.receive(ev, from, { me: meId() })
    if (!res.ok) return
    ensureOverlay()
    renderFeed()
    const e = res.entry
    if (e.pin && Number.isFinite(e.x) && Number.isFinite(e.z)) {
      chatPins.push({
        x: e.x,
        z: e.z,
        colour: e.tone === 'red' ? '#ff5d5d' : e.tone === 'pink' ? '#ff6b9d' : '#45ffd0',
        label: `${e.name}: ${e.text}`,
        until: (h.now ?? 0) + 30,
      })
      while (chatPins.length > 8) chatPins.shift()
    }
    if (from !== meId()) {
      say(`${e.name}: ${e.text}`, 3.5, { key: 'mp-chat-in' })
    }
  }

  function handleConvoyEvent(ev, ctx) {
    const from = ctx?.from
    const news = convoy.onEvent(ev, from, { me: meId() })
    for (const n of news) {
      if (n.type === 'invite') {
        const who = streetName(n.invite.from)
        systemNotice(`${who} invited you to convoy "${n.invite.name}"`, 'mint')
        h.prompts?.ask?.({
          id: 'mp-convoy-' + n.invite.id,
          who: `Convoy · ${who}`,
          colour: '#45ffd0',
          text: `Roll in "${n.invite.name}" for shared GPS and +25% cruise/hustle cash?`,
          seconds: 14,
          options: [
            {
              label: 'Join Convoy',
              note: '+25% cash',
              side: 'hustle',
              fn: () => {
                const r = convoy.acceptInvite(n.invite.id, { me: meId(), map: mapStamp() })
                if (r.leaveEvent) emit(r.leaveEvent)
                if (r.event) emit(r.event)
                return r.ok ? `Joined ${n.invite.name}!` : 'Invite expired'
              },
            },
            {
              label: 'Decline',
              fn: () => { convoy.declineInvite(n.invite.id); return '' },
            },
          ],
          pass: () => { convoy.declineInvite(n.invite.id) },
        })
      } else if (n.type === 'member-joined') {
        systemNotice(`${streetName(n.peerId)} joined your convoy (${n.count}/8)`, 'mint')
      } else if (n.type === 'member-left') {
        systemNotice(`${streetName(n.peerId)} left the convoy`, 'neutral')
        if (n.promoted && n.leader === meId()) say('You are now the Convoy Leader!', 3.5)
      } else if (n.type === 'gps') {
        h.setGps?.(`Convoy · ${n.gps.label}`, n.gps.x, n.gps.z)
        say(`Convoy GPS → ${n.gps.label}`, 3, { key: 'mp-convoy' })
      } else if (n.type === 'rally') {
        const who = streetName(n.from)
        h.prompts?.ask?.({
          id: 'mp-convoy-rally-' + n.convoyId,
          who: `Convoy Rally · ${who}`,
          colour: '#45ffd0',
          text: `${who} summoned the convoy! Warp to leader or set GPS?`,
          seconds: 12,
          options: [
            { label: 'Warp to Leader', side: 'hustle', fn: () => { void warpToPeer(n.from); return 'Warping…' } },
            { label: 'GPS Route', side: 'heart', fn: () => { h.setGps?.(`Convoy · ${who}`, n.x, n.z); return 'GPS set' } },
            { label: 'Stay here', fn: () => '' },
          ],
        })
      }
    }
  }

  function handleSpinEvent(ev, ctx) {
    spinMeet.onEvent(ev, ctx?.from, { me: meId() })
  }

  function handleGuildSync(ev, ctx) {
    if (ctx?.from && typeof ev?.tag === 'string' && ev.tag) {
      guildTags.set(ctx.from, sanitizeText(ev.tag, 5))
    }
  }

  const unsubs = []
  const registerEvent = (type, fn) => {
    const off = h.onWorldEvent?.(type, fn)
    if (typeof off === 'function') unsubs.push(off)
  }
  registerEvent('mp-chat', handleChatEvent)
  registerEvent('mp-convoy-inv', handleConvoyEvent)
  registerEvent('mp-convoy-mem', handleConvoyEvent)
  registerEvent('mp-convoy-gps', handleConvoyEvent)
  registerEvent('mp-convoy-rally', handleConvoyEvent)
  registerEvent('mp-spin-hype', handleSpinEvent)
  registerEvent('guild-sync', handleGuildSync)

  // Listen for peer leave & offline transitions to clean up convoy/chat/spin state.
  const onMeshMsg = (m) => {
    if (m?.type === 'mesh-left') {
      convoy.reset()
      spinMeet.reset()
      chat.clear()
      guildTags.clear()
      chatPins.length = 0
      trackingPeer = null
      closeChat()
      if (convoyPill) convoyPill.hidden = true
      return
    }
    if ((m?.type === 'mesh-leave' || m?.type === 'mesh-kicked') && typeof m.id === 'string') {
      chat.forgetPeer(m.id)
      spinMeet.onPeerLeave(m.id)
      guildTags.delete(m.id)
      if (trackingPeer === m.id) trackingPeer = null
      for (const n of convoy.onPeerLeave(m.id)) {
        if (n.promoted && n.leader === meId()) say('Convoy leader left — you lead now!', 3)
      }
    }
  }
  h.online?.on?.(onMeshMsg)

  // Support clicking the top #mesh-pill from game.js.
  const onHubEvent = () => { if (h.running && !h.paused) openHub() }
  globalThis.window?.addEventListener?.('nfk:open-online-hub', onHubEvent)

  return {
    chat,
    convoy,
    spinMeet,
    warpGuard,
    openHub,
    openChat,
    closeChat,
    toggleChat,
    sendQuickChat,
    sendCustomText,
    warpToPeer,
    systemNotice,
    get chatOpen() { return chatOpen },
    get chatFocused() { return chatFocused },
    badge(id) {
      if (!id) return ''
      if (convoy.members.has(id)) return 'CONVOY'
      if (spinMeet.hotspots().some((s) => s.id === id)) return 'SPIN'
      return ''
    },
    spinBonus: (x = car.x, z = car.z) => (h.online?.active ? spinMeet.bonusAt(x, z) : { count: 0, mult: 1, peers: [] }),
    onSpinTick(state) {
      if (!h.online?.active || !state?.active) return
      const ev = spinMeet.maybeBroadcast({ active: true, x: state.x, z: state.z, hype: state.hype, tier: state.tier, map: mapStamp() })
      if (ev) emit(ev)
    },
    onGpsSet(name, x, z) {
      if (!h.online?.active || !convoy.active) return
      const r = convoy.broadcastGps({ x, z, label: name, me: meId(), map: mapStamp() })
      if (r.ok && r.event) emit(r.event)
    },
    frame(dt) {
      if (!h.online?.active) {
        if (convoyPill && !convoyPill.hidden) convoyPill.hidden = true
        return
      }
      ensureOverlay()
      const peers = getPeers()

      // Prune expired chat pins.
      const nowS = h.now ?? 0
      for (let i = chatPins.length - 1; i >= 0; i--) {
        if (nowS > chatPins[i].until) chatPins.splice(i, 1)
      }

      // Auto-close idle quick-chat strip when not typing.
      if (chatOpen && !chatFocused) {
        chatIdleLeft -= dt
        if (chatIdleLeft <= 0) closeChat()
      }

      // Refresh fading chat feed twice a second.
      if ((feedRefreshIn -= dt) <= 0) {
        feedRefreshIn = 0.5
        renderFeed()
      }

      // Update live tracked peer GPS smoothly every 2 s.
      if (trackingPeer && (gpsSyncIn -= dt) <= 0) {
        gpsSyncIn = 2.0
        const tp = getPeer(trackingPeer)
        if (tp && Number.isFinite(tp.x) && Number.isFinite(tp.z)) {
          if (hypot(tp.x - car.x, tp.z - car.z) < 28) {
            trackingPeer = null
            say(`Caught up with ${tp.name || streetName(tp.id)}!`, 2.5)
          } else {
            h.setGps?.(tp.name || streetName(tp.id), tp.x, tp.z)
          }
        }
      }

      // Step convoy proximity bonus (+25% cash + cruise ticks).
      const cNews = convoy.frame(dt, { car, peers, me: meId() })
      for (const n of cNews) {
        if (n.type === 'bonus-on') {
          h.showCallout?.('CONVOY ROLLING!', `${n.near + 1} cars together · +25% Cash`, 'mint', 2.0)
        } else if (n.type === 'cruise-pay') {
          h.pay?.(n.cash, 'Convoy cruise bonus', 'hustle')
          say(`Convoy cruise bonus +${money(n.cash)}`, 2.2, { key: 'mp-convoy' })
        }
      }
      if (convoyPill) {
        const snap = convoy.snapshot()
        const txt = snap ? `CONVOY · ${snap.members.length}/8${snap.bonusActive ? ' · +25% CASH' : ''}` : ''
        if (txt !== lastConvoyBadge) {
          lastConvoyBadge = txt
          convoyPill.hidden = !txt
          convoyPill.textContent = txt
          convoyPill.classList.toggle('active', !!snap?.bonusActive)
        }
      }
    },
    key(e) {
      if (chatFocused) return true // block driving keys while typing short message
      if (!chatOpen) return false
      if (e.code === 'Escape') { closeChat(); return true }
      const m = /^Digit([1-6])$/.exec(e.code)
      if (m) {
        e.preventDefault?.()
        sendQuickChat(Number(m[1]) - 1)
        return true
      }
      if (e.code === 'Enter' && textInput) {
        e.preventDefault?.()
        textInput.focus()
        return true
      }
      return false
    },
    heard(name) {
      if (!h.online?.active) return
      if (name === 'takedown' || name === 'shunt-hit') {
        const assist = convoy.noteEscortAssist({ car, peers: getPeers(), me: meId() })
        if (assist) {
          h.pay?.(assist.cash, 'Convoy escort', 'hustle')
          h.showCallout?.('CONVOY ESCORT!', `+${money(assist.cash)} · Covered ${streetName(assist.peerId)}`, 'mint', 2.2)
        }
      }
    },
    tune(what, value, detail) {
      if (what === 'pay' && convoy.bonusActive && detail?.kind !== 'stakes') {
        return round(value * CONVOY_BONUS_MULT)
      }
      return value
    },
    marks() {
      if (!h.online?.active) return []
      const out = []
      const members = convoy.members
      for (const p of getPeers()) {
        if (members.has(p.id) && Number.isFinite(p.x) && Number.isFinite(p.z)) {
          out.push({ x: p.x, z: p.z, colour: '#45ffd0', r: 6, edge: true })
        }
      }
      for (const sp of spinMeet.hotspots()) {
        out.push({ x: sp.x, z: sp.z, colour: '#ff6b9d', r: 6.5, edge: true })
      }
      for (const pin of chatPins) {
        out.push({ x: pin.x, z: pin.z, colour: pin.colour, r: 5.5, edge: false })
      }
      return out
    },
    menu({ go }) {
      const n = h.online?.active ? getPeers().length + 1 : 0
      return [{
        group: 'go',
        first: false,
        rows: [go(h.online?.active ? `Online Hub (${n} in kasi)` : 'Online Hub', 'U', () => openHub())],
      }]
    },
    jobs({ button: btn, tags }) {
      const isOnline = !!h.online?.active
      const ar = arena()
      const rows = [
        (() => {
          const b = btn('', () => openHub(), 'rw-wide')
          b.append(
            el('strong', '', isOnline ? `Online Hub · ${getPeers().length + 1} drivers in the kasi` : 'Go Online — Free Roam Multiplayer'),
            el('small', '', 'Live driver roster, room codes, LAN rooms, Warp-to-Friend, convoys & quick-chat.'),
            tags([[isOnline ? 'pay' : '', isOnline ? 'LIVE' : 'Offline'], ['', 'Press U']]),
          )
          return b
        })(),
      ]
      if (isOnline && ar) {
        const rb = btn('', () => ar.openHostRacePanel?.())
        rb.append(
          el('strong', '', 'Host Multiplayer Street Race'),
          el('small', '', 'Pick any City Sprint, Freeway route, or drop custom pins on Tab Map.'),
          tags([['pay', 'Up to R12 000'], ['', 'Up to 16 drivers']]),
        )
        const cb = btn('', () => { h.closePanel?.(); ar.startCrownMatch?.() })
        cb.append(
          el('strong', '', 'Start Kasi Crown (Keep-Away)'),
          el('small', '', '2-minute room-wide brawl: grab & hold the Golden Crown while everyone hunts you!'),
          tags([['pay', 'Up to R12 000'], ['', '650 m arena']]),
        )
        rows.push(rb, cb)
      }
      return [{ tab: 'online', label: 'Online', title: 'Online Multiplayer', rows }]
    },
    landed() {
      // Stop live tracking if player fast-travelled elsewhere.
      trackingPeer = null
    },
    dispose() {
      for (const off of unsubs) try { off() } catch {}
      h.online?.off?.(onMeshMsg)
      globalThis.window?.removeEventListener?.('nfk:open-online-hub', onHubEvent)
      overlay?.remove()
      overlay = feedBox = stripBox = textInput = convoyPill = null
      convoy.reset()
      spinMeet.reset()
      chat.clear()
      warpGuard.reset()
    },
  }
}
