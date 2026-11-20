#!/usr/bin/env bash
# Block direct (non-proxy) NEW connections to swarm-published ports 3000, 8080, 8081, 9000, 9001.
# Run on each swarm node (180, 181, 182, 183):  bash docker-user-drop.sh [apply|remove|show|install|uninstall]
# - Only 10.1.1.180 (nginx) is allowed. Established connections are not touched (ctstate NEW only).
# - The LOG rules stay first, so every dropped attempt is still logged (prefix DKR-DIRECT:<port>:).
# - apply/remove are not persistent. install adds a systemd unit that re-applies after docker starts.
# Rollback: bash docker-user-drop.sh remove   (removes DROP only, LOG stays) | uninstall (also removes the unit)
# Pre-change iptables-save per node: D:\LMS\.claude\backups\docker-user-drop-20261112\
set -euo pipefail
action="${1:-show}"
PROXY_IP=10.1.1.180
PORTS="3000 8080 8081 9000 9001"
SELF=/usr/local/sbin/docker-user-drop.sh
UNIT=/etc/systemd/system/docker-user-drop.service

log_rule()  { echo "-p tcp -m conntrack --ctstate NEW --ctorigdstport $1 ! -s $PROXY_IP -m limit --limit 30/min --limit-burst 30 -j LOG --log-prefix DKR-DIRECT:$1: --log-level 4"; }
drop_rule() { echo "-p tcp -m conntrack --ctstate NEW --ctorigdstport $1 ! -s $PROXY_IP -j DROP"; }

case "$action" in
  apply)
    for p in $PORTS; do r=$(log_rule $p);  sudo iptables -C DOCKER-USER $r 2>/dev/null || sudo iptables -I DOCKER-USER 1 $r; done
    n=$(sudo iptables -S DOCKER-USER | grep -c -- '-j LOG')
    for p in $PORTS; do r=$(drop_rule $p); sudo iptables -C DOCKER-USER $r 2>/dev/null || sudo iptables -I DOCKER-USER $((n+1)) $r; done ;;
  remove)
    for p in $PORTS; do r=$(drop_rule $p); while sudo iptables -C DOCKER-USER $r 2>/dev/null; do sudo iptables -D DOCKER-USER $r; done; done ;;
  install)
    sudo install -m 0755 "$0" "$SELF"
    sudo tee "$UNIT" >/dev/null <<'EOF'
[Unit]
Description=Drop direct hits on swarm-published ports (allow nginx 10.1.1.180 only)
After=docker.service
PartOf=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/docker-user-drop.sh apply
ExecStop=/usr/local/sbin/docker-user-drop.sh remove

[Install]
WantedBy=multi-user.target docker.service
EOF
    sudo systemctl daemon-reload
    sudo systemctl enable docker-user-drop.service ;;
  uninstall)
    sudo systemctl disable docker-user-drop.service 2>/dev/null || true
    sudo rm -f "$UNIT" "$SELF"; sudo systemctl daemon-reload
    bash "$0" remove ;;
  show) ;;
  *) echo "usage: $0 apply|remove|show|install|uninstall" >&2; exit 2 ;;
esac
sudo iptables -S DOCKER-USER
