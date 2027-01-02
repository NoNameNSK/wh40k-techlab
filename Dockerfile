FROM node:22-bookworm-slim AS build
WORKDIR /techlab
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/protocol/package.json packages/protocol/package.json
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY apps ./apps
COPY packages ./packages
COPY data ./data
COPY scripts ./scripts
RUN npm run build:web && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /techlab
COPY --from=build /techlab/ ./
ENV HOST=0.0.0.0 PORT=4233
RUN mkdir /techlab/replays && chown node:node /techlab/replays
USER node
EXPOSE 4233
CMD ["node", "--env-file=data/armageddon.env", "apps/server/main.ts"]
