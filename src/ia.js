// Chat con IA (Ctrl+Alt+A, el botón de la barra de título o la paleta; ventana.js crea uno por ventana con su contexto x):
// Claude Code trabajando en la carpeta del proyecto (agente.js), o la web de Claude, ChatGPT, Copilot o Gemini, en un panel
// a la derecha de la página, con la cuenta del usuario (sin claves de API). Apagado hasta que se elige uno: aquí mismo la primera vez, en la bienvenida o en Ajustes › General
// (ajustes.json → ia: { on, servicio, ancho, boton }, de esta máquina: no viaja con el sync). Su sesión es propia y persistente
// (perfiles.iaSes), la misma en todos los perfiles. Las webs no ven la página: solo lo que el usuario pega.
// Dos vistas: el marco (ia.html: la elección, la cabecera y el borde para cambiar el ancho) y, encima, la web del chat o la vista del agente.
// x: win, mem, wc, htmlFull, over, note, layout, paintAll, rest, msg, twin, keys
const { WebContentsView } = require('electron')
const { t } = require('./idioma')
const ajustes = require('./ajustes'), { iaSes } = require('./perfiles'), { IA, why } = require('./vistas'), { contextMenu } = require('./menu')
const { wins } = require('./comun'), agente = require('./agente')

const SERVICIOS = { // sin URL: el agente
  code: ['Claude Code', ''],
  claude: ['Claude', 'https://claude.ai/new'], chatgpt: ['ChatGPT', 'https://chatgpt.com/'],
  copilot: ['Copilot', 'https://copilot.microsoft.com/'], gemini: ['Gemini', 'https://gemini.google.com/app'],
}
const CAB = 34, BORDE = 5, MIN = 300, PAGINA = 280 // alto de la cabecera, borde que se arrastra, ancho mínimo del chat y de la página
const pref = () => { const p = ajustes.prefs.ia || {}, ok = Object.hasOwn(SERVICIOS, p.servicio || ''); return { on: !!p.on && ok, servicio: ok ? p.servicio : '', ancho: Number.isFinite(p.ancho) ? p.ancho : 420 } }
const boton = () => ajustes.prefs.ia?.boton !== false // el de la barra: siempre a la vista (también apagado), salvo que se oculte
const ponerBoton = on => { ajustes.save({ ia: { ...ajustes.prefs.ia, boton: !!on } }); for (const w of wins) w.paint() }
const lista = () => Object.entries(SERVICIOS).map(([k, [n, u]]) => ({ k, n, d: u ? t('Su web, con tu cuenta') : t('Programa en la carpeta de tu proyecto, con tu permiso') }))
// Elegir uno lo enciende; '' lo apaga, en todas las ventanas. Falso si no existe
const elegir = k => {
  if (k && !Object.hasOwn(SERVICIOS, k)) return false
  ajustes.save({ ia: { ...ajustes.prefs.ia, on: !!k, ...(k && { servicio: k }) } })
  for (const w of wins) w.ia?.cambio(); return true
}
const borrar = async () => { // cerrar las sesiones de todos los servicios; falso si la sesión es de otro argonauta
  const s = iaSes(); if (!s) return false
  await s.clearStorageData(); await s.clearCache(); for (const w of wins) w.ia?.recargar(); return true
}

