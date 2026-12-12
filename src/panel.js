// Panel de ajustes (Ctrl+, o el botón de la barra; ventana.js crea uno por ventana con su contexto x): una vista por
// sección (ajustes-*.html dentro de marco.html), creada al abrirla por primera vez, sobre la página. Los datos siguen en
// sus JSON (ajustes, usuarios, mocks, bloqueos, encabezados, sesiones, marcadores, historial).
// x: win, mem, help, bar, pal, mkv, wc, failed, layout, rest, onEsc, msg, users, rules, paintTitle, paintAll, twin,
// nav, useSession (usar una sesión guardada en esta ventana)
const { app, WebContentsView, shell } = require('electron')
const fs = require('fs'), os = require('os')
const { DIR, home, fix, readJson } = require('./comun')
const ajustes = require('./ajustes'), { MODES } = ajustes
const { SECTIONS, SECTION } = require('./vistas')
const { holder } = require('./perfiles')
const { HIST, forget, clear: clearHist, fresh } = require('./historial')
const { extList, extOp } = require('./extensiones')
const { MOCKS, saveMocks } = require('./mocks')
const { USERS, readUsers, saveUsers } = require('./usuarios')
const { BLOCKS, saveBlocks } = require('./bloqueos')
const { desktopInstalled, installDesktop, removeDesktop } = require('./comandos')
const sesiones = require('./sesiones'), marcadores = require('./marcadores'), red = require('./red')

const saveIf = (o, save, file) => { // { host: [...] } desde una sección
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false
  try { save(o); return true } catch (e) { console.error(`argonauta: no se pudo guardar ${file}: ${e.message}`); return false }
}

