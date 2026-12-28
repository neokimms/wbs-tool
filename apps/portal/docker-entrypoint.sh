#!/bin/sh
set -eu

# API 주소 결정 (우선순위)
#  1) WBS_API_BASE_URL: API 가 별도 주소인 환경(Azure Container Apps 등) — config.js 를 그 주소로 덮어씀
#  2) WBS_API_UPSTREAM (예: wbs-api:8000): 이 nginx 가 /api·/health 를 API 로 프록시 →
#     포털과 같은 주소(origin)를 사용. 사내망 서버 설치 시 포털 포트 하나만 열면 되고 CORS·서버 IP 변경과 무관
#  3) 둘 다 없으면 정적 config.js 기본값(localhost:8000)
PROXY_INC=/etc/nginx/snippets/api-proxy.inc
mkdir -p /etc/nginx/snippets
: > "$PROXY_INC"

if [ -n "${WBS_API_BASE_URL:-}" ]; then
  printf 'window.WBS_API_BASE_URL = "%s";\n' "$WBS_API_BASE_URL" > /usr/share/nginx/html/config.js
elif [ -n "${WBS_API_UPSTREAM:-}" ]; then
  cat > "$PROXY_INC" <<EOF
resolver 127.0.0.11 valid=30s ipv6=off;
set \$wbs_api_upstream http://${WBS_API_UPSTREAM};
client_max_body_size ${WBS_MAX_UPLOAD:-50m};

location /api/ {
  proxy_pass \$wbs_api_upstream;
  proxy_http_version 1.1;
  proxy_set_header Host \$host;
  proxy_set_header X-Real-IP \$remote_addr;
  proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto \$scheme;
  proxy_read_timeout 300s;
  proxy_send_timeout 300s;
}

location = /health {
  proxy_pass \$wbs_api_upstream;
  proxy_set_header Host \$host;
}
EOF
  printf 'window.WBS_API_BASE_URL = window.location.origin;\n' > /usr/share/nginx/html/config.js
fi

nginx -t >/dev/null 2>&1 || { nginx -t; exit 1; }
exec nginx -g 'daemon off;'
