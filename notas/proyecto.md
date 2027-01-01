# Empaquetado, web, idiomas y versiones

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

- **Alias `argo`:** se descartó `ar` porque choca con binutils, y se probó `arg`.
- **Ícono:** la vela del Argo (`build/icon.svg`, elegida entre tres propuestas; antes una órbita). `argo --escritorio`
  instala el `.desktop` y el ícono en `~/.local/share`: en Wayland el ícono de la ventana sale del `.desktop`
  (app_id `argonauta`), no de la opción `icon` de la ventana, que solo usa X11.
- **Separado de la terminal:** `argo` se separa por defecto; `--fg` lo deja en primer plano con los mensajes.
- **AppImage:** el `.desktop` no lleva `--no-sandbox` (`appImage.executableArgs: []`); el `AppRun` de electron-builder
  lo agrega solo si `unshare -Ur true` falla (Ubuntu 24.04). Probado en Fedora: arranca con el sandbox activo.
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
- **Consola cerrada** (22 de diciembre de 2026, lo reportó un usuario de Windows): un `console.*` del proceso principal sin consola da `EPIPE` y Electron lo muestra como «A JavaScript error occurred in the main process»; salió al
  recargar sin caché muchas veces, por un `MaxListenersExceededWarning` pasajero. `navegador.js` ignora los errores de `stdout` y `stderr` y sube el tope de listeners de los `webContents`.
