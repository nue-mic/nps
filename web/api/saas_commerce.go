package api

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/djylb/nps/lib/billing"
	billingfulfill "github.com/djylb/nps/lib/billing/fulfill"
	"github.com/djylb/nps/lib/billing/payment"
	"github.com/djylb/nps/lib/common"
	"github.com/djylb/nps/lib/file"
	"gorm.io/gorm"
)

// 服务端配额/防滥用上限（金额一律以「分」计）。
const (
	maxOrderQty      = 1000         // 单笔订单最大数量，防止 Qty 过大导致 金额整数溢出 / 脏数据
	maxRechargeCents = 100000 * 100 // 单笔充值上限 ¥100000
)

// ---------- 公共辅助 ----------

func saasDB() *billing.DB { return billing.GlobalDB }

func saasReady(c Context) bool {
	if saasDB() == nil || !saasDB().Ready() {
		respondManagementErrorMessage(c, http.StatusServiceUnavailable, "saas_unavailable", "saas store not ready", nil)
		return false
	}
	return true
}

func saasActorUserID(c Context) (int, bool) {
	a := c.Actor()
	if a == nil {
		return 0, false
	}
	if v := strings.TrimSpace(a.Attributes["user_id"]); v != "" {
		if id, err := strconv.Atoi(v); err == nil && id > 0 {
			return id, true
		}
	}
	return 0, false
}

func saasMeta(c Context) ManagementResponseMeta {
	return managementResponseMeta(c, common.TimeNow().Unix(), "")
}

// ---------- 商城（登录可见） ----------

type storefrontGroup struct {
	billing.ProductGroup
	Products []billing.Product `json:"products"`
}

func (a *App) SaasStorefront(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	db := saasDB()
	var groups []billing.ProductGroup
	db.Where("status = 1").Order("sort asc, id asc").Find(&groups)
	var products []billing.Product
	db.Where("status = 1").Order("sort asc, id asc").Find(&products)

	byGroup := map[uint][]billing.Product{}
	for _, p := range products {
		byGroup[p.GroupID] = append(byGroup[p.GroupID], p)
	}
	out := make([]storefrontGroup, 0, len(groups))
	for _, g := range groups {
		out = append(out, storefrontGroup{ProductGroup: g, Products: byGroup[g.ID]})
	}
	respondManagementData(c, http.StatusOK, out, saasMeta(c))
}

// ---------- 订单 ----------

type createOrderRequest struct {
	ProductID  uint   `json:"product_id"`
	Qty        int    `json:"qty"`
	ServerID   *uint  `json:"server_id"`
	PayChannel string `json:"pay_channel"`
}

