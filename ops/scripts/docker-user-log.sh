#!/usr/bin/env bash
# LOG-only observation of direct hits on swarm-published ports (3000, 8080, 8081, 9000, 9001).
# Run on each swarm node (180, 181, 182, 183) as a sudo user:  bash docker-user-log.sh [apply|remove|show]
# - Nothing is dropped. Packets are only logged (kernel log prefix DKR-DIRECT:<port>:), max 30/min per port.
# - 10.1.1.180 (nginx) is excluded, so every log line is a client that bypassed the proxy.
# - Not persistent: the rules vanish on reboot. That is intended for a 3-7 day observation window.
# Read the result with:  sudo journalctl -k --since "-7d" | grep DKR-DIRECT | grep -o "SRC=[0-9.]* .*DPT=[0-9]*" | sort | uniq -c | sort -rn
# Rollback: bash docker-user-log.sh remove   (a pre-change `iptables-save` is in D:\LMS\.claude\backups\docker-user-log-20261105\)
set -euo pipefail
action="${1:-show}"
PROXY_IP=10.1.1.180
for p in 3000 8080 8081 9000 9001; do
  rule="-p tcp -m conntrack --ctstate NEW --ctorigdstport $p ! -s $PROXY_IP -m limit --limit 30/min --limit-burst 30 -j LOG --log-prefix DKR-DIRECT:$p: --log-level 4"
  case "$action" in
    apply)  sudo iptables -C DOCKER-USER $rule 2>/dev/null || sudo iptables -I DOCKER-USER 1 $rule ;;
    remove) while sudo iptables -C DOCKER-USER $rule 2>/dev/null; do sudo iptables -D DOCKER-USER $rule; done ;;
  esac
done
sudo iptables -S DOCKER-USER
