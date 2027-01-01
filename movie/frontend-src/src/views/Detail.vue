<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import VodCard from '../components/VodCard.vue'
import { useSite } from '../stores/site'
import { useUser } from '../stores/user'
import { fetchDetail, fetchList, preparePlayUrl, encodeApiUrl, decodeApiUrl } from '../api'
import { hasLongNames, parsePlayUrl, cleanText, typeOf, yearOf, areaOf, remarkBadge, sameVod, historyVersion } from '../utils/data'
import { lastWatched, positionOf, clock } from '../utils/progress'
import { poster } from '../utils/poster'
import { prepareHls } from '../utils/hls'
import { toast } from '../utils/toast'

const route = useRoute()
const router = useRouter()
const { load, sources, mainApi, parsersOf } = useSite()
const { isLoggedIn, isVip, openAuth } = useUser()

const vod = ref(null)
const loading = ref(true)
const failed = ref(false)
const activeSource = ref('')
const switching = ref('')
const activeLine = ref(0)
const showAllDesc = ref(false)
const related = ref([])
const favorites = ref(readFav())

function readFav() {
  try {
    return JSON.parse(localStorage.getItem('anime-favorites') || '[]')
  } catch (e) {
    return []
  }
}

const vodId = computed(() => route.params.id)
const lines = computed(() => parsePlayUrl(vod.value?.vod_play_url))
const currentEpisodes = computed(() => lines.value[activeLine.value]?.episodes || [])

const currentKey = computed(() => ({ vod_id: vodId.value, api: activeSource.value }))
const isFav = computed(() => favorites.value.some((f) => sameVod(f, currentKey.value)))

/** 上次看到的地方；没看过为 null */
const last = computed(() => (historyVersion.value, lastWatched(currentKey.value)))
/** 点「播放」会打开的那一集 */
const resumeEp = computed(() => Math.min(last.value?.ep || 0, Math.max(0, currentEpisodes.value.length - 1)))
const playText = computed(() => {
  if (!last.value || !currentEpisodes.value.length) return '立即播放'
  const { position } = positionOf(currentKey.value, resumeEp.value)
  return `继续播放 ${currentEpisodes.value[resumeEp.value].name}${position ? ' ' + clock(position) : ''}`
})

const metaTags = computed(() => {
  if (!vod.value) return []
  return [
    yearOf(vod.value),
    areaOf(vod.value),
    typeOf(vod.value),
    vod.value.vod_lang,
    remarkBadge(vod.value)
  ].filter(Boolean)
})

/** 当前账号还不能看 */
const locked = computed(() => !!vod.value?.vip_locked)

function unlock() {
  if (isLoggedIn.value) router.push('/invite')
  else openAuth('login')
}

const synopsis = computed(() => cleanText(vod.value?.vod_content || vod.value?.vod_blurb || ''))

const score = computed(() => {
  const s = Number(vod.value?.vod_score)
  return Number.isFinite(s) && s > 0 ? s.toFixed(1) : ''
})

function sourceList() {
  const list = (sources.value || []).map((s) => ({ name: s.name, api: s.api }))
  const fromQuery = decodeApiUrl(route.query.api)
  if (fromQuery && !list.some((s) => s.api === fromQuery)) {
    list.unshift({ name: '当前源', api: fromQuery })
  }
  if (!list.length && (mainApi.value || fromQuery)) {
    list.push({ name: '默认源', api: fromQuery || mainApi.value })
  }
  return list
}

let loadSeq = 0

