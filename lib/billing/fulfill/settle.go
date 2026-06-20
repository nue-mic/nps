package fulfill

import (
	"time"

	"github.com/djylb/nps/lib/billing"
)

// SettleOrder 是支付成功后的统一结算：置订单 paid、写支付流水、执行履约。
// 幂等：订单已是 paid 时直接返回，不重复写流水/履约。
func SettleOrder(db *billing.DB, store NpsStore, orderNo, channel, tradeNo string, now time.Time) error {
	if db == nil || !db.Ready() {
		return ErrNilDB
	}
	if now.IsZero() {
		now = time.Now()
	}
	var order billing.Order
	if err := db.Where("order_no = ?", orderNo).First(&order).Error; err != nil {
		return err
	}

	paidAt := now
	res := db.Model(&billing.Order{}).Where("order_no = ? AND status <> ?", orderNo, "paid").
		Updates(map[string]any{"status": "paid", "paid_at": &paidAt, "pay_channel": channel})
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		// 已结算过：幂等返回。
		return nil
	}

	db.Create(&billing.Payment{
		OrderNo: orderNo, Channel: channel, TradeNo: tradeNo,
		AmountCents: order.AmountCents, Status: "success", SignOK: true, PaidAt: &paidAt, CreatedAt: now,
	})

	// 充值订单：入账到钱包余额，不开通实例。
	if order.Type == "recharge" {
		_, err := billing.CreditWallet(db, order.UserID, order.AmountCents, "recharge", orderNo, "余额充值", now)
		return err
	}

	// 套餐订单：履约开通/续费实例。
	var product billing.Product
	if err := db.First(&product, order.ProductID).Error; err != nil {
		return err
	}
	_, err := Apply(db, store, Request{
		UserID: order.UserID, Product: &product, Source: "order", SourceRef: orderNo,
		Operator: "payment:" + channel, Now: now,
	})
	return err
}
