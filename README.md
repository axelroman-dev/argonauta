# argonauta

Navegador minimalista para Linux hecho con Electron. Como el argón: inerte, sin extras.
Una ventana sin marco, una franja fina arriba para moverla y la página. Nada de pestañas, menús, extensiones ni telemetría.

## Uso

```sh
bun install
bun start example.com
bun link                     # instala los comandos `argonauta` y `ar` en ~/.bun/bin
ar                           # abre http://localhost:3000
ar localhost:5173            # -> http://localhost:5173
ar github.com                # -> https://github.com
```

Sin protocolo se agrega `http://` para localhost/127.0.0.1 y `https://` para lo demás.

## Atajos

| Tecla            | Acción                              |
| ---------------- | ----------------------------------- |
| `Ctrl+L`         | Barra de URL (Enter confirma, Esc cierra) |
| `Ctrl+R`         | Recargar                            |
| `Ctrl+Shift+R`   | Recargar sin caché                  |
| `Ctrl+B`         | Alternar borde fino                 |
| `F12`            | DevTools                            |

Para mover la ventana, arrastra la franja oscura superior.

## Perfil

Temporal: el directorio de datos vive en `/tmp` y se borra al salir, y la sesión es en memoria.
No queda historial, cookies ni caché entre ejecuciones.

## Empaquetar

```sh
bun run dist   # genera dist/argonauta-<versión>.AppImage
```

## Licencia

MIT
