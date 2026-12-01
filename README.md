# workbuddy-apps

一个 **多应用 monorepo**：每个应用独立放在 `apps/<应用名>/` 目录下，各自独立开发、独立部署，互不影响。

> **本仓库是所有应用代码的唯一权威来源。** 项目网盘里的旧副本已废弃，不再同步、不再作为开发基线。

- 当前应用：[`apps/activity-of-investment/`](apps/activity-of-investment/) — 投资资金动态（多人共享一本账）
- 线上地址：https://activity-of-investment.netlify.app

## 目录结构

```
workbuddy-apps/
├── apps/                        # 每个应用一个子目录
│   └── activity-of-investment/  # 投资资金动态
├── .husky/                      # 本地 git hook（提交前校验）
├── index.html                   # 根落地页（应用目录）
├── package.json                 # 仓库级配置（husky 等）
├── AGENTS.md                    # 给 AI 助手的协作约定（跨会话记忆）
└── README.md
```

## 给 AI 助手的约定（跨会话记忆）

> 每次接手本仓库的任务前，请先读这一节；更完整的说明见 [AGENTS.md](AGENTS.md)。

1. **代码基线只认本仓库**。改功能前先拉取/克隆 `main` 最新代码，以仓库版本为基线；**不要**去项目网盘（tdrive）读取或同步代码，也不要把网盘文件当作最新版。
2. **网盘已废弃**。`activity-of-investment` 在项目网盘中的旧副本不再维护，禁止再向它上传、覆盖或以其为准。
3. **部署目标是 Netlify**，不是 workbuddy.link。旧链接 `aa9c2286ccd74ea29a1f982bf3c3e228.app.workbuddy.link` 已弃用。
4. **未来所有新项目**一律放进 `apps/<项目名>/`，同样以本仓库为唯一代码源；新项目也要写应用级 `README.md`。
5. 改完代码后先更新本仓库，再由助手部署到 Netlify；部署产物（zip 等）不提交进仓库。

## 核心约定（务必遵守）

> 这些约定是为了避免多人协作时用错开发方式，请新同学先读这里。

### 1. 第三方库以文件形式提交

- 本项目 **echarts 采用本地文件引用**（`js/echarts.min.js`），并作为普通文件提交进仓库，不走 CDN。
- 其它第三方库是否走 CDN / npm / 文件，按各应用自行决定，但**同一应用内保持一致**，并在应用 README 里写明。

### 2. 数据不进代码仓库

- 数据库 / 环境变量 / 密钥不提交（`.env`、`.pem`、`id_rsa` 等已由 `.gitignore` + husky 双重拦截）。
- 数据走云端（如 Supabase），建表脚本（`.sql`）随代码提交。

### 3. 部署 = Netlify（静态托管）

- **上线地址：https://activity-of-investment.netlify.app**（站点 `activity-of-investment`）。
- 应用是纯静态站点，发布包只需 `index.html` + `css/` + `js/`，**不要**包含 `server.js`、`package.json`、`supabase-setup.sql`。
- 部署由助手通过 Netlify CLI / API 触发（需要 Netlify 访问凭据），或在 Netlify 后台拖拽发布包。
- 仓库尚未接入 CI，**不要**自行添加 GitHub Actions / GitHub Pages 部署流程。
- ❌ 旧部署目标 workbuddy.link 及其「同步到绑定目录」流程已全部废弃。

### 4. husky 的分工

| 机制 | 运行位置 | 作用 |
|------|----------|------|
| **husky**（git hook） | 本地，提交前 | 提交前把关（拦截密钥/证书等），**不做部署** |
| **Netlify 部署** | Netlify / 助手 | 真正的上线动作，与 git push 解耦 |

## 新增一个应用

1. 在 `apps/` 下新建目录 `apps/<应用名>/`，把代码放进去（第三方库按约定提交）。
2. 写一份应用级 `README.md`，说明技术栈、本地预览、数据源、部署目标。
3. 在根 `index.html` 的应用列表里加一行链接（如需在落地页展示）。
4. `git push` 到本仓库；需要上线时让助手部署到对应的 Netlify 站点。
5. **不要**把代码只存在项目网盘或本地目录里 —— 所有项目最终都要进这个仓库。

## 本地预览

```bash
# 以 activity-of-investment 为例
cd apps/activity-of-investment
node server.js          # 打开 http://localhost:3000
# 或任意静态服务器：npx serve .
```

## 部署地址

| 应用 | 线上地址 | 状态 |
|------|----------|------|
| 投资资金动态 | https://activity-of-investment.netlify.app | 在用 |
| ~~投资资金动态（旧）~~ | ~~aa9c2286ccd74ea29a1f982bf3c3e228.app.workbuddy.link~~ | 已弃用 |
