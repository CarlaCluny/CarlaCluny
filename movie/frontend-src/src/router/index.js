import { createRouter, createWebHashHistory } from 'vue-router'

const routes = [
  { path: '/', name: 'home', component: () => import('../views/Home.vue') },
  { path: '/list', name: 'list', component: () => import('../views/List.vue') },
  { path: '/detail/:id', name: 'detail', component: () => import('../views/Detail.vue') },
  { path: '/play/:id', name: 'play', component: () => import('../views/Play.vue') },
  { path: '/search', name: 'search', component: () => import('../views/Search.vue') },
  { path: '/history', name: 'history', component: () => import('../views/History.vue') },
  { path: '/user', name: 'user', component: () => import('../views/User.vue') },
  { path: '/vip', name: 'vip', component: () => import('../views/Vip.vue') },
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
