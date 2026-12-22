# Contraseñas y formularios

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

- **Sin extensión de KeePassXC:** Electron no implementa *native messaging*. La alternativa es Auto-Type con
  `--ozone-platform=x11`, o el gestor de contraseñas integrado (abajo), cuando llegue KeePassXC.
- **Gestores de contraseñas** (21 de diciembre de 2026, pedido del usuario: Bitwarden o KeePassXC «sin que choque con las credenciales»;
  `gestores.js`, Ajustes › Contraseñas, sección `contrasenas`): integrados en argonauta, no por extensión (ver Extensiones en `desarrollo.md`). Sus claves van **en el mismo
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
- **¿Guardar el inicio de sesión?** (diciembre de 2026, `guardar.js`): un vigilante en el mundo aislado 1001 captura
  usuario y clave al enviar (submit, clic en un botón o Enter; no con dos claves: registro) y avisa `arg:enviado` **sin
  la clave** (main la lee del mundo aislado: así no aparece en la consola). Pregunta si el formulario desaparece en
  ~6 s (el login funcionó), como chips de la segunda fila (`asking`): «Guardar» (usuarios.json),
  «No», «Nunca en este sitio» (`noGuardar`). **La sesión ya no se ofrece ahí** (18 de diciembre de 2026, pedido del usuario: con la
  clave ya guardada seguía preguntando siempre); solo con `Ctrl+Alt+U`. Solo localhost y perfiles
  con nombre (elección del usuario: los externos no, por la clave en texto plano).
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
- **KeePassXC en el gestor de contraseñas** (el usuario dijo que sí el 21 de diciembre de 2026, después de Bitwarden): un segundo gestor en
  `GESTORES` (`gestores.js`) que habla el protocolo de KeePassXC-Browser con `keepassxc-proxy` (stdin/stdout, JSON con largo delante): asociarse
  (`associate`, la clave guardada en la máquina, 600), `get-logins` por URL. Va cifrado con NaCl box (X25519 + XSalsa20-Poly1305): Node trae X25519
  pero no XSalsa20-Poly1305, y no se suman dependencias: escribirlo a mano y probarlo con vectores conocidos. En Windows, el proxy es un named pipe.
