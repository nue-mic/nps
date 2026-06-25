# NPS 综合管理 SaaS 平台 — 总体设计 (Master Spec)

> 日期：2026-06-20 · 状态：已确认（待实现）· 作者：rthink + Claude
> 本文是「在现有 djylb/nps 之上构建 SaaS 经销商平台」的单一真相源。
> 各阶段（P0–P6）在本文架构约束下各自展开独立实现计划（plan）。

---

## 1. 背景与目标

现有 `djylb/nps` 是一个 **多节点内网穿透控制面 + 数据面分离** 的 Go 系统：Gin Web 引擎提供成熟的 `/api/*` JSON 管理接口，业务实体（User/Client/Tunnel/Host）以 JSON 文件 + 内存 `sync.Map` 持久化，Bridge 维护与客户端节点的长连接，并具备「到期/超量自动断连」的生命周期监控。

目标：在**不破坏现有系统**的前提下，叠加一套 **SaaS 经销商平台**——用户可自助注册、在线选购套餐（按时长/实例数/隧道数/流量/带宽灵活计费）、在线支付、自动开通与续费内网穿透实例；管理员可管理商品、激活码、订单、渠道、用户有效期、证书与多服务器。前端是一套全新的 **Ant Design Pro** 单页应用，对接现有 `/api/*` 并消费新增的 SaaS 接口。

### 设计目标
- **复用优先**：穿透实体的 CRUD、限额、到期断连、流量计量、RBAC、事件 Hook 全部复用，SaaS 层只做编排。
- **职责分离**：交易型数据（商品/订单/支付/激活码/渠道）走新建 SQL 持久层；穿透实体仍走现有 JSON 存储。
- **可切换数据库**：SQLite（默认）/ MySQL / PostgreSQL 一套代码、配置切换。
- **大厂级前端**：Ant Design Pro（React + antd + ProComponents），禁止手写组件，暗色 Teal 工程控制台风。
- **收款最简**：易支付（彩虹/码支付通用协议），填商户 ID + 密钥 + 网关即可收款。

---

## 2. 范围与非目标

### 范围（P0–P6 全量）
账户自助（注册/登录/找回）、内网穿透自助管理（隧道/客户端/域名/证书/节点状态）、商城与套餐、订单与在线支付、自动开通与续费、激活码、渠道分销、用户有效期与批量续费、运营内容（教程/营销页/公告）、安全与定时任务。

### 非目标
- 不重写现有穿透协议、Bridge、节点通信。
- 不替换现有 JSON 存储为 SQL（仅新增交易型 SQL 层并存）。
- 不做多个对等中央控制面的跨控制面调度（当前为「1 控制面 + N 节点」；多服务器选购通过 `servers` 资源目录在单控制面内表达）。
- 不强制迁移旧 SSR 后台（保留于 `/legacy`）。

---

## 3. 关键决策（已确认）

| 决策 | 选择 |
| :--- | :--- |
| SaaS 后端形态 | 集成进 nps 二进制（新增 Go 模块 + 新路由组 + SQL 持久层） |
| 持久层 | GORM；SQLite(默认，纯 Go `glebarez/sqlite`) / MySQL / PostgreSQL 可切换；`CGO_ENABLED=0` |
| 支付通道 | 易支付（epay，彩虹/码支付通用协议）；`PaymentProvider` 接口可扩展官方支付宝/微信 |
| 前端框架 | Ant Design Pro（UmiJS Max + ProComponents + ProLayout） |
| 前端挂载 | 新 SPA 占根路径 `/`；旧 SSR 后台移至 `/legacy` |
| 认证 | SPA 用 Bearer Token（`POST /api/auth/token` → `Authorization: Bearer nps_st_*`） |
| 交付方式 | 蓝图→分阶段（P0 地基 → P6 加固），逐阶段实现 + 验收 |
| 计费维度 | 时长 + 实例数 + 隧道/端口数 + 流量额度 + 带宽限速 + 增值特性（权益驱动，全维度） |
| P0 里程碑 | 地基 + 立刻接一个真实页（实例/控制台，消费 `/api/clients`） |

---

## 4. 总体架构

