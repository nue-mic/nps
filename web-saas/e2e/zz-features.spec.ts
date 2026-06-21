import { test, expect, type APIRequestContext } from '@playwright/test'

// 功能开关两态验证：逐个开关「关闭→端点 403 feature_disabled→开启→放行」。
// 会改全局开关状态，必须单独串行跑，勿与购买/充值类用例并行：
//   npx playwright test zz-features.spec.ts --workers=1
// 末尾把所有支付类开关恢复为开启（与 global-setup 一致），避免污染后续。

async function adminToken(request: APIRequestContext): Promise<string> {
  const r = await request.post('/api/auth/token', { data: { username: 'admin', password: 'admin123' } })
  expect(r.ok(), `admin 登录 ${r.status()}`).toBeTruthy()
  return (await r.json()).data.access_token
}

// 受开关控制的自助端点（requireFeature 均在业务逻辑之前，故无需有效 body/资源即可触发 403）。
const CASES: { key: string; path: string; body: Record<string, unknown> }[] = [
  // feature_purchase 用付费套餐(id=5)，feature_free_trial 用 0 元试用套餐(id=1)，二者分流互不影响。
  { key: 'feature_purchase', path: '/api/saas/orders', body: { product_id: 5, qty: 1 } },
  { key: 'feature_free_trial', path: '/api/saas/orders', body: { product_id: 1, qty: 1 } },
  { key: 'feature_wallet_recharge', path: '/api/saas/wallet/recharge', body: { amount_cents: 100 } },
  { key: 'feature_online_pay', path: '/api/saas/orders/1/actions/pay', body: {} },
  { key: 'feature_balance_pay', path: '/api/saas/orders/1/actions/pay-balance', body: {} },
  { key: 'feature_simulate_pay', path: '/api/saas/orders/1/actions/simulate-pay', body: {} },
  { key: 'feature_checkin', path: '/api/saas/checkin', body: {} },
  { key: 'feature_redeem', path: '/api/saas/codes/redeem', body: { code: 'X' } },
  { key: 'feature_ticket', path: '/api/saas/tickets', body: { subject: 's', content: 'c' } },
  { key: 'feature_self_cert', path: '/api/saas/certs/self-signed', body: { host: 'x.example.com' } },
  { key: 'feature_self_password', path: '/api/saas/me/change-password', body: { old_password: 'x', new_password: 'yyyyyy' } },
]

test('功能开关：逐个关闭→403 feature_disabled，开启→放行（不再被开关拦截）', async ({ request }) => {
  const tok = await adminToken(request)
  const AH = { Authorization: `Bearer ${tok}` }
  const setFeature = (key: string, val: string) =>
    request.post('/api/saas/admin/settings', { headers: AH, data: { [key]: val } })

  // 注册一个租户用户，用其 token 调自助端点（admin 非租户用户，部分端点会先返回 user_required）。
  const uname = `feat${Date.now().toString(36)}`
  const reg = await request.post('/api/users', { headers: AH, data: { username: uname, password: 'Feat_12345' } })
  expect(reg.ok(), `建用户 ${reg.status()} ${await reg.text()}`).toBeTruthy()
  const uTokRes = await request.post('/api/auth/token', { data: { username: uname, password: 'Feat_12345' } })
  const UH = { Authorization: `Bearer ${(await uTokRes.json()).data.access_token}` }

  for (const c of CASES) {
    // 关闭 → 必须 403 且 code=feature_disabled
    expect((await setFeature(c.key, '0')).ok(), `关闭 ${c.key}`).toBeTruthy()
    const off = await request.post(c.path, { headers: UH, data: c.body })
    expect(off.status(), `${c.key} 关闭后应 403：实际 ${off.status()}`).toBe(403)
    const offJson = await off.json()
    expect(offJson.error?.code, `${c.key} 关闭后 code`).toBe('feature_disabled')

    // 开启 → 不应再因功能开关被拦（可能因无效资源 400/404，但 code 不再是 feature_disabled）
    expect((await setFeature(c.key, '1')).ok(), `开启 ${c.key}`).toBeTruthy()
    const on = await request.post(c.path, { headers: UH, data: c.body })
    if (on.status() === 403) {
      const onJson = await on.json()
      expect(onJson.error?.code, `${c.key} 开启后不应再被开关拦截`).not.toBe('feature_disabled')
    }
  }

  // public/settings 应下发 features，且刚开启的支付类均为 true
  const pub = await request.get('/api/saas/public/settings', { headers: UH })
  const features = (await pub.json()).data.features as Record<string, boolean>
  expect(features, 'public/settings 应含 features').toBeTruthy()
  for (const c of CASES) {
    expect(features[c.key], `features.${c.key} 应为 true`).toBe(true)
  }
})

test('功能开关前端 gating：关闭后菜单/入口隐藏，开启后恢复', async ({ page, request }) => {
  const tok = await adminToken(request)
  const AH = { Authorization: `Bearer ${tok}` }
  const setFeatures = (data: Record<string, string>) =>
    request.post('/api/saas/admin/settings', { headers: AH, data })

  // 关闭：购买 / 0元试用 / 激活码兑换 / 签到（购买与试用同关，商城才显示「未开放」提示）
  expect(
    (await setFeatures({ feature_purchase: '0', feature_free_trial: '0', feature_redeem: '0', feature_checkin: '0' })).ok(),
  ).toBeTruthy()

  await page.goto('/login')
  await page.getByPlaceholder('用户名').fill('admin')
  await page.getByPlaceholder('密码').fill('admin123')
  await page.getByTestId('login-submit').click()
  await page.waitForURL('**/dashboard')

  // 侧边栏菜单：购买套餐 / 激活码激活 应消失
  await expect(page.getByRole('menuitem', { name: '购买套餐' })).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: '激活码激活' })).toHaveCount(0)
  // 仪表盘：签到卡片消失
  await expect(page.getByTestId('checkin-card')).toHaveCount(0)
  // 直接访问 /store：顶部出现「自助购买功能未开放」提示
  await page.goto('/store')
  await expect(page.getByText('自助购买功能未开放')).toBeVisible({ timeout: 15_000 })

  // 开启后恢复：签到卡片与购买菜单回归
  expect(
    (await setFeatures({ feature_purchase: '1', feature_free_trial: '1', feature_redeem: '1', feature_checkin: '1' })).ok(),
  ).toBeTruthy()
  await page.goto('/dashboard')
  await page.reload()
  await expect(page.getByRole('menuitem', { name: '购买套餐' })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('checkin-card')).toBeVisible({ timeout: 15_000 })
})
