import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import precompress from './precompress.js'

// 构建产物直接输出到后端 express 的静态目录 public/
export default defineConfig({
  plugins: [vue(), precompress()],
  base: '/',
  build: {
    outDir: '../public',
    emptyOutDir: true,
    assetsDir: 'assets',
    chunkSizeWarningLimit: 1200
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '/auth': 'http://127.0.0.1:3000',
      '/admin': 'http://127.0.0.1:3000',
      '/vip': 'http://127.0.0.1:3000'
    }
  }
})
