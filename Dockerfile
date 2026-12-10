# nginx (伺服站点) + 服务器侧 PoW 验证门 (挡 AI 爬虫)
# Base: node:20-alpine (公共镜像) — 自写 PoW 门, 不依赖私有 Anubis
FROM node:20-alpine

# 安装 nginx
RUN apk add --no-cache nginx \
    && rm -f /etc/nginx/conf.d/default.conf

WORKDIR /app

# PoW 验证门服务 (Anubis 等效, 挡 curl/AI 拿不到内容)
COPY gate.js /app/gate.js

# nginx 伺服配置
COPY nginx.conf /etc/nginx/conf.d/default.conf

# 静态站点内容
COPY site/ /usr/share/nginx/html/

# 启动脚本 (nginx 后端 + PoW 门前端)
COPY start.sh /start.sh
RUN chmod +x /start.sh

# Render 注入 PORT; PoW 门监听它, 校验后代理到 nginx(127.0.0.1:80)
EXPOSE 8080

CMD ["/start.sh"]
