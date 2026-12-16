// Idioma de la interfaz (español o inglés), sin Electron: lo usa también la terminal (bun/node).
// La clave de cada texto es el español (estilo gettext) y idiomas/<idioma>.json da la traducción: si falta, se ve el
// español. En las vistas, los textos van marcados {{Ajustes}} (vistas.js los reemplaza al armar la data: URL); en el
// código, t('Ajustes') o t('{n} conflictos', { n }). Los plurales son claves aparte.
// Se elige en Ajustes › General (ajustes.json: idioma auto, es o en; sin elegir, inglés; no viaja con el sync) y vale al
// reiniciar.
const fs = require('fs'), path = require('path'), { CFG } = require('./rutas')

const IDIOMAS = ['es', 'en'], OPCIONES = ['auto', ...IDIOMAS]
const leer = n => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'idiomas', n + '.json'), 'utf8')) } catch { return {} } }

// El del sistema: LC_ALL, LC_MESSAGES o LANG (Linux; también lo que usa Chromium), si no el de Intl (Windows). Español
// si empieza con «es», si no inglés
const sistema = () => {
  const v = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG
  const l = v && !/^(C|POSIX)([.@]|$)/.test(v) ? v : Intl.DateTimeFormat().resolvedOptions().locale
  return /^es([-_.@]|$)/i.test(l) ? 'es' : 'en'
}

let actual = null, dic = null
const I = module.exports = {
  IDIOMAS, OPCIONES, sistema,
  dir: CFG(), // la carpeta de ajustes.json: comun.js pone la de Electron (las pruebas la cambian con app.setPath)
  // Lo elegido en ajustes.json. El inglés es el principal: sin elección (o con una que no se entiende), inglés aunque el
  // sistema esté en español (elección del usuario); «auto» sigue al sistema
  POR_DEFECTO: 'en',
  eleccion() {
    try { const v = JSON.parse(fs.readFileSync(path.join(I.dir, 'ajustes.json'), 'utf8')).idioma; return OPCIONES.includes(v) ? v : I.POR_DEFECTO } catch { return I.POR_DEFECTO }
  },
  // El que da esa elección (el que tendría al reiniciar)
  resolver: (e = I.eleccion()) => e === 'auto' ? sistema() : e,
  // El de este proceso: se decide la primera vez y no cambia hasta reiniciar. ARGONAUTA_IDIOMA lo fuerza (las pruebas
  // corren en español)
  get actual() { return actual ||= IDIOMAS.includes(process.env.ARGONAUTA_IDIOMA) ? process.env.ARGONAUTA_IDIOMA : I.resolver() },
  t(s, vars) {
    dic ||= leer(I.actual)
    const r = typeof dic[s] === 'string' && dic[s] ? dic[s] : s
    return vars ? r.replace(/\{(\w+)\}/g, (x, k) => k in vars ? String(vars[k]) : x) : r
  },
  // Los textos marcados {{…}} de una vista (los de {{=nombre}} son datos que reemplaza vistas.js, no textos)
  vista: html => html.replace(I.MARCA, (x, s) => I.t(s)),
  // {{…}} con el texto adentro, que puede traer variables {n}: en el JS de la vista, $t('{{{n} conflictos}}', { n })
  MARCA: /\{\{(?!=)((?:[^{}\n]|\{\w+\})+?)\}\}/g,
}
