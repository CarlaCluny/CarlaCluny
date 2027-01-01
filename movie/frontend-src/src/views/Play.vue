<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { fetchDetail, encodeApiUrl, decodeApiUrl, resolvePlayUrl } from '../api'
import { useSite } from '../stores/site'
import { useUser } from '../stores/user'
import { parsePlayUrl, saveHistory, cleanText } from '../utils/data'
import { useWideScreen } from '../utils/wideScreen'
import PlayerControls from '../components/PlayerControls.vue'

const route = useRoute()
const router = useRouter()
const { load: loadSite, sources, mainApi } = useSite()
const { isLoggedIn, isVip, openAuth, syncCloudHistory } = useUser()

const vod = ref(null)
const loading = ref(true)
const apiUrl = ref(decodeApiUrl(route.query.api))
const lineIndex = ref(Number(route.query.line) || 0)
const epIndex = ref(Number(route.query.ep) || 0)
const playerMode = ref('loading') // hls | native | iframe | fail | locked
const failMsg = ref('')
const waitMsg = ref('')
const iframeWarn = ref(false)
const videoRef = ref(null)
const playerRef = ref(null)

const canPlay = computed(() => ['hls', 'native', 'iframe'].includes(playerMode.value))
const {
  wide,
  full,
  systemOnly,
  enter: enterWide,
  enterSystem,
  exit: exitWide
} = useWideScreen(playerRef, videoRef, () => canPlay.value)
const isVideo = computed(() => ['hls', 'native'].includes(playerMode.value))
/** 全屏或横屏时用自己的控制条；网页框架里的播放器管不到，仍用它自带的 */
const ownControls = computed(() => (wide.value || full.value) && isVideo.value)

const FILL_KEY = 'playerFill'
const fill = ref(localStorage.getItem(FILL_KEY) === '1') // 铺满屏幕，会裁掉一点边
function toggleFill() {
  fill.value = !fill.value
  localStorage.setItem(FILL_KEY, fill.value ? '1' : '0')
}

let hlsInstance = null
let playSeq = 0 // 每次清场加一，作废还没返回的解析
let guardTimer = null
let iframeTimer = null

const lines = computed(() => parsePlayUrl(vod.value?.vod_play_url))
const episodes = computed(() => lines.value[lineIndex.value]?.episodes || [])
const currentEp = computed(() => episodes.value[epIndex.value] || null)
const currentUrl = computed(() => currentEp.value?.url || '')

/** 当前源配置的解析接口（分享页链接需要它换成真实播放地址） */
const jsonParsers = computed(() => {
  const src = (sources.value || []).find((s) => s.api === apiUrl.value)
  return src?.jsonConfig || []
})

const prevEp = computed(() => (epIndex.value > 0 ? episodes.value[epIndex.value - 1] : null))
const nextEp = computed(() =>
  epIndex.value < episodes.value.length - 1 ? episodes.value[epIndex.value + 1] : null
)

function cleanup() {
  playSeq++
  waitMsg.value = ''
  clearTimeout(guardTimer)
  clearTimeout(iframeTimer)
  iframeWarn.value = false
  if (hlsInstance) {
    try {
      hlsInstance.destroy()
    } catch (e) {
      /* ignore */
    }
    hlsInstance = null
  }
  const v = videoRef.value
  if (v) {
    try {
      v.pause()
      v.removeAttribute('src')
      v.load()
    } catch (e) {
      /* ignore */
    }
  }
}

function loadHlsScript() {
  if (window.Hls) return Promise.resolve(window.Hls)
  return new Promise((resolve, reject) => {
    const exist = document.querySelector('script[data-hls]')
    if (exist) {
      exist.addEventListener('load', () => resolve(window.Hls))
      exist.addEventListener('error', reject)
      return
    }
    const s = document.createElement('script')
    s.src = '/hls.min.js'
    s.setAttribute('data-hls', '1')
    s.onload = () => resolve(window.Hls)
    s.onerror = () => reject(new Error('播放器组件加载失败'))
    document.head.appendChild(s)
  })
}

function fail(message) {
  playerMode.value = 'fail'
  failMsg.value = message || '播放失败'
}

/** 没拿到影片资料就整部重来，否则只重新取当前这一集 */
function retry() {
  if (!vod.value) return openFromRoute()
  setupPlayer(true)
}

