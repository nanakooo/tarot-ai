// 游客模式的本机数据层：只保存个人档案。
// 聊天记录单独存在 shike:divination:v1（见 chat.js），不随档案一起清除。
// 仍沿用旧的 STORE_KEY，老版本已经填过的档案可以直接接着用。
import { DEFAULT_PROFILE } from './profileDefaults'

const STORE_KEY = 'shike:guest:v1'

function emptyStore() {
  return { profile: null }
}

export function readGuestStore() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY)
    if (!raw) return emptyStore()
    const parsed = JSON.parse(raw)
    // 旧版数据里的 meals / recommendations 一律忽略，当前只保留档案。
    return { profile: parsed.profile || null }
  } catch {
    return emptyStore()
  }
}

function writeStore(store) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store))
  } catch {
    throw new Error('本机存储空间不足，档案没有保存成功')
  }
}

export function hasGuestData() {
  return Boolean(readGuestStore().profile)
}

export function clearGuestStore() {
  try {
    window.localStorage.removeItem(STORE_KEY)
  } catch {
    // 清理失败不影响主流程
  }
}

export const guestApi = {
  async getProfile() {
    const store = readGuestStore()
    return store.profile ? { ...DEFAULT_PROFILE, ...store.profile } : { ...DEFAULT_PROFILE }
  },

  async updateProfile(profile) {
    const store = readGuestStore()
    const saved = {
      ...DEFAULT_PROFILE,
      ...(store.profile || {}),
      nickname: profile.nickname || '朋友',
      gender: profile.gender,
      age: Number(profile.age),
      heightCm: Number(profile.heightCm),
      weightKg: Number(profile.weightKg),
      activityLevel: profile.activityLevel,
      goal: profile.goal,
      healthConditions: profile.healthConditions || '',
      allergies: profile.allergies || '',
      favoriteCuisines: profile.favoriteCuisines || '',
      dislikedFoods: profile.dislikedFoods || '',
    }
    store.profile = saved
    writeStore(store)
    return saved
  },
}

export { DEFAULT_PROFILE }