```
┌─────────────────────── 单一 nps 二进制 ───────────────────────┐
│  Ant Design Pro SPA  (go:embed; 独立 web-saas/ 工程构建)         │
│        │  Bearer Token (nps_st_*)                               │
│  ┌─────┴──────────────────┬────────────────────────────────┐   │
│  │  现有 /api/*            │  新增 /api/saas/*  (用户/商城)    │   │
│  │  auth/users/clients/   │  新增 /api/admin/saas/* (管理)   │   │
│  │  tunnels/hosts/system  │  /pay/notify/:channel (支付回调) │   │
│  │  (复用, 不改语义)       │                                  │   │
│  └─────────┬──────────────┴───────────────┬─────────────────┘   │
│   web/api + web/service (复用)              │ 新增 web/api/saas   │
│            │ 进程内 service 调用             │ + lib/billing(GORM) │
│            ▼                                 ▼                   │
│   file.Store (JSON: User/Client/        SQL DB (SQLite/MySQL/PG) │
│   Tunnel/Host)                          商品/订单/支付/激活码/渠道 │
│                                                                 │
│   后台服务(server/engine_startup 注册): 续费扫描 / 订单超时 /     │
│                                          证书续期 / 激活码 GC     │
└─────────────────────────────────────────────────────────────────┘
   支付成功/激活码兑换 → 履约引擎 → 进程内 service：
     建/续 Client(写 VKEY/ExpireAt/FlowLimit/RateLimit/MaxTunnel) + 绑定 server
```

### 4.1 模块落点（新增）
| 路径 | 职责 |
| :--- | :--- |
| `lib/billing/` | SQL 持久层：GORM 模型、DB 初始化(驱动开关)、迁移、Repository |
| `lib/billing/payment/` | `PaymentProvider` 接口 + `epay` 实现（下单/验签/回调） |
| `lib/billing/fulfill/` | 履约引擎：权益 → 开通/续费/绑定（调用现有 service） |
| `web/api/saas/` | SaaS handler（商城/订单/激活码/渠道/服务器/用户套餐） |
| `web/spa/` | 新 SPA 的 `go:embed` 与静态服务、SPA fallback |
| `web-saas/` | Ant Design Pro 前端工程（独立 Node 工程） |
| `server/saas_services.go` | 后台定时任务注册（续费扫描/订单超时/证书续期/码GC） |

### 4.2 现有系统复用清单
- **声明式路由**：在 [web/api/action_catalog.go](../../../web/api/action_catalog.go) 的 `ProtectedActionCatalog` 追加 `ActionSpec`，路由自动注册并套用权限/归属/限流中间件。
- **新权限串**：`products:* / orders:* / codes:* / channels:* / servers:* / packages:*` 登记到 [web/service/authorization.go](../../../web/service/authorization.go) 角色权限表。
- **应用装配**：在 [web/routers/state.go](../../../web/routers/state.go) `NewState` 注入 `*billing.DB` 到 `webapi.App`。
- **后台服务**：在 [server/engine_startup.go](../../../server/engine_startup.go) `backgroundRuntimeLauncher` 注册定时任务。
- **到期断连**：复用 [web/service/node_runtime.go](../../../web/service/node_runtime.go) 的生命周期监控（到期/超量即 `DisconnectClient`）。
- **流量计量**：复用 Client `Flow/ServiceTraffic` + `POST /api/traffic` 上报。
- **审计/计费触发**：实现 `webapi.Hooks.OnManagementEvent`，资源增删改事件流入审计表。

---

## 5. SaaS 持久层（GORM · 三库可切）

`lib/billing/db.go`：根据配置 `saas_db_driver` 选择驱动。
- `sqlite`（默认）：`glebarez/sqlite`（纯 Go，无 CGO），DSN 默认 `conf/saas.db`。
- `mysql`：`gorm.io/driver/mysql`。
- `postgres`：`gorm.io/driver/postgres`。

启动时 `AutoMigrate` 全部模型。所有金额以**分(int64)**存储，避免浮点误差。

### 5.1 数据模型（核心表）

