<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import VodCard from '../components/VodCard.vue'
import { useSite } from '../stores/site'
import { fetchList } from '../api'
import { toast } from '../utils/toast'

const route = useRoute()
const router = useRouter()
const { load, site, sources, mainApi } = useSite()

const keyword = ref(String(route.query.wd || ''))
const input = ref(keyword.value)
const groups = ref([])
const activeIndex = ref(0)
const searching = ref(false)
const searched = ref(false)

const HISTORY_KEY = 'searchHistory'

const hotWords = computed(() => {
  const raw = site.value?.info?.hot_list || ''
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12)
})

const historyWords = ref(readHistoryWord())

function readHistoryWord() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]').slice(0, 10)
  } catch (e) {
    return []
  }
}

function pushHistoryWord(wd) {
  const list = [wd, ...readHistoryWord().filter((w) => w !== wd)].slice(0, 10)
  localStorage.setItem(HISTORY_KEY, JSON.stringify(list))
  historyWords.value = list
}

function clearHistoryWord() {
  localStorage.removeItem(HISTORY_KEY)
  historyWords.value = []
}

const activeGroup = computed(() => groups.value[activeIndex.value] || null)

function sourceTargets() {
  const list = (sources.value || []).map((s) => ({ name: s.name, api: s.api }))
  if (!list.length && mainApi.value) list.push({ name: '默认源', api: mainApi.value })
  return list
}

async function doSearch(wd) {
  const q = (wd ?? input.value).trim()
  if (!q) return toast.warn('输入点什么再搜吧')
  keyword.value = q
  input.value = q
  pushHistoryWord(q)
  router.replace({ name: 'search', query: { wd: q } })

  const targets = sourceTargets()
  if (!targets.length) return toast.error('还没有配置搜索源')

  searching.value = true
  searched.value = true
  groups.value = targets.map((t) => ({ ...t, list: [], page: 1, hasMore: true, loading: true }))

  await Promise.all(
    groups.value.map(async (g) => {
      try {
        const res = await fetchList({ apiUrl: g.api, keyword: q, page: 1 })
        const rows = Array.isArray(res.data) ? res.data : []
        g.list = rows.filter((v) => !(sources.value.find((s) => s.api === g.api)?.excludeIds || []).includes(String(v.vod_id)))
        g.hasMore = rows.length > 0
      } catch (e) {
        g.hasMore = false
      } finally {
        g.loading = false
      }
    })
  )

  searching.value = false
  const first = groups.value.findIndex((g) => g.list.length)
  activeIndex.value = first === -1 ? 0 : first
}

async function loadMore() {
  const g = activeGroup.value
  if (!g || g.loading || !g.hasMore) return
  g.loading = true
  try {
    g.page += 1
    const res = await fetchList({ apiUrl: g.api, keyword: keyword.value, page: g.page })
    const rows = Array.isArray(res.data) ? res.data : []
    if (!rows.length) g.hasMore = false
    else g.list = g.list.concat(rows)
  } catch (e) {
    g.hasMore = false
  } finally {
    g.loading = false
  }
}

onMounted(async () => {
  await load().catch(() => {})
  if (keyword.value) doSearch(keyword.value)
})

watch(
  () => route.query.wd,
  (v) => {
    const q = String(v || '')
    if (q && q !== keyword.value) {
      keyword.value = q
      input.value = q
      doSearch(q)
    }
  }
)
</script>

