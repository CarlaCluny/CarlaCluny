<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import HeroCarousel from '../components/HeroCarousel.vue'
import VodCard from '../components/VodCard.vue'
import { useSite } from '../stores/site'
import { fetchList, encodeApiUrl } from '../api'
import { OWN_SOURCE, remarkBadge, cleanText } from '../utils/data'
import { poster } from '../utils/poster'
import { toast } from '../utils/toast'

const router = useRouter()
const route = useRoute()
const { site, load, carousel, categories, mainApi, apiOf, ownTitle, notice } = useSite()

const activeType = ref('')
const activeName = ref('')
const list = ref([])
const loading = ref(false)
const page = ref(1)
const noMore = ref(false)
const secondRow = ref([])
const secondName = ref('')
const ownRow = ref([])
/** 当前分类的影片来自哪个源 */
const listApi = computed(() => apiOf(activeType.value))

const PAGE_SIZE_HINT = 24

const slides = computed(() => {
  if (carousel.value.length) return carousel.value
  return list.value.slice(0, 5).map((v) => ({
    name: v.vod_name,
    info: cleanText(v.vod_blurb).slice(0, 120),
    img: v.vod_pic,
    url: `${location.origin}${location.pathname}#/detail/${v.vod_id || v.id}?api=${encodeApiUrl(listApi.value)}`
  }))
})

const weekHits = (v) => Number(v.vod_hits_week) || 0
/** 采集源给了周播放量才排热播榜，没给就只当推荐位，不标名次 */
const hasRank = computed(() => list.value.some((v) => weekHits(v) > 0))
const hotPicks = computed(() =>
  hasRank.value
    ? [...list.value].sort((a, b) => weekHits(b) - weekHits(a)).slice(0, 4)
    : list.value.slice(1, 5)
)

let loadSeq = 0