```
ProductGroup  方案/分级(免费/进阶/专业/旗舰 或 按服务器分组)
  id, name, subtitle, highlight(推荐), feature_list(JSON 权益展示清单),
  sort, status, created_at

Product       SKU(可购买单元)
  id, group_id, name(如"8Mbps 1年套餐"), type(subscription|addon|code|trial),
  provision_mode(auto|pool_bind),  -- auto:买即建实例 / pool_bind:买入池再绑定
  duration_days, price_cents, original_price_cents, currency,
  server_id(可空, 绑定 servers 目录),
  entitlements(JSON), stackable(bool), stock(int, -1 不限),
  sort, status, created_at, updated_at

  entitlements JSON 形如:
  { "max_clients":1, "max_tunnels":10, "port_quota":0,
    "flow_quota_bytes":0, "flow_reset_cycle":"none|monthly",
    "rate_limit_bps":1048576, "max_connections":0,
    "server_scope":[1,2], "features":["custom_domain","fixed_port","ssl","p2p"] }

Server        服务器/区域目录(多服务器选购)
  id, name(深圳200M阿里云), region, isp(联通/电信/BGP),
  node_ref(关联 nps client/节点标识), bandwidth_mbps, capacity, used,
  status(online|offline|full), sort, remark

Order         订单
  id, order_no(唯一), user_id, product_id, qty, amount_cents,
  status(pending|paid|closed|refunded), channel_id(可空, 渠道分销),
  pay_channel(epay…), coupon_code(可空), expire_time(支付超时),
  paid_at, created_at, meta(JSON)

Payment       支付流水
  id, order_no, channel(epay), out_trade_no, trade_no(第三方), amount_cents,
  status(pending|success|failed), raw_callback(text), sign_ok(bool),
  paid_at, created_at

UserPackage   我的套餐(买入池, ddnsto 式)
  id, user_id, product_id, source(order|code|gift|trial),
  source_ref(order_no/code), status(unbound|bound|expired|refunded),
  bound_client_id(可空), entitlements_snapshot(JSON),
  start_at, expire_at, created_at

CodeBatch     激活码批次
  id, batch_no, product_id, total, used, prefix, status, expire_at, remark, created_at

ActivationCode 激活码
  id, code(唯一), batch_id, product_id, status(unused|used|disabled),
  bound_user_id(可空), redeemed_at, created_at

Channel       渠道/经销商
  id, name, owner_user_id, code(渠道码), commission_rate(bps),
  pricing_override(JSON: product_id→price_cents), status, balance_cents, remark

RenewalRecord 续费/履约记录
  id, user_id, client_id(可空), source(order|code|admin|bulk),
  source_ref, before(JSON), after(JSON), operator, created_at

AuditLog      审计
  id, actor, role, action, target_type, target_id, detail(JSON), ip, created_at

PaymentConfig 支付/站点配置(单行 KV 或专表)
  key, value(加密敏感项)   -- epay pid/key/gateway, 站点名/ICP/客服等
```

### 5.2 与现有实体的关系
- `UserPackage.bound_client_id` → 现有 `Client.Id`；`Order.user_id`/`Channel.owner_user_id` → 现有 `User.Id`。
- 履约时不复制限额字段，而是调用现有 service 写入 `User`/`Client` 的 `ExpireAt/FlowLimit/RateLimit/MaxClients/MaxTunnelNum/MaxConn`。
- `Server.node_ref` 关联在线节点；用户选购 server-bound 套餐时据此绑定实例落点。

---

## 6. 权益驱动商品模型（最灵活计费）

一个 `Product` 不写死计费字段，而是携带 `entitlements`，配合 `type` 与 `provision_mode` 覆盖所有玩法：

| 类型 type | 说明 | provision_mode | 示例 |
| :--- | :--- | :--- | :--- |
| `subscription` | 会员/套餐，按时长设定**基线**权益 | auto 或 pool_bind | 8Mbps 1年套餐 ¥78 |
| `addon` | 加量包，一次性、可叠加(stackable)，**增量**修改权益 | 作用于已有实例 | +100GB 流量包 / +5 隧道包 |
| `trial` | 免费/试用，price=0，时长受限 | auto | 4Mbps 7天试用 ¥0 |
| `code` | 通过激活码发放的权益载体 | 兑换时履约 | 卡密商品 |

