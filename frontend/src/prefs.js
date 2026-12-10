// 抽牌偏好：只存本机。这样云端档案表结构、api.js / localStore.js 都不用改。
const STORE_KEY = 'shike:prefs:v1'

export const DEFAULT_PREFS = {
  deck: 'tarot',        // 'tarot' | 'lenormand'
  count: 1,             // 1 | 3
  style: 'brief',       // 'brief' | 'detailed'
  allowReversed: true,  // 仅塔罗生效
}

export const DECK_CHOICES = [
  { value: 'tarot', label: '塔罗牌', desc: '78 张 · 看心境与过程' },
  { value: 'lenormand', label: '雷诺曼牌', desc: '36 张 · 看具体的事' },
]

export const STYLE_CHOICES = [
  { value: 'brief', label: '简明', desc: '几句话点到为止' },
  { value: 'detailed', label: '细致', desc: '逐张展开，多说一点' },
]

export function loadPrefs() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const parsed = JSON.parse(raw)
    return {
      deck: parsed.deck === 'lenormand' ? 'lenormand' : 'tarot',
      count: Number(parsed.count) === 3 ? 3 : 1,
      style: parsed.style === 'detailed' ? 'detailed' : 'brief',
      allowReversed: parsed.allowReversed !== false,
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
