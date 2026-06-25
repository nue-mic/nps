package billing

import (
	"time"

	"github.com/djylb/nps/lib/logs"
	"gorm.io/gorm"
)

// StartBackground 启动 SaaS 后台维护任务（订单超时关闭等）。随进程常驻。
func StartBackground(db *DB) {
	if db == nil || !db.Ready() {
		return
	}
	go orderTimeoutLoop(db)
}

func orderTimeoutLoop(db *DB) {
	ticker := time.NewTicker(time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		closeExpiredOrders(db, time.Now())
	}
}

// closeExpiredOrders 把超时未支付的订单置为 closed，并归还其预占的库存，返回关闭数。
// 逐单条件关闭（仅当仍为 pending），避免与并发支付竞态导致已支付订单被错误关闭或库存重复归还。
func closeExpiredOrders(db *DB, now time.Time) int64 {
	if db == nil || !db.Ready() {
		return 0
	}
	var expired []Order
	if err := db.Where("status = ? AND expire_time > ? AND expire_time < ?", "pending", time.Time{}, now).
		Find(&expired).Error; err != nil {
		logs.Warn("scan expired orders error: %v", err)
		return 0
	}
	var closed int64
	for _, o := range expired {
		res := db.Model(&Order{}).Where("order_no = ? AND status = ?", o.OrderNo, "pending").
			Update("status", "closed")
		if res.Error != nil {
			logs.Warn("close expired order %s error: %v", o.OrderNo, res.Error)
			continue
		}
		if res.RowsAffected == 0 {
			continue // 已被并发支付/关闭
		}
		closed += res.RowsAffected
		// 归还下单时预占的库存（充值订单无库存，限量商品 Stock>=0 才计）。
		if o.Type != "recharge" && o.ProductID != 0 {
			db.Model(&Product{}).Where("id = ? AND stock >= 0", o.ProductID).
				UpdateColumn("stock", gorm.Expr("stock + 1"))
		}
	}
	if closed > 0 {
		logs.Info("closed %d expired pending orders", closed)
	}
	return closed
}
