package api

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/djylb/nps/lib/billing"
	billingfulfill "github.com/djylb/nps/lib/billing/fulfill"
	"github.com/djylb/nps/lib/common"
	"github.com/djylb/nps/lib/file"
)

// SaasListPackages 返回当前租户的「我的套餐」（池中未绑定 + 已绑定）。
// 仅按属主返回；非租户用户(无 user_id)且非管理员一律返回空集，杜绝跨租户读。
func (a *App) SaasListPackages(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	db := saasDB()
	q := db.Order("id desc").Limit(500)
	if uid, ok := saasActorUserID(c); ok {
		q = q.Where("user_id = ?", uid)
	} else if !(c.Actor() != nil && c.Actor().IsAdmin) {
		respondManagementData(c, http.StatusOK, []billing.UserPackage{}, saasMeta(c))
		return
	}
	var pkgs []billing.UserPackage
	q.Find(&pkgs)
	respondManagementData(c, http.StatusOK, pkgs, saasMeta(c))
}

type bindPackageRequest struct {
	ClientID int `json:"client_id"`
}

// SaasBindPackage 将池中未绑定套餐绑定到调用者自有实例并一次性履约其权益。
func (a *App) SaasBindPackage(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "请登录后绑定套餐", nil)
		return
	}
	packageID, err := strconv.Atoi(strings.TrimSpace(c.String("id")))
	if err != nil || packageID <= 0 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "invalid_id", "无效套餐", nil)
		return
	}
	var body bindPackageRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	if body.ClientID <= 0 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "client_required", "请选择要绑定的实例", nil)
		return
	}
	pkg, err := billingfulfill.BindUserPackage(saasDB(), file.GetDb(), uid, packageID, body.ClientID, common.TimeNow())
	if err != nil {
		switch {
		case errors.Is(err, billingfulfill.ErrPackageNotFound):
			respondManagementErrorMessage(c, http.StatusNotFound, "package_not_found", "套餐不存在", nil)
		case errors.Is(err, billingfulfill.ErrPackageForbidden):
			respondManagementErrorMessage(c, http.StatusForbidden, "forbidden", "无权操作该套餐或实例", nil)
		case errors.Is(err, billingfulfill.ErrPackageNotBindable):
			respondManagementErrorMessage(c, http.StatusBadRequest, "package_not_bindable", "该套餐不可绑定（已绑定或已失效）", nil)
		default:
			respondManagementError(c, http.StatusInternalServerError, err)
		}
		return
	}
	a.writeAudit(c, "package.bind", "user_package", strconv.Itoa(packageID), map[string]any{"client_id": body.ClientID})
	respondManagementData(c, http.StatusOK, pkg, saasMeta(c))
}
