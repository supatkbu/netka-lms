FROM node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293 AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# NEXT_PUBLIC_* vars are inlined into the build (including next.config.js's
# rewrites(), which Next.js resolves once at build time into
# routes-manifest.json) — must be passed as a build ARG, env_file at
# container runtime is too late for this one.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
ARG NEXT_PUBLIC_KEYCLOAK_ISSUER
ENV NEXT_PUBLIC_KEYCLOAK_ISSUER=${NEXT_PUBLIC_KEYCLOAK_ISSUER}
ARG NEXT_PUBLIC_SUPPORT_URL
ENV NEXT_PUBLIC_SUPPORT_URL=${NEXT_PUBLIC_SUPPORT_URL}
# ui_v2 default (see lib/ui-v2.ts): "optin" = v1 until someone opens ?ui=v2 or uses the account-menu
# switch; "all" = v2 for everyone who has not chosen v1. Read by app/layout.tsx at build time.
ARG NEXT_PUBLIC_UI_V2=optin
ENV NEXT_PUBLIC_UI_V2=${NEXT_PUBLIC_UI_V2}
# next.config.js materializes route headers during `next build`; pass the
# security policy inputs here as well as at runtime (see the final stage).
ARG MINIO_PUBLIC_ENDPOINT=localhost
ARG MINIO_PUBLIC_PORT=9000
ARG MINIO_PUBLIC_USE_SSL=false
ARG MEDIA_ORIGINS
ARG ENABLE_HSTS=false
ARG PUBLIC_HTTPS=false
ENV MINIO_PUBLIC_ENDPOINT=${MINIO_PUBLIC_ENDPOINT}
ENV MINIO_PUBLIC_PORT=${MINIO_PUBLIC_PORT}
ENV MINIO_PUBLIC_USE_SSL=${MINIO_PUBLIC_USE_SSL}
ENV MEDIA_ORIGINS=${MEDIA_ORIGINS}
ENV ENABLE_HSTS=${ENABLE_HSTS}
ENV PUBLIC_HTTPS=${PUBLIC_HTTPS}
RUN npm run build

FROM node@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ARG MINIO_PUBLIC_ENDPOINT=localhost
ARG MINIO_PUBLIC_PORT=9000
ARG MINIO_PUBLIC_USE_SSL=false
ARG MEDIA_ORIGINS
ARG ENABLE_HSTS=false
ARG PUBLIC_HTTPS=false
ENV MINIO_PUBLIC_ENDPOINT=${MINIO_PUBLIC_ENDPOINT}
ENV MINIO_PUBLIC_PORT=${MINIO_PUBLIC_PORT}
ENV MINIO_PUBLIC_USE_SSL=${MINIO_PUBLIC_USE_SSL}
ENV MEDIA_ORIGINS=${MEDIA_ORIGINS}
ENV ENABLE_HSTS=${ENABLE_HSTS}
ENV PUBLIC_HTTPS=${PUBLIC_HTTPS}
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
