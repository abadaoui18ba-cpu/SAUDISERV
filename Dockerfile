# Khayt images. Two targets:
#   app    the web app (Next.js standalone server), port 3000
#   tools  sources and every dependency: database setup, migrations, seed, backups and the job worker
# docker-compose.yml builds both; see the commands at the top of that file.

FROM node:22-bookworm-slim AS base
ENV COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
# Prisma's migration engine needs OpenSSL.
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
# pnpm at the version package.json names, kept in the image so containers never download it.
COPY package.json ./
RUN corepack enable pnpm \
    && corepack install \
    && chown -R node:node "$COREPACK_HOME"

FROM base AS deps
COPY pnpm-lock.yaml prisma.config.ts ./
COPY prisma/schema.prisma ./prisma/schema.prisma
# postinstall runs `prisma generate`, which writes the client to src/generated/prisma.
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
ENV NEXT_OUTPUT=standalone
# Kept from one build to the next, a form open in a browser during an update still works after it
# (deploy/setup-server.sh makes it). Without it, each build makes its own.
ARG NEXT_SERVER_ACTIONS_ENCRYPTION_KEY
RUN pnpm build

FROM base AS tools
ENV NODE_ENV=production
# PostgreSQL's client tools for backups (pnpm backup, pnpm restore), of the server's major version:
# Debian's own are older, and pg_dump refuses a newer server. From PostgreSQL's apt repository.
ARG PG_MAJOR=16
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && install -d /usr/share/postgresql-common/pgdg \
    && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
    && . /etc/os-release \
    && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" \
        > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends "postgresql-client-${PG_MAJOR}" \
    && apt-get purge -y --auto-remove curl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=deps --chown=node:node /app/src/generated ./src/generated
COPY --chown=node:node . .
USER node
CMD ["node", "--conditions=react-server", "--import", "tsx", "src/worker/main.ts"]

FROM node:22-bookworm-slim AS app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    CHROMIUM_PATH=/usr/bin/chromium
WORKDIR /app
# Chromium prints the order tag and the workshop sheet (src/server/pdf.ts). The documents
# carry their own fonts.
RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
