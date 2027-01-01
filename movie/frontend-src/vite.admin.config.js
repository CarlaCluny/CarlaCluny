import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 后台「自有资源」页，单独打包，不影响前台的大小；后台用内嵌框架打开它
export default defineConfig({
  root: 'own-admin',
  plugins: [vue()],
  base: './',
  build: { outDir: '../../public/console/own', emptyOutDir: true },
  server: { port: 5174, proxy: { '/admin': 'http://127.0.0.1:3000' } }
})
