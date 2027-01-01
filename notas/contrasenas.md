# Contraseñas y formularios

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

- **Sin extensión de KeePassXC:** Electron no implementa *native messaging*: argonauta habla su protocolo por su cuenta (abajo, KeePassXC).
- **Gestores de contraseñas** (21 de diciembre de 2026, pedido del usuario: Bitwarden o KeePassXC «sin que choque con las credenciales»;
  `gestores.js`, Ajustes › Contraseñas, sección `contrasenas`): integrados en argonauta, no por extensión (ver Extensiones en `desarrollo.md`). Sus claves van **en el mismo
  desplegable de los login** (`selector.js`), en su propio grupo debajo de las de prueba («De prueba»): un solo lugar, sin mezclar los datos.
  **En localhost (`local()`: también 127.x, 0.0.0.0 y [::1]), el desplegable no le pide nada al gestor** (26 de diciembre de 2026, pedido del usuario:
  con una app local sin usuarios de prueba solo salía «Bitwarden · Bloqueado», y la bóveda en cambio empezaba por los de prueba). `rellenar.js` pasa
  `G = 'otp'` al desplegable: el script se instala igual (el «Rellenar el login» del clic derecho lo necesita aunque no haya usuarios de prueba) y los
  códigos de verificación siguen viniendo del gestor (los de prueba no tienen). Los desplegables sobre la página (`selector.js`, `campos.js`) llevan su
  CSS en una hoja construida (`adoptedStyleSheets`), como `visor.js` y `vacia.js`: con la CSP de la página (`default-src 'self'`) un `<style>` no
  carga y quedaba el texto suelto, sin caja (mismo día). Nunca se
  guardan en argonauta ni viajan con el sync; se piden al enfocar un login (el desplegable avisa `arg:login:buscar` una vez, `__arg.buscado`) o con
  `Ctrl+U`, y la página recibe solo nombre y usuario (las claves quedan en `ofrecidos`, en main). Lo rellenado desde un gestor no se ofrece guardar
  (`usadoGestor`, `login.js`). **Bitwarden**: su CLI con `bw serve` (rechaza las peticiones con Origin: una página no llega); si no responde y `bw`
  está instalado, argonauta lo arranca y lo cierra al salir (`ARGONAUTA_BW` en las pruebas: se usa un servidor falso). Lo busca también en
  `~/.bun/bin`, `~/.local/bin`, npm y volta (desde el menú de aplicaciones el PATH no las trae), y si es un script de Node (bun, npm) lo corre con
  `process.execPath` y `ELECTRON_RUN_AS_NODE` (el `node` de fnm o nvm solo existe en la terminal; probado con el `bw` del usuario). `bw login`, una vez en la
  terminal; desbloquear, con la contraseña maestra en la tarjeta de `dialogo.js` (modo `clave`, `dlg.clave()`), desde el desplegable o los ajustes.
  `ajustes.json` → `gestores: { argonauta: { on, bloqueo }, bitwarden: { on, puerto } }`, de la máquina y **de cada perfil** (22 de diciembre de 2026, pedido del usuario: encendido en el principal no lo enciende en los demás; `gestores.de(P).gestor('bitwarden')`; las aisladas, el del perfil desde el que se abren: `PG` en `ventana.js`). `bw` es uno: en el mismo puerto comparten cuenta y desbloqueo. KeePassXC, hecho después (ver abajo).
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
- **Las contraseñas de argonauta** (23 de diciembre de 2026, pedido del usuario: «un sistema de passwords seguro, como un navegador, y eliges
  si usar el del navegador o Bitwarden», que «se sienta integrado», que use lo del sync «para que no haya tantas cosas» y que esté **activado por
  defecto si no hay otro gestor, como elegir el predeterminado**). Cambia «nada se guarda en argonauta» y «¿Guardar?» solo en localhost: ese
  motivo era el texto plano de `usuarios.json`. `gestor-propio.js`, id `argonauta`, primero en `GESTORES`.
  - **Uno por perfil:** `gestores.usar` = `argonauta` (por defecto) | `bitwarden` | `ninguno`; sin `usar`, Bitwarden si tenía `bitwarden.on` de
    antes. `principal()` es el de la bóveda, las passkeys, «¿Guardar?» y el clic derecho. Ajustes › Contraseñas: tres opciones (radio). Cambiar no
    borra nada; «Traer las de Bitwarden» y «Llevarlas a Bitwarden» (`traspasar`, sin repetir misma dirección, usuario y clave). Si Bitwarden falla
    no se vuelve solo a argonauta (las claves quedarían en dos lados).
  - **Habla como Bitwarden:** mismos métodos y formato de cuentas (type 1, `login.uris`, `fido2Credentials`): `boveda.js`, `passkeys.js`,
    `rellenar.js` y `login.js` no saben cuál es; exportar da un JSON que Bitwarden importa.
  - **«¿Guardar?» con una sola opción** (mismo día, pedido del usuario: ofrecía «Guardar en argonauta» y «En Usuarios de prueba» a la vez):
    en localhost, Usuarios de prueba (las cuentas de una app en desarrollo son de prueba, y ahí tienen nombre o rol y `Ctrl+U`); afuera, el
    gestor. Sin gestor, un perfil con nombre sigue guardando los de afuera en Usuarios de prueba. El usuario también propuso «siempre el gestor
    y los de prueba a mano»: es cambiar `ge` en `login.js` si lo prefiere.
  - **Cambiar de gestor, con confirmación** (mismo día, pedido del usuario: «blindar esa parte»): el botón de opción no cambia nada; abre
    debajo una tarjeta que dice qué pasa con las que tiene (no se borran, dejan de ofrecerse y de sincronizarse; cómo llevarlas o traerlas;
    Bitwarden sin instalar) y el foco empieza en Cancelar (las flechas mueven un grupo de opciones, y un Enter por reflejo no cambia nada).
    Al dejar argonauta con contraseña maestra, se bloquea. Accesibilidad de la sección: etiquetas en los campos (el placeholder no lo es),
    Mostrar u Ocultar, aviso de Bloq Mayús, «corta» o «no coinciden» mientras se escribe (el botón, desactivado), el foco no se pierde al
    volver a pintar, y un enlace a Usuarios de prueba. Un repintado que no es respuesta de algo de la sección (sin `msg`: el panel al
    abrirse, otra ventana, el sync) espera mientras hay una confirmación, un formulario abierto o algo escrito (`diferido`, `alDia`): en CI
    llegaba tarde y se llevaba la confirmación (en una máquina rápida no se veía). Lo mismo con la respuesta tardía de algo anterior
    (`esperando`: solo pinta la respuesta de lo último que se mandó, si no empezaste otra cosa; si no, pone el mensaje y espera). En todos los ajustes: foco visible en botones y enlaces, y el pie con `role=status`.
  - **El desplegable y la bóveda, para el teclado y el lector de pantalla** (mismo día, pedido del usuario). Desplegable (`selector.js`):
    `listbox`/`option` con `aria-selected` y una región `status` que dice la elegida («u0, Rol 0, 1 / 30»): el foco sigue en el campo de la
    página y `aria-activedescendant` no cruza el shadow DOM cerrado, y no se tocan los atributos de la página. Alto máximo con scroll a la
    elegida, RePág/AvPág de a cinco, arriba del campo si no cabe abajo, sin salirse por la derecha, el texto entero en `title`. `A.raiz`
    (el shadow root) es para las pruebas: lo ve el mundo aislado, no la página. Bóveda (`boveda.html`): cada fila es un botón con nombre
    y trae copiar usuario y contraseña sin abrirla (como la extensión de Bitwarden; la clave se pide a main solo al copiar); lo copiado se
    anuncia; Enter en el buscador abre la primera, Inicio y Fin en la lista, escribir vuelve al buscador. **Borrar ya no es «clic otra vez
    en 3 s»** (un tiempo límite no sirve con lector de pantalla ni a quien va lento): pregunta en el pie, con el foco en Cancelar. Con
    cambios sin guardar en el editor, Volver, Cancelar, la ✕, Esc y el clic fuera preguntan (Esc lo decide la vista: `esc` de `tarjeta.js`).
    En localhost, una línea lleva a Usuarios de prueba.
  - **En localhost, la tarjeta de la bóveda empieza por los usuarios de prueba del sitio** (pedido del usuario, 23 de diciembre de 2026): el
    botón, `Ctrl+Shift+Y` y la paleta (`bovT` en `ventana.js`, `abrir('prueba')` en `boveda.html`). Primero se probó abrir Ajustes › Usuarios de
    prueba, y el usuario pidió una ventana flotante como la de las contraseñas: la misma tarjeta, con la lista del host:puerto, copiar sin
    abrir, editar, agregar y borrar (`pruebas`, `prueba`, `guardarPrueba`, `borrarPrueba` en `boveda.js`; se editan por posición y antes se
    comprueba que ahí sigue el mismo usuario; con `usuarios.json` roto no se escribe). «Bóveda de contraseñas» pasa a la bóveda (una cuenta
    de verdad en localhost: staging, un SSO), y su línea de localhost vuelve; «Todos los sitios», a los ajustes. Abierta, el atajo la cierra.
  - **Rellenar, escanear el QR, filtrar por carpeta y el sync que se ve** (1 de enero de 2027, pedido del usuario). **Rellenar**: un botón
    en cada fila (al lado de copiar, también en los usuarios de prueba) y en el pie de la cuenta; va por `rellenar.js` (`rellenar(u, p,
    gestor)` → `__arg.rellenarAqui`, que ahora dice si encontró un login; sin el desplegable instalado, lo instala antes) y cierra la
    tarjeta. Una cuenta que no es de este sitio (no está en `g.buscar(url)`) abre la cuenta y pregunta en el pie («¿Rellenar igual?»,
    foco en Cancelar): así no se le da sin querer a una página que imita a otra, como avisa Bitwarden. **Escanear** (el botón al lado de
    la clave del código en el editor, como el de la extensión): main captura la página (`capturePage`, lo que se ve: la tarjeta no
    tapa nada porque es otra vista) y la lee con `leerqr.js`, escrito a mano (sin dependencias; `BarcodeDetector` no existe en Chromium
    para Linux): localizadores por sus rachas 1:1:3:1:1 en filas, columna y diagonal, la grilla por los tres centros (un QR de pantalla
    no tiene perspectiva), formato por BCH, Reed-Solomon y los modos numérico, alfanumérico y bytes. Las tablas de los cuatro niveles
    y los patrones salen de `qr.js` (`patrones`, `zigzag`, `formato`; el codificador da lo mismo que antes). Solo acepta `otpauth://totp/`
    o `steam://`; llena el nombre y el usuario con los del otpauth si están vacíos. **Carpetas**: un `select` al lado del buscador (sin
    carpetas o con KeePassXC, oculto), con «Sin carpeta»; filtra en main antes de cortar en 300, y una cuenta nueva empieza en la carpeta
    elegida. **Sincronizar** gira mientras tanto (al menos 0,7 s, para que se vea; con movimiento reducido, late), y al terminar se
    pone verde y anuncia «Sincronizado».
  - **Integrado:** con nada guardado para el sitio, su grupo no sale en el desplegable ni en los códigos (Bitwarden sí dice «Nada guardado»). Sin
    crear no se crea por mirar: se crea al guardar (con el llavero, sin preguntar). Una página que llama a `navigator.credentials.get` sin bóveda
    sigue con lo de Electron. El submenú del clic derecho, solo en campos editables (Bitwarden, siempre, como su extensión). El escudo, por defecto.
  - **Formato** (`boveda.json` v2, 600, escrito a un temporal y renombrado): `{ clave: { sistema } | { maestra: { kdf, iv, tag, ct } }, cuentas: { id:
    sello }, carpetas: { id: sello } }`. Una clave de la bóveda al azar cifra **cada cuenta por separado** (AES-256-GCM, el id en el AAD); solo se
    vuelve a cifrar lo que cambió (`planos`), para que el sync compare cifrados. La clave se guarda envuelta por el **llavero del sistema**
    (`safeStorage`: se abre sola, como Chrome) o por la **contraseña maestra** opcional (scrypt N = 2^17, r = 8, como la principal de Firefox;
    mínimo 8). Cambiarla o quitarla solo vuelve a envolver la clave. Bloqueo por inactividad (`gestores.argonauta.bloqueo`, 15 min; 0, al
    cerrar), solo con contraseña maestra. En Linux, `basic_text` y `unknown` no cuentan como llavero (clave fija): la maestra es obligatoria.
    `ARGONAUTA_LLAVERO=prueba|no` en las pruebas (Xvfb no tiene llavero y Windows sí: así es igual en todos). Estado extra: `nueva` y `llavero`
    (el llavero ya no la abre). `cerrar()` olvida lo de memoria (en las pruebas: `bloquear()` con el llavero no hace nada).
  - **No Argon2id** (el usuario lo quiso «como KeePass»): `crypto.argon2` existe en el Node de Electron 45 (24.24) pero lanza
    `ERR_CRYPTO_ARGON2_NOT_SUPPORTED` (Electron usa BoringSSL; Node lo saca de OpenSSL 3.2). Mirar `typeof` no alcanza: probarlo de verdad.
  - **Sync** (`boveda` en `sync.js`, `externo`): un secreto más (en un repo, `.enc`, solo con frase; en el servidor, como todo). Viajan la clave
    de la bóveda y los cifrados de cada cuenta, protegidos por el transporte; **la contraseña maestra es de cada equipo y no viaja**. No se lee
    del archivo: `ganchos.boveda(perfil)` (lo pone `sincronizar.js`) da `paraSync()` (null si está bloqueada, o sin llavero y sin crear: esa vez
    se salta), `deSync()` y `unir()` (dos bóvedas con distinta clave: la de aquí se vuelve a cifrar con la otra, antes de fusionar). La CLI no
    la toca. **Base propia** (`st.bovedas`, sin la clave): solo avanza cuando se sincronizó; con la del repo, lo que llegaba mientras estaba
    bloqueada parecía borrado la vez siguiente (y se borraba en todos). Conflictos: en Ajustes › Sincronización, nombre, usuario y fecha
    (`describir`), nunca la clave. El servidor no cambia: guarda un bloque cifrado sin mirar qué archivos lleva.
  - **Lo que se cede** (dicho al usuario): sin contraseña maestra, quien use la sesión abierta o un programa del usuario puede leerlas (como
    Chrome). Con sync, la copia en `repos/` se abre con la clave del sync: desde la 0.27.0 esa clave va envuelta por el llavero (ver
    `perfiles-y-sync.md`), así que ya no basta con leer el disco; sin llavero (Linux sin uno de verdad) sigue en base64, 600.
  - **Coincidencia de URLs** como Bitwarden: dominio base (`a.co.uk`, con tres partes) y `match` (1 host, 2 empieza por, 3 exacta, 5 nunca; 4,
    regex, nunca: no se ejecuta lo que viene en los datos). `localhost` y las IP, por host **y puerto**: cada app en desarrollo, la suya.
    **La de las que no dicen nada, elegible** (24 de diciembre de 2026, pedido del usuario: con varios subdominios de un dominio, que salgan solo las
    del subdominio, «como Bitwarden: host, domain, exact»): `gestores.coincidencia` del perfil (`host` | `inicio` | `exacta`; sin ella, el
    dominio base), en Ajustes › Contraseñas, «Sugerencias en cada sitio» (`#suger`). Un `match` propio de la cuenta gana (también 0, el dominio
    base, explícito). Con Bitwarden se aplica encima de lo que da `bw serve` (que elige por el dominio base): solo afina. KeePassXC no da la URL
    de cada entrada: lo decide él, en sus ajustes (la sección lo dice). Las estrictas (`inicio`, `exacta`) pueden no reconocer la cuenta en
    «¿Guardar?» (busca por el origen) ni para guardar una passkey nueva en ella: es lo que se elige.
  - **Importar** (CSV de Chrome, Edge, Firefox, Safari o Bitwarden por el nombre de las columnas, o JSON de Bitwarden sin cifrar) y **exportar**
    (JSON de Bitwarden sin cifrar, archivo 600; con contraseña maestra, la pide). Passkeys propias con AAGUID en ceros.
