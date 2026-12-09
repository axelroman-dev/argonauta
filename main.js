#!/usr/bin/env bun
// argonauta: navegador inerte. Sin pestañas, sin menú, sin memoria. MIT.
// Ayuda: misma lista para `argo --help` y para F1 dentro del navegador.
const KEYS = [['Ctrl+L', 'Barra de URL (Enter confirma, Esc cierra)'], ['Ctrl+N', 'Ventana nueva en blanco'], ['Ctrl+R', 'Recargar'],
  ['Ctrl+Shift+R', 'Recargar sin caché'], ['Ctrl+B', 'Alternar borde fino'],
  ['Ctrl+U', 'Usuarios de prueba del login (ver usuarios.json)'], ['F12 / Ctrl+Shift+I', 'DevTools'], ['F1 / Ctrl+/', 'Esta ayuda']]
if (process.argv.some(a => a === '--help' || a === '-h')) {
  console.log("uso: argo [--temp] [--fg] ['url']   sin url abre http://localhost:3000\n  --temp   no usar el perfil persistente de localhost\n" +
    "  --fg     quedarse en primer plano, con los mensajes en la terminal (por defecto se separa de ella)\n" +
    "  --help   mostrar esta ayuda\n\natajos:\n" + KEYS.map(([k, d]) => `  ${k.padEnd(20)}${d}`).join('\n'))
  process.exit(0)
}
if (!process.versions.electron) { // lanzado como `argonauta`/`argo` desde bun/node: delega en electron
  const fg = process.argv.includes('--fg'), args = [__dirname, ...process.argv.slice(2)]
  const p = require('child_process').spawn(require('electron'), args, fg ? { stdio: 'inherit' } : { stdio: 'ignore', detached: true })
  if (fg) { for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s)); p.on('exit', c => process.exit(c ?? 0)) }
  else p.unref() // separado de la terminal: el prompt vuelve al instante y cerrarla no cierra el navegador
} else argonauta()

function argonauta() {
const { app, BaseWindow, WebContentsView, Menu, session } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net')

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
const arg = process.argv.slice(app.isPackaged ? 1 : 2).find(a => !a.startsWith('-'))
// Barra de título: se arrastra para mover; muestra el título de la web y los controles (avisan a main vía console.log).
const G = 32, TITLE = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;display:flex;align-items:center;' +
  'background:#1b1b1b;color:#bbb;font:13px system-ui;user-select:none;-webkit-app-region:drag}#t{flex:1;padding:0 12px;' +
  'overflow:hidden;white-space:nowrap;text-overflow:ellipsis}b{-webkit-app-region:no-drag;width:46px;height:100%;' +
  'display:grid;place-items:center}b:hover{background:#333}b:last-child:hover{background:#c42b1c;color:#fff}</style>' +
  '<div id=t>argonauta</div>' + [['min', 'M1 5h8'], ['max', 'M1.5 1.5h7v7h-7z'], ['close', 'M1 1l8 8M9 1l-8 8']].map(([a, d]) =>
  `<b onclick="console.log('arg:${a}')"><svg width=10 height=10 fill=none stroke=currentColor><path d="${d}"/></svg></b>`).join(''))
const HELP = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;display:grid;place-items:center;' +
  'background:#000b;color:#ccc;font:14px system-ui}table{background:#1b1b1b;padding:16px 20px;border-radius:8px;border-spacing:18px 8px}' +
  'td:first-child{font-family:monospace;color:#fff}</style><table>' + KEYS.map(([k, d]) => `<tr><td>${k}<td>${d}`).join('') +
  '</table><script>onclick = () => console.log("arg:help")</script>')
