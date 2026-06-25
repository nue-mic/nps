package payment

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// StripeProvider 实现 Stripe Checkout（跳转收银台）+ Webhook 验签。
type StripeProvider struct{}

func (StripeProvider) Name() string { return "stripe" }

var stripeHTTP = &http.Client{Timeout: 15 * time.Second}

func (StripeProvider) Create(cfg Config, in CreateInput) (*CreateResult, error) {
	secret := cfg.extra("stripe_secret_key")
	if secret == "" {
		return nil, fmt.Errorf("stripe not configured (stripe_secret_key required)")
	}
	currency := cfg.extra("stripe_currency")
	if currency == "" {
		currency = "usd"
	}
	form := url.Values{}
	form.Set("mode", "payment")
	form.Set("success_url", in.ReturnURL)
	form.Set("cancel_url", in.ReturnURL)
	form.Set("client_reference_id", in.OutTradeNo)
	form.Set("metadata[out_trade_no]", in.OutTradeNo)
	form.Set("line_items[0][quantity]", "1")
	form.Set("line_items[0][price_data][currency]", currency)
	form.Set("line_items[0][price_data][unit_amount]", strconv.FormatInt(in.AmountCents, 10))
	form.Set("line_items[0][price_data][product_data][name]", in.Name)

	req, _ := http.NewRequest(http.MethodPost, "https://api.stripe.com/v1/checkout/sessions", strings.NewReader(form.Encode()))
	req.Header.Set("Authorization", "Bearer "+secret)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := stripeHTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("stripe request: %w", err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("stripe error %d: %s", resp.StatusCode, string(body))
	}
	var out struct {
		URL string `json:"url"`
	}
	if err := json.Unmarshal(body, &out); err != nil || out.URL == "" {
		return nil, fmt.Errorf("stripe response parse error")
	}
	return &CreateResult{Method: "redirect", PayURL: out.URL, Channel: "stripe"}, nil
}

// VerifyCallback 验证 Stripe webhook 签名（Stripe-Signature: t=..,v1=..）并解析事件。
func (StripeProvider) VerifyCallback(cfg Config, cb Callback) (*CallbackResult, error) {
	secret := cfg.extra("stripe_webhook_secret")
	if secret == "" {
		return &CallbackResult{Success: false}, fmt.Errorf("stripe_webhook_secret not configured")
	}
	sigHeader := cb.header("Stripe-Signature")
	ts, v1 := parseStripeSig(sigHeader)
	if ts == "" || v1 == "" {
		return &CallbackResult{Success: false}, fmt.Errorf("invalid stripe signature header")
	}
	signedPayload := ts + "." + string(cb.RawBody)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(signedPayload))
	expected := hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(expected), []byte(v1)) {
		return &CallbackResult{Success: false}, fmt.Errorf("stripe signature mismatch")
	}

	var ev struct {
		Type string `json:"type"`
		Data struct {
			Object struct {
				ClientReferenceID string `json:"client_reference_id"`
				PaymentStatus     string `json:"payment_status"`
				AmountTotal       int64  `json:"amount_total"`
				PaymentIntent     string `json:"payment_intent"`
			} `json:"object"`
		} `json:"data"`
	}
	if err := json.Unmarshal(cb.RawBody, &ev); err != nil {
		return &CallbackResult{Success: false}, fmt.Errorf("stripe event parse: %w", err)
	}
	obj := ev.Data.Object
	success := ev.Type == "checkout.session.completed" && obj.PaymentStatus == "paid"
	return &CallbackResult{
		OutTradeNo:  strings.TrimSpace(obj.ClientReferenceID),
		TradeNo:     strings.TrimSpace(obj.PaymentIntent),
		AmountCents: obj.AmountTotal,
		Success:     success,
	}, nil
}

func parseStripeSig(header string) (ts, v1 string) {
	for _, part := range strings.Split(header, ",") {
		kv := strings.SplitN(strings.TrimSpace(part), "=", 2)
		if len(kv) != 2 {
			continue
		}
		switch kv[0] {
		case "t":
			ts = kv[1]
		case "v1":
			v1 = kv[1]
		}
	}
	return
}
