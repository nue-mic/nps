import { test, expect } from '@playwright/test'

// 唯一用户名，避免与历史数据冲突（注册会持久化）。
function uniqueUser(): string {
  return `e2e${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`
}

test('管理员登录 → 仪表盘 → SaaS 状态可见', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByTestId('login-card')).toBeVisible()
  await page.getByPlaceholder('用户名').fill('admin')
  await page.getByPlaceholder('密码').fill('admin123')
  await page.getByTestId('login-submit').click()

  await page.waitForURL('**/dashboard')
  await expect(page.getByText('NPS 实例管理')).toBeVisible()
  await expect(page.getByText('总实例数')).toBeVisible()
  // SaaS 持久层状态标签（sqlite）应出现
  await expect(page.getByText(/SaaS\s·\s*sqlite/)).toBeVisible()
})

test('注册新用户 → 自动登录 → 仪表盘 → 实例页有自建实例', async ({ page }) => {
  const user = uniqueUser()
  const pass = 'E2ePass_12345'

  await page.goto('/register')
  await expect(page.getByTestId('register-card')).toBeVisible()
  await page.getByPlaceholder('用户名').fill(user)
  await page.getByPlaceholder('密码', { exact: true }).fill(pass)
  await page.getByPlaceholder('确认密码').fill(pass)
  await page.getByTestId('register-submit').click()

  // 注册成功后自动登录并跳转仪表盘
  await page.waitForURL('**/dashboard', { timeout: 25_000 })
  await expect(page.getByText('总实例数')).toBeVisible()

  // 进入实例管理页
  await page.goto('/instances')
  await expect(page.getByText('实例管理').first()).toBeVisible()
  // 注册时已自动创建一个客户端实例，表格应渲染且有数据行（实例ID 列可复制）
  await expect(page.locator('.ant-table')).toBeVisible()
  await expect(page.locator('.ant-table-tbody .ant-table-row')).toHaveCount(1)
})

test('未登录访问受保护路由 → 跳转登录页', async ({ page }) => {
  await page.context().clearCookies()
  await page.addInitScript(() => window.localStorage.clear())
  await page.goto('/instances')
  await page.waitForURL('**/login')
  await expect(page.getByTestId('login-card')).toBeVisible()
})
