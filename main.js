#!/usr/bin/env bun
// argonauta: navegador inerte. Sin pestañas, sin menú, sin memoria. MIT.
// Ayuda: misma lista para `argo --help` y para F1 dentro del navegador.
const KEYS = [['Ctrl+L', 'Barra de URL (Enter confirma, Esc cierra)'], ['Alt+← / Alt+→', 'Atrás / adelante (también el ratón)'],
  ['Ctrl+N', 'Ventana nueva en blanco'], ['Ctrl+Shift+N', 'Ventana aislada (sesión propia en memoria) con esta página'],
  ['Ctrl+W', 'Cerrar la ventana'], ['Ctrl+R', 'Recargar'],
  ['Ctrl+Shift+R', 'Recargar sin caché'], ['Ctrl+F', 'Buscar en la página (Enter siguiente, Shift+Enter anterior)'],
  ['Ctrl+= / Ctrl+- / Ctrl+0', 'Zoom (también Ctrl+rueda)'], ['F11', 'Pantalla completa'], ['Ctrl+B', 'Alternar borde fino'],
  ['Ctrl+Shift+L', 'URL junto al título: siempre → al cambiar → nunca'],
  ['Ctrl+U', 'Usuarios de prueba del login (ver usuarios.json)'], ['Ctrl+Shift+U', 'Credenciales de prueba (también la llave)'],
  ['Ctrl+Shift+Supr', 'Borrar los datos de este sitio (cookies, storage, service workers, caché)'],
  ['Ctrl+Shift+D', 'prefers-color-scheme: sistema → oscuro → claro'], ['Ctrl+Shift+M', 'Tamaño: móvil 375×812 → tablet 768×1024 → 1280×800 → 1440×900'],
  ['Ctrl+Shift+S', 'Captura de la página (portapapeles y ~/Imágenes/argonauta)'], ['Ctrl+Shift+O', 'Red: normal → 3G lento → sin conexión'],
  ['Ctrl+Shift+X', 'Desactivar/activar CORS en esta ventana (solo localhost)'], ['Ctrl+Shift+K', 'Extensiones (también la pieza de la barra)'], ['Ctrl+Shift+A', 'Siempre encima'], ['Ctrl+Shift+E', 'Copiar la URL de red (la IP local en lugar de localhost)'], ['F12 / Ctrl+Shift+I', 'DevTools'], ['F1 / Ctrl+/', 'Esta ayuda']]
if (process.argv.some(a => a === '--help' || a === '-h')) {
  console.log("uso: argo [--temp] [--fg] [--url=modo] [--cdp[=puerto]] ['url']   sin url, ventana en blanco con la barra de URL\n" +
    "     argo --reload ['url']  |  argo --instalar [react|vue|redux|<id>…]  |  argo --quitar <nombre>…  |  argo --escritorio [quitar]\n" +
    "  --temp   no usar el perfil persistente de localhost\n" +
    "  --perfil=nombre  perfil persistente con nombre (~/.config/argonauta/perfiles/nombre), p. ej. para staging\n" +
    "  --url=siempre|cambio|nunca   URL junto al título (solo esta vez; Ctrl+Shift+L la cambia y la recuerda)\n" +
    "  --fg     quedarse en primer plano, con los mensajes en la terminal (por defecto se separa de ella)\n" +
    "  --cdp[=puerto]   abrir el puerto de depuración remota (CDP, por defecto 9222) para Playwright, Puppeteer…\n" +
    "  --reload ['url'] recargar las ventanas abiertas (solo las de ese origen, si se da); no abre ninguna\n" +
    "  --instalar …     instalar o actualizar extensiones de la Chrome Web Store; sin nombres, lista las instaladas\n" +
    "  --quitar …       quitar extensiones instaladas\n" +
    "  --escritorio     instalar el .desktop y el ícono (menú de aplicaciones y barra de tareas); `quitar` los quita\n" +
    "  --help   mostrar esta ayuda\n\natajos:\n" + KEYS.map(([k, d]) => `  ${k.padEnd(26)}${d}`).join('\n'))
  process.exit(0)
}
// Comandos que no abren ventanas (corren igual con bun/node o dentro de Electron, p. ej. en el AppImage)
const packaged = process.versions.electron && !process.defaultApp && !process.env.ELECTRON_RUN_AS_NODE
const cli = process.argv.slice(packaged ? 1 : 2).filter(a => !a.startsWith('-')) // argumentos que no son opciones
const CFG = () => require('path').join(process.env.XDG_CONFIG_HOME || require('path').join(require('os').homedir(), '.config'), 'argonauta')
const STORE = { react: 'fmkadmapgofadopljbjfkapdkoienihi', vue: 'nhdogjmejiglipccpnnnanhbledajbpd', redux: 'lmhkpmbekcpmknklioeibfkpmmfibljd' }
async function crx(id, dest) { // descarga una extensión de la Chrome Web Store y la desempaqueta (CRX = cabecera + zip), sin dependencias
  const fs = require('fs'), path = require('path'), zlib = require('zlib')
  const r = await fetch(`https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${process.versions.chrome || '140.0.0.0'}` +
    `&acceptformat=crx2,crx3&x=id%3D${id}%26uc`)
  if (!r.ok) throw new Error(`la Web Store respondió ${r.status}`)
  const b = Buffer.from(await r.arrayBuffer())
  if (b.toString('latin1', 0, 4) !== 'Cr24') throw new Error('no es una extensión (¿id equivocado?)')
  const zip = b.subarray(b.readUInt32LE(4) === 3 ? 12 + b.readUInt32LE(8) : 16 + b.readUInt32LE(8) + b.readUInt32LE(12))
  let e = zip.length - 22; while (e >= 0 && zip.readUInt32LE(e) !== 0x06054b50) e-- // fin del directorio central
  if (e < 0) throw new Error('zip dañado')
  const tmp = dest + '.nueva'; fs.rmSync(tmp, { recursive: true, force: true })
  for (let p = zip.readUInt32LE(e + 16), n = zip.readUInt16LE(e + 10); n--;) {
    const method = zip.readUInt16LE(p + 10), size = zip.readUInt32LE(p + 20), nl = zip.readUInt16LE(p + 28), off = zip.readUInt32LE(p + 42)
    const name = zip.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32)
    if (name.endsWith('/') || name.startsWith('_metadata/')) continue // Electron rechaza los nombres que empiezan con _ (salvo _locales)
    const f = path.resolve(tmp, name); if (!f.startsWith(path.resolve(tmp) + path.sep)) throw new Error(`ruta inválida en el zip: ${name}`)
    const start = off + 30 + zip.readUInt16LE(off + 26) + zip.readUInt16LE(off + 28), data = zip.subarray(start, start + size)
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, method === 8 ? zlib.inflateRawSync(data) : data)
  }
  const m = JSON.parse(fs.readFileSync(path.join(tmp, 'manifest.json'), 'utf8'))
  fs.rmSync(dest, { recursive: true, force: true }); fs.renameSync(tmp, dest)
  return m
}
const inst = process.argv.includes('--instalar') ? 'instalar' : process.argv.includes('--quitar') ? 'quitar' : ''
if (inst) (async () => { // argo --instalar react vue | argo --quitar react | argo --instalar (lista)
  const fs = require('fs'), path = require('path'), dir = path.join(CFG(), 'extensiones'); let bad = 0
  if (!cli.length) {
    const l = (() => { try { return fs.readdirSync(dir) } catch { return [] } })().map(d => {
      try { const m = JSON.parse(fs.readFileSync(path.join(dir, d, 'manifest.json'), 'utf8')); return `  ${d.padEnd(12)}${m.name} ${m.version}` } catch { return '' }
    }).filter(Boolean)
    console.log((l.length ? `instaladas (${dir}):\n${l.join('\n')}` : 'no hay extensiones instaladas') +
      `\n\nconocidas: ${Object.keys(STORE).join(', ')}; o el id de la Chrome Web Store (32 letras)`)
  }
  for (const n of cli) {
    const id = STORE[n] || (/^[a-p]{32}$/.test(n) && n), dest = path.join(dir, n)
    try {
      if (inst === 'quitar') { if (!fs.existsSync(dest)) throw new Error('no está instalada'); fs.rmSync(dest, { recursive: true, force: true }); console.log(`${n}: quitada`); continue }
      if (!id) throw new Error(`no la conozco: usa ${Object.keys(STORE).join(', ')} o el id de la Chrome Web Store`)
      fs.mkdirSync(dir, { recursive: true }); const m = await crx(id, dest); console.log(`${n}: ${m.name} ${m.version}`)
    } catch (e) { bad++; console.error(`${n}: ${e.message}`) }
  }
  if (cli.length && bad < cli.length) console.log('Reinicia argonauta para que se apliquen los cambios.')
  process.exit(bad ? 1 : 0)
})()
else if (process.argv.includes('--escritorio')) { // .desktop e ícono en ~/.local/share, para el menú y la barra de tareas
  const fs = require('fs'), path = require('path'), os = require('os'), data = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share')
  const desk = path.join(data, 'applications', 'argonauta.desktop'), icons = path.join(data, 'icons', 'hicolor')
  const png = path.join(icons, '512x512', 'apps', 'argonauta.png'), svg = path.join(icons, 'scalable', 'apps', 'argonauta.svg')
  if (cli[0] === 'quitar') { for (const f of [desk, png, svg]) fs.rmSync(f, { force: true }); console.log('argo: quitados el .desktop y el ícono') }
  else {
    const q = s => `"${s}"`, exec = process.env.APPIMAGE ? q(process.env.APPIMAGE) : packaged ? q(process.execPath) : `${q(process.execPath)} ${q(__filename)}`
    for (const f of [desk, png, svg]) fs.mkdirSync(path.dirname(f), { recursive: true })
    fs.copyFileSync(path.join(__dirname, 'build', 'icon.png'), png); fs.copyFileSync(path.join(__dirname, 'build', 'icon.svg'), svg)
    fs.writeFileSync(desk, '[Desktop Entry]\nType=Application\nName=argonauta\nGenericName=Navegador web\nComment=Navegador minimalista para desarrollo\n' +
      `Exec=${exec} %u\nIcon=argonauta\nTerminal=false\nCategories=Development;\nKeywords=browser;web;localhost;navegador;\nStartupWMClass=argonauta\n`)
    for (const [c, ...a] of [['update-desktop-database', path.dirname(desk)], ['gtk-update-icon-cache', '-q', '-t', icons]])
      try { require('child_process').execFileSync(c, a, { stdio: 'ignore' }) } catch {} // si no están, no pasa nada
    console.log(`argo: instalados ${desk.replace(os.homedir(), '~')} y el ícono: argonauta aparece en el menú de aplicaciones`)
  }
  process.exit(0)
}
else if (process.argv.includes('--reload')) { // `argo --reload [url]`: se lo pide al argonauta dueño del perfil de localhost, por su socket
  const path = require('path'), u = cli[0] || '', r = []
  const c = require('net').connect(path.join(CFG(), 'localhost', 'argonauta.sock'), () => c.end(`arg:reload ${u}\n`))
  c.on('data', b => r.push(b)).on('error', () => { console.error('argo: no hay un argonauta abierto con el perfil de localhost'); process.exit(1) })
    .on('close', err => { if (err) return; const n = parseInt(Buffer.concat(r)) || 0
      console.log(`argo: ${n || 'ninguna'} ventana${n === 1 ? '' : 's'} recargada${n === 1 ? '' : 's'}`); process.exit(n ? 0 : 1) })
} else if (!process.versions.electron) { // lanzado como `argonauta`/`argo` desde bun/node: delega en electron
  const fg = process.argv.includes('--fg'), args = [__dirname, ...process.argv.slice(2)]
  const p = require('child_process').spawn(require('electron'), args, fg ? { stdio: 'inherit' } : { stdio: 'ignore', detached: true })
  if (fg) { for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s)); p.on('exit', c => process.exit(c ?? 0)) }
  else p.unref() // separado de la terminal: el prompt vuelve al instante y cerrarla no cierra el navegador
} else argonauta()

