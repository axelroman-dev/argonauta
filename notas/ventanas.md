# Ventanas, pestañas e inicio

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

- **Inicio sin URL:** `argo` abre una ventana en blanco con la barra de URL (antes abría `localhost:3000`). Desde
  diciembre de 2026 (pedido del usuario: ver comandos y marcadores, lo esencial), el **inicio** (`barra.html` con
  `inicio`) lleva arriba la pastilla del perfil de la ventana (también el principal, con la casa, o «Ventana aislada»;
  clic: `Ctrl+Alt+P`), debajo cuatro botones con su atajo (comandos, marcadores, historial, ajustes; «Documentación» se quitó el 30 de diciembre de 2026, pedido del usuario: queda en la paleta y Acerca de; «Otro perfil» se
  quitó: lo hace la pastilla) y las tarjetas de marcadores. **El historial ya no sale al abrirla**: con un clic en la
  barra, ↓ o al escribir, y por encima de lo demás (no lo mueve); desde el 23 de diciembre de 2026 (pedido del usuario) se va al salir del buscador (`onblur`: un clic en el fondo, en la barra de título u otra ventana; lo escrito queda y vuelve a filtrar al volver). Ese día también: la barra de título del inicio ya no dice «argonauta» (sí el título del sistema, para la barra de tareas) ni el campo de la URL: se probó vacío, llevando al buscador del centro, pero el clic dejaba la vista sin ningún campo con el foco; el usuario prefirió ocultarlo para que el foco quede en el del centro. Si hay un dueño del perfil de localhost, la ventana se abre en ese proceso, para
  que al navegar a localhost use el perfil persistente.
- **Forma de los marcadores del inicio** (30 de diciembre de 2026, pedido del usuario; se le ofrecieron seis y eligió tres): **tarjetas** por carpeta
  (por defecto), **lista** compacta (una columna de 560 px, una fila por marcador con la URL a la derecha) e **íconos** (cuadros de 92 px con el
  favicon grande y el nombre en dos líneas, sin URL). **De cada perfil** (pedido suyo): `marcadoresInicio` en el `ajustes.json` del perfil (en el
  principal, el de siempre; sin la clave, tarjetas), fuera de `COMPARTIDOS` y del sync. Se cambia con los tres botones de encima de los marcadores
  (`#vm` en `barra.html`, `arg:vista:<v>`) o en Ajustes › Apariencia; `inicio.ponerVista()` lo guarda y repinta los inicios abiertos del perfil
  (`me.vistaInicio`). Las tarjetas van en columnas de mampostería (`acomodar()`: cada una a la más corta, por cantidad de filas; se rehace al cambiar el ancho): con la grilla, la fila medía lo que la tarjeta más alta y quedaba un hueco debajo de las cortas (lo notó el usuario). Descartadas: chips, columnas tipo kanban y tarjetas con captura de la página (guardarlas ocupa disco y en localhost quedan viejas).
