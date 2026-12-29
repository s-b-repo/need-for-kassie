// Effortless Online Lobby, Room Code, Universal Invite Ticket (`nfk1:...`), `.b32.i2p`,
// Multi-Hop Onion Relay & LAN Room Picker (browser + Node unit-testable).
// Strictly safe DOM builders (.textContent only, ZERO untrusted innerHTML).
export const SA_ROOM_PREFIXES = Object.freeze([
  'JOZI', 'KASI', 'SOWT', 'SAND', 'PREM', 'RAND', 'GAUT', 'VELD', 'GP01', 'N1GP',
])

export const TRANSPORT_MODES = Object.freeze(['public', 'room', 'onion', 'i2p', 'lan'])

const ROOM_RE = /^[A-Z0-9]{4,12}$/
const TICKET_RE = /^nfk1:[A-Za-z0-9_-]{8,1200}$/
const B32_RE = /^[a-z2-7]{52,56}\.b32\.i2p$/i

export function cleanRoomCode(raw) {
  return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)
}

export function isValidRoomCode(code) {
  return typeof code === 'string' && ROOM_RE.test(code)
}

export function isValidTicket(raw) {
  return typeof raw === 'string' && TICKET_RE.test(raw.trim())
}

export function isValidB32(raw) {
  return typeof raw === 'string' && B32_RE.test(raw.trim())
}

// Parse what the player pasted into the universal join input:
//   - Universal Invite Ticket (`nfk1:...`)
//   - I2P destination address (`<52-56 base32>.b32.i2p`)
//   - Room Code (`4–12` alphanumeric chars like `JOZI48`)
export function parseJoinTarget(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return { kind: 'none', raw: '' }
  if (s.startsWith('nfk1:')) {
    return isValidTicket(s) ? { kind: 'ticket', ticket: s } : { kind: 'invalid', reason: 'Invalid nfk1: invite ticket' }
  }
  if (s.toLowerCase().endsWith('.b32.i2p')) {
    const low = s.toLowerCase()
    return isValidB32(low) ? { kind: 'b32', b32: low } : { kind: 'invalid', reason: 'Invalid .b32.i2p address' }
  }
  const code = cleanRoomCode(s)
  if (isValidRoomCode(code)) return { kind: 'room', room: code }
  return { kind: 'invalid', reason: 'Enter a 4–12 char room code, nfk1: ticket, or .b32.i2p address' }
}

export function generateRoomCode(rng = Math.random) {
  const prefix = SA_ROOM_PREFIXES[Math.floor(rng() * SA_ROOM_PREFIXES.length) % SA_ROOM_PREFIXES.length]
  const num = String(10 + (Math.floor(rng() * 90) % 90))
  return `${prefix}${num}`
}

export function transportBadge({
  online = false,
  state = 'offline',
  transport = null,
  lanOnly = false,
  onionOnly = false,
  i2pOnly = false,
  onionHops = 2,
  tunnelStatus = 'off',
  peers = [],
  members = [],
  i2p = null,
  netdbCount = 0,
} = {}) {
  const memberSet = new Set(Array.isArray(members) ? members : [])
  const live = (Array.isArray(peers) ? peers : []).filter((p) => p && (!memberSet.size || memberSet.has(p.id)))
  const i2pLive = live.filter((p) => p.i2p).length
  const onionLive = live.filter((p) => p.onion || p.relayed).length
  const tunnelLive = live.filter((p) => p.tunnel || p.transport === 'cf-tunnel').length
  const lanLive = live.filter((p) => p.lan).length
  if (i2pOnly || (i2pLive > 0 && i2pLive === live.length)) return { label: 'I2P .b32', tone: 'i2p' }
  if (onionOnly || onionLive > 0) return { label: `ONION ${Math.max(1, Math.min(3, Number(onionHops) || 2))}-HOP`, tone: 'onion' }
  if (lanOnly || (lanLive > 0 && lanLive === live.length)) return { label: 'LAN', tone: 'lan' }
  if (transport === 'cf-tunnel' || (tunnelLive > 0 && tunnelLive === live.length) || (online && tunnelStatus === 'live' && live.length === 0)) {
    return { label: 'CF TUNNEL', tone: 'netdb' }
  }
  if (online && live.length > 0) return { label: 'DIRECT', tone: 'direct' }
  if (i2p?.status === 'ready') return { label: 'I2P .b32', tone: 'i2p' }
  if (netdbCount > 0 || state === 'connecting' || state === 'reconnecting') return { label: 'NETDB', tone: 'netdb' }
  return { label: 'DIRECT', tone: 'direct' }
}

