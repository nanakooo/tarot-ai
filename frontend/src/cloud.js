import { createWorkBuddyCloud } from '@tencent-ai/workbuddy-cloud-sdk'
import { publicConfig } from './cloudConfig'

// 单例：登录、数据库、存储、模型调用共用同一个客户端。
export const cloud = createWorkBuddyCloud({
  endpoint: publicConfig.endpoint,
  oauthRelayBaseUrl: publicConfig.oauthRelayBaseUrl,
  publishableKey: publicConfig.publishableKey,
})

const CALLBACK_KEYS = ['code', 'state', 'provider']

export function friendlyError(error) {
  const code = error?.code || error?.error?.code || ''
  const message = error?.message || error?.error?.message || ''
  if (code === '42501') return '没有权限访问这条数据'
  if (code === '23505') return '这条记录已经存在'
  if (code === '42P01') return '云端数据表还未就绪，请稍后再试'
  if (code === 'login_required') return '登录状态已失效，请重新登录'
  if (code === 'capability_disabled') return '应用的 AI 能力尚未开启'
  if (code === 'quota_rate_limited') return '调用太频繁了，请稍后再试'
  if (code === 'quota_exceeded') return '本月智能推荐额度已用完'
  if (code === 'model_not_granted') return '当前模型未对应用开放'
  if (code.startsWith?.('gateway_') || code.startsWith?.('model_')) return 'AI 服务暂时繁忙，请稍后再试'
  if (code === 'network' || error?.name === 'TypeError') return '网络不稳定，请检查连接后重试'
  return message || '服务暂时不可用，请稍后重试'
}

export function unwrap(result) {
  if (result?.error) throw new Error(friendlyError(result.error))
  return result?.data
}

function clearCallbackParams() {
  const url = new URL(window.location.href)
  CALLBACK_KEYS.forEach((key) => url.searchParams.delete(key))
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
}

let sessionTask = null

// 启动时先处理登录回调，再读取已有会话。
// 回调必须早于任何鉴权判断，否则 code 会在页面重建时被丢弃。
export function bootstrapSession() {
  if (!sessionTask) {
    sessionTask = (async () => {
      const url = new URL(window.location.href)
      const hasCallback = url.searchParams.has('code') || url.searchParams.has('error')

      if (hasCallback) {
        const provider = url.searchParams.get('provider')
        if (provider !== 'workbuddy' && provider !== 'wechat') {
          return { session: null, error: '登录回调缺少有效的登录方式，请重新登录。' }
        }
        const handler = provider === 'workbuddy'
          ? cloud.auth.handleWorkBuddyCallback
          : cloud.auth.handleWechatWebCallback
        if (typeof handler !== 'function') {
          return { session: null, error: '当前 SDK 版本不支持该登录方式，请刷新后重试。' }
        }
        const { data, error } = await handler.call(cloud.auth)
        if (error) return { session: null, error: friendlyError(error) }
        if (data) {
          clearCallbackParams()
          return { session: data, error: '' }
        }
      }

      const { data, error } = await cloud.auth.getSession()
      return { session: error ? null : data || null, error: '' }
    })().catch((error) => ({ session: null, error: friendlyError(error) }))
  }
  return sessionTask
}

export async function signInWithWorkBuddy() {
  const back = new URL(window.location.href)
  back.pathname = '/'
  CALLBACK_KEYS.forEach((key) => back.searchParams.delete(key))

  const { data, error } = await cloud.auth.signInWithOAuth({
    provider: 'workbuddy',
    redirectTo: back.toString(),
  })
  if (error) throw new Error(friendlyError(error))
  // 必须同标签页跳转：PKCE 校验值存在当前标签页的 sessionStorage 里。
  window.location.assign(data.url)
}

export async function signOut() {
  const { error } = await cloud.auth.signOut()
  if (error) throw new Error(friendlyError(error))
  sessionTask = null
}

export function onAuthChange(callback) {
  if (typeof cloud.auth.onAuthStateChange !== 'function') return () => {}
  return cloud.auth.onAuthStateChange(callback)
}
