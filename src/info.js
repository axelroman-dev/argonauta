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

const ms = x => x == null || !(x >= 0) ? '—' : x < 1000 ? `${Math.round(x)} ms` : `${(x / 1000).toFixed(2).replace('.', ',')} s`
const kb = b => b == null ? '—' : b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1).replace('.', ',')} KB` : `${(b / 1048576).toFixed(1).replace('.', ',')} MB`
const vital = (x, ok, mal) => x == null ? '' : x <= ok ? 'ok' : x <= mal ? 'warn' : 'err' // como web.dev: bueno, a mejorar, malo
const plural = (n, una, varias) => n === 1 ? una : `${n} ${varias}`

// d: { u, failed, live, p (PERF), fw (FRAMEWORK), ck (cookies), doc (respuesta del documento, CDP), status, statusText,
// nFail, errors, lastErr, zoom, device, prof, mocks, mockN, hdrN, hdrHosts, noCors }
const secciones = d => {
  const { u, p, doc, ck = [] } = d, n = p?.nav, secs = []
  const st = doc?.status || d.status, stt = doc?.statusText || d.statusText
  secs.push({ t: 'Página', filas: [
    ...(d.failed ? [['Estado', 'No se pudo abrir (página de error)', 'err']] : []),
    ...(d.fw?.length ? [['Framework', d.fw.join(' · ')]] : []),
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
  if (p) secs.push({ t: 'Recursos', filas: [
    ['Peticiones', `${p.res.n} · ${kb(p.res.size)} transferidos`],
    ['Por tipo', `${p.res.js} scripts · ${p.res.css} estilos · ${p.res.img} imágenes · ${p.res.api} fetch/XHR`],
    ...(d.nFail ? [['Fallidas', String(d.nFail), 'err']] : []),
    ...(d.errors ? [['Errores de consola', String(d.errors), 'err', d.lastErr]] : []),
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
    ['Viewport', `${p.vw} × ${p.vh} · DPR ${String(p.dpr).replace('.', ',')}${d.zoom !== 100 ? ` · zoom ${d.zoom} %` : ''}${d.device ? ` · ${d.device}` : ''}`],
    ['Elementos del DOM', p.dom.toLocaleString('es'), p.dom > 1500 ? 'warn' : '', 'Más de 1500 hace lento el estilo y el layout'],
  ] })
  if (p) { const a = p.a11y, w = x => x ? 'warn' : 'ok', ej = l => l.length ? 'Por ejemplo: ' + l.join(', ') : ''
    secs.push({ t: 'Accesibilidad (revisión rápida)', filas: [
      ['Imágenes sin alt', String(a.img), w(a.img), ej(a.imgs) || 'Las decorativas llevan alt=""'],
      ['Campos sin etiqueta', String(a.inputs), w(a.inputs), ej(a.inputsEj) || 'Con <label>, aria-label o title (el placeholder no cuenta)'],
      ['Botones o enlaces sin texto', String(a.btns), w(a.btns), ej(a.btnsEj) || 'Un ícono solo necesita aria-label'],
      ['Encabezados', `${plural(a.h1, '1 h1', 'h1')}${a.jumps ? ` · ${plural(a.jumps, '1 salto de nivel', 'saltos de nivel')}` : ''}`, a.h1 !== 1 || a.jumps ? 'warn' : 'ok', 'Uno solo h1, y sin saltar niveles (h2 → h4)'],
      ['Idioma (lang)', p.lang || 'falta en <html>', p.lang ? 'ok' : 'warn', 'Los lectores de pantalla lo usan para pronunciar'],
      ...(a.title ? [] : [['Título', 'falta <title>', 'warn']]),
    ] }) }
  secs.push({ t: 'Esta ventana', filas: [['Perfil', d.prof],
    ...(d.mocks ? [['Mocks', `${d.mocks} regla${d.mocks === 1 ? '' : 's'} · ${d.mockN} respuesta${d.mockN === 1 ? '' : 's'}`, 'warn']] : []),
    ...(d.hdrN ? [['Encabezados extra', `${d.hdrN} petici${d.hdrN === 1 ? 'ón' : 'ones'} · ${d.hdrHosts.join(', ')}`, 'warn']] : []),
    ...(d.noCors ? [['CORS', 'desactivado', 'err']] : [])] })
  const acc = [['reporte', 'Reporte de error'], ...(d.nFail ? [['det', 'Peticiones fallidas']] : []), ['copiar', 'Copiar como texto'], ['dt', 'DevTools'], ...(d.live ? [['almacen', 'Ver y editar el almacenamiento'], ['borrar', 'Borrar datos del sitio']] : [])]
  return { url: u, secs, acc }
}
const texto = o => `${o.url}\n` + o.secs.map(s => `\n${s.t}\n` + s.filas.map(([k, v]) => `  ${k}: ${v}`).join('\n')).join('\n') // «Copiar como texto»

module.exports = { PERF, FRAMEWORK, secciones, texto }
