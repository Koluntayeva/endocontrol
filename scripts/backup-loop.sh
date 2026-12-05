#!/bin/sh
# Nightly backup for the docker-compose setup: once a day, a consistent copy of the SQLite database
# (VACUUM INTO, safe while the app is running) plus the key files, in /backups/YYYY-MM-DD/.
# Copies older than KEEP_DAYS days are deleted. The first copy is made at start.
DATA=/app/data
KEEP_DAYS="${KEEP_DAYS:-30}"
while true; do
  d="/backups/$(date +%F)"
  mkdir -p "$d"
  rm -f "$d/endocontrol.db"
  if node -e "new (require('node:sqlite').DatabaseSync)(process.argv[1], { readOnly: true }).exec(\"VACUUM INTO '\" + process.argv[2] + \"'\")" "$DATA/endocontrol.db" "$d/endocontrol.db" 2>/dev/null; then
    for f in secret.key vapid.json; do [ -f "$DATA/$f" ] && cp "$DATA/$f" "$d/"; done
    chmod -R go-rwx "$d"
    echo "$(date '+%F %T') backup saved to $d"
  else
    echo "$(date '+%F %T') backup FAILED" >&2
  fi
  find /backups -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +
  sleep 86400
done
