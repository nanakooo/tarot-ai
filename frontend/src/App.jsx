import { useCallback, useEffect, useRef, useState } from 'react'
import { MessageCircle, RefreshCw, Settings2 } from 'lucide-react'
import { api, migrateGuestData, setCurrentUser, setDataMode } from './api'
import { bootstrapSession, onAuthChange, signOut } from './cloud'
import {
  clearChat, loadChat, saveChat, sendChatMessage, welcomeMessage,
} from './chat'
import { spreadShortText } from './decks'
import { loadPrefs, savePrefs } from './prefs'
import Brand from './components/Brand'
import { PageLoading } from './components/Loading'
import ChatPage from './components/ChatPage'
import ProfilePage from './components/ProfilePage'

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
  const [thinking, setThinking] = useState(false)
  const [chatError, setChatError] = useState('')
  const [toast, setToast] = useState('')

  const chatLoadedRef = useRef(false)
  const generationRef = useRef(0)
  const controllerRef = useRef(null)
  // 失败时用于「重试解读」的消息快照：不重新抽牌，牌面保持不变
  const retryBaseRef = useRef(null)

  const notify = useCallback((message) => {
    setToast(message)
    window.clearTimeout(window.__shikeToast)
    window.__shikeToast = window.setTimeout(() => setToast(''), 3200)
  }, [])

  const initialize = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const profileData = await api.getProfile()
      setProfile(profileData)
      if (!chatLoadedRef.current) {
        chatLoadedRef.current = true
        const saved = loadChat()
        setMessages(saved.length ? saved : [makeMessage('assistant', welcomeMessage(profileData, loadPrefs()))])
      }
    } catch (err) {
      setLoadError(err.message)
    } finally {
      setLoading(false)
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

  useEffect(() => () => controllerRef.current?.abort(), [])

  const handleSignOut = async () => { await signOut() }

  const handlePrefsChange = useCallback((patch) => {
    setPrefs((old) => {
      const next = { ...old, ...patch }
      savePrefs(next)
      return next
    })
  }, [])

  /** 用给定的界面消息请求一次解读；失败时保留牌面，可原样重试。 */
  const requestReading = useCallback(async (history) => {
    if (thinking) return
    const generation = generationRef.current + 1
    generationRef.current = generation
    retryBaseRef.current = history
    setMessages(history)
    setChatError('')
    setThinking(true)

    const controller = new AbortController()
    controllerRef.current = controller
    const timer = setTimeout(() => controller.abort(), 60000)
    try {
      const { content } = await sendChatMessage({ profile, prefs, messages: history, signal: controller.signal })
      if (generationRef.current !== generation) return
      setMessages((previous) => [...previous, makeMessage('assistant', content)])
      retryBaseRef.current = null
    } catch (err) {
      if (generationRef.current !== generation) return
      const reason = err?.name === 'AbortError' ? '响应超时，请稍后再试' : (err?.message || '网络不稳定')
      setChatError(`没连上解读模型：${reason}`)
    } finally {
      clearTimeout(timer)
      if (generationRef.current === generation) {
        controllerRef.current = null
        setThinking(false)
      }
    }
  }, [prefs, profile, thinking])

  /** 把问题与牌面落进对话；解读与否由用户在牌桌上决定。 */
  const appendSpread = useCallback((question, spread) => {
    const value = String(question || '').trim() || DEFAULT_QUESTION
    return [
      ...messages,
      makeMessage('user', value),
      makeMessage('assistant', spreadShortText(spread), { kind: 'spread', spread }),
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
    const index = messages.findIndex((message) => message.id === messageId)
    if (index < 0) return
    const history = messages.slice(0, index + 1).map((message, position) => (
      position === index ? { ...message, pending: false } : message
    ))
    requestReading(history)
  }, [messages, requestReading, thinking])

  /** 继续追问：不重新抽牌，顺着上一轮的牌面聊。 */
  const handleSend = useCallback((text) => {
    if (thinking) return
    const value = String(text || '').trim()
    if (!value) return
    requestReading([...messages, makeMessage('user', value)])
  }, [messages, requestReading, thinking])

  const retryLast = useCallback(() => {
    const base = retryBaseRef.current
    if (!base || thinking) return
    requestReading(base)
  }, [requestReading, thinking])

  const resetChat = useCallback(() => {
    generationRef.current += 1
    controllerRef.current?.abort()
    controllerRef.current = null
    clearChat()
    setThinking(false)
    setChatError('')
    retryBaseRef.current = null
    setMessages([makeMessage('assistant', welcomeMessage(profile, prefs))])
    notify('已开始一段新对话')
  }, [notify, prefs, profile])

  if (stage === 'boot') return <div className="app-shell startup"><Brand /><PageLoading label="正在准备牌桌…" /></div>
  if (loading && !profile) return <div className="app-shell startup"><Brand /><PageLoading /></div>
  if (loadError) return <div className="app-shell startup"><Brand /><div className="startup-error"><h1>暂时打不开牌语</h1><p>{loadError}</p><button className="primary-button" onClick={initialize}><RefreshCw size={18} />重新连接</button></div></div>

  return (
    <div className="app-shell">
      {activeTab === 'chat' && (
        <ChatPage
          profile={profile}
          prefs={prefs}
          messages={messages}
          thinking={thinking}
          chatError={chatError}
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
      <nav className="bottom-nav" aria-label="主导航">
        {[['chat', '抽牌解读', MessageCircle], ['profile', '设置', Settings2]].map(([value, label, Icon]) => (
          <button key={value} className={activeTab === value ? 'active' : ''} onClick={() => setActiveTab(value)}>
            <span><Icon size={21} strokeWidth={activeTab === value ? 2.5 : 2} /></span><small>{label}</small>
          </button>
        ))}
      </nav>
      {toast && <div className="toast" role="status">{toast}</div>}
      {bootError && !session && <div className="toast subtle" role="status">{bootError}</div>}
    </div>
  )
}
