// Una ventana = una página. BaseWindow con varias WebContentsView: barra de título (32 px), página, ayuda (F1), credenciales,
// extensiones, buscar, autenticación y barra de URL flotante. Ctrl+N abre otra en blanco, Ctrl+Shift+N una aislada y
// Ctrl+Alt+N otra con la misma página (como el clic con la rueda en un enlace), con el mismo perfil o sesión aislada.
const { app, BaseWindow, WebContentsView, session, clipboard, ClipboardItem, nativeTheme, screen, shell } = require('electron')
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net')
const { DIR, home, fix, local, lanIp, readJson, wins, abrir } = require('./comun')
const ajustes = require('./ajustes'), { MODES } = ajustes
const { TITLE, HELP, BAR, FIND, TOAST, DETAILS, INFO, AUTH, PALETTE, MARKS, WELCOME, SECTIONS, SECTION, errorPage, why } = require('./vistas')
const { PERFILES, holder, guard, temp, sessionFor, isLocalSes, ownsLocal, profileSes } = require('./perfiles')
const { HIST, visits, remember, forget, clear: clearHist, fresh } = require('./historial')
const { ready, extList, extOp } = require('./extensiones')
const guardar = require('./guardar')
const { MOCKS, mocksFor, mockHit, fulfill, saveMocks } = require('./mocks')
const { USERS, readUsers, usersFor, saveUsers, loose } = require('./usuarios')
const { picker } = require('./selector')
const { BLOCKS, blocksFor, saveBlocks } = require('./bloqueos')
const { desktopInstalled, installDesktop, removeDesktop } = require('./comandos')
const { NETS, SIZES, CPUS, REGIONS, active, emulate: cdp, fullShot } = require('./emulacion')
const { contextMenu, reloadMenu } = require('./menu')
const sesiones = require('./sesiones'), ventanas = require('./ventanas'), marcadores = require('./marcadores')
const red = require('./red'), qr = require('./qr')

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
  if (ownsLocal()) try { ventanas.keep([...wins].map(w => w.state()).filter(Boolean)) } catch {}
})

