// Historial de localhost: solo con el perfil persistente, en ~/.config/argonauta/localhost/historial.json
// ([{ u, t }], lo último primero). Los sitios externos no dejan rastro.
const fs = require('fs'), path = require('path')
const { LOCAL } = require('./perfiles')

const HIST = path.join(LOCAL, 'historial.json')
let seen = null, timer = null

const visits = () => seen ??= (() => {
  try { const l = JSON.parse(fs.readFileSync(HIST, 'utf8')); return Array.isArray(l) ? l : [] } catch { return [] }
})()
const save = () => {
  clearTimeout(timer); timer = null
  try { fs.writeFileSync(HIST + '.tmp', JSON.stringify(seen)); fs.renameSync(HIST + '.tmp', HIST) } catch {}
}
const later = () => { clearTimeout(timer); timer = setTimeout(save, 1000) } // se agrupan las escrituras
process.on('exit', () => timer && save())

const remember = (u, t) => { // al navegar y al cambiar el título; sin #hash
  u = u.replace(/#.*$/, '')
  const l = visits(), i = l.findIndex(x => x.u === u), x = i >= 0 ? l.splice(i, 1)[0] : { u, t: '' }
  if (t) x.t = t
  l.unshift(x); l.length = Math.min(l.length, 300); later()
}
const forget = u => { const l = visits(), i = l.findIndex(x => x.u === u); if (i >= 0) l.splice(i, 1), later() }
const clear = () => { visits().length = 0; save() }
// Para mostrarlo (Ajustes › Historial): se relee del disco si no hay nada pendiente de escribir, por si lo cambió otro proceso
const fresh = () => { if (!timer) seen = null; return visits() }

module.exports = { HIST, visits, remember, forget, clear, fresh }
