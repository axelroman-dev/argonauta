// Descargas (el botón de la barra de título, Ctrl+J o la paleta; ventana.js crea uno por ventana con su contexto x).
// - Dónde: pregunta siempre, salvo que el usuario diga que no (todo en una carpeta, o la de un sitio, sin preguntar).
//   ajustes.json → descargas: { preguntar: false, carpeta, sitios: { "localhost:8080": "/ruta" }, pdf: 'descargar', ultima };
//   son rutas de esta máquina: no viajan con el sync.
// - Cada archivo baja a un parcial oculto en la carpeta (.argonauta-<pid>-<id>.parcial) y toma su nombre al terminar: así
//   baja mientras se elige dónde, y no queda uno a medias con el nombre bueno.
// - La lista es una por perfil. La de localhost y las de los perfiles con nombre se guardan (descargas.json, 600: las URLs
//   pueden llevar tokens); lo de los sitios externos y las ventanas aisladas solo está en memoria.
// x: win, front, mem, P, ses, bar, pal, mkv, note, layout, rest, onEsc, msg, over, me, ajustes
const { app, dialog, shell, clipboard, WebContentsView } = require('electron'), fs = require('fs'), path = require('path'), crypto = require('crypto')
const { t } = require('./idioma'), { wins, home, datos, real } = require('./comun'), ajustes = require('./ajustes')
const { LOCAL, isLocalSes, ownsLocal, sessionFor } = require('./perfiles'), { DESCARGAS, viva } = require('./vistas')

const MAX = 200, VIVA = new Set(['baja', 'pausa', 'corte'])
// Lo que se ejecuta al abrirlo: no se ofrece «Abrir», solo mostrarlo en su carpeta
const EJEC = /\.(exe|msi|msix|msixbundle|appx|appxbundle|appref-ms|bat|cmd|com|scr|pif|cpl|msc|inf|chm|url|scf|settingcontent-ms|library-ms|ps1|psm1|vbs|vbe|js|jse|mjs|wsf|wsh|hta|lnk|reg|jar|jnlp|xll|iso|img|vhd|vhdx|sh|bash|zsh|run|py|pyw|pl|rb|appimage|desktop|deb|rpm|flatpakref|snap|dmg|pkg|app|command|tool)$/i // «Abrir» no los ejecuta: solo «Mostrar en la carpeta»

// ---- Preferencias
const cfg = () => ajustes.prefs.descargas || {}
const guardar = p => ajustes.save({ descargas: { ...cfg(), ...p } })
const preguntar = () => cfg().preguntar !== false
const sistema = () => { try { return app.getPath('downloads') } catch { return app.getPath('home') } }
const carpeta = () => cfg().carpeta || sistema()
const sitioDe = h => h && Object.hasOwn(cfg().sitios || {}, h) ? cfg().sitios[h] : ''
const ponerSitio = (h, dir) => { const s = { ...cfg().sitios }; if (dir) s[h] = dir; else delete s[h]; guardar({ sitios: s }) }
const elegirCarpeta = async (win, desde) => {
  const r = await dialog.showOpenDialog(real(win), { title: t('Carpeta para las descargas'), defaultPath: desde || carpeta(), properties: ['openDirectory', 'createDirectory'] })
  return r.canceled ? '' : r.filePaths[0] || ''
}

// ---- La lista de cada perfil ('' el principal): lo último primero
const listas = new Map(), pend = new Map()
const archivo = p => path.join(p ? datos(p) : LOCAL, 'descargas.json')
const lista = p => {
  if (!listas.has(p)) {
    let l = []; try { l = JSON.parse(fs.readFileSync(archivo(p), 'utf8')) } catch {}
    listas.set(p, (Array.isArray(l) ? l : []).filter(d => d && typeof d.n === 'string' && typeof d.f === 'string' && typeof d.u === 'string').map(d => ({ ...d, id: nuevoId(), p, guardar: true })))
  }
  return listas.get(p)
}
const nuevoId = () => crypto.randomBytes(5).toString('hex')
const escribir = p => {
  clearTimeout(pend.get(p)); pend.delete(p)
  if (!p && !ownsLocal()) return
  const l = lista(p).filter(d => d.guardar && !VIVA.has(d.e)).slice(0, MAX).map(({ n, f, u, h, b, t, e, post, err }) => ({ n, f, u, h, b, t, e, post, err })), a = archivo(p)
  try { fs.mkdirSync(path.dirname(a), { recursive: true }); fs.writeFileSync(a + '.tmp', JSON.stringify(l), { mode: 0o600 }); fs.renameSync(a + '.tmp', a) } catch {}
}
const luego = p => { clearTimeout(pend.get(p)); pend.set(p, setTimeout(() => escribir(p), 500)) }
process.on('exit', () => { for (const p of [...pend.keys()]) escribir(p) })

