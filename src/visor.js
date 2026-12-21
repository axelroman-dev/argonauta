// Visor de JSON y XML: lo que responde una API, como un árbol con colores, secciones que se pliegan y búsqueda. visor() no
// corre en main: se serializa y se ejecuta en la página, en el mundo aislado 1001 (como vacia.js), y se dibuja encima de
// ella: «Original» solo lo aparta. Todo lo de la respuesta se muestra como texto. Las filas se crean al abrirlas, y las
// listas largas van en tramos: con una respuesta grande no se arma todo el DOM. Avisa arg:visor:copiar y main lee
// __visor.copia (http externo no tiene navigator.clipboard, y así el texto no pasa por la consola).
// También va dentro de las vistas internas (Peticiones, Probar una API): vistas.js pone $visor(texto, mime) donde una
// tiene la marca «visor» en un comentario. Entonces recibe D: { texto, mime } y devuelve el elemento, o false si no es
// JSON ni XML; sus enlaces avisan arg:visor:abrir y main lee __visor.url.
const { t } = require('./idioma'), ajustes = require('./ajustes')

function visor(T, D) {
  if (!D && window.__visor) return true
  const MAX = 20e6, TRAMO = 500, PRIMERAS = 300, TODAS = 5000, HALLADOS = 1000, LARGO = 1000
  const E = (n, c = '', s = '') => { // con su espacio de nombres: en un documento XML, createElement no crea HTML
    const e = document.createElementNS('http://www.w3.org/1999/xhtml', n); if (c) e.className = c; if (s) e.textContent = s; return e
  }
  const tipo = D ? String(D.mime || '').split(';')[0].trim().toLowerCase() : document.contentType, plano = tipo === 'text/plain', esJson = /^(application|text)\/([\w.-]+\+)?json$/.test(tipo)

  // Los nodos del árbol, iguales para los dos: p (padre), abre y cierra (trozos [clase, texto]), n (cuántos hijos),
  // hijos() (se calculan al pedirlos), seg (su parte de la ruta) y val() (lo que se copia)
  const nodo = (p, o) => { let h; const get = o.hijos; return Object.assign(o, { p, hijos: () => h ||= o.n ? get(o) : [] }) }
  const tramos = (p, a, b, uno) => { // los hijos a..b-1; si son muchos, en grupos (y grupos de grupos)
    if (b - a <= TRAMO) return Array.from({ length: b - a }, (x, i) => uno(a + i, p))
    let z = 100; while ((b - a) / z > TRAMO) z *= 100
    return Array.from({ length: Math.ceil((b - a) / z) }, (x, i) => {
      const d = a + i * z, f = Math.min(b, d + z)
      return nodo(p, { grupo: true, abre: [['c', `${d} … ${f - 1}`]], n: f - d, hijos: g => tramos(g, d, f, uno) })
    })
  }
  const crudo = v => JSON.isRawJSON(v)
  const json = (v, p, k) => {
    const abre = k === undefined ? [] : typeof k === 'number' ? [['i', k + ''], ['p', ': ']] : [['k', JSON.stringify(k)], ['p', ': ']]
    const seg = k === undefined ? '' : typeof k === 'number' ? `[${k}]` : /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(k) ? '.' + k : `[${JSON.stringify(k)}]`
    const val = () => typeof v === 'string' ? v : JSON.stringify(v, null, 2)
    if (v === null || typeof v !== 'object' || crudo(v)) {
      const c = typeof v === 'string' ? 's' : typeof v === 'boolean' || v === null ? 'b' : 'n'
      return nodo(p, { abre: [...abre, [c, JSON.stringify(v), typeof v === 'string' && /^https?:\/\/\S+$/.test(v) ? v : '']], n: 0, seg, val })
    }
    const l = Array.isArray(v), ks = l ? null : Object.keys(v), n = l ? v.length : ks.length
    return nodo(p, { abre: [...abre, ['p', n ? (l ? '[' : '{') : l ? '[]' : '{}']], cierra: [['p', l ? ']' : '}']], n, seg, val,
      hijos: o => tramos(o, 0, n, (i, q) => l ? json(v[i], q, i) : json(v[ks[i]], q, ks[i])) })
  }
  const xml = (x, p) => {
    const val = () => new XMLSerializer().serializeToString(x)
    const seg = () => { // /a/b[2]: la posición, solo si hay hermanos con el mismo nombre
      const h = [...x.parentNode?.childNodes || []].filter(y => y.nodeName === x.nodeName)
      const n = { 1: x.nodeName, 3: 'text()', 4: 'text()', 8: 'comment()' }[x.nodeType] || 'processing-instruction()'
      return `/${n}${h.length > 1 ? `[${h.indexOf(x) + 1}]` : ''}`
    }
    if (x.nodeType !== 1) return nodo(p, { n: 0, seg, val, abre: x.nodeType === 8 ? [['c', `<!--${x.data}-->`]] : x.nodeType === 4 ? [['p', '<![CDATA['], ['s', x.data], ['p', ']]>']]
      : x.nodeType === 7 ? [['c', `<?${x.target} ${x.data}?>`]] : [['x', x.data.trim()]] })
    const abre = [['p', '<'], ['k', x.nodeName]]
    for (const a of x.attributes) abre.push(['a', ' ' + a.name], ['p', '="'], ['s', a.value, /^https?:\/\/\S+$/.test(a.value) && !/^xmlns(:|$)|:schemaLocation$/.test(a.name) ? a.value : ''], ['p', '"'])
    const h = [...x.childNodes].filter(y => y.nodeType !== 3 || y.data.trim()), fin = [['p', '</'], ['k', x.nodeName], ['p', '>']]
    if (!h.length) return nodo(p, { abre: [...abre, ['p', '/>']], n: 0, seg, val })
    if (h.length === 1 && h[0].nodeType === 3) { const s = h[0].data.trim(); return nodo(p, { abre: [...abre, ['p', '>'], ['x', s, /^https?:\/\/\S+$/.test(s) ? s : ''], ...fin], n: 0, seg, val }) }
    return nodo(p, { abre: [...abre, ['p', '>']], cierra: fin, n: h.length, seg, val, hijos: o => tramos(o, 0, h.length, (i, q) => xml(h[i], q)) })
  }

  // Qué trae la respuesta: el JSON o el texto llega en un <pre>; el XML, en el visor de Chromium, que guarda el original
  let raiz, todo, nombre, mal = '', largo = 0
  const deXml = l => { // la raíz y lo que la rodea (comentarios)
    nombre = 'XML'; todo = () => l.map(x => new XMLSerializer().serializeToString(x)).join('\n')
    raiz = l.map(x => xml(x, null)); return true
  }
  const leer = () => {
    if (D) return deTexto(D.texto, true)
    const f = document.getElementById('webkit-xml-viewer-source-xml')
    if (f && /xml$/.test(tipo)) return deXml([...f.childNodes].filter(x => x.nodeType !== 3))
    const pre = document.body?.firstElementChild
    if (!(esJson || plano) || pre?.localName !== 'pre' || [...document.body.children].some(x => x !== pre && x.className !== 'json-formatter-container')) return false
    return deTexto(pre.textContent, plano)
  }
  const deTexto = (s, quiza) => { // quiza: el tipo no asegura que sea JSON; si no lo es, no se toca
    largo = s.length; if (largo > MAX) return false
    if (quiza && (/^\s*<(\?xml|rss|feed|([\w-]+:)?Envelope)\b/.test(s) || (/[/+]xml$/.test(tipo) && !/xhtml/.test(tipo)))) { // un RSS, por ejemplo, llega como texto
      const d = new DOMParser().parseFromString(s.trim(), 'application/xml'); return !d.querySelector('parsererror') && deXml([...d.childNodes].filter(x => x.nodeType !== 10))
    }
    if (quiza && !/^\s*[[{]/.test(s)) return false
    let v; try { v = JSON.parse(s, (k, x, c) => typeof x === 'number' && c?.source && String(x) !== c.source ? JSON.rawJSON(c.source) : x) } // los números, como vinieron
    catch (e) { if (quiza || !s.trim()) return false; mal = e.message; return true }
    if (v === null || typeof v !== 'object' || crudo(v)) return false
    nombre = 'JSON'; todo = () => JSON.stringify(v, null, 2); raiz = [json(v, null)]; return true
  }
  if (!leer()) return false

  const host = E('argonauta-visor'), root = host.attachShadow({ mode: 'open' }), css = new CSSStyleSheet() // construida: a un <style> lo bloquearía la CSP
  css.replaceSync(`:host { all: initial; position: fixed; inset: 0; z-index: 2147483646; display: flex; flex-direction: column; background: #161618; color: #ccc; font: 13px system-ui; color-scheme: dark }
    :host(.o) { inset: 10px 14px auto auto; border-radius: 9px; border: 1px solid #3a3a40; box-shadow: 0 6px 20px #0006 }
    :host(.e) { position: relative; inset: auto; z-index: 0; max-height: 460px; border: 1px solid #26262a; border-radius: 7px; overflow: hidden } :host(.e) #a, :host(.e) pre { font-size: 12px }
    :host(.e) input { width: 130px } :host(.e) #b { gap: 5px; padding: 6px 9px } :host(.e) #b button { padding: 0 7px; font-size: 11.5px }
    pre { flex: 1; overflow: auto; margin: 0; padding: 10px 14px; white-space: pre-wrap; overflow-wrap: anywhere; font: 13px/1.5 ui-monospace, monospace }
    @media print { :host { display: none } }
    [hidden] { display: none !important }
    #b { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 7px 12px; background: #1c1c1f; border-bottom: 1px solid #2f2f35 }
    :host(.o) #b { border: 0; border-radius: 9px; padding: 5px } :host(.o) #b > :not(.q) { display: none }
    #t { color: #888; margin-right: auto } #t b { color: #fff; font-weight: 600; margin-right: 8px } #mal { color: #e8a33d; padding: 0 6px; max-width: 60vw }
    #b button { font: 12px system-ui; color: #ddd; background: #2a2a2e; border: 1px solid #3a3a40; border-radius: 7px; height: 26px; padding: 0 10px; cursor: pointer }
    #b button:hover { background: #35353a } button:focus-visible, input:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 1px }
    input { box-sizing: border-box; width: 200px; height: 26px; font: 13px system-ui; color: #eee; background: #141416; border: 1px solid #3a3a40; border-radius: 7px; padding: 0 9px }
    #c { min-width: 44px; color: #888; font-size: 12px; text-align: center }
    #a { flex: 1; overflow: auto; padding: 10px 14px 40px; font: 13px/1.6 ui-monospace, monospace }
    .f { position: relative; padding-left: 18px; white-space: pre-wrap; overflow-wrap: anywhere; border-radius: 4px } .f:hover { background: #ffffff0a } .f.hit { background: #5c4a12 }
    .h { margin-left: 6px; padding-left: 14px; border-left: 1px solid #2a2a2e }
    .fl { all: unset; position: absolute; left: 0; top: 0; width: 18px; text-align: center; color: #888; cursor: pointer; user-select: none } .fl:hover { color: #fff } .fl::before { content: '▸' } .ab > .f > .fl::before { content: '▾' }
    .r { color: #777; cursor: pointer; user-select: none } .ab > .f > .r { display: none } .n:not(.ab) > .h, .n:not(.ab) > .z { display: none }
    .k { color: #8ab4f8 } .i { color: #6f6f78 } .p { color: #85858d } .s { color: #a5d6a7 } .n0 { color: #f2b26b } .b { color: #d2a8ff } .a { color: #d2a8ff } .c { color: #7d8590 } .x { color: #e6e6e6 }
    a { color: inherit; cursor: pointer; text-decoration: underline; text-decoration-color: #ffffff40 } a:hover { text-decoration-color: currentColor }
    .mas, #ac button { font: 11px system-ui; color: #ccc; background: #2f2f35; border: 0; border-radius: 5px; padding: 1px 7px; margin-left: 6px; cursor: pointer } .mas:hover, #ac button:hover { background: #45454d }
    #ac { position: absolute; right: 4px; top: 0; user-select: none }`)
  root.adoptedStyleSheets = [css]
  const V = D ? window.__visor ||= {} : window.__visor = { copia: '' }, copiar = s => { V.copia = s; console.log('arg:visor:copiar') }
  const boton = (s, f, c) => { const b = E('button', c, s); b.type = 'button'; b.onclick = () => { f() }; return b }

  const barra = E('div'), arbol = E('div'), q = E('input'), cuenta = E('span'), t = E('span'), malo = E('span', 'q', mal ? T.mal.replace('{e}', mal) : '')
  barra.id = 'b'; arbol.id = 'a'; cuenta.id = 'c'; t.id = 't'; malo.id = 'mal'; malo.hidden = !mal; q.placeholder = q.ariaLabel = T.buscar; q.spellcheck = false; arbol.tabIndex = -1

  // Las filas
  const trozos = (f, l) => { for (const [c, s, url] of l) {
    const e = E(url ? 'a' : 'span', c === 'n' ? 'n0' : c, s.length > LARGO ? s.slice(0, LARGO) : s); if (url && !D) e.href = url; else if (url) e.onclick = () => { V.url = url; console.log('arg:visor:abrir') } // una vista interna no navega
    f.append(e); if (s.length > LARGO) { const m = boton(T.mas.replace('{n}', (s.length - LARGO).toLocaleString()), () => { e.textContent = s; m.remove() }, 'mas'); f.append(m) }
  } }
  const DE = new WeakMap() // fila -> nodo
  const fila = n => {
    const e = n.el = E('div', 'n'), f = E('div', 'f'); DE.set(f, n)
    if (n.n) { const b = boton('', () => abrir(n, !n.ab), 'fl'); b.ariaLabel = T.plegar; b.ariaExpanded = 'false'; f.append(b) }
    trozos(f, n.abre)
    if (n.n) { const r = E('span', 'r', ` … ${n.n.toLocaleString()} `); r.onclick = () => { abrir(n, true) }; f.append(r) }
    e.append(f); return e
  }
  const abrir = (n, si) => {
    if (!n.n || !!n.ab === si) return; n.ab = si
    if (si && !n.lleno) {
      n.lleno = true; const h = E('div', 'h'); h.append(...n.hijos().map(fila)); n.el.append(h)
      if (n.cierra) { const z = E('div', 'f z'); trozos(z, n.cierra); n.el.append(z) }
    }
    n.el.classList.toggle('ab', si); n.el.firstChild.firstChild.ariaExpanded = String(si)
  }
  const desplegar = tope => { // por niveles, hasta esas filas; false si no cupo todo
    let filas = 0, cabe = true
    for (let nivel = raiz; nivel.length;) {
      const otro = []
      for (const n of nivel) { if (!n.n) continue; if (n.p && filas + n.n > tope) { cabe = false; continue } filas += n.n; abrir(n, true); for (const x of n.hijos()) if (x.n) otro.push(x) }
      nivel = otro
    }
    return cabe
  }
  const plegar = () => { let l = [...raiz]; while (l.length) { const n = l.pop(); if (!n.lleno) continue; l.push(...n.hijos()); if (n.p) abrir(n, false) } }

  // Copiar la ruta o el valor de la fila bajo el cursor: un solo par de botones, que se mueve
  const ruta = n => { let s = ''; for (let x = n; x; x = x.p) if (!x.grupo) s = (typeof x.seg === 'function' ? x.seg() : x.seg) + s; return s.replace(/^\./, '') }
  let bajo = null; const ac = E('span'), bRuta = boton(T.ruta, () => copiar(ruta(bajo))); ac.id = 'ac'; ac.append(bRuta, boton(T.valor, () => copiar(bajo.val())))
  arbol.onmouseover = e => { const f = e.target.closest?.('.f'), n = f && DE.get(f); if (!n || n === bajo && ac.isConnected) return; if (n.grupo) return ac.remove(); bajo = n; bRuta.hidden = !ruta(n); f.append(ac) }
  arbol.onmouseleave = () => { ac.remove() }

  // Buscar en los datos (también en lo plegado): se abre el camino hasta cada resultado
  let halla = [], act = -1, reloj
  const marca = i => {
    root.querySelector('.hit')?.classList.remove('hit'); act = i; const n = halla[i], m = halla.length
    cuenta.textContent = q.value ? `${i + 1}/${m}${m === HALLADOS ? '+' : ''}` : ''; if (!n) return
    const c = []; for (let x = n.p; x; x = x.p) c.unshift(x); for (const x of c) abrir(x, true)
    n.el.firstChild.classList.add('hit'); n.el.firstChild.scrollIntoView({ block: 'center' })
  }
  const buscar = () => {
    clearTimeout(reloj); reloj = 0; halla = []; const s = q.value.toLowerCase(), l = s ? [...raiz].reverse() : []
    while (l.length && halla.length < HALLADOS) {
      const n = l.pop(); if (!n.grupo && n.abre.map(x => x[1]).join('').toLowerCase().includes(s)) halla.push(n)
      if (n.n) { const h = n.hijos(); for (let i = h.length; i--;) l.push(h[i]) }
    }
    marca(halla.length ? 0 : -1)
  }
  const salta = d => { if (reloj) buscar(); else if (halla.length) marca((act + d + halla.length) % halla.length) }
  q.oninput = () => { clearTimeout(reloj); reloj = setTimeout(buscar, 150) }
  q.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') salta(e.shiftKey ? -1 : 1); else if (e.key === 'Escape') { q.value = ''; buscar(); arbol.focus() } else return; e.preventDefault() }

  let enOriginal = false; const entero = E('pre', '', D ? D.texto : ''); entero.hidden = true
  const modo = original => {
    enOriginal = original; if (D) entero.hidden = !original; else host.classList.toggle('o', original)
    arbol.hidden = original; alterna.textContent = original ? T.formato : T.original; alterna.hidden = !!mal
    if (!D) document.documentElement.style.overflow = original ? '' : 'hidden' // una sola barra de desplazamiento
  }
  const alterna = boton('', () => modo(!enOriginal), 'q')
  if (!D) V.buscar = () => { if (enOriginal) return false; q.focus(); q.select(); return true } // Ctrl+F
  const bytes = D ? new Blob([D.texto]).size : performance.getEntriesByType('navigation')[0]?.decodedBodySize || largo
  t.append(E('b', '', nombre), [raiz?.length === 1 && nombre === 'JSON' ? (raiz[0].n === 1 ? T.uno : T.varios.replace('{n}', raiz[0].n.toLocaleString())) : '',
    bytes < 1024 ? bytes + ' B' : bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'].filter(Boolean).join(' · '))
  const ante = boton('↑', () => salta(-1)), sig = boton('↓', () => salta(1)); ante.ariaLabel = ante.title = T.anterior; sig.ariaLabel = sig.title = T.siguiente
  barra.append(t, q, cuenta, ante, sig, boton(T.expandir, () => { if (!desplegar(TODAS)) cuenta.textContent = T.parte }), boton(T.contraer, plegar), boton(T.copiar, () => copiar(todo())), malo, alterna)
  root.append(barra, arbol); if (D) { root.append(entero); host.className = 'e' } modo(!!mal)
  if (raiz) { arbol.append(...raiz.map(fila)); desplegar(PRIMERAS) }
  if (D) return host
  document.documentElement.append(host); return true
}

// Los textos, ya traducidos (no ve t: corre en la página)
const visorT = () => ({ buscar: t('Buscar en los datos'), anterior: t('Anterior'), siguiente: t('Siguiente'), expandir: t('Expandir todo'), contraer: t('Contraer todo'),
  copiar: t('Copiar todo'), original: t('Original'), formato: t('Ver con formato'), ruta: t('Copiar ruta'), valor: t('Copiar valor'), plegar: t('Abrir o cerrar'),
  mas: t('… {n} caracteres más'), uno: t('1 elemento'), varios: t('{n} elementos'), parte: t('solo una parte: es muy grande'), mal: t('JSON no válido: {e}') })
const pieza = () => `<script>const $visor = (texto, mime) => (${visor})(${JSON.stringify(visorT())}, { texto, mime })</script>` // para las vistas internas
const activo = () => ajustes.prefs.visor !== false

module.exports = { visor, visorT, pieza, activo }
