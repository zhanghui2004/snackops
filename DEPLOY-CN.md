# 国内可访问在线 Demo 部署

本应用依赖 Node.js 服务端读写本地 `data/` JSON，**不要**用无状态 Serverless/Edge 单独跑。仓库已提供 `Dockerfile`（`output: "standalone"`）。

模型 Key **只放服务端环境变量**，禁止 `NEXT_PUBLIC_*`。国内推荐 DeepSeek：`https://api.deepseek.com/v1`。**不要把 API Key 发到聊天或提交进仓库。**

## 首选：腾讯云轻量（Lighthouse）

中国大陆地域 + Docker + DeepSeek，适合对访客承诺「国内可直开」。

→ 完整点击/命令路径见 **[DEPLOY-CN-TENCENT.md](./DEPLOY-CN-TENCENT.md)**。

摘要：Ubuntu 22.04 轻量 → 防火墙放行 80/443/3000 → 安装 Docker → clone 本仓库 → `.env` 注入 Key 与 `DEMO_MODE` → `docker build` / `docker run -p 3000:3000` → 打开 `http://公网IP:3000/demo`。费用约几十元/月级入门套餐即可。

## 备选：Zeabur

1. 打开 [Zeabur](https://zeabur.com/) 登录（可用 GitHub）。
2. **New Project** → **Deploy New Service** → 导入本 GitHub 仓库（合并含 `Dockerfile` 的 PR 后选对应分支，或直接选 `main`）。
3. 区域选 **Hong Kong / Singapore** 等亚洲节点（大陆访问通常无需 VPN；比纯美西 Vercel 更稳）。
4. Zeabur 检测到根目录 `Dockerfile` 后会自动构建。
5. 在服务 **Variables** 中配置：

| 变量 | 示例 | 说明 |
|------|------|------|
| `DEEPSEEK_API_KEY` | `sk-...` | DeepSeek 控制台申请（勿发到聊天） |
| `AI_BASE_URL` | `https://api.deepseek.com/v1` | 可省略（有 DEEPSEEK_API_KEY 时引擎会默认） |
| `AI_MODEL` | `deepseek-chat` | 可省略 |
| `DEMO_MODE` | `true` | 开启演示横幅与更严配额 |
| `DEMO_READ_ONLY` | `true` | 禁止管理端写配置（默认 true） |
| `DEMO_RATE_LIMIT_PER_MIN` | `8` | 每 IP 每分钟模型请求 |
| `DEMO_DAILY_QUOTA_PER_IP` | `40` | 每 IP 每日模型请求 |
| `PORT` | `3000` | 若面板要求公网端口，按平台说明映射 |

6. 绑定域名后得到 `https://<你的服务>.zeabur.app`（或自定义域名）。访客打开 `/demo` 即可体验。

## 备选：Sealos 应用商店 / Launchpad

1. 登录 [Sealos](https://sealos.io/) 或国内 Sealos 控制台。
2. 用 **App Launchpad** 从 Dockerfile / Git 构建，或先本地 `docker build -t snackops .` 后推到可用镜像仓库再部署。
3. 暴露容器端口 `3000`，注入上表同一组环境变量。
4. 开启公网域名后，URL 形如控制台分配的 `https://xxx.sealos*.io`（以实际控制台为准）。

## 本地验证镜像

```bash
cp .env.example .env.local   # 填入 DEEPSEEK_API_KEY（勿发到聊天）
docker build -t snackops-demo .
docker run --rm -p 3000:3000 --env-file .env.local snackops-demo
# 打开 http://localhost:3000/demo
```

## 安全说明

- API Key 仅由 `lib/engine.ts` 在服务端读取；`/api/status` 只返回是否已配置与模型名。
- `DEMO_MODE=true` 时默认只读管理配置；对话走 `/api/run` 并受频率/日额度限制。
- 生产演示请务必设置自己的 `DEEPSEEK_API_KEY`，不要把 Key 写进仓库或前端。
