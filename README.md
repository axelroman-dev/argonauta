# argonauta

Navegador minimalista para Linux hecho con Electron. Como el argón: inerte, sin extras.
Una ventana sin marco con una barra de título mínima (título de la web, minimizar, maximizar, cerrar) y la página. Nada de pestañas (Ctrl+N abre otra ventana), menús (salvo uno contextual mínimo), extensiones ni telemetría.

## Uso

```sh
bun install
bun start example.com
bun link                     # instala los comandos `argonauta` y `argo` en ~/.bun/bin
argo                         # abre http://localhost:3000
argo localhost:5173          # -> http://localhost:5173
argo github.com              # -> https://github.com
```

`argo` se separa de la terminal: el prompt vuelve al instante y cerrar la terminal no cierra el navegador.
Con `argo --fg` se queda en primer plano y muestra los mensajes (útil para depurar).

Si una URL no carga (host inexistente, servidor caído), se muestra una página de error con el motivo;
`Ctrl+R` reintenta y `Ctrl+L` permite corregirla.

`argo --help` muestra el uso y los atajos. Si la URL lleva parámetros, ponla entre comillas:
`argo 'localhost:8080/app?id=5&debug=true'`.

Sin protocolo se agrega `http://` para localhost/127.0.0.1 y `https://` para lo demás.

## Atajos

| Tecla            | Acción                              |
| ---------------- | ----------------------------------- |
| `Ctrl+N`         | Ventana nueva en blanco, con la barra lista |
| `Ctrl+L`         | Barra de URL (Enter confirma; Esc o clic fuera cierra) |
| `Alt+←` / `Alt+→` | Atrás / adelante (también los botones laterales del ratón) |
| `Ctrl+W`         | Cerrar la ventana                   |
| `Ctrl+R`         | Recargar                            |
| `Ctrl+Shift+R`   | Recargar sin caché                  |
| `Ctrl+F`         | Buscar en la página (Enter siguiente, Shift+Enter anterior, Esc cierra) |
| `Ctrl+=` / `Ctrl+-` / `Ctrl+0` | Zoom (también `Ctrl`+rueda); fuera del 100 % se ve en la barra, clic lo restablece |
| `F11`            | Pantalla completa                   |
| `Ctrl+B`         | Alternar borde fino                 |
| `Ctrl+Shift+L`   | URL junto al título: siempre → al cambiar → nunca |
| `Ctrl+U`         | Usuarios de prueba del login        |
| `Ctrl+Shift+U`   | Credenciales de prueba (o la llave de la barra) |
| `F12` o `Ctrl+Shift+I` | DevTools (ventana aparte)      |
| `F1` o `Ctrl+/`  | Ver los atajos (Esc o clic cierra)  |

Para mover la ventana, arrastra la barra de título.

Dentro de un editor de la página (`contenteditable` o un iframe), `Ctrl+B` y `Ctrl+U` le llegan a la página
(negrita y subrayado) en lugar de ser atajos.

## Páginas y permisos

- **Clic derecho:** menú mínimo según dónde se hace: cortar, copiar, pegar y seleccionar todo en un campo; copiar
  el texto elegido, un enlace o una imagen; si no hay nada de eso, atrás, adelante y recargar. Siempre está «Inspeccionar».

- **Popups:** `window.open` con tamaño (los de OAuth, pagos…) abre un popup de verdad, con `window.opener`, que se
  cierra con su ventana. Los enlaces con `target=_blank` y `window.open` sin tamaño se abren en la misma ventana.
- **Permisos:** localhost recibe los que pida (cámara, micrófono, ubicación, notificaciones…). Los sitios externos
  solo los inofensivos (pantalla completa, escribir en el portapapeles, bloquear el puntero); el resto se rechaza.
- **HTTPS en localhost:** se aceptan certificados propios (mkcert, `vite --https`). En otros hosts, un certificado
  inválido muestra la página de error.
- **Autenticación HTTP** (usuario y clave del servidor, o de un proxy): se piden en un diálogo; Esc cancela.
- Si el proceso de la página se cae (por ejemplo, sin memoria), se muestra una página de error; `Ctrl+R` la recarga.

## URL en la barra de título

La barra de título muestra `Título de la página | URL`, con el host resaltado; clic en la URL para editarla.
`Ctrl+Shift+L` cambia el modo, que se guarda en `~/.config/argonauta/ajustes.json`; `argo --url=<modo>` lo fija solo esa vez:

- **siempre** (por defecto): título y URL.
- **cambio**: solo el título; cada vez que cambia la URL (también rutas de SPA y `#hash`) se ve `| URL` durante 3 s.
- **nunca**: solo el título.

## Usuarios de prueba

Para no escribir credenciales de prueba a cada rato, guárdalas por host. La llave de la barra de título
(o `Ctrl+Shift+U`) abre el manejador: elige el host (viene puesto el de la página), agrega, edita o borra usuarios;
se guarda solo, con permisos `600`, en `~/.config/argonauta/usuarios.json`. También puedes editar ese archivo a mano:

```json
{
  "localhost:3000": [
    { "nombre": "Admin",   "usuario": "admin@test.com",   "clave": "admin123" },
    { "nombre": "Cliente", "usuario": "cliente@test.com", "clave": "1234" }
  ]
}
```

Al enfocar el campo de usuario o de contraseña de un login de ese host, aparece un desplegable con los usuarios
(también en SPA, aunque el formulario aparezca sin recargar). Con las flechas y `Enter` se rellena; `Shift+Enter`
rellena y envía; `Esc` cierra. `Ctrl+U` lo abre a mano. La clave `"localhost:3000"` también puede ser solo
`"localhost"` para cualquier puerto. El archivo se relee en cada página, así que no hace falta reiniciar.

- Las claves quedan en texto plano: úsalo solo con usuarios de prueba y dale `chmod 600` (si no, el desplegable lo avisa).
  Para contraseñas reales, KeePassXC con Auto-Type.
- La página solo recibe nombre y usuario; la clave se escribe en el campo al elegir. El desplegable corre en un
  mundo aislado: el JavaScript de la página no ve su código.
- No funciona en logins dentro de un iframe de otro origen.

## Perfil

- **Sitios externos:** perfil temporal. El directorio de datos vive en `/tmp` y se borra al salir,
  y la sesión es en memoria. No queda historial, cookies ni caché entre ejecuciones.
- **localhost / 127.0.0.1:** perfil persistente en `~/.config/argonauta/localhost`, para no tener
  que loguearse en tu app cada vez. Se conservan cookies, localStorage e IndexedDB.
  Lo decide la URL con la que se abre la ventana. Si desde ahí navegas a un sitio externo, también queda guardado.
- `argo --temp localhost:3000` fuerza el modo temporal. Para olvidar todo: `rm -rf ~/.config/argonauta`.
- Solo un proceso a la vez usa el perfil de localhost (las ventanas de `Ctrl+N` comparten el del proceso).
  Si ya hay uno abierto, `argo localhost:…` le pide que abra una ventana nueva y termina; con `--temp`, o si una
  ventana en blanco de otro proceso navega a localhost, se usa un perfil temporal.
- Si un cierre brusco deja el perfil bloqueado, el lock huérfano se limpia al arrancar.

## Pruebas

```sh
bun run prueba               # abre una ventana unos segundos y prueba atajos, permisos, popups, etc.
SOLO=zoom bun run prueba     # solo las pruebas cuyo nombre coincide
```

No toca `~/.config`: usa un directorio temporal y un servidor local propio.

## Empaquetar

```sh
bun run dist   # genera dist/argonauta-<versión>.AppImage
chmod +x dist/argonauta-*.AppImage
./dist/argonauta-0.1.0.AppImage localhost:5173
```

El AppImage lleva el ícono (`build/icon.svg`, renderizado a `build/icon.png`) y un `argonauta.desktop`
(categorías `Network;WebBrowser;Development`). Para que aparezca en el menú de aplicaciones, intégralo con
Gear Lever o AppImageLauncher. A diferencia de `argo`, el AppImage no se separa de la terminal.

**Sandbox (Ubuntu 24.04 y otros):** dentro de un AppImage, `chrome-sandbox` no puede ser setuid, así que
Chromium usa *user namespaces*. Ubuntu 24.04 los restringe con AppArmor
(`kernel.apparmor_restrict_unprivileged_userns=1`) y Electron se cerraría al arrancar. No hay que hacer
nada: el `AppRun` del AppImage prueba `unshare -Ur true` y, si falla, arranca con `--no-sandbox`. Donde
los namespaces funcionan (Fedora, Arch, Debian…), el sandbox queda activo. Para tenerlo también en Ubuntu,
hay que permitirlos para todo el sistema (`sudo sysctl kernel.apparmor_restrict_unprivileged_userns=0`),
a sabiendas de que eso reduce el aislamiento de todos los programas.

## Licencia

MIT