function argonauta() {
const { app, BaseWindow, WebContentsView, Menu, session, clipboard, ClipboardItem, nativeTheme, screen, shell } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net')

// Perfil temporal (todo menos localhost): userData y las sesiones de las páginas en /tmp/argonauta-<pid>, que se borra al salir.
const T = os.tmpdir(), tmp = path.join(T, `argonauta-${process.pid}`)
const rm = d => { try { fs.rmSync(d, { recursive: true, force: true }) } catch {} }
const alive = pid => { try { return process.kill(pid, 0) } catch (e) { return e.code === 'EPERM' } }
for (const d of fs.readdirSync(T)) if (/^argonauta-\d+$/.test(d) && !alive(+d.slice(10))) rm(path.join(T, d)) // restos de cierres bruscos
fs.mkdirSync(tmp, { recursive: true }); app.setPath('userData', tmp)
process.on('exit', () => rm(tmp))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => app.quit())
Menu.setApplicationMenu(null)
const cdp = /^--cdp(?:=(\d+))?$/.exec(process.argv.find(a => a.startsWith('--cdp')) || '') // para Playwright, Puppeteer o un agente
if (cdp) { app.commandLine.appendSwitch('remote-debugging-port', cdp[1] || '9222'); console.log(`argonauta: CDP en http://127.0.0.1:${cdp[1] || 9222}`) }

const fix = u => /^[a-z][\w+.-]*:(\/\/|\D)/i.test(u) ? u
  : (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u) ? 'http://' : 'https://') + u
const arg = process.argv.slice(app.isPackaged ? 1 : 2).find(a => !a.startsWith('-'))
// Barra de título: se arrastra para mover; muestra el título de la web y los controles (avisan a main vía console.log).
const G = 32, TITLE = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;display:flex;align-items:center;' +
  'background:#1b1b1b;color:#bbb;font:13px system-ui;user-select:none;-webkit-app-region:drag}#t{flex:1;min-width:0;display:flex;' +
  'align-items:center;padding:0 12px;white-space:nowrap}#ti,#u{overflow:hidden;text-overflow:ellipsis}#ti{flex:0 1 auto;max-width:45%}' +
  '#s{color:#444;margin:0 4px 0 10px}#u{flex:0 1 auto;min-width:0;font:12px ui-monospace,"JetBrains Mono",monospace;color:#6b6b75;' +
  '-webkit-app-region:no-drag;cursor:text;padding:3px 6px;border-radius:5px}#u:hover{background:#262629}' +
  '#u b{all:unset;color:#ddd}#n{margin-left:10px;color:#e3c47d;font-size:12px;overflow:hidden;text-overflow:ellipsis}' +
  '#k{display:flex;gap:2px;margin-right:4px}#k i{font:normal 12px ui-monospace,monospace;color:#8ab4f8;-webkit-app-region:no-drag;' +
  'padding:3px 7px;border-radius:5px;white-space:nowrap}#k i[data-a]{cursor:pointer}#k i[data-a]:hover{background:#262629}' +
  '#k .err{color:#f28b82}#k .iso{color:#c58af9}#k .warn{color:#e3c47d}[hidden]{display:none!important}b{-webkit-app-region:no-drag;width:46px;height:100%;' +
  'display:grid;place-items:center}b:hover{background:#333}b:last-child:hover{background:#c42b1c;color:#fff}</style>' +
  '<div id=t><span id=ti>argonauta</span><span id=s hidden>|</span><span id=u hidden title="Clic para editar (Ctrl+L)"></span><span id=n hidden></span></div><span id=k></span>' +
  [['exts', 'M1 2.5h2.5v-.3a1.2 1.2 0 0 1 2.4 0v.3H8.5V5h.3a1.2 1.2 0 0 1 0 2.4h-.3v2.1H1z', 'Extensiones (Ctrl+Shift+K)'],
  ['creds', 'M1 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4.4 5.6L9 1M7 3l1.3 1.3M8 2l1 1', 'Credenciales (Ctrl+Shift+U)'],
  ['min', 'M1 5h8'], ['max', 'M1.5 1.5h7v7h-7z'], ['close', 'M1 1l8 8M9 1l-8 8']].map(([a, d, t = '']) =>
  `<b title="${t}" onclick="console.log('arg:${a}')"><svg width=10 height=10 fill=none stroke=currentColor><path d="${d}"/></svg></b>`).join('') +
  // state(): título, URL, modo y chips [texto, clase, acción, ayuda]; "título | url". Con "cambio", la URL se ve 3 s cada vez que cambia.
  // note(): aviso de 3 s junto a la URL (tamaño de la ventana, captura guardada…).
  '<script>let flash = false, tm, nt, last; const esc = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);' +
  'function state(o) { last = o; ti.textContent = o.title; ti.title = o.title;' +
  ' const [, p = "", h, r] = /^([a-z][\\w+.-]*:\\/\\/)?([^\\/?#]*)([\\s\\S]*)$/i.exec(o.url); u.innerHTML = esc(p) + "<b>" + esc(h) + "</b>" + esc(r);' +
  ' if (o.changed && o.mode === "cambio") { flash = true; clearTimeout(tm); tm = setTimeout(() => { flash = false; state({ ...last, changed: false }) }, 3000) }' +
  ' if (o.mode !== "cambio") flash = false; const show = !!o.url && (o.mode === "siempre" || flash); s.hidden = u.hidden = !show;' +
  ' k.replaceChildren(...o.chips.map(([t, c, a, tip]) => { const e = document.createElement("i"); e.textContent = t; e.className = c; e.title = tip;' +
  '  if (a) e.dataset.a = a, e.onclick = () => console.log("arg:chip:" + a); return e })) }' +
  'function note(m) { n.textContent = m; n.hidden = false; clearTimeout(nt); nt = setTimeout(() => n.hidden = true, 3000) }' +
  'u.onclick = () => console.log("arg:bar")</script>')
const HELP = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;display:grid;place-items:center;' +
  'background:#000b;color:#ccc;font:14px system-ui}table{background:#1b1b1b;padding:16px 20px;border-radius:8px;border-spacing:18px 5px}' +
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
  '#i::selection{background:#5b8def55}#i::placeholder{color:#55555c}#l{box-sizing:border-box;width:min(760px,calc(100% - 48px));' +
  'margin:8px auto 0;padding:4px;background:#1c1c1f;border:1px solid #3a3a40;border-radius:12px;box-shadow:0 16px 40px #000a}' +
  '.h{padding:6px 12px 4px;color:#666;font:12px system-ui}.p{display:flex;gap:14px;padding:7px 12px;border-radius:8px;cursor:default;' +
  'font:13px ui-monospace,"JetBrains Mono",monospace;color:#fff}.p b{font-weight:400;flex:none}.p span{color:#777;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.p.s{background:#2b4f80}.p.s span{color:#cde}' +
  '[hidden]{display:none!important}</style>' +
  '<div id=c><div id=m></div><input id=i spellcheck=false placeholder="Escribe una URL o un host…"></div><div id=l hidden></div><script>' +
  'const esc = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);' +
  'function paint() { const [, p = "", h, r] = /^([a-z][\\w+.-]*:\\/\\/)?([^\\/?#]*)([\\s\\S]*)$/i.exec(i.value);' +
  ' m.innerHTML = esc(p) + (h ? "<b>" + esc(h) + "</b>" : "") + esc(r) }' +
  // Historial de localhost (lo manda main): aparece al escribir (en una ventana en blanco, también antes); las flechas ponen la URL en la barra, Shift+Supr la borra.
  'let all = [], shown = [], sel = -1, typed = false; const el = (t, c, x = "") => Object.assign(document.createElement(t), { className: c, textContent: x });' +
  'let start = false; function recent(list, blank) { all = list; start = blank; typed = false; sel = -1; show() }' + // en blanco: lo último, sin escribir
  'function show() { const q = i.value.trim().toLowerCase();' +
  ' shown = typed && q ? all.filter(x => (x.u + " " + x.t).toLowerCase().includes(q)).slice(0, 8) : start && !q ? all.slice(0, 8) : [];' +
  ' l.hidden = !shown.length; l.replaceChildren(el("div", "h", "Historial de localhost · Shift+Supr borra"), ...shown.map((x, j) => {' +
  '  const d = el("div", "p" + (j === sel ? " s" : "")); d.append(el("b", "", x.u.replace(/^https?:\\/\\//, "")), el("span", "", x.t));' +
  '  d.onmousedown = e => { e.preventDefault(); i.value = x.u; console.log("arg:go") }; return d })) }' +
  'i.oninput = () => { typed = true; sel = -1; paint(); show() };' +
  'i.onkeydown = e => { const n = shown.length; if (!n) return;' +
  ' if (e.key === "Delete" && e.shiftKey && sel >= 0) { const [x] = shown.splice(sel, 1); all = all.filter(y => y !== x);' +
  '  console.log("arg:forget:" + JSON.stringify(x.u)); sel = Math.min(sel, shown.length - 1); show() }' +
  ' else if (e.key === "ArrowDown" || e.key === "ArrowUp") { sel = e.key === "ArrowDown" ? (sel + 1) % n : sel <= 0 ? n - 1 : sel - 1; i.value = shown[sel].u; paint(); show() }' +
  ' else return; e.preventDefault() };' +
  '(function f() { m.scrollLeft = i.scrollLeft; requestAnimationFrame(f) })();' +
  'onmousedown = e => { if (!c.contains(e.target) && !l.contains(e.target)) console.log("arg:bar") }</script>')
