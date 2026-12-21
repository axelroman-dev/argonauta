// El formato .bru de Bruno (https://docs.usebruno.com/bru-lang/overview), para que una colección se pueda abrir en los dos:
// bloques `nombre { … }` con pares o con texto, y `nombre [ … ]` con una lista. Sin efectos.
// Al guardar solo se reescribe el bloque que cambió: los demás (también los que argonauta no usa: scripts, tests,
// oauth2…) quedan tal como estaban, con sus comentarios y su orden. Así el diff en git es lo que se editó.

const partir = s => { // -> [{ n, abre, raw: las líneas de adentro }] ; lo que haya entre bloques se conserva en `suelto`
  const out = []; let b = null, triple = false
  for (const l of String(s).replace(/^\ufeff/, '').split(/\r?\n/)) {
    if (!b) { const m = /^([\w:-]+)\s*([{[])\s*$/.exec(l); if (m) b = { n: m[1], abre: m[2], raw: [] }; else if (l.trim()) out.push({ n: '', suelto: l }); continue }
    if (!triple && l === (b.abre === '{' ? '}' : ']')) { out.push(b); b = null; continue }
    if (/^(?!body|script|tests|docs)/.test(b.n) && (l.split("'''").length - 1) % 2) triple = !triple // un valor de varias líneas
    b.raw.push(l)
  }
  if (b) throw new Error(`«${b.n}»: ${b.abre === '{' ? '}' : ']'}`)
  return out
}
const unir = bs => bs.map(b => b.n ? `${b.n} ${b.abre}\n${b.raw.map(l => l + '\n').join('')}${b.abre === '{' ? '}' : ']'}\n` : b.suelto + '\n').join('\n')

const texto = raw => { // un bloque de texto: sin los 2 espacios de sangría
  const l = raw.map(x => x.replace(/^ {1,2}/, '')); while (l.length && !l[0].trim()) l.shift(); while (l.length && !l.at(-1).trim()) l.pop(); return l.join('\n')
}
const deTexto = s => String(s).replace(/\r\n/g, '\n').split('\n').map(l => l ? '  ' + l : '')
const pares = (raw, libre) => { // [{ n, v, on, antes? }]; antes: sus anotaciones (@description…). libre: la clave llega hasta «:» (assert)
  const out = []; let antes = []
  for (let i = 0; i < raw.length; i++) {
    const l = raw[i].trim(); if (!l) continue
    if (/^@[^:]*$/.test(l) || (/^@\w+\(/.test(l) && !libre)) { antes.push(raw[i]); continue }
    let m = /^(~?)"((?:\\"|[^"])*)"\s*:\s*(.*)$/.exec(l)
    const n = m ? m[2].replace(/\\"/g, '"') : (m = /^(~?)([^:]*):\s*(.*)$/.exec(l))?.[2].trim(); if (!m) continue
    let v = m[3]
    if (v.startsWith("'''")) {
      let s = v.slice(3); const p = []
      if (s.includes("'''")) v = s.slice(0, s.indexOf("'''"))
      else { if (s) p.push(s); for (i++; i < raw.length && !raw[i].includes("'''"); i++) p.push(raw[i].replace(/^ {1,4}/, '')); const fin = (raw[i] || '').split("'''")[0]; if (fin.trim()) p.push(fin.replace(/^ {1,4}/, '')); v = p.join('\n') }
    } else if (v === '[') { const p = []; for (i++; i < raw.length && raw[i].trim() !== ']'; i++) if (raw[i].trim()) p.push(raw[i].trim()); v = p }
    out.push({ n, v, on: !m[1], ...(antes.length && { antes }) }); antes = []
  }
  return out
}
const dePares = (l, libre) => l.filter(p => p.n).flatMap(p => {
  const n = !libre && /[:"{}\s]/.test(p.n) ? `"${p.n.replace(/"/g, '\\"')}"` : p.n, k = `  ${p.on === false ? '~' : ''}${n}: `
  return [...(p.antes || []), ...(Array.isArray(p.v) ? [k + '[', ...p.v.map(x => '    ' + x), '  ]'] : /\n/.test(p.v) ? [k + "'''", ...String(p.v).split('\n').map(x => '    ' + x), "  '''"] : [(k + (p.v ?? '')).trimEnd()])]
})

const VERBOS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace', 'connect']
const TEXTOS = { json: 'body:json', text: 'body:text', xml: 'body:xml', sparql: 'body:sparql', graphql: 'body:graphql', gqlvars: 'body:graphql:vars' }
const AUTH = { basic: ['username', 'password'], bearer: ['token'], apikey: ['key', 'value', 'placement'] } // las que argonauta sabe enviar
const LISTAS = { params: 'params:query', path: 'params:path', headers: 'headers', form: 'body:form-urlencoded', multi: 'body:multipart-form', file: 'body:file', vars: 'vars:pre-request', post: 'vars:post-response', asserts: 'assert' }
const ORDEN = ['meta', ...VERBOS, 'http', 'params:query', 'params:path', 'headers', 'auth', 'auth:basic', 'auth:bearer', 'auth:apikey', ...Object.values(TEXTOS), 'body:form-urlencoded', 'body:multipart-form', 'body:file', 'vars:pre-request', 'vars:post-response', 'assert', 'script:pre-request', 'script:post-response', 'tests', 'docs']

const vacio = () => ({ nombre: '', tipo: 'http', seq: 1, method: 'GET', url: '', cuerpo: 'none', auth: 'none', textos: {}, datosAuth: {}, params: [], path: [], headers: [], form: [], multi: [], file: [], vars: [], post: [], asserts: [], docs: '' })
// Una petición (o collection.bru y folder.bru: con method vacío) como la edita la vista
const leer = s => {
  const m = vacio(), bs = partir(s), de = n => bs.find(b => b.n === n), val = (l, n) => l.find(p => p.n === n)?.v
  const meta = pares(de('meta')?.raw || []); m.nombre = val(meta, 'name') || ''; m.tipo = val(meta, 'type') || 'http'; m.seq = +val(meta, 'seq') || 1
  const v = bs.find(b => VERBOS.includes(b.n) || b.n === 'http')
  if (v) { const p = pares(v.raw); m.method = v.n === 'http' ? String(val(p, 'method') || 'GET').toUpperCase() : v.n.toUpperCase(); m.url = val(p, 'url') || ''; m.cuerpo = val(p, 'body') || 'none'; m.auth = val(p, 'auth') || 'none' }
  else { m.method = ''; m.auth = val(pares(de('auth')?.raw || []), 'mode') || 'inherit' }
  for (const [k, n] of Object.entries(TEXTOS)) if (de(n)) m.textos[k] = texto(de(n).raw)
  for (const [k, l] of Object.entries(AUTH)) if (de('auth:' + k)) { const p = pares(de('auth:' + k).raw); m.datosAuth[k] = Object.fromEntries(l.map(n => [n, val(p, n) || ''])) }
  for (const [k, n] of Object.entries(LISTAS)) if (de(n)) m[k] = pares(de(n).raw, n === 'assert')
  m.docs = de('docs') ? texto(de('docs').raw) : ''
  return m
}
const sinEjecutar = s => partir(s).filter(b => /^(script|tests)/.test(b.n) && b.raw.some(l => l.trim())).map(b => b.n) // argonauta no corre código de una colección

const escribir = (m, viejo = '') => {
  const bs = partir(viejo), a = viejo ? leer(viejo) : vacio(), igual = (x, y) => JSON.stringify(x) === JSON.stringify(y)
  const poner = (n, raw) => {
    const i = bs.findIndex(b => b.n === n); if (!raw.length) return i >= 0 && bs.splice(i, 1)
    if (i >= 0) return bs[i].raw = raw
    const o = ORDEN.indexOf(n), j = bs.findLastIndex(b => b.n && ORDEN.includes(b.n) && ORDEN.indexOf(b.n) < o); bs.splice(j + 1, 0, { n, abre: '{', raw })
  }
  const tipo = m.cuerpo === 'graphql' ? 'graphql' : m.tipo === 'graphql' ? 'http' : m.tipo
  if (m.method ? !viejo || a.nombre !== m.nombre || a.seq !== m.seq || a.tipo !== tipo : !viejo && m.nombre) {
    const p = pares(bs.find(b => b.n === 'meta')?.raw || []), pon = (n, v) => { const x = p.find(y => y.n === n); if (x) x.v = String(v); else p.push({ n, v: String(v), on: true }) }
    pon('name', m.nombre); if (m.method) { if (!viejo || a.tipo !== tipo) pon('type', tipo); pon('seq', m.seq) }; poner('meta', dePares(p))
  }
  if (!m.method) { if (m.auth !== (viejo ? a.auth : 'inherit')) poner('auth', dePares([{ n: 'mode', v: m.auth }])) }
  else if (!viejo || ['method', 'url', 'cuerpo', 'auth'].some(k => a[k] !== m[k])) {
    const i = bs.findIndex(b => VERBOS.includes(b.n) || b.n === 'http'), v = m.method.toLowerCase(), n = VERBOS.includes(v) ? v : 'http'
    const otros = i < 0 ? [] : pares(bs[i].raw).filter(p => !['method', 'url', 'body', 'auth'].includes(p.n))
    const raw = dePares([...(n === 'http' ? [{ n: 'method', v: m.method }] : []), { n: 'url', v: m.url }, { n: 'body', v: m.cuerpo }, { n: 'auth', v: m.auth }, ...otros])
    if (i >= 0) bs[i] = { n, abre: '{', raw }; else poner(n, raw)
  }
  for (const [k, n] of Object.entries(LISTAS)) if (!igual(a[k], m[k])) poner(n, dePares(m[k], n === 'assert'))
  for (const [k, n] of Object.entries(TEXTOS)) if ((a.textos[k] || '') !== (m.textos[k] || '')) poner(n, m.textos[k] ? deTexto(m.textos[k]) : [])
  for (const k of Object.keys(AUTH)) if (!igual(a.datosAuth[k], m.datosAuth[k])) poner('auth:' + k, m.datosAuth[k] ? dePares(AUTH[k].map(n => ({ n, v: m.datosAuth[k][n] || '' }))) : [])
  if (a.docs !== m.docs) poner('docs', m.docs ? deTexto(m.docs) : [])
  return unir(bs)
}

// Un entorno: vars { … } y vars:secret [ … ], solo los nombres (los valores no van al archivo) -> [{ n, v, on, secreta }]
const leerEntorno = s => partir(s).flatMap(b => b.n === 'vars' ? pares(b.raw) : b.n === 'vars:secret'
  ? b.raw.map(l => l.trim().replace(/,$/, '')).filter(Boolean).map(l => ({ n: l.replace(/^~/, ''), v: '', on: !l.startsWith('~'), secreta: true })) : [])
const escribirEntorno = (l, viejo = '') => {
  const bs = partir(viejo).filter(b => b.n !== 'vars' && b.n !== 'vars:secret'), p = l.filter(x => x.n && !x.secreta), s = l.filter(x => x.n && x.secreta)
  return unir([{ n: 'vars', abre: '{', raw: dePares(p) }, ...(s.length ? [{ n: 'vars:secret', abre: '[', raw: s.map((x, i) => `  ${x.on === false ? '~' : ''}${x.n}${i < s.length - 1 ? ',' : ''}`) }] : []), ...bs])
}

// Lo que cambia con el formato (oc.js tiene lo mismo): los nombres de los archivos y cómo empieza cada uno
const renombrar = (s, n) => { const m = leer(s); return m.method ? escribir({ ...m, nombre: n }, s) : s.replace(/^(\s*name:).*$/m, () => `  name: ${n}`) }
const nombreDe = s => JSON.parse(s).name, nuevaColeccion = n => JSON.stringify({ version: '1', name: n, type: 'collection', ignore: ['node_modules', '.git'] }, null, 2) + '\n', nuevaCarpeta = n => `meta {\n  name: ${n}\n}\n`
module.exports = { ext: '.bru', marca: 'bruno.json', raiz: 'collection.bru', carpeta: 'folder.bru', leer, escribir, vacio, sinEjecutar, renombrar, leerEntorno, escribirEntorno, extiende: () => '', nombreDe, nuevaColeccion, nuevaCarpeta, AUTH }
