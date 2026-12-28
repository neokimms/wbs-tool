#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# WBS Portal 서버 설치 (macOS / Linux) — 이 PC 를 사내망 서버로 두고 여러 사용자가 브라우저로 접속
#
#   ./scripts/setup-server.sh                 설치 (다시 실행하면 최신 코드로 업데이트, 데이터 유지)
#   ./scripts/setup-server.sh status          상태·접속 주소 확인
#   ./scripts/setup-server.sh stop | start    중지 / 시작
#
# 옵션(환경변수): WBS_PORTAL_PORT(기본 3010), WBS_ADMIN_PASSWORD(관리자 새 비밀번호, 비대화식 설치용)
# 필요: Docker Desktop(또는 Docker Engine + compose 플러그인), curl
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail
cd "$(dirname "$0")/.."

ACTION="${1:-install}"
PORT="${WBS_PORTAL_PORT:-3010}"
B=$'\033[1m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; N=$'\033[0m'
step() { printf '\n%s▶ %s%s\n' "$B" "$*" "$N"; }
ok()   { printf '  %s✓%s %s\n' "$G" "$N" "$*"; }
warn() { printf '  %s!%s %s\n' "$Y" "$N" "$*"; }
die()  { printf '  %s✗ %s%s\n' "$R" "$*" "$N"; exit 1; }

env_get() { [ -f .env ] && grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }
env_set() {  # .env 의 키 값을 바꾸거나 추가
  if grep -qE "^$1=" .env; then
    sed -i.bak -e "s|^$1=.*|$1=$2|" .env && rm -f .env.bak
  else
    printf '%s=%s\n' "$1" "$2" >> .env
  fi
}
compose() { docker compose --profile api "$@"; }

lan_ip() {
  local ip="" ifc
  if [ "$(uname)" = "Darwin" ]; then
    ifc=$(route -n get default 2>/dev/null | awk '/interface:/{print $2}')
    [ -n "$ifc" ] && ip=$(ipconfig getifaddr "$ifc" 2>/dev/null || true)
    [ -z "$ip" ] && ip=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)
  else
    ip=$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src"){print $(i+1); exit}}')
    [ -z "$ip" ] && ip=$(hostname -I 2>/dev/null | awk '{print $1}')
  fi
  echo "${ip:-<이 PC의 IP>}"
}

print_access() {
  local port; port="$(env_get WBS_PORTAL_PORT)"; port="${port:-$PORT}"
  local ip; ip="$(lan_ip)"
  printf '\n%s──────────────────────────────────────────────%s\n' "$B" "$N"
  printf '  사내망 접속 주소 : %shttp://%s:%s%s\n' "$G" "$ip" "$port" "$N"
  printf '  이 PC 에서       : http://localhost:%s\n' "$port"
  printf '  관리자 계정      : admin@wbs.local\n'
  printf '%s──────────────────────────────────────────────%s\n' "$B" "$N"
}

check_docker() {
  command -v docker >/dev/null 2>&1 || die "Docker 가 없습니다. Docker Desktop 을 설치하세요: https://www.docker.com/products/docker-desktop/"
  docker info >/dev/null 2>&1 || die "Docker 가 실행 중이 아닙니다. Docker Desktop 을 실행한 뒤 다시 시도하세요."
  docker compose version >/dev/null 2>&1 || die "docker compose 플러그인이 없습니다. Docker Desktop 을 최신 버전으로 업데이트하세요."
  command -v curl >/dev/null 2>&1 || die "curl 이 필요합니다."
  ok "Docker $(docker version --format '{{.Server.Version}}' 2>/dev/null) · $(docker compose version --short 2>/dev/null)"
}

case "$ACTION" in
  status)
    check_docker; compose ps; print_access; exit 0 ;;
  stop)
    check_docker; compose stop; ok "중지했습니다 (데이터 유지). 다시 시작: ./scripts/setup-server.sh start"; exit 0 ;;
  start)
    check_docker; compose up -d; print_access; exit 0 ;;
  install) ;;
  *) die "알 수 없는 동작: $ACTION (install | status | stop | start)" ;;
esac

printf '%sWBS Portal 서버 설치%s  (%s)\n' "$B" "$N" "$(pwd)"

step "1/6 사전 점검"
check_docker
[ -f docker-compose.yml ] || die "저장소 최상위 폴더에서 실행하세요 (docker-compose.yml 없음)."
ok "저장소 확인"

step "2/6 설정 파일(.env)"
PROJECT="$(env_get COMPOSE_PROJECT_NAME)"; PROJECT="${PROJECT:-wbsportal}"
if [ ! -f .env ]; then
  if docker volume inspect "${PROJECT}_postgres17_data" >/dev/null 2>&1; then
    die "기존 DB 볼륨(${PROJECT}_postgres17_data)이 있는데 .env 가 없습니다. 이전 .env 를 복원하거나, 데이터를 지우려면 'docker volume rm ${PROJECT}_postgres17_data' 후 다시 실행하세요."
  fi
  # pipefail 에서 'tr | head' 는 SIGPIPE(141)로 실패하므로 서브셸에서 생성하고 결과 길이로 검증
  DBPW="$( (set +o pipefail; LC_ALL=C tr -dc 'A-Za-z0-9' </dev/urandom 2>/dev/null | head -c 24) || true )"
  [ "${#DBPW}" -eq 24 ] || DBPW="$(date +%s)$$${RANDOM}${RANDOM}x$(od -An -N8 -tx1 /dev/urandom | tr -d ' \n')"
  cat > .env <<ENV_EOF
