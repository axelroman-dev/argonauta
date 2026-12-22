// Probar una API (Ctrl+Alt+H, la paleta, la llave o «Editar y enviar» en Peticiones; ventana.js crea uno por ventana con su
// contexto x): un cliente al estilo de Bruno. La vista es api.html; las colecciones son las de Bruno, en YAML o .bru
// (colecciones.js, oc.js, bru.js), y peticion.js arma lo que se envía. Sale de main, con la sesión que tendría esa URL en esta
// ventana (sus cookies y su certificado propio) y los encabezados extra del perfil: por eso no hay CORS, y los mocks (que son
// de la página) no la tocan. Solo se escribe en disco lo que el usuario guarda en una colección; las respuestas, nunca.
// x: win, mem, bar, pal, mkv, front, over, layout, rest, onEsc, msg, note, wc, failed, blank, P, sesionDe, dv
const { WebContentsView, clipboard, dialog, shell } = require('electron')
const fs = require('fs'), path = require('path'), os = require('os')
const { t } = require('./idioma')
const { API, viva } = require('./vistas')
const { fix, real, local } = require('./comun')
const red = require('./red'), { curl, fetchOpts } = require('./reporte')
const { deCurl } = require('./curl'), { armar, comprobar, tomadas, variables } = require('./peticion'), { vacio } = require('./bru'), colecciones = require('./colecciones')

const MAX = 10e6 // lo que se lee de una respuesta

const leer = async res => { // el cuerpo, hasta MAX
  const l = []; let n = 0, cortada = false
  if (res.body) for (const rd = res.body.getReader(); ;) {
    const { done, value } = await rd.read(); if (done) break
    l.push(value); n += value.length; if (n > MAX) { cortada = true; rd.cancel().catch(() => {}); break }
  }
  return { datos: Buffer.concat(l), cortada }
}

// { method, url, headers: [[k, v]], body } (un curl, una petición de la página) -> una petición como las de bru.js
const aModelo = ({ method, url, headers = [], body = '' }) => {
  const m = { ...vacio(), method: method || 'GET', url, headers: headers.map(([n, v]) => ({ n, v, on: true })) }, ct = headers.find(([k]) => /^content-type$/i.test(k))?.[1] || ''
  if (!body) return m
  const pares = [...new URLSearchParams(body)]
  if (/urlencoded/i.test(ct) && new URLSearchParams(pares).toString() === body) return { ...m, cuerpo: 'formUrlEncoded', form: pares.map(([n, v]) => ({ n, v, on: true })) }
  let json = false; try { JSON.parse(body); json = true } catch {}
  const k = json ? 'json' : /xml/i.test(ct) || (!ct && /^\s*</.test(body)) ? 'xml' : 'text'; return { ...m, cuerpo: k, textos: { [k]: body } }
}
const bien = r => r.status >= 200 && r.status < 400

