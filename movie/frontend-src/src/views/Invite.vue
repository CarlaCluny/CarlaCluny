<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { authApi } from '../api'
import { useUser } from '../stores/user'
import { useSite } from '../stores/site'
import { toast } from '../utils/toast'

const route = useRoute()
const router = useRouter()
const { isLoggedIn, isVip, vipExpire, openAuth, redeem } = useUser()
const { inviteUrl } = useSite()

const code = ref('')
const submitting = ref(false)
const linkProblem = ref('') // 邀请链接不能用的原因

// 改版前的老会员才有到期时间，用邀请码开通的是永久
const expireText = computed(() => (vipExpire.value ? String(vipExpire.value).slice(0, 10) : ''))
const showForm = computed(() => isLoggedIn.value && (!isVip.value || !!expireText.value))

// 从邮件里的邀请链接进来：没登录就直接打开注册窗口，已登录的填进下面的框里
watch(
  () => route.query.code,
  async (linkCode) => {
    linkProblem.value = ''
    if (typeof linkCode !== 'string' || !linkCode) return
    if (isLoggedIn.value) {
      code.value = linkCode
      return
    }
    try {
      const { data } = await authApi.checkInvite(linkCode)
      if (!data.success) linkProblem.value = data.message
    } catch (e) {
      // 限速或网络问题：照常打开注册窗口，提交时后端还会再检查
    }
    if (!linkProblem.value && !isLoggedIn.value) openAuth('register', linkCode)
  },
  { immediate: true }
)

async function submit() {
  if (!code.value.trim()) return toast.warn('请先填邀请码')
  submitting.value = true
  try {
    await redeem(code.value.trim())
    code.value = ''
    toast.success('邀请码已生效，全部影片都能看了')
  } catch (e) {
    toast.error(e?.response?.data?.message || e?.message || '操作失败，请稍后再试')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page invite-page">
    <section class="hero">
      <div class="hero-text">
        <template v-if="isLoggedIn && isVip">
          <h1>全部影片都能看</h1>
          <p>{{ expireText ? `当前权限到 ${expireText}，之后再填一个邀请码就能继续看。` : '你的账号已经用过邀请码，永久有效，换设备登录也一样。' }}</p>
          <div class="hero-actions">
            <button class="btn btn-primary" @click="router.push('/')">去看片</button>
          </div>
        </template>
        <template v-else-if="isLoggedIn">
          <h1>填写邀请码，马上开看</h1>
          <p>一个邀请码只能用一次，填好后这个账号永久能看全部影片。</p>
          <div v-if="inviteUrl" class="hero-actions">
            <a :href="inviteUrl" target="_blank" rel="noopener" class="btn btn-primary">获取邀请码</a>
          </div>
        </template>
        <template v-else>
          <h1>{{ linkProblem ? '这个邀请链接不能用了' : '本站凭邀请码注册' }}</h1>
          <p>{{ linkProblem ? `${linkProblem}。如果是你自己注册的，直接登录就行。` : '用邀请码注册一个账号，就能永久观看全部影片。' }}</p>
          <div class="hero-actions">
            <button class="btn btn-primary" @click="openAuth('register', linkProblem ? '' : route.query.code)">用邀请码注册</button>
            <button class="btn btn-ghost" @click="openAuth('login')">已有账号，登录</button>
            <a v-if="inviteUrl" :href="inviteUrl" target="_blank" rel="noopener" class="btn btn-ghost">获取邀请码</a>
          </div>
        </template>
      </div>
    </section>

    <section v-if="showForm" class="redeem panel">
      <div class="redeem-head">
        <h2>填写邀请码</h2>
        <p>填好后立即生效，不用重新登录</p>
      </div>
      <form class="redeem-form" @submit.prevent="submit">
        <input v-model="code" type="text" autocomplete="off" autocapitalize="off" placeholder="请输入邀请码" />
        <button class="btn btn-primary" type="submit" :disabled="submitting">
          {{ submitting ? '提交中…' : '确定' }}
        </button>
      </form>
    </section>
  </div>
</template>

<style scoped>
.hero {
  padding: 34px;
  margin-bottom: 18px;
  border-radius: var(--radius-xl);
  background: linear-gradient(135deg, #1d1e24, #2b2415);
  color: #fff;
  overflow: hidden;
  position: relative;
}
.hero::after {
  content: "";
  position: absolute;
  width: 320px;
  height: 320px;
  right: -80px;
  top: -120px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(253, 184, 51, 0.4), transparent 68%);
}
.hero-text {
  position: relative;
  z-index: 1;
}
.eyebrow {
  font-size: 11.5px;
  letter-spacing: 3px;
  color: var(--brand);
  font-weight: 800;
}
.hero-text h1 {
  margin: 12px 0 10px;
  font-size: clamp(22px, 3vw, 30px);
  font-weight: 900;
}
.hero-text p {
  margin: 0 0 22px;
  font-size: 13.5px;
  color: rgba(255, 255, 255, 0.72);
  max-width: 420px;
  line-height: 1.7;
}
.hero-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.redeem {
  padding: 24px;
}
.redeem-head h2 {
  margin: 0 0 6px;
  font-size: 19px;
  font-weight: 900;
}
.redeem-head p {
  margin: 0 0 18px;
  font-size: 13px;
  color: var(--ink-3);
}
.redeem-form {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.redeem-form input {
  flex: 1;
  min-width: 220px;
  height: 46px;
  padding: 0 16px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--bg-soft);
  font-size: 14px;
  outline: none;
  transition: all 0.18s;
}
.redeem-form input:focus {
  border-color: var(--brand);
  background: var(--bg);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--brand) 16%, transparent);
}
.redeem-form .btn {
  height: 46px;
}
.tips {
  margin: 14px 0 0;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.7;
}

@media (max-width: 860px) {
  .hero {
    padding: 24px;
  }
}
@media (max-width: 768px) {
  .redeem {
    padding: 18px;
  }
  .redeem-form input {
    min-width: 0;
    width: 100%;
  }
  .redeem-form .btn {
    width: 100%;
  }
}
</style>
