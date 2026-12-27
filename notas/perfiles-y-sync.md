# Perfiles, sesiones y sincronización

El detalle y el porqué de cada decisión, en el orden en que se tomaron. El resumen está en `AGENTS.md`; al cambiar una decisión, actualizar las dos.

- **Sesiones de los sitios externos** (18 de diciembre de 2026, pedido del usuario: perdía su login de Google al cerrar): se recuerdan
  **por defecto** en el perfil principal, la misma sesión que localhost (`persist()` en `comun.js`). Se apaga en Ajustes › General (`externos: false`,
  de la máquina): borra cookies y datos de esos sitios (`olvidarExternos`, también al salir) y vuelven a ser temporales. Lo que
  dicen otras notas de «lo externo es temporal» es de antes. Sus cookies de sesión no se alargan (solo las de localhost) ni se ofrecen guardar sus claves.
- **Perfiles:** lo temporal (ventanas aisladas, `--temp`, archivos) va en `/tmp/argonauta-<pid>` (se borra al salir y se limpian
  los restos al arrancar). El principal, en `~/.config/argonauta/localhost`, que solo un proceso a la vez
  puede usar (pid en `argonauta.pid`, que se valida con `/proc/<pid>/cmdline`). Si una segunda instancia arranca con localhost,
  le pasa la URL al dueño por el socket `argonauta.sock` y sale. `--temp` lo desactiva.
  Las sesiones temporales (sitios externos, ventanas aisladas) están en disco dentro de `/tmp/argonauta-<pid>` y no en
  memoria: Electron no carga extensiones en sesiones en memoria. Las vistas internas usan la partición en memoria `vistas`.
- **Cookies de sesión de localhost:** Chromium las borra al cerrar (y con ellas el login de muchos backends). Al salir
  (`before-quit`, retenido hasta 2 s) `keepSessionCookies` las vuelve a guardar con 30 días de caducidad. Solo en el
  perfil de localhost: el usuario pidió que los perfiles con nombre sigan como Chrome.
- **Perfiles con nombre** (`--perfil=nombre`, en `~/.config/argonauta/perfiles/`): excepción a «lo externo es temporal»,
  para staging o paneles. Mismo mecanismo de dueño único y socket que localhost (`claim()`). Desde diciembre de 2026,
  **como los de Firefox**: cada uno tiene sus datos (marcadores, mocks, bloqueos, credenciales, encabezados, sesiones
  guardadas, nombres de puertos y «Nunca en este sitio») en `perfiles/<n>/config` (`comun.datos`); el principal
  (localhost y lo temporal) los sigue teniendo en `DIR`. Sin herencia entre perfiles (aislamiento, y dos proyectos
  usan el mismo puerto). **Globales**: la interfaz, los avisos y las extensiones. Cada módulo de datos es una fábrica
  (`porPerfil(make)`: exporta el principal y `de(perfil)`); la ventana usa los de `P` (su perfil si es la dueña, si no
  el principal) y se lo pasa al panel (`x.P`) y a `red.watch`. Los encabezados se aplican por sesión según su perfil;
  `headersFor(u)` sin perfil junta los de todos (para ocultarlos en el reporte). **Los nombres de perfil (y de repo del sync) no empiezan con punto** (`/^[\w-][\w.-]*$/` en `perfiles.js`, `comun.js`, `sync.js` y `navegador.js`): «..» era `~/.config/argonauta` (revisión de seguridad del 21 de diciembre de 2026: un `.argonauta-perfil` de un repo ajeno podía pedirlo, y borrarlo habría borrado toda la configuración). «principal» es un nombre reservado
  (`--perfil=principal`: el principal, ignorando el archivo). **`.argonauta-perfil`** (`perfilDeArgs` en `comun.js`): sin
  `--perfil` ni `--temp`, el de ese archivo en la carpeta desde donde se corrió argo (`OWD` o `cwd`) o la más cercana
  de arriba; la primera línea con algo (`#` comenta). Desde el `.desktop` la carpeta es `HOME`.
  `Ctrl+Alt+P`: la paleta en modo `perfil` (escribir un nombre lo crea); `abrirEn()` usa el socket si otro proceso
  es el dueño. El historial también es de cada uno.
  **Apariencia** (`apariencia.js`, elección del usuario: set de 16 íconos propios en SVG frente a emoji o la inicial;
  8 colores): `apariencia: { color, icono }` en el ajustes.json del perfil (viaja con el sync), con uno por defecto
  sacado del nombre. En la barra, **pastilla + línea** de su color (`#pf`, `#pl` en `titulo.html`; reemplazó al chip
  morado «Perfil «x»»; clic: el selector de perfiles, como `Ctrl+Alt+P`; hasta el 23 de diciembre de 2026 abría Ajustes › Perfiles, y el usuario pidió el selector); también en el visor de `Ctrl+Tab` (`me.perfil()`). El principal
  lleva la pastilla «Principal» con la casa gris, sin la línea, solo si hay algún perfil con nombre (`hayOtros()`; `crear` y `borrar` repintan las ventanas) (pedido del usuario, 26 de diciembre de 2026; antes no se marcaba); en el visor de `Ctrl+Tab`, nada (`me.perfil()` sigue en `null`). **Ajustes › Perfiles** (`ajustes-perfiles.html`): tarjetas que se arrastran para ordenarlas
  (`ordenPerfiles`, de la máquina; también el principal, y el orden de `Ctrl+Alt+P`), no tabla (el
  usuario no quería un formulario): «Abrir» a la vista y lo demás en un menú `⋯` (editar nombre, color e ícono;
  sincronizar con; borrar, no si este proceso ya lo abrió: se suelta al reiniciar); «+ Nuevo perfil» abre el editor en
  la tarjeta. Los repos van aparte, en **Ajustes › Sincronización** (`ajustes-sync.html`, sección `sync`), para no
  mezclar perfiles y sync.