async function loadDetail() {
  const seq = ++loadSeq
  loading.value = true
  failed.value = false
  vod.value = null
  related.value = []
  try {
    const res = await fetchDetail({ apiUrl: activeSource.value, ids: vodId.value })
    if (seq !== loadSeq) return
    if (res.success && res.data) {
      vod.value = res.data
      loadRelated(res.data, seq)
      if (!res.data.vip_locked) prepare()
    } else {
      failed.value = true
      if (res.message) toast.error(res.message)
    }
  } catch (e) {
    if (seq !== loadSeq) return
    failed.value = true
    toast.error('详情加载失败，请稍后再试')
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

/** 能看的人多半会点播放：先下好播放组件，取好要看的那一集的地址 */
function prepare() {
  if (lines.value[last.value?.line]) activeLine.value = last.value.line
  prepareHls()
  preparePlayUrl(parsersOf(activeSource.value), currentEpisodes.value[resumeEp.value]?.url)
}

async function loadRelated(data, seq) {
  try {
    const res = await fetchList({ apiUrl: activeSource.value, type: data.type_id, page: 1 })
    if (seq !== loadSeq) return
    const rows = Array.isArray(res.data) ? res.data : []
    related.value = rows.filter((v) => String(v.vod_id) !== String(data.vod_id)).slice(0, 6)
  } catch (e) {
    /* 相关推荐失败静默 */
  }
}

const plainName = (s) => cleanText(s).replace(/\s+/g, '').toLowerCase()

/** 各采集源的影片 ID 互不相干，换源要按片名去新源里找到对应的那部 */
async function switchSource(src) {
  if (src.api === activeSource.value || switching.value) return
  const name = vod.value?.vod_name || ''
  switching.value = src.api
  try {
    const res = await fetchList({ apiUrl: src.api, keyword: name })
    if (route.name !== 'detail') return
    const rows = Array.isArray(res.data) ? res.data : []
    const hit = rows.find((v) => plainName(v.vod_name) === plainName(name))
    if (!hit) return toast.warn(`「${src.name}」里没有找到这部`)
    router.replace({ name: 'detail', params: { id: hit.vod_id }, query: { api: encodeApiUrl(src.api) } })
  } catch (e) {
    toast.error('换源失败，请稍后再试')
  } finally {
    switching.value = ''
  }
}

function play(epIndex = 0) {
  if (locked.value) return unlock()
  if (!lines.value.length) return toast.warn('这部还没有可播放的剧集')
  router.push({
    name: 'play',
    params: { id: vodId.value },
    query: {
      api: encodeApiUrl(activeSource.value),
      line: activeLine.value,
      ep: epIndex
    }
  })
}

function toggleFav() {
  const item = {
    vod_id: vodId.value,
    vod_name: vod.value?.vod_name,
    vod_pic: vod.value?.vod_pic,
    api: activeSource.value
  }
  if (isFav.value) {
    favorites.value = favorites.value.filter((f) => !sameVod(f, currentKey.value))
    toast.success('已取消收藏')
  } else {
    favorites.value = [item, ...favorites.value].slice(0, 100)
    toast.success('已加入收藏')
  }
  localStorage.setItem('anime-favorites', JSON.stringify(favorites.value))
}

function share() {
  const url = location.href
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(url).then(
      () => toast.success('链接已复制'),
      () => toast.warn('复制失败，请手动复制地址栏')
    )
  } else {
    toast.warn('请手动复制地址栏链接')
  }
}

onMounted(async () => {
  await load().catch(() => {})
  openFromRoute()
})

/** 以链接里的采集源为准，没带才用第一个源 */
function openFromRoute() {
  activeSource.value = decodeApiUrl(route.query.api) || sourceList()[0]?.api || ''
  activeLine.value = 0
  loadDetail()
}

watch(
  () => [route.name, route.params.id, decodeApiUrl(route.query.api)].join('|'),
  () => {
    if (route.name === 'detail') openFromRoute()
  }
)

// 有观看权限后重新取一次，拿到播放地址
watch(isVip, () => {
  if (route.name === 'detail' && locked.value) loadDetail()
})
</script>

<template>
  <div class="detail">
    <div class="hero-bg" v-if="vod?.vod_pic">
      <img v-bind="poster(vod.vod_pic)" alt="" />
      <span class="veil"></span>
    </div>

    <div class="page inner">
      <div v-if="loading" class="loading-wrap">
        <div class="skeleton poster-sk"></div>
        <div class="sk-body">
          <div class="skeleton" style="height: 26px; width: 42%; border-radius: 8px"></div>
          <div class="skeleton" style="height: 14px; width: 68%; margin-top: 14px; border-radius: 7px"></div>
          <div class="skeleton" style="height: 14px; width: 54%; margin-top: 10px; border-radius: 7px"></div>
          <div class="skeleton" style="height: 84px; width: 100%; margin-top: 20px; border-radius: 12px"></div>
        </div>
      </div>

      <div v-else-if="failed || !vod" class="empty panel">
        <span class="empty-title">这部片子暂时取不到</span>
        <span>采集源响应不稳定，点一下重新加载通常就好</span>
        <button class="btn btn-ghost btn-sm" style="margin-top: 8px" @click="loadDetail">重新加载</button>
      </div>

      <template v-else>
        <section class="head">
          <div class="poster">
            <img v-if="vod.vod_pic" v-bind="poster(vod.vod_pic)" :alt="vod.vod_name" />
            <div v-else class="poster-fallback"></div>
            <span v-if="score" class="score">{{ score }}</span>
          </div>

          <div class="meta">
            <h1 class="name">{{ vod.vod_name }}</h1>
            <p v-if="vod.vod_sub" class="alias ellipsis">{{ cleanText(vod.vod_sub) }}</p>

            <div class="tags">
              <span v-for="t in metaTags" :key="t" class="tag">{{ t }}</span>
            </div>

            <dl class="facts">
              <div v-if="vod.vod_director">
                <dt>导演</dt>
                <dd>{{ cleanText(vod.vod_director) }}</dd>
              </div>
              <div v-if="vod.vod_actor">
                <dt>声优</dt>
                <dd class="clamp-2">{{ cleanText(vod.vod_actor) }}</dd>
              </div>
              <div v-if="vod.vod_pubdate">
                <dt>上映</dt>
                <dd>{{ vod.vod_pubdate }}</dd>
              </div>
              <div v-if="vod.vod_remarks">
                <dt>状态</dt>
                <dd class="status">{{ vod.vod_remarks }}</dd>
              </div>
            </dl>

            <div class="actions">
              <button class="btn btn-primary" @click="play(resumeEp)">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                  <path d="M8 5.5v13l11-6.5-11-6.5Z" />
                </svg>
                {{ !locked ? playText : isLoggedIn ? '填写邀请码观看' : '登录后观看' }}
              </button>
              <button class="btn btn-ghost" @click="toggleFav">
                <svg viewBox="0 0 24 24" width="16" height="16" :fill="isFav ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.8">
                  <path d="M12 20s-7.2-4.5-7.2-9.6A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.2 3c0 5.1-7.2 9.6-7.2 9.6Z" stroke-linejoin="round" />
                </svg>
                {{ isFav ? '已收藏' : '收藏' }}
              </button>
              <button class="btn btn-line" @click="share">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8">
                  <circle cx="17" cy="6" r="2.6" />
                  <circle cx="6.5" cy="12" r="2.6" />
                  <circle cx="17" cy="18" r="2.6" />
                  <path d="m8.8 10.7 5.5-3.2M8.8 13.3l5.5 3.2" stroke-linecap="round" />
                </svg>
                分享
              </button>
            </div>

            <p v-if="synopsis" class="desc" :class="{ open: showAllDesc }">
              {{ synopsis }}
            </p>
            <button v-if="synopsis.length > 90" class="toggle-desc" @click="showAllDesc = !showAllDesc">
              {{ showAllDesc ? '收起' : '展开全部' }}
            </button>
          </div>
        </section>

        <section class="section play-block">
          <div class="section-head">
            <div>
              <h2 class="section-title">选集播放</h2>
              <p class="section-sub">
                共 {{ currentEpisodes.length }} 集 · 点一集开始看
              </p>
            </div>
          </div>

          <div v-if="locked" class="vip-lock">
            <div>
              <strong>{{ isLoggedIn ? '还差一个邀请码' : '登录后观看' }}</strong>
              <span>{{ isLoggedIn ? '填写后永久能看全部影片' : '没有账号请先注册' }}</span>
            </div>
            <div class="lock-btns">
              <button class="btn btn-primary btn-sm" @click="unlock">{{ isLoggedIn ? '填写邀请码' : '登录' }}</button>
              <button v-if="!isLoggedIn" class="btn btn-ghost btn-sm" @click="openAuth('register')">注册</button>
            </div>
          </div>

          <div v-if="sourceList().length > 1" class="source-tabs">
            <button
              v-for="s in sourceList()"
              :key="s.api"
              class="source-tab"
              :class="{ on: s.api === activeSource }"
              :disabled="!!switching"
              @click="switchSource(s)"
            >
              {{ switching === s.api ? '查找中…' : s.name }}
            </button>
          </div>

          <div v-if="lines.length > 1" class="line-tabs">
            <button
              v-for="(l, li) in lines"
              :key="l.index"
              class="line-tab"
              :class="{ on: li === activeLine }"
              @click="activeLine = li"
            >
              {{ l.name }}<em>{{ l.episodes.length }}集</em>
            </button>
          </div>

          <div v-if="currentEpisodes.length" class="episodes" :class="{ wide: hasLongNames(currentEpisodes) }">
            <button
              v-for="(ep, i) in currentEpisodes"
              :key="ep.name + i"
              class="ep"
              :class="{ locked, last: last && !locked && i === resumeEp }"
              @click="play(i)"
            >
              <svg v-if="locked" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2">
                <rect x="5" y="11" width="14" height="9" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </svg>
              {{ ep.name }}
            </button>
          </div>
          <div v-else class="empty">
            <span class="empty-title">还没有播放地址</span>
            <span>换个资源源试试</span>
          </div>
        </section>

        <section class="section" v-if="related.length">
          <div class="section-head">
            <h2 class="section-title">你可能还喜欢</h2>
          </div>
          <div class="grid">
            <VodCard v-for="v in related" :key="v.vod_id" :vod="v" :api="activeSource" />
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.detail {
  position: relative;
  padding-bottom: 20px;
}
.hero-bg {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 420px;
  overflow: hidden;
  z-index: 0;
}
.hero-bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(42px) saturate(1.25);
  transform: scale(1.12);
  opacity: 0.5;
}
.veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, color-mix(in srgb, var(--bg) 40%, transparent), var(--bg) 88%);
}
.inner {
  position: relative;
  z-index: 1;
  padding-top: 26px;
}

