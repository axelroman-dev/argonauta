# argonauta: contexto para agentes

Navegador minimalista para Linux con Electron 45, inspirado en tinyweb.so. `main.js` es la entrada y el resto está en
`src/` (ver Arquitectura); las funciones y los atajos se documentan en `README.md`. Se usa sobre todo para desarrollo en localhost.

## Convenciones
- Responder en español.
- Todo con **bun**: `bun install`, `bun start <url>`, `bun link` (instala `argonauta` y `argo`), `bun run dist` (AppImage).
- Commits sin atribución a Claude/Codex/Anthropic.
- Ninguna dependencia además de Electron (ni en `src/`: CommonJS con `require`, sin compilar).

## Decisiones tomadas (no volver a discutir)
Un resumen por decisión. **Antes de tocar una de estas partes, leer su archivo en `notas/`**: ahí están el porqué, lo que se probó y se descartó,
y los detalles de Electron que ya costaron trabajo. Al decidir algo nuevo: el detalle en `notas/`, y aquí una línea.

### Reglas que valen siempre
- **Al agregar un atajo o comando:** la clave en `DEF` (`atajos.js`), el comando en `CMDS` (`ordenes.js`, en su categoría), la fila en `KEYS` (`teclas.js`), y si es
  de desarrollo, en `TOOLS` (`ordenes.js`). Un botón de la barra, en `barra.js` y en `GUARDA` (`titulo.html`). Las dos páginas de documentación (`docs/docs/`, `docs/es/docs/`) y los dos README, a la vez.
- **Una tarjeta nueva sobre la página:** `tarjeta.js`, y el módulo en `deHerramienta()`. Al usar algo nuevo de `win`, agregarlo en `Pestana`; en diálogos y menús, `real(win)`.
- **Un dato nuevo:** por perfil (`porPerfil`, `P`) o de la máquina (`ajustes.json`; si no debe viajar, fuera de `COMPARTIDOS` y de `sync.js`). Con secretos, permisos 600.
- **Textos:** en español con `t('…')` (main) o `{{…}}` (vistas) y su traducción en `en.json` (`bun run claves`). En un módulo que importa `t`, no usar `t` como nombre local.
- **Seguridad:** la página también escribe en la consola (un `arg:` no es de fiar: lo sensible se confirma en el mundo aislado 1001 y las claves nunca llegan a la página
  hasta elegirlas); no se ejecuta código de una colección ni se le mandan cookies a otros sitios; los nombres de perfil y repo no empiezan con punto; el remoto del sync no puede
  empezar con `-` ni ser `ext::`; sin `digest` sha256 no se actualiza solo; los programas del usuario, solo de rutas absolutas.
- **Fecha y pedido:** «pedido del usuario» en una nota quiere decir que ya eligió: no proponer lo contrario sin un motivo nuevo.

### Ventanas, pestañas e inicio → `notas/ventanas.md`
- `argo` sin URL abre el inicio (pastilla del perfil, cuatro botones y marcadores; el historial, solo al hacer clic en la barra, y se va al salir de ella). Los marcadores, en tarjetas, lista o íconos, del perfil (`marcadoresInicio`). En la barra de título, ni «argonauta» ni el campo de la URL: el foco, en el buscador del centro. `Alt+Inicio` vuelve a él en la misma ventana.
- Pestañas opcionales, apagadas por defecto (tres estilos). Una pestaña es una ventana entera en un `View` de una `BaseWindow` compartida (`Marco`, `Pestana`). Sin ellas, cada página en su ventana.
- `target=_blank` y `window.open` sin tamaño abren otra ventana que adopta la página de Chromium; con tamaño, un popup de ese tamaño que también es de argonauta (no pestaña, no se recuerda, se cierra con su madre) para tener el gestor y las passkeys.
- Arrastrar una pestaña fuera de la barra la pasa a otra ventana (`arrastre.html`, con el puntero capturado); a la barra de otra ventana del perfil, a esa (en Wayland, esperando que el puntero entre en ella).
- `Ctrl+Tab`: visor en grid por uso reciente mientras Ctrl está apretado (sin `preventDefault`: se pierden los `keyUp`). Números de ventana y `Ctrl+1…9`.
- El incógnito es la ventana aislada (sesión propia, no guarda nada, morada); `--temp`, lo mismo para todo el proceso.
- Ventanas de la última vez, por perfil; se ofrecen solo si se enciende (o «seguir donde lo dejaste»). Si la última que se cerró estaba en blanco, queda vacío: se vuelve al inicio. `Ctrl+Shift+T` reabre. Sin URL, con perfiles con nombre, pregunta cuál abrir en una ventana propia (`elegir-perfil.js`; «No volver a preguntar», y General lo vuelve a encender); si no, el último perfil usado.
- Modo zen o clásico: no se guarda, se deduce. «Siempre encima» no se puede en Wayland. Una ruta que existe se abre como `file://`, en el perfil temporal.

