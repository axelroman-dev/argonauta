// Arranque del navegador (dentro de Electron).
const { app, Menu } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net')
const { TMP, rm, fix, persist } = require('./comun'), { sockPath } = require('./rutas')

// Perfil temporal en /tmp/argonauta-<pid>: se borra al salir, y al arrancar se limpian los restos de cierres bruscos
const alive = pid => { try { return process.kill(pid, 0) } catch (e) { return e.code === 'EPERM' } }
for (const d of fs.readdirSync(os.tmpdir())) if (/^argonauta-\d+$/.test(d) && !alive(+d.slice(10))) rm(path.join(os.tmpdir(), d))
fs.mkdirSync(TMP, { recursive: true }); app.setPath('userData', TMP)
process.on('exit', () => rm(TMP))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.quit())
Menu.setApplicationMenu(null)

const cdp = /^--cdp(?:=(\d+))?$/.exec(process.argv.find(a => a.startsWith('--cdp')) || '') // para Playwright, Puppeteer o un agente
if (cdp) { app.commandLine.appendSwitch('remote-debugging-port', cdp[1] || '9222'); console.log(`argonauta: CDP en http://127.0.0.1:${cdp[1] || 9222}`) }

process.removeAllListeners('warning') // se calla solo "Failed to load URL" (ya se ve la página de error); el resto se muestra
process.on('warning', w => /Failed to load URL/.test(w.message) || w.name === 'ExtensionLoadWarning' || console.warn(`${w.name}: ${w.message}`))

const { LOCAL, PERFILES, holder } = require('./perfiles'), { open } = require('./ventana')
const arg = process.argv.slice(app.isPackaged ? 1 : 2).find(a => !a.startsWith('-'))

app.on('window-all-closed', () => app.quit())

require('./sincronizar').iniciar() // sync con git (argo --sync <remoto>): al arrancar y al salir
app.whenReady().then(() => { // sin URL: ventana en blanco con la barra lista (y el historial de localhost)
  setTimeout(() => require('./version').check(), 5000) // ¿hay una versión nueva? (una vez al día, solo la instalada)
  const perfil = /^--perfil=(.*)$/.exec(process.argv.find(a => a.startsWith('--perfil=')) || '')?.[1]
  if (perfil !== undefined && (!/^[\w.-]+$/.test(perfil) || perfil === 'principal')) { console.error('argonauta: el nombre del perfil solo puede tener letras, números, ., _ y - (y no puede ser «principal»)'); return app.exit(2) }
  const u = arg ? fix(arg, true) : 'about:blank', mine = () => open(u, !arg, perfil ? { perfil } : {}), d = perfil ? path.join(PERFILES, perfil) : LOCAL
  // Al dueño del perfil: las del perfil con nombre, y las URLs de localhost y las ventanas en blanco (para que, al navegar, usen ese perfil)
  if (!(perfil || (arg ? persist(u) : !process.argv.includes('--temp'))) || !holder(d)) return mine()
  const c = net.connect(sockPath(d), () => c.write(u + '\n')) // si el dueño no responde, se abre aquí
  c.on('error', () => {}).on('close', err => err ? mine() : app.quit())
})
