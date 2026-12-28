// Local profiles (accounts) on this one PC. There are no passwords and no online accounts:
// a profile is only a name the player picks, and everything under it is a separate save in
// this browser's localStorage on this computer. Nothing is sent anywhere.
//
// Every save the game already made under a `need-for-kassie:*` key (wallet, story progress,
// garage builds, crew ranks, network standing, zone stars, boards, street name, inventory,
// the wanted docket, ...) is kept per profile by prefixing the key with the profile id:
//
//   need-for-kassie:wallet:1            (the old single profile)
//     -> need-for-kassie:p1:wallet:1    (profile p1)
//
// The game threads a storage object through its modules (createWallet(storage),
// createCrime(storage), world.js's `storage`, ...), so a profile is just a storage wrapper
// that rewrites keys on the way through. Modules keep using their original key strings.
//
// The garage save used to live in the bare `localStorage.needForKassie` property; inside a
// profile it is the key `need-for-kassie:garage:1`.
//
// Migration: the first time this runs on a browser that already has a single-profile save,
// every legacy key is moved, losslessly, into the first profile ("Player 1") and the old
// keys are removed. It runs once (the registry key below records that it has) and is safe
// to call again. Deleting a profile removes only keys with that profile's prefix.
//
// Keys that are not `need-for-kassie:*` (the device preferences `kassie-age`,
// `kassie-voice-rating`, `kassie-satnav`, ad consent, ...) are not per-profile saves and
// pass through the wrapper unchanged, shared by every profile on this PC.
//
//   const accounts = createAccounts(localStorage)   // migrates a legacy save on first run
//   accounts.list()                                 // [{ id, name, created }]
//   accounts.active()                               // the current profile, or null
//   accounts.create('Lerato')                       // -> { id: 'p2', name: 'Lerato', ... }
//   accounts.rename('p2', 'Lerato M')
//   accounts.remove('p2')                           // deletes only p2's keys
//   accounts.switchTo('p2')                         // persistent; the game reloads into it
//   const store = accounts.storageFor('p2')         // namespaced { getItem, setItem, removeItem }
//   const store = activeStorage(localStorage)       // the active profile's store (cached manager)
//
// A storage only needs getItem/setItem/removeItem. Enumeration (for migration and delete)
// uses a Map-backed fake's `data`, the standard length/key(i) pair, or keys() when present,
// and falls back to probing the saves the game is known to write.

export const REGISTRY_KEY = 'need-for-kassie:accounts:1'
export const LEGACY_PREFIX = 'need-for-kassie:'
export const GARAGE_KEY = 'need-for-kassie:garage:1'
const BARE_GARAGE_KEY = 'needForKassie'

// The logical keys the game writes, for when a storage cannot be enumerated.
const KNOWN_KEYS = [
  GARAGE_KEY,
  'need-for-kassie:wallet:1',
  'need-for-kassie:career:1',
  'need-for-kassie:career:2',
  'need-for-kassie:saga:1',
  'need-for-kassie:upgrades:1',
  'need-for-kassie:crime:1',
  'need-for-kassie:street:1',
  'need-for-kassie:wanted:1',
  'need-for-kassie:corruption:1',
  'need-for-kassie:blueside:1',
  'need-for-kassie:inventory:1',
  'need-for-kassie:networks:1',
  'need-for-kassie:zones:1',
  'need-for-kassie:boards:1',
  'need-for-kassie:takedowns:1',
  'need-for-kassie:hustle:1',
  'need-for-kassie:licence:1',
  'need-for-kassie:rewards:1',
  'need-for-kassie:investigation:1',
  'need-for-kassie:gun:1',
  'need-for-kassie:venues:1',
  'need-for-kassie:played:1',
  'need-for-kassie:court:1',
  'need-for-kassie:tolls:1',
  'need-for-kassie:precincts:1',
  'need-for-kassie:online-consent:1',
  'need-for-kassie:adviews:1',
  'need-for-kassie:empire:1',
  'need-for-kassie:fronts-seen:1',
  'need-for-kassie:trade:1',
  'need-for-kassie:property:1',
  'need-for-kassie:taxifleet:1',
  'need-for-kassie:guild:1',
  'need-for-kassie:moderation:1',
  'need-for-kassie:freewill:1',
  'need-for-kassie:impulse:1',
  'need-for-kassie:street-hero:1',
  'need-for-kassie:room:1',
  'need-for-kassie:i2p-port:1',
  'need-for-kassie:open-mic:1',
  'need-for-kassie:controls:1',
  'need-for-kassie:saga-tone:1',
  'need-for-kassie:tactical:1',
  'need-for-kassie:visions:1',
  'need-for-kassie:worldclock:1',
  'need-for-kassie:deeds:1',
  'need-for-kassie:money:1',
  'need-for-kassie:taxi:1',
  'need-for-kassie:races:1',
  'need-for-kassie:ghosts:1',
  'need-for-kassie:cups:1',
  'need-for-kassie:rivals:1',
  'need-for-kassie:goals:1',
  'need-for-kassie:tutor:1',
  'need-for-kassie:drag:1',
  'need-for-kassie:legacy:1',
  'need-for-kassie:dossiers:1',
  'need-for-kassie:tunes:1',
  'need-for-kassie:wear:1',
  'need-for-kassie:fuel:1',
  'need-for-kassie:keepers:1',
  'need-for-kassie:sugar:1',
  'need-for-kassie:stokvel:1',
  'need-for-kassie:mastery:1',
  'need-for-kassie:description:1',
  'need-for-kassie:kssfaces:1',
  'need-for-kassie:grid:1',
  'need-for-kassie:climate:1',
  'need-for-kassie:view:1',
]
// Simmonds Dash records are per vehicle: need-for-kassie:simmonds:1:<vehicle>.
for (let v = 0; v < 24; v++) KNOWN_KEYS.push(`need-for-kassie:simmonds:1:${v}`)