### Perfiles, sesiones y sync → `notas/perfiles-y-sync.md`
- Un solo proceso dueño por perfil (pid + socket); el segundo le pasa la URL y sale. Lo temporal, en `/tmp/argonauta-<pid>`, en disco (Electron no carga extensiones en memoria).
- Perfiles con nombre como los de Firefox: datos propios, sin herencia; `.argonauta-perfil` lo elige por carpeta. Globales: la interfaz, los avisos y las extensiones.
- El principal recuerda las sesiones de los sitios externos (se puede apagar); las cookies de sesión de localhost se guardan 30 días al salir, solo en el principal.
- Sesiones guardadas (`Ctrl+Alt+U`): cookies, storages e IndexedDB por `host:puerto`.
- Sync: una conexión a la vez (repo o servidor); «Cambiar a…» la reemplaza. Sus claves (`.clave`, `.cuenta`), envueltas por el llavero (`llavero.js`; en Windows su clave vive en `Local State`, que es temporal: `fijar()` la conserva en `llavero-windows.json`); `argo --sync` desde bun se relanza en Electron para abrirlo. git solo guarda; `sync.js` fusiona a tres vías y los conflictos los decide el usuario. Secretos cifrados con una frase por repo. argonauta-server (`server/`) es otro transporte, solo https,
  con correo y contraseña; sus etiquetas `server-v*` no llevan versión de GitHub.

### Contraseñas y formularios → `notas/contrasenas.md`
- Las contraseñas de argonauta (`gestor-propio.js`), por defecto; o Bitwarden por su CLI (`bw serve`, no por extensión), o KeePassXC por su protocolo de navegador (`keepassxc.js`, al socket, cifrado con `nacl.js` a mano), o ninguno: `gestores.usar`, de cada perfil (`PG`). Todos hablan como Bitwarden (`principal()`). La de argonauta: cada cuenta cifrada aparte con una clave que guarda el llavero del sistema (o una contraseña maestra opcional; no Argon2: Electron no lo trae) y que viaja con el sync. KeePassXC solo da las cuentas del sitio abierto: la bóveda muestra esas, sin borrar; el código y las passkeys los hace él (`get-totp`, `passkeys-*`, solo https).
- Qué cuentas se sugieren en un sitio, como Bitwarden: dominio base por defecto, o host, empieza por o exacta (`gestores.coincidencia`, del perfil; la regla de la cuenta gana). KeePassXC decide por su cuenta.
- Las claves del gestor y las de prueba (`usuarios.json`) van en el mismo desplegable, en grupos distintos; en localhost (`local()`, también 127.x), solo las de prueba (pedido del usuario; el gestor, en el clic derecho, la bóveda y los códigos). El de autocompletar es otro.
- «¿Guardar el inicio de sesión?» ofrece un solo lugar: en localhost, Usuarios de prueba; afuera, el gestor (sin gestor, Usuarios de prueba en un perfil con nombre). Nunca en aisladas ni con `--temp`.
- En localhost, la tarjeta de la bóveda (botón, `Ctrl+Shift+Y`, paleta) empieza por los usuarios de prueba del sitio, editables ahí; un botón pasa a la bóveda (pedido del usuario).
- La bóveda rellena el login de la página (una cuenta de otro sitio pregunta antes), filtra por carpeta y escanea el QR de la página para el código (`leerqr.js`, a mano, de una captura).