module.exports = x => {
  const ag = agente(x), esAgente = () => pref().on && pref().servicio === 'code'
  let marco = null, web = null, abierto = false, actual = '', error = '' // actual: el servicio cargado en web
  const ancho = total => abierto && !x.htmlFull ? Math.max(Math.min(MIN, total), Math.min(pref().ancho, total - PAGINA)) : 0 // lo que le quita a la página
  const bounds = r => { // r: su lugar (a la derecha de la página)
    const ver = r.width > 0; marco?.setVisible(ver); marco?.setBounds(r)
    const c = { x: r.x + BORDE, y: r.y + CAB, width: Math.max(0, r.width - BORDE), height: Math.max(0, r.height - CAB) }
    web?.setVisible(ver && !error && !esAgente()); web?.setBounds(c); ag.v?.setVisible(ver && esAgente()); ag.v?.setBounds(c)
  }
  const pintar = () => {
    if (!marco || marco.webContents.isDestroyed()) return
    const f = () => marco.webContents.executeJavaScript(`load(${JSON.stringify({ ...pref(), servicios: lista(), error })})`).catch(() => {})
    marco.webContents.isLoading() ? marco.webContents.once('did-finish-load', f) : f()
  }
  const quitar = v => { if (!v) return; if (!x.win.isDestroyed()) x.win.contentView.removeChildView(v); if (!v.webContents.isDestroyed()) v.webContents.close() }
  const ir = () => { error = ''; web.webContents.loadURL(SERVICIOS[actual][1]).catch(() => {}); pintar(); x.layout() } // un fallo lo muestra did-fail-load
  const teclas = (e, i) => { // dentro del chat mandan sus atajos; de argonauta, solo los de ventanas, la URL, la paleta y este
    if (i.type !== 'keyDown') return
    const c = i.control || i.meta, k = i.key.toLowerCase()
    if (c && !i.alt && k === 'r') { if (esAgente()) return x.keys(e, i); e.preventDefault(); return web && !error ? web.webContents.reload() : actual && ir() }
    if (['F1', 'F11'].includes(i.key) || (c && (i.key === 'Tab' || (i.alt ? k === 'a' : i.shift ? k === 'p' : /^[lnw,]$/.test(k) || /^Digit[1-9]$/.test(i.code))))) x.keys(e, i)
  }
  const cargar = () => { // la web del servicio elegido
    const { servicio } = pref()
    if (servicio === 'code') {
      if (!ag.v) x.win.contentView.addChildView(ag.vista(teclas, ocultar), x.win.contentView.children.indexOf(marco) + 1)
      error = ''; return ag.pintar()
    }
    if (!web) {
      const s = iaSes(); if (!s) { error = t('El chat está abierto en otro argonauta: ciérralo para usarlo aquí'); return pintar() }
      const v = web = new WebContentsView({ webPreferences: { session: s } }), w = v.webContents
      x.win.contentView.addChildView(v, x.win.contentView.children.indexOf(marco) + 1)
      w.on('before-input-event', teclas)
      w.on('did-fail-load', (e, code, desc, u, main) => { if (main && code !== -3) { error = why(code); pintar(); x.layout() } })
      w.on('render-process-gone', (e, d) => { if (v === web && d.reason !== 'clean-exit' && !x.win.isDestroyed()) { error = t('La página se cayó'); pintar(); x.layout() } })
      // Con tamaño, el popup del inicio de sesión (en su sesión); los demás enlaces, en otra ventana de argonauta
      w.setWindowOpenHandler(({ url, disposition, features }) => {
        if (disposition === 'new-window' && features) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#fff' } }
        if (/^https?:/.test(url)) x.twin(url)
        return { action: 'deny' }
      })
      w.on('did-create-window', p => x.win.once('closed', () => p.isDestroyed() || p.close()))
      w.on('context-menu', (e, p) => contextMenu(x.win, w, p, { hist: d => d < 0 ? w.navigationHistory.goBack() : w.navigationHistory.goForward(),
        reload: () => w.reload(), twin: x.twin, devtools: () => w.openDevTools({ mode: 'detach' }) }))
    }
    if (actual !== servicio || error) { actual = servicio; ir() }
  }
  const foco = () => { if (esAgente() && ag.v) { ag.v.webContents.focus(); ag.foco() } else if (web && !error && pref().on) web.webContents.focus(); else marco?.webContents.focus() }
  const mostrar = () => {
    if (!marco) {
      marco = new WebContentsView({ webPreferences: x.mem }); marco.setBackgroundColor('#1c1c1f')
      x.win.contentView.addChildView(marco, x.over()); marco.webContents.loadURL(IA)
      marco.webContents.on('before-input-event', (e, i) => i.type === 'keyDown' && i.key === 'Escape' ? ocultar() : teclas(e, i))
      x.msg(marco, m => {
        if (!m.startsWith('arg:ia:')) return
        let o; try { o = JSON.parse(m.slice(7)) } catch { return }
        if (o.op === 'cerrar') ocultar()
        else if (o.op === 'elegir') { if (o.k && elegir(o.k)) foco() }
        else if (o.op === 'nuevo' && pref().on) { if (esAgente()) ag.nuevo(); else if (web && actual === pref().servicio) ir(); else cargar(); foco() }
        else if (o.op === 'ancho' && Number.isFinite(o.w)) { // se arrastra: se guarda al soltar
          const n = Math.round(Math.max(MIN, Math.min(o.w, x.win.getContentBounds().width - PAGINA)))
          if (o.fin) ajustes.save({ ia: { ...ajustes.prefs.ia, ancho: n } }); else ajustes.prefs.ia = { ...ajustes.prefs.ia, ancho: n }
          x.layout()
        }
      })
    }
    abierto = true; if (pref().on) cargar()
    pintar(); x.layout(); x.paintAll(); foco()
  }
  const ocultar = () => { if (!abierto) return; abierto = false; x.layout(); x.paintAll(); x.rest() } // la conversación sigue ahí al volver
  ag.alVer(() => abierto && esAgente())
  return {
    navego: () => { if (abierto && esAgente()) ag.pintar() }, // sin carpeta elegida: la de la página nueva
    toggle: () => abierto ? ocultar() : mostrar(), ancho, bounds, views: () => [marco, web, ag.v],
    estado: () => abierto ? 'abierto' : 'cerrado', // para el botón de la barra
    cambio: () => { // se eligió otro servicio, o se apagó (en esta ventana o en otra)
      if (pref().on) { if (abierto) cargar() } else { quitar(web); quitar(ag.cerrar()); web = null; actual = error = ''; if (abierto) ocultar() }
      pintar(); x.layout(); x.paintAll()
    },
    recargar: () => { if (web && actual) ir() },
  }
}
Object.assign(module.exports, { SERVICIOS, boton, ponerBoton, pref, lista, elegir, borrar })
