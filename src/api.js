// Probar una API (Ctrl+Alt+H, la paleta, la llave o «Editar y enviar» en Peticiones; ventana.js crea uno por ventana con su
// contexto x): enviar una petición con su método, encabezados y cuerpo, y ver la respuesta (api.html). Sale de main, con
// la sesión que tendría esa URL en esta ventana (sus cookies y su certificado propio) y los encabezados extra del perfil:
// por eso no hay CORS, y los mocks (que son de la página) no la tocan. Lo enviado no se guarda en disco: puede traer
// tokens; las últimas, solo en la vista.
// x: win, mem, bar, pal, mkv, front, over, layout, rest, onEsc, msg, note, wc, failed, blank, P, sesionDe, dv
const { WebContentsView, clipboard } = require('electron')
const { t } = require('./idioma')
const { API, viva } = require('./vistas')
const { fix } = require('./comun')
const red = require('./red'), { curl, fetchOpts } = require('./reporte')

const MAX = 10e6 // lo que se lee de una respuesta
const METODOS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']

// Un comando curl pegado (de la documentación, de Postman, de las DevTools) -> { method, url, headers, body }, o null
const deCurl = s => {
  if (!/^\s*curl(\.exe)?\s/.test(s)) return null
  const a = []; let p = null // las palabras, con las comillas de sh: '…', "…", $'…' y \
  s = s.replace(/\\\r?\n/g, ' ')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (/\s/.test(c)) { if (p !== null) a.push(p); p = null; continue }
    p ??= ''
    if (c === "'") { const f = s.indexOf("'", i + 1); if (f < 0) return null; p += s.slice(i + 1, f); i = f }
    else if (c === '"' || (c === '$' && s[i + 1] === "'")) {
      const ansi = c === '$', q = ansi ? "'" : '"'; if (ansi) i++
      for (i++; i < s.length && s[i] !== q; i++) {
        if (s[i] !== '\\') { p += s[i]; continue }
        const e = s[++i]
        if (!ansi) p += /["\\$`]/.test(e) ? e : '\\' + e
        else if (e === 'u' || e === 'x') { const h = (e === 'u' ? /^[0-9a-f]{1,4}/i : /^[0-9a-f]{1,2}/i).exec(s.slice(i + 1))?.[0] || ''; p += String.fromCharCode(parseInt(h || '0', 16)); i += h.length }
        else p += { n: '\n', r: '\r', t: '\t' }[e] ?? e
      }
      if (i >= s.length) return null
    } else if (c === '\\') p += s[++i] ?? ''
    else p += c
  }
  if (p !== null) a.push(p)
  const o = { method: '', url: '', headers: [], body: '' }, datos = []; let get = false
  const CON = /^(-[oAebFTmxcCKwEYyzQ]|--(output|user-agent|referer|form|upload-file|max-time|connect-timeout|proxy|cookie-jar|cacert|cert|key|write-out|retry|resolve|config))$/
  for (let i = 1; i < a.length; i++) {
    let k = a[i], v = null
    const junto = /^(-[XHdub])(.+)$/s.exec(k), igual = /^(--[\w-]+)=(.*)$/s.exec(k)
    if (junto) [, k, v] = junto; else if (igual) [, k, v] = igual
    const val = () => v ?? a[++i] ?? ''
    if (k === '-X' || k === '--request') o.method = val().toUpperCase()
    else if (k === '-H' || k === '--header') o.headers.push(val())
    else if (k === '--json') { datos.push(val()); o.headers.push('Content-Type: application/json', 'Accept: application/json') }
    else if (k === '--data-urlencode') { const d = val(), j = d.indexOf('='); datos.push(j < 0 ? encodeURIComponent(d) : d.slice(0, j + 1).replace(/^=/, '') + encodeURIComponent(d.slice(j + 1))) }
    else if (/^(-d|--data(-raw|-binary|-ascii)?)$/.test(k)) datos.push(val())
    else if (k === '-u' || k === '--user') o.headers.push('Authorization: Basic ' + Buffer.from(val()).toString('base64'))
    else if (k === '-b' || k === '--cookie') o.headers.push('Cookie: ' + val())
    else if (k === '-A' || k === '--user-agent') o.headers.push('User-Agent: ' + val())
    else if (k === '-e' || k === '--referer') o.headers.push('Referer: ' + val())
    else if (k === '-I' || k === '--head') o.method ||= 'HEAD'
    else if (k === '-G' || k === '--get') get = true
    else if (k === '--url') o.url = val()
    else if (CON.test(k)) val()
    else if (!k.startsWith('-')) o.url ||= k
  }
  if (!o.url) return null
  o.body = datos.join('&')
  if (get && o.body) { o.url += (o.url.includes('?') ? '&' : '?') + o.body; o.body = '' }
  else if (o.body && !o.headers.some(h => /^content-type\s*:/i.test(h))) o.headers.push('Content-Type: application/x-www-form-urlencoded') // lo que haría curl
  o.method ||= o.body ? 'POST' : 'GET'
  return { ...o, headers: o.headers.join('\n') }
}

