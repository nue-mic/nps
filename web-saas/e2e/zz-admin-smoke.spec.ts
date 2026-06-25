import { test, expect, type APIRequestContext, type Page } from '@playwright/test'

// 补盲：管理端写操作 CRUD 流转（e2e p3 仅验证页面渲染，未验证增删改交互）+ 全路由渲染巡检。
// 跑法：npx playwright test zz-admin-smoke.spec.ts --workers=1

async function adminToken(request: APIRequestContext): Promise<string> {
  const r = await request.post('/api/auth/token', { data: { username: 'admin', password: 'admin123' } })
  expect(r.ok(), `登录失败 ${r.status()}`).toBeTruthy()
  return (await r.json()).data.access_token
}

async function adminLogin(page: Page) {
  await page.goto('/login')
  await page.getByPlaceholder('用户名').fill('admin')
  await page.getByPlaceholder('密码').fill('admin123')
  await page.getByTestId('login-submit').click()
  await page.waitForURL('**/dashboard')
}

test('管理端写操作 smoke：渠道/服务器/商品/调余额/批量续费/工单关闭 全流转', async ({ request }) => {
  const tok = await adminToken(request)
  const H = { Authorization: `Bearer ${tok}` }
  const post = (url: string, data?: unknown) => request.post(url, { headers: H, data })
  const get = (url: string) => request.get(url, { headers: H })
  const body = async (r: import('@playwright/test').APIResponse) => ({ ok: r.ok(), status: r.status(), json: await r.json().catch(() => null) })

  // ---------- 渠道 CRUD ----------
  let res = await body(await post('/api/saas/admin/channels', { name: 'smoke渠道', commission_rate: 150, remark: 'e2e-smoke' }))
  expect(res.ok, `建渠道 ${res.status} ${JSON.stringify(res.json)}`).toBeTruthy()
  const chId = res.json.data.id
  expect(chId).toBeTruthy()
  res = await body(await get('/api/saas/admin/channels'))
  expect((res.json.data as { id: number }[]).some((c) => c.id === chId), '渠道列表应含新建项').toBeTruthy()
  expect((await body(await post(`/api/saas/admin/channels/${chId}/actions/delete`))).ok, '删渠道').toBeTruthy()

  // ---------- 服务器 CRUD ----------
  res = await body(await post('/api/saas/admin/servers', { name: 'smoke节点', region: '上海', isp: 'BGP', bandwidth_mbps: 100 }))
  expect(res.ok, `建服务器 ${res.status} ${JSON.stringify(res.json)}`).toBeTruthy()
  const svId = res.json.data.id
  res = await body(await get('/api/saas/admin/servers'))
  expect((res.json.data as { id: number }[]).some((s) => s.id === svId), '服务器列表应含新建项').toBeTruthy()
  expect((await body(await post(`/api/saas/admin/servers/${svId}/actions/delete`))).ok, '删服务器').toBeTruthy()

  // ---------- 商品 create/update/delete ----------
  res = await body(await get('/api/saas/admin/products'))
  const groupId = res.json.data?.groups?.[0]?.id
  expect(groupId, '需至少一个商品分组').toBeTruthy()
  res = await body(
    await post('/api/saas/admin/products', {
      group_id: groupId,
      name: 'smoke套餐',
      type: 'subscription',
      price_cents: 1000,
      duration_days: 30,
      status: 1,
    }),
  )
  expect(res.ok, `建商品 ${res.status} ${JSON.stringify(res.json)}`).toBeTruthy()
  const prodId = res.json.data.id
  expect((await body(await post(`/api/saas/admin/products/${prodId}/actions/update`, { price_cents: 2000 }))).ok, '改商品价').toBeTruthy()
  expect((await body(await post(`/api/saas/admin/products/${prodId}/actions/delete`))).ok, '删商品').toBeTruthy()

  // ---------- 用户：调余额 + 批量续费 ----------
  const uname = `smoke_u${Date.now().toString(36)}`
  res = await body(await post('/api/users', { username: uname, password: 'Smoke_12345' }))
  expect(res.ok, `建用户 ${res.status} ${JSON.stringify(res.json)}`).toBeTruthy()
  const uid = res.json.data?.id ?? res.json.data?.Id
  expect(uid, `新用户 id 缺失: ${JSON.stringify(res.json)}`).toBeTruthy()
  expect((await body(await post(`/api/saas/admin/users/${uid}/actions/adjust-balance`, { amount_cents: 5000, remark: 'smoke充值' }))).ok, '调余额').toBeTruthy()
  expect((await body(await post('/api/saas/admin/users/actions/bulk-renew', { user_ids: [uid], days: 30 }))).ok, '批量续费').toBeTruthy()

  // ---------- 工单关闭（自包含：建专属用户→提工单→关闭，避免影响其它用例）----------
  const tu = `smoke_t${Date.now().toString(36)}`
  expect((await body(await post('/api/users', { username: tu, password: 'Smoke_12345' }))).ok, '建工单用户').toBeTruthy()
  const utokRes = await body(await request.post('/api/auth/token', { data: { username: tu, password: 'Smoke_12345' } }))
  const UH = { Authorization: `Bearer ${utokRes.json.data.access_token}` }
  const tk = await body(await request.post('/api/saas/tickets', { headers: UH, data: { subject: 'smoke工单', content: 'e2e 自检' } }))
  expect(tk.ok, `提工单 ${tk.status} ${JSON.stringify(tk.json)}`).toBeTruthy()
  const tkId = tk.json.data.id
  expect((await body(await post(`/api/saas/admin/tickets/${tkId}/actions/close`))).ok, '关闭工单').toBeTruthy()
})

test('全部页面渲染巡检：23 路由无 JS 异常 / 无白屏 / 不被踢回登录', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await adminLogin(page)

  const routes = [
    '/dashboard', '/instances', '/tunnels', '/hosts', '/store', '/wallet',
    '/orders', '/packages', '/redeem', '/tickets', '/account', '/tutorial',
    '/admin/products', '/admin/orders', '/admin/codes', '/admin/channels',
    '/admin/servers', '/admin/users', '/admin/tickets', '/admin/settings', '/admin/audit',
  ]

  for (const route of routes) {
    await page.goto(route)
    // 未被 401 踢回登录页
    await expect(page, `路由 ${route} 被重定向到登录`).toHaveURL(new RegExp(`${route.replace(/\//g, '\\/')}$`))
    // 主内容区渲染（非白屏）
    await expect(
      page.locator('.ant-pro-page-container, .ant-layout-content, main').first(),
      `路由 ${route} 主区域未渲染`,
    ).toBeVisible({ timeout: 15_000 })
  }

  expect(errors, `页面 JS 异常: ${errors.join(' | ')}`).toHaveLength(0)
})
