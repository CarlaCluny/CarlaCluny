import { ref, onMounted, onUnmounted } from 'vue'

/**
 * 播放器全屏与横屏
 * ------------------------------------------------------------
 * 1. 手机转成横向：播放器自动铺满窗口，转回来自动还原。
 * 2. 安卓等支持元素全屏的浏览器：真全屏并锁定横向。
 * 3. iPhone 只允许视频用系统播放器全屏，网页自己藏不掉 Safari 的地址栏，也转不了屏，所以给两个入口：
 *    - 全屏（enterSystem）：系统播放器，没有地址栏，转动手机就是横屏；
 *    - 横屏（enter）：铺满窗口并由样式把画面转 90 度，开着系统的竖排锁定也能横着看。
 */
export function useWideScreen(playerRef, videoRef, canPlay) {
  const wide = ref(false) // 铺满窗口
  const full = ref(false) // 浏览器真全屏
  const systemOnly =
    !Element.prototype.requestFullscreen && 'webkitEnterFullscreen' in HTMLVideoElement.prototype
  let auto = false // 是转动手机触发的，转回来要还原
  let query = null
  let barColor = null

  function setWide(on, byRotate = false) {
    wide.value = on
    auto = on && byRotate
    // 锁住页面滚动，并把状态栏、地址栏周围一起变黑
    document.documentElement.classList.toggle('player-wide', on)
    const meta = document.querySelector('meta[name="theme-color"]')
    if (!meta) return
    if (barColor === null) barColor = meta.content
    meta.content = on ? '#000000' : barColor
  }

  async function enter() {
    const el = playerRef.value
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen()
        // 锁不了方向（电脑、平板）也没关系，已经是全屏了
        await screen.orientation?.lock?.('landscape').catch(() => {})
        return
      } catch (e) {
        /* 部分 App 内置浏览器会拒绝，改用铺满窗口 */
      }
    }
    setWide(true)
  }

  function enterSystem() {
    try {
      videoRef.value.webkitEnterFullscreen()
    } catch (e) {
      // 视频还没加载出来时系统会拒绝，先铺满窗口
      setWide(true)
    }
  }

  function exit() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    setWide(false)
  }

  /** 视频已经在系统或浏览器全屏里时不插手 */
  const inFullscreen = () => !!document.fullscreenElement || !!videoRef.value?.webkitDisplayingFullscreen

  function onRotate() {
    if (!query.matches) {
      if (auto) setWide(false)
    } else if (canPlay() && !wide.value && !inFullscreen()) setWide(true, true)
  }
  function onFullChange() {
    full.value = !!document.fullscreenElement && document.fullscreenElement === playerRef.value
  }
  function onKey(e) {
    if (e.key === 'Escape' && wide.value) setWide(false)
  }

  let video = null
  onMounted(() => {
    // 限制高度，只认手机横放，不影响电脑和平板
    query = window.matchMedia('(orientation: landscape) and (max-height: 500px) and (pointer: coarse)')
    query.addEventListener?.('change', onRotate)
    document.addEventListener('fullscreenchange', onFullChange)
    document.addEventListener('keydown', onKey)
    // 横着拿手机退出系统全屏时，接着铺满窗口播
    video = videoRef.value
    video?.addEventListener('webkitendfullscreen', onRotate)
  })
  onUnmounted(() => {
    query?.removeEventListener?.('change', onRotate)
    document.removeEventListener('fullscreenchange', onFullChange)
    document.removeEventListener('keydown', onKey)
    video?.removeEventListener('webkitendfullscreen', onRotate)
    exit()
  })

  return { wide, full, systemOnly, enter, enterSystem, exit }
}
