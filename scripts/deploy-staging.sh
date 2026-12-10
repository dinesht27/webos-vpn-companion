#!/bin/sh
# Explicit operator-run staging deployment with a private database restore point.
set -eu
if [ "$#" -ne 2 ] || [ ! -r "$1" ] || [ ! -r "$2" ]; then
  echo 'Usage: deploy-staging.sh CANDIDATE_COMPOSE PREVIOUS_COMPOSE' >&2
  exit 2
fi
candidate=$1
previous=$2
if [ "$(realpath "$candidate")" = "$(realpath "$previous")" ]; then echo 'Candidate and previous configurations must differ.' >&2; exit 2; fi
project=vpn-staging
compose() { config=$1; shift; docker compose --project-name "$project" -f "$config" --profile staging "$@"; }
if ! compose "$candidate" config -q || ! compose "$previous" config -q; then echo 'Configuration validation failed; no deployment was attempted.' >&2; exit 1; fi
for config in "$candidate" "$previous"; do
  images=$(compose "$config" config --images)
  if [ -z "$images" ]; then echo 'No staging images found.' >&2; exit 1; fi
  for image in $images; do
    case "$image" in *@sha256:*) digest=${image##*@sha256:} ;; *) digest= ;; esac
    case "$digest" in ''|*[!0-9a-f]*) echo 'All staging images must use immutable SHA-256 digests.' >&2; exit 1 ;; esac
    if [ "${#digest}" -ne 64 ]; then echo 'All staging images must use immutable SHA-256 digests.' >&2; exit 1; fi
  done
done
# An identical database image prevents restore into an incompatible server version.
candidate_db=$(compose "$candidate" config --format json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);process.stdout.write(j.services?.postgres?.image||"")})')
previous_db=$(compose "$previous" config --format json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);process.stdout.write(j.services?.postgres?.image||"")})')
if [ -z "$candidate_db" ] || [ "$candidate_db" != "$previous_db" ]; then echo 'Candidate and previous database images must match for safe restore.' >&2; exit 1; fi
rollback_dir=${VPN_ROLLBACK_DIRECTORY:-/var/lib/vpn-staging/rollback}
umask 077
mkdir -p "$rollback_dir"
chmod 700 "$rollback_dir"
backup=$(mktemp "$rollback_dir/predeploy.XXXXXXXX.dump")
chmod 600 "$backup"
if ! compose "$previous" exec -T postgres pg_dump -U vpn_service -d vpn_service --format=custom > "$backup" || [ ! -s "$backup" ]; then
  rm -f "$backup"; echo 'Database rollback snapshot failed; no deployment was attempted.' >&2; exit 1
fi
rollback() {
  echo 'Candidate deployment failed; restoring database snapshot before previous services.' >&2
  if ! compose "$candidate" stop control-api gateway-agent caddy; then
    echo "Could not stop candidate renewers; leave gateway blocked and preserve snapshot: $backup" >&2
    return 1
  fi
  # Local nftables leases are capped at 30 seconds; with renewers stopped, let the kernel lease expire.
  sleep 31
  if ! compose "$previous" exec -T postgres dropdb --if-exists -U vpn_service vpn_service ||
     ! compose "$previous" exec -T postgres createdb -U vpn_service vpn_service ||
     ! compose "$previous" exec -T postgres pg_restore --exit-on-error --no-owner -U vpn_service -d vpn_service < "$backup"; then
    echo "Database restore failed; keep gateway traffic blocked and preserve snapshot: $backup" >&2
    return 1
  fi
  if ! compose "$previous" up -d --wait --wait-timeout 60 --remove-orphans; then
    echo "Previous services failed after database restore; keep gateway traffic blocked. Snapshot: $backup" >&2
    return 1
  fi
  rm -f "$backup"
  echo 'Previous application and database state restored; verify health and routing.' >&2
}
trap 'rollback || true; exit 1' INT TERM
if compose "$candidate" up -d --wait --wait-timeout 60 --remove-orphans; then
  trap - INT TERM
  rm -f "$backup"
  exit 0
fi
rollback || exit 1
exit 1
