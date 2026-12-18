# 腾讯云轻量（Lighthouse）部署 SnackOps Demo

面向零基础：在 **中国大陆** 地域用 Docker + DeepSeek 跑公开 Demo。费用约 **几十元/月** 级入门轻量即可。

**不要把 API Key 发到聊天、Issue 或 PR。** Key 只写在服务器上的 `.env` 里。

更短的交接清单见项目协作文档；本文件是服务器上的完整点击/命令路径。

## 超短清单

1. [轻量控制台](https://cloud.tencent.com/product/lighthouse) → **新建** → 大陆地域 → **Ubuntu 22.04**
2. 防火墙放行 **TCP 80 / 443 / 3000** → 记下 **公网 IP**
3. `ssh root@公网IP`
4. 安装 Docker（下文命令）
5. `git clone` 本仓库 → `git checkout cursor/china-demo-deploy-0e3f`（合并后可用 `main`）
6. 服务器本地写 `.env`（`DEEPSEEK_API_KEY` + Demo 开关）
7. `docker build -t snackops-demo .`
8. `docker run -d --name snackops -p 3000:3000 --env-file .env --restart unless-stopped snackops-demo`
9. 打开 `http://公网IP:3000/demo`
10. 打不开时核防火墙 / `docker ps` / `docker logs`

---

## 1. 购买轻量应用服务器

1. 打开 [腾讯云轻量应用服务器](https://cloud.tencent.com/product/lighthouse) 并登录。
2. 控制台 → **服务器** → **新建**。
3. **地域**：中国大陆（广州 / 上海 / 北京等）。
4. **镜像**：**系统镜像 → Ubuntu 22.04 LTS**。
5. **套餐**：入门档（约几十元/月；建议 ≥2GB 内存）。
6. **防火墙**：放行 `TCP:80`、`TCP:443`、`TCP:3000`。
7. 设置 root 密码或 SSH 密钥 → 购买开通。
8. 实例列表复制 **公网 IP**。

## 2. 安装 Docker

```bash
ssh root@公网IP

apt-get update -y
apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sh
systemctl enable --now docker
docker version
```

## 3. 克隆代码

```bash
cd /opt
git clone https://github.com/zhanghui2004/snackops.git
cd snackops
git checkout cursor/china-demo-deploy-0e3f
```

PR 合并进 `main` 后可改为：

```bash
git checkout main && git pull
```

## 4. 环境变量

```bash
cd /opt/snackops
nano .env
```

内容示例（把 Key 换成你在 [DeepSeek 开放平台](https://platform.deepseek.com/) 申请的，**仅服务器本地填写**）：

```bash
DEEPSEEK_API_KEY=sk-你的密钥
AI_BASE_URL=https://api.deepseek.com/v1
AI_MODEL=deepseek-chat
DEMO_MODE=true
DEMO_READ_ONLY=true
DEMO_RATE_LIMIT_PER_MIN=8
DEMO_DAILY_QUOTA_PER_IP=40
PORT=3000
```

```bash
chmod 600 .env
```

## 5. 构建并运行

```bash
cd /opt/snackops
docker build -t snackops-demo .
docker run -d \
  --name snackops \
  -p 3000:3000 \
  --env-file .env \
  --restart unless-stopped \
  snackops-demo
docker logs -f snackops
```

改 `.env` 后：`docker stop snackops && docker rm snackops`，再重新 `docker run ...`。

## 6. 访问

浏览器打开：

```text
http://公网IP:3000/demo
```

## 7. 防火墙核对（可选）

- 轻量控制台 → 实例 → **防火墙**：`TCP:3000` 已放行
- `docker ps` 可见 `0.0.0.0:3000->3000/tcp`
- 若开了 ufw：`ufw allow 3000/tcp`
- Key 未注入时页面可能能开但对话失败——确认 `--env-file .env`

## 备选

不方便买云主机时，可用 Zeabur / Sealos，见 [DEPLOY-CN.md](./DEPLOY-CN.md)。