- **Sesiones guardadas** (`Ctrl+Alt+U`, `sesiones.js`, `sesiones.json` con 600): cookies del origen (con HttpOnly) y
  los dos storages y, desde el 21 de diciembre de 2026, IndexedDB (`indexeddb.js`: vacía y llena los almacenes en vez de borrar la base, que esperaría a las conexiones de la página), por `host:puerto`. La interfaz es la paleta en modo `ses` (`open(lista, { nuevo, reemplazar })`):
  se eligió frente a una vista nueva. Administrarlas (renombrar, borrar, usar) va en Ajustes › Sesiones, que recibe un
  resumen (`summary()`) sin los valores de las cookies.
- **Sync entre máquinas con git** (diciembre de 2026, `sync.js`; frente a una carpeta sincronizada, un gist o un
  servidor propio): `argo --sync <remoto>` en un repo del usuario (el remoto no puede empezar con `-` y `GIT_ALLOW_PROTOCOL` deja solo https, http, ssh, git y file: `ext::` ejecutaría comandos) (vacío o con `argonauta-sync.json`; uno con otros
  archivos se rechaza), una carpeta por perfil (`principal/`), un clon por repo en `repos/<nombre>/` y su estado en
  `repos/<nombre>.json` (600). **git solo guarda**: argonauta fusiona a tres vías en JS (base = último commit
  sincronizado) por elemento (`split`/`join` de cada archivo: mock por método y ruta, marcador por URL y carpeta por
  camino, ajuste por clave) y sube encima de `origin/main`, sin `git merge`; si el push falla y el remoto avanzó,
  reintenta (git no siempre dice «rejected»). El orden (marcadores, mocks) sigue al remoto si aquí no se reordenó.
  **Conflictos los decide el usuario**: cada máquina conserva lo suyo, no se sube, y queda en `pendientes` con su base
  hasta que elige (`--mia`/`--remota`, `elegida`); si no, en el siguiente sync parecería un cambio solo local.
  No van historial, ventanas, sesiones ni las claves de máquina de `ajustes.json` (`ventana`, `devtools`,
  `bienvenida`, `actualizacion`). El navegador sincroniza al arrancar y al salir (hasta 2 s); `ajustes.firstRun` mira
  además si `ajustes.json` tiene `bienvenida` o `ventana`, porque el sync puede crearlo antes de la primera vez.
  **Varios perfiles por repo** (una carpeta cada uno; un perfil va a un solo repo: `repoDe`): `agregar`, `sacar`
  (`--borrar-del-repo` la saca para todos: en las otras máquinas, una carpeta que estaba en la base y ya no está deja
  de sincronizarse **sin borrar sus datos**, `sacados`), `renombrar` (sigue en su carpeta). Al conectar sin decir
  cuáles, trae los perfiles del repo (y crea los que falten) o, si está vacío, el principal. `sincronizar.js` es la
  parte del navegador (al arrancar, al salir, releer lo que llega); Ajustes › Perfiles conecta y elige el repo.
  **Secretos cifrados** (`usuarios.json` y `encabezados.json`, como `.enc` en el repo): una frase por repo (la misma en
  todas las máquinas, elección del usuario), scrypt con el `salt` de `argonauta-sync.json` + AES-256-GCM, y un `check`
  cifrado ahí para saber si una frase es la correcta (`ponerFrase`). Se guarda la clave, no la frase
  (`repos/<n>.clave`, 600). Sin la clave, los secretos no se tocan (ni se borran en el repo: `cifrado: 'falta'`); la
  base de los secretos solo cuenta si esta máquina ya los sincronizó con esa frase (`conSecretos`): si no, lo que no
  tuviera se subiría como borrado. **Sync tras guardar**: `writeJson` y los `save` de ajustes (solo las claves que
  viajan) avisan por `comun.alCambiar`; 30 s después del último (`ARGONAUTA_SYNC_MS` en las pruebas) y cada 10 min.
  **Conflictos**: toast con «Resolver» → Ajustes › Sincronización, las dos versiones con las líneas distintas marcadas
  (comparadas con los valores reales: en credenciales y encabezados, tapados hasta «Ver»); lo que trae se avisa con el
  tipo `sync` (se puede apagar).
