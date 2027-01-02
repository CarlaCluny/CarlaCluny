<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useSite } from '../stores/site'
import { useUser } from '../stores/user'
import { toggleTheme, currentTheme } from '../utils/theme'

const router = useRouter()
const route = useRoute()
const { site, categories, title, logo, inviteOnly } = useSite()
const { isLoggedIn, isVip, userState, openAuth } = useUser()

const keyword = ref('')
const scrolled = ref(false)
const isDark = ref(currentTheme() === 'dark')
const menuOpen = ref(false)

const navCats = computed(() => (categories.value || []).slice(0, 5))

const userInitial = computed(() => {
  const name = userState.user?.nickname || userState.user?.username || 'U'
  return String(name).slice(0, 1).toUpperCase()
})

function onScroll() {
  scrolled.value = window.scrollY > 8
}

function submitSearch() {
  const wd = keyword.value.trim()
  if (!wd) return router.push({ name: 'search' })
  router.push({ name: 'search', query: { wd } })
}

function goCategory(cat) {
  router.push({ name: 'list', query: { type: cat.type, name: cat.name } })
  menuOpen.value = false
}

function switchTheme() {
  isDark.value = toggleTheme() === 'dark'
}

function onUserClick() {
  if (isLoggedIn.value) router.push({ name: 'user' })
  else openAuth('login')
}

onMounted(() => {
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})
onUnmounted(() => window.removeEventListener('scroll', onScroll))
</script>

<template>
  <header class="hdr" :class="{ solid: scrolled }">
    <div class="hdr-inner page">
      <router-link to="/" class="brand" @click="menuOpen = false">
        <span class="brand-mark">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none">
            <path
              d="M8 6.5v11l9-5.5-9-5.5Z"
              fill="#fff"
              stroke="#fff"
              stroke-width="1.6"
              stroke-linejoin="round"
            />
          </svg>
        </span>
        <span class="brand-text">
          <img v-if="logo" :src="logo" :alt="title" class="brand-logo" />
          <template v-else>{{ title }}</template>
        </span>
      </router-link>

      <nav class="nav hide-mobile">
        <router-link to="/" class="nav-item" :class="{ on: route.name === 'home' }">首页</router-link>
        <router-link
          to="/list"
          class="nav-item"
          :class="{ on: route.name === 'list' && !route.query.type }"
          >全部番剧</router-link
        >
        <div v-if="navCats.length" class="nav-cats">
          <button
            v-for="cat in navCats"
            :key="cat.type"
            class="nav-item"
            :class="{ on: route.query.type === cat.type }"
            @click="goCategory(cat)"
          >
            {{ cat.name }}
          </button>
        </div>
        <router-link
          to="/history"
          class="nav-item"
          :class="{ on: route.name === 'history' }"
          >观看记录</router-link
        >
        <router-link to="/wish" class="nav-item" :class="{ on: route.name === 'wish' }">求片</router-link>
        <router-link v-if="inviteOnly && !isVip && (!isLoggedIn || userState.user)" to="/invite" class="nav-item vip" :class="{ on: route.name === 'invite' }"
          >邀请码</router-link
        >
      </nav>

      <div class="hdr-right">
        <form class="search hide-mobile" @submit.prevent="submitSearch">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" stroke-linecap="round" />
          </svg>
          <input v-model="keyword" type="search" placeholder="搜索番剧、剧场版…" />
          <button type="submit" class="search-go">搜索</button>
        </form>

        <button class="icon-btn hide-mobile" :title="isDark ? '切到浅色' : '切到夜间'" @click="switchTheme">
          <svg v-if="isDark" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="4.2" />
            <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" stroke-linecap="round" />
          </svg>
          <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" stroke-linejoin="round" />
          </svg>
        </button>

        <router-link to="/search" class="icon-btn only-mobile" aria-label="搜索">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" stroke-linecap="round" />
          </svg>
        </router-link>

        <button class="user-btn" @click="onUserClick">
          <img v-if="isLoggedIn && userState.user?.avatar" :src="userState.user.avatar" alt="" />
          <span v-else-if="isLoggedIn" class="avatar-fallback">{{ userInitial }}</span>
          <span v-else class="login-text">登录</span>
        </button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.hdr {
  position: sticky;
  top: 0;
  z-index: 60;
  background: color-mix(in srgb, var(--bg) 88%, transparent);
  backdrop-filter: saturate(180%) blur(14px);
  border-bottom: 1px solid transparent;
  transition: border-color 0.2s, box-shadow 0.2s, background 0.2s;
}
.hdr.solid {
  border-bottom-color: var(--line);
  box-shadow: 0 4px 20px rgba(25, 26, 31, 0.05);
}
.hdr-inner {
  height: var(--header-h);
  display: flex;
  align-items: center;
  gap: 22px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
}
.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: 0 6px 16px rgba(253, 184, 51, 0.4);
}
.brand-text {
  font-size: 18px;
  font-weight: 900;
  letter-spacing: 0.4px;
  max-width: 148px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.brand-logo {
  height: 26px;
  width: auto;
  object-fit: contain;
}
/* Logo 图片多是深色字，夜间垫一层浅色底才看得清 */
html[data-theme="dark"] .brand-logo {
  height: 30px;
  padding: 3px 7px;
  border-radius: 8px;
  background: #fff;
}

.nav {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
}
/* 窗口窄时，排不下的分类换到第二行藏起来，后面几项一直看得到 */
.nav-cats {
  display: flex;
  flex-wrap: wrap;
  gap: 0 2px;
  min-width: 0;
  height: 36px;
  overflow: hidden;
}
.nav-item {
  position: relative;
  flex: none;
  line-height: 20px;
  padding: 8px 12px;
  font-size: 14.5px;
  font-weight: 600;
  color: var(--ink-2);
  border-radius: 10px;
  transition: color 0.18s, background 0.18s;
  white-space: nowrap;
}
.nav-item:hover {
  color: var(--ink);
  background: var(--bg-soft);
}
.nav-item.on {
  color: var(--brand-ink);
  font-weight: 800;
}
.nav-item.on::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: 2px;
  transform: translateX(-50%);
  width: 16px;
  height: 3px;
  border-radius: 3px;
  background: linear-gradient(90deg, var(--brand), var(--brand-strong));
}
.nav-item.vip {
  color: var(--brand-ink);
}

