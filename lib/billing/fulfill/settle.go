package fulfill

import (
	"fmt"
	"time"

	"github.com/djylb/nps/lib/billing"
)

// SettleOrder 是支付成功后的统一结算：置订单 paid、写支付流水、执行履约。
// 幂等：订单已是 paid 时直接返回，不重复写流水/履约。
//
// paidAmountCents 是本次回调/支付声明的实际到账金额（分）。结算前强制校验其
// 不低于订单金额，杜绝「低额支付高价套餐」——例如伪造/弱验签回调声明 ¥0.01 开通高价套餐。
// 对受信的内部结算（0 元试用 / 余额支付 / 模拟支付），调用方传订单金额本身即可通过。
func SettleOrder(db *billing.DB, store NpsStore, orderNo, channel, tradeNo string, paidAmountCents int64, now time.Time) error {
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

	// 金额防篡改：实际到账不得少于订单应付金额（缺失/为 0 的回调按 0 处理，必然被拒）。
	if paidAmountCents < order.AmountCents {
		return fmt.Errorf("paid amount %d below order amount %d (order %s)", paidAmountCents, order.AmountCents, orderNo)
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
		AmountCents: paidAmountCents, Status: "success", SignOK: true, PaidAt: &paidAt, CreatedAt: now,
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