const pintar = p => { for (const w of wins) if (w.P === p) { w.soon(); w.descargas?.refrescar() } }
let tic = null; const porPintar = new Set() // el avance llega varias veces por segundo: se agrupa
const pintarLuego = p => { porPintar.add(p); tic ||= setTimeout(() => { tic = null; for (const q of porPintar) pintar(q); porPintar.clear() }, 400) }
const activas = () => [...listas.values()].flat().filter(d => VIVA.has(d.e) && d.item)
// Para el botón de la barra: null sin nada en la lista; pct: 0 a 100, -1 si no se sabe cuánto falta
const estado = p => {
  const l = lista(p); if (!l.length) return null
  const a = l.filter(d => d.item && VIVA.has(d.e)), total = a.reduce((s, d) => s + d.b, 0)
  return { n: a.length, pct: a.length && a.every(d => d.b) ? Math.floor(a.reduce((s, d) => s + d.g, 0) / total * 100) : -1, nueva: l.some(d => d.nueva) }
}

// ---- Archivos
// Un nombre que sirva en cualquier sistema, de hasta 200 bytes (sin perder la extensión)
const limpio = s => {
  s = path.basename(String(s || '')).replace(/[\x00-\x1f<>:"/\\|?*]/g, '_').replace(/[. ]+$/, '')
  const ext = path.extname(s).slice(0, 20); let b = s.slice(0, s.length - path.extname(s).length)
  while (Buffer.byteLength(b + ext) > 200) b = b.slice(0, -1)
  return b + ext || t('descarga')
}
const libre = (dir, n) => { // reporte.pdf, reporte (1).pdf, …
  const ext = path.extname(n), b = n.slice(0, n.length - ext.length)
  for (let i = 0; ; i++) { const f = path.join(dir, i ? `${b} (${i})${ext}` : n); if (!fs.existsSync(f)) return f }
}
const limpiadas = new Set()
const usable = dir => { // ¿se puede escribir ahí? La crea si falta, y la primera vez borra los parciales de cierres bruscos
  try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK) } catch { return false }
  if (!limpiadas.has(dir)) { limpiadas.add(dir); try { for (const f of fs.readdirSync(dir)) { const m = /^\.argonauta-(\d+)-\w+\.parcial$/.exec(f); if (m && !vivo(+m[1])) fs.rmSync(path.join(dir, f), { force: true }) } } catch {} }
  return true
}
const vivo = pid => { try { return process.kill(pid, 0) } catch (e) { return e.code === 'EPERM' } }
const mover = async (a, b) => { try { await fs.promises.rename(a, b) } catch (e) { if (e.code !== 'EXDEV') throw e; await fs.promises.copyFile(a, b); await fs.promises.rm(a, { force: true }) } } // otro disco

// ---- Cada descarga
const hostDe = (u, w) => { // de un blob:, el de la página que lo creó; de un data:, el de la página
  for (const s of [u.replace(/^blob:/, ''), w && !w.isDestroyed() ? w.getURL() : '']) try { const h = new URL(s).host; if (h) return h } catch {}
  return ''
}
const posts = new Set() // URLs que respondieron a un POST hace poco (reportes de formulario): pedirlas de nuevo con GET no es lo mismo
let pidio = null // la ventana que pidió «volver a descargar» (esa descarga no viene de una página)
const ultima = p => [...wins].filter(w => w.P === p).sort((a, b) => b.used - a.used)[0] || [...wins].sort((a, b) => b.used - a.used)[0]
let cola = Promise.resolve() // los diálogos, de a uno: una página puede bajar varios archivos a la vez

