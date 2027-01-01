// Una ventana = una página. BaseWindow con varias WebContentsView: barra de título (38 px), página, ayuda (F1), credenciales,
// extensiones, buscar, autenticación y barra de URL flotante. Ctrl+N abre otra en blanco, Ctrl+Shift+N una aislada y
// Ctrl+Alt+N otra con la misma página (como el clic con la rueda en un enlace), con el mismo perfil o sesión aislada.
const { app, BaseWindow, WebContentsView, session, clipboard, ClipboardItem, nativeTheme, screen, shell } = require('electron')
const { t } = require('./idioma')
const fs = require('fs'), path = require('path'), net = require('net')
const { persist, home, fix, local, lanIp, wins, abrir, urlDocs, wait } = require('./comun')
const ajustes = require('./ajustes'), apariencia = require('./apariencia'), version = require('./version')
const { TITLE, HELP, BAR, FIND, TOAST, AUTH, PALETTE, MARKS, errorPage, why, viva: alMostrar, PASIVAS } = require('./vistas')
const { certDe, certRechazado, confiarCert, LOCAL, holder, PERFILES, guard, temp, sessionFor, isLocalSes, ownsLocal, profileSes, abrirEn, hayOtros } = require('./perfiles')
const historialM = require('./historial'), barraM = require('./barra'), inicioM = require('./inicio'), atajosM = require('./atajos'), buscador = require('./buscador')
const { ready } = require('./extensiones')
const camposM = require('./campos')
const mocksM = require('./mocks'), { mockHit, fulfill } = mocksM
require('./passkeys') // las passkeys de Bitwarden en las páginas (ipcMain)
const boveda = require('./boveda'), vacia = require('./vacia'), visorM = require('./visor')
const bloqueosM = require('./bloqueos'), paramsM = require('./params')
const { NETS, SIZES, CPUS, REGIONS, active, emulate: cdp, fullShot, responsive } = require('./emulacion')
const { contextMenu, reloadMenu, chatMenu } = require('./menu')
const sesionesM = require('./sesiones'), ventanas = require('./ventanas'), marcadoresM = require('./marcadores'), iconosM = require('./iconos')
const red = require('./red'), qr = require('./qr')
const chatIA = require('./ia'), descargas = require('./descargas'), salirDe = require('./salir')
const pestanas = require('./pestanas'), ordenes = require('./ordenes'), rellenar = require('./rellenar')
const paletaDe = require('./paleta'), listasDe = require('./listas'), bienvenida = require('./bienvenida'), login = require('./login')
const dialogo = require('./dialogo'), permisos = require('./permisos'), colgada = require('./colgada'), compartir = require('./compartir'), bloqueadorM = require('./bloqueador'), anuncios = require('./anuncios')
const problemas = require('./problemas'), devtools = require('./devtools'), ajustesPanel = require('./panel'), almacen = require('./almacen'), cambiar = require('./cambiar'), inspector = require('./inspector'), probarApi = require('./api'), marcar = require('./marcar'), herramientas = require('./herramientas'), utilidades = require('./utilidades'), imprimir = require('./imprimir')

const G = () => barraM.alto(), G2 = 28 // alto de la barra de título (Ajustes › Apariencia: compacta, normal o grande) y de su segunda fila (los estados, si hay)
const APP_ICON = path.join(__dirname, '..', 'build', 'icon.png') // para X11; en Wayland el ícono sale del .desktop (argo --escritorio)
// En Wayland una aplicación no puede ponerse encima de las demás (isAlwaysOnTop() dice que sí, pero no pasa nada)
const WAYLAND = require('./comun').wayland()
const ZF = [25, 33, 50, 67, 75, 80, 90, 100, 110, 125, 150, 175, 200, 250, 300, 400, 500] // pasos de zoom, como Chrome
let isolated = 0 // para nombrar la sesión temporal de cada ventana aislada
const closedWins = [] // las últimas ventanas cerradas (URL, historial, perfil), para reabrirlas con Ctrl+Shift+T
// Las ventanas de la última vez (ventanas.js): al salir, todas; si se cierran de a una, la última que quedaba. Solo el
// dueño del perfil de localhost. quitting: ya se guardaron todas, que no las pise la última al cerrarse
let welcomed = false // la bienvenida ya se mostró en este proceso (la primera vez, en la primera ventana)
const opciones = { ajustesEncima: false } // las pruebas: los ajustes como panel encima de la página también sin pestañas (la mayoría los busca ahí)
let quitting = false, restored = false // restored: ya se restauraron (o se ofreció y se eligió otra cosa) en este proceso
app.on('before-quit', () => {
  if (quitting) return; quitting = true
  try { ventanas.keep([...wins].map(w => w.state()).filter(Boolean), ownsLocal()) } catch {}
})

