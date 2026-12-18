// Visor de ventanas (Ctrl+Tab; ventana.js crea uno por ventana con su contexto x): mientras se mantiene Ctrl, un grid
// con las ventanas de este proceso por uso reciente (miniatura, número, título, host). Tab / Shift+Tab y las flechas
// eligen, soltar Ctrl va a la elegida, un número va a esa, Esc cancela. Un toque rápido vuelve a la anterior sin que se
// vea: la vista se muestra y toma el foco enseguida (para recibir el Ctrl que se suelta), pero las tarjetas aparecen a
// los 200 ms (CSS). La vista se crea la primera vez. Las miniaturas las guarda cada ventana (me.thumb, ventana.js).
// x: win, mem, me, layout, rest, note, msg, snap (captura la miniatura de esta ventana)
const { WebContentsView } = require('electron')
const { t } = require('./idioma')
const { wins } = require('./comun')
const { SWITCHER } = require('./vistas')

const recent = () => [...wins].sort((a, b) => b.used - a.used) // la de uso más reciente, primero
const MOD = new Set(['Control', 'Meta'])

module.exports = x => {
  let v = null, list = [], sel = 0
  const open = () => !!v && !v.webContents.isDestroyed() && v.getVisible()
  const view = () => {
    if (v) return v
    v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
    x.win.contentView.addChildView(v); v.webContents.loadURL(SWITCHER); x.layout() // encima de todo
    v.webContents.on('before-input-event', input)
    x.msg(v, m => { const r = /^arg:cambiar:(\d+)$/.exec(m); if (r) { sel = +r[1]; go() } else if (m === 'arg:cambiar-fuera') cancel() })
    return v
  }
  const card = w => ({ n: w.n, t: w.title(), h: w.label(), img: w.thumb, cur: w === x.me, hijo: !!w.parent && wins.has(w.parent), pf: w.perfil?.() || null })
  const paint = () => open() && v.webContents.executeJavaScript(`show(${JSON.stringify({ list: list.map(card), sel })})`).catch(() => {})
  const move = d => { sel = (sel + d + list.length) % list.length; v.webContents.executeJavaScript(`pick(${sel})`).catch(() => {}) }
  // Ctrl+Tab (d = 1) o Ctrl+Shift+Tab (-1) desde la ventana: abre el visor en la anterior en uso (o la última)
  const step = d => {
    if (open()) return move(d)
    list = recent().filter(w => wins.has(w)); if (list.length < 2) return x.note(t('No hay otra ventana'))
    sel = d > 0 ? 1 : list.length - 1
    view().setVisible(true); v.webContents.focus(); paint()
    x.snap().then(paint) // la miniatura de esta, al momento
  }
  const hide = () => { if (!open()) return false; v.setVisible(false); v.webContents.executeJavaScript('hide()').catch(() => {}); return true }
  const cancel = () => { if (hide()) x.rest() }
  const go = () => {
    if (!open()) return
    const w = list[sel]; hide(); list = []
    x.rest() // también al irse: si no, el foco de esta ventana se queda en el visor oculto y al volver no hay teclado
    if (w && w !== x.me && wins.has(w)) w.focus()
  }
  const input = (e, i) => {
    if (i.type === 'keyUp' && MOD.has(i.key)) return go()
    if (i.type !== 'keyDown') return // sin preventDefault: Chromium descartaría el keyUp del Ctrl (la vista no hace nada con las teclas)
    if (i.key === 'Tab') move(i.shift ? -1 : 1)
    else if (i.key === 'ArrowRight' || i.key === 'ArrowDown') move(1)
    else if (i.key === 'ArrowLeft' || i.key === 'ArrowUp') move(-1)
    else if (i.key === 'Enter') go()
    else if (i.key === 'Escape') cancel()
    else if (/^Digit[1-9]$/.test(i.code)) { const j = list.findIndex(w => w.n === +i.code[5]); if (j >= 0) { sel = j; go() } }
  }
  x.win.on('blur', hide) // se fue a otra ventana (o al escritorio) con el visor abierto
  // Sin el visor (desde la paleta): directo a la anterior en uso, o a la última
  const direct = d => { const l = recent(); if (l.length < 2) return x.note(t('No hay otra ventana')); (d > 0 ? l[1] : l.at(-1)).focus() }
  // El Ctrl que se suelta puede llegarle a la página si el foco aún no pasó al visor: ventana.js lo reenvía aquí
  const keyUp = i => i.type === 'keyUp' && MOD.has(i.key) && open() && (go(), true)
  return { step, direct, keyUp, open, views: () => [v] }
}
module.exports.recent = recent
