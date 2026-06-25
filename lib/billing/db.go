package billing

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/glebarez/sqlite" // 纯 Go sqlite 驱动 (无 CGO)
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// DB 是 SaaS 交易型数据的持久层句柄，包裹 *gorm.DB。
type DB struct {
	*gorm.DB
	Driver string
}

// GlobalDB 仿照 file.GlobalStore：进程级单例，供 web/api saas handler 访问。
var GlobalDB *DB

// Ready 判断 SaaS 持久层是否可用。
func (d *DB) Ready() bool {
	return d != nil && d.DB != nil
}

// Open 根据驱动打开数据库连接。driver: sqlite|mysql|postgres。
// sqlite 的 dsn 是文件路径(默认 conf/saas.db)；mysql/postgres 为对应 DSN。
func Open(driver, dsn string) (*DB, error) {
	driver = strings.ToLower(strings.TrimSpace(driver))
	if driver == "" {
		driver = "sqlite"
	}
	gcfg := &gorm.Config{
		Logger:                                   logger.Default.LogMode(logger.Warn),
		DisableForeignKeyConstraintWhenMigrating: true,
	}

	var dialector gorm.Dialector
	switch driver {
	case "sqlite", "sqlite3":
		driver = "sqlite"
		if strings.TrimSpace(dsn) == "" {
			dsn = filepath.Join("conf", "saas.db")
		}
		if dir := filepath.Dir(dsn); dir != "" && dir != "." {
			if err := os.MkdirAll(dir, 0o755); err != nil {
				return nil, fmt.Errorf("create sqlite dir %q: %w", dir, err)
			}
		}
		// busy_timeout 缓解并发写锁；外键开启。
		if !strings.Contains(dsn, "?") {
			dsn = dsn + "?_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)"
		}
		dialector = sqlite.Open(dsn)
	case "mysql", "mariadb":
		driver = "mysql"
		if strings.TrimSpace(dsn) == "" {
			return nil, fmt.Errorf("mysql driver requires saas_db_dsn")
		}
		dialector = mysql.Open(dsn)
	case "postgres", "postgresql", "pgx", "pg":
		driver = "postgres"
		if strings.TrimSpace(dsn) == "" {
			return nil, fmt.Errorf("postgres driver requires saas_db_dsn")
		}
		dialector = postgres.Open(dsn)
	default:
		return nil, fmt.Errorf("unsupported saas_db_driver %q (want sqlite|mysql|postgres)", driver)
	}

	gdb, err := gorm.Open(dialector, gcfg)
	if err != nil {
		return nil, fmt.Errorf("open %s db: %w", driver, err)
	}

	sqlDB, err := gdb.DB()
	if err != nil {
		return nil, fmt.Errorf("resolve sql.DB: %w", err)
	}
	sqlDB.SetMaxOpenConns(maxOpenConns(driver))
	sqlDB.SetMaxIdleConns(8)
	sqlDB.SetConnMaxLifetime(time.Hour)

	return &DB{DB: gdb, Driver: driver}, nil
}

func maxOpenConns(driver string) int {
	if driver == "sqlite" {
		// sqlite 写串行，限制连接避免 database is locked。
		return 1
	}
	return 50
}

// Migrate 对全部模型执行 AutoMigrate。
func (d *DB) Migrate() error {
	if !d.Ready() {
		return fmt.Errorf("billing db not ready")
	}
	return d.AutoMigrate(AllModels()...)
}

// Close 关闭底层连接。
func (d *DB) Close() error {
	if !d.Ready() {
		return nil
	}
	sqlDB, err := d.DB.DB()
	if err != nil {
		return err
	}
	return sqlDB.Close()
}
