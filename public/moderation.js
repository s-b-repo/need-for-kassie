// Client-side player moderation (browser + Node safe, zero Node-only imports).
//
// Strictly local protection: muting, hiding, blocking, or reporting a player removes or suppresses
// them inside YOUR OWN view/session while you remain in the same world. Zero auto-ban power over
// anyone else. Persisted under need-for-kassie:moderation:1.

export const MODERATION_KEY = 'need-for-kassie:moderation:1'
export const MAX_MOD_LIST = 200
export const MAX_REPORTS = 100
export const MAX_REASON_LEN = 48
export const MAX_NOTE_LEN = 160
export const DEFAULT_REPORT_COOLDOWN_MS = 30_000

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const PEER_ID_RE = /^[A-Za-z0-9_:-]{3,64}$/
const CTRL_RE = /[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
const UNSAFE_SCHEME_RE = /\b(?:javascript|vbscript|data)\s*:/gi

function hasBadKeys(v, depth = 0) {
  if (!v || typeof v !== 'object') return false
  if (depth > 5) return true
  if (Array.isArray(v)) {
    for (const item of v) if (hasBadKeys(item, depth + 1)) return true
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k)) return true
    return false
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || hasBadKeys(v[k], depth + 1)) return true
  }
  return false
}

function cleanText(raw, maxLen) {
  if (typeof raw !== 'string') return ''
  const cleaned = raw.replace(CTRL_RE, '').replace(UNSAFE_SCHEME_RE, '').replace(/\s+/g, ' ').trim()
  const escaped = cleaned.replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return escaped.length <= maxLen ? escaped : escaped.slice(0, maxLen).trimEnd()
}

export function cleanPeerId(id) {
  if (typeof id !== 'string') return null
  const s = id.trim()
  if (!s || BAD_KEYS.has(s) || !PEER_ID_RE.test(s)) return null
  return s
}

function setBounded(map, id, entry, max = MAX_MOD_LIST) {
  if (map.has(id)) map.delete(id)
  while (map.size >= max) map.delete(map.keys().next().value)
  map.set(id, entry)
}

function loadEntryList(arr, max = MAX_MOD_LIST) {
  const map = new Map()
  if (!Array.isArray(arr)) return map
  for (const item of arr) {
    if (!item || typeof item !== 'object' || hasBadKeys(item)) continue
    const pid = cleanPeerId(item.peerId)
    if (!pid) continue
    setBounded(map, pid, {
      peerId: pid,
      reason: cleanText(item.reason ?? '', MAX_REASON_LEN),
      at: Number.isSafeInteger(item.at) && item.at >= 0 ? item.at : 0,
    }, max)
  }
  return map
}

function loadReports(arr) {
  const out = []
  if (!Array.isArray(arr)) return out
  for (const item of arr) {
    if (!item || typeof item !== 'object' || hasBadKeys(item)) continue
    const pid = cleanPeerId(item.peerId)
    if (!pid) continue
    const reportId = typeof item.reportId === 'string' && /^[A-Za-z0-9_-]{3,40}$/.test(item.reportId)
      ? item.reportId
      : `r-${out.length + 1}`
    out.push({
      reportId,
      peerId: pid,
      reason: cleanText(item.reason ?? 'other', MAX_REASON_LEN) || 'other',
      note: cleanText(item.note ?? '', MAX_NOTE_LEN),
      at: Number.isSafeInteger(item.at) && item.at >= 0 ? item.at : 0,
      localOnly: true,
    })
  }
  return out.length > MAX_REPORTS ? out.slice(out.length - MAX_REPORTS) : out
}

function loadState(storage) {
  let raw = null
  try { raw = storage?.getItem?.(MODERATION_KEY) ?? null } catch { return null }
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 128 * 1024) return null
  let parsed = null
  try { parsed = JSON.parse(raw) } catch { return null }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || hasBadKeys(parsed)) return null
  if (parsed.v !== 1) return null
  return {
    muted: loadEntryList(parsed.muted),
    hidden: loadEntryList(parsed.hidden),
    blocked: loadEntryList(parsed.blocked),
    reports: loadReports(parsed.reports),
  }
}

