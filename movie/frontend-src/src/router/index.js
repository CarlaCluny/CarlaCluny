import { createRouter, createWebHashHistory } from 'vue-router'
import Home from '../views/Home.vue' // 首页和主程序一起下，少等一轮

// 邮件里的邀请链接是 /?invite=邀请码（带 # 的地址在有些邮箱里会被截断），打开后转到邀请码页
const invited = new URLSearchParams(window.location.search).get('invite')
if (invited) {
  window.history.replaceState(null, '', `${window.location.pathname}#/invite?code=${encodeURIComponent(invited)}`)
}

const pages = {
  list: () => import('../views/List.vue'),
  detail: () => import('../views/Detail.vue'),
  play: () => import('../views/Play.vue'),
  search: () => import('../views/Search.vue'),
  history: () => import('../views/History.vue'),
  user: () => import('../views/User.vue'),
  invite: () => import('../views/Invite.vue'),
  wish: () => import('../views/Wish.vue')
}

/** 当前页面显示完、浏览器空下来以后，把其他页面先下好，点进去就不用等 */
export function preloadPages() {
  if (navigator.connection?.saveData) return
  const run = () => Object.values(pages).forEach((load) => load().catch(() => {}))
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 800))
  if (document.readyState === 'complete') idle(run)
  else window.addEventListener('load', () => idle(run), { once: true })
}

const routes = [
  { path: '/', name: 'home', component: Home },
  { path: '/list', name: 'list', component: pages.list },
  { path: '/detail/:id', name: 'detail', component: pages.detail },
  { path: '/play/:id', name: 'play', component: pages.play },
  { path: '/search', name: 'search', component: pages.search },
  { path: '/history', name: 'history', component: pages.history },
  { path: '/user', name: 'user', component: pages.user },
  { path: '/invite', name: 'invite', component: pages.invite },
  { path: '/wish', name: 'wish', component: pages.wish },
  { path: '/vip', redirect: '/invite' }, // 旧链接
  { path: '/:pathMatch(.*)*', name: 'notfound', component: () => import('../views/NotFound.vue') }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior(to, from, saved) {
    if (saved) return saved
    return { top: 0 }
  }
})

export default router
