// Qué botones se ven en la barra de título: clic derecho en cualquiera de ellos, o Ajustes › Apariencia (un editor visual). ajustes.json →
// barra: { her: false }, de la máquina (no viaja con el sync); el del chat, en ia.boton, como siempre (ia.js). Ocultos,
// siguen sus atajos y la paleta. Cerrar no se puede ocultar. Su orden y su lado, en barraOrden: ['nav', …, '|', 'mk', …] (lo de
// antes de '|', a la izquierda); se arrastran en Ajustes › Apariencia. El título y minimizar/maximizar no se mueven.
const { Menu } = require('electron')
const { t } = require('./idioma'), ajustes = require('./ajustes'), ia = require('./ia'), { wins, real } = require('./comun')
const atajosM = require('./atajos')

const BOTONES = [ // [clave, nombre, atajo]
  ['tit', t('Título de la página'), t('Junto a la URL')], // apagado por defecto: sin URL a la vista, sale igual
  ['nav', t('Atrás y adelante'), 'Alt+← / Alt+→'],
  ['rec', t('Recargar'), 'Ctrl+R'],
  ['ini', t('Inicio (la casa)'), t('Alt+Inicio')],
  ['inf', t('Información de la página'), 'Ctrl+Alt+I'],
  ['her', t('Herramientas de desarrollo'), t('También en la paleta')],
  ['uti', t('Utilidades'), 'Ctrl+Alt+J'],
  ['ia', t('Chat con IA'), 'Ctrl+Alt+A'],
  ['mk', t('Marcador (la estrella)'), 'Ctrl+D'],
  ['des', t('Descargas'), 'Ctrl+J'],
  ['ajus', t('Ajustes'), 'Ctrl+,'],
  ['mm', t('Minimizar y maximizar'), t('Desde el escritorio')],
]
const ve = k => k === 'ia' ? ia.boton() : k === 'tit' ? ajustes.prefs.barra?.tit === true : ajustes.prefs.barra?.[k] !== false
const poner = (k, on) => {
  if (!BOTONES.some(b => b[0] === k)) return
  if (k === 'ia') return ia.ponerBoton(on) // repinta
  ajustes.save({ barra: { ...ajustes.prefs.barra, [k]: !!on } }); for (const w of wins) w.paint()
}
const ORDEN = ['nav', 'rec', 'ini', 'inf', 'her', 'uti', 'ia', '|', 'mk', 'des', 'ajus']
const valido = l => Array.isArray(l) && l.length === ORDEN.length && ORDEN.every(k => l.includes(k))
const orden = () => { // el del usuario; un botón que no conocía (de una versión nueva), en su lado
  const l = [...new Set(Array.isArray(ajustes.prefs.barraOrden) ? ajustes.prefs.barraOrden : [])].filter(k => ORDEN.includes(k)); if (!l.includes('|')) return ORDEN
  for (const k of ORDEN) if (!l.includes(k)) ORDEN.indexOf(k) < ORDEN.indexOf('|') ? l.splice(l.indexOf('|'), 0, k) : l.push(k)
  return l
}
const ordenar = l => { // null: el de siempre
  if (l !== null && !valido(l)) return
  ajustes.save({ barraOrden: l === null || l.join() === ORDEN.join() ? undefined : l }); for (const w of wins) w.paint()
}
const restablecer = () => { // la de siempre: el orden y los botones (también el del chat)
  ajustes.save({ barra: undefined, barraOrden: undefined }); if (!ia.boton()) ia.ponerBoton(true); for (const w of wins) w.paint()
}
const lista = () => BOTONES.map(([k, n, d]) => ({ k, n, d: atajosM.en(d), on: ve(k) }))
const ocultos = () => BOTONES.map(b => b[0]).filter(k => !ve(k))
const menu = (win, abrirAjustes) => Menu.buildFromTemplate([
  ...lista().map(b => ({ label: b.n, type: 'checkbox', checked: b.on, click: () => poner(b.k, !ve(b.k)) })),
  { type: 'separator' }, { label: t('Personalizar la barra…'), click: abrirAjustes },
]).popup({ window: real(win) })

module.exports = { restablecer, orden, ordenar, lista, poner, ve, ocultos, menu }
