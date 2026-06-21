package payment

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/hex"
	"encoding/pem"
	"strings"
	"testing"
)

func genKeyPEM(t *testing.T) (privPEM, pubPEM string) {
	t.Helper()
	priv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	der, _ := x509.MarshalPKCS8PrivateKey(priv)
	privPEM = string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der}))
	pubDer, _ := x509.MarshalPKIXPublicKey(&priv.PublicKey)
	pubPEM = string(pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: pubDer}))
	return
}

func TestAlipayCreateAndVerify(t *testing.T) {
	priv, pub := genKeyPEM(t)
	cfg := Config{Channel: "alipay", Extra: map[string]string{
		"alipay_app_id":      "2021000000000000",
		"alipay_private_key": priv,
		"alipay_public_key":  pub,
	}}
	res, err := AlipayProvider{}.Create(cfg, CreateInput{OutTradeNo: "NPS001", Name: "套餐", AmountCents: 7800, NotifyURL: "https://x/pay/notify/alipay", ReturnURL: "https://x/orders"})
	if err != nil || res.Method != "redirect" || !strings.Contains(res.PayURL, "alipay.trade.page.pay") {
		t.Fatalf("alipay create: %+v err=%v", res, err)
	}

	cb := map[string]string{
		"out_trade_no": "NPS001", "trade_no": "2026ALIPAY", "total_amount": "78.00", "trade_status": "TRADE_SUCCESS",
	}
	signStr := sortedJoin(cb, "sign", "sign_type")
	sig, err := rsa2Sign(priv, signStr)
	if err != nil {
		t.Fatal(err)
	}
	cb["sign"] = sig
	r, err := AlipayProvider{}.VerifyCallback(cfg, Callback{Params: cb})
	if err != nil || !r.Success || r.OutTradeNo != "NPS001" || r.AmountCents != 7800 {
		t.Fatalf("alipay verify: %+v err=%v", r, err)
	}
	cb["sign"] = "tampered"
	if r2, err := (AlipayProvider{}).VerifyCallback(cfg, Callback{Params: cb}); err == nil || r2.Success {
		t.Fatal("alipay tampered sign should fail")
	}
}

func TestStripeWebhookVerify(t *testing.T) {
	secret := "whsec_test_secret"
	cfg := Config{Channel: "stripe", Extra: map[string]string{"stripe_webhook_secret": secret}}
	body := `{"type":"checkout.session.completed","data":{"object":{"client_reference_id":"NPS001","payment_status":"paid","amount_total":7800,"payment_intent":"pi_123"}}}`
	ts := "1700000000"
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(ts + "." + body))
	v1 := hex.EncodeToString(mac.Sum(nil))
	cb := Callback{RawBody: []byte(body), Headers: map[string]string{"Stripe-Signature": "t=" + ts + ",v1=" + v1}}
	r, err := StripeProvider{}.VerifyCallback(cfg, cb)
	if err != nil || !r.Success || r.OutTradeNo != "NPS001" || r.AmountCents != 7800 || r.TradeNo != "pi_123" {
		t.Fatalf("stripe verify: %+v err=%v", r, err)
	}
	cb.Headers["Stripe-Signature"] = "t=" + ts + ",v1=deadbeef"
	if r2, err := (StripeProvider{}).VerifyCallback(cfg, cb); err == nil || r2.Success {
		t.Fatal("stripe tampered sig should fail")
	}
}

func TestStripeCreateRequiresConfig(t *testing.T) {
	if _, err := (StripeProvider{}).Create(Config{}, CreateInput{}); err == nil {
		t.Fatal("expected stripe config error")
	}
}

func TestWxpayCallbackDecrypt(t *testing.T) {
	apiv3 := "12345678901234567890123456789012" // 32 bytes
	cfg := Config{Channel: "wxpay", Extra: map[string]string{"wxpay_apiv3_key": apiv3}}
	plain := `{"out_trade_no":"NPS001","trade_state":"SUCCESS","transaction_id":"wx_123","amount":{"total":7800}}`
	nonce := "123456789012" // 12 bytes
	ad := "transaction"
	ct, err := aesGCMEncrypt([]byte(apiv3), nonce, ad, []byte(plain))
	if err != nil {
		t.Fatal(err)
	}
	body := `{"resource":{"ciphertext":"` + ct + `","nonce":"` + nonce + `","associated_data":"` + ad + `"}}`
	r, err := WxpayProvider{}.VerifyCallback(cfg, Callback{RawBody: []byte(body)})
	if err != nil || !r.Success || r.OutTradeNo != "NPS001" || r.AmountCents != 7800 || r.TradeNo != "wx_123" {
		t.Fatalf("wxpay verify: %+v err=%v", r, err)
	}
}

func TestRSA2SignVerifyRoundTrip(t *testing.T) {
	priv, pub := genKeyPEM(t)
	sig, err := rsa2Sign(priv, "hello-world")
	if err != nil {
		t.Fatal(err)
	}
	if err := rsa2Verify(pub, "hello-world", sig); err != nil {
		t.Fatalf("verify: %v", err)
	}
	if err := rsa2Verify(pub, "tampered", sig); err == nil {
		t.Fatal("expected verify failure on tampered data")
	}
}

func TestGetNewProviders(t *testing.T) {
	for _, name := range []string{"alipay", "wxpay", "stripe"} {
		p, err := Get(name)
		if err != nil || p == nil {
			t.Fatalf("get %s: %v", name, err)
		}
	}
}
