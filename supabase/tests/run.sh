#!/usr/bin/env bash
# Prueba la migración y los permisos. Usa DATABASE_URL (una base vacía y descartable).
set -euo pipefail
cd "$(dirname "$0")"
: "${DATABASE_URL:?Definí DATABASE_URL apuntando a un Postgres vacío y descartable}"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qf stub.sql
for f in ../migrations/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qf "$f"; done
psql "$DATABASE_URL" -tA -f rls.sql 2>&1 | grep -E 'ok  |FALLA|ERROR' | sed 's/.*NOTICE:  //' > /tmp/rls.out || true
cat /tmp/rls.out
! grep -qE "FALLA|ERROR" /tmp/rls.out && grep -q "conserva sus registros" /tmp/rls.out
