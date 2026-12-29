// Capturas del README (docs/capturas/*.png, en inglés; con ARGONAUTA_IDIOMA=es, docs/capturas/es/): `bun run capturas`. Como pruebas.js, abre una ventana de verdad unos segundos.
// Usa un HOME temporal (las rutas salen como ~/.config/argonauta y no se toca la configuración real) y sirve en
// localhost:5173 una app de ejemplo cuyos datos vienen de mocks.json. Cada captura junta la barra de título, la página y
// la vista que esté encima (con su transparencia). En el sandbox de Claude, con los flags de las pruebas.
const { app, BaseWindow } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { execFileSync } = require('child_process')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'argonauta-capturas-')), cfg = path.join(home, '.config'), A = path.join(cfg, 'argonauta')
process.env.HOME = home; process.env.XDG_DATA_HOME = path.join(home, '.local', 'share')
app.setPath('appData', cfg); app.setPath('pictures', home)
process.env.ARGONAUTA_IDIOMA ||= 'en' // las del README en inglés; las de README.es.md y docs/es, con ARGONAUTA_IDIOMA=es
const ES = process.env.ARGONAUTA_IDIOMA === 'es', x = (es, en) => ES ? es : en // la app de ejemplo, en el mismo idioma
const [PED, CLI, PRO, PAG, NOT] = ES ? ['pedidos', 'clientes', 'productos', 'pagos', 'notificaciones'] : ['orders', 'customers', 'products', 'payments', 'notifications'] // sus rutas
fs.mkdirSync(A, { recursive: true }); fs.writeFileSync(path.join(A, 'ajustes.json'), '{ "bienvenida": "capturas" }') // sin la bienvenida
const OUT = path.join(__dirname, 'docs', 'capturas', ...(ES ? ['es'] : [])); fs.mkdirSync(OUT, { recursive: true })
const P = 5173, H = `localhost:${P}`, L = `http://${H}`

// Configuración de ejemplo
const json = (f, v, mode) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 2), { mode }) }
json(path.join(A, 'mocks.json'), { [H]: [
  { ruta: `/api/${PED}`, metodo: 'GET', json: [
    { id: 1042, cliente: 'Lucía Fernández', total: 1890, estado: 'Enviado' }, { id: 1041, cliente: 'Martín Rojas', total: 640, estado: 'Pendiente' },
    { id: 1040, cliente: 'Sofía Herrera', total: 2315, estado: 'Entregado' }, { id: 1039, cliente: 'Diego Castro', total: 980, estado: 'Cancelado' },
    { id: 1038, cliente: 'Valentina Ruiz', total: 1470, estado: 'Entregado' }, { id: 1037, cliente: 'Tomás Navarro', total: 3120, estado: 'Enviado' }]
    .map(p => ES ? p : { id: p.id, customer: p.cliente, total: p.total, status: { Enviado: 'Shipped', Pendiente: 'Pending', Entregado: 'Delivered', Cancelado: 'Cancelled' }[p.estado] }) },
  { ruta: `/api/${PAG}/*`, metodo: 'POST', estado: 500, texto: x('Error interno', 'Internal error'), retraso: 1500 },
  { ruta: `/api/${NOT}`, activo: false, json: [] }] })
json(path.join(A, 'bloqueos.json'), { '*': ['*google-analytics.com*', '*googletagmanager.com*'] })
json(path.join(A, 'marcadores.json'), [{ nombre: x('Panel', 'Dashboard'), url: `${L}/${PED}` }, { nombre: x('API de pedidos', 'Orders API'), url: 'http://localhost:3000/docs' },
  { nombre: 'Storybook', url: 'http://localhost:6006/' }, { carpeta: x('Cliente A', 'Client A'), marcadores: [{ nombre: 'Staging', url: 'https://staging.example.com/' }, { nombre: 'Grafana', url: 'https://grafana.example.com/' }] },
  { carpeta: x('Documentación', 'Docs'), marcadores: [{ nombre: 'MDN', url: 'https://developer.mozilla.org/' }, { nombre: 'React', url: 'https://react.dev/' }, { nombre: 'Vite', url: 'https://vite.dev/' }] },
  { nombre: 'GitHub', url: 'https://github.com/' }])
