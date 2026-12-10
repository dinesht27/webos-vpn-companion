#!/usr/bin/env bash
set -euo pipefail

VENV_DIR=".venv"
PYTHON_BIN="${PYTHON_BIN:-python3.11}"

if ! command -v "$PYTHON_BIN" >/dev/null 2>&1; then
  echo "Error: $PYTHON_BIN was not found."
  echo "Install Python 3.11+ or run with PYTHON_BIN=/path/to/python3.11 ./setup.sh"
  exit 1
fi

if ! command -v uv >/dev/null 2>&1; then
  echo "Error: uv was not found."
  echo "Install uv with:"
  echo "  curl -LsSf https://astral.sh/uv/install.sh | sh"
  echo "Then reload your shell and run ./setup.sh again."
  exit 1
fi

if ! "$PYTHON_BIN" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3, 11) else 1)'; then
  echo "Error: Spec Kit requires Python 3.11 or newer."
  exit 1
fi

uv lock
uv sync

echo
echo "Environment ready."
echo "Activate it with: source $VENV_DIR/bin/activate"
echo "Verify with: uv run python --version && uv run specify --version"
