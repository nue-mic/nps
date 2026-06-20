package api

import (
	"net/http"

	"github.com/djylb/nps/lib/billing"
	"github.com/djylb/nps/lib/common"
)

// SaasStatus 描述 SaaS 持久层运行状态。
type SaasStatus struct {
	Enabled  bool   `json:"enabled"`
	Driver   string `json:"driver"`
	Currency string `json:"currency"`
}

// SaasOverviewPayload 是 /api/saas/me/overview 的响应载荷。
type SaasOverviewPayload struct {
	Actor *Actor     `json:"actor"`
	Saas  SaasStatus `json:"saas"`
}

// SaasMeOverview 返回当前登录者的概览与 SaaS 平台状态。
// 这是 SaaS 路由组的第一个端点，证明新路由组接通并可被新 SPA 消费。
func (a *App) SaasMeOverview(c Context) {
	setManagementNoStoreHeaders(c)
	status := SaasStatus{Currency: billing.LoadConfig().Currency}
	if billing.GlobalDB != nil && billing.GlobalDB.Ready() {
		status.Enabled = true
		status.Driver = billing.GlobalDB.Driver
	}
	payload := SaasOverviewPayload{Actor: c.Actor(), Saas: status}
	respondManagementData(c, http.StatusOK, payload, managementResponseMeta(c, common.TimeNow().Unix(), ""))
}
