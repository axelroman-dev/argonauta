// El formato YAML de Bruno (OpenCollection: opencollection.yml, folder.yml, una petición por .yml), con las mismas funciones que
// bru.js y el mismo modelo de petición. Al guardar cambia solo las claves editadas (yaml.poner): scripts, ajustes, ejemplos y
// comentarios quedan como estaban. En cada par, o es el original: guarda lo que argonauta no edita (description, type…).
const Y = require('./yaml'), { vacio, AUTH } = require('./bru')

const ORDEN = { '': ['opencollection', 'info', 'config', 'http', 'graphql', 'request', 'runtime', 'settings', 'examples', 'docs', 'bundled', 'extensions'], info: ['name', 'type', 'seq', 'tags'], http: ['method', 'url', 'headers', 'params', 'body', 'auth'], graphql: ['method', 'url', 'headers', 'params', 'body', 'auth'],
  request: ['headers', 'auth', 'variables', 'actions', 'scripts', 'settings'], runtime: ['variables', 'scripts', 'assertions', 'actions'] }
const str = v => v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v), lis = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [], obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}
const dato = v => v && typeof v === 'object' && !Array.isArray(v) && 'type' in v && 'data' in v ? str(v.data) : str(v) // { type: number, data: '5' }
const par = (n, v, o) => ({ n: str(n), v, on: o.disabled !== true, o }), pares = l => lis(l).map(o => par(o.name, dato(o.value), o))
const quita = (o, ...k) => Object.fromEntries(Object.entries(o || {}).filter(([x]) => !k.includes(x)))
const conValor = p => { const o = p.o || {}; return { name: p.n, ...o, value: o.value !== undefined && dato(o.value) === p.v ? o.value : obj(o.value).data !== undefined ? { ...o.value, data: p.v } : p.v } } // sin tocarlo, como estaba
const fin = (p, o) => ({ ...quita(o, 'disabled'), name: p.n, ...(p.on === false && { disabled: true }) })
const dePares = l => l.filter(p => p.n).map(p => fin(p, conValor(p)))

const TIPOS = { json: 'json', text: 'text', xml: 'xml', sparql: 'sparql', 'form-urlencoded': 'formUrlEncoded', 'multipart-form': 'multipartForm', file: 'file' }
const cuerpoDe = (m, b) => {
  if (Array.isArray(b)) b = (lis(b).find(x => x.selected) || lis(b)[0])?.body // variantes con nombre: la elegida
  if (!b) return; m.cuerpo = TIPOS[b.type] || str(b.type) || 'none'
  if (['json', 'text', 'xml', 'sparql'].includes(m.cuerpo)) m.textos[m.cuerpo] = str(b.data)
  else if (m.cuerpo === 'formUrlEncoded') m.form = pares(b.data)
  else if (m.cuerpo === 'multipartForm') m.multi = lis(b.data).map(o => par(o.name, o.type === 'file' ? `@file(${[].concat(o.value ?? []).map(str).join('|')})${o.contentType ? ` @contentType(${o.contentType})` : ''}` : dato(o.value), o))
  else if (m.cuerpo === 'file') m.file = lis(b.data).map(o => ({ n: 'file', v: `@file(${str(o.filePath)})${o.contentType ? ` @contentType(${o.contentType})` : ''}`, on: o.selected === true, o }))
}
const ARCH = /^@file\((.*?)\)(?:\s*@contentType\((.*?)\))?\s*$/
const aCuerpo = (m, antes) => {
  const t = Object.keys(TIPOS).find(k => TIPOS[k] === m.cuerpo); if (!t) return m.cuerpo === 'none' ? undefined : antes
  const de = { formUrlEncoded: () => dePares(m.form), file: () => m.file.filter(p => p.v).map(p => { const x = ARCH.exec(p.v); return { ...p.o, filePath: x ? x[1] : p.v, contentType: x?.[2] || '', selected: p.on !== false } }),
    multipartForm: () => m.multi.filter(p => p.n).map(p => { const x = ARCH.exec(p.v), o = fin(p, x ? { name: p.n, ...quita(p.o, 'contentType'), type: 'file', value: x[1].split('|').filter(Boolean), ...(x[2] && { contentType: x[2] }) } : { ...conValor({ ...p, o: p.o?.type === 'file' ? {} : p.o }), type: 'text' }); const { name, type, value, ...y } = o; return { name, type, value, ...y } }) }[m.cuerpo]
  return { ...(antes?.type === t && antes), type: t, data: de ? de() : m.textos[m.cuerpo] || '' }
}
const deAuth = (m, a, falta) => {
  if (!a) return m.auth = falta; if (typeof a === 'string') return m.auth = a
  m.auth = str(a.type) || falta; if (AUTH[m.auth]) m.datosAuth[m.auth] = Object.fromEntries(AUTH[m.auth].map(k => [k, k === 'placement' ? (a.placement === 'query' ? 'queryparams' : 'header') : str(a[k])]))
}
const aAuth = (m, antes) => {
  if (m.auth === 'none') return undefined; if (m.auth === 'inherit') return 'inherit'; if (!AUTH[m.auth]) return antes
  const d = m.datosAuth[m.auth] || {}; return { ...(antes?.type === m.auth && antes), type: m.auth, ...Object.fromEntries(AUTH[m.auth].map(k => [k, k === 'placement' ? (d.placement === 'queryparams' ? 'query' : 'header') : d[k] || ''])) }
}
const SOLOS = /^is[A-Z]\w+$/, OPS = /^(eq|neq|gte?|lte?|in|notIn|contains|notContains|length|matches|notMatches|startsWith|endsWith|between)$/
const deTomar = l => lis(l).filter(a => a.type === 'set-variable' && a.phase === 'after-response').map(o => par(o.variable?.name, str(o.selector?.expression), o))
const aTomar = (l, antes) => [...lis(antes).filter(a => !(a.type === 'set-variable' && a.phase === 'after-response')), ...l.filter(p => p.n).map(p => ({ type: 'set-variable', phase: 'after-response', ...quita(p.o, 'disabled'), selector: { expression: '', method: 'jsonq', ...p.o?.selector, expression: p.v }, variable: { name: '', scope: 'runtime', ...p.o?.variable, name: p.n }, ...(p.on === false && { disabled: true }) }))]
const notas = d => typeof d === 'string' ? d : str(obj(d).content)

