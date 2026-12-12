#!/usr/bin/env bash
# Bingoor: build and start the Docker containers on the VPS.
#
#   bash /opt/bingoor-src/deploy/docker-deploy.sh
#
# GitHub Actions runs this (through deploy/ci-entry.sh) on every push to main;
# it can also be run by hand. The checkout in $SRC must already be at the
# commit to deploy.
#
# New images are built while the old containers keep serving, so a failed
# build changes nothing. After the switch each app must answer 200; if one
# does not, the previous images are started again.
#
# The first run also moves the site off pm2: it copies the API's .env and
# uploads folder from the pm2 install, stops the pm2 apps only once the new
# images are built, and removes them from pm2 once the containers are healthy
# (or starts them again if not).

set -euo pipefail

# ----------------------------------------------------------------------------
# CONFIG - everything server-specific; each can be overridden from the environment.
# ----------------------------------------------------------------------------

SRC="${SRC_DIR:-/opt/bingoor-src}"
export BINGOOR_ENV_DIR="${BINGOOR_ENV_DIR:-/opt/bingoor-env}"
export BINGOOR_DATA_DIR="${BINGOOR_DATA_DIR:-/opt/bingoor-data}"
LEGACY="${LEGACY_DIR:-/opt/bingoor}"   # the old pm2 install, read on the first run
LOG_DIR="${LOG_DIR:-/var/log/bingoor-deploy}"
# aaPanel's reverse-proxy caches. Its global proxy.conf caches every proxied
# site in /www/server/nginx/proxy_cache_dir; a cached page asks for the old
# build's CSS/JS files, so they are emptied after every deploy (the sites also
# turn that cache off, see deploy/README.md).
PROXY_CACHE_DIRS="${PROXY_CACHE_DIRS:-/www/server/nginx/proxy_cache_dir /www/wwwroot/bingoor.com/proxy_cache_dir /www/wwwroot/admin.bingoor.com/proxy_cache_dir /www/wwwroot/api.bingoor.com/proxy_cache_dir}"

