import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, RefreshCw, Sparkles, X } from 'lucide-react'
import { DECK_INFO, buildSpread, cardMeaning, positionsFor, shuffleDeck, spreadLabel } from '../decks'
import SaveSheet from './SaveSheet'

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

/** 环形展开：扇形转到头会接回另一端，保证每一张都抽得到。 */
function wrapDelta(index, offset, total) {
  let delta = (index - offset) % total
  if (delta > total / 2) delta -= total
  if (delta < -total / 2) delta += total
  return delta
}

function CardBackFace() {
  return <div className="table-backface" aria-hidden="true"><span>✦</span></div>
}

function CardFrontFace({ card, deckKey }) {
  if (card.image) {
    return (
      <div className={`table-frontface ${card.isReversed ? 'is-reversed' : ''}`}>
        <img src={`${import.meta.env.BASE_URL}${card.image}`} alt={`${card.name} ${card.en}`} />
      </div>
    )
  }
  // 雷诺曼暂无牌图，沿用文字牌面
  return (
    <div className="table-frontface text">
      <span className="table-face-num">{card.num}</span>
      <strong>{card.name}</strong>
      <span className="table-face-en">{card.en}</span>
      <p>{cardMeaning({ ...card, deck: deckKey })}</p>
    </div>
  )
}

/**
 * 自己抽牌的牌桌：整副牌洗匀后牌背在底部扇形展开。
 * 点一下 = 从扇形里抽出来放大；再点一下 = 抽出来并翻面；抽够张数后由用户决定要不要解读。
 * 扇形可以左右拖动或用两侧按钮转动，78 张牌都能转到面前。
 */
