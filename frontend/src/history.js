import { compactHistory } from './chat.js'

// 历史仅留在本机浏览器；不会上传到云端，也不会包含模型密钥。
const KEY = 'shike:reading-history:v1'
const MAX_HISTORY = 30

export function loadHistory() {
  try {
    const records = JSON.parse(window.localStorage.getItem(KEY) || '[]')
    return Array.isArray(records) ? records.filter(item => item?.id && Array.isArray(item.messages)) : []
  } catch { return [] }
}

export function writeHistory(records) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(records.slice(0, MAX_HISTORY)))
    return true
  } catch { return false }
}

export function makeRecord(messages) {
  const lastSpread = messages.findLast(item => item.kind === 'spread')?.spread
  const firstQuestion = messages.find(item => item.role === 'user')?.content
  if (!firstQuestion && !lastSpread) return null
  return {
    id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
    title: lastSpread?.question || firstQuestion || '未命名占卜',
    deck: lastSpread?.deckName || '对话',
    cards: lastSpread?.cards?.map(card => card.name) || [],
    at: Date.now(),
    messages: compactHistory(messages),
  }
}
