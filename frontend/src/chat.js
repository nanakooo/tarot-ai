// 牌语 · AI 抽牌解读的对话逻辑
// 模型调用统一走本站 /api/llm/chat 服务端代理：密钥只存在服务器，
// 前端不接触任何 API Key，也不经过 WorkBuddy 云端模型、不消耗积分。
// 抽牌在前端完成（decks.js），这里只负责把牌面写进消息、传递偏好、解析回复。

import { DECK_INFO, buildSpread, describeSpread, shuffleDeck } from './decks.js'
import { acceptReport, isReadingReport, reportContext } from './report.js'

const ENDPOINT = '/api/llm/chat'
// 流式接口：同样的请求体，返回 SSE。前端配打字机效果。
const STREAM_ENDPOINT = '/api/llm/chat/stream'
// 换用独立 key，避免旧版对话记录串进抽牌版
export const CHAT_STORE_KEY = 'shike:divination:v1'

// 上下文预算。每轮请求都会注入一整块知识库资料，历史越长模型的注意力越摊薄，
// 追问到第五轮开始重复、跑题。所以不再「按条数粗暴截断」，而是以最近一次抽牌为锚点裁剪：
// 牌面消息必须留下（模型要照它说牌），抽牌后的追问只留最近几轮，更早的内容仅在本机显示。
const MAX_TURNS = 6        // 抽牌之后最多保留的消息条数（约 3 轮问答）
const MAX_LEAD = 2         // 抽牌之前最多保留 2 条（用户提问 + 上一轮回应）
const ASSISTANT_CLIP = 400 // 历史里的旧解读只留开头：判断和牌意在前，收尾建议对追问没用
// 本地最多保留的气泡数
const MAX_SAVED = 60

export const QUICK_QUESTIONS = [
  '我最近该把注意力放在哪里？',
  '这段关系现在是什么状态？',
  '眼前这个机会要不要接？',
  '未来三个月有什么值得留意？',
  '给我一张今天的指引',
]

/** 有真实牌面才可以追问；欢迎语和旧版无牌面的普通问答都不算。 */
export function hasReadingSpread(messages) {
  return Array.isArray(messages) && messages.some(item => item?.kind === 'spread' && item.spread?.cards?.length > 0)
}

/** 发送键：空白不提交；首次自动抽牌，之后沿用当前牌组。 */
export function planQuestionSend(messages, prefs, text, choices = []) {
  const comparison = prefs?.deck === 'tarot' && prefs?.count === 5
  const validChoices = choices.length === 2 && choices.every(value => typeof value === 'string' && value.trim()) && choices[0].trim() !== choices[1].trim()
  const question = String(text ?? '').trim()
  if (!question) return null
  if (hasReadingSpread(messages) && !(comparison && validChoices)) return { type: 'followup', question }
  if (comparison && !validChoices) return null
  const deckKey = prefs?.deck || 'iching'
  const count = comparison ? 5 : prefs?.count === 3 ? 3 : 1
  const picks = shuffleDeck({ deckKey, allowReversed: prefs?.allowReversed !== false }).slice(0, count)
  const spread = buildSpread({ deckKey, picks, question, layout: comparison ? 'choice' : prefs?.layout, choices })
  return { type: 'draw', question, spread }
}