### Lo que pasa en una página → `notas/paginas.md`
- localhost recibe todos los permisos; los demás preguntan (`permisos-pagina.js`, excepción a «sin preload»). Bloqueador de ventanas fuera de localhost.
- Enlaces a una aplicación (`claude://`, `x-github-desktop-auth://`): fuera de localhost, «¿Abrir…?» en la tarjeta cada vez (`abrirApp()`); nunca `file:` ni `ms-msdt:`.
- Certificado inválido fuera de localhost: «Continuar de todos modos» en la página de error, confirmado en la tarjeta de argonauta y recordado por host:puerto y huella (`certificados.json` del perfil, sin sync).
- Tarjeta propia para permisos, `alert`, `confirm` y `prompt`; «¿salir sin guardar?» sigue siendo del sistema (Electron decide de forma síncrona).
- Vigilante propio de página colgada (el evento `unresponsive` no llega). Página de error propia, sin reintento automático.
- Descargas: pregunta siempre, salvo que se diga que no; «Abrir» no ejecuta nada. Imprimir es una tarjeta (sin impresoras `print()` falla callado).
- Menú contextual mínimo y nativo; la única excepción es el submenú de Bitwarden. El portapapeles es asíncrono en Electron 45.
- Respuestas vacías y el visor de JSON y XML se pintan encima de la página, en el mundo 1001. El candado abre solo la conexión y el certificado.

### Herramientas de desarrollo → `notas/desarrollo.md`
- DevTools dentro de la ventana, interceptando los mensajes del frontend; `isDevToolsOpened()` da `false` con las de dentro: el estado es `dtv`. Cerrarlas dentro de su evento tumba a Electron.
- Red, CPU, región, móvil, mocks y bloqueos van por CDP (`session.enableNetworkEmulation` no tiene efecto). CORS vuelve a crear la vista, solo en localhost.
- Avisos (toasts) de desarrollo solo en localhost; los que llegan solos se pueden apagar por tipo. Los errores y el estado HTTP, en la barra; las simulaciones, en la segunda fila.
- La llave es de la página; `{ }` son utilidades sueltas, sin red. Una herramienta a la vez (`front()`).
- Probar una API usa los formatos de Bruno (YAML y `.bru`) y solo reescribe el bloque que cambió. Las cinco herramientas de URL están hechas.
- Extensiones: catálogo propio de las probadas; antes de sumar una, cargarla y ver que su service worker arranca.
- Bloqueador de anuncios propio (`anuncios.js`; uBlock Origin y uBO Lite no funcionan en Electron 45): EasyList y EasyPrivacy por dominio, en `onBeforeRequest`; encendido, nunca en localhost ni IP privadas; su botón (`blq`, a la derecha) y tarjeta (`bloqueador.js`) con lo cortado y el interruptor del sitio; también ⓘ. Frena las ventanas de anuncios (`$popup`): se niegan o, si las mandan después, se cierran; y por cómo se abren (clic en una capa transparente o fuera de un enlace hacia ese sitio: `sospechosa()`), con «Abrirla».
- **Descartado:** detectar puertos en escucha, redirigir peticiones a otro host, scripts de colecciones, OAuth 2, firma de AWS, gRPC y WebSocket en la API.

### Ajustes, barra, marcadores e historial → `notas/ajustes-y-barra.md`
- Los ajustes van en su propia ventana, o en una pestaña si hay pestañas; las simulaciones de cada ventana no van ahí. Otro proceso que los cambia llega solo (`ajustes.vigilar()`).
- «¿Borrar?» de los ajustes es un diálogo propio (`confirmDel` en `marco.html`; con él abierto, Esc es suyo: `arg:cfd:`), no en la fila ni el `confirm()` del sistema.
- Mocks, URLs bloqueadas y encabezados son una entrada, «Reglas por sitio», con pestañas (`data-g` en `marco.html`; siguen siendo tres secciones). `credenciales` se ve como «Usuarios de prueba». Lo común a las secciones de opciones, en `opciones.html`.
- La URL se edita en su campo de la barra de título (la vista `barra.html`, encima); flotante solo si ahí no se ve. Sin lugar, los botones van al menú ⋯ (`cabe()`), no la URL.
- Barra libre (orden, lados, comandos, tamaño); cerrar no se oculta. La URL que se edita va en texto normal: colorearla tapaba el cursor.
- Marcadores e historial tienen su propio buscador; en `Ctrl+L`, al escribir, hasta 3 marcadores en su grupo, encima del historial. El historial se filtra por fechas (la última visita; «Borrar estas» en los ajustes). Visitas por sitio (`visitas.json`, dominio general; localhost e IP por puerto): ordenan las sugerencias y dan «Más visitados» en el inicio (del perfil, apagado). Favicons solo de lo guardado o visitado (`iconos.json`), al visitarlo; borrar del historial los quita. Tarjeta por sitio en los ajustes: `sitios.html`.
- El buscador decide en `busqueda()`, sin sugerencias: nada sale antes de Enter.
- Las novedades se escriben en `src/novedades.json` (es y en, no en `en.json`): las muestra la bienvenida y, bajadas de la etiqueta, la tarjeta de la versión nueva. Al cambiarlas, subir su `version`.
- Versión nueva: en grande al abrir argonauta (una vez por versión, sus novedades y actualizar); mientras se trabaja, solo un chip `↑ 0.30.0` en la barra (pedido del usuario).
- Los `select` de todas las vistas, con estilo propio y su lista dibujada por argonauta (`select.html`, `appearance: base-select`), que `vistas.js` agrega al final de cada una.
- **Descartado:** tema claro o colores propios, una barra por perfil, secuencias de teclas y esquemas Vim.

