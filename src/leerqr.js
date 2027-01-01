// Leer códigos QR de una imagen, sin dependencias (la bóveda escanea el de la página para el código de verificación de una cuenta,
// como la extensión de Bitwarden). Pensado para un QR en pantalla: derecho o girado, nítido y sin perspectiva. Los tres
// localizadores se buscan por sus rachas 1:1:3:1:1 (en filas y confirmadas en columnas), la grilla sale de sus centros, y se
// decodifica como manda la norma: formato (el más cercano por BCH), sin máscara, bloques separados, Reed-Solomon (corrige lo que se
// lee mal al achicar o agrandar la imagen) y los modos numérico, alfanumérico y bytes (UTF-8). Las tablas y los patrones, de qr.js.
// leer(pixeles, ancho, alto): los textos de los QR que encuentra (px: 4 bytes por pixel, RGBA o BGRA, como toBitmap()).
const Q = require('./qr')

// GF(2^8), con el polinomio de qr.js
const EXP = new Array(512), LOG = new Array(256)
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = Q.mul(x, 2) }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0
const div = (a, b) => a ? EXP[(LOG[a] + 255 - LOG[b]) % 255] : 0
const pot = p => EXP[((p % 255) + 255) % 255]
const valor = (p, x) => { let r = 0; for (let k = p.length - 1; k >= 0; k--) r = mul(r, x) ^ p[k]; return r } // p[k]: coeficiente de x^k

// Reed-Solomon: corrige el bloque en su lugar (c[0], el grado más alto). Berlekamp-Massey, Chien y Forney; false si no se puede
const sindromes = (c, n) => { const S = []; for (let j = 0; j < n; j++) { let s = 0; for (const b of c) s = mul(s, pot(j)) ^ b; S.push(s) } return S }
const corregir = (c, nsym) => {
  const S = sindromes(c, nsym); if (S.every(s => !s)) return true
  let C = [1], B = [1], L = 0, m = 1, b = 1
  for (let i = 0; i < nsym; i++) {
    let d = S[i]; for (let k = 1; k <= L; k++) d ^= mul(C[k] || 0, S[i - k])
    if (!d) { m++; continue }
    const T = C.slice(), f = div(d, b), nC = C.slice()
    for (let k = 0; k < B.length; k++) nC[k + m] = (nC[k + m] || 0) ^ mul(f, B[k])
    for (let k = 0; k < nC.length; k++) nC[k] ||= 0
    if (2 * L <= i) { L = i + 1 - L; B = T; b = d; m = 1 } else m++
    C = nC
  }
  const n = c.length, pos = []
  for (let p = 0; p < n; p++) if (!valor(C, pot(-p))) pos.push(p)
  if (!L || pos.length !== L || 2 * L > nsym) return false
  const O = new Array(nsym).fill(0) // Ω = S·Λ mod x^nsym
  for (let i = 0; i < nsym; i++) for (let k = 0; k < C.length && k <= i; k++) O[i] ^= mul(S[i - k], C[k])
  const dC = C.slice(1).map((v, i) => i % 2 ? 0 : v) // la derivada: en GF(2) quedan los términos impares
  for (const p of pos) {
    const xi = pot(-p), q = valor(dC, xi); if (!q) return false
    c[n - 1 - p] ^= mul(pot(p), div(valor(O, xi), q))
  }
  return sindromes(c, nsym).every(s => !s)
}

// Los datos ya corregidos → el texto (null si trae un modo que no se lee: kanji, FNC1)
const ALFA = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:'
const texto = (data, v) => {
  let i = 0; const total = data.length * 8
  const bits = n => { let r = 0; for (let k = 0; k < n; k++, i++) r = r * 2 + (i < total ? (data[i >> 3] >> (7 - (i & 7))) & 1 : 0); return r }
  const g = v <= 9 ? 0 : v <= 26 ? 1 : 2, bytes = []; let out = ''
  const suelta = () => { if (bytes.length) { out += Buffer.from(bytes).toString('utf8'); bytes.length = 0 } }
  while (total - i >= 4) {
    const modo = bits(4)
    if (modo === 0) break
    if (modo === 7) { const a = bits(8); if (a & 0x80) bits((a & 0xc0) === 0x80 ? 8 : 16); continue } // ECI: se lee como UTF-8
    if (modo === 4) { let n = bits([8, 16, 16][g]); if (n * 8 > total - i) return null; while (n--) bytes.push(bits(8)); continue }
    suelta()
    if (modo === 1) { let n = bits([10, 12, 14][g]); for (; n >= 3; n -= 3) out += String(bits(10)).padStart(3, '0'); if (n === 2) out += String(bits(7)).padStart(2, '0'); else if (n === 1) out += bits(4); continue }
    if (modo === 2) { let n = bits([9, 11, 13][g]); for (; n >= 2; n -= 2) { const x = bits(11); out += ALFA[Math.floor(x / 45)] + ALFA[x % 45] } if (n) out += ALFA[bits(6)]; continue }
    return null
  }
  suelta(); return out
}

