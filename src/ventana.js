// Una ventana = una página. BaseWindow con varias WebContentsView: barra de título (32 px), página, ayuda (F1), credenciales,
// extensiones, buscar, autenticación y barra de URL flotante. Ctrl+N abre otra en blanco, Ctrl+Shift+N una aislada.
const { app, BaseWindow, WebContentsView, session, clipboard, ClipboardItem, nativeTheme, screen, shell } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net')
const { home, fix, local, lanIp, wins, abrir } = require('./comun')
const ajustes = require('./ajustes'), { MODES } = ajustes
const { TITLE, HELP, BAR, FIND, AUTH, CREDS, EXTV, errorPage, why } = require('./vistas')
const { PERFILES, guard, temp, sessionFor, isLocalSes, profileSes } = require('./perfiles')
const { visits, remember, forget } = require('./historial')
const { ready, extList, extOp } = require('./extensiones')
const { MOCKS, mocksFor, mockHit, fulfill } = require('./mocks')
const { USERS, readUsers, usersFor, saveUsers, loose } = require('./usuarios')
const { picker } = require('./selector')
const { BLOCKS, blocksFor } = require('./bloqueos')
const { NETS, SIZES, CPUS, REGIONS, active, emulate: cdp, fullShot } = require('./emulacion')
const { contextMenu } = require('./menu')

const G = 32 // alto de la barra de título
const APP_ICON = path.join(__dirname, '..', 'build', 'icon.png') // para X11; en Wayland el ícono sale del .desktop (argo --escritorio)
// En Wayland una aplicación no puede ponerse encima de las demás (isAlwaysOnTop() dice que sí, pero no pasa nada)
const WAYLAND = app.commandLine.getSwitchValue('ozone-platform') === 'wayland'
const ZF = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500] // pasos de zoom, como Chrome
let isolated = 0 // para nombrar la sesión temporal de cada ventana aislada