**两种开通模式**（兼顾你设计图与 ddnsto）：
- `auto`（自动开通）：支付成功即创建/续期一个 Client 实例，绑定 server，写 VKEY 与限额 —— 对应设计图「购买客户端」server-bound 套餐。
- `pool_bind`（池+绑定）：支付成功生成 `UserPackage`(未绑定)，用户在「我的套餐」中**绑定到某台设备/实例** —— 对应 ddnsto「套餐管理/绑定本设备」。

**SKU 矩阵**：`ProductGroup`(方案分级) 下挂一组 `Product`，可由「带宽×时长」矩阵生成（如 4M/8M × 7天/90天/1年/2年/3年）。`feature_list` 在商城卡片展示「套餐权益」清单。

**履约引擎** `lib/billing/fulfill`：输入 (user, product, source) → 读取 entitlements →
1. `auto`：建/续 Client（`POST /api/clients` 等价的 service 调用），设 ExpireAt/限额/server。
2. `pool_bind`：建 `UserPackage`；绑定时把 entitlements 应用到目标 Client。
3. `addon`：在目标实例上叠加（流量/隧道/时长累加）。
4. 写 `RenewalRecord` + 幂等键防重复发放。

---

## 7. 业务流程

### 7.1 注册→购买→支付→开通（auto 模式）
1. 注册 `POST /api/auth/register`（需开 `allow_user_register`）→ 自动建 User+Client。
2. 登录 `POST /api/auth/token` 拿 Bearer；`GET /api/system/discovery` 拉能力/菜单。
3. 商城 `GET /api/saas/storefront/groups` + `.../products`（公开/登录可读）。
4. 下单 `POST /api/saas/orders` {product_id, qty, server_id?} → 生成 `Order(pending)` + 跳转支付。
5. 易支付支付 → `GET/POST /pay/notify/epay` 异步回调（MD5 验签 + 幂等）→ `Order=paid` + `Payment=success`。
6. 履约引擎开通实例 → 用户在「控制台/实例」看到新实例(VKEY/部署命令/二维码)。

### 7.2 池+绑定（pool_bind 模式，ddnsto 式）
4'. 支付成功 → 生成 `UserPackage(unbound)`，进入「我的套餐」。
5'. 用户 `POST /api/saas/packages/:id/bind` {client_id} → 应用权益到该实例；`/unbind` 解绑。

### 7.3 续费 / 到期
- 续费：对已有实例/套餐下单或用激活码 → 叠加 `ExpireAt`。
- 到期：生命周期监控自动断连（现成）；前端显示「套餐过期」。
- 批量续费：管理员 `POST /api/admin/saas/users/actions/bulk-renew` {user_ids, days/product_id}。

### 7.4 激活码
- 管理员 `POST /api/admin/saas/code-batches` 生成批次 → 导出卡密。
- 用户 `POST /api/saas/codes/redeem` {code} → 校验 → 履约（开通/续费/入池）。

### 7.5 渠道分销
- 渠道账号（基于现有 platform_user 雏形）→ 独立定价/佣金 → 专属下单链接(带渠道码) → 订单归集到渠道，佣金入 `Channel.balance`，对账报表。

---

## 8. 新增 API 设计

统一沿用现有响应信封 `{ "data": ..., "meta": {...} }` / 错误 `{ "error": {code,message} }`，写接口支持 `Idempotency-Key`。

### 8.1 商城/用户侧 `/api/saas/*`（登录用户；storefront 读取可匿名）
```
GET  /api/saas/storefront/groups            方案分级 + 权益清单
GET  /api/saas/storefront/products          商品 SKU(可按 group/server 过滤)
GET  /api/saas/servers                      可选服务器/区域目录
POST /api/saas/orders                       下单
GET  /api/saas/orders                       我的订单
GET  /api/saas/orders/:no                   订单详情(含支付状态)
POST /api/saas/orders/:no/actions/pay       发起/重新发起支付(返回支付跳转/二维码)
POST /api/saas/orders/:no/actions/cancel    取消未支付订单
GET  /api/saas/packages                     我的套餐(全部/未绑定/已绑定)
POST /api/saas/packages/:id/actions/bind    绑定到实例
POST /api/saas/packages/:id/actions/unbind  解绑
POST /api/saas/codes/redeem                 激活码兑换
GET  /api/saas/me/overview                  我的概览(实例/流量/到期/订单)
```

