# Reusable no-network test runner image for the target repository (Sourjya-Saha/marked).
# Build WITH network access from a clean target repo directory containing package.json & package-lock.json:
#   docker build -f <vegapunk>/docker/test-runner/Dockerfile -t vegapunk-target-runner:latest <target-repo-dir>
# Run WITHOUT network access:
#   docker run --rm --network=none --read-only --tmpfs=/tmp:rw,exec,nosuid,nodev,size=512m \
#     --cap-drop=ALL --security-opt=no-new-privileges:true -v <worktree>:/workspace:ro \
#     -e VEGAPUNK_TEST_CMD="npm test" vegapunk-target-runner:latest

FROM node:22-bookworm-slim

ENV NODE_ENV=test \
    CI=true \
    HOME=/tmp \
    npm_config_cache=/tmp/.npm \
    npm_config_update_notifier=false \
    npm_config_fund=false \
    npm_config_audit=false

WORKDIR /opt/target-deps

# Copy only package manifests so dependencies are cached and frozen at build time.
COPY package.json package-lock.json ./
RUN npm ci

# Inline entrypoint keeps the Dockerfile self-contained across any target repo build context.
RUN printf '%s\n' \
  '#!/bin/sh' \
  'set -eu' \
  'rm -rf /tmp/work' \
  'mkdir -p /tmp/work' \
  'cp -a /workspace/. /tmp/work/' \
  'rm -rf /tmp/work/node_modules' \
  'ln -s /opt/target-deps/node_modules /tmp/work/node_modules' \
  'cd /tmp/work' \
  'CMD="${VEGAPUNK_TEST_CMD:-npm test}"' \
  'exec sh -c "$CMD"' \
  > /usr/local/bin/vegapunk-test-entry.sh \
  && chmod 0755 /usr/local/bin/vegapunk-test-entry.sh

USER node
WORKDIR /tmp
ENTRYPOINT ["/usr/local/bin/vegapunk-test-entry.sh"]
