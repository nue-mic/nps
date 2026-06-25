# NPS Console — 设计系统 (Design System)

> 本文件是 nps Web 管理面板的视觉设计单一真相源 (Single Source of Truth)。
> 所有 CSS（`web/static/css/style.css` 的令牌区块 + `nps-shell.css` / `nps-forms.css` / `nps-lists.css`）必须严格遵循此处定义的令牌与组件规范。
> **约束：纯 CSS 重构。** 不修改任何 HTML 结构、JS 钩子、元素 ID、`data-*`、`name`、`langtag` 属性或 DOM 结构——只重塑外观。

---

## 1. 设计理念 (Design Principles)

nps 是一款内网穿透 / 反向代理服务器，使用者是开发者与系统管理员，日常管理隧道、客户端、域名与流量。界面气质定位为 **「冷静、精密的工程控制台」(Calm Technical Console)**，参考 Linear / Vercel / Grafana 的克制美学。

| 原则 | 含义 |
| :--- | :--- |
| **精密克制 (Precise)** | 发丝级边框、柔和层级、克制留白；不喧宾夺主，让数据成为主角。 |
| **高密可读 (Legible at Density)** | 表格、仪表盘信息密集，排版必须始终清晰；行高、字号、对比度服务于扫读。 |
| **可信稳重 (Trustworthy)** | 这是基础设施工具——稳定、自信，不浮夸、不炫技。 |
| **双主题原生 (Dual-Theme Native)** | 明 / 暗主题均为一等公民，所有颜色均由令牌驱动，主题切换无割裂感。 |
| **一致性 (Consistent)** | 同类元素全站统一；杜绝「AI 拼接感」，看起来像原班团队的高水准产品。 |

---

## 2. 色彩令牌 (Color Tokens)

所有颜色通过 CSS 自定义属性定义于 `style.css`：浅色定义在 `:root`，深色覆盖在 `html[theme="dark-mode"], html[data-theme-resolved="dark"]`。
**禁止在组件 CSS 中硬编码颜色**，一律引用 `var(--token)`。

> ⚠️ 关键约束：ECharts 在运行时读取 `--text` 与 `--bg`（`getComputedStyle`），这两个令牌必须始终有意义。以下 30 个原有令牌名一个都不能删，只可改值。

### 2.1 中性 / 表面 / 文字 (Neutrals · Surfaces · Text)

| 令牌 | 浅色 (Light) | 深色 (Dark) | 用途 |
| :--- | :--- | :--- | :--- |
| `--bg-mid` | `#eef1f6` | `#0e1116` | 应用全局背景（页面底色） |
| `--bg` | `#ffffff` | `#161b22` | 输入框 / 代码块 / 基础底 |
| `--surface` | `#ffffff` | `#1a212b` | 卡片、模态框、下拉表面 |
| `--surface-soft` | `#f5f8fc` | `#141a21` | 次级表面（表头、悬浮态、登录渐变） |
| `--bg-title` | `#ffffff` | `#1f2730` | 卡片标题栏底 |
| `--base-color` | `#dfe3ea` | `#2b333d` | 滚动条轨道、占位面 |
| `--border-color` | `#e6e9f0` | `#2a323c` | **发丝边框（全站最常用结构令牌）** |
| `--text` | `#4b5563` | `#c3ccd6` | 正文文字（ECharts 读取） |
| `--color` | `#0f172a` | `#f3f6fa` | 标题 / 强调文字（近黑 / 近白） |

### 2.2 品牌 / 强调 / 状态 (Brand · Accent · Semantic)

| 令牌 | 浅色 | 深色 | 用途 |
| :--- | :--- | :--- | :--- |
| `--active-color` | `#14b8a6` | `#2dd4bf` | **签名强调色 (Teal)**：侧栏激活、单选选中、滚动条滑块 |
| `--scrollbar-hover-color` | `#94a3b8` | `#475569` | 滚动条滑块悬浮 |
| `--focus-ring` | `rgba(47,111,235,.22)` | `rgba(96,165,250,.30)` | 聚焦光环 |

