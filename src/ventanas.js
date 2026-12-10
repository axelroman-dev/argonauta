// Las ventanas de la última vez: ~/.config/argonauta/ventanas.json, { fecha, list: [{ url, perfil, entries, index }] }.
// Las guarda al salir el proceso dueño del perfil de localhost (si cada proceso escribiera, se pisarían); al abrir argo
// sin URL, la ventana en blanco ofrece restaurarlas. Con permisos 600: el historial puede llevar datos de formularios.
const path = require('path')
const { DIR, readJson, writeJson } = require('./comun')

const VENTANAS = path.join(DIR, 'ventanas.json')
const last = () => { const { all } = readJson(VENTANAS); return Array.isArray(all.list) && all.list.length ? all : null }
const keep = list => { if (list.length) writeJson(VENTANAS, { fecha: new Date().toISOString(), list }, 0o600) } // sin ventanas: queda la anterior

module.exports = { VENTANAS, last, keep }
