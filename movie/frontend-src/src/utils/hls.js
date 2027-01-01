/** m3u8 播放组件，用到时才下载。换版本时改 v，浏览器才会重新下载 */
const SRC = '/hls.min.js?v=1.6.19'
let loading = null

/** 返回播放组件；浏览器用不上它时（旧版 iPhone，系统自带 m3u8 播放）返回 null，不白下载 */
export function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls)
  if (!(window.ManagedMediaSource || window.MediaSource || window.WebKitMediaSource)) return Promise.resolve(null)
  if (loading) return loading
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = SRC
    s.onload = () => resolve(window.Hls)
    s.onerror = () => {
      s.remove()
      loading = null // 下次再试
      reject(new Error('播放器组件加载失败'))
    }
    document.head.appendChild(s)
  })
  return loading
}

/** 先下好备用，失败不管，真正播放时会再试 */
export function prepareHls() {
  loadHls().catch(() => {})
}

/**
 * 某个文件几秒没有回应就重新要，不在一个请求上干等（组件默认等 10 秒以上）；
 * 多存一些后面的内容，线路偶尔卡一下不会停。
 */
const policy = (firstByte, retries, whole = 20000) => ({
  default: {
    maxTimeToFirstByteMs: firstByte,
    maxLoadTimeMs: whole,
    timeoutRetry: { maxNumRetry: retries, retryDelayMs: 0, maxRetryDelayMs: 0 },
    errorRetry: { maxNumRetry: retries, retryDelayMs: 500, maxRetryDelayMs: 4000 }
  }
})

export const HLS_OPTIONS = {
  manifestLoadPolicy: policy(4000, 3),
  playlistLoadPolicy: policy(4000, 3),
  fragLoadPolicy: policy(6000, 6, 120000),
  startFragPrefetch: true,
  maxBufferLength: 60,
  backBufferLength: 60
}
