import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createAccounts,
  accountsFor,
  activeStorage,
  accountKey,
  accountPrefix,
  isLegacyKey,
  memoryStorage,
  REGISTRY_KEY,
} from '../public/accounts.js'
import { createWallet } from '../public/career.js'
import { createCrime } from '../public/crime.js'
import { createReputation } from '../public/reputation.js'
import { createWanted } from '../public/wanted.js'

// A localStorage-shaped fake: getItem/setItem/removeItem plus length/key(i) enumeration.
function store(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    get length() {
      return data.size
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  }
}

test('a fresh browser gets one empty first profile and namespaced keys', () => {
  const raw = store()
  const accounts = createAccounts(raw)
  assert.deepEqual(accounts.list().map((a) => a.name), ['Player 1'])
  assert.equal(accounts.active().name, 'Player 1')
  const store1 = accounts.storageFor(accounts.activeId())
  store1.setItem('need-for-kassie:wallet:1', '{"cash":1}')
  assert.equal(raw.getItem(`${accountPrefix(accounts.activeId())}wallet:1`), '{"cash":1}')
  assert.equal(raw.getItem('need-for-kassie:wallet:1'), null, 'nothing leaks to the legacy key')
  assert.ok(raw.getItem(REGISTRY_KEY), 'the registry is recorded')
})

test('key mapping: profiles prefix need-for-kassie keys, the rest passes through', () => {
  assert.equal(accountKey('p1', 'need-for-kassie:wallet:1'), 'need-for-kassie:p1:wallet:1')
  assert.equal(accountKey('p2', 'need-for-kassie:simmonds:1:3'), 'need-for-kassie:p2:simmonds:1:3')
  assert.equal(accountKey('p1', 'needForKassie'), 'need-for-kassie:p1:garage:1')
  assert.equal(accountKey('p1', REGISTRY_KEY), REGISTRY_KEY, 'the registry stays shared')
  assert.equal(accountKey('p1', 'kassie-voice-rating'), 'kassie-voice-rating', 'device prefs stay global')
  assert.equal(isLegacyKey('need-for-kassie:wallet:1'), true)
  assert.equal(isLegacyKey(REGISTRY_KEY), false)
  assert.equal(isLegacyKey('kassie-age'), false)
})

test('an existing single-profile save migrates losslessly into the first profile', () => {
  const wallet = JSON.stringify({ cash: 12345, earned: 999, spent: 1, owned: [0, 2], paid: ['story:fare'], log: [] })
  const raw = store({
    'need-for-kassie:wallet:1': wallet,
    'need-for-kassie:career:2': '7',
    'need-for-kassie:crime:1': '{"jobs":{"syndicate":3,"inkabi":0},"best":{"syndicate":1,"inkabi":0}}',
    'need-for-kassie:street:1': '{"score":130,"owned":["scanner"],"on":true}',
    'need-for-kassie:wanted:1': '{"points":200,"floor":2,"marked":0,"charges":{}}',
    'need-for-kassie:simmonds:1:2': '12.5',
    needForKassie: '{"v":2,"car":2}',
    'kassie-age': '18',
    'kassie-voice-rating': 'mild',
  })
  const accounts = createAccounts(raw)
  const id = accounts.activeId()
  // Values survive under the profile's keys, byte for byte...
  assert.equal(raw.getItem(`need-for-kassie:${id}:wallet:1`), wallet)
  assert.equal(raw.getItem(`need-for-kassie:${id}:career:2`), '7')
  assert.equal(raw.getItem(`need-for-kassie:${id}:simmonds:1:2`), '12.5')
  assert.equal(JSON.parse(raw.getItem(`need-for-kassie:${id}:garage:1`)).car, 2)
  // ...the old keys are gone...
  for (const k of ['need-for-kassie:wallet:1', 'need-for-kassie:career:2', 'need-for-kassie:crime:1', 'need-for-kassie:simmonds:1:2', 'needForKassie'])
    assert.equal(raw.getItem(k), null, k + ' moved')
  // ...device preferences are untouched and still global...
  assert.equal(raw.getItem('kassie-age'), '18')
  assert.equal(raw.getItem('kassie-voice-rating'), 'mild')
  // ...and the modules read the migrated save as their own.
  assert.equal(createWallet(accounts.storageFor(id)).cash, 12345)
  assert.equal(createCrime(accounts.storageFor(id)).jobs('syndicate'), 3)
  assert.equal(createReputation(accounts.storageFor(id)).level, 2)
  assert.equal(createWanted(accounts.storageFor(id)).level, 2)
})

