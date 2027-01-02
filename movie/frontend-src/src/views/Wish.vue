<script setup>
import { ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { authApi } from '../api'
import { useUser } from '../stores/user'
import { toast } from '../utils/toast'

const TITLE_MAX = 60
const NOTE_MAX = 300

const route = useRoute()
const { isLoggedIn, openAuth } = useUser()

const title = ref(typeof route.query.title === 'string' ? route.query.title.slice(0, TITLE_MAX) : '') // 从搜索页过来时带着片名
const note = ref('')
const list = ref([])
const loaded = ref(false)
const problem = ref('')
const submitting = ref(false)

const reason = (e) => e?.response?.data?.message || e?.message || '操作失败，请稍后再试'

async function load() {
  problem.value = ''
  try {
    const { data } = await authApi.wishes()
    if (!data.success) throw new Error(data.message)
    list.value = data.data
  } catch (e) {
    problem.value = reason(e)
  } finally {
    loaded.value = true
  }
}

async function submit() {
  if (!title.value.trim()) return toast.warn('请填片名')
  submitting.value = true
  try {
    const { data } = await authApi.addWish({ title: title.value, note: note.value })
    if (!data.success) throw new Error(data.message)
    title.value = note.value = ''
    toast.success('已提交，找到后这里会显示已完成')
    await load()
  } catch (e) {
    toast.error(reason(e))
  } finally {
    submitting.value = false
  }
}

watch(
  isLoggedIn,
  (yes) => {
    list.value = []
    loaded.value = false
    if (yes) load()
  },
  { immediate: true }
)
</script>

<template>
  <div class="page wish-page">
    <header class="wish-head">
      <h1>求片</h1>
      <p>站里没有的片写在这里，找到后会标记为已完成。</p>
    </header>

    <div v-if="!isLoggedIn" class="empty panel">
      <span class="empty-title">登录后才能求片</span>
      <div class="guest-actions">
        <button class="btn btn-primary" @click="openAuth('login')">登录</button>
        <button class="btn btn-ghost" @click="openAuth('register')">注册账号</button>
      </div>
    </div>

    <template v-else>
      <form class="panel wish-form" @submit.prevent="submit">
        <label>
          片名
          <input v-model="title" type="text" :maxlength="TITLE_MAX" autocomplete="off" placeholder="想看哪一部" />
        </label>
        <label>
          补充说明（可以不填）
          <textarea v-model="note" rows="3" :maxlength="NOTE_MAX" placeholder="年份、主演、第几季、要什么语言"></textarea>
        </label>
        <button class="btn btn-primary" type="submit" :disabled="submitting">{{ submitting ? '提交中…' : '提交' }}</button>
      </form>

      <section class="mine">
        <h2>我提过的</h2>
        <div v-if="problem" class="empty panel">
          <span class="empty-title">{{ problem }}</span>
          <button class="btn btn-ghost btn-sm" @click="load">重试</button>
        </div>
        <p v-else-if="loaded && !list.length" class="none">还没有提过。</p>
        <ul v-else>
          <li v-for="w in list" :key="w.id" class="wish">
            <div class="wish-main">
              <strong>{{ w.title }}</strong>
              <p v-if="w.note">{{ w.note }}</p>
              <small>{{ w.done ? `${w.finished} 完成` : `${w.created} 提交` }}</small>
            </div>
            <div class="wish-side">
              <span class="state" :class="{ done: w.done }">{{ w.done ? '已完成' : '等待中' }}</span>
              <router-link v-if="w.done" :to="{ name: 'search', query: { wd: w.title } }">去搜索</router-link>
            </div>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<style scoped>
.wish-page {
  max-width: 720px;
  padding-top: 8px;
}
.wish-head {
  margin-bottom: 18px;
}
.wish-head h1 {
  margin: 0 0 6px;
  font-size: 22px;
  font-weight: 900;
}
.wish-head p,
.none {
  margin: 0;
  font-size: 13.5px;
  color: var(--ink-3);
}
.guest-actions {
  display: flex;
  gap: 10px;
  margin-top: 8px;
}

.wish-form {
  padding: 20px;
}
.wish-form label {
  display: block;
  margin-bottom: 14px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-2);
}
.wish-form input,
.wish-form textarea {
  display: block;
  width: 100%;
  margin-top: 7px;
  padding: 11px 14px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--bg-soft);
  color: var(--ink);
  font: inherit;
  font-size: 16px; /* 再小 iPhone 点进去会自动放大页面 */
  font-weight: 400;
  outline: none;
  resize: vertical;
}
.wish-form input:focus,
.wish-form textarea:focus {
  border-color: var(--brand);
  background: var(--bg);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--brand) 16%, transparent);
}

.mine {
  margin-top: 28px;
}
.mine h2 {
  margin: 0 0 12px;
  font-size: 16px;
  font-weight: 800;
}
.mine ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.wish {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 2px;
  border-top: 1px solid var(--line);
}
.wish-main {
  min-width: 0;
  overflow-wrap: anywhere;
}
.wish-main strong {
  font-size: 15px;
}
.wish-main p {
  margin: 4px 0 0;
  font-size: 13.5px;
  color: var(--ink-2);
  white-space: pre-line;
}
.wish-main small {
  display: block;
  margin-top: 5px;
  font-size: 12px;
  color: var(--ink-3);
}
.wish-side {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  font-size: 13px;
}
.wish-side a {
  color: var(--brand-ink);
  font-weight: 700;
}
.state {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink-3);
  background: var(--bg-soft);
}
.state.done {
  color: var(--brand-ink);
  background: var(--brand-soft);
}
@media (max-width: 768px) {
  .wish-form .btn {
    width: 100%;
  }
}
</style>
