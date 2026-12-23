#!/usr/bin/env bun
// argonauta: navegador inerte. Sin pestañas, sin menú, sin memoria. MIT.
// Entrada: la ayuda y los comandos de terminal; el navegador (Electron) está en src/navegador.js.
const argv = process.argv, has = f => argv.includes(f)

if (has('--help') || has('-h')) {
  console.log(require('./src/atajos').en(require('./src/teclas').USO))
  process.exit(0)
}

const packaged = process.versions.electron && !process.defaultApp && !process.env.ELECTRON_RUN_AS_NODE
const cli = argv.slice(packaged ? 1 : 2).filter(a => !a.startsWith('-')) // argumentos que no son opciones
const cmd = require('./src/comandos')

if (has('--instalar') || has('--quitar')) cmd.extensiones(has('--instalar') ? 'instalar' : 'quitar', cli)
else if (has('--escritorio')) cmd.escritorio(cli[0] === 'quitar', packaged)
else if (has('--reload')) cmd.recargar(cli[0])
else if (argv.some(a => /^--sync(-estado|-desconectar)?$/.test(a))) {
  // El llavero del sistema (las claves del sync, llavero.js) solo se abre en Electron ya listo: sin ventanas, y sin escritorio (SSH), sin él
  if (process.versions.electron && !process.env.ELECTRON_RUN_AS_NODE && cmd.escritorioHay()) {
    const { app } = require('electron'); app.disableHardwareAcceleration(); app.dock?.hide(); app.on('window-all-closed', () => {})
    app.whenReady().then(() => { cmd.listo(); cmd.sync(cli, has) })
  } else if (!process.versions.electron && cmd.escritorioHay() && !process.env.ARGONAUTA_SYNC_SIN_LLAVERO) cmd.enElectron() // argo de bun link: en Electron
  else cmd.sync(cli, has)
}
else if (!process.versions.electron) cmd.lanzar()
else require('./src/navegador')
