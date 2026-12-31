// La tarjeta del bloqueador de anuncios (su botón de la barra, 'blq', o la paleta): lo cortado en esta página, permitirlo en el sitio,
// apagarlo y las listas. La lógica es de anuncios.js; esta es la vista de una ventana, como la de ⓘ (debajo de su botón: pos).
// Mientras está abierta se pone al día con lo que se va cortando. x: win, mem, wc, bar, pal, mkv, front, over, layout, rest, onEsc, msg,
// failed, panel, reload, title (la vista de la barra, para saber dónde está el botón)
const { t } = require('./idioma'), anuncios = require('./anuncios'), { BLOQUEADOR } = require('./vistas'), tarjeta = require('./tarjeta')

module.exports = x => {
  let pos = null
  const datos = () => ({ ...anuncios.estado(x.wc.id, x.failed || x.wc.getURL()), listas: anuncios.info() })
  const c = tarjeta(x, BLOQUEADOR, 'blq', o => {
    const u = x.failed || x.wc.getURL()
    if (o.op === 'sitio') { anuncios.permitir(u, !anuncios.permitido(u)); x.reload() } // permitir o volver a bloquear: se nota al recargar
    else if (o.op === 'on') anuncios.encender(!!o.on)
    else if (o.op === 'ajustes') return c.ocultar(), x.panel.open('general', t('Anuncios y rastreadores'))
    else return
    pintar(); x.paintTitle()
  })
  const pintar = () => c.visible() && c.run('open', { ...datos(), x: pos })
  const toggle = async p => {
    if (c.visible()) return c.ocultar()
    pos = p ?? await x.title.webContents.executeJavaScript('(e => e && !e.hidden && e.isConnected ? Math.round(e.getBoundingClientRect().left) : innerWidth - 360)(document.getElementById("blq"))').catch(() => 8)
    c.mostrar(() => c.run('open', { ...datos(), x: pos }))
  }
  let pronto = null // lo que se corta llega de a muchas: se agrupa
  const cambio = () => { if (c.visible()) pronto ||= setTimeout(() => { pronto = null; pintar() }, 200) }
  return { toggle, cambio, ocultar: c.ocultar, visible: c.visible, views: c.views, datos }
}