// iso: true (sesión nueva) o la sesión aislada de otra ventana. adopt y ses: la página que creó Chromium para un
// window.open o un target=_blank (ya con su navegación, POST incluido, y window.opener) y la sesión de quien la abrió;
// parent: la ventana (su `me`) cuya página la abrió, para el chip «↖» y el orden en árbol de Ctrl+Tab y la paleta;
// restore: { entries, index } de una ventana cerrada (Ctrl+Shift+T), para volver con su historial
function open(url, ask, { iso: isolate, perfil, adopt, ses: adoptSes, parent = null, restore } = {}) {
  const iso = isolate && (isolate === true ? guard(temp(`aislada-${++isolated}`)) : isolate) // en el directorio temporal
  const own = perfil && profileSes(perfil) // --perfil=nombre (null si otro proceso lo tiene: entonces, lo de siempre)
  if (perfil && !own) console.error(`argonauta: el perfil ${perfil} está en uso por otro proceso; esta ventana no lo usa`)
  // Tamaño (y posición, en la primera ventana) de la última que se cerró
  const v = ajustes.prefs.ventana, ok = n => Number.isFinite(n) && n >= 200
  const at = v && !wins.size && screen.getAllDisplays().some(({ workArea: a }) => v.x >= a.x && v.y >= a.y && v.x < a.x + a.width - 50 && v.y < a.y + a.height - 50)
  const win = new BaseWindow({ width: 1280, height: 800, ...(ok(v?.width) && ok(v?.height) && { width: v.width, height: v.height }),
    ...(at && { x: v.x, y: v.y }), icon: APP_ICON, frame: false, backgroundColor: '#666' })
  const mem = { session: session.fromPartition('vistas') } // las vistas internas, en memoria
  const [title, help, find, auth, bar, pal, mkv] = [TITLE, HELP, FIND, AUTH, BAR, PALETTE, MARKS].map(u => {
    const v = new WebContentsView({ webPreferences: mem }); win.contentView.addChildView(v); v.webContents.loadURL(u)
    if (u !== TITLE) v.setBackgroundColor('#0000'), v.setVisible(false)
    return v
  }) // la página se agrega después, en el índice 1 (mount); las secciones de los ajustes, al abrirlas (secView)

  let wel = null // la bienvenida (showWelcome)
  // Avisos de desarrollo (toasts, solo en localhost y perfiles con nombre): mine, la recarga que viene la pidió argonauta
  // (las demás son de la página: location.reload, el HMR); fails, peticiones fallidas que se juntan en un aviso;
  // redirs, las redirecciones de la navegación en curso; corsSeen, los orígenes con CORS ya avisados en esta página;
  // reqs, las fetch/XHR en curso (CDP); failList, las últimas que fallaron (para «Detalles»); socks, los WebSocket
  // abiertos; hmrDown, se cortó el del servidor de desarrollo; navSeq cuenta las navegaciones; docs, la respuesta de los
  // documentos (CDP, por URL: para la información de la página); hdrN y hdrHosts, peticiones con encabezados extra
  let mine = false, selfNav = false, fails = [], failT = null, redirs = [], corsSeen = new Set()
  let reqs = new Map(), failList = [], failN = 0, socks = new Map(), hmrDown = false, navSeq = 0, docs = new Map()
  let hdrN = 0, hdrHosts = new Set(), det = null, inf = null // det, inf: las vistas de los detalles y de la información
  let errList = [], errN = 0 // los errores de la página (con su stack en las de desarrollo, por CDP), para la lista de Problemas
  let tst = null, tstSize = null // el toast (toast()): se crea la primera vez; tstSize, lo que mide la tarjeta
  let border = false, helping = false, page, wc, ses, failed = null // failed: URL que no cargó (se muestra la página de error)
  let f11 = false, htmlFull = false, full = false // pantalla completa (F11 o un video): sin barra de título ni borde
  // DevTools dentro de la ventana (F12): una vista propia (setDevToolsWebContents) que ocupa todo el área, acoplada
  // como en Chrome (su menú de lado y su divisor funcionan); la página va encima, en el hueco que el frontend pide con
  // setInspectedPageBounds (se intercepta en su DevToolsAPI). «Undocked» en su menú, o Alt+F12, las pasa a otra ventana
  const SIDES = ['right', 'bottom', 'left', 'detach'], DT = ajustes.prefs.devtools || {}
  let two = false // la segunda fila de la barra de título (estados) está visible
  let dtv = null, hole = null, area = null // hole: el hueco de la página dentro de las DevTools (relativo a ellas)
  let side = SIDES.includes(DT.lado) ? DT.lado : 'right'
  let docked = ['right', 'bottom', 'left'].includes(DT.acoplado) ? DT.acoplado : side === 'detach' ? 'right' : side // el último lado acoplado
  const pageRect = r => { // dónde va la página: todo el área, o el hueco que dejan las DevTools
    if (!dtv) return r
    const h = hole || (side === 'bottom' ? { x: 0, y: 0, width: r.width, height: Math.round(r.height * 0.6) } : { x: 0, y: 0, width: Math.round(r.width * 0.55), height: r.height })
    return { x: r.x + h.x, y: r.y + h.y, width: Math.max(0, Math.min(h.width, r.width - h.x)), height: Math.max(0, Math.min(h.height, r.height - h.y)) }
  }
  const layout = () => {
    if (win.isDestroyed()) return // p. ej. la imagen de un toast que termina de cargar con la ventana ya cerrada
    const { width: w, height: h } = win.getContentBounds(), b = border && !full ? 1 : 0, top = full ? 0 : G + (two ? G2 : 0)
    title.setVisible(!full); title.setBounds({ x: b, y: b, width: w - 2 * b, height: G + (two ? G2 : 0) })
    const r = area = { x: b, y: b + top, width: w - 2 * b, height: h - 2 * b - top }, pr = pageRect(r)
    dtv?.setBounds(r); page?.setBounds(pr) // page: aún no, al abrir
    for (const v of [help, auth, bar, pal, mkv, wel, det, inf, ...Object.values(secs).map(s => s.v)]) v?.setBounds(r)
    find.setBounds({ x: pr.x + Math.max(0, pr.width - 380), y: pr.y, width: Math.min(380, pr.width), height: 58 }) // solo el rincón
    if (tstSize) { const w = Math.min(tstSize.w, pr.width), h = Math.min(tstSize.h, pr.height) // el toast: abajo a la derecha de la página
      tst.setBounds({ x: pr.x + pr.width - w, y: pr.y + pr.height - h, width: w, height: h }) }
  }
  const fullscreen = () => { full = f11 || htmlFull; win.setFullScreen(full); layout() }
  const blank = () => /^(about:blank)?$/.test(wc.getURL())
  // Otra ventana con el mismo perfil (o la misma sesión aislada): Ctrl+Alt+N, clic con la rueda, Ctrl+clic, el menú contextual
  const twin = u => open(u, u === 'about:blank', own ? { perfil } : iso ? { iso } : {})
  const dup = () => twin(failed || (blank() ? 'about:blank' : wc.getURL()))

  // Barra de título: título, URL y chips de estado
  let pageTitle = 'argonauta', shownUrl = ''
  let asking = null, askT = null, pend = null, pendT = null // guardar el login: la pregunta en la barra; lo enviado, mientras se ve si funcionó
  let errors = 0, lastErr = '', soon = null, netI = 0, device = '', status = 0, statusText = '' // device: '', 'móvil' o 'tablet'
  let mocks = [], mockBase = '', mockN = 0, noCors = false // reglas de mocks.json para esta página, respuestas falsas dadas; CORS desactivado
  let cpuI = 0, regionI = 0, blocked = [], blockN = 0 // CPU lenta, región; patrones de bloqueos.json para esta página, peticiones bloqueadas
  let dev = false // página de desarrollo: el debugger queda conectado para escuchar la red
  const sim = () => ({ net: netI, cpu: cpuI, region: regionI, device, mocks, blocked, dev })
  // Chips: [texto, clase, acción al hacer clic, ayuda, fila]. Fila 't': en la barra de título (lo que llega solo en
  // cualquier momento: errores, estado HTTP; así la página no cambia de tamaño). El resto, estados que se activan a
  // propósito, van en la segunda fila, que aparece solo si hay alguno; ✕: un clic lo quita
  const chips = () => {
    const c = [], z = Math.round(wc.getZoomFactor() * 100), t = nativeTheme.themeSource
    if (status >= 400) c.push([String(status), 'err', '', `El servidor respondió ${status} ${statusText}`.trim(), 't'])
    if (errors) c.push([`● ${errors}`, 'err', 'errs', `${errors} error${errors > 1 ? 'es' : ''} en la consola; clic muestra la lista, con su stack\n${lastErr}`, 't'])
    if (asking) { // ¿guardar el inicio de sesión? (guardar.js): la pregunta y sus botones
      const a = asking
      c.push([`¿Guardar el inicio de sesión${a.u ? ` de «${a.u}»` : ''}?`, 'ask', '', `En ${a.host}`])
      if (a.cred) c.push(['Usuario y clave', 'btn', 'gcred', 'En Credenciales (usuarios.json): el desplegable del login lo ofrecerá (Ctrl+U)'])
      if (a.ses) c.push(['Sesión', 'btn', 'gses', `Cookies y storage como «${a.name}», para volver sin iniciar sesión (Ctrl+Alt+U)`])
      c.push(['No', 'btn', 'gno', 'Esta vez no'], ['Nunca en este sitio', 'btn', 'gnunca', `No volver a preguntar en ${a.host} (ajustes.json → noGuardar)`])
    }
    if (parent) { // la abrió la página de otra ventana (target=_blank, window.open): clic vuelve a ella
      const p = parent.title() || 'ventana en blanco', s = p.length > 40 ? p.slice(0, 39) + '…' : p
      c.push(wins.has(parent) ? [`↖ Abierta desde «${s}»`, 'op', 'opener', `Abierta desde «${p}»: clic para ir a esa ventana`]
        : [`↖ Abierta desde «${s}», ya cerrada`, 'off', '', 'La ventana que abrió esta ya se cerró'])
    }
    if (iso) c.push(['Ventana aislada', 'iso', '', 'Su propia sesión, que se borra al cerrarla (Ctrl+Shift+N)'])
    if (own) c.push([`Perfil «${perfil}»`, 'iso', '', `Perfil persistente (${home(path.join(PERFILES, perfil))})`])
    if (noCors) c.push(['CORS desactivado ✕', 'err', 'cors', 'Política del mismo origen desactivada en esta ventana: clic para activarla (Ctrl+Shift+X)'])
    if (mocks.length) c.push([`Mocks: ${mocks.length} regla${mocks.length === 1 ? '' : 's'} · ${mockN} respuesta${mockN === 1 ? '' : 's'}`, 'warn', 'mocks',
      `Respuestas falsas en esta página; clic abre los ajustes\n` +
      mocks.map(r => `${r.metodo ? String(r.metodo).toUpperCase() : '*'} ${r.ruta} → ${r.estado || 200}${r.retraso ? ` (${r.retraso} ms)` : ''}`).join('\n')])
    if (blocked.length) c.push([`Bloqueadas: ${blockN}`, 'warn', 'blocks', `${blockN} petici${blockN === 1 ? 'ón bloqueada' : 'ones bloqueadas'} en esta página; ` +
      `clic abre los ajustes\n${blocked.join('\n')}`])
    if (hdrN) c.push([`Encabezados: ${hdrN}`, 'warn', 'headers', `${hdrN} petici${hdrN === 1 ? 'ón' : 'ones'} de esta página con encabezados extra; clic abre los ajustes\n` +
      [...hdrHosts].map(h => `${h}: ${Object.keys(red.headersFor('http://' + h) || {}).join(', ')}`).join('\n')])
    if (device) c.push([`${device === 'móvil' ? 'Móvil' : 'Tablet'} ✕`, 'warn', 'device', `Simula ${device === 'móvil' ? 'un móvil' : 'una tablet'}: toque y user-agent de Android ` +
      '(la página ve el user-agent al recargar). Clic para volver a escritorio (Ctrl+Shift+M)'])
    if (netI) c.push([`Red: ${NETS[netI][0]} ✕`, 'warn', 'net', 'Red simulada en esta ventana: clic para quitarla (Ctrl+Shift+O)'])
    if (cpuI) c.push([`CPU ${CPUS[cpuI]}× más lenta ✕`, 'warn', 'cpu', 'CPU simulada en esta ventana: clic para quitarlo (Ctrl+Shift+C)'])
    if (regionI) c.push([`Región: ${REGIONS[regionI][0]} · ${REGIONS[regionI][2]} ✕`, 'warn', 'region', `Idioma ${REGIONS[regionI][0]} y zona horaria ` +
      `${REGIONS[regionI][1]} en esta ventana (navigator.language se ve al recargar). Clic para volver a los del sistema (Ctrl+Shift+G)`])
    if (t !== 'system') c.push([`Esquema ${t === 'dark' ? 'oscuro' : 'claro'} ✕`, '', 'theme', 'prefers-color-scheme forzado: clic para volver al del sistema (Ctrl+Shift+D)'])
    if (z !== 100) c.push([`Zoom ${z} % ✕`, '', 'zoom', 'Clic para volver al 100 % (Ctrl+0)'])
    if (win.isAlwaysOnTop()) c.push(['Siempre encima ✕', '', 'top', 'Clic para quitarlo (Ctrl+Shift+A)'])
    return c
  }
  const topH = (c = chips()) => G + (c.some(x => x[4] !== 't') ? G2 : 0)
  const paintTitle = force => { // la URL que se muestra es la original si se ve la página de error
    if (win.isDestroyed() || title.webContents.isDestroyed()) return // un evento que llega con la ventana ya cerrada
    const u = failed || (blank() ? '' : wc.getURL()), changed = force === true || u !== shownUrl; shownUrl = u
    const h = wc.navigationHistory
    const c = chips(), t2 = topH(c) > G; if (t2 !== two) { two = t2; layout() }
    const m = u && marcadores.find(u) // la estrella: ☆ o ★ (con la carpeta en la ayuda)
    const o = { title: pageTitle, url: u, local: local(u), name: local(u) ? portName(u) : '', mode: ajustes.urlMode, changed: changed && !!u, chips: c, back: h.canGoBack(), fwd: h.canGoForward(),
      loading: wc.isLoading() && !wc.getURL().startsWith('data:'), page: !!u,
      mark: m ? m.f || 'Marcadores' : u ? '' : null }
    title.webContents.executeJavaScript(`state(${JSON.stringify(o)})`).catch(() => {})
    for (const w of wins) if (w.parent === me) w.soon() // su chip lleva este título
  }
  const portName = u => { try { return ajustes.prefs.nombres?.[new URL(u).host] || '' } catch { return '' } } // «Panel» para localhost:5173
  const paintSoon = () => soon ||= setTimeout(() => { soon = null; paintTitle() }, 150) // agrupa los repintados
  // Toasts (toast.html): avisos abajo a la derecha de la página, hasta 3. o: { tono: info|ok|err|warn, icono, id (reemplaza
  // al que tenga ese id), boton y accion (un botón en la tarjeta), ms }. La vista mide lo que las tarjetas: no tapa la página
  let tstN = 0; const tstActs = new Map() // número de toast -> su acción
  const toast = (t, o = {}) => {
    if (win.isDestroyed() || (o.tipo && !ajustes.aviso(o.tipo))) return // tipo: los que se pueden apagar (ajustes.AVISOS)
    if (!tst) {
      tst = new WebContentsView({ webPreferences: mem }); tst.setBackgroundColor('#0000'); tst.setVisible(false)
      win.contentView.addChildView(tst); tst.webContents.loadURL(TOAST); tst.webContents.on('before-input-event', keys)
      msg(tst, m => {
        const r = /^arg:toast:(\d+)x(\d+)$/.exec(m), a = /^arg:toast-(act|off):(\d+)$/.exec(m)
        if (r) { tstSize = { w: +r[1], h: +r[2] }; layout(); tst.setVisible(true) }
        else if (m === 'arg:toast-fin') { tstSize = null; tst.setVisible(false) }
        else if (a) { const f = tstActs.get(+a[2]); tstActs.delete(+a[2]); if (a[1] === 'act') f?.(); else if (tst.webContents.isFocused()) wc.focus() }
      })
    }
    const n = ++tstN; if (o.accion) tstActs.set(n, o.accion)
    const x = { n, t, tono: o.tono, icono: o.icono, id: o.id, img: o.img, boton: o.accion && o.boton, ms: o.ms || (o.accion ? 7000 : 3000), mw: area ? pageRect(area).width : 0 }
    const run = () => tst.webContents.isDestroyed() || tst.webContents.executeJavaScript(`show(${JSON.stringify(x)})`).catch(() => {})
    tst.webContents.isLoading() ? tst.webContents.once('did-finish-load', run) : run()
  }
  const note = (t, o = {}) => toast(t, typeof o === 'string' ? { tono: o } : o) // o: el tono, o las opciones de toast()
  const paintAll = () => { for (const w of wins) w.paint() }
  const me = { paint: paintTitle, soon: () => paintSoon(), parent, title: () => pageTitle, note: (t, o) => note(t, o), focused: () => !win.isDestroyed() && win.isFocused(),
    state: () => { // para reabrirla: URL, perfil e historial (no las aisladas: su sesión se borra; ni las en blanco)
      if (iso || !wc || wc.isDestroyed() || (blank() && !failed)) return null
      const h = wc.navigationHistory
      return { url: failed || wc.getURL(), perfil: own ? perfil : '', entries: failed ? null : h.getAllEntries(), index: h.getActiveIndex() }
    }, url: () => failed || (blank() ? '' : wc.getURL()),
    focus: () => { if (win.isMinimized()) win.restore(); win.show(); win.focus() }, reload: o => { // argo --reload: o es un origen, o '' para todas
    const u = failed || wc.getURL()
    if ((blank() && !failed) || (o && u !== o && !u.startsWith(o + '/'))) return false
    if (failed) nav(failed); else { mine = true; wc.reload(); note('Recargada por `argo --reload`', { icono: 'recargar', id: 'recarga', tipo: 'recargas' }) } return true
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
  const reload = () => settled(() => { if (failed) return nav(failed); mine = true; wc.reload() })
  const hard = () => settled(() => hard1())
  const hard1 = () => { if (failed) return nav(failed); mine = true; wc.reloadIgnoringCache(); toast('Recargada sin caché', { icono: 'recargar', id: 'recarga', tipo: 'sincache' }) } // la normal no avisa
  const errs = new Map() // página de error (data:) -> URL que falló, para volver a ella con atrás/adelante
  const showError = (u, h1, why, detail) => { const d = errorPage(u, h1, why, detail); failed = u; errs.set(d, u); wc.loadURL(d).catch(() => {}) }

  // Vistas superpuestas: ayuda, credenciales, extensiones, barra de URL, buscar y autenticación
  const toggleHelp = () => { helping = !helping; if (helping) mkv.setVisible(false); help.setVisible(helping); helping ? help.webContents.focus() : rest() }
  // Panel de ajustes (Ctrl+, o el botón de la barra): una vista por sección, creada al abrirla por primera vez
  const secs = {} // sección -> { v, ready }
  let shownSec = '', lastSec = 'general'
  const secView = name => secs[name] ||= (() => {
    const v = new WebContentsView({ webPreferences: mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
    win.contentView.addChildView(v, win.contentView.children.indexOf(help)) // sobre la página; debajo de la ayuda, buscar, auth y la barra
    const ready = new Promise(r => v.webContents.once('did-finish-load', r))
    v.webContents.loadURL(SECTION[name]); onEsc(v, closeSettings); msg(v, m => onSection(name, m))
    secs[name] = { v, ready }; layout()
    return secs[name]
  })()
  const run = (name, code) => secs[name]?.v.webContents.executeJavaScript(code).catch(() => {})
  const hostOf = () => { const u = failed || wc.getURL(); return /^https?:/.test(u) ? new URL(u).host : '' } // la sección abre con este host
  const fileLoad = (name, { all, err }, file) => { // credenciales, mocks y bloqueos: load(datos, host, archivo, error)
    const short = home(file), why = err ? `${err.replace(file, short)}. Corrígelo a mano: así no se sobrescribe` : ''
    return run(name, `load(${[all, hostOf(), short, why].map(v => JSON.stringify(v))})`)
  }
  const fill = (name, text = '', bad = false, busy = false) => ({ // le pasa a la sección sus datos (y un mensaje para el pie)
    general: () => run(name, `load(${JSON.stringify({ url: ajustes.urlMode, avisos: ajustes.AVISOS.map(([k, n, d]) => ({ k, n, d, on: ajustes.aviso(k) })), dir: home(DIR), desk: desktopInstalled(), msg: text, bad })})`),
    credenciales: () => fileLoad(name, readUsers(), USERS),
    extensiones: () => run(name, `render(${JSON.stringify(extList())}, ${JSON.stringify(text)}, ${bad}, ${busy})`),
    mocks: () => fileLoad(name, readJson(MOCKS), MOCKS),
    bloqueos: () => fileLoad(name, readJson(BLOCKS), BLOCKS),
    encabezados: () => fileLoad(name, readJson(red.HEADERS), red.HEADERS),
    historial: () => run(name, `load(${JSON.stringify({ list: fresh(), file: home(HIST), other: holder() })})`),
    acerca: () => { const p = require('../package.json')
      return run(name, `load(${JSON.stringify({ version: p.version, autor: p.author, repo: p.homepage, electron: process.versions.electron,
        chrome: process.versions.chrome, plataforma: `${os.type()} ${os.release()} (${process.arch})` })})`) },
    marcadores: () => { const { list, err } = marcadores.read(), f = home(marcadores.MARCADORES)
      return run(name, `load(${JSON.stringify({ list, file: f, err: err && `${err.replace(marcadores.MARCADORES, f)}. Corrígelo a mano: así no se sobrescribe`, msg: text })})`) },
    sesiones: () => { const { all, err } = sesiones.summary(), f = home(sesiones.SESIONES)
      return run(name, `load(${JSON.stringify({ all, host: hostOf(), file: f, err: err && `${err.replace(sesiones.SESIONES, f)}. Corrígelo a mano: así no se sobrescribe`, msg: text })})`) },
  })[name]()
  const openSettings = async name => { // muestra la nueva antes de ocultar la anterior: sin parpadeo
    const prev = shownSec && shownSec !== name && secs[shownSec]; shownSec = lastSec = name
    const s = secView(name); await s.ready
    if (shownSec !== name) return
    bar.setVisible(false); pal.setVisible(false); mkv.setVisible(false) // desde la barra de URL, la paleta o el buscador de marcadores: quedan encima
    await fill(name); s.v.setVisible(true); s.v.webContents.focus()
    if (prev) prev.v.setVisible(false)
  }
  const closeSettings = () => { if (!shownSec) return; secs[shownSec].v.setVisible(false); shownSec = ''; rest() }
  // Ctrl+, abre la última sección; Ctrl+Shift+U y Ctrl+Shift+K, la suya. Con el panel abierto en esa sección (o con Ctrl+,), lo cierran
  const toggleSettings = name => shownSec && (!name || name === shownSec) ? closeSettings() : openSettings(name || lastSec)
  const saveIf = (o, save, file) => { // { host: [...] } desde una sección
    if (!o || typeof o !== 'object' || Array.isArray(o)) return false
    try { save(o); return true } catch (e) { console.error(`argonauta: no se pudo guardar ${file}: ${e.message}`); return false }
  }
  const extDo = async o => { // una operación del gestor de extensiones; mientras tanto, los botones quedan desactivados
    const name = o.dir; fill('extensiones', { install: `Instalando ${name}…`, update: `Actualizando ${name}…` }[o.op] || '', false, true)
    try { fill('extensiones', await extOp(o)) } catch (e) { fill('extensiones', `${name}: ${e.message}`, true) }
  }
  const general = async o => {
    let text = '', bad = false
    try {
      if (o.op === 'url' && MODES.includes(o.v)) ajustes.setUrlMode(o.v)
      else if (o.op === 'aviso') ajustes.setAviso(o.k, o.on)
      else if (o.op === 'carpeta') { fs.mkdirSync(DIR, { recursive: true }); text = await shell.openPath(DIR); bad = !!text }
      else if (o.op === 'escritorio') text = o.on ? installDesktop(app.isPackaged) : removeDesktop()
    } catch (e) { text = e.message; bad = true }
    fill('general', text && text[0].toUpperCase() + text.slice(1), bad)
  }
  const onSection = (name, m) => {
    if (m === 'arg:ajustes-close') return closeSettings()
    const s = /^arg:ajustes:(\w+)$/.exec(m)
    if (s) return SECTIONS.includes(s[1]) && openSettings(s[1])
    const j = /^arg:(\w+):([\s\S]*)$/.exec(m); if (!j) return
    let o; try { o = JSON.parse(j[2]) } catch { return }
    const here = failed || wc.getURL()
    if (name === 'credenciales' && j[1] === 'creds') saveIf(o, saveUsers, USERS) && users(false)
    else if (name === 'extensiones' && j[1] === 'ext') extDo(o)
    else if (name === 'mocks' && j[1] === 'mocks') saveIf(o, saveMocks, MOCKS) && rules(here) // en esta página, ya
    else if (name === 'bloqueos' && j[1] === 'bloqueos') saveIf(o, saveBlocks, BLOCKS) && rules(here)
    else if (name === 'encabezados' && j[1] === 'encabezados') saveIf(o, red.saveHeaders, red.HEADERS) && paintTitle() // valen desde la próxima petición
    else if (name === 'general' && j[1] === 'general') general(o)
    else if (name === 'sesiones' && j[1] === 'sesiones') { // renombrar, borrar o usarla en esta ventana
      if (o.op === 'use' && typeof o.n === 'string') { closeSettings(); sesUrl = failed || wc.getURL(); return loadSession(o.n) }
      let text = ''
      try {
        if (o.op === 'rename' && typeof o.to === 'string' && o.to.trim()) { sesiones.rename(o.h, o.from, o.to.trim()); text = `«${o.from}» ahora es «${o.to.trim()}»` }
        else if (o.op === 'del') { sesiones.remove(o.h, o.n); text = `Sesión «${o.n}» borrada` }
      } catch (e) { text = `No se pudo: ${e.message}` }
      fill('sesiones', text)
    }
    else if (name === 'acerca' && j[1] === 'acerca') { // solo los enlaces del autor y el repositorio, en el navegador del sistema
      const p = require('../package.json')
      if (o.op === 'link' && typeof o.u === 'string' && [p.homepage, `https://github.com/${p.author}`].some(x => o.u === x || o.u.startsWith(p.homepage + '/')))
        shell.openExternal(o.u).catch(() => {})
    }
    else if (name === 'marcadores' && j[1] === 'marcadores') { // abrir uno (aquí, o en otra ventana) o guardar el árbol entero
      if (o.op === 'go' && typeof o.u === 'string' && o.u.trim()) return o.nueva ? twin(fix(o.u.trim())) : (closeSettings(), nav(o.u.trim()))
      if (o.op === 'save' && Array.isArray(o.list)) try { marcadores.write(o.list); paintAll() } catch (e) { fill('marcadores', `No se pudo guardar: ${e.message}`) }
    }
    else if (name === 'historial' && j[1] === 'historial') { // abrir una entrada, borrarla o vaciarlo (si no lo usa otro proceso)
      if (o.op === 'go' && typeof o.u === 'string') return closeSettings(), nav(o.u)
      if (holder()) return
      if (o.op === 'del' && typeof o.u === 'string') forget(o.u)
      else if (o.op === 'clear') clearHist()
      fill('historial')
    }
  }
  // Ventana en blanco (sin página ni error): la barra no se cierra, para que no quede un hueco negro. Al cerrar algo
  // encima (ajustes, paleta, ayuda) se vuelve a ella; navegar sí la quita (nav)
  const idle = () => blank() && !failed
  const rest = () => idle() ? showBar() : wc.focus()
  const hideBar = force => {
    if (!force && idle()) return bar.webContents.executeJavaScript('i.value = ""; paint(); show(); i.focus()').catch(() => {}) // Esc: solo borra
    bar.setVisible(false); wc.focus()
  }
  const showBar = () => { // historial de localhost para sugerir (con el perfil persistente o en una ventana en blanco)
    mkv.setVisible(false); bar.setVisible(true); bar.webContents.focus()
    bar.webContents.executeJavaScript(`i.value=${JSON.stringify(failed || (blank() ? '' : wc.getURL()))};paint();i.focus();i.setSelectionRange(i.value.length,i.value.length);i.scrollLeft=i.scrollWidth;` +
      `recent(${JSON.stringify(isLocalSes(ses) || blank() ? visits() : [])}, ${idle()}, ${idle()}, ${JSON.stringify(lastOffer())}, ${JSON.stringify(marcadores.flat())})`).catch(() => {})
  }
  const go = () => bar.webContents.executeJavaScript('i.value.trim()').then(u => { if (u) nav(u), hideBar(true) })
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
    note(`Datos de ${host} borrados`, 'ok'); reload()
  }
  const theme = to => { // prefers-color-scheme para todas las páginas: sistema → oscuro → claro
    const t = ['system', 'dark', 'light']; nativeTheme.themeSource = to || t[(t.indexOf(nativeTheme.themeSource) + 1) % 3]
    paintAll(); note({ system: 'Esquema de color del sistema', dark: 'prefers-color-scheme: dark', light: 'prefers-color-scheme: light' }[nativeTheme.themeSource], { id: 'tema' })
  }
  let sizeI = -1
  const nextSize = () => { // la página queda del tamaño elegido; el aviso del tamaño lo da el evento resize
    sizeI = (sizeI + 1) % SIZES.length; const [w, h, d = ''] = SIZES[sizeI], b = border ? 2 : 0
    if (d !== device) setDevice(d)
    if (full) { f11 = htmlFull = false; fullscreen() }
    if (win.isMaximized()) win.unmaximize()
    const pr = pageRect(area), dw = area.width - pr.width, dh = area.height - pr.height // lo que ocupan las DevTools
    win.setContentSize(w + b + dw, h + topH() + b + dh)
  }
  const shot = async whole => { // Ctrl+Shift+S: lo visible de la página (con Alt, la página entera), al portapapeles y a ~/Imágenes/argonauta
    let png, cut = false, what = 'Captura'
    if (!whole) png = (await wc.capturePage()).toPNG()
    else try { ({ png, cut } = await fullShot(wc.debugger)); what = cut ? 'Página entera (recortada a 16384 px)' : 'Página entera' }
    catch (e) { return note(`No se pudo capturar la página entera: ${e.message}`, 'err') }
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]).catch(() => {})
    const f = path.join(app.getPath('pictures'), 'argonauta', `argonauta-${new Date().toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '')}.png`)
    try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, png); note(`${what} copiada y guardada en ${home(f)}`, 'ok') }
    catch (e) { note(`${what} copiada; no se pudo guardar: ${e.message}`, 'warn') }
  }
  const rules = u => { // al empezar cada navegación: las reglas de mocks.json y bloqueos.json para esa URL (y encabezados.json)
    const l = mocksFor(u), b = blocksFor(u), d = devUrl(u); mockN = blockN = hdrN = 0; hdrHosts = new Set(); if (/^https?:/.test(u)) mockBase = new URL(u).origin
    red.load()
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
    if (!noCors && !local(u)) return note('Desactivar CORS solo se permite en páginas de localhost', 'warn')
    noCors = !noCors; mount(u); nav(u); note(noCors ? 'CORS desactivado en esta ventana (solo mientras siga en localhost)' : 'CORS activado', { tono: noCors ? 'warn' : 'ok', id: 'cors' })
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
      note(`No se pudo simular: ${e.message}`, 'err')
    })
  }
  const settled = f => { const w = wc; Promise.race([emuP, new Promise(r => setTimeout(r, 1000))]).then(() => !w.isDestroyed() && w === wc && f()) }
  const setDevice = d => { device = d; emulate(); paintTitle() }
  const network = (n = (netI + 1) % NETS.length) => { // Ctrl+Shift+O: normal → 3G lento → sin conexión
    netI = n; emulate(); paintTitle(); note(n ? `Red simulada: ${NETS[n][0]}` : 'Red normal', { id: 'red-sim' })
  }
  const cpu = (n = (cpuI + 1) % CPUS.length) => { // Ctrl+Shift+C: normal → 4× → 6× más lenta
    cpuI = n; emulate(); paintTitle(); note(n ? `CPU ${CPUS[n]} veces más lenta` : 'CPU normal', { id: 'cpu' })
  }
  const region = (n = (regionI + 1) % REGIONS.length) => { // Ctrl+Shift+G: idioma y zona horaria
    regionI = n; emulate(); paintTitle()
    const [l, tz] = REGIONS[n]; note(n ? `Idioma ${l} · zona ${tz} (recarga para que la página lo tome entero)` : 'Idioma y zona horaria del sistema', { id: 'region' })
  }
  const lan = () => { // Ctrl+Shift+E: la URL de localhost con la IP de la red local, para abrirla en otro dispositivo
    const u = failed || wc.getURL(), ip = lanIp()
    if (!local(u)) return note('La URL de red es para páginas de localhost', 'warn')
    if (!ip) return note('No hay una red local', 'warn')
    const x = new URL(u); x.hostname = ip; clipboard.writeText(x.href).catch(() => {})
    let done = false; const c = net.connect({ host: ip, port: +x.port || (x.protocol === 'https:' ? 443 : 80), timeout: 500 })
    const say = up => { if (done) return; done = true; c.destroy()
      let img = ''; try { img = 'data:image/svg+xml;base64,' + Buffer.from(qr.svg(x.href)).toString('base64') } catch {} // para abrirla con la cámara del celular
      note(`Copiada: ${x.href}${up ? ' · escanéala con el celular' : ' · no responde en la red: ¿escucha solo en localhost? (p. ej. vite --host)'}`,
        { tono: up ? 'ok' : 'warn', id: 'lan', img, ms: 20000 }) }
    c.once('connect', () => say(true)).once('timeout', () => say(false)).once('error', () => say(false))
  }
  const top = () => {
    if (WAYLAND) return note('En Wayland no se puede: usa el menú de la ventana de tu escritorio (GNOME: Alt+Espacio)', 'warn')
    win.setAlwaysOnTop(!win.isAlwaysOnTop()); paintTitle(); note(win.isAlwaysOnTop() ? 'Siempre encima' : 'Ya no está siempre encima', { id: 'top' })
  }

  // Avisos de desarrollo: peticiones fallidas, CORS, redirecciones y recargas que no pidió el usuario
  const devUrl = u => /^https?:/.test(u) && (local(u) || !!own) // localhost o un perfil con nombre (staging, paneles)
  const devPage = () => devUrl(failed || wc.getURL())
  const netPanel = (panel = 'network') => { // DevTools en el panel Red (solo muestra lo que pasa desde que se abren) o en otro
    const show = d => { if (!d || d.isDestroyed()) return
      const f = () => d.executeJavaScript(`DevToolsAPI.showPanel(${JSON.stringify(panel)})`).catch(() => {})
      d.isLoading() ? d.once('did-finish-load', f) : f() }
    if (dtv) return show(dtv.webContents)
    if (!wc.isDestroyed() && wc.isDevToolsOpened()) return show(wc.devToolsWebContents)
    const w = wc; w.once('devtools-opened', () => dtv || show(w.devToolsWebContents)); openDT(); if (dtv) show(dtv.webContents)
  }
  const netEvent = (k, d) => { // de webRequest (red.js): redirecciones y peticiones con encabezados extra
    if (k === 'encabezados') { try { hdrHosts.add(new URL(d.url).host) } catch {} hdrN++; return paintSoon() }
    if (k === 'redir' && devPage()) redirs.push(d)
  }
  // Por CDP (en las páginas de desarrollo el debugger queda conectado: emulacion.js), las fetch y XHR de la página: si
  // fallan, se guardan con su respuesta para «Detalles» y se avisa. Y los WebSocket del servidor de desarrollo (HMR)
  const isHmr = (u, proto = '') => /vite-hmr|webpack|hmr/i.test(proto) || /[?&]token=|\/ws\/?(\?|$)|hmr|sockjs|_next\/|__vite/i.test(u)
  const cdpNet = (w, method, p) => {
    const id = p.requestId
    if (method === 'Network.responseReceived' && p.type === 'Document') { // para la información de la página
      const r = p.response; docs.set(r.url, { status: r.status, statusText: r.statusText, proto: r.protocol, ip: r.remoteIPAddress, port: r.remotePort,
        headers: r.headers, tls: r.securityDetails?.protocol }); if (docs.size > 20) docs.delete(docs.keys().next().value)
    }
    if (method === 'Network.requestWillBeSent') {
      if (p.type !== 'XHR' && p.type !== 'Fetch') return
      if (reqs.size > 300) reqs.delete(reqs.keys().next().value) // las que nunca terminaron
      reqs.set(id, { method: p.request.method, url: p.request.url, reqHeaders: p.request.headers, post: p.request.postData || '', page: w.getURL() })
    } else if (method === 'Network.requestWillBeSentExtraInfo') { const r = reqs.get(id); if (r) r.reqHeaders = p.headers } // con las cookies
    else if (method === 'Network.responseReceived') {
      const r = reqs.get(id); if (!r) return
      Object.assign(r, { status: p.response.status, statusText: p.response.statusText, resHeaders: p.response.headers, mime: p.response.mimeType })
    } else if (method === 'Network.loadingFinished') {
      const r = reqs.get(id); reqs.delete(id); if (!r || !(r.status >= 400)) return
      w.debugger.sendCommand('Network.getResponseBody', { requestId: id }).then(b => {
        r.body = b.base64Encoded ? (/json|text|xml|javascript/.test(r.mime || '') ? Buffer.from(b.body, 'base64').toString('utf8') : `(binario, ${Buffer.from(b.body, 'base64').length} bytes)`) : b.body
      }).catch(() => { r.body = '' }).finally(() => w === wc && failure(r))
    } else if (method === 'Network.loadingFailed') {
      const r = reqs.get(id); reqs.delete(id)
      if (!r || p.canceled || p.blockedReason || p.corsErrorStatus || red.ignore(p.errorText)) return // CORS tiene su aviso
      r.error = p.errorText; w === wc && failure(r)
    } else if (method === 'Network.webSocketWillSendHandshakeRequest') socks.set(id, { url: socks.get(id)?.url || '', proto: p.request.headers['Sec-WebSocket-Protocol'] || '' })
    else if (method === 'Network.webSocketCreated') socks.set(id, { url: p.url, proto: socks.get(id)?.proto || '' })
    else if (method === 'Network.webSocketHandshakeResponseReceived') {
      const s = socks.get(id); if (!s || !hmrDown || !isHmr(s.url, s.proto)) return
      hmrDown = false; note('Volvió el servidor de desarrollo', { tono: 'ok', id: 'hmr', tipo: 'hmr' })
    } else if (method === 'Network.webSocketClosed') {
      const s = socks.get(id); socks.delete(id); if (!s || !isHmr(s.url, s.proto) || !devPage()) return
      const seq = navSeq // si la página navega o se recarga, el cierre es por eso: no se avisa
      setTimeout(() => {
        if (seq !== navSeq || w !== wc || w.isDestroyed() || w.isLoading()) return
        hmrDown = true; let h = ''; try { h = new URL(s.url).host } catch {}
        note(`Se cortó la conexión con el servidor de desarrollo${h ? ` (\`${h}\`)` : ''}: ¿se detuvo?`, { tono: 'warn', id: 'hmr', tipo: 'hmr', ms: 8000 })
      }, 500)
    }
  }
  const frameAt = f => `${f.functionName || '(anónima)'} (${f.url || '?'}:${f.lineNumber + 1}:${f.columnNumber + 1})`
  const cdpErr = (method, p) => { // excepciones, console.error/assert y los errores del navegador (red, seguridad), con su stack
    const frames = s => (s?.callFrames || []).map(f => '    at ' + frameAt(f)).join('\n')
    if (method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails, desc = d.exception?.description || d.exception?.value || d.text || 'Excepción'
      const stack = /\n\s+at /.test(desc) ? desc : `${desc}${d.stackTrace ? '\n' + frames(d.stackTrace) : ''}`
      addErr({ tipo: 'excepción', msg: 'Uncaught ' + String(desc).split('\n')[0], src: d.url ? `${d.url}:${d.lineNumber + 1}:${d.columnNumber + 1}` : '', stack })
    } else if (method === 'Runtime.consoleAPICalled') {
      if (p.type !== 'error' && p.type !== 'assert') return
      const v = a => a.type === 'string' ? a.value : a.description ?? (a.value !== undefined ? JSON.stringify(a.value) : a.unserializableValue ?? a.type)
      const msg = (p.type === 'assert' ? 'Assertion failed: ' : '') + (p.args || []).map(v).join(' '), f = p.stackTrace?.callFrames?.[0]
      addErr({ tipo: 'console.' + p.type, msg, src: f ? `${f.url}:${f.lineNumber + 1}:${f.columnNumber + 1}` : '', stack: frames(p.stackTrace) })
    } else if (p.entry?.level === 'error') {
      const e = p.entry; addErr({ tipo: { network: 'red', security: 'seguridad', javascript: 'javascript' }[e.source] || e.source, msg: e.text, src: e.url ? `${e.url}${e.lineNumber != null ? ':' + (e.lineNumber + 1) : ''}` : '', stack: frames(e.stackTrace) })
    }
  }
  const addErr = e => { // los iguales se juntan (× N); como mucho 50
    const same = errList.find(x => x.msg === e.msg && x.src === e.src)
    if (same) { same.count++; same.t = Date.now(); return }
    errList.push({ ...e, n: ++errN, t: Date.now(), count: 1, page: wc.getURL() }); if (errList.length > 50) errList.shift()
  }
  const failure = r => {
    if (!devPage()) return
    r.n = ++failN; r.t = Date.now(); failList.push(r); if (failList.length > 30) failList.shift()
    fails.push(r); clearTimeout(failT); failT = setTimeout(flushFails, 400) // las de un mismo momento, en un aviso
  }
  const flushFails = () => {
    const l = fails; fails = []
    if (!l.length || wc.isDestroyed()) return
    const base = wc.getURL(), last = l.at(-1), one = `\`${last.method} ${red.short(last.url, base)}\` → ${red.why(last)}`
    note(l.length === 1 ? one : `${l.length} peticiones fallaron · la última: ${one}`,
      { tono: 'err', id: 'peticiones', tipo: 'peticiones', boton: 'Detalles', accion: () => showDetails(last.n) })
  }
  const corsHit = (to, from, text) => { // «Access to fetch at '…' from origin '…' has been blocked by CORS policy: …»
    let host; try { host = new URL(to).host } catch { return }
    if (!devPage() || corsSeen.has(host)) return; corsSeen.add(host) // una vez por origen y por página
    const why = /preflight/i.test(text) ? ' · falló el preflight (`OPTIONS`)' : /Access-Control-Allow-Origin/.test(text) ? ' · falta `Access-Control-Allow-Origin`' : ''
    const off = local(failed || wc.getURL()) && !noCors
    note(`CORS: \`${host}\` no acepta peticiones desde \`${from.replace(/^https?:\/\//, '')}\`${why}`,
      { tono: 'warn', id: 'cors', tipo: 'cors', ms: 8000, ...(off && { boton: 'Desactivar CORS', accion: cors }) })
  }
  const showRedirs = u => { // al terminar de navegar: de dónde a dónde, con los códigos (302, 301…)
    const l = redirs; redirs = []
    if (!l.length || !devPage()) return
    const from = l[0].url, bare = x => x.replace(/^https?:\/\//, '').replace(/\/$/, '')
    if (bare(from) === bare(u)) return // solo cambió el esquema o la barra final: no es interesante
    note(`Redirigida: \`${red.short(from, u)}\` → \`${red.short(u, u)}\` (${l.map(d => d.statusCode).join(' → ')})`, { id: 'redir', tipo: 'redir' })
  }
  const loaded = w => { // al terminar de cargar: ¿se recargó sola? (y la información de la página, si está abierta, se pone al día)
    if (!selfNav && devPage()) w.executeJavaScriptInIsolatedWorld(1001, [{ code: "performance.getEntriesByType('navigation')[0]?.type" }])
      .then(t => t === 'reload' && w === wc && note('La página se recargó sola (`location.reload()`, p. ej. el HMR)', { icono: 'recargar', id: 'recarga', tipo: 'recargas' })).catch(() => {})
    if (inf?.getVisible()) setTimeout(() => inf.getVisible() && showInfo(infX), 300) // con el load ya medido
  }
  // Detalles de las peticiones que fallaron (desde el toast o la paleta): una vista superpuesta, creada la primera vez
  const curl = r => { // la petición como curl, con sus encabezados (sin los de HTTP/2 ni Content-Length) y su cuerpo
    const q = x => `'${String(x).replace(/'/g, "'\\''")}'`
    const h = Object.entries(r.reqHeaders || {}).filter(([k]) => !k.startsWith(':') && !/^content-length$/i.test(k)).map(([k, v]) => ` \\\n  -H ${q(`${k}: ${v}`)}`).join('')
    return `curl${r.method !== 'GET' ? ` -X ${r.method}` : ''} ${q(r.url)}${h}${r.post ? ` \\\n  --data-raw ${q(r.post)}` : ''}`
  }
  const showDetails = (n, tab = 'peticiones') => {
    if (!det) {
      det = new WebContentsView({ webPreferences: mem }); det.setBackgroundColor('#0000'); det.setVisible(false)
      win.contentView.addChildView(det, win.contentView.children.indexOf(help)); det.webContents.loadURL(DETAILS); layout()
      onEsc(det, hideDetails)
      msg(det, m => {
        if (m === 'arg:det-close') return hideDetails()
        const a = /^arg:det:(\w+):(\d+)$/.exec(m); if (!a) return
        if (a[1] === 'errcopiar') { const e = errList.find(x => x.n === +a[2]); return e && clipboard.writeText(`${e.msg}\n${e.src}\n${e.stack}`.trim()).then(() => note('Error copiado', 'ok')).catch(() => {}) }
        if (a[1] === 'consola') { hideDetails(); return netPanel('console') }
        const r = failList.find(x => x.n === +a[2]); if (!r) return
        if (a[1] === 'curl') clipboard.writeText(curl(r)).then(() => note('Copiada como curl', 'ok')).catch(() => {})
        else if (a[1] === 'copiar') clipboard.writeText(r.body || '').then(() => note('Respuesta copiada', 'ok')).catch(() => {})
        else if (a[1] === 'red') { hideDetails(); netPanel() }
      })
    }
    const list = failList.map(r => ({ ...r, why: red.why(r), short: red.short(r.url, r.page) })).reverse()
    const go = () => det.webContents.executeJavaScript(`open(${JSON.stringify({ tab, peticiones: list, errores: [...errList].reverse() })}, ${n | 0})`).catch(() => {})
    bar.setVisible(false); pal.setVisible(false); mkv.setVisible(false)
    det.setVisible(true); det.webContents.focus(); det.webContents.isLoading() ? det.webContents.once('did-finish-load', go) : go()
  }
  const hideDetails = () => { if (det?.getVisible()) { det.setVisible(false); rest() } }
  // Información de la página (el botón ⓘ o Ctrl+Alt+I): lo que sirve al desarrollar, en una tarjeta debajo del botón.
  // Se mide en el mundo aislado (rendimiento, almacenamiento) y en el de la página (el framework, por sus globales)
  const PERF = `(async () => {
    const n = performance.getEntriesByType('navigation')[0], res = performance.getEntriesByType('resource')
    const obs = type => new Promise(r => { setTimeout(() => r([]), 200)
      try { new PerformanceObserver(l => r(l.getEntries())).observe({ type, buffered: true }) } catch { r([]) } })
    const [lcp, ls] = await Promise.all([obs('largest-contentful-paint'), obs('layout-shift')])
    const store = s => { try { let b = 0; for (let i = 0; i < s.length; i++) { const k = s.key(i); b += k.length + (s.getItem(k) || '').length } return [s.length, b * 2] } catch { return null } }
    const by = t => res.filter(e => t.includes(e.initiatorType)).length
    return {
      nav: n && { type: n.type, ttfb: n.responseStart, dcl: n.domContentLoadedEventEnd, load: n.loadEventEnd, size: n.transferSize, body: n.decodedBodySize, proto: n.nextHopProtocol },
      res: { n: res.length, size: res.reduce((a, e) => a + (e.transferSize || 0), 0), js: by(['script']), css: by(['link', 'css']), img: by(['img', 'image']), api: by(['fetch', 'xmlhttprequest']) },
      fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, lcp: lcp.at(-1)?.startTime,
      cls: ls.filter(e => !e.hadRecentInput).reduce((a, e) => a + e.value, 0),
      dom: document.getElementsByTagName('*').length, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, lang: document.documentElement.lang,
      ls: store(localStorage), ss: store(sessionStorage),
      idb: (await (indexedDB.databases?.() || Promise.resolve([])).catch(() => [])).map(d => d.name),
      sw: (await (navigator.serviceWorker?.getRegistrations() || Promise.resolve([])).catch(() => [])).map(r => r.scope),
      caches: await (self.caches?.keys() || Promise.resolve([])).catch(() => []),
      a11y: (() => { // revisión rápida: lo que más se olvida (para una completa, Lighthouse)
        const d = document, vis = e => e.getClientRects().length > 0
        const desc = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '')
        const imgs = [...d.images].filter(i => !i.hasAttribute('alt') && vis(i))
        const named = e => e.getAttribute('aria-label')?.trim() || e.getAttribute('aria-labelledby') || e.title?.trim()
        const inputs = [...d.querySelectorAll('input, select, textarea')].filter(e => !['hidden', 'submit', 'button', 'reset', 'image'].includes(e.type) && vis(e) && !e.labels?.length && !named(e))
        const btns = [...d.querySelectorAll('button, a[href], [role=button]')].filter(e => vis(e) && !e.textContent.trim() && !named(e) && !e.querySelector('img[alt]:not([alt=""]), svg title'))
        const hs = [...d.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(vis).map(h => +h.tagName[1])
        return { img: imgs.length, imgs: imgs.slice(0, 3).map(i => (i.getAttribute('src') || '').split('/').pop().slice(0, 50)),
          inputs: inputs.length, inputsEj: inputs.slice(0, 3).map(desc), btns: btns.length, btnsEj: btns.slice(0, 3).map(desc),
          h1: hs.filter(l => l === 1).length, jumps: hs.filter((l, i) => i && l > hs[i - 1] + 1).length, title: !!d.title.trim() }
      })(),
    }
  })()`
  const FRAMEWORK = `(() => { const w = window, d = document, f = []
    const hook = w.__REACT_DEVTOOLS_GLOBAL_HOOK__, rv = hook?.renderers?.size ? [...hook.renderers.values()].map(r => r.version).find(Boolean) : ''
    const fiber = [d.getElementById('root'), d.getElementById('app'), d.getElementById('__next'), d.body?.firstElementChild].some(e => e && Object.keys(e).some(k => k.startsWith('__react')))
    if (w.next?.version || w.__NEXT_DATA__) f.push('Next.js' + (w.next?.version ? ' ' + w.next.version : ''))
    if (rv || fiber) f.push('React' + (rv ? ' ' + rv : ''))
    if (w.__NUXT__ || w.useNuxtApp) f.push('Nuxt')
    const vue = d.querySelector('[data-v-app]')?.__vue_app__?.version || w.Vue?.version || ([...d.querySelectorAll('body *')].slice(0, 200).find(e => e.__vue__)?.__vue__?.constructor?.version)
    if (vue || w.__VUE__) f.push('Vue' + (vue ? ' ' + vue : ''))
    const ng = d.querySelector('[ng-version]')?.getAttribute('ng-version'); if (ng) f.push('Angular ' + ng)
    if (d.querySelector('[class*="svelte-"]') || w.__svelte) f.push('Svelte')
    if (w.jQuery?.fn?.jquery) f.push('jQuery ' + w.jQuery.fn.jquery)
    if (d.querySelector('script[src*="/@vite/client"]')) f.push('Vite (dev)')
    else if (d.querySelector('script[src*="webpack"], script[src*="/_next/static/chunks/webpack"]')) f.push('webpack')
    return f })()`
  let infX = 0
  const ms = x => x == null || !(x >= 0) ? '—' : x < 1000 ? `${Math.round(x)} ms` : `${(x / 1000).toFixed(2).replace('.', ',')} s`
  const kb = b => b == null ? '—' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1).replace('.', ',')} KB` : `${(b / 1048576).toFixed(1).replace('.', ',')} MB`
  const vital = (x, ok, mal) => x == null ? '' : x <= ok ? 'ok' : x <= mal ? 'warn' : 'err' // como web.dev: bueno, a mejorar, malo
  const pageInfo = async () => {
    const w = wc, u = failed || w.getURL(), live = !failed && /^https?:/.test(u)
    const [p, fw, ck] = live ? await Promise.all([
      w.executeJavaScriptInIsolatedWorld(1001, [{ code: PERF }]).catch(() => null),
      w.executeJavaScript(FRAMEWORK).catch(() => []),
      ses.cookies.get({ url: u }).catch(() => []),
    ]) : [null, [], []]
    const doc = docs.get(u) || docs.get(u.replace(/#.*/, '')), n = p?.nav, secs = []
    const st = doc?.status || status, stt = doc?.statusText || statusText
    secs.push({ t: 'Página', filas: [
      ...(failed ? [['Estado', 'No se pudo abrir (página de error)', 'err']] : []),
      ...(fw?.length ? [['Framework', fw.join(' · ')]] : []),
      ...(st ? [['Estado HTTP', `${st} ${stt || ''}`.trim(), st >= 400 ? 'err' : st >= 300 ? 'warn' : 'ok']] : []),
      ...(n?.proto || doc?.proto ? [['Protocolo', (n?.proto || doc.proto) + (doc?.tls ? ` · ${doc.tls}` : '')]] : []),
      ...(doc?.ip ? [['Servidor', `${doc.ip.includes(':') && !doc.ip.startsWith('[') ? `[${doc.ip}]` : doc.ip}:${doc.port}`]] : []),
      ...(n ? [['Navegación', { navigate: 'normal', reload: 'recarga', back_forward: 'atrás/adelante', prerender: 'prerender' }[n.type] || n.type]] : []),
    ] })
    if (n) secs.push({ t: 'Carga', filas: [
      ['Primera respuesta', ms(n.ttfb), n.ttfb > 800 ? 'warn' : '', 'TTFB: cuánto tardó el servidor en empezar a responder el documento'],
      ['DOM listo', ms(n.dcl), '', 'DOMContentLoaded'],
      ['Carga completa', ms(n.load), n.load > 3000 ? 'warn' : '', 'Evento load: la página y sus recursos'],
      ['FCP', ms(p.fcp), vital(p.fcp, 1800, 3000), 'First Contentful Paint: el primer contenido pintado (bueno: ≤ 1,8 s)'],
      ['LCP', ms(p.lcp), vital(p.lcp, 2500, 4000), 'Largest Contentful Paint: el elemento más grande pintado (bueno: ≤ 2,5 s)'],
      ['CLS', (p.cls || 0).toFixed(3).replace('.', ','), vital(p.cls || 0, 0.1, 0.25), 'Cumulative Layout Shift: cuánto se movió el contenido (bueno: ≤ 0,1)'],
      ['Documento', `${kb(n.size)} transferidos · ${kb(n.body)} de HTML`],
    ] })
    const nFail = failList.filter(r => r.page === u).length
    if (p) secs.push({ t: 'Recursos', filas: [
      ['Peticiones', `${p.res.n} · ${kb(p.res.size)} transferidos`],
      ['Por tipo', `${p.res.js} scripts · ${p.res.css} estilos · ${p.res.img} imágenes · ${p.res.api} fetch/XHR`],
      ...(nFail ? [['Fallidas', String(nFail), 'err']] : []),
      ...(errors ? [['Errores de consola', String(errors), 'err', lastErr]] : []),
    ] })
    const H = ['server', 'x-powered-by', 'content-type', 'cache-control', 'content-security-policy', 'strict-transport-security', 'access-control-allow-origin', 'set-cookie']
    const hs = doc?.headers ? Object.entries(doc.headers).filter(([k]) => H.includes(k.toLowerCase())) : []
    if (hs.length) secs.push({ t: 'Encabezados del documento', filas: hs.map(([k, v]) => [k, v.length > 160 ? v.slice(0, 159) + '…' : v, '', v]) })
    if (p) secs.push({ t: 'Almacenamiento', filas: [
      ['Cookies', `${ck.length}${ck.length ? ` (${ck.filter(c => c.httpOnly).length} HttpOnly)` : ''}`, '', ck.map(c => c.name).join(', ')],
      ['localStorage', p.ls ? `${p.ls[0]} clave${p.ls[0] === 1 ? '' : 's'} · ${kb(p.ls[1])}` : '—'],
      ['sessionStorage', p.ss ? `${p.ss[0]} clave${p.ss[0] === 1 ? '' : 's'} · ${kb(p.ss[1])}` : '—'],
      ['IndexedDB', p.idb.length ? p.idb.join(', ') : 'ninguna'],
      ['Service workers', p.sw.length ? p.sw.join(', ') : 'ninguno', p.sw.length ? 'warn' : '', p.sw.length ? 'Un service worker puede servir versiones viejas: Ctrl+Shift+Supr lo borra' : ''],
      ['Cache Storage', p.caches.length ? p.caches.join(', ') : 'nada'],
    ] })
    if (p) secs.push({ t: 'Pantalla', filas: [
      ['Viewport', `${p.vw} × ${p.vh} · DPR ${String(p.dpr).replace('.', ',')}${Math.round(w.getZoomFactor() * 100) !== 100 ? ` · zoom ${Math.round(w.getZoomFactor() * 100)} %` : ''}${device ? ` · ${device}` : ''}`],
      ['Elementos del DOM', p.dom.toLocaleString('es'), p.dom > 1500 ? 'warn' : '', 'Más de 1500 hace lento el estilo y el layout'],
    ] })
    if (p) { const a = p.a11y, n = (x, una, varias) => x === 1 ? una : `${x} ${varias}`, w = x => x ? 'warn' : 'ok', ej = l => l.length ? 'Por ejemplo: ' + l.join(', ') : ''
      secs.push({ t: 'Accesibilidad (revisión rápida)', filas: [
        ['Imágenes sin alt', String(a.img), w(a.img), ej(a.imgs) || 'Las decorativas llevan alt=""'],
        ['Campos sin etiqueta', String(a.inputs), w(a.inputs), ej(a.inputsEj) || 'Con <label>, aria-label o title (el placeholder no cuenta)'],
        ['Botones o enlaces sin texto', String(a.btns), w(a.btns), ej(a.btnsEj) || 'Un ícono solo necesita aria-label'],
        ['Encabezados', `${n(a.h1, '1 h1', 'h1')}${a.jumps ? ` · ${n(a.jumps, '1 salto de nivel', 'saltos de nivel')}` : ''}`, a.h1 !== 1 || a.jumps ? 'warn' : 'ok', 'Uno solo h1, y sin saltar niveles (h2 → h4)'],
        ['Idioma (lang)', p.lang || 'falta en <html>', p.lang ? 'ok' : 'warn', 'Los lectores de pantalla lo usan para pronunciar'],
        ...(a.title ? [] : [['Título', 'falta <title>', 'warn']]),
      ] }) }
    const prof = iso ? 'Ventana aislada (sesión propia, se borra al cerrar)' : own ? `Perfil «${perfil}» (persistente)` : isLocalSes(ses) ? 'Perfil de localhost (persistente)' : 'Temporal (se borra al salir)'
    secs.push({ t: 'Esta ventana', filas: [['Perfil', prof],
      ...(mocks.length ? [['Mocks', `${mocks.length} regla${mocks.length === 1 ? '' : 's'} · ${mockN} respuesta${mockN === 1 ? '' : 's'}`, 'warn']] : []),
      ...(hdrN ? [['Encabezados extra', `${hdrN} petici${hdrN === 1 ? 'ón' : 'ones'} · ${[...hdrHosts].join(', ')}`, 'warn']] : []),
      ...(noCors ? [['CORS', 'desactivado', 'err']] : [])] })
    const acc = [['reporte', 'Reporte de error'], ...(nFail ? [['det', 'Peticiones fallidas']] : []), ['copiar', 'Copiar como texto'], ['dt', 'DevTools'], ...(live ? [['borrar', 'Borrar datos del sitio']] : [])]
    return { url: u, secs, acc }
  }
  const showInfo = async x => {
    if (!inf) {
      inf = new WebContentsView({ webPreferences: mem }); inf.setBackgroundColor('#0000'); inf.setVisible(false)
      win.contentView.addChildView(inf, win.contentView.children.indexOf(help)); inf.webContents.loadURL(INFO); layout()
      onEsc(inf, hideInfo)
      msg(inf, m => {
        if (m === 'arg:info-close') return hideInfo()
        const a = /^arg:info:act:(\w+)$/.exec(m)?.[1]; if (!a) return
        if (a === 'copiar') return pageInfo().then(o => clipboard.writeText(`${o.url}\n` + o.secs.map(s => `\n${s.t}\n` + s.filas.map(([k, v]) => `  ${k}: ${v}`).join('\n')).join('\n'))
          .then(() => note('Información copiada', 'ok'))).catch(() => {})
        hideInfo()
        if (a === 'det') showDetails(failList.at(-1)?.n); else if (a === 'dt') openDT(); else if (a === 'borrar') wipe(); else if (a === 'reporte') report()
      })
    }
    if (x == null) x = await title.webContents.executeJavaScript('Math.round(inf.getBoundingClientRect().left)').catch(() => 8)
    infX = x; const o = await pageInfo().catch(e => ({ url: wc.getURL(), secs: [{ t: 'Error', filas: [['No se pudo leer', e.message, 'err']] }], acc: [] }))
    const go = () => inf.webContents.executeJavaScript(`open(${JSON.stringify({ ...o, x: Math.max(0, x - 8) })})`).catch(() => {})
    if (!inf.getVisible()) { bar.setVisible(false); pal.setVisible(false); mkv.setVisible(false); inf.setVisible(true); inf.webContents.focus() }
    inf.webContents.isLoading() ? inf.webContents.once('did-finish-load', go) : go()
  }
  const hideInfo = () => { if (inf?.getVisible()) { inf.setVisible(false); rest() } }
  // Reporte de error (Ctrl+Alt+R, la paleta o el panel ⓘ): captura, información de la página, errores con su stack y
  // peticiones que fallaron (como curl, sin secretos), en Markdown al portapapeles y en un .md junto a la captura
  const SECRET = /^(authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|x-csrf-token|x-xsrf-token)$/i
  const SECRET_KEY = /pass|clave|contraseña|token|secret|api.?key/i
  const redact = r => { // los encabezados con credenciales (y los extra de encabezados.json) y las claves del cuerpo
    const extra = Object.keys(red.headersFor(r.url) || {}).map(k => k.toLowerCase())
    const reqHeaders = Object.fromEntries(Object.entries(r.reqHeaders || {}).map(([k, v]) => [k, SECRET.test(k) || extra.includes(k.toLowerCase()) ? '<oculto>' : v]))
    let post = r.post || ''
    try { post = JSON.stringify(JSON.parse(post), (k, v) => SECRET_KEY.test(k) && typeof v !== 'object' ? '<oculto>' : v) }
    catch { if (/^[^=&\s]+=/.test(post)) post = post.split('&').map(x => { const [k] = x.split('='); return SECRET_KEY.test(decodeURIComponent(k)) ? `${k}=<oculto>` : x }).join('&') }
    return { ...r, reqHeaders, post }
  }
  const report = async () => {
    if (blank() && !failed) return note('No hay una página para reportar', 'warn')
    const u = failed || wc.getURL(), pkg = require('../package.json'), when = new Date()
    const stamp = when.toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '')
    const dirShot = path.join(app.getPath('pictures'), 'argonauta'), png = path.join(dirShot, `reporte-${stamp}.png`), md = png.replace(/\.png$/, '.md')
    let shotOk = true
    try { fs.mkdirSync(dirShot, { recursive: true }); fs.writeFileSync(png, (await wc.capturePage()).toPNG()) } catch { shotOk = false }
    const o = await pageInfo().catch(() => ({ secs: [] })), pr = page.getBounds(), fence = (lang, t) => '```' + lang + '\n' + String(t).replace(/```/g, '``​`') + '\n```'
    const states = chips().filter(c => c[4] !== 't' && !['ask', 'btn'].includes(c[1])).map(c => c[0].replace(/ ✕$/, ''))
    const errs = errList.filter(e => e.page === wc.getURL()), fails = failList.filter(r => r.page === wc.getURL()).map(redact)
    const out = [`# Reporte: ${pageTitle || u}`, '',
      `- **URL:** ${u}`, `- **Fecha:** ${when.toLocaleString('es')}`,
      `- **Navegador:** argonauta ${pkg.version} · Electron ${process.versions.electron} · Chromium ${process.versions.chrome} · ${os.type()} ${os.release()}`,
      `- **Página:** ${pr.width} × ${pr.height}${states.length ? ` · ${states.join(' · ')}` : ''}`,
      ...(shotOk ? [`- **Captura:** ${home(png)}`] : []), '']
    out.push(`## Errores de la consola (${errs.length})`, '')
    if (!errs.length) out.push('Ninguno.', '')
    errs.forEach((e, i) => out.push(`### ${i + 1}. ${e.msg.split('\n')[0].slice(0, 200)}${e.count > 1 ? ` (× ${e.count})` : ''}`, '',
      `${e.tipo}${e.src ? ` · \`${e.src}\`` : ''}`, '', fence('text', e.stack && e.stack.startsWith(e.msg.replace(/^Uncaught /, '')) ? e.stack : [e.msg, e.stack].filter(Boolean).join('\n')), ''))
    out.push(`## Peticiones que fallaron (${fails.length})`, '')
    if (!fails.length) out.push('Ninguna.', '')
    fails.forEach((r, i) => out.push(`### ${i + 1}. \`${r.method} ${red.short(r.url, u)}\` → ${red.why(r)}`, '', fence('bash', curl(r)), '',
      ...(r.body ? ['Respuesta' + (r.body.length > 3000 ? ' (los primeros 3000 caracteres)' : '') + ':', '', fence(/json/.test(r.mime || '') ? 'json' : 'text', r.body.slice(0, 3000)), ''] : [])))
    out.push('## Información de la página', '', ...o.secs.flatMap(s => [`**${s.t}**`, '', ...s.filas.map(([k, v]) => `- ${k}: ${v}`), '']))
    const text = out.join('\n')
    try { fs.writeFileSync(md, text) } catch {}
    await clipboard.writeText(text).catch(() => {})
    note(`Reporte copiado en Markdown (${errs.length} error${errs.length === 1 ? '' : 'es'}, ${fails.length} petici${fails.length === 1 ? 'ón' : 'ones'})${shotOk ? ` · captura y .md en ${home(dirShot)}` : ''}`,
      { tono: 'ok', id: 'reporte', ...(shotOk && { boton: 'Abrir carpeta', accion: () => shell.showItemInFolder(png) }) })
  }
  const toggleInfo = x => inf?.getVisible() ? hideInfo() : (!blank() || failed) && showInfo(x)

  // Atajos: llegan de la página (inPage) y de las vistas internas
  let pass = '' // Ctrl+B o Ctrl+U reenviado a un editor de la página: esa vez no es un atajo
  const world = code => wc.executeJavaScriptInIsolatedWorld(1001, [{ code }]).catch(() => {})
  const editing = () => world('const a = document.activeElement; !!a && (a.isContentEditable || a.tagName === "IFRAME")')
  const keys = (e, i, inPage) => {
    if (i.type !== 'keyDown') return
    const c = i.control || i.meta, k = i.key.toLowerCase()
    if (inPage && c && k === pass) { pass = ''; return }
    if (i.key === 'F12' || (c && i.shift && k === 'i')) toggleDT(i.alt)
    else if (c && i.alt && k === 'n') dup()
    else if (c && i.alt && k === 'u') showSessions()
    else if (c && i.alt && k === 'i') toggleInfo()
    else if (c && i.alt && k === 'r') report()
    else if (c && i.key === 'Tab') step(i.shift ? -1 : 1)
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
    else if (c && i.shift && k === 'k') toggleSettings('extensiones')
    else if (c && i.shift && k === 'b') mkv.getVisible() ? hideMarks() : showMarks()
    else if (c && !i.shift && k === 'd') showMark()
    else if (c && k === ',') toggleSettings()
    else if (c && !i.shift && k === 'h') toggleSettings('historial')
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
    else if (c && k === 'n') open('about:blank', true)
    else if (c && k === 'w') win.close()
    else if (c && k === 'u') toggleSettings('credenciales') // Ctrl+Shift+U
    else if (c && (k === '=' || k === '+' || k === '-' || k === '0')) zoom(k === '0' ? 0 : k === '-' ? -1 : 1)
    else if (i.key === 'F11') { f11 = !f11; fullscreen() }
    else if (i.key === 'F1') toggleHelp() // Ctrl+/ se quitó: queda para la página (comentar en editores web)
    else return
    e.preventDefault()
  }
  const users = show => { // inyecta el desplegable si hay usuarios para este host (o siempre, con Ctrl+U)
    const l = usersFor(wc.getURL()); if (!l.length && !show) return
    world(`(${picker})(${JSON.stringify(l.map(x => ({ n: String(x.nombre ?? x.usuario ?? ''), u: String(x.usuario ?? '') })))}, ${show}, ${loose()})`)
  }

  // Guardar el inicio de sesión (guardar.js): solo en localhost y en los perfiles con nombre
  const canAsk = u => /^https?:/.test(u) && (local(u) || !!own) && !guardar.never(new URL(u).host)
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
    const name = u || 'sesión', cred = !guardar.hasCred(host, u, p), keep = !sesiones.listFor(here).includes(name)
    if (!cred && !keep) return // ya estaba todo guardado
    asking = { host, u, p, name, cred, ses: keep }; clearTimeout(askT); askT = setTimeout(() => { asking = null; paintTitle() }, 120000); paintTitle()
  }
  const answer = k => { // los botones de la pregunta
    const a = asking; if (!a) return
    if (k === 'gcred') {
      try { note(guardar.saveCred(a.host, a.u, a.p) ? `Clave de «${a.u}» actualizada en Credenciales` : `«${a.u || 'usuario'}» guardado en Credenciales · Ctrl+U lo ofrece en el login`, 'ok'); users(false) }
      catch (e) { note(`No se pudo guardar: ${e.message}`, 'err') }
      a.cred = false
    } else if (k === 'gses') {
      const u = failed || wc.getURL()
      if (new URL(u).host !== a.host) note('La página ya es de otro sitio: guarda la sesión con Ctrl+Alt+U', 'warn')
      else sesiones.save(wc, ses, u, a.name).then(n => note(`Sesión «${a.name}» guardada (${n} cookie${n === 1 ? '' : 's'}) · Ctrl+Alt+U para volver a ella`, 'ok'))
        .catch(e => note(`No se pudo guardar la sesión: ${e.message}`, 'err'))
      a.ses = false
    } else if (k === 'gnunca') { guardar.neverAgain(a.host); note(`No se preguntará más en ${a.host}`) }
    if (k === 'gno' || k === 'gnunca' || (!a.cred && !a.ses)) { asking = null; clearTimeout(askT) }
    paintTitle()
  }

  // La página: se vuelve a crear al cambiar de perfil (ventana en blanco -> localhost) o al activar/desactivar CORS
  const mount = (u, adopted) => {
    const had = dtv ? side : ''; if (dtv) closeDT() // las DevTools de la página vieja: se vuelven a abrir en la nueva
    if (page) { endAuth(); win.contentView.removeChildView(page); wc.close() }
    if (adopted) { ses = adoptSes; page = new WebContentsView({ webContents: adopted }) }
    else { ses = iso || own || sessionFor(u); page = new WebContentsView({ webPreferences: { session: ses, webSecurity: !noCors } }) }
    const w = wc = page.webContents, wid = w.id
    red.watch(ses, wid, (k, d) => w === wc && netEvent(k, d)); w.once('destroyed', () => red.unwatch(wid))
    w.on('destroyed', () => { if (w === wc && !win.isDestroyed()) win.close() }) // window.close() desde la página
    win.contentView.addChildView(page, 1); page.setBackgroundColor(u === 'about:blank' ? '#161618' : '#fff')
    wc.on('before-input-event', (e, i) => keys(e, i, true)); if (active(sim())) emulate()
    wc.debugger.on('message', (e, method, p) => {
      if (method === 'Fetch.requestPaused') mock(w, p)
      else if (method === 'Network.loadingFailed' && p.blockedReason === 'inspector') blockN++, paintSoon() // bloqueada por bloqueos.json
      if (method.startsWith('Network.') && dev) cdpNet(w, method, p)
      else if (dev && /^(Runtime\.(exceptionThrown|consoleAPICalled)|Log\.entryAdded)$/.test(method)) w === wc && cdpErr(method, p)
    })
    wc.on('did-start-navigation', (e, ...a) => { const url = e.url ?? a[0], same = e.isSameDocument ?? a[1], main = e.isMainFrame ?? a[2]
      if (main && !same && !url.startsWith('data:')) rules(url)
      if (main && !same) { selfNav = mine; mine = false; redirs = []; corsSeen.clear(); navSeq++; reqs.clear(); socks.clear() }
      if (main && !same) leave({ preventDefault() {} }, url) }) // atrás/adelante y las demás que no pasan por will-navigate: la vista se cierra igual
    const leave = (e, url, main = true) => { // sin CORS no se sale de localhost: al irse, se reactiva
      if (!noCors || !main || local(url) || url.startsWith('data:')) return
      e.preventDefault(); noCors = false; setImmediate(() => { mount(url); nav(url); note('CORS activado de nuevo: la página salió de localhost', 'warn') })
    }
    wc.on('will-navigate', (e, ...a) => leave(e, e.url ?? a[0]))
    wc.on('will-redirect', (e, ...a) => leave(e, e.url ?? a[0], e.isMainFrame ?? a[2]))
    const keep = u => { // historial de localhost; sin <title>, Chromium da la URL como título
      const t = wc.getTitle(); if (isLocalSes(ses) && local(u)) remember(u, /^(https?:\/\/)?(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(t) ? '' : t)
    }
    wc.on('did-navigate', (e, u, code, text) => {
      const data = u.startsWith('data:'); failed = data ? errs.get(u) ?? failed : null; errors = 0; errList = []
      status = data ? 0 : code; statusText = text || ''; keep(u)
      if (asking && !data && (!/^https?:/.test(u) || new URL(u).host !== asking.host)) asking = null // se fue del sitio: ya no pregunta
      if (!data) showRedirs(u)
      paintTitle()
    })
    wc.on('did-navigate-in-page', (e, u, main) => main && (keep(u), paintTitle())) // rutas de SPA (pushState) y #hash
    wc.on('did-start-loading', () => paintTitle()); wc.on('did-stop-loading', () => paintTitle()) // barra de carga y botón de recargar/detener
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
    wc.on('did-finish-load', () => { if (finding && findText) search(findText); if (!w.getURL().startsWith('data:')) loaded(w) })
    wc.on('enter-html-full-screen', () => { htmlFull = true; fullscreen() })
    wc.on('leave-html-full-screen', () => { htmlFull = false; fullscreen() })
    wc.on('dom-ready', () => { users(false); watch() })
    wc.on('console-message', (e, ...a) => { // arg:login:<i>[:s] = el usuario eligió (y :s, enviar el formulario)
      if ((e.level ?? a[0]) === 'error' || a[0] === 3) { // se cuentan en la barra; sin CDP (no es de desarrollo), van así a la lista
        errors++; lastErr = String(e.message ?? a[1]).slice(0, 300); paintSoon()
        if (!dev) addErr({ tipo: 'consola', msg: String(e.message ?? a[1]), src: (e.sourceId ?? a[3]) ? `${e.sourceId ?? a[3]}:${e.lineNumber ?? a[2]}` : '', stack: '' })
      }
      if ((e.message ?? a[1]) === 'arg:enviado') return sent() // un login enviado (guardar.js)
      const c = /^Access to (?:fetch|XMLHttpRequest) at '([^']+)' from origin '([^']+)' has been blocked by CORS policy: ?(.*)/s.exec(e.message ?? a[1])
      if (c) return corsHit(c[1], c[2], c[3])
      const m = /^arg:login:(\d+)(:s)?$/.exec(e.message ?? a[1]), x = m && usersFor(wc.getURL())[m[1]]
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
    wc.on('context-menu', (e, p) => contextMenu(win, wc, p, { hist, reload, twin, devtools: () => openDT() }))
    wc.on('page-title-updated', (e, t) => { win.setTitle(t); pageTitle = t; keep(wc.getURL()); paintTitle() })
    layout(); if (had) openDT(had)
  }
  const nav = u => { // desde una ventana en blanco, cambia de perfil si la URL lo pide (p. ej. localhost)
    u = fix(u); failed = null
    if (noCors && !local(u)) { noCors = false; mount(u); note('CORS activado de nuevo: la página salió de localhost', 'warn') }
    else if (!iso && !own && blank() && sessionFor(u) !== ses) mount(u)
    const w = wc; page.setBackgroundColor('#fff')
    if (bar.getVisible()) { bar.setVisible(false); wc.focus() } // la barra fija de la ventana en blanco
    ready(ses).then(() => w.isDestroyed() || w.loadURL(u).catch(() => {})) // espera a las extensiones; un fallo de carga no es fatal
  }

  // Mensajes y teclas de las vistas internas
  const onEsc = (v, close) => v.webContents.on('before-input-event', (e, i) => i.type === 'keyDown' && i.key === 'Escape' ? close() : keys(e, i))
  title.webContents.on('before-input-event', keys)
  onEsc(help, toggleHelp); onEsc(auth, () => endAuth())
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

  // DevTools (ver layout): abrir, cerrar y cambiar de lado. HOOK envuelve el canal del frontend hacia Electron para
  // enterarse de dónde quiere la página, de su lado y de su botón de cerrar (con las de una vista propia, Electron no
  // los aplica: con mode 'undocked' además abría una ventana vacía)
  // En las flotantes (las de Electron, mode 'undocked': con 'detach' su menú no ofrece volver), el pedido de acoplarse no
  // llega a Electron (las acoplaría dentro de la vista de la página): argonauta las cierra y las abre dentro
  const HOOK = floating => `(() => { const api = window.DevToolsAPI; if (!api || api.__arg) return; api.__arg = true
    const send = api.sendMessageToEmbedder.bind(api)
    api.sendMessageToEmbedder = (m, a, cb) => {
      if (m === 'setInspectedPageBounds' || m === 'setIsDocked' || m === 'closeWindow') console.log('arg:dt:' + m + ' ' + JSON.stringify(a))
      if (${floating} && m === 'setIsDocked' && a[0]) return cb && cb()
      return send(m, a, cb)
    } })()`
  const saveDT = () => ajustes.save({ devtools: { lado: side, acoplado: docked } })
  const dtMsg = (text, f) => { const m = /^arg:dt:(\w+) (.*)$/.exec(text); if (m) try { f(m[1], JSON.parse(m[2])[0]) } catch {} }
  const dtOpen = () => !!dtv || (!wc.isDestroyed() && wc.isDevToolsOpened()) // las de dentro no cuentan en isDevToolsOpened()
  const openDT = (mode = side) => {
    if (dtOpen()) return
    if (mode === 'detach') { // flotantes: con el gancho, para poder volver a acoplarlas desde su menú
      const w = wc
      w.once('devtools-opened', () => { // antes, devToolsWebContents todavía no existe
        const d = w.devToolsWebContents; if (!d || d.__arg) return; d.__arg = true
        const hook = () => d.isDestroyed() || d.executeJavaScript(HOOK(true)).catch(() => {})
        d.on('dom-ready', hook); d.on('did-finish-load', hook); hook()
        d.on('console-message', (e, ...a) => dtMsg(e.message ?? a[1], (m, x) => {
          if (m !== 'setIsDocked' || !x || w !== wc) return
          side = docked; saveDT() // al último lado acoplado; fuera del evento: cerrarlas dentro de él tumba a Electron
          setTimeout(() => { closeDT(); setTimeout(() => openDT(side), 50) }, 0)
        }))
      })
      w.openDevTools({ mode: 'undocked' })
      return
    }
    const v = dtv = new WebContentsView({ webPreferences: { session: ses } }); v.setBackgroundColor('#282828') // en la sesión de la página: con los paneles de las extensiones
    hole = null; win.contentView.addChildView(v, win.contentView.children.indexOf(page)) // debajo de la página
    v.webContents.on('dom-ready', () => v.webContents.executeJavaScript(HOOK(false)).catch(() => {}))
    v.webContents.on('console-message', (e, ...a) => dtMsg(e.message ?? a[1], (m, x) => {
      if (v !== dtv) return
      if (m === 'setInspectedPageBounds' && x) {
        hole = x; layout()
        const now = x.x > 0 ? 'left' : x.height < area.height - 2 ? 'bottom' : 'right' // el lado que eligió (menú o Ctrl+Shift+D)
        if (x.width > 0 && x.height > 0 && (now !== side || now !== docked)) { side = docked = now; saveDT() }
      } else if (m === 'setIsDocked' && x === false) { side = 'detach'; saveDT(); setTimeout(() => { closeDT(); setTimeout(() => openDT('detach'), 50) }, 0) }
      else if (m === 'closeWindow') setTimeout(closeDT, 0) // fuera del evento de las propias DevTools
    }))
    v.webContents.on('before-input-event', (e, i) => { // dentro de las DevTools, solo F12 y Ctrl+Shift+I (el resto son suyos)
      if (i.type === 'keyDown' && (i.key === 'F12' || ((i.control || i.meta) && i.shift && i.key.toLowerCase() === 'i'))) { e.preventDefault(); toggleDT(i.alt) }
    })
    side = docked = mode; wc.setDevToolsWebContents(v.webContents); wc.openDevTools({ mode, activate: false })
    layout()
  }
  const closeDT = () => {
    if (dtv) {
      const v = dtv; dtv = null; hole = null
      if (!wc.isDestroyed()) wc.closeDevTools()
      if (!win.isDestroyed()) win.contentView.removeChildView(v)
      if (v.webContents && !v.webContents.isDestroyed()) v.webContents.close() // con su ✕, Electron puede haberla cerrado ya
      layout(); if (!wc.isDestroyed()) wc.focus()
    } else if (!wc.isDestroyed() && wc.isDevToolsOpened()) wc.closeDevTools()
  }
  const sideDT = () => { // Alt+F12: derecha → abajo → izquierda → otra ventana, y las deja abiertas ahí
    const now = dtv ? side : wc.isDevToolsOpened() ? 'detach' : side
    side = SIDES[(SIDES.indexOf(now) + 1) % SIDES.length]; saveDT()
    closeDT(); setTimeout(() => openDT(side), 50) // closeDevTools de las de otra ventana no es inmediato
    note({ right: 'DevTools a la derecha', bottom: 'DevTools abajo', left: 'DevTools a la izquierda', detach: 'DevTools en otra ventana' }[side] + ' · Alt+F12 cambia', { id: 'dt' })
  }
  const toggleDT = alt => alt ? sideDT() : dtOpen() ? closeDT() : openDT()

  // Paleta de comandos (Ctrl+Shift+P): [nombre, atajo, acción, otras palabras para encontrarla]. Lo último usado, primero
  // Otras ventanas de argonauta (de este proceso): Ctrl+Tab / Ctrl+Shift+Tab, o «Ir a» en la paleta
  const tree = () => { // [ventana, profundidad]: cada una seguida de las que abrió su página (si la madre se cerró, va suelta)
    const l = [...wins], out = []
    const add = (w, d) => { out.push([w, d]); for (const c of l) if (c.parent === w) add(c, d + 1) }
    for (const w of l) if (!w.parent || !wins.has(w.parent)) add(w, 0)
    return out
  }
  const step = d => {
    const l = tree().map(([w]) => w); if (l.length < 2) return note('No hay otra ventana')
    l[(l.indexOf(me) + d + l.length) % l.length].focus()
  }
  const devtools = () => toggleDT()
  const isoWin = () => blank() && !failed ? open('about:blank', true, { iso: true }) : open(failed || wc.getURL(), false, { iso: true })
  const CMDS = [
    ['Abrir una URL', 'Ctrl+L', showBar, 'barra direccion ir navegar'],
    ['Atrás', 'Alt+←', () => hist(-1), 'volver'], ['Adelante', 'Alt+→', () => hist(1), ''],
    ['Información de la página: carga, Web Vitals, servidor, framework, almacenamiento', 'Ctrl+Alt+I', () => toggleInfo(), 'rendimiento tiempo lcp cls cookies storage react vue'],
    ['Reporte de error: captura, información, errores y peticiones en Markdown', 'Ctrl+Alt+R', () => report(), 'bug ticket issue copiar compartir'],
    ['Recargar', 'Ctrl+R', reload, 'refrescar'], ['Recargar sin caché', 'Ctrl+Shift+R', hard, 'refrescar forzar'],
    ['Buscar en la página', 'Ctrl+F', showFind, 'texto encontrar'],
    ['Ventana nueva en blanco', 'Ctrl+N', () => open('about:blank', true), ''],
    ['Ventana aislada con esta página', 'Ctrl+Shift+N', isoWin, 'incognito privada sesion'],
    ['Otra ventana con esta página', 'Ctrl+Alt+N', dup, 'duplicar copia'],
    ['Cerrar la ventana', 'Ctrl+W', () => win.close(), 'salir'],
    ['Reabrir la última ventana cerrada', 'Ctrl+Shift+T', () => reopen(), 'deshacer recuperar restaurar'],
    ['Sesiones guardadas de este sitio: cambiar de usuario o guardar la actual', 'Ctrl+Alt+U', () => showSessions(), 'usuario login cuenta cookies rol perfil'],
    ['Restaurar las ventanas de la última vez', '', () => { restored = false; restoreLast() }, 'sesion anterior recuperar abrir'],
    ['Nombre de este puerto de localhost (en la marca verde)', '', () => nameIt(), 'alias proyecto etiqueta renombrar'],
    ['Siguiente ventana', 'Ctrl+Tab', () => step(1), 'cambiar alternar'], ['Ventana anterior', 'Ctrl+Shift+Tab', () => step(-1), 'cambiar alternar'],
    ['Acercar', 'Ctrl+=', () => zoom(1), 'zoom'], ['Alejar', 'Ctrl+-', () => zoom(-1), 'zoom'], ['Zoom al 100 %', 'Ctrl+0', () => zoom(0), 'restablecer'],
    ['Pantalla completa', 'F11', () => { f11 = !f11; fullscreen() }, ''],
    ['Borde fino', 'Ctrl+B', () => { border = !border; layout() }, 'marco'],
    ['URL junto al título: siempre, al cambiar o nunca', 'Ctrl+Shift+L', () => ajustes.setUrlMode(MODES[(MODES.indexOf(ajustes.urlMode) + 1) % 3]), 'barra titulo'],
    ['Usuarios de prueba del login', 'Ctrl+U', () => users(true), 'credenciales rellenar entrar'],
    ['Ajustes', 'Ctrl+,', () => openSettings(lastSec), 'configuracion preferencias'],
    ['Ajustes › General', '', () => openSettings('general'), 'configuracion escritorio carpeta'],
    ['Guardar en marcadores, moverlo o quitarlo', 'Ctrl+D', () => showMark(), 'marcador favorito bookmark carpeta estrella'],
    ['Ajustes › Historial', 'Ctrl+H', () => openSettings('historial'), 'visitas'],
    ['Buscar en marcadores', 'Ctrl+Shift+B', () => showMarks(), 'favoritos bookmarks abrir'],
    ['Ajustes › Marcadores: organizar en carpetas', '', () => openSettings('marcadores'), 'favoritos bookmarks carpetas renombrar'],
    ['Ajustes › Credenciales', 'Ctrl+Shift+U', () => openSettings('credenciales'), 'usuarios claves login'],
    ['Ajustes › Sesiones guardadas: renombrar o borrar', '', () => openSettings('sesiones'), 'usuarios cookies login administrar'],
    ['Ajustes › Extensiones', 'Ctrl+Shift+K', () => openSettings('extensiones'), 'react vue redux devtools'],
    ['Ajustes › Mocks de API', '', () => openSettings('mocks'), 'respuestas falsas fetch'],
    ['Ajustes › URLs bloqueadas', '', () => openSettings('bloqueos'), 'bloquear peticiones'],
    ['Ajustes › Encabezados extra por host', '', () => openSettings('encabezados'), 'headers authorization token tenant cabeceras'],
    ['Problemas: peticiones que fallaron (respuesta y curl) y errores de la consola (con su stack)', '', () => showDetails(failList.at(-1)?.n), 'errores red api fetch xhr 500 respuesta excepciones consola stack'],
    ['Ajustes › Acerca de: versión y repositorio', '', () => openSettings('acerca'), 'informacion version autor github licencia'],
    ['Borrar los datos de este sitio', 'Ctrl+Shift+Supr', wipe, 'cookies storage cache limpiar'],
    ['Esquema de color: sistema, oscuro o claro', 'Ctrl+Shift+D', () => theme(), 'dark light modo prefers-color-scheme'],
    ['Tamaño: móvil, tablet o escritorio', 'Ctrl+Shift+M', nextSize, 'movil celular responsive dispositivo'],
    ['Captura de lo visible', 'Ctrl+Shift+S', () => shot(false), 'screenshot pantallazo imagen'],
    ['Captura de la página entera', 'Ctrl+Shift+Alt+S', () => shot(true), 'screenshot pantallazo imagen completa'],
    ['Red: normal, 3G lento o sin conexión', 'Ctrl+Shift+O', () => network(), 'offline lenta conexion'],
    ['CPU lenta: normal, 4× o 6×', 'Ctrl+Shift+C', () => cpu(), 'procesador rendimiento'],
    ['Región: idioma y zona horaria', 'Ctrl+Shift+G', () => region(), 'locale hora pais'],
    ['Activar o desactivar CORS', 'Ctrl+Shift+X', cors, 'seguridad'],
    ['Siempre encima', 'Ctrl+Shift+A', top, 'fijar'],
    ['Copiar la URL de red', 'Ctrl+Shift+E', lan, 'ip celular otro dispositivo'],
    ['DevTools', 'F12', devtools, 'inspeccionar consola herramientas'],
    ['DevTools: a la derecha, abajo, a la izquierda o en otra ventana', 'Alt+F12', () => sideDT(), 'acoplar lado dock'],
    ['Ayuda: los atajos', 'F1', toggleHelp, 'teclas'],
    ['Bienvenida: el recorrido inicial y la configuración', '', () => showWelcome(), 'tour inicio primeros pasos ayuda'],
  ]
  const used = [] // índices de CMDS, lo último usado primero (mientras dure la ventana)
  let others = [] // las ventanas que se ofrecen en la paleta, en el orden en que se mostraron
  let palMode = '', sesList = [], sesUrl = '' // palMode 'ses': la paleta muestra las sesiones guardadas del sitio
  const showPalette = () => {
    palMode = ''; bar.setVisible(false); mkv.setVisible(false); if (shownSec) { secs[shownSec].v.setVisible(false); shownSec = '' }
    const order = [...used, ...CMDS.keys()].filter((x, j, l) => l.indexOf(x) === j)
    const t = tree().filter(([w]) => w !== me); others = t.map(([w]) => w) // primero, para saltar rápido; en árbol
    const go = t.map(([w, d], j) => ({ i: 'w' + j, n: `Ir a: ${w.title() || 'ventana en blanco'}`, k: '', a: `ventana ${w.url()}`, d }))
    mkv.setVisible(false); pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify([...go, ...order.map(j => ({ i: 'c' + j, n: CMDS[j][0], k: CMDS[j][1], a: CMDS[j][3] }))])})`).catch(() => {})
  }
  const hidePalette = () => { pal.setVisible(false); rest() }
  // Sesiones guardadas (Ctrl+Alt+U), en la paleta: elegir una la carga y recarga; escribir un nombre guarda la actual
  const showSessions = () => {
    const u = failed || blank() ? '' : wc.getURL()
    if (!/^https?:/.test(u)) return note('Las sesiones son de un sitio: abre primero la página', 'warn')
    palMode = 'ses'; sesUrl = u; sesList = sesiones.listFor(u)
    bar.setVisible(false); mkv.setVisible(false); if (shownSec) { secs[shownSec].v.setVisible(false); shownSec = '' }
    const host = new URL(u).host, items = sesList.map((n, j) => ({ i: 'z' + j, n: `Cambiar a «${n}»`, nombre: n, k: '', a: n, del: true }))
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: `Sesiones de ${host}: elige una, o escribe un nombre para guardar la actual`,
      nuevo: 'Guardar la sesión actual como «%»', reemplazar: 'Reemplazar «%» con la sesión actual',
      vacio: 'Escribe un nombre (p. ej. admin) para guardar la sesión actual',
      pie: 'Enter usa o guarda · Shift+Supr borra · Ajustes › Sesiones para renombrar',
    })})`).catch(() => {})
  }
  const saveSession = name => sesiones.save(wc, ses, sesUrl, name)
    .then(n => note(`Sesión «${name}» guardada: ${n} cookie${n === 1 ? '' : 's'} y el storage · Ctrl+Alt+U para volver a ella`, 'ok'))
    .catch(e => note(`No se pudo guardar la sesión: ${e.message}`, 'err'))
  const loadSession = name => { const w = wc
    sesiones.load(w, ses, sesUrl, name).then(() => { if (!w.isDestroyed()) mine = true, w.reload(); note(`Sesión «${name}»`, 'ok') })
      .catch(e => note(`No se pudo cambiar de sesión: ${e.message}`, 'err')) }
  const restoreLast = () => { // las ventanas de la última vez; la ventana en blanco desde la que se pidió, se cierra
    const s = !restored && ventanas.last(); restored = true
    if (!s) return note('No hay ventanas de la última vez para restaurar')
    for (const r of s.list) if (typeof r?.url === 'string') open(r.url, false, { ...(r.perfil ? { perfil: r.perfil } : {}), restore: r.entries && r })
    if (idle()) win.close()
  }
  const lastOffer = () => { // en la ventana en blanco, si es la única y aún no se restauró: { n, fecha }
    if (restored || !idle() || wins.size !== 1) return null
    const s = ventanas.last(); return s && { n: s.list.length, fecha: s.fecha }
  }
  const reopen = () => {
    if (!closedWins.length && lastOffer()) return restoreLast()
    const r = closedWins.pop(); if (!r) return note('No hay ventanas cerradas para reabrir')
    open(r.url, false, { ...(r.perfil ? { perfil: r.perfil } : {}), restore: r.entries && r })
  }
  // Nombre del puerto (clic en la marca verde, o la paleta): «Panel» → la marca dice «Panel · 5173». En ajustes.json
  let nameHost = ''
  const nameIt = () => {
    const u = failed || (blank() ? '' : wc.getURL())
    if (!local(u)) return note('El nombre es para los puertos de localhost', 'warn')
    nameHost = new URL(u).host; palMode = 'nombre'; const now = portName(u)
    bar.setVisible(false); mkv.setVisible(false); if (shownSec) { secs[shownSec].v.setVisible(false); shownSec = '' }
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(now ? [{ i: 'q', n: `Quitar el nombre «${now}»`, k: '', a: 'borrar' }] : [])}, ${JSON.stringify({
      ph: `Nombre para ${nameHost} (p. ej. Panel, API, Facturación)`, nuevo: `Llamar «%» a ${nameHost}`, reemplazar: `Llamar «%» a ${nameHost}`,
      vacio: 'Escribe un nombre corto: se ve en la marca verde de la barra', pie: 'Se guarda en ajustes.json · vale para todas las ventanas de ese puerto',
    })})`).catch(() => {})
  }
  const setName = name => {
    const all = { ...ajustes.prefs.nombres }; if (name) all[nameHost] = name.slice(0, 30); else delete all[nameHost]
    ajustes.save({ nombres: all }); paintAll(); note(name ? `${nameHost} se llama «${name.slice(0, 30)}»` : `${nameHost} ya no tiene nombre`, 'ok')
  }
  // Marcadores (Ctrl+D o la estrella), en la paleta: elegir la carpeta guarda la página (o la mueve, si ya estaba);
  // escribir un nombre crea esa carpeta («Cliente A/API», anidada). Organizarlos: Ajustes › Marcadores (Ctrl+Shift+B)
  let markUrl = '', markDirs = []
  const showMark = () => {
    const u = failed || (blank() ? '' : wc.getURL())
    if (!u || u.startsWith('data:')) return note('No hay una página para guardar en marcadores')
    const { err } = marcadores.read(); if (err) return note('marcadores.json tiene un error: corrígelo a mano (Ctrl+Shift+B lo muestra)', 'err')
    const now = marcadores.find(u), name = now?.n || (failed ? '' : pageTitle) || u.replace(/^https?:\/\//, '')
    markUrl = u; markDirs = marcadores.folders(); palMode = 'marcar'
    bar.setVisible(false); mkv.setVisible(false); if (shownSec) { secs[shownSec].v.setVisible(false); shownSec = '' }
    const to = now ? 'Mover a' : 'Guardar en', items = [
      ...(now ? [{ i: 'q', n: 'Quitar de marcadores', k: '', a: 'borrar eliminar' }] : []),
      ...(now && !now.f ? [] : [{ i: 'r', n: `${to} Marcadores, sin carpeta`, nombre: '', k: '', a: 'raiz' }]),
      ...markDirs.map((p, j) => ({ i: 'd' + j, n: `${to} «${p.join(' › ')}»`, nombre: p.join(' › '), k: '', a: p.join(' ') }))
        .filter(x => x.nombre !== now?.f),
    ]
    pal.setVisible(true); pal.webContents.focus()
    pal.webContents.executeJavaScript(`open(${JSON.stringify(items)}, ${JSON.stringify({
      ph: now ? `«${name}» está en «${now.f || 'Marcadores'}»: muévela, quítala o escribe una carpeta nueva` : `Guardar «${name}» en… (o escribe el nombre de una carpeta nueva)`,
      nuevo: `Carpeta nueva «%» y ${now ? 'moverla' : 'guardarla'} ahí`, reemplazar: '', vacio: 'Escribe el nombre de una carpeta',
      pie: 'Enter elige · «A/B» crea una carpeta dentro de otra · nombre y orden en Ajustes › Marcadores (Ctrl+Shift+B)',
    })})`).catch(() => {})
  }
  const mark = id => {
    const now = marcadores.find(markUrl), name = now?.n || (failed || markUrl !== wc.getURL() ? '' : pageTitle)
    const dir = id === 'r' ? [] : id.startsWith('n:') ? id.slice(2).split(/\s*[\/›]\s*/).map(x => x.trim()).filter(Boolean)
      : markDirs[+id.slice(1)]
    try {
      if (id === 'q') { marcadores.remove(markUrl); note('Quitada de marcadores', 'ok') }
      else if (dir) { marcadores.add(markUrl, name, dir); note(`${now ? 'Movida' : 'Guardada'} en «${dir.join(' › ') || 'Marcadores'}» · Ctrl+Shift+B para organizarlos`, 'ok') }
    } catch (e) { note(`No se pudo: ${e.message}`, 'err') }
    paintAll(); if (shownSec === 'marcadores') fill('marcadores')
  }
  // Buscador de marcadores (Ctrl+Shift+B): solo marcadores, por carpeta; Enter abre aquí y Ctrl+Enter en otra ventana
  const showMarks = () => {
    const { err } = marcadores.read(); if (err) return openSettings('marcadores') // ahí se ve el error
    bar.setVisible(false); pal.setVisible(false); if (shownSec) { secs[shownSec].v.setVisible(false); shownSec = '' }
    mkv.setVisible(true); mkv.webContents.focus()
    mkv.webContents.executeJavaScript(`open(${JSON.stringify(marcadores.flat())}, ${JSON.stringify(failed || (blank() ? '' : wc.getURL()))})`).catch(() => {})
  }
  const hideMarks = () => { mkv.setVisible(false); rest() }
  onEsc(mkv, hideMarks)
  msg(mkv, m => {
    if (m === 'arg:mk-close') return hideMarks()
    if (!m.startsWith('arg:mk:')) return
    let o; try { o = JSON.parse(m.slice(7)) } catch { return }
    if (o.op === 'org') return openSettings('marcadores')
    if (o.op !== 'go' || typeof o.u !== 'string') return
    if (o.nueva) { hideMarks(); twin(fix(o.u)) } else { mkv.setVisible(false); nav(o.u); wc.focus() }
  })
  // Bienvenida (la primera vez, o desde la paleta): una vista encima de todo, creada al abrirla (wel)
  const showWelcome = () => {
    if (!wel) {
      wel = new WebContentsView({ webPreferences: mem }); wel.setBackgroundColor('#0000'); win.contentView.addChildView(wel)
      wel.webContents.loadURL(WELCOME); onEsc(wel, hideWelcome); msg(wel, welcomeMsg); layout()
      wel.webContents.once('did-finish-load', () => welLoad())
    } else welLoad()
    bar.setVisible(false); pal.setVisible(false); mkv.setVisible(false); wel.setVisible(true); wel.webContents.focus()
  }
  const welLoad = () => wel.webContents.executeJavaScript(`load(${JSON.stringify({ version: require('../package.json').version, desk: desktopInstalled(),
    url: ajustes.urlMode, exts: extList().map(x => x.dir) })})`).catch(() => {})
  const hideWelcome = () => { if (!wel?.getVisible()) return; wel.setVisible(false); ajustes.save({ bienvenida: require('../package.json').version }); rest() }
  const welDone = (k, m, ok) => wel.webContents.executeJavaScript(`done(${JSON.stringify(k)}, ${JSON.stringify(m)}, ${ok})`).catch(() => {})
  const welcomeMsg = async m => {
    if (!m.startsWith('arg:bienvenida:')) return
    let o; try { o = JSON.parse(m.slice(15)) } catch { return }
    if (o.op === 'fin') return hideWelcome()
    if (o.op === 'url' && MODES.includes(o.v)) return ajustes.setUrlMode(o.v)
    try {
      if (o.op === 'escritorio') { const t = installDesktop(app.isPackaged); welDone('escritorio', t[0].toUpperCase() + t.slice(1), desktopInstalled() !== false) }
      else if (o.op === 'ext' && ['react', 'vue', 'redux'].includes(o.dir)) welDone(o.dir, await extOp({ op: 'install', dir: o.dir }), true)
    } catch (e) { welDone(o.op === 'ext' ? o.dir : o.op, `No se pudo: ${e.message}`, false) }
  }
  const runCmd = id => {
    if (palMode === 'marcar') return hidePalette(), mark(id)
    if (palMode === 'nombre') { hidePalette(); return id.startsWith('n:') ? setName(id.slice(2).trim()) : id === 'q' && setName('') }
    if (palMode === 'ses') {
      hidePalette()
      if (id.startsWith('n:')) return saveSession(id.slice(2))
      const n = sesList[+id.slice(1)]; return n && loadSession(n)
    }
    const j = +id.slice(1)
    if (id[0] === 'w') { const w = others[j]; pal.setVisible(false); rest(); return w && wins.has(w) && w.focus() }
    if (!CMDS[j]) return; hidePalette(); used.splice(0, used.length, j, ...used.filter(x => x !== j)); CMDS[j][2]()
  }
  pal.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return
    if (i.key === 'Escape') { hidePalette(); e.preventDefault() } else keys(e, i)
  })
  msg(pal, m => {
    if (m === 'arg:paleta') hidePalette()
    else if (m.startsWith('arg:cmd:')) runCmd(m.slice(8))
    else if (m.startsWith('arg:del:') && palMode === 'ses') { // Shift+Supr: borrar una sesión guardada
      const n = sesList[+m.slice(9)]; if (n) { try { sesiones.remove(sesiones.key(sesUrl), n); note(`Sesión «${n}» borrada`, 'ok') } catch (e) { note(e.message, 'err') } showSessions() }
    }
  })
  msg(help, m => m === 'arg:help' && toggleHelp())
  msg(bar, m => m === 'arg:bar' ? idle() || hideBar() : m === 'arg:go' ? go() : m === 'arg:restaurar' ? restoreLast()
    : m.startsWith('arg:nueva:') ? twin(fix(JSON.parse(m.slice(10))))
    : m.startsWith('arg:forget:') && forget(JSON.parse(m.slice(11))))
  msg(find, m => m.startsWith('arg:find:') && search(JSON.parse(m.slice(9))))
  msg(auth, m => { if (m.startsWith('arg:auth:')) try { endAuth(JSON.parse(m.slice(9))) } catch {} })
  const ctl = { marcar: () => showMark(), nombre: () => nameIt(), back: () => hist(-1), fwd: () => hist(1), reload: () => reload(), hard, recmenu: () => (!blank() || failed) && reloadMenu(win, { reload, hard }), stop: () => wc.stop(), bar: () => showBar(), ajustes: () => toggleSettings(), min: () => win.minimize(),
    max: () => win.isMaximized() ? win.unmaximize() : win.maximize(), close: () => win.close() }
  const chip = { gcred: () => answer('gcred'), gses: () => answer('gses'), gno: () => answer('gno'), gnunca: () => answer('gnunca'), opener: () => wins.has(parent) && parent.focus(), cors, mocks: () => openSettings('mocks'), device: () => setDevice(''), errs: () => showDetails(errList.at(-1)?.n, 'errores'),
    zoom: () => zoom(0), net: () => network(0), cpu: () => cpu(0), region: () => region(0), blocks: () => openSettings('bloqueos'), headers: () => openSettings('encabezados'), theme: () => theme('system'), top }
  msg(title, m => { const x = /^arg:info:(\d+)$/.exec(m); if (x) return toggleInfo(+x[1])
    const r = /^arg:(chip:)?(\w+)$/.exec(m); if (r) (r[1] ? chip : ctl)[r[2]]?.(), /^(ajustes|bar|errs|mocks|blocks|headers|opener|nombre|marcar|recmenu)$/.test(r[2]) || wc.focus() })

  // La ventana
  win.on('resize', () => { layout(); if (!page) return; const b = page.getBounds(); note(`${b.width} × ${b.height}${device ? ` · ${device}` : ''}`, { id: 'tam', tipo: 'tam' }) }) // de la página
  win.on('close', () => { // para Ctrl+Shift+T; y si es la última, para la próxima vez que se abra argonauta
    const st = me.state(); if (!st) return
    closedWins.push(st); if (closedWins.length > 10) closedWins.shift()
    if (!quitting && wins.size === 1 && ownsLocal()) try { ventanas.keep([st]) } catch {}
  })
  win.on('close', () => { // se recuerdan el tamaño y la posición (no los de móvil/tablet)
    if (!device) ajustes.save({ ventana: { ...(win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds()), maximized: win.isMaximized() } })
  })
  win.on('leave-full-screen', () => { if (full) { f11 = htmlFull = full = false; layout() } }) // salió por el gestor de ventanas
  win.on('app-command', (e, cmd) => cmd === 'browser-backward' ? hist(-1) : cmd === 'browser-forward' && hist(1)) // botones del ratón
  win.on('closed', () => { // BaseWindow no cierra sus vistas solo
    wins.delete(me); authCb?.(); authCb = null
    for (const w of wins) if (w.parent === me) w.paint() // su chip pasa a «↖ cerrada»
    for (const v of [title, page, help, find, auth, bar, pal, mkv, wel, tst, det, inf, dtv, ...Object.values(secs).map(s => s.v)])
      if (v?.webContents && !v.webContents.isDestroyed()) v.webContents.close() // la página puede haberse cerrado sola (window.close)
  })
  if (adopt) mount('', adopt) // ya viene navegando
  else if (restore) { // una ventana cerrada: con su historial (atrás y adelante)
    mount(url); page.setBackgroundColor('#fff'); const w = wc; mine = true
    ready(ses).then(() => w.isDestroyed() || w.navigationHistory.restore({ entries: restore.entries, index: restore.index })).catch(() => w.isDestroyed() || nav(url))
  }
  else mount(url), url === 'about:blank' ? wc.loadURL(url) : nav(url) // about:blank se carga igual: sin documento no llegan las teclas
  if (v?.maximized) win.maximize() // después de mount: en Windows maximizar emite resize en el acto, y layout() necesita la página
  ask ? showBar() : wc.focus()
  if (ajustes.firstRun && !welcomed) { welcomed = true; showWelcome() } // la primera vez que se abre argonauta
}
abrir.open = open

module.exports = { open }
