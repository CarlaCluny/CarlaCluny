import { reactive, computed } from 'vue'
import { authApi } from '../api'
import { syncHistory } from '../utils/historySync'

const state = reactive({
  token: localStorage.getItem('userToken') || '',
  user: null,
  authOpen: false,
  authMode: 'login',
  loading: false
})

function setToken(token) {
  state.token = token || ''
  if (token) localStorage.setItem('userToken', token)
  else localStorage.removeItem('userToken')
}

async function login(username, password) {
  const res = await authApi.login({
    username,
    password,
    device_type: window.innerWidth > 768 ? 'pc' : 'mobile'
  })
  const data = res.data || {}
  if (!data.success) throw new Error(data.message || '登录失败')
  setToken(data.token)
  state.user = data.user || null
  state.authOpen = false
  // 登录接口不带会员状态，补拉一次资料；记录同步失败不影响登录
  await fetchProfile()
  syncCloudHistory()
  return data
}

/** 已登录时把观看记录同步到云端，返回是否成功 */
async function syncCloudHistory() {
  if (!state.token) return false
  if (!state.user) await fetchProfile()
  if (!state.user?.id) return false
  try {
    await syncHistory(state.user.id)
    return true
  } catch (e) {
    return false
  }
}

async function register({ username, nickname, password }) {
  const res = await authApi.register({ username, nickname: nickname || username, password })
  const data = res.data || {}
  if (!data.success) throw new Error(data.message || '注册失败')
  return data
}

async function fetchProfile() {
  if (!state.token) return null
  try {
    const res = await authApi.profile()
    const data = res.data || {}
    if (data.success && data.data) state.user = data.data
    else if (data.user) state.user = data.user
    return state.user
  } catch (e) {
    if (e?.response?.status === 401) setToken('')
    return null
  }
}

async function redeem(cardKey) {
  const res = await authApi.redeem(cardKey)
  const data = res.data || {}
  if (!data.success) throw new Error(data.message || '兑换失败')
  await fetchProfile()
  return data
}

function logout() {
  setToken('')
  state.user = null
}

function openAuth(mode = 'login') {
  state.authMode = mode
  state.authOpen = true
}

function closeAuth() {
  state.authOpen = false
}

export function useUser() {
  return {
    userState: state,
    isLoggedIn: computed(() => !!state.token),
    isVip: computed(() => Number(state.user?.is_vip) === 1),
    vipExpire: computed(() => state.user?.vip_expire_time || ''),
    login,
    register,
    fetchProfile,
    syncCloudHistory,
    redeem,
    logout,
    openAuth,
    closeAuth
  }
}
