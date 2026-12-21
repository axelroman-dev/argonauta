// Las colecciones de «Probar una API» en el disco: carpetas con archivos .bru (bru.js), las mismas que abre Bruno. Una
// petición por archivo, collection.bru y folder.bru con lo que heredan las de adentro, y environments/<nombre>.bru.
// Viven donde el usuario diga (en el repo del proyecto, por ejemplo). En colecciones.json, en los datos del perfil (600),
// solo va lo de esta máquina: qué carpetas están abiertas, el entorno elegido y los valores de las variables secretas,
// que nunca se escriben en la colección. No viaja con el sync: son rutas de este equipo.
const fs = require('fs'), path = require('path')
const { readJson, writeJson, porPerfil } = require('./comun'), { t } = require('./idioma'), bru = require('./bru')

const PROPIOS = new Set(['collection.bru', 'folder.bru']), MAX = 3000 // peticiones por colección
const existe = f => { try { fs.accessSync(f); return true } catch { return false } }
const lee = f => { try { return fs.readFileSync(f, 'utf8') } catch (e) { if (e.code === 'ENOENT') return ''; throw e } }
const escribe = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', s); fs.renameSync(f + '.tmp', f) }
const archivo = n => { // un nombre cualquiera -> uno de archivo que valga también en Windows
  const s = String(n).replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^\.+/, '').replace(/[. ]+$/, '').trim().slice(0, 120) || 'sin-nombre'
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? '_' + s : s
}
const libre = (dir, n, ext = '') => { for (let i = 1; ; i++) { const f = path.join(dir, archivo(n) + (i > 1 ? ` ${i}` : '') + ext); if (!existe(f)) return f } }
const dentro = (dir, f) => { const r = path.relative(dir, path.resolve(f)); return !r.startsWith('..') && !path.isAbsolute(r) }

const arbol = dir => { // { nombre, items: [{ f, n, dir, items } | { f, n, m: método, err? }] }
  let n = 0
  const de = (d, nivel) => {
    let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }) } catch { return [] }
    const out = []
    for (const e of l) {
      const f = path.join(d, e.name); if (e.name.startsWith('.') || e.name === 'node_modules' || n >= MAX) continue
      if (e.isDirectory()) { // un enlace simbólico no lo es: no se sigue
        if (nivel > 12 || (!nivel && e.name === 'environments')) continue
        let m = null; try { const s = lee(path.join(f, 'folder.bru')); m = s && bru.leer(s) } catch {}
        const items = de(f, nivel + 1); if (nivel || m || items.length || !fs.readdirSync(f).length) out.push({ f, n: m?.nombre || e.name, seq: m?.seq || 1e6, dir: true, items })
      } else if (e.isFile() && e.name.endsWith('.bru') && !PROPIOS.has(e.name)) {
        n++; const nom = e.name.slice(0, -4)
        try { const m = bru.leer(lee(f)); out.push({ f, n: m.nombre || nom, m: m.method, seq: m.seq, ...(!['http', 'graphql', 'http-request', 'graphql-request'].includes(m.tipo) && { err: t('Solo se admiten peticiones HTTP y GraphQL') }) }) } catch (x) { out.push({ f, n: nom, m: '', seq: 1e6, err: x.message }) }
      }
    }
    return out.sort((a, b) => !!b.dir - !!a.dir || a.seq - b.seq || a.n.localeCompare(b.n))
  }
  let nombre = path.basename(dir); try { nombre = JSON.parse(lee(path.join(dir, 'bruno.json'))).name || nombre } catch {}
  return { nombre, items: de(dir, 0) }
}
const lista = items => items.flatMap(i => i.dir ? lista(i.items) : i.err ? [] : [i]) // las peticiones, en orden

