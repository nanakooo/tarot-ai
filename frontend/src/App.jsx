import { useCallback, useEffect, useRef, useState } from 'react'
import { BookOpen, MessageCircle, RefreshCw, Settings2 } from 'lucide-react'
import { api, migrateGuestData, setCurrentUser, setDataMode } from './api'
import { bootstrapSession, onAuthChange, signOut } from './cloud'
import {
  clearChat, loadChat, saveChat, resumeSpread, welcomeMessage, planQuestionSend,
} from './chat'
import { useReading } from './useReading'
import { spreadShortText } from './decks'
import { loadPrefs, savePrefs } from './prefs'
import Brand from './components/Brand'
import { PageLoading } from './components/Loading'
import ChatPage from './components/ChatPage'
import ProfilePage from './components/ProfilePage'
import HistoryPage from './components/HistoryPage'
import { loadHistory, makeRecord, writeHistory } from './history'
import { gsap, useGSAP, prefersReducedMotion } from './motion'

const DEFAULT_QUESTION = '请给我此刻的指引'

let messageSeq = 0
function makeMessage(role, content, extra = {}) {
  messageSeq += 1
  return { id: `m${Date.now()}-${messageSeq}`, role, content, at: Date.now(), ...extra }
}

export default function App() {
  const [stage, setStage] = useState('boot')
  const [session, setSession] = useState(null)
  const [bootError, setBootError] = useState('')
  const [activeTab, setActiveTab] = useState('chat')
  const [profile, setProfile] = useState(null)
  const [prefs, setPrefs] = useState(() => loadPrefs())
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [messages, setMessages] = useState([])
  const [records, setRecords] = useState(loadHistory)
  const { thinking, draft, chatError, readingStatus, requestReading, retryLast, resetReading, stopReading } = useReading(profile, prefs, setMessages, makeMessage)
  const appRef = useRef(null)
  const [toast, setToast] = useState('')

  const chatLoadedRef = useRef(false)
  const toastTimer = useRef(null)
  const profileRequest = useRef(0)

  const notify = useCallback((message) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 3200)
  }, [])

  const initialize = useCallback(async () => {
    const version = ++profileRequest.current
    setLoading(true)
    setLoadError('')
    try {
      const profileData = await api.getProfile()
      if (version !== profileRequest.current) return
      setProfile(profileData)
      if (!chatLoadedRef.current) {
        chatLoadedRef.current = true
        const saved = loadChat()
        setMessages(saved.length ? saved : [makeMessage('assistant', welcomeMessage(profileData, loadPrefs()))])
      }
    } catch (err) {
      if (version === profileRequest.current) setLoadError(err.message)
    } finally {
      if (version === profileRequest.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    let alive = true
    bootstrapSession().then(async ({ session: current, error }) => {
      if (!alive) return
      if (current) {
        setCurrentUser(current.user)
        setSession(current)
        setDataMode('cloud')
        try {
          const result = await migrateGuestData()
          if (result.migrated) notify('已把本机资料同步到云端')
        } catch {
          // 迁移失败不阻塞进入应用
        }
      } else {
        setSession(null)
        setDataMode('guest')
        if (error) setBootError(error)
      }
      if (!alive) return
      setStage('ready')
      initialize()
    })
    return () => { alive = false }
  }, [initialize, notify])

  useEffect(() => onAuthChange(async (event) => {
    if (event !== 'SIGNED_OUT') return
    setSession(null)
    setCurrentUser(null)
    setDataMode('guest')
    await initialize()
    notify('已退出登录，现在使用本机资料')
  }), [initialize, notify])

  useEffect(() => {
    if (messages.length) saveChat(messages)
  }, [messages])

  useEffect(() => () => {
    profileRequest.current += 1
    window.clearTimeout(toastTimer.current)
  }, [])

  const handleSignOut = async () => { await signOut() }

  const handlePrefsChange = useCallback((patch) => {
    setPrefs((old) => {
      const next = { ...old, ...patch }
      if (next.deck !== 'tarot' && next.count === 5) next.count = 1
      savePrefs(next)
      return next
    })
  }, [])

  /** 把问题与牌面落进对话；解读与否由用户在牌桌上决定。 */
  const appendSpread = useCallback((question, spread) => {
    const value = String(question || '').trim() || DEFAULT_QUESTION
    return [
      ...messages,
      makeMessage('user', value),
      makeMessage('assistant', spreadShortText(spread), { kind: 'spread', spread: { ...spread, question: value }, pending: true }),
    ]
  }, [messages])

  /** 用户选择解读：落下牌面后请模型解读。 */
  const handleDraw = useCallback((question, spread) => {
    if (thinking) return
    requestReading(appendSpread(question, spread))
  }, [appendSpread, requestReading, thinking])

  /** 用户选择先不解读：牌面照样留在对话里，之后随时可以解读。 */
  const handleKeepSpread = useCallback((question, spread) => {
    if (thinking) return
    const history = appendSpread(question, spread)
    history[history.length - 1].pending = true
    setMessages([
      ...history,
      makeMessage('assistant', '牌先放在这里。什么时候想聊了，直接发消息给我，或者点上面的「解读这组牌」都行。'),
    ])
  }, [appendSpread, thinking])

  /** 对话里还没解读的牌面：补一次解读，不重新抽牌。 */
  const handleInterpret = useCallback((messageId) => {
    if (thinking) return
    const history = resumeSpread(messages, messageId, makeMessage)
    if (history) requestReading(history)
  }, [messages, requestReading, thinking])

  /** 首次发送自动抽牌并解读；已有牌面时顺着上一轮的牌面追问。 */
  const handleSend = useCallback((text, choices) => {
    if (thinking) return
    const plan = planQuestionSend(messages, prefs, text, choices)
    if (!plan) return
    if (plan.type === 'draw') {
      requestReading(appendSpread(plan.question, plan.spread))
      return
    }
    requestReading([...messages, makeMessage('user', plan.question)])
  }, [messages, prefs, appendSpread, requestReading, thinking])

  function archiveCurrent(excludeId) {
    const record = makeRecord(messages)
    const rest = records.filter(item => item.id !== excludeId)
    const next = (record ? [record, ...rest] : rest).slice(0, 30)
    if (!writeHistory(next)) { notify('本机存储不可用，无法保存当前记录'); return false }
    setRecords(next)
    return true
  }

  function restoreRecord(record) {
    if (thinking || !window.confirm('打开这段占卜记录？当前对话会归档。')) return
    if (!archiveCurrent(record.id)) return
    resetReading()
    setMessages(record.messages)
    setActiveTab('chat')
  }

  function deleteRecord(id) {
    if (!window.confirm('永久删除此本机记录？')) return
    const next = records.filter(item => item.id !== id)
    if (writeHistory(next)) setRecords(next)
    else notify('删除失败，请重试')
  }

  function resetChat() {
    if (messages.length > 1 && !window.confirm('开始新对话？当前占卜会存入本机历史。')) return
    if (messages.length > 1 && !archiveCurrent()) return
    resetReading()
    clearChat()
    setMessages([makeMessage('assistant', welcomeMessage(profile, prefs))])
    notify('已开始一段新对话')
  }

  // Animate the incoming page only. Opacity avoids creating a containing block
  // around fixed-position chat controls and draw dialogs.
  useGSAP(() => {
    const page = appRef.current?.querySelector('.chat-page, .profile-page, .history-page')
    if (!page || prefersReducedMotion()) return
    gsap.fromTo(page, { opacity: 0 }, { opacity: 1, duration: .2, ease: 'power2.out', clearProps: 'opacity' })
  }, { scope: appRef, dependencies: [activeTab, stage, Boolean(profile), Boolean(loadError)], revertOnUpdate: true })

  const themeClass = prefs.deck === 'iching' ? ' yi-shell' : ''
  if (stage === 'boot') return <div className={`app-shell startup${themeClass}`}><Brand /><PageLoading label="正在准备牌桌…" /></div>
  if (loading && !profile) return <div className={`app-shell startup${themeClass}`}><Brand /><PageLoading /></div>
  if (loadError) return <div className={`app-shell startup${themeClass}`}><Brand /><div className="startup-error"><h1>暂时打不开牌语</h1><p>{loadError}</p><button className="primary-button" onClick={initialize}><RefreshCw size={18} />重新连接</button></div></div>

  return (
    <div ref={appRef} className={`app-shell gsap-app${themeClass}`}>
      <nav className="bottom-nav" aria-label="主导航">
        <div className="desktop-nav-brand"><Brand compact /></div>
        {[['chat', '抽牌解读', MessageCircle], ['history', '占卜记录', BookOpen], ['profile', '设置', Settings2]].map(([value, label, Icon]) => (
          <button key={value} className={activeTab === value ? 'active' : ''} aria-current={activeTab === value ? 'page' : undefined} onClick={() => setActiveTab(value)}>
            <span><Icon size={21} strokeWidth={activeTab === value ? 2.5 : 2} /></span><small>{label}</small>
          </button>
        ))}
      </nav>
      {activeTab === 'chat' && (
        <ChatPage
          profile={profile}
          prefs={prefs}
          messages={messages}
          thinking={thinking}
          draft={draft}
          chatError={chatError}
          readingStatus={readingStatus}
          onStop={stopReading}
          onDraw={handleDraw}
          onKeepSpread={handleKeepSpread}
          onInterpret={handleInterpret}
          onSend={handleSend}
          onPrefsChange={handlePrefsChange}
          onReset={resetChat}
          onRetry={retryLast}
          onOpenSettings={() => setActiveTab('profile')}
        />
      )}
      {activeTab === 'profile' && (
        <ProfilePage
          profile={profile}
          prefs={prefs}
          onPrefsChange={handlePrefsChange}
          onSaved={setProfile}
          notify={notify}
          user={session?.user}
          onSignOut={handleSignOut}
          signedIn={Boolean(session)}
        />
      )}
      {activeTab === 'history' && <HistoryPage records={records} onRestore={restoreRecord} onDelete={deleteRecord} onGoChat={() => setActiveTab('chat')} />}

      {toast && <div className="toast" role="status">{toast}</div>}
      {bootError && !session && <div className="toast subtle" role="status">{bootError}</div>}
    </div>
  )
}
