import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DECKS, buildSpread, cardImage, shuffleDeck } from '../src/decks.js'

test('34 张雷诺曼牌图完整、保留传统编号（不含男人/女人），本地 WebP 文件可读取', () => {
  assert.equal(DECKS.lenormand.length, 34)
  assert.equal(new Set(DECKS.lenormand.map(card => card.image)).size, 34)
  assert.ok(!DECKS.lenormand.some(card => card.id === 'len-28' || card.id === 'len-29'))
  DECKS.lenormand.forEach((card) => {
    assert.equal(card.id, `len-${card.num}`)
    assert.equal(card.image, `cards/lenormand/l${String(card.num).padStart(2, '0')}.webp`)
    const image = readFileSync(new URL(`../public/${card.image}`, import.meta.url))
    assert.equal(image.toString('ascii', 0, 4), 'RIFF')
    assert.equal(image.toString('ascii', 8, 12), 'WEBP')
    assert.ok(image.length > 1000, card.id)
    assert.equal(cardImage({ id: card.id }), card.image)
  })
  assert.equal(cardImage({ id: 'len-28' }), '')
  assert.equal(cardImage({ id: 'len-29' }), '')
  assert.equal(cardImage({ id: 'len-37' }), '')
})

test('雷诺曼知识库种子与前端牌图使用一致的 ID 和路径', () => {
  const seed = JSON.parse(readFileSync(new URL('../../knowledge/cards_seed.json', import.meta.url), 'utf8'))
  const cards = seed.cards.filter(card => card.deck === 'lenormand')
  assert.equal(cards.length, 34)
  DECKS.lenormand.forEach(card => {
    const entry = cards.find(item => item.card_id === card.id)
    assert.equal(entry?.image, card.image)
    assert.equal(entry?.name_cn, card.name)
    assert.equal(entry?.reversed, '')
  })
})

test('雷诺曼抽牌保留独立牌位，使用图片但不产生逆位', () => {
  const shuffled = shuffleDeck({ deckKey: 'lenormand', allowReversed: true })
  assert.equal(new Set(shuffled.map(card => card.id)).size, 34)
  assert.ok(shuffled.every(card => card.image && !card.isReversed))
  const spread = buildSpread({ deckKey: 'lenormand', picks: shuffled.slice(0, 3), question: '最近有什么动向？' })
  assert.deepEqual(spread.cards.map(card => card.position), ['背景', '核心', '走向'])
  assert.ok(spread.cards.every(card => card.image))
})