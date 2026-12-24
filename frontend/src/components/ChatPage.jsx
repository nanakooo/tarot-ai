import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUp, RotateCcw, Settings2, Sparkles, Square } from 'lucide-react'
import Brand from './Brand'
import CardTable from './CardTable'
import IChingPanel, { IChingFace, HexagramDetails, IChingGalleryButton } from './IChingPanel'
import TarotNumber, { LenormandNumber } from './TarotNumber'
import { DECK_INFO, SPREAD_OPTIONS, TAROT_LAYOUTS, cardMeaning, cardImage } from '../decks'
import { QUICK_QUESTIONS, formatTime, hasReadingSpread } from '../chat'
import { isReadingReport } from '../report'
import ReadingReport from './ReadingReport'
import ChoiceBranches from './ChoiceBranches'
import { CHOICE_CELLS } from '../choiceLayout'
import { useGSAP, revealInOrder } from '../motion'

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

function DrawnCard({ card, deck, choiceArea }) {
  const orientation = deck === 'tarot' ? (card.isReversed ? '逆位' : '正位') : ''
  const cardClass = `drawn-card ${card.isReversed ? 'is-reversed' : ''}`
  const image = cardImage(card)
  const [failedImage, setFailedImage] = useState('')

  // 未知或损坏的旧记录没有牌图时，仍可显示文字信息。
  if (!image || failedImage === image) {
    return (
      <div className={cardClass} data-choice-area={choiceArea}>
        <div className="drawn-card-inner">
          <span className="card-corner top">{card.position}</span>
          <span className="card-glyph" aria-hidden="true">✦</span>
          <span className="card-num">{card.num}</span>
          <strong className="card-name">{card.name}</strong>
          <span className="card-en">{card.en}</span>
          {orientation && <span className={`card-orientation ${card.isReversed ? 'reversed' : ''}`}>{orientation}</span>}
          <p className="card-meaning">{cardMeaning({ ...card, deck })}</p>{deck === "iching" && <HexagramDetails card={card}/>}
          <span className="card-corner bottom">{card.arcana || DECK_INFO[deck].short}</span>
        </div>
      </div>
    )
  }

  return (
    <div className={`${cardClass} has-image`} data-choice-area={choiceArea}>
      <div className="drawn-card-inner">
        {deck === 'iching' ? <IChingFace card={card}/> : <div className="card-image-wrap">
          <img
            className="card-image"
            src={`${import.meta.env.BASE_URL}${image}`}
            alt={`${card.name} ${card.en}`}
            loading="lazy"
            onError={() => setFailedImage(image)}
          />
          <span className="card-position-tag">{card.position}</span>
          {deck === 'tarot' ? <TarotNumber card={card} /> : <LenormandNumber card={card} />}
          {orientation && <span className={`card-orientation ${card.isReversed ? 'reversed' : ''}`}>{orientation}</span>}
        </div>}
        <div className="card-meta">
          <strong className="card-name">{card.name}</strong>
          <span className="card-en">{card.en}</span>
          <p className="card-meaning">{cardMeaning({ ...card, deck })}</p>{deck === "iching" && <HexagramDetails card={card}/>}
          <span className="card-corner bottom">{card.arcana || DECK_INFO[deck].short}</span>
        </div>
      </div>
    </div>
  )
}

function SpreadCard({ message, onInterpret, thinking, animate = false }) {
  const spread = message.spread
  const spreadRef = useRef(null)
  useGSAP(() => {
    if (animate && spreadRef.current) revealInOrder([...spreadRef.current.querySelectorAll('.drawn-card')], { stagger: .13, duration: .48 })
  }, { scope: spreadRef })
  if (!spread?.cards?.length) return null
  const isChoice = spread.deck === 'tarot' && spread.count === 5
  return (
    <div className={`spread-wrap gsap-spread deck-${spread.deck} ${spread.deck === "iching" ? "yi-spread" : ""}`} ref={spreadRef}>
      <div className="spread-head">
        <span className="spread-deck"><Sparkles size={12} />{spread.deckName}</span>
        <span className="spread-label">{spread.spreadLabel}</span>
        <span className="spread-time">{formatTime(message.at)}</span>
      </div>
      {spread.question && <p className="spread-question">「{spread.question}」</p>}
      <div className={`card-grid count-${spread.count}${isChoice ? ' choice-layout' : ''}`}>
        {isChoice && <ChoiceBranches choices={spread.choices} />}
        {spread.cards.map((card, index) => (
          <DrawnCard key={card.id} card={card} deck={spread.deck} choiceArea={isChoice ? CHOICE_CELLS[index]?.area : undefined} />
        ))}
      </div>
      {spread.cards.some(cardImage) && (
        <p className="spread-save-hint">长按牌面可保存到相册</p>
      )}
      {message.pending && (
        <button className="spread-interpret" disabled={thinking} onClick={() => onInterpret(message.id)}>
          <Sparkles size={14} />解读这组牌
        </button>
      )}
    </div>
  )
}

