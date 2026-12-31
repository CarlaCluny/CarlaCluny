<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'

/**
 * 横屏时的播放控制条
 * 浏览器自带的控件在旋转后的画面里位置和手势都不对，所以横屏时换成这一套：
 * 点画面显示或隐藏，播放中 3 秒后自动收起。
 */
const props = defineProps({
  video: { type: null, required: true }, // <video> 元素
  title: { type: String, default: '' },
  hasNext: { type: Boolean, default: false },
  fill: { type: Boolean, default: false }
})
const emit = defineEmits(['exit', 'next', 'toggle-fill'])

const shown = ref(true)
const paused = ref(true)
const waiting = ref(false)
const now = ref(0)
const total = ref(0)
const buffered = ref(0)
const dragging = ref(false)
const barRef = ref(null)
let hideTimer = null

const seekable = computed(() => Number.isFinite(total.value) && total.value > 0)
const percent = computed(() => (seekable.value ? Math.min(100, (now.value / total.value) * 100) : 0))

function clock(sec) {
  const s = Math.max(0, Math.floor(sec || 0))
  const pad = (n) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  return (h ? h + ':' : '') + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60)
}

function show() {
  shown.value = true
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => {
    if (!props.video.paused && !dragging.value) shown.value = false
  }, 3000)
}
function toggleShown() {
  if (shown.value) {
    clearTimeout(hideTimer)
    shown.value = false
  } else show()
}

function togglePlay() {
  if (props.video.paused) props.video.play().catch(() => {})
  else props.video.pause()
  show()
}
function skip(sec) {
  if (seekable.value) {
    props.video.currentTime = Math.min(Math.max(0, props.video.currentTime + sec), total.value - 0.5)
  }
  show()
}

/** 手指在进度条上的位置；画面转了 90 度时进度条在屏幕上是竖的，要看纵坐标 */
function timeAt(e) {
  const r = barRef.value.getBoundingClientRect()
  const ratio = r.height > r.width ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width
  return Math.min(1, Math.max(0, ratio)) * total.value
}
function dragStart(e) {
  if (!seekable.value) return
  dragging.value = true
  barRef.value.setPointerCapture?.(e.pointerId)
  now.value = timeAt(e)
  show()
}
function dragMove(e) {
  if (dragging.value) now.value = timeAt(e)
}
function dragEnd(e) {
  if (!dragging.value) return
  dragging.value = false
  if (e.type === 'pointerup') props.video.currentTime = Math.min(timeAt(e), total.value - 0.5)
  show()
}

function sync() {
  const v = props.video
  paused.value = v.paused
  total.value = v.duration
  if (!dragging.value) now.value = v.currentTime
  waiting.value = !v.paused && v.readyState < 3
  const b = v.buffered
  buffered.value = seekable.value && b.length ? (b.end(b.length - 1) / total.value) * 100 : 0
}
function onPlayState() {
  sync()
  show()
}

const watched = {
  timeupdate: sync,
  durationchange: sync,
  progress: sync,
  waiting: sync,
  playing: sync,
  canplay: sync,
  seeked: sync,
  play: onPlayState,
  pause: onPlayState,
  ended: onPlayState
}

onMounted(() => {
  for (const [name, fn] of Object.entries(watched)) props.video.addEventListener(name, fn)
  onPlayState()
})
onUnmounted(() => {
  clearTimeout(hideTimer)
  for (const [name, fn] of Object.entries(watched)) props.video.removeEventListener(name, fn)
})
</script>

