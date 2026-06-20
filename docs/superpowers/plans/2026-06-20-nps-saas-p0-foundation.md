# NPS SaaS P0 地基 — 实现计划

> **For agentic workers:** 本计划由主代理自主执行（用户授权全套开发）。每个任务先写测试/再实现/再验证/必要时提交。步骤用 `- [ ]` 跟踪。

**Goal:** 在 nps 二进制内建立 SaaS 地基（GORM 多库持久层 + 配置 + 注入 + 新路由组），并搭建 Ant Design Pro SPA（登录/注册 + ProLayout + Teal 主题），SPA 挂根路径 `/`、旧后台移 `/legacy`，并接通第一个真实页「实例/控制台」消费 `/api/clients`，最后无头浏览器 E2E 全绿。

**Architecture:** 交易数据走新建 `lib/billing`(GORM, sqlite/mysql/pg 可切, 纯 Go 驱动 `glebarez/sqlite`)；穿透实体仍走现有 JSON。新 SaaS handler 经 `web/api` App + action_catalog 声明式注册。SPA 独立工程 `web-saas/`(Vite + React18 + antd5 + ProComponents)，构建产物 `//go:embed` 到 `web/spa`，由 gin 在 `/` 提供 SPA fallback。

**Tech Stack:** Go 1.26 / GORM / glebarez-sqlite / gin（现有）；Node 22 / pnpm / Vite / React 18 / TypeScript / antd 5 / @ant-design/pro-components / axios / react-router-dom；Playwright(Chromium) 做 E2E。

---

## 文件结构

**后端新增**
- `lib/billing/db.go` — `Open(driver,dsn)` 驱动开关 + `AutoMigrate` + `GlobalDB` 全局
- `lib/billing/models.go` — 全部 GORM 模型（ProductGroup/Product/Server/Order/Payment/UserPackage/CodeBatch/ActivationCode/Channel/RenewalRecord/AuditLog/Setting）
- `lib/billing/config.go` — 从 viper/servercfg 读取 `saas_*` 配置
- `lib/billing/db_test.go` — 打开临时 sqlite、迁移、CRUD 往返
- `web/api/saas/handlers.go` — SaaS handler（P0 仅 `MeOverview`/`Ping`）挂到 App
- `web/api/saas_actions.go` — P0 的 SaaS `ActionSpec`（`/api/saas/me/overview`）
- `web/spa/embed.go` — `//go:embed dist` + SPA 静态服务 + fallback
- `web/spa/dist/` — 前端构建产物（构建时生成）

**后端修改**
- `go.mod` — 加 gorm + 驱动
- `lib/servercfg/snapshot.go` / `config_builders.go` — 加 `Saas` 配置块
- `cmd/nps/nps.go` `initializeServerRuntime` — 初始化 `billing.GlobalDB`
- `web/api/action_catalog.go` — 合并 SaaS action specs
- `web/service/authorization.go` — 登记 `saas:*` 权限
- `web/routers/router.go` — 挂 SPA 于 `/`，旧页面/静态移 `/legacy`

**前端新增**：`web-saas/`（package.json/vite.config.ts/tsconfig/src/...）

---

## Task 1：Go 依赖与 billing 持久层骨架

**Files:** Create `lib/billing/db.go`,`models.go`,`config.go`,`db_test.go`；Modify `go.mod`

- [ ] 加依赖：`go get gorm.io/gorm github.com/glebarez/sqlite gorm.io/driver/mysql gorm.io/driver/postgres`
- [ ] `models.go`：定义全部模型（字段见 spec §5.1）；金额用 `int64` 分；`entitlements`/JSON 字段用 `string`(JSON 文本) + helper。
- [ ] `db.go`：
```go
package billing
type DB struct{ *gorm.DB }
var GlobalDB *DB
func Open(driver, dsn string) (*DB, error) // sqlite|mysql|postgres
func (d *DB) Migrate() error  // AutoMigrate 所有模型
```
- [ ] `config.go`：`type Config struct{ Enable bool; Driver, DSN, Currency string }`；`Load()` 从 servercfg/viper 读 `saas_enable/saas_db_driver/saas_db_dsn/saas_currency`，默认 sqlite + `conf/saas.db`。
- [ ] `db_test.go`：临时目录开 sqlite → Migrate → 建一个 ProductGroup+Product → 查回断言。
- [ ] 验证：`go test ./lib/billing/...` PASS；`go build ./lib/billing/...`。

## Task 2：启动期初始化 DB

**Files:** Modify `cmd/nps/nps.go`,`lib/servercfg/*`
- [ ] servercfg 加 `Saas SaasConfig`（Enable/Driver/DSN/Currency）并在 `config_builders.go` 解析。
- [ ] `initializeServerRuntime`：`if cfg.Saas.Enable { db,err:=billing.Open(...); db.Migrate(); billing.GlobalDB=db }`，错误仅 log 不致命。
- [ ] 验证：`go build ./...`；启动 nps 后 `conf/saas.db` 生成、日志无 error。

## Task 3：SaaS 路由组（第一个新端点）

