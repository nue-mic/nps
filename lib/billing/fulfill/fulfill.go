// Package fulfill 是 SaaS 履约引擎：把已支付订单/已兑换激活码的「权益」应用到现有
// nps 的 User / Client（写到期、流量、限速、隧道数等），并以幂等键防止重复发放。
package fulfill

import (
	"errors"
	"fmt"
	"time"

	"github.com/djylb/nps/lib/billing"
	"github.com/djylb/nps/lib/file"
)

// NpsStore 是履约所需的穿透实体存储子集（生产环境由 file.GetDb() 实现，测试用内存假实现）。
type NpsStore interface {
	GetUser(id int) (*file.User, error)
	UpdateUser(u *file.User) error
	GetClientsByUserId(userId int) []*file.Client
	UpdateClient(c *file.Client) error
}

// Request 描述一次履约请求。
type Request struct {
	UserID    int
	Product   *billing.Product
	Source    string // order|code|admin|bulk
	SourceRef string // order_no / code / ...
	Operator  string
	// Now 可注入以便测试；为零值时取 time.Now()。
	Now time.Time
}

// IdemKey 返回该请求的幂等键。
func (r Request) IdemKey() string {
	return fmt.Sprintf("%s:%s", r.Source, r.SourceRef)
}

var (
	ErrNilDB        = errors.New("billing db not ready")
	ErrNilProduct   = errors.New("product is nil")
	ErrUserNotFound = errors.New("user not found")
	ErrNoClient     = errors.New("user has no provisionable client instance")
)

// Apply 执行履约：幂等校验 → 应用用户级与客户端级权益 → 写续费/履约记录。
// 返回写入(或已存在)的 RenewalRecord。
func Apply(db *billing.DB, store NpsStore, req Request) (*billing.RenewalRecord, error) {
	if db == nil || !db.Ready() {
		return nil, ErrNilDB
	}
	if req.Product == nil {
		return nil, ErrNilProduct
	}
	now := req.Now
	if now.IsZero() {
		now = time.Now()
	}

	// 幂等：同一来源只发放一次。
	idem := req.IdemKey()
	var existing billing.RenewalRecord
	if err := db.Where("idem_key = ?", idem).First(&existing).Error; err == nil {
		return &existing, nil
	}

	user, err := store.GetUser(req.UserID)
	if err != nil || user == nil {
		return nil, ErrUserNotFound
	}

	ent := billing.ParseEntitlements(req.Product.Entitlements)
	add := req.Product.Type == "addon" // 加量包累加；其余为基线(取较大值/直接设置)
	durationDays := req.Product.DurationDays

	beforeUser := snapshotUser(user)

	applyUserEntitlements(user, ent, add)
	if err := store.UpdateUser(user); err != nil {
		return nil, fmt.Errorf("update user: %w", err)
	}

	// 选择目标客户端实例：用户自有、id 最小的一个。
	target := pickTargetClient(store, req.UserID)
	if target == nil {
		return nil, ErrNoClient
	}
	beforeClient := snapshotClient(target)
	applyClientEntitlements(target, ent, durationDays, add, now)
	if err := store.UpdateClient(target); err != nil {
		return nil, fmt.Errorf("update client: %w", err)
	}

	clientID := target.Id
	rec := &billing.RenewalRecord{
		UserID:     req.UserID,
		ClientID:   &clientID,
		Source:     req.Source,
		SourceRef:  req.SourceRef,
		IdemKey:    idem,
		BeforeJSON: fmt.Sprintf(`{"user":%s,"client":%s}`, beforeUser, beforeClient),
		AfterJSON:  fmt.Sprintf(`{"user":%s,"client":%s}`, snapshotUser(user), snapshotClient(target)),
		Operator:   req.Operator,
		CreatedAt:  now,
	}
	if err := db.Create(rec).Error; err != nil {
		return nil, fmt.Errorf("write renewal record: %w", err)
	}
	return rec, nil
}

func pickTargetClient(store NpsStore, userID int) *file.Client {
	clients := store.GetClientsByUserId(userID)
	var target *file.Client
	for _, c := range clients {
		if c == nil {
			continue
		}
		if c.OwnerUserID != 0 && c.OwnerUserID != userID {
			continue
		}
		if target == nil || c.Id < target.Id {
			target = c
		}
	}
	return target
}

func applyUserEntitlements(u *file.User, ent billing.Entitlements, add bool) {
	u.MaxClients = mergeInt(u.MaxClients, ent.MaxClients, add)
	u.MaxTunnels = mergeInt(u.MaxTunnels, ent.MaxTunnels, add)
	u.MaxConnections = mergeInt(u.MaxConnections, ent.MaxConnections, add)
	if ent.RateLimitBps > 0 {
		u.RateLimit = mergeInt(u.RateLimit, int(ent.RateLimitBps), add)
	}
	if ent.FlowQuotaBytes > 0 {
		u.FlowLimit = mergeInt64(u.FlowLimit, ent.FlowQuotaBytes, add)
	}
}

func applyClientEntitlements(c *file.Client, ent billing.Entitlements, durationDays int, add bool, now time.Time) {
	if durationDays > 0 {
		base := now.Unix()
		if c.ExpireAt > base {
			base = c.ExpireAt // 未到期则从原到期时间叠加
		}
		c.ExpireAt = base + int64(durationDays)*86400
	}
	c.MaxTunnelNum = mergeInt(c.MaxTunnelNum, ent.MaxTunnels, add)
	c.MaxConn = mergeInt(c.MaxConn, ent.MaxConnections, add)
	if ent.RateLimitBps > 0 {
		c.RateLimit = mergeInt(c.RateLimit, int(ent.RateLimitBps), add)
	}
	if ent.FlowQuotaBytes > 0 {
		c.FlowLimit = mergeInt64(c.FlowLimit, ent.FlowQuotaBytes, add)
	}
	c.Status = true
}

// mergeInt：加量包累加；否则取较大值（不降级）。entVal<=0 时保持原值。
func mergeInt(cur, entVal int, add bool) int {
	if entVal <= 0 {
		return cur
	}
	if add {
		return cur + entVal
	}
	if entVal > cur {
		return entVal
	}
	return cur
}

func mergeInt64(cur, entVal int64, add bool) int64 {
	if entVal <= 0 {
		return cur
	}
	if add {
		return cur + entVal
	}
	if entVal > cur {
		return entVal
	}
	return cur
}

func snapshotUser(u *file.User) string {
	return fmt.Sprintf(`{"max_clients":%d,"max_tunnels":%d,"flow_limit":%d,"rate_limit":%d,"expire_at":%d}`,
		u.MaxClients, u.MaxTunnels, u.FlowLimit, u.RateLimit, u.ExpireAt)
}

func snapshotClient(c *file.Client) string {
	return fmt.Sprintf(`{"id":%d,"expire_at":%d,"flow_limit":%d,"rate_limit":%d,"max_tunnel_num":%d,"max_conn":%d}`,
		c.Id, c.ExpireAt, c.FlowLimit, c.RateLimit, c.MaxTunnelNum, c.MaxConn)
}
