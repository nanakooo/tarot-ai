import { useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, RefreshCw, Sparkles, X } from 'lucide-react'
import { DECK_INFO, buildSpread, cardMeaning, positionsFor, shuffleDeck, spreadLabel } from '../decks'
import { IChingFace } from './IChingPanel'
import SaveSheet from './SaveSheet'
import ChoiceBranches from './ChoiceBranches'
import { CHOICE_CELLS } from '../choiceLayout'
import TarotNumber, { LenormandNumber } from './TarotNumber'
import { useModalDialog } from '../useModalDialog'
import { gsap, useGSAP, prefersReducedMotion, revealInOrder } from '../motion'
import { claimFlight, flightOrigin, remainingPicks, cardBackNumber, initialFanOffset, fanPage } from '../cardMotionPlan'

// 扇形参数：同时展开 FAN_VISIBLE 张，相邻两张夹角 FAN_STEP 度，
// 圆心在牌底下方 FAN_PIVOT 像素（与 styles.css 里的 --fan-pivot 保持一致）
const FAN_VISIBLE = 26
const FAN_STEP = 2.9
const FAN_HALF = (FAN_VISIBLE - 1) / 2
const FAN_PIVOT = 300
const CARD_WIDTH = 74
const CARD_HEIGHT = (CARD_WIDTH * 905) / 543
// 拖动时每移动多少像素转动一张牌
const FAN_STEP_PX = ((FAN_PIVOT + CARD_HEIGHT / 2) * FAN_STEP * Math.PI) / 180

function CardBackFace({ number }) {
  return <div className="table-backface" aria-hidden="true">{number != null && <span className="table-back-number">{number}</span>}<span className="table-back-symbol">✦</span></div>
}

function CardFrontFace({ card, deckKey }) {
  const [failedImage, setFailedImage] = useState('')
  if (deckKey === 'iching') return <div className="table-frontface"><IChingFace card={card}/></div>
  if (card.image && failedImage !== card.image) {
    return (
      <div className={`table-frontface ${card.isReversed ? 'is-reversed' : ''}`}>
        <img src={`${import.meta.env.BASE_URL}${card.image}`} alt={`${card.name} ${card.en}`} onError={() => setFailedImage(card.image)} />
        {deckKey === 'tarot' ? <TarotNumber card={card} /> : <LenormandNumber card={card} />}
      </div>
    )
  }
  // 缺少图像时保留文字牌面作为后备。
  return (
    <div className="table-frontface text">
      <span className="table-face-num">{card.num}</span>
      <strong>{card.name}</strong>
      <span className="table-face-en">{card.en}</span>
      <p>{cardMeaning({ ...card, deck: deckKey })}</p>
    </div>
  )
}

