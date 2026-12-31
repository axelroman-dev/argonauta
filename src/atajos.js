// Los atajos, en un solo lugar: qué combinación tiene cada comando y cuál eligió el usuario (Ajustes › Atajos). De aquí
// salen el teclado (ventana.js), la paleta, el menú de la llave, la ayuda y los textos que nombran un atajo: esos siguen
// escritos con el de siempre («Ctrl+L») y en() pone el actual al mostrarlos. ajustes.json → atajos: { url: 'Ctrl+K',
// imprimir: '' }, solo lo que cambia ('' = sin atajo: la tecla le llega a la página); viaja con el sync.
// Lo que eligió el usuario le gana a los de siempre: si pone Ctrl+P en otro comando, el de imprimir queda sin atajo, y al
// restablecer aquel lo recupera. Fijos: Ctrl+Tab, Ctrl+1…9 y las teclas de dentro de cada vista.
const fs = require('fs'), path = require('path')
const idioma = require('./idioma'), { t } = idioma

const DEF = { // comando -> su atajo de siempre; si hay más, los otros también valen pero no se muestran
  url: ['Ctrl+L'], inicio: ['Alt+Home'], atras: ['Alt+Left'], adelante: ['Alt+Right'], recargar: ['Ctrl+R', 'F5'], 'recargar-forzado': ['Ctrl+Shift+R', 'Ctrl+F5'],
  buscar: ['Ctrl+F', 'Ctrl+Shift+F'], 'otro-host': ['Ctrl+Alt+O'], params: ['Ctrl+Alt+K'], descargas: ['Ctrl+J'], imprimir: ['Ctrl+P'], historial: ['Ctrl+H'],
  marcadores: ['Ctrl+Shift+B'], marcar: ['Ctrl+D'],
  nueva: ['Ctrl+N'], pestana: ['Ctrl+T'], 'pest-siguiente': ['Ctrl+PageDown'], 'pest-anterior': ['Ctrl+PageUp'], 'pest-aparte': [], pestanas: [], aislada: ['Ctrl+Shift+N'], duplicar: ['Ctrl+Alt+N'], cerrar: ['Ctrl+W', 'Ctrl+Shift+W'], reabrir: ['Ctrl+Shift+T'], restaurar: [], encima: ['Ctrl+Shift+A'],
  perfil: ['Ctrl+Alt+P'], sesiones: ['Ctrl+Alt+U'], usuarios: ['Ctrl+U'], 'borrar-datos': ['Ctrl+Shift+Delete'],
  devtools: ['F12', 'Ctrl+Shift+I'], 'devtools-lado': ['Alt+F12', 'Ctrl+Shift+Alt+I'], info: ['Ctrl+Alt+I'], herramientas: [], utilidades: ['Ctrl+Alt+J'], ia: ['Ctrl+Alt+A'],
  agente: [], 'chat-web': [], peticiones: ['Ctrl+Alt+Q'], problemas: [], api: ['Ctrl+Alt+H'], inspector: ['Ctrl+Alt+L'], almacen: ['Ctrl+Alt+S'], reporte: ['Ctrl+Alt+R'],
  'url-red': ['Ctrl+Shift+E'], 'nombre-puerto': [],
  tamano: ['Ctrl+Shift+M'], esquema: ['Ctrl+Shift+D'], red: ['Ctrl+Shift+O'], cpu: ['Ctrl+Shift+C'], region: ['Ctrl+Shift+G'], cors: ['Ctrl+Shift+X'],
  captura: ['Ctrl+Shift+S'], 'captura-entera': ['Ctrl+Shift+Alt+S'], capturas: ['Ctrl+Alt+M'],
  acercar: ['Ctrl+=', 'Ctrl++'], alejar: ['Ctrl+-'], 'zoom-100': ['Ctrl+0'], pantalla: ['F11'], borde: ['Ctrl+B'], 'url-modo': ['Ctrl+Shift+L'],
  paleta: ['Ctrl+Shift+P'], ajustes: ['Ctrl+,'], credenciales: ['Ctrl+Shift+U'], extensiones: ['Ctrl+Shift+K'], boveda: ['Ctrl+Shift+Y'], bloqueador: [],
  'aj-general': [], 'aj-apariencia': [], 'aj-avisos': [], 'aj-perfiles': [], 'aj-barra': [], 'aj-atajos': [], 'aj-busqueda': [], 'aj-historial': [], 'aj-marcadores': [], 'aj-campos': [], 'aj-contrasenas': [], 'aj-sesiones': [], 'aj-mocks': [],
  'aj-bloqueos': [], 'aj-descargas': [], 'aj-ia': [], 'aj-encabezados': [], 'aj-acerca': [],
  ayuda: ['F1'], docs: [], bienvenida: [], novedades: [],
}
const FIJOS = { siguiente: 'Ctrl+Tab', anterior: 'Ctrl+Shift+Tab' }