func (a *App) SaasCreateOrder(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	userID, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "only tenant users can place orders", nil)
		return
	}
	var body createOrderRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	if body.Qty <= 0 {
		body.Qty = 1
	}
	if body.Qty > maxOrderQty {
		respondManagementErrorMessage(c, http.StatusBadRequest, "qty_too_large", "购买数量超出上限", nil)
		return
	}
	db := saasDB()
	var product billing.Product
	if err := db.First(&product, body.ProductID).Error; err != nil || product.Status != 1 {
		respondManagementErrorMessage(c, http.StatusNotFound, "product_not_found", "product not found", nil)
		return
	}
	amount := product.PriceCents * int64(body.Qty)
	// 0 元试用与付费购买分别受独立开关控制。
	if amount == 0 {
		if !a.requireFeature(c, FeatureFreeTrial) {
			return
		}
		// 免费试用：每账号每个试用品仅可领取一次，杜绝反复领取无限叠加到期/复活已停用实例。
		var prior int64
		db.Model(&billing.Order{}).
			Where("user_id = ? AND product_id = ? AND status = ?", userID, product.ID, "paid").
			Count(&prior)
		if prior > 0 {
			respondManagementErrorMessage(c, http.StatusBadRequest, "trial_claimed", "该免费试用每个账号仅可领取一次", nil)
			return
		}
	} else {
		if !a.requireFeature(c, FeaturePurchase) {
			return
		}
	}
	// 服务器范围校验：套餐若声明 server_scope，则所选服务器必须在范围内（防止跨范围领用「指定节点」套餐）。
	if body.ServerID != nil {
		ent := billing.ParseEntitlements(product.Entitlements)
		if len(ent.ServerScope) > 0 {
			inScope := false
			for _, sid := range ent.ServerScope {
				if sid == int64(*body.ServerID) {
					inScope = true
					break
				}
			}
			if !inScope {
				respondManagementErrorMessage(c, http.StatusBadRequest, "server_out_of_scope", "所选服务器不在该套餐允许范围内", nil)
				return
			}
		}
	}
	// 库存：限量商品(Stock>=0)下单时原子预占，杜绝超卖；订单超时关闭时归还（见 background.go closeExpiredOrders）。
	if product.Stock >= 0 {
		dec := db.Model(&billing.Product{}).Where("id = ? AND stock > 0", product.ID).
			UpdateColumn("stock", gorm.Expr("stock - 1"))
		if dec.Error != nil {
			respondManagementError(c, http.StatusInternalServerError, dec.Error)
			return
		}
		if dec.RowsAffected == 0 {
			respondManagementErrorMessage(c, http.StatusConflict, "out_of_stock", "该商品库存不足", nil)
			return
		}
	}
	now := common.TimeNow()
	order := billing.Order{
		OrderNo:     billing.NewOrderNo(now),
		UserID:      userID,
		Username:    strings.TrimSpace(c.Actor().Username),
		ProductID:   product.ID,
		ProductName: product.Name,
		Qty:         body.Qty,
		AmountCents: amount,
		Currency:    billing.LoadConfig().Currency,
		Status:      "pending",
		PayChannel:  strings.TrimSpace(body.PayChannel),
		ServerID:    body.ServerID,
		ExpireTime:  now.Add(30 * time.Minute),
		CreatedAt:   now,
	}
	if err := db.Create(&order).Error; err != nil {
		if product.Stock >= 0 { // 预占失败回滚库存
			db.Model(&billing.Product{}).Where("id = ?", product.ID).UpdateColumn("stock", gorm.Expr("stock + 1"))
		}
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	// 0 元订单直接结算开通，无需后续支付流程（与支付/模拟支付彻底解耦）。
	if amount == 0 {
		if err := billingfulfill.SettleOrder(saasDB(), file.GetDb(), order.OrderNo, "free", "free-"+order.OrderNo, order.AmountCents, now); err != nil {
			respondManagementError(c, http.StatusInternalServerError, err)
			return
		}
		var paid billing.Order
		saasDB().Where("order_no = ?", order.OrderNo).First(&paid)
		a.writeAudit(c, "order.free_trial", "order", order.OrderNo, nil)
		respondManagementData(c, http.StatusOK, paid, saasMeta(c))
		return
	}
	respondManagementData(c, http.StatusOK, order, saasMeta(c))
}

func (a *App) SaasListOrders(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	db := saasDB()
	var orders []billing.Order
	q := db.Order("id desc").Limit(500)
	if userID, ok := saasActorUserID(c); ok {
		q = q.Where("user_id = ?", userID)
	} else if !c.Actor().IsAdmin {
		respondManagementData(c, http.StatusOK, []billing.Order{}, saasMeta(c))
		return
	}
	q.Find(&orders)
	respondManagementData(c, http.StatusOK, orders, saasMeta(c))
}

