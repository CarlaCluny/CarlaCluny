import { createApp } from 'vue'
import router, { preloadPages } from './router'
import App from './App.vue'
import { watchPosters } from './utils/poster'
import './styles/main.css'

watchPosters()
createApp(App).use(router).mount('#app')
preloadPages()