- **Pestañas, opcionales** (21 de diciembre de 2026, se las pidieron al usuario; `pestanas.js` + `pestanas.html`): **apagadas por defecto** (`ajustes.json` → `pestanas`, de la máquina; Ajustes › Apariencia, la
  bienvenida, o `Ctrl+T`, que las ofrece). **Sus opciones** (mismo día, pedido del usuario: «así parece un navegador normal»; hoy en Ajustes › Apariencia, `pest` en `ajustes.json`, de la máquina): tres estilos,
  **arriba**, **una sola barra** (recomendada: las pestañas van en `titulo.html` de la que está a la vista, `me.tira()`, sin la vista de la tira; la activa es `#t` con la URL, las demás chips; el perfil, a la izquierda de todas) y **abajo**; y como Chrome por defecto: nuevas junto a la actual, al cerrar la de al lado, ✕ siempre, ancho fijo, sin preguntar. El estilo cambia ya las abiertas (`aplicar()`). «Al costado» quedó para después, si alguien lo pide.  La pastilla del perfil (o «Aislada») va en la tira, a la izquierda de todas y fija; las pestañas no llevan color (pedidos suyos). Una pestaña **es una ventana entera** (el cierre de `open()`, su `me` en `wins`, su barra y sus herramientas) en un `View` de una `BaseWindow` compartida (`Marco`): su `win` es una `Pestana`,
  que responde a lo mismo que una `BaseWindow`. Así `ventana.js` no se partió y todo vale igual en los dos modos; a cambio, una pestaña gasta parecido a una ventana. **Al usar algo nuevo de `win`**, agregarlo en `Pestana`; en los
  diálogos y menús de Electron, `real(win)` (`comun.js`). El ajuste vale para lo que se abra desde entonces. `Ctrl+N`, Shift+clic, otro perfil y las aisladas: otra ventana (cada una de un solo perfil o sesión, `clave`); lo demás, pestaña
  (`target=_blank` junto a la suya; rueda y Ctrl+clic, detrás: `fondo`). `Ctrl+1…9` es el lugar (`me.nDe(x)`), sin números en la barra. Cerrar la ventana pide permiso pestaña por pestaña (`Marco.cerrar`, `se-queda`) y guarda todas para la próxima vez.
  La página de un `window.open` se cree a la vista aunque su `View` esté oculto: `esconder()`.
  **Arrastrarlas** (22 de diciembre de 2026, pedido del usuario; `arrastre.html`, la pieza que comparten la tira y «una sola barra»): entre otras las ordena; soltarla a más de 24 px de la barra la pasa a una ventana nueva
  (`aparte(p, punto)`, sin recargar). Con el puntero capturado, no con el arrastre de HTML: ese no dice dónde se soltó fuera de la ventana. En Wayland el lugar de la ventana nueva lo decide el sistema. En «una sola
  barra» un chip se elige al soltar (elegirlo cambia de barra) y la de la vista se arrastra por su ícono (el resto de `#t` mueve la ventana; sin favicon, el globo, para que siempre haya de dónde agarrarla).
  **Soltarla en la barra de otra ventana** (23 de diciembre de 2026, pedido del usuario: «que se pueda volver a integrar la pestaña a otra ventana»): pasa a esa, del mismo perfil o sesión (`clave`), donde cayó (`lugarEn(x)`
  en `arrastre.html`), sin recargarse; si era la única, su ventana se cierra. La única se puede arrastrar solo si hay otra ventana adonde llevarla (`otras` en el estado de la tira); soltada en otro lugar, no pasa nada.
  Cómo se sabe cuál hay debajo (`Marco.sacar`): en X11 y Windows, por la posición de las ventanas (`enBarra`, la última usada primero). **En Wayland** ninguna ventana sabe dónde está (dan 0, 0, y el `screenX` del
  puntero también es de la ventana): al soltar, el sistema le manda el puntero a la de abajo, y se escucha `before-mouse-event` en la barra de cada otra ventana durante 400 ms (`T.ESPERA`); si no llega, es una ventana nueva.
  Wayland se reconoce con `comun.wayland()`: `WAYLAND_DISPLAY`, salvo `--ozone-platform=x11` (o el `-hint`). Electron 45 usa Wayland solo, sin el switch; antes se miraba solo el switch, y en Wayland «siempre encima»
  no avisaba que no se puede y compartir pantalla no usaba el diálogo del escritorio (arreglado el mismo día). Las pruebas corren en X11:
  el camino de Wayland se prueba forzándolo y emitiendo el evento.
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
- **Reabrir ventana** (`Ctrl+Shift+T`, como en Chrome; la CPU lenta pasó a `Ctrl+Shift+C`): `closedWins` guarda las
  últimas 10 (URL, perfil, `navigationHistory.getAllEntries()`); se reabren con `navigationHistory.restore`. No las
  aisladas (su sesión se borró) ni las en blanco.
- **Ventanas de la última vez** (`ventanas.js`, 600): al salir todas o, si se cierran de a una, la última (`quitting` evita que pise a
  todas). Si la última que se cierra no tiene nada que reabrir (en blanco o aislada), se anota una lista vacía con su fecha (`vaciar()`, 23 de diciembre de 2026, pedido
  del usuario: abría Claude, después una en blanco, cerraba Claude y luego argonauta, y al volver se abría Claude): la próxima vez, el inicio. `last()` compara
  también las vacías por fecha, para no ofrecer lo más viejo de otro perfil. Al salir sin ventanas (`before-quit`) no se vacía: queda lo que guardó la última. El dueño del perfil principal las guarda en `ventanas.json`, y **las de cada perfil con nombre van además a sus datos**, sea cual sea el proceso
  (18 de diciembre de 2026: lo cerrado con `--perfil` no se guardaba y se ofrecía lo viejo del principal). Un perfil ofrece las suyas; el principal, las más
  recientes. `devolver()` abre cada una en su perfil, o se la pasa a quien lo tiene; nunca en otro. El botón del inicio está **apagado por defecto** (pedido
  del usuario; `restaurar` en `ajustes.json`, de la máquina), salvo tras reiniciar o actualizar (`reinicio`); `Ctrl+Shift+T` en blanco y la paleta siguen. **Seguir donde lo dejaste** (21 de diciembre de 2026, se lo pidieron al usuario: «como los navegadores»): tercera opción de General › Al abrir argonauta (`restaurar: 'seguir'`; `true` es ofrecer): la primera ventana en blanco del proceso (`ask`, sin URL) llama a `restoreLast()` sola.
