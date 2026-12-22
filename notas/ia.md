# Panel de IA

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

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
