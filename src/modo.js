// Dos maneras de un clic de ver argonauta (Ajustes › Apariencia y la bienvenida): «zen», lo de siempre (cada página en su
// ventana, la barra de siempre: la vista principal), y «clásico» (pestañas arriba, como cualquier navegador, con la barra de
// siempre). Lo que se cambie después a mano (un botón, el orden, el estilo de las pestañas…) lo vuelve «personalizado»: no se
// guarda el modo, se deduce de los ajustes. Elegir uno repone la barra de siempre y las opciones de las pestañas.
const ajustes = require('./ajustes'), barra = require('./barra'), ia = require('./ia'), pestanas = require('./pestanas'), { wins } = require('./comun')

const MODOS = ['zen', 'clasico']
// La barra cambiada a mano: el orden, cómo se ve, algún botón oculto o mostrado, o el del chat quitado
const barraPropia = () => !!ajustes.prefs.barraOrden || !!ajustes.prefs.barraEstilo || Object.entries(ajustes.prefs.barra || {}).some(([k, v]) => v !== (k !== 'tit')) || !ia.boton()
// Las opciones de las pestañas, las de siempre
const pestDef = () => { const p = ajustes.prefs.pest || {}; return Object.entries(p).every(([k, v]) => k === 'avisar' ? v !== true : v === undefined || v === pestanas.OPC[k]?.[0]) }
const actual = () => barraPropia() ? 'custom' : ajustes.prefs.pestanas === true ? (pestDef() ? 'clasico' : 'custom') : 'zen'
const poner = v => {
  if (!MODOS.includes(v)) return false
  barra.restablecer(); ajustes.save({ pestanas: v === 'clasico' || undefined, pest: undefined }); pestanas.aplicar()
  return true
}
// Hay ventanas abiertas del otro modo (con pestañas o sin ellas): se ven como el nuevo al reiniciar
const distintas = () => [...wins].some(w => !w.esAjustes() && !!w.win.marco !== (ajustes.prefs.pestanas === true))

module.exports = { MODOS, actual, poner, distintas, barraPropia }
