// Arranque del navegador (dentro de Electron).
const { app, Menu } = require('electron')
const { t } = require('./idioma')
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net')
const { TMP, rm, fix, persist, perfilDeArgs } = require('./comun'), { sockPath, vivo } = require('./rutas')

// La consola puede no existir (en Windows, al abrirlo desde el menú o cerrar la terminal): escribir en ella da EPIPE, y sin esto Electron
// lo muestra en un cuadro de error
for (const s of ['stdout', 'stderr']) try { process[s].on('error', () => {}) } catch {}
// Cada executeJavaScript espera con un listener a que la página termine de cargar: al recargar muchas veces seguidas pasan de 10 (el tope de Node
// para avisar de una fuga) y se van solos. Con 200, una fuga de verdad se sigue viendo
app.on('web-contents-created', (e, w) => w.setMaxListeners(200))

// Perfil temporal en /tmp/argonauta-<pid>: se borra al salir, y al arrancar se limpian los restos de cierres bruscos
for (const d of fs.readdirSync(os.tmpdir())) if (/^argonauta-\d+$/.test(d) && !vivo(+d.slice(10))) rm(path.join(os.tmpdir(), d))
fs.mkdirSync(TMP, { recursive: true }); app.setPath('userData', TMP)
require('./llavero').fijar(TMP, require('./comun').DIR) // Windows: la clave de safeStorage, la misma en cada arranque (llavero.js)
process.on('exit', () => rm(TMP))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.quit())
Menu.setApplicationMenu(null)

const cdp = /^--cdp(?:=(\d+))?$/.exec(process.argv.find(a => a.startsWith('--cdp')) || '') // para Playwright, Puppeteer o un agente
if (cdp) { app.commandLine.appendSwitch('remote-debugging-port', cdp[1] || '9222'); console.log(t('argonauta: CDP en {u}', { u: `http://127.0.0.1:${cdp[1] || 9222}` })) }

process.removeAllListeners('warning') // se calla solo "Failed to load URL" (ya se ve la página de error); el resto se muestra
process.on('warning', w => /Failed to load URL/.test(w.message) || w.name === 'ExtensionLoadWarning' || console.warn(`${w.name}: ${w.message}`))

const { LOCAL, PERFILES, holder, hayOtros } = require('./perfiles'), { open } = require('./ventana')
const arg = process.argv.slice(app.isPackaged ? 1 : 2).find(a => !a.startsWith('-'))

app.on('window-all-closed', () => app.quit())

require('./sincronizar').iniciar() // sync con git (argo --sync <remoto>): al arrancar y al salir
app.whenReady().then(async () => { // sin URL: ventana en blanco con la barra lista (y el historial de localhost)
  require('./anuncios').empezar() // las listas del bloqueador, si tienen más de un día
  require('./ajustes').vigilar() // lo que cambia otro argonauta
  require('./version').vigilar() // ¿hay una versión nueva? (cada 6 horas, solo la instalada)
  let { perfil, error, archivo } = perfilDeArgs(process.argv) // --perfil=, o el .argonauta-perfil del proyecto
  if (error) { console.error(`argonauta: ${error}`); return app.exit(2) }
  // Sin nada de eso ni URL: elegir el perfil en una ventana (si hay perfiles con nombre) o el último usado (Ajustes › General), si todavía existe
  const aj = require('./ajustes').prefs, ult = aj.ultimoPerfil, sinNada = !perfil && !archivo && !arg && !process.argv.some(a => a.startsWith('--perfil=') || a === '--temp')
  const ultOk = typeof ult === 'string' && /^[\w-][\w.-]*$/.test(ult) && fs.existsSync(path.join(PERFILES, ult))
  const elegir = require('./elegir-perfil'); let elegido = null
  if (sinNada && elegir.pedir() && hayOtros()) {
    elegido = await elegir.elegir(ultOk ? ult : '')
    if (!elegido) return app.quit() // se cerró sin elegir
    perfil = elegido.n || undefined
  } else if (sinNada && aj.perfilUltimo !== false && ultOk) perfil = ult
  const u = arg ? fix(arg, true) : 'about:blank', d = perfil ? path.join(PERFILES, perfil) : LOCAL
  const mine = () => { open(u, !arg, perfil ? { perfil } : {}); elegido?.cerrar() }
  // Al dueño del perfil: las del perfil con nombre, y las URLs de localhost y las ventanas en blanco (para que, al navegar, usen ese perfil)
  if (!(perfil || (arg ? persist(u) : !process.argv.includes('--temp'))) || !holder(d)) return mine()
  const c = net.connect(sockPath(d), () => c.write(u + '\n')) // si el dueño no responde, se abre aquí
  c.on('error', () => {}).on('close', err => err ? mine() : app.quit())
})
