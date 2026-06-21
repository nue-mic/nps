package api

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/djylb/nps/lib/billing"
	billingfulfill "github.com/djylb/nps/lib/billing/fulfill"
	"github.com/djylb/nps/lib/billing/payment"
	"github.com/djylb/nps/lib/common"
	"github.com/djylb/nps/lib/file"
	"github.com/djylb/nps/lib/servercfg"
)

// writeAudit 写一条审计日志（db 未就绪则静默跳过）。
func (a *App) writeAudit(c Context, action, targetType, targetID string, detail map[string]any) {
	db := saasDB()
	if db == nil || !db.Ready() {
		return
	}
	actor := c.Actor()
	username, role := "", ""
	if actor != nil {
		username = actor.Username
		if len(actor.Roles) > 0 {
			role = actor.Roles[0]
		}
	}
	var detailStr string
	if detail != nil {
		if b, err := json.Marshal(detail); err == nil {
			detailStr = string(b)
		}
	}
	db.Create(&billing.AuditLog{
		Actor: username, Role: role, Action: action, TargetType: targetType, TargetID: targetID,
		Detail: detailStr, IP: c.ClientIP(), CreatedAt: common.TimeNow(),
	})
}

// ---------- 系统设置 / 支付配置 ----------

var settingKeys = func() []string {
	keys := []string{
		"epay_gateway", "epay_pid", "epay_key", "epay_type",
		"site_name", "site_icp", "site_customer", "announcement",
		"checkin_reward_cents",
	}
	// 追加官方支付通道（支付宝/微信/Stripe）凭证键 + 自助功能开关键。
	keys = append(keys, payment.ExtraSettingKeys()...)
	return append(keys, saasFeatureKeys()...)
}()

func (a *App) SaasAdminGetSettings(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	db := saasDB()
	out := map[string]string{}
	for _, k := range settingKeys {
		var s billing.Setting
		if err := db.First(&s, "key = ?", k).Error; err == nil {
			out[k] = s.Value
		} else {
			out[k] = ""
		}
	}
	respondManagementData(c, http.StatusOK, out, saasMeta(c))
}

func (a *App) SaasAdminUpdateSettings(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var body map[string]string
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	db := saasDB()
	now := common.TimeNow()
	for k, v := range body {
		if !allowedSettingKey(k) {
			continue
		}
		db.Save(&billing.Setting{Key: k, Value: strings.TrimSpace(v), UpdatedAt: now})
	}
	a.writeAudit(c, "settings.update", "settings", "", nil)
	a.SaasAdminGetSettings(c)
}

func allowedSettingKey(k string) bool {
	for _, x := range settingKeys {
		if x == k {
			return true
		}
	}
	return false
}

// SaasPublicSettings 返回面向前端的公开站点信息（站点名/ICP/客服/公告 + 支付是否就绪）。
func (a *App) SaasPublicSettings(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		respondManagementData(c, http.StatusOK, map[string]any{}, saasMeta(c))
		return
	}
	db := saasDB()
	get := func(k string) string {
		var s billing.Setting
		if err := db.First(&s, "key = ?", k).Error; err == nil {
			return s.Value
		}
		return ""
	}
	channels := readyPaymentChannels(get)
	epayReady := false
	for _, ch := range channels {
		if ch == "epay" {
			epayReady = true
		}
	}
	respondManagementData(c, http.StatusOK, map[string]any{
		"site_name":     get("site_name"),
		"site_icp":      get("site_icp"),
		"site_customer": get("site_customer"),
		"announcement":  get("announcement"),
		"epay_ready":    epayReady,
		"pay_channels":  channels,                            // 已配置就绪、可供下单选择的官方通道（含 manual 兜底）
		"features":      saasFeatureStates(servercfg.Current()), // 各自助功能开关有效值，供前端 gating
	}, saasMeta(c))
}

// ---------- 自助改密 ----------

type changePwdRequest struct {
	OldPassword string `json:"old_password"`
	NewPassword string `json:"new_password"`
}

