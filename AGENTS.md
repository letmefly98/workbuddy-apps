# AGENTS.md — AI 助手协作约定

> 本文件是本仓库的**跨会话记忆**：任何 AI 助手接手任务前请先读这里，再读 [README.md](README.md)。

## 代码源

- **唯一权威代码源 = 本 GitHub 仓库** `letmefly98/workbuddy-apps`（`main` 分支）。
- 改功能前先拉取最新代码，以仓库版本为基线。
- **项目网盘（tdrive）已废弃**：其中的 `activity-of-investment/` 是过期副本，不要读取、不要同步、不要以其为准，也不要再向网盘上传或覆盖任何代码。
- 沙箱里的 `/workspace/activity-of-investment/` 等目录只是工作副本，最终都要回流到本仓库。

## 项目组织

- 多应用 monorepo，每个应用一个目录：`apps/<应用名>/`。
- **未来所有新项目也一样放进 `apps/`**，并写应用级 `README.md`（技术栈、本地预览、数据源、部署目标）。
- 当前应用：`apps/activity-of-investment/`（投资资金动态）。

## 部署

- **上线目标：Netlify**，不是 workbuddy.link。
- 投资资金动态线上地址：https://activity-of-investment.netlify.app
- 纯静态托管，发布包只含 `index.html` + `css/` + `js/`；不含 `server.js`、`package.json`、`*.sql`。
- 由助手用 Netlify 凭据通过 CLI / API 部署，或在 Netlify 后台拖拽发布包；仓库未接 CI，不要加 GitHub Actions / Pages。
- 旧链接 `aa9c2286ccd74ea29a1f982bf3c3e228.app.workbuddy.link` 已弃用，不要再维护或发给别人。

## 数据与依赖

- 数据走 Supabase（前端直连，`invest` schema），数据库/密钥不进仓库；建表脚本 `supabase-setup.sql` 随代码提交。
- 若接口报 `HTTP 406 / PGRST106 Invalid schema: invest`，是 Supabase 的 **Exposed Schemas** 少了 `invest`，去 Dashboard → Project Settings → Data API 勾上即可，不是代码或托管平台的问题。
- echarts 以本地文件 `js/echarts.min.js` 提交，不走 CDN。

## 工作流

1. 拉取本仓库最新代码 → 在本地工作副本开发。
2. 更新本仓库（代码 + 文档表述）。
3. 需要上线时，用 Netlify 凭据部署，并线上验证。
4. 部署产物（zip、截图等）不提交进仓库。
