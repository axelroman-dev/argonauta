// Una respuesta sin cuerpo (el 404 de una API apagada, un 500 pelado, un 200 vacío): Chrome muestra una página suya, pero
// Electron deja la ventana en blanco. Se explica encima de esa misma página, sin navegar a otra: así la URL, el estado de
// la barra, ⓘ y el historial siguen siendo los de verdad. pintar() no corre en main: se serializa y se ejecuta en la
// página, en el mundo aislado 1001 (como selector.js). Los botones avisan arg:vacia:<acción>.
const { STATUS_CODES } = require('http')
const { t } = require('./idioma')

function pintar(T) {
  const b = document.body, solo = (e, re) => [...e?.children || []].every(x => re.test(x.localName))
  // Vacía de verdad: ni un elemento ni un script que la llene después (el visor de texto de Chromium pone un <pre> y un <meta>).
  // Un PDF no: el visor de Chromium lo pone en una raíz oculta y el <body> queda sin nada
  if (!b || document.contentType === 'application/pdf' || document.querySelector('argonauta-vacia') || b.textContent.trim() || !solo(b, /^pre$/) || !solo(document.head, /^meta$/)
    || document.querySelector('meta[http-equiv]') || (T.bien && opener)) return false // con opener, quien la abrió puede escribir en ella
  const host = document.createElement('argonauta-vacia'), root = host.attachShadow({ mode: 'open' }), css = new CSSStyleSheet()
  // Una hoja construida: a un <style> lo bloquearía la CSP de la respuesta (las API suelen traer default-src 'none')
  css.replaceSync(`:host { all: initial; position: fixed; inset: 0; z-index: 2147483647; overflow: auto; display: grid; place-items: center;
      background: #161618; color: #aaa; font: 15px/1.5 system-ui; color-scheme: dark }
    main { box-sizing: border-box; width: 100%; max-width: 640px; padding: 24px }
    .n { font: 600 64px/1 system-ui; color: ${T.bien ? '#7bd88f' : T.servidor ? '#ff7b72' : '#e8a33d'} }
    .s { margin: 6px 0 20px; font-size: 16px; color: #888 }
    h1 { margin: 0 0 8px; color: #fff; font-size: 22px; font-weight: 600 }
    .u { margin: 0 0 12px; font: 14px ui-monospace, monospace; color: #8ab4f8; word-break: break-all }
    p { margin: 0 0 12px } .d { color: #777; font: 13px ui-monospace, monospace }
    div.b { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px }
    button { font: 13px system-ui; color: #ddd; background: #2a2a2e; border: 1px solid #3a3a40; border-radius: 8px; padding: 7px 14px; cursor: pointer }
    button:hover { background: #35353a } button:focus-visible { outline: 2px solid #8ab4f8; outline-offset: 1px }
    button:first-child { background: #2b4f80; border-color: #3a659f; color: #fff }`)
  root.adoptedStyleSheets = [css]
  const el = (n, c, s) => Object.assign(document.createElement(n), { className: c, textContent: s })
  const n = performance.getEntriesByType('navigation')[0], ms = n?.responseEnd ? Math.round(n.responseEnd - n.startTime) + ' ms' : ''
  const main = el('main', '', ''), botones = el('div', 'b', '')
  for (const [k, s] of T.botones) { const x = el('button', '', s); x.onclick = () => { console.log('arg:vacia:' + k) }; botones.append(x) }
  main.append(el('div', 'n', T.estado), el('div', 's', T.nombre), el('h1', '', T.titulo), el('p', 'u', location.href), el('p', '', T.motivo),
    el('p', 'd', [T.cero, n?.contentType, ms].filter(Boolean).join(' · ')), botones)
  root.append(main); document.documentElement.append(host); return true
}

const motivo = s => s < 400 ? t('El servidor respondió bien, pero no mandó nada que mostrar.')
  : s === 401 ? t('Pide autenticación: falta el token o la sesión, o ya venció.')
  : s === 403 ? t('El servidor entendió la petición, pero no da permiso para esta ruta.')
  : s === 404 || s === 410 ? t('No hay nada en esta ruta. Revisa la URL; si es una API, puede estar apagada y que responda el proxy que tiene delante.')
  : s === 405 ? t('Esta ruta no acepta GET, que es lo que pide el navegador al abrir una dirección. Puede que espere un POST.')
  : s === 429 ? t('Demasiadas peticiones seguidas: espera un poco antes de reintentar.')
  : s < 500 ? t('El servidor rechazó la petición: puede faltar un parámetro o un encabezado.')
  : s >= 502 && s <= 504 ? t('El servicio no está disponible: puede estar apagado, reiniciándose o tardando demasiado.')
  : t('El servidor falló al atender la petición. El motivo suele estar en su registro.')

// Los textos para pintar(), ya traducidos (no ve t: corre en la página)
const textos = (status, texto) => ({
  estado: String(status), nombre: texto || STATUS_CODES[status] || '', bien: status < 400, servidor: status >= 500,
  titulo: t('La respuesta llegó vacía'), motivo: motivo(status), cero: t('sin contenido'),
  botones: [['recargar', t('Reintentar')], ['info', t('Información de la página')], ['inspector', t('Inspector de la URL')],
    ...(status === 401 || status === 403 ? [['encabezados', t('Encabezados extra')]] : [])],
})

module.exports = { pintar, textos }
