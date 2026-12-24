import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DECKS } from '../src/decks.js'
import { toRoman, tarotRomanRank } from '../src/tarotNumbers.js'

test('Roman numeral conversion produces 78 distinct labels', () => {
  const values = Array.from({ length: 78 }, (_, i) => toRoman(i + 1))
  assert.equal(new Set(values).size, 78)
  assert.equal(values[0], 'I')
  assert.equal(values[39], 'XL')
  assert.equal(values[77], 'LXXVIII')
  assert.equal(toRoman(79), '')
})

test('all Tarot faces have rank labels without changing Lenormand', () => {
  assert.equal(DECKS.tarot.length, 78)
  for (const card of DECKS.tarot) assert.ok(tarotRomanRank(card), card.id)
  for (const card of DECKS.lenormand) assert.equal(tarotRomanRank(card), '')
  assert.equal(tarotRomanRank({ id: 'major-0' }), '0')
  assert.equal(tarotRomanRank({ id: 'major-21' }), 'XXI')
  assert.equal(tarotRomanRank({ id: 'minor-pentacles-8', isReversed: true }), 'VIII')
  assert.equal(tarotRomanRank({ id: 'minor-cups-A' }), 'I')
  assert.equal(tarotRomanRank({ id: 'minor-cups-K' }), 'XIV')
})
