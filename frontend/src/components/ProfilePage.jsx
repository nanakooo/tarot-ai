import { useEffect, useState } from 'react'
import { Check, Cloud, LogIn, LogOut, Save, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import { api } from '../api'
import { signInWithWorkBuddy } from '../cloud'
import { DECK_CHOICES, STYLE_CHOICES } from '../prefs'
import { DECK_INFO, SPREAD_OPTIONS } from '../decks'
import Brand from './Brand'

// 暂时隐藏云端登录入口，保留原有账号功能便于将来恢复。
const SHOW_CLOUD_ACCOUNT = false

function ChoiceGrid({ options, value, onChange, columns = 2 }) {
  return (
    <div className={`goal-grid ${columns === 2 ? '' : 'three-up'}`}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          className={`goal-option ${value === option.value ? 'selected' : ''}`}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          <span className="goal-check">{value === option.value && <Check size={12} />}</span>
          <strong>{option.label}</strong>
          <small>{option.desc}</small>
        </button>
      ))}
    </div>
  )
}

export default function ProfilePage({ profile, prefs, onPrefsChange, onSaved, notify, user, onSignOut, signedIn }) {
  const [nickname, setNickname] = useState(profile?.nickname || '朋友')
  const [saving, setSaving] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => setNickname(profile?.nickname || '朋友'), [profile])
  if (!profile) return null

  const submit = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      // 只改称呼，其余字段原样写回，云端档案表结构保持不变
      const saved = await api.updateProfile({ ...profile, nickname: nickname.trim() || '朋友' })
      onSaved(saved)
      notify('称呼已保存，之后的解读会这样叫你')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleSignOut = async () => {
    setSigningOut(true)
    setError('')
    try { await onSignOut() } catch (err) { setError(err.message); setSigningOut(false) }
  }

  const handleSignIn = async () => {
    setSigningIn(true)
    setError('')
    try { await signInWithWorkBuddy() } catch (err) { setError(err.message); setSigningIn(false) }
  }

  return (
    <main className="page profile-page">
      <div className="topbar"><Brand compact /><span className="topbar-caption">偏好设置</span></div>
      <section className="page-title">
        <h1>偏好设置</h1>
        <p>牌种、牌数和解读风格只存在这台设备，抽牌时会自动带上。</p>
      </section>

      <section className="profile-summary">
        <div className="avatar"><Sparkles size={26} /></div>
        <div className="profile-summary-name"><span>当前牌种</span><strong>{DECK_INFO[prefs.deck].name}</strong></div>
        <div className="summary-pill"><span>默认牌阵</span><strong>{prefs.count === 5 ? '二选一' : prefs.count === 3 ? '三张' : '单张'}</strong></div>
      </section>

      <form onSubmit={submit} className="profile-form">
        <section className="form-section">
          <div className="form-section-title">
            <span><UserRound size={19} /></span>
            <div><h2>怎么称呼你</h2><p>会出现在解牌的语气里</p></div>
          </div>
          <label className="field">
            <span>昵称</span>
            <input required maxLength={30} value={nickname} onChange={(event) => setNickname(event.target.value)} placeholder="你的昵称" />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button full-width save-profile" disabled={saving}>
            {saving ? <span className="spinner light" /> : <Save size={18} />}
            {saving ? '正在保存…' : '保存称呼'}
          </button>
        </section>
      </form>

      <section className="form-section settings-section">
        <div className="form-section-title">
          <span><Sparkles size={19} /></span>
          <div><h2>默认牌种</h2><p>抽牌页也可以随时切换</p></div>
        </div>
        <ChoiceGrid
          options={DECK_CHOICES.map((item) => ({ value: item.value, label: item.label, desc: item.desc }))}
          value={prefs.deck}
          onChange={(deck) => onPrefsChange({ deck })}
        />
        <p className="field-hint">塔罗 78 张，含大阿卡纳与小阿卡纳，可开逆位；雷诺曼 36 张，更贴近日常具体的事。</p>
      </section>

      <section className="form-section settings-section">
        <div className="form-section-title">
          <span><ShieldCheck size={19} /></span>
          <div><h2>牌阵与解读</h2><p>选择即时生效，不用保存</p></div>
        </div>
        <label className="field-label">每次抽几张</label>
        <div className="choice-chips spread-choices">
          {SPREAD_OPTIONS.filter(option => !option.tarotOnly || prefs.deck === 'tarot').map((option) => (
            <button
              type="button"
              key={option.count}
              className={prefs.count === option.count ? 'selected' : ''}
              aria-pressed={prefs.count === option.count}
              onClick={() => onPrefsChange({ count: option.count })}
            >{prefs.count === option.count && <Check size={14} />}{option.label} · {option.desc}</button>
          ))}
        </div>
        <label className="field-label spaced-label">解读风格</label>
        <ChoiceGrid
          options={STYLE_CHOICES.map((item) => ({ value: item.value, label: item.label, desc: item.desc }))}
          value={prefs.style}
          onChange={(style) => onPrefsChange({ style })}
        />
        {prefs.deck === 'tarot' && (
          <button
            type="button"
            className={`toggle-row ${prefs.allowReversed ? 'on' : ''}`}
            aria-pressed={prefs.allowReversed}
            onClick={() => onPrefsChange({ allowReversed: !prefs.allowReversed })}
          >
            <span><strong>塔罗逆位</strong><small>开启后约 35% 的牌会逆位，解读会往「卡住 / 往内收」上说</small></span>
            <i aria-hidden="true" />
          </button>
        )}
      </section>

      <section className="form-section settings-section about-section">
        <div className="form-section-title">
          <span><ShieldCheck size={19} /></span>
          <div><h2>关于抽牌解读</h2><p>请用轻松的方式使用它</p></div>
        </div>
        <p className="about-text">
          牌由你自己从洗匀的牌堆里抽出来，AI 只负责把牌面和你的问题连起来说开。解读偏向自我觉察与闲聊参考，
          不是预言，也不构成医疗、法律、投资或其他重大决定的依据。真正的选择，始终在你自己手里。
        </p>
      </section>

      {SHOW_CLOUD_ACCOUNT && <section className="account-section">
        <div className="section-heading"><h3>账号与云端</h3><span className={`agent-badge ${signedIn ? 'model' : ''}`}><span />{signedIn ? '云端同步中' : '游客模式'}</span></div>
        <div className="account-row">
          <span className="account-avatar"><Cloud size={18} /></span>
          {signedIn ? (
            <div>
              <strong>{user?.name || nickname || '已登录'}</strong>
              <p>称呼保存在你的云端空间，仅本人可见；抽牌记录仍留在本机</p>
            </div>
          ) : (
            <div>
              <strong>不用登录也能用</strong>
              <p>现在设置和抽牌记录只存在这台设备；登录后会同步称呼到云端</p>
            </div>
          )}
        </div>
        {signedIn ? (
          <button type="button" className="ghost-button" disabled={signingOut} onClick={handleSignOut}>
            {signingOut ? <span className="spinner" /> : <LogOut size={17} />}
            {signingOut ? '正在退出…' : '退出登录'}
          </button>
        ) : (
          <button type="button" className="ghost-button" disabled={signingIn} onClick={handleSignIn}>
            {signingIn ? <span className="spinner" /> : <LogIn size={17} />}
            {signingIn ? '正在前往登录…' : '登录并同步到云端（可选）'}
          </button>
        )}
      </section>}
    </main>
  )
}
