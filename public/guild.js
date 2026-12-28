// Multiplayer guild / crew system (browser + Node safe, zero Node-only imports).
//
// Persisted per profile under need-for-kassie:guild:1 (compatible with accounts.js storage).
// All strings, peer IDs, coordinates, bank amounts, and incoming P2P guild events are strictly
// validated, sanitized, size-capped (<= 512 bytes), and protected against prototype pollution.

export const GUILD_KEY = 'need-for-kassie:guild:1'
export const RANKS = Object.freeze(['runner', 'enforcer', 'underboss', 'boss'])
export const GUILD_COLOURS = Object.freeze([
  '#ff4d2e',
  '#ffb703',
  '#2ec4b6',
  '#3a86ff',
  '#8338ec',
  '#ff006e',
  '#52b788',
  '#e5e5e5',
])

export const MAX_GUILD_EVENT_BYTES = 512
export const MAX_MEMBERS = 32
export const MAX_INVITES = 32
export const MAX_BANK = 50_000_000
export const MAX_TX = 1_000_000

const GOAL_DEFS = Object.freeze([
  Object.freeze({ id: 'cash', label: 'Clean cash banked', target: 250_000, bonus: 25_000 }),
  Object.freeze({ id: 'escapes', label: 'Escapes logged', target: 15, bonus: 15_000 }),
  Object.freeze({ id: 'duels', label: 'Street duels won', target: 10, bonus: 20_000 }),
  Object.freeze({ id: 'dossiers', label: 'Dossiers intercepted', target: 8, bonus: 30_000 }),
])

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const PEER_ID_RE = /^[A-Za-z0-9_:-]{3,64}$/
const GUILD_ID_RE = /^[A-Za-z0-9_-]{3,40}$/
const TAG_RE = /^[A-Z0-9]{2,5}$/
const CTRL_RE = /[\x00-\x1f\x7f]/g
const EVENT_TYPES = new Set(['guild-rally', 'guild-callout', 'guild-sync'])
const MAX_COORD = 1_000_000
const MAX_EVENT_FUTURE_MS = 60_000
const MAX_EVENT_AGE_MS = 10 * 60_000

const encoder = new TextEncoder()
const byteLen = (s) => encoder.encode(s).length
const rankIndex = (r) => RANKS.indexOf(r)

function isBadKey(k) {
  return typeof k !== 'string' || BAD_KEYS.has(k)
}

function hasBadKeys(v, depth = 0) {
  if (!v || typeof v !== 'object') return false
  if (depth > 6) return true
  if (Array.isArray(v)) {
    for (const item of v) if (hasBadKeys(item, depth + 1)) return true
    return false
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || hasBadKeys(v[k], depth + 1)) return true
  }
  return false
}

function cleanText(raw, maxLen) {
  if (typeof raw !== 'string') return ''
  const stripped = raw.replace(CTRL_RE, '').replace(/\s+/g, ' ').trim()
  const escaped = stripped.replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return escaped.length <= maxLen ? escaped : escaped.slice(0, maxLen).trimEnd()
}

function cleanPeerId(id) {
  if (typeof id !== 'string') return null
  const s = id.trim()
  if (isBadKey(s) || !PEER_ID_RE.test(s)) return null
  return s
}

function cleanGuildId(id) {
  if (typeof id !== 'string') return null
  const s = id.trim()
  if (isBadKey(s) || !GUILD_ID_RE.test(s)) return null
  return s
}

function cleanTag(raw) {
  if (typeof raw !== 'string') return null
  const t = raw.replace(CTRL_RE, '').trim().toUpperCase()
  return TAG_RE.test(t) ? t : null
}

function cleanColour(raw) {
  if (typeof raw !== 'string') return GUILD_COLOURS[0]
  const c = raw.trim().toLowerCase()
  return GUILD_COLOURS.includes(c) ? c : GUILD_COLOURS[0]
}