module.exports = x => {
  const col = colecciones.de(x.P), hechas = new Map(), tom = new Map() // hechas: las últimas respuestas por número; tom: colección -> variables tomadas de sus respuestas; solo en memoria
  let v = null, enCurso = null, num = 0, sucias = 0
  const js = c => v && !v.webContents.isDestroyed() ? v.webContents.executeJavaScript(c).catch(() => {}) : null
  const di = (f, ...a) => js(`${f}(${a.map(y => JSON.stringify(y ?? null)).join(', ')})`)
  const cuando = f => v.webContents.isLoading() ? v.webContents.once('did-finish-load', f) : f()
  const estado = (mas = {}) => di('estado', { cols: col.estado().map(c => ({ ...c, tomadas: tom.get(c.dir) || {} })), ...mas })

  // Envía m (de la colección de f, si tiene) -> lo que pasó; lanza si no se puede armar
  const pedir = async (m, f, signal) => {
    const dir = f ? col.suya(f) : '', c = dir ? col.contexto(dir, f) : {}, previas = tom.get(dir) || {}
    const q = await armar(m, c, previas, u => red.headersFor(fix(u), x.P)), url = fix(q.url)
    if (!/^https?:\/\/./i.test(url)) throw new Error(t('Escribe una dirección http o https'))
    let r = { method: q.method, url, reqHeaders: q.headers, post: q.texto, multi: Buffer.isBuffer(q.body), faltan: q.faltan, page: x.failed || (x.blank() ? '' : x.wc.getURL()) }
    // Las de una colección (quizá de un repo ajeno) llevan tus cookies solo a localhost o al host de la página abierta: si no, con
    // «Ejecutar todas» una podría leer un sitio donde tienes sesión y otra mandar la respuesta afuera. Las escritas a mano, siempre
    const host = s => { try { return new URL(s).host } catch { return '' } }, cookies = !dir || local(url) || (!!r.page && host(r.page) === host(url))
    r.sinCookies = !cookies
    const t0 = Date.now()
    try {
      const res = await x.sesionDe(url).fetch(url, { method: q.method, headers: q.headers, ...(q.body.length && { body: q.body }), credentials: cookies ? 'include' : 'omit', cache: 'no-store', signal })
      const { datos, cortada } = await leer(res), ct = res.headers.get('content-type') || '', mime = ct.split(';')[0].trim().toLowerCase()
      r = { ...r, status: res.status, statusText: res.statusText, ms: Date.now() - t0, resHeaders: Object.fromEntries(res.headers), mime, size: datos.length, cortada, final: res.url && res.url !== url ? res.url : '' }
      const texto = /json|text|xml|javascript|urlencoded/.test(mime) || (!mime && !datos.includes(0))
      if (texto || !datos.length) { let d; try { d = new TextDecoder(/charset\s*=\s*"?([\w-]+)/i.exec(ct)?.[1] || 'utf-8') } catch { d = new TextDecoder() } r.body = d.decode(datos) }
      else { r.binaria = true; r.body = '' }
      if (dir) { const n = tomadas(m, r); if (Object.keys(n).length) { tom.set(dir, { ...previas, ...n }); r.tomo = Object.keys(n) } }
      r.pruebas = comprobar(m, r, variables(m, c, tom.get(dir) || {}))
    } catch (e) { r = { ...r, ms: Date.now() - t0, error: signal.aborted ? 'cancelada' : /net::\w+/.exec(`${e.message} ${e.cause?.message || ''}`)?.[0] || e.message } }
    r.why = r.error === 'cancelada' ? t('Cancelada') : r.status >= 400 || r.error ? red.why(r) : ''
    return r
  }
  const turno = () => { enCurso?.abort(); return enCurso = new AbortController() }
  const enviar = async o => {
    const c = turno(); let r
    try { r = await pedir(o.m, o.f, c.signal) } catch (e) { r = { err: e.message } }
    if (enCurso !== c) return // se envió otra
    enCurso = null; if (!r.err) { hechas.set(r.id = ++num, r); hechas.delete(num - 30) }
    di('llega', r); if (r.tomo) estado()
  }
  const correr = async dir => { // todas las de una colección o una carpeta, en orden, como están guardadas
    const c = turno(); let l; try { l = col.lista(dir) } catch (e) { di('fin'); throw e }
    di('corre', l.map(i => ({ f: i.f, n: i.n, m: i.m })))
    for (const [i, p] of l.entries()) {
      let r; try { r = await pedir(col.leer(p.f).m, p.f, c.signal) } catch (e) { r = { why: e.message, error: e.message } }
      if (enCurso !== c) return
      const pr = r.pruebas || []
      di('paso', i, { status: r.status, ms: r.ms, why: r.why, pruebas: pr, ok: !r.error && (pr.length ? pr.every(y => y.ok) : bien(r)) })
      if (c.signal.aborted) break
    }
    enCurso = null; di('fin'); estado()
  }
  const carpeta = async (title, boton) => { const r = await dialog.showOpenDialog(real(x.win), { title, buttonLabel: boton, defaultPath: os.homedir(), properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? '' : r.filePaths[0] }
  const abrir = (f, mas) => di('abre', { f, dir: col.suya(f), ...col.leer(f), ...mas })
  const aLaPapelera = async f => { if (!f || f === col.suya(f)) throw new Error(t('No se puede borrar')); await shell.trashItem(f) }

  const OPS = {
    enviar, correr: o => correr(o.dir), cancelar: () => enCurso?.abort(),
    pegado: o => { const c = deCurl(String(o.s || '')); if (!c) return x.note(t('No se entendió ese curl'), 'warn'); di('pon', aModelo({ ...c, headers: c.headers.split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]) })) },
    sucias: o => { sucias = o.n | 0 },
    abrir: o => abrir(o.f),
    guardar: o => { const r = col.guardar(o.f, o.m, o.vio, o.forzar); if (r.cambio) return di('cambio', o.f); di('guardada', o.f, r.base, o.m); estado() },
    nueva: async o => { const f = col.nueva(o.dir, o.m); await estado({ foco: f }); abrir(f, { nueva: !o.suelta }) },
    carpeta: o => { const f = col.carpeta(o.dir, o.nombre); return estado({ foco: f }) },
    renombrar: async o => { const f = col.renombrar(o.f, o.nombre); await di('movida', o.f, f, o.nombre, /\.(bru|yml)$/.test(f) && fs.statSync(f).isFile() ? col.leer(f).base : ''); return estado() },
    mover: async o => { const f = col.mover(o.f, o.dir); await di('movida', o.f, f); return estado() },
    duplicar: async o => { const { m, base } = col.leer(o.f), f = col.nueva(path.dirname(o.f), { ...m, nombre: t('{n} (copia)', { n: m.nombre || path.parse(o.f).name }) }, base); await estado({ foco: f }); abrir(f) },
    borrar: async o => { await aLaPapelera(o.f); await di('borrada', o.f); return estado() },
    crear: async o => { const d = await carpeta(t('¿Dónde crear la colección «{n}»?', { n: o.nombre }), t('Crear aquí')); if (d) { col.crear(d, o.nombre); return estado() } },
    coleccion: async () => { const d = await carpeta(t('Abrir la carpeta de una colección de Bruno'), t('Abrir')); if (d) { const l = col.abrir(d); if (l.length > 1) x.note(t('{n} colecciones abiertas', { n: l.length }), { tono: 'ok', id: 'api' }); return estado() } },
    quitar: async o => { col.quitar(o.dir); tom.delete(o.dir); await di('borrada', o.dir); return estado() },
    mostrar: o => shell.showItemInFolder(col.suya(o.f) && o.f),
    elegir: o => { col.elegir(o.dir, o.n); return estado() },
    entorno: o => di('entorno', o.dir, o.n, col.entorno(col.suya(o.dir), o.n)),
    guardarEntorno: o => { o.n = colecciones.archivo(o.n); col.guardarEntorno(o.dir, o.n, o.l); if (o.nuevo) col.elegir(o.dir, o.n); x.note(t('Entorno guardado'), { tono: 'ok', id: 'api' }); return estado() },
    borrarEntorno: async o => { await aLaPapelera(col.borrarEntorno(o.dir, o.n)); return estado() },
    olvidar: o => { tom.delete(o.dir); return estado() },
    mock: o => hechas.has(o.id) && x.dv.aMock(hechas.get(o.id)),
    curl: o => hechas.has(o.id) && clipboard.writeText(curl(hechas.get(o.id))).then(() => x.note(t('Copiada como curl'), 'ok')),
    copiar: o => clipboard.writeText(hechas.get(o.id)?.body || '').then(() => x.note(t('Respuesta copiada'), 'ok')),
  }
  const show = r => { // r: una petición de Peticiones, para editarla
    const nueva = !v
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(API)); x.onEsc(v, () => js('esc()')?.then(y => y || hide()))
      x.msg(v, async m => {
        if (m === 'arg:api-close') return hide()
        if (!m.startsWith('arg:api:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        if (!Object.hasOwn(OPS, o.op)) return
        try { await OPS[o.op](o) } catch (e) { x.note(t('No se pudo: {e}', { e: e.message }), 'err') }
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const u = x.failed || (x.blank() ? '' : x.wc.getURL())
    const m = r ? aModelo({ method: r.method, url: r.url, headers: Object.entries(fetchOpts(r).headers), body: r.post || '' })
      : nueva ? { ...vacio(), url: /^https?:/.test(u) ? u : '' } : null // al volver a abrirla, lo que tenía
    cuando(async () => { try { await estado() } catch (e) { x.note(e.message, 'err') } m ? di('pon', m) : js('foco()') }) // las colecciones se releen: pudieron cambiar por git o Bruno
  }
  const hide = () => { if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  return { toggle: () => v?.getVisible() ? hide() : show(), abrir: r => show(r), views: () => [v], sucias: () => sucias }
}
Object.assign(module.exports, { deCurl, aModelo })