function startGuard(onlyManifest = false) {
  clearTimeout(guardTimer)
  guardTimer = setTimeout(() => {
    const v = videoRef.value
    if (!v) return
    if (onlyManifest) {
      // 只在完全没拿到流的情况下报错（拿到清单就不打扰用户）
      if (v.readyState === 0) fail('加载超时，这条线路可能失效了')
      return
    }
    if (v.readyState < 2) fail('加载超时，这条线路可能失效了')
  }, 15000)
}

/** 直接播一个确定的播放地址；resolved 表示来自解析接口，一定是视频流，没有后缀也不走网页框架 */
async function playDirect(url, resolved = false) {
  if (!url) return fail('这一集没有播放地址')

  if (/\.m3u8(\?|$)/i.test(url) || (resolved && /m3u8/i.test(url))) {
    try {
      const Hls = await loadHlsScript()
      if (Hls && Hls.isSupported()) {
        playerMode.value = 'hls'
        await nextTick()
        hlsInstance = new Hls({ maxBufferLength: 30, manifestLoadingTimeOut: 12000 })
        hlsInstance.attachMedia(videoRef.value)
        hlsInstance.loadSource(url)
        hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
          // 清单能解析说明线路是活的，后面缓冲慢不算线路故障
          clearTimeout(guardTimer)
          videoRef.value?.play().catch(() => {})
        })
        hlsInstance.on(Hls.Events.ERROR, (_e, data) => {
          if (data?.fatal) fail('这条线路播不动，换条线路或换个源试试')
        })
        startGuard(true)
        return
      }
      if (videoRef.value?.canPlayType('application/vnd.apple.mpegurl')) {
        playerMode.value = 'native'
        await nextTick()
        videoRef.value.src = url
        videoRef.value.play().catch(() => {})
        startGuard()
        return
      }
      return fail('当前浏览器不支持这种播放格式')
    } catch (e) {
      return fail('播放组件没加载起来，刷新页面再试')
    }
  }

  if (resolved || /\.(mp4|webm|ogg)(\?|$)/i.test(url)) {
    playerMode.value = 'native'
    await nextTick()
    videoRef.value.src = url
    videoRef.value.play().catch(() => {})
    startGuard()
    return
  }

  useIframe(url)
}

/** 网页播放器用内嵌框架打开 */
function useIframe(url) {
  playerMode.value = 'iframe'
  iframeWarn.value = false
  clearTimeout(iframeTimer)
  iframeTimer = setTimeout(() => {
    iframeWarn.value = true
  }, 9000)
}

async function setupPlayer(fresh = false) {
  cleanup()
  const seq = playSeq
  if (vod.value?.vip_locked) {
    playerMode.value = 'locked'
    return
  }
  playerMode.value = 'loading'
  const url = currentUrl.value
  if (!url) return fail('这一集没有播放地址')

  // 直链直接播
  if (/\.m3u8(\?|$)/i.test(url) || /\.(mp4|webm|ogg)(\?|$)/i.test(url)) {
    return playDirect(url)
  }

  // 分享页链接：先走解析接口换真实地址
  let reason = ''
  if (jsonParsers.value.length) waitMsg.value = '正在获取播放地址，请稍等…'
  for (const parser of jsonParsers.value) {
    try {
      const res = await resolvePlayUrl({ jsonUrl: encodeApiUrl(parser), movieUrl: url, fresh })
      // 解析要等几秒，期间换了集或离开页面就不再播旧的
      if (seq !== playSeq) return
      if (res.success && res.url) return playDirect(res.url, true)
      reason = res.message || reason
    } catch (e) {
      if (seq !== playSeq) return
      reason = e?.response?.data?.message || '网络不稳定，没拿到播放地址'
    }
  }
  waitMsg.value = ''

  if (jsonParsers.value.length) return fail(reason || '没拿到播放地址')
  useIframe(url)
}

async function loadDetail(isCurrent) {
  loading.value = true
  if (playerMode.value === 'fail') playerMode.value = 'loading'
  try {
    const res = await fetchDetail({ apiUrl: apiUrl.value, ids: route.params.id })
    if (!isCurrent()) return
    if (res.success && res.data) {
      vod.value = res.data
      if (lineIndex.value >= parsePlayUrl(res.data.vod_play_url).length) lineIndex.value = 0
      if (epIndex.value >= (parsePlayUrl(res.data.vod_play_url)[lineIndex.value]?.episodes.length || 0)) {
        epIndex.value = 0
      }
    } else {
      fail(res.message || '没取到影片信息，请再试一次')
    }
  } catch (e) {
    if (isCurrent()) fail('网络不稳定，请再试一次')
  } finally {
    if (isCurrent()) loading.value = false
  }
}