- **KeePassXC en el gestor de contraseñas** (el usuario dijo que sí el 21 de diciembre de 2026; hecho el 23): un tercer gestor en `GESTORES`
  (`keepassxc.js`), con el protocolo de KeePassXC-Browser. **Directo al socket de KeePassXC**, no por `keepassxc-proxy`: el proxy solo
  traduce native messaging (largo delante) a ese socket, y así no hay que encontrarlo ni arrancarlo. Linux:
  `$XDG_RUNTIME_DIR/app/org.keepassxc.KeePassXC/org.keepassxc.KeePassXC.BrowserServer` (flatpak y 2.7+), `$XDG_RUNTIME_DIR/…` y `$TMPDIR`;
  Windows, el named pipe `org.keepassxc.KeePassXC.BrowserServer_<usuario>`. Probado contra el KeePassXC 2.8 (flatpak) del usuario: el
  intercambio de claves y «bloqueada» (sin asociarse: eso abre una ventana suya).
  - **Cifrado:** NaCl box escrito a mano (`nacl.js`: HSalsa20, XSalsa20, Poly1305 con BigInt; X25519 sí es de Node, por JWK y PKCS#8).
    Igual que libsodium en 10 largos (0 a 1000 bytes), en Node y en el de Electron (BoringSSL); tres vectores de libsodium quedan en la
    prueba. Un par de claves nuevo por conexión; KeePassXC contesta con el nonce de la pregunta incrementado (se comprueba).
  - **Asociarse:** KeePassXC muestra su ventana, el usuario acepta y le pone un nombre; se guarda por hash de la base `{ id, key }` (la
    clave pública de identidad) en `keepassxc.json` del perfil, 600, envuelto por el llavero si hay uno. «Desconectar» lo borra (en
    KeePassXC queda hasta quitarlo ahí). `test-associate` una vez por base y conexión: KeePassXC recuerda la asociación por `clientID`
    (uno por conexión), y sin ella `get-logins`, `get-totp` y las passkeys dan el error 8. Por eso `probada` lleva el número de conexión:
    antes, si KeePassXC se reiniciaba, argonauta no volvía a probarla y todo fallaba hasta reiniciar argonauta (arreglado el 23 de diciembre de 2026).
  - **Estados:** `unlocked`, `locked` (código 1), `sinAsociar`, `falta` (sin socket). Desbloquear no es con contraseña: `get-databasehash`
    con `triggerUnlock` hace que KeePassXC muestre su ventana, y se espera hasta 2 min (`gestores.abrir`, rama `externo`).
  - **Lo que el protocolo no tiene:** listar todas (`get-logins` es por URL: la bóveda muestra las del sitio, `limites.soloSitio`, y busca
    entre las ya vistas), borrar, carpetas, notas, el secreto TOTP y el nombre al guardar (`set-login` lo pone por la URL). Guardar y
    actualizar, por `set-login` (actualizar puede preguntar en KeePassXC). El generador es el de argonauta (el de KeePassXC abre una
    ventana suya).
  - **Códigos de verificación** (23 de diciembre de 2026, pedido del usuario): KeePassXC no da el secreto, solo el código. `get-logins`
    trae `totp` (el código de ese momento) en las cuentas que lo tienen: eso marca `otp: true` en el ítem, y el código se pide al usarlo con
    `get-totp` (`g.codigo(id)`; `rellenar.js` y `boveda.js` usan `codigoDe`: el secreto con `totp.js`, o el gestor). El período no se
    sabe: lo que queda se cuenta en tramos de 30 s; con otro múltiplo de 30, al vencer se pide otra vez y sigue saliendo el bueno.
  - **Passkeys** (23 de diciembre de 2026, pedido del usuario; antes, las de Electron con `sinPasskeys`): KeePassXC 2.7.7+ hace el
    autenticador entero (`passkeys-get`, `passkeys-register`): su ventana pregunta y firma, y las claves no salen de él. `g.passkey(op, o,
    origen)` le arma las opciones como la extensión (base64url, `keys` de la asociación) y `passkeys.js` (`externa`) traduce: la credencial
    (base64 o base64url; si no trae `authenticatorData` ni `publicKey`, como las versiones de antes, salen de la atestación con un lector
    CBOR mínimo y la clave COSE → JWK → SPKI) o `{ errorCode }`: 15, 20 y 29 (sin passkey para el sitio, sin atestación o algoritmo que
    admita) siguen con lo de Electron; 21, `InvalidStateError`; 25–28, `SecurityError`; lo demás, `NotAllowedError` (con aviso, salvo
    cancelar: 6 y 22). KeePassXC rechaza un origen que no sea https: en `http://localhost`, lo de Electron. Sin probar contra el
    KeePassXC de verdad: los formatos salen del código de KeePassXC y de su extensión.
  - **Pruebas:** un KeePassXC falso con el protocolo (cifra con `nacl.js` del lado del servidor). `ARGONAUTA_KEEPASSXC` apunta a la ruta
    del socket; pruebas.js la pone siempre en una que no existe: al sumar KeePassXC, la prueba de Bitwarden elegía por posición y lo
    encendió, y argonauta se conectó al KeePassXC de verdad del usuario (le abrió la ventana de desbloquear).
