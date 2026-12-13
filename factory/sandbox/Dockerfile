# factory/sandbox/Dockerfile: the sealed box the factory's agents work in.
#
# Node (Next.js), Python + uv (FastAPI), git, gh, and Claude Code. Runs as a
# non-root user whose uid matches GitHub's runner (1001), so files the agents
# write in the mounted checkout stay owned by the runner.
#
#   docker build -t factory-sandbox factory/sandbox
#   docker run --rm -v "$PWD:/work" -e CLAUDE_CODE_OAUTH_TOKEN -e GH_TOKEN factory-sandbox claude -p "/factory run"
FROM node:22-bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends git curl ca-certificates jq python3 python3-venv procps \
 && curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg -o /usr/share/keyrings/githubcli-archive-keyring.gpg \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" \
      > /etc/apt/sources.list.d/github-cli.list \
 && apt-get update && apt-get install -y --no-install-recommends gh \
 && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /usr/local/bin/

RUN npm install -g @anthropic-ai/claude-code && npm cache clean --force

# A real browser for reviewer-ui: `playwright screenshot ...`, or require('playwright') from a script.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    NODE_PATH=/usr/local/lib/node_modules
RUN npm install -g playwright \
 && playwright install --with-deps chromium \
 && chmod -R a+rX /ms-playwright \
 && npm cache clean --force && rm -rf /var/lib/apt/lists/*

RUN useradd -m -u 1001 -s /bin/bash factory
USER factory
ENV HOME=/home/factory \
    CI=1 \
    NEXT_TELEMETRY_DISABLED=1 \
    UV_LINK_MODE=copy \
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0=*
WORKDIR /work