# WBS Portal 서버 설치 설정 — setup-server.sh 가 $(date '+%F %T') 에 생성
COMPOSE_PROJECT_NAME=${PROJECT}
POSTGRES_DB=wbs_platform
POSTGRES_USER=wbs
POSTGRES_PASSWORD=${DBPW}
# 포털만 사내망에 공개, API·DB 는 이 PC 내부 전용 (포털이 /api 를 프록시)
WBS_PORTAL_BIND=0.0.0.0
WBS_PORTAL_PORT=${PORT}
WBS_API_BIND=127.0.0.1
WBS_API_PORT=${WBS_API_PORT:-8000}
WBS_DB_BIND=127.0.0.1
WBS_DB_PORT=${WBS_DB_PORT:-5432}
# OpenProject 연동 없이 내부 WBS 로 운영
PM_ENGINE_ADAPTER=mock
OPENPROJECT_SYNC_ENABLED=false
# 보안: 개발용 단축 로그인(admin/admin 등)·file:// 접근 끔
WBS_ENABLE_LOGIN_ALIASES=false
WBS_ALLOW_FILE_ORIGIN=false
WBS_REPORT_TIMEZONE=Asia/Seoul
ENV_EOF
  chmod 600 .env
  ok ".env 생성 (DB 비밀번호 무작위 생성, 프로젝트명 ${PROJECT})"
else
  ok "기존 .env 사용 (프로젝트명 ${PROJECT})"
  if [ "$(env_get WBS_ENABLE_LOGIN_ALIASES)" != "false" ] || [ "$(env_get WBS_ALLOW_FILE_ORIGIN)" != "false" ]; then
    cp .env ".env.backup-$(date +%Y%m%d%H%M%S)"
    env_set WBS_ENABLE_LOGIN_ALIASES false
    env_set WBS_ALLOW_FILE_ORIGIN false
    warn "서버용 보안 설정 적용: 단축 로그인·file:// 접근 끔 (이전 파일은 .env.backup-*)"
  fi
fi
PORT="$(env_get WBS_PORTAL_PORT)"; PORT="${PORT:-3010}"

step "3/6 포트 확인 (${PORT})"
if ! curl -s -o /dev/null --max-time 3 "http://127.0.0.1:${PORT}/" ; then
  ok "포트 ${PORT} 사용 가능"
elif running="$(compose ps --services --status running 2>/dev/null || true)"; [[ $'\n'"$running"$'\n' == *$'\n'wbs-portal$'\n'* ]]; then
  ok "포트 ${PORT}: 기존 WBS Portal 이 사용 중 (업데이트 진행)"
else
  die "포트 ${PORT} 를 다른 프로그램이 사용 중입니다. 'WBS_PORTAL_PORT=3020 ./scripts/setup-server.sh' 처럼 다른 포트로 실행하세요."
fi

step "4/6 빌드·실행 (처음에는 몇 분 걸립니다)"
compose up -d --build
ok "컨테이너 실행"

step "5/6 동작 확인"
for i in $(seq 1 90); do
  if curl -fsS --max-time 5 "http://127.0.0.1:${PORT}/health" >/dev/null 2>&1; then ok "포털·API 응답 정상"; break; fi
  [ "$i" = 90 ] && { compose logs --tail 40 wbs-api; die "3분 안에 응답이 없습니다. 위 로그를 확인하세요."; }
  sleep 2
done

step "6/6 초기 보안 설정"
set +e
WBS_ADMIN_NEW_PASSWORD="${WBS_ADMIN_PASSWORD:-}" compose exec -T -e WBS_ADMIN_NEW_PASSWORD wbs-api python - < scripts/server_init_security.py > /tmp/wbs-sec.$$ 2>&1
rc=$?
if [ $rc = 2 ]; then
  echo "  관리자(admin@wbs.local) 기본 비밀번호를 바꿔야 합니다. 새 비밀번호(8자 이상)를 입력하세요."
  while :; do
    read -r -s -p "  새 비밀번호: " p1; echo
    read -r -s -p "  한 번 더: " p2; echo
    [ "${#p1}" -ge 8 ] && [ "$p1" = "$p2" ] && break
    warn "8자 이상이고 두 번 같아야 합니다."
  done
  WBS_ADMIN_NEW_PASSWORD="$p1" compose exec -T -e WBS_ADMIN_NEW_PASSWORD wbs-api python - < scripts/server_init_security.py > /tmp/wbs-sec.$$ 2>&1
  rc=$?
  unset p1 p2
fi
set -e
sed -n 's/^RESULT /  · /p' /tmp/wbs-sec.$$; rm -f /tmp/wbs-sec.$$
[ $rc = 0 ] && ok "관리자 비밀번호 변경·데모 계정(pmo/viewer) 정지 완료" || warn "보안 설정 일부 실패 — 포털에서 관리자 비밀번호를 직접 변경하세요."

if [ "$(uname)" = "Darwin" ] && /usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate 2>/dev/null | grep -qi enabled; then
  warn "macOS 방화벽이 켜져 있습니다. 다른 PC 에서 접속이 안 되면 '시스템 설정 > 네트워크 > 방화벽 > 옵션'에서 Docker 의 수신 연결을 허용하세요."
elif command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi active; then
  warn "ufw 방화벽 사용 중: sudo ufw allow ${PORT}/tcp"
fi

print_access
echo "  · 다른 PC 에서는 위 '사내망 접속 주소'를 브라우저로 여세요."
echo "  · 사용자는 시스템 설정 > 사용자 에서 추가합니다."
echo "  · PC 재부팅 후 Docker Desktop 이 켜지면 자동으로 다시 실행됩니다 (Docker Desktop: 로그인 시 시작 설정)."
echo "  · 업데이트: git pull 후 이 스크립트를 다시 실행 (데이터 유지)"
