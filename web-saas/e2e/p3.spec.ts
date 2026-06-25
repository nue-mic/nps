import { test, expect } from '@playwright/test'

function uniqueUser(): string {
  return `p3${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}

async function adminLogin(page: import('@playwright/test').Page) {
  await page.goto('/login')
  await page.getByPlaceholder('用户名').fill('admin')
  await page.getByPlaceholder('密码').fill('admin123')
  await page.getByTestId('login-submit').click()
  await page.waitForURL('**/dashboard')
}

test('管理员可见运营管理菜单且各管理页正常渲染', async ({ page }) => {
  await adminLogin(page)
  const pages: [string, string][] = [
    ['/admin/products', '商品管理'],
    ['/admin/orders', '订单管理'],
    ['/admin/codes', '激活码管理'],
    ['/admin/channels', '渠道管理'],
    ['/admin/servers', '服务器管理'],
    ['/admin/users', '用户管理'],
    ['/admin/settings', '系统设置'],
    ['/admin/audit', '审计日志'],
  ]
  for (const [path, title] of pages) {
    await page.goto(path)
    await expect(page.getByText(title).first()).toBeVisible({ timeout: 15_000 })
  }
})

test('管理员通过 UI 生成激活码批次', async ({ page }) => {
  await adminLogin(page)
  await page.goto('/admin/codes')
  await page.getByTestId('gen-codes').click()
  // 选择商品
  await page.locator('.ant-drawer-body .ant-select').first().click()
  await page.locator('.ant-select-item-option').first().click()
  await page.locator('.ant-drawer-footer button.ant-btn-primary').click()
  // 批次表格应出现新行（含 B 开头批次号）
  await expect(page.locator('.ant-table-tbody .ant-table-row').first()).toBeVisible({ timeout: 15_000 })
})

test('用户通过 UI 兑换激活码 → 激活成功', async ({ page, request }) => {
  // 管理员经 API 生成批次并取一个未用激活码
  const tokResp = await request.post('/api/auth/token', { data: { username: 'admin', password: 'admin123' } })
  const tok = (await tokResp.json()).data.access_token
  await request.post('/api/saas/admin/code-batches', {
    headers: { Authorization: `Bearer ${tok}` },
    data: { product_id: 5, count: 3, prefix: 'UIE2E' },
  })
  const codesResp = await request.get('/api/saas/admin/codes', { headers: { Authorization: `Bearer ${tok}` } })
  const codes = (await codesResp.json()).data as { code: string; status: string }[]
  const code = codes.find((c) => c.status === 'unused')!.code

  // 注册新用户并在 UI 兑换
  const user = uniqueUser()
  await page.goto('/register')
  await page.getByPlaceholder('用户名').fill(user)
  await page.getByPlaceholder('密码', { exact: true }).fill('E2ePass_12345')
  await page.getByPlaceholder('确认密码').fill('E2ePass_12345')
  await page.getByTestId('register-submit').click()
  await page.waitForURL('**/dashboard', { timeout: 25_000 })

  await page.goto('/redeem')
  await page.getByTestId('redeem-input').fill(code)
  await page.getByTestId('redeem-submit').click()
  await expect(page.getByText('激活成功！')).toBeVisible({ timeout: 15_000 })
})

test('用户通过 UI 修改密码', async ({ page }) => {
  const user = uniqueUser()
  await page.goto('/register')
  await page.getByPlaceholder('用户名').fill(user)
  await page.getByPlaceholder('密码', { exact: true }).fill('E2ePass_12345')
  await page.getByPlaceholder('确认密码').fill('E2ePass_12345')
  await page.getByTestId('register-submit').click()
  await page.waitForURL('**/dashboard', { timeout: 25_000 })

  await page.goto('/account')
  await page.getByLabel('原密码').fill('E2ePass_12345')
  await page.getByLabel('新密码', { exact: true }).fill('NewPass_67890')
  await page.getByLabel('确认新密码').fill('NewPass_67890')
  await page.locator('.ant-pro-form button.ant-btn-primary').first().click()
  await expect(page.getByText('密码修改成功')).toBeVisible({ timeout: 15_000 })
})
