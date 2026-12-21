// Qué botones se ven en la barra de título: clic derecho en cualquiera de ellos, o Ajustes › General. ajustes.json →
// barra: { her: false }, de la máquina (no viaja con el sync); el del chat, en ia.boton, como siempre (ia.js). Ocultos,
// siguen sus atajos y la paleta. Cerrar no se puede ocultar.
const { Menu } = require('electron')
const { t } = require('./idioma'), ajustes = require('./ajustes'), ia = require('./ia'), { wins } = require('./comun')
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
const lista = () => BOTONES.map(([k, n, d]) => ({ k, n, d: atajosM.en(d), on: ve(k) }))
const ocultos = () => BOTONES.map(b => b[0]).filter(k => !ve(k))
const menu = (win, abrirAjustes) => Menu.buildFromTemplate([
  ...lista().map(b => ({ label: b.n, type: 'checkbox', checked: b.on, click: () => poner(b.k, !ve(b.k)) })),
  { type: 'separator' }, { label: t('Personalizar la barra…'), click: abrirAjustes },
]).popup({ window: win })

module.exports = { lista, poner, ve, ocultos, menu }