export function memoryStorage() {
  const data = new Map()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  }
}

function rawStorage() {
  try {
    const s = globalThis.localStorage
    s?.getItem?.(REGISTRY_KEY)
    return s ?? null
  } catch {
    return null
  }
}

// Which saves the browser refused (storage full or blocked). Most savers go on without a word, as a game
// should; the page listens here so the player hears of it once (savewarn.js).
const refused = new Set()
let onRefused = null
export function watchSaves(fn) {
  onRefused = fn
  fn?.(refused.size)
}
function outcome(key, ok) {
  if (ok === !refused.has(key)) return
  if (ok) refused.delete(key)
  else refused.add(key)
  onRefused?.(refused.size)
}
// False when there is no storage at all, and everything lives only as long as the page.
export const canKeep = () => rawStorage() !== null

const rawGet = (raw, k) => {
  try {
    return raw?.getItem?.(k) ?? null
  } catch {
    return null
  }
}
const rawSet = (raw, k, v) => {
  try {
    raw?.setItem?.(k, v)
    return true
  } catch {
    return false
  }
}
function rawRemove(raw, k) {
  try {
    if (typeof raw?.removeItem === 'function') return raw.removeItem(k)
  } catch {}
  try {
    if (raw?.data instanceof Map) return raw.data.delete(k)
  } catch {}
  return false
}
function rawKeys(raw) {
  const out = []
  try {
    if (raw?.data instanceof Map) out.push(...raw.data.keys())
    else if (typeof raw?.length === 'number' && typeof raw?.key === 'function') {
      for (let i = 0; i < raw.length; i++) {
        const k = raw.key(i)
        if (k != null) out.push(k)
      }
    } else if (typeof raw?.keys === 'function') out.push(...raw.keys())
  } catch {}
  return [...new Set(out)]
}

// The stored key for a logical key inside one profile. The registry is shared, other
// `need-for-kassie:*` keys gain the profile prefix, and anything else passes through.
export function accountKey(id, key) {
  key = String(key)
  if (key === REGISTRY_KEY) return key
  if (key === BARE_GARAGE_KEY) return `${LEGACY_PREFIX}${id}:garage:1`
  if (key.startsWith(LEGACY_PREFIX)) return `${LEGACY_PREFIX}${id}:${key.slice(LEGACY_PREFIX.length)}`
  return key
}
export const accountPrefix = (id) => `${LEGACY_PREFIX}${id}:`
const PROFILE_KEY = /^need-for-kassie:p\d+:/
// A legacy single-profile key: a need-for-kassie:* key that is not the registry or already
// namespaced under a profile id. (Checked during migration.)
export const isLegacyKey = (key) =>
  typeof key === 'string' && key.startsWith(LEGACY_PREFIX) && key !== REGISTRY_KEY && !PROFILE_KEY.test(key)

const cleanName = (name, fallback = 'Player') => {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 24)
  return n || fallback
}