### 8.2 管理侧 `/api/admin/saas/*`（管理员）
```
CRUD /api/admin/saas/product-groups
CRUD /api/admin/saas/products
CRUD /api/admin/saas/servers
GET  /api/admin/saas/orders                 全部订单(筛选/导出)
POST /api/admin/saas/orders/:no/actions/refund | close | mark-paid
CRUD /api/admin/saas/code-batches           + 导出卡密
GET  /api/admin/saas/codes                   激活码列表/作废
CRUD /api/admin/saas/channels
POST /api/admin/saas/users/actions/bulk-renew
GET  /api/admin/saas/stats                   财务/销售看板
GET/POST /api/admin/saas/settings            支付配置/站点配置
GET  /api/admin/saas/audit-logs
CRUD /api/admin/saas/certs                   证书库(基于 host cert + ACME)
```

### 8.3 支付回调（独立路由，不走鉴权中间件）
```
GET/POST /pay/notify/:channel    第三方异步回调(验签+幂等)
GET      /pay/return/:channel     同步返回(跳转前端结果页)
```

---

## 9. 认证与权限
- SPA 全程 Bearer Token。登录失败限流/验证码/PoW 复用现有机制。
- Actor：`admin`（运营者，全权限）/`user`（客户，自助范围）/`channel`（渠道，分销范围，基于 platform_user）。
- 新权限串登记到角色表：管理员 `*`；普通用户 `products:read, orders:*(self), packages:*(self), codes:redeem`；渠道附加 `channels:read(self)`。
- **补全自助流程**：找回密码/改密/邮箱验证（现有缺失）放 P6；注册已有。

---

## 10. 前端工程（Ant Design Pro）

`web-saas/`：UmiJS Max + antd + ProComponents + ProLayout + ahooks。

- **认证**：`/api/auth/token` 拿 token 存 localStorage；请求拦截器注入 `Authorization`；401 跳登录。
- **引导**：登录后 `GET /api/system/discovery` → 渲染菜单/权限；按 actor 显示管理/自助菜单。
- **主题**：暗色 Teal 工程控制台风（沿用 [DESIGN.md](../../../DESIGN.md) 令牌：`--active-color:#14b8a6`，深色侧栏 + 多标签页 + KPI 卡），用 `/design-md` 技能统一；ConfigProvider 定制 antd token；**全用 antd/ProComponents，禁手写**。
- **模块(页面)**：登录/注册、仪表盘、控制台/实例、隧道配置(TCP/UDP/HTTP/SOCKS5/P2P/私密+域名)、证书、服务器、商城/购买、我的套餐、订单、激活码、渠道、用户/续费、系统设置/支付配置、教程中心。
- **构建嵌入**：`pnpm build` → `web-saas/dist` → 复制到 `web/spa/dist` → `//go:embed` → 服务于 `/`（SPA fallback 到 index.html）。

### 10.1 前端挂载与旧后台
- 新 SPA：根 `/` + 资产 `/saas-assets/*`；非 `/api`、`/captcha`、`/static`、`/legacy`、`/pay` 的路由回退到 SPA index.html（支持前端路由）。
- 旧 SSR：重挂到 `/legacy/*`（保留可用）。实现时通读 [web/routers/router.go](../../../web/routers/router.go)；若干净 remount 成本过高，则退化为「SPA 占 `/`，旧页保留原路径并在 SPA 内提供 `/legacy` 入口链接」，并在 plan 中记录最终取舍。

---

