# Ajustes, barra, paleta, marcadores e historial

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

- **Ajustes:** al principio, sin interfaz (se probó un botón y se quitó). En diciembre de 2026 el usuario cambió de
  idea: con credenciales, extensiones, mocks y bloqueos, hacía falta un lugar. Panel con `Ctrl+,` o el botón de la
  barra (un engranaje desde el 18 de diciembre de 2026; antes, dos deslizadores; reemplaza a la llave y a la pieza), con secciones General, Credenciales, Sesiones, Extensiones, Mocks
  y URLs bloqueadas (después se sumaron Historial, Marcadores y, al final, Acerca de: versión, autor y repo
  sacados de `package.json` (`homepage`), con el ícono; sus enlaces se abren en el navegador del sistema, solo los del repo). Es una vista superpuesta, no una ventana: cada sección es una `WebContentsView` aparte, creada al
  abrirla (`secView`), con el marco común (`marco.html`) alrededor. Los datos siguen en los JSON de siempre. **No van
  al panel** las simulaciones de cada ventana (red, CPU, región, móvil, CORS, esquema): son estados, con atajo y chip.
  `ajustes.json`: el modo de la URL (`siempre`/`cambio`/`nunca`, también `Ctrl+Shift+L` o `--url=`), la última ventana
  (`ventana`, al cerrar) y las extensiones desactivadas. `ajustes.save()` relee el archivo antes de escribir.
- **Paleta de comandos** (`Ctrl+Shift+P`, `paleta.html`): para no tener que recordar ~35 atajos. Se eligió frente a
  mover la ayuda de F1 a los ajustes con un buscador: la paleta ejecuta, y muestra el atajo para aprenderlo. Los
  comandos están en `CMDS` (`ordenes.js`), **por categoría** (diciembre de 2026, pedido del usuario: Navegar, Ventanas,
  Perfiles y sesiones, Desarrollo, Simular, Capturas, Vista, Ajustes, Ayuda); al agregar un atajo, sumarlo ahí también, en
  la suya. Sin buscar se ven con títulos: las ventanas abiertas, «Recientes» (los 5 últimos usados) y las categorías; al
  buscar, una lista sola por coincidencia con la categoría al lado.
- **Bienvenida** (diciembre de 2026, `bienvenida.html`, vista `wel`): la primera vez (`ajustes.firstRun`: no había
  `ajustes.json`, o solo lo creó el sync), en la primera ventana; cinco pasos (qué es, atajos, lo que avisa y revisa al desarrollar, «Tus máquinas»: perfiles y
  conectar un repo del sync, configuración de un clic). Al cerrarla anota `bienvenida: <versión>` (`ajustes.vista`: la
  de las novedades si es mayor, así no vuelven a salir antes de sacar la versión). **Novedades** (`load({ novedades })`,
  una sola tarjeta, `#nov`): una vez, si la anotada es menor que la `version` de `src/novedades.json` (subirla al cambiarlas;
  desde el 23 de diciembre de 2026 la lista es un JSON en español e inglés, `novedades.js`, porque también la baja la tarjeta de una versión nueva); también en la paleta. `pruebas.js` y `capturas.js` crean `ajustes.json` antes para que no aparezca.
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
- **URL de la barra de título** (18 de diciembre de 2026, pedido del usuario: el `https://` en gris, «más bonito sin perder funcionalidad»): el texto completo, por
  importancia: dominio en blanco, subdominio y ruta en gris, esquema y query tenues; `http://` externo en ámbar. La flotante sigue en texto normal.
- **La URL es un campo que se edita en su lugar** (22 de diciembre de 2026, pedido del usuario: «como un navegador normal»; reemplaza a la flotante): clic o `Ctrl+L`, toda seleccionada y la lista debajo.
  No es un `<input>` en `titulo.html` (la lista no cabría en 38 px): es la misma vista de `barra.html`, transparente y sobre toda la ventana, puesta justo encima (`arg:lugar`, `ancla()`, `barEn`). Mientras se edita,
  la barra de título deja de ser zona de mover la ventana (`body.edita`): Electron la mira aunque haya otra vista encima. Un clic en un botón de la barra cierra el campo y le llega (`arg:bar:x:y`). Sin la URL a la vista
  (modo «nunca», pantalla completa) sigue la flotante, y en el inicio la grande. Sin tira de pestañas, el campo deja un hueco para mover la ventana.
- **Ventana angosta o móvil: la URL primero y un menú ⋯** (22 de diciembre de 2026, pedido del usuario: los botones se montaban y la URL pasaba a ser la marca `localhost:puerto`). `cabe()` (`titulo.html`)
  mide y pasa botones de a uno al menú (`GUARDA`, los menos usados primero) hasta que la URL tiene su lugar; atrás, recargar y los de la ventana no se guardan, y las descargas tampoco con algo que mostrar.
  El menú es nativo (`barra.otros`) y cada entrada hace clic en el botón escondido (`.gu`), así hace lo mismo. Un botón nuevo de la barra: agregarlo también en `GUARDA`.
