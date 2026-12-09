#!/bin/sh
# Runs Prisma migrate + seed on container start (not build — DB is only available at runtime).
set -e

echo "[entrypoint] NODE_ENV=${NODE_ENV:-} PORT=${PORT:-} RUN_MIGRATIONS=${RUN_MIGRATIONS:-true} RUN_SEED=${RUN_SEED:-true}"

# Persistent UPLOAD_DIR volumes often start empty and hide image-baked brand files.
# Restore the packaged logo so quotation / invoice PDFs always have branding.
UPLOAD_ROOT="${UPLOAD_DIR:-uploads}"
PACKAGED_BRAND="/app/dist/brand"
mkdir -p "${UPLOAD_ROOT}/brand"
if [ -f "${PACKAGED_BRAND}/logo.png" ]; then
  if [ ! -f "${UPLOAD_ROOT}/brand/logo.png" ]; then
    echo "[entrypoint] Restoring brand logo into ${UPLOAD_ROOT}/brand"
    cp -a "${PACKAGED_BRAND}/." "${UPLOAD_ROOT}/brand/"
  fi
else
  echo "[entrypoint] WARN: packaged brand logo missing at ${PACKAGED_BRAND}/logo.png"
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "[entrypoint] ERROR: DATABASE_URL is not set" >&2
  exit 1
fi

# Wait for MySQL (Coolify DB may start a few seconds after the app)
if [ "${RUN_MIGRATIONS:-true}" = "true" ] || [ "${RUN_SEED:-true}" = "true" ]; then
  echo "[entrypoint] Waiting for database..."
  i=0
  until node -e "const {PrismaClient}=require('@prisma/client'); const p=new PrismaClient(); p.\$queryRawUnsafe('SELECT 1').then(()=>{console.log('[entrypoint] Database OK'); return p.\$disconnect();}).then(()=>process.exit(0)).catch(async (e)=>{console.error('[entrypoint] DB not ready:', e.message); try{await p.\$disconnect()}catch(_){ } process.exit(1);});" ; do
    i=$((i + 1))
    if [ "$i" -ge 30 ]; then
      echo "[entrypoint] ERROR: Database not reachable after ~60s. Check DATABASE_URL / DB service." >&2
      exit 1
    fi
    sleep 2
  done
fi

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
  echo "[entrypoint] Running prisma migrate deploy..."
  npx prisma migrate deploy
  echo "[entrypoint] Migrations complete."
else
  echo "[entrypoint] Skipping migrations (RUN_MIGRATIONS!=true)."
fi

if [ "${RUN_SEED:-true}" = "true" ]; then
  echo "[entrypoint] Running compiled seed (SEED_ADMIN_* from env)..."
  if [ ! -f dist-seed/prisma/seed.js ]; then
    echo "[entrypoint] ERROR: dist-seed/prisma/seed.js missing — rebuild the image." >&2
    exit 1
  fi
  # Fail hard so Coolify does not serve an API without Super Admin
  node dist-seed/prisma/seed.js
  echo "[entrypoint] Seed complete."
else
  echo "[entrypoint] Skipping seed (RUN_SEED!=true)."
fi

echo "[entrypoint] Starting: $*"
exec "$@"
