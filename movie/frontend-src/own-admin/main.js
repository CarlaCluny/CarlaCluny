import { createApp } from 'vue'
import App from './App.vue'
import WishList from './WishList.vue'
import './style.css'

// 后台菜单的「自有资源」和「求片」用的是同一个页面文件，靠地址后面的 #wish 区分
const wish = location.hash === '#wish'
if (wish) document.title = '求片'
createApp(wish ? WishList : App).mount('#app')
