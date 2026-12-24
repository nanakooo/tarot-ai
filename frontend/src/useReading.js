import { useCallback, useEffect, useRef, useState } from 'react'
import { completeReading, streamChatMessage } from './chat'
import { createTypewriter, prefersReducedMotion, waitDrained } from './typewriter'

// 每次请求分配一个序号。切换对话后，旧请求即便晚到也不能再写入界面。
export function useReading(profile, prefs, setMessages, makeMessage) {
  const [thinking, setThinking] = useState(false)
  // 流式输出中的临时气泡：不进 messages（否则每帧都会触发存档和裁剪），落定时才提交
  const [draft, setDraft] = useState(null)
  const [chatError, setChatError] = useState('')
  const [readingStatus, setReadingStatus] = useState('')
  const generationRef = useRef(0)
  const controllerRef = useRef(null)
  // 正在跑的打字机：新对话 / 卸载时要能立刻掐掉，别让它在后台继续空转
  const typerRef = useRef(null)
  // 失败时用于「重试解读」的消息快照：不重新抽牌，牌面保持不变
  const retryBaseRef = useRef(null)

  const cancelReading = useCallback(() => {
    generationRef.current += 1
    controllerRef.current?.abort()
    controllerRef.current = null
    typerRef.current?.stop()
    typerRef.current = null
    retryBaseRef.current = null
  }, [])

  useEffect(() => cancelReading, [cancelReading])

  function resetReading() {
    cancelReading()
    setThinking(false)
    setDraft(null)
    setChatError('')
    setReadingStatus('')
  }

  // 停止与清空是不同的动作：保留本次牌面和问题，用户可以原样重试。
  function stopReading() {
    const base = retryBaseRef.current
    cancelReading()
    retryBaseRef.current = base
    setThinking(false)
    setDraft(null)
    setReadingStatus('')
    setChatError('已停止解读，牌面和问题已保留。')
  }

  /** 用给定的界面消息请求一次解读；失败时保留牌面，可原样重试。 */
  const requestReading = useCallback(async (history) => {
    if (controllerRef.current) return
    const generation = generationRef.current + 1
    generationRef.current = generation
    retryBaseRef.current = history
    setMessages(history)
    setChatError('')
    setDraft(null)
    setThinking(true)
    setReadingStatus('正在连接解读服务…')

    const controller = new AbortController()
    controllerRef.current = controller
    // 单次默认 180 秒，最多两次，加上查库和传输余量。
    const timer = setTimeout(() => controller.abort(), 390000)
    const active = () => generationRef.current === generation

    // 打字机只负责节奏：网络到达的碎片先攒着，再按稳定速度揭示
    const typer = createTypewriter((text, done) => {
      if (!active()) return
      setDraft(text ? { content: text, done } : null)
    }, { instant: prefersReducedMotion() })
    typerRef.current = typer

    try {
      const result = await streamChatMessage({
        profile,
        prefs,
        messages: history,
        signal: controller.signal,
        onDelta: (text) => { if (active()) typer.push(text) },
        onStatus: (text) => { if (active()) setReadingStatus(text) },
        // 护栏判定不合格、正在重写：把已经显示的那段清掉，别让用户读到作废的内容
        onReset: () => { if (active()) typer.reset() },
      })
      if (!active()) return

      // 流已经结束，但打字机可能还压着几百字：让它打完再落成正式消息，
      // 否则会「啪」地跳成全篇，前面的流式就白做了。
      if (!result.report) {
        typer.finish()
        await waitDrained(typer)
      } else {
        typer.stop()
      }
      if (!active()) return

      const reportExtra = result.report ? { kind: 'report', report: result.report, spreadId: history.at(-1)?.id } : {}
      setMessages((previous) => [...(history.at(-1)?.kind === 'spread' ? completeReading(previous) : previous), makeMessage('assistant', result.content, reportExtra)])
      retryBaseRef.current = null
      setDraft(null)
    } catch (err) {
      if (!active()) return
      typer.stop()
      setDraft(null)
      const reason = err?.name === 'AbortError' ? '响应超时，请稍后再试' : (err?.message || '网络不稳定')
      setChatError(`没连上解读模型：${reason}`)
    } finally {
      clearTimeout(timer)
      typer.stop()
      if (active()) {
        controllerRef.current = null
        setThinking(false)
        setReadingStatus('')
      }
    }
  }, [prefs, profile, setMessages, makeMessage])

  const retryLast = useCallback(() => {
    const base = retryBaseRef.current
    if (!base || thinking) return
    requestReading(base)
  }, [requestReading, thinking])

  return { thinking, draft, chatError, readingStatus, requestReading, retryLast, resetReading, stopReading }
}
