// La red de las páginas, para los avisos y los encabezados extra.
// - webRequest de la sesión: redirecciones de la página principal y encabezados extra por host (encabezados.json).
//   Electron admite una sola función por evento y por sesión, y una sesión la comparten varias ventanas (la de
//   localhost, por ejemplo): se registra una vez y se reparte a cada ventana por webContentsId.
// - Las peticiones que fallan (con su respuesta, para «Detalles») salen del CDP de cada ventana: ver ventana.js.
const path = require('path'), { STATUS_CODES } = require('http')
const { t } = require('./idioma')
const { datos, readJson, writeJson } = require('./comun')

const sessions = new Map(), byId = new Map() // sesión -> su perfil ('' el principal)

// f(tipo, detalles): 'redir' (una redirección de la página principal), 'nada' (la página respondió 204 o 205) o 'encabezados' (se agregaron a una petición)
const watch = (ses, id, f, perfil = '') => {
  byId.set(id, f)
  if (sessions.has(ses)) return
  sessions.set(ses, perfil); load(perfil)
  ses.webRequest.onBeforeRedirect(d => d.resourceType === 'mainFrame' && to('redir', d))
  // Un 204 o un 205 no cambian la página: sin avisar, parece que no pasó nada. Al empezar la respuesta y no
  // en onCompleted: Chromium corta la petición al ver el 204, y a veces ese evento no llegaba
  ses.webRequest.onResponseStarted({ urls: ['<all_urls>'], types: ['mainFrame'] }, d => (d.statusCode === 204 || d.statusCode === 205) && to('nada', d))
  hook(ses)
}
const unwatch = id => byId.delete(id)
const to = (k, d) => { try { byId.get(d.webContentsId)?.(k, d) } catch {} }

// Encabezados extra: ~/.config/argonauta/encabezados.json, { "localhost:8080": { "Authorization": "Bearer …" } }. Por host
// de la petición (no de la página): van a todas las que pidan a ese host, desde cualquier página. Sin "*": un token no
// debe salir hacia cualquier sitio. Se relee en cada navegación y al guardar desde los ajustes (load()). Cada perfil
// tiene los suyos (en su carpeta de datos), y van a las sesiones de ese perfil.
const HEADERS = p => path.join(datos(p), 'encabezados.json')
const extras = new Map() // perfil -> { extra, json }
const extraOf = p => extras.get(p)?.extra || {}
const clean = all => { // { host: { nombre: valor } }, solo con textos y sin vacíos
  const out = {}
  for (const [h, o] of Object.entries(all || {})) {
    if (!h || h === '*' || !o || typeof o !== 'object' || Array.isArray(o)) continue
    const l = Object.entries(o).filter(([k, v]) => /^[!#$%&'*+.^_`|~\w-]+$/.test(k) && typeof v === 'string')
    if (l.length) out[h.trim().toLowerCase()] = Object.fromEntries(l)
  }
  return out
}
const hook = ses => {
  const extra = extraOf(sessions.get(ses) || ''), hosts = Object.keys(extra)
  if (!hosts.length) return ses.webRequest.onBeforeSendHeaders(null)
  // los patrones no llevan puerto: el puerto se mira en la función
  const urls = [...new Set(hosts.map(h => `*://${h.replace(/:\d+$/, '').replace(/^\[|\]$/g, '')}/*`))]
  ses.webRequest.onBeforeSendHeaders({ urls }, (d, cb) => {
    let add; try { const u = new URL(d.url); add = extra[u.host] || extra[`${u.hostname}:${u.port || (/^(https|wss):/.test(u.protocol) ? 443 : 80)}`] || extra[u.hostname] } catch {}
    if (!add) return cb({})
    to('encabezados', d); cb({ requestHeaders: { ...d.requestHeaders, ...add } })
  })
}
// Relee encabezados.json del perfil (o de todos los que tienen sesiones, sin perfil) y, si cambió, vuelve a registrar
// el filtro en sus sesiones
const load = p => {
  if (p === undefined) return [...new Set(['', ...sessions.values()])].forEach(load)
  const { all, err } = readJson(HEADERS(p)); if (err) return console.error(`argonauta: ${err}`)
  const c = clean(all), j = JSON.stringify(c); if (j === (extras.get(p)?.json ?? '{}')) return
  extras.set(p, { extra: c, json: j }); for (const [s, q] of sessions) if (q === p) hook(s)
}
// Los de ese host en el perfil; sin perfil, los de todos (para ocultarlos en el reporte: mejor de más)
const headersFor = (u, p) => {
  try {
    const x = new URL(u), of = e => e[x.host] || e[x.hostname]
    if (p !== undefined) return of(extraOf(p)) || null
    const all = Object.assign({}, ...[...extras.values()].map(e => of(e.extra) || {})); return Object.keys(all).length ? all : null
  } catch { return null }
}
const saveHeaders = (all, p = '') => { writeJson(HEADERS(p), clean(all), 0o600); load(p) } // 600: suelen llevar tokens
load('')

// Para los avisos: por qué falló (500 Internal Server Error, «conexión rechazada…») y cómo se muestra la URL
const ERRS = {
  ERR_CONNECTION_REFUSED: t('conexión rechazada: ¿está corriendo?'), ERR_NAME_NOT_RESOLVED: t('el host no existe'),
  ERR_TIMED_OUT: t('tiempo agotado'), ERR_CONNECTION_RESET: t('se cortó la conexión'), ERR_EMPTY_RESPONSE: t('respuesta vacía'),
  ERR_CERT_AUTHORITY_INVALID: t('certificado no válido'), ERR_CONNECTION_CLOSED: t('se cerró la conexión'),
}
const why = r => { // r: { status, statusText, error } (de CDP)
  if (r.status >= 400) return `${r.status} ${r.statusText || STATUS_CODES[r.status] || ''}`.trim()
  const e = String(r.error || '').replace(/^net::/, ''); return ERRS[e] || e
}
// Lo que no es un fallo para avisar: cancelada (AbortController, navegación), bloqueada por bloqueos.json o sin conexión simulada
const ignore = e => /ERR_(ABORTED|BLOCKED_BY_CLIENT|INTERNET_DISCONNECTED)$/.test(e || '')
// Solo la ruta si es del mismo origen que la página; si no, host y ruta. Cortada a 70
const short = (u, base) => {
  try {
    const x = new URL(u), same = base && new URL(base).origin === x.origin
    const s = (same ? '' : x.host) + x.pathname + x.search
    return s.length > 70 ? s.slice(0, 69) + '…' : s
  } catch { return u.slice(0, 70) }
}

module.exports = { watch, unwatch, why, ignore, short, HEADERS, load, headersFor, saveHeaders }
