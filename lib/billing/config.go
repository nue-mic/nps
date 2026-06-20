package billing

import (
	"strings"

	"github.com/djylb/nps/lib/servercfg"
)

// Config 是 SaaS 平台的运行配置（来自 nps.conf 的 saas_* 键）。
type Config struct {
	Enable   bool
	Driver   string // sqlite|mysql|postgres
	DSN      string
	Currency string
}

// LoadConfig 从 servercfg 当前快照读取 SaaS 配置，并补默认值。
func LoadConfig() Config {
	return configFromSnapshot(servercfg.Current())
}

func configFromSnapshot(cfg *servercfg.Snapshot) Config {
	out := Config{
		Enable:   true,
		Driver:   "sqlite",
		DSN:      "",
		Currency: "CNY",
	}
	if cfg == nil {
		return out
	}
	s := cfg.Saas
	out.Enable = s.Enable
	if d := strings.TrimSpace(s.Driver); d != "" {
		out.Driver = d
	}
	if dsn := strings.TrimSpace(s.DSN); dsn != "" {
		out.DSN = dsn
	}
	if c := strings.TrimSpace(s.Currency); c != "" {
		out.Currency = c
	}
	return out
}

// Init 按配置初始化 GlobalDB（若未启用则置空）。返回是否启用。
func Init(cfg Config) (bool, error) {
	if !cfg.Enable {
		GlobalDB = nil
		return false, nil
	}
	db, err := Open(cfg.Driver, cfg.DSN)
	if err != nil {
		return true, err
	}
	if err := db.Migrate(); err != nil {
		_ = db.Close()
		return true, err
	}
	if err := SeedDefaults(db); err != nil {
		// 种子失败不致命：记录由上层处理，仍可用空商城。
		GlobalDB = db
		return true, err
	}
	GlobalDB = db
	return true, nil
}