// Buscar en la página (Ctrl+F): tarjeta arriba a la derecha; la vista ocupa solo ese rincón, así la página sigue usable.
const CARD = 'background:#1c1c1f;border:1px solid #3a3a40;border-radius:10px;box-shadow:0 12px 32px #000a;'
const FIND = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;overflow:hidden;background:#0000}' +
  `#c{display:flex;align-items:center;gap:8px;box-sizing:border-box;height:42px;margin:8px 12px;padding:0 12px;${CARD}}` +
  '#i{all:unset;flex:1;min-width:0;color:#eee;font:13px ui-monospace,"JetBrains Mono",monospace}#i::placeholder{color:#55555c}' +
  '#n{color:#888;font:12px system-ui;white-space:nowrap}#n.no{color:#e8a33d}</style>' +
  '<div id=c><input id=i spellcheck=false placeholder="Buscar en la página"><span id=n></span></div><script>' +
  'i.oninput = () => console.log("arg:find:" + JSON.stringify(i.value));' +
  'function count(a, m) { n.textContent = !i.value ? "" : m ? a + "/" + m : "Sin resultados"; n.className = i.value && !m ? "no" : "" }</script>')
// Autenticación HTTP (401 con WWW-Authenticate, o un proxy): Electron la cancela si nadie responde al evento login.
const AUTH = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;display:grid;place-items:center;' +
  `background:#000b;color:#aaa;font:13px system-ui}#c{width:min(380px,calc(100% - 48px));padding:18px 20px;${CARD}}` +
  'h1{margin:0 0 4px;font-size:15px;font-weight:600;color:#fff}p{margin:0 0 14px;word-break:break-all}input{all:unset;display:block;' +
  'box-sizing:border-box;width:100%;margin:6px 0;background:#141416;border:1px solid #2f2f35;border-radius:6px;padding:7px 9px;' +
  'color:#eee;font:13px ui-monospace,monospace}input:focus{border-color:#5b8def}small{display:block;margin-top:10px;color:#666}</style>' +
  '<div id=c><h1>Autenticación</h1><p id=w></p><input id=u placeholder=usuario spellcheck=false>' +
  '<input id=k type=password placeholder=clave><small>Enter entra · Esc cancela</small></div><script>' +
  'function ask(where) { w.textContent = where; u.value = k.value = ""; u.focus() }' +
  'onkeydown = e => { if (e.key === "Enter") console.log("arg:auth:" + JSON.stringify([u.value, k.value])) }</script>')

// Página de error propia (Electron, a diferencia de Chrome, deja la vista en blanco). Ctrl+R reintenta la URL original.
const esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const WHY = { [-105]: 'Ese host no existe. Revisa que esté bien escrito.', [-102]: 'Nadie responde en esa dirección. ¿Está levantado el servidor?',
  [-106]: 'No hay conexión a internet.', [-118]: 'El servidor tardó demasiado en responder.', [-100]: 'El servidor cerró la conexión.',
  [-101]: 'Se cortó la conexión.', [-109]: 'No se puede llegar a esa dirección.' }
const errorPage = (u, h1, why, detail) => 'data:text/html;charset=utf-8,' + encodeURIComponent(`<title>${esc(h1)}</title><style>` +
  'body{margin:0;height:100vh;display:grid;place-items:center;background:#161618;color:#aaa;font:15px system-ui}main{max-width:640px;padding:24px}' +
  'h1{margin:0 0 12px;color:#fff;font-size:22px;font-weight:600}.u{font:14px ui-monospace,monospace;color:#8ab4f8;word-break:break-all}' +
  'code{color:#777;font-size:13px}kbd{font:12px ui-monospace,monospace;color:#ddd;background:#2a2a2e;border:1px solid #3a3a40;' +
  `border-radius:4px;padding:2px 6px}</style><main><h1>${esc(h1)}</h1><p class=u>${esc(u)}</p>` +
  `<p>${esc(why)}</p><p><code>${esc(detail)}</code></p><p><kbd>Ctrl+R</kbd> reintentar &nbsp; <kbd>Ctrl+L</kbd> cambiar la URL</p></main>`)
const why = code => WHY[code] || (code <= -200 && code > -300 ? 'El certificado del sitio no es válido.' : 'Falló la carga.')
process.removeAllListeners('warning') // se calla solo "Failed to load URL" (ya se ve la página de error); el resto se muestra
process.on('warning', w => /Failed to load URL/.test(w.message) || w.name === 'ExtensionLoadWarning' || console.warn(`${w.name}: ${w.message}`))

