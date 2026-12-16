// Código QR (para abrir la URL de red en el celular, Ctrl+Shift+E), sin dependencias: modo bytes (UTF-8), corrección de
// errores M (~15 %), versiones 1 a 40. Sigue la norma ISO/IEC 18004: datos con relleno, Reed-Solomon por bloques
// intercalados, patrones fijos (localizadores, sincronismo, alineación, formato y versión) y la máscara con menos penalidad.
// svg(texto) devuelve el SVG (negro sobre blanco, con el margen de 4 módulos que piden los lectores).

// Por versión (índice 1 a 40), nivel M: palabras de corrección por bloque y cantidad de bloques
const { t } = require('./idioma')
const ECC = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28]
const BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49]
const FORMAT_M = 0 // bits del nivel en la información de formato (L 1, M 0, Q 3, H 2)

const rawModules = v => { // módulos para datos y corrección (sin los patrones fijos)
  let r = (16 * v + 128) * v + 64
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36 }
  return r
}
const dataCodewords = v => Math.floor(rawModules(v) / 8) - ECC[v] * BLOCKS[v]

// Reed-Solomon sobre GF(2^8) con el polinomio 0x11D
const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x } return z }
const divisor = deg => {
  const r = new Array(deg).fill(0); r[deg - 1] = 1; let root = 1
  for (let i = 0; i < deg; i++) {
    for (let j = 0; j < deg; j++) { r[j] = mul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1] }
    root = mul(root, 2)
  }
  return r
}
const remainder = (data, div) => {
  const r = new Array(div.length).fill(0)
  for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f) }) }
  return r
}

const encode = text => {
  const bytes = [...Buffer.from(String(text), 'utf8')]
  let v = 1
  for (; v <= 40; v++) if (4 + (v <= 9 ? 8 : 16) + bytes.length * 8 <= dataCodewords(v) * 8) break
  if (v > 40) throw new Error(t('demasiado largo para un QR'))
  // Los datos: modo bytes (0100), la cantidad, los bytes, el terminador y el relleno (0xEC, 0x11…)
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1) }
  put(4, 4); put(bytes.length, v <= 9 ? 8 : 16); for (const b of bytes) put(b, 8)
  const cap = dataCodewords(v) * 8
  put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8)
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8)
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  // Bloques con su corrección, intercalados (los cortos llevan un hueco para que todos midan lo mismo)
  const nb = BLOCKS[v], ecl = ECC[v], raw = Math.floor(rawModules(v) / 8), short = nb - raw % nb, shortLen = Math.floor(raw / nb)
  const div = divisor(ecl), blocks = []
  for (let i = 0, k = 0; i < nb; i++) {
    const d = data.slice(k, k += shortLen - ecl + (i < short ? 0 : 1)), e = remainder(d, div)
    if (i < short) d.push(0)
    blocks.push(d.concat(e))
  }
  const words = []
  for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecl || j >= short) words.push(b[i]) })

  // La matriz: primero los patrones fijos, después los datos en zigzag, y la máscara
  const size = v * 4 + 17, m = [...Array(size)].map(() => Array(size).fill(false)), fixed = [...Array(size)].map(() => Array(size).fill(false))
  const set = (x, y, dark) => { m[y][x] = dark; fixed[y][x] = true }
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) } // sincronismo
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) // localizadores, con su separador blanco
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy))
      if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4)
    }
  if (v > 1) { // alineación
    const n = Math.floor(v / 7) + 2, step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, pos = [6]
    for (let p = size - 7; pos.length < n; p -= step) pos.splice(1, 0, p)
    pos.forEach((a, i) => pos.forEach((b, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
    }))
  }
  const format = mask => { // nivel y máscara, con su BCH, en las dos copias (y el módulo oscuro fijo)
    const d = FORMAT_M << 3 | mask; let r = d
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537)
    const b = ((d << 10 | r) ^ 0x5412), bit = i => ((b >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i))
    set(8, size - 8, true)
  }
  format(0)
  if (v >= 7) { // versión, con su BCH, en los dos rincones
    let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25)
    const b = v << 12 | r
    for (let i = 0; i < 18; i++) { const dark = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, dark); set(c, a, dark) }
  }
  let i = 0 // los datos, de a dos columnas desde abajo a la derecha, subiendo y bajando (la columna 6 es de sincronismo)
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert
      if (!fixed[y][x] && i < words.length * 8) { m[y][x] = ((words[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++ }
    }
  }
  const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, x => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0]
  const apply = k => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[k](x, y)) m[y][x] = !m[y][x] }
  const penalty = () => { // rachas de 5 o más, bloques de 2×2 y equilibrio de oscuros (cualquier máscara es válida: esto solo elige la mejor)
    let p = 0, dark = 0
    for (let a = 0; a < size; a++) for (const row of [y => m[a][y], y => m[y][a]]) {
      let run = 1
      for (let b = 1; b <= size; b++) { if (b < size && row(b) === row(b - 1)) run++; else { if (run >= 5) p += run - 2; run = 1 } }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++
      if (x < size - 1 && y < size - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) p += 3
    }
    return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10
  }
  let best = 0, low = Infinity
  for (let k = 0; k < 8; k++) { apply(k); format(k); const p = penalty(); if (p < low) { low = p; best = k } apply(k) } // apply dos veces: deshace
  apply(best); format(best)
  return m
}

const svg = text => {
  const m = encode(text), n = m.length + 8
  let d = ''; m.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + 4},${y + 4}h1v1h-1z` }))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`
}

module.exports = { encode, svg }
