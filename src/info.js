// Información de la página (el botón ⓘ o Ctrl+Alt+I, problemas.js): lo que se mide en la página y las secciones del
// panel. PERF corre en el mundo aislado (rendimiento, almacenamiento, accesibilidad); FRAMEWORK, en el de la página
// (se reconoce por sus globales). secciones() arma la tarjeta con eso y el estado de la ventana: sin efectos.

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
      const desc = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')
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

const { X509Certificate } = require('crypto')
const { local } = require('./comun')
const { t, actual } = require('./idioma')
const atajosM = require('./atajos')
const dec = s => actual === 'es' ? s.replace('.', ',') : s // la coma decimal, en español
const ms = x => x == null || !(x >= 0) ? '—' : x < 1000 ? `${Math.round(x)} ms` : `${dec((x / 1000).toFixed(2))} s`
const kb = b => b == null ? '—' : b < 1024 ? `${b} B` : b < 1048576 ? `${dec((b / 1024).toFixed(1))} KB` : `${dec((b / 1048576).toFixed(1))} MB`
const vital = (x, ok, mal) => x == null ? '' : x <= ok ? 'ok' : x <= mal ? 'warn' : 'err' // como web.dev: bueno, a mejorar, malo

// Las filas de la conexión. d.cert: { para, de, vence, error } (perfiles.certDe), o null si no hubo conexión (p. ej. de caché)
const conexion = ({ u, failed, cert: c }, ahora = Date.now()) => {
  const seg = /^https:/.test(u), l = local(u)
  if (!seg) return [[t('Conexión'), l ? t('Local, sin cifrar: no sale de este equipo') : t('Sin cifrar (HTTP): lo que envíes se puede leer en la red'), l ? '' : 'warn']]
  const dias = c ? Math.floor((c.vence - ahora) / 86400000) : 0, fecha = c && new Date(c.vence).toLocaleDateString(actual, { day: 'numeric', month: 'short', year: 'numeric' })
  return [
    ...(c?.error ? [[t('Conexión'), l ? t('Cifrada, con un certificado que solo se acepta en localhost') : c.aceptado ? t('Cifrada, pero sin verificar: aceptaste este certificado a mano ({e})', { e: c.error.replace(/^net::/, '') })
      : t('No es segura: {e}', { e: c.error.replace(/^net::/, '') }), l || c.aceptado ? 'warn' : 'err']]
      : failed ? [] : [[t('Conexión'), t('Segura (HTTPS)'), 'ok']]),
    ...(c ? [[t('Emitido para'), c.para], [t('Emitido por'), c.de],
      [t('Vence'), fecha + ' · ' + (c.vence < ahora ? t('vencido') : dias < 1 ? t('vence hoy') : t(dias === 1 ? 'queda 1 día' : 'quedan {n} días', { n: dias })), c.vence < ahora ? 'err' : dias < 15 ? 'warn' : '']] : []),
  ]
}
// d: { u, failed, p (PERF), fw (FRAMEWORK), ck (cookies), doc (respuesta del documento, CDP), status, statusText,
// nFail, errors, lastErr, zoom, device, prof, mocks, mockN, hdrN, hdrHosts, noCors }
const secciones = d => {
  const { u, p, doc, ck = [] } = d, n = p?.nav, secs = []
  const st = doc?.status || d.status, stt = doc?.statusText || d.statusText
  secs.push({ t: t('Página'), filas: [
    ...(d.failed ? [[t('Estado'), t('No se pudo abrir (página de error)'), 'err']] : []),
    ...(d.fw?.length ? [['Framework', d.fw.join(' · ')]] : []),
    ...(st ? [[t('Estado HTTP'), `${st} ${stt || ''}`.trim(), st >= 400 ? 'err' : st >= 300 ? 'warn' : 'ok']] : []),
    ...(n?.proto || doc?.proto ? [[t('Protocolo'), (n?.proto || doc.proto) + (doc?.tls ? ` · ${doc.tls}` : '')]] : []),
    ...(doc?.ip ? [[t('Servidor'), `${doc.ip.includes(':') && !doc.ip.startsWith('[') ? `[${doc.ip}]` : doc.ip}:${doc.port}`]] : []),
    ...(n ? [[t('Navegación'), { navigate: t('normal'), reload: t('recarga'), back_forward: t('atrás/adelante'), prerender: 'prerender' }[n.type] || n.type]] : []),
    ...(d.cert?.error ? [conexion(d)[0]] : []), // el certificado no sirve (o es propio, en localhost); lo demás, en el candado
    ...(d.ads ? [[t('Anuncios y rastreadores'), !d.ads.on ? t('el bloqueador está apagado') : d.ads.permitido ? t('permitidos en este sitio') : d.ads.n === 1 ? t('1 bloqueado') : t('{n} bloqueados', { n: d.ads.n }), d.ads.on && !d.ads.permitido && d.ads.n ? 'ok' : '', t('EasyList y EasyPrivacy; nunca en localhost')]] : []),
    ...(/^https?:/.test(u) ? [[t('Permisos'), local(u) ? t('todos (es localhost)') : /^http:/.test(u) ? t('sin cámara, micrófono, ubicación ni notificaciones') : '']].filter(f => f[1]) : []),
  ] })
  // Los del sitio, de a uno: la vista los muestra con sus botones (perm); las filas son para copiarlos como texto
  if (d.perm?.length) secs.push({ t: t('Permisos'), perm: d.perm, pie: d.permPie, filas: d.perm.flatMap(g => g.l.map(x => [x.n + (g.en ? ` (${g.en})` : ''), x.v === null ? t('se pregunta') : x.v ? t('permitido') : t('bloqueado')])) })
  if (n) secs.push({ t: t('Carga'), filas: [
    [t('Primera respuesta'), ms(n.ttfb), n.ttfb > 800 ? 'warn' : '', t('TTFB: cuánto tardó el servidor en empezar a responder el documento')],
    [t('DOM listo'), ms(n.dcl), '', 'DOMContentLoaded'],
    [t('Carga completa'), ms(n.load), n.load > 3000 ? 'warn' : '', t('Evento load: la página y sus recursos')],
    ['FCP', ms(p.fcp), vital(p.fcp, 1800, 3000), t('First Contentful Paint: el primer contenido pintado (bueno: ≤ 1,8 s)')],
    ['LCP', ms(p.lcp), vital(p.lcp, 2500, 4000), t('Largest Contentful Paint: el elemento más grande pintado (bueno: ≤ 2,5 s)')],
    ['CLS', dec((p.cls || 0).toFixed(3)), vital(p.cls || 0, 0.1, 0.25), t('Cumulative Layout Shift: cuánto se movió el contenido (bueno: ≤ 0,1)')],
    [t('Documento'), t('{a} transferidos · {b} de HTML', { a: kb(n.size), b: kb(n.body) })],
  ] })
  if (p) secs.push({ t: t('Recursos'), filas: [
    [t('Peticiones'), `${p.res.n} · ` + t('{a} transferidos', { a: kb(p.res.size) })],
    [t('Por tipo'), t('{js} scripts · {css} estilos · {img} imágenes · {api} fetch/XHR', p.res)],
    ...(d.nFail ? [[t('Fallidas'), String(d.nFail), 'err']] : []),
    ...(d.errors ? [[t('Errores de consola'), String(d.errors), 'err', d.lastErr]] : []),
  ] })
  const H = ['server', 'x-powered-by', 'content-type', 'cache-control', 'content-security-policy', 'strict-transport-security', 'access-control-allow-origin', 'set-cookie']
  const hs = doc?.headers ? Object.entries(doc.headers).filter(([k]) => H.includes(k.toLowerCase())) : []
  if (hs.length) secs.push({ t: t('Encabezados del documento'), filas: hs.map(([k, v]) => [k, v.length > 160 ? v.slice(0, 159) + '…' : v, '', v]) })
  const claves = n => n === 1 ? t('1 clave') : t('{n} claves', { n })
  if (p) secs.push({ t: t('Almacenamiento'), filas: [
    ['Cookies', `${ck.length}${ck.length ? ` (${ck.filter(c => c.httpOnly).length} HttpOnly)` : ''}`, '', ck.map(c => c.name).join(', ')],
    ['localStorage', p.ls ? `${claves(p.ls[0])} · ${kb(p.ls[1])}` : '—'],
    ['sessionStorage', p.ss ? `${claves(p.ss[0])} · ${kb(p.ss[1])}` : '—'],
    ['IndexedDB', p.idb.length ? p.idb.join(', ') : t('ninguna')],
    ['Service workers', p.sw.length ? p.sw.join(', ') : t('ninguno'), p.sw.length ? 'warn' : '', p.sw.length ? atajosM.en(t('Un service worker puede servir versiones viejas: Ctrl+Shift+Supr lo borra')) : ''],
    ['Cache Storage', p.caches.length ? p.caches.join(', ') : t('nada')],
  ] })
  if (p) secs.push({ t: t('Pantalla'), filas: [
    ['Viewport', `${p.vw} × ${p.vh} · DPR ${dec(String(p.dpr))}${d.zoom !== 100 ? ` · zoom ${d.zoom} %` : ''}${d.device ? ` · ${d.device}` : ''}`],
    [t('Elementos del DOM'), p.dom.toLocaleString(actual), p.dom > 1500 ? 'warn' : '', t('Más de 1500 hace lento el estilo y el layout')],
  ] })
  if (p) { const a = p.a11y, w = x => x ? 'warn' : 'ok', ej = l => l.length ? t('Por ejemplo: {l}', { l: l.join(', ') }) : ''
    secs.push({ t: t('Accesibilidad (revisión rápida)'), filas: [
      [t('Imágenes sin alt'), String(a.img), w(a.img), ej(a.imgs) || t('Las decorativas llevan alt=""')],
      [t('Campos sin etiqueta'), String(a.inputs), w(a.inputs), ej(a.inputsEj) || t('Con <label>, aria-label o title (el placeholder no cuenta)')],
      [t('Botones o enlaces sin texto'), String(a.btns), w(a.btns), ej(a.btnsEj) || t('Un ícono solo necesita aria-label')],
      [t('Encabezados (h1…h6)'), (a.h1 === 1 ? '1 h1' : `${a.h1} h1`) + (a.jumps ? ' · ' + t(a.jumps === 1 ? '1 salto de nivel' : '{n} saltos de nivel', { n: a.jumps }) : ''), a.h1 !== 1 || a.jumps ? 'warn' : 'ok', t('Uno solo h1, y sin saltar niveles (h2 → h4)')],
      [t('Idioma (lang)'), p.lang || t('falta en <html>'), p.lang ? 'ok' : 'warn', t('Los lectores de pantalla lo usan para pronunciar')],
      ...(a.title ? [] : [[t('Título'), t('falta <title>'), 'warn']]),
    ] }) }
  secs.push({ t: t('Esta ventana'), filas: [[t('Perfil'), d.prof],
    ...(d.mocks ? [['Mocks', t(d.mocks === 1 ? '1 regla' : '{n} reglas', { n: d.mocks }) + ' · ' + t(d.mockN === 1 ? '1 respuesta' : '{n} respuestas', { n: d.mockN }), 'warn']] : []),
    ...(d.hdrN ? [[t('Encabezados extra'), t(d.hdrN === 1 ? '1 petición' : '{n} peticiones', { n: d.hdrN }) + ' · ' + d.hdrHosts.join(', '), 'warn']] : []),
    ...(d.noCors ? [['CORS', t('desactivado'), 'err']] : [])] })
  const ads = d.ads?.on ? [d.ads.permitido ? ['anuncios', t('Bloquear anuncios en este sitio')] : ['anuncios', t('Permitir anuncios en este sitio')]] : []
  return { url: u, secs, acc: [['copiar', t('Copiar como texto')], ...ads] } // las herramientas van en la llave (herramientas.js)
}
const texto = o => `${o.url}\n` + o.secs.map(s => `\n${s.t}\n` + s.filas.map(([k, v]) => `  ${k}: ${v}`).join('\n')).join('\n') // «Copiar como texto»