const cadena = (dir, f) => { // lo que hereda una petición: la colección y sus carpetas, de afuera hacia adentro
  const out = [], pon = (a, n) => { const s = lee(a); if (s) out.push({ ...bru.leer(s), donde: n }) }
  pon(path.join(dir, 'collection.bru'), 'coleccion')
  if (f) { const p = path.relative(dir, path.dirname(f)).split(path.sep).filter(Boolean); p.forEach((x, i) => pon(path.join(dir, ...p.slice(0, i + 1), 'folder.bru'), 'carpeta')) }
  return out
}
const dotenv = dir => Object.fromEntries(lee(path.join(dir, '.env')).split(/\r?\n/).map(l => /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map(m => ['process.env.' + m[1], m[2].replace(/^(["'])(.*)\1$/, '$2')]))

module.exports = porPerfil(base => {
  const F = path.join(base, 'colecciones.json')
  const todo = () => { const { all, err } = readJson(F); if (err) throw new Error(err); return { lista: [], entorno: {}, secretos: {}, ...all } }
  const guarda = g => { const o = todo(); g(o); writeJson(F, o, 0o600) }
  const suya = f => { const c = todo().lista.filter(d => dentro(d, f)).sort((a, b) => b.length - a.length)[0]; if (!c) throw new Error(t('Ese archivo no es de una colección abierta')); return c } // la vista manda rutas: solo las de una colección abierta
  const envDir = d => path.join(d, 'environments'), envF = (d, n) => path.join(envDir(d), archivo(n) + '.bru')
  const entornos = d => { try { return fs.readdirSync(envDir(d)).filter(x => x.endsWith('.bru')).map(x => x.slice(0, -4)).sort() } catch { return [] } }
  const entorno = (d, n) => { const s = todo().secretos[d]?.[n] || {}; return bru.leerEntorno(lee(envF(d, n))).map(v => v.secreta ? { ...v, v: s[v.n] || '' } : v) }
  return {
    F, suya,
    estado: () => { const o = todo(); return o.lista.map(d => { const es = entornos(d); return existe(d) ? { dir: d, ...arbol(d), entornos: es, entorno: es.includes(o.entorno[d]) ? o.entorno[d] : '' } : { dir: d, nombre: path.basename(d), items: [], entornos: [], entorno: '', falta: true } }) },
    abrir: d => { // una carpeta que ya es una colección (o de adentro de una)
      if (!existe(path.join(d, 'bruno.json'))) throw new Error(existe(path.join(d, 'opencollection.yml')) ? t('Esta colección usa el formato YAML de Bruno: argonauta abre el de archivos .bru') : t('Esta carpeta no tiene una colección (falta bruno.json)'))
      guarda(o => { if (!o.lista.includes(d)) o.lista.push(d) }); return d
    },
    crear: (padre, nombre) => {
      const d = libre(padre, nombre); fs.mkdirSync(d, { recursive: true })
      escribe(path.join(d, 'bruno.json'), JSON.stringify({ version: '1', name: nombre, type: 'collection', ignore: ['node_modules', '.git'] }, null, 2) + '\n')
      if (!existe(path.join(d, '.gitignore'))) escribe(path.join(d, '.gitignore'), '.env\n')
      guarda(o => o.lista.push(d)); return d
    },
    quitar: d => guarda(o => { o.lista = o.lista.filter(x => x !== d); delete o.entorno[d]; delete o.secretos[d] }), // sus archivos se quedan
    leer: f => { suya(f); const s = PROPIOS.has(path.basename(f)) ? lee(f) : fs.readFileSync(f, 'utf8'); return { m: bru.leer(s), base: s, scripts: bru.sinEjecutar(s) } },
    guardar: (f, m, vio, forzar) => { // vio: el archivo como estaba al abrirlo; si cambió por fuera (git, Bruno), no se pisa
      suya(f); const hay = lee(f); if (!forzar && hay !== vio) return { cambio: true }
      const s = bru.escribir(m, hay); escribe(f, s); return { base: s }
    },
    nueva: (dir, m) => { suya(dir); const f = libre(dir, m.nombre, '.bru'), s = bru.escribir({ ...m, seq: Math.max(0, ...arbol(dir).items.filter(i => !i.dir && i.seq < 1e6).map(i => i.seq)) + 1 }); escribe(f, s); return f },
    carpeta: (dir, nombre) => { suya(dir); const d = libre(dir, nombre); fs.mkdirSync(d); escribe(path.join(d, 'folder.bru'), `meta {\n  name: ${nombre}\n}\n`); return d },
    renombrar: (f, nombre) => { // el nombre de adentro y el del archivo; -> la ruta nueva
      const d = suya(f); if (f === d) throw new Error('raíz'); const esDir = fs.statSync(f).isDirectory(), a = esDir ? path.join(f, 'folder.bru') : f, s = lee(a)
      if (s) { const m = bru.leer(s); escribe(a, esDir ? s.replace(/^(\s*name:).*$/m, () => `  name: ${nombre}`) : bru.escribir({ ...m, nombre }, s)) }
      const n = path.join(path.dirname(f), archivo(nombre) + (esDir ? '' : '.bru')); if (n === f) return f
      const a2 = existe(n) && n.toLowerCase() !== f.toLowerCase() ? libre(path.dirname(f), nombre, esDir ? '' : '.bru') : n; fs.renameSync(f, a2); return a2
    },
    mover: (f, dir) => { // a otra carpeta de la misma colección; -> la ruta nueva
      const d = suya(f); if (f === d || suya(dir) !== d || dentro(f, dir)) throw new Error(t('No se puede mover ahí')); if (path.dirname(f) === dir) return f
      const e = fs.statSync(f).isDirectory() ? '' : '.bru', n = libre(dir, path.basename(f, e), e); fs.renameSync(f, n); return n
    },
    entornos, entorno,
    elegir: (d, n) => guarda(o => { o.entorno[d] = n }),
    guardarEntorno: (d, n, l) => {
      if (suya(d) !== d) throw new Error(d); const f = envF(d, n); escribe(f, bru.escribirEntorno(l, lee(f)))
      guarda(o => { (o.secretos[d] ||= {})[archivo(n)] = Object.fromEntries(l.filter(v => v.secreta && v.n && v.v).map(v => [v.n, v.v])) })
    },
    borrarEntorno: (d, n) => { if (suya(d) !== d) throw new Error(d); const f = envF(d, n); guarda(o => { delete o.secretos[d]?.[n]; if (o.entorno[d] === n) delete o.entorno[d] }); return f },
    contexto: (d, f) => { const n = todo().entorno[d]; return { cadena: cadena(d, f), entorno: n && existe(envF(d, n)) ? entorno(d, n) : [], env: dotenv(d), dir: d } },
    lista: d => { const c = suya(d); const busca = l => { for (const i of l) if (i.dir) { if (i.f === d) return i.items; const x = busca(i.items); if (x) return x } }; const a = arbol(c).items; return lista(d === c ? a : busca(a) || []) },
  }
})
Object.assign(module.exports, { archivo, dentro })
