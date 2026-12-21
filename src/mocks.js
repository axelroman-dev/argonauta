// Mocks de API: ~/.config/argonauta/mocks.json, { "host:puerto": [{ ruta, metodo, estado, json | texto, encabezados, retraso, activo }] }.
// Con real: true no hay respuesta falsa: la petición va al servidor, retraso ms más tarde (una ruta lenta).
// Se relee en cada navegación; las peticiones que coinciden se responden por CDP (Fetch) sin llegar al servidor.
const fs = require('fs'), path = require('path')
const { readJson, writeJson, porPerfil } = require('./comun')

const datos = dir => { // de un perfil (porPerfil): mocks.json en su carpeta
const MOCKS = path.join(dir, 'mocks.json')
const mocksFor = u => { // las reglas activas para la página u, con la URL completa en r.url
  if (!/^https?:/.test(u)) return []
  let all = {}
  try { all = JSON.parse(fs.readFileSync(MOCKS, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') console.error(`argonauta: ${MOCKS}: ${e.message}`) }
  const { host, hostname, origin } = new URL(u), l = all?.[host] || all?.[hostname]
  return (Array.isArray(l) ? l : []).filter(r => r && typeof r.ruta === 'string' && r.activo !== false)
    .map(r => ({ ...r, url: /^[a-z]+:\/\//i.test(r.ruta) ? r.ruta : origin + (r.ruta.startsWith('/') ? '' : '/') + r.ruta }))
}

const saveMocks = all => writeJson(MOCKS, all)
const agregar = (host, regla) => { // primero (gana la primera que coincide), en reemplazo de la que ya había para lo mismo
  const { all, err } = readJson(MOCKS); if (err) throw new Error(err)
  const l = Array.isArray(all[host]) ? all[host] : []
  saveMocks({ ...all, [host]: [regla, ...l.filter(r => !(r?.ruta === regla.ruta && String(r.metodo || '').toUpperCase() === regla.metodo))] })
}
return { MOCKS, mocksFor, saveMocks, agregar }
}

const reEsc = s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
const mockHit = (r, url, method) => (!r.metodo || method === 'OPTIONS' || String(r.metodo).toUpperCase() === method) && // * = cualquier cosa
  new RegExp('^' + r.url.split('*').map(reEsc).join('.*') + (r.url.includes('?') ? '$' : '([?#].*)?$')).test(url)
const mockPattern = r => r.url.replace(/\*[\s\S]*$/, '').replace(/[?\\]/g, '\\$&') + '*' // patrón amplio para Fetch.enable

// La respuesta falsa de la regla r a la petición q (o al preflight de CORS), para Fetch.fulfillRequest; base: el origen de la página
const fulfill = (r, q, base) => {
  const h = Object.fromEntries(Object.entries(q.headers).map(([k, v]) => [k.toLowerCase(), v]))
  const cors = { 'Access-Control-Allow-Origin': h.origin || base, 'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS', 'Access-Control-Allow-Headers': h['access-control-request-headers'] || '*' }
  const pre = q.method === 'OPTIONS', json = r.json !== undefined
  const head = pre ? cors : { 'Content-Type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', ...cors, ...r.encabezados }
  const body = pre ? '' : json ? JSON.stringify(r.json) : String(r.texto ?? '')
  return {
    delay: pre ? 0 : +r.retraso || 0,
    params: { responseCode: pre ? 204 : +r.estado || 200, body: Buffer.from(body).toString('base64'),
      responseHeaders: Object.entries(head).map(([name, value]) => ({ name, value: String(value) })) },
  }
}

// La regla que repite una respuesta que ya llegó (r, de problemas.js o api.js) en las páginas de ese origen. Con query, solo
// para esa query: otra puede responder distinto
const deRespuesta = (r, origen) => {
  const u = new URL(r.url), ruta = (u.origin === origen ? '' : u.origin) + u.pathname + u.search
  const regla = { ruta, metodo: String(r.method || 'GET').toUpperCase(), estado: r.status }, tipo = r.mime || '', s = r.body || ''
  try {
    let exacto = true // un número que JavaScript redondearía: va como texto
    const v = JSON.parse(s, (k, x, c) => { if (typeof x === 'number' && c?.source && Number.isInteger(x) && !Number.isSafeInteger(x)) exacto = false; return x })
    if (exacto && (!tipo || /json/.test(tipo))) return { ...regla, json: v }
  } catch {}
  const ct = Object.entries(r.resHeaders || {}).find(([k]) => k.toLowerCase() === 'content-type')?.[1] || tipo
  return { ...regla, texto: s, ...(ct && { encabezados: { 'Content-Type': ct.replace(/charset=[^;]*/i, 'charset=utf-8') } }) } // se responde en UTF-8
}

module.exports = { ...porPerfil(datos), mockHit, mockPattern, fulfill, deRespuesta }
