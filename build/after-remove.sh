#!/bin/bash
# Reemplaza el after-remove de electron-builder: en una actualización (rpm: $1 = 1; deb: $1 = upgrade) el de la
# versión vieja corre después del after-install de la nueva y borraba /usr/bin/argonauta. Solo al desinstalar.
case "$1" in 1|upgrade) exit 0 ;; esac

if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove 'argonauta' '/opt/argonauta/argonauta'
else
    rm -f '/usr/bin/argonauta'
fi

if [ -f /etc/apparmor.d/argonauta ]; then
  if apparmor_status --enabled > /dev/null 2>&1 && hash apparmor_parser 2>/dev/null; then
    apparmor_parser --remove /etc/apparmor.d/argonauta || true
  fi
  rm -f /etc/apparmor.d/argonauta
fi
