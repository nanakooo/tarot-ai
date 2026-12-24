// Pure helpers keep the card selection independent of animation timing.
export function remainingPicks(deck, taken, size, drawnCount) {
  const excluded = new Set(taken)
  return deck.map((card, index) => ({ card, index }))
    .filter(item => !excluded.has(item.index))
    .slice(0, Math.max(0, size - drawnCount))
}

export function flightOrigin(from, to) {
  if (!from || !to || to.width <= 0 || from.width <= 0) return null
  return {
    x: from.left + from.width / 2 - to.left - to.width / 2,
    y: from.top + from.height / 2 - to.top - to.height / 2,
    scale: from.width / to.width,
  }
}

// Only the still-active batch may commit; a late/duplicate callback is ignored.
export function claimFlight(ref, batch) {
  if (ref.current !== batch || !batch) return null
  ref.current = null
  return batch.items.map(item => item.card)
}

// Numbers identify shuffled slots, not the identity of the hidden card.
export function cardBackNumber(deckKey, index) {
  return deckKey === 'tarot' || deckKey === 'lenormand' ? index + 1 : null
}

// The numbered fans initially begin with slot 1 at the left edge.
export function initialFanOffset(deckKey, half) {
  return deckKey === 'tarot' || deckKey === 'lenormand' ? half : 0
}

export function fanPage(deck, taken, visible, offset, page) {
  const skip = page * visible
  const count = Math.min(visible, deck.length - skip)
  const center = offset + skip - (visible - count) / 2
  const first = Math.round(offset - (visible - 1) / 2) + skip
  const cards = Array.from({ length: count }, (_, slot) => {
    const position = first + slot
    const index = ((position % deck.length) + deck.length) % deck.length
    return { card: deck[index], index, delta: position - center }
  }).filter(({ index }) => !taken.includes(index))
  return { center, cards }
}