function makeGoals(rawGoals) {
  const byId = new Map()
  if (Array.isArray(rawGoals)) {
    for (const g of rawGoals) {
      if (!g || typeof g !== 'object' || hasBadKeys(g) || typeof g.id !== 'string') continue
      byId.set(g.id, g)
    }
  }
  return GOAL_DEFS.map((def) => {
    const saved = byId.get(def.id)
    const rawProg = Number.isSafeInteger(saved?.progress) ? saved.progress : 0
    const progress = Math.max(0, Math.min(def.target, rawProg))
    const done = saved?.done === true || progress >= def.target
    return { id: def.id, label: def.label, target: def.target, bonus: def.bonus, progress, done }
  })
}

function cloneMapObj(map) {
  const out = Object.create(null)
  for (const [k, v] of map) out[k] = { ...v }
  return out
}

function safeId(now) {
  const rand = Math.floor(Math.random() * 0xfffff).toString(36).padStart(4, '0')
  return `g-${now().toString(36)}-${rand}`
}

function loadGuild(storage, maxMembers) {
  let raw = null
  try { raw = storage?.getItem?.(GUILD_KEY) ?? null } catch { return null }
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 64 * 1024) return null
  let parsed = null
  try { parsed = JSON.parse(raw) } catch { return null }
  if (!parsed || typeof parsed !== 'object' || hasBadKeys(parsed)) return null
  if (parsed.v !== 1 || !parsed.guild || typeof parsed.guild !== 'object') return null

  const g = parsed.guild
  const id = cleanGuildId(g.id)
  const name = cleanText(g.name, 24)
  const tag = cleanTag(g.tag)
  const me = cleanPeerId(g.me)
  if (!id || name.length < 3 || !tag || !me) return null
  if (!g.members || typeof g.members !== 'object' || Array.isArray(g.members)) return null

  const members = new Map()
  for (const k of Object.keys(g.members)) {
    const mid = cleanPeerId(k)
    const m = g.members[k]
    if (!mid || !m || typeof m !== 'object' || hasBadKeys(m)) continue
    if (rankIndex(m.rank) === -1) continue
    if (members.size >= maxMembers) break
    members.set(mid, {
      id: mid,
      name: cleanText(m.name, 24) || 'Driver',
      rank: m.rank,
      joinedAt: Number.isSafeInteger(m.joinedAt) && m.joinedAt >= 0 ? m.joinedAt : 0,
    })
  }
  if (!members.has(me)) return null

  const invites = new Map()
  if (g.invites && typeof g.invites === 'object' && !Array.isArray(g.invites)) {
    for (const k of Object.keys(g.invites)) {
      const iid = cleanPeerId(k)
      const inv = g.invites[k]
      if (!iid || !inv || typeof inv !== 'object' || hasBadKeys(inv) || members.has(iid)) continue
      if (invites.size >= MAX_INVITES) break
      invites.set(iid, {
        id: iid,
        name: cleanText(inv.name, 24) || 'Driver',
        by: cleanPeerId(inv.by) ?? me,
        at: Number.isSafeInteger(inv.at) && inv.at >= 0 ? inv.at : 0,
      })
    }
  }

  const bank = Number.isSafeInteger(g.bank) ? Math.max(0, Math.min(MAX_BANK, g.bank)) : 0
  const lastRally = g.lastRally && typeof g.lastRally === 'object' && Number.isFinite(g.lastRally.x) && Number.isFinite(g.lastRally.z) &&
    Math.abs(g.lastRally.x) <= MAX_COORD && Math.abs(g.lastRally.z) <= MAX_COORD && cleanPeerId(g.lastRally.by)
    ? {
        name: cleanText(g.lastRally.name, 48) || 'Rally',
        x: Math.round(g.lastRally.x * 10) / 10,
        z: Math.round(g.lastRally.z * 10) / 10,
        by: cleanPeerId(g.lastRally.by),
        at: Number.isSafeInteger(g.lastRally.at) ? g.lastRally.at : 0,
      }
    : null
  const lastCallout = g.lastCallout && typeof g.lastCallout === 'object' && cleanPeerId(g.lastCallout.by)
    ? {
        text: cleanText(g.lastCallout.text, 120),
        by: cleanPeerId(g.lastCallout.by),
        at: Number.isSafeInteger(g.lastCallout.at) ? g.lastCallout.at : 0,
      }
    : null

  return {
    id,
    name,
    tag,
    motto: cleanText(g.motto ?? '', 64),
    colour: cleanColour(g.colour),
    createdAt: Number.isSafeInteger(g.createdAt) && g.createdAt >= 0 ? g.createdAt : 0,
    updatedAt: Number.isSafeInteger(g.updatedAt) && g.updatedAt >= 0 ? g.updatedAt : 0,
    me,
    members,
    invites,
    bank,
    goals: makeGoals(g.goals),
    lastRally,
    lastCallout: lastCallout?.text ? lastCallout : null,
  }
}

