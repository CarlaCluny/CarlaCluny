<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { poster } from '../utils/poster'

const props = defineProps({
  slides: { type: Array, default: () => [] },
  interval: { type: Number, default: 5200 }
})

const router = useRouter()
const index = ref(0)
const failed = ref({})
const wanted = ref(new Set([0])) // 只加载正在看的和下一张，不一次全下
let timer = null

const count = computed(() => props.slides.length)

function go(i) {
  if (!count.value) return
  index.value = (i + count.value) % count.value
  want(index.value)
  restart()
}

function want(i) {
  wanted.value.add(i).add((i + 1) % count.value)
}

function next() {
  go(index.value + 1)
}
function prev() {
  go(index.value - 1)
}

function restart() {
  clearInterval(timer)
  if (count.value > 1) timer = setInterval(() => go(index.value + 1), props.interval)
}

function open(slide) {
  const url = (slide?.url || '').trim()
  if (!url) return
  if (/^https?:\/\//i.test(url)) window.open(url, '_blank')
  else router.push(url)
}

watch(
  () => props.slides.length,
  () => {
    index.value = 0
    wanted.value = new Set([0])
    restart()
  }
)

onMounted(restart)
onUnmounted(() => clearInterval(timer))

/* 触摸滑动 */
let startX = 0
function touchStart(e) {
  startX = e.touches[0].clientX
  clearInterval(timer)
}
function touchEnd(e) {
  const dx = e.changedTouches[0].clientX - startX
  if (Math.abs(dx) > 42) (dx < 0 ? next : prev)()
  restart()
}
</script>

<template>
  <div v-if="count" class="hero" @touchstart.passive="touchStart" @touchend.passive="touchEnd">
    <transition-group name="hero-fade" tag="div" class="stage">
      <div
        v-for="(s, i) in slides"
        v-show="i === index"
        :key="s.img + i"
        class="slide"
        @click="open(s)"
        :class="{ clickable: !!s.url }"
      >
        <img
          v-if="s.img && !failed[s.img] && wanted.has(i)"
          v-bind="poster(s.img, 720)"
          :alt="s.name"
          :fetchpriority="i ? 'auto' : 'high'"
          decoding="async"
          @load="i === index && want(i)"
          @error="failed[s.img] = true"
        />
        <div v-else class="slide-fallback"></div>
        <div class="shade"></div>
        <div class="caption">
          <span class="tag">独家推荐</span>
          <h2 class="title">{{ s.name }}</h2>
          <p v-if="s.info" class="desc clamp-2">{{ s.info }}</p>
          <span v-if="s.url" class="cta">
            立即观看
            <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
              <path d="M8 5.5v13l11-6.5-11-6.5Z" />
            </svg>
          </span>
        </div>
      </div>
    </transition-group>

    <div v-if="count > 1" class="dots">
      <button
        v-for="(s, i) in slides"
        :key="'d' + i"
        class="dot"
        :class="{ on: i === index }"
        @click.stop="go(i)"
        :aria-label="`第${i + 1}张`"
      ></button>
    </div>

    <template v-if="count > 1">
      <button class="arrow left hide-mobile" @click.stop="prev" aria-label="上一张">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="m14 6-6 6 6 6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <button class="arrow right hide-mobile" @click.stop="next" aria-label="下一张">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="m10 6 6 6-6 6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
    </template>
  </div>
</template>

<style scoped>
.hero {
  position: relative;
  border-radius: var(--radius-xl);
  overflow: hidden;
  aspect-ratio: 16 / 7.2;
  background: var(--bg-soft);
  box-shadow: var(--shadow-2);
}
.stage,
.slide {
  position: absolute;
  inset: 0;
}
.slide {
  display: block;
}
.slide.clickable {
  cursor: pointer;
}
.slide img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.02);
}
.slide-fallback {
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, #2b2d36, #1b1c22);
}
.shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgba(10, 10, 14, 0.82) 0%,
    rgba(10, 10, 14, 0.5) 42%,
    rgba(10, 10, 14, 0.05) 78%
  );
}
.caption {
  position: absolute;
  left: clamp(20px, 4vw, 46px);
  bottom: clamp(20px, 3.4vw, 42px);
  right: 30%;
  color: #fff;
}
.tag {
  display: inline-block;
  padding: 4px 11px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 800;
  letter-spacing: 0.4px;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
}
.title {
  margin: 12px 0 8px;
  font-size: clamp(21px, 3.4vw, 36px);
  font-weight: 900;
  letter-spacing: 0.4px;
  text-shadow: 0 4px 22px rgba(0, 0, 0, 0.45);
  line-height: 1.18;
}
.desc {
  margin: 0 0 16px;
  font-size: clamp(12.5px, 1.3vw, 14.5px);
  line-height: 1.65;
  color: rgba(255, 255, 255, 0.82);
  max-width: 560px;
}
.cta {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 20px;
  border-radius: 999px;
  font-size: 13.5px;
  font-weight: 800;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: 0 12px 26px rgba(253, 184, 51, 0.4);
}

.dots {
  position: absolute;
  left: clamp(20px, 4vw, 46px);
  bottom: 16px;
  display: flex;
  gap: 7px;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.42);
  transition: all 0.24s;
}
.dot.on {
  width: 22px;
  background: var(--brand);
}

.arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #fff;
  background: rgba(12, 12, 16, 0.34);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.18);
  opacity: 0;
  transition: all 0.22s;
}
.hero:hover .arrow {
  opacity: 1;
}
.arrow:hover {
  background: rgba(253, 184, 51, 0.9);
  color: #2a1c00;
}
.arrow.left {
  left: 14px;
}
.arrow.right {
  right: 14px;
}

.hero-fade-enter-active,
.hero-fade-leave-active {
  transition: opacity 0.5s ease;
}
.hero-fade-enter-from,
.hero-fade-leave-to {
  opacity: 0;
}

@media (max-width: 768px) {
  .hero {
    aspect-ratio: 16 / 10;
    border-radius: var(--radius-l);
  }
  .caption {
    right: 16px;
    bottom: 28px;
  }
  .desc {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin-bottom: 12px;
  }
  .cta {
    padding: 8px 16px;
    font-size: 12.5px;
  }
  .dots {
    bottom: 12px;
    left: 16px;
  }
}
</style>
