# Lo que pasa en una página

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

- **La página no responde** (18 de diciembre de 2026, `colgada.js`): un vigilante propio, porque el evento `unresponsive` de Electron no llegó
  con una página bloqueada 14 s (probado). Tras un clic, una tecla, recargar o navegar, la página tiene 6 s para contestar a
  `mainFrame.executeJavaScript` (`webContents` esperaría a que termine de cargar). «Recargar» usa `forcefullyCrashRenderer` y recarga
  en `render-process-gone`: una recarga normal se queda esperando. No avisa con un diálogo abierto (`-run-dialog`, interno de
  Electron), al imprimir ni con las DevTools abiertas (un breakpoint).
- **La tarjeta que pregunta** (18 de diciembre de 2026, pedido del usuario: los chips de la segunda fila pasaban desapercibidos; `dialogo.js` +
  `dialogo.html`): los permisos y «¿guardar la clave?», arriba al centro de la página, sin bloquearla ni tomar el foco (`focusOnNavigation:
  false`: una vista nueva lo toma al cargar) y sin atender clics en los primeros 400 ms. También `alert` y `confirm` (se reemplaza `-run-dialog`, interno
  de Electron) y `prompt` (Electron no lo tiene: `dialogo-pagina.js`, un preload con `sendSync`), que sí oscurecen la página y toman el foco.
  «¿Salir sin guardar?» y los de cerrar siguen siendo del sistema (Electron decide el `beforeunload` de forma síncrona); los popups de OAuth, también.
- **Compartir pantalla** (18 de diciembre de 2026, `compartir.js`): `setDisplayMediaRequestHandler` en `guard()`. En Wayland, `getSources` abre el
  portal, que ya es el selector; en X11 y Windows, tarjeta propia. Permitido también en sitios externos (elige el usuario cada vez);
  la cámara y el micrófono se preguntan. Las pruebas reemplazan las fuentes: el portal y la captura reales, a mano.
- **Permisos y popups:** localhost recibe todos los permisos y acepta certificados propios (solo si la página de arriba también es localhost: un iframe de localhost dentro de otro sitio pregunta o se niega como ese sitio; revisión de seguridad del 21 de diciembre de 2026); los sitios externos,
  los inofensivos. **La cámara, el micrófono, la ubicación, las notificaciones y leer el portapapeles se preguntan** (18 de diciembre de
  2026, pedido del usuario; `permisos.js`; antes se negaban): con la tarjeta de `dialogo.js`, solo con https, por origen (un marco de otro
  sitio, aparte). Valen en esa sesión; en un perfil con nombre, lo permitido va a su `ajustes.json` (`permisos`, sin sync) y lo negado
  no. ⓘ los lista, cada uno con Preguntar, Permitir o Bloquear (mismo día, pedido del usuario; antes, un botón que los olvidaba todos): lo
  bloqueado ahí sí se guarda en un perfil con nombre (`!camara`). Electron no tiene «preguntar», solo sí o no, y eso rompía Google Meet (el usuario lo vio: con un «granted» y los
  dispositivos sin nombre, decía que no había y no pedía nada): `permisos-pagina.js`, un preload de las páginas https, contesta
  `prompt`/`default` sin decidir y avisa el cambio. Es la excepción a «sin preload ni IPC», que sigue para las vistas internas.
  **Bloqueador de ventanas** (21 de diciembre de 2026, revisión de seguridad: Electron no trae el de Chrome y una página abría todas las que quisiera): fuera de localhost, cada ventana que abre la página necesita un clic o una tecla en los últimos 5 s (`input-event`) y lo gasta; si no, toast con «Abrirla» (solo GET).
  **Un clic, varias ventanas** (30 de diciembre de 2026, lo vio el usuario: un botón de un sistema del trabajo abre dos servlets con `window.open`, un XML y un PDF, y solo salía el XML): el clic vale para las que la página abre en ese momento, 1 s desde la primera y hasta 5; las que vienen después, no. En la red privada (10.x, 192.168.x, 172.16-31.x), como en localhost: sin bloqueo. Chrome deja una por clic, pero ahí se permite el sitio para siempre; aquí no hay esa lista.
  `window.open` con tamaño (`disposition: 'new-window'` con `features`) es un popup, para OAuth; lo demás, una ventana de argonauta (ver «Sin pestañas»).
  **El popup también es una ventana de argonauta** (23 de diciembre de 2026, lo vio el usuario: el login con Google de claude.ai no
  ofrecía Bitwarden ni la passkey): antes era una `BrowserWindow` de Electron, sin nada de lo que argonauta engancha a una ventana
  (el desplegable, las passkeys, la tarjeta que pregunta, el escudo). Ahora adopta la página como un `target=_blank` (`popup` en
  `open()`): del tamaño de las features más la barra de título, dentro de la pantalla, nunca en una pestaña, sin recordarse (ni para
  reabrir ni su tamaño) y se cierra con la ventana que lo abrió. `window.close()` de la página lo cierra, como siempre en las adoptadas.
