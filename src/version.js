// ¿Hay una versión nueva? Cada 6 horas (al arrancar y mientras está abierto: CADA) pide el último release de GitHub (el repo de package.json) y, si es más nuevo,
// avisa con un toast. Siempre pregunta a GitHub (sin caché), también al pulsar el botón: el aviso pudo quedar viejo. Solo en la versión instalada (AppImage o instalador): desde el repo se desarrolla. Si el aviso
// está apagado (Ajustes › Avisos y preguntas), no se pide nada. ARGONAUTA_RELEASES cambia la URL (las pruebas).
// Cada versión se avisa como mucho una vez al día (una que sale después sí avisa enseguida).
// En ajustes.json: actualizacion: { ultima, pagina, avisada, avisadaV, archivo } (fechas en ms).
// «Actualizar y reiniciar» (update): en Windows baja el instalador (NSIS, por usuario) y lo corre en silencio, que vuelve
// a abrir argonauta; con el AppImage, baja el nuevo junto al actual y lo pone en su lugar. Comprueba el tamaño y el
// sha256 que da GitHub (digest), y solo baja del repo. Antes de instalar pide confirmar: se cierran todas las ventanas.
// Instalado de otra forma, «Descargar» abre la página del release.
const { app, net, shell, dialog } = require('electron')
const { t } = require('./idioma')
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process')
const ajustes = require('./ajustes'), { wins, real } = require('./comun'), pkg = require('../package.json')

const DIA = 864e5, CADA = 6 * 36e5
const api = () => process.env.ARGONAUTA_RELEASES || pkg.homepage.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases/latest'
const nums = v => String(v).replace(/^v/, '').split(/[.-]/).slice(0, 3).map(n => parseInt(n, 10) || 0)
const newer = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
// Cómo se instaló: el instalador de Windows o un AppImage (APPIMAGE la pone su AppRun). Si no, no se actualiza solo
const target = () => process.platform === 'win32' && app.isPackaged ? { kind: 'nsis', re: /-setup\.exe$/i }
  : process.platform === 'linux' && process.env.APPIMAGE ? { kind: 'appimage', re: /\.AppImage$/, file: process.env.APPIMAGE } : null
const fromRepo = u => typeof u === 'string' && (u.startsWith(`${pkg.homepage}/releases/download/`) || (!!process.env.ARGONAUTA_RELEASES && u.startsWith(new URL(api()).origin + '/')))
const win = () => [...wins].find(w => w.focused()) || [...wins][0]

// Pide el último release y lo anota en ajustes.json (lanza si no hay red o GitHub no responde bien)
const consultar = async () => {
  const r = await net.fetch(api(), { cache: 'no-store', headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'argonauta' } })
  if (!r.ok) throw new Error(t('GitHub respondió {s}', { s: r.status }))
  const j = await r.json(), tg = target(), f = tg && (j.assets || []).find(x => tg.re.test(x.name || ''))
  const a = { ...(ajustes.prefs.actualizacion || {}), ultima: String(j.tag_name || ''), pagina: String(j.html_url || ''),
    archivo: f && fromRepo(f.browser_download_url) ? { url: f.browser_download_url, nombre: String(f.name), size: +f.size || 0, digest: String(f.digest || '') } : null }
  ajustes.save({ actualizacion: a })
  return a
}
// «Buscar actualizaciones» (Ajustes › Acerca de): pregunta ya, sin la respuesta guardada del día ni mirar si el aviso
// está apagado. { ultima, nueva, solo } (solo: se puede actualizar desde argonauta) o { error }
const buscar = async () => {
  try {
    const a = await consultar()
    return { ultima: a.ultima.replace(/^v/, ''), nueva: !!a.ultima && newer(a.ultima, pkg.version), solo: !!(target() && a.archivo) }
  } catch (e) { return { error: e.message } }
}
// El botón de Acerca de, tras buscar: actualizar y reiniciar o, instalado de otra forma, la página del release
const instalar = async () => { const a = await reciente(); return target() && a.archivo ? update(a) : page(a) }
const reciente = () => consultar().catch(() => ajustes.prefs.actualizacion || {}) // sin red, lo último que se supo

const check = async (force = false) => {
  if (!wins.size || !ajustes.aviso('version') || (!app.isPackaged && !process.env.ARGONAUTA_RELEASES)) return
  let a; try { a = await consultar() } catch { return } // sin red: la próxima vez
  if (!a.ultima || !newer(a.ultima, pkg.version) || (!force && a.avisadaV === a.ultima && Date.now() - a.avisada < DIA)) return // la misma, como mucho un aviso al día
  const w = win(); if (!w) return
  ajustes.save({ actualizacion: { ...a, avisada: Date.now(), avisadaV: a.ultima } })
  const solo = !!(target() && a.archivo)
  w.note(t('Hay una versión nueva de argonauta: {v} (tienes {a})', { v: a.ultima.replace(/^v/, ''), a: pkg.version }) + (solo ? ' · ' + t('al actualizar se reinicia') : ''),
    { tipo: 'version', id: 'version', boton: solo ? t('Actualizar y reiniciar') : t('Descargar'), accion: instalar, ms: 15000 })
}
const page = a => shell.openExternal(a.pagina?.startsWith(pkg.homepage + '/') ? a.pagina : `${pkg.homepage}/releases/latest`).catch(() => {}) // solo hacia el repo

