import { test, expect, request as pwRequest } from '@playwright/test'

// pool_bind 回归：购买 pool_bind 商品 → 入池(unbound) → 绑定到自有实例 → 重复绑定被拒 + 跨租户隔离。
const base = process.env.NPS_BASE_URL || 'http://127.0.0.1:8081'

function uniq(p: string): string {
  return `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}
async function ctx() {
  return pwRequest.newContext({ baseURL: base })
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` })

test('pool_bind：购买入池 → 绑定实例 → 重复绑定被拒 → 跨租户隔离', async () => {
  const api = await ctx()
  const u = uniq('pb')
  await api.post('/api/auth/register', { data: { username: u, password: 'PbPass_12345' } })
  const t = (await (await api.post('/api/auth/token', { data: { username: u, password: 'PbPass_12345' } })).json()).data.access_token

  // 找 pool_bind 商品
  const sf = await (await api.get('/api/saas/storefront', { headers: auth(t) })).json()
  let prodId: number | null = null
  for (const g of sf.data || []) for (const p of g.products || []) if (p.provision_mode === 'pool_bind') { prodId = p.id; break }
  test.skip(!prodId, '无 pool_bind 商品')

  // 下单 + 模拟支付 → 入池
  const order = (await (await api.post('/api/saas/orders', { headers: auth(t), data: { product_id: prodId, qty: 1, pay_channel: 'manual' } })).json()).data
  expect(order?.order_no).toBeTruthy()
  const sim = await api.post(`/api/saas/orders/${order.order_no}/actions/simulate-pay`, { headers: auth(t) })
  expect(sim.status()).toBe(200)

  // 入池：1 条 unbound
  const pkgs = (await (await api.get('/api/saas/packages', { headers: auth(t) })).json()).data || []
  const unbound = pkgs.find((p: any) => p.status === 'unbound')
  expect(unbound, '购买后应有 unbound 套餐').toBeTruthy()

  // 自有实例
  const clients = (await (await api.get('/api/clients', { headers: auth(t) })).json()).data || []
  const cid = clients[0]?.id
  expect(cid).toBeTruthy()

  // 绑定 → bound
  const bind = await api.post(`/api/saas/packages/${unbound.id}/actions/bind`, { headers: auth(t), data: { client_id: cid } })
  expect(bind.status()).toBe(200)
  expect((await bind.json()).data?.status).toBe('bound')

  // 重复绑定 → 400 package_not_bindable
  const again = await api.post(`/api/saas/packages/${unbound.id}/actions/bind`, { headers: auth(t), data: { client_id: cid } })
  expect(again.status()).toBe(400)
  expect((await again.json()).error?.code).toBe('package_not_bindable')

  // 跨租户：另一用户看不到该套餐
  const ub = uniq('pbb')
  await api.post('/api/auth/register', { data: { username: ub, password: 'PbPass_12345' } })
  const tb = (await (await api.post('/api/auth/token', { data: { username: ub, password: 'PbPass_12345' } })).json()).data.access_token
  const otherPkgs = (await (await api.get('/api/saas/packages', { headers: auth(tb) })).json()).data || []
  expect(otherPkgs.length).toBe(0)

  await api.dispose()
})
