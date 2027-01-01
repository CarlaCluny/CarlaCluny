import { createRouter, createWebHashHistory } from 'vue-router'

// 邮件里的邀请链接是 /?invite=邀请码（带 # 的地址在有些邮箱里会被截断），打开后转到邀请码页
const invited = new URLSearchParams(window.location.search).get('invite')
if (invited) {
  window.history.replaceState(null, '', `${window.location.pathname}#/invite?code=${encodeURIComponent(invited)}`)
}

const routes = [
  { path: '/', name: 'home', component: () => import('../views/Home.vue') },
  { path: '/list', name: 'list', component: () => import('../views/List.vue') },
  { path: '/detail/:id', name: 'detail', component: () => import('../views/Detail.vue') },
  { path: '/play/:id', name: 'play', component: () => import('../views/Play.vue') },
  { path: '/search', name: 'search', component: () => import('../views/Search.vue') },
  { path: '/history', name: 'history', component: () => import('../views/History.vue') },
  { path: '/user', name: 'user', component: () => import('../views/User.vue') },
  { path: '/invite', name: 'invite', component: () => import('../views/Invite.vue') },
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
