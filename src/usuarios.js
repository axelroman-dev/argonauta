// Usuarios de prueba: ~/.config/argonauta/usuarios.json, { "host:puerto": [{ nombre, usuario, clave }] }, a mano o en Ajustes › Usuarios de prueba.
// En un login se ofrece un desplegable (selector.js); la página solo recibe nombre y usuario, y la clave se escribe al elegir.
const fs = require('fs'), path = require('path')
const { readJson, writeJson, porPerfil } = require('./comun')

module.exports = porPerfil(dir => { // de un perfil: usuarios.json en su carpeta
const USERS = path.join(dir, 'usuarios.json')
let loose = false // usuarios.json legible por otros usuarios del sistema

const readUsers = () => { // { all } o { all: {}, err } si el archivo no es JSON válido (entonces no se sobrescribe)
  const r = readJson(USERS)
  try { loose = process.platform !== 'win32' && !!(fs.statSync(USERS).mode & 0o077) } catch {} // Windows no tiene esos permisos
  return r
}
const usersFor = u => {
  if (!/^https?:/.test(u)) return []
  const { all, err } = readUsers(); if (err) console.error(`argonauta: ${err}`)
  const { host, hostname } = new URL(u), l = all[host] || all[hostname]
  return Array.isArray(l) ? l : []
}
const saveUsers = all => { writeJson(USERS, all, 0o600); loose = false } // con permisos 600

return { USERS, readUsers, usersFor, saveUsers, loose: () => loose }
})