test('migration runs once: a second manager changes nothing', () => {
  const raw = store({ 'need-for-kassie:wallet:1': '{"cash":5,"earned":0,"spent":0}' })
  const first = createAccounts(raw)
  const before = [...raw.data.entries()].sort()
  const second = createAccounts(raw)
  assert.deepEqual([...raw.data.entries()].sort(), before)
  assert.equal(second.activeId(), first.activeId())
  assert.equal(second.list().length, 1)
})

test('migration also works on a storage that cannot be enumerated', () => {
  // The minimal fake the older module tests use: a Map behind getItem/setItem, no length/key,
  // and no removeItem. Known saves are probed instead.
  const data = new Map(Object.entries({ 'need-for-kassie:wallet:1': '{"cash":42,"earned":0,"spent":0}', 'need-for-kassie:crime:1': '{}' }))
  const raw = { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
  const accounts = createAccounts(raw)
  const id = accounts.activeId()
  assert.equal(JSON.parse(data.get(`need-for-kassie:${id}:wallet:1`)).cash, 42)
  assert.equal(data.has('need-for-kassie:wallet:1'), false, 'legacy key removed without removeItem')
  accounts.storageFor(id).removeItem('need-for-kassie:wallet:1')
  assert.equal(data.has(`need-for-kassie:${id}:wallet:1`), false)
})

test('two profiles never share a key: wallets and crew ranks stay separate', () => {
  const raw = store()
  const accounts = createAccounts(raw)
  const one = accounts.active()
  const two = accounts.create('Second driver')
  assert.notEqual(two.id, one.id)
  const s1 = accounts.storageFor(one.id)
  const s2 = accounts.storageFor(two.id)
  const w1 = createWallet(s1)
  const w2 = createWallet(s2)
  w1.earn(5000, 'Job')
  assert.equal(w1.cash, 5040)
  assert.equal(w2.cash, 40, 'the second profile starts with start cash')
  w2.earn(90, 'Job')
  const c1 = createCrime(s1)
  const c2 = createCrime(s2)
  c1.done('syndicate', 'parts')
  c1.done('syndicate', 'boost')
  assert.equal(c1.rank('syndicate'), 1)
  assert.equal(c2.rank('syndicate'), 0, 'jobs in one profile do not raise the other')
  assert.equal(c2.jobs('syndicate'), 0)
  // A reload (fresh module instances over the same storage) reads each profile's own save.
  assert.equal(createWallet(s1).cash, 5040)
  assert.equal(createWallet(s2).cash, 130)
  assert.equal(createCrime(s2).jobs('syndicate'), 0)
  // No raw key belongs to both namespaces.
  const keys = [...raw.data.keys()].filter((k) => k.startsWith('need-for-kassie:') && k !== REGISTRY_KEY)
  for (const k of keys) assert.ok(k.startsWith(`need-for-kassie:${one.id}:`) || k.startsWith(`need-for-kassie:${two.id}:`), k)
})

test('switching profile is persistent and rebinds the active storage', () => {
  const raw = store()
  const accounts = createAccounts(raw)
  const firstId = accounts.activeId()
  accounts.storageFor(firstId).setItem('need-for-kassie:career:2', '3')
  const second = accounts.create('  Lerato   M  ')
  assert.equal(second.name, 'Lerato M', 'names are tidied')
  assert.equal(accounts.switchTo(second.id), true)
  assert.equal(accounts.activeId(), second.id)
  assert.equal(accounts.active().name, 'Lerato M')
  assert.equal(accounts.storage.getItem('need-for-kassie:career:2'), null, 'the new profile starts empty')
  assert.equal(accounts.storageFor(firstId).getItem('need-for-kassie:career:2'), '3')
  // A fresh manager (the next page load) opens on the switched-to profile.
  assert.equal(createAccounts(raw).activeId(), second.id)
  assert.equal(accountsFor(raw).activeId(), second.id)
  assert.equal(activeStorage(raw).getItem('need-for-kassie:career:2'), null)
  assert.equal(accounts.switchTo('nope'), false)
})

test('renaming a profile keeps its saves and updates the registry', () => {
  const raw = store()
  const accounts = createAccounts(raw)
  const a = accounts.create('Temp')
  accounts.storageFor(a.id).setItem('need-for-kassie:crime:1', '{"jobs":{"syndicate":9,"inkabi":0},"best":{"syndicate":3,"inkabi":0}}')
  assert.equal(accounts.rename(a.id, '  New   name ').name, 'New name')
  assert.equal(accounts.list().find((x) => x.id === a.id).name, 'New name')
  assert.equal(createCrime(accounts.storageFor(a.id)).jobs('syndicate'), 9)
  assert.equal(accounts.rename('missing', 'X'), null)
})

test('deleting a profile removes only its keys', () => {
  const raw = store()
  const accounts = createAccounts(raw)
  const keep = accounts.active()
  const gone = accounts.create('Delete me')
  accounts.storageFor(keep.id).setItem('need-for-kassie:wallet:1', '{"cash":1,"earned":0,"spent":0}')
  accounts.storageFor(gone.id).setItem('need-for-kassie:wallet:1', '{"cash":2,"earned":0,"spent":0}')
  accounts.storageFor(gone.id).setItem('need-for-kassie:crime:1', '{}')
  accounts.storageFor(gone.id).setItem('need-for-kassie:simmonds:1:0', '9.9')
  raw.setItem('kassie-age', '18')
  assert.equal(accounts.remove(gone.id), true)
  assert.deepEqual(accounts.list().map((a) => a.id), [keep.id])
  assert.equal(raw.getItem(accountKey(gone.id, 'need-for-kassie:wallet:1')), null)
  assert.equal(raw.getItem(accountKey(gone.id, 'need-for-kassie:crime:1')), null)
  assert.equal(raw.getItem(accountKey(gone.id, 'need-for-kassie:simmonds:1:0')), null)
  assert.equal(raw.getItem(accountKey(keep.id, 'need-for-kassie:wallet:1')), '{"cash":1,"earned":0,"spent":0}', 'the other profile is intact')
  assert.equal(raw.getItem('kassie-age'), '18', 'device prefs are not a profile save')
  assert.equal(accounts.remove(gone.id), false, 'already gone')
})

test('deleting the active (and last) profile leaves a playable fresh profile', () => {
  const raw = store()
  const accounts = createAccounts(raw)
  const only = accounts.active()
  accounts.storageFor(only.id).setItem('need-for-kassie:wallet:1', '{"cash":9,"earned":0,"spent":0}')
  assert.equal(accounts.remove(only.id), true)
  assert.equal(accounts.list().length, 1)
  assert.notEqual(accounts.activeId(), only.id)
  assert.equal(accounts.storage.getItem('need-for-kassie:wallet:1'), null, 'the fresh profile is empty')
  assert.equal(raw.getItem(accountKey(only.id, 'need-for-kassie:wallet:1')), null, 'the deleted profile\u2019s keys are gone')

  const other = accounts.create('Other')
  accounts.switchTo(other.id)
  accounts.remove(other.id)
  assert.equal(accounts.activeId(), accounts.list()[0].id, 'falls back to a remaining profile')
})

test('the in-memory fallback keeps profiles apart without a browser', () => {
  const raw = memoryStorage()
  const accounts = createAccounts(raw)
  const a = accounts.create('A')
  accounts.storageFor(accounts.activeId()).setItem('need-for-kassie:wallet:1', 'one')
  accounts.storageFor(a.id).setItem('need-for-kassie:wallet:1', 'two')
  assert.equal(accounts.storageFor(accounts.activeId()).getItem('need-for-kassie:wallet:1'), 'one')
  assert.equal(accounts.storageFor(a.id).getItem('need-for-kassie:wallet:1'), 'two')
})
