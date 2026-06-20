package billing

import (
	"errors"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

var (
	ErrInsufficientBalance = errors.New("insufficient balance")
	ErrNotReady            = errors.New("billing db not ready")
)

// GetWallet 获取用户钱包，不存在则创建。
func GetWallet(db *DB, userID int) (*Wallet, error) {
	if db == nil || !db.Ready() {
		return nil, ErrNotReady
	}
	var w Wallet
	err := db.Where("user_id = ?", userID).First(&w).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		w = Wallet{UserID: userID, BalanceCents: 0, CreatedAt: time.Now(), UpdatedAt: time.Now()}
		if err := db.Create(&w).Error; err != nil {
			return nil, err
		}
		return &w, nil
	}
	if err != nil {
		return nil, err
	}
	return &w, nil
}

// CreditWallet 入账（充值/签到/退款/管理员加款）并记流水。
func CreditWallet(db *DB, userID int, amountCents int64, txType, ref, remark string, now time.Time) (*Wallet, error) {
	return adjustWallet(db, userID, amountCents, txType, ref, remark, now, false)
}

// DebitWallet 出账（余额支付/管理员扣款）。余额不足返回 ErrInsufficientBalance。
func DebitWallet(db *DB, userID int, amountCents int64, txType, ref, remark string, now time.Time) (*Wallet, error) {
	return adjustWallet(db, userID, -amountCents, txType, ref, remark, now, true)
}

func adjustWallet(db *DB, userID int, delta int64, txType, ref, remark string, now time.Time, checkBalance bool) (*Wallet, error) {
	if db == nil || !db.Ready() {
		return nil, ErrNotReady
	}
	if now.IsZero() {
		now = time.Now()
	}
	var out Wallet
	err := db.Transaction(func(tx *gorm.DB) error {
		var w Wallet
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("user_id = ?", userID).First(&w).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			w = Wallet{UserID: userID, BalanceCents: 0, CreatedAt: now, UpdatedAt: now}
			if err := tx.Create(&w).Error; err != nil {
				return err
			}
		} else if err != nil {
			return err
		}
		newBalance := w.BalanceCents + delta
		if checkBalance && newBalance < 0 {
			return ErrInsufficientBalance
		}
		w.BalanceCents = newBalance
		w.UpdatedAt = now
		if err := tx.Save(&w).Error; err != nil {
			return err
		}
		if err := tx.Create(&WalletTransaction{
			UserID: userID, Type: txType, AmountCents: delta, BalanceAfter: newBalance,
			Ref: ref, Remark: remark, CreatedAt: now,
		}).Error; err != nil {
			return err
		}
		out = w
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &out, nil
}

// DoCheckin 执行每日签到（每天一次），成功则发放奖励到余额。
// 返回：是否本次新签到、奖励金额、钱包。
func DoCheckin(db *DB, userID int, day string, rewardCents int64, now time.Time) (bool, int64, *Wallet, error) {
	if db == nil || !db.Ready() {
		return false, 0, nil, ErrNotReady
	}
	var existed CheckinRecord
	err := db.Where("user_id = ? AND day = ?", userID, day).First(&existed).Error
	if err == nil {
		w, _ := GetWallet(db, userID)
		return false, 0, w, nil // 今日已签到
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, 0, nil, err
	}
	if err := db.Create(&CheckinRecord{UserID: userID, Day: day, RewardCents: rewardCents, CreatedAt: now}).Error; err != nil {
		// 并发下唯一约束冲突 → 视为已签到
		w, _ := GetWallet(db, userID)
		return false, 0, w, nil
	}
	w, err := CreditWallet(db, userID, rewardCents, "checkin", "checkin:"+day, "每日签到奖励", now)
	if err != nil {
		return false, 0, nil, err
	}
	return true, rewardCents, w, nil
}