const empezar = (ses, p, e, item, w) => {
  const de = [...wins].find(x => x.tiene(w)), madre = de?.parent && wins.has(de.parent) ? de.parent : null
  const cerrada = de?.descargo() // si la ventana se abrió solo para esto, se cierra
  const ventana = () => { for (const v of [pedida, de && !de.cerrandose() ? de : null, madre]) if (v && wins.has(v)) return v; return ultima(p) }
  const pedida = pidio; pidio = null
  const u = item.getURL(), h = hostDe(u, w), n = limpio(item.getFilename()), fijo = sitioDe(h), ask = !fijo && preguntar()
  let dir = fijo || (ask && cfg().ultima) || carpeta()
  if (!usable(dir)) { if (!ask) ventana()?.note(t('No se puede guardar en {d}: va a Descargas', { d: home(dir) }), 'warn'); dir = sistema(); usable(dir) }
  const id = nuevoId(), parcial = path.join(dir, `.argonauta-${process.pid}-${id}.parcial`)
  item.setSavePath(parcial)
  const d = { id, p, n, f: '', u: /^data:/.test(u) ? '' : u, h, b: item.getTotalBytes(), g: 0, v: 0, t: Date.now(), e: 'baja', post: posts.has(u), item, ses, parcial, guardar: !!p || isLocalSes(ses), espera: ask }
  lista(p).unshift(d); pintar(p)
  const fuera = () => { const l = lista(p), i = l.indexOf(d); if (i >= 0) l.splice(i, 1); pintar(p) }
  const borrar = () => fs.rm(parcial, { force: true }, () => {})
  const fin = (est, err) => { d.e = est; d.err = err; d.item = null; d.v = 0; d.espera = false; if (est === 'ok') d.nueva = true; const l = lista(p); if (l.length > MAX) l.splice(MAX); if (d.guardar) luego(p); pintar(p) }
  const destino = !ask ? Promise.resolve(null) : cola = cola.then(async () => {
    if (!VIVA.has(d.e)) return ''
    await cerrada; const v = ventana(), o = { title: t('Guardar como'), defaultPath: path.join(dir, n), properties: ['showOverwriteConfirmation', 'createDirectory'] }
    const r = await (v ? dialog.showSaveDialog(real(v.win), o) : dialog.showSaveDialog(o)).catch(() => ({ canceled: true }))
    return r.canceled ? '' : r.filePath || ''
  })
  d.soltar = () => { d.e = 'fuera'; d.item = null; try { item.cancel() } catch {} borrar(); fuera() }
  const bajada = new Promise(r => item.once('done', (e, s) => r(s)))
  item.on('updated', (e, s) => {
    if (!VIVA.has(d.e)) return
    d.g = item.getReceivedBytes(); d.b = item.getTotalBytes(); d.v = item.getCurrentBytesPerSecond?.() || 0
    d.e = s === 'interrupted' ? 'corte' : item.isPaused() ? 'pausa' : 'baja'; pintarLuego(p)
  })
  bajada.then(s => { if (s !== 'completed') { borrar(); if (d.e !== 'fuera') fin(s === 'cancelled' ? 'cancelada' : 'falla', s === 'cancelled' ? '' : t('Se cortó la descarga')); if (s !== 'cancelled') avisar(d, ventana()) } })
  ;(async () => {
    const a = await destino
    if (d.e === 'fuera') return
    if (a === '') { if (d.e !== 'cancelada' && d.e !== 'falla') d.soltar(); return } // no eligió dónde: no queda nada
    if (a) { d.n = path.basename(a); d.espera = false; guardar({ ultima: path.dirname(a) }); pintar(p) }
    if (await bajada !== 'completed') return
    try {
      d.f = a || libre(dir, n); await mover(parcial, d.f); d.n = path.basename(d.f); d.b = d.g = (await fs.promises.stat(d.f)).size; fin('ok')
    } catch (e) { borrar(); d.f = ''; fin('falla', e.message) }
    avisar(d, ventana())
  })()
}
// Un archivo hecho por argonauta (el PDF de una página): mismas reglas que una descarga, y queda en la lista. u: de dónde sale
const guardarDatos = async (x, datosB, nombre, u) => {
  const h = hostDe(u), n = limpio(nombre.replace(/[/\\]/g, '-')), fijo = sitioDe(h), ask = !fijo && preguntar()
  let dir = fijo || (ask && cfg().ultima) || carpeta(); if (!usable(dir)) { dir = sistema(); usable(dir) }
  let f = ''
  if (ask) {
    const r = await (cola = cola.then(() => dialog.showSaveDialog(real(x.win), { title: t('Guardar como'), defaultPath: path.join(dir, n), properties: ['showOverwriteConfirmation', 'createDirectory'] }).catch(() => ({ canceled: true }))))
    if (r.canceled || !r.filePath) return
    f = r.filePath; guardar({ ultima: path.dirname(f) })
  } else f = libre(dir, n)
  const d = { id: nuevoId(), p: x.P, n: path.basename(f), f, u: '', h, b: datosB.length, g: datosB.length, v: 0, t: Date.now(), e: 'ok', guardar: !!x.P || isLocalSes(x.ses), nueva: true }
  try { await fs.promises.writeFile(f, datosB) } catch (e) { Object.assign(d, { e: 'falla', err: e.message, f: '', nueva: false }) }
  const l = lista(x.P); l.unshift(d); if (l.length > MAX) l.splice(MAX); if (d.guardar) luego(x.P); pintar(x.P); avisar(d, x.me)
}
const abrir = (d, note) => shell.openPath(d.f).then(e => e && note(t('No se pudo abrir: {e}', { e }), 'err'))
const avisar = (d, v) => {
  if (!v || v.descargas?.visible()) return
  if (d.e === 'ok') v.note(t('Descargado: `{n}`', { n: d.n }), { tono: 'ok', id: 'des-' + d.id, ms: 8000,
    ...(EJEC.test(d.n) ? {} : { boton: t('Abrir'), accion: () => abrir(d, v.note) }), boton2: t('Mostrar en la carpeta'), accion2: () => shell.showItemInFolder(d.f) })
  else v.note(t('No se pudo descargar `{n}`: {e}', { n: d.n, e: d.err }), { tono: 'err', id: 'des-' + d.id, boton: t('Ver'), accion: () => v.descargas?.mostrar(), ms: 8000 })
}

