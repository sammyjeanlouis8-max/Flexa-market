#!/bin/sh
# Disposable single-container QA. PostgreSQL only listens on loopback.
set -eu
[ "${FLEXA_DEVICE_QA:-}" = 1 ] || exit 62
[ -z "${DATABASE_URL:-}" ] || { echo 'External database prohibited in disposable container'; exit 63; }
node -e 'const d=Date.parse(process.env.QA_EXPIRES_AT||"");if(!Number.isFinite(d)||d<=Date.now()||d>Date.now()+48*3600000)process.exit(64)'
export PGDATA=/tmp/flexa-device-qa-pg
mkdir -p "$PGDATA"
chmod 0700 "$PGDATA"
chown postgres:postgres "$PGDATA"
password=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')
# The password is random, per-container, and never logged. Local peer auth is
# limited to OS postgres; TCP is loopback-only and uses SCRAM authentication.
su -s /bin/sh postgres -c 'initdb --auth-local=peer --auth-host=scram-sha-256 -D "$PGDATA" >/dev/null'
su -s /bin/sh postgres -c 'pg_ctl -D "$PGDATA" -l "$PGDATA/server.log" -o "-h 127.0.0.1 -p 5432 -k $PGDATA -c password_encryption=scram-sha-256" -w start >/dev/null'
su -s /bin/sh postgres -c "psql -h '$PGDATA' -v ON_ERROR_STOP=1 -q -c \"ALTER ROLE postgres PASSWORD '$password'\""
su -s /bin/sh postgres -c "createdb -h '$PGDATA' flexa-qa-device"
export DATABASE_URL="postgresql://postgres:${password}@127.0.0.1:5432/flexa-qa-device?sslmode=disable"
unset password
exec node --enable-source-maps ./dist/qaDeviceServer.mjs
