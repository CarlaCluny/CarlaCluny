import { ref } from 'vue'

/** 自有资源在前后端之间的采集源代号，它没有接口地址 */
export const OWN_SOURCE = 'own'

/** 选集名字长（多季、合集）时按钮要宽一点，否则只看得到开头，分不清是哪一集 */
export const hasLongNames = (episodes) => episodes.some((ep) => ep.name.length > 6)

/* 站点配置里的几段文本都是自定义格式，统一在这里解析 */

/** 轮播：每行 name,info,img,url */
export function cleanText(html) {
  if (!html) return ''
  return String(html)
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function parseCarousel(raw) {
  if (!raw) return []
  return String(raw)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name = '', info = '', img = '', url = ''] = line.split(',').map((s) => s.trim())
      return { name: cleanText(name), info: cleanText(info), img, url }
    })
    .filter((it) => it.img || it.name)
}

/** 热门库：第一行接口地址，第二行 分类名,type_id|分类名,type_id（不填就不分类，显示全部最新） */
export function parseHotDb(raw) {
  const empty = { apiUrl: '', categories: [] }
  if (!raw) return empty
  const lines = String(raw)
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  if (!lines.length) return empty
  const apiUrl = lines[0]
  const categories = (lines[1] || '')
    .split('|')
    .map((seg) => {
      const [name, type] = seg.split(',').map((s) => (s || '').trim())
      return { name, type }
    })
    .filter((c) => c.name && c.type)
  return { apiUrl, categories }
}

/**
 * 采集源：每行 名称,接口地址,排除ID(|分隔),需要邀请码,允许试看,内置播放器,弹幕接口,解析接口(|||分隔)
 * 列的含义以后台「采集源」编辑页为准。限制由后端执行，这里只负责展示。
 */
export function parseSearchApi(raw) {
  if (!raw) return []
  return String(raw)
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((line) => {
      const cols = line.split(',').map((s) => (s || '').trim())
      const parserFrom = !cols[6] || cols[6].includes('://') ? 7 : 6
      return {
        name: cols[0] || '资源',
        api: cols[1] || '',
        excludeIds: (cols[2] || '').split('|').filter(Boolean),
        vipOnly: (cols[3] || 'yes') !== 'no',
        playerType: (cols[5] || 'yes') !== 'no',
        // 每个解析可以写成「接口名称,接口链接」或只写链接
        jsonConfig: cols
          .slice(parserFrom)
          .join(',')
          .split('|||')
          .map((s) => s.slice(s.indexOf(',') + 1).trim())
          .filter(Boolean)
      }
    })
    .filter((s) => s.api)
}

/** 播放地址：线路之间 $$$，集之间 #，集名与地址用最后一个 $ 分隔 */
export function parsePlayUrl(raw) {
  if (!raw) return []
  return String(raw)
    .split('$$$')
    .map((block, li) => {
      const episodes = block
        .split('#')
        .map((seg) => {
          const s = seg.trim()
          if (!s) return null
          const idx = s.lastIndexOf('$')
          if (idx === -1) return { name: `第${1}集`, url: s }
          const name = s.slice(0, idx).trim() || '正片'
          const url = s.slice(idx + 1).trim()
          return url ? { name, url } : null
        })
        .filter(Boolean)
      return { index: li, name: `线路${li + 1}`, episodes }
    })
    .filter((l) => l.episodes.length)
}

/** 从备注里提炼角标文案：更新至第12集 / 全24话 / HD */
export function remarkBadge(vod) {
  const r = (vod.vod_remarks || '').trim()
  if (r) return r.length > 10 ? r.slice(0, 10) : r
  if (vod.vod_total) return `全${vod.vod_total}话`
  return ''
}

export function yearOf(vod) {
  return (vod.vod_year || '').toString().trim()
}

export function areaOf(vod) {
  return (vod.vod_area || '').toString().trim()
}

export function typeOf(vod) {
  return (vod.type_name || '').toString().trim()
}

/** 能直接播的视频地址，不用经过解析接口 */
export const isDirect = (url) => /\.(m3u8|mp4|webm|ogg)(\?|$)/i.test(url)

/** 不同采集源的影片 ID 会重复，识别同一部片要带上采集源 */
export function sameVod(a, b) {
  return String(a?.vod_id) === String(b?.vod_id) && (a?.api || '') === (b?.api || '')
}

/** 观看历史：本地存，登录后由 utils/historySync 同步到云端 */
const HISTORY_KEY = 'watchHistory'
const HISTORY_MAX = 100
/** 记录每变一次就加一，页面靠它知道要重新读 */
export const historyVersion = ref(0)

export function readHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]')
  } catch (e) {
    return []
  }
}

export function writeHistory(list) {
  const next = list.slice(0, HISTORY_MAX)
  localStorage.setItem(HISTORY_KEY, JSON.stringify(next))
  historyVersion.value++
  return next
}

export function saveHistory(entry) {
  if (!entry || !entry.vod_id) return readHistory()
  const list = readHistory().filter((it) => !sameVod(it, entry))
  list.unshift({ ...entry, updatedAt: Date.now() })
  return writeHistory(list)
}

export function removeHistory(item) {
  return writeHistory(readHistory().filter((it) => !sameVod(it, item)))
}

export function clearHistory() {
  localStorage.removeItem(HISTORY_KEY)
  historyVersion.value++
  return []
}

export function timeAgo(ts) {
  if (!ts) return ''
  const diff = Date.now() - ts
  const min = Math.floor(diff / 60000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min}分钟前`
  const hour = Math.floor(min / 60)
  if (hour < 24) return `${hour}小时前`
  const day = Math.floor(hour / 24)
  if (day < 30) return `${day}天前`
  return new Date(ts).toLocaleDateString('zh-CN')
}