语义色（新增别名令牌，供徽章 / 警告 / 状态使用，`soft` 为浅底变体）：

| 令牌 | 浅色 | 深色 |
| :--- | :--- | :--- |
| `--c-primary` / `--c-primary-soft` | `#2f6feb` / `rgba(47,111,235,.12)` | `#3b82f6` / `rgba(59,130,246,.18)` |
| `--c-success` / `--c-success-soft` | `#15a87b` / `rgba(21,168,123,.14)` | `#1cb389` / `rgba(28,179,137,.20)` |
| `--c-info` / `--c-info-soft` | `#0ea5b7` / `rgba(14,165,183,.14)` | `#22b8cc` / `rgba(34,184,204,.20)` |
| `--c-warning` / `--c-warning-soft` | `#e08a1e` / `rgba(224,138,30,.16)` | `#e0982f` / `rgba(224,152,47,.22)` |
| `--c-danger` / `--c-danger-soft` | `#e05566` / `rgba(224,85,102,.14)` | `#ec6878` / `rgba(236,104,120,.20)` |

### 2.3 按钮令牌 (Button Tokens)

`style.css` 中 `.btn-*` 既有硬编码 hex，也消费这些令牌——两处都要改，统一走令牌。

| 令牌 | 浅色 bg / hover | 深色 bg / hover |
| :--- | :--- | :--- |
| `--btn-primary-*` | `#2f6feb` / `#2459c9` | `#3b82f6` / `#2f6feb` |
| `--btn-success-*` | `#15a87b` / `#128a66` | `#1cb389` / `#169a76` |
| `--btn-info-*` | `#0ea5b7` / `#0c8c9b` | `#22b8cc` / `#1ca3b5` |
| `--btn-warning-*` | `#e08a1e` / `#c2761a` | `#e0982f` / `#c8852a` |
| `--btn-danger-*` | `#e05566` / `#c8485a` | `#ec6878` / `#d65766` |
| `--btn-secondary-bg` / `-hover` / `-color` | `#ffffff` / `#f1f4f9` / `#334155` | `#232b35` / `#2c3540` / `#e6edf5` |

### 2.4 侧栏令牌 (Sidebar — 双主题统一为深色)

侧栏在明暗两套主题下**均为深石板渐变**（经典「深色侧栏 + 浅色内容区」高级后台范式），定义于 `:root` 一次即可。

| 令牌 | 值 | 用途 |
| :--- | :--- | :--- |
| `--sidebar-bg-start` / `--sidebar-bg-end` | `#1e2a38` / `#161f29` | 侧栏纵向渐变 |
| `--sidebar-text` | `#93a4b7` | 导航项默认文字 |
| `--sidebar-text-strong` | `#e7eef6` | 导航项悬浮 / 资料名 |
| `--sidebar-active` | `#2dd4bf` | 激活态强调（左侧指示条 + 文字） |
| `--sidebar-active-bg` | `rgba(45,212,191,.12)` | 激活态底色 |
| `--sidebar-hover-bg` | `rgba(255,255,255,.05)` | 悬浮态底色 |
| `--sidebar-border` | `rgba(255,255,255,.06)` | 侧栏内分隔线 |

> `--nav-text-color` / `--nav-hover-color` 仍保留并对齐侧栏：浅深皆为 `#93a4b7` / `#2dd4bf`。

### 2.5 图标滤镜 / 登录背景

| 令牌 | 浅色 | 深色 |
| :--- | :--- | :--- |
| `--icon-saturate` / `--icon-brightness` | `0.85` / `0.85` | `1.0` / `1.0` |
| `--login-page-overlay` | `radial-gradient(circle at 50% -10%, rgba(47,111,235,.12), transparent 55%)` | `radial-gradient(circle at 50% -10%, rgba(45,212,191,.16), transparent 55%)` |

---

## 3. 字体与排版 (Typography)

