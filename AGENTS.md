# argonauta: contexto para agentes

Navegador minimalista para Linux con Electron 45, inspirado en tinyweb.so. Todo el código está en `main.js`;
las funciones y los atajos se documentan en `README.md`. Se usa sobre todo para desarrollo en localhost.

## Convenciones
- Responder en español.
- Todo con **bun**: `bun install`, `bun start <url>`, `bun link` (instala `argonauta` y `argo`), `bun run dist` (AppImage).
- Commits sin atribución a Claude/Codex/Anthropic.
- Mantener un solo `main.js` y ninguna dependencia además de Electron.

## Decisiones tomadas (no volver a discutir)
- **Sin pestañas:** Ctrl+N abre otra ventana en blanco y el gestor de ventanas hace el resto.
- **Alias `argo`:** se descartó `ar` porque choca con binutils, y se probó `arg`.
- **Perfiles:** los sitios externos usan un perfil temporal (`/tmp/argonauta-<pid>`, se borra al salir y se limpian
  los restos al arrancar). Localhost usa uno persistente en `~/.config/argonauta/localhost`, que solo un proceso a la vez
  puede usar (pid en `argonauta.pid`, que se valida con `/proc/<pid>/cmdline`). Si una segunda instancia arranca con localhost,
  le pasa la URL al dueño por el socket `argonauta.sock` y sale. `--temp` lo desactiva.
- **Sin extensión de KeePassXC:** Electron no implementa *native messaging*. La alternativa es Auto-Type con
  `--ozone-platform=x11`.
- **Separado de la terminal:** `argo` se separa por defecto; `--fg` lo deja en primer plano con los mensajes.
- **AppImage:** el `.desktop` no lleva `--no-sandbox` (`appImage.executableArgs: []`); el `AppRun` de electron-builder
  lo agrega solo si `unshare -Ur true` falla (Ubuntu 24.04). Probado en Fedora: arranca con el sandbox activo.
- **Credenciales de prueba:** `usuarios.json` por host; desplegable en los login (mundo aislado 1001) y manejador con
  la llave de la barra. Es un editor de datos, no una pantalla de ajustes: la regla de no tener ajustes con GUI sigue en pie.
- **Ajustes:** se acepta un menú mínimo (botón de la barra de título, `Menu.popup` nativo) solo para opciones de
  visualización, guardadas en `ajustes.json`. Hoy: modo de la URL en la barra (`nunca`/`cambio`/`siempre`). Nada de pantallas de ajustes.
- **Errores de carga:** página de error propia; Ctrl+R reintenta la URL original. Sin reintento automático: se probó
  (cada 2 s en localhost) y se quitó, el usuario prefiere recargar a mano.

## Arquitectura
- `BaseWindow` con varias `WebContentsView`: barra de título (32 px), página, ayuda (F1) y barra de URL flotante.
- Las vistas internas son `data:` URLs (con `charset=utf-8`) y avisan a main con `console.log('arg:…')`:
  no hay preload ni IPC.
- Si una ventana en blanco navega a localhost, `mount()` vuelve a crear la vista de la página con el perfil persistente.
- Bun no admite `return` en el nivel superior: el código de Electron va dentro de `function argonauta()`.
- Hay que cerrar a mano las vistas de una `BaseWindow` en `closed`, porque no se cierran solas.

## Pruebas
- En el sandbox de Claude, Electron solo arranca con `--no-sandbox --no-zygote --disable-gpu --in-process-gpu`.
- Método: un script que hace `require('./main.js')`, simula teclas con `sendInputEvent`, captura con `capturePage`
  y redirige `appData` a un directorio temporal para no tocar `~/.config`.
- Para buscar procesos no usar `pgrep -f` con la ruta del proyecto: también encuentra al propio shell.

## Pendiente
- `/tmp/argonauta-<pid>` sobrevive al cierre: Chromium escribe `Local State`/`Preferences` después del `exit` de Node (se limpia al arrancar).
