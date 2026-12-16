// Marcadores: ~/.config/argonauta/marcadores.json, un árbol que se puede editar a mano:
//   [{ "nombre": "Panel", "url": "http://localhost:5173/" }, { "carpeta": "Cliente A", "marcadores": [ … ] }]
// Son de todos los perfiles (también los sitios externos): los guarda el usuario, no son un rastro como el historial.
// Ctrl+D guarda la página o edita su marcador (marcar.html: nombre, URL y carpeta); Ajustes › Marcadores los organiza.
const fs = require('fs'), path = require('path')
const { t } = require('./idioma')
const { writeJson, porPerfil } = require('./comun')

const isDir = x => Array.isArray(x?.marcadores)

// Solo lo que se entiende: marcadores con URL y carpetas con nombre (hasta 10 niveles)
const clean = (l, d = 0) => !Array.isArray(l) || d > 10 ? [] : l.flatMap(x =>
  isDir(x) ? [{ carpeta: String(x.carpeta ?? '').trim() || 'Carpeta', marcadores: clean(x.marcadores, d + 1) }]
  : typeof x?.url === 'string' && x.url.trim() ? [{ nombre: String(x.nombre ?? '').trim(), url: x.url.trim() }] : [])

module.exports = porPerfil(dir => { // de un perfil (como en Firefox, cada uno los suyos): marcadores.json en su carpeta
const MARCADORES = path.join(dir, 'marcadores.json')
// { list, err }: se relee solo si el archivo cambió (otro proceso, o a mano); err: no es JSON válido (no se sobrescribe)
let cache = null, at = 0
const read = () => {
  let m; try { m = fs.statSync(MARCADORES).mtimeMs } catch { cache = null; return { list: [] } }
  if (cache && m === at) return cache
  try {
    const l = JSON.parse(fs.readFileSync(MARCADORES, 'utf8'))
    cache = Array.isArray(l) ? { list: clean(l) } : { list: [], err: t('{f}: no es una lista', { f: MARCADORES }) }
  } catch (e) { cache = { list: [], err: `${MARCADORES}: ${e.message}` } }
  at = m; return cache
}
const write = l => {
  const { err } = read(); if (err) throw new Error(err)
  writeJson(MARCADORES, clean(l)); cache = null
}
const copy = () => { const { list, err } = read(); if (err) throw new Error(err); return structuredClone(list) }

// En orden: [{ n, u, f: «Cliente A › API» }] (f vacío: fuera de las carpetas); folders: los caminos de las carpetas
const flat = (l = read().list, p = []) => l.flatMap(x => isDir(x) ? flat(x.marcadores, [...p, x.carpeta]) : [{ n: x.nombre, u: x.url, f: p.join(' › ') }])
const folders = (l = read().list, p = []) => l.flatMap(x => isDir(x) ? [[...p, x.carpeta], ...folders(x.marcadores, [...p, x.carpeta])] : [])
const find = u => !!u && flat().find(x => x.u === u)

const drop = (l, u) => l.filter(x => isDir(x) ? (x.marcadores = drop(x.marcadores, u), true) : x.url !== u)
// Guarda u en la carpeta del camino dir (la crea si hace falta), al final; si ya estaba en otra, la mueve
const add = (u, nombre, dir = []) => {
  let l = drop(copy(), u); const root = l
  for (const name of dir) {
    let f = l.find(x => isDir(x) && x.carpeta === name)
    if (!f) l.push(f = { carpeta: name, marcadores: [] })
    l = f.marcadores
  }
  l.push({ nombre, url: u }); write(root)
}
const remove = u => write(drop(copy(), u))
// Guardar desde el formulario (marcar.html): old, la URL que tenía (o '' si es nuevo). En la misma carpeta queda en su
// lugar (con el nombre y la URL nuevos); en otra, se mueve al final de esa (creándola). Otro marcador con la URL nueva
// se reemplaza: no quedan dos iguales
const save = (old, { nombre, url, dir = [] }) => {
  const now = old && find(old), same = now && now.f === dir.join(' › ')
  if (!same) { const root = drop(copy(), old || url); write(root); return add(url, nombre, dir) }
  const fix = l => l.flatMap(x => isDir(x) ? [(x.marcadores = fix(x.marcadores), x)] : x.url === old ? [{ nombre, url }] : x.url === url ? [] : [x])
  write(fix(copy()))
}

return { MARCADORES, read, write, flat, folders, find, add, remove, save }
})
