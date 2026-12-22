// Los favicons de los marcadores y del historial: iconos.json (600: dice qué sitios se visitaron) en los datos del perfil, { "localhost:5173": "data:image/png;base64,…" }, por host
// (sin www.), reducidos a 32 px. Se toman de la página al visitarla o al guardarla, nunca por abrir la lista: ningún sitio se entera
// de que está en la lista. Solo de los hosts que están en marcadores o en el historial; los demás se quitan al escribir y al borrar
// del historial. Los del historial se piden una vez por host y proceso. No viaja con el sync.
const path = require('path')
const { readJson, writeJson, porPerfil } = require('./comun')

const PNG = /^data:image\/png;base64,[\w+/=]+$/, TOPE = 512 * 1024
// Lo mismo, en favicon.html
const host = u => { try { return new URL(/^[a-z][\w+.-]*:\/\//i.test(u) ? u : 'http://' + u).host.replace(/^www\./, '') } catch { return '' } }

// Corre en la barra de título (una vista interna): el más grande de los que se pueden leer, en un PNG de 32 px. Uno oscuro y con
// transparencia (GitHub…) no se vería sobre el fondo de argonauta: va sobre un cuadro blanco
const reducir = async l => {
  const cargadas = (await Promise.all(l.map(src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src })))).filter(Boolean)
  const lado = i => i.src.startsWith('data:image/svg') ? 1e4 : i.naturalWidth
  const i = cargadas.sort((a, b) => lado(b) - lado(a))[0]; if (!i) return ''
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 32
  const pinta = n => { const w = i.naturalWidth || 1, h = i.naturalHeight || 1, k = n / Math.max(w, h); g.drawImage(i, (32 - w * k) / 2, (32 - h * k) / 2, w * k, h * k) }
  pinta(32)
  const d = g.getImageData(0, 0, 32, 32).data; let luz = 0, n = 0
  for (let j = 0; j < d.length; j += 4) if (d[j + 3] > 100) { n++; luz += d[j] * .3 + d[j + 1] * .59 + d[j + 2] * .11 }
  if (!n) return ''
  if (n < 1000 && luz / n < 70) { g.clearRect(0, 0, 32, 32); g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, 32, 32, 7); g.fill(); pinta(24) }
  return c.toDataURL('image/png')
}

module.exports = porPerfil((dir, perfil) => {
  const ICONOS = path.join(dir, 'iconos.json'), marcados = () => new Set(require('./marcadores').de(perfil).flat().map(x => host(x.u)))
  const visitados = () => new Set(require('./historial').de(perfil).visits().map(x => host(x.u))), tomados = new Set()
  const guardar = all => { const hay = new Set([...marcados(), ...visitados()]); writeJson(ICONOS, Object.fromEntries(Object.entries(all).filter(([k]) => hay.has(k))), 0o600) }
  const mapa = () => Object.fromEntries(Object.entries(readJson(ICONOS).all).filter(([, v]) => PNG.test(v)))
  const poner = (h, png) => {
    const all = mapa(); if (!PNG.test(png) || !quiere(h, true)) return
    tomados.add(h); if (all[h] !== png) guardar({ ...all, [h]: png })
  }
  const quiere = (h, ya) => !!h && (marcados().has(h) || ((ya || !tomados.has(h)) && visitados().has(h)))
  const limpiar = () => { const all = mapa(), hay = new Set([...marcados(), ...visitados()]); if (Object.keys(all).some(h => !hay.has(h))) guardar(all) }
  return { ICONOS, mapa, poner, quiere, limpiar }
})

// Corre en la página (mundo 1001): los que declara; sin ninguno, el de siempre, como hace Chromium
const declarados = () => {
  const l = [...document.querySelectorAll('link[rel~="icon" i][href]')].map(e => e.href).filter(Boolean)
  return l.length ? l : /^https?:$/.test(location.protocol) ? [location.origin + '/favicon.ico'] : []
}
const REINTENTOS = [1000, 4000]

// Los de una ventana. x: iconos (los de su perfil), ses, reducir (corre código en la barra de título), leer (corre código en la página, en el
// mundo 1001), privada, pestana(png) (si es una pestaña: su ícono, esté o no en marcadores)
module.exports.deVentana = x => {
  let h = '', l = [], vez = 0, dicho = false // la página de ahora: su host y sus favicons; vez: la última toma (las anteriores ya no cuentan); dicho: Chromium los anunció
  const bajar = async u => {
    if (/^data:image\//i.test(u)) return u.length < TOPE ? u : ''
    if (!/^https?:/i.test(u)) return ''
    const r = await x.ses.fetch(u, { signal: AbortSignal.timeout(8000) }), tipo = (r.headers.get('content-type') || '').split(';')[0].trim()
    if (r.status >= 500 || r.status === 429 || r.status === 408) throw new Error(`HTTP ${r.status}`) // pasajero: se reintenta
    if (!r.ok || /^text\/html/i.test(tipo) || +r.headers.get('content-length') > TOPE) return ''
    const b = Buffer.from(await r.arrayBuffer()); if (b.length > TOPE) return ''
    return `data:${/^image\//i.test(tipo) ? tipo : /\.svg([?#]|$)/i.test(u) ? 'image/svg+xml' : 'image/x-icon'};base64,${b.toString('base64')}`
  }
  const privada = () => !!x.privada?.(), guardado = () => !privada() && x.iconos.mapa()[h] || ''
  // Al saber cuáles son, y al guardar la página en marcadores. Si ninguno se pudo bajar por algo pasajero (la red, un 5xx), otra vez en un rato; un 404 no
  const tomar = async (intento = 0) => {
    const v = ++vez, de = h, guarda = !privada() && x.iconos.quiere(de); if (!l.length || !(guarda || x.pestana)) return // las aisladas y --temp no guardan nada
    let pasajero = false; const datos = (await Promise.all(l.slice(0, 5).map(u => bajar(u).catch(() => { pasajero = true; return '' })))).filter(Boolean)
    const png = datos.length ? await x.reducir(`(${reducir})(${JSON.stringify(datos)})`) : ''
    if (PNG.test(png)) { if (guarda) x.iconos.poner(de, png); if (v === vez) x.pestana?.(png) }
    else if (pasajero && v === vez && REINTENTOS[intento]) setTimeout(() => { if (v === vez) tomar(intento + 1).catch(() => {}) }, REINTENTOS[intento]).unref()
  }
  const poner = (u, urls) => { h = host(u); l = urls; tomar().catch(() => {}) }
  return {
    tomar: () => tomar().catch(() => {}),
    // Otra página: mientras llega el suyo, el del mismo sitio se queda, y si no, el guardado
    navega(u) { const antes = h; h = host(u); l = []; dicho = false; vez++; if (!h || h !== antes) x.pestana?.(guardado()) },
    anuncia(u, urls) { dicho = true; poner(u, urls) },
    // Chromium no anuncia los favicons si son los mismos que los de la página anterior (otra del mismo sitio, atrás, recargar), ni a una ventana adoptada: se leen de la página
    async lista(u) { if (dicho) return; const v = vez, urls = await x.leer(`(${declarados})()`).catch(() => null); if (!dicho && v === vez && Array.isArray(urls)) poner(u, urls.filter(s => typeof s === 'string')) }
  }
}
