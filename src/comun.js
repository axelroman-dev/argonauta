// Rutas y utilidades compartidas por la parte de Electron.
const { app } = require('electron')
const { t } = require('./idioma')
const fs = require('fs'), os = require('os'), path = require('path'), url = require('url')

// ARGONAUTA_APPDATA: otra carpeta de configuración (para las pruebas; en Windows Electron no mira XDG_CONFIG_HOME ni APPDATA)
if (process.env.ARGONAUTA_APPDATA) app.setPath('appData', process.env.ARGONAUTA_APPDATA)
const DIR = path.join(app.getPath('appData'), 'argonauta') // ~/.config/argonauta
require('./idioma').dir = DIR // de ahí lee el idioma elegido (antes de que vistas.js arme las vistas)
// Perfil temporal (todo menos localhost): userData y las sesiones de las páginas, en /tmp/argonauta-<pid> (se borra al salir)
const TMP = path.join(os.tmpdir(), `argonauta-${process.pid}`)

const rm = d => { try { fs.rmSync(d, { recursive: true, force: true }) } catch {} }
const wait = ms => new Promise(r => setTimeout(r, ms))
const home = p => p.replace(os.homedir(), '~')
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
// ¿Corre en Wayland? Electron 45 lo usa solo en un escritorio Wayland (sin --ozone-platform): no alcanza con mirar el switch
const wayland = () => {
  if (process.platform !== 'linux') return false
  const sw = app.commandLine.getSwitchValue('ozone-platform') || app.commandLine.getSwitchValue('ozone-platform-hint')
  return sw === 'wayland' || (sw !== 'x11' && !!process.env.WAYLAND_DISPLAY)
}

// Una ruta a un archivo o carpeta que existe -> file://. Absoluta o con ~; relativa solo si rel (la de la línea de
// comandos, contra la carpeta desde donde se corrió argo: OWD en el AppImage, cuyo AppRun cambia de carpeta)
const archivo = (u, rel) => {
  const p = /^~([/\\]|$)/.test(u) ? path.join(os.homedir(), u.slice(1)) : path.isAbsolute(u) ? u
    : rel ? path.resolve(process.env.OWD || process.cwd(), u) : null
  try { return p && fs.existsSync(p) ? url.pathToFileURL(p).href : null } catch { return null }
}
// "localhost:5173" -> "http://localhost:5173"; "github.com" -> "https://github.com"; con esquema, tal cual
const fix = (u, rel) => archivo(u, rel) || (/^[a-z][\w+.-]*:(\/\/|\D)/i.test(u) ? u
  : (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u) ? 'http://' : 'https://') + u)
const local = u => /^https?:\/\/(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])(:\d+)?([/?#]|$)/i.test(u)
// ¿Va al perfil persistente del principal? Localhost, y los demás sitios salvo que se apague en Ajustes › General (externos)
const persist = u => !process.argv.includes('--temp') && (local(u) || (/^https?:/i.test(u) && require('./ajustes').prefs.externos !== false))

const lanIp = () => { // IPv4 de la red local (se prefieren las privadas; sin Docker, VPN ni puentes)
  const all = Object.entries(os.networkInterfaces()).filter(([n]) => !/^(lo|docker|br-|veth|virbr|tun|tap|wg)/.test(n))
    .flatMap(([, l]) => l).filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address)
  return all.find(a => /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a)) || all[0]
}

// Archivos JSON de configuración (mocks.json, bloqueos.json): { all } o { all: {}, err } si no es un objeto JSON válido
// (entonces no se sobrescribe); la escritura es atómica.
const readJson = f => {
  try { const all = JSON.parse(fs.readFileSync(f, 'utf8')); return all && typeof all === 'object' && !Array.isArray(all) ? { all } : { all: {}, err: t('{f}: no es un objeto', { f }) } }
  catch (e) { return e.code === 'ENOENT' ? { all: {} } : { all: {}, err: `${f}: ${e.message}` } }
}
const writeJson = (f, data, mode = 0o644) => {
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f + '.tmp', JSON.stringify(data, null, 2) + '\n', { mode }); fs.chmodSync(f + '.tmp', mode); fs.renameSync(f + '.tmp', f)
  cambio(f)
}
// Avisa que cambió un archivo de datos (el sync lo sube al rato: sincronizar.js)
const alCambiar = new Set(), cambio = f => { for (const g of alCambiar) try { g(f) } catch {} }

