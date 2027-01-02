import { http } from '../utils/http'
import { memo, remember, forget } from '../utils/memo'
import { isDirect } from '../utils/data'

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

/* ---------------- 首页 HTML 里带来的数据 ----------------
 * 后端把站点信息和首页影片直接写在网页里，省掉两轮请求。没带上时照常请求接口。
 */
const boot = (() => {
  try {
    return JSON.parse(document.getElementById('boot')?.textContent || '{}')
  } catch (e) {
    return {}
  }
})()

const listKey = (apiUrl, type, page, keyword) => ['list', apiUrl, type ?? '', page, keyword].join('|')

/** 首页影片属于哪个采集源，要等站点信息解析出来才知道 */
export function seedHomeLists(apiUrl) {
  for (const { api, type, ...page } of boot.lists || []) remember(listKey(api || apiUrl, type, 1, ''), { success: true, ...page })
  boot.lists = null
}

/* ---------------- 站点信息 ---------------- */
export async function fetchSiteInfo() {
  if (boot.web) {
    const ready = decodePayload(boot.web)
    boot.web = null
    if (ready?.data) return ready
  }
  const res = await http.get('/api/web', { timeout: 12000 })
  const data = decodePayload(res.data)
  if (!data || !data.data) throw new Error('站点信息为空')
  return data
}

/* ---------------- 采集数据 ---------------- */
// 后端最多等采集源 25 秒并自动重试，前端要比它更有耐心
const SOURCE_TIMEOUT = 32000

const hasData = (res) => res.success && !!res.data?.length

export function fetchList({ apiUrl, type, page = 1, keyword = '' }) {
  return memo(
    listKey(apiUrl, type, page, keyword),
    async () => {
      const res = keyword
        ? await http.post('/api/search', { api: apiUrl, keyword, page, brief: 1 }, { timeout: SOURCE_TIMEOUT })
        : await http.post('/api/hot', { type, page, api_url: apiUrl, brief: 1 }, { timeout: SOURCE_TIMEOUT })
      return res.data || { success: false, data: [] }
    },
    hasData
  )
}

/* 带上登录态：播放地址只发给用过邀请码的账号。还不能看的不留，登录或填码后要重新取 */
export function fetchDetail({ apiUrl, ids }) {
  const headers = authHeader()
  return memo(
    ['vod', apiUrl, ids, headers.Authorization].join('|'),
    async () => {
      const res = await http.post('/api/detail', { api: apiUrl, ids }, { timeout: SOURCE_TIMEOUT, headers })
      return res.data || { success: false, data: null }
    },
    (res) => res.success && res.data && !res.data.vip_locked
  )
}

/* 播放地址二次解析（部分源需要走解析接口才拿到真实地址） */
const PLAY_URL_KEEP = 2 * 60 * 60 * 1000 // 看到一半就取好下一集，要留到这一集看完

const hasUrl = (res) => !!(res?.success && res.url)

/**
 * 返回 { success, url, type, direct, at, message }，at 是地址取到的时间。
 * ahead：提前取的，给正在播的视频让路；fresh：不用存下的，重新取；
 * relay：自有资源直接连夸克没成功（direct），改走服务器转发。
 */
export async function resolvePlayUrl({ parser, movieUrl, fresh, ahead, relay }) {
  const headers = authHeader()
  const key = ['play', parser, movieUrl, headers.Authorization].join('|')
  if (fresh || relay) forget(key)
  let mine = false
  const ask = () =>
    memo(
      key,
      async () => {
        mine = true
        const { data } = await http.post(
          '/api/json',
          { jsonUrl: encodeApiUrl(parser), movieUrl, fresh, ahead, relay },
          { timeout: 45000, headers, priority: ahead ? 'low' : 'auto' }
        )
        return { ...data, at: Date.now() - (data?.age || 0) * 1000 }
      },
      hasUrl,
      PLAY_URL_KEEP
    )
  const first = await ask().catch((e) => {
    if (mine) throw e
  })
  // 等的是提前取的那一次，它没成功就自己再取一次
  return hasUrl(first) || mine ? first : ask()
}

/** 提前取好播放地址，失败不管，真正播放时会再取 */
export function preparePlayUrl(parsers, movieUrl) {
  if (!parsers.length || !movieUrl || isDirect(movieUrl)) return
  resolvePlayUrl({ parser: parsers[0], movieUrl, ahead: true }).catch(() => {})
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
  /** leaving：正在离开页面，关掉页面后也要发完 */
  saveProgress: (item, leaving) => http.post('/auth/history', item, { headers: authHeader(), keepalive: !!leaving }),
  syncHistory: (history) => http.post('/auth/history/sync', { history }, { headers: authHeader() }),
  wishes: () => http.get('/auth/wishes', { headers: authHeader() }),
  addWish: (wish) => http.post('/auth/wishes', wish, { headers: authHeader() }),
  feedback: (payload) => http.post('/api/feedback', payload)
}
