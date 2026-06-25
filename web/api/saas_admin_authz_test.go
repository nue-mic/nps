package api

import (
	"strings"
	"testing"

	webservice "github.com/djylb/nps/web/service"
)

// TestSaasAdminActionsRequireAdminPermission 是纵深防御回归闸：
// saas_admin 资源下的每一个动作都必须在目录中声明 Permission=management:admin 且 Protected=true。
// saas_admin 各 handler 体内不做 IsAdmin 自校验，授权完全依赖此目录声明经中间件强制；
// 一旦新增 handler 漏配权限即静默裸奔（普通租户可越权）。本测试令其在 CI 阶段即失败。
func TestSaasAdminActionsRequireAdminPermission(t *testing.T) {
	specs := ProtectedActionCatalog(nil)
	seen := 0
	for _, spec := range specs {
		if !strings.EqualFold(strings.TrimSpace(spec.Resource), "saas_admin") {
			continue
		}
		seen++
		if !spec.Protected {
			t.Errorf("saas_admin/%s 未标记 Protected=true", spec.Action)
		}
		if spec.Permission != webservice.PermissionManagementAdmin {
			t.Errorf("saas_admin/%s 权限应为 %q，实际 %q（漏配=普通租户可越权调用管理接口）",
				spec.Action, webservice.PermissionManagementAdmin, spec.Permission)
		}
	}
	if seen == 0 {
		t.Fatal("目录中未发现任何 saas_admin 动作，测试断言失效——请检查 ProtectedActionCatalog")
	}
}

// TestSaasUserOrderTicketActionsAreOwnerScoped 守护用户态(非 admin)的订单/工单详情类动作：
// 这些动作走 handler 内 loadOwnedOrder/loadTicket 的属主门禁（默认拒绝非属主），
// 因此目录中不得给它们误配 management:admin（否则普通租户被拦，或语义错乱）。
// 此处仅断言它们存在且为 Protected 的非管理动作，作为路由结构回归。
func TestSaasUserScopedActionsRegistered(t *testing.T) {
	want := map[string]bool{
		"saas/order_get":    false,
		"saas/ticket_get":   false,
		"saas/ticket_reply": false,
		"saas/ticket_close": false,
	}
	for _, spec := range ProtectedActionCatalog(nil) {
		key := strings.ToLower(spec.Resource + "/" + spec.Action)
		if _, ok := want[key]; ok {
			want[key] = true
			if !spec.Protected {
				t.Errorf("%s 应为 Protected", key)
			}
			if spec.Permission == webservice.PermissionManagementAdmin {
				t.Errorf("%s 不应携带 management:admin（应由 handler 内属主门禁控制）", key)
			}
		}
	}
	for key, found := range want {
		if !found {
			t.Errorf("用户态动作 %s 未在目录中注册", key)
		}
	}
}