**Files:** Create `web/api/saas/handlers.go`,`web/api/saas_actions.go`；Modify `action_catalog.go`,`authorization.go`
- [ ] `App` 上加方法 `SaasMeOverview(c Context) error`：返回当前 actor 的概览（用户名/角色/实例数 via 现有 backend）。
- [ ] `ActionSpec{Resource:"saas",Action:"overview",Method:GET,Path:"/api/saas/me/overview",Permission:"saas:read",Protected:true,Handler:app.SaasMeOverview}` 并入 `ProtectedActionCatalog`。
- [ ] 角色权限表加 `saas:read`（admin=*已含；user 显式加）。
- [ ] 测试 `web/api/saas/...`：构造 actor，调用返回 200 + data。
- [ ] 验证：`go test ./web/api/...` 相关用例 PASS。

## Task 4：Ant Design Pro 前端脚手架

**Files:** Create `web-saas/`（Vite+React+TS+antd+pro-components）
- [ ] `pnpm init`；装 `react react-dom antd @ant-design/pro-components @ant-design/icons axios react-router-dom`；dev：`vite @vitejs/plugin-react typescript`。
- [ ] `vite.config.ts`：`base:'/'`，`build.outDir:'../web/spa/dist'`，dev `server.proxy['/api']='http://127.0.0.1:8081'`、`'/captcha'`,`'/pay'` 同。
- [ ] `src/services/api.ts`：axios 实例，注入 `Authorization: Bearer`，401 跳登录，解包 `data`。
- [ ] `src/theme.ts` + ConfigProvider：`theme.darkAlgorithm` + `colorPrimary:'#14b8a6'`（DESIGN.md Teal）。
- [ ] 验证：`pnpm -C web-saas build` 成功产出 `web/spa/dist/index.html`。

## Task 5：登录/注册 + ProLayout 框架 + discovery 菜单

**Files:** `web-saas/src/pages/{Login,Register,Dashboard,Instances}`,`src/layouts/BasicLayout.tsx`,`src/router.tsx`
- [ ] 登录页：用户名/密码/验证码（`/captcha/new`+`/captcha/:id`）→ `POST /api/auth/token` 存 token。
- [ ] 注册页：→ `POST /api/auth/register`。
- [ ] 登录后 `GET /api/system/discovery` 拉 actor/features，存全局；ProLayout 按角色渲染菜单。
- [ ] Dashboard：空 KPI 卡（ProCard/StatisticCard）。
- [ ] 路由守卫：无 token → /login。
- [ ] 验证：`pnpm build` 成功；本地 dev 起前端 + nps，手动/E2E 登录通过。

## Task 6：SPA 嵌入 + 路由挂载（/ 与 /legacy）

**Files:** Create `web/spa/embed.go`；Modify `web/routers/router.go`
- [ ] `embed.go`：`//go:embed all:dist` → `fs.FS`；`ServeSPA(group)`：精确服务 `/saas-assets/*` 与静态文件，其余非 `/api /captcha /static /legacy /pay /ws` 路径回退 `index.html`。
- [ ] router：现有 `engine.Static("/static",...)` 与页面路由前缀整体移到 `/legacy`；根 `/` 交给 `ServeSPA`。若 remount 旧页成本过高 → 退化：旧页保留原路径，SPA 仅接管 `/` 与未匹配路由，并记录于此。
- [ ] 验证：`go build`；启动后浏览器访问 `/` 显示 SPA，`/legacy` 显示旧后台，`/api/*` 正常。

## Task 7：真实页「实例/控制台」接 /api/clients

**Files:** `web-saas/src/pages/Instances/index.tsx`
- [ ] 用 ProTable 拉 `GET /api/clients`（分页/搜索），列：实例ID/备注/在线/到期/流量；KPI：总数/在线/到期。
- [ ] 「续费/管理」按钮占位（P2/P1 接）。
- [ ] 验证：E2E 见下。

## Task 8：构建脚本与门禁

**Files:** Create `build_saas.sh`；Modify `build_assets.sh`(可选)
- [ ] `build_saas.sh`：`pnpm -C web-saas install && pnpm -C web-saas build`（产出到 web/spa/dist）。
- [ ] 全量：`CGO_ENABLED=0 go build ./... && go test ./lib/billing/... ./web/api/...`。

## Task 9：E2E（Playwright/Chromium 无头）

**Files:** `web-saas/e2e/p0.spec.ts`,`playwright.config.ts`
- [ ] 装 `@playwright/test` + `npx playwright install chromium`。
- [ ] 用例：启动已构建的 nps（含嵌入 SPA）→ 访问 `/` → 注册新用户 → 登录 → 看到 Dashboard → 进「实例」页 → 断言表格渲染（即使空，渲染容器存在且无报错）→ `/api/saas/me/overview` 返回 200。
- [ ] 验证：`npx playwright test` 全绿。

---

## Self-Review
- **Spec 覆盖**：地基(Task1-3)/前端(4-5)/挂载(6)/真实页(7)/门禁(8)/E2E(9) 对齐 spec §14 P0 验收。
- **占位**：无 TODO 残留；退化方案已写明。
- **类型一致**：`billing.GlobalDB`、`Open/Migrate`、`SaasMeOverview`、`ServeSPA` 全程一致。
- **风险**：旧后台 remount 可能较繁 → Task6 退化方案兜底；CGO 用纯 Go 驱动规避。
