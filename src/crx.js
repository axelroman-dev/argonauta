// Extensiones de la Chrome Web Store, sin dependencias. Corre también fuera de Electron (argo --instalar desde bun).
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib')
const { t } = require('./idioma')

// ~/.config/argonauta (%APPDATA%\argonauta en Windows), el mismo que app.getPath('appData')/argonauta dentro de Electron
const { CFG } = require('./rutas')
const STORE = { react: 'fmkadmapgofadopljbjfkapdkoienihi', vue: 'nhdogjmejiglipccpnnnanhbledajbpd', redux: 'lmhkpmbekcpmknklioeibfkpmmfibljd' }
const storeId = n => STORE[n] || (/^[a-p]{32}$/.test(n) ? n : '') // nombre conocido o id de 32 letras

// Descarga una extensión y la desempaqueta en dest (CRX = cabecera + zip). Escribe en dest.nueva y después la renombra,
// así una descarga fallida no rompe la instalada. Devuelve el manifest.
async function crx(id, dest) {
  const r = await fetch(`https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${process.versions.chrome || '140.0.0.0'}` +
    `&acceptformat=crx2,crx3&x=id%3D${id}%26uc`)
  if (!r.ok) throw new Error(t('la Web Store respondió {s}', { s: r.status }))
  const b = Buffer.from(await r.arrayBuffer())
  if (b.toString('latin1', 0, 4) !== 'Cr24') throw new Error(t('no es una extensión (¿id equivocado?)'))
  const zip = b.subarray(b.readUInt32LE(4) === 3 ? 12 + b.readUInt32LE(8) : 16 + b.readUInt32LE(8) + b.readUInt32LE(12)) // CRX3 o CRX2
  let e = zip.length - 22
  while (e >= 0 && zip.readUInt32LE(e) !== 0x06054b50) e-- // fin del directorio central
  if (e < 0) throw new Error(t('zip dañado'))
  const tmp = dest + '.nueva'
  fs.rmSync(tmp, { recursive: true, force: true })
  for (let p = zip.readUInt32LE(e + 16), n = zip.readUInt16LE(e + 10); n--;) { // cada entrada del directorio central
    const method = zip.readUInt16LE(p + 10), size = zip.readUInt32LE(p + 20), nl = zip.readUInt16LE(p + 28), off = zip.readUInt32LE(p + 42)
    const name = zip.toString('utf8', p + 46, p + 46 + nl)
    p += 46 + nl + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32)
    if (name.endsWith('/') || name.startsWith('_metadata/')) continue // Electron rechaza los nombres que empiezan con _ (salvo _locales)
    const f = path.resolve(tmp, name)
    if (!f.startsWith(path.resolve(tmp) + path.sep)) throw new Error(t('ruta inválida en el zip: {n}', { n: name }))
    const start = off + 30 + zip.readUInt16LE(off + 26) + zip.readUInt16LE(off + 28), data = zip.subarray(start, start + size)
    fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.writeFileSync(f, method === 8 ? zlib.inflateRawSync(data) : data)
  }
  const m = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'))
  fs.rmSync(dest, { recursive: true, force: true })
  fs.renameSync(tmp, dest)
  return m
}

module.exports = { CFG, STORE, storeId, crx }
