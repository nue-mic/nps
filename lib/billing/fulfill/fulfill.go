// Package fulfill 是 SaaS 履约引擎：把已支付订单/已兑换激活码的「权益」应用到现有
// nps 的 User / Client（写到期、流量、限速、隧道数等），并以幂等键防止重复发放。
package fulfill

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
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
	ErrNilDB              = errors.New("billing db not ready")
	ErrNilProduct         = errors.New("product is nil")
	ErrUserNotFound       = errors.New("user not found")
	ErrNoClient           = errors.New("user has no provisionable client instance")
	ErrPackageNotFound    = errors.New("user package not found")
	ErrPackageForbidden   = errors.New("user package does not belong to caller / target client not owned")
	ErrPackageNotBindable = errors.New("user package is not in a bindable state")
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

	// pool_bind：买入「池」——创建未绑定 UserPackage，待用户绑定到自有实例时再履约权益，
	// 不在此刻套到任何实例（区别于 auto 模式的立即履约）。
	if strings.TrimSpace(req.Product.ProvisionMode) == "pool_bind" {
		pkg := &billing.UserPackage{
			UserID:               req.UserID,
			ProductID:            req.Product.ID,
			ProductName:          req.Product.Name,
			Source:               req.Source,
			SourceRef:            req.SourceRef,
			Status:               "unbound",
			EntitlementsSnapshot: req.Product.Entitlements,
			CreatedAt:            now,
			UpdatedAt:            now,
		}
		if err := db.Create(pkg).Error; err != nil {
			return nil, fmt.Errorf("create user package: %w", err)
		}
		rec := &billing.RenewalRecord{
			UserID:     req.UserID,
			Source:     req.Source,
			SourceRef:  req.SourceRef,
			IdemKey:    idem,
			BeforeJSON: "{}",
			AfterJSON:  fmt.Sprintf(`{"user_package":%d,"status":"unbound"}`, pkg.ID),
			Operator:   req.Operator,
			CreatedAt:  now,
		}
		if err := db.Create(rec).Error; err != nil {
			return nil, fmt.Errorf("write renewal record: %w", err)
		}
		return rec, nil
	}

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

// BindUserPackage 将池中未绑定套餐绑定到用户自有实例并一次性履约其权益。
// 原子认领(status unbound→bound)杜绝并发重复绑定；履约失败回滚为 unbound 以便重试。
func BindUserPackage(db *billing.DB, store NpsStore, userID, packageID, clientID int, now time.Time) (*billing.UserPackage, error) {
	if db == nil || !db.Ready() {
		return nil, ErrNilDB
	}
	if now.IsZero() {
		now = time.Now()
	}
	var pkg billing.UserPackage
	if err := db.First(&pkg, packageID).Error; err != nil {
		return nil, ErrPackageNotFound
	}
	if pkg.UserID != userID {
		return nil, ErrPackageForbidden
	}
	if pkg.Status != "unbound" {
		return nil, ErrPackageNotBindable
	}
	// 目标实例必须属于该用户。
	var target *file.Client
	for _, c := range store.GetClientsByUserId(userID) {
		if c != nil && c.Id == clientID && (c.OwnerUserID == 0 || c.OwnerUserID == userID) {
			target = c
			break
		}
	}
	if target == nil {
		return nil, ErrPackageForbidden
	}
	var product billing.Product
	if err := db.First(&product, pkg.ProductID).Error; err != nil {
		return nil, ErrNilProduct
	}
	user, err := store.GetUser(userID)
	if err != nil || user == nil {
		return nil, ErrUserNotFound
	}

	// 原子认领：仅当仍 unbound 时占位为 bound，杜绝并发重复绑定（双花）。
	start := now
	cid := clientID
	claim := db.Model(&billing.UserPackage{}).Where("id = ? AND status = ?", pkg.ID, "unbound").
		Updates(map[string]any{"status": "bound", "bound_client_id": &cid, "start_at": &start, "updated_at": now})
	if claim.Error != nil {
		return nil, claim.Error
	}
	if claim.RowsAffected == 0 {
		return nil, ErrPackageNotBindable
	}

	ent := billing.ParseEntitlements(pkg.EntitlementsSnapshot)
	add := product.Type == "addon"
	applyUserEntitlements(user, ent, add)
	if err := store.UpdateUser(user); err != nil {
		rollbackPackageBind(db, pkg.ID, now)
		return nil, fmt.Errorf("update user: %w", err)
	}
	applyClientEntitlements(target, ent, product.DurationDays, add, now)
	if err := store.UpdateClient(target); err != nil {
		rollbackPackageBind(db, pkg.ID, now)
		return nil, fmt.Errorf("update client: %w", err)
	}

	// 幂等履约记录（按包 id），并回填到期时间。
	idem := "bind:" + strconv.Itoa(int(pkg.ID))
	var existing billing.RenewalRecord
	if err := db.Where("idem_key = ?", idem).First(&existing).Error; err != nil {
		_ = db.Create(&billing.RenewalRecord{
			UserID: userID, ClientID: &cid, Source: "bind", SourceRef: strconv.Itoa(int(pkg.ID)),
			IdemKey: idem, Operator: "user", AfterJSON: snapshotClient(target), CreatedAt: now,
		}).Error
	}
	finalize := map[string]any{"updated_at": now}
	if product.DurationDays > 0 {
		exp := now.Add(time.Duration(product.DurationDays) * 24 * time.Hour)
		finalize["expire_at"] = &exp
	}
	db.Model(&billing.UserPackage{}).Where("id = ?", pkg.ID).Updates(finalize)

	if err := db.First(&pkg, packageID).Error; err != nil {
		return nil, err
	}
	return &pkg, nil
}

func rollbackPackageBind(db *billing.DB, id uint, now time.Time) {
	db.Model(&billing.UserPackage{}).Where("id = ?", id).
		Updates(map[string]any{"status": "unbound", "bound_client_id": nil, "start_at": nil, "updated_at": now})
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
