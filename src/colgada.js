// «La página no responde» (ventana.js crea uno por ventana con su contexto x): tras un clic, una tecla, recargar o navegar
// se le pide a la página que conteste; si en T.ESPERA no lo hizo, un aviso con «Recargar» y «Esperar» (vuelve a avisar a
// los T.OTRA). Electron tiene un evento `unresponsive`, pero no llegó con una página bloqueada 14 s (probado en la 45).
// No avisa si lo que la detiene es un alert, un confirm o la impresión del sistema, ni con las DevTools abiertas (un
// breakpoint). Recargar termina el proceso de la página: una recarga normal se queda esperándola.
// x: wc, failed, blank, dt, note, quitar (el aviso con ese id), ours (la recarga la pidió argonauta)
const { webContents } = require('electron')
const { t } = require('./idioma')

const T = { ESPERA: 6000, OTRA: 20000 }
const terminadas = new WeakSet() // las páginas que se cerraron a propósito: se recargan en lugar de mostrar el error

module.exports = x => {
  let turno = 0, timer = null, espera = false, aviso = false, pausa = false // pausa: la detiene un diálogo, no un bloqueo
  const fin = () => { clearTimeout(timer); turno++; espera = aviso = pausa = false }
  const avisar = () => {
    if (pausa || x.dt.inside() || x.wc.isDestroyed() || x.wc.isDevToolsOpened()) return
    aviso = true
    x.note(t('La página no responde'), { tono: 'warn', id: 'colgada', ms: 864e5, boton: t('Recargar'), accion: recargar,
      boton2: t('Esperar'), accion2: () => { if (espera) timer = setTimeout(avisar, T.OTRA) } })
  }
  const mirar = () => {
    const w = x.wc; if (espera || !w || w.isDestroyed() || x.failed || x.blank()) return
    const y = ++turno; espera = true
    const listo = () => { if (y !== turno) return; const a = aviso; fin(); if (a) x.note(t('La página volvió a responder'), { tono: 'ok', id: 'colgada' }) }
    // con el marco, no con webContents: ese espera a que termine de cargar
    try { w.mainFrame.executeJavaScript('1').then(listo, listo) } catch { return fin() }
    // el respiro es por si lo detenido era argonauta (un diálogo suyo, el equipo suspendido): la respuesta ya está en la cola
    timer = setTimeout(() => { timer = setTimeout(() => y === turno && avisar(), 300) }, T.ESPERA)
  }
  const recargar = () => {
    const w = x.wc; if (w.isDestroyed()) return
    const pid = w.getOSProcessId() // puede ser también el de la ventana que abrió esta página: se recargan las dos
    for (const c of webContents.getAllWebContents()) if (c.getOSProcessId() === pid) terminadas.add(c)
    w.forcefullyCrashRenderer()
  }
  const caida = w => { // render-process-gone: ¿la terminó argonauta? Entonces se recarga
    const mia = terminadas.delete(w); fin(); x.quitar('colgada')
    if (mia) setImmediate(() => { if (!w.isDestroyed()) x.ours(), w.reload() })
    return mia
  }
  const vigilar = w => { // en cada página que crea mount
    fin()
    w.on('before-input-event', (e, i) => i.type === 'keyDown' && mirar())
    w.on('input-event', (e, i) => i.type === 'mouseDown' && mirar())
    w.on('-run-dialog', () => { if (w === x.wc) mirar(), pausa = true }) // alert, confirm, prompt: contesta al cerrarlo
    w.on('did-navigate', () => { if (w !== x.wc) return; if (aviso) x.quitar('colgada'); fin() })
    w.on('dom-ready', () => { try { w.mainFrame.executeJavaScript('addEventListener("beforeprint", () => console.log("arg:imprimiendo")); 1').catch(() => {}) } catch {} })
  }
  return { mirar, vigilar, caida, imprimiendo: () => { mirar(); pausa = true } }
}
Object.assign(module.exports, { T })
