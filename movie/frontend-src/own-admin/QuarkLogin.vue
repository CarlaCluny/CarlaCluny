<script setup>
import { onMounted, onUnmounted, ref } from 'vue'
import { renderSVG } from 'uqr'
import { call } from './api'

const emit = defineEmits(['done', 'error'])

const qr = ref(null) // { url, svg }
const expired = ref(false)
const pasting = ref(false)
const cookie = ref('')
const busy = ref(false)
let round = 0 // 每换一个二维码加一，旧的不再查

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function start() {
  const mine = ++round
  qr.value = null
  expired.value = false
  try {
    const { data } = await call('POST', '/login')
    if (mine !== round) return
    qr.value = { url: data.url, svg: renderSVG(data.url, { border: 2 }) }
    for (let i = 0; i < 150; i++) {
      await wait(2000)
      if (mine !== round) return
      const { done } = await call('GET', '/login/' + encodeURIComponent(data.token))
      if (mine !== round) return
      if (done) return emit('done')
    }
    expired.value = true
  } catch (e) {
    if (mine !== round) return
    expired.value = true
    emit('error', e.message)
  }
}

async function useCookie() {
  busy.value = true
  try {
    await call('POST', '/cookie', { cookie: cookie.value })
    emit('done')
  } catch (e) {
    emit('error', e.message)
  } finally {
    busy.value = false
  }
}

onMounted(start)
onUnmounted(() => round++)
</script>

<template>
  <div class="login">
    <div v-if="qr" class="qr" :class="{ expired }" v-html="qr.svg"></div>
    <div v-else class="qr wait">{{ expired ? '没拿到二维码' : '正在获取二维码…' }}</div>
    <div>
      <p>打开手机上的<strong>夸克 App</strong>，扫这个二维码并确认登录。</p>
      <p v-if="qr && !expired" class="tip">就在这台手机上操作？<a :href="qr.url" target="_blank" rel="noopener">点这里用夸克打开</a>，或者截图后在夸克里从相册识别。</p>
      <button v-if="expired" class="primary" @click="start">重新获取二维码</button>
      <p class="tip">登录信息加密后存在你自己的服务器上，不会发给访客。</p>
      <button class="link" @click="pasting = !pasting">扫不了码？粘贴 Cookie 登录</button>
      <template v-if="pasting">
        <p class="tip">电脑浏览器登录 pan.quark.cn，按 F12 打开「网络」，刷新后随便点一个请求，复制请求头里的整段 Cookie。</p>
        <textarea v-model="cookie" rows="3" placeholder="__pus=…; __puus=…"></textarea>
        <button :disabled="busy || !cookie" @click="useCookie">{{ busy ? '登录中…' : '用 Cookie 登录' }}</button>
      </template>
    </div>
  </div>
</template>
