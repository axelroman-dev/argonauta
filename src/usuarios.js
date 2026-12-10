// Usuarios de prueba: ~/.config/argonauta/usuarios.json, { "host:puerto": [{ nombre, usuario, clave }] }, a mano o con la llave.
// En un login se ofrece un desplegable (selector.js); la página solo recibe nombre y usuario, y la clave se escribe al elegir.
const fs = require('fs'), path = require('path')
const { DIR } = require('./comun')

const USERS = path.join(DIR, 'usuarios.json')
let loose = false // usuarios.json legible por otros usuarios del sistema

const readUsers = () => { // { all } o { all: {}, err } si el archivo no es JSON válido (entonces no se sobrescribe)
  try {
    const all = JSON.parse(fs.readFileSync(USERS, 'utf8')); loose = !!(fs.statSync(USERS).mode & 0o077)
    return all && typeof all === 'object' && !Array.isArray(all) ? { all } : { all: {}, err: `${USERS}: no es un objeto` }
  } catch (e) { return e.code === 'ENOENT' ? { all: {} } : { all: {}, err: `${USERS}: ${e.message}` } }
}
const usersFor = u => {
  if (!/^https?:/.test(u)) return []
  const { all, err } = readUsers(); if (err) console.error(`argonauta: ${err}`)
  const { host, hostname } = new URL(u), l = all[host] || all[hostname]
  return Array.isArray(l) ? l : []
}
const saveUsers = all => { // escritura atómica y con permisos 600
  const tmp = USERS + '.tmp'
  fs.mkdirSync(path.dirname(USERS), { recursive: true })
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2) + '\n', { mode: 0o600 }); fs.chmodSync(tmp, 0o600); fs.renameSync(tmp, USERS)
  loose = false
}

module.exports = { USERS, readUsers, usersFor, saveUsers, loose: () => loose }
