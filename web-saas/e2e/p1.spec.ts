import { test, expect } from '@playwright/test'

function uniqueUser(): string {
  return `tun${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}

test('隧道管理：新建 TCP 隧道 → 列表可见 → 删除', async ({ page }) => {
  const user = uniqueUser()
  await page.goto('/register')
  await page.getByPlaceholder('用户名').fill(user)
  await page.getByPlaceholder('密码', { exact: true }).fill('E2ePass_12345')
  await page.getByPlaceholder('确认密码').fill('E2ePass_12345')
  await page.getByTestId('register-submit').click()
  await page.waitForURL('**/dashboard', { timeout: 25_000 })

  await page.goto('/tunnels')
  await expect(page.getByText('隧道配置').first()).toBeVisible()

  // 打开新建隧道弹窗
  await page.getByTestId('new-tunnel').click()
  const port = 20000 + Math.floor(Math.random() * 20000)
  await page.getByLabel('远程端口').fill(String(port))
  await page.getByPlaceholder('例如 127.0.0.1:8080').fill('127.0.0.1:8080')
  // 提交（客户端实例与类型已有默认值）：点模态框 footer 的主按钮
  await page.locator('.ant-drawer-footer button.ant-btn-primary').click()

  // 列表应出现该端口的隧道
  await expect(page.getByText(String(port))).toBeVisible({ timeout: 15_000 })

  // 删除 → Popconfirm 确认
  await page.getByRole('button', { name: '删除' }).first().click()
  await page.locator('.ant-popconfirm button.ant-btn-primary').click()
  await expect(page.getByText(String(port))).toHaveCount(0, { timeout: 15_000 })
})

test('域名转发：新建域名 → 列表可见 → 删除', async ({ page }) => {
  const user = uniqueUser()
  await page.goto('/register')
  await page.getByPlaceholder('用户名').fill(user)
  await page.getByPlaceholder('密码', { exact: true }).fill('E2ePass_12345')
  await page.getByPlaceholder('确认密码').fill('E2ePass_12345')
  await page.getByTestId('register-submit').click()
  await page.waitForURL('**/dashboard', { timeout: 25_000 })

  await page.goto('/hosts')
  await expect(page.getByText('域名转发').first()).toBeVisible()

  const domain = `e2e${Date.now().toString(36)}.example.com`
  await page.getByTestId('new-host').click()
  // 显式选择客户端实例（等待异步加载的选项出现再选）
  await page.locator('.ant-drawer-body .ant-select').first().click()
  await page.locator('.ant-select-item-option').first().waitFor({ state: 'visible', timeout: 10_000 })
  await page.locator('.ant-select-item-option').first().click()
  await page.getByPlaceholder('如 app.example.com').fill(domain)
  await page.getByPlaceholder('例如 127.0.0.1:8080').fill('127.0.0.1:8080')
  await page.locator('.ant-drawer-footer button.ant-btn-primary').click()

  await expect(page.getByText(domain, { exact: false })).toBeVisible({ timeout: 15_000 })

  await page.getByRole('button', { name: '删除' }).first().click()
  await page.locator('.ant-popconfirm button.ant-btn-primary').click()
  await expect(page.getByText(domain)).toHaveCount(0, { timeout: 15_000 })
})