export default function CardTable({
  deckKey, count, allowReversed, question, onInterpret, onKeep, onClose,
}) {
  const size = count === 3 ? 3 : 1
  const positions = positionsFor(deckKey, size)
  const [deck, setDeck] = useState(() => shuffleDeck({ deckKey, allowReversed }))
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [lifted, setLifted] = useState(null)
  const [taken, setTaken] = useState([])
  const [drawn, setDrawn] = useState([])
  const [flying, setFlying] = useState(null)
  const [saveOpen, setSaveOpen] = useState(false)
  const cardRefs = useRef({})
  const slotRefs = useRef([])
  const dragRef = useRef(null)
  const movedRef = useRef(false)

  // 翻面动画结束后把牌放进上方的牌位
  useEffect(() => {
    if (!flying) return undefined
    const timer = window.setTimeout(() => {
      setDrawn((old) => [...old, flying.card])
      setFlying(null)
    }, 900)
    return () => window.clearTimeout(timer)
  }, [flying])

  const done = drawn.length >= size && !flying
  const spread = useMemo(() => buildSpread({ deckKey, picks: drawn, question }), [deckKey, drawn, question])
  const names = spread.cards
    .map((card) => `${card.name}${deckKey === 'tarot' && card.isReversed ? '（逆位）' : ''}`)
    .join('、')

  const reshuffle = () => {
    setDeck(shuffleDeck({ deckKey, allowReversed }))
    setOffset(0)
    setLifted(null)
    setTaken([])
    setDrawn([])
    setFlying(null)
  }

  const rotate = (step) => {
    setOffset((old) => (((old + step) % deck.length) + deck.length) % deck.length)
  }

  const tap = (index) => {
    if (movedRef.current) {
      // 刚才是拖动扇形，不是点牌
      movedRef.current = false
      return
    }
    if (flying || done || taken.includes(index)) return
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
    const from = cardRefs.current[index]?.getBoundingClientRect()
    const to = slotRefs.current[drawn.length]?.getBoundingClientRect()
    if (!from || !to) return
    setLifted(null)
    setTaken((old) => [...old, index])
    setFlying({ card, from, to })
  }

  const onPointerDown = (event) => {
    // 新一次按压开始：上一次拖动留下的标记作废，这次点牌才算数
    movedRef.current = false
    dragRef.current = { x: event.clientX, offset, moved: false }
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
    setOffset(((next % deck.length) + deck.length) % deck.length)
  }
  const endDrag = () => {
    dragRef.current = null
    setDragging(false)
  }

  const fanCards = deck
    .map((card, index) => ({ card, index, delta: wrapDelta(index, offset, deck.length) }))
    .filter(({ index, delta }) => !taken.includes(index) && Math.abs(delta) <= FAN_HALF + 0.5)

  const hint = done
    ? '牌已经翻开了'
    : flying
      ? '正在翻面…'
      : lifted !== null
        ? '再点一次，把它抽出来并翻面'
        : `牌背都排好了，点一张你想抽的（还要抽 ${size - drawn.length} 张）`

  return (
    <div className="table-overlay" role="dialog" aria-modal="true" aria-label="自己抽牌">
      <div className="table-sheet">
        <header className="table-top">
          <button type="button" className="table-close" onClick={onClose} aria-label="关闭牌桌"><X size={17} /></button>
          <div className="table-title">
            <h2>自己抽牌</h2>
            <p>{DECK_INFO[deckKey].name} · {spreadLabel(deckKey, size)}</p>
          </div>
          <span className="table-progress">已抽 {drawn.length}/{size}</span>
        </header>

        {question && <p className="table-question">「{question}」</p>}

        <div className="table-stage">
          <p className="table-hint">{hint}</p>

          <div className="table-slots">
            {positions.map((position, index) => (
              <div
                key={position}
                ref={(node) => { slotRefs.current[index] = node }}
                className={`table-slot ${drawn[index] ? 'filled' : ''}`}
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
              <p className="table-result-text">你抽到 <strong>{names}</strong> 牌，是否解读？</p>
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
            <button type="button" className="ghost-button table-reshuffle" onClick={reshuffle}>
              <RefreshCw size={14} />重新洗牌
            </button>
          )}
        </div>

        <div className="table-fan-wrap">
          <button
            type="button"
            className="table-fan-btn left"
            onClick={() => rotate(-5)}
            disabled={done}
            aria-label="扇形向左转"
          ><ChevronLeft size={18} /></button>

          <div
            className={`table-fan ${dragging ? 'is-dragging' : ''}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onPointerLeave={endDrag}
          >
            {fanCards.map(({ card, index, delta }) => {
              const isLifted = lifted === index
              const angle = delta * FAN_STEP
              const edge = Math.abs(delta) - (FAN_HALF - 2)
              const opacity = isLifted ? 1 : Math.max(0.3, 1 - Math.max(0, edge) * 0.35)
              return (
                <button
                  key={card.id}
                  type="button"
                  className="table-fan-card"
                  disabled={done}
                  style={{
                    transform: `rotate(${isLifted ? angle * 0.35 : angle}deg)`,
                    zIndex: isLifted ? 40 : 10 + Math.round((delta + FAN_HALF) * 10),
                    opacity,
                  }}
                  onClick={() => tap(index)}
                  aria-label={`第 ${index + 1} 张牌背`}
                >
                  <span
                    ref={(node) => { if (node) cardRefs.current[index] = node; else delete cardRefs.current[index] }}
                    className={`table-fan-lift ${isLifted ? 'is-lifted' : ''}`}
                  >
                    <CardBackFace />
                  </span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            className="table-fan-btn right"
            onClick={() => rotate(5)}
            disabled={done}
            aria-label="扇形向右转"
          ><ChevronRight size={18} /></button>
        </div>
      </div>

      {flying && (
        <div
          className="table-fly"
          style={{
            left: flying.to.left,
            top: flying.to.top,
            width: flying.to.width,
            height: flying.to.height,
            '--fx': `${flying.from.left - flying.to.left}px`,
            '--fy': `${flying.from.top - flying.to.top}px`,
            '--fs': flying.from.width / flying.to.width,
          }}
        >
          <div className="table-fly-inner">
            <CardBackFace />
            <CardFrontFace card={flying.card} deckKey={deckKey} />
          </div>
        </div>
      )}

      {saveOpen && <SaveSheet spread={spread} onClose={() => setSaveOpen(false)} />}
    </div>
  )
}
