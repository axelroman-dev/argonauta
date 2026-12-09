#!/usr/bin/env bun
// argonauta: navegador inerte. Sin pestañas, sin menú, sin memoria. MIT.
if (!process.versions.electron) { // lanzado como `argonauta`/`ar` desde bun/node: delega en electron
  const p = require('child_process').spawn(require('electron'), [__dirname, ...process.argv.slice(2)], { stdio: 'inherit' })
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
  p.on('exit', c => process.exit(c ?? 0))
} else argonauta()

function argonauta() {
const { app, BaseWindow, WebContentsView, Menu, session } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path')

// Perfil temporal (todo menos localhost): userData en /tmp/argonauta-<pid> (se borra al salir) y partición en memoria (sin "persist:").
const T = os.tmpdir(), tmp = path.join(T, `argonauta-${process.pid}`)
const rm = d => { try { fs.rmSync(d, { recursive: true, force: true }) } catch {} }
const alive = pid => { try { return process.kill(pid, 0) } catch (e) { return e.code === 'EPERM' } }
for (const d of fs.readdirSync(T)) if (/^argonauta-\d+$/.test(d) && !alive(+d.slice(10))) rm(path.join(T, d)) // restos de cierres bruscos
fs.mkdirSync(tmp, { recursive: true }); app.setPath('userData', tmp)
process.on('exit', () => rm(tmp))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.quit())
Menu.setApplicationMenu(null)

const fix = u => /^[a-z][\w+.-]*:(\/\/|\D)/i.test(u) ? u
  : (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u) ? 'http://' : 'https://') + u
const go = (wc, u) => wc.loadURL(fix(u)).catch(() => {}) // un fallo de carga no es un error fatal
const arg = process.argv.slice(app.isPackaged ? 1 : 2).find(a => !a.startsWith('-'))
// Barra de título: se arrastra para mover; muestra el título de la web y los controles (avisan a main vía console.log).
const G = 32, TITLE = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;display:flex;align-items:center;' +
  'background:#1b1b1b;color:#bbb;font:13px system-ui;user-select:none;-webkit-app-region:drag}#t{flex:1;padding:0 12px;' +
  'overflow:hidden;white-space:nowrap;text-overflow:ellipsis}b{-webkit-app-region:no-drag;width:46px;height:100%;' +
  'display:grid;place-items:center}b:hover{background:#333}b:last-child:hover{background:#c42b1c;color:#fff}</style>' +
  '<div id=t>argonauta</div>' + [['min', 'M1 5h8'], ['max', 'M1.5 1.5h7v7h-7z'], ['close', 'M1 1l8 8M9 1l-8 8']].map(([a, d]) =>
  `<b onclick="console.log('arg:${a}')"><svg width=10 height=10 fill=none stroke=currentColor><path d="${d}"/></svg></b>`).join(''))
const BAR = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;background:#111}input{all:unset;box-sizing:border-box;' +
  'width:100%;height:36px;padding:0 12px;color:#eee;font:14px monospace}</style><input id=i spellcheck=false>')

// Localhost: perfil persistente en ~/.config/argonauta/localhost (no hay que loguearse cada vez). --temp lo desactiva.
// Solo un proceso a la vez lo usa (ventanas de Ctrl+N incluidas); si otro lo tiene, este va en temporal.
const LOCAL = path.join(app.getPath('appData'), 'argonauta', 'localhost'), LOCK = path.join(LOCAL, 'argonauta.pid')
let owner = null
const sessionFor = u => {
  if (process.argv.includes('--temp') || !/^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u)) return session.fromPartition('argonauta')
  if (owner === null) {
    fs.mkdirSync(LOCAL, { recursive: true }); let p = 0; try { p = +fs.readFileSync(LOCK, 'utf8') } catch {}
    owner = !(p && p !== process.pid && alive(p))
    if (owner) { fs.writeFileSync(LOCK, String(process.pid)); process.on('exit', () => rm(LOCK)) }
    else console.error('argonauta: el perfil de localhost está en uso por otro proceso; esta sesión es temporal')
  }
  return owner ? session.fromPath(LOCAL) : session.fromPartition('argonauta')
}

function open(url, ask) { // una ventana = una página; Ctrl+N abre otra
  const win = new BaseWindow({ width: 1280, height: 800, frame: false, backgroundColor: '#666' }), mem = { session: session.fromPartition('argonauta') }
  const page = new WebContentsView({ webPreferences: { session: sessionFor(url) } }), wc = page.webContents
  const bar = new WebContentsView({ webPreferences: mem }), title = new WebContentsView({ webPreferences: mem })
  for (const v of [title, page, bar]) win.contentView.addChildView(v)
  page.setBackgroundColor('#fff'); title.webContents.loadURL(TITLE); bar.webContents.loadURL(BAR); bar.setVisible(false)

  let border = false
  const layout = () => {
    const { width: w, height: h } = win.getContentBounds(), b = border ? 1 : 0
    title.setBounds({ x: b, y: b, width: w - 2 * b, height: G })
    page.setBounds({ x: b, y: b + G, width: w - 2 * b, height: h - 2 * b - G })
    bar.setBounds({ x: b, y: b + G, width: w - 2 * b, height: 36 })
  }
  const hideBar = () => { bar.setVisible(false); wc.focus() }
  const showBar = () => {
    bar.setVisible(true); bar.webContents.focus()
    bar.webContents.executeJavaScript(`i.value=${JSON.stringify(wc.getURL() || url)};i.focus();i.select()`)
  }
  const keys = (e, i) => {
    if (i.type !== 'keyDown') return
    const c = i.control || i.meta, k = i.key.toLowerCase()
    if (i.key === 'F12' || (c && i.shift && k === 'i')) wc.isDevToolsOpened() ? wc.closeDevTools() : wc.openDevTools({ mode: 'detach' })
    else if (c && k === 'r') i.shift ? wc.reloadIgnoringCache() : wc.reload()
    else if (c && k === 'b') { border = !border; layout() }
    else if (c && k === 'l') showBar()
    else if (c && k === 'n') open(wc.getURL() || url, true)
    else return
    e.preventDefault()
  }
  wc.on('before-input-event', keys); title.webContents.on('before-input-event', keys)
  const ctl = { min: () => win.minimize(), max: () => win.isMaximized() ? win.unmaximize() : win.maximize(), close: () => win.close() }
  title.webContents.on('console-message', (e, ...a) => { const m = /^arg:(\w+)$/.exec(e.message ?? a[1]); if (m) ctl[m[1]]?.(), wc.focus() })
  bar.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') hideBar()
    else if (i.key === 'Enter') bar.webContents.executeJavaScript('i.value.trim()').then(u => { if (u) go(wc, u); hideBar() })
    else return keys(e, i)
  })
  wc.setWindowOpenHandler(({ url }) => (go(wc, url), { action: 'deny' })) // los enlaces nuevos se abren en la misma ventana
  wc.on('page-title-updated', (e, t) => { win.setTitle(t); title.webContents.executeJavaScript(`t.textContent=${JSON.stringify(t)}`) })
  win.on('resize', layout)
  win.on('closed', () => { for (const v of [title, page, bar]) v.webContents.close() }) // BaseWindow no cierra sus vistas solo
  layout(); go(wc, url); ask ? showBar() : wc.focus()
}
app.on('window-all-closed', () => app.quit())
app.whenReady().then(() => open(fix(arg || 'localhost:3000')))
}
