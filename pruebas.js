// Pruebas de argonauta: `bun run prueba`. Abren una ventana de verdad unos segundos; no tocan ~/.config.
// Un servidor local hace de sitio (http y https con certificado propio) y "externo.test" apunta a 127.0.0.1.
// SOLO=<regex> corre solo las pruebas cuyo nombre coincide. En el sandbox de Claude: bunx electron pruebas.js --no-sandbox --no-zygote --disable-gpu --in-process-gpu
const { app, BaseWindow, BrowserWindow, Menu, clipboard } = require('electron')
let shown = null; Menu.prototype.popup = function () { shown = this } // el menú contextual no se abre: se revisa y se usa a mano
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), https = require('https')
for (const d of fs.readdirSync(os.tmpdir())) if (d.startsWith('argonauta-prueba-')) // restos: Chromium escribe después de borrarlo
  fs.rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true })
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'argonauta-prueba-'))
app.setPath('appData', dir)
app.commandLine.appendSwitch('host-resolver-rules', 'MAP externo.test 127.0.0.1')

const html = (t, body = '') => `<!doctype html><meta charset=utf-8><title>${t}</title>${body}`
const routes = {
  '/': html('Inicio', 'hola mundo, hola'),
  '/dos': html('Dos', '<a id=a href="/destino" style="display:block;padding:20px">enlace</a>'),
  '/editor': html('Editor', '<div id=e contenteditable>texto</div><input id=n>' +
    '<script>window.k = []; addEventListener("keydown", e => e.ctrlKey && k.push(e.key))</script>'),
}
const handler = (q, r) => {
  if (q.url === '/auth' && q.headers.authorization !== 'Basic ' + Buffer.from('yo:secreto').toString('base64'))
    return r.writeHead(401, { 'WWW-Authenticate': 'Basic realm="pruebas"' }).end(html('Sin permiso'))
  r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(q.url === '/auth' ? html('Dentro') : routes[q.url] ?? html('Seguro'))
}
require('child_process').execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
  '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' })
const web = http.createServer(handler).listen(0)
const tls = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, handler).listen(0)

const wait = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, what, ms = 5000) => {
  for (let t = 0; t < ms; t += 50) { try { const v = await f(); if (v) return v } catch {} await wait(50) }
  throw new Error(`tiempo agotado: ${what}`)
}
const key = (w, keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) w.sendInputEvent({ type, keyCode, modifiers }) }
let fails = 0
const only = process.env.SOLO && new RegExp(process.env.SOLO, 'i') // SOLO=zoom bun run prueba: solo las que coinciden
const check = async (name, f) => {
  if (only && !only.test(name)) return
  try { await f(); console.log(`✓ ${name}`) } catch (e) { fails++; console.log(`✗ ${name}: ${e.message}`) }
}

