package payment

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"fmt"
	"sort"
	"strings"
)

// normalizePEM 将裸 base64 密钥补成 PEM 格式（支付宝控制台常给裸 base64）。
func normalizePEM(key, kind string) string {
	key = strings.TrimSpace(key)
	if strings.Contains(key, "-----BEGIN") {
		return key
	}
	var header, footer string
	switch kind {
	case "private":
		header, footer = "-----BEGIN PRIVATE KEY-----", "-----END PRIVATE KEY-----"
	default:
		header, footer = "-----BEGIN PUBLIC KEY-----", "-----END PUBLIC KEY-----"
	}
	// 每 64 字符换行
	var b strings.Builder
	b.WriteString(header + "\n")
	for i := 0; i < len(key); i += 64 {
		end := i + 64
		if end > len(key) {
			end = len(key)
		}
		b.WriteString(key[i:end] + "\n")
	}
	b.WriteString(footer + "\n")
	return b.String()
}

func parseRSAPrivateKey(keyPEM string) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode([]byte(normalizePEM(keyPEM, "private")))
	if block == nil {
		return nil, fmt.Errorf("invalid private key PEM")
	}
	if k, err := x509.ParsePKCS1PrivateKey(block.Bytes); err == nil {
		return k, nil
	}
	k, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("parse private key: %w", err)
	}
	priv, ok := k.(*rsa.PrivateKey)
	if !ok {
		return nil, fmt.Errorf("not an RSA private key")
	}
	return priv, nil
}

func parseRSAPublicKey(keyPEM string) (*rsa.PublicKey, error) {
	block, _ := pem.Decode([]byte(normalizePEM(keyPEM, "public")))
	if block == nil {
		return nil, fmt.Errorf("invalid public key PEM")
	}
	if pub, err := x509.ParsePKIXPublicKey(block.Bytes); err == nil {
		if rp, ok := pub.(*rsa.PublicKey); ok {
			return rp, nil
		}
	}
	// 尝试证书
	if cert, err := x509.ParseCertificate(block.Bytes); err == nil {
		if rp, ok := cert.PublicKey.(*rsa.PublicKey); ok {
			return rp, nil
		}
	}
	return nil, fmt.Errorf("invalid RSA public key")
}

// rsa2Sign 用 SHA256withRSA 对数据签名，返回 base64。
func rsa2Sign(keyPEM, data string) (string, error) {
	priv, err := parseRSAPrivateKey(keyPEM)
	if err != nil {
		return "", err
	}
	h := sha256.Sum256([]byte(data))
	sig, err := rsa.SignPKCS1v15(rand.Reader, priv, crypto.SHA256, h[:])
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(sig), nil
}

// rsa2Verify 校验 base64 的 SHA256withRSA 签名。
func rsa2Verify(keyPEM, data, sigB64 string) error {
	pub, err := parseRSAPublicKey(keyPEM)
	if err != nil {
		return err
	}
	sig, err := base64.StdEncoding.DecodeString(strings.TrimSpace(sigB64))
	if err != nil {
		return fmt.Errorf("decode sign: %w", err)
	}
	h := sha256.Sum256([]byte(data))
	return rsa.VerifyPKCS1v15(pub, crypto.SHA256, h[:], sig)
}

// sortedJoin 按键字典序拼接 k=v&...（跳过空值与 skip 集合）。
func sortedJoin(params map[string]string, skip ...string) string {
	skipSet := map[string]struct{}{}
	for _, s := range skip {
		skipSet[s] = struct{}{}
	}
	keys := make([]string, 0, len(params))
	for k, v := range params {
		if _, ok := skipSet[k]; ok {
			continue
		}
		if strings.TrimSpace(v) == "" {
			continue
		}
		keys = append(keys, k)
	}
	sort.Strings(keys)
	var b strings.Builder
	for i, k := range keys {
		if i > 0 {
			b.WriteByte('&')
		}
		b.WriteString(k)
		b.WriteByte('=')
		b.WriteString(params[k])
	}
	return b.String()
}
