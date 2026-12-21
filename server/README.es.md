# argonauta-server

[English](README.md)

El sync de [argonauta](https://github.com/axelroman-dev/argonauta) en tu propio servidor, sin un repo de git: entras con correo y
contraseña. Los marcadores, mocks, URLs bloqueadas, ajustes, credenciales y encabezados extra viajan cifrados.

## Instalar

Con [compose.yml](compose.yml):

```sh
docker compose up -d
docker compose logs                                              # la invitación para la primera cuenta
docker compose exec argonauta-server argonauta-admin invite      # una invitación para otra cuenta
```

Escucha en `127.0.0.1:8787`: pon delante un proxy con HTTPS. Con Caddy, `sync.example.com { reverse_proxy 127.0.0.1:8787 }`.
**Solo por HTTPS:** argonauta no acepta `http://`, y el servidor rechaza lo que no llegue por HTTPS (salvo desde la misma máquina,
para probar). El proxy tiene que mandar `X-Forwarded-Proto`: Caddy y Traefik lo hacen; en nginx, `proxy_set_header
X-Forwarded-Proto $scheme;` y `proxy_set_header X-Forwarded-For $remote_addr;`. Sin proxy, usa `TLS_CERT` y `TLS_KEY`.

En argonauta: **Ajustes › Sincronización › Servidor de argonauta › Crear cuenta**, con la invitación. O por la terminal:

```sh
argo --sync https://sync.example.com --cuenta=yo@example.com --invitacion=CODIGO   # crea la cuenta
argo --sync https://sync.example.com --cuenta=yo@example.com                       # en otra máquina
argo --sync https://sync.example.com --cuenta=yo@example.com --recuperar           # olvidé la contraseña
```

**Guarda el código de recuperación** que sale al crear la cuenta: sin él, olvidar la contraseña es perder la copia del servidor
(los datos de tus máquinas siguen). Recuperar pone contraseña y código nuevos, y cierra la sesión de tus otros equipos.
Si la sabes, cámbiala en Ajustes › Sincronización › «Cuenta y equipos»: tus equipos siguen dentro y el código sigue valiendo.

**Un certificado de tu propia autoridad** (la CA de un homelab) sirve si el sistema confía en ella.

## Qué ve el servidor

Tu correo, el nombre de cada equipo, cuándo sincroniza y cuánto pesa la copia. No su contenido, ni los nombres de tus perfiles.
La clave sale de tu contraseña en el navegador (scrypt) y nunca se envía; el servidor recibe otro valor para comprobar que
eres tú. Usa una contraseña larga: quien consiga la base de datos puede intentar adivinarla.

## Administración

**Panel web:** pon `ADMIN_PASSWORD` (12 caracteres o más) en un archivo `.env` junto a `compose.yml` ([ejemplo](.env.example)), ejecuta `docker compose up -d` y abre
`https://tu-dominio/admin`. Crea invitaciones, muestra las cuentas con sus equipos y versiones guardadas, cierra sesiones, restaura
y borra. Sin esa variable, no existe. Si solo administras desde casa, bloquea además `/admin` en el proxy para lo que venga de afuera.

**Terminal:** `docker compose exec argonauta-server argonauta-admin` muestra los comandos: cuentas, equipos (y cerrar la sesión de uno),
versiones guardadas y restaurar una. Guarda las últimas 30 versiones, y además la última de cada día durante 30 días.

Copia de seguridad, sin detenerlo:

```sh
docker compose exec argonauta-server argonauta-admin backup /data/backup.db
docker compose cp argonauta-server:/data/backup.db .
```

| Variable | Por defecto | |
| --- | --- | --- |
| `PORT` | `8787` | |
| `DATA` | `/data` | La carpeta de la base de datos |
| `TRUST_PROXY` | | `1` detrás de un proxy: toma la IP (para el límite de intentos) y el protocolo de `X-Forwarded-*`. No expongas entonces el puerto directamente |
| `ADMIN_PASSWORD` | | Enciende el panel, en `/admin` |
| `TLS_CERT`, `TLS_KEY` | | Archivos PEM, para servir HTTPS sin un proxy |

Sin Docker: `bun install && bun run build && bun start` (`build` es para el panel, hecho con Svelte; `bun run dev` lo recarga al editarlo). Pruebas: `bun test`.
