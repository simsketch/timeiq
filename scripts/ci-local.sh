#!/usr/bin/env bash
# Runs what .github/workflows/ci.yml runs, on this machine, before a push.
# Usage: scripts/ci-local.sh [backend] [frontend] [mobile]   (no args = all three)
# Backend needs a local Postgres: DB tests only run against a database named timeiq_qa*.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
parts=("${@:-backend frontend mobile}")
parts=(${parts[*]})

step() { printf '\n== %s ==\n' "$*"; }

for part in "${parts[@]}"; do
  case "$part" in
    backend)
      cd "$root/backend"
      db=timeiq_qa_local
      step "backend: fresh $db"
      dropdb --if-exists "$db" && createdb "$db"
      export DATABASE_URL="postgresql+asyncpg://$(whoami)@localhost:5432/$db"
      .venv/bin/alembic upgrade head >/dev/null
      step "backend: pytest"
      .venv/bin/python -m pytest -q
      unset DATABASE_URL
      ;;
    frontend)
      cd "$root/frontend"
      step "frontend: tsc";   npx tsc --noEmit
      step "frontend: lint";  npm run lint
      step "frontend: tests"; node --test tests/*.test.mjs
      step "frontend: audit"; npm audit --omit=dev --audit-level=high
      ;;
    mobile)
      cd "$root/mobile"
      step "mobile: tsc";    npx tsc --noEmit
      step "mobile: doctor"; npx expo-doctor
      step "mobile: widgets"
      check="$(mktemp -d)/check"
      swiftc -parse-as-library widgets/Agenda.swift modules/widget-snapshot/ios/WatchMessage.swift widgets/check.swift -o "$check" && "$check"
      ;;
    *) echo "unknown part: $part" >&2; exit 2 ;;
  esac
done
printf '\nAll CI checks passed locally.\n'
