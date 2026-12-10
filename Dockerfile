# syntax=docker/dockerfile:1

# ------------------------------------------------------------------------------
# 构建阶段：依赖 -> 构建
# Node 版本与 package.json engines / CI / .nvmrc 保持一致（>=20）。
# ------------------------------------------------------------------------------
FROM node:20-bookworm-slim AS deps
WORKDIR /app
# 与本仓库 .npmrc 一致，保证 npm ci 的 peer 解析行为不变
COPY package.json package-lock.json .npmrc ./
RUN npm ci

FROM deps AS builder
WORKDIR /app

# VITE_* 是构建期公开配置，会被打进浏览器产物。
# 只接受公开值（Supabase URL / publishable key / 门店展示信息）；
# 不得传入 service_role key、数据库密码等特权凭据。
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_APP_NAME="Mobile Repair ERP"
ARG VITE_APP_STORE_NAME=""
ARG VITE_APP_STORE_ADDRESS=""
ARG VITE_APP_STORE_TEL=""

ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL} \
    VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY} \
    VITE_APP_NAME=${VITE_APP_NAME} \
    VITE_APP_STORE_NAME=${VITE_APP_STORE_NAME} \
    VITE_APP_STORE_ADDRESS=${VITE_APP_STORE_ADDRESS} \
    VITE_APP_STORE_TEL=${VITE_APP_STORE_TEL}

# 构建期校验：缺配置时立即失败，避免产出无法连接后端的镜像。
RUN test -n "${VITE_SUPABASE_URL}" || (echo "ERROR: build-arg VITE_SUPABASE_URL 必填" >&2; exit 1)
RUN test -n "${VITE_SUPABASE_PUBLISHABLE_KEY}" || (echo "ERROR: build-arg VITE_SUPABASE_PUBLISHABLE_KEY 必填" >&2; exit 1)

# .dockerignore 已排除 .env* / node_modules / tests / docs，
# 镜像内不会包含本地环境文件或测试数据。
COPY . .

RUN npm run build

# ------------------------------------------------------------------------------
# 运行阶段：静态文件 + SPA 回退
# ------------------------------------------------------------------------------
FROM node:20-bookworm-slim AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN npm install -g serve@14.2.4

COPY --from=builder /app/dist ./dist

USER node
EXPOSE 3000

# -s: 单页应用回退，未命中的路径返回 index.html（深链刷新不 404）
CMD ["serve", "-s", "dist", "-l", "3000"]
