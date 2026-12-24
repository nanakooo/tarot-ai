import { useEffect, useRef, useState } from 'react'
import { Download, Share2, X } from 'lucide-react'
import { useModalDialog } from '../useModalDialog'
import { canShareImage, renderSpreadImage, shareImage, spreadImageName } from '../saveCard'

/** 保存到相册：生成图片后给长按保存、下载、系统分享（可存相册）三条路。 */
export default function SaveSheet({ spread, onClose }) {
  const [state, setState] = useState({ status: 'loading', dataUrl: '', blob: null, error: '' })
  const [shareError, setShareError] = useState('')
  const dialogRef = useRef(null)
  useModalDialog(dialogRef)

  useEffect(() => {
    let alive = true
    renderSpreadImage(spread)
      .then(({ blob, dataUrl }) => {
        if (alive) setState({ status: 'ready', dataUrl, blob, error: '' })
      })
      .catch((err) => {
        if (alive) setState({ status: 'error', dataUrl: '', blob: null, error: err?.message || '生成图片失败' })
      })
    return () => { alive = false }
  }, [spread])

  const filename = spreadImageName(spread)
  const shareable = state.status === 'ready' && canShareImage(state.blob)

  const share = async () => {
    setShareError('')
    try {
      await shareImage(state.blob, filename)
    } catch (err) {
      // 用户主动取消不算失败
      if (err?.name !== 'AbortError') setShareError('系统菜单没打开，请长按图片保存')
    }
  }

  return (
    <dialog ref={dialogRef} className="save-overlay" aria-label="保存到相册" onCancel={event => { event.preventDefault(); onClose() }} onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="save-sheet" onClick={(event) => event.stopPropagation()}>
        <header className="save-head">
          <h3>保存到相册</h3>
          <button type="button" className="table-close" onClick={onClose} aria-label="关闭"><X size={17} /></button>
        </header>

        {state.status === 'loading' && (
          <p className="save-status"><span className="spinner" />正在生成图片…</p>
        )}

        {state.status === 'error' && (
          <p className="save-status error">{state.error}</p>
        )}

        {state.status === 'ready' && (
          <>
            <img className="save-preview" src={state.dataUrl} alt="抽牌结果图" />
            <p className="save-tip">长按上方图片，选「存储到相册 / 保存图片」</p>
            <div className="save-actions">
              <a className="primary-button" href={state.dataUrl} download={filename}><Download size={16} />下载图片</a>
              {shareable && (
                <button type="button" className="secondary-button" onClick={share}><Share2 size={16} />用系统菜单保存</button>
              )}
            </div>
            <p className="save-note">下载的图片在浏览器「下载」记录里；想直接进相册请用长按。</p>
            {shareError && <p className="save-status error">{shareError}</p>}
          </>
        )}
      </div>
    </dialog>
  )
}
