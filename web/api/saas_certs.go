package api

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/djylb/nps/lib/common"
)

type genCertRequest struct {
	Host       string `json:"host"`
	CommonName string `json:"common_name"`
	Org        string `json:"org"`
	Days       int    `json:"days"`
}

type genCertResult struct {
	Cert string `json:"cert"`
	Key  string `json:"key"`
}

// SaasGenerateSelfSignedCert 为域名生成自签 SSL 证书（RSA2048）。
// 申请信息（CN/组织/有效期）可由用户填写，留空则按域名/默认自动生成——满足「灵活填写或随机生成」。
func (a *App) SaasGenerateSelfSignedCert(c Context) {
	setManagementNoStoreHeaders(c)
	if !a.requireFeature(c, FeatureSelfCert) {
		return
	}
	// 最小权限：仅登录的租户用户或管理员可生成证书，挡掉无 user_id 的 client-vkey 主体刷接口/投毒审计日志。
	_, isUser := saasActorUserID(c)
	if !isUser && !(c.Actor() != nil && c.Actor().IsAdmin) {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "请登录后操作", nil)
		return
	}
	var body genCertRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	host := strings.TrimSpace(body.Host)
	if host == "" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "host_required", "域名必填", nil)
		return
	}
	cn := strings.TrimSpace(body.CommonName)
	if cn == "" {
		cn = host
	}
	org := strings.TrimSpace(body.Org)
	if org == "" {
		org = "NPS-SaaS"
	}
	days := body.Days
	if days <= 0 {
		days = 825
	}

	certPEM, keyPEM, err := generateSelfSigned(host, cn, org, days)
	if err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	a.writeAudit(c, "cert.self_signed", "host", host, map[string]any{"cn": cn, "days": days})
	respondManagementData(c, http.StatusOK, genCertResult{Cert: certPEM, Key: keyPEM}, saasMeta(c))
}

func generateSelfSigned(host, cn, org string, days int) (string, string, error) {
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return "", "", err
	}
	serial, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
	if err != nil {
		return "", "", err
	}
	now := common.TimeNow()
	tmpl := x509.Certificate{
		SerialNumber:          serial,
		Subject:               pkix.Name{CommonName: cn, Organization: []string{org}},
		NotBefore:             now.Add(-time.Hour),
		NotAfter:              now.AddDate(0, 0, days),
		KeyUsage:              x509.KeyUsageDigitalSignature | x509.KeyUsageKeyEncipherment,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		DNSNames:              []string{host},
	}
	der, err := x509.CreateCertificate(rand.Reader, &tmpl, &tmpl, &priv.PublicKey, priv)
	if err != nil {
		return "", "", err
	}
	certPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	keyPEM := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(priv)})
	return string(certPEM), string(keyPEM), nil
}
