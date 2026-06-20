package billing

import (
	"path/filepath"
	"testing"
	"time"
)

func testDB(t *testing.T) *DB {
	t.Helper()
	db, err := Open("sqlite", filepath.Join(t.TempDir(), "codes.db"))
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if err := db.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	return db
}

func TestGenerateCodeBatchUniqueAndCounted(t *testing.T) {
	db := testDB(t)
	defer db.Close()
	grp := ProductGroup{Name: "g"}
	db.Create(&grp)
	p := Product{GroupID: grp.ID, Name: "卡密商品", Type: "code", DurationDays: 30}
	db.Create(&p)

	now := time.Unix(1_700_000_000, 0)
	batch, codes, err := GenerateCodeBatch(db, p.ID, 50, "NPS", now)
	if err != nil {
		t.Fatalf("generate: %v", err)
	}
	if batch.Total != 50 || len(codes) != 50 {
		t.Fatalf("expected 50 codes, got batch.Total=%d len=%d", batch.Total, len(codes))
	}
	// 唯一性
	seen := map[string]bool{}
	for _, c := range codes {
		if seen[c.Code] {
			t.Fatalf("duplicate code %s", c.Code)
		}
		seen[c.Code] = true
		if c.Status != "unused" {
			t.Fatalf("code status = %s, want unused", c.Status)
		}
	}
	// 落库数量
	var cnt int64
	db.Model(&ActivationCode{}).Where("batch_id = ?", batch.ID).Count(&cnt)
	if cnt != 50 {
		t.Fatalf("persisted codes = %d, want 50", cnt)
	}
}

func TestGenerateCodeBatchInvalid(t *testing.T) {
	db := testDB(t)
	defer db.Close()
	if _, _, err := GenerateCodeBatch(db, 999, 10, "", time.Unix(1, 0)); err == nil {
		t.Fatal("expected product-not-found error")
	}
	grp := ProductGroup{Name: "g"}
	db.Create(&grp)
	p := Product{GroupID: grp.ID, Name: "x"}
	db.Create(&p)
	if _, _, err := GenerateCodeBatch(db, p.ID, 0, "", time.Unix(1, 0)); err == nil {
		t.Fatal("expected invalid-count error")
	}
}

func TestCloseExpiredOrders(t *testing.T) {
	db := testDB(t)
	defer db.Close()
	now := time.Unix(1_700_000_000, 0)
	// 一个已超时的 pending、一个未超时的 pending、一个已支付。
	db.Create(&Order{OrderNo: "A", Status: "pending", ExpireTime: now.Add(-time.Hour), CreatedAt: now})
	db.Create(&Order{OrderNo: "B", Status: "pending", ExpireTime: now.Add(time.Hour), CreatedAt: now})
	db.Create(&Order{OrderNo: "C", Status: "paid", ExpireTime: now.Add(-time.Hour), CreatedAt: now})

	n := closeExpiredOrders(db, now)
	if n != 1 {
		t.Fatalf("closed %d orders, want 1", n)
	}
	var a, b, c Order
	db.Where("order_no = ?", "A").First(&a)
	db.Where("order_no = ?", "B").First(&b)
	db.Where("order_no = ?", "C").First(&c)
	if a.Status != "closed" || b.Status != "pending" || c.Status != "paid" {
		t.Fatalf("unexpected statuses: A=%s B=%s C=%s", a.Status, b.Status, c.Status)
	}
}
