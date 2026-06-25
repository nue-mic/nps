package billing

import (
	"time"

	"gorm.io/gorm/clause"
)

// UpsertUsageSnapshot 写入/更新某用户某天的用量快照（按 user_id+day 唯一）。
func UpsertUsageSnapshot(db *DB, userID int, day string, totalFlow int64, instCount, onlineCount int, now time.Time) error {
	if db == nil || !db.Ready() {
		return ErrNotReady
	}
	snap := UsageSnapshot{
		UserID: userID, Day: day, TotalFlowBytes: totalFlow,
		InstanceCount: instCount, OnlineCount: onlineCount, UpdatedAt: now,
	}
	return db.Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "user_id"}, {Name: "day"}},
		DoUpdates: clause.AssignmentColumns([]string{"total_flow_bytes", "instance_count", "online_count", "updated_at"}),
	}).Create(&snap).Error
}

// GetUsageTrend 返回用户最近 days 天的用量快照（按日期升序）。
func GetUsageTrend(db *DB, userID, days int) ([]UsageSnapshot, error) {
	if db == nil || !db.Ready() {
		return nil, ErrNotReady
	}
	if days <= 0 || days > 365 {
		days = 30
	}
	var snaps []UsageSnapshot
	err := db.Where("user_id = ?", userID).Order("day asc").Limit(days).Find(&snaps).Error
	return snaps, err
}
