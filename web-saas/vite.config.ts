import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

// 新 SaaS SPA：构建产物输出到 web/spa/dist，由 nps 二进制 go:embed 并挂载在根路径 /。
// 开发期把 /api /captcha /pay /ws 代理到本地 nps（默认 8081）。
export default defineConfig({
  plugins: [react()],
  base: '/',
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    outDir: '../web/spa/dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5666,
    proxy: {
      '/api': { target: 'http://127.0.0.1:8081', changeOrigin: true, ws: true },
      '/captcha': { target: 'http://127.0.0.1:8081', changeOrigin: true },
      '/pay': { target: 'http://127.0.0.1:8081', changeOrigin: true },
    },
  },
})
