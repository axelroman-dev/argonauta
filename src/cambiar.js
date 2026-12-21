// Visor de ventanas (Ctrl+Tab; ventana.js crea uno por ventana con su contexto x): un grid con las ventanas de este proceso
// por uso reciente (miniatura, número, título, host). Un toque rápido vuelve a la anterior sin mostrarlo; si se deja
// presionado (ESPERA), el grid aparece y se queda abierto al soltar: las flechas se mueven por el
// grid (↑ y ↓, de fila) y Tab / Shift+Tab pasan a la siguiente; Enter o un clic van a la elegida, un número va a esa, y otro
// Ctrl+Tab o Esc lo cierran. Sin haber soltado Ctrl, Tab sigue avanzando (la costumbre de Ctrl+Tab, Tab, Tab).
// La vista se crea la primera vez. Las miniaturas las guarda cada ventana (me.thumb, ventana.js).
// x: win, mem, me, layout, rest, note, msg, snap (captura la miniatura de esta ventana)
const { WebContentsView } = require('electron')
const { t } = require('./idioma')
const { wins } = require('./comun')
const { SWITCHER, viva } = require('./vistas')

const recent = () => [...wins].sort((a, b) => b.used - a.used) // la de uso más reciente, primero
const MOD = new Set(['Control', 'Meta'])
const T = { ESPERA: 250 } // ms con Ctrl apretado para que aparezca el grid (las pruebas lo cambian)

module.exports = x => {
  let v = null, list = [], sel = 0, cols = 1, suelto = false, fijo = false, reloj = null // fijo: ya apareció el grid (antes, soltar Ctrl va a la elegida); cols: columnas del grid (las mide la vista); suelto: ya se soltó el Ctrl con que se abrió
  const open = () => !!v && !v.webContents.isDestroyed() && v.getVisible()
  const view = () => {
    if (v) return v
    v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
    x.win.contentView.addChildView(v); v.webContents.loadURL(viva(SWITCHER)); x.layout() // encima de todo
    v.webContents.on('before-input-event', input)
    x.msg(v, m => { const r = /^arg:cambiar:(\d+)$/.exec(m); if (r) { sel = +r[1]; go() } else if (m === 'arg:cambiar-fuera') cancel(); else if (/^arg:cambiar-cols:\d+$/.test(m)) cols = +m.slice(17) || 1 })
    return v
  }
  const card = w => ({ n: w.n, t: w.title(), h: w.label(), img: w.thumb, cur: w === x.me, hijo: !!w.parent && wins.has(w.parent), pf: w.perfil?.() || null })
  const paint = () => open() && v.webContents.executeJavaScript(`show(${JSON.stringify({ list: list.map(card), sel, ver: fijo })})`).catch(() => {})
  const pick = n => { sel = n; v.webContents.executeJavaScript(`pick(${sel})`).catch(() => {}) }
  const move = d => pick((sel + d + list.length) % list.length)
  const row = d => { // ↓ y ↑: la misma columna en otra fila; si la última está incompleta, su última tarjeta
    const n = sel + d * cols
    if (n >= 0 && n < list.length) pick(n)
    else if (d > 0 && Math.floor(sel / cols) < Math.floor((list.length - 1) / cols)) pick(list.length - 1)
  }
  // Ctrl+Tab (d = 1) o Ctrl+Shift+Tab (-1): abre el visor en la anterior en uso (o la última); abierto, lo cierra, o avanza
  // si no se soltó Ctrl. rep: la tecla mantenida (así se abre el grid) no avanza ni lo cierra
  const step = (d, rep) => {
    if (rep) return
    if (open()) return suelto ? cancel() : move(d)
    list = recent().filter(w => wins.has(w)); if (list.length < 2) return x.note(t('No hay otra ventana'))
    sel = d > 0 ? 1 : list.length - 1
    suelto = fijo = false; clearTimeout(reloj); reloj = setTimeout(() => { if (open()) { fijo = true; paint() } }, T.ESPERA)
    view().setVisible(true); v.webContents.focus(); paint()
    x.snap().then(paint) // la miniatura de esta, al momento
  }
  const hide = () => { if (!open()) return false; clearTimeout(reloj); v.setVisible(false); v.webContents.executeJavaScript('hide()').catch(() => {}); return true }
  const cancel = () => { if (hide()) x.rest() }
  const go = () => {
    if (!open()) return
    const w = list[sel]; hide(); list = []
    x.rest() // también al irse: si no, el foco de esta ventana se queda en el visor oculto y al volver no hay teclado
    if (w && w !== x.me && wins.has(w)) w.focus()
  }
  const soltar = () => { if (fijo) suelto = true; else go() } // un toque: a la elegida, sin haberlo visto
  const input = (e, i) => {
    if (i.type === 'keyUp' && MOD.has(i.key)) return soltar()
    if (i.type !== 'keyDown') return // sin preventDefault: Chromium descartaría el keyUp del Ctrl (la vista anula las teclas)
    const c = i.control || i.meta; if (!c) suelto = true // por si el keyUp no llegó
    if (i.key === 'Tab') c ? step(i.shift ? -1 : 1, i.isAutoRepeat) : move(i.shift ? -1 : 1)
    else if (i.key === 'ArrowRight') move(1)
    else if (i.key === 'ArrowLeft') move(-1)
    else if (i.key === 'ArrowDown') row(1)
    else if (i.key === 'ArrowUp') row(-1)
    else if (i.key === 'Enter') go()
    else if (i.key === 'Escape') cancel()
    else if (/^Digit[1-9]$/.test(i.code)) { const j = list.findIndex(w => w.n === +i.code[5]); if (j >= 0) { sel = j; go() } }
  }
  x.win.on('blur', hide) // se fue a otra ventana (o al escritorio) con el visor abierto
  // Sin el visor (desde la paleta): directo a la anterior en uso, o a la última
  const direct = d => { const l = recent(); if (l.length < 2) return x.note(t('No hay otra ventana')); (d > 0 ? l[1] : l.at(-1)).focus() }
  // El Ctrl que se suelta puede llegarle a la página si el foco aún no pasó al visor: ventana.js lo reenvía aquí
  const keyUp = i => i.type === 'keyUp' && MOD.has(i.key) && open() && (soltar(), true)
  return { step, direct, keyUp, open, views: () => [v] }
}
Object.assign(module.exports, { recent, T })