// Barra de URL flotante: tarjeta separada del borde; el host se resalta. El texto real de la input es transparente
// y debajo (#m) se pinta una copia coloreada, alineada gracias a la fuente monoespaciada.
const BAR = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;overflow:hidden;background:#0005}' +
  '#c{position:relative;box-sizing:border-box;width:min(760px,calc(100% - 48px));height:46px;margin:16px auto 0;padding:0 16px;' +
  'background:#1c1c1f;border:1px solid #3a3a40;border-radius:12px;box-shadow:0 16px 40px #000a,0 0 0 4px #0003}' +
  '#i{all:unset;display:block;width:100%;height:44px;color:transparent;caret-color:#fff}' + // all:unset primero: si no, borra la fuente
  '#m,#i{font:14px/44px ui-monospace,"JetBrains Mono",monospace;white-space:pre}#m{position:absolute;inset:0 16px;overflow:hidden;' +
  'color:#6b6b75;pointer-events:none}#m b{font-weight:400;color:#fff;background:#2b4f80;border-radius:3px;box-shadow:0 0 0 3px #2b4f80}' +
  '#i::selection{background:#5b8def55}#i::placeholder{color:#55555c}</style>' +
  '<div id=c><div id=m></div><input id=i spellcheck=false placeholder="Escribe una URL o un host…"></div><script>' +
  'const esc = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);' +
  'function paint() { const [, p = "", h, r] = /^([a-z][\\w+.-]*:\\/\\/)?([^\\/?#]*)([\\s\\S]*)$/i.exec(i.value);' +
  ' m.innerHTML = esc(p) + (h ? "<b>" + esc(h) + "</b>" : "") + esc(r) }' +
  'i.oninput = paint; (function f() { m.scrollLeft = i.scrollLeft; requestAnimationFrame(f) })();' +
  'onmousedown = e => { if (!c.contains(e.target)) console.log("arg:bar") }</script>')

// Página de error propia (Electron, a diferencia de Chrome, deja la vista en blanco). Ctrl+R reintenta la URL original.
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const WHY = { [-105]: 'Ese host no existe. Revisa que esté bien escrito.', [-102]: 'Nadie responde en esa dirección. ¿Está levantado el servidor?',
  [-106]: 'No hay conexión a internet.', [-118]: 'El servidor tardó demasiado en responder.', [-100]: 'El servidor cerró la conexión.',
  [-101]: 'Se cortó la conexión.', [-109]: 'No se puede llegar a esa dirección.' }
const notice = (u, h1, body, tt = 'Error') => 'data:text/html;charset=utf-8,' + encodeURIComponent(`<title>${tt} · ${esc(u)}</title><style>` +
  'body{margin:0;height:100vh;display:grid;place-items:center;background:#161618;color:#aaa;font:15px system-ui}main{max-width:640px;padding:24px}' +
  'h1{margin:0 0 12px;color:#fff;font-size:22px;font-weight:600}.u{font:14px ui-monospace,monospace;color:#8ab4f8;word-break:break-all}' +
  'code{color:#777;font-size:13px}kbd{font:12px ui-monospace,monospace;color:#ddd;background:#2a2a2e;border:1px solid #3a3a40;' +
  `border-radius:4px;padding:2px 6px}</style><main><h1>${h1}</h1><p class=u>${esc(u)}</p>${body}</main>`)
const errorPage = (u, code, desc) => notice(u, 'No se pudo abrir la página',
  `<p>${WHY[code] || (code <= -200 && code > -300 ? 'El certificado del sitio no es válido.' : 'Falló la carga.')}</p>` +
  `<p><code>${esc(desc)} (${code})</code></p><p><kbd>Ctrl+R</kbd> reintentar &nbsp; <kbd>Ctrl+L</kbd> cambiar la URL</p>`)
