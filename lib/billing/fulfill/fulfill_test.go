package fulfill

import (
	"path/filepath"
	"testing"
	"time"

	"github.com/djylb/nps/lib/billing"
	"github.com/djylb/nps/lib/file"
)

// fakeStore 是 NpsStore 的内存假实现，便于单测履约逻辑。
type fakeStore struct {
	users   map[int]*file.User
	clients map[int]*file.Client
}

func newFakeStore() *fakeStore {
	return &fakeStore{users: map[int]*file.User{}, clients: map[int]*file.Client{}}
}
func (f *fakeStore) GetUser(id int) (*file.User, error) {
	if u, ok := f.users[id]; ok {
		return u, nil
	}
	return nil, file.ErrUserNotFound
}
func (f *fakeStore) UpdateUser(u *file.User) error { f.users[u.Id] = u; return nil }
func (f *fakeStore) GetClientsByUserId(userId int) []*file.Client {
	out := []*file.Client{}
	for _, c := range f.clients {
		if c.OwnerUserID == userId {
			out = append(out, c)
		}
	}
	return out
}
func (f *fakeStore) UpdateClient(c *file.Client) error { f.clients[c.Id] = c; return nil }

func newTestDB(t *testing.T) *billing.DB {
	t.Helper()
	db, err := billing.Open("sqlite", filepath.Join(t.TempDir(), "fulfill.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	if err := db.Migrate(); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	return db
}

func subscriptionProduct() *billing.Product {
	ent := billing.Entitlements{MaxClients: 1, MaxTunnels: 10, RateLimitBps: 1048576, FlowQuotaBytes: 107374182400, MaxConnections: 100}
	return &billing.Product{Type: "subscription", DurationDays: 30, Entitlements: ent.JSON()}
}

func TestApplySubscriptionSetsLimitsAndExpiry(t *testing.T) {
	db := newTestDB(t)
	defer db.Close()
	store := newFakeStore()
	store.users[1] = &file.User{Id: 1, Username: "u1"}
	store.clients[1] = &file.Client{Id: 1, OwnerUserID: 1}

	now := time.Unix(1_700_000_000, 0)
	rec, err := Apply(db, store, Request{UserID: 1, Product: subscriptionProduct(), Source: "order", SourceRef: "NPS001", Now: now})
	if err != nil {
		t.Fatalf("apply: %v", err)
	}
	if rec == nil || rec.ID == 0 {
		t.Fatalf("expected renewal record persisted, got %+v", rec)
	}

	c := store.clients[1]
	wantExpire := now.Unix() + 30*86400
	if c.ExpireAt != wantExpire {
		t.Fatalf("client ExpireAt = %d, want %d", c.ExpireAt, wantExpire)
	}
	if c.MaxTunnelNum != 10 || c.RateLimit != 1048576 || c.FlowLimit != 107374182400 || c.MaxConn != 100 {
		t.Fatalf("client limits not applied: %+v", c)
	}
	if !c.Status {
		t.Fatal("client should be enabled")
	}
	u := store.users[1]
	if u.MaxClients != 1 || u.MaxTunnels != 10 {
		t.Fatalf("user limits not applied: %+v", u)
	}
}

func TestApplyIdempotentBySource(t *testing.T) {
	db := newTestDB(t)
	defer db.Close()
	store := newFakeStore()
	store.users[1] = &file.User{Id: 1, Username: "u1"}
	store.clients[1] = &file.Client{Id: 1, OwnerUserID: 1}
	now := time.Unix(1_700_000_000, 0)

	r1, err := Apply(db, store, Request{UserID: 1, Product: subscriptionProduct(), Source: "order", SourceRef: "NPS-DUP", Now: now})
	if err != nil {
		t.Fatalf("apply1: %v", err)
	}
	expireAfterFirst := store.clients[1].ExpireAt

	// 同一来源再次履约：不应再次延长到期，且返回同一条记录。
	r2, err := Apply(db, store, Request{UserID: 1, Product: subscriptionProduct(), Source: "order", SourceRef: "NPS-DUP", Now: now.Add(time.Hour)})
	if err != nil {
		t.Fatalf("apply2: %v", err)
	}
	if r1.ID != r2.ID {
		t.Fatalf("idempotency broken: r1=%d r2=%d", r1.ID, r2.ID)
	}
	if store.clients[1].ExpireAt != expireAfterFirst {
		t.Fatalf("expiry double-applied: %d != %d", store.clients[1].ExpireAt, expireAfterFirst)
	}
	var count int64
	db.Model(&billing.RenewalRecord{}).Where("idem_key = ?", "order:NPS-DUP").Count(&count)
	if count != 1 {
		t.Fatalf("expected 1 renewal record, got %d", count)
	}
}

func TestApplyRenewalExtendsFromExistingExpiry(t *testing.T) {
	db := newTestDB(t)
	defer db.Close()
	store := newFakeStore()
	store.users[1] = &file.User{Id: 1, Username: "u1"}
	now := time.Unix(1_700_000_000, 0)
	existingExpire := now.Unix() + 10*86400
	store.clients[1] = &file.Client{Id: 1, OwnerUserID: 1, ExpireAt: existingExpire}

	if _, err := Apply(db, store, Request{UserID: 1, Product: subscriptionProduct(), Source: "order", SourceRef: "NPS-RENEW", Now: now}); err != nil {
		t.Fatalf("apply: %v", err)
	}
	want := existingExpire + 30*86400 // 未到期 → 从原到期叠加
	if store.clients[1].ExpireAt != want {
		t.Fatalf("renew ExpireAt = %d, want %d", store.clients[1].ExpireAt, want)
	}
}

func TestApplyAddonStacksFlow(t *testing.T) {
	db := newTestDB(t)
	defer db.Close()
	store := newFakeStore()
	store.users[1] = &file.User{Id: 1, Username: "u1"}
	store.clients[1] = &file.Client{Id: 1, OwnerUserID: 1, FlowLimit: 100}
	now := time.Unix(1_700_000_000, 0)

	ent := billing.Entitlements{FlowQuotaBytes: 5000}
	addon := &billing.Product{Type: "addon", DurationDays: 0, Entitlements: ent.JSON()}
	if _, err := Apply(db, store, Request{UserID: 1, Product: addon, Source: "order", SourceRef: "NPS-ADDON", Now: now}); err != nil {
		t.Fatalf("apply: %v", err)
	}
	if store.clients[1].FlowLimit != 5100 {
		t.Fatalf("addon flow not stacked: %d, want 5100", store.clients[1].FlowLimit)
	}
}

func TestApplyNoClientFails(t *testing.T) {
	db := newTestDB(t)
	defer db.Close()
	store := newFakeStore()
	store.users[1] = &file.User{Id: 1, Username: "u1"}
	now := time.Unix(1_700_000_000, 0)
	if _, err := Apply(db, store, Request{UserID: 1, Product: subscriptionProduct(), Source: "order", SourceRef: "NPS-X", Now: now}); err != ErrNoClient {
		t.Fatalf("expected ErrNoClient, got %v", err)
	}
}
