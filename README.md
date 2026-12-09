# argonauta

Navegador minimalista para Linux hecho con Electron. Como el argón: inerte, sin extras.
Una ventana sin marco con una barra de título mínima (título de la web, minimizar, maximizar, cerrar) y la página. Nada de pestañas, menús, extensiones ni telemetría.

## Uso

```sh
bun install
bun start example.com
bun link                     # instala los comandos `argonauta` y `argo` en ~/.bun/bin
argo                         # abre http://localhost:3000
argo localhost:5173          # -> http://localhost:5173
argo github.com              # -> https://github.com
```

Sin protocolo se agrega `http://` para localhost/127.0.0.1 y `https://` para lo demás.

## Atajos

| Tecla            | Acción                              |
| ---------------- | ----------------------------------- |
| `Ctrl+L`         | Barra de URL (Enter confirma, Esc cierra) |
| `Ctrl+R`         | Recargar                            |
| `Ctrl+Shift+R`   | Recargar sin caché                  |
| `Ctrl+B`         | Alternar borde fino                 |
| `F12` o `Ctrl+Shift+I` | DevTools (ventana aparte)      |

Para mover la ventana, arrastra la barra de título.

## Perfil

Temporal: el directorio de datos vive en `/tmp` y se borra al salir, y la sesión es en memoria.
No queda historial, cookies ni caché entre ejecuciones.

## Empaquetar

```sh
bun run dist   # genera dist/argonauta-<versión>.AppImage
```

## Licencia

MIT
