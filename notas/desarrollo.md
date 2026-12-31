# Herramientas de desarrollo

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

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
- **Bloqueador de anuncios y rastreadores** (30 de diciembre de 2026, pedido del usuario: «uBlock Origin instalado por defecto»). **Probado y
  descartado:** uBlock Origin 1.78.2 (MV2, de su GitHub; ya no está en la Web Store) carga pero no bloquea nada (le faltan `webNavigation`,
  `contextMenus` y `privacy`), y uBO Lite (MV3) se cae al arrancar sin `chrome.commands` (y `declarativeNetRequest` no existe en Electron). Las
  demás (AdGuard, Ghostery, Privacy Badger) usan lo mismo. **Hecho propio, como Brave** (`anuncios.js`): de EasyList y EasyPrivacy solo las reglas
  `||dominio^` (sin opciones, o con tipos de recurso y `third-party`: entonces solo desde otro sitio); las de ruta, `$domain=` y `$~third-party`,
  no. Un dominio con una excepción `@@` vale 0 y no se bloquea, ni sus subdominios aunque un padre esté en la lista (mejor dejar pasar que romper):
  ~102 000 dominios, ~80 ms de compilar, `bloqueador.json` de 2,4 MB en la máquina (sin sync). Se renueva cada 24 h, 8 s después de arrancar
  (`ARGONAUTA_SIN_LISTAS` lo apaga en las pruebas; `ARGONAUTA_LISTAS`, otras URLs). Corta en `onBeforeRequest` de cada sesión (nadie más lo usaba);
  nunca la página principal ni nada desde o hacia localhost, `127.x` o una IP privada. Encendido por defecto; `ajustes.json` → `bloqueador: { on,
  permitidos: [sitio] }`, de la máquina; el sitio, `historial.sitio()`. ⓘ cuenta lo cortado en la página (se reinicia al navegar) y tiene
  «Permitir/Bloquear anuncios en este sitio», que recarga. Sin filtros cosméticos (puede quedar el hueco del anuncio). Con las listas reales:
  CNN, 40 cortadas y la página bien; The Guardian, 10.
  **Su botón y su tarjeta** (mismo día, pedido del usuario: «una pantalla propia y un ícono a la derecha, visible por defecto»): `blq` en
  `barra.js` (el primero del lado derecho, antes de la estrella: pedido del usuario; un orden guardado de antes lo recibe al final de la derecha), un círculo tachado (el escudo ya es de
  la bóveda), con el número de la página (`#blq b`: los `b` de la barra son los botones de la ventana, hay que anular su ancho) y tenue si está
  apagado o permitido. La tarjeta (`bloqueador.js` + `bloqueador.html`, en `deHerramienta()`), debajo del botón como la de ⓘ: el sitio y el número,
  «Bloquear en este sitio» (recarga), los dominios cortados con su cuenta (`anuncios.dominios()`), el interruptor general y «Ajustes…». Se pone al
  día mientras está abierta: `anuncios.alCortar` avisa a la ventana (repinta el botón y la tarjeta, agrupado). Comando `bloqueador` en la paleta, sin atajo.
  **Ventanas de anuncios** (mismo día, pedido del usuario: «los pop molestos»): el bloqueador de ventanas de siempre (`notas/paginas.md`) frena
  las que se abren sin un clic, pero las de anuncios aprovechan el clic en cualquier parte de la página. Con las reglas `||dominio^$popup` (valen
  2: no cortan peticiones; ~930 dominios más, el resto ya estaba) y las normales: en `setWindowOpenHandler`, una ventana hacia esos dominios se niega
  sin avisar; y una que se abrió en blanco (o en un acortador) y la mandan después al anuncio se cierra (`anuncioDespues`: sus navegaciones de
  los primeros 15 s, con la URL de la madre). **Cerrarla o pararla dentro de su propia navegación tumba a Electron** (core dump, probado): se cierra
  30 ms después, fuera del evento. Cuentan en el número del botón y en la tarjeta («dominio ↗»). Los avisos dentro de la página (overlays) son
  otra cosa: harían falta los filtros cosméticos.
  **Por cómo se abren** (mismo día; el usuario mostró su historial de jkanime: cada clic pasaba por `u5s5.com`, `brinkhertzunjustly.com`,
  `veuveatar.cyou`, `*.qpon`: dominios nuevos cada día, las listas no llegan). Como el bloqueador de popups de Brave o uBlock: en el mundo aislado,
  cada `pointerdown` dice si fue en un enlace (`href`) y si cayó en una capa transparente, vacía, `fixed/absolute`, de más de media pantalla
  (`clics()` de `anuncios.js`, se manda con `toString()`: dentro de un template literal se perdían los `\(` de la expresión). Va por la consola con
  una clave por página, que la página no conoce (no puede fingir un clic en un enlace). `sospechosa()`: una ventana que decide la página
  (`foreground-tab` o `new-window`; la rueda y Ctrl+clic son del usuario) hacia otro sitio o en blanco se niega si el clic fue en la capa, o si
  no fue en un enlace hacia ese sitio. Se salvan los popups con tamaño (login con Google, pagos; a esos los cubre `anuncioDespues`), los del mismo
  sitio y un iframe que abre lo suyo. Al negar: aviso «Se bloqueó una ventana que parecía un anuncio» con «Abrirla» (los falsos positivos, p. ej.
  un botón «Compartir» sin tamaño), y cuenta en el botón. Los clics dentro de un iframe no se ven (el reproductor de video suele serlo): su ventana
  hacia otro sitio se niega, que es lo que se quiere en esas páginas.
