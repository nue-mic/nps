package api

import (
	"net/http"

	"github.com/djylb/nps/lib/billing"
	"github.com/djylb/nps/lib/common"
	"github.com/djylb/nps/lib/file"
)

// SaasUsageTrend 返回当前用户的流量用量趋势（并刷新当天快照）。供仪表盘 ECharts 趋势图使用。
func (a *App) SaasUsageTrend(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, ok := saasActorUserID(c)
	if !ok {
		respondManagementData(c, http.StatusOK, map[string]any{"trend": []any{}, "current": map[string]any{}}, saasMeta(c))
		return
	}

	var totalFlow int64
	inst, online := 0, 0
	for _, cl := range file.GetDb().GetClientsByUserId(uid) {
		if cl == nil {
			continue
		}
		inst++
		if cl.IsConnect {
			online++
		}
		totalFlow += cl.ExportFlow + cl.InletFlow
	}

	now := common.TimeNow()
	day := now.Format("2006-01-02")
	_ = billing.UpsertUsageSnapshot(saasDB(), uid, day, totalFlow, inst, online, now)
	trend, _ := billing.GetUsageTrend(saasDB(), uid, 30)

	respondManagementData(c, http.StatusOK, map[string]any{
		"trend": trend,
		"current": map[string]any{
			"total_flow_bytes": totalFlow,
			"instance_count":   inst,
			"online_count":     online,
		},
	}, saasMeta(c))
}
