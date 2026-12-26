// 抽牌偏好：只存本机。这样云端档案表结构、api.js / localStore.js 都不用改。
const STORE_KEY = 'shike:prefs:v2'
const LEGACY_KEY = 'shike:prefs:v1'

export const DEFAULT_PREFS = {
  deck: 'iching',        // 'iching' | 'tarot' | 'lenormand'
  count: 1,             // 1 | 3
  style: 'brief',       // 'brief' | 'detailed'
  allowReversed: true,  // 仅塔罗生效
  layout: 'timeline',   // 三张塔罗牌阵
}

export const DECK_CHOICES = [
  { value: 'iching', label: '易经牌卡', desc: '64 卦 · 观象明理' },
  { value: 'tarot', label: '塔罗牌', desc: '78 张 · 看心境与过程' },
  { value: 'lenormand', label: '雷诺曼牌', desc: '34 张 · 看具体的事' },
]

export const STYLE_CHOICES = [
  { value: 'brief', label: '简明', desc: '几句话点到为止' },
  { value: 'detailed', label: '细致', desc: '逐张展开，多说一点' },
]

export function loadPrefs() {
  try {
    const current = window.localStorage.getItem(STORE_KEY)
    const raw = current || window.localStorage.getItem(LEGACY_KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const parsed = JSON.parse(raw)
    return {
      deck: current && ['iching', 'tarot', 'lenormand'].includes(parsed.deck) ? parsed.deck : 'iching',
      count: current && parsed.deck === 'tarot' && Number(parsed.count) === 5 ? 5 : Number(parsed.count) === 3 ? 3 : 1,
      style: parsed.style === 'detailed' ? 'detailed' : 'brief',
      allowReversed: parsed.allowReversed !== false,
      layout: ['timeline', 'relationship', 'career', 'action'].includes(parsed.layout) ? parsed.layout : 'timeline',
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export function savePrefs(prefs) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ ...DEFAULT_PREFS, ...prefs }))
  } catch {
    // 隐私模式下不可用，不影响抽牌
  }
}
