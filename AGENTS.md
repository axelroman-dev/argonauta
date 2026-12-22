# argonauta: contexto para agentes

Navegador minimalista para Linux con Electron 45, inspirado en tinyweb.so. `main.js` es la entrada y el resto está en
`src/` (ver Arquitectura); las funciones y los atajos se documentan en `README.md`. Se usa sobre todo para desarrollo en localhost.

## Convenciones
- Responder en español.
- Todo con **bun**: `bun install`, `bun start <url>`, `bun link` (instala `argonauta` y `argo`), `bun run dist` (AppImage).
- Commits sin atribución a Claude/Codex/Anthropic.
- Ninguna dependencia además de Electron (ni en `src/`: CommonJS con `require`, sin compilar).

## Decisiones tomadas (no volver a discutir)
- **Inicio sin URL:** `argo` abre una ventana en blanco con la barra de URL (antes abría `localhost:3000`). Desde
  diciembre de 2026 (pedido del usuario: ver comandos y marcadores, lo esencial), el **inicio** (`barra.html` con
  `inicio`) lleva arriba la pastilla del perfil de la ventana (también el principal, con la casa, o «Ventana aislada»;
  clic: `Ctrl+Alt+P`), debajo cuatro botones con su atajo (comandos, marcadores, historial, ajustes; «Otro perfil» se
  quitó: lo hace la pastilla) y las tarjetas de marcadores. **El historial ya no sale al abrirla**: con un clic en la
  barra, ↓ o al escribir, y por encima de lo demás (no lo mueve). Si hay un dueño del perfil de localhost, la ventana se abre en ese proceso, para
  que al navegar a localhost use el perfil persistente.
- **Pestañas, opcionales** (21 de diciembre de 2026, se las pidieron al usuario; `pestanas.js` + `pestanas.html`): **apagadas por defecto** (`ajustes.json` → `pestanas`, de la máquina; Ajustes › Apariencia, la
  bienvenida, o `Ctrl+T`, que las ofrece). **Sus opciones** (mismo día, pedido del usuario: «así parece un navegador normal»; hoy en Ajustes › Apariencia, `pest` en `ajustes.json`, de la máquina): tres estilos,
  **arriba**, **una sola barra** (recomendada: las pestañas van en `titulo.html` de la que está a la vista, `me.tira()`, sin la vista de la tira; la activa es `#t` con la URL, las demás chips; el perfil, a la izquierda de todas) y **abajo**; y como Chrome por defecto: nuevas junto a la actual, al cerrar la de al lado, ✕ siempre, ancho fijo, sin preguntar. El estilo cambia ya las abiertas (`aplicar()`). «Al costado» quedó para después, si alguien lo pide.  La pastilla del perfil (o «Aislada») va en la tira, a la izquierda de todas y fija; las pestañas no llevan color (pedidos suyos). Una pestaña **es una ventana entera** (el cierre de `open()`, su `me` en `wins`, su barra y sus herramientas) en un `View` de una `BaseWindow` compartida (`Marco`): su `win` es una `Pestana`,
  que responde a lo mismo que una `BaseWindow`. Así `ventana.js` no se partió y todo vale igual en los dos modos; a cambio, una pestaña gasta parecido a una ventana. **Al usar algo nuevo de `win`**, agregarlo en `Pestana`; en los
  diálogos y menús de Electron, `real(win)` (`comun.js`). El ajuste vale para lo que se abra desde entonces. `Ctrl+N`, Shift+clic, otro perfil y las aisladas: otra ventana (cada una de un solo perfil o sesión, `clave`); lo demás, pestaña
  (`target=_blank` junto a la suya; rueda y Ctrl+clic, detrás: `fondo`). `Ctrl+1…9` es el lugar (`me.nDe(x)`), sin números en la barra. Cerrar la ventana pide permiso pestaña por pestaña (`Marco.cerrar`, `se-queda`) y guarda todas para la próxima vez.
  La página de un `window.open` se cree a la vista aunque su `View` esté oculto: `esconder()`.
- **Sin pestañas (por defecto):** Ctrl+N abre otra ventana en blanco (en el perfil de la ventana: antes, siempre el principal) y el gestor de ventanas hace el resto. Ctrl+Alt+N, el clic con
  la rueda, Ctrl+clic y Shift+clic en un enlace (`background-tab` o `new-window` sin tamaño) abren otra ventana con el
  mismo perfil. `target=_blank` y `window.open` sin tamaño también (antes iban a la misma ventana; se cambió por los
  reportes de Jasper de un proyecto Java, que abren un POST con `target=_blank`): la ventana nueva adopta la página
  que creó Chromium (`createWindow` → `open(…, { adopt })`), así conserva el POST, `window.opener` y el nombre.
  Las que decidió la página (`disposition: 'foreground-tab'`) reciben `parent` (el `me` de la madre): chip «↖ título» (no en una pestaña: queda junto a la suya; 21 de diciembre de 2026, pedido del usuario)
  y orden en árbol (`tree()`) en `Ctrl+Tab` y en la paleta, con sangría. Las del usuario (rueda, Ctrl/Shift+clic) no. Los usuarios pidieron pestañas (diciembre de 2026, sobre
  todo en Windows): primero se probó un selector de ventanas (`Ctrl+Tab`, «Ir a» en la paleta) antes de rehacer la
  ventana para tener pestañas. Una ventana sin página (`idle()`) no cierra la barra de URL, para no dejar un hueco negro.
  **Números de ventana** (diciembre de 2026): cada una tiene el más bajo libre del proceso (`me.n`), y se ve solo con
  más de una: en el título del sistema (`2 · título`, para la barra de tareas y el Alt+Tab), en la barra de título
  (`#nu`) y en «Ir a» de la paleta, con su atajo. `Ctrl+1…9` va a esa ventana (por `i.code`, no por el carácter).
  Cada proceso numera las suyas: se aceptó que dos procesos tengan una «1» antes que coordinarlos por el socket.
  **Visor de ventanas** (`Ctrl+Tab`, diciembre de 2026, `cambiar.js` + `cambiar.html`; antes, la siguiente en orden de
  árbol): grid elegido frente a una lista, en orden de **uso reciente** (`me.used`, al tomar el foco o al ir con
  `me.focus()`). Miniaturas en `me.thumb` (JPEG de 320 px: al terminar de cargar, al perder el foco y al abrir el visor).
  **Mientras Ctrl está apretado** (20 de diciembre de 2026, pedido del usuario; el 18 había pedido que quedara abierto al soltar, y no le convenció): un toque rápido
  vuelve a la anterior sin que se vea; a los 250 ms (`T.ESPERA`) aparece el grid, con las teclas escritas abajo (`#pie`): flechas (↑ y ↓ cambian de fila: la vista
  avisa sus columnas, `arg:cambiar-cols`) o Tab eligen, **soltar Ctrl va** a la elegida y Esc cancela. El número de la barra se
  enciende (invertido: fondo blanco; azul no le gustó) en la ventana con el foco (`.foco #nu`). **Sin `preventDefault`** en el `before-input-event` del visor:
  si main consume un `keyDown`, Chromium descarta los `keyUp` hasta la próxima tecla, y el Ctrl que se suelta no llegaba.
  La paleta sigue en árbol («Ir a»), y sus comandos de ventana siguiente/anterior van directo, sin el visor.
  **El foco al cambiar** (18 de diciembre de 2026): ocultar una vista con el foco no se lo pasa a otra, y al volver a esa
  ventana quedaba en la barra de título o en nada (había que hacer clic). `go()` llama a `rest()` antes de irse, y el
  evento `focus` de la ventana lo repone si nada de adentro lo tiene.
- **Modo incógnito = ventana aislada** (20 de diciembre de 2026, el usuario preguntó si agregar uno): no hay un modo aparte, para no
  tener tres conceptos (aislada, `--temp`, incógnito). La aislada (`Ctrl+Shift+N`, el atajo de Chrome) es el incógnito: además de
  no dejar historial ni reabrirse, no ofrece guardar el login (`login.js`), no guarda favicons (`iconos.js`, `privada`) y su sesión
  se borra al cerrar la última ventana que la usa (no al salir). `--temp` es lo mismo para todo el proceso. Las extensiones sí
  cargan (React DevTools). Cada aislada tiene su sesión: más aislado que Chrome, donde las de incógnito comparten una.
  **Se ve** (mismo día, pedido del usuario: el chip «Ventana aislada» de la segunda fila no se identificaba fácil): en la barra de
  título, en el lugar de la pastilla del perfil, una «Aislada» morada con sombrero y anteojos (`apariencia.iso()`, fuera de `ICONOS`
  para que ningún perfil la elija), borde punteado y ⓘ, y la línea de abajo morada y continua (a rayas hasta el 21 de diciembre de 2026: no le gustó al usuario); también en el visor de `Ctrl+Tab` y en el
  inicio. Su clic (`arg:iso:<x>`) abre una tarjeta con qué es (`info.aislada()`, en la vista de ⓘ, como la del candado).
- **Alias `argo`:** se descartó `ar` porque choca con binutils, y se probó `arg`.
- **Sesiones de los sitios externos** (18 de diciembre de 2026, pedido del usuario: perdía su login de Google al cerrar): se recuerdan
  **por defecto** en el perfil principal, la misma sesión que localhost (`persist()` en `comun.js`). Se apaga en Ajustes › General (`externos: false`,
  de la máquina): borra cookies y datos de esos sitios (`olvidarExternos`, también al salir) y vuelven a ser temporales. Lo que
  dicen otras notas de «lo externo es temporal» es de antes. Sus cookies de sesión no se alargan (solo las de localhost) ni se ofrecen guardar sus claves.
- **Perfiles:** lo temporal (ventanas aisladas, `--temp`, archivos) va en `/tmp/argonauta-<pid>` (se borra al salir y se limpian
  los restos al arrancar). El principal, en `~/.config/argonauta/localhost`, que solo un proceso a la vez
  puede usar (pid en `argonauta.pid`, que se valida con `/proc/<pid>/cmdline`). Si una segunda instancia arranca con localhost,
  le pasa la URL al dueño por el socket `argonauta.sock` y sale. `--temp` lo desactiva.
  Las sesiones temporales (sitios externos, ventanas aisladas) están en disco dentro de `/tmp/argonauta-<pid>` y no en
  memoria: Electron no carga extensiones en sesiones en memoria. Las vistas internas usan la partición en memoria `vistas`.
- **Cookies de sesión de localhost:** Chromium las borra al cerrar (y con ellas el login de muchos backends). Al salir
  (`before-quit`, retenido hasta 2 s) `keepSessionCookies` las vuelve a guardar con 30 días de caducidad. Solo en el
  perfil de localhost: el usuario pidió que los perfiles con nombre sigan como Chrome.
- **Perfiles con nombre** (`--perfil=nombre`, en `~/.config/argonauta/perfiles/`): excepción a «lo externo es temporal»,
  para staging o paneles. Mismo mecanismo de dueño único y socket que localhost (`claim()`). Desde diciembre de 2026,
  **como los de Firefox**: cada uno tiene sus datos (marcadores, mocks, bloqueos, credenciales, encabezados, sesiones
  guardadas, nombres de puertos y «Nunca en este sitio») en `perfiles/<n>/config` (`comun.datos`); el principal
  (localhost y lo temporal) los sigue teniendo en `DIR`. Sin herencia entre perfiles (aislamiento, y dos proyectos
  usan el mismo puerto). **Globales**: la interfaz, los avisos y las extensiones. Cada módulo de datos es una fábrica
  (`porPerfil(make)`: exporta el principal y `de(perfil)`); la ventana usa los de `P` (su perfil si es la dueña, si no
  el principal) y se lo pasa al panel (`x.P`) y a `red.watch`. Los encabezados se aplican por sesión según su perfil;
  `headersFor(u)` sin perfil junta los de todos (para ocultarlos en el reporte). **Los nombres de perfil (y de repo del sync) no empiezan con punto** (`/^[\w-][\w.-]*$/` en `perfiles.js`, `comun.js`, `sync.js` y `navegador.js`): «..» era `~/.config/argonauta` (revisión de seguridad del 21 de diciembre de 2026: un `.argonauta-perfil` de un repo ajeno podía pedirlo, y borrarlo habría borrado toda la configuración). «principal» es un nombre reservado
  (`--perfil=principal`: el principal, ignorando el archivo). **`.argonauta-perfil`** (`perfilDeArgs` en `comun.js`): sin
  `--perfil` ni `--temp`, el de ese archivo en la carpeta desde donde se corrió argo (`OWD` o `cwd`) o la más cercana
  de arriba; la primera línea con algo (`#` comenta). Desde el `.desktop` la carpeta es `HOME`.
  `Ctrl+Alt+P`: la paleta en modo `perfil` (escribir un nombre lo crea); `abrirEn()` usa el socket si otro proceso
  es el dueño. El historial también es de cada uno.
  **Apariencia** (`apariencia.js`, elección del usuario: set de 16 íconos propios en SVG frente a emoji o la inicial;
  8 colores): `apariencia: { color, icono }` en el ajustes.json del perfil (viaja con el sync), con uno por defecto
  sacado del nombre. En la barra, **pastilla + línea** de su color (`#pf`, `#pl` en `titulo.html`; reemplazó al chip
  morado «Perfil «x»»; clic: Ajustes › Perfiles); también en el visor de `Ctrl+Tab` (`me.perfil()`). El principal no
  se marca (casa gris solo en las tarjetas). **Ajustes › Perfiles** (`ajustes-perfiles.html`): tarjetas que se arrastran para ordenarlas
  (`ordenPerfiles`, de la máquina; también el principal, y el orden de `Ctrl+Alt+P`), no tabla (el
  usuario no quería un formulario): «Abrir» a la vista y lo demás en un menú `⋯` (editar nombre, color e ícono;
  sincronizar con; borrar, no si este proceso ya lo abrió: se suelta al reiniciar); «+ Nuevo perfil» abre el editor en
  la tarjeta. Los repos van aparte, en **Ajustes › Sincronización** (`ajustes-sync.html`, sección `sync`), para no
  mezclar perfiles y sync.
