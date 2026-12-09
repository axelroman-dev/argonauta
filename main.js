#!/usr/bin/env bun
// argonauta: navegador inerte. Sin pestañas, sin menú, sin memoria. MIT.
if (!process.versions.electron) { // lanzado como `argonauta`/`ar` desde bun/node: delega en electron
  const p = require('child_process').spawn(require('electron'), [__dirname, ...process.argv.slice(2)], { stdio: 'inherit' })
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s))
  p.on('exit', c => process.exit(c ?? 0))
} else argonauta()

function argonauta() {
const { app, BaseWindow, WebContentsView, Menu } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path')

// Perfil temporal: userData en /tmp/argonauta-<pid> (se borra al salir) y partición en memoria (sin "persist:").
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
const G = 10, GRIP = 'data:text/html,<body style="margin:0;height:100vh;background:%23222;-webkit-app-region:drag">' // asa para mover
const BAR = 'data:text/html,' + encodeURIComponent('<style>body{margin:0;background:#111}input{all:unset;box-sizing:border-box;' +
  'width:100%;height:36px;padding:0 12px;color:#eee;font:14px monospace}</style><input id=i spellcheck=false>')

app.whenReady().then(() => {
  const win = new BaseWindow({ width: 1280, height: 800, frame: false, backgroundColor: '#666' })
  const page = new WebContentsView({ webPreferences: { partition: 'argonauta' } }), wc = page.webContents
  const bar = new WebContentsView({ webPreferences: { partition: 'argonauta' } })
  const grip = new WebContentsView({ webPreferences: { partition: 'argonauta' } })
  for (const v of [grip, page, bar]) win.contentView.addChildView(v)
  page.setBackgroundColor('#fff'); grip.webContents.loadURL(GRIP); bar.webContents.loadURL(BAR); bar.setVisible(false)

  let border = false
  const layout = () => {
    const { width: w, height: h } = win.getContentBounds(), b = border ? 1 : 0
    grip.setBounds({ x: b, y: b, width: w - 2 * b, height: G })
    page.setBounds({ x: b, y: b + G, width: w - 2 * b, height: h - 2 * b - G })
    bar.setBounds({ x: b, y: b + G, width: w - 2 * b, height: 36 })
  }
  const hideBar = () => { bar.setVisible(false); wc.focus() }
  const keys = (e, i) => {
    if (i.type !== 'keyDown') return
    const c = i.control || i.meta, k = i.key.toLowerCase()
    if (i.key === 'F12') wc.isDevToolsOpened() ? wc.closeDevTools() : wc.openDevTools({ mode: 'detach' })
    else if (c && k === 'r') i.shift ? wc.reloadIgnoringCache() : wc.reload()
    else if (c && k === 'b') { border = !border; layout() }
    else if (c && k === 'l') {
      bar.setVisible(true); bar.webContents.focus()
      bar.webContents.executeJavaScript(`i.value=${JSON.stringify(wc.getURL())};i.focus();i.select()`)
    } else return
    e.preventDefault()
  }
  wc.on('before-input-event', keys)
  bar.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') hideBar()
    else if (i.key === 'Enter') bar.webContents.executeJavaScript('i.value.trim()').then(u => { if (u) go(wc, u); hideBar() })
    else return keys(e, i)
  })
  wc.setWindowOpenHandler(({ url }) => (go(wc, url), { action: 'deny' })) // sin pestañas ni ventanas nuevas
  wc.on('page-title-updated', (e, t) => win.setTitle(t))
  win.on('resize', layout); win.on('closed', () => app.quit())
  layout(); go(wc, arg || 'localhost:3000'); wc.focus()
})
}
