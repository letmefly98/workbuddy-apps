# workbuddy-apps

一个 **多应用 monorepo**：每个应用独立放在 `apps/<应用名>/` 目录下，各自独立开发、独立部署，互不影响。

- 当前应用：[`apps/activity-of-investment/`](apps/activity-of-investment/) — 投资资金动态（多人共享一本账）

## 目录结构

```
workbuddy-apps/
├── apps/                        # 每个应用一个子目录
│   └── activity-of-investment/  # 投资资金动态
├── .husky/                      # 本地 git hook（提交前校验）
├── index.html                   # 根落地页（应用目录，部署后可见）
├── package.json                 # 仓库级配置（husky 等）
└── README.md
```

## 核心约定（务必遵守）

> 这些约定是为了避免多人协作时用错开发方式，请新同学先读这里。

### 1. 第三方库以文件形式提交

- 本项目 **echarts 采用本地文件引用**（`js/echarts.min.js`），并作为普通文件提交进仓库，不走 CDN。
- 其它第三方库是否走 CDN / npm / 文件，按各应用自行决定，但**同一应用内保持一致**，并在应用 README 里写明。

### 2. 数据不进代码仓库

- 数据库 / 环境变量 / 密钥不提交（`.env`、`.pem`、`id_rsa` 等已由 `.gitignore` + husky 双重拦截）。
- 数据走云端（如 Supabase），建表脚本（`.sql`）随代码提交。

### 3. 部署 = WorkBuddy 触发，不是 git hook / CI

- **上线目标：workbuddy.link**（现有链接，保持不变）。
- workbuddy.link 的部署能力目前只有 WorkBuddy 能触发，**没有**独立命令可供 husky / GitHub Actions 调用。
- 流程：`git push` 到 GitHub → 在 WorkBuddy 里让助手部署 → 同步到绑定目录 → 上线到 workbuddy.link。
- ❌ 不要用 GitHub Actions / GitHub Pages（那是另一条托管链路，链接会变）。

### 4. husky 的分工

| 机制 | 运行位置 | 作用 |
|------|----------|------|
| **husky**（git hook） | 本地，提交前 | 提交前把关（拦截密钥/证书等），**不做部署** |
| **WorkBuddy 部署** | WorkBuddy 内 | 真正的上线动作，上到 workbuddy.link |

## 新增一个应用

1. 在 `apps/` 下新建目录 `apps/<应用名>/`，把代码放进去（第三方库按约定提交）。
2. 写一份应用级 `README.md`，说明技术栈、本地预览、数据源、部署目标。
3. 在根 `index.html` 的应用列表里加一行链接（如需在落地页展示）。
4. `git push`，然后在 WorkBuddy 里让助手部署到 workbuddy.link。

## 本地预览

```bash
# 以 activity-of-investment 为例
cd apps/activity-of-investment
node server.js          # 打开 http://localhost:3000
```

## 部署地址

- 投资资金动态（workbuddy.link）：`https://aa9c2286ccd74ea29a1f982bf3c3e228.app.workbuddy.link`
