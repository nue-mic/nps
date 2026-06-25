package api

import (
	"net/http"
	"strings"

	"github.com/djylb/nps/lib/billing"
	billingfulfill "github.com/djylb/nps/lib/billing/fulfill"
	"github.com/djylb/nps/lib/common"
	"github.com/djylb/nps/lib/file"
	"gorm.io/gorm"
)

type redeemRequest struct {
	Code string `json:"code"`
}

// SaasRedeemCode 用户兑换激活码：校验→履约→标记已用。
func (a *App) SaasRedeemCode(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	userID, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "only tenant users can redeem codes", nil)
		return
	}
	if !a.requireFeature(c, FeatureRedeem) {
		return
	}
	var body redeemRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	code := strings.ToUpper(strings.TrimSpace(body.Code))
	if code == "" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "code_required", "code is required", nil)
		return
	}
	db := saasDB()
	var ac billing.ActivationCode
	if err := db.Where("code = ?", code).First(&ac).Error; err != nil {
		respondManagementErrorMessage(c, http.StatusNotFound, "code_not_found", "激活码不存在", nil)
		return
	}
	if ac.Status != "unused" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "code_used", "激活码已被使用或已停用", nil)
		return
	}
	var product billing.Product
	if err := db.First(&product, ac.ProductID).Error; err != nil {
		respondManagementErrorMessage(c, http.StatusNotFound, "product_not_found", "套餐不存在", nil)
		return
	}
	now := common.TimeNow()
	boundUID := userID
	// 先原子认领：UPDATE ... WHERE status='unused' 仅一个并发请求能命中(RowsAffected==1)。
	// 旧流程「先 Apply 发权益、后标记已用」无事务/无认领，两个用户可并发兑换同一码造成跨租户双花。
	claim := db.Model(&billing.ActivationCode{}).Where("code = ? AND status = ?", code, "unused").
		Updates(map[string]any{"status": "used", "bound_user_id": &boundUID, "redeemed_at": &now})
	if claim.Error != nil {
		respondManagementError(c, http.StatusInternalServerError, claim.Error)
		return
	}
	if claim.RowsAffected == 0 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "code_used", "激活码已被使用或已停用", nil)
		return
	}
	db.Model(&billing.CodeBatch{}).Where("id = ?", ac.BatchID).UpdateColumn("used", gorm.Expr("used + 1"))

	// 认领成功后再履约；履约失败则回滚认领与计数，使卡密可重试、不被白白消耗。
	if _, err := billingfulfill.Apply(db, file.GetDb(), billingfulfill.Request{
		UserID: userID, Product: &product, Source: "code", SourceRef: code, Operator: "redeem", Now: now,
	}); err != nil {
		db.Model(&billing.ActivationCode{}).Where("code = ?", code).
			Updates(map[string]any{"status": "unused", "bound_user_id": nil, "redeemed_at": nil})
		db.Model(&billing.CodeBatch{}).Where("id = ? AND used > 0", ac.BatchID).UpdateColumn("used", gorm.Expr("used - 1"))
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	a.writeAudit(c, "code.redeem", "activation_code", code, map[string]any{"product_id": product.ID})
	respondManagementData(c, http.StatusOK, map[string]any{"redeemed": true, "product_name": product.Name}, saasMeta(c))
}

// ---------- 管理端 ----------

type genBatchRequest struct {
	ProductID uint   `json:"product_id"`
	Count     int    `json:"count"`
	Prefix    string `json:"prefix"`
}

func (a *App) SaasAdminGenerateCodes(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var body genBatchRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	batch, codes, err := billing.GenerateCodeBatch(saasDB(), body.ProductID, body.Count, body.Prefix, common.TimeNow())
	if err != nil {
		respondManagementError(c, http.StatusBadRequest, err)
		return
	}
	a.writeAudit(c, "code.generate", "code_batch", batch.BatchNo, map[string]any{"count": body.Count})
	respondManagementData(c, http.StatusOK, map[string]any{"batch": batch, "count": len(codes)}, saasMeta(c))
}

func (a *App) SaasAdminListBatches(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var batches []billing.CodeBatch
	saasDB().Order("id desc").Limit(1000).Find(&batches)
	respondManagementData(c, http.StatusOK, batches, saasMeta(c))
}

func (a *App) SaasAdminListCodes(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	q := saasDB().Order("id desc").Limit(5000)
	if bid := strings.TrimSpace(c.String("batch_id")); bid != "" {
		q = q.Where("batch_id = ?", bid)
	}
	var codes []billing.ActivationCode
	q.Find(&codes)
	respondManagementData(c, http.StatusOK, codes, saasMeta(c))
}
