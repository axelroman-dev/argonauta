// Una ventana = una página. BaseWindow con varias WebContentsView: barra de título (32 px), página, ayuda (F1), credenciales,
// extensiones, buscar, autenticación y barra de URL flotante. Ctrl+N abre otra en blanco, Ctrl+Shift+N una aislada y
// Ctrl+Alt+N otra con la misma página (como el clic con la rueda en un enlace), con el mismo perfil o sesión aislada.
const { app, BaseWindow, WebContentsView, session, clipboard, ClipboardItem, nativeTheme, screen, shell } = require('electron')
const { t } = require('./idioma')
const fs = require('fs'), path = require('path'), net = require('net')
const { persist, home, fix, local, lanIp, wins, abrir } = require('./comun')
const ajustes = require('./ajustes'), { MODES } = ajustes, apariencia = require('./apariencia')
const { TITLE, HELP, BAR, FIND, TOAST, AUTH, PALETTE, MARKS, WELCOME, errorPage, why } = require('./vistas')
const { certDe, LOCAL, holder, PERFILES, guard, temp, sessionFor, isLocalSes, ownsLocal, profileSes, lista: perfilesLista, crear: crearPerfil, abrirEn } = require('./perfiles')
const historialM = require('./historial'), barraM = require('./barra'), buscador = require('./buscador')
const { ready, extList, extOp } = require('./extensiones')
const guardar = require('./guardar'), camposM = require('./campos')
const mocksM = require('./mocks'), { mockHit, fulfill } = mocksM, usuariosM = require('./usuarios')
const { picker, pickerT } = require('./selector')
const bloqueosM = require('./bloqueos'), paramsM = require('./params')
const { desktopInstalled, installDesktop } = require('./comandos')
const { NETS, SIZES, CPUS, REGIONS, active, emulate: cdp, fullShot, responsive } = require('./emulacion')
const { contextMenu, reloadMenu, chatMenu } = require('./menu')
const sesionesM = require('./sesiones'), ventanas = require('./ventanas'), marcadoresM = require('./marcadores')
const red = require('./red'), qr = require('./qr')
const chatIA = require('./ia'), descargas = require('./descargas'), salirDe = require('./salir')
const problemas = require('./problemas'), devtools = require('./devtools'), ajustesPanel = require('./panel'), almacen = require('./almacen'), cambiar = require('./cambiar'), inspector = require('./inspector'), marcar = require('./marcar'), herramientas = require('./herramientas'), utilidades = require('./utilidades'), imprimir = require('./imprimir')

const G = 32, G2 = 26 // alto de la barra de título y de su segunda fila (los estados, si hay)
const APP_ICON = path.join(__dirname, '..', 'build', 'icon.png') // para X11; en Wayland el ícono sale del .desktop (argo --escritorio)
// En Wayland una aplicación no puede ponerse encima de las demás (isAlwaysOnTop() dice que sí, pero no pasa nada)
const WAYLAND = app.commandLine.getSwitchValue('ozone-platform') === 'wayland'
const ZF = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500] // pasos de zoom, como Chrome
let isolated = 0 // para nombrar la sesión temporal de cada ventana aislada
const closedWins = [] // las últimas ventanas cerradas (URL, historial, perfil), para reabrirlas con Ctrl+Shift+T
// Las ventanas de la última vez (ventanas.js): al salir, todas; si se cierran de a una, la última que quedaba. Solo el
// dueño del perfil de localhost. quitting: ya se guardaron todas, que no las pise la última al cerrarse
let welcomed = false // la bienvenida ya se mostró en este proceso (la primera vez, en la primera ventana)
let quitting = false, restored = false // restored: ya se restauraron (o se ofreció y se eligió otra cosa) en este proceso
app.on('before-quit', () => {
  if (quitting) return; quitting = true
  try { ventanas.keep([...wins].map(w => w.state()).filter(Boolean), ownsLocal()) } catch {}
})

