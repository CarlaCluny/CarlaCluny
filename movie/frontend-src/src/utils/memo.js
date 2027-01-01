/**
 * 同一份数据几分钟内只请求一次：返回上一页、从详情进播放页时立刻就有内容。
 * 只记在当前页面里，刷新就没了。
 */
const KEEP = 5 * 60 * 1000
const MAX = 60
const store = new Map() // key -> { at, value }

/** load 返回 Promise；good(结果) 为假时不留，下次重新请求 */
export function memo(key, load, good, keep = KEEP) {
  const hit = store.get(key)
  if (hit && Date.now() - hit.at < keep) return hit.value
  const value = load()
  remember(key, value)
  value.then(
    (res) => good(res) || forget(key, value),
    () => forget(key, value)
  )
  return value
}

export function remember(key, value) {
  store.delete(key)
  store.set(key, { at: Date.now(), value: Promise.resolve(value) })
  if (store.size > MAX) store.delete(store.keys().next().value)
}

export function forget(key, value) {
  if (!value || store.get(key)?.value === value) store.delete(key)
}
