// Compartir pantalla (getDisplayMedia): sin un manejador en la sesión, Electron lo rechaza siempre. Qué se comparte lo
// elige el usuario cada vez, en cualquier sitio: en Wayland con el diálogo del escritorio (el portal, que se abre solo al
// pedir las fuentes y devuelve la elegida); en X11 y Windows, con una tarjeta propia (compartir.html), porque Electron no
// trae una. perfiles.js lo conecta en cada sesión; ventana.js crea la tarjeta de cada ventana con su contexto x.
// x: win, mem, wc, bar, pal, mkv, front, over, layout, rest, onEsc, msg
const { app, desktopCapturer, webContents, WebContentsView } = require('electron')
const { t } = require('./idioma'), { wins } = require('./comun'), { COMPARTIR, viva } = require('./vistas')

// T: lo que las pruebas reemplazan (en ellas no hay una pantalla de verdad que capturar)
const T = { portal: app.commandLine.getSwitchValue('ozone-platform') === 'wayland', fuentes: o => desktopCapturer.getSources(o), video: s => s }

const pedir = async (q, cb) => {
  const dar = o => { try { o ? cb(o) : cb() } catch (e) { console.error(`argonauta: ${e.message}`) } } // la página pudo irse mientras se elegía
  const wc = q.frame && webContents.fromFrame(q.frame)
  const w = [...wins].find(w => w.tiene(wc)) || [...wins].sort((a, b) => b.used - a.used)[0] // un popup no es una ventana de argonauta: la última usada
  if (!w) return dar()
  try {
    const lista = await T.fuentes({ types: ['screen', 'window'], fetchWindowIcons: !T.portal, thumbnailSize: T.portal ? { width: 0, height: 0 } : { width: 320, height: 200 } })
    if (T.portal) return dar(lista[0] && { video: T.video(lista[0]) })
    if (!lista.length) { w.note(t('No hay pantallas ni ventanas para compartir'), 'warn'); return dar() }
    let host = ''; try { host = new URL(q.securityOrigin).host } catch {}
    const r = await w.compartir.elegir(lista, host, process.platform === 'win32' && q.audioRequested) // el audio del equipo solo se puede en Windows
    dar(r && { video: T.video(r.fuente), ...(r.audio && { audio: 'loopback' }) })
  } catch (e) { w.note(t('No se pudo compartir la pantalla: {e}', { e: e.message }), 'err'); dar() }
}

module.exports = x => {
  let v = null, fin = null // fin: resuelve la elección en curso
  const cerrar = r => { const f = fin; fin = null; f?.(r); if (v?.getVisible()) { v.setVisible(false); x.rest() } }
  const elegir = async (lista, host, audio) => {
    cerrar(null) // otra petición: la anterior se cancela
    if (!v) {
      v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
      const ver = v.setVisible.bind(v); v.setVisible = b => { ver(b); if (!b) { const f = fin; fin = null; f?.(null) } } // si otra vista la tapa (front), es cancelar
      x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(COMPARTIR)); x.onEsc(v, () => cerrar(null))
      x.msg(v, m => {
        if (m === 'arg:com-close') return cerrar(null)
        if (!m.startsWith('arg:com:')) return
        let o; try { o = JSON.parse(m.slice(8)) } catch { return }
        const s = v.lista?.find(s => s.id === o.id); cerrar(s ? { fuente: s, audio: !!o.audio && v.audio } : null)
      })
      x.layout()
    }
    v.lista = lista; v.audio = audio
    const p = new Promise(r => fin = r), wc = x.wc, fuera = () => cerrar(null); wc.once('did-navigate', fuera)
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus()
    const img = (i, f) => i && !i.isEmpty() ? f(i) : ''
    const d = { host, audio, fuentes: lista.map(s => ({ id: s.id, n: s.name, pantalla: s.id.startsWith('screen:'),
      img: img(s.thumbnail, i => 'data:image/jpeg;base64,' + i.toJPEG(75).toString('base64')), icono: img(s.appIcon, i => i.toDataURL()) })) }
    const send = () => v.webContents.executeJavaScript(`open(${JSON.stringify(d)})`).catch(() => {})
    v.webContents.isLoading() ? v.webContents.once('did-finish-load', send) : send()
    return p.finally(() => wc.isDestroyed() || wc.removeListener('did-navigate', fuera))
  }
  return { elegir, views: () => [v] }
}
Object.assign(module.exports, { T, pedir })