- **Mocks y CORS:** `mocks.json` por host (como `usuarios.json`), respondido por CDP (`Fetch`) solo en las URLs que
  coinciden. `Ctrl+Shift+X` vuelve a crear la vista con `webSecurity: false`, solo en localhost, y se reactiva al salir.
  **Ruta lenta** (18 de diciembre de 2026): una regla de mocks con `real: true`, no un archivo ni una sección aparte: la petición va
  al servidor (`Fetch.continueRequest`) `retraso` ms más tarde, y el preflight enseguida. Con su propio chip.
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
  `ordenes.js`: por grupos, cada una con su atajo y una línea de ayuda); ⓘ solo conserva «Copiar como texto». **Una a la vez** (17 de diciembre de 2026, pedido del usuario: se acumulaban): al abrir el menú, ⓘ, Problemas, el inspector, almacenamiento, marcar o una sección de los ajustes, `front()` en `ventana.js` cierra las otras y sube la nueva encima. Incluye una revisión rápida de **accesibilidad** (`a11y` en `PERF`).
  **Problemas** (`detalle.html`): dos pestañas, peticiones que fallaron y errores de la consola; en las páginas de
  desarrollo los errores salen del CDP (`Runtime.exceptionThrown`, `consoleAPICalled`, `Log.entryAdded`: `dev` en
  `emulacion.js` habilita `Runtime` y `Log` una vez por conexión y después de la emulación: antes la retrasaban y la red
  simulada fallaba), con su stack; en las demás, del evento `console-message`. El clic en `● 3`
  abre esa lista (antes, las DevTools). **Reporte de error** (`Ctrl+Alt+R`, `report()`): Markdown al portapapeles y
  `.md` + captura en `~/Imágenes/argonauta`; quita los secretos (`redact`). **Versión nueva** (`version.js`): el último
  release de GitHub, cada 6 horas (`CADA`, al arrancar y con la app abierta: `vigilar()`; siempre consulta, sin caché, también al pulsar «Actualizar», para bajar la más nueva aunque el aviso sea de otra: pedido del usuario, 18 de diciembre de 2026) y, desde el 23 de diciembre de 2026 (pedido del usuario: «discreta al trabajar y en grande cuando se abre»), en vez del toast: en la primera consulta del proceso (`check(true)`) la tarjeta `#act` de `bienvenida.html` con las novedades de esa versión y el botón (una vez por versión: `grande`; no si ya hay otra tarjeta o una pregunta), y siempre el chip `↑ 0.30.0` en la fila de arriba de la barra (`pendiente()`), que la abre. Las novedades se bajan una vez por versión de `raw.githubusercontent.com/<repo>/<etiqueta>/src/novedades.json` (sin tocar el workflow), se validan (`novedades.leer`: textos acotados, enlaces solo a secciones conocidas) y se pintan como texto (`**negrita**`); un parche sin novedades propias trae las de antes: se muestran solo si su `version` es mayor que la instalada. El avance de la descarga va en la tarjeta (`instalar(say)`); cerrada, en toasts. Actualizar desde la tarjeta anota `bienvenida` con la versión nueva: al reiniciar no se repiten. Solo empaquetado (`ARGONAUTA_RELEASES` para las pruebas), tipo de aviso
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
  o entre cambios; en una ventana angosta la URL se queda, desde el 22 de diciembre de 2026); el nombre se pone desde el inspector de la URL («Darle un nombre…»), la paleta o un clic en la marca. La barra de
  URL flotante (`Ctrl+L`) muestra el texto normal: el host resaltado en azul (una copia coloreada debajo de un texto
  transparente) se quitó el 16 de diciembre de 2026 a pedido del usuario, porque tapaba el cursor.