// iso: true (sesión nueva) o la sesión aislada de otra ventana. adopt y ses: la página que creó Chromium para un
// window.open o un target=_blank (ya con su navegación, POST incluido, y window.opener) y la sesión de quien la abrió;
// parent: la ventana (su `me`) cuya página la abrió, para el chip «↖» y el orden en árbol de Ctrl+Tab y la paleta;
// restore: { entries, index } de una ventana cerrada (Ctrl+Shift+T), para volver con su historial
// Con pestañas (pestanas.js), win es una Pestana y no una BaseWindow. de: la ventana (su `me`) desde la que se pide; aparte: en otra
// ventana; fondo: sin pasar a ella; junto: a la derecha de esa
// popup: { width, height, left, top } de un window.open con tamaño (el login de Google, OAuth, pagos): una ventana de argonauta de ese
// tamaño, nunca una pestaña, que no se recuerda y se cierra con la que la abrió (con el desplegable, las passkeys y el gestor)
function open(url, ask, { iso: isolate, perfil, adopt, ses: adoptSes, parent = null, restore, de, aparte, fondo, junto, ajustesPag, ajustesQ, desde, gestorDe = '', popup = null } = {}) {
  const iso = isolate && (isolate === true ? guard(temp(`aislada-${++isolated}`)) : isolate) // en el directorio temporal
  const own = perfil && profileSes(perfil) // --perfil=nombre (null si otro proceso lo tiene: entonces, lo de siempre)
  if (perfil && !own) console.error(t('argonauta: el perfil {p} está en uso por otro proceso; esta ventana no lo usa', { p: perfil }))
  // De qué perfil son sus datos (marcadores, mocks, credenciales, sesiones, nombres de puertos…): '' el principal
  const P = own ? perfil : ''
  const PG = iso ? gestorDe : P // el del gestor de contraseñas: una aislada, el del perfil desde el que se abrió
  const { mocksFor } = mocksM.de(P), { blocksFor } = bloqueosM.de(P)
  const sesiones = sesionesM.de(P), marcadores = marcadoresM.de(P), iconos = iconosM.de(P), prefsP = ajustes.perfil(P), params = paramsM.de(P), { visits, vistas, remember, olvidar, contar, pesos, masVisitados } = historialM.de(P)
  // Tamaño (y posición, en la primera ventana) de la última que se cerró
  const v = ajustes.prefs.ventana, ok = n => Number.isFinite(n) && n >= 200
  const at = v && !wins.size && screen.getAllDisplays().some(({ workArea: a }) => v.x >= a.x && v.y >= a.y && v.x < a.x + a.width - 50 && v.y < a.y + a.height - 50)
  const caja = { width: 1280, height: 800, ...(ok(v?.width) && ok(v?.height) && { width: v.width, height: v.height }),
    ...(at && { x: v.x, y: v.y }), ...(ajustesPag && (a => ({ width: Math.min(1100, a.width - 40), height: Math.min(760, a.height - 40) }))(screen.getPrimaryDisplay().workAreaSize)), icon: APP_ICON, frame: false, backgroundColor: '#666' } // los ajustes, en una ventana de su tamaño
  if (popup) { // con la barra de título (38 px) encima de lo que pidió la página, y dentro de la pantalla
    const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, n = (v, d, min, max) => Math.round(Math.min(max, Math.max(min, Number.isFinite(v) ? v : d)))
    caja.width = n(popup.width, 500, 320, a.width); caja.height = n(popup.height + 38, 640, 260, a.height); delete caja.x; delete caja.y
    if (Number.isFinite(popup.left) && Number.isFinite(popup.top)) { caja.x = n(popup.left, a.x, a.x, a.x + a.width - caja.width); caja.y = n(popup.top, a.y, a.y, a.y + a.height - caja.height) }
  }
  const win = (!popup && pestanas.donde({ de, aparte, fondo, junto, clave: iso || P, o: caja })) || new BaseWindow(caja), tab = !!win.marco
  if (popup && parent?.win) parent.win.once('closed', () => win.isDestroyed() || win.close())
  // Los ajustes van en su propia pestaña (con pestañas) o en su propia ventana (sin ellas); ajustesPag: la sección. El panel, a todo
  // el tamaño y sin Esc. Lo que depende de «esta página» (el host de Mocks o Usuarios de prueba, usar una sesión, abrir del historial) va a
  // la ventana desde la que se abrieron (desde) o, si se cerró, a la última usada (de esta ventana con pestañas; si no, del perfil).
  // Si navega a otra cosa, deja de ser la de los ajustes
  let pag = !!ajustesPag, desdeV = desde
  const mismo = w => tab ? w.win.marco === win.marco : !w.win.marco && w.P === P
  const origen = () => desdeV && wins.has(desdeV) ? desdeV : [...wins].filter(w => w !== me && mismo(w) && !w.esAjustes()).sort((a, b) => b.used - a.used)[0] || null
  const aPagina = (name, q) => { // abrir los ajustes: en la pestaña o la ventana que ya los tenga, o en una nueva
    if (pag || (!tab && opciones.ajustesEncima)) return false
    const ya = [...wins].find(w => w.esAjustes() && mismo(w))
    if (ya) { ya.desde(me); ya.ajustes(name, q); ya.focus() } else open('about:blank', false, { ...mio, ...(tab ? { junto: true } : { aparte: true }), ajustesPag: name, ajustesQ: q, desde: me })
    return true
  }
  const mem = { session: session.fromPartition('vistas') } // las vistas internas, en memoria
  const title = new WebContentsView({ webPreferences: mem }); win.contentView.addChildView(title); title.webContents.loadURL(alMostrar(TITLE))
  // Las vistas superpuestas se crean la primera vez que se muestran: cada una es un proceso (~30 MB), y la mayoría de las
  // ventanas no abre nunca la ayuda, buscar o la paleta. setVisible(false), getVisible y setBounds no las crean; webContents sí.
  // setup(v) engancha sus mensajes y teclas al crearla. Van en este orden, encima de la página y de las secciones de los
  // ajustes, y debajo de la bienvenida y el toast
  const OVER = []
  const over = after => { // dónde insertar: debajo de la siguiente superpuesta que exista, o de la bienvenida o el toast
    const c = win.contentView.children
    for (const v of [...OVER.slice(OVER.indexOf(after) + 1).map(o => o.made), bien.view, tst]) { const i = v ? c.indexOf(v) : -1; if (i >= 0) return i }
    return c.length
  }
  // Al mostrar una de las vistas de herramientas (el menú de la llave, ⓘ, Problemas, inspector, almacenamiento, marcar, una
  // sección de los ajustes) se cierran las otras, para que no se acumulen una encima de otra, y la nueva sube encima de
  // las de su nivel (si no, la que se creó después tapaba a la que se abría). Las secciones de los ajustes se cambian solas
  const deHerramienta = () => [dv, alm, ins, api, mk, her, uti, bov, des, imp, com, blq].flatMap(m => m.views()) // un módulo nuevo con una vista va aquí
  const front = v => {
    const mine = panel.views().includes(v)
    if (!mine) panel.hide()
    for (const o of [...deHerramienta()]) if (o && o !== v && o.getVisible()) o.setVisible(false)
    const c = win.contentView; if (!c.children.includes(v)) return; c.removeChildView(v); c.addChildView(v, over(null))
  }
  const lazy = (u, setup) => {
    let v = null
    const o = {
      get made() { return v },
      get webContents() {
        if (!v) {
          v = new WebContentsView({ webPreferences: mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
          win.contentView.addChildView(v, over(o)); v.webContents.loadURL(alMostrar(u)); setup(v); layout()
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

  let tst = null, tstSize = null // el toast (toast()): se crea la primera vez; tstSize, lo que mide la tarjeta
  let border = false, helping = false, page, wc, ses, failed = null // failed: URL que no cargó (se muestra la página de error)
  let f11 = false, htmlFull = false, full = false // pantalla completa (F11 o un video): sin barra de título ni borde
  let two = false // la segunda fila de la barra de título (estados) está visible
  let lugarU = null, barEn = null // dónde está el campo de la URL en la barra de título, y dónde se está editando (null: flotante o el inicio)
  let area = null // el área de la página (y de las DevTools, si están dentro)
  // Lo que los módulos de la ventana (problemas.js, devtools.js, panel.js) leen de ella, siempre en el momento: wc y ses
  // cambian con mount. Las funciones van envueltas porque se declaran más abajo
  const ctx = { win, mem, title, help, bar, pal, mkv, own, iso, perfil, P, PG, over: () => over(null), front: v => front(v),
    get wc() { return wc }, get ses() { return ses }, get page() { return page }, get failed() { return failed }, get area() { return area },
    get pageTitle() { return pageTitle }, get status() { return status }, get statusText() { return statusText }, get device() { return device },
    get mocks() { return mocks }, get mockN() { return mockN }, get noCors() { return noCors }, get dt() { return dt },
    isLocal: () => isLocalSes(ses), blank: () => blank(), chips: () => chips(), note: (s, o) => note(s, o), paintSoon: () => paintSoon(),
    paintTitle: () => paintTitle(), paintAll: () => paintAll(), layout: () => layout(), rest: () => rest(), onEsc: (v, f) => onEsc(v, f),
    msg: (v, f) => msg(v, f), wipe: () => wipe(), cors: () => cors(), users: show => users(show), usadoGestor: () => rel.usado(), rules: u => rules(u), twin: u => twin(u), nombrar: () => paleta.nombre(), nombreDe: u => portName(u),
    get pagina() { return pag }, origen: () => origen(), aPagina: (n, q) => aPagina(n, q),
    nav: u => nav(u), docs: () => verDocs(), bienvenida: () => bien.show(), useSession: n => paleta.usarSesion(n), reload: () => reload(), storage: () => alm.toggle(), inspector: () => ins.toggle(), get api() { return api }, sesionDe: u => iso || own || sessionFor(u), otro: () => paleta.otro(), params: () => params, marcadores: () => marcadores, marksChanged: () => listas.marksChanged(), iconos, favicon: () => fav.tomar(), tools: () => TOOLS,
    get htmlFull() { return htmlFull }, keys: (e, i) => keys(e, i), contexto: () => dv.contexto(), verChat: () => ia.ver('agente'),
    get me() { return me }, snap: () => snap(), setups, sesiones, prefsP, visits, vistas, olvidar, world: c => world(c), portName: u => portName(u),
    get CMDS() { return CMDS }, get panel() { return panel }, get dv() { return dv }, get uti() { return uti }, get ia() { return ia }, get mk() { return mk } }
  const dv = problemas(ctx), dt = devtools(ctx), panel = ajustesPanel(ctx), alm = almacen(ctx), sw = cambiar(ctx), ins = inspector(ctx), api = probarApi(ctx), mk = marcar(ctx), her = herramientas(ctx), uti = utilidades(ctx), ia = chatIA(ctx), des = descargas({ win, mem, P, bar, pal, mkv, front: ctx.front, over: ctx.over, note: ctx.note, layout: ctx.layout, rest: ctx.rest, onEsc: ctx.onEsc, msg: ctx.msg, ajustes: () => panel.open('descargas'), get ses() { return ses }, get me() { return me } }), imp = imprimir(Object.assign(Object.create(ctx), { des })), com = compartir(ctx), blq = bloqueadorM(ctx), bov = boveda(Object.assign(Object.create(ctx), { url: () => wc.getURL(), rellenar: (u, p, g) => rel.rellenar(u, p, g), ajustes: s => panel.open(s === 'credenciales' ? 'credenciales' : 'contrasenas') })), bovT = () => bov.visible() ? bov.hide() : bov.show(local(wc.getURL()) ? 'prueba' : ''), col = colgada(Object.assign(Object.create(ctx), { ours: () => dv.ours(), quitar: id => quitarToast(id) }))
  const fav = iconosM.deVentana({ iconos, privada: () => !!iso || process.argv.includes('--temp'), get ses() { return wc.session }, ...(tab && { pestana: png => win.ponerIcono(png) }), reducir: c => title.webContents.executeJavaScript(c), leer: async c => wc.executeJavaScriptInIsolatedWorld(1001, [{ code: c }]) })
  const paleta = paletaDe(ctx), listas = listasDe(ctx), bien = bienvenida(ctx), log = login(ctx), per = permisos.deVentana(ctx), dlg = dialogo({ win, mem, per, log, get wc() { return wc }, over: () => over(null), encima: () => over(OVER.at(-1)), layout: () => layout(), rest: () => rest(), onEsc: (v, f) => onEsc(v, f), msg: (v, f) => msg(v, f), pausa: () => col.imprimiendo() })
  ctx.dlg = dlg // login.js abre la bóveda propia con ella, al guardar
  const rel = rellenar(Object.assign(Object.create(ctx), { dlg, bov })), { users } = rel
  const barLugar = () => { if (!area) return; const { width, height } = win.getContentBounds(), b = border && !full ? 1 : 0; bar.setBounds(barEn ? { x: b, y: b, width: width - 2 * b, height: height - 2 * b } : area) }
  const layout = () => {
    if (tab && wc && !wc.isDestroyed()) aLaTira()
    if (win.isDestroyed()) return // p. ej. la imagen de un toast que termina de cargar con la ventana ya cerrada
    const { width: w, height: h } = win.getContentBounds(), b = border && !full ? 1 : 0, top = full ? 0 : G() + (two ? G2 : 0)
    title.setVisible(!full); title.setBounds({ x: b, y: b, width: w - 2 * b, height: G() + (two ? G2 : 0) })
    const iw = ia.ancho(w - 2 * b) // el chat con IA, a la derecha de todo lo demás
    const r = area = { x: b, y: b + top, width: w - 2 * b - iw, height: h - 2 * b - top }, pr = dt.pageRect(r)
    ia.bounds({ x: r.x + r.width, y: r.y, width: iw, height: r.height })
    dt.view?.setBounds(r); page?.setBounds(pr) // page: aún no, al abrir
    if (full && barEn) barEn = null, bar.webContents.executeJavaScript('ancla(null)').catch(() => {}) // sin barra de título, flotante
    barLugar(); for (const v of [help, auth, pal, mkv, bien.view, ...deHerramienta(), ...panel.views()]) v?.setBounds(r)
    sw.views()[0]?.setBounds({ x: 0, y: 0, width: w, height: h }) // el visor de ventanas, sobre toda la ventana
    dlg.bounds(pr)
    find.setBounds({ x: pr.x + Math.max(0, pr.width - 380), y: pr.y, width: Math.min(380, pr.width), height: 58 }) // solo el rincón
    if (tstSize) { const w = Math.min(tstSize.w, pr.width), h = Math.min(tstSize.h, pr.height) // el toast: abajo a la derecha de la página
      tst.setBounds({ x: pr.x + pr.width - w, y: pr.y + pr.height - h, width: w, height: h }) }
  }
  const fullscreen = () => { full = f11 || htmlFull; win.setFullScreen(full); layout() }
  const blank = () => /^(about:blank)?$/.test(wc.getURL())
  // Otra ventana con el mismo perfil (o la misma sesión aislada): Ctrl+Alt+N, clic con la rueda, Ctrl+clic, el menú contextual
  const mio = { de: null, ...(own ? { perfil } : iso ? { iso, gestorDe: PG } : {}) } // de: se pone con me
  const twin = (u, o) => open(u, u === 'about:blank', { ...mio, junto: true, ...o })
  const dup = () => twin(failed || (blank() ? 'about:blank' : wc.getURL()))
  // Ctrl+T, con las pestañas: otra en esta ventana. Sin ellas, se ofrece encenderlas
  const pestana = () => tab ? open('about:blank', true, mio) : pestanas.activas() ? fresh() : note(t('Las pestañas están apagadas: cada página va en su ventana (Ctrl+N abre otra)'), { id: 'pest', ms: 8000, boton: t('Usar pestañas'), accion: () => { ajustes.save({ pestanas: true }); fresh() } })
  // Ctrl+N: en blanco, en el perfil de esta ventana (no en el principal); desde una aislada, una normal
  const fresh = () => open('about:blank', true, { aparte: true, ...(own ? { perfil } : {}) })

  // Barra de título: título, URL y chips de estado
  let pageTitle = '', shownUrl = '' // pageTitle: el <title> de la página; sin él, vacío (no «argonauta»)
  let soon = null, netI = 0, device = '', status = 0, statusText = '' // device: '', 'móvil' o 'tablet'
  let mocks = [], mockBase = '', mockN = 0, slowN = 0, noCors = false // reglas de mocks.json para esta página, respuestas falsas dadas; CORS desactivado
  let cpuI = 0, regionI = 0, blocked = [], blockN = 0 // CPU lenta, región; patrones de bloqueos.json para esta página, peticiones bloqueadas
  let dev = false // página de desarrollo: el debugger queda conectado para escuchar la red
  const sim = () => ({ net: netI, cpu: cpuI, region: regionI, device, mocks, blocked, dev })
  // Chips: [texto, clase, acción al hacer clic, ayuda, fila]. Fila 't': en la barra de título (lo que llega solo en
  // cualquier momento: errores, estado HTTP; así la página no cambia de tamaño). El resto, estados que se activan a
  // propósito, van en la segunda fila, que aparece solo si hay alguno; ✕: un clic lo quita
  const chips = () => {
    const c = [], z = Math.round(wc.getZoomFactor() * 100), th = nativeTheme.themeSource
    if (status >= 400) c.push([String(status), 'err', '', t('El servidor respondió {s}', { s: `${status} ${statusText}`.trim() }), 't'])
    const nv = !popup && version.pendiente() // una versión nueva: discreto, abre la tarjeta con sus novedades
    if (nv) c.push([`↑ ${nv.v}`, 'op', 'version', t('argonauta {v} está disponible: clic para ver las novedades y actualizar', { v: nv.v }), 't'])
    const { errors, hdrN } = dv; if (errors) c.push([`● ${errors}`, 'err', 'errs', t(errors > 1 ? '{n} errores en la consola; clic muestra la lista, con su stack' : '1 error en la consola; clic muestra la lista, con su stack', { n: errors }) + '\n' + dv.lastErr, 't'])
    if (parent && !tab) { // la abrió la página de otra ventana (target=_blank, window.open): clic vuelve a ella. Con pestañas no: queda al lado de la suya
      const p = parent.title() || t('ventana en blanco'), s = p.length > 40 ? p.slice(0, 39) + '…' : p
      c.push(wins.has(parent) ? ['↖ ' + t('Abierta desde «{s}»', { s }), 'op', 'opener', t('Abierta desde «{s}»: clic para ir a esa ventana', { s: p })]
        : ['↖ ' + t('Abierta desde «{s}», ya cerrada', { s }), 'off', '', t('La ventana que abrió esta ya se cerró')])
    }
    if (noCors) c.push([t('CORS desactivado') + ' ✕', 'err', 'cors', t('Política del mismo origen desactivada en esta ventana: clic para activarla (Ctrl+Shift+X)')])
    const regla = r => `${r.metodo ? String(r.metodo).toUpperCase() : '*'} ${r.ruta}`, lentas = mocks.filter(r => r.real), falsas = mocks.filter(r => !r.real)
    if (falsas.length) c.push(['Mocks: ' + t(falsas.length === 1 ? '1 regla' : '{n} reglas', { n: falsas.length }) + ' · ' + t(mockN === 1 ? '1 respuesta' : '{n} respuestas', { n: mockN }), 'warn', 'mocks',
      t('Respuestas falsas en esta página; clic abre los ajustes') + '\n' + falsas.map(r => `${regla(r)} → ${r.estado || 200}${r.retraso ? ` (${r.retraso} ms)` : ''}`).join('\n')])
    if (lentas.length) c.push([t('Rutas lentas: {n}', { n: lentas.length }) + ' · ' + t(slowN === 1 ? '1 petición' : '{n} peticiones', { n: slowN }), 'warn', 'mocks',
      t('Van al servidor de verdad, pero más tarde; clic abre los ajustes') + '\n' + lentas.map(r => `${regla(r)} (+${r.retraso || 0} ms)`).join('\n')])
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
  let tiraS = null // las pestañas, si van en la barra de título (estilo «una sola barra»)
  // La pastilla de la barra (y de la tira): el perfil con nombre, la aislada o el principal (casa gris, sin la línea de color, y solo si hay otros perfiles: pedido del usuario)
  const pastilla = () => iso ? apariencia.iso() : !P && !hayOtros() ? null : (a => ({ n: a.principal ? t('Principal') : a.n, c: a.color, svg: a.svg, principal: a.principal }))(apariencia.de(P))
  const aLaTira = () => win.pinta({ t: pag ? t('Ajustes') : idle() ? '' : pageTitle || me.title(), u: me.url(), carga: wc.isLoading() && !wc.getURL().startsWith('data:'), av: !!dlg.modal, pf: pastilla() }) // su pestaña
  const topH = (c = chips()) => G() + (c.some(x => x[4] !== 't') ? G2 : 0)
  let altoV = G()
  const cmds = () => { try { return CMDS } catch { return [] } } // antes de declararse, al abrir
  const paintTitle = force => { // la URL que se muestra es la original si se ve la página de error
    if (win.isDestroyed() || title.webContents.isDestroyed()) return // un evento que llega con la ventana ya cerrada
    const u = failed || (blank() ? '' : wc.getURL()), changed = force === true || u !== shownUrl; shownUrl = u
    const h = wc.navigationHistory
    const c = chips(), t2 = topH(c) > G(); if (t2 !== two || G() !== altoV) { two = t2; altoV = G(); layout() }
    dlg.paint() // la pregunta que haya, en su tarjeta
    const m = u && marcadores.find(u) // la estrella: ☆ o ★ (con la carpeta en la ayuda)
    const n = numShown(), shown = pag ? t('Ajustes') : idle() ? '' : pageTitle // el inicio, sin título ni campo: solo el buscador del centro (pedido del usuario)
    const ot = `${n ? n + ' · ' : ''}${shown || u.replace(/^https?:\/\//, '') || 'argonauta'}` // en la barra de tareas y el Alt+Tab: sin título, la URL; el inicio, «argonauta»
    if (tab) aLaTira()
    if (ot !== osTitle) { osTitle = ot; win.setTitle(ot) }
    const o = { pf: pastilla(), num: n, title: shown, url: u, local: local(u), cand: local(u) || !/^https?:/.test(u) ? '' : failed ? /^https:/.test(u) && certDe(ses, u)?.error ? 'mal' : '' : /^https:/.test(u) ? (c => !c?.error ? 'si' : c.aceptado ? 'acep' : 'mal')(certDe(ses, u)) : 'no', name: local(u) ? portName(u) : '', mode: ajustes.urlMode, changed: changed && !!u, chips: c.map(([a, b, d, tip, ...r]) => [a, b, d, atajosM.en(tip), ...r]), back: h.canGoBack(), fwd: h.canGoForward(),
      loading: wc.isLoading() && !wc.getURL().startsWith('data:'), page: !!u, des: descargas.estado(P) || { n: 0, pct: 0, nueva: false }, blq: (({ aplica, on, permitido, n }) => ({ aplica, on, permitido, n }))(anuncios.estado(wc.id, failed || wc.getURL())), oculto: barraM.ocultos(PG), orden: barraM.orden(), bar: barraM.pintura(cmds()), casa: inicioM.cfg(), pest: tab && !pestanas.una(), ia: chatIA.boton() ? ia.estado() : '',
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
      tst = new WebContentsView({ webPreferences: { ...mem, focusOnNavigation: false } }); // al cargar no le quita el foco a la página
      tst.setBackgroundColor('#0000'); tst.setVisible(false)
      win.contentView.addChildView(tst); tst.webContents.loadURL(alMostrar(TOAST)); tst.webContents.on('before-input-event', keys)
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
  const quitarToast = id => { if (tst && !tst.webContents.isDestroyed()) tst.webContents.executeJavaScript(`quitar(${JSON.stringify(id)})`).catch(() => {}) }
  const note = (s, o = {}) => toast(s, typeof o === 'string' ? { tono: o } : o) // o: el tono, o las opciones de toast()
  const paintAll = () => { for (const w of wins) w.paint() }
  // Número de la ventana (en este proceso): el más bajo libre, así quedan chicos y cada una conserva el suyo. Se muestra
  // (título del sistema, barra, paleta) solo si hay más de una; Ctrl+1…9 va a esa ventana
  const num = (() => { const used = new Set([...wins].map(w => w.n)); let n = 1; while (used.has(n)) n++; return n })()
  const numShown = () => !tab && wins.size > 1 ? num : 0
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
  // Cambió algún atajo: las vistas ya creadas nombran el de antes, así que se cargan de nuevo. Las que se ven (o guardan lo
  // que se está haciendo) no: esas, al volver a esta ventana
  let viejas = false; const puestas = new WeakMap() // vista -> la URL que se le puso
  const alDia = () => {
    if (win.isDestroyed()) return; viejas = false
    for (const v of win.contentView.children) {
      const w = v.webContents, n = w && !w.isDestroyed() && PASIVAS[w.getURL().split('#').pop()]; if (!n || !w.getURL().startsWith('data:')) continue
      const u = alMostrar(n); if (u === puestas.get(v)) continue
      const inicio = v === bar.made && v.getVisible() && idle() && win.isFocused()
      if (v !== title && v.getVisible() && !inicio) { viejas = true; continue }
      puestas.set(v, u); w.loadURL(u); if (inicio) showBar()
    }
  }
  const releer = () => { // los ajustes cambiaron en otro proceso: la sección abierta y el autocompletado de la página
    if (['general', 'apariencia', 'avisos', 'atajos', 'busqueda', 'chatia', 'descargas'].includes(panel.shown) && !atajosM.captura) panel.fill(panel.shown)
    if (wc && !wc.isDestroyed()) campos()
  }
  const me = { iso, atajos: () => alDia(), releer: () => releer(), vistaInicio: v => bar.getVisible() && bar.webContents.executeJavaScript(`vistaMk(${JSON.stringify(v)})`).catch(() => {}), ia, P, PG, win, compartir: com, permisos: per, dialogo: dlg, campos: () => campos(), descargas: des, tiene: w => !!w && w === wc, descargo, cerrandose: () => cerrando, n: num, nDe: x => tab ? x.win.marco === win.marco ? win.lugar : 0 : x.win.marco ? 0 : num, // el número con que se va a ella desde x
    teclas: (e, i) => keys(e, i), pestana: () => pestana(), barraVista: () => title, tira: s => { tiraS = s; if (!title.webContents.isLoading()) title.webContents.executeJavaScript(`tabs(${JSON.stringify(s)})`).catch(() => {}) }, pastilla: x => iso ? dv.toggleInfo(x, 'iso') : paleta.perfiles(), duplicar: () => dup(), recargar: () => reload(), reabrir: () => reopen(), used: Date.now(), thumb: null, perfil: () => iso ? apariencia.iso() : P && (a => ({ n: a.n, c: a.color, svg: a.svg }))(apariencia.de(P)), label: () => label(), paint: paintTitle, soon: () => paintSoon(), parent, title: () => pageTitle || me.url().replace(/^https?:\/\//, ''), note: (s, o) => note(s, o), actualizar: () => win.visible !== false && !bien.visible() && !dlg.modal && (bien.show('act'), true), ajustes: (s, q) => panel.open(s, q), esAjustes: () => pag, desde: w => { desdeV = w }, irA: u => nav(u), usarSesion: n => paleta.usarSesion(n), users: s => users(s), rules: u => rules(u), focused: () => !win.isDestroyed() && win.isFocused(),
    state: () => { // para reabrirla: URL, perfil e historial (no las aisladas: su sesión se borra; ni las en blanco)
      if (iso || popup || !wc || wc.isDestroyed() || (blank() && !failed)) return null
      const h = wc.navigationHistory
      return { url: failed || wc.getURL(), perfil: own ? perfil : '', entries: failed ? null : h.getAllEntries(), index: h.getActiveIndex() }
    }, url: () => failed || (blank() ? '' : wc.getURL()),
    focus: () => { me.used = Date.now(); if (win.isMinimized()) win.restore(); win.show(); win.focus() }, reload: o => { // argo --reload: o es un origen, o '' para todas
    const u = failed || wc.getURL()
    if ((blank() && !failed) || (o && u !== o && !u.startsWith(o + '/'))) return false
    if (failed) nav(failed); else { dv.ours(); wc.reload(); note(t('Recargada por `argo --reload`'), { icono: 'recargar', id: 'recarga', tipo: 'recargas' }) } return true
  } }
  win.me = mio.de = me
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
    me.used = Date.now(); foco(true); if (viejas) alDia()
    if (!iso && !process.argv.includes('--temp')) ajustes.ultimo(P) // al abrir argonauta, en este perfil
    // Si al volver nada de adentro tiene el foco, o solo la barra de título (no tiene atajos propios), a la página o a lo
    // que esté abierto (a un alert que salió en segundo plano, siempre: la página detenida no recibe teclas): sin esto, tras Ctrl+Tab había que hacer clic. Después de que Chromium reponga el suyo
    setTimeout(() => { if (!win.isDestroyed() && win.isFocused() && (dlg.modal ? !dlg.modal.webContents.isFocused() : !win.contentView.children.some(v => v !== title && v.webContents?.isFocused()))) rest({ abrir: false }) }, 50) // sin abrir la barra: al arrancar, la página aún no navegó
  }); win.on('blur', () => { snap(); if (!title.webContents.isDestroyed()) foco(false) })
  wins.add(me); for (const w of wins) if (w !== me) w.paint() // las otras muestran su número desde que hay dos
  // «Seguir donde lo dejaste» (Ajustes › General): la ventana en blanco con la que arranca el proceso abre las de la última vez
  if (ask && (ajustes.prefs.restaurar === 'seguir' || ventanas.last(P)?.reinicio)) setTimeout(() => { if (!win.isDestroyed() && ultimas()) restoreLast() }) // o tras reiniciar o actualizar: donde estaban
  title.webContents.on('did-finish-load', () => { if (win.isDestroyed()) return; paintTitle(); if (tiraS) title.webContents.executeJavaScript(`tabs(${JSON.stringify(tiraS)})`).catch(() => {}); /* directo: aquí isLoading() todavía puede decir que sí */ foco(win.isFocused()) }) // por si la página navegó antes de que cargara la barra; o si ya se cerró la ventana

  const zoom = d => { // d: +1, -1 o 0 (100 %)
    const z = Math.round(wc.getZoomFactor() * 100), f = d > 0 ? ZF.find(f => f > z) : d < 0 ? ZF.findLast(f => f < z) : 100
    if (f) wc.setZoomFactor(f / 100)
    paintTitle()
  }
  const hist = d => { // atrás/adelante, saltando la entrada del intento fallido (volvería a fallar y cortaría el historial)
    const h = wc.navigationHistory; let j = h.getActiveIndex() + d
    while (failed && h.getEntryAtIndex(j)?.url === failed) j += d
    if (j < 0 || j >= h.length()) return
    if (idle()) { bar.setVisible(false); page.setBackgroundColor('#fff'); wc.focus() } // desde el inicio: la barra taparía la página
    h.goToIndex(j)
  }
  const reload = () => { col.mirar(); settled(() => { if (failed) return nav(failed); dv.ours(); wc.reload() }) }
  const hard = () => settled(() => hard1())
  const hard1 = () => { if (failed) return nav(failed); dv.ours(); wc.reloadIgnoringCache(); toast(t('Recargada sin caché'), { icono: 'recargar', id: 'recarga', tipo: 'sincache' }) } // la normal no avisa
  const errs = new Map() // página de error (data:) -> URL que falló, para volver a ella con atrás/adelante
  const showError = (u, h1, why, detail, seguir) => { const d = errorPage(u, h1, why, detail, seguir); failed = u; errs.set(d, u); wc.loadURL(d).catch(() => {}) }
  // «Continuar de todos modos» en la página de error de un certificado que no pasa: lo avisa la página (no es de fiar), así que
  // se confirma en la tarjeta de argonauta, con el certificado que falló; aceptado, queda para ese host:puerto y esa huella (perfiles.js)
  const seguirCert = async () => {
    const u = failed, r = u && wc.getURL().startsWith('data:') && certRechazado(ses, u); if (!r) return
    const h = (() => { try { return new URL(u).host } catch { return u } })()
    const i = await dlg.elegir({ titulo: t('¿Confiar en el certificado de {h}?', { h }),
      texto: t('Ninguna autoridad conocida lo garantiza ({e}): cualquiera en la red podría hacerse pasar por este sitio. Continúa solo si sabes qué equipo es.', { e: r.error }) +
        `\n\n${t('Emitido para: {p}', { p: r.para || '—' })}\n${t('Emitido por: {d}', { d: r.de || '—' })}\n${t('Huella: {f}', { f: r.huella })}`,
      opciones: [t('Confiar y continuar')] })
    if (i === 0 && failed === u && confiarCert(ses, u, r.huella)) nav(u)
  }

  // Vistas superpuestas: ayuda, credenciales, extensiones, barra de URL, buscar y autenticación
  const toggleHelp = () => { helping = !helping; if (helping) mkv.setVisible(false); help.setVisible(helping); helping ? help.webContents.focus() : rest()
    if (helping) help.webContents.executeJavaScript(`extra(${JSON.stringify(CMDS.filter(c => atajosM.DEF[c[1]]?.length === 0 && atajosM.texto(c[1])).map(c => [atajosM.texto(c[1]), c[0]]))})`).catch(() => {}) } // los que puso el usuario
  // Ventana en blanco (sin página ni error): la barra no se cierra, para que no quede un hueco negro. Al cerrar algo
  // encima (ajustes, paleta, ayuda) se vuelve a ella; navegar sí la quita (nav)
  const idle = () => blank() && !failed
  // Al cerrar una vista: a la que siga abierta (cerrar el panel del chat no cierra las otras), a la barra si la ventana está
  // en blanco, o a la página. Sin mirar las abiertas, la barra se ponía encima de ellas
  const rest = ({ abrir = true } = {}) => {
    const v = [dlg.modal, bien.view, pal, mkv, help, ...panel.views(), ...deHerramienta()].find(v => v?.getVisible())
    v ? v.webContents.focus() : !idle() ? wc.focus() : bar.getVisible() ? bar.webContents.focus() : abrir ? showBar() : wc.focus() // ya a la vista: sin borrar lo escrito
  }
  const hideBar = force => {
    if (!force && idle()) return bar.webContents.executeJavaScript('i.value = ""; hist = false; show(); i.focus()').catch(() => {}) // Esc: solo borra
    bar.setVisible(false); wc.focus()
  }
  // La URL se edita en su campo de la barra de título (lugarU: dónde está, lo avisa titulo.html): la vista cubre toda la ventana, transparente
  const barFija = m => { try { lugarU = JSON.parse(m) } catch { return } if (barEn && lugarU && bar.getVisible()) barEn = lugarU, bar.webContents.executeJavaScript(`ancla(${m})`).catch(() => {}) }
  { const ver = bar.setVisible; let edita = false; bar.setVisible = b => { ver(b); if (edita !== (b && !!barEn)) edita = !edita, title.webContents.isDestroyed() || title.webContents.executeJavaScript(`document.body.classList.toggle('edita', ${edita})`).catch(() => {}) } }
  const showBar = () => { // con el historial del perfil, para sugerir
    barEn = idle() || full ? null : lugarU; barLugar(); mkv.setVisible(false); bar.setVisible(true); bar.webContents.focus()
    const a = iso ? { ...apariencia.iso(), color: apariencia.iso().c } : apariencia.de(P), pf = { n: a.n, c: a.color, svg: a.svg, principal: a.principal, iso: !!iso } // en el inicio, arriba de la barra
    bar.webContents.executeJavaScript(`busqueda = ${buscador.busqueda}; i.value=${JSON.stringify(failed || (blank() ? '' : wc.getURL()))};ancla(${JSON.stringify(barEn)});i.focus();i.select();i.scrollLeft=0;` +
      `recent(${JSON.stringify(conPeso())}, ${idle()}, ${idle()}, ${JSON.stringify(lastOffer())}, ${JSON.stringify(marcadores.flat())}, ${JSON.stringify(pf)}, ${JSON.stringify({ n: buscador.actual().n, hosts: cortos() })}, ${JSON.stringify(iconos.mapa())}, ${JSON.stringify(inicioM.vista(P))}, ${JSON.stringify(idle() && !iso && inicioM.masVisitados(P) ? masVisitados() : [])})`).catch(() => {})
  }
  // El historial con lo que pesa el sitio de cada página (w, en escalones: dentro de uno manda lo reciente), para ordenar las sugerencias
  const conPeso = () => { const p = pesos(); return vistas().map(x => { const v = !x.q && p[historialM.sitio(x.u)]; return v ? { ...x, w: Math.round(Math.log2(1 + v)) } : x }) }
  // Los hosts de una palabra que ya se visitaron o están en marcadores (http://backend/): se abren, no se buscan
  const cortos = () => [...new Set([...visits(), ...marcadores.flat()].map(x => { try { return new URL(x.u).hostname } catch { return '' } }).filter(h => h && !/[.:]/.test(h)))]
  const go = () => bar.webContents.executeJavaScript('ir()').then(u => { if (u) nav(buscador.destino(u, cortos())), hideBar(true) })
  // Alt+Inicio, la casa de la barra o la paleta: el inicio en esta misma ventana. La página queda en el historial (Alt+←
  // vuelve a ella); la barra aparece al llegar a about:blank (did-navigate)
  const inicio = () => {
    panel.hide(); pal.setVisible(false); mkv.setVisible(false); help.setVisible(helping = false); if (finding) hideFind()
    for (const v of deHerramienta()) if (v?.getVisible()) v.setVisible(false)
    if (idle()) return showBar()
    col.mirar(); wc.loadURL('about:blank').catch(() => {}) // si la página pregunta por cambios sin guardar y se queda, no pasa nada
  }
  const casa = () => { const c = inicioM.cfg(); c.accion === 'ventana' ? fresh() : c.accion === 'url' ? nav(c.url) : inicio() } // lo que se eligió para el botón
  let finding = false, findText = ''
  const showFind = () => { // con el visor de JSON y XML, su búsqueda: también encuentra lo que está plegado
    if (!conVisor) return verFind()
    world('window.__visor?.buscar()').then(si => si ? wc.focus() : verFind())
  }
  const verFind = () => { finding = true; find.setVisible(true); find.webContents.focus(); find.webContents.executeJavaScript('i.focus(); i.select()') }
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
    const l = mocksFor(u), b = blocksFor(u), d = dv.devUrl(u); mockN = slowN = blockN = 0; dv.rulesChanged(); if (/^https?:/.test(u)) mockBase = new URL(u).origin
    red.load(P)
    if (JSON.stringify([l, b, d]) !== JSON.stringify([mocks, blocked, dev])) { mocks = l; blocked = b; dev = d; emulate() }
    paintTitle()
  }
  const mock = (w, p) => { // Fetch.requestPaused: responde con la regla que coincide, o deja seguir la petición
    const q = p.request, r = mocks.find(x => mockHit(x, q.url, q.method))
    const send = (c, a) => w.debugger.sendCommand(c, { requestId: p.requestId, ...a }).catch(() => {})
    if (!r) return send('Fetch.continueRequest')
    if (r.real) { // una ruta lenta: va al servidor de verdad, después del retraso (el preflight de CORS, enseguida)
      if (q.method === 'OPTIONS') return send('Fetch.continueRequest')
      slowN++; paintSoon(); return setTimeout(() => send('Fetch.continueRequest'), +r.retraso || 0)
    }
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

  // Atajos (atajos.js dice de qué comando es cada combinación): llegan de la página (inPage) y de las vistas internas
  let pass = '' // Ctrl+B, Ctrl+U… reenviado a un editor de la página: esa vez no es un atajo
  const world = code => wc.executeJavaScriptInIsolatedWorld(1001, [{ code }]).catch(() => {})
  const editing = () => world('const a = document.activeElement; !!a && (a.isContentEditable || a.tagName === "IFRAME")')
  // Lo que hace la tecla si no es lo mismo que en la paleta: las vistas se abren y se cierran con el mismo atajo
  const TECLA = { paleta: () => paleta.toggle(), imprimir: () => imp.toggle(), ajustes: () => panel.toggle(), credenciales: () => panel.toggle('credenciales'), extensiones: () => panel.toggle('extensiones'), boveda: () => bovT(),
    marcadores: () => listas.toggle('marcadores'), historial: () => listas.toggle('historial') }
  const EDITOR = new Set(['Ctrl+B', 'Ctrl+U', 'Ctrl+I', 'Ctrl+K'])
  const keys = (e, i, inPage) => {
    if (sw.keyUp(i)) return // el Ctrl que se suelta con el visor abierto, si el foco aún no había pasado a él
    if (i.type !== 'keyDown') return
    const c = i.control || i.meta, k = atajosM.combo(i)
    if (inPage && k && k === pass) { pass = ''; return }
    if (c && i.key === 'Tab') sw.step(i.shift ? -1 : 1, i.isAutoRepeat)
    else if (tab && k === 'Ctrl+Shift+W' && atajosM.de(i) === 'cerrar') win.real.close() // la ventana con todas sus pestañas
    else if (c && !i.shift && !i.alt && /^Digit[1-9]$/.test(i.code)) jump(+i.code[5]) // por la tecla, no el carácter
    else {
      const id = atajosM.de(i); if (!tab && /^pest-/.test(id)) return // sin pestañas, para la página
      const f = TECLA[id] || CMDS.find(x => x[1] === id)?.[2]; if (!f) return // sin atajo: para la página
      if (!inPage || !EDITOR.has(k)) f()
      else editing().then(ed => { // en un editor (contenteditable o iframe) son negrita, subrayado, cursiva y enlace
        if (!ed) return f()
        pass = k; setTimeout(() => pass = '', 300)
        for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: k.slice(-1), modifiers: ['control'] })
      })
    }
    e.preventDefault()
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
  // Respuestas sin cuerpo (vacia.js): en vez de una ventana en blanco, qué respondió el servidor
  const explicar = () => { if (status >= 200 && !failed && /^https?:/.test(wc.getURL())) world(`(${vacia.pintar})(${JSON.stringify(vacia.textos(status, statusText))})`) }
  let conVisor = false // la página se ve con el visor de JSON y XML (visor.js)
  const formato = () => { // solo si la respuesta es JSON o XML; si no, no toca nada
    const w = wc, u = w.getURL(); if (failed || !visorM.activo() || !/^(https?|file):/.test(u)) return
    world(`(${visorM.visor})(${JSON.stringify(visorM.visorT())})`).then(si => { if (w === wc && !w.isDestroyed() && u === w.getURL()) conVisor = si === true })
  }
  const VACIA = { recargar: () => reload(), info: () => dv.toggleInfo(), inspector: () => ins.toggle(), encabezados: () => panel.open('encabezados') }
  const sinNada = d => { // 204 y 205: la página que estaba se queda
    note(t('El servidor respondió {s}, sin contenido: la página no cambia', { s: d.statusCode }), { id: 'nada' })
    const w = wc, fin = () => { if (!win.isDestroyed() && w === wc && idle()) { page.setBackgroundColor('#161618'); showBar() } }
    w.isLoading() ? w.once('did-stop-loading', fin) : fin() // en una ventana en blanco, de vuelta al inicio
  }
  // La página: se vuelve a crear al cambiar de perfil (ventana en blanco -> localhost) o al activar/desactivar CORS
  const mount = (u, adopted) => {
    const had = dt.inside(); if (had) dt.close() // las DevTools de la página vieja: se vuelven a abrir en la nueva
    if (page) { endAuth(); win.contentView.removeChildView(page); wc.close() }
    if (adopted) { ses = adoptSes; page = new WebContentsView({ webContents: adopted }) }
    else { ses = iso || own || sessionFor(u); page = new WebContentsView({ webPreferences: { session: ses, webSecurity: !noCors } }) }
    const w = wc = page.webContents, wid = w.id
    descargas.vigilar(ses, P); require('./anuncios').vigilar(ses); red.watch(ses, wid, (k, d) => w === wc && (k === 'nada' ? sinNada(d) : dv.netEvent(k, d)), P); w.once('destroyed', () => red.unwatch(wid))
    w.on('destroyed', () => { if (w !== wc || win.isDestroyed()) return; muerta = true; if (saliendo) salir = true; win.close() }) // window.close() desde la página
    win.contentView.addChildView(page, 1); page.setBackgroundColor(u === 'about:blank' ? '#161618' : '#fff')
    per.fuera(); dlg.vigilar(w); col.vigilar(w); wc.on('before-input-event', (e, i) => keys(e, i, true)); if (active(sim())) emulate()
    wc.debugger.on('message', (e, method, p) => {
      if (method === 'Fetch.requestPaused') mock(w, p)
      else if (method === 'Network.loadingFailed' && p.blockedReason === 'inspector') blockN++, paintSoon() // bloqueada por bloqueos.json
      if (dev) dv.cdp(w, method, p) // peticiones, WebSocket y errores con su stack (problemas.js)
    })
    wc.on('did-start-navigation', (e, ...a) => { const url = e.url ?? a[0], same = e.isSameDocument ?? a[1], main = e.isMainFrame ?? a[2]
      if (main && !same && !url.startsWith('data:')) rules(url)
      if (main && !same) dv.navStart()
      if (main && !same && !e.initiator) dlg.navega() // la pidió el usuario, no la página
      if (main && !same) leave({ preventDefault() {} }, url) }) // atrás/adelante y las demás que no pasan por will-navigate: la vista se cierra igual
    const leave = (e, url, main = true) => { // sin CORS no se sale de localhost: al irse, se reactiva
      if (!noCors || !main || local(url) || url.startsWith('data:')) return
      e.preventDefault(); noCors = false; setImmediate(() => { mount(url); nav(url); note(t('CORS activado de nuevo: la página salió de localhost'), 'warn') })
    }
    wc.on('will-navigate', (e, ...a) => leave(e, e.url ?? a[0]))
    wc.on('will-redirect', (e, ...a) => leave(e, e.url ?? a[0], e.isMainFrame ?? a[2]))
    let sitioAhora = '' // el sitio de la última página: una visita cuenta al llegar desde otro (no las recargas ni las páginas del mismo sitio)
    const visita = u => { const s = historialM.sitio(u); if (s && s !== sitioAhora && !iso && !process.argv.includes('--temp')) contar(u); sitioAhora = s }
    const corta = s => s.replace(/^\w+:\/\/(www\.)?|^www\.|\/$/gi, '')
    const keep = u => { // historial del perfil (no las aisladas ni con --temp); sin <title>, Chromium da la URL como título
      if (iso || process.argv.includes('--temp')) return
      const ti = wc.getTitle(); remember(u, corta(u).startsWith(corta(ti)) ? '' : ti)
    }
    wc.on('did-navigate', (e, u, code, text) => {
      if (pag && u !== 'about:blank') { pag = false; panel.dejar() } // la pestaña de los ajustes fue a otra página: una pestaña común
      const data = u.startsWith('data:'); if (u !== 'about:blank') cargo = true; failed = data ? errs.get(u) ?? failed : null; dv.navigated(u, data)
      conVisor = false; pageTitle = '' // si la página nueva tiene <title>, llega después (page-title-updated)
      status = data ? 0 : code; statusText = text || ''; keep(u); if (!data) visita(u); ia.navego()
      per.fuera(); dlg.fuera(); fav.navega(data ? '' : u); if (!data) log.fuera(u)
      if (u === 'about:blank' && cargo) { page.setBackgroundColor('#161618'); showBar() } // volvió al inicio (inicio(), o atrás hasta la ventana en blanco)
      paintTitle()
    })
    wc.on('page-favicon-updated', (e, l) => { if (w === wc && !failed && !w.getURL().startsWith('data:')) fav.anuncia(w.getURL(), l) })
    wc.on('did-navigate-in-page', (e, u, main) => main && (keep(u), paintTitle())) // rutas de SPA (pushState) y #hash
    wc.on('did-start-loading', () => paintTitle()); wc.on('did-stop-loading', () => { dlg.quieta(); paintTitle() }) // barra de carga y botón de recargar/detener
    wc.on('did-fail-load', (e, code, desc, u, main) => { // -3 = navegación cancelada (no es un error real)
      if (main && code !== -3 && !u.startsWith('data:')) showError(u, t('No se pudo abrir la página'), why(code), `${desc} (${code})`, code <= -200 && code > -300 && !!certRechazado(ses, u))
    })
    wc.on('render-process-gone', (e, d) => { // sin esto la ventana queda en blanco
      if (w !== wc || d.reason === 'clean-exit' || win.isDestroyed() || col.caida(w)) return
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
    wc.on('dom-ready', () => { if (w === wc && !failed && /^(https?|file):/.test(w.getURL())) fav.lista(w.getURL()); explicar(); formato(); users(false); log.watch(); campos(); imp.preparar() })
    wc.on('console-message', (e, ...a) => { // arg:login:<i>[:s] = el usuario eligió (y :s, enviar el formulario)
      const text = String(e.message ?? a[1]), src = (e.sourceId ?? a[3]) ? `${e.sourceId ?? a[3]}:${e.lineNumber ?? a[2]}` : ''
      if (dv.consoleMsg(text, (e.level ?? a[0]) === 'error' || a[0] === 3, src, dev)) return // los errores se cuentan; los de CORS avisan
      if (text === 'arg:enviado') return log.sent() // un login enviado (guardar.js)
      if (text === 'arg:cert-seguir') return seguirCert() // la página de error de un certificado: confirmarlo
      if (text === 'arg:imprimiendo') return col.imprimiendo() // window.print() del sistema: detiene a la página
      if (text === 'arg:imprimir') return imp.show() // window.print() sin impresoras (imprimir.js)
      if (text === 'arg:visor:copiar') return world('window.__visor?.copia').then(s => s && copiarVisor(s))
      if (text.startsWith('arg:vacia:')) return VACIA[text.slice(10)]?.()
      if (text === 'arg:campos') return camposCola() // campos.js
      if (rel.aviso(text)) return
    })
    // window.open con tamaño (OAuth, pagos…): un popup de verdad, que se cierra con esta ventana. Lo demás (window.open sin
    // tamaño, target=_blank también en formularios POST, rueda, Ctrl/Shift+clic): otra ventana de argonauta que adopta la
    // página ya creada, así conserva el POST (reportes de Jasper y similares), window.opener y el nombre de la ventana
    // Bloqueador de ventanas, como el de Chrome (Electron no lo trae: una página abría todas las que quisiera, sin un clic): fuera de
    // localhost, cada ventana que abre la página necesita un clic o una tecla del usuario en los últimos 5 s, y lo gasta
    // Un clic vale para las que la página abre en ese mismo momento (1 s desde la primera, hasta 5): un botón que abre dos servlets (un XML
    // y un PDF) abría solo el primero. En la red privada (10.x, 192.168.x, 172.16-31.x), como en localhost: sin bloqueo
    let activo = 0, rafaga = 0, enRafaga = 0
    wc.on('input-event', (e, i) => { if (/^(mouseDown|rawKeyDown|keyDown|touchStart|gestureTap)$/.test(i.type)) activo = Date.now() })
    const deRed = u => { try { return /^https?:$/.test(new URL(u).protocol) && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d/.test(new URL(u).hostname) } catch { return false } }
    const bloquear = (url, postBody) => {
      if (local(wc.getURL()) || deRed(wc.getURL())) return false
      if (Date.now() - activo < 5000) { activo = 0; rafaga = Date.now(); enRafaga = 1; return false }
      if (Date.now() - rafaga < 1000 && enRafaga < 5) { enRafaga++; return false }
      const u = /^https?:/i.test(url) && !postBody ? url : ''
      note(t('Se bloqueó una ventana que la página abrió sola'), { id: 'popup', tono: 'warn', ...(u && { boton: t('Abrirla'), accion: () => twin(u) }) })
      return true
    }
    // Dónde hizo clic el usuario (anuncios.CLICS, en el mundo aislado, con la clave de esta página): para reconocer las ventanas de anuncios
    let ultimoClic = null, claveClic = ''
    const vigilarClics = () => { if (!anuncios.vigilaVentanas(wc.getURL())) return; claveClic = require('crypto').randomBytes(12).toString('hex'); ultimoClic = null; world(anuncios.CLICS(claveClic)) }
    wc.on('dom-ready', vigilarClics)
    wc.on('console-message', (e, ...a) => {
      const m = String(e.message ?? a[1]), p = 'arg:blq-clic:'; if (!claveClic || !m.startsWith(p + claveClic + ':')) return
      try { const o = JSON.parse(m.slice(p.length + claveClic.length + 1)); ultimoClic = { t: Date.now(), l: String(o.l || ''), s: !!o.s } } catch {}
    })
    // El truco de las ventanas de anuncios: abrir una en blanco (o en un acortador) y mandarla después al anuncio. Sus primeras navegaciones
    // (15 s) se miran con la página que la abrió: si va a un dominio de las listas, se cierra
    const anuncioDespues = nueva => {
      const madre = wc.getURL(), madreId = wc.id, hasta = Date.now() + 15000; let hecho = false
      const mira = (e, ...a) => {
        const url = e.url ?? a[0], main = e.isMainFrame ?? a[2] ?? true; if (hecho || !main || Date.now() > hasta || nueva.isDestroyed() || !anuncios.esVentana(url, madre)) return
        hecho = true; anuncios.ventanaCortada(madreId, url)
        // fuera del evento: cerrar (o parar) la página dentro de su propia navegación tumba a Electron (probado)
        setTimeout(() => { const w = [...wins].find(w => w.tiene(nueva)); if (w) w.win.close(); else if (!nueva.isDestroyed()) nueva.close() }, 30)
      }
      for (const ev of ['will-navigate', 'will-redirect', 'did-start-navigation']) nueva.on(ev, mira)
    }
    wc.setWindowOpenHandler(({ url, disposition, features, postBody, referrer }) => {
      if (permisos.esquema(url)) { // target=_blank o window.open a una aplicación (claude://…): se pregunta aquí, sin una ventana vacía
        permisos.abrirApp(wc, url, wc.getURL()).then(si => si && shell.openExternal(url).catch(() => {})); return { action: 'deny' } }
      if (anuncios.esVentana(url, wc.getURL())) { anuncios.ventanaCortada(wc.id, url); return { action: 'deny' } } // una ventana de anuncios: sin abrirla ni avisar
      if (disposition === 'foreground-tab' || disposition === 'new-window') { // las que decide la página (no la rueda ni Ctrl+clic, que son del usuario)
        if (anuncios.sospechosa({ url, pagina: wc.getURL(), clic: ultimoClic, conTamano: disposition === 'new-window' && !!features, de: referrer?.url })) {
          anuncios.ventanaCortada(wc.id, url || 'about:blank'); const u = /^https?:/i.test(url) && !postBody ? url : ''
          note(t('Se bloqueó una ventana que parecía un anuncio'), { id: 'popup', tono: 'warn', ...(u && { boton: t('Abrirla'), accion: () => twin(u) }) })
          return { action: 'deny' }
        }
      }
      if (bloquear(url, postBody)) return { action: 'deny' }
      // con tamaño: un popup (login con Google, OAuth), también de argonauta para que tenga el gestor de contraseñas y las passkeys
      const popup = disposition === 'new-window' && features ? medida(features) : null
      // foreground-tab: la decidió la página (target=_blank, window.open); background-tab y new-window: rueda, Ctrl/Shift+clic
      const from = disposition === 'foreground-tab' || popup ? me : null
      return { action: 'allow', createWindow: o => {
        open('', false, { ...mio, fondo: disposition === 'background-tab', aparte: disposition === 'new-window', junto: true, adopt: o.webContents, ses, parent: from, popup })
        anuncioDespues(o.webContents)
        // Electron cierra la hija cuando la página madre se destruye (current-render-view-deleted): al cerrar la pantalla
        // del sistema se cerraba su reporte de Jasper. Se quita ese oyente, que agrega justo después de createWindow
        const keep = wc.listeners('current-render-view-deleted')
        setTimeout(() => { if (!wc.isDestroyed()) for (const l of wc.listeners('current-render-view-deleted')) if (!keep.includes(l)) wc.removeListener('current-render-view-deleted', l) })
        return o.webContents
      } }
    })
    wc.on('context-menu', (e, p) => contextMenu(win, wc, p, { hist, reload, pestana: tab, twin: u => twin(u, { fondo: true }), devtools: () => dt.open(), guardar: u => des.guardar(wc, u), bitwarden: () => rel.menu(p) }))
    wc.on('did-finish-load', () => setTimeout(snap, 800)) // la miniatura del visor de ventanas, ya pintada
    wc.on('page-title-updated', (e, ti, explicit) => { pageTitle = explicit ? ti : ''; keep(wc.getURL()); paintTitle() }) // sin <title>, Chromium da la URL
    layout(); if (had) dt.open(had)
  }
  const verDocs = () => blank() ? nav(urlDocs()) : twin(urlDocs()) // con una página abierta, en otra ventana
  const nav = u => { // desde una ventana en blanco, cambia de perfil si la URL lo pide (p. ej. localhost)
    u = fix(u); failed = null
    if (noCors && !local(u)) { noCors = false; mount(u); note(t('CORS activado de nuevo: la página salió de localhost'), 'warn') }
    else if (!iso && !own && blank() && sessionFor(u) !== ses) mount(u)
    const w = wc; page.setBackgroundColor('#fff'); col.mirar()
    if (bar.getVisible()) { bar.setVisible(false); wc.focus() } // la barra fija de la ventana en blanco
    ready(ses).then(() => w.isDestroyed() || w.loadURL(u).catch(() => {})) // espera a las extensiones; un fallo de carga no es fatal
  }

  // Mensajes y teclas de las vistas internas
  const onEsc = (v, close) => v.webContents.on('before-input-event', (e, i) => atajosM.captura?.wc === v.webContents ? atajosM.captura.f(e, i) : i.type === 'keyDown' && i.key === 'Escape' ? close() : keys(e, i))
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
    const cmd = { docs: () => verDocs(), paleta: () => paleta.show(), marcadores: () => listas.marcadores(), historial: () => listas.historial(), perfil: () => paleta.perfiles(), ajustes: () => panel.open('general') }
    const fuera = m => { // un clic en la barra de título, de paso, hace lo suyo
      const [x, y] = m.slice(8).split(':').map(Number); if (idle()) return; hideBar()
      if (barEn && y < title.getBounds().height) for (const type of ['mouseDown', 'mouseUp']) title.webContents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 })
    }
    msg(v, m => m === 'arg:bar' ? idle() || hideBar() : m.startsWith('arg:bar:') ? fuera(m) : m === 'arg:go' ? go() : m === 'arg:restaurar' ? restoreLast()
      : m.startsWith('arg:cmd:') ? cmd[m.slice(8)]?.()
      : m.startsWith('arg:vista:') ? inicioM.ponerVista(P, m.slice(10))
      : m.startsWith('arg:nueva:') ? twin(fix(JSON.parse(m.slice(10))))
      : m.startsWith('arg:forget:') && olvidar(JSON.parse(m.slice(11))))
  })
  const copiarVisor = async (s, veces = 4) => { // en Windows, otro programa puede tener el portapapeles ocupado un momento
    try { await clipboard.writeText(s); note(t('Copiado'), { tono: 'ok', id: 'visor' }) }
    catch (e) { if (veces < 2) return note(t('No se pudo copiar: {e}', { e: e.message }), { tono: 'err', id: 'visor' }); await wait(150); return copiarVisor(s, veces - 1) }
  }
  const msg = (v, f) => v.webContents.on('console-message', (e, ...a) => {
    const m = e.message ?? a[1]; if (!String(m).startsWith('arg:visor:')) return f(m)
    v.webContents.executeJavaScript('window.__visor').then(o => { // el árbol de JSON y XML dentro de una vista (visor.js)
      if (m === 'arg:visor:copiar' && o?.copia) return copiarVisor(o.copia)
      if (m === 'arg:visor:abrir' && /^https?:/.test(o?.url)) twin(o.url)
    }).catch(() => {})
  })

  // Otras ventanas de argonauta (de este proceso): Ctrl+Tab / Ctrl+Shift+Tab, o «Ir a» en la paleta
  const jump = n => { const w = [...wins].find(x => x.nDe(me) === n); if (!w) return note(tab ? t('No hay pestaña {n}', { n }) : t('No hay ventana {n}', { n })); if (w !== me) w.focus() }
  const isoWin = () => blank() && !failed ? open('about:blank', true, { iso: true, gestorDe: PG, de: me }) : open(failed || wc.getURL(), false, { iso: true, gestorDe: PG, de: me })
  // La paleta de comandos y las herramientas de la llave (ordenes.js)
  const { CMDS, TOOLS } = ordenes({ bovT, blq, showBar, inicio, hist, reload, hard, showFind, paleta, des, imp, listas, fresh, pestana, tab, win, panel, isoWin, dup, sw, top, users, wipe, dt, dv, her, uti, ia, api, ins, alm, lan, nextSize, theme, network, cpu, region, cors, shot, shots, zoom, toggleHelp, verDocs, bien, reopen: (...a) => reopen(...a),
    restaurar: () => { restored = false; restoreLast() }, pantalla: () => { f11 = !f11; fullscreen() }, borde: () => { border = !border; layout() } })

  // Una ventana guardada vuelve a su perfil: si lo tiene otro argonauta, la abre él (sin su historial de atrás y adelante);
  // si ya no existe, se dice. Nunca en otro perfil
  const devolver = r => {
    const n = r.perfil || '', d = n ? path.join(PERFILES, n) : LOCAL
    if (n && !fs.existsSync(d)) { note(t('El perfil «{n}» ya no existe: no se reabrió {u}', { n, u: r.url }), 'warn'); return false }
    if ((n || persist(r.url)) && holder(d)) abrirEn(n, r.url)
    else open(r.url, false, { de: me, ...(n ? { perfil: n } : {}), restore: r.entries && r })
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
    const s = ultimas(); if (!s || !(ajustes.prefs.restaurar || s.reinicio)) return null
    const p = s.list[0].perfil || ''; return { n: s.list.length, fecha: s.fecha, perfil: p !== P && s.list.every(r => (r.perfil || '') === p) ? p : '' }
  }
  const reopen = () => {
    if (!closedWins.length && ultimas()) return restoreLast()
    const r = closedWins.pop(); if (!r) return note(t('No hay ventanas cerradas para reabrir'))
    devolver(r)
  }
  // perfil: la pastilla abre el selector, como Ctrl+Alt+P (antes, Ajustes › Perfiles)
  const ctl = { perfil: () => paleta.perfiles(), marcar: () => listas.marcar(), nombre: () => paleta.nombre(), back: () => hist(-1), fwd: () => hist(1), reload: () => reload(), hard, barramenu: () => barraM.menu(win, PG, () => panel.open('apariencia')), recmenu: () => (!blank() || failed) && reloadMenu(win, { reload, hard }), stop: () => wc.stop(), casa: () => casa(), casamenu: () => inicioM.menu(win, { barra: () => panel.open('apariencia'), ocultar: () => barraM.poner('ini', false) }), bar: () => showBar(), inspector: () => ins.toggle(), ajustes: () => panel.toggle(), ext: () => panel.toggle('extensiones'), bov: () => bovT(), min: () => win.minimize(),
    max: () => win.isMaximized() ? win.unmaximize() : win.maximize(), close: () => tab ? win.real.close() : win.close() } // con pestañas, la ✕ de la barra es la de la ventana
  const chip = { opener: () => wins.has(parent) && parent.focus(), cors, mocks: () => panel.open('mocks'), device: () => setDevice(''), errs: () => dv.showErrors(),
    zoom: () => zoom(0), net: () => network(0), cpu: () => cpu(0), region: () => region(0), blocks: () => panel.open('bloqueos'), headers: () => panel.open('encabezados'), theme: () => theme('system'), top, version: () => bien.show('act') }
  msg(title, m => { if (m.startsWith('arg:lugar:')) return barFija(m.slice(10)); if (m.startsWith('arg:otros:')) return barraM.otros(win, JSON.parse(m.slice(10)), CMDS, k => title.webContents.executeJavaScript(`boton(${JSON.stringify(k)}).click(), 1`).catch(() => {}), () => panel.open('apariencia')); if (m.startsWith('arg:pest:')) { if (tab) try { win.marco.op(JSON.parse(m.slice(9))) } catch {} return } if (m === 'arg:uti') return uti.toggle(); if (m.startsWith('arg:cmd:')) return CMDS.find(c => c[1] === m.slice(8))?.[2]?.(); if (m === 'arg:des') return des.toggle(); if (m === 'arg:ia') return ia.toggle()
    if (m === 'arg:iamenu') return chatMenu(win, { barra: () => panel.open('apariencia'), ajustes: () => panel.open('chatia'), ocultar: () => { chatIA.ponerBoton(false)
      note(t('Botón oculto: Ctrl+Alt+A sigue abriendo el chat; vuelve a mostrarlo en Ajustes › IA'), { id: 'ia', ms: 6000 }) } })
    const x = /^arg:(info|her|cand|iso|blq):(\d+)$/.exec(m); if (x) return x[1] === 'blq' ? blq.toggle(+x[2]) : x[1] === 'her' ? her.toggle(+x[2]) : dv.toggleInfo(+x[2], x[1] === 'info' ? false : x[1])
    const r = /^arg:(chip:)?(\w+)$/.exec(m); if (r) (r[1] ? chip : ctl)[r[2]]?.(), /^(ajustes|ext|bov|perfil|bar|errs|mocks|blocks|headers|opener|version|nombre|marcar|recmenu|barramenu|casa|casamenu|inspector)$/.test(r[2]) || wc.focus() })

  // La ventana
  win.on('resize', () => { layout(); if (!page) return; const b = page.getBounds(); note(`${b.width} × ${b.height}${device ? ` · ${device === 'móvil' ? t('móvil') : t('tablet')}` : ''}`, { id: 'tam', tipo: 'tam' }) }) // de la página
  // Antes de cerrar se pregunta, de a una cosa: lo que está bajando (la última ventana cierra argonauta), Claude Code
  // trabajando y los cambios sin guardar de la página (salir.js). Al salir de argonauta entero (quitting), nada
  let salir = false, cerrandose = false, saliendo = false, muerta = false, ultimo = null // salir: ya se puede; saliendo: la página se está cerrando; muerta: ya se cerró; ultimo: su estado antes de cerrarse
  const entera = () => win.marco?.cierre // se está cerrando la ventana con todas sus pestañas
  const bajando = () => (entera() ? entera().si || [...wins].some(w => w.win.marco !== win.marco) : wins.size > 1) ? 0 : descargas.activas().length
  const viva = () => !muerta && !!wc && !wc.isDestroyed() && !failed && !blank()
  const despedir = async () => {
    const n = bajando()
    if (n && !await salirDe.preguntar(win, 'descargas', t(n === 1 ? 'Hay 1 descarga sin terminar' : 'Hay {n} descargas sin terminar', { n }), t('Si cierras argonauta, se cancela.'), t('Seguir descargando'), t('Cerrar y cancelar'))) return
    if (n && entera()) entera().si = true // no volver a preguntarlo en las demás
    if (win.isDestroyed() || (ia.trabajando() && !await salirDe.preguntar(win, 'claude', t('Claude Code está trabajando'), t('Si cierras la ventana, se detiene y no termina lo que está haciendo.'), t('Dejarlo trabajar'), t('Cerrar y detener')))) return
    if (win.isDestroyed() || (api.sucias() && !await salirDe.preguntar(win, 'cambios', t('Hay peticiones sin guardar en Probar una API'), t('Si cierras la ventana, se pierden sus cambios.'), t('Quedarse'), t('Cerrar sin guardar')))) return
    if (win.isDestroyed()) return
    if (viva()) {
      dlg.cerrar(); ultimo = me.state(); saliendo = true
      if (!await salirDe.cerrar(wc)) { ultimo = null; dlg.fuera(); return }
    }
    salir = true; if (!win.isDestroyed()) win.close()
  }
  win.on('close', e => {
    if (salir || quitting || !(bajando() || ia.trabajando() || api.sucias() || viva())) return
    e.preventDefault(); if (cerrandose) return
    cerrandose = true; despedir().finally(() => { cerrandose = saliendo = false; if (!salir) win.emit('se-queda') })
  })
  win.on('close', e => { // para Ctrl+Shift+T; y si es la última, para la próxima vez que se abra argonauta
    if (e.defaultPrevented) return
    const st = ultimo || me.state(), todas = entera()?.estados || (st ? [st] : [])
    if (st) closedWins.push(st); if (closedWins.length > 10) closedWins.shift()
    if (!quitting && ![...wins].some(w => w !== me && !w.esAjustes())) try { todas.length ? ventanas.keep(todas, ownsLocal()) : ventanas.vaciar(P, ownsLocal()) } catch {} // la de los ajustes no cuenta; sin nada que reabrir, el inicio
  })
  win.on('close', e => { // se recuerdan el tamaño y la posición (no los de móvil/tablet)
    if (!e.defaultPrevented && !device && !pag && !popup) ajustes.save({ ventana: { ...(win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds()), maximized: win.isMaximized() } })
  })
  if (tab) win.on('medida', () => layout()) // cambió de tamaño mientras no se veía
  win.on('leave-full-screen', () => { if (full) { f11 = htmlFull = full = false; layout() } }) // salió por el gestor de ventanas
  win.on('app-command', (e, cmd) => cmd === 'browser-backward' ? hist(-1) : cmd === 'browser-forward' && hist(1)) // botones del ratón
  // El bloqueador cortó algo de esta página: el número del botón y la tarjeta, al día
  const alCortar = id => { if (wc && !wc.isDestroyed() && id === wc.id) { paintSoon(); blq.cambio() } }
  anuncios.alCortar.add(alCortar)
  win.on('closed', () => { // BaseWindow no cierra sus vistas solo
    anuncios.alCortar.delete(alCortar); per.fuera(); wins.delete(me); authCb?.(); authCb = null
    if (iso && ![...wins].some(w => w.iso === iso)) iso.clearStorageData().then(() => iso.clearCache()).catch(() => {}) // la última de esa sesión aislada: se olvida ya, no al salir
    for (const w of wins) w.paint() // su chip «↖» pasa a «cerrada»; con una sola ventana, sin número
    for (const v of [title, page, ...OVER.map(o => o.made), bien.view, tst, ...deHerramienta(), ...ia.views(), dt.view, ...panel.views(), ...sw.views()])
      if (v?.webContents && !v.webContents.isDestroyed()) v.webContents.close() // la página puede haberse cerrado sola (window.close)
  })
  if (adopt) mount('', adopt) // ya viene navegando
  else if (restore) { // una ventana cerrada: con su historial (atrás y adelante)
    mount(url); page.setBackgroundColor('#fff'); const w = wc; dv.ours()
    ready(ses).then(() => w.isDestroyed() || w.navigationHistory.restore({ entries: restore.entries, index: restore.index })).catch(() => w.isDestroyed() || nav(url))
  }
  else mount(url), url === 'about:blank' ? wc.loadURL(url) : nav(url) // about:blank se carga igual: sin documento no llegan las teclas
  if (v?.maximized && !popup && (!tab || win.primera)) win.maximize() // después de mount: en Windows maximizar emite resize en el acto, y layout() necesita la página
  if (win.fondo) layout(), win.esconder()
  else ask ? showBar() : pag ? panel.open(ajustesPag, ajustesQ) : wc.focus()
  if (tab && !win.fondo) win.real.show() // la que llega de otro programa (argo <url>) se ve
  if (!welcomed && !popup && (ajustes.firstRun || ajustes.novedades())) { welcomed = true; bien.show(!ajustes.firstRun) } // la primera vez, o con novedades
}
abrir.open = open
// Las features de window.open ('width=500,height=600,left=10,top=20'): lo que importa para la ventana
const medida = f => { const o = {}; for (const [, k, v] of String(f).matchAll(/(width|height|left|top)\s*=\s*(-?\d+)/gi)) o[k.toLowerCase()] = +v; return o }

module.exports = { open, opciones }
