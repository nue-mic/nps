package payment

import (
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"time"
)

// AlipayProvider 实现支付宝官方「电脑网站支付」(alipay.trade.page.pay)，RSA2 签名。
type AlipayProvider struct{}

func (AlipayProvider) Name() string { return "alipay" }

func (AlipayProvider) Create(cfg Config, in CreateInput) (*CreateResult, error) {
	appID := cfg.extra("alipay_app_id")
	priv := cfg.extra("alipay_private_key")
	if appID == "" || priv == "" {
		return nil, fmt.Errorf("alipay not configured (alipay_app_id/alipay_private_key required)")
	}
	gateway := cfg.extra("alipay_gateway")
	if gateway == "" {
		gateway = "https://openapi.alipay.com/gateway.do"
	}
	biz, _ := json.Marshal(map[string]string{
		"out_trade_no": in.OutTradeNo,
		"total_amount": centsToYuan(in.AmountCents),
		"subject":      in.Name,
		"product_code": "FAST_INSTANT_TRADE_PAY",
	})
	params := map[string]string{
		"app_id":      appID,
		"method":      "alipay.trade.page.pay",
		"format":      "JSON",
		"charset":     "utf-8",
		"sign_type":   "RSA2",
		"timestamp":   time.Now().Format("2006-01-02 15:04:05"),
		"version":     "1.0",
		"notify_url":  in.NotifyURL,
		"return_url":  in.ReturnURL,
		"biz_content": string(biz),
	}
	sign, err := rsa2Sign(priv, sortedJoin(params))
	if err != nil {
		return nil, fmt.Errorf("alipay sign: %w", err)
	}
	q := url.Values{}
	for k, v := range params {
		if strings.TrimSpace(v) == "" {
			continue
		}
		q.Set(k, v)
	}
	q.Set("sign", sign)
	return &CreateResult{Method: "redirect", PayURL: gateway + "?" + q.Encode(), Channel: "alipay"}, nil
}

func (AlipayProvider) VerifyCallback(cfg Config, cb Callback) (*CallbackResult, error) {
	params := cb.Params
	pub := cfg.extra("alipay_public_key")
	if pub == "" {
		return &CallbackResult{Success: false}, fmt.Errorf("alipay_public_key not configured")
	}
	signStr := sortedJoin(params, "sign", "sign_type")
	if err := rsa2Verify(pub, signStr, params["sign"]); err != nil {
		return &CallbackResult{Success: false}, fmt.Errorf("alipay sign verify: %w", err)
	}
	status := strings.TrimSpace(params["trade_status"])
	success := status == "TRADE_SUCCESS" || status == "TRADE_FINISHED"
	return &CallbackResult{
		OutTradeNo:  strings.TrimSpace(params["out_trade_no"]),
		TradeNo:     strings.TrimSpace(params["trade_no"]),
		AmountCents: yuanToCents(params["total_amount"]),
		Success:     success,
	}, nil
}