- **Sin detección de puertos:** se probó listar los puertos en escucha (de `/proc`) en la barra de URL y se quitó:
  salía más ruido (bases de datos, servicios del sistema, Docker sin nombre) que ayuda. En su lugar, historial.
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
- **Probar una API** (21 de diciembre de 2026, pedido del usuario; `api.js` + `api.html`, `Ctrl+Alt+H`): sale de main con `session.fetch` y la sesión que tendría esa URL en la ventana (sin CORS, y los
  mocks no la tocan). Lee un curl pegado (`curl.js`). **Al estilo de Bruno** (mismo día, pedido del usuario; antes, «no es Postman: sin colecciones ni variables»): colecciones en **los formatos de Bruno**, no uno propio, para
  que la carpeta sirva en los dos y viva en el repo del proyecto. `bru.js` (leer y escribir, sin efectos: al guardar **solo se reescribe el bloque que cambió**), `colecciones.js` (el disco; `colecciones.json` por perfil, 600, sin sync:
  carpetas abiertas, entorno elegido y valores de las secretas, que nunca van a la colección) y `peticion.js` (variables, herencia, autenticación, cuerpo, pruebas). **No se ejecuta código de una colección** (viene de un repo ajeno): sus peticiones llevan tus cookies solo a localhost o al host de la página abierta (las escritas a mano, siempre), así «Ejecutar todas» no puede leer un sitio donde tienes sesión y mandarlo afuera; las
  expresiones son rutas (`res.body.x`), y los scripts se conservan y se avisan. Los archivos de un multipart, solo de su carpeta. La vista manda rutas: `suya()` las valida contra las colecciones abiertas. Si el archivo cambió por fuera, se pregunta (`vio`).
  Una petición abierta a la vez, con las que tienen cambios marcadas; al cerrar la ventana se pregunta (`cambios`). Borrar va a la papelera. Fuera: OAuth 2, firma de AWS, gRPC y WebSocket.
  **YAML de Bruno** (mismo día, pedido del usuario: sus colecciones son todas `opencollection.yml` y no le abría ninguna): es el de las nuevas; `.bru` sigue sirviendo. `oc.js` tiene la misma interfaz que `bru.js` (`formato()` en `colecciones.js` elige) y
  el mismo modelo, con `o` en cada par para lo que no se edita. `yaml.js`, a mano por no sumar dependencias: `poner` cambia una clave y deja las demás líneas igual; sin anclas ni etiquetas (error con la línea). Se comparó con la librería `yaml` (150 000 casos al azar).
  «Abrir…» acepta también una carpeta con varias colecciones, o una de adentro.
- **Guardar como mock** (21 de diciembre de 2026): una respuesta de Peticiones o de Probar una API pasa a ser la primera regla del host de la página (`mocks.deRespuesta`), con su query exacta. No las cortadas ni binarias.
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
- **Nombre por puerto** (el inspector de la URL, la paleta o un clic en su marca verde): `ajustes.json` → `nombres: { "localhost:5173": "Panel" }`; la paleta en
  modo `nombre` para escribirlo.
- **Descartada** (diciembre de 2026): redirigir peticiones de un host a otro (staging → `localhost:8080`).
