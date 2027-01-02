<script setup>
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { call } from './api'
import QuarkLogin from './QuarkLogin.vue'

const BLANK = { link: '', passcode: '', name: '', pic: '', type_name: '', year: '', area: '', remarks: '', actor: '', director: '', content: '' }
const INFO = [
  ['type_name', '分类'],
  ['year', '年份'],
  ['area', '地区'],
  ['remarks', '角标（不填显示集数）']
]

const account = ref({})
const settings = reactive({ title: '', mode: 'auto', relayMax: 5 })
const list = ref([])
const loaded = ref(false)
const space = ref(null)
const signingIn = ref(false)

const form = reactive({ ...BLANK })
const editing = ref(0) // 正在改哪一部，0 是新增
const preview = ref(null) // 读到的选集
const matches = ref(null) // 找到的封面和资料
const picked = ref(null) // 用的是哪一个
const showAll = ref(false)
const busy = ref('') // 正在做的事，按钮据此显示进度
const note = ref(null) // { text, bad }
let noteTimer

function say(text, bad = false, stay = bad ? 20000 : 4000) {
  note.value = { text, bad }
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => (note.value = null), stay)
}

/** 做一件事：期间按钮变灰，失败时把原因显示出来 */
async function run(name, work) {
  if (busy.value) return
  busy.value = name
  try {
    await work()
  } catch (e) {
    say(e.message, true)
  } finally {
    busy.value = ''
  }
}

async function load() {
  const data = await call('GET', '/')
  account.value = data.account
  Object.assign(settings, data.settings)
  list.value = data.list
  clearTimeout(savingTimer)
  if (data.list.some((v) => v.saving)) savingTimer = setTimeout(watchSaving, 3000)
  loaded.value = true
  space.value = null
  if (data.account.signedIn && !data.account.expired) space.value = (await call('GET', '/capacity').catch(() => ({}))).data
}

const gb = (n) => (n / 1024 ** 3).toFixed(n > 1e11 ? 0 : 1) + ' GB'
const spaceText = computed(() => (space.value?.total ? `空间 ${gb(space.value.used)} / ${gb(space.value.total)}` : ''))
const files = computed(() => (showAll.value ? preview.value.episodes : preview.value.episodes.slice(0, 8)))

function signedIn() {
  signingIn.value = false
  say('夸克登录成功')
  load().catch((e) => say(e.message, true))
}

const signOut = () =>
  confirm('退出后自有资源都会放不了，确定吗？') &&
  run('signOut', async () => {
    await call('DELETE', '/login')
    await load()
  })

const saveSettings = () =>
  run('settings', async () => {
    Object.assign(settings, (await call('PUT', '/settings', settings)).settings)
    say('已保存')
  })

/* ---------------- 添加和修改 ---------------- */

function reset() {
  Object.assign(form, BLANK)
  editing.value = 0
  preview.value = matches.value = picked.value = null
  showAll.value = false
}

const readShare = () =>
  run('read', async () => {
    preview.value = await call('POST', '/preview', { link: form.link, passcode: form.passcode })
    showAll.value = false
    if (!form.name) form.name = preview.value.name
    if (form.pic || !form.name) return
    await findInfo().catch(() => {})
    // 片名完全一样的只有一部就直接用，有重名的让人选
    const same = (matches.value || []).filter((m) => sameName(m.name, form.name))
    if (same.filter((m) => m.id).length === 1 || (same.length && !same[0].id)) {
      await fill(same[0])
      picked.value = same[0]
    }
  })

async function findInfo() {
  const { data, message } = await call('GET', '/match?name=' + encodeURIComponent(form.name))
  matches.value = data
  picked.value = null
  if (message) say(message, true)
}
const searchInfo = () => run('match', findInfo)

const sameName = (a, b) => a.replace(/\s+/g, '').toLowerCase() === b.replace(/\s+/g, '').toLowerCase()

/** 从手机或电脑选一张图，先压小再传 */
const upload = (e) => {
  const [file] = e.target.files
  e.target.value = ''
  if (file) run('upload', async () => (form.pic = (await call('POST', '/cover', { image: await shrink(file) })).pic))
}