async function loadPage(reset = false) {
  if (!listApi.value) return
  // 换分类时不等上一个加载完，旧结果作废
  if (loading.value && !reset) return
  const seq = ++loadSeq
  if (reset) {
    page.value = 1
    noMore.value = false
    list.value = []
  }
  if (noMore.value) return
  loading.value = true
  try {
    const res = await fetchList({ apiUrl: listApi.value, type: activeType.value, page: page.value })
    if (seq !== loadSeq) return
    if (!res.success) throw new Error(res.message)
    const rows = Array.isArray(res.data) ? res.data : []
    if (!rows.length) {
      noMore.value = true
    } else {
      const seen = new Set(list.value.map((v) => String(v.vod_id || v.id)))
      list.value = list.value.concat(rows.filter((v) => !seen.has(String(v.vod_id || v.id))))
      page.value += 1
    }
  } catch (e) {
    if (seq !== loadSeq) return
    toast.error('列表加载失败，请再试一次')
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

async function loadSecondRow() {
  const cat = (categories.value || []).find((c) => c.type !== activeType.value && c.type !== OWN_SOURCE)
  if (!cat || !mainApi.value) return
  try {
    const res = await fetchList({ apiUrl: mainApi.value, type: cat.type, page: 1 })
    const rows = Array.isArray(res.data) ? res.data : []
    secondName.value = cat.name
    secondRow.value = rows.slice(0, 12)
  } catch (e) {
    /* 次要板块失败静默 */
  }
}

async function loadOwnRow() {
  if (!ownTitle.value) return
  const res = await fetchList({ apiUrl: OWN_SOURCE }).catch(() => null)
  ownRow.value = (res?.data || []).slice(0, 12)
}

function pickCategory(cat, force = false) {
  if (!cat) return
  if (!force && String(cat.type) === String(activeType.value)) return
  activeType.value = cat.type || ''
  activeName.value = cat.name || ''
  loadPage(true)
}

function openDetail(vod) {
  router.push({
    name: 'detail',
    params: { id: vod.vod_id || vod.id },
    query: { api: encodeApiUrl(listApi.value) }
  })
}

function goAll() {
  router.push({ name: 'list', query: activeType.value ? { type: activeType.value, name: activeName.value } : {} })
}

onMounted(async () => {
  try {
    await load()
  } catch (e) {
    toast.error('站点信息加载失败，请刷新重试')
    return
  }
  const first = categories.value[0]
  if (first && first.type !== OWN_SOURCE) {
    pickCategory(first, true)
  } else {
    loadPage(true)
  }
  loadSecondRow()
  loadOwnRow()
})

watch(
  () => mainApi.value,
  (v) => {
    if (v && !list.value.length) loadPage(true)
  }
)
</script>

<template>
  <div class="page home">
    <p v-if="notice" class="notice">
      <span class="notice-tag">公告</span>
      <span class="clamp-2">{{ notice }}</span>
    </p>

    <section class="top">
      <HeroCarousel :slides="slides" />

      <aside class="side" v-if="hotPicks.length">
        <div class="side-head">
          <h3>{{ hasRank ? '本周热播' : '推荐追番' }}</h3>
          <span class="muted">{{ activeName || '精选' }}</span>
        </div>
        <button v-for="(v, i) in hotPicks" :key="v.vod_id || i" class="mini" @click="openDetail(v)">
          <span v-if="hasRank" class="rank" :class="'r' + i">{{ i + 1 }}</span>
          <span class="mini-poster">
            <img v-if="v.vod_pic" v-bind="poster(v.vod_pic)" alt="" loading="lazy" decoding="async" />
          </span>
          <span class="mini-body">
            <strong class="ellipsis">{{ v.vod_name }}</strong>
            <em class="ellipsis">{{ remarkBadge(v) || v.type_name || '热播中' }}</em>
          </span>
        </button>
      </aside>
    </section>

    <section class="section" v-if="ownRow.length && activeType !== OWN_SOURCE">
      <div class="section-head">
        <h2 class="section-title">{{ ownTitle }}</h2>
        <button class="section-more" @click="router.push({ name: 'list', query: { type: OWN_SOURCE, name: ownTitle } })">
          更多
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m9 6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
      <div class="row">
        <VodCard v-for="v in ownRow" :key="'own' + v.vod_id" :vod="v" :api="OWN_SOURCE" />
      </div>
    </section>

    <div class="chips" v-if="categories.length">
      <button
        v-for="cat in categories"
        :key="cat.type"
        class="chip"
        :class="{ active: String(cat.type) === String(activeType) }"
        @click="pickCategory(cat)"
      >
        {{ cat.name }}
      </button>
    </div>

    <section class="section">
      <div class="section-head">
        <div>
          <h2 class="section-title">最近更新</h2>
          <p class="section-sub">每日跟进最新剧集，点开即看</p>
        </div>
        <button class="section-more" @click="goAll">
          查看全部
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m9 6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>

      <div v-if="!list.length && loading" class="grid">
        <div v-for="i in 12" :key="i">
          <div class="skeleton sk-poster"></div>
          <div class="skeleton sk-line" style="width: 78%"></div>
          <div class="skeleton sk-line" style="width: 46%; height: 10px"></div>
        </div>
      </div>

      <div v-else-if="!list.length" class="empty panel">
        <span class="empty-title">还没有拿到内容</span>
        <span>{{ mainApi ? '采集源响应不稳定，点一下重新加载' : '站长还没有配置采集接口' }}</span>
        <button v-if="mainApi" class="btn btn-ghost btn-sm" style="margin-top: 8px" @click="loadPage(true)">重新加载</button>
      </div>

      <div v-else class="grid">
        <VodCard v-for="v in list" :key="v.vod_id || v.vod_name" :vod="v" :api="listApi" />
      </div>

      <div v-if="list.length" class="more-wrap">
        <button v-if="!noMore" class="btn btn-primary" :disabled="loading" @click="loadPage()">
          {{ loading ? '加载中…' : '加载更多' }}
        </button>
        <span v-else class="muted">— 已经到底啦 —</span>
      </div>
    </section>

    <section class="section" v-if="secondRow.length">
      <div class="section-head">
        <div>
          <h2 class="section-title">{{ secondName }}精选</h2>
          <p class="section-sub">换个口味继续刷</p>
        </div>
        <button
          class="section-more"
          @click="router.push({ name: 'list', query: { type: categories.find((c) => c.name === secondName)?.type, name: secondName } })"
        >
          更多
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m9 6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
      <div class="row">
        <VodCard v-for="v in secondRow" :key="'b' + (v.vod_id || v.vod_name)" :vod="v" :api="mainApi" />
      </div>
    </section>
  </div>
</template>

<style scoped>
.home {
  padding-bottom: 10px;
}

.notice {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin: 0 0 14px;
  padding: 11px 14px;
  border-radius: 12px;
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-size: 13px;
  line-height: 1.6;
}
.notice-tag {
  flex: 0 0 auto;
  padding: 1px 7px;
  border-radius: 6px;
  font-size: 11px;
  font-weight: 800;
  color: #2a1c00;
  background: var(--brand);
}

.top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 306px;
  gap: 16px;
  align-items: stretch;
}
.side {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px;
  border-radius: var(--radius-l);
  background: var(--bg-soft);
  border: 1px solid var(--line);
}
.side-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 0 4px 6px;
}
.side-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 900;
}
.side-head span {
  font-size: 11.5px;
}
.mini {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px;
  border-radius: 12px;
  text-align: left;
  transition: background 0.18s;
  min-width: 0;
}
.mini:hover {
  background: var(--bg-elev);
}
.rank {
  flex: 0 0 18px;
  font-size: 13px;
  font-weight: 900;
  font-style: italic;
  color: var(--ink-3);
  text-align: center;
}
.rank.r0 {
  color: #f5a81c;
}
.rank.r1 {
  color: #9aa4b2;
}
.rank.r2 {
  color: #c98a5b;
}
.mini-poster {
  flex: 0 0 42px;
  width: 42px;
  height: 56px;
  border-radius: 8px;
  overflow: hidden;
  background: var(--bg);
}
.mini-poster img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.mini-body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.mini-body strong {
  font-size: 13.5px;
  font-weight: 700;
}
.mini-body em {
  font-style: normal;
  font-size: 11.5px;
  color: var(--brand-ink);
}

.chips {
  margin-top: 18px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
  gap: 20px 16px;
}

.row {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 158px;
  gap: 16px;
  overflow-x: auto;
  padding-bottom: 8px;
  scroll-snap-type: x proximity;
}
.row > * {
  scroll-snap-align: start;
}
.row::-webkit-scrollbar {
  height: 6px;
}

.more-wrap {
  display: flex;
  justify-content: center;
  margin-top: 26px;
  font-size: 13px;
}

@media (max-width: 1080px) {
  .top {
    grid-template-columns: minmax(0, 1fr) 260px;
  }
}

@media (max-width: 900px) {
  .top {
    grid-template-columns: minmax(0, 1fr);
  }
  .side {
    display: none;
  }
}

@media (max-width: 768px) {
  .grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px 10px;
  }
  .row {
    grid-auto-columns: 116px;
    gap: 12px;
  }
  .more-wrap {
    margin-top: 20px;
  }
}
</style>
