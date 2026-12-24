import { tarotRomanRank } from '../tarotNumbers'

export default function TarotNumber({ card, className = '' }) {
  const label = tarotRomanRank(card)
  if (!label) return null
  return <span className={`tarot-number ${className}`} aria-hidden="true">{label}</span>
}

// 雷诺曼保留传统阿拉伯编号 1–36，而不是塔罗的罗马数字。
export function LenormandNumber({ card }) {
  const number = /^len-([1-9]|[12][0-9]|3[0-6])$/.exec(card?.id || '')?.[1]
  return number ? <span className="tarot-number lenormand-number" aria-hidden="true">{number}</span> : null
}
