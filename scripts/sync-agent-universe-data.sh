#!/bin/bash
# Pushes ONLY the 4 items the Agent Universe dashboard actually reads
# (see D:\agent-universe\lib\server\lms-source.ts: agent-log.json,
# agent-status.json, agent-tasks/, agents/*.md) from this Windows
# machine's D:\LMS\.claude, plus D:\LMS\.codex\agents (role TOML defs),
# to nks-lms-ops (.183), where the dashboard container reads them via
# bind mount. Push instead of a live SMB mount because network routing
# only works Windows -> .183, not the reverse (confirmed via tracepath:
# every hop past .183's gateway got "no reply" -- an asymmetric
# firewall/routing gap between the two subnets that only the
# organization's network team can fix).
#
# Deliberately NOT a full-tree mirror. This used to `find -delete` +
# recopy the ENTIRE .claude/.codex trees, which silently landed
# settings.local.json (containing internal host topology, secret file
# PATHS, and detailed operational history -- not raw credential values,
# but still real internal detail that shouldn't sit on another host)
# plus backups/, autopilot/, skills/, agent-monitor/ on nks-lms-ops with
# no one having asked for any of that. Caught 2026-09-18 by a peer
# session noticing the extra files; cleaned up and this script narrowed
# to a real allowlist so it can't recur.
#
# 2026-10-09: rewritten after the dashboard sat on 2-day-old data ("agents
# stuck"). Every remote call now has a hard timeout + ssh keepalive, so a
# dead link fails fast instead of hanging the scheduled run. The upload is
# one tar stream into a staging dir, swapped into place only after it fully
# arrived -- the old wipe-then-scp-per-file left the dashboard empty or
# half-filled whenever a copy died midway. The swap keeps the destination
# directory itself (it is a bind-mount source; replacing the dir would leave
# the container on the deleted inode). Each success writes
# _sync-meta.json (syncedAt) next to the data so staleness is visible.
set -uo pipefail

HOST=10.1.1.183
DEST_CLAUDE=/home/netka/agent-universe-data/lms-claude
DEST_CODEX=/home/netka/agent-universe-data/lms-codex
SRC_CLAUDE="D:/LMS/.claude"
SRC_CODEX="D:/LMS/.codex"
REMOTE_TIMEOUT=180

SSH_OPTS="-o BatchMode=yes -o ConnectTimeout=10 -o ServerAliveInterval=10 -o ServerAliveCountMax=3"

log() { echo "[$(date '+%F %T')] $*"; }

# push <src_dir> <dest_dir> <item>...  -- tar the items, stream, swap in.
push() {
  local src="$1" dest="$2"; shift 2
  local stage="$dest.incoming"
  local meta
  meta="{\"syncedAt\":\"$(date -u +%FT%TZ)\",\"source\":\"$(hostname)\"}"
  # The remote side only swaps if tar extraction succeeded (set -e), so a
  # broken stream leaves the previous data untouched.
  tar -C "$src" -cf - "$@" | timeout "$REMOTE_TIMEOUT" ssh $SSH_OPTS "netka@$HOST" "set -e
    sudo rm -rf '$stage'; sudo mkdir -p '$stage'
    sudo tar --no-same-owner -xf - -C '$stage'
    echo '$meta' | sudo tee '$stage/_sync-meta.json' >/dev/null
    sudo mkdir -p '$dest'
    sudo find '$dest' -mindepth 1 -delete
    sudo mv '$stage'/* '$dest'/
    sudo rm -rf '$stage'
    sudo chown -R 1001:1001 '$dest'"
}

if [ ! -d "$SRC_CLAUDE" ]; then
  log "!!! SYNC SKIPPED: $SRC_CLAUDE not found"
  exit 1
fi

push "$SRC_CLAUDE" "$DEST_CLAUDE" agent-log.json agent-status.json agent-tasks agents \
  || { log "!!! SYNC FAILED: .claude push (exit $?) -- dashboard keeps previous data"; exit 1; }

if [ -d "$SRC_CODEX/agents" ]; then
  push "$SRC_CODEX" "$DEST_CODEX" agents \
    || { log "!!! SYNC FAILED: .codex push (exit $?)"; exit 1; }
fi

log "Sync completed -> $HOST (agent-log.json, agent-status.json, agent-tasks/, agents/ only)"
