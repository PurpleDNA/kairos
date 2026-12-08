# Kairos keeper: oracle + liquidation bot. No HTTP service.
FROM node:24-slim
WORKDIR /srv
RUN corepack enable && corepack prepare pnpm@10.13.1 --activate
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY keeper ./keeper
ENV NODE_ENV=production \
    NODE_OPTIONS="--network-family-autoselection-attempt-timeout=3000 --dns-result-order=ipv4first" \
    KEEPER_STATE_DIR=/data
CMD ["pnpm", "exec", "tsx", "keeper/src/main.ts"]
