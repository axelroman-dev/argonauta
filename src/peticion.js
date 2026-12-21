// De una petición editada (bru.js) a lo que se envía: variables, lo que hereda de su colección, autenticación y cuerpo; y,
// con la respuesta, sus comprobaciones y las variables que toma de ella. No se ejecuta código de la colección: las
// expresiones son rutas (res.body.items[0].id), no JavaScript.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto')
const { t } = require('./idioma')

const FIJAS = { $guid: () => crypto.randomUUID(), $randomUUID: () => crypto.randomUUID(), $timestamp: () => String(Math.floor(Date.now() / 1000)), $isoTimestamp: () => new Date().toISOString(), $randomInt: () => String(crypto.randomInt(1000)) }
const poner = (s, vars, faltan, nivel = 0) => String(s ?? '').replace(/\{\{\s*([\w.$-]+)\s*\}\}/g, (x, k) => {
  if (Object.hasOwn(FIJAS, k)) return FIJAS[k]()
  if (!Object.hasOwn(vars, k)) { faltan.add(k); return x }
  const v = vars[k], y = typeof v === 'object' && v ? JSON.stringify(v) : String(v ?? ''); return nivel < 6 && y.includes('{{') ? poner(y, vars, faltan, nivel + 1) : y
})
const vale = l => (l || []).filter(p => p.on !== false && p.n)
const aObjeto = l => Object.fromEntries(vale(l).map(p => [p.n.replace(/^@/, ''), p.v]))
// Gana la más cercana, como en Bruno: colección < entorno < carpetas < petición < las tomadas de una respuesta
const variables = (m, c = {}, tomadas = {}) => { const de = d => (c.cadena || []).filter(x => x.donde === d).map(x => aObjeto(x.vars)); return Object.assign({}, c.env, ...de('coleccion'), aObjeto(c.entorno), ...de('carpeta'), aObjeto(m.vars), tomadas) }

const tipoDe = s => { // el Content-Type de un cuerpo de texto sin decir cuál
  try { JSON.parse(s); return 'application/json' } catch {}
  return /^\s*</.test(s) ? 'application/xml' : /^[\w.%+[\]-]+=[^\s]*$/.test(s) ? 'application/x-www-form-urlencoded' : 'text/plain; charset=utf-8'
}
const CT = { json: 'application/json', xml: 'application/xml', sparql: 'application/sparql-query', graphql: 'application/json' }

