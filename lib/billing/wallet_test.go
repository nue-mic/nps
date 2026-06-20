package billing

import (
	"testing"
	"time"
)

func TestWalletCreditDebit(t *testing.T) {
	db := testDB(t)
	defer db.Close()
	now := time.Unix(1_700_000_000, 0)

	w, err := CreditWallet(db, 1, 5000, "recharge", "R1", "充值", now)
	if err != nil || w.BalanceCents != 5000 {
		t.Fatalf("credit: %+v err=%v", w, err)
	}
	w, err = DebitWallet(db, 1, 3000, "spend", "O1", "消费", now)
	if err != nil || w.BalanceCents != 2000 {
		t.Fatalf("debit: %+v err=%v", w, err)
	}
	// 余额不足
	if _, err := DebitWallet(db, 1, 9999, "spend", "O2", "超额", now); err != ErrInsufficientBalance {
		t.Fatalf("expected insufficient balance, got %v", err)
	}
	// 流水条数：credit + debit = 2（失败的不记）
	var cnt int64
	db.Model(&WalletTransaction{}).Where("user_id = ?", 1).Count(&cnt)
	if cnt != 2 {
		t.Fatalf("transactions = %d, want 2", cnt)
	}
}

func TestCheckinOncePerDay(t *testing.T) {
	db := testDB(t)
	defer db.Close()
	now := time.Unix(1_700_000_000, 0)
	day := now.Format("2006-01-02")

	ok, reward, w, err := DoCheckin(db, 7, day, 10, now)
	if err != nil || !ok || reward != 10 || w.BalanceCents != 10 {
		t.Fatalf("first checkin: ok=%v reward=%d bal=%v err=%v", ok, reward, w, err)
	}
	// 同一天再签到 → 不再奖励
	ok2, reward2, w2, err := DoCheckin(db, 7, day, 10, now)
	if err != nil || ok2 || reward2 != 0 || w2.BalanceCents != 10 {
		t.Fatalf("second checkin should be no-op: ok=%v reward=%d bal=%v", ok2, reward2, w2)
	}
	// 次日可再签到
	day2 := now.AddDate(0, 0, 1).Format("2006-01-02")
	ok3, _, w3, _ := DoCheckin(db, 7, day2, 10, now)
	if !ok3 || w3.BalanceCents != 20 {
		t.Fatalf("next day checkin: ok=%v bal=%v", ok3, w3)
	}
}

func TestGetWalletCreatesIfMissing(t *testing.T) {
	db := testDB(t)
	defer db.Close()
	w, err := GetWallet(db, 42)
	if err != nil || w.UserID != 42 || w.BalanceCents != 0 {
		t.Fatalf("get wallet: %+v err=%v", w, err)
	}
}
