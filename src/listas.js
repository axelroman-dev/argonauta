// Los buscadores de marcadores (Ctrl+Shift+B) y del historial (Ctrl+H): la misma vista (marcadores-buscar.html) en dos modos.
// ventana.js crea uno por ventana con su contexto x. Organizarlos y borrarlos todos va en los ajustes.
// x: bar, pal, mkv, wc, failed, setups, marcadores (función), iconos, vistas, olvidar, panel, mk, rest, nav, blank, twin, msg, onEsc
const { fix } = require('./comun'), { MARKS } = require('./vistas')

module.exports = x => {
  const { bar, pal, mkv, setups, rest, nav, blank, twin, msg, onEsc } = x
  // Marcadores (Ctrl+D, la estrella o ✎ en el buscador): el formulario de marcar.js (nombre, URL y carpeta)
  const showMark = (u, nombre) => x.mk.show(u, nombre)
  const marksChanged = () => { if (x.panel.shown === 'marcadores') x.panel.fill('marcadores'); if (mkv.getVisible() && mkMode === 'marcadores') showMarks() }
  // Buscador de marcadores (Ctrl+Shift+B): solo marcadores, por carpeta; Enter abre aquí y Ctrl+Enter en otra ventana
  let mkMode = '' // 'marcadores' o 'historial': la misma vista (marcadores-buscar.html) sirve a los dos
  const showList = (modo, list) => {
    mkMode = modo; bar.setVisible(false); pal.setVisible(false); x.panel.hide()
    mkv.setVisible(true); mkv.webContents.focus()
    mkv.webContents.executeJavaScript(`open(${JSON.stringify(list)}, ${JSON.stringify(x.failed || (blank() ? '' : x.wc.getURL()))}, ${JSON.stringify(modo)}, ${JSON.stringify(modo === 'marcadores' ? x.iconos.mapa() : {})})`).catch(() => {})
  }
  const showMarks = () => {
    const { err } = x.marcadores().read(); if (err) return x.panel.open('marcadores') // ahí se ve el error
    showList('marcadores', x.marcadores().flat())
  }
  // Historial (Ctrl+H): buscar y abrir; administrarlo (borrar todo) sigue en Ajustes › Historial
  const showHist = () => showList('historial', x.vistas().map(x => ({ n: x.q || x.t, u: x.u, f: '', m: x.m })))
  const toggleList = modo => mkv.getVisible() && mkMode === modo ? hideMarks() : modo === 'historial' ? showHist() : showMarks()
  const hideMarks = () => { mkv.setVisible(false); rest() }
  setups.set(MARKS, v => { onEsc(v, hideMarks); msg(v, m => {
    if (m === 'arg:mk-close') return hideMarks()
    if (!m.startsWith('arg:mk:')) return
    let o; try { o = JSON.parse(m.slice(7)) } catch { return }
    if (o.op === 'org') return x.panel.open(mkMode === 'historial' ? 'historial' : 'marcadores')
    if (o.op === 'editar' && typeof o.u === 'string') { mkv.setVisible(false); return showMark(o.u) }
    if (o.op === 'forget' && mkMode === 'historial' && typeof o.u === 'string') return x.olvidar(o.u)
    if (o.op !== 'go' || typeof o.u !== 'string') return
    if (o.nueva) { hideMarks(); twin(fix(o.u)) } else { mkv.setVisible(false); nav(o.u); x.wc.focus() }
  }) })
  return { marcar: showMark, marksChanged, marcadores: showMarks, historial: showHist, toggle: toggleList }
}
