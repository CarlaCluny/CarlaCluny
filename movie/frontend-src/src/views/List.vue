<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import VodCard from '../components/VodCard.vue'
import { useSite } from '../stores/site'
import { fetchList } from '../api'
import { toast } from '../utils/toast'

const route = useRoute()
const router = useRouter()
const { load, categories, apiOf } = useSite()

const activeType = ref(String(route.query.type || ''))
const activeName = ref(String(route.query.name || '全部'))
const list = ref([])
const page = ref(1)
const totalPage = ref(1)
const total = ref(0)
const loading = ref(false)
const listApi = computed(() => apiOf(activeType.value))

const pager = computed(() => {
  const cur = page.value
  const max = Math.max(1, totalPage.value)
  const pages = []
  const start = Math.max(1, Math.min(cur - 2, max - 4))
  const end = Math.min(max, start + 4)
  for (let i = start; i <= end; i++) pages.push(i)
  return pages
})

async function loadPage(p = 1) {
  if (!listApi.value) return
  loading.value = true
  try {
    const res = await fetchList({ apiUrl: listApi.value, type: activeType.value, page: p })
    if (!res.success) throw new Error(res.message)
    const rows = Array.isArray(res.data) ? res.data : []
    // 采集源没给总页数时，翻到空页说明上一页就是最后一页，留在原地
    if (!rows.length && p > 1 && list.value.length) {
      totalPage.value = page.value
      toast.info('已经是最后一页了')
      return
    }
    list.value = rows
    page.value = p
    const pc = Number(res.pagecount || 0)
    const tt = Number(res.total || 0)
    total.value = tt
    if (pc) {
      totalPage.value = pc
    } else if (tt) {
      totalPage.value = Math.max(1, Math.ceil(tt / Math.max(rows.length, 1)))
    } else {
      totalPage.value = rows.length ? p + 1 : p
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (e) {
    // 翻页失败就停在当前页，首次加载失败才清空
    if (p === 1) list.value = []
    toast.error('加载失败，请稍后再试')
  } finally {
    loading.value = false
  }
}

function pick(cat) {
  activeType.value = String(cat.type)
  activeName.value = cat.name
  router.replace({ name: 'list', query: { type: cat.type, name: cat.name } })
  loadPage(1)
}

function pickAll() {
  activeType.value = ''
  activeName.value = '全部'
  router.replace({ name: 'list' })
  loadPage(1)
}

function goPage(p) {
  if (p < 1 || p > totalPage.value || p === page.value) return
  loadPage(p)
}

onMounted(async () => {
  await load()
  loadPage(1)
})

watch(
  () => route.query.type,
  (v) => {
    const t = String(v || '')
    if (t !== activeType.value) {
      activeType.value = t
      loadPage(1)
    }
  }
)
</script>

<template>
  <div class="page list-page">
    <header class="head">
      <div>
        <h1 class="title">{{ activeName }}</h1>
        <p class="sub">{{ total ? `共 ${total} 部作品` : '持续更新中' }}</p>
      </div>
    </header>

    <div class="chips">
      <button class="chip" :class="{ active: !activeType }" @click="pickAll">全部</button>
      <button
        v-for="cat in categories"
        :key="cat.type"
        class="chip"
        :class="{ active: String(cat.type) === activeType }"
        @click="pick(cat)"
      >
        {{ cat.name }}
      </button>
    </div>

    <div v-if="loading" class="grid">
      <div v-for="i in 18" :key="i">
        <div class="skeleton sk-poster"></div>
        <div class="skeleton sk-line" style="width: 76%"></div>
      </div>
    </div>

    <div v-else-if="!list.length" class="empty panel">
      <span class="empty-title">这个分类下暂时没有内容</span>
      <span>换个分类看看，或者回首页逛逛</span>
      <router-link to="/" class="btn btn-primary btn-sm" style="margin-top: 6px">回首页</router-link>
    </div>

    <template v-else>
      <div class="grid">
        <VodCard v-for="v in list" :key="v.vod_id || v.vod_name" :vod="v" :api="listApi" />
      </div>

      <nav class="pager">
        <button class="pbtn" :disabled="page <= 1" @click="goPage(page - 1)">上一页</button>
        <button
          v-for="p in pager"
          :key="p"
          class="pbtn num"
          :class="{ on: p === page }"
          @click="goPage(p)"
        >
          {{ p }}
        </button>
        <button class="pbtn" :disabled="page >= totalPage" @click="goPage(page + 1)">下一页</button>
      </nav>
    </template>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin: 6px 0 14px;
}
.title {
  margin: 0;
  font-size: 26px;
  font-weight: 900;
  letter-spacing: 0.4px;
}
.sub {
  margin: 5px 0 0;
  font-size: 13px;
  color: var(--ink-3);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
  gap: 22px 16px;
  margin-top: 6px;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 34px 0 8px;
  flex-wrap: wrap;
}
.pbtn {
  min-width: 40px;
  height: 38px;
  padding: 0 14px;
  border-radius: 11px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink-2);
  background: var(--bg-soft);
  border: 1px solid transparent;
  transition: all 0.18s;
}
.pbtn:hover:not([disabled]) {
  color: var(--brand-ink);
  border-color: var(--brand);
}
.pbtn[disabled] {
  opacity: 0.45;
  cursor: not-allowed;
}
.pbtn.on {
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: var(--shadow-brand);
}

@media (max-width: 768px) {
  .title {
    font-size: 21px;
  }
  .grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px 10px;
  }
  .pbtn {
    height: 34px;
    min-width: 34px;
    padding: 0 10px;
    font-size: 12.5px;
  }
}
</style>
