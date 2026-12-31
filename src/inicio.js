// El botón de la casa de la barra de título: qué hace al pulsarlo. Por defecto, la página de inicio de argonauta en esta
// misma ventana; también puede abrir una página elegida o una ventana nueva. Se elige con clic derecho en él o en Ajustes ›
// Apariencia. ajustes.json → inicio: { accion, url }, de la máquina (no viaja con el sync). Alt+Inicio va siempre al inicio.
const { Menu } = require('electron')
const { t } = require('./idioma'), ajustes = require('./ajustes'), { fix, wins, real } = require('./comun')
const { busqueda } = require('./buscador')

const ACCIONES = ['inicio', 'url', 'ventana']
const cfg = () => { // { accion, url }: sin una página guardada, «url» no vale
  const c = ajustes.prefs.inicio || {}, url = typeof c.url === 'string' ? c.url : ''
  return { accion: ACCIONES.includes(c.accion) && (c.accion !== 'url' || url) ? c.accion : 'inicio', url }
}
const poner = (accion, url = cfg().url) => { // lanza si la página no es una dirección
  if (!ACCIONES.includes(accion)) return
  url = String(url || '').trim()
  if (accion === 'url') {
    if (!url || busqueda(url) || !/^(https?|file):/i.test(fix(url))) throw new Error(t('Escribe una dirección, como localhost:5173 o ejemplo.com'))
    url = fix(url)
  }
  ajustes.save({ inicio: { accion, url } }); for (const w of wins) w.paint()
}
const menu = (win, { barra, ocultar }) => {
  const c = cfg(), op = (accion, label, click = () => poner(accion)) => ({ label, type: 'radio', checked: c.accion === accion, click })
  return Menu.buildFromTemplate([
    op('inicio', t('Ir al inicio en esta ventana')),
    op('url', c.url ? t('Abrir {u}', { u: c.url.length > 50 ? c.url.slice(0, 49) + '…' : c.url }) : t('Abrir una página…'), c.url ? undefined : barra),
    op('ventana', t('Abrir una ventana nueva')),
    { type: 'separator' }, { label: t('Ocultar este botón'), click: ocultar }, { label: t('Personalizar la barra…'), click: barra },
  ]).popup({ window: real(win) })
}

// Cómo se acomodan los marcadores en el inicio: tarjetas por carpeta, lista compacta o íconos (speed dial). De cada perfil
// (ajustes.json del perfil → marcadoresInicio), no viaja con el sync: se elige en el mismo inicio o en Ajustes › Apariencia
const VISTAS = ['tarjetas', 'lista', 'iconos']
const clave = p => !p || p === 'principal' ? '' : p
const vista = p => { const v = ajustes.perfil(clave(p)).prefs.marcadoresInicio; return VISTAS.includes(v) ? v : 'tarjetas' }
const ponerVista = (p, v) => {
  if (!VISTAS.includes(v) || v === vista(p)) return
  ajustes.perfil(clave(p)).save({ marcadoresInicio: v === 'tarjetas' ? undefined : v })
  for (const w of wins) if (clave(w.P) === clave(p)) w.vistaInicio?.(v) // los inicios abiertos de ese perfil
}

// «Más visitados» en el inicio: una fila con los sitios que más se visitan (historial.js, masVisitados). De cada perfil, apagada por defecto
const masVisitados = p => ajustes.perfil(clave(p)).prefs.masVisitados === true
const ponerMasVisitados = (p, on) => ajustes.perfil(clave(p)).save({ masVisitados: on ? true : undefined })

module.exports = { cfg, poner, menu, VISTAS, vista, ponerVista, masVisitados, ponerMasVisitados }
