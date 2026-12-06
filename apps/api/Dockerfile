# Imagem do piloto: a API com os builds web do console (/console) e do app do agente (/app).
# Monte a partir da raiz do repositório:
#   docker build -f apps/api/Dockerfile -t botoeira-api .
# A configuração vem do ambiente (veja docs/operacao.md); a imagem não carrega segredo nenhum.

# ---- 1. Build de tudo (pacotes, API, console e app web) ----
FROM node:24-bookworm-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH \
    TURBO_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 EXPO_NO_TELEMETRY=1 CI=1
RUN corepack enable
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm build
# Só a API e as dependências de produção (o contrato vai junto, já compilado)
RUN pnpm --filter @botoeira/api deploy --prod --legacy /saida

# ---- 2. Imagem final, só com o que roda ----
FROM node:24-bookworm-slim
ENV NODE_ENV=production \
    APP_ENV=piloto \
    PORTA=3000 \
    WEB_DIR=/app/web/agente \
    CONSOLE_WEB_DIR=/app/web/console
WORKDIR /app/api
COPY --from=build --chown=node:node /saida/package.json ./package.json
COPY --from=build --chown=node:node /saida/node_modules ./node_modules
COPY --from=build --chown=node:node /saida/dist ./dist
COPY --from=build --chown=node:node /saida/migrations ./migrations
COPY --from=build --chown=node:node /repo/apps/agente/dist /app/web/agente
COPY --from=build --chown=node:node /repo/apps/console/dist /app/web/console
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORTA+'/saude').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.js"]
