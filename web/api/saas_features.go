package api

import (
	"net/http"
	"strings"

	"github.com/djylb/nps/lib/billing"
	"github.com/djylb/nps/lib/servercfg"
)

// ---------- 自助功能开关（Feature Toggles）----------
//
// 各用户自助功能均可由管理员在后台「系统设置」开关控制。开关值存于 billing.Setting
// 表（key=feature_*，value 为 1/0、true/false）。未配置时取 saasFeatureDefaults 默认值：
// 支付/购买类默认关闭（贴合无商户、后台手动分配账户/套餐的场景），增值/自助类默认开启。
// 关闭后：后端对应写操作端点返回 403 feature_disabled，前端据 public/settings 隐藏入口/按钮/菜单。

const (
	FeaturePurchase       = "feature_purchase"        // 自助下单购买套餐
	FeatureWalletRecharge = "feature_wallet_recharge" // 钱包余额充值
	FeatureOnlinePay      = "feature_online_pay"      // 在线支付（第三方网关）
	FeatureBalancePay     = "feature_balance_pay"     // 余额支付订单
	FeatureSimulatePay    = "feature_simulate_pay"    // 模拟支付（测试/无网关环境）
	FeatureCheckin        = "feature_checkin"         // 每日签到
	FeatureRedeem         = "feature_redeem"          // 激活码兑换
	FeatureTicket         = "feature_ticket"          // 工单 / 在线客服
	FeatureSelfCert       = "feature_self_cert"       // 自助生成自签证书
	FeatureSelfPassword   = "feature_self_password"   // 自助修改密码
	FeatureFreeTrial      = "feature_free_trial"      // 0 元免费试用套餐自助开通（关闭则无 0 元试用逻辑）
	FeatureSelfRegister   = "feature_self_register"   // 自助注册（默认随 conf allow_user_register）
)

// saasFeatureDefaults 各开关未配置时的默认值。feature_self_register 不在此表，
// 其默认值随 nps.conf 的 allow_user_register（总闸），见 selfRegisterEnabled。
var saasFeatureDefaults = map[string]bool{
	FeaturePurchase:       false,
	FeatureWalletRecharge: false,
	FeatureOnlinePay:      false,
	FeatureBalancePay:     false,
	FeatureSimulatePay:    false,
	FeatureCheckin:        true,
	FeatureRedeem:         true,
	FeatureTicket:         true,
	FeatureSelfCert:       true,
	FeatureSelfPassword:   true,
	FeatureFreeTrial:      true,
}

// saasFeatureKeys 返回全部开关键（含 self_register），用于设置白名单与 public settings 下发。
func saasFeatureKeys() []string {
	return []string{
		FeaturePurchase, FeatureWalletRecharge, FeatureOnlinePay, FeatureBalancePay, FeatureSimulatePay,
		FeatureCheckin, FeatureRedeem, FeatureTicket, FeatureSelfCert, FeatureSelfPassword,
		FeatureFreeTrial, FeatureSelfRegister,
	}
}

// parseBoolSetting 解析开关字符串，空值返回 fallback。
func parseBoolSetting(v string, fallback bool) bool {
	switch strings.TrimSpace(strings.ToLower(v)) {
	case "":
		return fallback
	case "0", "false", "off", "no", "disabled":
		return false
	default:
		return true
	}
}

// readSetting 读取单个 Setting 值（saas 未就绪返回 ok=false）。
func readSetting(key string) (string, bool) {
	db := saasDB()
	if db == nil || !db.Ready() {
		return "", false
	}
	var s billing.Setting
	if err := db.First(&s, "key = ?", key).Error; err != nil {
		return "", false
	}
	return s.Value, true
}

// saasFeatureEnabled 判断某自助功能是否开启（feature_self_register 请用 selfRegisterEnabled）。
func saasFeatureEnabled(key string) bool {
	fallback := saasFeatureDefaults[key]
	v, ok := readSetting(key)
	if !ok {
		return fallback
	}
	return parseBoolSetting(v, fallback)
}

// selfRegisterEnabled 自助注册有效状态：以 conf allow_user_register 为总闸，
// 后台 Setting feature_self_register 可在总闸开启时进一步关闭（总闸关则恒关）。
func selfRegisterEnabled(cfg *servercfg.Snapshot) bool {
	if cfg == nil || !cfg.Feature.AllowUserRegister {
		return false
	}
	v, ok := readSetting(FeatureSelfRegister)
	if !ok {
		return true
	}
	return parseBoolSetting(v, true)
}

// saasFeatureStates 返回全部开关当前有效值，供 public settings 下发给前端 gating。
func saasFeatureStates(cfg *servercfg.Snapshot) map[string]bool {
	out := make(map[string]bool, len(saasFeatureKeys()))
	for _, k := range saasFeatureKeys() {
		if k == FeatureSelfRegister {
			out[k] = selfRegisterEnabled(cfg)
			continue
		}
		out[k] = saasFeatureEnabled(k)
	}
	return out
}

// requireFeature 校验功能开启；关闭则写 403 feature_disabled 并返回 false。
func (a *App) requireFeature(c Context, key string) bool {
	if saasFeatureEnabled(key) {
		return true
	}
	respondManagementErrorMessage(c, http.StatusForbidden, "feature_disabled", "该功能已关闭", map[string]any{"feature": key})
	return false
}
