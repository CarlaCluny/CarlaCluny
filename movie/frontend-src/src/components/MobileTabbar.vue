<script setup>
import { useRoute, useRouter } from 'vue-router'
import { useUser } from '../stores/user'

const route = useRoute()
const router = useRouter()
const { isLoggedIn, userState, openAuth } = useUser()

const items = [
  {
    name: 'home',
    label: '首页',
    to: '/',
    icon: 'M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1v-9.5Z'
  },
  { name: 'list', label: '番剧', to: '/list', icon: 'M4 6h16M4 12h16M4 18h10' },
  {
    name: 'search',
    label: '搜索',
    to: '/search',
    icon: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-3.6-3.6'
  },
  {
    name: 'history',
    label: '记录',
    to: '/history',
    icon: 'M12 7v5l3 2M12 3a9 9 0 1 0 9 9'
  }
]

function isActive(name) {
  if (name === 'list') return route.name === 'list'
  return route.name === name
}

function onMine() {
  if (isLoggedIn.value) router.push('/user')
  else openAuth('login')
}
</script>

<template>
  <nav class="tabbar">
    <router-link
      v-for="it in items"
      :key="it.name"
      :to="it.to"
      class="tab"
      :class="{ on: isActive(it.name) }"
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <path :d="it.icon" />
      </svg>
      <span>{{ it.label }}</span>
    </router-link>
    <button class="tab" :class="{ on: route.name === 'user' }" @click="onMine">
      <img v-if="isLoggedIn && userState.user?.avatar" :src="userState.user.avatar" alt="" class="tab-avatar" />
      <svg v-else viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <circle cx="12" cy="8.5" r="3.6" />
        <path d="M5 20c.6-3.6 3.4-5.6 7-5.6s6.4 2 7 5.6" />
      </svg>
      <span>我的</span>
    </button>
  </nav>
</template>

<style scoped>
.tabbar {
  display: none;
}
@media (max-width: 768px) {
  .tabbar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 70;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    padding: 6px 4px calc(6px + env(safe-area-inset-bottom));
    background: color-mix(in srgb, var(--bg) 92%, transparent);
    backdrop-filter: saturate(180%) blur(16px);
    border-top: 1px solid var(--line);
  }
  .tab {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    padding: 4px 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--ink-3);
    transition: color 0.18s;
  }
  .tab.on {
    color: var(--brand-ink);
  }
  .tab.on svg {
    filter: drop-shadow(0 3px 8px rgba(253, 184, 51, 0.55));
  }
  .tab-avatar {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    object-fit: cover;
  }
}
</style>