.loading-wrap {
  display: flex;
  gap: 26px;
}
.poster-sk {
  width: 218px;
  flex: 0 0 218px;
  height: 318px;
  border-radius: var(--radius-l);
}
.sk-body {
  flex: 1;
  padding-top: 8px;
}

.head {
  display: flex;
  gap: 26px;
  align-items: flex-start;
}
.poster {
  position: relative;
  flex: 0 0 218px;
  width: 218px;
  aspect-ratio: 2 / 3;
  border-radius: var(--radius-l);
  overflow: hidden;
  box-shadow: var(--shadow-2);
  background: var(--bg-soft);
}
.poster img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.poster-fallback {
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, #2b2d36, #1b1c22);
}
.score {
  position: absolute;
  right: 10px;
  top: 10px;
  padding: 4px 9px;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 900;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: 0 6px 16px rgba(253, 184, 51, 0.4);
}

.meta {
  flex: 1;
  min-width: 0;
}
.name {
  margin: 0 0 6px;
  font-size: clamp(22px, 3vw, 32px);
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: 0.3px;
}
.alias {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--ink-3);
}
.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-bottom: 16px;
}
.tag {
  padding: 5px 11px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-2);
  background: var(--bg-soft);
  border: 1px solid var(--line);
}
.tag:first-child {
  color: var(--brand-ink);
  background: var(--brand-soft);
  border-color: transparent;
}

.facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
  gap: 8px 22px;
  margin: 0 0 18px;
}
.facts > div {
  display: flex;
  gap: 8px;
  font-size: 13px;
  line-height: 1.6;
  min-width: 0;
}
.facts dt {
  flex: 0 0 auto;
  color: var(--ink-3);
}
.facts dd {
  margin: 0;
  color: var(--ink-2);
  min-width: 0;
}
.facts dd.status {
  color: var(--brand-ink);
  font-weight: 700;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 18px;
}

.desc {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--ink-2);
  max-width: 780px;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.desc.open {
  -webkit-line-clamp: unset;
  display: block;
}
.toggle-desc {
  margin-top: 6px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--brand-ink);
}

.play-block {
  padding: 20px;
  border-radius: var(--radius-l);
  background: var(--bg-elev);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-1);
}

.source-tabs,
.line-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.source-tab {
  padding: 8px 16px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2);
  background: var(--bg-soft);
  transition: all 0.18s;
}
.source-tab.on {
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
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
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 9px;
  max-height: 268px;
  overflow-y: auto;
  padding: 2px;
}
.ep {
  padding: 10px 8px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-2);
  background: var(--bg-soft);
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: all 0.16s;
}
.ep.last {
  color: var(--brand-ink);
  background: var(--brand-soft);
}
.ep.locked {
  color: var(--ink-3);
}
.ep.locked svg {
  vertical-align: -1px;
}
.vip-lock {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-size: 13px;
}
.lock-btns {
  display: flex;
  gap: 8px;
  flex: none;
}
.vip-lock strong {
  display: block;
  margin-bottom: 2px;
  font-size: 14.5px;
}
.episodes.wide {
  grid-template-columns: repeat(auto-fill, minmax(124px, 1fr));
}
.wide .ep {
  white-space: normal;
  overflow-wrap: anywhere;
}
.ep:hover {
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  transform: translateY(-1px);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
  gap: 20px 16px;
}

@media (max-width: 768px) {
  .hero-bg {
    height: 280px;
  }
  .inner {
    padding-top: 12px;
  }
  .head {
    gap: 14px;
  }
  .poster {
    flex: 0 0 118px;
    width: 118px;
    border-radius: 14px;
  }
  .name {
    font-size: 19px;
  }
  .tags {
    gap: 5px;
    margin-bottom: 12px;
  }
  .tag {
    padding: 4px 8px;
    font-size: 11.5px;
  }
  .facts {
    grid-template-columns: 1fr;
    gap: 4px;
    margin-bottom: 14px;
  }
  .facts > div:nth-child(n + 4) {
    display: none;
  }
  .actions {
    gap: 8px;
  }
  .actions .btn {
    padding: 9px 15px;
    font-size: 13px;
  }
  .desc {
    font-size: 12.5px;
    -webkit-line-clamp: 2;
  }
  .play-block {
    padding: 14px;
  }
  .episodes {
    grid-template-columns: repeat(auto-fill, minmax(78px, 1fr));
    max-height: 220px;
  }
  .grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px 10px;
  }
  .loading-wrap {
    gap: 14px;
  }
  .poster-sk {
    width: 118px;
    flex: 0 0 118px;
    height: 176px;
  }
}
</style>
