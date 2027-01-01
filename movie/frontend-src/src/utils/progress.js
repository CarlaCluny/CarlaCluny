/** 观看进度：每部片子看到哪一集、哪一分钟 */
import { readHistory, sameVod } from './data'

// 观看记录里只有最近那一集的进度；同一部里其他集看到哪，存在本机
const KEY = 'watchPositions'
const MAX = 300

const keyOf = (vod, ep) => [vod.api || '', vod.vod_id, ep].join('|')

function readPositions() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch (e) {
    return {}
  }
}

export function savePosition(vod, ep, { position, duration }) {
  const all = readPositions()
  const key = keyOf(vod, ep)
  delete all[key] // 重新放到最后面，超出数量时先丢最久没看的
  all[key] = [position, duration]
  const extra = Object.keys(all).length - MAX
  if (extra > 0) for (const old of Object.keys(all).slice(0, extra)) delete all[old]
  localStorage.setItem(KEY, JSON.stringify(all))
}

/** 只剩片尾就算看完了 */
export function isFinished({ position = 0, duration = 0 }) {
  return duration > 0 && duration - position < Math.min(120, duration * 0.05)
}

const recordOf = (vod) => readHistory().find((it) => sameVod(it, vod))

/** 这一集上次看到哪 → { position, duration }；没看过、刚开头、已看完都从头开始 */
export function positionOf(vod, ep) {
  const record = recordOf(vod)
  const local = readPositions()[keyOf(vod, ep)] || []
  const spot =
    record?.duration && Number(record.episodeIndex) === ep ? record : { position: local[0] || 0, duration: local[1] || 0 }
  if (spot.position < 5 || isFinished(spot)) return { position: 0, duration: 0 }
  return { position: spot.position, duration: spot.duration }
}

/** 接着看应该打开哪一集：没看完是原来那集，看完了是下一集 */
export function nextToWatch(record) {
  return (Number(record.episodeIndex) || 0) + (isFinished(record) ? 1 : 0)
}

/** 这部片子上次看到哪 → { line, ep }；没看过返回 null */
export function lastWatched(vod) {
  const record = recordOf(vod)
  return record ? { line: Number(record.lineIndex) || 0, ep: nextToWatch(record) } : null
}

export function clock(sec) {
  const s = Math.max(0, Math.floor(sec || 0))
  const pad = (n) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  return (h ? h + ':' : '') + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60)
}

/** 观看记录里显示的进度 */
export function progressText(record) {
  if (!record.duration) return ''
  return isFinished(record) ? '已看完' : `看到 ${clock(record.position)}`
}
