// Herramientas de desarrollo (el botón de la llave de la barra de título; ventana.js crea uno por ventana con su
// contexto x): un menú debajo del botón con las herramientas extra y su atajo (herramientas.html). Antes eran botones
// al pie de la información de la página (ⓘ); el usuario pidió separarlas para que ⓘ quede solo para informar.
// x: win, front, mem, title, bar, pal, mkv, blank, failed, layout, rest, onEsc, msg, over, tools (los grupos: [[título, [[id,
// nombre, ayuda, atajo, acción, pestañas?]]]], de ventana.js; pestañas: [[nombre, acción]], las de la ventana que abre)
const { WebContentsView } = require('electron')
const atajosM = require('./atajos')
const { HERRAMIENTAS, viva } = require('./vistas')

module.exports = x => {
  let v = null
  const run = m => { // <id> o <id>:<n>, la pestaña n
    const [id, n] = m.split(':'), it = x.tools().flatMap(([, l]) => l).find(i => i[0] === id); hide()
    n ? it?.[5]?.[+n]?.[1]() : it?.[4]()
  }
  const show = async pos => {
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(HERRAMIENTAS)); x.onEsc(v, hide)
      x.msg(v, m => m === 'arg:her-close' ? hide() : m.startsWith('arg:her:') && run(m.slice(8)))
      x.layout()
    }
    if (pos == null) pos = await x.title.webContents.executeJavaScript('Math.round(her.getBoundingClientRect().left)').catch(() => 8)
    const d = { x: Math.max(0, pos - 8), grupos: x.tools().map(([t, l]) => ({ t, items: l.map(([id, n, a, k, , tabs]) => [id, n, a, atajosM.texto(k), tabs?.map(p => p[0])]) })) }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const send = () => v.webContents.executeJavaScript(`open(${JSON.stringify(d)})`).catch(() => {})
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', send) : send()
  }
  const hide = () => { if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  const toggle = pos => v?.getVisible() ? hide() : (!x.blank() || x.failed) && show(pos)
  return { toggle, hide, views: () => [v] }
}