func (a *App) loadOwnedOrder(c Context, orderNo string) (*billing.Order, bool) {
	db := saasDB()
	var order billing.Order
	if err := db.Where("order_no = ?", orderNo).First(&order).Error; err != nil {
		respondManagementErrorMessage(c, http.StatusNotFound, "order_not_found", "order not found", nil)
		return nil, false
	}
	// 显式门禁：非管理员必须能取到 user_id 且与订单属主一致。
	// 旧写法 `if ok && order.UserID != userID` 在取不到 user_id 时会跳过校验，
	// 导致 client-vkey / platform_user 等无 user_id 的已认证主体越权读他人订单，这里改为默认拒绝。
	isAdmin := c.Actor() != nil && c.Actor().IsAdmin
	userID, ok := saasActorUserID(c)
	if !isAdmin && (!ok || order.UserID != userID) {
		respondManagementErrorMessage(c, http.StatusForbidden, "forbidden", "not your order", nil)
		return nil, false
	}
	return &order, true
}

func (a *App) SaasGetOrder(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	order, ok := a.loadOwnedOrder(c, c.String("id"))
	if !ok {
		return
	}
	respondManagementData(c, http.StatusOK, order, saasMeta(c))
}

// SaasPayOrder 发起支付，返回支付方式与跳转地址。
func (a *App) SaasPayOrder(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	if !a.requireFeature(c, FeatureOnlinePay) {
		return
	}
	order, ok := a.loadOwnedOrder(c, c.String("id"))
	if !ok {
		return
	}
	if order.Status != "pending" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "order_not_payable", "order is not pending", nil)
		return
	}
	cfg, channel := a.resolvePaymentConfig(order.PayChannel)
	provider, err := payment.Get(channel)
	if err != nil {
		respondManagementError(c, http.StatusBadRequest, err)
		return
	}
	base := a.publicBaseURL(c)
	res, err := provider.Create(cfg, payment.CreateInput{
		OutTradeNo:  order.OrderNo,
		Name:        order.ProductName,
		AmountCents: order.AmountCents,
		NotifyURL:   base + "/pay/notify/" + channel,
		ReturnURL:   base + "/orders",
		ClientIP:    c.ClientIP(),
	})
	if err != nil {
		respondManagementError(c, http.StatusBadGateway, err)
		return
	}
	order.PayChannel = channel
	saasDB().Model(&billing.Order{}).Where("order_no = ?", order.OrderNo).Update("pay_channel", channel)
	respondManagementData(c, http.StatusOK, map[string]any{
		"order_no": order.OrderNo,
		"method":   res.Method,
		"pay_url":  res.PayURL,
		"qrcode":   res.QRCode,
		"channel":  res.Channel,
	}, saasMeta(c))
}

// SaasSimulatePay 模拟支付成功（仅 manual 通道，用于无网关环境/测试）：标记已付并履约。
func (a *App) SaasSimulatePay(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	if !a.requireFeature(c, FeatureSimulatePay) {
		return
	}
	order, ok := a.loadOwnedOrder(c, c.String("id"))
	if !ok {
		return
	}
	_, channel := a.resolvePaymentConfig(order.PayChannel)
	if channel != "manual" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "simulate_not_allowed", "simulate pay only for manual channel", nil)
		return
	}
	if order.Status == "paid" {
		respondManagementData(c, http.StatusOK, order, saasMeta(c))
		return
	}
	if err := a.markOrderPaidAndFulfill(order, "manual", "SIMULATED-"+order.OrderNo); err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	var updated billing.Order
	saasDB().Where("order_no = ?", order.OrderNo).First(&updated)
	respondManagementData(c, http.StatusOK, updated, saasMeta(c))
}

// markOrderPaidAndFulfill 是支付成功后的统一收口：置订单 paid、写支付流水、执行履约。
func (a *App) markOrderPaidAndFulfill(order *billing.Order, channel, tradeNo string) error {
	// 受信内部结算（模拟支付）：以订单金额作为已付金额，金额比对必然通过。
	return billingfulfill.SettleOrder(saasDB(), file.GetDb(), order.OrderNo, channel, tradeNo, order.AmountCents, common.TimeNow())
}