## 11. 支付对接（易支付 epay）
- `PaymentProvider` 接口：`CreatePayment(order) (payURL/qr, error)`、`VerifyCallback(req) (ok, tradeNo, error)`。
- `epay` 实现彩虹易支付协议：下单提交 `pid/type/out_trade_no/notify_url/return_url/name/money/sign(MD5)`；回调按字典序拼接 + key 做 MD5 验签。
- 配置项（支付配置页/`PaymentConfig`）：`epay_gateway`、`epay_pid`、`epay_key`、可选 `type`(alipay/wxpay)。
- 安全：回调验签 + 金额比对 + 幂等（同 trade_no 只履约一次）+ 订单状态机。

---

## 12. 后台定时服务（`server/engine_startup` 注册）
- **订单超时关闭**：扫描 `pending` 超 `expire_time` 的订单 → `closed`。
- **续费/到期扫描**：与现有生命周期监控协同（监控负责断连，本服务负责套餐状态翻 `expired` + 到期提醒）。
- **证书续期**：扫描临期证书 → ACME 续期（基于现有 auto SSL 能力）。
- **激活码 GC**：清理过期未用批次（可选）。

---

## 13. 配置项（nps.conf 新增）
```
# SaaS 平台
saas_enable=true
saas_db_driver=sqlite            # sqlite|mysql|postgres
saas_db_dsn=conf/saas.db         # mysql/pg 时为对应 DSN
saas_currency=CNY
# 支付(也可在「支付配置」页改, DB 优先)
epay_gateway=
epay_pid=
epay_key=
# 前端
saas_spa_base=/                  # 新 SPA 挂载路径
```

---

## 14. 路线图与验收

| 阶段 | 交付物 | 验收标准（必须本地实测通过） |
| :--- | :--- | :--- |
| **P0** | 地基 + 一个真实页 | `go build`/`go test` 通过；启动服务；SPA 在 `/` 可登录/注册；discovery 驱动菜单；「控制台/实例」页拉 `/api/clients` 显示真实数据；无头浏览器 E2E 通过 |
| **P1** | 内网穿透管理 | 隧道(TCP/UDP/HTTP/SOCKS5/P2P/私密)+域名+客户端详情(VKEY/部署命令/二维码)+节点状态+证书 页全部可用，E2E 覆盖增删改查 |
| **P2** | 商城+订单+支付 | 商品 CRUD；商城购买→下单→易支付(沙箱/mock)回调→履约开通实例 全链路 E2E 通过 |
| **P3** | 激活码 | 发批次→导出→兑换→履约 E2E 通过 |
| **P4** | 渠道+续费 | 渠道定价/佣金/对账 + 批量续费 + 续费记录 E2E 通过 |
| **P5** | 运营 | 教程中心 + 营销首页 + 支付/站点配置 + 公告 可用 |
| **P6** | 加固 | 找回密码/改密 + 审计 + 证书续期 + 定时任务 + 支付安全 全部就绪 |

---

## 15. 风险与对策
| 风险 | 对策 |
| :--- | :--- |
| 无 gcc，CGO SQLite 不可用 | 纯 Go `glebarez/sqlite`，`CGO_ENABLED=0` |
| 旧 SSR remount 到 /legacy 成本高 | 退化方案见 §10.1，plan 中定稿 |
| Bearer Token 无法吊销 | 短 TTL + 登出前端清除；敏感操作二次校验（P6） |
| 支付回调伪造/重放 | 验签 + 金额比对 + 幂等 + 状态机 |
| 履约重复发放 | 幂等键 + `RenewalRecord` 去重 |
| 前端构建产物体积 | 按需加载 + 嵌入压缩；构建脚本纳入 build_assets |
| 全功能测试覆盖 | Go 单测(billing/fulfill/payment) + Playwright E2E(关键闭环) |

---

## 16. 测试策略
- **Go 单元/集成测试**：`lib/billing`(模型/迁移/repo)、`fulfill`(履约/幂等)、`payment/epay`(验签)、新 handler(表驱动)。沿用现有测试风格。
- **前端**：关键页面组件测试（可选）+ 类型检查 + 构建通过。
- **E2E（Playwright/Chromium 无头）**：注册→登录→看实例→（P2 起）下单→mock 支付回调→看到已开通实例。每阶段补充对应闭环 E2E。
- **门禁**：每阶段结束 `go build ./... && go test ./... && pnpm -C web-saas build && playwright test` 全绿方算完成。
```
