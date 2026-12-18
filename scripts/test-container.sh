#!/usr/bin/env sh
set -eu

# Build and run the Vegapunk no-network target test container (Linux/CI helper).
# Usage:
#   ./scripts/test-container.sh <target_repo_dir> [worktree_dir]

TARGET_REPO_DIR="${1:?Usage: $0 <target_repo_dir> [worktree_dir]}"
WORKTREE_DIR="${2:-$TARGET_REPO_DIR}"
IMAGE_NAME="${VEGAPUNK_RUNNER_IMAGE:-vegapunk-target-runner:latest}"
TEST_CMD="${VEGAPUNK_TEST_CMD:-npm test}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DOCKERFILE_PATH="${SCRIPT_DIR}/../docker/test-runner/Dockerfile"

docker build -f "$DOCKERFILE_PATH" -t "$IMAGE_NAME" "$TARGET_REPO_DIR"

docker run --rm \
  --network=none \
  --read-only \
  --tmpfs=/tmp:rw,exec,nosuid,nodev,size=512m \
  --cap-drop=ALL \
  --security-opt=no-new-privileges:true \
  --memory=2g \
  --pids-limit=256 \
  --cpus=2 \
  -v "${WORKTREE_DIR}:/workspace:ro" \
  -e "VEGAPUNK_TEST_CMD=${TEST_CMD}" \
  "$IMAGE_NAME"