- **Las claves del sync, en el llavero del sistema** (23 de diciembre de 2026, pedido del usuario). `repos/<n>.clave` es `{ llavero }` y
  `repos/<n>.cuenta` es `{ url, llavero }` (token y clave envueltos con `llavero.js`, el mismo de la bóveda); sin llavero, como antes, y al
  haberlo se envuelven solas al leerlas. `repos/<n>.base` del servidor (todos los archivos, también los secretos y la clave de la bóveda) va
  cifrada con la clave de la cuenta; una de antes, en claro, se cifra al leerla. La CLI: `safeStorage` solo funciona en Electron ya listo, así
  que `argo --sync…` desde bun (bun link) se vuelve a lanzar en Electron, sin ventanas (`app.whenReady`, `disableHardwareAcceleration`), si
  hay escritorio (`DISPLAY` o `WAYLAND_DISPLAY`); Electron avisa que arrancó con un archivo (`ARGONAUTA_SYNC_LISTO`) y, si no llega a
  arrancar, la sync corre en bun sin llavero (lo de Chromium al arrancar no se muestra). Sin llavero: la clave del repo envuelta cuenta como
  que falta (los secretos no viajan ni se borran; `argo --sync --frase` la vuelve a poner, en base64); la cuenta del servidor da un error
  que dice qué hacer. Desconectar funciona igual. `ELECTRON_RUN_AS_NODE` (las pruebas) no pasa por Electron: `ARGONAUTA_LLAVERO=prueba` vale ahí.
- **El llavero en Windows no duraba un arranque** (27 de diciembre de 2026; «el llavero del sistema no abre servidor.cuenta»). En Windows
  `safeStorage` no usa un llavero aparte: Chromium crea una clave al azar, la protege con DPAPI y la guarda en el `Local State` de `userData`,
  que es la carpeta temporal del proceso (`argonauta-<pid>`, se borra al salir). Cada arranque traía otra clave: no se abrían la cuenta del
  servidor, la `.clave` de los repos ni la clave de la bóveda. Y `argo --sync` en Electron usaba otra más (su `userData` era `%APPDATA%\argonauta`).
  `llavero.fijar()` guarda el `os_crypt` de `Local State` en `llavero-windows.json` (en la carpeta de configuración, 600, sin sync: sigue
  protegido por DPAPI) y lo escribe en el `Local State` nuevo antes de que arranque Chromium; el navegador y `argo --sync` (ahora también con
  `userData` temporal) lo llaman. Chromium escribe `Local State` unos segundos después de arrancar: la primera vez `argo --sync` espera a tenerla
  guardada (hasta 20 s). Lo cifrado antes con una clave perdida no se recupera: se vuelve a entrar una vez. Linux y macOS no lo necesitan (la
  clave está en el llavero del sistema). La prueba lanza dos Electron con carpetas temporales distintas, solo en Windows.
  El mismo día, `llavero.js` pasó a `encryptStringAsync`/`decryptStringAsync`: las síncronas (y `isEncryptionAvailable`) están obsoletas
  desde Electron 45 y avisaban en la consola. Las asíncronas abren lo cifrado con las de antes y usan la misma clave de `Local State`
  (probado en Windows). `llavero()` sigue siendo síncrono (¿hay llavero?: la app lista y, en Linux, un backend de verdad); cifrar y descifrar
  dan promesas, así que en `sync.js` son asíncronas `clave`, `cuenta`, `ponerClave`, `ponerCuenta`, el transporte del servidor y `desconectar`.