export function formatLobbyPill({
  online = false,
  state = 'offline',
  transport = null,
  room = null,
  lanOnly = false,
  onionOnly = false,
  i2pOnly = false,
  tunnelStatus = 'off',
  members = [],
  peers = [],
  i2p = null,
  created = false,
} = {}) {
  if (!online && state !== 'connecting' && state !== 'reconnecting') return null
  const roomTag = room ? ` [${room}]` : ''
  const modeTag = i2pOnly ? ' · I2P .b32' : onionOnly ? ' · ONION' : lanOnly ? ' · LAN' : ''
  const i2pTag = !i2pOnly && i2p?.status === 'ready' ? ' · I2P' : !i2pOnly && i2p?.status === 'unreachable' ? ' · I2P off' : ''
  const cfTag = !i2pOnly && !lanOnly && (transport === 'cf-tunnel' || tunnelStatus === 'live') ? ' · CF Tunnel' : ''
  if (state === 'connecting') return `Online${roomTag}${modeTag} · connecting…`
  if (state === 'reconnecting') return `Online${roomTag}${modeTag} · reconnecting…`
  const memberSet = new Set(Array.isArray(members) ? members : [])
  const livePeers = (Array.isArray(peers) ? peers : []).filter((p) => p && memberSet.has(p.id))
  const pings = livePeers.filter((p) => p.rtt != null).map((p) => p.rtt)
  const relayed = livePeers.filter((p) => p.relayed && !p.onion).length
  const onionPeers = livePeers.filter((p) => p.onion).length
  const tunnelPeers = livePeers.filter((p) => p.tunnel || p.transport === 'cf-tunnel').length
  const lanPeers = livePeers.filter((p) => p.lan).length
  const i2pPeers = livePeers.filter((p) => p.i2p).length
  const count = memberSet.size + 1
  if (created && count === 1) return `Online${roomTag}${modeTag}${i2pTag}${cfTag} · your world · waiting for drivers`
  const netBadge = lanOnly || i2pOnly || onionOnly
    ? ''
    : i2pPeers > 0 ? ` · ${i2pPeers} I2P`
    : onionPeers > 0 ? ` · ${onionPeers} onion`
    : tunnelPeers > 0 && !cfTag ? ` · ${tunnelPeers} CF tunnel`
    : lanPeers > 0 ? ` · ${lanPeers} LAN`
    : ''
  const pingTxt = pings.length ? ` · ${Math.min(...pings)} ms` : ''
  const relayTxt = relayed ? ` · ${relayed} relay` : ''
  return `Online${roomTag}${modeTag}${i2pTag}${cfTag} · ${count} driver${count === 1 ? '' : 's'}${pingTxt}${netBadge}${relayTxt}`
}

