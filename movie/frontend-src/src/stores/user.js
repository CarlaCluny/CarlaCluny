import { reactive, computed } from 'vue'
import { authApi } from '../api'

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
  return data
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
    redeem,
    logout,
    openAuth,
    closeAuth
  }
}
