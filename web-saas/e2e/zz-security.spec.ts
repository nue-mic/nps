import { test, expect, request as pwRequest } from '@playwright/test'

// 安全回归：针对授权审计确认的缺陷，固化负向断言，防止回归。
// 全部经 API 直连，不依赖 UI。依赖 global-setup 已开启相关功能开关。

const base = process.env.NPS_BASE_URL || 'http://127.0.0.1:8081'

function uniq(p: string): string {
  return `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}

async function ctx() {
  return pwRequest.newContext({ baseURL: base })
}
async function register(api: Awaited<ReturnType<typeof ctx>>, u: string, p: string) {
  await api.post('/api/auth/register', { data: { username: u, password: p } })
}
async function token(api: Awaited<ReturnType<typeof ctx>>, u: string, p: string): Promise<string> {
  const r = await api.post('/api/auth/token', { data: { username: u, password: p } })
  return (await r.json()).data.access_token
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` })

test('安全：0 元免费试用每账号仅可领取一次（防无限叠加/复活实例）', async () => {
  const api = await ctx()
  const u = uniq('sec_trial')
  await register(api, u, 'SecPass_12345')
  const t = await token(api, u, 'SecPass_12345')

  const sf = await (await api.get('/api/saas/storefront', { headers: auth(t) })).json()
  let trialId: number | null = null
  for (const g of sf.data || []) for (const p of g.products || []) if (p.price_cents === 0) { trialId = p.id; break }
  test.skip(!trialId, '无 0 元试用商品，跳过')

  const first = await api.post('/api/saas/orders', { headers: auth(t), data: { product_id: trialId, qty: 1 } })
  expect(first.status()).toBe(200)
  const second = await api.post('/api/saas/orders', { headers: auth(t), data: { product_id: trialId, qty: 1 } })
  expect(second.status()).toBe(400)
  expect((await second.json()).error?.code).toBe('trial_claimed')
  await api.dispose()
})

test('安全：manual 支付回调未配密钥时 fail-closed（不可凭空充值结算）', async () => {
  const api = await ctx()
  const u = uniq('sec_pay')
  await register(api, u, 'SecPass_12345')
  const t = await token(api, u, 'SecPass_12345')

  const before = (await (await api.get('/api/saas/wallet', { headers: auth(t) })).json()).data?.balance_cents ?? 0
  const rc = await api.post('/api/saas/wallet/recharge', { headers: auth(t), data: { amount_cents: 50000, pay_channel: 'manual' } })
  const orderNo = (await rc.json()).data?.order_no
  expect(orderNo, '充值建单应成功').toBeTruthy()

  // 公开、无鉴权的回调端点：未配 epay_key 时 manual 必须拒绝，余额不得变动。
  const notify = await api.get(`/pay/notify/manual?out_trade_no=${orderNo}&money=500.00&token=whatever&trade_status=TRADE_SUCCESS`)
  expect((await notify.text()).trim()).not.toBe('success')

  const after = (await (await api.get('/api/saas/wallet', { headers: auth(t) })).json()).data?.balance_cents ?? 0
  expect(after).toBe(before)
  await api.dispose()
})

test('安全：订单详情跨租户越权读被拒（IDOR）', async () => {
  const api = await ctx()
  const ua = uniq('sec_a')
  const ub = uniq('sec_b')
  await register(api, ua, 'SecPass_12345')
  await register(api, ub, 'SecPass_12345')
  const ta = await token(api, ua, 'SecPass_12345')
  const tb = await token(api, ub, 'SecPass_12345')

  // A 建一笔充值单
  const rc = await api.post('/api/saas/wallet/recharge', { headers: auth(ta), data: { amount_cents: 10000, pay_channel: 'manual' } })
  const orderNo = (await rc.json()).data?.order_no
  expect(orderNo).toBeTruthy()

  // B 尝试读 A 的订单 → 必须 403
  const cross = await api.get(`/api/saas/orders/${orderNo}`, { headers: auth(tb) })
  expect(cross.status()).toBe(403)
  await api.dispose()
})
