#!/usr/bin/env bash
set -e

SERVICE="monitor-to-tv.service"

if systemctl --user is-active --quiet "$SERVICE"; then
  systemctl --user stop "$SERVICE"
  notify-send -i video-display "Monitor-to-TV" "Serviço desligado." 2>/dev/null || true
else
  systemctl --user start "$SERVICE"
  IP=$(hostname -I | awk '{print $1}')
  notify-send -i video-display "Monitor-to-TV" "Serviço ligado! Controle: http://${IP:-localhost}:3456/remote" 2>/dev/null || true
fi
