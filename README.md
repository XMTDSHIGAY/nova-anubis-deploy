# nova-anubis-deploy

**nginx + Anubis PoW gate** — 挡住 AI 爬虫不让进站拿内容。

## 工作原理

```
AI 爬虫 (curl / 不执行 JS) 来访问
        │
        ▼
  Anubis PoW 验证门 (:PORT)
        │
        ├─ 没有 PoW token → 甩验证页（拿不到真实内容）✅ 挡住
        │
        └─ 解出 PoW（真人 ~1s）→ 拿到 token → 转发给 nginx
                                                  │
                                                  ▼
                                    nginx (:80) 伺服真实站点内容
```

**关键**：用 curl / 读源码的 AI 只会拿到 Anubis 验证页，**拿不到你的真实站点内容**。

## 文件清单

```
Dockerfile      打包 nginx + Anubis + 站点
nginx.conf      nginx 伺服配置
start.sh        启动脚本（nginx 后端 + Anubis 前端门）
site/           你的站点内容（替换成你的真实站点）
```

## 部署到 Render（免费）

1. **Render 控制台 → New → Web Service**
2. **连接这个 GitHub 仓库**（`nova-anubis-deploy`）
3. 配置：
   - **Runtime**: Docker（自动检测 Dockerfile）
   - **Plan**: Free
4. **Deploy** —— Render 自动构建 + 运行

### 环境变量（可选）

| 变量 | 默认 | 说明 |
|---|---|---|
| `SIGNING_KEY` | 内置默认 | PoW cookie 签名密钥（生产环境改掉）|
| `DIFFICULTY` | 4 | PoW 难度（越高越难，真人越慢）|

## 换成你的真实站点

把 `site/` 目录里的内容替换成你的真实站点文件（index.html + assets），重新部署即可。

## 本地测试

```bash
docker build -t nova-anubis .
docker run -p 8080:8080 nova-anubis
# 打开 http://localhost:8080 → 看到 Anubis 验证页 → 解题 → 看到站点
```

## 验证挡 AI 爬虫

```bash
# curl 访问 → 只拿到 Anubis 验证页（拿不到真实内容）✅
curl -s http://your-app.onrender.com/ | grep -i "anubis\|challenge\|verifying"
```
