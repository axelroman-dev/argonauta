// Las colecciones de «Probar una API» en el disco: carpetas con una petición por archivo, las mismas que abre Bruno, en
// sus dos formatos: YAML (oc.js: opencollection.yml, el que usa Bruno ahora y el de las nuevas) y .bru (bru.js: bruno.json). Las dos
// tienen un archivo con lo que heredan las de adentro (la colección y cada carpeta) y environments/<nombre>.
// Viven donde el usuario diga (en el repo del proyecto, por ejemplo). En colecciones.json, en los datos del perfil (600),
// solo va lo de esta máquina: qué carpetas están abiertas, el entorno elegido y los valores de las variables secretas,
// que nunca se escriben en la colección. No viaja con el sync: son rutas de este equipo.
const fs = require('fs'), path = require('path')
const { readJson, writeJson, porPerfil } = require('./comun'), { t } = require('./idioma'), bru = require('./bru'), oc = require('./oc')

const PROPIOS = new Set([oc.raiz, oc.carpeta, bru.raiz, bru.carpeta]), MAX = 3000 // peticiones por colección
const existe = f => { try { fs.accessSync(f); return true } catch { return false } }
const lee = f => { try { return fs.readFileSync(f, 'utf8') } catch (e) { if (e.code === 'ENOENT') return ''; throw e } }
const escribe = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', s); fs.renameSync(f + '.tmp', f) }
const archivo = n => { // un nombre cualquiera -> uno de archivo que valga también en Windows
  const s = String(n).replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/^\.+/, '').replace(/[. ]+$/, '').trim().slice(0, 120) || 'sin-nombre'
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? '_' + s : s
}
const libre = (dir, n, ext = '') => { for (let i = 1; ; i++) { const f = path.join(dir, archivo(n) + (i > 1 ? ` ${i}` : '') + ext); if (!existe(f)) return f } }
const dentro = (dir, f) => { const r = path.relative(dir, path.resolve(f)); return !r.startsWith('..') && !path.isAbsolute(r) }

const formato = d => [oc, bru].find(y => existe(path.join(d, y.marca))), F_ = d => formato(d) || bru // el de una colección
const deArchivo = f => f.endsWith(oc.ext) ? oc : bru
const vistos = new Map() // las ya leídas, por ruta: el árbol se rehace seguido y un archivo puede traer ejemplos de varios MB
const resumen = (f, y) => {
  const { mtimeMs, size } = fs.statSync(f), k = mtimeMs + ':' + size, v = vistos.get(f); if (v?.k === k) return v.r
  let r; try { const m = y.leer(lee(f)); r = { nombre: m.nombre, tipo: m.tipo, method: m.method, seq: m.sinOrden ? 1e6 : m.seq } } catch (x) { r = { err: x.message } }
  vistos.set(f, { k, r }); return r
}
const buscar = (d, n = 0) => { // las colecciones que hay dentro de una carpeta
  if (formato(d)) return [d]; if (n > 3) return []
  let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }) } catch {}
  return l.filter(e => e.isDirectory() && !['node_modules', '.git'].includes(e.name)).slice(0, 200).flatMap(e => buscar(path.join(d, e.name), n + 1))
}

const arbol = dir => { // { nombre, items: [{ f, n, dir, items } | { f, n, m: método, err? }] }
  let n = 0; const y = F_(dir)
  const de = (d, nivel) => {
    let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }) } catch { return [] }
    const out = []
    for (const e of l) {
      const f = path.join(d, e.name); if (e.name.startsWith('.') || e.name === 'node_modules' || n >= MAX) continue
      if (e.isDirectory()) { // un enlace simbólico no lo es: no se sigue
        if (nivel > 12 || (!nivel && e.name === 'environments')) continue
        let m = null; try { m = resumen(path.join(f, y.carpeta), y) } catch {}
        const items = de(f, nivel + 1); if (nivel || m || items.length || !fs.readdirSync(f).length) out.push({ f, n: m?.nombre || e.name, seq: m?.seq || 1e6, dir: true, items })
      } else if (e.isFile() && e.name.endsWith(y.ext) && !PROPIOS.has(e.name)) {
        n++; const nom = e.name.slice(0, -4)
        const m = resumen(f, y); if (m.err) { out.push({ f, n: nom, m: '', seq: 1e6, err: m.err }); continue }
        if (y === oc && !m.tipo) continue // otro YAML que está en la carpeta, no una petición
        out.push({ f, n: m.nombre || nom, m: m.method, seq: m.seq, ...(!['http', 'graphql', 'http-request', 'graphql-request'].includes(m.tipo) && { err: t('Solo se admiten peticiones HTTP y GraphQL') }) })
      }
    }
    return out.sort((a, b) => !!b.dir - !!a.dir || a.seq - b.seq || a.n.localeCompare(b.n))
  }
  let nombre = path.basename(dir); try { nombre = y.nombreDe(lee(path.join(dir, y.marca))) || nombre } catch {}
  return { nombre, raiz: path.join(dir, y.raiz), carpeta: y.carpeta, items: de(dir, 0) }
}
const lista = items => items.flatMap(i => i.dir ? lista(i.items) : i.err ? [] : [i]) // las peticiones, en orden

