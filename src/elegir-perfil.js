// Elegir el perfil al abrir argonauta (pedido del usuario, 30 de diciembre de 2026): sin URL, sin --perfil, sin --temp ni
// .argonauta-perfil, y solo si hay perfiles con nombre, una ventana chica con todos (en el orden de Ajustes › Perfiles), antes que
// cualquier otra. «No volver a preguntar» guarda elegirPerfil: false (ajustes.json, de la máquina); Ajustes › General lo vuelve a
// encender. Apagado, sigue lo de siempre: el último perfil usado (perfilUltimo).
// elegir(ult) → { n: '' el principal o el nombre, cerrar() } o null si se cerró sin elegir. La ventana queda escondida hasta cerrar():
// si se cerrara antes de abrir la del perfil, Electron saldría (window-all-closed).
const { BrowserWindow, session, screen } = require('electron')
const path = require('path')
const { t } = require('./idioma')

const pedir = () => require('./ajustes').prefs.elegirPerfil !== false
const elegir = (ult = '') => new Promise(res => {
  const perfiles = require('./perfiles'), apariencia = require('./apariencia'), ajustes = require('./ajustes'), { ELEGIR, viva } = require('./vistas')
  const l = perfiles.lista().map(({ n }) => {
    const a = apariencia.de(n)
    return { n, nombre: n || t('Principal'), c: a.color, svg: a.svg, abierto: !!perfiles.holder(n ? path.join(perfiles.PERFILES, n) : perfiles.LOCAL) }
  })
  const max = screen.getPrimaryDisplay().workAreaSize.height - 80
  const w = new BrowserWindow({ width: 400, height: Math.min(150 + l.length * 44, max), useContentSize: true, resizable: false, maximizable: false, minimizable: false, frame: false, show: false, center: true, title: 'argonauta',
    backgroundColor: '#1c1c1f', icon: path.join(__dirname, '..', 'build', 'icon.png'), webPreferences: { session: session.fromPartition('vistas') } })
  let listo = false
  const fin = r => { if (listo) return; listo = true; if (r) { w.hide(); res({ n: r.n, cerrar: () => w.isDestroyed() || w.destroy() }) } else { res(null); w.isDestroyed() || w.destroy() } }
  w.on('closed', () => fin(null))
  w.webContents.on('console-message', (e, ...a) => {
    const m = String(e.message ?? a[1]); if (!m.startsWith('arg:elegir:')) return
    let o; try { o = JSON.parse(m.slice(11)) } catch { return }
    if (!o) return fin(null)
    if (typeof o.n !== 'string' || !l.some(p => p.n === o.n)) return
    if (o.no) ajustes.save({ elegirPerfil: false })
    fin(o)
  })
  w.webContents.once('did-finish-load', () => w.webContents.executeJavaScript(`load(${JSON.stringify({ l, sel: l.some(p => p.n === ult) ? ult : '' })})`).then(h => { if (h > 0) { w.setResizable(true); w.setContentSize(400, Math.min(Math.ceil(h), max)); w.setResizable(false); w.center() } w.show(); w.webContents.focus() }).catch(() => fin(null)))
  w.loadURL(viva(ELEGIR))
})

module.exports = { pedir, elegir }
