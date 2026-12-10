# nginx + Anubis PoW gate — blocks AI crawlers from scraping site content
# Base: official Anubis image (has Anubis binary + challenge assets)
FROM ghcr.io/teekennedy/anubis:latest

USER root

# Install nginx (alpine base). Fallback to apt if not alpine.
RUN (apk add --no-cache nginx 2>/dev/null || (apt-get update && apt-get install -y nginx)) \
    && rm -f /etc/nginx/conf.d/default.conf 2>/dev/null || true

# Copy the static site
COPY site/ /usr/share/nginx/html/

# Copy nginx server config
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy startup script (runs nginx backend + Anubis gate)
COPY start.sh /start.sh
RUN chmod +x /start.sh

# Render injects PORT env; Anubis listens on it, proxies to nginx on 127.0.0.1:80
EXPOSE 8080

CMD ["/start.sh"]
