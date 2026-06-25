package payment

import "testing"

func TestEpaySignDeterministic(t *testing.T) {
	params := map[string]string{
		"pid":          "1000",
		"type":         "alipay",
		"out_trade_no": "NPS001",
		"name":         "8Mbps 1年套餐",
		"money":        "78.00",
		"sign":         "should-be-ignored",
		"sign_type":    "MD5",
		"empty":        "",
	}
	key := "secret-key"
	s1 := Sign(params, key)
	s2 := Sign(params, key)
	if s1 == "" || s1 != s2 {
		t.Fatalf("sign not deterministic: %q vs %q", s1, s2)
	}
	// 改动任一参与签名字段，签名应变化。
	params["money"] = "79.00"
	if Sign(params, key) == s1 {
		t.Fatal("sign should change when a signed field changes")
	}
}

func TestEpayCreateRequiresConfig(t *testing.T) {
	_, err := EpayProvider{}.Create(Config{}, CreateInput{OutTradeNo: "X", AmountCents: 100})
	if err == nil {
		t.Fatal("expected error when epay not configured")
	}
}

func TestEpayCreateAndVerifyRoundTrip(t *testing.T) {
	cfg := Config{Channel: "epay", Gateway: "https://pay.example.com/", PID: "1000", Key: "secret-key"}
	res, err := EpayProvider{}.Create(cfg, CreateInput{
		OutTradeNo: "NPS001", Name: "套餐", AmountCents: 7800,
		NotifyURL: "https://x/pay/notify/epay", ReturnURL: "https://x/orders",
	})
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if res.Method != "redirect" || res.PayURL == "" {
		t.Fatalf("unexpected create result: %+v", res)
	}

	// 构造一个「网关回调」并自签，验证 VerifyCallback 接受。
	cb := map[string]string{
		"pid":          "1000",
		"trade_no":     "20260621ABC",
		"out_trade_no": "NPS001",
		"type":         "alipay",
		"name":         "套餐",
		"money":        "78.00",
		"trade_status": "TRADE_SUCCESS",
	}
	cb["sign"] = Sign(cb, cfg.Key)
	r, err := EpayProvider{}.VerifyCallback(cfg, Callback{Params: cb})
	if err != nil {
		t.Fatalf("verify: %v", err)
	}
	if !r.Success || r.OutTradeNo != "NPS001" || r.TradeNo != "20260621ABC" || r.AmountCents != 7800 {
		t.Fatalf("unexpected callback result: %+v", r)
	}

	// 篡改签名应被拒绝。
	cb["sign"] = "tampered"
	if r2, err := (EpayProvider{}).VerifyCallback(cfg, Callback{Params: cb}); err == nil || r2.Success {
		t.Fatal("expected sign mismatch rejection")
	}
}

func TestManualProvider(t *testing.T) {
	cfg := Config{Channel: "manual", Key: "shared"}
	res, err := ManualProvider{}.Create(cfg, CreateInput{OutTradeNo: "NPS002", ReturnURL: "/orders"})
	if err != nil || res.Method != "manual" {
		t.Fatalf("manual create: %+v err=%v", res, err)
	}
	if _, err := (ManualProvider{}).VerifyCallback(cfg, Callback{Params: map[string]string{"out_trade_no": "NPS002"}}); err == nil {
		t.Fatal("expected token mismatch")
	}
	r, err := (ManualProvider{}).VerifyCallback(cfg, Callback{Params: map[string]string{"out_trade_no": "NPS002", "token": "shared", "money": "3.00"}})
	if err != nil || !r.Success || r.AmountCents != 300 {
		t.Fatalf("manual verify: %+v err=%v", r, err)
	}
	// fail-closed：未配置共享密钥时，即便带任意 token 也必须拒绝，杜绝未鉴权回调凭空结算。
	if r3, err := (ManualProvider{}).VerifyCallback(Config{Channel: "manual"}, Callback{Params: map[string]string{"out_trade_no": "NPS002", "token": "anything", "money": "3.00"}}); err == nil || r3.Success {
		t.Fatalf("expected manual verify fail-closed without key, got %+v err=%v", r3, err)
	}
}

func TestGetProvider(t *testing.T) {
	if p, _ := Get("epay"); p == nil || p.Name() != "epay" {
		t.Fatal("epay provider")
	}
	if p, _ := Get("manual"); p == nil || p.Name() != "manual" {
		t.Fatal("manual provider")
	}
	if _, err := Get("paypal"); err == nil {
		t.Fatal("expected unsupported error")
	}
}