web.on('listening', () => tls.on('listening', () => {
  const P = web.address().port, S = tls.address().port, L = `http://localhost:${P}`
  process.argv.push(`${L}/`)
  require('./main.js')
  app.whenReady().then(async () => {
    const win = await until(() => BaseWindow.getAllWindows()[0], 'ventana')
    const [title, page, , , find, auth] = win.contentView.children, wc = () => win.contentView.children[1].webContents
    const js = (w, code) => w.executeJavaScript(code, true)
    const titled = (t, w = wc()) => until(() => w.getTitle() === t, `título «${t}» (hay «${w.getTitle()}»)`)
    const go = async (u, t) => { wc().loadURL(u).catch(() => {}); await titled(t) }
    await titled('Inicio'); await wait(300)

    await check('atrás y adelante con Alt+← / Alt+→', async () => {
      await go(`${L}/dos`, 'Dos')
      key(wc(), 'Left', ['alt']); await titled('Inicio')
      key(wc(), 'Right', ['alt']); await titled('Dos')
    })
    await check('zoom con Ctrl+= y Ctrl+0, con el porcentaje en la barra', async () => {
      key(wc(), '=', ['control']); await until(() => wc().getZoomFactor() > 1.09, 'zoom 110 %')
      await until(async () => await js(title.webContents, 'z.hidden ? "" : z.textContent') === '110%', 'chip 110 %')
      key(wc(), '0', ['control']); await until(() => wc().getZoomFactor() === 1, 'zoom 100 %')
      await until(() => js(title.webContents, 'z.hidden'), 'chip oculto')
    })
    await check('buscar en la página con Ctrl+F', async () => {
      await go(`${L}/`, 'Inicio')
      key(wc(), 'F', ['control']); await until(() => find.getVisible(), 'barra de búsqueda visible')
      find.webContents.insertText('hola')
      await until(async () => await js(find.webContents, 'n.textContent') === '1/2', 'contador 1/2')
      key(find.webContents, 'Return'); await until(async () => await js(find.webContents, 'n.textContent') === '2/2', 'contador 2/2')
      key(find.webContents, 'Escape'); await until(() => !find.getVisible(), 'barra de búsqueda oculta')
    })
    await check('autenticación HTTP básica', async () => {
      wc().loadURL(`${L}/auth`).catch(() => {}); await until(() => auth.getVisible(), 'diálogo visible')
      await until(async () => /pide usuario/.test(await js(auth.webContents, 'w.textContent')), 'texto del diálogo')
      await js(auth.webContents, 'u.value = "yo"; k.value = "secreto"'); key(auth.webContents, 'Return')
      await titled('Dentro'); if (auth.getVisible()) throw new Error('el diálogo sigue visible')
    })
    await check('permisos: localhost sí, sitios externos no', async () => {
      await go(`${L}/`, 'Inicio')
      if (await js(wc(), 'Notification.permission') !== 'granted') throw new Error('localhost no tiene permiso')
      await go(`http://externo.test:${P}/dos`, 'Dos')
      const p = await js(wc(), 'Notification.requestPermission()')
      if (p !== 'denied') throw new Error(`externo.test recibió «${p}»`)
    })
    await check('certificado propio: se acepta en localhost y no en otro host', async () => {
      await go(`https://localhost:${S}/seguro`, 'Seguro')
      await go(`https://externo.test:${S}/seguro`, 'No se pudo abrir la página')
    })
    await check('atrás desde una página de error no vuelve a fallar', async () => {
      key(wc(), 'Left', ['alt']); await titled('Seguro'); await wait(300)
      key(wc(), 'Right', ['alt']); await titled('No se pudo abrir la página')
      await until(async () => (await js(title.webContents, 'u.textContent')).includes('externo.test'), 'URL original en la barra')
    })
    await check('caída del proceso de la página', async () => {
      await go(`${L}/dos`, 'Dos'); wc().forcefullyCrashRenderer(); await titled('La página se cayó')
      key(wc(), 'R', ['control']); await titled('Dos')
    })
    await check('popups: window.open con tamaño abre uno de verdad, sin tamaño navega aquí', async () => {
      await go(`${L}/`, 'Inicio')
      await js(wc(), 'window.open("/dos", "p", "width=420,height=320"), 1')
      const pop = await until(() => BrowserWindow.getAllWindows().find(w => w instanceof BrowserWindow), "popup")
      await titled('Dos', pop.webContents)
      if (!await pop.webContents.executeJavaScript('!!window.opener')) throw new Error('el popup no tiene window.opener')
      pop.close(); await js(wc(), 'window.open("/dos"), 1'); await titled('Dos')
      if (BrowserWindow.getAllWindows().some(w => w instanceof BrowserWindow)) throw new Error('se abrió otra ventana')
    })
    await check('Ctrl+B llega a un editor y fuera de él alterna el borde', async () => {
      await go(`${L}/editor`, 'Editor')
      await js(wc(), 'e.focus()'); key(wc(), 'B', ['control'])
      await until(() => js(wc(), 'k.includes("b")'), 'el editor recibió Ctrl+B')
      if (page.getBounds().x !== 0) throw new Error('alternó el borde dentro del editor')
      await js(wc(), 'n.focus()'); key(wc(), 'B', ['control']); await until(() => page.getBounds().x === 1, 'borde activado')
      key(wc(), 'B', ['control']); await until(() => page.getBounds().x === 0, 'borde desactivado')
    })
    await check('menú contextual: enlace, texto editable e inspeccionar', async () => {
      const right = async (x, y) => {
        shown = null
        for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x, y, button: 'right', clickCount: 1 })
        await until(() => shown, 'menú'); return shown.items.filter(i => i.type !== 'separator')
      }
      const labels = l => l.map(i => i.label).join(', ')
      await go(`${L}/dos`, 'Dos')
      const r = await js(wc(), '(b => [b.x + 5, b.y + 5])(a.getBoundingClientRect())')
      let l = await right(...r)
      if (labels(l) !== 'Copiar enlace, Inspeccionar') throw new Error(`en el enlace: ${labels(l)}`)
      const before = await clipboard.readText() // el tuyo: se restaura después
      l[0].click(); const got = await clipboard.readText(); clipboard.writeText(before)
      if (got !== `${L}/destino`) throw new Error(`portapapeles: ${got}`)
      l = await right(300, 300)
      if (labels(l) !== 'Atrás, Adelante, Recargar, Inspeccionar') throw new Error(`en la página: ${labels(l)}`)
      await go(`${L}/editor`, 'Editor'); await js(wc(), 'n.value = "abc"; n.focus(); n.select()')
      const n = await js(wc(), '(b => [b.x + 5, b.y + 5])(n.getBoundingClientRect())')
      l = await right(...n)
      if (labels(l) !== 'Cortar, Copiar, Pegar, Seleccionar todo, Inspeccionar') throw new Error(`en el campo: ${labels(l)}`)
      l.at(-1).click(); await until(() => wc().isDevToolsOpened(), 'DevTools abiertas'); wc().closeDevTools()
    })
    await check('F11 quita la barra de título y la devuelve', async () => {
      key(wc(), 'F11'); await until(() => !title.getVisible() && page.getBounds().y === 0, 'pantalla completa')
      key(wc(), 'F11'); await until(() => title.getVisible() && page.getBounds().y === 32, 'ventana normal')
    })
    await check('Ctrl+W cierra la ventana', async () => {
      key(wc(), 'W', ['control']); await until(() => win.isDestroyed(), 'ventana cerrada')
    })
    console.log(fails ? `\n${fails} prueba(s) fallaron` : '\ntodo bien')
    fs.rmSync(dir, { recursive: true, force: true }); app.exit(fails ? 1 : 0) // app.exit no emite el exit de Node
  })
}))
