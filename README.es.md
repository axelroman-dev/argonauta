# argonauta

[English](README.md) · **Español**

Navegador minimalista para Linux y Windows hecho con Electron. Como el argón: inerte, sin extras.
Una ventana sin marco con una barra de título mínima (título de la web, minimizar, maximizar, cerrar) y la página. Una página por ventana (Ctrl+N abre otra; las pestañas son opcionales). Nada de menús (salvo uno contextual mínimo) ni telemetría; extensiones, solo las que instales.

**Documentación:** [argonauta.axelroman.dev/es/docs](https://argonauta.axelroman.dev/es/docs/), también desde la paleta y Ajustes › Acerca de.

La interfaz está en inglés y en español: Ajustes › General › Idioma (Automático sigue al del sistema; se aplica al
reiniciar). ¿Otro idioma? Copia `src/idiomas/en.json`, tradúcelo y abre un PR.

![argonauta con una app en localhost: título y URL en la barra, y los estados activos (mocks, URLs bloqueadas, CPU lenta) como chips](docs/capturas/es/principal.png)

## Instalar

- **Windows:** descarga `argonauta-<versión>-setup.exe` de la [última versión](https://github.com/axelroman-dev/argonauta/releases/latest)
  y ábrelo. Se instala para tu usuario (sin permisos de administrador) y crea los accesos directos en el escritorio y
  en el menú Inicio. Como no está firmado, SmartScreen avisa de un «editor desconocido»: «Más información» ›
  «Ejecutar de todas formas». La configuración queda en `%APPDATA%\argonauta` (donde dice `~/.config/argonauta`).
- **Linux:** el `.AppImage` de la misma página (ver [Empaquetar](#empaquetar)), o desde el código con bun (abajo).

## Uso

```sh
bun install
bun start example.com
bun link                     # instala los comandos `argonauta` y `argo` en ~/.bun/bin
argo --escritorio            # lo agrega al menú de aplicaciones, con su ícono (opcional)
argo                         # ventana en blanco: la barra de URL, el perfil, comandos y marcadores
argo localhost:5173          # -> http://localhost:5173
argo github.com              # -> https://github.com
argo docs/index.html         # -> file:///…/docs/index.html (un archivo o carpeta que exista)
```

`argo --escritorio` instala `argonauta.desktop` y el ícono (la vela) en `~/.local/share`, para que argonauta aparezca
en el menú de aplicaciones y su ventana tenga ícono en la barra de tareas (en Wayland lo toma de ahí). Si mueves el
proyecto, vuelve a correrlo. `argo --escritorio quitar` los quita.

`argo` se separa de la terminal: el prompt vuelve al instante y cerrar la terminal no cierra el navegador.
Con `argo --fg` se queda en primer plano y muestra los mensajes (útil para depurar).

![La página de inicio (argo sin URL, o Alt+Inicio): la pastilla del perfil, el buscador, los botones de comandos, marcadores, historial y ajustes, y los marcadores por carpeta](docs/capturas/es/inicio.png)

Si una URL no carga (host inexistente, servidor caído), se muestra una página de error con el motivo;
`Ctrl+R` reintenta y `Ctrl+L` permite corregirla.
Si el servidor responde sin cuerpo (el 404 o el 500 pelado de una API), en lugar de una ventana en blanco se ven el
estado, qué suele significar y botones para reintentar o inspeccionarla; un 204 muestra un aviso.

Las respuestas JSON y XML se abren como un árbol con colores y secciones que se pliegan: `Ctrl+F` busca también en lo
plegado, al pasar por una fila se copia su ruta o su valor, los enlaces se pueden abrir, los números grandes conservan
todos sus dígitos y «Original» vuelve a la vista simple del navegador. Se apaga en Ajustes › Apariencia.

`argo --help` muestra el uso y los atajos. Si la URL lleva parámetros, ponla entre comillas:
`argo 'localhost:8080/app?id=5&debug=true'`.

Sin protocolo se agrega `http://` para localhost/127.0.0.1 y `https://` para lo demás.
Una ruta a un archivo o carpeta que existe se abre como `file://`: relativa a la carpeta actual en la línea de
comandos; en la barra de URL, absoluta o con `~` (`~/proyecto/index.html`). Se abre en el perfil temporal.

En la barra de URL, lo que no es una dirección se busca: `clima mañana`, `node.js`. Con `?` delante busca siempre
(`?github.com`), y con `/` al final abre un host de una palabra (`backend/`). Nada se envía al buscador hasta pulsar Enter.

## Atajos

| Tecla            | Acción                              |
| ---------------- | ----------------------------------- |
| `Ctrl+N`         | Ventana nueva en blanco, en el mismo perfil, con la barra lista (en una ventana sin página, la barra no se cierra: `Esc` la vacía) |
| `Ctrl+Shift+N`   | Ventana aislada (como incógnito) con esta página |
| `Ctrl+Alt+N`     | Otra ventana con esta página, con el mismo perfil (o la misma sesión aislada) |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Visor de ventanas: un grid con miniatura, número, título y host, por uso reciente. Un toque rápido vuelve a la ventana anterior sin mostrarlo; sin soltar `Ctrl`, aparece: las flechas o `Tab` eligen, soltar `Ctrl` va a la elegida (un número va directo) y `Esc` cancela. En la paleta, «Ir a: …» las lista en árbol (cada una seguida de las que abrió su página), con sangría |
| `Ctrl+1` … `Ctrl+9` | Ir a la ventana con ese número. Con más de una ventana, cada una lleva su número en la barra y en el título del sistema (barra de tareas, Alt+Tab); al cerrar una, su número queda libre para la próxima |
| Rueda / `Ctrl`+clic | Abrir el enlace en otra ventana (también `Shift`+clic y el menú contextual) |
| `Ctrl+H`         | Historial del perfil: buscar y abrir (`Shift+Supr` borra una; borrar todo, en Ajustes › Historial) |
| `Ctrl+D`         | Guardar la página en marcadores o editar su marcador: nombre, URL y carpeta (o una nueva). También la estrella de la barra de título |
| `Ctrl+J`         | Descargas: abrir, mostrar en la carpeta, pausar o volver a descargar |
| `Ctrl+P`         | Imprimir la página o guardarla como PDF |
| `Ctrl+Shift+B`   | Buscar en marcadores, agrupados por carpeta: Enter abre, `Ctrl+Enter` en otra ventana; «Organizar en carpetas…» lleva a los ajustes |
| `Ctrl+Shift+P`   | Paleta de comandos: busca cualquier acción por su nombre (sin tildes) y la ejecuta, con su atajo al lado |
| `Ctrl+L`         | Editar la URL en la barra de título, como con un clic en ella (Enter confirma; Esc o clic fuera cierra) |
| `Alt+←` / `Alt+→` | Atrás / adelante (también las flechas de la barra de título y los botones laterales del ratón) |
| `Alt+Inicio`     | Volver a la página de inicio en esta misma ventana (también la casa de la barra de título); `Alt+←` regresa a la página |
| `Ctrl+W`         | Cerrar la ventana                   |
| `Ctrl+T`         | Pestaña nueva, si las enciendes en Ajustes › Apariencia › Pestañas (sin ellas, ofrece encenderlas) |
| `Ctrl+RePág` / `Ctrl+AvPág` | Pestaña anterior o siguiente |
| `Ctrl+Shift+T`   | Reabrir la última ventana cerrada, con su historial (atrás y adelante); al empezar, las ventanas de la última vez |
| `Ctrl+R` / `F5`  | Recargar (también el botón junto a las flechas, que mientras carga detiene; su clic derecho o Shift+clic, sin caché). Mientras la página carga, una franja corre bajo la barra de título |
| `Ctrl+Shift+R` / `Ctrl+F5` | Recargar sin caché (avisa con un toast abajo a la derecha; la normal no avisa) |
| `Ctrl+Alt+L`     | Inspector de la URL: partes, parámetros, JWT decodificados y copiar como curl o fetch |
| `Ctrl+Alt+K`     | Parámetros guardados de este host (`?debug=true`, `?lang=en`): prenderlos o apagarlos en la URL |
| `Ctrl+Alt+O`     | Abrir esta ruta en otro host o puerto (la misma ruta, query y hash) |
| `Ctrl+Alt+H`     | Probar una API: enviar peticiones y guardarlas en colecciones de Bruno, con entornos y variables |
| `Ctrl+Alt+Q`     | Peticiones: las últimas fetch y XHR, para copiarlas como curl o fetch o repetirlas |
| `Ctrl+Alt+J`     | Utilidades: JSON, Base64, JWT, hash, UUID, fechas, colores, regex, comparar textos… |
| `Ctrl+Alt+A`     | Chat con IA al lado de la página: Claude Code en tu proyecto, o Claude, ChatGPT, Copilot o Gemini (apagado hasta que eliges uno) |
| `Ctrl+Alt+S`     | Almacenamiento: ver y editar localStorage, sessionStorage y cookies |
| `Ctrl+Alt+R`     | Reporte de error: captura, información, errores y peticiones en Markdown, sin secretos |
| `Ctrl+Alt+I`     | Información de la página: carga, Web Vitals, servidor, framework, almacenamiento (también el botón ⓘ) |
| `Ctrl+F`         | Buscar en la página (Enter siguiente, Shift+Enter anterior, Esc cierra) |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom (también `Ctrl`+rueda); fuera del 100 % se ve en la barra, clic lo restablece |
| `F11`            | Pantalla completa                   |
| `Ctrl+B`         | Alternar borde fino                 |
| `Ctrl+Shift+L`   | URL junto al título: siempre → al cambiar → nunca |
| `Ctrl+U`         | Usuarios de prueba del login        |
| `Ctrl+Alt+U`     | Sesiones guardadas del sitio: cambiar de usuario sin iniciar sesión, o guardar la actual |
| `Ctrl+Alt+P`     | Ventana nueva en otro perfil (cada uno con sus cookies, marcadores, mocks…); escribir un nombre lo crea |
| `Ctrl+,`         | Ajustes (o el botón de la barra de título) |
| `Ctrl+Shift+U`   | Ajustes › credenciales de prueba |
| `Ctrl+Shift+Supr` | Borrar los datos de este sitio y recargar |
| `Ctrl+Shift+D`   | `prefers-color-scheme`: sistema → oscuro → claro |
| `Ctrl+Shift+M`   | Tamaño de la página: móvil 375×812 → tablet 768×1024 → 1280×800 → 1440×900 |
| `Ctrl+Shift+S`   | Captura de lo visible (portapapeles y `~/Imágenes/argonauta`) |
| `Ctrl+Shift+Alt+S` | Captura de la página entera, con scroll incluido |
| `Ctrl+Alt+M`     | Capturas de lo visible en móvil, tablet y escritorio, de una vez |
| `Ctrl+Shift+O`   | Red simulada: normal → 3G lento → sin conexión |
| `Ctrl+Shift+C`   | CPU más lenta: normal → 4× → 6× |
| `Ctrl+Shift+G`   | Región (idioma y zona horaria): sistema → Nueva York → Madrid → UTC → Tokio → Calcuta → El Cairo |
| `Ctrl+Shift+X`   | Desactivar o activar CORS en esta ventana (solo localhost) |
| `Ctrl+Shift+K`   | Ajustes › extensiones |
| `Ctrl+Shift+Y`   | La bóveda de contraseñas (con un gestor encendido) |
| `Ctrl+Shift+A`   | Siempre encima (solo X11; ver abajo) |
| `Ctrl+Shift+E`   | Copiar la URL de red (IP local en lugar de localhost) |
| `F12` o `Ctrl+Shift+I` | DevTools dentro de la ventana, acopladas como en Chrome: su menú ⋮ › «Dock side», `Ctrl+Shift+D` y su divisor funcionan, y el lado se recuerda |
| `Alt+F12`        | DevTools a la derecha → abajo → a la izquierda → en otra ventana |
| `F1`             | Ver los atajos (Esc o clic cierra)  |

Todos se cambian en **Ajustes › Atajos** (salvo `Ctrl+Tab` y `Ctrl+1` … `Ctrl+9`): clic en uno y presiona la combinación nueva. También se le puede
poner uno a un comando que no trae, o quitarlo: la tecla le llega entonces a la página (útil si tu app usa `Ctrl+K` o `Ctrl+P`). La paleta, la
ayuda (`F1`) y los textos muestran los tuyos. Quedan en `atajos`, en `ajustes.json`, y viajan con el sync.

Para mover la ventana, arrastra la barra de título. En una ventana angosta, los botones que no caben pasan al menú `⋯`.

Dentro de un editor de la página (`contenteditable` o un iframe), `Ctrl+B` y `Ctrl+U` le llegan a la página
(negrita y subrayado) en lugar de ser atajos.

## La primera vez

Al abrir argonauta por primera vez (sin `ajustes.json`) aparece una bienvenida de cinco pasos: qué es, los atajos
esenciales, lo que avisa y revisa mientras desarrollas, tus máquinas (los perfiles y conectar un repo para el
[sync](#sync-entre-máquinas-git)) y una configuración inicial de un clic (agregarlo al menú de aplicaciones, instalar React, Vue o Redux
DevTools y el modo de la URL). Se puede saltar (Esc) y volver a ver desde la paleta: «Bienvenida». Quien ya la vio en
una versión anterior ve, una vez, una tarjeta con las novedades (también en la paleta: «Novedades»).

## Páginas y permisos

- **Autocompletar los campos:** lo que escribes y envías en un campo se ofrece la próxima vez, debajo de él, al hacer clic, al
  escribir o con ↓. Clic, Enter o Tab lo ponen; la ✕ (o `Shift+Supr`) lo quita; Enter sin elegir nada envía el formulario como
  siempre. Solo en localhost y en los perfiles con nombre, por sitio, en `campos.json` (texto plano, solo legible por ti; no viaja con
  el sync). Nunca contraseñas, códigos, tarjetas ni los campos con `autocomplete="off"`; tampoco los que están dentro de un iframe.
  En Ajustes › Autocompletado se ve todo lo guardado, por sitio y campo, y se borra un valor, un campo, un sitio o todo; ahí también se apaga.
- **¿Guardar el usuario y la clave?** Al entrar en un login de localhost o de un perfil con nombre (`--perfil=`), si el
  formulario desaparece (el login funcionó), una tarjeta sobre la página pregunta si guardarlos en Usuarios de prueba: el
  desplegable del login los ofrece (también con `Ctrl+U`). Si ya estaban guardados, no pregunta; «Nunca en este sitio» no
  vuelve a preguntar ahí (`noGuardar` en `ajustes.json`). La sesión (cookies y storage) se guarda solo si tú lo haces, con
  `Ctrl+Alt+U`. En los sitios externos no pregunta nunca: `usuarios.json` es texto plano, para
  usuarios de prueba.
- **En un login con usuarios guardados**, el primer foco muestra las credenciales; si escribes, o haces clic otra vez en el campo,
  pasa a lo que ya escribiste ahí (el autocompletado), para entrar con otro usuario.

- **Clic derecho:** menú mínimo según dónde se hace: cortar, copiar, pegar y seleccionar todo en un campo; copiar
  el texto elegido, un enlace o una imagen; si no hay nada de eso, atrás, adelante y recargar. Siempre está «Inspeccionar».

- **Popups:** `window.open` con tamaño (los de OAuth, pagos…) abre un popup de ese tamaño, con `window.opener`, que se
  cierra con su ventana; es una ventana de argonauta, así que entrar ahí (con Google, por ejemplo) tiene el desplegable de los login y las passkeys. `window.open` sin tamaño y los enlaces o formularios con `target=_blank` abren otra ventana
  de argonauta, con `window.opener`, el nombre de la ventana y, en un formulario, el POST (como los botones de reportes
  de Jasper). Los PDF se ven con el visor de Chromium (con descarga e impresión). Esas ventanas llevan el chip
  «↖ Abierta desde «título»» (clic: se va a esa ventana; «ya cerrada» si no está); en «Ir a» de la paleta van justo
  después de ella, con sangría, y en el visor de `Ctrl+Tab`, con «↖» antes del título. Las que abres tú (rueda, `Ctrl`/`Shift`+clic) no lo llevan.
- **Imprimir y PDF** (`Ctrl+P`): papel, orientación y si lleva los fondos; se recuerdan. «Guardar como PDF» sigue las reglas de las
  descargas y queda en su lista; un PDF abierto se guarda tal cual. «Imprimir…» abre el diálogo del sistema. Si la página define su
  tamaño (`@page`), manda el suyo. Sin impresoras, el botón «Imprimir» de una página (`window.print()`) abre esta tarjeta.
- **Descargas** (la flecha de la barra de título, `Ctrl+J` o la paleta): la lista con su avance y velocidad;
  pausar, seguir o cancelar; y, al terminar, abrir, mostrar en la carpeta, copiar la ruta o volver a descargar. **Pregunta dónde guardar
  cada archivo** salvo que lo apagues (el interruptor de la lista, o Ajustes › Descargas). Esas acciones van en el menú ⋯ de cada archivo; «Guardar siempre aquí» guarda todo lo de ese
  sitio en esa carpeta, sin preguntar (por ejemplo, los reportes de tu backend). Al guardar directo, si el nombre ya existe agrega `(1)`:
  no pisa nada. Una ventana que se abrió solo para descargar (un reporte con `target=_blank`) se cierra sola. Lo que vino de un POST no se
  puede volver a descargar desde la lista: hay que generar el reporte otra vez. Los programas se muestran en su carpeta, no se ejecutan. La
  lista se conserva en localhost y los perfiles con nombre; la de otros sitios, si se recuerdan sus sesiones; si no, se olvida al salir (los archivos se quedan). Al cerrar
  argonauta con algo bajando, pregunta antes.
- **Otra ventana:** el clic con la rueda, `Ctrl`+clic o `Shift`+clic en un enlace, `target=_blank`, y «Abrir enlace
  en otra ventana» del menú contextual, lo abren en otra ventana de argonauta con el mismo perfil (la sesión de localhost, el perfil
  con nombre o la sesión aislada de esa ventana); `Ctrl+Alt+N` hace lo mismo con la página actual.
- **Pestañas, opcionales** (apagadas por defecto; Ajustes › Apariencia › Pestañas, la bienvenida o `Ctrl+T`): varias páginas en una
  ventana, cada una con todas sus herramientas. Los enlaces que abren otra página van en una pestaña junto a la tuya; con
  la rueda o `Ctrl`+clic, en segundo plano; con `Shift`+clic, en una ventana. `Ctrl+1`…`Ctrl+9` van por su lugar,
  `Ctrl+Tab` a la anterior que usaste, `Ctrl+W` cierra la pestaña y `Ctrl+Shift+W` la ventana. Se ordenan arrastrándolas; si las sueltas fuera de la barra pasan a su propia ventana, y en la barra de otra ventana del mismo perfil, a esa (también la única de su ventana);
  con clic derecho se duplican, se pasan a una ventana nueva (sin recargarlas) o se cierran las otras. Cada perfil y cada
  sesión aislada tiene su ventana. Tres estilos: **arriba** (la tira sobre la barra), **una sola barra** (dentro de la barra de siempre:
  la de la vista muestra la URL y las demás son chips a sus lados) y **abajo** (debajo de la página); también dónde se abren las
  nuevas, a cuál ir al cerrar una, la ✕, el ancho y si preguntar al cerrar una ventana con varias.
- **Visor de ventanas** (`Ctrl+Tab`): las ventanas de argonauta como tarjetas, con su miniatura, número, título y host,
  por uso reciente. Un toque rápido vuelve a la anterior sin mostrarlo; sin soltar `Ctrl`, aparece: las flechas se mueven por el grid (↑ y ↓ cambian de fila), `Tab`
  pasa a la siguiente y soltar `Ctrl` va a la elegida; un número va directo y `Esc` cancela. Con más de una ventana, cada una lleva su número en la barra
  (encendido en la que tiene el foco) y en el título del sistema, y `Ctrl+1`…`Ctrl+9` va a ella.

  ![Visor de ventanas (Ctrl+Tab): tres ventanas del mismo panel como tarjetas con su miniatura, número, título y host; la elegida, resaltada](docs/capturas/es/ventanas.png)
- **Permisos:** localhost recibe los que pida (cámara, micrófono, ubicación, notificaciones…). Los sitios externos
  solo los inofensivos (pantalla completa, escribir en el portapapeles, bloquear el puntero). La cámara, el micrófono, la
  ubicación, las notificaciones y leer el portapapeles se preguntan con una tarjeta sobre la página, si el sitio va por https; el resto se rechaza.
  La respuesta vale hasta cerrar argonauta; en un perfil con nombre, lo permitido se recuerda. ⓘ lista los
  del sitio, cada uno con Preguntar, Permitir o Bloquear (en un perfil con nombre, lo bloqueado ahí también se recuerda).
- **`alert()`, `confirm()` y `prompt()`:** con la tarjeta de argonauta, que dice qué sitio habla. Enter acepta, Esc cancela y, desde el
  segundo, se puede callar a la página hasta que navegue. `prompt()`, que Electron no trae, también funciona (no dentro de un iframe).
- **HTTPS en localhost:** se aceptan certificados propios (mkcert, `vite --https`). En otros hosts, un certificado
  inválido muestra la página de error; si es uno propio de un equipo que conoces (Proxmox, un router o un NAS por IP), «Continuar de todos modos»
  pide confirmar y lo recuerda para ese host y puerto, fijado a su huella: si el certificado cambia, vuelve a preguntar.
- **Autenticación HTTP** (usuario y clave del servidor, o de un proxy): se piden en un diálogo; Esc cancela.
- **Cambios sin guardar:** si la página lo pide (`beforeunload`), pregunta antes de recargar, salir de ella o cerrar la ventana.
  También pregunta al cerrar una ventana donde Claude Code está trabajando, o la última con algo bajando. Cada pregunta se puede
  apagar con «…y no volver a preguntar», y se enciende otra vez en Ajustes › Avisos y preguntas.
- Si el proceso de la página se cae (por ejemplo, sin memoria), se muestra una página de error; `Ctrl+R` la recarga.
- **La página no responde:** si tras un clic o una tecla no contesta en unos 6 segundos, un aviso ofrece «Recargar» (termina su
  proceso y la vuelve a abrir) o «Esperar». No avisa con las DevTools abiertas ni con un `alert` en pantalla.
- **Compartir pantalla** (`getDisplayMedia`): siempre eliges qué se comparte, en cualquier sitio: en Wayland, con el diálogo del
  escritorio; en X11 y Windows, en una tarjeta con las pantallas y las ventanas (en Windows, también el audio del equipo).

## Ajustes

`Ctrl+,` o el botón de la barra de título abre el panel de ajustes, con una sección para cada cosa, por grupos en la barra lateral
(Navegador, Tus datos, Desarrollo, Más). El buscador de arriba busca dentro de todas: elegir un resultado abre su sección y marca la opción.

![Panel de ajustes, sección Mocks de API: reglas por host con método, ruta, estado y retraso, y el cuerpo JSON de una de ellas](docs/capturas/es/ajustes.png)

- **Modo** (Ajustes › Apariencia y la bienvenida): **Zen**, lo esencial (cada página en su ventana, la barra de siempre), o **Clásico** (pestañas arriba,
  como cualquier navegador). Cambiar algo a mano lo vuelve **Personalizado**. La bienvenida se vuelve a ver desde la paleta o en Ajustes › Acerca de.
- Los ajustes se abren en su propia pestaña, a todo el tamaño, con las pestañas encendidas, o en su propia ventana sin ellas (una sola: `Ctrl+,` o el
  engranaje van a ella). Si una opción necesita reiniciar para verse (el idioma, encender o apagar las pestañas), pregunta si reiniciar ya; al volver, las
  ventanas se abren donde estaban.
- **General:** el idioma, lo que se ofrece al abrir argonauta (también preguntar qué perfil abrir y abrir en el último perfil usado, encendidos: sin URL ni `--perfil` ni
  `.argonauta-perfil`), las sesiones de otros sitios, la carpeta de configuración y el menú de
  aplicaciones (como `argo --escritorio`).
- **Búsqueda**: el buscador de la barra de URL. DuckDuckGo por defecto, Google, Bing, Brave Search, Ecosia o uno tuyo, con `%s` en su URL
  donde va lo que se busca (`https://ejemplo.com/buscar?q=%s`).
- **Descargas**: preguntar siempre o guardar directo, la carpeta, una carpeta por sitio (sin preguntar) y si los PDF se ven en el visor o se
  descargan. Son de esta máquina (`descargas` en `ajustes.json`): no viajan con el sync.
- **Marcadores** (desde el buscador, `Ctrl+Shift+B` › «Organizar en carpetas…», o la paleta): en árbol, con carpetas dentro de otras. Se edita el nombre y la URL en el lugar,
  se arrastran por el asa (sobre una carpeta van dentro; sobre un marcador, antes de él), y el botón de abrir los
  abre en la ventana (`Ctrl`+clic o la rueda, en otra). El buscador filtra por nombre, URL o carpeta.
- **Apariencia:** el editor de la barra de título, una barra de muestra con los botones de verdad: se arrastran para ordenarlos o pasarlos
  al otro lado de la URL, y a la bandeja de abajo para ocultarlos (sus atajos siguen); un clic en uno de la bandeja lo trae de vuelta. Con el
  teclado, `Shift+←`/`Shift+→` los mueven y `Supr` los oculta; «Volver a la barra de siempre» lo deshace todo. De «Más botones» se agrega
  cualquier comando de la paleta como botón (los más usados con su ícono, los demás con su inicial), separadores y espacios flexibles;
  arrastrarlos a una bandeja los quita. Debajo, el tamaño (compacta, normal o grande: 32, 38 o 44 px), el lado de los botones de la
  ventana (derecha o izquierda), la URL (ocupa lo libre, ajustada al texto, o a medida: se arrastra su borde derecho en la muestra, en proporción a la
  barra; entonces los espacios flexibles la mueven, uno a cada lado la centra) y los nombres junto a los íconos (nunca, algunos: un clic en uno de la muestra, o todos). La pastilla del perfil también se mueve. También con clic derecho en
  cualquier botón de la barra, y su último ítem abre este editor. El título de la página viene oculto (al pasar el ratón por la URL se ve) y
  sale solo si no hay URL a la vista; aquí se enciende. Además, la URL junto al título, JSON y XML, y las pestañas (encenderlas, estilo y opciones).
- **Botón de inicio** (en Apariencia, o con clic derecho en la casa): qué hace: ir al inicio en esa ventana (por defecto), abrir una página tuya o una
  ventana nueva. También se puede ocultar; `Alt+Inicio` va siempre al inicio.
- **Marcadores en el inicio** (en Apariencia, o con los tres botones de encima de ellos): tarjetas por carpeta (por defecto), una lista compacta con
  la dirección a la derecha o íconos grandes con el nombre debajo. Cada perfil guarda la suya.
- **Historial**: el del perfil de la ventana, por día, con la hora y el ícono de cada sitio (para buscar y abrir rápido, `Ctrl+H` lo muestra en su propia
  vista, como el buscador de marcadores). Se busca por URL o título y se filtra por fechas (todo, hoy, ayer, los últimos 7 o 30 días, o dos fechas
  elegidas; por la última visita, porque cada página se guarda una vez). Un clic abre la página en la ventana; se puede borrar cada entrada, lo que
  muestra el filtro («Borrar estas») o todo.
- **Perfiles:** una tarjeta por perfil con su color e ícono (se arrastran para ordenarlas, y `Ctrl+Alt+P` sigue ese orden): abrir una ventana en él, editarlo, elegir con qué repo se
  sincroniza y borrarlo; «+ Nuevo perfil» (ver [Perfiles con nombre](#perfiles-con-nombre)).
- **Sincronización:** el repo git o el servidor conectado (uno a la vez), con sus perfiles y su estado; conectarlo, sincronizar ahora o
  desconectarlo (ver [Sync](#sync-entre-máquinas-git)).
- **Sesiones:** las guardadas con `Ctrl+Alt+U`, por sitio (el de la ventana, primero): renombrar (se edita el nombre),
  usarla en esta ventana o borrarla. Sin los valores de las cookies.
- **Avisos y preguntas:** los avisos que llegan solos, por tipo, y las preguntas antes de cerrar.
- **Acerca de** (la última): la versión, el autor, el repositorio y las versiones de Electron y Chromium.
- **Usuarios de prueba** (`Ctrl+Shift+U`): todos, en una tarjeta por sitio, el de la página primero; se buscan por usuario o sitio.
- **Anuncios y rastreadores** (General): los bloquea argonauta mismo, porque uBlock Origin y uBO Lite no funcionan en Electron. Usa EasyList y
  EasyPrivacy (sus reglas por dominio, renovadas cada día), viene encendido y nunca toca `localhost` ni las IP privadas. ⓘ muestra cuántos cortó en
  la página y los permite en un sitio que se rompa; aquí se ven los sitios permitidos, con un botón para actualizar las listas.
  Tiene su botón a la derecha de la barra (🚫, con el número de la página), que abre una tarjeta con los dominios cortados, un interruptor para el
  sitio y otro para todo el bloqueador; también está en la paleta. También frena las ventanas de anuncios que se abren al hacer clic en cualquier
  parte de la página (las reglas `$popup`): la que va directo al anuncio no se abre, y la que se abre en blanco y después va al anuncio se cierra.
  Como los dominios de anuncios cambian cada día, también mira cómo se abrió: si el clic cayó en una capa invisible que tapa la página, o no fue en un
  enlace hacia ese sitio, una ventana hacia otro sitio se bloquea, con «Abrirla» en el aviso por si era buena.
- **Extensiones** (`Ctrl+Shift+K`), **Mocks de API** y **URLs bloqueadas**: editores
  por host (viene puesto el de la página; «También en» lleva a los otros que tienen datos).

Todo se guarda solo, en los mismos archivos de `~/.config/argonauta` (que se pueden seguir editando a mano). Un campo
inválido se marca en naranja y no se guarda hasta corregirlo; si el archivo tiene un error de JSON, la sección lo
muestra y no lo toca. Los mocks y los bloqueos se aplican al guardar en la página abierta, y en las demás al navegar.
Las simulaciones de cada ventana (red, CPU, región, móvil, CORS, esquema de color) no son ajustes: siguen con sus
atajos y sus chips. Esc, `Ctrl+,` o la ✕ cierran el panel.

## Para desarrollar

- **Historial:** las páginas que visitas (con su título) se guardan por perfil, también las de sitios externos: el
  principal en `~/.config/argonauta/localhost/historial.json` y los que tienen nombre en su carpeta (las últimas 1000). Al escribir en `Ctrl+L` aparecen las que
  coinciden (en una ventana en blanco, como al abrir `argo` sin URL, aparecen las últimas con un clic en la barra o ↓, y se van al salir de ella;
  arriba se ve el perfil de la ventana, que con un clic cambia a otro, y debajo los comandos más usados con su atajo);
  las flechas ponen una en la barra, Enter la abre y `Shift+Supr` la borra. Además, lo que se escribe se completa
  en línea con la URL más reciente que empieza igual: primero el host (`loc` → `localhost:5173`) y, después de la
  `/`, la ruta. Lo completado queda seleccionado: Enter lo acepta, `Supr` o `Retroceso` lo quitan y `Tab` o `→` lo
  dejan para seguir escribiendo. Al abrirla, el host se resalta y el cursor queda al final (`Ctrl+A` para reemplazarla entera); al editar, el texto pasa a blanco para leerlo bien.
  Las ventanas aisladas (`Ctrl+Shift+N`) y `--temp` no dejan historial.
  Primero salen los marcadores que coinciden por nombre, URL o carpeta (hasta 3), en su propio grupo: uno que apunta a una IP se encuentra por su nombre.
  Las sugerencias se ordenan por los sitios que más visitas (una visita cuenta al llegar desde otro sitio; las viejas pesan menos; en
  `localhost` y las IP cada puerto es un sitio), y en Ajustes › Apariencia se puede encender la fila «Más visitados» del inicio.
  Los conteos quedan en el equipo (`visitas.json`, junto al historial) y se borran con él.

  ![Barra de URL (Ctrl+L) con el historial filtrado por lo escrito](docs/capturas/es/barra.png)

- **Marcadores:** para no depender del historial, y de cualquier sitio (también los externos y con `--temp`).
  `Ctrl+D` o la estrella de la barra de título abren un formulario con el nombre, la URL y la carpeta, todo editable:
  la carpeta es una de las tuyas o una nueva (`Cliente A/API`, una dentro de otra). Si la página ya está guardada
  (★), el mismo formulario la edita o la quita; en el buscador, ✎ (o `F2`) edita cualquier marcador.
  `Ctrl+Shift+B` es su buscador, aparte de la barra de URL (que sigue siendo solo del historial): agrupados por carpeta,
  con el nombre y la URL debajo, sin tildes. En la ventana en blanco se ven como tarjetas, una por carpeta, debajo de
  la barra (clic abre; `Ctrl`+clic o la rueda, en otra ventana).
  Cada uno lleva el favicon de su sitio, que se toma al visitarlo o guardarlo (hasta entonces, su inicial) y queda en `iconos.json`.
  Se guardan en `~/.config/argonauta/marcadores.json`, que se puede editar a mano:
  `[{ "nombre": "Panel", "url": "http://localhost:5173/" }, { "carpeta": "Cliente A", "marcadores": [ … ] }]`.
- **Estado HTTP:** si el documento responde 4xx o 5xx, la barra de título lo muestra (`500`), aunque la página
  tenga contenido.
- **Candado** (junto a la URL, en los sitios externos): verde si la conexión es segura, ámbar y abierto si es `http://`, rojo si la página no abrió por
  su certificado. Un clic muestra la conexión y el certificado: para quién es, quién lo emitió y los días que le quedan; «Más detalles» agrega los
  dominios que cubre, la clave, la cadena y la huella, y se puede copiar en PEM.
- **Guardar imagen o enlace**: en el menú contextual, con las mismas reglas que las descargas.
- **Información de la página** (el botón ⓘ junto a recargar, `Ctrl+Alt+I` o la paleta): una tarjeta con lo que sirve
  al desarrollar, para no llenar la barra:
  - **Página:** framework detectado (React, Vue, Angular, Next.js, Nuxt, Svelte, jQuery, Vite en desarrollo, con su
    versión si la expone), estado HTTP, protocolo (`h2`, `http/1.1`, TLS), IP y puerto del servidor y tipo de navegación.
  - **Carga:** primera respuesta (TTFB), DOM listo, `load` y las Web Vitals (FCP, LCP, CLS, en verde, amarillo o rojo
    según los umbrales de web.dev), y el peso del documento.
  - **Recursos:** cuántas peticiones y cuánto pesan, por tipo; las que fallaron y los errores de consola.
  - **Encabezados del documento** que importan (`Server`, `Cache-Control`, `Content-Security-Policy`, CORS…).
  - **Almacenamiento:** cookies (cuántas HttpOnly), localStorage y sessionStorage (claves y tamaño), IndexedDB,
    service workers (avisa: pueden servir versiones viejas) y Cache Storage.
  - **Pantalla y ventana:** viewport, DPR, zoom, elementos del DOM, perfil, mocks, encabezados extra y CORS.
  - **Accesibilidad (revisión rápida):** imágenes sin `alt`, campos sin etiqueta (el placeholder no cuenta), botones o
    enlaces sin texto, cuántos `h1` y si los encabezados saltan de nivel, `lang` y `<title>`. El tooltip da ejemplos.
    Para una revisión completa, Lighthouse en las DevTools.

  Con «Copiar como texto». Si está abierta, se pone al día cuando la página termina de cargar. Esc o un clic fuera la
  cierran.
- **Herramientas de desarrollo** (el botón de la llave junto a ⓘ, o la paleta): un menú con las herramientas extra y
  su atajo, por grupos: DevTools, peticiones y errores, almacenamiento, inspector de la URL, parámetros guardados,
  otro host, URL de red, sesiones guardadas, borrar los datos del sitio, reporte de error y capturas responsive.
  Las que tienen pestañas (peticiones y errores, almacenamiento) son una sola entrada, con sus pestañas como botones
  debajo que abren directo en esa. Flechas y Enter, o un clic; Esc lo cierra.
- **Utilidades** (el botón `{ }` junto a la llave, `Ctrl+Alt+J` o la paleta): conversores y generadores sueltos, aparte
  de las herramientas de la página, que sirven también en una ventana en blanco. Convertir: JSON (formatear, minificar,
  ordenar claves, escapar y al revés), JSON a TypeScript, JSON ↔ CSV, Base64, URL, entidades HTML, JWT (con su firma, si
  das la clave), fechas y timestamps, cron (qué significa y sus próximas ejecuciones; con 6 campos, el de Spring), bases
  numéricas y colores. Generar: UUID v4 y v7, contraseñas y tokens, JWT firmados (HS256/384/512, también ya vencidos),
  hash de contraseñas con scrypt (y comprobarlo), hash y HMAC, QR, datos falsos y lorem ipsum. Texto: expresiones regulares, comparar dos
  textos, consultas SQL o JSON (marca las palabras quitadas y agregadas, no la línea entera; puede ignorar mayúsculas), y camelCase, snake_case… con conteo. Todo se calcula en la ventana: nada sale a la red ni se
  guarda, y lo escrito dura hasta cerrarla.
- **Chat con IA** (su botón en la barra de título, `Ctrl+Alt+A` o la paleta; **apagado por defecto**), en un panel a la derecha de la página; el ancho se cambia
  arrastrando su borde. Tiene dos pestañas: cada una se enciende al elegir su servicio (ahí mismo, en la bienvenida o en Ajustes › IA), y cambiar
  de una a otra conserva las dos conversaciones.
  El clic derecho en el botón, o Ajustes › IA, lo oculta:
  - **Agente: Claude Code** trabaja en la carpeta de tu proyecto mientras ves la página. Usa el comando `claude` que ya tienes, con su
    cuenta y su configuración. Sugiere la carpeta del servidor de ese puerto (en Linux) y recuerda la que elijas para cada
    sitio. **Pregunta antes de editar o ejecutar** lo que tu configuración de Claude Code no permita ya, con el cambio o el
    comando exacto a la vista; se pueden aceptar todas las ediciones de una conversación. Puedes adjuntar los errores de la página o
    una captura, detenerlo (Esc) y continuar la última conversación de la carpeta, también la de la terminal (en una copia).
  - **Chat web: Claude, ChatGPT, Copilot o Gemini**: su web, con tu cuenta, en una sesión propia y persistente, la misma en todos los perfiles
    («Cerrar sesiones» en Ajustes › IA la borra). No ven tu página: solo lo que les pegues. Google puede rechazar el
    inicio de sesión desde un navegador como este: usa la opción del correo.

  ![El panel de IA (Ctrl+Alt+A) al lado de la página: Claude Code muestra un cambio en un archivo y pide permiso para hacerlo](docs/capturas/es/ia.png)
- **Errores:** la barra de título cuenta los errores de consola de la página (excepciones, `console.error`,
  recursos que no cargaron): `● 3`. Se reinicia al navegar; el tooltip muestra el último y el clic abre la lista
  (Problemas › Errores): cada uno con su tipo, de dónde viene (`archivo:línea:columna`) y su stack, los iguales juntos
  (`× 5`), con «Copiar» y «Abrir DevTools (Consola)». En localhost y los perfiles con nombre el stack sale del
  protocolo de las DevTools, así que no hace falta tenerlas abiertas.
- **Reporte de error** (`Ctrl+Alt+R`, la paleta o la llave): junta la captura, la información de la página, los
  errores de la consola con su stack y las peticiones que fallaron (como curl, con la respuesta) en Markdown, al
  portapapeles y en un `.md` junto a la captura (`~/Imágenes/argonauta/reporte-…`), para pegarlo en un ticket o
  mandárselo a alguien. **Sin secretos:** `Authorization`, `Cookie`, los encabezados extra y las claves del cuerpo
  (`password`, `token`, `clave`…) salen como `<oculto>`.
- **Avisos (toasts):** abajo a la derecha de la página, hasta 3 a la vez, de 3 s (con el ratón encima no se van;
  un clic los cierra). Azul informa, verde confirma (captura guardada, sesión, marcador), amarillo advierte y rojo es
  un error. En localhost avisan además de:
  - **Peticiones que fallan:** las `fetch` y XHR de la página que responden 4xx o 5xx, o que no llegan
    (`GET /api/users → conexión rechazada: ¿está corriendo?`). Las de un mismo momento van juntas
    («3 peticiones fallaron · la última: …»). No avisan las imágenes ni los scripts (eso lo cuenta `● 3`), las
    canceladas, las bloqueadas ni las de la red simulada sin conexión. **«Detalles»** abre las últimas que fallaron
    en esa ventana (también desde la paleta): la respuesta (JSON y XML como árbol, o el stack del backend), el cuerpo
    de la petición y los encabezados de las dos, con «Copiar como curl» (con las cookies), «Copiar respuesta» y
    «Abrir DevTools (Red)». No hace falta tener las DevTools abiertas cuando fallan. Es la misma ventana que la lista
    de errores (Problemas), en otra pestaña.
  - **Peticiones** (`Ctrl+Alt+Q` o la paleta): la primera pestaña de esa ventana tiene las últimas fetch y XHR de la
    página, también las que funcionaron, con su estado, su tiempo y su respuesta. Cada una se puede copiar como curl o
    como `fetch()` (para la consola de las DevTools, sin los encabezados que pone el navegador) o repetir desde la
    página, con sus cookies. Un JWT en `Authorization` se ve decodificado debajo. **«Editar y enviar»** la lleva a
    «Probar una API», y **«Guardar como mock»** convierte su respuesta en una regla de mocks para el host de la página:
    así sigues trabajando con la API apagada.
  - **Probar una API** (`Ctrl+Alt+H`, la paleta o la llave): un cliente al estilo de [Bruno](https://www.usebruno.com), con
    parámetros, encabezados, cuerpo (JSON, XML, formularios, archivos, GraphQL), autenticación y la respuesta como árbol.
    Pegar un comando curl rellena todo. Usa las cookies de esta ventana y los encabezados extra del host, y no hay CORS.
    Los mocks no la afectan. Las peticiones se guardan en **colecciones**: las mismas carpetas que abre Bruno
    (en YAML, con `opencollection.yml`, o `.bru`), para tenerlas en el repo del proyecto; las nuevas se crean en YAML. Con entornos y variables (`{{base}}`), variables tomadas de una respuesta,
    pruebas sin código (`res.status` · `eq 200`) y «Ejecutar todas». El valor de una variable **secreta** se queda en
    `colecciones.json` de tu perfil, solo para tu usuario, y no va a la colección. No ejecuta los scripts de Bruno (los
    conserva), ni admite OAuth 2, la firma de AWS, gRPC o WebSocket.
  - **CORS:** cuando el navegador bloquea una petición a otro origen, dice cuál y por qué
    (`localhost:8080 no acepta peticiones desde localhost:5173 · falta Access-Control-Allow-Origin`, o que falló el
    preflight), una vez por origen y por página, con «Desactivar CORS» (como `Ctrl+Shift+X`).
  - **Redirecciones** de la página: `Redirigida: /dashboard → /login (302)`, útil cuando el backend te saca por la
    sesión vencida. No las que solo cambian el esquema o la barra final.
  - **Servidor de desarrollo:** «Se cortó la conexión con el servidor de desarrollo (`localhost:5173`): ¿se detuvo?»
    cuando se cierra el WebSocket del HMR (Vite, webpack, Next) sin que la página navegue, y «Volvió el servidor de
    desarrollo» cuando se reconecta. Útil cuando el proceso muere en otra terminal y no lo ves.
  - **Versión nueva de argonauta:** al abrirse y cada 6 horas (solo la versión instalada, no desde el repo) mira el último release
    en GitHub. Si hay uno más nuevo, al abrir argonauta muestra en grande una tarjeta con las novedades de esa versión y el botón de actualizar (una vez por versión);
    mientras trabajas, solo un chip discreto en la barra de título (`↑ 0.30.0`) que abre la misma tarjeta. Si se apaga en los ajustes, no pregunta nada.
    Con el instalador de Windows o el AppImage, **«Actualizar y reiniciar»** la baja (se ve el avance), comprueba que
    sea la del release (tamaño y sha256), pide confirmar, porque argonauta se cierra, y reinicia con ella (siempre la más nueva en ese momento): en Windows corre el instalador en silencio; en Linux pone
    el AppImage nuevo en lugar del actual (hace falta poder escribir en su carpeta). Las ventanas de localhost se
    ofrecen al volver, como siempre. Instalado de otra forma, «Descargar» abre la página del release.
  - **Recargas que no hiciste tú:** «La página se recargó sola» cuando la página llama a `location.reload()` (el HMR de
    Vite o webpack cuando no puede cambiar en caliente) y «Recargada por `argo --reload`». Las de `Ctrl+R` no avisan;
    las de `Ctrl+Shift+R`, sí («Recargada sin caché»).

  Los que llegan solos (los de arriba, la recarga sin caché y el tamaño de la página al redimensionar) se apagan por
  tipo en Ajustes › Avisos y preguntas (`avisos` en `ajustes.json`). Los que responden a algo que hiciste se ven siempre.
  Salen solo en localhost: para un staging en un perfil con nombre, enciende ahí «Avisar también en otros sitios».
- **Ventana aislada** (`Ctrl+Shift+N`, el modo incógnito de argonauta): la misma página en una sesión propia (cookies
  y storage aparte), para tener dos usuarios logueados a la vez. Cada ventana aislada tiene la suya; se borra al
  cerrarla. No guarda historial, claves, autocompletado ni favicons, y no se puede reabrir. `--temp` hace lo mismo con
  todo el proceso.
- **Borrar datos del sitio** (`Ctrl+Shift+Supr`): localStorage, IndexedDB, service workers y caché de ese origen
  (`localhost:3000`), y la caché HTTP de la sesión; después recarga. Las cookies son por host: se van las de todos
  los puertos de ese host.
- **Estados de la ventana** (esquema de color, red simulada, CPU lenta, región, móvil, zoom, siempre encima, mocks,
  URLs bloqueadas, sin CORS, aislada, quién la abrió): se ven en una segunda fila debajo de la barra de título, que
  aparece solo si hay alguno; los que llevan ✕ se quitan con un clic. Todo es de esa ventana, salvo el esquema, que es
  de todas. Los errores de consola (`● 3`) y el estado HTTP (`500`) siguen arriba: llegan solos, y así la página no
  cambia de tamaño en medio de una prueba. En localhost la URL se ve entera, con el host en verde y el puerto
  resaltado (`localhost:5173/pedidos`, sin `http://`). El puerto puede tener un nombre («Panel», desde el inspector de la URL o
  la paleta), que se guarda en `ajustes.json` para todas sus ventanas: sale como una marca verde antes de la URL, y un clic lo
  cambia. Si la URL no está a la vista, la marca dice el host y el puerto (`Panel · 5173`).
- **Ventanas de la última vez:** al salir se guardan las ventanas abiertas con su historial (si se cierran de a una, la última), y cada
  una vuelve a su perfil. `Ctrl+Shift+T` en la ventana en blanco, o «Restaurar las ventanas» en la paleta, las reabre. En Ajustes ›
  General, al abrir argonauta puede salir la ventana en blanco (por defecto), ofrecerlas con un botón o **seguir donde lo dejaste**: como
  en otros navegadores, las vuelve a abrir solo (con una URL, solo esa). Tras actualizar o reiniciar se ofrecen siempre. Se guardan en
  `ventanas.json` (permisos `600`), y las de un perfil con nombre, entre sus datos.
- **Siempre encima:** en Wayland una aplicación no puede ponerse encima de las demás, así que `Ctrl+Shift+A` solo
  avisa: usa el menú de la ventana de tu escritorio (en GNOME, `Alt+Espacio` → «Siempre encima»; en KDE, `Alt+F3` →
  «Más acciones» → «Mantener por encima»). Para tener el atajo, abre `argo --ozone-platform=x11` (por XWayland).
- **CPU lenta** (`Ctrl+Shift+C`; antes `Ctrl+Shift+T`, que ahora reabre la ventana cerrada, como en Chrome): 4 o 6 veces más lenta, como en las DevTools, para ver la app como en un
  celular barato. Se combina con la red simulada y con móvil.
- **Región** (`Ctrl+Shift+G`): idioma (`Intl`, `navigator.language` y `Accept-Language`) y zona horaria de la
  ventana, para probar fechas y traducciones: husos negativos, positivos y de media hora (Calcuta) y un idioma que
  se escribe de derecha a izquierda (árabe). `Intl` y `Date` cambian al instante; `navigator.language`, al recargar.
- **Captura** (`Ctrl+Shift+S`): lo visible, al portapapeles y a `~/Imágenes/argonauta`. Con `Alt`, la página entera
  (hasta 16384 px de alto). Si la página hace scroll dentro de un contenedor y no en el documento, sale solo lo visible.
- **Capturas responsive** (`Ctrl+Alt+M`): lo visible en móvil (375 × 812), tablet (768 × 1024) y escritorio
  (1440 × 900), en tres archivos en `~/Imágenes/argonauta` (`responsive-…-movil-375x812.png`…), sin cambiar el tamaño
  de la ventana ni de la página. Solo el tamaño y el modo móvil del viewport, sin barras de desplazamiento: si la página
  elige el diseño por el user-agent, usa `Ctrl+Shift+M` y recarga.
- **Almacenamiento** (`Ctrl+Alt+S`, la paleta o la llave): localStorage, sessionStorage y las cookies del sitio
  (también las HttpOnly), cada una en su pestaña, con un filtro. Se puede editar un valor (el JSON se puede formatear),
  renombrar la clave, agregar una nueva, borrar una o vaciar la pestaña. Las cookies conservan sus atributos (dominio,
  ruta, HttpOnly, Secure, SameSite, caducidad), que se ven debajo; una nueva es solo de ese host, de sesión. La página
  ve los cambios cuando vuelve a leerlos: «Recargar la página» está a mano. `Ctrl+Enter` guarda. Un valor JWT, JSON o
  base64 se ve decodificado debajo.
- **Inspector de la URL** (`Ctrl+Alt+L`, clic derecho en la URL de la barra de título, la paleta o la llave): la URL
  separada en esquema, host, puerto, ruta y hash, y sus parámetros en una tabla, decodificados: editarlos, agregar uno,
  quitarlo o apagarlo sin borrarlo (se recuerda para esa ruta). Las claves repetidas (`ids=1&ids=2`) van en filas. Un
  JWT muestra su contenido y cuándo vence («venció hace 5 minutos»); el JSON y el base64, con formato. `Enter` abre el
  resultado, `Ctrl+Enter` en otra ventana. «Copiar como»: URL, curl (con las cookies de la sesión y los encabezados
  extra, para repetir la petición con el login), `fetch()`, los parámetros como JSON o un enlace en Markdown.
- **Parámetros guardados** (`Ctrl+Alt+K`, la paleta o la ☆ de una fila del inspector): los que agregas siempre
  (`?debug=true`, `?lang=en`, `?mock=1`), guardados por host en `params.json`. Elegir uno lo prende o lo apaga en la URL
  (otro valor de la misma clave se reemplaza); escribir `clave=valor` lo guarda y lo agrega. En el inspector son
  interruptores debajo de la tabla. Viajan con el sync.
- **Abrir esta ruta en…** (`Ctrl+Alt+O`, la paleta o «En otro host…» del inspector): la misma ruta, query y hash en
  otro host. Ofrece los conocidos (historial de localhost, ventanas abiertas, marcadores, nombres de puertos), lo más
  reciente primero; también se puede escribir uno: `8080` (el mismo host, otro puerto), `localhost:3000` o
  `staging.ejemplo.com`.
- **Tamaños y móvil** (`Ctrl+Shift+M`): en móvil y tablet, además del tamaño, se simulan el toque, el modo
  móvil del viewport (`<meta name=viewport>`) y el user-agent y los client hints de Android; la página ve el
  user-agent al recargar. El chip `Móvil ✕`/`Tablet ✕` vuelve a escritorio con un clic. Al cambiar el tamaño de la
  ventana, un aviso muestra unos segundos el de la página.

  <img src="docs/capturas/es/movil.png" width="260" alt="Modo móvil (Ctrl+Shift+M): la página a 375 × 812, con el chip «Móvil ✕» en la segunda fila">

- **URL de red** (`Ctrl+Shift+E`): copia la URL con la IP local (`http://192.168.1.5:5173/…`) y la muestra como
  **código QR** en un toast (20 s; con el ratón encima no se va), para abrirla en el celular con la cámara, y avisa si
  el servidor no responde ahí (escucha solo en localhost: `vite --host`, `next dev -H 0.0.0.0`…).
- **Ventana:** se recuerdan el tamaño y la posición de la última ventana que se cerró (en `ajustes.json`; la
  posición, solo para la primera ventana y donde el sistema lo permite: en Wayland no).

### Extensiones (React, Vue, Redux DevTools…)

```sh
argo --instalar react vue redux   # descarga de la Chrome Web Store (también sirve para actualizarlas)
argo --instalar                   # lista las instaladas
argo --instalar <id>              # cualquier otra, por su id de la Chrome Web Store (32 letras)
argo --quitar vue
```

El botón de la pieza en la barra abre Ajustes › Extensiones (`Ctrl+Shift+K`), con un catálogo de las probadas en
argonauta (React, Vue, Redux, Svelte, Solid, Preact, MobX, Apollo y axe DevTools: sus nombres también sirven con
`--instalar`). Ahí también se manejan: instalar del catálogo o por id,
activar y desactivar, actualizar y quitar, sin reiniciar; los cambios se ven al recargar la página y, los paneles,
al reabrir las DevTools. Las desactivadas se recuerdan en `ajustes.json`.

Quedan en `~/.config/argonauta/extensiones/<nombre>` (también puedes poner ahí una extensión desempaquetada) y se
cargan en todas las ventanas al arrancar; lo instalado desde la terminal se aplica al reiniciar argonauta. Sus paneles aparecen en las
DevTools (`F12`): Components y Profiler de React, Vue, Redux. Electron implementa solo una parte de la API de
extensiones: las de DevTools funcionan; las que viven en su ventanita (Dark Reader, Wappalyzer) o usan `webNavigation`
(Bitwarden, Angular DevTools), no. No hay botones de cada extensión ni popups.

### Mocks de API y CORS

Para simular respuestas sin tocar el backend, crea reglas en Ajustes › Reglas por sitio › Mocks de API, o escríbelas por host en
`~/.config/argonauta/mocks.json`:

```json
{
  "localhost:5173": [
    { "ruta": "/api/usuarios", "metodo": "GET", "json": [{ "id": 1, "nombre": "Ana" }] },
    { "ruta": "/api/pagos/*", "estado": 500, "texto": "Error interno", "retraso": 1500 },
    { "ruta": "http://localhost:8080/api/perfil", "json": { "ok": true }, "encabezados": { "X-Version": "2" } },
    { "ruta": "/api/lento", "activo": false, "json": [] }
  ]
}
```

- `ruta`: relativa al origen de la página o una URL completa (otra API); `*` vale cualquier cosa y la query se
  ignora salvo que la ruta lleve `?`. `metodo` es opcional (por defecto, cualquiera).
- `estado` (200 por defecto), `json` o `texto`, `encabezados`, `retraso` en ms, `activo: false` para apagarla.
- `"real": true` hace **lenta una ruta**: la petición va al servidor de verdad, `retraso` ms más tarde («+ Hacer lenta una ruta» en
  Ajustes). Se ve como `Rutas lentas: N`. Ejemplo: `{ "ruta": "/api/pedidos", "real": true, "retraso": 2000 }`.
- Las respuestas falsas llevan los encabezados de CORS y responden el *preflight*, así que funcionan también contra
  otro origen. Las demás peticiones van al servidor como siempre.
- Se relee en cada navegación. La barra de título muestra `mocks N` (las reglas activas); el tooltip las lista
  con cuántas respuestas dio y el clic abre los ajustes.

`Ctrl+Shift+X` desactiva la política del mismo origen en esa ventana (chip `CORS desactivado ✕`), para cuando el backend de
desarrollo no manda los encabezados. Solo en localhost: si la página navega a otro sitio, se reactiva sola. Vuelve a
crear la vista, así que se pierde el historial de atrás/adelante de esa ventana.

### URLs bloqueadas

Para probar sin analytics, sin scripts de terceros o con un servicio caído, agrega patrones en Ajustes › URLs
bloqueadas, o escríbelos en `~/.config/argonauta/bloqueos.json`; `"*"` vale para todos los sitios:

```json
{
  "*": ["*google-analytics.com*", "*googletagmanager.com*"],
  "localhost:5173": ["*/api/notificaciones*"]
}
```

`*` vale cualquier cosa. La página ve esas peticiones fallar como un error de red. Se relee en cada navegación; la
barra de título muestra `bloqueadas N` (las peticiones bloqueadas en esta página), el tooltip lista los patrones y
el clic abre los ajustes.

### Encabezados extra por host

Para llamar a una API que pide un token o un tenant sin tocar el código, agrégalos en Ajustes › Reglas por sitio › Encabezados, o en
`~/.config/argonauta/encabezados.json` (con permisos `600`, porque suelen ser tokens):

```json
{
  "localhost:8080": { "Authorization": "Bearer eyJ…", "X-Tenant": "acme" }
}
```

El host es el **de la petición**, no el de la página: para una app en `localhost:5173` que llama a `localhost:8080`, va
`localhost:8080`. Se agregan a todas las peticiones a ese host, desde cualquier página y ventana (y reemplazan a los
que manden la página con el mismo nombre). No hay `"*"`: un token no debe salir hacia cualquier sitio. Se relee en cada
navegación y al guardar en los ajustes; la segunda fila muestra `Encabezados: N` (las peticiones de esta página que los
llevaron) y el tooltip, a qué hosts y cuáles. En los ajustes los valores se ven como contraseña (el ojo los muestra).

### Perfiles con nombre

```sh
argo --perfil=staging staging.miapp.com
argo --perfil=cliente localhost:3000
```

Como los perfiles de Firefox: uno por proyecto, trabajo o cliente, cada uno con sus cookies, storage y sesiones
iniciadas (en `~/.config/argonauta/perfiles/<nombre>`) y **sus propios datos**: marcadores, mocks, URLs bloqueadas,
credenciales, encabezados extra, sesiones guardadas y nombres de los puertos (en `perfiles/<nombre>/config`). Así dos
proyectos en `localhost:5173` no mezclan sus mocks ni sus logins. La interfaz y las extensiones son las mismas en todos.
Sirve para cualquier sitio, también externo: sigues logueado en staging o en un panel sin mezclarlo con nada más.

**Un perfil por proyecto, sin acordarse del nombre:** un archivo `.argonauta-perfil` en el proyecto con el nombre del
perfil hace que `argo`, corrido desde esa carpeta o una de adentro, lo use (como `--perfil=`). Se puede subir al repo
del proyecto, para que todo el equipo use el mismo nombre. `--perfil=otro` y `--temp` mandan sobre él, y
`--perfil=principal` lo ignora.

```sh
echo cliente-a > ~/proyectos/cliente-a/.argonauta-perfil
cd ~/proyectos/cliente-a/web && argo localhost:5173   # en el perfil cliente-a
```

Cada perfil tiene un **color y un ícono** (de un set propio): la barra de título lleva una pastilla con ellos y una
línea de ese color abajo, y el visor de `Ctrl+Tab` también los muestra, así se distingue de lejos en qué perfil está
cada ventana. Si hay otros perfiles, el principal lleva una pastilla gris con una casa, «Principal», sin la línea. `Ctrl+Alt+P` (o un clic en la pastilla) abre una ventana en otro perfil (escribir un nombre nuevo lo
crea), y **Ajustes › Perfiles** los muestra como tarjetas: «Abrir», y en el menú `⋯` editar el nombre, el color y el
ícono, con qué repo se sincroniza y borrar; la tarjeta «+ Nuevo perfil» lo crea. Como el de
localhost, un perfil lo usa un solo proceso: un segundo `argo --perfil=staging` le pasa la URL y el primero abre la
ventana. «principal» es el nombre del perfil de siempre (localhost y los demás sitios), con sus datos en `~/.config/argonauta`.

Si hay perfiles con nombre, `argo` sin URL (o desde el menú de aplicaciones) primero pregunta **qué perfil abrir**: una ventana chica
con todos, en el orden de Ajustes › Perfiles y con el último usado marcado (flechas y Enter, o `1`…`9`; Esc no abre nada). «No volver a
preguntar» la apaga, y Ajustes › General › Al abrir argonauta la vuelve a encender; apagada, abre en el último perfil usado. Con una URL,
`--perfil`, `--temp` o un `.argonauta-perfil` no pregunta.

### Sync entre máquinas (git)

```sh
argo --sync git@github.com:yo/argonauta-config.git   # conecta un repo vacío (o uno creado por argonauta)
argo --sync --frase                                   # cifra credenciales y encabezados con una frase (en otra máquina: la pide para traerlos)
argo --sync --agregar=trabajo                         # sincroniza también ese perfil (--sacar=trabajo deja de hacerlo)
argo --sync https://sync.example.com --cuenta=yo@example.com --desde=personal   # cambia a un argonauta-server: se lleva los perfiles y desconecta el repo
argo --sync                                           # sincroniza ahora (también lo hace solo: al abrir, al cerrar y tras cada cambio)
argo --sync-estado                                    # lo conectado, última vez y conflictos sin resolver
argo --sync --mia                                     # en los conflictos, quedan los de esta máquina (--remota: los otros)
argo --sync-desconectar                               # deja de sincronizar; los datos de aquí siguen igual
```

Marcadores, mocks, URLs bloqueadas y los ajustes que son tuyos (nombres de los puertos, modo de la URL, avisos
apagados, extensiones desactivadas) van a un repo git tuyo, una carpeta por perfil (`principal/`, `trabajo/`). Un repo
puede guardar varios perfiles; tú eliges cuáles viajan. Solo hay **una conexión a la vez**, un repo o un servidor: para
usar otra, «Cambiar a…» en Ajustes › Sincronización, o desconecta la que hay. Al conectar un repo que ya tiene perfiles (en otra máquina), los trae y crea los que falten. Todo
esto también se hace desde Ajustes › Sincronización y el menú `⋯` de cada perfil. Viajan también el color y el
ícono de cada perfil. No van el
historial, las ventanas, las sesiones guardadas ni lo que depende de la máquina (tamaño de la ventana, lado de las
DevTools).

Las credenciales y los encabezados extra viajan solo si el repo tiene una **frase** (al conectar, o después con
`argo --sync --frase`): van cifrados (AES-256-GCM, con una clave sacada de la frase con scrypt), así que el repo nunca
los ve en texto plano. Es la misma en todas tus máquinas; cada una guarda la clave (no la frase) en
`repos/<repo>.clave`, con permisos 600 y envuelta por el **llavero del sistema** si lo hay (también la cuenta de
argonauta-server). Una máquina que todavía no la puso sincroniza todo lo demás y avisa. Desde la terminal,
`argo --sync` abre el llavero si hay escritorio; por SSH, sin él, los secretos cuentan como que faltan hasta
`argo --sync --frase`.

Se sincroniza al abrir, al cerrar, unos 30 s después de cada cambio (así varios van en un solo commit) y cada 10 min,
para traer lo de las otras máquinas. argonauta fusiona elemento por elemento (un mock, un marcador, el nombre de un
puerto, un usuario), así que lo que cambies en dos máquinas se junta. Si las dos cambiaron distinto lo mismo, es un
conflicto: cada una se queda con lo suyo, no se sube, y un aviso con «Resolver» abre Ajustes › Sincronización, con las
dos versiones lado a lado (las líneas distintas marcadas; en las credenciales, las claves tapadas hasta «Ver»): «Usar
esta» en cada una, o todas las tuyas o todas las remotas. `argo --sync` también las muestra. Usa tu git (llaves SSH o el *credential helper*) y nunca
pide una clave: si el remoto no responde, lo dice `--sync-estado`. El clon está en `~/.config/argonauta/repos/`.

**Sin git, con tu propio servidor:** [argonauta-server](server/README.es.md) (Docker) hace lo mismo con correo y contraseña, y todo va
cifrado, también las credenciales. Se elige en Ajustes › Sincronización › «Servidor de argonauta», o con
`argo --sync https://sync.example.com --cuenta=yo@example.com`. Para pasarte de uno a otro, «Cambiar a un servidor…»
en la tarjeta de tu repo (o `--desde=personal`): se lleva sus perfiles y lo desconecta, sin borrar lo que tiene guardado.
«Cuenta y equipos», en su tarjeta, muestra dónde tienes la sesión abierta, la cierra en un equipo y cambia la contraseña (servidor 0.3.0 o posterior).

### Desde la terminal

```sh
argo --reload                  # recarga todas las ventanas (p. ej. al final de un build sin HMR)
argo --reload localhost:5173   # solo las de ese origen; sale con 1 si ninguna coincide
argo --cdp localhost:3000      # puerto de depuración remota en 127.0.0.1:9222 (--cdp=9333 para otro)
```

`--reload` le habla al argonauta que tiene el perfil de localhost, por su socket. `--cdp` permite conectar
Playwright (`chromium.connectOverCDP('http://127.0.0.1:9222')`), Puppeteer o un agente a la ventana real;
cualquier programa local puede usarlo mientras esté abierto. Vale para el proceso que abre la ventana: si ya hay
uno con el perfil de localhost, la URL va a ese y `--cdp` no hace nada.

## URL en la barra de título

La barra de título muestra `Título de la página | URL`, con el host resaltado; clic en la URL para editarla.
`Ctrl+Shift+L` (o Ajustes › Apariencia) cambia el modo, que se guarda en `~/.config/argonauta/ajustes.json`; `argo --url=<modo>` lo fija solo esa vez:

- **siempre** (por defecto): título y URL.
- **cambio**: solo el título; cada vez que cambia la URL (también rutas de SPA y `#hash`) se ve `| URL` durante 3 s.
- **nunca**: solo el título.

## Usuarios de prueba

Para no escribir credenciales de prueba a cada rato, guárdalas por host. Ajustes › Usuarios de prueba
(`Ctrl+Shift+U`): elige el host (viene puesto el de la página), agrega, edita o borra usuarios;
se guarda solo, con permisos `600`, en `~/.config/argonauta/usuarios.json`. También puedes editar ese archivo a mano:

```json
{
  "localhost:3000": [
    { "nombre": "Admin",   "usuario": "admin@test.com",   "clave": "admin123" },
    { "nombre": "Cliente", "usuario": "cliente@test.com", "clave": "1234" }
  ]
}
```

Al enfocar el campo de usuario o de contraseña de un login de ese host, aparece un desplegable con los usuarios (el
usuario en blanco y el nombre, en gris)
(también en SPA, aunque el formulario aparezca sin recargar). Con un clic, o con las flechas y `Enter`, se rellena;
con `Shift` (`Shift+clic`, `Shift+Enter`) además se envía; `Esc` cierra. `Ctrl+U` lo abre a mano. La clave `"localhost:3000"` también puede ser solo
`"localhost"` para cualquier puerto. El archivo se relee en cada página, así que no hace falta reiniciar.

- Las claves quedan en texto plano: úsalo solo con usuarios de prueba y dale `chmod 600` (si no, el desplegable lo avisa).
  Para contraseñas reales, un gestor de contraseñas (abajo).
- La página solo recibe nombre y usuario; la clave se escribe en el campo al elegir. El desplegable corre en un
  mundo aislado: el JavaScript de la página no ve su código.

### Contraseñas (las de argonauta, Bitwarden o KeePassXC)

Ajustes › Contraseñas elige dónde guarda cada perfil sus contraseñas, como elegir el navegador predeterminado: **argonauta**
(el de siempre), **Bitwarden**, **KeePassXC** o **ninguno**. Sus claves del sitio salen en el desplegable de los login, en su propio grupo,
debajo de los usuarios de prueba (esos siguen aparte: texto plano, por host, para desarrollar); en `localhost` y sus IP (127.x,
`[::1]`) el desplegable ofrece solo los usuarios de prueba, y el gestor queda en el clic derecho, la bóveda y los códigos. La página recibe solo el nombre
y el usuario hasta que eliges uno. Tras un login que funciona, «¿Guardar el inicio de sesión?» ofrece un solo lugar: en `localhost`,
los usuarios de prueba (una app en desarrollo tiene cuentas de prueba); en cualquier otro sitio, el gestor de contraseñas (nunca en
las ventanas aisladas ni con `--temp`). Cambiar de gestor no borra nada, y puedes traer las claves de
Bitwarden o llevarlas allá.

**Las de argonauta** no necesitan nada más: una bóveda en los datos de cada perfil (`boveda.json`, permisos 600). Una clave de
la bóveda al azar cifra cada cuenta por separado (AES-256-GCM), y esa clave la guarda el **llavero del sistema** (GNOME
Keyring, KWallet, el de Windows, el Llavero de macOS): se abre sola, como en Chrome. Si quieres, una **contraseña maestra**
(scrypt) la pide al abrir argonauta y tras un rato sin usarla, como la contraseña principal de Firefox; en Linux sin un llavero
de verdad (`basic_text`) es obligatoria. **Con el sync**, la bóveda viaja a tus otros equipos dentro de lo que el sync ya cifra
(la frase del repo o la cuenta del servidor): un equipo nuevo que se conecta recibe tus contraseñas, y dos bóvedas se juntan.
La contraseña maestra es de cada equipo y no viaja. En los ajustes también puedes **importar** un CSV de Chrome, Edge, Firefox
o Safari, o un JSON de Bitwarden sin cifrar, y **exportar** a un JSON de Bitwarden sin cifrar. Las cuentas coinciden como en
Bitwarden, por el dominio base, o, si lo eliges en **Sugerencias en cada sitio**, por el host (solo las del mismo subdominio y
puerto), si la dirección empieza por la guardada o si es exacta; con Bitwarden vale igual. `localhost` y las IP, siempre por host y puerto.

**Bitwarden** usa su CLI (`bw`, con `npm install -g @bitwarden/cli`, `bun add -g @bitwarden/cli`
o su ejecutable; argonauta también lo encuentra en `~/.bun/bin` y lo corre con su propio Node, sin un `node` en el PATH):
inicia sesión una vez en la terminal con `bw login`; argonauta arranca `bw serve` en `127.0.0.1:8087` cuando hace falta (o
usa el que ya corres, en el puerto que pongas) y lo cierra al salir. Con la bóveda bloqueada, el desplegable ofrece
«Bloqueado: desbloquear…», que pide la contraseña maestra en una tarjeta; va solo a `bw`. Sus claves nunca se guardan en
argonauta. Las extensiones de Bitwarden o KeePassXC no funcionan en Electron (no tiene `webNavigation` ni native messaging):
argonauta habla con ellos por su cuenta. `bw` es uno solo: los perfiles que lo usan (en el mismo puerto) comparten la
cuenta y si está desbloqueado. Cada perfil elige por separado; una ventana aislada sigue al perfil desde el que se abre.

**KeePassXC** usa su integración con navegadores, la misma que su extensión: enciéndela en KeePassXC › Ajustes › Integración
con navegadores (no hace falta marcar ningún navegador) y deja KeePassXC abierto. La primera vez, KeePassXC te pide aceptar
la conexión y ponerle un nombre (una vez por base de datos); bloqueado, «Bloqueado: desbloquear…» abre su propia ventana para
desbloquear. Los mensajes van cifrados como los de la extensión (NaCl box), y la conexión queda en el perfil (`keepassxc.json`,
600, envuelto por el llavero del sistema). KeePassXC solo le da a un navegador las cuentas del sitio abierto, así que la
bóveda muestra esas; guardar y actualizar una clave funcionan, y borrar, carpetas y notas quedan en KeePassXC. El código de
verificación lo calcula KeePassXC (sale en el desplegable, el clic derecho y la bóveda, pero su secreto no sale de él), y las
passkeys también son suyas: su ventana pregunta con cuál entrar o dónde guardar una nueva (KeePassXC 2.7.7 o más, solo con https;
en `http://localhost`, las de Electron).

- **Códigos de verificación (TOTP):** al enfocar un campo de código (`one-time-code`, o con nombre `otp`, `2fa`, `code`…), el
  desplegable ofrece el código actual de las cuentas del sitio, con los segundos que le quedan; también rellena los de seis
  cajitas. Lo calcula argonauta (RFC 6238, también `otpauth://` y Steam): el secreto no llega a la página.
- **La bóveda** (el botón del escudo, que sale con un gestor encendido, o `Ctrl+Shift+Y`, como la extensión de Bitwarden): las cuentas
  de este sitio primero, buscar y filtrar por carpeta, ver (copiar el usuario, la clave o el código en vivo; el portapapeles se vacía a los 60 s),
  **rellenar** el login de la página (desde la fila o la cuenta; una de otro sitio pregunta antes), crear (con una contraseña generada),
  editar, borrar, carpetas y bloquear. Al editar, **escanea el código QR** que muestra la página al encender la verificación en dos pasos:
  llena la clave del código, y el nombre y el usuario si están vacíos. Con Bitwarden, también sincronizar (el botón gira mientras tanto),
  y todo va por `bw serve` a tu servidor.
  En una página de `localhost` empieza en cambio por **los usuarios de prueba del sitio**, que son los que se usan ahí: copiarlos, rellenar con ellos, editarlos, agregarlos y
  borrarlos en la misma tarjeta, y su botón lleva a la bóveda.
- **Clic derecho:** el submenú del gestor, como el de la extensión de Bitwarden: rellenar el login, copiar el usuario, la clave o el código,
  generar una contraseña (se escribe en el campo del clic y se copia) y abrir la bóveda.
- **Guardar:** «¿Guardar el inicio de sesión?» también ofrece actualizar la clave si el gestor ya tiene ese usuario.
- **Passkeys:** `navigator.credentials` usa las passkeys guardadas en el gestor: entrar pregunta en una tarjeta con cuál, y crear
  una la guarda en la cuenta del sitio (o en una nueva). Solo en el marco principal y en el dominio del sitio; el contador queda
  en 0, como en las passkeys sincronizadas. Sin una passkey del gestor para el sitio, sigue lo de Electron.

### Sesiones guardadas

Para revisar permisos con varios usuarios sin cerrar e iniciar sesión cada vez: entra como «admin», pulsa
`Ctrl+Alt+U`, escribe `admin` y `Enter`. Haz lo mismo con «vendedor». Después, `Ctrl+Alt+U` lista las sesiones de ese
sitio (`host:puerto`): elegir una pone sus cookies (también las HttpOnly), su `localStorage`/`sessionStorage` y su IndexedDB
(ahí guarda el login Firebase), y recarga. Escribir un nombre que ya existe ofrece reemplazarla con la sesión actual; `Shift+Supr` borra la elegida.
Para renombrarlas o borrarlas con calma, **Ajustes › Sesiones**.

Se guardan en `~/.config/argonauta/sesiones.json` con permisos `600`: llevan tokens de sesión, así que úsalo con
usuarios de prueba. De IndexedDB quedan fuera las bases de más de 8 MB o con claves no exportables (un aviso lo dice). Si el backend invalida la sesión (al cerrar sesión o porque caducó), vuelve a
entrar y reemplázala.
- No funciona en logins dentro de un iframe de otro origen.

## Perfil

- **Sitios externos:** se recuerdan sus sesiones, en el mismo perfil que localhost, como en cualquier navegador. Para que sean
  temporales (en `/tmp/argonauta-<pid>`, que se borra al salir), apaga «Recordar las sesiones de otros sitios» en
  Ajustes › General: borra lo que había de esos sitios, sin tocar localhost. Las ventanas aisladas (`Ctrl+Shift+N`) y `--temp` siempre son temporales.
- **localhost / 127.0.0.1:** perfil persistente en `~/.config/argonauta/localhost`, para no tener
  que loguearse en tu app cada vez. Se conservan cookies, localStorage e IndexedDB. También las cookies de sesión
  (sin `Expires` ni `Max-Age`, como las de `express-session` o `PHPSESSID`), que Chrome borra al cerrar: al salir se
  guardan con 30 días de caducidad. Para probar que la sesión se cierra con el navegador, `--temp` o `Ctrl+Shift+N`.
  En los perfiles con nombre no se hace: ahí se borran al cerrar, como en Chrome.
  Con los sitios externos tampoco.
- `argo --temp localhost:3000` fuerza el modo temporal. Para olvidar todo: `rm -rf ~/.config/argonauta`.
- Solo un proceso a la vez usa el perfil principal (las ventanas de `Ctrl+N` comparten el del proceso).
  Si ya hay uno abierto, `argo <url>` le pide que abra una ventana nueva y termina; con `--temp`, o si una
  ventana en blanco de otro proceso navega a un sitio, se usa un perfil temporal.
- Si un cierre brusco deja el perfil bloqueado, el lock huérfano se limpia al arrancar.

## Pruebas

```sh
bun run prueba               # abre una ventana unos segundos y prueba atajos, permisos, popups, etc.
SOLO=zoom bun run prueba     # solo las pruebas cuyo nombre coincide
bun run prueba:todo          # todas, en paralelo (GRUPOS=3 para menos procesos)
```

No toca `~/.config`: usa un directorio temporal y un servidor local propio.

Las capturas de este README salen de `bun run capturas` (`capturas.js`): una app de ejemplo en `localhost:5173`, con
sus datos en `mocks.json`, y un `HOME` temporal. Se guardan en `docs/capturas/` (en inglés, las del README.md) y,
con `ARGONAUTA_IDIOMA=es bun run capturas`, en `docs/capturas/es/` (las de este).

## Empaquetar

```sh
bun run dist   # genera dist/argonauta-<versión>.AppImage
chmod +x dist/argonauta-*.AppImage
./dist/argonauta-0.4.2.AppImage localhost:5173
```

El AppImage lleva el ícono (`build/icon.svg`, renderizado a `build/icon.png` con `magick -background none -density 384
build/icon.svg -resize 512x512 build/icon.png`) y un `argonauta.desktop`
(categoría `Development`). Para que aparezca en el menú de aplicaciones, intégralo con
Gear Lever o AppImageLauncher. A diferencia de `argo`, el AppImage no se separa de la terminal.

**Sandbox (Ubuntu 24.04 y otros):** dentro de un AppImage, `chrome-sandbox` no puede ser setuid, así que
Chromium usa *user namespaces*. Ubuntu 24.04 los restringe con AppArmor
(`kernel.apparmor_restrict_unprivileged_userns=1`) y Electron se cerraría al arrancar. No hay que hacer
nada: el `AppRun` del AppImage prueba `unshare -Ur true` y, si falla, arranca con `--no-sandbox`. Donde
los namespaces funcionan (Fedora, Arch, Debian…), el sandbox queda activo. Para tenerlo también en Ubuntu,
hay que permitirlos para todo el sistema (`sudo sysctl kernel.apparmor_restrict_unprivileged_userns=0`),
a sabiendas de que eso reduce el aislamiento de todos los programas.

### Fedora (RPM)

```sh
bun run dist:rpm   # dist/argonauta-<versión>.x86_64.rpm
bun run instalar   # lo genera y lo instala con dnf (pide sudo); con la misma versión, lo reinstala
```

Se instala en `/opt/argonauta`, con el `.desktop` y `/usr/bin/argonauta`. Para tener también `argo`:
`sudo ln -s /usr/bin/argonauta /usr/local/bin/argo`. El RPM no se publica en las versiones de GitHub.

### Windows

```sh
bun run dist:win   # dist/argonauta-<versión>-setup.exe (en Linux hace falta wine)
```

Lo normal es dejarlo a GitHub: al subir una etiqueta `v*` (`git tag v0.4.0 && git push origin v0.4.0`), el workflow
`version` genera el AppImage y el instalador en Linux y en Windows y los sube a la versión de esa etiqueta.
En Windows, en lugar del socket, el dueño de un perfil escucha en un *named pipe*, y no aplican `argo --escritorio`
(los accesos directos son del instalador), el aviso de `chmod 600` ni lo de Wayland.

## Licencia

MIT