const vistas = new WeakSet(), XML = /^application\/(soap|problem|hal|wsdl)\+xml\b/i
const vigilar = (ses, p) => { // una vez por sesión
  if (vistas.has(ses)) return; vistas.add(ses)
  ses.on('will-download', (e, item, w) => empezar(ses, p, e, item, w))
  // Las páginas (y marcos) que llegan: cuáles fueron un POST y, si se pidió, los PDF como descarga en lugar de en el visor
  ses.webRequest.onHeadersReceived({ urls: ['<all_urls>'], types: ['mainFrame', 'subFrame'] }, (d, cb) => {
    posts.delete(d.url); if (d.method === 'POST') { posts.add(d.url); if (posts.size > 50) posts.delete(posts.values().next().value) }
    const hs = d.responseHeaders || {}, k = n => Object.keys(hs).find(x => x.toLowerCase() === n), de = n => String(hs[k(n)]?.[0] ?? '')
    // SOAP y parecidos: Chromium no los conoce y los descarga; como XML a secas se ven (con el visor, visor.js)
    if (d.resourceType === 'mainFrame' && XML.test(de('content-type')) && !/^\s*attachment/i.test(de('content-disposition'))) {
      const out = { ...hs }, cs = /charset\s*=\s*"?([\w-]+)/i.exec(de('content-type'))?.[1]; delete out[k('content-type')]
      return cb({ responseHeaders: { ...out, 'Content-Type': ['application/xml' + (cs ? '; charset=' + cs : '')] } })
    }
    if (cfg().pdf !== 'descargar' || d.resourceType !== 'mainFrame' || !/^application\/pdf\b/i.test(de('content-type')) || /^\s*attachment/i.test(de('content-disposition'))) return cb({})
    const nombre = /filename\*?\s*=.*$/i.exec(de('content-disposition'))?.[0], out = { ...hs }; delete out[k('content-disposition')]
    cb({ responseHeaders: { ...out, 'Content-Disposition': ['attachment' + (nombre ? '; ' + nombre : '')] } })
  })
}
// Al salir: lo que no terminó se cancela, y con él su parcial (ventana.js pregunta antes, al cerrar la última ventana)
app.on('before-quit', () => { for (const d of activas()) { try { d.item.cancel() } catch {} try { fs.rmSync(d.parcial, { force: true }) } catch {} } })

// El Referer de lo que se guarda con el menú contextual, como el de la página (algunos sitios niegan la imagen sin él):
// entero en el mismo origen, solo el origen en otro, y nada de https a http
const referer = (u, pagina) => {
  try {
    const a = new URL(u), b = new URL(pagina); if (!/^https?:$/.test(a.protocol) || !/^https?:$/.test(b.protocol) || (b.protocol === 'https:' && a.protocol === 'http:')) return undefined
    return { headers: { Referer: a.origin === b.origin ? b.origin + b.pathname + b.search : b.origin + '/' } }
  } catch { return undefined }
}