export function createAccounts(rawIn) {
  const raw = rawIn ?? rawStorage() ?? memoryStorage()
  const load = () => {
    try {
      const s = JSON.parse(rawGet(raw, REGISTRY_KEY) ?? 'null')
      if (s && Array.isArray(s.accounts)) return s
    } catch {}
    return null
  }
  const save = (s) => rawSet(raw, REGISTRY_KEY, JSON.stringify(s))

  // Move every legacy single-profile save into profile `id`, losslessly, then remove the
  // old keys. Only called when no registry exists yet, so no namespaced keys can be swept up.
  function migrateInto(id) {
    const found = new Set(rawKeys(raw))
    for (const k of KNOWN_KEYS) if (rawGet(raw, k) !== null) found.add(k)
    if (rawGet(raw, BARE_GARAGE_KEY) !== null) found.add(BARE_GARAGE_KEY)
    for (const k of found) {
      if (k !== BARE_GARAGE_KEY && !isLegacyKey(k)) continue
      const dest = accountKey(id, k)
      const value = rawGet(raw, k)
      if (value === null) continue
      if (rawGet(raw, dest) === null) rawSet(raw, dest, value)
      // Storage full: the old key is the only copy, so it stays.
      if (rawGet(raw, dest) !== null) rawRemove(raw, k)
    }
  }

  function ensure() {
    let s = load()
    if (!s) {
      const first = { id: 'p1', name: 'Player 1', created: Date.now() }
      s = { v: 1, next: 2, active: first.id, accounts: [first] }
      migrateInto(first.id)
      save(s)
      return s
    }
    s.accounts = s.accounts.filter((a) => a && typeof a.id === 'string')
    if (!s.accounts.length) {
      const first = { id: 'p1', name: 'Player 1', created: Date.now() }
      s = { v: 1, next: 2, active: first.id, accounts: [first] }
    }
    if (!Number.isInteger(s.next) || s.next < 2) s.next = s.accounts.length + 1
    if (!s.accounts.some((a) => a.id === s.active)) s.active = s.accounts[0].id
    return s
  }
  ensure()

  const manager = {
    raw,
    // Idempotent: safe for a migrated browser (the registry exists, nothing moves twice).
    ensureMigrated: () => (ensure(), manager),
    list: () => ensure().accounts.map((a) => ({ ...a })),
    active: () => {
      const s = ensure()
      return { ...s.accounts.find((a) => a.id === s.active) }
    },
    activeId: () => ensure().active,
    create(name) {
      const s = ensure()
      const account = { id: 'p' + s.next, name: cleanName(name, 'Player ' + s.next), created: Date.now() }
      s.next += 1
      s.accounts.push(account)
      save(s)
      return { ...account }
    },
    rename(id, name) {
      const s = ensure()
      const a = s.accounts.find((x) => x.id === id)
      if (!a) return null
      a.name = cleanName(name, a.name)
      save(s)
      return { ...a }
    },
    switchTo(id) {
      const s = ensure()
      if (!s.accounts.some((a) => a.id === id)) return false
      s.active = id
      save(s)
      return true
    },
    // Remove one profile's keys (and only its keys), then drop it from the registry.
    // Deleting the last profile leaves a fresh empty first profile, so there is always
    // somewhere to play. Returns true when a profile was removed.
    remove(id) {
      const s = ensure()
      const at = s.accounts.findIndex((a) => a.id === id)
      if (at < 0) return false
      const prefix = accountPrefix(id)
      const doomed = new Set(rawKeys(raw).filter((k) => typeof k === 'string' && k.startsWith(prefix)))
      for (const k of KNOWN_KEYS) {
        const nk = accountKey(id, k)
        if (rawGet(raw, nk) !== null) doomed.add(nk)
      }
      for (const k of doomed) rawRemove(raw, k)
      s.accounts.splice(at, 1)
      if (!s.accounts.length) s.accounts.push({ id: 'p' + s.next, name: 'Player 1', created: Date.now() }), s.next += 1
      if (!s.accounts.some((a) => a.id === s.active)) s.active = s.accounts[0].id
      save(s)
      return true
    },
    // A storage bound to one profile: the ordinary getItem/setItem/removeItem the game's
    // modules already use, with keys rewritten into that profile's namespace.
    storageFor(id) {
      const target = id ?? ensure().active
      return {
        accountId: target,
        getItem: (k) => rawGet(raw, accountKey(target, k)),
        setItem: (k, v) => {
          // Fails as localStorage does, so the savers can say that nothing was kept.
          const key = accountKey(target, k), ok = rawSet(raw, key, v)
          outcome(key, ok)
          if (!ok) throw new Error('Storage unavailable')
        },
        removeItem: (k) => rawRemove(raw, accountKey(target, k)),
        // This profile's logical keys (handy for checks and tools; unused by the modules).
        keys: () => {
          const prefix = accountPrefix(target)
          const out = new Set()
          for (const k of rawKeys(raw))
            if (typeof k === 'string' && k.startsWith(prefix)) out.add(LEGACY_PREFIX + k.slice(prefix.length))
          for (const k of KNOWN_KEYS) if (rawGet(raw, accountKey(target, k)) !== null) out.add(k)
          return [...out]
        },
      }
    },
  }
  manager.deleteAccount = manager.remove
  manager.setActive = manager.switchTo
  Object.defineProperty(manager, 'storage', {
    enumerable: true,
    get: () => manager.storageFor(manager.activeId()),
  })
  return manager
}
export const createAccountManager = createAccounts
export const initAccounts = createAccounts

// One manager per raw storage, so the module singletons (career.js wallet, crime.js, ...)
// and game.js all read the same registry and bind to the same active profile.
const managers = new WeakMap()
let memoryManager = null
export function accountsFor(rawIn) {
  const raw = rawIn ?? rawStorage()
  if (!raw) return (memoryManager ??= createAccounts(memoryStorage()))
  let m = managers.get(raw)
  if (!m) managers.set(raw, (m = createAccounts(raw)))
  return m
}
// The active profile's namespaced storage for a raw storage (the browser's by default).
export function activeStorage(rawIn) {
  return accountsFor(rawIn).storage
}
// A standalone namespaced storage for one profile.
export function accountStorage(rawIn, id) {
  return accountsFor(rawIn).storageFor(id)
}
export const namespacedStorage = accountStorage
export const storageForAccount = accountStorage
