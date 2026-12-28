import test from 'node:test'
import assert from 'node:assert/strict'
import { accountStorage, memoryStorage, watchSaves } from '../public/accounts.js'
import { createSaveWarning, TEXT } from '../public/savewarn.js'

const page = () => {
  const el = () => ({ hidden: false, kids: [], setAttribute() {}, append(...k) { this.kids.push(...k) }, get firstChild() { return this.kids[0] } })
  return { body: el(), createElement: el }
}

test('a refused save is told once and taken back when it works again', () => {
  const raw = memoryStorage(), set = raw.setItem
  const store = accountStorage(raw), doc = page()
  createSaveWarning(doc, true)
  assert.equal(doc.body.kids.length, 0, 'nothing is shown while saving works')
  raw.setItem = () => { throw new Error('full') }
  assert.throws(() => store.setItem('need-for-kassie:goals:1', 'a'))
  assert.throws(() => store.setItem('need-for-kassie:taxi:1', 'b'))
  const box = doc.body.kids[0]
  assert.equal(doc.body.kids.length, 1)
  assert.equal(box.firstChild.textContent, TEXT.full)
  // Closed by the player: the same save failing again does not bring it back.
  box.kids[1].onclick()
  assert.throws(() => store.setItem('need-for-kassie:goals:1', 'a'))
  assert.equal(box.hidden, true)
  raw.setItem = set
  store.setItem('need-for-kassie:goals:1', 'a')
  assert.equal(box.hidden, false, 'one of the two is still not kept')
  store.setItem('need-for-kassie:taxi:1', 'b')
  assert.equal(box.hidden, true)
  watchSaves(null)
})

test('a browser with no storage says so at once', () => {
  const doc = page()
  createSaveWarning(doc, false)
  assert.equal(doc.body.kids[0].firstChild.textContent, TEXT.none)
  watchSaves(null)
})
