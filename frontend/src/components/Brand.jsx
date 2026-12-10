import { Sparkles } from 'lucide-react'

export default function Brand({ compact = false }) {
  return (
    <div className={`brand ${compact ? 'brand-compact' : ''}`}>
      <span className="brand-mark"><Sparkles size={19} strokeWidth={2.2} /></span>
      <span className="brand-name">牌语</span>
      {!compact && <span className="brand-tagline">问一句，抽一张，慢慢说开</span>}
    </div>
  )
}
