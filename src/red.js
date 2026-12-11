// Peticiones de la página que fallan (4xx, 5xx o sin respuesta) y redirecciones de la página principal, para los toasts.
// Salen de webRequest de la sesión: Electron admite una sola función por evento y por sesión, y una sesión la comparten
// varias ventanas (la de localhost, por ejemplo). Se registra una vez y se reparte a cada ventana por webContentsId.
const seen = new WeakSet(), byId = new Map()

// f(tipo, detalles): 'fallo' (respondió con 4xx o 5xx), 'error' (sin respuesta) o 'redir' (de la página principal)
const watch = (ses, id, f) => {
  byId.set(id, f)
  if (seen.has(ses)) return
  seen.add(ses)
  const to = (k, d) => { try { byId.get(d.webContentsId)?.(k, d) } catch {} }
  ses.webRequest.onCompleted(d => d.statusCode >= 400 && to('fallo', d))
  ses.webRequest.onErrorOccurred(d => to('error', d))
  ses.webRequest.onBeforeRedirect(d => d.resourceType === 'mainFrame' && to('redir', d))
}
const unwatch = id => byId.delete(id)

// Los errores de red más comunes, en palabras (net::ERR_CONNECTION_REFUSED → «conexión rechazada…»)
const ERRS = {
  ERR_CONNECTION_REFUSED: 'conexión rechazada: ¿está corriendo?', ERR_NAME_NOT_RESOLVED: 'el host no existe',
  ERR_TIMED_OUT: 'tiempo agotado', ERR_CONNECTION_RESET: 'se cortó la conexión', ERR_EMPTY_RESPONSE: 'respuesta vacía',
  ERR_CERT_AUTHORITY_INVALID: 'certificado no válido', ERR_CONNECTION_CLOSED: 'se cerró la conexión',
}
// (onCompleted también trae error: 'net::OK'; lo que manda es el código)
const why = d => {
  if (d.statusCode >= 400) { const t = /^HTTP\/\S+ \d+ (.+)/.exec(d.statusLine || '')?.[1]; return t ? `${d.statusCode} ${t}` : String(d.statusCode) }
  const e = String(d.error || '').replace(/^net::/, ''); return ERRS[e] || e
}
// Lo que no es un fallo para avisar: cancelada (AbortController, navegación), bloqueada por bloqueos.json o sin conexión simulada
const ignore = d => /ERR_(ABORTED|BLOCKED_BY_CLIENT|INTERNET_DISCONNECTED)$/.test(d.error || '')

// Cómo se muestra una URL: solo la ruta si es del mismo origen que la página; si no, host y ruta. Cortada a 70
const short = (u, base) => {
  try {
    const x = new URL(u), same = base && new URL(base).origin === x.origin
    const s = (same ? '' : x.host) + x.pathname + x.search
    return s.length > 70 ? s.slice(0, 69) + '…' : s
  } catch { return u.slice(0, 70) }
}

module.exports = { watch, unwatch, why, ignore, short }
