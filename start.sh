#!/bin/sh
# 启动 nginx (后端 :80) + PoW 验证门 (前端 :$PORT)
# 流量: client -> PoW 门(:$PORT) -> [验证] -> nginx(:80) -> 站点

set -e

echo "[start] starting nginx backend on :80 ..."
nginx -g 'daemon off;' &
NGINX_PID=$!

# 等 nginx 就绪
i=0
while [ $i -lt 25 ]; do
  if nc -z 127.0.0.1 80 2>/dev/null; then break; fi
  sleep 0.2
  i=$((i+1))
done
echo "[start] nginx ready (pid $NGINX_PID)"

# 启动 PoW 验证门 (Node, 监听 Render 注入的 $PORT)
echo "[start] starting PoW gate on :${PORT:-8080} -> nginx :80"
exec node /app/gate.js
