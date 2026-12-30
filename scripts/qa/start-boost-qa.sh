#!/bin/sh
set -eu
node /app/scripts/qa/boost-sandbox-preflight.mjs
export PGDATA=/tmp/flexa-boost-qa-pg
mkdir -p "$PGDATA"
chmod 0700 "$PGDATA"
chown postgres:postgres "$PGDATA"
password=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')
su -s /bin/sh postgres -c 'initdb --auth-local=peer --auth-host=scram-sha-256 -D "$PGDATA" >/dev/null'
su -s /bin/sh postgres -c 'pg_ctl -D "$PGDATA" -l "$PGDATA/server.log" -o "-h 127.0.0.1 -p 5432 -k $PGDATA -c password_encryption=scram-sha-256" -w start >/dev/null'
su -s /bin/sh postgres -c "psql -h '$PGDATA' -v ON_ERROR_STOP=1 -q -c \"ALTER ROLE postgres PASSWORD '$password'\""
su -s /bin/sh postgres -c "createdb -h '$PGDATA' flexa-boost-qa"
export DATABASE_URL="postgresql://postgres:${password}@127.0.0.1:5432/flexa-boost-qa?sslmode=disable"
unset password
exec node --enable-source-maps ./dist/qaBoostServer.mjs
