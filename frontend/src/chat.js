// 牌语 · AI 抽牌解读的对话逻辑
// 模型调用统一走本站 /api/llm/chat 服务端代理：密钥只存在服务器，
// 前端不接触任何 API Key，也不经过 WorkBuddy 云端模型、不消耗积分。
// 抽牌在前端完成（decks.js），这里只负责把牌面写进消息、拼提示词、解析回复。

import { DECK_INFO, describeSpread, spreadShortText } from './decks.js'

const ENDPOINT = '/api/llm/chat'
// 换用独立 key，避免旧版对话记录串进抽牌版
export const CHAT_STORE_KEY = 'shike:divination:v1'

// 每次请求最多携带的历史消息数，避免上下文越来越长
const MAX_HISTORY = 12
// 本地最多保留的气泡数
const MAX_SAVED = 60

export const QUICK_QUESTIONS = [
  '我最近该把注意力放在哪里？',
  '这段关系现在是什么状态？',
  '眼前这个机会要不要接？',
  '未来三个月有什么值得留意？',
  '给我一张今天的指引',
]

export function formatTime(at) {
  if (!at) return ''
  const date = new Date(at)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function timeContext() {
  const now = new Date()
  const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(now)
  return `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${weekday}`
}

export function welcomeMessage(profile, prefs) {
  const name = profile?.nickname && profile.nickname !== '朋友' ? profile.nickname : ''
  const hour = new Date().getHours()
  const greeting = hour < 11 ? '早上好' : hour < 14 ? '中午好' : hour < 18 ? '下午好' : '晚上好'
  const deck = DECK_INFO[prefs?.deck]?.name || '塔罗牌'
  return `${greeting}${name ? `，${name}` : ''}～ 我是牌语。\n\n先写下你想问的事，选好牌种（现在默认是${deck}），再点抽牌。我会把抽到的牌按位置慢慢说开，也可以接着追问。\n\n不用问得很郑重，一件小事也值得聊聊。`
}

/**
 * 解牌系统提示。牌是用户自己抽的，模型只负责解读，不许改牌、不许换牌。
 * 每轮请求都会重建，所以改了偏好／档案，下一句就按新的来。
 */
export function buildSystemPrompt(profile, prefs) {
  const nickname = String(profile?.nickname || '').trim() || '朋友'
  const deckName = DECK_INFO[prefs?.deck]?.name || '塔罗牌'
  const detailed = prefs?.style === 'detailed'
  const reversedHint = prefs?.deck === 'tarot' && prefs?.allowReversed !== false
    ? '本次塔罗含正逆位；雷诺曼及关闭逆位时不区分。'
    : '本次不区分逆位。'

  return [
    '你是「牌语」，一位温和、清醒的 AI 解牌搭子。牌是用户自己随机抽出来的，你只负责解读，不负责抽牌。',
    '你不是算命先生，也不宣称能预知未来；解读是陪人整理思路、看见自己，不是给一个定论。',
    '',
    `【当前时间】${timeContext()}`,
    `【问卜者】称呼：${nickname}（可以偶尔叫一次，别每句都喊）`,
    `【本次设置】牌种：${deckName}；解读风格：${detailed ? '细致' : '简明'}；${reversedHint}`,
    '',
    '【怎么解】',
    '1. 说中文，像微信聊天一样自然。不要用 Markdown 标题、表格、JSON，也不要用「1. 2. 3.」堆成分点清单。',
    `2. 先用一句话轻轻接住他问的事，然后按牌阵位置逐张说：牌名 + 这个位置上的意思 + 和他问题的关系。${prefs?.deck === 'lenormand' ? '雷诺曼要落在具体的事上，别讲得太抽象。' : ''}`,
    '3. 牌面完全以消息里【本次抽牌结果】那段文本为准：牌名、编号、位置、正／逆位、关键词都不能改，也不能把 A 牌的关键词安到 B 牌上。用户追问时同样照着那一段说，不要凭印象重新编牌。',
    '4. 只有明确标注「逆位」的牌才用「这股能量还没完全展开、需要慢一点」这类说法；标着「正位」的牌一律按舒展、顺畅来讲，不要提逆位，也不要用「卡住」「往内收」形容这张牌。',
    '5. 说完单张，再讲两三句整体：牌与牌之间有没有呼应、这组牌合起来像在提醒什么。',
    '6. 最后给一个温和、具体、今天就能做的小建议，并留一个可继续追问的口子，例如「要不要我再针对某一张多说说」。',
    `7. 篇幅：${detailed ? '可以逐张展开，但总共别超过 12 句' : '总共 4-6 句，点到为止'}。`,
    '8. 用户追问时顺着上一轮的牌面接着聊，不要重新抽牌，不要重复整段解读，也不要说「根据之前的推荐」「根据缓存」。',
    '',
    '【必须遵守】',
    '- 牌面是已知事实：不能改牌名、不能换牌、不能假装抽到了别的牌；解读可以联系他的问题。',
    '- 不做绝对预测：不说「一定会」「注定」「必然」，多用「看起来」「像是在提醒」「可以留意」。',
    '- 不制造恐惧：死神、塔、恶魔、宝剑三这类牌一律讲成转化、松绑与觉察，不提灾祸、疾病、死亡、破财等断言。',
    '- 涉及健康、法律、投资、重大人身决定时，明确说这只是聊聊、真正决定交给专业人士和他自己，不替他下结论。',
    '- 不编造传统出处、不引用不存在的典故，不输出免责声明长文（界面上已有）。',
    '',
    `【这轮请优先体现】称呼「${nickname}」；风格「${detailed ? '细致' : '简明'}」；牌种「${deckName}」。`,
  ].join('\n')
}

function isValidMessage(message) {
  if (!message) return false
  if (message.role !== 'user' && message.role !== 'assistant') return false
  if (message.kind === 'spread') return Boolean(message.spread?.cards?.length)
  return typeof message.content === 'string' && message.content.trim().length > 0
}

export function loadChat() {
  try {
    const raw = window.localStorage.getItem(CHAT_STORE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(isValidMessage).slice(-MAX_SAVED) : []
  } catch {
    return []
  }
}

export function saveChat(messages) {
  try {
    const compact = (Array.isArray(messages) ? messages : [])
      .filter(isValidMessage)
      .slice(-MAX_SAVED)
      .map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content || '',
        at: message.at,
        ...(message.kind === 'spread' ? { kind: 'spread', spread: message.spread } : {}),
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
      return { role: message.role, content: String(message.content || '').slice(0, 2000) }
    })
}

export function spreadFallbackText(spread) {
  return `牌已经抽好了：${spreadShortText(spread)}。解读暂时没连上，点「重试」我再帮你把牌面说开。`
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
    question: question || spread.question || '',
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
 * 发起一轮解读。messages 是界面消息数组，最后一条应当是 user 或 spread。
 */
export async function sendChatMessage({ profile, prefs, messages, signal }) {
  const all = buildModelMessages(messages).slice(-MAX_HISTORY)
  if (!all.length) throw new Error('没有可发送的消息')
  if (all[all.length - 1].role !== 'user') throw new Error('没有可发送的消息')

  const body = {
    messages: [{ role: 'system', content: buildSystemPrompt(profile, prefs) }, ...all],
    temperature: 0.7,
  }
  // 带上本次牌面，服务端据此查 SQL 知识库；旧版服务端不认识这个字段也不会报错。
  const context = extractContext(messages)
  if (context) body.context = context

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })

  if (!response.ok) {
    let detail = `模型服务返回 ${response.status}`
    try {
      const data = await response.json()
      if (data?.detail) detail = String(data.detail).slice(0, 120)
    } catch {
      // 非 JSON 响应时保留状态码说明
    }
    throw new Error(detail)
  }

  const data = await response.json()
  const content = String(data?.content || '').trim()
  if (!content) throw new Error('模型没有返回内容')
  return { content, model: data?.model || '' }
}