func (a *App) SaasChangePassword(c Context) {
	setManagementNoStoreHeaders(c)
	userID, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "only tenant users can change password", nil)
		return
	}
	if !a.requireFeature(c, FeatureSelfPassword) {
		return
	}
	var body changePwdRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	if len(strings.TrimSpace(body.NewPassword)) < 6 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "weak_password", "新密码至少 6 位", nil)
		return
	}
	db := file.GetDb()
	user, err := db.GetUser(userID)
	if err != nil || user == nil {
		respondManagementErrorMessage(c, http.StatusNotFound, "user_not_found", "user not found", nil)
		return
	}
	if user.Password != body.OldPassword {
		respondManagementErrorMessage(c, http.StatusBadRequest, "wrong_password", "原密码不正确", nil)
		return
	}
	user.Password = body.NewPassword
	if err := db.UpdateUser(user); err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	a.writeAudit(c, "account.change_password", "user", strconv.Itoa(userID), nil)
	respondManagementData(c, http.StatusOK, map[string]any{"changed": true}, saasMeta(c))
}

// ---------- 服务器目录 ----------

func (a *App) SaasServers(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var servers []billing.Server
	saasDB().Where("status <> ?", "offline").Order("sort asc, id asc").Find(&servers)
	respondManagementData(c, http.StatusOK, servers, saasMeta(c))
}

func (a *App) SaasAdminListServers(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var servers []billing.Server
	saasDB().Order("sort asc, id asc").Find(&servers)
	respondManagementData(c, http.StatusOK, servers, saasMeta(c))
}

func (a *App) SaasAdminCreateServer(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var s billing.Server
	if !decodeCanonicalJSONObject(c, &s) {
		return
	}
	s.ID = 0
	if strings.TrimSpace(s.Status) == "" {
		s.Status = "online"
	}
	s.CreatedAt = common.TimeNow()
	if err := saasDB().Create(&s).Error; err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	a.writeAudit(c, "server.create", "server", strconv.FormatUint(uint64(s.ID), 10), nil)
	respondManagementData(c, http.StatusOK, s, saasMeta(c))
}

func (a *App) SaasAdminDeleteServer(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	saasDB().Delete(&billing.Server{}, c.String("id"))
	respondManagementData(c, http.StatusOK, map[string]any{"deleted": true}, saasMeta(c))
}

// ---------- 渠道 ----------

func (a *App) SaasAdminListChannels(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var chs []billing.Channel
	saasDB().Order("id desc").Find(&chs)
	respondManagementData(c, http.StatusOK, chs, saasMeta(c))
}

func (a *App) SaasAdminCreateChannel(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var ch billing.Channel
	if !decodeCanonicalJSONObject(c, &ch) {
		return
	}
	ch.ID = 0
	if strings.TrimSpace(ch.Code) == "" {
		ch.Code = "CH" + common.TimeNow().Format("20060102150405")
	}
	ch.CreatedAt = common.TimeNow()
	if err := saasDB().Create(&ch).Error; err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	a.writeAudit(c, "channel.create", "channel", ch.Code, nil)
	respondManagementData(c, http.StatusOK, ch, saasMeta(c))
}

func (a *App) SaasAdminDeleteChannel(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	saasDB().Delete(&billing.Channel{}, c.String("id"))
	respondManagementData(c, http.StatusOK, map[string]any{"deleted": true}, saasMeta(c))
}

// ---------- 批量续费 ----------

type bulkRenewRequest struct {
	UserIDs []int `json:"user_ids"`
	Days    int   `json:"days"`
}

func (a *App) SaasAdminBulkRenew(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var body bulkRenewRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	if body.Days == 0 || len(body.UserIDs) == 0 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "invalid_request", "user_ids 与 days 必填", nil)
		return
	}
	db := file.GetDb()
	now := common.TimeNow()
	affected := 0
	for _, uid := range body.UserIDs {
		clients := db.GetClientsByUserId(uid)
		for _, cl := range clients {
			if cl == nil {
				continue
			}
			base := now.Unix()
			if cl.ExpireAt > base {
				base = cl.ExpireAt
			}
			cl.ExpireAt = base + int64(body.Days)*86400
			cl.Status = true
			if err := db.UpdateClient(cl); err == nil {
				affected++
			}
		}
		clientID := 0
		saasDB().Create(&billing.RenewalRecord{
			UserID: uid, ClientID: &clientID, Source: "bulk", SourceRef: "admin-bulk",
			IdemKey:  "bulk:" + strconv.Itoa(uid) + ":" + now.Format("20060102150405.000"),
			Operator: "admin", CreatedAt: now,
		})
	}
	a.writeAudit(c, "user.bulk_renew", "user", "", map[string]any{"users": len(body.UserIDs), "days": body.Days})
	respondManagementData(c, http.StatusOK, map[string]any{"renewed_clients": affected}, saasMeta(c))
}

