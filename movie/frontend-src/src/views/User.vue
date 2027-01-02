<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import VodCard from '../components/VodCard.vue'
import { useUser } from '../stores/user'
import { useSite } from '../stores/site'
import { readHistory, sameVod } from '../utils/data'
import { toast } from '../utils/toast'

const router = useRouter()
const { isLoggedIn, isVip, vipExpire, userState, openAuth, logout, fetchProfile, syncCloudHistory } = useUser()
const { inviteOnly } = useSite()

const favorites = ref([])
const historyCount = ref(0)
const showFav = ref(false)

const user = computed(() => userState.user || {})
const initial = computed(() => String(user.value.nickname || user.value.username || 'U').slice(0, 1).toUpperCase())

function loadLocal() {
  try {
    favorites.value = JSON.parse(localStorage.getItem('anime-favorites') || '[]')
  } catch (e) {
    favorites.value = []
  }
  historyCount.value = readHistory().length
}

function removeFav(item) {
  favorites.value = favorites.value.filter((f) => !sameVod(f, item))
  localStorage.setItem('anime-favorites', JSON.stringify(favorites.value))
  toast.success('已取消收藏')
}

function doLogout() {
  logout()
  toast.success('已退出登录')
  router.push('/')
}

onMounted(async () => {
  loadLocal()
  if (isLoggedIn.value) await fetchProfile()
  await refreshHistory()
})

/** 登录后观看记录会和云端合并，同步完再更新数量 */
async function refreshHistory() {
  if (isLoggedIn.value && (await syncCloudHistory())) loadLocal()
}

watch(isLoggedIn, refreshHistory)
</script>

