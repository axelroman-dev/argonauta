// Perfiles y sesiones.
// - Persistentes: el de localhost (~/.config/argonauta/localhost; no hay que loguearse cada vez; --temp lo desactiva) y los
//   que tienen nombre (--perfil=staging, en ~/.config/argonauta/perfiles/staging). Cada uno lo usa un solo proceso, su
//   dueño (pid en argonauta.pid), que escucha en argonauta.sock: otra instancia le pasa la URL y sale, y el dueño abre la ventana.
//   Si una ventana en blanco navega a localhost con otro dueño, va en temporal.
// - Temporales (sitios externos, ventanas aisladas): en disco dentro de /tmp/argonauta-<pid>, que se borra al salir; en disco
//   y no en memoria porque Electron no carga extensiones en sesiones en memoria.
const { app, session } = require('electron')
const fs = require('fs'), path = require('path'), net = require('net')
const { DIR, TMP, rm, fix, local, persist, wins, abrir } = require('./comun'), { WIN, sockPath } = require('./rutas'), { loadExts } = require('./extensiones')

const LOCAL = path.join(DIR, 'localhost'), PERFILES = path.join(DIR, 'perfiles')

const ours = pid => { // ¿ese pid es un argonauta? (un pid reutilizado por otro programa no cuenta)
  try {
    if (!WIN) return /electron|argonauta/i.test(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8'))
    const out = require('child_process').execFileSync('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8', windowsHide: true })
    return /^"(electron|argonauta)[^"]*\.exe","\d+"/im.test(out) // sin /proc: el nombre del ejecutable
  } catch { return false }
}
const holder = (d = LOCAL) => { // pid del dueño del perfil, si es otro proceso y sigue vivo (un pid reutilizado no cuenta)
  let p = 0
  try { p = +fs.readFileSync(path.join(d, 'argonauta.pid'), 'utf8') } catch {}
  return p && p !== process.pid && ours(p) ? p : 0
}

const reloadAll = f => { // argo --reload [url]: todas las ventanas, o solo las de ese origen; devuelve cuántas
  let o = ''
  if (f) try { o = new URL(fix(f)).origin } catch { return 0 }
  let n = 0
  for (const w of wins) if (w.reload(o)) n++
  return n
}

const owned = new Map() // directorio de perfil -> si este proceso es su dueño
const claim = (d, onUrl) => { // se adueña del perfil si nadie lo tiene (un lock huérfano no cuenta)
  if (owned.has(d)) return owned.get(d)
  fs.mkdirSync(d, { recursive: true })
  const mine = !holder(d); owned.set(d, mine)
  if (!mine) return false
  const lock = path.join(d, 'argonauta.pid'), sock = sockPath(d)
  fs.writeFileSync(lock, String(process.pid)); if (!WIN) rm(sock) // un named pipe desaparece solo con el proceso
  process.on('exit', () => { rm(lock); if (!WIN) rm(sock) })
  // Una línea: una URL, arg:reload [url] (responde cuántas ventanas recargó) o arg:quit. Se responde al llegar el salto
  // de línea, sin esperar a que el otro cierre su lado: los named pipes de Windows no admiten cerrar solo uno
  net.createServer(c => {
    let m = '', done = false
    c.on('error', () => {}).on('data', b => {
      if (done) return
      m += b; const i = m.indexOf('\n'); if (i < 0) return
      done = true; const line = m.slice(0, i).trim(), r = /^arg:reload ?(.*)$/.exec(line)
      if (r) return c.end(String(reloadAll(r[1].trim())))
      c.end()
      if (line === 'arg:quit') app.quit() // cerrar ordenado (las pruebas en Windows, donde kill no deja guardar nada)
      else if (line) onUrl(fix(line))
    })
  }).on('error', e => console.error(`argonauta: ${e.message}`)).listen(sock)
  return true
}

// Permisos: Electron aprueba todo por defecto. Localhost recibe todos (cámara, micrófono, ubicación, notificaciones…);
// los sitios externos, solo los inofensivos. Certificados: en localhost se aceptan los propios (mkcert, vite --https).
const SAFE = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock'])
const guarded = new WeakSet()
const guard = s => { // permisos y extensiones, una vez por sesión
  if (guarded.has(s)) return s
  guarded.add(s)
  s.setPermissionCheckHandler((w, p, origin) => SAFE.has(p) || local(origin + '/'))
  s.setPermissionRequestHandler((w, p, cb, d) => cb(SAFE.has(p) || local(d.requestingUrl || '')))
  loadExts(s)
  return s
}
app.on('certificate-error', (e, w, u, err, cert, cb) => { if (local(u)) e.preventDefault(), cb(true); else cb(false) })

const temp = (name = 'sesion') => session.fromPath(path.join(TMP, name))
let localSes = null // la sesión persistente de localhost, si este proceso es el dueño
const profile = u => {
  if (!persist(u)) return temp()
  const first = !owned.has(LOCAL), mine = claim(LOCAL, u => abrir.open(u, u === 'about:blank')) // en blanco: con la barra lista
  if (first && !mine) console.error('argonauta: el perfil de localhost está en uso por otro proceso; esta sesión es temporal')
  return mine ? (localSes = session.fromPath(LOCAL)) : temp()
}
const sessionFor = u => guard(profile(u))

// Cookies de sesión (sin Expires ni Max-Age) de localhost: Chromium las borra al cerrar, y con ellas el login de muchos
// backends (express-session, PHPSESSID). Al salir se vuelven a guardar con 30 días de caducidad, para que queden en disco.
// Solo localhost: los perfiles con nombre siguen como Chrome (y --temp o la ventana aislada empiezan sin nada).
const keepSessionCookies = async s => {
  const until = Date.now() / 1000 + 30 * 86400
  for (const c of await s.cookies.get({ session: true })) await s.cookies.set({
    url: `http${c.secure ? 's' : ''}://${c.domain.replace(/^\./, '')}${c.path || '/'}`, name: c.name, value: c.value,
    ...(c.hostOnly ? {} : { domain: c.domain }), path: c.path, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite,
    expirationDate: until,
  }).catch(() => {})
  await s.cookies.flushStore()
}
let kept = false
app.on('before-quit', e => { // se retiene la salida hasta guardarlas (como mucho 2 s)
  if (kept || !localSes) return
  e.preventDefault(); kept = true
  Promise.race([keepSessionCookies(localSes), new Promise(r => setTimeout(r, 2000))]).catch(() => {}).finally(() => app.quit())
})
const isLocalSes = s => !!s && s === localSes
const ownsLocal = () => owned.get(LOCAL) === true // este proceso es el dueño del perfil de localhost
const profileSes = name => { // --perfil=nombre: null si otro proceso es el dueño
  const d = path.join(PERFILES, name)
  return claim(d, u => abrir.open(u, u === 'about:blank', { perfil: name })) ? guard(session.fromPath(d)) : null
}

module.exports = { LOCAL, PERFILES, holder, guard, temp, sessionFor, isLocalSes, ownsLocal, profileSes, keepSessionCookies }