SERVICES=(api web admin)
PM2_APPS=(bingoor-api bingoor-web bingoor-admin)
HEALTH_URLS=(http://127.0.0.1:5000/health http://127.0.0.1:3000 http://127.0.0.1:5173)
# While this file exists the website (bingoor.com) stays switched off, deploys
# included; the API and admin panel keep running. See "web-stop" below.
WEB_OFF="$BINGOOR_DATA_DIR/web-off"
# While this file exists everything (API, website, admin) stays switched off,
# deploys included, until "all-start". MongoDB and the data are not touched.
ALL_OFF="$BINGOOR_DATA_DIR/all-off"

# ----------------------------------------------------------------------------

mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/deploy-$(date +%Y%m%d-%H%M%S).log"

say() { printf '\n==> %s\n' "$*"; }
fail() {
  printf '\nDeploy stopped: %s\nFull log: %s\n' "$*" "$LOG"
  tail -30 "$LOG" 2>/dev/null || true
  exit 1
}

# One deploy at a time: a second push while one is running waits for it.
exec 9>/var/lock/bingoor-deploy.lock
flock 9
# Anything this script starts that outlives it (nginx after the restart
# below, the pm2 daemon) would inherit fd 9 and hold the lock forever, so the
# next deploy would wait on it. Those commands always run with fd 9 closed.
pm2() { command pm2 "$@" 9>&-; }

cd "$SRC"

# The app APKs: the "Build APKs" workflow pushes them to the apk-builds branch;
# they are copied to $BINGOOR_DATA_DIR/downloads, which the API serves at
# /downloads. Only a file big enough to be an APK replaces the current one.
publish_apks() {
  local dl="$BINGOOR_DATA_DIR/downloads" n=0 f
  mkdir -p "$dl"
  if ! git -C "$SRC" fetch -q origin apk-builds 2>/dev/null; then
    echo "   no apk-builds branch yet"
    return 0
  fi
  for f in $(git -C "$SRC" ls-tree --name-only FETCH_HEAD | grep -E '^bingoor-[a-z]+\.apk$' || true); do
    git -C "$SRC" show "FETCH_HEAD:$f" > "$dl/.$f.tmp"
    if [ "$(stat -c %s "$dl/.$f.tmp")" -lt 1000000 ]; then
      rm -f "$dl/.$f.tmp"; echo "   skipped $f (too small to be an APK)"; continue
    fi
    mv -f "$dl/.$f.tmp" "$dl/$f"
    n=$((n + 1))
  done
  echo "   published $n APK(s) to $dl"
}

healthy() {
  local url code
  for url in "${HEALTH_URLS[@]}"; do
    code=000
    for _ in 1 2 3 4 5 6 7 8; do
      code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$url" || true)
      [ "$code" = 200 ] && break
      sleep 5
    done
    printf '   %-32s %s\n' "$url" "$code"
    [ "$code" = 200 ] || return 1
  done
}

clear_proxy_cache() {
  local d
  for d in $PROXY_CACHE_DIRS; do
    [ -d "$d" ] && find "$d" -mindepth 1 -delete
  done
  # A reload keeps nginx's in-memory cache index, which went on serving the old
  # gzip copy of the homepage; only a full restart drops it.
  if [ -x /etc/init.d/nginx ]; then
    /etc/init.d/nginx restart >>"$LOG" 2>&1 9>&- || true
  elif command -v systemctl >/dev/null 2>&1; then
    systemctl restart nginx >>"$LOG" 2>&1 9>&- || true
  fi
}

# The APK workflow connects with the same key and asks only for this (ssh ... apks):
# no rebuild, no restart.
case "${SSH_ORIGINAL_COMMAND:-}" in
  apks)
    say "Publishing the app APKs"
    publish_apks
    exit 0
    ;;
  web-stop)
    # Switch the website off until "web-start". API and admin are not touched.
    say "Switching the website off"
    mkdir -p "$BINGOOR_DATA_DIR"
    date > "$WEB_OFF"
    docker compose stop web >>"$LOG" 2>&1 || fail "could not stop the website container"
    clear_proxy_cache
    code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' http://127.0.0.1:3000 || true)
    echo "   website on port 3000 answers: $code (000 = off)"
    say "Website is off. API and admin keep running."
    exit 0
    ;;
  all-stop)
    say "Switching everything off (API, website, admin)"
    mkdir -p "$BINGOOR_DATA_DIR"
    date > "$ALL_OFF"
    docker compose stop >>"$LOG" 2>&1 || fail "could not stop the containers"
    clear_proxy_cache
    for url in "${HEALTH_URLS[@]}"; do
      printf '   %-32s %s\n' "$url" "$(curl -s -o /dev/null -m 10 -w '%{http_code}' "$url" || true) (000 = off)"
    done
    say "Everything is off. The database and uploads are kept."
    exit 0
    ;;
  all-start)
    say "Switching everything back on"
    rm -f "$ALL_OFF"
    up=(api web admin)
    urls=("${HEALTH_URLS[@]}")
    if [ -f "$WEB_OFF" ]; then
      up=(api admin)
      urls=(http://127.0.0.1:5000/health http://127.0.0.1:5173)
      echo "   the website stays off (web-stop is still set)"
    fi
    docker compose up -d --no-build "${up[@]}" >>"$LOG" 2>&1 || fail "could not start the containers"
    HEALTH_URLS=("${urls[@]}")
    healthy || fail "an app did not come back"
    clear_proxy_cache
    say "Everything is on again."
    exit 0
    ;;
  web-start)
    [ -f "$ALL_OFF" ] && fail "everything is switched off; run all-start instead"
    say "Switching the website back on"
    rm -f "$WEB_OFF"
    docker compose up -d --no-build web >>"$LOG" 2>&1 || fail "could not start the website container"
    code=000
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
      code=$(curl -s -o /dev/null -m 10 -w '%{http_code}' http://127.0.0.1:3000 || true)
      [ "$code" = 200 ] && break
      sleep 5
    done
    echo "   website on port 3000 answers: $code"
    [ "$code" = 200 ] || fail "the website did not come back"
    clear_proxy_cache
    say "Website is on again."
    exit 0
    ;;
esac

# While everything is switched off, a push changes nothing on the server.
if [ -f "$ALL_OFF" ]; then
  say "Everything is switched off (all-stop); nothing deployed. Run all-start to switch it back on."
  exit 0
fi

# A normal deploy leaves a switched-off website off.
if [ -f "$WEB_OFF" ]; then
  SERVICES=(api admin)
  HEALTH_URLS=(http://127.0.0.1:5000/health http://127.0.0.1:5173)
  echo "   the website is switched off (web-stop); deploying the API and admin only"
fi

echo "Bingoor deploy started $(date). Log: $LOG"
echo "   code: $(git log -1 --format='%h %s')"

export BACKEND_DIR=./bingoor-backend WEB_DIR=./bingoor-web ADMIN_DIR=./bingoor-admin

# Server-only files, carried over from the pm2 install the first time.
mkdir -p "$BINGOOR_ENV_DIR" "$BINGOOR_DATA_DIR/uploads" "$BINGOOR_DATA_DIR/downloads"
chmod 700 "$BINGOOR_ENV_DIR"
if [ ! -f "$BINGOOR_ENV_DIR/backend.env" ] && [ -f "$LEGACY/bingoor-backend/.env" ]; then
  cp -a "$LEGACY/bingoor-backend/.env" "$BINGOOR_ENV_DIR/backend.env"
  echo "   copied the API .env from $LEGACY"
fi
[ -f "$BINGOOR_ENV_DIR/backend.env" ] || fail "$BINGOOR_ENV_DIR/backend.env is missing"
if [ -d "$LEGACY/bingoor-backend/uploads" ]; then
  cp -an "$LEGACY/bingoor-backend/uploads/." "$BINGOOR_DATA_DIR/uploads/"
fi


say "Building images (live sites keep running)"
HAD_PREV=0
for s in "${SERVICES[@]}"; do
  if docker image inspect "bingoor-$s:latest" >/dev/null 2>&1; then
    docker tag "bingoor-$s:latest" "bingoor-$s:prev"
    HAD_PREV=1
  fi
done
docker compose build "${SERVICES[@]}" >>"$LOG" 2>&1 || fail "image build failed; nothing was changed"

# pm2 holds the same ports; free them only now that the build has passed.
ON_PM2=0
if command -v pm2 >/dev/null 2>&1 && pm2 describe "${PM2_APPS[0]}" >/dev/null 2>&1; then
  ON_PM2=1
  say "Stopping the pm2 apps"
  pm2 stop "${PM2_APPS[@]}" >>"$LOG" 2>&1 || true
fi

say "Starting containers"
docker compose up -d --remove-orphans "${SERVICES[@]}" >>"$LOG" 2>&1 || true

say "Checking the apps"
sleep 5
if ! healthy; then
  if [ "$HAD_PREV" = 1 ]; then
    say "A site did not come back - starting the previous images"
    for s in "${SERVICES[@]}"; do
      docker image inspect "bingoor-$s:prev" >/dev/null 2>&1 && docker tag "bingoor-$s:prev" "bingoor-$s:latest"
    done
    docker compose up -d --no-build --force-recreate "${SERVICES[@]}" >>"$LOG" 2>&1 || true
  elif [ "$ON_PM2" = 1 ]; then
    say "A site did not come back - going back to pm2"
    docker compose down >>"$LOG" 2>&1 || true
    pm2 restart "${PM2_APPS[@]}" >>"$LOG" 2>&1 || true
  fi
  docker compose logs --tail=40 >>"$LOG" 2>&1 || true
  fail "new version was unhealthy and has been rolled back"
fi

if [ "$ON_PM2" = 1 ]; then
  say "Removing the old pm2 apps (Docker runs the site now)"
  pm2 delete "${PM2_APPS[@]}" >>"$LOG" 2>&1 || true
  pm2 save --force >>"$LOG" 2>&1 || true
fi

say "Clearing the proxy caches"
clear_proxy_cache

say "Publishing the app APKs"
publish_apks || true

docker image prune -f >>"$LOG" 2>&1 || true
say "Done. Live on $(git log -1 --format=%h)."
