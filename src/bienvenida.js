// La bienvenida (la primera vez, o desde la paleta), las novedades (una sola tarjeta con lo nuevo) y la de una versión nueva
// (sus novedades y actualizar: version.js), en bienvenida.html.
// ventana.js crea una por ventana con su contexto x; la vista, al abrirla. Va encima de todo menos del toast.
// x: win, mem, bar, pal, mkv, panel, uti, ia, layout, rest, onEsc, msg
const { app, WebContentsView } = require('electron')
const { t } = require('./idioma'), ajustes = require('./ajustes'), { MODES } = ajustes, { WELCOME, viva } = require('./vistas')
const atajosM = require('./atajos'), modo = require('./modo'), salir = require('./salir')
const novedades = require('./novedades'), { SECCIONES } = novedades, version = require('./version')
const chatIA = require('./ia'), { extList, extOp } = require('./extensiones'), { desktopInstalled, installDesktop } = require('./comandos')

module.exports = x => {
  const { win, mem, bar, pal, mkv, layout, rest, onEsc, msg } = x
  let wel = null
  // Bienvenida (la primera vez, o desde la paleta): una vista encima de todo, creada al abrirla (wel)
  let welNov = false // novedades: true, una sola tarjeta con lo nuevo; 'act', la de una versión nueva
  const showWelcome = (nov = false) => {
    if (nov === 'act' && !version.pendiente()) return
    welNov = nov
    if (!wel) {
      wel = new WebContentsView({ webPreferences: mem }); wel.setBackgroundColor('#0000'); win.contentView.addChildView(wel)
      wel.webContents.loadURL(viva(WELCOME)); onEsc(wel, hideWelcome); msg(wel, welcomeMsg); layout()
      wel.webContents.once('did-finish-load', () => welLoad())
    } else welLoad()
    bar.setVisible(false); pal.setVisible(false); mkv.setVisible(false); wel.setVisible(true); wel.webContents.focus()
  }
  const welLoad = () => wel.webContents.executeJavaScript(`load(${JSON.stringify({ version: require('../package.json').version, novedades: welNov === true ? novedades.propias() : null, act: welNov === 'act' ? version.pendiente() : null, ias: chatIA.lista(), ia: [chatIA.pref().agente, chatIA.pref().web], desk: desktopInstalled(),
    url: ajustes.urlMode, modo: modo.actual(), exts: extList().map(x => x.dir), repos: require('./sincronizar').S.repos() })})`).catch(() => {})
  let cambio = false // se eligió un modo: al cerrar, si hay ventanas del otro, se ofrece reiniciar (no en medio del recorrido)
  const hideWelcome = () => {
    if (!wel?.getVisible()) return; wel.setVisible(false); rest()
    if (welNov !== 'act') ajustes.save({ bienvenida: ajustes.vista(require('../package.json').version) })
    if (cambio && modo.distintas()) salir.ofrecerReinicio(win, t('Las ventanas abiertas se ven así al reiniciar. ¿Reiniciar ahora?')).then(si => si && require('./comun').reiniciar())
    cambio = false
  }
  const welDone = (k, m, ok) => wel.webContents.executeJavaScript(`done(${JSON.stringify(k)}, ${JSON.stringify(m)}, ${ok})`).catch(() => {})
  const welcomeMsg = async m => {
    if (!m.startsWith('arg:bienvenida:')) return
    let o; try { o = JSON.parse(m.slice(15)) } catch { return }
    if (o.op === 'fin') return hideWelcome()
    if (welNov === 'act' && o.op === 'pagina') return version.pagina()
    if (welNov === 'act' && o.op === 'actualizar') return version.instalar((s, op = {}) => { // el avance, en la tarjeta; si ya se cerró, en un toast
      if (!wel?.getVisible() || welNov !== 'act') return x.note(s, op)
      wel.webContents.executeJavaScript(`estado(${JSON.stringify(s)}, ${JSON.stringify(op.tono || '')}, ${!!op.libre})`).catch(() => {})
    }, true)
    if (o.op === 'url' && MODES.includes(o.v)) return ajustes.setUrlMode(o.v)
    if (o.op === 'modo' && modo.poner(o.v)) { cambio = true; return }
    if (o.op === 'ir' && o.s === 'utilidades') { hideWelcome(); return x.uti.toggle() }
    if (o.op === 'ir' && o.s === 'ia') { hideWelcome(); return x.ia.estado() === 'abierto' || x.ia.toggle() }
    if (o.op === 'ia' && chatIA.elegir(o.k)) return welDone('ia', atajosM.en(t('{n} encendido: Ctrl+Alt+A lo abre', { n: chatIA.SERVICIOS[o.k][0] })), true)
    if (o.op === 'ir' && SECCIONES.includes(o.s)) { hideWelcome(); return x.panel.open(o.s) }
    try {
      if (o.op === 'sync' && typeof o.remoto === 'string') { // conecta el principal (o trae los perfiles que ya tenga el repo)
        const sx = require('./sincronizar'), r = await sx.S.conectar(o.remoto.trim(), 'personal', null, typeof o.frase === 'string' ? o.frase : '')
        sx.tras({ personal: r })
        const q = r.traidos.length ? t('se trajo lo del repo') : r.subidos.length ? t('se subió lo de aquí') : t('al día')
        return welDone('sync', t('Conectado: {p}', { p: q }) + (r.cifrado === 'falta' ? ' ' + t('(las credenciales necesitan la frase del repo)') : ''), true)
      }
      if (o.op === 'escritorio') { const d = installDesktop(app.isPackaged); welDone('escritorio', d[0].toUpperCase() + d.slice(1), desktopInstalled() !== false) }
      else if (o.op === 'ext' && ['react', 'vue', 'redux'].includes(o.dir)) welDone(o.dir, await extOp({ op: 'install', dir: o.dir }), true)
    } catch (e) { welDone(o.op === 'ext' ? o.dir : o.op, t('No se pudo: {e}', { e: e.message }), false) }
  }
  return { show: showWelcome, get view() { return wel }, visible: () => !!wel?.getVisible() }
}