export function createModeration(storage = null, opts = {}) {
  const now = typeof opts.now === 'function' ? opts.now : Date.now
  const maxList = Number.isInteger(opts.maxList) && opts.maxList >= 1 && opts.maxList <= MAX_MOD_LIST ? opts.maxList : MAX_MOD_LIST
  const maxReports = Number.isInteger(opts.maxReports) && opts.maxReports >= 1 && opts.maxReports <= MAX_REPORTS ? opts.maxReports : MAX_REPORTS
  const reportCooldownMs = Number.isInteger(opts.reportCooldownMs) && opts.reportCooldownMs >= 0 ? opts.reportCooldownMs : DEFAULT_REPORT_COOLDOWN_MS

  const loaded = loadState(storage)
  const muted = loaded ? loaded.muted : new Map()
  const hidden = loaded ? loaded.hidden : new Map()
  const blocked = loaded ? loaded.blocked : new Map()
  const reports = loaded ? loaded.reports : []
  const lastReportAt = new Map()
  let reportSeq = reports.length

  for (const r of reports) {
    const prev = lastReportAt.get(r.peerId) ?? 0
    if (r.at > prev) lastReportAt.set(r.peerId, r.at)
  }

  function list() {
    return {
      muted: [...muted.values()].map((e) => ({ ...e })),
      hidden: [...hidden.values()].map((e) => ({ ...e })),
      blocked: [...blocked.values()].map((e) => ({ ...e })),
      reports: reports.map((r) => ({ ...r })),
    }
  }

  function save() {
    try {
      const payload = { v: 1, ...list() }
      storage?.setItem?.(MODERATION_KEY, JSON.stringify(payload))
      return true
    } catch {
      return false
    }
  }

  function addTo(map, peerId, reason) {
    const id = cleanPeerId(peerId)
    if (!id) return { ok: false, error: 'invalid-peer' }
    const entry = { peerId: id, reason: cleanText(reason ?? '', MAX_REASON_LEN), at: now() }
    setBounded(map, id, entry, maxList)
    save()
    return { ok: true, id, entry: { ...entry } }
  }

  function removeFrom(map, peerId) {
    const id = cleanPeerId(peerId)
    if (!id) return { ok: false, error: 'invalid-peer' }
    const existed = map.delete(id)
    if (existed) save()
    return { ok: existed, id }
  }

  const mute = (peerId, reason = '') => addTo(muted, peerId, reason)
  const unmute = (peerId) => removeFrom(muted, peerId)
  const hide = (peerId, reason = '') => addTo(hidden, peerId, reason)
  const unhide = (peerId) => removeFrom(hidden, peerId)
  const block = (peerId, reason = '') => addTo(blocked, peerId, reason)
  const unblock = (peerId) => removeFrom(blocked, peerId)

  function report(peerId, reason = 'other', note = '') {
    const id = cleanPeerId(peerId)
    if (!id) return { ok: false, error: 'invalid-peer' }
    const ts = now()
    const prev = lastReportAt.get(id)
    if (prev !== undefined && ts - prev < reportCooldownMs) {
      return { ok: false, error: 'rate-limited', retryAfterMs: reportCooldownMs - (ts - prev) }
    }
    reportSeq++
    const entry = {
      reportId: `r-${ts.toString(36)}-${reportSeq}`,
      peerId: id,
      reason: cleanText(reason ?? 'other', MAX_REASON_LEN) || 'other',
      note: cleanText(note ?? '', MAX_NOTE_LEN),
      at: ts,
      localOnly: true,
    }
    lastReportAt.set(id, ts)
    while (reports.length >= maxReports) reports.shift()
    reports.push(entry)
    save()
    return { ok: true, report: { ...entry } }
  }

  function exportReports() {
    return JSON.stringify({
      v: 1,
      scope: 'local-only',
      exportedAt: now(),
      count: reports.length,
      reports: reports.map((r) => ({ ...r })),
    }, null, 2)
  }

  function allowCar(peerId) {
    const id = cleanPeerId(peerId)
    if (!id) return false
    return !hidden.has(id) && !blocked.has(id)
  }

  function allowMessage(peerId) {
    const id = cleanPeerId(peerId)
    if (!id) return false
    return !muted.has(id) && !blocked.has(id)
  }

  function allowInvite(peerId) {
    const id = cleanPeerId(peerId)
    if (!id) return false
    return !blocked.has(id)
  }

  function reset() {
    muted.clear()
    hidden.clear()
    blocked.clear()
    reports.length = 0
    lastReportAt.clear()
    reportSeq = 0
    try { storage?.removeItem?.(MODERATION_KEY) } catch {}
    return { ok: true }
  }

  return {
    mute,
    unmute,
    hide,
    unhide,
    block,
    unblock,
    report,
    exportReports,
    allowCar,
    allowMessage,
    allowInvite,
    list,
    save,
    reset,
  }
}