json(path.join(A, 'usuarios.json'), { [H]: [{ nombre: 'Admin', usuario: 'admin@test.com', clave: 'admin' }] }, 0o600)
json(path.join(A, 'localhost', 'historial.json'), [
  { u: `${L}/${PED}`, t: x('Pedidos · Panel', 'Orders · Dashboard') }, { u: `${L}/${CLI}`, t: x('Clientes · Panel', 'Customers · Dashboard') },
  { u: `${L}/${PED}/1041`, t: x('Pedido 1041 · Panel', 'Order 1041 · Dashboard') }, { u: 'http://localhost:3000/docs', t: x('API de pedidos', 'Orders API') },
  { u: 'http://localhost:8080/admin', t: x('Administración', 'Admin') }, { u: `${L}/login`, t: x('Entrar · Panel', 'Sign in · Dashboard') }])

// Claude Code en el panel (la captura «ia»): uno de mentira que lee un archivo y pide permiso para un cambio
const PROY = path.join(home, 'dev', x('panel', 'dashboard')), FALSO = path.join(home, 'claude.js'); fs.mkdirSync(PROY, { recursive: true })
const USOS = [['Read', { file_path: path.join(PROY, 'src', 'Orders.jsx') }], ['Edit', { file_path: path.join(PROY, 'src', 'Orders.jsx'),
  old_string: 'const rows = orders', new_string: 'const rows = [\n  ...orders.filter(isPending),\n  ...orders.filter(o => !isPending(o))]' }]]
fs.writeFileSync(FALSO, `#!/usr/bin/env node
const w = o => process.stdout.write(JSON.stringify(o) + '\\n'), [r, e] = ${JSON.stringify(USOS)}, di = c => w({ type: 'assistant', message: { content: [c] } })
process.stdin.once('data', () => {
  di({ type: 'tool_use', id: 'r', name: r[0], input: r[1] }); w({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'r', content: '' }] } })
  di({ type: 'text', text: ${JSON.stringify(x('La tabla usa el orden de la API. Pongo los pendientes primero en `Orders.jsx`, sin cambiar el orden de los demás.', 'The table uses the API order. I’ll put the pending ones first in `Orders.jsx`, keeping the order of the rest.'))} })
  di({ type: 'tool_use', id: 'e', name: e[0], input: e[1] }); w({ type: 'control_request', request_id: 'p', request: { subtype: 'can_use_tool', tool_name: e[0], input: e[1], tool_use_id: 'e' } })
}).on('end', () => process.exit())`, { mode: 0o755 }); process.env.ARGONAUTA_CLAUDE = FALSO

