// Package spa 嵌入并服务新版 Ant Design Pro 单页前端。
// 构建产物来自独立工程 web-saas（vite build → web/spa/dist），由本包 go:embed 进二进制，
// 在 nps 管理引擎的根路径 `/` 提供，并对前端路由做 index.html 回退。
package spa

import (
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"

	"github.com/gin-gonic/gin"
)

//go:embed all:dist
var embedded embed.FS

// DistFS 返回根植于 dist/ 的嵌入文件系统。
func DistFS() (fs.FS, error) {
	return fs.Sub(embedded, "dist")
}

// Available 报告 SPA 是否成功嵌入（存在 index.html）。
func Available() bool {
	sub, err := DistFS()
	if err != nil {
		return false
	}
	f, err := sub.Open("index.html")
	if err != nil {
		return false
	}
	_ = f.Close()
	return true
}

// reservedPrefixes 是不应由 SPA 接管的后端路径前缀。
var reservedPrefixes = []string{"/api", "/captcha", "/static", "/pay", "/ws", "/legacy"}

func isReservedPath(rel string) bool {
	for _, p := range reservedPrefixes {
		if rel == p || strings.HasPrefix(rel, p+"/") {
			return true
		}
	}
	return false
}

// Fallback 返回一个 gin NoRoute 处理器：
//   - 命中嵌入的真实文件（如 /assets/*.js、/favicon）→ 直接返回该文件；
//   - 带扩展名但文件不存在 → 走 fallback（通常 404）；
//   - 其余（前端导航路由，如 /、/login、/dashboard）→ 返回 index.html；
//   - 保留后端前缀（/api 等）、base 之外的路径 → 走 fallback，绝不被 SPA 吞掉。
//
// 当 closeOnNotFound 为 true（严格反扫描模式）时，SPA 回退整体让位，未命中一律走 fallback。
// 若 SPA 未嵌入，则原样返回 fallback。
func Fallback(basePath string, closeOnNotFound bool, fallback gin.HandlerFunc) gin.HandlerFunc {
	if closeOnNotFound {
		return fallback
	}
	distFS, err := DistFS()
	if err != nil || !Available() {
		return fallback
	}
	index, idxErr := fs.ReadFile(distFS, "index.html")
	if idxErr != nil {
		return fallback
	}
	fileServer := http.FileServer(http.FS(distFS))
	prefix := strings.TrimRight(basePath, "/")

	return func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead {
			fallback(c)
			return
		}
		reqPath := c.Request.URL.Path
		// 仅服务 base 路径之内的请求，保持子路径部署的隔离性。
		if prefix != "" && reqPath != prefix && !strings.HasPrefix(reqPath, prefix+"/") {
			fallback(c)
			return
		}
		rel := reqPath
		if prefix != "" {
			rel = strings.TrimPrefix(reqPath, prefix)
		}
		if rel == "" {
			rel = "/"
		}
		// 规范化（折叠 // 等），避免绕过保留前缀判断。
		rel = path.Clean(rel)
		if isReservedPath(rel) {
			fallback(c)
			return
		}

		clean := strings.TrimPrefix(rel, "/")
		if clean != "" && clean != "." {
			if f, openErr := distFS.Open(clean); openErr == nil {
				info, statErr := f.Stat()
				_ = f.Close()
				if statErr == nil && !info.IsDir() {
					c.Request.URL.Path = "/" + clean
					fileServer.ServeHTTP(c.Writer, c.Request)
					return
				}
			}
			// 带扩展名却不存在的资源：不要回退到 index.html，按 404 处理。
			if path.Ext(clean) != "" {
				fallback(c)
				return
			}
		}

		c.Data(http.StatusOK, "text/html; charset=utf-8", index)
	}
}