module.exports = x => {
  let v = null
  const visible = () => !!v?.getVisible()
  const datosVista = () => ({ preguntar: preguntar(), l: lista(x.P).map(d => ({ id: d.id, n: d.n, h: d.h, e: d.e, b: d.b, g: d.g, v: d.v, t: d.t, err: d.err || '', espera: !!d.espera, dir: d.f ? home(path.dirname(d.f)) : '',
    falta: d.e === 'ok' && !fs.existsSync(d.f), ejec: EJEC.test(d.n), repetir: !VIVA.has(d.e) && !d.post && /^https?:/.test(d.u), fijo: !!d.f && sitioDe(d.h) === path.dirname(d.f) })) })
  const refrescar = () => { if (!visible()) return; for (const d of lista(x.P)) d.nueva = false; v.webContents.executeJavaScript(`load(${JSON.stringify(datosVista())})`).catch(() => {}) }
  const op = async o => {
    const l = lista(x.P), d = l.find(y => y.id === o.id)
    if (o.op === 'vaciar') { for (let i = l.length; i--;) if (!VIVA.has(l[i].e)) l.splice(i, 1); escribir(x.P); return pintar(x.P) } // los archivos se quedan
    if (o.op === 'preguntar') { guardar({ preguntar: !!o.on }); return pintar(x.P) }
    if (o.op === 'carpeta') { usable(carpeta()); const e = await shell.openPath(carpeta()); return e && x.note(e, 'err') }
    if (o.op === 'ajustes') { hide(); return x.ajustes() }
    if (!d) return
    const bien = d.e === 'ok' && fs.existsSync(d.f)
    if (o.op === 'abrir') { if (!bien) return refrescar(); return EJEC.test(d.n) ? shell.showItemInFolder(d.f) : abrir(d, x.note) }
    if (o.op === 'mostrar') return bien ? shell.showItemInFolder(d.f) : refrescar()
    if (o.op === 'copiar') return clipboard.writeText(d.f).then(() => x.note(t('Ruta copiada'), { tono: 'ok', id: 'des' })).catch(() => {})
    if (o.op === 'pausar') { d.item?.pause(); d.e = 'pausa'; return pintar(x.P) }
    if (o.op === 'seguir') { d.item?.resume(); d.e = 'baja'; return pintar(x.P) }
    if (o.op === 'cancelar') return d.espera ? d.soltar() : d.item?.cancel() // con el diálogo abierto puede haber terminado de bajar
    if (o.op === 'quitar' && !VIVA.has(d.e)) { l.splice(l.indexOf(d), 1); if (d.guardar) luego(x.P); return pintar(x.P) }
    if (o.op === 'repetir' && !VIVA.has(d.e) && !d.post && /^https?:/.test(d.u)) {
      if (d.e !== 'ok') l.splice(l.indexOf(d), 1)
      pidio = x.me; return (d.ses || (x.P ? x.ses : sessionFor(d.u))).downloadURL(d.u)
    }
    if (o.op === 'fijar' && d.f && d.h) {
      const dir = path.dirname(d.f), ya = sitioDe(d.h) === dir; ponerSitio(d.h, ya ? '' : dir); refrescar()
      x.note(ya ? t('{h} ya no tiene su propia carpeta', { h: d.h }) : t('Lo de {h} se guarda en {d}, sin preguntar', { h: d.h, d: home(dir) }), { tono: 'ok', id: 'des' })
    }
  }
  const show = () => {
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(DESCARGAS)); x.onEsc(v, hide)
      x.msg(v, m => {
        if (m === 'arg:des-close') return hide()
        if (!m.startsWith('arg:des:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        op(o).catch(e => x.note(e.message, 'err'))
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const send = () => { refrescar(); v.webContents.executeJavaScript('abrir()').catch(() => {}); x.me.soon() }
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', send) : send()
  }
  const hide = () => { if (visible()) { v.setVisible(false); x.rest() } }
  return { guardarDatos: (b, n, u) => guardarDatos(x, b, n, u), esPost: u => posts.has(u), bajar: u => { pidio = x.me; x.ses.downloadURL(u) },
    guardar: (wc, u) => { pidio = x.me; wc.downloadURL(u, referer(u, wc.getURL())) }, // desde la página: un blob: solo existe ahí
    toggle: () => visible() ? hide() : show(), mostrar: show, refrescar, visible, views: () => [v] }
}
Object.assign(module.exports, { vigilar, estado, activas, cfg, guardar, preguntar, carpeta, ponerSitio, elegirCarpeta, limpio, libre, archivo })