function open(url, ask, { iso: isolate, perfil } = {}) {
  const iso = isolate && guard(temp(`aislada-${++isolated}`)) // propia de esta ventana, en el directorio temporal
  const own = perfil && profileSes(perfil) // --perfil=nombre (null si otro proceso lo tiene: entonces, lo de siempre)
  if (perfil && !own) console.error(`argonauta: el perfil ${perfil} está en uso por otro proceso; esta ventana no lo usa`)
  // Tamaño (y posición, en la primera ventana) de la última que se cerró
  const v = ajustes.prefs.ventana, ok = n => Number.isFinite(n) && n >= 200
  const at = v && !wins.size && screen.getAllDisplays().some(({ workArea: a }) => v.x >= a.x && v.y >= a.y && v.x < a.x + a.width - 50 && v.y < a.y + a.height - 50)
  const win = new BaseWindow({ width: 1280, height: 800, ...(ok(v?.width) && ok(v?.height) && { width: v.width, height: v.height }),
    ...(at && { x: v.x, y: v.y }), icon: APP_ICON, frame: false, backgroundColor: '#666' })
  const mem = { session: session.fromPartition('vistas') } // las vistas internas, en memoria
  const [title, help, creds, exts, find, auth, bar] = [TITLE, HELP, CREDS, EXTV, FIND, AUTH, BAR].map(u => {
    const v = new WebContentsView({ webPreferences: mem }); win.contentView.addChildView(v); v.webContents.loadURL(u)
    if (u !== TITLE) v.setBackgroundColor('#0000'), v.setVisible(false)
    return v
  }) // la página se agrega después, en el índice 1 (mount)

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

  // Barra de título: título, URL y chips de estado
  let pageTitle = 'argonauta', shownUrl = ''
  let errors = 0, lastErr = '', soon = null, netI = 0, device = '', status = 0, statusText = '' // device: '', 'móvil' o 'tablet'
  let mocks = [], mockBase = '', mockN = 0, noCors = false // reglas de mocks.json para esta página, respuestas falsas dadas; CORS desactivado
  let cpuI = 0, regionI = 0, blocked = [], blockN = 0 // CPU lenta, región; patrones de bloqueos.json para esta página, peticiones bloqueadas
  const sim = () => ({ net: netI, cpu: cpuI, region: regionI, device, mocks, blocked })
  const chips = () => { // [texto, clase, acción al hacer clic, ayuda]
    const c = [], z = Math.round(wc.getZoomFactor() * 100), t = nativeTheme.themeSource
    if (iso) c.push(['aislada', 'iso', '', 'Ventana aislada: su propia sesión en memoria (Ctrl+Shift+N)'])
    if (own) c.push([perfil, 'iso', '', `Perfil persistente «${perfil}» (${home(path.join(PERFILES, perfil))})`])
    if (noCors) c.push(['sin CORS', 'err', 'cors', 'Política del mismo origen desactivada en esta ventana: clic para activarla (Ctrl+Shift+X)'])
    if (mocks.length) c.push([`mocks ${mocks.length}`, 'warn', 'mocks', `${mockN} respuesta${mockN === 1 ? '' : 's'} falsa${mockN === 1 ? '' : 's'} en esta página; clic abre mocks.json\n` +
      mocks.map(r => `${r.metodo ? String(r.metodo).toUpperCase() : '*'} ${r.ruta} → ${r.estado || 200}${r.retraso ? ` (${r.retraso} ms)` : ''}`).join('\n')])
    if (status >= 400) c.push([String(status), 'err', '', `El servidor respondió ${status} ${statusText}`.trim()])
    if (errors) c.push([`● ${errors}`, 'err', 'errs', `${errors} error${errors > 1 ? 'es' : ''} en la consola; clic abre las DevTools\n${lastErr}`])
    if (z !== 100) c.push([z + '%', '', 'zoom', 'Zoom: clic para volver al 100 % (Ctrl+0)'])
    if (device) c.push([device, 'warn', 'device', `Simula ${device === 'móvil' ? 'un móvil' : 'una tablet'}: toque y user-agent de Android ` +
      '(la página ve el user-agent al recargar). Clic para volver a escritorio'])
    if (blocked.length) c.push([`bloqueadas ${blockN}`, 'warn', 'blocks', `${blockN} petici${blockN === 1 ? 'ón bloqueada' : 'ones bloqueadas'} en esta página; ` +
      `clic abre bloqueos.json\n${blocked.join('\n')}`])
    if (netI) c.push([NETS[netI][0], 'warn', 'net', 'Red simulada en esta ventana: clic para quitarla (Ctrl+Shift+O)'])
    if (cpuI) c.push([`CPU ${CPUS[cpuI]}×`, 'warn', 'cpu', `CPU ${CPUS[cpuI]} veces más lenta en esta ventana: clic para quitarlo (Ctrl+Shift+T)`])
    if (regionI) c.push([`${REGIONS[regionI][0]} · ${REGIONS[regionI][2]}`, 'warn', 'region', `Idioma ${REGIONS[regionI][0]} y zona horaria ` +
      `${REGIONS[regionI][1]} en esta ventana (navigator.language se ve al recargar). Clic para volver a los del sistema (Ctrl+Shift+G)`])
    if (t !== 'system') c.push([t === 'dark' ? 'oscuro' : 'claro', '', 'theme', 'prefers-color-scheme forzado: clic para volver al del sistema (Ctrl+Shift+D)'])
    if (win.isAlwaysOnTop()) c.push(['encima', '', 'top', 'Siempre encima: clic para quitarlo (Ctrl+Shift+A)'])
    return c
  }
  const paintTitle = force => { // la URL que se muestra es la original si se ve la página de error
    const u = failed || (blank() ? '' : wc.getURL()), changed = force === true || u !== shownUrl; shownUrl = u
    const o = { title: pageTitle, url: u, mode: ajustes.urlMode, changed: changed && !!u, chips: chips() }
    title.webContents.executeJavaScript(`state(${JSON.stringify(o)})`).catch(() => {})
  }
  const paintSoon = () => soon ||= setTimeout(() => { soon = null; paintTitle() }, 150) // agrupa los repintados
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
  const reload = () => failed ? nav(failed) : wc.reload()
  const errs = new Map() // página de error (data:) -> URL que falló, para volver a ella con atrás/adelante
  const showError = (u, h1, why, detail) => { const d = errorPage(u, h1, why, detail); failed = u; errs.set(d, u); wc.loadURL(d).catch(() => {}) }

  // Vistas superpuestas: ayuda, credenciales, extensiones, barra de URL, buscar y autenticación
  const toggleHelp = () => { helping = !helping; help.setVisible(helping); (helping ? help.webContents : wc).focus() }
  const toggleCreds = () => { // abre con el host de la página ya elegido
    crediting = !crediting; creds.setVisible(crediting)
    if (!crediting) return wc.focus()
    const { all, err } = readUsers(), u = wc.getURL(), h = /^https?:/.test(u) ? new URL(u).host : ''
    const short = home(USERS), why = err ? `${err.replace(USERS, short)}. Corrígelo a mano: así no se sobrescribe` : ''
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
  const hideBar = () => { bar.setVisible(false); wc.focus() }
  const showBar = () => { // historial de localhost para sugerir (con el perfil persistente o en una ventana en blanco)
    bar.setVisible(true); bar.webContents.focus()
    bar.webContents.executeJavaScript(`i.value=${JSON.stringify(failed || (blank() ? '' : wc.getURL()))};paint();i.focus();i.select();` +
      `recent(${JSON.stringify(isLocalSes(ses) || blank() ? visits() : [])}, ${blank() && !failed})`).catch(() => {})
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
  let authCb = null // respuesta pendiente al evento login (autenticación HTTP); si nadie responde, Electron la cancela
  const askAuth = (cb, a) => {
    authCb?.(); authCb = cb; auth.setVisible(true); auth.webContents.focus()
    const where = `${a.isProxy ? 'El proxy ' : ''}${a.host}${a.port && a.port !== 80 && a.port !== 443 ? ':' + a.port : ''}` +
      ` pide usuario y clave${a.realm ? ` («${a.realm}»)` : ''}`
    auth.webContents.executeJavaScript(`ask(${JSON.stringify(where)})`).catch(() => {})
  }
  const endAuth = up => { const cb = authCb; authCb = null; auth.setVisible(false); wc.focus(); up ? cb?.(...up) : cb?.() } // sin datos, cancela

  // Herramientas de desarrollo
  const wipe = async () => { // Ctrl+Shift+Supr: datos de este origen y la caché HTTP de la sesión, y recarga
    const u = failed || wc.getURL(); if (!/^https?:/.test(u)) return note('Esta página no tiene datos de sitio')
    const { origin, host } = new URL(u)
    await ses.clearStorageData({ origin }); await ses.clearCache()
    note(`Datos de ${host} borrados`); reload()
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
  const shot = async whole => { // Ctrl+Shift+S: lo visible de la página (con Alt, la página entera), al portapapeles y a ~/Imágenes/argonauta
    let png, cut = false, what = 'Captura'
    if (!whole) png = (await wc.capturePage()).toPNG()
    else try { ({ png, cut } = await fullShot(wc.debugger)); what = cut ? 'Página entera (recortada a 16384 px)' : 'Página entera' }
    catch (e) { return note(`No se pudo capturar la página entera: ${e.message}`) }
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]).catch(() => {})
    const f = path.join(app.getPath('pictures'), 'argonauta', `argonauta-${new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '')}.png`)
    try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, png); note(`${what} copiada y guardada en ${home(f)}`) }
    catch (e) { note(`${what} copiada; no se pudo guardar: ${e.message}`) }
  }
  const rules = u => { // al empezar cada navegación: las reglas de mocks.json y bloqueos.json para esa URL
    const l = mocksFor(u), b = blocksFor(u); mockN = blockN = 0; if (/^https?:/.test(u)) mockBase = new URL(u).origin
    if (JSON.stringify([l, b]) !== JSON.stringify([mocks, blocked])) { mocks = l; blocked = b; emulate() }
    paintTitle()
  }
  const mock = (w, p) => { // Fetch.requestPaused: responde con la regla que coincide, o deja seguir la petición
    const q = p.request, r = mocks.find(x => mockHit(x, q.url, q.method))
    const send = (c, a) => w.debugger.sendCommand(c, { requestId: p.requestId, ...a }).catch(() => {})
    if (!r) return send('Fetch.continueRequest')
    const { delay, params } = fulfill(r, q, mockBase)
    setTimeout(() => send('Fetch.fulfillRequest', params), delay)
    if (q.method !== 'OPTIONS') mockN++, paintSoon()
  }
  const cors = () => { // Ctrl+Shift+X: vuelve a crear la vista con webSecurity: false (solo en localhost) o al revés
    const u = failed || wc.getURL()
    if (!noCors && !local(u)) return note('Desactivar CORS solo se permite en páginas de localhost')
    noCors = !noCors; mount(u); nav(u); note(noCors ? 'CORS desactivado en esta ventana (solo mientras siga en localhost)' : 'CORS activado')
  }
  // También en la vista nueva que crea mount. Si la página cambia de proceso a mitad de camino (se aplica al empezar cada
  // navegación), las órdenes fallan con "target closed": se reintenta.
  // También en la vista nueva que crea mount. Al empezar cada navegación cambian las reglas (mocks, bloqueos): si la página
  // cambia de proceso mientras se aplican, las órdenes fallan con "target closed" y se reintenta.
  const emulate = (n = 0) => cdp(wc.debugger, sim()).catch(e => {
    if (n < 5 && !wc.isDestroyed()) return setTimeout(() => emulate(n + 1), 100)
    note(`No se pudo simular: ${e.message}`)
  })
  const setDevice = d => { device = d; emulate(); paintTitle() }
  const network = (n = (netI + 1) % NETS.length) => { // Ctrl+Shift+O: normal → 3G lento → sin conexión
    netI = n; emulate(); paintTitle(); note(n ? `Red simulada: ${NETS[n][0]}` : 'Red normal')
  }
  const cpu = (n = (cpuI + 1) % CPUS.length) => { // Ctrl+Shift+T: normal → 4× → 6× más lenta
    cpuI = n; emulate(); paintTitle(); note(n ? `CPU ${CPUS[n]} veces más lenta` : 'CPU normal')
  }
  const region = (n = (regionI + 1) % REGIONS.length) => { // Ctrl+Shift+G: idioma y zona horaria
    regionI = n; emulate(); paintTitle()
    const [l, tz] = REGIONS[n]; note(n ? `Idioma ${l} · zona ${tz} (recarga para que la página lo tome entero)` : 'Idioma y zona horaria del sistema')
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
  const top = () => {
    if (WAYLAND) return note('En Wayland no se puede: usa el menú de la ventana de tu escritorio (GNOME: Alt+Espacio)')
    win.setAlwaysOnTop(!win.isAlwaysOnTop()); paintTitle(); note(win.isAlwaysOnTop() ? 'Siempre encima' : 'Ya no está siempre encima')
  }

  // Atajos: llegan de la página (inPage) y de las vistas internas
  let pass = '' // Ctrl+B o Ctrl+U reenviado a un editor de la página: esa vez no es un atajo
  const world = code => wc.executeJavaScriptInIsolatedWorld(1001, [{ code }]).catch(() => {})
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
    else if (c && i.shift && k === 's') shot(i.alt)
    else if (c && i.shift && k === 'o') network()
    else if (c && i.shift && k === 't') cpu()
    else if (c && i.shift && k === 'g') region()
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
    else if (c && i.shift && k === 'l') ajustes.setUrlMode(MODES[(MODES.indexOf(ajustes.urlMode) + 1) % 3])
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
  const users = show => { // inyecta el desplegable si hay usuarios para este host (o siempre, con Ctrl+U)
    const l = usersFor(wc.getURL()); if (!l.length && !show) return
    world(`(${picker})(${JSON.stringify(l.map(x => ({ n: String(x.nombre ?? x.usuario ?? ''), u: String(x.usuario ?? '') })))}, ${show}, ${loose()})`)
  }

  // La página: se vuelve a crear al cambiar de perfil (ventana en blanco -> localhost) o al activar/desactivar CORS
  const mount = u => {
    if (page) { endAuth(); win.contentView.removeChildView(page); wc.close() }
    ses = iso || own || sessionFor(u); page = new WebContentsView({ webPreferences: { session: ses, webSecurity: !noCors } }); const w = wc = page.webContents
    win.contentView.addChildView(page, 1); page.setBackgroundColor(u === 'about:blank' ? '#161618' : '#fff')
    wc.on('before-input-event', (e, i) => keys(e, i, true)); if (active(sim())) emulate()
    wc.debugger.on('message', (e, method, p) => {
      if (method === 'Fetch.requestPaused') mock(w, p)
      else if (method === 'Network.loadingFailed' && p.blockedReason === 'inspector') blockN++, paintSoon() // bloqueada por bloqueos.json
    })
    wc.on('did-start-navigation', (e, ...a) => { const url = e.url ?? a[0], same = e.isSameDocument ?? a[1], main = e.isMainFrame ?? a[2]
      if (main && !same && !url.startsWith('data:')) rules(url)
      if (main && !same) leave({ preventDefault() {} }, url) }) // atrás/adelante y las demás que no pasan por will-navigate: la vista se cierra igual
    const leave = (e, url, main = true) => { // sin CORS no se sale de localhost: al irse, se reactiva
      if (!noCors || !main || local(url) || url.startsWith('data:')) return
      e.preventDefault(); noCors = false; setImmediate(() => { mount(url); nav(url); note('CORS activado de nuevo: la página salió de localhost') })
    }
    wc.on('will-navigate', (e, ...a) => leave(e, e.url ?? a[0]))
    wc.on('will-redirect', (e, ...a) => leave(e, e.url ?? a[0], e.isMainFrame ?? a[2]))
    const keep = u => { // historial de localhost; sin <title>, Chromium da la URL como título
      const t = wc.getTitle(); if (isLocalSes(ses) && local(u)) remember(u, /^(https?:\/\/)?(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(t) ? '' : t)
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
      if ((e.level ?? a[0]) === 'error' || a[0] === 3) { errors++; lastErr = String(e.message ?? a[1]).slice(0, 300); paintSoon() } // se cuentan en la barra
      const m = /^arg:login:(\d+)(:s)?$/.exec(e.message ?? a[1]), x = m && usersFor(wc.getURL())[m[1]]
      if (x) world(`__arg.fill(${JSON.stringify(String(x.usuario ?? ''))}, ${JSON.stringify(String(x.clave ?? ''))}, ${!!m[2]})`)
    })
    // window.open con tamaño (popup de OAuth, pagos…) abre un popup de verdad, con window.opener; lo demás, en esta ventana
    wc.setWindowOpenHandler(({ url, disposition }) => disposition === 'new-window'
      ? { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#fff' } } : (nav(url), { action: 'deny' }))
    wc.on('did-create-window', p => win.once('closed', () => p.isDestroyed() || p.close()))
    wc.on('context-menu', (e, p) => contextMenu(win, wc, p, { hist, reload }))
    wc.on('page-title-updated', (e, t) => { win.setTitle(t); pageTitle = t; keep(wc.getURL()); paintTitle() })
    layout()
  }
  const nav = u => { // desde una ventana en blanco, cambia de perfil si la URL lo pide (p. ej. localhost)
    u = fix(u); failed = null
    if (noCors && !local(u)) { noCors = false; mount(u); note('CORS activado de nuevo: la página salió de localhost') }
    else if (!iso && !own && blank() && sessionFor(u) !== ses) mount(u)
    const w = wc; page.setBackgroundColor('#fff')
    ready(ses).then(() => w.isDestroyed() || w.loadURL(u).catch(() => {})) // espera a las extensiones; un fallo de carga no es fatal
  }

  // Mensajes y teclas de las vistas internas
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
  bar.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') hideBar()
    else if (i.key === 'Enter') go()
    else return keys(e, i)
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
  const chip = { cors, mocks: () => shell.openPath(MOCKS), device: () => setDevice(''), errs: () => wc.isDevToolsOpened() || wc.openDevTools({ mode: 'detach' }),
    zoom: () => zoom(0), net: () => network(0), cpu: () => cpu(0), region: () => region(0), blocks: () => shell.openPath(BLOCKS), theme: () => theme('system'), top }
  msg(title, m => { const r = /^arg:(chip:)?(\w+)$/.exec(m); if (r) (r[1] ? chip : ctl)[r[2]]?.(), /^(creds|exts|bar|errs)$/.test(r[2]) || wc.focus() })

  // La ventana
  win.on('resize', () => { layout(); const b = page.getBounds(); note(`${b.width} × ${b.height}${device ? ` · ${device}` : ''}`) }) // de la página
  win.on('close', () => { // se recuerdan el tamaño y la posición (no los de móvil/tablet)
    if (!device) ajustes.save({ ventana: { ...(win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds()), maximized: win.isMaximized() } })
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
abrir.open = open

module.exports = { open }