const tipoDe = s => { // el Content-Type de un cuerpo, si no se escribió
  try { JSON.parse(s); return 'application/json' } catch {}
  return /^\s*</.test(s) ? 'application/xml' : /^[\w.%+[\]-]+=[^\s]*$/.test(s) ? 'application/x-www-form-urlencoded' : 'text/plain; charset=utf-8'
}
const encabezados = s => { // «Nombre: valor» por línea -> objeto; una línea mal escrita lanza
  const h = {}
  for (const l of String(s || '').split(/\r?\n/)) {
    if (!l.trim() || /^\s*#/.test(l)) continue // # apaga una línea
    const m = /^\s*([!#$%&'*+.^_`|~\w-]+)\s*:\s*(.*?)\s*$/.exec(l); if (!m) throw new Error(t('Este encabezado no es «Nombre: valor»: {l}', { l: l.trim().slice(0, 60) }))
    const k = Object.keys(h).find(y => y.toLowerCase() === m[1].toLowerCase()); if (k) h[k] += (/^cookie$/i.test(k) ? '; ' : ', ') + m[2]; else h[m[1]] = m[2]
  }
  return h
}
const leer = async res => { // el cuerpo, hasta MAX
  const l = []; let n = 0, cortada = false
  if (res.body) for (const rd = res.body.getReader(); ;) {
    const { done, value } = await rd.read(); if (done) break
    l.push(value); n += value.length; if (n > MAX) { cortada = true; rd.cancel().catch(() => {}); break }
  }
  return { datos: Buffer.concat(l), cortada }
}

module.exports = x => {
  let v = null, enCurso = null, ultima = null
  const js = c => v.webContents.executeJavaScript(c).catch(() => {})
  const cuando = f => v.webContents.isLoading() ? v.webContents.once('did-finish-load', f) : f()
  const enviar = async o => {
    const url = fix(String(o.url || '').trim())
    let r
    try {
      if (!/^https?:\/\/./i.test(url)) throw new Error(t('Escribe una dirección http o https'))
      const method = METODOS.includes(o.method) ? o.method : 'GET', propios = encabezados(o.headers), body = /^(GET|HEAD)$/.test(method) ? '' : String(o.body || '')
      const tiene = k => Object.keys(propios).some(y => y.toLowerCase() === k.toLowerCase())
      const h = { ...propios }; for (const [k, val] of Object.entries(red.headersFor(url, x.P) || {})) if (!tiene(k)) h[k] = val // lo escrito aquí gana
      if (body && !tiene('content-type')) h['Content-Type'] = tipoDe(body)
      r = { method, url, reqHeaders: h, post: body, page: x.failed || (x.blank() ? '' : x.wc.getURL()) }
    } catch (e) { return js(`llega(${JSON.stringify({ err: e.message })})`) }
    enCurso?.abort(); const c = enCurso = new AbortController(), t0 = Date.now()
    try {
      const res = await x.sesionDe(url).fetch(url, { method: r.method, headers: r.reqHeaders, ...(r.post && { body: r.post }), credentials: 'include', cache: 'no-store', signal: c.signal })
      const { datos, cortada } = await leer(res), ct = res.headers.get('content-type') || '', mime = ct.split(';')[0].trim().toLowerCase()
      r = { ...r, status: res.status, statusText: res.statusText, ms: Date.now() - t0, resHeaders: Object.fromEntries(res.headers), mime, size: datos.length, cortada, final: res.url && res.url !== url ? res.url : '' }
      const texto = /json|text|xml|javascript|urlencoded/.test(mime) || (!mime && !datos.includes(0))
      if (texto || !datos.length) { let d; try { d = new TextDecoder(/charset\s*=\s*"?([\w-]+)/i.exec(ct)?.[1] || 'utf-8') } catch { d = new TextDecoder() } r.body = d.decode(datos) }
      else { r.binaria = true; r.body = '' }
    } catch (e) { r = { ...r, ms: Date.now() - t0, error: c.signal.aborted ? 'cancelada' : /net::\w+/.exec(`${e.message} ${e.cause?.message || ''}`)?.[0] || e.message } }
    if (enCurso !== c) return // se envió otra
    enCurso = null; ultima = r
    js(`llega(${JSON.stringify({ ...r, why: r.error === 'cancelada' ? t('Cancelada') : r.status >= 400 || r.error ? red.why(r) : '' })})`)
  }
  const op = o => {
    if (o.op === 'enviar') return enviar(o)
    if (o.op === 'cancelar') return enCurso?.abort()
    if (o.op === 'pegado') { const c = deCurl(String(o.s || '')); return c ? js(`pon(${JSON.stringify(c)})`) : x.note(t('No se entendió ese curl'), 'warn') }
    if (!ultima) return
    if (o.op === 'mock') return x.dv.aMock(ultima)
    if (o.op === 'curl') return clipboard.writeText(curl(ultima)).then(() => x.note(t('Copiada como curl'), 'ok'))
    if (o.op === 'copiar') return clipboard.writeText(ultima.body || '').then(() => x.note(t('Respuesta copiada'), 'ok'))
  }
  const show = r => { // r: una petición de Peticiones, para editarla
    const nueva = !v
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(API)); x.onEsc(v, hide)
      x.msg(v, m => {
        if (m === 'arg:api-close') return hide()
        if (!m.startsWith('arg:api:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        Promise.resolve(op(o)).catch(e => x.note(t('No se pudo: {e}', { e: e.message }), 'err'))
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const u = x.failed || (x.blank() ? '' : x.wc.getURL())
    const o = r ? { method: r.method, url: r.url, headers: Object.entries(fetchOpts(r).headers).map(([k, s]) => `${k}: ${s}`).join('\n'), body: r.post || '' }
      : nueva ? { method: 'GET', url: /^https?:/.test(u) ? u : '', headers: '', body: '' } : null // al volver a abrirla, lo que tenía
    cuando(() => js(o ? `pon(${JSON.stringify(o)})` : 'foco()'))
  }
  const hide = () => { if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  return { toggle: () => v?.getVisible() ? hide() : show(), abrir: r => show(r), views: () => [v] }
}
Object.assign(module.exports, { deCurl, encabezados, tipoDe })