// Se pregunta con todo bajado, justo antes de cerrar: mientras baja se sigue trabajando
const confirmar = async v => {
  const en = [...wins].some(w => w.ia?.trabajando()) || require('./descargas').activas().length
  const o = { type: 'warning', message: t('¿Actualizar a argonauta {v}?', { v }), buttons: [t('Después'), t('Actualizar y reiniciar')], defaultId: 0, cancelId: 0, noLink: true,
    detail: t('argonauta se va a cerrar, con todas sus ventanas, y se vuelve a abrir actualizado. Guarda antes lo que tengas a medias.') + (en ? '\n\n' + t('También se cancelan las descargas en curso y se detiene Claude Code.') : '') }
  const w = win(); return (await (w ? dialog.showMessageBox(real(w.win), o) : dialog.showMessageBox(o))).response === 1
}
let busy = false, bajada = null // bajada: { url, digest, tmp }, la que se dejó para después (no se baja otra vez)
process.on('exit', () => { if (bajada) try { fs.unlinkSync(bajada.tmp) } catch {} })
const update = async a => {
  const f = a.archivo, tg = target(), v = String(a.ultima).replace(/^v/, '')
  if (busy || !tg || !f || !fromRepo(f.url)) return; busy = true
  const say = (text, o = {}) => win()?.note(text, { id: 'version', ms: 120000, ...o })
  // El AppImage nuevo, en la misma carpeta (renombrarlo encima es atómico); el instalador, en los temporales
  const tmp = tg.kind === 'appimage' ? `${tg.file}.nuevo` : path.join(app.getPath('temp'), f.nombre.replace(/[^\w.-]/g, '_'))
  try {
    if (!/^sha256:[0-9a-f]{64}$/.test(f.digest)) throw new Error(t('el release no dice el sha256 del archivo: bájalo desde la página')) // sin poder comprobarlo, no se instala solo
    if (!(bajada?.url === f.url && bajada.digest === f.digest && fs.existsSync(bajada.tmp))) {
      say(t('Descargando argonauta {v}…', { v }))
      const r = await net.fetch(f.url, { headers: { 'User-Agent': 'argonauta' } }); if (!r.ok) throw new Error(t('la descarga respondió {s}', { s: r.status }))
      const total = +r.headers.get('content-length') || f.size, hash = crypto.createHash('sha256'), out = fs.createWriteStream(tmp, { mode: 0o755 })
      let got = 0, shown = 0
      try {
        for await (const chunk of r.body) {
          const b = Buffer.from(chunk); got += b.length; hash.update(b)
          if (!out.write(b)) await new Promise(ok => out.once('drain', ok))
          const pct = total ? Math.floor(got / total * 10) * 10 : 0; if (pct > shown) { shown = pct; say(t('Descargando argonauta {v}… {p} %', { v, p: pct })) }
        }
      } finally { await new Promise((ok, no) => out.end(e => e ? no(e) : ok())) }
      if (f.size && got !== f.size) throw new Error(t('se bajaron {g} bytes de {n}', { g: got, n: f.size }))
      if (f.digest !== 'sha256:' + hash.digest('hex')) throw new Error(t('el archivo no coincide con el del release (sha256)'))
      bajada = { url: f.url, digest: f.digest, tmp }
    }
    if (!await confirmar(v)) { busy = false; return say(t('argonauta {v} queda para después: está en Ajustes › Acerca de', { v }), { ms: 6000 }) }
    bajada = null
    if (tg.kind === 'appimage') { fs.chmodSync(tmp, 0o755); fs.renameSync(tmp, tg.file) }
    say(t('argonauta {v} listo: reiniciando…', { v }), { tono: 'ok' })
    setTimeout(() => module.exports.restart(tg, tmp), 800) // que se alcance a ver el aviso
  } catch (e) {
    busy = false; bajada = null; try { fs.unlinkSync(tmp) } catch {}
    say(t('No se pudo actualizar: {e}', { e: e.message }), { tono: 'err', boton: t('Descargar'), accion: () => page(a), ms: 15000 })
  }
}
// Reiniciar con la versión nueva (las pruebas lo reemplazan). Las ventanas se guardan al salir (ventanas.js): la nueva
// las ofrece en la ventana en blanco
const restart = (tg, file) => {
  require('./ventanas').reinicio()
  if (tg.kind === 'nsis') spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref() // espera a que se cierre
  else app.relaunch({ execPath: tg.file, args: [] })
  app.quit()
}

// Al arrancar y después cada CADA
const vigilar = () => { setTimeout(check, 5000); setInterval(check, CADA).unref?.() }

module.exports = { check, vigilar, buscar, instalar, newer, update, restart }