// ---------- 商品 改/删 ----------

func (a *App) SaasAdminUpdateProduct(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	id := c.String("id")
	var patch map[string]any
	if !decodeCanonicalJSONObject(c, &patch) {
		return
	}
	delete(patch, "id")
	delete(patch, "created_at")
	if err := saasDB().Model(&billing.Product{}).Where("id = ?", id).Updates(patch).Error; err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	var p billing.Product
	saasDB().First(&p, id)
	a.writeAudit(c, "product.update", "product", id, nil)
	respondManagementData(c, http.StatusOK, p, saasMeta(c))
}

func (a *App) SaasAdminDeleteProduct(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	saasDB().Delete(&billing.Product{}, c.String("id"))
	a.writeAudit(c, "product.delete", "product", c.String("id"), nil)
	respondManagementData(c, http.StatusOK, map[string]any{"deleted": true}, saasMeta(c))
}

// ---------- 审计日志 ----------

func (a *App) SaasAdminAuditLogs(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var logs []billing.AuditLog
	saasDB().Order("id desc").Limit(1000).Find(&logs)
	respondManagementData(c, http.StatusOK, logs, saasMeta(c))
}

// ---------- 管理员给用户分配套餐（免支付开通） ----------

func genVKey() string {
	b := make([]byte, 12)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// ensureUserClient 确保用户拥有一个客户端实例（手动建的用户默认无实例），无则创建。
func ensureUserClient(uid int) (*file.Client, error) {
	db := file.GetDb()
	for _, cl := range db.GetClientsByUserId(uid) {
		if cl != nil && cl.OwnerUserID == uid {
			return cl, nil
		}
	}
	var vkey string
	for i := 0; i < 6; i++ {
		vkey = genVKey()
		if _, err := db.GetClientByVerifyKey(vkey); err != nil {
			break
		}
	}
	cl := file.NewClient(vkey, false, false)
	cl.OwnerUserID = uid
	cl.UserId = uid
	cl.Remark = "管理员分配"
	cl.Status = true
	if err := db.NewClient(cl); err != nil {
		return nil, err
	}
	return cl, nil
}

type assignPackageRequest struct {
	ProductID uint `json:"product_id"`
}

// SaasAdminAssignPackage 管理员为指定用户分配套餐（免支付直接开通/续费）。
func (a *App) SaasAdminAssignPackage(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, err := strconv.Atoi(strings.TrimSpace(c.String("id")))
	if err != nil || uid <= 0 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "invalid_user", "无效的用户 ID", nil)
		return
	}
	var body assignPackageRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	var product billing.Product
	if err := saasDB().First(&product, body.ProductID).Error; err != nil {
		respondManagementErrorMessage(c, http.StatusNotFound, "product_not_found", "套餐不存在", nil)
		return
	}
	if _, err := ensureUserClient(uid); err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	now := common.TimeNow()
	operator := "admin"
	if c.Actor() != nil {
		operator = c.Actor().Username
	}
	if _, err := billingfulfill.Apply(saasDB(), file.GetDb(), billingfulfill.Request{
		UserID: uid, Product: &product, Source: "admin",
		SourceRef: fmt.Sprintf("assign-%d-%d", uid, now.UnixNano()), Operator: operator, Now: now,
	}); err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	a.writeAudit(c, "user.assign_package", "user", strconv.Itoa(uid), map[string]any{"product_id": product.ID, "product": product.Name})
	respondManagementData(c, http.StatusOK, map[string]any{"assigned": true, "product_name": product.Name}, saasMeta(c))
}