- **Enlaces a una aplicación** (26 de diciembre de 2026; el login de Claude Desktop y de GitHub Desktop no volvía a la app): `claude://`, `x-github-desktop-auth://`, `vscode://`, `mailto:`… Electron pide el permiso `openExternal` y, si se da, se lo pasa al sistema; antes `permisos.js` lo negaba fuera de localhost (no estaba en ninguna lista) y el clic no hacía nada. Ahora `abrirApp()` pregunta en la tarjeta («¿Abrir Claude?», con el nombre que da `app.getApplicationNameForProtocol`, o el esquema), cada vez y sin recordarlo ni mostrarlo en ⓘ, como Chrome; en localhost se abre sin preguntar. Nunca los esquemas de la web (`file:`, `javascript:`…) ni los de Windows que ejecutan cosas (`ms-msdt:`, Follina; `search-ms:`), tampoco en localhost. `target=_blank` y `window.open` a uno de esos no abren una ventana vacía: `setWindowOpenHandler` lo niega, pregunta y llama a `shell.openExternal`.
- **Candado** (18 de diciembre de 2026, pedido del usuario): antes de la URL, solo en sitios externos (verde con `https`, también pedido suyo; antes gris; ámbar abierto con `http`, rojo si la página falló
  por su certificado). Abre su propia tarjeta con **solo la conexión y el certificado** (se probó como sección de ⓘ con cookies, permisos y borrar datos, y
  pidió separarlo); usa la vista de ⓘ (`info.candado`). «Más detalles» agrega ahí mismo lo que cubre, la clave, la cadena y la huella. El certificado sale de `setCertificateVerifyProc`, que solo anota (`perfiles.certDe`, por host, sin puerto).
- **Menú contextual:** sí, uno mínimo y nativo (copiar, pegar, copiar o guardar enlace o imagen, atrás/adelante/recargar,
  inspeccionar). Es la única excepción a «sin menús»: nada de ajustes ni opciones en él. También es nativo el del clic
  derecho en el botón de recargar (recargar o sin caché, `reloadMenu`).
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
- **Errores de carga:** página de error propia; Ctrl+R reintenta la URL original. Sin reintento automático: se probó
  (cada 2 s en localhost) y se quitó, el usuario prefiere recargar a mano.
- **Certificados propios fuera de localhost** (23 de diciembre de 2026, pedido del usuario: su Proxmox solo entra por `https://<ip>:8006` con certificado autofirmado, y argonauta no lo abría): la página de error de un certificado (códigos -200 a -299) trae «Continuar de todos modos…», que avisa `arg:cert-seguir`. Como la página también escribe en la consola, main solo actúa si la vista muestra la página de error de esa URL y hay un certificado rechazado para su host:puerto (`perfiles.certRechazado`, anotado en `certificate-error`), y lo confirma en la tarjeta de argonauta (`dlg.elegir`) con para quién es, quién lo emitió y la huella. Aceptado (`confiarCert`), vale solo para ese host:puerto y esa huella: si el servidor cambia de certificado, falla de nuevo. Se guarda en `certificados.json` de la carpeta del perfil (`{ 'host:puerto': [huellas] }`, hasta 4), que no viaja con el sync; en las sesiones temporales y aisladas, solo en memoria. El candado queda en naranja (`acep`: `certDe` da `aceptado` si su huella está entre las aceptadas), no en verde, y su tarjeta dice «Cifrada, pero sin verificar: aceptaste este certificado a mano». En el comentario de `error.html` no escribir el marcador tal cual: su `-->` cierra el comentario y lo de después se ve en la página.
