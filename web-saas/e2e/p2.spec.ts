import { test, expect } from '@playwright/test'

function uniqueUser(): string {
  return `buy${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}

async function registerAndLogin(page: import('@playwright/test').Page, user: string, pass: string) {
  await page.goto('/register')
  await page.getByPlaceholder('用户名').fill(user)
  await page.getByPlaceholder('密码', { exact: true }).fill(pass)
  await page.getByPlaceholder('确认密码').fill(pass)
  await page.getByTestId('register-submit').click()
  await page.waitForURL('**/dashboard', { timeout: 25_000 })
}

test('商城购买套餐 → 模拟支付 → 实例被开通(到期延长)', async ({ page }) => {
  await registerAndLogin(page, uniqueUser(), 'E2ePass_12345')

  // 进入商城
  await page.goto('/store')
  await expect(page.getByText('8Mbps 年付套餐')).toBeVisible()

  // 购买 8Mbps 年付套餐 (id=5)
  await page.getByTestId('buy-5').click()

  // 确认支付弹窗 → 模拟支付成功
  await page.getByRole('button', { name: '模拟支付成功' }).click()

  // 支付成功后跳转实例页
  await page.waitForURL('**/instances', { timeout: 20_000 })
  await expect(page.locator('.ant-table-tbody .ant-table-row')).toHaveCount(1)
  // 到期时间列应为具体日期(已开通)，而非「永久」
  const expireCell = page.locator('.ant-table-tbody .ant-table-row').first()
  await expect(expireCell).not.toContainText('永久')

  // 订单页应有一条已支付订单
  await page.goto('/orders')
  await expect(page.getByText('8Mbps 年付套餐')).toBeVisible()
  await expect(page.getByText('已支付')).toBeVisible()
})

test('免费试用套餐可一键开通', async ({ page }) => {
  await registerAndLogin(page, uniqueUser(), 'E2ePass_12345')
  await page.goto('/store')
  // 试用套餐 (id=1) 价格 0，按钮文案为「免费开通」
  await expect(page.getByTestId('buy-1')).toHaveText(/免费开通/)
  await page.getByTestId('buy-1').click()
  await page.getByRole('button', { name: '模拟支付成功' }).click()
  await page.waitForURL('**/instances', { timeout: 20_000 })
  await expect(page.locator('.ant-table-tbody .ant-table-row')).toHaveCount(1)
})