export function renderLobbyPanel({
  doc = globalThis.document,
  consented = false,
  stay = false,
  offlineOnly = false,
  room = '',
  lanOnly = false,
  onionOnly = false,
  i2pOnly = false,
  transportMode = null,
  relay = false,
  tunnelFailover = false,
  tunnelStatus = 'off',
  tunnelUrl = '',
  tunnelHint = '',
  i2pPort = '',
  lanRooms = [],
  inviteTicket = '',
  ownB32 = '',
  netdbCount = 0,
  online = false,
  state = 'offline',
  transport = null,
  members = [],
  peers = [],
  i2p = null,
  onScan = () => {},
  onJoin = () => {},
  onCancel = () => {},
  onCopy = null,
  onCopyTicket = null,
  onCopyB32 = null,
} = {}) {
  if (!doc?.createElement) return null
  const el = (tag, cls = '', text = '') => {
    const n = doc.createElement(tag)
    if (cls) n.className = cls
    if (text) n.textContent = text
    return n
  }

  const pickInitialMode = () => {
    if (offlineOnly || lanOnly) return 'lan'
    if (transportMode && TRANSPORT_MODES.includes(transportMode)) return transportMode
    if (i2pOnly) return 'i2p'
    if (onionOnly) return 'onion'
    if (isValidRoomCode(room)) return 'room'
    return 'public'
  }

  let curMode = pickInitialMode()
  let curInput = cleanRoomCode(room)
  let curI2p = String(i2pPort ?? '').trim()
  let curRelay = !!relay
  let curTunnel = !!tunnelFailover
  let curTunnelStatus = String(tunnelStatus ?? 'off')
  let curTunnelUrl = String(tunnelUrl ?? '').trim()
  let curTunnelHint = String(tunnelHint ?? '').trim()
  let curTicket = String(inviteTicket ?? '').trim()
  let curB32 = String(ownB32 ?? '').trim()
  let curNetdb = Number(netdbCount) || 0

  const root = el('div', 'mp-lobby')

  // Live transport badge + NetDB chip bar
  const statusBar = el('div', 'mp-lobby-status')
  const badgeEl = el('span', 'mp-badge-chip')
  const netdbChip = el('span', 'mp-netdb-chip')
  statusBar.append(badgeEl, netdbChip)
  root.append(statusBar)

  // 5 Mode selector pills
  const tabs = el('div', 'mp-lobby-tabs')
  const modeBtns = new Map()
  const modes = [
    ['public', 'Internet P2P', offlineOnly],
    ['room', 'Private Room', offlineOnly],
    ['onion', 'Onion Relay', offlineOnly],
    ['i2p', 'I2P Only', offlineOnly],
    ['lan', 'LAN Wi-Fi', false],
  ]
  for (const [id, label, disabled] of modes) {
    const b = el('button', 'mp-lobby-tab', label)
    b.type = 'button'
    b.disabled = disabled
    if (disabled) b.title = 'Unavailable in --offline mode; use LAN Wi-Fi'
    b.onclick = () => {
      curMode = id
      if (id === 'room' && !parseJoinTarget(curInput).kind.match(/^(room|ticket|b32)$/)) {
        curInput = generateRoomCode()
        roomIn.value = curInput
      }
      if (id === 'i2p' && !curI2p) {
        curI2p = '7656'
        i2pIn.value = curI2p
      }
      syncUi()
    }
    modeBtns.set(id, b)
    tabs.append(b)
  }
  root.append(tabs)

  // Info / privacy disclosure
  const info = el('p', 'mp-lobby-info')
  const warn = el('p', 'mp-lobby-warn')
  root.append(info, warn)

  // Universal Join Box: Room Code / Invite Ticket (`nfk1:...`) / `.b32.i2p` address
  const roomWrap = el('div', 'mp-lobby-room')
  const roomTop = el('div', 'mp-lobby-lan-head')
  const roomLabel = el('span', 'mp-lobby-lbl', 'Room code, nfk1: invite ticket, or .b32.i2p')
  const kindTag = el('small', 'mp-kind-tag')
  roomTop.append(roomLabel, kindTag)
  const roomRow = el('div', 'mp-lobby-row')
  const roomIn = el('input', 'mp-lobby-in')
  roomIn.id = 'mesh-room-in'
  roomIn.maxLength = 1200
  roomIn.placeholder = 'JOZI48, nfk1:… or peer.b32.i2p'
  roomIn.value = curInput
  roomIn.oninput = () => {
    curInput = roomIn.value.trim()
    syncJoinLabel()
  }
  const genBtn = el('button', 'mp-lobby-mini', 'New code')
  genBtn.type = 'button'
  genBtn.onclick = () => {
    curInput = generateRoomCode()
    roomIn.value = curInput
    syncJoinLabel()
  }
  const copyBtn = el('button', 'mp-lobby-mini', 'Copy')
  copyBtn.type = 'button'
  const copyText = async (btn, value, customCb, idleLabel) => {
    if (!value) return
    try {
      if (customCb) await customCb(value)
      else if (onCopy) await onCopy(value)
      else await globalThis.navigator?.clipboard?.writeText?.(value)
      btn.textContent = 'Copied!'
      setTimeout(() => { btn.textContent = idleLabel }, 1500)
    } catch {
      btn.textContent = 'Ctrl+C'
      setTimeout(() => { btn.textContent = idleLabel }, 1500)
    }
  }
  copyBtn.onclick = () => {
    const parsed = parseJoinTarget(roomIn.value)
    const val = parsed.room ?? parsed.ticket ?? parsed.b32 ?? cleanRoomCode(roomIn.value)
    void copyText(copyBtn, val, null, 'Copy')
  }
  roomRow.append(roomIn, genBtn, copyBtn)
  roomWrap.append(roomTop, roomRow)
  root.append(roomWrap)

  // Share bar for live Universal Invite Ticket & Own `.b32.i2p` address
  const shareBar = el('div', 'mp-lobby-share')
  const copyTicketBtn = el('button', 'mp-lobby-mini mp-lobby-share-btn', 'Copy Invite Ticket')
  copyTicketBtn.type = 'button'
  copyTicketBtn.onclick = () => void copyText(copyTicketBtn, curTicket, onCopyTicket, 'Copy Invite Ticket')
  const copyB32Btn = el('button', 'mp-lobby-mini mp-lobby-share-btn', 'Copy .b32.i2p')
  copyB32Btn.type = 'button'
  copyB32Btn.onclick = () => void copyText(copyB32Btn, curB32, onCopyB32, 'Copy .b32.i2p')
  shareBar.append(copyTicketBtn, copyB32Btn)
  root.append(shareBar)

  // Compact 2-column grid for LAN Rooms + I2P SAM / Onion Relay settings
  const grid = el('div', 'mp-lobby-grid')

  const lanSection = el('div', 'mp-lobby-lan')
  const lanHead = el('div', 'mp-lobby-lan-head')
  const lanTitle = el('span', 'mp-lobby-lbl', 'Nearby LAN / Wi-Fi')
  const scanBtn = el('button', 'mp-lobby-mini', 'Scan LAN')
  scanBtn.type = 'button'
  scanBtn.onclick = () => {
    scanBtn.textContent = 'Scanning…'
    onScan()
    setTimeout(() => { scanBtn.textContent = 'Scan LAN' }, 600)
  }
  lanHead.append(lanTitle, scanBtn)
  const lanList = el('div', 'mp-lobby-lan-list')
  lanSection.append(lanHead, lanList)

  const i2pWrap = el('div', 'mp-lobby-i2p')
  const i2pLbl = el('span', 'mp-lobby-lbl', 'I2P SAM v3 (127.0.0.1)')
  const i2pIn = el('input', 'mp-lobby-in')
  i2pIn.id = 'mesh-i2p-in'
  i2pIn.maxLength = 5
  i2pIn.placeholder = '7656 (blank = off)'
  i2pIn.value = curI2p
  i2pIn.oninput = () => { curI2p = i2pIn.value.trim() }
  const relayRow = el('label', 'mp-lobby-check')
  const relayChk = el('input', '')
  relayChk.type = 'checkbox'
  relayChk.checked = curRelay
  relayChk.onchange = () => { curRelay = !!relayChk.checked }
  relayRow.append(relayChk, el('span', '', 'Volunteer as Onion Relay (helps CGNAT peers)'))
  const tunnelRow = el('label', 'mp-lobby-check')
  const tunnelChk = el('input', '')
  tunnelChk.type = 'checkbox'
  tunnelChk.checked = curTunnel
  tunnelChk.onchange = () => { curTunnel = !!tunnelChk.checked }
  tunnelRow.append(tunnelChk, el('span', '', 'Cloudflare Tunnel Failover (port-443 fallback)'))
  i2pWrap.append(i2pLbl, i2pIn, relayRow, tunnelRow)

  grid.append(lanSection, i2pWrap)
  root.append(grid)

  function updateLanRooms(rooms) {
    lanList.replaceChildren()
    const list = Array.isArray(rooms) ? rooms : []
    if (!list.length) {
      lanList.append(el('small', 'mp-lobby-empty', 'No other PCs on this Wi-Fi yet — start a world or Scan LAN.'))
      return
    }
    for (const r of list) {
      const card = el('div', 'mp-lobby-card')
      const meta = el('div', 'mp-lobby-meta')
      meta.append(
        el('strong', '', r.room ? `Room ${r.room}` : (r.label || 'Local Gauteng')),
        el('small', '', `${r.players ?? 1}/${r.maxPlayers ?? 70} drivers · LAN`),
      )
      const joinOne = el('button', 'mp-lobby-mini mp-lobby-join', 'Join')
      joinOne.type = 'button'
      joinOne.onclick = () => {
        onJoin({
          consent: true,
          mode: curMode === 'lan' || offlineOnly ? 'lan' : 'room',
          room: r.room ? cleanRoomCode(r.room) : '',
          ticket: '',
          b32: '',
          lanOnly: curMode === 'lan' || offlineOnly,
          onionOnly: false,
          i2pOnly: false,
          relay: curRelay,
          tunnelFailover: false,
          i2pPort: curMode === 'lan' ? '' : curI2p,
        })
      }
      card.append(meta, joinOne)
      lanList.append(card)
    }
  }

  function updateStatus(st = {}) {
    if (typeof st.inviteTicket === 'string') curTicket = st.inviteTicket.trim()
    if (typeof st.ownB32 === 'string') curB32 = st.ownB32.trim()
    if (Number.isFinite(st.netdbCount)) curNetdb = st.netdbCount
    if (typeof st.tunnelStatus === 'string') curTunnelStatus = st.tunnelStatus
    if (typeof st.tunnelUrl === 'string') curTunnelUrl = st.tunnelUrl.trim()
    if (typeof st.tunnelHint === 'string') curTunnelHint = st.tunnelHint.trim()
    const b = transportBadge({
      online: st.online ?? online,
      state: st.state ?? state,
      transport: st.transport ?? transport,
      lanOnly: st.lanOnly ?? (curMode === 'lan'),
      onionOnly: st.onionOnly ?? (curMode === 'onion'),
      i2pOnly: st.i2pOnly ?? (curMode === 'i2p'),
      onionHops: st.onionHops ?? 2,
      tunnelStatus: curTunnelStatus,
      peers: st.peers ?? peers,
      members: st.members ?? members,
      i2p: st.i2p ?? i2p,
      netdbCount: curNetdb,
    })
    badgeEl.className = `mp-badge-chip tone-${b.tone}`
    badgeEl.textContent = b.label
    const cfSuffix = curTunnelStatus === 'live' ? ' · CF Tunnel live' : curTunnelStatus === 'starting' ? ' · CF Tunnel starting…' : ''
    netdbChip.textContent = curMode === 'lan'
      ? 'Local subnet · 0 internet'
      : curMode === 'i2p'
        ? (curB32 ? `Tunnel ${curB32.slice(0, 14)}…b32.i2p` : 'SAM v3 tunnel · zero clearnet IP')
        : curTunnelStatus === 'missing-cloudflared' && curTunnelHint
          ? `NetDB · ${curNetdb} · cloudflared not found`
          : `NetDB · ${curNetdb} peer${curNetdb === 1 ? '' : 's'} known${cfSuffix}`
    copyTicketBtn.hidden = !curTicket
    copyB32Btn.hidden = !curB32
    shareBar.hidden = !curTicket && !curB32
  }

  // Actions
  const actions = el('div', 'mp-lobby-actions')
  const goBtn = el('button', 'action', '')
  goBtn.id = 'mesh-agree'
  goBtn.type = 'button'
  goBtn.onclick = () => {
    const parsed = parseJoinTarget(roomIn.value)
    if (parsed.kind === 'invalid') {
      roomIn.focus?.()
      warn.textContent = parsed.reason
      return
    }
    if (curMode === 'room' && parsed.kind === 'none') {
      roomIn.focus?.()
      warn.textContent = 'Enter a room code (or click New code) or paste an nfk1: invite ticket.'
      return
    }
    if (curMode === 'i2p') {
      const pNum = Number(i2pIn.value.trim() || '7656')
      if (!Number.isInteger(pNum) || pNum < 1024 || pNum > 65535) {
        i2pIn.focus?.()
        warn.textContent = 'I2P Only needs a local SAM v3 port (1024–65535, usually 7656).'
        return
      }
      curI2p = String(pNum)
      i2pIn.value = curI2p
    }
    const wantLan = curMode === 'lan'
    const wantOnion = curMode === 'onion'
    const wantI2p = curMode === 'i2p' || parsed.kind === 'b32'
    onJoin({
      consent: true,
      mode: curMode,
      room: parsed.kind === 'room' ? parsed.room : '',
      ticket: parsed.kind === 'ticket' ? parsed.ticket : '',
      b32: parsed.kind === 'b32' ? parsed.b32 : '',
      lanOnly: wantLan,
      onionOnly: wantOnion,
      i2pOnly: wantI2p,
      relay: !wantLan && !wantI2p && curRelay,
      tunnelFailover: !wantLan && !wantI2p && curTunnel,
      i2pPort: wantLan ? '' : (curI2p || (wantI2p ? '7656' : '')),
    })
  }
  actions.append(goBtn)
  if (stay) {
    const laterBtn = el('button', 'action', 'Not now')
    laterBtn.id = 'mesh-later'
    laterBtn.type = 'button'
    laterBtn.onclick = () => onCancel()
    actions.append(laterBtn)
  }
  root.append(actions)

  function syncJoinLabel() {
    const parsed = parseJoinTarget(roomIn.value)
    roomIn.classList?.toggle?.('is-raw', parsed.kind === 'ticket' || parsed.kind === 'b32')
    kindTag.textContent =
      parsed.kind === 'ticket' ? 'Invite Ticket'
      : parsed.kind === 'b32' ? 'I2P .b32'
      : parsed.kind === 'room' ? `Room ${parsed.room}`
      : parsed.kind === 'invalid' ? 'Check format'
      : ''

    if (curMode === 'lan') {
      goBtn.textContent = parsed.kind === 'room' ? `Join LAN [${parsed.room}]` : 'Host / Join LAN World'
    } else if (curMode === 'i2p') {
      goBtn.textContent = parsed.kind === 'b32' ? 'Dial Friend over I2P' : 'Connect via I2P Only (.b32)'
    } else if (curMode === 'onion') {
      goBtn.textContent = parsed.kind === 'room' ? `Join Onion [${parsed.room}]` : !consented ? 'I agree · Join via Onion Relay' : 'Connect via Onion Relay'
    } else if (curMode === 'room') {
      goBtn.textContent = parsed.kind === 'ticket'
        ? 'Join Invite Ticket'
        : !consented ? 'I agree · Host / Join Room'
        : parsed.kind === 'room' ? `Host / Join [${parsed.room}]` : 'Host / Join Room'
    } else {
      goBtn.textContent = parsed.kind === 'ticket'
        ? 'Join Invite Ticket'
        : !consented ? 'I agree, go online' : 'Go online (Internet P2P)'
    }
  }

  function syncUi() {
    for (const [id, b] of modeBtns) b.classList.toggle('active', id === curMode)
    roomWrap.hidden = false
    i2pWrap.hidden = curMode === 'lan'
    relayRow.hidden = curMode === 'lan' || curMode === 'i2p'
    tunnelRow.hidden = curMode === 'lan' || curMode === 'i2p'
    if (curMode === 'lan') {
      roomLabel.textContent = 'Optional LAN room code'
      info.textContent = 'Local Wi-Fi / hotspot multiplayer with zero internet and zero BitTorrent DHT. PCs on the same network find each other in milliseconds.'
      warn.textContent = 'Encrypted over your local subnet; anti-cheat referee active.'
    } else if (curMode === 'i2p') {
      roomLabel.textContent = 'Room code, nfk1: ticket, or friend’s .b32.i2p address'
      info.textContent = 'Full bidirectional gameplay over local I2P SAM v3 tunnels (127.0.0.1). Never touches clearnet DHT or exposes your IP address.'
      warn.textContent = 'Requires a running local I2P router (i2pd / Java I2P) with SAM v3 enabled (default port 7656).'
    } else if (curMode === 'onion') {
      roomLabel.textContent = 'Optional room code or nfk1: invite ticket'
      info.textContent = 'Multi-hop X25519 + ChaCha20-Poly1305 layered onion circuits over volunteer internet peers. No single relay knows both ends or reads gameplay.'
      warn.textContent = consented
        ? 'Works behind strict symmetric CGNAT with zero central servers.'
        : 'Uses BitTorrent DHT + decentralized NetDB to discover relay nodes; masks your IP from room peers.'
    } else if (curMode === 'room') {
      roomLabel.textContent = 'Private room code (4–12 chars) or nfk1: invite ticket'
      info.textContent = 'Private room for up to 70 drivers anywhere on earth. Links same-Wi-Fi friends over LAN and internet friends via Direct Hole-Punch -> Onion Relay.'
      warn.textContent = consented
        ? 'Share your room code or nfk1: invite ticket with friends.'
        : 'Your IP address will be visible to the BitTorrent DHT / NetDB peers you dial. Fresh session ID every time.'
    } else {
      roomLabel.textContent = 'Optional nfk1: invite ticket, room code, or .b32.i2p'
      info.textContent = 'Serverless internet-wide P2P Gauteng (up to 70 drivers): auto-upgrades LAN -> Direct UDP Hole-Punch -> Multi-Hop Onion Relay.'
      warn.textContent = consented
        ? 'Encrypted post-quantum P2P · decentralized NetDB · anti-cheat on every car · U toggles online.'
        : 'Your IP address will be visible to the BitTorrent network and peers you meet. Fresh session ID every time.'
    }
    updateStatus()
    syncJoinLabel()
  }

  updateLanRooms(lanRooms)
  syncUi()

  return { node: root, updateLanRooms, updateStatus }
}