- **Extensiones:** antes no había; ahora `argo --instalar react|vue|redux|<id>` las descarga de la Web Store (CRX
  desempaquetado a mano, sin dependencias) en `~/.config/argonauta/extensiones/`, y se cargan en todas las sesiones.
  Sus service workers arrancan con la primera navegación: `loadInto` hace una de calentamiento y las páginas esperan
  (`ready()`), para que el hook de React DevTools esté desde la primera carga. Gestor en Ajustes › Extensiones
  (`Ctrl+Shift+K`); aplica los cambios en caliente y guarda las desactivadas en `ajustes.json`. Sin botones de cada extensión ni popups.
  **Catálogo y botón** (21 de diciembre de 2026, pedido del usuario): un **catálogo propio** de las probadas (`CATALOGO` en `crx.js`: React, Vue,
  Redux, Svelte, Solid, Preact, MobX, Apollo, axe; todas paneles de DevTools), no toda la tienda: Electron solo implementa parte de la API y casi
  todas las demás se rompen (probado el mismo día: Angular DevTools, Ember y Bitwarden se caen al arrancar, por `webNavigation` o `contextMenus`; Dark
  Reader, Wappalyzer y ColorZilla viven en su ventanita, que Electron no tiene). Por id queda como avanzado, con el aviso. **Antes de sumar una al
  catálogo, cargarla en Electron y ver que su service worker arranca.** El botón de la pieza (`ext` en `barra.js`, visible por default, a la derecha
  junto a descargas) abre Ajustes › Extensiones.
- **Ícono:** la vela del Argo (`build/icon.svg`, elegida entre tres propuestas; antes una órbita). `argo --escritorio`
  instala el `.desktop` y el ícono en `~/.local/share`: en Wayland el ícono de la ventana sale del `.desktop`
  (app_id `argonauta`), no de la opción `icon` de la ventana, que solo usa X11.
- **Mocks y CORS:** `mocks.json` por host (como `usuarios.json`), respondido por CDP (`Fetch`) solo en las URLs que
  coinciden. `Ctrl+Shift+X` vuelve a crear la vista con `webSecurity: false`, solo en localhost, y se reactiva al salir.
  **Ruta lenta** (18 de diciembre de 2026): una regla de mocks con `real: true`, no un archivo ni una sección aparte: la petición va
  al servidor (`Fetch.continueRequest`) `retraso` ms más tarde, y el preflight enseguida. Con su propio chip.
- **La página no responde** (mismo día, `colgada.js`): un vigilante propio, porque el evento `unresponsive` de Electron no llegó
  con una página bloqueada 14 s (probado). Tras un clic, una tecla, recargar o navegar, la página tiene 6 s para contestar a
  `mainFrame.executeJavaScript` (`webContents` esperaría a que termine de cargar). «Recargar» usa `forcefullyCrashRenderer` y recarga
  en `render-process-gone`: una recarga normal se queda esperando. No avisa con un diálogo abierto (`-run-dialog`, interno de
  Electron), al imprimir ni con las DevTools abiertas (un breakpoint).
- **La tarjeta que pregunta** (18 de diciembre de 2026, pedido del usuario: los chips de la segunda fila pasaban desapercibidos; `dialogo.js` +
  `dialogo.html`): los permisos y «¿guardar la clave?», arriba al centro de la página, sin bloquearla ni tomar el foco (`focusOnNavigation:
  false`: una vista nueva lo toma al cargar) y sin atender clics en los primeros 400 ms. También `alert` y `confirm` (se reemplaza `-run-dialog`, interno
  de Electron) y `prompt` (Electron no lo tiene: `dialogo-pagina.js`, un preload con `sendSync`), que sí oscurecen la página y toman el foco.
  «¿Salir sin guardar?» y los de cerrar siguen siendo del sistema (Electron decide el `beforeunload` de forma síncrona); los popups de OAuth, también.
- **Compartir pantalla** (mismo día, `compartir.js`): `setDisplayMediaRequestHandler` en `guard()`. En Wayland, `getSources` abre el
  portal, que ya es el selector; en X11 y Windows, tarjeta propia. Permitido también en sitios externos (elige el usuario cada vez);
  la cámara y el micrófono se preguntan. Las pruebas reemplazan las fuentes: el portal y la captura reales, a mano.
- **Sin extensión de KeePassXC:** Electron no implementa *native messaging*. La alternativa es Auto-Type con
  `--ozone-platform=x11`, o el gestor de contraseñas integrado (abajo), cuando llegue KeePassXC.
