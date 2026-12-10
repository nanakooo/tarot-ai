import { useEffect, useRef, useState } from 'react'
import { ArrowUp, RotateCcw, Settings2, Sparkles } from 'lucide-react'
import Brand from './Brand'
import CardTable from './CardTable'
import { DECK_INFO, SPREAD_OPTIONS, cardMeaning } from '../decks'
import { QUICK_QUESTIONS, formatTime } from '../chat'

function ChatBubble({ message }) {
  const isUser = message.role === 'user'
  return (
    <div className={`chat-row ${isUser ? 'user' : 'assistant'}`}>
      {!isUser && <span className="chat-avatar" aria-hidden="true"><Sparkles size={15} strokeWidth={2.2} /></span>}
      <div className="chat-message">
        <div className="chat-bubble">{message.content}</div>
        <span className="chat-time">{formatTime(message.at)}</span>
      </div>
    </div>
  )
}

function DrawnCard({ card, index, deck }) {
  const orientation = deck === 'tarot' ? (card.isReversed ? '逆位' : '正位') : ''
  const cardClass = `drawn-card ${card.isReversed ? 'is-reversed' : ''}`
  const style = { '--deal-delay': `${index * 150}ms` }

  // 雷诺曼暂无牌图，沿用原来的文字牌面
  if (!card.image) {
    return (
      <div className={cardClass} style={style}>
        <div className="drawn-card-inner">
          <span className="card-corner top">{card.position}</span>
          <span className="card-glyph" aria-hidden="true">✦</span>
          <span className="card-num">{card.num}</span>
          <strong className="card-name">{card.name}</strong>
          <span className="card-en">{card.en}</span>
          {orientation && <span className={`card-orientation ${card.isReversed ? 'reversed' : ''}`}>{orientation}</span>}
          <p className="card-meaning">{cardMeaning({ ...card, deck })}</p>
          <span className="card-corner bottom">{card.arcana || DECK_INFO[deck].short}</span>
        </div>
      </div>
    )
  }

  return (
    <div className={`${cardClass} has-image`} style={style}>
      <div className="drawn-card-inner">
        <div className="card-image-wrap">
          <img
            className="card-image"
            src={`${import.meta.env.BASE_URL}${card.image}`}
            alt={`${card.name} ${card.en}`}
            loading="lazy"
          />
          <span className="card-position-tag">{card.position}</span>
          {orientation && <span className={`card-orientation ${card.isReversed ? 'reversed' : ''}`}>{orientation}</span>}
        </div>
        <div className="card-meta">
          <strong className="card-name">{card.name}</strong>
          <span className="card-en">{card.en}</span>
          <p className="card-meaning">{cardMeaning({ ...card, deck })}</p>
          <span className="card-corner bottom">{card.arcana || DECK_INFO[deck].short}</span>
        </div>
      </div>
    </div>
  )
}

function SpreadCard({ message, onInterpret }) {
  const spread = message.spread
  if (!spread?.cards?.length) return null
  return (
    <div className="spread-wrap">
      <div className="spread-head">
        <span className="spread-deck"><Sparkles size={12} />{spread.deckName}</span>
        <span className="spread-label">{spread.spreadLabel}</span>
        <span className="spread-time">{formatTime(message.at)}</span>
      </div>
      {spread.question && <p className="spread-question">「{spread.question}」</p>}
      <div className={`card-grid count-${spread.count}`}>
        {spread.cards.map((card, index) => (
          <DrawnCard key={card.id} card={card} index={index} deck={spread.deck} />
        ))}
      </div>
      {spread.cards.some((card) => card.image) && (
        <p className="spread-save-hint">长按牌面可保存到相册</p>
      )}
      {message.pending && (
        <button className="spread-interpret" onClick={() => onInterpret(message.id)}>
          <Sparkles size={14} />解读这组牌
        </button>
      )}
    </div>
  )
}