<template>
  <div class="page search-page">
    <form class="search-big" @submit.prevent="doSearch()">
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" stroke-linecap="round" />
      </svg>
      <input v-model="input" type="search" placeholder="搜番剧名、剧场版、角色…" autofocus />
      <button type="submit" class="btn btn-primary btn-sm" :disabled="searching">
        {{ searching ? '搜索中' : '搜索' }}
      </button>
    </form>

    <div v-if="!searched" class="hot-words">
      <div v-if="historyWords.length" class="word-block">
        <div class="word-head">
          <span>最近搜过</span>
          <button class="clear" @click="clearHistoryWord">清空</button>
        </div>
        <div class="words">
          <button v-for="w in historyWords" :key="w" class="word" @click="doSearch(w)">{{ w }}</button>
        </div>
      </div>
      <div v-if="hotWords.length" class="word-block">
        <div class="word-head"><span>大家在搜</span></div>
        <div class="words">
          <button v-for="w in hotWords" :key="w" class="word gold" @click="doSearch(w)">{{ w }}</button>
        </div>
      </div>
      <div v-if="!hotWords.length && !historyWords.length" class="empty">
        <span class="empty-title">输入番剧名开始搜索</span>
        <span>支持多资源源同时搜索</span>
      </div>
    </div>

    <template v-else>
      <div class="source-tabs" v-if="groups.length > 1">
        <button
          v-for="(g, i) in groups"
          :key="g.api"
          class="source-tab"
          :class="{ on: i === activeIndex }"
          @click="activeIndex = i"
        >
          {{ g.name }}
          <em>{{ g.list.length }}{{ g.hasMore ? '+' : '' }}</em>
        </button>
      </div>

      <div v-if="searching" class="grid">
        <div v-for="i in 12" :key="i">
          <div class="skeleton sk-poster"></div>
          <div class="skeleton sk-line" style="width: 74%"></div>
        </div>
      </div>

      <template v-else-if="activeGroup">
        <p class="result-line">
          「{{ keyword }}」在 <strong>{{ activeGroup.name }}</strong> 找到
          {{ activeGroup.list.length }} 个结果
        </p>

        <div v-if="activeGroup.list.length" class="grid">
          <VodCard v-for="v in activeGroup.list" :key="v.vod_id" :vod="v" :api="activeGroup.api" />
        </div>
        <div v-else class="empty panel">
          <span class="empty-title">这个源没搜到</span>
          <span>换个源看看，或者换个关键词</span>
        </div>

        <div v-if="activeGroup.list.length && activeGroup.hasMore" class="more-wrap">
          <button class="btn btn-ghost" :disabled="activeGroup.loading" @click="loadMore">
            {{ activeGroup.loading ? '加载中…' : '加载更多' }}
          </button>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.search-page {
  padding-top: 8px;
}
.search-big {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 52px;
  padding: 0 8px 0 18px;
  border-radius: 999px;
  background: var(--bg-soft);
  border: 1px solid var(--line);
  color: var(--ink-3);
  transition: all 0.2s;
  max-width: 720px;
  margin: 0 auto 22px;
}
.search-big:focus-within {
  background: var(--bg);
  border-color: var(--brand);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--brand) 16%, transparent);
}
.search-big input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 15px;
  color: var(--ink);
}

.hot-words {
  max-width: 720px;
  margin: 0 auto;
}
.word-block {
  margin-bottom: 22px;
}
.word-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 11px;
  font-size: 13px;
  font-weight: 800;
  color: var(--ink-2);
}
.clear {
  font-size: 12px;
  color: var(--ink-3);
}
.clear:hover {
  color: var(--brand-ink);
}
.words {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
}
.word {
  padding: 8px 15px;
  border-radius: 999px;
  font-size: 13px;
  color: var(--ink-2);
  background: var(--bg-soft);
  border: 1px solid transparent;
  transition: all 0.18s;
}
.word:hover {
  color: var(--brand-ink);
  border-color: var(--brand);
}
.word.gold {
  color: var(--brand-ink);
  background: var(--brand-soft);
}

.source-tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.source-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 15px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2);
  background: var(--bg-soft);
}
.source-tab em {
  font-style: normal;
  font-size: 11px;
  color: var(--ink-3);
}
.source-tab.on {
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: var(--shadow-brand);
}
.source-tab.on em {
  color: rgba(42, 28, 0, 0.65);
}

.result-line {
  margin: 0 0 14px;
  font-size: 13px;
  color: var(--ink-3);
}
.result-line strong {
  color: var(--ink);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
  gap: 20px 16px;
}
.more-wrap {
  display: flex;
  justify-content: center;
  margin-top: 26px;
}

@media (max-width: 768px) {
  .search-big {
    height: 46px;
    padding-left: 14px;
    margin-bottom: 16px;
  }
  .search-big input {
    font-size: 14px;
  }
  .grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px 10px;
  }
}
</style>