export function formatTime(at) {
  if (!at) return ''
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

export function welcomeMessage(profile, prefs) {
  const name = profile?.nickname && profile.nickname !== '朋友' ? profile.nickname : ''
  const hour = new Date().getHours()
  const greeting = hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
  const deck = DECK_INFO[prefs?.deck]?.name || '易经牌卡'
  return `${greeting}${name ? `，${name}` : ''}～ 我是牌语。\n\n先写下你想问的事，选好牌种（现在默认是${deck}），再点抽牌。我会把抽到的牌按位置慢慢说开，也可以接着追问。\n\n不用问得很郑重，一件小事也值得聊聊。`
}

function isValidMessage(message) {
  if (!message) return false
  if (message.role !== 'user' && message.role !== 'assistant') return false
  if (message.kind === 'spread') return Boolean(message.spread?.cards?.length)
  return typeof message.content === 'string' && message.content.trim().length > 0
}

/** 保留最近的牌阵与原始问题，即使之后聊了超过 60 条消息。 */
export function compactHistory(messages) {
  const list = (Array.isArray(messages) ? messages : []).filter(isValidMessage)
  const start = Math.max(0, list.length - MAX_SAVED)
  const anchor = list.findLastIndex(item => item.kind === 'spread')
  const keep = new Set()
  for (let i = start; i < list.length; i++) keep.add(i)
  if (anchor >= 0) {
    keep.add(anchor)
    const reportIndex = list.findLastIndex((item, i) => i > anchor && item.spreadId === list[anchor].id && isReadingReport(item.report))
    if (reportIndex >= 0) keep.add(reportIndex)
    if (list[anchor - 1]?.role === 'user') keep.add(anchor - 1)
    // 最近的待解读牌组也可恢复（限制数量，避免本地存储无限增长）。
    list.map((item, i) => item.pending && item.kind === 'spread' ? i : -1)
      .filter(i => i >= 0).slice(-10).forEach(i => keep.add(i))
  }
  return list.filter((_, i) => keep.has(i))
}

export function loadChat() {
  try {
    const raw = window.localStorage.getItem(CHAT_STORE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return compactHistory(parsed)
  } catch {
    return []
  }
}

export function saveChat(messages) {
  try {
    const compact = compactHistory(messages)
      .map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content || '',
        at: message.at,
        ...(message.kind === 'spread' ? { kind: 'spread', spread: message.spread, pending: Boolean(message.pending), sourceId: message.sourceId } : {}),
        ...(isReadingReport(message.report) ? { kind: 'report', report: message.report, spreadId: message.spreadId } : {}),
      }))
    window.localStorage.setItem(CHAT_STORE_KEY, JSON.stringify(compact))
  } catch {
    // 存储不可用（隐私模式 / 空间不足）时不影响抽牌本身
  }
}

export function clearChat() {
  try {
    window.localStorage.removeItem(CHAT_STORE_KEY)
  } catch {
    // 清理失败不影响主流程
  }
}

/** 把界面消息转成模型能读的纯文本消息：牌面卡片变成一段 user 说明。 */
export function buildModelMessages(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter(isValidMessage)
    .map((message) => {
      if (message.kind === 'spread') {
        return {
          role: 'user',
          content: `${describeSpread(message.spread)}\n\n请结合我上面问的事，按位置逐张解读，再给我一个整体的说法。`,
        }
      }
      // 历史里的旧解读只留开头：牌名、判断、牌意都在前几句，
      // 留着「今天先做一件小事」那类收尾只会稀释本轮的注意力。用户的话则完整保留。
      const text = String(message.content || '')
      return { role: message.role, content: message.role === 'assistant' ? (reportContext(message.report) || text.slice(0, ASSISTANT_CLIP)) : text.slice(0, 2000) }
    })
}

/**
 * 给服务端知识库用的结构化上下文：从最近一次抽牌结果里取牌面，
 * 服务端按 card.id 精确查 SQL（不能用 num —— 小阿卡纳四个花色的 num 会重复）。
 * 追问时这条 spread 消息仍在历史里，所以追问同样能带上知识库资料。
 */
export function extractContext(messages) {
  const list = Array.isArray(messages) ? messages : []
  let spread = null
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i]
    if (item?.kind === 'spread' && item.spread?.cards?.length) {
      spread = item.spread
      break
    }
  }
  if (!spread) return null

  let question = ''
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i]
    if (item?.role === 'user' && typeof item.content === 'string' && item.content.trim()) {
      question = item.content.trim()
      break
    }
  }

  return {
    deck: spread.deck,
    layout: spread.layout || 'timeline',
    ...(spread.layout === 'choice' ? { choices: spread.choices } : {}),
    originalQuestion: (spread.question || question).slice(0, 2000),
    question: (question || spread.question || '').slice(0, 2000),
    cards: spread.cards.map((card) => ({
      id: card.id,
      name: card.name,
      num: card.num,
      isReversed: Boolean(card.isReversed),
      position: card.position || '',
    })),
  }
}