// Tilt, lift and shuffle use different nested elements, so no transforms compete.
function FanMotion({ isLifted, disabled, cardRef, number }) {
  const scope = useRef(null)
  const liftRef = useRef(null)
  const tiltRef = useRef(null)
  const { contextSafe } = useGSAP(() => {}, { scope })
  useGSAP(() => {
    const lift = liftRef.current
    const distance = window.matchMedia('(max-height: 700px)').matches ? -46 : window.matchMedia('(max-width: 480px)').matches ? -52 : -58
    gsap.to(lift, { y: isLifted ? distance : 0, scale: isLifted ? 1.4 : 1, duration: prefersReducedMotion() ? 0 : .32, ease: 'power3.out', overwrite: 'auto' })
  }, { scope, dependencies: [isLifted] })
  const tilt = contextSafe((active) => {
    if (prefersReducedMotion() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    gsap.to(tiltRef.current, { rotationX: active && !disabled ? -9 : 0, rotationY: active && !disabled ? 8 : 0, y: active && !disabled && !isLifted ? -5 : 0, duration: .25, ease: 'power2.out', overwrite: 'auto' })
  })
  useGSAP(() => { if (disabled) { gsap.killTweensOf(tiltRef.current); gsap.set(tiltRef.current, { rotationX: 0, rotationY: 0, y: 0 }) } }, { scope, dependencies: [disabled] })
  return <span ref={scope} className="table-fan-motion" onPointerEnter={() => tilt(true)} onPointerLeave={() => tilt(false)}>
    <span ref={node => { liftRef.current = node; cardRef(node) }} className={`table-fan-lift ${isLifted ? 'is-lifted' : ''}`}>
      <span ref={tiltRef} className="table-fan-tilt"><CardBackFace number={number} /></span>
    </span>
  </span>
}

/**
 * 自己抽牌的牌桌：整副牌洗匀后牌背在底部扇形展开。
 * 点一下 = 从扇形里抽出来放大；再点一下 = 抽出来并翻面；抽够张数后由用户决定要不要解读。
 * 扇形可以左右拖动，两侧按钮按组翻页。
 */
export default function CardTable({
  deckKey, count, allowReversed, layout, question, choices = [], onInterpret, onKeep, onClose,
}) {
  const size = deckKey === 'tarot' && count === 5 ? 5 : count === 3 ? 3 : 1
  const positions = positionsFor(deckKey, size, layout)
  const [deck, setDeck] = useState(() => shuffleDeck({ deckKey, allowReversed }))
  const [fan, setFan] = useState(() => ({ offset: initialFanOffset(deckKey, FAN_HALF), page: 0 }))
  const [dragging, setDragging] = useState(false)
  const [lifted, setLifted] = useState(null)
  const [taken, setTaken] = useState([])
  const [drawn, setDrawn] = useState([])
  const [flying, setFlying] = useState(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const [shuffling, setShuffling] = useState(true)
  const shuffleLock = useRef(true)
  const tableRef = useRef(null)
  const fanRef = useRef(null)
  const flightLayerRef = useRef(null)
  const cardRefs = useRef({})
  const slotRefs = useRef([])
  const dragRef = useRef(null)
  const movedRef = useRef(false)
  const flightRef = useRef(null)
  useModalDialog(tableRef)
  const isYi = deckKey === 'iching'
  const pageCount = Math.ceil(deck.length / FAN_VISIBLE)
  const { center: fanCenter, cards: fanCards } = fanPage(deck, taken, isYi ? deck.length : FAN_VISIBLE, fan.offset, fan.page)

  // A single completion commits all selected cards exactly once.
  const finishFlight = (batch) => {
    const cards = claimFlight(flightRef, batch)
    if (!cards) return
    setDrawn(old => [...old, ...cards])
    setFlying(null)
  }

  // Gather the visible cards into a stack, riffle them, then fan them out.
  // The inner motion layer is separate from the outer fan's rotation/drag.
  useGSAP(() => {
    const fan = fanRef.current
    const release = () => { shuffleLock.current = false; setShuffling(false) }
    if (isYi && fan) fan.scrollLeft = 0
    if (isYi || !fan || prefersReducedMotion()) { release(); return }
    const cards = [...fan.querySelectorAll('.table-fan-motion')]
    if (!cards.length) { release(); return }
    const rects = cards.map(node => node.getBoundingClientRect())
    const center = fan.getBoundingClientRect()
    const offsets = rects.map((rect, i) => {
      const angle = Number(cards[i].closest('.table-fan-card').dataset.angle) * Math.PI / 180
      const dx = center.left + center.width / 2 - (rect.left + rect.width / 2)
      const dy = center.bottom - rect.height / 2 - (rect.top + rect.height / 2)
      return { x: dx * Math.cos(angle) + dy * Math.sin(angle), y: -dx * Math.sin(angle) + dy * Math.cos(angle), rotation: -angle * 180 / Math.PI }
    })
    const tl = gsap.timeline({ defaults: { ease: 'power2.inOut' }, onComplete: release })
    tl.set(cards, { willChange: 'transform' })
      .to(cards, { x: i => offsets[i].x, y: i => offsets[i].y, rotation: i => offsets[i].rotation, duration: .25, stagger: { amount: .12, from: 'edges' } })
      .to(cards, { x: i => offsets[i].x + (i % 2 ? 25 : -25), y: i => offsets[i].y - 26, rotation: i => offsets[i].rotation + (i % 2 ? 6 : -6), duration: .22, stagger: { amount: .1, from: 'center' } })
      .to(cards, { x: 0, y: 0, rotation: 0, duration: .48, ease: 'power3.out', stagger: { amount: .24, from: 'center' } })
      .set(cards, { clearProps: 'transform,willChange' })
  }, { scope: tableRef, dependencies: [deck], revertOnUpdate: true })

  // Fly and turn around Y, with the front face visible at 180 degrees.
  // All geometry is captured before changing React state; no per-frame layout reads.
  useGSAP(() => {
    if (!flying) return
    if (prefersReducedMotion()) { finishFlight(flying); return }
    const nodes = [...flightLayerRef.current.querySelectorAll('.table-fly')]
    const tl = gsap.timeline({ onComplete: () => finishFlight(flying), defaults: { ease: 'power3.inOut' } })
    nodes.forEach((node, i) => {
      const item = flying.items[i]
      const face = node.querySelector('.table-fly-inner')
      const origin = item.origin
      const at = i * .16
      tl.set(node, { ...origin, willChange: 'transform', rotation: item.angle || 0 }, 0)
        .set(face, { rotationY: 0, willChange: 'transform' }, 0)
        .to(node, { x: origin.x * .38, y: origin.y * .38 - 18, scale: Math.max(1, origin.scale) * 1.08, rotation: 0, duration: .32 }, at)
        .to(face, { rotationY: 180, duration: .52, ease: 'power2.inOut' }, at + .12)
        .to(node, { x: 0, y: 0, scale: 1, duration: .42, ease: 'power3.out' }, at + .32)
    })
  }, { scope: tableRef, dependencies: [flying], revertOnUpdate: true })

  useGSAP(() => {
    revealInOrder([...tableRef.current.querySelectorAll('.table-top, .table-hint, .table-slot')], { stagger: .045, duration: .3 })
  }, { scope: tableRef })

  const done = drawn.length >= size && !flying
  useGSAP(() => {
    if (done) revealInOrder([...tableRef.current.querySelectorAll('.table-result > *')])
  }, { scope: tableRef, dependencies: [done], revertOnUpdate: true })
  const spread = useMemo(() => buildSpread({ deckKey, picks: drawn, question, layout: size === 5 ? 'choice' : layout, choices }), [deckKey, drawn, question, layout, size, choices])
  const names = spread.cards
    .map((card) => `${card.name}${deckKey === 'tarot' && card.isReversed ? '（逆位）' : ''}`)
    .join('、')

  const reshuffle = () => {
    if (shuffleLock.current || flightRef.current || flying || (drawn.length > 0 && !window.confirm('重新洗牌会放弃已抽到的牌，确定吗？'))) return
    shuffleLock.current = true
    setShuffling(true)
    setDeck(shuffleDeck({ deckKey, allowReversed }))
    setFan({ offset: initialFanOffset(deckKey, FAN_HALF), page: 0 })
    setLifted(null)
    setTaken([])
    setDrawn([])
    setFlying(null)
  }

  const closeTable = () => {
    if ((drawn.length || flying) && !window.confirm('关闭牌桌会放弃本次未保存的牌面，确定吗？')) return
    onClose()
  }

  // 洗好的牌堆本身已经随机，无需再次随机或向 AI 请求抽牌。
  const startFlight = (picks) => {
    if (shuffleLock.current || flightRef.current || !picks.length) return
    const fallback = fanRef.current.getBoundingClientRect()
    const items = picks.map(({ card, index }, i) => {
      const source = cardRefs.current[index]
      const to = slotRefs.current[drawn.length + i]?.getBoundingClientRect()
      if (!to) return null
      const from = source?.getBoundingClientRect() || { left: fallback.left + fallback.width / 2 - CARD_WIDTH / 2, top: fallback.bottom - CARD_HEIGHT, width: CARD_WIDTH, height: CARD_HEIGHT }
      if (card.image) { const preload = new Image(); preload.src = `${import.meta.env.BASE_URL}${card.image}` }
      const origin = flightOrigin(from, to)
      return origin ? { card, index, to, origin, angle: source ? Number(source.closest('.table-fan-card').dataset.angle) : 0 } : null
    })
    if (items.some(item => !item)) return
    const batch = { items }
    flightRef.current = batch
    setLifted(null)
    setTaken(old => [...old, ...picks.map(item => item.index)])
    setFlying(batch)
  }

  const quickDraw = () => {
    if (shuffleLock.current || flightRef.current || flying || done) return
    startFlight(remainingPicks(deck, taken, size, drawn.length))
  }

  const turnPage = (direction) => {
    if (shuffleLock.current || flightRef.current) return
    movedRef.current = false
    setLifted(null)
    if (isYi) {
      const row = fanRef.current
      const end = row.scrollWidth - row.clientWidth
      const next = row.scrollLeft + direction * row.clientWidth * .8
      const left = direction > 0 && row.scrollLeft >= end - 1 ? 0 : direction < 0 && row.scrollLeft <= 1 ? end : next
      row.scrollTo({ left, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
      return
    }
    setFan((old) => ({ ...old, page: (old.page + direction + pageCount) % pageCount }))
  }

  const tap = (index) => {
    if (movedRef.current) {
      // 刚才是拖动扇形，不是点牌
      movedRef.current = false
      return
    }
    if (shuffleLock.current || flightRef.current || flying || done || taken.includes(index)) return
    const card = deck[index]
    if (card.image) {
      // 先把牌面图预加载好，翻面时不用等
      const preload = new Image()
      preload.src = `${import.meta.env.BASE_URL}${card.image}`
    }
    if (lifted !== index) {
      setLifted(index)
      return
    }
    // 第二次点：抽出来并翻面，飞到上方对应的牌位
    startFlight([{ card, index }])
  }

  const onPointerDown = (event) => {
    if (shuffleLock.current || flightRef.current || done) return
    // 新一次按压开始：上一次拖动留下的标记作废，这次点牌才算数
    movedRef.current = false
    if (isYi) return
    dragRef.current = { x: event.clientX, offset: fanCenter, moved: false }
  }
  const onPointerMove = (event) => {
    const drag = dragRef.current
    if (!drag) return
    const dx = event.clientX - drag.x
    if (!drag.moved && Math.abs(dx) < 6) return
    if (!drag.moved) {
      drag.moved = true
      movedRef.current = true
      setDragging(true)
      setLifted(null)
    }
    const next = drag.offset - dx / FAN_STEP_PX
    setFan({ offset: ((next % deck.length) + deck.length) % deck.length, page: 0 })
  }
  const endDrag = () => {
    dragRef.current = null
    setDragging(false)
  }

  const hint = shuffling ? '\u6b63\u5728\u6d17\u724c\u2026' : done
    ? '牌已经翻开了'
    : flying
      ? '正在翻面…'
      : lifted !== null
        ? '再点一次，把它抽出来并翻面'
        : isYi ? `左右滑动选卦 · 还需取 ${size - drawn.length} 张`
        : `牌背都排好了，点一张你想抽的（还要抽 ${size - drawn.length} 张）`

  return (
    <dialog ref={tableRef} className={`table-overlay gsap-table deck-${deckKey} ${deckKey === "iching" ? "yi-table" : ""} ${size === 5 ? `choice-table ${done ? 'choice-table-done' : ''}` : ''}`} aria-busy={shuffling || !!flying} aria-label="自己抽牌" onCancel={event => { event.preventDefault(); closeTable() }}>
      <div className="table-sheet">
        <header className="table-top">
          <button type="button" className="table-close" onClick={closeTable} aria-label="关闭牌桌"><X size={17} /></button>
          <div className="table-title">
            <h2>{deckKey === "iching" ? "静心取卦" : "自己抽牌"}</h2>
            <p>{DECK_INFO[deckKey].name} · {spreadLabel(deckKey, size, layout)}</p>
          </div>
          <span className="table-progress">已抽 {drawn.length}/{size}</span>
        </header>

        {question && <p className="table-question">「{question}」</p>}

        <div className="table-stage">
          <p className="table-hint" aria-live="polite">{hint}</p>

          <div className={`table-slots ${size === 5 ? 'choice-table-slots choice-layout' : ''}`}>
            {size === 5 && <ChoiceBranches choices={choices} />}
            {positions.map((position, index) => (
              <div
                key={position}
                ref={(node) => { slotRefs.current[index] = node }}
                className={`table-slot ${drawn[index] ? 'filled' : ''}`}
                data-choice-area={size === 5 ? CHOICE_CELLS[index].area : undefined}
              >
                {drawn[index]
                  ? <CardFrontFace card={drawn[index]} deckKey={deckKey} />
                  : <span className="table-slot-label">{position}</span>}
                {drawn[index] && <span className="table-slot-pos">{position}</span>}
              </div>
            ))}
          </div>

          {done ? (
            <div className="table-result">
              <p className="table-result-text">{deckKey === "iching" ? "所得卦象" : "你抽到"} <strong>{names}</strong>{deckKey === "iching" ? "，是否观卦解读？" : " 牌，是否解读？"}</p>
              {drawn.some((card) => card.image) && (
                <p className="table-save-hint">长按牌面可保存到相册</p>
              )}
              <div className="table-result-actions">
                <button type="button" className="primary-button" onClick={() => onInterpret(spread)}>
                  <Sparkles size={15} />解读
                </button>
                <button type="button" className="secondary-button" onClick={() => setSaveOpen(true)}>
                  <Download size={15} />保存到相册
                </button>
                <button type="button" className="ghost-button" onClick={() => onKeep(spread)}>先不解读</button>
              </div>
            </div>
          ) : (
            <div className="table-quick-actions"><button type="button" className="ghost-button table-reshuffle" disabled={shuffling || !!flying} onClick={reshuffle}>
              <RefreshCw size={14} />重新洗牌
            </button><button type="button" className="secondary-button" disabled={shuffling || !!flying} onClick={quickDraw}><Sparkles size={14} />快捷抽牌</button></div>
          )}
        </div>

        {!(isYi && done) && <div className="table-fan-wrap">
          <button
            type="button"
            className="table-fan-btn left"
            onClick={() => turnPage(-1)}
            disabled={done || shuffling || !!flying}
            aria-label="上一组牌"
          ><ChevronLeft size={18} /></button>

          <div
            ref={fanRef}
            className={`table-fan ${dragging ? 'is-dragging' : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onPointerLeave={endDrag}
          >
            {fanCards.map(({ card, index, delta }) => {
              const isLifted = lifted === index
              const angle = isYi ? 0 : delta * FAN_STEP
              const edge = Math.abs(delta) - (FAN_HALF - 2)
              const opacity = isLifted || cardBackNumber(deckKey, index) != null ? 1 : Math.max(0.3, 1 - Math.max(0, edge) * 0.35)
              return (
                <button
                  key={card.id}
                  type="button"
                  className="table-fan-card"
                  disabled={done || shuffling || !!flying}
                  data-angle={isLifted ? angle * 0.35 : angle}
                  style={isYi ? undefined : {
                    transform: `rotate(${isLifted ? angle * 0.35 : angle}deg)`,
                    zIndex: isLifted ? 400 : 10 + Math.round((delta + FAN_HALF) * 10),
                    opacity,
                  }}
                  onClick={() => tap(index)}
                  aria-label={`第 ${index + 1} 张牌背`}
                >
                  {isYi ? <span className={`yi-back-lift ${isLifted ? 'is-lifted' : ''}`}
                    ref={node => { if (node) cardRefs.current[index] = node; else delete cardRefs.current[index] }}>
                    <CardBackFace/>
                  </span> : <FanMotion
                    number={cardBackNumber(deckKey, index)}
                    isLifted={isLifted} disabled={shuffling || !!flying || dragging || done}
                    cardRef={(node) => { if (node) cardRefs.current[index] = node; else delete cardRefs.current[index] }}
                  />}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            className="table-fan-btn right"
            onClick={() => turnPage(1)}
            disabled={done || shuffling || !!flying}
            aria-label="下一组牌"
          ><ChevronRight size={18} /></button>
        </div>}
      </div>

      {flying && <div className="table-flight-layer" ref={flightLayerRef} aria-hidden="true">
        {flying.items.map(({ card, index, to }) => (
          <div key={card.id} className="table-fly" style={{ left: to.left, top: to.top, width: to.width, height: to.height }}>
            {isYi && <span className="yi-petals">{Array.from({length: 8}, (_, i) => <i key={i} style={{'--petal': i}}/>)}</span>}
            <div className="table-fly-inner">
              <CardBackFace number={cardBackNumber(deckKey, index)} />
              <CardFrontFace card={card} deckKey={deckKey} />
            </div>
          </div>
        ))}
      </div>}

      {saveOpen && <SaveSheet spread={spread} onClose={() => setSaveOpen(false)} />}
    </dialog>
  )
}
