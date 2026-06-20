package billing

import (
	"crypto/rand"
	"fmt"
	"strings"
	"time"
)

const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // 去除易混字符 I/O/0/1

func randomCode(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	var b strings.Builder
	for _, x := range buf {
		b.WriteByte(codeAlphabet[int(x)%len(codeAlphabet)])
	}
	return b.String(), nil
}

// GenerateCodeBatch 生成一个激活码批次及其 count 个唯一激活码。
func GenerateCodeBatch(db *DB, productID uint, count int, prefix string, now time.Time) (*CodeBatch, []ActivationCode, error) {
	if db == nil || !db.Ready() {
		return nil, nil, fmt.Errorf("billing db not ready")
	}
	if count <= 0 || count > 100000 {
		return nil, nil, fmt.Errorf("invalid code count %d", count)
	}
	var product Product
	if err := db.First(&product, productID).Error; err != nil {
		return nil, nil, fmt.Errorf("product not found")
	}
	prefix = strings.ToUpper(strings.TrimSpace(prefix))
	batch := CodeBatch{
		BatchNo:   "B" + now.Format("20060102150405"),
		ProductID: productID,
		Total:     count,
		Prefix:    prefix,
		Status:    1,
		CreatedAt: now,
	}
	if err := db.Create(&batch).Error; err != nil {
		return nil, nil, err
	}

	codes := make([]ActivationCode, 0, count)
	seen := map[string]struct{}{}
	for len(codes) < count {
		raw, err := randomCode(16)
		if err != nil {
			return nil, nil, err
		}
		code := raw
		if prefix != "" {
			code = prefix + "-" + raw
		}
		if _, dup := seen[code]; dup {
			continue
		}
		seen[code] = struct{}{}
		codes = append(codes, ActivationCode{
			Code: code, BatchID: batch.ID, ProductID: productID, Status: "unused", CreatedAt: now,
		})
	}
	if err := db.CreateInBatches(codes, 500).Error; err != nil {
		return nil, nil, err
	}
	return &batch, codes, nil
}
