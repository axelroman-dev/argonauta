// Perfiles y sesiones.
// - Persistentes: el principal (~/.config/argonauta/localhost, por historia: empezó solo con localhost; también los demás
//   sitios, salvo que se apague en Ajustes › General; --temp lo desactiva) y los
//   que tienen nombre (--perfil=staging, en ~/.config/argonauta/perfiles/staging). Cada uno lo usa un solo proceso, su
//   dueño (pid en argonauta.pid), que escucha en argonauta.sock: otra instancia le pasa la URL y sale, y el dueño abre la ventana.
//   Si una ventana en blanco navega a localhost con otro dueño, va en temporal.
// - Temporales (ventanas aisladas, --temp, archivos y, si se apagó recordarlos, los sitios externos): en disco dentro de /tmp/argonauta-<pid>, que se borra al salir; en disco
//   y no en memoria porque Electron no carga extensiones en sesiones en memoria.
const { app, session } = require('electron')
const { t } = require('./idioma')
const fs = require('fs'), path = require('path'), net = require('net')
const { DIR, TMP, PRINCIPAL, rm, fix, local, persist, wins, abrir, datos, readJson, writeJson } = require('./comun'), { WIN, sockPath } = require('./rutas'), { loadExts } = require('./extensiones')

const LOCAL = path.join(DIR, 'localhost'), CHAT = path.join(DIR, 'ia'), PERFILES = path.join(DIR, 'perfiles')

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
// los sitios externos, los inofensivos; la cámara, el micrófono y otros se preguntan (permisos.js). Certificados: en localhost se aceptan los propios (mkcert, vite --https).
const SAFE = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock']) // los del chat con IA
const guarded = new WeakSet()
// El certificado con el que respondió cada host, por sesión (para el candado y el panel ⓘ): solo se anota, decide Chromium
const certs = new WeakMap()
// aceptado: no pasa, pero el usuario confió en él a mano (el candado, en naranja)
const certDe = (s, u) => {
  if (!/^https:/i.test(u)) return null
  let c; try { c = certs.get(s)?.get(new URL(u).hostname.replace(/^\[|\]$/g, '')) } catch {}
  return c ? { ...c, aceptado: !!c.error && confia(s, u, c.huella) } : null
}
const guard = (s, pf) => { // permisos y extensiones, una vez por sesión; pf: su perfil con nombre
  if (guarded.has(s)) return s
  guarded.add(s)
  s.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'dialogo-pagina.js') }) // prompt()
  s.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'passkeys-pagina.js') }) // las passkeys de Bitwarden (passkeys.js)
  require('./permisos').conectar(s, pf)
  s.setDisplayMediaRequestHandler((q, cb) => require('./compartir').pedir(q, cb))
  const m = new Map(); certs.set(s, m)
  confiados.set(s, { pf, l: null })
  s.setCertificateVerifyProc((r, cb) => {
    const c = r.certificate, cadena = []; for (let k = c; k && cadena.length < 8 && !cadena.includes(k.subjectName); k = k.issuerCert) cadena.push(k.subjectName)
    m.delete(r.hostname); m.set(r.hostname, { para: c.subjectName, de: c.issuer?.organizations?.[0] || c.issuerName, vence: c.validExpiry * 1000, pem: c.data, huella: c.fingerprint, cadena, error: r.errorCode ? r.verificationResult : '' })
    if (m.size > 200) m.delete(m.keys().next().value)
    cb(-3) // lo que diga Chromium
  })
  loadExts(s)
  return s
}
// Certificados que no pasan (autofirmados: un Proxmox, un router, un NAS por IP): localhost se acepta; los demás, solo si el
// usuario los aceptó a mano desde la página de error (ventana.js, con la tarjeta de argonauta), fijados a su huella: si el
// servidor cambia de certificado, vuelve a fallar. Se recuerdan en certificados.json del perfil ({ 'host:puerto': [huella] }),
// que no viaja con el sync; en las sesiones temporales, hasta cerrar.
const CERTS = 'certificados.json', confiados = new WeakMap() // sesión -> { donde, l: { 'host:puerto': [huella] } }
const rechazados = new WeakMap() // sesión -> Map('host:puerto' -> { huella, error, para, de }): el último que no pasó
const hostPuerto = u => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'wss:' ? `${x.hostname}:${x.port || 443}` : '' } catch { return '' } }
const donde = (s, c) => c.pf ? path.join(datos(c.pf), CERTS) : s === localSes ? path.join(datos(''), CERTS) : null // las temporales y aisladas, solo en memoria
const deConfianza = s => { const c = confiados.get(s); if (!c) return {}; if (!c.l) { const f = donde(s, c); c.l = f ? readJson(f).all : {} } return c.l }
const confia = (s, u, huella) => { const hp = hostPuerto(u); return !!hp && !!huella && Array.isArray(deConfianza(s)[hp]) && deConfianza(s)[hp].includes(huella) }
const certRechazado = (s, u) => rechazados.get(s)?.get(hostPuerto(u)) || null
// El usuario lo aceptó: el certificado que falló en ese host:puerto (no otro que llegue después)
const confiarCert = (s, u, huella) => {
  const hp = hostPuerto(u), c = confiados.get(s), r = certRechazado(s, u); if (!hp || !c || !r || r.huella !== huella) return false
  const l = deConfianza(s); l[hp] = [...new Set([...(Array.isArray(l[hp]) ? l[hp] : []), huella])].slice(-4)
  const f = donde(s, c); if (f) try { writeJson(f, l) } catch {}
  return true
}
app.on('certificate-error', (e, w, u, err, cert, cb) => {
  if (local(u) || confia(w.session, u, cert?.fingerprint)) { e.preventDefault(); return cb(true) }
  const hp = hostPuerto(u)
  if (hp && cert?.fingerprint) {
    const m = rechazados.get(w.session) || new Map(); rechazados.set(w.session, m); m.delete(hp)
    m.set(hp, { huella: cert.fingerprint, error: String(err), para: cert.subjectName || '', de: cert.issuerName || '' }); if (m.size > 50) m.delete(m.keys().next().value)
  }
  cb(false)
})

