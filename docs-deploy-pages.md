# Pages 自动部署配置（GitHub Actions）

推送到 `main` 且改动在 `zishuo-site/` 下时，工作流会自动部署到 Cloudflare Pages。

## 一次性配置

仓库 → Settings → Secrets and variables → Actions：

| 名称 | 类型 | 值 |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Secret | Cloudflare token（Pages:Edit + D1:Edit） |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | 你的 Account ID |
| `D1_DATABASE_ID` | Secret | D1 数据库 ID（`wrangler d1 list` 可查） |
| `CF_PAGES_PROJECT` | Variable | Pages 项目名，例如 `zishuo-site` |

## 说明

- token 只存在 GitHub Secrets 里，不会进入仓库或构建产物
- 工作流会在 CI 里临时生成 `wrangler.toml`，本地真实配置仍被 `.gitignore` 忽略
- 首次部署前需确保 D1 表已建好（`schema.sql`），否则接口会 500
- 也可以在 Actions 页面手动触发（workflow_dispatch）