- **Gestores de contraseñas** (21 de diciembre de 2026, pedido del usuario: Bitwarden o KeePassXC «sin que choque con las credenciales»;
  `gestores.js`, Ajustes › Contraseñas, sección `contrasenas`): integrados en argonauta, no por extensión (ver arriba). Sus claves van **en el mismo
  desplegable de los login** (`selector.js`), en su propio grupo debajo de las de prueba («De prueba»): un solo lugar, sin mezclar los datos. Nunca se
  guardan en argonauta ni viajan con el sync; se piden al enfocar un login (el desplegable avisa `arg:login:buscar` una vez, `__arg.buscado`) o con
  `Ctrl+U`, y la página recibe solo nombre y usuario (las claves quedan en `ofrecidos`, en main). Lo rellenado desde un gestor no se ofrece guardar
  (`usadoGestor`, `login.js`). **Bitwarden**: su CLI con `bw serve` (rechaza las peticiones con Origin: una página no llega); si no responde y `bw`
  está instalado, argonauta lo arranca y lo cierra al salir (`ARGONAUTA_BW` en las pruebas: se usa un servidor falso). Lo busca también en
  `~/.bun/bin`, `~/.local/bin`, npm y volta (desde el menú de aplicaciones el PATH no las trae), y si es un script de Node (bun, npm) lo corre con
  `process.execPath` y `ELECTRON_RUN_AS_NODE` (el `node` de fnm o nvm solo existe en la terminal; probado con el `bw` del usuario). `bw login`, una vez en la
  terminal; desbloquear, con la contraseña maestra en la tarjeta de `dialogo.js` (modo `clave`, `dlg.clave()`), desde el desplegable o los ajustes.
  `ajustes.json` → `gestores: { bitwarden: { on, puerto } }`, de la máquina y **de cada perfil** (22 de diciembre de 2026, pedido del usuario: encendido en el principal no lo enciende en los demás; `gestores.de(P).gestor('bitwarden')`; las aisladas, el del perfil desde el que se abren: `PG` en `ventana.js`). `bw` es uno: en el mismo puerto comparten cuenta y desbloqueo. **KeePassXC, pendiente** (ver Pendiente).
  **Bitwarden al 100 %** (mismo día, pedido del usuario: el OTP, las passkeys y «una ventana como la extensión oficial»):
  - **OTP** (`totp.js`, RFC 6238, otpauth:// y Steam, probado con los vectores del RFC): el desplegable reconoce los campos de código (`codigo()` en
    `selector.js`) y pide `arg:otp:buscar` en cada foco (los códigos cambian; main lo confirma con `__arg.otpPide`); main calcula y manda solo los códigos
    (`ponerOtps`), y al elegir recalcula y rellena (`fillOtp`, también las cajitas de a un dígito).
  - **La bóveda** (`boveda.js` + `boveda.html`, botón `bov` del escudo, solo con Bitwarden encendido, `Ctrl+Shift+Y` como la extensión): una tarjeta como
    `descargas.html`, todo por `bw serve` (`gestores.js`: `lista`, `item`, `crear`, `editar`, `borrar`, `generar`, carpetas). Editar parte del ítem que hay
    (no se pierden passkeys ni campos que el editor no muestra). Copiar va por main y una clave se borra del portapapeles a los 60 s (asíncrono en Electron 45).
  - **Clic derecho** (pedido del usuario: «como la extensión»): submenú «Bitwarden» en el menú contextual (`bwMenu` en `ventana.js`; `menu.js` lo espera
    hasta 2 s): rellenar (`__arg.rellenarAqui`), copiar usuario, clave o código, generar (se escribe con `insertText` si el clic fue en un campo) y la bóveda.
    Es la única excepción a «nada de opciones en el menú contextual», como en los navegadores con la extensión.
  - **Guardar**: con Bitwarden encendido, «¿Guardar el inicio de sesión?» pregunta también fuera de localhost (no en las aisladas ni con `--temp`) y ofrece
    «Guardar en Bitwarden» o «Actualizar» (mismo usuario, otra clave); «En Credenciales» solo donde siempre (`login.js`, `dialogo.js`).
  - **Passkeys** (`passkeys.js` + el preload `passkeys-pagina.js`, en todas las sesiones): reemplaza `navigator.credentials.get/create` en el mundo de la
    página; main elige en la tarjeta (`dlg.elegir()`) y firma (ES256) o crea el par, lo guarda en la cuenta del sitio o en una nueva (formato de Bitwarden:
    GUID, PKCS#8 en base64url, `userHandle` en base64url) y devuelve la atestación «none» (CBOR a mano). Solo el marco principal; el origen sale de
    `senderFrame`; el rpId, su dominio o un padre. Contador en 0 (como las sincronizadas). `mediation: 'conditional'` queda esperando hasta que la página la
    cancele e `isConditionalMediationAvailable` da `false`. Sin passkeys para el sitio, sigue lo de Electron.
- **Separado de la terminal:** `argo` se separa por defecto; `--fg` lo deja en primer plano con los mensajes.
- **AppImage:** el `.desktop` no lleva `--no-sandbox` (`appImage.executableArgs: []`); el `AppRun` de electron-builder
  lo agrega solo si `unshare -Ur true` falla (Ubuntu 24.04). Probado en Fedora: arranca con el sandbox activo.
- **Sesiones guardadas** (`Ctrl+Alt+U`, `sesiones.js`, `sesiones.json` con 600): cookies del origen (con HttpOnly) y
  los dos storages y, desde el 21 de diciembre de 2026, IndexedDB (`indexeddb.js`: vacía y llena los almacenes en vez de borrar la base, que esperaría a las conexiones de la página), por `host:puerto`. La interfaz es la paleta en modo `ses` (`open(lista, { nuevo, reemplazar })`):
  se eligió frente a una vista nueva. Administrarlas (renombrar, borrar, usar) va en Ajustes › Sesiones, que recibe un
  resumen (`summary()`) sin los valores de las cookies.
- **Reabrir ventana** (`Ctrl+Shift+T`, como en Chrome; la CPU lenta pasó a `Ctrl+Shift+C`): `closedWins` guarda las
  últimas 10 (URL, perfil, `navigationHistory.getAllEntries()`); se reabren con `navigationHistory.restore`. No las
  aisladas (su sesión se borró) ni las en blanco.
- **Nombre por puerto** (el inspector de la URL, la paleta o un clic en su marca verde): `ajustes.json` → `nombres: { "localhost:5173": "Panel" }`; la paleta en
  modo `nombre` para escribirlo.
- **Ventanas de la última vez** (`ventanas.js`, 600): al salir todas o, si se cierran de a una, la última (`quitting` evita que pise a
  todas). El dueño del perfil principal las guarda en `ventanas.json`, y **las de cada perfil con nombre van además a sus datos**, sea cual sea el proceso
  (18 de diciembre de 2026: lo cerrado con `--perfil` no se guardaba y se ofrecía lo viejo del principal). Un perfil ofrece las suyas; el principal, las más
  recientes. `devolver()` abre cada una en su perfil, o se la pasa a quien lo tiene; nunca en otro. El botón del inicio está **apagado por defecto** (pedido
  del usuario; `restaurar` en `ajustes.json`, de la máquina), salvo tras reiniciar o actualizar (`reinicio`); `Ctrl+Shift+T` en blanco y la paleta siguen. **Seguir donde lo dejaste** (21 de diciembre de 2026, se lo pidieron al usuario: «como los navegadores»): tercera opción de General › Al abrir argonauta (`restaurar: 'seguir'`; `true` es ofrecer): la primera ventana en blanco del proceso (`ask`, sin URL) llama a `restoreLast()` sola.
- **¿Guardar el inicio de sesión?** (diciembre de 2026, `guardar.js`): un vigilante en el mundo aislado 1001 captura
  usuario y clave al enviar (submit, clic en un botón o Enter; no con dos claves: registro) y avisa `arg:enviado` **sin
  la clave** (main la lee del mundo aislado: así no aparece en la consola). Pregunta si el formulario desaparece en
  ~6 s (el login funcionó), como chips de la segunda fila (`asking`): «Guardar» (usuarios.json),
  «No», «Nunca en este sitio» (`noGuardar`). **La sesión ya no se ofrece ahí** (18 de diciembre de 2026, pedido del usuario: con la
  clave ya guardada seguía preguntando siempre); solo con `Ctrl+Alt+U`. Solo localhost y perfiles
  con nombre (elección del usuario: los externos no, por la clave en texto plano).
- **Bienvenida** (diciembre de 2026, `bienvenida.html`, vista `wel`): la primera vez (`ajustes.firstRun`: no había
  `ajustes.json`, o solo lo creó el sync), en la primera ventana; cinco pasos (qué es, atajos, lo que avisa y revisa al desarrollar, «Tus máquinas»: perfiles y
  conectar un repo del sync, configuración de un clic). Al cerrarla anota `bienvenida: <versión>` (`ajustes.vista`: la
  de las novedades si es mayor, así no vuelven a salir antes de sacar la versión). **Novedades** (`load({ novedades })`,
  una sola tarjeta, `#nov`): una vez, si la anotada es menor que `NOVEDADES` en `ajustes.js` (subirla al cambiar la
  tarjeta); también en la paleta. `pruebas.js` y `capturas.js` crean `ajustes.json` antes para que no aparezca.
- **Autocompletar los campos** (18 de diciembre de 2026, lo pidió un usuario: «como el de Edge»; `campos.js`): Electron no trae el de
  Chromium. `autocompletar()` corre en el mundo aislado 1001, como `selector.js`; los valores no pasan por la consola (`arg:campos` y main
  vacía la cola). Solo con una sesión persistente (localhost o perfil con nombre), en `campos.json` (600, junto al historial o en los
  datos del perfil), sin sync. Guarda solo lo que escribió el usuario (`isTrusted`) y al enviar: submit, un botón común o Enter.
  Nada viene elegido (Enter envía el formulario); en un login con Credenciales, el primer foco es del otro desplegable (`__arg.ofrecido`) y al escribir o
  con otro clic pasa a este (pedido del usuario: entrar con otro usuario que ya escribió). Dentro de un `<dialog>` se
  agrega ahí (lo de afuera no recibe clics). Encendido por defecto; `ajustes.json` → `campos: false`, de la máquina.
  **Ajustes › Autocompletado** (sección `campos`, pedido del usuario: ver qué hay guardado): por sitio y campo, con buscador; borrar un valor, campo, sitio o todo.
- **Credenciales de prueba:** `usuarios.json` por host; desplegable en los login (mundo aislado 1001) (**la página también escribe en la consola**: `arg:login` solo rellena si el desplegable lo pidió, `__arg.pedido` en el mundo aislado, y su teclado exige `isTrusted`; revisión de seguridad del 21 de diciembre de 2026: una página podía hacerse rellenar las credenciales y leerlas) y editor en
  Ajustes › Credenciales (`Ctrl+Shift+U`).
- **Ajustes:** al principio, sin interfaz (se probó un botón y se quitó). En diciembre de 2026 el usuario cambió de
  idea: con credenciales, extensiones, mocks y bloqueos, hacía falta un lugar. Panel con `Ctrl+,` o el botón de la
  barra (un engranaje desde el 18 de diciembre de 2026; antes, dos deslizadores; reemplaza a la llave y a la pieza), con secciones General, Credenciales, Sesiones, Extensiones, Mocks
  y URLs bloqueadas (después se sumaron Historial, Marcadores y, al final, Acerca de: versión, autor y repo
  sacados de `package.json` (`homepage`), con el ícono; sus enlaces se abren en el navegador del sistema, solo los del repo). Es una vista superpuesta, no una ventana: cada sección es una `WebContentsView` aparte, creada al
  abrirla (`secView`), con el marco común (`marco.html`) alrededor. Los datos siguen en los JSON de siempre. **No van
  al panel** las simulaciones de cada ventana (red, CPU, región, móvil, CORS, esquema): son estados, con atajo y chip.
  `ajustes.json`: el modo de la URL (`siempre`/`cambio`/`nunca`, también `Ctrl+Shift+L` o `--url=`), la última ventana
  (`ventana`, al cerrar) y las extensiones desactivadas. `ajustes.save()` relee el archivo antes de escribir.
- **Permisos y popups:** localhost recibe todos los permisos y acepta certificados propios (solo si la página de arriba también es localhost: un iframe de localhost dentro de otro sitio pregunta o se niega como ese sitio; revisión de seguridad del 21 de diciembre de 2026); los sitios externos,
  los inofensivos. **La cámara, el micrófono, la ubicación, las notificaciones y leer el portapapeles se preguntan** (18 de diciembre de
  2026, pedido del usuario; `permisos.js`; antes se negaban): con la tarjeta de `dialogo.js`, solo con https, por origen (un marco de otro
  sitio, aparte). Valen en esa sesión; en un perfil con nombre, lo permitido va a su `ajustes.json` (`permisos`, sin sync) y lo negado
  no. ⓘ los lista, cada uno con Preguntar, Permitir o Bloquear (mismo día, pedido del usuario; antes, un botón que los olvidaba todos): lo
  bloqueado ahí sí se guarda en un perfil con nombre (`!camara`). Electron no tiene «preguntar», solo sí o no, y eso rompía Google Meet (el usuario lo vio: con un «granted» y los
  dispositivos sin nombre, decía que no había y no pedía nada): `permisos-pagina.js`, un preload de las páginas https, contesta
  `prompt`/`default` sin decidir y avisa el cambio. Es la excepción a «sin preload ni IPC», que sigue para las vistas internas.
  **Bloqueador de ventanas** (21 de diciembre de 2026, revisión de seguridad: Electron no trae el de Chrome y una página abría todas las que quisiera): fuera de localhost, cada ventana que abre la página necesita un clic o una tecla en los últimos 5 s (`input-event`) y lo gasta; si no, toast con «Abrirla» (solo GET).
  Solo `window.open` con tamaño (`disposition: 'new-window'` con `features`) abre un popup real de
  Electron, para OAuth; lo demás, una ventana de argonauta (ver «Sin pestañas»).
- **Paleta de comandos** (`Ctrl+Shift+P`, `paleta.html`): para no tener que recordar ~35 atajos. Se eligió frente a
  mover la ayuda de F1 a los ajustes con un buscador: la paleta ejecuta, y muestra el atajo para aprenderlo. Los
  comandos están en `CMDS` (ventana.js), **por categoría** (diciembre de 2026, pedido del usuario: Navegar, Ventanas,
  Perfiles y sesiones, Desarrollo, Simular, Capturas, Vista, Ajustes, Ayuda); al agregar un atajo, sumarlo ahí también, en
  la suya. Sin buscar se ven con títulos: las ventanas abiertas, «Recientes» (los 5 últimos usados) y las categorías; al
  buscar, una lista sola por coincidencia con la categoría al lado.
- **DevTools dentro de la ventana** (diciembre de 2026; antes, siempre aparte): `setDevToolsWebContents` en una
  `WebContentsView` propia, en la sesión de la página (así aparecen los paneles de React DevTools y otras extensiones,
  probado), que ocupa **todo** el área, acoplada (`mode: right/bottom/left`) como en Chrome; la página va encima, en el
  hueco que el frontend pide con `setInspectedPageBounds`. Con vistas propias Electron no aplica esos mensajes: se
  interceptan envolviendo `DevToolsAPI.sendMessageToEmbedder` del frontend (`HOOK`): el hueco, `setIsDocked(false)`
  (su «undock»: se pasan a otra ventana) y `closeWindow` (su ✕). Así su menú de lado, `Ctrl+Shift+D` y su divisor
  funcionan, y el lado se guarda en `ajustes.json` (`devtools.lado`). Se descartó primero un divisor propio con
  `mode: 'undocked'`: Electron abría además una ventana vacía y el menú de lado de las DevTools lo rompía.
  Las flotantes se abren con `mode: 'undocked'` (con `detach` su menú no ofrece volver a acoplarlas) y con el mismo
  gancho: su pedido de acoplarse no llega a Electron; argonauta las cierra y las abre dentro, en el último lado
  acoplado (`devtools.acoplado`). Cerrarlas dentro del evento de las propias DevTools tumba a Electron: `setTimeout`.
  `isDevToolsOpened()` da `false` con las de dentro: el estado es `dtv`. Con las DevTools abiertas la página deja de
  ser el índice 1 (están debajo de ella).
- **Menú contextual:** sí, uno mínimo y nativo (copiar, pegar, copiar o guardar enlace o imagen, atrás/adelante/recargar,
  inspeccionar). Es la única excepción a «sin menús»: nada de ajustes ni opciones en él. También es nativo el del clic
  derecho en el botón de recargar (recargar o sin caché, `reloadMenu`).
- **Para desarrollar (hecho):** historial de localhost en la barra de URL, estado HTTP y errores de consola en la
  barra, ventana aislada, borrar datos del origen, `--reload` y `--cdp`, esquema de color, tamaños fijos con
  móvil/tablet, captura, red simulada, URL de red, siempre encima y tamaño de ventana recordado. Los estados se ven como chips y los
  avisos son **toasts** (diciembre de 2026, pedido del usuario; antes, un texto amarillo en la barra de título): abajo a
  la derecha de la página, hasta 3, en una vista (`toast.html`) del tamaño de las tarjetas, creada la primera vez.
  `note(texto, tono | { tono, id, boton, accion, icono, ms })`: tono info/ok/err/warn; `id` reemplaza al anterior
  con ese id (los que se repiten: tamaño, red simulada, peticiones). **Avisos de desarrollo** (solo localhost y perfiles
  con nombre, `devPage()`): peticiones fetch/XHR que fallan (`webRequest` de la sesión, `red.js`: una función por
  evento y sesión, repartida por `webContentsId`), CORS (por el mensaje de consola), redirecciones de la página y
  recargas que no pidió argonauta (`mine`; `performance` dice `reload`). Las de `Ctrl+R` no avisan.
  **Desde el 18 de diciembre de 2026 (pedido del usuario: navegando normal salían muchos) el toast sale solo en localhost**; en los
  demás sitios de un perfil con nombre, si se enciende `otros` en los avisos (apagado por defecto). Problemas y los contadores siguen igual.
  Las peticiones que fallan salen del **CDP** de la página (en las páginas de desarrollo el debugger queda conectado:
  `dev` en `emulacion.js`), que da su respuesta: «Detalles» (`detalle.html`, vista `det`) la muestra con copiar como
  curl; antes salían de `webRequest`, que no da el cuerpo. También por CDP, el WebSocket del HMR (`isHmr`: se corta,
  vuelve). **Información de la página** (diciembre de 2026, botón ⓘ, `Ctrl+Alt+I`, `info.html`, vista `inf`): el tiempo
  de carga empezó como chip de la barra y el usuario pidió sacarlo a un panel, «para no saturar la barra», con más datos
  de desarrollo (`pageInfo()`: `PERF` en el mundo aislado, `FRAMEWORK` en el de la página, `docs` del CDP). El `500` y
  el `● 3` siguen en la barra: son alertas. **Herramientas de desarrollo** (17 de diciembre de 2026, pedido del usuario:
  «dejar el page info para lo que es»): sus botones de acciones (reporte, DevTools, almacenamiento, inspector, borrar
  datos) pasaron a un menú propio, la **llave** junto a ⓘ (`herramientas.js` + `herramientas.html`, `TOOLS` en
  `ventana.js`: por grupos, cada una con su atajo y una línea de ayuda); ⓘ solo conserva «Copiar como texto». **Una a la vez** (17 de diciembre de 2026, pedido del usuario: se acumulaban): al abrir el menú, ⓘ, Problemas, el inspector, almacenamiento, marcar o una sección de los ajustes, `front()` en `ventana.js` cierra las otras y sube la nueva encima. Incluye una revisión rápida de **accesibilidad** (`a11y` en `PERF`).
  **Problemas** (`detalle.html`): dos pestañas, peticiones que fallaron y errores de la consola; en las páginas de
  desarrollo los errores salen del CDP (`Runtime.exceptionThrown`, `consoleAPICalled`, `Log.entryAdded`: `dev` en
  `emulacion.js` habilita `Runtime` y `Log` una vez por conexión y después de la emulación: antes la retrasaban y la red
  simulada fallaba), con su stack; en las demás, del evento `console-message`. El clic en `● 3`
  abre esa lista (antes, las DevTools). **Reporte de error** (`Ctrl+Alt+R`, `report()`): Markdown al portapapeles y
  `.md` + captura en `~/Imágenes/argonauta`; quita los secretos (`redact`). **Versión nueva** (`version.js`): el último
  release de GitHub, cada 6 horas (`CADA`, al arrancar y con la app abierta: `vigilar()`; siempre consulta, sin caché, también al pulsar «Actualizar», para bajar la más nueva aunque el aviso sea de otra: pedido del usuario, 18 de diciembre de 2026) y cada versión avisada como mucho una vez al día (`avisadaV`), solo empaquetado (`ARGONAUTA_RELEASES` para las pruebas), tipo de aviso
  `version`; con el instalador de Windows (NSIS `/S --updated --force-run`, como electron-updater) o el AppImage
  (`APPIMAGE`: el nuevo se baja junto al actual y se renombra encima), «Actualizar y reiniciar» (`update()`, sin
  dependencias): solo URLs de descarga del repo, tamaño y `digest` sha256 del release (sin `digest` no se instala solo: hay que bajarlo de la página); `restart` se reemplaza en las
  pruebas. **Buscar actualizaciones** (Ajustes › Acerca de, 17 de diciembre de 2026: un parche salido el mismo día no se
  veía hasta pasadas 24 h): `buscar()` pregunta ya, sin la respuesta guardada ni mirar si el aviso está apagado, y el
  botón pasa a «Actualizar y reiniciar» o «Descargar» (`instalar()`). **Almacenamiento** (`Ctrl+Alt+S`, `almacen.js`): storage por el mundo aislado 1001 y cookies por la sesión
  (conservan sus atributos; `hostOnly` decide si se pasa `domain`). **Capturas responsive** (`Ctrl+Alt+M`,
  `responsive` en `emulacion.js`): `setDeviceMetricsOverride` por tamaño, sin barras; después, `emulate()` repone lo
  de la ventana. **QR** de la URL de red (`qr.js`, sin dependencias, nivel M; verificado con zxing): una imagen en el toast. **Encabezados extra** (`encabezados.json`, 600,
  `red.js`): por host **de la petición**, con `webRequest.onBeforeSendHeaders` (filtro por hostname; el puerto se mira
  en la función); sin `"*"` (un token no debe salir a cualquier sitio); Ajustes › Encabezados.
  Los que llegan solos se apagan por tipo en Ajustes › General (`ajustes.AVISOS`, la opción `tipo` de `note()`); los
  que responden a una acción del usuario, no (elección: sin ellos no sabría si funcionó). **Segunda fila** (diciembre de 2026, la barra se saturaba): la vista de la barra de título
  crece 26 px (`G2`) cuando hay estados (chips sin fila `'t'`); errores y estado HTTP se quedan arriba porque llegan
  solos y moverían la página. **localhost, la URL entera** (21 de diciembre de 2026, pedido del usuario: con tantas opciones, molestaba que el host y el puerto
  fueran aparte; antes, marca verde con host y puerto y la URL solo con la ruta): el host en verde y el puerto resaltado (`.lh`, `.pu`; `span`, no `b`:
  `b` son los botones de la ventana), sin `http://`. La marca verde (`#lo`) sale solo con un nombre para el puerto o si la URL no se ve (modo «nunca»,
  entre cambios o ventana angosta: `.ang`); el nombre se pone desde el inspector de la URL («Darle un nombre…»), la paleta o un clic en la marca. La barra de
  URL flotante (`Ctrl+L`) muestra el texto normal: el host resaltado en azul (una copia coloreada debajo de un texto
  transparente) se quitó el 16 de diciembre de 2026 a pedido del usuario, porque tapaba el cursor.
- **Sin detección de puertos:** se probó listar los puertos en escucha (de `/proc`) en la barra de URL y se quitó:
  salía más ruido (bases de datos, servicios del sistema, Docker sin nombre) que ayuda. En su lugar, historial.
- **Historial de todas las páginas, uno por perfil** (18 de diciembre de 2026, pedido del usuario; antes, solo localhost y solo en el
  principal): `historial.js` con `porPerfil`, 1000 entradas, 600, sin sync ni usuario y clave de la URL. No lo dejan las aisladas ni
  `--temp`. Varios procesos escriben el del principal: se guardan los cambios y se aplican sobre el disco. Las cookies de los sitios
  externos siguen siendo temporales. «Abrir esta ruta en…» solo usa los de localhost en el principal (los demás serían ruido).
- **Buscador** (18 de diciembre de 2026, pedido del usuario; `buscador.js`): lo que se escribe en la barra y no es una dirección se busca.
  DuckDuckGo por defecto; además Google, Bing, Brave y Ecosia, y los propios (URL con `%s`) en Ajustes › Búsqueda. `busqueda()` decide
  (una sola función, también serializada a la barra, que lo avisa en la primera fila) y solo vale para la barra: `argo x` sigue
  abriendo `https://x`. Sin sugerencias del buscador: nada sale antes de Enter. `ajustes.json` → `buscador`, de la máquina.
  **En el historial, una búsqueda se ve como lo buscado y el nombre del buscador** (mismo día, pedido del usuario; `leidas`): se guarda la
  URL de siempre y se reconoce al mostrarla (barra, `Ctrl+H`, Ajustes), también las ya guardadas. Las repetidas se juntan y se borran juntas (`olvidar`).
- **URL de la barra de título** (mismo día, pedido del usuario: el `https://` en gris, «más bonito sin perder funcionalidad»): el texto completo, por
  importancia: dominio en blanco, subdominio y ruta en gris, esquema y query tenues; `http://` externo en ámbar. La flotante sigue en texto normal.
- **Candado** (mismo día, pedido del usuario): antes de la URL, solo en sitios externos (verde con `https`, también pedido suyo; antes gris; ámbar abierto con `http`, rojo si la página falló
  por su certificado). Abre su propia tarjeta con **solo la conexión y el certificado** (se probó como sección de ⓘ con cookies, permisos y borrar datos, y
  pidió separarlo); usa la vista de ⓘ (`info.candado`). «Más detalles» agrega ahí mismo lo que cubre, la clave, la cadena y la huella. El certificado sale de `setCertificateVerifyProc`, que solo anota (`perfiles.certDe`, por host, sin puerto).
- **Título de la página, oculto por defecto** (mismo día: «ocupa mucho espacio»): con la URL a la vista no sale (está en la ayuda de la URL, la barra de
  tareas y `Ctrl+Tab`); sin URL (modo «nunca», ventana angosta o en blanco), sí. Se enciende como un botón más (`barra.tit`).
- **Volver al inicio en la misma ventana** (20 de diciembre de 2026, pedido del usuario; `inicio.js`): `Alt+Inicio`, la paleta y la casa de la barra (`ini`, tras
  recargar). Es navegar a `about:blank`: la página queda en el historial, y `did-navigate` muestra la barra (también al llegar con atrás). Lo que hace el
  **botón** se elige (clic derecho en él o Ajustes › General): inicio, una página o una ventana nueva; `ajustes.json` → `inicio`, de la máquina. El atajo y la paleta, siempre al inicio.
- **Atajos configurables** (20 de diciembre de 2026, pedido del usuario; `atajos.js`, Ajustes › Atajos): la tabla `DEF` (comando → combinación) es la única: `keys()` pregunta `atajosM.de(i)`
  y corre el comando de `CMDS` con esa clave (su segunda columna, también en `TOOLS`; `TECLA` si la tecla abre y cierra). **Al agregar un atajo**: la clave en `DEF`, el comando en `CMDS` y la fila de `KEYS`.
  En `ajustes.json` va solo lo cambiado (`atajos: { url: 'Ctrl+K', imprimir: '' }`; '' = sin atajo, la tecla le llega a la página), global, **viaja con el sync**. Lo elegido le gana a los de siempre.
  Los textos siguen escritos con el atajo de siempre: `en()` los cambia al mostrarlos (en las vistas, `viva(URL)` al cargarlas; en main, `atajosM.en(t('…'))`), y al cambiar uno `me.atajos()` recarga las vistas
  ocultas. Fijos: `Ctrl+Tab`, `Ctrl+1…9`, los de editar texto y los de dentro de cada vista. Sin secuencias ni esquemas (Vim, Firefox): descartados.
- **Ajustes reorganizados y editor de la barra** (21 de diciembre de 2026, pedido del usuario: «settings cada vez es más grande», y ordenar
  la barra de forma visual). General se partió en **General** (idioma, al abrir, sesiones, carpeta, menú), **Apariencia** (`ajustes-apariencia.html`: el
  editor de la barra, la URL junto al título, el botón de inicio, JSON y XML y las pestañas, que dejaron de ser sección: `open('pestanas')` va a Apariencia, `ALIAS`)
  y **Avisos y preguntas** (`ajustes-avisos.html`); las tres comparten datos y `general(o, name)` en `panel.js` (`GEN`). La barra lateral va por grupos (Navegador,
  Tus datos, Desarrollo, Más) con un **buscador** arriba que busca dentro de todas las secciones: `indice()` junta los textos marcados de cada una
  (`vistas.textos`) y los que llegan de main (avisos, botones, comandos, servicios); elegir uno abre su sección y `marcar(q)` (marco.html) señala el
  elemento más chico que lo dice. Sin `Ctrl+F` ahí: lo toma la ventana. El **editor** (estilo Firefox): una barra de muestra con los íconos de verdad
  (`ICB`, sacados de `titulo.html` por `vistas.js`) y una bandeja de ocultos; arrastrar, `Shift+←/→`, `Supr`, clic en la bandeja y «Volver a la barra de
  siempre» (`barra.restablecer()`, también el botón del chat). Se guarda igual que antes (`barra`, `barraOrden`).
  **Barra libre** (mismo día, pedido del usuario: «la total libertad para customizarlo»): en `barraOrden` van además la pastilla del perfil (`pf`, no se
  oculta), separadores y espacios flexibles (`sep:n`, `esp:n`) y cualquier comando de `CMDS` (`cmd:<id>`, avisa `arg:cmd:<id>`; íconos propios en
  `barra.ICONOS`, los que ya tienen botón usan ese, los demás su inicial). `barraEstilo` (de la máquina, no viaja): `tam` (32, 38 o 44 px: `G()` en
  `ventana.js`), `ventana` (los controles a la izquierda o a la derecha), `url` (`ajustada`: sin `container-type`, que la dejaría en 0) y `nombres`
  (`con`: los de «algunos»). La URL **a medida** (`url: 'medida'`, `ancho` en % de la barra, 15–90): se arrastra su borde en la muestra (`#asa`). Sin lugar se recortan `#nav` y `#der`, nunca los controles de la ventana. Descartados: tema claro o colores propios
  (las vistas tienen los colores escritos a mano), ocultar cerrar y una barra por perfil. La tira de pestañas sigue en 38 px.
- **Abrir en el último perfil usado** (21 de diciembre de 2026, pedido del usuario): `ultimoPerfil` en `ajustes.json` (de la máquina), que anota la ventana
  que toma el foco (no las aisladas ni `--temp`); `navegador.js` lo usa solo sin URL, sin `--perfil`, sin `--temp` y sin `.argonauta-perfil`, y si
  el perfil todavía existe (con una URL, lo de siempre: localhost no cambia de sesión por haber usado otro perfil). Se apaga en General › Al abrir
  argonauta (`perfilUltimo: false`).
- **Modo zen o clásico** (21 de diciembre de 2026, pedido del usuario: «entre tantas opciones, darle dos»; `modo.js`): arriba de Ajustes › Apariencia y como
  segundo paso de la bienvenida. Zen = lo de siempre (sin pestañas, la barra de siempre); clásico = pestañas arriba con sus opciones de siempre. No se guarda: se
  deduce (`actual()`); cualquier cambio a mano lo vuelve «personalizado» (una tercera tarjeta que no se elige). Elegir uno repone la barra; si estaba personalizada,
  el primer clic avisa y el segundo aplica. Ofrece reiniciar si hay ventanas del otro modo (la bienvenida, al cerrarla). La bienvenida se vuelve a ver desde la
  paleta o Ajustes › Acerca de («Ver el recorrido otra vez»).
- **Los ajustes, en su propia ventana sin pestañas** (21 de diciembre de 2026, pedido del usuario; reemplaza al panel encima de la página): la misma mecánica que la
  pestaña de abajo (`ajustesPag`, `aparte`), 1100×760, una por perfil; no guarda su tamaño como el de las ventanas ni cuenta para «las ventanas de la última vez».
  `ventana.opciones.ajustesEncima` deja el panel encima (solo las pruebas: casi todas lo buscan en su ventana). **Reiniciar para ver un ajuste**: el idioma y encender
  o apagar las pestañas preguntan «¿Reiniciar ahora?» (`salir.ofrecerReinicio`, la única pregunta); tras reiniciar o actualizar (`reinicio`) las ventanas se reabren solas.
- **Con pestañas, los ajustes son una pestaña** (21 de diciembre de 2026, pedido del usuario: «como página completa»; sin pestañas, el panel de siempre): `aPagina()` en
  `ventana.js` abre una pestaña en blanco con `ajustesPag` (una sola por ventana: si ya está, va a ella con la sección) y su panel va a todo el tamaño (`body.pagina` en
  `marco.html`, sin ✕ ni fondo; Esc y `Ctrl+,` no la cierran: es la pestaña). Lo que depende de «esta página» (el host de Mocks o Credenciales, aplicar las reglas,
  usar una sesión, abrir del historial o los marcadores) va a la de origen (`desde`) o, si se cerró, a la última usada (`origen()`). Si navega, vuelve a ser común (`panel.dejar()`).
- **Ajustes entre procesos** (20 de diciembre de 2026): `ajustes.vigilar()` mira `ajustes.json`: lo que guarda otro argonauta (cada `--perfil` es un proceso) llega enseguida a las ventanas (`me.releer()`); las extensiones, al reiniciar.
- **Barra personalizable** (mismo día, pedido del usuario; `barra.js`): clic derecho en un botón o Ajustes › Apariencia; `ajustes.json` →
  `barra`, de la máquina (el del chat, en `ia.boton`). Se **ordenan** y cambian de lado arrastrándolos en Ajustes (21 de diciembre; `barraOrden`, con `'|'` entre los lados). El de descargas se ve siempre, también sin nada en la lista; si terminó algo que no se vio, blanco con un punto azul (en verde no le gustó).
  En la lista, las acciones de cada archivo terminado van en un menú ⋯ con su nombre (eran demasiados íconos); pausar y cancelar, a la vista. Cerrar no se oculta.
- **La barra del inicio y la de `Ctrl+L`, más cuidadas** (18 de diciembre de 2026, pedido del usuario: «más bonito»; `barra.html`): la caja y la
  lista son una sola tarjeta (`#k`), con un ícono de lo escrito (lupa, localhost en verde, otro sitio), «Buscar ↵» o «Abrir ↵», letra del
  sistema y, en la lista, el dominio en blanco y la ruta en gris. La URL que se edita sigue en texto normal (lo de colorearla tapaba el cursor).
- **Marcadores** (diciembre de 2026, pedido del usuario: no depender del historial, y carpetas para organizarlos):
  `marcadores.json` en `DIR`, de todos los perfiles y sitios (los guarda el usuario: no son rastro). Un árbol
  (`{ nombre, url }` y `{ carpeta, marcadores }`). `Ctrl+D` (como Chrome) y la estrella de la barra: un **formulario**
  (`marcar.js` + `marcar.html`, 16 de diciembre de 2026: antes era la paleta en modo `marcar`, que solo elegía la
  carpeta, y el usuario quería ver y cambiar el nombre y la URL) con nombre, URL y carpeta (un `select` con las que hay
  y «+ Carpeta nueva…», «A/B» la crea anidada); si ya está guardada, lo mismo edita o quita (`marcadores.save`: en la
  misma carpeta queda en su lugar). En el buscador, ✎ o `F2` lo abre para cualquier marcador. Ojo: `all: unset` en un
  botón le gana a `hidden`: `[hidden] { display: none !important }`.
  **No van en la lista de `Ctrl+L`**: se probó mezclarlos con el historial (también con otro formato) y al usuario no
  le gustó. Tienen su buscador (`Ctrl+Shift+B`, `marcadores-buscar.html`, vista propia `mkv`: agrupados por carpeta,
  nombre y URL debajo). **Historial aparte** (diciembre de 2026, pedido del usuario): `Ctrl+H` abre esa misma vista en
  modo `historial` (`showList`, `mkMode`; lo último primero, Shift+Supr borra) en lugar de Ajustes › Historial, que
  queda para administrarlo («Administrar el historial…»); el botón «Ajustes» del inicio abre en General. Los
  marcadores también van, en la ventana en blanco, como tarjetas por carpeta debajo de la barra. Ajustes › Marcadores
  (sin atajo: «Organizar…» del buscador o la paleta) edita el árbol entero y lo manda completo (como credenciales y
  mocks); ordenar y anidar es arrastrando por el asa (`move()`).
  **Favicons** (18 de diciembre de 2026, pedido del usuario; `iconos.js`, pieza `favicon.html`): `iconos.json` por perfil, por host, PNG de 32 px
  reducido en la barra de título; solo de lo que está en marcadores y solo al visitarlo o guardarlo (abrir la lista no pide nada a ningún sitio); sin sync.
- **Barra de título de 38 px** (mismo día, pedido del usuario: antes 32 y apretada; la segunda fila, 28), con los botones más grandes y redondos.
- **Siempre encima en Wayland:** no se puede (el protocolo no lo permite y `isAlwaysOnTop()` dice `true` sin efecto):
  `Ctrl+Shift+A` avisa y remite al menú de ventana del escritorio o a `--ozone-platform=x11`. Se detecta con
  `app.commandLine.getSwitchValue('ozone-platform') === 'wayland'`.
- **CPU lenta, región y bloqueos (`bloqueos.json`), también por CDP**, como la red simulada. La región es una sola
  lista (idioma + zona) con un atajo, para no gastar dos. La captura entera es `Page.captureScreenshot` con
  `captureBeyondViewport`. Las órdenes se aplican al empezar cada navegación; si la página cambia de proceso a mitad
  de camino fallan con «target closed» y se reintentan.
- **Red simulada y móvil/tablet por CDP** (`webContents.debugger`, por ventana): `session.enableNetworkEmulation` no tiene efecto en
  Electron 45 (probado: ni `offline` ni la latencia). El debugger convive con las DevTools abiertas.
- **Utilidades** (18 de diciembre de 2026, pedido del usuario: «como las que tiene it-tools»; `utilidades.js` +
  `utilidades.html`, botón `{ }`, `Ctrl+Alt+J`): **aparte de la llave** (elección del usuario: la llave es de la página y
  del navegador, estas son extras), y por eso funcionan en una ventana en blanco. Sin dependencias ni red, y sin guardar
  lo escrito (puede traer secretos). Para sumar una, una entrada en `UTILES`. Los hash van por main: en una página
  `data:` no hay `crypto.subtle`; para contraseñas, scrypt (formato PHC): el BoringSSL de Electron no trae Argon2 (probado)
  y no se suma una dependencia ni se implementa a mano. El cron de 6 campos es el de Spring (día **y** día de la semana);
  el de 5, el de Unix (basta uno). El JSON conserva los números como están escritos (`JSON.rawJSON`); la regex corre en un
  worker que se corta al segundo. El mismo día, la llave pasó a **una entrada por ventana**: Peticiones y Problemas
  abrían la misma; las pestañas van debajo como botones (sexto elemento de `TOOLS`).
- **Chat con IA** (18 de diciembre de 2026, pedido del usuario: «apagado por defecto, pero sugerido»; `ia.js` + `ia.html`,
  `Ctrl+Alt+A`): la web oficial de cada servicio (`SERVICIOS`) en un panel a la derecha, no una interfaz propia con claves de
  API: cada quien usa su cuenta. `layout()` le quita su ancho a `area`, así la página, las DevTools y las vistas superpuestas
  quedan al lado. El botón está siempre en la barra, también apagado (pedido del usuario: el panel muestra entonces
  la elección de proveedor), y se oculta con clic derecho o en Ajustes › IA (`ia.boton`); se sugiere además en la bienvenida, las novedades, la paleta y Ajustes › IA, y
  elegir un servicio lo enciende (`ajustes.json` → `ia`, de la máquina: no viaja). Sesión propia (`perfiles.iaSes`,
  `~/.config/argonauta/ia`, un solo proceso), sin extensiones. No ve la página ni se le manda nada solo. Dentro del chat
  mandan sus atajos (`teclas` deja pasar pocos). No se disfraza el user-agent: Google puede rechazar su login.
- **Agente y chat web, separados** (18 de diciembre de 2026, pedido del usuario): dos pestañas en un solo panel, no dos botones;
  cada tipo (`tipo(k)`: sin URL, agente) con su servicio elegido (`ia.agente`, `ia.web`) y su fila en Ajustes › IA (sección propia, `chatia`, pedido del usuario; antes en General). Las dos
  vistas siguen vivas al cambiar. Con todo apagado, la elección muestra los dos grupos.
- **Claude Code en el panel** (18 de diciembre de 2026, pedido del usuario: «ir programando a la par»; `agente.js` + `agente.html`,
  servicio `code`): el CLI `claude` instalado, con su sesión, no la API con una clave. Un proceso por ventana, desde el primer
  mensaje: `-p` con `stream-json` en los dos sentidos y `--permission-prompt-tool stdio` (los permisos llegan como
  `control_request`/`can_use_tool`; interrumpir y cambiar de modo, también por `control_request`). Todo lo suyo se muestra como
  texto, nunca HTML. Sin modo «saltar permisos». La carpeta la confirma siempre el usuario (`-p` se salta el diálogo de
  confianza); `carpetaDe(puerto)` solo la sugiere: no es la lista de puertos que se descartó. `--continue` va con
  `--fork-session` para no tocar la de la terminal. `AskUserQuestion` desactivada (pregunta en texto). `ARGONAUTA_CLAUDE`: el
  ejecutable de las pruebas.
- **Descargas** (18 de diciembre de 2026, pedido del usuario, por los reportes; `descargas.js` + `descargas.html`, vista
  `#lista-descargas`, `Ctrl+J`; `#descargas` es la sección de los ajustes): **pregunta siempre** salvo que el usuario diga que no
  (elección suya; se había propuesto guardar directo), y el botón va a la derecha, antes de los ajustes.
  El diálogo es de argonauta (`showSaveDialog`, de a uno), no el que abre Electron solo: así el archivo baja a un parcial oculto mientras
  se elige, y la ventana que se abrió para descargar (`me.descargo()`: ninguna página cargó, `cargo`) se puede cerrar; la descarga no
  depende de ella. La carpeta de un sitio se usa **sin preguntar**. «Abrir» no ejecuta lo de `EJEC` (ejecutables, scripts, accesos directos e imágenes de disco): solo «Mostrar en la carpeta». «Volver a descargar» no sale en lo que vino de un POST (`posts`, por
  `onHeadersReceived`, que también convierte los PDF en adjuntos si se pidió). `ajustes.json` → `descargas`, de la máquina. Los toasts
  admiten un segundo botón (`boton2`, `accion2`).
- **Imprimir y PDF** (18 de diciembre de 2026, `Ctrl+P`, `imprimir.js` + `imprimir.html`): una tarjeta, no el diálogo directo: sin
  impresoras `wc.print()` falla sin mostrar nada (probado: «Failed to enumerate printers»), y lo que más se usa es el PDF (reportes).
  El PDF (`printToPDF`) pasa por `guardarDatos` de `descargas.js`. `window.print()` solo se reemplaza **sin impresoras**: el nativo
  detiene a la página, y `print(); close()` depende de eso. Sin vista previa. `ajustes.json` → `imprimir`, de la máquina.
- **Cambios sin guardar** (18 de diciembre de 2026, `salir.js`): Electron no muestra el diálogo de `beforeunload`; sin atender
  `will-prevent-unload`, recargar o seguir un enlace no hacía nada, y cerrar perdía lo escrito. Se pregunta en cualquier página (también
  los popups y el chat web), con un diálogo síncrono: Electron decide al volver del evento. Al cerrar la ventana (`despedir` en
  `ventana.js`): descargas, Claude Code trabajando y la página (`close({ waitForBeforeUnload })`; a los 2 s sin responder se cierra
  igual). Cada pregunta tiene «…y no volver a preguntar» (pedido del usuario; `ajustes.PREGUNTAS`, `preguntas` en `ajustes.json`, de la
  máquina), que se vuelve a encender en Ajustes › General. Es un tercer botón: el diálogo síncrono no admite casillas. Reiniciar por el
  idioma pregunta una vez por todo. **Actualizar** no hace esas preguntas: pide su propia confirmación, siempre, con todo ya bajado y
  antes de cerrar (`confirmar` en `version.js`); «Después» conserva lo bajado. Con SIGTERM o `arg:quit` no se pregunta nada.
- **Portapapeles:** en Electron 45 es asíncrono (`readText`/`writeText` devuelven promesas; imágenes con `ClipboardItem`).
- **Respuestas vacías** (21 de diciembre de 2026, pedido del usuario: el 404 sin cuerpo de una API apagada quedaba en blanco; `vacia.js`): se explica
  **encima de la misma página** (mundo aislado 1001, hoja construida por la CSP), no con `errorPage`: así siguen la URL, el chip del estado, ⓘ y el historial.
  Solo si no trae ningún elemento ni script; lo que trae cuerpo se ve tal cual. Un 204 o 205 no navega: toast.
- **Visor de JSON y XML** (21 de diciembre de 2026, pedido del usuario; `visor.js`): como `vacia.js`, encima de la página (mundo 1001, sin HTML de la respuesta).
  Un solo árbol para los dos (`nodo`); las filas se crean al abrirlas y más de 500 hijos van en tramos. El XML sale del visor de Chromium (`#webkit-xml-viewer-source-xml`):
  con hoja de estilos o mal formado no se toca. Un texto plano, solo si es JSON o empieza como RSS. `Ctrl+F` va a su búsqueda (`conVisor`), salvo en «Original».
  Encendido por defecto; `ajustes.json` → `visor: false`, de la máquina. SOAP y otros `+xml` que Electron descargaría llegan como `application/xml` (`onHeadersReceived` en `descargas.js`: uno solo por sesión).
  También va **dentro de las vistas** (mismo día, `<!--visor-->` en `vistas.js`, `$visor(texto, mime)`): la misma función serializada, con `D`. Sus avisos `arg:visor:` los atiende `msg()` en `ventana.js`.
- **Probar una API** (21 de diciembre de 2026, pedido del usuario; `api.js` + `api.html`, `Ctrl+Alt+H`): sale de main con `session.fetch` y la sesión que tendría esa URL en la ventana (sin CORS, y los
  mocks no la tocan). Lee un curl pegado (`curl.js`). **Al estilo de Bruno** (mismo día, pedido del usuario; antes, «no es Postman: sin colecciones ni variables»): colecciones en **los formatos de Bruno**, no uno propio, para
  que la carpeta sirva en los dos y viva en el repo del proyecto. `bru.js` (leer y escribir, sin efectos: al guardar **solo se reescribe el bloque que cambió**), `colecciones.js` (el disco; `colecciones.json` por perfil, 600, sin sync:
  carpetas abiertas, entorno elegido y valores de las secretas, que nunca van a la colección) y `peticion.js` (variables, herencia, autenticación, cuerpo, pruebas). **No se ejecuta código de una colección** (viene de un repo ajeno): sus peticiones llevan tus cookies solo a localhost o al host de la página abierta (las escritas a mano, siempre), así «Ejecutar todas» no puede leer un sitio donde tienes sesión y mandarlo afuera; las
  expresiones son rutas (`res.body.x`), y los scripts se conservan y se avisan. Los archivos de un multipart, solo de su carpeta. La vista manda rutas: `suya()` las valida contra las colecciones abiertas. Si el archivo cambió por fuera, se pregunta (`vio`).
  Una petición abierta a la vez, con las que tienen cambios marcadas; al cerrar la ventana se pregunta (`cambios`). Borrar va a la papelera. Fuera: OAuth 2, firma de AWS, gRPC y WebSocket.
  **YAML de Bruno** (mismo día, pedido del usuario: sus colecciones son todas `opencollection.yml` y no le abría ninguna): es el de las nuevas; `.bru` sigue sirviendo. `oc.js` tiene la misma interfaz que `bru.js` (`formato()` en `colecciones.js` elige) y
  el mismo modelo, con `o` en cada par para lo que no se edita. `yaml.js`, a mano por no sumar dependencias: `poner` cambia una clave y deja las demás líneas igual; sin anclas ni etiquetas (error con la línea). Se comparó con la librería `yaml` (150 000 casos al azar).
  «Abrir…» acepta también una carpeta con varias colecciones, o una de adentro.
- **Guardar como mock** (mismo día): una respuesta de Peticiones o de Probar una API pasa a ser la primera regla del host de la página (`mocks.deRespuesta`), con su query exacta. No las cortadas ni binarias.
- **Errores de carga:** página de error propia; Ctrl+R reintenta la URL original. Sin reintento automático: se probó
  (cada 2 s en localhost) y se quitó, el usuario prefiere recargar a mano.

- **Windows** (diciembre de 2026, para pasárselo a compañeros): instalador NSIS por usuario, sin firmar, generado
  por el workflow `version` (al subir una etiqueta `v*`). Lo que cambia está en `src/rutas.js` (`%APPDATA%`, named pipe
  en lugar del socket) y en `perfiles.js` (`tasklist` en lugar de `/proc`). El canal entre instancias responde al llegar
  el salto de línea: los named pipes no admiten cerrar un solo lado. CI corre las pruebas también en `windows-latest`.
- **Nombre y web** (diciembre de 2026): «argonauta» está muy usado en dominios; se miraron otros nombres (puerto,
  muelle…) y se decidió **no renombrar**. La web es `argonauta.axelroman.dev`: GitHub Pages desde `main:/docs`
  (`docs/index.html` en inglés y `docs/es/index.html` en español, sin compilar; `CNAME`, `.nojekyll`; reutiliza
  `docs/capturas/` y `docs/capturas/es/`). Los botones de descarga piden
  el último release a la API de GitHub, así que no se tocan al sacar una versión. DNS en Cloudflare con la nube
  naranja (elección del usuario): el HTTPS lo pone Cloudflare y GitHub no tiene certificado; no activar «Enforce
  HTTPS» en GitHub con el SSL de Cloudflare en «Flexible» (bucle de redirecciones).
- **Documentación en la web** (21 de diciembre de 2026, pedido del usuario): `docs/docs/index.html` (inglés) y `docs/es/docs/index.html` (español), con `docs/docs.css` y `docs/docs.js` (buscador e índice), sin
  compilar. argonauta abre esa misma página (`comun.urlDocs()`) desde el inicio, la paleta y Acerca de: en la ventana en blanco, o en otra si hay una página. **Al sumar un atajo, una utilidad o una función, agregarla en las dos**: una
  prueba («documentación») compara las secciones, los atajos (`KEYS`) y las utilidades.
- **Sync entre máquinas con git** (diciembre de 2026, `sync.js`; frente a una carpeta sincronizada, un gist o un
  servidor propio): `argo --sync <remoto>` en un repo del usuario (el remoto no puede empezar con `-` y `GIT_ALLOW_PROTOCOL` deja solo https, http, ssh, git y file: `ext::` ejecutaría comandos) (vacío o con `argonauta-sync.json`; uno con otros
  archivos se rechaza), una carpeta por perfil (`principal/`), un clon por repo en `repos/<nombre>/` y su estado en
  `repos/<nombre>.json` (600). **git solo guarda**: argonauta fusiona a tres vías en JS (base = último commit
  sincronizado) por elemento (`split`/`join` de cada archivo: mock por método y ruta, marcador por URL y carpeta por
  camino, ajuste por clave) y sube encima de `origin/main`, sin `git merge`; si el push falla y el remoto avanzó,
  reintenta (git no siempre dice «rejected»). El orden (marcadores, mocks) sigue al remoto si aquí no se reordenó.
  **Conflictos los decide el usuario**: cada máquina conserva lo suyo, no se sube, y queda en `pendientes` con su base
  hasta que elige (`--mia`/`--remota`, `elegida`); si no, en el siguiente sync parecería un cambio solo local.
  No van historial, ventanas, sesiones ni las claves de máquina de `ajustes.json` (`ventana`, `devtools`,
  `bienvenida`, `actualizacion`). El navegador sincroniza al arrancar y al salir (hasta 2 s); `ajustes.firstRun` mira
  además si `ajustes.json` tiene `bienvenida` o `ventana`, porque el sync puede crearlo antes de la primera vez.
  **Varios perfiles por repo** (una carpeta cada uno; un perfil va a un solo repo: `repoDe`): `agregar`, `sacar`
  (`--borrar-del-repo` la saca para todos: en las otras máquinas, una carpeta que estaba en la base y ya no está deja
  de sincronizarse **sin borrar sus datos**, `sacados`), `renombrar` (sigue en su carpeta). Al conectar sin decir
  cuáles, trae los perfiles del repo (y crea los que falten) o, si está vacío, el principal. `sincronizar.js` es la
  parte del navegador (al arrancar, al salir, releer lo que llega); Ajustes › Perfiles conecta y elige el repo.
  **Secretos cifrados** (`usuarios.json` y `encabezados.json`, como `.enc` en el repo): una frase por repo (la misma en
  todas las máquinas, elección del usuario), scrypt con el `salt` de `argonauta-sync.json` + AES-256-GCM, y un `check`
  cifrado ahí para saber si una frase es la correcta (`ponerFrase`). Se guarda la clave, no la frase
  (`repos/<n>.clave`, 600). Sin la clave, los secretos no se tocan (ni se borran en el repo: `cifrado: 'falta'`); la
  base de los secretos solo cuenta si esta máquina ya los sincronizó con esa frase (`conSecretos`): si no, lo que no
  tuviera se subiría como borrado. **Sync tras guardar**: `writeJson` y los `save` de ajustes (solo las claves que
  viajan) avisan por `comun.alCambiar`; 30 s después del último (`ARGONAUTA_SYNC_MS` en las pruebas) y cada 10 min.
  **Conflictos**: toast con «Resolver» → Ajustes › Sincronización, las dos versiones con las líneas distintas marcadas
  (comparadas con los valores reales: en credenciales y encabezados, tapados hasta «Ver»); lo que trae se avisa con el
  tipo `sync` (se puede apagar).
- **Sync con argonauta-server** (21 de diciembre de 2026, pedido del usuario: un sync sin repo, self-hosted): `server/` en este repo y no en uno aparte (comparten el
  protocolo y se prueban juntos), con Hono, Bun y SQLite, su propio `package.json` y etiquetas `server-v*` (`servidor.yml`: imagen en GHCR; **sin versión de GitHub**, que
  `version.js` tomaría como la última del navegador). `sync.js` fusiona igual y solo cambia el **transporte** (`porGit`, `porServidor`); `servidor.js` es el cliente.
  **Ajustes › Sincronización sin ruido** (mismo día, pedido del usuario): con algo conectado, solo su tarjeta; el formulario sale con «Conectar otro…» o con
  «Cambiar a un servidor…»/«…repo de git…», que se lleva los perfiles con sus carpetas (`desde`, `mudanza`) y desconecta el anterior solo si todo salió bien.
  **Panel de administración** (mismo día, pedido del usuario, con **Svelte** porque le gusta): `server/panel/` (Svelte 5 + Vite, sin SvelteKit), compilado en el Dockerfile y servido por
  Hono en `/admin` (`panel.js`), solo con `ADMIN_PASSWORD`. Lo mismo que `argonauta-admin`; sesión en memoria con cookie `__Host-`, encabezado propio contra CSRF y CSP sin nada
  en línea (sin transiciones de Svelte: inyectan estilos). Base del panel del modo empresa.
  Una sola copia cifrada por cuenta con todos los archivos; `PUT` con la `rev` de base, y 409 si otra máquina se adelantó (se vuelve a fusionar).
  **Solo correo y contraseña** (pedido del usuario, sin frase): scrypt en el navegador da `auth` (se envía) y `kek` (no), que abre la clave de los datos; un código de recuperación
  abre otra copia. Los parámetros de scrypt son fijos y no los dice el servidor. Las cuentas, por invitación. **Solo https** (pedido del usuario), en los dos lados: el navegador rechaza `http://` y el servidor, lo que no llegue por TLS propio o por un proxy que diga `X-Forwarded-Proto: https`; se acepta `http` solo en la misma máquina (las pruebas). En Ajustes, «Cuenta y equipos»
  (server 0.3.0): ver y cerrar equipos y cambiar la contraseña con la actual (la clave de los datos no cambia); si el servidor cerró la sesión (`fuera`), «Volver a entrar» sin perder la base.
  Certificados: los del sistema además de los de Mozilla (`confiar()`), para una CA propia; Node solo no los usa.
- **Archivos locales:** `fix()` convierte en `file://` una ruta que existe: absoluta o con `~` (también en la barra) y
  relativa solo en la línea de comandos (`fix(arg, true)`, contra `OWD` o `cwd`). Se abren en el perfil temporal.

## Arquitectura
- Antes era un solo `main.js`; se partió en módulos (diciembre de 2026) cuando pasó las 900 líneas:
  - `main.js`: entrada. `--help` y los comandos sin ventana (`src/comandos.js`, `src/crx.js`), que corren también con
    bun/node; dentro de Electron carga `src/navegador.js`. Bun no admite `return` en el nivel superior: por eso el `if/else`.
  - `src/navegador.js`: arranque (perfil temporal, `--cdp`, `whenReady`). `src/ventana.js`: `open()`, una ventana con
    todo su estado en un cierre (atajos, chips, `mount()`, herramientas). `src/comun.js`: rutas, `fix`/`local`, y `wins` y
    `abrir.open` para que `perfiles.js` abra ventanas sin depender de `ventana.js`.
  - `ventana.js` también se partió (diciembre de 2026, pasaba las 1300 líneas; quedó en ~800): `problemas.js` (avisos de
    desarrollo, Problemas, el panel ⓘ y el reporte), `devtools.js` (las DevTools dentro de la ventana) y `panel.js` (el
    panel de ajustes) son fábricas, una por ventana, que reciben `ctx`: lo que necesitan de la ventana, con getters
    para lo que cambia (`wc` y `ses` cambian con `mount()`) y funciones envueltas (se declaran más abajo). Sin efectos:
    `info.js` (lo que se mide en la página y las secciones del panel ⓘ) y `reporte.js` (curl, `redact`, el Markdown).
    Lo nuevo de una ventana va en su módulo si es una función entera (una vista con su estado), no en `ventana.js`.
    El 18 de diciembre de 2026 había vuelto a pasar de 1100: salieron `paleta.js` (la paleta y sus modos), `listas.js` (los
    buscadores de marcadores e historial), `bienvenida.js` y `login.js` (la pregunta tras un login); quedó en ~870. Los
    módulos con una vista de herramienta van en `deHerramienta()`, la única lista (antes eran cuatro copias).
    **Una tarjeta nueva sobre la página** se hace con `tarjeta.js` (`tarjeta(x, VISTA, 'pre', op)`: crearla, mostrarla, cerrarla, sus
    avisos `arg:pre:` y `run('función', datos)`), y los programas del usuario (`bw`, `claude`) se buscan con `ejecutables.js`.
  - Datos: `perfiles.js` (dueño único, socket, sesiones, permisos), `extensiones.js`, `mocks.js`, `usuarios.js`,
    `historial.js`, `ajustes.js` (se lee `ajustes.prefs`: `save()` lo reemplaza), `sync.js` (sin Electron, también la CLI) y `sincronizar.js` (el sync en el navegador), `red.js` (`webRequest` por sesión,
    encabezados extra), `version.js`, `qr.js`. `emulacion.js` (CDP), `menu.js`,
    `selector.js` (el desplegable de usuarios: corre en la página, serializado), `teclas.js` (atajos y `--help`).
  - `src/vistas/*.html`: las vistas internas. `vistas.js` las lee y las convierte en `data:` URLs (con `charset=utf-8`
    y el nombre en el fragmento, `#barra`, para reconocerlas). Las secciones de los ajustes (`ajustes-*.html`) van dentro
    de `marco.html`, que trae los estilos y utilidades comunes (`el`, `svg`, `confirmDel`, `others`).
- `BaseWindow` con varias `WebContentsView`: barra de título (38 px), página (índice 1), ayuda (F1), buscar,
  autenticación y barra de URL flotante; las secciones de los ajustes se agregan al abrirlas, sobre la página.
  Las superpuestas (ayuda, buscar, auth, barra de URL, paleta, marcadores) se crean **la primera vez que se muestran**
  (`lazy()` en `ventana.js`; diciembre de 2026): cada vista es un proceso de ~30 MB y antes había 8 por ventana. Medido
  con PSS: 3 ventanas en blanco pasaron de ~735 MB a ~435 MB. Se descartó migrar a Tauri u otro motor: WebKitGTK no
  tiene CDP, DevTools de Chrome ni extensiones, y la RAM la ocupa sobre todo la página. Lo que necesite una de esas
  vistas usa sus métodos (`setVisible(false)` y `getVisible` no la crean; `webContents` sí) y engancha sus eventos en
  `setups`; para insertar algo debajo de ellas, `ctx.over()`.
- Las vistas internas avisan a main con `console.log('arg:…')`: no hay preload ni IPC.
- Si una ventana en blanco navega a localhost, `mount()` vuelve a crear la vista de la página con el perfil persistente.
- Hay que cerrar a mano las vistas de una `BaseWindow` en `closed`, porque no se cierran solas.

## Pruebas
- **Correr solo las pruebas que tocan los cambios**, con `SOLO=<regex>` (p. ej. `SOLO='marcadores|historial'`), no la
  batería entera: tarda varios minutos. Elegirlas por lo que se cambió (la función, la vista y las que la usan, como
  las listas de secciones de los ajustes). La batería completa la corre CI en cada push, o si el usuario la pide.
- **La batería entera**: `bun run prueba:todo` (`pruebas-todas.js`, con los flags del sandbox detrás): la parte en tramos seguidos (`GRUPO=i/n`), en paralelo, y repite de a una las que
  fallan (los tramos se disputan el foco y el portapapeles del escritorio). CI sigue con `pruebas.js` de corrido.
- En el sandbox de Claude, Electron solo arranca con `--no-sandbox --no-zygote --disable-gpu --in-process-gpu`.
  Los flags van **después** del script (`electron pruebas.js --no-sandbox …`): antes, el script se toma como la URL
  de inicio (con los archivos locales, `pruebas.js` se abriría como `file://`) y la batería falla al arrancar.
- Método: un script que hace `require('./main.js')`, simula teclas con `sendInputEvent`, captura con `capturePage`
  y redirige `appData` a un directorio temporal para no tocar `~/.config`.
- «Caída del proceso»: Electron avisa (`render-process-gone`) cuando el sistema terminó de guardar el volcado (systemd-coredump), y con carga son segundos: la prueba espera el evento, no un tiempo.
- Con la sesión del escritorio bloqueada no hay foco ni `requestAnimationFrame`: fallan los toasts, `Ctrl+Tab`, las descargas y la versión nueva. Correrlas con `env -u WAYLAND_DISPLAY xvfb-run -n <número> -s "-screen 0 1920x1080x24" …` (la pantalla de siempre de Xvfb es de 640×480 y hace fallar tres) y `--ozone-platform=x11` al final (cada corrida en paralelo, con su número).
- Para buscar procesos no usar `pgrep -f` con la ruta del proyecto: también encuentra al propio shell.
- `go()` en `pruebas.js` espera el evento de navegación, además del título y la URL: navegar a la misma URL que ya
  está abierta no cambia ninguno de los dos, y la prueba seguía con la página vieja.
- Capturas del README: `capturas.js` (`bun run capturas`, mismos flags en el sandbox) arma cada una juntando la barra
  de título, la página y la vista de encima (`capturePage` conserva la transparencia), con una app de ejemplo en
  `localhost:5173` servida por mocks y un `HOME` temporal (las rutas salen como `~/.config/argonauta`).
- CI: `.github/workflows/pruebas.yml` corre `pruebas.js` en Ubuntu 24.04 con Xvfb (X11, no Wayland) en cada push.
- `pruebas.js` (`bun run prueba`, `SOLO=<regex>` para filtrar) aplica ese método con un servidor http/https local;
  `externo.test` apunta a 127.0.0.1 (`host-resolver-rules`) para probar lo que se trata distinto fuera de localhost.
  En el sandbox: `node_modules/electron/dist/electron pruebas.js` con los flags de arriba.

- `--perfil=nombre` falla en local con un `TMPDIR` largo (el del scratchpad): la ruta del socket pasa de 108 bytes (`listen EINVAL`).

## Pendiente
- **KeePassXC en el gestor de contraseñas** (el usuario dijo que sí el 21 de diciembre de 2026, después de Bitwarden): un segundo gestor en
  `GESTORES` (`gestores.js`) que habla el protocolo de KeePassXC-Browser con `keepassxc-proxy` (stdin/stdout, JSON con largo delante): asociarse
  (`associate`, la clave guardada en la máquina, 600), `get-logins` por URL. Va cifrado con NaCl box (X25519 + XSalsa20-Poly1305): Node trae X25519
  pero no XSalsa20-Poly1305, y no se suman dependencias: escribirlo a mano y probarlo con vectores conocidos. En Windows, el proxy es un named pipe.
- **argonauta-server, modo empresa** (plan del 21 de diciembre de 2026, pedido del usuario; **sin empezar**: el sync básico, puntos 1 a 3, está hecho; ver Decisiones):
  4. **Modo empresa**: login con Microsoft (Entra ID, OIDC) o equipo ya inscrito por TI; un solo perfil, el de trabajo, salvo permiso; configuración compartida de solo lectura.
  5. **Políticas** con panel web: sitios (lista de permitidos o de bloqueados) y funciones (DevTools, extensiones, descargas, IA, aislada, `--temp`,
     `--cdp`, otros perfiles). Filtro nuevo por sesión (`bloqueos.json` lo edita el usuario); sin conexión vale la última, firmada por el servidor.
  6. **Reporte de errores para tickets**: sobre el de `Ctrl+Alt+R` (`redact` quita los secretos), con un código para el ticket. Lo envía el usuario; sin historial de navegación.
  - **Cifrado**: una clave al azar por usuario, envuelta con la clave maestra del servidor (fuera de la base); la empresa sí puede leer y recuperar. El correo solo identifica: no sirve como secreto.
  - **Límites**: solo controla argonauta (otro navegador lo evita: hacen falta además DNS o firewall y equipos sin administrador). Electron no corre en Android.
    Antes de usarlo en una empresa: instalador de Windows firmado y actualizaciones de Electron al día.
- **Idiomas: español e inglés** (hecho, salió en la 0.6.0; plan aprobado por el usuario el 15 de diciembre de 2026; **fase 1 hecha** el 16 de
  diciembre: `src/idioma.js`, `src/idiomas/{es,en}.json`, `idiomas/claves.js` (`bun run claves` y una prueba), el
  selector en Ajustes › General; **fase 2 hecha** el mismo día: las 27 vistas marcadas, ~390 claves en `en.json`;
  **fase 3 hecha** el mismo día: main y la terminal, ~1000 claves en total; **fase 4 hecha** el mismo día: README y web). **El inglés es el principal** (decisión del usuario, 16 de diciembre de 2026): sin elección
  en `ajustes.json`, inglés aunque el sistema esté en español (`POR_DEFECTO` en `idioma.js`); «Automático» sigue al
  sistema. Las claves siguen siendo el texto en español. Decisiones:
  - **Archivos** `src/idiomas/es.json` y `en.json`; la **clave es el texto en español** (estilo gettext) y el valor la
    traducción: `"Ajustes": "Settings"`, con variables `{n}` (`"{n} conflictos": "{n} conflicts"`; plurales como
    claves aparte). Si falta una traducción se ve el español. `es.json` puede quedar casi vacío (el texto ya es la clave).
  - **Vistas** (`src/vistas/*.html`, 27 archivos, ~2300 líneas): textos marcados `{{Ajustes}}` (en el HTML y en el JS de
    la vista); `vistas.js` los reemplaza al armar la `data:` URL, según el idioma.
  - **Main** (toasts de `note()`, ~75; `CMDS` de la paleta, menú contextual, chips, títulos) y **terminal** (`--help` de
    `teclas.js`, mensajes de `comandos.js` y del sync): una función `t('texto', { n })` en un módulo `src/idioma.js`
    sin Electron (la CLI corre con bun/node). La terminal usa `LANG`/`LC_ALL`.
  - **Elegirlo**: Ajustes › General, «Idioma: Automático · Español · English». Automático = el del sistema
    (`app.getLocale()`): español si empieza con `es`, si no inglés. Se aplica **al reiniciar** (botón «Reiniciar
    ahora»; no rehacer las vistas en caliente). Va en `ajustes.json` como clave de máquina: **no viaja con el sync**
    (sumarla a las excluidas en `sync.js`).
  - **Mensaje para traductores** debajo del selector: «¿Quieres argonauta en tu idioma? Copia `en.json`, tradúcelo y
    abre un PR en el repo, o pídelo en un issue» con enlaces al repo (`homepage` de `package.json`; se abren en el
    navegador del sistema, como en Acerca de).
  - **Prueba de claves**: todo texto marcado (`{{…}}` en las vistas, `t('…')` en el código) está en `en.json`, y
    `en.json` no tiene claves que ya no se usan (al cambiar un texto en español su traducción queda huérfana: así se
    nota). Las pruebas existentes siguen en español (el idioma por defecto con el que corren: forzarlo).
  - **Cómo quedó la fase 1** (cambios frente al plan): el idioma del sistema sale de `LC_ALL`/`LC_MESSAGES`/`LANG` o
    de `Intl` (no de `app.getLocale()`, que solo vale tras `ready` y las vistas se arman antes; también sirve en la
    terminal). Los datos de las vistas pasaron a `{{=nombre}}` (`error.html`, `{{=seccion}}` en `marco.html`): `{{…}}`
    es solo para textos. `ARGONAUTA_IDIOMA` fuerza el idioma (las pruebas y las capturas: `es`). Una traducción no
    puede traer comillas, `< > &` ni `{variables}` que el español no tenga (rompería el HTML o el JS de la vista):
    apóstrofo tipográfico (’). `claves.js` busca `t('…')` literal en `src/` y `main.js` (no en `idioma.js`).
    Reiniciar: `comun.reiniciar()` (las pruebas lo reemplazan).
  - **Cómo quedó la fase 2**: `vistas.js` antepone a cada vista `$t(texto, { n })` (pone variables en un texto ya
    traducido: `$t('{{{n} conflictos}}', { n })`; la marca admite `{n}` adentro) y `$lang` (para `toLocaleDateString`).
    Plurales como claves aparte (`'{{1 conflicto}}'` / `'{{{n} conflictos}}'`). Un texto de varias líneas va en una
    sola (la marca no cruza saltos de línea). Lo que llega de main (toasts, `CMDS`, `AVISOS`, `x.why`, `c.que`, los
    mensajes del pie de los ajustes) es de la fase 3. No se tradujeron los datos: `'personal'` como nombre de repo, ni
    los `'principal'` que se envían a main.
  - **Cómo quedó la fase 3**: `t()` en todos los módulos de main (toasts, chips, `CMDS` con sus categorías, menú
    contextual, `AVISOS`, panel ⓘ, reporte, sync, `--help` y `KEYS`, mensajes de `comandos.js`). **Ojo con las variables
    locales `t`**: tapan la función (pasó en `version.js`, `comun.js`, `panel.js`): en los módulos que importan `t`,
    no usar `t` como nombre local. Las etiquetas de emulación (`NETS`, ciudades de `REGIONS`) se traducen en los datos;
    `'móvil'`/`'tablet'` siguen siendo claves internas (`DEVICES`) y se traducen al mostrarlas. Los mensajes del pie de
    los ajustes ya no se reconocen como error por el texto (`/^No /`): main manda `bad`. Los números con coma decimal
    solo en español (`dec()` en `info.js`). El `.desktop` sigue en español. La prueba de Ctrl+Alt+M falla en una
    pantalla escalada (sale 1,25×); en CI (Xvfb) no.
  - **Cómo quedó la fase 4**: `README.md` en inglés y `README.es.md` en español (con un enlace arriba en cada uno; al
    cambiar uno, cambiar el otro). La web: `docs/index.html` en inglés y `docs/es/index.html` en español (`hreflang`,
    enlace en el pie de la portada). Las capturas, en los dos idiomas: `bun run capturas` (inglés por defecto, en
    `docs/capturas/`) y `ARGONAUTA_IDIOMA=es bun run capturas` (en `docs/capturas/es/`); la app de ejemplo de
    `capturas.js` (rutas, datos, títulos) cambia con el idioma. `description` de `package.json` en inglés. Los nombres
    de los archivos y las claves de los JSON (`ruta`, `usuario`…) siguen en español: son el formato.
  - **Fases**: 1) base: `idioma.js`, los archivos, el reemplazo en `vistas.js`, el selector con el mensaje y la prueba
    de claves; 2) todas las vistas; 3) main y la terminal; 4) opcional: README y web (`docs/index.html`) en inglés.
    Correr las pruebas de lo que se toca en cada fase (`SOLO=`), y la batería entera al final (lo toca todo).
