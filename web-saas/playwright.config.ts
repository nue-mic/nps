import { defineConfig } from '@playwright/test'

// P0 端到端：针对已启动的 nps 二进制（内嵌 SPA）在 http://127.0.0.1:8081 运行。
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // 全部用例共享同一个有状态 nps 后端（全局功能开关 / 共享数据）；zz-features 会临时
  // 关闭开关，与依赖开关的用例并行会产生竞态。故强制单 worker 串行，避免跨文件并发。
  fullyParallel: false,
  workers: 1,
  retries: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.NPS_BASE_URL || 'http://127.0.0.1:8081',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
})