```
--font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
             "Hiragino Sans GB", "Microsoft YaHei", Roboto, Helvetica, Arial, sans-serif;
--font-mono: "SourceCodePro", ui-monospace, SFMono-Regular, "JetBrains Mono",
             Menlo, Consolas, monospace;
```

| 层级 | 字号 | 字重 | 行高 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| 基础正文 body | `14px` (0.875rem) | 400 | 1.55 | 后台密度基准 |
| 卡片标题 `.ibox-title h5` | `0.95rem` | 600 | 1.4 | `color: var(--color)` |
| 指标数字 `.no-margins h1` | `1.9rem` | 700 | 1.1 | KPI 大数字，`color: var(--color)` |
| 列表/表单标题 `.nps-list-title` / `.nps-form-title` | `1.15rem` / `1.35rem` | 700 | 1.3 | |
| 副标题 `.nps-*-subtitle` | `0.9rem` | 400 | 1.55 | `var(--text)`，0.9 透明度 |
| 表头 `thead th` | `0.78rem` | 600 | — | 大写 + `letter-spacing: .04em`，`var(--text)` |
| 标签/徽章 | `0.72rem` | 600 | — | 大写、字距、药丸形 |
| 代码 / 端口 / 密钥 | `0.85rem` | 500 | — | `--font-mono` |

- 全局启用 `-webkit-font-smoothing: antialiased`。
- 端口号、ID、VKey、命令片段等技术值统一使用 `--font-mono`。

---

## 4. 间距、圆角、栅格 (Spacing · Radius · Layout)

**间距基准 4px**：`4 / 8 / 12 / 16 / 20 / 24 / 32`（rem：`.25 / .5 / .75 / 1 / 1.25 / 1.5 / 2`）。

| 令牌 | 值 | 用途 |
| :--- | :--- | :--- |
| `--radius-sm` | `6px` | 小控件、徽章内元素、代码块 |
| `--radius` | `10px` | **默认**：卡片、输入框、按钮、下拉 |
| `--radius-lg` | `16px` | 模态框、登录卡、大容器 |
| `--radius-pill` | `999px` | 徽章、药丸按钮、状态点 |

- 卡片内边距：标题 `1.1rem 1.4rem`；内容 `1.25rem 1.4rem`。
- 表格单元格：`.7rem .9rem`（紧凑但不拥挤）。
- 容器：沿用 `.wrapper-content` / `.row` 栅格，不改结构。
- 响应式断点沿用 Bootstrap：`576 / 768 / 992 / 1200`；移动端工具栏按钮整行铺满。

---

## 5. 高度与阴影 (Elevation & Shadows)

```
/* 浅色 */
--shadow-xs: 0 1px 2px rgba(15,23,42,.06);
--shadow-sm: 0 1px 3px rgba(15,23,42,.08), 0 1px 2px rgba(15,23,42,.04);
--shadow-md: 0 6px 18px rgba(15,23,42,.09), 0 2px 6px rgba(15,23,42,.05);
--shadow-lg: 0 18px 44px rgba(15,23,42,.16);
/* 深色 */
--shadow-xs: 0 1px 2px rgba(0,0,0,.45);
--shadow-sm: 0 1px 3px rgba(0,0,0,.5);
--shadow-md: 0 6px 20px rgba(0,0,0,.5);
--shadow-lg: 0 20px 50px rgba(0,0,0,.6);
```

层级规则：卡片 = `surface` + 发丝边框 + `--shadow-sm`，悬浮升至 `--shadow-md`；下拉 = `--shadow-md`；模态框 = `--shadow-lg`。深色下以「边框 + 深阴影」营造层级，避免纯黑。

---

## 6. 动效 (Motion)

- 统一过渡：`150–200ms ease`，作用于 `color / background-color / border-color / box-shadow / transform`。
- 卡片、表格行悬浮：`transform: translateY(-1px)` + 阴影抬升（克制）。
- 按钮按下：`transform: translateY(0) scale(.99)`。
- 必须包裹 `@media (prefers-reduced-motion: reduce)`：移除位移/缩放动效。

---

## 7. 组件规范 (Component Patterns)

