<script setup>
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { useUser } from '../stores/user'
import { useSite } from '../stores/site'
import { toast } from '../utils/toast'

const router = useRouter()
const { isLoggedIn, isVip, vipExpire, userState, openAuth, redeem } = useUser()
const { site } = useSite()

const cardKey = ref('')
const submitting = ref(false)

const buyUrl = computed(() => (site.value?.info?.vip_url || '').trim())
const expireText = computed(() => (vipExpire.value ? String(vipExpire.value).slice(0, 10) : ''))

const perks = [
  { title: '全站高清', desc: '优先线路，播放更稳', icon: 'M4 6h16v12H4zM9 9.5v5l5-2.5-5-2.5Z' },
  { title: '进度云同步', desc: '手机电脑接着看', icon: 'M4 12a8 8 0 0 1 13.7-5.6M20 12a8 8 0 0 1-13.7 5.6M4 4v4h4M20 20v-4h-4' },
  { title: '专属标识', desc: '会员身份展示', icon: 'm12 3 2.6 5.6 6.1.8-4.5 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.3 9.4l6.1-.8L12 3Z' },
  { title: '优先反馈', desc: '问题优先处理', icon: 'M21 12a8 8 0 1 1-3.2-6.4M21 4v5h-5' }
]

async function submit() {
  if (!isLoggedIn.value) return openAuth('login')
  const key = cardKey.value.trim()
  if (!key) return toast.warn('请先填卡密')
  submitting.value = true
  try {
    await redeem(key)
    cardKey.value = ''
    toast.success('兑换成功，会员已生效')
  } catch (e) {
    toast.error(e?.response?.data?.message || e?.message || '兑换失败')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page vip-page">
    <section class="hero">
      <div class="hero-text">
        <span class="eyebrow">MEMBERSHIP</span>
        <h1>开通会员，看得更爽</h1>
        <p>高清线路、进度云同步、专属标识，一次开通全站通行。</p>
        <div class="hero-actions">
          <a v-if="buyUrl" :href="buyUrl" target="_blank" rel="noopener" class="btn btn-primary">
            购买会员卡密
          </a>
          <button v-else class="btn btn-primary" @click="cardKey ? submit() : null">
            在下方兑换卡密
          </button>
          <button v-if="!isLoggedIn" class="btn btn-ghost" @click="openAuth('login')">先登录</button>
        </div>
      </div>
      <div class="card-visual">
        <div class="vip-card">
          <div class="vc-top">
            <span class="vc-logo">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="#2a1c00">
                <path d="m12 3 2.6 5.6 6.1.8-4.5 4.2 1.1 6-5.3-3-5.3 3 1.1-6L3.3 9.4l6.1-.8L12 3Z" />
              </svg>
            </span>
            <span class="vc-title">VIP 会员</span>
          </div>
          <div class="vc-mid">
            <strong>{{ isVip ? '已开通' : '未开通' }}</strong>
            <span v-if="isVip && expireText">{{ expireText }} 到期</span>
            <span v-else>兑换后立即生效</span>
          </div>
          <div class="vc-bottom">
            <span>{{ userState.user?.nickname || userState.user?.username || 'NON-MEMBER' }}</span>
            <span>NO. {{ userState.user?.id || '0000' }}</span>
          </div>
        </div>
      </div>
    </section>

    <section class="perks">
      <div v-for="p in perks" :key="p.title" class="perk">
        <span class="perk-ico">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
            <path :d="p.icon" />
          </svg>
        </span>
        <strong>{{ p.title }}</strong>
        <span class="muted">{{ p.desc }}</span>
      </div>
    </section>

    <section class="redeem panel">
      <div class="redeem-head">
        <h2>卡密兑换</h2>
        <p>拿到卡密后填在这里，点兑换立即生效</p>
      </div>
      <form class="redeem-form" @submit.prevent="submit">
        <input v-model="cardKey" type="text" placeholder="请输入卡密，例如 A1B2-C3D4-E5F6" />
        <button class="btn btn-primary" type="submit" :disabled="submitting">
          {{ submitting ? '兑换中…' : '立即兑换' }}
        </button>
      </form>
      <p class="tips">
        提示：卡密一次有效，兑换后不可转赠。会员状态与账号绑定，换设备登录同样生效。
      </p>
    </section>
  </div>
</template>

<style scoped>
.hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 24px;
  align-items: center;
  padding: 34px;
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

.card-visual {
  position: relative;
  z-index: 1;
}
.vip-card {
  padding: 20px;
  border-radius: 22px;
  background: linear-gradient(135deg, #ffd977, #f5a81c);
  color: #2a1c00;
  box-shadow: 0 20px 46px rgba(245, 168, 28, 0.35);
  transform: rotate(-2deg);
}
.vc-top {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 900;
  font-size: 14px;
}
.vc-logo {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  background: rgba(255, 255, 255, 0.55);
}
.vc-mid {
  margin: 26px 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.vc-mid strong {
  font-size: 26px;
  font-weight: 900;
}
.vc-mid span {
  font-size: 12px;
  opacity: 0.75;
}
.vc-bottom {
  display: flex;
  justify-content: space-between;
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.6px;
  opacity: 0.8;
}

.perks {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
  margin: 18px 0;
}
.perk {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px;
  border-radius: var(--radius-l);
  background: var(--bg-elev);
  border: 1px solid var(--line);
  transition: all 0.18s;
}
.perk:hover {
  border-color: var(--brand);
  transform: translateY(-2px);
}
.perk-ico {
  width: 36px;
  height: 36px;
  border-radius: 11px;
  display: grid;
  place-items: center;
  color: var(--brand-ink);
  background: var(--brand-soft);
  margin-bottom: 4px;
}
.perk strong {
  font-size: 14px;
}
.perk span.muted {
  font-size: 12.5px;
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
    grid-template-columns: 1fr;
    padding: 24px;
  }
  .card-visual {
    display: none;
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
