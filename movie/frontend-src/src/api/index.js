import axios from 'axios'

export const http = axios.create({
  baseURL: '',
  timeout: 15000
})

/* ---------------- 后端响应解包 ----------------
 * 站点信息接口返回 enc_<base64>_<salt> 形式：
 * 原字符串逐字符 + (i % 5) 后 base64，这里反过来还原。
 */
export function decodePayload(payload) {
  if (typeof payload !== 'string') return payload
  if (!payload.startsWith('enc_')) return payload
  const seg = payload.split('_')
  if (seg.length < 3) return payload
  try {
    const bin = atob(seg.slice(1, -1).join('_'))
    let raw = ''
    for (let i = 0; i < bin.length; i++) {
      raw += String.fromCharCode(bin.charCodeAt(i) - (i % 5))
    }
    return JSON.parse(decodeURIComponent(raw))
  } catch (e) {
    return payload
  }
}

/* ---------------- 采集源地址编解码 ----------------
 * 地址会出现在 URL 里，编码一下避免被随手看清或篡改。
 */
export function encodeApiUrl(url) {
  try {
    return 'enc_' + btoa(encodeURIComponent(url)) + '_' + Date.now().toString(36)
  } catch (e) {
    return url
  }
}

export function decodeApiUrl(code) {
  if (!code) return ''
  if (!String(code).startsWith('enc_')) return code
  const seg = String(code).split('_')
  if (seg.length < 3) return code
  try {
    return decodeURIComponent(atob(seg.slice(1, -1).join('_')))
  } catch (e) {
    return ''
  }
}

function authHeader() {
  const token = localStorage.getItem('userToken')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/* ---------------- 站点信息 ---------------- */
export async function fetchSiteInfo() {
  const res = await http.get('/api/web', { timeout: 12000 })
  const data = decodePayload(res.data)
  if (!data || !data.data) throw new Error('站点信息为空')
  return data
}

/* ---------------- 采集数据 ---------------- */
// 后端最多等采集源 25 秒并自动重试，前端要比它更有耐心
const SOURCE_TIMEOUT = 32000

export async function fetchList({ apiUrl, type, page = 1, keyword = '' }) {
  if (keyword) {
    const res = await http.post('/api/search', { api: apiUrl, keyword, page }, { timeout: SOURCE_TIMEOUT })
    return res.data || { success: false, data: [] }
  }
  const res = await http.post('/api/hot', { type, page, api_url: apiUrl }, { timeout: SOURCE_TIMEOUT })
  return res.data || { success: false, data: [] }
}

/* 带上登录态：播放地址只发给用过邀请码的账号 */
export async function fetchDetail({ apiUrl, ids }) {
  const res = await http.post('/api/detail', { api: apiUrl, ids }, { timeout: SOURCE_TIMEOUT, headers: authHeader() })
  return res.data || { success: false, data: null }
}

/* 播放地址二次解析（部分源需要走解析接口才拿到真实地址） */
export async function resolvePlayUrl({ jsonUrl, movieUrl, fresh }) {
  const res = await http.post('/api/json', { jsonUrl, movieUrl, fresh }, { timeout: 45000, headers: authHeader() })
  return res.data || { success: false }
}

export async function fetchDanmaku(url) {
  try {
    const res = await http.post('/api/danmaku', { url }, { timeout: 12000 })
    return res.data || {}
  } catch (e) {
    return {}
  }
}

/* ---------------- 账号 ---------------- */
export const authApi = {
  login: (payload) => http.post('/auth/login', payload),
  register: (payload) => http.post('/auth/register', payload),
  profile: () => http.get('/auth/profile', { headers: authHeader() }),
  userStatus: () => http.get('/auth/user-status', { headers: authHeader() }),
  checkSession: () => http.get('/auth/check-session', { headers: authHeader() }),
  checkInvite: (code) => http.post('/auth/invite-check', { code }),
  redeem: (code) => http.post('/auth/redeem', { card_key: code }, { headers: authHeader() }),
  getHistory: () => http.get('/auth/history', { headers: authHeader() }),
  putHistory: (history) => http.put('/auth/history', { history }, { headers: authHeader() }),
  syncHistory: (history) => http.post('/auth/history/sync', { history }, { headers: authHeader() }),
  feedback: (payload) => http.post('/api/feedback', payload)
}
