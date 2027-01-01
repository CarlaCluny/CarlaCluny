import { authApi, decodeApiUrl } from '../api'
import { readHistory, writeHistory, sameVod, historyVersion } from './data'

/*
 * 观看记录云同步
 * 上传成功的记录会打上 syncedBy（账号 ID）。下次同步只上传没打标记的新记录，
 * 其余以云端为准 —— 这样在别的设备删掉的记录不会被传回去，
 * 换账号登录时也不会把上一个账号的记录带过来。
 */

/** 把新旧两种格式的记录整理成统一结构 */
export function normalizeHistory(items) {
  if (!Array.isArray(items)) return []
  return items
    .filter((it) => it && (it.vod_id || it.id))
    .map((it) => {
      const episodeIndex = Number(it.episodeIndex) || 0
      return {
        vod_id: it.vod_id || it.id,
        vod_name: it.vod_name || it.name || '未命名',
        vod_pic: it.vod_pic || it.pic || '',
        api: decodeApiUrl(it.api || it.apiCode) || '',
        lastEpisode: it.lastEpisode || (it.episodeIndex !== undefined ? `第${episodeIndex + 1}集` : ''),
        lineIndex: Number(it.lineIndex) || 0,
        episodeIndex,
        ...(Number(it.duration) > 0 ? { position: Number(it.position) || 0, duration: Number(it.duration) } : {}),
        updatedAt: Number(it.updatedAt || it.time) || 0,
        ...(it.syncedBy ? { syncedBy: it.syncedBy } : {})
      }
    })
}

/** 上传用：去掉本地标记，补上旧版页面认的 time 字段 */
export function toCloud(list) {
  return list.map(({ syncedBy, ...it }) => ({ ...it, time: it.updatedAt }))
}

async function run(uid) {
  const started = Date.now()
  const pending = normalizeHistory(readHistory()).filter((it) => !it.syncedBy)
  const res = await authApi.syncHistory(toCloud(pending))
  if (!res.data?.success) throw new Error(res.data?.message || '同步失败')
  const cloud = normalizeHistory(res.data.data).map((it) => ({ ...it, syncedBy: uid }))
  // 请求途中又新增的记录留着，等下一次同步
  const fresh = normalizeHistory(readHistory()).filter(
    (it) => !it.syncedBy && it.updatedAt >= started && !pending.some((p) => sameVod(p, it) && p.updatedAt === it.updatedAt)
  )
  return writeHistory([...fresh, ...cloud.filter((c) => !fresh.some((f) => sameVod(f, c)))])
}

let queue = Promise.resolve()
let latest = null // 最近排上的那次 { uid, version, job }

/** 依次执行，避免连续切集时多个请求互相覆盖；失败时本地记录不受影响 */
export function syncHistory(uid) {
  // 前一次还没完，本机记录也没变过，就一起等它，不重复请求
  if (latest?.uid === uid && latest.version === historyVersion.value) return latest.job
  const mine = { uid, version: historyVersion.value }
  mine.job = queue
    .then(() => run(uid))
    .finally(() => {
      if (latest === mine) latest = null
    })
  latest = mine
  queue = mine.job.catch(() => {})
  return mine.job
}
