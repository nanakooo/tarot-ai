import test from 'node:test'
import assert from 'node:assert/strict'
import { DECKS, buildSpread } from '../src/decks.js'
import { buildRequestBody, streamChatMessage, resumeSpread, saveChat, loadChat, completeReading, hasReadingSpread, planQuestionSend } from '../src/chat.js'
import { acceptReport, isReadingReport, reportContext } from '../src/report.js'

const spread = buildSpread({ picks: [DECKS.tarot[0]], question: '想换工作' })
const card = { role: 'assistant', kind: 'spread', spread, id: 'old', pending: true }
const question = { role: 'user', content: '那明天呢？' }
const report = { version: 1, deck: 'tarot', question: spread.question, overview: '先明确目标。',
  cards: [{ cardId: spread.cards[0].id, name: spread.cards[0].name, position: spread.cards[0].position, orientation: 'upright', interpretation: '尝试新的可能。' }],
  synthesis: '联系个人经验。', actions: ['先列清单。'], reflection: '你重视什么？' }

test('空白发送不触发抽牌或追问', () => {
  assert.equal(planQuestionSend([], {}, '  \n '), null)
  assert.equal(planQuestionSend([card], {}, ''), null)
})

test('新对话首次发送自动抽牌，按偏好生成结构化报告请求', () => {
  const welcome = [{ role: 'assistant', content: '你好' }]
  const plan = planQuestionSend(welcome, { deck: 'tarot', count: 3, layout: 'career', allowReversed: false }, '  我的事业如何？  ')
  assert.equal(plan.type, 'draw')
  assert.equal(plan.question, '我的事业如何？')
  assert.equal(plan.spread.question, plan.question)
  assert.equal(new Set(plan.spread.cards.map(item => item.id)).size, 3)
  assert.ok(plan.spread.cards.every(item => !item.isReversed))
  assert.deepEqual(plan.spread.cards.map(item => item.position), ['当前处境', '挑战', '发展建议'])
  const body = buildRequestBody({}, {}, [...welcome, { role: 'user', content: plan.question }, { role: 'assistant', kind: 'spread', spread: plan.spread }])
  assert.equal(body.responseFormat, 'report')
  assert.equal(body.context.originalQuestion, plan.question)
  assert.equal(body.context.cards.length, 3)
})

test('旧版无牌面问答也会补上首次抽牌；尊重雷诺曼偏好', () => {
  const oldHistory = [question, { role: 'assistant', content: '旧版回答' }]
  assert.equal(hasReadingSpread(oldHistory), false)
  const plan = planQuestionSend(oldHistory, { deck: 'lenormand', count: 1 }, '接下来呢？')
  assert.equal(plan.type, 'draw')
  assert.equal(plan.spread.deck, 'lenormand')
  assert.equal(plan.spread.cards.length, 1)
  assert.ok(plan.spread.cards[0].id.startsWith('len-'))
})

test('存在牌面时发送只追问，继续携带原始问题和牌面', () => {
  const history = [card]
  assert.equal(hasReadingSpread(history), true)
  const plan = planQuestionSend(history, { deck: 'lenormand', count: 3 }, '那明天呢？')
  assert.deepEqual(plan, { type: 'followup', question: '那明天呢？' })
  const body = buildRequestBody({}, {}, [...history, { role: 'user', content: plan.question }])
  assert.equal(body.responseFormat, 'text')
  assert.equal(body.context.originalQuestion, spread.question)
  assert.equal(body.context.cards[0].id, spread.cards[0].id)
  assert.equal(body.context.question, plan.question)
  assert.equal(hasReadingSpread([{ kind: 'spread', spread: { cards: [] } }]), false)
})

test('长对话保留抽牌锚点，取最新问题，不发送系统提示', () => {
  const body = buildRequestBody({}, {}, [card, ...Array(20).fill(question)])
  assert.equal(body.messages.length, 7)
  assert.equal(body.context.question, question.content)
  assert.equal(body.context.cards[0].id, 'major-0')
  assert.ok(body.messages.every(m => m.role !== 'system'))
})

test('补读不会丢掉后续记录', () => {
  const history = resumeSpread([card, question], 'old', (role, content, extra) => ({ role, content, ...extra }))
  assert.equal(history[0].pending, true)
  assert.equal(history[1], question)
  assert.equal(history.at(-1).spread, spread)
  assert.equal(history.at(-1).pending, true)
  assert.equal(completeReading(history)[0].pending, false)
})

test('存档截取长对话时保留牌面、原始问题和等待状态', () => {
  let raw
  globalThis.window = { localStorage: { setItem: (_, value) => { raw = value }, getItem: () => raw } }
  const messages = [{ role: 'user', content: '想换工作' }, card, ...Array(70).fill(question)]
  saveChat(messages)
  const body = buildRequestBody({}, {}, loadChat())
  assert.equal(body.context.originalQuestion, '想换工作')
  assert.equal(body.context.cards[0].id, 'major-0')
  assert.equal(loadChat()[1].pending, true)
  delete globalThis.window
})

test('待解读牌组可直接重新请求，不重复追加牌面', () => {
  const messages = [question, card]
  assert.equal(resumeSpread(messages, 'old', () => { throw Error('不应新增消息') }), messages)
})

