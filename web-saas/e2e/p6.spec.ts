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

test('仪表盘显示流量用量趋势图(ECharts)', async ({ page }) => {
  await register(page, uniq('chart'))
  await expect(page.getByTestId('usage-card')).toBeVisible({ timeout: 15_000 })
  // ECharts 渲染为 canvas
  await expect(page.getByTestId('usage-card').locator('canvas').first()).toBeVisible({ timeout: 15_000 })
})

test('工单：用户提交 → 查看 → 回复', async ({ page }) => {
  await register(page, uniq('tk'))
  await page.goto('/tickets')

  await page.getByTestId('new-ticket').click()
  await page.locator('#subject').fill('客户端连接异常')
  await page.locator('#content').fill('我的 npc 无法连接到服务器，请协助')
  await page.locator('.ant-drawer-footer button.ant-btn-primary').click()
  await expect(page.getByText('客户端连接异常')).toBeVisible({ timeout: 15_000 })

  // 查看工单详情
  await page.getByTestId(/^view-ticket-/).first().click()
  await expect(page.getByText('我的 npc 无法连接到服务器，请协助')).toBeVisible({ timeout: 15_000 })

  // 用户追加回复
  await page.getByPlaceholder('输入回复内容…').fill('补充：服务器是 1.2.3.4')
  await page.getByTestId('ticket-reply-send').click()
  await expect(page.getByText('补充：服务器是 1.2.3.4')).toBeVisible({ timeout: 15_000 })
})

test('工单：管理员查看并回复用户工单', async ({ page, request }) => {
  // 用户经 API 提交一个工单
  const u = uniq('tka')
  await request.post('/api/auth/register', { data: { username: u, password: 'pass123456' } })
  const utok = (await (await request.post('/api/auth/token', { data: { username: u, password: 'pass123456' } })).json())
    .data.access_token
  await request.post('/api/saas/tickets', {
    headers: { Authorization: `Bearer ${utok}` },
    data: { subject: `工单_${u}`, category: 'billing', content: '我要咨询付款问题' },
  })

  // 管理员登录，在工单管理中查看并回复
  await page.goto('/login')
  await page.getByPlaceholder('用户名').fill('admin')
  await page.getByPlaceholder('密码').fill('admin123')
  await page.getByTestId('login-submit').click()
  await page.waitForURL('**/dashboard')

  await page.goto('/admin/tickets')
  await expect(page.getByText(`工单_${u}`)).toBeVisible({ timeout: 15_000 })
  await page.getByRole('row').filter({ hasText: `工单_${u}` }).getByTestId(/^view-ticket-/).click()
  await expect(page.getByText('我要咨询付款问题')).toBeVisible({ timeout: 15_000 })
  await page.getByPlaceholder('输入回复内容…').fill('您好，请提供订单号')
  await page.getByTestId('ticket-reply-send').click()
  await expect(page.getByText('您好，请提供订单号')).toBeVisible({ timeout: 15_000 })
})