/**
 *   kept    —— 真正发给模型的消息（界面消息原样，交给 buildModelMessages 转换）
 *
 * 规则：以「最近一次抽牌」为锚点。
 *   - 锚点本身永远保留。以前用 slice(-12) 按条数截断，聊够六轮就会把牌面切掉，
 *     模型随后只能凭印象复述牌名和正逆位，这是追问越聊越飘的主因之一。
 *   - 锚点之后的追问只留最近 MAX_TURNS 条。
 */
export function selectHistory(messages) {
  const list = (Array.isArray(messages) ? messages : []).filter(isValidMessage)
  if (!list.length) return { kept: [] }

  let anchor = -1
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i]?.kind === 'spread' && list[i].spread?.cards?.length) {
      anchor = i
      break
    }
  }

  // 还没抽牌：只有普通问答，按条数截断即可
  if (anchor === -1) return { kept: list.slice(-MAX_TURNS) }

  const before = list.slice(0, anchor).filter(item => item.kind !== 'spread')
  const after = list.slice(anchor) // 含 spread 本身
  const reportMessage = after.find(item => item.spreadId === after[0].id && isReadingReport(item.report))
  const recent = after.slice(-MAX_TURNS)
  const keptAfter = after.length > MAX_TURNS + 1
    ? [after[0], ...(reportMessage && !recent.includes(reportMessage) ? [reportMessage] : []), ...recent]
    : after
  const kept = [...before.slice(-MAX_LEAD), ...keptAfter]

  return { kept }
}

/** 补读旧牌时，将那组牌带到当前轮次，保留之后的消息和其他待解读牌面。 */
export function resumeSpread(messages, id, makeMessage) {
  const index = messages.findIndex((item) => item.id === id && item.pending && item.spread)
  if (index < 0) return null
  const selected = messages[index]
  // 已经是当前轮的待解读牌组时直接重试，避免重复添加牌面。
  if (index === messages.length - 1) return messages
  const sourceId = selected.sourceId || selected.id
  if (messages.at(-1)?.sourceId === sourceId && messages.at(-1)?.pending) return messages
  const question = selected.spread.question || messages[index - 1]?.content || '请解读这组牌'
  return [
    ...messages,
    makeMessage('user', '补充解读：' + question),
    makeMessage('assistant', selected.content, { kind: 'spread', spread: selected.spread, pending: true, sourceId }),
  ]
}

/** 仅当模型返回已验收的解读时，才取消本轮和原始牌组的待解读状态。 */
export function completeReading(messages) {
  const latest = messages.findLast(item => item.kind === 'spread')
  if (!latest?.pending) return messages
  const source = latest.sourceId || latest.id
  return messages.map(item => item.kind === 'spread' && (item.id === source || item.sourceId === source)
    ? { ...item, pending: false } : item)
}

/** 风格和称呼只作为数据提交。系统规则和模型温度统一由服务端管理。 */
export function buildRequestBody(profile, prefs, messages) {
  const { kept } = selectHistory(messages)
  const history = buildModelMessages(kept)
  if (history.at(-1)?.role !== 'user') throw new Error('没有可发送的消息')
  return {
    messages: history,
    responseFormat: kept.at(-1)?.kind === 'spread' ? 'report' : 'text',
    style: prefs?.style === 'detailed' ? 'detailed' : 'brief',
    nickname: String(profile?.nickname || '').trim().slice(0, 40),
    context: extractContext(messages),
  }
}

async function readErrorDetail(response) {
  let detail = `模型服务返回 ${response.status}`
  try {
    const data = await response.json()
    if (Array.isArray(data?.detail)) return '消息格式或长度不符合要求，请检查后重试'
    if (data?.detail) detail = String(data.detail).slice(0, 120)
  } catch {
    // 非 JSON 响应时保留状态码说明
  }
  return detail
}

