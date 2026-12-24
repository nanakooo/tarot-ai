// 牌语 · 打字机节奏
// 流式接口一次可能吐十几个字，直接塞进界面会一段一段地跳；这里把收到的文本先堆起来，
// 再按稳定速率揭示，读起来才像有人在那边慢慢说。
//
// 三条原则：
//   1. 永远追得上。步长按积压量放大，网络快的时候不会越拖越远。
//   2. 收尾不磨叽。流结束后剩下的尾巴一次性补完，不让最后几个字晃半天。
//   3. 句末停一下。遇到。！？…换行时短暂停顿，节奏接近真人说话。

const TICK = 28          // 每 28ms 走一步（约 36 步/秒）
const MIN_STEP = 1       // 每步最少揭示 1 字
const MAX_STEP = 20      // 每步最多 20 字（积压多时快速追平）
const CATCH_UP = 5       // 步长 = 积压量 / 5，即积压越多吐得越快
const TAIL = 8           // 流结束后剩余不足 8 字时一次补完
const PUNCT_PAUSE = 110  // 句末标点后的停顿
const PUNCT = '。！？…\n'

/**
 * @param {(text: string, done: boolean) => void} onUpdate 每次揭示后回调当前全文
 * @param {{ instant?: boolean }} options instant=true 时不做渐进（系统开了「减弱动态效果」）
 */
export function createTypewriter(onUpdate, { instant = false } = {}) {
  let target = ''
  let shown = 0
  let finished = false
  let timer = null
  let pauseUntil = 0

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  const emit = () => onUpdate(target.slice(0, shown), finished && shown >= target.length)

  const step = () => {
    if (shown >= target.length) {
      if (finished) {
        stop()
        emit()
      }
      return
    }
    if (pauseUntil && Date.now() < pauseUntil) return

    const backlog = target.length - shown
    let size = Math.min(MAX_STEP, Math.max(MIN_STEP, Math.ceil(backlog / CATCH_UP)))
    if (finished && backlog <= TAIL) size = backlog
    shown = Math.min(target.length, shown + size)

    if (PUNCT.includes(target[shown - 1])) pauseUntil = Date.now() + PUNCT_PAUSE
    emit()
    if (finished && shown >= target.length) stop()
  }

  const start = () => {
    if (instant) {
      shown = target.length
      emit()
      return
    }
    if (timer === null) timer = setInterval(step, TICK)
  }

  return {
    /** 追加一段待显示的文本 */
    push(text) {
      if (!text) return
      target += text
      start()
    },
    /** 流结束：把剩下的打完 */
    finish() {
      finished = true
      start()
      step()
    },
    /** 护栏判定不合格、要重写：清空重来 */
    reset() {
      stop()
      target = ''
      shown = 0
      finished = false
      pauseUntil = 0
      onUpdate('', false)
    },
    stop,
    get drained() {
      return finished && shown >= target.length
    },
  }
}

/** 等打字机把缓冲打完。最多等 maxMs，超时就先提交——宁可少一段动画，不卡住界面。 */
export function waitDrained(typer, maxMs = 4000) {
  if (!typer) return Promise.resolve()
  const deadline = Date.now() + maxMs
  return new Promise((resolve) => {
    const check = () => {
      if (typer.drained || Date.now() > deadline) resolve()
      else setTimeout(check, 40)
    }
    check()
  })
}

/** 系统是否开了「减弱动态效果」 */
export function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
