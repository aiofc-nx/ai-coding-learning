#!/usr/bin/env bash
# 读取本包 skills/README.md 并打印到 stdout（与 src/print-skills-readme.ts 行为一致）。
# 路径相对本脚本所在目录，与当前工作目录无关。
#
#   ./scripts/print-skills-readme.sh   （在 concepts 根目录下）
#   bash scripts/print-skills-readme.sh
#   pnpm run print-skills-readme:sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
README="${ROOT}/skills/README.md"

if [[ ! -f "$README" ]]; then
  echo "无法读取: $README（文件不存在）" >&2
  exit 1
fi

cat "$README"
