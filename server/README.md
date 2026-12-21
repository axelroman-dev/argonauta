# argonauta-server

[Español](README.es.md)

Self-hosted sync for [argonauta](https://github.com/axelroman-dev/argonauta), without a git repo: you sign in with an email and
a password. Bookmarks, mocks, blocked URLs, settings, credentials and extra headers travel encrypted.

## Install

With [compose.yml](compose.yml):

```sh
docker compose up -d
docker compose logs                                              # the invite code for the first account
docker compose exec argonauta-server argonauta-admin invite      # a code for another account
```

It listens on `127.0.0.1:8787`: put a proxy with HTTPS in front. With Caddy, `sync.example.com { reverse_proxy 127.0.0.1:8787 }`.
**HTTPS only:** argonauta doesn't accept `http://`, and the server rejects what doesn't arrive over HTTPS (except from the same
machine, for testing). The proxy has to send `X-Forwarded-Proto`: Caddy and Traefik do; in nginx, `proxy_set_header
X-Forwarded-Proto $scheme;` and `proxy_set_header X-Forwarded-For $remote_addr;`. Without a proxy, use `TLS_CERT` and `TLS_KEY`.

In argonauta: **Settings › Sync › argonauta server › Create account**, with the invite code. Or from the terminal:

```sh
argo --sync https://sync.example.com --cuenta=me@example.com --invitacion=CODE   # create the account
argo --sync https://sync.example.com --cuenta=me@example.com                     # on another machine
argo --sync https://sync.example.com --cuenta=me@example.com --recuperar         # forgot the password
```

**Save the recovery code** shown when you create the account: without it, a forgotten password means losing the server's copy
(the data on your machines stays). Recovering sets a new password and code, and signs out your other devices.
If you know your password, change it in Settings › Sync › "Account and devices": your devices stay signed in, and the code still works.

**A certificate from your own authority** (a homelab CA) works if the system trusts it.

## What the server sees

Your email, the name of each device, when it syncs and the size of the copy. Not its contents, nor the names of your profiles.
The encryption key is derived from your password in the browser (scrypt) and never sent; the server gets a different value to
check that it's you. Use a long password: whoever gets hold of the database can try to guess it.

## Administration

**Web panel:** put `ADMIN_PASSWORD` (12 characters or more) in an `.env` file next to `compose.yml` ([example](.env.example)), run `docker compose up -d` and open
`https://your-domain/admin`. It creates invites, shows accounts with their devices and stored versions, signs devices out, restores
and deletes. Without that variable it doesn't exist. If you only administer from home, also block `/admin` in the proxy for the outside.

**Terminal:** `docker compose exec argonauta-server argonauta-admin` lists the commands: accounts, devices (and signing one out), stored
versions and restoring one. It keeps the last 30 versions, plus the last one of each day for 30 days.

Backup, safe while it runs:

```sh
docker compose exec argonauta-server argonauta-admin backup /data/backup.db
docker compose cp argonauta-server:/data/backup.db .
```

| Variable | Default | |
| --- | --- | --- |
| `PORT` | `8787` | |
| `DATA` | `/data` | Folder of the database |
| `TRUST_PROXY` | | `1` behind a proxy: takes the IP (for the attempt limit) and the protocol from `X-Forwarded-*`. Don't expose the port directly then |
| `ADMIN_PASSWORD` | | Turns on the panel, on `/admin` |
| `TLS_CERT`, `TLS_KEY` | | PEM files, to serve HTTPS without a proxy |

Without Docker: `bun install && bun run build && bun start` (`build` is for the panel, made with Svelte; `bun run dev` reloads it as you edit). Tests: `bun test`.