// La combinación de un evento de teclado de Electron: «Ctrl+Shift+L» ('' si solo hay modificadores o no sirve). En los
// símbolos no cuenta Shift: ya cambió el carácter, y depende del teclado
const TECLAS = { ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', Delete: 'Delete' }
const combo = i => {
  const k = String(i.key || ''), letra = /^\p{L}$/u.test(k), simbolo = !letra && [...k].length === 1 && !/^[\s\d]$/.test(k)
  const base = letra ? k.toUpperCase() : TECLAS[k] || (/^F\d{1,2}$/.test(k) || simbolo || /^\d$/.test(k) ? k : '')
  return base && (i.control || i.meta ? 'Ctrl+' : '') + (i.shift && !simbolo ? 'Shift+' : '') + (i.alt ? 'Alt+' : '') + base
}
const mods = i => (i.control || i.meta ? 'Ctrl+' : '') + (i.shift ? 'Shift+' : '') + (i.alt ? 'Alt+' : '') // lo apretado hasta ahora, al grabar

// Por qué no se puede usar una combinación ('' si se puede)
const EDITAR = /^Ctrl\+([CVXAZY]|Shift\+[VZ])$|^Ctrl\+(Shift\+)?(Left|Right|Up|Down|Home|End|Delete)$/, SUELTAS = new Set(['Ctrl+Shift+Delete'])
const FORMA = /^(Ctrl\+)?(Shift\+)?(Alt\+)?(F\d{1,2}|Left|Right|Up|Down|Home|End|PageUp|PageDown|Insert|Delete|\S)$/u
const rechazo = c => {
  const m = typeof c === 'string' && FORMA.exec(c)
  if (!m) return t('Esa tecla no sirve para un atajo')
  if (!m[1] && !m[3] && !/^F\d/.test(m[4])) return t('Tiene que llevar Ctrl o Alt, o ser una tecla F1 a F12')
  if (/['"`<>&\\{}]/.test(m[4])) return t('Esa tecla no sirve para un atajo')
  if (/^Ctrl\+[1-9]$/.test(c)) return t('{c} es fijo: va a la ventana con ese número', { c })
  if (EDITAR.test(c) && !SUELTAS.has(c)) return t('{c} es para editar texto', { c: ver(c) })
  return ''
}

const NOMBRES = { es: { Delete: 'Supr', Home: 'Inicio', End: 'Fin', PageUp: 'RePág', PageDown: 'AvPág', Insert: 'Ins' }, en: { Delete: 'Del', PageUp: 'PgUp', PageDown: 'PgDn', Insert: 'Ins' } }
const FLECHAS = { Left: '←', Right: '→', Up: '↑', Down: '↓' }
const ver = c => c && c.replace(/[A-Z][A-Za-z]+$/, k => FLECHAS[k] || NOMBRES[idioma.actual]?.[k] || k) // como se muestra: «Ctrl+Shift+Supr», «Alt+←»

const enElectron = !!process.versions.electron && !process.env.ELECTRON_RUN_AS_NODE // si no, la terminal (argo --help)
const elegidos = () => {
  let p; try { p = enElectron ? require('./ajustes').prefs.atajos : JSON.parse(fs.readFileSync(path.join(idioma.dir, 'ajustes.json'), 'utf8')).atajos } catch {}
  return p && typeof p === 'object' && !Array.isArray(p) ? p : NADA
}
const NADA = {}
let hecha = null, de0 = null // la tabla, mientras no cambie lo elegido (save() y reload() de ajustes.js traen otro objeto)
const tabla = () => {
  const e = elegidos(); if (hecha && de0 === e) return hecha
  const por = new Map(), ids = {} // combinación -> comando; comando -> sus combinaciones
  const suyo = id => typeof e[id] === 'string' && (!e[id] || !rechazo(e[id])) // uno mal escrito a mano no cuenta
  for (const id in DEF) if (suyo(id)) { const c = e[id]; ids[id] = c && !por.has(c) ? [c] : []; if (ids[id].length) por.set(c, id) }
  for (const id in DEF) if (!suyo(id)) { ids[id] = DEF[id].filter(c => !por.has(c)); for (const c of ids[id]) por.set(c, id) }
  // Los textos: cada atajo de siempre que ya no es el que se muestra -> el actual
  const cambia = new Map(); for (const id in DEF) if (ids[id][0] !== DEF[id][0]) for (const c of DEF[id]) cambia.set(ver(c), ids[id][0] ? ver(ids[id][0]) : t('sin atajo'))
  const re = cambia.size && new RegExp(`(?<![\\w+])(?:${[...cambia.keys()].sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?!\\w)`, 'g')
  de0 = e; return hecha = { por, ids, cambia, re }
}

const texto = id => FIJOS[id] || ver(tabla().ids[id]?.[0] || '')
const en = s => { const { re, cambia } = tabla(); return re ? String(s).replace(re, x => cambia.get(x)).replace(/([^\s>]+) \/ \1(?![^\s<])/g, '$1') : s } // «K / K», si un comando tenía dos
const de = i => tabla().por.get(combo(i)) || ''
const dueno = c => tabla().por.get(c) || ''
const principal = id => tabla().ids[id]?.[0] || ''
const cambiado = id => id in DEF && principal(id) !== (DEF[id][0] || '')

const A = module.exports = {
  DEF, FIJOS, combo, mods, rechazo, ver, texto, en, de, dueno, principal, cambiado,
  captura: null, // { wc, f(e, i) }: Ajustes › Atajos está grabando una combinación en esa vista (ventana.js le pasa las teclas)
  hay: () => Object.keys(elegidos()).some(id => id in DEF),
  // c: la combinación, o '' para dejarlo sin atajo. Se la quita a quien la haya elegido antes
  poner(id, c) {
    if (!(id in DEF)) return; const mal = c && rechazo(c); if (mal) throw new Error(mal)
    const e = { ...elegidos() }; for (const x in e) if (c && x !== id && e[x] === c) e[x] = ''
    if (c === (DEF[id][0] || '')) delete e[id]; else e[id] = c
    guardar(e)
  },
  restablecer(id) { const e = { ...elegidos() }; if (id) delete e[id]; guardar(id ? e : {}) },
  aplicar() { for (const w of require('./comun').wins) w.atajos() }, // las ventanas abiertas, al día (también cuando llegan del sync)
}
const guardar = e => { require('./ajustes').save({ atajos: Object.keys(e).length ? e : undefined }); A.aplicar() }