const leer = s => {
  const y = s.trim() ? Y.leer(s) : { info: { type: 'folder' } }, m = vacio(); if (!y || typeof y !== 'object' || Array.isArray(y)) throw new Error('YAML')
  const i = obj(y.info); m.nombre = str(i.name); m.seq = +i.seq || 1; m.sinOrden = !+i.seq; m.docs = notas(y.docs); m.tipo = str(i.type || y.type)
  if ('opencollection' in y || m.tipo === 'folder') { m.method = ''; m.tipo = 'folder'; const r = obj(y.request); m.headers = pares(r.headers); m.vars = pares(r.variables); m.post = deTomar(r.actions); deAuth(m, r.auth, 'inherit'); return m }
  const h = obj(m.tipo === 'graphql' ? y.graphql : y.http), r = obj(y.runtime)
  m.method = (str(h.method) || 'GET').toUpperCase(); m.url = str(h.url); m.headers = pares(h.headers); const p = pares(h.params); m.params = p.filter(x => x.o.type !== 'path'); m.path = p.filter(x => x.o.type === 'path'); deAuth(m, h.auth || r.auth, 'none')
  if (m.tipo === 'graphql') { m.cuerpo = 'graphql'; const b = obj(h.body); m.textos.graphql = str(b.query); m.textos.gqlvars = str(b.variables) } else cuerpoDe(m, h.body)
  m.vars = pares(r.variables); m.post = deTomar(r.actions); m.asserts = lis(r.assertions).map(o => par(o.expression, [str(o.operator) || 'eq', SOLOS.test(o.operator) ? '' : str(o.value)].filter(Boolean).join(' '), o))
  return m
}
const sinEjecutar = s => { const y = obj(Y.leer(s)); return lis((y.runtime || y.request)?.scripts).filter(x => str(x.code).trim()).map(x => str(x.type)) }

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const SETTINGS = { encodeUrl: true, timeout: 0, followRedirects: true, maxRedirects: 5, forwardAuthorizationHeader: true } // los que pone Bruno
const escribir = (m, viejo = '') => {
  const raiz = !m.method, gq = !raiz && m.cuerpo === 'graphql', B = raiz ? 'request' : gq ? 'graphql' : 'http', nuevo = !viejo.trim(); let s = viejo
  if (nuevo) s = Y.escribir(raiz ? { info: { name: m.nombre, type: 'folder' } } : { info: { name: m.nombre, type: gq ? 'graphql' : 'http', seq: m.seq }, [B]: { method: m.method, url: m.url }, settings: SETTINGS })
  let y = Y.leer(s); const pon = (r, v) => { s = Y.poner(s, r, v, ORDEN) }, no = l => l.length ? l : undefined
  if (!raiz) { const de = gq ? 'http' : 'graphql'; if (y[de] && !y[B]) { const o = quita(y[de], 'body'); pon([de], undefined); pon([B], o); pon(['info', 'type'], B); y = Y.leer(s) } }
  const a = leer(s), h = obj(y[B]), r = obj(y.runtime)
  if (m.nombre && a.nombre !== m.nombre) pon(['info', 'name'], m.nombre); if (a.seq !== m.seq) pon(['info', 'seq'], m.seq)
  if (!raiz) {
    if (a.method !== m.method) pon([B, 'method'], m.method); if (a.url !== m.url) pon([B, 'url'], m.url)
    if (!igual([a.params, a.path], [m.params, m.path])) pon([B, 'params'], no([...m.params.map(p => ['query', p]), ...m.path.map(p => ['path', p])].filter(([, p]) => p.n).map(([k, p]) => { const { name, value, type, ...o } = fin(p, conValor(p)); return { name, value, type: k, ...o } })))
    if (gq ? !igual([a.textos.graphql || '', a.textos.gqlvars || ''], [m.textos.graphql || '', m.textos.gqlvars || '']) : !igual([a.cuerpo, a.textos[a.cuerpo], a.form, a.multi, a.file], [m.cuerpo, m.textos[m.cuerpo], ...['formUrlEncoded', 'multipartForm', 'file'].map((k, i) => { const l = ['form', 'multi', 'file'][i]; return m.cuerpo === k ? m[l] : [] })])) {
      if (Array.isArray(h.body)) throw new Error('body: [ … ]')
      pon([B, 'body'], gq ? { ...obj(h.body), query: m.textos.graphql || '', ...(m.textos.gqlvars ? { variables: m.textos.gqlvars } : { variables: undefined }) } : aCuerpo(m, h.body))
    }
    if (!igual(a.asserts, m.asserts)) pon(['runtime', 'assertions'], no(m.asserts.filter(p => p.n).map(p => { const [, op, v] = /^\s*(\S*)\s*([\s\S]*)$/.exec(p.v), solo = SOLOS.test(op) && !v.trim(), con = OPS.test(op), o = { expression: p.n, ...quita(p.o, 'disabled', 'value', 'expression', 'operator'), operator: solo || con ? op : 'eq', ...(!solo && { value: con ? v.trim() : p.v.trim() }), ...(p.on === false && { disabled: true }) }; return o })))
  }
  if (!igual(a.headers, m.headers)) pon([B, 'headers'], no(dePares(m.headers)))
  if (a.auth !== m.auth || !igual(a.datosAuth[m.auth], m.datosAuth[m.auth])) { if (raiz && m.auth === 'inherit' && 'opencollection' in y) pon([B, 'auth'], undefined); else pon([B, 'auth'], aAuth(m, h.auth || r.auth)); if (r.auth) pon(['runtime', 'auth'], undefined) }
  const V = raiz ? 'request' : 'runtime'
  if (!igual(a.vars, m.vars)) pon([V, 'variables'], no(dePares(m.vars))); if (!igual(a.post, m.post)) pon([V, 'actions'], no(aTomar(m.post, obj(y[V]).actions)))
  if (a.docs !== m.docs) pon(['docs'], !m.docs ? undefined : raiz || typeof y.docs === 'object' && y.docs ? { type: 'text/markdown', ...obj(y.docs), content: m.docs } : m.docs)
  const b = leer(s); if (b.url !== m.url || b.method !== m.method || b.auth !== m.auth || (!raiz && b.cuerpo !== m.cuerpo) || (b.textos[m.cuerpo] || '') !== (m.textos[m.cuerpo] || '')) throw new Error('YAML') // nunca dejar en el disco algo distinto de lo que se ve
  return s
}
const renombrar = (s, n) => Y.poner(s, ['info', 'name'], n, ORDEN)