const cadena = (dir, f) => { // lo que hereda una petición: la colección y sus carpetas, de afuera hacia adentro
  const y = F_(dir), out = [], pon = (a, n) => { const s = lee(a); if (s) out.push({ ...y.leer(s), donde: n }) }
  pon(path.join(dir, y.raiz), 'coleccion')
  if (f) { const p = path.relative(dir, path.dirname(f)).split(path.sep).filter(Boolean); p.forEach((x, i) => pon(path.join(dir, ...p.slice(0, i + 1), y.carpeta), 'carpeta')) }
  return out
}
const dotenv = dir => Object.fromEntries(lee(path.join(dir, '.env')).split(/\r?\n/).map(l => /^\s*(?:export\s+)?([\w.-]+)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map(m => ['process.env.' + m[1], m[2].replace(/^(["'])(.*)\1$/, '$2')]))

module.exports = porPerfil(base => {
  const F = path.join(base, 'colecciones.json')
  const todo = () => { const { all, err } = readJson(F); if (err) throw new Error(err); return { lista: [], entorno: {}, secretos: {}, ...all } }
  const guarda = g => { const o = todo(); g(o); writeJson(F, o, 0o600) }
  const suya = f => { const c = todo().lista.filter(d => dentro(d, f)).sort((a, b) => b.length - a.length)[0]; if (!c) throw new Error(t('Ese archivo no es de una colección abierta')); return c } // la vista manda rutas: solo las de una colección abierta
  const envDir = d => path.join(d, 'environments'), envF = (d, n) => path.join(envDir(d), archivo(n) + F_(d).ext)
  const entornos = d => { try { return fs.readdirSync(envDir(d)).filter(x => x.endsWith(F_(d).ext)).map(x => x.slice(0, -4)).sort() } catch { return [] } }
  const entorno = (d, n) => { const s = todo().secretos[d]?.[n] || {}; return F_(d).leerEntorno(lee(envF(d, n))).map(v => v.secreta ? { ...v, v: s[v.n] || '' } : v) }
  const conBase = (d, n, ya = []) => { const p = F_(d).extiende(lee(envF(d, n))); return [...(p && !ya.includes(p) && p !== n && existe(envF(d, p)) ? conBase(d, p, [...ya, n]) : []), ...entorno(d, n)] } // un entorno puede extender a otro
  return {
    F, suya,
    estado: () => { const o = todo(); return o.lista.map(d => { const es = entornos(d); return existe(d) ? { dir: d, ...arbol(d), entornos: es, entorno: es.includes(o.entorno[d]) ? o.entorno[d] : '' } : { dir: d, nombre: path.basename(d), items: [], entornos: [], entorno: '', falta: true } }) },
    abrir: d => { // una colección, una carpeta de adentro de una, o una con varias; -> las que abrió
      let l = []; for (let p = d; !l.length; p = path.dirname(p)) { if (formato(p)) l = [p]; if (p === path.dirname(p)) break }
      if (!l.length) l = buscar(d); if (!l.length) throw new Error(t('Esta carpeta no tiene ninguna colección de Bruno (falta opencollection.yml o bruno.json)'))
      guarda(o => { for (const c of l) if (!o.lista.includes(c)) o.lista.push(c) }); return l
    },
    crear: (padre, nombre) => {
      const d = libre(padre, nombre); fs.mkdirSync(d, { recursive: true })
      escribe(path.join(d, oc.marca), oc.nuevaColeccion(nombre))
      if (!existe(path.join(d, '.gitignore'))) escribe(path.join(d, '.gitignore'), '.env\n')
      guarda(o => o.lista.push(d)); return d
    },
    quitar: d => guarda(o => { o.lista = o.lista.filter(x => x !== d); delete o.entorno[d]; delete o.secretos[d] }), // sus archivos se quedan
    leer: f => { suya(f); const s = PROPIOS.has(path.basename(f)) ? lee(f) : fs.readFileSync(f, 'utf8'); const y = deArchivo(f); return { m: y.leer(s), base: s, scripts: s ? y.sinEjecutar(s) : [] } },
    guardar: (f, m, vio, forzar) => { // vio: el archivo como estaba al abrirlo; si cambió por fuera (git, Bruno), no se pisa
      suya(f); const hay = lee(f); if (!forzar && hay !== vio) return { cambio: true }
      const y = deArchivo(f), s = y.escribir(y === oc && !hay && !m.nombre ? { ...m, nombre: path.basename(path.dirname(f)) } : m, hay); escribe(f, s); return { base: s }
    },
    nueva: (dir, m, de = '') => { // de: el archivo que se copia
      const y = F_(suya(dir)), f = libre(dir, m.nombre, y.ext), s = y.escribir({ ...m, seq: Math.max(0, ...arbol(dir).items.filter(i => !i.dir && i.seq < 1e6).map(i => i.seq)) + 1 }, de); escribe(f, s); return f
    },
    carpeta: (dir, nombre) => { const y = F_(suya(dir)), d = libre(dir, nombre); fs.mkdirSync(d); escribe(path.join(d, y.carpeta), y.nuevaCarpeta(nombre)); return d },
    renombrar: (f, nombre) => { // el nombre de adentro y el del archivo; -> la ruta nueva
      const d = suya(f), y = F_(d); if (f === d) throw new Error('raíz'); const esDir = fs.statSync(f).isDirectory(), a = esDir ? path.join(f, y.carpeta) : f, s = lee(a)
      if (s) escribe(a, y.renombrar(s, nombre))
      const n = path.join(path.dirname(f), archivo(nombre) + (esDir ? '' : y.ext)); if (n === f) return f
      const a2 = existe(n) && n.toLowerCase() !== f.toLowerCase() ? libre(path.dirname(f), nombre, esDir ? '' : y.ext) : n; fs.renameSync(f, a2); return a2
    },
    mover: (f, dir) => { // a otra carpeta de la misma colección; -> la ruta nueva
      const d = suya(f); if (f === d || suya(dir) !== d || dentro(f, dir)) throw new Error(t('No se puede mover ahí')); if (path.dirname(f) === dir) return f
      const e = fs.statSync(f).isDirectory() ? '' : F_(d).ext, n = libre(dir, path.basename(f, e), e); fs.renameSync(f, n); return n
    },
    entornos, entorno,
    elegir: (d, n) => guarda(o => { o.entorno[d] = n }),
    guardarEntorno: (d, n, l) => {
      if (suya(d) !== d) throw new Error(d); const f = envF(d, n); escribe(f, F_(d).escribirEntorno(l, lee(f), n))
      guarda(o => { (o.secretos[d] ||= {})[archivo(n)] = Object.fromEntries(l.filter(v => v.secreta && v.n && v.v).map(v => [v.n, v.v])) })
    },
    borrarEntorno: (d, n) => { if (suya(d) !== d) throw new Error(d); const f = envF(d, n); guarda(o => { delete o.secretos[d]?.[n]; if (o.entorno[d] === n) delete o.entorno[d] }); return f },
    contexto: (d, f) => { const n = todo().entorno[d]; return { cadena: cadena(d, f), entorno: n && existe(envF(d, n)) ? conBase(d, n) : [], env: dotenv(d), dir: d } },
    lista: d => { const c = suya(d); const busca = l => { for (const i of l) if (i.dir) { if (i.f === d) return i.items; const x = busca(i.items); if (x) return x } }; const a = arbol(c).items; return lista(d === c ? a : busca(a) || []) },
  }
})
Object.assign(module.exports, { archivo, dentro })
