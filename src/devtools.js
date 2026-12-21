// DevTools dentro de la ventana (F12; ventana.js crea uno por ventana con su contexto x): una vista propia
// (setDevToolsWebContents) que ocupa todo el área, acoplada como en Chrome (su menú de lado y su divisor funcionan); la
// página va encima, en el hueco que el frontend pide con setInspectedPageBounds. HOOK envuelve el canal del frontend hacia
// Electron para enterarse de ese hueco, de su lado y de su botón de cerrar (con las de una vista propia, Electron no los
// aplica: con mode 'undocked' además abría una ventana vacía). «Undocked» en su menú, o Alt+F12, las pasa a otra ventana.
// En las flotantes (las de Electron, mode 'undocked': con 'detach' su menú no ofrece volver), el pedido de acoplarse no
// llega a Electron (las acoplaría dentro de la vista de la página): argonauta las cierra y las abre dentro.
// x: win, wc, ses, page, area (el área de la página y las DevTools), layout, note
const { WebContentsView } = require('electron')
const { t } = require('./idioma')
const atajosM = require('./atajos')
const ajustes = require('./ajustes')

const SIDES = ['right', 'bottom', 'left', 'detach']
const HOOK = floating => `(() => { const api = window.DevToolsAPI; if (!api || api.__arg) return; api.__arg = true
  const send = api.sendMessageToEmbedder.bind(api)
  api.sendMessageToEmbedder = (m, a, cb) => {
    if (m === 'setInspectedPageBounds' || m === 'setIsDocked' || m === 'closeWindow') console.log('arg:dt:' + m + ' ' + JSON.stringify(a))
    if (${floating} && m === 'setIsDocked' && a[0]) return cb && cb()
    return send(m, a, cb)
  } })()`
const dtMsg = (text, f) => { const m = /^arg:dt:(\w+) (.*)$/.exec(text); if (m) try { f(m[1], JSON.parse(m[2])[0]) } catch {} }

