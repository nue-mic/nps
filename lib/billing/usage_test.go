package billing

import (
	"testing"
	"time"
)

func TestUpsertAndTrend(t *testing.T) {
	db := testDB(t)
	defer db.Close()
	now := time.Unix(1_700_000_000, 0)

	// 同一天两次 upsert → 只保留一条，取最新值
	if err := UpsertUsageSnapshot(db, 1, "2026-06-01", 1000, 2, 1, now); err != nil {
		t.Fatalf("upsert1: %v", err)
	}
	if err := UpsertUsageSnapshot(db, 1, "2026-06-01", 5000, 3, 2, now); err != nil {
		t.Fatalf("upsert2: %v", err)
	}
	if err := UpsertUsageSnapshot(db, 1, "2026-06-02", 8000, 3, 0, now); err != nil {
		t.Fatalf("upsert3: %v", err)
	}

	trend, err := GetUsageTrend(db, 1, 30)
	if err != nil {
		t.Fatalf("trend: %v", err)
	}
	if len(trend) != 2 {
		t.Fatalf("trend len = %d, want 2", len(trend))
	}
	if trend[0].Day != "2026-06-01" || trend[0].TotalFlowBytes != 5000 {
		t.Fatalf("day1 = %+v, want flow 5000", trend[0])
	}
	if trend[1].Day != "2026-06-02" || trend[1].TotalFlowBytes != 8000 {
		t.Fatalf("day2 = %+v", trend[1])
	}
}
