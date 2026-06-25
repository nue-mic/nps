package api

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/djylb/nps/lib/billing"
	billingfulfill "github.com/djylb/nps/lib/billing/fulfill"
	"github.com/djylb/nps/lib/common"
	"github.com/djylb/nps/lib/file"
)

// SaasWallet 返回当前用户的钱包余额与最近流水。
func (a *App) SaasWallet(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "only tenant users have wallet", nil)
		return
	}
	wallet, err := billing.GetWallet(saasDB(), uid)
	if err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	var txs []billing.WalletTransaction
	saasDB().Where("user_id = ?", uid).Order("id desc").Limit(100).Find(&txs)
	respondManagementData(c, http.StatusOK, map[string]any{
		"balance_cents": wallet.BalanceCents,
		"transactions":  txs,
	}, saasMeta(c))
}

type rechargeRequest struct {
	AmountCents int64  `json:"amount_cents"`
	PayChannel  string `json:"pay_channel"`
}

// SaasRecharge 创建一笔充值订单（支付成功后入账余额）。
func (a *App) SaasRecharge(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "only tenant users can recharge", nil)
		return
	}
	if !a.requireFeature(c, FeatureWalletRecharge) {
		return
	}
	var body rechargeRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	if body.AmountCents < 100 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "amount_too_small", "充值金额至少 ¥1", nil)
		return
	}
	if body.AmountCents > maxRechargeCents {
		respondManagementErrorMessage(c, http.StatusBadRequest, "amount_too_large", "单次充值金额超出上限", nil)
		return
	}
	now := common.TimeNow()
	order := billing.Order{
		OrderNo:     billing.NewOrderNo(now),
		Type:        "recharge",
		UserID:      uid,
		Username:    strings.TrimSpace(c.Actor().Username),
		ProductName: "余额充值",
		Qty:         1,
		AmountCents: body.AmountCents,
		Currency:    billing.LoadConfig().Currency,
		Status:      "pending",
		PayChannel:  strings.TrimSpace(body.PayChannel),
		ExpireTime:  now.Add(30 * 60 * 1e9),
		CreatedAt:   now,
	}
	if err := saasDB().Create(&order).Error; err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	respondManagementData(c, http.StatusOK, order, saasMeta(c))
}

// SaasPayOrderBalance 用余额支付套餐订单。
func (a *App) SaasPayOrderBalance(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "login required", nil)
		return
	}
	if !a.requireFeature(c, FeatureBalancePay) {
		return
	}
	order, ok := a.loadOwnedOrder(c, c.String("id"))
	if !ok {
		return
	}
	if order.Status != "pending" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "order_not_payable", "订单不可支付", nil)
		return
	}
	if order.Type == "recharge" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "recharge_no_balance", "充值订单不能用余额支付", nil)
		return
	}
	now := common.TimeNow()
	// 先扣款（原子校验余额），再结算履约；履约失败则退款。
	if _, err := billing.DebitWallet(saasDB(), uid, order.AmountCents, "spend", order.OrderNo, "余额支付："+order.ProductName, now); err != nil {
		if err == billing.ErrInsufficientBalance {
			respondManagementErrorMessage(c, http.StatusBadRequest, "insufficient_balance", "余额不足，请先充值", nil)
			return
		}
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	if err := billingfulfill.SettleOrder(saasDB(), file.GetDb(), order.OrderNo, "balance", "balance-"+order.OrderNo, order.AmountCents, now); err != nil {
		_, _ = billing.CreditWallet(saasDB(), uid, order.AmountCents, "refund", order.OrderNo, "余额支付失败退款", now)
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	a.writeAudit(c, "order.pay_balance", "order", order.OrderNo, map[string]any{"amount": order.AmountCents})
	var updated billing.Order
	saasDB().Where("order_no = ?", order.OrderNo).First(&updated)
	respondManagementData(c, http.StatusOK, updated, saasMeta(c))
}

// SaasCheckinStatus 返回今日是否已签到。
func (a *App) SaasCheckinStatus(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, ok := saasActorUserID(c)
	if !ok {
		respondManagementData(c, http.StatusOK, map[string]any{"checked": false}, saasMeta(c))
		return
	}
	day := common.TimeNow().Format("2006-01-02")
	var rec billing.CheckinRecord
	checked := saasDB().Where("user_id = ? AND day = ?", uid, day).First(&rec).Error == nil
	respondManagementData(c, http.StatusOK, map[string]any{"checked": checked, "reward_cents": checkinReward()}, saasMeta(c))
}

// SaasCheckin 执行每日签到。
func (a *App) SaasCheckin(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "login required", nil)
		return
	}
	if !a.requireFeature(c, FeatureCheckin) {
		return
	}
	now := common.TimeNow()
	day := now.Format("2006-01-02")
	rewarded, reward, wallet, err := billing.DoCheckin(saasDB(), uid, day, checkinReward(), now)
	if err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	if !rewarded {
		respondManagementErrorMessage(c, http.StatusBadRequest, "already_checked", "今日已签到", nil)
		return
	}
	respondManagementData(c, http.StatusOK, map[string]any{
		"rewarded": true, "reward_cents": reward, "balance_cents": wallet.BalanceCents,
	}, saasMeta(c))
}

// checkinReward 读取签到奖励金额（设置项 checkin_reward_cents，默认 10 分）。
func checkinReward() int64 {
	if saasDB() == nil || !saasDB().Ready() {
		return 10
	}
	var s billing.Setting
	if err := saasDB().First(&s, "key = ?", "checkin_reward_cents").Error; err == nil {
		if v, err := strconv.ParseInt(strings.TrimSpace(s.Value), 10, 64); err == nil && v > 0 {
			return v
		}
	}
	return 10
}

// SaasAdminAdjustBalance 管理员为用户调整余额。
func (a *App) SaasAdminAdjustBalance(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, err := strconv.Atoi(strings.TrimSpace(c.String("id")))
	if err != nil || uid <= 0 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "invalid_user", "无效用户", nil)
		return
	}
	var body struct {
		AmountCents int64  `json:"amount_cents"`
		Remark      string `json:"remark"`
	}
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	if body.AmountCents == 0 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "invalid_amount", "金额不能为 0", nil)
		return
	}
	now := common.TimeNow()
	remark := strings.TrimSpace(body.Remark)
	if remark == "" {
		remark = "管理员调整"
	}
	var wallet *billing.Wallet
	if body.AmountCents > 0 {
		wallet, err = billing.CreditWallet(saasDB(), uid, body.AmountCents, "admin", "admin-adjust", remark, now)
	} else {
		wallet, err = billing.DebitWallet(saasDB(), uid, -body.AmountCents, "admin", "admin-adjust", remark, now)
	}
	if err != nil {
		if err == billing.ErrInsufficientBalance {
			respondManagementErrorMessage(c, http.StatusBadRequest, "insufficient_balance", "用户余额不足", nil)
			return
		}
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	a.writeAudit(c, "wallet.admin_adjust", "user", strconv.Itoa(uid), map[string]any{"amount": body.AmountCents})
	respondManagementData(c, http.StatusOK, map[string]any{"balance_cents": wallet.BalanceCents}, saasMeta(c))
}