function remember() {
  if (!vod.value || vod.value.vip_locked) return
  saveHistory({
    vod_id: vod.value.vod_id || route.params.id,
    vod_name: vod.value.vod_name,
    vod_pic: vod.value.vod_pic,
    api: apiUrl.value,
    lineIndex: lineIndex.value,
    episodeIndex: epIndex.value,
    lastEpisode: currentEp.value?.name || ''
  })
  syncCloudHistory()
}

function playEpisode(index) {
  if (index < 0 || index >= episodes.value.length) return
  epIndex.value = index
  router.replace({
    name: 'play',
    params: { id: route.params.id },
    query: { api: encodeApiUrl(apiUrl.value), line: lineIndex.value, ep: index }
  })
  nextTick(() => {
    setupPlayer()
    remember()
  })
}

function switchLine(li) {
  lineIndex.value = li
  epIndex.value = 0
  playEpisode(0)
}

function goDetail() {
  router.push({ name: 'detail', params: { id: route.params.id }, query: { api: encodeApiUrl(apiUrl.value) } })
}

let openSeq = 0
let openedId = ''

async function openFromRoute() {
  const seq = ++openSeq
  playSeq++
  openedId = String(route.params.id)
  apiUrl.value = decodeApiUrl(route.query.api)
  lineIndex.value = Number(route.query.line) || 0
  epIndex.value = Number(route.query.ep) || 0
  if (!apiUrl.value) {
    await loadSite().catch(() => {})
    if (seq !== openSeq) return
    apiUrl.value = sources.value[0]?.api || mainApi.value || ''
  }
  // 解析接口写在站点配置里，直接打开播放链接时要等它加载完
  await Promise.all([loadDetail(() => seq === openSeq), loadSite().catch(() => {})])
  if (seq === openSeq && vod.value) {
    setupPlayer()
    remember()
  }
}

function unlock() {
  if (isLoggedIn.value) router.push('/invite')
  else openAuth('login')
}

// 有观看权限后重新取播放地址
watch(isVip, () => {
  if (route.name === 'play' && vod.value?.vip_locked) openFromRoute()
})

onMounted(openFromRoute)
onUnmounted(cleanup)

// 停留在播放页时换成另一部的链接，要整部重新加载
watch(
  () => [route.name, route.params.id, decodeApiUrl(route.query.api)].join('|'),
  () => {
    if (route.name !== 'play') return
    // 切集时链接会补上采集源，片子没变就不重载
    const api = decodeApiUrl(route.query.api)
    if (String(route.params.id) === openedId && (!api || api === apiUrl.value)) return
    cleanup()
    vod.value = null
    playerMode.value = 'loading'
    openFromRoute()
  }
)

watch(
  () => route.query.ep,
  (v) => {
    if (route.name === 'play' && vod.value && v !== undefined && Number(v) !== epIndex.value) {
      epIndex.value = Number(v) || 0
      setupPlayer()
    }
  }
)
</script>