test('主题牌阵保留对应牌位并传给服务端', () => {
  const spread = buildSpread({ picks: DECKS.tarot.slice(0, 3), layout: 'career', question: '事业' })
  const body = buildRequestBody({}, {}, [{ ...card, spread }])
  assert.deepEqual(body.context.cards.map(item => item.position), ['当前处境', '挑战', '发展建议'])
  assert.equal(body.context.layout, 'career')
})

test('待解读状态可跨刷新保存', () => {
  let raw
  globalThis.window = { localStorage: { setItem: (_, value) => { raw = value }, getItem: () => raw } }
  saveChat([card])
  assert.equal(loadChat()[0].pending, true)
  delete globalThis.window
})

test('SSE 支持跨字节的中文和 CRLF，重写后只保留最终答案', async t => {
  const bytes = new TextEncoder().encode([
    { type: 'delta', text: '错误' }, { type: 'reset' },
    { type: 'delta', text: '愚者' }, { type: 'done', content: '愚者' },
  ].map(event => 'data: ' + JSON.stringify(event) + '\r\n\r\n').join(''))
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })))
  let resets = 0
  const result = await streamChatMessage({ messages: [question], onReset: () => { resets++ } })
  assert.equal(resets, 1)
  assert.equal(result.content, '愚者')
})

test('中途断流时不保存半截解读', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('data: {"type":"delta","text":"半句"}\n\n'))
  await assert.rejects(streamChatMessage({ messages: [question] }), /中断/)
})

test('只有抽牌请求报告，普通追问保持文本', () => {
  assert.equal(buildRequestBody({}, {}, [card]).responseFormat, 'report')
  assert.equal(buildRequestBody({}, {}, [card, question]).responseFormat, 'text')
  assert.equal(acceptReport(report, buildRequestBody({}, {}, [card]).context), report)
  assert.equal(acceptReport({ ...report, cards: [{ ...report.cards[0], orientation: 'reversed' }] }, buildRequestBody({}, {}, [card]).context), null)
})

test('单牌新报告允许没有重复的现实变量，旧报告保持兼容', () => {
  const improved = { ...report, synthesisKind: 'reality', synthesis: '' }
  assert.ok(isReadingReport(improved))
  assert.ok(isReadingReport(report))
  assert.equal(acceptReport(improved, buildRequestBody({}, {}, [card]).context), improved)
  assert.ok(!reportContext(improved).includes('现实变量'))
  assert.ok(reportContext({ ...improved, synthesis: '库存未知' }).includes('现实变量：库存未知'))
})

test('SSE 仅在 done 接收结构化报告，失败重写不泄露中间报告', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response([
    { type: 'status', detail: '正在生成报告' }, { type: 'reset' }, { type: 'done', content: '已验证文字解读', report },
  ].map(event => `data: ${JSON.stringify(event)}\n\n`).join('')))
  let delta = ''
  const result = await streamChatMessage({ messages: [card], onDelta: text => { delta += text } })
  assert.equal(delta, '')
  assert.deepEqual(result.report, report)
})

test('报告跨刷新保留，并作为长对话上下文的一部分', () => {
  let raw
  globalThis.window = { localStorage: { setItem: (_, value) => { raw = value }, getItem: () => raw } }
  try {
    saveChat([card, { id: 'report1', role: 'assistant', content: '完整文字', report, kind: 'report', spreadId: 'old' }, ...Array(70).fill(question)])
    const loaded = loadChat()
    assert.deepEqual(loaded.find(item => item.id === 'report1').report, report)
    const body = buildRequestBody({}, {}, loaded)
    assert.ok(body.messages.some(message => message.content.includes('尝试新的可能')))
    assert.equal(body.responseFormat, 'text')
  } finally { delete globalThis.window }
})


test('二选一五张牌阵保持两个原始选项、牌位及报告的顺序', () => {
  const prefs = {deck:'tarot',count:5,allowReversed:false}
  const plan = planQuestionSend([card],prefs,'该怎么选？',['留任','转岗'])
  assert.equal(plan.type,'draw')
  assert.equal(plan.spread.layout,'choice')
  assert.deepEqual(plan.spread.choices,['留任','转岗'])
  assert.equal(new Set(plan.spread.cards.map(c=>c.id)).size,5)
  assert.deepEqual(plan.spread.cards.map(c=>c.position),['当前处境','A 的发展','A 的走向','B 的发展','B 的走向'])
  const context=buildRequestBody({},prefs,[{role:'user',content:plan.question},{role:'assistant',kind:'spread',spread:plan.spread}]).context
  assert.equal(context.layout,'choice'); assert.deepEqual(context.choices,['留任','转岗'])
  assert.equal(planQuestionSend([],prefs,'比较',['一样','一样']),null)
  const result={version:1,deck:'tarot',layout:'choice',choices:context.choices,question:'比较',overview:'比较两个方向。',synthesis:'A 与 B 各有特点。',actions:['列出实际条件。'],reflection:'最重视什么？',cards:context.cards.map(c=>({cardId:c.id,name:c.name,position:c.position,orientation:'upright',interpretation:'牌意解释'}))}
  assert.ok(acceptReport(result,context)); assert.ok(!isReadingReport({...result,deck:'iching'}))
})