- **Título de la página, oculto por defecto** (18 de diciembre de 2026: «ocupa mucho espacio»): con la URL a la vista no sale (está en la ayuda de la URL, la barra de
  tareas y `Ctrl+Tab`); sin URL (modo «nunca», ventana angosta o en blanco), sí. Se enciende como un botón más (`barra.tit`).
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
- **Los ajustes, en su propia ventana sin pestañas** (21 de diciembre de 2026, pedido del usuario; reemplaza al panel encima de la página): la misma mecánica que la
  pestaña de abajo (`ajustesPag`, `aparte`), 1100×760, una por perfil; no guarda su tamaño como el de las ventanas ni cuenta para «las ventanas de la última vez».
  `ventana.opciones.ajustesEncima` deja el panel encima (solo las pruebas: casi todas lo buscan en su ventana). **Reiniciar para ver un ajuste**: el idioma y encender
  o apagar las pestañas preguntan «¿Reiniciar ahora?» (`salir.ofrecerReinicio`, la única pregunta); tras reiniciar o actualizar (`reinicio`) las ventanas se reabren solas.
- **Con pestañas, los ajustes son una pestaña** (21 de diciembre de 2026, pedido del usuario: «como página completa»; sin pestañas, el panel de siempre): `aPagina()` en
  `ventana.js` abre una pestaña en blanco con `ajustesPag` (una sola por ventana: si ya está, va a ella con la sección) y su panel va a todo el tamaño (`body.pagina` en
  `marco.html`, sin ✕ ni fondo; Esc y `Ctrl+,` no la cierran: es la pestaña). Lo que depende de «esta página» (el host de Mocks o Credenciales, aplicar las reglas,
  usar una sesión, abrir del historial o los marcadores) va a la de origen (`desde`) o, si se cerró, a la última usada (`origen()`). Si navega, vuelve a ser común (`panel.dejar()`).
- **Ajustes entre procesos** (20 de diciembre de 2026): `ajustes.vigilar()` mira `ajustes.json`: lo que guarda otro argonauta (cada `--perfil` es un proceso) llega enseguida a las ventanas (`me.releer()`); las extensiones, al reiniciar.
- **Barra personalizable** (18 de diciembre de 2026, pedido del usuario; `barra.js`): clic derecho en un botón o Ajustes › Apariencia; `ajustes.json` →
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
  **En `Ctrl+L`, en su propio grupo** (30 de diciembre de 2026, pedido del usuario: un marcador a una IP, como Arcane, solo salía por la IP):
  antes no iban, porque se probó mezclarlos con el historial (también con otro formato) y al usuario no le gustó. Ahora, solo al escribir,
  hasta 3 que coinciden por nombre, URL o carpeta, en el grupo «Marcadores» encima de «Historial» (nombre, y en gris la URL y la carpeta);
  `Shift+Supr` no los borra.
  **Visitas por sitio** (mismo día, pedido del usuario: «un mapa de calor» para sugerir lo más visitado): `visitas.json` junto al historial
  (600, sin sync, se borra con «borrar todo»), `{ sitio: { s, f, u } }`. El sitio es el dominio general (`sitio()` en `historial.js`, sin la
  lista de sufijos públicos: las dos últimas partes, o tres con `.com.mx`/`.co.uk` y parecidos), salvo localhost, las IP y los hosts de una
  palabra: host y puerto (cada app es otra). Una visita cuenta en `did-navigate` cuando el sitio cambia en esa vista (no las recargas, ni
  las páginas del mismo sitio, ni las rutas de una SPA); el puntaje pesa la mitad cada 14 días (como la frecencia de Firefox), y quedan los
  300 que más pesan. Ordena las sugerencias de `Ctrl+L` y lo completado en línea (`w`, en escalones de log2: dentro de uno manda lo
  reciente) y, si el perfil lo enciende (`masVisitados` en su `ajustes.json`, apagado por defecto; Ajustes › Apariencia), da la fila
  «Más visitados» del inicio (hasta 8, de al menos 1,5 de puntaje). El calendario de calor en Ajustes › Historial quedó para después.
  **Filtro por fechas** (mismo día, pedido del usuario): chips en el buscador de `Ctrl+H` y en Ajustes › Historial (Todo, Hoy, Ayer, 7 y 30 días,
  Elegir…: dos fechas), la pieza `rangos()`/`enRango()` de `dias.html`. Es por la **última visita**: el historial guarda una entrada por URL, y
  guardar cada visita se descartó por ahora (el archivo crece). Las sin fecha, solo en «Todo». `Ctrl+H` vuelve a «Todo» al abrirse. En los
  ajustes, «Borrar estas» borra lo que muestra el filtro (lo buscado y las fechas), confirmando, en un solo cambio (`olvidarVarias`).
  **«¿Borrar?» en un diálogo** (30 de diciembre de 2026, pedido del usuario: en la fila molestaba, y en «Borrar todo» la lista desaparecía): `confirmDel`
  de `marco.html` (las 14 secciones) abre una tarjeta centrada con el fondo oscurecido y la lista a la vista; Cancelar tiene el foco, Tab alterna,
  Esc o un clic fuera cancelan. No el `confirm()` del sistema: ventana nativa, bloquea y en Wayland sale en cualquier lado. Esc lo maneja main
  (`onEsc` cierra los ajustes): la vista avisa `arg:cfd:1`/`arg:cfd:0` y `panel.js` (`conDialogo`) no cierra mientras está abierto. Queda para
  después «Borrado · Deshacer» para lo que se recupera fácil (una entrada del historial, un mock). Tienen su buscador (`Ctrl+Shift+B`, `marcadores-buscar.html`, vista propia `mkv`: agrupados por carpeta,
  nombre y URL debajo). **Historial aparte** (diciembre de 2026, pedido del usuario): `Ctrl+H` abre esa misma vista en
  modo `historial` (`showList`, `mkMode`; lo último primero, Shift+Supr borra) en lugar de Ajustes › Historial, que
  queda para administrarlo («Administrar el historial…»); el botón «Ajustes» del inicio abre en General. Los
  marcadores también van, en la ventana en blanco, como tarjetas por carpeta debajo de la barra. Ajustes › Marcadores
  (sin atajo: «Organizar…» del buscador o la paleta) edita el árbol entero y lo manda completo (como credenciales y
  mocks); ordenar y anidar es arrastrando por el asa (`move()`).
  **Favicons** (18 de diciembre de 2026, pedido del usuario; `iconos.js`, pieza `favicon.html`): `iconos.json` por perfil, por host, PNG de 32 px
  reducido en la barra de título; solo de lo que está en marcadores (y, desde el 22 de diciembre, en el historial) y solo al visitarlo o guardarlo (abrir la lista no pide nada a ningún sitio); sin sync.
  Chromium no repite `page-favicon-updated` si los favicons son los mismos que los de la página anterior (otra del mismo sitio, atrás, recargar) y una ventana adoptada
  puede perderse el aviso: la pestaña se quedaba sin ícono. En `dom-ready`, si no lo anunció, se leen de la página (`lista()`, mundo 1001); mientras, queda el del mismo sitio o
  el guardado. Lo pasajero (red, 5xx, 429) se reintenta a 1 y 4 s; un 404 no, para no llenar el registro del servidor de desarrollo.