> **文件归属（避免重叠）**：外壳/卡片/侧栏/顶栏/页脚/登录/仪表盘/模态/警告/代码块 → `nps-shell.css`；
> 所有表单控件/按钮/按钮组/下拉/选择器/复选开关 → `nps-forms.css`；
> 表格/bootstrap-table 外套/工具栏/分页/徽章状态/详情行 → `nps-lists.css`。

### 7.1 侧栏 (Sidebar)
- `.navbar-static-side` 深石板纵向渐变；右侧 `--sidebar-border` 发丝分隔。
- 导航项 `.nav.metismenu > li > a`：`--sidebar-text`，圆角 `--radius-sm`，左右留白；悬浮 → `--sidebar-text-strong` + `--sidebar-hover-bg`；激活 `li.active` → 左侧 3px `--sidebar-active` 指示条 + `--sidebar-active-bg` 底 + 文字/图标 teal。
- `.nav-header` 透明底；`#nps-profile-icon` 包裹为 **圆形头像底**（teal 柔光），名字 `--sidebar-text-strong`、角色 `--sidebar-text`。**绝不移除 JS 会改写的图标元素本身。**
- 折叠态 `.logo-element` 居中显示品牌缩写。

### 7.2 顶栏 (Top Navbar)
- `.nps-navbar`：`--surface` 底 + 底部发丝边框 + `--shadow-xs`，吸顶。
- 工具区 `.nps-topbar-tools`：`#theme-toggle` 与 `#languagemenu` 统一为 **幽灵图标药丸按钮**，最小 `2.75rem` 触达；主题切换有按下/激活态，预留 `fa-moon`↔`fa-sun` 图标切换空间。
- `.navbar-minimalize` 主色实心小按钮。

### 7.3 卡片 (ibox / panel)
- `.ibox`：`--surface`，圆角 `--radius`，发丝边框，`--shadow-sm`；悬浮 `--shadow-md` + 轻微抬升。
- `.ibox-title`：底部发丝分隔，标题 `h5` 用 `--color` 600 字重；`.ibox-content` 标准内边距。
- `.collapse-link` / `.close-link`：图标按钮化（悬浮变色），保持可点击；现状 `.ibox-tools { display:none }` 维持不变。
- `.panel.panel-default`（回调队列 KPI）按同款柔性卡处理。

### 7.4 指标卡 (KPI Tile)
- `.ibox-content h1.no-margins`：`1.9rem` 700 `--color`；其上 `.ibox-title h5` 作为静音小标题（`--text`、`.8rem`）。
- `.progress-small` 进度条：圆角 `--radius-pill`，高度 6px，填充 `--c-primary`；**不覆盖 JS 设置的 `width`**。

### 7.5 按钮 (Buttons)
- 统一圆角 `--radius`，字重 600，过渡 150ms，聚焦 `--focus-ring` 光环，按下轻微下沉。
- 实心：`primary/success/info/warning/danger` 走对应 `--btn-*` 令牌；悬浮加深 hover 令牌。
- `.btn-outline-*`：透明底 + 彩色边框/文字，悬浮反色填充。
- `.btn-default/.btn-secondary`：`--btn-secondary-*`。
- `.btn-group`：内部按钮连接处直角、首尾圆角；行内图标操作组紧凑等宽。
- 禁用态 `opacity:.6`，无阴影。

### 7.6 表单 (Forms)
- `.form-control`：`--bg` 底、发丝边框、圆角 `--radius`、`.55rem .85rem` 内边距；聚焦 → 边框转 `--c-primary` + `--focus-ring` 光环；占位符 `--text` 65% 透明。
- `.control-label` 块级 600；`.help-block` 静音小字；`.form-group` 间距 `1.15rem`。
- `bootstrap-select` 生成的 `.dropdown-toggle` 对齐原生 `.form-control` 外观；下拉项悬浮 `--c-primary-soft`。
- 原生复选框（`flow_reset`/`clear_password`/`enable_http` 等）→ 纯 CSS 自定义开关/勾选皮肤，**保持原生 input 功能**。
- `.hr-line-dashed` 升级为低调实线分隔。

