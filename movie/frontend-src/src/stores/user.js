import { reactive, computed } from 'vue'
import { authApi } from '../api'
import { syncHistory } from '../utils/historySync'
import { toast } from '../utils/toast'

const state = reactive({
  token: localStorage.getItem('userToken') || '',
  user: null,
  authOpen: false,
  authMode: 'login',
  inviteCode: '',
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
  if (!data.success) throw Object.assign(new Error(data.message || '登录失败'), { code: data.code })
  setToken(data.token)
  state.user = data.user || null
  state.authOpen = false
  // 登录接口不带观看权限，补拉一次资料；记录同步失败不影响登录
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

async function register({ username, nickname, password, inviteCode }) {
  const res = await authApi.register({
    username,
    nickname: nickname || username,
    password,
    invite_code: inviteCode
  })
  const data = res.data || {}
  if (!data.success) throw new Error(data.message || '注册失败')
  return data
}

let profileJob = null // { token, job }，几处同时要资料时只请求一次
function fetchProfile() {
  if (!state.token) return Promise.resolve(null)
  if (profileJob?.token === state.token) return profileJob.job
  const mine = { token: state.token }
  mine.job = requestProfile().finally(() => {
    if (profileJob === mine) profileJob = null
  })
  profileJob = mine
  return mine.job
}

async function requestProfile() {
  try {
    const res = await authApi.profile()
    const data = res.data || {}
    if (data.success && data.data) state.user = data.data
    else if (data.user) state.user = data.user
    return state.user
  } catch (e) {
    const { status, data } = e?.response || {}
    // 登录已失效，或者账号被封禁
    if ((status === 401 || status === 403) && data?.success === false) {
      logout()
      if (data.code === 'BANNED') toast(data.message, 'error', 8000)
    }
    return null
  }
}

/** 已有账号补填邀请码 */
async function redeem(code) {
  const res = await authApi.redeem(code)
  const data = res.data || {}
  if (!data.success) throw new Error(data.message || '邀请码没有生效')
  profileJob = null // 填码之前发出的那次不能用
  await fetchProfile()
  return data
}

function logout() {
  setToken('')
  state.user = null
}

/** inviteCode：从邀请链接进来时带上，注册窗口自动填好 */
function openAuth(mode = 'login', inviteCode = '') {
  state.authMode = mode
  state.inviteCode = inviteCode
  state.authOpen = true
}

function closeAuth() {
  state.authOpen = false
}

export function useUser() {
  return {
    userState: state,
    isLoggedIn: computed(() => !!state.token),
    /** 用过邀请码，能看全部影片（字段沿用旧名） */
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