const leerEntorno = s => lis(obj(s.trim() ? Y.leer(s) : {}).variables).map(o => ({ ...par(o.name, o.secret === true ? '' : dato(o.value), o), ...(o.secret === true && { secreta: true }) }))
const extiende = s => str(obj(s.trim() ? Y.leer(s) : {}).extends)
const escribirEntorno = (l, viejo = '', nombre = '') => {
  const v = l.filter(p => p.n).map(p => p.secreta ? { secret: true, ...fin(p, quita(p.o, 'value')) } : fin(p, conValor({ ...p, o: p.o?.secret ? quita(p.o, 'secret', 'type') : p.o })))
  return viejo.trim() ? Y.poner(viejo, ['variables'], v.length ? v : undefined, { '': ['name', 'extends', 'color', 'variables', 'externalSecrets'] }) : Y.escribir({ name: nombre, ...(v.length && { variables: v }) })
}
const nuevaColeccion = n => Y.escribir({ opencollection: '1.0.0', info: { name: n }, bundled: false, extensions: { bruno: { ignore: ['node_modules', '.git'] } } })

module.exports = { ext: '.yml', marca: 'opencollection.yml', raiz: 'opencollection.yml', carpeta: 'folder.yml', leer, escribir, sinEjecutar, renombrar, leerEntorno, escribirEntorno, extiende, nuevaColeccion, nombreDe: s => str(obj(Y.leer(s).info).name), nuevaCarpeta: n => Y.escribir({ info: { name: n, type: 'folder' } }) }
