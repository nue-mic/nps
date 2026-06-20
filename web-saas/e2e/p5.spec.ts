import { test, expect } from '@playwright/test'

function uniq(p: string): string {
  return `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}

async function register(page: import('@playwright/test').Page, user: string) {
  await page.goto('/register')
  await page.getByPlaceholder('用户名').fill(user)
  await page.getByPlaceholder('密码', { exact: true }).fill('E2ePass_12345')
  await page.getByPlaceholder('确认密码').fill('E2ePass_12345')
  await page.getByTestId('register-submit').click()
  await page.waitForURL('**/dashboard', { timeout: 25_000 })
}

test('每日签到 → 充值 → 余额支付套餐', async ({ page }) => {
  await register(page, uniq('wal'))

  // 1) 仪表盘签到
  await page.getByTestId('checkin-btn').click()
  await expect(page.getByText(/签到成功/)).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('checkin-btn')).toHaveText(/今日已签到/)

  // 2) 钱包充值 ¥50（manual 通道自动到账）
  await page.goto('/wallet')
  await page.getByTestId('recharge-open').click()
  await page.getByRole('button', { name: '¥50', exact: true }).click()
  await page.getByTestId('recharge-submit').click()
  await expect(page.getByText(/充值成功/)).toBeVisible({ timeout: 15_000 })
  // 余额显示包含 50.10（50 + 0.1 签到）
  await expect(page.getByText('50.10').first()).toBeVisible({ timeout: 15_000 })

  // 3) 余额支付一个便宜套餐（商品2 ¥9）
  await page.goto('/store')
  await expect(page.getByText('4Mbps 月付套餐')).toBeVisible()
  await page.getByTestId('buy-2').click()
  await page.getByTestId('pay-balance').click()
  await expect(page.getByText(/余额支付成功/)).toBeVisible({ timeout: 15_000 })
  await page.waitForURL('**/instances', { timeout: 15_000 })
})

test('实例详情弹窗显示 VKEY 与部署命令', async ({ page }) => {
  await register(page, uniq('inst'))
  await page.goto('/instances')
  await expect(page.locator('.ant-table-tbody .ant-table-row').first()).toBeVisible({ timeout: 15_000 })
  // 点击「管理」打开详情（antd 会在两汉字间插空格，故用 testid）
  await page.getByTestId(/^manage-/).first().click()
  await expect(page.getByTestId('vkey')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByTestId('deploy-linux')).toBeVisible()
})
