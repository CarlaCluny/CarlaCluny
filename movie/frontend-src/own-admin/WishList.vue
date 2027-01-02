<script setup>
import { onMounted, ref } from 'vue'
import { callWish } from './api'

const done = ref(0) // 正在看哪一栏：0 等待中，1 已完成
const list = ref([])
const counts = ref(null) // { waiting, finished }
const more = ref(false)
const busy = ref(0) // 正在处理哪一条
const problem = ref('')
let page = 1

/** next：接着往下加载；不带就从头读 */
async function load(next) {
  problem.value = ''
  const tab = done.value
  try {
    page = next ? page + 1 : 1
    const { data, waiting, finished, pageSize } = await callWish('GET', `/?done=${tab}&page=${page}`)
    if (tab !== done.value) return // 等的时候换到另一栏了
    const have = new Set(next ? list.value.map((w) => w.id) : [])
    list.value = (next ? list.value : []).concat(data.filter((w) => !have.has(w.id)))
    counts.value = { waiting, finished }
    more.value = data.length === pageSize
  } catch (e) {
    problem.value = e.message
  }
}

function open(tab) {
  done.value = tab
  list.value = []
  more.value = false
  load()
}

async function act(wish, method, data) {
  busy.value = wish.id
  problem.value = ''
  try {
    await callWish(method, '/' + wish.id, data)
    await load()
  } catch (e) {
    problem.value = e.message
  } finally {
    busy.value = 0
  }
}
const mark = (wish) => act(wish, 'PUT', { done: !wish.done })
const remove = (wish) => confirm(`删除「${wish.title}」？提的人那边也会一起消失。`) && act(wish, 'DELETE')

onMounted(() => load())
</script>

<template>
  <main>
    <h2>求片</h2>
    <div class="tabs">
      <button :class="{ primary: !done }" @click="open(0)">等待中{{ counts ? ` ${counts.waiting}` : '' }}</button>
      <button :class="{ primary: done }" @click="open(1)">已完成{{ counts ? ` ${counts.finished}` : '' }}</button>
    </div>
    <p v-if="problem" class="tip bad">{{ problem }} <button class="link" @click="load()">重试</button></p>
    <p v-else-if="counts && !list.length" class="tip">{{ done ? '还没有标记过已完成的。' : '现在没有等待处理的求片。' }}</p>
    <div v-for="w in list" :key="w.id" class="wish">
      <div class="wish-main">
        <strong>{{ w.title }}</strong>
        <p v-if="w.note" class="wish-note">{{ w.note }}</p>
        <p class="tip">{{ w.username ? `${w.nickname || w.username}（UID ${w.uid}）` : '账号已删除' }} · {{ w.created }} 提交{{ w.done ? ` · ${w.finished} 完成` : '' }}</p>
      </div>
      <div class="wish-do">
        <button :class="{ primary: !w.done }" :disabled="!!busy" @click="mark(w)">{{ w.done ? '改回等待中' : '标记已完成' }}</button>
        <button class="danger" :disabled="!!busy" @click="remove(w)">删除</button>
      </div>
    </div>
    <button v-if="more" @click="load(true)">加载更多</button>
  </main>
</template>