/**
 * 发起一轮解读（一次性返回）。messages 是界面消息数组，最后一条应当是 user 或 spread。
 */
export async function sendChatMessage({ profile, prefs, messages, signal }) {
  const body = buildRequestBody(profile, prefs, messages)

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

  if (!response.ok) throw new Error(await readErrorDetail(response))

  const data = await response.json()
  const content = String(data?.content || '').trim()
  if (!content) throw new Error('模型没有返回内容')
  return { content, model: data?.model || '', report: body.responseFormat === 'report' ? acceptReport(data?.report, body.context) : null }
}

/** 解析一帧 SSE：取 data: 后面的 JSON，顺便忽略心跳注释行。 */
function parseFrame(frame) {
  const lines = frame.split('\n')
  let raw = ''
  for (const line of lines) {
    if (line.startsWith('data:')) raw += line.slice(5).trim()
  }
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/**
 * 发起一轮解读（流式）。
 *   onDelta(text)  收到一段新文本
 *   onReset()      护栏判定不合格，之前那段作废、要重写（前端清空气泡）
 *   onMeta({model})
 * 返回 { content, model, guard }，content 是完整文本，可直接落成正式消息。
 *
 * 老服务器上没有这个接口（404/405）时自动退回一次性接口，行为不变。
 */
export async function streamChatMessage({ profile, prefs, messages, signal, onDelta, onReset, onMeta, onStatus }) {
  const body = buildRequestBody(profile, prefs, messages)

  let response
  try {
    response = await fetch(STREAM_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  } catch (err) {
    if (err?.name === 'AbortError') throw err
    throw new Error('网络不稳定')
  }

  // 接口不存在（旧包）或方法不允许：退回一次性返回，用户至少能拿到结果
  if (response.status === 404 || response.status === 405) {
    const fallback = await sendChatMessage({ profile, prefs, messages, signal })
    if (!fallback.report) onDelta?.(fallback.content)
    return fallback
  }
  if (!response.ok) throw new Error(await readErrorDetail(response))
  if (!response.body) {
    // 极少数浏览器不支持流式读取，同样退回一次性
    const fallback = await sendChatMessage({ profile, prefs, messages, signal })
    if (!fallback.report) onDelta?.(fallback.content)
    return fallback
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let content = ''
  let model = ''
  let guardInfo = null
  let report = null
  let failure = ''
  let completed = false

  const handle = (event) => {
    if (!event) return
    if (event.type === 'meta') {
      model = String(event.model || '')
      onMeta?.({ model })
    } else if (event.type === 'status') {
      onStatus?.(String(event.detail || ''))
    } else if (event.type === 'delta') {
      const text = String(event.text || '')
      if (text) {
        content += text
        onDelta?.(text)
      }
    } else if (event.type === 'reset') {
      // 护栏判定不合格：之前吐出去的字作废，从头开始流重写版
      content = ''
      report = null
      onReset?.()
    } else if (event.type === 'done') {
      completed = true
      if (typeof event.content === 'string' && event.content) content = event.content
      if (event.model) model = String(event.model)
      guardInfo = event.guard || null
      report = body.responseFormat === 'report' ? acceptReport(event.report, body.context) : null
    } else if (event.type === 'error') {
      failure = String(event.detail || '模型调用失败')
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer = (buffer + decoder.decode(value, { stream: true })).replaceAll('\r\n', '\n')
      let cut = buffer.indexOf('\n\n')
      while (cut >= 0) {
        handle(parseFrame(buffer.slice(0, cut)))
        buffer = buffer.slice(cut + 2)
        cut = buffer.indexOf('\n\n')
      }
    }
    if (buffer.trim()) handle(parseFrame(buffer))
  } finally {
    // 提前 return / abort 时也要释放底层连接
    try { reader.releaseLock() } catch { /* 已释放 */ }
  }

  if (failure) throw new Error(failure)
  if (!completed) throw new Error('解读中断，请重试')
  const text = content.trim()
  if (!text) throw new Error('模型没有返回内容')
  return { content: text, model, guard: guardInfo, report }
}
