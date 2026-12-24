import { useMemo, useRef, useState } from 'react'
import { BookOpen, ArrowRight, Search, X } from 'lucide-react'
import { ICHING_CARDS } from '../ichingCards'
import { useModalDialog } from '../useModalDialog'


// 数据以初爻到上爻保存，展示时从上爻往下绘制。
export function Hexagram({ lines, label }) {
  if (!/^[01]{6}$/.test(lines || '')) return null
  return <span className="yi-hexagram" role="img" aria-label={label || '六爻卦画'}>
    {[...lines].reverse().map((line,i)=><span key={i} className={line==='1'?'yang':'yin'}><i/>{line==='0'&&<i/>}</span>)}
  </span>
}

export function HexagramDetails({ card }) {
  const source=ICHING_CARDS.find(x=>x.id===card?.id)
  if (!source) return null
  return <div className="yi-card-details">
    <div className="yi-trigram"><Hexagram lines={source.lines} label={source.name+'卦画'}/><span>上卦 {source.upper}<br/>下卦 {source.lower}</span></div>
    <p className="yi-xiang"><span>大象传</span>{source.xiang}</p>
  </div>
}

// 按文王卦序摘录卦辞。印文只取原文中的判断，保留条件和转折。
const verses = [
  '元亨利贞', '元亨，利牝马之贞', '元亨利贞，勿用有攸往', '亨，利贞',
  '有孚，光亨，贞吉', '有孚，窒惕，中吉终凶', '贞，丈人吉，无咎', '吉，原筮元永贞',
  '亨，密云不雨', '履虎尾，不咥人，亨', '小往大来，吉亨', '不利君子贞，大往小来',
  '同人于野，亨', '元亨', '亨，君子有终', '利建侯行师',
  '元亨利贞，无咎', '元亨，利涉大川', '元亨利贞', '盥而不荐，有孚颙若',
  '亨，利用狱', '亨，小利有攸往', '不利有攸往', '亨，出入无疾',
  '元亨利贞，其匪正有眚', '利贞，不家食吉', '贞吉，观颐', '栋桡，利有攸往',
  '有孚，维心亨', '利贞，亨，畜牝牛吉', '亨，利贞，取女吉', '亨，无咎，利贞',
  '亨，小利贞', '利贞', '康侯用锡马蕃庶', '利艰贞',
  '利女贞', '小事吉', '利西南，不利东北', '利西南，无所往，其来复吉',
  '有孚，元吉，无咎', '利有攸往，利涉大川', '扬于王庭，孚号有厉', '女壮，勿用取女',
  '亨，王假有庙', '元亨，用见大人', '亨，贞，大人吉', '改邑不改井',
  '己日乃孚，元亨利贞', '元吉，亨', '亨，震来虩虩', '艮其背，不获其身',
  '女归吉，利贞', '征凶，无攸利', '亨，王假之', '小亨，旅贞吉',
  '小亨，利有攸往', '亨，利贞', '亨，王假有庙', '亨，苦节不可贞',
  '豚鱼吉，利涉大川', '亨，利贞，可小事', '亨小，利贞，初吉终乱', '亨，小狐汔济'
]

export function IChingFace({ card }) {
  const source = ICHING_CARDS.find(item => item.id === card.id)
  if (!source) return null
  const verse = verses[Number(source.num) - 1]
  const seal = verse.match(/[^，]*[吉凶][^，]*/)?.[0] || verse.match(/无咎|元亨|利贞|小亨|亨|有孚|利西南|不利|勿用|有厉/)?.[0] || '卦辞'
  return <span className="yi-face">
    <img loading="lazy" src={import.meta.env.BASE_URL + source.image} alt="" />
    <span className="yi-inscription"><strong>{source.name}</strong><span>{verse}</span></span>
    <span className="yi-face-foot"><Hexagram lines={source.lines} label={source.name+'卦画'}/><span className="yi-stamp">{seal}</span></span>
  </span>
}

function Gallery({ onClose }) {
  const dialog=useRef(null)
  useModalDialog(dialog)
  const [query,setQuery]=useState('')
  const [selected,setSelected]=useState(null)
  const visible=useMemo(()=>ICHING_CARDS.filter(c=>[c.name,c.num,c.upper,c.lower,c.keywords].some(v=>v.includes(query.trim()))),[query])
  return <dialog ref={dialog} className="yi-gallery-dialog" onCancel={e=>{e.preventDefault();onClose()}} aria-label="六十四卦图鉴">
    <header><div><span className="yi-seal">易</span><h2>六十四卦图鉴</h2></div><button onClick={onClose} aria-label="关闭图鉴"><X size={21}/></button></header>
    {selected ? <section className="yi-gallery-detail">
      <button className="yi-back" onClick={()=>setSelected(null)}>← 返回图鉴</button>
      <IChingFace card={selected}/>
      <div><p className="yi-kicker">第 {selected.num} 卦 · {selected.en}</p><h3>{selected.name}</h3><HexagramDetails card={selected}/><h4>卦辞、彖传义旨</h4><p>{selected.classical}</p><h4>当代参考</h4><p>{selected.upright}</p><h4>画面意象</h4><p>{selected.scene}</p><p className="yi-kicker">经典对照：<a href="https://ctext.org/book-of-changes/zh" target="_blank" rel="noreferrer">《周易》原文</a></p></div>
    </section> : <>
      <label className="yi-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索卦名、卦序或上下卦" aria-label="搜索卦卡"/></label>
      <div className="yi-gallery-grid">{visible.map(card=><button key={card.id} onClick={()=>setSelected(card)}><IChingFace card={card}/></button>)}</div>
      {!visible.length&&<p className="yi-empty">没有找到匹配的卦，请试试卦名或编号。</p>}
    </>}
  </dialog>
}

export function IChingGalleryButton() {
  const [gallery,setGallery]=useState(false)
  return <><button className="chat-icon-button" type="button" onClick={()=>setGallery(true)} aria-label="六十四卦图鉴" title="六十四卦图鉴"><BookOpen size={18}/></button>{gallery&&<Gallery onClose={()=>setGallery(false)}/>}</>
}

export default function IChingPanel({ onDraw }) {
  const [gallery,setGallery]=useState(false)
  return <section className="yi-hero" aria-label="易经牌卡">
    <div className="yi-hero-copy"><div className="yi-hero-mark"><span className="yi-seal">易</span><span>周易 · 六十四卦</span></div>
      <h2>观象明理<span>问心而行</span></h2>
      <p>选取一卦，观此刻之象；或以三卦梳理处境、关键与行动。</p>
      <div className="yi-hero-actions"><button className="yi-start" onClick={onDraw}>静心取卦 <ArrowRight size={17}/></button><button className="yi-library" onClick={()=>setGallery(true)}><BookOpen size={17}/> 六十四卦图鉴</button></div>
      <p className="yi-hero-source">取卦为传统文化的象征性反思，不等同六爻起卦。</p>
    </div>
    {gallery&&<Gallery onClose={()=>setGallery(false)}/>}
  </section>
}
