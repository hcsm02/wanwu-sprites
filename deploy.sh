#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
exec python -B -X utf8 scripts/publish.py "$@"