// Perfiles persistentes: el de localhost (~/.config/argonauta/localhost, no hay que loguearse cada vez; --temp lo desactiva)
// y los que tienen nombre (--perfil=staging, en ~/.config/argonauta/perfiles/staging). Cada uno lo usa un solo proceso, su
// dueño (pid en argonauta.pid), que escucha en argonauta.sock: otra instancia le pasa la URL y sale, y el dueño abre la ventana.
// Si una ventana en blanco navega a localhost con otro dueño, va en temporal.
const LOCAL = path.join(app.getPath('appData'), 'argonauta', 'localhost')
const PERFILES = path.join(app.getPath('appData'), 'argonauta', 'perfiles')
const local = u => /^https?:\/\/(localhost|127(\.\d+){3}|0\.0\.0\.0|\[::1\])(:\d+)?([/?#]|$)/i.test(u)
const persist = u => !process.argv.includes('--temp') && local(u)
const ours = pid => { try { return /electron|argonauta/i.test(fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8')) } catch { return false } }
const holder = (d = LOCAL) => { let p = 0; try { p = +fs.readFileSync(path.join(d, 'argonauta.pid'), 'utf8') } catch {} return p && p !== process.pid && ours(p) ? p : 0 }
const owned = new Map() // directorio de perfil -> si este proceso es su dueño
const claim = (d, onUrl) => { // se adueña del perfil si nadie lo tiene (un lock huérfano o un pid reutilizado no cuentan)
  if (owned.has(d)) return owned.get(d)
  fs.mkdirSync(d, { recursive: true }); const mine = !holder(d); owned.set(d, mine)
  if (!mine) return false
  const lock = path.join(d, 'argonauta.pid'), sock = path.join(d, 'argonauta.sock')
  fs.writeFileSync(lock, String(process.pid)); rm(sock); process.on('exit', () => { rm(lock); rm(sock) })
  net.createServer({ allowHalfOpen: true }, c => { let m = ''; c.on('data', b => m += b).on('end', () => { // una URL, o arg:reload [url]
    m = m.split('\n')[0].trim(); const r = /^arg:reload ?(.*)$/.exec(m)
    if (r) return c.end(String(reloadAll(r[1].trim())))
    c.end(); if (m) onUrl(fix(m))
  }) }).on('error', e => console.error(`argonauta: ${e.message}`)).listen(sock)
  return true
}
let localSes = null // la sesión persistente de localhost, si este proceso es el dueño
// Historial de localhost: solo con el perfil persistente, en ~/.config/argonauta/localhost/historial.json ([{ u, t }], lo último primero).
const HIST = path.join(LOCAL, 'historial.json')
let seen = null, histT = null
const visits = () => seen ??= (() => { try { const l = JSON.parse(fs.readFileSync(HIST, 'utf8')); return Array.isArray(l) ? l : [] } catch { return [] } })()
const saveVisits = () => { clearTimeout(histT); histT = null; try { fs.writeFileSync(HIST + '.tmp', JSON.stringify(seen)); fs.renameSync(HIST + '.tmp', HIST) } catch {} }
const later = () => { clearTimeout(histT); histT = setTimeout(saveVisits, 1000) }
process.on('exit', () => histT && saveVisits())
const remember = (u, t) => { // al navegar y al cambiar el título; sin #hash
  u = u.replace(/#.*$/, ''); const l = visits(), i = l.findIndex(x => x.u === u), x = i >= 0 ? l.splice(i, 1)[0] : { u, t: '' }
  if (t) x.t = t
  l.unshift(x); l.length = Math.min(l.length, 300); later()
}
const forget = u => { const l = visits(), i = l.findIndex(x => x.u === u); if (i >= 0) l.splice(i, 1), later() }
// Ajustes: ~/.config/argonauta/ajustes.json, sin interfaz (Ctrl+Shift+L). Por ahora solo cuándo ver la URL junto al título.
const PREFS = path.join(app.getPath('appData'), 'argonauta', 'ajustes.json'), MODES = ['siempre', 'cambio', 'nunca']
let prefs = {}; try { prefs = JSON.parse(fs.readFileSync(PREFS, 'utf8')) } catch {}
let urlMode = /^--url=(\w+)$/.exec(process.argv.find(a => a.startsWith('--url=')) || '')?.[1] // --url= vale solo para esta vez
if (!MODES.includes(urlMode)) urlMode = MODES.includes(prefs.url) ? prefs.url : 'siempre'
const wins = new Set() // una por ventana: { paint() repinta su barra de título, reload(origen) la recarga si coincide }
const savePrefs = patch => { // relee antes de escribir: otro proceso pudo cambiarlo
  try { prefs = JSON.parse(fs.readFileSync(PREFS, 'utf8')) } catch {}
  Object.assign(prefs, patch)
  try { fs.mkdirSync(path.dirname(PREFS), { recursive: true }); fs.writeFileSync(PREFS, JSON.stringify(prefs, null, 2) + '\n') } catch {}
}
const setUrlMode = m => { urlMode = m; savePrefs({ url: m }); for (const w of wins) w.paint(true) }
// Permisos: Electron aprueba todo por defecto. Localhost recibe todos (cámara, micrófono, ubicación, notificaciones…);
// los sitios externos, solo los inofensivos. Certificados: en localhost se aceptan los propios (mkcert, vite --https).
const SAFE = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock'])
const guarded = new WeakSet(), guard = s => { // permisos y extensiones, una vez por sesión
  if (guarded.has(s)) return s
  guarded.add(s); s.setPermissionCheckHandler((w, p, origin) => SAFE.has(p) || local(origin + '/'))
  s.setPermissionRequestHandler((w, p, cb, d) => cb(SAFE.has(p) || local(d.requestingUrl || '')))
  loadExts(s)
  return s
}
// Extensiones (argo --instalar react): las de ~/.config/argonauta/extensiones, en todas las sesiones. Las páginas esperan a que carguen.
const APP_ICON = path.join(__dirname, 'build', 'icon.png') // para X11; en Wayland el ícono sale del .desktop (argo --escritorio)
const EXTS = path.join(app.getPath('appData'), 'argonauta', 'extensiones'), loading = new WeakMap(), sessions = new Set()
const ready = s => loading.get(s) || Promise.resolve()
const wait = ms => new Promise(r => setTimeout(r, ms))
const off = () => new Set(prefs.extensiones?.desactivadas || []) // en ajustes.json, desde el gestor (Ctrl+Shift+K)
const extDirs = () => { try { return fs.readdirSync(EXTS).filter(d => fs.existsSync(path.join(EXTS, d, 'manifest.json'))) } catch { return [] } }
const loadExts = s => { sessions.add(s); const o = off(), names = extDirs().filter(d => !o.has(d)); if (names.length) loading.set(s, loadInto(s, names)) }
const loadInto = (s, names) => (async () => { // carga y espera a sus service workers (ver abajo)
    const before = new Set(Object.values(s.serviceWorkers.getAllRunning()).map(w => w.scope))
    for (const d of names) await s.extensions.loadExtension(path.join(EXTS, d), { allowFileAccess: true }).catch(e => console.error(`argonauta: extensión ${d}: ${e.message}`))
    // Sus service workers arrancan con la primera navegación de la sesión y recién ahí registran sus scripts (el hook de
    // React DevTools): una navegación de calentamiento, para que la primera página ya los tenga.
    const want = s.extensions.getAllExtensions().filter(e => e.manifest.background?.service_worker && names.includes(path.basename(e.path)))
      .map(e => e.url).filter(u => ![...before].some(x => x.startsWith(u)))
    if (!want.length) return
    const warm = new WebContentsView({ webPreferences: { session: s } }); await warm.webContents.loadURL('about:blank').catch(() => {})
    for (let i = 0; i < 60; i++) {
      const up = Object.values(s.serviceWorkers.getAllRunning()).map(w => w.scope)
      if (want.every(u => up.some(x => x.startsWith(u)))) break
      await wait(50)
    }
    warm.webContents.close(); await wait(100)
  })()
const unload = (s, d) => { for (const e of s.extensions.getAllExtensions()) if (path.resolve(e.path) === path.join(EXTS, d)) s.extensions.removeExtension(e.id) }
// Gestor de extensiones (Ctrl+Shift+K o la pieza de la barra): instalar, activar/desactivar, actualizar y quitar, en caliente.
const extInfo = d => { // nombre y versión del manifest (con __MSG_x__ resueltos desde _locales)
  const dir = path.join(EXTS, d), m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
  let msgs = {}; try { msgs = JSON.parse(fs.readFileSync(path.join(dir, '_locales', m.default_locale || 'en', 'messages.json'), 'utf8')) } catch {}
  const t = v => String(v ?? '').replace(/^__MSG_(\w+)__$/, (x, k) => Object.entries(msgs).find(([n]) => n.toLowerCase() === k.toLowerCase())?.[1].message ?? x)
  const id = STORE[d] || (/^[a-p]{32}$/.test(d) ? d : '')
  return { dir: d, name: t(m.name) || d, version: m.version || '', desc: t(m.description), on: !off().has(d), store: !!id }
}
const extList = () => extDirs().map(d => { try { return extInfo(d) } catch { return null } }).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name))
const extOp = async ({ op, dir, on }) => { // devuelve el mensaje para el gestor
  const all = [...sessions].filter(s => s.isPersistent())
  if (op === 'toggle') {
    const o = off(); on ? o.delete(dir) : o.add(dir); savePrefs({ extensiones: { ...prefs.extensiones, desactivadas: [...o] } })
    for (const s of all) on ? await loadInto(s, [dir]) : unload(s, dir)
    return `${extInfo(dir).name}: ${on ? 'activada' : 'desactivada'}. Se aplica al recargar la página; sus paneles, al reabrir las DevTools`
  }
  if (op === 'remove') {
    const n = extInfo(dir).name; for (const s of all) unload(s, dir)
    fs.rmSync(path.join(EXTS, dir), { recursive: true, force: true })
    const o = off(); if (o.delete(dir)) savePrefs({ extensiones: { ...prefs.extensiones, desactivadas: [...o] } })
    return `${n}: quitada`
  }
  const id = STORE[dir] || (/^[a-p]{32}$/.test(dir) && dir) // install / update
  if (!id) throw new Error(`no la conozco: usa ${Object.keys(STORE).join(', ')} o el id de la Chrome Web Store (32 letras)`)
  for (const s of all) unload(s, dir)
  fs.mkdirSync(EXTS, { recursive: true }); const m = await crx(id, path.join(EXTS, dir)), x = extInfo(dir)
  if (x.on) for (const s of all) await loadInto(s, [dir])
  return `${x.name} ${m.version}: ${op === 'update' ? 'actualizada' : 'instalada'}. Recarga la página y reabre las DevTools para verla`
}
const profileSes = name => { // --perfil=nombre: null si otro proceso es el dueño
  const d = path.join(PERFILES, name)
  return claim(d, u => open(u, u === 'about:blank', { perfil: name })) ? guard(session.fromPath(d)) : null
}
app.on('certificate-error', (e, w, u, err, cert, cb) => { if (local(u)) e.preventDefault(), cb(true); else cb(false) })
const sessionFor = u => guard(profile(u))
// Sesión temporal (sitios externos): en disco dentro de /tmp/argonauta-<pid>, que se borra al salir; en disco y no en
// memoria porque Electron no carga extensiones en sesiones en memoria.
const temp = (name = 'sesion') => session.fromPath(path.join(tmp, name))
const profile = u => {
  if (!persist(u)) return temp()
  const first = !owned.has(LOCAL), mine = claim(LOCAL, u => open(u, u === 'about:blank')) // en blanco: con la barra lista
  if (first && !mine) console.error('argonauta: el perfil de localhost está en uso por otro proceso; esta sesión es temporal')
  return mine ? (localSes = session.fromPath(LOCAL)) : temp()
}

// Usuarios de prueba: ~/.config/argonauta/usuarios.json, { "host:puerto": [{ nombre, usuario, clave }] }, editado a mano.
// En un login se ofrece un desplegable; la página solo recibe nombre y usuario, y la clave se escribe al elegir.
// Mocks de API: ~/.config/argonauta/mocks.json, { "host:puerto": [{ ruta, metodo, estado, json | texto, encabezados, retraso, activo }] }.
// Se relee en cada navegación; las peticiones que coinciden se responden por CDP (Fetch) sin llegar al servidor.
const MOCKS = path.join(app.getPath('appData'), 'argonauta', 'mocks.json')
const mocksFor = u => {
  if (!/^https?:/.test(u)) return []
  let all = {}; try { all = JSON.parse(fs.readFileSync(MOCKS, 'utf8')) } catch (e) { if (e.code !== 'ENOENT') console.error(`argonauta: ${MOCKS}: ${e.message}`) }
  const { host, hostname, origin } = new URL(u), l = all?.[host] || all?.[hostname]
  return (Array.isArray(l) ? l : []).filter(r => r && typeof r.ruta === 'string' && r.activo !== false)
    .map(r => ({ ...r, url: /^[a-z]+:\/\//i.test(r.ruta) ? r.ruta : origin + (r.ruta.startsWith('/') ? '' : '/') + r.ruta }))
}
const reEsc = s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
const mockHit = (r, url, method) => (!r.metodo || method === 'OPTIONS' || String(r.metodo).toUpperCase() === method) && // * = cualquier cosa
  new RegExp('^' + r.url.split('*').map(reEsc).join('.*') + (r.url.includes('?') ? '$' : '([?#].*)?$')).test(url)
const mockPattern = r => r.url.replace(/\*[\s\S]*$/, '').replace(/[?\\]/g, '\\$&') + '*' // patrón amplio para Fetch.enable
const USERS = path.join(app.getPath('appData'), 'argonauta', 'usuarios.json')
let loose = false // usuarios.json legible por otros usuarios del sistema
const readUsers = () => { // { all } o { all: {}, err } si el archivo no es JSON válido (entonces no se sobrescribe)
  try { const all = JSON.parse(fs.readFileSync(USERS, 'utf8')); loose = !!(fs.statSync(USERS).mode & 0o077)
    return all && typeof all === 'object' && !Array.isArray(all) ? { all } : { all: {}, err: `${USERS}: no es un objeto` } }
  catch (e) { return e.code === 'ENOENT' ? { all: {} } : { all: {}, err: `${USERS}: ${e.message}` } }
}
const usersFor = u => {
  if (!/^https?:/.test(u)) return []
  const { all, err } = readUsers(); if (err) console.error(`argonauta: ${err}`)
  const { host, hostname } = new URL(u), l = all[host] || all[hostname]
  return Array.isArray(l) ? l : []
}
const saveUsers = all => { // escritura atómica y con permisos 600
  const tmp = USERS + '.tmp'; fs.mkdirSync(path.dirname(USERS), { recursive: true })
  fs.writeFileSync(tmp, JSON.stringify(all, null, 2) + '\n', { mode: 0o600 }); fs.chmodSync(tmp, 0o600); fs.renameSync(tmp, USERS); loose = false
}
// Manejador de credenciales (la llave de la barra de título, o Ctrl+Shift+U): edita usuarios.json y se guarda solo.
const ICON = { eye: 'M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5zM8 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', del: 'M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4' }
const CREDS = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;display:grid;place-items:center;' +
  'background:#000b;color:#ccc;font:13px system-ui}#c{width:min(780px,calc(100% - 48px));max-height:calc(100% - 48px);display:flex;' +
  'flex-direction:column;background:#1c1c1f;border:1px solid #3a3a40;border-radius:12px;box-shadow:0 16px 40px #000a}' +
  'header,footer{display:flex;align-items:center;gap:10px;padding:12px 16px}header{border-bottom:1px solid #2a2a2e}' +
  'footer{border-top:1px solid #2a2a2e;color:#666;font-size:12px}h1{margin:0;flex:1;font-size:15px;font-weight:600;color:#fff}' +
  '#rows{overflow:auto;padding:10px 16px 14px}.r{display:grid;grid-template-columns:1fr 1.4fr 1.2fr 30px 30px;gap:6px;margin:5px 0}' +
  '.hd{color:#777;font-size:12px;margin:0 0 2px}.hd span{padding-left:9px}input{all:unset;box-sizing:border-box;min-width:0;' +
  'background:#141416;border:1px solid #2f2f35;border-radius:6px;padding:6px 8px;color:#eee;font:13px ui-monospace,monospace}' +
  'input:focus{border-color:#5b8def}input::placeholder{color:#555}#host{width:240px}button{all:unset;cursor:pointer;color:#999;' +
  'border-radius:6px;display:grid;place-items:center;height:30px;min-width:30px}button:hover{background:#2a2a2e;color:#fff}' +
  'button.on{color:#8ab4f8}#add{color:#8ab4f8;padding:0 10px;margin-top:6px;height:28px}#add:disabled{opacity:.4}' +
  '.e{color:#777;padding:10px 0}#st{flex:1}.err{color:#e8a33d}.cf{grid-column:1/-1;display:flex;align-items:center;gap:6px;height:32px;' +
  'padding:0 4px 0 12px;background:#2a1b1b;border:1px solid #5a2c2c;border-radius:6px}.cf span{flex:1;color:#eee}.cf button{padding:0 12px;height:26px}' +
  '.cf .rm{background:#c42b1c;color:#fff}.cf .rm:hover{background:#d8402f}</style><div id=c><header><h1>Credenciales de prueba</h1>' +
  '<input id=host list=hl placeholder="host:puerto" spellcheck=false><datalist id=hl></datalist>' +
  '<button id=x title="Cerrar (Esc)"><svg width=10 height=10 fill=none stroke=currentColor><path d="M1 1l8 8M9 1l-8 8"/></svg></button>' +
  '</header><div id=rows></div><footer><span id=st></span><span>Se guarda solo · texto plano: solo para pruebas</span></footer></div><script>' +
  `const ICON = ${JSON.stringify(ICON)}, svg = d => '<svg width=14 height=14 viewBox="0 0 16 16" fill=none stroke=currentColor stroke-width=1.4><path d="' + d + '"/></svg>';` +
  'let all = {}, locked = false, file = "", t; const el = (k, p) => Object.assign(document.createElement(k), p);' +
  'function load(data, cur, path, err) { all = data; locked = !!err; file = path; host.value = cur || Object.keys(all)[0] || "";' +
  ' status(err || path, !!err); hl.replaceChildren(...Object.keys(all).map(h => el("option", { value: h }))); render() }' +
  'const status = (m, bad) => { st.textContent = m; st.className = bad ? "err" : "" };' +
  'const save = () => { if (locked) return; clearTimeout(t); t = setTimeout(() => { for (const h in all) if (!all[h].length) delete all[h];' +
  ' console.log("arg:creds:" + JSON.stringify(all)); status("Guardado en " + file) }, 300) };' +
  'function render() { const h = host.value.trim(), list = Array.isArray(all[h]) ? all[h] : [];' +
  ' const hd = el("div", { className: "r hd", innerHTML: "<span>Nombre</span><span>Usuario</span><span>Clave</span>" });' +
  ' const add = el("button", { id: "add", textContent: "+ Agregar usuario", disabled: !h || locked, onclick() {' +
  '  (all[h] = list).push({ nombre: "", usuario: "", clave: "" }); render(); rows.querySelector(".r:last-of-type input").focus() } });' +
  ' rows.replaceChildren(hd, ...(list.length ? list.map(row) : [el("div", { className: "e", textContent: h ? "Sin usuarios para " + h : "Escribe un host" })]), add) }' +
  'function row(u, i, list) { const r = el("div", { className: "r" }), f = (k, ph, type = "text") => el("input", { value: u[k] ?? "",' +
  ' placeholder: ph, type, spellcheck: false, disabled: locked, oninput() { u[k] = this.value; save() } });' +
  ' const pw = f("clave", "clave", "password"), eye = el("button", { title: "Ver la clave", innerHTML: svg(ICON.eye),' +
  '  onclick() { pw.type = pw.type === "password" ? "text" : "password"; this.classList.toggle("on") } });' +
  ' const drop = () => { list.splice(i, 1); save(); render() };' + // pide confirmación salvo si la fila está vacía
  ' const del = el("button", { title: "Borrar", innerHTML: svg(ICON.del), onclick() { if (locked) return;' +
  '  if (!u.nombre && !u.usuario && !u.clave) return drop();' +
  '  const who = u.nombre || u.usuario || "este usuario", no = el("button", { textContent: "Cancelar", onclick: render });' +
  '  const q = el("span", { textContent: "¿Borrar a " + who + (u.usuario && u.usuario !== who ? " (" + u.usuario + ")" : "") + "?" });' +
  '  r.replaceChildren(el("div", { className: "cf" })); r.firstChild.append(q, el("button", { className: "rm", textContent: "Borrar", onclick: drop }), no); no.focus() } });' +
  ' r.append(f("nombre", "Admin"), f("usuario", "admin@test.com"), pw, eye, del); return r }' +
  'host.oninput = render; x.onclick = () => console.log("arg:creds-close")</script>')

// Gestor de extensiones: lista con activar/desactivar, actualizar y quitar; arriba, instalar por nombre o id.
const EXTV = 'data:text/html;charset=utf-8,' + encodeURIComponent('<style>body{margin:0;height:100vh;display:grid;place-items:center;' +
  `background:#000b;color:#ccc;font:13px system-ui}#c{width:min(720px,calc(100% - 48px));max-height:calc(100% - 48px);display:flex;flex-direction:column;${CARD}}` +
  'header,footer{display:flex;align-items:center;gap:10px;padding:12px 16px}header{border-bottom:1px solid #2a2a2e}' +
  'footer{border-top:1px solid #2a2a2e;color:#777;font-size:12px;min-height:16px}h1{margin:0;flex:1;font-size:15px;font-weight:600;color:#fff}' +
  '#rows{overflow:auto;padding:6px 8px}.r{display:flex;align-items:center;gap:12px;padding:9px 8px;border-radius:8px}.r:hover{background:#222226}' +
  '.r.off .t{opacity:.45}.t{flex:1;min-width:0}.n{color:#fff}.n small{color:#777;margin-left:8px;font:12px ui-monospace,monospace}' +
  '.d{color:#888;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}' +
  'input{all:unset;box-sizing:border-box;width:220px;background:#141416;border:1px solid #2f2f35;border-radius:6px;padding:6px 8px;' +
  'color:#eee;font:13px ui-monospace,monospace}input:focus{border-color:#5b8def}input::placeholder{color:#555}' +
  'button{all:unset;cursor:pointer;color:#aaa;border-radius:6px;padding:0 10px;height:28px;display:grid;place-items:center}' +
  'button:hover{background:#2a2a2e;color:#fff}button:disabled{opacity:.4;pointer-events:none}.pri{color:#8ab4f8}#x{padding:0;width:30px}' +
  '.sw{position:relative;width:34px;height:20px;padding:0;border-radius:10px;background:#3a3a40}.sw::after{content:"";position:absolute;' +
  'left:3px;top:3px;width:14px;height:14px;border-radius:50%;background:#bbb;transition:left .12s}.sw.on{background:#2b4f80}' +
  '.sw.on::after{left:17px;background:#fff}.sw:hover{background:#4a4a52}.sw.on:hover{background:#355f99}' +
  '.rm{background:#c42b1c;color:#fff}.rm:hover{background:#d8402f}.e{color:#777;padding:14px 8px}.err{color:#e8a33d}</style>' +
  '<div id=c><header><h1>Extensiones</h1><input id=n list=k placeholder="react, vue, redux o id" spellcheck=false>' +
  '<datalist id=k><option value=react><option value=vue><option value=redux></datalist><button id=i class=pri>Instalar</button>' +
  '<button id=x title="Cerrar (Esc)"><svg width=10 height=10 fill=none stroke=currentColor><path d="M1 1l8 8M9 1l-8 8"/></svg></button>' +
  '</header><div id=rows></div><footer><span id=st></span></footer></div><script>' +
  'const el = (k, p) => Object.assign(document.createElement(k), p), ask = o => console.log("arg:ext:" + JSON.stringify(o));' +
  'let busy = false;' +
  'function render(list, msg, bad, b) { busy = b; i.disabled = busy; st.textContent = msg || "Se guardan en ~/.config/argonauta/extensiones";' +
  ' st.className = bad ? "err" : ""; rows.replaceChildren(...(list.length ? list.map(row) : [el("div", { className: "e",' +
  '  textContent: "No hay extensiones. Instala React, Vue o Redux DevTools escribiendo su nombre arriba." })])) }' +
  'function row(x) { const r = el("div", { className: "r" + (x.on ? "" : " off") }), t = el("div", { className: "t" });' +
  ' t.append(el("div", { className: "n", textContent: x.name }), el("div", { className: "d", textContent: x.desc }));' +
  ' t.firstChild.append(el("small", { textContent: x.version + " · " + x.dir }));' +
  ' const sw = el("button", { className: "sw" + (x.on ? " on" : ""), title: x.on ? "Desactivar" : "Activar", disabled: busy,' +
  '  onclick: () => ask({ op: "toggle", dir: x.dir, on: !x.on }) });' +
  ' const up = el("button", { textContent: "Actualizar", disabled: busy, hidden: !x.store, onclick: () => ask({ op: "update", dir: x.dir }) });' +
  ' const rm = el("button", { textContent: "Quitar", disabled: busy, onclick() { const no = el("button", { textContent: "Cancelar", onclick: () => r.replaceWith(row(x)) });' +
  '  r.replaceChildren(el("div", { className: "t", textContent: "¿Quitar " + x.name + "?" }), el("button", { className: "rm", textContent: "Quitar",' +
  '   onclick: () => ask({ op: "remove", dir: x.dir }) }), no); no.focus() } });' +
  ' r.append(t, up, rm, sw); return r }' +
  'const install = () => { const v = n.value.trim().toLowerCase(); if (v && !busy) ask({ op: "install", dir: v }), n.value = "" };' +
  'i.onclick = install; n.onkeydown = e => e.key === "Enter" && install(); x.onclick = () => console.log("arg:ext-close")</script>')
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

const reloadAll = f => { // argo --reload [url]: todas las ventanas, o solo las de ese origen; devuelve cuántas
  let o = ''; if (f) try { o = new URL(fix(f)).origin } catch { return 0 }
  let n = 0; for (const w of wins) if (w.reload(o)) n++
  return n
}
// Red simulada por CDP (webContents.debugger): session.enableNetworkEmulation no tiene efecto en Electron 45.
const NETS = [['', {}], ['3G lento', { latency: 400, downloadThroughput: 50000, uploadThroughput: 50000 }], ['sin conexión', { offline: true }]]
// Tamaños de la página (no de la ventana); los de móvil y tablet también simulan el toque y el user-agent de Android.
const SIZES = [[375, 812, 'móvil'], [768, 1024, 'tablet'], [1280, 800], [1440, 900]]
const DEVICES = { móvil: ['Pixel 8', true], tablet: ['Pixel Tablet', false] } // modelo, mobile (en el user-agent y en los client hints)
const lanIp = () => { // IPv4 de la red local (se prefieren las privadas; sin Docker, VPN ni puentes)
  const all = Object.entries(os.networkInterfaces()).filter(([n]) => !/^(lo|docker|br-|veth|virbr|tun|tap|wg)/.test(n))
    .flatMap(([, l]) => l).filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address)
  return all.find(a => /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a)) || all[0]
}
let isolated = 0 // para nombrar la sesión temporal de cada ventana aislada
const ZF = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500] // pasos de zoom, como Chrome
function open(url, ask, { iso: isolate, perfil } = {}) { // una ventana = una página; Ctrl+N abre otra en blanco, Ctrl+Shift+N una aislada
  const iso = isolate && guard(temp(`aislada-${++isolated}`)) // propia de esta ventana, en el directorio temporal
  const own = perfil && profileSes(perfil) // --perfil=nombre (null si otro proceso lo tiene: entonces, lo de siempre)
  if (perfil && !own) console.error(`argonauta: el perfil ${perfil} está en uso por otro proceso; esta ventana no lo usa`)
  const v = prefs.ventana, ok = n => Number.isFinite(n) && n >= 200 // tamaño (y posición, en la primera ventana) de la última que se cerró
  const at = v && !wins.size && screen.getAllDisplays().some(({ workArea: a }) => v.x >= a.x && v.y >= a.y && v.x < a.x + a.width - 50 && v.y < a.y + a.height - 50)
  const win = new BaseWindow({ width: 1280, height: 800, ...(ok(v?.width) && ok(v?.height) && { width: v.width, height: v.height }),
    ...(at && { x: v.x, y: v.y }), icon: APP_ICON, frame: false, backgroundColor: '#666' }), mem = { session: session.fromPartition('vistas') } // las vistas internas, en memoria
  const [title, help, creds, exts, find, auth, bar] = [TITLE, HELP, CREDS, EXTV, FIND, AUTH, BAR].map(u => {
    const v = new WebContentsView({ webPreferences: mem }); win.contentView.addChildView(v); v.webContents.loadURL(u)
    if (u !== TITLE) v.setBackgroundColor('#0000'), v.setVisible(false)
    return v
  })

  let border = false, helping = false, crediting = false, page, wc, ses, failed = null // failed: URL que no cargó (se muestra la página de error)
  let f11 = false, htmlFull = false, full = false // pantalla completa (F11 o un video): sin barra de título ni borde
  const layout = () => {
    const { width: w, height: h } = win.getContentBounds(), b = border && !full ? 1 : 0, top = full ? 0 : G
    title.setVisible(!full); title.setBounds({ x: b, y: b, width: w - 2 * b, height: G })
    const r = { x: b, y: b + top, width: w - 2 * b, height: h - 2 * b - top }
    for (const v of [page, help, creds, exts, auth, bar]) v.setBounds(r)
    find.setBounds({ x: r.x + Math.max(0, r.width - 380), y: r.y, width: Math.min(380, r.width), height: 58 }) // solo el rincón
  }
  const fullscreen = () => { full = f11 || htmlFull; win.setFullScreen(full); layout() }
  const blank = () => /^(about:blank)?$/.test(wc.getURL())
  let pageTitle = 'argonauta', shownUrl = ''
  let errors = 0, lastErr = '', soon = null, netI = 0, device = '', status = 0, statusText = '' // device: '', 'móvil' o 'tablet'
  let mocks = [], mockBase = '', mockN = 0, noCors = false // reglas de mocks.json para esta página, respuestas falsas dadas; CORS desactivado
  const chips = () => { // [texto, clase, acción al hacer clic, ayuda]
    const c = [], z = Math.round(wc.getZoomFactor() * 100), t = nativeTheme.themeSource
    if (iso) c.push(['aislada', 'iso', '', 'Ventana aislada: su propia sesión en memoria (Ctrl+Shift+N)'])
    if (own) c.push([perfil, 'iso', '', `Perfil persistente «${perfil}» (${path.join(PERFILES, perfil).replace(os.homedir(), '~')})`])
    if (noCors) c.push(['sin CORS', 'err', 'cors', 'Política del mismo origen desactivada en esta ventana: clic para activarla (Ctrl+Shift+X)'])
    if (mocks.length) c.push([`mocks ${mocks.length}`, 'warn', 'mocks', `${mockN} respuesta${mockN === 1 ? '' : 's'} falsa${mockN === 1 ? '' : 's'} en esta página; clic abre mocks.json\n` +
      mocks.map(r => `${r.metodo ? String(r.metodo).toUpperCase() : '*'} ${r.ruta} → ${r.estado || 200}${r.retraso ? ` (${r.retraso} ms)` : ''}`).join('\n')])
    if (status >= 400) c.push([String(status), 'err', '', `El servidor respondió ${status} ${statusText}`.trim()])
    if (errors) c.push([`● ${errors}`, 'err', 'errs', `${errors} error${errors > 1 ? 'es' : ''} en la consola; clic abre las DevTools\n${lastErr}`])
    if (z !== 100) c.push([z + '%', '', 'zoom', 'Zoom: clic para volver al 100 % (Ctrl+0)'])
    if (device) c.push([device, 'warn', 'device', `Simula ${device === 'móvil' ? 'un móvil' : 'una tablet'}: toque y user-agent de Android ` +
      '(la página ve el user-agent al recargar). Clic para volver a escritorio'])
    if (netI) c.push([NETS[netI][0], 'warn', 'net', 'Red simulada en esta ventana: clic para quitarla (Ctrl+Shift+O)'])
    if (t !== 'system') c.push([t === 'dark' ? 'oscuro' : 'claro', '', 'theme', 'prefers-color-scheme forzado: clic para volver al del sistema (Ctrl+Shift+D)'])
    if (win.isAlwaysOnTop()) c.push(['encima', '', 'top', 'Siempre encima: clic para quitarlo (Ctrl+Shift+A)'])
    return c
  }
  const paintTitle = force => { // la URL que se muestra es la original si se ve la página de error
    const u = failed || (blank() ? '' : wc.getURL()), changed = force === true || u !== shownUrl; shownUrl = u
    const o = { title: pageTitle, url: u, mode: urlMode, changed: changed && !!u, chips: chips() }
    title.webContents.executeJavaScript(`state(${JSON.stringify(o)})`).catch(() => {})
  }
  const note = m => title.webContents.executeJavaScript(`note(${JSON.stringify(m)})`).catch(() => {})
  const paintAll = () => { for (const w of wins) w.paint() }
  const me = { paint: paintTitle, reload: o => { // argo --reload: o es un origen, o '' para todas
    const u = failed || wc.getURL()
    if ((blank() && !failed) || (o && u !== o && !u.startsWith(o + '/'))) return false
    failed ? nav(failed) : wc.reload(); return true
  } }
  wins.add(me)
  title.webContents.on('did-finish-load', () => paintTitle()) // por si la página navegó antes de que cargara la barra
  const zoom = d => { // d: +1, -1 o 0 (100 %)
    const z = Math.round(wc.getZoomFactor() * 100), f = d > 0 ? ZF.find(f => f > z) : d < 0 ? ZF.findLast(f => f < z) : 100
    if (f) wc.setZoomFactor(f / 100)
    paintTitle()
  }
  const hist = d => { // atrás/adelante, saltando la entrada del intento fallido (volvería a fallar y cortaría el historial)
    const h = wc.navigationHistory; let j = h.getActiveIndex() + d
    while (failed && h.getEntryAtIndex(j)?.url === failed) j += d
    if (j >= 0 && j < h.length()) h.goToIndex(j)
  }
  const errs = new Map() // página de error (data:) -> URL que falló, para volver a ella con atrás/adelante
  const showError = (u, h1, why, detail) => { const d = errorPage(u, h1, why, detail); failed = u; errs.set(d, u); wc.loadURL(d).catch(() => {}) }
  const hideBar = () => { bar.setVisible(false); wc.focus() }
  const toggleHelp = () => { helping = !helping; help.setVisible(helping); (helping ? help.webContents : wc).focus() }
  const toggleCreds = () => { // abre con el host de la página ya elegido
    crediting = !crediting; creds.setVisible(crediting)
    if (!crediting) return wc.focus()
    const { all, err } = readUsers(), u = wc.getURL(), h = /^https?:/.test(u) ? new URL(u).host : ''
    const short = USERS.replace(os.homedir(), '~'), why = err ? `${err.replace(USERS, short)}. Corrígelo a mano: así no se sobrescribe` : ''
    creds.webContents.executeJavaScript(`load(${[all, h, short, why].map(v => JSON.stringify(v))})`)
    creds.webContents.focus()
  }
  let exting = false
  const showExts = (msg = '', bad = false, busy = false) =>
    exts.webContents.executeJavaScript(`render(${JSON.stringify(extList())}, ${JSON.stringify(msg)}, ${bad}, ${busy})`).catch(() => {})
  const toggleExts = () => { exting = !exting; exts.setVisible(exting); if (!exting) return wc.focus(); showExts(); exts.webContents.focus() }
  const extDo = async o => { // una operación del gestor; mientras tanto, los botones quedan desactivados
    const name = o.dir; showExts({ install: `Instalando ${name}…`, update: `Actualizando ${name}…` }[o.op] || '', false, true)
    try { showExts(await extOp(o)) } catch (e) { showExts(`${name}: ${e.message}`, true) }
  }
  const showBar = () => { // historial de localhost para sugerir (con el perfil persistente o en una ventana en blanco)
    bar.setVisible(true); bar.webContents.focus()
    bar.webContents.executeJavaScript(`i.value=${JSON.stringify(failed || (blank() ? '' : wc.getURL()))};paint();i.focus();i.select();` +
      `recent(${JSON.stringify(ses === localSes || blank() ? visits() : [])}, ${blank() && !failed})`).catch(() => {})
  }
  const go = () => bar.webContents.executeJavaScript('i.value.trim()').then(u => { if (u) nav(u); hideBar() })
  let finding = false, findText = ''
  const showFind = () => { finding = true; find.setVisible(true); find.webContents.focus(); find.webContents.executeJavaScript('i.focus(); i.select()') }
  const hideFind = () => { finding = false; find.setVisible(false); wc.stopFindInPage('keepSelection'); wc.focus() }
  const search = (t, again, back) => { // again: siguiente/anterior de la misma búsqueda
    findText = t
    if (t) return wc.findInPage(t, { findNext: !again, forward: !back })
    wc.stopFindInPage('clearSelection'); find.webContents.executeJavaScript('count(0, 0)').catch(() => {})
  }
  let authCb = null // respuesta pendiente al evento login (autenticación HTTP)
  const askAuth = (cb, a) => {
    authCb?.(); authCb = cb; auth.setVisible(true); auth.webContents.focus()
    const where = `${a.isProxy ? 'El proxy ' : ''}${a.host}${a.port && a.port !== 80 && a.port !== 443 ? ':' + a.port : ''}` +
      ` pide usuario y clave${a.realm ? ` («${a.realm}»)` : ''}`
    auth.webContents.executeJavaScript(`ask(${JSON.stringify(where)})`).catch(() => {})
  }
  const endAuth = up => { const cb = authCb; authCb = null; auth.setVisible(false); wc.focus(); up ? cb?.(...up) : cb?.() } // sin datos, cancela
  const wipe = async () => { // Ctrl+Shift+Supr: datos de este origen y la caché HTTP de la sesión, y recarga
    const u = failed || wc.getURL(); if (!/^https?:/.test(u)) return note('Esta página no tiene datos de sitio')
    const { origin, host } = new URL(u)
    await ses.clearStorageData({ origin }); await ses.clearCache()
    note(`Datos de ${host} borrados`); failed ? nav(failed) : wc.reload()
  }
  const theme = to => { // prefers-color-scheme para todas las páginas: sistema → oscuro → claro
    const t = ['system', 'dark', 'light']; nativeTheme.themeSource = to || t[(t.indexOf(nativeTheme.themeSource) + 1) % 3]
    paintAll(); note({ system: 'Esquema de color del sistema', dark: 'prefers-color-scheme: dark', light: 'prefers-color-scheme: light' }[nativeTheme.themeSource])
  }
  let sizeI = -1
  const nextSize = () => { // la página queda del tamaño elegido; el aviso del tamaño lo da el evento resize
    sizeI = (sizeI + 1) % SIZES.length; const [w, h, d = ''] = SIZES[sizeI], b = border ? 2 : 0
    if (d !== device) setDevice(d)
    if (full) { f11 = htmlFull = false; fullscreen() }
    if (win.isMaximized()) win.unmaximize()
    win.setContentSize(w + b, h + G + b)
  }
  const shot = async () => { // Ctrl+Shift+S: lo visible de la página, al portapapeles y a ~/Imágenes/argonauta
    const img = await wc.capturePage(), png = img.toPNG() // Electron 45: el portapapeles es asíncrono, con ClipboardItem
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]).catch(() => {})
    const f = path.join(app.getPath('pictures'), 'argonauta', `argonauta-${new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '')}.png`)
    try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, png); note(`Captura copiada y guardada en ${f.replace(os.homedir(), '~')}`) }
    catch (e) { note(`Captura copiada; no se pudo guardar: ${e.message}`) }
  }
  const setMocks = u => { // al empezar cada navegación: las reglas de mocks.json para esa URL
    const l = mocksFor(u); mockN = 0; if (/^https?:/.test(u)) mockBase = new URL(u).origin
    if (JSON.stringify(l) !== JSON.stringify(mocks)) { mocks = l; emulate() }
    paintTitle()
  }
  const mock = (w, p) => { // Fetch.requestPaused: responde con la regla que coincide, o deja seguir la petición
    const q = p.request, r = mocks.find(x => mockHit(x, q.url, q.method)), send = (c, a) => w.debugger.sendCommand(c, { requestId: p.requestId, ...a }).catch(() => {})
    if (!r) return send('Fetch.continueRequest')
    const h = Object.fromEntries(Object.entries(q.headers).map(([k, v]) => [k.toLowerCase(), v]))
    const cors = { 'Access-Control-Allow-Origin': h.origin || mockBase, 'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS', 'Access-Control-Allow-Headers': h['access-control-request-headers'] || '*' }
    const json = r.json !== undefined, head = q.method === 'OPTIONS' ? cors // preflight de CORS
      : { 'Content-Type': json ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', ...cors, ...r.encabezados }
    const body = q.method === 'OPTIONS' ? '' : json ? JSON.stringify(r.json) : String(r.texto ?? '')
    setTimeout(() => send('Fetch.fulfillRequest', { responseCode: q.method === 'OPTIONS' ? 204 : +r.estado || 200, body: Buffer.from(body).toString('base64'),
      responseHeaders: Object.entries(head).map(([name, value]) => ({ name, value: String(value) })) }), q.method === 'OPTIONS' ? 0 : +r.retraso || 0)
    if (q.method !== 'OPTIONS') mockN++, soon ||= setTimeout(() => { soon = null; paintTitle() }, 150)
  }
  const cors = () => { // Ctrl+Shift+X: vuelve a crear la vista con webSecurity: false (solo en localhost) o al revés
    const u = failed || wc.getURL()
    if (!noCors && !local(u)) return note('Desactivar CORS solo se permite en páginas de localhost')
    noCors = !noCors; mount(u); nav(u); note(noCors ? 'CORS desactivado en esta ventana (solo mientras siga en localhost)' : 'CORS activado')
  }
  const emulate = async () => { // red simulada y móvil/tablet por CDP, en la página (también en la vista nueva que crea mount)
    const d = wc.debugger, on = netI || device || mocks.length, send = (c, p) => d.sendCommand(c, p)
    try {
      if (!on) return d.isAttached() && d.detach() // al soltar el debugger, Chromium quita todas las simulaciones
      if (!d.isAttached()) d.attach('1.3')
      if (mocks.length) await send('Fetch.enable', { patterns: [...new Set(mocks.map(mockPattern))].map(urlPattern => ({ urlPattern })) })
      else await send('Fetch.disable')
      await send('Network.enable')
      await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1, ...NETS[netI][1] })
      await send('Emulation.setTouchEmulationEnabled', { enabled: !!device, maxTouchPoints: 5 })
      await send('Emulation.setEmitTouchEventsForMouse', { enabled: !!device, configuration: 'mobile' })
      if (!device) return await send('Emulation.clearDeviceMetricsOverride'), await send('Emulation.setUserAgentOverride', { userAgent: '' })
      const [model, mobile] = DEVICES[device], v = process.versions.chrome
      await send('Emulation.setDeviceMetricsOverride', { width: 0, height: 0, deviceScaleFactor: 0, mobile: true }) // 0: el tamaño real
      await send('Emulation.setUserAgentOverride', {
        userAgent: `Mozilla/5.0 (Linux; Android 14; ${model}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v} ${mobile ? 'Mobile ' : ''}Safari/537.36`,
        userAgentMetadata: { brands: [{ brand: 'Chromium', version: v.split('.')[0] }], fullVersion: v, platform: 'Android',
          platformVersion: '14', architecture: '', model, mobile } })
    } catch (e) { note(`No se pudo simular: ${e.message}`) }
  }
  const setDevice = d => { device = d; emulate(); paintTitle() }
  const network = (n = (netI + 1) % NETS.length) => { // Ctrl+Shift+O: normal → 3G lento → sin conexión
    netI = n; emulate(); paintTitle(); note(n ? `Red simulada: ${NETS[n][0]}` : 'Red normal')
  }
  const lan = () => { // Ctrl+Shift+E: la URL de localhost con la IP de la red local, para abrirla en otro dispositivo
    const u = failed || wc.getURL(), ip = lanIp()
    if (!local(u)) return note('La URL de red es para páginas de localhost')
    if (!ip) return note('No hay una red local')
    const x = new URL(u); x.hostname = ip; clipboard.writeText(x.href).catch(() => {})
    let done = false; const c = net.connect({ host: ip, port: +x.port || (x.protocol === 'https:' ? 443 : 80), timeout: 500 })
    const say = up => { if (done) return; done = true; c.destroy()
      note(`Copiada: ${x.href}${up ? '' : ' · no responde en la red: ¿escucha solo en localhost? (p. ej. vite --host)'}`) }
    c.once('connect', () => say(true)).once('timeout', () => say(false)).once('error', () => say(false))
  }
  const top = () => { win.setAlwaysOnTop(!win.isAlwaysOnTop()); paintTitle(); note(win.isAlwaysOnTop() ? 'Siempre encima' : 'Ya no está siempre encima') }
  let pass = '' // Ctrl+B o Ctrl+U reenviado a un editor de la página: esa vez no es un atajo
  const editing = () => world('const a = document.activeElement; !!a && (a.isContentEditable || a.tagName === "IFRAME")')
  const keys = (e, i, inPage) => {
    if (i.type !== 'keyDown') return
    const c = i.control || i.meta, k = i.key.toLowerCase()
    if (inPage && c && k === pass) { pass = ''; return }
    if (i.key === 'F12' || (c && i.shift && k === 'i')) wc.isDevToolsOpened() ? wc.closeDevTools() : wc.openDevTools({ mode: 'detach' })
    else if (c && i.shift && k === 'n') blank() && !failed ? open('about:blank', true, { iso: true }) : open(failed || wc.getURL(), false, { iso: true })
    else if (c && i.shift && i.key === 'Delete') wipe()
    else if (c && i.shift && k === 'd') theme()
    else if (c && i.shift && k === 'm') nextSize()
    else if (c && i.shift && k === 's') shot()
    else if (c && i.shift && k === 'o') network()
    else if (c && i.shift && k === 'a') top()
    else if (c && i.shift && k === 'e') lan()
    else if (c && i.shift && k === 'x') cors()
    else if (c && i.shift && k === 'k') toggleExts()
    else if (i.alt && !c && (i.key === 'ArrowLeft' || i.key === 'ArrowRight')) hist(i.key === 'ArrowLeft' ? -1 : 1)
    else if (c && k === 'r') failed ? nav(failed) : i.shift ? wc.reloadIgnoringCache() : wc.reload()
    else if (c && !i.shift && (k === 'b' || k === 'u')) { // en un editor (contenteditable o iframe) son negrita y subrayado
      const act = () => k === 'b' ? (border = !border, layout()) : users(true)
      if (!inPage) act()
      else editing().then(ed => {
        if (!ed) return act()
        pass = k; setTimeout(() => pass = '', 300)
        for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: k.toUpperCase(), modifiers: ['control'] })
      })
    }
    else if (c && i.shift && k === 'l') setUrlMode(MODES[(MODES.indexOf(urlMode) + 1) % 3])
    else if (c && k === 'l') showBar()
    else if (c && k === 'f') showFind()
    else if (c && k === 'n') open('about:blank', true)
    else if (c && k === 'w') win.close()
    else if (c && k === 'u') toggleCreds() // Ctrl+Shift+U
    else if (c && (k === '=' || k === '+' || k === '-' || k === '0')) zoom(k === '0' ? 0 : k === '-' ? -1 : 1)
    else if (i.key === 'F11') { f11 = !f11; fullscreen() }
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
    if (page) { endAuth(); win.contentView.removeChildView(page); wc.close() }
    ses = iso || own || sessionFor(u); page = new WebContentsView({ webPreferences: { session: ses, webSecurity: !noCors } }); const w = wc = page.webContents
    win.contentView.addChildView(page, 1); page.setBackgroundColor(u === 'about:blank' ? '#161618' : '#fff')
    wc.on('before-input-event', (e, i) => keys(e, i, true)); if (netI || device || mocks.length) emulate()
    wc.debugger.on('message', (e, method, p) => method === 'Fetch.requestPaused' && mock(w, p))
    wc.on('did-start-navigation', (e, ...a) => { const url = e.url ?? a[0], same = e.isSameDocument ?? a[1], main = e.isMainFrame ?? a[2]
      if (main && !same && !url.startsWith('data:')) setMocks(url)
      if (main && !same) leave({ preventDefault() {} }, url) }) // atrás/adelante y las demás que no pasan por will-navigate: la vista se cierra igual
    const leave = (e, url, main = true) => { // sin CORS no se sale de localhost: al irse, se reactiva
      if (!noCors || !main || local(url) || url.startsWith('data:')) return
      e.preventDefault(); noCors = false; setImmediate(() => { mount(url); nav(url); note('CORS activado de nuevo: la página salió de localhost') })
    }
    wc.on('will-navigate', (e, ...a) => leave(e, e.url ?? a[0]))
    wc.on('will-redirect', (e, ...a) => leave(e, e.url ?? a[0], e.isMainFrame ?? a[2]))
    const keep = u => { // historial de localhost; sin <title>, Chromium da la URL como título
      const t = wc.getTitle(); if (ses === localSes && local(u)) remember(u, /^(https?:\/\/)?(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(t) ? '' : t)
    }
    wc.on('did-navigate', (e, u, code, text) => {
      const data = u.startsWith('data:'); failed = data ? errs.get(u) ?? failed : null; errors = 0
      status = data ? 0 : code; statusText = text || ''; keep(u); paintTitle()
    })
    wc.on('did-navigate-in-page', (e, u, main) => main && (keep(u), paintTitle())) // rutas de SPA (pushState) y #hash
    wc.on('did-fail-load', (e, code, desc, u, main) => { // -3 = navegación cancelada (no es un error real)
      if (main && code !== -3 && !u.startsWith('data:')) showError(u, 'No se pudo abrir la página', why(code), `${desc} (${code})`)
    })
    wc.on('render-process-gone', (e, d) => { // sin esto la ventana queda en blanco
      if (w !== wc || d.reason === 'clean-exit' || win.isDestroyed()) return
      showError(failed || w.getURL(), 'La página se cayó', d.reason === 'oom' ? 'El proceso de la página se quedó sin memoria.'
        : 'El proceso de la página terminó de golpe.', `render-process-gone: ${d.reason} (${d.exitCode})`)
    })
    wc.on('login', (e, d, a, cb) => { e.preventDefault(); askAuth(cb, a) })
    wc.on('zoom-changed', (e, d) => zoom(d === 'in' ? 1 : -1)) // Ctrl+rueda
    wc.on('found-in-page', (e, r) => r.matches !== undefined && find.webContents.executeJavaScript(`count(${r.activeMatchOrdinal | 0}, ${r.matches | 0})`).catch(() => {}))
    wc.on('did-finish-load', () => finding && findText && search(findText))
    wc.on('enter-html-full-screen', () => { htmlFull = true; fullscreen() })
    wc.on('leave-html-full-screen', () => { htmlFull = false; fullscreen() })
    wc.on('dom-ready', () => users(false))
    wc.on('console-message', (e, ...a) => { // arg:login:<i>[:s] = el usuario eligió (y :s, enviar el formulario)
      if ((e.level ?? a[0]) === 'error' || a[0] === 3) { // se cuentan en la barra; el repintado se agrupa
        errors++; lastErr = String(e.message ?? a[1]).slice(0, 300); soon ||= setTimeout(() => { soon = null; paintTitle() }, 150)
      }
      const m = /^arg:login:(\d+)(:s)?$/.exec(e.message ?? a[1]), x = m && usersFor(wc.getURL())[m[1]]
      if (x) world(`__arg.fill(${JSON.stringify(String(x.usuario ?? ''))}, ${JSON.stringify(String(x.clave ?? ''))}, ${!!m[2]})`)
    })
    // window.open con tamaño (popup de OAuth, pagos…) abre un popup de verdad, con window.opener; lo demás, en esta ventana
    wc.setWindowOpenHandler(({ url, disposition }) => disposition === 'new-window'
      ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#fff' } } : (nav(url), { action: 'deny' }))
    wc.on('did-create-window', p => win.once('closed', () => p.isDestroyed() || p.close()))
    wc.on('context-menu', (e, p) => menu(p))
    wc.on('page-title-updated', (e, t) => { win.setTitle(t); pageTitle = t; keep(wc.getURL()); paintTitle() })
    layout()
  }
  const menu = p => { // menú contextual mínimo: lo justo para editar, copiar e inspeccionar
    const f = p.editFlags, h = wc.navigationHistory, items = []
    if (p.isEditable) items.push({ label: 'Cortar', enabled: f.canCut, click: () => wc.cut() },
      { label: 'Copiar', enabled: f.canCopy, click: () => wc.copy() }, { label: 'Pegar', enabled: f.canPaste, click: () => wc.paste() },
      { label: 'Seleccionar todo', click: () => wc.selectAll() })
    else if (p.selectionText) items.push({ label: 'Copiar', click: () => wc.copy() })
    if (p.linkURL) items.push({ label: 'Copiar enlace', click: () => clipboard.writeText(p.linkURL).catch(() => {}) })
    if (p.mediaType === 'image') items.push({ label: 'Copiar imagen', click: () => wc.copyImageAt(p.x, p.y) },
      { label: 'Copiar dirección de la imagen', click: () => clipboard.writeText(p.srcURL).catch(() => {}) })
    if (!items.length) items.push({ label: 'Atrás', enabled: h.canGoBack(), click: () => hist(-1) },
      { label: 'Adelante', enabled: h.canGoForward(), click: () => hist(1) }, { label: 'Recargar', click: () => failed ? nav(failed) : wc.reload() })
    items.push({ type: 'separator' }, { label: 'Inspeccionar', click: () => {
      if (!wc.isDevToolsOpened()) wc.openDevTools({ mode: 'detach' })
      wc.inspectElement(p.x, p.y)
    } })
    Menu.buildFromTemplate(items).popup({ window: win })
  }
  const nav = u => { // desde una ventana en blanco, cambia de perfil si la URL lo pide (p. ej. localhost)
    u = fix(u); failed = null
    if (noCors && !local(u)) { noCors = false; mount(u); note('CORS activado de nuevo: la página salió de localhost') }
    else if (!iso && !own && blank() && sessionFor(u) !== ses) mount(u)
    const w = wc; page.setBackgroundColor('#fff')
    ready(ses).then(() => w.isDestroyed() || w.loadURL(u).catch(() => {})) // espera a las extensiones; un fallo de carga no es fatal
  }
  const onEsc = (v, close) => v.webContents.on('before-input-event', (e, i) => i.type === 'keyDown' && i.key === 'Escape' ? close() : keys(e, i))
  title.webContents.on('before-input-event', keys)
  onEsc(help, toggleHelp); onEsc(creds, toggleCreds); onEsc(exts, toggleExts); onEsc(auth, () => endAuth())
  find.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') hideFind()
    else if (i.key === 'Enter') search(findText, true, i.shift)
    else return keys(e, i)
    e.preventDefault()
  })
  const msg = (v, f) => v.webContents.on('console-message', (e, ...a) => f(e.message ?? a[1]))
  msg(creds, m => {
    if (m === 'arg:creds-close') return toggleCreds()
    if (!m.startsWith('arg:creds:')) return
    try { const all = JSON.parse(m.slice(10)); if (all && typeof all === 'object' && !Array.isArray(all)) saveUsers(all), users(false) }
    catch (err) { console.error(`argonauta: no se pudo guardar ${USERS}: ${err.message}`) }
  })
  msg(help, m => m === 'arg:help' && toggleHelp())
  msg(exts, m => { if (m === 'arg:ext-close') return toggleExts(); if (m.startsWith('arg:ext:')) try { extDo(JSON.parse(m.slice(8))) } catch {} })
  msg(bar, m => m === 'arg:bar' ? hideBar() : m === 'arg:go' ? go() : m.startsWith('arg:forget:') && forget(JSON.parse(m.slice(11))))
  msg(find, m => m.startsWith('arg:find:') && search(JSON.parse(m.slice(9))))
  msg(auth, m => { if (m.startsWith('arg:auth:')) try { endAuth(JSON.parse(m.slice(9))) } catch {} })
  const ctl = { bar: () => showBar(), creds: toggleCreds, exts: toggleExts, min: () => win.minimize(),
    max: () => win.isMaximized() ? win.unmaximize() : win.maximize(), close: () => win.close() }
  const chip = { cors, mocks: () => shell.openPath(MOCKS), device: () => setDevice(''), errs: () => wc.isDevToolsOpened() || wc.openDevTools({ mode: 'detach' }), zoom: () => zoom(0), net: () => network(0),
    theme: () => theme('system'), top }
  msg(title, m => { const r = /^arg:(chip:)?(\w+)$/.exec(m); if (r) (r[1] ? chip : ctl)[r[2]]?.(), /^(creds|exts|bar|errs)$/.test(r[2]) || wc.focus() })
  bar.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') hideBar()
    else if (i.key === 'Enter') go()
    else return keys(e, i)
  })
  win.on('resize', () => { layout(); const b = page.getBounds(); note(`${b.width} × ${b.height}${device ? ` · ${device}` : ''}`) }) // de la página
  win.on('close', () => { // se recuerdan el tamaño y la posición (no los de móvil/tablet)
    if (!device) savePrefs({ ventana: { ...(win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds()), maximized: win.isMaximized() } })
  })
  win.on('leave-full-screen', () => { if (full) { f11 = htmlFull = full = false; layout() } }) // salió por el gestor de ventanas
  win.on('app-command', (e, cmd) => cmd === 'browser-backward' ? hist(-1) : cmd === 'browser-forward' && hist(1)) // botones del ratón
  win.on('closed', () => { // BaseWindow no cierra sus vistas solo
    wins.delete(me); authCb?.(); authCb = null
    for (const v of [title, page, help, creds, exts, find, auth, bar]) v.webContents.close()
  })
  if (v?.maximized) win.maximize()
  mount(url); url === 'about:blank' ? wc.loadURL(url) : nav(url) // about:blank se carga igual: sin documento no llegan las teclas
  ask ? showBar() : wc.focus()
}
app.on('window-all-closed', () => app.quit())
app.whenReady().then(() => { // sin URL: ventana en blanco con la barra lista (y el historial de localhost)
  const perfil = /^--perfil=(.*)$/.exec(process.argv.find(a => a.startsWith('--perfil=')) || '')?.[1]
  if (perfil !== undefined && !/^[\w.-]+$/.test(perfil)) { console.error('argonauta: el nombre del perfil solo puede tener letras, números, ., _ y -'); return app.exit(2) }
  const u = arg ? fix(arg) : 'about:blank', mine = () => open(u, !arg, perfil ? { perfil } : {}), d = perfil ? path.join(PERFILES, perfil) : LOCAL
  // Al dueño del perfil: las del perfil con nombre, y las URLs de localhost y las ventanas en blanco (para que, al navegar, usen ese perfil)
  if (!(perfil || (arg ? persist(u) : !process.argv.includes('--temp'))) || !holder(d)) return mine()
  const c = net.connect(path.join(d, 'argonauta.sock'), () => c.end(u + '\n')) // si el dueño no responde, se abre aquí
  c.on('error', () => {}).on('close', err => err ? mine() : app.quit())
})
}
