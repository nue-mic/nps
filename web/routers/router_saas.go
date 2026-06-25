package routers

import (
	"bytes"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/djylb/nps/lib/billing"
	billingfulfill "github.com/djylb/nps/lib/billing/fulfill"
	"github.com/djylb/nps/lib/billing/payment"
	"github.com/djylb/nps/lib/file"
	"github.com/gin-gonic/gin"
)

// payNotifyHandler 处理第三方支付异步回调（如易支付）。验签通过且支付成功后结算订单并履约。
// 该路由不在 /api 之下，也不走鉴权中间件——安全依赖：支付通道验签(manual 通道未配密钥时 fail-closed)
// + SettleOrder 内的到账金额比对(拒绝少付) + paid 状态幂等。三者缺一不可。
func payNotifyHandler() gin.HandlerFunc {
	return func(c *gin.Context) {
		channel := strings.ToLower(strings.TrimSpace(c.Param("channel")))
		if billing.GlobalDB == nil || !billing.GlobalDB.Ready() {
			c.String(http.StatusServiceUnavailable, "fail")
			return
		}
		provider, err := payment.Get(channel)
		if err != nil {
			c.String(http.StatusOK, "fail")
			return
		}
		var rawBody []byte
		if c.Request.Body != nil {
			rawBody, _ = io.ReadAll(c.Request.Body)
			c.Request.Body = io.NopCloser(bytes.NewReader(rawBody))
		}
		_ = c.Request.ParseForm()
		params := map[string]string{}
		for k, vs := range c.Request.Form {
			if len(vs) > 0 {
				params[k] = vs[0]
			}
		}
		headers := map[string]string{}
		for k := range c.Request.Header {
			headers[k] = c.Request.Header.Get(k)
		}
		cfg := resolveSaasPaymentConfig(channel)
		res, err := provider.VerifyCallback(cfg, payment.Callback{Params: params, RawBody: rawBody, Headers: headers})
		if err != nil || res == nil || !res.Success {
			payNotifyFail(c, channel)
			return
		}
		if err := billingfulfill.SettleOrder(billing.GlobalDB, file.GetDb(), res.OutTradeNo, channel, res.TradeNo, res.AmountCents, time.Now()); err != nil {
			payNotifyFail(c, channel)
			return
		}
		payNotifyOK(c, channel)
	}
}

// payReturnHandler 是支付同步返回页：跳回前端订单页。
func payReturnHandler(basePath string) gin.HandlerFunc {
	target := strings.TrimRight(basePath, "/") + "/orders"
	if target == "/orders" || target == "orders" {
		target = "/orders"
	}
	return func(c *gin.Context) {
		c.Redirect(http.StatusFound, target)
	}
}

func resolveSaasPaymentConfig(channel string) payment.Config {
	get := func(key string) string {
		var s billing.Setting
		if err := billing.GlobalDB.First(&s, "key = ?", key).Error; err == nil {
			return strings.TrimSpace(s.Value)
		}
		return ""
	}
	extra := map[string]string{}
	for _, k := range payment.ExtraSettingKeys() {
		extra[k] = get(k)
	}
	return payment.Config{
		Channel: channel,
		Gateway: get("epay_gateway"),
		PID:     get("epay_pid"),
		Key:     get("epay_key"),
		PayType: get("epay_type"),
		Extra:   extra,
	}
}

// payNotifyOK / payNotifyFail 按通道约定返回不同的成功/失败响应。
func payNotifyOK(c *gin.Context, channel string) {
	switch channel {
	case "wxpay", "wechat":
		c.JSON(http.StatusOK, gin.H{"code": "SUCCESS", "message": "成功"})
	case "stripe":
		c.Status(http.StatusOK)
	default:
		c.String(http.StatusOK, "success")
	}
}

func payNotifyFail(c *gin.Context, channel string) {
	switch channel {
	case "wxpay", "wechat":
		c.JSON(http.StatusBadRequest, gin.H{"code": "FAIL", "message": "失败"})
	case "stripe":
		c.Status(http.StatusBadRequest)
	default:
		c.String(http.StatusOK, "fail")
	}
}
