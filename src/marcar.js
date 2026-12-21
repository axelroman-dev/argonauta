// Guardar o editar un marcador (Ctrl+D, la estrella de la barra o ✎ en el buscador; ventana.js crea uno por ventana con
// su contexto x): un formulario con el nombre, la URL y la carpeta a la vista (marcar.html). Antes era la paleta en modo
// «marcar», que solo elegía la carpeta: el usuario quería ver y cambiar el nombre y la URL al guardar.
// x: win, front, mem, bar, pal, mkv, failed, blank, wc, pageTitle, marcadores (los del perfil), note, layout, rest, onEsc, msg,
// over, paintAll, marksChanged, favicon (tomar el de la página)
const { WebContentsView } = require('electron')
const { t } = require('./idioma')
const atajosM = require('./atajos')
const { MARCAR, viva } = require('./vistas')

module.exports = x => {
  let v = null, old = '' // old: la URL del marcador que se edita ('' si es nuevo)
  const op = o => {
    const m = x.marcadores()
    if (o.op === 'quitar') { m.remove(old); x.note(t('Quitada de marcadores'), 'ok') }
    else if (o.op === 'guardar') {
      const url = String(o.url || '').trim(), dir = (Array.isArray(o.carpeta) ? o.carpeta : []).map(String).filter(Boolean)
      if (!url) return
      m.save(old, { nombre: String(o.nombre || '').trim(), url, dir })
      x.note(atajosM.en(t(old ? 'Marcador guardado en «{c}» · Ctrl+Shift+B para buscarlos' : 'Guardada en «{c}» · Ctrl+Shift+B para buscarlos', { c: dir.join(' › ') || t('Marcadores') })), 'ok')
    } else return
    hide(); x.paintAll(); x.marksChanged(); x.favicon()
  }
  // u: la URL a guardar (o la del marcador que se edita); sin u, la página
  const show = (u, nombre) => {
    u ||= x.failed || (x.blank() ? '' : x.wc.getURL())
    if (!u || u.startsWith('data:')) return x.note(t('No hay una página para guardar en marcadores'))
    const m = x.marcadores(), { err } = m.read(); if (err) return x.note(atajosM.en(t('marcadores.json tiene un error: corrígelo a mano (Ctrl+Shift+B lo muestra)')), 'err')
    const now = m.find(u), page = !x.failed && u === x.wc.getURL()
    old = now ? u : ''
    const d = { url: u, editar: !!now, nombre: now ? now.n : nombre ?? (page ? x.pageTitle : '') ?? '', carpeta: now?.f ? now.f.split(' › ') : [], carpetas: m.folders() }
    if (!d.nombre && !now) d.nombre = u.replace(/^https?:\/\//, '')
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(MARCAR)); x.onEsc(v, hide)
      x.msg(v, msg => {
        if (msg === 'arg:marcar-close') return hide()
        if (!msg.startsWith('arg:marcar:')) return
        let o; try { o = JSON.parse(msg.slice(11)) } catch { return }
        try { op(o) } catch (e) { x.note(t('No se pudo: {e}', { e: e.message }), 'err') }
      })
      x.layout()
    }
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const send = () => v.webContents.executeJavaScript(`open(${JSON.stringify(d)})`).catch(() => {})
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', send) : send()
  }
  const hide = () => { if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  return { show, hide, views: () => [v] }
}