- **Las contraseñas de argonauta en el sync** (23 de diciembre de 2026): `boveda.json` es un archivo `externo` (lo leen y escriben los ganchos del
  gestor, solo con la bóveda abierta) con su propia base en el estado (`bovedas`). El detalle, en `contrasenas.md`.
- **Sync con argonauta-server** (21 de diciembre de 2026, pedido del usuario: un sync sin repo, self-hosted): `server/` en este repo y no en uno aparte (comparten el
  protocolo y se prueban juntos), con Hono, Bun y SQLite, su propio `package.json` y etiquetas `server-v*` (`servidor.yml`: imagen en GHCR; **sin versión de GitHub**, que
  `version.js` tomaría como la última del navegador). `sync.js` fusiona igual y solo cambia el **transporte** (`porGit`, `porServidor`); `servidor.js` es el cliente.
  **Ajustes › Sincronización sin ruido** (mismo día, pedido del usuario): con algo conectado, solo su tarjeta; el formulario sale con
  «Cambiar a un servidor…»/«…repo de git…», que se lleva los perfiles con sus carpetas (`desde`, `mudanza`) y desconecta el anterior solo si todo salió bien.
  **Una conexión a la vez** (22 de diciembre de 2026, pedido del usuario): con algo conectado no se puede agregar otro repo ni servidor; se quitó «Conectar otro…».
  Lo exige `revisar()` en `sync.js` (vale para Ajustes, la bienvenida y la terminal); con `desde` sí, porque reemplaza. Quien ya tenía varias las conserva y siguen
  sincronizando: por eso lo de varios repos (`repoDe`, `--repo=`) sigue en el código.
  **Panel de administración** (mismo día, pedido del usuario, con **Svelte** porque le gusta): `server/panel/` (Svelte 5 + Vite, sin SvelteKit), compilado en el Dockerfile y servido por
  Hono en `/admin` (`panel.js`), solo con `ADMIN_PASSWORD`. Lo mismo que `argonauta-admin`; sesión en memoria con cookie `__Host-`, encabezado propio contra CSRF y CSP sin nada
  en línea (sin transiciones de Svelte: inyectan estilos). Base del panel del modo empresa.
  Una sola copia cifrada por cuenta con todos los archivos; `PUT` con la `rev` de base, y 409 si otra máquina se adelantó (se vuelve a fusionar).
  **Solo correo y contraseña** (pedido del usuario, sin frase): scrypt en el navegador da `auth` (se envía) y `kek` (no), que abre la clave de los datos; un código de recuperación
  abre otra copia. Los parámetros de scrypt son fijos y no los dice el servidor. Las cuentas, por invitación. **Solo https** (pedido del usuario), en los dos lados: el navegador rechaza `http://` y el servidor, lo que no llegue por TLS propio o por un proxy que diga `X-Forwarded-Proto: https`; se acepta `http` solo en la misma máquina (las pruebas). En Ajustes, «Cuenta y equipos»
  (server 0.3.0): ver y cerrar equipos y cambiar la contraseña con la actual (la clave de los datos no cambia); si el servidor cerró la sesión (`fuera`), «Volver a entrar» sin perder la base.
  Certificados: los del sistema además de los de Mozilla (`confiar()`), para una CA propia; Node solo no los usa.
- **argonauta-server, modo empresa** (plan del 21 de diciembre de 2026, pedido del usuario; **sin empezar**: el sync básico, puntos 1 a 3, está hecho; ver Decisiones):
  4. **Modo empresa**: login con Microsoft (Entra ID, OIDC) o equipo ya inscrito por TI; un solo perfil, el de trabajo, salvo permiso; configuración compartida de solo lectura.
  5. **Políticas** con panel web: sitios (lista de permitidos o de bloqueados) y funciones (DevTools, extensiones, descargas, IA, aislada, `--temp`,
     `--cdp`, otros perfiles). Filtro nuevo por sesión (`bloqueos.json` lo edita el usuario); sin conexión vale la última, firmada por el servidor.
  6. **Reporte de errores para tickets**: sobre el de `Ctrl+Alt+R` (`redact` quita los secretos), con un código para el ticket. Lo envía el usuario; sin historial de navegación.
  - **Cifrado**: una clave al azar por usuario, envuelta con la clave maestra del servidor (fuera de la base); la empresa sí puede leer y recuperar. El correo solo identifica: no sirve como secreto.
  - **Límites**: solo controla argonauta (otro navegador lo evita: hacen falta además DNS o firewall y equipos sin administrador). Electron no corre en Android.
    Antes de usarlo en una empresa: instalador de Windows firmado y actualizaciones de Electron al día.