<template>
  <div class="page user-page">
    <section v-if="isLoggedIn" class="profile">
      <div class="avatar">
        <img v-if="user.avatar" :src="user.avatar" alt="" />
        <span v-else>{{ initial }}</span>
      </div>
      <div class="who">
        <h1 class="nick">{{ user.nickname || user.username }}</h1>
        <p class="uid">UID: {{ user.id }} · {{ user.username }}</p>
        <div class="badges">
          <template v-if="inviteOnly">
            <span v-if="isVip" class="badge vip">全部可看</span>
            <span v-else class="badge">未填邀请码</span>
          </template>
          <span v-if="isVip && vipExpire" class="badge date">到 {{ String(vipExpire).slice(0, 10) }}</span>
        </div>
      </div>
      <button v-if="inviteOnly && !isVip" class="btn btn-primary btn-sm up" @click="router.push('/invite')">
        填写邀请码
      </button>
    </section>

    <section v-else class="guest">
      <span class="mark">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="#fff">
          <path d="M8 6.5v11l9-5.5-9-5.5Z" />
        </svg>
      </span>
      <h1>登录后体验更完整</h1>
      <p>跨设备同步观看进度、收藏想看的番</p>
      <div class="guest-actions">
        <button class="btn btn-primary" @click="openAuth('login')">登录</button>
        <button class="btn btn-ghost" @click="openAuth('register')">注册账号</button>
      </div>
    </section>

    <section class="stats">
      <button class="stat" @click="router.push('/history')">
        <strong>{{ historyCount }}</strong>
        <span>观看记录</span>
      </button>
      <button class="stat" @click="showFav = !showFav">
        <strong>{{ favorites.length }}</strong>
        <span>我的收藏</span>
      </button>
      <button v-if="inviteOnly" class="stat" @click="router.push('/invite')">
        <strong>{{ isVip ? '全部' : '—' }}</strong>
        <span>可看影片</span>
      </button>
    </section>

    <section class="menu">
      <button class="menu-item" @click="router.push('/history')">
        <span class="ico">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" stroke-linecap="round" />
          </svg>
        </span>
        <span class="txt">观看记录</span>
        <svg class="arrow" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m10 6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <button class="menu-item" @click="showFav = !showFav">
        <span class="ico">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M12 20s-7.2-4.5-7.2-9.6A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.2 3c0 5.1-7.2 9.6-7.2 9.6Z" stroke-linejoin="round" />
          </svg>
        </span>
        <span class="txt">我的收藏</span>
        <span class="count">{{ favorites.length }}</span>
      </button>

      <button class="menu-item" @click="router.push('/wish')">
        <span class="ico">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M5 4.5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-6.5L8 20v-3.5H5a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1ZM12 7.5v6M9 10.5h6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        <span class="txt">求片</span>
        <svg class="arrow" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m10 6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <button v-if="inviteOnly && !isVip" class="menu-item" @click="router.push('/invite')">
        <span class="ico gold">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="m12 3 2.6 5.6 6.1.8-4.5 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.3 9.4l6.1-.8L12 3Z" stroke-linejoin="round" />
          </svg>
        </span>
        <span class="txt">填写邀请码</span>
        <svg class="arrow" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <path d="m10 6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <button v-if="isLoggedIn" class="menu-item danger" @click="doLogout">
        <span class="ico">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M15 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h9M18 12H9m9 0-3-3m3 3-3 3" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </span>
        <span class="txt">退出登录</span>
      </button>
    </section>

    <section v-if="showFav" class="section">
      <div class="section-head">
        <h2 class="section-title">我的收藏</h2>
        <span class="muted">{{ favorites.length }} 部</span>
      </div>
      <div v-if="favorites.length" class="grid">
        <div v-for="f in favorites" :key="f.vod_id + '|' + f.api" class="fav-item">
          <VodCard :vod="{ vod_id: f.vod_id, vod_name: f.vod_name, vod_pic: f.vod_pic }" :api="f.api" />
          <button class="unfav" @click="removeFav(f)">取消收藏</button>
        </div>
      </div>
      <div v-else class="empty panel">
        <span class="empty-title">还没有收藏</span>
        <span>在番剧详情页点「收藏」，下次直接从这里看</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.user-page {
  max-width: 880px;
}
.profile {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 24px;
  border-radius: var(--radius-xl);
  background: linear-gradient(135deg, #fff6e3, #ffe6b0);
  border: 1px solid #ffe2a6;
  box-shadow: 0 14px 34px rgba(253, 184, 51, 0.22);
  color: #4a3300;
}
html[data-theme="dark"] .profile {
  background: linear-gradient(135deg, #2c2415, #3a2e12);
  border-color: #4a3a1a;
  color: #fff2d0;
}
.avatar {
  width: 66px;
  height: 66px;
  border-radius: 50%;
  overflow: hidden;
  display: grid;
  place-items: center;
  font-size: 24px;
  font-weight: 900;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: 0 8px 20px rgba(253, 184, 51, 0.45);
  flex: 0 0 auto;
}
.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.who {
  flex: 1;
  min-width: 0;
}
.nick {
  margin: 0 0 5px;
  font-size: 21px;
  font-weight: 900;
}
.uid {
  margin: 0 0 9px;
  font-size: 12px;
  opacity: 0.72;
}
.badges {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
}
.badge {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  background: rgba(255, 255, 255, 0.6);
}
.badge.vip {
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
}
.badge.date {
  opacity: 0.85;
}
.up {
  flex: 0 0 auto;
}

.guest {
  text-align: center;
  padding: 40px 24px;
  border-radius: var(--radius-xl);
  background: var(--bg-soft);
  border: 1px dashed color-mix(in srgb, var(--brand) 45%, var(--line));
}
.mark {
  width: 54px;
  height: 54px;
  margin: 0 auto 16px;
  border-radius: 18px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: var(--shadow-brand);
}
.guest h1 {
  margin: 0 0 8px;
  font-size: 20px;
  font-weight: 900;
}
.guest p {
  margin: 0 0 20px;
  font-size: 13px;
  color: var(--ink-3);
}
.guest-actions {
  display: flex;
  justify-content: center;
  gap: 10px;
  flex-wrap: wrap;
}

.stats {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 12px;
  margin: 18px 0;
}
.stat {
  padding: 16px 10px;
  border-radius: var(--radius-l);
  background: var(--bg-elev);
  border: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 5px;
  transition: all 0.18s;
}
.stat:hover {
  border-color: var(--brand);
  transform: translateY(-2px);
}
.stat strong {
  font-size: 20px;
  line-height: 26px;
  font-weight: 900;
  color: var(--brand-ink);
}
.stat span {
  font-size: 12px;
  color: var(--ink-3);
}

.menu {
  border-radius: var(--radius-l);
  background: var(--bg-elev);
  border: 1px solid var(--line);
  overflow: hidden;
}
.menu-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 15px 18px;
  font-size: 14px;
  font-weight: 600;
  text-align: left;
  border-bottom: 1px solid var(--line);
  transition: background 0.16s;
}
.menu-item:last-child {
  border-bottom: none;
}
.menu-item:hover {
  background: var(--bg-soft);
}
.ico {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: var(--ink-2);
  background: var(--bg-soft);
}
.ico.gold {
  color: var(--brand-ink);
  background: var(--brand-soft);
}
.txt {
  flex: 1;
}
.arrow {
  color: var(--ink-3);
}
.count {
  font-size: 12px;
  color: var(--ink-3);
}
.menu-item.danger .txt {
  color: #ff4d4f;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
  gap: 22px 16px;
}
.fav-item {
  position: relative;
}
.unfav {
  margin: 8px auto 0;
  display: block;
  font-size: 13px;
  color: var(--ink-3);
  background: none;
}
.unfav:hover {
  color: #ff4d4f;
}

@media (max-width: 768px) {
  .profile {
    padding: 18px;
    gap: 14px;
  }
  .avatar {
    width: 54px;
    height: 54px;
    font-size: 20px;
  }
  .nick {
    font-size: 18px;
  }
  .up {
    padding: 8px 12px;
  }
  .grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px 10px;
  }
}
</style>
