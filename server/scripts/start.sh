#!/bin/sh
# Container entrypoint: bring the database schema up to date, then start.
#
# Schema changes ship as Prisma migrations (prisma/migrations). Databases
# created before migrations existed were built with `prisma db push`, so they
# have every table from 0_init but no migration history, and `migrate deploy`
# refuses them (P3005). For that one case, record 0_init as already applied
# and deploy again. Nothing in 0_init is re-run against existing data.
set -e

if ! npx prisma migrate deploy; then
  echo "migrate deploy failed; assuming a pre-migrations database and baselining 0_init"
  npx prisma migrate resolve --applied 0_init
  npx prisma migrate deploy
fi

exec node src/index.js