export default function ChatPage({
  profile, prefs, messages, thinking, draft, chatError, readingStatus, onStop,
  onDraw, onKeepSpread, onInterpret, onSend, onPrefsChange, onReset, onRetry, onOpenSettings,
}) {
  const [input, setInput] = useState('')
  const [tableQuestion, setTableQuestion] = useState(null)
  const [choiceA, setChoiceA] = useState('')
  const [choiceB, setChoiceB] = useState('')
  const [tableChoices, setTableChoices] = useState([])
  const [choiceError, setChoiceError] = useState('')
  const scrollRef = useRef(null)
  const initialMessageIds = useRef(new Set(messages.map(item => item.id)))
  const inputRef = useRef(null)
  const stickToBottom = useRef(true)
  const draftText = draft?.content || ''
  const showStarters = messages.length <= 1 && !thinking
  const currentSpreadId = messages.findLast(item => item.kind === 'spread')?.id
  const canFollowUp = hasReadingSpread(messages)
  const isChoice = prefs.deck === 'tarot' && prefs.count === 5
  const sendLabel = isChoice && (!canFollowUp || choiceA.trim() || choiceB.trim()) ? '自动抽取二选一牌阵' : canFollowUp ? '发送追问' : '自动抽牌并解读'

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    if (showStarters) {
      element.scrollTop = 0
      stickToBottom.current = true
      return
    }
    // 流式输出时用户可能正在往上翻旧内容，这时别再把他拽回底部
    if (stickToBottom.current) element.scrollTop = element.scrollHeight
  }, [messages, thinking, chatError, draftText, showStarters, prefs.deck])

  const autoGrow = (element) => {
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${Math.min(element.scrollHeight, 110)}px`
  }

  const submit = (mode, text) => {
    if (thinking) return
    let value = String(text ?? input).trim()
    const choices = isChoice ? [choiceA.trim(), choiceB.trim()] : []
    const followup = isChoice && mode === 'ask' && canFollowUp && !choices.some(Boolean)
    if (isChoice && !followup) {
      if (!choices.every(Boolean) || choices[0] === choices[1]) { setChoiceError('请填写两个不同的选项 A 和 B'); return }
      value = `${value || '这两个选项如何取舍？'}\n选项 A：${choices[0]}\n选项 B：${choices[1]}`
      setChoiceError('')
    }
    if (mode === 'ask' && !value) return
    stickToBottom.current = true
    if (mode === 'draw') {
      // 打开牌桌，牌由用户自己抽；问题留在输入框里方便改
      setTableChoices(choices)
      setTableQuestion(value)
      return
    }
    setInput('')
    if (inputRef.current) inputRef.current.style.height = 'auto'
    onSend(value, followup ? [] : choices)
    if (isChoice && !followup) { setChoiceA(''); setChoiceB('') }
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
      requestAnimationFrame(() => autoGrow(inputRef.current))
    }
  }

  const isTarot = prefs.deck === 'tarot'
  const isIChing = prefs.deck === 'iching'

  return (
    <>
    <main className="chat-page" aria-label="抽牌解读">
      <div className="chat-topbar">
        <Brand compact />
        <h1 className="desktop-page-heading">抽牌解读</h1>
        <div className="chat-topbar-actions">
          {isIChing && !showStarters && <IChingGalleryButton/>}
          <button className="chat-icon-button" onClick={onReset} aria-label="开始新对话" title="开始新对话"><RotateCcw size={17} /></button>
          <button className="profile-dot" onClick={onOpenSettings} aria-label="设置"><Settings2 size={16} /></button>
        </div>
      </div>

      <div className={`chat-scroll${showStarters ? ' is-welcome' : ''}`} ref={scrollRef} role="region" aria-label="对话内容" onScroll={event => {
        const el = event.currentTarget
        stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160
      }}>
        {showStarters ? (isIChing ? <IChingPanel onDraw={() => submit("draw")}/> : (
          <section className={`welcome-panel ${isTarot ? 'deck-tarot' : 'deck-lenormand'}`} aria-labelledby="welcome-heading">
            <div className="welcome-copy">
              <h2 id="welcome-heading">此刻，你想问些什么？</h2>
              <p>写下心中的问题，选择牌种与牌阵，亲手抽出属于你的牌。</p>
              <button type="button" className="welcome-cta primary-button" onClick={() => submit('draw')}><Sparkles size={17} aria-hidden="true" />开始抽牌<ArrowRight size={16} aria-hidden="true" /></button>
            </div>
            <div className="welcome-art" aria-hidden="true">
              {(isTarot ? ['tarot/t03.webp', 'tarot/t18.webp', 'tarot/t20.webp'] : ['lenormand/l02.webp', 'lenormand/l16.webp', 'lenormand/l24.webp']).map((image, i) => <img key={image} className={`welcome-card card-${i + 1}`} src={`${import.meta.env.BASE_URL}cards/${image}`} alt="" />)}
            </div>
          </section>)) : messages.map((message) => (
          message.kind === 'spread'
            ? <SpreadCard key={message.id} message={message} animate={!initialMessageIds.current.has(message.id)} onInterpret={onInterpret} thinking={thinking} />
            : message.role === 'assistant' && isReadingReport(message.report)
              ? <ReadingReport key={message.id} message={message} animate={!initialMessageIds.current.has(message.id)} onFollowUp={!thinking && currentSpreadId && message.spreadId === currentSpreadId ? (question) => { setInput(old => old.trim() ? `${old}\n我想进一步思考：${question}` : `我想进一步思考：${question}`); inputRef.current?.focus(); requestAnimationFrame(() => autoGrow(inputRef.current)) } : undefined} />
              : <ChatBubble key={message.id} message={message} />
        ))}

        {draftText && (
          <div className="chat-row assistant">
            <span className="chat-avatar" aria-hidden="true"><Sparkles size={15} strokeWidth={2.2} /></span>
            <div className="chat-message">
              {/* 打字机写到这里还只是草稿，落定时才变成正式消息 */}
              <div className={`chat-bubble is-streaming${draft?.done ? ' is-done' : ''}`}>{draftText}</div>
            </div>
          </div>
        )}

        {thinking && !draftText && (
          <div className="chat-row assistant">
            <span className="chat-avatar" aria-hidden="true"><Sparkles size={15} strokeWidth={2.2} /></span>
            <div className="chat-message">
              <div className="chat-bubble reading-progress" role="status"><span className="chat-typing" aria-hidden="true"><i /><i /><i /></span>{readingStatus || '正在解读…'}</div>
            </div>
          </div>
        )}

        {showStarters && (
          <div className="quick-starters">
            <h2>试着问问</h2>
            <div className="quick-chips">
              {QUICK_QUESTIONS.map((text) => <button type="button" key={text} onClick={() => pickQuick(text)}><span>{text}</span><ArrowRight size={15} aria-hidden="true" /></button>)}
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
        {thinking && <div className="reading-toolbar"><span>{readingStatus || '正在生成解读…'}</span><button className="secondary-button" onClick={onStop}><Square size={13} />停止解读</button></div>}
        <div className="draw-controls">
          <div className="seg-group" role="group" aria-label="选择牌种">
            {Object.values(DECK_INFO).map((deck) => (
              <button
                key={deck.key}
                className={prefs.deck === deck.key ? 'active' : ''}
                aria-pressed={prefs.deck === deck.key}
                onClick={() => onPrefsChange({ deck: deck.key })}
                title={deck.hint}
              >{deck.name}</button>
            ))}
          </div>
          <div className="seg-group small" role="group" aria-label="选择牌数">
            {SPREAD_OPTIONS.filter(option => !option.tarotOnly || isTarot).map((option) => (
              <button
                key={option.count}
                className={prefs.count === option.count ? 'active' : ''}
                aria-pressed={prefs.count === option.count}
                onClick={() => onPrefsChange({ count: option.count })}
              >{option.label}</button>
            ))}
          </div>
        </div>

        <div className="composer-subrow">
          {isTarot && prefs.count === 3 ? <select aria-label="选择三张塔罗牌阵" className="layout-select" value={prefs.layout || 'timeline'} onChange={e => onPrefsChange({ layout: e.target.value })}>
            {Object.entries(TAROT_LAYOUTS).map(([key, option]) => <option value={key} key={key}>{option.label} · {option.positions.join('/')}</option>)}
          </select> : <span className="deck-hint">{DECK_INFO[prefs.deck].hint} · {isChoice ? '二选一 · 五张' : prefs.count === 3 ? '三张' : '单张'}</span>}
          {isTarot && (
            <button
              className={`reversed-toggle ${prefs.allowReversed ? 'on' : ''}`}
              aria-pressed={prefs.allowReversed}
              onClick={() => onPrefsChange({ allowReversed: !prefs.allowReversed })}
            >逆位 {prefs.allowReversed ? '开' : '关'}</button>
          )}
        </div>

        {isChoice && <div className="choice-inputs"><label><span>选项 A</span><input value={choiceA} maxLength={120} placeholder="例如：留在现公司" onChange={e => { setChoiceA(e.target.value); setChoiceError('') }}/></label><label><span>选项 B</span><input value={choiceB} maxLength={120} placeholder="例如：接受新机会" onChange={e => { setChoiceB(e.target.value); setChoiceError('') }}/></label>{choiceError && <p role="alert">{choiceError}</p>}</div>}
        <div className="composer-box">
          <textarea
            ref={inputRef}
            rows="1"
            maxLength="500"
            value={input}
            placeholder={canFollowUp ? '围绕刚才的牌面继续提问…' : '写下你的问题，发送后自动抽牌…'}
            aria-label="输入问题"
            aria-describedby="composer-help"
            onChange={(event) => { setInput(event.target.value); autoGrow(event.target) }}
            onKeyDown={handleKeyDown}
          />
          <button className="send-button" onClick={() => submit('ask')} disabled={(!input.trim() && !(isChoice && choiceA.trim() && choiceB.trim())) || thinking} aria-label={sendLabel} title={sendLabel}><ArrowUp size={18} strokeWidth={2.4} /></button>
          <button className="draw-button" onClick={() => submit('draw')} disabled={thinking} aria-label="打开牌桌自己抽牌"><Sparkles size={16} />{isIChing ? "取卦" : "抽牌"}</button>
        </div>
        <p className="composer-hint" id="composer-help">{isChoice ? '填写 A、B 后可自动抽五张或亲手抽牌；留空选项可追问当前牌面。' : canFollowUp ? '发送键继续解读当前牌面；需要换问题时可重新抽牌。' : '发送键自动抽牌并解读；也可以点击抽牌，亲手选牌。'}</p>
      </div>
    </main>

    {/* 牌桌放在 chat-page 之外：chat-page 的入场动画会生成层叠上下文，会被底部导航盖住 */}
    {tableQuestion !== null && (
      <CardTable
        key={`${prefs.deck}-${prefs.count}-${prefs.allowReversed}-${prefs.layout}`}
        deckKey={prefs.deck}
        count={prefs.count}
        allowReversed={prefs.allowReversed}
        layout={isChoice ? 'choice' : prefs.layout}
        choices={tableChoices}
        question={tableQuestion}
        onInterpret={(spread) => { setTableQuestion(null); setInput(''); setChoiceA(''); setChoiceB(''); if (inputRef.current) inputRef.current.style.height = 'auto'; onDraw(tableQuestion, spread) }}
        onKeep={(spread) => { setTableQuestion(null); setInput(''); setChoiceA(''); setChoiceB(''); if (inputRef.current) inputRef.current.style.height = 'auto'; onKeepSpread(tableQuestion, spread) }}
        onClose={() => setTableQuestion(null)}
      />
    )}
    </>
  )
}
