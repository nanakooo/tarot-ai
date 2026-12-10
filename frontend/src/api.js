import { cloud, friendlyError } from './cloud'
import { clearGuestStore, guestApi, hasGuestData, readGuestStore } from './localStore'
import { DEFAULT_PROFILE } from './profileDefaults'

// 抽牌版只用档案表里的称呼等字段，表结构保持原样，避免破坏已有数据。
// shike_meals / shike_recommendations 两张表保留但不再读写。
const PROFILE_TABLE = 'shike_profiles'

let currentUserName = null
// 'guest' = 不登录，档案存本机；'cloud' = 已登录，档案存云端。
let dataMode = 'guest'

export function setDataMode(mode) {
  dataMode = mode === 'cloud' ? 'cloud' : 'guest'
}

export function getDataMode() {
  return dataMode
}

export function setCurrentUser(user) {
  currentUserName = user?.name || null
}

function toProfile(row) {
  return {
    id: row.id,
    nickname: row.nickname || '朋友',
    gender: row.gender || 'female',
    age: Number(row.age ?? 28),
    heightCm: Number(row.height_cm ?? 165),
    weightKg: Number(row.weight_kg ?? 55),
    activityLevel: row.activity_level || 'light',
    goal: row.goal || 'balanced',
    healthConditions: row.health_conditions || '',
    allergies: row.allergies || '',
    favoriteCuisines: row.favorite_cuisines || '',
    dislikedFoods: row.disliked_foods || '',
  }
}

const cloudApi = {
  async getProfile() {
    const { data, error } = await cloud.database.from(PROFILE_TABLE).select('*').maybeSingle()
    if (error) throw new Error(friendlyError(error))
    return data ? toProfile(data) : { ...DEFAULT_PROFILE }
  },

  async updateProfile(profile) {
    const row = {
      nickname: profile.nickname || '朋友',
      gender: profile.gender,
      age: Number(profile.age),
      height_cm: Number(profile.heightCm),
      weight_kg: Number(profile.weightKg),
      activity_level: profile.activityLevel,
      goal: profile.goal,
      health_conditions: profile.healthConditions || '',
      allergies: profile.allergies || '',
      favorite_cuisines: profile.favoriteCuisines || '',
      disliked_foods: profile.dislikedFoods || '',
      owner_name: currentUserName,
      updated_at: new Date().toISOString(),
    }

    const { data: existing, error: readError } = await cloud.database.from(PROFILE_TABLE).select('id').maybeSingle()
    if (readError) throw new Error(friendlyError(readError))

    if (existing) {
      const { data, error } = await cloud.database.from(PROFILE_TABLE).update(row).eq('id', existing.id).select()
      if (error) throw new Error(friendlyError(error))
      if (!Array.isArray(data) || data.length === 0) throw new Error('档案没有保存成功，请刷新后重试')
      return toProfile(data[0])
    }

    const { data, error } = await cloud.database.from(PROFILE_TABLE).insert(row).select()
    if (error) throw new Error(friendlyError(error))
    if (!Array.isArray(data) || data.length === 0) throw new Error('档案没有保存成功，请刷新后重试')
    return toProfile(data[0])
  },
}

// 对页面暴露的 api：游客模式走本机存储，登录后走云数据库，函数签名完全一致。
export const api = {
  getProfile: (...args) => (dataMode === 'cloud' ? cloudApi : guestApi).getProfile(...args),
  updateProfile: (...args) => (dataMode === 'cloud' ? cloudApi : guestApi).updateProfile(...args),
}

/** 首次登录时，把游客期间填的档案搬到云端；聊天记录始终留在本机。 */
export async function migrateGuestData() {
  if (!hasGuestData()) return { migrated: false }
  const store = readGuestStore()
  const { data: existingProfile, error } = await cloud.database
    .from(PROFILE_TABLE)
    .select('id')
    .maybeSingle()
  if (error) throw new Error(friendlyError(error))

  if (!existingProfile && store.profile) {
    await cloudApi.updateProfile(store.profile)
  }
  clearGuestStore()
  return { migrated: Boolean(store.profile) }
}
