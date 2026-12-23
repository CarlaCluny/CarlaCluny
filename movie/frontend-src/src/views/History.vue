<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useUser } from '../stores/user'
import { authApi, encodeApiUrl, decodeApiUrl } from '../api'
import { readHistory, removeHistory, clearHistory, timeAgo } from '../utils/data'
import { toast } from '../utils/toast'

const router = useRouter()
const { isLoggedIn, fetchProfile } = useUser()

const list = ref([])
const loading = ref(true)

const count = computed(() => list.value.length)

function normalize(items) {
  if (!Array.isArray(items)) return []
  return items
    .filter((it) => it && (it.vod_id || it.id))
    .map((it) => ({
      vod_id: it.vod_id || it.id,
      vod_name: it.vod_name || it.name || '未命名',
      vod_pic: it.vod_pic || it.pic || '',
      api: it.api || decodeApiUrl(it.apiCode) || '',
      lastEpisode: it.lastEpisode || (it.episodeIndex !== undefined ? `第${Number(it.episodeIndex) + 1}集` : ''),
      lineIndex: it.lineIndex || 0,
      episodeIndex: it.episodeIndex || 0,
      updatedAt: it.updatedAt || 0
    }))
}

async function loadAll() {
  loading.value = true
  let local = normalize(readHistory())
  if (isLoggedIn.value) {
    try {
      await fetchProfile()
      const res = await authApi.getHistory()
      const server = normalize(res.data?.data || [])
      if (server.length) {
        const map = new Map()
        ;[...server, ...local].forEach((it) => {
          const key = String(it.vod_id)
          const old = map.get(key)
          if (!old || (it.updatedAt || 0) > (old.updatedAt || 0)) map.set(key, it)
        })
        local = [...map.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        localStorage.setItem('watchHistory', JSON.stringify(local))
      }
    } catch (e) {
      /* 云端同步失败用本地 */
    }
  }
  list.value = local
  loading.value = false
}

async function removeOne(item) {
  const next = removeHistory(item.vod_id)
  list.value = normalize(next)
  if (isLoggedIn.value) {
    try {
      await authApi.putHistory(list.value)
    } catch (e) {
      /* ignore */
    }
  }
  toast.success('已删除这条记录')
}

async function clearAll() {
  if (!list.value.length) return
  clearHistory()
  list.value = []
  if (isLoggedIn.value) {
    try {
      await authApi.putHistory([])
    } catch (e) {
      /* ignore */
    }
  }
  toast.success('观看记录已清空')
}

function resume(item) {
  router.push({
    name: 'play',
    params: { id: item.vod_id },
    query: {
      api: encodeApiUrl(item.api || ''),
      line: item.lineIndex || 0,
      ep: item.episodeIndex || 0
    }
  })
}

function detail(item) {
  router.push({ name: 'detail', params: { id: item.vod_id }, query: { api: encodeApiUrl(item.api || '') } })
}

onMounted(loadAll)
</script>

<template>
  <div class="page history-page">
    <header class="head">
      <div>
        <h1 class="title">观看记录</h1>
        <p class="sub">{{ count ? `最近看了 ${count} 部` : '看过的番会自动出现在这里' }}</p>
      </div>
      <button v-if="count" class="clear-btn" @click="clearAll">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        清空
      </button>
    </header>

    <div v-if="loading" class="rows">
      <div v-for="i in 4" :key="i" class="row skeleton-row">
        <div class="skeleton row-poster"></div>
        <div class="row-body">
          <div class="skeleton" style="height: 15px; width: 42%; border-radius: 7px"></div>
          <div class="skeleton" style="height: 12px; width: 26%; margin-top: 10px; border-radius: 6px"></div>
        </div>
      </div>
    </div>

    <div v-else-if="!count" class="empty panel">
      <svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.5">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" stroke-linecap="round" />
      </svg>
      <span class="empty-title">还没有观看记录</span>
      <span>随便点开一部看两分钟，这里就会记住进度</span>
      <router-link to="/" class="btn btn-primary btn-sm" style="margin-top: 6px">去逛逛</router-link>
    </div>

    <div v-else class="rows">
      <article v-for="item in list" :key="item.vod_id" class="row" @click="resume(item)">
        <div class="row-poster">
          <img v-if="item.vod_pic" :src="item.vod_pic" :alt="item.vod_name" loading="lazy" />
        </div>
        <div class="row-body">
          <h3 class="row-name ellipsis">{{ item.vod_name }}</h3>
          <p class="row-meta">
            <span v-if="item.lastEpisode" class="ep-chip">{{ item.lastEpisode }}</span>
            <span class="muted">{{ timeAgo(item.updatedAt) }}</span>
          </p>
          <div class="row-actions">
            <button class="btn btn-primary btn-sm" @click.stop="resume(item)">继续观看</button>
            <button class="btn btn-line btn-sm" @click.stop="detail(item)">详情</button>
          </div>
        </div>
        <button class="del" @click.stop="removeOne(item)" aria-label="删除">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m6 6 12 12M18 6 6 18" stroke-linecap="round" />
          </svg>
        </button>
      </article>
    </div>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin: 6px 0 18px;
}
.title {
  margin: 0;
  font-size: 26px;
  font-weight: 900;
}
.sub {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--ink-3);
}
.clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ink-2);
  background: var(--bg-soft);
}
.clear-btn:hover {
  color: #ff4d4f;
}

.rows {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.row {
  position: relative;
  display: flex;
  gap: 16px;
  padding: 12px;
  border-radius: var(--radius-l);
  background: var(--bg-elev);
  border: 1px solid var(--line);
  cursor: pointer;
  transition: all 0.2s;
}
.row:hover {
  border-color: color-mix(in srgb, var(--brand) 55%, var(--line));
  box-shadow: var(--shadow-2);
  transform: translateY(-2px);
}
.row-poster {
  flex: 0 0 84px;
  width: 84px;
  height: 116px;
  border-radius: 12px;
  overflow: hidden;
  background: var(--bg-soft);
}
.row-poster img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.row-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.row-name {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
}
.row-meta {
  display: flex;
  align-items: center;
  gap: 9px;
  margin: 0;
  font-size: 12.5px;
}
.ep-chip {
  padding: 3px 9px;
  border-radius: 7px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--brand-ink);
  background: var(--brand-soft);
}
.row-actions {
  display: flex;
  gap: 8px;
  margin-top: auto;
}
.del {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--ink-3);
  opacity: 0;
  transition: all 0.18s;
}
.row:hover .del {
  opacity: 1;
}
.del:hover {
  color: #ff4d4f;
  background: var(--bg-soft);
}
.skeleton-row {
  cursor: default;
}

@media (max-width: 768px) {
  .title {
    font-size: 21px;
  }
  .row {
    gap: 12px;
    padding: 10px;
  }
  .row-poster {
    flex: 0 0 68px;
    width: 68px;
    height: 94px;
  }
  .row-name {
    font-size: 14.5px;
  }
  .row-actions .btn {
    padding: 7px 12px;
    font-size: 12px;
  }
  .del {
    opacity: 1;
  }
}
</style>