const temp = (name = 'sesion') => session.fromPath(path.join(TMP, name))
let localSes = null // la sesión persistente del perfil principal, si este proceso es el dueño
const profile = u => {
  if (!persist(u)) return temp()
  const first = !owned.has(LOCAL), mine = claim(LOCAL, u => abrir.open(u, u === 'about:blank')) // en blanco: con la barra lista
  if (first && !mine) console.error(t('argonauta: el perfil principal está en uso por otro proceso; esta sesión es temporal'))
  return mine ? (localSes = session.fromPath(LOCAL)) : temp()
}
const sessionFor = u => guard(profile(u))

// Cookies de sesión (sin Expires ni Max-Age) de localhost: Chromium las borra al cerrar, y con ellas el login de muchos
// backends (express-session, PHPSESSID). Al salir se vuelven a guardar con 30 días de caducidad, para que queden en disco.
// Solo localhost: los perfiles con nombre siguen como Chrome (y --temp o la ventana aislada empiezan sin nada).
const propia = d => /(^|\.)localhost$/i.test(d) || local(`http://${d.replace(/^\./, '')}/`)
const keepSessionCookies = async s => {
  const until = Date.now() / 1000 + 30 * 86400
  for (const c of await s.cookies.get({ session: true })) if (propia(c.domain)) await s.cookies.set({
    url: `http${c.secure ? 's' : ''}://${c.domain.replace(/^\./, '')}${c.path || '/'}`, name: c.name, value: c.value,
    ...(c.hostOnly ? {} : { domain: c.domain }), path: c.path, secure: c.secure, httpOnly: c.httpOnly, sameSite: c.sameSite,
    expirationDate: until,
  }).catch(() => {})
  await s.cookies.flushStore()
}
// Olvidar los sitios externos del perfil principal (al apagar el ajuste, y al salir si está apagado: se pudo llegar a uno desde
// localhost): sus cookies y lo demás de esos sitios y de los del historial. Lo de localhost no se toca
const olvidarExternos = async (s = localSes) => {
  if (!s) return
  const l = new Set(), add = u => { try { const o = new URL(u); if (/^https?:$/.test(o.protocol) && !propia(o.hostname)) l.add(o.origin) } catch {} }
  for (const c of await s.cookies.get({})) { const d = c.domain.replace(/^\./, ''); add(`https://${d}`); add(`http://${d}`); add(`https://www.${d}`) }
  for (const x of require('./historial').de('').visits()) add(x.u)
  if (l.size) await s.clearData({ origins: [...l] }) // sin origins borraría todo
  await s.cookies.flushStore()
}
const recuerda = () => require('./ajustes').prefs.externos !== false
const recordarExternos = async si => { // el ajuste; al apagarlo, se borra lo que había (si el perfil lo tiene otro proceso, lo hace él al salir)
  require('./ajustes').save({ externos: !!si }); if (!si) await olvidarExternos()
}
let kept = false
app.on('before-quit', e => { // se retiene la salida hasta guardarlas (como mucho 2 s)
  if (kept || !localSes) return
  e.preventDefault(); kept = true
  const s = localSes, todo = Promise.allSettled([keepSessionCookies(s), require('./ajustes').reload(), recuerda() || olvidarExternos(s)])
  Promise.race([todo, new Promise(r => setTimeout(r, 2000))]).catch(() => {}).finally(() => app.quit())
})
// La del chat con IA (ia.js): persistente, propia y la misma para todos los perfiles; sin extensiones y solo con los
// permisos inofensivos. null si la tiene otro proceso (se vuelve a mirar cada vez: puede haberse cerrado)
let chatSes = null
const iaSes = () => {
  if (chatSes) return chatSes
  if (!claim(CHAT, () => {})) { owned.delete(CHAT); return null }
  const s = chatSes = session.fromPath(CHAT)
  s.setPermissionCheckHandler((w, p) => SAFE.has(p)); s.setPermissionRequestHandler((w, p, cb) => cb(SAFE.has(p)))
  return s
}
const isLocalSes = s => !!s && s === localSes
const ownsLocal = () => owned.get(LOCAL) === true // este proceso es el dueño del perfil de localhost
const profileSes = name => { // --perfil=nombre: null si otro proceso es el dueño
  const d = path.join(PERFILES, name)
  return claim(d, u => abrir.open(u, u === 'about:blank', { perfil: name })) ? guard(session.fromPath(d), name) : null
}