<template>
  <div class="ctl" :class="{ shown }" @click="toggleShown">
    <span v-if="waiting" class="ctl-spin"></span>

    <div class="ctl-top" @click.stop="show">
      <button class="ctl-btn ctl-exit" aria-label="退出横屏" @click.stop="emit('exit')">
        <svg viewBox="0 0 24 24"><path d="m14 6-6 6 6 6" /></svg>
      </button>
      <span class="ctl-title">{{ title }}</span>
      <button class="ctl-text ctl-fill" @click.stop="emit('toggle-fill'), show()">{{ fill ? '原比例' : '铺满' }}</button>
    </div>

    <div class="ctl-mid">
      <button class="ctl-btn" aria-label="后退 10 秒" @click.stop="skip(-10)">
        <svg viewBox="0 0 24 24"><path d="M12 5.5A7.5 7.5 0 1 1 4.5 13M14.8 2.8 12 5.5l2.8 2.7" /></svg><em>10</em>
      </button>
      <button class="ctl-btn ctl-play" :aria-label="paused ? '播放' : '暂停'" @click.stop="togglePlay">
        <svg v-if="paused" viewBox="0 0 24 24"><path class="solid" d="M8 5v14l11-7z" /></svg>
        <svg v-else viewBox="0 0 24 24"><path class="solid" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
      </button>
      <button class="ctl-btn" aria-label="前进 10 秒" @click.stop="skip(10)">
        <svg viewBox="0 0 24 24"><path d="M12 5.5A7.5 7.5 0 1 0 19.5 13M9.2 2.8 12 5.5 9.2 8.2" /></svg><em>10</em>
      </button>
    </div>

    <div class="ctl-bottom" @click.stop="show">
      <span class="ctl-time">{{ clock(now) }}</span>
      <div
        ref="barRef"
        class="ctl-bar"
        @pointerdown="dragStart"
        @pointermove="dragMove"
        @pointerup="dragEnd"
        @pointercancel="dragEnd"
      >
        <i class="ctl-buf" :style="{ width: buffered + '%' }"></i>
        <i class="ctl-done" :style="{ width: percent + '%' }"></i>
        <b class="ctl-dot" :style="{ left: percent + '%' }"></b>
      </div>
      <span class="ctl-time">{{ seekable ? clock(total) : '--:--' }}</span>
      <button v-if="hasNext" class="ctl-text" @click.stop="emit('next')">下一集</button>
    </div>
  </div>
</template>

<style scoped>
.ctl {
  position: absolute;
  inset: 0;
  z-index: 3;
  color: #fff;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}
.ctl-top,
.ctl-bottom,
.ctl-mid {
  position: absolute;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.22s;
}
.shown .ctl-top,
.shown .ctl-bottom,
.shown .ctl-mid {
  opacity: 1;
}
.shown .ctl-top,
.shown .ctl-bottom,
.shown .ctl-mid button {
  pointer-events: auto;
}
/* 安全区变量由播放器按当前方向给出，避开刘海和底部横条 */
.ctl-top {
  top: 0;
  gap: 8px;
  padding: 10px calc(16px + var(--safe-r, 0px)) 26px calc(10px + var(--safe-l, 0px));
  background: linear-gradient(rgba(0, 0, 0, 0.65), transparent);
}
.ctl-bottom {
  bottom: 0;
  gap: 12px;
  padding: 26px calc(18px + var(--safe-r, 0px)) calc(10px + var(--safe-b, 0px)) calc(18px + var(--safe-l, 0px));
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.7));
}
.ctl-mid {
  top: 50%;
  justify-content: center;
  gap: 44px;
  transform: translateY(-50%);
}
.ctl-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 15px;
  font-weight: 600;
}
.ctl-btn {
  position: relative;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex: none;
  color: inherit;
}
.ctl-btn svg {
  width: 30px;
  height: 30px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.5));
}
.ctl-btn em {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding-top: 2px;
  font-size: 9px;
  font-style: normal;
  font-weight: 700;
}
.ctl-play {
  width: 64px;
  height: 64px;
}
.ctl-play svg {
  width: 52px;
  height: 52px;
}
.solid {
  fill: currentColor;
  stroke: none;
}
.ctl-text {
  flex: none;
  height: 36px;
  padding: 0 14px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: inherit;
  background: rgba(255, 255, 255, 0.18);
}
.ctl-time {
  flex: none;
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}
/* 看着细，能点的范围有 40px 高 */
.ctl-bar {
  position: relative;
  flex: 1;
  height: 40px;
  touch-action: none;
  cursor: pointer;
}
.ctl-bar::before,
.ctl-buf,
.ctl-done {
  content: '';
  position: absolute;
  top: 18px;
  left: 0;
  height: 4px;
  border-radius: 4px;
}
.ctl-bar::before {
  width: 100%;
  background: rgba(255, 255, 255, 0.25);
}
.ctl-buf {
  background: rgba(255, 255, 255, 0.35);
}
.ctl-done {
  background: var(--brand);
}
.ctl-dot {
  position: absolute;
  top: 13px;
  width: 14px;
  height: 14px;
  margin-left: -7px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
}
.ctl-spin {
  position: absolute;
  top: calc(50% - 40px);
  left: calc(50% - 40px);
  width: 80px;
  height: 80px;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.2);
  border-top-color: var(--brand);
  animation: ctl-spin 0.9s linear infinite;
  pointer-events: none;
}
@keyframes ctl-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