// Los datos de un perfil (marcadores, mocks, bloqueos, credenciales, encabezados, sesiones, nombres de puertos): los del
// principal (sin nombre, o «principal») en DIR, como siempre; los de un perfil con nombre, en perfiles/<nombre>/config
// (junto a sus datos de Chromium). Cada módulo de datos es una fábrica: porPerfil(make) exporta el principal y de(perfil).
const PRINCIPAL = 'principal'
const datos = p => !p || p === PRINCIPAL ? DIR : path.join(DIR, 'perfiles', p, 'config')
const porPerfil = make => {
  const cache = new Map(), de = p => { const k = !p || p === PRINCIPAL ? '' : p; if (!cache.has(k)) cache.set(k, make(datos(k), k)); return cache.get(k) }
  return { ...de(''), de }
}

// Las ventanas abiertas (una entrada por ventana: { paint(force), reload(origen) }) y open(), que define ventana.js:
// los perfiles la necesitan para abrir las URLs que llegan por el socket, sin depender de ventana.js.
const wins = new Set()
const real = w => w?.real || w // la ventana del sistema: la de una pestaña es la que la contiene (pestanas.js); para los diálogos y los menús
const abrir = { open: null }

// El perfil de la línea de comandos: --perfil=nombre, o el de un .argonauta-perfil en la carpeta desde donde se corrió argo
// (o en una de arriba, la más cercana): así cada proyecto abre el suyo. --perfil=principal y --temp no lo miran.
// Devuelve { perfil, archivo } (perfil undefined: el principal) o { error }.
const ARCHIVO_PERFIL = '.argonauta-perfil'
const perfilDeArgs = (argv, dir = process.env.OWD || process.cwd()) => {
  const ok = n => /^[\w-][\w.-]*$/.test(n) && n !== PRINCIPAL // sin punto al principio: «..» sería la carpeta de arriba
  const a = argv.find(x => x.startsWith('--perfil='))
  if (a !== undefined) {
    const n = a.slice(9); if (n === PRINCIPAL) return {}
    return ok(n) ? { perfil: n } : { error: t('el nombre del perfil solo puede tener letras, números, ., _ y - (y no puede ser «principal»)') }
  }
  if (argv.includes('--temp')) return {}
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    const f = path.join(d, ARCHIVO_PERFIL)
    let s; try { s = fs.readFileSync(f, 'utf8') } catch { s = null }
    if (s !== null) {
      const n = s.split('\n').map(l => l.replace(/#.*/, '').trim()).find(Boolean) || '' // la primera línea con algo (# comenta)
      if (n === PRINCIPAL) return { archivo: f }
      return ok(n) ? { perfil: n, archivo: f } : { error: t('{f}: «{n}» no es un nombre de perfil (letras, números, ., _ y -)', { f, n }) }
    }
    if (path.dirname(d) === d) return {}
  }
}

// Reiniciar argonauta (el idioma se aplica así). Las ventanas se guardan al salir (ventanas.js) y la nueva las ofrece en la
// ventana en blanco. En el AppImage, el ejecutable es el .AppImage, no el binario de adentro. Las pruebas lo reemplazan
const reiniciar = () => { require('./ventanas').reinicio(); app.relaunch(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE, args: process.argv.slice(1) } : undefined); app.quit() }

// La documentación en la web, en el idioma de la interfaz (docs/docs/ y docs/es/docs/ del repo); ARGONAUTA_DOCS, en las pruebas
const urlDocs = () => process.env.ARGONAUTA_DOCS || 'https://argonauta.axelroman.dev/' + (require('./idioma').actual === 'es' ? 'es/' : '') + 'docs/'

module.exports = { wayland, real, urlDocs, reiniciar, DIR, TMP, PRINCIPAL, datos, porPerfil, perfilDeArgs, alCambiar, cambio, rm, wait, home, esc, fix, local, persist, lanIp, readJson, writeJson, wins, abrir }