// La app de ejemplo: un panel de pedidos que pide sus datos a /api/pedidos (respondido por los mocks)
const page = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><title>${x('Pedidos · Panel', 'Orders · Dashboard')}</title><style>
  *{box-sizing:border-box}body{margin:0;font:14px system-ui;color:#1f2328;background:#f6f7f9;display:flex;min-height:100vh}
  aside{width:210px;background:#fff;border-right:1px solid #e5e7eb;padding:20px 12px}aside b{display:block;font-size:16px;margin:0 10px 18px}
  aside a{display:block;padding:8px 10px;border-radius:7px;color:#57606a;text-decoration:none}aside a.on{background:#eef2ff;color:#3b5bdb;font-weight:600}
  main{flex:1;padding:28px 32px;min-width:0}h1{margin:0 0 20px;font-size:22px}
  .k{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin-bottom:22px}
  .k div{background:#fff;border:1px solid #e5e7eb;border-radius:10px;padding:14px 16px}.k small{color:#6e7781}.k strong{display:block;font-size:22px;margin-top:4px}
  table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden}
  th,td{text-align:left;padding:11px 16px;border-bottom:1px solid #eef0f2}th{color:#6e7781;font-weight:500;font-size:12px;background:#fafbfc}
  td.n{font-variant-numeric:tabular-nums;white-space:nowrap}.e{padding:3px 9px;border-radius:999px;font-size:12px;font-weight:500}
  .Enviado,.Shipped{background:#e7f0ff;color:#1f5bd8}.Pendiente,.Pending{background:#fff4d6;color:#8a6100}.Entregado,.Delivered{background:#dcf5e3;color:#1a7f37}.Cancelado,.Cancelled{background:#fde2e1;color:#c0362c}
  @media (max-width:600px){aside{display:none}main{padding:20px 16px}.c,.f{display:none}}
</style><aside><b>◆ ${x('Panel', 'Dashboard')}</b><a class=on href=/${PED}>${x('Pedidos', 'Orders')}</a><a href=/${CLI}>${x('Clientes', 'Customers')}</a><a href=/${PRO}>${x('Productos', 'Products')}</a><a href=/ajustes>${x('Ajustes', 'Settings')}</a></aside>
<main><h1>${x('Pedidos', 'Orders')}</h1><div class=k><div><small>${x('Hoy', 'Today')}</small><strong>24</strong></div><div><small>${x('Ingresos', 'Revenue')}</small><strong>$ ${x('10.415', '10,415')}</strong></div>
<div><small>${x('Pendientes', 'Pending')}</small><strong>3</strong></div></div><table><thead><tr><th>#<th>${x('Cliente', 'Customer')}<th class=f>${x('Fecha', 'Date')}<th>Total<th>${x('Estado', 'Status')}</thead><tbody id=t></tbody></table></main>
<script>const sec = { '/${CLI}': '${x('Clientes', 'Customers')}', '/${PRO}': '${x('Productos', 'Products')}' }[location.pathname] // otras secciones, para el visor de ventanas
if (sec) { document.title = sec + ' · ${x('Panel', 'Dashboard')}'; document.querySelector('h1').textContent = sec; for (const a of document.querySelectorAll('aside a')) a.classList.toggle('on', a.textContent === sec) }
fetch('/api/${PED}').then(r => r.json()).then(l => t.innerHTML = l.map(p => '<tr><td class=n>' + p.id + '<td>' + (p.cliente ?? p.customer) +
  '<td class=f>${x('10 dic', 'Dec 10')}<td class=n>$ ' + p.total.toLocaleString('${x('de-DE', 'en-US')}') + '<td><span class="e ' + (p.estado ?? p.status) + '">' + (p.estado ?? p.status) + '</span>').join(''))</script>`
// Lo que responde la API de verdad (los mocks son solo de la página): para el visor de JSON y «Probar una API»
const PEDIDO = ES ? { id: 1042, cliente: { nombre: 'Lucía Fernández', ciudad: 'Rosario' }, articulos: [{ sku: 'LAM-20', cantidad: 2, precio: 640 }, { sku: 'CAB-03', cantidad: 1, precio: 610 }], total: 1890, estado: 'Enviado', pagado: true, nota: null }
  : { id: 1042, customer: { name: 'Lucía Fernández', city: 'Rosario' }, items: [{ sku: 'LAM-20', quantity: 2, price: 640 }, { sku: 'CAB-03', quantity: 1, price: 610 }], total: 1890, status: 'Shipped', paid: true, note: null }
const srv = http.createServer((q, r) => q.url.startsWith('/v1/') ? r.writeHead(q.method === 'POST' ? 201 : 200, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(PEDIDO)) : r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page))
// Una colección de Bruno, en el repo del proyecto
const COL = path.join(home, 'dev', x('panel', 'dashboard'), 'api'), bru = (f, s) => { fs.mkdirSync(path.dirname(path.join(COL, f)), { recursive: true }); fs.writeFileSync(path.join(COL, f), s) }
bru('bruno.json', JSON.stringify({ version: '1', name: x('Tienda', 'Store'), type: 'collection' })); bru('collection.bru', 'auth {\n  mode: bearer\n}\n\nauth:bearer {\n  token: {{token}}\n}\n')
const pet = (n, seq, m, u, mas = '') => `meta {\n  name: ${n}\n  type: http\n  seq: ${seq}\n}\n\n${m} {\n  url: {{base}}/v1/${u}\n  body: ${m === 'get' || m === 'delete' ? 'none' : 'json'}\n  auth: inherit\n}\n${mas}`, ELP = x('Ver un pedido', 'Get an order')
bru(x('Pedidos', 'Orders') + `/${ELP}.bru`, pet(ELP, 1, 'get', `${PED}/:id?${x('incluir=articulos', 'include=items')}`, `\nparams:query {\n  ${x('incluir: articulos', 'include: items')}\n  ~${x('moneda', 'currency')}: ARS\n}\n\nparams:path {\n  id: 1042\n}\n\nassert {\n  res.status: eq 200\n  res.body.${x('articulos', 'items')}: isNotEmpty\n}\n`))
for (const [i, [n, m, u]] of [[x('Listar pedidos', 'List orders'), 'get', PED], [x('Crear un pedido', 'Create an order'), 'post', PED], [x('Cambiar el estado', 'Change status'), 'patch', PED + '/:id'], [x('Cancelar', 'Cancel'), 'delete', PED + '/:id']].entries()) bru(x('Pedidos', 'Orders') + `/${n}.bru`, pet(n, i + 2, m, u))
bru(x('Clientes', 'Customers') + `/${x('Buscar', 'Search')}.bru`, pet(x('Buscar', 'Search'), 1, 'get', CLI)); bru('environments/local.bru', `vars {\n  base: ${L}\n}\nvars:secret [\n  token\n]\n`)
json(path.join(A, 'colecciones.json'), { lista: [COL], entorno: { [COL]: 'local' }, secretos: { [COL]: { local: { token: 'demo' } } } }, 0o600)

srv.listen(P, () => {
  process.argv.push(`${L}/${PED}`)
  require('./main.js'); require('./src/ventana').opciones.ajustesEncima = true // los ajustes, sobre la página (en uso van en su ventana)
  app.whenReady().then(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms))
    const until = async (f, what) => { for (let t = 0; t < 8000; t += 100) { try { const v = await f(); if (v) return v } catch {} await wait(100) } throw new Error(what) }
    const win = await until(() => BaseWindow.getAllWindows()[0], 'ventana')
    const view = n => win.contentView.children.find(v => v.webContents.getURL().endsWith('#' + n))
    const pg = () => win.contentView.children[1], wc = () => pg().webContents
    const key = (w, k, m = []) => { for (const type of ['keyDown', 'keyUp']) w.sendInputEvent({ type, keyCode: k, modifiers: m }) }
    const png = async (v, f) => { for (let i = 0; i < 5; i++) { try { const p = path.join(home, f); fs.writeFileSync(p, (await v.webContents.capturePage()).toPNG()); return p } catch { await wait(300) } } }
    const shot = async (name, ...over) => { // barra de título + página (+ la vista de encima), con un borde de 1 px
      await wait(600)
      const [w, h] = win.getContentSize(), t = await png(view('titulo'), 't.png'), p = await png(pg(), 'p.png'), o = []; for (const v of over) o.push([await png(v, `o${o.length}.png`), v])
      // cada imagen a su tamaño lógico: con la pantalla escalada (p. ej. 1,25 en Wayland) capturePage da más píxeles
      const fit = (f, v) => { const r = v.getBounds(); return ['(', f, '-resize', `${r.width}x${r.height}!`, ')', '-geometry', `+${r.x}+${r.y}`, '-composite'] }
      execFileSync('magick', ['-size', `${w}x${h}`, 'xc:#666', ...fit(t, view('titulo')), ...fit(p, pg()),
        ...o.flatMap(([f, v]) => fit(f, v)), '-bordercolor', '#3a3a40', '-border', '1', '-strip', path.join(OUT, name + '.png')])
      console.log(path.relative(__dirname, path.join(OUT, name + '.png')))
    }
    await until(() => wc().getTitle() === x('Pedidos · Panel', 'Orders · Dashboard') && view('titulo'), 'página')
    await until(() => wc().executeJavaScript('t.children.length'), 'datos de los mocks')

    key(wc(), 'C', ['control', 'shift']); await wait(3500) // CPU lenta: un chip más, y que se vaya el aviso
    await shot('principal')

    key(wc(), 'L', ['control']); const bar = await until(() => view('barra'), 'barra'); await wait(400)
    await bar.webContents.executeJavaScript('i.select()'); bar.webContents.insertText('localhost'); await shot('barra', bar)
    key(bar.webContents, 'Escape'); key(wc(), 'C', ['control', 'shift']); key(wc(), 'C', ['control', 'shift']); await wait(3500) // CPU normal, sin el aviso

    key(wc(), ',', ['control']); await until(() => view('general')?.getVisible(), 'ajustes')
    await view('general').webContents.executeJavaScript('document.querySelector("nav [data-s=mocks]").click()')
    const mocks = await until(() => view('mocks')?.getVisible() && view('mocks'), 'mocks'); await wait(300)
    await mocks.webContents.executeJavaScript(`document.querySelector('.r:not(.hd) button[title="${x('Cuerpo y encabezados', 'Body and headers')}"]').click()`)
    await shot('ajustes', mocks)
    key(mocks.webContents, 'Escape'); await wait(300)

    // El panel de IA: Claude Code pide permiso para un cambio, al lado de la página
    require('./src/ajustes').save({ ia: { agente: 'code', carpetas: { [H]: PROY } } }); key(wc(), 'A', ['control', 'alt'])
    const ag = await until(() => view('agente')?.getVisible() && view('agente'), 'agente'), aj = c => ag.webContents.executeJavaScript(c)
    await until(() => aj('!pie.hidden'), 'carpeta'); await aj(`t.value = ${JSON.stringify(x('Muestra primero los pedidos pendientes', 'Show the pending orders first'))}; manda(), 1`)
    await until(() => aj('!!log.querySelector(".permiso")'), 'permiso'); await shot('ia', view('ia'), ag)
    require('./src/ia').apagar(); await until(() => !view('agente'), 'panel cerrado')

    // Una respuesta JSON abierta como página, y el cliente de API con una colección
    await wc().loadURL(`${L}/v1/${PED}/1042`); await wait(800); await shot('json')
    await wc().loadURL(`${L}/${PED}`); await until(() => wc().executeJavaScript('t.children.length'), 'datos'); key(wc(), 'H', ['control', 'alt'])
    const ap = await until(() => view('api')?.getVisible() && view('api'), 'api'), pj = c => ap.webContents.executeJavaScript(c)
    await until(() => pj(`{ const f = [...arbol.querySelectorAll('.fila')].find(e => e.textContent.includes(${JSON.stringify(ELP)})); f && f.click(); !!f }`), 'la petición')
    await until(() => pj('A.f && (enviar(), true)'), 'abierta'); await until(() => pj('!!A.r && !!A.r.status'), 'respuesta'); await wait(400); await shot('api', ap)
    key(ap.webContents, 'Escape'); await until(() => !ap.getVisible(), 'api cerrada')

    // El visor de ventanas (Ctrl+Tab): otras dos secciones en sus ventanas, y esta como la más reciente
    const { wins, abrir } = require('./src/comun')
    for (const [i, r] of [CLI, PRO].entries()) { // de a una: de una ventana tapada no se puede tomar la miniatura
      abrir.open(`${L}/${r}`); await until(() => [...wins].find(w => w.n === i + 2)?.thumb, 'miniatura de ' + r)
    }
    for (const w of wins) if (w.n === 1) w.used = Date.now()
    key(wc(), 'Tab', ['control']); const sw = await until(() => view('cambiar')?.getVisible() && view('cambiar'), 'visor')
    await shot('ventanas', sw)
    key(sw.webContents, 'Escape'); for (const w of BaseWindow.getAllWindows()) if (w !== win) w.close()
    await until(() => BaseWindow.getAllWindows().length === 1, 'una ventana'); await wait(500)

    // El inicio (Alt+Inicio): la pastilla del perfil, el buscador, los cuatro botones y los marcadores
    key(wc(), 'Home', ['alt']); const ini = await until(() => wc().getURL() === 'about:blank' && view('barra')?.getVisible() && view('barra'), 'inicio'); await wait(800)
    await shot('inicio', ini)
    await wc().loadURL(`${L}/${PED}`); await until(() => wc().executeJavaScript('t.children.length'), 'de vuelta a la página'); await wait(300)

    key(wc(), 'M', ['control', 'shift']); await until(() => win.getContentSize()[0] === 375, 'móvil')
    await wc().reload(); await until(() => wc().executeJavaScript('t.children.length'), 'datos en móvil'); await wait(3500)
    await shot('movil')

    srv.close(); app.exit(0)
  }).catch(e => { console.error(e); app.exit(1) })
})
