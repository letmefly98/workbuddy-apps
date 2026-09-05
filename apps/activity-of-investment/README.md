# 投资资金动态

多人共享一本账：记录基金投入、收益，团队实时共享（数据直连 Supabase）。

## 技术栈

- 纯静态页面（HTML + CSS + 原生 JS），无构建步骤
- 图表：ECharts（**本地文件引用** `js/echarts.min.js`，作为普通文件提交，不走 CDN）
- 数据：Supabase（`invest` schema），前端直连，RLS 已开启
- `server.js`：仅供本地预览的静态托管

## 本地预览

```bash
node server.js          # 打开 http://localhost:3000
# 或任意静态服务器：npx serve .
```

## 数据库初始化

首次使用 / 新环境：在 Supabase Dashboard → SQL Editor 里执行 `supabase-setup.sql`（整体运行一次）。

## 部署

- **目标：workbuddy.link（现有链接，保持不变）**
  `https://aa9c2286ccd74ea29a1f982bf3c3e228.app.workbuddy.link`
- 部署由 **WorkBuddy 内触发**（workbuddy.link 的部署能力只有 WorkBuddy 能调用，无独立命令/CI）。
- 流程：`git push` → 在 WorkBuddy 里让助手部署 → 助手把 `apps/activity-of-investment/` 同步到旧绑定目录 `E:\code\test\activity-of-investment\` → 上线。
- ❌ 不要用 GitHub Actions / GitHub Pages。

## 约定提醒

- echarts 走本地文件引用，随代码一起提交。
- 数据在 Supabase，不要在本仓库放数据库文件（.db / .sqlite）。