export default function ChatPage({
  profile, prefs, messages, thinking, chatError,
  onDraw, onKeepSpread, onInterpret, onSend, onPrefsChange, onReset, onRetry, onOpenSettings,
}) {
  const [input, setInput] = useState('')
  const [tableQuestion, setTableQuestion] = useState(null)
  const scrollRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages, thinking, chatError])

  const autoGrow = (element) => {
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 110)}px`
  }

  const submit = (mode, text) => {
    if (thinking) return
    const value = String(text ?? input).trim()
    if (mode === 'ask' && !value) return
    if (mode === 'draw') {
      // 打开牌桌，牌由用户自己抽；问题留在输入框里方便改
      setTableQuestion(value)
      return
    }
    setInput('')
    if (inputRef.current) inputRef.current.style.height = 'auto'
    onSend(value)
  }

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit('ask')
    }
  }

  const pickQuick = (text) => {
    setInput(text)
    if (inputRef.current) {
      inputRef.current.focus()
      autoGrow(inputRef.current)
    }
  }

  const isTarot = prefs.deck === 'tarot'
  const showStarters = messages.length <= 1 && !thinking

  return (
    <>
    <div className="chat-page">
      <div className="chat-topbar">
        <Brand />
        <div className="chat-topbar-actions">
          <button className="chat-icon-button" onClick={onReset} aria-label="开始新对话" title="开始新对话"><RotateCcw size={17} /></button>
          <button className="profile-dot" onClick={onOpenSettings} aria-label="设置"><Settings2 size={16} /></button>
        </div>
      </div>

      <div className="chat-scroll" ref={scrollRef}>
        <div className="chat-daymark">今天 · 牌语 AI 抽牌</div>
        {messages.map((message) => (
          message.kind === 'spread'
            ? <SpreadCard key={message.id} message={message} onInterpret={onInterpret} />
            : <ChatBubble key={message.id} message={message} />
        ))}

        {thinking && (
          <div className="chat-row assistant">
            <span className="chat-avatar" aria-hidden="true"><Sparkles size={15} strokeWidth={2.2} /></span>
            <div className="chat-message">
              <div className="chat-bubble chat-typing" aria-label="正在解读"><i /><i /><i /></div>
            </div>
          </div>
        )}

        {showStarters && (
          <div className="quick-starters">
            <p>不知道问什么？挑一个</p>
            <div className="quick-chips">
              {QUICK_QUESTIONS.map((text) => <button key={text} onClick={() => pickQuick(text)}>{text}</button>)}
            </div>
          </div>
        )}

        {chatError && (
          <div className="chat-error" role="alert">
            <span>{chatError}</span>
            <button onClick={onRetry}>重试解读</button>
          </div>
        )}

        <p className="chat-disclaimer">抽牌与解读仅供自我觉察和闲聊参考，不构成医疗、法律、投资等决定的依据</p>
      </div>

      <div className="chat-composer">
        <div className="draw-controls">
          <div className="seg-group" role="group" aria-label="选择牌种">
            {Object.values(DECK_INFO).map((deck) => (
              <button
                key={deck.key}
                className={prefs.deck === deck.key ? 'active' : ''}
                onClick={() => onPrefsChange({ deck: deck.key })}
                title={deck.hint}
              >{deck.name}</button>
            ))}
          </div>
          <div className="seg-group small" role="group" aria-label="选择牌数">
            {SPREAD_OPTIONS.map((option) => (
              <button
                key={option.count}
                className={prefs.count === option.count ? 'active' : ''}
                onClick={() => onPrefsChange({ count: option.count })}
              >{option.label}</button>
            ))}
          </div>
        </div>

        <div className="composer-subrow">
          <span className="deck-hint">{DECK_INFO[prefs.deck].hint} · {prefs.count === 3 ? '三张' : '单张'}</span>
          {isTarot && (
            <button
              className={`reversed-toggle ${prefs.allowReversed ? 'on' : ''}`}
              onClick={() => onPrefsChange({ allowReversed: !prefs.allowReversed })}
            >逆位 {prefs.allowReversed ? '开' : '关'}</button>
          )}
        </div>

        <div className="composer-box">
          <textarea
            ref={inputRef}
            rows="1"
            maxLength="500"
            value={input}
            placeholder="写下你想问的事，然后点抽牌…"
            aria-label="输入问题"
            onChange={(event) => { setInput(event.target.value); autoGrow(event.target) }}
            onKeyDown={handleKeyDown}
          />
          <button className="send-button" onClick={() => submit('ask')} disabled={!input.trim() || thinking} aria-label="发送追问" title="继续追问"><ArrowUp size={18} strokeWidth={2.4} /></button>
          <button className="draw-button" onClick={() => submit('draw')} disabled={thinking} aria-label="打开牌桌自己抽牌"><Sparkles size={16} />抽牌</button>
        </div>
        <p className="composer-hint">点「抽牌」打开牌桌自己抽 · 抽完再决定要不要解读</p>
      </div>
    </div>

    {/* 牌桌放在 chat-page 之外：chat-page 的入场动画会生成层叠上下文，会被底部导航盖住 */}
    {tableQuestion !== null && (
      <CardTable
        key={`${prefs.deck}-${prefs.count}-${prefs.allowReversed}`}
        deckKey={prefs.deck}
        count={prefs.count}
        allowReversed={prefs.allowReversed}
        question={tableQuestion}
        onInterpret={(spread) => { setTableQuestion(null); onDraw(tableQuestion, spread) }}
        onKeep={(spread) => { setTableQuestion(null); onKeepSpread(tableQuestion, spread) }}
        onClose={() => setTableQuestion(null)}
      />
    )}
    </>
  )
}