// -> { method, url, headers, body: texto o Buffer, texto: lo que se muestra, faltan: [variables sin valor] }
const armar = async (m, c = {}, tomadas = {}, extra = () => null) => {
  const faltan = new Set(), vars = variables(m, c, tomadas), p = s => poner(s, vars, faltan)
  let url = p(m.url).trim()
  for (const x of vale(m.path)) if (x.v) url = url.replace(new RegExp(`(/):${x.n.replace(/[^\w-]/g, '\\$&')}(?=[/?#]|$)`, 'g'), (y, a) => a + encodeURIComponent(p(x.v)))
  if (faltan.size) throw new Error(t('Falta el valor de {v}: ponlo en el entorno o en las variables', { v: [...faltan].join(', ') }))
  const h = {}, pon = (k, v) => { k = p(k).trim(); v = p(v); if (!/^[!#$%&'*+.^_`|~\w-]+$/.test(k) || /[\r\n\0]/.test(v)) throw new Error(t('Este encabezado no vale: {k}', { k: k.slice(0, 60) })); const y = Object.keys(h).find(z => z.toLowerCase() === k.toLowerCase()); if (y) delete h[y]; h[k] = v }
  for (const n of c.cadena || []) for (const x of vale(n.headers)) pon(x.n, x.v)
  for (const x of vale(m.headers)) pon(x.n, x.v)
  const tiene = k => Object.keys(h).some(y => y.toLowerCase() === k)

  let modo = m.auth, d = m.datosAuth; if (modo === 'inherit') { const n = (c.cadena || []).findLast(x => x.auth !== 'inherit'); modo = n?.auth || 'none'; d = n?.datosAuth }
  const a = d?.[modo] || {}
  if (modo === 'bearer') { if (!tiene('authorization') && a.token) pon('Authorization', 'Bearer ' + a.token) }
  else if (modo === 'basic') { if (!tiene('authorization')) h.Authorization = 'Basic ' + Buffer.from(`${p(a.username)}:${p(a.password)}`).toString('base64') }
  else if (modo === 'apikey') { if (a.placement === 'queryparams') { const [b, frag] = url.split(/(?=#)/); url = b + (b.includes('?') ? '&' : '?') + encodeURIComponent(p(a.key)) + '=' + encodeURIComponent(p(a.value)) + (frag || '') } else if (a.key) pon(a.key, a.value) }
  else if (modo !== 'none') throw new Error(t('argonauta no admite todavía la autenticación «{m}»', { m: modo }))

  let body = '', texto = ''
  if (!/^(GET|HEAD)$/.test(m.method)) {
    if (m.cuerpo === 'formUrlEncoded') { body = new URLSearchParams(vale(m.form).map(x => [p(x.n), p(x.v)])).toString(); if (!tiene('content-type')) h['Content-Type'] = 'application/x-www-form-urlencoded' }
    else if (m.cuerpo === 'multipartForm') {
      const f = new FormData()
      for (const x of vale(m.multi)) {
        const y = /^@file\((.*?)\)(?:\s*@contentType\((.*?)\))?\s*$/.exec(x.v); if (!y) { f.append(p(x.n), p(x.v)); continue }
        for (const r of y[1].split('|').filter(Boolean)) f.append(p(x.n), new Blob([archivoDe(c.dir, p(r))], { type: y[2] || '' }), path.basename(p(r)))
      }
      const q = new Request('http://x/', { method: 'POST', body: f }); body = Buffer.from(await q.arrayBuffer()); for (const k of Object.keys(h)) if (/^content-type$/i.test(k)) delete h[k]
      h['Content-Type'] = q.headers.get('content-type'); texto = t('(formulario con archivos)')
    } else if (m.cuerpo === 'graphql') {
      let v = {}; const s = p(m.textos.gqlvars || '').trim(); if (s) try { v = JSON.parse(s) } catch (e) { throw new Error(t('Las variables de GraphQL no son JSON: {e}', { e: e.message })) }
      body = JSON.stringify({ query: p(m.textos.graphql || ''), variables: v })
    } else if (m.cuerpo === 'file') {
      const y = /^@file\((.*?)\)(?:\s*@contentType\((.*?)\))?\s*$/.exec(vale(m.file)[0]?.v || ''); if (!y?.[1]) throw new Error(t('Elige el archivo que se envía')); body = archivoDe(c.dir, p(y[1])); texto = `(${path.basename(p(y[1]))})`
      if (!tiene('content-type')) h['Content-Type'] = p(y[2] || '') || 'application/octet-stream'
    } else if (m.cuerpo !== 'none') { if (!(m.cuerpo in { json: 1, text: 1, xml: 1, sparql: 1 })) throw new Error(t('argonauta no admite todavía el cuerpo «{m}»', { m: m.cuerpo })); body = p(m.textos[m.cuerpo] || '') }
    if (body.length && !tiene('content-type') && !h['Content-Type']) h['Content-Type'] = CT[m.cuerpo] || tipoDe(body)
  }
  for (const [k, v] of Object.entries(extra(url) || {})) if (!tiene(k.toLowerCase())) h[k] = v // encabezados.json: lo de la petición gana
  return { method: m.method, url, headers: h, body, texto: texto || String(body), faltan: [...faltan] }
}
const archivoDe = (dir, f) => { // solo de la carpeta de la colección: una clonada no debe poder enviar otros archivos tuyos
  if (!dir) throw new Error(t('Para enviar un archivo, guarda la petición en una colección'))
  const raiz = fs.realpathSync(dir); let r; try { r = fs.realpathSync(path.resolve(dir, f)) } catch { throw new Error(t('No existe el archivo {f}', { f })) }
  const rel = path.relative(raiz, r); if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(t('{f} está fuera de la carpeta de la colección: cópialo adentro para enviarlo', { f }))
  return fs.readFileSync(r)
}

// res.status, res.body.items[0].id, res.headers['x-id'], res.responseTime (también con $ delante); undefined si no está
const tomar = (expr, r) => {
  const s = String(expr).trim().replace(/^\$/, ''), m = /^res(?=$|[.[])/.exec(s); if (!m) return undefined
  let v = r, i = 3; const re = /\.([\w$-]+)|\[(\d+)\]|\[(["'])(.*?)\3\]/y
  while (i < s.length) { re.lastIndex = i; const x = re.exec(s); if (!x) return undefined; const k = x[1] ?? x[2] ?? x[4]; v = v === r.headers ? v[k.toLowerCase()] : v !== null && v !== undefined && Object.hasOwn(Object(v), k) ? v[k] : k === 'length' && v?.length !== undefined ? v.length : undefined; i = re.lastIndex }
  return v
}
const respuesta = r => { let body = r.body; try { body = JSON.parse(r.body) } catch {} return { status: r.status, statusText: r.statusText, responseTime: r.ms, headers: Object.fromEntries(Object.entries(r.resHeaders || {}).map(([k, v]) => [k.toLowerCase(), v])), body } }
const lit = s => { const x = s.trim(); if (/^(["']).*\1$/s.test(x)) return x.slice(1, -1); try { return JSON.parse(x) } catch { return x } }
const num = (a, b, f) => typeof a !== 'object' && a !== '' && !isNaN(a) && !isNaN(b) && f(+a, +b), str = v => typeof v === 'string' ? v : JSON.stringify(v) ?? ''
const mismo = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b)
const OPS = {
  eq: (a, b) => mismo(a, b), neq: (a, b) => !mismo(a, b), gt: (a, b) => num(a, b, (x, y) => x > y), gte: (a, b) => num(a, b, (x, y) => x >= y), lt: (a, b) => num(a, b, (x, y) => x < y), lte: (a, b) => num(a, b, (x, y) => x <= y),
  in: (a, b, s) => s.replace(/^\[|\]$/g, '').split(',').some(x => mismo(a, lit(x))), notIn: (a, b, s) => !OPS.in(a, b, s), between: (a, b, s) => { const [x, y] = s.split(','); return num(a, x, (n, m) => n >= m) && num(a, y, (n, m) => n <= m) },
  contains: (a, b) => Array.isArray(a) ? a.some(x => mismo(x, b)) : a !== undefined && str(a).includes(str(b)), notContains: (a, b) => !OPS.contains(a, b), length: (a, b) => a?.length === +b,
  startsWith: (a, b) => a !== undefined && str(a).startsWith(str(b)), endsWith: (a, b) => a !== undefined && str(a).endsWith(str(b)),
  matches: (a, b, s) => regex(a, s), notMatches: (a, b, s) => !regex(a, s),
}
const regex = (a, s) => { const m = /^\/(.*)\/([a-z]*)$/s.exec(s); return vm.runInNewContext('new RegExp(p, f).test(s)', { p: m ? m[1] : s, f: m ? m[2] : '', s: a === undefined ? '' : str(a) }, { timeout: 300 }) } // una regex que se atasca no detiene al navegador
const SOLOS = { isEmpty: v => v === '' || v === null || v === undefined || (typeof v === 'object' && !Object.keys(v).length), isNotEmpty: v => !SOLOS.isEmpty(v), isNull: v => v === null, isUndefined: v => v === undefined, isDefined: v => v !== undefined, isTruthy: v => !!v, isFalsy: v => !v,
  isJson: v => typeof v === 'object' && v !== null, isNumber: v => typeof v === 'number', isString: v => typeof v === 'string', isBoolean: v => typeof v === 'boolean', isArray: v => Array.isArray(v) }
const comprobar = (m, r, vars = {}) => { // -> [{ n, ok, hay }]
  const res = respuesta(r)
  return vale(m.asserts).map(({ n, v }) => {
    const hay = tomar(n, res), s = poner(v, vars, new Set()).trim(), [, op, resto] = /^(\S*)\s*([\s\S]*)$/.exec(s)
    try { return { n: `${n}: ${v}`, ok: Object.hasOwn(SOLOS, op) && !resto ? SOLOS[op](hay) : Object.hasOwn(OPS, op) && resto ? OPS[op](hay, lit(resto), resto) : mismo(hay, lit(s)), hay: str(hay).slice(0, 200) || String(hay) } }
    catch (e) { return { n: `${n}: ${v}`, ok: false, hay: e.message } }
  })
}
const tomadas = (m, r) => { const res = respuesta(r); return Object.fromEntries(vale(m.post).map(p => [p.n.replace(/^@/, ''), tomar(p.v, res)]).filter(([, v]) => v !== undefined)) }

module.exports = { armar, comprobar, tomadas, tomar, poner, variables, tipoDe }