// «Más detalles» del certificado: lo que cubre, la clave, la huella y la cadena (nada si no se puede leer)
const detalles = c => {
  let x; try { x = new X509Certificate(c.pem) } catch { return [] }
  const k = x.publicKey, d = k.asymmetricKeyDetails || {}, san = (x.subjectAltName || '').split(/,\s*/).map(s => s.replace(/^(DNS|IP Address):/, '')).filter(Boolean)
  return [
    ...(san.length ? [[t('Cubre'), san.slice(0, 30).join(', ') + (san.length > 30 ? ` +${san.length - 30}` : '')]] : []),
    [t('Válido desde'), new Date(x.validFrom).toLocaleDateString(actual, { day: 'numeric', month: 'short', year: 'numeric' })],
    [t('Clave'), [k.asymmetricKeyType.toUpperCase(), d.modulusLength || d.namedCurve].filter(Boolean).join(' ')],
    [t('Cadena'), x.subject === x.issuer ? t('propio (autofirmado)') : (c.cadena || []).join(' → ')],
    [t('Número de serie'), x.serialNumber], ['SHA-256', x.fingerprint256],
  ]
}
// La tarjeta del candado: solo la conexión y el certificado; mas: lo que agrega «Más detalles»
const candado = d => {
  const mas = d.cert?.pem ? detalles(d.cert) : []
  return { titulo: t('Conexión'), url: d.u, secs: [{ t: '', filas: conexion(d).slice(0, 1) }, ...(d.cert ? [{ t: t('Certificado'), filas: conexion(d).slice(1) }] : [])],
    mas, acc: mas.length ? [['mas', t('Más detalles')], ['pem', t('Copiar el certificado (PEM)')]] : [] }
}
// La tarjeta de la pastilla «Aislada»: qué es una ventana aislada (el incógnito de argonauta)
const aislada = () => ({ titulo: t('Ventana aislada'), url: t('Como el modo incógnito, pero cada ventana aislada tiene su propia sesión'), secs: [
  { t: '', filas: [
    [t('Sesión'), t('Propia: cookies, storage y caché aparte de las demás ventanas')],
    [t('Al cerrarla'), atajosM.en(t('Se borra todo; no se puede reabrir con Ctrl+Shift+T')), 'ok'],
    [t('No guarda'), t('Historial, claves, autocompletado ni favicons'), 'ok'],
    [t('Sí quedan'), t('Los marcadores y los archivos que descargues')],
    [t('Comparten su sesión'), atajosM.en(t('Las ventanas que abre (enlaces, Ctrl+Alt+N)'))],
    [t('Extensiones'), t('Cargadas, como React DevTools')]] }],
  acc: [] })
module.exports = { PERF, FRAMEWORK, secciones, candado, aislada, texto }
