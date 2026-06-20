package billing

import (
	"time"

	"github.com/djylb/nps/lib/logs"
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

// closeExpiredOrders 把超时未支付的订单置为 closed，返回受影响行数。
func closeExpiredOrders(db *DB, now time.Time) int64 {
	if db == nil || !db.Ready() {
		return 0
	}
	res := db.Model(&Order{}).
		Where("status = ? AND expire_time > ? AND expire_time < ?", "pending", time.Time{}, now).
		Update("status", "closed")
	if res.Error != nil {
		logs.Warn("close expired orders error: %v", res.Error)
		return 0
	}
	if res.RowsAffected > 0 {
		logs.Info("closed %d expired pending orders", res.RowsAffected)
	}
	return res.RowsAffected
}
