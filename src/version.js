// ¿Hay una versión nueva? Una vez al día pide el último release de GitHub (el repo de package.json) y, si es más nuevo,
// avisa con un toast. Solo en la versión instalada (AppImage o instalador): desde el repo se desarrolla. Si el aviso
// está apagado (Ajustes › General › Avisos), no se pide nada. ARGONAUTA_RELEASES cambia la URL (las pruebas).
// En ajustes.json: actualizacion: { revisado, ultima, pagina, avisada, archivo } (fechas en ms).
// «Actualizar y reiniciar» (update): en Windows baja el instalador (NSIS, por usuario) y lo corre en silencio, que vuelve
// a abrir argonauta; con el AppImage, baja el nuevo junto al actual y lo pone en su lugar. Comprueba el tamaño y el
// sha256 que da GitHub (digest), y solo baja del repo. Instalado de otra forma, «Descargar» abre la página del release.
const { app, net, shell } = require('electron')
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process')
const ajustes = require('./ajustes'), { wins } = require('./comun'), pkg = require('../package.json')

const DIA = 864e5
const api = () => process.env.ARGONAUTA_RELEASES || pkg.homepage.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases/latest'
const nums = v => String(v).replace(/^v/, '').split(/[.-]/).slice(0, 3).map(n => parseInt(n, 10) || 0)
const newer = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
// Cómo se instaló: el instalador de Windows o un AppImage (APPIMAGE la pone su AppRun). Si no, no se actualiza solo
const target = () => process.platform === 'win32' && app.isPackaged ? { kind: 'nsis', re: /-setup\.exe$/i }
  : process.platform === 'linux' && process.env.APPIMAGE ? { kind: 'appimage', re: /\.AppImage$/, file: process.env.APPIMAGE } : null
const fromRepo = u => typeof u === 'string' && (u.startsWith(`${pkg.homepage}/releases/download/`) || (!!process.env.ARGONAUTA_RELEASES && u.startsWith(new URL(api()).origin + '/')))
const win = () => [...wins].find(w => w.focused()) || [...wins][0]

const check = async (force = false) => {
  if (!wins.size || !ajustes.aviso('version') || (!app.isPackaged && !process.env.ARGONAUTA_RELEASES)) return
  let a = ajustes.prefs.actualizacion || {}
  if (force || !(Date.now() - a.revisado < DIA)) try {
    const r = await net.fetch(api(), { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'argonauta' } })
    if (!r.ok) return
    const j = await r.json(), t = target(), f = t && (j.assets || []).find(x => t.re.test(x.name || ''))
    a = { ...a, revisado: Date.now(), ultima: String(j.tag_name || ''), pagina: String(j.html_url || ''),
      archivo: f && fromRepo(f.browser_download_url) ? { url: f.browser_download_url, nombre: String(f.name), size: +f.size || 0, digest: String(f.digest || '') } : null }
    ajustes.save({ actualizacion: a })
  } catch { return } // sin red: la próxima vez
  if (!a.ultima || !newer(a.ultima, pkg.version) || (!force && Date.now() - a.avisada < DIA)) return // como mucho, un aviso al día
  const w = win(); if (!w) return
  ajustes.save({ actualizacion: { ...a, avisada: Date.now() } })
  const solo = !!(target() && a.archivo)
  w.note(`Hay una versión nueva de argonauta: ${a.ultima.replace(/^v/, '')} (tienes ${pkg.version})${solo ? ' · al actualizar se reinicia' : ''}`,
    { tipo: 'version', id: 'version', boton: solo ? 'Actualizar y reiniciar' : 'Descargar', accion: () => solo ? update() : page(a), ms: 15000 })
}
const page = a => shell.openExternal(a.pagina?.startsWith(pkg.homepage + '/') ? a.pagina : `${pkg.homepage}/releases/latest`).catch(() => {}) // solo hacia el repo

let busy = false
const update = async () => {
  const a = ajustes.prefs.actualizacion || {}, f = a.archivo, t = target(), v = String(a.ultima).replace(/^v/, '')
  if (busy || !t || !f || !fromRepo(f.url)) return; busy = true
  const say = (text, o = {}) => win()?.note(text, { id: 'version', ms: 120000, ...o })
  // El AppImage nuevo, en la misma carpeta (renombrarlo encima es atómico); el instalador, en los temporales
  const tmp = t.kind === 'appimage' ? `${t.file}.nuevo` : path.join(app.getPath('temp'), f.nombre.replace(/[^\w.-]/g, '_'))
  try {
    say(`Descargando argonauta ${v}…`)
    const r = await net.fetch(f.url, { headers: { 'User-Agent': 'argonauta' } }); if (!r.ok) throw new Error(`la descarga respondió ${r.status}`)
    const total = +r.headers.get('content-length') || f.size, hash = crypto.createHash('sha256'), out = fs.createWriteStream(tmp, { mode: 0o755 })
    let got = 0, shown = 0
    try {
      for await (const chunk of r.body) {
        const b = Buffer.from(chunk); got += b.length; hash.update(b)
        if (!out.write(b)) await new Promise(ok => out.once('drain', ok))
        const pct = total ? Math.floor(got / total * 10) * 10 : 0; if (pct > shown) { shown = pct; say(`Descargando argonauta ${v}… ${pct} %`) }
      }
    } finally { await new Promise((ok, no) => out.end(e => e ? no(e) : ok())) }
    if (f.size && got !== f.size) throw new Error(`se bajaron ${got} bytes de ${f.size}`)
    if (/^sha256:/.test(f.digest) && f.digest !== 'sha256:' + hash.digest('hex')) throw new Error('el archivo no coincide con el del release (sha256)')
    if (t.kind === 'appimage') { fs.chmodSync(tmp, 0o755); fs.renameSync(tmp, t.file) }
    say(`argonauta ${v} listo: reiniciando…`, { tono: 'ok' })
    setTimeout(() => module.exports.restart(t, tmp), 800) // que se alcance a ver el aviso
  } catch (e) {
    busy = false; try { fs.unlinkSync(tmp) } catch {}
    say(`No se pudo actualizar: ${e.message}`, { tono: 'err', boton: 'Descargar', accion: () => page(a), ms: 15000 })
  }
}
// Reiniciar con la versión nueva (las pruebas lo reemplazan). Las ventanas se guardan al salir (ventanas.js): la nueva
// las ofrece en la ventana en blanco
const restart = (t, file) => {
  if (t.kind === 'nsis') spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref() // espera a que se cierre
  else app.relaunch({ execPath: t.file, args: [] })
  app.quit()
}

module.exports = { check, newer, update, restart }
