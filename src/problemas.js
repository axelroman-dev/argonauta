// Avisos de desarrollo y Problemas de una ventana (ventana.js crea uno por ventana con su contexto x). Solo en localhost y
// en los perfiles con nombre (devPage): peticiones fetch/XHR que fallan (por CDP, con su respuesta: «Detalles»), CORS,
// redirecciones, recargas que no pidió argonauta y el WebSocket del servidor de desarrollo (HMR). Los errores de la
// consola (● 3 en la barra, con su stack por CDP), la información de la página (ⓘ, info.js) y el reporte (reporte.js).
// x: lo de la ventana que hace falta, leído en el momento (wc y ses cambian con mount): win, mem, title, help, bar, pal,
// mkv, wc, ses, page, failed, own, iso, perfil, pageTitle, status, statusText, device, mocks, mockN, noCors, blank,
// chips, note, paintSoon, layout, rest, onEsc, msg, dt (devtools.js), wipe, cors, storage (almacen.js), isLocal (la sesión es la de localhost)
const { app, WebContentsView, clipboard, shell } = require('electron')
const { t } = require('./idioma')
const fs = require('fs'), path = require('path')
const { local, home } = require('./comun')
const { DETAILS, INFO, viva } = require('./vistas')
const { certDe } = require('./perfiles'), permisos = require('./permisos')
const ajustes = require('./ajustes'), red = require('./red'), info = require('./info'), reporte = require('./reporte'), mocks = require('./mocks')

const isHmr = (u, proto = '') => /vite-hmr|webpack|hmr/i.test(proto) || /[?&]token=|\/ws\/?(\?|$)|hmr|sockjs|_next\/|__vite/i.test(u)
const frameAt = f => `${f.functionName || t('(anónima)')} (${f.url || '?'}:${f.lineNumber + 1}:${f.columnNumber + 1})`
const frames = s => (s?.callFrames || []).map(f => '    at ' + frameAt(f)).join('\n')

