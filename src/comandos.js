// Comandos que no abren ventanas: corren igual con bun/node o dentro de Electron (p. ej. en el AppImage).
const fs = require('fs'), path = require('path'), os = require('os')
const { CFG, STORE, storeId, crx } = require('./crx')
const { WIN, sockPath } = require('./rutas')

const RAIZ = path.join(__dirname, '..')

// argo --instalar react vue | argo --quitar react | argo --instalar (lista)
async function extensiones(op, names) {
  const dir = path.join(CFG(), 'extensiones')
  let bad = 0
  if (!names.length) {
    const l = (() => { try { return fs.readdirSync(dir) } catch { return [] } })().map(d => {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(dir, d, 'manifest.json'), 'utf8'))
        return `  ${d.padEnd(12)}${m.name} ${m.version}`
      } catch { return '' }
    }).filter(Boolean)
    console.log((l.length ? `instaladas (${dir}):\n${l.join('\n')}` : 'no hay extensiones instaladas') +
      `\n\nconocidas: ${Object.keys(STORE).join(', ')}; o el id de la Chrome Web Store (32 letras)`)
  }
  for (const n of names) {
    const id = storeId(n), dest = path.join(dir, n)
    try {
      if (op === 'quitar') {
        if (!fs.existsSync(dest)) throw new Error('no está instalada')
        fs.rmSync(dest, { recursive: true, force: true })
        console.log(`${n}: quitada`)
        continue
      }
      if (!id) throw new Error(`no la conozco: usa ${Object.keys(STORE).join(', ')} o el id de la Chrome Web Store`)
      fs.mkdirSync(dir, { recursive: true })
      const m = await crx(id, dest)
      console.log(`${n}: ${m.name} ${m.version}`)
    } catch (e) { bad++; console.error(`${n}: ${e.message}`) }
  }
  if (names.length && bad < names.length) console.log('Reinicia argonauta para que se apliquen los cambios.')
  process.exit(bad ? 1 : 0)
}

// .desktop e ícono en ~/.local/share, para el menú y la barra de tareas: argo --escritorio [quitar], y Ajustes › General
const desktop = () => {
  const data = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')
  const desk = path.join(data, 'applications', 'argonauta.desktop'), icons = path.join(data, 'icons', 'hicolor')
  return { desk, icons, png: path.join(icons, '512x512', 'apps', 'argonauta.png'), svg: path.join(icons, 'scalable', 'apps', 'argonauta.svg') }
}
const desktopInstalled = () => WIN ? null : fs.existsSync(desktop().desk) // null: no aplica (Windows)
const installDesktop = packaged => { // packaged: dentro del AppImage o de Electron empaquetado; devuelve el mensaje
  if (WIN) return 'en Windows el acceso directo lo crea el instalador'
  const { desk, icons, png, svg } = desktop(), q = s => `"${s}"`
  const exec = process.env.APPIMAGE ? q(process.env.APPIMAGE) : packaged ? q(process.execPath) : `${q(process.execPath)} ${q(path.join(RAIZ, 'main.js'))}`
  for (const f of [desk, png, svg]) fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.copyFileSync(path.join(RAIZ, 'build', 'icon.png'), png)
  fs.copyFileSync(path.join(RAIZ, 'build', 'icon.svg'), svg)
  fs.writeFileSync(desk, '[Desktop Entry]\nType=Application\nName=argonauta\nGenericName=Navegador web\nComment=Navegador minimalista para desarrollo\n' +
    `Exec=${exec} %u\nIcon=argonauta\nTerminal=false\nCategories=Development;\nKeywords=browser;web;localhost;navegador;\nStartupWMClass=argonauta\n`)
  for (const [c, ...a] of [['update-desktop-database', path.dirname(desk)], ['gtk-update-icon-cache', '-q', '-t', icons]])
    try { require('child_process').execFileSync(c, a, { stdio: 'ignore' }) } catch {} // si no están, no pasa nada
  return `instalados ${desk.replace(os.homedir(), '~')} y el ícono: argonauta aparece en el menú de aplicaciones`
}
const removeDesktop = () => {
  const { desk, png, svg } = desktop()
  for (const f of [desk, png, svg]) fs.rmSync(f, { force: true })
  return 'quitados el .desktop y el ícono'
}
function escritorio(quitar, packaged) {
  if (WIN) { console.log('argo: en Windows el acceso directo lo crea el instalador'); process.exit(0) }
  console.log('argo: ' + (quitar ? removeDesktop() : installDesktop(packaged)))
  process.exit(0)
}

// argo --reload [url]: se lo pide al argonauta dueño del perfil de localhost, por su socket
function recargar(u = '') {
  const r = [], c = require('net').connect(sockPath(path.join(CFG(), 'localhost')), () => c.write(`arg:reload ${u}\n`))
  c.on('data', b => r.push(b))
    .on('error', () => { console.error('argo: no hay un argonauta abierto con el perfil de localhost'); process.exit(1) })
    .on('close', err => {
      if (err) return
      const n = parseInt(Buffer.concat(r)) || 0
      console.log(`argo: ${n || 'ninguna'} ventana${n === 1 ? '' : 's'} recargada${n === 1 ? '' : 's'}`)
      process.exit(n ? 0 : 1)
    })
}

// Lanzado como `argonauta`/`argo` desde bun/node: delega en electron
function lanzar() {
  const fg = process.argv.includes('--fg'), args = [RAIZ, ...process.argv.slice(2)]
  const p = require('child_process').spawn(require('electron'), args, fg ? { stdio: 'inherit' } : { stdio: 'ignore', detached: true, windowsHide: true })
  if (fg) {
    for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
    p.on('exit', c => process.exit(c ?? 0))
  } else p.unref() // separado de la terminal: el prompt vuelve al instante y cerrarla no cierra el navegador
}

module.exports = { extensiones, escritorio, recargar, lanzar, desktopInstalled, installDesktop, removeDesktop }
