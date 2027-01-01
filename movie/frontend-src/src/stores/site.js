import { reactive, computed } from 'vue'
import { fetchSiteInfo, seedHomeLists } from '../api'
import { parseCarousel, parseHotDb, parseSearchApi } from '../utils/data'

const state = reactive({
  loading: false,
  loaded: false,
  error: '',
  info: {},
  carousel: [],
  hotDb: { apiUrl: '', categories: [] },
  sources: []
})

let inflight = null

function applyInfo(info) {
  state.info = info || {}
  state.carousel = parseCarousel(info?.carousel)
  state.hotDb = parseHotDb(info?.hot_db)
  seedHomeLists(state.hotDb.apiUrl)
  state.sources = parseSearchApi(info?.search_api)
  document.title = info?.web_title || '番剧放映厅'
  if (info?.icon_url) {
    let link = document.querySelector('link[rel="icon"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = info.icon_url
  }
}

async function load(force = false) {
  if (state.loaded && !force) return state.info
  if (inflight) return inflight
  state.loading = true
  state.error = ''
  inflight = fetchSiteInfo()
    .then((res) => {
      applyInfo(res.data)
      state.loaded = true
      return state.info
    })
    .catch((e) => {
      state.error = e?.message || '站点信息加载失败'
      throw e
    })
    .finally(() => {
      state.loading = false
      inflight = null
    })
  return inflight
}

/** 某个采集源配置的解析接口（分享页链接要靠它换成真实地址） */
function parsersOf(api) {
  return state.sources.find((s) => s.api === api)?.jsonConfig || []
}

export function useSite() {
  return {
    site: state,
    load,
    reload: () => load(true),
    parsersOf,
    title: computed(() => state.info.web_title || '番剧放映厅'),
    logo: computed(() => state.info.logo_url || ''),
    carousel: computed(() => state.carousel || []),
    notice: computed(() => (state.info.notice || '').trim()),
    categories: computed(() => state.hotDb.categories || []),
    mainApi: computed(() => state.hotDb.apiUrl || ''),
    sources: computed(() => state.sources || []),
    /** 邀请码模式：注册要邀请码，用过邀请码的账号才能看 */
    inviteOnly: computed(() => state.info.vip_switch === 'yes'),
    inviteUrl: computed(() => String(state.info.vip_url || '').trim())
  }
}