.hdr-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 0 0 auto;
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  width: 268px;
  padding: 0 5px 0 14px;
  border-radius: 999px;
  background: var(--bg-soft);
  border: 1px solid transparent;
  color: var(--ink-3);
  transition: all 0.2s;
}
.search:focus-within {
  background: var(--bg);
  border-color: var(--brand);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--brand) 18%, transparent);
}
.search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-size: 13.5px;
  color: var(--ink);
}
.search input::-webkit-search-cancel-button {
  display: none;
}
.search-go {
  height: 30px;
  padding: 0 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 800;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
}

.icon-btn {
  width: 38px;
  height: 38px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--ink-2);
  transition: background 0.18s, color 0.18s;
}
.icon-btn:hover {
  background: var(--bg-soft);
  color: var(--ink);
}
.only-mobile {
  display: none;
}

.user-btn {
  height: 38px;
  min-width: 38px;
  padding: 0 4px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  gap: 6px;
  background: var(--bg-soft);
  transition: background 0.18s;
}
.user-btn:hover {
  background: var(--brand-soft);
}
.user-btn img {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  object-fit: cover;
}
.avatar-fallback {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 13px;
  font-weight: 800;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
}
.login-text {
  padding: 0 12px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--brand-ink);
}

@media (max-width: 1080px) {
  .search {
    width: 200px;
  }
}

@media (max-width: 900px) {
  .nav-item {
    padding: 8px 7px;
  }
}

@media (max-width: 768px) {
  .hdr-inner {
    gap: 10px;
    justify-content: space-between;
  }
  .brand-mark {
    width: 30px;
    height: 30px;
    border-radius: 10px;
  }
  .brand-text {
    font-size: 16px;
    max-width: 120px;
  }
  .only-mobile {
    display: grid;
  }
  .user-btn {
    height: 34px;
  }
  .login-text {
    padding: 0 10px;
    font-size: 13px;
  }
}
</style>