module.exports = x => {
  const secs = {} // sección -> { v, ready }
  let shown = '', last = 'general'
  const secView = name => secs[name] ||= (() => {
    const v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
    x.win.contentView.addChildView(v, x.win.contentView.children.indexOf(x.help)) // sobre la página; debajo de la ayuda, buscar, auth y la barra
    const ready = new Promise(r => v.webContents.once('did-finish-load', r))
    v.webContents.loadURL(SECTION[name]); x.onEsc(v, close); x.msg(v, m => onSection(name, m))
    secs[name] = { v, ready }; x.layout()
    return secs[name]
  })()
  const run = (name, code) => secs[name]?.v.webContents.executeJavaScript(code).catch(() => {})
  const hostOf = () => { const u = x.failed || x.wc.getURL(); return /^https?:/.test(u) ? new URL(u).host : '' } // la sección abre con este host
  const notFixed = (err, file, short) => err && `${err.replace(file, short)}. Corrígelo a mano: así no se sobrescribe`
  const fileLoad = (name, { all, err }, file) => { // credenciales, mocks, bloqueos y encabezados: load(datos, host, archivo, error)
    const short = home(file)
    return run(name, `load(${[all, hostOf(), short, notFixed(err, file, short) || ''].map(v => JSON.stringify(v))})`)
  }
  const fill = (name, text = '', bad = false, busy = false) => ({ // le pasa a la sección sus datos (y un mensaje para el pie)
    general: () => run(name, `load(${JSON.stringify({ url: ajustes.urlMode, avisos: ajustes.AVISOS.map(([k, n, d]) => ({ k, n, d, on: ajustes.aviso(k) })), dir: home(DIR), desk: desktopInstalled(), msg: text, bad })})`),
    credenciales: () => fileLoad(name, readUsers(), USERS),
    extensiones: () => run(name, `render(${JSON.stringify(extList())}, ${JSON.stringify(text)}, ${bad}, ${busy})`),
    mocks: () => fileLoad(name, readJson(MOCKS), MOCKS),
    bloqueos: () => fileLoad(name, readJson(BLOCKS), BLOCKS),
    encabezados: () => fileLoad(name, readJson(red.HEADERS), red.HEADERS),
    historial: () => run(name, `load(${JSON.stringify({ list: fresh(), file: home(HIST), other: holder() })})`),
    acerca: () => { const p = require('../package.json')
      return run(name, `load(${JSON.stringify({ version: p.version, autor: p.author, repo: p.homepage, electron: process.versions.electron,
        chrome: process.versions.chrome, plataforma: `${os.type()} ${os.release()} (${process.arch})` })})`) },
    marcadores: () => { const { list, err } = marcadores.read(), f = home(marcadores.MARCADORES)
      return run(name, `load(${JSON.stringify({ list, file: f, err: notFixed(err, marcadores.MARCADORES, f), msg: text })})`) },
    sesiones: () => { const { all, err } = sesiones.summary(), f = home(sesiones.SESIONES)
      return run(name, `load(${JSON.stringify({ all, host: hostOf(), file: f, err: notFixed(err, sesiones.SESIONES, f), msg: text })})`) },
  })[name]()
  const open = async name => { // muestra la nueva antes de ocultar la anterior: sin parpadeo
    const prev = shown && shown !== name && secs[shown]; shown = last = name
    const s = secView(name); await s.ready
    if (shown !== name) return
    x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false) // desde la barra de URL, la paleta o el buscador de marcadores: quedan encima
    await fill(name); s.v.setVisible(true); s.v.webContents.focus()
    if (prev) prev.v.setVisible(false)
  }
  const hide = () => { if (!shown) return false; secs[shown].v.setVisible(false); shown = ''; return true } // sin volver a la página (algo la tapa)
  const close = () => hide() && x.rest()
  // Ctrl+, abre la última sección; Ctrl+Shift+U y Ctrl+Shift+K, la suya. Con el panel abierto en esa sección (o con Ctrl+,), lo cierran
  const toggle = name => shown && (!name || name === shown) ? close() : open(name || last)
  const extDo = async o => { // una operación del gestor de extensiones; mientras tanto, los botones quedan desactivados
    const name = o.dir; fill('extensiones', { install: `Instalando ${name}…`, update: `Actualizando ${name}…` }[o.op] || '', false, true)
    try { fill('extensiones', await extOp(o)) } catch (e) { fill('extensiones', `${name}: ${e.message}`, true) }
  }
  const general = async o => {
    let text = '', bad = false
    try {
      if (o.op === 'url' && MODES.includes(o.v)) ajustes.setUrlMode(o.v)
      else if (o.op === 'aviso') ajustes.setAviso(o.k, o.on)
      else if (o.op === 'carpeta') { fs.mkdirSync(DIR, { recursive: true }); text = await shell.openPath(DIR); bad = !!text }
      else if (o.op === 'escritorio') text = o.on ? installDesktop(app.isPackaged) : removeDesktop()
    } catch (e) { text = e.message; bad = true }
    fill('general', text && text[0].toUpperCase() + text.slice(1), bad)
  }
  const onSection = (name, m) => {
    if (m === 'arg:ajustes-close') return close()
    const s = /^arg:ajustes:(\w+)$/.exec(m)
    if (s) return SECTIONS.includes(s[1]) && open(s[1])
    const j = /^arg:(\w+):([\s\S]*)$/.exec(m); if (!j) return
    let o; try { o = JSON.parse(j[2]) } catch { return }
    const here = x.failed || x.wc.getURL()
    if (name === 'credenciales' && j[1] === 'creds') saveIf(o, saveUsers, USERS) && x.users(false)
    else if (name === 'extensiones' && j[1] === 'ext') extDo(o)
    else if (name === 'mocks' && j[1] === 'mocks') saveIf(o, saveMocks, MOCKS) && x.rules(here) // en esta página, ya
    else if (name === 'bloqueos' && j[1] === 'bloqueos') saveIf(o, saveBlocks, BLOCKS) && x.rules(here)
    else if (name === 'encabezados' && j[1] === 'encabezados') saveIf(o, red.saveHeaders, red.HEADERS) && x.paintTitle() // valen desde la próxima petición
    else if (name === 'general' && j[1] === 'general') general(o)
    else if (name === 'sesiones' && j[1] === 'sesiones') { // renombrar, borrar o usarla en esta ventana
      if (o.op === 'use' && typeof o.n === 'string') { close(); return x.useSession(o.n) }
      let text = ''
      try {
        if (o.op === 'rename' && typeof o.to === 'string' && o.to.trim()) { sesiones.rename(o.h, o.from, o.to.trim()); text = `«${o.from}» ahora es «${o.to.trim()}»` }
        else if (o.op === 'del') { sesiones.remove(o.h, o.n); text = `Sesión «${o.n}» borrada` }
      } catch (e) { text = `No se pudo: ${e.message}` }
      fill('sesiones', text)
    }
    else if (name === 'acerca' && j[1] === 'acerca') { // solo los enlaces del autor y el repositorio, en el navegador del sistema
      const p = require('../package.json')
      if (o.op === 'link' && typeof o.u === 'string' && [p.homepage, `https://github.com/${p.author}`].some(y => o.u === y || o.u.startsWith(p.homepage + '/')))
        shell.openExternal(o.u).catch(() => {})
    }
    else if (name === 'marcadores' && j[1] === 'marcadores') { // abrir uno (aquí, o en otra ventana) o guardar el árbol entero
      if (o.op === 'go' && typeof o.u === 'string' && o.u.trim()) return o.nueva ? x.twin(fix(o.u.trim())) : (close(), x.nav(o.u.trim()))
      if (o.op === 'save' && Array.isArray(o.list)) try { marcadores.write(o.list); x.paintAll() } catch (e) { fill('marcadores', `No se pudo guardar: ${e.message}`) }
    }
    else if (name === 'historial' && j[1] === 'historial') { // abrir una entrada, borrarla o vaciarlo (si no lo usa otro proceso)
      if (o.op === 'go' && typeof o.u === 'string') return close(), x.nav(o.u)
      if (holder()) return
      if (o.op === 'del' && typeof o.u === 'string') forget(o.u)
      else if (o.op === 'clear') clearHist()
      fill('historial')
    }
  }
  return { open, close, hide, toggle, fill, get shown() { return shown }, get last() { return last }, views: () => Object.values(secs).map(s => s.v) }
}