### Panel de IA → `notas/ia.md`
- Apagado por defecto. Chat web (la página oficial de cada servicio, sesión propia) y agente (el CLI `claude`), en dos pestañas de un panel. No ve la página ni se le manda nada solo.
- Claude Code: sin modo «saltar permisos», la carpeta la confirma siempre el usuario, y lo suyo se muestra como texto.

### Empaquetado, web, idiomas y versiones → `notas/proyecto.md`
- El nombre no cambia. `docs/` es la web pública (GitHub Pages, sin compilar; Cloudflare pone el HTTPS): no poner ahí notas internas.
- Inglés por defecto, aunque el sistema esté en español. La clave de cada texto es el español; una traducción no puede traer comillas ni `< > &`.
- Windows: instalador NSIS sin firmar. Lo que cambia por sistema, en `src/rutas.js`; las pruebas corren también en `windows-latest`.
- El `.desktop` no lleva `--no-sandbox`; el ícono de la ventana en Wayland sale de él.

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
    El 22 de diciembre de 2026, de 1021 a ~820: `ordenes.js` (las listas de la paleta y de la llave; las acciones le llegan) y `rellenar.js` (el desplegable de los login, los códigos y el submenú de Bitwarden).
    **Una tarjeta nueva sobre la página** se hace con `tarjeta.js` (`tarjeta(x, VISTA, 'pre', op)`: crearla, mostrarla, cerrarla, sus
    avisos `arg:pre:` y `run('función', datos)`), y los programas del usuario (`bw`, `claude`) se buscan con `ejecutables.js`.
  - Datos: `perfiles.js` (dueño único, socket, sesiones, permisos), `extensiones.js`, `mocks.js`, `usuarios.js`,
    `historial.js`, `gestores.js`, `gestor-propio.js` y `keepassxc.js` con `nacl.js` (contraseñas), `llavero.js` (el del sistema: la bóveda y las claves del sync), `ajustes.js` (se lee `ajustes.prefs`: `save()` lo reemplaza), `sync.js` (sin Electron, también la CLI) y `sincronizar.js` (el sync en el navegador), `red.js` (`webRequest` por sesión,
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
- Con la sesión del escritorio bloqueada no hay foco ni `requestAnimationFrame`: fallan los toasts, `Ctrl+Tab`, las descargas y la versión nueva. Correrlas con `env -u WAYLAND_DISPLAY xvfb-run -n <número> -s "-screen 0 1920x1080x24" …` (la pantalla de siempre de Xvfb es de 640×480 y hace fallar tres) y `--ozone-platform=x11` al final (cada corrida en paralelo, con su número). Si el entorno trae `ELECTRON_OZONE_PLATFORM_HINT` o `XDG_SESSION_TYPE=wayland`, quitarlos también (`env -u …`): si no, Electron intenta Wayland igual y sale sin decir nada en stdout (así se corre también `capturas.js`).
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

## Sacar una versión
Subir `version` en `package.json` (y las novedades de `src/novedades.json`, con su `version`), commit, push, **esperar que pase `pruebas`** y después la etiqueta `vX.Y.Z`: el workflow
`version` publica el instalador y el AppImage. Varias el mismo día está bien. La última, 0.34.0 (30 de diciembre de 2026); lo que trajo cada una, en `notas/proyecto.md`.

## Pendiente
- **argonauta-server, modo empresa**: planeado, sin empezar (`notas/perfiles-y-sync.md`).
- **Sin probar a mano por el usuario:** las sesiones guardadas con su backend Java, los detalles de las peticiones, el aviso del HMR con Vite de verdad y los encabezados extra.
- `/tmp/argonauta-<pid>` sobrevive al cierre: Chromium escribe `Local State`/`Preferences` después del `exit` de Node (se limpia al arrancar).
- Los botones laterales del ratón (`app-command`) no se pueden simular en el sandbox; el usuario confirmó a mano que funcionan, igual que el ícono en el menú.
