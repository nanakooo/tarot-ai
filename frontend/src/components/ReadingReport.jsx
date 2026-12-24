import { useRef, useState } from 'react'
import { BookOpen, Check, Compass, Copy, Download, MessageCircle, Sparkles } from 'lucide-react'
import { DECKS, DECK_INFO } from '../decks'
import { HexagramDetails } from './IChingPanel'
import TarotNumber, { LenormandNumber } from './TarotNumber'
import { orientationLabel } from '../report'
import { formatTime } from '../chat'
import { gsap, useGSAP, prefersReducedMotion } from '../motion'

function BrushText({ text, animate }) {
  if (!animate) return text
  const chars = Array.from(text)
  return chars.map((char, index) => <span className="yi-brush" key={index}
    style={{ animationDelay: Math.min(3 / chars.length, .035) * index + 's' }}>{char}</span>)
}

function CardReading({ card, deck, animate }) {
  const original = DECKS[deck]?.find(item => item.id === card.cardId)
  const orientation = orientationLabel(card.orientation)
  const [failedImage, setFailedImage] = useState('')
  return <div className="report-card-reading">
    <div className="report-thumb" aria-hidden="true">
      {original?.image && failedImage !== original.image ? <img loading="lazy" src={`${import.meta.env.BASE_URL}${original.image}`} alt="" className={card.orientation === 'reversed' ? 'reversed' : ''} onError={() => setFailedImage(original.image)} /> : <Sparkles size={25} />}
      {deck === 'tarot' ? <TarotNumber card={original || { id: card.cardId }} /> : <LenormandNumber card={original || { id: card.cardId }} />}
    </div>
    <div className="report-card-content">
      <p className="report-position">{card.position}</p>
      <h4>{card.name}{orientation && <span className={`report-orientation ${card.orientation}`}>{orientation}</span>}</h4>
      {deck === "iching" && <HexagramDetails card={{id:card.cardId}}/>}<p className="report-prose"><BrushText text={card.interpretation} animate={animate}/></p>
    </div>
  </div>
}

/** 已验收的数据独立展示为报告，普通对话和旧记录仍使用原有聊天气泡。 */
export default function ReadingReport({ message, onFollowUp, animate = false }) {
  const { report, content, at } = message
  const write = animate && report.deck === "iching"
  const [copyState, setCopyState] = useState('')
  const reportRef = useRef(null)
  // Reveal the validated, complete report by section, not by splitting its text.
  // History uses the same component without replaying the animation.
  useGSAP(() => {
    if (!animate || prefersReducedMotion()) return
    const sections = [...reportRef.current.querySelectorAll(':scope > .report-header, :scope > .report-question, :scope > section')]
    const tl = gsap.timeline({ defaults: { duration: .42, ease: 'power2.out' } })
    tl.fromTo(sections, { opacity: 0, y: 12 }, { opacity: 1, y: 0, stagger: .11, clearProps: 'opacity,transform' })
  }, { scope: reportRef })
  const text = `牌语 · AI 解读报告\n${report.question ? `问题：${report.question}\n` : ''}${content}\n\n仅供自我觉察与闲聊参考。`

  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopyState('已复制') }
    catch { setCopyState('复制不可用，可下载报告') }
  }
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = '牌语-解读报告.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <article ref={reportRef} className={`reading-report ${report.deck === "iching" ? "yi-report" : ""}`} aria-label="AI 解读报告">
    <header className="report-header">
      <div className="report-emblem"><Sparkles size={22} /></div>
      <div className="report-heading"><h2>{report.layout === 'choice' ? '塔罗 · 二选一解读' : report.deck === "iching" ? "易经 · 观卦解读" : "AI 解读报告"}</h2><p>{DECK_INFO[report.deck]?.name || report.deck} · {report.cards.length} 张 · {formatTime(at)}</p></div>
      <div className="report-tools">
        <button type="button" onClick={copy} aria-label="复制报告" title="复制报告">{copyState === '已复制' ? <Check size={17} /> : <Copy size={17} />}</button>
        <button type="button" onClick={download} aria-label="下载报告" title="下载文字报告"><Download size={17} /></button>
      </div>
    </header>
    {copyState && <p className="report-copy-status" role="status">{copyState}</p>}
    {report.question && <div className="report-question"><span>本次问题</span><p>{report.question}</p></div>}
    <section className="report-overview">
      <h3><Sparkles size={17} />核心解读</h3><p className="report-prose"><BrushText text={report.overview} animate={write}/></p>
    </section>
    <section className="report-section">
      <h3><BookOpen size={17} />{report.cards.length === 1 ? '牌面解析' : '逐张解析'}</h3>
      <div className="report-card-list">{report.cards.map(card => <CardReading animate={write} key={card.cardId} card={card} deck={report.deck} />)}</div>
    </section>
    {report.synthesis && <section className="report-section">
      <h3><Compass size={17} />{report.layout === 'choice' ? 'A / B 对照与建议' : report.cards.length > 1 ? '牌面联系' : report.synthesisKind === 'reality' ? '现实变量' : '主题联系'}</h3><p className="report-prose"><BrushText text={report.synthesis} animate={write}/></p>
    </section>}
    <section className="report-section report-actions">
      <h3><Check size={17} />行动建议</h3>
      <ul>{report.actions.map((action, i) => <li key={i}><span aria-hidden="true"><Check size={14} /></span>{action}</li>)}</ul>
    </section>
    <section className="report-reflection">
      <h3><MessageCircle size={17} />留给你的问题</h3><p className="report-prose"><BrushText text={report.reflection} animate={write}/></p>
      {onFollowUp && <button type="button" className="report-followup" onClick={() => onFollowUp(report.reflection)}>围绕这个问题继续聊 <span aria-hidden="true">→</span></button>}
    </section>
  </article>
}
