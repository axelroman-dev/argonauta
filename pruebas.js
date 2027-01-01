// Pruebas de argonauta: `bun run prueba`. Abren una ventana de verdad unos segundos; no tocan ~/.config.
// Un servidor local hace de sitio (http y https con certificado propio) y "externo.test" apunta a 127.0.0.1.
// SOLO=<regex> corre solo las pruebas cuyo nombre coincide. En el sandbox de Claude: bunx electron pruebas.js --no-sandbox --no-zygote --disable-gpu --in-process-gpu
const { app, BaseWindow, BrowserWindow, Menu, clipboard } = require('electron')
let shown = null; Menu.prototype.popup = function () { shown = this } // el menú contextual no se abre: se revisa y se usa a mano
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), https = require('https')
// Si algo falla al cargar este archivo, Electron lo muestra y se queda abierto: así, sale con error
let cargado = false; setTimeout(() => { if (!cargado) { console.log('✗ las pruebas no arrancaron'); app.exit(1) } }, 0)
const viva = pid => { try { return process.kill(pid, 0) } catch (e) { return e.code === 'EPERM' } }
for (const d of fs.readdirSync(os.tmpdir())) if (d.startsWith('argonauta-prueba-') && !viva(+/^argonauta-prueba-(\d+)-/.exec(d)?.[1] || 1e9)) // restos (Chromium escribe después de borrarlo), no los de otra corrida en marcha
  try { fs.rmSync(path.join(os.tmpdir(), d), { recursive: true, force: true }) } catch {}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), `argonauta-prueba-${process.pid}-`))
app.setPath('appData', dir); app.setPath('pictures', dir); app.setPath('downloads', path.join(dir, 'Descargas'))
process.env.ARGONAUTA_IDIOMA = 'es' // las pruebas miran los textos en español, sea cual sea el idioma del sistema
process.env.ARGONAUTA_SIN_LISTAS = '1' // el bloqueador no baja las listas de verdad: la prueba le da las suyas
process.env.ARGONAUTA_SYNC_MS = '300' // el sync tras guardar, enseguida
process.env.ARGONAUTA_KEEPASSXC = path.join(os.tmpdir(), `argonauta-sin-keepassxc-${process.pid}`) // nunca el KeePassXC de verdad del que corre las pruebas (su prueba pone uno falso)
process.env.ARGONAUTA_LLAVERO ||= 'prueba' // las contraseñas de argonauta: un llavero del sistema falso, igual en Linux (Xvfb no tiene), Windows y macOS // las capturas también van al directorio temporal
fs.mkdirSync(path.join(dir, 'argonauta')); fs.writeFileSync(path.join(dir, 'argonauta', 'ajustes.json'), '{ "bienvenida": "prueba" }') // sin la bienvenida
app.commandLine.appendSwitch('host-resolver-rules', 'MAP externo.test 127.0.0.1, MAP proxmox.test 127.0.0.1, MAP anuncio.test 127.0.0.1, MAP *.anuncio.test 127.0.0.1, MAP rastreo.test 127.0.0.1, MAP popad.test 127.0.0.1, MAP otrositio.test 127.0.0.1')
app.commandLine.appendSwitch('use-fake-device-for-media-stream') // una cámara y un micrófono de mentira
// Extensión de prueba: un script estático y otro que registra su service worker (como React DevTools)
const ext = path.join(dir, 'argonauta', 'extensiones', 'prueba'); fs.mkdirSync(ext, { recursive: true })
for (const [f, c] of Object.entries({
  'manifest.json': JSON.stringify({ manifest_version: 3, name: 'prueba', version: '1', background: { service_worker: 'sw.js' },
    permissions: ['scripting'], host_permissions: ['<all_urls>'], content_scripts: [{ matches: ['<all_urls>'], js: ['cs.js'], run_at: 'document_start' }] }),
  'sw.js': 'chrome.scripting.registerContentScripts([{ id: "din", matches: ["<all_urls>"], js: ["din.js"], runAt: "document_start" }]).catch(() => {})',
  'cs.js': 'document.documentElement.dataset.ext = "estatico"', 'din.js': 'document.documentElement.dataset.din = "dinamico"',
})) fs.writeFileSync(path.join(ext, f), c)

const html = (t, body = '') => `<!doctype html><meta charset=utf-8><title>${t}</title>${body}`
const pedidos = {} // cuántas veces se pidió cada /ico-…
const routes = {
  '/ico1': html('Ico1', '<link rel=icon href=/icono.svg><a id=a target=_blank href=/ico2>x</a>'), '/ico2': html('Ico2', '<link rel=icon href=/icono.svg>'),
  '/icofalla': html('IcoFalla', '<link rel=icon href=/ico-falla.svg>'), '/iconada': html('IcoNada', '<link rel=icon href=/ico-nada.svg>'),
  '/': html('Inicio', 'hola mundo, hola'),
  '/sintitulo': '<!doctype html><meta charset=utf-8><p>sin título',
  '/dos': html('Dos', '<a id=a href="/destino" style="display:block;padding:20px">enlace</a>'),
  '/a11y': html('Accesible', '<img src="/x.png"><img src="/d.png" alt=""><input id=sin><label>Con <input></label><button></button><button aria-label="Cerrar"></button><h1>Uno</h1><h3>Salto</h3>'),
  '/errores': html('Errores', '<script>console.error("a"); console.error("b"); setTimeout(() => { throw new Error("c") })</script>'),
  '/500': html('Falla'),
  '/larga': html('Larga', '<body style="margin:0"><div style="height:3000px;background:linear-gradient(#f00,#00f)"></div>'),
  '/perfil': html('Perfil', '<script>fetch("/reporte?" + (localStorage.v || "nada")); localStorage.v = "guardado"</script>'),
  '/campos': html('Campos', '<form id=f onsubmit="event.preventDefault(); document.title = \'Enviado \' + n.value"><input id=n name=cliente style="margin:20px"><input id=c name=clave type=password><input id=o name=codigo autocomplete=off><button id=ok>Enviar</button></form>' +
    '<input id=s placeholder="Buscar producto"><button id=ir type=button>Ir</button><dialog id=d><input id=m name=cliente></dialog>'),
  '/login': html('Login', '<form onsubmit="event.preventDefault(); document.title = u.value + \':\' + p.value">' +
    '<input id=u style="margin:40px"><input id=p type=password><button>Entrar</button></form>'),
  // el código de verificación (OTP) de un gestor: un campo, y seis cajitas de a un dígito
  '/codigo': html('Código', '<input id=c name=otp style="margin:40px"><div id=cj style="margin:40px">' + '<input maxlength=1 inputmode=numeric size=1>'.repeat(6) + '</div>'),
  // passkeys (WebAuthn): entrar y crear, con el resultado como JSON (o el nombre del error)
  '/passkey': html('Passkey', '<script>"use strict"; const fin = p => p.then(c => { const j = c.toJSON(); c.toJSON = () => j; return JSON.stringify({ json: c.toJSON(), es: c instanceof PublicKeyCredential }) }, e => "ERR " + e.name);' + // como webauthn-json (GitHub): reemplaza toJSON
    'window.entrar = () => fin(navigator.credentials.get({ publicKey: { challenge: new Uint8Array([1, 2, 3, 4]), rpId: "localhost" } }));' +
    'window.crear = () => fin(navigator.credentials.create({ publicKey: { challenge: new Uint8Array([9, 9]), rp: { name: "Prueba" }, user: { id: new Uint8Array([7, 7, 7]), name: "pk@x", displayName: "PK" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }], authenticatorSelection: { residentKey: "required" } } }))</script>'),
  // logins para «¿guardar el inicio de sesión?»: uno que funciona (el formulario se va, como en una SPA) y uno que falla
  '/acceso': html('Acceso', '<form id=f><input id=u><input id=p type=password><button>Entrar</button></form>' +
    '<script>f.onsubmit = e => { e.preventDefault(); setTimeout(() => { f.remove(); document.title = "Dentro" }, 100) }</script>'),
  '/acceso-falla': html('Acceso', '<form id=f onsubmit="event.preventDefault(); document.title = \'Falló\'"><input id=u><input id=p type=password><button>Entrar</button></form>'),
  '/cambios': html('Cambios', '<input id=i autofocus style="margin:20px"><script>addEventListener("beforeunload", e => { if (i.value) e.preventDefault() })</script>'),
  '/colgada': html('Colgada', '<script>addEventListener("beforeunload", () => { const f = Date.now() + 4000; while (Date.now() < f); })</script><input id=i>'),
  '/bloquea': html('Bloquea', '<body style="margin:0"><button id=b style="display:block;width:300px;height:200px">b</button>'),
  '/reportes': html('Reportes', '<form id=f method=post action=/post target=_blank><input name=x value=42></form>'),
  '/baja': html('Baja', '<a id=x href=/baja/ventas.xlsx>x</a><a id=b target=_blank href=/baja/ventas.xlsx>b</a><a id=s href=/baja/programa>s</a><a id=l target=_blank href=/baja/lenta>l</a><a id=r href=/baja/rota>r</a><a id=g href=/reporte.pdf>g</a>' +
    '<form id=f method=post action=/baja/post target=_blank><input name=x value=1></form>'),
  '/foto': html('Foto', '<a href="/baja/ventas.xlsx"><img id=i src="/foto.png" style="display:block;width:200px;height:200px"></a>'),
  '/editor': html('Editor', '<link rel=icon href=/foto.png><link rel=icon type="image/svg+xml" href=/icono.svg><div id=e contenteditable>texto</div><input id=n>' +
    '<script>window.k = []; addEventListener("keydown", e => e.ctrlKey && k.push(e.key))</script>'),
}
let bajadas = 0 // las veces que se bajó el AppImage nuevo
let releases = 0 // las veces que se pidió /releases (el aviso de versión nueva)
let notasN = 0 // las veces que se pidieron sus novedades (/novedades/v99.1.0)
const NUEVO = Buffer.from('#!/bin/sh\necho argonauta 99.1.0\n'.repeat(4000)) // el «AppImage» del release nuevo
const fotos = [], FOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') // fotos: el Referer de cada pedido
const reports = [] // lo que manda /perfil desde otros procesos
const PDF = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF'
const handler = (q, r) => {
  if (q.url.startsWith('/entrar?u=')) // un login de mentira: cookie HttpOnly con el usuario (para las sesiones guardadas)
    return r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': `u=${q.url.slice(10)}; Path=/; HttpOnly` }).end(html('Entró'))
  if (q.url === '/quien') return r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html('Usuario ' + (/(?:^|; )u=(\w+)/.exec(q.headers.cookie || '')?.[1] || 'nadie')))
  if (q.url === '/reporte.pdf') return r.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline' }).end(PDF)
  if (q.url === '/post') { let b = ''; return q.on('data', d => b += d).on('end', () => r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html(`${q.method} ${b}`))) }
  if (q.url.startsWith('/api/falla')) return r.writeHead(500, { 'Content-Type': 'application/json' }).end('{"error":"boom"}')
  if (q.url.startsWith('/releases')) { // el último release (version.js); con ?mal, el sha256 del AppImage no coincide
    releases++; const at = `http://${q.headers.host}/descarga/`, sha = require('crypto').createHash('sha256').update(NUEVO).digest('hex')
    return r.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ tag_name: 'v99.1.0', html_url: 'https://github.com/axelroman-dev/argonauta/releases/tag/v99.1.0', assets: [
      { name: 'argonauta-99.1.0-setup.exe', browser_download_url: at + 'setup.exe', size: 1, digest: '' },
      { name: 'argonauta-99.1.0.AppImage', browser_download_url: at + 'argonauta.AppImage', size: NUEVO.length, digest: 'sha256:' + (q.url.includes('mal') ? '0'.repeat(64) : sha) }] }))
  }
  if (q.url === '/novedades/v99.1.0') return notasN++, r.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ version: '99.1.0', items: [ // las de la versión nueva (version.js)
    { es: '**Algo nuevo** de prueba', en: '**Something new**', ir: 'atajos', enlace: { es: 'Ver los atajos', en: 'See the shortcuts' } },
    { es: '<img src=x onerror="document.title=1">', ir: 'no-existe', enlace: { es: 'Nada' } }] }))
  if (q.url === '/descarga/argonauta.AppImage') return bajadas++, r.writeHead(200, { 'Content-Length': NUEVO.length }).end(NUEVO)
  // descargas: un adjunto, uno que llega por POST, un programa, uno lento (por partes) y uno que se corta
  const adj = (n, tipo = 'application/octet-stream', mas = {}) => r.writeHead(200, { 'Content-Type': tipo, 'Content-Disposition': `attachment; filename="${n}"`, ...mas })
  if (q.url === '/baja/ventas.xlsx') return adj('ventas.xlsx').end('x'.repeat(5000))
  if (q.url === '/baja/post') return q.resume().on('end', () => adj('jasper.pdf', 'application/pdf').end(PDF))
  if (q.url === '/baja/programa') return adj('programa.sh').end('#!/bin/sh')
  if (q.url === '/baja/lenta') { adj('lenta.zip', undefined, { 'Content-Length': 300000 }).write('y'.repeat(100000)); return lentas.push(r) }
  if (q.url === '/baja/rota') { adj('rota.zip', undefined, { 'Content-Length': 300000 }).write('y'.repeat(1000)); return setTimeout(() => r.destroy(), 200) }
  if (q.url.startsWith('/rest')) { let b = ''; return q.on('data', d => b += d).on('end', () => { // lo que llegó, de vuelta
    if (q.url === '/rest/binario') return r.writeHead(200, { 'Content-Type': 'image/png' }).end(FOTO)
    if (q.url === '/rest/lenta') return setTimeout(() => r.writeHead(200).end('tarde'), 4000)
    r.writeHead(q.method === 'DELETE' ? 409 : 201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ metodo: q.method, url: q.url, tipo: q.headers['content-type'], cookie: q.headers.cookie, x: q.headers['x-prueba'], cuerpo: b, auth: q.headers.authorization })) }) }
  if (q.url === '/eco') return r.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }).end(JSON.stringify(q.headers))
  if (q.url.startsWith('/foto.png')) { fotos.push(q.headers.referer); return r.writeHead(200, { 'Content-Type': 'image/png' }).end(FOTO) }
  if (/^\/ico-(falla|nada)/.test(q.url)) { const n = pedidos[q.url] = (pedidos[q.url] || 0) + 1; if (q.url === '/ico-nada.svg' || n === 1) return r.writeHead(q.url === '/ico-nada.svg' ? 404 : 503).end(); return r.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="#20e020" d="M0 0h10v10H0z"/></svg>') }
  if (q.url === '/icono.svg') return r.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path fill="#e02020" d="M0 0h10v10H0z"/></svg>')
  if (q.url === '/viejo') return r.writeHead(302, { Location: '/dos' }).end()
  if (q.url.startsWith('/visor/')) { // lo que responde una API, para el visor de JSON y XML
    const [tipo, cuerpo] = { json: ['application/json', '{"id":12345678901234567890,"precio":1.0,"items":[{"nombre":"Ana <img src=x onerror=alert(1)>","web":"https://x.test/a"},{"nombre":"Beto"}],"con espacio":{"hondo":{"mas":{"clave":"tesoro"}}},"nada":null}'],
      largo: ['application/problem+json', JSON.stringify(Array.from({ length: 60000 }, (x, i) => ({ i, n: 'fila ' + i })))], mal: ['application/json', '{"a":1,}'],
      xml: ['application/xml; charset=utf-8', '<?xml version="1.0"?><!-- nota --><pedidos xmlns:a="urn:a"><pedido id="1"><a:cliente>Ana</a:cliente></pedido><pedido id="2"><a:cliente>Beto</a:cliente><![CDATA[x < y]]></pedido></pedidos>'],
      rss: ['application/rss+xml', '<rss version="2.0"><channel><title>Noticias</title><item/></channel></rss>'], texto: ['text/plain', 'hola [1]'],
      soap: ['application/soap+xml; charset=utf-8; action="urn:x"', '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body><saldo>42</saldo></s:Body></s:Envelope>'] }[q.url.slice(7)]
    return r.writeHead(200, { 'Content-Type': tipo, 'Content-Security-Policy': "default-src 'none'" }).end(cuerpo)
  }
  const vacia = /^\/vacia\/(\d+)/.exec(q.url) // una API que responde sin cuerpo, con la CSP que suelen traer
  if (vacia) return r.writeHead(+vacia[1], { 'Content-Type': 'application/json', 'Content-Security-Policy': "default-src 'none'" }).end()
  if (q.url === '/login-csp') return r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'self'" }).end(routes['/login'].replace('Login', 'LoginCSP')) // sin estilos en línea
  if (q.url === '/lenta') return setTimeout(() => r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html('Lenta')), 1500)
  if (q.url.startsWith('/reporte?')) reports.push(q.url.slice(9))
  if (q.url === '/auth' && q.headers.authorization !== 'Basic ' + Buffer.from('yo:secreto').toString('base64'))
    return r.writeHead(401, { 'WWW-Authenticate': 'Basic realm="pruebas"' }).end(html('Sin permiso'))
  r.writeHead(q.url === '/500' ? 500 : 200, { 'Content-Type': 'text/html; charset=utf-8' }).end(q.url === '/auth' ? html('Dentro') : routes[q.url] ?? html('Seguro'))
}
require('child_process').execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
  '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem')], { stdio: 'ignore' })
const web = http.createServer(handler).listen(0)
// Un WebSocket mínimo (solo el handshake), para simular el del servidor de desarrollo (HMR): cerrarlo es cortarlo
const socks = [], lentas = [] // lentas: respuestas de /baja/lenta a medias
web.on('upgrade', (q, s) => {
  const k = require('crypto').createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')
  s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${k}\r\n\r\n`); socks.push(s)
})
const tls = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, handler).listen(0)

const wait = ms => new Promise(r => setTimeout(r, ms))
const until = async (f, what, ms = 5000) => {
  for (let t = 0; t < ms; t += 50) { try { const v = await f(); if (v) return v } catch {} await wait(50) }
  throw new Error(`tiempo agotado: ${what}`)
}
const key = (w, keyCode, modifiers = []) => { for (const type of ['keyDown', 'keyUp']) w.sendInputEvent({ type, keyCode, modifiers }) }
let fails = 0
const only = process.env.SOLO && new RegExp(process.env.SOLO, 'i') // SOLO=zoom bun run prueba: solo las que coinciden
// GRUPO=2/5: solo ese tramo de las pruebas, seguidas (algunas usan lo que dejó la anterior). Lo usa pruebas-todas.js
const [grupo, grupos] = (process.env.GRUPO || '1/1').split('/').map(Number), total = fs.readFileSync(__filename, 'utf8').match(/^ +await check\(/gm).length
let turno = 0, limpiar = async () => {}
const check = async (name, f) => { // cada prueba, como mucho 60 s: una trabada no detiene a las demás
  if (Math.min(grupos, Math.floor(turno++ * grupos / total) + 1) !== grupo || (only && !only.test(name))) return
  let t; const limit = new Promise((r, no) => t = setTimeout(() => no(new Error('más de 60 s')), 60000))
  const antes = new Set(BaseWindow.getAllWindows())
  try { await Promise.race([f(), limit]); console.log(`✓ ${name}`) } catch (e) {
    fails++; console.log(`✗ ${name}: ${e.message}`); if (process.env.PILA) console.log(e.stack)
    for (const w of BaseWindow.getAllWindows()) if (!antes.has(w) && !w.isDestroyed()) w.destroy() // las que abrió: que no arrastren a las siguientes
    await limpiar().catch(() => {})
  }
  clearTimeout(t)
}
// Sin esto, en Windows una excepción del proceso principal abre un cuadro de error que bloquea todo
process.on('uncaughtException', e => { fails++; console.log(`✗ excepción no capturada: ${e.stack}`) })
process.on('unhandledRejection', e => console.log(`(promesa rechazada sin capturar: ${e?.stack || e})`))

// Si argonauta se cierra solo a mitad de la batería, es un fallo (saldría con 0 y CI lo daría por bueno). app.exit no emite will-quit
app.on('will-quit', () => { console.log('✗ argonauta se cerró antes de terminar las pruebas'); app.exit(1) })

web.on('listening', () => tls.on('listening', () => {
  const P = web.address().port, S = tls.address().port, L = `http://localhost:${P}`
  process.argv.push(`${L}/`)
  require('./main.js'); require('./src/ventana').opciones.ajustesEncima = true // los ajustes, como panel en la ventana de la prueba (la ventana aparte tiene su prueba)
  app.whenReady().then(async () => {
    const win = await until(() => BaseWindow.getAllWindows()[0], 'ventana')
    // Las vistas internas, por el nombre en el fragmento de su URL (data:…#barra); la página es la 1
    const view = (name, w = win) => w.contentView.children.find(v => v.webContents.getURL().endsWith('#' + name))
    let title, find, auth // se buscan cuando ya cargaron (antes, su URL está vacía); buscar y auth se crean al usarlas
    const pg = () => win.contentView.children[1], wc = () => pg().webContents
    const js = (w, code) => w.executeJavaScript(code, true)
    const titled = (t, w = wc()) => until(() => w.getTitle() === t, `título «${t}» (hay «${w.getTitle()}», ${w.getURL() || 'sin URL'}${w.isLoading() ? ', cargando' : ''})`)
    const chips = (w = win) => w.contentView.children[0].webContents.executeJavaScript('k.textContent + " | " + r2.textContent') // las dos filas
    const has = (t, w) => until(async () => (await chips(w)).includes(t), `chip «${t}»`)
    const hasnt = (t, w) => until(async () => !(await chips(w)).includes(t), `sin el chip «${t}»`)
    const shift = (k, w = wc()) => key(w, k, ['control', 'shift'])
    // La tarjeta con la que argonauta pregunta (dialogo.js): su texto ('' si no se ve) y sus botones
    const tarjeta = async (w = win) => { const d = view('dialogo', w); return d?.getVisible() ? js(d.webContents, 'c.innerText') : '' }
    const pregunta = (t, w) => until(async () => (await tarjeta(w)).includes(t), `tarjeta «${t}»`), sinTarjeta = w => until(async () => !await tarjeta(w), 'sin la tarjeta')
    // Ajustes › Contraseñas: elegir otro gestor pide confirmación (el foco, en Cancelar); confirmarla
    const eligeGestor = async (w, i) => { await js(w, `document.querySelectorAll("input[name=usar]")[${i}].click(), 1`); await until(() => js(w, '!!document.querySelector(".conf") && document.activeElement.textContent === "Cancelar"'), 'pide confirmación').catch(async e => { throw new Error(e.message + ': ' + await js(w, 'JSON.stringify({ conf: !!document.querySelector(".conf"), act: document.activeElement?.tagName + ":" + document.activeElement?.textContent, usar: O?.usar, radios: [...document.querySelectorAll("input[name=usar]")].map(r => r.checked), st: st.textContent, url: location.hash })')) }); await js(w, 'document.querySelector(".conf .pri").click(), 1') }
    const toca = async (n, w = win) => { const d = view('dialogo', w).webContents; await until(() => js(d, 'lista()'), 'tarjeta lista'); await js(d, `[...b.children].find(e => e.textContent === ${JSON.stringify(n)}).click(), 1`) }
    // Los toasts que se ven (abajo a la derecha), uno por línea
    const avisos = async (w = win) => { const t = view('toast', w); return t?.getVisible() ? js(t.webContents, '[...w.querySelectorAll(".c.on")].map(c => c.textContent).join("\\n")') : '' }
    const node = (args, env = {}) => require('child_process').spawn(process.execPath, args, { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ...env } })
    const go = async (u, t) => { // espera la navegación, el título y la URL (o una página de error): si no, la página anterior engaña
      const w = wc(); let end; const done = new Promise(r => { end = r; w.on('did-navigate', r).on('did-fail-load', r) }) // con la misma URL, también
      w.loadURL(u).catch(() => {}); await Promise.race([done, wait(5000)]); w.off('did-navigate', end).off('did-fail-load', end); await titled(t)
      await until(() => [u, 'data:'].some(x => wc().getURL().startsWith(x)), `URL ${u} (hay ${wc().getURL().slice(0, 60)})`)
    }
    // Tras un fallo, si la página quedó bloqueada (un bucle, un diálogo), se termina: si no, arrastra a las que siguen
    limpiar = async () => {
      if (win.isDestroyed()) return; const w = wc()
      if (await Promise.race([w.mainFrame.executeJavaScript('1').catch(() => 0), wait(1500)])) return
      const caida = new Promise(r => w.once('render-process-gone', r)); w.forcefullyCrashRenderer(); await Promise.race([caida, wait(20000)]); await wait(300) // con systemd-coredump, el proceso tarda segundos en terminar
      wc().loadURL(`${L}/`).catch(() => {}); await titled('Inicio'); console.log('  (la página había quedado bloqueada: se recargó)')
    }
    await titled('Inicio'); await wait(300)
    title = await until(() => view('titulo'), 'barra de título')
    await check('vistas superpuestas: se crean al usarlas (cada una es un proceso)', async () => {
      const l = ['ayuda', 'buscar', 'auth', 'barra', 'paleta', 'marcadores-buscar'].filter(n => win.contentView.children.some(v => v.webContents.getURL().endsWith('#' + n)))
      if (l.length) throw new Error(`ya existen: ${l.join(', ')}`)
    })

    await check('extensiones: scripts estático y del service worker desde la primera página', async () => {
      const d = await js(wc(), 'JSON.stringify(document.documentElement.dataset)')
      if (d !== JSON.stringify({ ext: 'estatico', din: 'dinamico' })) throw new Error(d)
    })

    await check('atrás y adelante con Alt+← / Alt+→', async () => {
      await go(`${L}/dos`, 'Dos')
      key(wc(), 'Left', ['alt']); await titled('Inicio')
      key(wc(), 'Right', ['alt']); await titled('Dos')
      // las flechas de la barra de título: activas según el historial, y un clic navega
      const arrows = () => js(title.webContents, 'JSON.stringify([atras.className, adelante.className])').then(JSON.parse)
      await until(async () => JSON.stringify(await arrows()) === '["nv","nv off"]', 'atrás activa, adelante no')
      await js(title.webContents, 'atras.click()'); await titled('Inicio')
      await until(async () => (await arrows())[1] === 'nv', 'adelante activa')
      await js(title.webContents, 'adelante.click()'); await titled('Dos')
    })
    await check('recargar: botón en la barra de título, que pasa a detener con la franja de carga', async () => {
      const st = () => js(title.webContents, 'JSON.stringify([rec.className, pb.className])').then(JSON.parse)
      await until(async () => JSON.stringify(await st()) === '["nv",""]', 'recargar activo, sin carga')
      await go(`${L}/lenta`, 'Lenta')
      let n = 0; wc().once('did-start-loading', () => n++)
      await js(title.webContents, 'rec.click()'); await until(() => n === 1, 'el clic recarga')
      await go(`${L}/dos`, 'Dos'); wc().loadURL(`${L}/lenta`).catch(() => {})
      await until(async () => JSON.stringify(await st()) === '["nv carga","on"]', 'cargando: detener y franja')
      await js(title.webContents, 'rec.click()'); await until(() => !wc().isLoading(), 'el clic detiene')
      await until(async () => JSON.stringify(await st()) === '["nv",""]', 'sin carga de nuevo')
      await titled('Dos')
      // toast abajo a la derecha: Ctrl+Shift+R avisa «Recargada sin caché»; Ctrl+R, no
      const aviso = () => avisos()
      await until(async () => !(await aviso()).includes('Recargada'), 'sin aviso previo')
      n = 0; wc().once('did-start-loading', () => n++); key(wc(), 'R', ['control'])
      await until(() => n === 1, 'Ctrl+R recarga'); await titled('Dos'); await wait(300)
      if (/Recargada|recargó/.test(await aviso())) throw new Error('la recarga normal avisó: ' + await aviso())
      key(wc(), 'R', ['control', 'shift']); await until(async () => (await aviso()).includes('Recargada sin caché'), 'aviso de Ctrl+Shift+R')
      const tb = view('toast').getBounds(), pb = pg().getBounds() // en el rincón de abajo a la derecha de la página
      if (tb.x + tb.width !== pb.x + pb.width || tb.y + tb.height !== pb.y + pb.height || tb.width > 400) throw new Error(JSON.stringify([tb, pb]))
      await until(async () => !(await aviso()).includes('Recargada'), 'el toast se va solo', 6000)
      // clic derecho en el botón: menú nativo con «Recargar sin caché», que también avisa
      const { Menu } = require('electron'), popup = Menu.prototype.popup; let menu
      Menu.prototype.popup = function () { menu = this }
      try {
        await js(title.webContents, 'rec.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })), 1')
        await until(() => menu, 'menú del botón')
        const labels = menu.items.map(x => x.label).join(' | ')
        if (labels !== 'Recargar | Recargar sin caché') throw new Error(labels)
        await until(() => !wc().isLoading(), 'terminó la recarga anterior')
        n = 0; wc().once('did-start-loading', () => n++)
        menu.items[1].click(); await until(() => n === 1, 'el menú recarga')
        await until(async () => (await aviso()).includes('Recargada sin caché'), 'aviso desde el menú')
      } finally { Menu.prototype.popup = popup }
      await titled('Dos')
    })
    await check('toasts de desarrollo: peticiones que fallan, CORS, redirecciones y recargas que no pidió el usuario', async () => {
      const t = () => view('toast').webContents, wait4 = (re, what) => until(async () => re.test(await avisos()), what)
      await go(`${L}/dos`, 'Dos')
      // una petición que falla: método, ruta y código; varias juntas, en un solo aviso que se actualiza
      js(wc(), 'fetch("/api/falla"), 1'); await wait4(/^`?GET \/api\/falla`? → 500 Internal Server Error/m, 'aviso de la petición fallida')
      if (!/Detalles/.test(await js(t(), 'document.querySelector(".c.err button")?.textContent'))) throw new Error('sin el botón Detalles')
      js(wc(), 'Promise.all([fetch("/api/falla"), fetch("/api/falla"), fetch("http://localhost:1/x").catch(() => {})]), 1')
      await wait4(/^3 peticiones fallaron · la última: GET (\/api\/falla → 500|localhost:1\/x → conexión rechazada)/m, 'aviso agrupado')
      if ((await js(t(), 'document.querySelectorAll(".c.err").length')) !== 1) throw new Error('más de un aviso de peticiones')
      // las imágenes y demás recursos no avisan: solo fetch y XHR
      js(wc(), 'document.body.append(Object.assign(new Image(), { src: "/api/falla?img" })), 1'); await wait(800)
      if (/api\/falla\?img/.test(await avisos())) throw new Error('avisó por una imagen')
      // «Detalles»: las que fallaron, con la respuesta (JSON con formato), copiar como curl y las DevTools en Red
      await js(t(), 'document.querySelector(".c.err button").click()'); await until(() => view('detalle')?.getVisible(), 'detalles visibles')
      const d = () => view('detalle').webContents
      await until(async () => (await js(d(), 'document.querySelectorAll("#l .p").length')) >= 4, 'las peticiones en la lista')
      await js(d(), '[...document.querySelectorAll("#l .p")].find(p => p.textContent.includes("/api/falla")).click(), 1')
      const body = await js(d(), 'document.querySelector("argonauta-visor").shadowRoot.querySelector("#a").innerText + b.textContent'); if (!body.includes('"error": "boom"') || !/content-type/i.test(body)) throw new Error(body.slice(0, 200))
      await js(d(), '[...document.querySelectorAll("button")].find(b => b.textContent === "Copiar como curl").click(), 1')
      await until(async () => (await clipboard.readText()).startsWith(`curl 'http://localhost:${P}/api/falla'`), 'curl en el portapapeles')
      await js(d(), '[...document.querySelectorAll("button")].find(b => /DevTools/.test(b.textContent)).click(), 1')
      await until(() => !view('detalle').getVisible() && win.contentView.children.some(v => v.webContents.getURL().startsWith('devtools://')), 'DevTools abiertas y detalles cerrados')
      key(wc(), 'F12'); await until(() => !win.contentView.children.some(v => v.webContents.getURL().startsWith('devtools://')), 'DevTools cerradas')
      // CORS: otro origen sin Access-Control-Allow-Origin; ofrece desactivarlo, y la petición no avisa aparte
      js(wc(), `fetch("http://127.0.0.1:${P}/datos").catch(() => {}), 1`)
      await wait4(new RegExp(`CORS: 127\\.0\\.0\\.1:${P} no acepta peticiones desde localhost:${P} · falta Access-Control-Allow-Origin`), 'aviso de CORS')
      if (!/Desactivar CORS/.test(await js(t(), 'document.querySelector(".c.warn button")?.textContent'))) throw new Error('sin el botón Desactivar CORS')
      await wait(600); if (/127\.0\.0\.1:\d+\/datos/.test(await avisos())) throw new Error('la petición de CORS avisó también como fallida')
      // redirección de la página principal
      await go(`${L}/`, 'Inicio'); wc().loadURL(`${L}/viejo`).catch(() => {}); await titled('Dos'); await wait4(/Redirigida: \/viejo → \/dos \(302\)/, 'aviso de la redirección')
      // en otros sitios, aunque sea un perfil con nombre, nada hasta encenderlo
      const antes = new Set(BaseWindow.getAllWindows()), aj = require('./src/ajustes'), E = `http://externo.test:${P}`
      require('./src/comun').abrir.open(`${E}/`, false, { perfil: 'avisa' }); const wp = await until(() => BaseWindow.getAllWindows().find(x => !antes.has(x)), 'ventana del perfil'), cp = () => wp.contentView.children[1].webContents
      try {
        await titled('Inicio', cp()); cp().loadURL(`${E}/viejo`).catch(() => {}); await titled('Dos', cp()); if (/Redirigida/.test(await avisos(wp))) throw new Error('avisó la redirección de otro sitio')
        aj.setAviso('otros', true); cp().loadURL(`${E}/`).catch(() => {}); await titled('Inicio', cp()); cp().loadURL(`${E}/viejo`).catch(() => {})
        await until(async () => /Redirigida: \/viejo → \/dos/.test(await avisos(wp)), 'encendido, avisa')
      } finally { aj.save({ avisos: undefined }); wp.destroy() }
      // recargas: la de la página (location.reload, como el HMR) avisa; Ctrl+R no
      await js(t(), 'w.replaceChildren(), 1')
      key(wc(), 'R', ['control']); await titled('Dos'); await wait(1000)
      if (/recargó sola/.test(await avisos())) throw new Error('Ctrl+R avisó como recarga de la página')
      js(wc(), 'location.reload(), 1'); await wait4(/La página se recargó sola \(location\.reload\(\), p\. ej\. el HMR\)/, 'aviso de la recarga de la página')
      // el WebSocket del servidor de desarrollo: se corta (el servidor se detuvo) y vuelve
      await titled('Dos'); await wait(300); socks.length = 0
      await js(wc(), `window.ws = new WebSocket("ws://localhost:${P}/ws"), 1`); await until(() => socks.length, 'WebSocket abierto')
      socks.forEach(x => x.destroy()); await wait4(new RegExp(`Se cortó la conexión con el servidor de desarrollo \\(localhost:${P}\\): ¿se detuvo\\?`), 'aviso del corte')
      await js(wc(), `window.ws = new WebSocket("ws://localhost:${P}/ws"), 1`); await wait4(/Volvió el servidor de desarrollo/, 'aviso de que volvió')
    })
    await check('encabezados extra por host (encabezados.json): en las peticiones a ese host, con su chip', async () => {
      const f = path.join(dir, 'argonauta', 'encabezados.json')
      fs.writeFileSync(f, JSON.stringify({ [`localhost:${P}`]: { 'X-Prueba': 'hola' } })); await go(`${L}/dos`, 'Dos') // se relee al navegar
      const eco = u => js(wc(), `fetch(${JSON.stringify(u)}).then(r => r.json())`)
      if ((await eco('/eco'))['x-prueba'] !== 'hola') throw new Error('sin el encabezado')
      await has('Encabezados: 1')
      if ((await eco(`http://127.0.0.1:${P}/eco`))['x-prueba']) throw new Error('el encabezado fue a otro host')
      fs.rmSync(f); await go(`${L}/dos`, 'Dos'); await hasnt('Encabezados')
      if ((await eco('/eco'))['x-prueba']) throw new Error('siguió sin el archivo')
    })
    await check('información de la página (ⓘ o Ctrl+Alt+I): carga, Web Vitals, servidor, almacenamiento', async () => {
      await go(`${L}/dos`, 'Dos'); await js(wc(), 'localStorage.x = "1"; document.cookie = "c=1"; 1')
      if (/\d+ ms/.test(await chips())) throw new Error('el tiempo de carga sigue en la barra')
      await js(title.webContents, 'inf.click()'); await until(() => view('info')?.getVisible(), 'panel visible')
      const txt = () => js(view('info').webContents, 'c.innerText')
      await until(async () => /Estado HTTP\s+200 OK/.test(await txt()), 'estado HTTP')
      const t = await txt()
      for (const re of [/Primera respuesta\s+\d+ ms/, /Carga completa\s+\d+ ms/, /LCP/, /CLS\s+0,\d{3}/, /Peticiones\s+\d+ ·/, /localStorage\s+1 clave/,
        /Cookies\s+1/, /Viewport\s+\d+ × \d+/, /Perfil\s+\S/, /Servidor\s+[\d.:\[\]]+:\d+/, /content-type\s+text\/html/i])
        if (!re.test(t)) throw new Error(`falta ${re}:\n${t.slice(0, 600)}`)
      // Esc lo cierra; Ctrl+Alt+I lo abre; «Copiar como texto»; un clic fuera lo cierra
      key(view('info').webContents, 'Escape'); await until(() => !view('info').getVisible(), 'cerrado con Esc')
      key(wc(), 'I', ['control', 'alt']); await until(() => view('info').getVisible(), 'abierto con Ctrl+Alt+I')
      await js(view('info').webContents, '[...document.querySelectorAll("button")].find(b => b.textContent === "Copiar como texto").click(), 1')
      await until(async () => /Carga\n  Primera respuesta: \d+ ms/.test(await clipboard.readText()), 'texto copiado')
      await js(view('info').webContents, 'document.body.click(), 1'); await until(() => !view('info').getVisible(), 'cerrado con clic fuera')
      if (await js(view('info').webContents, 'document.querySelectorAll("button").length') !== 1) throw new Error('ⓘ sigue con las herramientas')
      await js(wc(), 'localStorage.clear(); document.cookie = "c=; max-age=0"; 1')
    })
    await check('herramientas de desarrollo (la llave): menú con sus atajos, elegir una la abre', async () => {
      await go(`${L}/dos`, 'Dos'); await js(title.webContents, 'her.click()'); await until(() => view('herramientas')?.getVisible(), 'menú visible')
      const txt = () => js(view('herramientas').webContents, 'c.innerText')
      await until(async () => /Almacenamiento[\s\S]*Ctrl\+Alt\+S/.test(await txt()), 'almacenamiento con su atajo')
      for (const re of [/DevTools/, /Peticiones[\s\S]*Ctrl\+Alt\+Q/, /Inspector de la URL[\s\S]*Ctrl\+Alt\+L/, /Reporte de error/, /Ctrl\+Shift\+P/])
        if (!re.test(await txt())) throw new Error(`falta ${re}`)
      key(view('herramientas').webContents, 'Escape'); await until(() => !view('herramientas').getVisible(), 'cerrado con Esc')
      await js(title.webContents, 'her.click()'); await until(() => view('herramientas').getVisible(), 'abierto otra vez')
      await js(view('herramientas').webContents, '[...document.querySelectorAll("button")].find(b => /Cookies/.test(b.textContent)).click(), 1')
      await until(async () => await js(view('almacen').webContents, 'document.querySelector("#tabs .on")?.dataset.tab') === 'cookie', 'directo en Cookies')
      await js(view('almacen').webContents, 'ir("local"), 1') // como al principio, para las pruebas que siguen
      await until(() => !view('herramientas').getVisible() && view('almacen')?.getVisible(), 'almacenamiento abierto')
      // abrir otra cierra la que estaba (no se acumulan), y la nueva queda encima aunque se haya creado antes
      const z = n => win.contentView.children.indexOf(view(n))
      await js(title.webContents, 'her.click()'); await until(() => view('herramientas').getVisible() && !view('almacen').getVisible() && z('herramientas') > z('almacen'), 'menú encima y el almacenamiento cerrado')
      await js(title.webContents, 'inf.click()'); await until(() => view('info').getVisible() && !view('herramientas').getVisible(), 'ⓘ abierto y el menú cerrado')
      key(wc(), 'L', ['control', 'alt']); await until(() => view('inspector')?.getVisible() && !view('info').getVisible(), 'inspector abierto y ⓘ cerrado')
      key(view('inspector').webContents, 'U', ['control', 'shift']); await until(() => view('credenciales')?.getVisible() && !view('inspector').getVisible(), 'ajustes abiertos y el inspector cerrado')
      key(view('credenciales').webContents, 'S', ['control', 'alt']); await until(() => view('almacen').getVisible() && !view('credenciales').getVisible(), 'almacenamiento abierto y los ajustes cerrados'); await wait(400); if (view('credenciales').getVisible()) throw new Error('los ajustes volvieron a aparecer')
      key(view('almacen').webContents, 'Escape'); await until(() => !view('almacen').getVisible(), 'almacenamiento cerrado')
    })
    await check('utilidades ({ } o Ctrl+Alt+J): convertir, generar y comparar, también en una ventana en blanco', async () => {
      await go(`${L}/dos`, 'Dos'); await js(title.webContents, 'uti.click()'); const v = await until(() => view('utilidades')?.getVisible() && view('utilidades'), 'panel'), ev = c => js(v.webContents, c)
      await until(() => ev('document.querySelectorAll("#lista button").length > 10'), 'lista')
      const abre = id => ev(`ir('${id}'), 1`), P = 'document.querySelector("#panel ', txt = () => ev('panel.innerText')
      const pon = (s, i = 0) => ev(`{ const a = document.querySelectorAll('#panel textarea:not([readonly]), #panel input:not([type=checkbox])')[${i}]; a.value = ${JSON.stringify(s)}; a.dispatchEvent(new Event('input')) } 1`)
      const modo = n => ev(`[...document.querySelectorAll('#panel .b')].find(b => b.textContent === ${JSON.stringify(n)}).click(), 1`), sale = () => ev(P + 'textarea[readonly]").value')
      const da = async (entra, m, espera) => { await pon(entra); await modo(m); const r = await sale(); if (r !== espera) throw new Error(`${m}: ${JSON.stringify(r)} (esperaba ${JSON.stringify(espera)}) ${await txt()}`) }
      await abre('json'); await da('{"b":1.0,"a":12345678901234567890}', 'Minificar', '{"b":1.0,"a":12345678901234567890}') // sin tocar los números
      await da('{"b":1,"a":[2]}', 'Ordenar claves', '{\n  "a": [\n    2\n  ],\n  "b": 1\n}')
      await da('{"a":"ñ"}\n', 'A texto escapado', '"{\\"a\\":\\"ñ\\"}\\n"'); await da('"{\\"a\\":1}"', 'Desde texto escapado', '{"a":1}'); await da('{\\"a\\":1}', 'Desde texto escapado', '{"a":1}')
      await pon('{mal'); await modo('Formatear'); if (!/JSON no válido/.test(await txt())) throw new Error('sin el error de JSON')
      await abre('base64'); await da('año 🚀', 'Codificar', Buffer.from('año 🚀').toString('base64')); await da(Buffer.from('año 🚀').toString('base64url'), 'Decodificar', 'año 🚀')
      await abre('url'); await da('a b&ñ', 'Codificar', 'a%20b%26%C3%B1'); await da('a%20b%26%C3%B1', 'Decodificar', 'a b&ñ'); await da('http://x.y/?a=1&a=2&b=c#z', 'Parámetros a JSON', JSON.stringify({ a: ['1', '2'], b: 'c' }, null, 2))
      await abre('html'); await da('<b>"&"</b>', 'Escapar', '&lt;b&gt;&quot;&amp;&quot;&lt;/b&gt;'); await da(' &lt;b&gt; &eacute; <i>', 'Quitar el escape', ' <b> é <i>')
      const dice = async (id, entra, ...res) => { await abre(id); await pon(entra); await until(async () => { const s = await txt(); return res.every(r => r.test(s)) }, `${id}: ${res}`).catch(async e => { throw new Error(e.message + ' (hay ' + await txt() + ')') }) }
      await dice('fecha', '1700000000', /2023-11-14T22:13:20\.000Z/, /1700000000000/); await dice('base', '0xff', /255/, /0b11111111/, /0o377/)
      await dice('color', '#ff0000', /rgb\(255 0 0\)/, /hsl\(0 100% 50%\)/, /3\.99:1/, /5\.25:1/); await dice('hash', 'abc', /900150983cd24fb0d6963f7d28e17f72/, /ba7816bf8f01cfea414140de5dae2223/)
      await dice('texto', 'Hola Mundo añoNuevo', /holaMundoAñoNuevo/, /hola_mundo_año_nuevo/, /hola-mundo-ano-nuevo/, /palabras: 3/); await dice('jwt', 'nada', /No es un JWT/)
      await dice('jwt', ['{"alg":"HS256","typ":"JWT"}', '{"sub":"ana","exp":1}'].map(s => Buffer.from(s).toString('base64url')).join('.') + '.firma', /"sub": "ana"/, /Venció/)
      await abre('uuid'); await modo('v7'); if (!/^([0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\n?){5}$/.test(await sale())) throw new Error('uuid: ' + await sale())
      await abre('clave'); if ((await sale()).length !== 32) throw new Error('clave: ' + await sale())
      await abre('lorem'); if (!/^Lorem ipsum/.test(await sale())) throw new Error('lorem')
      await abre('qr'); await pon(L); await until(() => ev(P + '.qr").naturalWidth > 0'), 'QR')
      await abre('regex'); await pon('ana@x beto@y', 2); await pon('(?<u>\\w+)@(\\w)'); await until(async () => /2 coincidencias[\s\S]*1 · u\s+ana/.test(await txt()), 'regex')
      await pon('a'.repeat(40) + '!', 2); await pon('(a+)+$'); await until(async () => /más de un segundo/.test(await txt()), 'regex sin fin cortada')
      await abre('comparar'); await pon('{"a":1,"b":2}'); await pon('{"b":3,"a":1}', 1); await until(async () => /\+1 −1/.test(await txt()), 'comparar')
      const marcas = async (a, b, quitado, agregado) => { // lo marcado dentro de las líneas, no la línea entera
        await pon(a); await pon(b, 1); const r = await ev('["menos", "mas"].map(c => [...panel.querySelectorAll(`.${c} mark`)].map(m => m.textContent).join("|")).join(" / ")')
        if (r !== `${quitado} / ${agregado}`) throw new Error(`comparar: ${r} (esperaba ${quitado} / ${agregado})`)
      }
      const sql = "SELECT id, nombre FROM clientes WHERE activo = 1 ORDER BY nombre"
      await marcas(sql, "SELECT id, correo, nombre FROM clientes WHERE activo = 0 ORDER BY nombre", '1', 'correo,|0')
      await marcas(sql, "SELECT id, nombre\nFROM clientes\nWHERE activo = 1\n  AND pais = 'MX'\nORDER BY nombre", '', "AND pais = 'MX'") // en una línea contra varias
      await marcas(sql, sql.replace(/ FROM/, '\n  FROM'), '', ''); if (!/solo cambian los espacios/.test(await txt())) throw new Error('solo espacios')
      const minus = v => ev(`{ const i = [...panel.querySelectorAll('label')].find(l => /Ignorar may/.test(l.textContent)).firstChild; if (i.checked !== ${v}) i.click() } 1`)
      await marcas(sql, sql.toLowerCase().replace('= 1', '= 2'), 'SELECT|FROM|WHERE|1 ORDER BY', 'select|from|where|2 order by'); await minus(true)
      await marcas(sql, sql.toLowerCase().replace('= 1', '= 2'), '1', '2'); await marcas(sql, sql.toLowerCase(), '', ''); if (!/Son iguales, salvo/.test(await txt())) throw new Error('solo mayúsculas')
      await minus(false); if (/Son iguales/.test(await txt())) throw new Error('sin ignorar mayúsculas')
      await marcas('uno dos', 'tres cuatro', '', ''); if (!/\+1 −1$/m.test(await txt())) throw new Error('sin nada en común')
      await abre('ts'); await da('[{"id":1,"dir":{"cp":"x"},"t":["a",2]},{"id":null,"e-mail":"b"}]', 'Interfaces', 'export type Root = RootItem[];\n\nexport interface RootItem {\n  id: number | null;\n  dir?: Dir;\n  t?: (string | number)[];\n  "e-mail"?: string;\n}\n\nexport interface Dir {\n  cp: string;\n}')
      await abre('csv'); await da('[{"a":1,"b":{"c":"x, \\"y\\""}},{"a":12345678901234567890,"d":[1]}]', 'JSON a CSV', 'a,b.c,d\n1,"x, ""y""",\n12345678901234567890,,[1]')
      await da('a;b;c\r\n007;"1;\n2";true\r\n', 'CSV a JSON', JSON.stringify([{ a: '007', b: '1;\n2', c: true }], null, 2)); await pon('a,"b'); if (!/comillas/.test(await txt())) throw new Error('CSV sin cerrar')
      await dice('cron', '*/15 9-17 * * mon-fri', /0, 15, 30, 45/, /9–17/, /lunes–viernes/, /Próximas ejecuciones/); await dice('cron', '61 * * * *', /No se entiende «61»/); await dice('cron', '0 0 30 2 *', /no llega nunca/)
      const prox = (s, d, n) => ev(`proximas(cron('${s}'), new Date(${d}), ${n}).map(d => [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].join(' ')).join()`)
      for (const [s, d, e] of [['0 0 29 2 *', '2026, 0, 1', '2028 2 29 0 0 0,2032 2 29 0 0 0'], ['0 12 13 * 5', '2026, 1, 10', '2026 2 13 12 0 0,2026 2 20 12 0 0'], ['30 0 12 13 * 5', '2026, 1, 14', '2026 3 13 12 0 30,2026 11 13 12 0 30'], ['0 8 * * 7', '2026, 1, 10', '2026 2 15 8 0 0,2026 2 22 8 0 0']])
        if (await prox(s, d, 2) !== e) throw new Error(`cron ${s}: ${await prox(s, d, 2)}`)
      const C = require('crypto'); await abre('jwtnuevo'); await pon('{"sub":"ana"}'); await pon('secreta', 1); const tk = await until(sale, 'JWT firmado'), [h1, p1, f1] = tk.split('.'), pl = JSON.parse(Buffer.from(p1, 'base64url'))
      if (C.createHmac('sha256', 'secreta').update(h1 + '.' + p1).digest('base64url') !== f1 || pl.sub !== 'ana' || pl.exp - pl.iat !== 3600) throw new Error('JWT: ' + tk)
      await abre('jwt'); await pon(tk); await pon('secreta', 1); await until(async () => /La firma es válida/.test(await txt()), 'firma válida'); await pon('otra', 1); await until(async () => /La firma no coincide/.test(await txt()), 'firma con otra clave')
      await abre('scrypt'); await pon('clave ñ'); await modo('Generar el hash'); const hs = await until(() => ev(`(v => /^\\$scrypt/.test(v) && v)(${P}textarea").value)`), 'scrypt')
      const [, , , sal, hh] = hs.split('$'); if (!hs.startsWith('$scrypt$ln=17,r=8,p=1$') || C.scryptSync('clave ñ', Buffer.from(sal, 'base64'), 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 + 2 ** 20 }).toString('base64').replace(/=+$/, '') !== hh) throw new Error('scrypt: ' + hs)
      await modo('Comprobar'); await until(async () => /es correcta/.test(await txt()), 'contraseña correcta'); await pon('otra'); await modo('Comprobar'); await until(async () => /No es esa/.test(await txt()), 'contraseña incorrecta')
      await pon('$scrypt$ln=17,r=8,p=1$c29kaXVtY2hsb3JpZGU', 1); await modo('Comprobar'); await until(async () => /No es un hash de scrypt/.test(await txt()), 'hash cortado')
      await abre('falsos'); const fa = JSON.parse(await sale()); if (fa.length !== 10 || !/^[a-z.]+1@example\.com$/.test(fa[0].correo)) throw new Error('falsos: ' + JSON.stringify(fa[0])); await modo('CSV'); if (!/^id,nombre,correo/.test(await sale())) throw new Error('falsos en CSV')
      await ev('filtro.value = "sha256", filtro.oninput(), 1'); if (!/Hash/.test(await ev('lista.innerText')) || await ev('actual') !== 'hash') throw new Error('filtro')
      key(v.webContents, 'Escape'); await until(() => !v.getVisible(), 'cerrado con Esc')
      key(wc(), 'J', ['control', 'alt']); await until(() => v.getVisible(), 'con el atajo'); await abre('base64'); if (await sale() !== 'año 🚀') throw new Error('no conservó lo escrito')
      key(v.webContents, 'Escape'); await until(() => !v.getVisible(), 'cerrado otra vez')
      const antes = new Set(BaseWindow.getAllWindows()); key(wc(), 'N', ['control']); const w2 = await until(() => BaseWindow.getAllWindows().find(w => !antes.has(w)), 'ventana en blanco')
      await until(() => view('barra', w2)?.getVisible(), 'su barra'); await until(() => js(view('titulo', w2).webContents, 'typeof uti.onclick === "function" || document.readyState === "complete"'), 'su barra de título'); await js(view('titulo', w2).webContents, 'uti.click()'); await until(() => view('utilidades', w2)?.getVisible() && !view('barra', w2).getVisible(), 'utilidades sin página')
      key(view('utilidades', w2).webContents, 'Escape'); await until(() => view('barra', w2).getVisible(), 'vuelve al inicio'); w2.close(); win.focus()
    })
    await check('zoom con Ctrl+= y Ctrl+0, con el porcentaje en la barra', async () => {
      key(wc(), '=', ['control']); await until(() => wc().getZoomFactor() > 1.09, 'zoom 110 %')
      await until(async () => (await chips()).includes('110 %'), 'chip 110 %')
      // es un estado: va en la segunda fila, que aparece y baja la página
      await until(() => title.getBounds().height === 66 && pg().getBounds().y === 66, 'segunda fila visible y la página debajo')
      key(wc(), '0', ['control']); await until(() => wc().getZoomFactor() === 1, 'zoom 100 %')
      await until(async () => !(await chips()).includes('%'), 'chip oculto')
      await until(() => title.getBounds().height === 38 && pg().getBounds().y === 38, 'sin estados, sin segunda fila')
    })
    await check('paleta de comandos (Ctrl+Shift+P): buscar sin tildes, Enter o clic ejecutan, lo último usado primero', async () => {
      let pal; const ev = c => pal.webContents.executeJavaScript(c)
      const openPal = async () => { shift('P'); pal = await until(() => view('paleta')?.getVisible() && view('paleta'), 'paleta visible')
        await until(() => ev('document.activeElement === i && i.value === "" && shown.length > 10'), 'paleta lista') }
      await openPal(); pal.webContents.insertText('acerc')
      await until(async () => await ev('shown[0]?.n') === 'Acercar', 'encuentra «Acercar»')
      key(pal.webContents, 'Return'); await until(() => !pal.getVisible(), 'se cierra al ejecutar')
      await until(() => wc().getZoomFactor() > 1.09, 'zoom 110 %')
      await openPal(); if (await ev('shown[0].n') !== 'Acercar') throw new Error('lo último usado no va primero')
      // Sin buscar, por categoría: «Recientes» primero y después las de CMDS; al buscar, sin títulos y con la categoría al lado
      const gs = await ev('[...l.querySelectorAll(".g")].map(g => g.textContent).join("|")')
      if (gs !== 'Recientes|Navegar|Ventanas|Perfiles y sesiones|Desarrollo|Simular|Capturas|Vista|Ajustes|Ayuda') throw new Error(`categorías: ${gs}`)
      if (await ev('l.querySelector(".g + .p span").textContent') !== 'Acercar') throw new Error('«Acercar» no está en Recientes')
      pal.webContents.insertText('capt'); await until(async () => await ev('!l.querySelector(".g") && l.querySelector(".p small")?.textContent') === 'Capturas', 'buscando: la categoría al lado')
      key(pal.webContents, 'Down'); await until(async () => await ev('l.querySelector(".p.s") === l.querySelectorAll(".p")[1]') === true, '↓ baja a la segunda')
      await ev('i.value = ""; i.oninput(), 1')
      pal.webContents.insertText('movil'); await until(async () => /móvil/.test(await ev('shown[0]?.n')), 'sin tildes: «movil» encuentra «móvil»')
      await ev('i.value = "zoom 100"; i.oninput()'); await until(async () => await ev('shown.length') === 1, 'una sola: Zoom al 100 %')
      const r = await ev('JSON.stringify(l.firstChild.getBoundingClientRect())').then(JSON.parse)
      for (const type of ['mouseDown', 'mouseUp']) pal.webContents.sendInputEvent({ type, x: r.x + 20, y: r.y + 10, button: 'left', clickCount: 1 })
      await until(() => wc().getZoomFactor() === 1, 'el clic ejecuta: zoom 100 %'); if (pal.getVisible()) throw new Error('sigue visible')
      await openPal(); key(pal.webContents, 'Escape'); await until(() => !pal.getVisible(), 'Esc cierra')
    })
    await check('buscar en la página con Ctrl+F', async () => {
      await go(`${L}/`, 'Inicio')
      key(wc(), 'F', ['control']); find = await until(() => view('buscar')?.getVisible() && view('buscar'), 'barra de búsqueda visible')
      await until(() => js(find.webContents, 'document.activeElement === i'), 'buscar con el foco (la vista se crea ahora)')
      find.webContents.insertText('hola')
      await until(async () => await js(find.webContents, 'n.textContent') === '1/2', 'contador 1/2')
      key(find.webContents, 'Return'); await until(async () => await js(find.webContents, 'n.textContent') === '2/2', 'contador 2/2')
      key(find.webContents, 'Escape'); await until(() => !find.getVisible(), 'barra de búsqueda oculta')
    })
    await check('autenticación HTTP básica', async () => {
      wc().loadURL(`${L}/auth`).catch(() => {}); auth = await until(() => view('auth')?.getVisible() && view('auth'), 'diálogo visible')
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
    await check('permisos: un sitio externo con https los pregunta; permitir, negar, olvidar desde ⓘ, y lo que se guarda en un perfil', async () => {
      const T = tls.address().port, O = `https://externo.test:${T}`, per = require('./src/permisos'), antes = new Set(BaseWindow.getAllWindows())
      require('./src/comun').abrir.open('about:blank', true, { iso: true }) // aislada: ahí se acepta el certificado propio de las pruebas
      const w = await until(() => BaseWindow.getAllWindows().find(x => !antes.has(x)), 'ventana aislada'), c = () => w.contentView.children[1].webContents, barra = () => w.contentView.children[0].webContents
      const gum = o => js(c(), `navigator.mediaDevices.getUserMedia(${o}).then(s => { s.getTracks().forEach(t => t.stop()); return 'ok' }, e => e.name)`)
      try {
        await until(() => c()?.getURL() === 'about:blank' && !c().isLoading(), 'en blanco'); c().session.setCertificateVerifyProc((r, cb) => cb(0))
        c().loadURL(`${O}/dos`).catch(() => {}); await titled('Dos', c()); await until(() => js(barra(), 'ca.className === "si" && getComputedStyle(ca).color === "rgb(129, 201, 149)"'), 'candado verde')
        // sin decidir, la página lee «prompt» (con un «granted», Meet creía tener permiso y no encontraba dispositivos), y se entera al decidir
        const est = () => js(c(), 'Promise.all(["camera", "microphone", "notifications"].map(name => navigator.permissions.query({ name }).then(r => r.state))).then(l => l + "," + Notification.permission)')
        if (await est() !== 'prompt,prompt,prompt,default') throw new Error('sin decidir: ' + await est())
        await js(c(), 'window.cam = []; navigator.permissions.query({ name: "camera" }).then(r => { window.ps = r; r.onchange = () => cam.push(r.state) }).then(() => 1)')
        if (/\w/.test(await js(c(), 'navigator.mediaDevices.enumerateDevices().then(l => l.map(x => x.label).join(""))'))) throw new Error('nombres de los dispositivos sin permiso')
        let p = gum('{ audio: true, video: true }'); await pregunta(`¿Permitir que externo.test:${T} use la cámara y el micrófono?`, w)
        const dv = view('dialogo', w); if (dv.getBounds().height > 260 || dv.webContents.isFocused()) throw new Error(`la pregunta tapa la página o le quita el foco: ${JSON.stringify(dv.getBounds())} ${dv.webContents.isFocused()}`); await toca('Permitir', w)
        if (await p !== 'ok') throw new Error('permitido: ' + await p); await sinTarjeta(w)
        if (await gum('{ video: true }') !== 'ok') throw new Error('volvió a preguntar')
        p = js(c(), 'Notification.requestPermission()'); await pregunta('muestre notificaciones', w); await toca('Bloquear', w)
        if (await p !== 'denied' || await js(c(), 'Notification.requestPermission()') !== 'denied') throw new Error('notificaciones negadas')
        await until(async () => await est() === 'granted,granted,denied,denied' && await js(c(), 'cam.join()') === 'granted', 'la página ve lo decidido')
        const de = () => per.estado(c().session, `${O}/dos`).flatMap(g => g.l.map(x => x.q + ':' + x.v)).join(); if (de() !== 'camara:true,microfono:true,ubicacion:null,notificaciones:false,portapapeles:null') throw new Error(de())
        key(c(), 'I', ['control', 'alt']); const I = await until(() => view('info', w)?.getVisible() && view('info', w), 'ⓘ')
        const pone = (q, v) => js(I.webContents, `[...document.querySelectorAll('.sg button[data-q=${q}]')][${v}].click(), 1`), ve = () => js(I.webContents, '[...document.querySelectorAll(".sg .on")].map(b => b.textContent).join()')
        await until(async () => await ve() === 'Permitir,Permitir,Preguntar,Bloquear,Preguntar', 'ⓘ los muestra')
        await pone('camara', 2); await until(async () => await ve() === 'Bloquear,Permitir,Preguntar,Bloquear,Preguntar' && /^denied,granted/.test(await est()), 'solo la cámara, bloqueada')
        if (await gum('{ video: true }') !== 'NotAllowedError' || await gum('{ audio: true }') !== 'ok') throw new Error('bloquear la cámara')
        for (const q of ['camara', 'microfono', 'notificaciones']) { await pone(q, 0); await until(async () => !new RegExp(q + ':(true|false)').test(de()), q + ' se pregunta') }
        await until(async () => await ve() === 'Preguntar,Preguntar,Preguntar,Preguntar,Preguntar', 'los cinco se preguntan'); key(I.webContents, 'Escape'); await until(async () => await est() === 'prompt,prompt,prompt,default', 'otra vez sin decidir')
        p = gum('{ audio: true }'); await pregunta('use el micrófono?', w); await until(() => js(view('dialogo', w).webContents, 'lista()'), 'lista'); await js(view('dialogo', w).webContents, 'x.click(), 1'); if (await p !== 'NotAllowedError' || /microfono:(true|false)/.test(de())) throw new Error('la ✕ no es «ahora no»')
        p = gum('{ audio: true }'); await pregunta('use el micrófono?', w); const q = p.catch(() => 'se fue') // navegar cancela la pregunta, sin recordarla
        c().loadURL(`${O}/`).catch(() => {}); await titled('Inicio', c()); await sinTarjeta(w); if (/false/.test(de())) throw new Error('irse contó como un no')
        void q
      } finally { w.destroy() }
      // En un perfil con nombre lo permitido queda en su ajustes.json (lo negado, no); vuelve al conectar otra vez su sesión
      const f = path.join(dir, 'argonauta', 'perfiles', 'permisos', 'config', 'ajustes.json'), falsa = () => ({ setPermissionCheckHandler(h) { this.ver = h }, setPermissionRequestHandler(h) { this.pedir = h }, registerPreloadScript() {} })
      const s1 = falsa(), U = 'https://meet.test/', me = [...require('./src/comun').wins].find(x => x.win === win); per.conectar(s1, 'permisos')
      const pide = (s, p, d = {}, u = U) => new Promise(r => s.pedir({ getURL: () => U }, p, r, { requestingUrl: u, ...d })), responde = async si => { await until(() => me.permisos.pregunta, 'pregunta'); me.permisos.contestar(si) }
      const antesUsed = me.used; me.used = Infinity
      try {
        let r = pide(s1, 'media', { mediaTypes: ['audio'] }); await responde(true); if (!await r) throw new Error('perfil: permitido')
        r = pide(s1, 'geolocation'); await responde(false); if (await r) throw new Error('perfil: negado')
        r = pide(s1, 'geolocation', {}, 'https://mapa.test/'); await until(() => /mapa\.test \(en meet\.test\)/.test(me.permisos.pregunta?.texto), 'marco de otro sitio'); me.permisos.contestar(true); await r
        if (await pide(s1, 'geolocation', {}, 'http://meet.test/') || await pide(s1, 'midiSysex')) throw new Error('http o un permiso raro')
        const g = JSON.parse(fs.readFileSync(f, 'utf8')).permisos; if (JSON.stringify(g) !== '{"https://meet.test":["microfono"],"https://mapa.test https://meet.test":["ubicacion"]}') throw new Error(JSON.stringify(g))
        const s2 = falsa(); per.conectar(s2, 'permisos'); if (!await pide(s2, 'media', { mediaTypes: ['audio'] }) || !s2.ver(null, 'media', U, { mediaType: 'audio', securityOrigin: U })) throw new Error('no se recordó')
        const gu = () => JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8')).permisos), [mio, marco] = per.estado(s2, U); if (marco?.en !== 'mapa.test' || marco.l.length !== 1) throw new Error('el marco: ' + JSON.stringify(marco))
        per.poner(s2, U, marco.k, 'ubicacion', null); per.poner(s2, U, mio.k, 'microfono', false); if (gu() !== '{"https://meet.test":["!microfono"]}') throw new Error('bloqueado: ' + gu())
        const s3 = falsa(); per.conectar(s3, 'permisos'); if (await pide(s3, 'media', { mediaTypes: ['audio'] })) throw new Error('el bloqueo no se recordó')
        if (per.poner(s3, U, 'https://otro.test', 'camara', true)) throw new Error('cambió el de otro sitio'); per.poner(s3, U, mio.k, 'microfono', null); if (gu() !== '{}') throw new Error('quedó: ' + gu())
      } finally { me.used = antesUsed; fs.rmSync(path.join(dir, 'argonauta', 'perfiles', 'permisos'), { recursive: true, force: true }) }
    })
    await check('enlaces a una aplicación (claude://, x-github-desktop-auth://): fuera de localhost se preguntan cada vez; nunca file: ni ms-msdt:', async () => {
      const per = require('./src/permisos'), s = { setPermissionCheckHandler() {}, setPermissionRequestHandler(h) { this.pedir = h }, registerPreloadScript() {} }; per.conectar(s)
      const me = [...require('./src/comun').wins].find(x => x.win === win), antesUsed = me.used; me.used = Infinity
      const pide = (e, u = 'https://github.com/login') => new Promise(r => s.pedir({ getURL: () => u }, 'openExternal', r, { requestingUrl: u, externalURL: e }))
      try {
        let r = pide('x-github-desktop-auth://oauth?code=1'); await pregunta('github.com quiere abrir esta aplicación')
        if (!/^¿Abrir /.test(me.permisos.pregunta.titulo) || me.permisos.pregunta.texto !== 'github.com quiere abrir esta aplicación') throw new Error(JSON.stringify(me.permisos.pregunta))
        await toca('Abrir'); if (await r !== true) throw new Error('abrir'); await sinTarjeta()
        r = pide('claude://login'); await until(() => me.permisos.pregunta?.app, 'otra vez: no se recuerda'); await pregunta('¿Abrir'); await toca('Cancelar'); if (await r !== false) throw new Error('cancelar')
        for (const [e, u] of [['ms-msdt:/id', undefined], ['search-ms:query=x', undefined], ['file:///etc/passwd', `${L}/`], ['javascript:alert(1)', `${L}/`]]) if (await pide(e, u) !== false) throw new Error('abrió ' + e)
        if (await pide('claude://login', `${L}/`) !== true) throw new Error('localhost también pregunta')
        if (me.permisos.pregunta) throw new Error('quedó una pregunta')
      } finally { me.used = antesUsed; while (me.permisos.pregunta) me.permisos.contestar(null) }
    })
    await check('certificado propio: se acepta en localhost y no en otro host', async () => {
      await go(`https://localhost:${S}/seguro`, 'Seguro')
      await go(`https://externo.test:${S}/seguro`, 'No se pudo abrir la página')
    })
    await check('certificado propio fuera de localhost (un Proxmox por IP): «Continuar de todos modos» lo confirma en la tarjeta y lo recuerda por su huella', async () => {
      const U = `https://proxmox.test:${S}/seguro`, f = path.join(dir, 'argonauta', 'certificados.json'), d = () => view('dialogo')
      const titulo = () => d()?.getVisible() ? js(d().webContents, 'h.textContent') : ''
      try {
        await go(U, 'No se pudo abrir la página')
        if (!(await js(wc(), '!!document.querySelector(".seguir button")'))) throw new Error('sin «Continuar de todos modos»')
        if (/-->|arg:cert/.test(await js(wc(), 'document.body.innerText'))) throw new Error('se ve texto del comentario: ' + await js(wc(), 'document.body.innerText'))
        // un arg: que no viene de una página de error de certificado no hace nada
        await go(`${L}/dos`, 'Dos'); await js(wc(), 'console.log("arg:cert-seguir"), 1'); await wait(400); if (await titulo()) throw new Error('preguntó sin certificado')
        await go(U, 'No se pudo abrir la página'); await js(wc(), 'document.querySelector(".seguir button").click(), 1')
        await until(async () => await titulo() === `¿Confiar en el certificado de proxmox.test:${S}?`, 'la tarjeta')
        if (!/Huella: sha256\//.test(await js(d().webContents, 'p.textContent'))) throw new Error(await js(d().webContents, 'p.textContent'))
        await toca('Cancelar'); await wait(300); if (!wc().getURL().startsWith('data:')) throw new Error('Cancelar siguió')
        await js(wc(), 'document.querySelector(".seguir button").click(), 1'); await until(async () => !!await titulo(), 'la tarjeta otra vez')
        await toca('Confiar y continuar'); await titled('Seguro')
        // el candado no se pone verde: naranja, y su tarjeta dice que se aceptó a mano
        await until(() => js(title.webContents, 'ca.className === "acep"'), 'candado naranja')
        const g = JSON.parse(fs.readFileSync(f, 'utf8'))[`proxmox.test:${S}`]; if (!Array.isArray(g) || !/^sha256\//.test(g[0])) throw new Error(fs.readFileSync(f, 'utf8'))
        await go(`${L}/dos`, 'Dos'); await go(U, 'Seguro') // queda aceptado
        await go(`https://externo.test:${S}/seguro`, 'No se pudo abrir la página') // otro host, no
      } finally { fs.rmSync(f, { force: true }) }
    })
    await check('atrás desde una página de error no vuelve a fallar', async () => {
      await go(`https://localhost:${S}/seguro`, 'Seguro'); await go(`https://externo.test:${S}/seguro`, 'No se pudo abrir la página')
      key(wc(), 'Left', ['alt']); await titled('Seguro'); await wait(300)
      key(wc(), 'Right', ['alt']); await titled('No se pudo abrir la página')
      await until(async () => (await js(title.webContents, 'u.textContent')).includes('externo.test'), 'URL original en la barra')
    })
    await check('respuesta vacía: se explica en lugar de quedar en blanco (404, 401, 500, 200) y un 204 avisa', async () => {
      const abrir = async (h, s) => { wc().loadURL(`${h}/vacia/${s}`).catch(() => {}); await until(() => wc().getURL() === `${h}/vacia/${s}` && !wc().isLoading(), 'carga') }
      const lee = () => js(wc(), 'document.querySelector("argonauta-vacia")?.shadowRoot.querySelector("main").innerText || ""')
      const X = `http://externo.test:${P}`
      for (const [h, s, re] of [[X, 404, /404\s+Not Found[\s\S]*llegó vacía[\s\S]*puede estar apagada[\s\S]*sin contenido · application\/json/], [L, 500, /500[\s\S]*falló al atender/], [L, 200, /200[\s\S]*respondió bien/], [L, 401, /401[\s\S]*Encabezados extra/]]) {
        await abrir(h, s); await until(async () => re.test(await lee()), `explicación del ${s}`)
        if (await js(wc(), 'getComputedStyle(document.querySelector("argonauta-vacia")).backgroundColor') !== 'rgb(22, 22, 24)') throw new Error('sin estilos (¿la CSP?)')
      }
      await has('401')
      if (process.env.FOTO) fs.writeFileSync(process.env.FOTO, (await wc().capturePage()).toPNG())
      const toca = n => js(wc(), `[...document.querySelector("argonauta-vacia").shadowRoot.querySelectorAll("button")].find(b => b.textContent === ${JSON.stringify(n)}).click(), 1`)
      await toca('Información de la página'); await until(() => view('info')?.getVisible(), 'ⓘ'); key(view('info').webContents, 'Escape'); await until(() => !view('info').getVisible(), 'ⓘ cerrada')
      let n = 0; wc().once('did-navigate', () => n++); await toca('Reintentar'); await until(() => n && !wc().isLoading(), 'recarga'); await until(async () => /401/.test(await lee()), 'otra vez')
      // un PDF tampoco: el visor de Chromium deja el <body> sin nada
      wc().loadURL(`${L}/reporte.pdf`).catch(() => {}); await until(async () => await wc().executeJavaScript('document.contentType').catch(() => '') === 'application/pdf' && !wc().isLoading(), 'PDF en el visor')
      await wait(500); if (await lee()) throw new Error('tapó el visor de PDF')
      await go(`${L}/500`, 'Falla'); await wait(200); if (await lee()) throw new Error('tapó una página con contenido')
      wc().loadURL(`${L}/vacia/204`).catch(() => {}); await until(async () => /respondió 204/.test(await avisos()), 'aviso del 204')
      if (wc().getURL() !== `${L}/500`) throw new Error('el 204 cambió la página')
      // en una ventana en blanco, el 204 vuelve al inicio en lugar de dejarla vacía
      const antes = new Set(BaseWindow.getAllWindows()); key(wc(), 'N', ['control']); const w2 = await until(() => BaseWindow.getAllWindows().find(w => !antes.has(w)), 'ventana en blanco')
      const b2 = await until(() => view('barra', w2)?.getVisible() && view('barra', w2), 'inicio'); await until(() => js(b2.webContents, 'pf.classList.contains("si") && document.activeElement === i'), 'barra lista') // main ya la llenó (vacía lo escrito)
      await js(b2.webContents, `i.value = "${L}/vacia/204", 1`); key(b2.webContents, 'Return')
      await until(async () => /respondió 204/.test(await avisos(w2)), 'aviso del 204 en blanco').catch(async e => { throw new Error(`${e.message}: barra ${b2.getVisible()} «${await js(b2.webContents, 'i.value')}» foco ${b2.webContents.isFocused()} ${w2.isFocused()}; ${w2.contentView.children[1]?.webContents.getURL()}`) }); await until(() => b2.getVisible(), 'de vuelta al inicio'); w2.close(); await until(() => w2.isDestroyed(), 'cerrada')
    })
    await check('visor de JSON y XML: árbol, plegar, buscar en lo plegado, copiar, original, inválido, grande y apagarlo', async () => {
      const S = 'document.querySelector("argonauta-visor")?.shadowRoot', abrir = async n => { const u = `${L}/visor/${n}`; wc().loadURL(u).catch(() => {}); await until(() => wc().getURL() === u && !wc().isLoading(), 'carga de ' + n) }
      const lee = () => js(wc(), `${S}?.querySelector("#a").innerText || ""`), ve = re => until(async () => re.test(await lee()), `árbol con ${re}`), foto = async n => process.env.FOTOS && fs.writeFileSync(path.join(process.env.FOTOS, n + '.png'), (await wc().capturePage()).toPNG())
      // La fila y el clic, de una vez: el puntero de verdad, quieto encima, elegiría otra fila
      const encima = s => `{ const f = [...${S}.querySelectorAll(".f")].filter(f => f.textContent.includes(${JSON.stringify(s)})).at(-1); f.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })) }`
      const toca = (n, fila) => js(wc(), `${fila ? encima(fila) : ''} [...${S}.querySelectorAll("button")].find(b => b.textContent === ${JSON.stringify(n)}).click(), 1`), copiado = (re, que) => until(async () => re.test(await clipboard.readText()), que).catch(async e => { throw new Error(`${e.message}; copia: ${await js2()}; portapapeles: ${(await clipboard.readText()).slice(0, 80)}; aviso: ${await avisos()}`) }), js2 = () => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: 'window.__visor?.copia?.slice(0, 80)' }])
      const busca = async (s, n) => { await js(wc(), `{ const q = ${S}.querySelector("input"); q.value = ${JSON.stringify(s)}; q.dispatchEvent(new Event("input")) } 1`); await until(async () => await js(wc(), `${S}.querySelector("#c").textContent`) === n, `«${s}»: ${n}`) }
      await abrir('json'); await ve(/"id": 12345678901234567890[\s\S]*"precio": 1\.0[\s\S]*Ana <img src=x[\s\S]*tesoro/); await foto('json')
      if (await js(wc(), `!!${S}.querySelector("img") || getComputedStyle(${S}.host).position !== "fixed"`)) throw new Error('interpretó HTML o quedó sin estilos')
      if (await js(wc(), `${S}.querySelector("a").href`) !== 'https://x.test/a') throw new Error('sin enlace')
      await toca('Copiar ruta', '"Beto"'); await copiado(/^items\[1\]\.nombre$/, 'ruta'); await toca('Copiar valor', '"Beto"'); await copiado(/^Beto$/, 'valor')
      await toca('Copiar todo'); await copiado(/^\{\n {2}"id": 12345678901234567890,/, 'todo')
      const ve2 = s => js(wc(), `[...${S}.querySelectorAll(".f")].some(f => f.textContent.includes(${JSON.stringify(s)}) && f.checkVisibility())`)
      await toca('Contraer todo'); if (await ve2('tesoro')) throw new Error('no se plegó')
      key(wc(), 'F', ['control']); await until(() => js(wc(), `${S}.activeElement?.localName === "input"`), 'Ctrl+F va a la búsqueda del visor')
      if (view('buscar')?.getVisible()) throw new Error('abrió también la otra')
      await busca('TESORO', '1/1'); if (!await ve2('tesoro')) throw new Error('no abrió el camino'); await toca('Copiar ruta', 'tesoro'); await copiado(/^\["con espacio"\]\.hondo\.mas\.clave$/, 'ruta con espacio')
      await toca('Original'); await until(async () => !await js(wc(), `${S}.querySelector("#a").checkVisibility()`), 'original')
      key(wc(), 'F', ['control']); await until(() => view('buscar')?.getVisible(), 'en el original, la búsqueda de siempre'); key(view('buscar').webContents, 'Escape'); await until(() => !view('buscar').getVisible(), 'cerrada')
      await toca('Ver con formato'); await ve(/precio/)
      await abrir('xml'); await ve(/<!-- nota -->[\s\S]*<pedidos xmlns:a="urn:a">[\s\S]*<a:cliente>Ana<\/a:cliente>[\s\S]*<!\[CDATA\[x < y\]\]>[\s\S]*<\/pedidos>/); await foto('xml')
      await toca('Copiar ruta', 'Beto'); await copiado(/^\/pedidos\/pedido\[2\]\/a:cliente$/, 'ruta XML'); await busca('beto', '1/1')
      await abrir('rss'); await ve(/<title>Noticias<\/title>/)
      await abrir('soap'); await ve(/<s:Envelope[\s\S]*<saldo>42<\/saldo>/) // Electron lo descargaba
      await abrir('largo'); await ve(/0 … 99/); const t0 = Date.now(); await busca('fila 59999', '1/1'); if (!await ve2('fila 59999')) throw new Error('no llegó al último'); if (Date.now() - t0 > 4000) throw new Error(`buscar tardó ${Date.now() - t0} ms`)
      await toca('Expandir todo'); await until(async () => /una parte/.test(await js(wc(), `${S}.querySelector("#c").textContent`)), 'expandir tiene un tope')
      await abrir('mal'); await until(async () => /JSON no válido/.test(await js(wc(), `${S}?.querySelector("#mal").textContent || ""`)), 'aviso de JSON no válido'); await foto('mal')
      await abrir('texto'); await wait(200); if (await js(wc(), `!!${S}`)) throw new Error('tocó un texto cualquiera')
      const aj = require('./src/ajustes'); aj.save({ visor: false }); try { await abrir('json'); await wait(200); if (await js(wc(), `!!${S}`)) throw new Error('apagado, siguió') } finally { aj.save({ visor: undefined }) }
      await go(`${L}/dos`, 'Dos')
    })
    await check('bloqueador de anuncios: las listas (por dominio, con excepciones), corta fuera de localhost, nunca en localhost, permitir por sitio, ⓘ y apagarlo', async () => {
      const an = require('./src/anuncios'), aj = require('./src/ajustes'), E = `http://externo.test:${P}`
      // las listas: solo ||dominio^ (con tipos o third-party); las excepciones valen también para los subdominios
      const lista = ['||anuncio.test^', '||rastreo.test^$third-party,script', '||popad.test^$popup', '@@||bueno.anuncio.test^$domain=x.com', '||ruta.test/ads/', '||solo-aqui.test^$domain=a.com', '||propio.test^$~third-party',
        ...Array.from({ length: 10 }, (_, i) => `||relleno${i}.test^`)].join('\n')
      process.env.ARGONAUTA_LISTAS = 'data:text/plain,' + encodeURIComponent(lista)
      try { await an.actualizar(true) } finally { delete process.env.ARGONAUTA_LISTAS }
      const r = JSON.parse(fs.readFileSync(an.F(), 'utf8')).reglas
      if (r['anuncio.test'] !== 1 || r['rastreo.test'] !== 3 || r['bueno.anuncio.test'] !== 0 || r['popad.test'] !== 2 || 'ruta.test' in r || 'solo-aqui.test' in r || 'propio.test' in r) throw new Error('reglas: ' + JSON.stringify(r))
      if (!an.info().n || an.info().error) throw new Error('info: ' + JSON.stringify(an.info()))
      const pide = (u, w = wc()) => js(w, `fetch(${JSON.stringify(u)}, { mode: 'no-cors' }).then(() => 'llega', () => 'cortada')`)
      await go(`${E}/dos`, 'Dos')
      if (await pide(`http://x.anuncio.test:${P}/a.js`) !== 'cortada') throw new Error('un anuncio desde un sitio externo llegó')
      if (await pide(`http://bueno.anuncio.test:${P}/a.js`) !== 'llega') throw new Error('la excepción no vale')
      if (await pide(`http://rastreo.test:${P}/a.js`) !== 'cortada') throw new Error('third-party desde otro sitio llegó')
      if (await pide(`${E}/dos`) !== 'llega') throw new Error('cortó al propio sitio')
      if (an.contadas(wc().id) !== 2) throw new Error('cuenta: ' + an.contadas(wc().id))
      // el botón de la barra (a la derecha, visible por defecto) con el número, y su tarjeta: lo cortado, de qué dominios, permitir en el sitio
      const tj = c => js(view('titulo').webContents, c)
      await until(async () => await tj('!blq.hidden && der.contains(blq) && blq.lastElementChild.textContent') === '2', 'el número en el botón')
      await tj('blq.click(), 1'); const bq = await until(() => view('bloqueador')?.getVisible() && view('bloqueador'), 'la tarjeta'), bj = c => js(bq.webContents, c)
      await until(async () => await bj('n.firstChild.textContent + "|" + s.textContent + "|" + [...l.querySelectorAll(".d span")].map(e => e.textContent).sort().join()') === '2|externo.test|rastreo.test,x.anuncio.test', 'lo cortado en la tarjeta')
      if (process.env.FOTOS) { await wait(400); fs.writeFileSync(path.join(process.env.FOTOS, 'bloqueador.png'), (await bq.webContents.capturePage()).toPNG()); fs.writeFileSync(path.join(process.env.FOTOS, 'bloqueador-barra.png'), (await view('titulo').webContents.capturePage()).toPNG()) }
      await bj('fs.click(), 1'); await until(() => an.permitido(`${E}/dos`), 'permitido desde la tarjeta'); await titled('Dos')
      await until(async () => await bj('n.lastChild.textContent') === 'permitido' && await tj('blq.classList.contains("apag") && blq.lastElementChild.hidden'), 'permitido: la tarjeta y el botón tenue')
      await bj('fs.click(), 1'); await until(() => !an.permitido(`${E}/dos`), 'bloquear otra vez'); await titled('Dos')
      key(bq.webContents, 'Escape'); await until(() => !bq.getVisible(), 'Esc la cierra')
      // ventanas de anuncios: las que se abren con un clic en cualquier parte, directo al anuncio o en blanco y mandadas después; una normal sí abre
      if (await pide(`http://popad.test:${P}/a.js`) !== 'llega') throw new Error('una regla de ventanas cortó una petición')
      const ventanas = () => BaseWindow.getAllWindows().filter(w => !w.isDestroyed()).length, antes = ventanas()
      const conClic = async (codigo, n0 = an.contadas(wc().id)) => {
        await js(wc(), `document.body.replaceChildren(); window.hecho = 0; document.onmousedown = () => { if (hecho++) return; ${codigo} }; 1`)
        await until(async () => { if (await js(wc(), 'window.hecho')) return true; wc().focus(); for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: 60, y: 60, button: 'left', clickCount: 1 }) }, 'clic en la página')
        return n0
      }
      let n0 = await conClic(`window.open('http://popad.test:${P}/promo')`)
      await until(() => an.contadas(wc().id) === n0 + 1, 'la ventana directa al anuncio, cortada'); await wait(500); if (ventanas() !== antes) throw new Error('se abrió la ventana del anuncio')
      n0 = await conClic(`const v = window.open('about:blank', 'p', 'width=500,height=400'); setTimeout(() => { v.location = 'http://popad.test:${P}/promo' }, 400)`)
      await until(() => an.contadas(wc().id) === n0 + 1 && ventanas() === antes, 'la que se manda después al anuncio, cerrada')
      if (!an.dominios(wc().id).some(([h]) => h === 'popad.test ↗')) throw new Error('la ventana en la tarjeta: ' + JSON.stringify(an.dominios(wc().id)))
      await conClic(`window.open('${E}/dos')`); await until(() => ventanas() === antes + 1, 'una ventana normal sí abre')
      for (const w of BaseWindow.getAllWindows()) if (w !== win) w.close(); await until(() => ventanas() === antes, 'cerrada')
      // por cómo se abre, aunque el dominio no esté en las listas: el clic en una capa transparente que cubre la pantalla, o fuera de un enlace
      // hacia ese sitio; un enlace de verdad y una ventana del mismo sitio sí abren
      const O = `http://otrositio.test:${P}/dos`, conCapa = async (html, codigo) => {
        await go(`${E}/dos`, 'Dos'); await until(async () => await wc().executeJavaScriptInIsolatedWorld(1001, [{ code: '!!window.__argClic' }]) && !await js(wc(), '!!window.__argClic'), 'mira los clics (en el mundo aislado: la página no lo ve)')
        await js(wc(), `document.body.innerHTML = ${JSON.stringify(html)}; window.hecho = 0; document.onclick = e => { if (hecho++) return; ${codigo} }; 1`)
        const n = an.contadas(wc().id) // navegar la pone en cero
        await until(async () => { if (await js(wc(), 'window.hecho')) return true; wc().focus(); for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: 60, y: 60, button: 'left', clickCount: 1 }) }, 'clic')
        return n
      }
      const capa = '<div style="position:fixed;inset:0;z-index:9"></div>'
      n0 = await conCapa(capa, `window.open('${O}')`)
      await until(() => an.contadas(wc().id) === n0 + 1, 'la capa transparente, cortada'); await wait(500); if (ventanas() !== antes) throw new Error('abrió la de la capa')
      await until(async () => /parecía un anuncio/.test(await avisos()), 'su aviso, con Abrirla')
      n0 = await conCapa('<p style="height:400px">texto</p>', `window.open('${O}')`)
      await until(() => an.contadas(wc().id) === n0 + 1, 'fuera de un enlace, cortada'); await wait(500); if (ventanas() !== antes) throw new Error('abrió la del texto')
      n0 = await conCapa(`<a href="${O}" target="_blank" style="display:block;height:400px">enlace</a>`, '')
      await until(() => ventanas() === antes + 1, 'un enlace de verdad abre'); if (an.contadas(wc().id) !== n0) throw new Error('contó el enlace'); for (const w of BaseWindow.getAllWindows()) if (w !== win) w.close(); await until(() => ventanas() === antes, 'cerrada')
      n0 = await conCapa('<p style="height:400px">texto</p>', `window.open('${E}/dos')`)
      await until(() => ventanas() === antes + 1, 'del mismo sitio abre'); for (const w of BaseWindow.getAllWindows()) if (w !== win) w.close(); await until(() => ventanas() === antes, 'cerrada')
      if (an.contadas(wc().id) !== n0) throw new Error('contó una ventana buena')
      await go(`${L}/dos`, 'Dos'); if (await pide(`http://x.anuncio.test:${P}/a.js`) !== 'llega') throw new Error('cortó desde localhost')
      // permitirlo en el sitio (lo que hace el botón de ⓘ) y apagarlo
      await go(`${E}/dos`, 'Dos'); an.permitir(`${E}/dos`, true); if (!an.permitido(`${E}/otra`)) throw new Error('permitido por sitio')
      if (await pide(`http://x.anuncio.test:${P}/a.js`) !== 'llega') throw new Error('permitido, igual cortó')
      an.permitir(`${E}/dos`, false); if (await pide(`http://x.anuncio.test:${P}/a.js`) !== 'cortada') throw new Error('volver a bloquear')
      an.encender(false); try { if (await pide(`http://x.anuncio.test:${P}/a.js`) !== 'llega') throw new Error('apagado, igual cortó') } finally { an.encender(true) }
      if (aj.prefs.bloqueador?.on !== undefined) throw new Error('encendido de vuelta: sin la clave')
      const o = require('./src/info').secciones({ u: `${E}/dos`, ads: { on: true, permitido: false, n: 2 } }), fila = o.secs[0].filas.find(f => f[0] === 'Anuncios y rastreadores')
      if (fila?.[1] !== '2 bloqueados' || !o.acc.some(([k, n]) => k === 'anuncios' && n === 'Permitir anuncios en este sitio')) throw new Error('ⓘ: ' + JSON.stringify([fila, o.acc]))
      fs.rmSync(an.F(), { force: true }); an.cargar(); aj.save({ bloqueador: undefined })
    })
    await check('caída del proceso de la página', async () => {
      await go(`${L}/dos`, 'Dos'); const caida = new Promise(r => wc().once('render-process-gone', r)); wc().forcefullyCrashRenderer()
      await Promise.race([caida, wait(20000)]); await titled('La página se cayó') // Electron avisa cuando el sistema termina de guardar el volcado (systemd-coredump): segundos, con carga
      key(wc(), 'R', ['control']); await titled('Dos')
    })
    await check('popups: window.open con tamaño, una ventana de argonauta de ese tamaño (con el gestor); sin tamaño y target=_blank (también POST), otra ventana de argonauta', async () => {
      await go(`${L}/`, 'Inicio')
      // con tamaño (el login de Google, OAuth): una ventana de argonauta, nunca de Electron, para que tenga el desplegable y las passkeys
      await js(wc(), 'window.pop = window.open("/dos", "p", "width=420,height=320"), 1')
      const pop = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !w.isDestroyed()), 'popup'), pwc = await until(() => pop.contentView.children[1]?.webContents, 'su página')
      await titled('Dos', pwc)
      if (BrowserWindow.getAllWindows().some(w => w instanceof BrowserWindow)) throw new Error('el popup es una ventana de Electron')
      if (![...require('./src/comun').wins].some(w => w.tiene(pwc))) throw new Error('el popup no es una ventana de argonauta')
      const [pw, ph] = pop.getSize(); if (pw !== 420 || ph !== 358) throw new Error('tamaño ' + pw + '×' + ph)
      if (!await pwc.executeJavaScript('!!window.opener')) throw new Error('el popup no tiene window.opener')
      if ([...require('./src/comun').wins].find(w => w.tiene(pwc)).state() !== null) throw new Error('el popup se recordaría al reabrir')
      await js(wc(), 'window.pop.close(), 1'); await until(() => pop.isDestroyed(), 'window.close() cierra el popup')
      const other = () => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow) && !w.isDestroyed())
      const page2 = async what => { const w2 = await until(other, what); return [w2, await until(() => w2.contentView.children[1]?.webContents, 'página')] }
      // window.open sin tamaño: otra ventana de argonauta, con window.opener; window.close() desde la página la cierra
      await js(wc(), 'window.hija = window.open("/dos"), 1'); let [w2, wc2] = await page2('ventana del window.open')
      await titled('Dos', wc2); if (wc().getTitle() !== 'Inicio') throw new Error('navegó la ventana original')
      if (!await wc2.executeJavaScript('!!window.opener')) throw new Error('sin window.opener')
      if (BrowserWindow.getAllWindows().some(w => w instanceof BrowserWindow)) throw new Error('se abrió una ventana de Electron, no de argonauta')
      await js(wc(), 'window.hija.close(), 1'); await until(() => w2.isDestroyed(), 'window.close() la cierra')
      // formulario POST con target=_blank (como los botones de reportes Jasper): llega con su cuerpo
      await go(`${L}/reportes`, 'Reportes'); await js(wc(), 'f.submit(), 1'); [w2, wc2] = await page2('ventana del POST')
      await titled('POST x=42', wc2); if (wc().getTitle() !== 'Reportes') throw new Error('navegó la ventana original')
      // la hija lleva el chip «↖ Reportes» (clic: a la madre) y en la paleta de la madre sale con sangría
      const chipsOf = w => w.contentView.children[0].webContents.executeJavaScript('[...document.querySelectorAll("#k i, #r2 i")].map(e => e.className + ":" + e.textContent).join("|")')
      await until(async () => (await chipsOf(w2)).includes('op:↖ Abierta desde «Reportes»'), 'chip «↖ Reportes» en la hija')
      key(wc(), 'P', ['control', 'shift'])
      const pal = await until(() => win.contentView.children.find(v => v.webContents.getURL().endsWith('#paleta') && v.getVisible()), 'paleta')
      await until(async () => JSON.stringify(await pal.webContents.executeJavaScript('all.filter(x => x.i[0] === "w").map(x => [x.n, x.d])')) === '[["Ir a: 2 · POST x=42",1]]', 'la hija con sangría en la paleta')
      key(pal.webContents, 'Escape')
      // una nieta: si su madre se cierra, el chip pasa a «↖ cerrada»
      await js(wc2, 'window.open("/dos"), 1')
      const w3 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && w !== w2 && !(w instanceof BrowserWindow) && !w.isDestroyed()), 'nieta')
      await until(async () => (await chipsOf(w3)).includes('op:↖ Abierta desde «POST x=42»'), 'chip de la nieta')
      key(wc2, 'W', ['control']); await until(() => w2.isDestroyed(), 'cerrada')
      await until(async () => (await chipsOf(w3)).includes('off:↖ Abierta desde «POST x=42», ya cerrada'), 'chip «↖ cerrada» al cerrarse la madre')
      await wait(1500); if (w3.isDestroyed()) throw new Error('la nieta se cerró al cerrarse su madre')
      w3.close(); await until(() => w3.isDestroyed(), 'nieta cerrada')
      // un PDF (lo que suele devolver Jasper) se ve en la ventana nueva, con el visor de Chromium
      await js(wc(), 'window.open("/reporte.pdf", "reporte"), 1'); [w2, wc2] = await page2('ventana del PDF')
      await until(async () => await wc2.executeJavaScript('document.contentType').catch(() => '') === 'application/pdf', 'PDF en el visor')
      w2.close(); await until(() => w2.isDestroyed(), 'cerrada')
      // fuera de localhost, una ventana que la página abre sola se bloquea (Electron no trae bloqueador); con un clic, sí
      await go(`http://externo.test:${P}/dos`, 'Dos'); await wait(5200)
      await js(wc(), 'for (let i = 0; i < 3; i++) window.open("/sintitulo"); 1'); await until(async () => /Se bloqueó una ventana/.test(await avisos()), 'el aviso')
      await wait(500); if (other()) throw new Error('abrió una ventana sin un clic')
      // un clic vale para las que abre en ese momento (un botón que abre dos servlets: el XML y el PDF), no para las que vienen después
      const hijas = () => BaseWindow.getAllWindows().filter(w => w !== win && !(w instanceof BrowserWindow) && !w.isDestroyed())
      await js(wc(), 'document.body.onclick = () => { window.open("/sintitulo"); window.open("/reporte.pdf"); setTimeout(() => window.open("/sintitulo"), 2500) }, 1')
      for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: 20, y: 20, button: 'left', clickCount: 1 })
      await until(() => hijas().length === 2, 'las dos del clic'); await wait(3000)
      if (hijas().length !== 2) throw new Error('abrió la que vino después: ' + hijas().length)
      for (const w of hijas()) w.close(); await until(() => !hijas().length, 'cerradas')
    })
    await check('DevTools dentro de la ventana: F12, su propio cambio de lado (Ctrl+Shift+D) y Alt+F12', async () => {
      await go(`${L}/dos`, 'Dos')
      const dtView = () => win.contentView.children.find(v => v.webContents.getURL().startsWith('devtools://'))
      const page = () => win.contentView.children.find(v => v !== title && !v.webContents.getURL().startsWith('devtools://')) // con DevTools, no es la 1
      const ar = () => dtView().getBounds(), pb = () => page().getBounds()
      const A = path.join(dir, 'argonauta', 'ajustes.json'), lado = () => JSON.parse(fs.readFileSync(A, 'utf8')).devtools?.lado
      key(wc(), 'F12'); const dt = await until(dtView, 'DevTools dentro')
      await until(() => ar().width === title.getBounds().width && pb().width < ar().width - 150 && pb().x === ar().x && pb().height === ar().height, 'a la derecha: la página en el hueco de la izquierda')
      if (BaseWindow.getAllWindows().length !== 1 || BrowserWindow.getAllWindows().length) throw new Error('se abrió otra ventana')
      // su atajo para cambiar de lado: la página pasa arriba y se recuerda «abajo»
      // cuando el frontend ya cargó (si no, el atajo se pierde; en CI tarda más): se repite hasta que cambia de lado
      await until(() => dt.webContents.executeJavaScript('!!window.DevToolsAPI?.__arg && !!document.querySelector(".tabbed-pane")').catch(() => false), 'DevTools cargadas')
      await until(async () => {
        dt.webContents.focus(); key(dt.webContents, 'D', ['control', 'shift'])
        for (let t = 0; t < 30; t++) { await wait(100); if (pb().width === ar().width && pb().height < ar().height - 100) return true }
      }, 'abajo: la página en el hueco de arriba', 300).catch(e => { throw new Error(e.message + ' página ' + JSON.stringify(pb()) + ' dt ' + JSON.stringify(ar())) })
      await until(() => lado() === 'bottom', 'lado «abajo» guardado')
      key(page().webContents, 'F12', ['alt']); await until(() => dtView() && pb().x > ar().x + 100, 'Alt+F12: a la izquierda')
      key(page().webContents, 'F12', ['alt']); await until(() => !dtView() && page().webContents.isDevToolsOpened(), 'Alt+F12: en otra ventana')
      // desde la flotante, su menú pide acoplarse (setIsDocked true): vuelven dentro, al último lado acoplado (izquierda)
      const fl = await until(() => page().webContents.devToolsWebContents, 'la flotante tiene su webContents')
      await until(() => fl.executeJavaScript('!!window.DevToolsAPI?.__arg').catch(() => false), 'flotante enganchada').catch(async e => { throw new Error(e.message + ' ' + fl.getURL().slice(0, 50) + ' ' + await fl.executeJavaScript('typeof DevToolsAPI + " " + !!window.DevToolsAPI?.__arg').catch(x => 'js: ' + x.message) + ' isDevToolsOpened ' + page().webContents.isDevToolsOpened()) })
      await fl.executeJavaScript('DevToolsAPI.sendMessageToEmbedder("setIsDocked", [true], () => {}), 1')
      await until(() => dtView() && !page().webContents.isDevToolsOpened() && pb().x > ar().x + 100, 'de flotante a dentro, a la izquierda')
      key(page().webContents, 'F12', ['alt']); await until(() => !dtView() && page().webContents.isDevToolsOpened(), 'Alt+F12: otra vez flotante')
      key(page().webContents, 'F12', ['alt']); await until(() => dtView() && pb().x === ar().x && pb().width < ar().width - 150, 'Alt+F12: otra vez a la derecha')
      // su menú: «ventana aparte» (setIsDocked false) las pasa a otra ventana; su ✕ (closeWindow) las cierra
      await until(() => dtView().webContents.executeJavaScript('!!window.DevToolsAPI?.__arg').catch(() => false), 'frontend enganchado')
      await dtView().webContents.executeJavaScript('DevToolsAPI.sendMessageToEmbedder("setIsDocked", [false], () => {}), 1')
      await until(() => !dtView() && page().webContents.isDevToolsOpened(), 'su «undock»: en otra ventana')
      await until(() => lado() === 'detach', 'lado «aparte» guardado')
      key(page().webContents, 'F12', ['alt']); await until(() => dtView() && pb().width < ar().width - 150, 'Alt+F12: de vuelta a la derecha')
      await until(() => dtView().webContents.executeJavaScript('!!window.DevToolsAPI?.__arg').catch(() => false), 'frontend enganchado')
      await dtView().webContents.executeJavaScript('DevToolsAPI.sendMessageToEmbedder("closeWindow", [], () => {}), 1')
      await until(() => !dtView() && pg().getBounds().width === title.getBounds().width, 'su ✕ las cierra: la página ocupa todo')
    })
    await check('Ctrl+B llega a un editor y fuera de él alterna el borde', async () => {
      await go(`${L}/editor`, 'Editor')
      await js(wc(), 'e.focus()'); key(wc(), 'B', ['control'])
      await until(() => js(wc(), 'k.includes("b")'), 'el editor recibió Ctrl+B')
      if (pg().getBounds().x !== 0) throw new Error('alternó el borde dentro del editor')
      await js(wc(), 'n.focus()'); key(wc(), 'B', ['control']); await until(() => pg().getBounds().x === 1, 'borde activado')
      key(wc(), 'B', ['control']); await until(() => pg().getBounds().x === 0, 'borde desactivado')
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
      if (labels(l) !== 'Abrir enlace en otra ventana, Guardar enlace, Copiar enlace, Inspeccionar') throw new Error(`en el enlace: ${labels(l)}`)
      const before = await clipboard.readText() // el tuyo: se restaura después
      l[2].click(); const got = await clipboard.readText(); clipboard.writeText(before)
      if (got !== `${L}/destino`) throw new Error(`portapapeles: ${got}`)
      { // guardar la imagen y el enlace: las reglas de las descargas, y el Referer de la página
        const D = require('./src/descargas'), aj = require('./src/ajustes'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arg-foto-'))
        try {
          D.guardar({ preguntar: false, carpeta: dir }); await go(`${L}/foto`, 'Foto'); l = await right(50, 50); fotos.length = 0
          if (labels(l) !== 'Abrir enlace en otra ventana, Guardar enlace, Copiar enlace, Guardar imagen, Copiar imagen, Copiar dirección de la imagen, Inspeccionar') throw new Error(`en la imagen: ${labels(l)}`)
          l[3].click(); await until(() => fs.existsSync(path.join(dir, 'foto.png')), 'foto.png'); if (!fs.readFileSync(path.join(dir, 'foto.png')).equals(FOTO) || fotos.at(-1) !== `${L}/foto`) throw new Error('la imagen o su Referer: ' + fotos)
          l[1].click(); await until(() => fs.existsSync(path.join(dir, 'ventas.xlsx')), 'ventas.xlsx')
          key(wc(), 'J', ['control']); const v = await until(() => view('lista-descargas')?.getVisible() && view('lista-descargas'), 'lista'); await until(() => js(v.webContents, 'l.children.length === 2'), 'las dos en la lista')
          await js(v.webContents, 'vaciar.click(), 1'); await until(() => !D.estado(''), 'vacía'); key(v.webContents, 'Escape'); await until(() => !v.getVisible(), 'cerrada')
        } finally { aj.save({ descargas: undefined }); fs.rmSync(dir, { recursive: true, force: true }) }
        await go(`${L}/dos`, 'Dos')
      }
      l = await right(300, 300)
      if (labels(l) !== 'Atrás, Adelante, Recargar, Inspeccionar') throw new Error(`en la página: ${labels(l)}`)
      await go(`${L}/editor`, 'Editor'); await js(wc(), 'n.value = "abc"; n.focus(); n.select()')
      const n = await js(wc(), '(b => [b.x + 5, b.y + 5])(n.getBoundingClientRect())')
      l = await right(...n)
      if (labels(l) !== 'Cortar, Copiar, Pegar, Seleccionar todo, argonauta, Inspeccionar') throw new Error(`en el campo: ${labels(l)}`) // las contraseñas de argonauta: solo en los campos
      l.at(-1).click(); await until(() => win.contentView.children.some(v => v.webContents.getURL().startsWith('devtools://')), 'DevTools abiertas dentro')
      key(wc(), 'F12'); await until(() => !win.contentView.children.some(v => v.webContents.getURL().startsWith('devtools://')), 'DevTools cerradas')
    })
    await check('historial de localhost en la barra de URL', async () => {
      await go(`${L}/editor`, 'Editor'); await go(`${L}/dos`, 'Dos')
      key(wc(), 'L', ['control']); const bar = await until(() => view('barra')?.getVisible() && view('barra'), 'barra visible')
      await until(async () => await js(bar.webContents, `i.value === '${L}/dos' && i.selectionStart === 0 && i.selectionEnd === i.value.length`), 'al abrir, toda seleccionada')
      const all = () => until(async () => { // Ctrl+A; recién abierta la vista, la primera tecla se puede perder
        if (await js(bar.webContents, 'i.selectionStart === 0 && i.selectionEnd === i.value.length')) return true
        key(bar.webContents, 'A', ['control']); await wait(100) }, 'Ctrl+A')
      await all(); bar.webContents.insertText('edit')
      await until(async () => (await js(bar.webContents, 'shown.map(x => x.u)')).includes(`${L}/editor`), 'sugerencia')
      key(bar.webContents, 'Down'); await until(async () => await js(bar.webContents, 'i.value') === `${L}/editor`, 'la flecha pone la URL')
      key(bar.webContents, 'Return'); await titled('Editor')
      const f = path.join(dir, 'argonauta', 'localhost', 'historial.json')
      await until(() => fs.existsSync(f) && JSON.parse(fs.readFileSync(f, 'utf8'))[0]?.t === 'Editor', 'historial.json guardado')
      // completar en línea: primero solo el host; con «/», la ruta más reciente; el resto queda seleccionado
      await go(`${L}/dos`, 'Dos'); key(wc(), 'L', ['control']); await until(() => bar.getVisible(), 'barra visible')
      const val = () => js(bar.webContents, 'JSON.stringify([i.value, i.selectionStart])').then(JSON.parse)
      await all(); bar.webContents.insertText('localh')
      await until(async () => JSON.stringify(await val()) === JSON.stringify([`localhost:${P}`, 6]), 'completa el host')
      bar.webContents.insertText(`ost:${P}/e`)
      await until(async () => (await val())[0] === `localhost:${P}/editor`, 'completa la ruta')
      key(bar.webContents, 'Backspace'); await until(async () => (await val())[0] === `localhost:${P}/e`, 'Retroceso quita lo completado')
      key(bar.webContents, 'Escape'); await until(() => !bar.getVisible(), 'barra oculta')
    })
    await check('la URL se edita en su campo de la barra de título; un clic en otro botón lo cierra y hace lo suyo; si no se ve, flotante', async () => {
      const aj = require('./src/ajustes'), T = c => js(title.webContents, c), bar = () => view('barra'), bj = c => js(bar().webContents, c), oculta = () => until(() => !bar().getVisible(), 'cerrada')
      await go(`${L}/editor`, 'Editor'); await go(`${L}/dos`, 'Dos'); const r = JSON.parse(await until(async () => { const s = await T('sitio'); return s !== 'null' && s }, 'el campo'))
      await T('u.click(), 1'); await until(() => bar()?.getVisible() && bj('document.body.classList.contains("en")'), 'en su lugar')
      const c = JSON.parse(await bj('JSON.stringify([c.getBoundingClientRect(), i.selectionStart, i.selectionEnd - i.value.length, i.value])'))
      if (Math.abs(c[0].x - r.x) > 1 || Math.abs(c[0].y - r.y) > 1 || Math.abs(c[0].height - r.h) > 1 || c[0].width < r.w - 1 || c[1] || c[2] || c[3] !== `${L}/dos`) throw new Error(JSON.stringify([r, c]))
      if (!await T('document.body.classList.contains("edita")')) throw new Error('la zona de mover la ventana sigue activa')
      // un clic en «atrás», con el campo abierto: se cierra y navega
      const a = JSON.parse(await T('JSON.stringify(atras.getBoundingClientRect())')), xy = { x: Math.round(a.x + a.width / 2), y: Math.round(a.y + a.height / 2) }
      for (const type of ['mouseDown', 'mouseUp']) bar().webContents.sendInputEvent({ type, ...xy, button: 'left', clickCount: 1 }); await titled('Editor'); await oculta()
      await until(async () => !await T('document.body.classList.contains("edita")'), 'se puede mover la ventana de nuevo')
      const modo = aj.urlMode; try { // sin la URL a la vista, la flotante de siempre
        await T('state({ ...last, mode: "nunca" }), 1'); await until(async () => await T('sitio') === 'null', 'sin campo'); await wait(100)
        key(wc(), 'L', ['control']); await until(() => bar().getVisible() && bj('!document.body.classList.contains("en")'), 'flotante'); key(bar().webContents, 'Escape'); await oculta()
      } finally { await T(`state({ ...last, mode: ${JSON.stringify(modo)} }), 1`) }
    })
    await check('ventana angosta (móvil): la URL sigue a la vista y se edita; los botones que no caben, en el menú ⋯, funcionan', async () => {
      const T = c => js(title.webContents, c), antes = win.getContentSize(), orden = 'JSON.stringify([...r1.querySelectorAll(".nv, b, #u")].filter(e => e.getClientRects().length).map(e => [e.id, e.getBoundingClientRect().left, e.getBoundingClientRect().right]).sort((a, b) => a[1] - b[1]))'
      await go(`${L}/dos`, 'Dos')
      try {
        for (const ancho of [375, 480, 620, 800]) {
          win.setContentSize(ancho, 700); await until(async () => Math.abs(await T('innerWidth') - ancho) < 3, `ancho ${ancho}`); await wait(100)
          const l = JSON.parse(await T(orden)), u = l.find(x => x[0] === 'u'); if (!u || u[2] - u[1] < 120) throw new Error(`${ancho}: la URL ${JSON.stringify(u)}`)
          if (await T('u.textContent') !== `localhost:${P}/dos` || !await T('lo.getClientRects().length === 0')) throw new Error(ancho + ': sale la marca')
          l.forEach((x, i) => { if (x[2] > ancho + 1 || (i && x[1] < l[i - 1][2] - 1)) throw new Error(`${ancho}: ${x[0]} se monta: ${JSON.stringify(l)}`) })
          for (const k of ['atras', 'rec', 'cerr', ...(ancho < 600 ? ['otros'] : [])]) if (!l.some(x => x[0] === k)) throw new Error(`${ancho}: falta ${k}`)
        }
        win.setContentSize(375, 700); await until(() => T('innerWidth < 380 && guardados.includes("her")'), 'la llave, guardada')
        shown = null; await T('otros.click(), 1'); const m = await until(() => shown, 'el menú'), it = n => m.items.find(i => i.label === n)
        for (const n of ['Herramientas de desarrollo', 'Utilidades', 'Ajustes', 'Personalizar la barra…']) if (!it(n)) throw new Error(`sin «${n}»: ${m.items.map(i => i.label)}`)
        it('Herramientas de desarrollo').click(); const h = await until(() => view('herramientas')?.getVisible() && view('herramientas'), 'la llave desde el menú'); key(h.webContents, 'Escape'); await until(() => !h.getVisible(), 'cerrada')
        await T('u.click(), 1'); const b = await until(() => view('barra')?.getVisible() && view('barra'), 'editar'); await until(() => js(b.webContents, 'document.body.classList.contains("en") && k.getBoundingClientRect().right <= innerWidth && i.value.endsWith("/dos")'), 'en su lugar'); key(b.webContents, 'Escape'); await until(() => !b.getVisible(), 'cerrado')
        win.setContentSize(1280, 700); await until(() => T('otros.hidden && !document.querySelector(".gu")'), 'ancha: todos de vuelta')
      } finally { win.setContentSize(...antes) }
    })
    await check('recargar sin caché muchas veces seguidas no avisa de una fuga, y una consola cerrada (EPIPE) no es un error', async () => {
      const l = [], ve = w => l.push(`${w.name}: ${w.message}`); await go(`${L}/dos`, 'Dos'); process.on('warning', ve)
      try { for (let i = 0; i < 40; i++) { shift('R'); await wait(i % 2 ? 15 : 0) } await wait(500); await until(() => !wc().isLoading(), 'termina de cargar'); await titled('Dos') } finally { process.off('warning', ve) }
      if (l.some(x => /MaxListeners/.test(x))) throw new Error(l.join('\n'))
      for (const s of ['stdout', 'stderr']) process[s].emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' })) // sin quien lo atienda, lanza
    })
    await check('imprimir: Ctrl+P guarda como PDF (papel, orientación, carpeta), el original si ya es un PDF, y window.print() sin impresoras', async () => {
      const I = require('./src/imprimir'), aj = require('./src/ajustes'), D = require('./src/descargas'), real = { ...I.T }, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arg-pdf-')), pedidos = []
      const v = () => view('imprimir'), ev = c => js(v().webContents, c), abierta = async (n, pdf = false) => { await until(() => v()?.getVisible(), 'tarjeta'); await until(() => ev(`!imp.disabled === ${!!n} && ops.hidden === ${pdf} && (nota.hidden === ${!!n && !pdf})`), 'estado') }
      const caja = f => /MediaBox\s*\[([^\]]*)\]/.exec(fs.readFileSync(f, 'latin1'))?.[1].trim().split(/\s+/).map(n => Math.round(+n)).slice(2).join('x')
      try {
        I.T.impresoras = async () => 0; I.T.imprimir = async (w, o) => (pedidos.push(o), 'Print job canceled'); I.olvidar(); D.guardar({ preguntar: false, carpeta: dir })
        await go(`${L}/dos`, 'Dos'); key(wc(), 'P', ['control']); await abierta(0)
        await ev('document.querySelector("#papel [data-v=Letter]").click(), document.querySelector("#ori [data-v=\\"1\\"]").click(), 1'); await until(() => aj.prefs.imprimir?.horizontal && aj.prefs.imprimir.papel === 'Letter', 'recordado')
        for (const type of ['keyDown', 'char', 'keyUp']) v().webContents.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Return' }) // un botón se pulsa con el carácter
        const f = path.join(dir, 'Dos.pdf'); await until(() => fs.existsSync(f) && caja(f) === '792x612', 'Dos.pdf, carta horizontal')
        await until(() => !v().getVisible() && D.estado('')?.nueva === true, 'se cierra y queda en la lista')
        // un PDF abierto: el original, byte a byte
        wc().loadURL(`${L}/reporte.pdf`).catch(() => {}); await until(async () => await wc().executeJavaScript('document.contentType').catch(() => '') === 'application/pdf', 'PDF en el visor')
        key(wc(), 'P', ['control']); await abierta(0, true); await ev('pdf.click(), 1'); const g = path.join(dir, 'reporte.pdf'); await until(() => fs.existsSync(g), 'reporte.pdf')
        if (!fs.readFileSync(g).equals(Buffer.from(await (await fetch(`${L}/reporte.pdf`)).arrayBuffer()))) throw new Error('no es el original')
        await go(`${L}/dos`, 'Dos')
        // window.print(): sin impresoras, la tarjeta; con una, «Imprimir…» manda lo elegido, y cancelar no avisa
        await until(() => js(wc(), '!/native code/.test(String(window.print))'), 'window.print reemplazado'); await js(wc(), 'window.print(), 1'); await abierta(0); key(v().webContents, 'Escape'); await until(() => !v().getVisible(), 'Esc la cierra')
        I.T.impresoras = async () => 1; I.olvidar(); await go(`${L}/`, 'Inicio'); await until(() => !wc().isLoading(), 'termina de cargar'); if (!await js(wc(), '/native code/.test(String(window.print))')) throw new Error('con impresoras, window.print es el de Chromium')
        key(wc(), 'P', ['control']); await abierta(1); await ev('imp.click(), 1'); await until(() => pedidos.length === 1, 'imprimió'); const o = pedidos[0]
        if (o.silent !== false || o.pageSize !== 'Letter' || !o.landscape || !o.printBackground || /No se pudo imprimir/.test(await avisos())) throw new Error('lo que pidió: ' + JSON.stringify(o))
        key(wc(), 'J', ['control']); const l = await until(() => view('lista-descargas')?.getVisible() && view('lista-descargas'), 'lista'); await until(() => js(l.webContents, '/Dos\\.pdf/.test(l.textContent) && /reporte\\.pdf/.test(l.textContent)'), 'los dos en la lista')
        await js(l.webContents, 'vaciar.click(), 1'); await until(() => !D.estado(''), 'vacía'); key(l.webContents, 'Escape'); await until(() => !l.getVisible(), 'lista cerrada')
      } finally { Object.assign(I.T, real); I.olvidar(); aj.save({ imprimir: undefined, descargas: undefined }); fs.rmSync(dir, { recursive: true, force: true }) }
    })
    await check('candado: en sitios externos, abre solo la conexión y el certificado; ⓘ sigue aparte', async () => {
      const tj = c => js(title.webContents, c), I = () => view('info'), txt = () => js(I().webContents, 'c.innerText'), cerrar = async () => { key(I().webContents, 'Escape'); await until(() => !I().getVisible(), 'cerrado') }
      const { candado } = require('./src/info'), fila = (u, c, failed) => Object.fromEntries(candado({ u, failed, cert: c && { para: 'x.com', de: 'CA', error: '', ...c } }).secs.flatMap(s => s.filas).map(([k, v, tono]) => [k, [v, tono]]))
      const en = d => Date.now() + d * 86400000 + 3600000, b = fila('https://x.com/', { vence: en(90) }), p = fila('https://x.com/', { vence: en(5) }), v = fila('https://x.com/', { vence: en(-3), error: 'net::ERR_CERT_DATE_INVALID' }, 'https://x.com/')
      if (b['Conexión'][1] !== 'ok' || !/quedan 90 días/.test(b.Vence[0]) || b.Vence[1] || p.Vence[1] !== 'warn' || v.Vence[1] !== 'err' || !/vencido/.test(v.Vence[0]) || v['Conexión'][0] !== 'No es segura: ERR_CERT_DATE_INVALID') throw new Error(JSON.stringify([b, p, v]))
      if (fila('https://x.com/', null)['Conexión'][1] !== 'ok' || Object.keys(fila('https://x.com/', null)).length !== 1) throw new Error('sin certificado (de caché)')
      await go(`${L}/dos`, 'Dos'); await until(() => tj('ca.hidden'), 'localhost: sin candado')
      await go(`http://externo.test:${P}/dos`, 'Dos'); await until(() => tj('!ca.hidden && ca.className === "no" && ca.getBoundingClientRect().width > 0'), 'http externo: ámbar')
      await tj('ca.click(), 1'); await until(() => I()?.getVisible(), 'abre su tarjeta'); await until(async () => /^Conexión\n[^]*Sin cifrar \(HTTP\)/.test(await txt()), 'sin cifrar')
      if (/Cookies|Permisos|Copiar/.test(await txt())) throw new Error('solo la conexión: ' + await txt())
      await tj('inf.click(), 1'); await until(async () => I().getVisible() && /^Información de la página\n[^]*Cookies[^]*/.test(await txt()) && /sin cámara/.test(await txt()), 'ⓘ la reemplaza, con cookies y permisos'); await tj('inf.click(), 1'); await until(() => !I().getVisible(), 'ⓘ se cierra')
      // el certificado de las pruebas (propio): en localhost se acepta y ⓘ lo dice; fuera, la página falla y el candado, en rojo, explica por qué
      const T = tls.address().port
      await go(`https://localhost:${T}/dos`, 'Dos'); key(wc(), 'I', ['control', 'alt']); await until(() => I().getVisible(), 'ⓘ'); await until(async () => /solo se acepta en localhost/.test(await txt()), 'certificado propio'); await cerrar()
      wc().loadURL(`https://externo.test:${T}/dos`).catch(() => {}); await until(() => wc().getURL().startsWith('data:') && !wc().isLoading(), 'página de error'); await until(() => tj('!ca.hidden && ca.className === "mal"'), 'rojo')
      await tj('ca.click(), 1'); await until(async () => I().getVisible() && /No es segura: ERR_CERT/.test(await txt()) && /Emitido para\s+localhost/.test(await txt()), 'dice por qué')
      if (/SHA-256/.test(await txt())) throw new Error('los detalles, solo si se piden')
      const btn = n => js(I().webContents, `[...document.querySelectorAll("button")].find(b => b.textContent === ${JSON.stringify(n)}).click(), 1`), antes = await clipboard.readText()
      await btn('Más detalles'); if (!/Clave\s+RSA 2048/.test(await txt()) || !/autofirmado/.test(await txt()) || !/SHA-256\s+([0-9A-F]{2}:){31}/.test(await txt())) throw new Error('detalles: ' + await txt())
      await btn('Copiar el certificado (PEM)'); await until(async () => /^-----BEGIN CERTIFICATE-----/.test(await clipboard.readText()), 'PEM copiado'); clipboard.writeText(antes); await cerrar(); await go(`${L}/dos`, 'Dos')
    })
    await check('inicio en la misma ventana: Alt+Inicio, la casa de la barra y lo que se elige que haga', async () => {
      const aj = require('./src/ajustes'), I = require('./src/inicio'), tj = c => js(title.webContents, c), bar = () => view('barra'), N = BaseWindow.getAllWindows().length
      const enInicio = () => until(async () => wc().getURL() === 'about:blank' && bar()?.getVisible() && await js(bar().webContents, 'document.body.classList.contains("inicio") && i.value === ""'), 'el inicio')
      try {
        await go(`${L}/dos`, 'Dos'); key(wc(), 'Home', ['alt']); await enInicio()
        await until(() => tj('ti.textContent === "" && u.hidden && !atras.classList.contains("off")'), 'barra de título del inicio: sin «argonauta» ni el campo de la URL')
        key(bar().webContents, 'Left', ['alt']); await titled('Dos'); await until(() => !bar().getVisible() && wc().getURL() === `${L}/dos`, 'atrás vuelve a la página, sin la barra')
        key(wc(), 'Right', ['alt']); await enInicio(); key(bar().webContents, 'Left', ['alt']); await titled('Dos')
        key(wc(), 'J', ['control', 'alt']); await until(() => view('utilidades')?.getVisible(), 'utilidades'); await tj('ini.click(), 1'); await enInicio(); if (view('utilidades').getVisible()) throw new Error('las utilidades siguen abiertas')
        if (BaseWindow.getAllWindows().length !== N) throw new Error('abrió otra ventana')
        if (require('./src/historial').visits().some(x => x.u.startsWith('about:'))) throw new Error('about:blank en el historial')
        // desde el inicio se navega como siempre; una página que no cargó también vuelve al inicio
        await js(bar().webContents, `i.value = '${L}/dos', 1`); key(bar().webContents, 'Enter'); await titled('Dos'); await until(() => !bar().getVisible(), 'sin la barra')
        wc().loadURL('http://localhost:1/').catch(() => {}); await until(() => wc().getURL().startsWith('data:'), 'página de error'); key(wc(), 'Home', ['alt']); await enInicio(); await go(`${L}/dos`, 'Dos')
        // Ajustes › General: una página
        key(wc(), ',', ['control']); const any = await until(() => win.contentView.children.find(v => v.getVisible() && require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop())), 'ajustes')
        await js(any.webContents, 'document.querySelector("nav [data-s=general]")?.click(), 1'); await js(any.webContents, 'document.querySelector("nav [data-s=apariencia]").click(), 1'); const g = await until(() => view('apariencia')?.getVisible() && view('apariencia'), 'apariencia'), gj = c => js(g.webContents, c)
        await until(() => gj('casa.querySelector(".on")?.dataset.v === "inicio" && casaf.hidden'), 'por defecto, el inicio')
        await gj('casa.children[1].click(), casau.value = "hola mundo", casaf.requestSubmit(), 1'); await until(() => gj('st.className === "err" && !casaf.hidden && casau.value === "hola mundo"'), 'no es una dirección: lo dice')
        await gj(`casau.value = 'localhost:${P}/', casaf.requestSubmit(), 1`); await until(() => I.cfg().accion === 'url' && I.cfg().url === `${L}/`, 'guardada')
        key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'ajustes cerrados')
        await until(() => tj(`ini.title.includes('${L}/')`), 'su ayuda'); await tj('ini.click(), 1'); await titled('Inicio')
        I.poner('ventana'); await tj('ini.click(), 1'); const w2 = await until(() => BaseWindow.getAllWindows().length === N + 1 && BaseWindow.getAllWindows().find(w => w !== win && view('barra', w)?.getVisible()), 'ventana nueva'); w2.close(); win.focus()
        require('./src/barra').poner('ini', false); await until(() => tj('ini.hidden'), 'oculto')
      } finally { aj.save({ barra: undefined, inicio: undefined }); [...require('./src/comun').wins].find(w => w.win === win)?.paint() }
      await until(() => tj('!ini.hidden'), 'otra vez a la vista')
    })
    await check('título de la página: oculto si se ve la URL; sale sin URL, o si se enciende en la barra', async () => {
      const aj = require('./src/ajustes'), B = require('./src/barra'), tj = c => js(title.webContents, c), ve = e => `${e}.getClientRects().length > 0`
      await go(`${L}/dos`, 'Dos'); await until(() => tj(`!(${ve('ti')}) && !(${ve('s')}) && ${ve('u')} && u.title.startsWith("Dos\\n")`), 'solo la URL, con el título en su ayuda')
      try {
        B.poner('tit', true); await until(() => tj(`${ve('ti')} && ${ve('s')} && ${ve('u')}`), 'encendido: los dos'); B.poner('tit', false)
        aj.setUrlMode('nunca'); await until(() => tj(`${ve('ti')} && !(${ve('u')})`), 'sin URL: el título')
      } finally { aj.setUrlMode('siempre'); aj.save({ barra: undefined }) }
      await until(() => tj(`!(${ve('ti')}) && ${ve('u')}`), 'como al principio')
    })
    await check('URL de la barra de título: completa, con el dominio resaltado y http:// en ámbar', async () => {
      const tj = c => js(title.webContents, c), st = u => tj(`(() => { const o = ${JSON.stringify({ pf: null, num: 0, title: 'x', name: '', mode: 'siempre', changed: false, chips: [], back: false, fwd: false, loading: false, page: true, des: { n: 0, pct: 0, nueva: false }, oculto: [], orden: require('./src/barra').orden(), bar: require('./src/barra').pintura([]), ia: '', mark: null })}; state({ ...o, url: ${JSON.stringify(u)}, local: false }); return [u.textContent, u.querySelector('b').textContent, !!u.querySelector('.sin')] })()`)
      try {
        for (const [u, b, sin] of [['https://github.com/a/b?x=1#y', 'github.com'], ['https://api.staging.app.com:8443/', 'app.com:8443'], ['http://www.sat.gob.mx/x', 'sat.gob.mx', true], ['https://gob.mx/', 'gob.mx'],
          ['http://10.0.0.12:80/', '10.0.0.12:80', true], ['https://banco.com@otro.net/', 'otro.net'], ['https://mired/<i>', 'mired'], ['https://banco.com.otro.net/?u=a@b.c', 'otro.net'], ['https://[::1]:80/', '[::1]:80'], ['file:///tmp/a.html', '']]) {
          const r = await st(u); if (r[0] !== u || r[1] !== b || r[2] !== !!sin) throw new Error(u + ' → ' + JSON.stringify(r))
        }
      } finally { [...require('./src/comun').wins].find(w => w.win === win).paint() }
    })
    await check('buscador: lo que no es una dirección se busca; elegir otro o agregar uno propio en Ajustes › Búsqueda', async () => {
      const B = require('./src/buscador'), aj = require('./src/ajustes'), bar = () => view('barra')
      const mal = [...['clima mañana', 'clima', 'node.js', 'site:github.com electron', '3.14', 'v1.2.3', 'qué es a/b', 'yo@correo.com', 'km/h', 'error: no existe', 'index.html', 'github.com vs gitlab', '?github.com'].filter(x => !B.busqueda(x)),
        ...['github.com', 'localhost', 'localhost:5173/a b', 'backend:8080', 'backend/', 'mired', 'mired/x', '10.0.0.1', '[::1]:80', 'https://x', 'about:blank', 'app.test/ruta?q=a', 'yo:clave@staging.com', '/tmp/x', '~/x', 'C:\\x', 'ñandú.cl', 'view-source:https://x.com', ''].filter(x => B.busqueda(x, ['mired']))]
      if (mal.length) throw new Error('mal clasificadas: ' + mal.join(' | '))
      if (B.destino('¿a & b?') !== 'https://duckduckgo.com/?q=%C2%BFa%20%26%20b%3F' || B.destino('github.com') !== 'github.com' || B.lista().length !== 5) throw new Error('DuckDuckGo por defecto: ' + B.destino('¿a & b?'))
      try {
        await go(`${L}/dos`, 'Dos'); key(wc(), ',', ['control']); const any = await until(() => win.contentView.children.find(v => v.getVisible() && require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop())), 'ajustes')
        await js(any.webContents, 'document.querySelector("nav [data-s=busqueda]")?.click(), 1'); const sec = await until(() => view('busqueda')?.getVisible() && view('busqueda'), 'Ajustes › Búsqueda'), es = c => js(sec.webContents, c)
        const on = () => es('document.querySelector(".b.on")?.dataset.k'); await until(async () => await on() === 'duckduckgo', 'DuckDuckGo elegido')
        await es('document.querySelector("[data-k=google]").click(), 1'); await until(async () => await on() === 'google' && B.url('x') === 'https://www.google.com/search?q=x', 'Google')
        await es(`n.value = 'Mío', u.value = '${L}/buscar', mas.click(), 1`); await until(() => es('/%s/.test(st.textContent) && st.className === "err" && n.value === "Mío"'), 'sin %s: lo dice, y conserva lo escrito')
        await es(`u.value = '${L}/buscar?q=%s', mas.click(), 1`); await until(async () => await on() === 'p:Mío' && await es('n.value') === '', 'el propio, elegido')
        key(sec.webContents, 'Escape'); await until(() => !sec.getVisible(), 'ajustes cerrados')
        // en la barra: la primera fila dice que busca; con una dirección, no
        key(wc(), 'L', ['control']); await until(() => bar()?.getVisible(), 'barra'); const bj = c => js(bar().webContents, c), fila = () => bj('l.querySelector(".bq")?.textContent || ""')
        await bj('i.value = "", i.focus(), 1'); bar().webContents.insertText('github.com'); await until(async () => await bj('typed && i.value.startsWith("github.com")'), 'escrita'); if (await bj('qh.textContent + ic.className') !== 'Abrir↵ex') throw new Error('no dice que abre: ' + await bj('qh.textContent + ic.className')); if (await fila()) throw new Error('una dirección se buscaría')
        await bj('i.value = "", 1'); bar().webContents.insertText('clima mañana'); await until(async () => await fila() === 'clima mañanaBuscar en Mío' && await bj('!l.hidden && qh.textContent === "Buscar↵" && ic.className === "bu"'), 'fila de buscar')
        key(bar().webContents, 'Return'); await until(() => wc().getURL() === `${L}/buscar?q=clima%20ma%C3%B1ana` && !wc().isLoading(), 'buscó')
        // el historial: lo buscado y el buscador al lado, sin la URL; DuckDuckGo deja dos y se ve una; borrarla borra las dos
        const D = 'https://duckduckgo.com/?q=git+hub', V = [{ u: D + '&ia=web', t: 'x' }, { u: D, t: '' }, { u: 'https://duckduckgo.com/about?q=a', t: '' }, { u: 'https://google.com/search?client=x&q=a%26b', t: '' }, { u: `${L}/buscar?q=clima`, t: '' }]
        if (B.leidas(V).map(x => `${x.q}|${x.m}`).join() !== 'git hub|DuckDuckGo,undefined|undefined,a&b|Google,clima|Mío') throw new Error(JSON.stringify(B.leidas(V)))
        if (B.iguales(V, D).length !== 2 || B.iguales(V, V[2].u).length !== 1) throw new Error('iguales')
        const R = `${L}/buscar?q=clima%20ma%C3%B1ana`; key(wc(), 'L', ['control']); await until(() => bar().getVisible(), 'barra con el historial')
        await bj('i.select(), 1'); bar().webContents.insertText('clima'); await until(() => bj('[...l.querySelectorAll(".p:not(.bq)")].some(d => d.textContent === "clima mañanaMío")'), 'la búsqueda en el historial')
        key(bar().webContents, 'Down'); await until(() => bj(`i.value === 'clima mañana' && ir() === ${JSON.stringify(R)} && l.querySelector('.p.s')?.textContent === 'clima mañanaMío'`), 'elegida con la flecha'); key(bar().webContents, 'Escape')
        key(wc(), 'H', ['control']); const hv = await until(() => view('marcadores-buscar')?.getVisible() && view('marcadores-buscar'), 'Ctrl+H'); await until(() => js(hv.webContents, '[...l.querySelectorAll(".m")].some(d => d.querySelector("b").textContent === "clima mañana" && d.querySelector("small").textContent === "Mío")'), 'también en Ctrl+H')
        key(hv.webContents, 'Escape'); await until(() => !hv.getVisible(), 'Ctrl+H cerrado')
        B.quitar('p:Mío'); if (B.actual().k !== 'duckduckgo') throw new Error('al quitar el elegido, vuelve a DuckDuckGo')
      } finally { aj.save({ buscador: undefined }); key(wc(), ',', ['control']); const s = await until(() => view('busqueda')?.getVisible() && view('busqueda'), 'ajustes otra vez'); await js(s.webContents, 'document.querySelector("nav [data-s=general]").click(), 1'); await until(() => view('general')?.getVisible(), 'General'); key(view('general').webContents, 'Escape'); await until(() => !view('general').getVisible(), 'cerrados') }
    })
    await check('archivos locales: una ruta que existe se abre como file:// (relativa, solo en la línea de comandos)', async () => {
      const { fix } = require('./src/comun'), { pathToFileURL } = require('url')
      const d = path.join(dir, 'archivos con espacio'), f = path.join(d, 'index.html'); fs.mkdirSync(d, { recursive: true })
      fs.writeFileSync(f, '<!DOCTYPE html><title>Archivo</title><p>local')
      const eq = (a, b) => { if (a !== b) throw new Error(`${a} !== ${b}`) }
      eq(fix(f), pathToFileURL(f).href); eq(fix(d), pathToFileURL(d).href); eq(fix('~'), pathToFileURL(require('os').homedir()).href)
      const cwd = process.cwd(); process.chdir(d)
      try { eq(fix('index.html', true), pathToFileURL(f).href); eq(fix('index.html'), 'https://index.html'); eq(fix('no-existe.html', true), 'https://no-existe.html') }
      finally { process.chdir(cwd) }
      eq(fix('localhost:5173', true), 'http://localhost:5173')
      // desde la barra de URL, con la ruta absoluta
      key(wc(), 'L', ['control']); const bar = await until(() => view('barra')?.getVisible() && view('barra'), 'barra visible')
      await until(async () => { if (await js(bar.webContents, 'i.selectionStart === 0 && i.selectionEnd === i.value.length')) return true
        key(bar.webContents, 'A', ['control']); await wait(100) }, 'Ctrl+A')
      bar.webContents.insertText(f); key(bar.webContents, 'Return'); await titled('Archivo')
      eq(wc().getURL(), pathToFileURL(f).href)
    })
    await check('cookies de sesión de localhost: al salir se guardan con caducidad, sin cambiar el resto', async () => {
      await go(`${L}/dos`, 'Dos'); const s = wc().session
      await s.cookies.set({ url: `${L}/`, name: 'sesion', value: 'abc', httpOnly: true, sameSite: 'lax' })
      await s.cookies.set({ url: `${L}/`, name: 'larga', value: 'xyz', expirationDate: Date.now() / 1000 + 3600 })
      await require('./src/perfiles').keepSessionCookies(s)
      const [c] = await s.cookies.get({ name: 'sesion' }), [l] = await s.cookies.get({ name: 'larga' })
      const days = (c.expirationDate - Date.now() / 1000) / 86400
      if (c.session || days < 29 || days > 31 || c.value !== 'abc' || !c.httpOnly || !c.hostOnly || c.sameSite !== 'lax') throw new Error(JSON.stringify(c))
      if (l.expirationDate - Date.now() / 1000 > 3700) throw new Error('cambió una cookie que ya tenía caducidad')
      await s.cookies.remove(`${L}/`, 'sesion'); await s.cookies.remove(`${L}/`, 'larga')
    })
    await check('sesiones de otros sitios: se recuerdan en el perfil principal; al apagarlo en Ajustes › General se borran, sin tocar localhost', async () => {
      const aj = require('./src/ajustes'), pf = require('./src/perfiles'), E = `http://externo.test:${P}`, en = () => Date.now() / 1000 + 3600
      await go(`${E}/dos`, 'Dos'); const s = wc().session; if (!pf.isLocalSes(s)) throw new Error('el sitio externo va en otra sesión')
      await js(wc(), 'localStorage.token = "x", 1')
      for (const [url, name, mas] of [[E, 'ext', { expirationDate: en() }], [E, 'extses', {}], [L, 'loc', { expirationDate: en() }]]) await s.cookies.set({ url: url + '/', name, value: '1', ...mas })
      await pf.keepSessionCookies(s); if (!(await s.cookies.get({ name: 'extses' }))[0].session) throw new Error('guardó una cookie de sesión de otro sitio (como Chrome: no)')
      const yo = [...require('./src/comun').wins].find(x => x.win === win)
      try {
        yo.ajustes('general'); const g = await until(() => view('general')?.getVisible() && view('general'), 'General'), on = () => js(g.webContents, 'document.querySelector("#sesiones .sw").classList.contains("on")')
        await until(on, 'encendido por defecto'); await js(g.webContents, 'document.querySelector("#sesiones .sw").click(), 1'); await until(async () => !await on(), 'apagado')
        const n = (await s.cookies.get({})).map(c => c.name); if (n.includes('ext') || n.includes('extses') || !n.includes('loc')) throw new Error('cookies: ' + n)
        if (pf.isLocalSes(pf.sessionFor(E)) || !pf.isLocalSes(pf.sessionFor(L))) throw new Error('apagado: lo externo, temporal')
        key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'ajustes cerrados')
        wc().reload(); await wait(300); await until(() => !wc().isLoading(), 'recargada'); if (await js(wc(), 'localStorage.token') !== undefined && await js(wc(), 'localStorage.token')) throw new Error('quedó el localStorage')
      } finally { aj.save({ externos: undefined }); await s.cookies.remove(`${L}/`, 'loc') }
    })
    await check('sin URL: ventana en blanco con el perfil, los comandos y el historial al hacer clic en la barra', async () => {
      await go(`${L}/dos`, 'Dos')
      const sock = require('net').connect(require('./src/rutas').sockPath(path.join(dir, 'argonauta', 'localhost')), () => sock.write('about:blank\n'))
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'ventana en blanco')
      const bar = await until(() => view('barra', w2), 'barra de la ventana nueva')
      await until(() => bar.getVisible(), 'barra visible')
      const bj = c => bar.webContents.executeJavaScript(c)
      // Al abrirla: el perfil arriba y los comandos, sin el historial; sale con un clic en la barra (o ↓)
      await until(async () => await bj('pf.classList.contains("si") && pf.textContent') === 'Perfil principalcambiar · Ctrl+Alt+P', 'el perfil arriba')
      if (await bj('ay.textContent') !== 'ComandosCtrl+Shift+PMarcadoresCtrl+Shift+BHistorialCtrl+HAjustesCtrl+,') throw new Error(await bj('ay.textContent'))
      await wait(200); if ((await bj('shown.length')) !== 0) throw new Error('el historial sale al abrirla')
      await bj('i.onmousedown(), 1')
      await until(async () => (await bj('shown.map(x => x.u)'))[0] === `${L}/dos`, 'historial con un clic en la barra')
      key(bar.webContents, 'Escape'); await until(async () => (await bj('shown.length')) === 0, 'Esc lo oculta')
      key(bar.webContents, 'Down'); await until(async () => (await bj('shown.length')) > 0, 'con ↓')
      // fuera del buscador (un clic en el fondo) se va
      bar.webContents.sendInputEvent({ type: 'mouseDown', x: 5, y: 5, button: 'left', clickCount: 1 }); bar.webContents.sendInputEvent({ type: 'mouseUp', x: 5, y: 5, button: 'left', clickCount: 1 })
      await until(async () => await bj('l.hidden && !hist'), 'un clic fuera lo oculta')
      // arriba no está el campo de la URL: el foco, en el buscador del centro
      if (!await js(w2.contentView.children[0].webContents, 'u.hidden')) throw new Error('el inicio muestra el campo de arriba')
      // Los botones: «Comandos» abre la paleta
      await bj('ay.firstChild.onmousedown(new MouseEvent("mousedown")), 1')
      const pal = await until(() => view('paleta', w2)?.getVisible() && view('paleta', w2), 'paleta desde el botón')
      key(pal.webContents, 'Escape'); await until(() => !pal.getVisible(), 'paleta cerrada')
      // «Ajustes» abre en General (no en la última sección)
      await bj('[...ay.children].find(b => b.textContent.startsWith("Ajustes")).onmousedown(new MouseEvent("mousedown")), 1')
      const gen = await until(() => view('general', w2)?.getVisible() && view('general', w2), 'Ajustes › General desde el botón')
      key(gen.webContents, 'Escape'); await until(() => !gen.getVisible(), 'ajustes cerrados')
      w2.close(); await until(() => w2.isDestroyed(), 'cerrada')
    })
    await check('Ctrl+H: el historial en su vista (buscar, Shift+Supr, abrir) y en los ajustes (borrar una, abrir, borrar todo)', async () => {
      const f = path.join(dir, 'argonauta', 'localhost', 'historial.json'), file = () => JSON.parse(fs.readFileSync(f, 'utf8')).map(x => x.u)
      await go(`${L}/`, 'Inicio'); await go(`${L}/larga`, 'Larga'); await go(`${L}/editor`, 'Editor'); await go(`${L}/dos`, 'Dos')
      // Ctrl+H: la vista del buscador de marcadores, en modo historial (lo último primero, sin carpetas)
      key(wc(), 'H', ['control']); const hv = await until(() => view('marcadores-buscar')?.getVisible() && view('marcadores-buscar'), 'vista del historial')
      const hj = c => js(hv.webContents, c), hu = () => hj('shown.map(x => x.u).join()')
      await until(async () => (await hu()).startsWith([`${L}/dos`, `${L}/editor`, `${L}/larga`].join()) && await hj('i.placeholder') === 'Buscar en el historial: título o URL', 'historial, lo último primero')
      if (!/^Hoy · /.test(await hj('l.firstChild.textContent')) || !/^\d\d:\d\d/.test(await hj('l.querySelector(".m time").textContent')) || !await hj('l.querySelectorAll(".m").length === l.querySelectorAll(".m .fv").length && !!l.querySelector(".fv").style.backgroundImage')) throw new Error('por día, con hora e ícono: ' + await hj('l.innerText.slice(0, 200)'))
      if (process.env.FOTOS) { await wait(500); fs.writeFileSync(path.join(process.env.FOTOS, 'ctrl-h.png'), (await hv.webContents.capturePage()).toPNG()) }
      if (!await hj('getComputedStyle(rg).display !== "none" && rg.querySelector(".on").dataset.r === "todo"')) throw new Error('sin los chips de fechas')
      await hj('rg.querySelector("[data-r=ayer]").click(), 1'); if (await hu()) throw new Error('ayer, sin visitas: ' + await hu())
      if (await hj('l.textContent') !== 'Nada del historial en esas fechas') throw new Error(await hj('l.textContent'))
      await hj('rg.querySelector("[data-r=hoy]").click(), 1'); if (!(await hu()).startsWith(`${L}/dos`)) throw new Error('hoy')
      await hj('rg.querySelector("[data-r=todo]").click(), 1')
      await hj('i.value = "larga"; i.oninput(), 1'); if (await hu() !== `${L}/larga`) throw new Error(`no filtra: ${await hu()}`)
      key(hv.webContents, 'Delete', ['shift']); await until(async () => !await hu(), 'Shift+Supr la quita de la lista') // el archivo no alcanza: se escribe 1 s después y quizá nunca la tuvo
      await until(() => !file().includes(`${L}/larga`), 'Shift+Supr la borra de historial.json')
      await hj('i.value = "edit"; i.oninput(), 1'); await until(async () => await hu() === `${L}/editor`, 'filtrado').catch(async e => { throw new Error(`${e.message} (hay ${await hj('i.value + " → " + shown.map(x => x.n + " " + x.u).join(" | ") + " de " + all.map(x => x.u).join(" | ")')})`) }); key(hv.webContents, 'Return')
      await titled('Editor'); await until(() => !hv.getVisible(), 'Enter la abre y se cierra')
      key(wc(), 'H', ['control']); await until(() => hv.getVisible(), 'otra vez'); key(wc(), 'H', ['control']); await until(() => !hv.getVisible(), 'Ctrl+H la cierra')
      key(wc(), 'H', ['control']); await until(() => hv.getVisible(), 'y otra')
      await hj('org.click(), 1'); await until(() => view('historial')?.getVisible() && !hv.getVisible(), '«Administrar el historial…»: Ajustes › Historial')
      const ev = c => view('historial').webContents.executeJavaScript(c)
      const urls = () => ev('JSON.stringify([...document.querySelectorAll(".v")].map(e => e.title))').then(JSON.parse)
      key(view('historial').webContents, 'Escape'); await until(() => !view('historial').getVisible(), 'ajustes cerrados')
      await go(`${L}/`, 'Inicio'); await go(`${L}/editor`, 'Editor'); await go(`${L}/dos`, 'Dos')
      key(wc(), ',', ['control']); await until(() => view('historial')?.getVisible(), 'historial visible (Ctrl+, abre la última)')
      await until(async () => (await urls()).slice(0, 3).join() === [`${L}/dos`, `${L}/editor`, `${L}/`].join(), 'lo último primero')
      // por día (hoy, ayer, la fecha y las de antes, sin fecha), con la hora y el ícono del sitio; borrar el último de un sitio quita su ícono
      if (!(file().length && JSON.parse(fs.readFileSync(f, 'utf8'))[0].f > Date.now() - 6e4)) throw new Error('sin la fecha de la visita')
      const de = JSON.parse(fs.readFileSync(f, 'utf8')), IC = path.join(dir, 'argonauta', 'iconos.json'), ics = () => JSON.parse(fs.readFileSync(IC, 'utf8')), PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
      const D = new Date(), ay = new Date(D.getFullYear(), D.getMonth(), D.getDate() - 1, 15, 4).getTime()
      fs.writeFileSync(f, JSON.stringify([...de.slice(0, 3), { u: 'https://ayer.test/a', t: 'De ayer', f: ay }, { u: 'https://viejo.test/', t: 'Vieja' }]))
      const hI = require('./src/iconos').de(''); hI.poner('ayer.test', PNG); hI.poner('nunca.test', PNG); if (!ics()['ayer.test'] || ics()['nunca.test']) throw new Error('íconos: ' + Object.keys(ics()))
      if (process.platform !== 'win32' && fs.statSync(IC).mode & 0o077) throw new Error('iconos.json legible por otros')
      key(view('historial').webContents, 'Escape'); await until(() => !view('historial').getVisible(), 'cerrado'); key(wc(), ',', ['control'])
      await until(async () => /^Hoy · .+\|Ayer · .+\|Antes \(sin fecha\)$/.test(await ev('[...document.querySelectorAll(".dia")].map(d => d.textContent).join("|")')), 'los días')
      const fila = JSON.parse(await ev(`(r => JSON.stringify([r.querySelector('b').textContent, r.querySelector('small').textContent, r.querySelector('time').textContent, !!r.querySelector('.fv').style.backgroundImage]))(document.querySelector('.v[title="https://ayer.test/a"]'))`))
      if (fila[0] !== 'De ayer' || fila[1] !== 'ayer.test/a' || !/0?3:04|15:04/.test(fila[2]) || !fila[3]) throw new Error(JSON.stringify(fila))
      // las fechas: los chips filtran por la última visita; las sin fecha, solo en «Todo»; «Elegir…» con dos fechas; «Borrar estas» solo con un filtro
      const chip = r => ev(`document.querySelector('#rg [data-r="${r}"]').click(), 1`)
      if (!await ev('estas.hidden && getComputedStyle(estas).display === "none"')) throw new Error('«Borrar estas» sin filtro')
      await chip('ayer'); if ((await urls()).join() !== 'https://ayer.test/a' || await ev('estas.hidden')) throw new Error('ayer: ' + await urls())
      await chip('hoy'); if ((await urls()).some(u => /ayer|viejo/.test(u)) || !(await urls()).length) throw new Error('hoy: ' + await urls())
      await chip('7'); if (!(await urls()).includes('https://ayer.test/a') || (await urls()).includes('https://viejo.test/')) throw new Error('7 días: ' + await urls())
      const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, ayD = ymd(new Date(ay))
      await chip('elegir'); await ev(`{ const [a, b] = document.querySelectorAll('#rg input'); a.value = b.value = '${ayD}'; a.oninput(); b.oninput() } 1`)
      if ((await urls()).join() !== 'https://ayer.test/a') throw new Error('elegir: ' + await urls())
      await chip('todo'); if (!(await urls()).includes('https://viejo.test/')) throw new Error('todo: ' + await urls())
      if (process.env.FOTOS) { await wait(500); fs.writeFileSync(path.join(process.env.FOTOS, 'historial.png'), (await view('historial').webContents.capturePage()).toPNG()) }
      await ev(`document.querySelector('.v[title="https://ayer.test/a"]').parentNode.querySelector('button').click(), 1`); await until(() => !ics()['ayer.test'], 'sin el ícono del sitio borrado')
      await ev('q.value = "edit"; q.oninput()'); if ((await urls()).join() !== `${L}/editor`) throw new Error('la búsqueda no filtra')
      await ev('document.querySelector(".r button").click()')
      await until(async () => !(await urls()).length, 'borrada de la lista')
      await until(() => !file().includes(`${L}/editor`), 'borrada de historial.json')
      await ev(`q.value = ""; q.oninput(); document.querySelector('.v[title="${L}/"]').click()`)
      await titled('Inicio'); await until(() => !view('historial').getVisible(), 'el panel se cierra al abrir una')
      key(wc(), ',', ['control']); await until(() => view('historial').getVisible(), 'historial visible otra vez (Ctrl+, abre la última)')
      await chip('todo'); await ev('q.value = "viejo"; q.oninput(); estas.click(); document.querySelector(".rm").click()') // «Borrar estas»: solo lo que se ve
      await until(() => !file().includes('https://viejo.test/') && file().length > 0, '«Borrar estas» borra solo lo filtrado')
      await ev('q.value = ""; q.oninput(), 1')
      // «¿Borrar?» es un diálogo encima de la lista (que sigue a la vista), con el foco en Cancelar; Esc lo cierra a él, no a los ajustes
      await ev('vaciar.click(), 1'); if (!await ev('!!document.querySelector("#cfd .cf") && document.activeElement.textContent === "Cancelar" && document.querySelectorAll(".v").length > 0')) throw new Error('el diálogo de borrar')
      if (process.env.FOTOS) { await wait(400); fs.writeFileSync(path.join(process.env.FOTOS, 'borrar.png'), (await view('historial').webContents.capturePage()).toPNG()) }
      key(view('historial').webContents, 'Escape'); await until(async () => !await ev('!!document.getElementById("cfd")'), 'Esc cierra el diálogo')
      await wait(300); if (!view('historial').getVisible() || !file().length) throw new Error('Esc cerró los ajustes o borró')
      key(view('historial').webContents, 'Escape'); await until(() => !view('historial').getVisible(), 'sin el diálogo, Esc cierra los ajustes'); key(wc(), ',', ['control']); await until(() => view('historial').getVisible(), 'otra vez')
      await ev('vaciar.click(); document.querySelector(".rm").click()')
      await until(async () => !(await urls()).length && !file().length, 'historial vacío')
      await ev('document.querySelector("nav [data-s=general]").click()'); await until(() => view('general')?.getVisible(), 'general') // Ctrl+, abre la última
      key(view('general').webContents, 'Escape'); await until(() => !view('general').getVisible(), 'cerrado con Esc')
    })
    await check('historial de todas las páginas, uno por perfil; no las aisladas; no pisa lo que escribió otro proceso', async () => {
      const { abrir } = require('./src/comun'), A = path.join(dir, 'argonauta'), f = path.join(A, 'localhost', 'historial.json'), fp = path.join(A, 'perfiles', 'conhist', 'config', 'historial.json')
      const leer = a => { try { return JSON.parse(fs.readFileSync(a, 'utf8')) } catch { return [] } }, E = `http://externo.test:${P}`
      const otra = async (u, o) => { const antes = new Set(BaseWindow.getAllWindows()); abrir.open(u, false, o); const w = await until(() => BaseWindow.getAllWindows().find(x => !antes.has(x)), 'ventana'); await until(() => w.contentView.children[1]?.webContents.getTitle() === 'Larga', 'página'); return w }
      const wi = await otra(`${E}/larga`, { iso: true }), wp = await otra(`${L}/larga`, { perfil: 'conhist' })
      await until(() => leer(fp)[0]?.u === `${L}/larga`, 'el del perfil'); if (fs.statSync(fp).mode & 0o077 && process.platform !== 'win32') throw new Error('permisos')
      fs.writeFileSync(f, JSON.stringify([{ u: 'https://otro-proceso.test/', t: 'Otro' }])) // como si lo escribiera otro argonauta
      const we = await otra(`${E.replace('//', '//yo:secreto@')}/larga#parte`, {})
      await until(() => leer(f)[0]?.u === `${E}/larga` && leer(f)[0].t === 'Larga', 'un sitio externo, sin clave ni #')
      if (leer(f)[1]?.u !== 'https://otro-proceso.test/' || leer(f).length !== 2) throw new Error('el principal: ' + JSON.stringify(leer(f))) // ni la aislada ni la del perfil
      for (const w of [wi, wp, we]) { w.close(); await until(() => w.isDestroyed(), 'cerrada') }
    })
    await check('barra de título: ocultar y mostrar botones, con clic derecho o en el editor de Ajustes › Apariencia', async () => {
      const aj = require('./src/ajustes'), T = c => js(title.webContents, c)
      await go(`${L}/dos`, 'Dos')
      try {
        shown = null; await T('inf.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })), 1'); const m = await until(() => shown, 'menú')
        if (m.items.filter(i => i.type === 'checkbox').length !== 15 || !m.items.every(i => i.type !== 'checkbox' || i.checked === (i.label !== 'Título de la página'))) throw new Error('casillas')
        m.items.find(i => i.label === 'Herramientas de desarrollo').click(); await until(() => T('her.hidden && !inf.hidden && !des.hidden'), 'la llave, oculta')
        m.items.find(i => i.label === 'Chat con IA').click(); await until(() => T('ia.hidden'), 'el chat, oculto')
        if (aj.prefs.barra?.her !== false || aj.prefs.ia?.boton !== false) throw new Error('sin guardar')
        shown.items.at(-1).click(); const g = await until(() => view('apariencia')?.getVisible() && view('apariencia'), 'Ajustes › Apariencia'), ev = c => js(g.webContents, c)
        const hay = () => ev('[...document.querySelectorAll("#bar .it")].map(e => e.dataset.k).join() + " / " + [...document.querySelectorAll("#bandeja .it")].map(e => e.dataset.k).join()')
        await until(async () => await hay() === 'nav,rec,ini,inf,uti,pf,blq,mk,bov,ext,des,ajus / her,ia' && await ev('!ordn.hidden && document.querySelectorAll("#fijos .sw").length === 2'), 'la barra y la bandeja')
        if (!await ev('/Herramientas/.test(document.querySelector("#bandeja [data-k=her]").textContent) && !!document.querySelector("#bar [data-k=nav] svg + svg")')) throw new Error('íconos o nombres')
        // que se puedan arrastrar de verdad: Chromium no arrastra un <button>, ni nada con all: unset sin -webkit-user-drag (las pruebas mandan los eventos a mano)
        if (!await ev('[...document.querySelectorAll(".it")].every(e => e.tagName !== "BUTTON" && e.draggable && getComputedStyle(e).webkitUserDrag === "element")')) throw new Error('los botones no se pueden arrastrar')
        for (const k of ['her', 'ia']) { await until(() => ev(`!!document.querySelector("#bandeja [data-k=${k}]")`), k); await ev(`document.querySelector("#bandeja [data-k=${k}]").click(), 1`); await until(() => ev(`!!document.querySelector("#bar [data-k=${k}]")`), k + ' en la barra') }
        await until(() => T('!her.hidden && !ia.hidden'), 'de vuelta, con un clic en la bandeja'); await until(async () => (await hay()).endsWith(' / '), 'la bandeja vacía')
        // a la bandeja: arrastrando, o con Supr
        await ev(`(() => { const a = document.querySelector('#bar [data-k=rec]'), dt = new DataTransfer(), o = { bubbles: true, cancelable: true, dataTransfer: dt }
          a.dispatchEvent(new DragEvent('dragstart', o)); bandeja.dispatchEvent(new DragEvent('dragover', o)); bandeja.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', o)); return 1 })()`)
        await until(() => T('rec.hidden'), 'arrastrado a la bandeja')
        for (const k of ['nav', 'ini', 'inf', 'uti', 'mk', 'des', 'ajus']) { await until(() => ev(`!!document.querySelector('#bar [data-k=${k}]')`), k); await ev(`document.querySelector('#bar [data-k=${k}]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), 1`); await until(() => ev(`!!document.querySelector('#bandeja [data-k=${k}]')`), k + ' oculto') }
        await ev('document.querySelector("#fijos [data-k=mm]").click(), 1')
        await until(() => T('[atras, adelante, rec, ini, inf, uti, mk, des, ajus, mini, maxi].every(e => e.hidden)'), 'todos ocultos')
        await ev('ordn.click(), 1'); await until(() => T('[atras, adelante, rec, ini, inf, her, uti, ia, mk, des, ajus, mini, maxi].every(e => !e.hidden)'), 'la barra de siempre'); if (aj.prefs.barra) throw new Error('quedó guardado')
        key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'cerrado')
      } finally { const { ia } = aj.prefs; aj.save({ barra: undefined, ia: { ...ia, boton: undefined } }); for (const w of require('./src/comun').wins) w.paint() }
      await until(() => T('!ajus.hidden && !ia.hidden'), 'como al principio')
    })
    await check('barra de título: ordenar los botones y pasarlos al otro lado, arrastrando o con el teclado', async () => {
      const aj = require('./src/ajustes'), T = c => js(title.webContents, c), ids = d => T(`[...${d}.children].map(e => e.id).join()`)
      await go(`${L}/dos`, 'Dos'); if (await ids('nav') !== 'atras,adelante,rec,ini,inf,her,uti,ia,pf' || await ids('der') !== 'blq,mk,bov,ext,des,ajus') throw new Error(await ids('nav') + ' ' + await ids('der'))
      try {
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('apariencia'); const g = await until(() => view('apariencia')?.getVisible() && view('apariencia'), 'Apariencia'), ev = c => js(g.webContents, c)
        // suelta a sobre b, a su izquierda (o a su derecha); de la bandeja también
        const suelta = (a, b, der) => ev(`(() => { const f = k => document.querySelector('#bar [data-k=' + k + '], #bandeja [data-k=' + k + ']'), dt = new DataTransfer(), a = f('${a}'), b = f('${b}'), r = b.getBoundingClientRect(), o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: ${der} ? r.right - 2 : r.left + 2, clientY: r.top + 5 }
          a.dispatchEvent(new DragEvent('dragstart', o)); b.dispatchEvent(new DragEvent('dragover', o)); b.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', o)); return 1 })()`)
        await until(() => ev('ordn.hidden && document.querySelectorAll("#bar .it").length === 14'), 'los que se mueven')
        await suelta('uti', 'mk', false); await until(async () => await ids('der') === 'blq,uti,mk,bov,ext,des,ajus', 'a la derecha')
        await until(() => ev('der.children[1]?.dataset.k === "uti"'), 'el editor, al día'); await suelta('ajus', 'nav', false); await until(async () => /^ajus,atras,adelante/.test(await ids('nav')), 'al principio')
        await until(() => ev('izq.firstChild?.dataset.k === "ajus"'), 'el editor, al día')
        const fl = (k, t) => ev(`document.querySelector('#bar [data-k=${k}]').dispatchEvent(new KeyboardEvent('keydown', { key: '${t}', shiftKey: true, bubbles: true, cancelable: true })), 1`)
        await fl('uti', 'ArrowLeft'); await until(async () => /^uti,blq/.test(await ids('der')), 'con el teclado, antes del bloqueador'); await fl('uti', 'ArrowLeft'); await until(async () => /pf,uti$/.test(await ids('nav')), 'con el teclado, al otro lado'); await until(() => ev('document.activeElement.dataset.k === "uti"'), 'el foco lo sigue')
        // de la bandeja a un lugar de la barra
        await ev(`document.querySelector('#bar [data-k=her]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })), 1`); await until(() => T('her.hidden'), 'oculto')
        await until(() => ev('!!document.querySelector("#bandeja [data-k=her]")'), 'en la bandeja'); await suelta('her', 'des', true); await until(async () => await ids('der') === 'blq,mk,bov,ext,des,her' && await T('!her.hidden'), 'de la bandeja a la derecha')
        const c = await T('(() => { const c = [...document.querySelectorAll("#r1 b")].at(-1).getBoundingClientRect(); return c.right <= innerWidth + 1 })()'); if (!c) throw new Error('cerrar quedó afuera')
        const b0 = title.getBounds(); try { title.setBounds({ ...b0, width: 377 }); await until(() => T('innerWidth <= 377'), 'angosta'); const mal = () => T('[...document.querySelectorAll("#r1 .nv, #r1 b")].filter(e => !e.hidden && !e.classList.contains("gu") && (e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().width < 20)).length') // cabe() los pasa al ⋯ con el resize: se espera
          await until(async () => !await mal(), 'botones afuera o aplastados en una ventana angosta') } finally { title.setBounds(b0) }
        if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'apariencia.png'), (await g.webContents.capturePage()).toPNG())
        aj.save({ barraOrden: ['uti', '|', 'nav', 'inventado'] }); for (const w of require('./src/comun').wins) w.paint(); await until(async () => await ids('der') === 'atras,adelante,blq,mk,bov,ext,des,ajus' && await ids('nav') === 'uti,rec,ini,inf,her,ia,pf', 'un orden viejo, sin botones nuevos')
        await ev('ordn.click(), 1'); await until(async () => await ids('nav') === 'atras,adelante,rec,ini,inf,her,uti,ia,pf', 'el de siempre'); if ('barraOrden' in aj.prefs && aj.prefs.barraOrden) throw new Error('guardado'); key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'cerrado')
      } finally { aj.save({ barraOrden: undefined, barra: undefined }); for (const w of require('./src/comun').wins) w.paint() }
    })
    await check('ajustes: el buscador de la barra lateral lleva a la sección y señala la opción; los grupos', async () => {
      [...require('./src/comun').wins].find(w => w.win === win).ajustes('general'); const g = await until(() => view('general')?.getVisible() && view('general'), 'General'), ev = c => js(g.webContents, c)
      if (await ev('[...document.querySelectorAll("#secs h3")].map(h => h.textContent).join()') !== 'Navegador,Tus datos,Desarrollo,Más') throw new Error('grupos')
      await ev('busca.focus(), 1')
      await ev('busca.value = "pdf", busca.oninput(), 1'); await until(() => ev('!res.hidden && /Descargas/.test(res.textContent) && secs.hidden'), 'resultados')
      key(g.webContents, 'Return'); const d = await until(() => view('descargas')?.getVisible() && view('descargas'), 'Descargas')
      await until(() => js(d.webContents, '!!document.querySelector(".resaltado") && /PDF/.test(document.querySelector(".resaltado").textContent) && busca.value === "pdf"'), 'la opción señalada')
      await js(d.webContents, 'busca.value = "peticiones que fallan", busca.oninput(), 1'); await until(() => js(d.webContents, '/Avisos y preguntas/.test(res.textContent)'), 'lo que llega de main')
      await js(d.webContents, 'busca.value = "zzzz", busca.oninput(), 1'); await until(() => js(d.webContents, '/Nada con eso/.test(res.textContent)'), 'sin resultados')
      await js(d.webContents, 'busca.value = "", busca.oninput(), 1'); if (!await js(d.webContents, '!secs.hidden && res.hidden')) throw new Error('las secciones, de vuelta')
      key(d.webContents, 'Escape'); await until(() => !d.getVisible(), 'cerrado')
    })
    await check('modo zen o clásico en Ajustes › Apariencia; cambiar algo a mano lo vuelve personalizado; el recorrido desde Acerca de', async () => {
      const aj = require('./src/ajustes'), [yo] = require('./src/comun').wins, { dialog } = require('electron'), caja = dialog.showMessageBox; let reini = 0
      dialog.showMessageBox = async (w, o) => { if (/se ven así al reiniciar/.test(o.message)) reini++; return { response: 0 } } // «Después»
      try {
        yo.ajustes('apariencia'); const sec = await until(() => view('apariencia')?.getVisible() && view('apariencia'), 'Apariencia'), ev = c => js(sec.webContents, c)
        const sel = () => ev('modos.querySelector(".on")?.dataset.v + (modos.lastChild.hidden ? "" : "+custom")')
        await until(async () => await sel() === 'zen', 'zen por defecto')
        await ev('modos.querySelector("[data-v=clasico]").click(), 1'); await until(async () => aj.prefs.pestanas === true && await sel() === 'clasico', 'clásico')
        await until(() => reini === 1, 'ofrece reiniciar (la ventana abierta no tiene pestañas)')
        await ev('document.querySelector("#on [data-v=\'\']").click(), 1'); await until(async () => aj.prefs.pestanas === false && await sel() === 'zen', 'sin pestañas: zen')
        require('./src/barra').poner('uti', false); yo.ajustes('apariencia'); await until(async () => await sel() === 'custom+custom', 'un botón oculto: personalizado')
        await ev('modos.querySelector("[data-v=zen]").click(), 1'); await wait(300); if (aj.prefs.barra?.uti !== false || !await ev('modos.querySelector("[data-v=zen]").classList.contains("conf")')) throw new Error('reemplazó sin confirmar')
        await ev('modos.querySelector("[data-v=zen]").click(), 1'); await until(async () => !aj.prefs.barra && await sel() === 'zen', 'el segundo clic: la barra de siempre')
        yo.ajustes('acerca'); const ac = await until(() => view('acerca')?.getVisible() && view('acerca'), 'Acerca de')
        await js(ac.webContents, 'tour.click(), 1'); const b = await until(() => view('bienvenida')?.getVisible() && view('bienvenida'), 'el recorrido'); key(b.webContents, 'Escape'); await until(() => !b.getVisible(), 'cerrado')
      } finally { dialog.showMessageBox = caja; aj.save({ pestanas: undefined, barra: undefined }); const g = win.contentView.children.filter(v => v.getVisible() && require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop())); for (const v of g) key(v.webContents, 'Escape') }
    })
    await check('barra de título: piezas de «Más botones» (comandos, separadores, espacios) y cómo se ve (tamaño, lado de la ventana, URL, nombres)', async () => {
      const aj = require('./src/ajustes'), T = c => js(title.webContents, c)
      await go(`${L}/dos`, 'Dos')
      try {
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('apariencia'); const g = await until(() => view('apariencia')?.getVisible() && view('apariencia'), 'Apariencia'), ev = c => js(g.webContents, c)
        await until(() => ev('document.querySelectorAll("#otros .it").length > 40 && /Separador/.test(otros.textContent)'), 'Más botones')
        await ev('busm.value = "acercar", busm.oninput(), 1'); await until(() => ev('[...document.querySelectorAll("#otros .it")].map(e => e.dataset.k).join() === "cmd:acercar"'), 'el buscador')
        await ev('document.querySelector("#otros [data-k=\\"cmd:acercar\\"]").click(), 1'); await until(() => aj.prefs.barraOrden?.includes('cmd:acercar') && T('!!document.querySelector("#nav [data-k=\\"cmd:acercar\\"] svg")'), 'el comando, en la barra')
        if (aj.prefs.barraOrden.indexOf('cmd:acercar') !== aj.prefs.barraOrden.indexOf('|') - 1) throw new Error('no fue al final de la izquierda')
        const z = wc().getZoomLevel(); await T('document.querySelector("[data-k=\\"cmd:acercar\\"]").click(), 1'); await until(() => wc().getZoomLevel() > z, 'el comando funciona'); wc().setZoomLevel(z)
        // un separador arrastrado delante de recargar, y un espacio con un clic
        await ev('busm.value = "", busm.oninput(), 1'); await ev(`(() => { const a = document.querySelector('#otros [data-k=sep]'), b = document.querySelector('#bar [data-k=rec]'), dt = new DataTransfer(), r = b.getBoundingClientRect(), o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 2, clientY: r.top + 5 }
          a.dispatchEvent(new DragEvent('dragstart', o)); b.dispatchEvent(new DragEvent('dragover', o)); b.dispatchEvent(new DragEvent('drop', o)); a.dispatchEvent(new DragEvent('dragend', o)); return 1 })()`)
        await until(() => aj.prefs.barraOrden?.[aj.prefs.barraOrden.indexOf('rec') - 1] === 'sep:1' && T('rec.previousElementSibling?.className === "sep"'), 'el separador')
        await until(() => ev('!!document.querySelector("#otros [data-k=esp]")'), 'espacio'); await ev('document.querySelector("#otros [data-k=esp]").click(), 1'); await until(() => aj.prefs.barraOrden?.includes('esp:1') && T('!!document.querySelector("#nav .esp")'), 'el espacio')
        // Supr quita una pieza (no la oculta)
        await until(() => ev('!!document.querySelector("#bar [data-k=\\"cmd:acercar\\"]")'), 'en la muestra'); await ev('document.querySelector("#bar [data-k=\\"cmd:acercar\\"]").dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true })), 1')
        await until(() => !aj.prefs.barraOrden.includes('cmd:acercar') && T('!document.querySelector("[data-k=\\"cmd:acercar\\"]")'), 'quitado')
        // cómo se ve
        const seg = (e, v) => ev(`document.querySelector('#opc [data-e=${e}] [data-v=${v}]').click(), 1`), pag = () => win.contentView.children[1].getBounds().y
        await seg('tam', 'grande'); await until(() => title.getBounds().height === 44 && pag() >= 44 && T('getComputedStyle(r1).height === "44px"'), 'grande: 44 px, y la página debajo')
        await seg('tam', 'compacta'); await until(() => title.getBounds().height === 32 && pag() === 32, 'compacta: 32 px')
        await seg('ventana', 'izq'); await until(() => T('r1.firstElementChild.id === "cerr" && r1.children[1].id === "mini"'), 'los de la ventana, a la izquierda'); await until(() => ev('bar.firstElementChild.id === "mmv"'), 'también en la muestra')
        await seg('url', 'ajustada'); await until(() => T('document.body.classList.contains("uaj") && t.getBoundingClientRect().width > 100'), 'la URL, ajustada al texto')
        // a medida: arrastrando el borde de la URL en la muestra, en % de la barra (también en la de verdad)
        await ev(`(() => { const r = medio.getBoundingClientRect(), x = r.left + bar.clientWidth * .3, o = { bubbles: true, pointerId: 1 }
          asa.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: r.right })); asa.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: x })); asa.dispatchEvent(new PointerEvent('pointerup', { ...o, clientX: x })); return 1 })()`)
        await until(() => aj.prefs.barraEstilo?.url === 'medida' && aj.prefs.barraEstilo.ancho > 15 && aj.prefs.barraEstilo.ancho < 40, 'el ancho, guardado')
        await until(() => T('document.body.classList.contains("umed") && Math.abs(t.getBoundingClientRect().width / r1.clientWidth * 100 - ' + aj.prefs.barraEstilo.ancho + ') < 3'), 'la URL de verdad, con ese ancho')
        await ev('asa.ondblclick(), 1'); await until(() => !aj.prefs.barraEstilo?.url && T('!document.body.classList.contains("umed")'), 'doble clic: que ocupe lo libre')
        if (await ev('document.querySelector("#bar .pf").getBoundingClientRect().height') > 30) throw new Error('la pastilla del perfil, en dos líneas')
        await seg('nombres', 'todos'); await until(() => T('rec.classList.contains("nom") && /Recargar/.test(rec.textContent) && des.lastElementChild.tagName === "I"'), 'los nombres')
        await seg('nombres', 'algunos'); await until(() => T('!rec.classList.contains("nom")') , 'algunos, ninguno todavía')
        await ev('document.querySelector("#bar [data-k=ia]").click(), 1'); await until(() => aj.prefs.barraEstilo?.con?.includes('ia') && T('ia.classList.contains("nom") && !rec.classList.contains("nom")'), 'el nombre de uno, con un clic')
        if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'barra-libre.png'), (await title.webContents.capturePage()).toPNG())
        await ev('ordn.click(), 1'); await until(() => !aj.prefs.barraEstilo && !aj.prefs.barraOrden && title.getBounds().height === 38 && T('r1.lastElementChild.previousElementSibling.id === "cerr" && !document.querySelector(".sep, .esp, .nom")'), 'la barra de siempre')
        key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'cerrado')
      } finally { aj.save({ barraOrden: undefined, barra: undefined, barraEstilo: undefined }); for (const w of require('./src/comun').wins) w.paint() }
    })
    // antes de la de CORS, que deja la ventana en la sesión temporal: ahí la lista no se guarda
    await check('descargas: pregunta dónde (o no), lista con Ctrl+J, reportes en otra ventana, carpeta por sitio, PDF y errores', async () => {
      const { dialog, shell } = require('electron'), D = require('./src/descargas'), aj = require('./src/ajustes'), real = { s: dialog.showSaveDialog, o: dialog.showOpenDialog, m: dialog.showMessageBox, a: shell.openPath, f: shell.showItemInFolder }
      const pidio = [], abierto = [], mostrado = [], A = path.join(dir, 'elegida'), B = path.join(dir, 'sitio'), S = path.join(dir, 'Descargas'); for (const d of [A, B]) fs.mkdirSync(d, { recursive: true })
      let responde = o => ({ canceled: false, filePath: path.join(A, 'mio.xlsx') })
      dialog.showSaveDialog = async (w, o) => { pidio.push(o.defaultPath); return responde(o) }; dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [B] })
      shell.openPath = async f => { abierto.push(f); return '' }; shell.showItemInFolder = f => { mostrado.push(f) }
      const hay = f => until(() => fs.existsSync(f), 'archivo ' + path.basename(f)), parciales = d => fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.parcial')) : []
      const clic = id => js(wc(), `${id}.click(), 1`), una = () => until(() => BaseWindow.getAllWindows().length === 1, 'una sola ventana')
      const l = () => view('lista-descargas'), ev = c => js(l().webContents, c), filas = () => ev('[...document.querySelectorAll(".f")].map(f => f.classList[1] + ":" + f.querySelector(".n").textContent).join("|")')
      const boton = (i, op) => ev(`document.querySelectorAll(".f")[${i}].querySelector("[data-op=${op}]").click(), 1`)
      const toast = async n => { await until(async () => (await avisos()).includes(n), 'aviso de ' + n); return view('toast').webContents }
      try {
        await go(`${L}/baja`, 'Baja') // sin descargas se ve, y repintar la barra no le enciende el punto
        const yo = [...require('./src/comun').wins].find(w => w.win === win)
        for (let i = 0; i < 3; i++) { yo.paint(); if (await js(title.webContents, 'des.hidden || des.classList.contains("nueva")')) throw new Error('el botón se ve siempre, sin punto') }
        // pregunta, con el nombre del servidor; el aviso abre el archivo
        await clic('x'); await hay(path.join(A, 'mio.xlsx')); if (pidio[0] !== path.join(S, 'ventas.xlsx')) throw new Error('propuso ' + pidio[0])
        if (fs.statSync(path.join(A, 'mio.xlsx')).size !== 5000) throw new Error('incompleto')
        const tw = await toast('Descargado: mio.xlsx'); await js(tw, '[...document.querySelectorAll(".c")].find(c => c.textContent.includes("mio.xlsx")).querySelectorAll("button").forEach(b => b.textContent === "Mostrar en la carpeta" && b.click()), 1'); await until(() => mostrado[0] === path.join(A, 'mio.xlsx'), 'mostrar desde el aviso')
        await until(() => js(title.webContents, '!des.hidden && des.classList.contains("nueva")'), 'el botón, con su punto')
        // cancelar el diálogo: no queda nada
        responde = () => ({ canceled: true }); await clic('x'); await until(() => pidio.length === 2 && D.activas().length === 0, 'segundo diálogo'); await until(() => !parciales(S).length && !parciales(A).length, 'sin parcial')
        if (pidio[1] !== path.join(A, 'ventas.xlsx')) throw new Error('no propone la última carpeta: ' + pidio[1])
        key(wc(), 'J', ['control']); await until(() => l()?.getVisible(), 'lista con Ctrl+J'); await until(async () => await filas() === 'ok:mio.xlsx', 'una en la lista')
        await boton(0, 'abrir'); await until(() => abierto[0] === path.join(A, 'mio.xlsx'), 'abrir desde la lista')
        // «no preguntar» desde la lista: directo a Descargas, sin pisar
        await ev('preg.click(), 1'); await until(() => aj.prefs.descargas.preguntar === false, 'guardado: no preguntar'); key(l().webContents, 'Escape'); await until(() => !l().getVisible(), 'Esc la cierra')
        await clic('x'); await hay(path.join(S, 'ventas.xlsx')); await clic('b'); await hay(path.join(S, 'ventas (1).xlsx')); await una() // target=_blank: su ventana se cierra
        if (pidio.length !== 2) throw new Error('preguntó igual')
        await js(wc(), 'f.submit(), 1'); await hay(path.join(S, 'jasper.pdf')); await una() // el reporte por POST
        // lenta, en otra ventana que se cierra: sigue bajando; pausar, seguir y terminar
        await clic('l'); await until(() => lentas.length === 1 && D.activas().length === 1, 'bajando'); await una(); await wait(300)
        key(wc(), 'J', ['control']); await until(async () => (await filas()).startsWith('baja:lenta.zip|ok:jasper.pdf|ok:ventas (1).xlsx'), 'la lista mientras baja')
        if (await ev('!!document.querySelectorAll(".f")[1].querySelector("[data-op=repetir]")') || !await ev('!!document.querySelectorAll(".f")[2].querySelector("[data-op=repetir]")')) throw new Error('repetir: solo lo que no vino de un POST')
        await until(() => js(title.webContents, 'des.classList.contains("va") && des.title.includes("33 %")'), 'avance en la barra')
        await boton(0, 'pausar'); await until(async () => (await filas()).startsWith('pausa:'), 'en pausa'); await boton(0, 'seguir'); await until(async () => (await filas()).startsWith('baja:'), 'sigue')
        // cerrar la última ventana con algo bajando: pregunta; «seguir» no la cierra
        let preg = 0; dialog.showMessageBox = async () => { preg++; return { response: 0 } }; win.close(); await until(() => preg === 1, 'pregunta al cerrar'); if (win.isDestroyed()) throw new Error('se cerró')
        lentas[0].end('y'.repeat(200000)); await hay(path.join(S, 'lenta.zip')); if (fs.statSync(path.join(S, 'lenta.zip')).size !== 300000) throw new Error('lenta incompleta')
        await until(async () => (await filas()).startsWith('ok:lenta.zip'), 'terminada en la lista')
        // volver a descargar, y el alfiler: lo de este sitio va a esa carpeta, también si pregunta
        await boton(2, 'repetir'); await hay(path.join(S, 'ventas (2).xlsx')); await until(async () => (await filas()).startsWith('ok:ventas (2).xlsx'), 'repetida')
        // terminadas: un solo botón, ⋯, con las acciones por su nombre; un clic fuera cierra solo el menú
        const vistos = () => ev('[...document.querySelectorAll(".f")[0].querySelectorAll(".a button")].filter(b => b.getClientRects().length).map(b => b.textContent || b.title).join("|")')
        if (await vistos() !== 'Más acciones') throw new Error('a la vista: ' + await vistos())
        await boton(0, 'menu'); if (!/^Más acciones\|Mostrar en la carpeta\|Copiar la ruta\|Guardar siempre aquí lo de localhost:\d+\|.*Quitar de la lista$/.test(await vistos())) throw new Error('menú: ' + await vistos())
        if (!await ev('(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight)(document.querySelector(".m.si").getBoundingClientRect())')) throw new Error('el menú se sale')
        await ev('document.body.click(), 1'); if (await vistos() !== 'Más acciones' || !l().getVisible()) throw new Error('el clic fuera')
        await boton(0, 'fijar'); await until(() => aj.prefs.descargas.sitios[`localhost:${P}`] === S, 'carpeta del sitio'); await ev('preg.click(), 1'); await until(() => aj.prefs.descargas.preguntar === true, 'vuelve a preguntar')
        key(l().webContents, 'Escape'); await clic('s'); await hay(path.join(S, 'programa.sh')); if (pidio.length !== 2) throw new Error('preguntó en un sitio con carpeta')
        if (await js(await toast('Descargado: programa.sh'), '[...document.querySelectorAll(".c")].find(c => c.textContent.includes("programa.sh")).querySelectorAll("button").length') !== 1) throw new Error('ofrece abrir un programa')
        // se corta: queda como fallida (o para seguir), sin parcial a medias con su nombre
        await clic('r'); key(wc(), 'J', ['control']); await until(async () => /^(falla|corte):rota\.zip/.test(await filas()), 'la cortada')
        if (await ev('!!document.querySelector(".f [data-op=cancelar]")')) await boton(0, 'cancelar'); await until(() => !D.activas().length && !parciales(S).length, 'sin parciales'); if (fs.existsSync(path.join(S, 'rota.zip'))) throw new Error('quedó la rota')
        // se borró por fuera
        fs.rmSync(path.join(S, 'programa.sh')); key(l().webContents, 'Escape'); key(wc(), 'J', ['control']); await until(() => ev('/Ya no está/.test(document.querySelectorAll(".f")[1].textContent)'), '«ya no está»')
        await until(() => { const g = JSON.parse(fs.readFileSync(D.archivo(''), 'utf8')); return g.length >= 6 && !g.some(d => 'parcial' in d) }, 'guardadas en el perfil de localhost')
        // los ajustes: carpeta, sitios y PDF directo
        await ev('aj.click(), 1'); const sec = await until(() => view('descargas')?.getVisible() && view('descargas'), 'Ajustes › Descargas'), es = c => js(sec.webContents, c)
        await until(async () => (await es('sitios.textContent')).includes(`localhost:${P}`), 'el sitio en los ajustes'); await es('document.querySelector("#sitios .s button:last-child").click(), 1'); await until(() => !Object.keys(aj.prefs.descargas.sitios).length, 'quitado')
        await es('cambiar.click(), 1'); await until(() => aj.prefs.descargas.carpeta === B, 'otra carpeta'); await es('document.querySelector("#preg [data-v=\\"\\"]").click(), 1'); await es('document.querySelector("#pdf [data-v=\\"1\\"]").click(), 1')
        await until(() => aj.prefs.descargas.pdf === 'descargar' && aj.prefs.descargas.preguntar === false, 'directo, también los PDF'); key(sec.webContents, 'Escape')
        await clic('g'); await hay(path.join(B, 'reporte.pdf')); if (wc().getTitle() !== 'Baja') throw new Error('se fue de la página')
        key(wc(), 'J', ['control']); await until(() => l().getVisible(), 'lista'); await ev('vaciar.click(), 1'); await until(() => js(title.webContents, '!des.hidden && !des.classList.contains("nueva")'), 'vacía: el botón sigue, sin punto'); if (!fs.existsSync(path.join(B, 'reporte.pdf'))) throw new Error('borró el archivo')
        key(l().webContents, 'Escape')
      } finally { dialog.showSaveDialog = real.s; dialog.showOpenDialog = real.o; dialog.showMessageBox = real.m; shell.openPath = real.a; shell.showItemInFolder = real.f; for (const r of lentas) r.destroy(); aj.save({ descargas: undefined }) }
    })
    await check('ventana en blanco: la barra no se cierra (Esc la vacía) y vuelve tras los ajustes; Ctrl+Tab cambia de ventana', async () => {
      await go(`${L}/dos`, 'Dos'); key(wc(), 'N', ['control'])
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'ventana en blanco')
      const bar = await until(() => view('barra', w2), 'barra'), bj = c => bar.webContents.executeJavaScript(c)
      await until(() => bar.getVisible(), 'barra visible')
      await until(() => bj('document.body.classList.contains("inicio")'), 'modo inicio')
      bar.webContents.insertText('algo'); await until(async () => await bj('i.value') === 'algo', 'escrito')
      key(bar.webContents, 'Escape'); await until(async () => await bj('i.value') === '', 'Esc la vacía')
      await bj('console.log("arg:bar")'); await wait(300) // clic fuera
      if (!bar.getVisible()) throw new Error('Esc o el clic fuera cerraron la barra')
      key(bar.webContents, ',', ['control']); await until(() => view('general', w2)?.getVisible() || [...w2.contentView.children].some(v => v.getVisible() && require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop())), 'ajustes')
      if (bar.getVisible()) throw new Error('la barra quedó encima de los ajustes')
      const sec = [...w2.contentView.children].find(v => v.getVisible() && require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop()))
      key(sec.webContents, 'Escape'); await until(() => bar.getVisible(), 'la barra vuelve al cerrar los ajustes')
      // la paleta ofrece ir a la otra ventana, y al cerrarla vuelve la barra
      key(bar.webContents, 'P', ['control', 'shift']); const pal = await until(() => view('paleta', w2)?.getVisible() && view('paleta', w2), 'paleta')
      await until(async () => await pal.webContents.executeJavaScript('shown[0]?.n + " " + shown[0]?.k') === 'Ir a: 1 · Dos Ctrl+1', '«Ir a: 1 · Dos» primero, con su atajo')
      key(pal.webContents, 'Escape'); await until(() => !pal.getVisible() && bar.getVisible(), 'la barra vuelve al cerrar la paleta')
      // números: con dos ventanas, cada una el suyo (en la barra y en el título del sistema); Ctrl+5 no tiene a dónde ir
      const nu = w => w.contentView.children[0].webContents.executeJavaScript('nu.hidden ? "" : nu.textContent')
      await until(async () => await nu(win) === '1' && await nu(w2) === '2', 'números 1 y 2 en las barras')
      if (win.getTitle() !== '1 · Dos' || w2.getTitle() !== '2 · argonauta') throw new Error(`títulos: «${win.getTitle()}», «${w2.getTitle()}»`)
      key(bar.webContents, '5', ['control']); await until(async () => (await avisos(w2)).includes('No hay ventana 5'), 'aviso de Ctrl+5')
      // Ctrl+Tab: el visor (grid por uso reciente) con la otra ventana elegida; si se deja presionado aparece y se queda al soltar Ctrl; Enter va a ella
      key(bar.webContents, 'Tab', ['control'])
      const sw = await until(() => view('cambiar', w2)?.getVisible() && view('cambiar', w2), 'visor de ventanas')
      const cards = () => js(sw.webContents, '[...document.querySelectorAll(".c")].map(c => (c.classList.contains("sel") ? "*" : "") + c.querySelector(".n").textContent + ":" + c.querySelector(".t").textContent).join("|")')
      await until(async () => await cards() === '2:Ventana en blanco|*1:Dos', `tarjetas (hay «${await cards()}»)`)
      key(sw.webContents, 'Tab', ['control']); await until(async () => await cards() === '*2:Ventana en blanco|1:Dos', 'Tab vuelve a la primera')
      key(sw.webContents, 'Escape'); await until(() => !sw.getVisible() && bar.getVisible(), 'Esc lo cierra y vuelve la barra')
      key(bar.webContents, 'Tab', ['control']); await until(() => sw.getVisible(), 'otra vez')
      await until(async () => (await cards()).includes('*1:Dos'), 'la otra, elegida')
      const suelta = () => sw.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Control' })
      const V = require('./src/cambiar').T, visto = () => until(() => js(sw.webContents, 'document.body.classList.contains("on")'), 'el grid aparece al dejarlo presionado')
      await visto(); sw.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab', modifiers: ['control', 'isAutoRepeat'] }); await wait(150); if (!(await cards()).includes('*1:')) throw new Error('la tecla mantenida avanzó')
      if (!await js(sw.webContents, '/Suelta Ctrl para ir/.test(pie.textContent) && pie.getBoundingClientRect().bottom <= innerHeight')) throw new Error('sin el mensaje de cómo salir')
      key(sw.webContents, 'Tab', ['control']); await until(async () => (await cards()).includes('*2:'), 'Tab avanza'); suelta(); await until(() => !sw.getVisible() && bar.getVisible(), 'soltar Ctrl va a la elegida (esta misma)')
      // las flechas, por el grid: tres tarjetas en dos columnas
      const aqui = async () => { w2.focus(); await until(() => w2.isFocused(), 'foco').catch(() => {}); await wait(100) } // sin el foco, el visor se cierra (algún entorno no lo da)
      const antes = new Set(BaseWindow.getAllWindows()), tam = w2.getContentSize(); key(bar.webContents, 'N', ['control']); const w3 = await until(() => BaseWindow.getAllWindows().find(w => !antes.has(w)), 'tercera')
      await until(() => view('barra', w3)?.getVisible(), 'la tercera, lista'); w2.setContentSize(620, 700); await aqui(); key(bar.webContents, 'Tab', ['control']); await until(() => sw.getVisible(), 'con tres')
      await until(() => js(sw.webContents, 'items.length === 3 && items[0].offsetTop === items[1].offsetTop && items[2].offsetTop > items[1].offsetTop'), 'dos columnas'); await visto()
      const elegida = () => js(sw.webContents, 'items.findIndex(c => c.classList.contains("sel"))'), flecha = async (k, n) => { key(sw.webContents, k, ['control']); await until(async () => await elegida() === n, `${k} → ${n} (está en ${await elegida()})`) }
      await until(async () => await elegida() === 1, 'la anterior, elegida')
      await flecha('Left', 0); await flecha('Down', 2); await flecha('Up', 0); await flecha('Right', 1); await flecha('Down', 2); await flecha('Right', 0)
      key(sw.webContents, 'Up'); await wait(150); if (await elegida() !== 0) throw new Error('↑ en la primera fila la movió')
      key(sw.webContents, 'Escape'); w3.close(); await until(() => w3.isDestroyed(), 'tercera cerrada'); w2.setContentSize(...tam); await aqui()
      key(bar.webContents, 'Tab', ['control']); await until(() => sw.getVisible(), 'abierto para ir'); await until(async () => (await cards()).includes('*1:Dos'), 'la otra, elegida otra vez')
      await visto(); suelta(); await until(() => !sw.getVisible(), 'soltar Ctrl va y lo cierra')
      // un toque rápido: soltar Ctrl antes de que aparezca va a la anterior
      const { wins } = require('./src/comun'), me2 = [...wins].find(w => w.n === 2); V.ESPERA = 10000; await aqui(); me2.used = Date.now(); await wait(5)
      try { key(bar.webContents, 'Tab', ['control']); await until(() => sw.getVisible(), 'toque'); if (await js(sw.webContents, 'document.body.classList.contains("on")')) throw new Error('se vio en un toque rápido'); suelta(); await until(() => !sw.getVisible(), 'soltar enseguida va a la anterior') } finally { V.ESPERA = 250 }
      const used = [...require('./src/comun').wins].sort((a, b) => b.used - a.used).map(w => w.n).join()
      if (used !== '1,2') throw new Error(`la elegida no pasó a ser la más reciente: ${used}`)
      const focused = BaseWindow.getFocusedWindow?.() // si el entorno da el foco (sin gestor de ventanas puede no hacerlo)
      if (focused && focused !== win && focused !== w2) throw new Error('el foco fue a otra ventana')
      // ir y volver: el foco queda en lo de adentro (no en la barra de título ni en el visor oculto), para otro Ctrl+Tab
      const foco = w => w.contentView.children.find(v => v.webContents.isFocused())
      if (process.platform === 'linux') for (const [w, v] of [[win, () => win.contentView.children[1]], [w2, () => bar], [win, () => win.contentView.children[1]]]) {
        w.focus(); if (!await until(() => w.isFocused(), 'foco').catch(() => 0)) { console.log('  (el escritorio no le da el foco a la ventana: esa parte no se comprobó)'); break }
        await until(() => foco(w) === v(), `el foco al volver a la ventana (está en «${foco(w)?.webContents.getURL().slice(-20)}»)`)
        const luz = x => js(x.contentView.children[0].webContents, 'document.body.classList.contains("foco")'), otra = w === win ? w2 : win
        await until(async () => await luz(w) && !await luz(otra), 'el número encendido solo en la que tiene el foco')
      }
      w2.focus(); await wait(200)
      bar.webContents.insertText(`${L}/`); await until(async () => (await bj('i.value')).startsWith(`${L}/`), 'escrita')
      await wait(100); key(bar.webContents, 'Delete') // sin lo que completó el historial
      await until(async () => await bj('i.value') === `${L}/`, 'sin completar'); key(bar.webContents, 'Return')
      const wc2 = await until(() => w2.contentView.children[1]?.webContents?.getTitle() === 'Inicio' && w2.contentView.children[1].webContents, 'navegó')
      await until(() => !bar.getVisible(), 'al navegar, la barra se va')
      key(wc2, 'W', ['control']); await until(() => w2.isDestroyed(), 'cerrada')
      await until(async () => await nu(win) === '' && win.getTitle() === 'Dos', 'con una sola ventana, sin número')
    })
    await check('título: sin <title>, vacío en la barra y la URL en el del sistema; la ventana en blanco, «argonauta» solo en el del sistema', async () => {
      const ti = (w = win) => w.contentView.children[0].webContents.executeJavaScript('ti.textContent')
      await go(`${L}/dos`, 'Dos'); await until(async () => await ti() === 'Dos', 'título «Dos»')
      wc().loadURL(`${L}/sintitulo`).catch(() => {})
      await until(async () => await ti() === '' && win.getTitle() === `localhost:${P}/sintitulo`, `sin título (hay «${await ti()}», «${win.getTitle()}»)`)
      key(wc(), 'N', ['control'])
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'ventana en blanco')
      await until(async () => await ti(w2) === '' && w2.getTitle() === '2 · argonauta', 'la ventana en blanco: sin título en la barra, «argonauta» en el del sistema')
      w2.close(); await until(() => w2.isDestroyed(), 'cerrada')
    })
    await check('estado HTTP 4xx/5xx del documento en la barra', async () => {
      await go(`${L}/500`, 'Falla'); await has('500')
      await go(`${L}/dos`, 'Dos'); await hasnt('500')
    })
    await check('Ctrl+Shift+E copia la URL de red', async () => {
      const ip = Object.values(os.networkInterfaces()).flat().find(a => a.family === 'IPv4' && !a.internal)
      if (!ip) return console.log('  (sin red local: se omite)')
      await go(`${L}/dos`, 'Dos') // la suya: no la que dejó la prueba anterior (sola, o en otro orden, fallaba)
      const before = await clipboard.readText(); shift('E')
      await until(async () => /Copiada: http:\/\/[\d.]+:\d+\/dos · escanéala con el celular$/m.test(await avisos()), 'aviso sin advertencia').catch(async e => { throw new Error(e.message + ': ' + (await avisos()).slice(-300)) })
      if (!await js(view('toast').webContents, '!!document.querySelector(".c.img .im img")?.src.startsWith("data:image/svg+xml")')) throw new Error('sin el QR')
      const got = await clipboard.readText(); clipboard.writeText(before)
      if (!new RegExp(`^http://[\\d.]+:${P}/dos$`).test(got)) throw new Error(`portapapeles: ${got}`)
    })
    await check('se recuerda el tamaño de la última ventana cerrada', async () => {
      key(wc(), 'N', ['control'])
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'ventana nueva')
      w2.setBounds({ width: 900, height: 600 }); await until(() => w2.getBounds().width === 900, 'redimensionada')
      key((await until(() => view('barra', w2), 'barra')).webContents, 'W', ['control']); await until(() => w2.isDestroyed(), 'cerrada')
      const pr = JSON.parse(fs.readFileSync(path.join(dir, 'argonauta', 'ajustes.json'), 'utf8'))
      if (pr.ventana?.width !== 900 || pr.ventana?.height !== 600) throw new Error(`ajustes: ${JSON.stringify(pr.ventana)}`)
      key(wc(), 'N', ['control'])
      const w3 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'otra ventana')
      const b = w3.getBounds(); w3.close()
      if (b.width !== 900 || b.height !== 600) throw new Error(`abrió con ${b.width}×${b.height}`)
      // maximizada: la siguiente abre maximizada (en Windows, maximizar antes de crear la página la rompía).
      // Sin gestor de ventanas (Xvfb) puede no maximizarse: entonces solo se comprueba que abra
      const fails0 = fails; key(wc(), 'N', ['control'])
      const w4 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'ventana a maximizar')
      w4.maximize(); await wait(500); const maxed = w4.isMaximized(); w4.close(); await until(() => w4.isDestroyed(), 'cerrada')
      key(wc(), 'N', ['control'])
      const w5 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'ventana tras una maximizada')
      await until(() => w5.contentView.children[1]?.webContents, 'con página')
      if (maxed) await until(() => w5.isMaximized(), 'abre maximizada')
      await wait(300); w5.close(); await until(() => w5.isDestroyed(), 'cerrada')
      if (fails !== fails0) throw new Error('excepción al abrir tras una ventana maximizada')
      const pr2 = JSON.parse(fs.readFileSync(path.join(dir, 'argonauta', 'ajustes.json'), 'utf8')); delete pr2.ventana
      fs.writeFileSync(path.join(dir, 'argonauta', 'ajustes.json'), JSON.stringify(pr2)); require('./src/ajustes').prefs.ventana = undefined
    })
    await check('errores de consola: se cuentan en la barra y se reinician al navegar', async () => {
      await go(`${L}/errores`, 'Errores'); await has('● 3')
      // el clic muestra la lista (Problemas › Errores): la excepción con su stack y los console.error
      await js(title.webContents, '[...k.children].find(c => c.textContent.startsWith("●")).click(), 1'); await until(() => view('detalle')?.getVisible(), 'lista de errores')
      const d = view('detalle').webContents
      await until(async () => (await js(d, 'document.querySelector("#tabs .on").dataset.tab')) === 'errores', 'pestaña de errores')
      const items = await js(d, '[...document.querySelectorAll("#l .p")].map(p => p.innerText.replace(/\\n/g, " ")).join(" | ")')
      if (!/excepción Uncaught Error: c/.test(items) || !/console\.error a hace/.test(items)) throw new Error(items)
      await js(d, '[...document.querySelectorAll("#l .p")].find(p => p.textContent.includes("Uncaught")).click(), 1')
      if (!/Error: c\n\s+at /.test(await js(d, 'b.textContent'))) throw new Error('sin el stack: ' + await js(d, 'b.textContent'))
      // Ctrl+Alt+R: el reporte, con el error, las peticiones (como curl, sin secretos), la captura y el .md
      key(d, 'Escape'); await until(() => !view('detalle').getVisible(), 'lista cerrada')
      await js(wc(), 'fetch("/api/falla", { method: "POST", headers: { Authorization: "Bearer secreto1", "Content-Type": "application/json" }, body: JSON.stringify({ usuario: "ana", password: "secreto2" }) }), 1'); await wait(800)
      await clipboard.writeText('-') // el portapapeles sobrevive entre corridas: que no valga el reporte de la anterior
      key(wc(), 'R', ['control', 'alt']); await until(async () => /^# Reporte: Errores/.test(await clipboard.readText()), 'reporte en el portapapeles')
      const rep = await clipboard.readText()
      for (const re of [/## Errores de la consola \(4\)/, /Uncaught Error: c/, /### 1\. a\n\nconsole\.error · `http:[^`]+`\n\n```text\na\n {4}at /, /red · `http:\/\/localhost:\d+\/api\/falla`/, /## Peticiones que fallaron \(1\)/, /curl -X POST/, /Authorization: <oculto>/, /"usuario":"ana"/, /"error":"boom"/, /## Información de la página/, /Captura:.*reporte-.*\.png/])
        if (!re.test(rep)) throw new Error(`falta ${re}`)
      if (/secreto/.test(rep)) throw new Error('el reporte lleva secretos')
      const shots = fs.readdirSync(path.join(dir, 'argonauta')).filter(f => /^reporte-.*\.(png|md)$/.test(f))
      if (shots.length !== 2) throw new Error("sin la captura o el .md: " + shots + " · " + fs.readdirSync(path.join(dir, "argonauta")) + " · " + (rep.match(/Captura:.*/) || [""])[0])
      await go(`${L}/dos`, 'Dos'); await hasnt('●')
    })
    await check('información de la página: revisión rápida de accesibilidad', async () => {
      await go(`${L}/a11y`, 'Accesible'); key(wc(), 'I', ['control', 'alt']); await until(() => view('info')?.getVisible(), 'panel')
      await until(async () => /Accesibilidad/i.test(await js(view('info').webContents, 'c.innerText')), 'sección de accesibilidad')
      const t = await js(view('info').webContents, 'c.innerText')
      for (const re of [/Imágenes sin alt\s+1\b/, /Campos sin etiqueta\s+1\b/, /Botones o enlaces sin texto\s+1\b/, /Encabezados \(h1…h6\)\s+1 h1 · 1 salto de nivel/, /Idioma \(lang\)\s+falta/])
        if (!re.test(t)) throw new Error(`falta ${re}:\n${t.slice(t.search(/Accesibilidad/i), t.search(/Accesibilidad/i) + 400)}`)
      key(view('info').webContents, 'Escape'); await until(() => !view('info').getVisible(), 'cerrado')
      await go(`${L}/dos`, 'Dos') // las que siguen empiezan ahí
    })
    await check('almacenamiento (Ctrl+Alt+S): editar, agregar y borrar en localStorage, y una cookie HttpOnly', async () => {
      await js(wc(), 'localStorage.clear(); localStorage.a = "1"; localStorage.b = JSON.stringify({ x: 1 }); sessionStorage.s = "ses", 1')
      await wc().session.cookies.set({ url: `${L}/`, name: 'sid', value: 'viejo', httpOnly: true })
      key(wc(), 'S', ['control', 'alt']); await until(() => view('almacen')?.getVisible(), 'panel')
      const a = view('almacen').webContents, txt = () => js(a, 'document.getElementById("c").innerText')
      await until(async () => /localStorage\s*2/.test(await txt()), 'las dos claves')
      const pick = k => js(a, `[...document.querySelectorAll("#l .p")].find(p => p.querySelector("b").textContent === ${JSON.stringify(k)}).click(), 1`)
      const save = (k, v) => js(a, `document.getElementById("k").value = ${JSON.stringify(k)}; document.getElementById("v").value = ${JSON.stringify(v)}; [...document.querySelectorAll("#acc button")].find(b => b.textContent === "Guardar").click(), 1`)
      await pick('a'); await save('a', 'dos')
      await until(async () => (await js(wc(), 'localStorage.a')) === 'dos', 'editado en la página')
      await js(a, 'nueva.click(), 1'); await save('nuevo', '42')
      await until(async () => (await js(wc(), 'localStorage.nuevo')) === '42', 'agregado')
      await pick('b'); if (!/^JSON/m.test(await txt())) throw new Error('sin el JSON decodificado')
      await js(a, '[...document.querySelectorAll("#acc button")].find(b => b.textContent === "Borrar").click(), 1')
      await until(async () => (await js(wc(), 'localStorage.b ?? "no"')) === 'no', 'borrado')
      await js(a, '[...tabs.children].find(b => b.dataset.tab === "cookie").click(), 1'); await pick('sid')
      if (!/HttpOnly/.test(await txt())) throw new Error('sin los atributos de la cookie')
      await save('sid', 'nuevo')
      await until(async () => (await wc().session.cookies.get({ url: `${L}/`, name: 'sid' }))[0]?.value === 'nuevo', 'cookie editada')
      if (!(await wc().session.cookies.get({ url: `${L}/`, name: 'sid' }))[0].httpOnly) throw new Error('la cookie perdió HttpOnly')
      key(a, 'Escape'); await until(() => !view('almacen').getVisible(), 'cerrado')
      await wc().session.cookies.remove(`${L}/`, 'sid'); await js(wc(), 'localStorage.clear(), sessionStorage.clear(), 1')
    })
    await check('inspector de la URL (Ctrl+Alt+L): params editables, JWT decodificado, curl con la cookie y abrir', async () => {
      const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
      const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'ana', exp: Math.floor(Date.now() / 1000) - 300 })}.firma`
      await go(`${L}/insp?a=1&tags=x&tags=y&tok=${jwt}#h`, 'Seguro')
      await wc().session.cookies.set({ url: `${L}/`, name: 'sid', value: 'abc' })
      key(wc(), 'L', ['control', 'alt']); await until(() => view('inspector')?.getVisible(), 'inspector')
      const v = view('inspector').webContents, txt = () => js(v, 'document.getElementById("c").innerText')
      await until(async () => (await js(v, 'full.value')) === `${L}/insp?a=1&tags=x&tags=y&tok=${jwt}#h`, 'la URL')
      if ((await js(v, 'pt.value')) !== String(P) || (await js(v, 'ru.value')) !== '/insp' || (await js(v, 'ha.value')) !== 'h') throw new Error('partes mal')
      if ((await js(v, 'document.querySelectorAll("#ps input[type=checkbox]").length')) !== 4) throw new Error('sin las 4 filas')
      const t = await txt(); if (!/JWT decodificado/i.test(t) || !/"sub": "ana"/.test(t) || !/Venció hace 5 minutos/.test(t)) throw new Error('JWT: ' + JSON.stringify(t))
      await js(v, 'document.querySelectorAll("#ps input[type=checkbox]")[0].click(), 1') // apaga a=1
      if (/a=1/.test(await js(v, 'full.value'))) throw new Error('a=1 no se apagó')
      await js(v, `const i = document.querySelectorAll("#ps input[type=text]")[5]; i.value = "z w"; i.dispatchEvent(new Event("input")), 1`) // tags=y -> z w
      if ((await js(v, 'full.value')) !== `${L}/insp?tags=x&tags=z%20w&tok=${jwt}#h`) throw new Error(await js(v, 'full.value'))
      const before = await clipboard.readText()
      await js(v, 'document.querySelector("[data-c=curl]").click(), 1')
      await until(async () => (await clipboard.readText()).startsWith(`curl '${L}/insp?tags=x`), 'curl')
      const c = await clipboard.readText(); await js(v, 'document.querySelector("[data-c=json]").click(), 1')
      await until(async () => (await clipboard.readText()).includes('"tags": ['), 'JSON con el array')
      clipboard.writeText(before)
      if (!/-H 'Cookie: sid=abc'/.test(c)) throw new Error('curl sin la cookie: ' + c)
      key(v, 'Enter'); await until(() => !view('inspector').getVisible() && /tags=z%20w/.test(wc().getURL()), 'navegó')
      if (/a=1/.test(wc().getURL())) throw new Error('a=1 seguía')
      key(wc(), 'L', ['control', 'alt']); await until(() => view('inspector').getVisible(), 'de nuevo')
      await until(async () => /tags=z%20w/.test(await js(v, 'full.value')), 'la URL nueva')
      if ((await js(v, 'document.querySelectorAll("#ps input[type=checkbox]:not(:checked)").length')) !== 1) throw new Error('a=1 apagado no se recordó')
      key(v, 'Escape'); await until(() => !view('inspector').getVisible(), 'cerrado')
      await js(view('titulo').webContents, 'document.getElementById("u").dispatchEvent(new MouseEvent("contextmenu", { cancelable: true })), 1')
      await until(() => view('inspector').getVisible(), 'clic derecho en la URL'); key(v, 'Escape'); await until(() => !view('inspector').getVisible(), 'cerrado')
      await wc().session.cookies.remove(`${L}/`, 'sid')
    })
    await check('peticiones (Ctrl+Alt+Q): las últimas fetch con su respuesta, JWT en Authorization, copiar como fetch y repetir', async () => {
      const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
      const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'ana', exp: Math.floor(Date.now() / 1000) + 3600 })}.firma`
      await go(`${L}/dos`, 'Dos')
      await js(wc(), `fetch("/eco", { method: "POST", headers: { Authorization: "Bearer ${jwt}", "Content-Type": "application/json" }, body: '{"a":1}' }).then(r => r.status)`)
      key(wc(), 'Q', ['control', 'alt']); await until(() => view('detalle')?.getVisible(), 'Peticiones')
      const d = view('detalle').webContents, txt = () => js(d, 'document.getElementById("c").innerText')
      await until(async () => /200\s*\d+ ms\s*POST \/eco/.test(await txt()), 'la petición en la lista')
      if ((await js(d, 'document.querySelector("#tabs .on").dataset.tab')) !== 'todas') throw new Error('otra pestaña')
      const t1 = await js(d, 'document.querySelector("argonauta-visor").shadowRoot.querySelector("#a").innerText') + await txt()
      if (!/"authorization": "Bearer/i.test(t1) || !/JWT decodificado/i.test(t1) || !/Vence dentro de 1 hora/.test(t1)) throw new Error("respuesta o JWT: " + JSON.stringify(t1.slice(t1.indexOf("Encabezados de la petición"))))
      const before = await clipboard.readText()
      await js(d, '[...document.querySelectorAll("button")].find(b => b.textContent === "Copiar como fetch").click(), 1')
      await until(async () => (await clipboard.readText()).startsWith(`await fetch("${L}/eco"`), 'fetch')
      const f = await clipboard.readText(); clipboard.writeText(before)
      if (!/method: "POST"/.test(f) || !/"Authorization": "Bearer /i.test(f) || !/body: "\{\\"a\\":1\}"/.test(f) || /Cookie|User-Agent/i.test(f)) throw new Error(f)
      const n = await js(d, 'data.todas.length')
      await js(d, '[...document.querySelectorAll("button")].find(b => b.textContent === "Repetir").click(), 1')
      await until(async () => /Repetida: POST \/eco → 200/.test(await avisos()), 'aviso de repetida')
      await until(async () => (await js(d, 'data.todas.length')) === n + 1, 'la repetida en la lista')
      key(d, 'Escape'); await until(() => !view('detalle').getVisible(), 'cerrado')
    })
    await check('probar una API (Ctrl+Alt+H): POST con cookies y encabezados, curl pegado, errores, binario, cancelar, editar desde Peticiones y guardar como mock', async () => {
      const { deCurl, aModelo } = require('./src/api'), igual = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(JSON.stringify(a)) }
      igual(deCurl(`curl -sS 'http://a.test/x?b=1&c=2' \\\n  -H 'X-A: it'\\''s' -H "B: \\"q\\"" --data-raw $'{"n":"\\u00e1\\n"}'`), { method: 'POST', url: 'http://a.test/x?b=1&c=2', headers: 'X-A: it\'s\nB: "q"\nContent-Type: application/x-www-form-urlencoded', body: '{"n":"á\n"}' })
      igual(deCurl('curl -XDELETE -u ana:1 -o /dev/null --url=http://a.test'), { method: 'DELETE', url: 'http://a.test', headers: 'Authorization: Basic YW5hOjE=', body: '' })
      igual(deCurl('curl -G -d a=1 -d b=2 http://a.test/'), { method: 'GET', url: 'http://a.test/?a=1&b=2', headers: '', body: '' }); igual(deCurl("curl 'sin cerrar"), null)
      const mod = (...a) => { const m = aModelo(...a); return [m.cuerpo, m.textos, m.form] }, CT = 'Content-Type', FU = 'application/x-www-form-urlencoded'
      igual(mod({ url: 'x', body: '{"a":1}' }), ['json', { json: '{"a":1}' }, []]); igual(mod({ url: 'x', body: 'a=1&b=%C3%A1', headers: [[CT, FU]] }), ['formUrlEncoded', {}, [{ n: 'a', v: '1', on: true }, { n: 'b', v: 'á', on: true }]])
      igual(mod({ url: 'x', body: 'a=1&&b', headers: [[CT, FU]] }), ['text', { text: 'a=1&&b' }, []]) // lo que cambiaría al rearmarlo va como texto
      const mk = require('./src/mocks'), f = mk.MOCKS, previo = fs.existsSync(f) ? fs.readFileSync(f) : null
      try {
        await go(`${L}/entrar?u=ana`, 'Entró'); await go(`${L}/dos`, 'Dos')
        key(wc(), 'H', ['control', 'alt']); const a = await until(() => view('api')?.getVisible() && view('api'), 'la vista'), ev = c => js(a.webContents, c)
        await until(() => ev(`url.value === "${L}/dos"`), 'la URL de la página')
        const manda = ({ headers = [], body, ...o }) => ev(`pon(${JSON.stringify({ ...o, headers: headers.map(([n, v]) => ({ n, v, on: true })), ...(body && { cuerpo: 'json', textos: { json: body } }) })}), enviar(), 1`), lista = re => until(async () => re.test(await ev('res.innerText')), `respuesta con ${re}`)
        const arbol = () => ev('document.querySelector("argonauta-visor")?.shadowRoot.querySelector("#a").innerText || ""')
        await manda({ method: 'POST', url: `localhost:${P}/rest/x`, headers: [['X-Prueba', 'hola']], body: '{"a":1}' }); await lista(/201 Created/)
        const t1 = await arbol(); for (const re of [/"metodo": "POST"/, /"tipo": "application\/json"/, /"cookie": ".*u=ana/, /"x": "hola"/, /"cuerpo": "\{\\"a\\":1\}"/]) if (!re.test(t1)) throw new Error(re + ' en ' + t1)
        if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'api.png'), (await a.webContents.capturePage()).toPNG())
        await manda({ method: 'DELETE', url: `${L}/rest/x` }); await lista(/409 Conflict/)
        await manda({ method: 'GET', url: 'http://localhost:1/' }); await lista(/Sin respuesta[\s\S]*(conexión rechazada|ERR_)/)
        await manda({ method: 'GET', url: `${L}/rest/binario` }); await lista(/es binaria/)
        await manda({ method: 'GET', url: `${L}/dos`, headers: [['mal escrito', '1']] }); await lista(/encabezado no vale: mal escrito/)
        await manda({ method: 'GET', url: `${L}/visor/soap` }); await lista(/200/); if (!/<saldo>42/.test(await arbol())) throw new Error('SOAP sin árbol')
        await manda({ method: 'GET', url: `${L}/rest/lenta` }); await until(() => ev('ir.textContent === "Cancelar"'), 'se puede cancelar'); await ev('ir.click(), 1'); await lista(/Cancelada/)
        await ev(`url.value = "curl -X PUT ${L}/rest/pegado -d a=1", url.oninput(), ir.click(), 1`); await until(() => ev(`met.value === "PUT" && url.value === "${L}/rest/pegado" && A.m.cuerpo === "formUrlEncoded" && A.m.form[0].v === "1"`), 'el curl pegado')
        key(a.webContents, 'Escape'); await until(() => !a.getVisible(), 'cerrada')
        // desde Peticiones: editarla, y guardar su respuesta como mock (la página la recibe aunque el servidor responda otra cosa)
        await js(wc(), 'fetch("/rest/lista?p=1", { headers: { "X-Prueba": "uno" } }).then(r => r.status)'); key(wc(), 'Q', ['control', 'alt']); const d = await until(() => view('detalle')?.getVisible() && view('detalle').webContents, 'Peticiones')
        const boton = n => js(d, `[...document.querySelectorAll("button")].find(b => b.textContent === ${JSON.stringify(n)}).click(), 1`); await until(() => js(d, '/rest\\/lista/.test(h.innerText) && !!document.querySelector("argonauta-visor")'), 'el árbol en Peticiones')
        if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'peticiones.png'), (await d.capturePage()).toPNG())
        await js(d, `[...document.querySelector("argonauta-visor").shadowRoot.querySelectorAll("button")].find(b => b.textContent === "Copiar todo").click(), 1`); await until(async () => /^\{\n {2}"metodo": "GET"/.test(await clipboard.readText()), 'copiar desde el árbol')
        await boton('Guardar como mock'); await until(async () => /Mock guardado para/.test(await avisos()), 'aviso del mock')
        const [regla] = JSON.parse(fs.readFileSync(f, 'utf8'))[`localhost:${P}`]; if (regla.ruta !== '/rest/lista?p=1' || regla.metodo !== 'GET' || regla.estado !== 201 || regla.json?.x !== 'uno') throw new Error(JSON.stringify(regla))
        await has('Mocks: 1 regla'); const pide = u => js(wc(), `fetch(${JSON.stringify(u)}).then(r => r.json()).then(j => j.x || "")`)
        await until(async () => await pide('/rest/lista?p=1') === 'uno', 'responde el mock'); if (await pide('/rest/lista?p=2') !== '') throw new Error('tapó otra query')
        await boton('Editar y enviar'); await until(() => a.getVisible() && !view('detalle').getVisible(), 'abre el cliente'); await until(() => ev('/rest\\/lista/.test(url.value)'), 'con la petición')
        const grande = mk.deRespuesta({ url: 'http://otro.test/n', method: 'get', status: 200, mime: 'application/json', body: '{"id":12345678901234567890}', resHeaders: { 'content-type': 'application/json' } }, L)
        if (grande.ruta !== 'http://otro.test/n' || grande.texto !== '{"id":12345678901234567890}' || !/json/.test(grande.encabezados['Content-Type'])) throw new Error(JSON.stringify(grande))
        key(a.webContents, 'Escape'); await until(() => !a.getVisible(), 'cerrada')
      } finally { previo ? fs.writeFileSync(f, previo) : fs.rmSync(f, { force: true }) }
      await go(`${L}/dos`, 'Dos'); await hasnt('Mocks:')
    })
    await check('colecciones (.bru): leer y escribir sin tocar lo demás, variables, autenticación, comprobaciones y archivos solo de la colección', async () => {
      const bru = require('./src/bru'), P_ = require('./src/peticion'), C = require('./src/colecciones').de(''), igual = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)) }
      const s = `meta {\n  name: Crear\n  type: http\n  seq: 3\n  tags: [\n    humo\n  ]\n}\n\npost {\n  url: {{base}}/u/:id?x=1\n  body: json\n  auth: inherit\n}\n\nparams:query {\n  x: 1\n  ~y: 2\n}\n\nheaders {\n  "con espacio:": a\n  ~X-B: {{b}}\n}\n\nbody:json {\n  {\n    "a": "}"\n  }\n}\n\nauth:oauth2 {\n  grant_type: password\n}\n\nscript:pre-request {\n  if (x) {\n    y()\n  }\n}\n`
      const m = bru.leer(s); igual([m.nombre, m.seq, m.method, m.url, m.cuerpo, m.auth, m.textos.json, m.params.length, m.headers], ['Crear', 3, 'POST', '{{base}}/u/:id?x=1', 'json', 'inherit', '{\n  "a": "}"\n}', 2, [{ n: 'con espacio:', v: 'a', on: true }, { n: 'X-B', v: '{{b}}', on: false }]])
      igual(bru.escribir(m, s), s); igual(bru.escribir(bru.leer(s.replace(/\n/g, '\r\n')), s), s); igual(bru.sinEjecutar(s), ['script:pre-request'])
      const m2 = JSON.parse(JSON.stringify(m)); m2.method = 'PUT'; m2.docs = 'uno\ndos'; igual(bru.escribir(m2, s), s.replace('post {', 'put {') + '\ndocs {\n  uno\n  dos\n}\n')
      m2.vars = [{ n: 'v', v: "l1\nl2", on: true }]; igual(bru.leer(bru.escribir(m2, s)).vars, m2.vars); igual(bru.leer(bru.escribir(m2)).textos, m2.textos)
      const es = [{ n: 'base', v: 'http://a', on: true }, { n: 'clave', v: 'secretísima', on: true, secreta: true }], e = bru.escribirEntorno(es); if (/secret[ií]sima/.test(e)) throw new Error('el secreto va al archivo'); igual(bru.leerEntorno(e), [es[0], { ...es[1], v: '' }])

      // lo que se envía: hereda, reemplaza y no deja variables sin valor en la dirección
      const raiz = { ...bru.leer('auth {\n  mode: bearer\n}\n\nauth:bearer {\n  token: {{t}}\n}\n\nheaders {\n  X-A: col\n  X-C: col\n}\n\nvars:pre-request {\n  t: de-la-coleccion\n}\n'), donde: 'coleccion' }
      const c = { cadena: [raiz], entorno: [{ n: 'base', v: 'http://h', on: true }, { n: 't', v: 'del-entorno', on: true }], dir: '' }
      const pet = { ...bru.vacio(), method: 'POST', url: '{{base}}/u/:id', path: [{ n: 'id', v: 'a b', on: true }], auth: 'inherit', headers: [{ n: 'x-a', v: 'mia', on: true }], cuerpo: 'json', textos: { json: '{"t":"{{t}}","r":"{{nada}}"}' } }
      const q = await P_.armar(pet, c); igual([q.url, q.headers, q.body, q.faltan], ['http://h/u/a%20b', { 'X-C': 'col', 'x-a': 'mia', Authorization: 'Bearer del-entorno', 'Content-Type': 'application/json' }, '{"t":"del-entorno","r":"{{nada}}"}', ['nada']])
      igual((await P_.armar({ ...pet, auth: 'none' }, c, { t: 'tomada' })).body, '{"t":"tomada","r":"{{nada}}"}')
      const falla = async (f, re) => { let m = ''; try { await f() } catch (e) { m = e.message } if (!re.test(m)) throw new Error(`esperaba ${re}: «${m}»`) }
      await falla(() => P_.armar({ ...pet, url: '{{otra}}/x' }, c), /Falta el valor de otra/); await falla(() => P_.armar({ ...pet, auth: 'oauth2' }, c), /oauth2/); await falla(() => P_.armar({ ...pet, headers: [{ n: 'a', v: 'x\r\nB: 1', on: true }] }, c), /no vale/)
      const r = { status: 200, ms: 12, resHeaders: { 'X-Id': '7' }, body: '{"items":[{"id":5}],"ok":true,"n":"abc"}' }, pr = (n, v) => P_.comprobar({ asserts: [{ n, v, on: true }] }, r)[0].ok
      for (const [n, v, ok] of [['res.status', '200', true], ['res.status', 'eq 201', false], ['res.body.items[0].id', 'gt 4', true], ['res.body.items', 'length 1', true], ['res.body.items.length', 'eq 1', true], ['res.headers["x-id"]', 'eq "7"', true], ['res.body.n', 'matches ^a.c$', true], ['res.body.nada', 'isUndefined', true], ['res.body.ok', 'isTruthy', true], ['res.body.n', 'contains z', false], ['res.status', 'in 200, 204', true], ['res.body.constructor', 'isDefined', false], ['res.body.n', 'matches (a+)+$x', false]]) if (pr(n, v) !== ok) throw new Error(`${n} ${v}`)
      igual(P_.tomadas({ post: [{ n: 'id', v: '$res.body.items[0].id', on: true }, { n: 'no', v: 'process.exit()', on: true }] }, r), { id: 5 })

      // en el disco: nada fuera de una colección abierta, ni pisar lo que cambió por fuera
      for (const y of [bru, require('./src/oc')]) {
      const B = fs.mkdtempSync(path.join(dir, 'col-')); fs.writeFileSync(path.join(B, 'afuera.txt'), 'x'); await falla(async () => C.abrir(B), /opencollection\.yml o bruno\.json/)
      let d = path.join(B, 'Mi API'); if (y === bru) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'bruno.json'), bru.nuevaColeccion('Mi API')); igual(C.abrir(B), [d]) } else { igual(C.crear(B, 'Mi API'), d); const s = path.join(d, 'sub'); fs.mkdirSync(s); igual(C.abrir(s), [d]); fs.rmdirSync(s) }
      igual(C.estado().find(c => c.dir === d).nombre, 'Mi API')
      try {
        await falla(async () => C.leer(path.join(B, 'afuera.txt')), /colección abierta/); await falla(async () => C.leer(path.join(d, '..', 'afuera.txt')), /colección abierta/)
        const f = C.nueva(d, { ...bru.vacio(), nombre: 'a/b: c?' }); igual(path.basename(f), 'a-b- c-' + y.ext); const { m: mm, base } = C.leer(f); igual(mm.nombre, 'a/b: c?')
        fs.appendFileSync(f, y === bru ? '\ndocs {\n  de afuera\n}\n' : '\ndocs: de afuera\n'); igual(C.guardar(f, { ...mm, url: 'http://z' }, base), { cambio: true }); C.guardar(f, { ...mm, url: 'http://z', docs: 'de afuera' }, base, true); if (!/http:\/\/z/.test(fs.readFileSync(f, 'utf8'))) throw new Error('no guardó')
        const sub = C.carpeta(d, 'Uno'), g = C.mover(f, sub); igual(path.dirname(g), sub); await falla(async () => C.mover(sub, sub), /mover ahí/); igual(path.basename(C.renombrar(sub, 'Dos')), 'Dos'); igual(C.lista(path.join(d, 'Dos')).map(i => i.n), ['a/b: c?'])
        C.guardarEntorno(d, 'local', es); if (/secret[ií]sima/.test(fs.readFileSync(path.join(d, 'environments', 'local' + y.ext), 'utf8'))) throw new Error('secreto en la colección'); igual(C.entorno(d, 'local')[1].v, 'secretísima')
        if (process.platform !== 'win32' && fs.statSync(C.F).mode & 0o077) throw new Error('permisos de colecciones.json')
        const multi = v => P_.armar({ ...pet, auth: 'none', url: 'http://h', cuerpo: 'multipartForm', multi: [{ n: 'f', v, on: true }] }, { ...c, dir: d }); fs.writeFileSync(path.join(d, 'dato.txt'), 'hola')
        const mp = await multi('@file(dato.txt)'); if (!/filename="dato\.txt"[\s\S]*hola/.test(mp.body.toString()) || !/^multipart\/form-data; boundary=/.test(mp.headers['Content-Type'])) throw new Error(mp.body.toString())
        await falla(() => multi('@file(../afuera.txt)'), /fuera de la carpeta/); if (process.platform !== 'win32') { fs.symlinkSync(path.join(B, 'afuera.txt'), path.join(d, 'enlace.txt')); await falla(() => multi('@file(enlace.txt)'), /fuera de la carpeta/) }
      } finally { C.quitar(d) }
      if (!fs.existsSync(d)) throw new Error('quitarla borró sus archivos')
      }
    })
    await check('colecciones (YAML de Bruno): leer, guardar solo lo que cambió, conservar lo demás, entornos y colección', async () => {
      const Y = require('./src/yaml'), oc = require('./src/oc'), igual = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)) }, copia = o => JSON.parse(JSON.stringify(o))
      igual(Y.leer('# c\na: 1 # x\nb:\n- x: "1\\n\\\n    2"\n  y: [a, {b: c}, "d"]\n-\n  - z\nc: |-\n  uno\n\n   dos\nd: >\n  a\n  b\n\n  c\ne: \'it\'\'s\'\nf: http://h:80/#z\ng: 007\nh:\ni: sigue\n  abajo\n'), { a: 1, b: [{ x: '1\n2', y: ['a', { b: 'c' }, 'd'] }, ['z']], c: 'uno\n\n dos', d: 'a b\nc\n', e: "it's", f: 'http://h:80/#z', g: '007', h: null, i: 'sigue abajo' })
      for (const mal of ['a: [1', 'a: "x', 'a: &x 1', 'a: 1\n   b: 2', 'a: 1\na: 2', 'a: !!js x']) { let e = ''; try { Y.leer(mal) } catch (x) { e = x.message } if (!/^YAML, línea \d/.test(e)) throw new Error(`${mal}: «${e}»`) }
      const s = `info:\n  name: Crear\n  type: http\n  seq: 3\n  tags:\n    - humo\n\nhttp:\n  method: post\n  url: "{{base}}/u/:id?x=1"\n  headers:\n    # de siempre\n    - name: X-A\n      value: "7"\n      description: hola\n    - name: X-B\n      value: b\n      disabled: true\n  params:\n    - name: x\n      value: "1"\n      type: query\n    - name: id\n      value: "5"\n      type: path\n  body:\n    type: json\n    data: |-\n      {\n        "a": "}"\n      }\n  auth: inherit\n\nruntime:\n  scripts:\n    - type: before-request\n      code: |-\n        if (x) y()\n  assertions:\n    - expression: res.status\n      operator: eq\n      value: "200"\n  actions:\n    - type: set-variable\n      phase: after-response\n      selector:\n        expression: res.body.id\n        method: jsonq\n      variable:\n        name: id\n        scope: collection\n\nsettings:\n  timeout: 0 # sin límite\n`
      const m = copia(oc.leer(s)); igual([m.nombre, m.seq, m.method, m.url, m.cuerpo, m.auth, m.textos.json, m.params.length, m.path[0].v, m.headers.map(h => [h.n, h.v, h.on]), m.asserts[0].v, m.post[0].n + '=' + m.post[0].v], ['Crear', 3, 'POST', '{{base}}/u/:id?x=1', 'json', 'inherit', '{\n  "a": "}"\n}', 1, '5', [['X-A', '7', true], ['X-B', 'b', false]], 'eq 200', 'id=res.body.id'])
      igual(oc.escribir(m, s), s); igual(oc.sinEjecutar(s), ['before-request'])
      igual(oc.escribir({ ...m, method: 'PUT', docs: 'uno\ndos' }, s), s.replace('method: post', 'method: PUT') + '\ndocs: |-\n  uno\n  dos\n')
      const m2 = copia(m); m2.headers[1].on = true; m2.auth = 'apikey'; m2.datosAuth.apikey = { key: 'k', value: '{{v}}', placement: 'queryparams' }; m2.post[0].v = 'res.body.x'; const z = Y.leer(oc.escribir(m2, s)), y = Y.leer(s)
      igual(z, { ...y, http: { ...y.http, headers: [y.http.headers[0], { name: 'X-B', value: 'b' }], auth: { type: 'apikey', key: 'k', value: '{{v}}', placement: 'query' } }, runtime: { ...y.runtime, actions: [{ ...y.runtime.actions[0], selector: { expression: 'res.body.x', method: 'jsonq' } }] } })
      const g = copia({ ...m, cuerpo: 'graphql', textos: { graphql: 'query { a }', gqlvars: '{}' } }), gs = oc.escribir(g, s); igual([Y.leer(gs).info.type, Y.leer(gs).graphql.body, 'http' in Y.leer(gs), oc.leer(gs).cuerpo], ['graphql', { query: 'query { a }', variables: '{}' }, false, 'graphql'])
      for (const [cuerpo, k, l] of [['multipartForm', 'multi', [{ n: 'a', v: '1', on: true }, { n: 'f', v: '@file(a.txt|b.txt) @contentType(text/csv)', on: true }]], ['file', 'file', [{ n: 'file', v: '@file(x.bin) @contentType(a/b)', on: true }]], ['formUrlEncoded', 'form', [{ n: 'a', v: 'x: y', on: false }]]]) igual(oc.leer(oc.escribir({ ...m, cuerpo, [k]: l }, s))[k].map(({ n, v, on }) => ({ n, v, on })), l)
      const e = 'name: local\nvariables:\n  - name: base\n    value: http://a\n  - secret: true\n    name: clave\n', l = copia(oc.leerEntorno(e)); igual(l.map(v => [v.n, v.v, !!v.secreta]), [['base', 'http://a', false], ['clave', '', true]]); l[1].v = 'xyzzy'; igual(oc.escribirEntorno(l, e), e); l[0].v = 'http://b'; igual(oc.escribirEntorno(l, e), e.replace('//a', '//b'))
      const r = oc.nuevaColeccion('Tienda'); igual(oc.nombreDe(r), 'Tienda'); const rm = copia(oc.leer(r)); igual([rm.method, rm.auth, oc.escribir(rm, r)], ['', 'inherit', r]); rm.auth = 'bearer'; rm.datosAuth.bearer = { token: '{{t}}' }; igual(Y.leer(oc.escribir(rm, r)).request, { auth: { type: 'bearer', token: '{{t}}' } })
    })
    await check('cliente de API: crear una colección, guardar, entorno con secreta, tomar una variable, ejecutar todas, cambios sin guardar y borrar', async () => {
      const { dialog, shell } = require('electron'), real = { o: dialog.showOpenDialog, m: dialog.showMessageBox, t: shell.trashItem }, C = require('./src/colecciones').de(''), B = fs.mkdtempSync(path.join(dir, 'cli-')), d = path.join(B, 'Tienda')
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [B] }); shell.trashItem = async f => fs.rmSync(f, { recursive: true })
      try {
        await go(`${L}/dos`, 'Dos'); key(wc(), 'H', ['control', 'alt']); const a = await until(() => view('api')?.getVisible() && view('api'), 'la vista'), ev = c => js(a.webContents, c)
        const nombre = async n => { await until(() => ev('!tapa.hidden && !!caja.querySelector("input")'), 'la caja'); await ev(`caja.querySelector("input").value = ${JSON.stringify(n)}, caja.querySelector(".p").click(), 1`) }
        const menuDe = async (f, op) => { await ev(`[...arbol.querySelectorAll(".fila")].find(e => e.dataset.f === ${JSON.stringify(f)}).querySelector(".i").click(), 1`); await ev(`[...menu.children].find(b => b.textContent === ${JSON.stringify(op)}).click(), 1`) }
        await ev('crea.click(), 1'); await nombre('Tienda'); await until(() => ev('/Tienda/.test(arbol.innerText)'), 'la colección'); if (!fs.existsSync(path.join(d, 'opencollection.yml'))) throw new Error('sin opencollection.yml')
        await menuDe(d, 'Entornos'); await nombre('local'); await until(() => ev('/Entornos de Tienda/.test(caja.innerText)'), 'el editor de entornos')
        const escribe = (sel, v) => ev(`{ const i = ${sel}; i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event("input")); 1 }`), par = (en, i, k) => `${en}.querySelectorAll(".par")[${i}].querySelectorAll("input")[${k}]`
        await escribe(par('caja', 0, 1), 'base'); await escribe(par('caja', 0, 2), L); await escribe(par('caja', 1, 1), 'clave'); await escribe(par('caja', 1, 2), 'xyzzy'); await ev('caja.querySelectorAll(".par")[1].querySelector(".sec").click(), 1')
        if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'entornos.png'), (await a.webContents.capturePage()).toPNG())
        await ev('caja.querySelector(".pie .p").click(), 1'); const envF = path.join(d, 'environments', 'local.yml'); await until(() => /value: http/.test(fs.readFileSync(envF, 'utf8')), 'el entorno'); if (/xyzzy/.test(fs.readFileSync(envF, 'utf8'))) throw new Error('la secreta en el archivo')

        await menuDe(d, 'Nueva petición'); await nombre('Entrar'); const f = path.join(d, 'Entrar.yml'); await until(() => ev(`A.f === ${JSON.stringify(f)}`), 'abierta')
        await escribe('url', '{{base}}/rest/entrar?a=1&b=c%20d'); await until(() => ev('cuerpo.querySelectorAll(".par").length === 3 && cuerpo.querySelectorAll(".par")[1].querySelectorAll("input")[2].value === "c d"'), 'los parámetros')
        await ev('cuerpo.querySelector(".par input").click(), 1'); if (await ev('url.value') !== '{{base}}/rest/entrar?b=c%20d') throw new Error('apagar un parámetro: ' + await ev('url.value'))
        await ev('A.m.auth = "bearer", A.m.datosAuth.bearer = { token: "{{clave}}" }, A.m.post = [{ n: "met", v: "res.body.metodo", on: true }], A.m.asserts = [{ n: "res.status", v: "eq 201", on: true }], cambio_(), 1'); await until(() => ev('!!arbol.querySelector(".fila.on s")'), 'el punto de sin guardar')
        await ev('ir.click(), 1'); await until(() => ev('/201 Created/.test(res.innerText) && /Variables tomadas: met/.test(res.innerText)'), 'la respuesta')
        const cuerpoR = JSON.parse(await ev('A.r.body')); if (cuerpoR.auth !== 'Bearer xyzzy' || cuerpoR.url !== '/rest/entrar?b=c%20d') throw new Error(JSON.stringify(cuerpoR))
        // de una colección, a otro sitio (ni localhost ni el de la página): sin tus cookies, y lo dice
        if (await ev('/Sin tus cookies/.test(res.innerText)')) throw new Error('sin cookies hacia localhost')
        await escribe('url', `http://externo.test:${P}/rest/entrar?b=c%20d`); await ev('ir.click(), 1'); await until(() => ev('/Sin tus cookies/.test(res.innerText)'), 'a otro sitio, sin cookies')
        await escribe('url', '{{base}}/rest/entrar?b=c%20d'); await ev('ir.click(), 1'); await until(() => ev('/201 Created/.test(res.innerText) && !/Sin tus cookies/.test(res.innerText)'), 'de vuelta a localhost')
        if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'cliente.png'), (await a.webContents.capturePage()).toPNG())
        let preg = 0; dialog.showMessageBox = async (w, o) => { if (/sin guardar en Probar/.test(o.message)) preg++; return { response: 0 } }; await wait(200); win.close(); await until(() => preg === 1, 'pregunta al cerrar'); if (win.isDestroyed()) throw new Error('se cerró')
        a.webContents.focus(); key(a.webContents, 'S', ['control']); await until(() => /bearer/.test(fs.readFileSync(f, 'utf8')) && ev('gua.disabled'), 'guardada con Ctrl+S'); if (/xyzzy/.test(fs.readFileSync(f, 'utf8'))) throw new Error('la secreta en el archivo')

        await menuDe(f, 'Duplicar'); const g = path.join(d, 'Entrar (copia).yml'); await until(() => ev(`A.f === ${JSON.stringify(g)}`), 'la copia')
        await menuDe(g, 'Cambiar nombre'); await nombre('Borrar'); const h = path.join(d, 'Borrar.yml'); await until(() => fs.existsSync(h) && ev(`A.f === ${JSON.stringify(h)} && nom.textContent === "Borrar"`), 'renombrada')
        await ev('met.value = "DELETE", met.onchange(), 1'); await escribe('url', '{{base}}/rest/{{met}}'); await ev('gua.click(), 1'); await until(() => ev('gua.disabled'), 'guardada')
        await menuDe(d, 'Ejecutar todas'); await until(() => ev('/1 de 2 fallaron/.test(res.innerText)'), 'el resultado'); if (!await ev('/✓[\\s\\S]*201[\\s\\S]*1\\/1[\\s\\S]*✗[\\s\\S]*409[\\s\\S]*0\\/1/.test(res.innerText)')) throw new Error(await ev('res.innerText'))

        // lo de la colección (opencollection.yml) lo heredan todas
        await menuDe(d, 'Encabezados, autenticación y variables'); await until(() => ev('linea.hidden && nom.textContent === "Tienda"'), 'la configuración de la colección')
        await escribe(par('cuerpo', 0, 1), 'X-Prueba'); await escribe(par('cuerpo', 0, 2), 'heredado'); await ev('gua.click(), 1'); await until(() => ev('gua.disabled'), 'guardada'); const cb = fs.readFileSync(path.join(d, 'opencollection.yml'), 'utf8'); if (!cb.includes('\nrequest:\n  headers:\n    - name: X-Prueba\n      value: heredado\n') || !/^opencollection: [\s\S]*\nbundled: false/.test(cb)) throw new Error(cb)
        await ev(`elige(${JSON.stringify(f)}), 1`); await until(() => ev(`A.f === ${JSON.stringify(f)}`), 'de vuelta'); await ev('A.r = null, ir.click(), 1'); await until(() => ev('/"x":"heredado"/.test(A.r?.body)'), 'el encabezado heredado')
        await ev(`elige(${JSON.stringify(h)}), 1`); await until(() => ev(`A.f === ${JSON.stringify(h)}`), 'la otra')

        // cambia por fuera con algo sin guardar: no se pisa
        await escribe('url', 'http://mia/'); fs.writeFileSync(h, fs.readFileSync(h, 'utf8').replace('/rest/', '/otra/')); await ev('gua.click(), 1'); await until(() => ev('/cambió por fuera/.test(avisos.innerText)'), 'el aviso'); if (/mia/.test(fs.readFileSync(h, 'utf8'))) throw new Error('lo pisó')
        await ev('avisos.querySelector("button").click(), 1'); await until(() => ev('/\\/otra\\//.test(url.value) && gua.disabled && !avisos.innerText'), 'lo del archivo')
        await menuDe(h, 'Borrar'); await ev('caja.querySelector(".p").click(), 1'); await until(() => !fs.existsSync(h) && ev('A.f === ""'), 'borrada')

        // la suelta se guarda en la colección, y avisa si lleva una clave
        await ev(`pon({ url: "${L}/rest/s", headers: [{ n: "Authorization", v: "Bearer abc", on: true }] }), gua.click(), 1`); await until(() => ev('/clave o una cookie/.test(caja.innerText)'), 'avisa de la clave')
        key(a.webContents, 'Escape'); await until(() => ev('tapa.hidden'), 'Esc cierra la caja'); if (!a.getVisible()) throw new Error('Esc cerró la vista'); await ev('gua.click(), 1'); await nombre('Suelta'); await until(() => fs.existsSync(path.join(d, 'Suelta.yml')) && ev('nom.textContent === "Suelta"'), 'guardada en la colección')
        await menuDe(d, 'Quitar de la lista'); await ev('caja.querySelector(".p").click(), 1'); await until(() => ev('!/Tienda/.test(arbol.innerText)'), 'quitada'); if (!fs.existsSync(d)) throw new Error('borró la carpeta')
        key(a.webContents, 'Escape'); await until(() => !a.getVisible(), 'cerrada')
      } finally { dialog.showOpenDialog = real.o; dialog.showMessageBox = real.m; shell.trashItem = real.t; C.quitar(d) }
    })
    await check('Ctrl+Alt+O: abrir la misma ruta en otro host (escrito o conocido), también desde el inspector', async () => {
      await go(`https://localhost:${S}/seguro`, "Seguro") // queda en el historial: un host conocido
      await go(`${L}/dos?x=1#h`, "Seguro")
      key(wc(), 'O', ['control', 'alt']); const pal = await until(() => view('paleta')?.getVisible() && view('paleta'), 'paleta')
      const ev = c => js(pal.webContents, c)
      await until(async () => (await ev('shown.map(x => x.n).join("|")')).includes(`localhost:${S}/dos?x=1#h`), 'el host conocido, con la ruta')
      if ((await ev('shown.map(x => x.n).join("|")')).includes(`localhost:${P}/`)) throw new Error('ofrece el host actual')
      key(pal.webContents, 'Escape'); await until(() => !pal.getVisible(), 'cerrada')
      // desde el inspector, escribiendo el host
      key(wc(), 'L', ['control', 'alt']); await until(() => view('inspector')?.getVisible(), 'inspector')
      await js(view('inspector').webContents, 'enotro.click(), 1'); await until(() => pal.getVisible() && !view('inspector').getVisible(), 'la paleta desde el inspector')
      await until(() => ev('document.activeElement === i'), 'foco'); pal.webContents.insertText(`https://localhost:${S}`)
      await until(async () => new RegExp(`Abrir la ruta en|^localhost:${S}/dos`).test(await ev('shown[0]?.n')), 'ofrece el escrito (o el conocido que coincide)')
      key(pal.webContents, 'Return'); await until(() => wc().getURL() === `https://localhost:${S}/dos?x=1#h`, 'la misma ruta en el otro host')
    })
    await check('parámetros guardados por host (Ctrl+Alt+K y la ☆ del inspector): guardar, prender, apagar y olvidar', async () => {
      const F = path.join(dir, 'argonauta', 'params.json'), saved = () => { try { return JSON.parse(fs.readFileSync(F, 'utf8'))[`localhost:${P}`] || [] } catch { return [] } }
      await go(`${L}/insp?a=1`, 'Seguro')
      key(wc(), 'L', ['control', 'alt']); await until(() => view('inspector')?.getVisible(), 'inspector'); const v = view('inspector').webContents
      await until(() => js(v, 'document.querySelectorAll(".estrella").length === 1'), 'la ☆')
      await js(v, 'document.querySelector(".estrella").click(), 1'); await until(() => saved().some(x => x.k === 'a' && x.v === '1'), 'a=1 en params.json')
      await until(() => js(v, 'document.querySelector(".estrella").textContent === "★" && gs.querySelector(".g.on")?.textContent.startsWith("a=1")'), 'la ★ y el interruptor prendido')
      key(v, 'Escape'); await until(() => !view('inspector').getVisible(), 'cerrado')
      // la paleta: escribir uno lo guarda y lo agrega; elegirlo lo apaga
      const pal = async () => { key(wc(), 'K', ['control', 'alt']); const p = await until(() => view('paleta')?.getVisible() && view('paleta'), 'paleta'); await until(() => js(p.webContents, 'document.activeElement === i'), 'foco'); return p }
      let p = await pal(); p.webContents.insertText('debug=true'); await until(() => js(p.webContents, 'shown[0]?.i === "n:debug=true"'), 'ofrece guardarlo')
      key(p.webContents, 'Return'); await until(() => /[?&]debug=true/.test(wc().getURL()) && /a=1/.test(wc().getURL()), 'agregado a la URL')
      if (!saved().some(x => x.k === 'debug')) throw new Error('debug no se guardó')
      await until(() => !wc().isLoading(), 'cargada')
      p = await pal(); await until(async () => (await js(p.webContents, 'shown.map(x => x.n).join("|")')) === '✓ a=1|✓ debug=true', 'los dos, prendidos')
      p.webContents.insertText('debug'); await until(() => js(p.webContents, 'shown[0]?.n === "✓ debug=true"'), 'filtrado')
      key(p.webContents, 'Return'); await until(() => !/debug/.test(wc().getURL()), 'apagado en la URL')
      await until(() => !wc().isLoading(), 'cargada')
      // en el inspector, el interruptor lo vuelve a prender; Shift+Supr en la paleta lo olvida
      key(wc(), 'L', ['control', 'alt']); await until(() => view('inspector').getVisible(), 'inspector')
      await until(() => js(v, '[...gs.querySelectorAll(".g button:first-child")].some(b => b.textContent === "debug=true")'), 'el guardado')
      await js(v, '[...gs.querySelectorAll(".g button:first-child")].find(b => b.textContent === "debug=true").click(), 1')
      if (!/debug=true/.test(await js(v, 'full.value'))) throw new Error('el interruptor no lo agregó')
      key(v, 'Escape'); await until(() => !view('inspector').getVisible(), 'cerrado')
      p = await pal(); await until(() => js(p.webContents, 'shown.length === 2'), 'lista')
      key(p.webContents, 'Delete', ['shift']); await until(() => saved().length === 1, 'olvidado')
      key(p.webContents, 'Escape'); fs.rmSync(F, { force: true })
    })
    await check('Ctrl+Alt+M: capturas en móvil, tablet y escritorio, sin cambiar la página', async () => {
      const before = JSON.stringify(win.contentView.children[1].getBounds())
      key(wc(), 'M', ['control', 'alt']); await until(async () => /Capturas en móvil, tablet y escritorio/.test(await avisos()), 'aviso')
      const files = fs.readdirSync(path.join(dir, 'argonauta')).filter(f => /^responsive-/.test(f)).sort()
      const size = f => { const b = fs.readFileSync(path.join(dir, 'argonauta', f)); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}` }
      const got = files.map(f => `${f.replace(/^responsive-[\d-]+_\d+-/, '')}=${size(f)}`).join(' ')
      for (const re of [/escritorio-1440x900\.png=1440x900/, /movil-375x812\.png=375x812/, /tablet-768x1024\.png=768x1024/]) if (!re.test(got)) throw new Error(got)
      if (JSON.stringify(win.contentView.children[1].getBounds()) !== before) throw new Error('cambió el tamaño de la página')
      if ((await js(wc(), 'innerWidth')) !== win.contentView.children[1].getBounds().width) throw new Error('quedó el tamaño simulado')
    })
    // La tarjeta de una versión nueva (bienvenida.html, #act) y el chip de la barra de título que la abre
    const tarjetaV = () => view('bienvenida'), enT = c => js(tarjetaV().webContents, c)
    const chipV = () => js(view('titulo').webContents, '!!document.querySelector("[data-a=version]")')
    const abrirV = async () => {
      await until(chipV, 'el chip de la versión'); await js(view('titulo').webContents, 'document.querySelector("[data-a=version]").click(), 1')
      await until(async () => tarjetaV()?.getVisible() && await enT('document.querySelector(".paso.on")?.id') === 'act', 'la tarjeta de la versión')
    }
    const cerrarV = async () => { if (tarjetaV()?.getVisible()) { key(tarjetaV().webContents, 'Escape'); await until(() => !tarjetaV().getVisible(), 'tarjeta cerrada') } }
    await check('versión nueva: «Actualizar y reiniciar» desde su tarjeta reemplaza el AppImage (si su sha256 coincide) y reinicia, con el avance en la tarjeta', async () => {
      if (process.platform !== 'linux') return console.log('  (solo con AppImage: se omite)')
      const version = require('./src/version'), aj = require('./src/ajustes'), file = path.join(dir, 'argonauta.AppImage'), restarts = [], real = version.restart, bien0 = aj.prefs.bienvenida
      fs.writeFileSync(file, 'viejo', { mode: 0o755 })
      const { dialog } = require('electron'), caja = dialog.showMessageBox; let preg = 0, r = 0
      dialog.showMessageBox = async (w, o) => { if (!/Actualizar a argonauta 99\.1\.0/.test(o.message) || !/se va a cerrar/.test(o.detail)) throw new Error('diálogo'); preg++; return { response: r } }
      process.env.ARGONAUTA_RELEASES = `${L}/releases?mal`; process.env.APPIMAGE = file; version.restart = (t, f) => restarts.push(t.kind)
      const pulsar = async () => { await until(async () => !await enT('sig.disabled'), 'el botón libre'); await enT('sig.click(), 1') }
      try {
        aj.save({ actualizacion: { grande: 'v99.1.0' } }); await version.check(); await abrirV()
        if (await enT('sig.textContent + "|" + salir.textContent + "|" + actv.textContent') !== `Actualizar y reiniciar|Después|tienes la ${require('./package.json').version} · al actualizar se reinicia`) throw new Error(await enT('sig.textContent + "|" + actv.textContent'))
        await pulsar(); await until(async () => /No se pudo actualizar: el archivo no coincide/.test(await enT('st.textContent')), 'rechaza el sha256 distinto')
        if (fs.readFileSync(file, 'utf8') !== 'viejo' || fs.existsSync(file + '.nuevo') || restarts.length) throw new Error('tocó el AppImage con un archivo que no coincide')
        // Con todo bajado pide confirmar, porque se cierra: «Después» no toca nada, y la próxima vez no la baja de nuevo
        process.env.ARGONAUTA_RELEASES = `${L}/releases`; bajadas = 0; const n = releases; await pulsar()
        await until(async () => /queda para después/.test(await enT('st.textContent')), 'Después')
        if (preg !== 1 || restarts.length || fs.readFileSync(file, 'utf8') !== 'viejo') throw new Error('«Después» actualizó, o no preguntó')
        r = 1; await pulsar(); await until(() => restarts.length, 'reinicia')
        if (preg !== 2 || bajadas !== 1 || releases !== n + 2) throw new Error(`preguntas ${preg}, bajadas ${bajadas}, consultas ${releases - n}`) // consulta al pulsar
        if (!fs.readFileSync(file).equals(NUEVO) || !(fs.statSync(file).mode & 0o111) || restarts[0] !== 'appimage') throw new Error('no reemplazó el AppImage')
        if (aj.prefs.bienvenida !== '99.1.0') throw new Error('al reiniciar, la bienvenida repetiría las novedades ya vistas')
      } finally { await cerrarV(); dialog.showMessageBox = caja; version.restart = real; aj.save({ bienvenida: bien0 }); delete process.env.ARGONAUTA_RELEASES; delete process.env.APPIMAGE }
    })
    await check('versión nueva: al abrir, la tarjeta en grande con sus novedades (como texto) una sola vez; después, el chip; Descargar; apagado, no pregunta', async () => {
      const version = require('./src/version'), aj = require('./src/ajustes'), { shell } = require('electron'), real = shell.openExternal, opened = []
      if (!version.newer('v0.10.0', '0.9.9') || version.newer('0.4.8', '0.4.8') || version.newer('0.4.7', '0.4.8')) throw new Error('newer() compara mal')
      process.env.ARGONAUTA_RELEASES = `${L}/releases`; shell.openExternal = async u => { opened.push(u) }
      try {
        aj.save({ actualizacion: {} }); const n = releases, m = notasN
        await version.check(true); await until(async () => tarjetaV()?.getVisible() && await enT('document.querySelector(".paso.on")?.id') === 'act', 'en grande al abrir')
        const txt = await enT('acth.textContent + "|" + sig.textContent + "|" + actl.children.length + "|" + actl.querySelectorAll("b, img").length + "|" + actl.children[1].textContent + "|" + actsin.hidden')
        if (txt !== 'argonauta 99.1.0 está disponible|Descargar|2|1|<img src=x onerror="document.title=1">|true') throw new Error(txt) // el enlace a una sección que no existe, fuera
        await enT('sig.click(), 1'); await until(() => opened[0] === 'https://github.com/axelroman-dev/argonauta/releases/tag/v99.1.0', 'abre la página del release')
        await cerrarV()
        // ya se mostró: al consultar otra vez (también la de al abrir) solo queda el chip, y las novedades no se bajan de nuevo (Descargar también consultó)
        await version.check(true); await wait(500)
        if (tarjetaV().getVisible() || releases !== n + 3 || notasN !== m + 1) throw new Error(`otra vez en grande, o consultas ${releases - n} y novedades ${notasN - m}`)
        await abrirV(); await enT('[...actl.querySelectorAll("a")].find(a => a.textContent === "Ver los atajos").click(), 1')
        const at = await until(() => view('atajos')?.getVisible() && view('atajos'), 'su enlace abre Atajos')
        if (tarjetaV().getVisible()) throw new Error('la tarjeta sigue abierta'); key(at.webContents, 'Escape'); await until(() => !at.getVisible(), 'ajustes cerrados')
        aj.setAviso('version', false); await version.check(true); await wait(500)
        if (releases !== n + 3) throw new Error('preguntó con el aviso apagado')
      } finally { await cerrarV(); shell.openExternal = real; delete process.env.ARGONAUTA_RELEASES; aj.setAviso('version', true); aj.save({ actualizacion: {} }); for (const w of require('./src/comun').wins) w.soon() }
    })
    await check('Ctrl+Shift+N abre la página en una ventana aislada', async () => {
      await go(`${L}/dos`, 'Dos'); await js(wc(), 'localStorage.x = "1"'); shift('N')
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'ventana aislada')
      const wc2 = w2.contentView.children[1].webContents; await titled('Dos', wc2)
      if (await wc2.executeJavaScript('localStorage.x ?? "vacío"') !== 'vacío') throw new Error('comparte el storage')
      const e = await wc2.executeJavaScript('document.documentElement.dataset.din') // sesión temporal: también con extensiones
      if (e !== 'dinamico') throw new Error(`sin la extensión en la sesión temporal: ${e}`)
      // sin chip en la segunda fila: la pastilla «Aislada» con su línea morada, y su clic abre la tarjeta que explica qué es
      const tb = w2.contentView.children[0].webContents
      await until(async () => await tb.executeJavaScript('!pf.hidden && pf.classList.contains("iso") && pl.classList.contains("iso") && pf.innerText.includes("Aislada")'), 'pastilla de la aislada')
      if ((await chips(w2)).includes('aislada')) throw new Error('sigue el chip de la segunda fila')
      await tb.executeJavaScript('pf.click(), 1')
      await until(async () => { const v = view('info', w2); return v?.getVisible() && /Ventana aislada[\s\S]*No guarda/.test(await js(v.webContents, 'document.body.innerText')) }, 'tarjeta de la aislada')
      key(wc2, 'Escape')
      // como incógnito: un login que funciona no pregunta si guardar la clave, y la sesión se borra al cerrar la ventana
      await wc2.loadURL(`${L}/acceso`); await titled('Acceso', wc2)
      await wc2.executeJavaScript('u.value = "ana@x.com"; p.value = "s3cr3t"; document.querySelector("button").click(), 1'); await titled('Dentro', wc2)
      await wait(2500); if ((await tarjeta(w2)).includes('¿Guardar')) throw new Error('la aislada preguntó si guardar la clave')
      const s2 = wc2.session; await s2.cookies.set({ url: L, name: 'iso', value: '1' })
      key(wc2, 'W', ['control']); await until(() => w2.isDestroyed(), 'ventana cerrada')
      await until(async () => !(await s2.cookies.get({ name: 'iso' })).length, 'la sesión aislada se borra al cerrar')
    })
    await check('otra ventana con el mismo perfil: clic con la rueda en un enlace y Ctrl+Alt+N', async () => {
      await go(`${L}/dos`, 'Dos'); await js(wc(), 'localStorage.y = "2"')
      const others = () => BaseWindow.getAllWindows().filter(w => w !== win && !(w instanceof BrowserWindow))
      const opened = async (t, what) => {
        const w2 = await until(() => others()[0], what), wc2 = await until(() => w2.contentView.children[1]?.webContents, 'página')
        await titled(t, wc2)
        if (await wc2.executeJavaScript('localStorage.y') !== '2') throw new Error(`${what}: no comparte el perfil`)
        await wait(300); if ((await w2.contentView.children[0].webContents.executeJavaScript('document.body.textContent')).includes('↖')) throw new Error(`${what}: lleva el chip «↖», y la abrió el usuario`)
        key(wc2, 'W', ['control']); await until(() => w2.isDestroyed(), 'ventana cerrada')
      }
      const r = await js(wc(), 'JSON.stringify(a.getBoundingClientRect())').then(JSON.parse)
      for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: r.x + 10, y: r.y + 10, button: 'middle', clickCount: 1 })
      await opened('Seguro', 'ventana del clic con la rueda')
      if (wc().getTitle() !== 'Dos') throw new Error('la ventana original navegó')
      key(wc(), 'N', ['control', 'alt']); await opened('Dos', 'ventana de Ctrl+Alt+N')
    })
    await check('Ctrl+Shift+Supr borra los datos de este origen y no los de otro', async () => {
      await go(`http://127.0.0.1:${P}/dos`, 'Dos'); await js(wc(), 'localStorage.y = "otro"')
      await go(`${L}/`, 'Inicio'); await go(`http://127.0.0.1:${P}/dos`, 'Dos') // que quede guardado antes de seguir
      if (await js(wc(), 'localStorage.y') !== 'otro') throw new Error('localStorage no persistió (antes de borrar)')
      await go(`${L}/dos`, 'Dos'); await js(wc(), 'localStorage.x = "1"; document.cookie = "c=1"')
      shift('Delete'); await until(async () => /^Datos de localhost/m.test(await avisos()), 'aviso del borrado')
      await until(async () => await js(wc(), 'localStorage.x ?? "vacío"') === 'vacío', 'localStorage borrado')
      if (await js(wc(), 'document.cookie')) throw new Error('quedó la cookie')
      await go(`http://127.0.0.1:${P}/dos`, 'Dos')
      if (await js(wc(), 'localStorage.y') !== 'otro') throw new Error('borró los datos de otro origen')
    })
    await check('argo --reload recarga las ventanas de ese origen', async () => {
      await go(`${L}/dos`, 'Dos'); await js(wc(), 'window.marca = 1')
      const run = u => new Promise(ok => { const p = node([path.join(__dirname, 'main.js'), '--reload', u], { ARGONAUTA_APPDATA: dir }); let out = ''
        p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d); p.on('exit', c => ok([c, out.trim()])) })
      let [c, out] = await run('localhost:1')
      if (c !== 1 || !/ninguna/.test(out)) throw new Error(`con otro origen: ${c} «${out}»`)
      ;[c, out] = await run(`localhost:${P}`)
      if (c !== 0 || out !== 'argo: 1 ventana recargada') throw new Error(`${c} «${out}»`)
      await until(async () => await js(wc(), 'window.marca') === undefined, 'página recargada')
    })
    await check('Ctrl+Shift+D alterna prefers-color-scheme', async () => {
      const dark = () => js(wc(), 'matchMedia("(prefers-color-scheme: dark)").matches')
      shift('D'); await until(dark, 'oscuro'); await has('oscuro')
      shift('D'); await until(async () => !(await dark()), 'claro'); await has('claro')
      shift('D'); await hasnt('claro')
    })
    await check('Ctrl+Shift+M: móvil y tablet (toque y user-agent) y tamaños de escritorio', async () => {
      await go(`${L}/dos`, 'Dos'); const before = win.getContentSize(), ua = () => js(wc(), '[navigator.userAgent, navigator.maxTouchPoints, navigator.userAgentData.mobile]')
      const [, own] = await ua() // los puntos táctiles del equipo (con pantalla táctil no son 0)
      shift('M'); await until(() => pg().getBounds().width === 375, `ancho 375 (hay ${pg().getBounds().width})`)
      await until(async () => /^375 × .* · móvil/m.test(await avisos()), 'aviso del tamaño')
      await has('Móvil'); key(wc(), 'R', ['control']); await titled('Dos'); await wait(200)
      let [u, touch, mobile] = await ua()
      if (!/Android.*Mobile/.test(u) || !touch || !mobile) throw new Error(`móvil: ${u} ${touch} ${mobile}`)
      shift('M'); await has('Tablet'); key(wc(), 'R', ['control']); await wait(300); await titled('Dos')
      ;[u, touch, mobile] = await ua()
      if (!/Android/.test(u) || /Mobile/.test(u) || !touch || mobile) throw new Error(`tablet: ${u} ${touch} ${mobile}`)
      shift('M'); await hasnt('Tablet'); await until(() => pg().getBounds().width === 1280, 'ancho 1280')
      key(wc(), 'R', ['control']); await wait(300); await titled('Dos')
      ;[u, touch] = await ua(); if (/Android/.test(u) || touch !== own) throw new Error(`escritorio: ${u} ${touch} (sin emular, ${own})`)
      shift('M'); win.setContentSize(...before); await until(() => pg().getBounds().width === before[0], 'tamaño original')
    })
    await check('Ctrl+Shift+S guarda una captura', async () => {
      const before = await clipboard.readText(), d = path.join(dir, 'argonauta')
      shift('S'); await until(() => fs.existsSync(d) && fs.readdirSync(d).some(f => f.endsWith('.png')), 'png guardado')
      await until(async () => /Captura copiada/.test(await avisos()), 'aviso')
      clipboard.writeText(before)
    })
    await check('Ctrl+Shift+O simula 3G lento y sin conexión', async () => {
      await go(`${L}/dos`, 'Dos'); shift('O'); await has('3G lento')
      shift('O'); await has('sin conexión'); shift('R'); await titled('No se pudo abrir la página')
      shift('O'); await hasnt('sin conexión'); key(wc(), 'R', ['control']); await titled('Dos')
    })
    await check('Ctrl+Shift+C simula una CPU lenta', async () => {
      shift('C'); await has('CPU 4×'); if (!wc().debugger.isAttached()) throw new Error('sin debugger')
      shift('C'); await has('CPU 6×'); shift('C'); await hasnt('CPU')
    })
    await check('Ctrl+Alt+U: guardar la sesión con un nombre y volver a ella (cookies HttpOnly y storage)', async () => {
      const pal = () => win.contentView.children.find(v => v.webContents.getURL().endsWith('#paleta'))
      const type = async t => { await until(() => pal().getVisible(), 'sesiones visibles'); await wait(200); await js(pal().webContents, `i.value = ${JSON.stringify(t)}; i.oninput(); 1`) }
      const enter = () => key(pal().webContents, 'Return')
      await go(`${L}/entrar?u=ana`, 'Entró'); await js(wc(), 'localStorage.rol = "admin", 1'); await go(`${L}/quien`, 'Usuario ana')
      key(wc(), 'U', ['control', 'alt']); await type('admin'); enter()
      const F = path.join(dir, 'argonauta', 'sesiones.json'), saved = () => { try { return JSON.parse(fs.readFileSync(F, 'utf8')) } catch { return {} } }
      await until(() => Object.values(saved()).some(h => h.admin?.cookies?.some(c => c.name === 'u' && c.value === 'ana' && c.httpOnly)), 'sesión «admin» guardada con la cookie HttpOnly')
      if (process.platform !== 'win32' && (fs.statSync(F).mode & 0o077)) throw new Error('sesiones.json no tiene permisos 600')
      // otro usuario, y de vuelta a «admin»: la cookie y el localStorage de entonces
      await go(`${L}/entrar?u=beto`, 'Entró'); await js(wc(), 'localStorage.rol = "vendedor", 1'); await go(`${L}/quien`, 'Usuario beto')
      key(wc(), 'U', ['control', 'alt']); await type('admin')
      if (!(await js(pal().webContents, 'shown.map(x => x.n).join("|")')).startsWith('Cambiar a «admin»|Reemplazar «admin»')) throw new Error('con un nombre que ya existe, primero cambiar y después reemplazar')
      enter(); await titled('Usuario ana')
      if (await js(wc(), 'localStorage.rol') !== 'admin') throw new Error('no volvió el localStorage')
      // Shift+Supr la borra
      key(wc(), 'U', ['control', 'alt']); await type('adm'); key(pal().webContents, 'Delete', ['shift'])
      await until(() => !Object.values(saved()).some(h => h.admin), 'sesión borrada'); key(pal().webContents, 'Escape')
    })
    await check('sesiones guardadas: con IndexedDB, también con la base abierta, y sin tocar lo de las guardadas antes', async () => {
      const x = require('./src/indexeddb'), M = require('./src/sesiones').de(''), F = path.join(dir, 'argonauta', 'sesiones.json'), antes = fs.existsSync(F) ? fs.readFileSync(F) : null
      await go(`${L}/quien?idb`, '').catch(() => {}); await go(`${L}/dos`, 'Dos')
      const pon = (n, v, uid) => js(wc(), `new Promise((ok, no) => { const r = indexedDB.open(${JSON.stringify(n)}, ${v}); r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('kv')) { d.createObjectStore('kv', { keyPath: 'k' }).createIndex('por', 'v.uid'); d.createObjectStore('suelto', { autoIncrement: true }) } }
        r.onerror = no; r.onsuccess = () => { window.abierta = r.result; const t = r.result.transaction(['kv', 'suelto'], 'readwrite'); t.objectStore('kv').clear(); t.objectStore('suelto').clear()
          t.objectStore('kv').put({ k: 'user', v: { uid: ${JSON.stringify(uid)}, cuando: new Date(5), bytes: new Uint8Array([1, 2, 255]), m: new Map([['a', new Set([1])]]), nada: undefined, $: 'raro', lista: [1n, -0, NaN] } }); for (let i = 0; i < 450; i++) t.objectStore('suelto').put(${JSON.stringify(uid)} + i); t.oncomplete = () => ok(1) } })`)
      const lee = n => js(wc(), `new Promise((ok, no) => { const r = indexedDB.open(${JSON.stringify(n)}); r.onerror = no; r.onsuccess = () => { const d = r.result, t = d.transaction(['kv', 'suelto']), a = t.objectStore('kv').index('por').getAll(), b = t.objectStore('suelto').getAll(), c = t.objectStore('suelto').getAllKeys(); t.oncomplete = () => { d.close(); const v = a.result[0]?.v
          ok(!v ? 'vacía' : [v.uid, v.cuando.getTime(), [...v.bytes], v.m.get('a').has(1), 'nada' in v, v.$, typeof v.lista[0], Object.is(v.lista[1], -0), Number.isNaN(v.lista[2]), b.result.length, b.result[449], c.result[0]].join('|')) } } })`)
      const s = wc().session, u = `${L}/dos`
      try {
        await pon('firebase', 3, 'ana'); const espera = await lee('firebase'); if (!/^ana\|5\|1,2,255\|true\|true\|raro\|bigint\|true\|true\|450\|ana449/.test(espera)) throw new Error(espera)
        const g = await M.save(wc(), s, u, 'ana'); if (g.falta.length) throw new Error('falta ' + g.falta)
        if (process.platform !== 'win32' && (fs.statSync(F).mode & 0o077)) throw new Error('permisos')
        await pon('firebase', 3, 'beto'); await pon('otra', 1, 'beto') // la página sigue con sus conexiones abiertas
        if ((await M.load(wc(), s, u, 'ana')).length) throw new Error('no se pudo restaurar'); if (await lee('firebase') !== espera) throw new Error(await lee('firebase')); if (await lee('otra') !== 'vacía') throw new Error('quedó lo del otro usuario')
        await js(wc(), `abierta.close(), new Promise(ok => { indexedDB.deleteDatabase('firebase').onsuccess = ok }).then(() => 1)`).catch(() => {}); await go(`${L}/quien`, '').catch(() => {}); await go(u, 'Dos'); await js(wc(), `new Promise(ok => { indexedDB.deleteDatabase('firebase').onsuccess = () => ok(1) })`)
        await M.load(wc(), s, u, 'ana'); if (await lee('firebase') !== espera) throw new Error('no la creó de nuevo')
        const j = JSON.parse(fs.readFileSync(F, 'utf8')); delete j[new URL(L).host].ana.idb; fs.writeFileSync(F, JSON.stringify(j)); await pon('firebase', 3, 'zoe'); await M.load(wc(), s, u, 'ana'); if (!/^zoe/.test(await lee('firebase'))) throw new Error('una guardada antes borró IndexedDB')
        await js(wc(), `(async () => { const k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']); await new Promise(ok => { const r = indexedDB.open('llave', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => { const t = r.result.transaction('k', 'readwrite'); t.objectStore('k').put(k, 1); t.oncomplete = () => { r.result.close(); ok() } } }) ; return 1 })()`)
        const l = await x.leer(wc()); if (l.falta.join() !== 'llave' || !l.bases.some(b => b.n === 'firebase')) throw new Error('una CryptoKey: ' + l.falta)
      } finally {
        if (antes) fs.writeFileSync(F, antes); else fs.rmSync(F, { force: true })
        await go(`${L}/quien`, '').catch(() => {}); await js(wc(), `indexedDB.databases().then(l => { for (const b of l) indexedDB.deleteDatabase(b.name); return 1 })`)
      }
    })
    await check('Ajustes › Sesiones: renombrar, usar en esta ventana y borrar', async () => {
      const F = path.join(dir, 'argonauta', 'sesiones.json'), saved = () => JSON.parse(fs.readFileSync(F, 'utf8'))
      await go(`${L}/entrar?u=zoe`, 'Entró'); await go(`${L}/quien`, 'Usuario zoe'); const h = new URL(L).host
      const ck = v => ({ name: 'u', value: v, domain: new URL(L).hostname, hostOnly: true, path: '/', secure: false, httpOnly: true, session: true })
      fs.writeFileSync(F, JSON.stringify({ [h]: { a: { cookies: [ck('ana')], local: [], session: [], fecha: new Date().toISOString() }, b: { cookies: [ck('beto')], local: [], session: [] } }, 'otro:1': { c: { cookies: [] } } }), { mode: 0o600 })
      key(wc(), ',', ['control']); const any = await until(() => win.contentView.children.find(v => require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop()) && v.getVisible()), 'ajustes')
      await js(any.webContents, 'document.querySelector("nav [data-s=sesiones]")?.click(), 1')
      const sec = await until(() => win.contentView.children.find(v => v.webContents.getURL().endsWith('#sesiones') && v.getVisible()), 'sección Sesiones')
      await until(async () => (await js(sec.webContents, 'rows.textContent')).includes('esta ventana'), 'con el sitio de esta ventana')
      if (!(await js(sec.webContents, 'document.querySelector(".h").textContent')).startsWith(h)) throw new Error('el sitio de esta ventana no va primero')
      // renombrar «a» a «admin»; a un nombre que ya existe, no
      await js(sec.webContents, '{ const n = document.querySelector(".r input"); n.value = "admin"; n.dispatchEvent(new Event("change")) } 1')
      await until(() => saved()[h].admin && !saved()[h].a, 'renombrada en sesiones.json')
      await until(async () => (await js(sec.webContents, '[...document.querySelectorAll(".r input")].map(i => i.value).join()')) === 'admin,b,c', 'renombrada en la lista')
      await js(sec.webContents, '{ const n = document.querySelectorAll(".r input")[1]; n.value = "admin"; n.dispatchEvent(new Event("change")) } 1')
      await until(async () => /ya hay una sesión «admin»/.test(await js(sec.webContents, 'st.textContent')), 'no pisa otra con el mismo nombre')
      if (!saved()[h].b) throw new Error('se perdió la sesión «b»')
      // borrar «b», con confirmación
      await js(sec.webContents, 'document.querySelectorAll(".r")[1].querySelector("button[title=Borrar]").click(), 1')
      await js(sec.webContents, 'document.querySelector(".cf .rm").click(), 1')
      await until(() => !saved()[h].b, 'borrada'); if (!saved()['otro:1']) throw new Error('borró la de otro sitio')
      // «Usar»: solo en las de este sitio; carga la cookie y recarga
      if (!await js(sec.webContents, 'document.querySelectorAll(".r")[1].querySelector(".pri").disabled')) throw new Error('«Usar» activo en una sesión de otro sitio')
      await js(sec.webContents, 'document.querySelector(".r .pri").click(), 1'); await titled('Usuario ana')
      if (sec.getVisible()) throw new Error('los ajustes siguen abiertos')
      fs.rmSync(F)
    })
    await check('nombre del puerto: sin nombre, la URL entera con el puerto en verde; con nombre, su marca antes de la URL; desde el inspector y quitarlo', async () => {
      const pal = () => win.contentView.children.find(v => v.webContents.getURL().endsWith('#paleta')), T = c => js(title.webContents, c)
      const lo = () => T('getComputedStyle(lo).display === "none" || lo.hidden ? "" : lo.textContent'), A = path.join(dir, 'argonauta', 'ajustes.json'), h = new URL(L).host
      await go(`${L}/dos`, 'Dos'); await until(async () => (await lo()) === '' && await T('u.textContent') === `${h}/dos`, 'sin marca: la URL entera')
      if (await T('u.querySelector(".pu").textContent') !== `:${P}` || await T('getComputedStyle(u.querySelector(".lh")).color') !== 'rgb(129, 201, 149)') throw new Error('el host en verde y el puerto resaltado')
      // desde el inspector de la URL (clic derecho en la URL)
      await T('u.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })), 1'); const ins = await until(() => view('inspector')?.getVisible() && view('inspector'), 'el inspector')
      await until(() => js(ins.webContents, '!nombrar.hidden'), 'Darle un nombre'); await js(ins.webContents, 'nombrar.click(), 1'); await until(() => pal()?.getVisible(), 'paleta del nombre'); await wait(200)
      await js(pal().webContents, 'i.value = "Panel"; i.oninput(); 1'); key(pal().webContents, 'Return')
      await until(async () => (await lo()) === 'Panel' && await T('u.textContent') === `${h}/dos`, 'marca «Panel» y la URL entera')
      if (JSON.parse(fs.readFileSync(A, 'utf8')).nombres?.[h] !== 'Panel') throw new Error('sin el nombre en ajustes.json')
      // sin la URL a la vista, la marca dice también el puerto
      require('./src/ajustes').setUrlMode('nunca'); await until(async () => (await lo()) === `Panel · ${P}`, `marca «Panel · ${P}» sin la URL`)
      require('./src/ajustes').setUrlMode('siempre'); await until(async () => (await lo()) === 'Panel', 'de vuelta')
      await T('lo.click(), 1'); await until(() => pal().getVisible(), 'paleta del nombre otra vez'); await wait(200)
      if (!(await js(pal().webContents, 'shown[0]?.n')).startsWith('Quitar el nombre')) throw new Error('sin la opción de quitarlo')
      key(pal().webContents, 'Return'); await until(async () => (await lo()) === '', 'sin nombre, sin marca')
    })
    await check('restaurar las ventanas de la última vez (ventanas.json), desde una ventana en blanco', async () => {
      const F = path.join(dir, 'argonauta', 'ventanas.json')
      fs.writeFileSync(F, JSON.stringify({ fecha: new Date().toISOString(), list: [{ url: `${L}/dos`, perfil: '', entries: null }, { url: `${L}/`, perfil: '', entries: null },
        { url: `${L}/errores`, perfil: 'quedo', entries: null }, { url: `${L}/editor`, perfil: 'borrado', entries: null }] }), { mode: 0o600 })
      fs.mkdirSync(path.join(dir, 'argonauta', 'perfiles', 'quedo', 'config'), { recursive: true }) // una vuelve a su perfil; la de uno que ya no existe, no se abre
      const others = () => BaseWindow.getAllWindows().filter(w => w !== win && !(w instanceof BrowserWindow) && !w.isDestroyed())
      key(wc(), 'N', ['control']); const blank = await until(() => others()[0], 'ventana en blanco')
      const bar = await until(() => blank.contentView.children.find(v => v.webContents.getURL().endsWith('#barra') && v.getVisible()), 'barra')
      // con otra ventana abierta no se ofrece (solo al empezar); desde la paleta, sí
      if (await bar.webContents.executeJavaScript('rs.classList.contains("si")')) throw new Error('ofrece restaurar con otra ventana abierta')
      key(bar.webContents, 'P', ['control', 'shift'])
      const pal = await until(() => blank.contentView.children.find(v => v.webContents.getURL().endsWith('#paleta') && v.getVisible()), 'paleta')
      await wait(200); await pal.webContents.executeJavaScript('i.value = "restaurar ventanas"; i.oninput(); 1'); key(pal.webContents, 'Return')
      await until(() => blank.isDestroyed(), 'la ventana en blanco se cierra')
      const titles = async () => (await Promise.all(others().map(w => until(() => w.contentView.children[1]?.webContents, 'página')))).map(w => w.getTitle()).sort().join()
      await until(async () => (await titles()) === 'Dos,Errores,Inicio', 'las tres ventanas restauradas')
      if ([...require('./src/comun').wins].map(w => `${w.P}:${w.title()}`).filter(x => /Errores/.test(x)).join() !== 'quedo:Errores' || fs.existsSync(path.join(dir, 'argonauta', 'perfiles', 'borrado'))) throw new Error('cada una en su perfil')
      for (const w of others()) w.close(); await until(() => !others().length, 'cerradas')
      // el botón del inicio, apagado por defecto; la elección en Ajustes › General: en blanco, ofrecerlas o seguir donde lo dejaste
      const aj = require('./src/ajustes'), [yo] = require('./src/comun').wins; if (aj.prefs.restaurar) throw new Error('encendido por defecto')
      yo.ajustes('general'); const g = await until(() => view('general')?.getVisible() && view('general'), 'General'), sel = () => js(g.webContents, 'alab.querySelector(".on")?.dataset.v')
      await until(async () => await sel() === 'blanco', 'en blanco'); await js(g.webContents, 'alab.querySelector("[data-v=ofrecer]").click(), 1'); await until(async () => aj.prefs.restaurar === true && await sel() === 'ofrecer', 'ofrecerlas')
      await js(g.webContents, 'alab.querySelector("[data-v=seguir]").click(), 1'); await until(async () => aj.prefs.restaurar === 'seguir' && await sel() === 'seguir', 'seguir donde lo dejaste')
      await js(g.webContents, 'alab.querySelector("[data-v=blanco]").click(), 1'); await until(async () => aj.prefs.restaurar === undefined && await sel() === 'blanco', 'de vuelta')
      aj.save({ restaurar: undefined }); key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'cerrado')
      // si la última que se cerró no tenía nada que reabrir (una en blanco), la próxima vez no se ofrece lo de antes, ni lo más viejo de un perfil
      const vs = require('./src/ventanas'), Q = path.join(dir, 'argonauta', 'perfiles', 'quedo', 'config', 'ventanas.json')
      try {
        fs.writeFileSync(Q, JSON.stringify({ fecha: new Date(Date.now() - 60000).toISOString(), list: [{ url: `${L}/errores`, perfil: 'quedo', entries: null }] }), { mode: 0o600 })
        vs.keep([{ url: `${L}/dos`, perfil: '', entries: null }], true); if (vs.last('')?.list[0].url !== `${L}/dos`) throw new Error('keep')
        vs.vaciar('', true); if (vs.last('') !== null) throw new Error('ofrece lo de antes: ' + JSON.stringify(vs.last('')))
        if (vs.last('quedo')?.list.length !== 1) throw new Error('vaciar el principal tocó el perfil')
        vs.vaciar('quedo', false); if (vs.last('quedo') !== null) throw new Error('el perfil')
      } finally { fs.rmSync(Q, { force: true }); fs.rmSync(F, { force: true }) }
    })
    await check('marcadores: Ctrl+D (nombre, URL y carpeta: nueva, anidada; editar y mover), la estrella, el buscador con ✎, las tarjetas y Ajustes › Marcadores', async () => {
      const F = path.join(dir, 'argonauta', 'marcadores.json'), saved = () => { try { return JSON.parse(fs.readFileSync(F, 'utf8')) } catch { return null } }
      const fm = () => view('marcar'), fj = c => js(fm().webContents, c)
      const form = async () => { await until(() => fm()?.getVisible(), 'formulario visible'); await until(() => fj('document.activeElement === n && u.value !== ""'), 'formulario listo') }
      const star = () => js(title.webContents, 'JSON.stringify([mk.hidden, mk.className])').then(JSON.parse)
      await go(`${L}/dos`, 'Dos'); await until(async () => JSON.stringify(await star()) === '[false,"nv"]', 'estrella vacía')
      key(wc(), 'D', ['control']); await form()
      const f0 = await fj('JSON.stringify([ti.textContent, n.value, u.value, f.value, quitar.hidden])')
      if (f0 !== JSON.stringify(['Nuevo marcador', 'Dos', `${L}/dos`, '', true])) throw new Error('formulario nuevo: ' + f0)
      if (await fj('quitar.offsetParent !== null')) throw new Error('«Quitar» visible en uno nuevo')
      key(fm().webContents, 'Return')
      await until(() => JSON.stringify(saved()) === JSON.stringify([{ nombre: 'Dos', url: `${L}/dos` }]), 'guardada sin carpeta')
      await until(async () => (await star())[1] === 'nv on', 'estrella llena'); if (fm().getVisible()) throw new Error('el formulario quedó abierto')
      // en una carpeta nueva, dentro de otra («A/B»), con otro nombre
      await go(`${L}/editor`, 'Editor'); key(wc(), 'D', ['control']); await form()
      await fj('n.value = "Editor X"; f.value = NUEVA; f.onchange(); nueva.value = "Trabajo/API"; document.getElementById("guardar").click(), 1')
      await until(() => saved()?.[1]?.carpeta === 'Trabajo' && saved()[1].marcadores[0].carpeta === 'API' && saved()[1].marcadores[0].marcadores[0]?.url === `${L}/editor`, 'en Trabajo › API')
      if (saved()[1].marcadores[0].marcadores[0].nombre !== 'Editor X') throw new Error('sin el nombre elegido')
      // otra vez Ctrl+D: ya está guardada; se edita (nombre) y se mueve a otra carpeta
      key(wc(), 'D', ['control']); await form()
      const f1 = await fj('JSON.stringify([ti.textContent, n.value, f.value, quitar.hidden, [...f.options].map(o => o.textContent.trim()).join("|")])')
      if (f1 !== JSON.stringify(['Editar marcador', 'Editor X', '["Trabajo","API"]', false, 'Sin carpeta|Trabajo|API|+ Carpeta nueva…'])) throw new Error('formulario de edición: ' + f1)
      await fj('n.value = "Editor"; f.value = \'["Trabajo"]\'; document.getElementById("guardar").click(), 1')
      await until(() => saved()[1].marcadores[1]?.url === `${L}/editor` && saved()[1].marcadores[1].nombre === 'Editor' && !saved()[1].marcadores[0].marcadores.length, 'movida a Trabajo')
      // la URL también se edita: en su lugar, sin duplicarla
      key(wc(), 'D', ['control']); await form(); await fj(`u.value = "${L}/editor?v=2"; document.getElementById("guardar").click(), 1`)
      await until(() => saved()[1].marcadores[1]?.url === `${L}/editor?v=2`, 'URL editada'); if (JSON.stringify(saved()).includes(`${L}/editor"`)) throw new Error('quedó la URL vieja')
      const m = saved(); m[1].marcadores[1].url = `${L}/editor`; fs.writeFileSync(F, JSON.stringify(m)) // como estaba
      await go(`${L}/dos`, 'Dos'); await go(`${L}/editor`, 'Editor') // la estrella se pinta de nuevo
      // el buscador (Ctrl+Shift+B): solo marcadores, por carpeta, sin tildes; Ctrl+L los muestra en su grupo, encima del historial (hasta 3)
      await go(`http://externo.test:${P}/`, 'Inicio'); await until(async () => (await star())[1] === 'nv', 'estrella vacía fuera')
      key(wc(), 'L', ['control']); const bar = await until(() => view('barra')?.getVisible() && view('barra'), 'barra visible')
      await js(bar.webContents, 'i.select(), 1'); bar.webContents.insertText('trabajo'); await wait(200)
      if (!await js(bar.webContents, 'shown.length > 0 && shown.length <= 3 && shown.every(x => x.mk)')) throw new Error('Ctrl+L: los de la carpeta Trabajo, en su grupo')
      key(bar.webContents, 'Escape'); await until(() => !bar.getVisible(), 'barra oculta')
      shift('B'); const mkv = await until(() => view('marcadores-buscar')?.getVisible() && view('marcadores-buscar'), 'buscador visible')
      const mb = c => js(mkv.webContents, c)
      // el favicon: el de la página marcada (el SVG, en PNG de 32 px), en el buscador
      const ics = () => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'argonauta', 'iconos.json'), 'utf8')) } catch { return {} } }, hL = new URL(L).host
      await until(() => ics()[hL]?.startsWith('data:image/png;base64,'), 'iconos.json con el de localhost')
      const pixel = await js(title.webContents, `new Promise(r => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'), g = c.getContext('2d'); g.drawImage(i, 0, 0); r([i.width, ...g.getImageData(16, 16, 1, 1).data].join()) }; i.src = ${JSON.stringify(ics()[hL])} })`)
      if (pixel !== '32,224,32,32,255') throw new Error('favicon: ' + pixel)
      await until(() => mb('[...document.querySelectorAll(".m .fv")].filter(e => e.style.backgroundImage.startsWith("url(") && !e.dataset.l).length === 2'), 'favicons en el buscador')
      if (await mb('favicon("https://www.ejemplo.com/x").dataset.l') !== 'E') throw new Error('sin favicon, la inicial')
      await until(async () => await mb('document.querySelectorAll(".m").length') === 2, 'los dos marcadores')
      if (await mb('[...l.children].map(e => e.className === "g" ? "#" + e.textContent : e.querySelector("b").textContent).join("|")') !== '#Sin carpeta|Dos|#Trabajo|Editor') throw new Error('agrupados por carpeta')
      await mb('i.value = "trabájo edit"; i.oninput(), 1')
      if (await mb('shown.map(x => x.u).join()') !== `${L}/editor`) throw new Error('la búsqueda no filtra')
      key(mkv.webContents, 'F2'); await form() // ✎ o F2: el formulario de ese marcador
      if ((await fj('ti.textContent + " " + u.value')) !== `Editar marcador ${L}/editor`) throw new Error('F2 no abre el marcador')
      key(fm().webContents, 'Escape'); await until(() => !fm().getVisible(), 'formulario cerrado')
      shift('B'); await until(() => mkv.getVisible(), 'buscador'); await mb('i.value = "trabájo edit"; i.oninput(), 1')
      key(mkv.webContents, 'Return'); await titled('Editor'); await until(() => !mkv.getVisible(), 'se cierra al abrir')
      shift('B'); await until(() => mkv.getVisible(), 'buscador otra vez'); await mb('org.click(), 1') // «Organizar…»: los ajustes
      const sec = await until(() => view('marcadores')?.getVisible() && view('marcadores'), 'Ajustes › Marcadores')
      if (mkv.getVisible()) throw new Error('el buscador quedó encima de los ajustes')
      const se = c => js(sec.webContents, c)
      await until(async () => await se('document.querySelectorAll(".r").length') === 4, 'Dos, Trabajo, API y Editor'); if (await se('document.querySelectorAll(".r .fv[style]").length') !== 2) throw new Error('favicons en los ajustes')
      await se('{ const n = document.querySelector(".r input"); n.value = "La dos"; n.oninput() } 1')
      await until(() => saved()[0].nombre === 'La dos', 'renombrada')
      await se('move(list[1].marcadores[1], list[0], "antes"), move(list[2].marcadores[0], null), 1') // Editor al principio; API afuera, al final
      await until(() => JSON.stringify(saved().map(x => x.nombre ?? x.carpeta)) === '["Editor","La dos","Trabajo","API"]', 'movidos')
      if (await se('move(list[3], list[3], "dentro")')) throw new Error('una carpeta dentro de sí misma')
      await se('q.value = "dos"; q.oninput(); document.querySelector(".r button[title^=Abrir]").click(), 1')
      await titled('Dos'); await until(() => !sec.getVisible(), 'el panel se cierra al abrir uno')
      await until(async () => (await star())[1] === 'nv on', 'estrella llena en la guardada')
      // quitarla con Ctrl+D
      key(wc(), 'D', ['control']); await form(); await fj('quitar.click(), 1')
      await until(() => !JSON.stringify(saved()).includes(`${L}/dos"`), 'quitada'); await until(async () => (await star())[1] === 'nv', 'estrella vacía')
      // la ventana en blanco: tarjetas por carpeta debajo de la barra (las carpetas vacías no), y un clic abre
      key(wc(), 'N', ['control'])
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow) && view('barra', w)?.getVisible()), 'ventana en blanco')
      const b2 = view('barra', w2), bj = c => js(b2.webContents, c)
      await until(async () => await bj('mk.classList.contains("si") && [...mk.querySelectorAll(".cd")].map(c => c.textContent).join("|")') === `★ MarcadoresEditorlocalhost:${P}/editor`, 'tarjeta con Editor'); if (!await bj('!!mk.querySelector(".fv[style]")')) throw new Error('favicon en la tarjeta')
      // la forma de los marcadores (del perfil): los botones de encima la cambian y queda guardada
      const vistaEn = v => bj(`vm.querySelector('[data-v=${v}]').dispatchEvent(new MouseEvent('mousedown')), 1`)
      if (await bj('mk.className') !== 'tarjetas si' || !await bj('vm.classList.contains("si") && vm.querySelector(".on").dataset.v === "tarjetas"')) throw new Error('tarjetas por defecto')
      await vistaEn('lista'); await until(() => require('./src/ajustes').prefs.marcadoresInicio === 'lista', 'lista, guardada en el perfil')
      if (await bj('mk.className') !== 'lista si') throw new Error('la lista no se aplicó')
      await vistaEn('iconos'); await until(() => require('./src/ajustes').prefs.marcadoresInicio === 'iconos', 'íconos, guardados')
      if (!await bj('mk.classList.contains("iconos") && getComputedStyle(mk.querySelector(".cd small")).display === "none"')) throw new Error('los íconos muestran la URL')
      await vistaEn('tarjetas'); await until(() => require('./src/ajustes').prefs.marcadoresInicio === undefined, 'de vuelta a tarjetas (sin guardar nada)')
      b2.webContents.insertText('x'); await until(async () => !(await bj('mk.classList.contains("si")')), 'al escribir, las tarjetas se ocultan')
      await bj('i.value = ""; i.oninput({}); mk.querySelector("a").dispatchEvent(new MouseEvent("mousedown", { button: 0 })), 1')
      await until(() => w2.contentView.children[1].webContents.getTitle() === 'Editor', 'abre el marcador (la vista se vuelve a crear con el perfil de localhost)')
      w2.close(); await until(() => w2.isDestroyed(), 'cerrada')
    })
    await check('visitas por sitio (las recargas y las páginas del mismo sitio no cuentan), los marcadores por nombre en la barra y «Más visitados» en el inicio', async () => {
      const hm = require('./src/historial'), E = `http://externo.test:${P}`, peso = k => hm.pesos()[k] || 0, LK = `localhost:${P}`
      await go(`${E}/dos`, 'Dos'); await wait(1100); const p0 = peso(LK) // al volver a localhost, una visita
      await go(`${L}/editor`, 'Editor'); await until(() => peso(LK) > p0 + 0.9, 'una visita a localhost'); const p1 = peso(LK)
      await go(`${L}/dos`, 'Dos'); wc().reload(); await titled('Dos'); await wait(1200)
      if (peso(LK) > p1 + 0.01) throw new Error('contó otra página del mismo sitio o la recarga')
      if (hm.sitio('https://mail.google.com/x') !== 'google.com' || hm.sitio('https://a.b.com.mx/') !== 'b.com.mx' || hm.sitio('http://192.168.1.5:3552/') !== '192.168.1.5:3552') throw new Error('el sitio de una URL')
      // un marcador a una IP se encuentra por su nombre, en su grupo y encima del historial
      const mk = require('./src/marcadores'); mk.add('http://127.0.0.1:9/login', 'Arcane', ['Homelab'])
      key(wc(), 'L', ['control']); const bar = await until(() => view('barra')?.getVisible() && view('barra'), 'barra'), bj = c => js(bar.webContents, c)
      await bj('i.select(), 1'); bar.webContents.insertText('arca')
      await until(async () => await bj('shown[0]?.mk && shown[0].u') === 'http://127.0.0.1:9/login', 'el marcador por su nombre')
      if (await bj('l.querySelector(".h b").textContent') !== 'Marcadores') throw new Error('sin el título del grupo')
      key(bar.webContents, 'Escape'); key(bar.webContents, 'Escape'); mk.remove('http://127.0.0.1:9/login')
      // «Más visitados» (apagado por defecto): encendido, en el inicio
      const ini = require('./src/inicio'); if (ini.masVisitados()) throw new Error('encendido por defecto'); ini.ponerMasVisitados(undefined, true)
      key(wc(), 'N', ['control'])
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow) && view('barra', w)?.getVisible()), 'ventana en blanco')
      const b2 = c => js(view('barra', w2).webContents, c)
      await until(async () => await b2('mv.classList.contains("si") && [...mv.querySelectorAll("b")].map(b => b.textContent).join()').then(t => String(t).includes(LK)), 'localhost entre los más visitados')
      ini.ponerMasVisitados(undefined, false); w2.close(); await until(() => w2.isDestroyed(), 'cerrada')
    })
    await check('Ctrl+Shift+T reabre la última ventana cerrada, con su historial', async () => {
      const t0 = wc().getTitle(); key(wc(), 'N', ['control', 'alt']) // otra ventana con esta página; navega dos veces y se cierra
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'otra ventana')
      const wc2 = await until(() => w2.contentView.children[1]?.webContents, 'página'); await titled(t0, wc2)
      await wc2.loadURL(`${L}/errores`); await titled('Errores', wc2); await wc2.loadURL(`${L}/`); await titled('Inicio', wc2)
      wc2.navigationHistory.goBack(); await titled('Errores', wc2)
      key(wc2, 'W', ['control']); await until(() => w2.isDestroyed(), 'cerrada')
      shift('T')
      const w3 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'reabierta')
      const wc3 = await until(() => w3.contentView.children[1]?.webContents, 'página'); await titled('Errores', wc3)
      await until(() => [...require('./src/comun').wins].some(w => w.tiene(wc3) && w.title() === 'Errores'), 'con su título en la barra de tareas')
      await until(() => wc3.navigationHistory.canGoBack() && wc3.navigationHistory.canGoForward(), 'con atrás y adelante')
      key(wc3, 'W', ['control']); await until(() => w3.isDestroyed(), 'cerrada otra vez')
      shift('T'); const w4 = await until(() => BaseWindow.getAllWindows().find(w => w !== win && !(w instanceof BrowserWindow)), 'reabierta otra vez')
      w4.close(); await until(() => w4.isDestroyed(), 'cerrada')
    })
    await check('Ctrl+Shift+G cambia el idioma y la zona horaria', async () => {
      const tz = () => js(wc(), '[Intl.DateTimeFormat().resolvedOptions().timeZone, Intl.DateTimeFormat().resolvedOptions().locale, navigator.language].join()')
      await go(`${L}/dos`, 'Dos'); const sys = await tz()
      shift('G'); await has('en-US · Nueva York'); await until(async () => (await tz()).startsWith('America/New_York,en-US'), 'Nueva York')
      for (const r of ['es-ES · Madrid', 'en-GB · UTC', 'ja-JP · Tokio']) { shift('G'); await has(r) }
      key(wc(), 'R', ['control']); await wait(300); await titled('Dos')
      await until(async () => await tz() === 'Asia/Tokyo,ja-JP,ja-JP', `Tokio y ja-JP (hay ${await tz()})`)
      for (const r of ['hi-IN · Calcuta', 'ar-EG · El Cairo']) { shift('G'); await has(r) }
      shift('G'); await hasnt('El Cairo'); key(wc(), 'R', ['control']); await wait(300); await titled('Dos')
      await until(async () => await tz() === sys, `la región del sistema (hay ${await tz()})`)
    })
    await check('bloqueos.json bloquea las URLs que coinciden, en todos los sitios o en uno', async () => {
      fs.writeFileSync(path.join(dir, 'argonauta', 'bloqueos.json'), JSON.stringify({ '*': ['*/bloqueado*'], [`localhost:${P}`]: ['*/api/caida'] }))
      await go(`${L}/dos`, 'Dos'); await has('Bloqueadas: 0')
      const r = await js(wc(), `Promise.all(['/bloqueado.js', '/api/caida', '/dos'].map(u => fetch(u).then(r => r.ok, () => 'bloqueada'))).then(JSON.stringify)`)
      if (r !== '["bloqueada","bloqueada",true]') throw new Error(r)
      await has('Bloqueadas: 2')
      fs.rmSync(path.join(dir, 'argonauta', 'bloqueos.json')); await go(`${L}/dos`, 'Dos'); await hasnt('Bloqueadas')
    })
    await check('Ctrl+Shift+Alt+S captura la página entera', async () => {
      const d = path.join(dir, 'argonauta'), pngs = () => fs.readdirSync(d).filter(f => f.endsWith('.png')), before = pngs()
      await go(`${L}/larga`, 'Larga'); key(wc(), 'S', ['control', 'shift', 'alt'])
      const f = await until(() => pngs().find(f => !before.includes(f)), 'png nuevo')
      const { height } = require('electron').nativeImage.createFromPath(path.join(d, f)).getSize()
      if (height < 3000) throw new Error(`alto ${height}`)
      await until(async () => /Página entera copiada/.test(await avisos()), 'aviso')
      await go(`${L}/dos`, 'Dos')
    })
    await check('Ctrl+Shift+A: siempre encima (en Wayland, un aviso)', async () => {
      if (app.commandLine.getSwitchValue('ozone-platform') === 'wayland') {
        shift('A'); await until(async () => /Wayland/.test(await avisos()), 'aviso de Wayland')
        if (win.isAlwaysOnTop()) throw new Error('se marcó como encima'); return hasnt('encima')
      }
      shift('A'); await until(() => win.isAlwaysOnTop(), 'encima'); await has('encima')
      shift('A'); await until(() => !win.isAlwaysOnTop(), 'ya no'); await hasnt('encima')
    })
    await check('la página no responde: avisa, se recupera sola, «Recargar» la termina y la vuelve a abrir; un alert no cuenta', async () => {
      const C = require('./src/colgada').T, antes = { ...C }
      const boton = n => js(view('toast').webContents, `[...w.querySelectorAll('.c.on button')].find(b => b.textContent === '${n}').click(), 1`)
      // hasta que la página pinta, Chromium descarta los clics: se repite hasta que llegue
      const clic = async hacer => { await js(wc(), `window.n = 0; b.onclick = () => { if (n++) return; document.title = 'Clic'; setTimeout(() => { ${hacer} }, 60) }; 1`)
        await until(() => { if (wc().getTitle() === 'Clic') return true; for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: 50, y: 50, button: 'left', clickCount: 1 }) }, 'clic en la página'); await wait(300) } // ya bloqueada (o con el alert abierto)
      try {
        Object.assign(C, { ESPERA: 500, OTRA: 600 })
        await go(`${L}/bloquea`, 'Bloquea'); await clic('const f = Date.now() + 4000; while (Date.now() < f);'); key(wc(), 'a')
        await until(async () => /no responde/.test(await avisos()), 'aviso'); await boton('Esperar')
        await until(async () => !/no responde/.test(await avisos()), 'se fue el aviso'); await until(async () => /no responde/.test(await avisos()), 'vuelve a avisar')
        await until(async () => /volvió a responder/.test(await avisos()), 'se recuperó', 8000)
        await go(`${L}/bloquea`, 'Bloquea'); await clic('while (true);'); key(wc(), 'a')
        await until(async () => /no responde/.test(await avisos()), 'aviso de la bloqueada'); const pid = wc().getOSProcessId(); await boton('Recargar')
        await titled('Bloquea'); if (await js(wc(), 'typeof n') !== 'undefined' || wc().getOSProcessId() === pid) throw new Error('no se recargó')
        if (!wc().getURL().startsWith(L)) throw new Error('mostró el error: ' + wc().getURL().slice(0, 60))
        await until(async () => !/no responde/.test(await avisos()), 'sin el aviso al recargar')
        await clic('alert("hola"); document.title = "Cerrado"'); key(wc(), 'a'); await pregunta('hola'); await wait(1500)
        if (/no responde/.test(await avisos())) throw new Error('avisó con un alert abierto')
        await toca('Aceptar'); await titled('Cerrado')
        await clic('document.title = String(prompt("nombre"))'); await pregunta('nombre'); await wait(1500) // un prompt tampoco
        if (/no responde/.test(await avisos())) throw new Error('avisó con un prompt abierto'); await toca('Cancelar'); await titled('null')
      } finally { Object.assign(C, antes) }
    })
    await check('alert, confirm y prompt: con la tarjeta de argonauta; Enter, Esc, callar a la página, y navegar o cerrar con uno abierto', async () => {
      const d = () => view('dialogo').webContents, r = c => { const p = js(wc(), c); p.catch(() => {}); return p }, h = new URL(L).host
      await go(`${L}/dos`, 'Dos')
      let p = r('alert("uno\\ndos <b>tres</b>"), "sigue"'); await pregunta('uno\ndos <b>tres</b>'); await js(d(), 'window.gente = 0; addEventListener("pointerdown", e => { gente += e.isTrusted }, true); 1'); await pregunta(`${h} dice`)
      if (view('dialogo').getBounds().height !== pg().getBounds().height || await js(d(), 'document.querySelector("#b").children.length + "" + la.hidden') !== '1true') throw new Error('alert')
      key(d(), 'Return'); if (await p !== 'sigue') throw new Error('alert: ' + await p); await sinTarjeta()
      p = r('confirm("¿Borrar?")'); await pregunta('¿Borrar?'); await pregunta('No mostrar más mensajes'); key(d(), 'Escape'); if (await p !== false) throw new Error('Esc es cancelar')
      p = r('confirm("¿Otra?")'); await pregunta('¿Otra?'); await toca('Aceptar'); if (await p !== true) throw new Error('aceptar')
      p = r('prompt("Nombre", "ana")'); await pregunta('Nombre'); if (await js(d(), 'i.value + document.activeElement.id') !== 'anai') throw new Error('el valor y el foco')
      await js(d(), 'i.value = "eva \\"x\\" ñ", 1'); key(d(), 'Return'); if (await p !== 'eva "x" ñ') throw new Error('prompt: ' + await p)
      p = r('prompt("Nada")'); await pregunta('Nada'); await toca('Cancelar'); if (await p !== null) throw new Error('prompt cancelado')
      // callarla: lo siguiente se contesta solo, hasta navegar
      p = r('alert("pesada")'); await pregunta('pesada'); await js(d(), 'ca.checked = true'); await toca('Aceptar'); await p
      if (await r('[alert("x"), confirm("y"), prompt("z")].join()') !== ',false,' || await tarjeta()) throw new Error('sigue mostrándolos')
      // recargar con uno abierto lo quita, y la página nueva puede volver a preguntar
      await go(`${L}/`, 'Inicio'); r('alert("abierto")'); await pregunta('abierto'); wc().loadURL(`${L}/dos`).catch(() => {}); await titled('Dos'); await sinTarjeta()
      for (const [como, f] of [['Ctrl+R en la tarjeta', () => key(d(), 'R', ['control'])], ['el botón de recargar', () => js(title.webContents, 'console.log("arg:reload"), 1')]]) {
        await go(`${L}/cambios`, 'Cambios'); let otra = 0; r('alert("abierto"), alert("y otro")'); await pregunta('abierto'); wc().once('did-navigate', () => { otra = 1 }); f(); await until(() => otra, como + ' con un alert abierto'); await sinTarjeta(); await until(() => !wc().isLoading(), 'recargada')
      }
      p = r('confirm("de nuevo")'); await pregunta('de nuevo'); await toca('Cancelar'); if (await p !== false) throw new Error('tras navegar')
      // salió con argonauta en segundo plano: al volver, el teclado va a la tarjeta (la página detenida no lo recibe)
      p = r('alert("detrás")'); await pregunta('detrás'); let foco = 0; const dw = d(), real = [dw.isFocused, dw.focus, win.isFocused]
      dw.isFocused = () => false; dw.focus = () => { foco++ }; win.isFocused = () => true
      try { win.emit('focus'); await until(() => foco, 'el foco a la tarjeta al volver') } finally { [dw.isFocused, dw.focus, win.isFocused] = real }
      await toca('Aceptar'); await p
      if (await js(d(), 'gente')) throw new Error('alguien hizo clic en la tarjeta: la prueba no vale')
      // cerrar la ventana con uno abierto no la deja trabada
      const antes = new Set(BaseWindow.getAllWindows()); require('./src/comun').abrir.open(`${L}/dos`); const w = await until(() => BaseWindow.getAllWindows().find(x => !antes.has(x)), 'otra ventana')
      await titled('Dos', w.contentView.children[1].webContents); js(w.contentView.children[1].webContents, 'alert("me voy")').catch(() => {}); await pregunta('me voy', w); w.close(); await until(() => w.isDestroyed(), 'cerrada')
    })
    await check('compartir pantalla: la tarjeta con las fuentes, cancelar, y que otra vista la tape; en Wayland, la del portal', async () => {
      const { T } = require('./src/compartir'), real = { ...T }, vacia = require('electron').nativeImage.createFromBuffer(FOTO)
      const lista = [{ id: 'screen:1:0', name: 'Pantalla 1', thumbnail: vacia }, { id: 'window:2:0', name: 'Un editor', thumbnail: vacia, appIcon: vacia }]
      let elegida = null; const ev = c => js(view('compartir').webContents, c)
      const pide = () => js(wc(), 'navigator.mediaDevices.getDisplayMedia({ video: true }).then(s => { const r = s.getVideoTracks()[0].readyState; s.getTracks().forEach(t => t.stop()); return r }, e => e.name)')
      const tarjeta = () => until(async () => view('compartir')?.getVisible() && await ev('document.querySelectorAll(".f").length') === 2, 'tarjeta de compartir')
      try {
        Object.assign(T, { portal: false, fuentes: async () => lista, video: s => { elegida = s.id; return wc().mainFrame } }) // se captura la propia página
        await go(`${L}/dos`, 'Dos'); let p = pide(); await tarjeta()
        if (!/localhost/.test(await ev('h.textContent')) || !await ev('si.disabled')) throw new Error(await ev('c.textContent'))
        await ev('[...document.querySelectorAll(".f")].find(f => f.textContent.includes("Un editor")).click(), si.click(), 1')
        if (await p !== 'live' || elegida !== 'window:2:0') throw new Error(`${await p} ${elegida}`)
        await until(() => !view('compartir').getVisible(), 'se cierra al compartir')
        p = pide(); await tarjeta(); await ev('no.click(), 1'); if (await p === 'live') throw new Error('compartió al cancelar')
        p = pide(); await tarjeta(); key(view('compartir').webContents, 'Escape'); if (await p === 'live') throw new Error('compartió con Esc')
        p = pide(); await tarjeta(); key(wc(), 'P', ['control']); if (await p === 'live') throw new Error('compartió al abrir otra vista') // la tapa: se cancela
        await until(() => view('imprimir')?.getVisible(), 'imprimir'); key(view('imprimir').webContents, 'Escape')
        T.portal = true; p = pide(); if (await p !== 'live' || elegida !== 'screen:1:0' || view('compartir').getVisible()) throw new Error('portal')
        T.fuentes = async () => []; if (await pide() === 'live') throw new Error('compartió con el portal cancelado')
      } finally { Object.assign(T, real); await go(`${L}/`, 'Inicio') }
    })
    await check('ruta lenta: la petición va al servidor de verdad, después del retraso (a mano y desde Ajustes › Mocks)', async () => {
      const f = path.join(dir, 'argonauta', 'mocks.json'), ev = c => js(view('mocks').webContents, c)
      const pide = u => js(wc(), `(async () => { const t = performance.now(), r = await fetch('${u}', { method: 'POST', headers: { 'X-Va': 'si' } }), c = await r.text(); return [performance.now() - t, r.status, c] })()`)
      try {
        fs.writeFileSync(f, JSON.stringify({ [`localhost:${P}`]: [{ ruta: '/eco', real: true, retraso: 600 }] }))
        await go(`${L}/dos`, 'Dos'); await has('Rutas lentas: 1'); await hasnt('Mocks:')
        const [ms, st, c] = await pide('/eco'); if (ms < 590 || st !== 200 || JSON.parse(c)['x-va'] !== 'si') throw new Error(`${ms} ${st} ${c}`)
        if ((await pide('/api/falla'))[0] > 500) throw new Error('retrasó otra ruta')
        await has('1 petición')
        fs.rmSync(f); await go(`${L}/`, 'Inicio'); await hasnt('Rutas lentas');
        [...require('./src/comun').wins].find(w => w.win === win).ajustes('mocks'); await until(() => view('mocks')?.getVisible(), 'Ajustes › Mocks'); await until(() => ev('document.querySelectorAll(".add").length >= 2'), 'botones')
        await ev('[...document.querySelectorAll(".add")].find(b => /lenta/.test(b.textContent)).click(), 1')
        await ev('{ const e = document.querySelector(".ruta"); e.value = "/eco"; e.dispatchEvent(new Event("input")) } 1')
        const regla = () => JSON.parse(fs.readFileSync(f, 'utf8'))[`localhost:${P}`][0]
        await until(() => JSON.stringify(regla()) === '{"ruta":"/eco","real":true,"retraso":2000}', 'regla guardada'); await has('Rutas lentas: 1')
        if (!await ev('document.querySelectorAll(".r:not(.hd) input")[1].disabled')) throw new Error('el estado se puede cambiar')
        // de vuelta a una respuesta falsa, desde el detalle
        await ev('document.querySelector(".r:not(.hd) button[title^=Cuerpo]").click(); { const s = document.querySelector(".det select"); s.value = "json"; s.onchange() } 1')
        await until(() => !regla().real && JSON.stringify(regla().json) === '{}', 'vuelve a ser un mock'); await has('Mocks: 1 regla')
        await ev('document.querySelector("nav [data-s=general]").click()'); await until(() => view('general')?.getVisible(), 'General'); key(view('general').webContents, 'Escape')
      } finally { fs.rmSync(f, { force: true }); await go(`${L}/`, 'Inicio') }
    })
    await check('mocks.json responde las peticiones que coinciden (con CORS y retraso)', async () => {
      fs.writeFileSync(path.join(dir, 'argonauta', 'mocks.json'), JSON.stringify({ [`localhost:${P}`]: [
        { ruta: '/api/usuarios', metodo: 'GET', json: [{ id: 1 }] },
        { ruta: '/api/falla/*', estado: 500, texto: 'roto', retraso: 300 },
        { ruta: `http://127.0.0.1:${P}/api/otro`, json: { ok: true } },
        { ruta: '/dos', activo: false, texto: 'no debería verse' },
      ] }))
      await go(`${L}/dos`, 'Dos'); await has('Mocks: 3')
      const r = await js(wc(), `(async () => {
        const a = await (await fetch('/api/usuarios')).json(), t = performance.now(), f = await fetch('/api/falla/x?y=1')
        const o = await (await fetch('http://127.0.0.1:${P}/api/otro', { headers: { 'X-Prueba': '1' } })).json()
        return JSON.stringify([a, f.status, await f.text(), performance.now() - t >= 290, o, (await (await fetch('/dos')).text()).includes('<title>Dos')])
      })()`)
      if (r !== JSON.stringify([[{ id: 1 }], 500, 'roto', true, { ok: true }, true])) throw new Error(r)
      fs.rmSync(path.join(dir, 'argonauta', 'mocks.json')); await go(`${L}/`, 'Inicio'); await hasnt('Mocks')
    })
    await check('credenciales: el desplegable con muchas, para el teclado y el lector de pantalla (roles, la elegida anunciada y a la vista, arriba si no cabe)', async () => {
      const F = path.join(dir, 'argonauta', 'usuarios.json')
      fs.writeFileSync(F, JSON.stringify({ [`localhost:${P}`]: Array.from({ length: 30 }, (_, i) => ({ nombre: 'Rol ' + i, usuario: 'u' + i, clave: 'c' + i })) }), { mode: 0o600 })
      const iso = c => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: c }]), R = '__arg.raiz.getElementById'
      try {
        await go(`${L}/login`, 'Login'); await until(() => iso('!!window.__arg?.box'), 'el desplegable listo')
        await js(wc(), 'u.focus(), 1'); await until(() => iso('__arg.visible()'), 'abierto')
        const a = JSON.parse(await iso(`JSON.stringify((b => ({ rol: b.getAttribute('role'), op: b.querySelectorAll('[role=option]').length, sel: b.querySelector('[aria-selected=true]')?.textContent, baja: b.scrollHeight > b.clientHeight }))(${R}('b')))`))
        if (a.rol !== 'listbox' || a.op !== 30 || !/^u0/.test(a.sel) || !a.baja) throw new Error(JSON.stringify(a))
        await until(() => iso(`/^u0, Rol 0, 1 [/] 30$/.test(${R}('voz').textContent)`), 'anuncia la primera').catch(async e => { throw new Error(e.message + ': ' + await iso(`${R}('voz').textContent`)) })
        key(wc(), 'Up'); await until(() => iso(`/^u29, .*30 [/] 30$/.test(${R}('voz').textContent)`), 'flecha arriba: la última')
        const vista = await iso(`(() => { const b = ${R}('b'), s = b.querySelector('.s').getBoundingClientRect(), r = b.getBoundingClientRect(); return s.top >= r.top - 1 && s.bottom <= r.bottom + 1 })()`)
        if (!vista) throw new Error('la elegida no se ve')
        key(wc(), 'PageUp'); await until(() => iso(`/25 [/] 30$/.test(${R}('voz').textContent)`), 'de a cinco')
        key(wc(), 'Enter'); await until(() => js(wc(), 'u.value === "u24" && p.value === "c24"'), 'Enter rellena la elegida')
        // el campo al fondo de la ventana: se abre arriba
        await go(`${L}/login`, 'Login'); await until(() => iso('!!window.__arg?.box'), 'el desplegable listo')
        await js(wc(), 'Object.assign(u.style, { position: "fixed", bottom: "8px", left: "8px" }); u.focus(), 1'); await until(() => iso('__arg.visible()'), 'abierto')
        const arr = await iso('(() => { const r = __arg.box.getBoundingClientRect(), f = document.getElementById("u").getBoundingClientRect(); return r.bottom <= f.top + 1 && r.top >= 0 })()')
        if (!arr) throw new Error('no se abrió arriba: ' + await iso('JSON.stringify([__arg.box.getBoundingClientRect(), document.getElementById("u").getBoundingClientRect()])'))
      } finally { fs.rmSync(F, { force: true }) }
    })
    await check('credenciales: el desplegable del login se usa con el ratón (clic rellena, Shift+clic envía)', async () => {
      fs.writeFileSync(path.join(dir, 'argonauta', 'usuarios.json'), JSON.stringify({ [`localhost:${P}`]: [
        { nombre: 'Ana', usuario: 'ana', clave: 'a1' }, { nombre: 'Beto', usuario: 'beto', clave: 'b2' }] }), { mode: 0o600 })
      const pick = async (i, modifiers = []) => { // clic en el campo de usuario y luego en el ítem i, pasando por encima como un ratón
        const r = await js(wc(), 'JSON.stringify(u.getBoundingClientRect())').then(JSON.parse)
        for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: r.x + 5, y: r.y + 5, button: 'left', clickCount: 1 })
        const it = await until(() => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: // ítems de ~30 px bajo un borde de 4
          `__arg.box.style.display === 'block' && JSON.stringify((r => ({ x: r.left + 20, y: r.top + 4 + ${i} * 30 + 15 }))(__arg.box.getBoundingClientRect()))` }]), 'desplegable').then(JSON.parse)
        for (let d = -8; d <= 0; d += 2) { wc().sendInputEvent({ type: 'mouseMove', x: it.x, y: it.y + d, modifiers }); await wait(30) }
        for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: it.x, y: it.y, button: 'left', clickCount: 1, modifiers })
      }
      // la página también escribe en la consola: arg:login suelto no rellena nada (si no, leería las credenciales del formulario)
      await go(`${L}/login`, 'Login'); await until(() => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: '!!window.__arg?.box' }]), 'el desplegable listo')
      await js(wc(), 'u.focus(), u.click(), u.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })), console.log("arg:login:0"), 1'); await wait(500); if (await js(wc(), 'u.value + p.value') || wc().getTitle() !== 'Login') throw new Error('la página se hizo rellenar las credenciales'); await js(wc(), 'u.blur(), 1')
      await go(`${L}/login`, 'Login'); await pick(1)
      await until(async () => await js(wc(), 'u.value + ":" + p.value') === 'beto:b2', 'campos rellenados con Beto')
      if (wc().getTitle() !== 'Login') throw new Error('se envió sin Shift')
      await go(`${L}/login`, 'Login'); await pick(0, ['shift']); await titled('ana:a1')
      // entrar con otro usuario, ya escrito antes: el primer clic muestra las credenciales; otro clic o escribir, lo escrito
      const C = require('./src/campos'), iso = c => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: c }]), cual = () => iso('(__arg.visible() ? "cred" : "") + (__argC.visible() ? "campo" : "")')
      const clic = async id => { const r = JSON.parse(await js(wc(), `JSON.stringify(${id}.getBoundingClientRect())`)); for (const type of ['mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: Math.round(r.x + 5), y: Math.round(r.y + 5), button: 'left', clickCount: 1 }) }
      const es = (q, m) => until(async () => await cual() === q, m), carga = async () => { await go(`${L}/login`, 'Login'); await until(() => iso('!!(window.__arg?.visible && window.__argC?.visible)'), 'los dos desplegables') }
      try {
        C.aplicar(`localhost:${P}`, [{ k: 'u', v: 'carla' }])
        await carga(); await clic('u'); await es('cred', 'primer clic: credenciales'); await clic('u'); await es('campo', 'segundo clic: lo escrito')
        key(wc(), 'Down'); key(wc(), 'Enter'); await until(() => js(wc(), 'u.value === "carla"'), 'elegida del campo')
        await carga(); await js(wc(), 'u.focus(), 1'); await es('cred', 'con el foco'); await wc().insertText('ca'); await es('campo', 'al escribir'); await wc().insertText('zz'); await es('', 'sin coincidencias')
        for (const [type, keyCode] of [['keyDown', 'Enter'], ['char', '\r'], ['keyUp', 'Enter']]) wc().sendInputEvent({ type, keyCode })
        await titled('cazz:') // Enter envía lo escrito, no pone una credencial
        await carga(); await clic('p'); await es('cred', 'en la clave'); await clic('p'); await wait(150); await es('cred', 'la clave no tiene otro') // sin nada escrito antes, siguen las credenciales
      } finally { C.olvidar() }
      fs.rmSync(path.join(dir, 'argonauta', 'usuarios.json'))
    })
    await check('credenciales: el desplegable y el de lo escrito se ven con su estilo aunque la página tenga CSP (default-src self)', async () => {
      fs.writeFileSync(path.join(dir, 'argonauta', 'usuarios.json'), JSON.stringify({ [`localhost:${P}`]: [{ nombre: 'Ana', usuario: 'ana', clave: 'a1' }] }), { mode: 0o600 })
      const C = require('./src/campos'), iso = c => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: c }])
      try {
        C.aplicar(`localhost:${P}`, [{ k: 'u', v: 'carla' }])
        await go(`${L}/login-csp`, 'LoginCSP'); await until(() => iso('!!window.__arg?.box'), 'el desplegable listo')
        await js(wc(), 'u.focus(), 1'); await until(() => iso('__arg.visible()'), 'abierto')
        const fondo = await iso('getComputedStyle(__arg.raiz.getElementById("b")).backgroundColor')
        if (fondo !== 'rgb(28, 28, 31)') throw new Error('el desplegable sin estilo: ' + fondo)
        await wc().insertText('ca'); await until(() => iso('__argC.visible()'), 'lo escrito, abierto')
        const fondo2 = await iso('getComputedStyle(__argC.raiz.getElementById("b")).backgroundColor')
        if (fondo2 !== 'rgb(28, 28, 31)') throw new Error('lo escrito, sin estilo: ' + fondo2)
      } finally { C.olvidar(); fs.rmSync(path.join(dir, 'argonauta', 'usuarios.json'), { force: true }) }
    })
    await check('ejecutables: bw y claude, solo en carpetas absolutas del PATH; su entorno, sin lo del AppImage', async () => {
      const { ejecutable, entorno } = require('./src/ejecutables'), WIN = process.platform === 'win32', d = path.join(dir, 'ejecutables'), f = path.join(d, WIN ? 'argoprueba.exe' : 'argoprueba')
      fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(f, ''); fs.chmodSync(f, 0o755)
      const antes = { PATH: process.env.PATH, APPDIR: process.env.APPDIR, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH }
      try {
        process.env.PATH = path.relative(process.cwd(), d); if (!path.isAbsolute(process.env.PATH) && ejecutable('argoprueba')) throw new Error('aceptó una ruta relativa')
        process.env.PATH = d; if (ejecutable('argoprueba') !== f) throw new Error('no lo encontró: ' + ejecutable('argoprueba'))
        if (!WIN) {
          Object.assign(process.env, { APPDIR: '/tmp/.mount_argo', LD_LIBRARY_PATH: '/tmp/.mount_argo/usr/lib', PATH: '/tmp/.mount_argo:/usr/bin' })
          const e = entorno(); if (e.APPDIR || e.LD_LIBRARY_PATH || e.PATH !== '/usr/bin') throw new Error(JSON.stringify([e.APPDIR, e.LD_LIBRARY_PATH, e.PATH]))
        }
      } finally { for (const [k, v] of Object.entries(antes)) v === undefined ? delete process.env[k] : process.env[k] = v }
    })
    await check('contraseñas: Bitwarden (bw serve) en el desplegable, debajo de las de prueba; la clave no llega a la página; desbloquear con la tarjeta', async () => {
      const aj = require('./src/ajustes'), http = require('http'), pedidas = [], E = `http://externo.test:${P}` // fuera de localhost: ahí el desplegable solo da los de prueba
      let estado = 'unlocked'
      const bw = http.createServer((q, r) => { // como bw serve: rechaza las peticiones con Origin
        let b = ''; q.on('data', c => b += c); q.on('end', () => {
          pedidas.push(q.method + ' ' + q.url); const j = o => r.end(JSON.stringify(o))
          if (q.headers.origin) { r.statusCode = 403; return j({ success: false }) }
          if (q.url === '/status') return j({ success: true, data: { object: 'template', template: { status: estado } } })
          if (q.url === '/unlock') { const ok = JSON.parse(b).password === 'maestra'; if (ok) estado = 'unlocked'; return j(ok ? { success: true, data: {} } : { success: false, message: 'Invalid master password.' }) }
          if (q.url.startsWith('/list/object/items?url=')) return j(estado !== 'unlocked' ? { success: false, message: 'Vault is locked.' } : { success: true, data: { object: 'list', data: [
            { type: 1, id: 'i1', name: 'Mi cuenta', login: { username: 'bwuser', password: 'secreto-bw', totp: 'JBSWY3DPEHPK3PXP' } }, { type: 2, name: 'Una nota' }] } })
          j({ success: true })
        })
      })
      await new Promise(r => bw.listen(0, '127.0.0.1', r))
      fs.writeFileSync(path.join(dir, 'argonauta', 'usuarios.json'), JSON.stringify({ [`localhost:${P}`]: [{ nombre: 'Ana', usuario: 'ana', clave: 'a1' }], [`externo.test:${P}`]: [{ nombre: 'Ana', usuario: 'ana', clave: 'a1' }] }), { mode: 0o600 })
      const iso = c => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: c }]), lista = () => iso('JSON.stringify(window.__arg?.list || [])')
      const carga = async () => { await go(`${E}/login`, 'Login'); await until(() => iso('!!window.__arg?.box'), 'el desplegable listo'); await js(wc(), 'u.focus(), 1') }
      try {
        aj.save({ gestores: { bitwarden: { on: true, puerto: bw.address().port } } })
        await carga()
        await until(async () => /bwuser/.test(await lista()), 'lo de Bitwarden en la lista')
        const l = await lista(); if (/secreto/.test(l)) throw new Error('la clave llegó a la página: ' + l)
        if (JSON.stringify(JSON.parse(l).map(x => [x.u, x.g])) !== '[["ana",""],["bwuser","Bitwarden"]]') throw new Error(l)
        if (!pedidas.some(x => x.startsWith('GET /list/object/items?url=' + encodeURIComponent(`${E}/login`)))) throw new Error(pedidas.join(', '))
        await until(() => iso('__arg.visible()'), 'abierto')
        if (process.env.FOTOS) { await wait(300); fs.writeFileSync(path.join(process.env.FOTOS, 'desplegable-bitwarden.png'), (await wc().capturePage()).toPNG()) }
        key(wc(), 'Down'); key(wc(), 'Enter')
        await until(async () => await js(wc(), 'u.value + ":" + p.value') === 'bwuser:secreto-bw', 'rellenado desde Bitwarden')
        // en localhost, solo los de prueba: el gestor no se pide (sigue en el clic derecho y en la bóveda)
        const n0 = pedidas.length; await go(`${L}/login`, 'Login'); await until(() => iso('!!window.__arg?.box'), 'el desplegable listo'); await js(wc(), 'u.focus(), 1')
        await until(() => iso('__arg.visible()'), 'abierto en localhost'); await wait(400)
        if (JSON.stringify(JSON.parse(await lista()).map(x => [x.u, x.g])) !== '[["ana",""]]' || pedidas.some((x, k) => k >= n0 && x.startsWith('GET /list'))) throw new Error('Bitwarden en localhost: ' + await lista())
        // bloqueado: «desbloquear…» abre la tarjeta con la contraseña maestra; después, sus claves
        estado = 'locked'; await carga()
        await until(async () => /desbloquear/.test(await lista()), 'la acción de desbloquear'); await until(() => iso('__arg.visible()'), 'abierto')
        key(wc(), 'Down'); key(wc(), 'Enter')
        const dv = () => win.contentView.children.find(v => v.webContents.getURL().endsWith('#dialogo') && v.getVisible())
        await until(async () => dv() && await js(dv().webContents, 'i.type === "password" && !i.hidden'), 'la tarjeta pide la clave')
        await js(dv().webContents, 'i.value = "maestra", dar("si"), 1')
        await until(async () => /bwuser/.test(await lista()), 'desbloqueado: sus claves'); if (estado !== 'unlocked') throw new Error('no se desbloqueó')
        await until(async () => (await avisos()).includes('Bitwarden: desbloqueado'), 'aviso de desbloqueado')
        // Ajustes › Contraseñas: el estado; apagarlo saca el grupo
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('contrasenas'); await until(() => view('contrasenas')?.getVisible(), 'Ajustes › Contraseñas')
        await until(() => js(view('contrasenas').webContents, '/Desbloqueado/.test(lista.innerText)'), 'su estado')
        if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'contrasenas.png'), (await view('contrasenas').webContents.capturePage()).toPNG())
        await eligeGestor(view('contrasenas').webContents, 3) // argonauta, Bitwarden, KeePassXC, ninguno
        await until(() => aj.prefs.gestores?.usar === 'ninguno', 'ninguno en ajustes.json'); key(view('contrasenas').webContents, 'Escape')
        // el código de verificación: en un campo y en seis cajitas; el secreto no llega a la página
        aj.save({ gestores: { bitwarden: { on: true, puerto: bw.address().port } } })
        const T = require('./src/totp'), otps = () => iso('JSON.stringify(window.__arg?.otps || [])')
        await go(`${L}/codigo`, 'Código'); await until(() => iso('!!window.__arg?.box'), 'el desplegable listo'); await js(wc(), 'c.focus(), 1')
        await until(async () => /bwuser/.test(await otps()), 'los códigos'); if (/JBSW/.test(await otps())) throw new Error('el secreto llegó a la página')
        await until(() => iso('__arg.visible() && __arg.modo() === "otp"'), 'abierto con los códigos'); key(wc(), 'Enter')
        await until(async () => [T.codigo('JBSWY3DPEHPK3PXP').codigo, T.codigo('JBSWY3DPEHPK3PXP', Date.now() - 30000).codigo].includes(await js(wc(), 'c.value')), 'el código en el campo')
        await js(wc(), 'cj.firstChild.focus(), 1'); await until(() => iso('__arg.visible() && __arg.modo() === "otp"'), 'abierto en las cajitas'); key(wc(), 'Enter')
        await until(async () => [T.codigo('JBSWY3DPEHPK3PXP').codigo, T.codigo('JBSWY3DPEHPK3PXP', Date.now() - 30000).codigo].includes(await js(wc(), '[...cj.children].map(e => e.value).join("")')), 'un dígito en cada cajita')
        aj.save({ gestores: { bitwarden: { on: false, puerto: bw.address().port } } })
        await carga(); await wait(600); if (/bwuser|Bitwarden/.test(await lista())) throw new Error('sigue Bitwarden apagado')
        // de cada perfil: encendido en el principal, no lo está en otro (ni el escudo, ni la lista, ni las passkeys); y al revés
        const G = require('./src/gestores'), { wins, abrir } = require('./src/comun'), fp = path.join(dir, 'argonauta', 'perfiles', 'conbw', 'config', 'ajustes.json'), on = { bitwarden: { on: true, puerto: bw.address().port } }
        aj.save({ gestores: on }); const antes = new Set(wins)
        abrir.open(`${E}/login`, false, { perfil: 'conbw' }); const w2 = await until(() => [...wins].find(w => !antes.has(w)), 'la ventana del perfil')
        try {
          if (w2.P !== 'conbw') throw new Error('perfil: ' + w2.P)
          const p2 = await until(() => w2.win.contentView.children[1]?.webContents, 'su página'), t2 = w2.win.contentView.children[0].webContents, iso2 = c => p2.executeJavaScriptInIsolatedWorld(1001, [{ code: c }])
          const escudo = si => until(async () => { w2.paint(); return await js(t2, 'bov.hidden') === !si }, si ? 'con escudo' : 'sin escudo')
          await until(() => w2.title() === 'Login', 'el login en el perfil'); await G.de('conbw').op({ op: 'usar', id: 'ninguno' }); await escudo(false)
          const n = pedidas.length; await w2.users(true); await wait(400)
          if (/Bitwarden/.test(await iso2('JSON.stringify(window.__arg?.list || [])')) || pedidas.length !== n) throw new Error('el principal lo encendió en el otro perfil')
          await G.de('conbw').op({ op: 'puerto', id: 'bitwarden', puerto: bw.address().port }); await G.de('conbw').op({ op: 'on', id: 'bitwarden', on: true }); await escudo(true)
          await w2.users(true); await until(async () => /bwuser/.test(await iso2('JSON.stringify(window.__arg?.list || [])')), 'encendido en el perfil')
          await G.op({ op: 'on', id: 'bitwarden', on: false })
          if (G.usar() !== 'ninguno' || JSON.parse(fs.readFileSync(fp, 'utf8')).gestores?.usar !== 'bitwarden') throw new Error('apagarlo en el principal cambió el del perfil')
          // una aislada, el del perfil desde el que se abrió: encendido desde este, apagado desde el principal
          for (const [de, si] of [[p2, true], [wc(), false]]) {
            const hay = new Set(wins); key(de, 'N', ['control', 'shift']); const wi = await until(() => [...wins].find(w => !hay.has(w)), 'la aislada')
            const ti = wi.win.contentView.children[0].webContents; if (!wi.iso || wi.P) throw new Error('no es aislada')
            await until(async () => { if (ti.isLoading()) return; wi.paint(); return await js(ti, 'typeof bov === "object" && bov.hidden') === !si }, `aislada ${si ? 'con' : 'sin'} escudo`)
            wi.win.close(); await until(() => !wins.has(wi), 'aislada cerrada')
          }
        } finally { w2.win.close(); await until(() => !wins.has(w2), 'cerrada') }
      } finally { aj.save({ gestores: undefined }); bw.close(); fs.rmSync(path.join(dir, 'argonauta', 'usuarios.json'), { force: true }); await go(`${L}/`, 'Inicio') }
    })
    await check('contraseñas: las de argonauta, por defecto: sin nada no se ven; rellenar; contraseña maestra; Ajustes › Contraseñas y elegir otro', async () => {
      const aj = require('./src/ajustes'), G = require('./src/gestores'), g = G.gestor('argonauta'), f = path.join(require('./src/comun').datos(''), 'boveda.json'), E = `http://externo.test:${P}` // fuera de localhost (ahí, solo los de prueba)
      fs.rmSync(f, { force: true }); g.cerrar()
      fs.writeFileSync(path.join(dir, 'argonauta', 'usuarios.json'), JSON.stringify({ [`externo.test:${P}`]: [{ nombre: 'Ana', usuario: 'ana', clave: 'a1' }] }), { mode: 0o600 })
      const iso = c => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: c }]), lista = () => iso('JSON.stringify(window.__arg?.list || [])')
      const carga = async () => { await go(`${E}/login`, 'Login'); await until(() => iso('!!window.__arg?.box'), 'el desplegable listo'); await js(wc(), 'u.focus(), 1') }
      const dv = () => win.contentView.children.find(v => v.webContents.getURL().endsWith('#dialogo') && v.getVisible())
      const tarjeta = async c => { await until(async () => dv() && await js(dv().webContents, 'i.type === "password" && !i.hidden && !i.value'), 'la tarjeta pide la clave'); await js(dv().webContents, `i.value = ${JSON.stringify(c)}, dar("si"), 1`); await wait(150) }
      try {
        aj.save({ gestores: undefined })
        if (G.usar() !== 'argonauta' || G.principal()?.id !== 'argonauta') throw new Error('no es el de siempre: ' + G.usar())
        // sin bóveda: el desplegable, solo con las de prueba; y no la crea por mirar
        await carga(); await until(() => iso('__arg.buscado === "hecho"'), 'pidió las del gestor'); await wait(300)
        if (JSON.stringify(JSON.parse(await lista()).map(x => [x.u, x.g])) !== '[["ana",""]]') throw new Error(await lista())
        if (fs.existsSync(f)) throw new Error('se creó la bóveda sin guardar nada')
        await g.crearBoveda()
        await g.crear({ type: 1, name: 'Local', login: { username: 'propia', password: 'secreto-propio', uris: [{ uri: E }] } })
        await g.crear({ type: 1, name: 'Otra app', login: { username: 'otra', password: 'x', uris: [{ uri: 'http://localhost:1' }] } })
        if (fs.readFileSync(f, 'utf8').includes('secreto-propio')) throw new Error('la clave quedó en texto plano')
        if ((fs.statSync(f).mode & 0o777) !== 0o600 && process.platform !== 'win32') throw new Error('permisos de boveda.json')
        await carga(); await until(async () => /propia/.test(await lista()), 'la cuenta en la lista')
        const l = await lista(); if (/secreto|otra/.test(l)) throw new Error('la clave u otra app llegaron a la página: ' + l)
        if (JSON.stringify(JSON.parse(l).map(x => [x.u, x.g])) !== '[["ana",""],["propia","argonauta"]]') throw new Error(l)
        await until(() => iso('__arg.visible()'), 'abierto'); key(wc(), 'Down'); key(wc(), 'Enter')
        await until(async () => await js(wc(), 'u.value + ":" + p.value') === 'propia:secreto-propio', 'rellenado desde argonauta')
        // con contraseña maestra: bloqueada, se desbloquea con la tarjeta; una clave mal no la abre
        await G.op({ op: 'maestra', id: 'argonauta', nueva: 'maestra-123', nueva2: 'maestra-123' }); await G.op({ op: 'bloquear', id: 'argonauta' }); await carga()
        await until(async () => /desbloquear/.test(await lista()), 'la acción de desbloquear'); await until(() => iso('__arg.visible()'), 'abierto')
        key(wc(), 'Down'); key(wc(), 'Enter'); await tarjeta('otra-cosa')
        await until(async () => (await avisos()).includes('argonauta: Contraseña incorrecta'), 'clave incorrecta')
        await tarjeta('maestra-123'); await until(async () => /propia/.test(await lista()), 'desbloqueada: sus claves')
        // Ajustes › Contraseñas: elegido, cuántas y cómo se protegen; elegir Bitwarden y ninguno
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('contrasenas'); await until(() => view('contrasenas')?.getVisible(), 'Ajustes › Contraseñas')
        const vc = () => view('contrasenas').webContents
        await until(() => js(vc(), '/2 cuentas · con contraseña maestra/.test(lista.innerText) && /Importar/.test(lista.innerText) && document.querySelectorAll("input[name=usar]")[0].checked && document.querySelectorAll("input[name=usar]")[0].getBoundingClientRect().width > 8'), 'su estado (y el botón de opción se ve)')
        if (process.env.FOTOS) { await wait(400); fs.writeFileSync(path.join(process.env.FOTOS, 'contrasenas-argonauta.png'), (await vc().capturePage()).toPNG()) }
        await G.op({ op: 'sinMaestra', id: 'argonauta', clave: 'maestra-123' }); if (g.protegida()) throw new Error('sigue con contraseña maestra')
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('contrasenas'); await until(() => js(vc(), '/protegidas por el llavero/.test(lista.innerText)'), 'al día, sin contraseña maestra')
        // cambiar pide confirmación y dice qué pasa con las que tiene; Cancelar (o el foco, que empieza ahí) no cambia nada
        await js(vc(), 'document.querySelectorAll("input[name=usar]")[1].click(), 1')
        await until(() => js(vc(), '/Tus 2 contraseñas de argonauta no se borran/.test(document.querySelector(".conf")?.innerText) && document.querySelectorAll("input[name=usar]")[0].checked'), 'la confirmación, con lo que pasa')
        if (G.usar() !== 'argonauta') throw new Error('cambió sin confirmar')
        // un repintado de afuera (el panel, otra ventana, el sync) no la borra: espera a que termine (en CI llegaba tarde y se la llevaba)
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('contrasenas'); await wait(600)
        if (!await js(vc(), '!!document.querySelector(".conf") && document.activeElement.textContent === "Cancelar"')) throw new Error('un repintado borró la confirmación')
        if (process.env.FOTOS) { await wait(400); fs.writeFileSync(path.join(process.env.FOTOS, 'contrasenas-confirmar.png'), (await vc().capturePage()).toPNG()) }
        await js(vc(), 'document.activeElement.click(), 1'); await until(() => js(vc(), '!document.querySelector(".conf") && document.activeElement.value === "argonauta"'), 'cancelado, el foco de vuelta')
        if (G.usar() !== 'argonauta') throw new Error('cambió al cancelar')
        // la contraseña maestra: avisa mientras se escribe y no deja mandarla corta o distinta; se puede ver
        await js(vc(), '[...document.querySelectorAll("button")].find(b => b.textContent === "Pedir una contraseña maestra…").click(), 1')
        await until(() => js(vc(), '(() => { const [a, b] = document.querySelectorAll(".sub input"); a.value = "corta"; a.dispatchEvent(new Event("input")); return /Al menos 8/.test(document.querySelector(".sub .aviso").textContent) && document.querySelector(".sub .pri").disabled })()'), 'avisa: corta')
        await until(() => js(vc(), '(() => { const [a, b] = document.querySelectorAll(".sub input"); a.value = "larga-larga"; b.value = "otra-otra-x"; b.dispatchEvent(new Event("input")); return /no coinciden/.test(document.querySelector(".sub .aviso").textContent) && document.querySelector(".sub .pri").disabled })()'), 'avisa: distintas')
        await js(vc(), '[...document.querySelectorAll(".sub button")].find(b => b.textContent === "Mostrar").click(), 1'); if (!await js(vc(), '[...document.querySelectorAll(".sub input")].every(i => i.type === "text")')) throw new Error('Mostrar no muestra')
        if (g.protegida()) throw new Error('la puso sin coincidir')
        if (process.env.FOTOS) { await wait(400); fs.writeFileSync(path.join(process.env.FOTOS, 'contrasenas-maestra.png'), (await vc().capturePage()).toPNG()) }
        await eligeGestor(vc(), 1); await until(() => G.principal()?.id === 'bitwarden', 'Bitwarden elegido')
        // la respuesta llega tarde (en CI, después de abrir la confirmación siguiente): no se la lleva
        await js(vc(), 'document.querySelectorAll("input[name=usar]")[2].click(), 1'); await until(() => js(vc(), '!!document.querySelector(".conf")'), 'la siguiente confirmación')
        await js(vc(), 'load({ ...O, usar: "bitwarden", msg: "tarde" }), 1'); if (!await js(vc(), '!!document.querySelector(".conf") && st.textContent === "tarde"')) throw new Error('una respuesta tardía borró la confirmación')
        await js(vc(), 'document.querySelector(".conf .sec, .conf button:not(.pri)").click(), 1')
        await eligeGestor(vc(), 3); await until(() => G.usar() === 'ninguno' && !G.principal(), 'ninguno')
        await until(() => js(title.webContents, 'bov.hidden'), 'sin escudo con ninguno')
        await carga(); await wait(500); if (/propia/.test(await lista())) throw new Error('con ninguno sigue en el desplegable')
        key(vc(), 'Escape')
      } finally { aj.save({ gestores: undefined }); g.cerrar(); fs.rmSync(f, { force: true }); fs.rmSync(path.join(dir, 'argonauta', 'usuarios.json'), { force: true }); await go(`${L}/`, 'Inicio') }
    })
    await check('contraseñas: qué cuentas se sugieren (dominio base, host, empieza por, exacta), del perfil; la regla de una cuenta gana; localhost por puerto', async () => {
      const aj = require('./src/ajustes'), G = require('./src/gestores'), g = G.gestor('argonauta'), GP = require('./src/gestor-propio'), f = path.join(require('./src/comun').datos(''), 'boveda.json')
      const c = (uri, url, def, match = null) => GP.coincide({ uri, match }, url, GP.COINCIDENCIAS[def])
      const casos = [['https://ejemplo.com', 'https://app.ejemplo.com/x', 'dominio', true], ['https://ejemplo.com', 'https://app.ejemplo.com/x', 'host', false],
        ['https://app.ejemplo.com', 'https://app.ejemplo.com/x', 'host', true], ['https://app.ejemplo.com:8443', 'https://app.ejemplo.com/x', 'host', false],
        ['https://app.ejemplo.com/a', 'https://app.ejemplo.com/a/b', 'inicio', true], ['https://app.ejemplo.com/a', 'https://app.ejemplo.com/b', 'inicio', false],
        ['https://app.ejemplo.com/a', 'https://app.ejemplo.com/a', 'exacta', true], ['https://app.ejemplo.com/a', 'https://app.ejemplo.com/a?x', 'exacta', false],
        ['http://localhost:1', 'http://localhost:2/', 'dominio', false]]
      for (const [a, b, d, r] of casos) if (c(a, b, d) !== r) throw new Error(`${a} en ${b} con ${d}: ${!r}`)
      if (c('https://ejemplo.com', 'https://app.ejemplo.com/', 'host', 0) !== true /* 0 explícito (dominio base) gana al del perfil */ || c('https://app.ejemplo.com', 'https://app.ejemplo.com/', 'dominio', 5) !== false) throw new Error('la regla de la cuenta no ganó')
      fs.rmSync(f, { force: true }); g.cerrar()
      try {
        aj.save({ gestores: undefined }); await g.crearBoveda()
        await g.crear({ type: 1, name: 'App', login: { username: 'app', password: 'x', uris: [{ uri: 'https://app.ejemplo.com' }] } })
        await g.crear({ type: 1, name: 'Api', login: { username: 'api', password: 'x', uris: [{ uri: 'https://api.ejemplo.com' }] } })
        const us = async () => (await G.buscar('https://app.ejemplo.com/login'))[0].items.map(i => i.u).sort().join()
        if (await us() !== 'api,app') throw new Error('dominio base: ' + await us())
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('contrasenas'); await until(() => view('contrasenas')?.getVisible(), 'Ajustes › Contraseñas')
        const vc = () => view('contrasenas').webContents
        await until(() => js(vc(), '/Sugerencias en cada sitio/.test(suger.innerText) && suger.querySelector("select").value === "dominio"'), 'la opción, en dominio base')
        await js(vc(), '(s => { s.value = "host"; s.dispatchEvent(new Event("change")) })(suger.querySelector("select")), 1')
        await until(() => G.lista().then(o => o.coincidencia === 'host'), 'guardada en el perfil')
        if (await us() !== 'app') throw new Error('host: ' + await us())
        await until(() => js(vc(), 'suger.querySelector("select").value === "host" && /api.ejemplo.com/.test(suger.innerText)'), 'repintada, con su explicación')
        await G.op({ op: 'coincidencia', valor: 'dominio' }); if ('coincidencia' in (aj.prefs.gestores || {})) throw new Error('dominio base no vuelve a lo de siempre')
        if (await G.op({ op: 'coincidencia', valor: 'regex' }) !== '' || (await G.lista()).coincidencia !== 'dominio') throw new Error('aceptó una que no existe')
        key(vc(), 'Escape')
      } finally { aj.save({ gestores: undefined }); g.cerrar(); fs.rmSync(f, { force: true }) }
    })
    await check('leer un QR (leerqr.js): los cuatro niveles, a varias escalas, girado, claro sobre oscuro y con módulos mal leídos', async () => {
      const Q = require('./src/qr'), R = require('./src/leerqr')
      const pinta = (m, esc, rot, inv) => { // el QR con su margen sobre un fondo oscuro; rot: girado 90°
        const n = m.length, off = Math.round(8 * esc), W = Math.ceil((n + 16) * esc), px = new Uint8Array(W * W * 4).fill(inv ? 250 : 35)
        for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
          let mx = Math.floor((x - off) / esc), my = Math.floor((y - off) / esc); if (rot) [mx, my] = [my, n - 1 - mx]
          if (mx < -4 || my < -4 || mx >= n + 4 || my >= n + 4) continue
          const osc = mx >= 0 && my >= 0 && mx < n && my < n && m[my][mx], v = osc !== !!inv ? 0 : 255, i = 4 * (y * W + x); px[i] = px[i + 1] = px[i + 2] = v
        }
        return [px, W, W]
      }
      for (const nv of 'LMQH') for (const s of ['otpauth://totp/Acme:ana?secret=JBSWY3DPEHPK3PXP&issuer=Acme', 'ñandú '.repeat(40)])
        for (const [esc, rot, inv] of [[1, 0, 0], [3, 1, 0], [4.5, 0, 1]]) {
          const r = R.leer(...pinta(Q.encode(s, nv), esc, rot, inv)); if (r[0] !== s) throw new Error(`${nv} ×${esc}${rot ? ' girado' : ''}${inv ? ' invertido' : ''}: ${JSON.stringify(r)}`)
        }
      const s = 'otpauth://totp/x?secret=GEZDGNBVGY3TQOJQ', m = Q.encode(s, 'M'); for (let y = 10; y < 18; y++) m[y][m.length - 1] = !m[y][m.length - 1]
      if (R.decodificar(m) !== s) throw new Error('Reed-Solomon no corrigió')
    })
    await check('bóveda de Bitwarden (Ctrl+Shift+Y, el escudo): este sitio, ver y copiar, el código, crear con una generada, editar sin perder las passkeys, borrar, bloquear', async () => {
      const aj = require('./src/ajustes'), http = require('http'), pedidas = []
      let estado = 'unlocked', n = 2
      const items = [{ type: 1, id: 'i1', name: 'Mi cuenta', folderId: null, login: { username: 'bwuser', password: 'secreto-bw', totp: 'JBSWY3DPEHPK3PXP', uris: [{ match: null, uri: `${L}/login` }],
        fido2Credentials: [{ credentialId: 'c1', rpId: 'localhost', userName: 'bwuser', keyValue: 'k' }] } }]
      const bw = http.createServer((q, r) => {
        let b = ''; q.on('data', c => b += c); q.on('end', () => {
          const j = (data, ok = true) => r.end(JSON.stringify(ok ? { success: true, data } : { success: false, message: data })), u = new URL(q.url, 'http://x'), id = u.pathname.split('/')[3]
          pedidas.push({ m: q.method, p: u.pathname, b: b && JSON.parse(b) })
          if (u.pathname === '/status') return j({ template: { status: estado } })
          if (u.pathname === '/unlock') { if (JSON.parse(b).password !== 'maestra') return j('Invalid master password.', false); estado = 'unlocked'; return j({}) }
          if (u.pathname === '/lock') { estado = 'locked'; return j({}) }
          if (estado !== 'unlocked') return j('Vault is locked.', false)
          const hn = x => { try { return new URL(x).hostname } catch { return '' } }, url = u.searchParams.get('url') // como bw serve: con url, las de ese sitio
          if (u.pathname === '/list/object/items') return j({ data: items.filter(i => (!u.searchParams.get('search') || i.name.toLowerCase().includes(u.searchParams.get('search').toLowerCase())) && (!url || (i.login?.uris || []).some(x => hn(x.uri) === hn(url)))) })
          if (u.pathname === '/list/object/folders') return j({ data: [{ id: null, name: 'No Folder' }, { id: 'f1', name: 'Trabajo' }] })
          if (u.pathname === '/generate') return j({ data: 'Gen3rada!Clave' })
          if (u.pathname === '/object/item' && q.method === 'POST') { const it = { ...JSON.parse(b), id: 'i' + n++ }; items.push(it); return j(it) }
          if (u.pathname.startsWith('/object/item/')) {
            const k = items.findIndex(i => i.id === id); if (k < 0) return j('Not found.', false)
            if (q.method === 'GET') return j(items[k])
            if (q.method === 'PUT') { items[k] = { ...JSON.parse(b), id }; return j(items[k]) }
            if (q.method === 'DELETE') { items.splice(k, 1); return j(null) }
          }
          j({})
        })
      })
      await new Promise(r => bw.listen(0, '127.0.0.1', r))
      const tb = win.contentView.children[0].webContents, V = () => view('boveda'), ev = c => js(V().webContents, c)
      try {
        aj.save({ gestores: { usar: 'ninguno' } }); for (const w of require('./src/comun').wins) w.paint()
        await until(() => tb.executeJavaScript('bov.hidden'), 'sin escudo, sin gestor')
        aj.save({ gestores: { bitwarden: { on: true, puerto: bw.address().port } } }); for (const w of require('./src/comun').wins) w.paint()
        await until(() => tb.executeJavaScript('!bov.hidden'), 'el escudo en la barra')
        // en localhost, la tarjeta empieza por los usuarios de prueba del sitio: copiar, editar, crear, borrar; su botón lleva a la bóveda
        const UF = path.join(dir, 'argonauta', 'usuarios.json'), uj = () => JSON.parse(fs.readFileSync(UF, 'utf8'))[`localhost:${P}`]
        fs.writeFileSync(UF, JSON.stringify({ [`localhost:${P}`]: [{ nombre: 'Ana', usuario: 'ana', clave: 'a1' }] }), { mode: 0o600 })
        await go(`${L}/login`, 'Login'); key(wc(), 'Y', ['control', 'shift'])
        await until(() => V()?.getVisible(), 'la tarjeta'); await until(() => ev(`!pru.hidden && tit.textContent === "Usuarios de prueba" && /localhost:${P}/.test(pruF.textContent) && /Ana/.test(pruF.textContent)`), 'los de prueba de este sitio').catch(async e => { throw new Error(e.message + ': ' + await ev('JSON.stringify({ pru: pru.hidden, tit: tit.textContent, f: pruF.innerText, err: err.textContent, lst: lst.hidden, av: aviso.innerText })')) })
        if (await ev('pruF.innerText.includes("a1")')) throw new Error('la clave a la vista')
        await require('electron').clipboard.writeText(''); await ev('pruF.querySelector(".r button[title=\'Copiar la contraseña\']").click(), 1')
        await until(async () => await require('electron').clipboard.readText() === 'a1', 'la de prueba copiada')
        await ev('pruF.querySelector(".r").click(), 1'); await until(() => ev('!pe.hidden && pU.value === "ana" && pP.value === "a1" && pP.type === "password"'), 'el editor de prueba')
        await ev('pU.value = "ana2"; pe.requestSubmit(), 1'); await until(() => uj()?.[0]?.usuario === 'ana2' && ev('!pru.hidden'), 'editada')
        await ev('nuevo.click(), 1'); await until(() => ev('!pe.hidden && pBorrar.hidden'), 'uno nuevo')
        await ev('pN.value = "Beto", 1'); key(V().webContents, 'Escape'); await until(() => ev('/Descartar/.test(pePie.innerText)'), 'pregunta antes de descartar'); await ev('document.activeElement.click(), 1')
        await ev('pU.value = "beto"; pP.value = "b2"; pe.requestSubmit(), 1'); await until(() => uj()?.length === 2 && uj()[1].nombre === 'Beto' && ev('/Beto/.test(pruF.innerText)'), 'creado')
        await ev('[...pruF.querySelectorAll(".r")].find(r => /Beto/.test(r.innerText)).click(), 1'); await until(() => ev('!pe.hidden && !pBorrar.hidden'), 'Beto')
        await ev('pBorrar.click(), 1'); await until(() => ev('!!document.querySelector("#pePie .conf .peligro")'), 'pregunta si borrar'); await ev('document.querySelector("#pePie .conf .peligro").click(), 1')
        await until(() => uj()?.length === 1 && ev('!pru.hidden && !/Beto/.test(pruF.innerText)'), 'borrado')
        if ((fs.statSync(UF).mode & 0o777) !== 0o600 && process.platform !== 'win32') throw new Error('usuarios.json sin permisos 600')
        await ev('pBov.click(), 1');
        await until(() => ev('/Este sitio · localhost/i.test(filas.innerText) && /Mi cuenta/.test(filas.innerText)'), 'las de este sitio')
        if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'boveda.png'), (await V().webContents.capturePage()).toPNG())
        // el filtro por carpeta: Trabajo deja solo la suya (sin «Este sitio»), Sin carpeta las otras
        items.push({ type: 1, id: 'i9', name: 'Del trabajo', folderId: 'f1', login: { username: 'tra', password: 'p-tra', uris: [{ match: null, uri: 'https://otro.test/' }] } })
        await until(() => ev('!fc.hidden && [...fc.options].map(o => o.textContent).join() === "Todas las carpetas,Trabajo,Sin carpeta"'), 'el filtro de carpetas')
        await ev('fc.value = "f1"; fc.onchange(), 1'); await until(() => ev('/Trabajo \\(1\\)/i.test(filas.innerText) && /Del trabajo/.test(filas.innerText) && !/Mi cuenta|Este sitio/i.test(filas.innerText)'), 'solo la de Trabajo')
        await ev('fc.value = "-"; fc.onchange(), 1'); await until(() => ev('/Mi cuenta/.test(filas.innerText) && !/Del trabajo/.test(filas.innerText)'), 'sin carpeta')
        await ev('fc.value = ""; fc.onchange(), 1'); await until(() => ev('/Este sitio/i.test(filas.innerText) && /Del trabajo/.test(filas.innerText)'), 'todas otra vez')
        // rellenar desde la fila: el login de la página, y la tarjeta se cierra
        await ev('filas.querySelector(".r button[title=\'Rellenar el login de la página\']").click(), 1')
        await until(async () => !V().getVisible() && await js(wc(), 'u.value + ":" + p.value') === 'bwuser:secreto-bw', 'rellenado desde la bóveda')
        await js(wc(), 'u.value = p.value = "", 1'); key(wc(), 'Y', ['control', 'shift']); await until(() => V()?.getVisible() && ev('!pru.hidden'), 'otra vez la tarjeta'); await ev('pBov.click(), 1'); await until(() => ev('/Del trabajo/.test(filas.innerText)'), 'la bóveda')
        // una de otro sitio pregunta antes; Cancelar no rellena
        await ev('[...filas.querySelectorAll(".r")].find(r => /Del trabajo/.test(r.innerText)).querySelector("button[title=\'Rellenar el login de la página\']").click(), 1')
        await until(() => ev(`!det.hidden && /no está guardada para localhost/.test(detPie.innerText) && document.activeElement.textContent === "Cancelar"`), 'pregunta por otro sitio')
        await ev('document.activeElement.click(), 1'); if (await js(wc(), 'u.value')) throw new Error('rellenó sin confirmar')
        await ev('llenar.click(), 1'); await until(() => ev('!!document.querySelector("#detPie .conf .peligro")'), 'otra vez la pregunta'); await ev('document.querySelector("#detPie .conf .peligro").click(), 1')
        await until(async () => !V().getVisible() && await js(wc(), 'u.value') === 'tra', 'rellenada igual')
        items.pop(); await js(wc(), 'u.value = p.value = "", 1')
        // escanear el QR de la página al editar: el secreto, y el nombre y el usuario del otpauth
        const OTP = 'otpauth://totp/Acme%20Corp:ana%40acme.com?secret=GEZDGNBVGY3TQOJQ&issuer=Acme%20Corp'
        await js(wc(), `document.body.insertAdjacentHTML('afterbegin', '<img id=qr width=180 height=180 style="position:fixed;left:20px;top:60px" src="data:image/svg+xml;base64,${Buffer.from(require('./src/qr').svg(OTP)).toString('base64')}">'), 1`)
        key(wc(), 'Y', ['control', 'shift']); await until(() => V()?.getVisible() && ev('!pru.hidden'), 'la tarjeta'); await ev('pBov.click(), 1'); await until(() => ev('!lst.hidden && !nuevo.hidden'), 'la bóveda')
        await ev('nuevo.click(), 1'); await until(() => ev('!ed.hidden'), 'el editor'); await ev('eN.value = "", 1')
        await ev('qrB.click(), 1'); await until(() => ev(`eT.value === ${JSON.stringify(OTP)} && eN.value === "Acme Corp" && eU.value === "ana@acme.com" && /Código QR leído/.test(escA.textContent)`), 'el QR leído').catch(async e => { throw new Error(e.message + ': ' + await ev('JSON.stringify([eT.value, eN.value, eU.value, err.textContent])')) })
        await js(wc(), 'qr.remove(), 1'); await ev('eT.value = "", 1'); await ev('qrB.click(), 1'); await until(() => ev('/No encuentro un código QR/.test(err.textContent)'), 'sin QR, lo dice')
        await ev('eN.value = eU.value = eT.value = "", 1'); await ev('cancelar.click(), 1'); await until(() => ev('!lst.hidden'), 'de vuelta en la lista')
        // sincronizar: gira mientras tanto y después avisa
        await ev('sinc.click(), 1'); if (!await ev('sinc.classList.contains("girando")')) throw new Error('sincronizar no gira')
        await until(() => ev('!sinc.classList.contains("girando") && /Sincronizado/.test(voz.textContent)'), 'sincronizado'); if (!pedidas.some(x => x.p === '/sync')) throw new Error('no pidió /sync')
        await ev('filas.querySelector(".r").click(), 1'); await until(() => ev('!det.hidden && /bwuser/.test(campos.innerText) && /^\\d{3} \\d{3}$/.test(campos.querySelector(".cod")?.textContent || "")'), 'la cuenta, con su código')
        if (!await ev('/localhost · bwuser/.test(campos.innerText)')) throw new Error('sin la passkey')
        if (await ev('campos.innerText.includes("secreto-bw")')) throw new Error('la clave a la vista sin pedirla')
        await ev('[...campos.querySelectorAll(".f")].find(f => /Contraseña/.test(f.innerText)).querySelector("button[title=\'Copiar la contraseña\']").click(), 1')
        await until(async () => await require('electron').clipboard.readText() === 'secreto-bw', 'la clave copiada')
        await until(() => ev('/Contraseña copiada/.test(voz.textContent)'), 'lo copiado, anunciado')
        // desde la lista, sin abrirla: copiar el usuario; Enter en el buscador abre la primera
        await ev('atras.click(), 1'); await until(() => ev('!lst.hidden'), 'la lista'); await require('electron').clipboard.writeText('')
        if (!await ev('/^Mi cuenta, bwuser/.test(filas.querySelector(".r").getAttribute("aria-label")) && filas.querySelector(".r").role === "button"')) throw new Error('la fila sin nombre: ' + await ev('filas.querySelector(".r").getAttribute("aria-label")'))
        await ev('filas.querySelector(".r button[title=\'Copiar el usuario\']").click(), 1'); await until(async () => await require('electron').clipboard.readText() === 'bwuser', 'el usuario copiado desde la lista')
        if (!await ev('!lst.hidden')) throw new Error('copiar abrió la cuenta')
        await ev('q.value = "Mi cuenta"; q.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })), 1'); await until(() => ev('!det.hidden && /Mi cuenta/.test(tit.textContent)'), 'Enter abre la primera'); await ev('q.value = "", 1')
        // nueva, con una contraseña generada
        await ev('nuevo.click(), 1'); await until(() => ev('!ed.hidden'), 'el editor')
        // con cambios sin guardar, Esc pregunta (y Cancelar sigue en el editor, con lo escrito)
        await ev('eN.value = "Nueva"; eU.value = "nu", 1'); key(V().webContents, 'Escape')
        await until(() => ev('/Descartar los cambios/.test(edPie.innerText) && document.activeElement.textContent === "Cancelar"'), 'pregunta antes de descartar')
        if (!V().getVisible()) throw new Error('Esc cerró con cambios'); await ev('document.activeElement.click(), 1')
        await until(() => ev('!ed.hidden && eN.value === "Nueva" && !document.querySelector(".conf")'), 'sigue en el editor')
        await ev('gen.click(), 1'); await until(() => ev('eP.value === "Gen3rada!Clave" && eP.type === "text" && $("ver").getAttribute("aria-pressed") === "true"'), 'la generada, a la vista')
        await ev('guardar.click(), 1'); await until(() => ev('!det.hidden && /Nueva/.test(tit.textContent)'), 'guardada y abierta')
        const post = pedidas.find(x => x.m === 'POST' && x.p === '/object/item')?.b
        if (post?.name !== 'Nueva' || post.login.username !== 'nu' || post.login.password !== 'Gen3rada!Clave' || post.login.uris[0]?.uri !== 'https://localhost') throw new Error(JSON.stringify(post))
        // editar la primera: no se pierden sus passkeys
        await ev('atras.click(), 1'); await until(() => ev('!lst.hidden && /Mi cuenta/.test(filas.innerText)'), 'la lista')
        await ev('filas.querySelector(".r").click(), 1'); await until(() => ev('!det.hidden && /Mi cuenta/.test(tit.textContent)'), 'la cuenta')
        await ev('editar.click(), 1'); await until(() => ev('!ed.hidden && eU.value === "bwuser"'), 'el editor con sus datos')
        await ev('eU.value = "bwuser2"; guardar.click(), 1'); await until(() => items[0].login.username === 'bwuser2' && ev('!det.hidden'), 'editada')
        if (items[0].login.fido2Credentials?.[0]?.keyValue !== 'k' || items[0].login.totp !== 'JBSWY3DPEHPK3PXP') throw new Error('perdió las passkeys o el código: ' + JSON.stringify(items[0]))
        // borrar la nueva: pregunta en la tarjeta (sin tiempo límite; Cancelar primero)
        await ev('atras.click(), 1'); await until(() => ev('/Nueva/.test(filas.innerText)'), 'la lista con la nueva').catch(async e => { throw new Error(e.message + ': ' + await ev('JSON.stringify({ lst: lst.hidden, det: det.hidden, ed: ed.hidden, f: filas.innerText.slice(0, 300), err: err.textContent, conf: document.querySelector(".conf")?.innerText })')) })
        await ev('[...filas.querySelectorAll(".r")].find(r => /Nueva/.test(r.innerText)).click(), 1'); await until(() => ev('!det.hidden && /Nueva/.test(tit.textContent)'), 'la nueva')
        await ev('borrar.click(), 1'); await until(() => ev('/¿Borrar «Nueva»\\? Va a la papelera de Bitwarden/.test(detPie.innerText) && document.activeElement.textContent === "Cancelar"'), 'pregunta si borrar')
        await ev('document.activeElement.click(), 1'); await until(() => ev('!!document.querySelector("#detPie #borrar")'), 'cancelado'); if (items.length !== 2) throw new Error('borró al cancelar')
        await ev('borrar.click(), 1'); await until(() => ev('!!document.querySelector(".conf .peligro")'), 'otra vez'); await ev('document.querySelector(".conf .peligro").click(), 1')
        await until(() => items.length === 1 && ev('!lst.hidden'), 'borrada')
        // bloquear y desbloquear
        await ev('bloq.click(), 1'); await until(() => ev('!desb.hidden'), 'bloqueada')
        await ev('clave.value = "mal"; desb.requestSubmit(), 1'); await until(() => ev('!err.hidden && /Invalid/.test(err.textContent)'), 'clave incorrecta')
        await ev('clave.value = "maestra"; desb.requestSubmit(), 1'); await until(() => ev('!lst.hidden'), 'desbloqueada')
        await ev('filas.querySelector(".dev button").click(), 1'); await until(() => ev('!pru.hidden'), 'desde la bóveda, vuelve a los de prueba')
        key(V().webContents, 'Y', ['control', 'shift']); await until(() => !V().getVisible(), 'abierta, el atajo la cierra')
      } finally { aj.save({ gestores: undefined }); fs.rmSync(path.join(dir, 'argonauta', 'usuarios.json'), { force: true }); for (const w of require('./src/comun').wins) w.paint(); bw.close(); await go(`${L}/`, 'Inicio') }
    })
    await check('passkeys de Bitwarden: entrar (la tarjeta pregunta con cuál; firma válida), cancelar, y crear una que se guarda en la bóveda', async () => {
      const aj = require('./src/ajustes'), http = require('http'), crypto = require('crypto'), pedidas = []
      const par = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), uuid = crypto.randomUUID()
      const items = [{ type: 1, id: 'i1', name: 'Mi cuenta', login: { username: 'bwuser', uris: [{ uri: L }], fido2Credentials: [{ credentialId: uuid, keyType: 'public-key', keyAlgorithm: 'ECDSA', keyCurve: 'P-256',
        keyValue: par.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64url'), rpId: 'localhost', userHandle: Buffer.from('u1').toString('base64url'), userName: 'bwuser', counter: '0' }] } }]
      const bw = http.createServer((q, r) => {
        let b = ''; q.on('data', c => b += c); q.on('end', () => {
          const j = d => r.end(JSON.stringify({ success: true, data: d })), u = new URL(q.url, 'http://x')
          pedidas.push({ m: q.method, p: u.pathname, b: b && JSON.parse(b) })
          if (u.pathname === '/status') return j({ template: { status: 'unlocked' } })
          if (u.pathname === '/list/object/items') return j({ data: items })
          if (u.pathname === '/object/item' && q.method === 'POST') { const it = { ...JSON.parse(b), id: 'n' + items.length }; items.push(it); return j(it) }
          j({})
        })
      })
      await new Promise(r => bw.listen(0, '127.0.0.1', r))
      const ver = (s, pub, reto, tipo) => { // la firma y lo que se firmó, como lo comprueba un servidor
        const o = JSON.parse(s), cd = Buffer.from(o.json.response.clientDataJSON, 'base64url'), ad = Buffer.from(o.json.response.authenticatorData, 'base64url'), c = JSON.parse(cd)
        if (!o.es || c.type !== tipo || c.challenge !== reto || c.origin !== L) throw new Error(s)
        if (!ad.subarray(0, 32).equals(crypto.createHash('sha256').update('localhost').digest()) || !(ad[32] & 5)) throw new Error('authenticatorData')
        if (tipo === 'webauthn.get' && !crypto.verify('sha256', Buffer.concat([ad, crypto.createHash('sha256').update(cd).digest()]), { key: pub, dsaEncoding: 'der' }, Buffer.from(o.json.response.signature, 'base64url'))) throw new Error('firma inválida')
        return o
      }
      try {
        aj.save({ gestores: { bitwarden: { on: true, puerto: bw.address().port } } })
        await go(`${L}/passkey`, 'Passkey')
        let r = js(wc(), 'entrar()'); await pregunta('¿Entrar en localhost con tu passkey?'); await toca('bwuser')
        const o = ver(await r, par.publicKey, 'AQIDBA', 'webauthn.get')
        if (o.json.id !== Buffer.from(uuid.replace(/-/g, ''), 'hex').toString('base64url') || Buffer.from(o.json.response.userHandle, 'base64url').toString() !== 'u1') throw new Error(JSON.stringify(o.json))
        r = js(wc(), 'entrar()'); await pregunta('¿Entrar en localhost'); await toca('Cancelar'); if (await r !== 'ERR NotAllowedError') throw new Error(await r)
        // crear: va a la bóveda (una cuenta nueva: no hay otra con ese usuario) y después sirve para entrar
        r = js(wc(), 'crear()'); await pregunta('¿Guardar una passkey para localhost en Bitwarden?'); await toca('Guardar')
        const c = ver(await r, null, 'CQk', 'webauthn.create'), post = pedidas.find(x => x.m === 'POST')?.b, f = post?.login?.fido2Credentials?.[0]
        if (!f || f.rpId !== 'localhost' || f.userName !== 'pk@x' || f.discoverable !== 'true' || f.userHandle !== Buffer.from([7, 7, 7]).toString('base64url')) throw new Error(JSON.stringify(post))
        if (!Buffer.from(c.json.response.attestationObject, 'base64url').includes(Buffer.from('none'))) throw new Error('sin la atestación «none»')
        const pub = crypto.createPublicKey(crypto.createPrivateKey({ key: Buffer.from(f.keyValue, 'base64url'), format: 'der', type: 'pkcs8' }))
        if (!pub.export({ format: 'der', type: 'spki' }).equals(Buffer.from(c.json.response.publicKey, 'base64url'))) throw new Error('la clave pública no coincide')
        r = js(wc(), 'entrar()'); await pregunta('pk@x'); await toca('pk@x'); ver(await r, pub, 'AQIDBA', 'webauthn.get')
      } finally { aj.save({ gestores: undefined }); bw.close(); await go(`${L}/`, 'Inicio') }
    })
    await check('Bitwarden en el clic derecho: rellenar el login, copiar el código, generar y escribir una contraseña', async () => {
      const aj = require('./src/ajustes'), http = require('http'), { Menu, clipboard } = require('electron'), real = Menu.buildFromTemplate
      const bw = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'), j = d => r.end(JSON.stringify({ success: true, data: d }))
        if (u.pathname === '/status') return j({ template: { status: 'unlocked' } })
        if (u.pathname === '/list/object/items') return j({ data: [{ type: 1, id: 'i1', name: 'Mi cuenta', login: { username: 'bwuser', password: 'secreto-bw', totp: 'JBSWY3DPEHPK3PXP' } }] })
        if (u.pathname === '/generate') return j({ data: 'Gen3rada!Clave' })
        j({}) })
      await new Promise(r => bw.listen(0, '127.0.0.1', r))
      let menu = null; Menu.buildFromTemplate = t => { menu = t; return { popup() {} } }
      const abrir = async () => { menu = null; wc().emit('context-menu', {}, { isEditable: true, editFlags: {}, x: 50, y: 50, linkURL: '', srcURL: '', mediaType: 'none', selectionText: '' })
        await until(() => menu, 'el menú'); const b = menu.find(i => i.label === 'Bitwarden'); if (!b) throw new Error(menu.map(i => i.label).join(', ')); return b.submenu }
      const op = (l, n, m) => { const i = l.find(x => x.label === n); if (!i) throw new Error(l.map(x => x.label).join(', ')); return m ? i.submenu.find(x => x.label === m).click() : i.click() }
      try {
        aj.save({ gestores: { bitwarden: { on: true, puerto: bw.address().port } } })
        await go(`${L}/login`, 'Login'); await until(() => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: '!!window.__arg?.rellenarAqui' }]), 'el desplegable listo')
        await js(wc(), 'u.focus(), 1'); op(await abrir(), 'Rellenar el login', 'bwuser · Mi cuenta')
        await until(async () => await js(wc(), 'u.value + ":" + p.value') === 'bwuser:secreto-bw', 'rellenado desde el menú')
        op(await abrir(), 'Copiar código de verificación', 'bwuser · Mi cuenta'); await until(async () => /^\d{6}$/.test(await clipboard.readText()), 'el código copiado')
        await js(wc(), 'p.value = ""; p.focus(), 1'); op(await abrir(), 'Generar una contraseña y escribirla')
        await until(async () => await js(wc(), 'p.value') === 'Gen3rada!Clave' && await clipboard.readText() === 'Gen3rada!Clave', 'generada, escrita y copiada')
        aj.save({ gestores: undefined }); menu = null; wc().emit('context-menu', {}, { isEditable: true, editFlags: {}, x: 50, y: 50, linkURL: '', srcURL: '', mediaType: 'none', selectionText: '' })
        await until(() => menu, 'el menú'); if (menu.some(i => i.label === 'Bitwarden')) throw new Error('Bitwarden con Bitwarden apagado')
      } finally { Menu.buildFromTemplate = real; aj.save({ gestores: undefined }); bw.close(); await go(`${L}/`, 'Inicio') }
    })
    await check('KeePassXC: por su protocolo (cifrado como libsodium); desbloquear y conectar en su ventana, el desplegable, guardar y actualizar, la bóveda del sitio, códigos, passkeys, desconectar', async () => {
      // NaCl box igual que libsodium (crypto_box_easy, vectores sacados de libsodium)
      const N = require('./src/nacl'), H = s => Buffer.from(s, 'hex')
      for (const v of [
        { ask: '5091949c38895a2c1ad10cf97699848bb7e39ec8710b0dce7db412e12b3b1201', apk: '64c26c35572248e37641826a2c9eb3eea470d921cf67835da376926bc2312158', bsk: '841a11b0b2f678013d0a29af3fe35d0269b5847d1dff1b33b1a63da53cd73051', bpk: '42c707cc4bc148dc3a31ce37d274dd0c7ed61a5d42625d0ffc41344971850038', n: '5e7302cfcbca1963124ba5eb0378906600f4b975d3a2b605', m: '', c: 'f369a1067bd2f148419b7b37d0443afe' },
        { ask: 'e7cefe3e7b625e3838fc3d840de88386dc596f6921e82465456d9fb6b1d26adb', apk: '32c4edb07f909e23e92d02b48ae81f76fc42461b194b1459257e91b712cd160f', bsk: '4b74ec70a35fc6ca326382c02d881cc6ad81d3b94446fad15ecb305e225fc674', bpk: '5d53fa3c149f1d0968db08e27522c34bcb587a98d7d11eb747869074a41d2209', n: '43986e933f557d1e7eed2517c33801b4646b5e9897fce8a2', m: '1f4939310c251a187f3f45d2801002c6c3', c: '90ffdd71b67f39066f3fd275267f069505965199c91925353235c25dd902fd9193' },
        { ask: '45c792f5db822abf367fddcdcda65aa03b5e5e7d4db1f31b4e209ca5c0a55b20', apk: 'd1dad660c06ac77a5da65ce6364762555bdb8c152f53248d8a80dd34017d7b7b', bsk: 'd5c1990a0c0e82bd2151a59a934c439bdf4cdeb382065f97c1eeed037c783832', bpk: '111bc8105557b81e2434a9721dad18d1b19aad282bf080baaa545ec2d15dd46f', n: 'e2ede460fae54856004bdded02a5b1afa110921af7193729',
          m: '324ce2c4a46d757ffc1e7577a1fb3ba500a176442c5850dcb6f81d857f247480119561dd3de682024f7a69a0fea81295e7e0b9fefc07ef6e7a2e83c38960b5b675', c: '601ee92dbcdfe8a7e55fe7149fcca741a13cfa43075e82701c7c38928b6b2cfc8ecff2c4d46cbffbb0b02cf68b96068d4b2603110b3c9ac6ab7198a6d76880c9ceeb34272a3bb19277e8b8a9e13e2b6709' },
      ]) {
        if (N.publica(H(v.ask)).toString('hex') !== v.apk) throw new Error('la pública')
        if (N.box(H(v.m), H(v.n), H(v.bpk), H(v.ask)).toString('hex') !== v.c) throw new Error('box distinto de libsodium, ' + v.m.length / 2 + ' bytes')
        if (N.boxAbrir(H(v.c), H(v.n), H(v.apk), H(v.bsk))?.toString('hex') !== v.m) throw new Error('no abre lo de libsodium')
        const mal = H(v.c); mal[0] ^= 1; if (N.boxAbrir(mal, H(v.n), H(v.apk), H(v.bsk))) throw new Error('abre un mensaje alterado')
      }
      // Un KeePassXC falso con el protocolo de verdad: cifra con un par suyo por conexión, desbloquea al pedirlo (como si el usuario lo hiciera)
      // y acepta la asociación. Como el de verdad, recuerda por conexión que se probó la asociación (sin eso, nada más responde); calcula los
      // códigos (get-totp) y hace las passkeys con un par suyo (solo https)
      const net = require('net'), crypto = require('crypto'), aj = require('./src/ajustes'), kxm = require('./src/keepassxc')
      const kx = { cerrada: true, hash: 'h-prueba', asoc: {}, cuentas: [{ uuid: 'k1', name: 'Cuenta KP', login: 'kpuser', password: 'kp-secreto', totp: '111111' }], pedidas: [], conexiones: 0 }
      const kpk = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }), kid = Buffer.from('kp-cred-1').toString('base64url'), sha = b => crypto.createHash('sha256').update(b).digest()
      const SO = `https://localhost:${S}`, tx = t => Buffer.concat([Buffer.from([0x60 + t.length]), Buffer.from(t)])
      const srv = net.createServer(s => {
        const par = N.pares(); let cpk = null, buf = '', asociada = false; s.setEncoding('utf8'); kx.conexiones++
        const manda = o => s.write(JSON.stringify(o))
        s.on('data', d => { buf += d; let m; try { m = JSON.parse(buf) } catch { return } buf = ''
          if (m.action === 'change-public-keys') { cpk = Buffer.from(m.publicKey, 'base64'); return manda({ action: m.action, version: '2.8.0', publicKey: par.publica.toString('base64'), nonce: N.incrementar(Buffer.from(m.nonce, 'base64')).toString('base64'), success: 'true' }) }
          const n = Buffer.from(m.nonce, 'base64'), raw = cpk && N.boxAbrir(Buffer.from(m.message, 'base64'), n, cpk, par.privada)
          const err = (c, e) => manda({ action: m.action, errorCode: String(c), error: e })
          if (!raw) return err(4, 'Cannot decrypt message')
          const q = JSON.parse(raw.toString('utf8')); kx.pedidas.push({ ...q, trigger: m.triggerUnlock })
          const ok = o => { const n2 = N.incrementar(n); manda({ action: m.action, nonce: n2.toString('base64'), message: N.box(Buffer.from(JSON.stringify({ ...o, version: '2.8.0', success: 'true', nonce: n2.toString('base64') })), n2, cpk, par.privada).toString('base64') }) }
          if (q.action === 'get-databasehash') { if (!kx.cerrada) return ok({ hash: kx.hash }); if (m.triggerUnlock === 'true') setTimeout(() => { kx.cerrada = false }, 300); return err(1, 'Database not opened') }
          if (kx.cerrada) return err(1, 'Database not opened')
          if (q.action === 'associate') { kx.asoc['argonauta-prueba'] = q.idKey; asociada = true; return ok({ hash: kx.hash, id: 'argonauta-prueba' }) }
          if (q.action === 'test-associate') { asociada = !!kx.asoc[q.id] && kx.asoc[q.id] === q.key; return asociada ? ok({ hash: kx.hash, id: q.id }) : err(8, 'Association failed') }
          if (!asociada && q.action !== 'lock-database') return err(8, 'Association failed')
          if (q.action === 'get-totp') { const c = kx.cuentas.find(c => c.uuid === q.uuid); return ok({ totp: c?.totp ? '654321' : '' }) }
          if (q.action === 'passkeys-get' || q.action === 'passkeys-register') {
            const pk = q.publicKey, ya = q.action === 'passkeys-register' && (pk.excludeCredentials || []).some(c => c.id === kid)
            if (q.origin !== SO) return ok({ response: { errorCode: 25 } }); if (ya) return ok({ response: { errorCode: 21 } })
            const reg = q.action === 'passkeys-register', rp = reg ? pk.rp.id : pk.rpId
            const cd = Buffer.from(JSON.stringify({ type: reg ? 'webauthn.create' : 'webauthn.get', challenge: pk.challenge, origin: q.origin, crossOrigin: false }))
            if (!reg) { const ad = Buffer.concat([sha(rp), Buffer.from([0x05]), Buffer.alloc(4)]), sig = crypto.sign('sha256', Buffer.concat([ad, sha(cd)]), { key: kpk.privateKey, dsaEncoding: 'der' })
              return ok({ response: { authenticatorAttachment: 'platform', id: kid, type: 'public-key', response: { authenticatorData: ad.toString('base64url'), clientDataJSON: cd.toString('base64url'), signature: sig.toString('base64url'), userHandle: Buffer.from('kpu').toString('base64url') } } }) }
            // la atestación sola (sin authenticatorData ni publicKey aparte, como las versiones de antes): argonauta los saca de ahí
            const j = kpk.publicKey.export({ format: 'jwk' }), id = Buffer.from(kid, 'base64url'), largo = Buffer.alloc(2); largo.writeUInt16BE(id.length)
            const cose = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]), Buffer.from(j.x, 'base64url'), Buffer.from([0x22, 0x58, 0x20]), Buffer.from(j.y, 'base64url')])
            const ad = Buffer.concat([sha(rp), Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), largo, id, cose])
            const ao = Buffer.concat([Buffer.from([0xa3]), tx('fmt'), tx('none'), tx('attStmt'), Buffer.from([0xa0]), tx('authData'), Buffer.from([0x58, ad.length]), ad])
            return ok({ response: { authenticatorAttachment: 'platform', id: kid, type: 'public-key', response: { attestationObject: ao.toString('base64'), clientDataJSON: cd.toString('base64url') } } })
          }
          if (!(q.keys || [{ id: q.id, key: kx.asoc[q.id] }]).some(k => k.key && kx.asoc[k.id] === k.key)) return err(8, 'Association failed')
          if (q.action === 'get-logins') { const l = ['localhost', 'externo.test'].includes(new URL(q.url).hostname) ? kx.cuentas : []; return l.length ? ok({ count: l.length, entries: l, hash: kx.hash, id: '' }) : err(15, 'No logins found') }
          if (q.action === 'set-login') {
            if (q.uuid) Object.assign(kx.cuentas.find(c => c.uuid === q.uuid), { login: q.login, password: q.password })
            else kx.cuentas.push({ uuid: 'k' + (kx.cuentas.length + 1), name: new URL(q.url).host, login: q.login, password: q.password })
            return ok({ count: null, entries: null, error: '' })
          }
          if (q.action === 'lock-database') { kx.cerrada = true; return err(1, 'Database not opened') }
          err(12, 'Incorrect action')
        })
      })
      const sock = process.platform === 'win32' ? `\\\\.\\pipe\\argonauta-kx-${process.pid}` : path.join(os.tmpdir(), `akx-${process.pid}`)
      await new Promise(r => srv.listen(sock, r)); kxm.cerrar(); process.env.ARGONAUTA_KEEPASSXC = sock
      const G = require('./src/gestores'), g = G.gestor('keepassxc'), KJ = path.join(dir, 'argonauta', 'keepassxc.json')
      fs.writeFileSync(path.join(dir, 'argonauta', 'usuarios.json'), JSON.stringify({ [`localhost:${P}`]: [{ nombre: 'Ana', usuario: 'ana', clave: 'a1' }], [`externo.test:${P}`]: [{ nombre: 'Ana', usuario: 'ana', clave: 'a1' }] }), { mode: 0o600 })
      const iso = c => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: c }]), lista = () => iso('JSON.stringify(window.__arg?.list || [])')
      const carga = async () => { await go(`http://externo.test:${P}/login`, 'Login') // fuera de localhost: ahí el desplegable solo da los de prueba
     ; await until(() => iso('!!window.__arg?.box'), 'el desplegable listo'); await js(wc(), 'u.focus(), 1') }
      try {
        await G.op({ op: 'usar', id: 'keepassxc' }); if (await g.estado() !== 'locked') throw new Error('estado: ' + await g.estado())
        // bloqueado y sin conectar: el desplegable ofrece desbloquear; elegirlo pide a KeePassXC su ventana y después la conexión
        await carga(); await until(async () => /desbloquear/i.test(await lista()), 'desbloquear en el desplegable'); await until(() => iso('__arg.visible()'), 'abierto'); await wait(500)
        key(wc(), 'Down'); key(wc(), 'Enter'); await wait(300); const tras = await js(wc(), 'u.value')
        await until(async () => /kpuser/.test(await lista()), 'desbloqueado y conectado: sus cuentas', 15000).catch(async e => { throw new Error(e.message + ': ' + JSON.stringify({ tras, l: await lista(), kx: { cerrada: kx.cerrada, asoc: kx.asoc, p: kx.pedidas.map(q => q.action + (q.trigger ? '!' : '')) }, av: await avisos() })) })
        if (!kx.pedidas.some(q => q.action === 'get-databasehash' && q.trigger === 'true')) throw new Error('no pidió la ventana de desbloquear')
        if (!kx.asoc['argonauta-prueba']) throw new Error('no se asoció')
        const l = await lista(); if (/kp-secreto/.test(l)) throw new Error('la clave llegó a la página: ' + l)
        if (JSON.stringify(JSON.parse(l).map(x => [x.u, x.g])) !== '[["ana",""],["kpuser","KeePassXC"]]') throw new Error(l)
        const gl = kx.pedidas.filter(q => q.action === 'get-logins').at(-1); if (gl.url !== `http://externo.test:${P}/login` || gl.keys?.[0]?.id !== 'argonauta-prueba') throw new Error(JSON.stringify(gl))
        const kj = fs.readFileSync(KJ, 'utf8'); if (!/"llavero"/.test(kj) || /argonauta-prueba/.test(kj)) throw new Error('keepassxc.json sin el llavero: ' + kj)
        if (process.platform !== 'win32' && (fs.statSync(KJ).mode & 0o777) !== 0o600) throw new Error('keepassxc.json sin permisos 600')
        await until(() => iso('__arg.visible()'), 'abierto'); key(wc(), 'Down'); key(wc(), 'Enter')
        await until(async () => await js(wc(), 'u.value + ":" + p.value') === 'kpuser:kp-secreto', 'rellenado desde KeePassXC')
        await go(`${L}/login`, 'Login') // lo demás, en localhost
        // guardar uno nuevo y actualizar una clave (set-login, con la dirección del sitio); borrar no se puede
        await g.crear({ type: 1, name: 'x', login: { username: 'nuevo', password: 'n1', uris: [{ uri: `${L}/login` }] } })
        if (!kx.cuentas.some(c => c.login === 'nuevo' && c.password === 'n1') || kx.pedidas.filter(q => q.action === 'set-login').at(-1).url !== L) throw new Error('set-login: ' + JSON.stringify(kx.pedidas.at(-2)))
        const it = await g.item('k1'); await g.editar('k1', { ...it, login: { ...it.login, password: 'kp-2' } })
        if (kx.cuentas[0].password !== 'kp-2' || kx.cuentas.length !== 2) throw new Error('actualizar: ' + JSON.stringify(kx.cuentas))
        if (!await g.borrar('k1').then(() => false, e => /KeePassXC/.test(e.message))) throw new Error('borró')
        // la bóveda: las del sitio, sin «Todas» ni borrar; el editor, usuario, clave y dirección
        const V = () => view('boveda'), ev = c => js(V().webContents, c)
        key(wc(), 'Y', ['control', 'shift']); await until(() => V()?.getVisible(), 'la tarjeta'); await until(() => ev('!pru.hidden'), 'los de prueba (localhost)'); await ev('pBov.click(), 1')
        await until(() => ev('!lst.hidden && /kpuser/.test(filas.innerText) && /nuevo/.test(filas.innerText) && /solo le da/.test(filas.innerText) && !/Todas/i.test(filas.innerText)'), 'las del sitio')
        await ev('filas.querySelector(".r").click(), 1'); await until(() => ev('!det.hidden && borrar.hidden'), 'una cuenta, sin borrar')
        await ev('editar.click(), 1'); await until(() => ev('!ed.hidden && eN.closest("label").hidden && eT.closest("label").hidden && eC.closest("label").hidden && !eU.closest("label").hidden && !eP.closest("label").hidden'), 'el editor de KeePassXC')
        key(V().webContents, 'Escape'); await until(() => !V().getVisible(), 'cerrada')
        // el código de verificación lo calcula KeePassXC (get-totp): en el desplegable de un campo de código y en la bóveda. Antes, una
        // conexión nueva (KeePassXC reiniciado): vuelve a probar la asociación
        const antes = kx.conexiones; kxm.cerrar()
        await go(`${L}/codigo`, 'Código'); await until(() => iso('!!window.__arg?.box'), 'el desplegable listo'); await js(wc(), 'c.focus(), 1')
        await until(async () => /654 321/.test(await iso('JSON.stringify(window.__arg?.otps || [])')), 'el código de KeePassXC').catch(async e => { throw new Error(e.message + ': ' + JSON.stringify(kx.pedidas.slice(-4).map(q => q.action))) })
        if (kx.conexiones !== antes + 1 || kx.pedidas.filter(q => q.action === 'test-associate').length < 2) throw new Error('no volvió a probar la asociación al reconectar')
        await until(() => iso('__arg.visible() && __arg.modo() === "otp"'), 'abierto con los códigos'); key(wc(), 'Enter')
        await until(async () => await js(wc(), 'c.value') === '654321', 'el código en el campo')
        key(wc(), 'Y', ['control', 'shift']); await until(() => V()?.getVisible(), 'la tarjeta'); await until(() => ev('!pru.hidden || !lst.hidden'), 'abierta'); await ev('!pru.hidden && pBov.click(), 1')
        await until(() => ev('!lst.hidden && /2FA/.test(filas.innerText)'), 'con código en la lista'); await ev('[...filas.querySelectorAll(".r")].find(r => /kpuser/.test(r.innerText)).click(), 1')
        await until(() => ev('!det.hidden && /654 321/.test(campos.innerText)'), 'el código en la cuenta')
        key(V().webContents, 'Escape'); await until(() => !V().getVisible(), 'cerrada')
        // passkeys: las hace KeePassXC (con https); argonauta le pasa las opciones y arma la credencial con lo que da
        await go(`${SO}/passkey`, 'Passkey')
        const pg = JSON.parse(await js(wc(), 'entrar()')), q1 = kx.pedidas.filter(q => q.action === 'passkeys-get').at(-1), cdg = Buffer.from(pg.json.response.clientDataJSON, 'base64url'), adg = Buffer.from(pg.json.response.authenticatorData, 'base64url')
        if (!pg.es || pg.json.id !== kid || Buffer.from(pg.json.response.userHandle, 'base64url').toString() !== 'kpu' || JSON.parse(cdg).origin !== SO) throw new Error(JSON.stringify(pg))
        if (q1.publicKey.rpId !== 'localhost' || q1.publicKey.challenge !== 'AQIDBA' || q1.origin !== SO || q1.keys?.[0]?.id !== 'argonauta-prueba') throw new Error(JSON.stringify(q1))
        if (!crypto.verify('sha256', Buffer.concat([adg, sha(cdg)]), { key: kpk.publicKey, dsaEncoding: 'der' }, Buffer.from(pg.json.response.signature, 'base64url'))) throw new Error('firma inválida')
        const pc = JSON.parse(await js(wc(), 'crear()')), q2 = kx.pedidas.filter(q => q.action === 'passkeys-register').at(-1)
        if (q2.publicKey.rp.id !== 'localhost' || q2.publicKey.user.id !== 'BwcH' || q2.publicKey.pubKeyCredParams[0].alg !== -7 || q2.publicKey.authenticatorSelection.residentKey !== 'required') throw new Error(JSON.stringify(q2))
        if (!pc.es || pc.json.id !== kid || pc.json.response.publicKeyAlgorithm !== -7 || !Buffer.from(pc.json.response.publicKey, 'base64url').equals(kpk.publicKey.export({ format: 'der', type: 'spki' }))) throw new Error(JSON.stringify(pc))
        if (Buffer.from(pc.json.response.authenticatorData, 'base64url')[32] !== 0x45) throw new Error('authenticatorData de la atestación')
        if (await js(wc(), `navigator.credentials.create({ publicKey: { challenge: new Uint8Array([1]), rp: { name: "P" }, user: { id: new Uint8Array([1]), name: "a", displayName: "a" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }], excludeCredentials: [{ type: "public-key", id: Uint8Array.from(atob("${Buffer.from(kid, 'base64url').toString('base64')}"), c => c.charCodeAt(0)) }] } }).then(() => "ok", e => e.name)`) !== 'InvalidStateError') throw new Error('ya registrada')
        // Ajustes › Contraseñas: KeePassXC elegido y desbloqueado
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('contrasenas'); await until(() => view('contrasenas')?.getVisible(), 'Ajustes › Contraseñas')
        await until(() => js(view('contrasenas').webContents, 'document.querySelector("input[value=keepassxc]").checked && /Desbloqueado/.test(lista.innerText) && /Desconectar/.test(lista.innerText)'), 'su estado')
        key(view('contrasenas').webContents, 'Escape')
        // desconectar olvida la asociación; sin KeePassXC, «falta»
        await G.op({ op: 'olvidar', id: 'keepassxc' }); if (fs.existsSync(KJ) || await g.estado() !== 'sinAsociar') throw new Error('sigue conectado')
        kxm.cerrar(); await new Promise(r => srv.close(r)); if (await g.estado() !== 'falta') throw new Error('sin KeePassXC: ' + await g.estado())
      } finally {
        process.env.ARGONAUTA_KEEPASSXC = path.join(os.tmpdir(), `argonauta-sin-keepassxc-${process.pid}`); srv.close(); kxm.cerrar(); aj.save({ gestores: undefined }); for (const w of require('./src/comun').wins) w.paint()
        for (const f of [KJ, path.join(dir, 'argonauta', 'usuarios.json')]) fs.rmSync(f, { force: true })
        await go(`${L}/`, 'Inicio')
      }
    })
    await check('extensiones: el botón de la barra abre el gestor, con el catálogo de las probadas', async () => {
      const tb = win.contentView.children[0].webContents
      if (await tb.executeJavaScript('ext.hidden')) throw new Error('el botón no se ve')
      await tb.executeJavaScript("ext.click(), 1"); await until(() => view('extensiones')?.getVisible(), 'Ajustes › Extensiones')
      const n = await until(() => js(view('extensiones').webContents, 'cat.children.length || 0'), 'el catálogo')
      if (n !== require('./src/crx').CATALOGO.length) throw new Error(`${n} en el catálogo`)
      if (!await js(view('extensiones').webContents, '/React Developer Tools/.test(cat.innerText) && /Instalar/.test(cat.innerText)')) throw new Error('sin React')
      if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'extensiones.png'), (await view('extensiones').webContents.capturePage()).toPNG())
      key(view('extensiones').webContents, 'Escape')
    })
    await check('campos: lo enviado se ofrece la próxima vez (clic, escribir, flechas), la ✕ lo quita; ni claves ni sitios externos', async () => {
      const C = require('./src/campos'), aj = require('./src/ajustes'), h = `localhost:${P}`, file = () => C.camposDe(h)
      const iso = c => wc().executeJavaScriptInIsolatedWorld(1001, [{ code: c }]), caja = () => iso('__argC.host.style.display === "block" && JSON.stringify((r => ({ x: r.x, y: r.y, w: r.width, h: r.height }))(__argC.host.getBoundingClientRect()))').then(r => r && JSON.parse(r))
      const clic = (x, y) => { for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc().sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 }) }
      const en = async id => { const r = JSON.parse(await js(wc(), `JSON.stringify(${id}.getBoundingClientRect())`)); clic(r.x + 8, r.y + 8); await until(() => js(wc(), `document.activeElement === ${id}`), 'foco en ' + id) }
      const escribe = async (id, v) => { await en(id); await js(wc(), `${id}.select(), 1`); await wc().insertText(v); await until(() => js(wc(), `${id}.value === ${JSON.stringify(v)}`), v) }
      const carga = async () => { await go(`${L}/campos`, 'Campos'); await until(() => iso('!!window.__argC?.host'), 'autocompletado en la página') }
      const filas = n => until(async () => { const r = await caja(); return r && Math.round((r.h - 10) / 30) === n && r }, n + ' filas'), cerrado = () => until(async () => !await caja(), 'cerrado')
      const enter = () => { for (const [type, keyCode] of [['keyDown', 'Enter'], ['char', '\r'], ['keyUp', 'Enter']]) wc().sendInputEvent({ type, keyCode }) } // con su char: sin él no envía
      C.olvidar()
      try {
        await carga(); await escribe('n', 'Acme SA'); await escribe('o', 'x-99'); await escribe('c', 's3creta'); await js(wc(), 'n.focus(), 1'); enter(); await titled('Enviado Acme SA')
        await until(() => file().cliente?.[0] === 'Acme SA', 'guardado al enviar'); await escribe('n', 'Beta SRL'); await js(wc(), 'ok.click(), 1'); await until(() => file().cliente?.length === 2, 'el segundo')
        await escribe('s', 'tornillo'); await en('ir'); await until(() => file()['buscar producto']?.[0] === 'tornillo', 'sin formulario, por su etiqueta')
        const raw = fs.readFileSync(C.CAMPOS_F, 'utf8'); if (/s3creta|x-99/.test(raw)) throw new Error('guardó una clave o un campo con autocomplete=off: ' + raw)
        if (process.platform !== 'win32' && fs.statSync(C.CAMPOS_F).mode & 0o077) throw new Error('legible por otros')
        // un formulario que navega de verdad: no se pierde al irse la página (varias veces: es una carrera)
        for (let i = 0; i < 5; i++) { await carga(); await js(wc(), 'f.onsubmit = null; f.method = "post"; f.action = "/dos", 1'); await escribe('n', 'navega ' + i); enter(); await titled('Dos'); await until(() => file().cliente[0] === 'navega ' + i, 'guardado al navegar') }
        C.aplicar(h, [0, 1, 2, 3, 4].map(i => ({ k: 'cliente', v: 'navega ' + i, quitar: true })))
        // lo que pone la página no se guarda
        await carga(); await js(wc(), 'n.value = "puesto"; n.dispatchEvent(new Event("input", { bubbles: true })); ok.click(), 1'); await titled('Enviado puesto')
        // clic: los dos; clic en el segundo lo pone (y la página lo nota)
        await carga(); await js(wc(), 'n.oninput = () => window.noto = n.value, 1'); await en('n'); let r = await filas(2); if (file().cliente.includes('puesto')) throw new Error('guardó lo de la página')
        clic(r.x + 30, r.y + 50); await until(() => js(wc(), 'n.value === "Acme SA" && window.noto === "Acme SA"'), 'elegido con el ratón'); await cerrado()
        // escribir filtra; Enter sin elegir envía; con las flechas, elige sin enviar
        await escribe('n', 'bet'); await filas(1); enter(); await titled('Enviado bet'); await until(() => file().cliente.length === 3, 'bet')
        await carga(); await en('n'); await filas(3); key(wc(), 'Down'); key(wc(), 'Down'); enter(); await until(() => js(wc(), 'n.value === "Beta SRL"'), 'elegido con el teclado'); if (wc().getTitle() !== 'Campos') throw new Error('lo envió')
        // la ✕ y Shift+Supr quitan; Esc cierra
        await carga(); await en('n'); r = await filas(3); clic(r.x + r.w - 18, r.y + 20); await until(() => !file().cliente.includes('bet'), 'quitado con la ✕'); await filas(2); if (await js(wc(), 'n.value')) throw new Error('la ✕ también lo eligió')
        key(wc(), 'Down'); key(wc(), 'Delete', ['shift']); await until(() => file().cliente.length === 1, 'quitado con el teclado'); await filas(1); key(wc(), 'Escape'); await cerrado()
        // en un <dialog> modal también recibe los clics
        await js(wc(), 'd.showModal(), 1'); await js(wc(), 'm.blur(), 1'); await en('m'); r = await filas(1); clic(r.x + 30, r.y + 20); await until(() => js(wc(), `m.value === ${JSON.stringify(file().cliente[0])} && d.open`), 'elegido en un dialog')
        // fuera de localhost, nada; apagado y olvidar, desde los ajustes
        await go(`http://externo.test:${P}/campos`, 'Campos'); await wait(300); if (await iso('!!window.__argC')) throw new Error('activo en un sitio externo')
        await carga(); key(wc(), ',', ['control']); const any = await until(() => win.contentView.children.find(v => v.getVisible() && require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop())), 'ajustes')
        await js(any.webContents, 'document.querySelector("nav [data-s=campos]").click(), 1'); const g = await until(() => view('campos')?.getVisible() && view('campos'), 'Autocompletado'), ev = c => js(g.webContents, c)
        const ve = () => ev('[...lista.querySelectorAll(".h, .r")].map(r => r.matches(".h") ? "#" + r.querySelector("b").textContent : r.querySelector(".k").textContent + "=" + [...r.querySelectorAll(".v span")].map(x => x.textContent)).join("|")')
        C.aplicar('otro:1', [{ k: 'ciudad', v: 'León' }]); C.aplicar(h, [{ k: 'cliente', v: '<b>x</b>' }]); key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'cerrada'); key(wc(), ',', ['control'])
        const queda = file().cliente.at(-1); await until(async () => await ve() === `#${h}|buscar producto=tornillo|cliente=<b>x</b>,${queda}|#otro:1|ciudad=León`, 'lo guardado, el de esta ventana primero')
        await ev('q.value = "leó"; q.oninput(), 1'); if (await ve() !== '#otro:1|ciudad=León') throw new Error('buscar: ' + await ve()); await ev('q.value = ""; q.oninput(), 1')
        await ev('lista.querySelectorAll(".v button")[1].click(), 1'); await until(() => file().cliente.join() === queda, 'un valor quitado'); await until(async () => (await ve()).includes(`cliente=${queda}|`), 'y en la lista')
        await ev('lista.querySelector(".r .k button").click(), document.querySelector("#cfd .rm").click(), 1'); await until(() => !file()['buscar producto'] && file().cliente, 'un campo olvidado')
        await until(async () => (await ve()).startsWith(`#${h}|cliente`), 'sin el campo'); await ev('lista.querySelectorAll(".h button")[1].click(), document.querySelector("#cfd .rm").click(), 1'); await until(() => !C.todo().all['otro:1'] && C.todo().all[h], 'un sitio olvidado')
        // plegar un sitio; con muchos valores, los primeros y «Ver más»
        C.aplicar(h, [...'abcdefgh'].map(v => ({ k: 'largo', v: 'valor ' + v }))); key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'cerrada'); key(wc(), ',', ['control'])
        const largo = () => ev('[...lista.querySelectorAll(".r")].find(r => r.querySelector(".k").textContent === "largo")?.querySelectorAll(".v").length'); await until(async () => await largo() === 5, 'los primeros cinco')
        if (process.env.FOTOS) { await wait(500); fs.writeFileSync(path.join(process.env.FOTOS, 'campos.png'), (await view('campos').webContents.capturePage()).toPNG()) }
        await ev('lista.querySelector(".mas").click(), 1'); if (await largo() !== 8) throw new Error('Ver más'); await ev('lista.querySelector(".h").click(), 1')
        if (await ev('!!lista.querySelector(".r").offsetParent')) throw new Error('no se plegó'); await ev('lista.querySelector(".h").click(), 1'); if (await ev('!lista.querySelector(".r").offsetParent')) throw new Error('no se desplegó')
        await ev('sw.click(), 1'); await until(() => aj.prefs.campos === false, 'apagado'); await until(() => iso('!__argC.on'), 'apagado en la página'); await until(() => ev('!sw.classList.contains("on")'), 'interruptor')
        await ev('sw.click(), 1'); await until(() => iso('__argC.on'), 'encendido'); await ev('todo.click(), document.querySelector("#cfd .rm").click(), 1'); await until(() => !fs.existsSync(C.CAMPOS_F), 'olvidado'); await until(() => ev('!todo.offsetParent && !!lista.querySelector(".e")'), 'sin nada que olvidar')
        key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'cerrados')
      } finally { aj.save({ campos: undefined }); C.olvidar() }
    })
    await check('Ctrl+Shift+X desactiva CORS en localhost y se reactiva al salir', async () => {
      const cross = () => js(wc(), `fetch('http://127.0.0.1:${P}/dos').then(r => r.ok, () => false)`)
      await go(`${L}/dos`, 'Dos'); if (await cross()) throw new Error('el fetch entre orígenes pasó con CORS activo')
      shift('X'); await has('CORS desactivado'); await titled('Dos'); await until(cross, 'fetch entre orígenes sin CORS')
      const lo = () => js(title.webContents, '!lo.hidden')
      const mark = await js(title.webContents, 'u.textContent')
      if (!/^(localhost|127\.0\.0\.1):\d+\/dos$/.test(mark)) throw new Error(`URL en localhost: «${mark}» (se esperaba «localhost:puerto/dos»)`)
      await go(`http://externo.test:${P}/dos`, 'Dos'); await hasnt('CORS desactivado')
      await until(async () => !await lo(), 'sin la marca «localhost» en un sitio externo')
      shift('X'); await until(async () => /solo se permite/.test(await avisos()), 'aviso en un sitio externo')
      await hasnt('CORS desactivado')
    })
    await check('.argonauta-perfil: el perfil del proyecto (en la carpeta o una de arriba); --perfil y --temp mandan', async () => {
      const { perfilDeArgs } = require('./src/comun'), t = path.join(dir, 'proy'), sub = path.join(t, 'app', 'src'); fs.mkdirSync(sub, { recursive: true })
      const q = (argv, d) => JSON.stringify(perfilDeArgs(argv, d))
      const sinArchivo = q([], sub)
      if (sinArchivo !== '{}' && !/"archivo"/.test(sinArchivo)) throw new Error(sinArchivo) // (sin uno en las carpetas de arriba del tmp)
      // «.» y «..» (o cualquiera con punto al principio) serían otra carpeta: la de arriba de perfiles/
      for (const n of ['..', '.', '.oculto']) if (!/error/.test(q(['--perfil=' + n], sub))) throw new Error('acepta --perfil=' + n)
      fs.writeFileSync(path.join(t, '.argonauta-perfil'), '..\n'); if (!/error/.test(q([], sub))) throw new Error('acepta «..» en .argonauta-perfil')
      { const P_ = require('./src/perfiles'); for (const n of ['..', '.x']) { let ok = false; try { P_.crear(n) } catch { ok = true } if (!ok) throw new Error('crea el perfil ' + n) } }
      fs.writeFileSync(path.join(t, '.argonauta-perfil'), '# el perfil de este proyecto\n\n  cliente-a  \n')
      const f = path.join(t, '.argonauta-perfil')
      if (q([], sub) !== JSON.stringify({ perfil: 'cliente-a', archivo: f })) throw new Error(q([], sub))
      if (q(['--perfil=otro'], sub) !== '{"perfil":"otro"}' || q(['--perfil=principal'], sub) !== '{}' || q(['--temp'], sub) !== '{}') throw new Error('--perfil / --temp')
      fs.writeFileSync(path.join(t, 'app', '.argonauta-perfil'), 'principal') // el más cercano manda
      if (q([], sub) !== JSON.stringify({ archivo: path.join(t, 'app', '.argonauta-perfil') })) throw new Error(q([], sub))
      fs.writeFileSync(path.join(t, 'app', '.argonauta-perfil'), 'mal nombre')
      if (!/no es un nombre de perfil/.test(perfilDeArgs([], sub).error)) throw new Error('aceptó un nombre inválido')
      if (!/invalido|letras/.test(perfilDeArgs(['--perfil=a/b'], sub).error)) throw new Error('--perfil=a/b')
    })
    await check('--perfil=nombre: persistente, de un solo proceso, y la segunda instancia le pasa la URL', async () => {
      const flags = process.argv.filter(a => a.startsWith('--') && !a.startsWith('--perfil'))
      const run = () => require('child_process').spawn(process.execPath, [path.join(__dirname, 'main.js'), ...flags, '--perfil=prueba', `${L}/perfil`],
        { env: { ...process.env, ARGONAUTA_APPDATA: dir }, stdio: 'ignore' })
      const lock = path.join(dir, 'argonauta', 'perfiles', 'prueba', 'argonauta.pid')
      reports.length = 0; let p = run()
      await until(() => reports.length === 1, 'primer reporte', 15000); if (reports[0] !== 'nada') throw new Error(`primera vez: ${reports[0]}`)
      if (+fs.readFileSync(lock, 'utf8') !== p.pid) throw new Error('el lock no es del proceso')
      const second = run(); await new Promise(ok => second.on('exit', ok))
      await until(() => reports.length === 2, 'reporte de la ventana que abrió el dueño', 15000)
      if (reports[1] !== 'guardado') throw new Error(`segunda ventana: ${reports[1]}`)
      const quit = async () => { // en Windows kill lo mata de golpe (sin guardar el localStorage): se le pide que cierre
        if (process.platform !== 'win32') p.kill('SIGTERM')
        else require('net').connect(require('./src/rutas').sockPath(path.dirname(lock)), function () { this.write('arg:quit\n') }).on('error', () => {})
        await new Promise(ok => p.on('exit', ok))
      }
      // reabrir una suya desde otro argonauta: la abre el dueño, no este en otro perfil
      const V = require('./src/ventanas'), principal = fs.existsSync(V.VENTANAS) && fs.readFileSync(V.VENTANAS, 'utf8'), antes = require('./src/comun').wins.size
      require('./src/perfiles').abrirEn('prueba', `${L}/perfil`); await until(() => reports.length === 3, 'la abre el dueño', 15000)
      if (reports.pop() !== 'guardado' || require('./src/comun').wins.size !== antes) throw new Error('se abrió en este')
      await quit()
      // al cerrarlo, sus ventanas quedan entre sus datos, y el principal (que no se toca) ofrece esas, las más recientes
      const u = V.last('prueba'), g = V.last('')
      if (u?.list.length !== 3 || u.list.some(r => r.perfil !== 'prueba' || r.url !== `${L}/perfil`) || g.fecha !== u.fecha) throw new Error('sus ventanas: ' + JSON.stringify([u, g]).slice(0, 400))
      if ((fs.existsSync(V.VENTANAS) && fs.readFileSync(V.VENTANAS, 'utf8')) !== principal) throw new Error('pisó las del principal')
      p = run(); await until(() => reports.length === 3, 'reporte tras reiniciar', 15000)
      await quit()
      if (reports[2] !== 'guardado') throw new Error(`tras reiniciar: ${reports[2]}`)
    })
    await check('al iniciar sesión pregunta si guardar el usuario y la clave, no la sesión (solo localhost y perfiles)', async () => {
      const A = path.join(dir, 'argonauta'), file = f => { try { return JSON.parse(fs.readFileSync(path.join(A, f), 'utf8')) } catch { return {} } }
      const before = { u: fs.existsSync(path.join(A, 'usuarios.json')) && fs.readFileSync(path.join(A, 'usuarios.json')), s: fs.existsSync(path.join(A, 'sesiones.json')) && fs.readFileSync(path.join(A, 'sesiones.json')) }
      const h = new URL(L).host, asked = () => tarjeta().then(c => c.includes('¿Guardar el usuario y la clave'))
      const login = async (path_, u, p, t) => { await go(`${L}${path_}`, 'Acceso'); await js(wc(), `u.value = ${JSON.stringify(u)}; p.value = ${JSON.stringify(p)}; document.querySelector('button').click(), 1`); await titled(t) }
      require('./src/ajustes').save({ gestores: { usar: 'ninguno' } }) // solo los usuarios de prueba (con las de argonauta: «con las de argonauta: tras un login…»)
      try {
        await login('/acceso', 'ana@x.com', 's3cr3t', 'Dentro')
        await pregunta('¿Guardar el usuario y la clave de «ana@x.com»?'); await pregunta('Nunca en este sitio')
        await toca('Guardar'); await until(() => file('usuarios.json')[h]?.some(x => x.usuario === 'ana@x.com' && x.clave === 's3cr3t'), 'en usuarios.json')
        await until(async () => !(await asked()), 'la pregunta se va cuando no queda nada')
        if (file('sesiones.json')[h]?.['ana@x.com']) throw new Error('guardó la sesión sola')
        // lo mismo otra vez: ya está guardado, no pregunta; un login que falla (el formulario sigue), tampoco
        await login('/acceso', 'ana@x.com', 's3cr3t', 'Dentro'); await wait(2500); if (await asked()) throw new Error('preguntó con todo ya guardado')
        await login('/acceso-falla', 'beto', 'mal', 'Falló'); await wait(2500); if (await asked()) throw new Error('preguntó con un login que falló')
        // fuera de localhost, nunca
        await go(`http://externo.test:${P}/acceso`, 'Acceso'); await js(wc(), 'u.value = "x"; p.value = "y"; document.querySelector("button").click(), 1')
        await titled('Dentro'); await wait(2500); if (await asked()) throw new Error('preguntó en un sitio externo')
        // «Nunca en este sitio»: queda en ajustes.json y no vuelve a preguntar
        await login('/acceso', 'cora', 'otra', 'Dentro'); await pregunta('de «cora»'); await toca('Nunca en este sitio')
        await until(() => file('ajustes.json').noGuardar?.includes(h), 'noGuardar en ajustes.json'); await until(async () => !(await asked()), 'sin la pregunta')
        await login('/acceso', 'dani', 'otra', 'Dentro'); await wait(2500); if (await asked()) throw new Error('preguntó en un sitio marcado como «nunca»')
      } finally { // como estaban: los usuarios de prueba y las sesiones los usan otras pruebas
        require('./src/ajustes').save({ noGuardar: [], gestores: undefined })
        for (const [f, v] of [['usuarios.json', before.u], ['sesiones.json', before.s]]) v ? fs.writeFileSync(path.join(A, f), v) : fs.rmSync(path.join(A, f), { force: true })
      }
    })
    await check('con Bitwarden: tras un login ofrece guardarlo ahí, también fuera de localhost, o actualizar la clave de ese usuario', async () => {
      const aj = require('./src/ajustes'), http = require('http'), pedidas = []
      const items = [{ type: 1, id: 'a1', name: 'externo', login: { username: 'ana', password: 'vieja', uris: [{ uri: `http://externo.test:${P}` }] } }]
      const bw = http.createServer((q, r) => {
        let b = ''; q.on('data', c => b += c); q.on('end', () => {
          const j = d => r.end(JSON.stringify({ success: true, data: d })), u = new URL(q.url, 'http://x'), id = u.pathname.split('/')[3]
          pedidas.push({ m: q.method, p: u.pathname, b: b && JSON.parse(b) })
          if (u.pathname === '/status') return j({ template: { status: 'unlocked' } })
          if (u.pathname === '/list/object/items') return j({ data: /externo/.test(u.searchParams.get('url')) ? items : [] })
          if (u.pathname === '/object/item' && q.method === 'POST') return j({ ...JSON.parse(b), id: 'n1' })
          if (u.pathname === '/object/item/a1') return q.method === 'PUT' ? (items[0] = { ...JSON.parse(b), id: 'a1' }, j(items[0])) : j(items[0])
          j({})
        })
      })
      await new Promise(r => bw.listen(0, '127.0.0.1', r))
      try {
        aj.save({ gestores: { bitwarden: { on: true, puerto: bw.address().port } }, noGuardar: [] })
        await go(`http://externo.test:${P}/acceso`, 'Acceso'); await js(wc(), 'u.value = "x"; p.value = "y"; document.querySelector("button").click(), 1'); await titled('Dentro')
        await pregunta('Guardar en Bitwarden'); if ((await tarjeta()).includes('En Usuarios de prueba')) throw new Error('Usuarios de prueba fuera de localhost')
        await toca('Guardar en Bitwarden')
        await until(() => pedidas.some(x => x.m === 'POST' && x.b.login?.username === 'x' && x.b.login.password === 'y' && x.b.login.uris[0].uri === `http://externo.test:${P}`), 'creada en Bitwarden')
        await go(`http://externo.test:${P}/acceso`, 'Acceso'); await js(wc(), 'u.value = "ana"; p.value = "nueva"; document.querySelector("button").click(), 1'); await titled('Dentro')
        await pregunta('¿Actualizar la clave de «ana» en Bitwarden?'); if ((await tarjeta()).includes('En Usuarios de prueba')) throw new Error('dos opciones'); await toca('Actualizar')
        await until(() => items[0].login.password === 'nueva' && items[0].login.uris[0].uri === `http://externo.test:${P}`, 'clave actualizada, sin perder lo demás')
        // en localhost, una sola opción: Usuarios de prueba (no Bitwarden)
        const n = pedidas.length; await go(`${L}/acceso`, 'Acceso'); await js(wc(), 'u.value = "lu"; p.value = "pl"; document.querySelector("button").click(), 1'); await titled('Dentro')
        await pregunta('¿Guardar el usuario y la clave de «lu»?'); if (/Bitwarden/.test(await tarjeta())) throw new Error('Bitwarden en localhost: ' + await tarjeta()); await toca('No')
        if (pedidas.slice(n).some(x => x.m === 'POST')) throw new Error('guardó en Bitwarden')
      } finally { aj.save({ gestores: undefined, noGuardar: [] }); bw.close(); await go(`${L}/`, 'Inicio') }
    })
    if (process.platform === 'win32') await check('llavero en Windows: lo cifrado en un arranque se abre en el siguiente (la clave de safeStorage no se pierde con la carpeta temporal)', async () => {
      // Dos Electron de verdad, cada uno con su userData temporal, como argonauta: sin llavero.fijar el segundo no abría lo del primero
      const d = fs.mkdtempSync(path.join(os.tmpdir(), 'llav-')), hijo = path.join(d, 'hijo.js'), cfg = path.join(d, 'cfg'), dato = path.join(d, 'dato')
      fs.writeFileSync(hijo, `const { app } = require('electron'), fs = require('fs'), [tmp, cfg, modo, f] = process.argv.slice(2), llavero = require(${JSON.stringify(path.join(__dirname, 'src', 'llavero.js'))})
        fs.mkdirSync(tmp, { recursive: true }); app.setPath('userData', tmp); const listo = llavero.fijar(tmp, cfg)
        app.whenReady().then(async () => { try {
          if (modo === 'cifrar') { fs.writeFileSync(f, await llavero().cifrar(Buffer.from('hola'))); await listo; console.log('ok') }
          else console.log((await llavero().descifrar(fs.readFileSync(f, 'utf8'))).toString())
        } catch (e) { console.log('error: ' + e.message) } app.exit(0) })`)
      const corre = (...a) => new Promise((r, x) => require('child_process').execFile(process.execPath, [hijo, ...a], { env: { ...process.env, ARGONAUTA_LLAVERO: '' }, timeout: 90000 }, (e, out) => e ? x(e) : r(out.trim().split('\n').pop())))
      try {
        if (await corre(path.join(d, 't1'), cfg, 'cifrar', dato) !== 'ok') throw new Error('no cifró')
        if (!fs.existsSync(path.join(cfg, 'llavero-windows.json'))) throw new Error('no guardó la clave')
        const r = await corre(path.join(d, 't2'), cfg, 'abrir', dato); if (r !== 'hola') throw new Error('el segundo arranque: ' + r)
      } finally { fs.rmSync(d, { recursive: true, force: true }) }
    })
    await check('con las de argonauta: tras un login ofrece guardarlo en cualquier sitio; con el llavero, sin preguntar nada más; sin él, pide una contraseña maestra', async () => {
      const aj = require('./src/ajustes'), G = require('./src/gestores'), g = G.gestor('argonauta'), f = path.join(require('./src/comun').datos(''), 'boveda.json')
      const dv = () => win.contentView.children.find(v => v.webContents.getURL().endsWith('#dialogo') && v.getVisible())
      const clave = async c => { await until(async () => dv() && await js(dv().webContents, 'i.type === "password" && !i.hidden && !i.value'), 'la tarjeta pide la clave'); await js(dv().webContents, `i.value = ${JSON.stringify(c)}, dar("si"), 1`); await wait(150) }
      const entra = async (u, p) => { await go(`http://externo.test:${P}/acceso`, 'Acceso'); await js(wc(), `u.value = ${JSON.stringify(u)}; p.value = ${JSON.stringify(p)}; document.querySelector("button").click(), 1`); await titled('Dentro') }
      const cuentas = async () => (await g.buscar(`http://externo.test:${P}/`)).items.map(i => i.u + ':' + i.p).join()
      const llav = process.env.ARGONAUTA_LLAVERO
      fs.rmSync(f, { force: true }); g.cerrar()
      try {
        aj.save({ gestores: undefined, noGuardar: [] })
        await entra('x', 'y'); await pregunta('Guardar en argonauta'); await toca('Guardar en argonauta')
        await until(async () => await g.estado() === 'unlocked' && await cuentas() === 'x:y', 'guardada (la bóveda se creó sola)')
        if (dv()) throw new Error('preguntó algo con el llavero')
        await entra('x', 'z'); await pregunta('¿Actualizar la clave de «x» en argonauta?'); await toca('Actualizar')
        await until(async () => await cuentas() === 'x:z', 'clave actualizada, sin repetirla')
        // sin llavero del sistema: crearla pide la contraseña maestra, dos veces
        fs.rmSync(f, { force: true }); g.cerrar(); process.env.ARGONAUTA_LLAVERO = 'no'
        await entra('w', 'v'); await pregunta('Guardar en argonauta'); await toca('Guardar en argonauta')
        await clave('maestra-123'); await clave('maestra-123')
        await until(async () => await g.estado() === 'unlocked' && g.protegida() && await cuentas() === 'w:v', 'creada con contraseña maestra, con la cuenta')
      } finally { process.env.ARGONAUTA_LLAVERO = llav; aj.save({ gestores: undefined, noGuardar: [] }); g.cerrar(); fs.rmSync(f, { force: true }); await go(`${L}/`, 'Inicio') }
    })
    await check('chat con IA (Ctrl+Alt+A): apagado hasta elegir uno, al lado de la página, con su sesión; ancho, error y apagarlo', async () => {
      const ia = require('./src/ia'), ajustes = require('./src/ajustes'), antes = JSON.stringify(ia.SERVICIOS), alt = () => key(wc(), 'A', ['control', 'alt'])
      const boton = () => js(title.webContents, 'ia.hidden ? "" : ia.className'), ancho = () => pg().getBounds().width
      const [aw, ah] = win.getContentSize(); win.setContentSize(1280, 800); await until(() => ancho() > 1200, 'ventana ancha')
      ia.SERVICIOS.claude[1] = `${L}/dos`; ia.SERVICIOS.chatgpt[1] = `${L}/larga`; ia.SERVICIOS.gemini[1] = 'http://localhost:59999/'
      try {
        await go(`${L}/`, 'Inicio'); if (ajustes.prefs.ia?.on || !await boton() || / on\b/.test(await boton())) throw new Error('apagado por defecto, con el botón a la vista')
        const entero = ancho(); alt(); const m = await until(() => view('ia')?.getVisible() && view('ia'), 'panel'), ev = c => js(m.webContents, c)
        const web = t => until(() => win.contentView.children.find(v => v !== pg() && v.webContents.getTitle() === t && v.getVisible()), 'chat ' + t)
        await until(async () => await ev('[ga, gw].map(g => g.hidden ? 0 : g.querySelectorAll(".s").length).join()') === '1,4' && await ev('tabs.hidden') && !await ev('eleccion.hidden'), 'elección')
        if (ajustes.prefs.ia?.on || ancho() !== entero - 420) throw new Error(`abrir: ${ancho()} de ${entero}`)
        await ev('document.querySelector("[data-k=claude]").click(), 1'); let c = await web('Dos')
        if (ia.pref().web !== 'claude' || ia.pref().agente || c.webContents.session === wc().session) throw new Error('sin encender o en la sesión de la página')
        if (c.getBounds().x < pg().getBounds().x + ancho()) throw new Error('encima de la página')
        await until(async () => / on\b/.test(await boton()), 'botón de la barra')
        await ev('sel.value = "chatgpt"; sel.onchange(), 1'); c = await web('Larga')
        // La otra pestaña, apagada, ofrece los suyos; al volver, el mismo chat sin recargar
        await js(c.webContents, 'window.marca = 1'); await ev('tabs.children[0].click(), 1'); await until(async () => !c.getVisible() && await ev('!ga.hidden && gw.hidden && !eleccion.hidden'), 'pestaña Agente')
        await ev('tabs.children[1].click(), 1'); await until(() => c.getVisible(), 'pestaña Chat web'); if (await js(c.webContents, 'window.marca') !== 1) throw new Error('se recargó al cambiar de pestaña')
        await ev(`ask({ op: 'ancho', w: 500, fin: true }), 1`); await until(() => ancho() === entero - 500, 'ancho')
        if (JSON.parse(fs.readFileSync(path.join(dir, 'argonauta', 'ajustes.json'), 'utf8')).ia.ancho !== 500) throw new Error('ancho sin guardar')
        key(c.webContents, 'A', ['control', 'alt']); await until(() => !c.getVisible() && ancho() === entero, 'cerrado desde el chat')
        await js(title.webContents, 'ia.click()'); await until(() => c.getVisible(), 'de vuelta con el botón') // la misma página: la conversación sigue
        const n = BaseWindow.getAllWindows().length; await js(c.webContents, `window.open(${JSON.stringify(L + '/dos')}), 1`)
        const w2 = await until(() => BaseWindow.getAllWindows().length > n && BaseWindow.getAllWindows().find(w => w !== win && w.getTitle().includes('Dos')), 'enlace en otra ventana'); w2.destroy()
        await ev('sel.value = "gemini"; sel.onchange(), 1'); await until(async () => !await ev('fallo.hidden') && /Nadie responde/.test(await ev('por.textContent')) && !c.getVisible(), 'error de carga')
        key(wc(), ',', ['control']) // abre la última sección que se usó: de ahí, a IA
        const sec = await until(() => win.contentView.children.find(v => v.getVisible() && require('./src/vistas').SECTIONS.some(n => v.webContents.getURL().endsWith('#' + n))), 'ajustes'); await until(() => !sec.webContents.isLoading(), 'sección')
        await js(sec.webContents, 'console.log("arg:ajustes:chatia"), 1'); const g = await until(() => view('chatia')?.getVisible() && view('chatia'), 'Ajustes › IA')
        await until(() => js(g.webContents, 'document.querySelector("#iaweb .on")?.dataset.v === "gemini" && document.querySelector("#iagente .on")?.dataset.v === ""'), 'elegido en los ajustes')
        await js(g.webContents, 'iaborrar.click(), 1'); await until(() => js(g.webContents, '/Sesiones del chat cerradas/.test(st.textContent)'), 'cerrar sesiones')
        await js(g.webContents, 'document.querySelector("#iaweb [data-v=\\"\\"]").click(), 1')
        await until(async () => !ia.pref().on && !/ on\b/.test(await boton()) && !m.getVisible() && c.webContents?.isDestroyed() !== false && ancho() === entero, 'apagado')
        // El botón se oculta con el clic derecho y vuelve desde los ajustes; el atajo sirve igual
        shown = null; await js(title.webContents, 'ia.dispatchEvent(new MouseEvent("contextmenu", { cancelable: true })), 1'); (await until(() => shown, 'menú del botón')).items[0].click()
        await until(async () => !await boton(), 'botón oculto'); key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'ajustes cerrados')
        alt(); await until(() => m.getVisible(), 'el atajo con el botón oculto'); key(m.webContents, 'Escape'); await until(() => !m.getVisible(), 'Esc lo cierra')
        key(wc(), ',', ['control']); await until(() => g.getVisible() && js(g.webContents, '!iaboton.classList.contains("on")'), 'apagado en los ajustes')
        await js(g.webContents, 'iaboton.click(), 1'); await until(async () => !!await boton(), 'botón de vuelta')
        key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'ajustes cerrados')
      } finally { Object.assign(ia.SERVICIOS, JSON.parse(antes)); ia.apagar(); win.setContentSize(aw, ah) }
    })
    await check('ventana en blanco: cerrar el panel del chat con utilidades o ajustes abiertos no pone la barra encima', async () => {
      const antes = new Set(BaseWindow.getAllWindows()), ia = require('./src/ia'); key(wc(), 'N', ['control'])
      const w2 = await until(() => BaseWindow.getAllWindows().find(w => !antes.has(w)), 'ventana en blanco'), ve = n => view(n, w2), bar = await until(() => ve('barra')?.getVisible() && ve('barra'), 'barra')
      const alt = v => key(v.webContents, 'A', ['control', 'alt'])
      try {
        key(bar.webContents, 'J', ['control', 'alt']); const u = await until(() => ve('utilidades')?.getVisible() && ve('utilidades'), 'utilidades')
        alt(u); const m = await until(() => ve('ia')?.getVisible() && ve('ia'), 'panel'); key(m.webContents, 'Escape'); await until(() => !m.getVisible(), 'panel cerrado')
        if (bar.getVisible() || !u.getVisible()) throw new Error('la barra quedó encima de las utilidades')
        // Apagarlo desde los ajustes cierra el panel: tampoco
        key(u.webContents, ',', ['control']); const sec = () => w2.contentView.children.find(v => v.getVisible() && require('./src/vistas').SECTIONS.some(n => v.webContents.getURL().endsWith('#' + n)))
        const a = await until(sec, 'ajustes'); alt(a); await until(() => m.getVisible(), 'panel con los ajustes'); ia.apagar(); await until(() => !m.getVisible(), 'panel cerrado al apagarlo')
        if (bar.getVisible() || !sec()) throw new Error('la barra quedó encima de los ajustes')
        key(sec().webContents, 'Escape'); await until(() => !sec() && bar.getVisible(), 'sin nada abierto, la barra vuelve')
      } finally { w2.destroy() }
    })
    await check('cambios sin guardar (beforeunload): pregunta al recargar, navegar y cerrar; Ctrl+Shift+T la reabre; una colgada se cierra', async () => {
      const { dialog } = require('electron'), S = require('./src/salir'), real = dialog.showMessageBoxSync, espera = S.T.ESPERA, { wins } = require('./src/comun')
      let preg = 0, r = 0; dialog.showMessageBoxSync = (w, o) => { if (!w || !/Salir sin guardar/.test(o.message)) throw new Error('diálogo'); preg++; return r }
      const nueva = async (u, titulo) => {
        const antes = new Set(BaseWindow.getAllWindows()); require('./src/comun').abrir.open(u)
        const w = await until(() => BaseWindow.getAllWindows().find(x => !antes.has(x)), 'ventana nueva'), c = () => w.contentView.children[1].webContents
        await titled(titulo, c()); return [w, c]
      }
      // Hasta el primer pintado Chromium descarta las teclas: se repite hasta que llegue una
      const escribir = async c => { c.focus(); await until(async () => {
        if (await js(c, 'i.focus(), i.value')) return true
        for (const type of ['keyDown', 'char', 'keyUp']) c.sendInputEvent({ type, keyCode: 'a' })
      }, `escribir en ${c.getURL()}`) }
      try {
        const [w, c] = await nueva(`${L}/cambios`, 'Cambios'); await escribir(c())
        key(c(), 'R', ['control']); await until(() => preg === 1, 'pregunta al recargar'); if (!await js(c(), 'i.value')) throw new Error('se perdió lo escrito')
        js(c(), 'location.href = "/dos"').catch(() => {}); await until(() => preg === 2, 'pregunta al navegar'); await titled('Cambios', c())
        key(c(), 'W', ['control']); await until(() => preg === 3, 'pregunta al cerrar'); await until(() => js(c(), '!!i.value'), 'sigue abierta'); if (w.isDestroyed()) throw new Error('se cerró')
        r = 1; key(c(), 'R', ['control']); await until(() => preg === 4, 'al recargar, otra vez'); await until(() => js(c(), 'document.title === "Cambios" && i.value === ""'), 'recargada')
        await escribir(c()); key(c(), 'W', ['control']); await until(() => w.isDestroyed(), 'cerrada'); if (preg !== 5) throw new Error(`preguntas: ${preg}`)
        const antes = new Set(BaseWindow.getAllWindows()); shift('T') // su estado se guardó antes de cerrar la página
        const w2 = await until(() => BaseWindow.getAllWindows().find(x => !antes.has(x)), 'reabierta'), c2 = w2.contentView.children[1].webContents; await titled('Cambios', c2)
        w2.close(); await until(() => w2.isDestroyed(), 'sin cambios, cierra'); if (preg !== 5) throw new Error('preguntó sin cambios')
        // «Salir y no volver a preguntar»: queda en ajustes.json y la próxima vez no pregunta
        const aj = require('./src/ajustes'); r = 2
        for (const veces of [6, 6]) { const [x, cx] = await nueva(`${L}/cambios`, 'Cambios'); await escribir(cx()); key(cx(), 'W', ['control']); await until(() => x.isDestroyed(), 'cerrada sin volver a preguntar'); if (preg !== veces || aj.pregunta('cambios')) throw new Error(`preguntas: ${preg}`) }
        aj.setPregunta('cambios', true); r = 1
        S.T.ESPERA = 300; const [w3, c3] = await nueva(`${L}/colgada`, 'Colgada'); await escribir(c3())
        const t0 = Date.now(); w3.close(); await until(() => w3.isDestroyed(), 'colgada: cierra igual'); if (Date.now() - t0 > 3000) throw new Error('esperó a la página')
      } finally { require('./src/ajustes').setPregunta('cambios', true); dialog.showMessageBoxSync = real; S.T.ESPERA = espera }
    })
    await check('Claude Code en el panel: carpeta sugerida por el puerto, permisos, ediciones, adjuntar, detener, errores y cerrar', async () => {
      const ia = require('./src/ia'), ajustes = require('./src/ajustes'), ag = require('./src/agente'), proy = fs.mkdtempSync(path.join(dir, 'proy-')), falso = path.join(dir, 'claude.js'), reg = path.join(dir, 'claude.log')
      // Un claude de mentira con su protocolo: anota lo que recibe y, según el mensaje, pide permiso, espera o se cae
      fs.writeFileSync(falso, `#!/usr/bin/env node
        const fs = require('fs'), w = o => process.stdout.write(JSON.stringify(o) + '\\n'), log = o => fs.appendFileSync(${JSON.stringify(reg)}, JSON.stringify(o) + '\\n')
        log({ args: process.argv.slice(2), cwd: process.cwd(), pid: process.pid }); let b = ''
        const usa = (id, name, input) => { w({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } }); w({ type: 'control_request', request_id: 'p-' + id, request: { subtype: 'can_use_tool', tool_name: name, input, tool_use_id: id } }) }
        const texto = s => { for (const d of s.match(/[^]{1,4}/g)) w({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: d } } }); w({ type: 'assistant', message: { content: [{ type: 'text', text: s }] } }) }
        process.stdin.on('data', d => { b += d; let i; while ((i = b.indexOf('\\n')) >= 0) { const o = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); log(o)
          if (o.type === 'user') { const s = o.message.content.at(-1).text
            if (s === 'edita') usa('t1', 'Edit', { file_path: process.cwd() + '/a.txt', old_string: 'uno', new_string: 'dos' })
            else if (s === 'borra') usa('t2', 'Bash', { command: 'rm a.txt', description: 'Borrar' })
            else if (s === 'cae') { console.error('se cayó feo'); process.exit(3) }
            else if (s !== 'espera') { texto('**Hola** <img src=x onerror="document.title=1"> \`x\`'); w({ type: 'result', subtype: 'success' }) } }
          if (o.type === 'control_response') { const r = o.response.response, id = o.response.request_id.slice(2), ok = r.behavior === 'allow'; if (ok && id === 't1') fs.writeFileSync('a.txt', r.updatedInput.new_string)
            w({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: !ok, content: ok ? 'bien' : 'rechazado' }] } }); texto('Listo'); w({ type: 'result', subtype: 'success' }) }
          if (o.type === 'control_request' && o.request.subtype === 'interrupt') w({ type: 'result', subtype: 'error_during_execution' }) } })
        process.stdin.on('end', () => process.exit())`, { mode: 0o755 })
      const recibido = () => fs.readFileSync(reg, 'utf8').trim().split('\n').map(l => JSON.parse(l)), vivo = pid => { try { process.kill(pid, 0); return true } catch { return false } }
      const [aw, ah] = win.getContentSize(); win.setContentSize(1280, 800); fs.writeFileSync(path.join(proy, 'package.json'), '{}')
      const srv = require('child_process').spawn(process.execPath, ['-e', 'require("http").createServer((q,r)=>r.setHeader("content-type","text/html").end("<title>Proyecto</title>")).listen(0,function(){console.log(this.address().port)})'], { cwd: proy, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
      try {
        const puerto = await new Promise(r => srv.stdout.once('data', d => r(+String(d))))
        if (process.platform === 'linux' && ag.carpetaDe(puerto) !== proy) throw new Error(`carpeta del puerto: ${ag.carpetaDe(puerto)}`)
        if (process.platform === 'win32') return // un .js no es ejecutable ahí
        process.env.ARGONAUTA_CLAUDE = falso; await go(`http://localhost:${puerto}/`, 'Proyecto'); ia.elegir('code'); key(wc(), 'A', ['control', 'alt'])
        const v = await until(() => view('agente')?.getVisible() && view('agente'), 'panel'), ev = c => js(v.webContents, c), log = r => until(async () => r.test(await ev('log.innerText')), `${r}`).catch(async e => { throw new Error(e.message + ' (hay ' + await ev('document.body.innerText') + ')') })
        const di = s => ev(`t.value = ${JSON.stringify(s)}, t.focus(), 1`).then(() => key(v.webContents, 'Return')), libre = () => until(() => ev('!enviar.hidden'), 'fin del turno'), clic = s => until(() => ev(`(b => b && (b.click(), true))([...document.querySelectorAll('.permiso button')].find(b => b.textContent === ${JSON.stringify(s)}))`), s)
        await until(() => ev('!inicio.hidden && !sug.hidden'), 'carpeta sugerida'); if (fs.existsSync(reg)) throw new Error('arrancó sin carpeta')
        await ev('sug.click(), 1'); await until(() => ev('!pie.hidden'), 'listo para escribir')
        if (ajustes.prefs.ia.carpetas?.[`localhost:${puerto}`] !== proy) throw new Error('carpeta sin recordar')
        await ev('pagina.checked = captura.checked = true, 1'); await di('hola'); await log(/Hola/); await libre()
        if (!await ev('!!log.querySelector(".el b") && !log.querySelector("img") && document.title !== "1"')) throw new Error('el texto se puso como HTML')
        const [ini, u1] = recibido(), c1 = u1.message.content
        if (ini.cwd !== fs.realpathSync(proy) || ini.args[ini.args.indexOf('--permission-mode') + 1] !== 'default' || ini.args.some(a => /dangerously/.test(a))) throw new Error('arranque: ' + JSON.stringify(ini))
        if (c1.map(c => c.type).join() !== 'image,text,text' || !c1[1].text.includes(`localhost:${puerto}`)) throw new Error('adjuntos')
        fs.writeFileSync(path.join(proy, 'a.txt'), 'uno'); await di('edita'); await log(/Permitir: Editar\? a\.txt[\s\S]*- uno[\s\S]*\+ dos/)
        await wait(200); if (fs.readFileSync(path.join(proy, 'a.txt'), 'utf8') !== 'uno') throw new Error('editó sin permiso')
        await clic('Permitir'); await log(/1 archivo cambiado/); if (fs.readFileSync(path.join(proy, 'a.txt'), 'utf8') !== 'dos') throw new Error('sin editar')
        await di('borra'); await log(/rm a\.txt/); if (/todas las ediciones/.test(await ev('log.innerText'))) throw new Error('un comando no es una edición')
        if (await ev(`getComputedStyle(log.querySelector('.permiso pre')).whiteSpace`) === 'pre') throw new Error('el comando puede quedar cortado')
        await clic('Rechazar'); await libre(); if (recibido().at(-1).response.response.behavior !== 'deny') throw new Error('rechazar')
        await di('edita'); await clic('Permitir todas las ediciones'); await libre()
        if (recibido().at(-1).response.response.updatedPermissions?.[0].mode !== 'acceptEdits' || await ev('modo.value') !== 'acceptEdits') throw new Error('todas las ediciones')
        await di('espera'); await until(() => ev('!parar.hidden'), 'Detener')
        const { dialog } = require('electron'), caja = dialog.showMessageBox; let preg = '' // con Claude trabajando, cerrar pregunta
        try { dialog.showMessageBox = async (w, o) => { preg = o.message; return { response: 0 } }; win.close(); await until(() => preg === 'Claude Code está trabajando', 'pregunta al cerrar'); if (win.isDestroyed()) throw new Error('se cerró') } finally { dialog.showMessageBox = caja }
        key(v.webContents, 'Escape'); await log(/Detenido/); if (!v.getVisible()) throw new Error('Esc cerró el panel')
        await di('borra'); await log(/Ejecutar\? Borrar/); key(v.webContents, 'A', ['control', 'alt']); await until(() => !v.getVisible(), 'cerrado')
        await js(title.webContents, 'ia.click()'); await until(() => v.getVisible(), 'de vuelta'); await clic('Rechazar'); await libre() // la conversación siguió abierta
        await di('cae'); await log(/se cayó feo/); await di('hola'); await libre()
        const ult = recibido().filter(o => o.args).at(-1); if (!ult.args.includes('--continue') || !ult.args.includes('--fork-session')) throw new Error('tras caerse no retoma')
        // El chat web al lado: el agente sigue vivo, y apagar uno no toca al otro
        const m = view('ia'), web0 = ia.SERVICIOS.gemini[1]; ia.SERVICIOS.gemini[1] = `${L}/dos`
        try {
          await js(m.webContents, 'tabs.children[1].click(), 1'); await js(m.webContents, 'document.querySelector("[data-k=gemini]").click(), 1')
          const c = await until(() => win.contentView.children.find(y => y !== pg() && y.webContents.getTitle() === 'Dos' && y.getVisible()), 'chat web'); if (v.getVisible()) throw new Error('el agente encima del chat web')
          ia.apagar('web'); await until(() => !win.contentView.children.includes(c), 'chat web apagado'); if (!vivo(ult.pid) || ia.pref().agente !== 'code') throw new Error('apagó el agente')
          await js(m.webContents, 'tabs.children[0].click(), 1'); await until(() => v.getVisible(), 'de vuelta al agente'); await log(/Hola/)
        } finally { ia.SERVICIOS.gemini[1] = web0 }
        ia.apagar('agente'); await until(() => !vivo(ult.pid) && !view('agente'), 'proceso cerrado al apagar')
      } finally { delete process.env.ARGONAUTA_CLAUDE; srv.kill(); ia.apagar(); win.setContentSize(aw, ah) }
    })
    await check('bienvenida: seis pasos (zen o clásico; Tus máquinas conecta un repo), desde la paleta; Esc la cierra y queda anotada; las novedades', async () => {
      const ajustes = require('./src/ajustes')
      const NV = require('./src/novedades.json').version, sig = NV.replace(/\d+$/, d => +d + 1) // la de las novedades de ahora y una posterior: sin suponer cuál es
      if (!ajustes.novedades('0.7.2') || !ajustes.novedades('0.11.2') || !ajustes.novedades('0.25.0') || !ajustes.novedades('0.30.0') || ajustes.novedades(NV) || ajustes.novedades('prueba') || ajustes.vista('0.5.0') !== NV || ajustes.vista(sig) !== sig) throw new Error('novedades()')
      if (require('./src/ajustes').firstRun) throw new Error('con ajustes.json no es la primera vez')
      shift('P'); const pal = await until(() => view('paleta')?.getVisible() && view('paleta'), 'paleta')
      await js(pal.webContents, 'i.value = "bienvenida"; i.oninput(), 1'); key(pal.webContents, 'Return')
      const w = await until(() => view('bienvenida')?.getVisible() && view('bienvenida'), 'bienvenida visible'), ev = c => js(w.webContents, c)
      await until(async () => /versión \d/.test(await ev('ver.textContent')) && await ev('document.querySelector(".paso.on").id') === 'p1', 'primer paso')
      await ev('sig.click(), 1'); if (await ev('document.querySelector(".paso.on").id') !== 'pz') throw new Error('Siguiente')
      { const aj = require('./src/ajustes'); if (await ev('modos.querySelector(".on")?.dataset.v') !== 'zen') throw new Error('zen por defecto')
        await ev('modos.querySelector("[data-v=clasico]").click(), 1'); await until(() => aj.prefs.pestanas === true, 'clásico: con pestañas')
        await ev('modos.querySelector("[data-v=zen]").click(), 1'); await until(() => aj.prefs.pestanas === undefined, 'zen: sin pestañas') }
      await ev('sig.click(), 1'); if (await ev('document.querySelector(".paso.on").id') !== 'p2') throw new Error('Siguiente')
      key(w.webContents, 'Right'); await until(async () => await ev('document.querySelector(".paso.on").id') === 'p3', 'mientras desarrollas')
      if (!/Ctrl\+Alt\+S[\s\S]*Ctrl\+Alt\+M/.test(await ev('p3.innerText'))) throw new Error('sin lo nuevo')
      key(w.webContents, 'Right'); await until(async () => await ev('document.querySelector(".paso.on").id') === 'pm', 'tus máquinas')
      if (!/Ctrl\+Alt\+P/.test(await ev('pm.innerText'))) throw new Error('sin los perfiles')
      const { execFileSync } = require('child_process'), bare = path.join(dir, 'bien.git'); execFileSync('git', ['init', '-q', '--bare', bare]); execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD', 'refs/heads/main'])
      const sx = require('./src/sincronizar')
      try {
        await ev(`remoto.value = ${JSON.stringify(bare)}; con.click(), 1`)
        await until(async () => /Conectado/.test(await ev('st.textContent')) && !(await ev('syok.hidden')), 'conectado desde la bienvenida', 20000)
        if (!sx.S.repos().includes('personal')) throw new Error('sin el repo')
      } finally { await sx.S.desconectar('personal').catch(() => {}) }
      key(w.webContents, 'Right'); await until(async () => await ev('document.querySelector(".paso.on").id + sig.textContent') === 'p4Empezar', 'último paso: Empezar')
      await ev('document.querySelector("#url [data-v=cambio]").click(), 1'); await until(() => require('./src/ajustes').urlMode === 'cambio', 'modo de la URL')
      await ev('document.querySelector("#url [data-v=siempre]").click(), 1'); await until(() => require('./src/ajustes').urlMode === 'siempre', 'de vuelta a siempre')
      key(w.webContents, 'Escape'); await until(() => !w.getVisible(), 'Esc la cierra')
      const b = JSON.parse(fs.readFileSync(path.join(dir, 'argonauta', 'ajustes.json'), 'utf8')).bienvenida
      if (b !== ajustes.vista(require('./package.json').version)) throw new Error(`bienvenida: ${b}`)
      // Las novedades: una tarjeta; su enlace abre Ajustes › Perfiles
      shift('P'); const pal2 = await until(() => view('paleta')?.getVisible() && view('paleta'), 'paleta')
      await js(pal2.webContents, 'i.value = "novedades"; i.oninput(), 1'); key(pal2.webContents, 'Return')
      await until(() => w.getVisible(), 'novedades visibles')
      await until(async () => await ev('document.querySelector(".paso.on").id + "|" + sig.textContent + "|" + dots.style.visibility + "|" + atras.hidden') === 'nov|Listo|hidden|true', 'una sola tarjeta')
      // con poco alto tampoco se corta por arriba (estaba centrada a secas: el título quedaba pegado al borde)
      const aire = () => ev('Math.round(document.querySelector("#nov h1").getBoundingClientRect().top - card.getBoundingClientRect().top)')
      if (await aire() < 24) throw new Error(`el título, a ${await aire()} px del borde`)
      await ev('card.style.height = "320px", 1'); if (await aire() < 24) throw new Error(`con poco alto, a ${await aire()} px`); await ev('card.style.height = "", 1')
      if (!(await ev(`novl.querySelectorAll("li").length === ${require("./src/novedades.json").items.length} && !!novl.querySelector("li b")`))) throw new Error('las novedades (novedades.json), sin pintar')
      const conEnlace = require('./src/novedades.json').items.find(n => n.ir) // no todas las versiones traen una con enlace
      if (conEnlace) {
        await ev(`[...document.querySelectorAll("#nov a")].find(a => a.textContent === ${JSON.stringify(conEnlace.enlace.es)}).click(), 1`)
        const gen = await until(() => view(conEnlace.ir)?.getVisible() && view(conEnlace.ir), conEnlace.ir)
        if (w.getVisible()) throw new Error('las novedades siguen abiertas')
        key(gen.webContents, 'Escape'); await until(() => !gen.getVisible(), 'ajustes cerrados')
      } else { key(w.webContents, 'Escape'); await until(() => !w.getVisible(), 'novedades cerradas') }
    })
    await check('documentación: las dos páginas iguales y al día (atajos y utilidades), su buscador, y se abre desde la paleta y Acerca de', async () => {
      const lee = f => fs.readFileSync(path.join(__dirname, 'docs', f), 'utf8'), en = lee('docs/index.html'), es = lee('es/docs/index.html')
      const igual = re => [en, es].map(h => [...h.matchAll(re)].map(m => m[1]).join()); for (const re of [/<section id="(\w+)"/g, /<li><a href="#(\w+)"/g]) { const [a, b] = igual(re); if (!a || a !== b) throw new Error(`secciones distintas: ${a} | ${b}`) }
      if (igual(/(<tr>)/g)[0] !== igual(/(<tr>)/g)[1]) throw new Error('tablas distintas')
      const plano = h => h.replace(/<\/?kbd>/g, '').replace(/&amp;/g, '&')
      const { KEYS } = require('./src/teclas'), falta = KEYS.map(k => k[0]).filter(k => !plano(es).includes(`<td>${k}</td>`)); if (falta.length) throw new Error('atajos sin documentar: ' + falta)
      const uts = [...fs.readFileSync(path.join(__dirname, 'src/vistas/utilidades.html'), 'utf8').matchAll(/^      \['[a-z0-9-]+', '([^']*)', '/gm)].map(m => m[1].replace(/^{{|}}$/g, '')).filter(u => !es.includes(`<strong>${u}</strong>`)); if (uts.length) throw new Error('utilidades sin documentar: ' + uts)
      for (const h of [en, es]) for (const [, id] of h.matchAll(/href="#(\w+)"/g)) if (!h.includes(`id="${id}"`)) throw new Error('enlace roto: #' + id)
      const url = require('url').pathToFileURL(path.join(__dirname, 'docs/es/docs/index.html')).href; process.env.ARGONAUTA_DOCS = url
      try {
        const abre = async f => { const antes = new Set(BaseWindow.getAllWindows()); await f(); const w = await until(() => BaseWindow.getAllWindows().find(w => !antes.has(w)), 'otra ventana'); await until(() => w.contentView.children.some(v => v.webContents.getURL() === url), 'la documentación'); return w }
        await go(`${L}/dos`, 'Dos'); const w = await abre(async () => {
          key(wc(), ',', ['control']); const any = await until(() => win.contentView.children.find(v => v.getVisible() && require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop())), 'ajustes')
          await js(any.webContents, 'document.querySelector("nav [data-s=acerca]")?.click(), 1'); const s = await until(() => view('acerca')?.getVisible() && view('acerca'), 'Acerca de')
          await until(() => js(s.webContents, '!!docs.onclick && !!docs.textContent'), 'el enlace'); await js(s.webContents, 'docs.click(), 1') })
        const p = w.contentView.children.find(v => v.webContents.getURL() === url).webContents, ev = c => js(p, c); await until(() => ev('typeof buscar === "function"'), 'lista')
        const foto = async n => { if (process.env.FOTOS) { await wait(300); fs.writeFileSync(path.join(process.env.FOTOS, n), (await p.capturePage()).toPNG()) } }; await foto('docs1.png')
        if (await ev('[...document.images].some(i => { i.loading = "eager"; return !i.getAttribute("src") })')) throw new Error('imagen sin src'); await until(() => ev('[...document.images].every(i => i.complete && i.naturalWidth)'), 'las capturas')
        await ev('q.value = "graficos", q.oninput(), 1'); if (!await ev('!nada.hidden')) throw new Error('no dice que nada coincide')
        await ev('q.value = "SCRYPT contrasenas", q.oninput(), 1'); if (await ev('secs.filter(s => !s.hidden).map(s => s.id).join()') !== 'utilidades') throw new Error('buscador')
        await ev('q.value = "", q.oninput(), document.getElementById("utilidades").scrollIntoView(), 1'); await until(() => ev('document.querySelector("[aria-current]")?.hash === "#utilidades"'), 'marca la sección'); await foto('docs2.png')
        w.setSize(420, 800); await until(() => ev('innerWidth < 500'), 'angosta'); if (await ev('document.documentElement.scrollWidth > innerWidth')) throw new Error('se sale de lado en una ventana angosta'); await foto('docs3.png'); w.close(); await until(() => w.isDestroyed(), 'cerrada')
      } finally { delete process.env.ARGONAUTA_DOCS }
    })
    await check('Ajustes › Acerca de: versión, autor y repositorio (el enlace se abre fuera)', async () => {
      const { shell } = require('electron'), opened = [], real = shell.openExternal; shell.openExternal = async u => { opened.push(u) }
      try {
        key(wc(), ',', ['control']); const any = await until(() => win.contentView.children.find(v => require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop()) && v.getVisible()), 'ajustes')
        await js(any.webContents, 'document.querySelector("nav [data-s=acerca]")?.click(), 1')
        const sec = await until(() => view('acerca')?.getVisible() && view('acerca'), 'sección Acerca de'), ev = c => js(sec.webContents, c)
        const v = require('./package.json').version
        await until(async () => await ev('ver.textContent') === `versión ${v}`, `versión ${v}`)
        if (await ev('autor.textContent + " " + repo.textContent') !== 'axelroman-dev github.com/axelroman-dev/argonauta') throw new Error('autor o repositorio')
        if (!(await ev('!!document.querySelector("#ic svg") && /^\\d/.test(elv.textContent)'))) throw new Error('sin el ícono o la versión de Electron')
        await ev('repo.click(), 1'); await until(() => opened[0] === 'https://github.com/axelroman-dev/argonauta', 'abre el repositorio')
        await ev('console.log("arg:acerca:" + JSON.stringify({ op: "link", u: "https://ejemplo.com" })), 1'); await wait(200)
        if (opened.length !== 1) throw new Error('abrió un enlace que no es del repositorio')
        // Buscar actualizaciones: pregunta ya (sin la respuesta del día); con una nueva, el botón la baja (aquí no es
        // el instalador ni el AppImage: abre la página del release). Si GitHub falla, lo dice
        process.env.ARGONAUTA_RELEASES = `${L}/releases`; const n = releases
        await ev('bus.click(), 1'); await until(async () => await ev('res.textContent') === 'Hay una versión nueva: 99.1.0' && releases === n + 1, 'hay una nueva')
        if (await ev('bus.textContent') !== 'Descargar') throw new Error(await ev('bus.textContent'))
        await ev('bus.click(), 1'); await until(() => opened[1] === 'https://github.com/axelroman-dev/argonauta/releases/tag/v99.1.0', 'abre la página del release')
        process.env.ARGONAUTA_RELEASES = `${L}/no-existe`; await ev('nueva = false, bus.disabled = false, bus.click(), 1')
        await until(async () => /^No se pudo buscar: /.test(await ev('res.textContent')), 'error al buscar')
        delete process.env.ARGONAUTA_RELEASES
        key(sec.webContents, 'Escape'); await until(() => !sec.getVisible(), 'cerrado con Esc')
      } finally { shell.openExternal = real }
    })
    await check('idiomas: claves de en.json al día, y el selector de Ajustes › General (vale al reiniciar)', async () => {
      const { faltan, sobran, malas } = require('./src/idiomas/claves').revisar()
      if (faltan.length || sobran.length || malas.length) throw new Error(JSON.stringify({ faltan, sobran, malas }))
      const comun = require('./src/comun'), real = comun.reiniciar, { shell } = require('electron'), realOpen = shell.openExternal
      let reinicios = 0, opened = []; comun.reiniciar = () => reinicios++; shell.openExternal = async u => { opened.push(u) }
      const A = path.join(dir, 'argonauta', 'ajustes.json'), read = () => JSON.parse(fs.readFileSync(A, 'utf8'))
      try {
        await go(`${L}/dos`, 'Dos'); key(wc(), ',', ['control'])
        const any = await until(() => win.contentView.children.find(v => require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop()) && v.getVisible()), 'ajustes')
        await js(any.webContents, 'document.querySelector("nav [data-s=general]")?.click(), 1')
        const sec = await until(() => view('general')?.getVisible() && view('general'), 'General'), ev = c => js(sec.webContents, c)
        const estado = () => ev('[...idioma.children].find(b => b.className === "on")?.dataset.v + (reini.hidden ? "" : " reiniciar")')
        if (!/Idioma/.test(await ev('document.body.innerText'))) throw new Error('sin la fila de idioma (o no en español)')
        if (await ev('document.body.innerHTML.includes("{{")')) throw new Error('quedaron marcas {{…}} sin reemplazar')
        if (await estado() !== 'en reiniciar') throw new Error(`al empezar: ${await estado()}`) // sin elegir, inglés (aquí está forzado el español)
        await ev('idioma.querySelector("[data-v=es]").click()'); await until(() => read().idioma === 'es', 'idioma es en ajustes.json')
        await until(async () => await estado() === 'es', 'español, sin reiniciar (es el actual)')
        { const { dialog } = require('electron'), caja = dialog.showMessageBox; let ofrecio = ''; dialog.showMessageBox = async (w, o) => { ofrecio = o.message + '|' + o.buttons.join(); return { response: 0 } } // «Después»
          try { await ev('idioma.querySelector("[data-v=en]").click()'); await until(() => read().idioma === 'en', 'idioma en en ajustes.json')
            await until(() => /^El idioma cambia al reiniciar argonauta.*\|Después,Reiniciar ahora$/.test(ofrecio), 'ofrece reiniciar'); await wait(100); if (reinicios) throw new Error('reinició con «Después»') } finally { dialog.showMessageBox = caja } }
        await until(async () => await estado() === 'en reiniciar', 'English, con «Reiniciar ahora»')
        const { dialog } = require('electron'), caja = dialog.showMessageBox; let preg = 0, r = 0 // pregunta, con «no volver a preguntar»
        try {
          dialog.showMessageBox = async (w, o) => { if (!/Reiniciar argonauta/.test(o.message) || o.buttons[2] !== 'Reiniciar y no volver a preguntar') throw new Error('diálogo'); preg++; return { response: r } }
          await ev('reini.click()'); await until(() => preg === 1, 'pregunta'); await wait(100); if (reinicios) throw new Error('reinició sin confirmar')
          r = 2; await ev('reini.click()'); await until(() => reinicios === 1, 'reinició'); await ev('reini.click()'); await until(() => reinicios === 2 && preg === 2, 'sin volver a preguntar')
          await until(async () => read().preguntas?.reiniciar === false, 'guardado')
          await ev('document.querySelector("nav [data-s=avisos]").click(), 1'); const av = await until(() => view('avisos')?.getVisible() && view('avisos'), 'Avisos y preguntas')
          await until(() => js(av.webContents, '!document.querySelector("#preguntas [data-k=reiniciar]")?.classList.contains("on")'), 'apagada en Avisos y preguntas')
          await js(av.webContents, 'document.querySelector("#preguntas [data-k=reiniciar]").click()'); await until(() => read().preguntas.reiniciar === true, 'encendida de nuevo')
        } finally { dialog.showMessageBox = caja }
        await ev('trad.querySelector("[data-u=en]").click()'); await until(() => opened.length, 'enlace a en.json')
        if (opened[0] !== require('./package.json').homepage + '/blob/main/src/idiomas/en.json') throw new Error(opened[0])
        await ev('idioma.querySelector("[data-v=es]").click()'); await until(async () => await estado() === 'es', 'español, sin reiniciar (es el actual)')
      } finally {
        comun.reiniciar = real; shell.openExternal = realOpen
        const p = read(); delete p.idioma; fs.writeFileSync(A, JSON.stringify(p)); require('./src/ajustes').prefs.idioma = undefined
        const abiertas = () => win.contentView.children.filter(v => v.getVisible() && require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop())) // todas: Esc cierra la que se ve
        await until(() => { for (const g of abiertas()) key(g.webContents, 'Escape'); return !abiertas().length }, 'ajustes cerrados')
      }
    })
    await check('ajustes (Ctrl+,): modo de la URL, avisos, mocks y bloqueos desde el panel, y Ctrl+Shift+U', async () => {
      const ev = (n, c) => view(n).webContents.executeJavaScript(c), A = path.join(dir, 'argonauta'), read = f => JSON.parse(fs.readFileSync(path.join(A, f), 'utf8'))
      const shown = n => until(() => view(n)?.getVisible(), `sección ${n} visible`), hidden = n => until(() => !view(n)?.getVisible(), `sección ${n} oculta`)
      const type = (n, sel, v) => ev(n, `{ const e = [...document.querySelectorAll(${JSON.stringify(sel)})].at(-1); e.value = ${JSON.stringify(v)}; e.dispatchEvent(new Event('input')) }`)
      await go(`${L}/dos`, 'Dos'); key(wc(), ',', ['control']) // abre la última sección usada: de ahí, a General
      const last = await until(() => win.contentView.children.find(v => require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop()) && v.getVisible()), 'ajustes')
      await last.webContents.executeJavaScript('document.querySelector("nav [data-s=general]")?.click(), 1'); await shown('general')
      await ev('general', 'document.querySelector("nav [data-s=apariencia]").click()'); await shown('apariencia')
      await ev('apariencia', 'document.querySelector("#url [data-v=nunca]").click()'); await until(() => read('ajustes.json').url === 'nunca', 'nunca en ajustes.json')
      await ev('apariencia', 'document.querySelector("#url [data-v=siempre]").click()')
      ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('apariencia', 'Pestañas'); await until(() => ev('apariencia', '/^Pestañas/.test(document.querySelector(".resaltado")?.textContent || "")'), 'la paleta lleva a Pestañas')
      await ev('apariencia', 'document.querySelector("nav [data-s=avisos]").click()'); await shown('avisos'); await until(() => read('ajustes.json').url === 'siempre', 'siempre')
      // avisos: un interruptor por tipo; apagar «Peticiones que fallan» los silencia, y se guarda en ajustes.json
      const sws = await ev('avisos', '[...document.querySelectorAll("#avisos .sw")].map(b => b.dataset.k + (b.classList.contains("on") ? "+" : "-")).join(" ")')
      if (sws !== 'peticiones+ cors+ redir+ recargas+ sincache+ hmr+ otros- version+ tam+ sync+') throw new Error(sws)
      await ev('avisos', 'document.querySelector("#avisos [data-k=peticiones]").click()')
      await until(() => read('ajustes.json').avisos?.peticiones === false, 'peticiones apagado en ajustes.json')
      await until(async () => !(await ev('avisos', 'document.querySelector("#avisos [data-k=peticiones]").classList.contains("on")')), 'interruptor apagado')
      js(wc(), 'fetch("/api/falla?apagado"), 1'); await wait(1000)
      if (/apagado/.test(await avisos())) throw new Error('avisó con el tipo apagado')
      await ev('avisos', 'document.querySelector("#avisos [data-k=peticiones] + span").click()') // el texto también lo cambia
      await until(() => read('ajustes.json').avisos?.peticiones === true, 'peticiones encendido de nuevo')
      js(wc(), 'fetch("/api/falla?encendido"), 1'); await until(async () => /encendido/.test(await avisos()), 'avisa de nuevo')
      // Encabezados: con el host de la página, agregar uno lo guarda (600) y vale desde la próxima petición
      await ev('avisos', 'document.querySelector("nav [data-s=mocks]").click()'); await shown('mocks')
      if (await ev('mocks', 'reglas.hidden || getComputedStyle(reglas).display === "none"')) throw new Error('Reglas por sitio sin sus pestañas')
      await ev('mocks', 'document.querySelector("#reglas [data-s=encabezados]").click()'); await shown('encabezados'); await hidden('mocks')
      if (await ev('encabezados', '[...document.querySelectorAll("#marco .on")].map(a => a.textContent).join()') !== 'Reglas por sitio,Encabezados') throw new Error('la entrada y la pestaña marcadas')
      if (process.env.FOTOS) fs.writeFileSync(path.join(process.env.FOTOS, 'reglas.png'), (await view('encabezados').webContents.capturePage()).toPNG())
      if (await ev('encabezados', 'host.value') !== `localhost:${P}`) throw new Error('encabezados no abrió con el host de la página')
      await ev('encabezados', 'document.querySelector(".add").click()'); await type('encabezados', '.k', 'X-Desde-Ajustes'); await type('encabezados', '.v', 'si')
      const hf = path.join(dir, 'argonauta', 'encabezados.json')
      await until(() => fs.existsSync(hf) && JSON.parse(fs.readFileSync(hf, 'utf8'))[`localhost:${P}`]?.['X-Desde-Ajustes'] === 'si', 'encabezado en encabezados.json')
      if (process.platform !== 'win32' && (fs.statSync(hf).mode & 0o777) !== 0o600) throw new Error('encabezados.json sin 600')
      if ((await js(wc(), 'fetch("/eco").then(r => r.json())'))['x-desde-ajustes'] !== 'si') throw new Error('el encabezado no llegó')
      await ev('encabezados', 'document.querySelector(".r button[title=Borrar]").click()')
      await until(() => !Object.keys(JSON.parse(fs.readFileSync(hf, 'utf8'))).length, 'encabezados.json vacío')
      await ev('encabezados', 'document.querySelector("#reglas [data-s=mocks]").click()'); await shown('mocks'); await hidden('encabezados')
      if (await ev('mocks', 'host.value') !== `localhost:${P}`) throw new Error('no abrió con el host de la página')
      await ev('mocks', 'document.querySelector(".add").click()'); await type('mocks', '.ruta', '/api/panel'); await type('mocks', '.det textarea:not(.h)', '{"desde":"panel"}')
      await until(() => read('mocks.json')[`localhost:${P}`]?.[0]?.json?.desde === 'panel', 'regla en mocks.json')
      await type('mocks', '.r:not(.hd) input:nth-of-type(2)', 'abc'); await until(async () => /inválidos/.test(await ev('mocks', 'st.textContent')), 'aviso de campo inválido')
      await type('mocks', '.r:not(.hd) input:nth-of-type(2)', '201'); await until(() => read('mocks.json')[`localhost:${P}`][0].estado === 201, 'estado 201')
      await has('Mocks: 1')
      const r = await js(wc(), `fetch('/api/panel').then(async r => r.status + ' ' + await r.text())`)
      if (r !== '201 {"desde":"panel"}') throw new Error(r)
      await ev('mocks', 'document.querySelector("#reglas [data-s=bloqueos]").click()'); await shown('bloqueos')
      if (await ev('bloqueos', 'host.value') !== '*') throw new Error('bloqueos no abrió en todos los sitios')
      await ev('bloqueos', 'document.querySelector(".add").click()'); await type('bloqueos', '.r input', '*/bloq-panel*')
      await until(() => read('bloqueos.json')['*']?.[0] === '*/bloq-panel*', 'patrón en bloqueos.json'); await has('Bloqueadas')
      shift('U', view('bloqueos').webContents); await shown('credenciales'); await hidden('bloqueos')
      // Usuarios de prueba: todos los sitios a la vista, el de la página primero; buscar, agregar uno y otro sitio, borrar un sitio
      shift('U', view('credenciales').webContents); await hidden('credenciales')
      const UF = path.join(A, 'usuarios.json'), H = `localhost:${P}`, us = () => read('usuarios.json'), cr = c => ev('credenciales', c), sitios = () => cr('[...lista.children].filter(c => c.dataset.h).map(c => c.dataset.h + "=" + [...c.querySelectorAll(".r")].map(r => r.querySelectorAll("input")[1].value)).join("|")')
      try {
        fs.writeFileSync(UF, JSON.stringify({ 'localhost:9001': [{ nombre: 'Admin', usuario: 'admin', clave: 'x1' }, { nombre: 'QA', usuario: 'qa@test.com', clave: 'x2' }], 'app.test': [{ nombre: 'Demo', usuario: 'demo', clave: 'x3' }], raro: 'no es una lista' }))
        shift('U'); await shown('credenciales'); await until(async () => await sitios() === `${H}=|app.test=demo|localhost:9001=admin,qa@test.com`, 'todos los sitios').catch(async e => { throw new Error(e.message + ': ' + await sitios()) })
        if (process.env.FOTOS) { await wait(500); fs.writeFileSync(path.join(process.env.FOTOS, 'usuarios.png'), (await view('credenciales').webContents.capturePage()).toPNG()) }
        await cr('q.value = "qa@", q.oninput(), 1'); if (await sitios() !== 'localhost:9001=qa@test.com') throw new Error('buscar: ' + await sitios()); await cr('lista.querySelector(".r [type=password]").value = "nueva", lista.querySelector(".r [type=password]").oninput(), q.value = "", q.oninput(), 1')
        await until(() => us()['localhost:9001'][1].clave === 'nueva' && us()['localhost:9001'][0].clave === 'x1', 'editar con la búsqueda puesta'); if (us().raro !== 'no es una lista') throw new Error('tocó lo que no entiende')
        await cr('host.value = "http://Otro.test:81/login?x=1", mas.click(), 1'); if (await cr('document.activeElement.closest(".si")?.dataset.h') !== 'otro.test:81') throw new Error('agregar un sitio')
        await cr('{ const i = document.activeElement; i.value = "Nuevo"; i.oninput() }'); await until(() => us()['otro.test:81']?.[0].nombre === 'Nuevo', 'guardado en otro sitio')
        await cr(`(c => { c.querySelector('.h button').click(); document.querySelector('#cfd .rm').click() })([...lista.children].find(c => c.dataset.h === 'localhost:9001')), 1`); await until(() => !us()['localhost:9001'] && us()['app.test'], 'un sitio borrado')
        shift('U', view('credenciales').webContents); await hidden('credenciales')
      } finally { fs.rmSync(UF, { force: true }) }
      fs.rmSync(path.join(A, 'mocks.json')); fs.rmSync(path.join(A, 'bloqueos.json')); await go(`${L}/dos`, 'Dos'); await hasnt('Mocks'); await hasnt('Bloqueadas')
    })
    await check('atajos: cambiarlos, quitarlos, conflictos y restablecer en Ajustes › Atajos; las teclas, la paleta y los textos', async () => {
      const A = require('./src/atajos'), aj = require('./src/ajustes'), S = () => view('atajos'), ev = c => S().webContents.executeJavaScript(c), tj = c => js(title.webContents, c)
      const fila = id => `document.querySelector('.a[data-id="${id}"]')`, k = id => ev(`${fila(id)}.querySelector('.k').textContent`), clic = (id, n) => ev(`${fila(id)}.children[${n}].click(), 1`)
      const abrir = async () => { [...require('./src/comun').wins].find(w => w.win === win).ajustes('atajos'); await until(async () => S()?.getVisible() && await ev('document.querySelectorAll(".a").length > 60'), 'Ajustes › Atajos') }
      const cerrar = async () => { key(S().webContents, 'Escape'); await until(() => !S().getVisible(), 'cerrado') }
      const graba = async (id, ...t) => { await clic(id, 1); await until(() => A.captura, 'grabando'); key(S().webContents, ...t) }
      // Todo comando tiene su clave, sin atajos repetidos, y la terminal los entiende
      const me = [...require('./src/comun').wins].find(w => w.win === win), todas = Object.values(A.DEF).flat()
      if (new Set(todas).size !== todas.length || todas.some(A.rechazo)) throw new Error('DEF: ' + todas.filter((c, i) => todas.indexOf(c) !== i || A.rechazo(c)))
      for (const [i, c] of [[{ key: 'l', control: true }, 'Ctrl+L'], [{ key: '+', control: true, shift: true }, 'Ctrl++'], [{ key: 'S', control: true, shift: true, alt: true }, 'Ctrl+Shift+Alt+S'], [{ key: 'ArrowLeft', alt: true }, 'Alt+Left'], [{ key: 'Control', control: true }, ''], [{ key: 'Dead', control: true }, '']]) if (A.combo(i) !== c) throw new Error(`${c}: ${A.combo(i)}`)
      for (const c of ['L', 'Shift+L', 'Ctrl+C', 'Ctrl+3', 'Ctrl+Left', "Ctrl+'", 'Shift+F2x', '']) if (!A.rechazo(c)) throw new Error('se aceptó ' + c)
      try {
        await go(`${L}/editor`, 'Editor'); await js(wc(), 'k.length = 0, n.focus(), 1'); await abrir()
        const faltan = await ev('d.l.map(a => a.id)'), sobra = [...Object.keys(A.DEF).filter(i => !faltan.includes(i)), ...faltan.filter(i => !(i in A.DEF) && !(i in A.FIJOS))]; if (sobra.length) throw new Error('sin pareja: ' + sobra)
        // cambiar: Ctrl+K abre la barra y Ctrl+L le llega a la página
        await graba('url', 'K', ['control']); await until(async () => await k('url') === 'Ctrl+K', 'Ctrl+K'); if (aj.prefs.atajos?.url !== 'Ctrl+K') throw new Error('sin guardar')
        await until(() => tj('u.title.includes("Ctrl+K") && !u.title.includes("Ctrl+L)")'), 'la ayuda de la URL'); await cerrar()
        await js(wc(), 'n.focus(), 1'); key(wc(), 'L', ['control']); await until(() => js(wc(), 'k.includes("l")'), 'Ctrl+L llega a la página'); if (view('barra')?.getVisible()) throw new Error('Ctrl+L abre la barra')
        key(wc(), 'K', ['control']); await until(() => view('barra')?.getVisible(), 'Ctrl+K abre la barra'); key(view('barra').webContents, 'Escape'); await until(() => !view('barra').getVisible(), 'barra cerrada')
        // un conflicto se pregunta; reemplazar deja al otro sin atajo; lo que no se puede, lo dice
        await abrir(); await graba('aj-mocks', 'C', ['control']); await until(() => ev('st.className === "err" && /editar texto/.test(st.textContent)'), 'Ctrl+C no'); if (!A.captura) throw new Error('dejó de grabar')
        key(S().webContents, 'P', ['control']); await until(() => ev('/Ctrl\\+P ya es de «Imprimir/.test(document.querySelector(".ch")?.textContent)'), 'conflicto'); if (aj.prefs.atajos['aj-mocks']) throw new Error('reemplazó sin preguntar')
        await ev('document.querySelector(".ch .pri").click(), 1'); await until(async () => await k('aj-mocks') === 'Ctrl+P' && await k('imprimir') === 'sin atajo', 'reemplazado')
        await clic('ayuda', 3); await until(async () => await k('ayuda') === 'sin atajo', 'F1 quitado'); await clic('ayuda', 2); await until(async () => await k('ayuda') === 'F1', 'F1 restablecido')
        await graba('historial', 'Escape'); await until(async () => !A.captura && await k('historial') === 'Ctrl+H' && S().getVisible(), 'Esc cancela, sin cerrar')
        await ev('q.value = "ctrl+p", q.oninput(), 1'); if (await ev('[...document.querySelectorAll(".a")].map(a => a.dataset.id).join()') !== 'aj-mocks') throw new Error('buscador'); await ev('q.value = "", q.oninput(), 1'); await cerrar()
        key(wc(), 'P', ['control']); await until(() => view('mocks')?.getVisible(), 'Ctrl+P abre los mocks'); key(view('mocks').webContents, 'Escape'); await until(() => !view('mocks').getVisible(), 'cerrados')
        // la paleta y F1 muestran los nuevos
        shift('P'); await until(() => view('paleta')?.getVisible(), 'paleta'); await until(() => js(view('paleta').webContents, 'document.body.textContent.includes("Ctrl+K")'), 'en la paleta'); key(view('paleta').webContents, 'Escape'); await until(() => !view('paleta').getVisible(), 'paleta cerrada')
        key(wc(), 'F1'); await until(() => view('ayuda')?.getVisible(), 'ayuda'); await until(() => js(view('ayuda').webContents, '(t => t.some(x => x.startsWith("Ctrl+KBarra de URL")) && t.some(x => x.startsWith("Ctrl+PAjustes › Mocks")) && !t.some(x => x.startsWith("Ctrl+L")))([...document.querySelectorAll("tr")].map(r => r.textContent))'), 'en F1'); key(view('ayuda').webContents, 'Escape')
        // restablecer todos
        await abrir(); await ev('todos.click(), todos.click(), 1'); await until(async () => await k('imprimir') === 'Ctrl+P' && await k('url') === 'Ctrl+L' && aj.prefs.atajos === undefined, 'como al principio'); await cerrar()
        // en el sync, uno por comando
        const F = require('./src/sync').ARCHIVOS.find(a => a.f === 'ajustes.json'), p = { atajos: { url: 'Ctrl+K', imprimir: '' } }; if (JSON.stringify(F.join(F.split(p))) !== JSON.stringify(p)) throw new Error('sync')
      } finally { A.captura = null; A.restablecer() }
      key(wc(), 'L', ['control']); await until(() => view('barra')?.getVisible(), 'Ctrl+L, de vuelta'); key(view('barra').webContents, 'Escape')
    })
    await check('pestañas: apagadas, Ctrl+T las ofrece; encendidas, varias páginas en una ventana (tira, atajos, enlaces, mover, cerrar)', async () => {
      const aj = require('./src/ajustes'), P_ = require('./src/pestanas'), { wins, abrir } = require('./src/comun'), { dialog } = require('electron'), pregunta = dialog.showMessageBoxSync, antes = new Set(wins)
      await go(`${L}/dos`, 'Dos'); const n0 = BaseWindow.getAllWindows().length
      key(wc(), 'T', ['control']); await until(() => view('toast')?.getVisible() && js(view('toast').webContents, '/pestañas están apagadas/.test(document.body.innerText)'), 'el aviso'); if (P_.marcos.length || BaseWindow.getAllWindows().length !== n0) throw new Error('abrió algo')
      try {
        aj.save({ pestanas: true }); abrir.open(`${L}/dos`); const m = await until(() => P_.marcos[0], 'el marco'), tira = m.tira.webContents, tj = c => js(tira, c), act = () => m.act, pag = p => p.contentView.children[1].webContents, v = (p, n) => p.contentView.children.find(c => c.webContents?.getURL().endsWith('#' + n))
        const titulos = () => tj('[...document.querySelectorAll(".p")].map(e => (e.classList.contains("on") ? "*" : "") + e.children[1].textContent).join("|")'), son = async (s, q) => { try { await until(async () => await titulos() === s, q) } catch (e) { throw new Error(`${q}: ${await titulos()}`) } }
        await son('*Dos', 'una pestaña'); if (BaseWindow.getAllWindows().length !== n0 + 1) throw new Error('ventanas'); const uno = act()
        if (!await js(v(uno, 'titulo').webContents, 'cerr.hidden && maxi.hidden')) throw new Error('la barra repite los botones de la ventana')
        // Ctrl+T: en blanco y con la barra; navega ahí mismo
        key(pag(uno), 'T', ['control']); await son('Dos|*Pestaña nueva', 'Ctrl+T'); const dos = act(); await until(() => v(dos, 'barra')?.getVisible(), 'la barra')
        if (await js(pag(uno), 'document.visibilityState') !== 'hidden') throw new Error('la otra sigue visible'); dos.me.url() === '' || (() => { throw new Error('no está en blanco') })()
        await until(() => js(v(dos, 'barra').webContents, 'document.activeElement === i'), 'el foco'); await js(v(dos, 'barra').webContents, `i.value = ${JSON.stringify(L + '/editor')}, 1`); key(v(dos, 'barra').webContents, 'Return'); await son('Dos|*Editor', 'navegó en la suya')
        await until(() => tj('/^data:image\\/png/.test(document.querySelector(".p.on img")?.src)'), 'su ícono'); if (BaseWindow.getAllWindows().length !== n0 + 1) throw new Error('abrió otra ventana')
        // Ctrl+1, Ctrl+AvPág y clic en la tira
        key(pag(dos), '1', ['control']); await son('*Dos|Editor', 'Ctrl+1'); key(pag(uno), 'PageDown', ['control']); await son('Dos|*Editor', 'Ctrl+AvPág'); await tj('document.querySelector(".p").onmousedown({ button: 0, target: document.querySelector(".p span") }), 1'); await son('*Dos|Editor', 'clic')
        // window.open y target=_blank, al lado de la suya y a la vista; con la rueda, en segundo plano
        await js(pag(uno), 'window.open("/sintitulo"), 1'); await until(() => m.l.length === 3 && act() === m.l[1], 'window.open'); await until(() => act().me.url().endsWith('/sintitulo'), 'cargada')
        act().close(); await son('*Dos|Editor', 'al cerrarla, vuelve a la que la abrió')
        const r = JSON.parse(await js(pag(uno), 'const c = a.getBoundingClientRect(); JSON.stringify({ x: Math.round(c.x + 30), y: Math.round(c.y + 25) })')); for (const type of ['mouseDown', 'mouseUp']) pag(uno).sendInputEvent({ type, button: 'middle', clickCount: 1, ...r })
        await until(() => m.l.length === 3 && act() === uno, 'la rueda, en segundo plano'); const tres = m.l[1]; await until(() => tres.me.url().endsWith('/destino'), 'cargada detrás'); await until(() => js(pag(tres), 'document.visibilityState === "hidden"'), 'oculta')
        // ordenar, y pasar una a otra ventana sin recargarla
        m.op({ op: 'mover', id: tres.me.n, a: 2 }); await until(() => m.l[2] === tres, 'ordenada'); await js(pag(dos), 'window.sigo = 1'); m.aparte(dos); await until(() => P_.marcos.length === 2 && dos.marco !== m, 'otra ventana'); if (await js(pag(dos), 'window.sigo') !== 1) throw new Error('se recargó')
        await until(async () => { const b = dos.real.getContentBounds(); return await js(pag(dos), 'innerWidth') === b.width }, 'su tamaño'); dos.close(); await until(() => P_.marcos.length === 1, 'la ventana se va con su última')
        // la paleta y el tamaño de una que no se veía
        m.win.setContentSize(900, 600); await until(async () => await js(pag(uno), 'innerWidth') === 900, 'uno'); m.activar(tres); await until(async () => await js(pag(tres), 'innerWidth') === 900, 'la otra, al verla')
        if (process.env.FOTOS) { await wait(300); fs.writeFileSync(path.join(process.env.FOTOS, 'tira.png'), (await tira.capturePage()).toPNG()) }
        key(pag(tres), 'P', ['control', 'shift']); await until(() => v(tres, 'paleta')?.getVisible() && js(v(tres, 'paleta').webContents, '/Ir a: 1 · Dos/.test(document.body.innerText)'), 'en la paleta'); key(v(tres, 'paleta').webContents, 'Escape')
        // Ctrl+Tab, un toque: a la anterior, con el teclado en su página; F11 quita la tira y volver a otra la repone
        key(pag(tres), 'Tab', ['control']); await until(() => v(tres, 'cambiar')?.getVisible(), 'el visor'); v(tres, 'cambiar').webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Control' }); await until(() => act() === uno, 'Ctrl+Tab'); if (m.win.isFocused()) await until(() => pag(uno).isFocused(), 'el foco en su página')
        key(pag(uno), 'F11'); await until(() => uno.llena && !m.tira.getVisible(), 'F11'); await until(async () => await js(pag(uno), 'innerHeight') === m.win.getContentBounds().height, 'toda la ventana'); m.activar(tres); await until(() => m.tira.getVisible() && !uno.llena && !m.win.isFullScreen(), 'de vuelta'); m.win.setContentSize(900, 600)
        // aislada: su propia ventana; y Ctrl+T en ella, en la misma sesión
        tres.me.pestana(); await until(() => m.l.length === 3, 'otra'); act().close(); abrir.open(`${L}/dos`, false, { iso: true }); const mi = await until(() => P_.marcos.find(x => x !== m), 'la aislada'); mi.act.me.pestana(); await until(() => mi.l.length === 2 && mi.l[1].me.iso === mi.l[0].me.iso, 'la misma sesión')
        // la pastilla del perfil va en la tira, a la izquierda de todas, y no se repite en la barra; la del principal, «Principal» con la casa, solo si hay otros perfiles
        { const PM = require('./src/perfiles'), otro = !PM.hayOtros() && 'tirapf'; if (otro) { await until(() => tj('pf.hidden'), 'sin otros perfiles, sin pastilla'); PM.crear(otro) }
          await until(() => tj('!pf.hidden && pf.textContent === "Principal"'), 'la del principal en la tira'); if (otro) { PM.borrar(otro); await until(() => tj('pf.hidden'), 'borrado el otro, se va') } } const mt = c => js(mi.tira.webContents, c); await until(() => mt('!pf.hidden && pf.textContent.startsWith("Aislada") && pf.getBoundingClientRect().right <= l.getBoundingClientRect().left'), 'la pastilla en la tira')
        await until(() => js(v(mi.act, 'titulo').webContents, 'pf.hidden && !pl.hidden'), 'sin pastilla en la barra'); await mt('pf.click(), 1'); await until(() => v(mi.act, 'info')?.getVisible(), 'qué es una aislada')
         mi.act.close(); mi.act.close(); await until(() => P_.marcos.length === 1, 'cerrada')
        // cerrar la ventana entera: pregunta por la que tiene cambios, y si se queda sigue abierta; reabrir
        uno.me.pestana(); const cam = act(); await until(() => v(cam, 'barra')?.getVisible(), 'barra'); await js(v(cam, 'barra').webContents, `i.value = ${JSON.stringify(L + '/cambios')}, 1`); key(v(cam, 'barra').webContents, 'Return'); await until(() => cam.me.title() === 'Cambios', 'cambios')
        await until(() => js(pag(cam), 'document.activeElement === i'), 'foco'); await wait(200); key(pag(cam), 'x'); pag(cam).sendInputEvent({ type: 'char', keyCode: 'x' }); await until(() => js(pag(cam), 'i.value !== ""'), 'escrito')
        let pr = 0, resp = 0; dialog.showMessageBoxSync = w => { pr++; if (w !== m.win) throw new Error('el diálogo no es de la ventana'); return resp }
        m.activar(m.l[0]); m.win.close(); await until(() => pr === 1 && !m.cierre, 'preguntó'); await wait(100); if (cam.cerrada || act() !== cam || m.win.isDestroyed()) throw new Error('se cerró')
        resp = 1; m.win.close(); await until(() => !P_.marcos.length, 'cerrada entera'); if (pr !== 2) throw new Error('preguntas: ' + pr)
        key(wc(), 'T', ['control', 'shift']); await until(() => P_.marcos[0]?.act.me?.title() === 'Cambios', 'Ctrl+Shift+T la devuelve')
      } finally {
        dialog.showMessageBoxSync = pregunta; aj.save({ pestanas: undefined }); for (const w of [...wins]) if (!antes.has(w)) { w.win.removeAllListeners('close'); w.win.close() }
        await until(() => !P_.marcos.length, 'todo cerrado')
      }
    })
    await check('pestañas: el favicon no se pierde (otra página del sitio, atrás, recargar, target=_blank) y se reintenta si falla', async () => {
      const aj = require('./src/ajustes'), P_ = require('./src/pestanas'), { wins, abrir } = require('./src/comun'), antes = new Set(wins)
      try {
        aj.save({ pestanas: true }); abrir.open(`${L}/ico1`); const m = await until(() => P_.marcos[0], 'el marco'), uno = m.act, w = () => uno.contentView.children[1].webContents
        const con = (t, q, p = uno) => until(() => p.me.title() === t && !p.contentView.children[1].webContents.isLoading() && p.icono, q), va = async (f, t, q) => { const s = new Promise(r => w().once('did-navigate', r)); f(); await s; await con(t, q) }
        // el ícono se quita antes de cada una: que lo ponga la página nueva, no lo que había
        const quita = () => { uno.icono = ''; const I = require('./src/iconos').de('').ICONOS; try { fs.unlinkSync(I) } catch {} }
        await con('Ico1', 'la primera')
        quita(); await va(() => w().loadURL(`${L}/ico2`).catch(() => {}), 'Ico2', 'otra página del mismo sitio')
        quita(); await va(() => w().navigationHistory.goBack(), 'Ico1', 'atrás'); quita(); await va(() => w().reload(), 'Ico1', 'recargar')
        await js(w(), 'a.click(), 1'); await until(() => m.l.length === 2, 'target=_blank'); await con('Ico2', 'la de target=_blank', m.l[1])
        m.activar(uno); quita(); await va(() => w().loadURL(`${L}/icofalla`).catch(() => {}), 'IcoFalla', 'tras un 503'); if (pedidos['/ico-falla.svg'] !== 2) throw new Error('pedidos: ' + pedidos['/ico-falla.svg'])
        w().loadURL(`${L}/iconada`).catch(() => {}); await until(() => pedidos['/ico-nada.svg'], 'el 404'); await wait(1500); if (pedidos['/ico-nada.svg'] !== 1) throw new Error('un 404 se reintentó')
      } finally {
        aj.save({ pestanas: undefined }); for (const w of [...wins]) if (!antes.has(w)) { w.win.removeAllListeners('close'); w.win.close() }
        await until(() => !P_.marcos.length, 'todo cerrado')
      }
    })
    await check('pestañas: arrastrarlas las ordena, soltarlas fuera de la barra las pasa a otra ventana sin recargarlas, y en la barra de otra vuelven a esa (la tira y una sola barra)', async () => {
      const aj = require('./src/ajustes'), P_ = require('./src/pestanas'), { wins, abrir } = require('./src/comun'), antes = new Set(wins)
      for (const estilo of ['arriba', 'una']) try {
        aj.save({ pestanas: true, pest: { estilo } }); abrir.open(`${L}/dos`); const m = await until(() => P_.marcos[0], 'el marco'), uno = m.act, pag = p => p.contentView.children[1].webContents
        await until(() => uno.me?.title() === 'Dos', 'Dos'); await js(pag(uno), 'window.open("/editor"), 1'); await until(() => m.l.length === 2 && m.l[1].me?.title() === 'Editor', 'Editor'); const dos = m.l[1]; await js(pag(uno), 'window.sigo = 1')
        const w = estilo === 'una' ? await until(() => dos.contentView.children.find(c => c.webContents?.getURL().endsWith('#titulo'))?.webContents, 'su barra') : m.tira.webContents, q = estilo === 'una' ? 'pi.firstElementChild' : 'l.children[0]'
        m.activar(dos); await until(() => js(w, `${q}?.textContent.includes("Dos")`), 'pintadas')
        const caja = async s => JSON.parse(await js(w, `JSON.stringify(${s}.getBoundingClientRect())`)), raton = (type, x, y) => w.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] })
        const lleva = async (x, y) => { const c = await caja(q); raton('mouseDown', c.x + 30, c.y + 14); raton('mouseMove', c.x + 45, c.y + 14); raton('mouseMove', x, y); await wait(100) }
        // un temblor no la saca; más allá de la otra, se ordena
        const o = await caja(estilo === 'una' ? 't' : 'l.children[1]'), c = await caja(q); await lleva(c.x + 40, c.y + 22); raton('mouseUp', c.x + 40, c.y + 22); await wait(200); if (P_.marcos.length !== 1 || m.l[0] !== uno) throw new Error('se movió sola')
        m.activar(dos); await lleva(o.x + o.width - 8, o.y + 14); raton('mouseUp', o.x + o.width - 8, o.y + 14); await until(() => m.l[1] === uno, 'ordenada'); m.op({ op: 'mover', id: uno.me.n, a: 0 }); await wait(200)
        m.activar(dos); await until(() => js(w, `${q}?.textContent.includes("Dos")`), 'de vuelta')
        await lleva(200, 300); await until(() => js(w, '!!document.querySelector(".sale")'), 'avisa que sale'); raton('mouseUp', 200, 300)
        await until(() => P_.marcos.length === 2 && uno.marco !== m && m.l.length === 1, 'su propia ventana'); if (await js(pag(uno), 'window.sigo') !== 1) throw new Error('se recargó')
        // de vuelta a otra ventana: la única de la suya también se arrastra (hay otra adonde llevarla); soltarla lejos de toda barra no hace nada
        const m2 = uno.marco, bw = () => estilo === 'una' ? uno.me.barraVista().webContents : m2.tira.webContents, q2 = estilo === 'una' ? 'fi' : 'l.children[0]'
        m.win.setBounds({ x: 100, y: 100, width: 900, height: 600 }); m2.win.setBounds({ x: 1000, y: 400, width: 800, height: 500 }); await wait(200)
        await until(() => js(bw(), 'otras'), 'sabe que hay otra ventana'); const c2 = JSON.parse(await js(bw(), `JSON.stringify(${q2}.getBoundingClientRect())`))
        const r2 = (type, x, y) => bw().sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, modifiers: type === 'mouseMove' ? ['leftButtonDown'] : [] })
        r2('mouseDown', c2.x + 8, c2.y + 8); r2('mouseMove', c2.x + 20, c2.y + 8); r2('mouseMove', 300, 300); await until(() => js(bw(), '!!document.querySelector(".sale")'), 'la única también sale')
        r2('mouseUp', 300, 300); await wait(300); if (P_.marcos.length !== 2 || uno.marco !== m2) throw new Error('se movió sin caer en una barra') // los eventos simulados dicen 0, 0 en la pantalla: fuera de la otra
        // X11: por la posición en la pantalla; cae al principio de la barra de la otra, sin recargarse, y su ventana se cierra
        const mb = m.win.getContentBounds(); m2.op({ op: 'sacar', id: uno.me.n, x: mb.x + 4, y: mb.y + (estilo === 'abajo' ? mb.height - 10 : 10) })
        await until(() => P_.marcos.length === 1 && uno.marco === m && m.l[0] === uno && m.l.length === 2, 'de vuelta en la otra ventana'); if (await js(pag(uno), 'window.sigo') !== 1) throw new Error('se recargó al volver')
        // Wayland: sin posiciones; espera a que el puntero entre en la barra de otra (si no entra, nada), y cae donde entró
        m.aparte(uno); await until(() => P_.marcos.length === 2 && uno.marco !== m, 'aparte otra vez'); const m3 = uno.marco, wl = P_.T.wayland; P_.T.wayland = () => true
        try {
          m3.op({ op: 'sacar', id: uno.me.n, x: 5, y: 5 }); await wait(P_.T.ESPERA + 200); if (uno.marco !== m3 || P_.marcos.length !== 2) throw new Error('Wayland: se movió sin que el puntero entrara')
          m3.op({ op: 'sacar', id: uno.me.n, x: 5, y: 5 }); await wait(50); m.barraWc().emit('before-mouse-event', {}, { type: 'mouseMove', x: 5000, y: 10 })
          await until(() => P_.marcos.length === 1 && uno.marco === m && m.l[1] === uno, 'Wayland: al final de la barra donde entró')
        } finally { P_.T.wayland = wl }
      } finally {
        aj.save({ pestanas: undefined, pest: undefined }); for (const w of [...wins]) if (!antes.has(w)) { w.win.removeAllListeners('close'); w.win.close() }
        await until(() => !P_.marcos.length, 'todo cerrado')
      }
    })
    await check('sin pestañas, los ajustes en su propia ventana (una sola, sin Esc); lo de la página va a la de origen', async () => {
      const V = require('./src/ventana'), { wins } = require('./src/comun'), antes = new Set(wins), yo = [...wins].find(w => w.win === win), otras = () => [...wins].filter(w => !antes.has(w))
      const sec = (w, n) => w.contentView.children.find(c => c.getVisible() && c.webContents.getURL().endsWith('#' + n))
      V.opciones.ajustesEncima = false
      try {
        await go(`${L}/dos`, 'Dos'); yo.ajustes('general'); const va = await until(() => otras().length === 1 && otras()[0].esAjustes() && otras()[0], 'la ventana de los ajustes')
        const s = await until(() => sec(va.win, 'general'), 'General'); await until(() => js(s.webContents, 'document.body.classList.contains("pagina")'), 'a todo el tamaño')
        if (sec(win, 'general')) throw new Error('también encima de la página'); { const a = require('electron').screen.getPrimaryDisplay().workAreaSize, w = va.win.getBounds().width; if (w > 1160 || w < Math.min(1100, a.width - 40) - 60) throw new Error('su tamaño: ' + w) } // 1100, o lo que quepa (Windows redondea con la escala)
        key(s.webContents, 'Escape'); await wait(300); if (!s.getVisible() || va.win.isDestroyed()) throw new Error('Esc la cerró')
        yo.ajustes('mocks'); const mk = await until(() => sec(va.win, 'mocks'), 'Mocks en la misma ventana'); if (otras().length !== 1) throw new Error('otra ventana de ajustes')
        await until(async () => await js(mk.webContents, 'host.value') === new URL(L).host, 'el host de la página de origen')
        const tam = require('./src/ajustes').prefs.ventana; va.win.close(); await until(() => !otras().length, 'cerrada')
        if (JSON.stringify(require('./src/ajustes').prefs.ventana) !== JSON.stringify(tam)) throw new Error('guardó su tamaño como el de las ventanas')
      } finally { V.opciones.ajustesEncima = true; for (const w of otras()) w.win.close() }
    })
    await check('pestañas: los ajustes en su propia pestaña (a todo el tamaño, una sola, Esc no la cierra); lo de la página va a la de origen', async () => {
      const aj = require('./src/ajustes'), P_ = require('./src/pestanas'), { wins, abrir } = require('./src/comun'), { SECTIONS } = require('./src/vistas'), antes = new Set(wins)
      const sec = (p, n) => p.contentView.children.find(c => c.getVisible() && (n ? c.webContents.getURL().endsWith('#' + n) : SECTIONS.includes(c.webContents.getURL().split('#').pop())))
      try {
        aj.save({ pestanas: true }); abrir.open(`${L}/dos`); const m = await until(() => P_.marcos[0], 'el marco'), pag = p => p.contentView.children[1].webContents
        const uno = await until(() => m.act?.me?.url().endsWith('/dos') && m.act, 'cargada')
        key(pag(uno), ',', ['control']); const pa = await until(() => m.l.length === 2 && m.act !== uno && m.act.me.esAjustes() && m.act, 'la pestaña de los ajustes')
        const s = await until(() => sec(pa), 'la sección'); await until(() => js(s.webContents, 'document.body.classList.contains("pagina") && cerrar.offsetParent === null'), 'a todo el tamaño, sin ✕')
        if (sec(uno)) throw new Error('también en la de la página')
        await until(async () => await js(m.tira.webContents, 'document.querySelector(".p.on").children[1].textContent') === 'Ajustes', 'su título en la tira')
        key(s.webContents, 'Escape'); await wait(300); if (!s.getVisible()) throw new Error('Esc la cerró')
        // desde la de la página, otra sección: a la misma pestaña, con el host de la página
        m.activar(uno); uno.me.ajustes('mocks'); const mk = await until(() => m.act === pa && sec(pa, 'mocks'), 'Mocks en la misma pestaña')
        if (m.l.length !== 2) throw new Error('otra pestaña de ajustes'); await until(async () => await js(mk.webContents, 'host.value') === new URL(L).host, 'el host de la página de origen')
        // si navega a otra página, deja de ser la de los ajustes
        pa.me.irA(`${L}/editor`); await until(() => !pa.me.esAjustes() && !sec(pa) && pa.me.title() === 'Editor', 'una pestaña común')
      } finally {
        aj.save({ pestanas: undefined }); for (const w of [...wins]) if (!antes.has(w)) { w.win.removeAllListeners('close'); w.win.close() }
        await until(() => !P_.marcos.length, 'todo cerrado')
      }
    })
    await check('pestañas: Ajustes › Pestañas, los estilos (arriba, una sola barra, abajo) y las opciones', async () => {
      const aj = require('./src/ajustes'), P_ = require('./src/pestanas'), { wins, abrir } = require('./src/comun'), { dialog } = require('electron'), caja = dialog.showMessageBox, antes = new Set(wins)
      const S = () => view('apariencia'), ev = c => S().webContents.executeJavaScript(c)
      try {
        [...wins].find(w => w.win === win).ajustes('pestanas'); await until(() => S()?.getVisible(), 'la sección')
        let reini = ''; dialog.showMessageBox = async (w, o) => { reini = o.message; return { response: 0 } } // «Después»
        await until(() => ev('resto.classList.contains("apagado") && document.querySelectorAll("#estilos .es").length === 3'), 'apagadas'); await ev('on.children[1].click(), 1'); await until(() => aj.prefs.pestanas === true, 'encendidas')
        await until(() => /Reiniciar para verlas ya/.test(reini), 'ofrece reiniciar'); dialog.showMessageBox = caja
        await ev('document.querySelector("#estilos .es[data-v=una]").click(), 1'); await until(() => aj.prefs.pest?.estilo === 'una' && ev('document.querySelector("#estilos .es.on").dataset.v === "una"'), 'una sola barra')
        key(S().webContents, 'Escape'); await until(() => !S().getVisible(), 'cerrada')
        abrir.open(`${L}/dos`); const m = await until(() => P_.marcos[0], 'el marco'); await until(() => m.act?.me?.title() === 'Dos', 'cargada')
        const pag = p => p.contentView.children[1].webContents, ti = p => p.contentView.children.find(c => c.webContents?.getURL().endsWith('#titulo')).webContents, uno = m.act
        if (m.tira.getVisible()) throw new Error('la tira se ve'); if (await js(pag(uno), 'innerHeight') !== m.win.getContentBounds().height - 38) throw new Error('alto')
        uno.me.pestana(); await until(() => m.l.length === 2, 'otra'); const dos = m.act
        await until(() => js(ti(dos), 'document.body.classList.contains("tabs") && pi.children.length === 1 && pd.children.length === 0 && pi.firstChild.textContent.includes("Dos") && !mas.hidden && !cerr.hidden'), 'los chips en la barra')
        await js(ti(dos), 'pi.firstChild.click(), 1'); await until(() => m.act === uno, 'clic en el chip')
        await until(() => js(ti(uno), 'pd.children.length === 1 && pi.children.length === 0'), 'del otro lado')
        if (process.env.FOTOS) { await wait(400); fs.writeFileSync(path.join(process.env.FOTOS, 'una.png'), (await ti(uno).capturePage()).toPNG()) }
        // abajo y arriba, en caliente; la página ocupa lo que deja la tira
        P_.aplicar(); aj.save({ pest: { ...aj.prefs.pest, estilo: 'abajo' } }); P_.aplicar(); await until(() => m.tira.getVisible() && m.tira.getBounds().y === m.win.getContentBounds().height - 38, 'abajo')
        await until(async () => await js(pag(uno), 'innerHeight') === m.win.getContentBounds().height - 76 && !await js(ti(uno), 'document.body.classList.contains("tabs")'), 'la página, arriba')
        aj.save({ pest: { ...aj.prefs.pest, estilo: 'arriba', nueva: 'final', cerrar: 'ultima', avisar: true } }); P_.aplicar(); await until(() => m.tira.getBounds().y === 0, 'arriba')
        // nuevas al final, al cerrar la última usada, y preguntar al cerrar varias
        m.activar(dos); await js(pag(uno), 'window.open("/sintitulo"), 1'); await until(() => m.l.length === 3 && m.l[2].me?.url().endsWith('/sintitulo'), 'al final')
        m.activar(uno); m.activar(m.l[2]); m.l[2].close(); await until(() => m.act === uno, 'a la última usada')
        let r = 0; dialog.showMessageBox = async () => ({ response: r }); m.win.close(); await wait(300); if (m.win.isDestroyed() || m.l.length !== 2) throw new Error('cerró sin preguntar')
        r = 1; m.win.close(); await until(() => !P_.marcos.length, 'cerrada')
      } finally {
        dialog.showMessageBox = caja; aj.save({ pestanas: undefined, pest: undefined }); for (const w of [...wins]) if (!antes.has(w)) { w.win.removeAllListeners('close'); w.win.close() }
        await until(() => !P_.marcos.length, 'todo cerrado')
      }
    })
    await check('ajustes que cambia otro argonauta: los botones, los atajos y la sección abierta, al día', async () => {
      const aj = require('./src/ajustes'), F = path.join(dir, 'argonauta', 'ajustes.json'), antes = fs.readFileSync(F, 'utf8'), tj = c => js(title.webContents, c)
      const otro = o => fs.writeFileSync(F, JSON.stringify({ ...JSON.parse(antes), ...o })) // como lo haría el otro proceso
      await go(`${L}/dos`, 'Dos')
      try {
        otro({ barra: { her: false }, atajos: { url: 'Ctrl+K' }, url: 'nunca' }); await until(() => tj('her.hidden && u.hidden'), 'la barra'); if (aj.urlMode !== 'nunca') throw new Error('modo de la URL')
        key(wc(), 'K', ['control']); await until(() => view('barra')?.getVisible(), 'Ctrl+K abre la barra'); key(view('barra').webContents, 'Escape'); await until(() => !view('barra').getVisible(), 'cerrada')
        fs.writeFileSync(F, '{ "barra": '); await wait(400); if (!aj.prefs.atajos) throw new Error('se perdió lo que había con el archivo a medias')
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('apariencia'); await until(async () => view('apariencia')?.getVisible() && await js(view('apariencia').webContents, '!!document.querySelector("#bandeja [data-k=her]")'), 'Apariencia')
        otro({}); await until(() => js(view('apariencia').webContents, '!!document.querySelector("#bar [data-k=her]")'), 'la sección abierta'); await until(() => tj('!her.hidden && !u.hidden'), 'la barra, de vuelta')
        key(view('apariencia').webContents, 'Escape'); await until(() => !view('apariencia').getVisible(), 'cerrado')
      } finally { fs.writeFileSync(F, antes); aj.reload(); require('./src/atajos').aplicar() }
      // F5 y Ctrl+F5 también recargan
      for (const m of [[], ['control']]) { await js(wc(), 'window.vieja = 1'); key(wc(), 'F5', m); await until(() => js(wc(), 'typeof vieja === "undefined"'), 'F5 ' + m); await titled('Dos') }
    })
    await check('gestor de extensiones: desactivar, activar y quitar en caliente', async () => {
      const exts = () => view('extensiones'), ev = c => exts().webContents.executeJavaScript(c), row = 'document.querySelector(".r")'
      const ext = async () => { key(wc(), 'R', ['control']); await wait(400); await titled('Dos'); return js(wc(), 'document.documentElement.dataset.ext') }
      await go(`${L}/dos`, 'Dos'); shift('K'); await until(() => exts()?.getVisible(), 'gestor visible')
      await until(async () => (await ev('rows.textContent')).includes('prueba'), 'la extensión en la lista')
      await ev(`${row}.querySelector(".sw").click()`); await until(async () => /desactivada/.test(await ev('st.textContent')), 'desactivada')
      if ((await ev(`${row}.className`)) !== 'r off') throw new Error('la fila no se ve desactivada')
      if (await ext() !== undefined) throw new Error('sigue inyectando con la extensión desactivada')
      const pr = JSON.parse(fs.readFileSync(path.join(dir, 'argonauta', 'ajustes.json'), 'utf8'))
      if (!pr.extensiones?.desactivadas?.includes('prueba')) throw new Error('no quedó en ajustes.json')
      await ev(`${row}.querySelector(".sw").click()`); await until(async () => /activada/.test(await ev('st.textContent')), 'activada')
      if (await ext() !== 'estatico') throw new Error('no volvió a inyectar al activarla')
      await ev('n.value = "angular"; i.click()'); await until(async () => /no la conozco/.test(await ev('st.textContent')), 'error con un nombre desconocido')
      await ev(`[...${row}.querySelectorAll("button")].find(b => b.textContent === "Quitar").click()`)
      await ev(`document.querySelector(".rm").click()`); await until(async () => /quitada/.test(await ev('st.textContent')), 'quitada')
      if (fs.existsSync(path.join(dir, 'argonauta', 'extensiones', 'prueba'))) throw new Error('el directorio sigue')
      key(exts().webContents, 'Escape'); await until(() => !exts().getVisible(), 'gestor cerrado')
      if (await ext() !== undefined) throw new Error('sigue inyectando después de quitarla')
    })
    await check('argo --escritorio instala el .desktop y el ícono', async () => {
      if (process.platform === 'win32') { // en Windows no aplica: lo hace el instalador
        const out = require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'main.js'), '--escritorio'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).toString()
        if (!/instalador/.test(out)) throw new Error(out); return
      }
      const data = path.join(dir, 'data'), out = require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'main.js'), '--escritorio'],
        { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', XDG_DATA_HOME: data } }).toString()
      const desk = fs.readFileSync(path.join(data, 'applications', 'argonauta.desktop'), 'utf8')
      if (!/^Icon=argonauta$/m.test(desk) || !/^Exec=.*main\.js" %u$/m.test(desk)) throw new Error(desk)
      for (const f of ['512x512/apps/argonauta.png', 'scalable/apps/argonauta.svg'])
        if (!fs.existsSync(path.join(data, 'icons', 'hicolor', f))) throw new Error(`falta ${f}`)
      if (!/instalados/.test(out)) throw new Error(out)
    })
    await check('perfiles: Ctrl+Alt+P crea uno y abre una ventana con sus propios datos; Ajustes › Perfiles renombra y borra', async () => {
      const A = path.join(dir, 'argonauta'), PF = path.join(A, 'perfiles'), others = () => BaseWindow.getAllWindows().filter(w => w !== win && !(w instanceof BrowserWindow) && !w.isDestroyed())
      if (!require('./src/perfiles').hayOtros() && !await js(title.webContents, 'pf.hidden && pl.hidden')) throw new Error('la pastilla del principal sin otros perfiles')
      const pal = await (async () => { key(wc(), 'P', ['control', 'alt']); return until(() => view('paleta')?.getVisible() && view('paleta'), 'paleta de perfiles') })()
      await wait(200)
      const items = await js(pal.webContents, 'shown.map(x => x.n).join("|")'); if (!items.startsWith('Principal')) throw new Error(items)
      if (!await js(pal.webContents, 'l.querySelectorAll(".p .av svg").length === all.length && all.every(x => x.c)')) throw new Error('sin el ícono de cada perfil')
      if (await js(pal.webContents, 'i.value = "principal", i.oninput(), shown.some(x => x.i[0] === "n")')) throw new Error('ofrece crear «principal»')
      await js(pal.webContents, 'i.value = "", i.oninput(), 1')
      await js(pal.webContents, 'i.value = "pruebab"; i.oninput(); 1')
      if (!/Crear el perfil «pruebab»/.test(await js(pal.webContents, 'shown.map(x => x.n).join("|")'))) throw new Error('sin la opción de crear')
      key(pal.webContents, 'Return')
      const w2 = await until(() => others()[0], 'ventana del perfil')
      // el último perfil usado (para abrir argonauta en él): lo anota la ventana que toma el foco
      w2.focus(); w2.emit('focus'); await until(() => require('./src/ajustes').prefs.ultimoPerfil === 'pruebab', 'el último perfil, anotado')
      win.focus(); win.emit('focus'); await until(() => !require('./src/ajustes').prefs.ultimoPerfil, 'y el principal')
      // La pastilla del perfil (con su ícono) y la línea de su color; la principal, casa gris sin línea
      const t2 = await until(() => w2.contentView.children.find(v => v.webContents.getURL().endsWith('#titulo')), 'barra del perfil')
      await until(async () => (await js(t2.webContents, '!pf.hidden && !pl.hidden && !!pf.querySelector("svg") && pf.textContent')) === 'pruebab', 'pastilla del perfil')
      if (!await js(title.webContents, '!pf.hidden && pl.hidden && !!pf.querySelector("svg") && pf.textContent === "Principal"')) throw new Error('la pastilla del principal')
      // su clic abre el selector de perfiles (como Ctrl+Alt+P), no Ajustes › Perfiles
      await js(t2.webContents, 'pf.click(), 1')
      const sp = await until(() => w2.contentView.children.find(v => v.webContents.getURL().endsWith('#paleta') && v.getVisible()), 'el selector de perfiles')
      if (!/Ventana nueva en el perfil/.test(await js(sp.webContents, 'i.placeholder'))) throw new Error(await js(sp.webContents, 'i.placeholder'))
      if (w2.contentView.children.some(v => v.webContents.getURL().endsWith('#perfiles') && v.getVisible())) throw new Error('abrió Ajustes › Perfiles')
      key(sp.webContents, 'Escape'); await until(() => !sp.getVisible(), 'selector cerrado')
      if (!fs.existsSync(path.join(PF, 'pruebab', 'config'))) throw new Error('sin la carpeta de datos del perfil')
      // Sus mocks son suyos: el de su carpeta responde en su ventana y no en la principal
      fs.writeFileSync(path.join(PF, 'pruebab', 'config', 'mocks.json'), JSON.stringify({ [new URL(L).host]: [{ ruta: '/api/solo', json: { de: 'pruebab' } }] }))
      const p2 = () => w2.contentView.children[1].webContents
      const bar2 = await until(() => w2.contentView.children.find(v => v.webContents.getURL().endsWith('#barra') && v.getVisible()), 'barra del perfil')
      await until(async () => await js(bar2.webContents, 'pf.classList.contains("si") && pf.querySelector("b").textContent') === 'pruebab', 'el perfil en el inicio')
      await js(bar2.webContents, `i.value = ${JSON.stringify(L + '/')}; 1`); key(bar2.webContents, 'Return')
      await until(() => p2().getTitle() === 'Inicio', 'página en el perfil')
      const got = await until(() => p2().executeJavaScript('fetch("/api/solo").then(r => r.text())').then(t => t.includes('pruebab') && t), 'mock del perfil')
      await go(`${L}/`, 'Inicio'); const main = await js(wc(), 'fetch("/api/solo").then(r => r.text())')
      if (main.includes('pruebab')) throw new Error(`el mock del perfil llegó a la principal: ${main} (${got})`)
      // Ctrl+N en la ventana del perfil abre otra en blanco en ese perfil, no en el principal
      key(p2(), 'n', ['control'])
      const w3 = await until(() => others().find(w => w !== w2), 'Ctrl+N en el perfil')
      const t3 = await until(() => w3.contentView.children.find(v => v.webContents.getURL().endsWith('#titulo')), 'barra de la ventana nueva')
      await until(async () => (await js(t3.webContents, '!pf.hidden && pf.textContent')) === 'pruebab', 'Ctrl+N abre en el mismo perfil')
      w3.close(); await until(() => !w3.isDestroyed() ? null : true, 'ventana de Ctrl+N cerrada')
      // Ajustes › Perfiles: lo lista abierto (no se puede borrar); otro que no está abierto se renombra y se borra
      fs.mkdirSync(path.join(PF, 'viejo', 'config'), { recursive: true })
      key(wc(), ',', ['control']); const any = await until(() => win.contentView.children.find(v => require('./src/vistas').SECTIONS.includes(v.webContents.getURL().split('#').pop()) && v.getVisible()), 'ajustes')
      await js(any.webContents, 'document.querySelector("nav [data-s=perfiles]")?.click(), 1')
      const sec = await until(() => view('perfiles')?.getVisible() && view('perfiles'), 'sección Perfiles'), ev = c => js(sec.webContents, c)
      const rows = () => ev('[...g.children].map(k => k.textContent.replace(/\\s+/g, " ").trim()).join(" | ")')
      await until(async () => /Principal.*esta ventana/.test(await rows()) && /pruebab.*abierto/.test(await rows()) && /viejo/.test(await rows()) && /Nuevo perfil/.test(await rows()), 'las tarjetas')
      const card = n => `[...g.children].find(k => k.querySelector(".nm")?.textContent === ${JSON.stringify(n)})`
      await ev(`${card('pruebab')}.querySelector(".top button").click(), 1`)
      if (!await ev(`[...${card('pruebab')}.querySelectorAll(".mn button")].find(b => b.textContent.startsWith("Borrar")).disabled`)) throw new Error('se puede borrar uno abierto')
      // Editar: nombre, color e ícono (el ícono y el color quedan en el ajustes.json del perfil)
      await ev('send({ op: "editar", n: "viejo", nombre: "nuevo", color: "rojo", icono: "cohete" }), 1')
      await until(() => fs.existsSync(path.join(PF, 'nuevo')) && !fs.existsSync(path.join(PF, 'viejo')), 'renombrado')
      const ap = JSON.parse(fs.readFileSync(path.join(PF, 'nuevo', 'config', 'ajustes.json'), 'utf8')).apariencia
      if (ap?.color !== 'rojo' || ap?.icono !== 'cohete') throw new Error(JSON.stringify(ap))
      await until(async () => /nuevo/.test(await rows()) && await ev(`${card('nuevo')}.style.getPropertyValue("--c")`) === '#f28b82', 'renombrado y rojo en las tarjetas')
      // Ordenar: arrastrando (aquí, los eventos) y con el menú; queda en ajustes.json y es el de Ctrl+Alt+P
      const nombres = () => ev('[...g.querySelectorAll(".nm")].map(x => x.textContent).join()'), guardado = () => JSON.stringify(JSON.parse(fs.readFileSync(path.join(dir, 'argonauta', 'ajustes.json'), 'utf8')).ordenPerfiles), n0 = (await nombres()).split(',')
      await ev(`{ const a = ${card('nuevo')}, b = ${card('Principal')}, r = b.getBoundingClientRect(), d = new DataTransfer(), o = (t, x, e) => e.dispatchEvent(new DragEvent(t, { dataTransfer: d, bubbles: true, cancelable: true, clientX: x, clientY: r.top + 9 }))
        o('dragstart', 0, a); o('dragover', r.left + 5, b); o('drop', r.left + 5, b) } 1`)
      const n1 = ['nuevo', ...n0.filter(x => x !== 'nuevo')]; await until(async () => await nombres() === n1.join() && guardado() === JSON.stringify(n1.map(x => x === 'Principal' ? '' : x)), 'arrastrado al principio')
      if (require('./src/perfiles').lista().map(p => p.n || 'Principal').join() !== n1.join()) throw new Error('la lista de Ctrl+Alt+P')
      await ev(`${card('nuevo')}.querySelector(".top button").click(), [...${card('nuevo')}.querySelectorAll(".mn button")].find(b => b.textContent === "Mover después").click(), 1`); await until(async () => (await nombres()).startsWith('Principal,nuevo') && /^\["","nuevo"/.test(guardado()), 'movido con el menú')
      await ev('send({ op: "borrar", n: "nuevo" }), 1'); await until(() => !fs.existsSync(path.join(PF, 'nuevo')), 'borrado')
      await ev('send({ op: "crear", n: "principal" }), 1'); await until(async () => /principal/.test(await ev('st.textContent')) && await ev('st.className') === 'err', 'no deja llamar «principal» a un perfil')
      await ev('document.querySelector("nav [data-s=sync]").click(), 1')
      const sy = await until(() => view('sync')?.getVisible() && view('sync'), 'sección Sincronización')
      if (!/Nada conectado/.test(await js(sy.webContents, 'lista.textContent'))) throw new Error('sin el estado de los repos')
      key(sy.webContents, 'Escape'); await until(() => !sy.getVisible(), 'sincronización cerrada')
      w2.close(); await until(() => !others().length, 'ventana del perfil cerrada')
    })
    await check('perfiles: la ventana para elegir el perfil al abrir, «No volver a preguntar» y Ajustes › General la vuelve a encender', async () => {
      const PF = path.join(dir, 'argonauta', 'perfiles'), aj = require('./src/ajustes'), E = require('./src/elegir-perfil')
      for (const n of ['elegia', 'elegib']) fs.mkdirSync(path.join(PF, n, 'config'), { recursive: true })
      try {
        if (!E.pedir()) throw new Error('apagada por defecto')
        const sel = () => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('#elegir-perfil'))
        // Esc: null (navegador.js sale sin abrir nada)
        let p = E.elegir('elegib'), w = await until(() => sel()?.isVisible() && sel(), 'la ventana')
        const filas = await js(w.webContents, '[...l.children].map(e => e.querySelector("span").textContent + (e.classList.contains("s") ? "*" : "")).join()')
        if (!/^Principal,/.test(filas) || !/elegia,/.test(filas) || !/elegib\*/.test(filas)) throw new Error(filas)
        key(w.webContents, 'Escape'); if (await p !== null) throw new Error('Esc eligió'); await until(() => !sel(), 'cerrada')
        // Enter elige el marcado (el último usado); la ventana queda escondida hasta cerrar()
        p = E.elegir('elegib'); w = await until(() => sel()?.isVisible() && sel(), 'otra vez')
        key(w.webContents, 'Return'); let r = await p
        if (r?.n !== 'elegib' || w.isVisible() || w.isDestroyed()) throw new Error(JSON.stringify(r)); r.cerrar(); if (!w.isDestroyed()) throw new Error('cerrar()')
        if (!E.pedir()) throw new Error('se apagó sin marcar')
        // Con «No volver a preguntar» y el número: el principal (1), y elegirPerfil: false
        p = E.elegir('nada'); w = await until(() => sel()?.isVisible() && sel(), 'la tercera')
        await js(w.webContents, 'no.checked = true, 1'); key(w.webContents, '1'); r = await p; r.cerrar()
        if (r.n !== '' || aj.prefs.elegirPerfil !== false || E.pedir()) throw new Error(JSON.stringify([r, aj.prefs.elegirPerfil]))
        // Ajustes › General: el interruptor la vuelve a encender
        const [yo] = require('./src/comun').wins; yo.ajustes('general')
        const g = await until(() => view('general')?.getVisible() && view('general'), 'General'), sw = 'alabrir.querySelector("[data-k=elegir]")'
        await until(async () => await js(g.webContents, `${sw} && !${sw}.classList.contains("on")`), 'apagada en General')
        await js(g.webContents, `${sw}.click(), 1`); await until(() => E.pedir(), 'encendida otra vez')
        key(g.webContents, 'Escape'); await until(() => !g.getVisible(), 'cerrado')
      } finally { aj.save({ elegirPerfil: undefined }); for (const n of ['elegia', 'elegib']) fs.rmSync(path.join(PF, n), { recursive: true, force: true }) }
    })
    await check('sync: dos máquinas con un repo git (fusión, conflictos, carrera, CLI)', async () => {
      const { execFileSync } = require('child_process'), S = require('./src/sync'), t = path.join(dir, 'sync')
      const bare = path.join(t, 'r.git'), A = path.join(t, 'A'), B = path.join(t, 'B')
      for (const d of [A, B]) fs.mkdirSync(d, { recursive: true })
      execFileSync('git', ['init', '-q', '--bare', bare]); execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD', 'refs/heads/main'])
      const w = (d, f, v) => fs.writeFileSync(path.join(d, f), JSON.stringify(v)), r = (d, f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))
      const eq = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)}`) }
      const a = S(A), b = S(B)
      // un «remoto» que es una opción de git (--upload-pack ejecutaría un comando) o un protocolo que ejecuta comandos: no
      const marca = path.join(t, 'ejecutado')
      for (const m of [`--upload-pack=touch ${marca}`, `ext::sh -c touch% ${marca}`]) { let no = false; try { await a.conectar(m, 'malo') } catch { no = true } if (!no || fs.existsSync(marca)) throw new Error('aceptó el remoto ' + m) }
      w(A, 'mocks.json', { 'localhost:5173': [{ ruta: '/api/u', json: [1] }, { ruta: '/api/x', metodo: 'POST' }] })
      w(A, 'marcadores.json', [{ nombre: 'Panel', url: 'http://localhost:5173/' }])
      w(A, 'ajustes.json', { nombres: { 'localhost:5173': 'Panel' }, ventana: { width: 900 } })
      w(A, 'usuarios.json', { 'localhost:5173': [{ usuario: 'yo', clave: 'secreta' }] })
      await a.conectar(bare)
      const files = execFileSync('git', ['-C', bare, 'ls-tree', '-r', '--name-only', 'main']).toString().trim().split('\n')
      eq(files, ['argonauta-sync.json', 'principal/ajustes.json', 'principal/marcadores.json', 'principal/mocks.json'], 'archivos del repo (sin usuarios ni historial)')
      if (/ventana/.test(execFileSync('git', ['-C', bare, 'show', 'main:principal/ajustes.json']))) throw new Error('subió la ventana')
      // B se conecta con lo suyo: se junta, y el nombre distinto del mismo puerto queda como conflicto
      w(B, 'marcadores.json', [{ carpeta: 'GH', marcadores: [{ nombre: 'Repo', url: 'https://github.com/' }] }])
      w(B, 'ajustes.json', { nombres: { 'localhost:5173': 'Front' }, ventana: { width: 1200 } })
      let res = await b.conectar(bare)
      eq(res.conflictos.map(c => S.describir(c.archivo, c.clave)), ['Ajustes · nombre de localhost:5173'], 'conflicto')
      eq(r(B, 'ajustes.json'), { nombres: { 'localhost:5173': 'Front' }, ventana: { width: 1200 } }, 'B conserva lo suyo')
      eq(Object.keys(r(B, 'mocks.json')), ['localhost:5173'], 'mocks en B')
      await a.sincronizar('personal')
      eq(r(A, 'marcadores.json').map(x => x.carpeta || x.nombre), ['GH', 'Panel'], 'marcadores de B en A (en el orden de B, que se conectó después)')
      eq(r(A, 'ajustes.json').nombres, { 'localhost:5173': 'Panel' }, 'el conflicto no se sube')
      res = await b.sincronizar('personal'); if (res.conflictos.length !== 1) throw new Error('el conflicto se perdió')
      // La CLI: el estado y elegir la remota
      const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ARGONAUTA_APPDATA: path.dirname(B) }
      fs.renameSync(B, path.join(t, 'argonauta'))
      try {
        const out = execFileSync(process.execPath, [path.join(__dirname, 'main.js'), '--sync-estado'], { env }).toString()
        if (!/personal: .*r\.git[\s\S]*1 conflicto sin resolver/.test(out)) throw new Error(out)
        const out2 = execFileSync(process.execPath, [path.join(__dirname, 'main.js'), '--sync', '--remota'], { env }).toString()
        if (!/personal: ↓ principal\/ajustes\.json/.test(out2)) throw new Error(out2)
      } finally { fs.renameSync(path.join(t, 'argonauta'), B) }
      eq(r(B, 'ajustes.json').nombres, { 'localhost:5173': 'Panel' }, 'B eligió la remota')
      // Bajas y orden; y una carrera: las dos suben a la vez y una reintenta
      const m = r(A, 'mocks.json'); m['localhost:5173'].pop(); w(A, 'mocks.json', m)
      w(A, 'marcadores.json', r(A, 'marcadores.json').reverse())
      w(B, 'bloqueos.json', { '*': ['*analytics*'] })
      w(A, 'params.json', { 'localhost:5173': [{ k: 'debug', v: 'true' }] })
      await Promise.all([a.sincronizar('personal'), b.sincronizar('personal')])
      await a.sincronizar('personal'); await b.sincronizar('personal')
      for (const d of [A, B]) {
        eq(r(d, 'mocks.json')['localhost:5173'].map(x => x.ruta), ['/api/u'], `baja en ${path.basename(d)}`)
        eq(r(d, 'marcadores.json').map(x => x.carpeta || x.nombre), ['Panel', 'GH'], `orden en ${path.basename(d)}`)
        eq(r(d, 'bloqueos.json'), { '*': ['*analytics*'] }, `bloqueos en ${path.basename(d)}`)
        eq(r(d, 'params.json'), { 'localhost:5173': [{ k: 'debug', v: 'true' }] }, `params en ${path.basename(d)}`)
      }
      // Un repo con otros archivos no se usa, y un remoto que no responde deja el error en el estado
      const otro = path.join(t, 'otro'); execFileSync('git', ['init', '-q', '-b', 'main', otro]); fs.writeFileSync(path.join(otro, 'x'), '1')
      execFileSync('git', ['-C', otro, 'add', 'x']); execFileSync('git', ['-C', otro, '-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qm', 'x'])
      const c = S(path.join(t, 'C'))
      const ajeno = await c.conectar(otro).then(() => 'lo aceptó', e => e.message); if (!/otros archivos/.test(ajeno)) throw new Error(`repo ajeno: ${ajeno}`)
      fs.renameSync(bare, bare + '.no')
      if (!await a.sincronizar('personal').then(() => false, () => true) || !a.estado('personal').error) throw new Error('sin error con el remoto caído')
      fs.renameSync(bare + '.no', bare)
    })
    await check('sync: varios perfiles por repo (agregar, traerlos en otra máquina, otro repo, sacar y renombrar)', async () => {
      const { execFileSync } = require('child_process'), S = require('./src/sync'), t = path.join(dir, 'sync2')
      const bare = n => { const b = path.join(t, n + '.git'); execFileSync('git', ['init', '-q', '--bare', b]); execFileSync('git', ['-C', b, 'symbolic-ref', 'HEAD', 'refs/heads/main']); return b }
      const personal = bare('personal'), equipo = bare('equipo'), A = path.join(t, 'A'), B = path.join(t, 'B')
      const w = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v)) }, r = f => JSON.parse(fs.readFileSync(f, 'utf8'))
      const ls = b => execFileSync('git', ['-C', b, 'ls-tree', '-r', '--name-only', 'main']).toString().trim().split('\n').filter(f => f !== 'argonauta-sync.json')
      const cfgP = (d, p) => path.join(d, 'perfiles', p, 'config')
      w(path.join(A, 'marcadores.json'), [{ nombre: 'Mío', url: 'http://localhost:1/' }])
      w(path.join(cfgP(A, 'trabajo'), 'marcadores.json'), [{ nombre: 'Jira', url: 'https://jira.test/' }])
      w(path.join(cfgP(A, 'trabajo'), 'ajustes.json'), { nombres: { 'localhost:8080': 'API' } })
      w(path.join(cfgP(A, 'cliente'), 'mocks.json'), { 'localhost:3000': [{ ruta: '/api/x', json: 1 }] })
      const a = S(A), b = S(B)
      await a.conectar(personal) // vacío: solo el principal
      if (ls(personal).join() !== 'principal/marcadores.json') throw new Error(ls(personal).join())
      await a.agregar('personal', 'trabajo')
      if (ls(personal).join() !== 'principal/marcadores.json,trabajo/ajustes.json,trabajo/marcadores.json') throw new Error(ls(personal).join())
      // Una conexión a la vez: otra no se agrega. Quien ya tenía dos (de antes: se copia la de otra máquina) las conserva
      const C = path.join(t, 'C'), c = S(C), no = p => p.then(() => 'la agregó', e => e.message)
      const m1 = await no(a.conectar(equipo, 'equipo', ['cliente'])); if (!/una conexión a la vez/.test(m1) || a.repos().join() !== 'personal') throw new Error(m1)
      w(path.join(cfgP(C, 'cliente'), 'mocks.json'), { 'localhost:3000': [{ ruta: '/api/x', json: 1 }] }); await c.conectar(equipo, 'equipo', ['cliente'])
      fs.cpSync(path.join(C, 'repos'), path.join(A, 'repos'), { recursive: true })
      const dos = await a.todos(); if (Object.keys(dos).sort().join() !== 'equipo,personal' || Object.values(dos).some(x => x.error)) throw new Error(JSON.stringify(dos))
      if (a.repoDe('cliente') !== 'equipo' || a.repoDe('trabajo') !== 'personal') throw new Error('repoDe')
      if (!await a.agregar('equipo', 'trabajo').then(() => false, e => /ya se sincroniza/.test(e.message))) throw new Error('un perfil en dos repos')
      // Otra máquina: trae los perfiles del repo (y crea los que no tiene)
      await b.conectar(personal)
      if (Object.keys(b.estado('personal').perfiles).join() !== 'principal,trabajo') throw new Error(JSON.stringify(b.estado('personal').perfiles))
      if (r(path.join(cfgP(B, 'trabajo'), 'marcadores.json'))[0].nombre !== 'Jira') throw new Error('sin los marcadores de trabajo')
      if (r(path.join(cfgP(B, 'trabajo'), 'ajustes.json')).nombres['localhost:8080'] !== 'API') throw new Error('sin el nombre del puerto en trabajo')
      if (fs.existsSync(cfgP(B, 'cliente'))) throw new Error('trajo un perfil de otro repo')
      // Renombrar aquí sigue en la misma carpeta; sacar con borrar saca la carpeta del repo
      a.renombrar('trabajo', 'oficina'); if (a.estado('personal').perfiles.oficina !== 'trabajo') throw new Error('renombrar')
      fs.renameSync(path.join(A, 'perfiles', 'trabajo'), path.join(A, 'perfiles', 'oficina'))
      w(path.join(cfgP(A, 'oficina'), 'marcadores.json'), [{ nombre: 'Jira', url: 'https://jira.test/' }, { nombre: 'Wiki', url: 'https://wiki.test/' }])
      await a.sincronizar('personal'); await b.sincronizar('personal')
      if (r(path.join(cfgP(B, 'trabajo'), 'marcadores.json')).length !== 2) throw new Error('el renombrado no siguió en su carpeta')
      await a.sacar('personal', 'oficina', true)
      if (ls(personal).join() !== 'principal/marcadores.json') throw new Error(`no se borró del repo: ${ls(personal).join()}`)
      if (!fs.existsSync(path.join(cfgP(A, 'oficina'), 'marcadores.json'))) throw new Error('sacar borró los datos locales')
      const rb = await b.sincronizar('personal') // en la otra máquina deja de sincronizarse, sin borrar nada
      if (rb.sacados.join() !== 'trabajo' || b.estado('personal').perfiles.trabajo !== undefined) throw new Error(JSON.stringify(rb))
      if (r(path.join(cfgP(B, 'trabajo'), 'marcadores.json')).length !== 2) throw new Error('la otra máquina perdió sus datos')
    })
    await check('sync: credenciales y encabezados cifrados con la frase del repo (también argo --sync --frase)', async () => {
      const { execFileSync } = require('child_process'), S = require('./src/sync'), t = path.join(dir, 'sync3')
      const bare = path.join(t, 'r.git'); execFileSync('git', ['init', '-q', '--bare', bare]); execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD', 'refs/heads/main'])
      const A = path.join(t, 'A'), B = path.join(t, 'argonauta'); for (const d of [A, B]) fs.mkdirSync(d, { recursive: true })
      const w = (d, f, v) => fs.writeFileSync(path.join(d, f), JSON.stringify(v)), r = (d, f) => JSON.parse(fs.readFileSync(path.join(d, f), 'utf8'))
      const git = (...x) => execFileSync('git', ['-C', bare, ...x]).toString(), a = S(A), b = S(B)
      w(A, 'usuarios.json', { 'localhost:5173': [{ nombre: 'Admin', usuario: 'admin', clave: 'secreta123' }] })
      w(A, 'encabezados.json', { 'localhost:8080': { Authorization: 'Bearer abc' } })
      let res = await a.conectar(bare, 'personal', null, 'una frase larga')
      if (res.cifrado !== 'si') throw new Error(JSON.stringify(res))
      const files = git('ls-tree', '-r', '--name-only', 'main')
      if (!/usuarios\.json\.enc/.test(files) || /usuarios\.json\n/.test(files)) throw new Error(files)
      if (/secreta|Bearer/.test(git('show', 'main:principal/usuarios.json.enc') + git('show', 'main:principal/encabezados.json.enc'))) throw new Error('texto plano en el repo')
      res = await b.conectar(bare) // sin frase: lo demás viaja, los secretos no (y no se borran en el repo)
      if (res.cifrado !== 'falta' || fs.existsSync(path.join(B, 'usuarios.json'))) throw new Error(JSON.stringify(res))
      if (await b.ponerFrase('personal', 'no es la frase').then(() => true, () => false)) throw new Error('aceptó una frase incorrecta')
      const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ARGONAUTA_APPDATA: t, ARGONAUTA_FRASE: 'una frase larga' }
      const out = execFileSync(process.execPath, [path.join(__dirname, 'main.js'), '--sync', '--frase'], { env }).toString()
      if (!/frase correcta/.test(out)) throw new Error(out)
      if (r(B, 'usuarios.json')['localhost:5173'][0].clave !== 'secreta123' || r(B, 'encabezados.json')['localhost:8080'].Authorization !== 'Bearer abc') throw new Error('no llegaron los secretos')
      if (process.platform !== 'win32' && (fs.statSync(path.join(B, 'usuarios.json')).mode & 0o777) !== 0o600) throw new Error('usuarios.json sin permisos 600')
      if (!/cifrados en el repo/.test(execFileSync(process.execPath, [path.join(__dirname, 'main.js'), '--sync-estado'], { env }).toString())) throw new Error('el estado no dice cifrados')
      // la clave del repo, envuelta por el llavero (también la que puso la terminal); una de antes, en base64, se envuelve sola
      const CL = d => fs.readFileSync(path.join(d, 'argonauta', 'repos', 'personal.clave'), 'utf8')
      if (!JSON.parse(CL(t)).llavero) throw new Error('la de la terminal, sin el llavero: ' + CL(t).slice(0, 40))
      // una terminal sin llavero: los secretos cuentan como que falta la frase, y no se borra nada (ni la clave ni las credenciales)
      const sin = execFileSync(process.execPath, [path.join(__dirname, 'main.js'), '--sync'], { env: { ...env, ARGONAUTA_FRASE: '', ARGONAUTA_LLAVERO: 'no' } }).toString()
      if (!/argo --sync --frase/.test(sin) || !JSON.parse(CL(t)).llavero || r(B, 'usuarios.json')['localhost:5173'][0].clave !== 'secreta123') throw new Error('sin llavero: ' + sin)
      const CA = path.join(A, 'repos', 'personal.clave'), k = await require('./src/llavero')().descifrar(JSON.parse(fs.readFileSync(CA, 'utf8')).llavero)
      fs.writeFileSync(CA, k.toString('base64')); await a.sincronizar('personal')
      if (!JSON.parse(fs.readFileSync(CA, 'utf8')).llavero || r(A, 'usuarios.json')['localhost:5173'][0].clave !== 'secreta123') throw new Error('la de antes no se envolvió')
      await a.sincronizar('personal'); if (r(A, 'usuarios.json')['localhost:5173'].length !== 1) throw new Error('A perdió sus credenciales')
    })
    await check('sync: las contraseñas de argonauta viajan cifradas con la frase; un equipo nuevo las recibe, dos bóvedas se juntan; bloqueada, espera', async () => {
      const { execFileSync } = require('child_process'), S = require('./src/sync'), GP = require('./src/gestor-propio'), t = path.join(dir, 'sync-boveda')
      const bare = path.join(t, 'r.git'); execFileSync('git', ['init', '-q', '--bare', bare]); execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD', 'refs/heads/main'])
      const A = path.join(t, 'A'), B = path.join(t, 'B'), C = path.join(t, 'C'); for (const d of [A, B, C]) fs.mkdirSync(d, { recursive: true })
      const git = (...x) => execFileSync('git', ['-C', bare, ...x]).toString(), a = S(A), b = S(B), c = S(C), cfg = () => ({ on: true })
      const gA = GP(A, cfg), gB = GP(B, cfg), gC = GP(C, cfg), antes = S.ganchos.boveda, en = g => { S.ganchos.boveda = () => g }
      const nombres = async g => (await g.lista()).map(i => i.name).sort().join()
      try {
        await gA.crearBoveda(); await gA.crear({ type: 1, name: 'Uno', login: { username: 'ana', password: 'secreta-uno', uris: [{ uri: 'https://uno.com' }] } })
        await gB.crearBoveda('maestra-de-b'); await gB.crear({ type: 1, name: 'Dos', login: { username: 'beto', password: 'secreta-dos', uris: [] } })
        en(gA); let res = await a.conectar(bare, 'personal', null, 'una frase larga')
        const files = git('ls-tree', '-r', '--name-only', 'main'); if (!/principal\/boveda\.json\.enc/.test(files)) throw new Error(files)
        if (/secreta|ana|Uno/.test(git('show', 'main:principal/boveda.json.enc'))) throw new Error('texto plano en el repo')
        // otra bóveda (otra clave, con contraseña maestra): se juntan, y sigue con su contraseña maestra
        en(gB); res = await b.conectar(bare, 'personal', null, 'una frase larga'); if (res.conflictos.length) throw new Error(JSON.stringify(res.conflictos))
        if (await nombres(gB) !== 'Dos,Uno' || !gB.protegida()) throw new Error('B: ' + await nombres(gB))
        en(gA); await a.sincronizar('personal'); if (await nombres(gA) !== 'Dos,Uno') throw new Error('A: ' + await nombres(gA))
        // un equipo nuevo, sin bóveda: la recibe (con el llavero), y lo que cambia en uno llega al otro
        en(gC); await c.conectar(bare, 'personal', null, 'una frase larga'); if (await nombres(gC) !== 'Dos,Uno' || (await gC.lista()).find(i => i.name === 'Uno').login.password !== 'secreta-uno') throw new Error('C: ' + await nombres(gC))
        await gC.crear({ type: 1, name: 'Tres', login: { username: 'cora', password: 'p3', uris: [] } }); await c.sincronizar('personal')
        // B bloqueada: esta vez su bóveda no se toca (ni se borra en el repo); al desbloquearla, llega
        gB.cerrar(); en(gB); await b.sincronizar('personal')
        if (!fs.readFileSync(path.join(B, 'boveda.json'), 'utf8') || (await gB.desbloquear('maestra-de-b')).error) throw new Error('B no se abre')
        if (await nombres(gB) !== 'Dos,Uno') throw new Error('B bloqueada cambió: ' + await nombres(gB))
        await b.sincronizar('personal'); if (await nombres(gB) !== 'Dos,Tres,Uno') throw new Error('B: ' + await nombres(gB))
        // la terminal (sin el navegador): no toca la bóveda
        S.ganchos.boveda = null; await a.sincronizar('personal'); if (await nombres(gA) !== 'Dos,Uno') throw new Error('la CLI tocó la bóveda')
        en(gA); await a.sincronizar('personal'); if (await nombres(gA) !== 'Dos,Tres,Uno') throw new Error('A: ' + await nombres(gA))
      } finally { S.ganchos.boveda = antes; for (const g of [gA, gB, gC]) g.cerrar() }
    })
    await check('sync en el navegador: sube tras guardar; un conflicto avisa con «Resolver» y Ajustes › Sincronización lo resuelve', async () => {
      const { execFileSync } = require('child_process'), S = require('./src/sync'), sx = require('./src/sincronizar'), t = path.join(dir, 'sync4')
      const bare = path.join(t, 'r.git'); execFileSync('git', ['init', '-q', '--bare', bare]); execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD', 'refs/heads/main'])
      const git = (...x) => execFileSync('git', ['-C', bare, ...x]).toString(), host = new URL(L).host, B = path.join(t, 'B'); fs.mkdirSync(B, { recursive: true })
      const MK = path.join(dir, 'argonauta', 'mocks.json'), antes = fs.existsSync(MK) ? fs.readFileSync(MK) : null
      const regla = json => ({ [host]: [{ ruta: '/api/sync', json }] })
      try {
        await sx.S.conectar(bare, 'pruebas')
        require('./src/mocks').saveMocks(regla('aqui-1')) // como desde Ajustes › Mocks: sube solo, al rato
        await until(() => { try { return /aqui-1/.test(git('show', 'main:principal/mocks.json')) } catch { return false } }, 'subido tras guardar', 15000)
        // Otra máquina cambia la misma regla, y aquí también: conflicto
        const b = S(B); await b.conectar(bare, 'pruebas'); fs.writeFileSync(path.join(B, 'mocks.json'), JSON.stringify(regla('remota-2'))); await b.sincronizar('pruebas')
        require('./src/mocks').saveMocks(regla('aqui-3'))
        await until(async () => /conflicto/.test(await avisos()), 'aviso del conflicto', 15000)
        if (!/Resolver/.test(await js(view('toast').webContents, 'w.textContent'))) throw new Error('sin el botón Resolver')
        await js(view('toast').webContents, '[...w.querySelectorAll(".c.on button")].find(b => b.textContent === "Resolver").click(), 1')
        const sec = await until(() => view('sync')?.getVisible() && view('sync'), 'Ajustes › Sincronización'), ev = c => js(sec.webContents, c)
        await until(async () => /Mocks · .*\/api\/sync/.test(await ev('lista.textContent')), 'el conflicto en la sección')
        const lados = await ev('[...document.querySelectorAll(".ld pre")].map(p => p.textContent).join(" | ")')
        if (!/aqui-3/.test(lados) || !/remota-2/.test(lados)) throw new Error(lados)
        if (!await ev('document.querySelectorAll(".ld .dif").length')) throw new Error('sin las líneas distintas marcadas')
        await ev('[...document.querySelectorAll(".ld")][1].querySelector(".use").click(), 1') // la remota
        await until(() => /remota-2/.test(fs.readFileSync(MK, 'utf8')), 'quedó la remota aquí')
        await until(async () => !(await ev('document.querySelectorAll(".cfi").length')), 'sin conflictos en la sección')
        if (Object.keys(sx.S.estado('pruebas').pendientes || {}).length) throw new Error('quedó pendiente')
        key(sec.webContents, 'Escape'); await until(() => !sec.getVisible(), 'ajustes cerrados')
      } finally {
        await sx.S.desconectar('pruebas').catch(() => {})
        if (antes) fs.writeFileSync(MK, antes); else fs.rmSync(MK, { force: true })
      }
    })
    if (process.platform === 'linux') await check('sync con argonauta-server: un certificado de una autoridad propia, si el sistema confía en ella', async () => { // en Windows y macOS, el almacén del sistema: no se toca
      const s = https.createServer({ key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) }, (q, r) => r.end('{"salt":"' + 'A'.repeat(24) + '"}')).listen(0); await new Promise(ok => s.once('listening', ok))
      const corre = x => new Promise(ok => require('child_process').execFile(process.execPath, ['-e', `require(${JSON.stringify(path.join(__dirname, 'src', 'servidor.js'))}).entrar({ url: 'https://localhost:${s.address().port}', correo: 'a@b.c', contrasena: 'una clave larga' }).then(() => console.log('entró'), e => console.log(e.message))`], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ...x } }, (e, o, x2) => ok(o + x2)))
      try { const [no, si] = await Promise.all([corre({}), corre({ SSL_CERT_FILE: path.join(dir, 'c.pem') })]); if (!/certificado/i.test(no)) throw new Error('sin confiar: ' + no); if (/certificado|entró/i.test(si) || !si.trim()) throw new Error('confiando: ' + si) } finally { s.close() }
    })
    await check('sync con argonauta-server: crear la cuenta en Ajustes, otra máquina, carrera, recuperar y la terminal; el servidor no lee nada', async () => {
      const SV = path.join(__dirname, 'server'), cp = require('child_process')
      if (!fs.existsSync(path.join(SV, 'node_modules', 'hono'))) { if (process.env.CI) throw new Error('falta bun install en server/'); return console.log('  (sin bun install en server/: se omite)') }
      const S = require('./src/sync'), sx = require('./src/sincronizar'), t = path.join(dir, 'sync5'), B = path.join(t, 'argonauta'), DATA = path.join(t, 'datos'); fs.mkdirSync(B, { recursive: true })
      const env = { ...process.env, DATA, PORT: '0', HOST: '127.0.0.1' }; delete env.ELECTRON_RUN_AS_NODE
      const srv = cp.spawn('bun', [path.join(SV, 'src', 'index.js')], { env }); let out = ''; for (const s of [srv.stdout, srv.stderr]) s.on('data', d => out += d)
      const w = (f, v) => fs.writeFileSync(path.join(B, f), JSON.stringify(v)), r = f => JSON.parse(fs.readFileSync(path.join(B, f), 'utf8'))
      const UF = path.join(dir, 'argonauta', 'usuarios.json'), MF = path.join(dir, 'argonauta', 'marcadores.json'), antes = [UF, MF].map(f => fs.existsSync(f) ? fs.readFileSync(f) : null)
      const falla = async (p, re) => { const m = await p.then(() => 'no falló', e => e.message); if (!re.test(m)) throw new Error(`${re}: ${m}`) }
      try {
        const inv = await until(() => /: (\S+)\s*$/.exec(out)?.[1] && /port \d+/.test(out) && /: (\S+)\s*$/.exec(out)[1], 'servidor', 15000), url = `http://127.0.0.1:${/port (\d+)/.exec(out)[1]}`
        fs.writeFileSync(UF, JSON.stringify({ 'localhost:5173': [{ usuario: 'admin', clave: 'secreta123' }] })); fs.writeFileSync(MF, JSON.stringify([{ nombre: 'Panel', url: 'http://localhost:5173/' }]))
        // Crear la cuenta desde Ajustes › Sincronización
        ;[...require('./src/comun').wins].find(w => w.win === win).ajustes('sync')
        const sec = await until(() => view('sync')?.getVisible() && view('sync'), 'Ajustes › Sincronización'), ev = c => js(sec.webContents, c)
        // Con un repo conectado, solo su tarjeta; «Cambiar a un servidor» se lleva sus perfiles y lo desconecta
        const bare = path.join(t, 'r.git'); cp.execFileSync('git', ['init', '-q', '--bare', bare]); cp.execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD', 'refs/heads/main'])
        if (await ev('cx.hidden || !no.hidden')) throw new Error('sin nada conectado, el formulario a la vista')
        await ev(`remoto.value = ${JSON.stringify(bare)}, conectar.click(), 1`); await until(() => ev('cx.hidden && /personal/.test(lista.textContent)'), 'solo la tarjeta del repo', 15000)
        await falla(sx.S.conectar(bare, 'dos'), /una conexión a la vez/); await falla(sx.S.conectarServidor({ url, correo: 'yo@test.dev', contrasena: 'x' }), /una conexión a la vez/) // otra, no: solo cambiar
        await ev('document.querySelector(".cam").click(), 1'); await ev('no.click(), 1'); if (!await ev('cx.hidden')) throw new Error('Cancelar')
        await ev('document.querySelector(".cam").click(), 1'); if (await ev('cx.hidden || !modo.hidden || porservidor.hidden || !/«personal»/.test(muda.textContent)')) throw new Error('Cambiar a un servidor')
        await ev(`surl.value = ${JSON.stringify(url)}, scorreo.value = 'yo@test.dev', scon.value = 'no existe', sir.click(), 1`); await until(async () => /no son correctos/.test(await ev('st.textContent')), 'el error', 15000)
        if (sx.S.repos().join() !== 'personal' || await ev('cx.hidden')) throw new Error('un error lo cambió igual')
        await ev(`como.children[1].click(), surl.value = ${JSON.stringify(url)}, scorreo.value = 'Yo@test.dev', scod.value = ${JSON.stringify(inv)}, scon.value = scon2.value = 'una clave larga', sir.click(), 1`)
        const codigo = await until(() => ev('!recu.hidden && codigo.value'), 'código de recuperación', 15000)
        await until(async () => /Conectado: principal/.test(await ev('st.textContent')) && /yo@test\.dev/.test(await ev('lista.textContent')) && /Todo va cifrado/.test(await ev('lista.textContent')), 'conectado', 15000)
        if (sx.S.repos().join() !== 'servidor') throw new Error('el repo sigue conectado: ' + sx.S.repos())
        await ev('listo.click(), 1'); if (await ev('codigo.value || !recu.hidden || !cx.hidden')) throw new Error('el código sigue a la vista')
        const REP = path.join(dir, 'argonauta', 'repos'); if (process.platform !== 'win32') for (const f of ['servidor.json', 'servidor.cuenta', 'servidor.base']) if (fs.statSync(path.join(REP, f)).mode & 0o077) throw new Error(`${f} legible por otros`)
        if (/una clave/.test(fs.readFileSync(path.join(REP, 'servidor.cuenta'), 'utf8'))) throw new Error('guardó la contraseña')
        // la cuenta (token y clave), envuelta por el llavero; la base, cifrada con la clave de la cuenta: nada en claro en el disco
        const cta0 = JSON.parse(fs.readFileSync(path.join(REP, 'servidor.cuenta'), 'utf8')); if (!cta0.llavero || cta0.token || cta0.clave) throw new Error('la cuenta sin el llavero: ' + Object.keys(cta0))
        const bs = fs.readFileSync(path.join(REP, 'servidor.base'), 'utf8'); if (!/"cifrado"/.test(bs) || /usuarios|marcadores|Panel/.test(bs)) throw new Error('la base en claro')
        // Otra máquina, por la terminal: llega todo, también las credenciales
        const cli = (...a) => new Promise(ok => cp.execFile(process.execPath, [path.join(__dirname, 'main.js'), ...a], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ARGONAUTA_APPDATA: t, ARGONAUTA_CONTRASENA: 'una clave larga' } }, (e, o, x) => ok(o + x)))
        const o1 = await cli('--sync', url, '--cuenta=yo@test.dev'); if (!/↓ principal\/usuarios\.json/.test(o1)) throw new Error(o1)
        if (r('usuarios.json')['localhost:5173'][0].clave !== 'secreta123' || r('marcadores.json')[0].nombre !== 'Panel') throw new Error('no llegó todo')
        const o2 = await cli('--sync-estado'); if (!/servidor: yo@test\.dev · http[\s\S]*todo va cifrado/.test(o2)) throw new Error(o2)
        // una terminal sin el llavero: lo dice, y no toca nada
        const o3 = await new Promise(ok => cp.execFile(process.execPath, [path.join(__dirname, 'main.js'), '--sync'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', ARGONAUTA_APPDATA: t, ARGONAUTA_LLAVERO: 'no' } }, (e, o, x) => ok(o + x)))
        if (!/llavero del sistema[\s\S]*abre argonauta en el escritorio/.test(o3) || r('usuarios.json')['localhost:5173'][0].clave !== 'secreta123') throw new Error(o3)
        // Cambios a la vez en las dos: se juntan; lo mismo distinto, conflicto
        const b = S(B), a = sx.S
        w('marcadores.json', [{ nombre: 'Panel', url: 'http://localhost:5173/' }, { nombre: 'B', url: 'http://b.test/' }]); w('mocks.json', { 'localhost:1': [{ ruta: '/x', json: 1 }] })
        fs.writeFileSync(MF, JSON.stringify([{ nombre: 'Panel', url: 'http://localhost:5173/' }, { nombre: 'A', url: 'http://a.test/' }]))
        await Promise.all([a.sincronizar('servidor'), b.sincronizar('servidor')]); await a.sincronizar('servidor'); await b.sincronizar('servidor')
        for (const l of [r('marcadores.json'), JSON.parse(fs.readFileSync(MF, 'utf8'))]) if (l.map(x => x.nombre).sort().join() !== 'A,B,Panel') throw new Error(JSON.stringify(l))
        w('marcadores.json', r('marcadores.json').filter(x => x.nombre !== 'A')); await b.sincronizar('servidor'); await a.sincronizar('servidor') // y las bajas
        if (/a\.test/.test(fs.readFileSync(MF, 'utf8'))) throw new Error('la baja no llegó')
        w('usuarios.json', { 'localhost:5173': [{ usuario: 'admin', clave: 'de-B' }] }); await b.sincronizar('servidor')
        fs.writeFileSync(UF, JSON.stringify({ 'localhost:5173': [{ usuario: 'admin', clave: 'de-A' }] }))
        if ((await a.sincronizar('servidor')).conflictos.length !== 1) throw new Error('sin conflicto'); await a.resolver('servidor', 'remota'); if (!/de-B/.test(fs.readFileSync(UF, 'utf8'))) throw new Error('no quedó la remota')
        // La cuenta en Ajustes: los equipos, cerrar uno, la contraseña, y volver a entrar si la sesión se cerró
        await ev('load(ult), 1').catch(() => {}); const cta = c => ev(`(() => { const d = document.querySelector('.cta'); return ${c} })()`)
        await ev(`[...document.querySelectorAll('.lk a')].find(x => x.textContent === 'Cuenta y equipos').click(), 1`); await until(() => cta(`d?.querySelectorAll('.eq').length === 2 && /este/.test(d.textContent)`), 'los dos equipos')
        const cambia = (v, n, m = n) => cta(`(() => { const i = d.querySelectorAll('.ps input'); i[0].value = ${JSON.stringify(v)}; i[1].value = ${JSON.stringify(n)}; i[2].value = ${JSON.stringify(m)}; d.querySelector('.ps button').click(); return 1 })()`), pie = re => until(async () => re.test(await ev('st.textContent')), String(re), 15000)
        await cambia('una clave larga', 'otra clave larga', 'nada'); await pie(/no coinciden/); await cambia('no es esta clave', 'otra clave larga'); await pie(/actual no es correcta/)
        await until(() => cta(`d && !d.querySelector('.ps button').disabled`), 'libre'); await cambia('una clave larga', 'otra clave larga'); await pie(/Contraseña cambiada/)
        if ((await a.sincronizar('servidor')).error || (await b.sincronizar('servidor')).error) throw new Error('cambiar la contraseña sacó a un equipo')
        await falla(S(path.join(t, 'X')).conectarServidor({ url, correo: 'yo@test.dev', contrasena: 'una clave larga' }), /no son correctos/)
        await until(() => cta(`d && !d.querySelector('.eq button').disabled`), 'libre'); await cta(`(d.querySelector('.eq button').click(), 1)`); await ev(`document.querySelector('.cf .rm').click(), 1`); await pie(/Se cerró la sesión/); await until(() => cta(`d.querySelectorAll('.eq').length === 1`), 'queda este')
        await b.sincronizar('servidor').catch(() => {}); if (!b.estado('servidor').fuera) throw new Error('B no se enteró'); await falla(b.reentrar('servidor', 'una clave larga'), /no son correctos/)
        w('marcadores.json', [...r('marcadores.json'), { nombre: 'Fuera', url: 'http://fuera.test/' }]); await b.reentrar('servidor', 'otra clave larga'); if (b.estado('servidor').fuera || b.estado('servidor').error) throw new Error('no volvió a entrar')
        await a.sincronizar('servidor'); if (!/fuera\.test/.test(fs.readFileSync(MF, 'utf8'))) throw new Error('lo de antes de volver a entrar se perdió')
        await b.cerrarEquipo('servidor', (await b.equipos('servidor')).find(x => !x.este).id); await a.sincronizar('servidor').catch(() => {}); [...require('./src/comun').wins].find(w => w.win === win).ajustes('sync')
        await until(() => cta(`d && !d.querySelector('.eq') && /Volver a entrar/.test(d.textContent)`), 'pide volver a entrar'); await cta(`(d.querySelector('input').value = 'otra clave larga', d.querySelector('button').click(), 1)`); await pie(/Entraste de nuevo/); if (await cta('!!d')) throw new Error('sigue pidiendo entrar')
        await a.cambiarContrasena('servidor', 'otra clave larga', 'una clave larga')
        // Y de vuelta a un repo, por la terminal, con un perfil renombrado (sigue en su carpeta) y conflictos que lo impiden
        const R2 = path.join(t, 'r2.git'); cp.execFileSync('git', ['init', '-q', '--bare', R2]); cp.execFileSync('git', ['-C', R2, 'symbolic-ref', 'HEAD', 'refs/heads/main'])
        const e = S(path.join(t, 'E')); await e.conectarServidor({ url, correo: 'yo@test.dev', contrasena: 'una clave larga' })
        fs.mkdirSync(e.perfilDir('viejo'), { recursive: true }); fs.writeFileSync(path.join(e.perfilDir('viejo'), 'marcadores.json'), '[{"nombre":"V","url":"http://v.test/"}]'); await e.agregar('servidor', 'viejo')
        fs.renameSync(path.join(t, 'E', 'perfiles', 'viejo'), path.join(t, 'E', 'perfiles', 'otro')); e.renombrar('viejo', 'otro')
        const uf = path.join(t, 'E', 'usuarios.json'), us = fs.readFileSync(uf, 'utf8')
        w('usuarios.json', { 'localhost:5173': [{ usuario: 'admin', clave: 'B2' }] }); await b.sincronizar('servidor'); fs.writeFileSync(uf, us.replace('de-B', 'E2'))
        await falla(e.conectar(R2, 'git', null, '', 'servidor'), /resuelve primero/); await e.resolver('servidor', 'remota')
        await falla(e.conectar(path.join(t, 'nada.git'), 'git', null, '', 'servidor'), /./); if (e.repos().join() !== 'servidor') throw new Error('un repo malo lo cambió')
        await e.conectar(R2, 'git', null, '', 'servidor')
        if (e.repos().join() !== 'git' || JSON.stringify(e.estado('git').perfiles) !== '{"principal":"principal","otro":"viejo"}') throw new Error(JSON.stringify([e.repos(), e.estado('git')]))
        if (!/viejo\/marcadores/.test(cp.execFileSync('git', ['-C', R2, 'ls-tree', '-r', '--name-only', 'main']))) throw new Error('la carpeta no pasó')
        if ((await b.sincronizar('servidor')).sacados.length || r('marcadores.json').length !== 3) throw new Error('la mudanza cambió lo del servidor')
        // En el servidor no hay nada legible
        for (const f of fs.readdirSync(DATA)) if (/secreta123|de-B|localhost:5173|marcadores|una clave|b\.test/.test(fs.readFileSync(path.join(DATA, f), 'latin1'))) throw new Error(`texto plano en ${f}`)
        // Entrar mal, recuperar con el código (cierra los demás equipos y los datos siguen) y lo que no se acepta
        const c = S(path.join(t, 'C')), d = { url, correo: 'yo@test.dev' }
        await falla(c.conectarServidor({ ...d, contrasena: 'otra clave larga' }), /correo o la contraseña/); if (c.repos().length) throw new Error('quedó conectado sin entrar')
        await falla(c.conectarServidor({ ...d, contrasena: 'x'.repeat(12), recuperacion: codigo.replace(/.$/, x => x === '0' ? '1' : '0') }), /correo o el código/)
        const rc = await c.conectarServidor({ ...d, contrasena: 'nueva clave larga', recuperacion: codigo.toLowerCase().replace(/-/g, ' ') }); if (rc.error || !rc.codigo || rc.codigo === codigo) throw new Error(JSON.stringify(rc))
        if (!/B2/.test(fs.readFileSync(path.join(t, 'C', 'usuarios.json'), 'utf8'))) throw new Error('tras recuperar no llegaron los datos')
        await falla(b.sincronizar('servidor'), /cerró la sesión/); await c.desconectar('servidor'); for (const u of ['http://sync.example.com', 'http://192.168.1.5:8787']) await falla(c.conectarServidor({ ...d, url: u, contrasena: 'x' }, 'otro'), /tiene que ser https/); await falla(c.conectarServidor({ ...d, url: L, contrasena: 'x' }, 'otro'), /no es un servidor/)
        if (fs.readdirSync(path.join(t, 'C', 'repos')).length) throw new Error('quedaron restos: ' + fs.readdirSync(path.join(t, 'C', 'repos')))
        key(sec.webContents, 'Escape'); await until(() => !sec.getVisible(), 'ajustes cerrados')
      } finally {
        for (const n of ['servidor', 'personal']) try { await sx.S.desconectar(n) } catch {}
        srv.kill(); [UF, MF].forEach((f, i) => antes[i] ? fs.writeFileSync(f, antes[i]) : fs.rmSync(f, { force: true }))
      }
    })
    await check('ajustes: en los campos de cada sección se puede escribir con el teclado (ninguno cancela las teclas)', async () => {
      key(wc(), ',', ['control'])
      const SEC = ['general', 'apariencia', 'avisos', 'perfiles', 'sync', 'historial', 'marcadores', 'credenciales', 'sesiones', 'extensiones', 'mocks', 'bloqueos', 'encabezados']
      let any = await until(() => win.contentView.children.find(v => SEC.some(n => v.webContents.getURL().endsWith('#' + n)) && v.getVisible()), 'ajustes'), probadas = []
      for (const n of SEC) {
        await js(any.webContents, `document.querySelector("nav [data-s=${n}], .tabs [data-s=${n}]")?.click(), 1`)
        const sec = await until(() => view(n)?.getVisible() && view(n), n), w = sec.webContents
        const id = await js(w, `(() => { const i = [...document.querySelectorAll('input:not([type]), input[type=text], input[type=password], input[type=search], textarea')].find(i => i.id !== 'busca' && i.offsetParent && !i.disabled && !i.readOnly && !i.value); if (!i) return ''; i.dataset.prueba = 1; i.focus(); return i.id || i.placeholder || 'campo' })()`)
        if (id) {
          w.focus(); for (const c of 'ab') { w.sendInputEvent({ type: 'keyDown', keyCode: c }); w.sendInputEvent({ type: 'char', keyCode: c }); w.sendInputEvent({ type: 'keyUp', keyCode: c }) }
          await until(async () => await js(w, 'document.querySelector("[data-prueba]").value') === 'ab', `${n}: escribir en «${id}»`)
          await js(w, 'const i = document.querySelector("[data-prueba]"); i.value = ""; i.oninput?.({ target: i }); delete i.dataset.prueba; 1')
          probadas.push(n)
        }
        any = sec
      }
      if (!['sync', 'extensiones'].every(n => probadas.includes(n))) throw new Error('probadas: ' + probadas)
      key(any.webContents, 'Escape'); await until(() => !any.getVisible(), 'ajustes cerrados')
    })
    await check('F11 quita la barra de título y la devuelve', async () => {
      key(wc(), 'F11'); await until(() => !title.getVisible() && pg().getBounds().y === 0, 'pantalla completa')
      key(wc(), 'F11'); await until(() => title.getVisible() && pg().getBounds().y === 38, 'ventana normal')
    })
    await check('Ctrl+W cierra la ventana', async () => {
      app.on('before-quit', e => e.preventDefault()) // es la última ventana: sin esto argonauta sale antes del resumen
      key(wc(), 'W', ['control']); await until(() => win.isDestroyed(), 'ventana cerrada')
    })
    console.log(fails ? `\n${fails} prueba(s) fallaron` : '\ntodo bien')
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch {} // en Windows puede seguir abierto algún archivo
    app.exit(fails ? 1 : 0) // app.exit no emite el exit de Node
  }).catch(e => { console.log(`✗ las pruebas se cortaron: ${e.stack}`); app.exit(1) })
}))
cargado = true
