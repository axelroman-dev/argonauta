# El panel (Svelte) se compila aparte: la imagen final no lleva Svelte ni Vite. En la plataforma del que construye: son solo archivos
FROM --platform=$BUILDPLATFORM oven/bun:1-alpine AS panel
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY panel ./panel
RUN bun run build

FROM oven/bun:1-alpine
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY src ./src
COPY --from=panel /app/panel/dist ./panel/dist
RUN printf '#!/bin/sh\nexec bun /app/src/admin.js "$@"\n' > /usr/local/bin/argonauta-admin && chmod +x /usr/local/bin/argonauta-admin \
  && mkdir /data && chown bun:bun /data
ENV DATA=/data PORT=8787
USER bun
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD bun -e 'const p = process.env; const r = await fetch(`http${p.TLS_CERT ? "s" : ""}://127.0.0.1:${p.PORT}/v1/info`, { tls: { rejectUnauthorized: false } }); process.exit(r.ok ? 0 : 1)'
CMD ["bun", "src/index.js"]
