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
- **Ajustes:** sin botón ni menú (se probó un botón de ajustes y se quitó). Atajo + `ajustes.json`; hoy solo el modo de la
  URL junto al título (`siempre`/`cambio`/`nunca`, con `Ctrl+Shift+L` o `--url=`).
- **Permisos y popups:** localhost recibe todos los permisos y acepta certificados propios; los sitios externos solo
  los inofensivos. Solo `window.open` con tamaño (`disposition: 'new-window'`) abre un popup real, para OAuth.
- **Menú contextual:** sí, uno mínimo y nativo (copiar, pegar, copiar enlace o imagen, atrás/adelante/recargar,
  inspeccionar). Es la única excepción a «sin menús»: nada de ajustes ni opciones en él.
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
- `pruebas.js` (`bun run prueba`, `SOLO=<regex>` para filtrar) aplica ese método con un servidor http/https local;
  `externo.test` apunta a 127.0.0.1 (`host-resolver-rules`) para probar lo que se trata distinto fuera de localhost.
  En el sandbox: `node_modules/electron/dist/electron pruebas.js` con los flags de arriba.

## Pendiente
- `/tmp/argonauta-<pid>` sobrevive al cierre: Chromium escribe `Local State`/`Preferences` después del `exit` de Node (se limpia al arrancar).

### Faltas y errores
- **Botones laterales del ratón:** usan el evento `app-command` de `BaseWindow`; no se pudo probar en el sandbox
  (no hay forma de simular los botones 8/9).

### Ideas para desarrollo (de más a menos útiles)
1. **Puertos abiertos en la barra de URL:** leer `/proc/net/tcp` y `tcp6` y sugerir los puertos de localhost que escuchan.
2. **Indicador de errores en la barra de título:** cuenta de errores de consola y excepciones (`console-message`),
   opcionalmente respuestas 4xx/5xx (`webRequest.onCompleted`).
3. **Ventana con sesión aislada (`Ctrl+Shift+N`):** partición en memoria también para localhost, para tener dos usuarios a la vez.
4. **Borrar los datos del origen actual (`Ctrl+Shift+Supr`):** cookies, storage, service workers y caché de `localhost:puerto`
   con `ses.clearStorageData({ origin })`.
5. **Control desde la terminal por el socket:** `argo --reload` (recargar las ventanas desde un hook o build) y
   `argo --cdp=9222` (`remote-debugging-port`, para Playwright, Puppeteer o un agente).
6. **Alternar `prefers-color-scheme`** con un atajo (`nativeTheme.themeSource` o emulación de CDP).
7. **Tamaños de ventana fijos:** 375×812 → 768×1024 → 1280×800 → 1440×900, con el tamaño visible unos segundos en la barra.
8. **Captura de pantalla (`Ctrl+Shift+S`)** al portapapeles o a `~/Imágenes`, con `capturePage`.
9. **Simular red lenta o sin conexión** con un atajo (`session.enableNetworkEmulation`), con el estado en la barra.
10. **Ventana siempre encima**, para tenerla junto al editor.