<template>
  <div class="page play-page">
    <div class="top">
      <button class="back" @click="goDetail">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m14 6-6 6 6 6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        返回详情
      </button>
      <div v-if="canPlay" class="view-btns">
        <button v-if="systemOnly && isVideo" class="back system-btn" @click="enterSystem">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 4H4v5M15 20h5v-5M4 4l6 6M20 20l-6-6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          全屏
        </button>
        <button class="back wide-btn" @click="enterWide">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="3" y="7" width="18" height="10" rx="2" />
            <path d="M17.5 12v.1" stroke-linecap="round" />
          </svg>
          {{ systemOnly ? '横屏' : '横屏播放' }}
        </button>
      </div>
    </div>

    <div class="stage">
      <div ref="playerRef" class="player" :class="{ wide, fill: ownControls && fill }" :data-state="playerMode">
        <button v-if="(wide || full) && !ownControls" class="exit-wide" @click="exitWide">退出横屏</button>
        <div v-if="loading || playerMode === 'loading'" class="player-loading">
          <span class="spinner"></span>
          <p v-if="waitMsg">{{ waitMsg }}</p>
        </div>

        <video
          v-show="playerMode === 'hls' || playerMode === 'native'"
          ref="videoRef"
          :controls="!ownControls"
          playsinline
          :poster="vod?.vod_pic"
        ></video>

        <PlayerControls
          v-if="ownControls"
          :video="videoRef"
          :title="[vod?.vod_name, currentEp?.name].filter(Boolean).join(' · ')"
          :has-next="!!nextEp"
          :fill="fill"
          @exit="exitWide"
          @next="playEpisode(epIndex + 1)"
          @toggle-fill="toggleFill"
        />

        <iframe
          v-if="playerMode === 'iframe'"
          :src="currentUrl"
          allowfullscreen
          frameborder="0"
          scrolling="no"
        ></iframe>

        <a
          v-if="playerMode === 'iframe' && iframeWarn && currentUrl"
          class="iframe-warn"
          :href="currentUrl"
          target="_blank"
          rel="noopener"
        >
          画面出不来？点这里用新窗口播放
        </a>

        <div v-if="playerMode === 'locked'" class="player-fail">
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" stroke-linecap="round" />
          </svg>
          <p>{{ isLoggedIn ? '填写邀请码后就能观看' : '登录后就能观看，没有账号先用邀请码注册' }}</p>
          <div class="fail-actions">
            <button v-if="!isLoggedIn" class="btn btn-primary btn-sm" @click="unlock">登录</button>
            <button v-if="isLoggedIn" class="btn btn-primary btn-sm" @click="unlock">填写邀请码</button>
            <button v-else class="btn btn-line btn-sm" @click="openAuth('register')">注册</button>
          </div>
        </div>

        <div v-if="playerMode === 'fail'" class="player-fail">
          <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.6">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8v5M12 16.2v.1" stroke-linecap="round" />
          </svg>
          <p>{{ failMsg }}</p>
          <div class="fail-actions">
            <button class="btn btn-primary btn-sm" @click="retry">重试</button>
            <button v-if="lines.length > 1" class="btn btn-line btn-sm" @click="switchLine((lineIndex + 1) % lines.length)">
              换条线路
            </button>
            <a v-if="currentUrl" :href="currentUrl" target="_blank" rel="noopener" class="btn btn-line btn-sm">
              外部播放器打开
            </a>
          </div>
        </div>
      </div>
    </div>

    <div class="bar">
      <div class="bar-main">
        <h1 class="title">{{ vod?.vod_name || (loading ? '加载中…' : '没有加载出来') }}</h1>
        <p class="sub">
          <span v-if="currentEp" class="ep-now">{{ currentEp.name }}</span>
          <span v-if="vod?.type_name" class="muted">· {{ vod.type_name }}</span>
          <span v-if="vod?.vod_remarks" class="muted">· {{ vod.vod_remarks }}</span>
        </p>
      </div>
      <div class="bar-actions">
        <button class="btn btn-ghost btn-sm" :disabled="!prevEp" @click="playEpisode(epIndex - 1)">
          上一集
        </button>
        <button class="btn btn-primary btn-sm" :disabled="!nextEp" @click="playEpisode(epIndex + 1)">
          下一集
        </button>
      </div>
    </div>

    <section class="section panel-block" v-if="episodes.length">
      <div v-if="lines.length > 1" class="line-tabs">
        <button
          v-for="(l, li) in lines"
          :key="l.index"
          class="line-tab"
          :class="{ on: li === lineIndex }"
          @click="switchLine(li)"
        >
          {{ l.name }}<em>{{ l.episodes.length }}集</em>
        </button>
      </div>
      <div class="episodes">
        <button
          v-for="(ep, i) in episodes"
          :key="ep.name + i"
          class="ep"
          :class="{ on: i === epIndex }"
          @click="playEpisode(i)"
        >
          {{ ep.name }}
        </button>
      </div>
    </section>

    <section class="intro" v-if="vod?.vod_content">
      <h2 class="section-title">剧情简介</h2>
      <p>{{ cleanText(vod.vod_content) }}</p>
    </section>
  </div>
</template>

