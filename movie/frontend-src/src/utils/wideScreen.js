import { ref, onMounted, onUnmounted } from 'vue'

/**
 * 播放器横屏
 * ------------------------------------------------------------
 * 1. 手机转成横向：播放器自动铺满窗口，转回来自动还原。
 * 2. 点「横屏播放」：
 *    - 安卓等支持元素全屏的浏览器：真全屏并锁定横向；
 *    - iPhone 不支持元素全屏，也不允许网页转屏：铺满窗口，竖着拿时由样式把画面转 90 度，
 *      所以开着系统的竖排锁定也能横着看。
 */
export function useWideScreen(elRef, canPlay) {
  const wide = ref(false) // 铺满窗口
  const full = ref(false) // 浏览器真全屏
  let auto = false // 是转动手机触发的，转回来要还原
  let query = null

  function setWide(on, byRotate = false) {
    wide.value = on
    auto = on && byRotate
    document.documentElement.style.overflow = on ? 'hidden' : ''
  }

  async function enter() {
    const el = elRef.value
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

  function exit() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    setWide(false)
  }

  function onRotate(e) {
    if (full.value) return
    if (e.matches && canPlay() && !wide.value) setWide(true, true)
    else if (!e.matches && auto) setWide(false)
  }
  function onFullChange() {
    full.value = !!document.fullscreenElement && document.fullscreenElement === elRef.value
  }
  function onKey(e) {
    if (e.key === 'Escape' && wide.value) setWide(false)
  }

  onMounted(() => {
    // 限制高度，只认手机横放，不影响电脑和平板
    query = window.matchMedia('(orientation: landscape) and (max-height: 500px) and (pointer: coarse)')
    query.addEventListener?.('change', onRotate)
    document.addEventListener('fullscreenchange', onFullChange)
    document.addEventListener('keydown', onKey)
  })
  onUnmounted(() => {
    query?.removeEventListener?.('change', onRotate)
    document.removeEventListener('fullscreenchange', onFullChange)
    document.removeEventListener('keydown', onKey)
    exit()
  })

  return { wide, full, enter, exit }
}