// localhost con ERR_CONNECTION_REFUSED: el servidor de desarrollo puede estar arrancando; se reintenta cada 2 s, hasta 60 veces.
const DEV = /^https?:\/\/(localhost|127\.0\.0\.1)([:/?#]|$)/i, TRIES = 60
const waitPage = (u, n) => notice(u, 'Esperando al servidor…', `<p>Intento ${n} de ${TRIES}; la página se abre sola al conectar.</p>` +
  '<p><kbd>Ctrl+L</kbd> cambiar la URL</p>', 'Esperando')
process.removeAllListeners('warning') // se calla solo "Failed to load URL" (ya se ve la página de error); el resto se muestra
process.on('warning', w => /Failed to load URL/.test(w.message) || console.warn(`${w.name}: ${w.message}`))

// Localhost: perfil persistente en ~/.config/argonauta/localhost (no hay que loguearse cada vez). --temp lo desactiva.
// Solo un proceso a la vez lo usa (el dueño, con el pid en LOCK). Escucha en SOCK: otra instancia que arranque con
// localhost le pasa la URL y sale, y el dueño abre una ventana. Si una ventana en blanco navega a localhost con otro dueño, va en temporal.
const LOCAL = path.join(app.getPath('appData'), 'argonauta', 'localhost'), LOCK = path.join(LOCAL, 'argonauta.pid')
const SOCK = path.join(LOCAL, 'argonauta.sock')
const persist = u => !process.argv.includes('--temp') && /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u)
const ours = pid => { try { return /electron|argonauta/i.test(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8')) } catch { return false } }
const holder = () => { let p = 0; try { p = +fs.readFileSync(LOCK, 'utf8') } catch {} return p && p !== process.pid && ours(p) ? p : 0 }
if (!holder()) { rm(LOCK); rm(SOCK) } // lock huérfano de un cierre brusco (o pid reutilizado por otro programa)
let owner = null
const sessionFor = u => {
  if (!persist(u)) return session.fromPartition('argonauta')
  if (owner === null) {
    fs.mkdirSync(LOCAL, { recursive: true }); owner = !holder()
    if (owner) {
      fs.writeFileSync(LOCK, String(process.pid)); rm(SOCK); process.on('exit', () => { rm(LOCK); rm(SOCK) })
      net.createServer(c => { let d = ''; c.on('data', b => d += b).on('end', () => (d = d.split('\n')[0].trim()) && open(fix(d))) })
        .on('error', e => console.error(`argonauta: ${e.message}`)).listen(SOCK)
    } else console.error('argonauta: el perfil de localhost está en uso por otro proceso; esta sesión es temporal')
  }
  return owner ? session.fromPath(LOCAL) : session.fromPartition('argonauta')
}

// Usuarios de prueba: ~/.config/argonauta/usuarios.json, { "host:puerto": [{ nombre, usuario, clave }] }, editado a mano.
// En un login se ofrece un desplegable; la página solo recibe nombre y usuario, y la clave se escribe al elegir.
const USERS = path.join(app.getPath('appData'), 'argonauta', 'usuarios.json')
let loose = false // usuarios.json legible por otros usuarios del sistema
const usersFor = u => {
  if (!/^https?:/.test(u)) return []
  let all; try { all = JSON.parse(fs.readFileSync(USERS, 'utf8')); loose = !!(fs.statSync(USERS).mode & 0o077) }
  catch (e) { if (e.code !== 'ENOENT') console.error(`argonauta: ${USERS}: ${e.message}`); return [] }
  const { host, hostname } = new URL(u), l = all[host] || all[hostname]
  return Array.isArray(l) ? l : []
}
function picker(list, show, warn) { // se ejecuta en la página, en un mundo aislado (comparte el DOM, no las variables)
  const A = window.__arg ||= {}; A.list = list; A.warn = warn
  if (!A.box) {
    const host = A.box = document.createElement('argonauta-usuarios'), root = host.attachShadow({ mode: 'closed' })
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;display:none'
    root.innerHTML = '<style>#b{min-width:260px;max-width:440px;background:#1c1c1f;border:1px solid #3a3a40;border-radius:10px;' +
      'box-shadow:0 12px 32px #000a;padding:4px;font:13px system-ui;color:#ddd}.i{padding:7px 10px;border-radius:6px;' +
      'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:default}.i b{color:#fff;font-weight:600}' +
      '.i span{color:#888;margin-left:8px}.i.s{background:#2b4f80}.i.s span{color:#cde}.m{padding:6px 10px;color:#888;font-size:12px}' +
      '.w{padding:6px 10px;color:#e8a33d;font-size:12px}</style><div id=b></div>'
    const b = root.getElementById('b'), text = e => e instanceof HTMLInputElement && /^(text|email|tel)$/.test(e.type)
    const shown = e => e.offsetParent !== null, pwOf = e => [...(e.form || document).querySelectorAll('input[type=password]')].find(shown)
    const login = e => e instanceof HTMLInputElement && !e.disabled && !e.readOnly && (e.type === 'password' || (text(e) && !!pwOf(e)))
    let sel = 0, field = null, timer
    const div = (c, t) => Object.assign(document.createElement('div'), { className: c, textContent: t ?? '' })
    const close = () => { host.style.display = 'none'; field = null }
    const place = () => {
      if (!field) return Object.assign(host.style, { top: '16px', left: '50%', transform: 'translateX(-50%)' })
      const r = field.getBoundingClientRect(); Object.assign(host.style, { top: r.bottom + 4 + 'px', left: r.left + 'px', transform: '' })
    }
    const render = msg => {
      const items = msg ? [div('m', msg)] : !A.list.length ? [div('m', `No hay usuarios para ${location.host} en usuarios.json`)]
        : A.list.map((x, i) => {
          const d = div('i' + (i === sel ? ' s' : '')); d.append(Object.assign(document.createElement('b'), { textContent: x.n }))
          if (x.u && x.u !== x.n) d.append(Object.assign(document.createElement('span'), { textContent: x.u }))
          d.onmousedown = e => { e.preventDefault(); choose(i, e.shiftKey) }; d.onmouseenter = () => { sel = i; render() }
          return d
        }).concat(div('m', 'Enter rellena · Shift+Enter rellena y envía · Esc cierra'))
      if (A.warn) items.push(div('w', 'usuarios.json lo pueden leer otros usuarios: chmod 600'))
      b.replaceChildren(...items)
    }
    const open = (e, msg) => {
      clearTimeout(timer); field = e; sel = 0; A.target = e || A.target
      if (!host.isConnected) document.documentElement.append(host)
      render(msg); host.style.display = 'block'; place()
      if (msg) timer = setTimeout(close, 2500)
    }
    const choose = (i, submit) => { close(); console.log(`arg:login:${i}${submit ? ':s' : ''}`) }
    A.fill = (u, p, submit) => { // lo llama main con la clave, después de elegir
      const t = A.target; if (!t?.isConnected) return
      const pw = t.type === 'password' ? t : pwOf(t), scope = (pw || t).form || document
      const user = t.type !== 'password' ? t : [...scope.querySelectorAll('input')].filter(e => text(e) && shown(e) &&
        pw.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING).at(-1)
      const set = (e, v) => { // con el setter nativo y eventos input/change, para que React, Vue, etc. lo noten
        if (!e) return; e.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v)
        for (const k of ['input', 'change']) e.dispatchEvent(new Event(k, { bubbles: true }))
      }
      A.filling = true; set(user, u); set(pw, p); A.filling = false; close()
      if (submit) { const s = scope.querySelector('button[type=submit],input[type=submit],button:not([type])'); s ? s.click() : (pw || t).form?.requestSubmit() }
    }
    A.open = () => { // Ctrl+U
      const a = document.activeElement, e = login(a) || text(a) ? a : [...document.querySelectorAll('input[type=password]')].find(shown)
      if (!e) return open(null, 'No hay un campo de usuario o contraseña en esta página')
      if (e !== a) { A.filling = true; e.focus(); A.filling = false }
      open(e)
    }
    addEventListener('focusin', e => { if (!A.filling && A.list.length && login(e.target)) open(e.target) }, true)
    addEventListener('click', e => { if (A.list.length && host.style.display === 'none' && login(e.target)) open(e.target) }, true)
    addEventListener('focusout', () => setTimeout(() => { if (field && document.activeElement !== field) close() }), true)
    addEventListener('scroll', place, true); addEventListener('resize', place)
    addEventListener('keydown', e => {
      if (host.style.display === 'none' || !field) return
      const n = A.list.length
      if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { sel = (sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; render() }
      else if (n && e.key === 'Enter') choose(sel, e.shiftKey)
      else if (e.key === 'Escape') close()
      else return
      e.preventDefault(); e.stopImmediatePropagation()
    }, true)
  }
  if (show) A.open()
}

function open(url, ask) { // una ventana = una página; Ctrl+N abre otra en blanco
  const win = new BaseWindow({ width: 1280, height: 800, frame: false, backgroundColor: '#666' }), mem = { session: session.fromPartition('argonauta') }
  const bar = new WebContentsView({ webPreferences: mem }), title = new WebContentsView({ webPreferences: mem })
  const help = new WebContentsView({ webPreferences: mem })
  for (const v of [title, help, bar]) win.contentView.addChildView(v)
  help.setBackgroundColor('#0000'); bar.setBackgroundColor('#0000'); help.setVisible(false); bar.setVisible(false)
  title.webContents.loadURL(TITLE); bar.webContents.loadURL(BAR); help.webContents.loadURL(HELP)

  let border = false, helping = false, page, wc, ses, failed = null // failed: URL que no cargó (se muestra la página de error)
  let retry = null // { u, n, t }: reintento automático en curso (ver DEV)
  const stopRetry = () => { if (retry) clearTimeout(retry.t); retry = null }
  const layout = () => {
    const { width: w, height: h } = win.getContentBounds(), b = border ? 1 : 0
    title.setBounds({ x: b, y: b, width: w - 2 * b, height: G })
    for (const v of [page, help, bar]) v.setBounds({ x: b, y: b + G, width: w - 2 * b, height: h - 2 * b - G })
  }
  const blank = () => /^(about:blank)?$/.test(wc.getURL())
  const hideBar = () => { bar.setVisible(false); wc.focus() }
  const toggleHelp = () => { helping = !helping; help.setVisible(helping); (helping ? help.webContents : wc).focus() }
  const showBar = () => {
    if (retry) { stopRetry(); wc.loadURL(errorPage(failed, -102, 'ERR_CONNECTION_REFUSED')).catch(() => {}) } // Ctrl+L cancela la espera
    bar.setVisible(true); bar.webContents.focus()
    bar.webContents.executeJavaScript(`i.value=${JSON.stringify(failed || (blank() ? '' : wc.getURL()))};paint();i.focus();i.select()`)
  }
  const keys = (e, i) => {
    if (i.type !== 'keyDown') return
    const c = i.control || i.meta, k = i.key.toLowerCase()
    if (i.key === 'F12' || (c && i.shift && k === 'i')) wc.isDevToolsOpened() ? wc.closeDevTools() : wc.openDevTools({ mode: 'detach' })
    else if (c && k === 'r') failed ? nav(failed) : i.shift ? wc.reloadIgnoringCache() : wc.reload()
    else if (c && k === 'b') { border = !border; layout() }
    else if (c && k === 'l') showBar()
    else if (c && k === 'n') open('about:blank', true)
    else if (c && k === 'u') users(true)
    else if (i.key === 'F1' || (c && i.key === '/')) toggleHelp()
    else return
    e.preventDefault()
  }
  const world = code => wc.executeJavaScriptInIsolatedWorld(1001, [{ code }]).catch(() => {})
  const users = show => { // inyecta el desplegable si hay usuarios para este host (o siempre, con Ctrl+U)
    const l = usersFor(wc.getURL()); if (!l.length && !show) return
    world(`(${picker})(${JSON.stringify(l.map(x => ({ n: String(x.nombre ?? x.usuario ?? ''), u: String(x.usuario ?? '') })))}, ${show}, ${loose})`)
  }
  const mount = u => { // crea la vista de la página con el perfil que toca a esa URL
    if (page) { win.contentView.removeChildView(page); wc.close() }
    ses = sessionFor(u); page = new WebContentsView({ webPreferences: { session: ses } }); wc = page.webContents
    win.contentView.addChildView(page, 1); page.setBackgroundColor(u === 'about:blank' ? '#161618' : '#fff')
    wc.on('before-input-event', keys)
    wc.on('did-navigate', (e, u) => { if (!u.startsWith('data:')) failed = null, stopRetry() })
    wc.on('did-fail-load', (e, code, desc, u, main) => { // -3 = navegación cancelada (no es un error real)
      if (!main || code === -3 || u.startsWith('data:')) return
      const n = retry?.u === u ? retry.n + 1 : 1, wait = code === -102 && DEV.test(u) && n <= TRIES
      stopRetry(); failed = u
      if (wait) retry = { u, n, t: setTimeout(() => wc.loadURL(u).catch(() => {}), 2000) } // retry sigue vivo: cuenta el intento
      wc.loadURL(wait ? waitPage(u, n) : errorPage(u, code, desc)).catch(() => {})
    })
    wc.on('dom-ready', () => users(false))
    wc.on('console-message', (e, ...a) => { // arg:login:<i>[:s] = el usuario eligió (y :s, enviar el formulario)
      const m = /^arg:login:(\d+)(:s)?$/.exec(e.message ?? a[1]), x = m && usersFor(wc.getURL())[m[1]]
      if (x) world(`__arg.fill(${JSON.stringify(String(x.usuario ?? ''))}, ${JSON.stringify(String(x.clave ?? ''))}, ${!!m[2]})`)
    })
    wc.setWindowOpenHandler(({ url }) => (nav(url), { action: 'deny' })) // los enlaces nuevos se abren en la misma ventana
    wc.on('page-title-updated', (e, t) => { win.setTitle(t); title.webContents.executeJavaScript(`t.textContent=${JSON.stringify(t)}`) })
    layout()
  }
  const nav = u => { // desde una ventana en blanco, cambia de perfil si la URL lo pide (p. ej. localhost)
    u = fix(u); failed = null; stopRetry(); if (blank() && sessionFor(u) !== ses) mount(u)
    page.setBackgroundColor('#fff'); wc.loadURL(u).catch(() => {}) // un fallo de carga no es un error fatal
  }
  title.webContents.on('before-input-event', keys)
  help.webContents.on('before-input-event', (e, i) => i.type === 'keyDown' && i.key === 'Escape' ? toggleHelp() : keys(e, i))
  help.webContents.on('console-message', (e, ...a) => (e.message ?? a[1]) === 'arg:help' && toggleHelp())
  bar.webContents.on('console-message', (e, ...a) => (e.message ?? a[1]) === 'arg:bar' && hideBar())
  const ctl = { min: () => win.minimize(), max: () => win.isMaximized() ? win.unmaximize() : win.maximize(), close: () => win.close() }
  title.webContents.on('console-message', (e, ...a) => { const m = /^arg:(\w+)$/.exec(e.message ?? a[1]); if (m) ctl[m[1]]?.(), wc.focus() })
  bar.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') hideBar()
    else if (i.key === 'Enter') bar.webContents.executeJavaScript('i.value.trim()').then(u => { if (u) nav(u); hideBar() })
    else return keys(e, i)
  })
  win.on('resize', layout)
  win.on('closed', () => { stopRetry(); for (const v of [title, page, help, bar]) v.webContents.close() }) // BaseWindow no cierra sus vistas solo
  mount(url); url === 'about:blank' ? wc.loadURL(url) : nav(url) // about:blank se carga igual: sin documento no llegan las teclas
  ask ? showBar() : wc.focus()
}
app.on('window-all-closed', () => app.quit())
app.whenReady().then(() => {
  const u = fix(arg || 'localhost:3000')
  if (!persist(u) || !holder()) return open(u)
  const c = net.connect(SOCK, () => c.end(u + '\n')) // el dueño del perfil abre la ventana; si no responde, aquí en temporal
  c.on('error', () => {}).on('close', err => err ? open(u) : app.quit())
})
}
