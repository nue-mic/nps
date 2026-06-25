package billing

import (
	"encoding/json"
	"time"
)

// 金额一律以「分」(int64) 存储，避免浮点误差。

// Entitlements 是权益驱动商品模型的核心：一个 Product 携带一组权益，
// 履约引擎据此写入现有 nps 的 User/Client 限额字段或创建实例。
type Entitlements struct {
	MaxClients     int      `json:"max_clients,omitempty"`      // 可开通实例/设备数 -> User.MaxClients
	MaxTunnels     int      `json:"max_tunnels,omitempty"`      // 隧道数上限 -> Client.MaxTunnelNum
	PortQuota      int      `json:"port_quota,omitempty"`       // 端口配额(可选)
	FlowQuotaBytes int64    `json:"flow_quota_bytes,omitempty"` // 流量额度 -> FlowLimit
	FlowResetCycle string   `json:"flow_reset_cycle,omitempty"` // none|monthly
	RateLimitBps   int64    `json:"rate_limit_bps,omitempty"`   // 带宽限速 -> RateLimit (bytes/s)
	MaxConnections int      `json:"max_connections,omitempty"`  // 连接数 -> MaxConn
	ServerScope    []int64  `json:"server_scope,omitempty"`     // 允许的服务器目录 id
	Features       []string `json:"features,omitempty"`         // custom_domain|fixed_port|ssl|p2p ...
}

func (e Entitlements) JSON() string {
	b, _ := json.Marshal(e)
	return string(b)
}

func ParseEntitlements(s string) Entitlements {
	var e Entitlements
	if s != "" {
		_ = json.Unmarshal([]byte(s), &e)
	}
	return e
}

