<script setup>
/**
 * 视频文件自带的字幕，由页面画在画面下方正中
 * ------------------------------------------------------------
 * 这种字幕本来由浏览器画。夸克转码出来的没写显示区域，iPhone 会把它挤到右下角。
 * 选哪种语言、开还是关，仍然按浏览器自己的设置和菜单来。
 * 系统全屏、画中画里页面画不上去，就让浏览器画，只把位置改到正中。
 */
import { onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({ video: { type: Object, default: null } })

const PROVE = 20 // 接手后播了这么多秒还没收到下一句，可能是浏览器不再给了，还给它画
const text = ref('')
let track = null // 正在用的字幕
let ours = false // 是不是由页面在画
let first = null // 接手时那一句；收到别的句子才算浏览器还在给
let firstAt = 0
let banned = false // 试过不行，以后都让浏览器画
let stop = null

const active = () => [...(track.activeCues || [])].filter((c) => typeof c.text === 'string')
const inSystemPlayer = (v) =>
  !!v.webkitDisplayingFullscreen ||
  !['inline', undefined].includes(v.webkitPresentationMode) ||
  document.fullscreenElement === v

/** 让浏览器画，位置改到下方正中 */
function byBrowser() {
  ours = false
  text.value = ''
  if (track.mode === 'hidden') track.mode = 'showing'
  for (const c of active()) {
    try {
      Object.assign(c, { align: 'center', position: 'auto', size: 100, line: 'auto' })
    } catch (e) {
      return // 不让改就算了
    }
  }
}

function onCue() {
  const cues = active()
  if (banned || inSystemPlayer(props.video)) return byBrowser()
  if (!ours) {
    if (!cues.length) return
    ours = true
    first = cues[0]
    firstAt = props.video.currentTime
    track.mode = 'hidden'
  } else if (first && cues.length && cues[0] !== first) first = null
  text.value = cues
    .map((c) => c.text.replace(/<[^>]*>/g, '').trim())
    .filter(Boolean)
    .join('\n')
}

/** 换了语言、关了字幕、换了视频 */
function onTracks() {
  const list = [...props.video.textTracks]
  const now =
    list.find((t) => t.mode === 'showing' && ['subtitles', 'captions'].includes(t.kind)) ||
    (ours && list.includes(track) && track.mode === 'hidden' ? track : null)
  if (now === track) {
    if (ours && track?.mode === 'showing') track.mode = 'hidden'
    return
  }
  track?.removeEventListener('cuechange', onCue)
  if (ours && track.mode === 'hidden') track.mode = 'disabled'
  track = now
  ours = false
  text.value = ''
  if (!track) return
  track.addEventListener('cuechange', onCue)
  onCue()
}

function onTime() {
  if (!ours || !first) return
  const played = props.video.currentTime - firstAt
  if (played < 0 || played > PROVE * 3) firstAt = props.video.currentTime // 拖动过，重新算
  else if (played > PROVE) {
    banned = true
    byBrowser()
  }
}

const onScreen = () => ours && inSystemPlayer(props.video) && byBrowser()

watch(
  () => props.video,
  (v) => {
    stop?.()
    stop = null
    if (!v?.textTracks?.addEventListener) return
    const heard = [
      ...['addtrack', 'removetrack', 'change'].map((n) => [v.textTracks, n, onTracks]),
      ...['webkitbeginfullscreen', 'webkitpresentationmodechanged', 'fullscreenchange'].map((n) => [v, n, onScreen]),
      [v, 'timeupdate', onTime]
    ]
    for (const [target, name, fn] of heard) target.addEventListener(name, fn)
    stop = () => {
      for (const [target, name, fn] of heard) target.removeEventListener(name, fn)
      if (!track) return
      track.removeEventListener('cuechange', onCue)
      if (ours) byBrowser()
      track = null
    }
    onTracks()
  },
  { immediate: true }
)
onBeforeUnmount(() => stop?.())
</script>

<template>
  <div class="subtitle">
    <span v-if="text">{{ text }}</span>
  </div>
</template>

<style scoped>
.subtitle {
  position: absolute;
  inset: 0 5% 7%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  pointer-events: none;
  container-type: inline-size;
  transition: bottom 0.2s;
}
/* 控制条出来时往上让一让 */
.ctl.shown ~ .subtitle {
  bottom: calc(66px + var(--safe-b));
}
.subtitle span {
  padding: 2px 10px 3px;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 16px;
  font-size: clamp(15px, 3.1cqw, 44px);
  line-height: 1.4;
  text-align: center;
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>