async function shrink(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {
      throw new Error('打不开这张图片，请换 JPG 或 PNG')
    })
    const scale = Math.min(1, 600 / img.naturalWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff' // 透明的地方存成 JPG 会变黑
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 用找到的这部的封面和资料，片名不动 */
async function fill({ id, name, from, ...info }) {
  picked.value = null
  if (id) {
    // 豆瓣的搜索结果只有小图和年份，资料和封面再取一次
    const { data, message } = await call('POST', '/douban/' + id)
    info = data
    if (message) say(message, true)
  }
  Object.assign(form, info)
}
const pick = (found) =>
  run('pick', async () => {
    await fill(found)
    picked.value = found
  })

const submit = () =>
  run('submit', async () => {
    const isNew = !editing.value
    const res = await call(isNew ? 'POST' : 'PUT', isNew ? '/vods' : `/vods/${editing.value}`, form)
    say(isNew ? `已添加「${form.name}」，共 ${res.episodes} 集` : '已保存')
    reset()
    await load()
  })

function edit(vod) {
  reset()
  for (const key of Object.keys(BLANK)) form[key] = vod[key] || ''
  editing.value = vod.id
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const toggle = (vod) =>
  run('toggle' + vod.id, async () => {
    await call('PUT', `/vods/${vod.id}`, { online: !vod.online })
    await watchSaving()
  })

const refresh = (vod) =>
  run('refresh' + vod.id, async () => {
    const { episodes, added } = await call('POST', `/vods/${vod.id}/refresh`)
    say(added > 0 ? `「${vod.name}」多了 ${added} 集，现在共 ${episodes} 集` : `「${vod.name}」没有新集，共 ${episodes} 集`)
    await load()
  })

const test = (vod) =>
  run('test' + vod.id, async () => {
    const { data } = await call('POST', `/vods/${vod.id}/test`)
    watchSaving() // 试播会转存第一集，更新一下已存的集数
    if (!data.success) throw new Error([`「${vod.name}」放不了：${data.message}`, data.detail].filter(Boolean).join('\n'))
    const way = data.direct ? '直接连夸克，不占服务器带宽' : '由服务器转发，占服务器带宽'
    say([`「${vod.name}」可以播放，${way}`, data.detail].filter(Boolean).join('\n'), false, 20000)
  })

/* ---------------- 提前转存 ---------------- */

const saveAll = (vod) => {
  const free = space.value?.total ? space.value.total - space.value.used : Infinity
  const ask = `把「${vod.name}」还没存的 ${vod.episodes - vod.saved} 集都存到你的夸克网盘，要占 ${gb(vod.unsaved_size)}` + (free < Infinity ? `，网盘还剩 ${gb(free)}` : '') + '。'
  if (vod.unsaved_size > free) return say(ask + '空间不够，请先清理网盘。', true)
  if (!confirm(ask + '确定吗？')) return
  run('save' + vod.id, async () => {
    await call('POST', `/vods/${vod.id}/save`)
    await watchSaving()
  })
}

/** 有影片正在转存时，每隔几秒更新一次进度 */
let savingTimer
async function watchSaving() {
  clearTimeout(savingTimer)
  const data = await call('GET', '/').catch(() => null)
  if (data) list.value = data.list
  if (list.value.some((v) => v.saving)) savingTimer = setTimeout(watchSaving, 3000)
}

const remove = (vod) =>
  confirm(`删除「${vod.name}」？夸克网盘里的文件不会动。`) &&
  run('remove' + vod.id, async () => {
    await call('DELETE', `/vods/${vod.id}`)
    if (editing.value === vod.id) reset()
    await load()
  })

onMounted(() => load().catch((e) => say(e.message, true)))
onUnmounted(() => {
  clearTimeout(noteTimer)
  clearTimeout(savingTimer)
})
</script>

<template>
  <main>
    <section class="card">
      <h2>夸克账号</h2>
      <div v-if="loaded" class="account">
        <p>
          <span class="state" :class="{ on: account.signedIn && !account.expired, bad: account.expired }">
            {{ !account.signedIn ? '没有登录' : account.expired ? '登录已失效' : '已登录' }}
          </span>
          <strong v-if="account.signedIn">{{ account.nickname }}</strong>
          <span class="tip">{{ spaceText }}</span>
        </p>
        <div>
          <button class="primary" @click="signingIn = !signingIn">{{ signingIn ? '收起' : account.signedIn ? '重新登录' : '登录夸克' }}</button>
          <button v-if="account.signedIn" :disabled="!!busy" @click="signOut">退出</button>
        </div>
      </div>
      <QuarkLogin v-if="signingIn" @done="signedIn" @error="(text) => say(text, true)" />
    </section>

    <section class="card">
      <h2>{{ editing ? '修改影片' : '添加影片' }}</h2>
      <label>
        分享链接
        <textarea v-model="form.link" rows="2" placeholder="把夸克分享的整段文字粘贴进来就行，会自动认出链接和提取码"></textarea>
      </label>
      <div class="line">
        <label class="short">提取码<input v-model="form.passcode" placeholder="没有就不填" maxlength="12" /></label>
        <button :class="{ primary: !preview }" :disabled="!!busy || !form.link" @click="readShare">{{ busy === 'read' ? '读取中…' : '读取分享' }}</button>
        <button v-if="editing" @click="reset">取消修改</button>
      </div>

      <div v-if="preview" class="files">
        <p>
          找到 <strong>{{ preview.episodes.length }}</strong> 个视频
          <button v-if="preview.episodes.length > 8" class="link" @click="showAll = !showAll">{{ showAll ? '收起' : '全部显示' }}</button>
        </p>
        <ol>
          <li v-for="(f, i) in files" :key="i"><b>{{ f.title }}</b><span>{{ f.file }}</span></li>
        </ol>
      </div>

      <div class="line">
        <label>片名<input v-model="form.name" maxlength="200" placeholder="会自动认出来，也可以自己填" @keydown.enter="!$event.isComposing && searchInfo()" /></label>
        <button :class="{ primary: preview && !form.pic }" :disabled="!!busy || !form.name" @click="searchInfo">{{ busy === 'match' ? '查找中…' : '搜豆瓣封面和资料' }}</button>
      </div>
      <template v-if="preview || editing || matches">
        <div v-if="matches" class="matches">
          <p v-if="!matches.length" class="tip">豆瓣和采集源里都没有找到，可以在下面上传一张封面，不填也能用</p>
          <button v-for="(m, i) in matches" :key="i" :class="{ on: picked === m }" :disabled="!!busy" @click="pick(m)">
            <img :src="m.pic" alt="" loading="lazy" />
            <span>{{ m.name }}</span>
            <small>{{ [m.from, m.year].filter(Boolean).join(' · ') }}</small>
          </button>
        </div>
        <div class="poster-line">
          <img v-if="form.pic" :src="form.pic" alt="" />
          <label>封面图片地址<input v-model="form.pic" placeholder="https:// 开头，或者上传一张" /></label>
          <label class="upload" :class="{ busy: !!busy }">
            {{ busy === 'upload' ? '上传中…' : '上传图片' }}
            <input type="file" accept="image/*" :disabled="!!busy" @change="upload" />
          </label>
        </div>
        <div class="grid">
          <label v-for="[key, text] in INFO" :key="key">{{ text }}<input v-model="form[key]" maxlength="50" /></label>
        </div>
        <label>演员<input v-model="form.actor" /></label>
        <label>导演<input v-model="form.director" /></label>
        <label>简介<textarea v-model="form.content" rows="3"></textarea></label>
        <button class="primary" :disabled="!!busy || !form.name || (!editing && !form.link)" @click="submit">
          {{ busy === 'submit' ? '保存中…' : editing ? '保存修改' : '添加' }}
        </button>
      </template>
    </section>

    <section class="card">
      <h2>已添加（{{ list.length }}）</h2>
      <p v-if="loaded && !list.length" class="tip">还没有影片。先登录夸克，再粘贴分享链接添加。</p>
      <div v-for="v in list" :key="v.id" class="vod" :class="{ off: !v.online }">
        <img v-if="v.pic" :src="v.pic" alt="" loading="lazy" />
        <span v-else class="no-pic"></span>
        <div class="vod-main">
          <strong>{{ v.name }}</strong>
          <span class="tip">{{ v.episodes }} 集 · {{ v.updated }}{{ v.online ? '' : ' · 已下架' }}</span>
          <p class="tip" :class="{ bad: v.saveError && !v.saving }">
            {{ v.saved >= v.episodes ? '全部存到网盘了' : `${v.saving ? '正在转存，' : ''}已存 ${v.saved} / ${v.episodes} 集` }}{{ v.saveError && !v.saving ? `，${v.saveError}` : '' }}
          </p>
          <div class="vod-do">
            <button :disabled="!!busy" @click="test(v)">{{ busy === 'test' + v.id ? '试播中…' : '试播' }}</button>
            <button v-if="v.saved < v.episodes" :disabled="!!busy || v.saving" @click="saveAll(v)">{{ v.saving ? '转存中…' : '提前转存' }}</button>
            <button :disabled="!!busy" @click="refresh(v)">{{ busy === 'refresh' + v.id ? '读取中…' : '更新集数' }}</button>
            <button :disabled="!!busy" @click="edit(v)">修改</button>
            <button :disabled="!!busy" @click="toggle(v)">{{ v.online ? '下架' : '上架' }}</button>
            <button class="danger" :disabled="!!busy" @click="remove(v)">删除</button>
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>播放设置</h2>
      <div class="grid">
        <label>前台显示的名称<input v-model="settings.title" maxlength="20" /></label>
        <label>
          播放方式
          <select v-model="settings.mode">
            <option value="auto">直接连夸克，不通再由服务器转发</option>
            <option value="relay">全部由服务器转发</option>
          </select>
        </label>
        <label>最多几个人同时转发<input v-model.number="settings.relayMax" type="number" min="0" max="500" /></label>
      </div>
      <p class="tip">夸克多半不让用户直接连，要由服务器转发，占服务器带宽：点「试播」会写明每人占多少，人数不要超过带宽能承受的。填 0 就是不转发，直接连不上的就放不了。</p>
      <button class="primary" :disabled="!!busy" @click="saveSettings">{{ busy === 'settings' ? '保存中…' : '保存设置' }}</button>
    </section>

    <div v-if="note" class="note" :class="{ bad: note.bad }" role="status" @click="note = null">{{ note.text }}</div>
  </main>
</template>