- **Volver al inicio en la misma ventana** (20 de diciembre de 2026, pedido del usuario; `inicio.js`): `Alt+Inicio`, la paleta y la casa de la barra (`ini`, tras
  recargar). Es navegar a `about:blank`: la página queda en el historial, y `did-navigate` muestra la barra (también al llegar con atrás). Lo que hace el
  **botón** se elige (clic derecho en él o Ajustes › General): inicio, una página o una ventana nueva; `ajustes.json` → `inicio`, de la máquina. El atajo y la paleta, siempre al inicio.
- **Siempre encima en Wayland:** no se puede (el protocolo no lo permite y `isAlwaysOnTop()` dice `true` sin efecto):
  `Ctrl+Shift+A` avisa y remite al menú de ventana del escritorio o a `--ozone-platform=x11`. Se detecta con
  `app.commandLine.getSwitchValue('ozone-platform') === 'wayland'`.
- **Modo zen o clásico** (21 de diciembre de 2026, pedido del usuario: «entre tantas opciones, darle dos»; `modo.js`): arriba de Ajustes › Apariencia y como
  segundo paso de la bienvenida. Zen = lo de siempre (sin pestañas, la barra de siempre); clásico = pestañas arriba con sus opciones de siempre. No se guarda: se
  deduce (`actual()`); cualquier cambio a mano lo vuelve «personalizado» (una tercera tarjeta que no se elige). Elegir uno repone la barra; si estaba personalizada,
  el primer clic avisa y el segundo aplica. Ofrece reiniciar si hay ventanas del otro modo (la bienvenida, al cerrarla). La bienvenida se vuelve a ver desde la
  paleta o Ajustes › Acerca de («Ver el recorrido otra vez»).
- **Abrir en el último perfil usado** (21 de diciembre de 2026, pedido del usuario): `ultimoPerfil` en `ajustes.json` (de la máquina), que anota la ventana
  que toma el foco (no las aisladas ni `--temp`); `navegador.js` lo usa solo sin URL, sin `--perfil`, sin `--temp` y sin `.argonauta-perfil`, y si
  el perfil todavía existe (con una URL, lo de siempre: localhost no cambia de sesión por haber usado otro perfil). Se apaga en General › Al abrir
  argonauta (`perfilUltimo: false`).
- **Elegir el perfil al abrir** (30 de diciembre de 2026, pedido del usuario): con perfiles con nombre (`hayOtros()`), en esas mismas condiciones
  (sin URL, `--perfil`, `--temp` ni `.argonauta-perfil`), `navegador.js` primero muestra una ventana propia (`elegir-perfil.js`, vista
  `elegir-perfil.html`; una `BrowserWindow` sin marco, de su alto, antes que cualquier otra), con el último usado marcado y en el orden de
  `ordenPerfiles`. Esc o ✕: sale sin abrir nada (como el gestor de perfiles de Firefox). Al elegir se esconde y se destruye después de abrir la
  ventana del perfil: si no, `window-all-closed` cerraría argonauta. Un perfil que tiene otro proceso dice «abierto» y se le pasa por su socket,
  como siempre. «No volver a preguntar» guarda `elegirPerfil: false` (de la máquina, no viaja); se vuelve a encender en General › Al abrir argonauta,
  y apagado vale «Abrir en el último perfil usado». El puntero quieto sobre la ventana (sale centrada) da `mousemove` al aparecer: solo marca al moverse.
- **Archivos locales:** `fix()` convierte en `file://` una ruta que existe: absoluta o con `~` (también en la barra) y
  relativa solo en la línea de comandos (`fix(arg, true)`, contra `OWD` o `cwd`). Se abren en el perfil temporal.
