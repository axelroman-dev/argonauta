// YAML, lo que usan las colecciones de Bruno (opencollection.yml): mapas y listas en bloque o en una línea ([a], {a: 1}), textos
// planos, entre comillas y de varias líneas (| y >) y comentarios. Sin anclas, etiquetas ni claves compuestas: avisa. Sin efectos.
// poner() cambia una sola clave y deja las demás líneas como estaban, con sus comentarios. Un número que no se escribiría
// igual (007, 1.0, uno muy grande) se lee como texto, para no perder cifras.
const falla = (i, q) => { throw new Error(`YAML, línea ${i + 1}: ${q}`) }
const PLANO = s => { // un texto sin comillas -> su valor
  if (/^(null|Null|NULL|~|)$/.test(s)) return null
  if (/^(true|True|TRUE)$/.test(s)) return true
  if (/^(false|False|FALSE)$/.test(s)) return false
  return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) && String(+s) === s ? +s : s
}
const ESC = { 0: '\0', a: '\x07', b: '\b', t: '\t', '\t': '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ', '"': '"', '/': '/', '\\': '\\', N: '\x85', _: '\xa0', L: '\u2028', P: '\u2029' }
const comillas = (s, p, linea) => { // el texto entre comillas que empieza en p -> [valor, dónde sigue]; un salto de línea es un espacio
  const q = s[p]; let o = '', esp = '' // esp: espacios que se pierden si termina la línea
  for (let i = p + 1; i < s.length; i++) {
    const c = s[i]
    if (c === ' ' || c === '\t') { esp += c; continue }
    if (c === '\n') { let n = 1; while (/[ \t\n]/.test(s[i + 1] || '')) if (s[++i] === '\n') n++; o += n > 1 ? '\n'.repeat(n - 1) : ' '; esp = ''; continue }
    o += esp; esp = ''
    if (c === q) { if (q === "'" && s[i + 1] === "'") { o += "'"; i++; continue } return [o, i + 1] }
    if (c === '\\' && q === '"') {
      const e = s[++i]; if (e === undefined) return null; if (e === '\n') { while (/[ \t\n]/.test(s[i + 1] || '')) { if (s[i + 1] === '\n') o += '\n'; i++ } } // seguía en la otra línea
      else if (/[xuU]/.test(e)) { const n = { x: 2, u: 4, U: 8 }[e], h = s.slice(i + 1, i + 1 + n); if (!new RegExp(`^[0-9a-f]{${n}}$`, 'i').test(h)) falla(linea, '\\' + e); o += n === 8 ? String.fromCodePoint(parseInt(h, 16)) : String.fromCharCode(parseInt(h, 16)); i += n }
      else if (e in ESC) o += ESC[e]; else falla(linea, '\\' + e)
      continue
    }
    o += c
  }
  return null // no cierra
}
const flujo = (s, linea) => { // [a, b] y { a: 1 } -> [valor, dónde sigue]; null si no cierra
  let i = 0; const nada = () => { while (/\s/.test(s[i] || '') || (s[i] === '#' && /\s/.test(s[i - 1] || ' '))) if (s[i] === '#') while (i < s.length && s[i] !== '\n') i++; else i++ }
  const FIN = Symbol('fin'), val = (clave, hondo) => {
    nada(); if (i >= s.length) throw FIN; if (hondo > 60) falla(linea, '…')
    if (s[i] === '[') { i++; const l = []; for (;;) { nada(); if (s[i] === ']') { i++; return l } l.push(val(false, hondo + 1)); nada(); if (s[i] === ',') i++; else if (s[i] === ':') falla(linea, ':'); else if (s[i] !== ']') { if (i >= s.length) throw FIN; falla(linea, s[i]) } } }
    if (s[i] === '{') { i++; const o = {}; for (;;) { nada(); if (s[i] === '}') { i++; return o } const k = val(true, hondo + 1); nada(); let v = null; if (s[i] === ':') { i++; nada(); v = /[,}]/.test(s[i] || '') ? null : val(false, hondo + 1) } def(o, k, v); nada(); if (s[i] === ',') i++; else if (s[i] !== '}') { if (i >= s.length) throw FIN; falla(linea, s[i]) } } }
    if (/["']/.test(s[i])) { const r = comillas(s, i, linea); if (!r) throw FIN; i = r[1]; return r[0] }
    if (/[&*!|>%@`]/.test(s[i])) falla(linea, s[i])
    const a = i; while (i < s.length && !/[,[\]{}]/.test(s[i]) && !(s[i] === ':' && /[\s,[\]{}]|^$/.test(s[i + 1] || '')) && !(s[i] === '#' && /\s/.test(s[i - 1]))) i++
    const p = s.slice(a, i).trim().replace(/\s*\n\s*/g, ' '); return clave ? p : PLANO(p)
  }
  try { return [val(false, 0), i] } catch (e) { if (e === FIN) return null; throw e }
}
const def = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true }) // también «__proto__», como un dato más

const CLAVE = /^("(?:\\.|[^"\\])*"|'(?:''|[^'])*'|(?:[^\s"'[\]{}#&*!|>%@`,?:-]|[?:-](?=\S))(?:[^:#]|:(?=\S)|(?<=\S)#)*?)\s*:(?=\s|$)/
// Un nodo: { m: [{ k, v, a, z, c }] } (mapa; a y z: sus líneas, c: su columna), { s: [nodos] } o { v }
const leerNodos = texto => {
  const L = String(texto).replace(/^\ufeff/, '').split(/\r?\n/); if (L.length > 1 && !L.at(-1)) L.pop(); let i = 0
  const sangra = l => /^ */.exec(l)[0].length, vacia = l => /^\s*(#.*)?$/.test(l)
  const salta = () => { while (i < L.length && vacia(L[i])) i++ }
  const resto = (r, linea) => { if (!/^\s*$|^\s+#/.test(r)) falla(linea, r.trim().slice(0, 30)) }
  const largo = (r, padre, lee) => { // comillas o flujo, que pueden seguir en las líneas de abajo
    const una = lee(r); if (una) { resto(r.slice(una[1]), i); i++; return { v: una[0] } }
    const a = i, s = [r, ...L.slice(i + 1)].join('\n'), x = lee(s); if (!x) falla(a, r.slice(0, 30)) // de una vez: hay textos de miles de líneas
    const n = s.slice(0, x[1]).split('\n').length - 1; for (let j = a + 1; j <= a + n; j++) if (L[j].trim() && sangra(L[j]) <= padre && !/^\s*[\]}]/.test(L[j])) falla(j, L[j].trim().slice(0, 30))
    resto(s.slice(x[1]).split('\n')[0], a + n); i = a + n + 1; return { v: x[0] }
  }
  const escalar = (r, padre) => { // r: lo que hay en la línea i desde el valor
    const c = r[0]
    if (c === '|' || c === '>') {
      const m = /^[|>](?:([1-9])([+-])?|([+-])([1-9])?)?\s*(?:\s#.*)?$/.exec(r); if (!m) falla(i, r.slice(0, 30))
      const corte = m[2] || m[3] || '', l = []; let n = +(m[1] || m[4] || 0) ; n = n ? Math.max(padre, 0) + n : 0
      let fin = i + 1
      for (i++; i < L.length; i++) { const x = L[i]; if (!x.trim() && (!n || x.length <= n)) { l.push(''); continue } if (!n) { n = sangra(x); if (n <= padre) break } if (sangra(x) < n) break; l.push(x.slice(n)); fin = i + 1 }
      if (corte !== '+') i = fin
      let cola = 0; while (l.length && l.at(-1) === '') { l.pop(); cola++ }
      if (c === '>') { let o = '', sep = 0, antes = null; for (const x of l) { if (x === '') { sep++; continue } const mas = /^[ \t]/.test(x); if (antes === null) o = '\n'.repeat(sep) + x; else o += (antes || mas ? '\n'.repeat(sep + 1) : sep ? '\n'.repeat(sep) : ' ') + x; antes = mas; sep = 0 } return { v: o + (corte === '-' || !l.length ? '' : corte === '+' ? '\n'.repeat(cola + 1) : '\n') } }
      return { v: l.join('\n') + (corte === '-' ? '' : corte === '+' ? '\n'.repeat(cola + (l.length ? 1 : 0)) : l.length ? '\n' : '') }
    }
    if (c === '"' || c === "'") return largo(r, padre, s => comillas(s, 0, i))
    if (c === '[' || c === '{') return largo(r, padre, s => flujo(s, i))
    if (/[&*!%@`]/.test(c)) falla(i, r.slice(0, 30))
    const plana = s => s.replace(/(^|\s)#.*$/, '').trim(); let o = plana(r), n = 0; const cortada = /\s#/.test(r); i++
    for (let j = i; !cortada && j < L.length; j++) { // un texto plano sigue mientras haya más sangría
      if (!L[j].trim()) { n++; continue } if (sangra(L[j]) <= padre || /^\s*#/.test(L[j])) break
      if (CLAVE.test(L[j].trim())) falla(j, L[j].trim().slice(0, 30)); o += (n ? '\n'.repeat(n) : ' ') + plana(L[j]); n = 0; i = j + 1; if (/\s#/.test(L[j])) break
    }
    return { v: PLANO(o) }
  }
  const esLista = s => /^-(\s|$)/.test(s)
  const bloque = (padre, hondo) => { // lo que sigue, con más sangría que padre
    salta(); if (i >= L.length || sangra(L[i]) <= padre) return { v: null }
    if (hondo > 60) falla(i, '…'); const n = sangra(L[i]), c = L[i].slice(n); if (c[0] === '\t') falla(i, 'tab')
    return esLista(c) ? lista(n, hondo) : CLAVE.test(c) ? mapa(n, hondo) : /^\?\s/.test(c) ? falla(i, '?') : escalar(c, padre)
  }
  const lista = (n, hondo) => {
    const s = []
    for (salta(); i < L.length && sangra(L[i]) === n && esLista(L[i].slice(n)); salta()) {
      const r = L[i].slice(n + 1); if (vacia(r)) { i++; s.push(bloque(n, hondo + 1)); continue }
      L[i] = ' '.repeat(n + 1) + r; s.push(bloque(n, hondo + 1)) // «- nombre: x» es un mapa que empieza ahí
    }
    if (i < L.length && sangra(L[i]) > n) falla(i, L[i].trim().slice(0, 30)); return { s }
  }
  const mapa = (n, hondo) => {
    const m = []
    for (salta(); i < L.length && sangra(L[i]) === n; salta()) {
      const c = L[i].slice(n), x = CLAVE.exec(c); if (!x) { if (esLista(c) && m.length) break; falla(i, c.slice(0, 30)) }
      const k = /^["']/.test(x[1]) ? comillas(x[1], 0, i)[0] : x[1].trim(), r = c.slice(x[0].length).trimStart(), a = i; let v
      if (m.some(e => e.k === k)) falla(i, `${k} ×2`)
      if (!vacia(r)) v = escalar(r, n)
      else { i++; const j = i; salta(); if (i < L.length && (sangra(L[i]) > n || (sangra(L[i]) === n && esLista(L[i].slice(n))))) v = sangra(L[i]) > n ? bloque(n, hondo + 1) : lista(n, hondo + 1); else { v = { v: null }; i = j } }
      m.push({ k, v, a, z: i, c: n })
    }
    if (i < L.length && sangra(L[i]) > n) falla(i, L[i].trim().slice(0, 30)); return { m }
  }
  // lista() y mapa() saltan comentarios antes de saber que terminaron: el final de una clave es su última línea con algo
  while (i < L.length && (vacia(L[i]) || /^%/.test(L[i]))) i++
  if (/^---\s*(#.*)?$/.test(L[i] || '')) i++
  const n = bloque(-1, 0); salta(); if (i < L.length && !/^\.\.\.\s*$/.test(L[i])) falla(i, L[i].trim().slice(0, 30))
  const ultimo = x => { while (x.m || x.s) { const y = x.m ? x.m.at(-1)?.v : x.s.at(-1); if (!y) return ''; x = y } return typeof x.v === 'string' ? x.v.slice(-2) : '' } // lo último que dice, para no quitarle sus líneas en blanco
  const O = String(texto).split(/\r?\n/), ajusta = x => { if (x.m) for (const e of x.m) { while (e.z > e.a + 1 && vacia(O[e.z - 1]) && !/\n\n$/.test(ultimo(e.v))) e.z--; ajusta(e.v) } }; ajusta(n)
  return n
}
const valor = n => n.m ? n.m.reduce((o, e) => def(o, e.k, valor(e.v)), {}) : n.s ? n.s.map(valor) : n.v
const leer = s => valor(leerNodos(s))

// ---- Escribir, como la librería de Bruno: sin comillas si se puede y | para varias líneas
const linea = s => typeof PLANO(s) !== 'string' || /^[-+.]?[\d.]/.test(s) && !isNaN(+s) || /^[\s\-?:,[\]{}#&*!|>'"%@`=<]|\s$|:(\s|$)|\s#|[\x00-\x1f\x7f-\x9f\u2028\u2029\ufeff]/.test(s) || /^(0[xo][\da-f]+|[-+]?\.(inf|nan)|yes|no|on|off|y|n)$/i.test(s)
  ? /["\\]/.test(s) && !/['\x00-\x1f\x7f-\x9f\u2028\u2029\ufeff]/.test(s) ? `'${s}'` : JSON.stringify(s).replace(/[\x7f-\x9f\u2028\u2029\ufeff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) : s
const texto = (s, n) => { // -> lo que va tras «clave: », y las líneas de abajo
  if (!s.includes('\n') || !s.trim() || /[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029\ufeff]/.test(s)) return [linea(s)]
  const cola = /\n*$/.exec(s)[0].length, l = (cola ? s.slice(0, -cola) : s).split('\n'), p = ' '.repeat(n)
  return ['|' + (/^[ \n]/.test(s) ? '2' : '') + (cola === 0 ? '-' : cola > 1 ? '+' : ''), ...l.map(x => x ? p + x : ''), ...Array(Math.max(0, cola - 1)).fill('')]
}
const lineas = (v, n = 0) => { // un mapa o una lista -> sus líneas, con sangría n
  const p = ' '.repeat(n), uno = (pre, x) => {
    if (x === null || x === undefined) return [pre.trimEnd() + ' null']
    if (typeof x === 'string') { const [a, ...l] = texto(x, n + 2); return [`${pre} ${a}`, ...l] }
    if (typeof x !== 'object') return [`${pre} ${x}`]
    if (!Object.keys(x).length) return [`${pre} ${Array.isArray(x) ? '[]' : '{}'}`]
    if (pre.endsWith('-')) { const l = lineas(x, n + 2); return [pre + ' ' + l[0].slice(n + 2), ...l.slice(1)] }
    return [pre, ...lineas(x, n + 2)]
  }
  return Array.isArray(v) ? v.flatMap(x => uno(p + '-', x)) : Object.entries(v).filter(([, x]) => x !== undefined).flatMap(([k, x]) => uno(`${p}${linea(k)}:`, x))
}
const FINALES = /[|>]\d?\+/ // un texto que guarda sus líneas en blanco del final: ahí no se agrega ni se quita ninguna
const escribir = o => Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => ({ k, l: lineas({ [k]: v }).join('\n') })).reduce((s, x, i) => s + (i && !SEGUIDAS.has(x.k) && !FINALES.test(s) ? '\n' : '') + x.l + '\n', '')
const SEGUIDAS = new Set(['name', 'color', 'variables', 'extends', 'bundled', 'extensions', 'config', 'type']) // sin una línea en blanco antes, como Bruno

// Cambia (o quita, con undefined) la clave de esa ruta. orden: las hermanas, para saber dónde va si no estaba
const poner = (s, ruta, v, orden = {}) => {
  const L = String(s).split(/\r?\n/), n = leerNodos(s), aire = !FINALES.test(s); let m = n, padre = null
  if (!n.m) { if (v === undefined) return s; return escribir(ruta.reduceRight((o, k) => ({ [k]: o }), v)) }
  for (const [d, k] of ruta.entries()) {
    const e = m.m.find(y => y.k === k), ultima = d === ruta.length - 1
    if (e && !ultima && e.v.m && e.a !== undefined) { padre = { e, m }; m = e.v; continue }
    if (!e && v === undefined) return s
    let nv = v; if (!ultima) { const viejo = e ? valor(e.v) : null, o = viejo && typeof viejo === 'object' && !Array.isArray(viejo) ? viejo : {}; let x = o; for (const y of ruta.slice(d + 1, -1)) x = x[y] = x[y] && typeof x[y] === 'object' ? x[y] : {}; if (v === undefined) delete x[ruta.at(-1)]; else x[ruta.at(-1)] = v; nv = o }
    const c = m.m[0].c
    if (nv === undefined) {
      if (m.m.length === 1 && padre) return poner(s, ruta.slice(0, d), undefined, orden) // quedaría vacío: se va entero
      L.splice(e.a, e.z - e.a); if (aire && !c && !L[e.a - 1]?.trim() && !L[e.a]?.trim()) L.splice(e.a, 1); return L.join('\n')
    }
    const nuevas = lineas({ [k]: nv }, c); if (e) { L.splice(e.a, e.z - e.a, ...nuevas); return L.join('\n') }
    const o = orden[ruta.slice(0, d).join('.')] || [], i = o.indexOf(k), ant = i < 0 ? m.m.at(-1) : m.m.findLast(y => o.indexOf(y.k) >= 0 && o.indexOf(y.k) < i), en = ant ? ant.z : m.m[0].a
    if (aire && !c && !SEGUIDAS.has(k)) { if (ant) nuevas.unshift(''); if (L[en]?.trim()) nuevas.push('') }
    L.splice(en, 0, ...nuevas); const r = L.join('\n'); return r.endsWith('\n') ? r : r + '\n'
  }
}

module.exports = { leer, escribir, poner }