- **Herramientas de URL para desarrollar** (hechas todas, salieron en la 0.7.0; sugeridas el 16 de diciembre de 2026, el
  usuario pidió anotarlas; empezó por la 1 con la 3 adentro y después pidió el resto). **Hechas la 1 y la 3** (16 de diciembre): `inspector.js` + `inspector.html` (vista `#inspector`,
  mensajes `arg:url:`), `Ctrl+Alt+L`, clic derecho en `#u` de `titulo.html`, la paleta (Desarrollo) y la llave.
  La query original se conserva tal cual hasta tocar un parámetro (así no cambia su codificación); los apagados se
  recuerdan por ruta mientras vive la vista. curl y fetch los arma main (cookies de la sesión para esa URL y
  `red.headersFor(u, x.P)`; el curl de `reporte.js`). El JWT, JSON y base64 están en `decodificar.html`, una pieza que
  `vistas.js` pone donde una vista tiene `<!--decodificar-->` (el inspector, Almacenamiento y Detalles: un JWT en un
  encabezado). **Hecha la 2** (16 de diciembre): pestaña «Peticiones» (`todas`) en Problemas (`detalle.html`),
  `Ctrl+Alt+Q`: `recent` en `problemas.js` (las últimas 100 fetch/XHR del CDP, también las que funcionan, con `ms` y
  el cuerpo si es texto, hasta 200 KB); copiar como curl o fetch (`reporte.fetchJs`, sin los encabezados que pone el
  navegador) y «Repetir» (`fetch` desde la página con `reporte.fetchOpts`: vuelve a la lista sola). La lista se pone
  al día mientras está abierta (la vista avisa su pestaña con `arg:det:tab:`) y sigue a la más nueva hasta que el
  usuario elige una. Solo en las páginas de desarrollo (sin CDP en las demás). **Hecha la 5** (16 de diciembre):
  `Ctrl+Alt+O`, la paleta en modo `otro` (`showOtro` en `ventana.js`, como `nombre` o `perfil`): los orígenes de las
  ventanas abiertas, el historial, los nombres de puertos y los marcadores, sin el actual; lo escrito pasa por
  `origenDe` (un número es otro puerto del mismo host). También «En otro host…» en el inspector (`arg:url:{op:otro}`).
  **Hecha la 4** (16 de diciembre): `params.js` (`porPerfil`, `params.json` por host: `[{ k, v }]`; `alternar` y
  `tiene` cambian la query a mano para no recodificar el resto, y prender uno reemplaza otro valor de su clave),
  `Ctrl+Alt+K` (la paleta en modo `params`: Enter prende o apaga y navega, `clave=valor` lo guarda, Shift+Supr lo
  olvida) y en el inspector la ☆ de cada fila y los interruptores «Guardados para host» (sin navegar: cambian la
  tabla). Viaja con el sync (`porHost` en `sync.js`, por `clave=valor`; `VIAJAN` en `sincronizar.js`). Sin sección en
  Ajustes (se administra desde el inspector y la paleta). **Las cinco herramientas de URL están hechas.**
  Ojo en las vistas: `onclick = e => a && b` devuelve `false` y **cancela el clic** (los checkbox no cambiaban): llaves.
  1. **Inspector de la URL** (un atajo, p. ej. `Ctrl+Alt+L`, o clic derecho en la URL de la barra de título): las partes
     separadas (esquema, host, puerto, ruta, hash; cambiar host o puerto abre la misma ruta en otro lado); los query
     params en una tabla editable y decodificados (editar, agregar, quitar o apagar uno; Enter navega, `Ctrl+Enter` en
     otra ventana; `ids=1&ids=2` en filas; JSON o base64 formateado al lado); «Copiar como»: URL limpia, curl (con las
     cookies de la sesión y los encabezados extra), `fetch()`, los params como JSON o un enlace en Markdown.
  2. **Copiar como curl/fetch cualquier petición**, no solo las que fallan: las últimas fetch/XHR de la página (método,
     ruta, estado, tiempo) del CDP ya conectado en las páginas de desarrollo, con copiar como curl o fetch y repetir.
     Reutilizar el curl de `reporte.js`.
  3. **Decodificar JWT** de un param, una cookie, el storage o `Authorization`: el payload legible, `exp` como fecha y
     «vencido hace 5 min». En el inspector, en Almacenamiento (`Ctrl+Alt+S`) y en Detalles.
  4. **Params guardados por host** (`?debug=true`, `?lang=en`…): interruptores desde el inspector o la paleta, por host
     como los mocks, con el sync.
  5. **«Abrir esta ruta en…»** otro host conocido (historial, nombres de puertos), con la misma ruta y params: es
     navegar, no la redirección de peticiones que se descartó.
