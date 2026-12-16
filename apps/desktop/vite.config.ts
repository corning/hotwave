import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// Tauri 期望一个固定端口的开发服务器；浏览器调试时把 /api 代理到本机运行时，
// 让纯 Web 预览也能与真实 HotWave 运行时对话（桌面端本体走 Rust 代理）。
const proxy = {
  '/api': {
    target: process.env.HOTWAVE_RUNTIME_URL || 'http://127.0.0.1:8791',
    changeOrigin: true,
    configure: (p: any) => {
      // 运行时对非 GET 请求校验 Origin；Vite 代理转发时去掉浏览器 Origin，避免 403。
      p.on('proxyReq', (proxyReq: any) => {
        proxyReq.removeHeader('origin');
        proxyReq.removeHeader('referer');
      });
    },
  },
};

export default defineConfig({
  plugins: [vue()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    proxy,
  },
  preview: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    proxy,
  },
  build: {
    target: 'es2021',
    outDir: 'dist',
    emptyOutDir: true,
  },
});