export function createGuild(storage = null, opts = {}) {
  const now = typeof opts.now === 'function' ? opts.now : Date.now
  const idFn = typeof opts.idFn === 'function' ? opts.idFn : () => safeId(now)
  const maxMembers = Number.isInteger(opts.maxMembers) && opts.maxMembers >= 2 && opts.maxMembers <= MAX_MEMBERS ? opts.maxMembers : MAX_MEMBERS
  let defaultId = cleanPeerId(opts.memberId) ?? 'local-player'
  let defaultName = cleanText(opts.memberName, 24) || 'Driver'

  let state = loadGuild(storage, maxMembers)

  function snapshot() {
    if (!state) return null
    return {
      id: state.id,
      name: state.name,
      tag: state.tag,
      motto: state.motto,
      colour: state.colour,
      createdAt: state.createdAt,
      updatedAt: state.updatedAt,
      me: state.me,
      members: cloneMapObj(state.members),
      invites: cloneMapObj(state.invites),
      bank: state.bank,
      goals: state.goals.map((g) => ({ ...g })),
      lastRally: state.lastRally ? { ...state.lastRally } : null,
      lastCallout: state.lastCallout ? { ...state.lastCallout } : null,
    }
  }

  function save() {
    try {
      if (!state) {
        storage?.removeItem?.(GUILD_KEY)
        return true
      }
      storage?.setItem?.(GUILD_KEY, JSON.stringify({ v: 1, guild: snapshot() }))
      return true
    } catch {
      return false
    }
  }

  function reset() {
    state = null
    try { storage?.removeItem?.(GUILD_KEY) } catch {}
    return { ok: true }
  }

  function create({ name, tag, motto = '', colour, founderId, founderName } = {}) {
    const cleanName = cleanText(name, 24)
    if (cleanName.length < 3) return { ok: false, error: 'invalid-name' }
    const cleanT = cleanTag(tag)
    if (!cleanT) return { ok: false, error: 'invalid-tag' }
    const fId = cleanPeerId(founderId ?? defaultId)
    if (!fId) return { ok: false, error: 'invalid-member-id' }
    const fName = cleanText(founderName ?? defaultName, 24) || 'Driver'
    const gid = cleanGuildId(idFn()) ?? safeId(now)
    const ts = now()

    const members = new Map()
    members.set(fId, { id: fId, name: fName, rank: 'boss', joinedAt: ts })
    state = {
      id: gid,
      name: cleanName,
      tag: cleanT,
      motto: cleanText(motto, 64),
      colour: cleanColour(colour),
      createdAt: ts,
      updatedAt: ts,
      me: fId,
      members,
      invites: new Map(),
      bank: 0,
      goals: makeGoals(),
      lastRally: null,
      lastCallout: null,
    }
    save()
    return { ok: true, guild: snapshot() }
  }

  function join({ guildId, name, tag, motto = '', colour, memberId, memberName, members: roster, inviterId, inviterName, inviterRank } = {}) {
    const gid = cleanGuildId(guildId)
    if (!gid) return { ok: false, error: 'invalid-guild-id' }
    const cleanName = cleanText(name, 24)
    if (cleanName.length < 3) return { ok: false, error: 'invalid-name' }
    const cleanT = cleanTag(tag)
    if (!cleanT) return { ok: false, error: 'invalid-tag' }
    const mId = cleanPeerId(memberId ?? defaultId)
    if (!mId) return { ok: false, error: 'invalid-member-id' }
    const mName = cleanText(memberName ?? defaultName, 24) || 'Driver'
    const ts = now()

    const members = new Map()
    const addMember = (rawId, raw) => {
      if (members.size >= maxMembers - 1) return
      const mid = cleanPeerId(rawId)
      if (!mid || mid === mId || members.has(mid)) return
      if (!raw || typeof raw !== 'object' || Array.isArray(raw) || hasBadKeys(raw)) return
      if (rankIndex(raw.rank) === -1) return
      members.set(mid, {
        id: mid,
        name: cleanText(raw.name, 24) || 'Driver',
        rank: raw.rank,
        joinedAt: Number.isSafeInteger(raw.joinedAt) && raw.joinedAt >= 0 ? raw.joinedAt : ts,
      })
    }
    if (Array.isArray(roster)) {
      for (const m of roster) if (m && typeof m === 'object' && !Array.isArray(m)) addMember(m.id, m)
    } else if (roster && typeof roster === 'object') {
      for (const k of Object.keys(roster)) addMember(k, roster[k])
    }
    const invId = cleanPeerId(inviterId)
    if (invId && invId !== mId && !members.has(invId) && members.size < maxMembers - 1) {
      const rank = rankIndex(inviterRank) >= rankIndex('enforcer') ? inviterRank : 'enforcer'
      members.set(invId, { id: invId, name: cleanText(inviterName, 24) || 'Driver', rank, joinedAt: ts })
    }
    members.set(mId, { id: mId, name: mName, rank: 'runner', joinedAt: ts })
    state = {
      id: gid,
      name: cleanName,
      tag: cleanT,
      motto: cleanText(motto, 64),
      colour: cleanColour(colour),
      createdAt: ts,
      updatedAt: ts,
      me: mId,
      members,
      invites: new Map(),
      bank: 0,
      goals: makeGoals(),
      lastRally: null,
      lastCallout: null,
    }
    save()
    return { ok: true, guild: snapshot() }
  }

  function setMe(peerId, memberName) {
    const pid = cleanPeerId(peerId)
    if (!pid) return { ok: false, error: 'invalid-peer' }
    const cleanName = memberName !== undefined ? cleanText(memberName, 24) : ''
    const prevDefault = defaultId
    defaultId = pid
    if (cleanName) defaultName = cleanName
    if (!state) return { ok: true, me: pid, previous: prevDefault, guild: null }

    const prev = state.me
    if (prev === pid) {
      if (cleanName && state.members.has(pid)) {
        state.members.get(pid).name = cleanName
        state.updatedAt = now()
        save()
      }
      return { ok: true, me: pid, previous: prev, guild: snapshot() }
    }

    const oldMember = state.members.get(prev)
    const existing = state.members.get(pid)
    state.members.delete(prev)
    state.invites.delete(pid)

    let migrated
    if (oldMember && existing) {
      const rank = rankIndex(oldMember.rank) >= rankIndex(existing.rank) ? oldMember.rank : existing.rank
      migrated = {
        id: pid,
        name: cleanName || oldMember.name || existing.name || defaultName,
        rank,
        joinedAt: Math.min(oldMember.joinedAt, existing.joinedAt),
      }
    } else if (oldMember) {
      migrated = {
        ...oldMember,
        id: pid,
        name: cleanName || oldMember.name,
      }
    } else {
      migrated = { id: pid, name: cleanName || defaultName, rank: 'runner', joinedAt: now() }
    }

    state.members.set(pid, migrated)
    state.me = pid
    for (const inv of state.invites.values()) {
      if (inv.by === prev) inv.by = pid
    }
    if (state.lastRally?.by === prev) state.lastRally.by = pid
    if (state.lastCallout?.by === prev) state.lastCallout.by = pid
    state.updatedAt = now()
    save()
    return { ok: true, me: pid, previous: prev, guild: snapshot() }
  }

  function leave() {
    state = null
    save()
    return { ok: true }
  }

  function getActor(actorId) {
    if (!state) return null
    const id = cleanPeerId(actorId ?? state.me)
    if (!id) return null
    return state.members.get(id) ?? null
  }

  function rename({ name, tag, motto, colour } = {}, actorId) {
    if (!state) return { ok: false, error: 'no-guild' }
    const actor = getActor(actorId)
    if (!actor || rankIndex(actor.rank) < rankIndex('underboss')) return { ok: false, error: 'forbidden' }

    const nextName = name !== undefined ? cleanText(name, 24) : state.name
    if (nextName.length < 3) return { ok: false, error: 'invalid-name' }
    const nextTag = tag !== undefined ? cleanTag(tag) : state.tag
    if (!nextTag) return { ok: false, error: 'invalid-tag' }
    const nextMotto = motto !== undefined ? cleanText(motto, 64) : state.motto
    let nextColour = state.colour
    if (colour !== undefined) {
      if (typeof colour !== 'string' || !GUILD_COLOURS.includes(colour.trim().toLowerCase())) {
        return { ok: false, error: 'invalid-colour' }
      }
      nextColour = colour.trim().toLowerCase()
    }
    state.name = nextName
    state.tag = nextTag
    state.motto = nextMotto
    state.colour = nextColour
    state.updatedAt = now()
    save()
    return { ok: true, guild: snapshot() }
  }

  function invite(peerId, name = 'Driver', actorId) {
    if (!state) return { ok: false, error: 'no-guild' }
    const actor = getActor(actorId)
    if (!actor || rankIndex(actor.rank) < rankIndex('enforcer')) return { ok: false, error: 'forbidden' }
    const pid = cleanPeerId(peerId)
    if (!pid) return { ok: false, error: 'invalid-peer' }
    if (state.members.has(pid)) return { ok: false, error: 'already-member' }
    if (state.invites.size >= MAX_INVITES && !state.invites.has(pid)) return { ok: false, error: 'invites-full' }
    const inv = { id: pid, name: cleanText(name, 24) || 'Driver', by: actor.id, at: now() }
    state.invites.set(pid, inv)
    state.updatedAt = inv.at
    save()
    return { ok: true, invite: { ...inv }, guild: snapshot() }
  }

  function acceptInvite(peerId, name) {
    if (!state) return { ok: false, error: 'no-guild' }
    const pid = cleanPeerId(peerId)
    if (!pid) return { ok: false, error: 'invalid-peer' }
    const inv = state.invites.get(pid)
    if (!inv) return { ok: false, error: 'no-invite' }
    if (state.members.has(pid)) return { ok: false, error: 'already-member' }
    if (state.members.size >= maxMembers) return { ok: false, error: 'guild-full' }
    const member = { id: pid, name: cleanText(name ?? inv.name, 24) || 'Driver', rank: 'runner', joinedAt: now() }
    state.invites.delete(pid)
    state.members.set(pid, member)
    state.updatedAt = member.joinedAt
    save()
    return { ok: true, member: { ...member }, guild: snapshot() }
  }

  function kick(peerId, actorId) {
    if (!state) return { ok: false, error: 'no-guild' }
    const actor = getActor(actorId)
    if (!actor) return { ok: false, error: 'forbidden' }
    const pid = cleanPeerId(peerId)
    if (!pid) return { ok: false, error: 'invalid-peer' }
    const target = state.members.get(pid)
    if (!target) return { ok: false, error: 'not-member' }
    if (target.rank === 'boss') return { ok: false, error: 'cannot-kick-boss' }
    if (actor.id === target.id || rankIndex(actor.rank) <= rankIndex(target.rank)) return { ok: false, error: 'forbidden' }
    state.members.delete(pid)
    state.updatedAt = now()
    save()
    return { ok: true, removed: pid, guild: snapshot() }
  }

  function promote(peerId, actorId) {
    if (!state) return { ok: false, error: 'no-guild' }
    const actor = getActor(actorId)
    if (!actor) return { ok: false, error: 'forbidden' }
    const pid = cleanPeerId(peerId)
    if (!pid) return { ok: false, error: 'invalid-peer' }
    const target = state.members.get(pid)
    if (!target) return { ok: false, error: 'not-member' }
    if (target.rank === 'boss') return { ok: false, error: 'max-rank' }
    const aIdx = rankIndex(actor.rank)
    const tIdx = rankIndex(target.rank)
    if (actor.id === target.id || aIdx <= tIdx || tIdx + 1 >= aIdx) return { ok: false, error: 'forbidden' }
    target.rank = RANKS[tIdx + 1]
    state.updatedAt = now()
    save()
    return { ok: true, member: { ...target }, guild: snapshot() }
  }

  function demote(peerId, actorId) {
    if (!state) return { ok: false, error: 'no-guild' }
    const actor = getActor(actorId)
    if (!actor) return { ok: false, error: 'forbidden' }
    const pid = cleanPeerId(peerId)
    if (!pid) return { ok: false, error: 'invalid-peer' }
    const target = state.members.get(pid)
    if (!target) return { ok: false, error: 'not-member' }
    if (target.rank === 'boss') return { ok: false, error: 'cannot-demote-boss' }
    const aIdx = rankIndex(actor.rank)
    const tIdx = rankIndex(target.rank)
    if (actor.id === target.id || aIdx <= tIdx) return { ok: false, error: 'forbidden' }
    if (tIdx <= 0) return { ok: false, error: 'min-rank' }
    target.rank = RANKS[tIdx - 1]
    state.updatedAt = now()
    save()
    return { ok: true, member: { ...target }, guild: snapshot() }
  }

  function deposit(amount) {
    if (!state) return { ok: false, error: 'no-guild' }
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_TX) return { ok: false, error: 'invalid-amount' }
    const room = MAX_BANK - state.bank
    if (room <= 0) return { ok: false, error: 'bank-full' }
    const delta = Math.min(amount, room)
    state.bank += delta
    state.updatedAt = now()
    save()
    return { ok: true, bank: state.bank, delta }
  }

  function withdraw(amount, actorId) {
    if (!state) return { ok: false, error: 'no-guild' }
    const actor = getActor(actorId)
    if (!actor || rankIndex(actor.rank) < rankIndex('underboss')) return { ok: false, error: 'forbidden' }
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_TX) return { ok: false, error: 'invalid-amount' }
    if (amount > state.bank) return { ok: false, error: 'insufficient-funds' }
    state.bank -= amount
    state.updatedAt = now()
    save()
    return { ok: true, bank: state.bank, delta: -amount }
  }

  function progressGoal(goalId, amount = 1) {
    if (!state) return { ok: false, error: 'no-guild' }
    if (typeof goalId !== 'string') return { ok: false, error: 'invalid-goal' }
    const goal = state.goals.find((g) => g.id === goalId)
    if (!goal) return { ok: false, error: 'invalid-goal' }
    if (!Number.isSafeInteger(amount) || amount <= 0) return { ok: false, error: 'invalid-amount' }
    const wasDone = goal.done
    const add = Math.min(amount, Math.max(0, goal.target - goal.progress))
    goal.progress = Math.min(goal.target, goal.progress + add)
    let completedNow = false
    if (!wasDone && goal.progress >= goal.target) {
      goal.done = true
      completedNow = true
      state.bank = Math.min(MAX_BANK, state.bank + goal.bonus)
    }
    state.updatedAt = now()
    save()
    return { ok: true, goal: { ...goal }, completedNow, bank: state.bank }
  }

  function fitEvent(ev) {
    if (!ev || hasBadKeys(ev)) return null
    const encoded = JSON.stringify(ev)
    return byteLen(encoded) <= MAX_GUILD_EVENT_BYTES ? ev : null
  }

  function rally(name, x, z) {
    if (!state) return null
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > MAX_COORD || Math.abs(z) > MAX_COORD) return null
    const cleanName = cleanText(name, 48)
    if (!cleanName) return null
    const rx = Math.round(x * 10) / 10
    const rz = Math.round(z * 10) / 10
    const at = now()
    const ev = fitEvent({ type: 'guild-rally', guildId: state.id, tag: state.tag, name: cleanName, x: rx, z: rz, by: state.me, at })
    if (!ev) return null
    state.lastRally = { name: cleanName, x: rx, z: rz, by: state.me, at }
    state.updatedAt = at
    save()
    return ev
  }

  function callout(text) {
    if (!state) return null
    const cleanMsg = cleanText(text, 120)
    if (!cleanMsg) return null
    const at = now()
    const ev = fitEvent({ type: 'guild-callout', guildId: state.id, tag: state.tag, text: cleanMsg, by: state.me, at })
    if (!ev) return null
    state.lastCallout = { text: cleanMsg, by: state.me, at }
    state.updatedAt = at
    save()
    return ev
  }

  function syncEvent() {
    if (!state) return null
    return fitEvent({
      type: 'guild-sync',
      guildId: state.id,
      name: state.name,
      tag: state.tag,
      colour: state.colour,
      motto: state.motto,
      count: state.members.size,
      by: state.me,
      at: now(),
    })
  }

  function applyEvent(ev, fromPeer) {
    if (!state) return { ok: false, error: 'no-guild' }
    const sender = cleanPeerId(fromPeer)
    if (!sender) return { ok: false, error: 'invalid-peer' }
    const member = state.members.get(sender)
    if (!member) return { ok: false, error: 'not-member' }
    if (!ev || typeof ev !== 'object' || Array.isArray(ev) || hasBadKeys(ev)) return { ok: false, error: 'invalid-event' }
    if (!EVENT_TYPES.has(ev.type)) return { ok: false, error: 'invalid-type' }
    if (ev.guildId !== state.id) return { ok: false, error: 'wrong-guild' }
    let encoded = ''
    try { encoded = JSON.stringify(ev) } catch { return { ok: false, error: 'invalid-event' } }
    if (byteLen(encoded) > MAX_GUILD_EVENT_BYTES) return { ok: false, error: 'oversized' }
    if (ev.by !== undefined && ev.by !== sender) return { ok: false, error: 'spoofed-sender' }
    const t = now()
    if (!Number.isSafeInteger(ev.at) || ev.at > t + MAX_EVENT_FUTURE_MS || ev.at < t - MAX_EVENT_AGE_MS) {
      return { ok: false, error: 'stale-event' }
    }

    if (ev.type === 'guild-rally') {
      const name = cleanText(ev.name, 48)
      if (!name || !Number.isFinite(ev.x) || !Number.isFinite(ev.z) || Math.abs(ev.x) > MAX_COORD || Math.abs(ev.z) > MAX_COORD) {
        return { ok: false, error: 'invalid-rally' }
      }
      const rx = Math.round(ev.x * 10) / 10
      const rz = Math.round(ev.z * 10) / 10
      state.lastRally = { name, x: rx, z: rz, by: sender, at: ev.at }
      state.updatedAt = t
      save()
      return { ok: true, type: 'guild-rally', event: { type: 'guild-rally', guildId: state.id, tag: state.tag, name, x: rx, z: rz, by: sender, at: ev.at } }
    }

    if (ev.type === 'guild-callout') {
      const text = cleanText(ev.text, 120)
      if (!text) return { ok: false, error: 'invalid-callout' }
      state.lastCallout = { text, by: sender, at: ev.at }
      state.updatedAt = t
      save()
      return { ok: true, type: 'guild-callout', event: { type: 'guild-callout', guildId: state.id, tag: state.tag, text, by: sender, at: ev.at } }
    }

    // guild-sync: only boss/underboss may change guild metadata; members/bank/kicks are never accepted.
    if (rankIndex(member.rank) < rankIndex('underboss')) return { ok: false, error: 'forbidden' }
    const nextName = ev.name !== undefined ? cleanText(ev.name, 24) : state.name
    const nextTag = ev.tag !== undefined ? cleanTag(ev.tag) : state.tag
    if (nextName.length < 3 || !nextTag) return { ok: false, error: 'invalid-sync' }
    state.name = nextName
    state.tag = nextTag
    if (ev.motto !== undefined) state.motto = cleanText(ev.motto, 64)
    if (typeof ev.colour === 'string' && GUILD_COLOURS.includes(ev.colour.trim().toLowerCase())) {
      state.colour = ev.colour.trim().toLowerCase()
    }
    state.updatedAt = t
    save()
    return { ok: true, type: 'guild-sync', event: { type: 'guild-sync', guildId: state.id, name: state.name, tag: state.tag, motto: state.motto, colour: state.colour, by: sender, at: ev.at } }
  }

  return {
    get me() {
      return state ? state.me : defaultId
    },
    get goals() {
      return state ? state.goals.map((g) => ({ ...g })) : []
    },
    setMe,
    create,
    join,
    leave,
    rename,
    invite,
    acceptInvite,
    kick,
    promote,
    demote,
    deposit,
    withdraw,
    progressGoal,
    rally,
    callout,
    syncEvent,
    applyEvent,
    snapshot,
    save,
    reset,
  }
}
