import { request, type FullConfig } from '@playwright/test'

// 测试/演示环境：显式开启支付购买类功能开关（生产默认关闭），
// 以便购买/充值/支付类 e2e（p2/p5 等）正常运行。功能开关本身的开/关
// 行为由 zz-features.spec.ts 自包含验证。
export default async function globalSetup(_config: FullConfig) {
  const baseURL = process.env.NPS_BASE_URL || 'http://127.0.0.1:8081'
  const ctx = await request.newContext({ baseURL })
  try {
    const tokRes = await ctx.post('/api/auth/token', {
      data: { username: 'admin', password: 'admin123' },
    })
    if (!tokRes.ok()) return
    const tok = (await tokRes.json()).data.access_token
    // 测试环境将全部开关重置为开（既让购买/充值类用例可跑，也消除上一轮开关专测可能残留的关闭态）。
    await ctx.post('/api/saas/admin/settings', {
      headers: { Authorization: `Bearer ${tok}` },
      data: {
        feature_purchase: '1',
        feature_free_trial: '1',
        feature_wallet_recharge: '1',
        feature_online_pay: '1',
        feature_balance_pay: '1',
        feature_simulate_pay: '1',
        feature_checkin: '1',
        feature_redeem: '1',
        feature_ticket: '1',
        feature_self_cert: '1',
        feature_self_password: '1',
        feature_self_register: '1',
      },
    })
  } finally {
    await ctx.dispose()
  }
}
