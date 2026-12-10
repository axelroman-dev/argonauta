# argonauta: contexto para agentes

Navegador minimalista para Linux con Electron 45, inspirado en tinyweb.so. Todo el código está en `main.js`;
las funciones y los atajos se documentan en `README.md`. Se usa sobre todo para desarrollo en localhost.

## Convenciones
- Responder en español.
- Todo con **bun**: `bun install`, `bun start <url>`, `bun link` (instala `argonauta` y `argo`), `bun run dist` (AppImage).
- Commits sin atribución a Claude/Codex/Anthropic.
- Mantener un solo `main.js` y ninguna dependencia además de Electron.

## Decisiones tomadas (no volver a discutir)
- **Inicio sin URL:** `argo` abre una ventana en blanco con la barra de URL y lo último del historial de localhost
  (antes abría `localhost:3000`). Si hay un dueño del perfil de localhost, la ventana se abre en ese proceso, para
  que al navegar a localhost use el perfil persistente.
- **Sin pestañas:** Ctrl+N abre otra ventana en blanco y el gestor de ventanas hace el resto.
- **Alias `argo`:** se descartó `ar` porque choca con binutils, y se probó `arg`.
- **Perfiles:** los sitios externos usan un perfil temporal (`/tmp/argonauta-<pid>`, se borra al salir y se limpian
  los restos al arrancar). Localhost usa uno persistente en `~/.config/argonauta/localhost`, que solo un proceso a la vez
  puede usar (pid en `argonauta.pid`, que se valida con `/proc/<pid>/cmdline`). Si una segunda instancia arranca con localhost,
  le pasa la URL al dueño por el socket `argonauta.sock` y sale. `--temp` lo desactiva.
  Las sesiones temporales (sitios externos, ventanas aisladas) están en disco dentro de `/tmp/argonauta-<pid>` y no en
  memoria: Electron no carga extensiones en sesiones en memoria. Las vistas internas usan la partición en memoria `vistas`.
- **Perfiles con nombre** (`--perfil=nombre`, en `~/.config/argonauta/perfiles/`): excepción a «lo externo es temporal»,
  para staging o paneles. Mismo mecanismo de dueño único y socket que localhost (`claim()`).
- **Extensiones:** antes no había; ahora `argo --instalar react|vue|redux|<id>` las descarga de la Web Store (CRX
  desempaquetado a mano, sin dependencias) en `~/.config/argonauta/extensiones/`, y se cargan en todas las sesiones.
  Sus service workers arrancan con la primera navegación: `loadInto` hace una de calentamiento y las páginas esperan
  (`ready()`), para que el hook de React DevTools esté desde la primera carga. Gestor con `Ctrl+Shift+K` o la pieza de
  la barra (pedido explícitamente, como la llave de credenciales: es un editor de datos, no una pantalla de ajustes);
  aplica los cambios en caliente y guarda las desactivadas en `ajustes.json`. Sin botones de cada extensión ni popups.
- **Ícono:** la vela del Argo (`build/icon.svg`, elegida entre tres propuestas; antes una órbita). `argo --escritorio`
  instala el `.desktop` y el ícono en `~/.local/share`: en Wayland el ícono de la ventana sale del `.desktop`
  (app_id `argonauta`), no de la opción `icon` de la ventana, que solo usa X11.
- **Mocks y CORS:** `mocks.json` por host (como `usuarios.json`), respondido por CDP (`Fetch`) solo en las URLs que
  coinciden. `Ctrl+Shift+X` vuelve a crear la vista con `webSecurity: false`, solo en localhost, y se reactiva al salir.
- **Sin extensión de KeePassXC:** Electron no implementa *native messaging*. La alternativa es Auto-Type con
  `--ozone-platform=x11`.
- **Separado de la terminal:** `argo` se separa por defecto; `--fg` lo deja en primer plano con los mensajes.
- **AppImage:** el `.desktop` no lleva `--no-sandbox` (`appImage.executableArgs: []`); el `AppRun` de electron-builder
  lo agrega solo si `unshare -Ur true` falla (Ubuntu 24.04). Probado en Fedora: arranca con el sandbox activo.
- **Credenciales de prueba:** `usuarios.json` por host; desplegable en los login (mundo aislado 1001) y manejador con
  la llave de la barra. Es un editor de datos, no una pantalla de ajustes: la regla de no tener ajustes con GUI sigue en pie.
- **Ajustes:** sin botón ni menú (se probó un botón de ajustes y se quitó). Atajo + `ajustes.json`: el modo de la
  URL junto al título (`siempre`/`cambio`/`nunca`, con `Ctrl+Shift+L` o `--url=`) y la última ventana (`ventana`,
  se guarda al cerrar). `savePrefs` relee el archivo antes de escribir, por si otro proceso lo cambió.
- **Permisos y popups:** localhost recibe todos los permisos y acepta certificados propios; los sitios externos solo
  los inofensivos. Solo `window.open` con tamaño (`disposition: 'new-window'`) abre un popup real, para OAuth.
- **Menú contextual:** sí, uno mínimo y nativo (copiar, pegar, copiar enlace o imagen, atrás/adelante/recargar,
  inspeccionar). Es la única excepción a «sin menús»: nada de ajustes ni opciones en él.
- **Para desarrollar (hecho):** historial de localhost en la barra de URL, estado HTTP y errores de consola en la
  barra, ventana aislada, borrar datos del origen, `--reload` y `--cdp`, esquema de color, tamaños fijos con
  móvil/tablet, captura, red simulada, URL de red, siempre encima y tamaño de ventana recordado. Los estados se ven como chips en la barra de título y los
  avisos (`note()`) duran 3 s.
- **Sin detección de puertos:** se probó listar los puertos en escucha (de `/proc`) en la barra de URL y se quitó:
  salía más ruido (bases de datos, servicios del sistema, Docker sin nombre) que ayuda. En su lugar, historial.
- **Historial solo de localhost** y solo con el perfil persistente; los sitios externos siguen sin dejar rastro.
- **Red simulada y móvil/tablet por CDP** (`webContents.debugger`, por ventana): `session.enableNetworkEmulation` no tiene efecto en
  Electron 45 (probado: ni `offline` ni la latencia). El debugger convive con las DevTools abiertas.
- **Portapapeles:** en Electron 45 es asíncrono (`readText`/`writeText` devuelven promesas; imágenes con `ClipboardItem`).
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