// iso: true (sesión nueva) o la sesión aislada de otra ventana. adopt y ses: la página que creó Chromium para un
// window.open o un target=_blank (ya con su navegación, POST incluido, y window.opener) y la sesión de quien la abrió;
// parent: la ventana (su `me`) cuya página la abrió, para el chip «↖» y el orden en árbol de Ctrl+Tab y la paleta;
// restore: { entries, index } de una ventana cerrada (Ctrl+Shift+T), para volver con su historial
function open(url, ask, { iso: isolate, perfil, adopt, ses: adoptSes, parent = null, restore } = {}) {
  const iso = isolate && (isolate === true ? guard(temp(`aislada-${++isolated}`)) : isolate) // en el directorio temporal
  const own = perfil && profileSes(perfil) // --perfil=nombre (null si otro proceso lo tiene: entonces, lo de siempre)
  if (perfil && !own) console.error(t('argonauta: el perfil {p} está en uso por otro proceso; esta ventana no lo usa', { p: perfil }))
  // De qué perfil son sus datos (marcadores, mocks, credenciales, sesiones, nombres de puertos…): '' el principal
  const P = own ? perfil : ''
  const { mocksFor } = mocksM.de(P), { usersFor, loose } = usuariosM.de(P), { blocksFor } = bloqueosM.de(P)
  const sesiones = sesionesM.de(P), marcadores = marcadoresM.de(P), prefsP = ajustes.perfil(P), params = paramsM.de(P), { visits, remember, forget } = historialM.de(P)
  // Tamaño (y posición, en la primera ventana) de la última que se cerró
  const v = ajustes.prefs.ventana, ok = n => Number.isFinite(n) && n >= 200
  const at = v && !wins.size && screen.getAllDisplays().some(({ workArea: a }) => v.x >= a.x && v.y >= a.y && v.x < a.x + a.width - 50 && v.y < a.y + a.height - 50)
  const win = new BaseWindow({ width: 1280, height: 800, ...(ok(v?.width) && ok(v?.height) && { width: v.width, height: v.height }),
    ...(at && { x: v.x, y: v.y }), icon: APP_ICON, frame: false, backgroundColor: '#666' })
  const mem = { session: session.fromPartition('vistas') } // las vistas internas, en memoria
  const title = new WebContentsView({ webPreferences: mem }); win.contentView.addChildView(title); title.webContents.loadURL(TITLE)
  // Las vistas superpuestas se crean la primera vez que se muestran: cada una es un proceso (~30 MB), y la mayoría de las
  // ventanas no abre nunca la ayuda, buscar o la paleta. setVisible(false), getVisible y setBounds no las crean; webContents sí.
  // setup(v) engancha sus mensajes y teclas al crearla. Van en este orden, encima de la página y de las secciones de los
  // ajustes, y debajo de la bienvenida y el toast
  const OVER = []
  const over = after => { // dónde insertar: debajo de la siguiente superpuesta que exista, o de la bienvenida o el toast
    const c = win.contentView.children
    for (const v of [...OVER.slice(OVER.indexOf(after) + 1).map(o => o.made), wel, tst]) { const i = v ? c.indexOf(v) : -1; if (i >= 0) return i }
    return c.length
  }
  // Al mostrar una de las vistas de herramientas (el menú de la llave, ⓘ, Problemas, inspector, almacenamiento, marcar, una
  // sección de los ajustes) se cierran las otras, para que no se acumulen una encima de otra, y la nueva sube encima de
  // las de su nivel (si no, la que se creó después tapaba a la que se abría). Las secciones de los ajustes se cambian solas
  const front = v => {
    const mine = panel.views().includes(v)
    if (!mine) panel.hide()
    for (const o of [...dv.views(), ...alm.views(), ...ins.views(), ...mk.views(), ...her.views(), ...uti.views(), ...des.views(), ...imp.views()]) if (o && o !== v && o.getVisible()) o.setVisible(false)
    const c = win.contentView; if (!c.children.includes(v)) return; c.removeChildView(v); c.addChildView(v, over(null))
  }
  const lazy = (u, setup) => {
    let v = null
    const o = {
      get made() { return v },
      get webContents() {
        if (!v) {
          v = new WebContentsView({ webPreferences: mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
          win.contentView.addChildView(v, over(o)); v.webContents.loadURL(u); setup(v); layout()
        }
        return v.webContents
      },
      setVisible: b => { if (b) o.webContents; v?.setVisible(b) },
      getVisible: () => !!v?.getVisible(),
      setBounds: r => v?.setBounds(r),
    }
    OVER.push(o); return o
  }
  const setups = new Map() // URL -> setup: se llenan más abajo, junto a lo que hace cada vista
  const [help, find, auth, bar, pal, mkv] = [HELP, FIND, AUTH, BAR, PALETTE, MARKS].map(u => lazy(u, v => setups.get(u)(v)))
  // la página se agrega después, en el índice 1 (mount); las secciones de los ajustes, al abrirlas (panel.js)

  let wel = null // la bienvenida (showWelcome)
  let tst = null, tstSize = null // el toast (toast()): se crea la primera vez; tstSize, lo que mide la tarjeta
  let border = false, helping = false, page, wc, ses, failed = null // failed: URL que no cargó (se muestra la página de error)
  let f11 = false, htmlFull = false, full = false // pantalla completa (F11 o un video): sin barra de título ni borde
  let two = false // la segunda fila de la barra de título (estados) está visible
  let area = null // el área de la página (y de las DevTools, si están dentro)
  // Lo que los módulos de la ventana (problemas.js, devtools.js, panel.js) leen de ella, siempre en el momento: wc y ses
  // cambian con mount. Las funciones van envueltas porque se declaran más abajo
  const ctx = { win, mem, title, help, bar, pal, mkv, own, iso, perfil, P, over: () => over(null), front: v => front(v),
    get wc() { return wc }, get ses() { return ses }, get page() { return page }, get failed() { return failed }, get area() { return area },
    get pageTitle() { return pageTitle }, get status() { return status }, get statusText() { return statusText }, get device() { return device },
    get mocks() { return mocks }, get mockN() { return mockN }, get noCors() { return noCors }, get dt() { return dt },
    isLocal: () => isLocalSes(ses), blank: () => blank(), chips: () => chips(), note: (s, o) => note(s, o), paintSoon: () => paintSoon(),
    paintTitle: () => paintTitle(), paintAll: () => paintAll(), layout: () => layout(), rest: () => rest(), onEsc: (v, f) => onEsc(v, f),
    msg: (v, f) => msg(v, f), wipe: () => wipe(), cors: () => cors(), users: show => users(show), rules: u => rules(u), twin: u => twin(u),
    nav: u => nav(u), useSession: n => { sesUrl = failed || wc.getURL(); loadSession(n) }, reload: () => reload(), storage: () => alm.toggle(), inspector: () => ins.toggle(), otro: () => showOtro(), params: () => params, marcadores: () => marcadores, marksChanged: () => marksChanged(), tools: () => TOOLS,
    get htmlFull() { return htmlFull }, keys: (e, i) => keys(e, i), contexto: () => dv.contexto(), verChat: () => ia.ver('agente'),
    get me() { return me }, snap: () => snap() }
  const dv = problemas(ctx), dt = devtools(ctx), panel = ajustesPanel(ctx), alm = almacen(ctx), sw = cambiar(ctx), ins = inspector(ctx), mk = marcar(ctx), her = herramientas(ctx), uti = utilidades(ctx), ia = chatIA(ctx), des = descargas({ win, mem, P, bar, pal, mkv, front: ctx.front, over: ctx.over, note: ctx.note, layout: ctx.layout, rest: ctx.rest, onEsc: ctx.onEsc, msg: ctx.msg, ajustes: () => panel.open('descargas'), get ses() { return ses }, get me() { return me } }), imp = imprimir(Object.assign(Object.create(ctx), { des }))
  const layout = () => {
    if (win.isDestroyed()) return // p. ej. la imagen de un toast que termina de cargar con la ventana ya cerrada
    const { width: w, height: h } = win.getContentBounds(), b = border && !full ? 1 : 0, top = full ? 0 : G + (two ? G2 : 0)
    title.setVisible(!full); title.setBounds({ x: b, y: b, width: w - 2 * b, height: G + (two ? G2 : 0) })
    const iw = ia.ancho(w - 2 * b) // el chat con IA, a la derecha de todo lo demás
    const r = area = { x: b, y: b + top, width: w - 2 * b - iw, height: h - 2 * b - top }, pr = dt.pageRect(r)
    ia.bounds({ x: r.x + r.width, y: r.y, width: iw, height: r.height })
    dt.view?.setBounds(r); page?.setBounds(pr) // page: aún no, al abrir
    for (const v of [help, auth, bar, pal, mkv, wel, ...dv.views(), ...alm.views(), ...ins.views(), ...mk.views(), ...her.views(), ...uti.views(), ...des.views(), ...imp.views(), ...panel.views()]) v?.setBounds(r)
    sw.views()[0]?.setBounds({ x: 0, y: 0, width: w, height: h }) // el visor de ventanas, sobre toda la ventana
    find.setBounds({ x: pr.x + Math.max(0, pr.width - 380), y: pr.y, width: Math.min(380, pr.width), height: 58 }) // solo el rincón
    if (tstSize) { const w = Math.min(tstSize.w, pr.width), h = Math.min(tstSize.h, pr.height) // el toast: abajo a la derecha de la página
      tst.setBounds({ x: pr.x + pr.width - w, y: pr.y + pr.height - h, width: w, height: h }) }
  }
  const fullscreen = () => { full = f11 || htmlFull; win.setFullScreen(full); layout() }
  const blank = () => /^(about:blank)?$/.test(wc.getURL())
  // Otra ventana con el mismo perfil (o la misma sesión aislada): Ctrl+Alt+N, clic con la rueda, Ctrl+clic, el menú contextual
  const twin = u => open(u, u === 'about:blank', own ? { perfil } : iso ? { iso } : {})
  const dup = () => twin(failed || (blank() ? 'about:blank' : wc.getURL()))
  // Ctrl+N: en blanco, en el perfil de esta ventana (no en el principal); desde una aislada, una normal
  const fresh = () => open('about:blank', true, own ? { perfil } : {})

  // Barra de título: título, URL y chips de estado
  let pageTitle = '', shownUrl = '' // pageTitle: el <title> de la página; sin él, vacío (no «argonauta»)
  let asking = null, askT = null, pend = null, pendT = null // guardar el login: la pregunta en la barra; lo enviado, mientras se ve si funcionó
  let soon = null, netI = 0, device = '', status = 0, statusText = '' // device: '', 'móvil' o 'tablet'
  let mocks = [], mockBase = '', mockN = 0, noCors = false // reglas de mocks.json para esta página, respuestas falsas dadas; CORS desactivado
  let cpuI = 0, regionI = 0, blocked = [], blockN = 0 // CPU lenta, región; patrones de bloqueos.json para esta página, peticiones bloqueadas
  let dev = false // página de desarrollo: el debugger queda conectado para escuchar la red
  const sim = () => ({ net: netI, cpu: cpuI, region: regionI, device, mocks, blocked, dev })
  // Chips: [texto, clase, acción al hacer clic, ayuda, fila]. Fila 't': en la barra de título (lo que llega solo en
  // cualquier momento: errores, estado HTTP; así la página no cambia de tamaño). El resto, estados que se activan a
  // propósito, van en la segunda fila, que aparece solo si hay alguno; ✕: un clic lo quita
  const chips = () => {
    const c = [], z = Math.round(wc.getZoomFactor() * 100), th = nativeTheme.themeSource
    if (status >= 400) c.push([String(status), 'err', '', t('El servidor respondió {s}', { s: `${status} ${statusText}`.trim() }), 't'])
    const { errors, hdrN } = dv; if (errors) c.push([`● ${errors}`, 'err', 'errs', t(errors > 1 ? '{n} errores en la consola; clic muestra la lista, con su stack' : '1 error en la consola; clic muestra la lista, con su stack', { n: errors }) + '\n' + dv.lastErr, 't'])
    if (asking) { // ¿guardar el inicio de sesión? (guardar.js): la pregunta y sus botones
      const a = asking
      c.push([a.u ? t('¿Guardar el usuario y la clave de «{u}»?', { u: a.u }) : t('¿Guardar la clave?'), 'ask', '', t('En {h}', { h: a.host })])
      c.push([t('Guardar'), 'btn', 'gcred', t('En Credenciales (usuarios.json): el desplegable del login lo ofrecerá (Ctrl+U)')], [t('No'), 'btn', 'gno', t('Esta vez no')], [t('Nunca en este sitio'), 'btn', 'gnunca', t('No volver a preguntar en {h} (ajustes.json → noGuardar)', { h: a.host })])
    }
    if (parent) { // la abrió la página de otra ventana (target=_blank, window.open): clic vuelve a ella
      const p = parent.title() || t('ventana en blanco'), s = p.length > 40 ? p.slice(0, 39) + '…' : p
      c.push(wins.has(parent) ? ['↖ ' + t('Abierta desde «{s}»', { s }), 'op', 'opener', t('Abierta desde «{s}»: clic para ir a esa ventana', { s: p })]
        : ['↖ ' + t('Abierta desde «{s}», ya cerrada', { s }), 'off', '', t('La ventana que abrió esta ya se cerró')])
    }
    if (iso) c.push([t('Ventana aislada'), 'iso', '', t('Su propia sesión, que se borra al cerrarla (Ctrl+Shift+N)')])
    if (noCors) c.push([t('CORS desactivado') + ' ✕', 'err', 'cors', t('Política del mismo origen desactivada en esta ventana: clic para activarla (Ctrl+Shift+X)')])
    if (mocks.length) c.push(['Mocks: ' + t(mocks.length === 1 ? '1 regla' : '{n} reglas', { n: mocks.length }) + ' · ' + t(mockN === 1 ? '1 respuesta' : '{n} respuestas', { n: mockN }), 'warn', 'mocks',
      t('Respuestas falsas en esta página; clic abre los ajustes') + '\n' +
      mocks.map(r => `${r.metodo ? String(r.metodo).toUpperCase() : '*'} ${r.ruta} → ${r.estado || 200}${r.retraso ? ` (${r.retraso} ms)` : ''}`).join('\n')])
    if (blocked.length) c.push([t('Bloqueadas: {n}', { n: blockN }), 'warn', 'blocks', t(blockN === 1 ? '1 petición bloqueada en esta página; clic abre los ajustes' : '{n} peticiones bloqueadas en esta página; clic abre los ajustes', { n: blockN }) +
      '\n' + blocked.join('\n')])
    if (hdrN) c.push([t('Encabezados: {n}', { n: hdrN }), 'warn', 'headers', t(hdrN === 1 ? '1 petición de esta página con encabezados extra; clic abre los ajustes' : '{n} peticiones de esta página con encabezados extra; clic abre los ajustes', { n: hdrN }) + '\n' +
      [...dv.hdrHosts].map(h => `${h}: ${Object.keys(red.headersFor('http://' + h, P) || {}).join(', ')}`).join('\n')])
    if (device) c.push([(device === 'móvil' ? t('Móvil') : t('Tablet')) + ' ✕', 'warn', 'device', t(device === 'móvil' ? 'Simula un móvil: toque y user-agent de Android (la página ve el user-agent al recargar). Clic para volver a escritorio (Ctrl+Shift+M)'
      : 'Simula una tablet: toque y user-agent de Android (la página ve el user-agent al recargar). Clic para volver a escritorio (Ctrl+Shift+M)')])
    if (netI) c.push([t('Red: {r}', { r: NETS[netI][0] }) + ' ✕', 'warn', 'net', t('Red simulada en esta ventana: clic para quitarla (Ctrl+Shift+O)')])
    if (cpuI) c.push([t('CPU {n}× más lenta', { n: CPUS[cpuI] }) + ' ✕', 'warn', 'cpu', t('CPU simulada en esta ventana: clic para quitarlo (Ctrl+Shift+C)')])
    if (regionI) c.push([t('Región: {r}', { r: `${REGIONS[regionI][0]} · ${REGIONS[regionI][2]}` }) + ' ✕', 'warn', 'region',
      t('Idioma {l} y zona horaria {z} en esta ventana (navigator.language se ve al recargar). Clic para volver a los del sistema (Ctrl+Shift+G)', { l: REGIONS[regionI][0], z: REGIONS[regionI][1] })])
    if (th !== 'system') c.push([(th === 'dark' ? t('Esquema oscuro') : t('Esquema claro')) + ' ✕', '', 'theme', t('prefers-color-scheme forzado: clic para volver al del sistema (Ctrl+Shift+D)')])
    if (z !== 100) c.push([`Zoom ${z} % ✕`, '', 'zoom', t('Clic para volver al 100 % (Ctrl+0)')])
    if (win.isAlwaysOnTop()) c.push([t('Siempre encima') + ' ✕', '', 'top', t('Clic para quitarlo (Ctrl+Shift+A)')])
    return c
  }
  const topH = (c = chips()) => G + (c.some(x => x[4] !== 't') ? G2 : 0)
  const paintTitle = force => { // la URL que se muestra es la original si se ve la página de error
    if (win.isDestroyed() || title.webContents.isDestroyed()) return // un evento que llega con la ventana ya cerrada
    const u = failed || (blank() ? '' : wc.getURL()), changed = force === true || u !== shownUrl; shownUrl = u
    const h = wc.navigationHistory
    const c = chips(), t2 = topH(c) > G; if (t2 !== two) { two = t2; layout() }
    const m = u && marcadores.find(u) // la estrella: ☆ o ★ (con la carpeta en la ayuda)
    const n = numShown(), shown = idle() ? 'argonauta' : pageTitle // «argonauta» solo en la ventana en blanco
    const ot = `${n ? n + ' · ' : ''}${shown || u.replace(/^https?:\/\//, '')}` // en la barra de tareas y el Alt+Tab: sin título, la URL
    if (ot !== osTitle) { osTitle = ot; win.setTitle(ot) }
    const ap = P && apariencia.de(P)
    const o = { pf: ap ? { n: ap.n, c: ap.color, svg: ap.svg } : null, num: n, title: shown, url: u, local: local(u), cand: local(u) || !/^https?:/.test(u) ? '' : failed ? /^https:/.test(u) && certDe(ses, u)?.error ? 'mal' : '' : /^https:/.test(u) ? 'si' : 'no', name: local(u) ? portName(u) : '', mode: ajustes.urlMode, changed: changed && !!u, chips: c, back: h.canGoBack(), fwd: h.canGoForward(),
      loading: wc.isLoading() && !wc.getURL().startsWith('data:'), page: !!u, des: descargas.estado(P) || { n: 0, pct: 0, nueva: false }, oculto: barraM.ocultos(), ia: chatIA.boton() ? ia.estado() : '',
      mark: m ? m.f || t('Marcadores') : u ? '' : null }
    title.webContents.executeJavaScript(`state(${JSON.stringify(o)})`).catch(() => {})
    for (const w of wins) if (w.parent === me) w.soon() // su chip lleva este título
  }
  const portName = u => { try { return prefsP.prefs.nombres?.[new URL(u).host] || '' } catch { return '' } } // «Panel» para localhost:5173
  const paintSoon = () => soon ||= setTimeout(() => { soon = null; paintTitle() }, 150) // agrupa los repintados
  // Toasts (toast.html): avisos abajo a la derecha de la página, hasta 3. o: { tono: info|ok|err|warn, icono, id (reemplaza
  // al que tenga ese id), boton y accion (un botón en la tarjeta), ms }. La vista mide lo que las tarjetas: no tapa la página
  let tstN = 0; const tstActs = new Map() // número de toast -> su acción
  const toast = (s, o = {}) => {
    if (win.isDestroyed() || (o.tipo && !ajustes.aviso(o.tipo))) return // tipo: los que se pueden apagar (ajustes.AVISOS)
    if (!tst) {
      tst = new WebContentsView({ webPreferences: mem }); tst.setBackgroundColor('#0000'); tst.setVisible(false)
      win.contentView.addChildView(tst); tst.webContents.loadURL(TOAST); tst.webContents.on('before-input-event', keys)
      msg(tst, m => {
        const r = /^arg:toast:(\d+)x(\d+)$/.exec(m), a = /^arg:toast-(act2?|off):(\d+)$/.exec(m)
        if (r) { tstSize = { w: +r[1], h: +r[2] }; layout(); tst.setVisible(true) }
        else if (m === 'arg:toast-fin') { tstSize = null; tst.setVisible(false) }
        else if (a) { const f = tstActs.get(+a[2]); tstActs.delete(+a[2]); if (a[1] === 'act') f?.accion?.(); else if (a[1] === 'act2') f?.accion2?.(); else if (tst.webContents.isFocused()) wc.focus() }
      })
    }
    const n = ++tstN; if (o.accion || o.accion2) tstActs.set(n, o)
    const x = { n, t: s, tono: o.tono, icono: o.icono, id: o.id, img: o.img, boton: o.accion && o.boton, boton2: o.accion2 && o.boton2, ms: o.ms || (o.accion ? 7000 : 3000), mw: area ? dt.pageRect(area).width : 0 }
    const run = () => tst.webContents.isDestroyed() || tst.webContents.executeJavaScript(`show(${JSON.stringify(x)})`).catch(() => {})
    tst.webContents.isLoading() ? tst.webContents.once('did-finish-load', run) : run()
  }
  const note = (s, o = {}) => toast(s, typeof o === 'string' ? { tono: o } : o) // o: el tono, o las opciones de toast()
  const paintAll = () => { for (const w of wins) w.paint() }
  // Número de la ventana (en este proceso): el más bajo libre, así quedan chicos y cada una conserva el suyo. Se muestra
  // (título del sistema, barra, paleta) solo si hay más de una; Ctrl+1…9 va a esa ventana
  const num = (() => { const used = new Set([...wins].map(w => w.n)); let n = 1; while (used.has(n)) n++; return n })()
  const numShown = () => wins.size > 1 ? num : 0
  let osTitle = ''
  // Una descarga que empezó en esta ventana sin que cargara ninguna página: si la abrió otra (target=_blank, un reporte),
  // sobra y se cierra; si no, vuelve la barra de URL. Una que la página escribió a mano («generando…») se queda
  let cargo = false, cerrando = false // cargo: ya se vio alguna página
  const descargo = async () => {
    if (cargo) return
    if (adopt) cerrando = true
    const w = wc, vacia = await Promise.race([w.executeJavaScript('!document.body?.childNodes.length').catch(() => true), new Promise(r => setTimeout(r, 400, true))])
    if (win.isDestroyed() || cargo || w !== wc || !vacia || !(adopt && wins.size > 1)) { cerrando = false; if (!win.isDestroyed() && !cargo && vacia && idle() && !bar.getVisible()) showBar(); return }
    win.close()
  }
  const me = { ia, P, win, campos: () => campos(), descargas: des, tiene: w => !!w && w === wc, descargo, cerrandose: () => cerrando, n: num, used: Date.now(), thumb: null, perfil: () => P && (a => ({ n: a.n, c: a.color, svg: a.svg }))(apariencia.de(P)), label: () => label(), paint: paintTitle, soon: () => paintSoon(), parent, title: () => pageTitle || me.url().replace(/^https?:\/\//, ''), note: (s, o) => note(s, o), ajustes: s => panel.open(s), focused: () => !win.isDestroyed() && win.isFocused(),
    state: () => { // para reabrirla: URL, perfil e historial (no las aisladas: su sesión se borra; ni las en blanco)
      if (iso || !wc || wc.isDestroyed() || (blank() && !failed)) return null
      const h = wc.navigationHistory
      return { url: failed || wc.getURL(), perfil: own ? perfil : '', entries: failed ? null : h.getAllEntries(), index: h.getActiveIndex() }
    }, url: () => failed || (blank() ? '' : wc.getURL()),
    focus: () => { me.used = Date.now(); if (win.isMinimized()) win.restore(); win.show(); win.focus() }, reload: o => { // argo --reload: o es un origen, o '' para todas
    const u = failed || wc.getURL()
    if ((blank() && !failed) || (o && u !== o && !u.startsWith(o + '/'))) return false
    if (failed) nav(failed); else { dv.ours(); wc.reload(); note(t('Recargada por `argo --reload`'), { icono: 'recargar', id: 'recarga', tipo: 'recargas' }) } return true
  } }
  // Para el visor de ventanas (cambiar.js): el host (con el nombre del puerto) y una miniatura de la página, que se toma al
  // terminar de cargar, al perder el foco y al abrir el visor (de una ventana tapada o minimizada no se puede)
  const label = () => { const u = me.url(); if (!u) return ''; try { const { host } = new URL(u), nm = local(u) && portName(u); return nm ? `${nm} · ${host}` : host || u } catch { return u } }
  const snap = async () => {
    if (win.isDestroyed() || !wc || wc.isDestroyed() || win.isMinimized()) return
    if (idle()) { me.thumb = null; return }
    try { const img = await wc.capturePage(); if (!img.isEmpty()) me.thumb = 'data:image/jpeg;base64,' + img.resize({ width: 320 }).toJPEG(70).toString('base64') } catch {}
  }
  const foco = on => title.webContents.executeJavaScript(`document.body.classList.toggle('foco', ${on})`).catch(() => {}) // el número, encendido en la que tiene el foco
  win.on('focus', () => {
    me.used = Date.now(); foco(true)
    // Si al volver nada de adentro tiene el foco, o solo la barra de título (no tiene atajos propios), a la página o a lo
    // que esté abierto: sin esto, tras Ctrl+Tab había que hacer clic. Después de que Chromium reponga el suyo
    setTimeout(() => { if (!win.isDestroyed() && win.isFocused() && !win.contentView.children.some(v => v !== title && v.webContents?.isFocused())) rest({ abrir: false }) }, 50) // sin abrir la barra: al arrancar, la página aún no navegó
  }); win.on('blur', () => { snap(); if (!title.webContents.isDestroyed()) foco(false) })
  wins.add(me); for (const w of wins) if (w !== me) w.paint() // las otras muestran su número desde que hay dos
  title.webContents.on('did-finish-load', () => { paintTitle(); foco(win.isFocused()) }) // por si la página navegó antes de que cargara la barra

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
  const reload = () => settled(() => { if (failed) return nav(failed); dv.ours(); wc.reload() })
  const hard = () => settled(() => hard1())
  const hard1 = () => { if (failed) return nav(failed); dv.ours(); wc.reloadIgnoringCache(); toast(t('Recargada sin caché'), { icono: 'recargar', id: 'recarga', tipo: 'sincache' }) } // la normal no avisa
  const errs = new Map() // página de error (data:) -> URL que falló, para volver a ella con atrás/adelante
  const showError = (u, h1, why, detail) => { const d = errorPage(u, h1, why, detail); failed = u; errs.set(d, u); wc.loadURL(d).catch(() => {}) }

  // Vistas superpuestas: ayuda, credenciales, extensiones, barra de URL, buscar y autenticación
  const toggleHelp = () => { helping = !helping; if (helping) mkv.setVisible(false); help.setVisible(helping); helping ? help.webContents.focus() : rest() }
  // Ventana en blanco (sin página ni error): la barra no se cierra, para que no quede un hueco negro. Al cerrar algo
  // encima (ajustes, paleta, ayuda) se vuelve a ella; navegar sí la quita (nav)
  const idle = () => blank() && !failed
  // Al cerrar una vista: a la que siga abierta (cerrar el panel del chat no cierra las otras), a la barra si la ventana está
  // en blanco, o a la página. Sin mirar las abiertas, la barra se ponía encima de ellas
  const rest = ({ abrir = true } = {}) => {
    const v = [wel, pal, mkv, help, ...panel.views(), ...dv.views(), ...alm.views(), ...ins.views(), ...mk.views(), ...her.views(), ...uti.views(), ...des.views(), ...imp.views()].find(v => v?.getVisible())
    v ? v.webContents.focus() : !idle() ? wc.focus() : bar.getVisible() ? bar.webContents.focus() : abrir ? showBar() : wc.focus() // ya a la vista: sin borrar lo escrito
  }
  const hideBar = force => {
    if (!force && idle()) return bar.webContents.executeJavaScript('i.value = ""; hist = false; show(); i.focus()').catch(() => {}) // Esc: solo borra
    bar.setVisible(false); wc.focus()
  }
  const showBar = () => { // con el historial del perfil, para sugerir
    mkv.setVisible(false); bar.setVisible(true); bar.webContents.focus()
    const a = apariencia.de(P), pf = { n: a.n, c: a.color, svg: a.svg, principal: a.principal, iso: !!iso } // en el inicio, arriba de la barra
    bar.webContents.executeJavaScript(`busqueda = ${buscador.busqueda}; i.value=${JSON.stringify(failed || (blank() ? '' : wc.getURL()))};i.focus();i.setSelectionRange(i.value.length,i.value.length);i.scrollLeft=i.scrollWidth;` +
      `recent(${JSON.stringify(visits())}, ${idle()}, ${idle()}, ${JSON.stringify(lastOffer())}, ${JSON.stringify(marcadores.flat())}, ${JSON.stringify(pf)}, ${JSON.stringify({ n: buscador.actual().n, hosts: cortos() })})`).catch(() => {})
  }
  // Los hosts de una palabra que ya se visitaron o están en marcadores (http://backend/): se abren, no se buscan
  const cortos = () => [...new Set([...visits(), ...marcadores.flat()].map(x => { try { return new URL(x.u).hostname } catch { return '' } }).filter(h => h && !/[.:]/.test(h)))]
  const go = () => bar.webContents.executeJavaScript('i.value.trim()').then(u => { if (u) nav(buscador.destino(u, cortos())), hideBar(true) })
  let finding = false, findText = ''
  const showFind = () => { finding = true; find.setVisible(true); find.webContents.focus(); find.webContents.executeJavaScript('i.focus(); i.select()') }
  const hideFind = () => { finding = false; find.setVisible(false); wc.stopFindInPage('keepSelection'); wc.focus() }
  const search = (q, again, back) => { // again: siguiente/anterior de la misma búsqueda
    findText = q
    if (q) return wc.findInPage(q, { findNext: !again, forward: !back })
    wc.stopFindInPage('clearSelection'); find.webContents.executeJavaScript('count(0, 0)').catch(() => {})
  }
  let authCb = null // respuesta pendiente al evento login (autenticación HTTP); si nadie responde, Electron la cancela
  const askAuth = (cb, a) => {
    authCb?.(); authCb = cb; auth.setVisible(true); auth.webContents.focus()
    const h = `${a.host}${a.port && a.port !== 80 && a.port !== 443 ? ':' + a.port : ''}`
    const where = t(a.isProxy ? 'El proxy {h} pide usuario y clave' : '{h} pide usuario y clave', { h }) + (a.realm ? ` («${a.realm}»)` : '')
    auth.webContents.executeJavaScript(`ask(${JSON.stringify(where)})`).catch(() => {})
  }
  const endAuth = up => { const cb = authCb; authCb = null; auth.setVisible(false); wc.focus(); up ? cb?.(...up) : cb?.() } // sin datos, cancela

  // Herramientas de desarrollo
  const wipe = async () => { // Ctrl+Shift+Supr: datos de este origen y la caché HTTP de la sesión, y recarga
    const u = failed || wc.getURL(); if (!/^https?:/.test(u)) return note(t('Esta página no tiene datos de sitio'))
    const { origin, host } = new URL(u)
    await ses.clearStorageData({ origin }); await ses.clearCache()
    note(t('Datos de {h} borrados', { h: host }), 'ok'); reload()
  }
  const theme = to => { // prefers-color-scheme para todas las páginas: sistema → oscuro → claro
    const ths = ['system', 'dark', 'light']; nativeTheme.themeSource = to || ths[(ths.indexOf(nativeTheme.themeSource) + 1) % 3]
    paintAll(); note({ system: t('Esquema de color del sistema'), dark: 'prefers-color-scheme: dark', light: 'prefers-color-scheme: light' }[nativeTheme.themeSource], { id: 'tema' })
  }
  let sizeI = -1
  const nextSize = () => { // la página queda del tamaño elegido; el aviso del tamaño lo da el evento resize
    sizeI = (sizeI + 1) % SIZES.length; const [w, h, d = ''] = SIZES[sizeI], b = border ? 2 : 0
    if (d !== device) setDevice(d)
    if (full) { f11 = htmlFull = false; fullscreen() }
    if (win.isMaximized()) win.unmaximize()
    const pr = dt.pageRect(area), dw = area.width - pr.width, dh = area.height - pr.height // lo que ocupan las DevTools
    let tw = w + b + dw; if (ia.ancho(9999)) tw += Math.max(300, chatIA.pref().ancho) // y el chat con IA
    win.setContentSize(tw, h + topH() + b + dh)
  }
  const shot = async whole => { // Ctrl+Shift+S: lo visible de la página (con Alt, la página entera), al portapapeles y a ~/Imágenes/argonauta
    let png, cut = false, what = t('Captura')
    if (!whole) png = (await wc.capturePage()).toPNG()
    else try { ({ png, cut } = await fullShot(wc.debugger)); what = cut ? t('Página entera (recortada a 16384 px)') : t('Página entera') }
    catch (e) { return note(t('No se pudo capturar la página entera: {e}', { e: e.message }), 'err') }
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]).catch(() => {})
    const f = path.join(app.getPath('pictures'), 'argonauta', `argonauta-${new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '')}.png`)
    try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, png); note(t('{w} copiada y guardada en {f}', { w: what, f: home(f) }), 'ok') }
    catch (e) { note(t('{w} copiada; no se pudo guardar: {e}', { w: what, e: e.message }), 'warn') }
  }
  // Ctrl+Alt+M: lo visible de la página en móvil, tablet y escritorio, en tres archivos (en ~/Imágenes/argonauta)
  const SHOTS = [[...SIZES[0], 'movil'], [...SIZES[1], 'tablet'], [1440, 900, '', 'escritorio']]
  const shots = async () => {
    if (blank() || failed) return note(t('No hay una página para capturar'), 'warn')
    note(t('Capturando en móvil, tablet y escritorio…'), { id: 'responsive', ms: 6000 })
    let pngs; try { pngs = await responsive(wc.debugger, SHOTS.map(([w, h, d]) => [w, h, d])) }
    catch (e) { return note(t('No se pudieron hacer las capturas: {e}', { e: e.message }), { tono: 'err', id: 'responsive' }) }
    finally { if (active(sim())) emulate() } // vuelve la emulación de la ventana (móvil, tablet, red…)
    const stamp = new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, ''), dir = path.join(app.getPath('pictures'), 'argonauta')
    const files = SHOTS.map(([w, h, , n]) => path.join(dir, `responsive-${stamp}-${n}-${w}x${h}.png`))
    try { fs.mkdirSync(dir, { recursive: true }); files.forEach((f, i) => fs.writeFileSync(f, pngs[i])) }
    catch (e) { return note(t('No se pudieron guardar: {e}', { e: e.message }), { tono: 'err', id: 'responsive' }) }
    note(t('Capturas en móvil, tablet y escritorio ({s}) en {d}', { s: SHOTS.map(([w, h]) => `${w}×${h}`).join(', '), d: home(dir) }),
      { tono: 'ok', id: 'responsive', boton: t('Abrir carpeta'), accion: () => shell.showItemInFolder(files[0]) })
  }
  const rules = u => { // al empezar cada navegación: las reglas de mocks.json y bloqueos.json para esa URL (y encabezados.json)
    const l = mocksFor(u), b = blocksFor(u), d = dv.devUrl(u); mockN = blockN = 0; dv.rulesChanged(); if (/^https?:/.test(u)) mockBase = new URL(u).origin
    red.load(P)
    if (JSON.stringify([l, b, d]) !== JSON.stringify([mocks, blocked, dev])) { mocks = l; blocked = b; dev = d; emulate() }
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
    if (!noCors && !local(u)) return note(t('Desactivar CORS solo se permite en páginas de localhost'), 'warn')
    noCors = !noCors; mount(u); nav(u); note(noCors ? t('CORS desactivado en esta ventana (solo mientras siga en localhost)') : t('CORS activado'), { tono: noCors ? 'warn' : 'ok', id: 'cors' })
  }
  // También en la vista nueva que crea mount. Al empezar cada navegación cambian las reglas (mocks, bloqueos): si la página
  // cambia de proceso mientras se aplican, las órdenes fallan con "target closed" y se reintenta. Si la ventana se cerró
  // entretanto (la página ya no existe), no: wc.debugger lanzaría «Object has been destroyed»
  let emuP = Promise.resolve() // la última emulación pedida: recargar la espera (si no, apagar «sin conexión» y recargar al instante fallaba)
  const emulate = (n = 0) => {
    const w = wc; if (w.isDestroyed()) return
    emuP = cdp(w.debugger, sim()).catch(e => {
      if (w.isDestroyed() || w !== wc) return
      if (n < 5) return setTimeout(() => emulate(n + 1), 100)
      note(t('No se pudo simular: {e}', { e: e.message }), 'err')
    })
  }
  const settled = f => { const w = wc; Promise.race([emuP, new Promise(r => setTimeout(r, 1000))]).then(() => !w.isDestroyed() && w === wc && f()) }
  const setDevice = d => { device = d; emulate(); paintTitle() }
  const network = (n = (netI + 1) % NETS.length) => { // Ctrl+Shift+O: normal → 3G lento → sin conexión
    netI = n; emulate(); paintTitle(); note(n ? t('Red simulada: {r}', { r: NETS[n][0] }) : t('Red normal'), { id: 'red-sim' })
  }
  const cpu = (n = (cpuI + 1) % CPUS.length) => { // Ctrl+Shift+C: normal → 4× → 6× más lenta
    cpuI = n; emulate(); paintTitle(); note(n ? t('CPU {n} veces más lenta', { n: CPUS[n] }) : t('CPU normal'), { id: 'cpu' })
  }
  const region = (n = (regionI + 1) % REGIONS.length) => { // Ctrl+Shift+G: idioma y zona horaria
    regionI = n; emulate(); paintTitle()
    const [l, tz] = REGIONS[n]; note(n ? t('Idioma {l} · zona {z} (recarga para que la página lo tome entero)', { l, z: tz }) : t('Idioma y zona horaria del sistema'), { id: 'region' })
  }
  const lan = () => { // Ctrl+Shift+E: la URL de localhost con la IP de la red local, para abrirla en otro dispositivo
    const u = failed || wc.getURL(), ip = lanIp()
    if (!local(u)) return note(t('La URL de red es para páginas de localhost'), 'warn')
    if (!ip) return note(t('No hay una red local'), 'warn')
    const x = new URL(u); x.hostname = ip; clipboard.writeText(x.href).catch(() => {})
    let done = false; const c = net.connect({ host: ip, port: +x.port || (x.protocol === 'https:' ? 443 : 80), timeout: 500 })
    const say = up => { if (done) return; done = true; c.destroy()
      let img = ''; try { img = 'data:image/svg+xml;base64,' + Buffer.from(qr.svg(x.href)).toString('base64') } catch {} // para abrirla con la cámara del celular
      note(t('Copiada: {u}', { u: x.href }) + ' · ' + (up ? t('escanéala con el celular') : t('no responde en la red: ¿escucha solo en localhost? (p. ej. vite --host)')),
        { tono: up ? 'ok' : 'warn', id: 'lan', img, ms: 20000 }) }
    c.once('connect', () => say(true)).once('timeout', () => say(false)).once('error', () => say(false))
  }
  const top = () => {
    if (WAYLAND) return note(t('En Wayland no se puede: usa el menú de la ventana de tu escritorio (GNOME: Alt+Espacio)'), 'warn')
    win.setAlwaysOnTop(!win.isAlwaysOnTop()); paintTitle(); note(win.isAlwaysOnTop() ? t('Siempre encima') : t('Ya no está siempre encima'), { id: 'top' })
  }

  // Atajos: llegan de la página (inPage) y de las vistas internas
  let pass = '' // Ctrl+B o Ctrl+U reenviado a un editor de la página: esa vez no es un atajo
  const world = code => wc.executeJavaScriptInIsolatedWorld(1001, [{ code }]).catch(() => {})
  const editing = () => world('const a = document.activeElement; !!a && (a.isContentEditable || a.tagName === "IFRAME")')
  const keys = (e, i, inPage) => {
    if (sw.keyUp(i)) return // el Ctrl que se suelta con el visor abierto, si el foco aún no había pasado a él
    if (i.type !== 'keyDown') return
    const c = i.control || i.meta, k = i.key.toLowerCase()
    if (inPage && c && k === pass) { pass = ''; return }
    if (i.key === 'F12' || (c && i.shift && k === 'i')) dt.toggle(i.alt)
    else if (c && i.alt && k === 'n') dup()
    else if (c && i.alt && k === 'u') showSessions()
    else if (c && i.alt && !i.shift && k === 'p') showPerfiles()
    else if (c && i.alt && k === 'i') dv.toggleInfo()
    else if (c && i.alt && k === 'r') dv.report()
    else if (c && i.alt && !i.shift && k === 's') alm.toggle()
    else if (c && i.alt && !i.shift && k === 'l') ins.toggle()
    else if (c && i.alt && !i.shift && k === 'q') dv.showRequests()
    else if (c && i.alt && !i.shift && k === 'o') showOtro()
    else if (c && i.alt && !i.shift && k === 'k') showParams()
    else if (c && i.alt && !i.shift && k === 'm') shots()
    else if (c && i.alt && !i.shift && k === 'j') uti.toggle()
    else if (c && i.alt && !i.shift && k === 'a') ia.toggle()
    else if (c && !i.alt && !i.shift && k === 'j') des.toggle()
    else if (c && !i.alt && !i.shift && k === 'p') imp.toggle()
    else if (c && i.key === 'Tab') sw.step(i.shift ? -1 : 1, i.isAutoRepeat)
    else if (c && !i.shift && !i.alt && /^Digit[1-9]$/.test(i.code)) jump(+i.code[5]) // por la tecla, no el carácter
    else if (c && i.shift && k === 'p') pal.getVisible() ? hidePalette() : showPalette()
    else if (c && i.shift && k === 'n') blank() && !failed ? open('about:blank', true, { iso: true }) : open(failed || wc.getURL(), false, { iso: true })
    else if (c && i.shift && i.key === 'Delete') wipe()
    else if (c && i.shift && k === 'd') theme()
    else if (c && i.shift && k === 'm') nextSize()
    else if (c && i.shift && k === 's') shot(i.alt)
    else if (c && i.shift && k === 'o') network()
    else if (c && i.shift && k === 't') reopen()
    else if (c && i.shift && k === 'c') cpu()
    else if (c && i.shift && k === 'g') region()
    else if (c && i.shift && k === 'a') top()
    else if (c && i.shift && k === 'e') lan()
    else if (c && i.shift && k === 'x') cors()
    else if (c && i.shift && k === 'k') panel.toggle('extensiones')
    else if (c && i.shift && k === 'b') toggleList('marcadores')
    else if (c && !i.shift && k === 'd') showMark()
    else if (c && k === ',') panel.toggle()
    else if (c && !i.shift && k === 'h') toggleList('historial')
    else if (i.alt && !c && (i.key === 'ArrowLeft' || i.key === 'ArrowRight')) hist(i.key === 'ArrowLeft' ? -1 : 1)
    else if (c && k === 'r') i.shift ? hard() : reload()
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
    else if (c && k === 'n') fresh()
    else if (c && k === 'w') win.close()
    else if (c && k === 'u') panel.toggle('credenciales') // Ctrl+Shift+U
    else if (c && (k === '=' || k === '+' || k === '-' || k === '0')) zoom(k === '0' ? 0 : k === '-' ? -1 : 1)
    else if (i.key === 'F11') { f11 = !f11; fullscreen() }
    else if (i.key === 'F1') toggleHelp() // Ctrl+/ se quitó: queda para la página (comentar en editores web)
    else return
    e.preventDefault()
  }
  const users = show => { // inyecta el desplegable si hay usuarios para este host (o siempre, con Ctrl+U)
    const l = usersFor(wc.getURL()); if (!l.length && !show) return
    world(`(${picker})(${JSON.stringify(l.map(x => ({ n: String(x.nombre ?? x.usuario ?? ''), u: String(x.usuario ?? '') })))}, ${show}, ${loose()}, ${JSON.stringify(pickerT())})`)
  }

  // Guardar el inicio de sesión (guardar.js): solo en localhost y en los perfiles con nombre
  // Autocompletado de los campos (campos.js): en localhost con su perfil persistente y en los perfiles con nombre
  const recuerda = u => /^https?:/.test(u) && (!!own && ses === own || (isLocalSes(ses) && local(u)))
  const campos = () => { const u = wc.getURL(); if (recuerda(u)) world(`(${camposM.autocompletar})(${JSON.stringify(camposM.de(P).camposDe(new URL(u).host))}, ${camposM.activo()}, ${JSON.stringify(camposM.camposT())})`) }
  const camposCola = async () => { // lo que anotó la página: se envió un campo o se quitó una sugerencia
    let r; try { r = JSON.parse(await world(camposM.COLA)) } catch { return }
    if (!r?.q?.length || !camposM.activo() || !recuerda(`http://${r.host}/`)) return
    try { camposM.de(P).aplicar(r.host, r.q) } catch (e) { return console.error(`argonauta: ${e.message}`) }
    for (const w of wins) if (w !== me) w.campos?.() // las demás ventanas, al día
  }
  const canAsk = u => /^https?:/.test(u) && (local(u) || !!own) && !guardar.never(new URL(u).host, P)
  const watch = () => canAsk(wc.getURL()) && world(`(${guardar.watcher})()`)
  const sent = async () => { // la página envió un login: se lee lo capturado y se espera a ver si el formulario se va
    const u = wc.getURL(); if (!canAsk(u)) return
    let c; try { c = JSON.parse(await world('JSON.stringify(window.__argG?.cap || null)')) } catch {}
    if (!c?.p) return
    pend = { host: new URL(u).host, u: String(c.u || ''), p: String(c.p) }; settle(0)
  }
  const settle = n => { clearTimeout(pendT); pendT = setTimeout(async () => { // cada segundo, hasta 6: ¿sigue el formulario?
    if (!pend || wc.isDestroyed()) return
    const still = await world(guardar.STILL)
    if (!still) offer(); else if (n < 5) settle(n + 1); else pend = null // sigue ahí: el login falló
  }, 1000) }
  const offer = () => {
    const { host, u, p } = pend; pend = null
    const here = failed || wc.getURL(); if (!/^https?:/.test(here) || new URL(here).host !== host) return
    if (guardar.hasCred(host, u, p, P)) return // ya estaba guardado
    asking = { host, u, p }; clearTimeout(askT); askT = setTimeout(() => { asking = null; paintTitle() }, 120000); paintTitle()
  }
  const answer = k => { // los botones de la pregunta
    const a = asking; if (!a) return
    if (k === 'gcred') {
      try { note(guardar.saveCred(a.host, a.u, a.p, P) ? t('Clave de «{u}» actualizada en Credenciales', { u: a.u }) : t('«{u}» guardado en Credenciales · Ctrl+U lo ofrece en el login', { u: a.u || t('usuario') }), 'ok'); users(false) }
      catch (e) { note(t('No se pudo guardar: {e}', { e: e.message }), 'err') }
    } else if (k === 'gnunca') { guardar.neverAgain(a.host, P); note(t('No se preguntará más en {h}', { h: a.host })) }
    asking = null; clearTimeout(askT)
    paintTitle()
  }

  // La página: se vuelve a crear al cambiar de perfil (ventana en blanco -> localhost) o al activar/desactivar CORS
  const mount = (u, adopted) => {
    const had = dt.inside(); if (had) dt.close() // las DevTools de la página vieja: se vuelven a abrir en la nueva
    if (page) { endAuth(); win.contentView.removeChildView(page); wc.close() }
    if (adopted) { ses = adoptSes; page = new WebContentsView({ webContents: adopted }) }
    else { ses = iso || own || sessionFor(u); page = new WebContentsView({ webPreferences: { session: ses, webSecurity: !noCors } }) }
    const w = wc = page.webContents, wid = w.id
    descargas.vigilar(ses, P); red.watch(ses, wid, (k, d) => w === wc && dv.netEvent(k, d), P); w.once('destroyed', () => red.unwatch(wid))
    w.on('destroyed', () => { if (w !== wc || win.isDestroyed()) return; muerta = true; if (saliendo) salir = true; win.close() }) // window.close() desde la página
    win.contentView.addChildView(page, 1); page.setBackgroundColor(u === 'about:blank' ? '#161618' : '#fff')
    wc.on('before-input-event', (e, i) => keys(e, i, true)); if (active(sim())) emulate()
    wc.debugger.on('message', (e, method, p) => {
      if (method === 'Fetch.requestPaused') mock(w, p)
      else if (method === 'Network.loadingFailed' && p.blockedReason === 'inspector') blockN++, paintSoon() // bloqueada por bloqueos.json
      if (dev) dv.cdp(w, method, p) // peticiones, WebSocket y errores con su stack (problemas.js)
    })
    wc.on('did-start-navigation', (e, ...a) => { const url = e.url ?? a[0], same = e.isSameDocument ?? a[1], main = e.isMainFrame ?? a[2]
      if (main && !same && !url.startsWith('data:')) rules(url)
      if (main && !same) dv.navStart()
      if (main && !same) leave({ preventDefault() {} }, url) }) // atrás/adelante y las demás que no pasan por will-navigate: la vista se cierra igual
    const leave = (e, url, main = true) => { // sin CORS no se sale de localhost: al irse, se reactiva
      if (!noCors || !main || local(url) || url.startsWith('data:')) return
      e.preventDefault(); noCors = false; setImmediate(() => { mount(url); nav(url); note(t('CORS activado de nuevo: la página salió de localhost'), 'warn') })
    }
    wc.on('will-navigate', (e, ...a) => leave(e, e.url ?? a[0]))
    wc.on('will-redirect', (e, ...a) => leave(e, e.url ?? a[0], e.isMainFrame ?? a[2]))
    const corta = s => s.replace(/^\w+:\/\/(www\.)?|^www\.|\/$/gi, '')
    const keep = u => { // historial del perfil (no las aisladas ni con --temp); sin <title>, Chromium da la URL como título
      if (iso || process.argv.includes('--temp')) return
      const ti = wc.getTitle(); remember(u, corta(u).startsWith(corta(ti)) ? '' : ti)
    }
    wc.on('did-navigate', (e, u, code, text) => {
      const data = u.startsWith('data:'); if (u !== 'about:blank') cargo = true; failed = data ? errs.get(u) ?? failed : null; dv.navigated(u, data)
      pageTitle = '' // si la página nueva tiene <title>, llega después (page-title-updated)
      status = data ? 0 : code; statusText = text || ''; keep(u); ia.navego()
      if (asking && !data && (!/^https?:/.test(u) || new URL(u).host !== asking.host)) asking = null // se fue del sitio: ya no pregunta
      paintTitle()
    })
    wc.on('did-navigate-in-page', (e, u, main) => main && (keep(u), paintTitle())) // rutas de SPA (pushState) y #hash
    wc.on('did-start-loading', () => paintTitle()); wc.on('did-stop-loading', () => paintTitle()) // barra de carga y botón de recargar/detener
    wc.on('did-fail-load', (e, code, desc, u, main) => { // -3 = navegación cancelada (no es un error real)
      if (main && code !== -3 && !u.startsWith('data:')) showError(u, t('No se pudo abrir la página'), why(code), `${desc} (${code})`)
    })
    wc.on('render-process-gone', (e, d) => { // sin esto la ventana queda en blanco
      if (w !== wc || d.reason === 'clean-exit' || win.isDestroyed()) return
      showError(failed || w.getURL(), t('La página se cayó'), d.reason === 'oom' ? t('El proceso de la página se quedó sin memoria.')
        : t('El proceso de la página terminó de golpe.'), `render-process-gone: ${d.reason} (${d.exitCode})`)
    })
    wc.on('login', (e, d, a, cb) => { e.preventDefault(); askAuth(cb, a) })
    wc.on('zoom-changed', (e, d) => zoom(d === 'in' ? 1 : -1)) // Ctrl+rueda
    wc.on('found-in-page', (e, r) => r.matches !== undefined && find.webContents.executeJavaScript(`count(${r.activeMatchOrdinal | 0}, ${r.matches | 0})`).catch(() => {}))
    wc.on('did-finish-load', () => { if (finding && findText) search(findText); if (!w.getURL().startsWith('data:')) dv.loaded(w), alm.loaded(), ins.loaded() })
    wc.on('enter-html-full-screen', () => { htmlFull = true; fullscreen() })
    wc.on('leave-html-full-screen', () => { htmlFull = false; fullscreen() })
    wc.on('dom-ready', () => { // al volver a una entrada del historial (una ventana reabierta) Chromium no avisa del título: ya lo tenía
      const w = wc, u = w.getURL(); if (pageTitle || failed) return
      w.executeJavaScriptInIsolatedWorld(1001, [{ code: 'document.title' }]).then(ti => { if (ti && w === wc && !pageTitle && u === w.getURL()) { pageTitle = ti; keep(u); paintTitle() } }).catch(() => {})
    })
    wc.on('dom-ready', () => { users(false); watch(); campos(); imp.preparar() })
    wc.on('console-message', (e, ...a) => { // arg:login:<i>[:s] = el usuario eligió (y :s, enviar el formulario)
      const text = String(e.message ?? a[1]), src = (e.sourceId ?? a[3]) ? `${e.sourceId ?? a[3]}:${e.lineNumber ?? a[2]}` : ''
      if (dv.consoleMsg(text, (e.level ?? a[0]) === 'error' || a[0] === 3, src, dev)) return // los errores se cuentan; los de CORS avisan
      if (text === 'arg:enviado') return sent() // un login enviado (guardar.js)
      if (text === 'arg:imprimir') return imp.show() // window.print() sin impresoras (imprimir.js)
      if (text === 'arg:campos') return camposCola() // campos.js
      const m = /^arg:login:(\d+)(:s)?$/.exec(text), x = m && usersFor(wc.getURL())[m[1]]
      if (x) world(`__arg.fill(${JSON.stringify(String(x.usuario ?? ''))}, ${JSON.stringify(String(x.clave ?? ''))}, ${!!m[2]})`)
    })
    // window.open con tamaño (OAuth, pagos…): un popup de verdad, que se cierra con esta ventana. Lo demás (window.open sin
    // tamaño, target=_blank también en formularios POST, rueda, Ctrl/Shift+clic): otra ventana de argonauta que adopta la
    // página ya creada, así conserva el POST (reportes de Jasper y similares), window.opener y el nombre de la ventana
    wc.setWindowOpenHandler(({ disposition, features }) => {
      if (disposition === 'new-window' && features) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, backgroundColor: '#fff' } }
      // foreground-tab: la decidió la página (target=_blank, window.open); background-tab y new-window: rueda, Ctrl/Shift+clic
      const from = disposition === 'foreground-tab' ? me : null
      return { action: 'allow', createWindow: o => {
        open('', false, { ...(own ? { perfil } : iso ? { iso } : {}), adopt: o.webContents, ses, parent: from })
        // Electron cierra la hija cuando la página madre se destruye (current-render-view-deleted): al cerrar la pantalla
        // del sistema se cerraba su reporte de Jasper. Se quita ese oyente, que agrega justo después de createWindow
        const keep = wc.listeners('current-render-view-deleted')
        setTimeout(() => { if (!wc.isDestroyed()) for (const l of wc.listeners('current-render-view-deleted')) if (!keep.includes(l)) wc.removeListener('current-render-view-deleted', l) })
        return o.webContents
      } }
    })
    wc.on('did-create-window', p => win.once('closed', () => p.isDestroyed() || p.close()))
    wc.on('context-menu', (e, p) => contextMenu(win, wc, p, { hist, reload, twin, devtools: () => dt.open(), guardar: u => des.guardar(wc, u) }))
    wc.on('did-finish-load', () => setTimeout(snap, 800)) // la miniatura del visor de ventanas, ya pintada
    wc.on('page-title-updated', (e, ti, explicit) => { pageTitle = explicit ? ti : ''; keep(wc.getURL()); paintTitle() }) // sin <title>, Chromium da la URL
    layout(); if (had) dt.open(had)
  }
  const nav = u => { // desde una ventana en blanco, cambia de perfil si la URL lo pide (p. ej. localhost)
    u = fix(u); failed = null
    if (noCors && !local(u)) { noCors = false; mount(u); note(t('CORS activado de nuevo: la página salió de localhost'), 'warn') }
    else if (!iso && !own && blank() && sessionFor(u) !== ses) mount(u)
    const w = wc; page.setBackgroundColor('#fff')
    if (bar.getVisible()) { bar.setVisible(false); wc.focus() } // la barra fija de la ventana en blanco
    ready(ses).then(() => w.isDestroyed() || w.loadURL(u).catch(() => {})) // espera a las extensiones; un fallo de carga no es fatal
  }

  // Mensajes y teclas de las vistas internas
  const onEsc = (v, close) => v.webContents.on('before-input-event', (e, i) => i.type === 'keyDown' && i.key === 'Escape' ? close() : keys(e, i))
  title.webContents.on('before-input-event', keys)
  setups.set(HELP, v => { onEsc(v, toggleHelp); msg(v, m => m === 'arg:help' && toggleHelp()) })
  setups.set(AUTH, v => { onEsc(v, () => endAuth()); msg(v, m => { if (m.startsWith('arg:auth:')) try { endAuth(JSON.parse(m.slice(9))) } catch {} }) })
  setups.set(FIND, v => { msg(v, m => m.startsWith('arg:find:') && search(JSON.parse(m.slice(9)))); v.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') hideFind()
    else if (i.key === 'Enter') search(findText, true, i.shift)
    else return keys(e, i)
    e.preventDefault()
  }) })
  setups.set(BAR, v => {
    v.webContents.on('before-input-event', (e, i) => {
      if (i.type !== 'keyDown') return
      if (i.key === 'Escape') hideBar()
      else if (i.key === 'Enter') go()
      else return keys(e, i)
    })
    // Los botones del inicio (barra.html)
    const cmd = { paleta: () => showPalette(), marcadores: () => showMarks(), historial: () => showHist(), perfil: () => showPerfiles(), ajustes: () => panel.open('general') }
    msg(v, m => m === 'arg:bar' ? idle() || hideBar() : m === 'arg:go' ? go() : m === 'arg:restaurar' ? restoreLast()
      : m.startsWith('arg:cmd:') ? cmd[m.slice(8)]?.()
      : m.startsWith('arg:nueva:') ? twin(fix(JSON.parse(m.slice(10))))
      : m.startsWith('arg:forget:') && forget(JSON.parse(m.slice(11))))
  })
  const msg = (v, f) => v.webContents.on('console-message', (e, ...a) => f(e.message ?? a[1]))

  // Paleta de comandos (Ctrl+Shift+P): [nombre, atajo, acción, otras palabras para encontrarla]. Lo último usado, primero
  // Otras ventanas de argonauta (de este proceso): Ctrl+Tab / Ctrl+Shift+Tab, o «Ir a» en la paleta
  const tree = () => { // [ventana, profundidad]: cada una seguida de las que abrió su página (si la madre se cerró, va suelta)
    const l = [...wins], out = []
    const add = (w, d) => { out.push([w, d]); for (const c of l) if (c.parent === w) add(c, d + 1) }
    for (const w of l) if (!w.parent || !wins.has(w.parent)) add(w, 0)
    return out
  }
  const jump = n => { const w = [...wins].find(x => x.n === n); if (!w) return note(t('No hay ventana {n}', { n })); if (w !== me) w.focus() }
  const isoWin = () => blank() && !failed ? open('about:blank', true, { iso: true }) : open(failed || wc.getURL(), false, { iso: true })
  // Paleta de comandos: [nombre, atajo, acción, otras palabras, categoría]. Sin buscar se ven por categoría, en este orden
  const CMDS = Object.entries({
    [t('Navegar')]: [
      [t('Abrir una URL'), 'Ctrl+L', showBar, 'barra direccion ir navegar'],
      [t('Atrás'), 'Alt+←', () => hist(-1), 'volver'],
      [t('Adelante'), 'Alt+→', () => hist(1), ''],
      [t('Recargar'), 'Ctrl+R', reload, 'refrescar'],
      [t('Recargar sin caché'), 'Ctrl+Shift+R', hard, 'refrescar forzar'],
      [t('Buscar en la página'), 'Ctrl+F', showFind, 'texto encontrar'],
      [t('Abrir esta ruta en otro host o puerto'), 'Ctrl+Alt+O', () => showOtro(), 'ruta path host puerto port staging produccion entorno cambiar'],
      [t('Parámetros guardados de este host: prenderlos o apagarlos en la URL'), 'Ctrl+Alt+K', () => showParams(), 'params query debug lang parametros guardados interruptor'],
      [t('Descargas: abrir, mostrar en la carpeta o volver a descargar'), 'Ctrl+J', () => des.toggle(), 'bajar archivos reportes download pdf excel'],
      [t('Imprimir o guardar como PDF'), 'Ctrl+P', () => imp.show(), 'impresora print exportar reporte papel'],
      [t('Historial: buscar y abrir'), 'Ctrl+H', () => showHist(), 'visitas historial'],
      [t('Buscar en marcadores'), 'Ctrl+Shift+B', () => showMarks(), 'favoritos bookmarks abrir'],
      [t('Guardar en marcadores o editarlo: nombre, URL y carpeta'), 'Ctrl+D', () => showMark(), 'marcador favorito bookmark carpeta estrella editar renombrar'],
    ],
    [t('Ventanas')]: [
      [t('Ventana nueva en blanco (en este perfil)'), 'Ctrl+N', () => fresh(), ''],
      [t('Ventana aislada con esta página'), 'Ctrl+Shift+N', isoWin, 'incognito privada sesion'],
      [t('Otra ventana con esta página'), 'Ctrl+Alt+N', dup, 'duplicar copia'],
      [t('Siguiente ventana'), 'Ctrl+Tab', () => sw.direct(1), 'cambiar alternar visor'],
      [t('Ventana anterior'), 'Ctrl+Shift+Tab', () => sw.direct(-1), 'cambiar alternar visor'],
      [t('Cerrar la ventana'), 'Ctrl+W', () => win.close(), 'salir'],
      [t('Reabrir la última ventana cerrada'), 'Ctrl+Shift+T', () => reopen(), 'deshacer recuperar restaurar'],
      [t('Restaurar las ventanas de la última vez'), '', () => { restored = false; restoreLast() }, 'sesion anterior recuperar abrir'],
      [t('Siempre encima'), 'Ctrl+Shift+A', top, 'fijar'],
    ],
    [t('Perfiles y sesiones')]: [
      [t('Ventana nueva en otro perfil (o crear uno)'), 'Ctrl+Alt+P', () => showPerfiles(), 'perfil profile trabajo cliente proyecto cuenta'],
      [t('Sesiones guardadas de este sitio: cambiar de usuario o guardar la actual'), 'Ctrl+Alt+U', () => showSessions(), 'usuario login cuenta cookies rol perfil'],
      [t('Usuarios de prueba del login'), 'Ctrl+U', () => users(true), 'credenciales rellenar entrar'],
      [t('Borrar los datos de este sitio'), 'Ctrl+Shift+Supr', wipe, 'cookies storage cache limpiar'],
    ],
    [t('Desarrollo')]: [
      [t('DevTools'), 'F12', () => dt.toggle(), 'inspeccionar consola herramientas'],
      [t('DevTools: a la derecha, abajo, a la izquierda o en otra ventana'), 'Alt+F12', () => dt.nextSide(), 'acoplar lado dock'],
      [t('Información de la página: carga, Web Vitals, servidor, framework, almacenamiento'), 'Ctrl+Alt+I', () => dv.toggleInfo(), 'permisos cookies rendimiento tiempo lcp cls cookies storage react vue'],
      [t('Herramientas de desarrollo: el menú de la llave, con sus atajos'), '', () => her.toggle(), 'llave herramientas tools menu atajos'],
      [t('Utilidades: JSON, Base64, JWT, hash, UUID, fechas, colores, regex, comparar textos…'), 'Ctrl+Alt+J', () => uti.toggle(), 'it-tools extras convertir generar encode decode codificar decodificar url html timestamp unix epoch color hex rgb contraseña password token qr lorem diff camelcase snake md5 sha256 hmac binario typescript interface csv excel cron crontab scrypt firmar datos falsos fake'],
      [t('Chat con IA al lado de la página: abrir o cerrar'), 'Ctrl+Alt+A', () => ia.toggle(), 'ai asistente inteligencia artificial preguntar'],
      [t('Agente: Claude Code programa en la carpeta de tu proyecto'), '', () => ia.ver('agente'), 'ai ia claude code programar agente'],
      [t('Chat web: Claude, ChatGPT, Copilot o Gemini al lado de la página'), '', () => ia.ver('web'), 'ai ia chatgpt gpt copilot gemini claude preguntar'],
      [t('Peticiones: las últimas fetch y XHR, para copiarlas como curl o fetch o repetirlas'), 'Ctrl+Alt+Q', () => dv.showRequests(), 'red api fetch xhr curl repetir network peticiones recientes'],
      [t('Problemas: peticiones que fallaron (respuesta y curl) y errores de la consola (con su stack)'), '', () => dv.showDetails(), 'errores red api fetch xhr 500 respuesta excepciones consola stack'],
      [t('Inspector de la URL: partes, parámetros, JWT y copiar como curl o fetch'), 'Ctrl+Alt+L', () => ins.toggle(), 'url params query parametros curl fetch jwt token decodificar copiar'],
      [t('Almacenamiento: ver y editar localStorage, sessionStorage y cookies'), 'Ctrl+Alt+S', () => alm.toggle(), 'storage cookies localstorage sessionstorage editar valores token'],
      [t('Reporte de error: captura, información, errores y peticiones en Markdown'), 'Ctrl+Alt+R', () => dv.report(), 'bug ticket issue copiar compartir'],
      [t('Copiar la URL de red'), 'Ctrl+Shift+E', lan, 'ip celular otro dispositivo'],
      [t('Nombre de este puerto de localhost (en la marca verde)'), '', () => nameIt(), 'alias proyecto etiqueta renombrar'],
    ],
    [t('Simular')]: [
      [t('Tamaño: móvil, tablet o escritorio'), 'Ctrl+Shift+M', nextSize, 'movil celular responsive dispositivo'],
      [t('Esquema de color: sistema, oscuro o claro'), 'Ctrl+Shift+D', () => theme(), 'dark light modo prefers-color-scheme'],
      [t('Red: normal, 3G lento o sin conexión'), 'Ctrl+Shift+O', () => network(), 'offline lenta conexion'],
      [t('CPU lenta: normal, 4× o 6×'), 'Ctrl+Shift+C', () => cpu(), 'procesador rendimiento'],
      [t('Región: idioma y zona horaria'), 'Ctrl+Shift+G', () => region(), 'locale hora pais'],
      [t('Activar o desactivar CORS'), 'Ctrl+Shift+X', cors, 'seguridad'],
    ],
    [t('Capturas')]: [
      [t('Captura de lo visible'), 'Ctrl+Shift+S', () => shot(false), 'screenshot pantallazo imagen'],
      [t('Captura de la página entera'), 'Ctrl+Shift+Alt+S', () => shot(true), 'screenshot pantallazo imagen completa'],
      [t('Capturas en móvil, tablet y escritorio'), 'Ctrl+Alt+M', () => shots(), 'responsive screenshot pantallazo tamaños diseño'],
    ],
    [t('Vista')]: [
      [t('Acercar'), 'Ctrl+=', () => zoom(1), 'zoom'],
      [t('Alejar'), 'Ctrl+-', () => zoom(-1), 'zoom'],
      [t('Zoom al 100 %'), 'Ctrl+0', () => zoom(0), 'restablecer'],
      [t('Pantalla completa'), 'F11', () => { f11 = !f11; fullscreen() }, ''],
      [t('Borde fino'), 'Ctrl+B', () => { border = !border; layout() }, 'marco'],
      [t('URL junto al título: siempre, al cambiar o nunca'), 'Ctrl+Shift+L', () => ajustes.setUrlMode(MODES[(MODES.indexOf(ajustes.urlMode) + 1) % 3]), 'barra titulo'],
    ],
    [t('Ajustes')]: [
      [t('Ajustes'), 'Ctrl+,', () => panel.open(panel.last), 'configuracion preferencias'],
      [t('Ajustes › General'), '', () => panel.open('general'), 'configuracion escritorio carpeta'],
      [t('Ajustes › Perfiles: crear, renombrar, borrar y sincronizar con git'), '', () => panel.open('perfiles'), 'perfil profile sync git repo maquinas sincronizar'],
      [t('Personalizar la barra: mostrar u ocultar botones'), '', () => panel.open('general'), 'barra titulo botones iconos ocultar'],
      [t('Ajustes › Búsqueda: elegir el buscador o agregar otro'), '', () => panel.open('busqueda'), 'duckduckgo google bing brave ecosia motor buscar'],
      [t('Ajustes › Historial: borrar visitas o todo'), '', () => panel.open('historial'), 'visitas limpiar'],
      [t('Ajustes › Marcadores: organizar en carpetas'), '', () => panel.open('marcadores'), 'favoritos bookmarks carpetas renombrar'],
      [t('Ajustes › Credenciales'), 'Ctrl+Shift+U', () => panel.open('credenciales'), 'usuarios claves login'],
      [t('Ajustes › Autocompletado: ver y borrar lo guardado en los campos'), '', () => panel.open('campos'), 'formularios sugerencias olvidar valores autocompletar'],
      [t('Ajustes › Sesiones guardadas: renombrar o borrar'), '', () => panel.open('sesiones'), 'usuarios cookies login administrar'],
      [t('Ajustes › Extensiones'), 'Ctrl+Shift+K', () => panel.open('extensiones'), 'react vue redux devtools'],
      [t('Ajustes › Mocks de API'), '', () => panel.open('mocks'), 'respuestas falsas fetch'],
      [t('Ajustes › URLs bloqueadas'), '', () => panel.open('bloqueos'), 'bloquear peticiones'],
      [t('Ajustes › Descargas: preguntar o guardar directo, carpeta por sitio y PDF'), '', () => panel.open('descargas'), 'download carpeta guardar bajar reportes'],
      [t('Ajustes › IA: agente, chat web y su botón'), '', () => panel.open('chatia'), 'ai ia inteligencia artificial claude code chatgpt copilot gemini apagar ocultar boton'],
      [t('Ajustes › Encabezados extra por host'), '', () => panel.open('encabezados'), 'headers authorization token tenant cabeceras'],
      [t('Ajustes › Acerca de: versión y repositorio'), '', () => panel.open('acerca'), 'informacion version autor github licencia'],
    ],
    [t('Ayuda')]: [
      [t('Ayuda: los atajos'), 'F1', toggleHelp, 'teclas'],
      [t('Bienvenida: el recorrido inicial y la configuración'), '', () => showWelcome(), 'tour inicio primeros pasos ayuda'],
      [t('Novedades de esta versión'), '', () => showWelcome(true), 'nuevo cambios version perfiles sync'],
    ],
  }).flatMap(([c, l]) => l.map(x => [...x, c]))

  // Herramientas de desarrollo (la llave de la barra de título, herramientas.js): [título, [[id, nombre, ayuda, atajo, acción,
  // pestañas]]]. Una entrada por ventana: si tiene pestañas, [[nombre, acción]], van debajo de ella como botones
  const TOOLS = [
    [t('Inspeccionar'), [
      ['dt', t('DevTools'), t('Consola, elementos, red; dentro de la ventana'), 'F12', () => dt.toggle()],
      ['peticiones', t('Peticiones y errores'), t('Las últimas fetch y XHR (copiar como curl o fetch, repetir), las que fallaron y los errores de la consola, con su stack'), 'Ctrl+Alt+Q', () => dv.showRequests(), [
        [t('Peticiones'), () => dv.showRequests()], [t('Fallidas'), () => dv.showDetails()], [t('Errores de la consola'), () => dv.showErrors()]]],
      ['almacen', t('Almacenamiento'), t('Ver y editar localStorage, sessionStorage y cookies'), 'Ctrl+Alt+S', () => alm.toggle(), [
        ['localStorage', () => alm.show('local')], ['sessionStorage', () => alm.show('session')], [t('Cookies'), () => alm.show('cookie')]]],
    ]],
    [t('URL'), [
      ['url', t('Inspector de la URL'), t('Partes, parámetros, JWT; copiar como curl o fetch'), 'Ctrl+Alt+L', () => ins.toggle()],
      ['params', t('Parámetros guardados'), t('Prender o apagar ?debug=true y otros de este host'), 'Ctrl+Alt+K', () => showParams()],
      ['otro', t('Abrir en otro host o puerto'), t('La misma ruta en staging, otro puerto…'), 'Ctrl+Alt+O', () => showOtro()],
      ['red', t('Copiar la URL de red'), t('Para abrirla desde el celular u otro equipo'), 'Ctrl+Shift+E', lan],
    ]],
    [t('Sitio'), [
      ['sesiones', t('Sesiones guardadas'), t('Cambiar de usuario o guardar la sesión actual'), 'Ctrl+Alt+U', () => showSessions()],
      ['borrar', t('Borrar los datos de este sitio'), t('Cookies, storage y caché; recarga'), 'Ctrl+Shift+Supr', wipe],
    ]],
    [t('Compartir'), [
      ['reporte', t('Reporte de error'), t('Captura, información, errores y peticiones en Markdown'), 'Ctrl+Alt+R', () => dv.report()],
      ['capturas', t('Capturas en móvil, tablet y escritorio'), t('Una por tamaño, sin barras'), 'Ctrl+Alt+M', () => shots()],
    ]],
  ]

  const used = [] // índices de CMDS, lo último usado primero (mientras dure la ventana)
  let others = [] // las ventanas que se ofrecen en la paleta, en el orden en que se mostraron
  let palMode = '', sesList = [], sesUrl = '' // palMode 'ses': la paleta muestra las sesiones guardadas del sitio; 'perfil', los perfiles
  const showPalette = () => {
    palMode = ''; bar.setVisible(false); mkv.setVisible(false); panel.hide()
    const recent = used.slice(0, 5), order = [...recent, ...CMDS.keys()].filter((x, j, l) => l.indexOf(x) === j) // los 5 últimos usados, en «Recientes»
    const tr = tree().filter(([w]) => w !== me); others = tr.map(([w]) => w) // primero, para saltar rápido; en árbol
    const go = tr.map(([w, d], j) => ({ i: 'w' + j, n: t('Ir a: {n} · {t}', { n: w.n, t: w.title() || t('ventana en blanco') }), k: w.n <= 9 ? `Ctrl+${w.n}` : '', a: `ventana window ${w.url()}`, d, g: t('Ventanas abiertas') }))
    mkv.setVisible(false); pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify([...go, ...order.map(j => ({ i: 'c' + j, n: CMDS[j][0], k: CMDS[j][1], a: CMDS[j][3], g: CMDS[j][4], r: recent.includes(j) }))])})`).catch(() => {})
  }
  const hidePalette = () => { pal.setVisible(false); rest() }
  // Sesiones guardadas (Ctrl+Alt+U), en la paleta: elegir una la carga y recarga; escribir un nombre guarda la actual
  const showSessions = () => {
    const u = failed || blank() ? '' : wc.getURL()
    if (!/^https?:/.test(u)) return note(t('Las sesiones son de un sitio: abre primero la página'), 'warn')
    palMode = 'ses'; sesUrl = u; sesList = sesiones.listFor(u)
    bar.setVisible(false); mkv.setVisible(false); panel.hide()
    const host = new URL(u).host, items = sesList.map((n, j) => ({ i: 'z' + j, n: t('Cambiar a «{n}»', { n }), nombre: n, k: '', a: n, del: true }))
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: t('Sesiones de {h}: elige una, o escribe un nombre para guardar la actual', { h: host }),
      nuevo: t('Guardar la sesión actual como «%»'), reemplazar: t('Reemplazar «%» con la sesión actual'),
      vacio: t('Escribe un nombre (p. ej. admin) para guardar la sesión actual'),
      pie: t('Enter usa o guarda · Shift+Supr borra · Ajustes › Sesiones para renombrar'),
    })})`).catch(() => {})
  }
  // Ventana en otro perfil (Ctrl+Alt+P), en la paleta: elegir uno abre una ventana en blanco en él; escribir un nombre nuevo lo crea
  let pfList = []
  const showPerfiles = () => {
    palMode = 'perfil'; pfList = perfilesLista()
    bar.setVisible(false); mkv.setVisible(false); panel.hide()
    const items = pfList.map((p, j) => ({ i: 'p' + j, n: p.n || t('principal'), nombre: p.n || 'principal', k: p.n === P ? t('esta ventana') : '', a: p.n ? '' : 'localhost' }))
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: t('Ventana nueva en el perfil… (o escribe un nombre para crear uno)'), nuevo: t('Crear el perfil «%» y abrir una ventana'), reemplazar: '',
      vacio: t('Escribe un nombre (p. ej. trabajo) para crear un perfil'), pie: t('Enter abre una ventana · Ajustes › Perfiles para renombrar, borrar y sincronizar'),
    })})`).catch(() => {})
  }
  const saveSession = name => sesiones.save(wc, ses, sesUrl, name)
    .then(n => note(t(n === 1 ? 'Sesión «{s}» guardada: 1 cookie y el storage · Ctrl+Alt+U para volver a ella' : 'Sesión «{s}» guardada: {n} cookies y el storage · Ctrl+Alt+U para volver a ella', { s: name, n }), 'ok'))
    .catch(e => note(t('No se pudo guardar la sesión: {e}', { e: e.message }), 'err'))
  const loadSession = name => { const w = wc
    sesiones.load(w, ses, sesUrl, name).then(() => { if (!w.isDestroyed()) dv.ours(), w.reload(); note(t('Sesión «{s}»', { s: name }), 'ok') })
      .catch(e => note(t('No se pudo cambiar de sesión: {e}', { e: e.message }), 'err')) }
  // Una ventana guardada vuelve a su perfil: si lo tiene otro argonauta, la abre él (sin su historial de atrás y adelante);
  // si ya no existe, se dice. Nunca en otro perfil
  const devolver = r => {
    const n = r.perfil || '', d = n ? path.join(PERFILES, n) : LOCAL
    if (n && !fs.existsSync(d)) { note(t('El perfil «{n}» ya no existe: no se reabrió {u}', { n, u: r.url }), 'warn'); return false }
    if ((n || persist(r.url)) && holder(d)) abrirEn(n, r.url)
    else open(r.url, false, { ...(n ? { perfil: n } : {}), restore: r.entries && r })
    return true
  }
  const restoreLast = () => { // las ventanas de la última vez; la ventana en blanco desde la que se pidió, se cierra
    const s = !restored && ventanas.last(P); restored = true
    if (!s) return note(t('No hay ventanas de la última vez para restaurar'))
    const n = s.list.filter(r => typeof r?.url === 'string' && devolver(r)).length
    if (n && idle()) win.close()
  }
  const ultimas = () => restored || !idle() || wins.size !== 1 ? null : ventanas.last(P) // en la ventana en blanco, si es la única y aún no se restauró
  const lastOffer = () => { // el botón del inicio: si se encendió en los ajustes, o tras reiniciar. perfil: el de todas, si no es este
    const s = ultimas(); if (!s || !(ajustes.prefs.restaurar === true || s.reinicio)) return null
    const p = s.list[0].perfil || ''; return { n: s.list.length, fecha: s.fecha, perfil: p !== P && s.list.every(r => (r.perfil || '') === p) ? p : '' }
  }
  const reopen = () => {
    if (!closedWins.length && ultimas()) return restoreLast()
    const r = closedWins.pop(); if (!r) return note(t('No hay ventanas cerradas para reabrir'))
    devolver(r)
  }
  // «Abrir esta ruta en…» (Ctrl+Alt+O, la paleta o el inspector), en la paleta: los orígenes conocidos (historial de
  // localhost, ventanas abiertas, marcadores, nombres de puertos), lo más reciente primero; escribir un host, un
  // host:puerto o solo un puerto también vale. Navega a ese origen con la misma ruta, query y hash
  let otroUrl = '', otroList = []
  const origenDe = s => { // lo escrito: «8080», «localhost:8080», «staging.x.com» o una URL entera
    const cur = new URL(otroUrl); s = s.trim().replace(/\/+$/, ''); if (!s) return ''
    if (/^\d{1,5}$/.test(s)) return `${cur.protocol}//${cur.hostname}:${s}`
    if (!/^[a-z][\w+.-]*:\/\//i.test(s)) s = (local('http://' + s) || /^[\d.]+(:\d+)?$/.test(s) ? 'http://' : cur.protocol + '//') + s
    try { const o = new URL(s).origin; return o === 'null' ? '' : o } catch { return '' }
  }
  const showOtro = () => {
    const u = failed || (blank() ? '' : wc.getURL())
    if (!/^https?:/.test(u)) return note(t('Abre primero una página: se abre su ruta en otro host'), 'warn')
    otroUrl = u; palMode = 'otro'
    const cur = new URL(u).origin, seen = new Set([cur]), add = x => { try { const o = new URL(x).origin; if (/^https?:/.test(o) && !seen.has(o)) seen.add(o), otroList.push(o) } catch {} }
    otroList = []
    for (const w of wins) w !== me && add(w.url())
    for (const x of visits()) if (P || local(x.u)) add(x.u) // en el principal, los externos serían ruido
    for (const h of Object.keys(prefsP.prefs.nombres || {})) add('http://' + h)
    for (const x of marcadores.flat()) add(x.u)
    const ruta = u.slice(cur.length) || '/'
    const items = otroList.map((o, j) => { const nm = local(o) && portName(o); return { i: 'o' + j, n: o.replace(/^https?:\/\//, '') + ruta, k: nm || '', a: o + ' ' + (nm || '') } })
    bar.setVisible(false); mkv.setVisible(false); panel.hide()
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: t('Abrir {r} en… (elige un host o escribe uno: 8080, localhost:3000, staging.ejemplo.com)', { r: ruta.length > 40 ? ruta.slice(0, 40) + '…' : ruta }),
      nuevo: t('Abrir la ruta en «%»'), reemplazar: t('Abrir la ruta en «%»'),
      vacio: t('No hay otros hosts conocidos: escribe uno (8080, localhost:3000, staging.ejemplo.com)'), pie: t('Enter abre aquí · la misma ruta, query y hash'),
    })})`).catch(() => {})
  }
  const goOtro = o => {
    if (!o) return note(t('No es un host válido'), 'warn')
    const cur = new URL(otroUrl).origin; nav(o + otroUrl.slice(cur.length))
  }
  // Parámetros guardados del host (Ctrl+Alt+K, la paleta; también en el inspector), en la paleta: elegir uno lo prende
  // o lo apaga en la URL y navega; escribir «clave=valor» lo guarda y lo agrega. Shift+Supr lo olvida (params.json)
  let parUrl = '', parList = []
  const showParams = () => {
    const u = failed || (blank() ? '' : wc.getURL())
    if (!/^https?:/.test(u)) return note(t('Los parámetros guardados son de un sitio: abre primero la página'), 'warn')
    parUrl = u; parList = params.paramsFor(u); palMode = 'params'
    const h = new URL(u).host, items = parList.map((p, j) => { const on = paramsM.tiene(u, p.k, p.v), s = p.v === '' ? p.k : `${p.k}=${p.v}`
      return { i: 'k' + j, n: (on ? '✓ ' : '') + s, nombre: s, k: on ? t('en la URL: quitarlo') : t('agregarlo'), a: s, del: true } })
    bar.setVisible(false); mkv.setVisible(false); panel.hide()
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: t('Parámetros de {h}: elige uno para prenderlo o apagarlo, o escribe clave=valor', { h }), nuevo: t('Guardar «%» y agregarlo a la URL'), reemplazar: '',
      vacio: t('Escribe un parámetro para guardarlo (p. ej. debug=true o lang=en)'), pie: t('Enter lo prende o lo apaga · Shift+Supr lo olvida · se guardan por host (params.json)'),
    })})`).catch(() => {})
  }
  const toggleParam = (k, v) => nav(paramsM.alternar(parUrl, k, v))
  const newParam = s => {
    const i = s.indexOf('='), k = (i < 0 ? s : s.slice(0, i)).trim(), v = i < 0 ? '' : s.slice(i + 1).trim()
    if (!k) return note(t('Escribe clave=valor (p. ej. debug=true)'), 'warn')
    params.add(parUrl, k, v); if (!paramsM.tiene(parUrl, k, v)) toggleParam(k, v)
    note(t('«{p}» guardado para {h}', { p: v === '' ? k : `${k}=${v}`, h: new URL(parUrl).host }), 'ok')
  }
  // Nombre del puerto (clic en la marca verde, o la paleta): «Panel» → la marca dice «Panel · 5173». En ajustes.json
  let nameHost = ''
  const nameIt = () => {
    const u = failed || (blank() ? '' : wc.getURL())
    if (!local(u)) return note(t('El nombre es para los puertos de localhost'), 'warn')
    nameHost = new URL(u).host; palMode = 'nombre'; const now = portName(u)
    bar.setVisible(false); mkv.setVisible(false); panel.hide()
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(now ? [{ i: 'q', n: t('Quitar el nombre «{n}»', { n: now }), k: '', a: 'borrar' }] : [])}, ${JSON.stringify({
      ph: t('Nombre para {h} (p. ej. Panel, API, Facturación)', { h: nameHost }), nuevo: t('Llamar «%» a {h}', { h: nameHost }), reemplazar: t('Llamar «%» a {h}', { h: nameHost }),
      vacio: t('Escribe un nombre corto: se ve en la marca verde de la barra'), pie: t('Se guarda en ajustes.json · vale para todas las ventanas de ese puerto'),
    })})`).catch(() => {})
  }
  const setName = name => {
    const all = { ...prefsP.prefs.nombres }; if (name) all[nameHost] = name.slice(0, 30); else delete all[nameHost]
    prefsP.save({ nombres: all }); paintAll(); note(name ? t('{h} se llama «{n}»', { h: nameHost, n: name.slice(0, 30) }) : t('{h} ya no tiene nombre', { h: nameHost }), 'ok')
  }
  // Marcadores (Ctrl+D, la estrella o ✎ en el buscador): el formulario de marcar.js (nombre, URL y carpeta)
  const showMark = (u, nombre) => mk.show(u, nombre)
  const marksChanged = () => { if (panel.shown === 'marcadores') panel.fill('marcadores'); if (mkv.getVisible() && mkMode === 'marcadores') showMarks() }
  // Buscador de marcadores (Ctrl+Shift+B): solo marcadores, por carpeta; Enter abre aquí y Ctrl+Enter en otra ventana
  let mkMode = '' // 'marcadores' o 'historial': la misma vista (marcadores-buscar.html) sirve a los dos
  const showList = (modo, list) => {
    mkMode = modo; bar.setVisible(false); pal.setVisible(false); panel.hide()
    mkv.setVisible(true); mkv.webContents.focus()
    mkv.webContents.executeJavaScript(`open(${JSON.stringify(list)}, ${JSON.stringify(failed || (blank() ? '' : wc.getURL()))}, ${JSON.stringify(modo)})`).catch(() => {})
  }
  const showMarks = () => {
    const { err } = marcadores.read(); if (err) return panel.open('marcadores') // ahí se ve el error
    showList('marcadores', marcadores.flat())
  }
  // Historial (Ctrl+H): buscar y abrir; administrarlo (borrar todo) sigue en Ajustes › Historial
  const showHist = () => showList('historial', visits().map(x => ({ n: x.t, u: x.u, f: '' })))
  const toggleList = modo => mkv.getVisible() && mkMode === modo ? hideMarks() : modo === 'historial' ? showHist() : showMarks()
  const hideMarks = () => { mkv.setVisible(false); rest() }
  setups.set(MARKS, v => { onEsc(v, hideMarks); msg(v, m => {
    if (m === 'arg:mk-close') return hideMarks()
    if (!m.startsWith('arg:mk:')) return
    let o; try { o = JSON.parse(m.slice(7)) } catch { return }
    if (o.op === 'org') return panel.open(mkMode === 'historial' ? 'historial' : 'marcadores')
    if (o.op === 'editar' && typeof o.u === 'string') { mkv.setVisible(false); return showMark(o.u) }
    if (o.op === 'forget' && mkMode === 'historial' && typeof o.u === 'string') return forget(o.u)
    if (o.op !== 'go' || typeof o.u !== 'string') return
    if (o.nueva) { hideMarks(); twin(fix(o.u)) } else { mkv.setVisible(false); nav(o.u); wc.focus() }
  }) })
  // Bienvenida (la primera vez, o desde la paleta): una vista encima de todo, creada al abrirla (wel)
  let welNov = false // novedades: una sola tarjeta con lo nuevo
  const showWelcome = (nov = false) => {
    welNov = nov
    if (!wel) {
      wel = new WebContentsView({ webPreferences: mem }); wel.setBackgroundColor('#0000'); win.contentView.addChildView(wel)
      wel.webContents.loadURL(WELCOME); onEsc(wel, hideWelcome); msg(wel, welcomeMsg); layout()
      wel.webContents.once('did-finish-load', () => welLoad())
    } else welLoad()
    bar.setVisible(false); pal.setVisible(false); mkv.setVisible(false); wel.setVisible(true); wel.webContents.focus()
  }
  const welLoad = () => wel.webContents.executeJavaScript(`load(${JSON.stringify({ version: require('../package.json').version, novedades: welNov, ias: chatIA.lista(), ia: [chatIA.pref().agente, chatIA.pref().web], desk: desktopInstalled(),
    url: ajustes.urlMode, exts: extList().map(x => x.dir), repos: require('./sincronizar').S.repos() })})`).catch(() => {})
  const hideWelcome = () => { if (!wel?.getVisible()) return; wel.setVisible(false); ajustes.save({ bienvenida: ajustes.vista(require('../package.json').version) }); rest() }
  const welDone = (k, m, ok) => wel.webContents.executeJavaScript(`done(${JSON.stringify(k)}, ${JSON.stringify(m)}, ${ok})`).catch(() => {})
  const welcomeMsg = async m => {
    if (!m.startsWith('arg:bienvenida:')) return
    let o; try { o = JSON.parse(m.slice(15)) } catch { return }
    if (o.op === 'fin') return hideWelcome()
    if (o.op === 'url' && MODES.includes(o.v)) return ajustes.setUrlMode(o.v)
    if (o.op === 'ir' && o.s === 'utilidades') { hideWelcome(); return uti.toggle() }
    if (o.op === 'ir' && o.s === 'ia') { hideWelcome(); return ia.estado() === 'abierto' || ia.toggle() }
    if (o.op === 'ia' && chatIA.elegir(o.k)) return welDone('ia', t('{n} encendido: Ctrl+Alt+A lo abre', { n: chatIA.SERVICIOS[o.k][0] }), true)
    if (o.op === 'ir' && ['perfiles', 'sync', 'general', 'marcadores', 'descargas', 'campos', 'busqueda', 'historial'].includes(o.s)) { hideWelcome(); return panel.open(o.s) }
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
  const runCmd = id => {
    if (palMode === 'params') { hidePalette(); if (id.startsWith('n:')) return newParam(id.slice(2)); const p = parList[+id.slice(1)]; return p && toggleParam(p.k, p.v) }
    if (palMode === 'otro') { hidePalette(); return goOtro(id.startsWith('n:') ? origenDe(id.slice(2)) : otroList[+id.slice(1)]) }
    if (palMode === 'nombre') { hidePalette(); return id.startsWith('n:') ? setName(id.slice(2).trim()) : id === 'q' && setName('') }
    if (palMode === 'perfil') {
      hidePalette()
      if (!id.startsWith('n:')) return pfList[+id.slice(1)] && abrirEn(pfList[+id.slice(1)].n)
      const n = id.slice(2).trim()
      try { crearPerfil(n); abrirEn(n); note(t('Perfil «{n}» creado', { n }), 'ok') } catch (e) { note(e.message[0].toUpperCase() + e.message.slice(1), 'err') }
      return
    }
    if (palMode === 'ses') {
      hidePalette()
      if (id.startsWith('n:')) return saveSession(id.slice(2))
      const n = sesList[+id.slice(1)]; return n && loadSession(n)
    }
    const j = +id.slice(1)
    if (id[0] === 'w') { const w = others[j]; pal.setVisible(false); rest(); return w && wins.has(w) && w.focus() }
    if (!CMDS[j]) return; hidePalette(); used.splice(0, used.length, j, ...used.filter(x => x !== j)); CMDS[j][2]()
  }
  setups.set(PALETTE, v => { v.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') { hidePalette(); e.preventDefault() } else keys(e, i)
  }); msg(v, m => {
    if (m === 'arg:paleta') hidePalette()
    else if (m.startsWith('arg:cmd:')) runCmd(m.slice(8))
    else if (m.startsWith('arg:del:') && palMode === 'ses') { // Shift+Supr: borrar una sesión guardada
      const n = sesList[+m.slice(9)]; if (n) { try { sesiones.remove(sesiones.key(sesUrl), n); note(t('Sesión «{n}» borrada', { n }), 'ok') } catch (e) { note(e.message, 'err') } showSessions() }
    } else if (m.startsWith('arg:del:') && palMode === 'params') { // Shift+Supr: olvidar un parámetro guardado
      const p = parList[+m.slice(9)]; if (p) { params.remove(parUrl, p.k, p.v); note(t('«{p}» olvidado', { p: p.v === '' ? p.k : `${p.k}=${p.v}` }), 'ok'); showParams() }
    }
  }) })
  const ctl = { perfil: () => panel.open('perfiles'), marcar: () => showMark(), nombre: () => nameIt(), back: () => hist(-1), fwd: () => hist(1), reload: () => reload(), hard, barramenu: () => barraM.menu(win, () => panel.open('general')), recmenu: () => (!blank() || failed) && reloadMenu(win, { reload, hard }), stop: () => wc.stop(), bar: () => showBar(), inspector: () => ins.toggle(), ajustes: () => panel.toggle(), min: () => win.minimize(),
    max: () => win.isMaximized() ? win.unmaximize() : win.maximize(), close: () => win.close() }
  const chip = { gcred: () => answer('gcred'), gno: () => answer('gno'), gnunca: () => answer('gnunca'), opener: () => wins.has(parent) && parent.focus(), cors, mocks: () => panel.open('mocks'), device: () => setDevice(''), errs: () => dv.showErrors(),
    zoom: () => zoom(0), net: () => network(0), cpu: () => cpu(0), region: () => region(0), blocks: () => panel.open('bloqueos'), headers: () => panel.open('encabezados'), theme: () => theme('system'), top }
  msg(title, m => { if (m === 'arg:uti') return uti.toggle(); if (m === 'arg:des') return des.toggle(); if (m === 'arg:ia') return ia.toggle()
    if (m === 'arg:iamenu') return chatMenu(win, { barra: () => panel.open('general'), ajustes: () => panel.open('chatia'), ocultar: () => { chatIA.ponerBoton(false)
      note(t('Botón oculto: Ctrl+Alt+A sigue abriendo el chat; vuelve a mostrarlo en Ajustes › IA'), { id: 'ia', ms: 6000 }) } })
    const x = /^arg:(info|her|cand):(\d+)$/.exec(m); if (x) return x[1] === 'her' ? her.toggle(+x[2]) : dv.toggleInfo(+x[2], x[1] === 'cand')
    const r = /^arg:(chip:)?(\w+)$/.exec(m); if (r) (r[1] ? chip : ctl)[r[2]]?.(), /^(ajustes|perfil|bar|errs|mocks|blocks|headers|opener|nombre|marcar|recmenu|barramenu|inspector)$/.test(r[2]) || wc.focus() })

  // La ventana
  win.on('resize', () => { layout(); if (!page) return; const b = page.getBounds(); note(`${b.width} × ${b.height}${device ? ` · ${device === 'móvil' ? t('móvil') : t('tablet')}` : ''}`, { id: 'tam', tipo: 'tam' }) }) // de la página
  // Antes de cerrar se pregunta, de a una cosa: lo que está bajando (la última ventana cierra argonauta), Claude Code
  // trabajando y los cambios sin guardar de la página (salir.js). Al salir de argonauta entero (quitting), nada
  let salir = false, cerrandose = false, saliendo = false, muerta = false, ultimo = null // salir: ya se puede; saliendo: la página se está cerrando; muerta: ya se cerró; ultimo: su estado antes de cerrarse
  const bajando = () => wins.size > 1 ? 0 : descargas.activas().length
  const viva = () => !muerta && !!wc && !wc.isDestroyed() && !failed && !blank()
  const despedir = async () => {
    const n = bajando()
    if (n && !await salirDe.preguntar(win, 'descargas', t(n === 1 ? 'Hay 1 descarga sin terminar' : 'Hay {n} descargas sin terminar', { n }), t('Si cierras argonauta, se cancela.'), t('Seguir descargando'), t('Cerrar y cancelar'))) return
    if (win.isDestroyed() || (ia.trabajando() && !await salirDe.preguntar(win, 'claude', t('Claude Code está trabajando'), t('Si cierras la ventana, se detiene y no termina lo que está haciendo.'), t('Dejarlo trabajar'), t('Cerrar y detener')))) return
    if (win.isDestroyed()) return
    if (viva()) {
      ultimo = me.state(); saliendo = true
      if (!await salirDe.cerrar(wc)) { ultimo = null; return }
    }
    salir = true; if (!win.isDestroyed()) win.close()
  }
  win.on('close', e => {
    if (salir || quitting || !(bajando() || ia.trabajando() || viva())) return
    e.preventDefault(); if (cerrandose) return
    cerrandose = true; despedir().finally(() => { cerrandose = saliendo = false })
  })
  win.on('close', e => { // para Ctrl+Shift+T; y si es la última, para la próxima vez que se abra argonauta
    if (e.defaultPrevented) return
    const st = ultimo || me.state(); if (!st) return
    closedWins.push(st); if (closedWins.length > 10) closedWins.shift()
    if (!quitting && wins.size === 1) try { ventanas.keep([st], ownsLocal()) } catch {}
  })
  win.on('close', e => { // se recuerdan el tamaño y la posición (no los de móvil/tablet)
    if (!e.defaultPrevented && !device) ajustes.save({ ventana: { ...(win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds()), maximized: win.isMaximized() } })
  })
  win.on('leave-full-screen', () => { if (full) { f11 = htmlFull = full = false; layout() } }) // salió por el gestor de ventanas
  win.on('app-command', (e, cmd) => cmd === 'browser-backward' ? hist(-1) : cmd === 'browser-forward' && hist(1)) // botones del ratón
  win.on('closed', () => { // BaseWindow no cierra sus vistas solo
    wins.delete(me); authCb?.(); authCb = null
    for (const w of wins) w.paint() // su chip «↖» pasa a «cerrada»; con una sola ventana, sin número
    for (const v of [title, page, ...OVER.map(o => o.made), wel, tst, ...dv.views(), ...alm.views(), ...ins.views(), ...mk.views(), ...her.views(), ...uti.views(), ...des.views(), ...imp.views(), ...ia.views(), dt.view, ...panel.views(), ...sw.views()])
      if (v?.webContents && !v.webContents.isDestroyed()) v.webContents.close() // la página puede haberse cerrado sola (window.close)
  })
  if (adopt) mount('', adopt) // ya viene navegando
  else if (restore) { // una ventana cerrada: con su historial (atrás y adelante)
    mount(url); page.setBackgroundColor('#fff'); const w = wc; dv.ours()
    ready(ses).then(() => w.isDestroyed() || w.navigationHistory.restore({ entries: restore.entries, index: restore.index })).catch(() => w.isDestroyed() || nav(url))
  }
  else mount(url), url === 'about:blank' ? wc.loadURL(url) : nav(url) // about:blank se carga igual: sin documento no llegan las teclas
  if (v?.maximized) win.maximize() // después de mount: en Windows maximizar emite resize en el acto, y layout() necesita la página
  ask ? showBar() : wc.focus()
  if (!welcomed && (ajustes.firstRun || ajustes.novedades())) { welcomed = true; showWelcome(!ajustes.firstRun) } // la primera vez, o con novedades
}
abrir.open = open

module.exports = { open }