// settingGetter 返回一个从 Setting 表读取（去空白）配置值的闭包。
func settingGetter() func(string) string {
	db := saasDB()
	return func(key string) string {
		var s billing.Setting
		if err := db.First(&s, "key = ?", key).Error; err == nil {
			return strings.TrimSpace(s.Value)
		}
		return ""
	}
}

// paymentChannelReady 判断某官方通道是否已配置齐全（manual 永远就绪）。
func paymentChannelReady(channel string, get func(string) string) bool {
	switch strings.ToLower(strings.TrimSpace(channel)) {
	case "epay":
		return get("epay_gateway") != "" && get("epay_pid") != "" && get("epay_key") != ""
	case "alipay":
		return get("alipay_app_id") != "" && get("alipay_private_key") != ""
	case "wxpay", "wechat":
		return get("wxpay_mchid") != "" && get("wxpay_appid") != "" && get("wxpay_serial_no") != "" && get("wxpay_private_key") != ""
	case "stripe":
		return get("stripe_secret_key") != ""
	case "manual":
		return true
	default:
		return false
	}
}

// readyPaymentChannels 返回当前已配置就绪、可供下单选择的通道列表（manual 始终兜底）。
func readyPaymentChannels(get func(string) string) []string {
	out := make([]string, 0, 5)
	for _, ch := range []string{"epay", "alipay", "wxpay", "stripe"} {
		if paymentChannelReady(ch, get) {
			out = append(out, ch)
		}
	}
	return append(out, "manual")
}

// resolvePaymentConfig 解析支付通道配置：选定通道若未就绪则回退 manual；
// 同时装配官方通道（支付宝/微信/Stripe）所需的全部扩展凭证。
func (a *App) resolvePaymentConfig(preferred string) (payment.Config, string) {
	get := settingGetter()

	channel := strings.ToLower(strings.TrimSpace(preferred))
	if channel == "wechat" {
		channel = "wxpay"
	}
	if channel == "" {
		// 未指定：优先 epay，其次任一已就绪的官方通道，最后 manual。
		for _, ch := range readyPaymentChannels(get) {
			channel = ch
			break
		}
	}
	if !paymentChannelReady(channel, get) {
		channel = "manual"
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
	}, channel
}

func (a *App) publicBaseURL(c Context) string {
	scheme := "http"
	if strings.EqualFold(c.RequestHeader("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	host := strings.TrimSpace(c.Host())
	if host == "" {
		host = "127.0.0.1:8081"
	}
	return scheme + "://" + host
}

// ---------- 管理端商品 ----------

func (a *App) SaasAdminListProducts(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	db := saasDB()
	var groups []billing.ProductGroup
	db.Order("sort asc, id asc").Find(&groups)
	var products []billing.Product
	db.Order("sort asc, id asc").Find(&products)
	respondManagementData(c, http.StatusOK, map[string]any{"groups": groups, "products": products}, saasMeta(c))
}

func (a *App) SaasAdminCreateProduct(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var p billing.Product
	if !decodeCanonicalJSONObject(c, &p) {
		return
	}
	p.ID = 0
	if strings.TrimSpace(p.Type) == "" {
		p.Type = "subscription"
	}
	if strings.TrimSpace(p.ProvisionMode) == "" {
		p.ProvisionMode = "auto"
	}
	p.CreatedAt = common.TimeNow()
	if err := saasDB().Create(&p).Error; err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	respondManagementData(c, http.StatusOK, p, saasMeta(c))
}

func (a *App) SaasAdminCreateGroup(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var g billing.ProductGroup
	if !decodeCanonicalJSONObject(c, &g) {
		return
	}
	g.ID = 0
	g.CreatedAt = common.TimeNow()
	if err := saasDB().Create(&g).Error; err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	respondManagementData(c, http.StatusOK, g, saasMeta(c))
}

func (a *App) SaasAdminListOrders(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var orders []billing.Order
	saasDB().Order("id desc").Limit(1000).Find(&orders)
	respondManagementData(c, http.StatusOK, orders, saasMeta(c))
}