- **Barra de título de 38 px** (18 de diciembre de 2026, pedido del usuario: antes 32 y apretada; la segunda fila, 28), con los botones más grandes y redondos.
- **Reglas por sitio y Usuarios de prueba** (22 de diciembre de 2026, sugerido en una revisión y aceptado por el usuario): los ajustes tenían 20 entradas. Mocks, URLs
  bloqueadas y Encabezados son la misma idea (reglas por host) y van en una entrada con tres pestañas arriba; por dentro siguen siendo secciones aparte, con sus
  nombres y avisos (`open('bloqueos')`). «Credenciales» se confundía con «Contraseñas»: ahora es «Usuarios de prueba» (la sección, el comando y el atajo siguen siendo `credenciales`).
  «Pestañas» y «Personalizar la barra», en la paleta, llevan a su parte de Apariencia (`panel.open(sección, texto)` la señala).
- **Historial, Autocompletado y Usuarios de prueba** (22 de diciembre de 2026, pedido del usuario): el historial, por día y con la hora (`f`, la última visita; las
  entradas anteriores no la tienen y van al final, «Antes (sin fecha)») y el favicon. Por eso `iconos.json` guarda también los de los sitios del historial, tomados al
  visitarlos (una vez por host y proceso), ahora con permisos 600, y borrar del historial quita los que sobran (`iconos.limpiar()`). Autocompletado (no le gustaban las
  pastillas) y Usuarios de prueba (quería verlos todos, no uno por host) usan la misma tarjeta por sitio, `sitios.html`; el de la ventana, primero.
  `Ctrl+H`, igual: por día, con hora e ícono (`dias.html`, la pieza que comparte con Ajustes).
- **Los select, con estilo propio en todas las vistas** (1 de enero de 2027, pedido del usuario: el menú del sistema «se siente raro»): `select.html`, que
  `vistas.js` agrega al final de cada vista. `appearance: base-select` (Chromium 135+; Electron 45 trae el 142) deja dibujar también la lista abierta: oscura, con
  ✓ en la elegida, flecha que gira y un alto máximo con scroll. Va al final para ganarle al `all: unset` de `marco.html`, pero el select cerrado (tamaño, fondo,
  letra) lo sigue decidiendo cada vista; la flecha que dibujaba `marco.html` se quitó. `display` solo en `select:not([hidden])`: si no, pisaba el `hidden` de las
  vistas que no lo fuerzan. La lista es parte de la vista, no una ventana aparte: no puede salirse de ella (la de la bóveda se alinea a la derecha).
