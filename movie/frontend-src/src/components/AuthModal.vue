<script setup>
import { ref, computed, watch } from 'vue'
import { useUser } from '../stores/user'
import { useSite } from '../stores/site'
import { toast } from '../utils/toast'

const { userState, login, register, closeAuth } = useUser()
const { inviteOnly, inviteUrl } = useSite()

const mode = ref('login')
const username = ref('')
const nickname = ref('')
const password = ref('')
const inviteCode = ref('')
const agree = ref(true)
const submitting = ref(false)

const isLogin = computed(() => mode.value === 'login')

watch(
  () => userState.authOpen,
  (open) => {
    if (!open) return
    mode.value = userState.authMode
    if (userState.inviteCode) inviteCode.value = userState.inviteCode
  },
  { immediate: true }
)
/** 从邀请链接进来的，邀请码不用再填 */
const invited = computed(() => !!userState.inviteCode && inviteCode.value === userState.inviteCode)

function switchMode(m) {
  mode.value = m
  password.value = ''
}

async function submit() {
  const u = username.value.trim()
  if (!u || !password.value) return toast.warn('请把用户名和密码填完整')
  const code = inviteCode.value.trim()
  if (!isLogin.value && inviteOnly.value && !code) return toast.warn('请填写邀请码')
  if (!agree.value) return toast.warn('请先同意用户协议')
  submitting.value = true
  try {
    if (isLogin.value) {
      await login(u, password.value)
      toast.success('登录成功')
    } else {
      await register({ username: u, nickname: nickname.value.trim() || u, password: password.value, inviteCode: code })
      inviteCode.value = ''
      try {
        await login(u, password.value)
        toast.success('注册成功，已自动登录')
      } catch (e) {
        mode.value = 'login'
        toast.warn('注册成功，请再登录一次')
      }
      password.value = ''
    }
  } catch (e) {
    toast(e?.response?.data?.message || e?.message || '操作失败，请稍后再试', 'error', e?.code === 'BANNED' ? 8000 : undefined)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <teleport to="body">
    <transition name="modal">
      <div v-if="userState.authOpen" class="mask" @click.self="closeAuth">
        <div class="box">
          <button class="close" @click="closeAuth" aria-label="关闭">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m6 6 12 12M18 6 6 18" stroke-linecap="round" />
            </svg>
          </button>

          <div class="head">
            <span class="mark">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="#fff">
                <path d="M8 6.5v11l9-5.5-9-5.5Z" />
              </svg>
            </span>
            <h2>{{ isLogin ? '欢迎回来' : '加入追番' }}</h2>
            <p>{{ isLogin ? '登录后可跨设备同步观看记录' : invited ? '你收到了邀请，设好用户名和密码就能看' : inviteOnly ? '凭邀请码注册，注册后全部影片都能看' : '注册一个账号，收藏和进度都丢不了' }}</p>
          </div>

          <div class="tabs">
            <button :class="{ on: isLogin }" @click="switchMode('login')">登录</button>
            <button :class="{ on: !isLogin }" @click="switchMode('register')">注册</button>
          </div>

          <form @submit.prevent="submit">
            <label v-if="!isLogin && inviteOnly" class="field invite-field">
              <span>
                邀请码
                <em v-if="invited">已自动填好</em>
                <a v-else-if="inviteUrl" :href="inviteUrl" target="_blank" rel="noopener">获取邀请码</a>
              </span>
              <input v-model="inviteCode" type="text" autocomplete="off" autocapitalize="off" placeholder="一个邀请码只能注册一个账号" />
            </label>
            <label class="field">
              <span>用户名</span>
              <input v-model="username" type="text" autocomplete="username" placeholder="字母、数字或下划线" />
            </label>
            <label v-if="!isLogin" class="field">
              <span>昵称（可选）</span>
              <input v-model="nickname" type="text" placeholder="别人看到的名字" />
            </label>
            <label class="field">
              <span>密码</span>
              <input
                v-model="password"
                type="password"
                :autocomplete="isLogin ? 'current-password' : 'new-password'"
                placeholder="请输入密码"
              />
            </label>

            <label class="agree">
              <input v-model="agree" type="checkbox" />
              <span>我已阅读并同意用户协议与隐私政策</span>
            </label>

            <button class="btn btn-primary btn-block submit" type="submit" :disabled="submitting">
              {{ submitting ? '处理中…' : isLogin ? '登录' : '注册并登录' }}
            </button>
          </form>
        </div>
      </div>
    </transition>
  </teleport>
</template>

<style scoped>
.mask {
  position: fixed;
  inset: 0;
  z-index: 150;
  display: flex;
  padding: 20px;
  overflow-y: auto; /* 小屏手机放不下时可以滚动 */
  overscroll-behavior: contain;
  background: rgba(12, 12, 16, 0.5);
  backdrop-filter: blur(4px);
}
.box {
  position: relative;
  margin: auto;
  width: min(420px, 100%);
  padding: 28px 26px 24px;
  border-radius: 24px;
  background: var(--bg-elev);
  border: 1px solid var(--line);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.3);
}
.close {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--ink-3);
}
.close:hover {
  background: var(--bg-soft);
  color: var(--ink);
}
.head {
  text-align: center;
  margin-bottom: 18px;
}
.mark {
  width: 44px;
  height: 44px;
  margin: 0 auto 12px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: var(--shadow-brand);
}
.head h2 {
  margin: 0 0 6px;
  font-size: 20px;
  font-weight: 900;
}
.head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--ink-3);
}

.tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: 999px;
  background: var(--bg-soft);
  margin-bottom: 18px;
}
.tabs button {
  padding: 9px 0;
  border-radius: 999px;
  font-size: 13.5px;
  font-weight: 700;
  color: var(--ink-2);
  transition: all 0.2s;
}
.tabs button.on {
  background: var(--bg-elev);
  color: var(--brand-ink);
  box-shadow: var(--shadow-1);
}

.field {
  display: block;
  margin-bottom: 12px;
}
.field span {
  display: block;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--ink-2);
  margin-bottom: 7px;
}
.invite-field em {
  float: right;
  font-style: normal;
  font-weight: 600;
  color: var(--brand-ink);
}
.invite-field a {
  float: right;
  font-weight: 600;
  color: var(--brand-ink);
  text-decoration: underline;
}
.field input {
  width: 100%;
  height: 44px;
  padding: 0 14px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: var(--bg-soft);
  font-size: 14px;
  outline: none;
  transition: all 0.18s;
}
.field input:focus {
  border-color: var(--brand);
  background: var(--bg);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--brand) 16%, transparent);
}

.agree {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--ink-3);
  margin: 6px 0 16px;
  cursor: pointer;
}
.agree input {
  width: 15px;
  height: 15px;
  accent-color: var(--brand-strong);
}

.submit {
  height: 46px;
  font-size: 15px;
}

.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.22s ease;
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-active .box {
  animation: pop 0.24s ease;
}
@keyframes pop {
  from {
    transform: translateY(12px) scale(0.98);
  }
}
</style>
