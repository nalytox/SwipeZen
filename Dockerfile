FROM node:24-alpine AS manifests
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/

# Solo lo que usa la API al correr, con el motor de migraciones de Prisma: partir no baja nada.
# El secreto es opcional: es para construir detrás de un proxy con certificado propio.
# prepare se borra porque llama a husky, que es de desarrollo.
FROM manifests AS runtime-deps
RUN --mount=type=secret,id=extra_ca \
  if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
  npm pkg delete scripts.prepare && npm ci --omit=dev -w @swipzen/api --no-audit --no-fund

FROM manifests AS build
RUN --mount=type=secret,id=extra_ca \
  if [ -f /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
  npm ci --no-audit --no-fund
COPY . .
# Generar el cliente no se conecta, pero la configuración exige que la variable exista.
RUN DATABASE_URL=postgresql://localhost/build npm run db:generate -w @swipzen/api
# Relativa, para que la web y la API queden en el mismo dominio, cualquiera que sea.
RUN VITE_API_URL=/api/v1 npm run build -w @swipzen/web

FROM node:24-alpine
ENV NODE_ENV=production \
  PORT=3000 \
  WEB_DIST_DIR=../web/dist \
  STORAGE_DIR=/data \
  CHECKPOINT_DISABLE=1
WORKDIR /app/apps/api
COPY --from=runtime-deps /app/node_modules /app/node_modules
COPY --from=build /app/packages /app/packages
COPY --from=build /app/apps/web/dist /app/apps/web/dist
COPY --from=build /app/apps/api ./
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s \
  CMD wget -q -O /dev/null "http://127.0.0.1:$PORT/api/v1/health" || exit 1
# Con exec, la API es el proceso 1 y recibe la señal de cierre.
CMD ["sh", "-c", "/app/node_modules/.bin/prisma migrate deploy && exec node --import tsx src/server.ts"]
