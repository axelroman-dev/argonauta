#!/bin/sh
# bun run instalar: genera el RPM y lo instala con dnf. Con la misma versión ya instalada, dnf install no hace nada
# («ya está instalado»): entonces reinstall, para probar cambios sin subir la versión.
set -e
cd "$(dirname "$0")/.."
v=$(node -p 'require("./package.json").version' 2>/dev/null || bun -e 'console.log(require("./package.json").version)')
rpm=dist/argonauta-$v.x86_64.rpm
bunx electron-builder --linux rpm
if [ "$(rpm -q --qf '%{VERSION}' argonauta 2>/dev/null)" = "$v" ]; then sudo dnf reinstall -y "$rpm"
else sudo dnf install -y "$rpm"; fi
# Las versiones anteriores a 3a8eda2 borran /usr/bin/argonauta al actualizarse (su after-remove corre al final)
sudo update-alternatives --install /usr/bin/argonauta argonauta /opt/argonauta/argonauta 100
