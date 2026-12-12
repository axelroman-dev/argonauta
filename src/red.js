// La red de las páginas, para los avisos y los encabezados extra.
// - webRequest de la sesión: redirecciones de la página principal y encabezados extra por host (encabezados.json).
//   Electron admite una sola función por evento y por sesión, y una sesión la comparten varias ventanas (la de
//   localhost, por ejemplo): se registra una vez y se reparte a cada ventana por webContentsId.
// - Las peticiones que fallan (con su respuesta, para «Detalles») salen del CDP de cada ventana: ver ventana.js.
const path = require('path'), { STATUS_CODES } = require('http')
const { DIR, readJson, writeJson } = require('./comun')

const sessions = new Set(), byId = new Map()

// f(tipo, detalles): 'redir' (una redirección de la página principal) o 'encabezados' (se agregaron a una petición)
const watch = (ses, id, f) => {
  byId.set(id, f)
  if (sessions.has(ses)) return
  sessions.add(ses)
  ses.webRequest.onBeforeRedirect(d => d.resourceType === 'mainFrame' && to('redir', d))
  hook(ses)
}
const unwatch = id => byId.delete(id)
const to = (k, d) => { try { byId.get(d.webContentsId)?.(k, d) } catch {} }

// Encabezados extra: ~/.config/argonauta/encabezados.json, { "localhost:8080": { "Authorization": "Bearer …" } }. Por host
// de la petición (no de la página): van a todas las que pidan a ese host, desde cualquier página. Sin "*": un token no
// debe salir hacia cualquier sitio. Se relee en cada navegación y al guardar desde los ajustes (load()).
const HEADERS = path.join(DIR, 'encabezados.json')
let extra = {}, extraJson = '{}'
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
  const hosts = Object.keys(extra)
  if (!hosts.length) return ses.webRequest.onBeforeSendHeaders(null)
  // los patrones no llevan puerto: el puerto se mira en la función
  const urls = [...new Set(hosts.map(h => `*://${h.replace(/:\d+$/, '').replace(/^\[|\]$/g, '')}/*`))]
  ses.webRequest.onBeforeSendHeaders({ urls }, (d, cb) => {
    let add; try { const u = new URL(d.url); add = extra[u.host] || extra[`${u.hostname}:${u.port || (/^(https|wss):/.test(u.protocol) ? 443 : 80)}`] || extra[u.hostname] } catch {}
    if (!add) return cb({})
    to('encabezados', d); cb({ requestHeaders: { ...d.requestHeaders, ...add } })
  })
}
const load = () => { // relee encabezados.json y, si cambió, vuelve a registrar el filtro en todas las sesiones
  const { all, err } = readJson(HEADERS); if (err) return console.error(`argonauta: ${err}`)
  const c = clean(all), j = JSON.stringify(c); if (j === extraJson) return
  extra = c; extraJson = j; for (const s of sessions) hook(s)
}
const headersFor = u => { try { const x = new URL(u); return extra[x.host] || extra[x.hostname] || null } catch { return null } }
const saveHeaders = all => { writeJson(HEADERS, clean(all), 0o600); load() } // 600: suelen llevar tokens
load()

// Para los avisos: por qué falló (500 Internal Server Error, «conexión rechazada…») y cómo se muestra la URL
const ERRS = {
  ERR_CONNECTION_REFUSED: 'conexión rechazada: ¿está corriendo?', ERR_NAME_NOT_RESOLVED: 'el host no existe',
  ERR_TIMED_OUT: 'tiempo agotado', ERR_CONNECTION_RESET: 'se cortó la conexión', ERR_EMPTY_RESPONSE: 'respuesta vacía',
  ERR_CERT_AUTHORITY_INVALID: 'certificado no válido', ERR_CONNECTION_CLOSED: 'se cerró la conexión',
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
