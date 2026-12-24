import { test } from 'node:test'
import assert from 'node:assert/strict'
import { remainingPicks, flightOrigin, claimFlight, cardBackNumber, initialFanOffset, fanPage } from '../src/cardMotionPlan.js'

const deck = ['A', 'B', 'C', 'D', 'E'].map(id => ({ id }))
test('quick draw preserves deck order and excludes a manually selected card', () => {
  assert.deepEqual(remainingPicks(deck, [1], 3, 1).map(item => item.index), [0, 2])
  assert.deepEqual(remainingPicks(deck, [1, 0, 2], 3, 3), [])
  assert.deepEqual(remainingPicks(deck, [], 1, 0).map(item => item.card.id), ['A'])
})
test('flight transform aligns the source and destination centers', () => {
  assert.deepEqual(flightOrigin({ left: 10, top: 100, width: 60, height: 100 }, { left: 100, top: 10, width: 90, height: 150 }), { x: -105, y: 65, scale: 2 / 3 })
  assert.equal(flightOrigin({ width: 0 }, { width: 80 }), null)
})
test('three card flight commits once in order and ignores stale callbacks', () => {
  const old = { items: [{ card: deck[4] }] }
  const batch = { items: deck.slice(0, 3).map(card => ({ card })) }
  const ref = { current: batch }
  assert.equal(claimFlight(ref, old), null)
  assert.deepEqual(claimFlight(ref, batch), deck.slice(0, 3))
  assert.equal(claimFlight(ref, batch), null)
})

test('numbered backs show shuffled positions without exposing card identity', () => {
  assert.equal(cardBackNumber('tarot', 0), 1)
  assert.equal(cardBackNumber('tarot', 77), 78)
  assert.equal(cardBackNumber('lenormand', 35), 36)
  assert.equal(cardBackNumber('iching', 0), null)
  assert.equal(initialFanOffset('tarot', 12.5), 12.5)
  assert.equal(initialFanOffset('lenormand', 12.5), 12.5)
  assert.equal(initialFanOffset('iching', 12.5), 0)
})

test('fan pages cover the full deck once, including after a drag', () => {
  for (const [deckKey, total] of [['tarot', 78], ['lenormand', 36], ['iching', 64]]) {
    const deck = Array.from({ length: total }, (_, index) => index)
    const visible = 26
    const pageCount = Math.ceil(total / visible)
    for (const offset of [initialFanOffset(deckKey, 12.5), total - 4.25]) {
      const pages = Array.from({ length: pageCount }, (_, page) =>
        fanPage(deck, [], visible, offset, page).cards.map(({ index }) => index))
      assert.equal(pages[0].length, visible)
      assert.equal(pages.at(-1).length, total - (pageCount - 1) * visible)
      assert.deepEqual(pages.flat().sort((a, b) => a - b), deck)

      const taken = pages[0][0]
      assert.deepEqual(fanPage(deck, [taken], visible, offset, 0).cards.map(({ index }) => index), pages[0].slice(1))
    }
  }
})
