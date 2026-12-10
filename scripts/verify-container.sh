#!/usr/bin/env bash
# ==============================================================================
# 容器验收：干净构建 + 启动 + SPA 深链 + 镜像内不含本地环境文件
#
# 前置: Docker 可用；仓库根有 Dockerfile / .dockerignore。
# 用法:
#   bash scripts/verify-container.sh
#   IMAGE=app:test PORT=3100 bash scripts/verify-container.sh
#
# 只使用占位的公开配置构建，不读取、不写入任何真实凭据。
# ==============================================================================
set -euo pipefail

IMAGE="${IMAGE:-mobile-repair-admin:verify}"
PORT="${PORT:-3100}"
NAME="${NAME:-mra-verify}"
CONTEXT="${CONTEXT:-.}"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "== 构建镜像（占位公开配置）"
docker build \
    --build-arg VITE_SUPABASE_URL=http://127.0.0.1:54321 \
    --build-arg VITE_SUPABASE_PUBLISHABLE_KEY=ci-placeholder-key \
    -t "$IMAGE" "$CONTEXT"

echo "== 启动容器"
docker run -d --name "$NAME" -p "${PORT}:3000" "$IMAGE" >/dev/null

for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:${PORT}/" >/dev/null 2>&1; then break; fi
    sleep 1
done

fail=0
check() {
    local label="$1" url="$2" expected="$3"
    local code
    code="$(curl -sS -o /tmp/verify-body.html -w '%{http_code}' "$url")"
    if [[ "$code" == "$expected" ]]; then
        echo "PASS  ${label} (${code})"
    else
        echo "FAIL  ${label} (expected ${expected}, got ${code})" >&2
        fail=1
    fi
}

check "首页" "http://127.0.0.1:${PORT}/" "200"
check "深链 /repairs/create" "http://127.0.0.1:${PORT}/repairs/create" "200"
check "深链 /settings/staff" "http://127.0.0.1:${PORT}/settings/staff" "200"

if grep -q 'id="root"' /tmp/verify-body.html; then
    echo "PASS  深链返回应用外壳"
else
    echo "FAIL  深链未返回应用外壳" >&2
    fail=1
fi

ASSET="$(grep -oE '/assets/[^" ]+\.js' /tmp/verify-body.html | head -1 || true)"
if [[ -n "$ASSET" ]]; then
    check "静态资源 ${ASSET}" "http://127.0.0.1:${PORT}${ASSET}" "200"
else
    echo "WARN  未在首页找到 /assets/*.js（可能内联或路径不同）"
fi

if docker exec "$NAME" sh -c 'test ! -e /app/.env'; then
    echo "PASS  镜像内不存在 .env"
else
    echo "FAIL  镜像包含 .env" >&2
    fail=1
fi

echo "== 汇总"
if [[ "$fail" -ne 0 ]]; then
    echo "容器验收失败" >&2
    docker logs "$NAME" 2>&1 | tail -20 >&2 || true
    exit 1
fi
echo "容器验收通过"
