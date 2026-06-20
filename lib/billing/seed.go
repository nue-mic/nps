package billing

import (
	"fmt"
	"sync/atomic"
	"time"
)

var orderSeq uint64

// NewOrderNo 生成趋势递增且唯一的订单号：NPS + 毫秒时间戳 + 4 位序列。
func NewOrderNo(now time.Time) string {
	n := atomic.AddUint64(&orderSeq, 1)
	return fmt.Sprintf("NPS%d%04d", now.UnixMilli(), n%10000)
}

// SeedDefaults 在商品为空时写入一组默认套餐（参考设计图与 ddnsto 的「带宽×时长」矩阵），
// 以便商城开箱即用。已存在数据则跳过。
func SeedDefaults(db *DB) error {
	if db == nil || !db.Ready() {
		return nil
	}
	var count int64
	if err := db.Model(&Product{}).Count(&count).Error; err != nil {
		return err
	}
	if count > 0 {
		return nil
	}

	group := ProductGroup{
		Name:        "进阶套餐",
		Subtitle:    "适合个人与小团队，按年付费更划算",
		Highlight:   true,
		FeatureList: `["不限设备数","自定义域名","SSL 证书","P2P 加速","技术支持"]`,
		Sort:        1,
		Status:      1,
	}
	if err := db.Create(&group).Error; err != nil {
		return err
	}

	ent4 := Entitlements{MaxClients: 1, MaxTunnels: 5, RateLimitBps: 4 * 1024 * 1024 / 8, FlowQuotaBytes: 0, MaxConnections: 50, Features: []string{"custom_domain", "ssl"}}
	ent8 := Entitlements{MaxClients: 1, MaxTunnels: 10, RateLimitBps: 8 * 1024 * 1024 / 8, FlowQuotaBytes: 0, MaxConnections: 100, Features: []string{"custom_domain", "ssl", "p2p"}}

	products := []Product{
		{GroupID: group.ID, Name: "4Mbps 体验套餐", Type: "trial", ProvisionMode: "auto", DurationDays: 7, PriceCents: 0, Entitlements: ent4.JSON(), Sort: 1, Status: 1},
		{GroupID: group.ID, Name: "4Mbps 月付套餐", Type: "subscription", ProvisionMode: "auto", DurationDays: 30, PriceCents: 900, OriginalPriceCents: 1200, Entitlements: ent4.JSON(), Sort: 2, Status: 1},
		{GroupID: group.ID, Name: "4Mbps 年付套餐", Type: "subscription", ProvisionMode: "auto", DurationDays: 366, PriceCents: 2600, OriginalPriceCents: 3600, Entitlements: ent4.JSON(), Sort: 3, Status: 1},
		{GroupID: group.ID, Name: "8Mbps 月付套餐", Type: "subscription", ProvisionMode: "auto", DurationDays: 30, PriceCents: 1500, OriginalPriceCents: 2000, Entitlements: ent8.JSON(), Sort: 4, Status: 1},
		{GroupID: group.ID, Name: "8Mbps 年付套餐", Type: "subscription", ProvisionMode: "auto", DurationDays: 366, PriceCents: 7800, OriginalPriceCents: 9600, Entitlements: ent8.JSON(), Sort: 5, Status: 1},
		{GroupID: group.ID, Name: "流量加量包 100GB", Type: "addon", ProvisionMode: "pool_bind", DurationDays: 0, PriceCents: 500, Entitlements: Entitlements{FlowQuotaBytes: 100 * 1024 * 1024 * 1024}.JSON(), Stackable: true, Sort: 6, Status: 1},
	}
	for i := range products {
		if err := db.Create(&products[i]).Error; err != nil {
			return err
		}
	}
	return nil
}
