// Una tarjeta sobre la página: la vista de cada herramienta (Problemas, almacenamiento, inspector, utilidades…). Se crea la primera vez
// que se muestra; al abrirse cierra la barra, la paleta y las otras herramientas (front) y toma el foco; Esc y su ✕ la cierran.
// url: la vista (vistas.js); pre: el prefijo de sus avisos, arg:<pre>:… y arg:<pre>-close; op(o): lo que avisa, un JSON (crudo: el texto).
// esc: lo que hace Esc; cerrar: lo que hacen Esc y la ✕ (si no se dicen, ocultarla).
// x: win, mem, over, layout, rest, onEsc, msg, front, bar, pal, mkv
// Un módulo nuevo con una tarjeta va además en deHerramienta() (ventana.js)
const { WebContentsView } = require('electron')
const { viva } = require('./vistas')

module.exports = (x, url, pre, op, o = {}) => {
  let v = null
  const visible = () => !!v?.getVisible()
  const ocultar = () => { if (visible()) { v.setVisible(false); x.rest() } }
  const cerrar = o.cerrar || ocultar, esc = o.esc || cerrar
  const crear = () => {
    if (v) return v
    v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
    x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(url)); x.onEsc(v, () => esc())
    x.msg(v, m => {
      if (m === `arg:${pre}-close`) return cerrar()
      if (!m.startsWith(`arg:${pre}:`)) return
      let d = m.slice(pre.length + 5); if (!o.crudo) try { d = JSON.parse(d) } catch { return }
      return op(d)
    })
    x.layout(); return v
  }
  const lista = f => v.webContents.isLoading() ? v.webContents.once('did-finish-load', f) : f() // cuando ya cargó
  const mostrar = f => {
    crear(); x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    if (f) lista(f)
  }
  // Correr algo en la vista: js(código), o run(función, ...datos). La ventana pudo cerrarse mientras tanto
  const js = c => v?.webContents && !v.webContents.isDestroyed() ? v.webContents.executeJavaScript(c).catch(() => {}) : null
  const run = (f, ...a) => js(`${f}(${a.map(y => JSON.stringify(y ?? null)).join(', ')})`)
  return { crear, mostrar, ocultar, visible, lista, js, run, views: () => [v] }
}
