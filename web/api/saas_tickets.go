package api

import (
	"net/http"
	"strconv"
	"strings"

	"github.com/djylb/nps/lib/billing"
	"github.com/djylb/nps/lib/common"
)

type createTicketRequest struct {
	Subject  string `json:"subject"`
	Category string `json:"category"`
	Content  string `json:"content"`
}

// SaasCreateTicket 用户创建工单（含首条消息）。
func (a *App) SaasCreateTicket(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	uid, ok := saasActorUserID(c)
	if !ok {
		respondManagementErrorMessage(c, http.StatusForbidden, "user_required", "请登录后提交工单", nil)
		return
	}
	if !a.requireFeature(c, FeatureTicket) {
		return
	}
	var body createTicketRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	subject := strings.TrimSpace(body.Subject)
	content := strings.TrimSpace(body.Content)
	if subject == "" || content == "" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "invalid_ticket", "标题与内容必填", nil)
		return
	}
	now := common.TimeNow()
	username := strings.TrimSpace(c.Actor().Username)
	t := billing.Ticket{
		UserID: uid, Username: username, Subject: subject,
		Category: strings.TrimSpace(body.Category), Status: "open",
		LastReplyAt: now, CreatedAt: now, UpdatedAt: now,
	}
	if err := saasDB().Create(&t).Error; err != nil {
		respondManagementError(c, http.StatusInternalServerError, err)
		return
	}
	saasDB().Create(&billing.TicketMessage{TicketID: t.ID, FromAdmin: false, Author: username, Content: content, CreatedAt: now})
	a.writeAudit(c, "ticket.create", "ticket", strconv.FormatUint(uint64(t.ID), 10), nil)
	respondManagementData(c, http.StatusOK, t, saasMeta(c))
}

// SaasListTickets 用户的工单列表（管理员看全部）。
func (a *App) SaasListTickets(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	q := saasDB().Order("updated_at desc").Limit(500)
	if uid, ok := saasActorUserID(c); ok {
		q = q.Where("user_id = ?", uid)
	} else if !c.Actor().IsAdmin {
		respondManagementData(c, http.StatusOK, []billing.Ticket{}, saasMeta(c))
		return
	}
	var tickets []billing.Ticket
	q.Find(&tickets)
	respondManagementData(c, http.StatusOK, tickets, saasMeta(c))
}

func (a *App) loadTicket(c Context, requireOwner bool) (*billing.Ticket, bool) {
	id, err := strconv.Atoi(strings.TrimSpace(c.String("id")))
	if err != nil || id <= 0 {
		respondManagementErrorMessage(c, http.StatusBadRequest, "invalid_id", "无效工单", nil)
		return nil, false
	}
	var t billing.Ticket
	if err := saasDB().First(&t, id).Error; err != nil {
		respondManagementErrorMessage(c, http.StatusNotFound, "ticket_not_found", "工单不存在", nil)
		return nil, false
	}
	if requireOwner {
		// 显式门禁：非管理员必须能取到 user_id 且与工单属主一致。
		// 旧写法 `if ok && t.UserID != uid` 在取不到 user_id 时(client-vkey / platform_user
		// 等无 user_id 的已认证主体)会整体跳过校验，导致跨租户越权读/写，这里改为默认拒绝。
		isAdmin := c.Actor() != nil && c.Actor().IsAdmin
		uid, ok := saasActorUserID(c)
		if !isAdmin && (!ok || t.UserID != uid) {
			respondManagementErrorMessage(c, http.StatusForbidden, "forbidden", "无权访问该工单", nil)
			return nil, false
		}
	}
	return &t, true
}

// SaasGetTicket 工单详情（含消息）。
func (a *App) SaasGetTicket(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	t, ok := a.loadTicket(c, true)
	if !ok {
		return
	}
	var msgs []billing.TicketMessage
	saasDB().Where("ticket_id = ?", t.ID).Order("id asc").Find(&msgs)
	respondManagementData(c, http.StatusOK, map[string]any{"ticket": t, "messages": msgs}, saasMeta(c))
}

type replyRequest struct {
	Content string `json:"content"`
}

func (a *App) replyTicket(c Context, fromAdmin bool, requireOwner bool) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	if !fromAdmin && !a.requireFeature(c, FeatureTicket) {
		return
	}
	t, ok := a.loadTicket(c, requireOwner)
	if !ok {
		return
	}
	var body replyRequest
	if !decodeCanonicalJSONObject(c, &body) {
		return
	}
	content := strings.TrimSpace(body.Content)
	if content == "" {
		respondManagementErrorMessage(c, http.StatusBadRequest, "empty_content", "回复内容不能为空", nil)
		return
	}
	now := common.TimeNow()
	author := strings.TrimSpace(c.Actor().Username)
	saasDB().Create(&billing.TicketMessage{TicketID: t.ID, FromAdmin: fromAdmin, Author: author, Content: content, CreatedAt: now})
	status := "open"
	if fromAdmin {
		status = "replied"
	}
	saasDB().Model(&billing.Ticket{}).Where("id = ?", t.ID).Updates(map[string]any{"status": status, "last_reply_at": now, "updated_at": now})
	respondManagementData(c, http.StatusOK, map[string]any{"replied": true}, saasMeta(c))
}

func (a *App) SaasReplyTicket(c Context)      { a.replyTicket(c, false, true) }
func (a *App) SaasAdminReplyTicket(c Context) { a.replyTicket(c, true, false) }

func (a *App) closeTicket(c Context, requireOwner bool) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	t, ok := a.loadTicket(c, requireOwner)
	if !ok {
		return
	}
	saasDB().Model(&billing.Ticket{}).Where("id = ?", t.ID).Updates(map[string]any{"status": "closed", "updated_at": common.TimeNow()})
	respondManagementData(c, http.StatusOK, map[string]any{"closed": true}, saasMeta(c))
}

func (a *App) SaasCloseTicket(c Context)      { a.closeTicket(c, true) }
func (a *App) SaasAdminCloseTicket(c Context) { a.closeTicket(c, false) }

// SaasAdminListTickets 管理端全部工单。
func (a *App) SaasAdminListTickets(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	var tickets []billing.Ticket
	saasDB().Order("updated_at desc").Limit(1000).Find(&tickets)
	respondManagementData(c, http.StatusOK, tickets, saasMeta(c))
}

// SaasAdminGetTicket 管理端工单详情。
func (a *App) SaasAdminGetTicket(c Context) {
	setManagementNoStoreHeaders(c)
	if !saasReady(c) {
		return
	}
	t, ok := a.loadTicket(c, false)
	if !ok {
		return
	}
	var msgs []billing.TicketMessage
	saasDB().Where("ticket_id = ?", t.ID).Order("id asc").Find(&msgs)
	respondManagementData(c, http.StatusOK, map[string]any{"ticket": t, "messages": msgs}, saasMeta(c))
}
