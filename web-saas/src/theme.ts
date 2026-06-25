import { theme as antdTheme, type ThemeConfig } from 'antd'

// 暗色 Teal「冷静工程控制台」主题，对齐仓库 DESIGN.md 令牌（--active-color:#14b8a6）。
export const consoleTheme: ThemeConfig = {
  algorithm: antdTheme.darkAlgorithm,
  token: {
    colorPrimary: '#14b8a6',
    colorInfo: '#0ea5b7',
    colorSuccess: '#15a87b',
    colorWarning: '#e08a1e',
    colorError: '#e05566',
    borderRadius: 10,
    fontSize: 14,
    colorBgBase: '#0e1116',
    colorBgContainer: '#161b22',
    colorBgElevated: '#1a212b',
    colorBorder: '#2a323c',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", Roboto, Helvetica, Arial, sans-serif',
  },
}