// Ajustes › Perfiles y Ctrl+Alt+P. El principal (localhost y lo temporal, con sus datos en DIR) y los que tienen nombre:
// cada uno con su carpeta en perfiles/<nombre> (Chromium) y sus datos en perfiles/<nombre>/config (comun.datos).
const NOMBRE = /^[\w-][\w.-]*$/ // sin punto al principio: «.» y «..» serían otra carpeta (la de arriba)
const valido = n => {
  if (!NOMBRE.test(n || '')) throw new Error(t('el nombre solo puede tener letras, números, ., _ y -'))
  if (n === PRINCIPAL) throw new Error(t('«principal» es el nombre del perfil de siempre'))
}
// ¿Lo usa alguien? 'aqui' (este proceso es su dueño: hasta reiniciar argonauta), el pid del otro proceso, o 0
const enUso = n => { const d = path.join(PERFILES, n); return owned.get(d) === true ? 'aqui' : holder(d) }
const lista = () => {
  let l = []; try { l = fs.readdirSync(PERFILES, { withFileTypes: true }).filter(e => e.isDirectory() && NOMBRE.test(e.name) && e.name !== PRINCIPAL).map(e => e.name) } catch {}
  // El orden que eligió el usuario (ordenPerfiles en ajustes.json, '' el principal); los que no están, al final por nombre
  const o = require('./ajustes').prefs.ordenPerfiles, orden = Array.isArray(o) ? o : [''], pos = n => { const i = orden.indexOf(n); return i < 0 ? Infinity : i }
  return ['', ...l.sort((a, b) => a.localeCompare(b))].sort((a, b) => pos(a) === pos(b) ? 0 : pos(a) - pos(b)).map(n => ({ n, uso: n ? enUso(n) : 'aqui' }))
}
// ¿Hay algún perfil con nombre? Sin ninguno, la ventana del principal no lleva pastilla (pedido del usuario)
const hayOtros = () => { try { return fs.readdirSync(PERFILES, { withFileTypes: true }).some(e => e.isDirectory() && NOMBRE.test(e.name) && e.name !== PRINCIPAL) } catch { return false } }
const repintar = () => { for (const w of wins) w.paint?.() } // la pastilla del principal aparece o se va
const ordenar = l => { const hay = lista().map(p => p.n); require('./ajustes').save({ ordenPerfiles: [...new Set(l)].filter(n => hay.includes(n)) }) }
const libre = n => { const u = enUso(n); if (u) throw new Error(t(u === 'aqui' ? '«{n}» se abrió en esta sesión de argonauta: ciérralo y vuelve a abrirlo para cambiarlo' : '«{n}» está abierto en otro argonauta', { n })) }
const crear = n => {
  valido(n); const d = path.join(PERFILES, n)
  if (fs.existsSync(d)) throw new Error(t('ya hay un perfil «{n}»', { n }))
  fs.mkdirSync(path.join(d, 'config'), { recursive: true }); repintar()
}
const renombrar = (a, b) => {
  valido(b); libre(a)
  if (fs.existsSync(path.join(PERFILES, b))) throw new Error(t('ya hay un perfil «{n}»', { n: b }))
  fs.renameSync(path.join(PERFILES, a), path.join(PERFILES, b))
  const o = require('./ajustes').prefs.ordenPerfiles; if (Array.isArray(o)) require('./ajustes').save({ ordenPerfiles: o.map(n => n === a ? b : n) })
}
const borrar = n => { valido(n); libre(n); fs.rmSync(path.join(PERFILES, n), { recursive: true, force: true }); repintar() }
// Una ventana en ese perfil ('' el principal), en blanco o con esa URL: aquí, o en el proceso que lo tiene (por su socket)
const abrirEn = (n, u = 'about:blank') => {
  const d = n ? path.join(PERFILES, n) : LOCAL
  if (!holder(d)) return abrir.open(u, u === 'about:blank', n ? { perfil: n } : {})
  const c = net.connect(sockPath(d), () => c.write(u.replace(/[\r\n]/g, '') + '\n')); c.on('error', () => {})
}

module.exports = { recordarExternos, certDe, certRechazado, confiarCert, iaSes, LOCAL, PERFILES, lista, hayOtros, ordenar, crear, renombrar, borrar, abrirEn, holder, guard, temp, sessionFor, isLocalSes, ownsLocal, profileSes, keepSessionCookies }
