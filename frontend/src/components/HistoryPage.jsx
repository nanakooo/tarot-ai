import { BookOpen, ChevronRight, Trash2 } from 'lucide-react'
import Brand from './Brand'

export default function HistoryPage({ records, onRestore, onDelete, onGoChat }) {
  return <main className="page history-page">
    <div className="topbar"><Brand compact /><span className="topbar-caption">本机记录</span></div>
    <section className="page-title"><h1>占卜记录</h1><p>最多保留 30 段历史对话，仅存在此浏览器；共用设备请注意隐私。</p></section>
    {!records.length && <div className="history-empty"><BookOpen size={28} aria-hidden="true" /><h2>还没有占卜记录</h2><p>开始新对话时，当前占卜会自动归档。</p><button type="button" className="primary-button" onClick={onGoChat}>去抽牌<ChevronRight size={16} aria-hidden="true" /></button></div>}
    <div className="history-list">
      {records.map(record => <article className="history-card" key={record.id}>
        <button className="history-open" onClick={() => onRestore(record)}>
          <div><small>{record.deck} · {new Date(record.at).toLocaleString('zh-CN')}</small><strong>{record.title}</strong><span>{record.cards.join(' · ') || '对话记录'}</span></div><ChevronRight size={18} />
        </button>
        <button className="chat-icon-button" aria-label={`删除 ${record.title}`} onClick={() => onDelete(record.id)}><Trash2 size={16} /></button>
      </article>)}
    </div>
  </main>
}
