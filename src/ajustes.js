// Ajustes: ~/.config/argonauta/ajustes.json, sin interfaz. La URL junto al título (Ctrl+Shift+L o --url=), la última
// ventana (al cerrar) y las extensiones desactivadas (desde el gestor).
const fs = require('fs'), path = require('path')
const { DIR, wins } = require('./comun')

const PREFS = path.join(DIR, 'ajustes.json'), MODES = ['siempre', 'cambio', 'nunca']
const read = (old = {}) => { try { return JSON.parse(fs.readFileSync(PREFS, 'utf8')) } catch { return old } } // si no se puede leer, lo que había

const A = module.exports = {
  MODES,
  prefs: read(), // se lee con ajustes.prefs: save() lo reemplaza
  firstRun: !fs.existsSync(PREFS), // sin ajustes.json: la primera vez que se abre (se muestra la bienvenida)
  urlMode: 'siempre',
  save(patch) { // relee antes de escribir: otro proceso pudo cambiarlo
    A.prefs = { ...read(A.prefs), ...patch }
    try { fs.mkdirSync(path.dirname(PREFS), { recursive: true }); fs.writeFileSync(PREFS, JSON.stringify(A.prefs, null, 2) + '\n') } catch {}
  },
  setUrlMode(m) { A.urlMode = m; A.save({ url: m }); for (const w of wins) w.paint(true) },
}

const once = /^--url=(\w+)$/.exec(process.argv.find(a => a.startsWith('--url=')) || '')?.[1] // --url= vale solo para esta vez
A.urlMode = MODES.includes(once) ? once : MODES.includes(A.prefs.url) ? A.prefs.url : 'siempre'
