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

## 当前功能

- 总览：统计卡、每日收益与累计趋势图表（当前持仓成本 + 累计收益）、成员卡片
- 投入记录：系统赠送基金（投入可填 0）、福利抵扣、确认金额、批量录入记忆
- 卖出记录：只记手续费（手填）、确认金额（实际到账）与确认日期；确认日期留空即 T+1 待确认，填入即已确认并计入持仓减少；不计算已实现收益
- 收益记录：区分「每日收益 / 分红」（分红带标识）、按单日筛选（一个日期选择器 + 清除按钮）
- 基金统计：按基金汇总累计收益、其中累计分红、当前持仓成本与收益率（累计收益 ÷ 累计确认金额），受成员筛选联动；分红归属对应基金，只计入收益、不计入本金
- 基金选项按成员过滤并排序：只列该成员有记录的基金，余额宝固定第一、其余按当前持仓降序；仍可手输新基金，已清仓基金仅提示不禁用
- 成员与数据：成员管理、按成员工整统计

## 部署

- **目标：Netlify** → https://activity-of-investment.netlify.app
- 纯静态托管，发布包只需 `index.html` + `css/` + `js/`（不含 `server.js`、`package.json`、`supabase-setup.sql`）。
- 由助手用 Netlify 凭据通过 CLI / API 部署，或在 Netlify 后台拖拽发布包；仓库未接 CI。
- 当前仓库不包含 `netlify.toml` / `_headers` 等部署配置文件；发布包就是 `index.html` + `css/` + `js/`。如后续需要缓存策略或安全响应头，再单独在发布包中补充。
- ❌ 旧目标 `aa9c2286ccd74ea29a1f982bf3c3e228.app.workbuddy.link` 已弃用，不再维护。
- ❌ 不要添加 GitHub Actions / GitHub Pages 自动部署。

## 代码源

本应用代码以仓库 `apps/activity-of-investment/` 为准，**项目网盘中的旧副本已废弃**，不要再读取或同步。

## 约定提醒

- echarts 走本地文件引用，随代码一起提交。
- 数据在 Supabase，不要在本仓库放数据库文件（.db / .sqlite）。
- 若接口报 `406 / PGRST106 Invalid schema: invest`，去 Supabase Dashboard → Project Settings → Data API，把 `invest` 勾进 Exposed Schemas。
