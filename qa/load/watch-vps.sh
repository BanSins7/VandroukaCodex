#!/usr/bin/env bash
set -u
INTERVAL="${INTERVAL:-2}"
echo "[watch-vps] Ctrl+C to stop. interval=${INTERVAL}s"
while true; do
  clear 2>/dev/null || true
  date -Is
  echo "--- load / memory ---"
  uptime
  free -h 2>/dev/null || true
  echo "--- disk ---"
  df -h / 2>/dev/null || true
  echo "--- node processes ---"
  ps -eo pid,pcpu,pmem,rss,etime,cmd --sort=-pcpu | grep -E 'node|next|tsx' | grep -v grep | head -12 || true
  echo "--- postgres connections ---"
  if command -v docker >/dev/null 2>&1; then
    docker compose exec -T postgres psql -U "${POSTGRES_USER:-vandrouka}" -d "${POSTGRES_DB:-vandrouka}" -Atc \
      "select count(*) || ' total, ' || count(*) filter (where state='active') || ' active' from pg_stat_activity where datname=current_database();" 2>/dev/null || true
    echo "--- docker stats ---"
    docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.NetIO}}' 2>/dev/null || true
  fi
  sleep "$INTERVAL"
done
