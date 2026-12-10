# 服务器侧 PoW 验证门 + 静态站点伺服 (单进程 Node, 无 nginx 后端)
# Base: node:20-alpine (公共镜像) — 自写 PoW 门, 不依赖私有 Anubis
FROM node:20-alpine

WORKDIR /app

# PoW 验证门 + 静态伺服 (验证通过后直接伺服站点, 无 backend error)
COPY gate.js /app/gate.js

# 静态站点内容 (gate.js 从 /app/site 伺服)
COPY site/ /app/site/

# 启动脚本 (只跑 PoW 门, 单进程)
COPY start.sh /start.sh
RUN chmod +x /start.sh

# Render 注入 PORT; PoW 门监听它, 验证通过后直接伺服 /app/site
EXPOSE 8080

CMD ["/start.sh"]