<style scoped>
.play-page {
  padding-top: 14px;
  padding-bottom: 30px;
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}
.back {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 13px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-2);
  background: var(--bg-soft);
  transition: all 0.18s;
}
.view-btns {
  display: flex;
  gap: 8px;
}
.back:hover {
  color: var(--brand-ink);
  background: var(--brand-soft);
}

.stage {
  border-radius: var(--radius-l);
  overflow: hidden;
  background: #0a0a0d;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.28);
}
.player {
  position: relative;
  aspect-ratio: 16 / 9;
  background: #000;
}
.player video,
.player iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  background: #000;
}
.player.fill video {
  object-fit: cover;
}
/* 控制条的安全区：左右避开刘海，底部避开横条 */
.player {
  --safe-l: env(safe-area-inset-left);
  --safe-r: env(safe-area-inset-right);
  --safe-b: env(safe-area-inset-bottom);
}
/* 铺满窗口；竖着拿手机时整体转 90 度 */
.player.wide {
  position: fixed;
  inset: 0;
  z-index: 100;
  aspect-ratio: auto;
}
@media (orientation: portrait) {
  .player.wide {
    inset: 0 auto auto 0;
    width: 100vh;
    width: 100dvh;
    height: 100vw;
    transform-origin: 0 0;
    transform: translateX(100vw) rotate(90deg);
    --safe-l: env(safe-area-inset-top);
    --safe-r: env(safe-area-inset-bottom);
    --safe-b: env(safe-area-inset-left);
  }
}
/* 只在网页框架播放、加载中或出错时出现，正常播放时退出按钮在控制条里 */
.exit-wide {
  position: absolute;
  top: 10px;
  left: 50%;
  z-index: 3;
  transform: translateX(-50%);
  padding: 7px 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 600;
  color: #fff;
  background: rgba(20, 20, 24, 0.55);
}
/* 电脑上播放器自带全屏按钮 */
@media (hover: hover) and (pointer: fine) {
  .wide-btn {
    display: none;
  }
}
.player-loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.75);
}
.player-loading p {
  margin: 0;
}
.spinner {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.18);
  border-top-color: var(--brand);
  animation: spin 0.9s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.player-fail {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: rgba(255, 255, 255, 0.82);
  text-align: center;
  padding: 20px;
}
.player-fail p {
  margin: 0;
  font-size: 13.5px;
}
.fail-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}
.fail-actions :deep(.btn-line) {
  border-color: rgba(255, 255, 255, 0.3);
  color: #fff;
}

.iframe-warn {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  z-index: 2;
  padding: 9px 18px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 700;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.35);
  white-space: nowrap;
}

.bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 2px 6px;
}
.title {
  margin: 0;
  font-size: 19px;
  font-weight: 900;
}
.sub {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 6px 0 0;
  font-size: 12.5px;
  color: var(--ink-3);
}
.ep-now {
  color: var(--brand-ink);
  font-weight: 700;
}
.bar-actions {
  display: flex;
  gap: 8px;
}

.panel-block {
  padding: 16px;
  border-radius: var(--radius-l);
  background: var(--bg-elev);
  border: 1px solid var(--line);
}
.line-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.line-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ink-2);
  border: 1px solid var(--line);
}
.line-tab em {
  font-style: normal;
  font-size: 11px;
  color: var(--ink-3);
}
.line-tab.on {
  border-color: var(--brand);
  color: var(--brand-ink);
  background: var(--brand-soft);
}

.episodes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 8px;
  max-height: 226px;
  overflow-y: auto;
}
.ep {
  padding: 9px 8px;
  border-radius: 10px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-2);
  background: var(--bg-soft);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: all 0.16s;
}
.ep:hover {
  color: var(--brand-ink);
  background: var(--brand-soft);
}
.ep.on {
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
}

.intro {
  margin-top: 26px;
}
.intro p {
  margin: 12px 0 0;
  font-size: 13.5px;
  line-height: 1.9;
  color: var(--ink-2);
}

@media (max-width: 768px) {
  .stage {
    border-radius: 0;
    margin: 0 -14px;
  }
  .bar {
    align-items: flex-start;
    padding-top: 12px;
  }
  .title {
    font-size: 16px;
  }
  .bar-actions .btn {
    padding: 8px 12px;
    font-size: 12px;
  }
  .episodes {
    grid-template-columns: repeat(auto-fill, minmax(74px, 1fr));
    max-height: 190px;
  }
  .panel-block {
    padding: 12px;
  }
}
</style>