### 7.7 表格 (Tables / bootstrap-table)
- 表头：`--surface-soft` 底，大写小字 + 字距，`--text`；行高紧凑。
- 行：底部发丝分隔；悬浮 `--c-primary-soft` 极淡底；隔行条纹极弱。
- `bootstrap-table` 外套（搜索框、列切换下拉、刷新、复选列、`.fixed-table-*`、分页）全部新写，对齐卡片观感；分页按钮药丸化，激活 `--c-primary`。
- `.detail-view` 展开区：`--surface-soft` 柔底 + 内边距；`<code>` 命令块走代码块样式；可点复制单元格悬浮显示「可复制」指针。

### 7.8 徽章与状态 (Badges & Status)
- 全部 **药丸形 `--radius-pill`**，`.72rem` 600 大写，柔底 + 同色文字（soft-pill）。
- 语义映射：`badge-primary`→主色；`badge-success`/`-warning`/`-danger`/`-info` 走对应语义令牌；
  非标准 `.badge-badge`（关闭/离线）→ 静音灰药丸；在线/开启用 `--c-success` 系。
- 状态点 / 可点 ping 徽章（`.client-online-ping`）保持可点击，加悬浮反馈。

### 7.9 模态框 / 下拉 / 警告 / 提示
- `.modal-content`：`--surface`，圆角 `--radius-lg`，`--shadow-lg`，头部发丝分隔，`×` 关闭按钮悬浮变色。
- `.dropdown-menu`：`--surface` + `--shadow-md` + 圆角；项悬浮 `--c-primary-soft`。
- `.alert-*`（**style.css 中不存在，需新写**）：柔底 + 左强调边 + 同色文字，四语义齐全。
- `.tooltip-inner` / `.popover`：深底圆角小卡；为纯图标操作按钮补 tooltip。

### 7.10 登录 / 注册 / 错误页
- `.login-page`：`--login-page-overlay` + 由 `--surface-soft`→`--bg-mid` 的渐变背景。
- `.login-card`：居中、圆角 `--radius-lg`、发丝边框、`--shadow-lg`；`.login-header` 含品牌 mark + 标题。
- `.input-icon` 字段：图标对齐、聚焦联动；`.captcha-group` 输入 + 验证码图并排均衡。
- `#loginBtn` 整宽主按钮，禁用态明确。
- 404 `.page-error / .tile`：品牌化卡片 + 层级留白。

### 7.11 杂项
- 滚动条：细（8px），滑块 `--active-color`，轨道 `--base-color`，悬浮 `--scrollbar-hover-color`。
- 代码 / 复制面板：`.nps-copy-pane` 等宽卡片；`<code>` / `.nps-code-block` 内边距、换行处理、复制指针。
- `.footer`：静音文字 + 顶部发丝分隔，层级清晰。
- ECharts 容器 `.nps-chart`/`.nps-chart-tall` 仅加内边距/空态，**绝不压缩盒尺寸**。

---

## 8. 无障碍 (Accessibility)
- 明暗两主题正文与表面对比度均达 WCAG AA。
- 所有可交互元素具可见聚焦光环（`--focus-ring`）。
- 工具栏图标按钮触达 ≥ `2.75rem`。
- 尊重 `prefers-reduced-motion`。

---

## 9. 禁改铁律 (Do-Not-Break — 摘要)
纯 CSS 重构，**严禁**：删改任何 HTML/JS；`display:none` 任何带 `langtag` 的元素、任何 JS 目标 ID/类、`data-nps-require-*` 条件元素（须保持可被 JS 切换）；覆盖 `.progress-bar` 的 `width`、`.nps-chart` 的盒尺寸（ECharts 测量）；移除 30 个原有令牌中任何一个；改动 Go 模板占位符。徽章 `.badge-badge`、`.alert-*`、`.panel`、bootstrap-table/select 外套为「新写」而非「改写」。
