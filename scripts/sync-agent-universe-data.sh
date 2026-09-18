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
set -uo pipefail

HOST=10.1.1.183
DEST_CLAUDE=/home/netka/agent-universe-data/lms-claude
DEST_CODEX=/home/netka/agent-universe-data/lms-codex
SRC_CLAUDE="D:/LMS/.claude"
SRC_CODEX="D:/LMS/.codex"

SSH="ssh -o BatchMode=yes -o ConnectTimeout=8 netka@$HOST"
SCP="scp -o BatchMode=yes -o ConnectTimeout=8 -q"

log() { echo "[$(date '+%F %T')] $*"; }

if [ ! -d "$SRC_CLAUDE" ]; then
  log "!!! SYNC SKIPPED: $SRC_CLAUDE not found"
  exit 1
fi

# Clear the destination with sudo (uid 1001, owned by the container's
# runtime user from the previous sync's chown) -- doing this as plain
# netka silently failed to delete anything on a second run and was
# masked by `set -uo pipefail` not covering this line's own exit code.
$SSH "sudo mkdir -p $DEST_CLAUDE && sudo find $DEST_CLAUDE -mindepth 1 -delete && sudo chown netka:netka $DEST_CLAUDE" || { log "!!! SYNC FAILED: could not clear destination"; exit 1; }

$SCP "$SRC_CLAUDE/agent-log.json" "netka@$HOST:$DEST_CLAUDE/agent-log.json"
$SCP "$SRC_CLAUDE/agent-status.json" "netka@$HOST:$DEST_CLAUDE/agent-status.json"
$SCP -r "$SRC_CLAUDE/agent-tasks" "netka@$HOST:$DEST_CLAUDE/"
$SCP -r "$SRC_CLAUDE/agents" "netka@$HOST:$DEST_CLAUDE/"
$SSH "sudo chown -R 1001:1001 $DEST_CLAUDE"

if [ -d "$SRC_CODEX/agents" ]; then
  $SSH "sudo mkdir -p $DEST_CODEX && sudo find $DEST_CODEX -mindepth 1 -delete && sudo chown netka:netka $DEST_CODEX"
  $SCP -r "$SRC_CODEX/agents" "netka@$HOST:$DEST_CODEX/"
  $SSH "sudo chown -R 1001:1001 $DEST_CODEX"
fi

log "Sync completed -> $HOST (agent-log.json, agent-status.json, agent-tasks/, agents/ only)"
