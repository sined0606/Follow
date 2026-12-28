# Der Bau läuft auf dem eigenen Prozessor: Das Ergebnis ist für x86 und ARM gleich,
# better-sqlite3 bringt fertige Dateien für beide mit.
FROM --platform=$BUILDPLATFORM node:24-trixie-slim AS bau
WORKDIR /bau
RUN npm install --global pnpm@12.31.0
COPY . .
RUN pnpm install --frozen-lockfile \
  && pnpm exec tsc -b apps/server \
  && pnpm --filter @follow/web build \
  && pnpm --filter @follow/server deploy --prod --legacy /app/server \
  && mkdir -p /app/web /leer && cp -r apps/web/dist /app/web/dist

FROM node:24-trixie-slim
LABEL org.opencontainers.image.source=https://github.com/sined0606/Follow \
  org.opencontainers.image.licenses=AGPL-3.0-only
ENV NODE_ENV=production \
  FOLLOW_AUFRUF=follow \
  FOLLOW_HOST=0.0.0.0 \
  FOLLOW_PORT=3000 \
  FOLLOW_DATEN=/data \
  FOLLOW_BACKUP_ORDNER=/backup
COPY --from=bau /app /app
COPY LICENSE /app/
COPY --chmod=755 docker/follow /usr/local/bin/follow
# Ohne RUN, damit sich das ARM-Image auch auf x86 bauen lässt.
COPY --from=bau --chown=node:node /leer /data
USER node
EXPOSE 3000
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.FOLLOW_PORT + '/gesund').then((a) => process.exit(a.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["follow"]