// ProductGroup 方案/分级（免费/进阶/专业/旗舰，或按服务器分组），商城卡片的展示分组。
type ProductGroup struct {
	ID          uint      `gorm:"primaryKey" json:"id"`
	Name        string    `gorm:"size:128;not null" json:"name"`
	Subtitle    string    `gorm:"size:255" json:"subtitle"`
	Highlight   bool      `gorm:"default:false" json:"highlight"` // 推荐
	FeatureList string    `gorm:"type:text" json:"feature_list"`  // JSON 数组: 套餐权益展示清单
	Sort        int       `gorm:"default:0" json:"sort"`
	Status      int       `gorm:"default:1" json:"status"` // 1 上架 0 下架
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// Product SKU：可购买单元。type+provision_mode 覆盖 订阅/加量包/试用/激活码 全玩法。
type Product struct {
	ID                 uint      `gorm:"primaryKey" json:"id"`
	GroupID            uint      `gorm:"index" json:"group_id"`
	Name               string    `gorm:"size:128;not null" json:"name"`
	Type               string    `gorm:"size:32;default:subscription;index" json:"type"`       // subscription|addon|trial|code
	ProvisionMode      string    `gorm:"size:32;default:auto" json:"provision_mode"`           // auto|pool_bind
	DurationDays       int       `gorm:"default:0" json:"duration_days"`                       // 0=不限/一次性
	PriceCents         int64     `gorm:"default:0" json:"price_cents"`
	OriginalPriceCents int64     `gorm:"default:0" json:"original_price_cents"`
	Currency           string    `gorm:"size:8;default:CNY" json:"currency"`
	ServerID           *uint     `gorm:"index" json:"server_id"`         // 绑定服务器目录(可空)
	Entitlements       string    `gorm:"type:text" json:"entitlements"`  // Entitlements JSON
	Stackable          bool      `gorm:"default:false" json:"stackable"` // 加量包可叠加
	Stock              int       `gorm:"default:-1" json:"stock"`        // -1 不限
	Sort               int       `gorm:"default:0" json:"sort"`
	Status             int       `gorm:"default:1;index" json:"status"` // 1 上架 0 下架
	Remark             string    `gorm:"size:255" json:"remark"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
}

// Server 服务器/区域目录（多服务器选购，对齐设计图「深圳200M阿里云」）。
type Server struct {
	ID            uint      `gorm:"primaryKey" json:"id"`
	Name          string    `gorm:"size:128;not null" json:"name"`
	Region        string    `gorm:"size:64" json:"region"`
	ISP           string    `gorm:"size:32" json:"isp"`       // 联通/电信/移动/BGP
	NodeRef       string    `gorm:"size:128;index" json:"node_ref"` // 关联在线 nps 节点/客户端标识
	BandwidthMbps int       `gorm:"default:0" json:"bandwidth_mbps"`
	Capacity      int       `gorm:"default:0" json:"capacity"`
	Used          int       `gorm:"default:0" json:"used"`
	Status        string    `gorm:"size:16;default:online" json:"status"` // online|offline|full
	Sort          int       `gorm:"default:0" json:"sort"`
	Remark        string    `gorm:"size:255" json:"remark"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

// Order 订单。Type 区分套餐购买与余额充值。
type Order struct {
	ID          uint      `gorm:"primaryKey" json:"id"`
	OrderNo     string    `gorm:"size:64;uniqueIndex;not null" json:"order_no"`
	Type        string    `gorm:"size:16;default:package;index" json:"type"` // package|recharge
	UserID      int       `gorm:"index;not null" json:"user_id"`             // 现有 nps User.Id
	Username    string    `gorm:"size:128" json:"username"`
	ProductID   uint      `gorm:"index" json:"product_id"`
	ProductName string    `gorm:"size:128" json:"product_name"`
	Qty         int       `gorm:"default:1" json:"qty"`
	AmountCents int64     `gorm:"default:0" json:"amount_cents"`
	Currency    string    `gorm:"size:8;default:CNY" json:"currency"`
	Status      string    `gorm:"size:16;default:pending;index" json:"status"` // pending|paid|closed|refunded
	ChannelID   *uint     `gorm:"index" json:"channel_id"`                     // 渠道分销(可空)
	PayChannel  string    `gorm:"size:32" json:"pay_channel"`                  // epay ...
	CouponCode  string    `gorm:"size:64" json:"coupon_code"`
	ServerID    *uint     `json:"server_id"`
	ExpireTime  time.Time `json:"expire_time"` // 支付超时关闭时间
	PaidAt      *time.Time `json:"paid_at"`
	Meta        string    `gorm:"type:text" json:"meta"` // JSON
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// Payment 支付流水。
type Payment struct {
	ID          uint       `gorm:"primaryKey" json:"id"`
	OrderNo     string     `gorm:"size:64;index;not null" json:"order_no"`
	Channel     string     `gorm:"size:32" json:"channel"`
	OutTradeNo  string     `gorm:"size:64;index" json:"out_trade_no"`
	TradeNo     string     `gorm:"size:128;index" json:"trade_no"` // 第三方
	AmountCents int64      `gorm:"default:0" json:"amount_cents"`
	Status      string     `gorm:"size:16;default:pending;index" json:"status"` // pending|success|failed
	SignOK      bool       `gorm:"default:false" json:"sign_ok"`
	RawCallback string     `gorm:"type:text" json:"raw_callback"`
	PaidAt      *time.Time `json:"paid_at"`
	CreatedAt   time.Time  `json:"created_at"`
}

// UserPackage 我的套餐（买入池, ddnsto 式：未绑定->绑定到某实例）。
type UserPackage struct {
	ID                   uint       `gorm:"primaryKey" json:"id"`
	UserID               int        `gorm:"index;not null" json:"user_id"`
	ProductID            uint       `gorm:"index" json:"product_id"`
	ProductName          string     `gorm:"size:128" json:"product_name"`
	Source               string     `gorm:"size:16" json:"source"`     // order|code|gift|trial
	SourceRef            string     `gorm:"size:64;index" json:"source_ref"`
	Status               string     `gorm:"size:16;default:unbound;index" json:"status"` // unbound|bound|expired|refunded
	BoundClientID        *int       `gorm:"index" json:"bound_client_id"`
	EntitlementsSnapshot string     `gorm:"type:text" json:"entitlements_snapshot"`
	StartAt              *time.Time `json:"start_at"`
	ExpireAt             *time.Time `json:"expire_at"`
	CreatedAt            time.Time  `json:"created_at"`
	UpdatedAt            time.Time  `json:"updated_at"`
}

// CodeBatch 激活码批次。
type CodeBatch struct {
	ID        uint       `gorm:"primaryKey" json:"id"`
	BatchNo   string     `gorm:"size:64;uniqueIndex" json:"batch_no"`
	ProductID uint       `gorm:"index" json:"product_id"`
	Total     int        `gorm:"default:0" json:"total"`
	Used      int        `gorm:"default:0" json:"used"`
	Prefix    string     `gorm:"size:32" json:"prefix"`
	Status    int        `gorm:"default:1" json:"status"` // 1 启用 0 停用
	ExpireAt  *time.Time `json:"expire_at"`
	Remark    string     `gorm:"size:255" json:"remark"`
	CreatedAt time.Time  `json:"created_at"`
}

// ActivationCode 激活码。
type ActivationCode struct {
	ID          uint       `gorm:"primaryKey" json:"id"`
	Code        string     `gorm:"size:64;uniqueIndex;not null" json:"code"`
	BatchID     uint       `gorm:"index" json:"batch_id"`
	ProductID   uint       `gorm:"index" json:"product_id"`
	Status      string     `gorm:"size:16;default:unused;index" json:"status"` // unused|used|disabled
	BoundUserID *int       `gorm:"index" json:"bound_user_id"`
	RedeemedAt  *time.Time `json:"redeemed_at"`
	CreatedAt   time.Time  `json:"created_at"`
}

// Channel 渠道/经销商。
type Channel struct {
	ID             uint      `gorm:"primaryKey" json:"id"`
	Name           string    `gorm:"size:128;not null" json:"name"`
	OwnerUserID    int       `gorm:"index" json:"owner_user_id"`
	Code           string    `gorm:"size:64;uniqueIndex" json:"code"`  // 渠道码
	CommissionRate int       `gorm:"default:0" json:"commission_rate"` // 万分比 (bps)
	PricingOverride string   `gorm:"type:text" json:"pricing_override"` // JSON: product_id->price_cents
	Status         int       `gorm:"default:1" json:"status"`
	BalanceCents   int64     `gorm:"default:0" json:"balance_cents"`
	Remark         string    `gorm:"size:255" json:"remark"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

// RenewalRecord 续费/履约记录（审计与去重）。
type RenewalRecord struct {
	ID         uint      `gorm:"primaryKey" json:"id"`
	UserID     int       `gorm:"index" json:"user_id"`
	ClientID   *int      `gorm:"index" json:"client_id"`
	Source     string    `gorm:"size:16" json:"source"` // order|code|admin|bulk
	SourceRef  string    `gorm:"size:64;index" json:"source_ref"`
	IdemKey    string    `gorm:"size:128;uniqueIndex" json:"idem_key"` // 幂等键, 防重复发放
	BeforeJSON string    `gorm:"type:text" json:"before"`
	AfterJSON  string    `gorm:"type:text" json:"after"`
	Operator   string    `gorm:"size:128" json:"operator"`
	CreatedAt  time.Time `json:"created_at"`
}

// AuditLog 审计（经事件 Hook 写入）。
type AuditLog struct {
	ID         uint      `gorm:"primaryKey" json:"id"`
	Actor      string    `gorm:"size:128;index" json:"actor"`
	Role       string    `gorm:"size:32" json:"role"`
	Action     string    `gorm:"size:64;index" json:"action"`
	TargetType string    `gorm:"size:64" json:"target_type"`
	TargetID   string    `gorm:"size:64" json:"target_id"`
	Detail     string    `gorm:"type:text" json:"detail"` // JSON
	IP         string    `gorm:"size:64" json:"ip"`
	CreatedAt  time.Time `json:"created_at"`
}

// Setting 站点/支付配置（KV，单表）。敏感值由上层加密。
type Setting struct {
	Key       string    `gorm:"size:128;primaryKey" json:"key"`
	Value     string    `gorm:"type:text" json:"value"`
	UpdatedAt time.Time `json:"updated_at"`
}

// Wallet 用户钱包（余额，单位：分）。参考 sub2api 的自助充值/余额支付。
type Wallet struct {
	ID           uint      `gorm:"primaryKey" json:"id"`
	UserID       int       `gorm:"uniqueIndex;not null" json:"user_id"`
	BalanceCents int64     `gorm:"default:0" json:"balance_cents"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// WalletTransaction 钱包流水。
type WalletTransaction struct {
	ID          uint      `gorm:"primaryKey" json:"id"`
	UserID      int       `gorm:"index;not null" json:"user_id"`
	Type        string    `gorm:"size:16;index" json:"type"` // recharge|spend|checkin|admin|refund
	AmountCents int64     `json:"amount_cents"`              // 正为入账，负为出账
	BalanceAfter int64    `json:"balance_after"`
	Ref         string    `gorm:"size:64;index" json:"ref"` // 订单号/来源
	Remark      string    `gorm:"size:255" json:"remark"`
	CreatedAt   time.Time `json:"created_at"`
}

// CheckinRecord 每日签到记录（每人每天一条）。参考 all-api-hub 的签到奖励。
type CheckinRecord struct {
	ID          uint      `gorm:"primaryKey" json:"id"`
	UserID      int       `gorm:"index;not null;uniqueIndex:idx_user_day" json:"user_id"`
	Day         string    `gorm:"size:10;not null;uniqueIndex:idx_user_day" json:"day"` // YYYY-MM-DD
	RewardCents int64     `json:"reward_cents"`
	CreatedAt   time.Time `json:"created_at"`
}

// UsageSnapshot 每日用量快照（用于仪表盘流量趋势图）。参考 sub2api 的用量看板。
type UsageSnapshot struct {
	ID             uint      `gorm:"primaryKey" json:"id"`
	UserID         int       `gorm:"index;not null;uniqueIndex:idx_usage_user_day" json:"user_id"`
	Day            string    `gorm:"size:10;not null;uniqueIndex:idx_usage_user_day" json:"day"`
	TotalFlowBytes int64     `json:"total_flow_bytes"`
	InstanceCount  int       `json:"instance_count"`
	OnlineCount    int       `json:"online_count"`
	UpdatedAt      time.Time `json:"updated_at"`
}

// Ticket 工单（客服）。
type Ticket struct {
	ID          uint      `gorm:"primaryKey" json:"id"`
	UserID      int       `gorm:"index;not null" json:"user_id"`
	Username    string    `gorm:"size:128" json:"username"`
	Subject     string    `gorm:"size:255;not null" json:"subject"`
	Category    string    `gorm:"size:32" json:"category"` // billing|technical|other
	Status      string    `gorm:"size:16;default:open;index" json:"status"` // open|replied|closed
	LastReplyAt time.Time `json:"last_reply_at"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// TicketMessage 工单消息（一问一答）。
type TicketMessage struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	TicketID  uint      `gorm:"index;not null" json:"ticket_id"`
	FromAdmin bool      `json:"from_admin"`
	Author    string    `gorm:"size:128" json:"author"`
	Content   string    `gorm:"type:text;not null" json:"content"`
	CreatedAt time.Time `json:"created_at"`
}

// AllModels 返回需要 AutoMigrate 的全部模型。
func AllModels() []interface{} {
	return []interface{}{
		&ProductGroup{},
		&Product{},
		&Server{},
		&Order{},
		&Payment{},
		&UserPackage{},
		&CodeBatch{},
		&ActivationCode{},
		&Channel{},
		&RenewalRecord{},
		&AuditLog{},
		&Setting{},
		&Wallet{},
		&WalletTransaction{},
		&CheckinRecord{},
		&UsageSnapshot{},
		&Ticket{},
		&TicketMessage{},
	}
}
