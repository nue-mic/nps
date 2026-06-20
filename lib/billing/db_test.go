package billing

import (
	"path/filepath"
	"testing"
)

func TestOpenMigrateAndCRUDSQLite(t *testing.T) {
	dsn := filepath.Join(t.TempDir(), "saas_test.db")
	db, err := Open("sqlite", dsn)
	if err != nil {
		t.Fatalf("Open sqlite: %v", err)
	}
	defer db.Close()

	if err := db.Migrate(); err != nil {
		t.Fatalf("Migrate: %v", err)
	}

	group := ProductGroup{Name: "进阶套餐", Subtitle: "推荐", Highlight: true}
	if err := db.Create(&group).Error; err != nil {
		t.Fatalf("create group: %v", err)
	}
	if group.ID == 0 {
		t.Fatal("group ID not assigned")
	}

	ent := Entitlements{MaxClients: 1, MaxTunnels: 10, RateLimitBps: 1048576, Features: []string{"ssl", "p2p"}}
	product := Product{
		GroupID:      group.ID,
		Name:         "8Mbps 1年套餐",
		Type:         "subscription",
		DurationDays: 366,
		PriceCents:   7800,
		Entitlements: ent.JSON(),
	}
	if err := db.Create(&product).Error; err != nil {
		t.Fatalf("create product: %v", err)
	}

	var got Product
	if err := db.First(&got, product.ID).Error; err != nil {
		t.Fatalf("read product: %v", err)
	}
	if got.PriceCents != 7800 || got.DurationDays != 366 {
		t.Fatalf("product mismatch: %+v", got)
	}
	gotEnt := ParseEntitlements(got.Entitlements)
	if gotEnt.MaxTunnels != 10 || gotEnt.RateLimitBps != 1048576 || len(gotEnt.Features) != 2 {
		t.Fatalf("entitlements mismatch: %+v", gotEnt)
	}
}

func TestEntitlementsRoundTrip(t *testing.T) {
	in := Entitlements{
		MaxClients: 3, MaxTunnels: 20, FlowQuotaBytes: 107374182400,
		FlowResetCycle: "monthly", RateLimitBps: 4194304, MaxConnections: 100,
		ServerScope: []int64{1, 2}, Features: []string{"custom_domain"},
	}
	out := ParseEntitlements(in.JSON())
	if out.MaxClients != 3 || out.FlowQuotaBytes != 107374182400 || out.FlowResetCycle != "monthly" {
		t.Fatalf("roundtrip mismatch: %+v", out)
	}
	if len(out.ServerScope) != 2 || out.ServerScope[1] != 2 {
		t.Fatalf("server scope mismatch: %+v", out.ServerScope)
	}
}

func TestOpenUnsupportedDriver(t *testing.T) {
	if _, err := Open("oracle", ""); err == nil {
		t.Fatal("expected error for unsupported driver")
	}
}

func TestConfigFromSnapshotDefaults(t *testing.T) {
	cfg := configFromSnapshot(nil)
	if cfg.Driver != "sqlite" || cfg.Currency != "CNY" || !cfg.Enable {
		t.Fatalf("unexpected defaults: %+v", cfg)
	}
}
