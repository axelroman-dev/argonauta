// Revisa las traducciones: todo texto marcado ({{…}} en las vistas, t('…') en el código) tiene que estar en en.json, y
// en.json no puede tener claves que ya no se usan (al cambiar un texto en español, su traducción queda huérfana).
// Además, una traducción no puede traer comillas, < > ni & que el español no tenga (rompería el HTML o el JS de la
// vista: para el apóstrofo, ’) ni variables {n} distintas. `bun run claves` (sin Electron); pruebas.js también lo usa.
const fs = require('fs'), path = require('path'), { MARCA } = require('../idioma')

const SRC = path.join(__dirname, '..'), RAIZ = path.join(SRC, '..')
const archivos = (d, ext) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? archivos(path.join(d, e.name), ext) : e.name.endsWith(ext) ? [path.join(d, e.name)] : [])
// t('…'), t("…") o t(`…`) sin ${}: el primer argumento literal (o las dos ramas de un ternario, abajo)
const LLAMADA = /(?<![\w$.])t\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\$]|\\.)*)`)/g
const sinEscapes = s => s.replace(/\\(.)/g, '$1')
// t(cond ? '…' : '…', { n }): las dos ramas
const TERNARIO = /(?<![\w$.])t\(\s*(?:[^'"`()\n?]|'[^'\n]*')*?\?\s*'((?:[^'\\\n]|\\.)*)'\s*:\s*'((?:[^'\\\n]|\\.)*)'/g

const usadas = () => {
  const out = new Map() // clave -> primer archivo donde aparece
  const add = (k, f) => out.has(k) || out.set(k, path.relative(RAIZ, f))
  for (const f of archivos(path.join(SRC, 'vistas'), '.html')) for (const m of fs.readFileSync(f, 'utf8').matchAll(MARCA)) add(m[1], f)
  for (const f of [path.join(RAIZ, 'main.js'), ...archivos(SRC, '.js')]) {
    if (f === __filename || f === require.resolve('../idioma')) continue // los ejemplos de sus comentarios no son textos
    const src = fs.readFileSync(f, 'utf8')
    for (const m of src.matchAll(LLAMADA)) add(sinEscapes(m[1] ?? m[2] ?? m[3]), f)
    for (const m of src.matchAll(TERNARIO)) add(sinEscapes(m[1]), f), add(sinEscapes(m[2]), f)
  }
  return out
}

const vars = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join()
const revisar = () => {
  const en = JSON.parse(fs.readFileSync(path.join(__dirname, 'en.json'), 'utf8')), u = usadas()
  const faltan = [...u].filter(([k]) => !(k in en)).map(([k, f]) => `${k}  (${f})`)
  const sobran = Object.keys(en).filter(k => !u.has(k))
  const malas = Object.entries(en).filter(([k, v]) => typeof v !== 'string' || !v.trim() || vars(k) !== vars(v)
    || [...`'"\`<>&`].some(c => v.includes(c) && !k.includes(c))).map(([k]) => k)
  return { faltan, sobran, malas }
}

module.exports = { usadas, revisar }

if (require.main === module) {
  const { faltan, sobran, malas } = revisar()
  for (const [t, l] of [['Sin traducir en en.json', faltan], ['En en.json pero ya no se usan', sobran], ['Traducciones con comillas, < > o & que el español no tiene, o con otras variables', malas]])
    if (l.length) console.log(`${t}:\n${l.map(k => '  ' + k).join('\n')}\n`)
  if (faltan.length || sobran.length || malas.length) process.exit(1)
  console.log('Traducciones al día')
}
