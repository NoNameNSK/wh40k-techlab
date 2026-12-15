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
ARG CODEX_NPM_VERSION
RUN if [ -n "$CODEX_NPM_VERSION" ]; then npm install --global --no-audit --no-fund "@openai/codex@$CODEX_NPM_VERSION"; fi
COPY --from=build /techlab/ ./
COPY playtest/league/d2537efeae366d59b7.json playtest/league/7a64cb97dbe0b1e660.json ./playtest/league/
COPY playtest/league/incursion-tyranids.json playtest/league/incursion-emperors-children.json ./playtest/league/
ENV HOST=0.0.0.0 PORT=4233
RUN mkdir -p /techlab/test-results-ai-opponent/deepseek-self-play \
    && chown -R node:node /techlab/test-results-ai-opponent
USER node
EXPOSE 4233
CMD ["node", "--env-file=data/armageddon.env", "apps/server/main.ts"]
