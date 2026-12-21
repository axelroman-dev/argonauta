// Las ventanas de la última vez: { fecha, list: [{ url, perfil, entries, index }], reinicio }. Las del proceso dueño del
// perfil principal, en ~/.config/argonauta/ventanas.json; y las de cada perfil con nombre, además, entre sus datos (antes
// solo lo primero: lo que se cerraba en un argonauta abierto con --perfil no quedaba, y se ofrecía lo viejo del principal).
// La ventana en blanco las ofrece si se elige en Ajustes › General (ajustes.json → restaurar: true) o tras reiniciar o
// actualizar (reinicio: no las cerró el usuario); con restaurar: 'seguir', la primera del proceso las abre sola. Con permisos 600: el historial puede llevar datos de formularios.
const fs = require('fs'), path = require('path')
const { DIR, datos, readJson, writeJson } = require('./comun')

const VENTANAS = path.join(DIR, 'ventanas.json'), PERFILES = path.join(DIR, 'perfiles')
const archivo = p => p ? path.join(datos(p), 'ventanas.json') : VENTANAS
const leer = p => {
  const { all } = readJson(archivo(p)); if (!Array.isArray(all.list) || !all.list.length) return null
  return p ? { ...all, list: all.list.map(r => ({ ...r, perfil: p })) } : all // el perfil pudo cambiar de nombre
}
// En un perfil, las suyas; en el principal, las más recientes, sean de quien sean (cada una vuelve a su perfil)
const last = p => {
  if (p) return leer(p)
  let l = []; try { l = fs.readdirSync(PERFILES) } catch {}
  return [leer(''), ...l.map(leer)].filter(Boolean).reduce((a, b) => !a || String(b.fecha) > String(a.fecha) ? b : a, null)
}
let porReinicio = false
// principal: este proceso es el dueño del perfil principal. Sin ventanas queda lo anterior
const keep = (list, principal) => {
  if (!principal) list = list.filter(r => r.perfil)
  if (!list.length) return
  const o = { fecha: new Date().toISOString(), ...(porReinicio && { reinicio: true }) }
  if (principal) writeJson(VENTANAS, { ...o, list }, 0o600)
  for (const p of new Set(list.map(r => r.perfil).filter(Boolean))) if (fs.existsSync(path.join(PERFILES, p))) writeJson(archivo(p), { ...o, list: list.filter(r => r.perfil === p) }, 0o600)
}

module.exports = { VENTANAS, archivo, last, keep, reinicio: () => { porReinicio = true } }
