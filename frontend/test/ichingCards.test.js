import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DECK_INFO,DECKS,buildSpread,shuffleDeck,cardImage } from '../src/decks.js'
import { DEFAULT_PREFS, DECK_CHOICES,loadPrefs,savePrefs } from '../src/prefs.js'
import { acceptReport,isReadingReport } from '../src/report.js'
const trigrams={乾:'111',兑:'110',离:'101',震:'100',巽:'011',坎:'010',艮:'001',坤:'000'}
test('易经优先，64 卦按今本卦序且卦象和图像严格对应',()=>{
 assert.equal(Object.keys(DECK_INFO)[0],'iching')
 assert.equal(DECK_CHOICES[0].value,'iching')
 assert.equal(DEFAULT_PREFS.deck,'iching')
 const seed=JSON.parse(readFileSync(new URL('../../knowledge/cards_seed.json',import.meta.url),'utf8'))
 assert.equal(DECKS.iching.length,64)
 assert.equal(new Set(DECKS.iching.map(c=>c.lines)).size,64)
 assert.equal(seed.cards.filter(c=>c.deck==='iching').length,64)
 assert.equal(seed.topics.filter(c=>c.deck==='iching').length,256)
 DECKS.iching.forEach((card,i)=>{
  assert.equal(card.id,`yi-${i+1}`)
  assert.equal(card.lines,trigrams[card.lower]+trigrams[card.upper])
  assert.equal(card.image,`cards/iching/i${String(i+1).padStart(2,'0')}.webp`)
  const row=seed.cards.find(x=>x.card_id===card.id)
  assert.equal(row.name_cn,card.name)
  assert.equal(row.image,card.image)
  assert.equal(row.reversed,'')
  assert.ok(card.classical&&card.xiang&&card.upright)
  const data=readFileSync(new URL('../public/'+card.image,import.meta.url))
  assert.equal(data.toString('ascii',8,12),'WEBP')
  assert.equal(cardImage({id:card.id}),card.image)
 })
})
test('易经随机与三卦牌阵独立，且报告无正逆位',()=>{
 const deck=shuffleDeck({deckKey:'iching',allowReversed:true})
 assert.equal(new Set(deck.map(c=>c.id)).size,64)
 assert.ok(deck.every(c=>!c.isReversed))
 const spread=buildSpread({deckKey:'iching',picks:deck.slice(0,3),layout:'relationship'})
 assert.deepEqual(spread.cards.map(c=>c.position),['处境','关键','行动'])
 assert.equal(spread.layout,'timeline')
 const report={version:1,deck:'iching',question:'如何准备？',overview:'先审视条件',synthesis:'区分各步',reflection:'有什么可以做？',actions:['整理信息'],cards:spread.cards.map(c=>({cardId:c.id,name:c.name,position:c.position,orientation:'none',interpretation:'结合卦象理解当前处境。'}))}
 assert.ok(isReadingReport(report))
 assert.ok(acceptReport(report,spread))
 report.cards[0].orientation='upright'
 assert.equal(acceptReport(report,spread),null)
})
test('旧用户一次迁移至易经默认，新用户可持久保存自选牌组',()=>{
 const db=new Map([['shike:prefs:v1',JSON.stringify({deck:'tarot',count:3,style:'detailed'})]])
 globalThis.window={localStorage:{getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)}}
 try {
  assert.equal(loadPrefs().deck,'iching')
  assert.equal(loadPrefs().count,3)
  savePrefs({...loadPrefs(),deck:'lenormand'})
  assert.equal(loadPrefs().deck,'lenormand')
 } finally {delete globalThis.window}
})
