<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { remarkBadge, typeOf, yearOf } from '../utils/data'

const props = defineProps({
  vod: { type: Object, required: true },
  api: { type: String, default: '' },
  showInfo: { type: Boolean, default: true }
})

const route = useRoute()
const router = useRouter()

const poster = computed(() => props.vod.vod_pic || props.vod.pic || '')
const badge = computed(() => remarkBadge(props.vod))
const meta = computed(() => [typeOf(props.vod), yearOf(props.vod)].filter(Boolean).join(' · '))
const failed = computed(() => !poster.value)

function open() {
  router.push({
    name: 'detail',
    params: { id: props.vod.vod_id || props.vod.id },
    query: props.api ? { api: props.api } : {}
  })
}

function onError(e) {
  e.target.style.opacity = '0'
}
</script>

<template>
  <article class="card" @click="open">
    <div class="poster">
      <img v-if="poster" :src="poster" :alt="vod.vod_name" loading="lazy" decoding="async" @error="onError" />
      <div v-else class="poster-fallback">
        <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6">
          <rect x="3" y="5" width="18" height="14" rx="3" />
          <path d="M10 9.5v5l4.5-2.5L10 9.5Z" fill="currentColor" stroke="none" />
        </svg>
      </div>

      <span v-if="badge" class="badge">{{ badge }}</span>

      <div class="hover-layer">
        <span class="play-dot">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
            <path d="M8 5.5v13l11-6.5-11-6.5Z" />
          </svg>
        </span>
      </div>
    </div>
    <div class="info" v-if="showInfo">
      <h3 class="name ellipsis">{{ vod.vod_name }}</h3>
      <p class="meta ellipsis">{{ meta || '—' }}</p>
    </div>
  </article>
</template>

<style scoped>
.card {
  cursor: pointer;
  min-width: 0;
}
.poster {
  position: relative;
  aspect-ratio: 2 / 3;
  border-radius: var(--radius-m);
  overflow: hidden;
  background: var(--bg-soft);
  box-shadow: var(--shadow-1);
  transition: transform 0.22s ease, box-shadow 0.22s ease;
}
.card:hover .poster {
  transform: translateY(-4px);
  box-shadow: var(--shadow-2);
}
.poster img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.4s ease;
}
.card:hover .poster img {
  transform: scale(1.06);
}
.poster-fallback {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: var(--ink-3);
}

.badge {
  position: absolute;
  top: 8px;
  right: 8px;
  max-width: calc(100% - 16px);
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: 0 4px 12px rgba(253, 184, 51, 0.4);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hover-layer {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(12, 12, 16, 0.32);
  opacity: 0;
  transition: opacity 0.22s;
}
.card:hover .hover-layer {
  opacity: 1;
}
.play-dot {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #2a1c00;
  background: linear-gradient(135deg, var(--brand), var(--brand-strong));
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.3);
}

.info {
  padding: 9px 2px 0;
}
.name {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.35;
}
.meta {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--ink-3);
}

@media (max-width: 768px) {
  .name {
    font-size: 13px;
  }
  .meta {
    font-size: 11px;
  }
  .badge {
    font-size: 10px;
    padding: 2px 6px;
  }
}
</style>
