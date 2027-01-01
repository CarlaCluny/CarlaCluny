<script setup>
import { onMounted, computed } from 'vue'
import { useRoute } from 'vue-router'
import SiteHeader from './components/SiteHeader.vue'
import MobileTabbar from './components/MobileTabbar.vue'
import AuthModal from './components/AuthModal.vue'
import ToastLayer from './components/ToastLayer.vue'
import { useSite } from './stores/site'
import { useUser } from './stores/user'
import { applyTheme } from './utils/theme'

const route = useRoute()
const { load, site, title } = useSite()
const { isLoggedIn, fetchProfile, syncCloudHistory } = useUser()

const isPlay = computed(() => route.name === 'play')

onMounted(async () => {
  applyTheme()
  try {
    await load()
  } catch (e) {
    /* 站点信息失败不阻塞页面，各页有兜底 */
  }
  if (!isLoggedIn.value) return
  await fetchProfile()
  syncCloudHistory() // 在别的设备上看到哪，这里接着看
})
</script>

<template>
  <div class="app">
    <SiteHeader />
    <main class="main" :class="{ wide: isPlay }">
      <router-view v-slot="{ Component }">
        <transition name="fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>

    <footer class="foot hide-mobile">
      <div class="page foot-inner">
        <div class="foot-brand">
          <span class="mark">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="#fff">
              <path d="M8 6.5v11l9-5.5-9-5.5Z" />
            </svg>
          </span>
          <strong>{{ title }}</strong>
        </div>
        <p class="foot-note">
          本站所有内容均来自互联网公开采集，仅供学习交流，请勿用于商业用途。如有侵权请联系删除。
        </p>
        <p class="foot-copy">© {{ new Date().getFullYear() }} {{ title }}</p>
      </div>
    </footer>

    <MobileTabbar />
    <AuthModal />
    <ToastLayer />
  </div>
</template>

<style scoped>
.app {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}
.main {
  flex: 1;
  padding-top: 18px;
}
.main.wide {
  padding-top: 0;
}
.foot {
  margin-top: 48px;
  border-top: 1px solid var(--line);
  background: var(--bg-soft);
}
.foot-inner {
  padding: 28px 20px 34px;
  text-align: center;
}
.foot-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  margin-bottom: 10px;
}
.mark {
  width: 24px;
  height: 24px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
}
.foot-note {
  margin: 0 auto 10px;
  max-width: 620px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--ink-3);
}
.foot-copy {
  margin: 0;
  font-size: 12px;
  color: var(--ink-3);
}
@media (max-width: 768px) {
  .main {
    padding-top: 10px;
  }
}
</style>