const unos = x => { let n = 0; for (; x; x &= x - 1) n++; return n }
// Una matriz de módulos (M[y][x], true: oscuro) → el texto, o null
const decodificar = M => {
  const size = M.length, v = (size - 17) / 4; if (!Number.isInteger(v) || v < 1 || v > 40) return null
  const lee = l => l.reduce((r, [x, y], i) => r | (M[y][x] ? 1 << i : 0), 0), leidos = Q.lugaresFormato(size).map(lee)
  let fmt = null, dist = 4 // el formato más cercano (BCH: hasta 3 bits mal)
  for (const nv of 'LMQH') for (let k = 0; k < 8; k++) for (const r of leidos) { const d = unos(Q.formato(Q.NIVELES[nv].bits, k) ^ r); if (d < dist) { dist = d; fmt = { nv, k } } }
  if (!fmt) return null
  const { fixed } = Q.patrones(v), N = Q.NIVELES[fmt.nv], mask = Q.MASKS[fmt.k], raw = Math.floor(Q.rawModules(v) / 8), words = new Array(raw).fill(0)
  let i = 0
  Q.zigzag(size, fixed, (x, y) => { if (i < raw * 8) { if (M[y][x] !== mask(x, y)) words[i >> 3] |= 0x80 >> (i & 7); i++ } })
  // Los bloques, como los intercala qr.js (los cortos, con un hueco)
  const nb = N.bloques[v], ecl = N.ecc[v], short = nb - raw % nb, shortLen = Math.floor(raw / nb), bloques = [...Array(nb)].map(() => [])
  for (let k = 0, w = 0; k <= shortLen; k++) for (let j = 0; j < nb; j++) if (k !== shortLen - ecl || j >= short) bloques[j][k] = words[w++]
  const data = []
  for (let j = 0; j < nb; j++) {
    const b = bloques[j]; if (j < short) b.splice(shortLen - ecl, 1)
    if (!corregir(b, ecl)) return null
    data.push(...b.slice(0, b.length - ecl))
  }
  return texto(data, v)
}

// Los localizadores: rachas oscuro-claro-oscuro-claro-oscuro de 1:1:3:1:1
const proporcion = l => {
  const tot = l[0] + l[1] + l[2] + l[3] + l[4]; if (tot < 7) return false
  const u = tot / 7, tol = u / 2 + 0.5
  return Math.abs(l[0] - u) < tol && Math.abs(l[1] - u) < tol && Math.abs(l[2] - 3 * u) < 3 * tol && Math.abs(l[3] - u) < tol && Math.abs(l[4] - u) < tol
}
const localizadores = (g, w, h) => {
  // Confirma en la columna: da el centro vertical y el largo, o null
  const columna = (x, y) => {
    if (!g[y * w + x]) return null
    const l = [0, 0, 0, 0, 0]; let a = y, b = y
    while (a >= 0 && g[a * w + x]) { a--; l[2]++ } while (b < h && g[b * w + x]) { b++; l[2]++ } l[2]--
    for (const [k, c] of [[1, 0], [0, 1]]) while (a >= 0 && g[a * w + x] === c) { a--; l[k]++ }
    for (const [k, c] of [[3, 0], [4, 1]]) while (b < h && g[b * w + x] === c) { b++; l[k]++ }
    if (!proporcion(l)) return null
    return { y: a + 1 + l[0] + l[1] + l[2] / 2, tot: l.reduce((s, n) => s + n, 0) }
  }
  // Y en la diagonal (lo que se repite en los datos rara vez pasa las tres)
  const diagonal = (x, y) => {
    const en = k => { const a = x + k, b = y + k; return a >= 0 && b >= 0 && a < w && b < h ? g[b * w + a] : -1 }
    if (en(0) !== 1) return false
    const l = [0, 0, 0, 0, 0]; let a = 0, b = 0
    while (en(a) === 1) { a--; l[2]++ } while (en(b) === 1) { b++; l[2]++ } l[2]--
    for (const [k, c] of [[1, 0], [0, 1]]) while (en(a) === c) { a--; l[k]++ }
    for (const [k, c] of [[3, 0], [4, 1]]) while (en(b) === c) { b++; l[k]++ }
    return proporcion(l)
  }
  const halla = []
  for (let y = 0; y < h; y++) {
    const ini = [], lar = []; let x = 0
    while (x < w) { const c = g[y * w + x], s = x; while (x < w && g[y * w + x] === c) x++; if (c || ini.length) { ini.push(s); lar.push(x - s) } } // empieza en oscuro
    for (let k = 0; k + 4 < ini.length; k += 2) {
      const l = lar.slice(k, k + 5); if (!proporcion(l)) continue
      const cx = ini[k + 2] + lar[k + 2] / 2, v = columna(Math.floor(cx), y), tot = l.reduce((s, n) => s + n, 0)
      if (!v || Math.abs(v.tot - tot) > tot / 2 || !diagonal(Math.floor(cx), Math.floor(v.y))) continue
      const m = (tot + v.tot) / 14, e = halla.find(p => Math.abs(p.x - cx) < m * 2 && Math.abs(p.y - v.y) < m * 2 && Math.abs(p.m - m) < m)
      if (e) { e.sx += cx; e.sy += v.y; e.sm += m; e.n++; e.x = e.sx / e.n; e.y = e.sy / e.n; e.m = e.sm / e.n }
      else halla.push({ x: cx, y: v.y, m, sx: cx, sy: v.y, sm: m, n: 1 })
    }
  }
  return halla.filter(p => p.n >= 2).sort((a, b) => b.n - a.n).slice(0, 40)
}