- **Sacar una versión** (la última, 0.35.0, el 1 de enero de 2027: la bóveda rellena el login de la página, escanea el QR de la página para el código de verificación y filtra por carpeta; el sync que gira; los select con estilo propio en todas las vistas; la 0.34.0, el 30 de diciembre de 2026: bloqueador de anuncios y de sus ventanas, con su botón y tarjeta; un clic abre varias ventanas; marcadores del inicio en tres formas y «Más visitados»; historial por fechas; borrar en un diálogo; la 0.33.0, el mismo día: elegir el perfil al abrir, en una ventana propia, con «No volver a preguntar»; la 0.32.3, el 28 de diciembre de 2026: un PDF ya no se tapa con «La respuesta llegó vacía» (el visor de Chromium deja el `<body>` sin nada); la 0.32.2, el 27 de diciembre de 2026: en Windows, la clave del llavero (safeStorage) ya no se pierde al cerrar argonauta, y el llavero con las funciones asíncronas de Electron; la 0.32.1, el 26 de diciembre de 2026: los enlaces a una aplicación (`claude://`, `x-github-desktop-auth://`) se preguntan con «¿Abrir…?» en vez de negarse; la 0.32.0, el mismo día: la pastilla «Principal» del perfil principal (si hay otros) y, en localhost, solo los usuarios de prueba en el desplegable de los login; la 0.31.0, el 24 de diciembre de 2026: elegir qué cuentas se sugieren en un sitio, como Bitwarden (dominio base, host, empieza por o exacta), por perfil en Ajustes › Contraseñas; la 0.30.0, el 23 de diciembre de 2026: las novedades de una versión nueva en grande al abrir (y un chip mientras se trabaja), «Continuar de todos modos» con un certificado propio fuera de localhost, el inicio con la barra de título despejada, la pastilla del perfil que abre el selector y volver al inicio si lo último cerrado estaba en blanco; la 0.29.0, el mismo día: los códigos de verificación y las passkeys de KeePassXC, soltar una pestaña en la barra de otra ventana para pasarla ahí, y Wayland reconocido sin `--ozone-platform` (siempre encima, compartir pantalla); la 0.28.0, el mismo día: KeePassXC como gestor de contraseñas (por su protocolo de navegador, cifrado NaCl a mano), el popup de un login (entrar con Google) como ventana de argonauta con el gestor y las passkeys, y las passkeys de GitHub; la 0.27.1, el mismo día: en localhost, la tarjeta de la bóveda empieza por los usuarios de prueba del sitio, editables ahí; la 0.27.0, el mismo día: las contraseñas de argonauta, por defecto (bóveda cifrada con el llavero del sistema, contraseña maestra opcional, viaja con el sync), «¿Guardar?» con una sola opción, cambiar de gestor con confirmación, el desplegable y la bóveda accesibles, y las claves del sync en el llavero; la 0.26.1, el 22 de diciembre de 2026: la URL se edita en su campo de la barra, arrastrar una pestaña fuera la pasa a otra ventana, el menú ⋯ en una ventana angosta, los favicons que se perdían y el error EPIPE en Windows; la 0.26.0, el mismo día: el historial por día con hora e íconos, Usuarios de prueba y Autocompletado en tarjetas por sitio, Reglas por sitio, Bitwarden de cada perfil y una sola conexión de sync; la 0.25.0, el mismo día: Bitwarden (claves en el desplegable, código de verificación, passkeys, guardar al entrar, la bóveda con el escudo y `Ctrl+Shift+Y`, el submenú del clic derecho), el botón y el catálogo de extensiones, sin «Abierta desde» en una pestaña y la línea de la aislada continua; la 0.24.1, el 21 de diciembre de 2026: arreglos de seguridad (bloqueador de ventanas, cookies de las colecciones, remoto del sync, sha256 de la actualización, permisos de un iframe de localhost); la 0.24.0, el mismo día: modo zen o clásico, el recorrido desde Acerca de y los nombres de perfil sin punto al principio; la 0.23.0, el mismo día: los ajustes en su propia ventana o pestaña, preguntar si reiniciar, seguir donde lo dejaste, abrir en el último perfil y la URL a medida; la 0.22.0, el mismo día: pestañas opcionales con tres estilos, la barra libre en Ajustes › Apariencia (editor, cualquier comando como botón, separadores, tamaño, controles a la izquierda, nombres), los ajustes por grupos con buscador y localhost con la URL entera; la 0.21.0, el mismo día: colecciones de Bruno en Probar una API, en YAML y `.bru`, con entornos, variables, pruebas y ejecutar todas; la 0.20.0, el mismo día: probar una API, guardar una respuesta como mock, el visor dentro de Peticiones y con SOAP, y la documentación en la web; la 0.19.0, el mismo día: el visor de JSON y XML y las respuestas vacías explicadas; la 0.18.0, el mismo día: sincronizar con argonauta-server, con «Cuenta y equipos» y certificados propios, los botones de la barra ordenables e IndexedDB en las sesiones guardadas; la 0.17.1, el mismo día: la tarjeta de novedades y las capturas al día; la 0.17.0, el 20 de diciembre: volver al inicio en la misma ventana con la casa y `Alt+Inicio`, los atajos configurables en Ajustes › Atajos, `Ctrl+Tab` mientras Ctrl está apretado, `F5` y los ajustes entre procesos; la 0.16.0, el mismo día: la ventana aislada como modo incógnito, con su pastilla, la línea a rayas y la tarjeta que explica qué es, sin guardar claves ni favicons y borrada al cerrarla; la 0.15.0, el 18 de diciembre de 2026: la tarjeta que pregunta y `alert`/`confirm`/`prompt` propios, las sesiones de otros sitios recordadas por defecto, Meet, los permisos de a uno en ⓘ, favicons en los marcadores, perfiles que se ordenan, avisos de desarrollo solo en localhost y la barra de 38 px; la 0.14.0, el mismo día: la barra del inicio y de `Ctrl+L` rediseñada, las búsquedas legibles en el historial, preguntar los permisos y el candado verde; la 0.13.0, el mismo día: el aviso de «la página no responde», compartir pantalla, rutas lentas en los mocks y `ventana.js` dividido; la 0.12.0, el mismo día: el buscador, imprimir y PDF, la barra (candado, dominio resaltado, sin título, personalizable), preguntar antes de cerrar, historial de todas las páginas por perfil, guardar imagen y enlace, y las ventanas de la última vez en su perfil; la 0.11.2, el mismo día: `Ctrl+Tab` presionado deja abierto el grid y las flechas cambian de fila, el número encendido en la ventana con el foco, Ajustes › Autocompletado y el engranaje; la 0.11.1, el mismo día: tras el login pregunta solo por el usuario y la clave, y en un login con credenciales se puede pasar a lo ya escrito; la 0.11.0, el mismo día: autocompletar los campos con lo ya escrito, con una ✕ para quitarlo; la 0.10.0, el mismo día: las descargas (`Ctrl+J`), con su lista, preguntar o guardar directo y carpeta por sitio; la 0.9.1, el mismo día: tras `Ctrl+Tab` el teclado queda en la página; la 0.9.0, el mismo día: el panel de IA (`Ctrl+Alt+A`), con Claude Code programando en la carpeta del proyecto y los chats web en pestañas separadas, y Ajustes › IA; la 0.8.1, el mismo día: comparar textos marca las palabras que cambian, no la línea entera, y puede ignorar mayúsculas; la 0.8.0, el mismo día: las utilidades (`{ }`, `Ctrl+Alt+J`), la llave con una entrada por ventana y Electron 45.8.2; la 0.7.2, el 17 de diciembre: una sola vista de herramientas a la vez, «Buscar actualizaciones» en Acerca de y el aviso de versión cada 6 horas; la 0.7.1, el mismo día: el menú de herramientas de desarrollo (la llave), las vistas superpuestas que se abren quedan encima y arreglos de DevTools y extensiones en Windows; la 0.7.0, el 16 de diciembre: las herramientas de URL (inspector,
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
- **Frecuencia de las versiones**: varias el mismo día está bien; en el trabajo del usuario actualizan en cuanto avisa.
