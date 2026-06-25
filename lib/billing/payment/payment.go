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
	Channel string // epay|manual|alipay|wxpay|stripe
	Gateway string // epay 网关根地址，如 https://pay.example.com/
	PID     string // 商户 ID
	Key     string // 商户密钥
	PayType string // alipay|wxpay（epay 可选）
	// Extra 携带官方通道（支付宝/微信/Stripe）所需的扩展凭证（来自 Setting 表）。
	Extra map[string]string
}

// extra 安全读取扩展配置。
func (c Config) extra(key string) string {
	if c.Extra == nil {
		return ""
	}
	return strings.TrimSpace(c.Extra[key])
}

// Callback 封装一次支付异步回调的全部输入，兼容表单型（epay/支付宝）与
// 原始 body + 签名头型（Stripe/微信 v3）。
type Callback struct {
	Params  map[string]string
	RawBody []byte
	Headers map[string]string
}

func (cb Callback) header(key string) string {
	if cb.Headers == nil {
		return ""
	}
	if v, ok := cb.Headers[key]; ok {
		return v
	}
	// 头部大小写不敏感兜底
	for k, v := range cb.Headers {
		if strings.EqualFold(k, key) {
			return v
		}
	}
	return ""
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
	VerifyCallback(cfg Config, cb Callback) (*CallbackResult, error)
}

// Get 按通道名返回 Provider。
func Get(channel string) (Provider, error) {
	switch strings.ToLower(strings.TrimSpace(channel)) {
	case "", "epay":
		return EpayProvider{}, nil
	case "manual":
		return ManualProvider{}, nil
	case "alipay":
		return AlipayProvider{}, nil
	case "wxpay", "wechat":
		return WxpayProvider{}, nil
	case "stripe":
		return StripeProvider{}, nil
	default:
		return nil, fmt.Errorf("unsupported payment channel %q", channel)
	}
}

// SupportedChannels 返回全部支持的通道名。
func SupportedChannels() []string {
	return []string{"epay", "alipay", "wxpay", "stripe", "manual"}
}

// ExtraSettingKeys 返回官方通道（支付宝/微信/Stripe）所需的全部配置键，
// 供「系统设置」页与配置加载使用。
func ExtraSettingKeys() []string {
	return []string{
		"alipay_app_id", "alipay_private_key", "alipay_public_key", "alipay_gateway",
		"wxpay_mchid", "wxpay_appid", "wxpay_serial_no", "wxpay_private_key", "wxpay_apiv3_key", "wxpay_platform_public_key",
		"stripe_secret_key", "stripe_webhook_secret", "stripe_currency",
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

func (EpayProvider) VerifyCallback(cfg Config, cb Callback) (*CallbackResult, error) {
	params := cb.Params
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
// fail-closed：未配置共享密钥(epay_key 为空)时一律拒绝异步回调，
// 杜绝「未鉴权回调凭空结算」——人工/测试支付应走受信且需登录的模拟支付端点，
// 而非这条公开、无鉴权中间件的 /pay/notify 回调。
func (ManualProvider) VerifyCallback(cfg Config, cb Callback) (*CallbackResult, error) {
	params := cb.Params
	key := strings.TrimSpace(cfg.Key)
	if key == "" {
		return &CallbackResult{Success: false}, fmt.Errorf("manual channel has no callback secret configured")
	}
	if strings.TrimSpace(params["token"]) != key {
		return &CallbackResult{Success: false}, fmt.Errorf("manual token mismatch")
	}
	return &CallbackResult{
		OutTradeNo:  strings.TrimSpace(params["out_trade_no"]),
		TradeNo:     strings.TrimSpace(params["trade_no"]),
		AmountCents: yuanToCents(params["money"]),
		Success:     true,
	}, nil
}