// Los tres localizadores de un QR: el del rincón (frente al lado más largo) y dos a la misma distancia, en ángulo recto
const trios = L => {
  const out = [], d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) for (let k = j + 1; k < L.length; k++) {
    const p = [L[i], L[j], L[k]], ms = p.map(x => x.m); if (Math.max(...ms) > Math.min(...ms) * 1.5) continue
    const lados = [[d(p[1], p[2]), 0], [d(p[0], p[2]), 1], [d(p[0], p[1]), 2]].sort((a, b) => b[0] - a[0])
    const tl = p[lados[0][1]], [a, b] = p.filter(x => x !== tl), s1 = d(tl, a), s2 = d(tl, b)
    if ((s1 + s2) / 2 < 13 * Math.min(...ms) || Math.abs(s1 - s2) > Math.max(s1, s2) * 0.15 || Math.abs(lados[0][0] - Math.SQRT2 * (s1 + s2) / 2) > lados[0][0] * 0.1) continue
    const [tr, bl] = (a.x - tl.x) * (b.y - tl.y) - (a.y - tl.y) * (b.x - tl.x) > 0 ? [a, b] : [b, a]
    out.push({ tl, tr, bl, m: (tl.m + tr.m + bl.m) / 3, lado: (s1 + s2) / 2 })
  }
  return out.sort((a, b) => b.lado - a.lado).slice(0, 30) // los más grandes primero: un QR de verdad va de punta a punta
}

// La grilla de dim×dim módulos, de los centros de los localizadores (en (3.5, 3.5) de su rincón)
const muestra = (g, w, h, { tl, tr, bl }, dim) => {
  const f = dim - 7, ux = (tr.x - tl.x) / f, uy = (tr.y - tl.y) / f, vx = (bl.x - tl.x) / f, vy = (bl.y - tl.y) / f, M = []
  for (let y = 0; y < dim; y++) {
    const fila = []; M.push(fila)
    for (let x = 0; x < dim; x++) {
      const px = Math.floor(tl.x + (x - 3) * ux + (y - 3) * vx), py = Math.floor(tl.y + (x - 3) * uy + (y - 3) * vy)
      if (px < 0 || py < 0 || px >= w || py >= h) return null
      fila.push(g[py * w + px] === 1)
    }
  }
  return M
}

const leer = (px, w, h) => {
  const out = [], n = w * h; if (!w || !h || px.length < n * 4) return out
  const g = new Uint8Array(n)
  for (let i = 0; i < n; i++) g[i] = px[4 * i] + px[4 * i + 1] + px[4 * i + 2] < 384 ? 1 : 0
  for (const inv of [false, true]) { // también claro sobre oscuro
    if (inv) for (let i = 0; i < n; i++) g[i] ^= 1
    for (const t of trios(localizadores(g, w, h))) {
      const est = Math.round((t.lado / t.m + 7 - 17) / 4) * 4 + 17
      for (const dim of [est, est - 4, est + 4]) {
        if (dim < 21 || dim > 177) continue
        const M = muestra(g, w, h, t, dim), s = M && decodificar(M)
        if (s != null) { if (!out.includes(s)) out.push(s); break }
      }
    }
    if (out.length) break
  }
  return out
}

module.exports = { leer, decodificar, corregir }