module.exports = x => {
  const DT = ajustes.prefs.devtools || {}
  let dtv = null, hole = null // hole: el hueco de la página dentro de las DevTools (relativo a ellas)
  let side = SIDES.includes(DT.lado) ? DT.lado : 'right'
  let docked = ['right', 'bottom', 'left'].includes(DT.acoplado) ? DT.acoplado : side === 'detach' ? 'right' : side // el último lado acoplado
  const pageRect = r => { // dónde va la página: todo el área, o el hueco que dejan las DevTools
    if (!dtv) return r
    const h = hole || (side === 'bottom' ? { x: 0, y: 0, width: r.width, height: Math.round(r.height * 0.6) } : { x: 0, y: 0, width: Math.round(r.width * 0.55), height: r.height })
    return { x: r.x + h.x, y: r.y + h.y, width: Math.max(0, Math.min(h.width, r.width - h.x)), height: Math.max(0, Math.min(h.height, r.height - h.y)) }
  }
  const saveDT = () => ajustes.save({ devtools: { lado: side, acoplado: docked } })
  const isOpen = () => !!dtv || (!x.wc.isDestroyed() && x.wc.isDevToolsOpened()) // las de dentro no cuentan en isDevToolsOpened()
  const open = (mode = side) => {
    if (isOpen()) return
    const wc = x.wc
    if (mode === 'detach') { // flotantes: con el gancho, para poder volver a acoplarlas desde su menú
      wc.once('devtools-opened', () => { // antes, devToolsWebContents todavía no existe
        const d = wc.devToolsWebContents; if (!d || d.__arg) return; d.__arg = true
        const hook = () => d.isDestroyed() || d.executeJavaScript(HOOK(true)).catch(() => {})
        d.on('dom-ready', hook); d.on('did-finish-load', hook); hook()
        d.on('console-message', (e, ...a) => dtMsg(e.message ?? a[1], (m, v) => {
          if (m !== 'setIsDocked' || !v || wc !== x.wc) return
          side = docked; saveDT() // al último lado acoplado; fuera del evento: cerrarlas dentro de él tumba a Electron
          setTimeout(() => { close(); setTimeout(() => open(side), 50) }, 0)
        }))
      })
      wc.openDevTools({ mode: 'undocked' })
      return
    }
    const v = dtv = new WebContentsView({ webPreferences: { session: x.ses } }); v.setBackgroundColor('#282828') // en la sesión de la página: con los paneles de las extensiones
    hole = null; x.win.contentView.addChildView(v, x.win.contentView.children.indexOf(x.page)) // debajo de la página
    v.webContents.on('dom-ready', () => v.webContents.executeJavaScript(HOOK(false)).catch(() => {}))
    let leaving = false // pidió irse a otra ventana: lo que mande hasta cerrarse (su hueco) ya no cambia el lado
    v.webContents.on('console-message', (e, ...a) => dtMsg(e.message ?? a[1], (m, r) => {
      if (v !== dtv || leaving) return
      if (m === 'setInspectedPageBounds' && r) {
        hole = r; x.layout()
        const now = r.x > 0 ? 'left' : r.height < x.area.height - 2 ? 'bottom' : 'right' // el lado que eligió (menú o Ctrl+Shift+D)
        if (r.width > 0 && r.height > 0 && (now !== side || now !== docked)) { side = docked = now; saveDT() }
      } else if (m === 'setIsDocked' && r === false) { leaving = true; side = 'detach'; saveDT(); setTimeout(() => { close(); setTimeout(() => open('detach'), 50) }, 0) }
      else if (m === 'closeWindow') setTimeout(close, 0) // fuera del evento de las propias DevTools
    }))
    v.webContents.on('before-input-event', (e, i) => { // dentro de las DevTools, solo sus dos atajos (el resto son suyos)
      const id = i.type === 'keyDown' && atajosM.de(i); if (id === 'devtools' || id === 'devtools-lado') { e.preventDefault(); toggle(id === 'devtools-lado') }
    })
    side = docked = mode; wc.setDevToolsWebContents(v.webContents); wc.openDevTools({ mode, activate: false })
    x.layout()
  }
  const close = () => {
    const wc = x.wc
    if (dtv) {
      const v = dtv; dtv = null; hole = null
      if (!wc.isDestroyed()) wc.closeDevTools()
      if (!x.win.isDestroyed()) x.win.contentView.removeChildView(v)
      if (v.webContents && !v.webContents.isDestroyed()) v.webContents.close() // con su ✕, Electron puede haberla cerrado ya
      x.layout(); if (!wc.isDestroyed()) wc.focus()
    } else if (!wc.isDestroyed() && wc.isDevToolsOpened()) wc.closeDevTools()
  }
  const nextSide = () => { // Alt+F12: derecha → abajo → izquierda → otra ventana, y las deja abiertas ahí
    const now = dtv ? side : x.wc.isDevToolsOpened() ? 'detach' : side
    side = SIDES[(SIDES.indexOf(now) + 1) % SIDES.length]; saveDT()
    close(); setTimeout(() => open(side), 50) // closeDevTools de las de otra ventana no es inmediato
    x.note({ right: t('DevTools a la derecha'), bottom: t('DevTools abajo'), left: t('DevTools a la izquierda'), detach: t('DevTools en otra ventana') }[side] + ' · ' + atajosM.en(t('Alt+F12 cambia')), { id: 'dt' })
  }
  const toggle = alt => alt ? nextSide() : isOpen() ? close() : open()
  const panel = (name = 'network') => { // abiertas en un panel (Red: solo muestra lo que pasa desde que se abren; Consola)
    const show = d => { if (!d || d.isDestroyed()) return
      const f = () => d.executeJavaScript(`DevToolsAPI.showPanel(${JSON.stringify(name)})`).catch(() => {})
      d.isLoading() ? d.once('did-finish-load', f) : f() }
    const wc = x.wc
    if (dtv) return show(dtv.webContents)
    if (!wc.isDestroyed() && wc.isDevToolsOpened()) return show(wc.devToolsWebContents)
    wc.once('devtools-opened', () => dtv || show(wc.devToolsWebContents)); open(); if (dtv) show(dtv.webContents)
  }
  // inside: las de dentro (para volver a abrirlas en la página nueva de mount, en ese lado)
  return { open, close, toggle, nextSide, panel, pageRect, get view() { return dtv }, inside: () => dtv ? side : '' }
}
