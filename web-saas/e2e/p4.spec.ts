import { test, expect } from '@playwright/test'

function uniq(p: string): string {
  return `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}

async function adminLogin(page: import('@playwright/test').Page) {
  await page.goto('/login')
  await page.getByPlaceholder('用户名').fill('admin')
  await page.getByPlaceholder('密码').fill('admin123')
  await page.getByTestId('login-submit').click()
  await page.waitForURL('**/dashboard')
}

test('管理员手动建用户 → 分配套餐 → 成功开通', async ({ page }) => {
  await adminLogin(page)
  await page.goto('/admin/users')

  const user = uniq('mu')
  await page.getByTestId('new-user').click()
  await page.getByLabel('用户名').fill(user)
  await page.getByLabel('密码').fill('pass123456')
  await page.locator('.ant-drawer-footer button.ant-btn-primary').click()
  await expect(page.getByText('用户已创建')).toBeVisible({ timeout: 15_000 })

  // 列表倒序后新用户在首页，定位该行点击「分配套餐」
  const row = page.getByRole('row').filter({ hasText: user })
  await expect(row).toBeVisible({ timeout: 15_000 })
  await row.getByTestId(/^assign-/).click()
  // 选择套餐
  await page.locator('.ant-drawer-body .ant-select').first().click()
  await page.locator('.ant-select-item-option').first().waitFor({ state: 'visible', timeout: 10_000 })
  await page.locator('.ant-select-item-option').first().click()
  await page.locator('.ant-drawer-footer button.ant-btn-primary').click()
  await expect(page.getByText(/已为.*开通/)).toBeVisible({ timeout: 15_000 })
})

test('用户创建域名 → 生成自签 SSL 证书并应用', async ({ page }) => {
  const user = uniq('cert')
  await page.goto('/register')
  await page.getByPlaceholder('用户名').fill(user)
  await page.getByPlaceholder('密码', { exact: true }).fill('E2ePass_12345')
  await page.getByPlaceholder('确认密码').fill('E2ePass_12345')
  await page.getByTestId('register-submit').click()
  await page.waitForURL('**/dashboard', { timeout: 25_000 })

  // 创建域名
  await page.goto('/hosts')
  const domain = `${uniq('c')}.example.com`
  await page.getByTestId('new-host').click()
  await page.locator('.ant-drawer-body .ant-select').first().click()
  await page.locator('.ant-select-item-option').first().waitFor({ state: 'visible', timeout: 10_000 })
  await page.locator('.ant-select-item-option').first().click()
  await page.getByPlaceholder('如 app.example.com').fill(domain)
  await page.getByPlaceholder('例如 127.0.0.1:8080').fill('127.0.0.1:8080')
  await page.locator('.ant-drawer-footer button.ant-btn-primary').click()
  // 等待新建弹窗关闭，确认进入列表
  await expect(page.getByRole('dialog', { name: '新建域名转发' })).toBeHidden({ timeout: 15_000 })
  await expect(page.locator('.ant-table-tbody .ant-table-row').first()).toBeVisible({ timeout: 15_000 })

  // 打开证书管理（用户仅一个域名）→ 生成自签证书
  await page.getByRole('button', { name: '证书' }).first().click()
  await page.getByRole('tab', { name: '生成自签证书' }).click()
  await page.getByTestId('cert-self').click()
  await expect(page.getByText('已生成自签证书并应用到域名')).toBeVisible({ timeout: 15_000 })
})