- **Sacar una versión** (la última, 0.25.0, el 22 de diciembre de 2026: Bitwarden (claves en el desplegable, código de verificación, passkeys, guardar al entrar, la bóveda con el escudo y `Ctrl+Shift+Y`, el submenú del clic derecho), el botón y el catálogo de extensiones, sin «Abierta desde» en una pestaña y la línea de la aislada continua; la 0.24.1, el 21 de diciembre de 2026: arreglos de seguridad (bloqueador de ventanas, cookies de las colecciones, remoto del sync, sha256 de la actualización, permisos de un iframe de localhost); la 0.24.0, el mismo día: modo zen o clásico, el recorrido desde Acerca de y los nombres de perfil sin punto al principio; la 0.23.0, el mismo día: los ajustes en su propia ventana o pestaña, preguntar si reiniciar, seguir donde lo dejaste, abrir en el último perfil y la URL a medida; la 0.22.0, el mismo día: pestañas opcionales con tres estilos, la barra libre en Ajustes › Apariencia (editor, cualquier comando como botón, separadores, tamaño, controles a la izquierda, nombres), los ajustes por grupos con buscador y localhost con la URL entera; la 0.21.0, el mismo día: colecciones de Bruno en Probar una API, en YAML y `.bru`, con entornos, variables, pruebas y ejecutar todas; la 0.20.0, el mismo día: probar una API, guardar una respuesta como mock, el visor dentro de Peticiones y con SOAP, y la documentación en la web; la 0.19.0, el mismo día: el visor de JSON y XML y las respuestas vacías explicadas; la 0.18.0, el mismo día: sincronizar con argonauta-server, con «Cuenta y equipos» y certificados propios, los botones de la barra ordenables e IndexedDB en las sesiones guardadas; la 0.17.1, el mismo día: la tarjeta de novedades y las capturas al día; la 0.17.0, el 20 de diciembre: volver al inicio en la misma ventana con la casa y `Alt+Inicio`, los atajos configurables en Ajustes › Atajos, `Ctrl+Tab` mientras Ctrl está apretado, `F5` y los ajustes entre procesos; la 0.16.0, el mismo día: la ventana aislada como modo incógnito, con su pastilla, la línea a rayas y la tarjeta que explica qué es, sin guardar claves ni favicons y borrada al cerrarla; la 0.15.0, el 18 de diciembre de 2026: la tarjeta que pregunta y `alert`/`confirm`/`prompt` propios, las sesiones de otros sitios recordadas por defecto, Meet, los permisos de a uno en ⓘ, favicons en los marcadores, perfiles que se ordenan, avisos de desarrollo solo en localhost y la barra de 38 px; la 0.14.0, el mismo día: la barra del inicio y de `Ctrl+L` rediseñada, las búsquedas legibles en el historial, preguntar los permisos y el candado verde; la 0.13.0, el mismo día: el aviso de «la página no responde», compartir pantalla, rutas lentas en los mocks y `ventana.js` dividido; la 0.12.0, el mismo día: el buscador, imprimir y PDF, la barra (candado, dominio resaltado, sin título, personalizable), preguntar antes de cerrar, historial de todas las páginas por perfil, guardar imagen y enlace, y las ventanas de la última vez en su perfil; la 0.11.2, el mismo día: `Ctrl+Tab` presionado deja abierto el grid y las flechas cambian de fila, el número encendido en la ventana con el foco, Ajustes › Autocompletado y el engranaje; la 0.11.1, el mismo día: tras el login pregunta solo por el usuario y la clave, y en un login con credenciales se puede pasar a lo ya escrito; la 0.11.0, el mismo día: autocompletar los campos con lo ya escrito, con una ✕ para quitarlo; la 0.10.0, el mismo día: las descargas (`Ctrl+J`), con su lista, preguntar o guardar directo y carpeta por sitio; la 0.9.1, el mismo día: tras `Ctrl+Tab` el teclado queda en la página; la 0.9.0, el mismo día: el panel de IA (`Ctrl+Alt+A`), con Claude Code programando en la carpeta del proyecto y los chats web en pestañas separadas, y Ajustes › IA; la 0.8.1, el mismo día: comparar textos marca las palabras que cambian, no la línea entera, y puede ignorar mayúsculas; la 0.8.0, el mismo día: las utilidades (`{ }`, `Ctrl+Alt+J`), la llave con una entrada por ventana y Electron 45.8.2; la 0.7.2, el 17 de diciembre: una sola vista de herramientas a la vez, «Buscar actualizaciones» en Acerca de y el aviso de versión cada 6 horas; la 0.7.1, el mismo día: el menú de herramientas de desarrollo (la llave), las vistas superpuestas que se abren quedan encima y arreglos de DevTools y extensiones en Windows; la 0.7.0, el 16 de diciembre: las herramientas de URL (inspector,
  peticiones, otro host, parámetros guardados) y el formulario de marcadores; la 0.6.0, el mismo día: la interfaz, la ayuda, el README y la web en inglés
  y en español, con el inglés por defecto; la 0.5.1, el mismo día: inicio con el perfil y los comandos, historial
  en su vista con Ctrl+H, paleta por categorías, Ctrl+N en el mismo perfil y el RPM con `bun run instalar`; la 0.5.0, el 15 de diciembre de 2026: perfiles como en Firefox con color e ícono,
  sync entre máquinas con git con secretos cifrados y conflictos en Ajustes › Sincronización, `.argonauta-perfil`,
  bienvenida con «Tus máquinas» y novedades; la 0.4.11, el 14 de diciembre: visor de ventanas con Ctrl+Tab, números de ventana con
  Ctrl+1…9, vistas superpuestas creadas al usarlas (~40 % menos RAM), archivos locales y el título sin «argonauta» en las
  páginas; la 0.4.10, almacenamiento, capturas responsive, actualizar desde el
  aviso y la bienvenida con cuatro pasos; ventana.js separado en módulos; la 0.4.9, aviso de versión nueva, reporte de
  error, lista de errores con su stack, accesibilidad y QR): subir `version` en `package.json`, commit, push,
  esperar que pase `pruebas` y **después** la etiqueta `vX.Y.Z` (el workflow `version` publica el instalador y el
  AppImage). La 0.4.3 se etiquetó antes de que pasaran las pruebas; desde la 0.4.4, primero las pruebas.
- **Sin probar a mano por el usuario:** las sesiones guardadas con su backend Java. Ya confirmó (diciembre de 2026) el
  menú de lado de las DevTools, restaurar las ventanas al volver a abrir argo y los toasts. Sin probar a mano: los
  detalles de las peticiones, el aviso del HMR con Vite de verdad y los encabezados extra.
- **Descartada** (diciembre de 2026): redirigir peticiones de un host a otro (staging → `localhost:8080`).
- **Frecuencia de las versiones**: varias el mismo día está bien; en el trabajo del usuario actualizan en cuanto avisa.
- `/tmp/argonauta-<pid>` sobrevive al cierre: Chromium escribe `Local State`/`Preferences` después del `exit` de Node (se limpia al arrancar).

- El usuario confirmó a mano (diciembre de 2026) que funcionan los botones laterales del ratón (`app-command`, no se
  pueden simular en el sandbox) y el ícono en el menú y la barra de tareas.
