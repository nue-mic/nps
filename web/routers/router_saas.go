package routers

import (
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
// 该路由不在 /api 之下，也不走鉴权中间件——安全完全依赖支付通道验签 + 金额比对 + 幂等。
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
		_ = c.Request.ParseForm()
		params := map[string]string{}
		for k, vs := range c.Request.Form {
			if len(vs) > 0 {
				params[k] = vs[0]
			}
		}
		cfg := resolveSaasPaymentConfig(channel)
		res, err := provider.VerifyCallback(cfg, params)
		if err != nil || res == nil || !res.Success {
			c.String(http.StatusOK, "fail")
			return
		}
		if err := billingfulfill.SettleOrder(billing.GlobalDB, file.GetDb(), res.OutTradeNo, channel, res.TradeNo, time.Now()); err != nil {
			c.String(http.StatusOK, "fail")
			return
		}
		// 易支付等网关约定：成功须返回纯文本 "success"。
		c.String(http.StatusOK, "success")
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
	return payment.Config{
		Channel: channel,
		Gateway: get("epay_gateway"),
		PID:     get("epay_pid"),
		Key:     get("epay_key"),
		PayType: get("epay_type"),
	}
}
