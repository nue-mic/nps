// Package payment 抽象支付通道。默认实现易支付(epay, 彩虹/码支付通用协议)，
// 另含 manual(测试/对公转账人工确认) 通道。通过 Config 注入商户参数。
package payment

import (
	"crypto/md5"
	"encoding/hex"
	"fmt"
	"net/url"
	"sort"
	"strconv"
	"strings"
)

// Config 是某支付通道的运行参数（来自「支付配置」/Setting 表）。
type Config struct {
	Channel string // epay|manual
	Gateway string // epay 网关根地址，如 https://pay.example.com/
	PID     string // 商户 ID
	Key     string // 商户密钥
	PayType string // alipay|wxpay（epay 可选）
}

// CreateInput 是发起支付所需信息。
type CreateInput struct {
	OutTradeNo  string
	Name        string
	AmountCents int64
	NotifyURL   string
	ReturnURL   string
	ClientIP    string
	PayType     string
}

// CreateResult 是发起支付的结果。
type CreateResult struct {
	Method  string // redirect|qrcode|manual
	PayURL  string // 跳转支付/收银台地址
	QRCode  string // 二维码内容(可选)
	Channel string
}

// CallbackResult 是验签后的回调结论。
type CallbackResult struct {
	OutTradeNo  string
	TradeNo     string
	AmountCents int64
	Success     bool
}

// Provider 是支付通道接口。
type Provider interface {
	Name() string
	Create(cfg Config, in CreateInput) (*CreateResult, error)
	VerifyCallback(cfg Config, params map[string]string) (*CallbackResult, error)
}

// Get 按通道名返回 Provider。
func Get(channel string) (Provider, error) {
	switch strings.ToLower(strings.TrimSpace(channel)) {
	case "", "epay":
		return EpayProvider{}, nil
	case "manual":
		return ManualProvider{}, nil
	default:
		return nil, fmt.Errorf("unsupported payment channel %q", channel)
	}
}

func centsToYuan(cents int64) string {
	return strconv.FormatFloat(float64(cents)/100.0, 'f', 2, 64)
}

func yuanToCents(s string) int64 {
	f, _ := strconv.ParseFloat(strings.TrimSpace(s), 64)
	return int64(f*100 + 0.5)
}

// Sign 计算易支付 MD5 签名：按键名字典序拼接 k=v&...，末尾追加商户密钥，取 MD5 小写十六进制。
// 跳过 sign、sign_type 以及空值。
func Sign(params map[string]string, key string) string {
	keys := make([]string, 0, len(params))
	for k, v := range params {
		if k == "sign" || k == "sign_type" || strings.TrimSpace(v) == "" {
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
	b.WriteString(key)
	sum := md5.Sum([]byte(b.String()))
	return hex.EncodeToString(sum[:])
}

// ---------------- 易支付 ----------------

type EpayProvider struct{}

func (EpayProvider) Name() string { return "epay" }

func (EpayProvider) Create(cfg Config, in CreateInput) (*CreateResult, error) {
	if strings.TrimSpace(cfg.Gateway) == "" || strings.TrimSpace(cfg.PID) == "" || strings.TrimSpace(cfg.Key) == "" {
		return nil, fmt.Errorf("epay not configured (gateway/pid/key required)")
	}
	payType := strings.TrimSpace(in.PayType)
	if payType == "" {
		payType = strings.TrimSpace(cfg.PayType)
	}
	if payType == "" {
		payType = "alipay"
	}
	params := map[string]string{
		"pid":          strings.TrimSpace(cfg.PID),
		"type":         payType,
		"out_trade_no": in.OutTradeNo,
		"notify_url":   in.NotifyURL,
		"return_url":   in.ReturnURL,
		"name":         in.Name,
		"money":        centsToYuan(in.AmountCents),
		"clientip":     in.ClientIP,
	}
	params["sign"] = Sign(params, cfg.Key)
	params["sign_type"] = "MD5"

	q := url.Values{}
	for k, v := range params {
		if strings.TrimSpace(v) == "" {
			continue
		}
		q.Set(k, v)
	}
	gateway := strings.TrimRight(cfg.Gateway, "/")
	return &CreateResult{
		Method:  "redirect",
		PayURL:  gateway + "/submit.php?" + q.Encode(),
		Channel: "epay",
	}, nil
}

func (EpayProvider) VerifyCallback(cfg Config, params map[string]string) (*CallbackResult, error) {
	got := strings.ToLower(strings.TrimSpace(params["sign"]))
	want := Sign(params, cfg.Key)
	if got == "" || got != want {
		return &CallbackResult{Success: false}, fmt.Errorf("epay sign mismatch")
	}
	status := strings.TrimSpace(params["trade_status"])
	success := status == "TRADE_SUCCESS" || status == "" // 部分网关成功通知不带 trade_status
	return &CallbackResult{
		OutTradeNo:  strings.TrimSpace(params["out_trade_no"]),
		TradeNo:     strings.TrimSpace(params["trade_no"]),
		AmountCents: yuanToCents(params["money"]),
		Success:     success,
	}, nil
}

// ---------------- 人工/测试通道 ----------------

type ManualProvider struct{}

func (ManualProvider) Name() string { return "manual" }

// Create 返回 manual 方法：前端据此展示「我已付款/等待人工确认」，由受信端点确认。
func (ManualProvider) Create(cfg Config, in CreateInput) (*CreateResult, error) {
	return &CreateResult{
		Method:  "manual",
		PayURL:  in.ReturnURL,
		Channel: "manual",
	}, nil
}

// VerifyCallback 对 manual 通道按共享密钥校验。
func (ManualProvider) VerifyCallback(cfg Config, params map[string]string) (*CallbackResult, error) {
	if strings.TrimSpace(cfg.Key) != "" && strings.TrimSpace(params["token"]) != strings.TrimSpace(cfg.Key) {
		return &CallbackResult{Success: false}, fmt.Errorf("manual token mismatch")
	}
	return &CallbackResult{
		OutTradeNo:  strings.TrimSpace(params["out_trade_no"]),
		TradeNo:     strings.TrimSpace(params["trade_no"]),
		AmountCents: yuanToCents(params["money"]),
		Success:     true,
	}, nil
}