module.exports = x => {
  // mine, la recarga que viene la pidió argonauta (las demás son de la página: location.reload, el HMR); fails,
  // peticiones fallidas que se juntan en un aviso; redirs, las redirecciones de la navegación en curso; corsSeen, los
  // orígenes con CORS ya avisados en esta página; reqs, las fetch/XHR en curso; failList, las últimas que fallaron;
  // socks, los WebSocket abiertos; hmrDown, se cortó el del servidor de desarrollo; navSeq cuenta las navegaciones;
  // docs, la respuesta de los documentos (por URL: para la información); hdrN y hdrHosts, peticiones con encabezados extra
  let mine = false, selfNav = false, fails = [], failT = null, redirs = [], corsSeen = new Set()
  // recent: las últimas fetch/XHR terminadas (bien o mal), para la pestaña «Peticiones» (copiar como curl o fetch, repetir)
  let reqs = new Map(), failList = [], failN = 0, recent = [], socks = new Map(), hmrDown = false, navSeq = 0, docs = new Map()
  let hdrN = 0, hdrHosts = new Set(), det = null, inf = null, infX = 0 // det, inf: las vistas de Problemas y de la información
  let errors = 0, lastErr = '', errList = [], errN = 0 // los errores de la página: cuántos (la barra), el último y la lista
  const note = (t, o) => x.note(t, o)
  const devUrl = u => /^https?:/.test(u) && (local(u) || !!x.own) // localhost o un perfil con nombre (staging, paneles)
  const devPage = () => devUrl(x.failed || x.wc.getURL())
  // Los avisos que llegan solos: en localhost; en los demás sitios de un perfil con nombre, solo si se encendió (navegando
  // normal eran ruido). Problemas, Peticiones y los contadores siguen igual
  const avisar = (s, o, de = '') => (local(de) || local(x.failed || x.wc.getURL()) || ajustes.aviso('otros')) && note(s, o)

  const netEvent = (k, d) => { // de webRequest (red.js): redirecciones y peticiones con encabezados extra
    if (k === 'encabezados') { try { hdrHosts.add(new URL(d.url).host) } catch {} hdrN++; return x.paintSoon() }
    if (k === 'redir' && devPage()) redirs.push(d)
  }
  // Por CDP (en las páginas de desarrollo el debugger queda conectado: emulacion.js), las fetch y XHR de la página: si
  // fallan, se guardan con su respuesta para «Detalles» y se avisa. Y los WebSocket del servidor de desarrollo (HMR)
  const cdpNet = (w, method, p) => {
    const id = p.requestId
    if (method === 'Network.responseReceived' && p.type === 'Document') { // para la información de la página
      const r = p.response; docs.set(r.url, { status: r.status, statusText: r.statusText, proto: r.protocol, ip: r.remoteIPAddress, port: r.remotePort,
        headers: r.headers, tls: r.securityDetails?.protocol }); if (docs.size > 20) docs.delete(docs.keys().next().value)
    }
    if (method === 'Network.requestWillBeSent') {
      if (p.type !== 'XHR' && p.type !== 'Fetch') return
      if (reqs.size > 300) reqs.delete(reqs.keys().next().value) // las que nunca terminaron
      reqs.set(id, { method: p.request.method, url: p.request.url, reqHeaders: p.request.headers, post: p.request.postData || '', page: w.getURL(), t0: p.timestamp })
    } else if (method === 'Network.requestWillBeSentExtraInfo') { const r = reqs.get(id); if (r) r.reqHeaders = p.headers } // con las cookies
    else if (method === 'Network.responseReceived') {
      const r = reqs.get(id); if (!r) return
      Object.assign(r, { status: p.response.status, statusText: p.response.statusText, resHeaders: p.response.headers, mime: p.response.mimeType })
    } else if (method === 'Network.loadingFinished') {
      const r = reqs.get(id); reqs.delete(id); if (!r) return
      r.ms = Math.round((p.timestamp - r.t0) * 1000); r.size = p.encodedDataLength; w === x.wc && keep(r)
      const bad = r.status >= 400; if (!bad && !/json|text|xml|javascript/.test(r.mime || '')) { r.binaria = true; return }
      w.debugger.sendCommand('Network.getResponseBody', { requestId: id }).then(b => {
        r.binaria = b.base64Encoded && !/json|text|xml|javascript/.test(r.mime || ''); r.body = b.base64Encoded ? (/json|text|xml|javascript/.test(r.mime || '') ? Buffer.from(b.body, 'base64').toString('utf8') : t('(binario, {n} bytes)', { n: Buffer.from(b.body, 'base64').length })) : b.body
        if (r.body.length > 200000) r.cortada = true, r.body = r.body.slice(0, 200000) + '\n… ' + t('(cortada: {n} caracteres en total)', { n: r.body.length })
      }).catch(() => { r.body = '' }).finally(() => bad && w === x.wc && failure(r))
    } else if (method === 'Network.loadingFailed') {
      const r = reqs.get(id); reqs.delete(id); if (!r || p.canceled) return
      r.error = p.errorText; r.ms = Math.round((p.timestamp - r.t0) * 1000); w === x.wc && keep(r)
      if (p.blockedReason || p.corsErrorStatus || red.ignore(p.errorText)) return // CORS tiene su aviso
      w === x.wc && failure(r)
    } else if (method === 'Network.webSocketWillSendHandshakeRequest') socks.set(id, { url: socks.get(id)?.url || '', proto: p.request.headers['Sec-WebSocket-Protocol'] || '' })
    else if (method === 'Network.webSocketCreated') socks.set(id, { url: p.url, proto: socks.get(id)?.proto || '' })
    else if (method === 'Network.webSocketHandshakeResponseReceived') {
      const s = socks.get(id); if (!s || !hmrDown || !isHmr(s.url, s.proto)) return
      hmrDown = false; avisar(t('Volvió el servidor de desarrollo'), { tono: 'ok', id: 'hmr', tipo: 'hmr' })
    } else if (method === 'Network.webSocketClosed') {
      const s = socks.get(id); socks.delete(id); if (!s || !isHmr(s.url, s.proto) || !devPage()) return
      const seq = navSeq // si la página navega o se recarga, el cierre es por eso: no se avisa
      setTimeout(() => {
        if (seq !== navSeq || w !== x.wc || w.isDestroyed() || w.isLoading()) return
        hmrDown = true; let h = ''; try { h = new URL(s.url).host } catch {}
        avisar(h ? t('Se cortó la conexión con el servidor de desarrollo ({h}): ¿se detuvo?', { h: '`' + h + '`' }) : t('Se cortó la conexión con el servidor de desarrollo: ¿se detuvo?'), { tono: 'warn', id: 'hmr', tipo: 'hmr', ms: 8000 })
      }, 500)
    }
  }
  const cdpErr = (method, p) => { // excepciones, console.error/assert y los errores del navegador (red, seguridad), con su stack
    if (method === 'Runtime.exceptionThrown') {
      const d = p.exceptionDetails, desc = d.exception?.description || d.exception?.value || d.text || t('Excepción')
      const stack = /\n\s+at /.test(desc) ? desc : `${desc}${d.stackTrace ? '\n' + frames(d.stackTrace) : ''}`
      addErr({ tipo: t('excepción'), msg: 'Uncaught ' + String(desc).split('\n')[0], src: d.url ? `${d.url}:${d.lineNumber + 1}:${d.columnNumber + 1}` : '', stack })
    } else if (method === 'Runtime.consoleAPICalled') {
      if (p.type !== 'error' && p.type !== 'assert') return
      const v = a => a.type === 'string' ? a.value : a.description ?? (a.value !== undefined ? JSON.stringify(a.value) : a.unserializableValue ?? a.type)
      const msg = (p.type === 'assert' ? 'Assertion failed: ' : '') + (p.args || []).map(v).join(' '), f = p.stackTrace?.callFrames?.[0]
      addErr({ tipo: 'console.' + p.type, msg, src: f ? `${f.url}:${f.lineNumber + 1}:${f.columnNumber + 1}` : '', stack: frames(p.stackTrace) })
    } else if (p.entry?.level === 'error') {
      const e = p.entry; addErr({ tipo: { network: 'red', security: 'seguridad', javascript: 'javascript' }[e.source] || e.source, msg: e.text, src: e.url ? `${e.url}${e.lineNumber != null ? ':' + (e.lineNumber + 1) : ''}` : '', stack: frames(e.stackTrace) })
    }
  }
  const cdp = (w, method, p) => { // los mensajes del debugger de una página de desarrollo
    if (method.startsWith('Network.')) cdpNet(w, method, p)
    else if (/^(Runtime\.(exceptionThrown|consoleAPICalled)|Log\.entryAdded)$/.test(method) && w === x.wc) cdpErr(method, p)
  }
  const addErr = e => { // los iguales se juntan (× N); como mucho 50
    const same = errList.find(y => y.msg === e.msg && y.src === e.src)
    if (same) { same.count++; same.t = Date.now(); return }
    errList.push({ ...e, n: ++errN, t: Date.now(), count: 1, page: x.wc.getURL() }); if (errList.length > 50) errList.shift()
  }
  // Mensajes de la consola de la página: los errores se cuentan en la barra (y sin CDP, en las que no son de desarrollo,
  // van así a la lista); los de CORS avisan. Devuelve true si era de CORS
  const consoleMsg = (text, isErr, src, viaCdp) => {
    if (isErr) {
      errors++; lastErr = text.slice(0, 300); x.paintSoon()
      if (!viaCdp) addErr({ tipo: t('consola'), msg: text, src, stack: '' })
    }
    const c = /^Access to (?:fetch|XMLHttpRequest) at '([^']+)' from origin '([^']+)' has been blocked by CORS policy: ?(.*)/s.exec(text)
    return !!c && (corsHit(c[1], c[2], c[3]), true)
  }
  const keep = r => { // en la lista de las recientes (las de argonauta, como las de «Repetir», también)
    if (!devPage()) return
    r.n ??= ++failN; r.t ??= Date.now(); recent.push(r); if (recent.length > 100) recent.shift()
    if (det?.getVisible() && tabNow === 'todas') clearTimeout(keepT), keepT = setTimeout(() => det.getVisible() && sendDetails(null), 300) // la lista, al día
  }
  let keepT = null, tabNow = ''
  const failure = r => {
    if (!devPage()) return
    r.n ??= ++failN; r.t ??= Date.now(); failList.push(r); if (failList.length > 30) failList.shift()
    fails.push(r); clearTimeout(failT); failT = setTimeout(flushFails, 400) // las de un mismo momento, en un aviso
  }
  const flushFails = () => {
    const l = fails; fails = []
    if (!l.length || x.wc.isDestroyed()) return
    const base = x.wc.getURL(), last = l.at(-1), one = `\`${last.method} ${red.short(last.url, base)}\` → ${red.why(last)}`
    avisar(l.length === 1 ? one : t('{n} peticiones fallaron · la última: {u}', { n: l.length, u: one }),
      { tono: 'err', id: 'peticiones', tipo: 'peticiones', boton: t('Detalles'), accion: () => showDetails(last.n) })
  }
  const corsHit = (to, from, text) => { // «Access to fetch at '…' from origin '…' has been blocked by CORS policy: …»
    let host; try { host = new URL(to).host } catch { return }
    if (!devPage() || corsSeen.has(host)) return; corsSeen.add(host) // una vez por origen y por página
    const why = /preflight/i.test(text) ? ' · ' + t('falló el preflight (`OPTIONS`)') : /Access-Control-Allow-Origin/.test(text) ? ' · ' + t('falta `Access-Control-Allow-Origin`') : ''
    const off = local(x.failed || x.wc.getURL()) && !x.noCors
    avisar(t('CORS: {h} no acepta peticiones desde {o}', { h: '`' + host + '`', o: '`' + from.replace(/^https?:\/\//, '') + '`' }) + why,
      { tono: 'warn', id: 'cors', tipo: 'cors', ms: 8000, ...(off && { boton: t('Desactivar CORS'), accion: () => x.cors() }) })
  }
  const showRedirs = u => { // al terminar de navegar: de dónde a dónde, con los códigos (302, 301…)
    const l = redirs; redirs = []
    if (!l.length || !devPage()) return
    const from = l[0].url, bare = y => y.replace(/^https?:\/\//, '').replace(/\/$/, '')
    if (bare(from) === bare(u)) return // solo cambió el esquema o la barra final: no es interesante
    avisar(t('Redirigida: {a} → {b} ({c})', { a: '`' + red.short(from, u) + '`', b: '`' + red.short(u, u) + '`', c: l.map(d => d.statusCode).join(' → ') }), { id: 'redir', tipo: 'redir' }, from) // también si salió de localhost (un SSO)
  }
  // La navegación: empieza (lo de la anterior ya no vale), llega (did-navigate: los errores vuelven a cero) y termina
  const navStart = () => { selfNav = mine; mine = false; redirs = []; corsSeen.clear(); navSeq++; reqs.clear(); socks.clear() }
  const navigated = (u, data) => { errors = 0; errList = []; if (!data) showRedirs(u) }
  const loaded = w => { // al terminar de cargar: ¿se recargó sola? (y la información de la página, si está abierta, se pone al día)
    if (!selfNav && devPage()) w.executeJavaScriptInIsolatedWorld(1001, [{ code: "performance.getEntriesByType('navigation')[0]?.type" }])
      .then(ty => ty === 'reload' && w === x.wc && avisar(t('La página se recargó sola (`location.reload()`, p. ej. el HMR)'), { icono: 'recargar', id: 'recarga', tipo: 'recargas' })).catch(() => {})
    if (inf?.getVisible()) setTimeout(() => inf.getVisible() && showInfo(infX), 300) // con el load ya medido
  }

  // Una vista superpuesta (Problemas, información), creada la primera vez, sobre la página y debajo de la ayuda
  const overlay = (url, hide, onMsg) => {
    const v = new WebContentsView({ webPreferences: x.mem }); v.setBackgroundColor('#0000'); v.setVisible(false)
    x.win.contentView.addChildView(v, x.over()); v.webContents.loadURL(viva(url))
    x.onEsc(v, hide); x.msg(v, onMsg); return v
  }
  const raise = v => { x.bar.setVisible(false); x.pal.setVisible(false); x.mkv.setVisible(false); x.front(v); v.setVisible(true); v.webContents.focus() }
  const whenLoaded = (v, f) => v.webContents.isLoading() ? v.webContents.once('did-finish-load', f) : f()
  // Problemas (el toast de las peticiones, ● de la barra o la paleta): peticiones que fallaron y errores de la consola
  const showDetails = (n = failList.at(-1)?.n, tab = 'peticiones') => {
    if (!det) { det = overlay(DETAILS, hideDetails, m => {
      if (m === 'arg:det-close') return hideDetails()
      const a = /^arg:det:(\w+):(\d+)$/.exec(m); if (!a) return
      if (a[1] === 'errcopiar') { const e = errList.find(y => y.n === +a[2]); return e && clipboard.writeText(`${e.msg}\n${e.src}\n${e.stack}`.trim()).then(() => note(t('Error copiado'), 'ok')).catch(() => {}) }
      if (a[1] === 'consola') { hideDetails(); return x.dt.panel('console') }
      if (a[1] === 'tab') { tabNow = ['todas', 'peticiones', 'errores'][+a[2]] || ''; return }
      const r = failList.find(y => y.n === +a[2]) || recent.find(y => y.n === +a[2]); if (!r) return
      if (a[1] === 'curl') clipboard.writeText(reporte.curl(r)).then(() => note(t('Copiada como curl'), 'ok')).catch(() => {})
      else if (a[1] === 'fetch') clipboard.writeText(reporte.fetchJs(r)).then(() => note(t('Copiada como fetch'), 'ok')).catch(() => {})
      else if (a[1] === 'repetir') repeat(r)
      else if (a[1] === 'mock') aMock(r)
      else if (a[1] === 'editar') { hideDetails(); x.api.abrir(r) }
      else if (a[1] === 'copiar') clipboard.writeText(r.body || '').then(() => note(t('Respuesta copiada'), 'ok')).catch(() => {})
      else if (a[1] === 'red') { hideDetails(); x.dt.panel() }
    }); x.layout() }
    tabNow = tab; raise(det); whenLoaded(det, () => sendDetails(n | 0))
  }
  const sendDetails = n => { // n: la que se muestra (null: la elegida sigue)
    const out = l => l.map(({ t0, ...r }) => ({ ...r, why: r.status >= 400 || r.error ? red.why(r) : '', short: red.short(r.url, r.page) })).reverse()
    det.webContents.executeJavaScript(`open(${JSON.stringify({ tab: tabNow, todas: out(recent), peticiones: out(failList), errores: [...errList].reverse(), dev: devPage() })}, ${JSON.stringify(n)})`).catch(() => {})
  }
  const repeat = r => { // desde la página, con sus cookies: vuelve a la lista (y si falla, avisa como cualquier otra)
    if (!devPage()) return note(t('Repetir es para las páginas de desarrollo'), 'warn')
    x.wc.executeJavaScript(`fetch(${JSON.stringify(r.url)}, ${JSON.stringify(reporte.fetchOpts(r))}).then(r => r.status, e => 'Error: ' + e.message)`)
      .then(s => note(t('Repetida: {r} → {s}', { r: '`' + r.method + ' ' + red.short(r.url, r.page) + '`', s }), { tono: typeof s === 'number' && s < 400 ? 'ok' : 'err', id: 'repetir' })).catch(() => {})
  }
  // La respuesta, como regla de mocks.json para el sitio de la página: la API puede apagarse y la página sigue
  const aMock = r => {
    const u = x.failed || x.wc.getURL(), pagina = /^https?:/.test(r.page || '') ? r.page : u
    if (!r.status || r.cortada || r.binaria) return note(r.cortada ? t('La respuesta es muy grande para un mock') : t('Esta respuesta no se puede guardar como mock'), 'warn')
    if (!/^https?:/.test(pagina)) return note(t('Abre primero la página que usa esa API: el mock es para ella'), 'warn')
    const { origin, host } = new URL(pagina), regla = mocks.deRespuesta(r, origin)
    try { mocks.de(x.P).agregar(host, regla) } catch (e) { return note(t('No se pudo guardar el mock: {e}', { e: e.message }), 'err') }
    x.rules(u)
    note(t('Mock guardado para {h}: {r}', { h: '`' + host + '`', r: '`' + `${regla.metodo} ${red.short(regla.ruta)} → ${regla.estado}` + '`' }), { tono: 'ok', id: 'mock', ms: 8000, boton: t('Ver'), accion: () => { hideDetails(); x.panel.open('mocks') } })
  }
  const hideDetails = () => { if (det?.getVisible()) { det.setVisible(false); x.rest() } }

  // Información de la página (el botón ⓘ o Ctrl+Alt+I): en una tarjeta debajo del botón (x, su posición)
  const pageInfo = async () => {
    const w = x.wc, u = x.failed || w.getURL(), live = !x.failed && /^https?:/.test(u)
    const [p, fw, ck] = live ? await Promise.all([
      w.executeJavaScriptInIsolatedWorld(1001, [{ code: info.PERF }]).catch(() => null),
      w.executeJavaScript(info.FRAMEWORK).catch(() => []),
      x.ses.cookies.get({ url: u }).catch(() => []),
    ]) : [null, [], []]
    const prof = x.iso ? t('Ventana aislada (sesión propia, se borra al cerrar)') : x.own ? t('Perfil «{p}» (persistente)', { p: x.perfil }) : x.isLocal() ? t('Perfil principal (persistente)') : t('Temporal (se borra al salir)')
    return info.secciones({ u, failed: x.failed, cert: certDe(x.ses, u), perm: permisos.estado(x.ses, u), permPie: x.own ? t('Se recuerdan en este perfil') : t('Valen hasta cerrar argonauta'), p, fw, ck, doc: docs.get(u) || docs.get(u.replace(/#.*/, '')), status: x.status, statusText: x.statusText,
      nFail: failList.filter(r => r.page === u).length, errors, lastErr, zoom: Math.round(w.getZoomFactor() * 100), device: x.device, prof,
      mocks: x.mocks.length, mockN: x.mockN, hdrN, hdrHosts: [...hdrHosts], noCors: x.noCors })
  }
  let solo = false // la tarjeta abierta: false (ⓘ), 'cand' (el candado) o 'iso' (qué es una ventana aislada)
  const showInfo = async (pos, cand = false) => {
    solo = cand
    if (!inf) { inf = overlay(INFO, hideInfo, m => {
      if (m === 'arg:info-close') return hideInfo()
      if (m.startsWith('arg:info:perm:')) {
        const o = JSON.parse(m.slice(14)), w = x.wc
        if (![true, false, null].includes(o.v) || !permisos.poner(x.ses, x.failed || w.getURL(), o.k, o.q, o.v)) return
        note(t('Permiso cambiado: la página puede necesitar una recarga'), { tono: 'ok', id: 'permisos', boton: t('Recargar'), accion: () => { if (w === x.wc && !w.isDestroyed()) mine = true, w.reload() } })
        return showInfo(infX)
      }
      const a = /^arg:info:act:(\w+)$/.exec(m)?.[1]; if (!a) return
      if (a === 'pem') { const c = certDe(x.ses, x.failed || x.wc.getURL()); return c && clipboard.writeText(c.pem).then(() => note(t('Certificado copiado'), 'ok')).catch(() => {}) }
      if (a === 'copiar') return pageInfo().then(o => clipboard.writeText(info.texto(o)).then(() => note(t('Información copiada'), 'ok'))).catch(() => {})
    }); x.layout() }
    if (pos == null) pos = await x.title.webContents.executeJavaScript('Math.round(inf.getBoundingClientRect().left)').catch(() => 8)
    infX = pos; const u = x.failed || x.wc.getURL(), o = cand === 'iso' ? info.aislada() : cand ? info.candado({ u, failed: x.failed, cert: certDe(x.ses, u) }) : await pageInfo().catch(e => ({ url: x.wc.getURL(), secs: [{ t: 'Error', filas: [[t('No se pudo leer'), e.message, 'err']] }], acc: [] }))
    if (!inf.getVisible()) raise(inf)
    whenLoaded(inf, () => inf.webContents.executeJavaScript(`open(${JSON.stringify({ ...o, x: Math.max(0, pos - 8) })})`).catch(() => {}))
  }
  const hideInfo = () => { if (inf?.getVisible()) { inf.setVisible(false); x.rest() } }
  const toggleInfo = (pos, cand = false) => inf?.getVisible() && solo === cand ? hideInfo() : (cand === 'iso' || !x.blank() || x.failed) && showInfo(pos, cand)

  // Reporte de error (Ctrl+Alt+R, la paleta o la llave): captura, información de la página, errores con su stack y
  // peticiones que fallaron (como curl, sin secretos), en Markdown al portapapeles y en un .md junto a la captura
  // Para Claude Code en el panel (agente.js), si el usuario lo adjunta: lo mismo que el reporte, sin la captura
  const contexto = async () => {
    if (x.blank() && !x.failed) return '(blank window)'
    const w = x.wc, u = x.failed || w.getURL(), b = x.page.getBounds(), o = await pageInfo().catch(() => ({ secs: [] }))
    return reporte.markdown({ titulo: x.pageTitle, u, when: new Date(), size: [b.width, b.height], png: '', errs: errList.filter(e => e.page === w.getURL()),
      fails: failList.filter(r => r.page === w.getURL()).map(reporte.redact), secs: o.secs, states: [] })
  }
  const report = async () => {
    if (x.blank() && !x.failed) return note(t('No hay una página para reportar'), 'warn')
    const w = x.wc, u = x.failed || w.getURL(), when = new Date(), stamp = when.toLocaleString('sv-SE').replace(' ', '_').replace(/:/g, '')
    const dir = path.join(app.getPath('pictures'), 'argonauta'), png = path.join(dir, `reporte-${stamp}.png`)
    let shotOk = true
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(png, (await w.capturePage()).toPNG()) } catch { shotOk = false }
    const o = await pageInfo().catch(() => ({ secs: [] })), b = x.page.getBounds()
    const errs = errList.filter(e => e.page === w.getURL()), fails = failList.filter(r => r.page === w.getURL()).map(reporte.redact)
    const text = reporte.markdown({ titulo: x.pageTitle, u, when, size: [b.width, b.height], png: shotOk ? png : '', errs, fails, secs: o.secs,
      states: x.chips().filter(c => c[4] !== 't').map(c => c[0].replace(/ ✕$/, '')) })
    try { fs.writeFileSync(png.replace(/\.png$/, '.md'), text) } catch {}
    await clipboard.writeText(text).catch(() => {})
    note(t('Reporte copiado en Markdown ({e}, {p})', { e: t(errs.length === 1 ? '1 error' : '{n} errores', { n: errs.length }), p: t(fails.length === 1 ? '1 petición' : '{n} peticiones', { n: fails.length }) }) + (shotOk ? ' · ' + t('captura y .md en {d}', { d: home(dir) }) : ''),
      { tono: 'ok', id: 'reporte', ...(shotOk && { boton: t('Abrir carpeta'), accion: () => shell.showItemInFolder(png) }) })
  }

  return {
    devUrl, netEvent, cdp, consoleMsg, navStart, navigated, loaded, showDetails, showErrors: () => showDetails(errList.at(-1)?.n, 'errores'),
    showRequests: () => showDetails(recent.at(-1)?.n, 'todas'),
    toggleInfo, report, contexto, aMock, views: () => [det, inf],
    ours: () => { mine = true }, // la recarga que viene la pidió argonauta (Ctrl+R, argo --reload, una sesión…): no avisa
    rulesChanged: () => { hdrN = 0; hdrHosts = new Set() }, // otra página: las peticiones con encabezados extra se cuentan de nuevo
    get errors() { return errors }, get lastErr() { return lastErr }, get hdrN() { return hdrN }, get hdrHosts() { return hdrHosts },
  }
}
